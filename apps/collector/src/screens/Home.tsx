/* Home: today's round, Option A design (approved 7 Dec 2026, docs/mockups/collector-redesign/v2.html).
   Top bar (logo, Route / Map / Stops, small picture), greeting, the green card (progress ring, a ribbon of every stop,
   the next stop), "households can see you coming", the week, four small numbers, heads-up (bins full, office jobs),
   then every stop: later ones in visiting order and what's done. The Map tab is the full-screen map. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Briefcase, CloudOff, RefreshCw, Check, ScanLine, CircleSlash, ChevronRight, ChevronDown, PartyPopper, CalendarX, Radio, CloudUpload } from 'lucide-react'
import { useStore, todaysStops, routeOrder, distanceM, fmtDistance, fmtTime, ago, syncNow, waitingCount, fullBinsNearMe, myAreas, openJobs, addJobDone, todayAbuja, todayAbujaOf, type Stop, type OfficeJob } from '../store'
import { useLocation, useTrail } from '../geo'
import { useOnline } from '../online'
import { RoundMap } from '../RoundMap'
import { fetchHistory } from '../api'
import { Button, cx } from '../ui'
import { syncNote } from '../homeTop'
import { pickupsInPeriod, type HistoryScan } from '../history'
import { countByDay, finishGuess, pathLength, streak, weekOf } from '../homeStats'
import { TopBar } from './TopBar'

const NO_LABEL_REASON = 'Label not up yet'

export function Home({ onScan, onDetails, map = false, onMap, onProfile }: { onScan: (s?: Stop) => void; onDetails: (s: Stop) => void; map?: boolean; onMap: (open: boolean) => void; onProfile: () => void }) {
  const st = useStore()
  const { fix, error: geoError } = useLocation()
  const online = useOnline()
  const [showDone, setShowDone] = useState(false)
  const stopsRef = useRef<HTMLElement>(null)
  const stops = useMemo(() => todaysStops(st), [st])
  const pending = stops.filter((s) => s.status === 'pending')
  const done = stops.filter((s) => s.status !== 'pending').sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))
  // Visiting order is worked out from where you are when the list changes, not on every GPS tick (so it doesn't jump around)
  const anchor = useMemo<[number, number] | null>(() => (fix ? [fix.lat, fix.lng] : null), [pending.length, !!fix]) // eslint-disable-line react-hooks/exhaustive-deps
  const ordered = useMemo(() => routeOrder(pending, anchor), [pending.map((p) => p.household.id).join(), anchor]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = ordered[0]
  const first = st.day?.me.name.split(/\s+/).find((w) => !/^demo$|^collector$/i.test(w)) ?? st.day?.me.name.split(/\s+/)[0] ?? ''
  const away = (s: Stop) => (fix ? distanceM([fix.lat, fix.lng], [s.household.lat, s.household.lng]) : null)
  const total = stops.length
  const doneN = done.length
  const trail = useTrail()
  const alerts = useMemo(() => fullBinsNearMe(st), [st.day]) // eslint-disable-line react-hooks/exhaustive-deps
  const areas = useMemo(() => myAreas(st), [st.day]) // eslint-disable-line react-hooks/exhaustive-deps
  const jobs = useMemo(() => openJobs(st), [st.day, st.jobsDone]) // eslint-disable-line react-hooks/exhaustive-deps
  const mapExtras = { trail, alerts, areas }
  const waiting = waitingCount(st)
  const note = syncNote(online, waiting)

  // The last 30 days, for the week strip and the streak. The phone keeps about a week, so ask the server too (again after each sync).
  const [server, setServer] = useState<HistoryScan[] | null>(null)
  useEffect(() => {
    if (!online) return
    let live = true
    fetchHistory(30)
      .then((r) => live && setServer(r.scans))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [online, st.lastCheck])
  const today = todayAbuja()
  const counts = useMemo(() => {
    const rows = pickupsInPeriod({ records: st.records, server, today, days: 30, dayOf: todayAbujaOf, noLabelReason: NO_LABEL_REASON }).filter((r) => !r.notCollectedReason)
    return countByDay(rows, (r) => todayAbujaOf(r.scannedAt))
  }, [st.records, server, today])
  const week = weekOf(today)
  const collectedToday = done.filter((s) => s.status === 'done').length
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() - (6 - i))
    const key = d.toISOString().slice(0, 10)
    return key === today ? collectedToday : (counts.get(key) ?? 0)
  })
  const days = streak(new Map([...counts, [today, collectedToday]]), today)
  const walked = pathLength(trail, distanceM)
  const finish = finishGuess(done.map((s) => s.at!).filter(Boolean), pending.length, Date.now())
  const area = areas[0]?.name ?? next?.household.district ?? done[0]?.household.district ?? null

  if (!st.day) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <RefreshCw className="size-8 animate-spin text-brand" />
        <p className="mt-4 text-[16px] font-semibold">Getting today’s round</p>
        <p className="mt-1 text-[14px] text-ink-2">{online ? 'This needs network once. After that the app works offline.' : 'Connect to the internet once to download your round.'}</p>
      </div>
    )
  }

  const pickView = (v: 'route' | 'map' | 'stops') => {
    if (v === 'map') return onMap(true)
    if (v === 'route') return scrollTo({ top: 0, behavior: 'smooth' })
    stopsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="flex flex-col gap-3 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-6">
      <TopBar view="route" onView={pickView} name={st.day.me.name} onProfile={onProfile} />

      <div className="mt-3 flex items-center justify-between gap-2 px-1">
        <span className="text-[12.5px] font-semibold text-ink-3">{new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' })}</span>
        {note ? (
          <button type="button" onClick={() => void syncNow()} disabled={!online || st.syncing} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-warn-50 px-3 text-[12px] font-bold text-warn disabled:opacity-100">
            {online ? <RefreshCw className={cx('size-3.5', st.syncing && 'animate-spin')} /> : <CloudOff className="size-3.5" />}
            {note}
          </button>
        ) : (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface px-3 text-[12px] font-bold text-brand">
            <span className="size-2 rounded-full bg-good" /> All sent
          </span>
        )}
      </div>
      <h1 className="px-1 text-[28px] leading-[1.12] font-medium tracking-[-0.03em]">
        {greeting()}, {first}.
        <span className="block text-ink-3">{!total ? 'No stops today.' : !pending.length ? 'Round complete.' : `${pending.length} ${pending.length === 1 ? 'stop' : 'stops'} to go.`}</span>
      </h1>

      {/* The green card: where I am in the day */}
      {total > 0 && (
        <section className="swas-hero relative mt-1 overflow-hidden rounded-[26px] p-4 text-white">
          <div className="relative z-[1] flex items-center gap-4">
            <Ring done={doneN} total={total} />
            <div className="min-w-0 flex-1">
              {area && <p className="truncate text-[11.5px] font-bold tracking-[0.06em] text-white/60 uppercase">{area}</p>}
              <p className="mt-0.5 text-[19px] leading-tight font-semibold">{!pending.length ? 'All done for today' : doneN === 0 ? 'Ready to start' : doneN * 2 >= total ? (doneN * 2 === total ? 'Half way there' : 'More than half done') : 'Good start'}</p>
              <p className="mt-1 text-[12.5px] text-white/70">{!pending.length ? (waiting ? 'Some pickups still waiting to send' : 'Everything is sent. Well done.') : finish ? `On pace · done by about ${fmtTime(new Date(finish).toISOString())}` : `${doneN} of ${total} done`}</p>
            </div>
          </div>
          <Ribbon done={doneN} total={total} />
          {next && (
            <div className="relative z-[1] mt-3.5 flex items-center gap-3 rounded-[20px] bg-surface p-2.5 pl-3 text-ink">
              <button type="button" onClick={() => onDetails(next)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-50 text-[14px] font-extrabold text-accent tabular-nums">{doneN + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[10.5px] font-extrabold tracking-[0.05em] text-accent uppercase">Up next{away(next) != null && ` · ${fmtDistance(away(next)!)}`}</span>
                  <span className="block truncate text-[15px] font-bold">{next.household.address}</span>
                  {next.household.access_note && <span className="block truncate text-[12px] text-ink-2">{next.household.access_note}</span>}
                </span>
              </button>
              <button type="button" onClick={() => onScan(next)} aria-label={`Scan the bin at ${next.household.address}`} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-white active:bg-accent-dark">
                <ScanLine className="size-5" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Households following the round */}
      <section className="flex items-center gap-3 rounded-[22px] bg-surface p-3">
        <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', geoError === 'denied' ? 'bg-warn-50 text-warn' : 'bg-brand-50 text-brand')}>
          <Radio className="size-[18px]" />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[14px] font-bold">{geoError === 'denied' ? 'Households can’t see you coming' : 'Households can see you coming'}</span>
          <span className="block text-[12px] text-ink-2">{geoError === 'denied' ? 'Allow location for this app in your phone’s settings' : 'Your position is shared while SWAS is open'}</span>
        </span>
        <span className={cx('rounded-full px-2.5 py-1 text-[11px] font-extrabold', geoError === 'denied' ? 'bg-warn-50 text-warn' : 'bg-good-50 text-good')}>{geoError === 'denied' ? 'Off' : 'On'}</span>
      </section>

      {/* This week */}
      <section className="mt-1">
        <div className="flex items-baseline justify-between px-1 pb-1.5">
          <h2 className="text-[15px] font-bold">This week</h2>
          <span className="text-[12px] text-ink-3">{week.reduce((n, d) => n + (d === today ? collectedToday : (counts.get(d) ?? 0)), 0)} bins</span>
        </div>
        <div className="flex justify-between">
          {week.map((d) => {
            const n = d === today ? collectedToday : (counts.get(d) ?? 0)
            const on = d === today
            const dt = new Date(`${d}T12:00:00Z`)
            return (
              <div key={d} className={cx('flex w-[13.5%] flex-col items-center rounded-2xl py-2 text-[11px] font-semibold', on ? 'bg-brand text-white/70' : d > today ? 'text-ink-3/70' : 'text-ink-3')}>
                {dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}
                <b className={cx('my-0.5 text-[15px] tabular-nums', on ? 'text-white' : 'text-ink')}>{dt.getUTCDate()}</b>
                <span className="flex h-1.5 gap-0.5" aria-label={`${n} bins`}>
                  {Array.from({ length: Math.min(3, Math.ceil(n / 5)) }, (_, k) => (
                    <i key={k} className={cx('size-1 rounded-full', on ? 'bg-accent' : 'bg-brand-700')} />
                  ))}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      {/* Four small numbers */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="rounded-[22px] bg-surface p-3.5">
          <p className="text-[12px] font-semibold text-ink-3">Collected today</p>
          <p className="mt-1 text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
            {collectedToday} <small className="text-[13px] font-semibold text-ink-2">{collectedToday === 1 ? 'bin' : 'bins'}</small>
          </p>
          <div className="mt-2.5 flex h-7 items-end gap-[3px]" aria-hidden>
            {last7.map((n, i) => (
              <i key={i} className={cx('flex-1 rounded-[3px]', i === 6 ? 'bg-brand' : 'bg-brand-100')} style={{ height: `${Math.max(12, (n / Math.max(1, ...last7)) * 100)}%` }} />
            ))}
          </div>
        </div>
        <div className="rounded-[22px] bg-surface p-3.5">
          <p className="text-[12px] font-semibold text-ink-3">Walked today</p>
          <p className="mt-1 text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
            {walked >= 1000 ? (walked / 1000).toFixed(1) : Math.round(walked)} <small className="text-[13px] font-semibold text-ink-2">{walked >= 1000 ? 'km' : 'm'}</small>
          </p>
          <p className="mt-3 text-[12px] text-ink-2">{trail.length > 1 ? 'Your path, while SWAS is open' : 'Shows as you move'}</p>
        </div>
        <div className="rounded-[22px] bg-accent-50 p-3.5">
          <p className="text-[12px] font-semibold text-accent-dark">Days in a row</p>
          <p className="mt-1 text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
            {days} <small className="text-[13px] font-semibold text-ink-2">{days === 1 ? 'day' : 'days'}</small>
          </p>
          <div className="mt-3 flex gap-[3px]" aria-hidden>
            {Array.from({ length: 5 }, (_, i) => (
              <i key={i} className={cx('h-1.5 flex-1 rounded-full', i < Math.min(5, days) ? 'bg-accent' : 'bg-accent/20')} />
            ))}
          </div>
        </div>
        <div className={cx('rounded-[22px] p-3.5', waiting ? 'bg-warn-50' : 'bg-brand-50')}>
          <p className={cx('text-[12px] font-semibold', waiting ? 'text-warn' : 'text-brand-700')}>Waiting to send</p>
          <p className="mt-1 text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{waiting}</p>
          {waiting ? (
            <button type="button" onClick={() => void syncNow()} disabled={!online || st.syncing} className="mt-2 inline-flex items-center gap-1 text-[12px] font-bold text-warn disabled:opacity-60">
              <CloudUpload className="size-3.5" /> {!online ? 'Sends when online' : st.syncing ? 'Sending…' : 'Send now'}
            </button>
          ) : (
            <p className="mt-2.5 flex items-center gap-1 text-[12px] font-bold text-brand-700">
              <Check className="size-3.5" strokeWidth={3} /> All sent to the office
            </p>
          )}
        </div>
      </section>

      {/* Heads up: bins reported full, and jobs the office sent me */}
      {(alerts.length > 0 || jobs.length > 0) && (
        <section className="mt-1 flex flex-col gap-2">
          <h2 className="px-1 text-[15px] font-bold">Heads up</h2>
          {alerts.slice(0, 5).map((a) => (
            <div key={a.id} className="flex items-center gap-3 rounded-[20px] bg-surface p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-bad-50 text-[15px] font-extrabold text-bad">!</span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[14px] font-bold">
                  {a.kind === 'Overflow' ? 'Overflowing' : 'Bin full'} · {a.address}
                </span>
                <span className="block truncate text-[12px] text-ink-2">
                  Reported {ago(a.at).toLowerCase()}
                  {fix && ` · ${fmtDistance(distanceM([fix.lat, fix.lng], [a.lat, a.lng]))} away`}
                  {a.mine && ' · on your round'}
                </span>
              </span>
            </div>
          ))}
          {alerts.length > 5 && <p className="px-1 text-[12px] text-ink-2">And {alerts.length - 5} more on the map.</p>}
          {jobs.length > 0 && (
            <div className="overflow-hidden rounded-[20px] bg-surface">
              <div className="flex items-center gap-2 bg-accent-50 px-4 py-2.5 text-[14px] font-semibold text-accent-dark">
                <Briefcase className="size-4" /> Office job{jobs.length === 1 ? '' : 's'} ({jobs.length})
              </div>
              <ul>
                {jobs.map((j) => (
                  <JobCard key={j.id} job={j} />
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Every stop */}
      <section ref={stopsRef} className="mt-1 scroll-mt-4">
        {total > 0 && !pending.length && (
          <div className="flex flex-col items-center rounded-[22px] bg-brand-50 px-6 py-8 text-center">
            <PartyPopper className="size-9 text-brand" />
            <p className="mt-3 text-[18px] font-semibold">Round complete</p>
            <p className="mt-1 text-[14px] text-ink-2">{waiting ? 'Some pickups are still waiting to send. They go by themselves when you have network.' : 'Everything is sent. Well done today.'}</p>
          </div>
        )}
        {!total && (
          <div className="flex flex-col items-center rounded-[22px] bg-surface px-6 py-8 text-center">
            <CalendarX className="size-9 text-ink-3" />
            <p className="mt-3 text-[17px] font-semibold">No stops today</p>
            <p className="mt-1 text-[14px] text-ink-2">None of your households are due today. If that’s wrong, ask your admin to check your round.</p>
          </div>
        )}
        {ordered.length > 0 && (
          <>
            <div className="flex items-baseline justify-between px-1 pb-1.5">
              <h2 className="text-[15px] font-bold">Stops to go</h2>
              <span className="text-[12px] text-ink-3">in visiting order</span>
            </div>
            <ul className="overflow-hidden rounded-[22px] bg-surface">
              {ordered.map((s, i) => (
                <li key={s.household.id} className="border-b border-line/70 last:border-0">
                  <button type="button" onClick={() => onDetails(s)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-sunken">
                    <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold tabular-nums', i === 0 ? 'bg-accent text-white' : 'border-2 border-brand text-brand')}>{doneN + i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{s.household.address}</span>
                      <span className="block text-[12px] text-ink-2">
                        {s.bins.length} bin{s.bins.length === 1 ? '' : 's'}
                        {away(s) != null && ` · ${fmtDistance(away(s)!)}`}
                        {s.bins.some((b) => b.label_delivered === false) && ' · label not up yet'}
                      </span>
                    </span>
                    <ChevronRight className="size-5 text-ink-3" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {done.length > 0 && (
          <div className="mt-3">
            <button type="button" onClick={() => setShowDone(!showDone)} className="flex w-full items-center justify-between px-1 pb-1.5 text-[15px] font-bold">
              Done today ({done.length})
              <ChevronDown className={cx('size-4 text-ink-3 transition-transform', showDone && 'rotate-180')} />
            </button>
            {showDone && (
              <ul className="overflow-hidden rounded-[22px] bg-surface">
                {done.map((s) => (
                  <li key={s.household.id} className="flex items-center gap-3 border-b border-line/70 px-4 py-3 last:border-0">
                    {s.status === 'done' ? (
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-white">
                        <Check className="size-4" strokeWidth={3} />
                      </span>
                    ) : (
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-warn-50 text-warn">
                        <CircleSlash className="size-4" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{s.household.address}</span>
                      <span className="block truncate text-[12px] text-ink-2">{s.status === 'done' ? `Collected ${fmtTime(s.at!)}${s.unverified ? ' · GPS unverified' : ''}` : `Couldn’t collect · ${s.reason}`}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Map tab: the full-screen map, with the top bar and the next stop over it */}
      {map && (
        <div className="swas-fullmap fixed inset-0 z-20 bg-surface">
          <RoundMap ordered={ordered} done={done} me={fix} className="absolute inset-0" onPick={(s) => (onMap(false), onDetails(s))} {...mapExtras} />
          <div className="absolute inset-x-0 top-0 z-[500] mx-auto max-w-[440px] px-4 pt-[max(12px,env(safe-area-inset-top))]">
            <TopBar view="map" onView={(v) => (v === 'map' ? undefined : (onMap(false), v === 'stops' && setTimeout(() => stopsRef.current?.scrollIntoView({ block: 'start' }), 50)))} name={st.day.me.name} onProfile={onProfile} />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <MapPill dot="bg-brand" label={`Done ${doneN}`} />
              <MapPill dot="bg-accent" label="Next" />
              <MapPill dot="bg-[#b9c2bc]" label={`Later ${Math.max(0, pending.length - 1)}`} />
              {alerts.length > 0 && <MapPill dot="bg-bad" label={`Full ${alerts.length}`} />}
            </div>
            {!online && (
              <p className="mt-2 flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-2 text-[12px] text-ink-2 shadow-pop">
                <CloudOff className="size-4 shrink-0" /> No network: the map may be incomplete. Your stops work offline.
              </p>
            )}
          </div>
          {next && (
            <div className="absolute inset-x-0 bottom-[calc(104px+env(safe-area-inset-bottom))] z-[500] mx-auto max-w-[440px] px-4">
              <div className="flex items-center gap-3 rounded-[22px] bg-white p-3 shadow-pop">
                <span className="grid size-10 place-items-center rounded-xl bg-accent-50 text-[14px] font-extrabold text-accent">{doneN + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold">{next.household.address}</span>
                  <span className="block text-[12px] text-ink-2">Up next{away(next) != null && ` · ${fmtDistance(away(next)!)}`}</span>
                </span>
                <Button className="!h-11 !w-auto bg-accent px-4 hover:bg-accent-dark" onClick={() => (onMap(false), onScan(next))}>
                  <ScanLine className="size-4" /> Scan
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* Progress ring: stops done out of the day's total */
function Ring({ done, total }: { done: number; total: number }) {
  const r = 34
  const c = 2 * Math.PI * r
  const f = total ? done / total : 0
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" className="shrink-0" role="img" aria-label={`${done} of ${total} stops done`}>
      <circle cx="42" cy="42" r={r} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="8" />
      {f > 0 && <circle cx="42" cy="42" r={r} fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 42 42)" className="transition-[stroke-dasharray] duration-700" />}
      <text x="42" y="44" textAnchor="middle" fontSize="22" fontWeight="700" fill="#fff">
        {done}
      </text>
      <text x="42" y="58" textAnchor="middle" fontSize="10" fontWeight="600" fill="rgb(255 255 255 / 0.6)">
        of {total}
      </text>
    </svg>
  )
}

/* Every stop as a small bar: done white, next orange, the rest faint. Too many stops for bars: one line. */
function Ribbon({ done, total }: { done: number; total: number }) {
  return (
    <div className="relative z-[1] mt-4" aria-hidden>
      {total <= 30 ? (
        <div className="flex items-center gap-[3px]">
          {Array.from({ length: total }, (_, i) => (
            <i key={i} className={cx('flex-1 rounded-full', i < done ? 'h-1.5 bg-white' : i === done ? 'h-2.5 bg-accent shadow-[0_0_0_3px_rgb(211_78_21/0.3)]' : 'h-1.5 bg-white/20')} />
          ))}
        </div>
      ) : (
        <div className="h-1.5 overflow-hidden rounded-full bg-white/20">
          <span className="block h-full rounded-full bg-white" style={{ width: `${(done / total) * 100}%` }} />
        </div>
      )}
      <div className="mt-1.5 flex justify-between text-[10.5px] font-semibold text-white/55">
        <span>{done ? `${done} done` : 'Start'}</span>
        <span>{total} stops</span>
      </div>
    </div>
  )
}

function MapPill({ dot, label }: { dot: string; label: string }) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-bold shadow-pop">
      <span className={cx('size-2 rounded-full', dot)} /> {label}
    </span>
  )
}

function JobCard({ job }: { job: OfficeJob }) {
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  return (
    <li className="border-b border-line/70 px-4 py-3 last:border-0">
      <p className="text-[15px] font-semibold">{job.address ?? 'Address not given'}</p>
      <p className="text-[12px] text-ink-2">
        {job.kind}
        {job.bin_code && ` · ${job.bin_code}`} · sent {ago(job.sent_at).toLowerCase()}
      </p>
      {job.instruction && <p className="mt-2 rounded-2xl bg-sunken px-3 py-2 text-[14px]">{job.instruction}</p>}
      {asking ? (
        <div className="mt-3 flex flex-col gap-2">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="Add a note for the office (optional)" className="w-full rounded-2xl border border-line bg-white px-3 py-2 text-[14px]" />
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button onClick={() => addJobDone({ id: job.id, note: note.trim() || undefined, doneAt: new Date().toISOString() })}>
              <Check className="size-5" /> Mark done
            </Button>
            <Button variant="ghost" className="!w-auto px-5" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button className="mt-3" onClick={() => setAsking(true)}>
          <Check className="size-5" /> Done
        </Button>
      )}
    </li>
  )
}

function greeting() {
  const h = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }))
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'
}

