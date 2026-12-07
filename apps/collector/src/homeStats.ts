/* Numbers for the new Home (Option A, approved 7 Dec 2026): the week strip, the streak, the finish-time guess and the distance walked.
   Plain functions so they can be tested without a phone. Dates are Abuja dates as 'YYYY-MM-DD'. */

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Monday to Sunday of the week that holds `today` */
export function weekOf(today: string): string[] {
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7 // Monday = 0
  const monday = addDays(today, -dow)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** How many pickups on each day */
export function countByDay<T>(rows: T[], dayOf: (r: T) => string): Map<string, number> {
  const m = new Map<string, number>()
  for (const r of rows) {
    const d = dayOf(r)
    m.set(d, (m.get(d) ?? 0) + 1)
  }
  return m
}

/** Working days in a row with at least one pickup, counting back from today.
    Sundays without pickups don't break it (no rounds on Sundays). Today without pickups yet doesn't break it either. */
export function streak(counts: Map<string, number>, today: string, maxDays = 30): number {
  let n = 0
  for (let i = 0; i < maxDays; i++) {
    const d = addDays(today, -i)
    const c = counts.get(d) ?? 0
    if (c > 0) n++
    else if (i === 0 || new Date(`${d}T00:00:00Z`).getUTCDay() === 0) continue
    else break
  }
  return n
}

/** A guess at when the round ends: the average time between pickups so far, times the stops left.
    Needs at least two pickups today; null otherwise or when nothing is left. */
export function finishGuess(doneTimes: string[], pending: number, now: number): number | null {
  if (pending <= 0 || doneTimes.length < 2) return null
  const t = doneTimes.map((x) => Date.parse(x)).sort((a, b) => a - b)
  const each = (t[t.length - 1] - t[0]) / (t.length - 1)
  if (!(each > 0)) return null
  return Math.max(now, t[t.length - 1]) + each * pending
}

/** Length of today's path in metres */
export function pathLength(pts: [number, number][], dist: (a: [number, number], b: [number, number]) => number): number {
  let m = 0
  for (let i = 1; i < pts.length; i++) m += dist(pts[i - 1], pts[i])
  return m
}
