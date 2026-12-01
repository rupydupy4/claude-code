// Always fetch ShopScout's own pages fresh (GitHub Pages lets phones keep an old copy for 10 minutes,
// so an update wouldn't show straight away). Shop searches go to the shops directly and aren't touched.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // the page itself: always ask the server (a quick "not changed" when nothing's new); files are version-tagged
  if (req.mode === 'navigate') e.respondWith(fetch(req, { cache: 'no-cache' }).catch(() => fetch(req)));
});
