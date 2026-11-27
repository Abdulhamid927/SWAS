/* The pilot report for AEPB: numbers for any date range, day by day, per collector. Prints to PDF. */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router'
import { Printer, Download } from 'lucide-react'
import { Card, CardHeader, cx } from '../../components/ui'
import { Button } from '../../components/overlay'
import { downloadCsv } from '../../lib/csv'
import { useApi, useServer, type Summary as SummaryData } from '../api'
import { PageHeader, PilotGate, ErrorLine, Loading, Table, pct, fmtDate, fmtDateTime, todayLocal, addDays } from '../ui'

export function PilotSummary() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

function Inner() {
  const [params, setParams] = useSearchParams()
  const today = todayLocal()
  const from = params.get('from') ?? addDays(today, -29)
  const to = params.get('to') ?? today
  const { data, error, loading, reload } = useApi<SummaryData>(`/summary?from=${from}&to=${to}`)
  const [printing, setPrinting] = useState(false)
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    p.set(k, v)
    setParams(p, { replace: true })
  }
  const quick = (days: number) => setParams({ from: addDays(today, -(days - 1)), to: today }, { replace: true })

  return (
    <div>
      <PageHeader title="Pilot report" subtitle="What the pilot achieved, for AEPB. Pick the dates, then print or save as PDF.">
        <Button variant="ghost" disabled={!data} onClick={() => data && downloadCsv(`swas-pilot-daily-${from}-to-${to}.csv`, [['Date', 'Pickups due', 'Collected', 'Missed', 'Households registered'], ...data.series.map((d) => [d.date, d.due, d.collected, d.missed, d.registered])])}>
          <Download className="size-4" /> Daily CSV
        </Button>
        <Button disabled={!data} onClick={() => setPrinting(true)}>
          <Printer className="size-4" /> Print or save PDF
        </Button>
      </PageHeader>
      <Card className="mb-4 flex flex-wrap items-center gap-2 p-4">
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          From
          <input type="date" value={from} max={to} onChange={(e) => e.target.value && set('from', e.target.value)} className="h-10 rounded-full bg-sunken px-3 text-[13px] text-ink outline-none" />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          to
          <input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && set('to', e.target.value)} className="h-10 rounded-full bg-sunken px-3 text-[13px] text-ink outline-none" />
        </label>
        <div className="flex gap-1.5">
          {[7, 14, 30, 90].map((d) => (
            <button key={d} type="button" onClick={() => quick(d)} className="h-9 rounded-full border border-line px-3 text-[12px] font-semibold text-ink-2 hover:border-brand hover:text-brand">
              Last {d} days
            </button>
          ))}
        </div>
      </Card>
      <ErrorLine error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : data && <Report s={data} />}
      {printing && data && (
        <PrintDoc onDone={() => setPrinting(false)}>
          <Report s={data} print />
        </PrintDoc>
      )}
    </div>
  )
}

