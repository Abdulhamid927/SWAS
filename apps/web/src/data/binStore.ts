/* ------------------------------------------------------------------
   Bin registry for the Bins page (prototype).
   Starts from the sample bins, adds admin-only fields, and keeps
   changes (new bins, assignments) in memory while the tab is open.
   Later this is replaced by calls to the backend's Bins API.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { bins, zones, type BinStatus } from './sample'
import { getDistrict } from './abuja'
import { getCollectors } from './collectorStore'
import { pointInPolygon, type LatLng } from '../lib/geo'
import { logAudit, quietly } from './auditStore'

export type QrStatus = 'active' | 'linked' | 'none'
export type BinSize = '120 L' | '240 L' | '1,100 L'
export type WasteType = 'General' | 'Recyclable' | 'Organic'

export interface BinRecord {
  id: string
  property: string
  zoneId: string
  collectorId: string | null
  wasteType: WasteType
  size: BinSize
  qr: QrStatus
  qrCode: string | null
  status: BinStatus | 'new'
  lastCollected: string | null
  position: LatLng
  createdAt: number
  /** Set when a bin is taken out of service (damaged, removed, property demolished) */
  retired: { date: string; reason: string; qrCode: string | null } | null
}

/* Separate seed so these extras don't disturb the Overview's numbers */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(7741)

const times = ['07:12', '07:48', '08:05', '08:31', '09:02', '09:26', '09:54', '10:17', '10:43', '11:08', '11:36', '12:04']

function lastCollectedFor(status: BinStatus): string {
  if (status === 'collected' || status === 'unverified') return `Today ${times[Math.floor(rand() * times.length)]}`
  if (status === 'missed') return `${2 + Math.floor(rand() * 3)} days ago`
  return rand() > 0.5 ? 'Yesterday' : '2 days ago'
}

let qrSeq = 4100
const seeded: BinRecord[] = bins.map((b, i) => {
  const qr: QrStatus = rand() < 0.07 ? 'linked' : 'active'
  return {
    id: b.id,
    property: b.property,
    zoneId: b.zoneId,
    collectorId: b.collectorId,
    wasteType: b.wasteType,
    size: rand() < 0.62 ? '240 L' : rand() < 0.7 ? '120 L' : '1,100 L',
    qr,
    qrCode: `QR-${++qrSeq}`,
    status: b.status,
    lastCollected: lastCollectedFor(b.status),
    position: b.position,
    createdAt: i,
    retired: null,
  }
})

/* Six new bins registered in gaps between route areas: unassigned */
const gaps: { property: string; zoneId: string; position: LatLng }[] = [
  { property: 'Plot 12, Ahmadu Bello Way', zoneId: 'a2', position: [9.0447, 7.4900] },
  { property: 'Plot 230, Lagos St', zoneId: 'a8', position: [9.0349, 7.4975] },
  { property: 'Plot 64, Gimbiya St', zoneId: 'a10', position: [9.0247, 7.5102] },
  { property: 'Garki Model Market, Gate 2', zoneId: 'a7', position: [9.0279, 7.4790] },
  { property: 'Plot 5, Sokode Cres', zoneId: 'g2', position: [9.0168, 7.4960] },
  { property: 'Plot 118, Benue Cres', zoneId: 'a11', position: [9.0189, 7.4850] },
]
let binSeq = 140 + seeded.length
const unassigned: BinRecord[] = gaps.map((g, i) => ({
  id: `BN-${String(++binSeq).padStart(5, '0')}`,
  property: g.property,
  zoneId: g.zoneId,
  collectorId: null,
  wasteType: i % 3 === 1 ? 'Recyclable' : 'General',
  size: i === 3 ? '1,100 L' : '240 L',
  qr: 'none',
  qrCode: null,
  status: 'new',
  lastCollected: null,
  position: g.position,
  createdAt: seeded.length + i,
  retired: null,
}))

/* ---------------- tiny external store ---------------- */

