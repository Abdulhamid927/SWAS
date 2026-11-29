/* Resident rules in one place. Pure functions only: no database, no clock, no I/O. */
import { weekday } from './lib'

/** What residents and bin scanners may pick. 'Disputed pickup' only comes from Pickups. */
export const RESIDENT_KINDS = [
  'Missed pickup',
  'Full bin',
  'Problem with the collector',
  'Bin damaged or stolen',
  'Label torn or missing',
  'Neighbour hiding bins or blocking collectors',
  'Illegal dumping',
  'Safety or something else',
] as const

/** Resident-facing words for each kind. Kinds not listed here are shown as they are. */
export const KIND_WORDS: Record<string, string> = {
  'Missed pickup': 'Missed pickup',
  'Full bin': 'Full bin (before pickup day)',
  'Problem with the collector': 'Problem with the collector',
  'Bin damaged or stolen': 'Bin damaged or stolen',
  'Label torn or missing': 'Label torn or missing',
  'Neighbour hiding bins or blocking collectors': 'Neighbour hiding bins or blocking collectors',
  'Illegal dumping': 'Illegal dumping',
  'Safety or something else': 'Safety or something else in my area',
}

/** Kinds a resident can never raise as a job for a collector */
export const NEVER_A_JOB = ['Disputed pickup', 'Problem with the collector']

/** How an upheld dispute's note starts on the scan. The collector app sees 'Corrected by the office' instead. */
export const DISPUTE_UPHELD = 'Resident dispute upheld: '

/** Days back a resident can dispute or report a missed pickup (today counts as day 0) */
export const DISPUTE_DAYS = 7
/** How long a resident sign-in lasts */
export const RESIDENT_SESSION_DAYS = 90
/** Most new self sign-ups still waiting to confirm their email, across all addresses, in an hour (protects the email quota) */
export const SIGNUPS_PER_HOUR = 30
/** Most reports one resident household can file in a day */
export const RESIDENT_REPORTS_PER_DAY = 20

/** Add a number of days to a YYYY-MM-DD string, returning a YYYY-MM-DD string */
function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** First date from today (inclusive) whose weekday is one of `days`, or null when there are none */
export function nextPickup(days: number[], today: string): string | null {
  if (days.length === 0) return null
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i)
    if (days.includes(weekday(date))) return date
  }
  return null
}

/** A dispute or missed-pickup report may cover today or up to 7 days back, and no further */
export function canDispute(date: string, today: string): boolean {
  return addDays(today, -DISPUTE_DAYS) <= date && date <= today
}

/** Residents see a collector as first name and code only, for example 'Amina (COL-004)' */
export function collectorShown(c: { name: string; code: string } | null): string {
  if (!c) return 'Not assigned yet'
  const first = c.name.trim().split(/\s+/)[0]
  return `${first} (${c.code})`
}

/** Label state in the words a resident sees */
export function labelWords(
  q: { state: string; printed_at: string | null; delivered_at: string | null; placed_on: 'bin' | 'property' | null } | null,
): 'Waiting to print' | 'On the way' | 'On the bin' | 'On the gate or wall' | 'No label yet' {
  // A retired label is gone for good, printed or not
  if (!q || q.state === 'retired') return 'No label yet'
  if (!q.printed_at) return 'Waiting to print'
  if (!q.delivered_at) return 'On the way'
  // A delivered label with no place recorded counts as on the bin
  return q.placed_on === 'property' ? 'On the gate or wall' : 'On the bin'
}

/** First day of the month that `today` (YYYY-MM-DD) is in */
export function monthStart(today: string): string {
  return `${today.slice(0, 8)}01`
}

/** Earliest day the home screen needs: the last 30 days and the whole of this month, but never before registration */
export function homeFrom(today: string, registered: string): string {
  const back30 = addDays(today, -29)
  const from = back30 < monthStart(today) ? back30 : monthStart(today)
  return from < registered ? registered : from
}
