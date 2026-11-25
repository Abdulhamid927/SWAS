import { useMemo, useState } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, Polygon, Polyline, Marker, Tooltip } from 'react-leaflet'
import { GripVertical, ChevronUp, ChevronDown, RotateCcw, Footprints, Check, X } from 'lucide-react'
import { Card, CardHeader, cx } from './ui'
import { Button } from './overlay'
import { useRouteOrders, setRouteOrder, suggestedOrder, type CollectorRecord } from '../data/collectorStore'
import type { BinRecord } from '../data/binStore'
import { distanceM } from '../lib/geo'

/* ------------------------------------------------------------------
   Today's walking path for one collector.
   The system orders the bins by nearest next stop, starting from the
   route area's first corner. The admin can drag stops (or use the
   arrows) to change the order; the collector app follows this order.
   Walking distance is straight-line × 1.3 for streets, a placeholder
   until the Google Directions API is connected.
------------------------------------------------------------------- */

const DETOUR = 1.3
const WALK_M_PER_MIN = 75 // ~4.5 km/h
const MIN_PER_STOP = 2

type Stop = { b: BinRecord; state: 'done' | 'missed' | 'due' }
const stateOf = (b: BinRecord): Stop['state'] => (b.status === 'collected' || b.status === 'unverified' ? 'done' : b.status === 'missed' ? 'missed' : 'due')

/* Numbered map pin; done stops in green, missed in red, the rest in brand green outline */
const pin = (n: number, state: Stop['state']) =>
  L.divIcon({
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:999px;font:700 11px/1 inherit;font-family:inherit;box-shadow:0 1px 4px rgb(0 0 0/.25);${
      state === 'done' ? 'background:#1d8a4a;color:#fff' : state === 'missed' ? 'background:#b42335;color:#fff' : 'background:#fff;color:#063B19;border:2px solid #063B19'
    }">${n}</span>`,
  })

