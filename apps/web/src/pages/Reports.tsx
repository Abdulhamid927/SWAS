import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Search, X, ChevronLeft, ChevronRight, Inbox, AlarmClock, UserRoundCheck, CircleCheck, Camera } from 'lucide-react'
import { Card, StatusChip, Avatar, cx } from '../components/ui'
import { usePlaceFilter, PlaceFilterSelects } from '../components/PlaceFilter'
import { zoneName } from '../data/binStore'
import { useCollectors } from '../data/collectorStore'
import { useReports, isOpen, isOverdue, ago, dueText, reportKinds, type Report, type ReportKind, type ReportStatus } from '../data/reportStore'
import { KindIcon } from '../components/ReportBits'

const PAGE_SIZE = 12
const selectCls =
  'h-10 min-w-0 rounded-full border border-transparent bg-sunken pr-9 max-sm:flex-1 max-sm:basis-[40%] pl-4 text-[13px] font-medium text-ink outline-none transition-colors hover:bg-[#eceee9] focus:border-brand/30 focus:bg-surface appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23545c57%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_12px_center] bg-no-repeat'

type Quick = 'all' | 'open' | 'overdue' | 'assigned' | 'done'
const quicks: Quick[] = ['all', 'open', 'overdue', 'assigned', 'done']

export const statusChip: Record<ReportStatus, { label: string; tone: 'good' | 'warn' | 'bad' | 'info' | 'idle' }> = {
  open: { label: 'Open', tone: 'warn' },
  assigned: { label: 'Assigned', tone: 'info' },
  resolved: { label: 'Resolved', tone: 'good' },
}

function SummaryCard({ icon: Icon, label, value, hint, active, onClick, tone }: { icon: typeof Inbox; label: string; value: number; hint: string; active: boolean; onClick: () => void; tone?: 'bad' }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={cx('flex items-center gap-4 rounded-card bg-surface p-4 text-left shadow-card transition-all', active ? 'shadow-pop ring-[1.5px] ring-brand/80' : 'hover:-translate-y-0.5 hover:shadow-pop')}>
      <span className={cx('hidden size-12 shrink-0 place-items-center rounded-2xl sm:grid', active ? 'bg-brand text-white' : tone === 'bad' && value ? 'bg-bad-50 text-bad' : 'bg-brand-50 text-brand')}>
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className={cx('text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums', tone === 'bad' && value > 0 && 'text-bad')}>{value}</span>
          <span className="text-[14px] font-semibold">{label}</span>
        </span>
        <span className="mt-1 block truncate text-[12px] text-ink-2">{hint}</span>
      </span>
    </button>
  )
}

