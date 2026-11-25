/* ------------------------------------------------------------------
   Dashboard sign-in (prototype).
   Checks the username and password against the salted hash in
   credentials.ts, then keeps a session for this browser:
   - "Keep me signed in" on: 7 days (localStorage)
   - off: until the browser tab is closed, max 8 hours (sessionStorage)
   Five wrong tries lock the form for 30 seconds.
   Sign-in order:
   1. The SWAS server (apps/api) checks the password and sets an
      httpOnly cookie. Pilot pages need this.
   2. Only if the server can't be reached: the sample login in
      credentials.ts, so the Full demo still opens offline.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { sampleAccount } from './credentials'
import { api, ApiError, setUnauthorizedHandler } from '../pilot/api'

const KEY = 'swas.session'
const HOUR = 3600_000

export interface Session {
  username: string
  name: string
  role: string
  expires: number
  /** 'api' = signed in on the SWAS server; 'local' = offline sample login (Full demo only) */
  source?: 'api' | 'local'
}

/* ---------------- storage (wrapped: it can be blocked) ---------------- */
function readStore(store: () => Storage): Session | null {
  try {
    const raw = store().getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Session
    if (!s.expires || s.expires < Date.now()) {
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
export const isSignedIn = () => {
  if (current && current.expires < Date.now()) signOut()
  return !!current
}

/* ---------------- password check ---------------- */
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
const fromHex = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)))

async function hashPassword(password: string, salt: string, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations }, key, 256)
  return hex(bits)
}

/* Compare without stopping at the first different character */
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/* ---------------- lockout after repeated failures ---------------- */
const MAX_TRIES = 5
const LOCK_MS = 30_000
let failures = 0
let lockedUntil = 0
export const lockRemaining = () => Math.max(0, lockedUntil - Date.now())

export type SignInResult = { ok: true } | { ok: false; error: string; lockedMs?: number }

export async function signIn(username: string, password: string, remember: boolean): Promise<SignInResult> {
  if (lockRemaining()) return { ok: false, error: 'Too many wrong tries. Wait a moment and try again.', lockedMs: lockRemaining() }
  const user = username.trim().toLowerCase()
  if (!user || !password) return { ok: false, error: 'Enter your username and password.' }

  // 1. The server decides when it's running
  try {
    const r = await api<{ admin: { username: string; name: string } }>('/auth/login', { body: { username: user, password, remember }, quiet401: true })
    return start({ username: r.admin.username, name: r.admin.name, role: 'Admin', source: 'api' }, remember)
  } catch (e) {
    if (e instanceof ApiError && !e.offline) {
      if (e.status === 429) {
        lockedUntil = Date.now() + LOCK_MS
        return { ok: false, error: e.message, lockedMs: LOCK_MS }
      }
      return { ok: false, error: e.message }
    }
    // Server unreachable: fall through to the offline sample login
  }

  let match = false
  try {
    const h = await hashPassword(password, sampleAccount.salt, sampleAccount.iterations)
    match = user === sampleAccount.username && sameText(h, sampleAccount.hash)
  } catch {
    return { ok: false, error: 'This browser can’t check passwords here. Open the dashboard on localhost or https.' }
  }

  if (!match) {
    failures++
    if (failures >= MAX_TRIES) {
      failures = 0
      lockedUntil = Date.now() + LOCK_MS
      return { ok: false, error: 'Too many wrong tries. The form is locked for 30 seconds.', lockedMs: LOCK_MS }
    }
    // Same message for a wrong username or password, so it doesn't reveal which usernames exist
    return { ok: false, error: `Wrong username or password. ${MAX_TRIES - failures} ${MAX_TRIES - failures === 1 ? 'try' : 'tries'} left before a short lock.` }
  }

  return start({ username: sampleAccount.username, name: sampleAccount.name, role: sampleAccount.role, source: 'local' }, remember)
}

function start(who: Omit<Session, 'expires'>, remember: boolean): SignInResult {
  failures = 0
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
    await api('/auth/me')
  } catch {
    /* 401 signs out via the handler above; offline keeps the session for when the server is back */
  }
}
