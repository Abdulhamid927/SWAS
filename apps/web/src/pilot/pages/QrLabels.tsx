/* QR labels for the pilot: the labels still to print and deliver (made when households are added), every label
   (create a batch, print on A4 sheets, see which are on a bin), and one label's page: where it is (or was), its
   bin's scans, reprint, mark delivered, put it on a bin, retire it */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useParams, useSearchParams } from 'react-router'
import { Archive, ArrowLeft, Link2, LocateFixed, PackageCheck, Plus, Printer, TriangleAlert } from 'lucide-react'
import { Card, CardHeader, PillToggle, StatusChip, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { QrSvg } from '../../components/Qr'
import { useRole } from '../../auth/auth'
import { api, useApi, ApiError, type QrDetail, type QrRow, type QueueHousehold } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, Loading, RowLink, fmtDate, fmtDateTime, RESULT_LABEL, RESULT_TONE } from '../ui'
import { PilotMap, STATUS_COLOR } from '../PilotMap'
import { DeliverDialog, LabelDialog, PutOnBinDialog, RetireLabelDialog } from './BinTools'
import { LabelQueue } from './LabelQueue'

export function PilotQr() {
  return (
    <PilotGate>
      <QrPage />
    </PilotGate>
  )
}

type View = 'queue' | 'all'

/* Two views: what still has to be printed and delivered (opens first while anything is waiting), and every label */
function QrPage() {
  const queue = useApi<{ households: QueueHousehold[] }>('/qr/queue')
  const [params, setParams] = useSearchParams()
  const asked = params.get('view')
  const waiting = queue.data?.households.length ?? 0
  const view: View = asked === 'queue' || asked === 'all' ? asked : queue.data && !waiting ? 'all' : 'queue'
  const tabs = (
    <PillToggle
      options={[
        { value: 'queue' as View, label: `To print and deliver${waiting ? ` (${waiting})` : ''}` },
        { value: 'all' as View, label: 'All labels' },
      ]}
      value={view}
      onChange={(v) => setParams((p) => (p.set('view', v), p), { replace: true })}
    />
  )
  if (view === 'all') return <Inner tabs={tabs} />
  return (
    <div>
      <PageHeader title="QR labels" subtitle="Labels made when households were added, grouped by household. Print them, laminate them, then mark them delivered once they’re on the bin or the gate." />
      <div className="mb-4">{tabs}</div>
      <LabelQueue queue={queue} />
    </div>
  )
}

type Filter = 'all' | 'unprinted' | 'unused' | 'linked'

