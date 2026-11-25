import { useState } from 'react'
import { lgas, districtsIn, getDistrict, areasOf, zoneOfPlace } from '../data/abuja'

/* ------------------------------------------------------------------
   LGA → Zone → Area filter for list pages (Bins, Users, Reports),
   the same structure as the live map.
   Records carry a place id in `zoneId`: an area (a7) or, for zones
   without areas yet, the zone itself (kubwa).
------------------------------------------------------------------- */

export function usePlaceFilter(initial: string | null) {
  // ?zone= links (e.g. from the Overview) may be an area id or a zone id
  const z0 = initial ? zoneOfPlace(initial) : null
  const [lga, setLgaRaw] = useState(z0?.lgaId ?? 'all')
  const [zone, setZoneRaw] = useState(z0?.id ?? 'all')
  const [area, setArea] = useState(z0 && initial !== z0.id ? initial! : 'all')

  const setLga = (v: string) => (setLgaRaw(v), setZoneRaw('all'), setArea('all'))
  const setZone = (v: string) => (setZoneRaw(v), setArea('all'))

  /** Does a record in this place pass the filter? */
  const matches = (placeId: string) => {
    if (lga === 'all') return true
    const d = zoneOfPlace(placeId)
    if (!d || d.lgaId !== lga) return false
    if (zone !== 'all' && d.id !== zone) return false
    if (area !== 'all' && placeId !== area) return false
    return true
  }

  return {
    lga,
    zone,
    area,
    setLga,
    setZone,
    setArea,
    matches,
    /** True when any place filter is set */
    any: lga !== 'all',
    reset: () => setLga('all'),
    /** Changes whenever the selection changes (for memo deps) */
    key: `${lga}/${zone}/${area}`,
  }
}
export type PlaceFilterState = ReturnType<typeof usePlaceFilter>

/* The three selects. Zone unlocks once an LGA is chosen; Area appears for zones split into areas. */
export function PlaceFilterSelects({ f, selectCls, onChange }: { f: PlaceFilterState; selectCls: string; onChange?: () => void }) {
  const zoneObj = f.zone !== 'all' ? getDistrict(f.zone) : null
  const areas = zoneObj ? areasOf(zoneObj) : []
  return (
    <>
      <select aria-label="LGA" className={selectCls} value={f.lga} onChange={(e) => (f.setLga(e.target.value), onChange?.())}>
        <option value="all">All LGAs</option>
        {lgas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <select aria-label="Zone" className={selectCls} value={f.zone} disabled={f.lga === 'all'} onChange={(e) => (f.setZone(e.target.value), onChange?.())}>
        <option value="all">All zones</option>
        {(f.lga === 'all' ? [] : districtsIn(f.lga)).map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      {areas.length > 0 && (
        <select aria-label="Area" className={selectCls} value={f.area} onChange={(e) => (f.setArea(e.target.value), onChange?.())}>
          <option value="all">All areas</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
    </>
  )
}
