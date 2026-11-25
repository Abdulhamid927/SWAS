import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Plus, Building2, Phone, Mail, MapPin, Users, ArrowLeft, Pencil, Download, PauseCircle, PlayCircle, TriangleAlert, X, FileBadge } from 'lucide-react'
import { Card, CardHeader, Avatar, StatusChip, cx } from '../components/ui'
import { Button, Drawer, Toast } from '../components/overlay'
import { Field, inputCls } from '../components/form'
import { ReasonDialog, OutOfServiceBanner } from '../components/Lifecycle'
import { useContractors, addContractor, updateContractor, setContractorStatus, sharedPlaces, placeShort, placesText, type ContractorRecord, type ContractorInput } from '../data/contractorStore'
import { useAllCollectors, phoneOk, formatPhone, homeZone, type CollectorRecord } from '../data/collectorStore'
import { useBins, zoneName, type BinRecord } from '../data/binStore'
import { lgas, districtsIn, areasOf, zoneOfPlace } from '../data/abuja'
import { logAudit } from '../data/auditStore'

/* ------------------------------------------------------------------
   Contractors: the waste companies AEPB contracts per zone.
   Admins manage them (no contractor login, decision #1) and send each
   one its scorecard as an export.
------------------------------------------------------------------- */

/* Today's numbers for one contractor, from its working collectors' bins */
function useContractorStats(c: ContractorRecord, collectors: CollectorRecord[], bins: BinRecord[]) {
  return useMemo(() => {
    const team = collectors.filter((x) => x.contractorId === c.id)
    const working = team.filter((x) => !x.inactive)
    const ids = new Set(working.map((x) => x.id))
    const mine = bins.filter((b) => b.collectorId && ids.has(b.collectorId))
    const done = mine.filter((b) => b.status === 'collected' || b.status === 'unverified').length
    const missed = mine.filter((b) => b.status === 'missed').length
    const due = done + missed
    return { team, working, bins: mine, done, missed, completion: due ? (done / due) * 100 : null }
  }, [c.id, collectors, bins])
}

/* Seven small bars: completion over the last week */
function Trend({ values }: { values: number[] }) {
  if (!values.length) return <span className="text-[12px] text-ink-3">No history yet</span>
  const min = Math.min(...values) - 4
  const max = Math.max(...values)
  return (
    <span className="flex h-8 items-end gap-1" aria-label={`Completion last 7 days: ${values.join(', ')}%`}>
      {values.map((v, i) => (
        <span key={i} className={cx('w-2 rounded-full', v < 85 ? 'bg-bad/70' : i === values.length - 1 ? 'bg-brand' : 'bg-brand/35')} style={{ height: `${20 + ((v - min) / (max - min || 1)) * 80}%` }} />
      ))}
    </span>
  )
}

