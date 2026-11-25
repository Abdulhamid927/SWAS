import { lgas, districtsIn, getDistrict, isLive, areasOf } from '../data/abuja'
import { cx } from './ui'

/* ------------------------------------------------------------------
   LGA → Zone → Area picker, the same structure as the live map.
   Used by Create bin and New collector.
   - Zones that aren't live yet can still be chosen (marked "not live").
   - The Area select only appears for zones split into areas (Garki).
------------------------------------------------------------------- */

export interface Place {
  lga: string
  zone: string
  /** '' = no area chosen (or the zone has none) */
  area: string
}

export const DEFAULT_PLACE: Place = { lga: 'amac', zone: 'garki', area: '' }

/** The id stored on a bin/collector: the area, or the zone when it has no areas */
export const placeId = (p: Place) => p.area || p.zone

export function PlacePicker({
  value,
  onChange,
  showArea = true,
  areaOptional = true,
  selectCls,
  errorArea,
}: {
  value: Place
  onChange: (p: Place) => void
  showArea?: boolean
  /** Shows "Any area" as the first area option */
  areaOptional?: boolean
  selectCls: string
  errorArea?: string | false
}) {
  const zones = value.lga ? districtsIn(value.lga) : []
  const zone = getDistrict(value.zone)
  const areas = zone ? areasOf(zone) : []
  const cols = showArea && areas.length ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
  return (
    <div className="flex flex-col gap-2">
      <div className={cx('grid grid-cols-1 gap-2', cols)}>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-ink-2">LGA</span>
          <select
            aria-label="LGA"
            className={selectCls}
            value={value.lga}
            onChange={(e) => {
              const lga = e.target.value
              // Jump to the first live zone in the LGA, else its first zone
              const zs = districtsIn(lga)
              const first = zs.find(isLive) ?? zs[0]
              onChange({ lga, zone: first?.id ?? '', area: '' })
            }}
          >
            {lgas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-ink-2">Zone</span>
          <select aria-label="Zone" className={selectCls} value={value.zone} onChange={(e) => onChange({ ...value, zone: e.target.value, area: '' })}>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
                {isLive(z) ? '' : ' · not live yet'}
              </option>
            ))}
          </select>
        </label>
        {showArea && areas.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-ink-2">Area</span>
            <select aria-label="Area" className={cx(selectCls, errorArea && 'border-bad')} value={value.area} onChange={(e) => onChange({ ...value, area: e.target.value })}>
              <option value="">{areaOptional ? 'Any area' : 'Choose an area…'}</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {errorArea && <p className="text-[12px] font-medium text-bad">{errorArea}</p>}
      {zone && !isLive(zone) && (
        <p className="rounded-2xl bg-warn-50 px-3 py-2 text-[12px] text-ink">
          <span className="font-semibold">{zone.name} isn’t live yet.</span> You can still add it here; it shows on the live map once AEPB splits it into areas and onboards it.
        </p>
      )}
    </div>
  )
}
