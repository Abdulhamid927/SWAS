/* ------------------------------------------------------------------
   Contractors: the companies collectors work for. Each collector
   belongs to at most one. The scorecard adds up their collectors'
   work for any dates: pickups due, collected and missed on their
   rounds, GPS-verified scans, and reports. Contractors don't sign in;
   download the scorecard and send it to them.
------------------------------------------------------------------- */
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, Building2, Download, Pencil, Plus, Phone, Mail, UserRound, X, Power } from 'lucide-react'
import { Card, CardHeader, StatusChip, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { api, apiUrl, useApi, ApiError, type Collector } from '../api'
import { PageHeader, PilotGate, Loading, ErrorLine, Empty, Table, RowLink, Tile, pct, ago, todayLocal, addDays } from '../ui'
import { DailyChart } from './Summary'
import { useRole } from '../../auth/auth'

export interface Scorecard {
  collectors: number
  households: number
  bins: number
  registered: number
  due: number
  collected: number
  missed: number
  rate: number | null
  verified: number
  unverified: number
  notCollected: number
  verifiedRate: number | null
  reports: number
  reportsResolved: number
  avgResolveHours: number | null
  /** Residents' disputes the office upheld against these collectors (counts only) */
  upheldDisputes: number
  /** Residents' "Problem with the collector" reports about them (counts only) */
  residentComplaints: number
}
interface Contractor {
  id: string
  name: string
  contact_name: string | null
  phone: string | null
  email: string | null
  notes: string | null
  active: boolean
}
interface ListData {
  from: string
  to: string
  contractors: (Contractor & { stats: Scorecard })[]
  unassigned: Scorecard
}
interface DetailData {
  from: string
  to: string
  contractor: Contractor
  stats: Scorecard
  collectors: { id: string; code: string; name: string; active: boolean; last_sync_at: string | null; stats: Scorecard }[]
  series: { date: string; due: number; collected: number; missed: number }[]
}

/* ---------------- shared: the date range, kept in the address so links keep it ---------------- */
function useRange() {
  const [params, setParams] = useSearchParams()
  const today = todayLocal()
  const from = params.get('from') ?? addDays(today, -29)
  const to = params.get('to') ?? today
  const set = (f: string, t: string) => {
    const p = new URLSearchParams(params)
    p.set('from', f)
    p.set('to', t)
    setParams(p, { replace: true })
  }
  return { from, to, today, set, qs: `from=${from}&to=${to}` }
}

function RangeBar({ r }: { r: ReturnType<typeof useRange> }) {
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-2 p-4">
      <label className="flex items-center gap-2 text-[13px] text-ink-2">
        From
        <input type="date" value={r.from} max={r.to} onChange={(e) => e.target.value && r.set(e.target.value, r.to)} className="h-10 rounded-full bg-sunken px-3 text-[13px] text-ink outline-none" />
      </label>
      <label className="flex items-center gap-2 text-[13px] text-ink-2">
        to
        <input type="date" value={r.to} min={r.from} max={r.today} onChange={(e) => e.target.value && r.set(r.from, e.target.value)} className="h-10 rounded-full bg-sunken px-3 text-[13px] text-ink outline-none" />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {[7, 30, 90].map((d) => {
          const on = r.to === r.today && r.from === addDays(r.today, -(d - 1))
          return (
            <button key={d} type="button" onClick={() => r.set(addDays(r.today, -(d - 1)), r.today)} className={cx('h-9 rounded-full border px-3 text-[12px] font-semibold', on ? 'border-brand bg-brand-50 text-brand' : 'border-line text-ink-2 hover:border-brand hover:text-brand')}>
              Last {d} days
            </button>
          )
        })}
      </div>
    </Card>
  )
}

/** Collection rate with a plain-words tone: 90%+ good, 75%+ fair, below that needs attention */
function Rate({ v, big }: { v: number | null; big?: boolean }) {
  if (v == null) return <span className="text-ink-3">No pickups due</span>
  const tone = v >= 0.9 ? 'text-good' : v >= 0.75 ? 'text-warn' : 'text-bad'
  return <span className={cx('font-semibold tabular-nums', tone, big && 'text-[22px] tracking-[-0.02em]')}>{pct(v)}</span>
}

/* ======================= list ======================= */
export function Contractors() {
  return (
    <PilotGate>
      <List />
    </PilotGate>
  )
}

