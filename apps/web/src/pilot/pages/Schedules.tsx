/* ------------------------------------------------------------------
   Schedules: which days each household's bins are collected.
   - The week at a glance: how many households are due each day
   - Change one household's days by tapping them (saves straight away)
   - Or set the same days for every household in the current filter
   A bin due on a day and not scanned by midnight counts as missed.
------------------------------------------------------------------- */
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CalendarDays, Search } from 'lucide-react'
import { Card, CardHeader, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { inputCls, pillSelectCls } from '../../components/form'
import { api, useApi, type Area, type Collector, type HouseholdRow } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, Loading, RowLink, DAY_SHORT, daysLabel } from '../ui'
import { Face } from '../pictures'

export function Schedules() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

const ORDER = [1, 2, 3, 4, 5, 6, 0]
const PRESETS: [string, number[]][] = [
  ['Mon, Wed, Fri', [1, 3, 5]],
  ['Tue, Thu, Sat', [2, 4, 6]],
  ['Every day', [0, 1, 2, 3, 4, 5, 6]],
  ['Saturdays', [6]],
]
const same = (a: number[], b: number[]) => [...a].sort().join() === [...b].sort().join()

function Inner() {
  const { data, error, loading, reload } = useApi<{ households: HouseholdRow[] }>('/households')
  const areas = useApi<{ areas: Area[] }>('/areas')
  const team = useApi<{ collectors: Collector[] }>('/collectors')
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const area = params.get('area') ?? ''
  const who = params.get('collector') ?? ''
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        if (v) p.set(k, v)
        else p.delete(k)
        return p
      },
      { replace: true },
    )

  // Days changed here show straight away, before the list reloads
  const [local, setLocal] = useState<Record<string, number[]>>({})
  const [saving, setSaving] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<string | null>(null)
  const [bulk, setBulk] = useState<number[] | null>(null)
  const [bulkBusy, setBulkBusy] = useState<{ done: number; of: number } | null>(null)

  const all = useMemo(() => (data?.households ?? []).map((h) => ({ ...h, collection_days: local[h.id] ?? h.collection_days ?? [] })), [data, local])
  const term = q.trim().toLowerCase()
  const rows = all.filter(
    (h) =>
      (!area || (area === 'none' ? !h.area_id : h.area_id === area)) &&
      (!who || (who === 'none' ? !h.collector_id : h.collector_id === who)) &&
      (!term || h.address.toLowerCase().includes(term)),
  )
  const perDay = ORDER.map((d) => ({ d, n: rows.filter((h) => h.collection_days.includes(d)).length }))
  const max = Math.max(1, ...perDay.map((x) => x.n))
  const noDays = rows.filter((h) => !h.collection_days.length).length

  const saveDays = async (h: HouseholdRow, days: number[]) => {
    const before = local[h.id]
    setLocal((s) => ({ ...s, [h.id]: days }))
    setSaving((s) => new Set(s).add(h.id))
    try {
      await api(`/households/${h.id}/days`, { method: 'PUT', body: { days } })
    } catch (e) {
      setLocal((s) => {
        const n = { ...s }
        if (before) n[h.id] = before
        else delete n[h.id]
        return n
      })
      setToast(`Not saved: ${(e as Error).message}`)
    } finally {
      setSaving((s) => {
        const n = new Set(s)
        n.delete(h.id)
        return n
      })
    }
  }

  const applyBulk = async (days: number[]) => {
    const targets = rows.filter((h) => !same(h.collection_days, days))
    setBulkBusy({ done: 0, of: targets.length })
    let failed = 0
    for (const [i, h] of targets.entries()) {
      try {
        await api(`/households/${h.id}/days`, { method: 'PUT', body: { days } })
        setLocal((s) => ({ ...s, [h.id]: days }))
      } catch {
        failed++
      }
      setBulkBusy({ done: i + 1, of: targets.length })
    }
    setBulkBusy(null)
    setBulk(null)
    setToast(failed ? `${targets.length - failed} saved, ${failed} didn’t save. Try again.` : `${targets.length} households now collected ${daysLabel(days)}`)
    void reload()
  }

  return (
    <div>
      <PageHeader title="Schedules" subtitle="The days each household’s bins are collected. A bin due on one of its days and not scanned by midnight counts as missed.">
        <Button disabled={!rows.length} onClick={() => setBulk([1, 3, 5])}>
          <CalendarDays className="size-4" /> Set days for {rows.length === all.length ? 'all' : `these ${rows.length}`}
        </Button>
      </PageHeader>
      <ErrorLine error={error} onRetry={reload} />

      {/* The week at a glance */}
      <Card className="mb-4 p-5">
        <CardHeader title="Households due each day" subtitle={noDays ? `${noDays} households have no collection days, so they never show as due.` : 'Every household in this list has at least one day.'} />
        <div className="mt-4 grid grid-cols-7 items-end gap-2" style={{ height: 120 }}>
          {perDay.map(({ d, n }) => (
            <div key={d} className="flex h-full flex-col items-center justify-end gap-1.5">
              <span className="text-[12px] font-semibold tabular-nums">{n}</span>
              <div className="w-full max-w-12 rounded-t-xl bg-brand" style={{ height: `${Math.max(4, (n / max) * 80)}px`, opacity: n ? 1 : 0.2 }} />
              <span className="text-[12px] text-ink-2">{DAY_SHORT[d]}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <label className="relative min-w-[200px] flex-1">
            <span className="sr-only">Search address</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" />
            <input value={q} onChange={(e) => set('q', e.target.value)} placeholder="Address" className={cx(inputCls, 'pl-10')} />
          </label>
          <label>
            <span className="sr-only">Area</span>
            <select value={area} onChange={(e) => set('area', e.target.value)} className={pillSelectCls}>
              <option value="">All areas</option>
              {(areas.data?.areas ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              <option value="none">Outside any area</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Collector</span>
            <select value={who} onChange={(e) => set('collector', e.target.value)} className={pillSelectCls}>
              <option value="">All collectors</option>
              {(team.data?.collectors ?? [])
                .filter((c) => c.status !== 'pending')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              <option value="none">Not on a round</option>
            </select>
          </label>
        </div>
        {loading && !data ? (
          <Loading />
        ) : rows.length ? (
          <Table head={['Household', 'Collector', 'Collection days (tap to change)']}>
            {rows.map((h) => (
              <tr key={h.id}>
                <td>
                  <RowLink to={`/households/${h.id}`}>{h.address}</RowLink>
                  {h.area_name && <div className="text-[12px] text-ink-2">{h.area_name}</div>}
                </td>
                <td>
                  {h.collector_name ? (
                    <span className="inline-flex items-center gap-2">
                      <Face kind="collector" id={h.collector_id} name={h.collector_name} size={24} />
                      {h.collector_name}
                    </span>
                  ) : (
                    <span className="text-ink-3">Not on a round</span>
                  )}
                </td>
                <td>
                  <div className={cx('flex flex-wrap gap-1', saving.has(h.id) && 'opacity-60')} role="group" aria-label={`Collection days for ${h.address}`}>
                    {ORDER.map((d) => {
                      const on = h.collection_days.includes(d)
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          disabled={saving.has(h.id)}
                          onClick={() => void saveDays(h, on ? h.collection_days.filter((x) => x !== d) : [...h.collection_days, d].sort())}
                          className={cx('h-8 w-11 rounded-full text-[12px] font-semibold transition-colors', on ? 'bg-brand text-white' : 'bg-sunken text-ink-3 hover:text-ink')}
                        >
                          {DAY_SHORT[d]}
                        </button>
                      )
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title={all.length ? 'No households match' : 'No households yet'}>{all.length ? 'Change the filters above.' : 'Households appear here when collectors register them in the app.'}</Empty>
        )}
      </Card>

      {bulk && (
        <Modal
          open
          onClose={() => !bulkBusy && setBulk(null)}
          title={`Set collection days for ${rows.length} households`}
          subtitle="Every household in the current list gets these days. Households that already have them are left alone."
          footer={
            <>
              <Button variant="ghost" disabled={!!bulkBusy} onClick={() => setBulk(null)}>
                Cancel
              </Button>
              <Button disabled={!!bulkBusy} onClick={() => void applyBulk(bulk)}>
                {bulkBusy ? `Saving ${bulkBusy.done} of ${bulkBusy.of}…` : `Save for ${rows.filter((h) => !same(h.collection_days, bulk)).length} households`}
              </Button>
            </>
          }
        >
          <div className="flex flex-wrap gap-2">
            {ORDER.map((d) => {
              const on = bulk.includes(d)
              return (
                <button key={d} type="button" aria-pressed={on} onClick={() => setBulk((s) => (s ? (on ? s.filter((x) => x !== d) : [...s, d].sort()) : s))} className={cx('h-10 w-14 rounded-full text-[13px] font-semibold transition-colors', on ? 'swas-gloss bg-brand text-white' : 'bg-sunken text-ink-2 hover:text-ink')}>
                  {DAY_SHORT[d]}
                </button>
              )
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {PRESETS.map(([label, v]) => (
              <button key={label} type="button" onClick={() => setBulk(v)} className="rounded-full border border-line px-3 py-1 text-[12px] font-medium text-ink-2 hover:border-brand hover:text-brand">
                {label}
              </button>
            ))}
          </div>
          {!bulk.length && <p className="mt-3 text-[13px] font-medium text-warn">With no days, these households never show as due or missed.</p>}
        </Modal>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
