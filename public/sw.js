// Keeps the guest/staff menu usable when restaurant wifi drops.
// Menu pages: network first, last good copy when offline. Build assets: cache first (their URLs are content-hashed).
const CACHE = 'menu-v2';

self.addEventListener('install', () => self.skipWaiting());
// Drop older caches, so a new worker never serves files an old one stored.
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  if (url.pathname.startsWith('/_next/static/') || url.pathname === '/icon.svg') {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    })));
    return;
  }

  // The app's front door is a redirect the server decides; offline, a table tablet still gets its saved menu.
  if (url.pathname === '/start') {
    e.respondWith(fetch(e.request).catch(async () => {
      const cache = await caches.open(CACHE);
      const saved = (await cache.keys()).find((r) => new URL(r.url).pathname.startsWith('/r/') && !r.url.includes('_rsc'));
      // A redirect, not the page itself: the router needs the menu at its own address.
      return saved ? Response.redirect(saved.url, 302) : Response.error();
    }));
    return;
  }

  if (url.pathname.startsWith('/r/')) {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || Response.error())));
  }
});
