import {buckets} from './config.js'
import {check,digestTotals,blank,uid,today} from './engine.js'
import {gzipSync,gunzipSync} from 'fflate'
export const enc=new TextEncoder(),dec=new TextDecoder()
function b64(a){let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}
function bytes(v){return Uint8Array.from(atob(v),x=>x.charCodeAt(0))}
const random=n=>crypto.getRandomValues(new Uint8Array(n))
export const salt=()=>b64(random(16))
export const digest=async value=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof value==='string'?enc.encode(value):value)))
export async function derive(pass,s){
 const k=await crypto.subtle.importKey('raw',enc.encode(pass.normalize('NFC')),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(s),iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function seal(key,json,path){
 const iv=random(12),body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('mf1/'+path)},key,enc.encode(json))
 return b64(iv)+b64(new Uint8Array(body))
}
export async function open(key,data,path){
 try{return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(data.slice(0,16)),additionalData:enc.encode('mf1/'+path)},key,bytes(data.slice(16))))}
 catch{throw Error('Неверная фраза или данные повреждены')}
}
export async function backup(d,pass){
 if(pass.length<12)throw Error('Нужно минимум 12 символов')
 const s=salt(),key=await derive(pass,s)
 return JSON.stringify({format:'mf-1',salt:s,body:await seal(key,b64(gzipSync(enc.encode(JSON.stringify({data:check(d),totals:digestTotals(d)})))),'backup')})
}
export async function restore(file,pass){
 const x=JSON.parse(file);if(x.format!=='mf-1')throw Error('Версия копии не поддерживается')
 const raw=await open(await derive(pass,x.salt),x.body,'backup'),p=JSON.parse(dec.decode(gunzipSync(bytes(raw))))
 if(digestTotals(check(p.data))!==p.totals)throw Error('Итоги не совпадают')
 return p.data
}
export async function changes(key,d,prev){
 check(d);const payload={},order={}
 for(let k of buckets){
 const old=new Map((prev?.[k]||[]).map(x=>[x.id,JSON.stringify(x)])),items={}
 order[k]=d[k].map(x=>x.id)
 await Promise.all(d[k].map(async x=>{const raw=JSON.stringify(x);if(raw!==old.get(x.id))items[x.id]=await seal(key,raw,k+'/'+x.id);old.delete(x.id)}))
 for(let id of old.keys())items[id]=null
 if(Object.keys(items).length)payload[k]=items
 }
 payload.preferences??={}
 payload.preferences['_index']=await seal(key,JSON.stringify({order,hash:await digest(JSON.stringify(buckets.map(k=>d[k])))}),'index')
 return payload
}
export async function unseal(key,blob){
 const ix=JSON.parse(await open(key,blob.preferences._index,'index')),d={}
 for(let k of buckets)d[k]=await Promise.all(ix.order[k].map(async id=>{
 let x=JSON.parse(await open(key,blob[k][id],k+'/'+id));if(x.id!==id)throw Error('Повреждение идентификатора');return x
 }))
 if(await digest(JSON.stringify(buckets.map(k=>d[k])))!==ix.hash)throw Error('Нарушена целостность записей')
 return check(d)
}
export function reconcile(a,b){if(a!==b)throw Error('STALE_VERSION')}
export function applyPatch(s,delta){
 let data=structuredClone(s||Object.fromEntries(buckets.map(k=>[k,{}])))
 for(let [k,objs] of Object.entries(delta))for(let [id,v] of Object.entries(objs))if(v===null)delete data[k][id];else data[k][id]=v
 return data
}
const execute=(db,mode,work)=>new Promise((res,rej)=>{
 const tx=db.transaction('ciphertext',mode),s=tx.objectStore('ciphertext')
 let ret,error
 tx.oncomplete=()=>res(ret);tx.onabort=()=>rej(error||Error('Ошибка локального хранения'))
 work(s,x=>ret=x,e=>{error=e;tx.abort()})
})
export async function device(){
 const db=await new Promise((res,rej)=>{const req=indexedDB.open('mf-encrypted-v1-'+location.pathname,1);req.onupgradeneeded=()=>req.result.createObjectStore('ciphertext');req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)})
 return {mode:'device',read:(id,meta)=>execute(db,'readonly',(s,done)=>{let q=s.get(id||'book');q.onsuccess=()=>done(meta?{rev:q.result?.rev||0}:q.result||{rev:0,copies:[]})}),
 write:(rev,keySalt,delta,reason)=>execute(db,'readwrite',(s,done,fail)=>{
 let q=s.get('book');q.onsuccess=()=>{const old=q.result||{rev:0,copies:[]}
 if(rev!==old.rev)return fail(Error('STALE_VERSION'))
 let copies=[...old.copies]; if(!reason&&rev&&old.changed.slice(0,7)!==today().slice(0,7))reason='month'
 if(reason&&rev){let id=uid();s.put({...old,copies:[]},id);copies.unshift({id,rev,date:new Date().toISOString(),reason});if(copies.length>24)s.delete(copies.pop().id)}
 s.put({salt:keySalt,rev:rev+1,data:applyPatch(old.data,delta),changed:new Date().toISOString(),copies},'book');done(rev+1)
 }})}
}
export async function connect(driver,phrase,packet){
 if(!packet.rev&&phrase.length<12)throw Error('Нужно минимум 12 символов')
 const keySalt=packet.salt||salt(),key=await derive(phrase,keySalt)
 let prev=packet.rev?await unseal(key,packet.data):null,rev=packet.rev
 async function save(d,reason){
 const delta=await changes(key,d,prev)
 const nextRev=await driver.write(rev,keySalt,delta,reason)
 reconcile(nextRev,rev+1);rev=nextRev;prev=d
 }
 if(!prev)await save(blank())
 return {driver,save,readCopy:async id=>unseal(key,(await driver.read(id)).data),get data(){return prev},get rev(){return rev},probe:async()=>reconcile(rev,(await driver.read(null,true))?.rev||0)}
}
