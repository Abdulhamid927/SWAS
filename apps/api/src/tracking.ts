/* "Track your collector" for households (approved 7 Dec 2026).
   What a household may see, decided with the owner:
   - only on its own collection day,
   - only while the collector's phone is sharing (a position from the last 10 minutes),
   - and nothing about the collector's position once its bin is collected (or marked couldn't collect).
   The collector shows by first name and code only, as everywhere in the residents' app. */
import { distanceM, type LatLng } from './lib'

/** A position older than this means the app is closed or the round hasn't started */
export const FRESH_MS = 10 * 60_000
/** "Nearly there" from this close */
export const NEARLY_M = 200
/** Walking pace and time per stop, for the "about 6 min" guess */
const WALK_M_PER_S = 1.2
const STOP_S = 120

export type TrackState = 'not_today' | 'not_started' | 'on_the_way' | 'nearly' | 'collected' | 'not_collected'

export interface TrackInput {
  now: number
  dueToday: boolean
  nextDate: string | null
  home: LatLng
  /** Today's pickup at this household, if any */
  scan: { result: 'collected' | 'unverified' | 'not_collected'; at: string; distanceM: number | null; reason: string | null } | null
  /** The collector's latest shared position */
  position: { lat: number; lng: number; at: string } | null
  /** Other households still waiting on the collector's round today */
  othersPending: LatLng[]
}

export interface Track {
  state: TrackState
  nextDate: string | null
  home: LatLng
  collector: { lat: number; lng: number; at: string } | null
  distanceM: number | null
  etaMin: number | null
  stopsBefore: number | null
  scannedAt: string | null
  scannedM: number | null
  reason: string | null
}

export function track(i: TrackInput): Track {
  const base: Track = { state: 'not_today', nextDate: i.nextDate, home: i.home, collector: null, distanceM: null, etaMin: null, stopsBefore: null, scannedAt: null, scannedM: null, reason: null }
  if (i.scan) {
    const done = i.scan.result !== 'not_collected'
    return { ...base, state: done ? 'collected' : 'not_collected', scannedAt: i.scan.at, scannedM: done && i.scan.distanceM != null ? Math.round(i.scan.distanceM) : null, reason: done ? null : i.scan.reason }
  }
  if (!i.dueToday) return base
  const fresh = i.position && i.now - Date.parse(i.position.at) <= FRESH_MS ? i.position : null
  if (!fresh) return { ...base, state: 'not_started' }
  const at: LatLng = [fresh.lat, fresh.lng]
  const d = distanceM(at, i.home)
  // Stops the collector will probably reach first: the waiting households closer to them than this one
  const before = i.othersPending.filter((p) => distanceM(at, p) < d).length
  const eta = Math.max(1, Math.round((d / WALK_M_PER_S + before * STOP_S) / 60))
  return { ...base, state: d <= NEARLY_M ? 'nearly' : 'on_the_way', collector: fresh, distanceM: Math.round(d), etaMin: eta, stopsBefore: before }
}
