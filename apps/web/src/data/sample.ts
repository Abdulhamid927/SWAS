/* ------------------------------------------------------------------
   Sample data for the prototype. Entirely fictional, generated with a
   fixed seed so every reload looks the same. Shapes mirror what the
   backend will serve later (Bin, Collector, Contractor, Zone, ...).
------------------------------------------------------------------- */

export type BinStatus = 'collected' | 'pending' | 'missed' | 'unverified'

export interface Zone {
  id: string
  name: string
  center: [number, number]
}

export interface Contractor {
  id: string
  name: string
  zoneIds: string[]
}

export interface Collector {
  id: string
  name: string
  initials: string
  contractorId: string
  zoneId: string
  onDuty: boolean
  /** Route area polygon (lat, lng) drawn by an admin */
  area: [number, number][]
}

export interface Bin {
  id: string
  property: string
  zoneId: string
  collectorId: string
  wasteType: 'General' | 'Recyclable' | 'Organic'
  status: BinStatus
  position: [number, number]
}

/* Deterministic PRNG so the prototype is stable between reloads */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261122)
const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]

/* Approximate Garki District layout, Abuja */
export const GARKI_CENTER: [number, number] = [9.0335, 7.4905]

export const zones: Zone[] = [
  { id: 'a1', name: 'Area 1', center: [9.0418, 7.4818] },
  { id: 'a2', name: 'Area 2', center: [9.0402, 7.4925] },
  { id: 'a3', name: 'Area 3', center: [9.0385, 7.5028] },
  { id: 'a7', name: 'Area 7', center: [9.0318, 7.4840] },
  { id: 'a8', name: 'Area 8', center: [9.0300, 7.4948] },
  { id: 'a10', name: 'Area 10', center: [9.0282, 7.5050] },
  { id: 'a11', name: 'Area 11', center: [9.0228, 7.4872] },
  { id: 'g2', name: 'Garki II', center: [9.0210, 7.4985] },
]

export const contractors: Contractor[] = [
  { id: 'c1', name: 'GreenWay Waste Ltd', zoneIds: ['a1', 'a2'] },
  { id: 'c2', name: 'CleanCity Services', zoneIds: ['a3', 'a10'] },
  { id: 'c3', name: 'EcoHaul Nigeria', zoneIds: ['a7', 'a8'] },
  { id: 'c4', name: 'Zenith Environmental', zoneIds: ['a11', 'g2'] },
]

const collectorNames = [
  'Musa Ibrahim', 'Chinedu Okafor', 'Aisha Bello', 'Emeka Nwosu',
  'Fatima Yusuf', 'Tunde Adeyemi', 'Ngozi Eze', 'Ibrahim Sani',
  'Halima Abubakar', 'Segun Ogunleye', 'Zainab Lawal', 'Uche Obi',
  'Bashir Danjuma', 'Kemi Alade', 'Yakubu Garba', 'Blessing Okon',
]

/* Each zone is ~0.0095° wide; split it into two collector route areas */
const HALF_W = 0.0048
const HALF_H = 0.0036

export const collectors: Collector[] = zones.flatMap((zone, zi) => {
  const contractor = contractors.find((c) => c.zoneIds.includes(zone.id))!
  const [lat, lng] = zone.center
  return [0, 1].map((side) => {
    const name = collectorNames[zi * 2 + side]
    const west = side === 0 ? lng - HALF_W : lng
    const east = side === 0 ? lng : lng + HALF_W
    return {
      id: `col-${zi * 2 + side + 1}`,
      name,
      initials: name.split(' ').map((p) => p[0]).join(''),
      contractorId: contractor.id,
      zoneId: zone.id,
      onDuty: rand() > 0.15,
      area: [
        [lat + HALF_H, west + 0.0002],
        [lat + HALF_H, east - 0.0002],
        [lat - HALF_H, east - 0.0002],
        [lat - HALF_H, west + 0.0002],
      ],
    }
  })
})

/* Per-zone completion so the story is believable: Area 7 is struggling */
const zoneMissRate: Record<string, number> = {
  a1: 0.04, a2: 0.06, a3: 0.05, a7: 0.14, a8: 0.08, a10: 0.07, a11: 0.11, g2: 0.05,
}

const streets = ['Ahmadu Bello Way', 'Tafawa Balewa Way', 'Moshood Abiola Rd', 'Ladoke Akintola Blvd', 'Faskari Cres', 'Lagos St', 'Kano St', 'Gimbiya St', 'Sokode Cres', 'Benue Cres']

let binSeq = 140
export const bins: Bin[] = collectors.flatMap((col) => {
  const count = 9 + Math.floor(rand() * 6)
  const [a, , c] = col.area
  const miss = zoneMissRate[col.zoneId] ?? 0.08
  return Array.from({ length: count }, (): Bin => {
    const r = rand()
    const status: BinStatus =
      r < miss ? 'missed' : r < miss + 0.05 ? 'unverified' : r < miss + 0.27 ? 'pending' : 'collected'
    return {
      id: `BN-${String(++binSeq).padStart(5, '0')}`,
      property: `Plot ${10 + Math.floor(rand() * 290)}, ${pick(streets)}`,
      zoneId: col.zoneId,
      collectorId: col.id,
      wasteType: pick(['General', 'General', 'Recyclable', 'Organic'] as const),
      status,
      position: [
        c[0] + (a[0] - c[0]) * (0.12 + rand() * 0.76),
        a[1] + (c[1] - a[1]) * (0.12 + rand() * 0.76),
      ],
    }
  })
})