function List() {
  const r = useRange()
  const { data, error, loading, reload } = useApi<ListData>(`/contractors?${r.qs}`)
  const [adding, setAdding] = useState(false)
  const canEdit = useRole() !== 'viewer'
  const navigate = useNavigate()
  const list = data?.contractors ?? []
  const loose = data?.unassigned

  return (
    <div>
      <PageHeader title="Contractors" subtitle="The companies your collectors work for, and how each one is doing. Contractors don’t sign in: download a scorecard and send it to them.">
        <a href={apiUrl(`/contractors?${r.qs}&format=csv`)} download className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-[14px] font-semibold hover:bg-sunken">
          <Download className="size-4" /> Compare all (CSV)
        </a>
        {canEdit && (
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add contractor
          </Button>
        )}
      </PageHeader>
      <RangeBar r={r} />
      <ErrorLine error={error} onRetry={reload} />
      {loading && !data ? (
        <Loading />
      ) : data && !list.length ? (
        <Card>
          <Empty title="No contractors yet">Add the companies your collectors work for, then link each collector to theirs from the collector’s page. Each contractor gets a scorecard you can download.</Empty>
        </Card>
      ) : (
        data && (
          <Card>
            <Table head={['Contractor', 'Collectors', 'Households', 'Collection rate', 'Missed', 'GPS verified', 'Reports closed', 'Upheld disputes', 'Resident complaints', '']}>
              {list.map((c) => (
                <tr key={c.id} className={cx(!c.active && 'text-ink-2')}>
                  <td className="whitespace-nowrap">
                    <RowLink to={`/contractors/${c.id}?${r.qs}`}>{c.name}</RowLink>
                    <p className="text-[12px] text-ink-2">{c.active ? (c.contact_name ?? 'No contact person yet') : 'Switched off'}</p>
                  </td>
                  <td className="tabular-nums">{c.stats.collectors}</td>
                  <td className="tabular-nums">{c.stats.households}</td>
                  <td>
                    <Rate v={c.stats.rate} />
                    {c.stats.due > 0 && <span className="ml-1.5 text-[12px] text-ink-2">of {c.stats.due}</span>}
                  </td>
                  <td className={cx('tabular-nums', c.stats.missed > 0 && 'font-semibold text-bad')}>{c.stats.missed}</td>
                  <td>{pct(c.stats.verifiedRate)}</td>
                  <td className="tabular-nums">
                    {c.stats.reportsResolved} of {c.stats.reports}
                  </td>
                  <td className={cx('tabular-nums', c.stats.upheldDisputes > 0 && 'font-semibold text-bad')}>{c.stats.upheldDisputes ?? 0}</td>
                  <td className={cx('tabular-nums', c.stats.residentComplaints > 0 && 'font-semibold text-warn')}>{c.stats.residentComplaints ?? 0}</td>
                  <td className="text-right">
                    <a href={apiUrl(`/contractors/${c.id}?${r.qs}&format=csv`)} download title="Download scorecard (CSV)" aria-label={`Download ${c.name} scorecard`} className="inline-grid size-9 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink">
                      <Download className="size-4" />
                    </a>
                  </td>
                </tr>
              ))}
              {loose && loose.collectors > 0 && (
                <tr className="text-ink-2">
                  <td className="whitespace-nowrap">
                    <Link to="/collectors" className="font-semibold hover:underline">
                      No contractor
                    </Link>
                    <p className="text-[12px]">Collectors not linked to a contractor yet</p>
                  </td>
                  <td className="tabular-nums">{loose.collectors}</td>
                  <td className="tabular-nums">{loose.households}</td>
                  <td>
                    <Rate v={loose.rate} />
                  </td>
                  <td className="tabular-nums">{loose.missed}</td>
                  <td>{pct(loose.verifiedRate)}</td>
                  <td className="tabular-nums">
                    {loose.reportsResolved} of {loose.reports}
                  </td>
                  <td className="tabular-nums">{loose.upheldDisputes ?? 0}</td>
                  <td className="tabular-nums">{loose.residentComplaints ?? 0}</td>
                  <td />
                </tr>
              )}
            </Table>
          </Card>
        )
      )}
      <p className="mt-3 text-[12px] text-ink-2">Pickups count for the contractor whose collector has the household on their round now. Collection rate: pickups collected ÷ pickups due, on days that are over.</p>
      <ContractorDialog open={adding} onClose={() => setAdding(false)} onSaved={(id) => navigate(`/contractors/${id}?${r.qs}`)} />
    </div>
  )
}

