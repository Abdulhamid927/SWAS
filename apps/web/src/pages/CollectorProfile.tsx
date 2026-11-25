import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Pencil, PenTool, Phone, BadgeCheck, Building2, MapPin, Clock, TriangleAlert, Check, Smartphone, UserX, UserCheck } from 'lucide-react'
import { Card, CardHeader, Avatar, StatusChip, statusMeta, cx } from '../components/ui'
import { Button, Modal, Toast } from '../components/overlay'
import { Field, inputCls } from '../components/form'
import { AreaEditor, RouteAreaMap, useAreaChecks, useAreaDraft } from '../components/RouteAreaMap'
import { useContractors, contractorName } from '../data/contractorStore'
import { useCollectors, useAllCollectors, updateCollector, deactivateCollector, reactivateCollector, phoneOk, formatPhone, homeZone, type CollectorRecord } from '../data/collectorStore'
import { quietly } from '../data/auditStore'
import { ReasonDialog, OutOfServiceBanner } from '../components/Lifecycle'
import { WalkingPath } from '../components/WalkingPath'
import { useBins, assignBins, zoneName, type BinRecord } from '../data/binStore'
import { areaSqm, pointInPolygon } from '../lib/geo'
import { placeTrail, getLga } from '../data/abuja'


function BinStatusChip({ b }: { b: BinRecord }) {
  if (b.status === 'new') return <StatusChip tone="info">New</StatusChip>
  const tone = b.status === 'collected' ? 'good' : b.status === 'missed' ? 'bad' : b.status === 'unverified' ? 'warn' : 'idle'
  return <StatusChip tone={tone}>{statusMeta[b.status].label}</StatusChip>
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'bad' | 'good' }) {
  return (
    <Card className="p-5">
      <p className="text-[13px] font-medium text-ink-2">{label}</p>
      <p className={cx('mt-2 text-[32px] leading-none font-semibold tracking-[-0.02em] tabular-nums', tone === 'bad' && 'text-bad')}>{value}</p>
      <p className="mt-2 text-[12px] text-ink-2">{sub}</p>
    </Card>
  )
}

/* ---------------- Edit details (name, phone, contractor) ---------------- */
function EditDetails({ c, open, onClose, onSaved }: { c: CollectorRecord; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(c.name)
  const [phone, setPhone] = useState(c.phone)
  const [contractorId, setContractorId] = useState(c.contractorId)
  // Suspended contractors can't take on collectors (except the one they're already with)
  const contractors = useContractors().filter((k) => k.status === 'active' || k.id === c.contractorId)
  const errors = {
    name: name.trim().split(/\s+/).filter(Boolean).length < 2 && 'Enter first and last name',
    phone: !phoneOk(phone) && 'Enter an 11-digit Nigerian mobile number',
  }
  const valid = !errors.name && !errors.phone
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit details"
      subtitle={`${c.staffId} · staff ID can’t be changed`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              updateCollector(c.id, { name: name.trim().replace(/\s+/g, ' '), phone: formatPhone(phone), contractorId })
              onSaved()
            }}
          >
            <Check className="size-4" strokeWidth={2.5} />
            Save changes
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Full name" error={errors.name}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Phone number" error={errors.phone}>
          <input className={inputCls} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => setPhone(formatPhone(phone))} />
        </Field>
        <Field label="Contractor">
          <select className={inputCls} value={contractorId} onChange={(e) => setContractorId(e.target.value)}>
            {contractors.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  )
}

