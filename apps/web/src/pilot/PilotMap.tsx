/* Map for the pilot pages: households as dots, pilot areas as outlines, collectors' phones live with today's path,
   and (on the Areas page) drawing a new area by clicking.
   - With a Google Maps key (VITE_GOOGLE_MAPS_KEY, set on the server when the dashboard is built) it uses Google Maps.
   - Without a key, or if Google refuses the key, it falls back to OpenStreetMap so the map always works. */
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { MapContainer, TileLayer, CircleMarker, Marker, Polygon, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { apiUrl, type LivePosition } from './api'
import { usePictures } from './pictures'

export const ABUJA: [number, number] = [9.0579, 7.4951]
const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined)?.trim() || ''

export interface MapPoint {
  id: string
  lat: number
  lng: number
  color: string
  label: ReactNode
  onClick?: () => void
}
export interface MapArea {
  id: string
  name: string
  polygon: [number, number][]
  highlight?: boolean
}
interface Props {
  points?: MapPoint[]
  areas?: MapArea[]
  draft?: [number, number][]
  /** One chosen spot (a new household), drawn as a pin; it doesn't move the view */
  pin?: [number, number] | null
  onMapClick?: (p: [number, number]) => void
  height?: number | string
  /** Collectors' phones right now, with the path each took today */
  live?: LivePosition[]
  /** Move the map here (change `key` to move again to the same place) */
  focus?: { at: [number, number]; zoom?: number; key: number } | null
}

export const STATUS_COLOR = { collected: '#1d8a4a', missed: '#b42335', pending: '#8a9190', none: '#2457c5' } as const
export const LIVE_COLOR = '#D34E15'
const STALE_COLOR = '#8a9190'
/** A phone that hasn't sent its position for 10 minutes is shown grey: the app is probably closed */
export const isStale = (at: string) => Date.now() - new Date(at).getTime() > 10 * 60_000
/** A round, white-ringed picture as an image URL for a Google marker (null if the picture can't be loaded) */
function roundPhoto(photoId: string, ringColor: string, size: number): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const px = size * 2
        const cv = document.createElement('canvas')
        cv.width = px
        cv.height = px
        const ctx = cv.getContext('2d')
        if (!ctx) return resolve(null)
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2)
        ctx.fill()
        ctx.save()
        ctx.beginPath()
        ctx.arc(px / 2, px / 2, px / 2 - 6, 0, Math.PI * 2)
        ctx.clip()
        const side = Math.min(img.naturalWidth, img.naturalHeight)
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px)
        ctx.restore()
        ctx.strokeStyle = ringColor
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(px / 2, px / 2, px / 2 - 1.5, 0, Math.PI * 2)
        ctx.stroke()
        resolve(cv.toDataURL('image/png'))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = apiUrl(`/photos/${encodeURIComponent(photoId)}`)
  })
}
const initials = (n: string) =>
  n
    .split(/\s+/)
    .filter((w) => !/^(demo|collector)$/i.test(w))
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?'
export function minutesAgo(at: string) {
  const m = Math.round((Date.now() - new Date(at).getTime()) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`
}
const liveLabel = (c: LivePosition) => `${c.name} (${c.code}) · position ${minutesAgo(c.at)}${c.accuracy ? ` · ±${Math.round(c.accuracy)} m` : ''}`

/* What the map fits its view to: households and areas; with neither yet, the collectors' phones */
function fitPoints(points: MapPoint[], areas: MapArea[], live: LivePosition[]): [number, number][] {
  const all: [number, number][] = [...points.map((p) => [p.lat, p.lng] as [number, number]), ...areas.flatMap((a) => a.polygon)]
  return all.length ? all : live.map((c) => [c.lat, c.lng] as [number, number])
}
/* Refit only when the set of things changes; phones count only while there's nothing else to show */
const fitKeyOf = (points: MapPoint[], areas: MapArea[], live: LivePosition[]) => `${points.length}:${areas.map((a) => a.id).join()}:${points.length || areas.length ? '' : live.map((c) => c.id).join()}`

/* ---------------- which map: Google if a key works, else OpenStreetMap ---------------- */
let googleFailed = false
const failListeners = new Set<() => void>()
function markGoogleFailed() {
  if (googleFailed) return
  googleFailed = true
  failListeners.forEach((l) => l())
}
const useGoogleFailed = () =>
  useSyncExternalStore(
    (l) => {
      failListeners.add(l)
      return () => failListeners.delete(l)
    },
    () => googleFailed,
  )
/** Which map the dashboard is showing, for a small credit line */
export function useMapProvider(): 'google' | 'osm' {
  const failed = useGoogleFailed()
  return GOOGLE_KEY && !failed ? 'google' : 'osm'
}

export function PilotMap(props: Props) {
  return useMapProvider() === 'google' ? <GooglePilotMap {...props} /> : <LeafletPilotMap {...props} />
}

/* ======================= Google Maps ======================= */
/* eslint-disable @typescript-eslint/no-explicit-any -- Google's map objects come from their script, with no types installed */
let loading: Promise<any> | null = null
function loadGoogle(): Promise<any> {
  const w = window as any
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps)
  loading ??= new Promise((resolve, reject) => {
    // Google calls this when the key is wrong, not allowed on this address, or billing is off
    w.gm_authFailure = () => markGoogleFailed()
    w.__swasMapsReady = async () => {
      try {
        await w.google.maps.importLibrary('maps')
        await w.google.maps.importLibrary('marker')
        resolve(w.google.maps)
      } catch (e) {
        reject(e)
      }
    }
    const s = document.createElement('script')
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_KEY)}&v=weekly&loading=async&callback=__swasMapsReady`
    s.async = true
    s.onerror = () => {
      loading = null
      reject(new Error('Google Maps could not load'))
    }
    document.head.appendChild(s)
  })
  return loading
}

