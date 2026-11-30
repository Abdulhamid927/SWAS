/* Activity filter: Today, last 7 days, last 30 days.
   The phone only keeps about a week of sent pickups, so 7 and 30 days come from the server
   (/app/history). Pickups still waiting to send are only on the phone, so they're merged in.
   Offline (or before the server answers) it shows what the phone has for the period. */
import type { PickupRecord } from './store'

export type Period = 1 | 7 | 30

export const PERIODS: { days: Period; label: string; eyebrow: string }[] = [
  { days: 1, label: 'Today', eyebrow: 'Today' },
  { days: 7, label: '7 days', eyebrow: 'Last 7 days' },
  { days: 30, label: '30 days', eyebrow: 'Last 30 days' },
]

/** One of my pickups as /app/history sends it */
export interface HistoryScan {
  id: string
  bin_id: string
  property_id: string | null
  address: string | null
  result: 'collected' | 'unverified' | 'not_collected'
  reason: string | null
  scanned_at: string
  distance_m: number | null
}

/** The first Abuja date in the period: today for 1 day, today minus 6 for 7 days, minus 29 for 30 */
export function periodStart(today: string, days: number) {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - (days - 1))
  return d.toISOString().slice(0, 10)
}

export function pickupsInPeriod(a: {
  /** Pickups kept on this phone */
  records: PickupRecord[]
  /** The server's list for this period, or null if we don't have it (offline, still loading) */
  server: HistoryScan[] | null
  today: string
  days: Period
  /** The Abuja date of a time */
  dayOf: (iso: string) => string
  noLabelReason: string
}): PickupRecord[] {
  const from = periodStart(a.today, a.days)
  const inside = (iso: string) => {
    const d = a.dayOf(iso)
    return d >= from && d <= a.today
  }
  const byId = new Map((a.server ?? []).map((s) => [s.id, s]))
  // On the phone: keep them (waiting ones exist only here), with the server's verdict when it has one
  const local = a.records
    .filter((r) => inside(r.scannedAt))
    .map((r) => (byId.has(r.id) ? { ...r, serverResult: byId.get(r.id)!.result } : r))
  const onPhone = new Set(a.records.map((r) => r.id))
  const fromServer: PickupRecord[] = (a.server ?? [])
    .filter((s) => !onPhone.has(s.id) && inside(s.scanned_at))
    .map((s) => ({
      id: s.id,
      binId: s.bin_id,
      propertyId: s.property_id ?? '',
      address: s.address ?? 'A bin no longer on your list',
      scannedAt: s.scanned_at,
      distanceM: s.distance_m ?? undefined,
      notCollectedReason: s.result === 'not_collected' ? (s.reason ?? 'Couldn’t collect') : undefined,
      noLabel: s.reason === a.noLabelReason || undefined,
      state: 'sent' as const,
      serverResult: s.result,
    }))
  return [...local, ...fromServer].sort((x, y) => y.scannedAt.localeCompare(x.scannedAt))
}

/** Rows split by Abuja day, newest day first, each titled "Today", "Yesterday" or "Mon 24 Nov" */
export function groupByDay(rows: PickupRecord[], today: string, dayOf: (iso: string) => string) {
  const yesterday = periodStart(today, 2)
  const groups: { date: string; title: string; rows: PickupRecord[] }[] = []
  for (const r of rows) {
    const date = dayOf(r.scannedAt)
    let g = groups.find((x) => x.date === date)
    if (!g) {
      const title = date === today ? 'Today' : date === yesterday ? 'Yesterday' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
      g = { date, title, rows: [] }
      groups.push(g)
    }
    g.rows.push(r)
  }
  return groups.sort((x, y) => y.date.localeCompare(x.date))
}