/* ---------------- Redraw route area ---------------- */
function Redraw({ c, collectors, bins, onCancel, onSaved }: {
  c: CollectorRecord
  collectors: CollectorRecord[]
  bins: BinRecord[]
  onCancel: () => void
  onSaved: (msg: string) => void
}) {
  const draft = useAreaDraft(c.area)
  const checks = useAreaChecks(draft.points, draft.closed, collectors, bins, c.id, homeZone(c))
  const [unassignOutside, setUnassignOutside] = useState(false)
  const [takeOver, setTakeOver] = useState(false)

  const insideIds = new Set(checks.inside.map((b) => b.id))
  const gained = checks.inside.filter((b) => !b.collectorId)
  const others = checks.inside.filter((b) => b.collectorId && b.collectorId !== c.id)
  const leaving = bins.filter((b) => b.collectorId === c.id && !insideIds.has(b.id))
  const changed = JSON.stringify(draft.points) !== JSON.stringify(c.area)

  const save = () => {
    updateCollector(c.id, { area: draft.points })
    const take = [...gained, ...(takeOver ? others : [])].map((b) => b.id)
    if (take.length) assignBins(take, c.id)
    if (unassignOutside && leaving.length) assignBins(leaving.map((b) => b.id), null)
    const parts = [`Route area updated`]
    if (take.length) parts.push(`${take.length} ${take.length === 1 ? 'bin' : 'bins'} added`)
    if (unassignOutside && leaving.length) parts.push(`${leaving.length} unassigned`)
    onSaved(parts.join(' · '))
  }

  const first = c.name.split(' ')[0]
  return (
    <div className="flex flex-col gap-6">
      <AreaEditor
        title={`Redraw ${first}’s route area`}
        draft={draft}
        checks={checks}
        collectors={collectors}
        bins={bins}
        selfId={c.id}
        side={
          checks.valid &&
          changed && (
            <Card className="p-5 text-[13px]">
              <p className="text-[12px] font-medium text-ink-2">What changes</p>
              <ul className="mt-3 flex flex-col gap-2.5">
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-good" />
                  <span>
                    <span className="font-semibold">{gained.length}</span> unassigned {gained.length === 1 ? 'bin' : 'bins'} inside will be added to {first}.
                  </span>
                </li>
                {leaving.length > 0 && (
                  <li className="flex flex-col gap-2">
                    <span className="flex items-start gap-2">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-bad" />
                      <span>
                        <span className="font-semibold">{leaving.length}</span> of {first}’s bins fall outside the new area.
                      </span>
                    </span>
                    <label className="ml-4 flex cursor-pointer items-center gap-2 text-ink-2">
                      <input type="checkbox" className="size-4 accent-[#063B19]" checked={unassignOutside} onChange={(e) => setUnassignOutside(e.target.checked)} />
                      Unassign them (otherwise they stay with {first}, flagged)
                    </label>
                  </li>
                )}
                {others.length > 0 && (
                  <li className="flex flex-col gap-2">
                    <span className="flex items-start gap-2">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-warn" />
                      <span>
                        <span className="font-semibold">{others.length}</span> {others.length === 1 ? 'bin' : 'bins'} inside belong to other collectors.
                      </span>
                    </span>
                    <label className="ml-4 flex cursor-pointer items-center gap-2 text-ink-2">
                      <input type="checkbox" className="size-4 accent-[#063B19]" checked={takeOver} onChange={(e) => setTakeOver(e.target.checked)} />
                      Move them to {first}
                    </label>
                  </li>
                )}
              </ul>
            </Card>
          )
        }
      />
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="accent" onClick={save} disabled={!checks.valid || !changed}>
          <Check className="size-4" strokeWidth={2.5} />
          Save route area
        </Button>
      </div>
    </div>
  )
}

