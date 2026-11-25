/* ------------------------------------------------------------------
   Abuja (FCT) geography for the live map: LGA → zone → area.

   - LGAs are the FCT's six Area Councils.
   - Zones are districts inside an LGA (Garki, Wuse, Kubwa, ...).
   - Areas are the parts of a zone (Garki's Area 1, Area 2, ...). In the
     rest of the code these area records are still called `zones`
     (data/sample.ts), because the pilot started with Garki only.

   PROTOTYPE: boundaries are rough hand-drawn shapes and zone centres
   are approximate. Real boundaries come from AEPB / official GIS data.
   Only Garki has bins and collectors so far; other zones show as
   "not live yet" until they are onboarded.
------------------------------------------------------------------- */
import { zones as garkiAreas, collectors as seedCollectors, GARKI_CENTER } from './sample'
import { pointInPolygon, type LatLng } from '../lib/geo'

export interface Lga {
  id: string
  name: string
  short: string
  center: LatLng
  boundary: LatLng[]
}
export interface District {
  id: string
  name: string
  lgaId: string
  center: LatLng
  /** Rough size for drawing (metres) */
  radius: number
  /** Areas inside this zone (ids of `zones` in sample.ts) */
  areaIds: string[]
}

export const lgas: Lga[] = [
  { id: 'amac', name: 'Abuja Municipal (AMAC)', short: 'AMAC', center: [9.02, 7.45], boundary: [[9.13, 7.28], [9.13, 7.62], [8.86, 7.58], [8.86, 7.36], [8.98, 7.22], [9.1, 7.2]] },
  { id: 'bwari', name: 'Bwari', short: 'Bwari', center: [9.28, 7.38], boundary: [[9.45, 7.12], [9.45, 7.6], [9.13, 7.62], [9.13, 7.28], [9.1, 7.2], [9.2, 7.12]] },
  { id: 'gwagwalada', name: 'Gwagwalada', short: 'Gwagwalada', center: [9.03, 7.05], boundary: [[9.2, 7.12], [9.1, 7.2], [8.98, 7.22], [8.9, 7.15], [8.93, 7.02], [8.98, 6.88], [9.08, 6.88]] },
  { id: 'kuje', name: 'Kuje', short: 'Kuje', center: [8.75, 7.33], boundary: [[8.9, 7.15], [8.98, 7.22], [8.86, 7.36], [8.86, 7.58], [8.45, 7.45], [8.62, 7.15]] },
  { id: 'kwali', name: 'Kwali', short: 'Kwali', center: [8.8, 6.98], boundary: [[8.98, 6.88], [8.93, 7.02], [8.9, 7.15], [8.62, 7.15], [8.62, 6.85], [8.8, 6.78]] },
  { id: 'abaji', name: 'Abaji', short: 'Abaji', center: [8.47, 7.0], boundary: [[8.62, 6.85], [8.62, 7.15], [8.45, 7.3], [8.28, 7.05], [8.35, 6.75]] },
]

export const districts: District[] = [
  // AMAC
  { id: 'garki', name: 'Garki', lgaId: 'amac', center: GARKI_CENTER, radius: 1700, areaIds: garkiAreas.map((z) => z.id) },
  { id: 'wuse', name: 'Wuse', lgaId: 'amac', center: [9.07, 7.47], radius: 1400, areaIds: [] },
  { id: 'maitama', name: 'Maitama', lgaId: 'amac', center: [9.088, 7.494], radius: 1300, areaIds: [] },
  { id: 'asokoro', name: 'Asokoro', lgaId: 'amac', center: [9.043, 7.525], radius: 1300, areaIds: [] },
  { id: 'cbd', name: 'Central Area', lgaId: 'amac', center: [9.056, 7.489], radius: 900, areaIds: [] },
  { id: 'jabi', name: 'Jabi & Utako', lgaId: 'amac', center: [9.072, 7.435], radius: 1300, areaIds: [] },
  { id: 'gwarinpa', name: 'Gwarinpa', lgaId: 'amac', center: [9.105, 7.41], radius: 1600, areaIds: [] },
  { id: 'lugbe', name: 'Lugbe', lgaId: 'amac', center: [8.98, 7.37], radius: 1800, areaIds: [] },
  { id: 'nyanya', name: 'Karu & Nyanya', lgaId: 'amac', center: [9.01, 7.57], radius: 1800, areaIds: [] },
  // Bwari
  { id: 'kubwa', name: 'Kubwa', lgaId: 'bwari', center: [9.155, 7.33], radius: 2000, areaIds: [] },
  { id: 'dutse', name: 'Dutse', lgaId: 'bwari', center: [9.14, 7.43], radius: 1500, areaIds: [] },
  { id: 'bwari-town', name: 'Bwari Town', lgaId: 'bwari', center: [9.28, 7.38], radius: 1800, areaIds: [] },
  // Gwagwalada
  { id: 'gwagwalada-town', name: 'Gwagwalada Town', lgaId: 'gwagwalada', center: [8.943, 7.083], radius: 2000, areaIds: [] },
  { id: 'dobi', name: 'Dobi', lgaId: 'gwagwalada', center: [9.0, 7.0], radius: 1500, areaIds: [] },
  // Kuje
  { id: 'kuje-town', name: 'Kuje Town', lgaId: 'kuje', center: [8.88, 7.227], radius: 1800, areaIds: [] },
  { id: 'gaube', name: 'Gaube', lgaId: 'kuje', center: [8.8, 7.33], radius: 1400, areaIds: [] },
  // Kwali
  { id: 'kwali-town', name: 'Kwali Town', lgaId: 'kwali', center: [8.883, 7.017], radius: 1800, areaIds: [] },
  { id: 'yangoji', name: 'Yangoji', lgaId: 'kwali', center: [8.76, 7.06], radius: 1400, areaIds: [] },
  // Abaji
  { id: 'abaji-town', name: 'Abaji Town', lgaId: 'abaji', center: [8.47, 6.945], radius: 1800, areaIds: [] },
]

