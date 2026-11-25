/* ------------------------------------------------------------------
   Users (residents) registry, prototype. Fictional people only.
   One user per registered property (most properties have one).
   Schedules are per property; residents can request a change, which
   an admin approves or declines (decision #3 in the log).
   Later this is replaced by the backend's Users API.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { knownProperties } from './binStore'
import type { LatLng } from '../lib/geo'
import { logAudit } from './auditStore'

export type UserStatus = 'active' | 'invited'
export type Schedule = 'Mon · Wed · Fri' | 'Tue · Thu · Sat' | 'Daily' | 'Weekly (Sat)'
export const schedules: Schedule[] = ['Mon · Wed · Fri', 'Tue · Thu · Sat', 'Daily', 'Weekly (Sat)']

export interface UserRecord {
  id: string
  name: string
  initials: string
  phone: string
  email: string | null
  property: string
  zoneId: string
  position: LatLng
  status: UserStatus
  schedule: Schedule
  joined: string
  lastActive: string | null
  reports: number
  createdAt: number
  /** True when this property has its own schedule instead of following its zone's */
  scheduleOwn: boolean
  /** Set when the resident is removed (moved out, duplicate, asked to be deleted) */
  removed: { date: string; reason: string } | null
}

export interface ScheduleRequest {
  id: string
  userId: string
  from: Schedule
  to: Schedule
  reason: string
  requested: string
  status: 'pending' | 'approved' | 'declined'
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(5150)
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]

const first = ['Adaeze', 'Babatunde', 'Chiamaka', 'Danladi', 'Efosa', 'Funmilayo', 'Garba', 'Hadiza', 'Ifeanyi', 'Jumoke', 'Kabiru', 'Ladi', 'Maryam', 'Nnamdi', 'Olumide', 'Patience', 'Rukayat', 'Sani', 'Temitope', 'Usman', 'Victoria', 'Yetunde', 'Zubairu', 'Obinna', 'Amina', 'Chidi', 'Folake', 'Idris', 'Ngozi', 'Rotimi']
const last = ['Adebayo', 'Bello', 'Chukwu', 'Dauda', 'Eze', 'Fashola', 'Gambo', 'Ibekwe', 'Jibrin', 'Kalu', 'Lawal', 'Mohammed', 'Nwachukwu', 'Ojo', 'Okeke', 'Salisu', 'Tijani', 'Umar', 'Wada', 'Yusuf']
const months = ['Aug 2026', 'Sep 2026', 'Oct 2026', 'Nov 2026']
const prefixes = ['0803', '0805', '0806', '0807', '0813', '0816', '0703', '0708', '0810', '0902']

const initialsOf = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('')

/* ---------------- zone schedules ----------------
   Admins set a default schedule per zone (or area). Properties follow it
   unless they have their own (approved request or set by an admin). */
export interface ZoneSchedule {
  schedule: Schedule
  /** Collection window start, e.g. "07:00" */
  start: string
}
let zoneSchedules: Record<string, ZoneSchedule> = Object.fromEntries(
  ['a1', 'a2', 'a3', 'a7', 'a8', 'a10', 'a11', 'g2'].map((z) => [z, { schedule: ['a1', 'a3', 'a8', 'a11'].includes(z) ? 'Mon · Wed · Fri' : 'Tue · Thu · Sat', start: z === 'g2' || z === 'a10' ? '08:00' : '07:00' }]),
)
const zoneSchedule = (zoneId: string): Schedule => zoneSchedules[zoneId]?.schedule ?? 'Tue · Thu · Sat'

