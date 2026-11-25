/* ------------------------------------------------------------------
   Collectors registry (prototype). Starts from the sample collectors
   and keeps newly created ones in memory while the tab is open.
   Later this is replaced by the backend's Collectors API.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { collectors as seed, type Collector } from './sample'
import { getDistrict, areasOf, zoneOfPlace } from './abuja'
import { centroid, distanceM, type LatLng } from '../lib/geo'
import { logAudit } from './auditStore'

export interface CollectorRecord extends Collector {
  phone: string
  staffId: string
  createdAt: number
  /** Set when a collector leaves or is suspended. Inactive collectors keep their history but get no bins or route. */
  inactive: { date: string; reason: string } | null
}

const phones = ['0803', '0806', '0813', '0816', '0703', '0706', '0810', '0905']
let state: CollectorRecord[] = seed.map((c, i) => ({
  ...c,
  phone: `${phones[i % phones.length]} ${String(312 + i * 37).padStart(3, '0')} ${String(4021 + i * 113).slice(-4)}`,
  staffId: `COL-${String(101 + i).padStart(4, '0')}`,
  createdAt: i,
  inactive: null,
}))
// Working collectors only (cached so React sees a stable snapshot)
let active = state
const listeners = new Set<() => void>()
const emit = () => {
  active = state.filter((c) => !c.inactive)
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Working collectors: the ones bins, routes and reports can go to */
export const useCollectors = () => useSyncExternalStore(subscribe, () => active)
/** Everyone, including deactivated collectors (Collectors list, profiles) */
export const useAllCollectors = () => useSyncExternalStore(subscribe, () => state)

/* For non-React helpers (working collectors only) */
export const getCollectors = () => active

export function nextStaffId() {
  return `COL-${String(101 + state.length).padStart(4, '0')}`
}

/* The place (area) a route belongs to, within the collector's home zone:
   the zone's area whose centre is nearest the middle of the route, or the
   zone itself when it has no areas yet. */
export function zoneForArea(area: LatLng[], districtId = 'garki') {
  const d = getDistrict(districtId)!
  const areas = areasOf(d)
  if (!areas.length) return { id: d.id, name: d.name }
  const mid = centroid(area)
  return areas.reduce((best, z) => (distanceM(z.center, mid) < distanceM(best.center, mid) ? z : best))
}

/* A collector's home zone (where they live and work); routes must stay inside it */
export const homeZone = (c: Pick<Collector, 'zoneId'>) => zoneOfPlace(c.zoneId)!

/* Nigerian mobile: 11 digits starting 070/080/081/090/091 (spaces allowed) */
export const phoneOk = (p: string) => /^0[789][01]\d{8}$/.test(p.replace(/\s+/g, ''))
export const formatPhone = (p: string) => {
  const d = p.replace(/\D/g, '')
  return d.length === 11 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : p
}
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')

export const getCollector = (id: string): CollectorRecord | null => state.find((c) => c.id === id) ?? null

/* Edit details or redraw the route area (zone follows the new area) */
export function updateCollector(id: string, patch: Partial<Pick<CollectorRecord, 'name' | 'phone' | 'contractorId' | 'area'>>) {
  const before = getCollector(id)
  if (before) {
    const what = patch.area ? 'Redrew route area' : 'Edited collector details'
    const changed = (['name', 'phone', 'contractorId'] as const).filter((k) => patch[k] !== undefined && patch[k] !== before[k])
    const detail = patch.area ? `${patch.area.length} corners` : changed.length ? `Changed ${changed.map((k) => (k === 'contractorId' ? 'contractor' : k)).join(', ')}` : 'No changes'
    logAudit(patch.area ? 'routes' : 'collectors', what, patch.name ?? before.name, { link: `/collectors/${id}`, detail })
  }
  state = state.map((c) => {
    if (c.id !== id) return c
    const next = { ...c, ...patch }
    if (patch.name) next.initials = initialsOf(patch.name)
    if (patch.area) next.zoneId = zoneForArea(patch.area, homeZone(c).id).id
    return next
  })
  emit()
}

export function addCollector(input: { name: string; phone: string; contractorId: string; districtId: string; area: LatLng[] }) {
  const rec: CollectorRecord = {
    id: `col-${Date.now()}`,
    name: input.name,
    initials: initialsOf(input.name),
    contractorId: input.contractorId,
    zoneId: zoneForArea(input.area, input.districtId).id,
    onDuty: false,
    area: input.area,
    phone: input.phone,
    staffId: nextStaffId(),
    createdAt: Date.now(),
    inactive: null,
  }
  state = [...state, rec]
  emit()
  logAudit('collectors', 'Added collector', rec.name, { link: `/collectors/${rec.id}`, detail: `${rec.staffId} · ${getDistrict(input.districtId)?.name ?? ''}` })
  return rec
}

const todayLabel = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Collector leaves or is suspended. Move or unassign their bins first (the page does that). */
export function deactivateCollector(id: string, reason: string, detail?: string) {
  const c = getCollector(id)
  if (!c || c.inactive) return
  state = state.map((x) => (x.id === id ? { ...x, inactive: { date: todayLabel(), reason }, onDuty: false } : x))
  emit()
  logAudit('collectors', 'Deactivated collector', c.name, { link: `/collectors/${id}`, detail: [`Reason: ${reason}`, detail].filter(Boolean).join(' · ') })
}

export function reactivateCollector(id: string) {
  const c = getCollector(id)
  if (!c || !c.inactive) return
  state = state.map((x) => (x.id === id ? { ...x, inactive: null } : x))
  emit()
  logAudit('collectors', 'Reactivated collector', c.name, { link: `/collectors/${id}` })
}

/* ---------------- daily walking path ----------------
   Each morning the system orders a collector's bins into a walking path
   (nearest next stop). An admin can reorder it; the custom order is kept
   until they reset it. */
let orders: Record<string, string[]> = {}
const orderListeners = new Set<() => void>()
export const useRouteOrders = () =>
  useSyncExternalStore(
    (l) => {
      orderListeners.add(l)
      return () => orderListeners.delete(l)
    },
    () => orders,
  )

export function setRouteOrder(id: string, binIds: string[] | null, detail?: string) {
  const c = getCollector(id)
  const next = { ...orders }
  if (binIds) next[id] = binIds
  else delete next[id]
  orders = next
  orderListeners.forEach((l) => l())
  if (c) logAudit('routes', binIds ? 'Reordered walking path' : 'Reset walking path to suggested order', c.name, { link: `/collectors/${id}`, detail })
}

/** Nearest-next-stop order, starting from the route area's first corner */
export function suggestedOrder<T extends { id: string; position: LatLng }>(start: LatLng, stops: T[]): T[] {
  const left = [...stops]
  const out: T[] = []
  let at = start
  while (left.length) {
    let best = 0
    for (let i = 1; i < left.length; i++) if (distanceM(at, left[i].position) < distanceM(at, left[best].position)) best = i
    const [next] = left.splice(best, 1)
    out.push(next)
    at = next.position
  }
  return out
}