/* ======================= one contractor ======================= */
export function ContractorPage() {
  return (
    <PilotGate>
      <Detail />
    </PilotGate>
  )
}

function Detail() {
  const { id = '' } = useParams()
  const r = useRange()
  const { data, error, loading, reload } = useApi<DetailData>(`/contractors/${id}?${r.qs}`)
  const cols = useApi<{ collectors: Collector[] }>('/collectors')
  const [editing, setEditing] = useState(false)
  const [linking, setLinking] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const canEdit = useRole() !== 'viewer'

  if (loading && !data) return <Loading />
  if (!data) return <ErrorLine error={error ?? new ApiError(404, 'Contractor not found.')} />
  const { contractor: k, stats: s } = data

  const toggle = async () => {
    setErr(null)
    try {
      await api(`/contractors/${k.id}/${k.active ? 'deactivate' : 'reactivate'}`, { body: {} })
      setToast(k.active ? `${k.name} switched off` : `${k.name} switched back on`)
      void reload()
    } catch (e) {
      setErr((e as ApiError).message)
    }
  }
  const unlink = async (cid: string, name: string) => {
    setErr(null)
    try {
      await api(`/collectors/${cid}/contractor`, { method: 'PUT', body: { contractorId: null } })
      setToast(`${name} is no longer linked to ${k.name}`)
      void reload()
      void cols.reload()
    } catch (e) {
      setErr((e as ApiError).message)
    }
  }

  return (
    <div>
      <Link to={`/contractors?${r.qs}`} className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Contractors
      </Link>
      <PageHeader
        title={k.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {!k.active && <StatusChip tone="idle">Switched off</StatusChip>}
            {k.contact_name && (
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-3.5" /> {k.contact_name}
              </span>
            )}
            {k.phone && (
              <a href={`tel:${k.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 hover:text-ink">
                <Phone className="size-3.5" /> {k.phone}
              </a>
            )}
            {k.email && (
              <a href={`mailto:${k.email}`} className="inline-flex items-center gap-1.5 hover:text-ink">
                <Mail className="size-3.5" /> {k.email}
              </a>
            )}
          </span>
        }
      >
        <a href={apiUrl(`/contractors/${k.id}?${r.qs}&format=csv`)} download className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-[14px] font-semibold hover:bg-sunken">
          <Download className="size-4" /> Download scorecard
        </a>
        {canEdit && (
          <>
            <Button variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Edit
            </Button>
            <Button variant="quiet" onClick={() => void toggle()}>
              <Power className="size-4" /> {k.active ? 'Switch off' : 'Switch back on'}
            </Button>
          </>
        )}
      </PageHeader>
      {k.notes && <p className="-mt-2 mb-4 max-w-[720px] text-[14px] text-ink-2">{k.notes}</p>}
      {err && <p className="mb-3 text-[13px] font-medium text-bad">{err}</p>}
      <RangeBar r={r} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <Tile tone="brand" label="Collection rate" value={s.rate == null ? '–' : pct(s.rate)} hint={s.due ? `${s.collected} of ${s.due} pickups due were collected` : 'No pickups were due on their rounds'} />
        <Tile label="Missed pickups" value={s.missed} tone={s.missed ? 'bad' : undefined} hint="Due on a day that’s over, and not scanned" />
        <Tile label="Verified by GPS" value={pct(s.verifiedRate)} hint={`${s.verified} at the bin, ${s.unverified} too far away to check`} />
        <Tile label="Reports closed" value={`${s.reportsResolved} of ${s.reports}`} hint={s.avgResolveHours != null ? `On average ${s.avgResolveHours} h to close` : 'Full, overflowing or damaged bins they reported'} />
        <Tile label="Upheld disputes" value={s.upheldDisputes ?? 0} tone={s.upheldDisputes ? 'bad' : undefined} hint="Pickups residents disputed that didn’t happen" />
        <Tile label="Resident complaints" value={s.residentComplaints ?? 0} tone={s.residentComplaints ? 'warn' : undefined} hint="“Problem with the collector” reports about them" />
      </div>

      <Card className="mt-4 p-5">
        <CardHeader title="Day by day" subtitle={`Pickups due on ${k.name}’s rounds, collected and missed`} />
        <DailyChart series={data.series} />
      </Card>

      <Card className="mt-4">
        <div className="p-5 pb-2">
          <CardHeader title="Collectors" subtitle={`${s.collectors} working · ${s.households} households and ${s.bins} bins on their rounds · ${s.registered} households registered in these dates`}>
            {canEdit && k.active && (
              <Button variant="ghost" onClick={() => setLinking(true)}>
                <Plus className="size-4" /> Link collectors
              </Button>
            )}
          </CardHeader>
        </div>
        {data.collectors.length ? (
          <Table head={['Collector', 'Households', 'Collection rate', 'Missed', 'GPS verified', 'Reports', 'Upheld disputes', 'Resident complaints', 'Last sync', '']}>
            {data.collectors.map((c) => (
              <tr key={c.id} className={cx(!c.active && 'text-ink-2')}>
                <td className="whitespace-nowrap">
                  <RowLink to={`/collectors/${c.id}`}>{c.name}</RowLink>
                  <p className="text-[12px] text-ink-2">
                    {c.code}
                    {!c.active && ', switched off'}
                  </p>
                </td>
                <td className="tabular-nums">{c.stats.households}</td>
                <td>
                  <Rate v={c.stats.rate} />
                  {c.stats.due > 0 && <span className="ml-1.5 text-[12px] text-ink-2">of {c.stats.due}</span>}
                </td>
                <td className={cx('tabular-nums', c.stats.missed > 0 && 'font-semibold text-bad')}>{c.stats.missed}</td>
                <td>{pct(c.stats.verifiedRate)}</td>
                <td className="tabular-nums">{c.stats.reports}</td>
                <td className={cx('tabular-nums', c.stats.upheldDisputes > 0 && 'font-semibold text-bad')}>{c.stats.upheldDisputes ?? 0}</td>
                <td className={cx('tabular-nums', c.stats.residentComplaints > 0 && 'font-semibold text-warn')}>{c.stats.residentComplaints ?? 0}</td>
                <td className="text-[13px] text-ink-2">{ago(c.last_sync_at)}</td>
                <td className="text-right">
                  {canEdit && (
                    <button type="button" onClick={() => void unlink(c.id, c.name)} title="Unlink from this contractor" aria-label={`Unlink ${c.name}`} className="inline-grid size-9 place-items-center rounded-full text-ink-2 hover:bg-bad-50 hover:text-bad">
                      <X className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="No collectors linked yet">{canEdit && k.active ? 'Press “Link collectors” to choose who works for this contractor.' : 'Collectors linked to this contractor show here.'}</Empty>
        )}
      </Card>

      <ContractorDialog open={editing} onClose={() => setEditing(false)} current={k} onSaved={() => (setToast('Saved'), void reload())} />
      <LinkDialog open={linking} onClose={() => setLinking(false)} contractor={k} collectors={cols.data?.collectors ?? []} onDone={(n) => (setToast(`Linked ${n} collector${n === 1 ? '' : 's'}`), void reload(), void cols.reload())} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

/* ======================= add / edit ======================= */
function ContractorDialog({ open, onClose, current, onSaved }: { open: boolean; onClose: () => void; current?: Contractor; onSaved: (id: string) => void }) {
  const blank = { name: '', contactName: '', phone: '', email: '', notes: '' }
  const [f, setF] = useState(blank)
  const [seen, setSeen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // Fill the form each time it opens
  if (open && !seen) {
    setSeen(true)
    setErr(null)
    setF(current ? { name: current.name, contactName: current.contact_name ?? '', phone: current.phone ?? '', email: current.email ?? '', notes: current.notes ?? '' } : blank)
  }
  if (!open && seen) setSeen(false)
  const put = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    if (f.name.trim().length < 2) return setErr('Type the company name.')
    setBusy(true)
    setErr(null)
    try {
      const body = { name: f.name.trim(), contactName: f.contactName.trim(), phone: f.phone.trim(), email: f.email.trim(), notes: f.notes.trim() }
      const r = current ? await api<{ contractor: Contractor }>(`/contractors/${current.id}`, { method: 'PATCH', body }) : await api<{ contractor: Contractor }>('/contractors', { body })
      onClose()
      onSaved(r.contractor?.id ?? current!.id)
    } catch (e) {
      setErr((e as ApiError).message.replace(/^(\w+): /, (_, k: string) => `${{ contactName: 'Contact person', phone: 'Phone', email: 'Email', name: 'Name', notes: 'Notes' }[k] ?? k}: `))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={current ? `Edit ${current.name}` : 'Add a contractor'}
      subtitle="Only the company name is needed. Contact details are for your team; contractors don’t get an account."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : current ? 'Save' : 'Add contractor'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Company name">
          <input value={f.name} onChange={put('name')} maxLength={100} className={inputCls} autoFocus />
        </Field>
        <Field label="Contact person">
          <input value={f.contactName} onChange={put('contactName')} maxLength={100} className={inputCls} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone">
            <input value={f.phone} onChange={put('phone')} maxLength={20} inputMode="tel" className={inputCls} />
          </Field>
          <Field label="Email">
            <input value={f.email} onChange={put('email')} maxLength={200} type="email" className={inputCls} />
          </Field>
        </div>
        <Field label="Notes" hint="For example: which areas they cover, or the contract reference">
          <textarea value={f.notes} onChange={put('notes')} maxLength={500} rows={2} className={cx(inputCls, 'h-auto py-2.5')} />
        </Field>
      </div>
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/* ======================= link collectors ======================= */
function LinkDialog({ open, onClose, contractor, collectors, onDone }: { open: boolean; onClose: () => void; contractor: Contractor; collectors: Collector[]; onDone: (n: number) => void }) {
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const options = collectors.filter((c) => c.status === 'approved' && c.contractor_id !== contractor.id)
  const toggle = (id: string) =>
    setPick((p) => {
      const next = new Set(p)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const close = () => (setPick(new Set()), setErr(null), onClose())
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      for (const id of pick) await api(`/collectors/${id}/contractor`, { method: 'PUT', body: { contractorId: contractor.id } })
      const n = pick.size
      close()
      onDone(n)
    } catch (e) {
      setErr((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={`Link collectors to ${contractor.name}`}
      subtitle="A collector works for one contractor. Choosing someone linked elsewhere moves them here."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || !pick.size}>
            {busy ? 'Linking…' : pick.size ? `Link ${pick.size}` : 'Link'}
          </Button>
        </>
      }
    >
      {options.length ? (
        <ul className="flex flex-col gap-2">
          {options.map((c) => (
            <li key={c.id}>
              <label className={cx('flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition-colors', pick.has(c.id) ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}>
                <input type="checkbox" checked={pick.has(c.id)} onChange={() => toggle(c.id)} className="size-4 accent-[var(--color-brand)]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">
                    {c.name} <span className="font-normal text-ink-2">({c.code})</span>
                  </span>
                  <span className="block text-[12px] text-ink-2">
                    {c.contractor_name ? `Now with ${c.contractor_name}` : 'No contractor'}
                    {!c.active && ' · switched off'}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-ink-2">Every collector is already linked to {contractor.name}.</p>
      )}
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/* ======================= on a collector's page ======================= */
/** Which contractor a collector works for, with a picker to change it */
export function CollectorContractor({ collector, onChanged }: { collector: Collector; onChanged: () => void }) {
  const list = useApi<ListData>('/contractors')
  const canEdit = useRole() !== 'viewer'
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const active = (list.data?.contractors ?? []).filter((c) => c.active || c.id === collector.contractor_id)
  const change = async (id: string) => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/collectors/${collector.id}/contractor`, { method: 'PUT', body: { contractorId: id || null } })
      onChanged()
    } catch (e) {
      setErr((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-[14px]">
      <Building2 className="size-4 text-ink-2" />
      <span className="text-ink-2">Contractor</span>
      {canEdit ? (
        <select value={collector.contractor_id ?? ''} disabled={busy || !list.data} onChange={(e) => void change(e.target.value)} aria-label="Contractor" className="h-9 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold outline-none focus:border-brand">
          <option value="">No contractor</option>
          {active.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.active ? '' : ' (switched off)'}
            </option>
          ))}
        </select>
      ) : (
        <span className="font-semibold">{collector.contractor_name ?? 'No contractor'}</span>
      )}
      {collector.contractor_id && (
        <Link to={`/contractors/${collector.contractor_id}`} className="text-[13px] font-semibold text-brand hover:underline">
          Scorecard
        </Link>
      )}
      {err && <span className="text-[13px] font-medium text-bad">{err}</span>}
    </div>
  )
}
