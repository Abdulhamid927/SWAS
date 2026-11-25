import { useMemo, useState } from 'react'
import { Sparkles, TriangleAlert, Check } from 'lucide-react'
import { Modal, Button } from './overlay'
import { Avatar, cx } from './ui'
import { contractors } from '../data/sample'
import { useCollectors } from '../data/collectorStore'
import { collectorCovering, zoneName, type BinRecord } from '../data/binStore'
import { pointInPolygon } from '../lib/geo'

/*
  Assign one or more bins to a collector.
  Suggests the collector whose route area covers most of the bins, and
  warns (without blocking) when the chosen collector's area doesn't cover them.
*/
export function AssignDialog({ open, bins, onClose, onConfirm }: {
  open: boolean
  bins: BinRecord[]
  onClose: () => void
  onConfirm: (collectorId: string) => void
}) {
  const collectors = useCollectors()
  // Count how many selected bins each collector's area covers
  const coverage = useMemo(() => {
    const m = new Map<string, number>()
    bins.forEach((b) => {
      const c = collectorCovering(b.position)
      if (c) m.set(c.id, (m.get(c.id) ?? 0) + 1)
    })
    return m
  }, [bins, collectors])

  const suggested = useMemo(() => {
    let best: string | null = null
    coverage.forEach((n, id) => {
      if (!best || n > (coverage.get(best) ?? 0)) best = id
    })
    return best as string | null
  }, [coverage])

  const [chosen, setChosen] = useState<string | null>(null)
  const pickedId = chosen ?? suggested
  const picked = collectors.find((c) => c.id === pickedId) ?? null
  const outside = picked ? bins.filter((b) => !pointInPolygon(b.position, picked.area)).length : 0

  // Collectors working in the same zones as the selected bins
  const sameZone = (id: string) => bins.filter((b) => b.zoneId === collectors.find((c) => c.id === id)?.zoneId).length
  // Order: covers the most bins, then same zone, then the rest
  const ordered = [...collectors].sort((a, b) => (coverage.get(b.id) ?? 0) - (coverage.get(a.id) ?? 0) || sameZone(b.id) - sameZone(a.id))

  const close = () => {
    setChosen(null)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={bins.length === 1 ? `Assign ${bins[0].id}` : `Assign ${bins.length} bins`}
      subtitle="Each bin is serviced by one collector, inside their route area."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!pickedId}
            onClick={() => {
              if (pickedId) onConfirm(pickedId)
              setChosen(null)
            }}
          >
            Assign to {picked ? picked.name.split(' ')[0] : 'collector'}
          </Button>
        </>
      }
    >
      {suggested ? (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-brand-50 p-3.5 text-[13px]">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
          <p>
            <span className="font-semibold">Suggested: {collectors.find((c) => c.id === suggested)?.name}.</span>{' '}
            Their route area covers {coverage.get(suggested)} of {bins.length} {bins.length === 1 ? 'bin' : 'bins'}.
          </p>
        </div>
      ) : (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-warn-50 p-3.5 text-[13px] text-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
          <p>
            <span className="font-semibold">No route area covers {bins.length === 1 ? 'this bin' : 'these bins'}.</span> You can still assign a collector; consider
            extending a nearby route area on the Collectors page.
          </p>
        </div>
      )}

      <ul className="flex max-h-[300px] flex-col gap-1 overflow-y-auto" role="radiogroup" aria-label="Collector">
        {ordered.map((c, i) => {
          const selected = c.id === pickedId
          const covers = coverage.get(c.id) ?? 0
          return (
            <li key={c.id}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setChosen(c.id)}
                className={cx(
                  'flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors',
                  selected ? 'border-brand bg-brand-50' : 'border-transparent hover:bg-sunken',
                )}
              >
                <Avatar initials={c.initials} index={i} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">{c.name}</span>
                  <span className="block truncate text-[12px] text-ink-2">
                    {zoneName(c.zoneId)} · {contractors.find((k) => k.id === c.contractorId)?.name}
                  </span>
                </span>
                {covers > 0 ? (
                  <span className="rounded-full bg-good-50 px-2 py-0.5 text-[11px] font-semibold text-good">Covers {covers}</span>
                ) : (
                  sameZone(c.id) > 0 && <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-semibold text-ink-2">Same zone</span>
                )}
                <span className={cx('grid size-5 place-items-center rounded-full border', selected ? 'border-brand bg-brand text-white' : 'border-line')}>
                  {selected && <Check className="size-3" strokeWidth={3} />}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {picked && outside > 0 && (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-warn-50 p-3 text-[13px]">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
          <span>
            {outside} of {bins.length} {bins.length === 1 ? 'bin is' : 'bins are'} outside {picked.name.split(' ')[0]}’s route area. You can still assign; it won’t be blocked.
          </span>
        </p>
      )}
    </Modal>
  )
}
