/* ------------------------------------------------------------------
   Overview: the admin home page, on real data from the SWAS server.
   - Key figures for the chosen period (today, 7 or 30 days)
   - Live map: households by today's pickup, collectors' phones now
   - Live activity from the server
   - Day-by-day collections and each collector's scorecard
   - What needs an admin's attention right now
------------------------------------------------------------------- */
import { useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown, Copy, Download, FileBarChart, Hourglass, House, MapPinOff, Megaphone, Package, Route, ShieldQuestion, Tag, UserPlus, type LucideIcon } from 'lucide-react'
import { BigNumber, Card, CardHeader, OpenButton, StatusChip, cx } from '../components/ui'
import { Dropdown, MenuOption } from '../components/Dropdown'
import { useSession } from '../auth/auth'
import { useApi, type Area, type Collector, type DueRow, type EventRow, type HouseholdRow, type LivePosition, type QueueHousehold, type Report, type ReviewCounts, type Summary } from '../pilot/api'
import { PilotGate, Loading, ErrorLine, Empty, ago, addDays, todayLocal } from '../pilot/ui'
import { PilotMap, STATUS_COLOR, LIVE_COLOR, isStale, minutesAgo, useMapProvider } from '../pilot/PilotMap'
import { EventIcon } from '../pilot/events'
import { downloadCsv, stamp } from '../lib/csv'

/** Pilot target: households to register */
const TARGET = 100
/** Collection rate the pilot aims for */
const RATE_TARGET = 0.9

type Period = 'today' | 'week' | 'month'
const periods: { value: Period; label: string; short: string; days: number }[] = [
  { value: 'today', label: 'Today', short: 'today', days: 1 },
  { value: 'week', label: 'Last 7 days', short: 'in the last 7 days', days: 7 },
  { value: 'month', label: 'Last 30 days', short: 'in the last 30 days', days: 30 },
]

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export function Overview() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

