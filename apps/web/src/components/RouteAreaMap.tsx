/* ------------------------------------------------------------------
   Route area map, shared by "New collector" and the collector profile.
   - draw mode: click to add corners, click the first corner to close,
     drag corners to adjust, click a small midpoint dot to add a corner.
   - view mode: shows one collector's area and their bins by status.
------------------------------------------------------------------- */
import { useMemo, useState } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, Polygon, Polyline, Marker, CircleMarker, Tooltip, useMapEvents } from 'react-leaflet'
import { MousePointerClick, TriangleAlert, Check, Undo2, Trash2 } from 'lucide-react'
import { Card, statusMeta, cx } from './ui'
import { Button } from './overlay'
import { GARKI_CENTER } from '../data/sample'
import { zoneForArea, type CollectorRecord } from '../data/collectorStore'
import { zoneBoundary, routeInZone, type District } from '../data/abuja'
import type { BinRecord } from '../data/binStore'
import { areaSqm, pointInPolygon, polygonsOverlap, selfIntersects, type LatLng } from '../lib/geo'

/* ---------- Draft state for a shape being drawn or edited (with undo) ---------- */
export function useAreaDraft(initial: LatLng[] | null = null) {
  const [points, setPoints] = useState<LatLng[]>(initial ?? [])
  const [closed, setClosed] = useState(!!initial && initial.length >= 3)
  const [history, setHistory] = useState<{ points: LatLng[]; closed: boolean }[]>([])
  const snapshot = () => setHistory((h) => [...h.slice(-49), { points, closed }])

  return {
    points,
    closed,
    canUndo: history.length > 0,
    add: (p: LatLng) => {
      snapshot()
      setPoints([...points, p])
    },
    close: () => {
      if (points.length < 3) return
      snapshot()
      setClosed(true)
    },
    startDrag: snapshot,
    move: (i: number, p: LatLng) => setPoints((ps) => ps.map((q, j) => (j === i ? p : q))),
    insertAfter: (i: number, p: LatLng) => {
      snapshot()
      setPoints([...points.slice(0, i + 1), p, ...points.slice(i + 1)])
    },
    undo: () => {
      const last = history[history.length - 1]
      if (!last) return
      setHistory(history.slice(0, -1))
      setPoints(last.points)
      setClosed(last.closed)
    },
    clear: () => {
      snapshot()
      setPoints([])
      setClosed(false)
    },
  }
}
export type AreaDraft = ReturnType<typeof useAreaDraft>

/* ---------- Checks: overlap, crossing edges, size, bins inside, inside the home zone ---------- */
export function useAreaChecks(points: LatLng[], closed: boolean, collectors: CollectorRecord[], bins: BinRecord[], excludeId?: string, zone?: District | null) {
  return useMemo(() => {
    const isPolygon = points.length >= 3
    const others = collectors.filter((c) => c.id !== excludeId)
    const overlaps = isPolygon ? others.filter((c) => polygonsOverlap(points, c.area)) : []
    const crosses = isPolygon && selfIntersects(points)
    const sizeHa = isPolygon ? areaSqm(points) / 10_000 : 0
    const tooSmall = isPolygon && sizeHa < 0.5
    const inside = isPolygon ? bins.filter((b) => pointInPolygon(b.position, points)) : []
    // Collectors work in the zone they live in, so the route must stay inside it
    const outsideZone = !!zone && points.length > 0 && !routeInZone(points, zone)
    return { isPolygon, overlaps, crosses, sizeHa, tooSmall, inside, outsideZone, zone: zone ?? null, valid: closed && isPolygon && !overlaps.length && !crosses && !tooSmall && !outsideZone }
  }, [points, closed, collectors, bins, excludeId, zone])
}
export type AreaChecks = ReturnType<typeof useAreaChecks>

/* ---------- Map ---------- */
function ClickToAdd({ onAdd, enabled }: { onAdd: (p: LatLng) => void; enabled: boolean }) {
  useMapEvents({
    click(e) {
      if (enabled) onAdd([e.latlng.lat, e.latlng.lng])
    },
  })
  return null
}

