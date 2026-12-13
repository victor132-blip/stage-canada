const V='sc-20261213c';
const SHELL=['./','index.html','style.css?v=20261213c','app.js?v=20261213c','data.enc.json','pois.json','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png',
 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css','https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!=='sc-tiles').map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET')return;
  // map tiles: cache first, keep a few thousand
  if(u.hostname.endsWith('basemaps.cartocdn.com')){
    e.respondWith(caches.open('sc-tiles').then(async c=>{const hit=await c.match(e.request);if(hit)return hit;
      try{const r=await fetch(e.request);if(r.ok){c.put(e.request,r.clone());c.keys().then(k=>{if(k.length>3000)for(const x of k.slice(0,500))c.delete(x)})}return r}catch(err){return new Response('',{status:504})}}));
    return;
  }
  const shell=u.origin===location.origin||u.hostname==='unpkg.com'||u.hostname.includes('fonts.g');
  if(!shell)return; // APIs: network only
  // app files: network first (fresh), fall back to cache offline
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cl=r.clone();caches.open(V).then(c=>c.put(e.request,cl))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(h=>h||caches.match('index.html'))));
});