let state: BinRecord[] = [...unassigned.reverse(), ...seeded]
// Bins in service (cached so React sees a stable snapshot)
let inService = state
const listeners = new Set<() => void>()
const emit = () => {
  inService = state.filter((b) => !b.retired)
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Bins in service (retired bins are left out everywhere except their own page) */
export const useBins = () => useSyncExternalStore(subscribe, () => inService)
/** All bins, including retired ones */
export const useAllBins = () => useSyncExternalStore(subscribe, () => state)

export function nextBinId() {
  return `BN-${String(binSeq + 1).padStart(5, '0')}`
}

export function addBin(input: Omit<BinRecord, 'id' | 'createdAt' | 'status' | 'lastCollected' | 'retired'>) {
  const bin: BinRecord = { ...input, id: `BN-${String(++binSeq).padStart(5, '0')}`, status: 'new', lastCollected: null, createdAt: Date.now(), retired: null }
  state = [bin, ...state]
  emit()
  logAudit('bins', 'Created bin', bin.id, { link: `/bins/${bin.id}`, detail: `${bin.property} · ${bin.wasteType} ${bin.size}` })
  return bin
}

export function assignBins(ids: string[], collectorId: string | null) {
  const set = new Set(ids)
  state = state.map((b) => (set.has(b.id) ? { ...b, collectorId } : b))
  emit()
  const who = collectorById(collectorId)
  const what = ids.length === 1 ? ids[0] : `${ids.length} bins`
  if (ids.length)
    logAudit('bins', collectorId ? 'Assigned' : 'Unassigned', who ? `${what} → ${who.name}` : what, { link: ids.length === 1 ? `/bins/${ids[0]}` : collectorId ? `/collectors/${collectorId}` : '/bins' })
}

const dateLabel = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Take a bin out of service. Its collector lets go of it and its QR label is retired. */
export function retireBin(id: string, reason: string) {
  const b = state.find((x) => x.id === id)
  if (!b || b.retired) return
  const code = b.qrCode
  state = state.map((x) => (x.id === id ? { ...x, collectorId: null, qr: 'none', qrCode: null, retired: { date: dateLabel(), reason, qrCode: code } } : x))
  if (code) {
    const q = qrMap.get(code)
    if (q) qrMap.set(code, { ...q, retired: dateLabel(), retiredReason: 'Bin retired', lastBin: id })
  }
  qrChanged()
  logAudit('bins', 'Retired bin', id, { link: `/bins/${id}`, detail: `Reason: ${reason}${code ? ` · ${code} retired` : ''}` })
}

/** Put a retired bin back in service. It needs a new QR label and a collector. */
export function restoreBin(id: string) {
  const b = state.find((x) => x.id === id)
  if (!b || !b.retired) return
  state = state.map((x) => (x.id === id ? { ...x, retired: null, status: 'new', lastCollected: null } : x))
  emit()
  logAudit('bins', 'Restored bin', id, { link: `/bins/${id}`, detail: 'Back in service · needs a QR label and a collector' })
}

/* ---------------- route helpers ---------------- */

/** The collector whose route area contains this point, if any */
export function collectorCovering(position: LatLng) {
  return getCollectors().find((c) => pointInPolygon(position, c.area)) ?? null
}

export function isOutsideRoutes(b: BinRecord) {
  return collectorCovering(b.position) === null
}

/* Properties known to the system (for the Create bin search) */
export const knownProperties = (() => {
  const seen = new Map<string, { property: string; zoneId: string; position: LatLng }>()
  for (const b of [...seeded, ...unassigned]) if (!seen.has(b.property)) seen.set(b.property, { property: b.property, zoneId: b.zoneId, position: b.position })
  return [...seen.values()].sort((a, b) => a.property.localeCompare(b.property, 'en', { numeric: true }))
})()

/* ------------------------------------------------------------------
   QR code registry.
   Every bin carries one QR code. A code is generated (singly when a bin
   is created, or in a batch), printed, stuck on the bin, then activated
   by the collector's first scan on site: that scan reads the phone's GPS
   and locks it as the bin's exact location. Later scans are compared
   with the locked spot; scans too far away are marked GPS unverified.
------------------------------------------------------------------- */
export type QrState = 'unassigned' | 'linked' | 'active' | 'retired'
export interface QrRecord {
  code: string
  batch: string
  created: string
  printed: number
  lastPrinted: string | null
  lockedAt: string | null
  accuracy: number | null
  linkedAt: string | null
  /** Set when a label is lost or damaged and taken out of use */
  retired: string | null
  retiredReason: string | null
  replacedBy: string | null
  replaces: string | null
  /** Bin the code was on when it was retired */
  lastBin: string | null
}
const lifecycle = { linkedAt: null, retired: null, retiredReason: null, replacedBy: null, replaces: null, lastBin: null }

/** What the printed QR contains. It names only the code, never a web
    address, so labels stay valid whatever domain the app ends up on. */
export const qrPayload = (code: string) => `SWAS:${code}`

/** Placeholder: how far (metres) a scan may be from the locked GPS and still count as verified */
export const GPS_TOLERANCE_M = 50

let qrNum = 4411
const lockDays = ['3 Sep 2026', '9 Sep 2026', '16 Sep 2026', '24 Sep 2026', '2 Oct 2026', '11 Oct 2026']
const qrMap = new Map<string, QrRecord>()
for (const b of seeded)
  qrMap.set(b.qrCode!, {
    code: b.qrCode!,
    batch: 'Batch 2026-09',
    created: '1 Sep 2026',
    printed: 1,
    lastPrinted: '1 Sep 2026',
    lockedAt: b.qr === 'active' ? lockDays[b.createdAt % lockDays.length] : null,
    accuracy: b.qr === 'active' ? 4 + (b.createdAt % 9) : null,
    ...lifecycle,
    linkedAt: '1 Sep 2026',
  })
for (let i = 0; i < 12; i++) {
  const code = `QR-${4400 + i}`
  qrMap.set(code, { code, batch: 'Batch 2026-11', created: '14 Nov 2026', printed: 1, lastPrinted: '14 Nov 2026', lockedAt: null, accuracy: null, ...lifecycle })
}
let qrList: QrRecord[] = [...qrMap.values()]
const qrChanged = () => {
  qrList = [...qrMap.values()]
  emit()
}
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function useQrCodes() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => qrList,
  )
}
export const getQr = (code: string) => qrMap.get(code) ?? null
export const binForQr = (code: string) => state.find((b) => b.qrCode === code) ?? null
export function qrState(code: string): QrState {
  if (qrMap.get(code)?.retired) return 'retired'
  const b = binForQr(code)
  return !b ? 'unassigned' : b.qr === 'active' ? 'active' : 'linked'
}
/** Codes not yet on any bin, oldest first */
export const freeQrCodes = () => qrList.filter((q) => !q.retired && !binForQr(q.code)).map((q) => q.code)

