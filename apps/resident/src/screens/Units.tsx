/* Units: the flats or houses on a household owner's property (approved mockup docs/mockups/units-v1).
   Each has a label and the name of the person living there, added with their agreement.
   Units have no sign-in or bins of their own: everyone shares the household's bins.
   Residents on an estate have no Units; the server refuses them (403) and they are sent Home. */
import { useEffect, useState } from 'react'
import { Check, LayoutGrid, Loader2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { ApiError, res } from '../api'
import { useLoad } from '../load'
import { replace } from '../route'
import type { Me } from '../types'
import { Button, ErrorNote, Title, cx } from '../ui'
import { LoadFailed, Loading } from './Shell'

interface Unit {
  id: string
  label: string
  full_name: string | null
  erased: boolean
  created_at: string
}

const field = 'h-[50px] w-full rounded-[14px] bg-sunken px-3.5 text-[16px] text-ink outline-none focus:ring-2 focus:ring-brand'
const added = (iso: string) => `Added ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`

export function UnitsPage() {
  const [units, setUnits] = useState<Unit[] | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const me = useLoad<Me>('/me')
  // null: closed; 'new': adding; a unit: editing it
  const [form, setForm] = useState<null | 'new' | Unit>(null)

  useEffect(() => {
    let live = true
    setError('')
    res<{ units: Unit[] }>('/units')
      .then((d) => live && setUnits(d.units))
      .catch((e: ApiError) => {
        if (!live) return
        // A resident on an estate: no Units here
        if (e.status === 403) replace({ page: 'home' })
        else setError(e.message)
      })
    return () => {
      live = false
    }
  }, [tick])
  const reload = () => setTick((t) => t + 1)

  const remove = async (u: Unit) => {
    if (!confirm(`Remove ${u.label}?`)) return
    try {
      await res(`/units/${u.id}`, { method: 'DELETE' })
      if (form !== null && form !== 'new' && form.id === u.id) setForm(null)
      reload()
    } catch (e) {
      setError((e as ApiError).message)
    }
  }

  const address = me.data?.household.address
  return (
    <>
      <div className="mt-4" />
      <Title sub="The flats or houses on your property. Everyone in them shares your bins.">Units</Title>
      {address && (
        <p className="mt-3 inline-flex max-w-full items-center gap-1.5 self-start rounded-full bg-surface py-1.5 pr-3 pl-2.5 text-[14px] font-semibold text-ink-2">
          <MapPin className="size-4 shrink-0" />
          <span className="truncate">{address}</span>
        </p>
      )}
      {error && <LoadFailed message={error} onRetry={reload} />}
      {!units && !error && <Loading />}
      {units && units.length === 0 && form === null && (
        <div className="mt-6 flex flex-col items-center rounded-[var(--radius-card)] bg-surface px-6 py-9 text-center lg:py-16">
          <span className="grid size-16 place-items-center rounded-[20px] bg-brand-50 text-brand">
            <LayoutGrid className="size-7" />
          </span>
          <p className="mt-4 text-[19px] font-semibold tracking-[-0.01em]">No units yet</p>
          <p className="mt-1.5 max-w-[340px] text-[15px] leading-relaxed text-ink-2">Add each flat or house on your property, so the office knows who shares your bins.</p>
          <Button className="mt-5 w-auto px-6" onClick={() => setForm('new')}>
            <Plus className="size-5" /> Add a unit
          </Button>
        </div>
      )}
      {units && (units.length > 0 || form !== null) && (
        <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* On a phone the form comes first, so it opens where the thumb is */}
          {form !== null && (
            <div className="lg:order-2">
              <UnitForm
                key={form === 'new' ? 'new' : form.id}
                unit={form === 'new' ? null : form}
                onDone={() => {
                  setForm(null)
                  reload()
                }}
                onCancel={() => setForm(null)}
              />
            </div>
          )}
          {units.length > 0 && (
            <div className="rounded-[var(--radius-card)] bg-surface p-2 lg:order-1">
              <p className="flex items-center justify-between px-3 pt-3 pb-1.5 text-[15px] font-semibold">
                Your units <span className="text-[14px] text-ink-3">{units.length}</span>
              </p>
              <ul>
                {units.map((u) => (
                  <li key={u.id} className="flex items-center gap-3.5 border-line p-3 [&+&]:border-t">
                    <span className="grid h-10 min-w-16 place-items-center rounded-xl bg-brand-50 px-2.5 text-[14px] font-bold whitespace-nowrap text-brand">{u.label}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block truncate text-[16px] font-semibold', u.erased && 'font-medium text-ink-3')}>{u.erased ? 'Name removed on request' : u.full_name}</span>
                      <span className="text-[13px] text-ink-2">{added(u.created_at)}</span>
                    </span>
                    <button type="button" aria-label={`Edit ${u.label}`} onClick={() => setForm(u)} className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink">
                      <Pencil className="size-5" />
                    </button>
                    <button type="button" aria-label={`Remove ${u.label}`} onClick={() => void remove(u)} className="-ml-2 grid size-10 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-bad">
                      <Trash2 className="size-5" />
                    </button>
                  </li>
                ))}
              </ul>
              {form === null && (
                <button type="button" onClick={() => setForm('new')} className="flex w-full items-center gap-2.5 border-t border-line px-3 py-3.5 text-[15px] font-semibold text-brand-700 hover:bg-sunken">
                  <Plus className="size-5" /> Add a unit
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}

/** Add a unit, or change one: the label and the name. Adding needs the person's agreement. */
function UnitForm({ unit, onDone, onCancel }: { unit: Unit | null; onDone: () => void; onCancel: () => void }) {
  const [label, setLabel] = useState(unit?.label ?? '')
  const [name, setName] = useState(unit?.full_name ?? '')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const ready = label.trim().length >= 1 && name.trim().length >= 2 && (unit !== null || consent)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setErr(null)
    try {
      if (unit) await res(`/units/${unit.id}`, { method: 'PATCH', body: { label: label.trim(), fullName: name.trim() } })
      else await res('/units', { body: { label: label.trim(), fullName: name.trim(), consent: true } })
      onDone()
    } catch (x) {
      setErr(x as ApiError)
      setBusy(false)
    }
  }
  // The same label twice: said under the label field
  const taken = err?.status === 409

  return (
    <form onSubmit={save} noValidate className="rounded-[var(--radius-card)] bg-surface p-5">
      <p className="text-[18px] font-semibold tracking-[-0.01em]">{unit ? `Change ${unit.label}` : 'Add a unit'}</p>
      <p className="mt-1 text-[14px] leading-relaxed text-ink-2">Only the label and the person’s name. They don’t get their own sign-in.</p>
      <label className="mt-4 flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold">Flat, unit or house</span>
        <input autoFocus value={label} onChange={(e) => (setLabel(e.target.value), setErr(null))} placeholder="e.g. Flat A" maxLength={40} className={cx(field, taken && 'ring-2 ring-bad')} />
        {taken && <span className="text-[13px] font-medium text-bad">{err!.message}</span>}
      </label>
      <label className="mt-4 flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold">Name of the person living there</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={100} className={field} />
      </label>
      {!unit && (
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-[14px] leading-relaxed">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="peer sr-only" />
          <span aria-hidden className={cx('mt-px grid size-[22px] shrink-0 place-items-center rounded-[7px] text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2', consent ? 'bg-brand' : 'border-2 border-line bg-surface')}>
            {consent && <Check className="size-[15px]" strokeWidth={2.8} />}
          </span>
          <span>This person agreed to be listed on SWAS.</span>
        </label>
      )}
      {!taken && <ErrorNote>{err?.message}</ErrorNote>}
      <div className="mt-5 flex gap-2">
        <button type="button" onClick={onCancel} className="h-[52px] rounded-full bg-sunken px-6 text-[16px] font-semibold hover:bg-line">
          Cancel
        </button>
        <Button type="submit" disabled={!ready || busy} className="h-[52px] flex-1">
          {busy ? <Loader2 className="size-5 animate-spin" /> : unit ? 'Save' : 'Add unit'}
        </Button>
      </div>
    </form>
  )
}
