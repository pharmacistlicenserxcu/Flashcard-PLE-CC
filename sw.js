const CACHE_NAME = 'pharmacu-flashcard-private-v14';
const ASSETS = [
  './',
  './index.html',
  './flashcard-data-offline.js',
  './manifest.json',
  './assets/fe/fe-mode.css?v=14',
  './assets/fe/fe-catalog-data.js?v=14',
  './assets/fe/fe-full-repo-index.js?v=14',
  './assets/fe/fe-audio.js?v=14',
  './assets/fe/fe-cloud.js?v=14',
  './assets/fe/fe-engine.js?v=14',
  './assets/fe/fe-combat.js?v=14',
  './assets/fe/fe-progression.js?v=14',
  './assets/fe/fe-ui.js?v=14',
  './assets/fe/fe-mode.js?v=14',
  './assets/fe/fe-catalog.json',
  './assets/fe/ui/fe_battle_frame.png',
  './assets/fe/ui/fe_promo_frame.png',
  './assets/fe/ui/fe_name_enemy.png',
  './assets/fe/ui/fe_name_player.png',
  './assets/fe/ui/fe_window_gold.png',
  './assets/fe/ui/fe_window_navy.png',
  './assets/fe/ui/icons/heroes.png',
  './assets/fe/ui/icons/bag.png',
  './assets/fe/ui/icons/shop.png',
  './assets/fe/ui/icons/map.png',
  './assets/fe/ui/icons/gold.png',
  './assets/fe/ui/icons/bgm_on.png',
  './assets/fe/ui/icons/bgm_off.png',
  './assets/fe/ui/icons/sfx_on.png',
  './assets/fe/ui/icons/sfx_off.png'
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
