import { ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { BigNumber, Card, OpenButton, StatusChip, cx } from './ui'
import { zoneStats } from '../data/sample'
import { overviewStats, periodShort, useOverviewFilter, zoneLabel } from '../data/overviewFilter'
import { useReports } from '../data/reportStore'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today']
type Stats = ReturnType<typeof overviewStats>

/* Featured KPI on brand green, like Reference 1's card */
function CollectionsCard({ s, zoneQs }: { s: Stats; zoneQs: string }) {
  const max = Math.max(...s.bars, 1)
  return (
    <section className="relative overflow-hidden rounded-card bg-brand bg-[radial-gradient(120%_100%_at_100%_0%,#155f30_0%,#063b19_58%)] p-5 text-white shadow-card">
      {/* soft decorative glow */}
      <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-white/[0.06]" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium text-white/80">{s.title}</p>
          <p className="mt-0.5 text-[12px] text-white/60">{s.sub}</p>
        </div>
        <OpenButton label="Open collected bins" onDark to={`/bins?status=collected${zoneQs}`} />
      </div>
      <div className="relative mt-5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <BigNumber value={s.collected} className="text-[44px] leading-none" />
          <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap">
            {s.change >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(s.change).toFixed(1)}% {s.changeLabel}
          </div>
        </div>
        {/* Sparkbars: last 7 days; the selected period in orange */}
        <div className="flex h-16 shrink-0 items-end gap-1" role="img" aria-label={`Collections last 7 days: ${s.bars.join(', ')}`}>
          {s.bars.map((v, i) => (
            <div key={i} className="group relative flex flex-col items-center">
              <div className={cx('w-2 rounded-full', s.highlight.includes(i) ? 'bg-accent' : 'bg-white/25')} style={{ height: `${(v / max) * 56 + 8}px` }} />
              <span className="pointer-events-none absolute -top-7 hidden rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-ink group-hover:block">
                {days[i]} · {v}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function CoverageCard({ s, label }: { s: Stats; label: string }) {
  const pct = s.coverage
  const r = 30
  const c = 2 * Math.PI * r
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[14px] font-medium text-ink">Coverage</p>
          <p className="mt-0.5 text-[12px] text-ink-2">Due bins collected {label}</p>
        </div>
        <OpenButton label="Open collectors" to="/collectors" />
      </div>
      <div className="mt-5 flex items-end justify-between">
        <div>
          <BigNumber value={pct} decimals={1} suffix="%" className="text-[44px] leading-none" />
          <p className="mt-3 text-[12px] text-ink-2">
            Target <span className="font-semibold text-ink">90%</span>
          </p>
        </div>
        <svg viewBox="0 0 76 76" className="size-[72px] -rotate-90" role="img" aria-label={`Coverage ${pct.toFixed(1)} percent`}>
          <circle cx="38" cy="38" r={r} fill="none" stroke="var(--color-brand-50)" strokeWidth="9" />
          <circle
            cx="38"
            cy="38"
            r={r}
            fill="none"
            stroke={pct < 85 ? 'var(--color-bad)' : 'var(--color-brand)'}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${(pct / 100) * c} ${c}`}
            className="transition-[stroke-dasharray] duration-500"
          />
        </svg>
      </div>
    </Card>
  )
}

function MissedCard({ s, zoneId, zoneQs }: { s: Stats; zoneId: string; zoneQs: string }) {
  // Chip: the worst zone overall, or where this zone ranks
  const rank = [...zoneStats].sort((a, b) => a.completion - b.completion).findIndex((z) => z.id === zoneId) + 1
  const chip =
    zoneId === 'all' ? <StatusChip tone="bad">{s.worst.name} worst</StatusChip>
    : rank === 1 ? <StatusChip tone="bad">Worst zone</StatusChip>
    : rank <= 3 ? <StatusChip tone="warn">{rank === 2 ? '2nd' : '3rd'} worst</StatusChip>
    : <StatusChip tone="good">On track</StatusChip>
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[14px] font-medium text-ink">Missed pickups</p>
          <p className="mt-0.5 text-[12px] text-ink-2">Auto-flagged against schedules</p>
        </div>
        <OpenButton label="Open missed pickups" to={`/bins?status=missed${zoneQs}`} />
      </div>
      <div className="mt-5 flex items-end justify-between">
        <BigNumber value={s.missed} className="text-[44px] leading-none" />
        <div className="flex flex-col items-end gap-2">
          {chip}
          <span className="text-[12px] text-ink-2">{s.unverified} GPS unverified</span>
        </div>
      </div>
    </Card>
  )
}

function ReportsCard({ s, zoneQs }: { s: Stats; zoneQs: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[14px] font-medium text-ink">Open reports</p>
          <p className="mt-0.5 text-[12px] text-ink-2">From residents, open right now</p>
        </div>
        <OpenButton label="Open reports" to={`/reports?status=open${zoneQs}`} />
      </div>
      <div className="mt-5 flex items-end justify-between">
        <BigNumber value={s.reports.open} className="text-[44px] leading-none" />
        <div className="flex flex-col items-end gap-2">
          {s.reports.overdue > 0 ? <StatusChip tone="warn">{s.reports.overdue} overdue</StatusChip> : <StatusChip tone="good">None overdue</StatusChip>}
          <span className="text-[12px] text-ink-2">Avg. response 2h 40m</span>
        </div>
      </div>
    </Card>
  )
}

export function KpiCards() {
  const { period, zoneId } = useOverviewFilter()
  useReports() // re-render when reports are resolved or logged
  const s = overviewStats(period, zoneId)
  const zoneQs = zoneId === 'all' ? '' : `&zone=${zoneId}`
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={`Key figures · ${zoneLabel(zoneId)} · ${periodShort(period)}`}>
      <CollectionsCard s={s} zoneQs={zoneQs} />
      <CoverageCard s={s} label={periodShort(period)} />
      <MissedCard s={s} zoneId={zoneId} zoneQs={zoneQs} />
      <ReportsCard s={s} zoneQs={zoneQs} />
    </div>
  )
}
