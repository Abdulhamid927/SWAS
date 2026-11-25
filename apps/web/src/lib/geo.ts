/* Geometry helpers. In production PostGIS does this on the server
   (ST_Contains / ST_Intersects / ST_Area); the prototype does it in the browser. */

export type LatLng = [number, number]

/* Ray-casting point-in-polygon test */
export function pointInPolygon([lat, lng]: LatLng, poly: LatLng[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i]
    const [yj, xj] = poly[j]
    const crosses = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (crosses) inside = !inside
  }
  return inside
}

/* Do segments p1-p2 and p3-p4 cross? */
function segmentsCross(p1: LatLng, p2: LatLng, p3: LatLng, p4: LatLng) {
  const d = (a: LatLng, b: LatLng, c: LatLng) => (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])
  const d1 = d(p3, p4, p1)
  const d2 = d(p3, p4, p2)
  const d3 = d(p1, p2, p3)
  const d4 = d(p1, p2, p4)
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

const edges = (poly: LatLng[]) => poly.map((p, i) => [p, poly[(i + 1) % poly.length]] as const)

/* True when two polygons share any area (edges cross, or one sits inside the other) */
export function polygonsOverlap(a: LatLng[], b: LatLng[]) {
  if (a.length < 3 || b.length < 3) return false
  for (const [p1, p2] of edges(a)) for (const [p3, p4] of edges(b)) if (segmentsCross(p1, p2, p3, p4)) return true
  return a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a))
}

/* True when a polygon's own edges cross each other (a "bow-tie" shape) */
export function selfIntersects(poly: LatLng[]) {
  const e = edges(poly)
  for (let i = 0; i < e.length; i++)
    for (let j = i + 2; j < e.length; j++) {
      if (i === 0 && j === e.length - 1) continue // neighbours share a corner
      if (segmentsCross(e[i][0], e[i][1], e[j][0], e[j][1])) return true
    }
  return false
}

/* Approximate area in square metres (fine at city scale) */
export function areaSqm(poly: LatLng[]) {
  if (poly.length < 3) return 0
  const lat0 = (poly.reduce((s, p) => s + p[0], 0) / poly.length) * (Math.PI / 180)
  const mPerDegLat = 111_320
  const mPerDegLng = 111_320 * Math.cos(lat0)
  let sum = 0
  for (const [p, q] of edges(poly)) sum += p[1] * mPerDegLng * (q[0] * mPerDegLat) - q[1] * mPerDegLng * (p[0] * mPerDegLat)
  return Math.abs(sum / 2)
}

export function centroid(poly: LatLng[]): LatLng {
  return [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length]
}

/* Straight-line distance in metres */
export function distanceM(a: LatLng, b: LatLng) {
  const R = 6_371_000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
