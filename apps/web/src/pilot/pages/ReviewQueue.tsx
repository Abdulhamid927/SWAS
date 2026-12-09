/* ------------------------------------------------------------------
   Review: things from the field that need an admin's yes or no.
   - Possible duplicates: a household registered within 20 m of another.
     Same place → merge into one. Different places → clear the warning.
   - Corrections: a collector asked to fix a record already on the
     server. Approve applies it; reject sends the reason to their phone.
   - Sign-ups: residents who signed themselves up and confirmed their
     email. Approve as a new household (labels made, to print and
     deliver), link to a household already registered, or reject with
     a reason. The resident is emailed either way.
   Every decision goes into the audit log.
------------------------------------------------------------------- */
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Face } from '../pictures'
import { ArrowRight, Copy, GitMerge, Split, Check, X, TriangleAlert, MapPin, ScrollText, ExternalLink, UserPlus, Link2, Mail, Phone } from 'lucide-react'
import { Card, PillToggle, StatusChip, cx } from '../../components/ui'
import { Modal, Toast, Button } from '../../components/overlay'
import { inputCls } from '../../components/form'
import { api, ApiError, useApi, type HouseholdRow, type Signup } from '../api'
import { ApproveSignupDrawer } from './BinTools'
import { PilotMap } from '../PilotMap'
import { PageHeader, PilotGate, ErrorLine, Empty, Loading, fmtDate, fmtDateTime, daysLabel, ago } from '../ui'
import { useRole } from '../../auth/auth'

interface House {
  id: string
  address: string
  district: string | null
  lat: number
  lng: number
  registered_at: string
  collection_days: number[]
  access_note: string | null
  area_name: string | null
  registered_by_name: string | null
  collector_name: string | null
  residents: { full_name: string | null; phone: string | null; erased: boolean }[]
  bins: { code: string; size: string; waste_type: string }[]
  scans: number
  last_collected: string | null
}
interface Duplicate {
  id: string
  distance_m: number
  incoming: House
  existing: House
}
interface Correction {
  id: string
  kind: 'scan_result' | 'bin_size' | 'waste_type' | 'address'
  label: string
  property_id: string | null
  address: string | null
  from_words: string
  to_words: string
  current_words: string | null
  target_gone: boolean
  to_value: string
  note: string | null
  created_at: string
  status: 'pending' | 'approved' | 'rejected'
  decided_at: string | null
  decision_note: string | null
  decided_by_name: string | null
  collector_name: string
  collector_code: string
  collector_id: string
  scan: { scanned_at: string; distance_m: number | null; reason: string | null; bin_code: string } | null
  bin: { code: string } | null
}
interface DecidedDuplicate {
  id: string
  address: string
  duplicate_decision: 'merged' | 'different'
  duplicate_decided_at: string
  removed_at: string | null
  merged_into: string | null
  other_id: string | null
  other_address: string | null
  other_removed: string | null
  decided_by_name: string | null
}
interface ReviewData {
  signups: Signup[]
  duplicates: Duplicate[]
  corrections: Correction[]
  decided: { corrections: Correction[]; duplicates: DecidedDuplicate[] }
}

type Tab = 'signups' | 'duplicates' | 'corrections' | 'decided'

export function ReviewQueue() {
  return (
    <PilotGate>
      <Queue />
    </PilotGate>
  )
}

