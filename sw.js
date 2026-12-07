const CACHE_NAME = 'pharmacu-flashcard-private-v10';
const ASSETS = [
  './',
  './index.html',
  './flashcard-data-offline.js',
  './manifest.json',
  './assets/fe/fe-mode.css?v=10',
  './assets/fe/fe-catalog-data.js?v=10',
  './assets/fe/fe-full-repo-index.js?v=10',
  './assets/fe/fe-audio.js?v=10',
  './assets/fe/fe-cloud.js?v=10',
  './assets/fe/fe-engine.js?v=10',
  './assets/fe/fe-combat.js?v=10',
  './assets/fe/fe-progression.js?v=10',
  './assets/fe/fe-ui.js?v=10',
  './assets/fe/fe-mode.js?v=10',
  './assets/fe/fe-catalog.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === self.location.origin && url.pathname.includes('/assets/fe/')) {
    e.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(e.request).then((cached) => {
          if (cached) return cached;
          return fetch(e.request).then((netRes) => {
            if (netRes && netRes.ok) cache.put(e.request, netRes.clone());
            return netRes;
          }).catch(() => cached);
        })
      )
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((res) => {
      return res || fetch(e.request);
    })
  );
});
