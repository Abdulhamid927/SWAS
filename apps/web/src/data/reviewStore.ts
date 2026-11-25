/* ------------------------------------------------------------------
   Review queue, prototype. Things collectors send from the field that
   need an admin's yes or no before the records change:

   1. Correction requests: a collector asks to fix a record that has
      already synced (wrong bin size, wrong waste type, a collection
      logged as missed by mistake, a resident's phone number).
      Approve applies the fix; decline leaves the record as it was.

   2. Registration merges: a collector registered a property that looks
      like one already in the system (similar address, same phone, a few
      metres apart). Merge keeps the existing property only; Keep both
      adds the new one as a separate property and resident.

   Fictional sample data only. Later this comes from the backend.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { bins as sampleBins } from './sample'
import { getBinById, updateBin, getBinsAtProperty } from './binStore'
import { getUsers, updateUser, addUser } from './userStore'
import { logAudit, quietly } from './auditStore'
import { distanceM, type LatLng } from '../lib/geo'

export type DecisionStatus = 'pending' | 'approved' | 'declined'
export type CorrectionKind = 'status' | 'size' | 'wasteType' | 'phone'

export interface CorrectionRequest {
  id: string
  kind: CorrectionKind
  binId: string | null
  userId: string | null
  property: string
  zoneId: string
  collectorId: string
  from: string
  to: string
  note: string
  photo: boolean
  submitted: string
  status: DecisionStatus
  decided: string | null
}

export type MergeStatus = 'pending' | 'merged' | 'separate'
export interface MergeCase {
  id: string
  existing: { property: string; zoneId: string; position: LatLng; userId: string | null; name: string | null; phone: string | null; bins: number }
  incoming: { property: string; name: string; phone: string; position: LatLng; collectorId: string; registered: string }
  /** Why the system thinks these are the same place */
  reasons: string[]
  distance: number
  status: MergeStatus
  decided: string | null
}

export const correctionLabel: Record<CorrectionKind, string> = {
  status: 'Collection status',
  size: 'Bin size',
  wasteType: 'Waste type',
  phone: 'Resident phone',
}

/* ---------------- seed: corrections ---------------- */
const users = getUsers()
const missed = sampleBins.filter((b) => b.status === 'missed')
const b240 = sampleBins.map((b) => getBinById(b.id)!).filter((b) => b && b.size === '240 L')
const general = sampleBins.filter((b) => b.wasteType === 'General')

// A user whose property has a bin with a collector (to name the collector)
const phoneUser = users.find((u, i) => i > 20 && getBinsAtProperty(u.property).some((b) => b.collectorId))!
const phoneBin = getBinsAtProperty(phoneUser.property).find((b) => b.collectorId)!
// Swap two digits of the last block: a typical typo
const fixedPhone = phoneUser.phone.replace(/(\d)(\d)(\d{2})$/, '$2$1$3')

const mk = (b: { id: string; property: string; zoneId: string; collectorId: string | null }) => ({ binId: b.id, property: b.property, zoneId: b.zoneId, collectorId: b.collectorId! })

let corrections: CorrectionRequest[] = [
  { id: 'cor-104', kind: 'status', ...mk(missed[2]), userId: null, from: 'Missed', to: 'Collected today, 07:48', note: 'Phone had no network at this street, so the scan did not go through. Bin was emptied. Photo of the empty bin attached.', photo: true, submitted: 'Today, 09:12', status: 'pending', decided: null },
  { id: 'cor-103', kind: 'size', ...mk(b240[11]), userId: null, from: '240 L', to: '1,100 L', note: 'This is the big communal bin for the whole compound, not a 240 L wheelie bin.', photo: true, submitted: 'Today, 08:03', status: 'pending', decided: null },
  { id: 'cor-102', kind: 'phone', binId: phoneBin.id, userId: phoneUser.id, property: phoneUser.property, zoneId: phoneUser.zoneId, collectorId: phoneBin.collectorId!, from: phoneUser.phone, to: fixedPhone, note: 'Resident says two digits were swapped when they registered. Confirmed by calling the new number.', photo: false, submitted: 'Yesterday, 16:20', status: 'pending', decided: null },
  { id: 'cor-101', kind: 'wasteType', ...mk(general[23]), userId: null, from: 'General', to: 'Recyclable', note: 'Resident separates plastics and cans into this bin. The general waste bin is the other one at the gate.', photo: true, submitted: 'Yesterday, 11:47', status: 'pending', decided: null },
  // Already decided
  { id: 'cor-098', kind: 'size', ...mk(b240[30]), userId: null, from: '240 L', to: '120 L', note: 'Small bin, wrong size picked at registration.', photo: true, submitted: '18 Nov', status: 'approved', decided: '18 Nov' },
  { id: 'cor-095', kind: 'status', ...mk(missed[5]), userId: null, from: 'Missed', to: 'Collected 15 Nov, 10:05', note: 'Collected but forgot to scan.', photo: false, submitted: '16 Nov', status: 'declined', decided: '16 Nov' },
  { id: 'cor-091', kind: 'wasteType', ...mk(general[60]), userId: null, from: 'General', to: 'Organic', note: 'Market stall, food waste only.', photo: true, submitted: '12 Nov', status: 'approved', decided: '12 Nov' },
]

/* ---------------- seed: registration merges ---------------- */
// Move a point a few metres (north/east), for the "new" registration
const offset = ([lat, lng]: LatLng, north: number, east: number): LatLng => [lat + north / 111_320, lng + east / (111_320 * Math.cos((lat * Math.PI) / 180))]

