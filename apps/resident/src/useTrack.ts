/* One shared "Track your collector" feed for the whole app: asks the server every 20 s while the collector is
   coming (every 2 min otherwise, and never while the app is in the background), and raises the
   "nearly there" and "collected" alerts once, even when Home and the tracking page are both open. */
import { useSyncExternalStore } from 'react'
import { res } from './api'
import { enablePush, pushOn } from './push'
import { alertFor, refreshMs } from './track'
import type { Track } from './types'

/** phone: are alerts on a locked phone working here ('ask' = not allowed yet, 'blocked' = the resident said no in the browser) */
export type PhoneAlerts = 'on' | 'ask' | 'blocked' | 'unsupported'
type State = { track: Track | null; error: string; toast: { title: string; body: string } | null; phone: PhoneAlerts }
let state: State = { track: null, error: '', toast: null, phone: 'unsupported' }
const listeners = new Set<() => void>()
const set = (s: Partial<State>) => {
  state = { ...state, ...s }
  listeners.forEach((l) => l())
}

let timer: ReturnType<typeof setTimeout> | null = null
let busy = false

async function poll() {
  if (timer) clearTimeout(timer)
  timer = null
  if (busy || listeners.size === 0) return
  busy = true
  try {
    const t = await res<Track>('/track')
    const alert = alertFor(state.track?.state ?? null, t, t.notify)
    set({ track: t, error: '', ...(alert ? { toast: alert } : {}) })
    // A phone signed up for push gets the alert from the server; don't show it twice
    if (alert && state.phone !== 'on') systemAlert(alert)
  } catch (e) {
    set({ error: (e as Error).message })
  } finally {
    busy = false
    if (listeners.size && document.visibilityState === 'visible') timer = setTimeout(() => void poll(), refreshMs(state.track))
  }
}

/** A phone notification too, when the resident has allowed them (Android Chrome needs the service worker's way) */
function systemAlert(a: { title: string; body: string }) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const opts = { body: a.body, icon: '/icon-192.png', tag: 'swas-track' }
    void navigator.serviceWorker
      ?.getRegistration()
      .then((r) => {
        if (r) return r.showNotification(a.title, opts)
        new Notification(a.title, opts)
      })
      .catch(() => undefined)
    if (!navigator.serviceWorker) new Notification(a.title, opts)
  } catch {
    /* not supported on this phone: the in-app alert still shows */
  }
}

const onVisible = () => {
  if (document.visibilityState === 'visible') void poll()
}

function subscribe(l: () => void) {
  listeners.add(l)
  if (listeners.size === 1) {
    document.addEventListener('visibilitychange', onVisible)
    void poll()
    void checkPhone(false)
  }
  return () => {
    listeners.delete(l)
    if (listeners.size === 0) {
      document.removeEventListener('visibilitychange', onVisible)
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}

export function useTrack() {
  return useSyncExternalStore(subscribe, () => state)
}

/** Ask again now (after a switch is changed, or "Try again") */
export const refreshTrack = () => void poll()
export const closeToast = () => set({ toast: null })

/** Where locked-phone alerts stand on this phone; with `ask`, also asks for permission (only from a tap) */
async function checkPhone(ask: boolean) {
  const ok = typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window
  if (!ok) return set({ phone: 'unsupported' })
  // Already allowed: make sure the server has this phone (the browser may have changed its address)
  const on = Notification.permission === 'granted' ? (await enablePush(false)) || (await pushOn()) : ask ? await enablePush(true) : false
  set({ phone: on ? 'on' : Notification.permission === 'denied' ? 'blocked' : 'ask' })
}

/** "Allow alerts on this phone" */
export const allowPhoneAlerts = () => checkPhone(true)

/** The "Notify me when collected" switch. Turning it on also asks the phone for permission to show alerts. */
export async function setNotify(on: boolean) {
  if (state.track) set({ track: { ...state.track, notify: on } })
  // Asked straight away, still inside the tap (some phones refuse to ask later)
  if (on && state.phone === 'ask') void checkPhone(true)
  try {
    await res('/track/notify', { body: { on } })
  } catch (e) {
    if (state.track) set({ track: { ...state.track, notify: !on } })
    throw e
  }
}

export async function rate(rating: number) {
  const before = state.track?.rating ?? null
  if (state.track) set({ track: { ...state.track, rating } })
  try {
    await res('/track/rating', { body: { rating } })
  } catch (e) {
    if (state.track) set({ track: { ...state.track, rating: before } })
    throw e
  }
}
