/* ------------------------------------------------------------------
   Audit log (decision #8): append-only and hash-chained.
   Every entry stores the hash of the entry before it, and its own hash
   covers its content plus that previous hash. Changing or deleting any
   past entry breaks every hash after it, so tampering shows up when the
   chain is checked.
   Prototype: a fast 64-bit hash in the browser. The real backend uses
   SHA-256 and writes entries server-side so nobody can skip logging.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'

/** The admin signed in to this prototype */
export const ME = 'Mr Abdulhamid'

export type AuditArea = 'bins' | 'collectors' | 'routes' | 'users' | 'qr' | 'reports' | 'review' | 'schedules' | 'contractors' | 'team'

export const auditAreas: { id: AuditArea; label: string }[] = [
  { id: 'bins', label: 'Bins' },
  { id: 'collectors', label: 'Collectors' },
  { id: 'routes', label: 'Routes' },
  { id: 'users', label: 'Residents' },
  { id: 'qr', label: 'QR codes' },
  { id: 'reports', label: 'Reports' },
  { id: 'review', label: 'Review queue' },
  { id: 'schedules', label: 'Schedules' },
  { id: 'contractors', label: 'Contractors' },
  { id: 'team', label: 'Admin team' },
]

export interface AuditEntry {
  seq: number
  at: number
  actor: string
  area: AuditArea
  /** What happened, e.g. "Deactivated collector" */
  action: string
  /** What it happened to, e.g. "Musa Ibrahim" */
  target: string
  /** Page for the target, if it has one */
  link?: string
  /** Extra detail, e.g. "Reason: left the contractor" */
  detail?: string
  prev: string
  hash: string
}

/* 64-bit hash (two 32-bit halves), shown as 16 hex characters */
function hash64(s: string) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
}

const GENESIS = '0'.repeat(16)
const content = (e: Omit<AuditEntry, 'hash'>) => JSON.stringify([e.seq, e.at, e.actor, e.area, e.action, e.target, e.link ?? '', e.detail ?? '', e.prev])

/* ---------------- sample history (fictional) ---------------- */
type Seed = [minutesAgo: number, actor: string, area: AuditArea, action: string, target: string, link?: string, detail?: string]
const H = 60
const D = 24 * H
const seed: Seed[] = [
  [9 * D + 5 * H, 'System', 'team', 'Workspace created', 'AEPB · Garki pilot', undefined, 'Tenant set up by Urbanice'],
  [9 * D + 4 * H, 'Mr Abdulhamid', 'team', 'Invited admin', 'Hauwa Danjuma', '/settings', 'Role: Operations manager · All of Abuja'],
  [9 * D + 3 * H, 'Mr Abdulhamid', 'team', 'Invited admin', 'Ifeoma Nnaji', '/settings', 'Role: Zone supervisor · Garki'],
  [9 * D + 2 * H, 'Mr Abdulhamid', 'contractors', 'Added contractor', 'GreenWay Waste Ltd', '/contractors/c1', 'Serves Area 1, Area 2'],
  [9 * D + 2 * H - 10, 'Mr Abdulhamid', 'contractors', 'Added contractor', 'CleanCity Services', '/contractors/c2', 'Serves Area 3, Area 10'],
  [9 * D + 2 * H - 20, 'Mr Abdulhamid', 'contractors', 'Added contractor', 'EcoHaul Nigeria', '/contractors/c3', 'Serves Area 7, Area 8'],
  [9 * D + 2 * H - 30, 'Mr Abdulhamid', 'contractors', 'Added contractor', 'Zenith Environmental', '/contractors/c4', 'Serves Area 11, Garki II'],
  [8 * D + 6 * H, 'Hauwa Danjuma', 'collectors', 'Added 16 collectors', 'Garki pilot team', '/collectors', 'Imported from contractor lists'],
  [8 * D + 5 * H, 'Hauwa Danjuma', 'routes', 'Drew route areas', '16 collectors', '/collectors', 'Two areas per Garki district'],
  [8 * D + 3 * H, 'Mr Abdulhamid', 'schedules', 'Set zone schedule', 'Area 1', '/schedules', 'Mon · Wed · Fri, from 07:00'],
  [8 * D + 3 * H - 5, 'Mr Abdulhamid', 'schedules', 'Set zone schedule', 'Area 7', '/schedules', 'Tue · Thu · Sat, from 07:00'],
  [7 * D + 4 * H, 'Ifeoma Nnaji', 'qr', 'Generated QR codes', 'Batch 2026-09', '/qr-codes', '190 codes'],
  [7 * D + 2 * H, 'Ifeoma Nnaji', 'qr', 'Printed QR labels', 'Batch 2026-09', '/qr-codes', '16 A4 sheets'],
  [6 * D + 5 * H, 'Hauwa Danjuma', 'bins', 'Assigned bins', '9 bins → Aisha Bello', '/collectors/col-3'],
  [5 * D + 7 * H, 'Mr Abdulhamid', 'users', 'Approved schedule change', 'Plot 41, Lagos St', '/users', 'Tue · Thu · Sat → Weekly (Sat)'],
  [4 * D + 3 * H, 'Ifeoma Nnaji', 'review', 'Approved correction', 'BN-00188', '/review', 'Bin size 240 L → 1,100 L'],
  [3 * D + 6 * H, 'Mr Abdulhamid', 'users', 'Declined schedule change', 'Plot 77, Lagos St', '/users', 'Mon · Wed · Fri → Daily'],
  [3 * D + 2 * H, 'Hauwa Danjuma', 'routes', 'Reordered walking path', 'Emeka Nwosu', '/collectors/col-4', 'Moved 3 stops'],
  [2 * D + 5 * H, 'Mr Abdulhamid', 'reports', 'Assigned report', 'Illegal dumping · Area 7', '/reports', 'To Aisha Bello'],
  [2 * D + 1 * H, 'Ifeoma Nnaji', 'review', 'Merged duplicate registration', 'Plot 9, Kano St', '/review', 'Kept the existing property'],
  [D + 4 * H, 'Mr Abdulhamid', 'qr', 'Replaced damaged label', 'QR-4133', '/qr-codes/QR-4133', 'Faded in the sun'],
  [D + 2 * H, 'Hauwa Danjuma', 'collectors', 'Edited collector details', 'Kemi Alade', '/collectors/col-14', 'Phone number updated'],
  [20 * H, 'System', 'routes', 'Ordered walking paths', '16 collectors', '/collectors', 'Nearest-stop order for today'],
  [3 * H, 'Mr Abdulhamid', 'reports', 'Reassigned report', 'Overflow · Area 8', '/reports', 'Segun Ogunleye → Emeka Nwosu'],
  [70, 'Ifeoma Nnaji', 'bins', 'Edited bin', 'BN-00214', '/bins/BN-00214', 'Waste type General → Recyclable'],
]

