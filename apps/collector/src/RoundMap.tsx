/* Map of today's stops, my path today, my pilot area, and bins reported full nearby. Needs network for the map tiles; the stop list works without it. */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Fix } from './geo'
import type { FullBinAlert, Stop } from './store'

const pin = (label: string, kind: 'next' | 'pending' | 'done' | 'skipped') => {
  const bg = { next: '#D34E15', pending: '#ffffff', done: '#063B19', skipped: '#a16207' }[kind]
  const fg = kind === 'pending' ? '#063B19' : '#ffffff'
  const ring = kind === 'pending' ? 'box-shadow:0 0 0 2px #063B19 inset,0 2px 6px rgb(0 0 0/.25)' : 'box-shadow:0 0 0 2px #fff,0 2px 6px rgb(0 0 0/.3)'
  const size = kind === 'next' ? 34 : 26
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:999px;background:${bg};color:${fg};${ring};display:grid;place-items:center;font:700 ${kind === 'next' ? 14 : 12}px Urbanist Variable,sans-serif">${label}</div>`,
  })
}
const fullIcon = (mine: boolean) =>
  L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:999px;background:#b42335;color:#fff;box-shadow:0 0 0 ${mine ? 3 : 2}px #fff,0 0 0 ${mine ? 7 : 5}px rgb(180 35 53/.25);display:grid;place-items:center;font:800 15px Urbanist Variable,sans-serif">!</div>`,
  })
const esc = (t: string) => t.replace(/[<>&"]/g, '')
const meIcon = L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div style="width:18px;height:18px;border-radius:999px;background:#2457c5;box-shadow:0 0 0 3px #fff,0 0 0 9px rgb(36 87 197/.18)"></div>' })

/** Where each map (Home card, full screen) was last looking, kept while the app is open */
const lastView: Record<string, { center: L.LatLng; zoom: number; fitted: 'none' | 'me' | 'all' }> = {}

export function RoundMap({
  ordered,
  done,
  me,
  className,
  onPick,
  trail = [],
  alerts = [],
  areas = [],
}: {
  ordered: Stop[]
  done: Stop[]
  me: Fix | null
  className?: string
  onPick?: (s: Stop) => void
  /** Where I've walked today */
  trail?: [number, number][]
  /** Bins reported full in my area */
  alerts?: FullBinAlert[]
  /** The pilot areas I work in */
  areas?: { id: string; polygon: [number, number][] }[]
}) {
  const box = useRef<HTMLDivElement>(null)
  const id = (className ?? '').includes('absolute') ? 'full' : 'card'
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  // 'none' → not placed yet; 'me' → placed on my position only; 'all' → fitted to the round
  const fitted = useRef<'none' | 'me' | 'all'>('none')

  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current, { zoomControl: false, attributionControl: true, maxZoom: 19 })
    // OpenStreetMap credit is required; the "Leaflet" prefix is not
    m.attributionControl.setPrefix(false)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m)
    // + and − buttons, as well as pinch to zoom
    L.control.zoom({ position: 'topleft', zoomInTitle: 'Zoom in', zoomOutTitle: 'Zoom out' }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    fitted.current = 'none'
    // Same place and zoom as last time this map was open (it is redrawn when the network drops and comes back)
    const last = lastView[id]
    if (last) {
      m.setView(last.center, last.zoom)
      fitted.current = last.fitted
    } else m.setView([9.0579, 7.4951], 13) // Abuja, until my position or the round is known
    m.on('moveend', () => (lastView[id] = { center: m.getCenter(), zoom: m.getZoom(), fitted: fitted.current }))
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(box.current)
    return () => {
      ro.disconnect()
      m.remove()
    }
  }, [])

  useEffect(() => {
    const m = map.current
    const g = layer.current
    if (!m || !g) return
    g.clearLayers()
    // Points of the round itself (areas, stops, full bins); my position and path are handled apart
    const pts: L.LatLngExpression[] = []
    areas.forEach((a) => {
      L.polygon(a.polygon, { color: '#063B19', weight: 2, dashArray: '6 5', fillColor: '#063B19', fillOpacity: 0.05, interactive: false }).addTo(g)
      a.polygon.forEach((c) => pts.push(c))
    })
    // My path today, under everything else
    if (trail.length > 1) L.polyline(trail, { color: '#2457c5', weight: 4, opacity: 0.6, lineCap: 'round', lineJoin: 'round' }).addTo(g)
    alerts.forEach((a) => {
      L.marker([a.lat, a.lng], { icon: fullIcon(a.mine), zIndexOffset: 1500 })
        .bindTooltip(`<b>${esc(a.kind === 'Overflow' ? 'Overflowing bin' : 'Bin full')}</b><br>${esc(a.address)}`, { direction: 'top', offset: [0, -14] })
        .addTo(g)
      pts.push([a.lat, a.lng])
    })
    done.forEach((s) => {
      const ll: L.LatLngExpression = [s.household.lat, s.household.lng]
      L.marker(ll, { icon: pin(s.status === 'skipped' ? '!' : '✓', s.status === 'skipped' ? 'skipped' : 'done') }).addTo(g)
      pts.push(ll)
    })
    ordered.forEach((s, i) => {
      const ll: L.LatLngExpression = [s.household.lat, s.household.lng]
      const mk = L.marker(ll, { icon: pin(String(done.length + i + 1), i === 0 ? 'next' : 'pending'), zIndexOffset: i === 0 ? 1000 : 0 }).addTo(g)
      if (onPick) mk.on('click', () => onPick(s))
      pts.push(ll)
    })
    // A line through the stops still to do, in visiting order
    if (ordered.length > 1) L.polyline(ordered.map((s) => [s.household.lat, s.household.lng] as L.LatLngExpression), { color: '#063B19', weight: 3, opacity: 0.55, dashArray: '6 8' }).addTo(g)
    if (me) L.marker([me.lat, me.lng], { icon: meIcon, zIndexOffset: 2000 }).addTo(g)
    if (fitted.current !== 'all' && pts.length) {
      // A round to show: fit it, with me in view too
      if (me) pts.push([me.lat, me.lng])
      m.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 16 })
      fitted.current = 'all'
    } else if (fitted.current === 'none' && me) {
      // Nothing on the round yet: my neighbourhood, wide enough to show main roads and area names.
      // Only once: after that the collector's own zooming and panning are kept.
      m.setView([me.lat, me.lng], 14)
      fitted.current = 'me'
    }
  }, [ordered, done, me, onPick, trail, alerts, areas])

  // isolate: keeps Leaflet's internal z-indexes (400+) from drawing over sheets and the tab bar
  return <div ref={box} className={className} style={{ isolation: 'isolate', zIndex: 0 }} />
}
