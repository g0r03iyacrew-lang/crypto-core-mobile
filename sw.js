/* Network-only service worker. Never present stale prices or old auth UI offline. */
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const n of await caches.keys())if(n.startsWith('core-mobile-'))await caches.delete(n);await self.clients.claim()})()));
