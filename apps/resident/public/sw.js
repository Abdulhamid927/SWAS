/* SWAS residents: shows "Track your collector" alerts when the phone is locked or the app is closed.
   It only handles alerts; it doesn't cache pages, so the app always loads fresh. */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data ? e.data.json() : {}
  } catch {
    d = { title: 'SWAS', body: e.data ? e.data.text() : '' }
  }
  const base = self.registration.scope.replace(/\/app\/$/, '/')
  e.waitUntil(
    self.registration.showNotification(d.title || 'SWAS', {
      body: d.body || '',
      icon: self.registration.scope + 'icon-192.png',
      badge: self.registration.scope + 'icon-192.png',
      tag: d.tag || 'swas-track',
      renotify: true,
      data: { url: new URL(d.url || '/track', base).href },
    }),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === new URL(url).origin && 'focus' in c) {
          c.navigate(url).catch(() => undefined)
          return c.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
