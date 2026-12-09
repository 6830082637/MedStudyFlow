const CACHE_NAME = 'mt-studyflow-v66';
const APP_FILES = [
  './',
  './index.html',
  './styles.css',
  './design-system.css',
  './assets/fonts/fc-minimal-regular.woff2',
  './assets/fonts/fc-minimal-bold.woff2',
  './assets/fonts/fc-minimal-italic.woff2',
  './assets/fonts/fc-minimal-bold-italic.woff2',
  './appearance.js',
  './mt-studyflow-logo.svg',
  './workspace-icons-sprite.svg',
  './sidebar-background-decor.svg',
  './sidebar-background-dark.svg',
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
