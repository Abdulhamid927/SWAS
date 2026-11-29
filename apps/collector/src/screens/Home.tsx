/* Home: today's round. Sync status, the map (when there's network: stops, my path today, my area, bins reported full), the next stop, the rest in visiting order, and what's done. */
import { useMemo, useState } from 'react'
import { Briefcase, CloudOff, CloudUpload, RefreshCw, Check, ScanLine, Info, Maximize2, X, MapPin, Navigation, CircleSlash, ChevronRight, ChevronDown, PartyPopper, CalendarX, TriangleAlert, Tag } from 'lucide-react'
import { useStore, todaysStops, routeOrder, distanceM, fmtDistance, fmtTime, ago, syncNow, waitingCount, fullBinsNearMe, myAreas, openJobs, addJobDone, type Stop, type OfficeJob } from '../store'
import { useLocation, useTrail } from '../geo'
import { useOnline } from '../online'
import { RoundMap } from '../RoundMap'
import { Button, Chip, cx } from '../ui'
import { leftLine, progressPct, routeLength, syncNote } from '../homeTop'

export function Home({ onScan, onDetails, map = false, onMap }: { onScan: (s?: Stop) => void; onDetails: (s: Stop) => void; map?: boolean; onMap: (open: boolean) => void }) {
  const st = useStore()
  const { fix } = useLocation()
  const online = useOnline()
  // The Map tab shows the full-screen map; the tab bar stays on top of it
  const full = map
  const setFull = onMap
  const [showDone, setShowDone] = useState(false)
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
  const line = leftLine(total, pending.length)
  const routeM = routeLength(fix ? [fix.lat, fix.lng] : null, ordered.map((s) => [s.household.lat, s.household.lng] as [number, number]), distanceM)
  const initials = (st.day?.me.name ?? '')
    .split(/\s+/)
    .filter((w) => w && !/^(demo|collector|mr|mrs|ms|dr)\.?$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
  if (!st.day) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <RefreshCw className="size-8 animate-spin text-brand" />
        <p className="mt-4 text-[16px] font-semibold">Getting today’s round</p>
        <p className="mt-1 text-[14px] text-ink-2">{online ? 'This needs network once. After that the app works offline.' : 'Connect to the internet once to download your round.'}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 px-4 pb-6">
      {/* The calm top: greeting, how many stops are left, one progress line. Nothing else unless something needs attention. */}
      <section className="swas-hero relative -mx-4 overflow-hidden rounded-b-[30px] px-5 pt-[max(28px,calc(env(safe-area-inset-top)+20px))] pb-6 text-white">
        <div className="relative z-[1] flex items-start justify-between gap-3">
          <div>
            <p className="text-[13px] text-white/65">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' })}</p>
            <h1 className="mt-0.5 text-[26px] leading-tight font-semibold tracking-[-0.03em]">
              {greeting()}, {first}
            </h1>
          </div>
          <span className="relative grid size-10 shrink-0 place-items-center rounded-2xl bg-white/12 text-[14px] font-semibold ring-1 ring-white/15" aria-label={note ?? 'Everything sent'} title={note ?? 'Everything sent'}>
            {initials}
            <span className={cx('absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-brand', !online ? 'bg-[#ffd27a]' : waiting ? 'bg-[#ff8a4f]' : 'bg-[#7dffa8]')} />
          </span>
        </div>

        <div className="relative z-[1] mt-6 flex items-end gap-3">
          {line.big != null ? (
            <>
              <b className="text-[64px] leading-[0.82] font-semibold tracking-[-0.05em] tabular-nums">{line.big}</b>
              <span className="pb-0.5 text-[17px] leading-tight font-medium">
                {line.label}
                {routeM != null && <span className="block text-[13px] font-normal text-white/60">about {fmtDistance(routeM)}</span>}
              </span>
            </>
          ) : (
            <span className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">{line.label}</span>
          )}
        </div>

        {total > 0 && (
          <>
            <div className="relative z-[1] mt-5 h-1.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={doneN} aria-label="Stops done">
              <span className="block h-full rounded-full bg-[#7dffa8] transition-[width] duration-500" style={{ width: `${progressPct(doneN, total)}%` }} />
            </div>
            <p className="relative z-[1] mt-2 text-[12.5px] text-white/65">
              {doneN} of {total} done
            </p>
          </>
        )}

        {note && (
          <button type="button" onClick={() => void syncNow()} disabled={!online || st.syncing} className="relative z-[1] mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[12.5px] text-white/85 disabled:opacity-100">
            {online ? <RefreshCw className={cx('size-3.5', st.syncing && 'animate-spin')} /> : <CloudOff className="size-3.5" />}
            {note}
            {online && <span className="font-semibold text-white">{st.syncing ? 'Sending' : 'Send now'}</span>}
          </button>
        )}
      </section>

      {/* Map: always there, even on a day with no stops. It stays put when the network blinks
          (so it doesn't reset its zoom); with no network it says so over the map. */}
      <section className="isolate overflow-hidden rounded-card bg-surface shadow-card">
          <div className="relative">
            <RoundMap ordered={ordered} done={done} me={fix} className="h-[220px] w-full" onPick={onDetails} {...mapExtras} />
            {!online && (
              <div className="absolute inset-x-3 bottom-3 z-[500] flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-2 text-[12px] text-ink-2 shadow-pop">
                <CloudOff className="size-4 shrink-0" /> No network: the map may be incomplete. Your stops below work offline.
              </div>
            )}
            <button type="button" onClick={() => setFull(true)} className="absolute top-3 right-3 z-[500] inline-flex h-9 items-center gap-1.5 rounded-full bg-white/95 px-3 text-[13px] font-semibold shadow-pop">
              <Maximize2 className="size-4" /> Full screen
            </button>
          </div>
          <MapKey trail={trail.length > 1} alerts={alerts.length} areas={areas.length > 0} />
      </section>

      {/* Bins reported full in my area, newest first. Refreshes every minute with network. */}
      {alerts.length > 0 && (
        <section className="overflow-hidden rounded-card bg-surface shadow-card">
          <div className="flex items-center gap-2 bg-bad-50 px-4 py-2.5 text-[14px] font-semibold text-bad">
            <TriangleAlert className="size-4" /> {alerts.length} bin{alerts.length === 1 ? '' : 's'} reported full in your area
          </div>
          <ul>
            {alerts.slice(0, 5).map((a) => (
              <li key={a.id} className="flex items-center gap-3 border-b border-line/70 px-4 py-3 last:border-0">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-bad text-[15px] font-extrabold text-white">!</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{a.address}</span>
                  <span className="block truncate text-[12px] text-ink-2">
                    {a.kind === 'Overflow' ? 'Overflowing' : 'Full'} · reported {ago(a.at).toLowerCase()}
                    {fix && ` · ${fmtDistance(distanceM([fix.lat, fix.lng], [a.lat, a.lng]))} away`}
                    {a.mine && ' · on your round'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {alerts.length > 5 && <p className="px-4 pb-3 text-[12px] text-ink-2">And {alerts.length - 5} more on the map.</p>}
        </section>
      )}

      {/* Jobs the office sent me. "Done" goes with the next sync; the office closes the report itself. */}
      {jobs.length > 0 && (
        <section className="overflow-hidden rounded-card bg-surface shadow-card">
          <div className="flex items-center gap-2 bg-accent-50 px-4 py-2.5 text-[14px] font-semibold text-accent-dark">
            <Briefcase className="size-4" /> Office job{jobs.length === 1 ? '' : 's'} ({jobs.length})
          </div>
          <ul>
            {jobs.map((j) => (
              <JobCard key={j.id} job={j} />
            ))}
          </ul>
        </section>
      )}

      {/* Up next */}
      {next && (
        <section className="overflow-hidden rounded-card bg-surface shadow-card ring-2 ring-accent/70">
          <div className="flex items-center justify-between bg-accent-50 px-4 py-2 text-[13px] font-semibold text-accent-dark">
            <span>Up next · stop {doneN + 1} of {total}</span>
            {away(next) != null && (
              <span className="inline-flex items-center gap-1">
                <Navigation className="size-3.5" /> {fmtDistance(away(next)!)} away
              </span>
            )}
          </div>
          <div className="p-4">
            <h3 className="text-[20px] leading-tight font-semibold tracking-[-0.02em]">{next.household.address}</h3>
            {next.household.district && <p className="text-[13px] text-ink-2">{next.household.district}</p>}
            {next.household.access_note && (
              <p className="mt-2.5 flex items-start gap-2 rounded-2xl bg-sunken px-3 py-2 text-[14px]">
                <Info className="mt-0.5 size-4 shrink-0 text-brand" /> {next.household.access_note}
              </p>
            )}
            {next.bins.some((b) => b.placed_on === 'property') && (
              <p className="mt-2 flex items-start gap-2 rounded-2xl bg-sunken px-3 py-2 text-[14px]">
                <Tag className="mt-0.5 size-4 shrink-0 text-brand" /> Label on the gate or wall
              </p>
            )}
            {next.bins.some((b) => b.label_delivered === false) && <p className="mt-2 text-[13px] font-medium text-warn">Label not up yet. Log the pickup from Details.</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {next.bins.map((b) => (
                <Chip key={b.id} tone="brand">
                  {b.size} · {b.waste_type}
                </Chip>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
              <Button onClick={() => onScan(next)}>
                <ScanLine className="size-5" /> Scan QR
              </Button>
              <Button variant="ghost" className="!w-auto px-5" onClick={() => onDetails(next)}>
                Details
              </Button>
            </div>
          </div>
        </section>
      )}

      {total > 0 && !pending.length && (
        <section className="flex flex-col items-center rounded-card bg-brand-50 px-6 py-8 text-center">
          <PartyPopper className="size-9 text-brand" />
          <p className="mt-3 text-[18px] font-semibold">Round complete</p>
          <p className="mt-1 text-[14px] text-ink-2">{waitingCount(st) ? 'Some pickups are still waiting to send. They go by themselves when you have network.' : 'Everything is sent. Well done today.'}</p>
        </section>
      )}

      {!total && (
        <section className="flex flex-col items-center rounded-card bg-surface px-6 py-8 text-center shadow-card">
          <CalendarX className="size-9 text-ink-3" />
          <p className="mt-3 text-[17px] font-semibold">No stops today</p>
          <p className="mt-1 text-[14px] text-ink-2">None of your households are due today. If that’s wrong, ask your admin to check your round.</p>
        </section>
      )}

      {/* Later stops, in visiting order */}
      {ordered.length > 1 && (
        <section>
          <h3 className="px-1 pb-2 text-[14px] font-semibold text-ink-2">Later</h3>
          <ul className="overflow-hidden rounded-card bg-surface shadow-card">
            {ordered.slice(1).map((s, i) => (
              <li key={s.household.id} className="border-b border-line/70 last:border-0">
                <button type="button" onClick={() => onDetails(s)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-sunken">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-brand text-[13px] font-bold text-brand tabular-nums">{doneN + i + 2}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{s.household.address}</span>
                    <span className="block text-[12px] text-ink-2">
                      {s.bins.length} bin{s.bins.length === 1 ? '' : 's'}
                      {away(s) != null && ` · ${fmtDistance(away(s)!)}`}
                    </span>
                  </span>
                  <ChevronRight className="size-5 text-ink-3" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Done today */}
      {done.length > 0 && (
        <section>
          <button type="button" onClick={() => setShowDone(!showDone)} className="flex w-full items-center justify-between px-1 pb-2 text-[14px] font-semibold text-ink-2">
            Done today ({done.length})
            <ChevronDown className={cx('size-4 transition-transform', showDone && 'rotate-180')} />
          </button>
          {showDone && (
            <ul className="overflow-hidden rounded-card bg-surface shadow-card">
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
        </section>
      )}

      {full && (
        <div className="fixed inset-0 z-20 bg-surface">
          <RoundMap ordered={ordered} done={done} me={fix} className="absolute inset-0" onPick={(s) => (setFull(false), onDetails(s))} {...mapExtras} />
          <button type="button" onClick={() => setFull(false)} aria-label="Close map" className="absolute top-[max(14px,env(safe-area-inset-top))] right-4 z-[500] grid size-11 place-items-center rounded-full bg-white shadow-pop">
            <X className="size-5" />
          </button>
          {next && (
            <div className="absolute inset-x-4 bottom-[calc(108px+env(safe-area-inset-bottom))] z-[500] flex items-center gap-3 rounded-card bg-white p-3 shadow-pop">
              <span className="grid size-10 place-items-center rounded-2xl bg-accent text-white">
                <MapPin className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-semibold text-accent">Up next{away(next) != null && ` · ${fmtDistance(away(next)!)}`}</span>
                <span className="block truncate text-[15px] font-semibold">{next.household.address}</span>
              </span>
              <Button className="!h-11 !w-auto px-4" onClick={() => (setFull(false), onScan(next))}>
                <ScanLine className="size-4" /> Scan
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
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
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/* What's waiting to send, when the app last heard from the server, and a manual "Sync now" */
export function SyncStrip() {
  const st = useStore()
  const online = useOnline()
  const waiting = waitingCount(st)
  return (
    <section className={cx('flex items-center gap-3 rounded-full py-2 pr-2 pl-3', online ? 'bg-surface shadow-card' : 'bg-warn-50')}>
      <span className={cx('relative grid size-9 shrink-0 place-items-center rounded-full', online ? 'bg-brand-50 text-brand' : 'bg-white text-warn')}>
        {online ? <CloudUpload className="size-[18px]" /> : <CloudOff className="size-[18px]" />}
        {waiting > 0 && <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-white">{waiting}</span>}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[14px] font-semibold">{!online ? 'Offline' : waiting ? `${waiting} waiting to send` : 'Everything sent'}</span>
        <span className="block truncate text-[12px] text-ink-2">{!online ? 'Pickups are saved on this phone' : st.lastError ? st.lastError : `Checked ${ago(st.lastCheck)} · automatic`}</span>
      </span>
      <button type="button" onClick={() => void syncNow()} disabled={!online || st.syncing} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-45">
        <RefreshCw className={cx('size-4', st.syncing && 'animate-spin')} /> {st.syncing ? 'Syncing' : 'Sync now'}
      </button>
    </section>
  )
}

/* What's on the map */
function MapKey({ trail, alerts, areas }: { trail: boolean; alerts: number; areas: boolean }) {
  const item = (swatch: React.ReactNode, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      {swatch}
      {label}
    </span>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-4 py-2.5 text-[12px] text-ink-2">
      {item(<span className="size-3 rounded-full bg-[#2457c5] ring-2 ring-[#2457c5]/20" />, 'You')}
      {item(<span className="h-1 w-4 rounded-full bg-[#2457c5]/60" />, trail ? 'Your path today' : 'Your path shows as you move')}
      {item(<span className="grid size-3.5 place-items-center rounded-full border-2 border-brand text-[8px] font-bold text-brand">1</span>, 'Stops')}
      {alerts > 0 && item(<span className="grid size-3.5 place-items-center rounded-full bg-bad text-[9px] font-extrabold text-white">!</span>, 'Bin full')}
      {areas && item(<span className="h-2.5 w-4 rounded-sm border border-dashed border-brand bg-brand/5" />, 'Your area')}
    </div>
  )
}
