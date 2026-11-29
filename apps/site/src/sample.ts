// Sample figures for the five home-page counters, shown until SWAS has real numbers to show.
// When the real numbers are ready (each passes its level), set USE_SAMPLE to false: from then on
// a counter without a real number shows its plain sentence instead.
import type { Stats } from './main'

export const USE_SAMPLE = true

export const SAMPLE: { [K in keyof Stats]: number } = {
  households: 1_240,
  pickups: 18_560,
  answered: 312,
  verifiedPct: 96,
  replyHours: 4.6,
}

/** Fills each missing counter with its sample figure; `sample` says whether any sample was used */
export function withSample(s: Stats, use = USE_SAMPLE): { stats: Stats; sample: boolean } {
  if (!use) return { stats: s, sample: false }
  const stats = { ...s }
  let sample = false
  for (const k of Object.keys(SAMPLE) as (keyof Stats)[]) {
    if (typeof stats[k] !== 'number') {
      stats[k] = SAMPLE[k]
      sample = true
    }
  }
  return { stats, sample }
}
