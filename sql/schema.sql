-- Run once, only in a dedicated project. No email address in source control.
create schema finance;
revoke all on schema finance from public, anon, authenticated;
grant usage on schema finance to authenticated;
create table finance.allowed (singleton boolean primary key default true check(singleton), address_hash bytea not null unique);
alter table finance.allowed enable row level security;
revoke all on finance.allowed from public,anon,authenticated;
create policy no_client_access on finance.allowed for all to authenticated using(false) with check(false);
create function finance.signup_gate() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if coalesce(new.raw_app_meta_data->>'provider','') <> 'google'
     or not exists(select 1 from finance.allowed where address_hash=sha256(convert_to(lower(trim(new.email)),'UTF8')))
  then raise exception 'Private account' using errcode='42501'; end if;
  return new;
end $$;
revoke all on function finance.signup_gate() from public, anon, authenticated;
create trigger enforce_owner before insert on auth.users for each row execute function finance.signup_gate();

create function finance.is_owner() returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.users u join auth.sessions s on s.user_id=u.id
    join auth.identities i on i.user_id=u.id and i.provider='google'
    join finance.allowed a on a.address_hash=sha256(convert_to(lower(trim(u.email)),'UTF8'))
    where u.id=auth.uid() and s.id::text=auth.jwt()->>'session_id' and u.email_confirmed_at is not null
    and (s.not_after is null or s.not_after>now()) and u.deleted_at is null and (u.banned_until is null or u.banned_until<now())
    and lower(i.identity_data->>'email')=lower(u.email) and i.identity_data->>'email_verified'='true'
    and auth.jwt()->'app_metadata'->>'provider'='google'
  )
$$;
revoke all on function finance.is_owner() from public,anon;
grant execute on function finance.is_owner() to authenticated;
create table finance.books(
 owner_id uuid primary key references auth.users(id) on delete cascade, rev bigint not null default 0 check(rev>=0),
 salt text not null check(length(salt) between 20 and 50), changed timestamptz not null default now());
create table finance.snapshots(
 owner_id uuid not null references finance.books(owner_id) on delete cascade, id uuid default gen_random_uuid(),
 rev bigint not null, created timestamptz not null default now(), reason text not null check (reason in ('month','import','restore','update','manual','undo')),
 body jsonb not null, primary key(owner_id,id));
create index snapshots_created on finance.snapshots(owner_id,created desc);
create function finance.types() returns text[] language sql immutable set search_path='' as $$
select string_to_array('accounts balances bank transactions splits transfers categories rules imports years budgets revisions limits calculations events matches goals allocations reserves debts schedules assets valuations rates strategies closures reports layouts journal preferences templates',' ')
$$;
do $b$ declare k text;begin
 foreach k in array finance.types() loop
 execute format('create table finance.%I(owner_id uuid not null references finance.books(owner_id) on delete cascade, id text not null check(length(id) between 1 and 100), body text not null check(length(body) between 32 and 4000000), primary key(owner_id,id))',k);
 end loop;
 foreach k in array finance.types() || array['books','snapshots'] loop
 execute format('alter table finance.%I enable row level security',k);
 execute format('revoke all on finance.%I from public,anon,authenticated',k);
 execute format('create policy only_owner on finance.%I for all to authenticated using (owner_id=(select auth.uid()) and (select finance.is_owner())) with check (owner_id=(select auth.uid()) and (select finance.is_owner()))',k);
 execute format('grant select,insert,update,delete on finance.%I to authenticated',k);
 end loop;
end $b$;
revoke delete on finance.books from authenticated;
revoke update,delete on finance.snapshots from authenticated;
create function finance.pack(uid uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare k text; rows jsonb; data jsonb='{}';begin
 foreach k in array finance.types() loop
 execute format('select jsonb_object_agg(id,body) from finance.%I where owner_id=$1',k) into rows using uid;
 data=data||jsonb_build_object(k,coalesce(rows,'{}'));
 end loop;
 return (select jsonb_build_object('rev',rev,'salt',salt,'data',data,'changed',changed) from finance.books where owner_id=uid);
end $$;
create function public.mf_read(snapshot_id uuid default null, meta_only boolean default false) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare uid uuid=auth.uid(); result jsonb;begin
 if not finance.is_owner() then raise exception 'Access denied' using errcode='42501'; end if;
 if snapshot_id is not null then return (select body from finance.snapshots where owner_id=uid and id=snapshot_id); end if;
 if meta_only then return (select jsonb_build_object('rev',rev,'changed',changed) from finance.books where owner_id=uid);end if;
 result=coalesce(finance.pack(uid),jsonb_build_object('rev',0));
 return result||jsonb_build_object('copies', coalesce((select jsonb_agg(jsonb_build_object('id',id,'rev',rev,'date',created,'reason',reason) order by created desc) from finance.snapshots where owner_id=uid),'[]'));
end $$;
create function public.mf_write(expected bigint, key_salt text, changes jsonb, backup text default null) returns bigint language plpgsql security invoker set search_path='' as $$
declare uid uuid=auth.uid(); current_rev bigint; k text; v jsonb;begin
 if not finance.is_owner() then raise exception 'Access denied' using errcode='42501';end if;
 if expected is null or jsonb_typeof(changes) is distinct from 'object' then raise exception 'Invalid document';end if;
 if expected=0 then insert into finance.books(owner_id,salt) values(uid,key_salt) on conflict do nothing; end if;
 select rev into current_rev from finance.books where owner_id=uid and salt=key_salt for update;
 if current_rev is distinct from expected then raise exception 'STALE_VERSION' using errcode='40001';end if;
 if backup is not null and current_rev>0 then
 insert into finance.snapshots(owner_id,rev,reason,body) values(uid,current_rev,backup,finance.pack(uid));end if;
 for k,v in select key,value from jsonb_each(changes) loop
 if not (k=any(finance.types())) or jsonb_typeof(v)<>'object' then raise exception 'Unknown collection'; end if;
 execute format('delete from finance.%I d using jsonb_each_text($2) f where d.owner_id=$1 and d.id=f.key and f.value is null',k) using uid,v;
 execute format('insert into finance.%I(owner_id,id,body) select $1,key,value from jsonb_each_text($2) where value is not null on conflict(owner_id,id) do update set body=excluded.body',k) using uid,v;
 end loop;
 update finance.books set rev=rev+1,changed=clock_timestamp() where owner_id=uid returning rev into current_rev;
 return current_rev;
end $$;
revoke all on function finance.types(),finance.pack(uuid),public.mf_read(uuid,boolean),public.mf_write(bigint,text,jsonb,text) from public,anon;
grant execute on function finance.types(),finance.pack(uuid),public.mf_read(uuid,boolean),public.mf_write(bigint,text,jsonb,text) to authenticated;
create extension if not exists pg_cron;
select cron.schedule('mf_monthly_encrypted','10 21 1 * *',$cron$
 insert into finance.snapshots(owner_id,rev,reason,body) select owner_id,rev,'month',finance.pack(owner_id) from finance.books where rev>0;
$cron$);
