/* The words residents read. Pure functions; times are Lagos time (UTC+1, no clock changes). */
import type { PickupDay, ReportStatus } from './types.ts'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "9:45" for a moment in time, in Lagos */
export function timeLagos(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 3600_000)
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

/** "Friday 27 November" for a YYYY-MM-DD date */
export function longDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

/** "Fri 27 Nov" for a YYYY-MM-DD date */
export function dayWords(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  return `${DAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`
}

const dayAfter = (date: string) => new Date(new Date(`${date}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)

/** Today's date in Lagos, YYYY-MM-DD */
export const todayLagos = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10)

export function pickupLine(d: PickupDay): string {
  if (d.status === 'collected') return d.at ? `Collected at ${timeLagos(d.at)}` : 'Collected'
  if (d.status === 'missed') return 'Missed'
  if (d.status === 'not_collected') return d.reason ? `Couldn’t collect: ${d.reason}` : 'Couldn’t collect'
  return 'Not due yet'
}

export function nextPickupLine(n: { date: string; collectedAt: string | null } | null, today: string): string {
  if (!n) return 'Not scheduled yet. The office will set your pickup days'
  if (n.date === today) return n.collectedAt ? `Collected today at ${timeLagos(n.collectedAt)}` : 'Today'
  if (n.date === dayAfter(today)) return 'Tomorrow'
  return longDay(n.date)
}

/** "3 of 4 pickups done" (the count in bold), or a plain line when nothing has been due yet this month */
export function monthLine(m: { done: number; due: number }): { strong: string; rest: string } {
  if (m.due === 0) return { strong: '', rest: 'No pickups due yet this month' }
  return { strong: `${m.done} of ${m.due}`, rest: ' pickups done' }
}

/** The first 6 digits in whatever was typed or pasted (the code box has no maxLength, so a pasted email line keeps its digits) */
export function codeFrom(text: string): string {
  return text.replace(/\D/g, '').slice(0, 6)
}

export function statusWords(s: ReportStatus | string): 'Open' | 'We’re on it' | 'Resolved' {
  if (s === 'in_progress') return 'We’re on it'
  if (s === 'resolved') return 'Resolved'
  return 'Open'
}

/** The report types a resident can pick, in the order they are shown ('Disputed pickup' only comes from Pickups) */
export const REPORT_KINDS: { kind: string; words: string }[] = [
  { kind: 'Missed pickup', words: 'Missed pickup' },
  { kind: 'Full bin', words: 'Full bin (before pickup day)' },
  { kind: 'Problem with the collector', words: 'Problem with the collector' },
  { kind: 'Bin damaged or stolen', words: 'Bin damaged or stolen' },
  { kind: 'Label torn or missing', words: 'Label torn or missing' },
  { kind: 'Neighbour hiding bins or blocking collectors', words: 'Neighbour hiding bins or blocking collectors' },
  { kind: 'Illegal dumping', words: 'Illegal dumping' },
  { kind: 'Safety or something else', words: 'Safety or something else in my area' },
]

/** These two need a few words from the resident (the server checks the same) */
export const NOTE_REQUIRED = ['Problem with the collector', 'Safety or something else']

/** The result alone, for the computer table where the time has its own column: "Collected", "Missed", "Couldn’t collect: Gate locked" */
export function resultWords(d: PickupDay): string {
  if (d.status === 'collected') return 'Collected'
  return pickupLine(d)
}

/** Which bins a pickup day covers, in words. A day is for the whole home, so one bin is named and several are counted. */
export function binsWords(bins: { wasteType: string; size: string }[]): string {
  if (bins.length === 0) return ''
  if (bins.length === 1) return `${bins[0].wasteType}, ${bins[0].size}`
  return `All ${bins.length} bins`
}
