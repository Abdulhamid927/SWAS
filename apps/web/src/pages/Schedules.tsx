import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { CalendarDays, Pencil, Check, X, Home, Clock, ArrowRight } from 'lucide-react'
import { Card, CardHeader, Avatar, StatusChip, cx } from '../components/ui'
import { Button, Modal, Toast } from '../components/overlay'
import { inputCls } from '../components/form'
import { useUsers, useRequests, useZoneSchedules, setZoneSchedule, decideRequest, followZoneSchedule, schedules, type Schedule, type ZoneSchedule } from '../data/userStore'
import { useCollectors } from '../data/collectorStore'
import { zoneName } from '../data/binStore'
import { placeTrail } from '../data/abuja'

/* ------------------------------------------------------------------
   Schedules (decision #3): admins set a default pickup schedule per
   zone or area; properties follow it unless they have their own.
   Residents can request a change; admins approve or decline here.
------------------------------------------------------------------- */

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
type Day = (typeof DAYS)[number]
export function daysOf(s: Schedule): Day[] {
  if (s === 'Daily') return [...DAYS]
  if (s === 'Weekly (Sat)') return ['Sat']
  return s.split(' · ') as Day[]
}
const todayDay = DAYS[(new Date().getDay() + 6) % 7]
const STARTS = ['06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00']

/* Seven dots, filled on pickup days */
function DayDots({ s }: { s: Schedule }) {
  const on = daysOf(s)
  return (
    <span className="inline-flex gap-1" aria-label={s}>
      {DAYS.map((d) => (
        <span key={d} title={d} className={cx('grid size-6 place-items-center rounded-full text-[10px] font-bold', on.includes(d) ? 'bg-brand text-white' : 'bg-sunken text-ink-3')}>
          {d[0]}
        </span>
      ))}
    </span>
  )
}

