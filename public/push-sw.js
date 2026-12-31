// Push notifications + app-shell static asset caching.
// API routes and HTML navigations are never cached here.
const HOME = '/social';
const STATIC_CACHE = 'undone-static-v1';
const MEDIA_CACHE = 'undone-media-v1';
const MAX_MEDIA_ENTRIES = 120;
const CORE_PRECACHE_URLS = ['/icon-192.png', '/icon-512.png', '/undone-logo-transparent.svg'];

const isImmutableStaticPath = (pathname) =>
  pathname.startsWith('/_next/static/') ||
  pathname.startsWith('/logos/') ||
  pathname.startsWith('/icons/') ||
  CORE_PRECACHE_URLS.includes(pathname);

const isMediaPath = (pathname) =>
  pathname.startsWith('/images/') || pathname === '/pdf.worker.min.mjs';

const isCacheableResponse = (response) =>
  Boolean(response && response.ok && response.status === 200 && response.type === 'basic');

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const overflow = keys.length - maxEntries;
    for (let i = 0; i < overflow; i += 1) {
      await cache.delete(keys[i]);
    }
  } catch {
    // Ignore Cache Storage quota/access errors.
  }
}

async function cacheFirst(request, cacheName) {
  let cache = null;
  try {
    cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) return cached;
  } catch {
    cache = null;
  }

  let response;
  try {
    response = await fetch(request);
  } catch {
    return Response.error();
  }

  if (cache && isCacheableResponse(response)) {
    try {
      await cache.put(request, response.clone());
    } catch {
      // Never fail a valid 200 OK network response because storage is full.
    }
  }
  return response;
}

async function staleWhileRevalidate(event, request, cacheName, maxEntries) {
  let cache = null;
  let cached = null;
  try {
    cache = await caches.open(cacheName);
    cached = await cache.match(request);
  } catch {
    cache = null;
    cached = null;
  }

  const networkPromise = fetch(request)
    .then(async (response) => {
      if (cache && isCacheableResponse(response)) {
        try {
          await cache.put(request, response.clone());
          await trimCache(cacheName, maxEntries);
        } catch {
          // Ignore storage quota errors after receiving a valid response.
        }
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }
  const fresh = await networkPromise;
  return fresh || Response.error();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(CORE_PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'WARM_ASSETS' || !Array.isArray(data.urls)) return;

  const targets = data.urls
    .filter((item) => typeof item === 'string')
    .slice(0, 20)
    .map((item) => {
      try {
        return new URL(item, self.location.origin);
      } catch {
        return null;
      }
    })
    .filter(
      (url) =>
        url &&
        url.origin === self.location.origin &&
        (isMediaPath(url.pathname) || isImmutableStaticPath(url.pathname)),
    );

  if (targets.length === 0) return;

  event.waitUntil(
    Promise.all(
      targets.map(async (url) => {
        const cacheName = isImmutableStaticPath(url.pathname) ? STATIC_CACHE : MEDIA_CACHE;
        const cache = await caches.open(cacheName);
        const existing = await cache.match(url.href);
        if (existing) return;
        const response = await fetch(url.href).catch(() => null);
        if (isCacheableResponse(response)) {
          await cache.put(url.href, response);
        }
      }),
    ).then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(
            (name) =>
              (name.startsWith('undone-static-') || name.startsWith('undone-media-')) &&
              name !== STATIC_CACHE &&
              name !== MEDIA_CACHE,
          )
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode === 'navigate') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const { pathname } = url;
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/data/') ||
    pathname.startsWith('/_next/image')
  ) {
    return;
  }

  if (isImmutableStaticPath(pathname)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  if (isMediaPath(pathname)) {
    event.respondWith(staleWhileRevalidate(event, request, MEDIA_CACHE, MAX_MEDIA_ENTRIES));
  }
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const pulse = await fetch('/api/social/pulse', { credentials: 'include' }).then((response) => response.json()).catch(() => null);
    const note = pulse && pulse.latest;
    await self.registration.showNotification(note ? note.title : 'Undone', {
      body: note ? note.body : 'Somebody knocked on your window.', icon: '/icon-192.png', badge: '/icon-192.png', tag: note ? note.id : 'undone', data: (note && note.href) || HOME,
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const asked = new URL(event.notification.data || HOME, self.location.origin);
    const to = asked.origin === self.location.origin ? asked.href : new URL(HOME, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // The page it leads to, else one that shows the social page anyway.
    const open = windows.find((page) => page.url === to) || windows.find((page) => new URL(page.url).pathname === HOME);
    if (!open) return self.clients.openWindow(to);
    await open.focus();
    // Only pages under this worker's care may be moved.
    return open.url === to ? undefined : open.navigate(to).catch(() => self.clients.openWindow(to));
  })());
});