export const getLga = (id: string) => lgas.find((l) => l.id === id) ?? null
export const getDistrict = (id: string) => districts.find((d) => d.id === id) ?? null
export const districtsIn = (lgaId: string) => districts.filter((d) => d.lgaId === lgaId)
/** A zone is live once it has areas with bins and collectors */
export const isLive = (d: District) => d.areaIds.length > 0
/** The zone and LGA an area belongs to */
export const districtOfArea = (areaId: string) => districts.find((d) => d.areaIds.includes(areaId)) ?? null
export const areaName = (areaId: string) => garkiAreas.find((z) => z.id === areaId)?.name ?? areaId

/* ------------------------------------------------------------------
   Zone boundaries and "place" helpers, shared by Create bin, the
   Collectors page and the route editor.

   A place id is either an area id (Garki's a1, a7, ...) or, for a zone
   that has no areas yet, the zone's own id (wuse, kubwa, ...). Bins and
   collectors store a place id in `zoneId`.
------------------------------------------------------------------- */

/* A rough circle as a polygon (prototype boundary for zones without GIS data) */
function circlePolygon([lat, lng]: LatLng, radiusM: number, sides = 24): LatLng[] {
  const dLat = radiusM / 111_320
  const dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180))
  return Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2
    return [lat + dLat * Math.sin(a), lng + dLng * Math.cos(a)] as LatLng
  })
}

/* Garki: a box around every existing route area, padded ~130 m, so all
   current routes sit inside their zone */
const garkiBoundary: LatLng[] = (() => {
  const pts = seedCollectors.flatMap((c) => c.area)
  const lats = pts.map((p) => p[0])
  const lngs = pts.map((p) => p[1])
  const pad = 0.0012
  const [n, s, e, w] = [Math.max(...lats) + pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.min(...lngs) - pad]
  return [[n, w], [n, e], [s, e], [s, w]]
})()

const boundaries = new Map<string, LatLng[]>()
/** The zone's boundary on the map (approximate in the prototype) */
export function zoneBoundary(d: District): LatLng[] {
  if (!boundaries.has(d.id)) boundaries.set(d.id, d.id === 'garki' ? garkiBoundary : circlePolygon(d.center, d.radius))
  return boundaries.get(d.id)!
}

/** True when every corner of a route lies inside the zone (boundaries are convex, so the whole shape does) */
export function routeInZone(route: LatLng[], d: District) {
  const b = zoneBoundary(d)
  return route.every((p) => pointInPolygon(p, b))
}

/** Areas a zone is split into ({id, name}); empty for zones without areas yet */
export function areasOf(d: District) {
  return d.areaIds.map((id) => ({ id, name: areaName(id), center: garkiAreas.find((z) => z.id === id)!.center as LatLng }))
}

/** The zone a place id belongs to (an area's zone, or the zone itself) */
export const zoneOfPlace = (placeId: string) => districtOfArea(placeId) ?? getDistrict(placeId)

/** "Area 7, Garki" / "Wuse" */
/** "Area 7 · Garki · AMAC": area (if any), zone and LGA */
export function placeTrail(placeId: string) {
  const d = zoneOfPlace(placeId)
  if (!d) return placeId
  return [d.id !== placeId && areaName(placeId), d.name, getLga(d.lgaId)?.short].filter(Boolean).join(' · ')
}
