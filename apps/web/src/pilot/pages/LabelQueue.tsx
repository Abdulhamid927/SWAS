/* To print and deliver: households registered with new labels that still have to be printed, laminated and handed over
   (or put up). Tick households to print their labels together, then mark them delivered once they're up. */
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PackageCheck, Printer } from 'lucide-react'
import { Card, PillToggle, StatusChip, cx } from '../../components/ui'
import { Button, Toast } from '../../components/overlay'
import { useRole } from '../../auth/auth'
import { api, useApi, type QueueHousehold } from '../api'
import { Empty, ErrorLine, Loading, fmtDate } from '../ui'
import { DeliverDialog } from './BinTools'
import { PrintLabels, type PrintLabel } from './QrLabels'

type Filter = 'print' | 'deliver' | 'all'

/** One household's labels, ready for the print sheet: address on every label, in bin order */
export const printLabelsOf = (hs: QueueHousehold[]): PrintLabel[] => hs.flatMap((h) => h.labels.map((l) => ({ code: l.code, address: h.address, district: h.district ?? h.area_name, wasteType: l.waste_type, size: l.size })))

export function LabelQueue({ queue }: { queue: ReturnType<typeof useApi<{ households: QueueHousehold[] }>> }) {
  const { data, error, loading, reload } = queue
  const canEdit = useRole() !== 'viewer'
  const [filter, setFilter] = useState<Filter>('all')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [printing, setPrinting] = useState<PrintLabel[] | null>(null)
  const [delivering, setDelivering] = useState<QueueHousehold | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const all = data?.households ?? []
  const rows = useMemo(() => all.filter((h) => filter === 'all' || h.stage === filter), [all, filter])
  const picked = all.filter((h) => sel.has(h.id))
  const printedOf = (h: QueueHousehold) => h.labels.filter((l) => l.printed_count > 0)
  const toDeliver = picked.flatMap(printedOf)
  const leftOut = picked.filter((h) => h.labels.some((l) => !l.printed_count)).length
  const allSel = rows.length > 0 && rows.every((h) => sel.has(h.id))
  const counts = { print: all.filter((h) => h.stage === 'print').length, deliver: all.filter((h) => h.stage === 'deliver').length }
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  const done = (m: string) => {
    setDelivering(null)
    setSel(new Set())
    setToast(m)
    void reload()
  }
  const deliverPicked = async () => {
    setBusy(true)
    try {
      const r = await api<{ delivered: number }>('/qr/delivered', { body: { labels: toDeliver.map((l) => ({ code: l.code, placedOn: 'bin' })) } })
      done(`${r.delivered} label${r.delivered === 1 ? '' : 's'} marked delivered, on the bin.${leftOut ? ` ${leftOut} household${leftOut === 1 ? ' still has' : 's still have'} labels to print first.` : ''} Change where one went from its household.`)
    } catch (e) {
      setToast((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <div>
      <p className="mb-3 text-[14px] text-ink-2">
        {counts.print} household{counts.print === 1 ? '' : 's'} waiting to print · {counts.deliver} printed and waiting to be delivered
      </p>
      <ErrorLine error={error} onRetry={reload} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <PillToggle
            options={[
              { value: 'all', label: 'All waiting' },
              { value: 'print', label: 'Waiting to print' },
              { value: 'deliver', label: 'Printed, not delivered' },
            ]}
            value={filter}
            onChange={(v) => {
              setFilter(v)
              setSel(new Set())
            }}
          />
          {rows.length > 0 && (
            <label className="ml-auto flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink-2">
              <input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((h) => h.id)))} className="size-4 accent-[#063B19]" /> Select all
            </label>
          )}
        </div>

        {/* What to do with the ticked households */}
        {sel.size > 0 && (
          <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-brand-50 px-4 py-3">
            <span className="mr-auto text-[13px] font-semibold text-brand">
              {sel.size} household{sel.size === 1 ? '' : 's'} · {picked.reduce((n, h) => n + h.labels.length, 0)} labels
            </span>
            <Button className="h-9 px-3 text-[13px]" variant="ghost" onClick={() => setPrinting(printLabelsOf(picked))}>
              <Printer className="size-4" /> Print
            </Button>
            {canEdit && (
              <Button className="h-9 px-3 text-[13px]" disabled={!toDeliver.length || busy} onClick={deliverPicked}>
                <PackageCheck className="size-4" /> {busy ? 'Saving…' : 'Mark delivered'}
              </Button>
            )}
          </div>
        )}

        {loading && !data ? (
          <Loading />
        ) : rows.length ? (
          <ul className="flex flex-col gap-2 px-4 pb-4">
            {rows.map((h) => (
              <li key={h.id} className={cx('flex flex-wrap items-start gap-3 rounded-2xl bg-sunken px-4 py-3', sel.has(h.id) && 'ring-2 ring-brand/30')}>
                <input type="checkbox" aria-label={`Select ${h.address}`} checked={sel.has(h.id)} onChange={() => toggle(h.id)} className="mt-1 size-4 shrink-0 accent-[#063B19]" />
                <div className="min-w-0 flex-[1_1_220px]">
                  <Link to={`/households/${h.id}`} className="text-[14px] font-semibold hover:text-brand hover:underline">
                    {h.address}
                  </Link>
                  <p className="text-[12px] text-ink-2">
                    {[h.district, h.area_name].filter(Boolean).join(' · ') || 'No area'} · registered {fmtDate(h.registered_at)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {h.labels.map((l) => (
                      <Link key={l.code} to={`/qr-codes/${l.code}`} className="rounded-full bg-surface px-2.5 py-1 text-[12px] font-medium hover:text-brand">
                        {l.waste_type} {l.size} · <span className="font-mono">{l.code}</span>
                        {!l.printed_count && <span className="text-warn"> · not printed</span>}
                      </Link>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {h.stage === 'print' ? <StatusChip tone="warn">Waiting to print</StatusChip> : <StatusChip tone="info">Printed, not delivered</StatusChip>}
                  {canEdit && printedOf(h).length > 0 && (
                    <button type="button" onClick={() => setDelivering(h)} className="text-[13px] font-semibold text-brand hover:underline">
                      Mark delivered
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title={all.length ? 'Nothing in this list' : 'Nothing waiting'}>{all.length ? 'Try another filter.' : 'Labels made when you add a household show up here.'}</Empty>
        )}
      </Card>

      {delivering && (
        <DeliverDialog
          household={{ id: delivering.id, address: delivering.address }}
          labels={printedOf(delivering).map((l) => ({ code: l.code, bin_code: l.bin_code, waste_type: l.waste_type, size: l.size, placed_on: null }))}
          onClose={() => setDelivering(null)}
          onDone={done}
        />
      )}
      <PrintLabels
        labels={printing}
        onDone={async (codes) => {
          setPrinting(null)
          await api('/qr/printed', { body: { codes } }).catch(() => {})
          setSel(new Set())
          setToast(`${codes.length} label${codes.length === 1 ? '' : 's'} sent to the printer. Laminate them, then mark them delivered once they’re up.`)
          void reload()
        }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
