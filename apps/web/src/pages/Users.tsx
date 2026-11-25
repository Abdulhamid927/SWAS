import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Plus, Search, X, UsersRound, Smartphone, MailQuestion, Building2, CalendarClock, ArrowRight, ChevronLeft, ChevronRight, MapPin, Check } from 'lucide-react'
import { Card, Avatar, StatusChip, cx } from '../components/ui'
import { usePlaceFilter, PlaceFilterSelects } from '../components/PlaceFilter'
import { Drawer, Button, Toast } from '../components/overlay'
import { Field, inputCls } from '../components/form'
import { useBins, knownProperties, zoneName } from '../data/binStore'
import { useUsers, useAllUsers, useRequests, addUser, type UserRecord } from '../data/userStore'
import { OutOfServiceList } from '../components/Lifecycle'
import { phoneOk, formatPhone } from '../data/collectorStore'

const PAGE_SIZE = 12
const selectCls =
  'h-10 min-w-0 rounded-full border border-transparent bg-sunken pr-9 max-sm:flex-1 max-sm:basis-[40%] pl-4 text-[13px] font-medium text-ink outline-none transition-colors hover:bg-[#eceee9] focus:border-brand/30 focus:bg-surface appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23545c57%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_12px_center] bg-no-repeat'

type Quick = 'all' | 'active' | 'invited' | 'requests'

function SummaryCard({ icon: Icon, label, value, hint, active, onClick }: { icon: typeof UsersRound; label: string; value: number; hint: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx('flex items-center gap-4 rounded-card bg-surface p-4 text-left shadow-card transition-all', active ? 'shadow-pop ring-[1.5px] ring-brand/80' : 'hover:-translate-y-0.5 hover:shadow-pop')}
    >
      <span className={cx('hidden size-12 shrink-0 place-items-center rounded-2xl sm:grid', active ? 'bg-brand text-white' : 'bg-brand-50 text-brand')}>
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</span>
          <span className="text-[14px] font-semibold">{label}</span>
        </span>
        <span className="mt-1 block truncate text-[12px] text-ink-2">{hint}</span>
      </span>
    </button>
  )
}

/* ---------------- New user (resident) ---------------- */
function NewUserDrawer({ open, onClose, onCreated, users }: { open: boolean; onClose: () => void; onCreated: (u: UserRecord) => void; users: UserRecord[] }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [query, setQuery] = useState('')
  const [property, setProperty] = useState<(typeof knownProperties)[number] | null>(null)
  const [touched, setTouched] = useState(false)

  const taken = useMemo(() => new Map(users.map((u) => [u.property, u.name])), [users])
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q ? knownProperties.filter((p) => p.property.toLowerCase().includes(q) || zoneName(p.zoneId).toLowerCase().includes(q)) : knownProperties.filter((p) => !taken.has(p.property))
    return list.slice(0, 6)
  }, [query, taken])

  const errors = {
    name: name.trim().split(/\s+/).filter(Boolean).length < 2 && 'Enter first and last name',
    phone: !phoneOk(phone) && 'Enter an 11-digit Nigerian mobile number',
    email: email.trim() !== '' && !/^\S+@\S+\.\S+$/.test(email.trim()) && 'Check the email address',
    property: !property && 'Choose the property this user lives at',
  }
  const valid = !errors.name && !errors.phone && !errors.email && !errors.property

  const reset = () => {
    setName('')
    setPhone('')
    setEmail('')
    setQuery('')
    setProperty(null)
    setTouched(false)
  }
  const close = () => {
    reset()
    onClose()
  }
  const save = () => {
    setTouched(true)
    if (!valid || !property) return
    const u = addUser({ name: name.trim().replace(/\s+/g, ' '), phone: formatPhone(phone), email: email.trim() || null, property: property.property, zoneId: property.zoneId, position: property.position })
    reset()
    onCreated(u)
  }

  return (
    <Drawer
      open={open}
      onClose={close}
      title="New user"
      subtitle="A resident linked to one property. They see its schedule and can send reports."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button onClick={save}>
            <Check className="size-4" strokeWidth={2.5} />
            Create user
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Full name" error={touched && errors.name}>
          <input className={inputCls} placeholder="e.g. Amina Yusuf" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Phone number" error={touched && errors.phone}>
          <input className={inputCls} inputMode="tel" placeholder="0803 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => setPhone(formatPhone(phone))} />
        </Field>
        <Field label="Email" hint="Optional" error={touched && errors.email}>
          <input className={inputCls} type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Property" error={touched && errors.property}>
          {property ? (
            <div className="flex items-center gap-3 rounded-2xl border border-brand bg-brand-50 p-3">
              <span className="grid size-10 place-items-center rounded-xl bg-surface text-brand">
                <Building2 className="size-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">{property.property}</span>
                <span className="block text-[12px] text-ink-2">
                  {zoneName(property.zoneId)}
                  {taken.has(property.property) && ` · already has ${taken.get(property.property)}`}
                </span>
              </span>
              <button type="button" onClick={() => setProperty(null)} className="text-[13px] font-semibold text-brand hover:underline">
                Change
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-line">
              <span className="flex items-center gap-2 border-b border-line px-4">
                <Search className="size-4 text-ink-3" />
                <input className="h-11 w-full bg-transparent text-[14px] outline-none placeholder:text-ink-3" placeholder="Search address or zone…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </span>
              <ul className="max-h-[220px] overflow-y-auto p-1.5">
                {!query && <li className="px-2.5 pt-1 pb-1.5 text-[12px] text-ink-3">Properties without a user</li>}
                {matches.map((p) => (
                  <li key={p.property}>
                    <button type="button" onClick={() => setProperty(p)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-sunken">
                      <MapPin className="size-4 shrink-0 text-ink-3" />
                      <span className="min-w-0 flex-1 truncate text-[14px]">{p.property}</span>
                      <span className="shrink-0 text-[12px] text-ink-2">{taken.has(p.property) ? 'Has a user' : zoneName(p.zoneId)}</span>
                    </button>
                  </li>
                ))}
                {matches.length === 0 && <li className="px-3 py-2 text-[13px] text-ink-2">No property matches “{query}”. Register it by creating a bin first.</li>}
              </ul>
            </div>
          )}
        </Field>
        <div className="flex items-start gap-3 rounded-2xl bg-sunken p-3.5 text-[13px] text-ink-2">
          <Smartphone className="mt-0.5 size-4 shrink-0 text-ink-3" />
          <span>The user is created as Invited. How residents sign in (SMS, WhatsApp or email) is still to be decided, so no invite is sent from the prototype.</span>
        </div>
      </div>
    </Drawer>
  )
}

