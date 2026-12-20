/* Don't cache credentials, API responses, or account data. Never replay v3.1. */
const C='core-mobile-35';
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('core-mobile-')&&name!==C)await caches.delete(name);
  await self.clients.claim();
})()));
// Network only: offline navigation must not present an obsolete trading interface.