const vertexIcon = (first: boolean) =>
  L.divIcon({
    className: '',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    html: `<span style="display:block;width:16px;height:16px;border-radius:999px;background:${first ? '#D34E15' : '#fff'};border:3px solid ${first ? '#fff' : '#063B19'};box-shadow:0 1px 4px rgb(0 0 0/.35);cursor:grab"></span>`,
  })
const midIcon = L.divIcon({
  className: '',
  iconSize: [12, 12],
  iconAnchor: [6, 6],
  html: '<span title="Add a corner here" style="display:block;width:12px;height:12px;border-radius:999px;background:#fff;border:2px solid #D34E15;opacity:.85;cursor:copy"></span>',
})

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

export function RouteAreaMap({
  mode,
  draft,
  checks,
  viewArea,
  collectors,
  bins,
  selfId,
  className,
}: {
  mode: 'draw' | 'view'
  draft?: AreaDraft
  checks?: AreaChecks
  viewArea?: LatLng[]
  collectors: CollectorRecord[]
  bins: BinRecord[]
  selfId?: string
  className?: string
}) {
  const focus = viewArea ?? (draft && draft.points.length >= 3 ? draft.points : null)
  const zone = checks?.zone ?? null
  // Frame the collector's area when there is one; otherwise their whole zone (or Garki)
  const [bounds] = useState(() => (focus ? L.latLngBounds(focus).pad(0.35) : zone ? L.latLngBounds(zoneBoundary(zone)).pad(0.08) : null))
  const drawing = mode === 'draw' && draft && !draft.closed
  const insideIds = useMemo(() => new Set(checks?.inside.map((b) => b.id)), [checks])
  const badShape = !!checks && (checks.overlaps.length > 0 || checks.crosses || checks.outsideZone)
  const shapeColor = badShape ? '#b42335' : '#D34E15'

  return (
    <div className={cx('relative overflow-hidden rounded-[18px]', drawing && 'swas-drawing', className)}>
      <MapContainer
        {...(bounds ? { bounds } : { center: GARKI_CENTER, zoom: 15 })}
        className="absolute inset-0"
        doubleClickZoom={false}
        scrollWheelZoom={mode === 'draw'}
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTR} maxZoom={19} />
        {mode === 'draw' && draft && <ClickToAdd onAdd={draft.add} enabled={!draft.closed} />}

        {/* The collector's home zone: routes must stay inside this outline */}
        {mode === 'draw' && zone && (
          <Polygon
            positions={zoneBoundary(zone)}
            interactive={false}
            pathOptions={{ color: checks?.outsideZone ? '#b42335' : '#063B19', weight: 2, opacity: 0.8, dashArray: '8 6', fill: false }}
          >
            <Tooltip permanent direction="top" className="swas-map-label swas-map-label--area">
              {zone.name} zone
            </Tooltip>
          </Polygon>
        )}

        {/* Other collectors' areas: faint; red when the draft overlaps them */}
        {collectors
          .filter((c) => c.id !== selfId)
          .map((c) => {
            const hit = checks?.overlaps.some((o) => o.id === c.id)
            return (
              <Polygon
                key={c.id}
                positions={c.area}
                interactive={mode === 'view'}
                pathOptions={{
                  color: hit ? '#b42335' : '#063B19',
                  weight: hit ? 2 : 1,
                  opacity: hit ? 0.9 : 0.4,
                  fillColor: hit ? '#b42335' : '#063B19',
                  fillOpacity: hit ? 0.18 : 0.04,
                  dashArray: hit ? undefined : '4 4',
                }}
              >
                {mode === 'view' && (
                  <Tooltip sticky className="swas-tip">
                    <div className="text-[12px] font-semibold">{c.name}</div>
                  </Tooltip>
                )}
              </Polygon>
            )
          })}

        {/* View mode: this collector's area */}
        {mode === 'view' && viewArea && (
          <Polygon positions={viewArea} interactive={false} pathOptions={{ color: '#063B19', weight: 2.5, fillColor: '#063B19', fillOpacity: 0.1 }} />
        )}

        {/* Bins */}
        {bins.map((b) => {
          if (mode === 'view') {
            const mine = b.collectorId === selfId
            const hex = b.status === 'new' ? '#2457c5' : statusMeta[b.status].hex
            return (
              <CircleMarker
                key={b.id}
                center={b.position}
                radius={mine ? 5.5 : 3}
                interactive={mine}
                pathOptions={{ color: '#fff', weight: mine ? 2 : 1, fillColor: mine ? hex : '#7c847f', fillOpacity: mine ? 1 : 0.45 }}
              >
                {mine && (
                  <Tooltip direction="top" offset={[0, -6]} className="swas-tip">
                    <div className="text-[12px] font-semibold">{b.id}</div>
                    <div className="text-[11px] text-ink-2">{b.property}</div>
                    <div className="mt-1 text-[11px] font-semibold">{b.status === 'new' ? 'New' : statusMeta[b.status].label}</div>
                  </Tooltip>
                )}
              </CircleMarker>
            )
          }
          const isIn = insideIds.has(b.id)
          const other = isIn && b.collectorId && b.collectorId !== selfId
          return (
            <CircleMarker
              key={b.id}
              center={b.position}
              radius={isIn ? 5 : 3.5}
              interactive={isIn}
              pathOptions={{ color: '#fff', weight: 1.5, fillColor: isIn ? (other ? '#a16207' : '#1d8a4a') : '#7c847f', fillOpacity: isIn ? 1 : 0.55 }}
            >
              {isIn && (
                <Tooltip direction="top" offset={[0, -5]} className="swas-tip">
                  <div className="text-[12px] font-semibold">{b.id}</div>
                  <div className="text-[11px] text-ink-2">{b.property}</div>
                </Tooltip>
              )}
            </CircleMarker>
          )
        })}

        {/* Draw mode: the shape, its corners and midpoint handles */}
        {mode === 'draw' && draft && (
          <>
            {draft.closed && draft.points.length >= 3 ? (
              <Polygon positions={draft.points} interactive={false} pathOptions={{ color: shapeColor, weight: 2.5, fillColor: shapeColor, fillOpacity: 0.14 }} />
            ) : (
              draft.points.length > 1 && <Polyline positions={draft.points} interactive={false} pathOptions={{ color: '#D34E15', weight: 2.5, dashArray: '6 5' }} />
            )}
            {draft.closed &&
              draft.points.map((p, i) => {
                const q = draft.points[(i + 1) % draft.points.length]
                return (
                  <Marker
                    key={`m${i}`}
                    position={[(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]}
                    icon={midIcon}
                    eventHandlers={{ click: () => draft.insertAfter(i, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) }}
                  />
                )
              })}
            {draft.points.map((p, i) => (
              <Marker
                key={i}
                position={p}
                icon={vertexIcon(i === 0)}
                draggable
                eventHandlers={{
                  click: () => {
                    if (i === 0 && !draft.closed) draft.close()
                  },
                  dragstart: draft.startDrag,
                  drag: (e) => {
                    const ll = (e.target as L.Marker).getLatLng()
                    draft.move(i, [ll.lat, ll.lng])
                  },
                }}
              />
            ))}
          </>
        )}
      </MapContainer>

      {mode === 'draw' && draft && draft.points.length === 0 && (
        <div className="pointer-events-none absolute top-4 left-1/2 z-[500] flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink/85 px-4 py-2 text-[13px] font-medium whitespace-nowrap text-white shadow-lg">
          <MousePointerClick className="size-4" />
          Click on the map to start drawing
        </div>
      )}
    </div>
  )
}

