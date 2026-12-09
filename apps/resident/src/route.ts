/* Which screen is showing, read from the web address. No router library: the app has few screens. */
import { useSyncExternalStore } from 'react'

export type Route =
  | { page: 'home' }
  | { page: 'pickups' }
  | { page: 'track' }
  | { page: 'reports' }
  | { page: 'units' }
  | { page: 'report'; id: string }
  | { page: 'new-report'; kind?: string; scanId?: string; missedDate?: string; binId?: string }
  | { page: 'sign-in' }
  | { page: 'sign-up' }

export function parseRoute(pathname: string, search: string): Route {
  const parts = pathname.split('/').filter(Boolean)
  const q = new URLSearchParams(search)
  const [first, second] = parts
  if (parts.length === 1 && first === 'pickups') return { page: 'pickups' }
  if (parts.length === 1 && first === 'home') return { page: 'home' }
  if (parts.length === 1 && first === 'track') return { page: 'track' }
  if (parts.length === 1 && first === 'units') return { page: 'units' }
  // swaswaste.com/login and /register; the old /sign-in and /sign-up still work (bookmarks, in-app history)
  if (parts.length === 1 && (first === 'login' || first === 'sign-in')) return { page: 'sign-in' }
  if (parts.length === 1 && (first === 'register' || first === 'sign-up')) return { page: 'sign-up' }
  if (first === 'reports') {
    if (parts.length === 1) return { page: 'reports' }
    if (parts.length === 2 && second === 'new') {
      const r: Route = { page: 'new-report' }
      for (const k of ['kind', 'scanId', 'missedDate', 'binId'] as const) {
        const v = q.get(k)
        // A missed date must look like 2026-11-20; anything else is dropped
        if (v && (k !== 'missedDate' || /^\d{4}-\d{2}-\d{2}$/.test(v))) r[k] = v
      }
      return r
    }
    if (parts.length === 2) {
      try {
        return { page: 'report', id: decodeURIComponent(second) }
      } catch {
        return { page: 'home' } // a broken address, such as a cut-off %
      }
    }
  }
  return { page: 'home' }
}

/** The web address for a screen (the opposite of parseRoute) */
export function pathFor(r: Route): string {
  switch (r.page) {
    case 'home':
      return '/home'
    case 'sign-in':
      return '/login'
    case 'sign-up':
      return '/register'
    case 'pickups':
    case 'reports':
    case 'units':
    case 'track':
      return `/${r.page}`
    case 'report':
      return `/reports/${encodeURIComponent(r.id)}`
    case 'new-report': {
      const q = new URLSearchParams()
      for (const k of ['kind', 'scanId', 'missedDate', 'binId'] as const) if (r[k]) q.set(k, r[k]!)
      const s = q.toString()
      return `/reports/new${s ? `?${s}` : ''}`
    }
  }
}

const CHANGED = 'swas:route'

/** Open a screen (adds a step to the phone's back button) */
export function go(r: Route) {
  history.pushState(null, '', pathFor(r))
  dispatchEvent(new Event(CHANGED))
}

/** Open a screen in place of this one (no extra back step), for example after signing in */
export function replace(r: Route) {
  history.replaceState(null, '', pathFor(r))
  dispatchEvent(new Event(CHANGED))
}

// useSyncExternalStore needs the same value back until the address changes
let lastKey = ''
let lastRoute: Route = { page: 'home' }
function current(): Route {
  const key = location.pathname + location.search
  if (key !== lastKey) {
    lastKey = key
    lastRoute = parseRoute(location.pathname, location.search)
  }
  return lastRoute
}
function subscribe(l: () => void) {
  addEventListener('popstate', l)
  addEventListener(CHANGED, l)
  return () => {
    removeEventListener('popstate', l)
    removeEventListener(CHANGED, l)
  }
}
export const useRoute = () => useSyncExternalStore(subscribe, current)

/** A small hand-over between screens: the email someone already typed, and the screen a signed-out visitor asked for */
export const carry = { email: '', next: '' }

/** Where to go once signed in: the screen that was asked for (from carry.next), or home. Never back to a sign-in screen. */
export function afterSignIn(next: string): Route {
  if (!next) return { page: 'home' }
  const u = new URL(next, 'https://swaswaste.com')
  const r = parseRoute(u.pathname, u.search)
  return r.page === 'sign-in' || r.page === 'sign-up' ? { page: 'home' } : r
}

/** Which menu item a screen belongs to (the tabs on a phone, the side menu on a computer). A new report has none. */
export type MenuPage = 'home' | 'pickups' | 'reports' | 'units'
export function navFor(r: Route): MenuPage | null {
  if (r.page === 'home' || r.page === 'pickups' || r.page === 'reports' || r.page === 'units') return r.page
  if (r.page === 'report') return 'reports'
  if (r.page === 'track') return 'home'
  return null
}

/** The menu's pages: a household owner also lists their flats or units; a resident on an estate has none */
export function menuFor(kind: 'household' | 'resident'): MenuPage[] {
  return kind === 'household' ? ['home', 'pickups', 'reports', 'units'] : ['home', 'pickups', 'reports']
}