function Inner() {
  const session = useSession()
  const [params, setParams] = useSearchParams()
  const period = periods.find((p) => p.value === params.get('period')) ?? periods[0]
  const setPeriod = (p: Period) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (p === 'today') next.delete('period')
        else next.set('period', p)
        return next
      },
      { replace: true },
    )

  const today = todayLocal()
  const from = addDays(today, -(period.days - 1))
  // The same length of time just before, to show the change
  const prevTo = addDays(from, -1)
  const prevFrom = addDays(prevTo, -(period.days - 1))
  const s = useApi<Summary>(`/summary?from=${from}&to=${today}`, { pollMs: 60_000 })
  const prev = useApi<Summary>(`/summary?from=${prevFrom}&to=${prevTo}`)
  // Always the last 7 days for the little bars, whatever the period
  const week = useApi<Summary>(`/summary?from=${addDays(today, -6)}&to=${today}`, { pollMs: 60_000 })
  const hh = useApi<{ households: HouseholdRow[] }>('/households', { pollMs: 60_000 })
  const cols = useApi<{ collectors: Collector[] }>('/collectors', { pollMs: 30_000 })
  const reps = useApi<{ reports: Report[] }>('/reports', { pollMs: 30_000 })
  const queue = useApi<{ households: QueueHousehold[] }>('/qr/queue', { pollMs: 60_000 })
  const counts = useApi<ReviewCounts>('/review/counts', { pollMs: 60_000 })

  if (s.loading && !s.data) return <Loading />
  const households = hh.data?.households ?? []
  const registered = s.data?.totals.households ?? households.length
  const first = (session?.name ?? '').replace(/^(Mr|Mrs|Ms|Dr)\.? /, '')
  const dateLine = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' })

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink-2">{dateLine}</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            {greeting()}
            {first && <span className="text-ink-3">, {first}</span>}
          </h1>
          {/* Pilot progress: households registered toward the target */}
          <div className="mt-3 flex max-w-[420px] items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-brand-50">
              <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${Math.min(100, (registered / TARGET) * 100)}%` }} />
            </div>
            <Link to="/households" className="shrink-0 text-[13px] text-ink-2 hover:text-brand">
              <b className="text-ink tabular-nums">{registered}</b> of {TARGET} pilot households registered
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Dropdown
            label={`Period: ${period.label}`}
            align="right"
            width={220}
            trigger={(open) => (
              <span className={cx('inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-medium shadow-card transition-colors', period.value !== 'today' ? 'bg-brand text-white' : open ? 'bg-sunken' : 'bg-surface hover:bg-sunken')}>
                <CalendarDays className={cx('size-[17px]', period.value !== 'today' ? 'text-white/80' : 'text-ink-2')} strokeWidth={1.75} />
                {period.label}
                <ChevronDown className={cx('size-4 transition-transform', period.value !== 'today' ? 'text-white/70' : 'text-ink-2', open && 'rotate-180')} />
              </span>
            )}
          >
            {(close) =>
              periods.map((p) => (
                <MenuOption key={p.value} selected={p.value === period.value} onClick={() => (setPeriod(p.value), close())}>
                  {p.label}
                </MenuOption>
              ))
            }
          </Dropdown>
          {/* The page's one orange key action */}
          <Link to="/pilot-report" className="swas-gloss-accent inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-bold text-white transition-colors hover:bg-accent-dark">
            <FileBarChart className="size-[18px]" strokeWidth={2.25} />
            Pilot report
          </Link>
        </div>
      </div>

      <ErrorLine error={s.error} onRetry={s.reload} />

      {/* Key figures */}
      <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CollectionsCard s={s.data} prev={prev.data} week={week.data} period={period} />
        <RateCard s={s.data} period={period} />
        <MissedCard s={s.data} period={period} />
        <ReportsCard reports={reps.data?.reports ?? []} s={s.data} period={period} />
      </div>

      {/* Map and activity */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <LiveMapCard households={households} />
        </div>
        {/* On wide screens the activity list takes the map card's height and scrolls inside it */}
        <div className="relative h-[480px] xl:col-span-4 xl:h-auto">
          <ActivityCard />
        </div>
      </div>

      {/* Day by day, and each collector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <DailyChart s={s.data?.series.length && s.data.series.length > 1 ? s.data : week.data} />
        </div>
        <div className="xl:col-span-7">
          <Scorecards s={s.data} collectors={cols.data?.collectors ?? []} period={period} />
        </div>
      </div>

      <NeedsAttention households={households} collectors={cols.data?.collectors ?? []} reports={reps.data?.reports ?? []} queue={queue.data?.households ?? []} counts={counts.data} />
    </div>
  )
}

/* ---------------- key figures ---------------- */
type P = (typeof periods)[number]

function change(now: number, before: number | undefined) {
  if (before === undefined) return null
  if (!before) return now ? 100 : 0
  return ((now - before) / before) * 100
}

/* Featured figure on brand green: bins collected, with the last 7 days as little bars */
function CollectionsCard({ s, prev, week, period }: { s: Summary | null; prev: Summary | null; week: Summary | null; period: P }) {
  const collected = s?.collection.collected ?? 0
  const delta = change(collected, prev?.collection.collected)
  const bars = (week?.series ?? []).map((d) => ({ date: d.date, v: d.collected }))
  const max = Math.max(1, ...bars.map((b) => b.v))
  const inPeriod = (date: string) => date >= (s?.from ?? '9999')
  return (
    <section className="relative flex flex-col overflow-hidden rounded-card bg-brand bg-[radial-gradient(120%_100%_at_100%_0%,#155f30_0%,#063b19_58%)] p-5 text-white shadow-card">
      <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-white/[0.06]" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium text-white/80">Bins collected</p>
          <p className="mt-0.5 text-[12px] text-white/60">GPS-checked scans {period.short}</p>
        </div>
        <OpenButton label="Open collections" onDark to="/collections" />
      </div>
      <div className="relative mt-auto flex items-end justify-between gap-3 pt-5">
        <div className="min-w-0">
          <BigNumber value={collected} className="text-[44px] leading-none" />
          {delta !== null && (
            <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap">
              {delta >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
              {Math.abs(delta).toFixed(0)}% vs {period.value === 'today' ? 'yesterday' : 'the period before'}
            </div>
          )}
        </div>
        <div className="flex h-16 shrink-0 items-end gap-1" role="img" aria-label={`Bins collected, last 7 days: ${bars.map((b) => b.v).join(', ')}`}>
          {bars.map((b) => (
            <div key={b.date} className="group relative flex flex-col items-center">
              <div className={cx('w-2 rounded-full', inPeriod(b.date) ? 'bg-accent' : 'bg-white/25')} style={{ height: `${(b.v / max) * 56 + 8}px` }} />
              <span className="pointer-events-none absolute -top-7 hidden rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-ink group-hover:block">
                {new Date(`${b.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short' })} · {b.v}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/* Collection rate: due bins that were collected, against the 90% target */
function RateCard({ s, period }: { s: Summary | null; period: P }) {
  const rate = s?.collection.rate
  const pct = rate == null ? 0 : rate * 100
  const r = 30
  const c = 2 * Math.PI * r
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-medium text-ink">Collection rate</p>
          <p className="mt-0.5 text-[12px] text-ink-2">Due bins collected {period.short}</p>
        </div>
        <OpenButton label="Open collections" to="/collections" />
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <div>
          {rate == null ? <span className="text-[44px] leading-none font-semibold text-ink-3">-</span> : <BigNumber value={pct} decimals={1} suffix="%" className="text-[44px] leading-none" />}
          <p className="mt-3 text-[12px] text-ink-2">
            {s ? `${s.collection.collected} of ${s.collection.due} due · ` : ''}target <span className="font-semibold text-ink">{RATE_TARGET * 100}%</span>
          </p>
        </div>
        <svg viewBox="0 0 76 76" className="size-[72px] -rotate-90" role="img" aria-label={`Collection rate ${pct.toFixed(1)} percent`}>
          <circle cx="38" cy="38" r={r} fill="none" stroke="var(--color-brand-50)" strokeWidth="9" />
          <circle cx="38" cy="38" r={r} fill="none" stroke={rate != null && rate < 0.85 ? 'var(--color-bad)' : 'var(--color-brand)'} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} className="transition-[stroke-dasharray] duration-500" />
        </svg>
      </div>
    </Card>
  )
}

