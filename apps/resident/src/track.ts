/* "Track your collector": the words and the 4-step bar a household sees on collection day. Pure functions. */
import type { Track } from './types.ts'

// Same as timeLagos in words.ts (kept here so this file imports nothing it has to run, for Node's test runner)
const timeLagos = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 3600_000)
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

/** "350 m" or "1.2 km" */
export function distanceWords(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`
  return `${(m / 1000).toFixed(1)} km`
}

/** "about 6 min · 2 stops before you" */
export function etaWords(t: Pick<Track, 'etaMin' | 'stopsBefore'>): string {
  const parts: string[] = []
  if (t.etaMin != null) parts.push(t.etaMin <= 1 ? 'about a minute' : `about ${t.etaMin} min`)
  if (t.stopsBefore != null) parts.push(t.stopsBefore === 0 ? 'you’re next' : t.stopsBefore === 1 ? '1 stop before you' : `${t.stopsBefore} stops before you`)
  return parts.join(' · ')
}

/** The clock time the collector should reach the house, "9:20" */
export function expectedAt(now: number, etaMin: number | null): string | null {
  return etaMin == null ? null : timeLagos(new Date(now + etaMin * 60_000).toISOString())
}

/** The big line and the small line under it */
export function headline(t: Track): { title: string; sub: string } {
  const who = t.firstName ?? 'Your collector'
  switch (t.state) {
    case 'not_started':
      return { title: 'Collection day.', sub: `${who} hasn’t started the round yet.` }
    case 'on_the_way':
      return { title: 'Collection day.', sub: `${who} is on the way.` }
    case 'nearly':
      return { title: `${who} is nearly here.`, sub: 'Please put your bin at the gate now.' }
    case 'collected':
      return { title: 'Collected.', sub: t.scannedAt ? `${timeLagos(t.scannedAt)} today.` : 'Today.' }
    case 'not_collected':
      return { title: 'Not collected today.', sub: t.reason ? `${who} said: ${t.reason}` : `${who} couldn’t collect your bin.` }
    default:
      return { title: 'No collection today.', sub: '' }
  }
}

/** The 4 parts of the bar (Started, Your street, Nearly there, Collected): 1 is full, 0 empty, between is the part in progress */
export function steps(t: Pick<Track, 'state' | 'distanceM'>): number[] {
  switch (t.state) {
    case 'on_the_way': {
      // Fills the second part as the collector gets closer, from 2 km out down to 200 m
      const d = t.distanceM ?? 2000
      return [1, Math.min(0.9, Math.max(0.1, (2000 - d) / 1800)), 0, 0]
    }
    case 'nearly':
      return [1, 1, 0.6, 0]
    case 'collected':
      return [1, 1, 1, 1]
    default:
      return [0, 0, 0, 0]
  }
}

/** Is this a state the household should hear about, and what to say. Only a change of state counts, never the first look. */
export function alertFor(before: Track['state'] | null, now: Track, notify: boolean): { title: string; body: string } | null {
  if (!notify || before == null || before === now.state) return null
  const who = now.firstName ?? 'Your collector'
  if (now.state === 'nearly' && (before === 'on_the_way' || before === 'not_started')) return { title: `${who} is nearly at your house`, body: 'Please put your bin at the gate now.' }
  if (now.state === 'collected') return { title: 'Your bin has been collected', body: now.scannedAt ? `${timeLagos(now.scannedAt)} by ${now.collectorName}` : `By ${now.collectorName}` }
  return null
}

/** How long to wait before asking again: often while the collector is coming, rarely otherwise */
export const refreshMs = (t: Track | null) => (t && (t.state === 'on_the_way' || t.state === 'nearly' || t.state === 'not_started') ? Math.max(10, t.refreshSec) * 1000 : 120_000)
