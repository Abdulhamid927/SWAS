/* The live map: your house (orange pin) and the collector (green dot with a pulse). Fits both in view;
   after the resident moves the map themselves it stops re-fitting, so it doesn't jump under their finger. */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const homeIcon = L.divIcon({
  className: '',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html: '<div style="width:34px;height:34px;border-radius:999px;background:#D34E15;box-shadow:0 0 0 3px #fff,0 2px 8px rgb(0 0 0/.35);display:grid;place-items:center"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg></div>',
})
const collectorIcon = L.divIcon({
  className: '',
  iconSize: [44, 44],
  iconAnchor: [22, 22],
  html: '<div class="swas-live"><span></span><b></b></div>',
})

export function TrackMap({ home, collector, className, interactive = true }: { home: [number, number]; collector: { lat: number; lng: number } | null; className?: string; interactive?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const dot = useRef<L.Marker | null>(null)
  const line = useRef<L.Polyline | null>(null)
  const moved = useRef(false)
  // Fit the house and the collector in view (again once the card has its real size)
  const fit = useRef<() => void>(() => undefined)

  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current, { zoomControl: false, attributionControl: interactive, dragging: interactive, scrollWheelZoom: interactive, touchZoom: interactive, doubleClickZoom: interactive, boxZoom: false, keyboard: false }).setView(home, 16)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m)
    if (interactive) L.control.zoom({ position: 'bottomright', zoomInTitle: 'Zoom in', zoomOutTitle: 'Zoom out' }).addTo(m)
    L.marker(home, { icon: homeIcon, keyboard: false, interactive: false }).addTo(m)
    m.on('dragstart zoomstart', (e) => {
      // Only the resident's own moves count, not the app's fitBounds
      if ((e as L.LeafletEvent & { originalEvent?: Event }).originalEvent || e.type === 'dragstart') moved.current = true
    })
    map.current = m
    const t = setTimeout(() => {
      m.invalidateSize()
      fit.current()
    }, 150)
    return () => {
      clearTimeout(t)
      m.remove()
      map.current = null
      dot.current = null
      line.current = null
    }
    // The house never moves while the page is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m) return
    if (!collector) {
      dot.current?.remove()
      line.current?.remove()
      dot.current = null
      line.current = null
      fit.current = () => m.setView(home, 16)
      fit.current()
      return
    }
    const at = L.latLng(collector.lat, collector.lng)
    if (!dot.current) dot.current = L.marker(at, { icon: collectorIcon, keyboard: false, interactive: false, zIndexOffset: 500 }).addTo(m)
    else dot.current.setLatLng(at)
    if (!line.current) line.current = L.polyline([at, home], { color: '#063B19', weight: 3, opacity: 0.55, dashArray: '2 8', lineCap: 'round' }).addTo(m)
    else line.current.setLatLngs([at, home])
    fit.current = () => {
      if (!moved.current) m.fitBounds(L.latLngBounds([at, home]), { padding: interactive ? [56, 56] : [24, 24], maxZoom: 17 })
    }
    fit.current()
  }, [collector?.lat, collector?.lng, home[0], home[1]])

  return <div ref={box} className={className} role="img" aria-label={collector ? 'Map: the collector and your house' : 'Map: your house'} />
}