/* ---------------- Page ---------------- */
export function Users() {
  const users = useUsers()
  const removed = useAllUsers().filter((u) => u.removed)
  const requests = useRequests()
  const bins = useBins()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [quick, setQuick] = useState<Quick>(() => (params.get('requests') === '1' ? 'requests' : 'all'))
  const [query, setQuery] = useState('')
  // LGA → zone → area filter (same structure as the live map); ?zone= may be an area or zone id
  const place = usePlaceFilter(params.get('zone'))
  const [page, setPage] = useState(0)
  const [creating, setCreating] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const pending = requests.filter((r) => r.status === 'pending')
  const pendingBy = useMemo(() => new Set(pending.map((r) => r.userId)), [pending])
  const binCount = useMemo(() => {
    const m = new Map<string, number>()
    bins.forEach((b) => m.set(b.property, (m.get(b.property) ?? 0) + 1))
    return m
  }, [bins])

  const counts = {
    all: users.length,
    active: users.filter((u) => u.status === 'active').length,
    invited: users.filter((u) => u.status === 'invited').length,
    requests: pending.length,
  }
  const withoutUser = knownProperties.length - new Set(users.map((u) => u.property)).size

  const filtered = users.filter((u) => {
    if (quick === 'active' && u.status !== 'active') return false
    if (quick === 'invited' && u.status !== 'invited') return false
    if (quick === 'requests' && !pendingBy.has(u.id)) return false
    if (!place.matches(u.zoneId)) return false
    const q = query.trim().toLowerCase()
    if (q && ![u.name, u.phone, u.email ?? '', u.property, zoneName(u.zoneId)].some((s) => s.toLowerCase().includes(q))) return false
    return true
  })
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  const anyFilter = quick !== 'all' || query || place.any
  const setQ = (q: Quick) => (setQuick(quick === q ? 'all' : q), setPage(0))

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">Residents</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            Users <span className="text-ink-3">{users.length}</span>
          </h1>
        </div>
        <Button variant="accent" onClick={() => setCreating(true)}>
          <Plus className="size-[18px]" strokeWidth={2.25} />
          New user
        </Button>
      </div>

      {/* Requests waiting for a decision */}
      {pending.length > 0 && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-accent-50 text-accent-dark">
                <CalendarClock className="size-5" strokeWidth={1.75} />
              </span>
              <div>
                <h2 className="text-[16px] font-semibold">
                  {pending.length} schedule change {pending.length === 1 ? 'request' : 'requests'} waiting
                </h2>
                <p className="text-[13px] text-ink-2">Residents asked for different pickup days. Approve or decline on their page.</p>
              </div>
            </div>
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2">
            {pending.map((r) => {
              const u = users.find((x) => x.id === r.userId)!
              return (
                <li key={r.id}>
                  <Link to={`/users/${u.id}`} className="flex items-center gap-3 rounded-2xl border border-line p-3 transition-colors hover:bg-sunken">
                    <Avatar initials={u.initials} index={users.indexOf(u)} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{u.name}</span>
                      <span className="block truncate text-[12px] text-ink-2">
                        {r.from} <ArrowRight className="inline size-3" /> <span className="font-semibold text-ink">{r.to}</span> · {r.requested}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-brand px-3 py-1.5 text-[12px] font-semibold text-white">Review</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <SummaryCard icon={UsersRound} label="Users" value={counts.all} hint={`${withoutUser} properties have no user yet`} active={quick === 'all'} onClick={() => setQ('all')} />
        <SummaryCard icon={Smartphone} label="Active" value={counts.active} hint="Have used the app" active={quick === 'active'} onClick={() => setQ('active')} />
        <SummaryCard icon={MailQuestion} label="Invited" value={counts.invited} hint="Not signed in yet" active={quick === 'invited'} onClick={() => setQ('invited')} />
        <SummaryCard icon={CalendarClock} label="Requests" value={counts.requests} hint="Schedule changes to review" active={quick === 'requests'} onClick={() => setQ('requests')} />
      </div>

      <Card className="p-3 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 px-1 pb-4">
          <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-full max-sm:basis-full border border-transparent bg-sunken px-4 transition-colors focus-within:border-brand/30 focus-within:bg-surface sm:max-w-[340px]">
            <Search className="size-4 text-ink-3" />
            <input type="search" value={query} onChange={(e) => (setQuery(e.target.value), setPage(0))} placeholder="Search name, phone, property…" className="w-full bg-transparent text-[13px] outline-none placeholder:text-ink-3" />
          </label>
          <PlaceFilterSelects f={place} selectCls={selectCls} onChange={() => setPage(0)} />
          {anyFilter && (
            <button type="button" onClick={() => (setQuick('all'), setQuery(''), place.reset(), setPage(0))} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
              <X className="size-4" />
              Clear
            </button>
          )}
          <span className="ml-auto text-[13px] text-ink-2">{filtered.length} {filtered.length === 1 ? 'user' : 'users'}</span>
        </div>

        <div className="overflow-x-auto swas-scroll">
          <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr className="text-[12px] text-ink-2">
                <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">User</th>
                <th className="bg-sunken px-3 py-3 font-medium">Property</th>
                <th className="bg-sunken px-3 py-3 text-right font-medium">Bins</th>
                <th className="bg-sunken px-3 py-3 font-medium">Pickup schedule</th>
                <th className="bg-sunken px-3 py-3 font-medium">Last active</th>
                <th className="rounded-r-2xl bg-sunken px-3 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="group cursor-pointer" onClick={() => navigate(`/users/${u.id}`)}>
                  <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                    <div className="flex items-center gap-3">
                      <Avatar initials={u.initials} index={users.indexOf(u)} size={38} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-semibold">
                          <Link to={`/users/${u.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                            {u.name}
                          </Link>
                          {u.createdAt > 1e12 && <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-dark">New</span>}
                        </div>
                        <div className="text-[12px] text-ink-2">{u.phone}</div>
                      </div>
                    </div>
                  </td>
                  <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                    <div className="font-medium">{u.property}</div>
                    <div className="text-[12px] text-ink-2">{zoneName(u.zoneId)}</div>
                  </td>
                  <td className="border-b border-line px-3 py-3 text-right font-semibold tabular-nums group-hover:bg-sunken">{binCount.get(u.property) ?? 0}</td>
                  <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                    <div className="flex items-center gap-2">
                      {u.schedule}
                      {pendingBy.has(u.id) && <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-dark">Change requested</span>}
                    </div>
                  </td>
                  <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">{u.lastActive ?? 'Never'}</td>
                  <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                    {u.status === 'active' ? <StatusChip tone="good">Active</StatusChip> : <StatusChip tone="info">Invited</StatusChip>}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[13px] text-ink-2">
                    No users match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between gap-3 px-1 pt-4 text-[13px] text-ink-2">
            <span>
              {current * PAGE_SIZE + 1}–{Math.min(filtered.length, (current + 1) * PAGE_SIZE)} of {filtered.length}
            </span>
            <div className="flex gap-2">
              <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)} className="grid size-9 place-items-center rounded-full border border-line disabled:opacity-40 enabled:hover:bg-sunken">
                <ChevronLeft className="size-4" />
              </button>
              <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-9 place-items-center rounded-full border border-line disabled:opacity-40 enabled:hover:bg-sunken">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </Card>

      <NewUserDrawer
        open={creating}
        users={users}
        onClose={() => setCreating(false)}
        onCreated={(u) => {
          setCreating(false)
          // Clear filters so the new user (sorted first) is visible
          setQuick('all')
          setQuery('')
          place.reset()
          setPage(0)
          setToast(`${u.name} added as Invited`)
        }}
      />
      <OutOfServiceList title="Removed residents" items={removed.map((u) => ({ id: u.id, to: `/users/${u.id}`, label: `${u.name} · ${u.property}`, sub: `Removed ${u.removed!.date} · ${u.removed!.reason}` }))} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
