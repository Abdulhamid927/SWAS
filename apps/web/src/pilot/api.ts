/* ------------------------------------------------------------------
   Talking to the SWAS API (apps/api) from the dashboard.
   - Same address as the dashboard (/api); in development Vite passes
     it on to the API on port 3001 (see vite.config.ts).
   - Sign-in is an httpOnly cookie the browser sends by itself; the
     dashboard never sees or stores the token.
------------------------------------------------------------------- */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

export class ApiError extends Error {
  constructor(
    /** HTTP status; 0 = the API couldn't be reached */
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
  get offline() {
    return this.status === 0
  }
}

/* Called when the API says the sign-in has ended (e.g. it expired), so the dashboard can sign out too */
let onUnauthorized: () => void = () => {}
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn
}

const OFFLINE = 'The SWAS server isn’t running, or can’t be reached.'

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; quiet401?: boolean } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers: opts.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: 'same-origin',
    })
  } catch {
    throw new ApiError(0, OFFLINE)
  }
  const json = (res.headers.get('content-type') ?? '').includes('application/json') ? await res.json().catch(() => null) : null
  if (res.ok) {
    setServer({ reachable: true })
    return json as T
  }
  // The dev proxy answers 5xx with no JSON body when the API is down
  if (!json && res.status >= 500) {
    setServer({ reachable: false })
    throw new ApiError(0, OFFLINE)
  }
  if (res.status === 401 && !opts.quiet401) onUnauthorized()
  const msg = Array.isArray(json?.message) ? json.message.join(', ') : (json?.message ?? `Request failed (${res.status})`)
  throw new ApiError(res.status, msg)
}

/** Link for a file the API sends as a download (CSV, JSON export, photo) */
export const apiUrl = (path: string) => `/api${path}`

/* ---------------- is the server up, and which data does it hold ---------------- */
interface ServerState {
  reachable: boolean | null
  dataset: 'pilot' | 'demo' | null
  db: 'pglite' | 'postgres' | null
}
let server: ServerState = { reachable: null, dataset: null, db: null }
const serverListeners = new Set<() => void>()
function setServer(patch: Partial<ServerState>) {
  const next = { ...server, ...patch }
  if (next.reachable === server.reachable && next.dataset === server.dataset && next.db === server.db) return
  server = next
  serverListeners.forEach((l) => l())
}
export async function checkServer() {
  try {
    const h = await api<{ dataset: 'pilot' | 'demo'; db: 'pglite' | 'postgres' }>('/health')
    setServer({ reachable: true, dataset: h.dataset ?? 'pilot', db: h.db })
  } catch {
    setServer({ reachable: false })
  }
  return server
}
export const useServer = () =>
  useSyncExternalStore(
    (l) => {
      serverListeners.add(l)
      if (server.dataset === null) void checkServer()
      return () => serverListeners.delete(l)
    },
    () => server,
  )

