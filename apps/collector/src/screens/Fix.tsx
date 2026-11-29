/* ------------------------------------------------------------------
   Report a mistake. A collector can't change a record that already
   reached the server; they ask for a fix and an admin approves it or
   says no (with a reason that shows here).
   - A pickup: "I did collect it", "I couldn't collect it", or "I was at
     the bin, the GPS was off"
   - A household: the address, or a bin's size or waste type
------------------------------------------------------------------- */
import { useState } from 'react'
import { ArrowRight, CloudUpload, Check, Clock, TriangleAlert, X } from 'lucide-react'
import { addCorrection, fixFor, fmtTime, getState, newId, useStore, type Bin, type CorrectionKind, type PickupRecord, type Stop } from '../store'
import { Button, Chip, ErrorNote, Sheet, cx } from '../ui'

const SIZES = ['120 L', '240 L', '1,100 L']
const TYPES = ['General', 'Recyclable', 'Organic']

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={cx('flex min-h-13 w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[15px] font-medium transition-colors', on ? 'border-brand bg-brand-50' : 'border-line')}>
      <span className={cx('grid size-5 shrink-0 place-items-center rounded-full border-2', on ? 'border-brand' : 'border-ink-3')}>{on && <span className="size-2.5 rounded-full bg-brand" />}</span>
      <span className="min-w-0">{children}</span>
    </button>
  )
}

function Note({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="mt-4 block">
      <span className="text-[14px] font-semibold">{label}</span>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} maxLength={300} className="mt-2 w-full rounded-2xl border border-line px-4 py-3 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15" />
    </label>
  )
}

/** A fix already asked for this record: wait for the admin instead of asking twice */
function waitingFix(targetId: string) {
  const f = fixFor(getState(), targetId)
  return f && f.state !== 'rejected' && (f.state === 'waiting' || !f.decision || f.decision === 'pending') ? f : null
}

/* ================= a pickup ================= */
type PickupFix = 'did_collect' | 'gps_off' | 'could_not'
export function FixPickupSheet({ record, onClose, onSaved }: { record: PickupRecord | null; onClose: () => void; onSaved: (m: string) => void }) {
  const [pick, setPick] = useState<PickupFix | null>(null)
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  if (!record) return null
  const radius = getState().day?.rules.verifyRadiusM ?? 50
  const skipped = !!record.notCollectedReason
  const unverified = !skipped && !(record.distanceM != null && record.distanceM <= radius)
  const now = skipped ? 'Couldn’t collect' : unverified ? 'Collected, GPS unverified' : 'Collected'
  const options: { k: PickupFix; label: string }[] = skipped
    ? [{ k: 'did_collect', label: 'I did collect it' }]
    : [...(unverified ? [{ k: 'gps_off' as const, label: 'I was at the bin: the GPS was off' }] : []), { k: 'could_not', label: 'I couldn’t collect it' }]
  const already = waitingFix(record.id)
  const close = () => (setPick(null), setNote(''), setErr(null), onClose())
  const save = () => {
    if (!pick) return setErr('Choose what’s wrong.')
    if (pick === 'could_not' && note.trim().length < 3) return setErr('Say why it couldn’t be collected.')
    if (pick === 'gps_off' && note.trim().length < 3) return setErr('Say what happened, so the admin can check.')
    const to = pick === 'could_not' ? 'not_collected' : 'collected'
    addCorrection({ id: newId(), kind: 'scan_result', targetId: record.id, to, note: note.trim() || undefined, createdAt: new Date().toISOString(), what: `Pickup at ${record.address}, ${fmtTime(record.scannedAt)}`, fromWords: now, toWords: to === 'collected' ? 'Collected' : 'Couldn’t collect' })
    close()
    onSaved('Sent to your admin to check')
  }
  return (
    <Sheet open onClose={close} title="Fix this pickup">
      <p className="mt-1 text-[14px] text-ink-2">
        {record.address} at {fmtTime(record.scannedAt)}. It says <b className="text-ink">{now}</b>. Your admin checks the fix before it changes.
      </p>
      {record.state !== 'sent' ? (
        <ErrorNote>{record.state === 'waiting' ? 'This pickup hasn’t reached the server yet. Once it says “Sent”, you can ask for a fix.' : 'The server didn’t accept this pickup, so there’s nothing to fix.'}</ErrorNote>
      ) : already ? (
        <p className="mt-4 rounded-2xl bg-sunken px-4 py-3 text-[15px]">You already asked for a fix ({already.toWords}). Wait for your admin to decide.</p>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="What’s wrong">
            {options.map((o) => (
              <Choice key={o.k} on={pick === o.k} onClick={() => (setPick(o.k), setErr(null))}>
                {o.label}
              </Choice>
            ))}
          </div>
          <Note value={note} onChange={setNote} label={pick === 'could_not' ? 'Why couldn’t you collect?' : pick === 'gps_off' ? 'What happened?' : 'Add a note (optional)'} />
          <ErrorNote>{err}</ErrorNote>
          <Button className="mt-4" onClick={save}>
            Send to admin
          </Button>
        </>
      )}
      <Button variant="link" className="mt-1 w-full" onClick={close}>
        Cancel
      </Button>
    </Sheet>
  )
}

