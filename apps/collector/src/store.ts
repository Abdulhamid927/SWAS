/* ------------------------------------------------------------------
   Everything the phone keeps, so a whole round works with no network:
   - "day": what the server sent (households, bins, today's pickups).
     Refreshed whenever there's network.
   - "records": pickups saved on this phone. Each has an ID made here,
     so sending one twice is harmless. They stay "waiting" until the
     server accepts them, then "sent" (or "not accepted" with a reason).
   Kept in this phone's storage (localStorage): small, and survives
   closing the app or the phone dying.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { api, ApiError, session } from './api'

export interface Household {
  id: string
  address: string
  district: string | null
  lat: number
  lng: number
  area_id: string | null
  collection_days: number[]
  collector_id: string | null
  access_note: string | null
}
export interface Bin {
  id: string
  code: string
  property_id: string
  waste_type: string
  size: string
  qr_code: string | null
  lat: number
  lng: number
  /** false: an admin placed this bin on the map; the first good scan at the bin sets its exact spot */
  gps_locked?: boolean
  /** false: the label was made in the office and hasn't been handed over or put up yet */
  label_delivered?: boolean
  /** Where the label went: on the bin, or on the gate or wall ('property') */
  placed_on?: 'bin' | 'property' | null
  /** false: nobody has scanned this label at the bin yet, so the app asks "is this the right bin?" first */
  first_scan_done?: boolean
  last_collected: string | null
}
export interface ServerScan {
  id: string
  bin_id: string
  result: 'collected' | 'unverified' | 'not_collected'
  reason: string | null
  scanned_at: string
  distance_m: number | null
  mine: boolean
}
interface Day {
  me: { id: string; code: string; name: string }
  today: string
  serverTime: string
  areas: { id: string; name: string; polygon: [number, number][] }[]
  households: Household[]
  bins: Bin[]
  todayScans: ServerScan[]
  /** Problems reported by any collector that aren't resolved yet (bin full, dumping, ...) */
  openReports?: OpenReport[]
  /** Jobs the office sent me (never a resident's name, phone or note) */
  jobs?: OfficeJob[]
  rules: { verifyRadiusM: number; duplicateRadiusM: number }
  /** What the admin decided on the fixes I asked for (last 30 days) */
  myCorrections?: { id: string; status: 'pending' | 'approved' | 'rejected'; decision_note: string | null; decided_at: string | null }[]
}

export interface OpenReport {
  id: string
  kind: string
  bin_id: string | null
  property_id: string | null
  lat: number | null
  lng: number | null
  note: string | null
  reported_at: string
}

export interface OfficeJob {
  id: string
  kind: string
  bin_id: string | null
  bin_code: string | null
  address: string | null
  instruction: string | null
  sent_at: string
}
/** An office job I marked done on this phone (its id is the report's id) */
export interface JobDoneRecord {
  id: string
  note?: string
  doneAt: string
  state: SendState
  rejectReason?: string
}

export type SendState = 'waiting' | 'sent' | 'rejected'
export interface PickupRecord {
  id: string
  binId: string
  qrCode?: string
  propertyId: string
  address: string
  scannedAt: string
  lat?: number
  lng?: number
  accuracy?: number
  /** Worked out on the phone for showing; the server decides for real */
  distanceM?: number
  notCollectedReason?: string
  /** Logged at the stop before the bin's label arrived (saved as unverified) */
  noLabel?: boolean
  state: SendState
  rejectReason?: string
  /** The server's verdict, when it has this pickup (for showing only; not stored) */
  serverResult?: ServerScan['result']
}
export interface ReportRecord {
  id: string
  kind: 'Damaged bin' | 'Overflow' | 'Illegal dumping' | 'Missed pickup' | 'Full bin' | 'Wrong label'
  binId?: string
  propertyId?: string
  lat?: number
  lng?: number
  note?: string
  reportedAt: string
  state: SendState
  rejectReason?: string
}

