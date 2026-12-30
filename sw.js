const CACHE_NAME = 'pharmacu-flashcard-private-v35';
const ASSETS = [
  './',
  './index.html',
  './infographics.html',
  './flashcard-data-offline.js',
  './manifest.json',
  './assets/infographic-hub.css',
  './assets/infographic-hub.js',
  './assets/lobby-art/subjects.js',
  './assets/lobby-art/subject-icon-helper.js',
  './assets/flashcard-paper-editor.js?v=1',
  './assets/fe/fe-mode.css?v=26',
  './assets/fe/fe-catalog-data.js?v=23',
  './assets/fe/fe-full-repo-index.js?v=21',
  './assets/fe/fe-audio.js?v=21',
  './assets/fe/fe-cloud.js?v=21',
  './assets/fe/fe-engine.js?v=23',
  './assets/fe/fe-combat.js?v=24',
  './assets/fe/fe-progression.js?v=24',
  './assets/fe/fe-atlas.js?v=24',
  './assets/fe/fe-ui.js?v=25',
  './assets/fe/fe-mode.js?v=25',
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
  // Network-first for HTML/JS/JSON on same-origin so updates deploy immediately, falling back to cache offline
  if (url.origin === self.location.origin && (
    e.request.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.json') ||
    url.pathname.endsWith('/')
  )) {
    e.respondWith(
      fetch(e.request).then((netRes) => {
        if (netRes && netRes.ok) {
          const copy = netRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy));
        }
        return netRes;
      }).catch(() => caches.match(e.request))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((res) => {
      return res || fetch(e.request);
    })
  );
});
