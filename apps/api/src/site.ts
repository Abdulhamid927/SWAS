/* ------------------------------------------------------------------
   The public website (swaswaste.com): live counters and contact
   messages. Counters stay hidden (null) until each reaches its level,
   so small numbers never reach a browser.
------------------------------------------------------------------- */
import type { Queryable } from './db'

export interface RawStats {
  households: number
  pickups: number
  verifiedPickups: number
  answered: number
  residentReports: number
  replyHoursAvg: number | null
}
export interface Stats {
  households: number | null
  pickups: number | null
  answered: number | null
  verifiedPct: number | null
  replyHours: number | null
}

/** The levels each counter must reach before it shows (agreed with Innocent) */
export const LEVELS = { households: 500, pickups: 10_000, answered: 200, verifiedFrom: 1_000, verifiedMinPct: 90, replyFrom: 100, replyUnderHours: 24 }

export function gateStats(r: RawStats): Stats {
  const pct = r.pickups > 0 ? Math.round((100 * r.verifiedPickups) / r.pickups) : 0
  const hours = r.replyHoursAvg === null ? null : Math.round(r.replyHoursAvg * 10) / 10
  return {
    households: r.households >= LEVELS.households ? r.households : null,
    pickups: r.pickups >= LEVELS.pickups ? r.pickups : null,
    answered: r.answered >= LEVELS.answered ? r.answered : null,
    verifiedPct: r.pickups >= LEVELS.verifiedFrom && 100 * r.verifiedPickups >= LEVELS.verifiedMinPct * r.pickups ? pct : null,
    replyHours: r.residentReports >= LEVELS.replyFrom && hours !== null && r.replyHoursAvg! < LEVELS.replyUnderHours ? hours : null,
  }
}

export async function readStats(q: Queryable): Promise<RawStats> {
  const n = async (sql: string) => Number((await q.query<{ n: number | string | null }>(sql)).rows[0]?.n ?? 0)
  const households = await n('select count(*)::int as n from properties where removed_at is null')
  const pickups = await n(`select count(*)::int as n from scans where result in ('collected', 'unverified')`)
  const verifiedPickups = await n(`select count(*)::int as n from scans where result = 'collected'`)
  const residentReports = await n(`select count(*)::int as n from reports where reporter = 'resident'`)
  const first = `select r.id, r.reported_at, min(p.at) as first_at from reports r join report_replies p on p.report_id = r.id where r.reporter = 'resident' group by r.id, r.reported_at`
  const answered = await n(`select count(*)::int as n from (${first}) f`)
  const avg = (await q.query<{ h: number | string | null }>(`select avg(extract(epoch from (first_at - reported_at)) / 3600) as h from (${first}) f`)).rows[0]?.h
  return { households, pickups, verifiedPickups, answered, residentReports, replyHoursAvg: avg === null || avg === undefined ? null : Number(avg) }
}
