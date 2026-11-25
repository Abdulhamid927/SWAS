import { CalendarDays, ChevronDown, Plus, FilePenLine, CalendarClock, GitMerge, MapPinOff, ArrowUpRight, type LucideIcon } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Dropdown, MenuOption } from '../components/Dropdown'
import { cx } from '../components/ui'
import { OverviewFilter, periods, periodLabel, zoneLabel, type Period } from '../data/overviewFilter'
import { KpiCards } from '../components/KpiCards'
import { LiveMap } from '../components/LiveMap'
import { ActivityFeed } from '../components/ActivityFeed'
import { ZoneChart } from '../components/ZoneChart'
import { Scorecards } from '../components/Scorecards'
import { attention as seedAttention, zones, zoneStats } from '../data/sample'
import { useRequests } from '../data/userStore'
import { useCorrections, useMerges } from '../data/reviewStore'

/* Only items with a page link out; the rest wait for their screens */
const attentionLinks: Record<string, string> = {
  corrections: '/review',
  schedules: '/schedules',
  merges: '/review?tab=merges',
  outside: '/bins?quick=outside',
}

const attentionIcons: Record<string, LucideIcon> = {
  corrections: FilePenLine,
  schedules: CalendarClock,
  merges: GitMerge,
  outside: MapPinOff,
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function NeedsAttention() {
  // Live counts: schedules from the Users store, corrections and merges from the Review queue
  const live: Record<string, number> = {
    schedules: useRequests().filter((r) => r.status === 'pending').length,
    corrections: useCorrections().filter((c) => c.status === 'pending').length,
    merges: useMerges().filter((m) => m.status === 'pending').length,
  }
  const attention = seedAttention.map((a) => (a.id in live ? { ...a, count: live[a.id] } : a))
  return (
    <section aria-labelledby="attention-title">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="attention-title" className="text-[17px] font-semibold tracking-[-0.01em]">
          Needs your attention
        </h2>
        <span className="text-[13px] text-ink-2">{attention.reduce((s, a) => s + a.count, 0)} items waiting</span>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {attention.map((a) => {
          const Icon = attentionIcons[a.id]
          return (
            <Link
              key={a.id}
              to={attentionLinks[a.id]}
              className="group flex items-center gap-4 rounded-card bg-surface p-4 text-left shadow-card transition-all hover:-translate-y-0.5 hover:shadow-pop"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sunken text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                <Icon className="size-5" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="text-[24px] leading-none font-semibold tabular-nums">{a.count}</span>
                  <span className="text-[14px] leading-tight font-semibold">{a.label}</span>
                </span>
                <span className="mt-1 line-clamp-2 block text-[12px] leading-snug text-ink-2">{a.hint}</span>
              </span>
              <ArrowUpRight className="size-[18px] shrink-0 text-ink-3 transition-colors group-hover:text-brand" />
            </Link>
          )
        })}
      </div>
    </section>
  )
}

/* Pill trigger shared by the two filter dropdowns */
function FilterPill({ open, active, children }: { open: boolean; active: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-medium shadow-card transition-colors',
        active ? 'bg-brand text-white' : open ? 'bg-sunken' : 'bg-surface hover:bg-sunken',
      )}
    >
      {children}
      <ChevronDown className={cx('size-4 transition-transform', active ? 'text-white/70' : 'text-ink-2', open && 'rotate-180')} />
    </span>
  )
}

export function Overview() {
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  // Filters live in the address (?period=week&zone=a7) so Back and shared links keep them
  const [params, setParams] = useSearchParams()
  const period = (periods.some((p) => p.value === params.get('period')) ? params.get('period') : 'today') as Period
  const zoneId = zones.some((z) => z.id === params.get('zone')) ? params.get('zone')! : 'all'
  const update = (key: 'period' | 'zone', value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === 'all' || value === 'today') next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  const filter = { period, zoneId, setPeriod: (p: Period) => update('period', p), setZone: (z: string) => update('zone', z) }

  return (
    <OverviewFilter.Provider value={filter}>
    <div className="flex flex-col gap-6 pb-8">
      {/* Page heading (Reference 1: "Welcome Back, Sujon") */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">{today}</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            {greeting()}, <span className="text-ink-3">Mr Abdulhamid</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Dropdown
            label={`Period: ${periodLabel(period)}`}
            align="right"
            width={220}
            trigger={(open) => (
              <FilterPill open={open} active={period !== 'today'}>
                <CalendarDays className={cx('size-[17px]', period !== 'today' ? 'text-white/80' : 'text-ink-2')} strokeWidth={1.75} />
                {periodLabel(period)}
              </FilterPill>
            )}
          >
            {(close) =>
              periods.map((p) => (
                <MenuOption key={p.value} selected={p.value === period} onClick={() => (filter.setPeriod(p.value), close())}>
                  {p.label}
                </MenuOption>
              ))
            }
          </Dropdown>
          <Dropdown
            label={`Zone: ${zoneLabel(zoneId)}`}
            align="right"
            width={240}
            trigger={(open) => (
              <FilterPill open={open} active={zoneId !== 'all'}>
                {zoneLabel(zoneId)}
              </FilterPill>
            )}
          >
            {(close) => (
              <div className="max-h-[360px] overflow-y-auto">
                <MenuOption selected={zoneId === 'all'} onClick={() => (filter.setZone('all'), close())} hint={`${zones.length} areas`}>
                  All areas · Garki
                </MenuOption>
                <div className="my-1 h-px bg-line" />
                {zoneStats.map((z) => (
                  <MenuOption
                    key={z.id}
                    selected={z.id === zoneId}
                    onClick={() => (filter.setZone(z.id), close())}
                    hint={<span className={z.completion < 85 ? 'font-semibold text-bad' : undefined}>{z.completion.toFixed(0)}%</span>}
                  >
                    {z.name}
                  </MenuOption>
                ))}
              </div>
            )}
          </Dropdown>
          {/* The page's one orange key action */}
          <Link
            to="/bins?new=1"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-bold text-white swas-gloss-accent transition-colors hover:bg-accent-dark"
          >
            <Plus className="size-[18px]" strokeWidth={2.25} />
            Create bin
          </Link>
        </div>
      </div>

      <KpiCards />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <LiveMap />
        </div>
        <div className="xl:col-span-4">
          <ActivityFeed />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <ZoneChart />
        </div>
        <div className="xl:col-span-7">
          <Scorecards />
        </div>
      </div>

      <NeedsAttention />
    </div>
    </OverviewFilter.Provider>
  )
}
