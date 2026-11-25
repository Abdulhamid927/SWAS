import { useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import { Link, useNavigate } from 'react-router'
import { MapContainer, TileLayer, CircleMarker, Polygon, Circle, Marker, Tooltip, useMap } from 'react-leaflet'
import { MousePointerClick, Construction, RotateCcw, Maximize2, Minimize2 } from 'lucide-react'
import { OpenButton, Avatar, statusMeta, cx } from './ui'
import { bins, zones as areas, type BinStatus } from '../data/sample'
import { useCollectors } from '../data/collectorStore'
import { useOverviewFilter } from '../data/overviewFilter'
import { lgas, districtsIn, getLga, getDistrict, isLive, districtOfArea, areaName } from '../data/abuja'
import type { LatLng } from '../lib/geo'

/* Where the map is looking: LGA → zone → area ('all' = not chosen) */
export interface MapSel {
  lga: string
  zone: string
  area: string
}
export const ALL_ABUJA: MapSel = { lga: 'all', zone: 'all', area: 'all' }
const selForArea = (areaId: string): MapSel => {
  const d = districtOfArea(areaId)
  return d ? { lga: d.lgaId, zone: d.id, area: areaId } : ALL_ABUJA
}
export const selToQuery = (s: MapSel) => new URLSearchParams(Object.entries(s).filter(([, v]) => v !== 'all')).toString()

type Filter = 'all' | BinStatus
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All bins' },
  { value: 'collected', label: 'Collected' },
  { value: 'pending', label: 'Pending' },
  { value: 'missed', label: 'Missed' },
  { value: 'unverified', label: 'GPS unverified' },
]

const pickerCls =
  'h-9 min-w-0 max-w-full rounded-full border border-transparent bg-sunken pr-8 max-sm:flex-1 max-sm:basis-[40%] pl-3.5 text-[13px] font-semibold text-ink outline-none transition-colors hover:bg-[#eceee9] focus:border-brand/30 focus:bg-surface disabled:opacity-40 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23545c57%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:14px] bg-[right_10px_center] bg-no-repeat'

/* Map label that can be clicked (LGA, zone, area names) */
const label = (title: string, sub: string, tone: 'lga' | 'live' | 'off' | 'area') =>
  L.divIcon({ className: 'swas-map-label-wrap', iconSize: [0, 0], html: `<span class="swas-map-label swas-map-label--${tone}"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>` })

/* Re-frame the map whenever the selection changes */
/* Tell Leaflet when the map box changes size (entering/leaving full screen) */
function Resize({ k }: { k: string }) {
  const map = useMap()
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 60)
    return () => clearTimeout(t)
  }, [k, map])
  return null
}

