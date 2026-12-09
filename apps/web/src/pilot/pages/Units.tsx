/* The household page's units (the flats or houses under one owner) and, for a resident on a big estate,
   the others registered at the same pin. Also the switch between Household and Resident.
   Units are only a label and a person's name, added with their agreement; the office can erase a name on request. */
import { useState } from 'react'
import { Link } from 'react-router'
import { Building2, Pencil, Plus, ShieldOff, Trash2 } from 'lucide-react'
import { Card, CardHeader, StatusChip } from '../../components/ui'
import { Button, Modal } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { api, type HouseholdDetail, type PlaceKind, type Unit } from '../api'
import { fmtDate } from '../ui'

/** The flats or units of a household, with add, edit, remove and erase-name */
export function UnitsCard({ householdId, units, canEdit, onSaved }: { householdId: string; units: Unit[]; canEdit: boolean; onSaved: (m: string) => void }) {
  const [editing, setEditing] = useState<Unit | 'new' | null>(null)
  const [erasing, setErasing] = useState<Unit | null>(null)
  const [removing, setRemoving] = useState<Unit | null>(null)
  return (
    <Card className="p-5">
      <CardHeader title="Units" subtitle="The flats or houses under this household. Everyone in them shares its bins. The owner can also manage these from their dashboard.">
        {canEdit && (
          <Button variant="ghost" className="h-9 px-3 text-[13px]" onClick={() => setEditing('new')}>
            <Plus className="size-4" /> Add a unit
          </Button>
        )}
      </CardHeader>
      {units.length ? (
        <ul className="mt-3 flex flex-col">
          {units.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 border-line py-2.5 [&+&]:border-t">
              <span className="grid h-9 min-w-14 place-items-center rounded-xl bg-brand-50 px-2.5 text-[13px] font-bold whitespace-nowrap text-brand">{u.label}</span>
              <span className="min-w-0 flex-1">
                <span className={u.erased ? 'text-[14px] text-ink-3' : 'text-[14px] font-semibold'}>{u.erased ? 'Name removed on request' : u.full_name}</span>
                <span className="block text-[12px] text-ink-2">Added {fmtDate(u.created_at)}</span>
              </span>
              {canEdit && (
                <span className="flex gap-1">
                  <Button variant="quiet" className="h-8 px-2.5 text-[12px]" onClick={() => setEditing(u)} aria-label={`Edit ${u.label}`}>
                    <Pencil className="size-3.5" />
                  </Button>
                  {!u.erased && (
                    <Button variant="quiet" className="h-8 px-2.5 text-[12px]" onClick={() => setErasing(u)}>
                      <ShieldOff className="size-3.5" /> Remove name
                    </Button>
                  )}
                  <Button variant="quiet" className="h-8 px-2.5 text-[12px]" onClick={() => setRemoving(u)} aria-label={`Remove ${u.label}`}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[13px] text-ink-2">No units listed. A compound or small estate can list each flat or house here.</p>
      )}
      {editing && (
        <UnitDialog
          householdId={householdId}
          unit={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(m) => (setEditing(null), onSaved(m))}
        />
      )}
      {erasing && <EraseUnitDialog unit={erasing} onClose={() => setErasing(null)} onDone={() => (setErasing(null), onSaved(`Name on ${erasing.label} removed`))} />}
      {removing && <RemoveUnitDialog unit={removing} onClose={() => setRemoving(null)} onDone={() => (setRemoving(null), onSaved(`${removing.label} removed`))} />}
    </Card>
  )
}

function UnitDialog({ householdId, unit, onClose, onDone }: { householdId: string; unit: Unit | null; onClose: () => void; onDone: (m: string) => void }) {
  const [label, setLabel] = useState(unit?.label ?? '')
  const [name, setName] = useState(unit?.full_name ?? '')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ok = label.trim().length >= 1 && name.trim().length >= 2 && (unit !== null || consent)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      if (unit) await api(`/units/${unit.id}`, { method: 'PATCH', body: { label: label.trim(), fullName: name.trim() } })
      else await api(`/households/${householdId}/units`, { body: { label: label.trim(), fullName: name.trim(), consent: true } })
      onDone(unit ? `${label.trim()} saved` : `${label.trim()} added`)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={unit ? `Change ${unit.label}` : 'Add a unit'}
      subtitle="Only the label and the person’s name. They don’t get their own sign-in."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ok || busy} onClick={go}>
            {busy ? 'Saving…' : unit ? 'Save' : 'Add unit'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Flat, unit or house" error={err ?? undefined}>
          <input className={inputCls} value={label} onChange={(e) => (setLabel(e.target.value), setErr(null))} placeholder="e.g. Flat A" maxLength={40} autoFocus />
        </Field>
        <Field label="Name of the person living there">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
        </Field>
        {!unit && (
          <label className="flex items-start gap-3 rounded-2xl bg-sunken p-3 text-[13px]">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[#063B19]" />
            <span>This person agreed to be listed on SWAS. You’re recorded as the person who added them.</span>
          </label>
        )}
      </div>
    </Modal>
  )
}

function EraseUnitDialog({ unit, onClose, onDone }: { unit: Unit; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/units/${unit.id}/erase`, { body: { reason: reason.trim() } })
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
      title={`Remove the name on ${unit.label}?`}
      subtitle={`${unit.full_name}’s name is deleted for good. ${unit.label} stays on the list without a name. Export the data first if they asked for a copy.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={reason.trim().length < 3 || busy} onClick={go}>
            {busy ? 'Removing…' : 'Remove name'}
          </Button>
        </>
      }
    >
      <Field label="Reason" hint="Kept with the record" error={err ?? undefined}>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Asked by the person" autoFocus />
      </Field>
    </Modal>
  )
}

function RemoveUnitDialog({ unit, onClose, onDone }: { unit: Unit; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    try {
      await api(`/units/${unit.id}`, { method: 'DELETE' })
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
      title={`Remove ${unit.label}?`}
      subtitle="It comes off the household’s list. Nothing else changes."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy} onClick={go}>
            {busy ? 'Removing…' : 'Remove'}
          </Button>
        </>
      }
    >
      {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/** A resident on a big estate: everyone else registered at the same pin, so the office sees the whole estate */
export function SameAddressCard({ others }: { others: HouseholdDetail['same_address'] }) {
  return (
    <Card className="p-5">
      <CardHeader title="Others at this address" subtitle="Everyone else registered at the same map pin, residents and households." />
      {others.length ? (
        <ul className="mt-3 flex flex-col gap-1.5 text-[14px]">
          {others.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-2">
              <StatusChip tone={o.kind === 'resident' ? 'info' : 'idle'}>{o.kind === 'resident' ? 'Resident' : 'Household'}</StatusChip>
              <Link to={`/households/${o.id}`} className="font-medium hover:underline">
                {o.unit ? `${o.unit} · ${o.address}` : o.address}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[13px] text-ink-2">Nobody else is registered here yet.</p>
      )}
    </Card>
  )
}

/** Switch between Household and Resident, for when the wrong one was picked */
export function KindDialog({ id, kind, hasUnits, onClose, onDone }: { id: string; kind: PlaceKind; hasUnits: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const to: PlaceKind = kind === 'household' ? 'resident' : 'household'
  const [unit, setUnit] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(hasUnits && to === 'resident' ? 'Remove this household’s units first.' : null)
  const ok = !(hasUnits && to === 'resident') && (to === 'household' || unit.trim().length >= 1)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/households/${id}/kind`, { method: 'PUT', body: { kind: to, unit: to === 'resident' ? unit.trim() : undefined } })
      onDone(to === 'resident' ? 'Changed to a resident' : 'Changed to a household')
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={to === 'resident' ? 'Change to a resident on an estate?' : 'Change to a household?'}
      subtitle={to === 'resident' ? 'For one person on a big estate with their own bins. They need their house or flat, and a resident has no units.' : 'For the owner of a house, compound or small estate. The house or flat is cleared, and the owner can list units.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ok || busy} onClick={go}>
            <Building2 className="size-4" /> {busy ? 'Changing…' : 'Change'}
          </Button>
        </>
      }
    >
      {to === 'resident' && !hasUnits && (
        <Field label="House or flat on the estate" error={err ?? undefined}>
          <input className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. Block C, Flat 4" maxLength={60} autoFocus />
        </Field>
      )}
      {(hasUnits && to === 'resident') || (err && to === 'household') ? <p className="text-[13px] font-medium text-bad">{err}</p> : null}
    </Modal>
  )
}