/** A fix I asked the admin to make to a record that already reached the server */
export type CorrectionKind = 'scan_result' | 'bin_size' | 'waste_type' | 'address'
export interface CorrectionRecord {
  id: string
  kind: CorrectionKind
  targetId: string
  to: string
  note?: string
  createdAt: string
  /** For showing on this phone, e.g. "BN-00012 at Plot 4, size" */
  what: string
  fromWords: string
  toWords: string
  state: SendState
  rejectReason?: string
}

interface State {
  day: Day | null
  records: PickupRecord[]
  reports: ReportRecord[]
  corrections: CorrectionRecord[]
  jobsDone: JobDoneRecord[]
  lastCheck: string | null
  syncing: boolean
  lastError: string | null
}

export const APP_VERSION = '0.7.0'
const KEY = 'swas.collector.data'

function load(): State {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (v) return { day: v.day ?? null, records: v.records ?? [], reports: v.reports ?? [], corrections: v.corrections ?? [], jobsDone: v.jobsDone ?? [], lastCheck: v.lastCheck ?? null, syncing: false, lastError: null }
  } catch {
    /* fall through */
  }
  return { day: null, records: [], reports: [], corrections: [], jobsDone: [], lastCheck: null, syncing: false, lastError: null }
}

let state = load()
const listeners = new Set<() => void>()
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  try {
    const { day, records, reports, corrections, jobsDone, lastCheck } = state
    // Keep a week of history on the phone; older sent records aren't needed here
    const cutoff = Date.now() - 7 * 86400_000
    localStorage.setItem(KEY, JSON.stringify({ day, records: records.filter((r) => r.state !== 'sent' || Date.parse(r.scannedAt) > cutoff), reports: reports.filter((r) => r.state !== 'sent' || Date.parse(r.reportedAt) > cutoff), corrections: corrections.filter((r) => r.state !== 'sent' || Date.parse(r.createdAt) > Date.now() - 30 * 86400_000), jobsDone: jobsDone.filter((r) => r.state !== 'sent' || Date.parse(r.doneAt) > cutoff), lastCheck }))
  } catch {
    /* storage full or blocked: still works until the app closes */
  }
  listeners.forEach((l) => l())
}
export const useStore = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
export const getState = () => state

/** Forget everything on sign-out (the next person on this phone starts clean) */
export function clearStore() {
  state = { day: null, records: [], reports: [], corrections: [], jobsDone: [], lastCheck: null, syncing: false, lastError: null }
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* fine */
  }
  listeners.forEach((l) => l())
}

export const waitingCount = (s: State) => s.records.filter((r) => r.state === 'waiting').length + s.reports.filter((r) => r.state === 'waiting').length + s.corrections.filter((r) => r.state === 'waiting').length + s.jobsDone.filter((r) => r.state === 'waiting').length

/* ---------------- saving on the phone ---------------- */
export function addPickup(r: Omit<PickupRecord, 'state'>) {
  set({ records: [...state.records, { ...r, state: 'waiting' }] })
  void syncNow()
}
export function addReport(r: Omit<ReportRecord, 'state'>) {
  set({ reports: [...state.reports, { ...r, state: 'waiting' }] })
  void syncNow()
}
export function addCorrection(r: Omit<CorrectionRecord, 'state'>) {
  set({ corrections: [...state.corrections, { ...r, state: 'waiting' }] })
  void syncNow()
}
/** Mark an office job done (optional note); it goes with the next sync */
export function addJobDone(r: Omit<JobDoneRecord, 'state'>) {
  if (state.jobsDone.some((x) => x.id === r.id && x.state !== 'rejected')) return
  set({ jobsDone: [...state.jobsDone.filter((x) => x.id !== r.id), { ...r, state: 'waiting' }] })
  void syncNow()
}
/** Office jobs still to do: sent to me, and not marked done on this phone */
export function openJobs(s: State): OfficeJob[] {
  const done = new Set(s.jobsDone.filter((x) => x.state !== 'rejected').map((x) => x.id))
  return (s.day?.jobs ?? []).filter((j) => !done.has(j.id))
}
/** My latest fix request for a record, with the admin's decision once there is one */
export function fixFor(s: State, targetId: string) {
  const c = [...s.corrections].reverse().find((x) => x.targetId === targetId)
  if (!c) return null
  const d = s.day?.myCorrections?.find((x) => x.id === c.id)
  return { ...c, decision: d?.status ?? null, decisionNote: d?.decision_note ?? null }
}