function MissedCard({ s, period }: { s: Summary | null; period: P }) {
  const missed = s?.collection.missed ?? 0
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-medium text-ink">Missed pickups</p>
          <p className="mt-0.5 text-[12px] text-ink-2">Due {period.value === 'today' ? 'today' : period.short.replace('in the ', '')} and not collected</p>
        </div>
        <OpenButton label="Open collections" to="/collections" />
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <BigNumber value={missed} className="text-[44px] leading-none" />
        <div className="flex flex-col items-end gap-2">
          {missed ? <StatusChip tone={missed > 3 ? 'bad' : 'warn'}>Needs follow-up</StatusChip> : <StatusChip tone="good">None missed</StatusChip>}
          <span className="text-[12px] text-ink-2">{s?.collection.scansUnverified ?? 0} GPS unverified</span>
        </div>
      </div>
    </Card>
  )
}

function ReportsCard({ reports, s, period }: { reports: Report[]; s: Summary | null; period: P }) {
  const open = reports.filter((r) => r.status === 'open')
  const old = open.filter((r) => Date.now() - new Date(r.reported_at).getTime() > 24 * 3600_000).length
  const kinds = s?.reports.byKind.filter((k) => k.avg_hours != null) ?? []
  const avg = kinds.length ? kinds.reduce((a, k) => a + (k.avg_hours ?? 0) * k.resolved, 0) / Math.max(1, kinds.reduce((a, k) => a + k.resolved, 0)) : null
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-medium text-ink">Open reports</p>
          <p className="mt-0.5 text-[12px] text-ink-2">Full and overflowing bins, open now</p>
        </div>
        <OpenButton label="Open reports" to="/reports" />
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <BigNumber value={open.length} className="text-[44px] leading-none" />
        <div className="flex flex-col items-end gap-2">
          {old > 0 ? <StatusChip tone="warn">{old} older than a day</StatusChip> : <StatusChip tone="good">None waiting long</StatusChip>}
          <span className="text-[12px] text-ink-2">{avg == null ? `${s?.reports.total ?? 0} reported ${period.value === 'today' ? 'today' : period.short.replace('in the ', '')}` : `Avg. fix ${avg < 1 ? `${Math.round(avg * 60)} min` : `${avg.toFixed(1)} h`}`}</span>
        </div>
      </div>
    </Card>
  )
}

