/* Geez Squad service worker.
   - Pages and APIs always use the network (with navigation preload); when offline, a page
     request gets the branded offline screen. Nothing personal is ever cached.
   - Build assets under /_next/static/ are content-hashed, so they are cached on first use and
     served from the cache afterwards: the app opens faster and keeps its look offline.
   - The public offline screen, its script and the icons are cached on install.
   - Versioned pose assets (vision bundle, WASM, models) are cached on first use.
   - A new worker waits until the page asks it to take over (the app shows "Update ready"). */
const CACHE = 'geez-public-offline-v2';
const PUBLIC_ASSETS = ['/offline.html', '/offline.js', '/pwa/icon-192.png', '/pwa/icon-512.png'];
const STATIC_CACHE = 'geez-static-v1';
const STATIC_LIMIT = 240;
// Must equal POSE_ASSET_BASE in src/lib/pose-assets.ts (build-checked by prepare-assets).
const POSE_ASSET_BASE = '/pose-assets/mp0.10.35-27563efb7a';
// The URL prefix is content-addressed, so a cached response never goes stale. A new asset
// version gets a new cache name and the old one is deleted on activate.
const POSE_CACHE = `geez-pose-assets-${POSE_ASSET_BASE.split('/').pop()}`;
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PUBLIC_ASSETS)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith('geez-public-offline-') && key !== CACHE) ||
              (key.startsWith('geez-static-') && key !== STATIC_CACHE) ||
              (key.startsWith('geez-pose-assets-') && key !== POSE_CACHE),
          )
          .map((key) => caches.delete(key)),
      );
      if (self.registration?.navigationPreload)
        await self.registration.navigationPreload.enable().catch(() => {});
      await self.clients?.claim();
    })(),
  );
});
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
function safeNotificationTarget(value) {
  if (typeof value !== 'string') return '/app';
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return '/app';
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) return '/app';
    const path = parsed.pathname;
    if (
      path === '/app' ||
      path.startsWith('/app/') ||
      path === '/demo' ||
      path.startsWith('/demo/')
    )
      return `${path}${parsed.search}${parsed.hash}`;
  } catch {}
  return '/app';
}
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = safeNotificationTarget(event.notification?.data?.url);
  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const origin = self.location.origin;
      for (const client of list) {
        if (!client.url) continue;
        try {
          const current = new URL(client.url);
          if (current.origin !== origin || current.pathname !== '/app') continue;
          // Avoid disrupting a camera session or an unsaved workout.
          if (['studio', 'practice'].includes(current.searchParams.get('view'))) continue;
        } catch {
          continue;
        }
        if ('navigate' in client && client.url !== origin + target) {
          await client.navigate(target).catch(() => {});
        }
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })(),
  );
});
async function trim(cache, limit) {
  const keys = await cache.keys();
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)),
  );
}
async function cacheFirst(request, name, limit) {
  const cache = await caches.open(name);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // Only complete same-origin responses; a partial (206) or failed response is not cached.
  if (response.status === 200 && response.type === 'basic') {
    await cache.put(request, response.clone()).catch(() => {});
    if (limit) void trim(cache, limit).catch(() => {});
  }
  return response;
}
async function page(event) {
  try {
    const preloaded = await event.preloadResponse;
    if (preloaded) return preloaded;
    return await fetch(event.request);
  } catch {
    return (await caches.match('/offline.html')) || Response.error();
  }
}
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(page(event));
  } else if (url.pathname.startsWith('/_next/static/') && !event.request.headers.has('range')) {
    event.respondWith(cacheFirst(event.request, STATIC_CACHE, STATIC_LIMIT));
  } else if (PUBLIC_ASSETS.includes(url.pathname) && !url.search) {
    event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
  } else if (
    url.pathname.startsWith(`${POSE_ASSET_BASE}/`) &&
    !url.search &&
    !event.request.headers.has('range')
  ) {
    event.respondWith(cacheFirst(event.request, POSE_CACHE, 0));
  }
});