/* ================= a household or its bins ================= */
type Target = { kind: 'address' } | { kind: 'bin'; bin: Bin }
export function FixHouseholdSheet({ stop, open, onClose, onSaved }: { stop: Stop; open: boolean; onClose: () => void; onSaved: (m: string) => void }) {
  const h = stop.household
  const [target, setTarget] = useState<Target | null>(null)
  const [address, setAddress] = useState(h.address)
  const [size, setSize] = useState('')
  const [type, setType] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const close = () => (setTarget(null), setNote(''), setErr(null), onClose())
  const choose = (t: Target) => {
    setTarget(t)
    setErr(null)
    if (t.kind === 'bin') (setSize(t.bin.size), setType(t.bin.waste_type))
    else setAddress(h.address)
  }
  const send = (kind: CorrectionKind, targetId: string, to: string, what: string, fromWords: string) =>
    addCorrection({ id: newId(), kind, targetId, to, note: note.trim() || undefined, createdAt: new Date().toISOString(), what, fromWords, toWords: to })
  const save = () => {
    if (!target) return setErr('Choose what’s wrong.')
    if (target.kind === 'address') {
      const a = address.trim()
      if (a.length < 3) return setErr('Type the right address.')
      if (a === h.address) return setErr('That’s the same address. Change it first.')
      if (waitingFix(h.id)) return setErr('You already asked to fix this address. Wait for your admin to decide.')
      send('address', h.id, a, 'Address', h.address)
    } else {
      const b = target.bin
      if (size === b.size && type === b.waste_type) return setErr('Nothing changed. Pick the right size or waste type.')
      const pending = getState().corrections.filter((c) => c.targetId === b.id && c.state === 'waiting')
      if (pending.length) return setErr('A fix for this bin is still waiting to send.')
      if (size !== b.size) send('bin_size', b.id, size, `${b.code} at ${h.address}, size`, b.size)
      if (type !== b.waste_type) send('waste_type', b.id, type, `${b.code} at ${h.address}, waste type`, b.waste_type)
    }
    close()
    onSaved('Sent to your admin to check')
  }
  return (
    <Sheet open={open} onClose={close} title="Report a mistake">
      <p className="mt-1 text-[14px] text-ink-2">{h.address}. Your admin checks the fix before anything changes.</p>
      {!target ? (
        <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="What’s wrong">
          <Choice on={false} onClick={() => choose({ kind: 'address' })}>
            The address is wrong
          </Choice>
          {stop.bins.map((b) => (
            <Choice key={b.id} on={false} onClick={() => choose({ kind: 'bin', bin: b })}>
              <span className="block">{b.code}: wrong size or waste type</span>
              <span className="block text-[13px] font-normal text-ink-2">
                Says {b.size} · {b.waste_type}
              </span>
            </Choice>
          ))}
        </div>
      ) : target.kind === 'address' ? (
        <label className="mt-4 block">
          <span className="text-[14px] font-semibold">The right address</span>
          <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} className="mt-2 h-13 w-full rounded-2xl border border-line px-4 text-[16px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15" />
        </label>
      ) : (
        <>
          <h3 className="mt-4 text-[14px] font-semibold">{target.bin.code}: size</h3>
          <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Bin size">
            {SIZES.map((s) => (
              <Pill key={s} on={size === s} onClick={() => setSize(s)}>
                {s}
              </Pill>
            ))}
          </div>
          <h3 className="mt-4 text-[14px] font-semibold">Waste type</h3>
          <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Waste type">
            {TYPES.map((t) => (
              <Pill key={t} on={type === t} onClick={() => setType(t)}>
                {t}
              </Pill>
            ))}
          </div>
        </>
      )}
      {target && <Note value={note} onChange={setNote} label="Add a note (optional)" />}
      <ErrorNote>{err}</ErrorNote>
      {target && (
        <Button className="mt-4" onClick={save}>
          Send to admin
        </Button>
      )}
      <Button variant="link" className="mt-1 w-full" onClick={target ? () => (setTarget(null), setErr(null)) : close}>
        {target ? 'Back' : 'Cancel'}
      </Button>
    </Sheet>
  )
}