/* ---------------- Deactivate: say why, and where their bins go ---------------- */
function Deactivate({ c, collectors, bins, onClose, onDone }: { c: CollectorRecord; collectors: CollectorRecord[]; bins: BinRecord[]; onClose: () => void; onDone: (msg: string) => void }) {
  const mine = bins.filter((b) => b.collectorId === c.id)
  const zone = homeZone(c)
  // Only working collectors from the same home zone can take the bins over
  const sameZone = collectors.filter((x) => x.id !== c.id && homeZone(x).id === zone.id)
  const [move, setMove] = useState(sameZone.length > 0)
  const [to, setTo] = useState(sameZone[0]?.id ?? '')
  const first = c.name.split(' ')[0]
  const target = sameZone.find((x) => x.id === to)
  return (
    <ReasonDialog
      title={`Deactivate ${c.name}?`}
      subtitle="They can’t sign in to the collector app and get no new bins. Their route area becomes free for someone else."
      reasons={['Left the contractor', 'Suspended', 'Moved out of the zone', 'Long-term leave']}
      confirmLabel="Deactivate"
      canConfirm={!move || !!target || mine.length === 0}
      onClose={onClose}
      onConfirm={(reason) => {
        const ids = mine.map((b) => b.id)
        quietly(() => ids.length && assignBins(ids, move && target ? target.id : null))
        const detail = !ids.length ? 'No bins' : move && target ? `${ids.length} bins moved to ${target.name}` : `${ids.length} bins left unassigned`
        deactivateCollector(c.id, reason, detail)
        onDone(`${c.name} deactivated · ${detail}`)
      }}
    >
      {mine.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-[13px] font-semibold">
            {first}’s {mine.length} {mine.length === 1 ? 'bin' : 'bins'}
          </legend>
          <label className={cx('flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-[14px]', move ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken', !sameZone.length && 'pointer-events-none opacity-45')}>
            <input type="radio" name="bins" className="mt-0.5 size-4 accent-[#063B19]" checked={move} disabled={!sameZone.length} onChange={() => setMove(true)} />
            <span className="flex flex-1 flex-col gap-2">
              Move them to another collector in {zone.name}
              {move && (
                <select aria-label="Move bins to" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>
                  {sameZone.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} · {zoneName(x.zoneId)} · {bins.filter((b) => b.collectorId === x.id).length} bins now
                    </option>
                  ))}
                </select>
              )}
              {!sameZone.length && <span className="text-[12px] text-ink-2">No other working collectors in {zone.name}.</span>}
            </span>
          </label>
          <label className={cx('flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-[14px]', !move ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}>
            <input type="radio" name="bins" className="mt-0.5 size-4 accent-[#063B19]" checked={!move} onChange={() => setMove(false)} />
            <span>
              Leave them unassigned
              <span className="block text-[12px] text-ink-2">They show under Bins › Unassigned until someone takes them over.</span>
            </span>
          </label>
        </fieldset>
      )}
    </ReasonDialog>
  )
}

