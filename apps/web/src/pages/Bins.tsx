import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Plus, Search, Download, X, UserPlus, MapPinOff, QrCode, Trash2, UserX, ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react'
import { Card, Avatar, StatusChip, statusMeta, cx } from '../components/ui'
import { usePlaceFilter, PlaceFilterSelects } from '../components/PlaceFilter'
import { Button, Toast } from '../components/overlay'
import { OutOfServiceList } from '../components/Lifecycle'
import { AssignDialog } from '../components/AssignDialog'
import { CreateBinDrawer } from '../components/CreateBinDrawer'
import { zoneOfPlace, getLga, areaName } from '../data/abuja'
import { downloadCsv, stamp } from '../lib/csv'
import { logAudit } from '../data/auditStore'
import { useCollectors } from '../data/collectorStore'
import { assignBins, collectorById, isOutsideRoutes, useBins, useAllBins, zoneName, type BinRecord, type QrStatus } from '../data/binStore'

const PAGE_SIZE = 12

type Quick = 'all' | 'unassigned' | 'outside' | 'qr'

const qrMeta: Record<QrStatus, { label: string; tone: 'good' | 'info' | 'idle' }> = {
  active: { label: 'Active', tone: 'good' },
  linked: { label: 'Linked, not activated', tone: 'info' },
  none: { label: 'No code yet', tone: 'idle' },
}

const selectCls =
  'h-10 min-w-0 rounded-full border border-transparent bg-sunken pr-9 max-sm:flex-1 max-sm:basis-[40%] pl-4 text-[13px] font-medium text-ink outline-none transition-colors hover:bg-[#eceee9] focus:border-brand/30 focus:bg-surface appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23545c57%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_12px_center] bg-no-repeat'

function SummaryCard({ icon: Icon, label, value, hint, active, tone, onClick }: {
  icon: typeof Trash2
  label: string
  value: number
  hint: string
  active: boolean
  tone: 'brand' | 'accent' | 'warn' | 'info'
  onClick: () => void
}) {
  const tones = {
    brand: 'bg-brand-50 text-brand',
    accent: 'bg-accent-50 text-accent-dark',
    warn: 'bg-warn-50 text-warn',
    info: 'bg-info-50 text-info',
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'flex items-center gap-4 rounded-card bg-surface p-4 text-left shadow-card ring-[1.5px] transition-all',
        active ? 'shadow-pop ring-brand/80' : 'ring-transparent hover:-translate-y-0.5 hover:shadow-pop',
      )}
    >
      <span className={cx('hidden size-12 shrink-0 place-items-center rounded-2xl sm:grid', tones[tone])}>
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</span>
          <span className="text-[14px] font-semibold">{label}</span>
        </span>
        <span className="mt-1 block truncate text-[12px] text-ink-2">{hint}</span>
      </span>
    </button>
  )
}

