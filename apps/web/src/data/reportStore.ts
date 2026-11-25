/* ------------------------------------------------------------------
   Resident reports (prototype). Fictional sample data only.
   Residents report problems from their app. Each kind has a response
   target; past it, the report is overdue.
   Admin's only job here: see reports and assign a collector.
   The collector fixes it in the field and resolves it from the
   collector app (with a photo); the result uploads to the dashboard.
   Later this is replaced by the backend's Reports API.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { getUsers } from './userStore'
import { getBinsAtProperty } from './binStore'
import { getCollectors } from './collectorStore'
import { logAudit } from './auditStore'
import type { LatLng } from '../lib/geo'

export type ReportKind = 'Full bin' | 'Missed pickup' | 'Overflow' | 'Illegal dumping' | 'Damaged bin'
export const reportKinds: ReportKind[] = ['Full bin', 'Missed pickup', 'Overflow', 'Illegal dumping', 'Damaged bin']
export type ReportStatus = 'open' | 'assigned' | 'resolved'

/** Response target per kind, in hours (placeholder until AEPB confirms) */
export const slaHours: Record<ReportKind, number> = { Overflow: 12, 'Full bin': 24, 'Missed pickup': 24, 'Illegal dumping': 48, 'Damaged bin': 72 }

export interface ReportEvent {
  at: Date
  text: string
  by: string
  tone?: 'good' | 'bad' | 'info'
}
export interface Report {
  id: string
  kind: ReportKind
  userId: string | null
  reporter: string
  phone: string
  property: string
  zoneId: string
  binId: string | null
  position: LatLng
  note: string
  photo: boolean
  createdAt: Date
  dueAt: Date
  status: ReportStatus
  assignedTo: string | null
  resolution: string | null
  resolvedAt: Date | null
  /** Photo the collector took after fixing it */
  afterPhoto: boolean
  events: ReportEvent[]
}

const ADMIN = 'Mr Abdulhamid'
const H = 3_600_000

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(9090)
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]

const notes: Record<ReportKind, string[]> = {
  'Full bin': ['Bin is full two days before pickup day.', 'Bin full and the lid won’t close.', 'Full since the weekend, starting to smell.'],
  'Missed pickup': ['Collector didn’t come today. Bin was out by 7am.', 'Pickup day passed, bin still full.', 'Neighbours’ bins were emptied but not ours.'],
  Overflow: ['Rubbish spilling onto the road around the bin.', 'Bin overflowing, dogs scattering the bags.', 'Overflow blocking the gutter.'],
  'Illegal dumping': ['Someone dumped building rubble next to our gate.', 'Pile of bags dumped by the roadside overnight.', 'Truck dumped waste on the empty plot opposite.'],
  'Damaged bin': ['Bin wheel broken, collector can’t move it.', 'Lid cracked, rain gets in.', 'QR sticker on the bin is torn.'],
}
const resolutions: Record<ReportKind, string> = {
  'Full bin': 'Extra pickup done. Bin emptied.',
  'Missed pickup': 'Collector returned and emptied the bin.',
  Overflow: 'Area cleared and bin emptied.',
  'Illegal dumping': 'Dump site cleared by the AEPB sanitation team.',
  'Damaged bin': 'Replacement bin delivered.',
}

/* Open reports per zone: matches the Overview's figures at launch */
const openByZone: Record<string, { open: number; overdue: number }> = {
  a1: { open: 1, overdue: 0 }, a2: { open: 2, overdue: 1 }, a3: { open: 1, overdue: 0 }, a7: { open: 3, overdue: 2 },
  a8: { open: 2, overdue: 0 }, a10: { open: 1, overdue: 0 }, a11: { open: 1, overdue: 0 }, g2: { open: 1, overdue: 0 },
}

let seq = 1040
const now = Date.now()