/* ---------------- Page ---------------- */
export function CollectorProfile() {
  const { id } = useParams()
  const collectors = useCollectors()
  const everyone = useAllCollectors()
  const bins = useBins()
  const [mode, setMode] = useState<'view' | 'redraw'>('view')
  const [editing, setEditing] = useState(false)
  const [deactivating, setDeactivating] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [mapKey, setMapKey] = useState(0) // remount the view map after a redraw so it re-frames

  const index = everyone.findIndex((x) => x.id === id)
  const c = everyone[index]

  const mine = useMemo(() => (c ? bins.filter((b) => b.collectorId === c.id) : []), [bins, c])

  if (!c) {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <h1 className="text-[22px] font-semibold">Collector not found</h1>
        <p className="mt-2 text-[14px] text-ink-2">This collector may have been created in an earlier session. Prototype data resets when the page reloads.</p>
        <Link to="/collectors" className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-white">
          <ArrowLeft className="size-4" />
          Back to collectors
        </Link>
      </Card>
    )
  }

  const isNew = c.createdAt > 1e12
  const collected = mine.filter((b) => b.status === 'collected' || b.status === 'unverified')
  const missed = mine.filter((b) => b.status === 'missed')
  const due = collected.length + missed.length
  const completion = due ? Math.round((collected.length / due) * 100) : null
  const outside = mine.filter((b) => !pointInPolygon(b.position, c.area))
  const timeline = collected
    .filter((b) => b.lastCollected?.startsWith('Today'))
    .map((b) => ({ b, time: b.lastCollected!.replace('Today ', '') }))
    .sort((x, y) => y.time.localeCompare(x.time))

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div>
        <Link to="/collectors" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" />
          Collectors
        </Link>
      </div>

      {/* Header */}
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <Avatar initials={c.initials} index={index} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">{c.name}</h1>
            {c.inactive ? <StatusChip tone="idle">Deactivated</StatusChip> : isNew ? <StatusChip tone="info">Invited</StatusChip> : c.onDuty ? <StatusChip tone="good">On duty</StatusChip> : <StatusChip tone="idle">Off today</StatusChip>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
            <span className="inline-flex items-center gap-1.5"><BadgeCheck className="size-4" />{c.staffId}</span>
            <span className="inline-flex items-center gap-1.5"><Phone className="size-4" />{c.phone}</span>
            <span className="inline-flex items-center gap-1.5"><Building2 className="size-4" />{contractorName(c.contractorId)}</span>
            <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{placeTrail(c.zoneId)}</span>
          </div>
        </div>
        {mode === 'view' && c.inactive && (
          <Button
            onClick={() => {
              reactivateCollector(c.id)
              setToast(`${c.name} reactivated · assign bins from the Bins page`)
            }}
          >
            <UserCheck className="size-4" />
            Reactivate
          </Button>
        )}
        {mode === 'view' && !c.inactive && (
          <div className="flex flex-wrap gap-2">
            <Button variant="quiet" onClick={() => setDeactivating(true)}>
              <UserX className="size-4" />
              Deactivate
            </Button>
            <Button variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              Edit details
            </Button>
            <Button onClick={() => setMode('redraw')}>
              <PenTool className="size-4" />
              Redraw route area
            </Button>
          </div>
        )}
      </Card>

      {c.inactive && (
        <OutOfServiceBanner
          icon={UserX}
          title={`Deactivated on ${c.inactive.date}`}
          text={<>Reason: {c.inactive.reason}. {c.name.split(' ')[0]} can’t sign in or receive bins, and their route area is free for others. Past collections stay on record.</>}
        />
      )}

      {mode === 'redraw' ? (
        <Redraw
          c={c}
          collectors={collectors}
          bins={bins}
          onCancel={() => setMode('view')}
          onSaved={(msg) => {
            setMode('view')
            setMapKey((k) => k + 1)
            setToast(msg)
          }}
        />
      ) : (
        <>
          {/* Today in numbers */}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Kpi label="Bins assigned" value={String(mine.length)} sub={outside.length ? `${outside.length} outside route area` : 'All inside route area'} />
            <Kpi label="Collected today" value={String(collected.length)} sub={due ? `of ${due} due so far` : 'Nothing due yet'} />
            <Kpi label="Missed" value={String(missed.length)} sub={missed.length ? 'Needs follow-up' : 'None today'} tone={missed.length ? 'bad' : undefined} />
            <Kpi label="Completion" value={completion === null ? '–' : `${completion}%`} sub="Target 90%" tone={completion !== null && completion < 85 ? 'bad' : undefined} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Map */}
            <Card className="flex flex-col overflow-hidden p-0 lg:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Route area</h2>
                  <p className="mt-0.5 text-[13px] text-ink-2">
                    {(areaSqm(c.area) / 10_000).toFixed(1)} ha · {c.area.length} corners · {mine.length} bins
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 text-[12px] text-ink-2">
                  {(['collected', 'pending', 'missed', 'unverified'] as const).map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5">
                      <span className={cx('size-2 rounded-full', statusMeta[s].dot)} />
                      {statusMeta[s].label}
                    </span>
                  ))}
                </div>
              </div>
              <RouteAreaMap key={mapKey} mode="view" viewArea={c.area} collectors={collectors} bins={bins} selfId={c.id} className="mx-2 mb-2 h-[420px]" />
            </Card>

            {/* Side: today + details */}
            <div className="flex flex-col gap-6 lg:col-span-4">
              <Card className="p-5">
                <CardHeader title="Today" subtitle={timeline.length ? `${timeline.length} collections logged` : 'No collections yet today'} />
                <ol className="mt-4 flex max-h-[210px] flex-col gap-3 overflow-y-auto pr-1">
                  {timeline.map(({ b, time }) => (
                    <li key={b.id} className="flex items-center gap-3 text-[13px]">
                      <span className="w-11 shrink-0 font-semibold tabular-nums text-ink-2">{time}</span>
                      <span className={cx('size-2 shrink-0 rounded-full', b.status === 'unverified' ? 'bg-warn' : 'bg-good')} />
                      <span className="min-w-0 flex-1 truncate">{b.property}</span>
                      {b.status === 'unverified' && <span className="text-[11px] font-semibold text-warn">GPS</span>}
                    </li>
                  ))}
                  {missed.map((b) => (
                    <li key={b.id} className="flex items-center gap-3 text-[13px]">
                      <span className="w-11 shrink-0 text-ink-3">–</span>
                      <span className="size-2 shrink-0 rounded-full bg-bad" />
                      <span className="min-w-0 flex-1 truncate">{b.property}</span>
                      <span className="text-[11px] font-semibold text-bad">Missed</span>
                    </li>
                  ))}
                  {!timeline.length && !missed.length && <li className="text-[13px] text-ink-2">Collections appear here as {c.name.split(' ')[0]} scans bins.</li>}
                </ol>
              </Card>
              <Card className="p-5">
                <CardHeader title="Details" />
                <dl className="mt-3 divide-y divide-line text-[13px]">
                  {[
                    ['Staff ID', c.staffId],
                    ['Phone', c.phone],
                    ['Contractor', contractorName(c.contractorId)],
                    ['LGA', getLga(homeZone(c).lgaId)?.name ?? '–'],
                    ['Home zone', homeZone(c).name],
                    ['Area', zoneName(c.zoneId)],
                    ['Added', isNew ? 'Today' : 'Pilot launch'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 py-2.5">
                      <dt className="text-ink-2">{k}</dt>
                      <dd className="text-right font-semibold">{v}</dd>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="inline-flex items-center gap-1.5 text-ink-2">
                      <Smartphone className="size-3.5" />
                      App sign-in
                    </dt>
                    <dd className="text-right text-ink-3">Not set up yet</dd>
                  </div>
                </dl>
              </Card>
            </div>
          </div>

          {!c.inactive && mine.length > 0 && <WalkingPath c={c} bins={mine} onToast={setToast} />}

          {/* Bins */}
          <Card className="p-3 sm:p-5">
            <div className="px-1 pb-4">
              <CardHeader title="Bins" subtitle={`${mine.length} assigned to ${c.name.split(' ')[0]}`} />
            </div>
            {mine.length === 0 ? (
              <p className="rounded-2xl bg-sunken p-5 text-[13px] text-ink-2">
                No bins yet. Bins created inside this route area are assigned automatically, or assign them from the{' '}
                <Link to="/bins" className="font-semibold text-brand hover:underline">
                  Bins
                </Link>{' '}
                page.
              </p>
            ) : (
              <div className="swas-scroll max-h-[480px] overflow-auto">
                <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-[13px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="text-[12px] text-ink-2">
                      <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">Bin</th>
                      <th className="bg-sunken px-3 py-3 font-medium">Property</th>
                      <th className="bg-sunken px-3 py-3 font-medium">Type</th>
                      <th className="bg-sunken px-3 py-3 font-medium">Last collected</th>
                      <th className="rounded-r-2xl bg-sunken px-3 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mine.map((b) => {
                      const out = !pointInPolygon(b.position, c.area)
                      return (
                        <tr key={b.id} className="group">
                          <td className="border-b border-line px-3 py-3 font-semibold group-hover:bg-sunken">
                            <Link to={`/bins/${b.id}`} className="hover:text-brand hover:underline">{b.id}</Link>
                          </td>
                          <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                            <div className="flex items-center gap-2">
                              {b.property}
                              {out && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-warn-50 px-2 py-0.5 text-[11px] font-semibold text-warn">
                                  <TriangleAlert className="size-3" />
                                  Outside area
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">
                            {b.wasteType} · {b.size}
                          </td>
                          <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="size-3.5 text-ink-3" />
                              {b.lastCollected ?? 'Never'}
                            </span>
                          </td>
                          <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                            <BinStatusChip b={b} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {editing && (
        <EditDetails
          c={c}
          open
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            setToast('Details saved')
          }}
        />
      )}
      {deactivating && (
        <Deactivate
          c={c}
          collectors={collectors}
          bins={bins}
          onClose={() => setDeactivating(false)}
          onDone={(msg) => {
            setDeactivating(false)
            setToast(msg)
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

