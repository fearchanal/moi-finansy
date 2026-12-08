import {createClient} from '@supabase/supabase-js'
import {endpoint,publishable} from './config.js'
const store=new Map()
const storage={
 setItem(k,v){if(k.endsWith('-code-verifier'))sessionStorage.setItem(k,v);else store.set(k,v)},
 getItem(k){return k.endsWith('-code-verifier')?sessionStorage.getItem(k):store.get(k)||null},
 removeItem(k){sessionStorage.removeItem(k);store.delete(k)}
}
let client
export function supa(){return client??=createClient(endpoint,publishable,{auth:{flowType:'pkce',autoRefreshToken:true,detectSessionInUrl:false,persistSession:true,storage,storageKey:'moi-finauth'}})}
export async function login(){
 const r=await supa().auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname,queryParams:{prompt:'select_account'},skipBrowserRedirect:true}})
 if(r.error)throw r.error
 if(!r.data.url)throw Error('Вход пока недоступен')
 const conf=await fetch(endpoint+'/auth/v1/settings',{headers:{apikey:publishable}})
 if(!conf.ok||!(await conf.json()).external?.google)throw Error('В проекте ещё не включён вход Google. Можно работать в зашифрованном файле на этом устройстве.')
 location.assign(r.data.url)
}
export async function callback(){
 let params=new URLSearchParams(location.search)
 if(params.has('error')||location.hash.includes('error=')){history.replaceState({},'',location.pathname);throw Error('Вход отклонён. Проверьте аккаунт и настройки Google.')}
 if(!params.has('code'))return false
 history.replaceState({},'',location.pathname)
 const r=await supa().auth.exchangeCodeForSession(params.get('code'))
 if(r.error||!r.data.session)throw Error('Сеанс не подтверждён. Повторите вход в этом же окне.')
 return true
}
async function rpc(name,args){
 let {data,error}=await supa().rpc(name,args)
 if(error)throw Error(error.message?.includes('STALE_VERSION')?'STALE_VERSION':error.code==='42501'?'Сервер отклонил доступ. Войдите как владелец.':'Сервер не подтвердил действие. Проверьте подключение.')
 return data
}
export const cloud={mode:'cloud',read:(id=null,meta=false)=>rpc('mf_read',{snapshot_id:id,meta_only:meta}),write:(rev,salt,delta,backup=null)=>rpc('mf_write',{expected:rev,key_salt:salt,changes:delta,backup})}
export async function signout(all=false){if(client){let {error}=await client.auth.signOut({scope:all?'global':'local'});if(error)throw Error('Сервер не подтвердил отзыв сеанса')}store.clear();sessionStorage.removeItem('moi-finauth-code-verifier')}