/* ---------------- Derived numbers for the Overview ---------------- */

export const zoneStats = zones.map((z) => {
  const zb = bins.filter((b) => b.zoneId === z.id)
  const done = zb.filter((b) => b.status === 'collected').length
  const missed = zb.filter((b) => b.status === 'missed').length
  // Completion = collected out of bins that were due (pending ones are still in the day)
  const due = zb.filter((b) => b.status !== 'pending').length
  return { ...z, total: zb.length, done, missed, completion: due ? (done / due) * 100 : 0 }
})

export const totals = (() => {
  const collected = bins.filter((b) => b.status === 'collected').length
  const missed = bins.filter((b) => b.status === 'missed').length
  const unverified = bins.filter((b) => b.status === 'unverified').length
  const pending = bins.filter((b) => b.status === 'pending').length
  return {
    bins: bins.length,
    collected,
    missed,
    unverified,
    pending,
    coverage: (collected / (bins.length - pending)) * 100,
    collectorsOnDuty: collectors.filter((c) => c.onDuty).length,
    collectors: collectors.length,
  }
})()

/* Last 6 full days + today so far (for the KPI sparkbars) */
export const collectionsWeek = [152, 161, 158, 166, 163, 149, totals.collected]
/* Collections logged by this time yesterday, for a fair same-time comparison */
export const sameTimeYesterday = 117

export const scorecards = contractors.map((c, i) => {
  const zs = zoneStats.filter((z) => c.zoneIds.includes(z.id))
  const done = zs.reduce((s, z) => s + z.done, 0)
  const due = zs.reduce((s, z) => s + z.done + z.missed, 0)
  const completion = due ? (done / due) * 100 : 0
  const trends = [
    [91, 92, 90, 93, 94, 93, 95],
    [88, 90, 89, 91, 90, 92, 92],
    [86, 83, 84, 80, 79, 81, 77],
    [89, 88, 90, 87, 89, 88, 90],
  ]
  return {
    ...c,
    zones: zs.map((z) => z.name).join(' · '),
    completion,
    missed: zs.reduce((s, z) => s + z.missed, 0) * 4 + 3,
    collectors: collectors.filter((col) => col.contractorId === c.id).length,
    trend: trends[i],
  }
})

/* ---------------- Live activity feed ---------------- */

export type ActivityKind = 'scan' | 'report' | 'incident' | 'qr' | 'missed' | 'sync'

export interface Activity {
  id: string
  kind: ActivityKind
  title: string
  detail: string
  minutesAgo: number
}

export const initialActivity: Activity[] = [
  { id: 'a-1', kind: 'scan', title: 'Bin collected', detail: 'Musa Ibrahim · Plot 14, Kano St · Area 1', minutesAgo: 1 },
  { id: 'a-2', kind: 'report', title: 'Full-bin report', detail: 'Resident · Plot 88, Lagos St · Area 2', minutesAgo: 3 },
  { id: 'a-3', kind: 'incident', title: 'Illegal dumping flagged', detail: 'Aisha Bello · photo attached · Area 7', minutesAgo: 6 },
  { id: 'a-4', kind: 'sync', title: '14 offline records synced', detail: 'Emeka Nwosu · back online · Area 8', minutesAgo: 9 },
  { id: 'a-5', kind: 'qr', title: 'QR code activated', detail: 'Fatima Yusuf · BN-00187 · GPS locked', minutesAgo: 12 },
  { id: 'a-6', kind: 'missed', title: 'Missed pickup flagged', detail: 'Plot 203, Faskari Cres · Area 7', minutesAgo: 15 },
  { id: 'a-7', kind: 'scan', title: 'Bin collected', detail: 'Ngozi Eze · Plot 61, Gimbiya St · Area 11', minutesAgo: 18 },
]

export const incomingActivity: Omit<Activity, 'id' | 'minutesAgo'>[] = [
  { kind: 'scan', title: 'Bin collected', detail: 'Tunde Adeyemi · Plot 132, Benue Cres · Area 10' },
  { kind: 'report', title: 'Full-bin report', detail: 'Resident · Plot 45, Sokode Cres · Garki II' },
  { kind: 'scan', title: 'Bin collected', detail: 'Halima Abubakar · Plot 9, Tafawa Balewa Way · Area 3' },
  { kind: 'incident', title: 'Overflow reported', detail: 'Segun Ogunleye · photo attached · Area 8' },
  { kind: 'sync', title: '6 offline records synced', detail: 'Ibrahim Sani · back online · Area 11' },
  { kind: 'scan', title: 'Bin collected', detail: 'Zainab Lawal · Plot 77, Lagos St · Area 2' },
  { kind: 'qr', title: 'QR code activated', detail: 'Uche Obi · BN-00203 · GPS locked' },
]

/* ---------------- Needs your attention ---------------- */

export const attention = [
  { id: 'corrections', label: 'Correction requests', count: 4, hint: 'Collectors asked to fix synced records' },
  { id: 'schedules', label: 'Schedule changes', count: 2, hint: 'Residents requested a new pickup schedule' },
  { id: 'merges', label: 'Registration merges', count: 5, hint: 'Possible duplicate properties from the field' },
  { id: 'outside', label: 'Bins outside any route', count: 6, hint: 'Not covered by a collector’s area' },
]
