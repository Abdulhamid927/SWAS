import { Fragment, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Plus, Search, Users, Radio, Route, Building2, X, Phone, MapPin, UserPlus } from 'lucide-react'
import { Card, Avatar, StatusChip, cx } from '../components/ui'
import { Toast } from '../components/overlay'
import { contractors } from '../data/sample'
import { useCollectors, useAllCollectors, homeZone } from '../data/collectorStore'
import { lgas, districts, districtsIn, getDistrict, getLga, areasOf, isLive, zoneOfPlace } from '../data/abuja'
import { useBins, zoneName } from '../data/binStore'
import { areaSqm } from '../lib/geo'

const selectCls =
  'h-10 min-w-0 rounded-full border border-transparent bg-sunken pr-9 max-sm:flex-1 max-sm:basis-[40%] pl-4 text-[13px] font-medium text-ink outline-none transition-colors hover:bg-[#eceee9] focus:border-brand/30 focus:bg-surface appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23545c57%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_12px_center] bg-no-repeat'

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: string; hint: string }) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <span className="hidden size-12 shrink-0 place-items-center rounded-2xl sm:grid bg-brand-50 text-brand">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</span>
          <span className="text-[14px] font-semibold">{label}</span>
        </span>
        <span className="mt-1 block truncate text-[12px] text-ink-2">{hint}</span>
      </span>
    </Card>
  )
}

/* Tiny outline of the collector's route area */
function AreaThumb({ area }: { area: [number, number][] }) {
  const lats = area.map((p) => p[0])
  const lngs = area.map((p) => p[1])
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)]
  const span = Math.max(maxLat - minLat, maxLng - minLng) || 1
  // Centre the shape in the 40×40 box, keeping its proportions
  const ox = 4 + (32 - ((maxLng - minLng) / span) * 32) / 2
  const oy = 4 + (32 - ((maxLat - minLat) / span) * 32) / 2
  const pts = area.map(([la, ln]) => `${ox + ((ln - minLng) / span) * 32},${oy + ((maxLat - la) / span) * 32}`).join(' ')
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden className="shrink-0 rounded-xl bg-sunken">
      <polygon points={pts} fill="#063B19" fillOpacity="0.12" stroke="#063B19" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

