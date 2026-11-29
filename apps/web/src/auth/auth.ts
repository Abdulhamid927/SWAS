/* ------------------------------------------------------------------
   Dashboard sign-in.
   The SWAS server checks the username and password; this file keeps
   a note of who is signed in for this browser:
   - "Keep me signed in" on: 7 days (localStorage)
   - off: until the browser tab is closed, max 8 hours (sessionStorage)
   Too many wrong tries: the server answers 429 and the form waits 30 seconds.
   The SWAS server (apps/api) checks the password and sets an
   httpOnly cookie; the dashboard never sees the token.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { api, ApiError, setUnauthorizedHandler } from '../pilot/api'

const KEY = 'swas.session'
const HOUR = 3600_000

/** super_admin: everything, including the admin team. operations: day-to-day work. viewer: look and download only. */
export type AdminRole = 'super_admin' | 'operations' | 'viewer'
export const ROLE_LABEL: Record<AdminRole, string> = { super_admin: 'Super admin', operations: 'Operations', viewer: 'Viewer' }
export const roleLabel = (r: string | undefined) => ROLE_LABEL[r as AdminRole] ?? 'Admin'

export interface Session {
  /** The admin's id (used to find their profile picture); missing on older saved sign-ins until the next check */
  id?: string
  username: string
  name: string
  role: AdminRole | string
  expires: number
  /** Always 'api' now (signed in on the SWAS server); old saved 'local' sessions are ignored */
  source?: 'api' | 'local'
}

/* ---------------- storage (wrapped: it can be blocked) ---------------- */
function readStore(store: () => Storage): Session | null {
  try {
    const raw = store().getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Session
    // Old offline "Full demo" sign-ins are no longer valid
    if (!s.expires || s.expires < Date.now() || s.source !== 'api') {
      store().removeItem(KEY)
      return null
    }
    return s
  } catch {
    return null
  }
}
let memory: Session | null = null // fallback if storage is unavailable
function load(): Session | null {
  return readStore(() => localStorage) ?? readStore(() => sessionStorage) ?? (memory && memory.expires > Date.now() ? memory : null)
}

let current = load()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const useSession = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
/** The signed-in admin's role (the server enforces it; the dashboard uses it to hide what they can't do) */
export const useRole = (): AdminRole | undefined => {
  const r = useSession()?.role
  return r === 'super_admin' || r === 'operations' || r === 'viewer' ? r : undefined
}
export const isSignedIn = () => {
  if (current && current.expires < Date.now()) signOut()
  return !!current
}

/* ---------------- lockout: the server says when there were too many tries ---------------- */
const LOCK_MS = 30_000
let lockedUntil = 0
export const lockRemaining = () => Math.max(0, lockedUntil - Date.now())

export type SignInResult = { ok: true } | { ok: false; error: string; lockedMs?: number }

export async function signIn(username: string, password: string, remember: boolean): Promise<SignInResult> {
  if (lockRemaining()) return { ok: false, error: 'Too many wrong tries. Wait a moment and try again.', lockedMs: lockRemaining() }
  const user = username.trim().toLowerCase()
  if (!user || !password) return { ok: false, error: 'Enter your username and password.' }

  try {
    const r = await api<{ admin: { id?: string; username: string; name: string; role: AdminRole } }>('/auth/login', { body: { username: user, password, remember }, quiet401: true })
    return start({ id: r.admin.id, username: r.admin.username, name: r.admin.name, role: r.admin.role, source: 'api' }, remember)
  } catch (e) {
    if (e instanceof ApiError && !e.offline) {
      if (e.status === 429) {
        lockedUntil = Date.now() + LOCK_MS
        return { ok: false, error: e.message, lockedMs: LOCK_MS }
      }
      return { ok: false, error: e.message }
    }
    // Server unreachable: there is no offline sign-in any more (the dashboard only shows real data)
    return { ok: false, error: 'Can’t reach the SWAS server. Check the internet connection and try again.' }
  }
}

function start(who: Omit<Session, 'expires'>, remember: boolean): SignInResult {
  byUser = false
  const session: Session = { ...who, expires: Date.now() + (remember ? 7 * 24 * HOUR : 8 * HOUR) }
  current = session
  memory = session
  try {
    ;(remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(session))
  } catch {
    /* storage blocked: the in-memory session still works until the page reloads */
  }
  emit()
  return { ok: true }
}

/* Set when the admin presses Log out, so the guard shows "You've signed out" instead of a plain redirect */
let byUser = false
export const signedOutByUser = () => byUser
export const clearSignedOutFlag = () => {
  byUser = false
}

export function signOut(user = false) {
  // End the server session too (clears the cookie); ignore if the server is down
  if (current?.source === 'api') void api('/auth/logout', { body: {}, quiet401: true }).catch(() => {})
  byUser = user
  current = null
  memory = null
  try {
    localStorage.removeItem(KEY)
    sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
  emit()
}

/** The server ended the sign-in (expired, password changed elsewhere): sign out here too */
setUnauthorizedHandler(() => {
  if (current?.source === 'api') {
    current = null
    memory = null
    try {
      localStorage.removeItem(KEY)
      sessionStorage.removeItem(KEY)
    } catch {
      /* ignore */
    }
    emit()
  }
})

/** On page load: make sure a saved server sign-in is still valid */
export async function verifySession() {
  if (current?.source !== 'api') return
  try {
    const r = await api<{ admin: { id?: string; username: string; name: string; role: AdminRole } }>('/auth/me')
    // A super admin may have changed this admin's name or role since they signed in
    if (current && (current.role !== r.admin.role || current.name !== r.admin.name || (r.admin.id && current.id !== r.admin.id))) {
      current = { ...current, id: r.admin.id ?? current.id, name: r.admin.name, role: r.admin.role }
      memory = current
      try {
        const store = localStorage.getItem(KEY) ? localStorage : sessionStorage
        store.setItem(KEY, JSON.stringify(current))
      } catch {
        /* storage blocked: the in-memory session is updated */
      }
      emit()
    }
  } catch {
    /* 401 signs out via the handler above; offline keeps the session for when the server is back */
  }
}
