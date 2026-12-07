/* Alerts on a locked phone: registers the small service worker (public/sw.js) and signs this phone up with the
   SWAS server. Only after the resident turns on "Notify me when collected" and allows alerts. Every step can fail
   quietly (old phone, private window, iPhone without "Add to Home Screen"): the in-app alerts still work. */
import { res } from './api'

const SW = `${import.meta.env.BASE_URL}sw.js`
const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined'

/** The service worker's registration (made if needed) */
export async function swRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  try {
    return (await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)) ?? (await navigator.serviceWorker.register(SW, { scope: import.meta.env.BASE_URL }))
  } catch {
    return null
  }
}

function keyBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

/** Is this phone signed up for locked-phone alerts right now */
export async function pushOn(): Promise<boolean> {
  if (!supported() || Notification.permission !== 'granted') return false
  const reg = await swRegistration()
  return !!(await reg?.pushManager.getSubscription().catch(() => null))
}

/** Sign this phone up (asks for permission only when `ask` is true, which must come from a tap) */
export async function enablePush(ask: boolean): Promise<boolean> {
  if (!supported()) return false
  try {
    if (Notification.permission === 'default' && ask) await Notification.requestPermission()
    if (Notification.permission !== 'granted') return false
    const reg = await swRegistration()
    if (!reg) return false
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      const { key } = await res<{ key: string }>('/push/key')
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) })
    }
    const j = sub.toJSON()
    await res('/push/subscribe', { body: { endpoint: j.endpoint, keys: j.keys } })
    return true
  } catch {
    return false
  }
}

/** On signing out: this phone stops getting this account's alerts */
export async function disablePush() {
  try {
    const reg = await swRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return
    await res('/push/unsubscribe', { body: { endpoint: sub.endpoint } }).catch(() => undefined)
    await sub.unsubscribe()
  } catch {
    /* nothing to undo */
  }
}
