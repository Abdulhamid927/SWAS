/* QR labels for the pilot: create a batch of codes, print them on A4 sticker sheets, see which are on a bin */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Printer } from 'lucide-react'
import { Card, PillToggle, StatusChip, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { QrSvg } from '../../components/Qr'
import { api, useApi, type QrRow } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, Loading, fmtDate } from '../ui'

export function PilotQr() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

type Filter = 'all' | 'unprinted' | 'unused' | 'linked'

function Inner() {
  const { data, error, loading, reload } = useApi<{ codes: QrRow[] }>('/qr')
  const [filter, setFilter] = useState<Filter>('unprinted')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [creating, setCreating] = useState(false)
  const [printing, setPrinting] = useState<string[] | null>(null)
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
      <PageHeader title="QR labels" subtitle={`${counts.unused} unused · ${counts.linked} on a bin · ${counts.unprinted} not printed yet. A collector links a label to a bin by scanning it at registration.`}>
        <Button variant="ghost" disabled={!sel.size} onClick={() => setPrinting([...sel].sort())}>
          <Printer className="size-4" /> Print {sel.size || ''} label{sel.size === 1 ? '' : 's'}
        </Button>
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Create labels
        </Button>
      </PageHeader>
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
                <td className="font-mono font-semibold">{q.code}</td>
                <td>{q.state === 'linked' ? <StatusChip tone="good">On a bin</StatusChip> : q.state === 'retired' ? <StatusChip tone="idle">Retired</StatusChip> : <StatusChip tone="info">Unused</StatusChip>}</td>
                <td>{q.bin_code ?? '-'}</td>
                <td>{q.address ?? '-'}</td>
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
        codes={printing}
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

/* Print sheet for pilot labels (same label size as the Full demo) */
function PrintLabels({ codes, onDone }: { codes: string[] | null; onDone: (codes: string[]) => void }) {
  useEffect(() => {
    if (!codes?.length) return
    const t = setTimeout(() => {
      window.print()
      onDone(codes)
    }, 150)
    return () => clearTimeout(t)
  }, [codes]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!codes?.length) return null
  return createPortal(
    <div className="swas-print" aria-hidden>
      {codes.map((c) => (
        <div key={c} className="swas-label">
          <div className="swas-label-head">
            <svg viewBox="0 0 32 32" width="16" height="16" aria-hidden>
              <rect width="32" height="32" rx="10" fill="#063B19" />
              <path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill="#fff" />
              <circle cx="21.5" cy="21.5" r="3" fill="#D34E15" />
            </svg>
            <span>SWAS · AEPB pilot</span>
          </div>
          <QrSvg code={c} size="40mm" />
          <div className="swas-label-code">{c}</div>
          <div className="swas-label-meta">Urbanice waste collection pilot</div>
          <div className="swas-label-foot">Scan with the SWAS Collector app</div>
        </div>
      ))}
    </div>,
    document.body,
  )
}