const variants: { pick: number; spell: (p: string) => string; samePhone: boolean; sameName: boolean; n: number; e: number; registered: string }[] = [
  { pick: 6, spell: (p) => p.replace('Plot ', 'Plt ').replace(/ St$/, ' Street'), samePhone: true, sameName: true, n: 9, e: -6, registered: 'Today, 10:02' },
  { pick: 19, spell: (p) => p.replace(', ', ' ').toUpperCase(), samePhone: true, sameName: false, n: -14, e: 11, registered: 'Today, 08:41' },
  { pick: 33, spell: (p) => p.replace('Plot ', 'No. ').replace(/ Cres$/, ' Crescent'), samePhone: false, sameName: true, n: 18, e: 7, registered: 'Yesterday, 15:30' },
  { pick: 47, spell: (p) => `${p} (Gate B)`, samePhone: false, sameName: false, n: -31, e: -22, registered: 'Yesterday, 12:18' },
  { pick: 58, spell: (p) => p.replace(/(\d+)/, (d) => `${d}A`), samePhone: false, sameName: false, n: 24, e: 28, registered: '20 Nov' },
  // Already decided
  { pick: 71, spell: (p) => p.replace('Plot ', 'Plt '), samePhone: true, sameName: true, n: 5, e: 4, registered: '17 Nov' },
  { pick: 84, spell: (p) => `${p}, Flat 2`, samePhone: false, sameName: false, n: 12, e: -9, registered: '14 Nov' },
]
const otherNames = ['Halima Garba', 'Emeka Obi', 'Bilkisu Abdullahi', 'Tunde Ajayi', 'Grace Akpan', 'Musa Ibrahim', 'Chinedu Okafor']
const otherPhone = (i: number) => `081${i} ${String(300 + i * 47).slice(0, 3)} ${String(2000 + i * 913).slice(0, 4)}`

let merges: MergeCase[] = variants.map((v, i) => {
  const u = users[v.pick]
  const pos = offset(u.position, v.n, v.e)
  const propBins = getBinsAtProperty(u.property)
  const collectorId = propBins.find((b) => b.collectorId)?.collectorId ?? 'col-1'
  const reasons = [`${Math.round(distanceM(u.position, pos))} m apart`, 'Similar address']
  if (v.samePhone) reasons.unshift('Same phone number')
  if (v.sameName) reasons.unshift('Same resident name')
  const decided = i === 5 ? 'merged' : i === 6 ? 'separate' : 'pending'
  return {
    id: `mrg-${String(52 - i).padStart(3, '0')}`,
    existing: { property: u.property, zoneId: u.zoneId, position: u.position, userId: u.id, name: u.name, phone: u.phone, bins: propBins.length },
    incoming: { property: v.spell(u.property), name: v.sameName ? u.name : otherNames[i], phone: v.samePhone ? u.phone : otherPhone(i), position: pos, collectorId, registered: v.registered },
    reasons,
    distance: Math.round(distanceM(u.position, pos)),
    status: decided,
    decided: decided === 'pending' ? null : v.registered,
  }
})

/* ---------------- tiny external store ---------------- */
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useCorrections = () => useSyncExternalStore(subscribe, () => corrections)
export const useMerges = () => useSyncExternalStore(subscribe, () => merges)

const nowLabel = () => `Today, ${new Date().toTimeString().slice(0, 5)}`

/* Approve applies the fix to the bin / resident; decline changes nothing */
export function decideCorrection(id: string, approve: boolean) {
  const c = corrections.find((x) => x.id === id)
  if (!c || c.status !== 'pending') return
  if (approve)
    quietly(() => {
      if (c.kind === 'status' && c.binId) updateBin(c.binId, { status: 'collected', lastCollected: `Today ${c.to.slice(-5)}` })
      if (c.kind === 'size' && c.binId) updateBin(c.binId, { size: c.to as '120 L' | '240 L' | '1,100 L' })
      if (c.kind === 'wasteType' && c.binId) updateBin(c.binId, { wasteType: c.to as 'General' | 'Recyclable' | 'Organic' })
      if (c.kind === 'phone' && c.userId) updateUser(c.userId, { phone: c.to })
    })
  corrections = corrections.map((x) => (x.id === id ? { ...x, status: approve ? 'approved' : 'declined', decided: nowLabel() } : x))
  emit()
  logAudit('review', approve ? 'Approved correction' : 'Declined correction', c.binId ?? c.property, { link: c.binId ? `/bins/${c.binId}` : c.userId ? `/users/${c.userId}` : '/review', detail: `${c.from} → ${c.to}` })
}

/* Merge keeps the existing property only. Keep both registers the new
   property and its resident as separate records. */
export function decideMerge(id: string, merge: boolean) {
  const m = merges.find((x) => x.id === id)
  if (!m || m.status !== 'pending') return
  if (!merge) quietly(() => addUser({ name: m.incoming.name, phone: m.incoming.phone, email: null, property: m.incoming.property, zoneId: m.existing.zoneId, position: m.incoming.position }))
  merges = merges.map((x) => (x.id === id ? { ...x, status: merge ? 'merged' : 'separate', decided: nowLabel() } : x))
  emit()
  logAudit('review', merge ? 'Merged duplicate registration' : 'Kept both registrations', m.incoming.property, { link: '/review?tab=merges', detail: merge ? 'Kept the existing property' : `Added ${m.incoming.name} as a new resident` })
}