/* ---------------- read hook: data, error, loading, reload; optional polling ---------------- */
export function useApi<T>(path: string | null, opts: { pollMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(!!path)
  const seq = useRef(0)

  const load = useCallback(
    async (quiet = false) => {
      if (!path) return
      const my = ++seq.current
      if (!quiet) setLoading(true)
      try {
        const d = await api<T>(path)
        if (my !== seq.current) return
        setData(d)
        setError(null)
      } catch (e) {
        if (my !== seq.current) return
        setError(e instanceof ApiError ? e : new ApiError(0, OFFLINE))
      } finally {
        if (my === seq.current) setLoading(false)
      }
    },
    [path],
  )

  useEffect(() => {
    void load()
  }, [load])

  // Refresh in the background while the tab is visible
  useEffect(() => {
    if (!opts.pollMs || !path) return
    const t = setInterval(() => document.visibilityState === 'visible' && void load(true), opts.pollMs)
    return () => clearInterval(t)
  }, [load, opts.pollMs, path])

  return { data, error, loading, reload: () => load(true) }
}

/* ---------------- shapes the API returns ---------------- */
export interface Collector {
  id: string
  code: string
  name: string
  phone: string
  email: string
  active: boolean
  first_signed_in_at: string | null
  created_at: string
  last_seen_at: string | null
  last_sync_at: string | null
  pending_count: number
  app_version: string | null
  households: number
  scans_total: number
  scans_today: number
  reports: number
  /** Residents' disputes about this collector that the office upheld (the pickup didn't happen) */
  upheld_disputes: number
  /** Residents' "Problem with the collector" reports about them */
  resident_complaints: number
  /** pending: signed up in the app and confirmed their email, waiting for an admin */
  status: 'pending' | 'approved'
  self_signup: boolean
  email_verified_at: string | null
  /** The company the collector works for */
  contractor_id: string | null
  contractor_name: string | null
}

/** A collector's phone on the live map: where it is now and the path it took today */
export interface LivePosition {
  id: string
  code: string
  name: string
  lat: number
  lng: number
  accuracy: number | null
  at: string
  trail: [number, number][]
}

/** A household (an owner; everyone there shares its bins, and it can list units) or a resident on a big estate (their own bins) */
export type PlaceKind = 'household' | 'resident'

export interface HouseholdRow {
  id: string
  kind: PlaceKind
  /** A resident's house or flat on the estate (null for a household) */
  unit: string | null
  address: string
  district: string | null
  lat: number
  lng: number
  area_id: string | null
  area_name: string | null
  collection_days: number[]
  registered_at: string
  possible_duplicate_of: string | null
  registered_by_name: string | null
  /** Whose round the household is on (null: on nobody's round) */
  collector_id: string | null
  collector_name: string | null
  /** Short note shown to the collector, e.g. "Ask the security man at the gate" */
  access_note: string | null
  residents: { id: string; full_name: string | null; phone: string | null; erased: boolean }[] | null
  bins: number
  last_collected: string | null
}

export interface Resident {
  id: string
  full_name: string | null
  phone: string | null
  consent: boolean
  consent_at: string | null
  erased_at: string | null
  erase_reason: string | null
  consent_by_name: string | null
  consent_by_code: string | null
}

export interface Bin {
  id: string
  code: string
  waste_type: string
  size: string
  qr_code: string | null
  lat: number
  lng: number
  created_at: string
  retired_at: string | null
  retired_reason: string | null
  /** null: placed on the dashboard map; the first good scan at the bin sets its exact spot */
  gps_locked_at: string | null
  /** Labels this bin had before (replaced or retired) */
  replaced_qr_codes: string[]
  // The label on the bin now (from the household page only)
  printed_count?: number | null
  delivered_at?: string | null
  placed_on?: 'bin' | 'property' | null
}

export interface Photo {
  id: string
  owner_type: 'property' | 'bin' | 'report' | 'report_after'
  owner_id?: string
  taken_at: string
}

export interface HouseholdDetail {
  household: HouseholdRow & { gps_accuracy: number | null; registered_by_code: string | null; collector_code: string | null; received_at: string; removed_at: string | null; merged_into: string | null; merged_into_address?: string | null; added_by_admin: string | null; added_by_admin_name: string | null }
  residents: Resident[]
  bins: Bin[]
  photos: Photo[]
  scans: { id: string; scanned_at: string; result: ScanResult; distance_m: number | null; reason: string | null; bin_code: string; collector_name: string }[]
  /** The household's sign-in to the residents' dashboard (null: none yet) */
  residentAccount: ResidentAccount | null
  /** Every other live place at the same map pin (a big estate) */
  same_address: { id: string; kind: PlaceKind; unit: string | null; address: string }[]
  /** The household's flats or units (empty for a resident) */
  units: Unit[]
}

/** A flat or house under a household: a label and the person living there (added with their agreement) */
export interface Unit {
  id: string
  label: string
  full_name: string | null
  erased: boolean
  created_at: string
}

export interface ResidentAccount {
  id: string
  email: string
  status: 'pending' | 'approved'
  first_signed_in_at: string | null
  last_seen_at: string | null
}

export type ScanResult = 'collected' | 'unverified' | 'not_collected'
export interface ScanRow {
  id: string
  scanned_at: string
  received_at: string
  result: ScanResult
  distance_m: number | null
  accuracy: number | null
  reason: string | null
  bin_id: string
  bin_code: string
  qr_code: string | null
  property_id: string
  address: string
  area_name: string | null
  collector_id: string
  collector_name: string
  collector_code: string
}

export interface DueRow {
  date: string
  bin_id: string
  bin_code: string
  property_id: string
  address: string
  area_name: string | null
  status: 'collected' | 'missed' | 'pending'
}

/** Reports residents can't have sent to a collector as a job (same list as the server's NEVER_A_JOB) */
export const NEVER_A_JOB = ['Disputed pickup', 'Problem with the collector']

export type ReportStatus = 'open' | 'in_progress' | 'resolved'

export interface Report {
  id: string
  kind: string
  status: ReportStatus
  note: string | null
  lat: number | null
  lng: number | null
  reported_at: string
  received_at: string
  resolved_at: string | null
  resolution: string | null
  /** Who sent it: a collector from the app, or a resident from their dashboard */
  reporter: 'collector' | 'resident'
  /** The collector who sent it (null for residents' reports) */
  collector_id: string | null
  collector_name: string | null
  bin_code: string | null
  property_id?: string | null
  address: string | null
  photos?: { id: string; type: string }[] | null
  /** Residents' reports: who made it (office only) */
  reported_by: { name: string | null; property_id: string | null; address: string | null } | null
  /** The collector the report is about (disputes, problems with the collector) */
  subject_collector: { id: string; name: string; code: string } | null
  /** Sent to a collector as a job */
  job: { collector_id: string; collector_name: string | null; instruction: string | null; sent_at: string; done_at: string | null; note: string | null } | null
  scan_id: string | null
  missed_date: string | null
  dispute_decision: 'confirmed' | 'not_happened' | null
  decided_at: string | null
}

export interface ReportDetail {
  report: Report
  photos: Photo[]
  replies: { at: string; body: string; admin_name: string | null }[]
  /** The pickup a dispute is about */
  scan: { id: string; scanned_at: string; result: ScanResult; original_result: ScanResult | null; collector_name: string | null; collector_code: string | null } | null
}

/** What the Review page and the menu badge count */
export interface ReviewCounts {
  duplicates: number
  corrections: number
  signups: number
  disputes: number
  residentReports: number
}

/** A resident who signed themselves up and confirmed their email, waiting for the office */
export interface Signup {
  id: string
  name: string
  email: string
  phone: string
  created_at: string
  kind: PlaceKind
  unit: string | null
  /** How many places are already registered at this pin */
  same_address: number
  signup: { address?: string; district?: string | null; lat?: number; lng?: number; accuracy?: number | null; bins?: { wasteType: string; size: string }[]; accessNote?: string | null; consentAt?: string } | null
  /** Registered households within the duplicate distance of the pin, nearest first */
  nearby: { id: string; address: string; distance_m: number; has_account: boolean }[]
}

/** Residents' complaints and disputes about one collector (GET /collectors/:id) */
export interface CollectorComplaint {
  id: string
  kind: string
  reported_at: string
  status: ReportStatus
  dispute_decision: 'confirmed' | 'not_happened' | null
  from: string | null
  property_id: string | null
  address: string | null
}

export interface Area {
  id: string
  name: string
  polygon: [number, number][]
  households: number
}

export interface QrRow {
  code: string
  state: 'unused' | 'linked' | 'retired'
  created_at: string
  printed_count: number
  linked_at: string | null
  retired_at: string | null
  bin_id: string | null
  bin_code: string | null
  gps_locked_at: string | null
  property_id: string | null
  address: string | null
  // Made at registration: printed, then delivered (handed over or put up) on the bin or the gate/wall
  printed_at: string | null
  delivered_at: string | null
  placed_on: 'bin' | 'property' | null
  district: string | null
  waste_type: string | null
  size: string | null
}

/** Labels still to print or deliver, grouped by household (oldest first) */
export interface QueueLabel {
  code: string
  bin_id: string
  bin_code: string
  waste_type: string
  size: string
  printed_count: number
  printed_at: string | null
}
export interface QueueHousehold {
  id: string
  address: string
  district: string | null
  area_name: string | null
  registered_at: string
  stage: 'print' | 'deliver'
  labels: QueueLabel[]
}

/** One label: where it is (or was) and its bin's scans while it was on it */
export interface QrDetail {
  label: { code: string; state: QrRow['state']; created_at: string; printed_count: number; printed_at: string | null; linked_at: string | null; retired_at: string | null; retired_reason: string | null; delivered_at: string | null; placed_on: 'bin' | 'property' | null; delivered_by_name: string | null }
  bin: (Omit<Bin, 'retired_reason'> & { property_id: string; address: string; property_lat: number; property_lng: number; collector_name: string | null }) | null
  onBinNow: boolean
  scans: { id: string; scanned_at: string; result: ScanResult; distance_m: number | null; accuracy: number | null; lat: number | null; lng: number | null; reason: string | null; collector_name: string }[]
  /** Collectors' "wrong label" reports on the bin while this label was on it */
  reports: { id: string; kind: string; status: ReportStatus; note: string | null; reported_at: string; collector_name: string | null }[]
}

/** Every bin, for picking one to put a label on */
export interface BinRow {
  id: string
  code: string
  waste_type: string
  size: string
  qr_code: string | null
  retired_at: string | null
  gps_locked_at: string | null
  property_id: string
  address: string
  area_name: string | null
}

export interface EventRow {
  id: number
  kind: string
  title: string
  detail: string | null
  link: string | null
  at: string
  read_at: string | null
}

export interface Summary {
  from: string
  to: string
  generatedAt: string
  totals: { households: number; residentsWithConsent: number; bins: number; collectorsActive: number; householdsRegisteredInRange: number; householdsInAnArea: number }
  collection: { due: number; collected: number; missed: number; rate: number | null; scansVerified: number; scansUnverified: number; couldNotCollect: number; verifiedRate: number | null }
  reports: { total: number; resolved: number; byKind: { kind: string; total: number; resolved: number; avg_hours: number | null }[] }
  perCollector: { id: string; name: string; code: string; households: number; verified: number; unverified: number; reports: number }[]
  series: { date: string; due: number; collected: number; missed: number; registered: number }[]
}