/* ---------- Side-panel messages for a drawn shape ---------- */
export function AreaMessages({ checks, closed }: { checks: AreaChecks; closed: boolean }) {
  const box = 'flex items-start gap-3 rounded-card p-4 text-[13px]'
  return (
    <>
      {checks.overlaps.length > 0 && (
        <div className={cx(box, 'bg-bad-50')}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
          <p>
            <span className="font-semibold">Overlaps {checks.overlaps.map((o) => o.name).join(', ')}.</span> Route areas can’t overlap. Move the points so the shape stays outside the red area.
          </p>
        </div>
      )}
      {checks.outsideZone && checks.zone && (
        <div className={cx(box, 'bg-bad-50')}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
          <p>
            <span className="font-semibold">Goes outside {checks.zone.name}.</span> Collectors work in the zone they live in, so keep every corner inside the dashed {checks.zone.name} outline.
          </p>
        </div>
      )}
      {checks.crosses && (
        <div className={cx(box, 'bg-bad-50')}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
          <p>
            <span className="font-semibold">The edges cross each other.</span> Drag a point so the outline doesn’t fold over itself.
          </p>
        </div>
      )}
      {checks.tooSmall && !checks.overlaps.length && !checks.crosses && (
        <div className={cx(box, 'bg-warn-50')}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
          <p>This area is very small (under 0.5 ha). Make it bigger to cover the collector’s streets.</p>
        </div>
      )}
      {checks.valid && (
        <div className={cx(box, 'bg-good-50')}>
          <Check className="mt-0.5 size-4 shrink-0 text-good" strokeWidth={2.5} />
          <p>
            <span className="font-semibold">Looks good.</span> {checks.zone ? `Inside ${checks.zone.name}, no` : 'No'} overlap with other route areas.
          </p>
        </div>
      )}
      {!closed && checks.isPolygon && <p className="px-1 text-[13px] text-ink-2">Click the orange first point to close the shape when you’re done.</p>}
    </>
  )
}

