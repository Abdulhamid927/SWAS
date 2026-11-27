/* ------------------------------------------------------------------
   Map view: the live map filling the screen, on real data.
   - Households coloured by today's pickup (tap a colour to hide it)
   - Every collector's phone now, with today's path; tap one to go there
   - Pilot areas; tap one to go there
------------------------------------------------------------------- */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Eye, EyeOff, Hexagon, Navigation } from 'lucide-react'
import { Card, cx } from '../components/ui'
import { useApi, type Area, type DueRow, type HouseholdRow, type LivePosition } from '../pilot/api'
import { PilotGate, Loading, todayLocal } from '../pilot/ui'
import { PilotMap, STATUS_COLOR, LIVE_COLOR, isStale, minutesAgo } from '../pilot/PilotMap'

type Kind = keyof typeof STATUS_COLOR
const KINDS: { kind: Kind; label: string }[] = [
  { kind: 'collected', label: 'Collected' },
  { kind: 'pending', label: 'Still to do' },
  { kind: 'missed', label: 'Missed' },
  { kind: 'none', label: 'Not due today' },
]
// A household with several bins shows the worst one
const RANK: Record<DueRow['status'], number> = { collected: 0, pending: 1, missed: 2 }

export function LiveMapPage() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

function centre(polygon: [number, number][]): [number, number] {
  const n = polygon.length || 1
  return [polygon.reduce((a, p) => a + p[0], 0) / n, polygon.reduce((a, p) => a + p[1], 0) / n]
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => w && !/^(demo|collector)$/i.test(w))
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?'

function Inner() {
  const navigate = useNavigate()
  const today = todayLocal()
  const hh = useApi<{ households: HouseholdRow[] }>('/households', { pollMs: 60_000 })
  const due = useApi<{ due: DueRow[] }>(`/due?from=${today}`, { pollMs: 30_000 })
  const areas = useApi<{ areas: Area[] }>('/areas')
  const live = useApi<{ collectors: LivePosition[] }>('/collectors/live', { pollMs: 15_000 })
  const [hidden, setHidden] = useState<Set<Kind>>(new Set())
  const [focus, setFocus] = useState<{ at: [number, number]; zoom?: number; key: number } | null>(null)
  const go = (at: [number, number], zoom?: number) => setFocus({ at, zoom, key: Date.now() })

  const status = useMemo(() => {
    const m = new Map<string, DueRow['status']>()
    for (const d of due.data?.due ?? []) {
      if (d.date !== today) continue
      const was = m.get(d.property_id)
      if (!was || RANK[d.status] > RANK[was]) m.set(d.property_id, d.status)
    }
    return m
  }, [due.data, today])

  const households = hh.data?.households ?? []
  const kindOf = (h: HouseholdRow): Kind => status.get(h.id) ?? 'none'
  const counts = KINDS.map((k) => ({ ...k, n: households.filter((h) => kindOf(h) === k.kind).length }))
  const positions = live.data?.collectors ?? []
  const sorted = [...positions].sort((a, b) => b.at.localeCompare(a.at))
  const areaList = areas.data?.areas ?? []

  if (hh.loading && !hh.data) return <Loading />

  return (
    <div className="grid gap-4 lg:h-[calc(100dvh-112px)] lg:min-h-[560px] lg:grid-cols-[minmax(0,1fr)_320px]">
      <h1 className="sr-only">Map view</h1>
      <Card className="h-[60vh] overflow-hidden p-2 lg:h-auto">
        <PilotMap
          height="100%"
          live={positions}
          focus={focus}
          areas={areaList.map((a) => ({ id: a.id, name: a.name, polygon: a.polygon }))}
          points={households
            .filter((h) => !hidden.has(kindOf(h)))
            .map((h) => {
              const st = status.get(h.id)
              return {
                id: h.id,
                lat: h.lat,
                lng: h.lng,
                color: STATUS_COLOR[st ?? 'none'],
                label: `${h.address}${st ? ` · ${st}` : ''}${h.collector_name ? ` · ${h.collector_name}` : ''}`,
                onClick: () => navigate(`/households/${h.id}`),
              }
            })}
        />
      </Card>

      <div className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto">
        {/* Today's pickups: tap a line to show or hide those dots */}
        <Card className="p-4">
          <h2 className="text-[15px] font-semibold">Today’s pickups</h2>
          <p className="text-[12px] text-ink-2">{households.length} households. Tap a line to hide or show it.</p>
          <ul className="mt-3 flex flex-col gap-1">
            {counts.map((c) => {
              const off = hidden.has(c.kind)
              return (
                <li key={c.kind}>
                  <button
                    type="button"
                    aria-pressed={!off}
                    onClick={() =>
                      setHidden((s) => {
                        const n = new Set(s)
                        if (n.has(c.kind)) n.delete(c.kind)
                        else n.add(c.kind)
                        return n
                      })
                    }
                    className={cx('flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-[14px] transition-colors hover:bg-sunken', off && 'opacity-50')}
                  >
                    <span className="size-3 rounded-full ring-2 ring-white" style={{ background: STATUS_COLOR[c.kind] }} />
                    <span className="flex-1 font-medium">{c.label}</span>
                    <span className="font-semibold tabular-nums">{c.n}</span>
                    {off ? <EyeOff className="size-4 text-ink-3" /> : <Eye className="size-4 text-ink-3" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>

        {/* Collectors' phones */}
        <Card className="p-4">
          <h2 className="text-[15px] font-semibold">Collectors today</h2>
          <p className="text-[12px] text-ink-2">Positions come in while the collector app is open. Tap one to go there.</p>
          <ul className="mt-3 flex flex-col gap-1">
            {sorted.map((c) => {
              const stale = isStale(c.at)
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => go([c.lat, c.lng], 17)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-sunken">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: stale ? '#8a9190' : LIVE_COLOR }}>
                      {initials(c.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{c.name}</span>
                      <span className={cx('block text-[12px]', stale ? 'text-ink-3' : 'text-good')}>{stale ? `Last seen ${minutesAgo(c.at)}` : `Out now, ${minutesAgo(c.at)}`}</span>
                    </span>
                    <Navigation className="size-4 shrink-0 text-ink-3" />
                  </button>
                </li>
              )
            })}
            {live.data && !positions.length && <li className="px-3 py-4 text-[13px] text-ink-2">No collector has shared a position today.</li>}
          </ul>
        </Card>

        {/* Areas */}
        {areaList.length > 0 && (
          <Card className="p-4">
            <h2 className="text-[15px] font-semibold">Areas</h2>
            <ul className="mt-2 flex flex-col gap-1">
              {areaList.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => go(centre(a.polygon), 15)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-[14px] transition-colors hover:bg-sunken">
                    <Hexagon className="size-4 text-brand" />
                    <span className="flex-1 truncate font-medium">{a.name}</span>
                    <span className="text-[12px] text-ink-2">{a.households} households</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  )
}