export function Bins() {
  const bins = useBins()
  const retired = useAllBins().filter((b) => b.retired)
  const collectors = useCollectors()
  // Links from the Overview can pre-set filters, e.g. /bins?status=missed or ?quick=outside
  const [params, setParams] = useSearchParams()
  const [quick, setQuick] = useState<Quick>(() => (['unassigned', 'outside', 'qr'].includes(params.get('quick') ?? '') ? (params.get('quick') as Quick) : 'all'))
  const [query, setQuery] = useState('')
  // LGA → zone → area filter (same structure as the live map); ?zone= may be an area or zone id
  const place = usePlaceFilter(params.get('zone'))
  const [collector, setCollector] = useState(() => params.get('collector') ?? 'all')
  const [status, setStatus] = useState(() => params.get('status') ?? 'all')
  const [qr, setQr] = useState<'all' | QrStatus>('all')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [assigning, setAssigning] = useState<BinRecord[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const clearToast = useCallback(() => setToast(null), [])

  // "+ Create bin" on the Overview links here with ?new=1; filter params are read once, then cleared
  useEffect(() => {
    if (params.get('new') === '1') setCreating(true)
    if ([...params.keys()].length) setParams({}, { replace: true })
  }, [params, setParams])

  const counts = useMemo(
    () => ({
      all: bins.length,
      unassigned: bins.filter((b) => !b.collectorId).length,
      outside: bins.filter(isOutsideRoutes).length,
      qr: bins.filter((b) => b.qr !== 'active').length,
    }),
    [bins, collectors],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return bins.filter((b) => {
      if (quick === 'unassigned' && b.collectorId) return false
      if (quick === 'outside' && !isOutsideRoutes(b)) return false
      if (quick === 'qr' && b.qr === 'active') return false
      if (!place.matches(b.zoneId)) return false
      if (collector === 'none' && b.collectorId) return false
      if (collector !== 'all' && collector !== 'none' && b.collectorId !== collector) return false
      if (qr !== 'all' && b.qr !== qr) return false
      if (status !== 'all' && b.status !== status) return false
      if (q) {
        const name = collectorById(b.collectorId)?.name ?? ''
        if (![b.id, b.property, zoneName(b.zoneId), name].some((s) => s.toLowerCase().includes(q))) return false
      }
      return true
    })
  }, [bins, quick, query, place.key, collector, qr, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Export every bin matching the current filters (not just this page)
  const exportBins = () => {
    downloadCsv(`swas-bins-${stamp()}.csv`, [
      ['Bin ID', 'Property', 'LGA', 'Zone', 'Area', 'Waste type', 'Size', 'QR status', 'QR code', 'Collector', 'Inside a route area', 'Last collected', 'Status', 'Latitude', 'Longitude'],
      ...filtered.map((b) => {
        const d = zoneOfPlace(b.zoneId)
        return [
          b.id, b.property, d ? getLga(d.lgaId)?.name : '', d?.name, d && d.id !== b.zoneId ? areaName(b.zoneId) : '', b.wasteType, b.size, qrMeta[b.qr].label, b.qrCode,
          collectorById(b.collectorId)?.name ?? 'Unassigned', isOutsideRoutes(b) ? 'No' : 'Yes', b.lastCollected ?? 'Never', b.status === 'new' ? 'New' : statusMeta[b.status].label,
          b.position[0].toFixed(6), b.position[1].toFixed(6),
        ]
      }),
    ])
    logAudit('bins', 'Exported bins', `${filtered.length} bins`, { link: '/bins', detail: anyFilter ? 'Filtered list' : 'All bins' })
    setToast(`Exported ${filtered.length} ${filtered.length === 1 ? 'bin' : 'bins'}`)
  }

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const anyFilter = quick !== 'all' || query || place.any || collector !== 'all' || qr !== 'all' || status !== 'all'

  // "Across 1 zone, 8 areas": how widely bins are spread
  const zoneCount = new Set(bins.map((b) => zoneOfPlace(b.zoneId)?.id)).size
  const spread = `Across ${zoneCount} ${zoneCount === 1 ? 'zone' : 'zones'}, ${new Set(bins.map((b) => b.zoneId)).size} areas`

  const resetPage = () => setPage(0)
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const togglePage = () =>
    setSelected((s) => {
      const n = new Set(s)
      rows.forEach((r) => (allOnPage ? n.delete(r.id) : n.add(r.id)))
      return n
    })
  const clearFilters = () => {
    setQuick('all')
    setQuery('')
    place.reset()
    setCollector('all')
    setQr('all')
    setStatus('all')
    resetPage()
  }

  return (
    <div className="flex flex-col gap-6 pb-28">
      {/* Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">Registry</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            Bins <span className="text-ink-3">{bins.length}</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={exportBins} disabled={!filtered.length} title={`Download the ${filtered.length} bins shown as a spreadsheet (CSV)`}>
            <Download className="size-[17px]" strokeWidth={1.75} />
            Export
          </Button>
          <Button variant="accent" onClick={() => setCreating(true)}>
            <Plus className="size-[18px]" strokeWidth={2.25} />
            Create bin
          </Button>
        </div>
      </div>

      {/* Quick filters */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <SummaryCard icon={Trash2} tone="brand" label="All bins" value={counts.all} hint={spread} active={quick === 'all'} onClick={() => (setQuick('all'), resetPage())} />
        <SummaryCard icon={UserX} tone="accent" label="Unassigned" value={counts.unassigned} hint="No collector services them yet" active={quick === 'unassigned'} onClick={() => (setQuick('unassigned'), resetPage())} />
        <SummaryCard icon={MapPinOff} tone="warn" label="Outside any route" value={counts.outside} hint="Not inside a collector’s area" active={quick === 'outside'} onClick={() => (setQuick('outside'), resetPage())} />
        <SummaryCard icon={QrCode} tone="info" label="QR not active" value={counts.qr} hint="Awaiting on-site activation" active={quick === 'qr'} onClick={() => (setQuick('qr'), resetPage())} />
      </div>

      <Card className="p-3 sm:p-5">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 px-1 pb-4">
          <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-full max-sm:basis-full border border-transparent bg-sunken px-4 transition-colors focus-within:border-brand/30 focus-within:bg-surface sm:max-w-[340px]">
            <Search className="size-4 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => (setQuery(e.target.value), resetPage())}
              placeholder="Search ID, property, collector…"
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-ink-3"
            />
          </label>
          <PlaceFilterSelects f={place} selectCls={selectCls} onChange={resetPage} />
          <select aria-label="Collector" className={selectCls} value={collector} onChange={(e) => (setCollector(e.target.value), resetPage())}>
            <option value="all">All collectors</option>
            <option value="none">Unassigned</option>
            {collectors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select aria-label="Status" className={selectCls} value={status} onChange={(e) => (setStatus(e.target.value), resetPage())}>
            <option value="all">All statuses</option>
            <option value="collected">Collected</option>
            <option value="pending">Pending</option>
            <option value="missed">Missed</option>
            <option value="unverified">GPS unverified</option>
            <option value="new">New</option>
          </select>
          <select aria-label="QR status" className={selectCls} value={qr} onChange={(e) => (setQr(e.target.value as 'all' | QrStatus), resetPage())}>
            <option value="all">Any QR status</option>
            <option value="active">QR active</option>
            <option value="linked">Linked, not activated</option>
            <option value="none">No code yet</option>
          </select>
          {anyFilter && (
            <button type="button" onClick={clearFilters} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
              <X className="size-4" />
              Clear
            </button>
          )}
          <span className="ml-auto text-[13px] text-ink-2">
            {filtered.length} {filtered.length === 1 ? 'bin' : 'bins'}
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto swas-scroll swas-scroll--check">
          <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr className="text-[12px] text-ink-2">
                <th className="w-10 rounded-l-2xl bg-sunken py-3 pl-3">
                  <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={togglePage} className="size-4 accent-[#063B19]" />
                </th>
                <th className="bg-sunken px-3 py-3 font-medium">Bin</th>
                <th className="bg-sunken px-3 py-3 font-medium">Property</th>
                <th className="bg-sunken px-3 py-3 font-medium">Zone</th>
                <th className="bg-sunken px-3 py-3 font-medium">QR code</th>
                <th className="bg-sunken px-3 py-3 font-medium">Collector</th>
                <th className="bg-sunken px-3 py-3 font-medium">Last collected</th>
                <th className="bg-sunken px-3 py-3 font-medium">Today</th>
                <th className="w-12 rounded-r-2xl bg-sunken" />
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => {
                const col = collectorById(b.collectorId)
                const outside = isOutsideRoutes(b)
                const isSel = selected.has(b.id)
                return (
                  <tr key={b.id} className={cx('group', isSel && '[&>td]:bg-brand-50')}>
                    <td className="border-b border-line py-3 pl-3 group-hover:bg-sunken">
                      <input type="checkbox" aria-label={`Select ${b.id}`} checked={isSel} onChange={() => toggle(b.id)} className="size-4 accent-[#063B19]" />
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <Link to={`/bins/${b.id}`} className="font-semibold tabular-nums hover:text-brand hover:underline">{b.id}</Link>
                      <div className="text-[12px] text-ink-2">
                        {b.wasteType} · {b.size}
                      </div>
                    </td>
                    <td className="max-w-[240px] border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <div className="truncate font-medium">{b.property}</div>
                      {outside && (
                        <div className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-warn">
                          <MapPinOff className="size-3.5" />
                          Outside any route
                        </div>
                      )}
                    </td>
                    <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">{zoneName(b.zoneId)}</td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <StatusChip tone={qrMeta[b.qr].tone}>{qrMeta[b.qr].label}</StatusChip>
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      {col ? (
                        <div className="flex items-center gap-2">
                          <Avatar initials={col.initials} index={collectors.indexOf(col)} size={28} />
                          <span className="font-medium">{col.name}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAssigning([b])}
                          className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-accent/60 px-3 py-1 text-[12px] font-bold text-accent-dark hover:bg-accent-50"
                        >
                          <UserPlus className="size-3.5" />
                          Assign
                        </button>
                      )}
                    </td>
                    <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">{b.lastCollected ?? 'Never'}</td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      {b.status === 'new' ? (
                        <StatusChip tone="info">New</StatusChip>
                      ) : (
                        <StatusChip tone={b.status === 'collected' ? 'good' : b.status === 'missed' ? 'bad' : b.status === 'unverified' ? 'warn' : 'idle'}>
                          {statusMeta[b.status].label}
                        </StatusChip>
                      )}
                    </td>
                    <td className="border-b border-line pr-2 group-hover:bg-sunken">
                      <button
                        type="button"
                        aria-label={`Reassign ${b.id}`}
                        title="Assign to collector"
                        onClick={() => setAssigning([b])}
                        className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface hover:text-ink"
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-16 text-center">
                    <p className="text-[15px] font-semibold">No bins match these filters</p>
                    <button type="button" onClick={clearFilters} className="mt-2 text-[13px] font-semibold text-brand hover:underline">
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between px-1 pt-4 text-[13px] text-ink-2">
            <span>
              Showing {current * PAGE_SIZE + 1}–{Math.min(filtered.length, (current + 1) * PAGE_SIZE)} of {filtered.length}
            </span>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)} className="grid size-9 place-items-center rounded-full border border-line disabled:opacity-40 enabled:hover:bg-sunken">
                <ChevronLeft className="size-4" />
              </button>
              <span className="px-3 font-semibold text-ink tabular-nums">
                {current + 1} / {pages}
              </span>
              <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-9 place-items-center rounded-full border border-line disabled:opacity-40 enabled:hover:bg-sunken">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </Card>

      {/* Bulk action bar */}
      {selected.size > 0 && !assigning && (
        <div className="fixed bottom-6 left-1/2 z-[1000] -translate-x-1/2 animate-[swas-pop_.2s_ease-out]">
          <div className="flex items-center gap-2 rounded-full bg-ink py-2 pr-2 pl-5 text-white shadow-2xl">
            <span className="text-[14px] font-semibold tabular-nums">{selected.size} selected</span>
            <span className="mx-1 h-5 w-px bg-white/20" />
            <button
              type="button"
              onClick={() => setAssigning(bins.filter((b) => selected.has(b.id)))}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-[14px] font-bold hover:bg-accent-dark"
            >
              <UserPlus className="size-4" />
              Assign to collector
            </button>
            <button type="button" onClick={() => setSelected(new Set())} className="inline-flex h-10 items-center rounded-full px-4 text-[14px] font-medium text-white/80 hover:bg-white/10 hover:text-white">
              Clear
            </button>
          </div>
        </div>
      )}

      <AssignDialog
        open={!!assigning}
        bins={assigning ?? []}
        onClose={() => setAssigning(null)}
        onConfirm={(collectorId) => {
          const list = assigning ?? []
          assignBins(
            list.map((b) => b.id),
            collectorId,
          )
          const who = collectors.find((c) => c.id === collectorId)?.name
          setToast(list.length === 1 ? `${list[0].id} assigned to ${who}` : `${list.length} bins assigned to ${who}`)
          setAssigning(null)
          setSelected(new Set())
        }}
      />

      <CreateBinDrawer
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(b) => {
          setCreating(false)
          setQuick('all')
          setPage(0)
          const who = collectorById(b.collectorId)?.name
          const qr = b.qrCode ? ` · ${b.qrCode} ready to print in QR codes` : ''
          setToast((who ? `${b.id} created and assigned to ${who}` : `${b.id} created, not yet assigned`) + qr)
        }}
      />

      <OutOfServiceList title="Retired bins" items={retired.map((b) => ({ id: b.id, to: `/bins/${b.id}`, label: `${b.id} · ${b.property}`, sub: `Retired ${b.retired!.date} · ${b.retired!.reason}` }))} />
      <Toast message={toast} onDone={clearToast} />
    </div>
  )
}