function make(userIndex: number, opts: { open: boolean; overdue?: boolean; daysAgo?: number }): Report {
  const users = getUsers()
  const u = users[userIndex]
  const kind = opts.overdue ? pick<ReportKind>(['Overflow', 'Full bin', 'Missed pickup']) : pick(reportKinds)
  const sla = slaHours[kind]
  // Age: overdue ones are past their target, others are within it
  const ageH = opts.open ? (opts.overdue ? sla + 2 + rand() * 9 : 0.2 + rand() * sla * 0.7) : (opts.daysAgo ?? 3) * 24 + rand() * 10
  const createdAt = new Date(now - ageH * H)
  const bin = getBinsAtProperty(u.property)[0] ?? null
  const collector = bin?.collectorId ?? null
  const collectorName = getCollectors().find((c) => c.id === collector)?.name ?? 'Collector'
  const photo = kind !== 'Missed pickup' && rand() < 0.8
  const events: ReportEvent[] = [{ at: createdAt, text: `Reported from the resident app${photo ? ' with a photo' : ''}`, by: u.name }]
  let status: ReportStatus = 'open'
  let assignedTo: string | null = null
  let resolution: string | null = null
  let resolvedAt: Date | null = null
  // Some open reports are already assigned; resolved ones went through the whole flow
  if ((opts.open && !opts.overdue && rand() < 0.45) || !opts.open) {
    assignedTo = collector
    if (collector) events.push({ at: new Date(createdAt.getTime() + (0.3 + rand()) * H), text: `Assigned to ${collectorName}`, by: ADMIN, tone: 'info' })
    if (collector) status = 'assigned'
  }
  if (!opts.open) {
    // Resolved by the collector in the field, from the collector app
    resolvedAt = new Date(createdAt.getTime() + (1.5 + rand() * (sla - 1)) * H)
    status = 'resolved'
    resolution = resolutions[kind]
    events.push({ at: resolvedAt, text: `Resolved in the field · ${resolution}`, by: `${collectorName} (collector app)`, tone: 'good' })
  }
  return {
    id: `RP-${++seq}`,
    kind,
    userId: u.id,
    reporter: u.name,
    phone: u.phone,
    property: u.property,
    zoneId: u.zoneId,
    binId: bin?.id ?? null,
    position: bin?.position ?? u.position,
    note: pick(notes[kind]),
    photo,
    createdAt,
    dueAt: new Date(createdAt.getTime() + sla * H),
    status,
    assignedTo,
    resolution,
    resolvedAt,
    afterPhoto: status === 'resolved' && rand() < 0.85,
    events,
  }
}

function seed(): Report[] {
  const users = getUsers()
  const active = users.map((u, i) => ({ u, i })).filter(({ u }) => u.status === 'active')
  const used = new Set<number>()
  const out: Report[] = []
  // Open reports, zone by zone
  for (const [zoneId, z] of Object.entries(openByZone)) {
    const inZone = active.filter(({ u }) => u.zoneId === zoneId)
    for (let k = 0; k < z.open && k < inZone.length; k++) {
      used.add(inZone[k * 3 % inZone.length].i)
      out.push(make(inZone[(k * 3) % inZone.length].i, { open: true, overdue: k < z.overdue }))
    }
  }
  // Past reports over the last month
  const past = active.filter(({ i }) => !used.has(i))
  for (let k = 0; k < 46; k++) out.push(make(past[(k * 7) % past.length].i, { open: false, daysAgo: 1 + Math.floor((k / 46) * 30) }))
  return out.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/* ---------------- tiny external store ---------------- */
let reports: Report[] | null = null
const all = () => (reports ??= seed())
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useReports = () => useSyncExternalStore(subscribe, all)
export const isOpen = (r: Report) => r.status === 'open' || r.status === 'assigned'
export const isOverdue = (r: Report, at = Date.now()) => isOpen(r) && at > r.dueAt.getTime()

/** Open and overdue counts, optionally for one zone (used by the Overview) */
export function reportCounts(zoneId = 'all') {
  const list = all().filter((r) => isOpen(r) && (zoneId === 'all' || r.zoneId === zoneId))
  return { open: list.length, overdue: list.filter((r) => isOverdue(r)).length }
}

function update(id: string, fn: (r: Report) => Report) {
  reports = all().map((r) => (r.id === id ? fn(r) : r))
  emit()
}

export function assignReport(id: string, collectorId: string) {
  const name = getCollectors().find((c) => c.id === collectorId)?.name ?? 'collector'
  const before = all().find((r) => r.id === id)
  update(id, (r) => ({ ...r, assignedTo: collectorId, status: r.status === 'open' ? 'assigned' : r.status, events: [...r.events, { at: new Date(), text: r.assignedTo ? `Reassigned to ${name}` : `Assigned to ${name}`, by: ADMIN, tone: 'info' }] }))
  if (before) logAudit('reports', before.assignedTo ? 'Reassigned report' : 'Assigned report', id, { link: `/reports/${id}`, detail: `To ${name}` })
}

/* ---------------- time helpers ---------------- */
export function ago(d: Date, at = Date.now()) {
  const m = Math.round((at - d.getTime()) / 60_000)
  if (m < 1) return 'Just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const days = Math.round(h / 24)
  return days === 1 ? 'Yesterday' : `${days} days ago`
}
export function dueText(r: Report, at = Date.now()) {
  const diffH = (r.dueAt.getTime() - at) / H
  const span = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`)
  return diffH < 0 ? `Overdue by ${span(-diffH)}` : `Due in ${span(diffH)}`
}
export const fmtDateTime = (d: Date) => d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
