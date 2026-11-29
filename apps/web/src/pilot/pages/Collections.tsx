/* Collections log (every scan in the pilot) and missed pickups, with a CSV download */
import { useSearchParams } from 'react-router'
import { Download } from 'lucide-react'
import { Card, PillToggle, StatusChip } from '../../components/ui'
import { pillSelectCls } from '../../components/form'
import { apiUrl, useApi, type Collector, type DueRow, type ScanRow } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, RowLink, Loading, fmtDate, fmtDateTime, RESULT_LABEL, RESULT_TONE, todayLocal, addDays } from '../ui'
import { Face } from '../pictures'

const PAGE = 100

export function Collections() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

function Inner() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'missed' ? 'missed' : 'log'
  const today = todayLocal()
  const from = params.get('from') ?? addDays(today, -6)
  const to = params.get('to') ?? today
  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v ? p.set(k, v) : p.delete(k)
    setParams(p, { replace: true })
  }

  return (
    <div>
      <PageHeader title="Collections" subtitle="Every bin scan from the collectors’ phones, and the pickups that were missed.">
        <PillToggle
          options={[
            { value: 'log', label: 'Collections log' },
            { value: 'missed', label: 'Missed pickups' },
          ]}
          value={tab}
          onChange={(v) => set({ tab: v === 'missed' ? 'missed' : '', page: '' })}
        />
      </PageHeader>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            From
            <input type="date" value={from} max={to} onChange={(e) => e.target.value && set({ from: e.target.value, page: '' })} className="h-10 rounded-full bg-sunken px-3 text-[13px] text-ink outline-none" />
          </label>
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            to
            <input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && set({ to: e.target.value, page: '' })} className="h-10 rounded-full bg-sunken px-3 text-[13px] text-ink outline-none" />
          </label>
          {tab === 'log' ? <LogFilters params={params} set={set} /> : null}
        </div>
        {tab === 'log' ? <Log params={params} from={from} to={to} set={set} /> : <Missed from={from} to={to} />}
      </Card>
    </div>
  )
}

function LogFilters({ params, set }: { params: URLSearchParams; set: (p: Record<string, string>) => void }) {
  const cols = useApi<{ collectors: Collector[] }>('/collectors')
  return (
    <>
      <select aria-label="Collector" value={params.get('collector') ?? ''} onChange={(e) => set({ collector: e.target.value, page: '' })} className={pillSelectCls}>
        <option value="">All collectors</option>
        {(cols.data?.collectors ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select aria-label="Result" value={params.get('result') ?? ''} onChange={(e) => set({ result: e.target.value, page: '' })} className={pillSelectCls}>
        <option value="">All results</option>
        <option value="collected">Collected (GPS verified)</option>
        <option value="unverified">GPS unverified</option>
        <option value="not_collected">Couldn’t collect</option>
      </select>
    </>
  )
}

function Log({ params, from, to, set }: { params: URLSearchParams; from: string; to: string; set: (p: Record<string, string>) => void }) {
  const page = Number(params.get('page') ?? '0') || 0
  const q = new URLSearchParams({ from, to })
  for (const k of ['collector', 'result']) if (params.get(k)) q.set(k, params.get(k)!)
  const { data, error, loading, reload } = useApi<{ total: number; scans: ScanRow[] }>(`/collections?${q}&limit=${PAGE}&offset=${page * PAGE}`, { pollMs: 60_000 })
  const csv = new URLSearchParams(q)
  csv.set('format', 'csv')
  const total = data?.total ?? 0
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
        <span className="text-[13px] text-ink-2">{loading && !data ? 'Loading…' : `${total} scan${total === 1 ? '' : 's'}`}</span>
        <a href={apiUrl(`/collections?${csv}`)} download className="inline-flex h-9 items-center gap-2 rounded-full border border-line px-4 text-[13px] font-semibold hover:bg-sunken">
          <Download className="size-4" /> Download CSV
        </a>
      </div>
      <div className="px-4">
        <ErrorLine error={error} onRetry={reload} />
      </div>
      {loading && !data ? (
        <Loading />
      ) : data?.scans.length ? (
        <Table head={['Scanned', 'Result', 'Distance from bin', 'Bin', 'Household', 'Collector', 'Arrived on server']}>
          {data.scans.map((s) => {
            // Made offline: arrived on the server well after the scan
            const late = new Date(s.received_at).getTime() - new Date(s.scanned_at).getTime() > 10 * 60_000
            return (
              <tr key={s.id}>
                <td className="whitespace-nowrap">{fmtDateTime(s.scanned_at)}</td>
                <td>
                  <StatusChip tone={RESULT_TONE[s.result]}>{RESULT_LABEL[s.result]}</StatusChip>
                  {s.reason && <div className="mt-1 text-[12px] text-ink-2">{s.reason}</div>}
                </td>
                <td className="tabular-nums">{s.distance_m == null ? '-' : `${Math.round(s.distance_m)} m`}</td>
                <td className="whitespace-nowrap">
                  {s.bin_code}
                  <div className="text-[12px] text-ink-2">{s.qr_code}</div>
                </td>
                <td>
                  <RowLink to={`/households/${s.property_id}`}>{s.address}</RowLink>
                  {s.area_name && <div className="text-[12px] text-ink-2">{s.area_name}</div>}
                </td>
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    <Face kind="collector" id={s.collector_id} name={s.collector_name} size={24} />
                    {s.collector_name}
                  </span>
                </td>
                <td className="whitespace-nowrap text-ink-2">
                  {fmtDateTime(s.received_at)}
                  {late && <div className="text-[12px] text-info">Synced later (offline)</div>}
                </td>
              </tr>
            )
          })}
        </Table>
      ) : (
        <Empty title="No scans in these dates">Change the dates or filters.</Empty>
      )}
      {total > PAGE && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3 text-[13px]">
          <span className="mr-auto text-ink-2">
            {page * PAGE + 1}-{Math.min(total, (page + 1) * PAGE)} of {total}
          </span>
          <button type="button" disabled={page === 0} onClick={() => set({ page: String(page - 1) })} className="h-9 rounded-full border border-line px-4 font-semibold disabled:opacity-40">
            Previous
          </button>
          <button type="button" disabled={(page + 1) * PAGE >= total} onClick={() => set({ page: String(page + 1) })} className="h-9 rounded-full border border-line px-4 font-semibold disabled:opacity-40">
            Next
          </button>
        </div>
      )}
    </>
  )
}

/* Bins that were due (from each household's own days) and not scanned that day */
function Missed({ from, to }: { from: string; to: string }) {
  const { data, error, loading, reload } = useApi<{ missed: DueRow[] }>(`/missed?from=${from}&to=${to}`)
  const rows = data?.missed ?? []
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
        <span className="text-[13px] text-ink-2">{loading && !data ? 'Loading…' : `${rows.length} missed pickup${rows.length === 1 ? '' : 's'} · today only counts after midnight`}</span>
      </div>
      <div className="px-4">
        <ErrorLine error={error} onRetry={reload} />
      </div>
      {rows.length ? (
        <Table head={['Day', 'Bin', 'Household', 'Area']}>
          {rows.map((r) => (
            <tr key={`${r.date}-${r.bin_id}`}>
              <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
              <td>{r.bin_code}</td>
              <td>
                <RowLink to={`/households/${r.property_id}`}>{r.address}</RowLink>
              </td>
              <td>{r.area_name ?? '-'}</td>
            </tr>
          ))}
        </Table>
      ) : (
        !loading && <Empty title="No missed pickups">Every bin that was due in these dates was scanned.</Empty>
      )}
    </>
  )
}
