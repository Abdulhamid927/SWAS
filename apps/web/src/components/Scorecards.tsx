import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Download } from 'lucide-react'
import { Card, CardHeader, OpenButton, StatusChip, cx } from './ui'
import { Toast } from './overlay'
import { useOverviewFilter, zoneLabel } from '../data/overviewFilter'
import { scorecards } from '../data/sample'
import { getContractor } from '../data/contractorStore'
import { logAudit } from '../data/auditStore'
import { downloadCsv, stamp } from '../lib/csv'

/* All contractors' 7-day scorecards in one file, with each contractor's email so they're ready to send */
function exportAll() {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 6 + i)
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  })
  downloadCsv(`swas-contractor-scorecards-${stamp()}.csv`, [
    ['Contractor', 'Zones', 'Collectors', 'Completion (7 days)', 'Missed pickups (7 days)', 'Rating', ...days.map((d) => `Completion ${d}`), 'Contact', 'Email'],
    ...scorecards.map((r) => {
      const c = getContractor(r.id)
      return [r.name, r.zones, r.collectors, `${r.completion.toFixed(1)}%`, r.missed, rating(r.completion).label, ...r.trend.map((v) => `${v}%`), c?.contact, c?.email]
    }),
  ])
  logAudit('contractors', 'Exported scorecards', `${scorecards.length} contractors`, { link: '/contractors', detail: 'Last 7 days' })
}

/* 7-day completion trend: one 2px line, last point marked */
function Sparkline({ values }: { values: number[] }) {
  const w = 88
  const h = 28
  const min = Math.min(...values) - 2
  const max = Math.max(...values) + 2
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (w - 6) + 3, h - 3 - ((v - min) / (max - min)) * (h - 6)])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]
  const falling = values[values.length - 1] < values[0]
  const color = falling ? '#b42335' : '#063B19'
  return (
    <svg width={w} height={h} role="img" aria-label={`7-day trend ${values[0]}% to ${values[values.length - 1]}%`}>
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill={color} stroke="#fff" strokeWidth="1.5" />
    </svg>
  )
}

function rating(pct: number) {
  if (pct >= 90) return { tone: 'good' as const, label: 'On track' }
  if (pct >= 85) return { tone: 'warn' as const, label: 'Watch' }
  return { tone: 'bad' as const, label: 'Behind' }
}

export function Scorecards() {
  const navigate = useNavigate()
  const { zoneId } = useOverviewFilter()
  const rows = [...scorecards].sort((a, b) => a.completion - b.completion)
  const [toast, setToast] = useState<string | null>(null)
  return (
    <Card className="flex h-full flex-col p-5">
      <CardHeader title="Contractor scorecards" subtitle={zoneId === 'all' ? 'Completion and missed pickups, last 7 days' : `Last 7 days · ${zoneLabel(zoneId)} is served by the highlighted contractor`}>
        <button
          type="button"
          onClick={() => (exportAll(), setToast('Scorecards downloaded · ready to send to each contractor'))}
          aria-label="Export all scorecards"
          title="Export all scorecards (CSV)"
          className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-ink transition-colors hover:border-brand hover:bg-brand hover:text-white"
        >
          <Download className="size-[17px]" strokeWidth={1.75} />
        </button>
        <OpenButton label="Open contractors" to="/contractors" />
      </CardHeader>

      <div className="swas-scroll mt-4 -mx-2 overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-[13px]">
          <thead>
            <tr className="text-[12px] text-ink-2">
              <th className="px-2 pb-2 font-medium">Contractor</th>
              <th className="px-2 pb-2 font-medium">Completion</th>
              <th className="px-2 pb-2 text-right font-medium">Missed</th>
              <th className="px-2 pb-2 font-medium">Trend</th>
              <th className="px-2 pb-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const s = rating(r.completion)
              return (
                <tr key={r.id} className={cx('group cursor-pointer transition-opacity', zoneId !== 'all' && !r.zoneIds.includes(zoneId) && 'opacity-40')} onClick={() => navigate(`/contractors/${r.id}`)} title={`Open ${r.name}`}>
                  <td className="rounded-l-2xl px-2 py-3 group-hover:bg-sunken">
                    <div className="font-semibold text-ink">{r.name}</div>
                    <div className="text-[12px] text-ink-2">
                      {r.zones} · {r.collectors} collectors
                    </div>
                  </td>
                  <td className="px-2 py-3 group-hover:bg-sunken">
                    <div className="flex items-center gap-2.5">
                      <span className="w-12 font-semibold tabular-nums">{r.completion.toFixed(1)}%</span>
                      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-brand-50">
                        <span className="block h-full rounded-full bg-brand" style={{ width: `${r.completion}%` }} />
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-3 text-right font-semibold tabular-nums group-hover:bg-sunken">{r.missed}</td>
                  <td className="px-2 py-3 group-hover:bg-sunken">
                    <Sparkline values={r.trend} />
                  </td>
                  <td className="rounded-r-2xl px-2 py-3 group-hover:bg-sunken">
                    <StatusChip tone={s.tone}>{s.label}</StatusChip>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </Card>
  )
}