let seq = 0
let users: UserRecord[] = knownProperties
  .filter(() => rand() < 0.88)
  .map((p): UserRecord => {
    const name = `${pick(first)} ${pick(last)}`
    const active = rand() < 0.78
    const hasEmail = rand() < 0.45
    seq++
    return {
      id: `usr-${String(seq).padStart(3, '0')}`,
      name,
      initials: initialsOf(name),
      phone: `${pick(prefixes)} ${String(100 + Math.floor(rand() * 900))} ${String(1000 + Math.floor(rand() * 9000))}`,
      email: hasEmail ? `${name.toLowerCase().replace(/\s+/g, '.')}@example.com` : null,
      property: p.property,
      zoneId: p.zoneId,
      position: p.position,
      status: active ? 'active' : 'invited',
      schedule: rand() < 0.08 ? 'Daily' : zoneSchedule(p.zoneId),
      joined: pick(months),
      lastActive: active ? pick(['Today', 'Today', 'Yesterday', '3 days ago', 'Last week']) : null,
      reports: active ? Math.floor(rand() * rand() * 5) : 0,
      createdAt: seq,
      scheduleOwn: false,
      removed: null,
    }
  })
  .map((u) => ({ ...u, scheduleOwn: u.schedule !== zoneSchedule(u.zoneId) }))

/* Two schedule change requests waiting (matches the Overview's "Schedule changes"), plus older ones */
const reqUsers = [users[4], users[17], users[29], users[41]]
let requests: ScheduleRequest[] = [
  { id: 'req-1', userId: reqUsers[0].id, from: reqUsers[0].schedule, to: reqUsers[0].schedule === 'Daily' ? 'Mon · Wed · Fri' : 'Daily', reason: 'We run a small restaurant from the property, so the bin fills every day.', requested: 'Today, 08:14', status: 'pending' },
  { id: 'req-2', userId: reqUsers[1].id, from: reqUsers[1].schedule, to: reqUsers[1].schedule === 'Tue · Thu · Sat' ? 'Mon · Wed · Fri' : 'Tue · Thu · Sat', reason: 'Nobody is home on the current days to bring the bin out.', requested: 'Yesterday, 17:40', status: 'pending' },
  { id: 'req-3', userId: reqUsers[2].id, from: 'Tue · Thu · Sat', to: 'Weekly (Sat)', reason: 'Only one person lives here now.', requested: '12 Nov', status: 'approved' },
  { id: 'req-4', userId: reqUsers[3].id, from: 'Mon · Wed · Fri', to: 'Daily', reason: 'Would like daily pickups.', requested: '5 Nov', status: 'declined' },
]

// The approved request already applies to that property
users = users.map((u) => (u.id === reqUsers[2].id ? { ...u, schedule: 'Weekly (Sat)', scheduleOwn: true } : u))