function Inner({ tabs }: { tabs: React.ReactNode }) {
  const { data, error, loading, reload } = useApi<{ codes: QrRow[] }>('/qr')
  const [filter, setFilter] = useState<Filter>('unprinted')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [creating, setCreating] = useState(false)
  const [printing, setPrinting] = useState<PrintLabel[] | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const all = data?.codes ?? []
  const rows = useMemo(() => all.filter((q) => (filter === 'all' ? true : filter === 'unprinted' ? q.printed_count === 0 && q.state !== 'retired' : q.state === filter)), [all, filter])
  const counts = { unused: all.filter((q) => q.state === 'unused').length, linked: all.filter((q) => q.state === 'linked').length, unprinted: all.filter((q) => q.printed_count === 0 && q.state !== 'retired').length }
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.code))
  // Open on "All" when every label has already been printed
  const first = useRef(true)
  useEffect(() => {
    if (!data || !first.current) return
    first.current = false
    if (!data.codes.some((q) => q.printed_count === 0 && q.state !== 'retired')) setFilter('all')
  }, [data])

  return (
    <div>
      <PageHeader title="QR labels" subtitle={`${counts.unused} unused · ${counts.linked} on a bin · ${counts.unprinted} not printed yet. A label goes on a bin when a collector registers the household, or when you put it on a bin here. Open a label to see its story.`}>
        <Button variant="ghost" disabled={!sel.size} onClick={() => setPrinting(toPrint(all.filter((q) => sel.has(q.code))))}>
          <Printer className="size-4" /> Print {sel.size || ''} label{sel.size === 1 ? '' : 's'}
        </Button>
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Create labels
        </Button>
      </PageHeader>
      <div className="mb-4">{tabs}</div>
      <ErrorLine error={error} onRetry={reload} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <PillToggle
            options={[
              { value: 'unprinted', label: 'Not printed' },
              { value: 'unused', label: 'Unused' },
              { value: 'linked', label: 'On a bin' },
              { value: 'all', label: 'All' },
            ]}
            value={filter}
            onChange={(v) => {
              setFilter(v)
              setSel(new Set())
            }}
          />
          <span className="ml-auto text-[13px] text-ink-2">A4 sheets, 12 labels a page</span>
        </div>
        {loading && !data ? (
          <Loading />
        ) : rows.length ? (
          <Table
            head={[
              <input key="all" type="checkbox" aria-label="Select all" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r.code)))} className="size-4 accent-[#063B19]" />,
              'Code',
              'State',
              'Bin',
              'Household',
              'Printed',
              'Created',
            ]}
          >
            {rows.map((q) => (
              <tr key={q.code} className={cx(sel.has(q.code) && 'bg-brand-50/60')}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${q.code}`}
                    checked={sel.has(q.code)}
                    onChange={() =>
                      setSel((s) => {
                        const n = new Set(s)
                        n.has(q.code) ? n.delete(q.code) : n.add(q.code)
                        return n
                      })
                    }
                    className="size-4 accent-[#063B19]"
                  />
                </td>
                <td className="font-mono font-semibold">
                  <RowLink to={`/qr-codes/${q.code}`}>{q.code}</RowLink>
                </td>
                <td>
                  <LabelState l={q} />
                </td>
                <td>{q.bin_code ?? '-'}</td>
                <td>{q.property_id ? <Link to={`/households/${q.property_id}`} className="hover:text-brand hover:underline">{q.address}</Link> : '-'}</td>
                <td className="tabular-nums">{q.printed_count ? `${q.printed_count}×` : <span className="text-warn">Not yet</span>}</td>
                <td className="whitespace-nowrap">{fmtDate(q.created_at)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title={all.length ? 'Nothing in this list' : 'No labels yet'}>{all.length ? 'Try another filter.' : 'Create about 120 labels for the 100 pilot households, so there are spares.'}</Empty>
        )}
      </Card>

      {creating && (
        <CreateDialog
          onClose={() => setCreating(false)}
          onDone={(codes) => {
            setCreating(false)
            setFilter('unprinted')
            setSel(new Set(codes))
            setToast(`${codes.length} labels created and selected for printing`)
            void reload()
          }}
        />
      )}
      <PrintLabels
        labels={printing}
        onDone={async (codes) => {
          setPrinting(null)
          await api('/qr/printed', { body: { codes } }).catch(() => {})
          setSel(new Set())
          setToast(`${codes.length} labels sent to the printer`)
          void reload()
        }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

function CreateDialog({ onClose, onDone }: { onClose: () => void; onDone: (codes: string[]) => void }) {
  const [count, setCount] = useState('36')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const n = Number(count)
  const ok = Number.isInteger(n) && n >= 1 && n <= 1000
  const go = async () => {
    setBusy(true)
    try {
      const r = await api<{ codes: string[] }>('/qr/generate', { body: { count: n } })
      onDone(r.codes)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Create QR labels"
      subtitle="New codes continue from the last one. They aren’t tied to a bin until a collector scans one at registration."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ok || busy} onClick={go}>
            {busy ? 'Creating…' : `Create ${ok ? n : ''} labels`}
          </Button>
        </>
      }
    >
      <Field label="How many" hint="12 fit on one A4 page" error={!ok && 'Between 1 and 1,000'}>
        <input className={inputCls} value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoFocus />
      </Field>
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/** One label on the print sheet. With an address it's a household's own label: the address and bin go on it as text
    (never inside the QR), so whoever puts it up gets it on the right bin. Without, it's a blank batch label. */
export type PrintLabel = { code: string; address?: string | null; district?: string | null; wasteType?: string | null; size?: string | null }

/** Labels from the list, on the sheet: a household's labels side by side, in bin order */
const toPrint = (rows: QrRow[]): PrintLabel[] =>
  rows
    .map((q) => ({ code: q.code, address: q.state === 'linked' ? q.address : null, district: q.district, wasteType: q.waste_type, size: q.size, bin: q.bin_code ?? '' }))
    .sort((a, b) => (a.address ?? '￿').localeCompare(b.address ?? '￿') || a.bin.localeCompare(b.bin) || a.code.localeCompare(b.code))

/* Print sheet for pilot labels: one label per A5 page, the QR as big as the page allows (laminate each page) */
export function PrintLabels({ labels, onDone }: { labels: PrintLabel[] | null; onDone: (codes: string[]) => void }) {
  useEffect(() => {
    if (!labels?.length) return
    const t = setTimeout(() => {
      window.print()
      onDone(labels.map((l) => l.code))
    }, 150)
    return () => clearTimeout(t)
  }, [labels]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!labels?.length) return null
  return createPortal(
    <div className="swas-print a5-sheet" aria-hidden>
      {labels.map((l) => (
        <PrintedLabel key={l.code} l={l} />
      ))}
    </div>,
    document.body,
  )
}

/** One label, the same on screen (preview) and on paper */
export function PrintedLabel({ l }: { l: PrintLabel }) {
  const own = !!l.address
  return (
    <div className="swas-label a5">
      <div className="swas-label-head">
        <svg viewBox="0 0 32 32" width="16" height="16" aria-hidden>
          <rect width="32" height="32" rx="10" fill="#063B19" />
          <path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill="#fff" />
          <circle cx="21.5" cy="21.5" r="3" fill="#D34E15" />
        </svg>
        <span>SWAS · AEPB pilot</span>
      </div>
      {own && <div className="swas-label-addr">{l.address}</div>}
      {own && l.district && <div className="swas-label-meta">{l.district}</div>}
      <QrSvg code={l.code} size={own ? '118mm' : '128mm'} className="swas-label-qr" />
      {own && (l.wasteType || l.size) && <div className="swas-label-bin">{[l.wasteType, l.size].filter(Boolean).join(' ')}</div>}
      <div className="swas-label-code">{l.code}</div>
      {!own && <div className="swas-label-meta">Urbanice waste collection pilot</div>}
      <div className="swas-label-foot">Scan with the SWAS Collector app</div>
    </div>
  )
}

/** Where a label is in its life: made → printed → delivered (handed over or put up) → working (scanned at the bin) */
export type LabelStage = 'unused' | 'print' | 'deliver' | 'delivered' | 'waiting_scan' | 'working' | 'retired'
export function labelStage(l: { state: string; printed_count: number; delivered_at: string | null }, firstScanDone?: boolean): LabelStage {
  if (l.state === 'retired') return 'retired'
  if (l.state === 'unused') return 'unused'
  if (!l.delivered_at) return l.printed_count ? 'deliver' : 'print'
  return firstScanDone === undefined ? 'delivered' : firstScanDone ? 'working' : 'waiting_scan'
}
const STAGE: Record<LabelStage, { tone: 'good' | 'warn' | 'info' | 'idle'; text: string }> = {
  unused: { tone: 'info', text: 'Unused' },
  print: { tone: 'warn', text: 'Waiting to print' },
  deliver: { tone: 'info', text: 'Printed, not delivered' },
  delivered: { tone: 'good', text: 'On a bin' },
  waiting_scan: { tone: 'warn', text: 'Delivered, waiting for first scan' },
  working: { tone: 'good', text: 'Working' },
  retired: { tone: 'idle', text: 'Retired' },
}
export function LabelState({ l, firstScanDone }: { l: { state: string; printed_count: number; delivered_at: string | null }; firstScanDone?: boolean }) {
  const s = STAGE[labelStage(l, firstScanDone)]
  return <StatusChip tone={s.tone}>{s.text}</StatusChip>
}
/** "28 Nov · on the gate or wall" */
export const deliveredText = (l: { delivered_at: string | null; placed_on: 'bin' | 'property' | null }) => (l.delivered_at ? `${fmtDate(l.delivered_at)} · ${l.placed_on === 'property' ? 'on the gate or wall' : 'on the bin'}` : 'Not yet')

/* ---------------------------------------------------------------- */

export function QrLabelPage() {
  return (
    <PilotGate>
      <LabelDetail />
    </PilotGate>
  )
}

function LabelDetail() {
  const { code = '' } = useParams()
  const { data, error, loading, reload } = useApi<QrDetail>(`/qr/${encodeURIComponent(code)}`)
  const canEdit = useRole() !== 'viewer'
  const [toast, setToast] = useState<string | null>(null)
  const [action, setAction] = useState<'retire' | 'put' | 'replace' | 'deliver' | null>(null)
  const [printing, setPrinting] = useState<PrintLabel[] | null>(null)
  const done = (m: string) => {
    setAction(null)
    setToast(m)
    void reload()
  }

  if (loading && !data) return <Loading />
  if (!data) return <ErrorLine error={error ?? new ApiError(404, 'No label with that code.')} />
  const { label: l, bin, onBinNow, scans, reports = [] } = data
  const wrong = reports.filter((r) => r.status === 'open')
  const unverified = scans.filter((s) => s.result === 'unverified').length
  const collected = scans.filter((s) => s.result !== 'not_collected').length
  const tone = (r: keyof typeof STATUS_COLOR | 'unverified' | 'not_collected') => (r === 'collected' ? STATUS_COLOR.collected : r === 'unverified' ? '#b7791f' : STATUS_COLOR.missed)
  // A pickup logged before the label arrived isn't a scan of this label
  const firstScanDone = scans.some((s) => s.result !== 'not_collected' && s.reason !== 'Label not up yet')
  const mine: PrintLabel = onBinNow && bin ? { code: l.code, address: bin.address, wasteType: bin.waste_type, size: bin.size } : { code: l.code }

  return (
    <div>
      <Link to="/qr-codes" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> QR labels
      </Link>
      <PageHeader
        title={l.code}
        subtitle={
          l.state === 'retired'
            ? `Retired ${fmtDate(l.retired_at)}${l.retired_reason ? ` · ${l.retired_reason}` : ''}`
            : onBinNow && bin
              ? `On ${bin.code} at ${bin.address} since ${fmtDate(l.linked_at)}`
              : 'Not on a bin yet'
        }
      >
        <Button variant="ghost" onClick={() => setPrinting([mine])}>
          <Printer className="size-4" /> {l.printed_count ? 'Reprint' : 'Print'}
        </Button>
        {canEdit && onBinNow && bin && l.printed_count > 0 && (
          <Button variant={l.delivered_at ? 'ghost' : 'primary'} onClick={() => setAction('deliver')}>
            <PackageCheck className="size-4" /> {l.delivered_at ? 'Change where it went' : 'Mark delivered'}
          </Button>
        )}
        {canEdit && l.state === 'unused' && (
          <Button onClick={() => setAction('put')}>
            <Link2 className="size-4" /> Put on a bin
          </Button>
        )}
        {canEdit && onBinNow && bin && !bin.retired_at && (
          <Button variant="ghost" onClick={() => setAction('replace')}>
            Replace with a new label
          </Button>
        )}
        {canEdit && l.state !== 'retired' && (
          <Button variant="ghost" onClick={() => setAction('retire')}>
            <Archive className="size-4" /> Retire
          </Button>
        )}
      </PageHeader>

      <div className="mb-4 grid auto-rows-fr grid-cols-2 gap-4 lg:grid-cols-4">
        <Fact label="State" value={<LabelState l={l} firstScanDone={firstScanDone} />} />
        <Fact label="Bin location" value={!bin ? 'No bin' : bin.gps_locked_at ? 'Set by a scan' : 'At the household pin'} sub={bin?.gps_locked_at ? fmtDateTime(bin.gps_locked_at) : bin ? 'Set at the first good scan' : undefined} />
        <Fact label="Pickups with this label" value={String(collected)} sub={scans.length ? `${unverified} GPS unverified` : 'None yet'} />
        <Fact label="Delivered" value={deliveredText(l)} sub={`Made ${fmtDate(l.created_at)} · ${l.printed_count ? `printed ${l.printed_count}×` : 'not printed'}${l.delivered_by_name ? ` · marked by ${l.delivered_by_name}` : ''}`} />
      </div>

      {wrong.length > 0 && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-warn-50 px-4 py-3 text-[14px]">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warn" />
          <div>
            <p className="font-semibold">
              {wrong.length === 1 ? 'A collector says this label is on the wrong bin' : `${wrong.length} collectors say this label is on the wrong bin`}
            </p>
            <p className="mt-0.5 text-ink-2">
              {wrong[0].collector_name ? `${wrong[0].collector_name}, ` : ''}
              {fmtDateTime(wrong[0].reported_at)}. Swap the labels, then close the report.{' '}
              <Link to={`/reports/${wrong[0].id}`} className="font-semibold text-brand hover:underline">
                Open the report
              </Link>
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-4">
          {bin && (
            <Card className="p-5">
              <CardHeader title="Where it was scanned" subtitle={bin.gps_locked_at ? 'Green dot: the bin’s exact spot, set by its first good scan. Small dots: each scan.' : 'The bin sits at the household’s pin until its first good scan.'} />
              <div className="mt-4">
                <PilotMap
                  height={300}
                  points={[
                    { id: 'bin', lat: bin.lat, lng: bin.lng, color: '#063B19', label: `${bin.code} (bin)` },
                    ...scans.filter((s) => s.lat != null && s.lng != null).map((s) => ({ id: s.id, lat: s.lat!, lng: s.lng!, color: tone(s.result), label: `${fmtDateTime(s.scanned_at)} · ${RESULT_LABEL[s.result]}${s.distance_m != null ? ` · ${Math.round(s.distance_m)} m` : ''}` })),
                  ]}
                />
              </div>
            </Card>
          )}
          <Card className="pb-2">
            <div className="p-5 pb-2">
              <CardHeader title="Scans" subtitle={bin ? `Pickups of ${bin.code} while ${l.code} was on it, newest first` : 'Scans appear once the label is on a bin'} />
            </div>
            {scans.length ? (
              <Table head={['When', 'Result', 'Distance from bin', 'GPS', 'Collector']}>
                {scans.map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">{fmtDateTime(s.scanned_at)}</td>
                    <td>
                      <StatusChip tone={RESULT_TONE[s.result]}>{RESULT_LABEL[s.result]}</StatusChip>
                      {s.reason && <div className="mt-1 text-[12px] text-ink-2">{s.reason}</div>}
                    </td>
                    <td className="tabular-nums">{s.distance_m == null ? '-' : `${Math.round(s.distance_m)} m`}</td>
                    <td className="tabular-nums">{s.accuracy == null ? '-' : `±${Math.round(s.accuracy)} m`}</td>
                    <td>{s.collector_name}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty title="No scans yet" />
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col items-center p-5">
            <CardHeader title="Label" subtitle="63 × 68 mm, 12 to an A4 sheet. Reprints use this exact layout." />
            <div className="swas-label-preview mt-4 w-full">
              <PrintedLabel l={mine} />
            </div>
          </Card>
          <Card className="p-5">
            <CardHeader title={onBinNow ? 'Bin' : bin ? 'Was on' : 'Bin'} />
            {bin ? (
              <div className="mt-3 flex flex-col gap-2 text-[14px]">
                <p className="font-semibold">
                  {bin.code} · {bin.waste_type} · {bin.size}
                </p>
                <Link to={`/households/${bin.property_id}`} className="text-brand hover:underline">
                  {bin.address}
                </Link>
                <p className="text-[13px] text-ink-2">{bin.collector_name ? `On ${bin.collector_name}’s round` : 'On nobody’s round'}</p>
                {!onBinNow && bin.qr_code && <p className="text-[13px] text-ink-2">It now carries <Link to={`/qr-codes/${bin.qr_code}`} className="font-semibold text-brand hover:underline">{bin.qr_code}</Link>.</p>}
                {!onBinNow && !bin.qr_code && !bin.retired_at && <p className="text-[13px] font-medium text-warn">The bin has no label now. Put a new one on it from its household.</p>}
                {bin.retired_at && <p className="text-[13px] text-ink-2">The bin was retired {fmtDate(bin.retired_at)}.</p>}
                {onBinNow && !bin.gps_locked_at && (
                  <p className="mt-1 flex items-start gap-1.5 text-[12px] text-ink-2">
                    <LocateFixed className="mt-0.5 size-3.5 shrink-0" /> The collector’s first good scan at the bin sets its exact spot.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-[13px] text-ink-2">Not on a bin. A collector puts it on a bin when registering a household, or you can put it on a bin here.</p>
            )}
          </Card>
        </div>
      </div>

      {action === 'retire' && <RetireLabelDialog code={l.code} binCode={onBinNow ? (bin?.code ?? null) : null} onClose={() => setAction(null)} onDone={done} />}
      {action === 'put' && <PutOnBinDialog code={l.code} onClose={() => setAction(null)} onDone={done} />}
      {action === 'replace' && bin && <LabelDialog bin={{ id: bin.id, code: bin.code, qr_code: l.code }} onClose={() => setAction(null)} onDone={done} />}
      {action === 'deliver' && bin && (
        <DeliverDialog household={{ id: bin.property_id, address: bin.address }} labels={[{ code: l.code, bin_code: bin.code, waste_type: bin.waste_type, size: bin.size, placed_on: l.placed_on }]} onClose={() => setAction(null)} onDone={done} />
      )}
      <PrintLabels
        labels={printing}
        onDone={async (codes) => {
          setPrinting(null)
          await api('/qr/printed', { body: { codes } }).catch(() => {})
          setToast(`${codes[0]} sent to the printer`)
          void reload()
        }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

function Fact({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <Card className="flex flex-col p-4">
      <p className="text-[12px] font-medium text-ink-2">{label}</p>
      <div className="mt-2 text-[20px] leading-tight font-semibold">{value}</div>
      {sub && <p className="mt-auto pt-1.5 text-[12px] text-ink-2">{sub}</p>}
    </Card>
  )
}