/* ---------------- sending and refreshing ---------------- */
let inflight: Promise<void> | null = null

export function syncNow(): Promise<void> {
  if (!session.get()) return Promise.resolve()
  inflight ??= run().finally(() => (inflight = null))
  return inflight
}

async function run() {
  set({ syncing: true })
  try {
    const scans = state.records.filter((r) => r.state === 'waiting')
    const reports = state.reports.filter((r) => r.state === 'waiting')
    const corrections = state.corrections.filter((r) => r.state === 'waiting')
    const jobsDone = state.jobsDone.filter((r) => r.state === 'waiting')
    if (scans.length || reports.length || corrections.length || jobsDone.length) {
      const res = await api<{ accepted: { scans: string[]; reports: string[]; corrections?: string[]; jobsDone?: string[] }; rejected: { type: string; id: string; reason: string }[] }>('/sync', {
        body: {
          appVersion: APP_VERSION,
          pendingAfter: 0,
          scans: scans.map((r) => ({ id: r.id, binId: r.binId, qrCode: r.qrCode, scannedAt: r.scannedAt, lat: r.lat, lng: r.lng, accuracy: r.accuracy, notCollectedReason: r.notCollectedReason, noLabel: r.noLabel || undefined })),
          reports: reports.map((r) => ({ id: r.id, kind: r.kind, binId: r.binId, propertyId: r.propertyId, lat: r.lat, lng: r.lng, note: r.note, reportedAt: r.reportedAt })),
          corrections: corrections.map((r) => ({ id: r.id, kind: r.kind, targetId: r.targetId, to: r.to, note: r.note, createdAt: r.createdAt })),
          jobsDone: jobsDone.map((r) => ({ reportId: r.id, note: r.note, doneAt: r.doneAt })),
        },
      })
      const ok = new Set([...res.accepted.scans, ...res.accepted.reports, ...(res.accepted.corrections ?? []), ...(res.accepted.jobsDone ?? [])])
      const bad = new Map(res.rejected.map((x) => [x.id, x.reason]))
      const mark = <T extends { id: string; state: SendState; rejectReason?: string }>(r: T): T =>
        r.state !== 'waiting' ? r : ok.has(r.id) ? { ...r, state: 'sent' } : bad.has(r.id) ? { ...r, state: 'rejected', rejectReason: plainReason(bad.get(r.id)!) } : r
      set({ records: state.records.map(mark), reports: state.reports.map(mark), corrections: state.corrections.map(mark), jobsDone: state.jobsDone.map(mark) })
    }
    const day = await api<Day>('/bootstrap')
    set({ day, lastCheck: new Date().toISOString(), lastError: null })
  } catch (e) {
    const a = e as ApiError
    if (a.status === 401) session.set(null)
    set({ lastError: a.offline ? null : a.message })
  } finally {
    set({ syncing: false })
  }
}

/** The server's reason codes, in words a collector understands */
function plainReason(r: string) {
  if (r.startsWith('unknown_bin')) return 'The server doesn’t know this bin. Tell your admin.'
  if (r.startsWith('bin_retired')) return 'This bin was taken out of service.'
  if (r.startsWith('not_your_job')) return 'This job was taken off you. Ask your admin.'
  if (r.startsWith('office_only')) return 'The office closes this one.'
  if (r.startsWith('unknown_record')) return 'The record isn’t on the server yet, or was removed. Try again after it sends.'
  return r.replace(/^\w+: /, '')
}