/* ---------------- Page ---------------- */
export function Reports() {
  const reports = useReports()
  const collectors = useCollectors()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [quick, setQuick] = useState<Quick>(() => (quicks.includes(params.get('status') as Quick) ? (params.get('status') as Quick) : 'all'))
  const [query, setQuery] = useState('')
  // LGA → zone → area filter (same structure as the live map); ?zone= may be an area or zone id
  const place = usePlaceFilter(params.get('zone'))
  const [kind, setKind] = useState<'all' | ReportKind>('all')
  const [page, setPage] = useState(0)

  const now = Date.now()
  const weekAgo = now - 7 * 24 * 3_600_000
  const counts = {
    open: reports.filter(isOpen).length,
    overdue: reports.filter((r) => isOverdue(r, now)).length,
    assigned: reports.filter((r) => r.status === 'assigned').length,
    done: reports.filter((r) => !isOpen(r) && (r.resolvedAt?.getTime() ?? 0) > weekAgo).length,
  }

  const filtered = reports
    .filter((r) => {
      if (quick === 'open' && !isOpen(r)) return false
      if (quick === 'overdue' && !isOverdue(r, now)) return false
      if (quick === 'assigned' && r.status !== 'assigned') return false
      if (quick === 'done' && (isOpen(r) || (r.resolvedAt?.getTime() ?? 0) <= weekAgo)) return false
      if (!place.matches(r.zoneId)) return false
      if (kind !== 'all' && r.kind !== kind) return false
      const q = query.trim().toLowerCase()
      if (q && ![r.id, r.property, r.reporter, r.note, r.binId ?? ''].some((s) => s.toLowerCase().includes(q))) return false
      return true
    })
    // Open work first (overdue at the top), then everything else newest first
    .sort((a, b) => {
      const rank = (r: Report) => (isOverdue(r, now) ? 0 : isOpen(r) ? 1 : 2)
      return rank(a) - rank(b) || (rank(a) < 2 ? a.dueAt.getTime() - b.dueAt.getTime() : b.createdAt.getTime() - a.createdAt.getTime())
    })
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const rows = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const anyFilter = quick !== 'all' || query || place.any || kind !== 'all'
  const setQ = (q: Quick) => (setQuick(quick === q ? 'all' : q), setPage(0))

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">From residents</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            Reports <span className="text-ink-3">{reports.length}</span>
          </h1>
        </div>
        <p className="max-w-[360px] text-[13px] text-ink-2">Residents send these from their app. Assign a collector; they resolve it in the field and the result appears here.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <SummaryCard icon={Inbox} label="Open" value={counts.open} hint="Waiting to be resolved" active={quick === 'open'} onClick={() => setQ('open')} />
        <SummaryCard icon={AlarmClock} label="Overdue" value={counts.overdue} hint="Past the response target" active={quick === 'overdue'} onClick={() => setQ('overdue')} tone="bad" />
        <SummaryCard icon={UserRoundCheck} label="Assigned" value={counts.assigned} hint="A collector is on it" active={quick === 'assigned'} onClick={() => setQ('assigned')} />
        <SummaryCard icon={CircleCheck} label="Resolved" value={counts.done} hint="By collectors, last 7 days" active={quick === 'done'} onClick={() => setQ('done')} />
      </div>

      <Card className="p-3 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 px-1 pb-4">
          <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-full max-sm:basis-full border border-transparent bg-sunken px-4 transition-colors focus-within:border-brand/30 focus-within:bg-surface sm:max-w-[340px]">
            <Search className="size-4 text-ink-3" />
            <input type="search" value={query} onChange={(e) => (setQuery(e.target.value), setPage(0))} placeholder="Search ID, property, resident…" className="w-full bg-transparent text-[13px] outline-none placeholder:text-ink-3" />
          </label>
          <select aria-label="Kind" className={selectCls} value={kind} onChange={(e) => (setKind(e.target.value as 'all' | ReportKind), setPage(0))}>
            <option value="all">All kinds</option>
            {reportKinds.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <PlaceFilterSelects f={place} selectCls={selectCls} onChange={() => setPage(0)} />
          {anyFilter && (
            <button type="button" onClick={() => (setQuick('all'), setQuery(''), place.reset(), setKind('all'), setPage(0))} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
              <X className="size-4" />
              Clear
            </button>
          )}
          <span className="ml-auto text-[13px] text-ink-2">{filtered.length} {filtered.length === 1 ? 'report' : 'reports'}</span>
        </div>

        <div className="overflow-x-auto swas-scroll">
          <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr className="text-[12px] text-ink-2">
                <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">Report</th>
                <th className="bg-sunken px-3 py-3 font-medium">Property</th>
                <th className="bg-sunken px-3 py-3 font-medium">Reported by</th>
                <th className="bg-sunken px-3 py-3 font-medium">Response</th>
                <th className="bg-sunken px-3 py-3 font-medium">Assigned to</th>
                <th className="rounded-r-2xl bg-sunken px-3 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const c = collectors.find((x) => x.id === r.assignedTo)
                const overdue = isOverdue(r, now)
                return (
                  <tr key={r.id} className="group cursor-pointer" onClick={() => navigate(`/reports/${r.id}`)}>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <div className="flex items-center gap-3">
                        <KindIcon kind={r.kind} />
                        <div className="min-w-0 max-w-[260px]">
                          <div className="flex items-center gap-2 font-semibold">
                            <Link to={`/reports/${r.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{r.kind}</Link>
                            <span className="font-mono text-[11px] font-medium text-ink-3">{r.id}</span>
                            {r.photo && <Camera className="size-3.5 text-ink-3" aria-label="Photo attached" />}
                          </div>
                          <div className="truncate text-[12px] text-ink-2">{r.note}</div>
                        </div>
                      </div>
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <div className="font-medium">{r.property}</div>
                      <div className="text-[12px] text-ink-2">{zoneName(r.zoneId)}</div>
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <div className="font-medium">{r.reporter}</div>
                      <div className="text-[12px] text-ink-2">{ago(r.createdAt, now)}</div>
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      {isOpen(r) ? (
                        <span className={cx('font-semibold', overdue ? 'text-bad' : 'text-ink')}>{dueText(r, now)}</span>
                      ) : (
                        <span className="text-ink-2">Resolved {r.resolvedAt && ago(r.resolvedAt, now).toLowerCase()}</span>
                      )}
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      {c ? (
                        <span className="flex items-center gap-2">
                          <Avatar initials={c.initials} index={collectors.indexOf(c)} size={28} />
                          <span className="font-medium">{c.name}</span>
                        </span>
                      ) : (
                        <span className="text-ink-3">Not yet</span>
                      )}
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <span className="flex flex-wrap gap-1.5">
                        <StatusChip tone={statusChip[r.status].tone}>{statusChip[r.status].label}</StatusChip>
                        {overdue && <StatusChip tone="bad">Overdue</StatusChip>}
                      </span>
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[13px] text-ink-2">No reports match these filters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between gap-3 px-1 pt-4 text-[13px] text-ink-2">
            <span>{current * PAGE_SIZE + 1}–{Math.min(filtered.length, (current + 1) * PAGE_SIZE)} of {filtered.length}</span>
            <div className="flex gap-2">
              <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)} className="grid size-9 place-items-center rounded-full border border-line disabled:opacity-40 enabled:hover:bg-sunken">
                <ChevronLeft className="size-4" />
              </button>
              <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-9 place-items-center rounded-full border border-line disabled:opacity-40 enabled:hover:bg-sunken">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </Card>

    </div>
  )
}