/* ---------------- edit one zone's schedule ---------------- */
function EditZone({ zoneId, current, following, own, onClose, onSaved }: { zoneId: string; current: ZoneSchedule; following: number; own: number; onClose: () => void; onSaved: (m: string) => void }) {
  const [schedule, setSchedule] = useState<Schedule>(current.schedule)
  const [start, setStart] = useState(current.start)
  const changed = schedule !== current.schedule || start !== current.start
  return (
    <Modal
      open
      onClose={onClose}
      title={`${zoneName(zoneId)} schedule`}
      subtitle={placeTrail(zoneId)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!changed}
            onClick={() => {
              const n = setZoneSchedule(zoneId, { schedule, start }, zoneName(zoneId))
              onSaved(`${zoneName(zoneId)} now ${schedule}, from ${start} · ${n} ${n === 1 ? 'property' : 'properties'} updated`)
            }}
          >
            <Check className="size-4" strokeWidth={2.5} />
            Save schedule
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-[13px] font-semibold">Pickup days</legend>
          {schedules.map((s) => (
            <label key={s} className={cx('flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-[14px] transition-colors', schedule === s ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}>
              <input type="radio" name="schedule" className="size-4 accent-[#063B19]" checked={schedule === s} onChange={() => setSchedule(s)} />
              <span className="flex-1 font-medium">{s}</span>
              <DayDots s={s} />
            </label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Collection starts</span>
          <select className={inputCls} value={start} onChange={(e) => setStart(e.target.value)}>
            {STARTS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <span className="text-[12px] text-ink-2">Residents are told to put bins out before this time.</span>
        </label>
        {schedule !== current.schedule && (
          <p className="rounded-2xl bg-sunken p-3 text-[13px]">
            <span className="font-semibold">{following}</span> {following === 1 ? 'property follows' : 'properties follow'} this zone and will change.
            {own > 0 && (
              <>
                {' '}
                <span className="font-semibold">{own}</span> with their own schedule won’t.
              </>
            )}{' '}
            Residents see the new days in their app.
          </p>
        )}
      </div>
    </Modal>
  )
}

export function Schedules() {
  const users = useUsers()
  const requests = useRequests()
  const zoneSchedules = useZoneSchedules()
  const collectors = useCollectors()
  const [editing, setEditing] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const zones = useMemo(
    () =>
      Object.keys(zoneSchedules)
        .sort((a, b) => zoneName(a).localeCompare(zoneName(b), 'en', { numeric: true }))
        .map((id) => {
          const here = users.filter((u) => u.zoneId === id)
          return { id, ...zoneSchedules[id], following: here.filter((u) => !u.scheduleOwn).length, own: here.filter((u) => u.scheduleOwn).length, collectors: collectors.filter((c) => c.zoneId === id).length }
        }),
    [zoneSchedules, users, collectors],
  )
  const ownList = users.filter((u) => u.scheduleOwn)
  const pending = requests.filter((r) => r.status === 'pending')
  const decided = requests.filter((r) => r.status !== 'pending').slice(0, 4)
  const userOf = (id: string) => users.find((u) => u.id === id)

  // How many properties get a pickup on each day of the week
  const week = DAYS.map((d) => {
    const byZone = zones.filter((z) => daysOf(z.schedule).includes(d))
    const props = users.filter((u) => daysOf(u.schedule).includes(d)).length
    return { d, byZone, props }
  })
  const maxProps = Math.max(...week.map((w) => w.props), 1)

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div>
        <p className="text-[13px] font-medium text-ink-2">Operations</p>
        <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">Schedules</h1>
        <p className="mt-1 max-w-[640px] text-[14px] text-ink-2">Set the pickup days for each zone. Properties follow their zone unless they have their own schedule. Collectors’ daily routes and residents’ apps use these days.</p>
      </div>

      {/* The week at a glance */}
      <Card className="p-5">
        <CardHeader title="This week" subtitle="Properties due for pickup each day" />
        <div className="swas-scroll mt-4 -mx-1 overflow-x-auto pb-1">
          <div className="grid min-w-[640px] grid-cols-7 gap-2 px-1">
            {week.map((w) => (
              <div key={w.d} className={cx('flex flex-col gap-2 rounded-2xl p-3', w.d === todayDay ? 'bg-brand text-white swas-gloss' : 'bg-sunken')}>
                <div className="flex items-baseline justify-between">
                  <span className="text-[13px] font-semibold">{w.d}</span>
                  {w.d === todayDay && <span className="text-[10px] font-bold tracking-[0.08em] uppercase opacity-80">Today</span>}
                </div>
                <span className="text-[26px] leading-none font-semibold tabular-nums">{w.props}</span>
                <span className={cx('h-1.5 overflow-hidden rounded-full', w.d === todayDay ? 'bg-white/20' : 'bg-line')}>
                  <span className={cx('block h-full rounded-full', w.d === todayDay ? 'bg-white' : 'bg-brand')} style={{ width: `${(w.props / maxProps) * 100}%` }} />
                </span>
                <span className={cx('text-[11px] leading-snug', w.d === todayDay ? 'text-white/80' : 'text-ink-2')}>{w.byZone.length ? w.byZone.map((z) => zoneName(z.id)).join(', ') : 'No zones'}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Zone schedules */}
        <Card className="p-3 sm:p-5 lg:col-span-8">
          <div className="px-1 pb-4">
            <CardHeader title="Zone schedules" subtitle={`${zones.length} areas · Garki is live; other zones get a schedule when they’re onboarded`} />
          </div>
          <div className="swas-scroll overflow-x-auto">
            <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr className="text-[12px] text-ink-2">
                  <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">Area</th>
                  <th className="bg-sunken px-3 py-3 font-medium">Pickup days</th>
                  <th className="bg-sunken px-3 py-3 font-medium">Starts</th>
                  <th className="bg-sunken px-3 py-3 font-medium">Properties</th>
                  <th className="rounded-r-2xl bg-sunken px-3 py-3 font-medium">
                    <span className="sr-only">Edit</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {zones.map((z) => (
                  <tr key={z.id} className="group">
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <span className="block font-semibold">{zoneName(z.id)}</span>
                      <span className="text-[12px] text-ink-2">{z.collectors} collectors</span>
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <span className="flex flex-col gap-1.5">
                        <DayDots s={z.schedule} />
                        <span className="text-[12px] text-ink-2">{z.schedule}</span>
                      </span>
                    </td>
                    <td className="border-b border-line px-3 py-3 tabular-nums group-hover:bg-sunken">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="size-3.5 text-ink-3" />
                        {z.start}
                      </span>
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <span className="font-semibold tabular-nums">{z.following}</span> <span className="text-ink-2">follow</span>
                      {z.own > 0 && <span className="text-ink-2"> · {z.own} own</span>}
                    </td>
                    <td className="border-b border-line px-3 py-3 text-right group-hover:bg-sunken">
                      <button type="button" onClick={() => setEditing(z.id)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold hover:bg-surface">
                        <Pencil className="size-3.5" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Requests */}
        <Card className="p-5 lg:col-span-4">
          <CardHeader title="Change requests" subtitle={pending.length ? `${pending.length} waiting for you` : 'Nothing waiting'} />
          <ul className="mt-4 flex flex-col gap-3">
            {pending.map((r) => {
              const u = userOf(r.userId)
              return (
                <li key={r.id} className="rounded-2xl border border-line p-3.5">
                  <Link to={`/users/${r.userId}`} className="text-[14px] font-semibold hover:text-brand">
                    {u?.property ?? r.userId}
                  </Link>
                  <p className="text-[12px] text-ink-2">
                    {u?.name} · {r.requested}
                  </p>
                  <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[13px]">
                    <span className="text-ink-2">{r.from}</span>
                    <ArrowRight className="size-3.5 text-ink-3" />
                    <span className="font-semibold">{r.to}</span>
                  </p>
                  <p className="mt-1.5 text-[13px] text-ink-2">“{r.reason}”</p>
                  <div className="mt-3 flex gap-2">
                    <Button variant="ghost" className="h-9 flex-1 px-3 text-[13px]" onClick={() => (decideRequest(r.id, false), setToast('Declined · schedule unchanged'))}>
                      <X className="size-4" />
                      Decline
                    </Button>
                    <Button className="h-9 flex-1 px-3 text-[13px]" onClick={() => (decideRequest(r.id, true), setToast(`Approved · ${u?.property} now on ${r.to}`))}>
                      <Check className="size-4" />
                      Approve
                    </Button>
                  </div>
                </li>
              )
            })}
            {decided.map((r) => (
              <li key={r.id} className="flex items-center gap-3 text-[13px]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{userOf(r.userId)?.property ?? 'Removed resident'}</span>
                  <span className="text-[12px] text-ink-2">
                    {r.from} → {r.to}
                  </span>
                </span>
                {r.status === 'approved' ? <StatusChip tone="good">Approved</StatusChip> : <StatusChip tone="idle">Declined</StatusChip>}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Own schedules */}
      <Card className="p-3 sm:p-5">
        <div className="px-1 pb-4">
          <CardHeader title="Properties with their own schedule" subtitle={ownList.length ? `${ownList.length} don’t follow their zone. Zone changes don’t affect them.` : 'Every property follows its zone.'} />
        </div>
        {ownList.length > 0 && (
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {ownList.map((u, i) => (
              <li key={u.id} className="flex items-center gap-3 rounded-2xl bg-sunken px-3 py-2.5 text-[13px]">
                <Avatar initials={u.initials} index={i} size={32} />
                <Link to={`/users/${u.id}`} className="min-w-0 flex-1 hover:text-brand">
                  <span className="block truncate font-semibold">{u.property}</span>
                  <span className="block truncate text-[12px] text-ink-2">
                    <Home className="mr-1 inline size-3" />
                    {u.schedule} <span className="text-ink-3">· zone: {zoneSchedules[u.zoneId]?.schedule ?? '–'}</span>
                  </span>
                </Link>
                <button type="button" onClick={() => (followZoneSchedule(u.id), setToast(`${u.property} back on the ${zoneName(u.zoneId)} schedule`))} className="shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold text-brand hover:bg-surface">
                  Follow zone
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="flex items-center gap-2 text-[12px] text-ink-3">
        <CalendarDays className="size-3.5" />
        Public holidays and one-off changes come later, with resident notifications.
      </p>

      {editing && (
        <EditZone
          zoneId={editing}
          current={zoneSchedules[editing]}
          following={zones.find((z) => z.id === editing)?.following ?? 0}
          own={zones.find((z) => z.id === editing)?.own ?? 0}
          onClose={() => setEditing(null)}
          onSaved={(m) => (setEditing(null), setToast(m))}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