const Pill = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" role="radio" aria-checked={on} onClick={onClick} className={cx('h-12 rounded-2xl border text-[15px] font-semibold transition-colors', on ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>
    {children}
  </button>
)

/* ================= where a fix stands ================= */
export function FixChip({ targetId }: { targetId: string }) {
  const st = useStore()
  const f = fixFor(st, targetId)
  if (!f) return null
  return <FixState f={f} />
}

function FixState({ f }: { f: NonNullable<ReturnType<typeof fixFor>> }) {
  if (f.state === 'waiting')
    return (
      <Chip tone="warn">
        <CloudUpload className="size-3.5" /> Fix waiting to send
      </Chip>
    )
  if (f.state === 'rejected')
    return (
      <Chip tone="bad">
        <TriangleAlert className="size-3.5" /> Fix not accepted
      </Chip>
    )
  if (f.decision === 'approved')
    return (
      <Chip tone="good">
        <Check className="size-3.5" /> Fix approved
      </Chip>
    )
  if (f.decision === 'rejected')
    return (
      <Chip tone="bad">
        <X className="size-3.5" /> Fix turned down
      </Chip>
    )
  return (
    <Chip tone="info">
      <Clock className="size-3.5" /> Fix waiting for admin
    </Chip>
  )
}

/** Every fix I asked for, newest first, with the admin's answer */
export function MyFixes() {
  const st = useStore()
  const list = [...st.corrections].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20)
  if (!list.length) return null
  return (
    <section>
      <h2 className="px-1 pb-2 text-[15px] font-semibold tracking-[-0.01em]">Fixes you asked for</h2>
      <ul className="overflow-hidden rounded-card bg-surface shadow-card">
        {list.map((c) => {
          const d = st.day?.myCorrections?.find((x) => x.id === c.id)
          const f = { ...c, decision: d?.status ?? null, decisionNote: d?.decision_note ?? null }
          return (
            <li key={c.id} className="border-b border-line/70 px-4 py-3 last:border-0">
              <p className="text-[15px] font-semibold">{c.what}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[14px] text-ink-2">
                <span className="line-through decoration-ink-3">{c.fromWords}</span> <ArrowRight className="size-3.5" /> <span className="font-semibold text-ink">{c.toWords}</span>
              </p>
              <p className="mt-1.5">
                <FixState f={f} />
              </p>
              {f.decision === 'rejected' && f.decisionNote && <p className="mt-1 text-[13px] text-ink-2">Admin: {f.decisionNote}</p>}
              {c.state === 'rejected' && <p className="mt-1 text-[12px] text-bad">{c.rejectReason}</p>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