function Queue() {
  const [params, setParams] = useSearchParams()
  const { data, error, loading, reload } = useApi<ReviewData>('/review', { pollMs: 60_000 })
  const [toast, setToast] = useState<string | null>(null)
  const canDecide = useRole() !== 'viewer'
  const d = data?.duplicates ?? []
  const c = data?.corrections ?? []
  const su = data?.signups ?? []
  // Open on whichever list has something waiting
  const tab = (params.get('tab') as Tab | null) ?? (su.length ? 'signups' : d.length || !c.length ? 'duplicates' : 'corrections')
  const setTab = (t: Tab) => setParams((p) => (p.set('tab', t), p), { replace: true })
  const done = (msg: string) => (setToast(msg), void reload())

  return (
    <div>
      <PageHeader title="Review" subtitle="Things from the field that need your yes or no. Nothing changes until you decide, and every decision goes into the audit log." />
      <div className="mb-5 overflow-x-auto [scrollbar-width:none] [&_button]:whitespace-nowrap">
        <PillToggle<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'signups', label: `Sign-ups${data ? ` · ${su.length}` : ''}` },
            { value: 'duplicates', label: `Possible duplicates${data ? ` · ${d.length}` : ''}` },
            { value: 'corrections', label: `Corrections${data ? ` · ${c.length}` : ''}` },
            { value: 'decided', label: 'Decided' },
          ]}
        />
      </div>
      {loading && !data ? (
        <Loading />
      ) : !data ? (
        <ErrorLine error={error} onRetry={reload} />
      ) : tab === 'signups' ? (
        <Signups list={su} canDecide={canDecide} onDone={done} />
      ) : tab === 'duplicates' ? (
        d.length ? (
          <div className="flex flex-col gap-4">
            {d.map((x) => (
              <DuplicateCard key={x.id} d={x} canDecide={canDecide} onDone={done} />
            ))}
          </div>
        ) : (
          <Empty title="No possible duplicates">When a collector registers a household within 20 m of another one, it shows here so you can check it isn’t the same place.</Empty>
        )
      ) : tab === 'corrections' ? (
        c.length ? (
          <Card className="divide-y divide-line">
            {c.map((x) => (
              <CorrectionRow key={x.id} c={x} canDecide={canDecide} onDone={done} />
            ))}
          </Card>
        ) : (
          <Empty title="No corrections waiting">Collectors can ask to fix a pickup, a bin’s size or waste type, or an address from their phone. Their requests show here for you to approve or reject.</Empty>
        )
      ) : (
        <Decided data={data.decided} />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

/* ======================= residents' sign-ups ======================= */
function Signups({ list, canDecide, onDone }: { list: Signup[]; canDecide: boolean; onDone: (m: string) => void }) {
  // Registered households, to show the ones near each pin on its map
  const hh = useApi<{ households: HouseholdRow[] }>(list.length ? '/households' : null)
  const byId = new Map((hh.data?.households ?? []).map((h) => [h.id, h]))
  if (!list.length) return <Empty title="No sign-ups waiting">Residents can sign themselves up on the residents’ dashboard. Once they confirm their email, they wait here for you to approve, link or reject.</Empty>
  return (
    <div className="flex flex-col gap-4">
      {list.map((s) => (
        <SignupCard key={s.id} s={s} households={byId} canDecide={canDecide} onDone={onDone} />
      ))}
    </div>
  )
}

function SignupCard({ s, households, canDecide, onDone }: { s: Signup; households: Map<string, HouseholdRow>; canDecide: boolean; onDone: (m: string) => void }) {
  const navigate = useNavigate()
  const [action, setAction] = useState<'approve' | 'link' | 'reject' | null>(null)
  const f = s.signup ?? {}
  const pin = typeof f.lat === 'number' && typeof f.lng === 'number' ? { lat: f.lat, lng: f.lng } : null
  const nearbyPoints = s.nearby.flatMap((n) => {
    const h = households.get(n.id)
    return h ? [{ id: h.id, lat: h.lat, lng: h.lng, color: '#063B19', label: `Registered: ${h.address} (${n.distance_m} m)` }] : []
  })
  const resident = s.kind === 'resident'
  const rows: [string, string][] = [
    ['Registering as', resident ? 'A resident on an estate (their own bins)' : 'A household (the owner)'],
    ...(resident ? [['House or flat', s.unit ?? 'Not given'] as [string, string]] : []),
    ['Address', [f.address, f.district].filter(Boolean).join(', ') || 'Not given'],
    ['Bins', f.bins?.length ? f.bins.map((b) => `${b.size} ${b.wasteType.toLowerCase()}`).join(', ') : 'None given'],
  ]
  if (f.accessNote) rows.push(['Access note', f.accessNote])
  rows.push(['Consent', f.consentAt ? `Given ${fmtDateTime(f.consentAt)}` : 'Given at sign-up'])
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold">
            <UserPlus className="size-[18px] shrink-0 text-accent" /> <span className="break-words">{s.name}</span>
            <StatusChip tone={resident ? 'info' : 'idle'}>{resident ? 'Resident' : 'Household'}</StatusChip>
          </h2>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-2">
            <a href={`mailto:${s.email}`} className="inline-flex min-w-0 items-center gap-1.5 break-all hover:text-brand">
              <Mail className="size-3.5 shrink-0" /> {s.email}
            </a>
            <a href={`tel:${s.phone}`} className="inline-flex items-center gap-1.5 hover:text-brand">
              <Phone className="size-3.5 shrink-0" /> {s.phone}
            </a>
          </div>
        </div>
        <span className="text-[13px] text-ink-2">Signed up {ago(s.created_at).toLowerCase()}</span>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1.1fr]">
        <div className="min-w-0">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-2">{k}</dt>
                <dd className="min-w-0 break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4">
            <p className="text-[12px] font-semibold text-ink-2">{resident ? `${s.same_address} other${s.same_address === 1 ? '' : 's'} at this address` : 'Registered households nearby'}</p>
            {s.nearby.length ? (
              <ul className="mt-1.5 flex flex-col gap-1 text-[13px]">
                {s.nearby.map((n) => (
                  <li key={n.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link to={`/households/${n.id}`} className="font-medium break-words hover:underline">
                      {n.address}
                    </Link>
                    <span className="text-ink-2">{n.distance_m} m away</span>
                    {n.has_account && <StatusChip tone="idle">Has a resident account</StatusChip>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[13px] text-ink-2">None within 20 m of the pin.</p>
            )}
          </div>
        </div>
        <div className="min-w-0">
          {pin ? (
            <div className="overflow-hidden rounded-2xl">
              <PilotMap height={220} points={[...nearbyPoints, { id: s.id, lat: pin.lat, lng: pin.lng, color: '#D34E15', label: `Sign-up: ${f.address ?? s.name}` }]} />
            </div>
          ) : (
            <div className="rounded-2xl bg-sunken">
              <Empty title="No pin">The resident didn’t put a pin on the map.</Empty>
            </div>
          )}
          {pin && (
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-accent" /> The sign-up’s pin
              </span>
              {nearbyPoints.length > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-brand" /> Registered nearby
                </span>
              )}
            </p>
          )}
        </div>
      </div>
      {canDecide ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => setAction('approve')}>
            <Check className="size-4" /> {resident ? 'Approve as a new resident' : 'Approve as a new household'}
          </Button>
          {/* A resident always gets their own bins, so is never linked to someone else's household */}
          {!resident && (
            <Button variant="ghost" onClick={() => setAction('link')} disabled={!s.nearby.length} title={s.nearby.length ? undefined : 'No registered household within 20 m'}>
              <Link2 className="size-4" /> Link to an existing household
            </Button>
          )}
          <Button variant="ghost" onClick={() => setAction('reject')}>
            <X className="size-4" /> Reject
          </Button>
        </div>
      ) : (
        <p className="mt-4 text-[13px] text-ink-2">View only: an operations or super admin decides.</p>
      )}
      {action === 'approve' && <ApproveSignupDrawer s={s} onClose={() => setAction(null)} onDone={(id, note) => navigate(`/households/${id}`, { state: { toast: note } })} />}
      {action === 'link' && <LinkSignupDialog s={s} onClose={() => setAction(null)} onDone={(m) => (setAction(null), onDone(m))} />}
      {action === 'reject' && <RejectSignupDialog s={s} onClose={() => setAction(null)} onDone={(m) => (setAction(null), onDone(m))} />}
    </Card>
  )
}

function LinkSignupDialog({ s, onClose, onDone }: { s: Signup; onClose: () => void; onDone: (m: string) => void }) {
  const free = s.nearby.filter((n) => !n.has_account)
  const [pick, setPick] = useState(free[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const link = async () => {
    if (!pick) return
    setBusy(true)
    setErr(null)
    try {
      const r = await api<{ emailed: boolean }>(`/review/signups/${s.id}/link`, { body: { propertyId: pick } })
      const where = s.nearby.find((n) => n.id === pick)?.address
      onDone(`${s.name} linked to ${where ?? 'the household'}.${r.emailed ? ' They’ve been emailed.' : ' The email couldn’t be sent.'}`)
    } catch (e) {
      setErr((e as ApiError).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Link to an existing household"
      subtitle="For a household that’s already registered. No new labels are made."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void link()} disabled={busy || !pick}>
            <Link2 className="size-4" /> {busy ? 'Linking…' : 'Link'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Household to link to">
        {s.nearby.map((n) => {
          const on = pick === n.id
          return (
            <button key={n.id} type="button" role="radio" aria-checked={on} disabled={n.has_account} onClick={() => setPick(n.id)} className={cx('flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60', on ? 'border-brand bg-brand-50' : 'border-line enabled:hover:bg-sunken')}>
              <span className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2', on ? 'border-brand' : 'border-ink-3')}>{on && <span className="size-2.5 rounded-full bg-brand" />}</span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold break-words">{n.address}</span>
                <span className="block text-[13px] text-ink-2">{n.has_account ? 'Already has a resident account, so it can’t be linked.' : `${n.distance_m} m from the sign-up’s pin`}</span>
              </span>
            </button>
          )
        })}
      </div>
      {!free.length && <p className="mt-3 text-[13px] text-ink-2">Every household nearby already has a resident account. Reject this sign-up with a reason instead.</p>}
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

function RejectSignupDialog({ s, onClose, onDone }: { s: Signup; onClose: () => void; onDone: (m: string) => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const reject = async () => {
    if (reason.trim().length < 3) return setErr('Say why, so the resident knows.')
    setBusy(true)
    setErr(null)
    try {
      const r = await api<{ emailed: boolean }>(`/review/signups/${s.id}/reject`, { body: { reason: reason.trim() } })
      onDone(`Sign-up rejected.${r.emailed ? ` ${s.name} has been emailed the reason.` : ' The email couldn’t be sent, but they see the reason when they try to sign in.'}`)
    } catch (e) {
      setErr((e as ApiError).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Reject this sign-up"
      subtitle={`${s.name} is emailed your reason and can sign up again with corrected details.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void reject()} disabled={busy}>
            {busy ? 'Rejecting…' : 'Reject'}
          </Button>
        </>
      }
    >
      <label className="block">
        <span className="text-[13px] font-semibold">Reason</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} placeholder="For example: we couldn’t find this address. Check the pin and sign up again." className={cx(inputCls, 'mt-1.5 h-auto py-2.5')} />
      </label>
      {err && <p className="mt-2 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/* ======================= possible duplicates ======================= */
function DuplicateCard({ d, canDecide, onDone }: { d: Duplicate; canDecide: boolean; onDone: (m: string) => void }) {
  const [merging, setMerging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const separate = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/review/duplicates/${d.id}/separate`, { body: {} })
      onDone('Marked as different places')
    } catch (e) {
      setErr((e as ApiError).message)
      setBusy(false)
    }
  }
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[17px] font-semibold">
          <Copy className="size-[18px] text-warn" /> Registered {d.distance_m} m apart
        </h2>
        <span className="text-[13px] text-ink-2">Same place, or two neighbours?</span>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <HouseFacts h={d.existing} title="Already on the system" other={d.incoming} />
        <HouseFacts h={d.incoming} title="Registered later" other={d.existing} />
      </div>
      <div className="mt-3 overflow-hidden rounded-2xl">
        <PilotMap
          height={220}
          points={[
            { id: d.existing.id, lat: d.existing.lat, lng: d.existing.lng, color: '#063B19', label: `Already on the system: ${d.existing.address}` },
            { id: d.incoming.id, lat: d.incoming.lat, lng: d.incoming.lng, color: '#D34E15', label: `Registered later: ${d.incoming.address}` },
          ]}
        />
      </div>
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
      {canDecide ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => setMerging(true)} disabled={busy}>
            <GitMerge className="size-4" /> Same place: merge
          </Button>
          <Button variant="ghost" onClick={() => void separate()} disabled={busy}>
            <Split className="size-4" /> Different places
          </Button>
        </div>
      ) : (
        <p className="mt-4 text-[13px] text-ink-2">View only: an operations or super admin decides.</p>
      )}
      <MergeDialog d={d} open={merging} onClose={() => setMerging(false)} onDone={onDone} />
    </Card>
  )
}

/** One household's facts; anything that differs from the other household is in bold */
function HouseFacts({ h, title, other }: { h: House; title: string; other: House }) {
  const diff = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b)
  const people = h.residents.map((r) => (r.erased ? 'Details removed on request' : [r.full_name, r.phone].filter(Boolean).join(', ')))
  const rows: [string, string, boolean][] = [
    ['Registered', `${fmtDate(h.registered_at)}${h.registered_by_name ? ` by ${h.registered_by_name}` : ''}`, false],
    ['Resident', people.join('; ') || 'None recorded', diff(people, other.residents.map((r) => (r.erased ? 'Details removed on request' : [r.full_name, r.phone].filter(Boolean).join(', '))))],
    ['Bins', h.bins.map((b) => `${b.code} (${b.size}, ${b.waste_type})`).join('; ') || 'None', false],
    ['Collection days', daysLabel(h.collection_days), diff(h.collection_days, other.collection_days)],
    ['Round', h.collector_name ?? 'Nobody’s round', diff(h.collector_name, other.collector_name)],
    ['Pickups so far', `${h.scans}${h.last_collected ? `, last ${ago(h.last_collected)}` : ''}`, false],
  ]
  if (h.access_note) rows.push(['Access note', h.access_note, diff(h.access_note, other.access_note)])
  return (
    <div className="rounded-2xl border border-line p-4">
      <p className="text-[12px] font-semibold text-ink-2">{title}</p>
      <Link to={`/households/${h.id}`} className="mt-1 inline-flex items-center gap-1.5 text-[16px] font-semibold hover:underline">
        {h.address} <ExternalLink className="size-3.5 text-ink-3" />
      </Link>
      <p className="text-[13px] text-ink-2">{[h.district, h.area_name ?? 'Not in a pilot area'].filter(Boolean).join(' · ')}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        {rows.map(([k, v, bold]) => (
          <div key={k} className="contents">
            <dt className="text-ink-2">{k}</dt>
            <dd className={cx('min-w-0 break-words', bold && 'font-semibold')}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function MergeDialog({ d, open, onClose, onDone }: { d: Duplicate; open: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const [keep, setKeep] = useState<'existing' | 'new'>('existing')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const kept = keep === 'existing' ? d.existing : d.incoming
  const gone = keep === 'existing' ? d.incoming : d.existing
  const merge = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/review/duplicates/${d.id}/merge`, { body: { keep } })
      onClose()
      onDone(`Merged into ${kept.address}`)
    } catch (e) {
      setErr((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Merge into one household"
      subtitle="Choose which address and map pin to keep."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void merge()} disabled={busy}>
            <GitMerge className="size-4" /> {busy ? 'Merging…' : 'Merge'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Household to keep">
        {(
          [
            ['existing', d.existing, 'registered first'],
            ['new', d.incoming, 'registered later'],
          ] as const
        ).map(([k, h, when]) => (
          <button key={k} type="button" role="radio" aria-checked={keep === k} onClick={() => setKeep(k)} className={cx('flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors', keep === k ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}>
            <span className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2', keep === k ? 'border-brand' : 'border-ink-3')}>{keep === k && <span className="size-2.5 rounded-full bg-brand" />}</span>
            <span>
              <span className="block text-[15px] font-semibold">Keep {h.address}</span>
              <span className="block text-[13px] text-ink-2">
                {when}, {fmtDate(h.registered_at)}
              </span>
            </span>
          </button>
        ))}
      </div>
      <ul className="mt-4 flex flex-col gap-1.5 text-[13px] text-ink-2">
        <li>
          Residents, bins, pickup history, reports and photos from <b className="text-ink">{gone.address}</b> move onto <b className="text-ink">{kept.address}</b>.
        </li>
        <li>{gone.address} comes off the households list. Its days, round and access note fill in anything the kept household is missing.</li>
        <li>This can’t be undone from the dashboard.</li>
      </ul>
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/* ======================= corrections ======================= */
function FromTo({ from, to }: { from: string; to: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-ink-2 line-through decoration-ink-3">{from}</span>
      <ArrowRight className="size-3.5 text-ink-3" />
      <span className="font-semibold">{to}</span>
    </span>
  )
}

function target(c: Correction) {
  if (c.kind === 'scan_result') return c.scan ? `${c.scan.bin_code} at ${c.address ?? 'a household'}, ${fmtDateTime(c.scan.scanned_at)}` : (c.address ?? '')
  if (c.bin) return `${c.bin.code} at ${c.address ?? 'a household'}`
  return c.address ?? ''
}

function CorrectionRow({ c, canDecide, onDone }: { c: Correction; canDecide: boolean; onDone: (m: string) => void }) {
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const changed = c.current_words != null && c.current_words !== c.from_words
  const farAway = c.kind === 'scan_result' && c.to_value === 'collected' && c.scan?.distance_m != null && c.scan.distance_m > 50
  const approve = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/review/corrections/${c.id}/approve`, { body: {} })
      onDone('Approved. The record is fixed.')
    } catch (e) {
      setErr((e as ApiError).message)
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-start gap-4 p-5">
      <div className="min-w-0 flex-1 basis-[320px]">
        <p className="text-[13px] text-ink-2">
          <span className="font-semibold text-ink">{c.label}</span> · {target(c)}
        </p>
        <p className="mt-1 text-[16px]">
          <FromTo from={c.from_words} to={c.to_words} />
        </p>
        {c.note && <p className="mt-2 rounded-xl bg-sunken px-3 py-2 text-[14px]">“{c.note}”</p>}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <Face kind="collector" id={c.collector_id} name={c.collector_name} size={22} />
            <Link to={`/collectors/${c.collector_id}`} className="font-medium text-ink hover:underline">
              {c.collector_name}
            </Link>
            ({c.collector_code}), {ago(c.created_at)}
          </span>
          {c.scan?.distance_m != null && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-3.5" /> Phone was {c.scan.distance_m} m from the bin
            </span>
          )}
          {c.property_id && (
            <Link to={`/households/${c.property_id}`} className="font-medium text-brand hover:underline">
              Open household
            </Link>
          )}
        </p>
        {c.target_gone && <Warn>The record was removed since they asked, so this can’t be applied. Reject it.</Warn>}
        {changed && <Warn>The record changed since they asked: it now says “{c.current_words}”. Approving still sets it to “{c.to_words}”.</Warn>}
        {farAway && <Warn>Approving marks it collected even though the phone was {c.scan!.distance_m} m from the bin. Check with the collector if unsure.</Warn>}
        {err && <p className="mt-2 text-[13px] font-medium text-bad">{err}</p>}
      </div>
      {canDecide && (
        <div className="flex shrink-0 gap-2">
          <Button onClick={() => void approve()} disabled={busy || c.target_gone}>
            <Check className="size-4" /> Approve
          </Button>
          <Button variant="ghost" onClick={() => setRejecting(true)} disabled={busy}>
            <X className="size-4" /> Reject
          </Button>
        </div>
      )}
      <RejectDialog c={c} open={rejecting} onClose={() => setRejecting(false)} onDone={onDone} />
    </div>
  )
}

const Warn = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-2 flex items-start gap-2 rounded-xl bg-warn-50 px-3 py-2 text-[13px] font-medium text-warn">
    <TriangleAlert className="mt-0.5 size-4 shrink-0" /> <span>{children}</span>
  </p>
)

function RejectDialog({ c, open, onClose, onDone }: { c: Correction; open: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const reject = async () => {
    if (note.trim().length < 3) return setErr('Say why, so the collector knows.')
    setBusy(true)
    setErr(null)
    try {
      await api(`/review/corrections/${c.id}/reject`, { body: { note: note.trim() } })
      onClose()
      onDone(`Rejected. ${c.collector_name} sees your reason on their phone.`)
    } catch (e) {
      setErr((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reject this correction"
      subtitle={`The record stays as it is. ${c.collector_name} sees your reason in the app.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void reject()} disabled={busy}>
            {busy ? 'Rejecting…' : 'Reject'}
          </Button>
        </>
      }
    >
      <p className="text-[14px]">
        {c.label}: <FromTo from={c.from_words} to={c.to_words} />
      </p>
      <label className="mt-4 block">
        <span className="text-[13px] font-semibold">Reason</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={300} placeholder="For example: the label on the bin says 240 L" className={cx(inputCls, 'mt-1.5 h-auto py-2.5')} />
      </label>
      {err && <p className="mt-2 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/* ======================= decided ======================= */
function Decided({ data }: { data: ReviewData['decided'] }) {
  type Row = { at: string; key: string; node: React.ReactNode }
  const rows: Row[] = [
    ...data.corrections.map((c) => ({
      at: c.decided_at!,
      key: c.id,
      node: (
        <>
          <p className="flex flex-wrap items-center gap-2 text-[14px]">
            <StatusChip tone={c.status === 'approved' ? 'good' : 'bad'}>{c.status === 'approved' ? 'Approved' : 'Rejected'}</StatusChip>
            <span className="font-semibold">{c.label}</span> <span className="text-ink-2">{target(c)}</span>
          </p>
          <p className="mt-1 text-[14px]">
            <FromTo from={c.from_words} to={c.to_words} />
          </p>
          <p className="mt-1 text-[13px] text-ink-2">
            Asked by {c.collector_name}. {c.status === 'approved' ? 'Approved' : 'Rejected'} by {c.decided_by_name ?? 'an admin'}, {fmtDateTime(c.decided_at)}
            {c.decision_note ? `. Reason: ${c.decision_note}` : ''}
          </p>
        </>
      ),
    })),
    ...data.duplicates.map((x) => {
      const keptId = x.removed_at ? x.merged_into : x.id
      const keptAddress = x.removed_at ? x.other_address : x.address
      const goneAddress = x.removed_at ? x.address : x.other_address
      return {
        at: x.duplicate_decided_at,
        key: x.id,
        node: (
          <>
            <p className="flex flex-wrap items-center gap-2 text-[14px]">
              <StatusChip tone={x.duplicate_decision === 'merged' ? 'info' : 'idle'}>{x.duplicate_decision === 'merged' ? 'Merged' : 'Different places'}</StatusChip>
              {x.duplicate_decision === 'merged' ? (
                <span>
                  <span className="text-ink-2">{goneAddress}</span> merged into{' '}
                  <Link to={`/households/${keptId}`} className="font-semibold hover:underline">
                    {keptAddress}
                  </Link>
                </span>
              ) : (
                <span>
                  <Link to={`/households/${x.id}`} className="font-semibold hover:underline">
                    {x.address}
                  </Link>{' '}
                  and {x.other_address} are different places
                </span>
              )}
            </p>
            <p className="mt-1 text-[13px] text-ink-2">
              By {x.decided_by_name ?? 'an admin'}, {fmtDateTime(x.duplicate_decided_at)}
            </p>
          </>
        ),
      }
    }),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return (
    <div>
      {rows.length ? (
        <Card className="divide-y divide-line">
          {rows.map((r) => (
            <div key={r.key} className="p-5">
              {r.node}
            </div>
          ))}
        </Card>
      ) : (
        <Empty title="Nothing decided in the last 30 days">Decisions you make on duplicates and corrections are listed here for 30 days.</Empty>
      )}
      <Link to="/audit" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline">
        <ScrollText className="size-4" /> Older decisions are in the audit log
      </Link>
    </div>
  )
}