/** Keep things moving by themselves: on start, when network comes back, and every minute (so new reports show up live) */
let started = false
export function startAutoSync() {
  if (started) return
  started = true
  void syncNow()
  addEventListener('online', () => void syncNow())
  setInterval(() => {
    if (!navigator.onLine) return
    const stale = !state.lastCheck || Date.now() - Date.parse(state.lastCheck) > 55_000
    if (waitingCount(state) || (stale && document.visibilityState === 'visible')) void syncNow()
  }, 60_000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow()
  })
}

/* ---------------- today's round ---------------- */
/** Today's date in Abuja (YYYY-MM-DD), from the phone's clock */
export const todayAbuja = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date())
const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay()

export type StopStatus = 'pending' | 'done' | 'skipped'
export interface Stop {
  household: Household
  bins: Bin[]
  status: StopStatus
  /** When it was done or skipped today */
  at?: string
  reason?: string
  unverified?: boolean
}

/** Stops on my round today, with what's already been done (by me or anyone, sent or still on the phone) */
export function todaysStops(s: State): Stop[] {
  const d = s.day
  if (!d) return []
  const today = todayAbuja()
  const wd = weekdayOf(today)
  // The server's "today" list only counts if it was fetched today
  const serverToday = d.today === today ? d.todayScans : []
  type Mark = { at: string; result: ServerScan['result']; reason?: string | null }
  const marks = new Map<string, Mark>()
  for (const x of serverToday) marks.set(x.bin_id, { at: x.scanned_at, result: x.result, reason: x.reason })
  for (const r of s.records) {
    if (r.state === 'rejected' || todayAbujaOf(r.scannedAt) !== today) continue
    const result = r.notCollectedReason ? 'not_collected' : !r.noLabel && r.distanceM != null && r.distanceM <= d.rules.verifyRadiusM ? 'collected' : 'unverified'
    marks.set(r.binId, { at: r.scannedAt, result, reason: r.notCollectedReason })
  }
  const byHousehold = new Map<string, Bin[]>()
  for (const b of d.bins) byHousehold.set(b.property_id, [...(byHousehold.get(b.property_id) ?? []), b])
  return d.households
    .filter((h) => h.collector_id === d.me.id && (h.collection_days ?? []).includes(wd) && byHousehold.has(h.id))
    .map((h) => {
      const bins = byHousehold.get(h.id)!
      const m = bins.map((b) => marks.get(b.id))
      const doneAll = m.every((x) => x && x.result !== 'not_collected')
      const skip = m.find((x) => x?.result === 'not_collected')
      const last = m.filter(Boolean).sort((a, b) => b!.at.localeCompare(a!.at))[0]
      if (doneAll) return { household: h, bins, status: 'done' as const, at: last!.at, unverified: m.some((x) => x!.result === 'unverified') }
      if (skip && m.every(Boolean)) return { household: h, bins, status: 'skipped' as const, at: skip.at, reason: skip.reason ?? undefined }
      return { household: h, bins, status: 'pending' as const }
    })
}
export const todayAbujaOf = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(iso))

/** Find the bin for a scanned label ("SWAS:QR-0001" or just "QR-0001") */
export function parseLabel(text: string) {
  const m = /QR-\d{4,}/i.exec(text.trim())
  return m ? m[0].toUpperCase() : null
}
/** This label hasn't been scanned at its bin yet (on the server or on this phone): ask the collector to check it's the right bin */
export function firstScanPending(s: State, bin: Bin) {
  return bin.first_scan_done === false && !s.records.some((r) => r.binId === bin.id && r.state !== 'rejected' && !r.notCollectedReason && !r.noLabel)
}