/** Generate n new codes. Batch name is shared so they print together. */
export function generateQrCodes(n: number, batch = `Batch ${today()}`) {
  const made: string[] = []
  for (let i = 0; i < n; i++) {
    const code = `QR-${++qrNum}`
    qrMap.set(code, { code, batch, created: today(), printed: 0, lastPrinted: null, lockedAt: null, accuracy: null, ...lifecycle })
    made.push(code)
  }
  qrChanged()
  if (n) logAudit('qr', 'Generated QR codes', batch, { link: '/qr-codes', detail: `${n} ${n === 1 ? 'code' : 'codes'}` })
  return made
}

/** Put a code on a bin that has none (or replace an unactivated one) */
export function linkQr(code: string, binId: string) {
  state = state.map((b) => (b.id === binId ? { ...b, qrCode: code, qr: 'linked' } : b))
  const q = qrMap.get(code)
  if (q) qrMap.set(code, { ...q, linkedAt: today() })
  qrChanged()
  logAudit('qr', 'Linked QR code', code, { link: `/qr-codes/${code}`, detail: `To ${binId}` })
}

export function markPrinted(codes: string[]) {
  for (const c of codes) {
    const q = qrMap.get(c)
    if (q) qrMap.set(c, { ...q, printed: q.printed + 1, lastPrinted: today() })
  }
  qrChanged()
  if (codes.length) logAudit('qr', 'Printed QR labels', codes.length === 1 ? codes[0] : `${codes.length} codes`, { link: codes.length === 1 ? `/qr-codes/${codes[0]}` : '/qr-codes' })
}

/* ---------------- scan history ---------------- */
export interface QrScan {
  when: string
  date: Date | null
  kind: 'activation' | 'collection'
  pos: LatLng
  distance: number | null
  verified: boolean
  accuracy: number | null
  by: string
}

/** Every scan of a code, newest first. Scans are made by collectors in the
    field and uploaded from the collector app; here it's sample history. */
export function qrScans(code: string): QrScan[] {
  const q = qrMap.get(code)
  const b = binForQr(code) ?? (q?.lastBin ? getBinById(q.lastBin) : null)
  if (!q || !b || !q.lockedAt) return []
  // Sample history from the bin's visits; positions scattered around the locked spot
  const r = mulberry32([...code].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 3))
  const near = (minM: number, maxM: number): [LatLng, number] => {
    const d = minM + r() * (maxM - minM)
    const a = r() * Math.PI * 2
    return [[b.position[0] + (d * Math.cos(a)) / 111_320, b.position[1] + (d * Math.sin(a)) / (111_320 * Math.cos((b.position[0] * Math.PI) / 180))], d]
  }
  const by = collectorById(b.collectorId)?.name ?? 'Collector'
  const past: QrScan[] = binHistory(b)
    .filter((v) => v.status === 'collected' || v.status === 'unverified')
    .map((v) => {
      const ok = v.status === 'collected'
      const [pos, distance] = ok ? near(2, 22) : near(70, 260)
      return { when: `${v.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${v.time ?? ''}`.trim(), date: v.date, kind: 'collection' as const, pos, distance, verified: ok, accuracy: Math.round(4 + r() * 12), by }
    })
  const activation: QrScan = { when: q.lockedAt, date: null, kind: 'activation', pos: b.position, distance: null, verified: true, accuracy: q.accuracy, by }
  return [...past, activation]
}

