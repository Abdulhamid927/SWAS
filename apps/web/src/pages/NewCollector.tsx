import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ArrowLeft, ArrowRight, Check, UserRound, Map as MapIcon, ListChecks, Info } from 'lucide-react'
import { Card, Avatar, cx } from '../components/ui'
import { Button } from '../components/overlay'
import { Field, inputCls } from '../components/form'
import { AreaEditor, useAreaChecks, useAreaDraft } from '../components/RouteAreaMap'
import { contractors } from '../data/sample'
import { useContractors } from '../data/contractorStore'
import { useCollectors, addCollector, nextStaffId, zoneForArea, phoneOk, formatPhone, initialsOf } from '../data/collectorStore'
import { useBins, assignBins } from '../data/binStore'
import { PlacePicker, DEFAULT_PLACE, type Place } from '../components/PlacePicker'
import { getDistrict, getLga } from '../data/abuja'

const steps = [
  { n: 1, label: 'Profile', icon: UserRound },
  { n: 2, label: 'Route area', icon: MapIcon },
  { n: 3, label: 'Review', icon: ListChecks },
] as const

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2">
      {steps.map((s, i) => {
        const done = step > s.n
        const active = step === s.n
        return (
          <li key={s.n} className="flex items-center gap-2">
            <span
              className={cx(
                'flex h-10 items-center gap-2 rounded-full pr-4 pl-1.5 text-[13px] font-semibold transition-colors',
                active ? 'bg-brand text-white' : done ? 'bg-brand-50 text-brand' : 'bg-surface text-ink-3',
              )}
            >
              <span className={cx('grid size-7 place-items-center rounded-full', active ? 'bg-white/15' : done ? 'bg-brand text-white' : 'bg-sunken')}>
                {done ? <Check className="size-3.5" strokeWidth={3} /> : <s.icon className="size-3.5" strokeWidth={2} />}
              </span>
              <span className="hidden sm:inline">{s.label}</span>
            </span>
            {i < steps.length - 1 && <span className={cx('h-px w-6 sm:w-10', done ? 'bg-brand' : 'bg-line')} />}
          </li>
        )
      })}
    </ol>
  )
}