/* ---------- Full editor: map card + side panel (used by New collector and Redraw) ---------- */
export function AreaEditor({
  title,
  draft,
  checks,
  collectors,
  bins,
  selfId,
  side,
}: {
  title: string
  draft: AreaDraft
  checks: AreaChecks
  collectors: CollectorRecord[]
  bins: BinRecord[]
  selfId?: string
  side?: React.ReactNode
}) {
  const zone = checks.isPolygon ? zoneForArea(draft.points, checks.zone?.id) : null
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <Card className="relative overflow-hidden p-0 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-4">
          <div>
            <h2 className="text-[17px] font-semibold">{title}</h2>
            <p className="mt-0.5 text-[13px] text-ink-2">
              {draft.closed
                ? 'Drag the corners to adjust. Click a small orange dot on an edge to add a corner.'
                : 'Click the map to add corners. Click the orange first point to close the shape.'}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" className="h-9 px-3.5" onClick={draft.undo} disabled={!draft.canUndo}>
              <Undo2 className="size-4" />
              Undo
            </Button>
            <Button variant="ghost" className="h-9 px-3.5" onClick={draft.clear} disabled={!draft.points.length}>
              <Trash2 className="size-4" />
              Start over
            </Button>
          </div>
        </div>
        <RouteAreaMap mode="draw" draft={draft} checks={checks} collectors={collectors} bins={bins} selfId={selfId} className="mx-2 mb-2 h-[520px]" />
      </Card>

      <div className="flex flex-col gap-4 lg:col-span-4">
        <Card className="p-5">
          <p className="text-[12px] font-medium text-ink-2">This area</p>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            {[
              ['Size', checks.isPolygon ? `${checks.sizeHa.toFixed(1)} ha` : '–'],
              ['Bins inside', checks.isPolygon ? String(checks.inside.length) : '–'],
              ['Zone', checks.zone?.name ?? '–'],
              ['Area', zone ? zone.name : '–'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-sunken p-3">
                <dt className="text-[12px] text-ink-2">{k}</dt>
                <dd className="mt-0.5 truncate text-[18px] font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-3 text-[12px] text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-good" />
              {selfId ? 'Unassigned or theirs' : 'Unassigned bin'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-warn" />
              Assigned to someone else
            </span>
          </div>
        </Card>
        <AreaMessages checks={checks} closed={draft.closed} />
        {side}
      </div>
    </div>
  )
}
