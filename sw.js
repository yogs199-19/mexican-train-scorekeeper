/* App shell only; user scores and photos are never transmitted or cached here. */
const SHELL=["./","./manifest.webmanifest","./manifest.webmanifest?v=5","./icon-192.png","./icon-512.png","./icon-maskable-512.png","./photo-worker.js","./cloud-config.js","./cloud.js"];
const ROOT=new URL("./",self.registration.scope).href;
const CACHE_PREFIX="mexican-train-shell:"+ROOT+":";
const CACHE=CACHE_PREFIX+"v5";
self.addEventListener("install",event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Make sure a sign-in redirect has not been cached in place of the app.
  const home=await fetch(new Request(ROOT+"?shell=5",{credentials:"include",cache:"reload"}));
  const body=await home.clone().text();
  if(!home.ok||!body.includes("manifest.webmanifest?v=5")||!body.includes("mexican-train-app-v2"))throw Error("App shell not available");
  await cache.put(ROOT,home);
  for(const asset of SHELL.slice(1)){
   const url=new URL(asset,ROOT).href, response=await fetch(new Request(url,{credentials:"include",cache:"reload"}));
   if(!response.ok)throw Error("Missing app asset");
   await cache.put(url,response);
  }
  await self.skipWaiting();
 })());
});
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 const names=await caches.keys();await Promise.all(names.filter(n=>n.startsWith(CACHE_PREFIX)&&n!==CACHE).map(n=>caches.delete(n)));await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=="GET"||url.origin!==new URL(ROOT).origin)return;
 const rootPath=new URL(ROOT).pathname;
 if(request.mode==="navigate"&&(url.pathname===rootPath||url.pathname===rootPath+"index.html")){
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return (await cache.match(ROOT))||fetch(request)})());return;
 }
 const allowed=SHELL.slice(1).some(item=>new URL(item,ROOT).href===url.href);
 if(allowed)event.respondWith((async()=>{const cache=await caches.open(CACHE);return (await cache.match(url.href))||fetch(request)})());
});
