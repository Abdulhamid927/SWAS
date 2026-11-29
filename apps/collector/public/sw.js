/* SWAS Collector offline cache (production build only).
   - The app's own files: served from cache first, so the app opens with no network.
   - /app/ (the server): always the network, never cached here. Records waiting to send
     are kept by the app itself, not by this file. */
const CACHE = 'swas-collector-v3'
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/onboarding/gate.jpg', '/onboarding/scan-close.jpg', '/onboarding/road.jpg', '/onboarding/team.jpg'])))
  self.skipWaiting()
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/app/')) return
  // Page loads: the cached app shell when offline
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')))
    return
  }
  // Built files have hashed names, so a cached copy is always right
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(e.request, copy))
          }
          return res
        }),
    ),
  )
})
