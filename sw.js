const CACHE="local-apps-shell-281";
const ASSETS=/* mnml:assets */[];
const ALIASES=/* mnml:aliases */{};
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith("phone-monitor-")||k.startsWith("local-apps-shell-"))&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==self.location.origin||u.pathname.startsWith("/api/"))return;if(e.request.mode==="navigate"){e.respondWith(fetch(e.request).catch(()=>ALIASES[u.pathname]?Response.redirect(new URL(ALIASES[u.pathname]+u.search,self.location.origin),308):caches.match(ASSETS.includes(u.pathname)?u.pathname:ASSETS.includes(u.pathname+"/")?u.pathname+"/":"/")));return;}if(ASSETS.includes(u.pathname))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));});
