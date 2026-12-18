/* Cache static shell only: never cache OAuth tokens, API calls or spreadsheet data.
   On offline startup the shell can load, but the live data remains online-only. */
const CACHE = 'republica-operations-v3-shell-53';
const ASSETS = ['./','index.html','config.js','assets/base.css','assets/operations.css?v=53','assets/core.js?v=52','assets/demo.js?v=48','assets/legacy.js?v=52','assets/operations.js?v=53','assets/bar.js?v=52','assets/new-business.js?v=1','assets/boot.js','assets/google-loader.js','logo-white.png','logo.png','icon-192.png','icon-512.png','manifest.webmanifest'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate', event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('republica-operations-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const r=event.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==self.location.origin||u.hash)return;
  const allowed=ASSETS.some(x=>new URL(x,self.registration.scope).href===u.href);
  if(!allowed)return;
  event.respondWith(fetch(r).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(r,copy));}return res;}).catch(()=>caches.match(r).then(res=>res||new Response('Offline',{status:503}))));
});