/* ---------------- tiny external store ---------------- */
let current = users
const listeners = new Set<() => void>()
const emit = () => {
  current = users.filter((u) => !u.removed)
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
/** Current residents (removed ones are left out) */
export const useUsers = () => useSyncExternalStore(subscribe, () => current)
/** Everyone, including removed residents */
export const useAllUsers = () => useSyncExternalStore(subscribe, () => users)
export const useRequests = () => useSyncExternalStore(subscribe, () => requests)
export const useZoneSchedules = () => useSyncExternalStore(subscribe, () => zoneSchedules)
export const getUsers = () => current
export const pendingCount = () => requests.filter((r) => r.status === 'pending').length

export function addUser(input: { name: string; phone: string; email: string | null; property: string; zoneId: string; position: LatLng }) {
  seq++
  const rec: UserRecord = {
    ...input,
    id: `usr-${String(seq).padStart(3, '0')}`,
    initials: initialsOf(input.name),
    status: 'invited',
    schedule: zoneSchedule(input.zoneId),
    joined: 'Nov 2026',
    lastActive: null,
    reports: 0,
    createdAt: Date.now(),
    scheduleOwn: false,
    removed: null,
  }
  users = [rec, ...users]
  emit()
  logAudit('users', 'Added resident', rec.name, { link: `/users/${rec.id}`, detail: rec.property })
  return rec
}

export function updateUser(id: string, patch: Partial<Pick<UserRecord, 'name' | 'phone' | 'email' | 'schedule'>>) {
  const before = users.find((u) => u.id === id)
  users = users.map((u) =>
    u.id === id
      ? { ...u, ...patch, ...(patch.name ? { initials: initialsOf(patch.name) } : {}), ...(patch.schedule ? { scheduleOwn: patch.schedule !== zoneSchedule(u.zoneId) } : {}) }
      : u,
  )
  emit()
  if (before) {
    if (patch.schedule && patch.schedule !== before.schedule) logAudit('schedules', 'Changed property schedule', before.property, { link: `/users/${id}`, detail: `${before.schedule} → ${patch.schedule}` })
    const changed = (['name', 'phone', 'email'] as const).filter((k) => patch[k] !== undefined && patch[k] !== before[k])
    if (changed.length) logAudit('users', 'Edited resident details', patch.name ?? before.name, { link: `/users/${id}`, detail: `Changed ${changed.join(', ')}` })
  }
}

const dateLabel = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Remove a resident from their property. Their reports and history stay; they can no longer sign in. */
export function removeUser(id: string, reason: string) {
  const u = users.find((x) => x.id === id)
  if (!u || u.removed) return
  users = users.map((x) => (x.id === id ? { ...x, removed: { date: dateLabel(), reason } } : x))
  requests = requests.map((r) => (r.userId === id && r.status === 'pending' ? { ...r, status: 'declined' } : r))
  emit()
  logAudit('users', 'Removed resident', u.name, { link: `/users/${id}`, detail: `${u.property} · Reason: ${reason}` })
}

export function restoreUser(id: string) {
  const u = users.find((x) => x.id === id)
  if (!u || !u.removed) return
  users = users.map((x) => (x.id === id ? { ...x, removed: null } : x))
  emit()
  logAudit('users', 'Restored resident', u.name, { link: `/users/${id}`, detail: u.property })
}

/** Set a zone's default schedule. Properties following the zone change with it; ones with their own schedule don't. */
export function setZoneSchedule(zoneId: string, next: ZoneSchedule, zoneLabel: string) {
  const before = zoneSchedules[zoneId]
  zoneSchedules = { ...zoneSchedules, [zoneId]: next }
  let moved = 0
  users = users.map((u) => {
    if (u.zoneId !== zoneId || u.scheduleOwn || u.schedule === next.schedule) return u
    moved++
    return { ...u, schedule: next.schedule }
  })
  emit()
  const parts = []
  if (!before || before.schedule !== next.schedule) parts.push(`${before?.schedule ?? 'None'} → ${next.schedule}`)
  if (!before || before.start !== next.start) parts.push(`starts ${next.start}`)
  parts.push(`${moved} ${moved === 1 ? 'property' : 'properties'} updated`)
  logAudit('schedules', 'Changed zone schedule', zoneLabel, { link: '/schedules', detail: parts.join(' · ') })
  return moved
}

/** Put a property back on its zone's schedule */
export function followZoneSchedule(id: string) {
  const u = users.find((x) => x.id === id)
  if (!u) return
  const s = zoneSchedule(u.zoneId)
  users = users.map((x) => (x.id === id ? { ...x, schedule: s, scheduleOwn: false } : x))
  emit()
  logAudit('schedules', 'Put property back on zone schedule', u.property, { link: `/users/${id}`, detail: `${u.schedule} → ${s}` })
}

/* Approve applies the new schedule to the user's property; decline leaves it */
export function decideRequest(id: string, approve: boolean) {
  const r = requests.find((x) => x.id === id)
  if (!r || r.status !== 'pending') return
  requests = requests.map((x) => (x.id === id ? { ...x, status: approve ? 'approved' : 'declined' } : x))
  if (approve) users = users.map((u) => (u.id === r.userId ? { ...u, schedule: r.to, scheduleOwn: r.to !== zoneSchedule(u.zoneId) } : u))
  emit()
  const u = users.find((x) => x.id === r.userId)
  logAudit('schedules', approve ? 'Approved schedule change' : 'Declined schedule change', u?.property ?? r.userId, { link: `/users/${r.userId}`, detail: `${r.from} → ${r.to}` })
}
