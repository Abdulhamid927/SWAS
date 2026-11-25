import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Card, CardHeader } from './ui'
import { zoneStats } from '../data/sample'
import { completionFor, periodLabel, useOverviewFilter } from '../data/overviewFilter'

const W = 560
const H = 250
const PAD = { top: 34, right: 8, bottom: 30, left: 34 }
const ticks = [0, 25, 50, 75, 100]

/*
  Completion by zone - Reference 1's pill bars.
  Single series, so no legend: the title names it. The selected zone is the
  one orange bar; by default it's the worst performer, so the eye lands on it.
*/
export function ZoneChart() {
  const { period, zoneId, setZone } = useOverviewFilter()
  const data = useMemo(() => zoneStats.map((z) => ({ ...z, value: completionFor(z.completion, period) })), [period])
  const worst = data.reduce((a, b) => (b.value < a.value ? b : a))
  const [hoverId, setHoverId] = useState<string | null>(null)
  // Hovered bar, else the filtered zone, else the worst zone
  const selected = data.find((d) => d.id === hoverId) ?? data.find((d) => d.id === zoneId) ?? worst

  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom
  const slot = innerW / data.length
  const barW = Math.min(38, slot * 0.62)
  const y = (v: number) => PAD.top + innerH - (v / 100) * innerH

  return (
    <Card className="flex h-full flex-col p-5">
      <CardHeader title="Completion by zone" subtitle={`Collected out of bins due · ${periodLabel(period).toLowerCase()} · click a bar to filter`}>
        {zoneId !== 'all' && (
          <button type="button" onClick={() => setZone('all')} className="rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
            Show all zones
          </button>
        )}
      </CardHeader>

      <div className="mt-2 flex items-baseline gap-2 text-[13px] text-ink-2">
        <span className="text-[22px] font-semibold tracking-[-0.02em] text-ink tabular-nums">{selected.value.toFixed(1)}%</span>
        <span>
          in <span className="font-semibold text-ink">{selected.name}</span> · {period === 'today' ? `${selected.missed} missed of ${selected.total} bins` : `${selected.total} bins`} ·{' '}
          <Link to={`/collectors?zone=${selected.id}`} className="font-semibold text-brand hover:underline">
            See collectors
          </Link>
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-medium text-brand">
          <svg width="18" height="2" aria-hidden><line x1="0" x2="18" y1="1" y2="1" stroke="#063B19" strokeOpacity="0.6" strokeDasharray="4 3" strokeWidth="2" /></svg>
          Target 90%
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label="Completion percentage by zone">
        <defs>
          {/* Hatched fill from Reference 1 */}
          <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="7" height="7" fill="#cfe0d4" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="#b5cfbd" strokeWidth="2.5" />
          </pattern>
        </defs>

        {/* Recessive grid + axis labels */}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e6e8e3" strokeDasharray={t === 0 ? undefined : '3 5'} />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#7c847f">
              {t}%
            </text>
          </g>
        ))}
        {/* 90% target */}
        <line x1={PAD.left} x2={W - PAD.right} y1={y(90)} y2={y(90)} stroke="#063B19" strokeOpacity="0.45" strokeDasharray="6 4" />

        {data.map((d, i) => {
          const cx = PAD.left + slot * i + slot / 2
          const top = y(d.value)
          const isSel = d.id === selected.id
          const h = PAD.top + innerH - top
          return (
            <g
              key={d.id}
              tabIndex={0}
              role="button"
              aria-label={`${d.name}: ${d.value.toFixed(1)} percent`}
              onMouseEnter={() => setHoverId(d.id)}
              onMouseLeave={() => setHoverId(null)}
              onFocus={() => setHoverId(d.id)}
              onBlur={() => setHoverId(null)}
              onClick={() => setZone(d.id === zoneId ? 'all' : d.id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setZone(d.id === zoneId ? 'all' : d.id)}
              className="cursor-pointer outline-none"
            >
              {/* generous hit target */}
              <rect x={cx - slot / 2} y={PAD.top - 10} width={slot} height={innerH + 10} fill="transparent" />
              <rect
                x={cx - barW / 2}
                y={top}
                width={barW}
                height={h}
                rx={barW / 2}
                fill={isSel ? '#D34E15' : 'url(#hatch)'}
                opacity={zoneId !== 'all' && d.id !== zoneId && !isSel ? 0.45 : 1}
                style={{ transition: 'y .4s, height .4s, fill .2s' }}
              />
              {isSel && (
                <g>
                  <rect x={cx - 24} y={top - 30} width="48" height="22" rx="11" fill="#121714" />
                  <text x={cx} y={top - 15} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff">
                    {d.value.toFixed(0)}%
                  </text>
                </g>
              )}
              <text
                x={cx}
                y={H - 8}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight={isSel ? 700 : 500}
                fill={isSel ? '#121714' : '#545c57'}
              >
                {d.name.replace('Area ', 'A')}
              </text>
            </g>
          )
        })}
      </svg>
    </Card>
  )
}