/* CSV scorecard for one contractor (generated in the browser) */
function exportScorecard(c: ContractorRecord, team: CollectorRecord[], bins: BinRecord[]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const rows = team.map((x) => {
    const mine = bins.filter((b) => b.collectorId === x.id)
    const done = mine.filter((b) => b.status === 'collected' || b.status === 'unverified').length
    const missed = mine.filter((b) => b.status === 'missed').length
    const unverified = mine.filter((b) => b.status === 'unverified').length
    return [x.name, x.staffId, zoneName(x.zoneId), x.inactive ? 'Deactivated' : 'Working', mine.length, done, missed, unverified, done + missed ? Math.round((done / (done + missed)) * 100) + '%' : '–']
  })
  const lines = [
    [`SWAS scorecard · ${c.name} · ${new Date().toLocaleDateString('en-GB')}`].map(esc).join(','),
    [`Zones: ${placesText(c.zoneIds)}`].map(esc).join(','),
    '',
    ['Collector', 'Staff ID', 'Area', 'Status', 'Bins', 'Collected today', 'Missed', 'GPS unverified', 'Completion'].map(esc).join(','),
    ...rows.map((r) => r.map(esc).join(',')),
  ]
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `scorecard-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
  logAudit('contractors', 'Exported scorecard', c.name, { link: `/contractors/${c.id}`, detail: `${team.length} collectors` })
}

/* ---------------- zones picker: LGA, then its zones (and areas) ---------------- */
function ZoneChecklist({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [lga, setLga] = useState(() => (value[0] ? zoneOfPlace(value[0])?.lgaId : null) ?? 'amac')
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  return (
    <div className="flex flex-col gap-3">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <span key={id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pr-1 pl-3 text-[12px] font-semibold text-brand">
              {placeShort(id)}
              <button type="button" aria-label={`Remove ${placeShort(id)}`} onClick={() => toggle(id)} className="grid size-5 place-items-center rounded-full hover:bg-brand/10">
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <select aria-label="LGA" className={inputCls} value={lga} onChange={(e) => setLga(e.target.value)}>
        {lgas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <div className="max-h-[220px] overflow-y-auto rounded-2xl border border-line p-2">
        {districtsIn(lga).map((d) => {
          const areas = areasOf(d)
          const box = (id: string, label: string, sub?: string) => (
            <label key={id} className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-[14px] hover:bg-sunken">
              <input type="checkbox" className="size-4 accent-[#063B19]" checked={value.includes(id)} onChange={() => toggle(id)} />
              <span className="flex-1">{label}</span>
              {sub && <span className="text-[11px] text-ink-3">{sub}</span>}
            </label>
          )
          return areas.length ? (
            <div key={d.id} className="py-1">
              <p className="px-2 pt-1 pb-1 text-[11px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{d.name} · by area</p>
              {areas.map((a) => box(a.id, a.name))}
            </div>
          ) : (
            box(d.id, d.name, 'Whole zone · not live yet')
          )
        })}
      </div>
    </div>
  )
}

/* ---------------- add / edit form ---------------- */
function ContractorForm({ c, onClose, onSaved }: { c: ContractorRecord | null; onClose: () => void; onSaved: (id: string, msg: string) => void }) {
  const [f, setF] = useState<ContractorInput>(() => (c ? { name: c.name, rc: c.rc, contact: c.contact, phone: c.phone, email: c.email, zoneIds: c.zoneIds } : { name: '', rc: '', contact: '', phone: '', email: '', zoneIds: [] }))
  const [touched, setTouched] = useState(false)
  const set = <K extends keyof ContractorInput>(k: K, v: ContractorInput[K]) => setF((x) => ({ ...x, [k]: v }))
  const errors = {
    name: f.name.trim().length < 3 && 'Enter the company name',
    rc: !/^(RC\s?)?\d{5,8}$/i.test(f.rc.trim()) && 'Enter the CAC number, e.g. RC 1184032',
    contact: f.contact.trim().split(/\s+/).filter(Boolean).length < 2 && 'Enter first and last name',
    phone: !phoneOk(f.phone) && 'Enter an 11-digit Nigerian mobile number',
    email: !/^\S+@\S+\.\S+$/.test(f.email.trim()) && 'Check the email address',
    zones: !f.zoneIds.length && 'Choose at least one zone or area',
  }
  const shared = sharedPlaces(c?.id ?? null, f.zoneIds)
  const save = () => {
    setTouched(true)
    if (Object.values(errors).some(Boolean)) return
    const clean: ContractorInput = { ...f, name: f.name.trim(), rc: f.rc.trim().toUpperCase().replace(/^(RC)?\s*/, 'RC '), contact: f.contact.trim(), phone: formatPhone(f.phone), email: f.email.trim() }
    if (c) {
      updateContractor(c.id, clean)
      onSaved(c.id, 'Contractor updated')
    } else onSaved(addContractor(clean), `${clean.name} added`)
  }
  const err = (k: keyof typeof errors) => touched && errors[k]
  return (
    <Drawer
      open
      onClose={onClose}
      title={c ? `Edit ${c.name}` : 'Add contractor'}
      subtitle="Contractors don’t sign in. You manage them here and send them scorecards."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={c ? 'primary' : 'accent'} onClick={save}>
            {c ? 'Save changes' : 'Add contractor'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Company name" error={err('name')}>
          <input className={inputCls} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. GreenWay Waste Ltd" />
        </Field>
        <Field label="CAC registration number" error={err('rc')}>
          <input className={inputCls} value={f.rc} onChange={(e) => set('rc', e.target.value)} placeholder="RC 1184032" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Contact person" error={err('contact')}>
            <input className={inputCls} value={f.contact} onChange={(e) => set('contact', e.target.value)} />
          </Field>
          <Field label="Phone" error={err('phone')}>
            <input className={inputCls} inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} onBlur={() => set('phone', formatPhone(f.phone))} />
          </Field>
        </div>
        <Field label="Email for scorecards" error={err('email')}>
          <input className={inputCls} type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Zones served</span>
          <ZoneChecklist value={f.zoneIds} onChange={(v) => set('zoneIds', v)} />
          {err('zones') && <span className="text-[12px] font-medium text-bad">{errors.zones}</span>}
          {shared.length > 0 && (
            <p className="flex items-start gap-2 rounded-2xl bg-warn-50 p-3 text-[12px]">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warn" />
              <span>
                Already served by another contractor: {shared.map((s) => `${placeShort(s.place)} (${s.by})`).join(', ')}. That’s allowed, but each collector still only works their own route area.
              </span>
            </p>
          )}
        </div>
      </div>
    </Drawer>
  )
}

/* ---------------- list ---------------- */
function ContractorCard({ c, collectors, bins }: { c: ContractorRecord; collectors: CollectorRecord[]; bins: BinRecord[] }) {
  const s = useContractorStats(c, collectors, bins)
  return (
    <Link to={`/contractors/${c.id}`} className="group flex flex-col gap-4 rounded-card bg-surface p-5 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-pop">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand">
          <Building2 className="size-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold group-hover:text-brand">{c.name}</p>
          <p className="truncate text-[12px] text-ink-2">{placesText(c.zoneIds)}</p>
        </div>
        {c.status === 'suspended' && <StatusChip tone="bad">Suspended</StatusChip>}
      </div>
      <div className="grid grid-cols-3 gap-2 text-[12px] text-ink-2">
        <span>
          <span className="block text-[22px] leading-tight font-semibold text-ink tabular-nums">{s.working.length}</span>collectors
        </span>
        <span>
          <span className="block text-[22px] leading-tight font-semibold text-ink tabular-nums">{s.bins.length}</span>bins
        </span>
        <span>
          <span className={cx('block text-[22px] leading-tight font-semibold tabular-nums', s.completion !== null && s.completion < 85 ? 'text-bad' : 'text-ink')}>{s.completion === null ? '–' : `${Math.round(s.completion)}%`}</span>
          today
        </span>
      </div>
      <div className="flex items-end justify-between gap-3 border-t border-line pt-3 text-[12px] text-ink-2">
        <span className="min-w-0 truncate">
          {c.contact} · {c.phone}
        </span>
        <Trend values={c.trend} />
      </div>
    </Link>
  )
}

export function Contractors() {
  const list = useContractors()
  const collectors = useAllCollectors()
  const bins = useBins()
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">Partners</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            Contractors <span className="text-ink-3">{list.length}</span>
          </h1>
          <p className="mt-1 text-[14px] text-ink-2">The waste companies AEPB contracts in each zone. They don’t sign in; you send them their scorecard.</p>
        </div>
        <Button variant="accent" onClick={() => setAdding(true)}>
          <Plus className="size-[18px]" strokeWidth={2.25} />
          Add contractor
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((c) => (
          <ContractorCard key={c.id} c={c} collectors={collectors} bins={bins} />
        ))}
      </div>
      {adding && <ContractorForm c={null} onClose={() => setAdding(false)} onSaved={(_, msg) => (setAdding(false), setToast(msg))} />}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

/* ---------------- detail ---------------- */
export function ContractorDetail() {
  const { id } = useParams()
  const list = useContractors()
  const collectors = useAllCollectors()
  const bins = useBins()
  const [editing, setEditing] = useState(false)
  const [suspending, setSuspending] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const c = list.find((x) => x.id === id)
  const s = useContractorStats(c ?? list[0], collectors, bins)

  if (!c) {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <h1 className="text-[22px] font-semibold">Contractor not found</h1>
        <p className="mt-2 text-[14px] text-ink-2">It may have been added in an earlier session. Prototype data resets when the page reloads.</p>
        <Link to="/contractors" className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-white">
          <ArrowLeft className="size-4" />
          Back to contractors
        </Link>
      </Card>
    )
  }

  const kpis = [
    { label: 'Working collectors', value: String(s.working.length), sub: s.team.length > s.working.length ? `${s.team.length - s.working.length} deactivated` : 'All active' },
    { label: 'Bins', value: String(s.bins.length), sub: `Across ${c.zoneIds.length} ${c.zoneIds.length === 1 ? 'zone' : 'zones'}` },
    { label: 'Completion today', value: s.completion === null ? '–' : `${Math.round(s.completion)}%`, sub: 'Target 90%', bad: s.completion !== null && s.completion < 85 },
    { label: 'Missed today', value: String(s.missed), sub: s.missed ? 'Needs follow-up' : 'None', bad: s.missed > 0 },
  ]

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div>
        <Link to="/contractors" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" />
          Contractors
        </Link>
      </div>

      <Card className="flex flex-wrap items-center gap-5 p-6">
        <span className="grid size-[72px] shrink-0 place-items-center rounded-[22px] bg-brand-50 text-brand">
          <Building2 className="size-8" strokeWidth={1.5} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">{c.name}</h1>
            {c.status === 'suspended' ? <StatusChip tone="bad">Suspended</StatusChip> : <StatusChip tone="good">Active</StatusChip>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
            <span className="inline-flex items-center gap-1.5"><FileBadge className="size-4" />{c.rc}</span>
            <span className="inline-flex items-center gap-1.5"><Users className="size-4" />{c.contact}</span>
            <span className="inline-flex items-center gap-1.5"><Phone className="size-4" />{c.phone}</span>
            <span className="inline-flex items-center gap-1.5"><Mail className="size-4" />{c.email}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.status === 'active' ? (
            <Button variant="quiet" onClick={() => setSuspending(true)}>
              <PauseCircle className="size-4" />
              Suspend
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => (setContractorStatus(c.id, 'active'), setToast(`${c.name} reinstated`))}>
              <PlayCircle className="size-4" />
              Reinstate
            </Button>
          )}
          <Button variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
            Edit
          </Button>
          <Button onClick={() => (exportScorecard(c, s.team, bins), setToast('Scorecard downloaded'))}>
            <Download className="size-4" />
            Export scorecard
          </Button>
        </div>
      </Card>

      {c.status === 'suspended' && (
        <OutOfServiceBanner
          icon={PauseCircle}
          title="Suspended"
          text="Their collectors keep working their routes so residents aren’t affected, but no new collectors or zones can be added for this contractor until it’s reinstated."
        />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="p-5">
            <p className="text-[13px] font-medium text-ink-2">{k.label}</p>
            <p className={cx('mt-2 text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums', k.bad && 'text-bad')}>{k.value}</p>
            <p className="mt-2 text-[12px] text-ink-2">{k.sub}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-4">
          <CardHeader title="Zones served" subtitle="Collectors work only inside their own route area" />
          <ul className="mt-4 flex flex-col gap-2">
            {c.zoneIds.map((z) => {
              const d = zoneOfPlace(z)
              const here = s.working.filter((x) => x.zoneId === z || homeZone(x).id === z)
              return (
                <li key={z} className="flex items-center gap-3 rounded-2xl bg-sunken px-3 py-2.5 text-[13px]">
                  <MapPin className="size-4 shrink-0 text-brand" />
                  <span className="flex-1">
                    <span className="font-semibold">{placeShort(z)}</span>
                    {d && d.id !== z && <span className="text-ink-2"> · {d.name}</span>}
                  </span>
                  <span className="text-[12px] text-ink-2">{here.length} collectors</span>
                </li>
              )
            })}
          </ul>
          <div className="mt-5 border-t border-line pt-4">
            <p className="text-[12px] font-medium text-ink-2">Completion, last 7 days</p>
            <div className="mt-2">
              <Trend values={c.trend} />
            </div>
          </div>
        </Card>

        <Card className="p-3 sm:p-5 lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-3 px-1 pb-4">
            <CardHeader title="Collectors" subtitle={`${s.team.length} on this contractor’s team`} />
            {c.status === 'active' && (
              <Link to="/collectors/new" className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-[13px] font-semibold hover:bg-sunken">
                <Plus className="size-4" />
                New collector
              </Link>
            )}
          </div>
          {s.team.length === 0 ? (
            <p className="rounded-2xl bg-sunken p-5 text-[13px] text-ink-2">No collectors yet. Add one and choose {c.name} as their contractor.</p>
          ) : (
            <div className="swas-scroll overflow-x-auto">
              <table className="w-full min-w-[560px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="text-[12px] text-ink-2">
                    <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">Collector</th>
                    <th className="bg-sunken px-3 py-3 font-medium">Area</th>
                    <th className="bg-sunken px-3 py-3 font-medium">Bins</th>
                    <th className="bg-sunken px-3 py-3 font-medium">Today</th>
                    <th className="rounded-r-2xl bg-sunken px-3 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {s.team.map((x, i) => {
                    const mine = bins.filter((b) => b.collectorId === x.id)
                    const done = mine.filter((b) => b.status === 'collected' || b.status === 'unverified').length
                    const missed = mine.filter((b) => b.status === 'missed').length
                    return (
                      <tr key={x.id} className={cx('group', x.inactive && 'opacity-60')}>
                        <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                          <Link to={`/collectors/${x.id}`} className="flex items-center gap-2.5 font-semibold hover:text-brand">
                            <Avatar initials={x.initials} index={i} size={28} />
                            {x.name}
                          </Link>
                        </td>
                        <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">{zoneName(x.zoneId)}</td>
                        <td className="border-b border-line px-3 py-3 tabular-nums group-hover:bg-sunken">{mine.length}</td>
                        <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">
                          {done} collected{missed > 0 && <span className="font-semibold text-bad"> · {missed} missed</span>}
                        </td>
                        <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                          {x.inactive ? <StatusChip tone="idle">Deactivated</StatusChip> : x.onDuty ? <StatusChip tone="good">On duty</StatusChip> : <StatusChip tone="idle">Off today</StatusChip>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {editing && <ContractorForm c={c} onClose={() => setEditing(false)} onSaved={(_, msg) => (setEditing(false), setToast(msg))} />}
      {suspending && (
        <ReasonDialog
          title={`Suspend ${c.name}?`}
          subtitle="Their collectors keep working so residents aren’t affected. You can’t add collectors or zones for them until they’re reinstated."
          reasons={['Missed performance targets', 'Contract under review', 'Licence or permit expired', 'Payment dispute']}
          confirmLabel="Suspend contractor"
          onClose={() => setSuspending(false)}
          onConfirm={(reason) => {
            setContractorStatus(c.id, 'suspended', reason)
            setSuspending(false)
            setToast(`${c.name} suspended`)
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
