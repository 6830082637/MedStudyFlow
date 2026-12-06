const CACHE_NAME = 'mt-studyflow-v39';
const APP_FILES = [
  './',
  './index.html',
  './styles.css',
  './design-system.css',
  './appearance.js',
  './mt-studyflow-icon-192.webp',
  './assets/fonts/fc-vision-rounded.part-01.bin',
  './assets/fonts/fc-vision-rounded.part-02.bin',
  './assets/fonts/fc-vision-rounded.part-03.bin',
  './assets/fonts/fc-vision-rounded.part-04.bin',
  './assets/fonts/fc-vision-rounded.part-05.bin',
  './assets/fonts/fc-vision-rounded.part-06.bin',
  './assets/fonts/fc-vision-rounded.part-07.bin',
  './assets/fonts/fc-vision-rounded.part-08.bin',
  './app.js',
  './quizgen-text.js',
  './icalendar-core.js',
  './spaced-repetition.js',
  './analytics-core.js',
  './study-planner-core.js',
  './manifest.json',
  './supabase-config.js',
  './cloud.js',
  './sync-core.js',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) return client.focus();
    }
    if (self.clients.openWindow) return self.clients.openWindow('./');
    return undefined;
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isAppAsset =
    url.origin === self.location.origin &&
    (request.mode === 'navigate' || /\.(html|js|css|json)$/i.test(url.pathname));

  if (isAppAsset) {
    // Prefer the deployed app files; use the cache only when the network is unavailable.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response || !response.ok) return response;
          return caches.open(CACHE_NAME).then((cache) =>
            cache.put(request, response.clone()).then(() => response)
          );
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          if (request.mode === 'navigate') return caches.match('./index.html');
          return Response.error();
        })
    );
    return;
  }

  // Cache-first for other static resources, preserving offline icons and images.
  event.respondWith(
    caches.match(request).then((cached) =>
      cached || fetch(request).catch(() => Response.error())
    )
  );
});
