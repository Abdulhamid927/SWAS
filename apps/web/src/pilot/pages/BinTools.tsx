/* ------------------------------------------------------------------
   Admin tools for households, bins and QR labels (the pilot's real data):
   - Add a household from the office, with its bins and labels
   - Add a bin, change its size or waste type, retire it
   - Put a label on a bin, replace it, or retire a label
   - Put many households on one collector's round at once
   Every change is recorded in the audit log by the server.
------------------------------------------------------------------- */
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Crosshair, Plus, Sparkles, Trash2, TriangleAlert } from 'lucide-react'
import { cx } from '../../components/ui'
import { Button, Drawer, Modal } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { distanceM, pointInPolygon } from '../../lib/geo'
import { api, useApi, type Area, type Bin, type BinRow, type Collector, type HouseholdRow, type PlaceKind, type QrRow, type Signup } from '../api'
import { DAY_SHORT } from '../ui'
import { PilotMap } from '../PilotMap'

/** Same rule as the server: a phone location this good (± metres) fixes a new household's bins where you stand */
const LOCK_ACCURACY_M = 50

export const WASTE_TYPES = ['General', 'Recyclable', 'Organic'] as const
export const SIZES = ['120 L', '240 L', '1,100 L'] as const
type WasteType = (typeof WASTE_TYPES)[number]
type Size = (typeof SIZES)[number]
/** Same distance the server uses to flag a possible duplicate */
const DUPLICATE_M = 20
/** A light check on an email address before the server's own (Add household, Resident account) */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/* ---------------- small shared pieces ---------------- */

/** The two kinds of registration, as the office reads them */
export const KIND_WORDS = ['Household', 'Resident on an estate'] as const

/** A row of pill buttons for one choice (waste type, size) */
export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-ink">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={cx('h-10 rounded-full px-4 text-[13px] font-semibold transition-colors', value === o ? 'swas-gloss bg-brand text-white' : 'bg-sunken text-ink-2 hover:text-ink')}>
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}

/** "Make a new label" in a label picker: the server makes the code; the office prints and delivers it later */
export const NEW_LABEL = 'new'

/** Unused labels to choose from, printed ones first. Labels picked elsewhere in the same form are left out.
    allowNew: first choice is making a new label for this bin (printed and delivered later). */
