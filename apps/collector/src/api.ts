/* Talking to the SWAS server, and remembering who is signed in on this phone.
   The sign-in lasts 30 days, so the app keeps working in the field with no network. */
import { useSyncExternalStore } from 'react'

export interface Collector {
  id: string
  code: string
  name: string
  email: string
}

/** A refusal from the server, or no network. `code` is the server's reason (not_on_team, wait, wrong, ...). */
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

export async function api<T>(path: string, opts: { body?: unknown; method?: string } = {}): Promise<T> {
  const token = session.get()?.token
  let res: Response
  try {
    res = await fetch(`/app${path}`, {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    })
  } catch {
    throw new ApiError(0, OFFLINE)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    // A gateway error with no answer from SWAS itself counts as no network
    if (!data && res.status >= 500) throw new ApiError(0, OFFLINE)
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message
    throw new ApiError(res.status, typeof msg === 'string' ? msg : 'Something went wrong. Try again.', data?.code, data?.retryAfter)
  }
  return data as T
}

/* ---------------- who is signed in ---------------- */
const KEY = 'swas.collector'
type Saved = { token: string; collector: Collector }
let current: Saved | null = read()
const listeners = new Set<() => void>()

function read(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return v?.token && v?.collector ? v : null
  } catch {
    return null
  }
}

export const session = {
  get: () => current,
  set(v: Saved | null) {
    current = v
    try {
      if (v) localStorage.setItem(KEY, JSON.stringify(v))
      else localStorage.removeItem(KEY)
    } catch {
      /* private mode: stays signed in until the tab closes */
    }
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

export const useSession = () => useSyncExternalStore(session.subscribe, session.get)

/** Check the saved sign-in is still good. Offline: keep it (the phone works without network). */
export async function checkSession() {
  if (!current) return
  try {
    const r = await api<{ collector: Collector }>('/me')
    session.set({ token: current.token, collector: r.collector })
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) session.set(null)
  }
}

export async function signOut() {
  await api('/auth/logout', { body: {} }).catch(() => {})
  session.set(null)
}

/* ---------------- sign-in by emailed code ---------------- */
type CodeSent = { sentTo: string; resendInSeconds: number; expiresInMinutes: number; purpose: 'sign-in' | 'verify' }
export const requestCode = (email: string) => api<CodeSent>('/auth/request-code', { body: { email } })
/** New collector: creates an account that waits for an admin, and emails a code to confirm the email */
export const signUp = (b: { name: string; phone: string; email: string }) => api<CodeSent>('/auth/sign-up', { body: b })
/** Signed in, or (for a new sign-up) email confirmed and waiting for an admin */
export type Verified = { token: string; collector: Collector; pending?: undefined } | { pending: true; name: string; message: string }
export const verifyCode = (email: string, code: string) => api<Verified>('/auth/verify', { body: { email, code } })

/** Where the phone is now, for the admins' live map. Best effort: a missed point doesn't matter. */
export const sendPosition = (p: { lat: number; lng: number; accuracy: number | null; at: string }) => api('/position', { body: p })

/* ---------------- own profile picture ---------------- */
const auth = (): Record<string, string> => {
  const token = session.get()?.token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/** The collector's own picture as a blob, or null when there is none (or no network) */
export async function fetchMyPicture(): Promise<Blob | null> {
  try {
    const res = await fetch('/app/picture', { headers: auth(), cache: 'no-store' })
    return res.ok ? await res.blob() : null
  } catch {
    return null
  }
}

async function pictureCall(method: 'POST' | 'DELETE', body?: FormData) {
  let res: Response
  try {
    res = await fetch('/app/picture', { method, headers: auth(), body })
  } catch {
    throw new ApiError(0, OFFLINE)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message
    throw new ApiError(res.status, typeof msg === 'string' && res.status < 500 ? msg : 'Something went wrong. Try again.', data?.code)
  }
}

export function uploadMyPicture(blob: Blob) {
  const form = new FormData()
  form.append('file', blob, 'picture.jpg')
  return pictureCall('POST', form)
}
export const removeMyPicture = () => pictureCall('DELETE')

/** My own pickups for the Activity filter: 1 (today), 7 or 30 days */
export const fetchHistory = (days: 1 | 7 | 30) => api<{ today: string; from: string; days: number; scans: import('./history').HistoryScan[] }>(`/history?days=${days}`)
