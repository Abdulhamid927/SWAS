/* Pilot overview: progress to 100 households, today's collections, collectors' phones, and what just happened */
import { Link, useNavigate } from 'react-router'
import { ArrowRight, CloudOff, FileBarChart, Hourglass } from 'lucide-react'
import { Card, CardHeader, StatusChip, cx } from '../../components/ui'
import { useApi, type Collector, type DueRow, type EventRow, type HouseholdRow, type Area, type Summary, type LivePosition } from '../api'
import { PageHeader, PilotGate, Tile, Loading, ErrorLine, Empty, pct, ago, addDays, todayLocal } from '../ui'
import { PilotMap, STATUS_COLOR, LIVE_COLOR, isStale, minutesAgo, useMapProvider } from '../PilotMap'
import { EventIcon } from '../events'
import { Face } from '../pictures'

const TARGET = 100

export function PilotOverview() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

function Inner() {
  const navigate = useNavigate()
  const today = todayLocal()
  const week = useApi<Summary>(`/summary?from=${addDays(today, -6)}&to=${today}`, { pollMs: 60_000 })
  const due = useApi<{ due: DueRow[] }>(`/due?from=${today}`, { pollMs: 30_000 })
  const hh = useApi<{ households: HouseholdRow[] }>('/households', { pollMs: 60_000 })
  const areas = useApi<{ areas: Area[] }>('/areas')
  const cols = useApi<{ collectors: Collector[] }>('/collectors', { pollMs: 30_000 })
  const events = useApi<{ events: EventRow[] }>('/events?limit=12', { pollMs: 30_000 })
  // Collectors' phones on the map: refreshed every 15 seconds while this page is open
  const live = useApi<{ collectors: LivePosition[] }>('/collectors/live', { pollMs: 15_000 })
  const provider = useMapProvider()

  if (week.loading && !week.data) return <Loading />
  const s = week.data
  const households = hh.data?.households ?? []
  const todayDue = due.data?.due ?? []
  const statusByProperty = new Map(todayDue.map((d) => [d.property_id, d.status]))
  const done = todayDue.filter((d) => d.status === 'collected').length
  const registered = s?.totals.households ?? households.length
  const waitingApproval = (cols.data?.collectors ?? []).filter((c) => c.status === 'pending').length

  return (
    <div>
      <PageHeader title="Pilot overview" subtitle="Real field data from the collectors’ phones. Refreshes by itself.">
        <Link to="/pilot-report" className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-semibold text-white hover:bg-brand">
          <FileBarChart className="size-4" /> Pilot report
        </Link>
      </PageHeader>
      <ErrorLine error={week.error} onRetry={week.reload} />
      {waitingApproval > 0 && (
        <Link to="/collectors" className="mb-4 flex flex-wrap items-center gap-3 rounded-card bg-accent-50 px-5 py-4 text-[14px] text-accent-dark transition-colors hover:bg-[#f9e3d7]">
          <Hourglass className="size-5 shrink-0" strokeWidth={1.75} />
          <span className="flex-1 font-semibold">
            {waitingApproval} new collector{waitingApproval === 1 ? '' : 's'} waiting for your approval
          </span>
          <span className="inline-flex items-center gap-1 font-semibold">
            Review <ArrowRight className="size-4" />
          </span>
        </Link>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <section className="swas-gloss rounded-card bg-brand p-5 text-white shadow-card">
          <p className="text-[13px] font-medium text-white/75">Households registered</p>
          <p className="mt-2 text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
            {registered}
            <span className="text-[18px] text-white/60"> / {TARGET}</span>
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (registered / TARGET) * 100)}%` }} />
          </div>
          <p className="mt-2 text-[12px] text-white/70">{s?.totals.residentsWithConsent ?? 0} residents with consent · {s?.totals.bins ?? 0} bins</p>
        </section>
        <Tile label="Collected today" value={`${done} / ${todayDue.length}`} hint={todayDue.length ? `${todayDue.length - done} still to do` : 'No bins due today'} />
        <Tile label="Collection rate, last 7 days" value={pct(s?.collection.rate)} hint={s ? `${s.collection.collected} of ${s.collection.due} due pickups · ${s.collection.missed} missed` : undefined} tone={s && s.collection.rate != null && s.collection.rate < 0.85 ? 'warn' : undefined} />
        <Tile label="GPS verified scans" value={pct(s?.collection.verifiedRate)} hint={s ? `${s.collection.scansUnverified} scans more than 50 m from the bin` : undefined} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <CardHeader title="Live map" subtitle="Households coloured by today’s pickup, and where each collector is right now with today’s path.">
            <Link to="/areas" className="text-[13px] font-semibold text-brand hover:underline">
              Pilot areas
            </Link>
          </CardHeader>
          <div className="mt-4">
            {households.length ? (
              <PilotMap
                height={400}
                live={live.data?.collectors ?? []}
                areas={(areas.data?.areas ?? []).map((a) => ({ id: a.id, name: a.name, polygon: a.polygon }))}
                points={households.map((h) => {
                  const st = statusByProperty.get(h.id)
                  return { id: h.id, lat: h.lat, lng: h.lng, color: STATUS_COLOR[st ?? 'none'], label: `${h.address}${st ? ` · ${st}` : ''}`, onClick: () => navigate(`/households/${h.id}`) }
                })}
              />
            ) : (
              <div className="rounded-[18px] bg-sunken">
                <Empty title="No households yet">They appear here as the collectors register them in the field.</Empty>
              </div>
            )}
          </div>
          <MapKey live={live.data?.collectors ?? []} provider={provider} />
        </Card>

        <Card className="p-5">
          <CardHeader title="What just happened" subtitle="From the server, newest first" />
          <ul className="mt-3 flex flex-col">
            {(events.data?.events ?? []).map((e) => (
              <li key={e.id}>
                <button type="button" disabled={!e.link} onClick={() => e.link && navigate(e.link)} className="flex w-full items-start gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors enabled:hover:bg-sunken">
                  <EventIcon kind={e.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{e.title}</span>
                    {e.detail && <span className="block truncate text-[12px] text-ink-2">{e.detail}</span>}
                  </span>
                  <span className="shrink-0 text-[11px] text-ink-3">{ago(e.at)}</span>
                </button>
              </li>
            ))}
            {events.data && !events.data.events.length && <Empty title="Nothing yet">Registrations, syncs and reports show up here.</Empty>}
          </ul>
        </Card>
      </div>

      {/* Collectors' phones: same white tiles as the numbers at the top of the page */}
      <div className="mt-6 mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Collectors’ phones</h2>
          <p className="mt-0.5 text-[13px] text-ink-2">Urbanice Firm Ltd. field team. Records made offline wait on the phone until it has network.</p>
        </div>
        <Link to="/collectors" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
          All collectors <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(cols.data?.collectors ?? [])
          .filter((c) => c.active)
          .map((c) => {
            const stale = !c.last_sync_at || Date.now() - new Date(c.last_sync_at).getTime() > 24 * 3600_000
            return (
              <Link key={c.id} to="/collectors" title={`Open collectors · ${c.name}`} className="flex flex-col rounded-card bg-surface p-5 shadow-card transition-shadow hover:ring-2 hover:ring-brand/15">
                <p className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
                  <Face kind="collector" id={c.id} name={c.name} size={24} />
                  <span className="min-w-0 truncate">
                    {c.name} · {c.code}
                  </span>
                </p>
                <p className="mt-2 text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
                  {c.scans_today}
                  <span className="text-[14px] font-medium tracking-normal text-ink-2"> scans today</span>
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                  {c.pending_count > 0 ? <StatusChip tone={stale ? 'bad' : 'warn'}>{c.pending_count} waiting</StatusChip> : <StatusChip tone="good">All sent</StatusChip>}
                  <span className={cx('inline-flex items-center gap-1 text-[12px]', stale ? 'text-bad' : 'text-ink-2')}>
                    {stale && <CloudOff className="size-3.5" />}
                    {c.last_sync_at ? `Synced ${ago(c.last_sync_at).toLowerCase()}` : 'Never synced'}
                  </span>
                </div>
              </Link>
            )
          })}
        {cols.data && !cols.data.collectors.filter((c) => c.active).length && (
          <Card className="col-span-full">
            <Empty title="No collectors yet">
              Approve or add field collectors on the <Link to="/collectors" className="font-semibold text-brand underline">Collectors</Link> page to give them app access.
            </Empty>
          </Card>
        )}
      </div>
    </div>
  )
}

/* What the colours mean, and who is out on a round right now */
function MapKey({ live, provider }: { live: LivePosition[]; provider: 'google' | 'osm' }) {
  const out = live.filter((c) => !isStale(c.at))
  const dot = (color: string, label: string, big?: boolean) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx('rounded-full ring-2 ring-white', big ? 'size-3.5' : 'size-2.5')} style={{ background: color }} />
      {label}
    </span>
  )
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-ink-2">
      {dot(STATUS_COLOR.collected, 'Collected')}
      {dot(STATUS_COLOR.pending, 'Still to do')}
      {dot(STATUS_COLOR.missed, 'Missed')}
      {dot(STATUS_COLOR.none, 'Not due today')}
      {dot(LIVE_COLOR, 'Collector now', true)}
      <span className="ml-auto text-ink-3">{provider === 'google' ? 'Google Maps' : 'OpenStreetMap'}</span>
      <p className="w-full text-[12px]">
        {out.length
          ? `On a round now: ${out.map((c) => `${c.name.replace(/^Demo Collector /, '')} (${minutesAgo(c.at)})`).join(', ')}`
          : live.length
            ? 'No phone has sent its position in the last 10 minutes. Positions only come in while the app is open.'
            : 'No collector has shared a position today. Positions come in while the collector app is open.'}
      </p>
    </div>
  )
}