function LabelSelect({ value, onChange, taken = [], allowNone = true, allowNew = false, label = 'QR label' }: { value: string; onChange: (v: string) => void; taken?: string[]; allowNone?: boolean; allowNew?: boolean; label?: string }) {
  const qr = useApi<{ codes: QrRow[] }>('/qr')
  const free = (qr.data?.codes ?? []).filter((q) => q.state === 'unused' && (q.code === value || !taken.includes(q.code)))
  const printed = free.filter((q) => q.printed_count > 0)
  const unprinted = free.filter((q) => q.printed_count === 0)
  const none = qr.data && !free.length && !allowNew
  return (
    <Field
      label={label}
      hint={value === NEW_LABEL ? 'Made when you save. Print it from To print and deliver.' : qr.data ? `${free.length} unused` : undefined}
      error={none ? 'No unused labels. Make some on the QR codes page.' : undefined}
    >
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={!qr.data} className={cx(inputCls, 'cursor-pointer')}>
        {allowNew && <option value={NEW_LABEL}>Make a new label for this bin</option>}
        {allowNone ? <option value="">No label yet (put one on later)</option> : !allowNew && <option value="">Choose a label</option>}
        {printed.length > 0 && (
          <optgroup label="Printed, ready to stick on now">
            {printed.map((q) => (
              <option key={q.code} value={q.code}>
                {q.code}
              </option>
            ))}
          </optgroup>
        )}
        {unprinted.length > 0 && (
          <optgroup label="Not printed yet">
            {unprinted.map((q) => (
              <option key={q.code} value={q.code}>
                {q.code} (print it before it goes on the bin)
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </Field>
  )
}

/** Collectors who can be given a round: approved and switched on */
export function useWorkingCollectors() {
  const team = useApi<{ collectors: Collector[] }>('/collectors')
  return { list: (team.data?.collectors ?? []).filter((c) => c.active && c.status === 'approved'), loading: team.loading && !team.data }
}

/** The collector who already has the most households in these areas, as a suggestion */
function suggestCollector(areaIds: (string | null)[], all: HouseholdRow[], working: Collector[]) {
  const want = new Set(areaIds.filter(Boolean))
  if (!want.size) return null
  const count = new Map<string, number>()
  for (const h of all) if (h.collector_id && h.area_id && want.has(h.area_id)) count.set(h.collector_id, (count.get(h.collector_id) ?? 0) + 1)
  const best = [...count.entries()].filter(([id]) => working.some((c) => c.id === id)).sort((a, b) => b[1] - a[1])[0]
  return best ? { collector: working.find((c) => c.id === best[0])!, households: best[1] } : null
}

export function useSubmit<T>(fn: () => Promise<T>, onDone: (r: T) => void) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      onDone(await fn())
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return { busy, err, go }
}

export function Cancel({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" onClick={onClick}>
      Cancel
    </Button>
  )
}

export function Err({ children }: { children: ReactNode }) {
  return children ? <p className="text-[13px] font-medium text-bad">{children}</p> : null
}

/* ---------------- shared by Add household and Approve sign-up ---------------- */

/** The map for placing a household's pin: drawn areas (the pin's one highlighted) and registered households as grey dots */
function PinMap({ height, areas, highlight, households, pin, onMapClick }: { height: number; areas: Area[]; highlight?: string; households: HouseholdRow[]; pin: [number, number] | null; onMapClick: (p: [number, number]) => void }) {
  return (
    <PilotMap
      height={height}
      areas={areas.map((a) => ({ id: a.id, name: a.name, polygon: a.polygon, highlight: a.id === highlight }))}
      points={households.map((h) => ({ id: h.id, lat: h.lat, lng: h.lng, color: '#8a9190', label: h.address }))}
      pin={pin}
      onMapClick={onMapClick}
    />
  )
}

/** Collection days, Monday first, with quick presets.
    required: no days is an error (Add household); otherwise it's fine and can be set later (Approve sign-up). */
export function DaysPicker({ days, setDays, required = false }: { days: number[]; setDays: React.Dispatch<React.SetStateAction<number[]>>; required?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold">Collection days</span>
      <div className="flex flex-wrap gap-1.5">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const on = days.includes(d)
          return (
            <button key={d} type="button" aria-pressed={on} onClick={() => setDays((s) => (on ? s.filter((x) => x !== d) : [...s, d]))} className={cx('h-10 w-12 rounded-full text-[13px] font-semibold transition-colors', on ? 'swas-gloss bg-brand text-white' : 'bg-sunken text-ink-2 hover:text-ink')}>
              {DAY_SHORT[d]}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {DAY_PRESETS.map(([label, v]) => (
          <button key={label} type="button" onClick={() => setDays(v)} className="rounded-full border border-line px-3 py-1 text-[12px] font-medium text-ink-2 hover:border-brand hover:text-brand">
            {label}
          </button>
        ))}
      </div>
      {!days.length && (required ? <span className="text-[12px] font-medium text-bad">Choose at least one day</span> : <span className="text-[12px] text-ink-2">No days yet. You can set them later on the household page.</span>)}
    </div>
  )
}

/** The bins of a new household, each with its waste type and size, up to 6.
    labels: pick or make each bin's label (Add household). canBeEmpty: every bin can be removed (Approve sign-up); otherwise one always stays. */
export function BinsEditor({ bins, setBins, labels = false, canBeEmpty = false }: { bins: DraftBin[]; setBins: React.Dispatch<React.SetStateAction<DraftBin[]>>; labels?: boolean; canBeEmpty?: boolean }) {
  const taken = bins.map((b) => b.qrCode).filter((c) => c && c !== NEW_LABEL)
  const change = (key: number, patch: Partial<DraftBin>) => setBins((s) => s.map((x) => (x.key === key ? { ...x, ...patch } : x)))
  return (
    <>
      {bins.map((b, i) => (
        <div key={b.key} className="flex flex-col gap-3 rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold">Bin {i + 1}</span>
            {(canBeEmpty || bins.length > 1) && (
              <button type="button" onClick={() => setBins((s) => s.filter((x) => x.key !== b.key))} aria-label={`Remove bin ${i + 1}`} className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-bad-50 hover:text-bad">
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
          <Choice label="Waste type" options={WASTE_TYPES} value={b.wasteType} onChange={(v) => change(b.key, { wasteType: v })} />
          <Choice label="Size" options={SIZES} value={b.size} onChange={(v) => change(b.key, { size: v })} />
          {labels && <LabelSelect value={b.qrCode} taken={taken} allowNew onChange={(v) => change(b.key, { qrCode: v })} />}
        </div>
      ))}
      {canBeEmpty && !bins.length && <p className="text-[13px] text-ink-2">No bins. You can add them later on the household page.</p>}
      {bins.length < 6 && (
        <button type="button" onClick={() => setBins((s) => [...s, { key: Math.max(0, ...s.map((x) => x.key)) + 1, wasteType: 'General', size: '240 L', qrCode: NEW_LABEL }])} className="inline-flex items-center gap-1.5 self-start rounded-full border border-dashed border-line px-4 py-2 text-[13px] font-semibold text-ink-2 hover:border-brand hover:text-brand">
          <Plus className="size-4" /> Add another bin
        </button>
      )}
    </>
  )
}

/* ---------------- add a household ---------------- */

interface DraftBin {
  key: number
  wasteType: WasteType
  size: Size
  qrCode: string
}

export const DAY_PRESETS: [string, number[]][] = [
  ['Mon · Wed · Fri', [1, 3, 5]],
  ['Tue · Thu · Sat', [2, 4, 6]],
  ['Daily', [0, 1, 2, 3, 4, 5, 6]],
  ['Weekly (Sat)', [6]],
]

/** Add a household from the office (a phone call, a walk-in, a list from AEPB).
    Its bins sit at the pin until a collector's first scan at the bin sets their exact spot. */
export function AddHouseholdDrawer({ onClose, onDone }: { onClose: () => void; onDone: (id: string, note: string) => void }) {
  const households = useApi<{ households: HouseholdRow[] }>('/households')
  const areas = useApi<{ areas: Area[] }>('/areas')
  const working = useWorkingCollectors()
  const [pin, setPin] = useState<[number, number] | null>(null)
  // Set only while the pin is the phone's own location: a good fix fixes the bins there at once
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const [locating, setLocating] = useState(false)
  const [address, setAddress] = useState('')
  const [district, setDistrict] = useState('')
  const [days, setDays] = useState<number[]>([1, 3, 5])
  const [collectorId, setCollectorId] = useState<string | null>(null) // null: not chosen yet, use the suggestion
  const [note, setNote] = useState('')
  // Who is registering: a household (the owner) or a resident on a big estate (their own bins and their house or flat)
  const [kindWord, setKindWord] = useState<(typeof KIND_WORDS)[number]>(KIND_WORDS[0])
  const kind: PlaceKind = kindWord === KIND_WORDS[0] ? 'household' : 'resident'
  const [unit, setUnit] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [consent, setConsent] = useState(false)
  // Optional: gives the household a sign-in to the residents' dashboard straight away
  const [email, setEmail] = useState('')
  const [bins, setBins] = useState<DraftBin[]>([{ key: 1, wasteType: 'General', size: '240 L', qrCode: NEW_LABEL }])

  const all = households.data?.households ?? []
  const areaList = areas.data?.areas ?? []
  const area = pin ? areaList.find((a) => pointInPolygon(pin, a.polygon)) : undefined
  // Residents share an estate's address on purpose: no duplicate warning for them, and none because of a resident nearby
  const near = pin && kind === 'household' ? all.find((h) => h.kind !== 'resident' && distanceM(pin, [h.lat, h.lng]) <= DUPLICATE_M) : undefined
  const sameAddress = pin && kind === 'resident' ? all.filter((h) => distanceM(pin, [h.lat, h.lng]) <= DUPLICATE_M).length : 0
  // Suggest whoever already collects most in this area; outside every area, whoever collects the nearest household
  const suggestion = useMemo(() => {
    if (!pin) return null
    const byArea = area ? suggestCollector([area.id], all, working.list) : null
    if (byArea) return { collector: byArea.collector, why: `already collects ${byArea.households} household${byArea.households === 1 ? '' : 's'} in ${area!.name}` }
    const nearest = all
      .filter((h) => h.collector_id && working.list.some((c) => c.id === h.collector_id))
      .map((h) => ({ h, d: distanceM(pin, [h.lat, h.lng]) }))
      .sort((a, b) => a.d - b.d)[0]
    if (nearest && nearest.d <= 1000) return { collector: working.list.find((c) => c.id === nearest.h.collector_id)!, why: `collects the nearest household, ${Math.round(nearest.d)} m away` }
    return null
  }, [pin, area, all, working.list])
  const chosen = collectorId ?? suggestion?.collector.id ?? ''

  // The person: optional for a household (all or nothing), required for a resident. Never saved without their agreement.
  const personGiven = !!(name.trim() || phone.trim())
  const personOk = name.trim().length >= 2 && phone.replace(/\D/g, '').length >= 7 && consent
  const residentOk = (kind === 'resident' ? personOk : !personGiven || personOk) && (kind === 'household' || unit.trim().length >= 1)
  const emailOk = !email.trim() || EMAIL_RE.test(email.trim())
  const ok = !!pin && address.trim().length >= 3 && days.length > 0 && residentOk && emailOk

  const useMyLocation = () => {
    if (!navigator.geolocation) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPin([Number(p.coords.latitude.toFixed(6)), Number(p.coords.longitude.toFixed(6))])
        setAccuracy(Math.round(p.coords.accuracy))
        setLocating(false)
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }

  const { busy, err, go } = useSubmit(
    () =>
      api<{ household: { id: string }; bins: { code: string }[]; labelsMade: string[]; duplicate: boolean }>('/households', {
        body: {
          kind,
          unit: kind === 'resident' ? unit.trim() : undefined,
          address: address.trim(),
          district: district.trim() || undefined,
          lat: pin![0],
          lng: pin![1],
          accuracy: accuracy ?? undefined,
          days,
          collectorId: chosen || null,
          accessNote: note.trim() || undefined,
          resident: personGiven ? { fullName: name.trim(), phone: phone.trim(), consent: true } : undefined,
          residentEmail: email.trim() || undefined,
          bins: bins.map((b) => ({ wasteType: b.wasteType, size: b.size, qrCode: b.qrCode || null })),
        },
      }),
    (r) => {
      const n = r.labelsMade.length
      const parts = [
        r.duplicate ? 'Household added. It’s close to another one, so it’s waiting in Review.' : `${kind === 'resident' ? 'Resident' : 'Household'} added${r.bins.length ? ` with ${r.bins.length} bin${r.bins.length === 1 ? '' : 's'}` : ''}.`,
        n ? `${n} label${n === 1 ? '' : 's'} made. ${n === 1 ? 'It’s' : 'They’re'} in To print and deliver.` : '',
        accuracy != null && accuracy <= LOCK_ACCURACY_M && r.bins.length ? 'Bins are fixed at your location.' : '',
        email.trim() ? 'The sign-in is ready. Send the sign-in instructions from the household page.' : '',
      ]
      onDone(r.household.id, parts.filter(Boolean).join(' '))
    },
  )

  return (
    <Drawer
      open
      onClose={onClose}
      title={kind === 'resident' ? 'Add a resident' : 'Add a household'}
      subtitle="At the house (tap Use my location) or from the office. Each bin gets its own label, printed and delivered afterwards."
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={!ok || busy} onClick={go}>
            {busy ? 'Adding…' : kind === 'resident' ? 'Add resident' : 'Add household'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {/* Who */}
        <section className="flex flex-col gap-2">
          <Choice label="Who is registering?" options={KIND_WORDS} value={kindWord} onChange={setKindWord} />
          <p className="text-[12px] text-ink-2">
            {kind === 'household' ? 'The owner of a house, compound or small estate. Everyone there shares its bins; the owner can list the flats or units later.' : 'One person on a big estate that shares one address. They get their own bins.'}
          </p>
        </section>

        {/* Where */}
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-semibold">Where is it?</h3>
            <button type="button" onClick={useMyLocation} disabled={locating} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline disabled:opacity-60">
              <Crosshair className="size-4" /> {locating ? 'Finding you…' : 'Use my location'}
            </button>
          </div>
          <PinMap height={260} areas={areaList} highlight={area?.id} households={all} pin={pin} onMapClick={(p) => (setPin(p), setAccuracy(null))} />
          <p className="text-[12px] text-ink-2">
            {pin ? `Pin at ${pin[0].toFixed(5)}, ${pin[1].toFixed(5)} · ${area ? `inside ${area.name}` : 'outside every pilot area'}. Click again to move it.` : 'Click the map where the household’s gate is. Grey dots are households already registered.'}
          </p>
          {near && (
            <p className="flex items-start gap-2 rounded-2xl bg-warn-50 px-3 py-2.5 text-[13px] font-medium text-warn">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <span>
                Within {DUPLICATE_M} m of <Link to={`/households/${near.id}`} className="underline">{near.address}</Link>. If it’s the same place, add a bin to that household instead.
              </span>
            </p>
          )}
          {sameAddress > 0 && <p className="text-[12px] text-ink-2">{sameAddress} other{sameAddress === 1 ? '' : 's'} already registered at this pin.</p>}
          <Field label={kind === 'resident' ? 'Estate address' : 'Address'}>
            <input className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={kind === 'resident' ? 'e.g. Sunrise Estate, Lokogoma' : 'e.g. Plot 12, Ahmadu Bello Way'} maxLength={200} />
          </Field>
          {kind === 'resident' && (
            <Field label="House or flat on the estate">
              <input className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. Block C, Flat 4" maxLength={60} />
            </Field>
          )}
          <Field label="District" hint="Optional">
            <input className={inputCls} value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Garki II" maxLength={100} />
          </Field>
        </section>

        {/* When and who */}
        <section className="flex flex-col gap-3">
          <h3 className="text-[15px] font-semibold">Collection</h3>
          <DaysPicker days={days} setDays={setDays} required />
          <Field label="Collector" error={!chosen && 'On nobody’s round until you choose a collector.'}>
            <select value={chosen} onChange={(e) => setCollectorId(e.target.value)} disabled={working.loading} className={cx(inputCls, 'cursor-pointer')}>
              <option value="">No collector yet</option>
              {working.list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </Field>
          {suggestion && (
            <p className="-mt-1 flex items-center gap-1.5 text-[12px] text-ink-2">
              <Sparkles className="size-3.5 text-accent" /> Suggested: {suggestion.collector.name}, who {suggestion.why}.
            </p>
          )}
          <Field label="Access note" hint={`${note.trim().length}/200 · optional`}>
            <input className={inputCls} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Ask the security man at the gate" />
          </Field>
        </section>

        {/* Bins */}
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-semibold">Bins</h3>
            <span className="text-[12px] text-ink-2">Each bin gets its own label</span>
          </div>
          <BinsEditor bins={bins} setBins={setBins} labels />
          <p className="text-[12px] text-ink-2">The bins sit at the pin for now. The collector’s first scan at each bin sets its exact spot, so later scans are checked against it.</p>
        </section>

        {/* The owner or the resident, only with their agreement */}
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-semibold">{kind === 'resident' ? 'Resident' : 'Owner'}</h3>
            {kind === 'household' && <span className="text-[12px] text-ink-2">Optional</span>}
          </div>
          {(
            <>
              <Field label="Full name">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              </Field>
              <Field label="Phone">
                <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={20} placeholder="e.g. 0803 123 4567" />
              </Field>
              <label className="flex items-start gap-3 rounded-2xl bg-sunken p-3 text-[13px]">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[#063B19]" />
                <span>The {kind === 'resident' ? 'resident' : 'owner'} agreed to SWAS storing their name and phone for waste collection. You’re recorded as the person who took their agreement.</span>
              </label>
            </>
          )}
          <Field label="Email for their sign-in" hint="Optional" error={!emailOk && 'That doesn’t look like an email address.'}>
            <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} inputMode="email" autoComplete="off" placeholder="e.g. name@example.com" />
          </Field>
          <p className="-mt-1 text-[12px] text-ink-2">Gives the {kind === 'resident' ? 'resident' : 'owner'} a sign-in to the residents’ dashboard, where they see their pickups and send reports. It’s approved straight away.</p>
        </section>
        <Err>{err}</Err>
      </div>
    </Drawer>
  )
}

/* ---------------- approve a resident's self sign-up as a new household ---------------- */

/** Prefilled from the sign-up (address, district, pin, bins). The office sets the days and collector; both may stay empty ("Not on a round").
    Saving makes the household, the resident's row, the bins and a new label per bin, waiting in To print and deliver. */
export function ApproveSignupDrawer({ s, onClose, onDone }: { s: Signup; onClose: () => void; onDone: (householdId: string, note: string) => void }) {
  const households = useApi<{ households: HouseholdRow[] }>('/households')
  const areas = useApi<{ areas: Area[] }>('/areas')
  const working = useWorkingCollectors()
  const f = s.signup ?? {}
  const start: [number, number] | null = typeof f.lat === 'number' && typeof f.lng === 'number' ? [f.lat, f.lng] : null
  const [pin, setPin] = useState<[number, number] | null>(start)
  const [address, setAddress] = useState(f.address ?? '')
  const [district, setDistrict] = useState(f.district ?? '')
  const [days, setDays] = useState<number[]>([])
  const [collectorId, setCollectorId] = useState('')
  const [note, setNote] = useState(f.accessNote ?? '')
  const okType = (v: string): v is WasteType => (WASTE_TYPES as readonly string[]).includes(v)
  const okSize = (v: string): v is Size => (SIZES as readonly string[]).includes(v)
  const [bins, setBins] = useState<DraftBin[]>(() => (f.bins ?? []).map((b, i) => ({ key: i + 1, wasteType: okType(b.wasteType) ? b.wasteType : 'General', size: okSize(b.size) ? b.size : '240 L', qrCode: NEW_LABEL })))

  const all = households.data?.households ?? []
  const areaList = areas.data?.areas ?? []
  const area = pin ? areaList.find((a) => pointInPolygon(pin, a.polygon)) : undefined
  const near = pin ? all.filter((h) => distanceM(pin, [h.lat, h.lng]) <= DUPLICATE_M) : []
  const moved = !!pin && !!start && (pin[0] !== start[0] || pin[1] !== start[1])
  const ok = !!pin && address.trim().length >= 3

  const { busy, err, go } = useSubmit(
    () =>
      api<{ household: { id: string }; labels: number; emailed: boolean }>(`/review/signups/${s.id}/approve`, {
        body: {
          address: address.trim(),
          district: district.trim() || undefined,
          lat: pin![0],
          lng: pin![1],
          // The phone's accuracy only holds while the pin is where the resident put it
          accuracy: !moved && f.accuracy != null ? f.accuracy : undefined,
          days,
          collectorId: collectorId || null,
          accessNote: note.trim() || undefined,
          bins: bins.map((b) => ({ wasteType: b.wasteType, size: b.size })),
        },
      }),
    (r) =>
      onDone(
        r.household.id,
        [
          `${s.name} approved.`,
          r.labels ? `${r.labels} label${r.labels === 1 ? '' : 's'} made. ${r.labels === 1 ? 'It’s' : 'They’re'} in To print and deliver.` : '',
          r.emailed ? 'They’ve been emailed.' : 'The approval email couldn’t be sent, so let them know another way.',
        ]
          .filter(Boolean)
          .join(' '),
      ),
  )

  return (
    <Drawer
      open
      onClose={onClose}
      title={s.kind === 'resident' ? 'Approve as a new resident' : 'Approve as a new household'}
      subtitle={`From ${s.name}’s sign-up${s.kind === 'resident' ? `, a resident on an estate (${s.unit ?? 'house or flat not given'})` : ''}. Check the address, pin and bins, then set the collection days and collector.`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={!ok || busy} onClick={go}>
            {busy ? 'Approving…' : 'Approve'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <h3 className="text-[15px] font-semibold">Where is it?</h3>
          <PinMap height={240} areas={areaList} highlight={area?.id} households={all} pin={pin} onMapClick={setPin} />
          <p className="text-[12px] text-ink-2">
            {pin ? `Pin at ${pin[0].toFixed(5)}, ${pin[1].toFixed(5)} · ${area ? `inside ${area.name}` : 'outside any area'}. ${moved ? 'Moved from where the resident put it.' : 'Where the resident put it.'} Click to move it.` : 'The resident didn’t put a pin. Click the map where the gate is.'}
          </p>
          {near.length > 0 && (
            <p className="flex items-start gap-2 rounded-2xl bg-warn-50 px-3 py-2.5 text-[13px] font-medium text-warn">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <span>Within {DUPLICATE_M} m of {near.map((h) => h.address).join(', ')}. If it’s the same place, link the sign-up to that household instead.</span>
            </p>
          )}
          <Field label="Address">
            <input className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} />
          </Field>
          <Field label="District" hint="Optional">
            <input className={inputCls} value={district} onChange={(e) => setDistrict(e.target.value)} maxLength={100} />
          </Field>
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-[15px] font-semibold">Collection</h3>
          <DaysPicker days={days} setDays={setDays} />
          <Field label="Collector">
            <select value={collectorId} onChange={(e) => setCollectorId(e.target.value)} disabled={working.loading} className={cx(inputCls, 'cursor-pointer')}>
              <option value="">Not on a round</option>
              {working.list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Access note" hint={`${note.trim().length}/200 · optional`}>
            <input className={inputCls} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Blue gate, ring the bell" />
          </Field>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-semibold">Bins</h3>
            <span className="text-[12px] text-ink-2">A new label is made for each one</span>
          </div>
          <BinsEditor bins={bins} setBins={setBins} canBeEmpty />
        </section>
        <Err>{err}</Err>
      </div>
    </Drawer>
  )
}

/* ---------------- one bin ---------------- */

export function AddBinDialog({ householdId, onClose, onDone }: { householdId: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [wasteType, setWasteType] = useState<WasteType>('General')
  const [size, setSize] = useState<Size>('240 L')
  const [qrCode, setQrCode] = useState('')
  const { busy, err, go } = useSubmit(() => api<{ bin: { code: string } }>('/bins', { body: { propertyId: householdId, wasteType, size, qrCode: qrCode || null } }), (r) => onDone(`Bin ${r.bin.code} added${qrCode === NEW_LABEL ? ' with a new label, waiting to print' : ''}`))
  return (
    <Modal
      open
      onClose={onClose}
      title="Add a bin"
      subtitle="It sits at the household’s pin until the collector’s first scan at the bin sets its exact spot."
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={busy} onClick={go}>
            {busy ? 'Adding…' : 'Add bin'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Choice label="Waste type" options={WASTE_TYPES} value={wasteType} onChange={setWasteType} />
        <Choice label="Size" options={SIZES} value={size} onChange={setSize} />
        <LabelSelect value={qrCode} onChange={setQrCode} allowNew />
        <Err>{err}</Err>
      </div>
    </Modal>
  )
}

export function EditBinDialog({ bin, onClose, onDone }: { bin: Bin; onClose: () => void; onDone: (msg: string) => void }) {
  const [wasteType, setWasteType] = useState<WasteType>((WASTE_TYPES as readonly string[]).includes(bin.waste_type) ? (bin.waste_type as WasteType) : 'General')
  const [size, setSize] = useState<Size>((SIZES as readonly string[]).includes(bin.size) ? (bin.size as Size) : '240 L')
  const changed = wasteType !== bin.waste_type || size !== bin.size
  const { busy, err, go } = useSubmit(() => api(`/bins/${bin.id}`, { method: 'PATCH', body: { wasteType, size } }), () => onDone(`${bin.code} saved`))
  return (
    <Modal
      open
      onClose={onClose}
      title={`Change ${bin.code}`}
      subtitle="The collector’s phone gets the change at its next sync."
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={!changed || busy} onClick={go}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Choice label="Waste type" options={WASTE_TYPES} value={wasteType} onChange={setWasteType} />
        <Choice label="Size" options={SIZES} value={size} onChange={setSize} />
        <Err>{err}</Err>
      </div>
    </Modal>
  )
}

/** Put a label on a bin, or replace its label. The old one is retired for good. */
export function LabelDialog({ bin, onClose, onDone }: { bin: Pick<Bin, 'id' | 'code' | 'qr_code'>; onClose: () => void; onDone: (msg: string) => void }) {
  const [qrCode, setQrCode] = useState(NEW_LABEL)
  const replacing = !!bin.qr_code
  const { busy, err, go } = useSubmit(
    () => api<{ bin: { qr_code: string }; made: boolean }>(`/bins/${bin.id}/qr`, { method: 'PUT', body: { qrCode } }),
    (r) => {
      const code = r.bin.qr_code
      const what = r.made ? `has new label ${code}, waiting to print` : replacing ? `now has ${code}` : `has label ${code}`
      onDone(`${bin.code} ${what}.${replacing ? ` ${bin.qr_code} is retired.` : ''}`)
    },
  )
  return (
    <Modal
      open
      onClose={onClose}
      title={replacing ? `Replace the label on ${bin.code}` : `Put a label on ${bin.code}`}
      subtitle={replacing ? `${bin.qr_code} will be retired for good, so a lost or copied label can’t be scanned again. Stick the new label on the bin before the next pickup.` : 'Stick the printed label on the bin. The collector scans it at every pickup.'}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={!qrCode || busy} onClick={go}>
            {busy ? 'Saving…' : replacing ? 'Replace label' : 'Put label on bin'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <LabelSelect value={qrCode} onChange={setQrCode} allowNone={false} allowNew label="New label" />
        <Err>{err}</Err>
      </div>
    </Modal>
  )
}

export function RetireBinDialog({ bin, onClose, onDone }: { bin: Pick<Bin, 'id' | 'code' | 'qr_code'>; onClose: () => void; onDone: (msg: string) => void }) {
  const [reason, setReason] = useState('')
  const { busy, err, go } = useSubmit(() => api(`/bins/${bin.id}/retire`, { body: { reason: reason.trim() } }), () => onDone(`${bin.code} retired`))
  return (
    <Modal
      open
      onClose={onClose}
      title={`Retire ${bin.code}?`}
      subtitle={`It leaves the collector’s rounds and can’t be scanned.${bin.qr_code ? ` Its label ${bin.qr_code} is retired too.` : ''} Its pickup history stays. This can’t be undone; add a new bin if it comes back.`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button variant="danger" disabled={reason.trim().length < 3 || busy} onClick={go}>
            {busy ? 'Retiring…' : 'Retire bin'}
          </Button>
        </>
      }
    >
      <Field label="Reason" hint="Kept with the record" error={err ?? undefined}>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Bin stolen, household moved out" autoFocus maxLength={200} />
      </Field>
    </Modal>
  )
}

/* ---------------- one label ---------------- */

export function RetireLabelDialog({ code, binCode, onClose, onDone }: { code: string; binCode: string | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [reason, setReason] = useState('')
  const { busy, err, go } = useSubmit(() => api(`/qr/${code}/retire`, { body: { reason: reason.trim() } }), () => onDone(binCode ? `${code} retired. Put a new label on ${binCode}.` : `${code} retired`))
  return (
    <Modal
      open
      onClose={onClose}
      title={`Retire ${code}?`}
      subtitle={`It can never be used again.${binCode ? ` ${binCode} will have no label until you put a new one on it, and the collector can’t scan it until then.` : ''} This can’t be undone.`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button variant="danger" disabled={reason.trim().length < 3 || busy} onClick={go}>
            {busy ? 'Retiring…' : 'Retire label'}
          </Button>
        </>
      }
    >
      <Field label="Reason" hint="Kept with the record" error={err ?? undefined}>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Label torn, printed twice by mistake" autoFocus maxLength={200} />
      </Field>
    </Modal>
  )
}

/** From the QR codes page: put an unused label on a bin that has none */
/* ---------------- labels delivered (handed over or put up) ---------------- */

const PLACES = ['On the bin', 'On the gate or wall'] as const
const placeOf = (p: (typeof PLACES)[number]) => (p === 'On the bin' ? 'bin' : 'property')
const todayAbuja = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date())

/** Mark a household's printed labels as delivered, and where each one went, so a new collector knows where to look */
export function DeliverDialog({
  household,
  labels,
  onClose,
  onDone,
}: {
  household: { id: string; address: string }
  labels: { code: string; bin_code: string; waste_type: string; size: string; placed_on: 'bin' | 'property' | null }[]
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const [where, setWhere] = useState<Record<string, (typeof PLACES)[number]>>(() => Object.fromEntries(labels.map((l) => [l.code, l.placed_on === 'property' ? PLACES[1] : PLACES[0]])))
  const today = todayAbuja()
  const [date, setDate] = useState(today)
  const { busy, err, go } = useSubmit(
    () =>
      api<{ delivered: number }>('/qr/delivered', {
        body: { labels: labels.map((l) => ({ code: l.code, placedOn: placeOf(where[l.code]) })), deliveredAt: date && date !== today ? new Date(`${date}T12:00:00+01:00`).toISOString() : undefined },
      }),
    (r) => onDone(`${r.delivered} label${r.delivered === 1 ? '' : 's'} marked delivered at ${household.address}`),
  )
  return (
    <Modal
      open
      onClose={onClose}
      title="Mark labels delivered"
      subtitle={`${household.address}. Say where each label went, so the collector knows where to look.`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={!labels.length || !date || busy} onClick={go}>
            {busy ? 'Saving…' : `Mark ${labels.length} delivered`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {labels.map((l) => (
          <Choice key={l.code} label={`${l.waste_type} ${l.size} · ${l.code} (${l.bin_code})`} options={PLACES} value={where[l.code]} onChange={(v) => setWhere((s) => ({ ...s, [l.code]: v }))} />
        ))}
        <Field label="Delivered on" hint="Today unless it went up earlier">
          <input type="date" className={inputCls} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Err>{err}</Err>
      </div>
    </Modal>
  )
}

export function PutOnBinDialog({ code, onClose, onDone }: { code: string; onClose: () => void; onDone: (msg: string) => void }) {
  const bins = useApi<{ bins: BinRow[] }>('/bins')
  const [text, setText] = useState('')
  const [binId, setBinId] = useState('')
  const free = (bins.data?.bins ?? []).filter((b) => !b.qr_code && !b.retired_at)
  const t = text.trim().toLowerCase()
  const shown = t ? free.filter((b) => b.code.toLowerCase().includes(t) || b.address.toLowerCase().includes(t)) : free
  const bin = free.find((b) => b.id === binId)
  const { busy, err, go } = useSubmit(() => api(`/bins/${binId}/qr`, { method: 'PUT', body: { qrCode: code } }), () => onDone(`${code} is on ${bin?.code}`))
  return (
    <Modal
      open
      onClose={onClose}
      title={`Put ${code} on a bin`}
      subtitle="Bins without a label. To replace a label on a bin, open the bin’s household instead."
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={!bin || busy} onClick={go}>
            {busy ? 'Saving…' : bin ? `Put on ${bin.code}` : 'Choose a bin'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search bin code or address" aria-label="Search bins" autoFocus />
        <ul className="flex max-h-[300px] flex-col gap-1 overflow-y-auto" role="listbox" aria-label="Bins without a label">
          {shown.map((b) => (
            <li key={b.id}>
              <button type="button" role="option" aria-selected={b.id === binId} onClick={() => setBinId(b.id)} className={cx('flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left text-[14px] transition-colors', b.id === binId ? 'bg-brand-50 ring-2 ring-brand/30' : 'hover:bg-sunken')}>
                <span className="min-w-0">
                  <span className="block font-semibold">{b.code}</span>
                  <span className="block truncate text-[12px] text-ink-2">{b.address}</span>
                </span>
                <span className="shrink-0 text-[12px] text-ink-2">
                  {b.size} · {b.waste_type}
                </span>
              </button>
            </li>
          ))}
          {bins.data && !shown.length && <li className="px-3 py-6 text-center text-[13px] text-ink-2">{free.length ? 'No bin matches.' : 'Every bin in service has a label.'}</li>}
        </ul>
        <Err>{err}</Err>
      </div>
    </Modal>
  )
}

/* ---------------- many households to one round ---------------- */

export function AssignDialog({ selected, all, onClose, onDone }: { selected: HouseholdRow[]; all: HouseholdRow[]; onClose: () => void; onDone: (msg: string) => void }) {
  const working = useWorkingCollectors()
  const suggestion = suggestCollector(
    selected.map((h) => h.area_id),
    all.filter((h) => !selected.some((s) => s.id === h.id)),
    working.list,
  )
  const [pick, setPick] = useState<string | null>(null)
  const chosen = pick ?? suggestion?.collector.id ?? ''
  const who = working.list.find((c) => c.id === chosen)
  const already = selected.filter((h) => h.collector_id === chosen).length
  const { busy, err, go } = useSubmit(
    () => api<{ updated: number }>('/households/round', { body: { ids: selected.map((h) => h.id), collectorId: chosen || null } }),
    (r) => onDone(chosen ? `${r.updated} household${r.updated === 1 ? '' : 's'} on ${who?.name}’s round` : `${r.updated} household${r.updated === 1 ? '' : 's'} taken off every round`),
  )
  return (
    <Modal
      open
      onClose={onClose}
      title={`Assign ${selected.length} household${selected.length === 1 ? '' : 's'}`}
      subtitle="They show on this collector’s phone on their collection days, from its next sync."
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button disabled={busy || working.loading} onClick={go}>
            {busy ? 'Saving…' : chosen ? `Assign to ${who?.name ?? 'collector'}` : 'Take off every round'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Collector">
          <select value={chosen} onChange={(e) => setPick(e.target.value)} disabled={working.loading} className={cx(inputCls, 'cursor-pointer')}>
            <option value="">Nobody (take them off every round)</option>
            {working.list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </Field>
        {suggestion && (
          <p className="flex items-center gap-1.5 text-[12px] text-ink-2">
            <Sparkles className="size-3.5 text-accent" /> Suggested: {suggestion.collector.name}, who already collects {suggestion.households} other household{suggestion.households === 1 ? '' : 's'} in the same area.
          </p>
        )}
        {!chosen && <p className="text-[13px] font-medium text-warn">Nobody will collect from these households, and their pickups won’t count as missed.</p>}
        {chosen && already > 0 && <p className="text-[12px] text-ink-2">{already} of them are already on this round.</p>}
        <Err>{err}</Err>
      </div>
    </Modal>
  )
}
