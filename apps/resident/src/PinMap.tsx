/* A small map with one pin. Tap the map to drop the pin, drag it to fine-tune. Needs network for the map tiles. */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export type Pin = { lat: number; lng: number }

// Abuja, until the resident drops a pin
const START: [number, number] = [9.0579, 7.4951]

const pinIcon = L.divIcon({
  className: '',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html: '<div style="width:34px;height:34px;border-radius:999px;background:#D34E15;box-shadow:0 0 0 3px #fff,0 2px 8px rgb(0 0 0/.35);display:grid;place-items:center"><div style="width:10px;height:10px;border-radius:999px;background:#fff"></div></div>',
})

export function PinMap({ pin, onPin, className }: { pin: Pin | null; onPin: (p: Pin) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)
  // The latest callback, so the map's own handlers never go stale
  const report = useRef(onPin)
  report.current = onPin

  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current, { zoomControl: false, attributionControl: true }).setView(START, 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m)
    L.control.zoom({ position: 'topleft', zoomInTitle: 'Zoom in', zoomOutTitle: 'Zoom out' }).addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => report.current({ lat: e.latlng.lat, lng: e.latlng.lng }))
    map.current = m
    // The card may still be settling its size when the map starts
    const t = setTimeout(() => m.invalidateSize(), 150)
    return () => {
      clearTimeout(t)
      m.remove()
      map.current = null
      marker.current = null
    }
  }, [])

  // Put the pin where the resident chose (tap, drag or "Use my location")
  useEffect(() => {
    const m = map.current
    if (!m || !pin) return
    const at = L.latLng(pin.lat, pin.lng)
    if (!marker.current) {
      marker.current = L.marker(at, { icon: pinIcon, draggable: true, keyboard: false }).addTo(m)
      marker.current.on('dragend', () => {
        const p = marker.current!.getLatLng()
        report.current({ lat: p.lat, lng: p.lng })
      })
      m.setView(at, Math.max(m.getZoom(), 17))
    } else {
      marker.current.setLatLng(at)
      if (!m.getBounds().contains(at)) m.setView(at, Math.max(m.getZoom(), 17))
    }
  }, [pin])

  return <div ref={box} className={className} role="application" aria-label="Map. Tap to place the pin on your home." />
}
