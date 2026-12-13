const CACHE="local-apps-shell-/* mnml:revision */";
const ASSETS=/* mnml:assets */[];
const ALIASES=/* mnml:aliases */{};

/** Revalidate through the HTTP cache and activate only after the entire batch succeeds. */
async function installShell(){
 const cache=await caches.open(CACHE);
 const requests=[];
 for(const url of ASSETS)requests.push(new Request(url,{cache:"no-cache"}));
 await cache.addAll(requests);
 await self.skipWaiting();
}
/** Remove only superseded application shells once a complete replacement is active. */
async function activateShell(){
 for(const key of await caches.keys()){
  if(key!==CACHE&&(key.startsWith("phone-monitor-")||key.startsWith("local-apps-shell-")))await caches.delete(key);
 }
 await self.clients.claim();
}
/** Serve current network responses and resolve canonical navigation offline, retaining queries. */
async function serve(request,url){
 try{return await fetch(request);}
 catch(error){
  if(ALIASES[url.pathname])return Response.redirect(new URL(ALIASES[url.pathname]+url.search,url.origin),308);
  const cache=await caches.open(CACHE);
  const cached=await cache.match(ASSETS.includes(url.pathname)?url.pathname:"/");
  if(!cached)throw error;
  return cached;
 }
}
self.addEventListener("install",/** Extend installation through the atomic precache. */ event=>event.waitUntil(installShell()));
self.addEventListener("activate",/** Keep the old shell until installation succeeds. */ event=>event.waitUntil(activateShell()));
self.addEventListener("fetch",/** Leave cross-origin, API and mutating requests to the browser. */ event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=="GET"||url.origin!==self.location.origin||url.pathname.startsWith("/api/"))return;
 if(request.mode==="navigate"||ASSETS.includes(url.pathname))event.respondWith(serve(request,url));
});