export function binForLabel(s: State, code: string) {
  return s.day?.bins.find((b) => b.qr_code === code) ?? null
}
export function householdOf(s: State, id: string) {
  return s.day?.households.find((h) => h.id === id) ?? null
}

/** Visit order: always the nearest stop not yet done, starting from where you are */
export function routeOrder<T extends { household: { lat: number; lng: number } }>(stops: T[], from: [number, number] | null): T[] {
  const left = [...stops]
  const out: T[] = []
  let here = from ?? (left[0] ? ([left[0].household.lat, left[0].household.lng] as [number, number]) : null)
  while (left.length && here) {
    let best = 0
    for (let i = 1; i < left.length; i++) if (distanceM(here, [left[i].household.lat, left[i].household.lng]) < distanceM(here, [left[best].household.lat, left[best].household.lng])) best = i
    const [s] = left.splice(best, 1)
    out.push(s)
    here = [s.household.lat, s.household.lng]
  }
  return out
}

export function distanceM(a: [number, number], b: [number, number]) {
  const R = 6371000
  const toR = (x: number) => (x * Math.PI) / 180
  const dLat = toR(b[0] - a[0])
  const dLng = toR(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[0])) * Math.cos(toR(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export const fmtDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10 || Math.round(m)} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`)
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' })
export function ago(iso: string | null) {
  if (!iso) return 'never'
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} days ago`
}
export const newId = () => crypto.randomUUID()

/* ---------------- full bins in my area ---------------- */
export const FULL_KINDS = ['Full bin', 'Overflow']
export interface FullBinAlert {
  id: string
  lat: number
  lng: number
  address: string
  kind: string
  at: string
  mine: boolean
}
function inside([lat, lng]: [number, number], poly: [number, number][]) {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ai, bi] = poly[i]
    const [aj, bj] = poly[j]
    if (bi > lng !== bj > lng && lat < ((aj - ai) * (lng - bi)) / (bj - bi) + ai) hit = !hit
  }
  return hit
}
/**
 * Open "bin full" reports in my patch: on a household of my round, inside a pilot area where I have households,
 * or (when there are no areas) within 1 km of one of my households.
 */
export function fullBinsNearMe(s: State): FullBinAlert[] {
  const d = s.day
  if (!d?.openReports) return []
  const myHouses = d.households.filter((h) => h.collector_id === d.me.id)
  const myIds = new Set(myHouses.map((h) => h.id))
  const myAreas = d.areas.filter((a) => myHouses.some((h) => h.area_id === a.id) && a.polygon?.length > 2)
  const houseById = new Map(d.households.map((h) => [h.id, h]))
  const binById = new Map(d.bins.map((b) => [b.id, b]))
  const out: FullBinAlert[] = []
  for (const r of d.openReports) {
    if (!FULL_KINDS.includes(r.kind)) continue
    const bin = r.bin_id ? binById.get(r.bin_id) : undefined
    const house = houseById.get(r.property_id ?? bin?.property_id ?? '')
    const lat = r.lat ?? bin?.lat ?? house?.lat
    const lng = r.lng ?? bin?.lng ?? house?.lng
    if (lat == null || lng == null) continue
    const mine = !!house && myIds.has(house.id)
    const near = mine || (myAreas.length ? myAreas.some((a) => inside([lat, lng], a.polygon)) : myHouses.some((h) => distanceM([lat, lng], [h.lat, h.lng]) < 1000))
    if (near) out.push({ id: r.id, lat, lng, address: house?.address ?? 'Reported location', kind: r.kind, at: r.reported_at, mine })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

/** The pilot areas I work in, for outlining on the map */
export function myAreas(s: State) {
  const d = s.day
  if (!d) return []
  const ids = new Set(d.households.filter((h) => h.collector_id === d.me.id).map((h) => h.area_id))
  return d.areas.filter((a) => ids.has(a.id) && a.polygon?.length > 2)
}
