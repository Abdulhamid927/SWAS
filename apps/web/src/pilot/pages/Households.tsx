/* Households registered in the field, and one household's full record:
   residents with their consent, collection days, bins, photos, pickups,
   and the data-protection actions (export, erase on request). */
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, Building2, Download, ShieldOff, Copy, MapPin, CircleCheck, ImageOff, GitMerge, Plus, Route, X, Pencil, QrCode, Archive, LocateFixed, PackageCheck, Mail, Send } from 'lucide-react'
import { useRole } from '../../auth/auth'
import { AddBinDialog, AddHouseholdDrawer, AssignDialog, DeliverDialog, EMAIL_RE, EditBinDialog, LabelDialog, RetireBinDialog } from './BinTools'
import { Card, CardHeader, StatusChip, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls, pillSelectCls } from '../../components/form'
import { api, apiUrl, useApi, ApiError, type Area, type Bin, type Collector, type HouseholdDetail, type HouseholdRow, type Resident, type ResidentAccount } from '../api'
import { PageHeader, PilotGate, Loading, ErrorLine, Empty, Table, RowLink, fmtDate, fmtDateTime, ago, daysLabel, DAY_SHORT, RESULT_LABEL, RESULT_TONE } from '../ui'
import { PilotMap } from '../PilotMap'
import { Face, RemovePictureButton } from '../pictures'
import { KindDialog, SameAddressCard, UnitsCard } from './Units'

export function Households() {
  return (
    <PilotGate>
      <List />
    </PilotGate>
  )
}

/* Quick filters (the Overview's "Needs attention" cards link here with ?quick=) */
type Quick = '' | 'duplicates' | 'noround' | 'noarea' | 'nodays'
const QUICK: { k: Quick; label: string }[] = [
  { k: '', label: 'All' },
  { k: 'duplicates', label: 'Possible duplicates' },
  { k: 'noround', label: 'Not on a round' },
  { k: 'noarea', label: 'Outside any area' },
  { k: 'nodays', label: 'No collection days' },
]
const QUICK_TEST: Record<Quick, ((h: HouseholdRow) => boolean) | undefined> = {
  '': undefined,
  duplicates: (h) => !!h.possible_duplicate_of,
  noround: (h) => !h.collector_id,
  noarea: (h) => !h.area_id,
  nodays: (h) => !h.collection_days?.length,
}