/* ---------------- replacing / retiring labels ---------------- */
/** Damaged or lost label on a bin: retire it and put a fresh code on the same bin */
export function replaceQr(code: string, reason: string) {
  const q = qrMap.get(code)
  const b = binForQr(code)
  if (!q || !b) return null
  const [fresh] = quietly(() => generateQrCodes(1, 'Replacements'))
  qrMap.set(code, { ...q, retired: today(), retiredReason: reason, replacedBy: fresh, lastBin: b.id })
  qrMap.set(fresh, { ...qrMap.get(fresh)!, replaces: code })
  quietly(() => linkQr(fresh, b.id))
  logAudit('qr', 'Replaced QR label', code, { link: `/qr-codes/${fresh}`, detail: `${reason} · new code ${fresh} on ${b.id}` })
  return fresh
}

/** Spare label lost or damaged before use */
export function retireQr(code: string, reason: string) {
  const q = qrMap.get(code)
  if (!q || binForQr(code)) return
  qrMap.set(code, { ...q, retired: today(), retiredReason: reason })
  qrChanged()
  logAudit('qr', 'Retired spare QR code', code, { link: `/qr-codes/${code}`, detail: reason })
}

export const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? getDistrict(id)?.name ?? id
export const collectorById = (id: string | null) => (id ? getCollectors().find((c) => c.id === id) ?? null : null)

/* ---------------- single-bin helpers ---------------- */

export const getBinById = (id: string) => state.find((b) => b.id === id) ?? null
export const getBinsAtProperty = (property: string) => state.filter((b) => b.property === property)

export function updateBin(id: string, patch: Partial<Pick<BinRecord, 'wasteType' | 'size' | 'status' | 'lastCollected'>>) {
  const before = state.find((b) => b.id === id)
  state = state.map((b) => (b.id === id ? { ...b, ...patch } : b))
  emit()
  if (before) {
    const parts = [
      patch.wasteType && patch.wasteType !== before.wasteType && `Waste type ${before.wasteType} → ${patch.wasteType}`,
      patch.size && patch.size !== before.size && `Size ${before.size} → ${patch.size}`,
      patch.status && patch.status !== before.status && `Status ${before.status} → ${patch.status}`,
    ].filter(Boolean)
    if (parts.length) logAudit('bins', 'Edited bin', id, { link: `/bins/${id}`, detail: parts.join(' · ') })
  }
}

export interface Visit {
  date: Date
  status: 'collected' | 'missed' | 'unverified' | 'due'
  time: string | null
  note?: string
}

/* Sample collection history: one visit every 2 days for the last 30 days.
   Seeded from the bin ID so it is the same every time the page opens. */
export function binHistory(b: BinRecord, today = new Date()): Visit[] {
  if (b.status === 'new') return []
  let seed = [...b.id].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 17)
  const r = mulberry32(seed)
  const missRate = b.zoneId === 'a7' ? 0.14 : 0.06
  const day = (n: number) => {
    const d = new Date(today)
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - n)
    return d
  }
  const visits: Visit[] = []
  // Today's visit mirrors the bin's live status
  if (b.status === 'pending') visits.push({ date: day(0), status: 'due', time: null })
  else if (b.status === 'missed') visits.push({ date: day(0), status: 'missed', time: null, note: 'Not scanned on today’s route' })
  else visits.push({ date: day(0), status: b.status, time: b.lastCollected?.replace('Today ', '') ?? null, note: b.status === 'unverified' ? 'Scanned away from the bin’s locked GPS' : undefined })
  for (let n = 2; n <= 30; n += 2) {
    const x = r()
    const status: Visit['status'] = x < missRate ? 'missed' : x < missRate + 0.05 ? 'unverified' : 'collected'
    const h = 7 + Math.floor(r() * 5)
    const m = Math.floor(r() * 60)
    visits.push({
      date: day(n),
      status,
      time: status === 'missed' ? null : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      note: status === 'missed' ? (r() > 0.5 ? 'Resident reported bin not emptied' : 'Not scanned on route') : status === 'unverified' ? 'Scanned away from the bin’s locked GPS' : undefined,
    })
    seed++
  }
  return visits
}
