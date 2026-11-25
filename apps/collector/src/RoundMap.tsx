/* Map of today's stops. Needs network for the map tiles; the stop list works without it. */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Fix } from './geo'
import type { Stop } from './store'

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
const meIcon = L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div style="width:18px;height:18px;border-radius:999px;background:#2457c5;box-shadow:0 0 0 3px #fff,0 0 0 9px rgb(36 87 197/.18)"></div>' })

export function RoundMap({ ordered, done, me, className, onPick }: { ordered: Stop[]; done: Stop[]; me: Fix | null; className?: string; onPick?: (s: Stop) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const fitted = useRef(false)

  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current, { zoomControl: false, attributionControl: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    fitted.current = false
    // Somewhere sensible until the stops are drawn (Abuja)
    m.setView([9.0579, 7.4951], 13)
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
    const pts: L.LatLngExpression[] = []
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
    if (me) {
      L.marker([me.lat, me.lng], { icon: meIcon, zIndexOffset: 2000 }).addTo(g)
      pts.push([me.lat, me.lng])
    }
    if (!fitted.current && pts.length) {
      m.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 17 })
      fitted.current = true
    }
  }, [ordered, done, me, onPick])

  // isolate: keeps Leaflet's internal z-indexes (400+) from drawing over sheets and the tab bar
  return <div ref={box} className={className} style={{ isolation: 'isolate', zIndex: 0 }} />
}