const t0 = Date.now()
let entries: AuditEntry[] = []
for (const [ago, actor, area, action, target, link, detail] of seed) {
  const prev = entries.length ? entries[entries.length - 1].hash : GENESIS
  const base = { seq: entries.length + 1, at: t0 - ago * 60_000, actor, area, action, target, link, detail, prev }
  entries.push({ ...base, hash: hash64(content(base)) })
}

/* ---------------- store ---------------- */
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
/** Oldest first, like the chain itself */
export const useAudit = () => useSyncExternalStore(subscribe, () => entries)

/* While > 0, low-level changes don't log: the action that caused them writes one clear entry instead */
let quiet = 0
export function quietly<T>(fn: () => T): T {
  quiet++
  try {
    return fn()
  } finally {
    quiet--
  }
}

/** Append one entry. Called by the stores whenever an admin (or the system) changes something. */
export function logAudit(area: AuditArea, action: string, target: string, opts: { link?: string; detail?: string; actor?: string } = {}) {
  if (quiet) return
  const prev = entries.length ? entries[entries.length - 1].hash : GENESIS
  const base = { seq: entries.length + 1, at: Date.now(), actor: opts.actor ?? ME, area, action, target, link: opts.link, detail: opts.detail, prev }
  entries = [...entries, { ...base, hash: hash64(content(base)) }]
  emit()
}

/** Recompute every hash; returns the first entry that doesn't match, if any */
export function verifyChain(list: AuditEntry[] = entries): { ok: true; checked: number } | { ok: false; checked: number; brokenAt: number } {
  let prev = GENESIS
  for (const e of list) {
    if (e.prev !== prev || hash64(content(e)) !== e.hash) return { ok: false, checked: list.length, brokenAt: e.seq }
    prev = e.hash
  }
  return { ok: true, checked: list.length }
}

/* ---------------- demo: show what tampering looks like ---------------- */
let original: AuditEntry | null = null
/** Quietly edits an old entry WITHOUT recomputing its hash, as an attacker editing the database would */
export function tamperDemo() {
  if (original) return
  const i = entries.findIndex((e) => e.action === 'Declined schedule change')
  const idx = i >= 0 ? i : Math.floor(entries.length / 2)
  original = entries[idx]
  entries = entries.map((e, j) => (j === idx ? { ...e, action: 'Approved schedule change' } : e))
  emit()
}
export function undoTamper() {
  if (!original) return
  const o = original
  entries = entries.map((e) => (e.seq === o.seq ? o : e))
  original = null
  emit()
}
export const isTampered = () => original !== null