function Report({ s, print }: { s: SummaryData; print?: boolean }) {
  const server = useServer()
  const c = s.collection
  return (
    <div className={cx('flex flex-col gap-4', print && 'swas-report')}>
      {print && (
        <header className="flex items-start justify-between border-b border-line pb-4">
          <div>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-brand uppercase">SWAS · Urbanice for AEPB</p>
            <h1 className="mt-1 text-[24px] font-semibold">Waste collection pilot report</h1>
            <p className="text-[13px] text-ink-2">
              {fmtDate(s.from)} to {fmtDate(s.to)}
            </p>
          </div>
          <p className="text-right text-[11px] text-ink-2">
            Generated {fmtDateTime(s.generatedAt)}
            {server.dataset === 'demo' && <span className="mt-1 block font-semibold text-accent-dark">DEMO DATABASE: fictional test data, not pilot results</span>}
          </p>
        </header>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Households registered" value={s.totals.households} hint={`${s.totals.householdsRegisteredInRange} in these dates · ${s.totals.residentsWithConsent} residents gave consent`} />
        <Stat label="Collection rate" value={pct(c.rate)} hint={`${c.collected} of ${c.due} due pickups collected · ${c.missed} missed`} />
        <Stat label="GPS verified" value={pct(c.verifiedRate)} hint={`${c.scansVerified} scans within 50 m of the bin · ${c.scansUnverified} further away`} />
        <Stat label="Reports resolved" value={`${s.reports.resolved} / ${s.reports.total}`} hint={`${s.totals.collectorsActive} collectors · ${s.totals.bins} bins in service`} />
      </div>

      <Card className="p-5">
        <CardHeader title="Day by day" subtitle="Pickups due each day (from each household’s own days): collected and missed" />
        <DailyChart series={s.series} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="pb-2">
          <div className="p-5 pb-2">
            <CardHeader title="By collector" />
          </div>
          <Table head={['Collector', 'Households registered', 'Verified scans', 'Unverified', 'Reports']}>
            {s.perCollector.map((p) => (
              <tr key={p.id}>
                <td className="font-semibold whitespace-nowrap">
                  {p.name} <span className="font-normal text-ink-2">{p.code}</span>
                </td>
                <td className="tabular-nums">{p.households}</td>
                <td className="tabular-nums">{p.verified}</td>
                <td className="tabular-nums">{p.unverified}</td>
                <td className="tabular-nums">{p.reports}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card className="pb-2">
          <div className="p-5 pb-2">
            <CardHeader title="Problem reports" subtitle="Average time from report to resolved" />
          </div>
          {s.reports.byKind.length ? (
            <Table head={['Type', 'Reported', 'Resolved', 'Average time to resolve']}>
              {s.reports.byKind.map((r) => (
                <tr key={r.kind}>
                  <td className="font-semibold">{r.kind}</td>
                  <td className="tabular-nums">{r.total}</td>
                  <td className="tabular-nums">{r.resolved}</td>
                  <td className="tabular-nums">{r.avg_hours == null ? '-' : `${r.avg_hours} h`}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="px-6 pb-4 text-[13px] text-ink-2">No reports in these dates.</p>
          )}
        </Card>
      </div>
      {print && <p className="text-[11px] text-ink-2">Collected = bin scanned on a day it was due. Verified = the phone was within 50 m of the bin’s registered position. Missed = due and not scanned by midnight (Abuja time). All data recorded in the field with residents’ consent.</p>}
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint: string }) {
  return (
    <Card className="p-5">
      <p className="text-[13px] font-medium text-ink-2">{label}</p>
      <p className="mt-2 text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums">{value}</p>
      <p className="mt-2 text-[12px] text-ink-2">{hint}</p>
    </Card>
  )
}

/* Stacked bars: collected (green) + missed (red); grey = due but today, not decided yet */
export function DailyChart({ series }: { series: { date: string; due: number; collected: number; missed: number }[] }) {
  const max = Math.max(1, ...series.map((d) => d.due))
  const H = 160
  const w = Math.max(6, Math.min(28, Math.floor(860 / Math.max(series.length, 1)) - 4))
  const gap = 4
  const W = series.length * (w + gap)
  const labelEvery = Math.ceil(series.length / 10)
  return (
    <div className="mt-4 overflow-x-auto">
      <svg width={Math.max(W, 300)} height={H + 28} role="img" aria-label="Pickups per day: collected and missed">
        {[0.5, 1].map((f) => (
          <g key={f}>
            <line x1={0} x2={Math.max(W, 300)} y1={H - H * f} y2={H - H * f} stroke="var(--color-line)" />
            <text x={2} y={H - H * f - 3} fontSize={10} fill="var(--color-ink-3)">
              {Math.round(max * f)}
            </text>
          </g>
        ))}
        {series.map((d, i) => {
          const x = i * (w + gap)
          const hc = (d.collected / max) * H
          const hm = (d.missed / max) * H
          const hp = ((d.due - d.collected - d.missed) / max) * H
          return (
            <g key={d.date}>
              <title>{`${fmtDate(d.date)}: ${d.due} due, ${d.collected} collected, ${d.missed} missed`}</title>
              <rect x={x} y={H - hc} width={w} height={hc} rx={2} fill="#1d8a4a" />
              <rect x={x} y={H - hc - hm} width={w} height={hm} rx={2} fill="#b42335" />
              <rect x={x} y={H - hc - hm - hp} width={w} height={hp} rx={2} fill="#c9cec9" />
              {i % labelEvery === 0 && (
                <text x={x + w / 2} y={H + 16} fontSize={10} textAnchor="middle" fill="var(--color-ink-2)">
                  {d.date.slice(8)}/{d.date.slice(5, 7)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <p className="mt-2 flex flex-wrap gap-4 text-[12px] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-good" /> Collected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-bad" /> Missed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[#c9cec9]" /> Today, still to do
        </span>
      </p>
    </div>
  )
}

/* Renders the report on its own for the browser's print dialog (Save as PDF works too) */
function PrintDoc({ children, onDone }: { children: React.ReactNode; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(() => {
      window.print()
      onDone()
    }, 200)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(<div className="swas-print-doc">{children}</div>, document.body)
}
