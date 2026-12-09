/* Talking to the SWAS server, and remembering who is signed in on this phone.
   The sign-in lasts 90 days. Every localStorage use is wrapped in try/catch: private mode or a full phone must not break the app. */
import { useSyncExternalStore } from 'react'

export interface Resident {
  id: string
  name: string
  email: string
  propertyId: string | null
  /** From /res/me once loaded: a household owner sees Units, a resident on an estate does not */
  kind?: 'household' | 'resident'
}

/** A refusal from the server, or no network (status 0). `code` is the server's reason (not_found, rejected, wait, wrong, ...). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly retryAfter?: number,
  ) {
    super(message)
  }
  get offline() {
    return this.status === 0
  }
}

const OFFLINE = 'No network right now. Check your data or Wi-Fi and try again.'

const TOKEN_KEY = 'swas.resident.token'
const WHO_KEY = 'swas.resident.who'

function readKey(k: string): string | null {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function writeKey(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    /* private mode: stays signed in until the tab closes */
  }
}

/* ---------------- who is signed in ---------------- */
type Saved = { token: string; resident: Resident }
function read(): Saved | null {
  const token = readKey(TOKEN_KEY)
  if (!token) return null
  try {
    // Only the name is kept on the phone (to say hello); the email is not
    const who = JSON.parse(readKey(WHO_KEY) ?? 'null')
    if (typeof who?.name === 'string') return { token, resident: { id: '', name: who.name, email: '', propertyId: null } }
  } catch {
    /* fall through */
  }
  // Signed in, but the saved name is missing: keep the token, the next check fills it in
  return { token, resident: { id: '', name: '', email: '', propertyId: null } }
}

let current: Saved | null = read()
const listeners = new Set<() => void>()

export const session = {
  get: () => current,
  set(v: Saved | null) {
    current = v
    writeKey(TOKEN_KEY, v?.token ?? null)
    writeKey(WHO_KEY, v ? JSON.stringify({ name: v.resident.name }) : null)
    if (!v) noHome.set(false)
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

export const useSession = () => useSyncExternalStore(session.subscribe, session.get)

/* ---------------- an approved account whose household is not set up ---------------- */
let missing = false
const homeListeners = new Set<() => void>()
export const noHome = {
  get: () => missing,
  set(v: boolean) {
    if (v === missing) return
    missing = v
    homeListeners.forEach((l) => l())
  },
  subscribe(l: () => void) {
    homeListeners.add(l)
    return () => homeListeners.delete(l)
  },
}
export const useNoHome = () => useSyncExternalStore(noHome.subscribe, noHome.get)
export const NO_HOME = 'Your home isn’t set up yet. Please contact the office.'

/* ---------------- requests ---------------- */
export async function res<T>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const token = current?.token
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  let body: BodyInit | undefined
  if (opts.form) body = opts.form
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  let r: Response
  try {
    r = await fetch(`/res${path}`, { method: opts.method ?? (body !== undefined ? 'POST' : 'GET'), headers, body })
  } catch {
    throw new ApiError(0, OFFLINE)
  }
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    // A gateway error with no answer from SWAS itself counts as no network
    if (!data && r.status >= 500) throw new ApiError(0, OFFLINE)
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message
    // The server says "No household linked to this account": nothing here can work until the office sets it up
    if (r.status === 404 && !data?.code && typeof msg === 'string' && msg.startsWith('No household linked')) {
      noHome.set(true)
      throw new ApiError(404, NO_HOME, 'no_home')
    }
    // A saved sign-in the server no longer accepts: sign out so the sign-in screen shows
    if (r.status === 401 && token && !data?.code) session.set(null)
    throw new ApiError(r.status, typeof msg === 'string' ? msg : 'Something went wrong. Try again.', data?.code, data?.retryAfter)
  }
  if (path === '/me') noHome.set(false)
  return data as T
}

export async function signOut() {
  // This phone stops getting this account's alerts (before the sign-in is gone)
  await import('./push').then((m) => m.disablePush()).catch(() => undefined)
  await res('/auth/sign-out', { method: 'POST', body: {} }).catch(() => {})
  session.set(null)
}

/* ---------------- sign-in by emailed code ---------------- */
export type CodeSent = { sentTo: string; resendInSeconds: number; expiresInMinutes: number; purpose: 'sign-in' | 'verify' }
export const requestCode = (email: string) => res<CodeSent>('/auth/request-code', { body: { email } })

export type SignUpBody = {
  kind: 'household' | 'resident'
  /** Residents only: their house or flat on the estate */
  unit?: string
  name: string
  email: string
  phone: string
  address: string
  district?: string
  lat: number
  lng: number
  accuracy?: number
  bins: { wasteType: string; size: string }[]
  accessNote?: string
  consent: true
}
/** New resident: makes an account that waits for the office, and emails a code to confirm the email */
export const signUp = (b: SignUpBody) => res<CodeSent>('/auth/sign-up', { body: b })

/** Signed in, or (for a new sign-up) email confirmed and waiting for the office */
export type Verified = { token: string; resident: Resident & { status: string }; pending?: undefined } | ({ pending: true; message: string } & Pending)
/** A sign-up waiting for the office: who they are and how they registered (for the waiting screen) */
export type Pending = { name: string; kind: 'household' | 'resident'; unit: string | null }
export const verifyCode = (email: string, code: string) => res<Verified>('/auth/verify', { body: { email, code } })