function List() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const area = params.get('area') ?? ''
  const [text, setText] = useState(q)
  const [lastQ, setLastQ] = useState(q)
  if (q !== lastQ) {
    setLastQ(q)
    setText(q)
  }
  const query = new URLSearchParams()
  if (q) query.set('q', q)
  if (area) query.set('area', area)
  const { data, error, loading, reload } = useApi<{ households: HouseholdRow[] }>(`/households?${query}`, { pollMs: 60_000 })
  const areas = useApi<{ areas: Area[] }>('/areas')
  const quick = (params.get('quick') ?? '') as Quick
  const all = data?.households ?? []
  // Household or resident on an estate (both are listed here)
  const kind = params.get('kind') ?? ''
  const rows = all.filter(QUICK_TEST[quick] ?? (() => true)).filter((h) => !kind || h.kind === kind)
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }
  const navigate = useNavigate()
  const canEdit = useRole() !== 'viewer'
  const [adding, setAdding] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  // Ticked households, kept while filters change; only the ones still listed count
  const [sel, setSel] = useState<Set<string>>(new Set())
  const picked = rows.filter((h) => sel.has(h.id))
  const allSel = rows.length > 0 && rows.every((h) => sel.has(h.id))
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <div>
      <PageHeader title="Households" subtitle="Registered by collectors in the field, or added here from the office, with the resident’s consent.">
        {canEdit && (
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add household
          </Button>
        )}
      </PageHeader>
      <ErrorLine error={error} onRetry={reload} />
      <Card>
        <form
          className="flex flex-wrap items-center gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault()
            set('q', text.trim())
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search address, resident or phone" aria-label="Search households" className="h-10 min-w-[220px] flex-1 rounded-full bg-sunken px-4 text-[14px] outline-none focus:bg-surface focus:ring-2 focus:ring-brand/20" />
          <select aria-label="Area" value={area} onChange={(e) => set('area', e.target.value)} className={pillSelectCls}>
            <option value="">All areas</option>
            {(areas.data?.areas ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <select aria-label="Household or resident" value={kind} onChange={(e) => set('kind', e.target.value)} className={pillSelectCls}>
            <option value="">Households and residents</option>
            <option value="household">Households only</option>
            <option value="resident">Residents on estates only</option>
          </select>
          <span className="ml-auto text-[13px] text-ink-2">{loading ? 'Loading…' : `${rows.length} household${rows.length === 1 ? '' : 's'}`}</span>
        </form>
        <div className="flex flex-wrap gap-1.5 px-4 pb-4" role="group" aria-label="Quick filters">
          {QUICK.map(({ k, label }) => {
            const n = k ? all.filter(QUICK_TEST[k]!).length : all.length
            return (
              <button key={k || 'all'} type="button" aria-pressed={quick === k} onClick={() => set('quick', k)} className={cx('rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors', quick === k ? 'bg-ink text-white' : 'bg-sunken text-ink-2 hover:text-ink')}>
                {label} <span className="tabular-nums opacity-70">{n}</span>
              </button>
            )
          })}
        </div>
        {/* Ticked households: put them all on one collector's round */}
        {canEdit && picked.length > 0 && (
          <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-brand-50 px-4 py-2.5">
            <span className="text-[14px] font-semibold text-brand">{picked.length} selected</span>
            <button type="button" onClick={() => setSel(new Set())} className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink">
              <X className="size-3.5" /> Clear
            </button>
            <Button className="ml-auto h-9 px-4 text-[13px]" onClick={() => setAssigning(true)}>
              <Route className="size-4" /> Assign to a collector
            </Button>
          </div>
        )}
        {rows.length ? (
          <Table
            head={[
              ...(canEdit ? [<input key="all" type="checkbox" aria-label="Select all households listed" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((h) => h.id)))} className="size-4 accent-[#063B19]" />] : []),
              'Address',
              'Owner or resident',
              'Area',
              'Collection days',
              'Bins',
              'Last collected',
              'Registered',
            ]}
          >
            {rows.map((h) => {
              const r = h.residents?.find((x) => !x.erased)
              return (
                <tr key={h.id} className={cx('hover:bg-sunken/60', sel.has(h.id) && 'bg-brand-50/60')}>
                  {canEdit && (
                    <td>
                      <input type="checkbox" aria-label={`Select ${h.address}`} checked={sel.has(h.id)} onChange={() => toggle(h.id)} className="size-4 accent-[#063B19]" />
                    </td>
                  )}
                  <td>
                    <RowLink to={`/households/${h.id}`}>{h.kind === 'resident' && h.unit ? `${h.unit} · ${h.address}` : h.address}</RowLink>
                    {h.kind === 'resident' && (
                      <span className="ml-2 align-middle">
                        <StatusChip tone="info">Resident</StatusChip>
                      </span>
                    )}
                    {h.possible_duplicate_of && (
                      <span className="ml-2 align-middle">
                        <StatusChip tone="warn">Possible duplicate</StatusChip>
                      </span>
                    )}
                    {h.district && <div className="text-[12px] text-ink-2">{h.district}</div>}
                  </td>
                  <td>
                    {r ? (
                      <div className="flex items-center gap-2">
                        <Face kind="household" id={h.id} name={r.full_name} size={26} />
                        <div className="min-w-0">
                          <div>{r.full_name}</div>
                          <div className="text-[12px] text-ink-2">{r.phone}</div>
                        </div>
                      </div>
                    ) : h.residents?.length ? (
                      <span className="text-ink-3">Removed on request</span>
                    ) : (
                      <span className="text-ink-3">Not recorded</span>
                    )}
                  </td>
                  <td>{h.area_name ?? <span className="text-ink-3">Not in an area</span>}</td>
                  <td className="whitespace-nowrap">
                    {daysLabel(h.collection_days)}
                    <div className="text-[12px] text-ink-2">{h.collector_name ?? <span className="text-bad">No collector</span>}</div>
                  </td>
                  <td className="tabular-nums">{h.bins}</td>
                  <td className="whitespace-nowrap">{ago(h.last_collected)}</td>
                  <td className="whitespace-nowrap">
                    {fmtDate(h.registered_at)}
                    <div className="text-[12px] text-ink-2">{h.registered_by_name ?? 'On the dashboard'}</div>
                  </td>
                </tr>
              )
            })}
          </Table>
        ) : (
          !loading && <Empty title={q || area || quick ? 'No households match' : 'No households yet'}>{q || area || quick ? 'Try another search, area or filter.' : 'Collectors register households with the app, and each one appears here once their phone syncs. You can also add one with “Add household”.'}</Empty>
        )}
      </Card>

      {adding && (
        <AddHouseholdDrawer
          onClose={() => setAdding(false)}
          onDone={(id, note) => {
            setAdding(false)
            navigate(`/households/${id}`, { state: { toast: note } })
          }}
        />
      )}
      {assigning && (
        <AssignDialog
          selected={picked}
          all={all}
          onClose={() => setAssigning(false)}
          onDone={(m) => {
            setAssigning(false)
            setSel(new Set())
            setToast(m)
            void reload()
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

/* ---------------------------------------------------------------- */

export function HouseholdPage() {
  return (
    <PilotGate>
      <Detail />
    </PilotGate>
  )
}

function Detail() {
  const { id = '' } = useParams()
  const { data, error, loading, reload } = useApi<HouseholdDetail>(`/households/${id}`)
  // A message handed over from the page before (e.g. "Household added")
  const [toast, setToast] = useState<string | null>(((useLocation().state as { toast?: string } | null) ?? {}).toast ?? null)
  const [erasing, setErasing] = useState<Resident | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [changingKind, setChangingKind] = useState(false)
  const canEdit = useRole() !== 'viewer'
  const [binAction, setBinAction] = useState<{ kind: 'add' | 'deliver' } | { kind: 'edit' | 'label' | 'retire'; bin: Bin } | null>(null)
  const binDone = (m: string) => {
    setBinAction(null)
    setToast(m)
    void reload()
  }

  if (loading && !data) return <Loading />
  if (!data) return <ErrorLine error={error ?? new ApiError(404, 'Household not found.')} />
  const { household: h, residents, bins, photos, scans, units, same_address } = data
  const isResident = h.kind === 'resident'
  // Labels made at registration, printed but not yet handed over or put up
  const undelivered = bins.filter((b) => !b.retired_at && b.qr_code && !b.delivered_at && (b.printed_count ?? 0) > 0)

  return (
    <div>
      <Link to="/households" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Households
      </Link>
      <PageHeader title={isResident && h.unit ? `${h.unit} · ${h.address}` : h.address} subtitle={[isResident ? 'Resident on an estate' : 'Household', h.district, h.area_name ?? 'Not in a pilot area yet'].filter(Boolean).join(' · ')}>
        {canEdit && !h.removed_at && (
          <Button variant="ghost" onClick={() => setChangingKind(true)}>
            <Building2 className="size-4" /> {isResident ? 'Change to a household' : 'Change to a resident'}
          </Button>
        )}
        {/* Data-protection request: everything held about this household, as a file */}
        <a href={apiUrl(`/households/${h.id}/export`)} download className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-[14px] font-semibold hover:bg-sunken">
          <Download className="size-4" /> Export data
        </a>
      </PageHeader>

      {h.merged_into && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-info-50 px-4 py-3 text-[13px] font-medium text-info">
          <GitMerge className="size-4" /> Merged into another household{h.removed_at ? ` on ${fmtDate(h.removed_at)}` : ''}. Its residents, bins and history are there now.
          <Link to={`/households/${h.merged_into}`} className="font-semibold underline">
            Open {h.merged_into_address ?? 'the household kept'}
          </Link>
        </div>
      )}
      {h.possible_duplicate_of && !h.removed_at && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-warn-50 px-4 py-3 text-[13px] font-medium text-warn">
          <Copy className="size-4" /> Registered within 20 m of another household. Check it isn’t the same place.
          <Link to="/review?tab=duplicates" className="font-semibold underline">
            Decide in Review
          </Link>
          <Link to={`/households/${h.possible_duplicate_of}`} className="font-semibold underline">
            Open the other household
          </Link>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <div className="flex flex-col gap-4">
          {/* Residents and consent */}
          <Card className="p-5">
            <CardHeader title={isResident ? 'Resident and consent' : 'Owner and consent'} subtitle="Consent is required before the app saves anyone’s details." />
            <div className="mt-4 flex flex-col gap-3">
              {residents.map((r) => (
                <div key={r.id} className="rounded-2xl border border-line p-4">
                  {r.erased_at ? (
                    <div className="flex items-start gap-3">
                      <ShieldOff className="mt-0.5 size-5 text-ink-3" />
                      <div>
                        <p className="text-[14px] font-semibold">Details removed on request</p>
                        <p className="text-[13px] text-ink-2">
                          {fmtDateTime(r.erased_at)} · {r.erase_reason}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <Face kind="household" id={h.id} name={r.full_name} size={44} />
                        <div>
                        <p className="text-[16px] font-semibold">{r.full_name}</p>
                        <p className="text-[14px] text-ink-2">{r.phone}</p>
                        <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-good">
                          <CircleCheck className="size-4" /> Consent given {fmtDateTime(r.consent_at)}
                          {r.consent_by_name && <span className="text-ink-2">· recorded by {r.consent_by_name}</span>}
                        </p>
                        </div>
                      </div>
                      <Button variant="quiet" className="h-9 px-3 text-[13px]" onClick={() => setErasing(r)}>
                        <ShieldOff className="size-4" /> Remove details
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {!residents.length && <p className="text-[13px] text-ink-2">{isResident ? 'No resident recorded.' : 'No owner recorded.'}</p>}
            </div>
          </Card>
          {isResident ? <SameAddressCard others={same_address} /> : <UnitsCard householdId={h.id} units={units} canEdit={canEdit && !h.removed_at} onSaved={(m) => (setToast(m), void reload())} />}

          {!h.removed_at && <ResidentAccountCard householdId={h.id} account={data.residentAccount} canEdit={canEdit} onSaved={(m) => (setToast(m), reload())} />}

          <DaysCard id={h.id} days={h.collection_days} onSaved={() => (setToast('Collection days saved'), reload())} />
          <RoundCard key={`${h.collector_id}|${h.access_note}`} id={h.id} collectorId={h.collector_id} accessNote={h.access_note} onSaved={(m) => (setToast(m), reload())} />

          {/* Pickups */}
          <Card className="pb-2">
            <div className="p-5 pb-2">
              <CardHeader title="Pickups" subtitle="Latest 50 scans of the bins here" />
            </div>
            {scans.length ? (
              <Table head={['When', 'Result', 'Distance from bin', 'Bin', 'Collector']}>
                {scans.map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">{fmtDateTime(s.scanned_at)}</td>
                    <td>
                      <StatusChip tone={RESULT_TONE[s.result]}>{RESULT_LABEL[s.result]}</StatusChip>
                      {s.reason && <div className="mt-1 text-[12px] text-ink-2">{s.reason}</div>}
                    </td>
                    <td className="tabular-nums">{s.distance_m == null ? '-' : `${Math.round(s.distance_m)} m`}</td>
                    <td>{s.bin_code}</td>
                    <td>{s.collector_name}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty title="No pickups yet" />
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <CardHeader title="Location" subtitle={`GPS ${h.lat.toFixed(5)}, ${h.lng.toFixed(5)}${h.gps_accuracy ? ` · ±${Math.round(h.gps_accuracy)} m` : ''}`}>
              <a href={`https://www.google.com/maps?q=${h.lat},${h.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
                <MapPin className="size-3.5" /> Open in Maps
              </a>
            </CardHeader>
            <div className="mt-4">
              <PilotMap height={260} points={[{ id: h.id, lat: h.lat, lng: h.lng, color: '#063B19', label: h.address }, ...bins.filter((b) => !b.retired_at).map((b) => ({ id: b.id, lat: b.lat, lng: b.lng, color: '#D34E15', label: `${b.code} (bin)` }))]} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <dt className="text-ink-2">Registered</dt>
                <dd className="font-semibold">{fmtDateTime(h.registered_at)}</dd>
              </div>
              <div>
                <dt className="text-ink-2">By</dt>
                <dd className="font-semibold">
                  {h.registered_by_name ? (
                    <>
                      {h.registered_by_name} {h.registered_by_code && <span className="font-normal text-ink-2">({h.registered_by_code})</span>}
                    </>
                  ) : (
                    <>
                      {h.added_by_admin_name ?? 'An admin'} <span className="font-normal text-ink-2">(on the dashboard)</span>
                    </>
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="p-5">
            <CardHeader title="Bins" subtitle="Each bin carries its own QR label, scanned at every pickup.">
              {canEdit && !h.removed_at && (
                <div className="flex flex-wrap gap-2">
                  {undelivered.length > 0 && (
                    <Button className="h-9 px-3 text-[13px]" onClick={() => setBinAction({ kind: 'deliver' })}>
                      <PackageCheck className="size-4" /> Mark delivered
                    </Button>
                  )}
                  <Button variant="ghost" className="h-9 px-3 text-[13px]" onClick={() => setBinAction({ kind: 'add' })}>
                    <Plus className="size-4" /> Add bin
                  </Button>
                </div>
              )}
            </CardHeader>
            <ul className="mt-3 flex flex-col gap-2">
              {[...bins].sort((a, b) => Number(!!a.retired_at) - Number(!!b.retired_at)).map((b) => (
                <li key={b.id} className={cx('rounded-2xl bg-sunken px-4 py-3', b.retired_at && 'opacity-70')}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold">
                        {b.code}{' '}
                        {b.qr_code ? (
                          <Link to={`/qr-codes/${b.qr_code}`} className="font-normal text-brand hover:underline">
                            · {b.qr_code}
                          </Link>
                        ) : (
                          !b.retired_at && <span className="font-normal text-warn">· No label</span>
                        )}
                      </p>
                      <p className="text-[12px] text-ink-2">
                        {b.waste_type} · {b.size}
                        {b.replaced_qr_codes?.length > 0 && ` · earlier labels ${b.replaced_qr_codes.join(', ')}`}
                      </p>
                    </div>
                    {b.retired_at ? (
                      <StatusChip tone="idle">Retired · {b.retired_reason}</StatusChip>
                    ) : !b.qr_code ? (
                      <StatusChip tone="warn">Needs a label</StatusChip>
                    ) : !b.delivered_at ? (
                      b.printed_count ? <StatusChip tone="info">Printed, not delivered</StatusChip> : <StatusChip tone="warn">Label waiting to print</StatusChip>
                    ) : !b.gps_locked_at ? (
                      <StatusChip tone="info">Spot set at first scan</StatusChip>
                    ) : (
                      <StatusChip tone="good">In service</StatusChip>
                    )}
                  </div>
                  {!b.retired_at && b.qr_code && b.delivered_at && (
                    <p className="mt-2 text-[12px] text-ink-2">
                      Label delivered {fmtDate(b.delivered_at)}, {b.placed_on === 'property' ? 'on the gate or wall' : 'on the bin'}.
                    </p>
                  )}
                  {!b.retired_at && !b.gps_locked_at && (
                    <p className="mt-2 flex items-start gap-1.5 text-[12px] text-ink-2">
                      <LocateFixed className="mt-0.5 size-3.5 shrink-0" /> Added on the dashboard, so it sits at the household’s pin. The collector’s first scan at the bin sets its exact spot.
                    </p>
                  )}
                  {canEdit && !b.retired_at && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <BinAction onClick={() => setBinAction({ kind: 'label', bin: b })}>
                        <QrCode className="size-3.5" /> {b.qr_code ? 'Replace label' : 'Put a label on'}
                      </BinAction>
                      <BinAction onClick={() => setBinAction({ kind: 'edit', bin: b })}>
                        <Pencil className="size-3.5" /> Size or type
                      </BinAction>
                      <BinAction danger onClick={() => setBinAction({ kind: 'retire', bin: b })}>
                        <Archive className="size-3.5" /> Retire
                      </BinAction>
                    </div>
                  )}
                </li>
              ))}
              {!bins.length && <li className="text-[13px] text-ink-2">No bins yet.{canEdit && ' Add one, with its label.'}</li>}
            </ul>
          </Card>

          <Card className="p-5">
            <CardHeader title="Photos" subtitle="Taken in the field. No people in photos." />
            {photos.length ? (
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {photos.map((p) => (
                  <button key={p.id} type="button" onClick={() => setPhoto(p.id)} className="group relative aspect-square overflow-hidden rounded-2xl bg-sunken">
                    <PhotoImg id={p.id} className="size-full object-cover transition-transform group-hover:scale-[1.03]" />
                    <span className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/70 px-2 py-0.5 text-[11px] font-semibold text-white capitalize">{p.owner_type}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[13px] text-ink-2">No photos yet. They upload after the text records, once the phone has network.</p>
            )}
          </Card>
        </div>
      </div>

      {changingKind && <KindDialog id={h.id} kind={h.kind} hasUnits={units.length > 0} onClose={() => setChangingKind(false)} onDone={(m) => (setChangingKind(false), setToast(m), void reload())} />}
      {erasing && (
        <EraseDialog
          r={erasing}
          onClose={() => setErasing(null)}
          onDone={() => {
            setErasing(null)
            setToast('Resident details removed')
            void reload()
          }}
        />
      )}
      {binAction?.kind === 'add' && <AddBinDialog householdId={h.id} onClose={() => setBinAction(null)} onDone={binDone} />}
      {binAction?.kind === 'edit' && <EditBinDialog bin={binAction.bin} onClose={() => setBinAction(null)} onDone={binDone} />}
      {binAction?.kind === 'label' && <LabelDialog bin={binAction.bin} onClose={() => setBinAction(null)} onDone={binDone} />}
      {binAction?.kind === 'retire' && <RetireBinDialog bin={binAction.bin} onClose={() => setBinAction(null)} onDone={binDone} />}
      {binAction?.kind === 'deliver' && (
        <DeliverDialog
          household={{ id: h.id, address: h.address }}
          labels={undelivered.map((b) => ({ code: b.qr_code!, bin_code: b.code, waste_type: b.waste_type, size: b.size, placed_on: b.placed_on ?? null }))}
          onClose={() => setBinAction(null)}
          onDone={binDone}
        />
      )}
      <PhotoViewer id={photo} onClose={() => setPhoto(null)} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

function BinAction({ onClick, danger, children }: { onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cx('inline-flex h-8 items-center gap-1.5 rounded-full bg-surface px-3 text-[12px] font-semibold transition-colors', danger ? 'text-ink-2 hover:bg-bad-50 hover:text-bad' : 'text-ink-2 hover:text-brand')}>
      {children}
    </button>
  )
}

/* Each household has its own collection days; missed pickups are worked out from them */
function DaysCard({ id, days, onSaved }: { id: string; days: number[]; onSaved: () => void }) {
  const [sel, setSel] = useState<number[]>(days ?? [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const changed = [...sel].sort().join() !== [...(days ?? [])].sort().join()
  const order = [1, 2, 3, 4, 5, 6, 0]
  const presets: [string, number[]][] = [
    ['Mon · Wed · Fri', [1, 3, 5]],
    ['Tue · Thu · Sat', [2, 4, 6]],
    ['Daily', [0, 1, 2, 3, 4, 5, 6]],
    ['Weekly (Sat)', [6]],
  ]
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/households/${id}/days`, { method: 'PUT', body: { days: sel } })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card className="p-5">
      <CardHeader title="Collection days" subtitle={`Now: ${daysLabel(days)}. A bin due on one of these days and not scanned by midnight counts as missed.`} />
      <div className="mt-4 flex flex-wrap gap-2">
        {order.map((d) => {
          const on = sel.includes(d)
          return (
            <button key={d} type="button" aria-pressed={on} onClick={() => setSel((s) => (on ? s.filter((x) => x !== d) : [...s, d]))} className={cx('h-10 w-14 rounded-full text-[13px] font-semibold transition-colors', on ? 'swas-gloss bg-brand text-white' : 'bg-sunken text-ink-2 hover:text-ink')}>
              {DAY_SHORT[d]}
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {presets.map(([label, v]) => (
          <button key={label} type="button" onClick={() => setSel(v)} className="rounded-full border border-line px-3 py-1 text-[12px] font-medium text-ink-2 hover:border-brand hover:text-brand">
            {label}
          </button>
        ))}
      </div>
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        {changed && (
          <Button variant="ghost" onClick={() => setSel(days ?? [])}>
            Undo
          </Button>
        )}
        <Button disabled={!changed || busy} onClick={save}>
          {busy ? 'Saving…' : 'Save days'}
        </Button>
      </div>
    </Card>
  )
}

/* Whose round the household is on, and the note the collector sees on how to reach the bin.
   A change reaches the collector's phone the next time it syncs. */
function RoundCard({ id, collectorId, accessNote, onSaved }: { id: string; collectorId: string | null; accessNote: string | null; onSaved: (m: string) => void }) {
  const team = useApi<{ collectors: Collector[] }>('/collectors')
  const [who, setWho] = useState(collectorId ?? '')
  const [note, setNote] = useState(accessNote ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const whoChanged = who !== (collectorId ?? '')
  const noteChanged = note.trim() !== (accessNote ?? '')
  // Active collectors, plus the current one even if they've since been switched off
  const options = (team.data?.collectors ?? []).filter((c) => c.active || c.id === collectorId)
  const current = options.find((c) => c.id === collectorId)

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const body: { collectorId?: string | null; accessNote?: string | null } = {}
      if (whoChanged) body.collectorId = who || null
      if (noteChanged) body.accessNote = note.trim() || null
      await api(`/households/${id}/round`, { method: 'PUT', body })
      const name = options.find((c) => c.id === who)?.name
      onSaved(whoChanged ? (name ? `Moved to ${name}’s round` : 'Taken off every round') : 'Access note saved')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader title="Collector and access" subtitle="This address shows on the collector’s phone on its collection days. Changes reach the phone at its next sync." />
      <div className="mt-4 flex flex-col gap-4">
        <Field label="Collector" error={!who && 'On nobody’s round, so pickups here aren’t planned or counted as missed.'}>
          <select value={who} onChange={(e) => setWho(e.target.value)} disabled={team.loading && !team.data} className={cx(inputCls, 'cursor-pointer')}>
            <option value="">No collector</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code}){c.active ? '' : ', switched off'}
              </option>
            ))}
          </select>
        </Field>
        {current && !current.active && who === collectorId && <p className="-mt-2 text-[13px] font-medium text-warn">{current.name} is switched off, so nobody is collecting here. Move the household to someone active.</p>}
        <Field label="Access note" hint={`${note.trim().length}/200`}>
          <textarea value={note} maxLength={200} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="For example: Ask the security man at the gate" className={cx(inputCls, 'h-auto resize-none py-3 leading-snug')} />
        </Field>
        {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
        <div className="flex justify-end gap-2">
          {(whoChanged || noteChanged) && (
            <Button variant="ghost" onClick={() => (setWho(collectorId ?? ''), setNote(accessNote ?? ''))}>
              Undo
            </Button>
          )}
          <Button disabled={!(whoChanged || noteChanged) || busy} onClick={save}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </Card>
  )
}

/* The household's sign-in to the residents' dashboard: its email and status, with Add or Change email and Send sign-in instructions */
function ResidentAccountCard({ householdId, account, canEdit, onSaved }: { householdId: string; account: ResidentAccount | null; canEdit: boolean; onSaved: (m: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const startEdit = () => (setEmail(account?.email ?? ''), setErr(null), setEditing(true))
  const save = async () => {
    const v = email.trim()
    if (!EMAIL_RE.test(v)) return setErr('That doesn’t look like an email address.')
    setBusy('save')
    setErr(null)
    try {
      await api(`/households/${householdId}/resident-account`, { method: 'PUT', body: { email: v } })
      setEditing(false)
      onSaved(account ? 'Email changed. The resident was signed out and signs in again with the new email.' : 'Resident account added. Send them the sign-in instructions.')
    } catch (e) {
      setErr((e as ApiError).message)
    } finally {
      setBusy(null)
    }
  }
  const send = async () => {
    setBusy('send')
    setErr(null)
    try {
      await api(`/households/${householdId}/resident-account/instructions`, { body: {} })
      onSaved(`Sign-in instructions sent to ${account?.email}`)
    } catch (e) {
      const a = e as ApiError
      // 502 email_failed: the mail service didn't take it; nothing was recorded
      setErr(a.status === 502 ? 'The email couldn’t be sent. Nothing was changed. Try again in a few minutes, or give the resident the instructions another way.' : a.message)
    } finally {
      setBusy(null)
    }
  }
  const status = !account ? null : account.status === 'pending' ? <StatusChip tone="warn">Waiting for approval</StatusChip> : account.first_signed_in_at ? <StatusChip tone="good">Signed in</StatusChip> : <StatusChip tone="info">Not signed in yet</StatusChip>
  return (
    <Card className="p-5">
      <CardHeader title="Resident account" subtitle="Their sign-in to the residents’ dashboard, where they see their pickups and send reports." />
      <div className="mt-4 flex flex-col gap-3">
        {account ? (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line p-4">
            <div className="flex min-w-0 items-start gap-3">
              <Face kind="resident" id={account.id} name={account.email} size={44} />
              <div className="min-w-0">
              <p className="inline-flex max-w-full items-center gap-1.5 text-[15px] font-semibold break-all">
                <Mail className="size-4 shrink-0 text-ink-3" /> {account.email}
              </p>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                {status}
                {account.first_signed_in_at && <span>Last seen {ago(account.last_seen_at).toLowerCase()}</span>}
              </p>
              <RemovePictureButton kind="resident" id={account.id} name={account.email} className="mt-1.5 inline-block" />
              </div>
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-ink-2">No resident account yet. Add the resident’s email to give them one. It’s approved straight away.</p>
        )}
        {editing && (
          <Field label={account ? 'New email' : 'Resident’s email'} hint={account ? 'They’ll be signed out everywhere' : undefined}>
            <input className={inputCls} type="email" inputMode="email" autoComplete="off" value={email} maxLength={200} onChange={(e) => setEmail(e.target.value)} placeholder="e.g. name@example.com" autoFocus />
          </Field>
        )}
        {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
        {canEdit && (
          <div className="flex flex-wrap justify-end gap-2">
            {editing ? (
              <>
                <Button variant="ghost" onClick={() => (setEditing(false), setErr(null))}>
                  Cancel
                </Button>
                <Button disabled={busy !== null || !email.trim()} onClick={() => void save()}>
                  {busy === 'save' ? 'Saving…' : 'Save'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" onClick={startEdit}>
                  {account ? <Pencil className="size-4" /> : <Plus className="size-4" />} {account ? 'Change email' : 'Add email'}
                </Button>
                {account?.status === 'approved' && (
                  <Button disabled={busy !== null} onClick={() => void send()}>
                    <Send className="size-4" /> {busy === 'send' ? 'Sending…' : 'Send sign-in instructions'}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

/* Remove a resident's name and phone when they ask. The household and bin history stay, without the person. */
function EraseDialog({ r, onClose, onDone }: { r: Resident; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ok = reason.trim().length >= 3
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/residents/${r.id}/erase`, { body: { reason: reason.trim() } })
      onDone()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Remove ${r.full_name}’s details?`}
      subtitle="Their name and phone number are deleted for good. The household, bins and pickup history stay, without the person. Export the data first if they asked for a copy."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!ok || busy} onClick={go}>
            {busy ? 'Removing…' : 'Remove details'}
          </Button>
        </>
      }
    >
      <Field label="Reason" hint="Kept with the record" error={err ?? undefined}>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Resident called and asked to be removed" autoFocus />
      </Field>
    </Modal>
  )
}

/* Photos come from the API with the sign-in cookie */
export function PhotoImg({ id, className }: { id: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (failed)
    return (
      <span className={cx('grid place-items-center text-ink-3', className)}>
        <ImageOff className="size-6" />
      </span>
    )
  return <img src={apiUrl(`/photos/${id}`)} alt="" loading="lazy" onError={() => setFailed(true)} className={className} />
}

export function PhotoViewer({ id, onClose }: { id: string | null; onClose: () => void }) {
  return (
    <Modal open={!!id} onClose={onClose} title="Photo" footer={<a href={id ? apiUrl(`/photos/${id}`) : '#'} target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-brand hover:underline">Open full size</a>}>
      {id && <PhotoImg id={id} className="max-h-[65vh] w-full rounded-2xl object-contain" />}
    </Modal>
  )
}
