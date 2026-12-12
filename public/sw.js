// Service worker: lets the victim page open with no internet.
const CACHE = 'disaster-live-v2';
const SHELL = [
  '/', '/index.html', '/styles.css', '/manifest.json', '/icon-192.png', '/icon-512.png',
  '/js/victim.js', '/js/db.js', '/js/common.js', '/js/cloud.js', '/js/firebase-config.js',
];
// Only these outside hosts are cached (Firebase SDK + Leaflet). Firestore's own network traffic is never touched.
const CACHEABLE_HOSTS = ['www.gstatic.com', 'unpkg.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  if (!sameOrigin && !CACHEABLE_HOSTS.includes(url.hostname)) return; // let the browser handle it

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error()));
      return cached || network; // cache first, refreshed in the background
    })
  );
});
