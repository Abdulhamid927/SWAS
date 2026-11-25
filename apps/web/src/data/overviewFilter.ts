/* ------------------------------------------------------------------
   Overview filters: period (Today / Yesterday / 7 days / 30 days)
   and zone (All zones or one Garki zone).

   Prototype: only "today" exists in the sample data, so other periods
   are derived from it with fixed, believable adjustments. When the
   backend exists these numbers come from real collection records.
------------------------------------------------------------------- */
import { createContext, useContext } from 'react'
import { bins, collectionsWeek, sameTimeYesterday, zones, zoneStats } from './sample'
import { reportCounts } from './reportStore'

export type Period = 'today' | 'yesterday' | 'week' | 'month'

export const periods: { value: Period; label: string; short: string }[] = [
  { value: 'today', label: 'Today', short: 'today' },
  { value: 'yesterday', label: 'Yesterday', short: 'yesterday' },
  { value: 'week', label: 'Last 7 days', short: 'last 7 days' },
  { value: 'month', label: 'Last 30 days', short: 'last 30 days' },
]
export const periodLabel = (p: Period) => periods.find((x) => x.value === p)!.label
export const periodShort = (p: Period) => periods.find((x) => x.value === p)!.short

export interface OverviewFilterValue {
  period: Period
  zoneId: string // 'all' or a zone id
  setPeriod: (p: Period) => void
  setZone: (z: string) => void
}
export const OverviewFilter = createContext<OverviewFilterValue>({ period: 'today', zoneId: 'all', setPeriod: () => {}, setZone: () => {} })
export const useOverviewFilter = () => useContext(OverviewFilter)

export const zoneLabel = (zoneId: string) => (zoneId === 'all' ? 'All areas' : zones.find((z) => z.id === zoneId)?.name ?? zoneId)

/* Completed days score a bit better than a day still in progress */
const shift: Record<Period, number> = { today: 0, yesterday: 1.8, week: 2.4, month: 3.6 }
export const completionFor = (todayPct: number, p: Period) => Math.min(99.5, todayPct + shift[p] * (todayPct < 85 ? 1.6 : 0.4))

/* Open reports are a current state (not per period); split per zone */
export function overviewStats(period: Period, zoneId: string) {
  const zb = zoneId === 'all' ? bins : bins.filter((b) => b.zoneId === zoneId)
  const share = zb.length / bins.length
  const count = (s: string) => zb.filter((b) => b.status === s).length
  const today = { collected: count('collected'), missed: count('missed'), unverified: count('unverified'), pending: count('pending') }
  const todayCoverage = (today.collected / Math.max(1, zb.length - today.pending)) * 100

  // Last 7 days of collections (today partial), scaled to the zone
  const bars = collectionsWeek.map((v, i) => (i === collectionsWeek.length - 1 ? today.collected : Math.round(v * share)))
  const weekSum = bars.reduce((a, b) => a + b, 0)

  // Open reports are always "right now", from the Reports store
  const reports = reportCounts(zoneId)

  // Worst zone and this zone's place, for the Missed card chip
  const ranked = [...zoneStats].sort((a, b) => a.completion - b.completion)
  const worst = ranked[0]

  if (period === 'today') {
    const yesterdaySameTime = Math.max(1, Math.round(sameTimeYesterday * share))
    return {
      ...today,
      coverage: todayCoverage,
      title: 'Collections today',
      sub: `Day in progress · ${today.pending} still due`,
      change: ((today.collected - yesterdaySameTime) / yesterdaySameTime) * 100,
      changeLabel: 'vs yesterday',
      bars,
      highlight: [6],
      reports,
      worst,
    }
  }

  const coverage = completionFor(todayCoverage, period)
  const collected = period === 'yesterday' ? bars[5] : period === 'week' ? weekSum : Math.round((weekSum / 7) * 30)
  const missed = Math.round((collected * (100 - coverage)) / coverage)
  const unverifiedRate = today.collected ? today.unverified / today.collected : 0.04
  const days = period === 'yesterday' ? 1 : period === 'week' ? 7 : 30
  return {
    collected,
    missed,
    unverified: Math.round(collected * unverifiedRate),
    pending: 0,
    coverage,
    title: period === 'yesterday' ? 'Collections yesterday' : `Collections · ${periodShort(period)}`,
    sub: days === 1 ? 'Full day' : `About ${Math.round(collected / days)} a day`,
    change: period === 'yesterday' ? ((collectionsWeek[5] - collectionsWeek[4]) / collectionsWeek[4]) * 100 : period === 'week' ? 3.2 : 5.1,
    changeLabel: period === 'yesterday' ? 'vs day before' : period === 'week' ? 'vs previous 7 days' : 'vs previous 30 days',
    bars,
    highlight: period === 'yesterday' ? [5] : [0, 1, 2, 3, 4, 5, 6],
    reports,
    worst,
  }
}
