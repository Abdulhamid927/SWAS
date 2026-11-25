import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Plus, Search, X, Printer, QrCode, Link2, MapPinCheck, PrinterCheck, ChevronLeft, ChevronRight, ScanLine, Check, Sparkles, Hash } from 'lucide-react'
import { Card, StatusChip, cx } from '../components/ui'
import { Modal, Button, Toast } from '../components/overlay'
import { Field, inputCls } from '../components/form'
import { QrSvg, PrintSheet, LabelPreview } from '../components/Qr'
import { useBins, useQrCodes, binForQr, generateQrCodes, linkQr, markPrinted, qrState, zoneName, type QrState } from '../data/binStore'

const PAGE_SIZE = 15
const selectCls =
  'h-10 min-w-0 rounded-full border border-transparent bg-sunken pr-9 max-sm:flex-1 max-sm:basis-[40%] pl-4 text-[13px] font-medium text-ink outline-none transition-colors hover:bg-[#eceee9] focus:border-brand/30 focus:bg-surface appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23545c57%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_12px_center] bg-no-repeat'

export const stateMeta: Record<QrState, { label: string; tone: 'good' | 'info' | 'idle' }> = {
  active: { label: 'Active · GPS locked', tone: 'good' },
  linked: { label: 'Assigned · awaiting first scan', tone: 'info' },
  unassigned: { label: 'Not assigned', tone: 'idle' },
  retired: { label: 'Retired', tone: 'idle' },
}
type Quick = 'all' | 'unprinted' | QrState