export function Collectors() {
  const collectors = useCollectors()
  const everyone = useAllCollectors()
  const inactiveCount = everyone.length - collectors.length
  const [showInactive, setShowInactive] = useState(false)
  const bins = useBins()
  const location = useLocation()
  const navigate = useNavigate()
  const [toast, setToast] = useState<string | null>((location.state as { created?: string } | null)?.created ?? null)
  const [query, setQuery] = useState('')
  // Links from the Overview can pre-set filters, e.g. /collectors?contractor=c1 or ?zone=a7
  const [params] = useSearchParams()
  const [contractor, setContractor] = useState(() => params.get('contractor') ?? 'all')
  // LGA -> zone -> area, like the live map. ?zone= may be an area id (a7) or a zone id (garki)
  const initialZone = params.get('zone') ? zoneOfPlace(params.get('zone')!) : null
  const [lga, setLga] = useState(() => initialZone?.lgaId ?? 'all')
  const [zone, setZone] = useState(() => initialZone?.id ?? 'all')
  const [area, setArea] = useState(() => (initialZone && params.get('zone') !== initialZone.id ? params.get('zone')! : 'all'))
  const zoneObj = zone !== 'all' ? getDistrict(zone) : null

  const stats = useMemo(() => {
    return everyone.map((c) => {
      const mine = bins.filter((b) => b.collectorId === c.id)
      const due = mine.filter((b) => b.status === 'collected' || b.status === 'missed' || b.status === 'unverified').length
      const done = mine.filter((b) => b.status === 'collected' || b.status === 'unverified').length
      return { id: c.id, bins: mine.length, completion: due ? (done / due) * 100 : null, missed: mine.filter((b) => b.status === 'missed').length }
    })
  }, [everyone, bins])
  const statFor = (id: string) => stats.find((s) => s.id === id)!

  // Newly created collectors first, then the seeded list in its usual order
  const ordered = [...(showInactive ? everyone : collectors)].sort((a, b) => (b.createdAt > 1e12 ? b.createdAt : 0) - (a.createdAt > 1e12 ? a.createdAt : 0))
  const filtered = ordered.filter((c) => {
    const hz = homeZone(c)
    if (contractor !== 'all' && c.contractorId !== contractor) return false
    if (lga !== 'all' && hz.lgaId !== lga) return false
    if (zone !== 'all' && hz.id !== zone) return false
    if (area !== 'all' && c.zoneId !== area) return false
    const q = query.trim().toLowerCase()
    if (q && ![c.name, c.staffId, c.phone, zoneName(c.zoneId), hz.name].some((s) => s.toLowerCase().includes(q))) return false
    return true
  })

  // Group by zone (in LGA order), collectors sorted by area within each zone.
  // Zones with nobody yet are listed too once an LGA is chosen, so gaps are easy to spot.
  const zonesInScope = zone !== 'all' ? [getDistrict(zone)!] : lga !== 'all' ? districtsIn(lga) : districts
  const showEmpty = lga !== 'all' && !query && contractor === 'all' && area === 'all'
  const groups = zonesInScope
    .map((d) => ({ d, rows: filtered.filter((c) => homeZone(c).id === d.id).sort((a, b) => zoneName(a.zoneId).localeCompare(zoneName(b.zoneId), 'en', { numeric: true })) }))
    .filter((g) => g.rows.length || showEmpty)
  const emptyZones = districts.filter((d) => !collectors.some((c) => homeZone(c).id === d.id)).length

  const onDuty = collectors.filter((c) => c.onDuty).length
  const coveredBins = bins.filter((b) => b.collectorId).length
  const totalKm2 = collectors.reduce((s, c) => s + areaSqm(c.area), 0) / 1e6

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">Field team</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            Collectors <span className="text-ink-3">{collectors.length}</span>
          </h1>
        </div>
        <Link
          to="/collectors/new"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-bold text-white swas-gloss-accent transition-colors hover:bg-accent-dark"
        >
          <Plus className="size-[18px]" strokeWidth={2.25} />
          New collector
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat icon={Users} label="Collectors" value={String(collectors.length)} hint={`Across ${contractors.length} contractors`} />
        <Stat icon={Radio} label="On duty" value={String(onDuty)} hint="Active in the field today" />
        <Stat icon={Route} label="Bins covered" value={String(coveredBins)} hint={`${bins.length - coveredBins} still unassigned`} />
        <Stat icon={Building2} label="km² mapped" value={totalKm2.toFixed(2)} hint="Total of all route areas" />
      </div>

      <Card className="p-3 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 px-1 pb-4">
          <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-full max-sm:basis-full border border-transparent bg-sunken px-4 transition-colors focus-within:border-brand/30 focus-within:bg-surface sm:max-w-[340px]">
            <Search className="size-4 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, staff ID, phone…"
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-ink-3"
            />
          </label>
          {inactiveCount > 0 && (
            <button
              type="button"
              aria-pressed={showInactive}
              onClick={() => setShowInactive((v) => !v)}
              className={cx('h-10 rounded-full px-4 text-[13px] font-medium transition-colors max-sm:flex-1', showInactive ? 'swas-gloss bg-brand text-white' : 'bg-sunken text-ink-2 hover:text-ink')}
            >
              {showInactive ? 'Hide' : 'Show'} deactivated ({inactiveCount})
            </button>
          )}
          <select aria-label="Contractor" className={selectCls} value={contractor} onChange={(e) => setContractor(e.target.value)}>
            <option value="all">All contractors</option>
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select aria-label="LGA" className={selectCls} value={lga} onChange={(e) => (setLga(e.target.value), setZone('all'), setArea('all'))}>
            <option value="all">All LGAs</option>
            {lgas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <select aria-label="Zone" className={selectCls} value={zone} disabled={lga === 'all'} onChange={(e) => (setZone(e.target.value), setArea('all'))}>
            <option value="all">All zones</option>
            {(lga === 'all' ? [] : districtsIn(lga)).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          {zoneObj && areasOf(zoneObj).length > 0 && (
            <select aria-label="Area" className={selectCls} value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="all">All areas</option>
              {areasOf(zoneObj).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          {(query || contractor !== 'all' || lga !== 'all') && (
            <button
              type="button"
              onClick={() => (setQuery(''), setContractor('all'), setLga('all'), setZone('all'), setArea('all'))}
              className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink"
            >
              <X className="size-4" />
              Clear
            </button>
          )}
          <span className="ml-auto text-[13px] text-ink-2">
            {filtered.length} collectors
            {lga === 'all' && emptyZones > 0 && ` · ${emptyZones} zones without collectors (choose an LGA to see them)`}
          </span>
        </div>

        <div className="overflow-x-auto swas-scroll">
          <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr className="text-[12px] text-ink-2">
                <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">Collector</th>
                <th className="bg-sunken px-3 py-3 font-medium">Contractor</th>
                <th className="bg-sunken px-3 py-3 font-medium">Area &amp; route</th>
                <th className="bg-sunken px-3 py-3 text-right font-medium">Bins</th>
                <th className="bg-sunken px-3 py-3 font-medium">Completion today</th>
                <th className="rounded-r-2xl bg-sunken px-3 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[13px] text-ink-2">No collectors match these filters.</td>
                </tr>
              )}
              {groups.map(({ d, rows }) => (
                <Fragment key={d.id}>
                  {/* Zone header: zone, LGA, how many collectors, quick add */}
                  <tr>
                    <td colSpan={6} className="px-1 pt-5 pb-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="grid size-8 place-items-center rounded-xl bg-brand-50 text-brand">
                          <MapPin className="size-4" strokeWidth={1.9} />
                        </span>
                        <span className="text-[15px] font-semibold text-ink">{d.name}</span>
                        <span className="text-[12px] text-ink-2">{getLga(d.lgaId)?.name}</span>
                        {!isLive(d) && <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-semibold text-ink-3">Not live yet</span>}
                        <span className="text-[12px] text-ink-3">
                          {rows.length} {rows.length === 1 ? 'collector' : 'collectors'}
                          {rows.length > 0 && ` · ${rows.filter((c) => c.onDuty && c.createdAt < 1e12).length} on duty`}
                        </span>
                        <Link
                          to={`/collectors/new?zone=${d.id}`}
                          className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold text-brand hover:bg-brand-50"
                        >
                          <UserPlus className="size-3.5" />
                          Add collector in {d.name}
                        </Link>
                      </div>
                    </td>
                  </tr>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="border-b border-line px-3 pb-4 text-[13px] text-ink-3">No collectors in {d.name} yet.</td>
                    </tr>
                  )}
              {rows.map((c) => {
                const s = statFor(c.id)
                const isNew = c.createdAt > 1e12
                return (
                  <tr key={c.id} className="group cursor-pointer" onClick={() => navigate(`/collectors/${c.id}`)}>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <div className="flex items-center gap-3">
                        <Avatar initials={c.initials} index={collectors.indexOf(c)} size={38} />
                        <div>
                          <div className="flex items-center gap-2 font-semibold">
                            <Link to={`/collectors/${c.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                              {c.name}
                            </Link>
                            {isNew && <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-dark">New</span>}
                          </div>
                          <div className="flex items-center gap-1.5 text-[12px] text-ink-2">
                            {c.staffId}
                            <span className="text-ink-3">·</span>
                            <Phone className="size-3" />
                            {c.phone}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">{contractors.find((k) => k.id === c.contractorId)?.name}</td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <div className="flex items-center gap-3">
                        <AreaThumb area={c.area} />
                        <div>
                          <div className="font-medium">{zoneName(c.zoneId)}</div>
                          <div className="text-[12px] text-ink-2">{(areaSqm(c.area) / 10_000).toFixed(1)} ha route</div>
                        </div>
                      </div>
                    </td>
                    <td className="border-b border-line px-3 py-3 text-right font-semibold tabular-nums group-hover:bg-sunken">{s.bins}</td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      {s.completion === null ? (
                        <span className="text-ink-3">No bins due yet</span>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <span className="w-12 font-semibold tabular-nums">{s.completion.toFixed(0)}%</span>
                          <span className="h-1.5 w-24 overflow-hidden rounded-full bg-brand-50">
                            <span className={cx('block h-full rounded-full', s.completion < 85 ? 'bg-bad' : 'bg-brand')} style={{ width: `${s.completion}%` }} />
                          </span>
                          {s.missed > 0 && <span className="text-[12px] text-ink-2">{s.missed} missed</span>}
                        </div>
                      )}
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      {c.inactive ? <StatusChip tone="idle">Deactivated</StatusChip> : isNew ? <StatusChip tone="info">Invited</StatusChip> : c.onDuty ? <StatusChip tone="good">On duty</StatusChip> : <StatusChip tone="idle">Off today</StatusChip>}
                    </td>
                  </tr>
                )
              })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
