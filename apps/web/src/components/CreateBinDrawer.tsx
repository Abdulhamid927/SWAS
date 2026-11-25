import { useMemo, useState } from 'react'
import { Search, Plus, MapPin, QrCode, Sparkles, Building2, Check } from 'lucide-react'
import { Drawer, Button } from './overlay'
import { cx } from './ui'
import { useCollectors, homeZone } from '../data/collectorStore'
import { getDistrict, getLga, areasOf } from '../data/abuja'
import { PlacePicker, DEFAULT_PLACE, placeId, type Place } from './PlacePicker'
import {
  addBin,
  collectorCovering,
  freeQrCodes,
  generateQrCodes,
  useQrCodes,
  knownProperties,
  nextBinId,
  zoneName,
  type BinRecord,
  type BinSize,
  type WasteType,
} from '../data/binStore'
import type { LatLng } from '../lib/geo'

const wasteTypes: WasteType[] = ['General', 'Recyclable', 'Organic']
const sizes: BinSize[] = ['120 L', '240 L', '1,100 L']

/* Labelled form block */
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink">{label}</span>
        {hint && <span className="text-[12px] text-ink-3">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

/* Segmented choice (waste type, size) */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: T[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-full bg-sunken p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          onClick={() => onChange(o)}
          className={cx('h-9 rounded-full text-[13px] font-medium transition-colors', o === value ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink')}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

const inputCls = 'h-11 w-full rounded-2xl border border-line bg-surface px-4 text-[14px] outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:ring-2 focus:ring-brand/15'

interface PropertyPick {
  property: string
  zoneId: string
  position: LatLng
  isNew?: boolean
}

export function CreateBinDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (b: BinRecord) => void }) {
  const collectors = useCollectors()
  const [query, setQuery] = useState('')
  const [property, setProperty] = useState<PropertyPick | null>(null)
  const [creatingProperty, setCreatingProperty] = useState(false)
  const [newAddress, setNewAddress] = useState('')
  // Where the bin goes: LGA -> zone -> area, like the live map
  const [place, setPlace] = useState<Place>(DEFAULT_PLACE)
  const zone = getDistrict(place.zone)
  const zoneAreas = zone ? areasOf(zone) : []
  // Place ids in scope: the chosen area, else every area of the zone (or the zone itself)
  const scopeIds = place.area ? [place.area] : zoneAreas.length ? zoneAreas.map((a) => a.id) : [place.zone]
  const [wasteType, setWasteType] = useState<WasteType>('General')
  const [size, setSize] = useState<BinSize>('240 L')
  const [collectorChoice, setCollectorChoice] = useState<string | 'auto' | 'none'>('auto')
  // QR: generate a new code for this bin (default) or take a spare from a printed batch. Admin assigns codes; collectors only scan them
  const [qrMode, setQrMode] = useState<'new' | 'link'>('new')
  useQrCodes() // re-render when codes are generated or used
  const spare = freeQrCodes()
  const [qrPick, setQrPick] = useState<string | null>(null)
  const qrCode = qrPick && spare.includes(qrPick) ? qrPick : spare[0] ?? null

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const inScope = knownProperties.filter((p) => scopeIds.includes(p.zoneId))
    if (!q) return inScope.slice(0, 5)
    return inScope.filter((p) => p.property.toLowerCase().includes(q) || zoneName(p.zoneId).toLowerCase().includes(q)).slice(0, 6)
  }, [query, scopeIds.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  // Collectors who live and work in the chosen zone (only they can take this bin)
  const zoneCollectors = collectors.filter((c) => homeZone(c).id === place.zone)
  const newNeedsArea = zoneAreas.length > 0 && !place.area

  const coveringAny = property ? collectorCovering(property.position) : null
  // Only suggest a collector from the bin's own zone
  const covering = coveringAny && homeZone(coveringAny).id === place.zone ? coveringAny : null
  const collectorId = collectorChoice === 'auto' ? covering?.id ?? null : collectorChoice === 'none' ? null : collectorChoice

  const reset = () => {
    setQuery('')
    setProperty(null)
    setCreatingProperty(false)
    setNewAddress('')
    setPlace(DEFAULT_PLACE)
    setWasteType('General')
    setSize('240 L')
    setCollectorChoice('auto')
    setQrMode('new')
    setQrPick(null)
  }
  const close = () => {
    reset()
    onClose()
  }

  const confirmNewProperty = () => {
    if (!newAddress.trim()) return
    if (!zone || newNeedsArea) return
    const center = place.area ? zoneAreas.find((a) => a.id === place.area)!.center : zone.center
    // Prototype: place a new property near its area (or zone) centre until GPS is locked on site
    setProperty({ property: newAddress.trim(), zoneId: placeId(place), position: [center[0] + 0.0011, center[1] - 0.0013], isNew: true })
    setCreatingProperty(false)
  }

  const save = () => {
    if (!property) return
    const bin = addBin({
      property: property.property,
      zoneId: property.zoneId,
      collectorId,
      wasteType,
      size,
      qr: qrMode === 'link' && !qrCode ? 'none' : 'linked',
      qrCode: qrMode === 'new' ? generateQrCodes(1, 'Single labels')[0] : qrMode === 'link' ? qrCode : null,
      position: property.position,
    })
    onCreated(bin)
    reset()
  }

  return (
    <Drawer
      open={open}
      onClose={close}
      title="Create bin"
      subtitle={`New bin ${nextBinId()} · its exact GPS is locked at the collector’s first QR scan`}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button disabled={!property} onClick={save}>
            <Check className="size-4" strokeWidth={2.5} />
            Create bin
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {/* 1. Where */}
        <Field label="Where" hint="LGA, zone and area">
          <PlacePicker
            value={place}
            onChange={(p) => {
              setPlace(p)
              setCollectorChoice('auto')
              // Drop a chosen property that isn't in the new place
              if (property && !(p.area ? [p.area] : (getDistrict(p.zone) ? areasOf(getDistrict(p.zone)!).map((a) => a.id) : [])).concat(p.zone).includes(property.zoneId)) setProperty(null)
            }}
            selectCls={inputCls}
          />
        </Field>

        {/* 2. Property */}
        <Field label="Property" hint="Search, or create a new one">
          {property ? (
            <div className="flex items-center gap-3 rounded-2xl border border-brand bg-brand-50 p-3">
              <span className="grid size-10 place-items-center rounded-xl bg-surface text-brand">
                <Building2 className="size-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">{property.property}</span>
                <span className="block text-[12px] text-ink-2">
                  {zoneName(property.zoneId)}
                  {zone && property.zoneId !== zone.id && ` · ${zone.name}`}
                  {zone && ` · ${getLga(zone.lgaId)?.short}`}
                  {property.isNew && ' · new property'}
                </span>
              </span>
              <button type="button" onClick={() => setProperty(null)} className="text-[13px] font-semibold text-brand hover:underline">
                Change
              </button>
            </div>
          ) : creatingProperty ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-line p-3">
              <input autoFocus className={inputCls} placeholder="Address, e.g. Plot 42, Kano St" value={newAddress} onChange={(e) => setNewAddress(e.target.value)} />
              <p className={cx('text-[12px]', newNeedsArea ? 'font-medium text-bad' : 'text-ink-2')}>
                {newNeedsArea ? `Choose the area in ${zone?.name} above first.` : `In ${place.area ? `${zoneName(place.area)}, ` : ''}${zone?.name} · ${zone ? getLga(zone.lgaId)?.short : ''}`}
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" className="h-9 px-4" onClick={() => setCreatingProperty(false)}>
                  Back
                </Button>
                <Button className="h-9 px-4" disabled={!newAddress.trim() || newNeedsArea} onClick={confirmNewProperty}>
                  Use this property
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-line">
              <label className="flex items-center gap-2 border-b border-line px-4">
                <Search className="size-4 text-ink-3" />
                <input
                  className="h-11 w-full bg-transparent text-[14px] outline-none placeholder:text-ink-3"
                  placeholder={`Search addresses in ${place.area ? zoneName(place.area) : zone?.name ?? 'this zone'}…`}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <ul className="max-h-[200px] overflow-y-auto p-1.5">
                {matches.map((p) => (
                  <li key={p.property}>
                    <button
                      type="button"
                      onClick={() => setProperty(p)}
                      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-sunken"
                    >
                      <MapPin className="size-4 shrink-0 text-ink-3" />
                      <span className="flex-1 truncate text-[14px]">{p.property}</span>
                      <span className="text-[12px] text-ink-2">{zoneName(p.zoneId)}</span>
                    </button>
                  </li>
                ))}
                {matches.length === 0 && (
                  <li className="px-3 py-2 text-[13px] text-ink-2">
                    {query ? `No property matches “${query}” in ${place.area ? zoneName(place.area) : zone?.name}.` : `No properties registered in ${zone?.name} yet. Create one below.`}
                  </li>
                )}
              </ul>
              <button
                type="button"
                onClick={() => {
                  setCreatingProperty(true)
                  setNewAddress(query)
                }}
                className="flex w-full items-center gap-2 border-t border-line px-4 py-3 text-[13px] font-semibold text-brand hover:bg-sunken"
              >
                <Plus className="size-4" strokeWidth={2.25} />
                Create a new property{query && ` “${query}”`}
              </button>
            </div>
          )}
        </Field>

        {/* 2. Waste type + 3. Size */}
        <Field label="Waste type">
          <Segmented label="Waste type" options={wasteTypes} value={wasteType} onChange={setWasteType} />
        </Field>
        <Field label="Bin size">
          <Segmented label="Bin size" options={sizes} value={size} onChange={setSize} />
        </Field>

        {/* 4. Collector */}
        <Field label="Assigned collector" hint={zone ? `Collectors living in ${zone.name}` : 'Optional'}>
          {zone && zoneCollectors.length === 0 && (
            <div className="rounded-2xl bg-warn-50 p-3 text-[13px]">
              <span className="font-semibold">No collectors in {zone.name} yet.</span> The bin stays unassigned until a collector who lives in {zone.name} is added.
            </div>
          )}
          {property && covering && collectorChoice === 'auto' && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-brand-50 p-3 text-[13px]">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
              <span>
                <span className="font-semibold">{covering.name}</span>’s route area covers this property, so the bin goes to them.
              </span>
            </div>
          )}
          {property && !covering && collectorChoice === 'auto' && zoneCollectors.length > 0 && (
            <div className="rounded-2xl bg-warn-50 p-3 text-[13px]">
              This property is <span className="font-semibold">outside any route area</span>. The bin will be unassigned until you pick a collector or extend a route.
            </div>
          )}
          <select className={inputCls} value={collectorChoice} onChange={(e) => setCollectorChoice(e.target.value)} aria-label="Assigned collector">
            <option value="auto">Automatic (collector whose route covers it)</option>
            <option value="none">Leave unassigned for now</option>
            {(zoneAreas.length ? zoneAreas : zone ? [{ id: zone.id, name: zone.name }] : []).map((a) => {
              const list = zoneCollectors.filter((c) => c.zoneId === a.id)
              return list.length ? (
                <optgroup key={a.id} label={a.name}>
                  {list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ) : null
            })}
          </select>
        </Field>

        {/* 5. QR code */}
        <Field label="QR code">
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: 'new' as const, icon: Sparkles, title: 'New code', text: 'Made now, print it from QR codes' },
              { v: 'link' as const, icon: QrCode, title: 'Spare code', text: `From a printed batch (${spare.length} left)` },
            ].map(({ v, icon: Icon, title, text }) => (
              <button
                key={v}
                type="button"
                onClick={() => setQrMode(v)}
                aria-pressed={qrMode === v}
                className={cx('flex flex-col gap-2 rounded-2xl border p-3.5 text-left transition-colors', qrMode === v ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}
              >
                <Icon className={cx('size-5', qrMode === v ? 'text-brand' : 'text-ink-2')} strokeWidth={1.75} />
                <span className="text-[14px] font-semibold">{title}</span>
                <span className="text-[12px] leading-snug text-ink-2">{text}</span>
              </button>
            ))}
          </div>
          {qrMode === 'link' && (
            spare.length ? (
              <select className={inputCls} value={qrCode ?? ''} onChange={(e) => setQrPick(e.target.value)} aria-label="Spare QR code">
                {spare.map((q) => (
                  <option key={q} value={q}>
                    {q} · spare
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-[12px] font-medium text-bad">No spare codes left. Choose New code, or generate a batch on the QR codes page.</p>
            )
          )}
        </Field>

        {/* 6. Location */}
        <Field label="Location">
          <div className="flex items-start gap-3 rounded-2xl bg-sunken p-3.5 text-[13px] text-ink-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-ink-3" />
            {property ? (
              <span>
                Taken from the property for now ({property.position[0].toFixed(5)}, {property.position[1].toFixed(5)}). The exact GPS is locked at the collector’s first QR scan.
              </span>
            ) : (
              <span>Choose a property first. The exact GPS is locked at the collector’s first QR scan.</span>
            )}
          </div>
        </Field>
      </div>
    </Drawer>
  )
}