function GooglePilotMap({ points = [], areas = [], draft, pin, onMapClick, height = 420, live = [], focus }: Props) {
  const pics = usePictures()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<any>(null)
  const drawn = useRef<any[]>([])
  const [g, setG] = useState<any>(null)

  useEffect(() => {
    let alive = true
    loadGoogle()
      .then((maps) => alive && setG(maps))
      .catch(() => markGoogleFailed())
    return () => {
      alive = false
    }
  }, [])

  // Create the map once
  useEffect(() => {
    if (!g || !box.current || map.current) return
    map.current = new g.Map(box.current, {
      center: { lat: ABUJA[0], lng: ABUJA[1] },
      zoom: 12,
      mapTypeControl: true,
      mapTypeControlOptions: { mapTypeIds: ['roadmap', 'hybrid'] },
      streetViewControl: false,
      fullscreenControl: true,
      clickableIcons: false,
      gestureHandling: 'cooperative',
    })
  }, [g])

  // Move to a chosen place when asked
  useEffect(() => {
    const m = map.current
    if (!g || !m || !focus) return
    m.panTo({ lat: focus.at[0], lng: focus.at[1] })
    m.setZoom(focus.zoom ?? Math.max(m.getZoom() ?? 12, 16))
  }, [g, focus?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  // Fit to everything once there is something to show, and when the set of things changes
  const fitKey = fitKeyOf(points, areas, live)
  useEffect(() => {
    const m = map.current
    if (!g || !m) return
    const all = fitPoints(points, areas, live)
    if (!all.length) return
    if (all.length === 1) {
      m.setCenter({ lat: all[0][0], lng: all[0][1] })
      m.setZoom(17)
      return
    }
    const b = new g.LatLngBounds()
    all.forEach(([lat, lng]) => b.extend({ lat, lng }))
    m.fitBounds(b, 36)
    g.event.addListenerOnce(m, 'idle', () => m.getZoom() > 17 && m.setZoom(17))
  }, [g, fitKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Drawing an area: clicks add corners
  useEffect(() => {
    const m = map.current
    if (!g || !m || !onMapClick) return
    m.setOptions({ draggableCursor: 'crosshair' })
    const l = m.addListener('click', (e: any) => onMapClick([Number(e.latLng.lat().toFixed(6)), Number(e.latLng.lng().toFixed(6))]))
    return () => {
      l.remove()
      m.setOptions({ draggableCursor: null })
    }
  })

  // Redraw areas, households and collectors whenever the data changes (100-odd shapes: cheap)
  useEffect(() => {
    const m = map.current
    if (!g || !m) return
    drawn.current.forEach((o) => o.setMap(null))
    drawn.current = []
    const add = (o: any) => {
      drawn.current.push(o)
      return o
    }
    for (const a of areas) {
      add(
        new g.Polygon({
          map: m,
          paths: a.polygon.map(([lat, lng]) => ({ lat, lng })),
          strokeColor: '#063B19',
          strokeWeight: a.highlight ? 3 : 2,
          fillColor: '#063B19',
          fillOpacity: a.highlight ? 0.14 : 0.06,
          clickable: false,
        }),
      )
    }
    for (const p of points) {
      const mk = add(
        new g.Marker({
          map: m,
          position: { lat: p.lat, lng: p.lng },
          title: typeof p.label === 'string' ? p.label : undefined,
          icon: { path: g.SymbolPath.CIRCLE, scale: 7, fillColor: p.color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
          cursor: p.onClick ? 'pointer' : 'default',
        }),
      )
      if (p.onClick) mk.addListener('click', p.onClick)
    }
    if (draft?.length) {
      add(new g.Polyline({ map: m, path: (draft.length > 2 ? [...draft, draft[0]] : draft).map(([lat, lng]) => ({ lat, lng })), strokeColor: LIVE_COLOR, strokeWeight: 3, clickable: false }))
      draft.forEach(([lat, lng]) => add(new g.Marker({ map: m, position: { lat, lng }, clickable: false, icon: { path: g.SymbolPath.CIRCLE, scale: 5, fillColor: LIVE_COLOR, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 } })))
    }
    if (pin) add(new g.Marker({ map: m, position: { lat: pin[0], lng: pin[1] }, clickable: false, zIndex: 2000, icon: { path: g.SymbolPath.CIRCLE, scale: 11, fillColor: LIVE_COLOR, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 4 } }))
    for (const c of live) {
      const color = isStale(c.at) ? STALE_COLOR : LIVE_COLOR
      if (c.trail.length > 1) add(new g.Polyline({ map: m, path: c.trail.map(([lat, lng]) => ({ lat, lng })), strokeColor: color, strokeOpacity: 0.65, strokeWeight: 3, clickable: false }))
      const mk = new g.Marker({
          map: m,
          position: { lat: c.lat, lng: c.lng },
          title: liveLabel(c),
          zIndex: 1000,
          label: { text: initials(c.name), color: '#fff', fontSize: '11px', fontWeight: '700' },
          icon: { path: g.SymbolPath.CIRCLE, scale: 13, fillColor: color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 },
        })
      add(mk)
      const photo = pics.collector[c.id]
      if (photo)
        void roundPhoto(photo, color, 30).then((url) => {
          if (!url) return
          mk.setLabel(null)
          mk.setIcon({ url, scaledSize: new g.Size(30, 30), anchor: new g.Point(15, 15) })
        })
    }
  })

  // Tidy up when the page closes
  useEffect(
    () => () => {
      drawn.current.forEach((o) => o.setMap(null))
      drawn.current = []
    },
    [],
  )

  return (
    <div className="relative isolate z-0 overflow-hidden rounded-[18px] bg-sunken" style={{ height }}>
      <div ref={box} className="h-full w-full" />
      {!g && <div className="absolute inset-0 grid place-items-center text-[13px] text-ink-2">Loading Google Maps…</div>}
    </div>
  )
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ======================= OpenStreetMap (Leaflet) ======================= */
/* Fit the view to everything on the map once there is something to show */
function FitTo({ points, fitKey }: { points: [number, number][]; fitKey: string }) {
  const map = useMap()
  useEffect(() => {
    if (!points.length) return
    if (points.length === 1) map.setView(points[0], 17)
    else map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 17 })
    // Only refit when the set of things changes, not on every render
  }, [fitKey]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function ClickCapture({ onClick }: { onClick: (p: [number, number]) => void }) {
  useMapEvents({ click: (e) => onClick([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]) })
  return null
}

const liveIcon = (c: LivePosition, photo?: string) =>
  L.divIcon({
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<span style="display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:${isStale(c.at) ? STALE_COLOR : LIVE_COLOR};color:#fff;font:700 11px 'Urbanist Variable',sans-serif;border:3px solid #fff;box-shadow:0 2px 6px rgb(0 0 0/.3);overflow:hidden;box-sizing:border-box">${initials(c.name)}${photo ? `<img src="${apiUrl(`/photos/${encodeURIComponent(photo)}`).replace(/"/g, '&quot;')}" alt="" onerror="this.remove()" style="grid-area:1/1;width:100%;height:100%;object-fit:cover;border-radius:50%">` : ''}</span>`,
  })

function LeafletPilotMap({ points = [], areas = [], draft, pin, onMapClick, height = 420, live = [], focus }: Props) {
  const pics = usePictures()
  const all = fitPoints(points, areas, live)
  const fitKey = fitKeyOf(points, areas, live)
  return (
    <div className="isolate z-0 overflow-hidden rounded-[18px]" style={{ height }}>
      <MapContainer center={ABUJA} zoom={12} scrollWheelZoom className={onMapClick ? 'h-full w-full cursor-crosshair' : 'h-full w-full'}>
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
        <FitTo points={all} fitKey={fitKey} />
        {focus && <FocusOn focus={focus} />}
        {areas.map((a) => (
          <Polygon key={a.id} positions={a.polygon} pathOptions={{ color: '#063B19', weight: a.highlight ? 3 : 2, fillColor: '#063B19', fillOpacity: a.highlight ? 0.14 : 0.06, dashArray: a.highlight ? undefined : '6 4' }}>
            <Tooltip sticky>{a.name}</Tooltip>
          </Polygon>
        ))}
        {points.map((p) => (
          <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: p.color, fillOpacity: 1 }} eventHandlers={p.onClick ? { click: p.onClick } : undefined}>
            <Tooltip>{p.label}</Tooltip>
          </CircleMarker>
        ))}
        {pin && <CircleMarker center={pin} radius={11} pathOptions={{ color: '#fff', weight: 4, fillColor: LIVE_COLOR, fillOpacity: 1 }} />}
        {draft && draft.length > 0 && (
          <>
            <Polyline positions={draft.length > 2 ? [...draft, draft[0]] : draft} pathOptions={{ color: LIVE_COLOR, weight: 3, dashArray: '6 6' }} />
            {draft.map((c, i) => (
              <CircleMarker key={i} center={c} radius={5} pathOptions={{ color: '#fff', weight: 2, fillColor: LIVE_COLOR, fillOpacity: 1 }} />
            ))}
          </>
        )}
        {live.map((c) => (
          <Fragment key={c.id}>
            {c.trail.length > 1 && <Polyline positions={c.trail} pathOptions={{ color: isStale(c.at) ? STALE_COLOR : LIVE_COLOR, weight: 3, opacity: 0.65 }} />}
            <Marker position={[c.lat, c.lng]} icon={liveIcon(c, pics.collector[c.id])} zIndexOffset={1000}>
              <Tooltip>{liveLabel(c)}</Tooltip>
            </Marker>
          </Fragment>
        ))}
        {onMapClick && <ClickCapture onClick={onMapClick} />}
      </MapContainer>
    </div>
  )
}

/* Fly to a place when asked (e.g. "show this collector" on the Map view) */
function FocusOn({ focus }: { focus: NonNullable<Props['focus']> }) {
  const map = useMap()
  useEffect(() => {
    map.flyTo(focus.at, focus.zoom ?? Math.max(map.getZoom(), 16), { duration: 0.6 })
  }, [focus.key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
