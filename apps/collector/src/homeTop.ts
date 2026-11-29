/* The calm top of Home: one big number (stops left), one progress line, and a sync note only when it matters. */

export function leftLine(total: number, pending: number): { big: string | null; label: string } {
  if (total <= 0) return { big: null, label: 'No stops today' }
  if (pending <= 0) return { big: null, label: 'All done for today' }
  return { big: String(pending), label: pending === 1 ? 'stop left' : 'stops left' }
}

/** Done as a percentage of the round, one decimal */
export function progressPct(done: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((done / total) * 1000) / 10
}

type P = [number, number]
/** Metres from where I am, through the stops in visiting order. Null without a position or stops. */
export function routeLength(from: P | null, stops: P[], dist: (a: P, b: P) => number): number | null {
  if (!from || !stops.length) return null
  let m = 0
  let at = from
  for (const s of stops) {
    m += dist(at, s)
    at = s
  }
  return m
}

/** Nothing when all is sent; a short line when offline or pickups are waiting */
export function syncNote(online: boolean, waiting: number): string | null {
  const n = `${waiting} ${waiting === 1 ? 'pickup' : 'pickups'}`
  if (!online) return waiting ? `Offline · ${n} saved on this phone` : 'Offline · pickups are saved on this phone'
  if (waiting) return `${n} waiting to send`
  return null
}
