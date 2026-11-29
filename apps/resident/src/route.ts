/* Which screen is showing, read from the web address. No router library: the app has few screens. */
import { useSyncExternalStore } from 'react'

export type Route =
  | { page: 'home' }
  | { page: 'pickups' }
  | { page: 'reports' }
  | { page: 'report'; id: string }
  | { page: 'new-report'; kind?: string; scanId?: string; missedDate?: string; binId?: string }
  | { page: 'sign-in' }
  | { page: 'sign-up' }

export function parseRoute(pathname: string, search: string): Route {
  const parts = pathname.split('/').filter(Boolean)
  const q = new URLSearchParams(search)
  const [first, second] = parts
  if (parts.length === 1 && first === 'pickups') return { page: 'pickups' }
  if (parts.length === 1 && first === 'sign-in') return { page: 'sign-in' }
  if (parts.length === 1 && first === 'sign-up') return { page: 'sign-up' }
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
      return '/'
    case 'pickups':
    case 'reports':
    case 'sign-in':
    case 'sign-up':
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

/** A small hand-over between screens: the email someone already typed */
export const carry = { email: '' }

/** Which menu item a screen belongs to (the tabs on a phone, the side menu on a computer). A new report has none. */
export function navFor(r: Route): 'home' | 'pickups' | 'reports' | null {
  if (r.page === 'home' || r.page === 'pickups' || r.page === 'reports') return r.page
  if (r.page === 'report') return 'reports'
  return null
}