function SummaryCard({ icon: Icon, label, value, hint, active, onClick }: { icon: typeof QrCode; label: string; value: number; hint: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={cx('flex items-center gap-4 rounded-card bg-surface p-4 text-left shadow-card transition-all', active ? 'shadow-pop ring-[1.5px] ring-brand/80' : 'hover:-translate-y-0.5 hover:shadow-pop')}>
      <span className={cx('hidden size-12 shrink-0 place-items-center rounded-2xl sm:grid', active ? 'bg-brand text-white' : 'bg-brand-50 text-brand')}>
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

/* ---------------- Generate ---------------- */
function GenerateDialog({ open, onClose, missing, onDone }: { open: boolean; onClose: () => void; missing: { id: string }[]; onDone: (codes: string[], print: boolean, msg: string) => void }) {
  const [mode, setMode] = useState<'missing' | 'count'>(missing.length ? 'missing' : 'count')
  const [count, setCount] = useState('12')
  const [print, setPrint] = useState(true)
  const n = Number(count)
  const countOk = Number.isInteger(n) && n >= 1 && n <= 200
  const go = () => {
    if (mode === 'missing') {
      if (!missing.length) return
      const codes = generateQrCodes(missing.length)
      codes.forEach((c, i) => linkQr(c, missing[i].id))
      onDone(codes, print, `${codes.length} codes created and put on bins without one`)
    } else {
      if (!countOk) return
      const codes = generateQrCodes(n)
      onDone(codes, print, `${codes.length} spare codes created`)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate QR codes"
      subtitle="Each code is unique and never reused. Its GPS is locked the first time a collector scans it at the bin."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={go}>
            <Sparkles className="size-4" />
            Generate
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {[
          { v: 'missing' as const, title: `One for every bin without a code (${missing.length})`, text: 'Codes are put on those bins right away, ready to print and stick.', disabled: !missing.length },
          { v: 'count' as const, title: 'Spare codes for a batch', text: 'Not assigned yet. Assign them to properties later, or when a bin is created.', disabled: false },
        ].map((o) => (
          <button
            key={o.v}
            type="button"
            disabled={o.disabled}
            onClick={() => setMode(o.v)}
            aria-pressed={mode === o.v}
            className={cx('flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors disabled:opacity-40', mode === o.v ? 'border-brand bg-brand-50' : 'border-line enabled:hover:bg-sunken')}
          >
            <span className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2', mode === o.v ? 'border-brand bg-brand text-white' : 'border-line')}>{mode === o.v && <Check className="size-3" strokeWidth={3} />}</span>
            <span>
              <span className="block text-[14px] font-semibold">{o.title}</span>
              <span className="block text-[12px] text-ink-2">{o.text}</span>
            </span>
          </button>
        ))}
        {mode === 'count' && (
          <Field label="How many" hint="1 to 200 · 12 fit on one A4 sheet" error={!countOk && 'Enter a number from 1 to 200'}>
            <input className={inputCls} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        <label className="mt-1 flex items-center gap-2.5 text-[13px] font-medium">
          <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} className="size-4 accent-[#063B19]" />
          Print the labels straight away
        </label>
      </div>
    </Modal>
  )
}

/* ---------------- Assign a spare code to a property's bin ---------------- */
export function AssignDialog({ code, onClose, onDone }: { code: string | null; onClose: () => void; onDone: (msg: string) => void }) {
  const bins = useBins()
  const [query, setQuery] = useState('')
  const [binId, setBinId] = useState<string | null>(null)
  // Bins whose code isn't active yet: no code first, then unscanned ones
  const options = useMemo(() => {
    const q = query.trim().toLowerCase()
    return bins
      .filter((b) => b.qr !== 'active')
      .filter((b) => !q || b.id.toLowerCase().includes(q) || b.property.toLowerCase().includes(q))
      .sort((a, b) => (a.qr === 'none' ? 0 : 1) - (b.qr === 'none' ? 0 : 1))
      .slice(0, 8)
  }, [bins, query])
  const close = () => (setQuery(''), setBinId(null), onClose())
  const save = () => {
    if (!code || !binId) return
    const b = bins.find((x) => x.id === binId)!
    linkQr(code, binId)
    setQuery('')
    setBinId(null)
    onDone(`${code} put on ${b.id} · ${b.property}`)
  }
  return (
    <Modal
      open={!!code}
      onClose={close}
      title={`Assign ${code} to a property`}
      subtitle="Only bins whose code hasn’t been scanned yet. An active code is locked to its bin."
      footer={
        <>
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button onClick={save} disabled={!binId} className="disabled:opacity-40">
            <Link2 className="size-4" />
            Put on bin
          </Button>
        </>
      }
    >
      <label className="flex h-11 items-center gap-2 rounded-2xl border border-line px-4 focus-within:border-brand">
        <Search className="size-4 text-ink-3" />
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search bin ID or property…" className="w-full bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
      </label>
      <ul className="mt-3 flex flex-col gap-1.5">
        {options.map((b) => (
          <li key={b.id}>
            <button type="button" onClick={() => setBinId(b.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left', binId === b.id ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold">{b.property}</span>
                <span className="block text-[12px] text-ink-2">{b.id} · {zoneName(b.zoneId)}</span>
              </span>
              <span className="shrink-0 text-[12px] text-ink-2">{b.qrCode ? `Replaces ${b.qrCode}` : 'No code yet'}</span>
            </button>
          </li>
        ))}
        {options.length === 0 && <li className="py-6 text-center text-[13px] text-ink-2">No bin matches. Every other bin already has an active code.</li>}
      </ul>
    </Modal>
  )
}

/* ---------------- Page ---------------- */
export function QrCodes() {
  const codes = useQrCodes()
  const bins = useBins() // re-render when bins change (links, activation)
  const [params] = useSearchParams()
  const [quick, setQuick] = useState<Quick>('all')
  const [query, setQuery] = useState(() => params.get('code') ?? '')
  const [batch, setBatch] = useState('all')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [printing, setPrinting] = useState<string[] | null>(null)
  const [generating, setGenerating] = useState(false)
  const [assigning, setAssigning] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const rows = useMemo(() => [...codes].reverse().map((q) => ({ ...q, state: qrState(q.code), bin: binForQr(q.code) })), [codes, bins]) // eslint-disable-line react-hooks/exhaustive-deps
  const missing = bins.filter((b) => b.qr === 'none')
  const batches = [...new Set(rows.map((r) => r.batch))]
  const counts = {
    unprinted: rows.filter((r) => r.printed === 0).length,
    unassigned: rows.filter((r) => r.state === 'unassigned').length,
    linked: rows.filter((r) => r.state === 'linked').length,
    active: rows.filter((r) => r.state === 'active').length,
  }

  const filtered = rows.filter((r) => {
    if (quick === 'unprinted' && r.printed > 0) return false
    if (quick !== 'all' && quick !== 'unprinted' && r.state !== quick) return false
    if (batch !== 'all' && r.batch !== batch) return false
    const q = query.trim().toLowerCase()
    if (q && ![r.code, r.bin?.id ?? '', r.bin?.property ?? ''].some((s) => s.toLowerCase().includes(q))) return false
    return true
  })
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const shown = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const allShownSelected = shown.length > 0 && shown.every((r) => selected.has(r.code))
  const anyFilter = quick !== 'all' || query || batch !== 'all'

  const toggle = (code: string) => setSelected((s) => (s.has(code) ? (s.delete(code), new Set(s)) : new Set(s.add(code))))
  const toggleShown = () => setSelected((s) => {
    const n = new Set(s)
    shown.forEach((r) => (allShownSelected ? n.delete(r.code) : n.add(r.code)))
    return n
  })
  const setQ = (q: Quick) => (setQuick(quick === q ? 'all' : q), setPage(0))

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">Bins</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            QR codes <span className="text-ink-3">{codes.length}</span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" disabled={!selected.size} className="disabled:opacity-40" onClick={() => setPrinting([...selected].filter((c) => qrState(c) !== 'retired'))}>
            <Printer className="size-4" />
            Print {selected.size ? `${selected.size} selected` : 'selected'}
          </Button>
          <Button variant="accent" onClick={() => setGenerating(true)}>
            <Plus className="size-[18px]" strokeWidth={2.25} />
            Generate codes
          </Button>
        </div>
      </div>

      {/* How a code goes from paper to a GPS-locked bin */}
      <Card className="p-5">
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { icon: Sparkles, t: 'Generate', d: 'One unique code per bin, made when the bin is created or in a batch.' },
            { icon: Printer, t: 'Print and stick', d: 'Same label layout every time, so a reprint matches the original.' },
            { icon: MapPinCheck, t: 'Collector’s first scan locks GPS', d: 'In the field, the collector app reads the phone’s location and fixes the bin there. The result uploads here.' },
            { icon: ScanLine, t: 'Every scan is checked', d: 'Later collector scans more than 50 m from that spot are marked GPS unverified.' },
          ].map(({ icon: Icon, t, d }, i) => (
            <li key={t} className="flex gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-sunken text-brand">
                <Icon className="size-[18px]" strokeWidth={1.75} />
              </span>
              <span>
                <span className="block text-[14px] font-semibold">
                  <span className="text-ink-3">{i + 1}.</span> {t}
                </span>
                <span className="block text-[12px] leading-snug text-ink-2">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <SummaryCard icon={PrinterCheck} label="Not printed" value={counts.unprinted} hint="Generated but never printed" active={quick === 'unprinted'} onClick={() => setQ('unprinted')} />
        <SummaryCard icon={Hash} label="Spare" value={counts.unassigned} hint="Not assigned to a property yet" active={quick === 'unassigned'} onClick={() => setQ('unassigned')} />
        <SummaryCard icon={Link2} label="Waiting" value={counts.linked} hint="Assigned, waiting for the collector’s first scan" active={quick === 'linked'} onClick={() => setQ('linked')} />
        <SummaryCard icon={MapPinCheck} label="Active" value={counts.active} hint="GPS locked to the bin" active={quick === 'active'} onClick={() => setQ('active')} />
      </div>

      <Card className="p-3 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 px-1 pb-4">
          <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-full max-sm:basis-full border border-transparent bg-sunken px-4 transition-colors focus-within:border-brand/30 focus-within:bg-surface sm:max-w-[340px]">
            <Search className="size-4 text-ink-3" />
            <input type="search" value={query} onChange={(e) => (setQuery(e.target.value), setPage(0))} placeholder="Search code, bin ID, property…" className="w-full bg-transparent text-[13px] outline-none placeholder:text-ink-3" />
          </label>
          <select aria-label="Batch" className={selectCls} value={batch} onChange={(e) => (setBatch(e.target.value), setPage(0))}>
            <option value="all">All batches</option>
            {batches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          {anyFilter && (
            <button type="button" onClick={() => (setQuick('all'), setQuery(''), setBatch('all'), setPage(0))} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
              <X className="size-4" />
              Clear
            </button>
          )}
          {selected.size > 0 && (
            <button type="button" onClick={() => setSelected(new Set())} className="inline-flex h-10 items-center rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-sunken">
              Deselect {selected.size}
            </button>
          )}
          <span className="ml-auto text-[13px] text-ink-2">{filtered.length} {filtered.length === 1 ? 'code' : 'codes'}</span>
        </div>

        <div className="overflow-x-auto swas-scroll swas-scroll--check">
          <table className="w-full min-w-[960px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr className="text-[12px] text-ink-2">
                <th className="w-10 rounded-l-2xl bg-sunken px-3 py-3">
                  <input type="checkbox" aria-label="Select all on this page" checked={allShownSelected} onChange={toggleShown} className="size-4 accent-[#063B19]" />
                </th>
                <th className="bg-sunken px-3 py-3 font-medium">Code</th>
                <th className="bg-sunken px-3 py-3 font-medium">Property · bin</th>
                <th className="bg-sunken px-3 py-3 font-medium">Status</th>
                <th className="bg-sunken px-3 py-3 font-medium">GPS</th>
                <th className="bg-sunken px-3 py-3 font-medium">Printed</th>
                <th className="rounded-r-2xl bg-sunken px-3 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.code} className={cx('group', selected.has(r.code) && '[&>td]:bg-brand-50')}>
                  <td className="border-b border-line px-3 py-2.5 group-hover:bg-sunken">
                    <input type="checkbox" aria-label={`Select ${r.code}`} checked={selected.has(r.code)} onChange={() => toggle(r.code)} className="size-4 accent-[#063B19]" />
                  </td>
                  <td className="border-b border-line px-3 py-2.5 group-hover:bg-sunken">
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => setPreview(r.code)} title="Preview label" aria-label={`Preview label ${r.code}`} className={cx('rounded-lg border border-line bg-white p-0.5 hover:border-brand', r.state === 'retired' && 'opacity-40')}>
                        <QrSvg code={r.code} size={36} />
                      </button>
                      <span>
                        <Link to={`/qr-codes/${r.code}`} className={cx('block font-mono text-[13px] font-semibold hover:underline', r.state === 'retired' && 'text-ink-3 line-through')}>{r.code}</Link>
                        <span className="block text-[12px] text-ink-2">{r.batch}</span>
                      </span>
                    </div>
                  </td>
                  <td className="border-b border-line px-3 py-2.5 group-hover:bg-sunken">
                    {r.state === 'retired' ? (
                      <span className="text-[12px] text-ink-2">
                        {r.retiredReason}
                        {r.replacedBy && <> · replaced by <Link to={`/qr-codes/${r.replacedBy}`} className="font-semibold text-brand hover:underline">{r.replacedBy}</Link></>}
                      </span>
                    ) : r.bin ? (
                      <>
                        <div className="font-medium">{r.bin.property}</div>
                        <div className="text-[12px] text-ink-2">
                          <Link to={`/bins/${r.bin.id}`} className="font-semibold text-brand hover:underline">{r.bin.id}</Link> · {zoneName(r.bin.zoneId)}
                        </div>
                      </>
                    ) : (
                      <button type="button" onClick={() => setAssigning(r.code)} className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-ink-3 px-3 py-1.5 text-[12px] font-semibold text-ink-2 hover:border-brand hover:text-brand">
                        <Link2 className="size-3.5" />
                        Assign to a property
                      </button>
                    )}
                  </td>
                  <td className="border-b border-line px-3 py-2.5 group-hover:bg-sunken">
                    <StatusChip tone={stateMeta[r.state].tone}>{stateMeta[r.state].label}</StatusChip>
                  </td>
                  <td className="border-b border-line px-3 py-2.5 group-hover:bg-sunken">
                    {r.state === 'active' && r.bin ? (
                      <>
                        <div className="font-mono text-[12px]">{r.bin.position[0].toFixed(5)}, {r.bin.position[1].toFixed(5)}</div>
                        <div className="text-[12px] text-ink-2">Locked {r.lockedAt}{r.accuracy !== null && ` · ±${r.accuracy} m`}</div>
                      </>
                    ) : (
                      <span className="text-[12px] text-ink-2">{r.bin ? 'Locks on first scan' : '–'}</span>
                    )}
                  </td>
                  <td className="border-b border-line px-3 py-2.5 group-hover:bg-sunken">
                    {r.printed ? (
                      <>
                        <div className="font-medium">{r.printed === 1 ? 'Once' : `${r.printed} times`}</div>
                        <div className="text-[12px] text-ink-2">{r.lastPrinted}</div>
                      </>
                    ) : (
                      <StatusChip tone="warn">Not printed</StatusChip>
                    )}
                  </td>
                  <td className="border-b border-line px-3 py-2.5 group-hover:bg-sunken">
                    <div className="flex justify-end gap-1.5">
                      <button type="button" disabled={r.state === 'retired'} title={r.state === 'retired' ? 'Retired codes can’t be printed' : r.printed ? 'Reprint label' : 'Print label'} aria-label={`Print ${r.code}`} onClick={() => setPrinting([r.code])} className="grid size-9 place-items-center rounded-full border border-line text-ink-2 enabled:hover:bg-surface enabled:hover:text-ink disabled:opacity-30">
                        <Printer className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-[13px] text-ink-2">No codes match these filters.</td>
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

      {/* Label preview */}
      <Modal
        open={!!preview}
        onClose={() => setPreview(null)}
        title={preview ?? ''}
        subtitle="Printed size 63 × 68 mm · 12 per A4 sheet. Reprints use this exact layout."
        footer={
          <>
            <Button onClick={() => (setPrinting([preview!]), setPreview(null))}>
              <Printer className="size-4" />
              Print label
            </Button>
          </>
        }
      >
        {preview && <LabelPreview code={preview} />}
      </Modal>

      <GenerateDialog
        key={generating ? 'open' : 'closed'}
        open={generating}
        missing={missing}
        onClose={() => setGenerating(false)}
        onDone={(made, print, msg) => {
          setGenerating(false)
          setQuick('all')
          setQuery('')
          setBatch('all')
          setPage(0)
          setSelected(new Set(made))
          setToast(msg)
          if (print) setPrinting(made)
        }}
      />
      <AssignDialog code={assigning} onClose={() => setAssigning(null)} onDone={(msg) => (setAssigning(null), setToast(msg))} />
      <PrintSheet
        codes={printing}
        onDone={(printed) => {
          markPrinted(printed)
          setPrinting(null)
          setToast(`${printed.length} ${printed.length === 1 ? 'label' : 'labels'} sent to the printer`)
        }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