/* ---------------- live map ---------------- */
function LiveMapCard({ households }: { households: HouseholdRow[] }) {
  const navigate = useNavigate()
  const today = todayLocal()
  const due = useApi<{ due: DueRow[] }>(`/due?from=${today}`, { pollMs: 30_000 })
  const areas = useApi<{ areas: Area[] }>('/areas')
  const live = useApi<{ collectors: LivePosition[] }>('/collectors/live', { pollMs: 15_000 })
  const provider = useMapProvider()
  const status = useMemo(() => new Map((due.data?.due ?? []).map((d) => [d.property_id, d.status])), [due.data])
  const positions = live.data?.collectors ?? []
  const out = positions.filter((c) => !isStale(c.at))
  const dot = (color: string, label: string, big?: boolean) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx('rounded-full ring-2 ring-white', big ? 'size-3.5' : 'size-2.5')} style={{ background: color }} />
      {label}
    </span>
  )
  return (
    <Card className="flex h-full flex-col p-5">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            Live map
            {out.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-good-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-good uppercase">
                <span className="live-dot relative size-1.5 rounded-full bg-good text-good" />
                {out.length} out now
              </span>
            )}
          </span>
        }
        subtitle="Households by today’s pickup, and where each collector is right now"
      >
        <OpenButton label="Open the map view" to="/live-map" />
      </CardHeader>
      {/* The map always shows: collectors' phones appear even before any household is registered */}
      <div className="relative mt-4">
        <PilotMap
          height={400}
          live={positions}
          areas={(areas.data?.areas ?? []).map((a) => ({ id: a.id, name: a.name, polygon: a.polygon }))}
          points={households.map((h) => {
            const st = status.get(h.id)
            return { id: h.id, lat: h.lat, lng: h.lng, color: STATUS_COLOR[st ?? 'none'], label: `${h.address}${st ? ` · ${st}` : ''}`, onClick: () => navigate(`/households/${h.id}`) }
          })}
        />
        {!households.length && (
          <p className="pointer-events-none absolute inset-x-3 bottom-3 z-[500] rounded-2xl bg-surface/95 px-4 py-2.5 text-[13px] text-ink-2 shadow-card">No households registered yet. They appear on the map as collectors register them in the field.</p>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 text-[12px] text-ink-2">
        {dot(STATUS_COLOR.collected, 'Collected')}
        {dot(STATUS_COLOR.pending, 'Still to do')}
        {dot(STATUS_COLOR.missed, 'Missed')}
        {dot(STATUS_COLOR.none, 'Not due today')}
        {dot(LIVE_COLOR, 'Collector now', true)}
        <span className="ml-auto text-ink-3">{provider === 'google' ? 'Google Maps' : 'OpenStreetMap'}</span>
        <p className="w-full">
          {out.length
            ? `On a round now: ${out.map((c) => `${c.name.replace(/^Demo Collector /, '')} (${minutesAgo(c.at)})`).join(', ')}`
            : positions.length
              ? 'No phone has sent its position in the last 10 minutes. Positions come in while the collector app is open.'
              : 'No collector has shared a position today. Positions come in while the collector app is open.'}
        </p>
      </div>
    </Card>
  )
}

