const prefix='personal-finance-shell-'+self.registration.scope+'-',cache=prefix+'47fdaa36ab2c',files=["./app-a14499a763e9.css","./cyrillic.woff2","./icon-180.png","./icon-192.png","./icon-512.png","./index.html","./latin.woff2","./main-7c96f868b2be.js","./manifest.webmanifest","./mark.svg"],url=x=>new URL(x,self.registration.scope).href
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files.map(url)))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==cache)await caches.delete(k);await self.clients.claim()})()))
self.addEventListener('fetch',e=>{
 const req=e.request
 if(req.method!=='GET'||!req.url.startsWith(self.registration.scope)||new URL(req.url).search)return
 const path=req.mode==='navigate'&&req.url===self.registration.scope?url('./index.html'):req.url
 if(!files.some(x=>url(x)===path))return
 e.respondWith(caches.open(cache).then(async c=>await c.match(path)||fetch(req)))
})