export function WalkingPath({ c, bins, onToast }: { c: CollectorRecord; bins: BinRecord[]; onToast: (m: string) => void }) {
  const orders = useRouteOrders()
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  const suggested = useMemo(() => suggestedOrder(c.area[0], bins), [c.area, bins])
  const custom = orders[c.id]
  // Custom order, with any bins added since appended in suggested order
  const stops: Stop[] = useMemo(() => {
    if (!custom) return suggested.map((b) => ({ b, state: stateOf(b) }))
    const byId = new Map(bins.map((b) => [b.id, b]))
    const kept = custom.map((id) => byId.get(id)).filter(Boolean) as BinRecord[]
    const added = suggested.filter((b) => !custom.includes(b.id))
    return [...kept, ...added].map((b) => ({ b, state: stateOf(b) }))
  }, [custom, suggested, bins])

  const legs = stops.map((s, i) => (i === 0 ? distanceM(c.area[0], s.b.position) : distanceM(stops[i - 1].b.position, s.b.position)) * DETOUR)
  const totalM = legs.reduce((a, b) => a + b, 0)
  const minutes = Math.round(totalM / WALK_M_PER_MIN + stops.length * MIN_PER_STOP)
  const done = stops.filter((s) => s.state === 'done').length
  // Compare with the system's order so the admin can see the cost of their changes
  const suggestedM = suggested.reduce((sum, b, i) => sum + (i === 0 ? distanceM(c.area[0], b.position) : distanceM(suggested[i - 1].position, b.position)) * DETOUR, 0)
  const extra = Math.round(totalM - suggestedM)

  const move = (from: number, to: number) => {
    if (to < 0 || to >= stops.length || from === to) return
    const ids = stops.map((s) => s.b.id)
    const [id] = ids.splice(from, 1)
    ids.splice(to, 0, id)
    setRouteOrder(c.id, ids, `${id}: stop ${from + 1} → ${to + 1}`)
    onToast(`${id} moved to stop ${to + 1}`)
  }

  return (
    <Card className="p-3 sm:p-5">
      <div className="px-1 pb-4">
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Footprints className="size-[18px] text-brand" />
              Today’s walking path
            </span>
          }
          subtitle={custom ? 'Your order · the collector app follows it until you reset it' : 'Ordered by nearest next stop · drag to change'}
        >
          {custom && (
            <Button
              variant="ghost"
              onClick={() => {
                setRouteOrder(c.id, null)
                onToast('Walking path reset to the suggested order')
              }}
            >
              <RotateCcw className="size-4" />
              Reset order
            </Button>
          )}
        </CardHeader>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
          <span>
            <span className="font-semibold tabular-nums">{stops.length}</span> <span className="text-ink-2">stops</span>
          </span>
          <span>
            <span className="font-semibold tabular-nums">{(totalM / 1000).toFixed(1)} km</span> <span className="text-ink-2">walk</span>
            {custom && extra > 20 && <span className="ml-1.5 font-semibold text-warn">+{extra} m vs suggested</span>}
          </span>
          <span>
            <span className="font-semibold tabular-nums">~{Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h ` : ''}{minutes % 60} min</span> <span className="text-ink-2">incl. 2 min per bin</span>
          </span>
          <span>
            <span className="font-semibold tabular-nums">{done}</span> <span className="text-ink-2">of {stops.length} done</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Ordered stop list */}
        <ol className="flex max-h-[440px] flex-col gap-1 overflow-y-auto pr-1 lg:col-span-5" aria-label="Stops in walking order">
          {stops.map((s, i) => (
            <li
              key={s.b.id}
              draggable
              onDragStart={(e) => {
                setDragId(s.b.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                e.preventDefault()
                setOverId(s.b.id)
              }}
              onDragLeave={() => setOverId((o) => (o === s.b.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault()
                const from = stops.findIndex((x) => x.b.id === dragId)
                if (from >= 0) move(from, i)
                setDragId(null)
                setOverId(null)
              }}
              onDragEnd={() => (setDragId(null), setOverId(null))}
              className={cx(
                'group flex items-center gap-2 rounded-2xl border px-2 py-2 text-[13px] transition-colors',
                dragId === s.b.id ? 'border-brand/40 bg-brand-50 opacity-60' : overId === s.b.id && dragId ? 'border-brand bg-brand-50' : 'border-transparent hover:bg-sunken',
              )}
            >
              <GripVertical className="size-4 shrink-0 cursor-grab text-ink-3 max-sm:hidden" aria-hidden />
              <span
                className={cx(
                  'grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold',
                  s.state === 'done' ? 'bg-good text-white' : s.state === 'missed' ? 'bg-bad text-white' : 'border-2 border-brand text-brand',
                )}
              >
                {s.state === 'done' ? <Check className="size-3.5" strokeWidth={3} /> : s.state === 'missed' ? <X className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.b.property}</span>
                <span className="block text-[11px] text-ink-2">
                  Stop {i + 1} · {s.b.id} · {Math.round(legs[i])} m {i === 0 ? 'from start' : 'from last stop'}
                </span>
              </span>
              <span className="flex shrink-0 flex-col">
                <button type="button" aria-label={`Move ${s.b.id} earlier`} disabled={i === 0} onClick={() => move(i, i - 1)} className="grid size-6 place-items-center rounded-full text-ink-2 hover:bg-surface hover:text-ink disabled:opacity-25">
                  <ChevronUp className="size-4" />
                </button>
                <button type="button" aria-label={`Move ${s.b.id} later`} disabled={i === stops.length - 1} onClick={() => move(i, i + 1)} className="grid size-6 place-items-center rounded-full text-ink-2 hover:bg-surface hover:text-ink disabled:opacity-25">
                  <ChevronDown className="size-4" />
                </button>
              </span>
            </li>
          ))}
        </ol>

        {/* Path on the map */}
        <div className="h-[360px] overflow-hidden rounded-2xl lg:col-span-7 lg:h-[440px]">
          <MapContainer bounds={c.area} boundsOptions={{ padding: [24, 24] }} scrollWheelZoom={false} className="h-full w-full">
            <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
            <Polygon positions={c.area} interactive={false} pathOptions={{ color: '#063B19', weight: 1.5, fillColor: '#063B19', fillOpacity: 0.06, dashArray: '4 4' }} />
            <Polyline positions={[c.area[0], ...stops.map((s) => s.b.position)]} interactive={false} pathOptions={{ color: '#D34E15', weight: 3, opacity: 0.85 }} />
            <Marker position={c.area[0]} icon={L.divIcon({ className: '', iconSize: [44, 20], iconAnchor: [22, 10], html: '<span style="display:grid;place-items:center;height:20px;border-radius:999px;background:#063B19;color:#fff;font:700 10px/1 inherit;font-family:inherit;letter-spacing:.04em">START</span>' })} />
            {stops.map((s, i) => (
              <Marker key={s.b.id} position={s.b.position} icon={pin(i + 1, s.state)}>
                <Tooltip direction="top" offset={[0, -12]}>
                  Stop {i + 1} · {s.b.property}
                </Tooltip>
              </Marker>
            ))}
          </MapContainer>
        </div>
      </div>
    </Card>
  )
}