/* ---------------- live activity ---------------- */
function ActivityCard() {
  const navigate = useNavigate()
  const events = useApi<{ events: EventRow[] }>('/events?limit=14', { pollMs: 20_000 })
  const list = events.data?.events ?? []
  return (
    <Card className="flex h-full flex-col p-5 xl:absolute xl:inset-0">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            Live activity
            <span className="inline-flex items-center gap-1.5 rounded-full bg-good-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-good uppercase">
              <span className="live-dot relative size-1.5 rounded-full bg-good text-good" />
              Live
            </span>
          </span>
        }
        subtitle="Sign-ups, registrations, syncs and reports, newest first"
      />
      <ol className="-mx-2 mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto" aria-live="polite">
        {events.data && !list.length && <li className="px-2 py-6 text-center text-[13px] text-ink-2">Nothing yet. Events appear here as collectors work in the field.</li>}
        {list.map((e) => (
          <li key={e.id}>
            <button type="button" disabled={!e.link} onClick={() => e.link && navigate(e.link)} className="flex w-full items-start gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors enabled:hover:bg-sunken">
              <EventIcon kind={e.kind} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[14px] font-semibold">{e.title}</span>
                  <span className="shrink-0 text-[11px] text-ink-3">{ago(e.at)}</span>
                </span>
                {e.detail && <span className="block truncate text-[12px] text-ink-2">{e.detail}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Card>
  )
}

/* ---------------- day by day ---------------- */
function DailyChart({ s }: { s: Summary | null }) {
  const days = s?.series ?? []
  const max = Math.max(1, ...days.map((d) => d.due))
  const step = days.length > 14 ? Math.ceil(days.length / 10) : 1
  return (
    <Card className="flex h-full flex-col p-5">
      <CardHeader title="Collections day by day" subtitle={days.length ? `Due bins and how many were collected, ${days.length} days` : 'Due bins and how many were collected'} />
      {days.length ? (
        <>
          <div className="mt-6 flex min-h-[200px] flex-1 items-end gap-1.5" role="img" aria-label="Bins due and collected per day">
            {days.map((d) => {
              const h = (d.due / max) * 100
              const done = d.due ? (d.collected / d.due) * 100 : 0
              const rate = d.due ? d.collected / d.due : null
              return (
                <div key={d.date} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.date}: ${d.collected} of ${d.due} collected`}>
                  <div className="relative w-full overflow-hidden rounded-t-lg bg-brand-50" style={{ height: `${Math.max(h, d.due ? 4 : 1)}%` }}>
                    <div className={cx('absolute inset-x-0 bottom-0 rounded-t-lg', rate != null && rate < 0.85 ? 'bg-accent' : 'bg-brand')} style={{ height: `${done}%` }} />
                  </div>
                  <span className="pointer-events-none absolute -top-8 left-1/2 hidden -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white group-hover:block">
                    {d.collected}/{d.due}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="mt-2 flex gap-1.5 text-[10px] text-ink-3">
            {days.map((d, i) => (
              <span key={d.date} className="flex-1 truncate text-center">
                {i % step === 0 ? new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-GB', days.length > 7 ? { day: 'numeric', month: 'short' } : { weekday: 'short' }) : ''}
              </span>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-4 text-[12px] text-ink-2">
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-brand" /> Collected</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-accent" /> Collected, under 85%</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-brand-50" /> Due, not collected</span>
          </div>
        </>
      ) : (
        <Empty title="No days to show yet" />
      )}
    </Card>
  )
}

/* ---------------- collector scorecards ---------------- */
function Scorecards({ s, collectors, period }: { s: Summary | null; collectors: Collector[]; period: P }) {
  const navigate = useNavigate()
  const rows = (s?.perCollector ?? []).map((r) => {
    const scans = r.verified + r.unverified
    return { ...r, scans, verifiedRate: scans ? r.verified / scans : null, phone: collectors.find((c) => c.id === r.id) }
  })
  rows.sort((a, b) => b.scans - a.scans)
  const exportCsv = () =>
    downloadCsv(`swas-collector-scorecards-${stamp()}.csv`, [
      ['Collector', 'Code', 'Households registered', 'Scans verified', 'Scans GPS unverified', 'Verified rate', 'Reports'],
      ...rows.map((r) => [r.name, r.code, r.households, r.verified, r.unverified, r.verifiedRate == null ? '' : `${Math.round(r.verifiedRate * 100)}%`, r.reports]),
    ])
  return (
    <Card className="flex h-full flex-col p-5">
      <CardHeader title="Collector scorecards" subtitle={`Scans and reports ${period.short}`}>
        <button type="button" onClick={exportCsv} disabled={!rows.length} className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-[13px] font-semibold transition-colors hover:border-brand hover:text-brand disabled:opacity-50">
          <Download className="size-4" /> CSV
        </button>
        <OpenButton label="Open collectors" to="/collectors" />
      </CardHeader>
      {rows.length ? (
        <div className="-mx-5 mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[14px]">
            <thead>
              <tr className="border-b border-line text-[12px] text-ink-2">
                <th className="px-5 py-2.5 font-semibold">Collector</th>
                <th className="px-3 py-2.5 text-right font-semibold">Scans</th>
                <th className="px-3 py-2.5 font-semibold">GPS verified</th>
                <th className="px-3 py-2.5 text-right font-semibold">Reports</th>
                <th className="px-5 py-2.5 font-semibold">Phone</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/collectors/${r.id}`)} className="cursor-pointer border-b border-line/70 transition-colors last:border-0 hover:bg-sunken">
                  <td className="px-5 py-3">
                    <span className="block font-semibold">{r.name}</span>
                    <span className="text-[12px] text-ink-2">{r.code} · {r.households} households</span>
                  </td>
                  <td className="px-3 py-3 text-right font-semibold tabular-nums">{r.scans}</td>
                  <td className="px-3 py-3">
                    {r.verifiedRate == null ? (
                      <span className="text-ink-3">-</span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-sunken">
                          <span className={cx('block h-full rounded-full', r.verifiedRate < 0.85 ? 'bg-warn' : 'bg-good')} style={{ width: `${r.verifiedRate * 100}%` }} />
                        </span>
                        <span className="tabular-nums">{Math.round(r.verifiedRate * 100)}%</span>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{r.reports}</td>
                  <td className="px-5 py-3 text-[12px] text-ink-2">{r.phone?.last_sync_at ? `Synced ${ago(r.phone.last_sync_at).toLowerCase()}` : 'Never synced'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No collectors yet">Approve or add collectors on the Collectors page.</Empty>
      )}
    </Card>
  )
}

/* ---------------- needs your attention ---------------- */
/** Printed labels not marked delivered after this many days get flagged */
const LABEL_OVERDUE_DAYS = 3

function NeedsAttention({ households, collectors, reports, queue, counts }: { households: HouseholdRow[]; collectors: Collector[]; reports: Report[]; queue: QueueHousehold[]; counts: ReviewCounts | null }) {
  const cutoff = Date.now() - LABEL_OVERDUE_DAYS * 24 * 3600_000
  const firstPrint = (h: QueueHousehold) => Math.min(...h.labels.map((l) => (l.printed_at ? new Date(l.printed_at).getTime() : Infinity)))
  // Collectors' open reports; residents' reports and disputes have their own items below
  const open = reports.filter((r) => r.status === 'open' && r.reporter !== 'resident')
  // Residents' items only show while something is waiting
  const residentItems: { id: string; icon: LucideIcon; count: number; label: string; hint: string; to: string }[] = [
    { id: 'signups', icon: UserPlus, count: counts?.signups ?? 0, label: 'Sign-ups waiting', hint: 'Residents who signed themselves up and confirmed their email. Approve, link or reject.', to: '/review?tab=signups' },
    { id: 'disputes', icon: ShieldQuestion, count: counts?.disputes ?? 0, label: 'Disputes waiting', hint: 'Residents say a pickup marked collected didn’t happen. Decide each one.', to: '/reports?from=resident' },
    { id: 'resident-reports', icon: House, count: counts?.residentReports ?? 0, label: 'Resident reports open', hint: 'Reports from residents that are open or being worked on', to: '/reports?from=resident' },
  ]
  const items: { id: string; icon: LucideIcon; count: number; label: string; hint: string; to: string }[] = [
    ...residentItems.filter((i) => i.count > 0),
    { id: 'approve', icon: Hourglass, count: collectors.filter((c) => c.status === 'pending').length, label: 'Sign-ups to approve', hint: 'Collectors who confirmed their email and are waiting for access', to: '/collectors' },
    { id: 'dupes', icon: Copy, count: households.filter((h) => h.possible_duplicate_of).length, label: 'Possible duplicates', hint: 'Households registered very close to one already on the system. Merge them or mark them as different places.', to: '/review?tab=duplicates' },
    { id: 'round', icon: Route, count: households.filter((h) => !h.collector_id).length, label: 'Not on a round', hint: 'Households no collector is assigned to, so nobody picks them up', to: '/households?quick=noround' },
    { id: 'outside', icon: MapPinOff, count: households.filter((h) => !h.area_id).length, label: 'Outside any area', hint: 'Households that fall outside every pilot area you’ve drawn', to: '/households?quick=noarea' },
    { id: 'reports', icon: Megaphone, count: open.filter((r) => r.kind !== 'Wrong label').length, label: 'Open reports', hint: 'Full or overflowing bins collectors reported, not yet fixed', to: '/reports' },
    { id: 'labels', icon: Package, count: queue.filter((h) => h.stage === 'deliver' && firstPrint(h) < cutoff).length, label: 'Labels not delivered', hint: `Printed more than ${LABEL_OVERDUE_DAYS} days ago and not marked delivered yet`, to: '/qr-codes?view=queue' },
    { id: 'wrong', icon: Tag, count: open.filter((r) => r.kind === 'Wrong label').length, label: 'Wrong labels', hint: 'A collector says a label is on the wrong bin. Swap it.', to: '/reports' },
  ]
  const total = items.reduce((a, i) => a + i.count, 0)
  return (
    <section aria-labelledby="attention-title">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="attention-title" className="text-[17px] font-semibold tracking-[-0.01em]">
          Needs your attention
        </h2>
        <span className="text-[13px] text-ink-2">{total ? `${total} items waiting` : 'All clear'}</span>
      </div>
      <div className="flex flex-wrap gap-4">
        {items.map((a) => (
          // Each card grows to fill its row, so rows always reach the full width whatever the screen size
          <Link key={a.id} to={a.to} title={a.hint} className={cx('group flex min-w-0 flex-[1_1_200px] flex-col rounded-card bg-surface p-4 text-left shadow-card transition-all hover:-translate-y-0.5 hover:shadow-pop', !a.count && 'opacity-70')}>
            <span className="flex items-start justify-between gap-2">
              <span className={cx('grid size-11 shrink-0 place-items-center rounded-2xl transition-colors group-hover:bg-brand group-hover:text-white', a.count ? 'bg-accent-50 text-accent-dark' : 'bg-sunken text-brand')}>
                <a.icon className="size-5" strokeWidth={1.75} />
              </span>
              <ArrowUpRight className="size-[18px] shrink-0 text-ink-3 transition-colors group-hover:text-brand" />
            </span>
            <span className="mt-4 text-[28px] leading-none font-semibold tabular-nums">{a.count}</span>
            <span className="mt-1.5 text-[14px] leading-tight font-semibold">{a.label}</span>
            <span className="mt-1 line-clamp-2 text-[12px] leading-snug text-ink-2">{a.hint}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
