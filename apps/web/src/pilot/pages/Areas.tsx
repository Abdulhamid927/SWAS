/* Pilot areas: draw each area on the map by clicking its corners. Households are placed in an area automatically from their GPS. */
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Plus, Undo2, Trash2, Pencil, X } from 'lucide-react'
import { Card, CardHeader, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { api, useApi, type Area, type HouseholdRow } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty } from '../ui'
import { PilotMap } from '../PilotMap'

export function PilotAreas() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

/* Drawing state: a new area, or new corners for an existing one */
type Draft = { id: string | null; name: string; corners: [number, number][] }

function Inner() {
  const navigate = useNavigate()
  const areas = useApi<{ areas: Area[] }>('/areas')
  const hh = useApi<{ households: HouseholdRow[] }>('/households')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [naming, setNaming] = useState(false)
  const [removing, setRemoving] = useState<Area | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const list = areas.data?.areas ?? []
  const households = hh.data?.households ?? []

  const save = async (name: string) => {
    if (!draft) return
    setErr(null)
    try {
      const body = { name, polygon: draft.corners }
      const r = await api<{ households: { moved: number } }>(draft.id ? `/areas/${draft.id}` : '/areas', { method: draft.id ? 'PUT' : 'POST', body })
      setDraft(null)
      setNaming(false)
      setToast(`${name} saved · ${r.households.moved} household${r.households.moved === 1 ? '' : 's'} placed`)
      void areas.reload()
      void hh.reload()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div>
      <PageHeader title="Pilot areas" subtitle="Draw the pilot area once it’s decided. Households already registered are placed in it from their GPS.">
        {!draft && (
          <Button onClick={() => setDraft({ id: null, name: '', corners: [] })}>
            <Plus className="size-4" /> Draw an area
          </Button>
        )}
      </PageHeader>
      <ErrorLine error={areas.error} onRetry={areas.reload} />

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card className="p-4">
          {draft && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-accent-50 px-4 py-3 text-[13px] text-accent-dark">
              <span className="flex-1 font-medium">
                {draft.corners.length < 3 ? `Click on the map to place the corners of ${draft.id ? draft.name : 'the area'} (${draft.corners.length} so far, at least 3).` : `${draft.corners.length} corners. Keep clicking to add more, or finish.`}
              </span>
              <Button variant="ghost" className="h-9 px-3 text-[13px]" disabled={!draft.corners.length} onClick={() => setDraft({ ...draft, corners: draft.corners.slice(0, -1) })}>
                <Undo2 className="size-4" /> Undo corner
              </Button>
              <Button variant="ghost" className="h-9 px-3 text-[13px]" onClick={() => setDraft(null)}>
                <X className="size-4" /> Cancel
              </Button>
              <Button className="h-9 px-4 text-[13px]" disabled={draft.corners.length < 3} onClick={() => setNaming(true)}>
                Finish
              </Button>
            </div>
          )}
          <PilotMap
            height={draft ? 520 : 560}
            areas={list.filter((a) => a.id !== draft?.id).map((a) => ({ id: a.id, name: a.name, polygon: a.polygon }))}
            points={households.map((h) => ({ id: h.id, lat: h.lat, lng: h.lng, color: h.area_id ? '#063B19' : '#D34E15', label: `${h.address}${h.area_name ? ` · ${h.area_name}` : ' · not in an area'}`, onClick: draft ? undefined : () => navigate(`/pilot/households/${h.id}`) }))}
            draft={draft?.corners}
            onMapClick={draft ? (p) => setDraft((d) => (d ? { ...d, corners: [...d.corners, p] } : d)) : undefined}
          />
          <p className="mt-3 flex flex-wrap gap-4 text-[12px] text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-brand" /> In an area
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-accent" /> Not in any area
            </span>
          </p>
        </Card>

        <Card className="p-5">
          <CardHeader title="Areas" subtitle={`${households.filter((h) => !h.area_id).length} of ${households.length} households are outside every area`} />
          <ul className="mt-4 flex flex-col gap-2">
            {list.map((a) => (
              <li key={a.id} className={cx('flex items-center gap-2 rounded-2xl border border-line px-4 py-3', draft?.id === a.id && 'border-accent bg-accent-50')}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">{a.name}</p>
                  <p className="text-[12px] text-ink-2">
                    {a.households} household{a.households === 1 ? '' : 's'} · {a.polygon.length} corners
                  </p>
                </div>
                <button type="button" disabled={!!draft} onClick={() => setDraft({ id: a.id, name: a.name, corners: [] })} aria-label={`Redraw ${a.name}`} title="Redraw" className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink disabled:opacity-40">
                  <Pencil className="size-4" />
                </button>
                <button type="button" disabled={!!draft} onClick={() => setRemoving(a)} aria-label={`Delete ${a.name}`} title="Delete" className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-bad-50 hover:text-bad disabled:opacity-40">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
            {!list.length && <Empty title="No areas yet">Draw one when the pilot area is decided. Until then, households are kept with their GPS and address.</Empty>}
          </ul>
        </Card>
      </div>

      {naming && draft && <NameDialog initial={draft.name} error={err} onClose={() => setNaming(false)} onSave={save} />}
      {removing && (
        <Modal
          open
          onClose={() => setRemoving(null)}
          title={`Delete ${removing.name}?`}
          subtitle={`Its ${removing.households} household${removing.households === 1 ? '' : 's'} stay, but won’t be in an area until you draw one around them.`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  const a = removing
                  setRemoving(null)
                  await api(`/areas/${a.id}`, { method: 'DELETE' }).catch((e) => setToast((e as Error).message))
                  setToast(`${a.name} deleted`)
                  void areas.reload()
                  void hh.reload()
                }}
              >
                Delete area
              </Button>
            </>
          }
        >
          {null}
        </Modal>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

function NameDialog({ initial, error, onClose, onSave }: { initial: string; error: string | null; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial)
  const ok = name.trim().length >= 2
  return (
    <Modal
      open
      onClose={onClose}
      title="Name this area"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Back to map
          </Button>
          <Button disabled={!ok} onClick={() => onSave(name.trim())}>
            Save area
          </Button>
        </>
      }
    >
      <Field label="Area name" error={error ?? undefined}>
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Garki Area 11" autoFocus onKeyDown={(e) => e.key === 'Enter' && ok && onSave(name.trim())} />
      </Field>
    </Modal>
  )
}
