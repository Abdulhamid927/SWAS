/* The phone's location: followed while the app is open, and a fresh fix for each pickup */
import { useSyncExternalStore } from 'react'

export interface Fix {
  lat: number
  lng: number
  accuracy: number
  at: number
}
type GeoState = { fix: Fix | null; error: 'denied' | 'unavailable' | null }

let geo: GeoState = { fix: null, error: null }
const listeners = new Set<() => void>()
const set = (g: GeoState) => {
  geo = g
  listeners.forEach((l) => l())
}
const toFix = (p: GeolocationPosition): Fix => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), at: p.timestamp })

let watching = false
export function watchLocation() {
  if (watching || !('geolocation' in navigator)) {
    if (!('geolocation' in navigator)) set({ fix: null, error: 'unavailable' })
    return
  }
  watching = true
  navigator.geolocation.watchPosition(
    (p) => set({ fix: toFix(p), error: null }),
    (e) => set({ fix: geo.fix, error: e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
    { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
  )
}

export const useLocation = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => geo,
  )

/** A location for a pickup: a fresh reading if one comes within a few seconds, else the latest one under 2 minutes old */
export function currentFix(waitMs = 8000): Promise<Fix | null> {
  const recent = geo.fix && Date.now() - geo.fix.at < 120_000 ? geo.fix : null
  if (!('geolocation' in navigator)) return Promise.resolve(recent)
  return new Promise((resolve) => {
    if (recent && Date.now() - recent.at < 10_000) return resolve(recent)
    const t = setTimeout(() => resolve(recent), waitMs)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(t)
        const f = toFix(p)
        set({ fix: f, error: null })
        resolve(f)
      },
      () => {
        clearTimeout(t)
        resolve(recent)
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: waitMs },
    )
  })
}

/* ---------------- live position for the admins' map ----------------
   While the app is open and signed in, send the latest GPS fix about every 30 seconds.
   Phones only allow this while the app is on screen; when it's closed, nothing is sent. */
let sharing: ReturnType<typeof setInterval> | null = null
export function sharePosition(send: (p: { lat: number; lng: number; accuracy: number | null; at: string }) => Promise<unknown>) {
  if (sharing) return
  let lastSent = 0
  const tick = () => {
    const f = geo.fix
    if (!f || document.visibilityState !== 'visible' || !navigator.onLine) return
    if (Date.now() - f.at > 60_000 || f.at === lastSent) return
    lastSent = f.at
    void send({ lat: f.lat, lng: f.lng, accuracy: f.accuracy, at: new Date(f.at).toISOString() }).catch(() => {})
  }
  sharing = setInterval(tick, 30_000)
  setTimeout(tick, 3_000)
}
export function stopSharingPosition() {
  if (sharing) clearInterval(sharing)
  sharing = null
}