export function NewCollector() {
  const navigate = useNavigate()
  const collectors = useCollectors()
  const bins = useBins()
  const [step, setStep] = useState(1)
  const [touched, setTouched] = useState(false)
  const [staffId] = useState(nextStaffId) // fixed for this form, so it doesn't tick up on save

  // Step 1: profile
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [contractorId, setContractorId] = useState('')
  // Suspended contractors can't take on new collectors
  const available = useContractors().filter((c) => c.status === 'active')
  // Home zone: where the collector lives. Their route must stay inside it.
  // "Add collector in Wuse" links pass ?zone=wuse
  const [params] = useSearchParams()
  const [home, setHome] = useState<Place>(() => {
    const d = getDistrict(params.get('zone') ?? '')
    return d ? { lga: d.lgaId, zone: d.id, area: '' } : DEFAULT_PLACE
  })
  const homeZone = getDistrict(home.zone)

  // Step 2: route area
  const draft = useAreaDraft()
  const checks = useAreaChecks(draft.points, draft.closed, collectors, bins, undefined, homeZone)
  const points = draft.points

  // Step 3: options
  const [takeOver, setTakeOver] = useState(false)

  const profileErrors = {
    name: name.trim().split(/\s+/).filter(Boolean).length < 2 && 'Enter first and last name',
    phone: !phoneOk(phone) && 'Enter an 11-digit Nigerian mobile number, e.g. 0803 123 4567',
    contractor: !contractorId && 'Choose the contractor this collector works for',
    zone: !homeZone && 'Choose the zone this collector lives in',
  }
  const profileValid = !profileErrors.name && !profileErrors.phone && !profileErrors.contractor && !profileErrors.zone

  const { inside, sizeHa, valid: areaValid } = checks
  const insideFree = inside.filter((b) => !b.collectorId)
  const insideTaken = inside.filter((b) => b.collectorId)
  const zone = checks.isPolygon ? zoneForArea(points, home.zone) : null

  const next = () => {
    if (step === 1) {
      setTouched(true)
      if (profileValid) setStep(2)
    } else if (step === 2 && areaValid) setStep(3)
  }

  const save = () => {
    const rec = addCollector({ name: name.trim().replace(/\s+/g, ' '), phone: formatPhone(phone), contractorId, districtId: home.zone, area: points })
    const ids = (takeOver ? inside : insideFree).map((b) => b.id)
    if (ids.length) assignBins(ids, rec.id)
    navigate('/collectors', { state: { created: `${rec.name} created · ${ids.length} ${ids.length === 1 ? 'bin' : 'bins'} assigned` } })
  }


  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/collectors" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
            <ArrowLeft className="size-4" />
            Collectors
          </Link>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">New collector</h1>
        </div>
        <Stepper step={step} />
      </div>

      {/* ---------------- Step 1: profile ---------------- */}
      {step === 1 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="p-6 lg:col-span-7">
            <h2 className="text-[17px] font-semibold">Profile</h2>
            <p className="mt-0.5 text-[13px] text-ink-2">Who the collector is and which contractor they work for.</p>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Full name" error={touched && profileErrors.name}>
                  <input autoFocus className={inputCls} placeholder="e.g. Musa Ibrahim" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
              </div>
              <Field label="Phone number" hint="Used to sign in to the app" error={touched && profileErrors.phone}>
                <input className={inputCls} inputMode="tel" placeholder="0803 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => setPhone(formatPhone(phone))} />
              </Field>
              <Field label="Staff ID" hint="Generated">
                <input className={cx(inputCls, 'bg-sunken text-ink-2')} value={staffId} readOnly tabIndex={-1} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Contractor" error={touched && profileErrors.contractor}>
                  <select className={inputCls} value={contractorId} onChange={(e) => setContractorId(e.target.value)}>
                    <option value="">Choose a contractor…</option>
                    {available.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Home zone" hint="Where they live. Their route stays inside this zone" error={touched && profileErrors.zone}>
                  <PlacePicker value={home} onChange={setHome} showArea={false} selectCls={inputCls} />
                </Field>
              </div>
            </div>
          </Card>

          <div className="flex flex-col gap-4 lg:col-span-5">
            <Card className="p-6">
              <p className="text-[12px] font-medium text-ink-2">Preview</p>
              <div className="mt-4 flex items-center gap-4">
                <Avatar
                  initials={initialsOf(name) || '?'}
                  index={collectors.length}
                  size={56}
                />
                <div className="min-w-0">
                  <div className="truncate text-[18px] font-semibold">{name.trim() || 'New collector'}</div>
                  <div className="text-[13px] text-ink-2">
                    {staffId} · {contractors.find((c) => c.id === contractorId)?.name ?? 'No contractor yet'}
                  </div>
                  {homeZone && <div className="text-[13px] text-ink-2">{homeZone.name} · {getLga(homeZone.lgaId)?.short}</div>}
                </div>
              </div>
            </Card>
            <div className="flex items-start gap-3 rounded-card bg-brand-50 p-5 text-[13px] leading-relaxed text-ink">
              <Info className="mt-0.5 size-4 shrink-0 text-brand" />
              <p>
                Next you’ll draw the area this collector covers, inside their home zone{homeZone ? ` (${homeZone.name})` : ''} so their rounds stay close to where they live. Bins inside it are assigned to them, and their daily walking order is worked out from those bins.
                <span className="mt-2 block text-ink-2">How collectors sign in to the app is still to be decided, so no invite is sent in this prototype.</span>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- Step 2: draw route area ---------------- */}
      {step === 2 && (
        <AreaEditor title={`Draw ${name.split(' ')[0]}’s route area`} draft={draft} checks={checks} collectors={collectors} bins={bins} />
      )}

      {/* ---------------- Step 3: review ---------------- */}
      {step === 3 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="p-6 lg:col-span-7">
            <h2 className="text-[17px] font-semibold">Bins in this area</h2>
            <p className="mt-0.5 text-[13px] text-ink-2">These are assigned to {name.split(' ')[0]} when you create the collector.</p>

            <ul className="mt-5 max-h-[420px] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
              {inside.length === 0 && <li className="p-4 text-[13px] text-ink-2">No bins inside this area yet. New bins created here will be assigned automatically.</li>}
              {inside.map((b) => {
                const owner = collectors.find((c) => c.id === b.collectorId)
                const willAssign = !owner || takeOver
                return (
                  <li key={b.id} className="flex items-center gap-3 px-4 py-3 text-[13px]">
                    <span className={cx('size-2 shrink-0 rounded-full', owner ? 'bg-warn' : 'bg-good')} />
                    <span className="w-20 shrink-0 font-semibold">{b.id}</span>
                    <span className="min-w-0 flex-1 truncate text-ink-2">{b.property}</span>
                    <span className={cx('shrink-0 text-[12px]', willAssign ? 'font-semibold text-good' : 'text-ink-3')}>
                      {owner ? (takeOver ? `Move from ${owner.name.split(' ')[0]}` : `Stays with ${owner.name.split(' ')[0]}`) : 'Assign'}
                    </span>
                  </li>
                )
              })}
            </ul>

            {insideTaken.length > 0 && (
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-warn-50 p-4 text-[13px]">
                <input type="checkbox" className="mt-0.5 size-4 accent-[#063B19]" checked={takeOver} onChange={(e) => setTakeOver(e.target.checked)} />
                <span>
                  <span className="font-semibold">
                    Also move {insideTaken.length} {insideTaken.length === 1 ? 'bin' : 'bins'} already assigned to other collectors
                  </span>
                  <span className="block text-ink-2">They were assigned by hand even though they sit outside their collector’s area.</span>
                </span>
              </label>
            )}
          </Card>

          <div className="flex flex-col gap-4 lg:col-span-5">
            <Card className="p-6">
              <div className="flex items-center gap-4">
                <Avatar
                  initials={initialsOf(name)}
                  index={collectors.length}
                  size={56}
                />
                <div className="min-w-0">
                  <div className="truncate text-[18px] font-semibold">{name.trim()}</div>
                  <div className="text-[13px] text-ink-2">{staffId} · {formatPhone(phone)}</div>
                </div>
              </div>
              <dl className="mt-5 divide-y divide-line text-[13px]">
                {[
                  ['Contractor', contractors.find((c) => c.id === contractorId)?.name],
                  ['LGA', homeZone ? getLga(homeZone.lgaId)?.name : '–'],
                  ['Home zone', homeZone?.name ?? '–'],
                  ['Area', zone ? zone.name : '–'],
                  ['Route area', `${sizeHa.toFixed(1)} ha · ${points.length} corners`],
                  ['Bins to assign', String(takeOver ? inside.length : insideFree.length)],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-2">{k}</dt>
                    <dd className="text-right font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <div className="flex items-start gap-3 rounded-card bg-brand-50 p-5 text-[13px] leading-relaxed">
              <Info className="mt-0.5 size-4 shrink-0 text-brand" />
              <p>The daily walking order is generated from these bins each morning. You can redraw the area later from the collector’s page.</p>
            </div>
          </div>
        </div>
      )}

      {/* Footer actions */}
      <div className="flex items-center justify-between gap-3">
        {step === 1 ? (
          <Link to="/collectors" className="inline-flex h-11 items-center rounded-full border border-line bg-surface px-5 text-[14px] font-semibold hover:bg-sunken">
            Cancel
          </Link>
        ) : (
          <Button variant="ghost" onClick={() => setStep(step - 1)}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        )}
        {step < 3 ? (
          <Button onClick={next} disabled={step === 2 && !areaValid}>
            {step === 1 ? 'Next: draw route area' : 'Next: review'}
            <ArrowRight className="size-4" />
          </Button>
        ) : (
          <Button variant="accent" onClick={save}>
            <Check className="size-4" strokeWidth={2.5} />
            Create collector
          </Button>
        )}
      </div>
    </div>
  )
}