function FitTo({ bounds, k }: { bounds: L.LatLngBounds; k: string }) {
  const map = useMap()
  useEffect(() => {
    map.flyToBounds(bounds, { duration: 0.7, maxZoom: 17 })
  }, [k]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/*
  Live map for all of Abuja (FCT). Nothing operational is drawn until an
  LGA (or zone, or area) is chosen; then it shows today's bin statuses
  and collectors' route areas inside that choice.
  Prototype: OpenStreetMap tiles, desaturated in CSS. Google Maps later.
*/
export function LiveMap({ full = false, initial }: { full?: boolean; initial?: MapSel }) {
  const collectors = useCollectors()
  const navigate = useNavigate()
  const { period, zoneId } = useOverviewFilter()
  const [sel, setSel] = useState<MapSel>(() => initial ?? (zoneId !== 'all' ? selForArea(zoneId) : ALL_ABUJA))
  const [filter, setFilter] = useState<Filter>('all')
  const [showRoutes, setShowRoutes] = useState(true)

  // Full-screen view (map page only). The map card covers the whole window
  // (works everywhere), and the browser's own full screen is requested too
  // where allowed, hiding the browser bars. Esc exits either way.
  const [isFs, setIsFs] = useState(false)
  useEffect(() => {
    if (!isFs) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsFs(false)
    // Leaving the browser's full screen (Esc or F11) also closes the expanded map
    const onChange = () => !document.fullscreenElement && setIsFs(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onChange)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onChange)
      document.body.style.overflow = ''
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [isFs])
  const toggleFs = () => {
    if (!isFs) document.documentElement.requestFullscreen?.().catch(() => {})
    setIsFs((v) => !v)
  }

  // On the Overview, follow its area filter
  useEffect(() => {
    if (full) return
    if (zoneId !== 'all') setSel(selForArea(zoneId))
    else setSel((s) => (s.area !== 'all' ? { ...s, area: 'all' } : s))
  }, [zoneId, full])

  const lga = getLga(sel.lga)
  const zone = getDistrict(sel.zone)
  const scoped = sel.lga !== 'all'
  // Areas in view decide which bins and collectors are drawn
  const areaIds = useMemo(
    () => (sel.area !== 'all' ? [sel.area] : zone ? zone.areaIds : lga ? districtsIn(lga.id).flatMap((d) => d.areaIds) : []),
    [sel.area, zone, lga],
  )
  const inView = useMemo(() => bins.filter((b) => areaIds.includes(b.zoneId)), [areaIds])
  const routes = useMemo(() => collectors.filter((c) => areaIds.includes(c.zoneId)), [collectors, areaIds])
  const onDuty = routes.filter((c) => c.onDuty)
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: inView.length, collected: 0, pending: 0, missed: 0, unverified: 0 }
    inView.forEach((b) => c[b.status]++)
    return c
  }, [inView])
  const visible = filter === 'all' ? inView : inView.filter((b) => b.status === filter)

  // What to frame
  const bounds = useMemo(() => {
    const pts: LatLng[] = routes.length ? routes.flatMap((c) => c.area) : inView.map((b) => b.position)
    if (zone && pts.length) return L.latLngBounds(pts).pad(0.12)
    if (zone) return L.latLng(zone.center).toBounds(zone.radius * 2.6)
    if (lga) return L.latLngBounds(lga.boundary).pad(0.04)
    return L.latLngBounds(lgas.flatMap((l) => l.boundary)).pad(0.02)
  }, [zone, lga, routes, inView])

  const title = sel.area !== 'all' ? `${areaName(sel.area)}, ${zone?.name}` : zone ? zone.name : lga ? lga.name : 'Abuja (FCT)'
  const lgaLive = (id: string) => districtsIn(id).filter(isLive).length
  const choose = (next: Partial<MapSel>) => {
    setFilter('all')
    setSel((s) => {
      if (next.lga !== undefined) return { lga: next.lga, zone: 'all', area: 'all' }
      if (next.zone !== undefined) return { ...s, zone: next.zone, area: 'all' }
      return { ...s, ...next }
    })
  }

  // Message over the map when there's nothing operational to show
  const notice =
    !scoped ? { icon: MousePointerClick, title: 'Choose an LGA', text: 'Pick an LGA above or click one on the map to see bins and collectors’ routes.' }
    : zone && !isLive(zone) ? { icon: Construction, title: `${zone.name} isn’t live yet`, text: 'No bins or collectors are registered in this zone. Only Garki is live in the pilot.' }
    : !zone && lga && !lgaLive(lga.id) ? { icon: Construction, title: `No live zones in ${lga.short} yet`, text: 'Its zones are shown on the map. They go live when bins and collectors are registered.' }
    : null

  return (
    <section className={cx('swas-map-card flex flex-col overflow-hidden bg-surface p-0', isFs ? 'fixed inset-0 z-[1500]' : 'relative h-full min-h-[520px] rounded-card shadow-card')}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
            Live map · {title}
            {inView.length > 0 && <span className="relative inline-flex size-2 rounded-full bg-good text-good live-dot" aria-hidden />}
            {period !== 'today' && inView.length > 0 && (
              <span className="rounded-full bg-info-50 px-2 py-0.5 text-[11px] font-semibold text-info" title="The live map always shows today, whatever period is selected">
                Always today
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">{scoped ? 'Bins and their status today, with collectors’ route areas' : 'All six Area Councils. Choose one to see what’s happening there.'}</p>
        </div>
        <div className="flex items-center gap-3">
          {routes.length > 0 && (
            <Link to="/collectors" className="hidden items-center gap-2 rounded-full pr-2 transition-colors hover:bg-sunken sm:flex" title={onDuty.map((c) => c.name).join(', ')}>
              <div className="flex -space-x-2">
                {onDuty.slice(0, 4).map((c, i) => (
                  <Avatar key={c.id} initials={c.initials} index={i} size={30} ring />
                ))}
                {onDuty.length > 4 && <span className="grid size-[30px] place-items-center rounded-full bg-brand text-[11px] font-bold text-white ring-2 ring-white">+{onDuty.length - 4}</span>}
              </div>
              <span className="text-[12px] leading-tight text-ink-2">
                <span className="block font-semibold text-ink">{onDuty.length} of {routes.length}</span>
                on duty
              </span>
            </Link>
          )}
          {!full && <OpenButton label="Open full map" to={`/live-map${selToQuery(sel) ? `?${selToQuery(sel)}` : ''}`} />}
          {full && (
            <button
              type="button"
              onClick={toggleFs}
              title={isFs ? 'Exit full screen (Esc)' : 'Full screen'}
              aria-pressed={isFs}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[13px] font-semibold text-ink transition-colors hover:bg-sunken"
            >
              {isFs ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              {isFs ? 'Exit full screen' : 'Full screen'}
            </button>
          )}
        </div>
      </div>

      {/* LGA → zone → area */}
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <select aria-label="LGA" className={pickerCls} value={sel.lga} onChange={(e) => choose({ lga: e.target.value })}>
          <option value="all">All of Abuja (FCT)</option>
          {lgas.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {lgaLive(l.id) ? ' · live' : ''}
            </option>
          ))}
        </select>
        <select aria-label="Zone" className={pickerCls} value={sel.zone} disabled={!scoped} onChange={(e) => choose({ zone: e.target.value })}>
          <option value="all">{scoped ? 'All zones' : 'Zone'}</option>
          {lga &&
            districtsIn(lga.id).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {isLive(d) ? '' : ' · not live'}
              </option>
            ))}
        </select>
        {zone && zone.areaIds.length > 0 && (
          <select aria-label="Area" className={pickerCls} value={sel.area} onChange={(e) => choose({ area: e.target.value })}>
            <option value="all">All areas</option>
            {zone.areaIds.map((a) => (
              <option key={a} value={a}>{areaName(a)}</option>
            ))}
          </select>
        )}
        {scoped && (
          <button type="button" onClick={() => choose({ lga: 'all' })} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
            <RotateCcw className="size-3.5" />
            All Abuja
          </button>
        )}
      </div>

      {/* Status pills and route toggle, once something operational is in view */}
      {inView.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
          {filters.map((f) => {
            const active = filter === f.value
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                aria-pressed={active}
                className={cx('inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors', active ? 'border-brand bg-brand text-white' : 'border-line text-ink-2 hover:border-ink-3 hover:text-ink')}
              >
                {f.value !== 'all' && <span className={cx('size-2 rounded-full', statusMeta[f.value].dot, active && 'ring-2 ring-white/70')} />}
                {f.label}
                <span className={cx('tabular-nums', active ? 'text-white/70' : 'text-ink-3')}>{counts[f.value]}</span>
              </button>
            )
          })}
          <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink-2">
            <span className={cx('relative h-5 w-9 rounded-full transition-colors', showRoutes ? 'bg-brand' : 'bg-line')} aria-hidden>
              <span className={cx('absolute top-0.5 size-4 rounded-full bg-white shadow transition-all', showRoutes ? 'left-[18px]' : 'left-0.5')} />
            </span>
            <input type="checkbox" className="sr-only" checked={showRoutes} onChange={(e) => setShowRoutes(e.target.checked)} />
            Route areas
          </label>
        </div>
      )}

      <div className="relative mx-2 mb-2 min-h-[340px] flex-1 overflow-hidden rounded-[18px]">
        <MapContainer bounds={bounds} scrollWheelZoom={full} className="absolute inset-0" attributionControl>
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
          <FitTo bounds={bounds} k={`${sel.lga}/${sel.zone}/${sel.area}`} />
          <Resize k={String(isFs)} />

          {/* LGA boundaries: clickable at the top level, faint once one is chosen */}
          {lgas.map((l) => {
            const current = l.id === sel.lga
            if (zone && !current) return null
            return (
              <Polygon
                key={`${l.id}-${current}-${scoped}`}
                positions={l.boundary}
                interactive={!current}
                eventHandlers={{ click: () => choose({ lga: l.id }) }}
                pathOptions={{ color: '#063B19', weight: current ? 2 : 1.2, opacity: current ? 0.7 : scoped ? 0.25 : 0.6, fillColor: '#063B19', fillOpacity: current ? 0 : scoped ? 0.02 : 0.06, dashArray: current ? '7 5' : undefined }}
              />
            )
          })}
          {!scoped && lgas.map((l) => <Marker key={`lbl-${l.id}`} position={l.center} icon={label(l.short, lgaLive(l.id) ? `${lgaLive(l.id)} live zone` : 'Not live yet', 'lga')} eventHandlers={{ click: () => choose({ lga: l.id }) }} />)}

          {/* Zones of the chosen LGA */}
          {lga &&
            !zone &&
            districtsIn(lga.id).map((d) => (
              <Circle
                key={d.id}
                center={d.center}
                radius={d.radius}
                eventHandlers={{ click: () => choose({ zone: d.id }) }}
                pathOptions={isLive(d) ? { color: '#063B19', weight: 1.5, fillColor: '#063B19', fillOpacity: 0.07 } : { color: '#8a9190', weight: 1.2, dashArray: '4 4', fillColor: '#8a9190', fillOpacity: 0.06 }}
              />
            ))}
          {lga &&
            !zone &&
            districtsIn(lga.id).map((d) => (
              <Marker
                key={`zl-${d.id}`}
                position={isLive(d) ? [d.center[0] + d.radius / 111_000 + 0.003, d.center[1]] : d.center}
                icon={label(d.name, isLive(d) ? 'Live' : '', isLive(d) ? 'live' : 'off')}
                eventHandlers={{ click: () => choose({ zone: d.id }) }}
              />
            ))}
          {zone && !isLive(zone) && <Circle center={zone.center} radius={zone.radius} pathOptions={{ color: '#8a9190', weight: 1.5, dashArray: '4 4', fillColor: '#8a9190', fillOpacity: 0.08 }} />}

          {/* Areas of the chosen zone */}
          {zone &&
            sel.area === 'all' &&
            zone.areaIds.map((a) => {
              const ar = areas.find((x) => x.id === a)!
              return <Marker key={`al-${a}`} position={ar.center} icon={label(ar.name, '', 'area')} eventHandlers={{ click: () => choose({ area: a }) }} />
            })}

          {/* Collectors' route areas */}
          {showRoutes &&
            routes.map((c) => (
              <Polygon key={c.id} positions={c.area} eventHandlers={{ click: () => navigate(`/collectors/${c.id}`) }} pathOptions={{ color: '#063B19', weight: 1.5, opacity: 0.55, fillColor: '#063B19', fillOpacity: 0.06, dashArray: '5 4' }}>
                <Tooltip sticky className="swas-tip">
                  <div className="text-[12px] font-semibold">{c.name}</div>
                  <div className="text-[11px] text-ink-2">{areaName(c.zoneId)} route area · click to open</div>
                </Tooltip>
              </Polygon>
            ))}

          {/* Bins, coloured by today's status */}
          {visible.map((b) => (
            <CircleMarker key={b.id} center={b.position} radius={b.status === 'missed' ? 7 : 5.5} eventHandlers={{ click: () => navigate(`/bins/${b.id}`) }} pathOptions={{ color: '#ffffff', weight: 2, fillColor: statusMeta[b.status].hex, fillOpacity: 1 }}>
              <Tooltip direction="top" offset={[0, -6]} className="swas-tip">
                <div className="text-[12px] font-semibold">{b.id}</div>
                <div className="text-[11px] text-ink-2">{b.property}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold">
                  <span className={cx('size-1.5 rounded-full', statusMeta[b.status].dot)} />
                  {statusMeta[b.status].label} · {b.wasteType}
                </div>
              </Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>

        {notice && (
          <div className="pointer-events-none absolute top-3 right-3 z-[500] flex max-w-[300px] gap-3 rounded-2xl bg-surface/95 p-3.5 shadow-card">
            <notice.icon className="mt-0.5 size-5 shrink-0 text-brand" strokeWidth={1.75} />
            <div>
              <div className="text-[13px] font-semibold">{notice.title}</div>
              <div className="text-[12px] text-ink-2">{notice.text}</div>
            </div>
          </div>
        )}
        <div className="pointer-events-none absolute right-3 bottom-6 z-[500] rounded-full bg-surface/90 px-2.5 py-1 text-[10.5px] text-ink-3">Boundaries approximate · prototype</div>
      </div>
    </section>
  )
}
