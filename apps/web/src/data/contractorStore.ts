/* ------------------------------------------------------------------
   Contractors (prototype). Waste companies AEPB contracts per zone.
   No contractor login (decision #1): admins manage them here and send
   them scorecards as exports.
   The list lives in sample.ts's `contractors` array and is changed in
   place, so every page that looks a contractor up by id sees new ones.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { contractors, scorecards, type Contractor } from './sample'
import { zoneOfPlace, areaName } from './abuja'
import { logAudit } from './auditStore'

export interface ContractorInfo {
  /** CAC registration number */
  rc: string
  contact: string
  phone: string
  email: string
  since: string
  status: 'active' | 'suspended'
  /** Last 7 days completion %, oldest first (sample) */
  trend: number[]
}

const info = new Map<string, ContractorInfo>([
  ['c1', { rc: 'RC 1184032', contact: 'Olumide Bakare', phone: '0803 441 2290', email: 'ops@greenway.example.com', since: 'Sep 2026', status: 'active', trend: [] }],
  ['c2', { rc: 'RC 1420917', contact: 'Hadiza Sule', phone: '0806 712 0384', email: 'dispatch@cleancity.example.com', since: 'Sep 2026', status: 'active', trend: [] }],
  ['c3', { rc: 'RC 987551', contact: 'Peter Agbo', phone: '0813 230 5517', email: 'garki@ecohaul.example.com', since: 'Sep 2026', status: 'active', trend: [] }],
  ['c4', { rc: 'RC 1655208', contact: 'Rahila Musa', phone: '0703 118 9046', email: 'field@zenithenv.example.com', since: 'Sep 2026', status: 'active', trend: [] }],
])
for (const s of scorecards) {
  const i = info.get(s.id)
  if (i) i.trend = s.trend
}

export type ContractorRecord = Contractor & ContractorInfo

let snapshot: ContractorRecord[] = build()
function build() {
  return contractors.map((c) => ({ ...c, ...info.get(c.id)! }))
}
const listeners = new Set<() => void>()
const emit = () => {
  snapshot = build()
  listeners.forEach((l) => l())
}
export const useContractors = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snapshot,
  )
export const getContractor = (id: string) => snapshot.find((c) => c.id === id) ?? null
export const contractorName = (id: string) => contractors.find((c) => c.id === id)?.name ?? '–'

/** Short name for a place: "Area 7" for an area, "Kubwa" for a whole zone */
export const placeShort = (id: string) => {
  const d = zoneOfPlace(id)
  return !d ? id : d.id === id ? d.name : areaName(id)
}
export const placesText = (ids: string[]) => (ids.length ? ids.map(placeShort).join(' · ') : 'No zones yet')

export interface ContractorInput {
  name: string
  rc: string
  contact: string
  phone: string
  email: string
  zoneIds: string[]
}

export function addContractor(input: ContractorInput) {
  const id = `c${Date.now()}`
  contractors.push({ id, name: input.name, zoneIds: input.zoneIds })
  info.set(id, { rc: input.rc, contact: input.contact, phone: input.phone, email: input.email, since: new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }), status: 'active', trend: [] })
  emit()
  logAudit('contractors', 'Added contractor', input.name, { link: `/contractors/${id}`, detail: `Serves ${placesText(input.zoneIds)}` })
  return id
}

export function updateContractor(id: string, input: ContractorInput) {
  const c = contractors.find((x) => x.id === id)
  const i = info.get(id)
  if (!c || !i) return
  const zonesChanged = c.zoneIds.join() !== input.zoneIds.join()
  const before = c.zoneIds
  c.name = input.name
  c.zoneIds = input.zoneIds
  info.set(id, { ...i, rc: input.rc, contact: input.contact, phone: input.phone, email: input.email })
  emit()
  logAudit('contractors', 'Edited contractor', input.name, { link: `/contractors/${id}`, detail: zonesChanged ? `Zones ${placesText(before)} → ${placesText(input.zoneIds)}` : 'Contact details updated' })
}

export function setContractorStatus(id: string, status: ContractorInfo['status'], reason?: string) {
  const c = contractors.find((x) => x.id === id)
  const i = info.get(id)
  if (!c || !i || i.status === status) return
  info.set(id, { ...i, status })
  emit()
  logAudit('contractors', status === 'suspended' ? 'Suspended contractor' : 'Reinstated contractor', c.name, { link: `/contractors/${id}`, detail: reason ? `Reason: ${reason}` : undefined })
}

/** Which other contractors already serve these places */
export function sharedPlaces(id: string | null, zoneIds: string[]) {
  return zoneIds.flatMap((z) => contractors.filter((c) => c.id !== id && c.zoneIds.includes(z)).map((c) => ({ place: z, by: c.name })))
}
