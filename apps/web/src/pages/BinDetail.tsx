import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { MapContainer, TileLayer, Polygon, CircleMarker } from 'react-leaflet'
import { ArrowLeft, Pencil, UserRoundCog, Trash2, MapPin, QrCode, Clock, TriangleAlert, Check, CalendarClock, ChevronRight, Smartphone, Archive, ArchiveRestore } from 'lucide-react'
import { Card, CardHeader, Avatar, StatusChip, statusMeta, cx } from '../components/ui'
import { Button, Modal, Toast } from '../components/overlay'
import { AssignDialog } from '../components/AssignDialog'
import { Segmented } from '../components/CreateBinDrawer'
import { useAllBins, assignBins, updateBin, retireBin, restoreBin, binHistory, zoneName, type BinRecord, type BinSize, type WasteType, type Visit } from '../data/binStore'
import { useCollectors } from '../data/collectorStore'
import { contractors } from '../data/sample'
import { pointInPolygon } from '../lib/geo'
import { ReasonDialog, OutOfServiceBanner } from '../components/Lifecycle'

const fmtDay = (d: Date) => {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

const visitMeta: Record<Visit['status'], { label: string; dot: string; text: string }> = {
  collected: { label: 'Collected', dot: 'bg-good', text: 'text-good' },
  unverified: { label: 'GPS unverified', dot: 'bg-warn', text: 'text-warn' },
  missed: { label: 'Missed', dot: 'bg-bad', text: 'text-bad' },
  due: { label: 'Due today', dot: 'bg-idle', text: 'text-ink-2' },
}

function BinStatus({ b }: { b: BinRecord }) {
  if (b.status === 'new') return <StatusChip tone="info">New</StatusChip>
  const tone = b.status === 'collected' ? 'good' : b.status === 'missed' ? 'bad' : b.status === 'unverified' ? 'warn' : 'idle'
  return <StatusChip tone={tone}>{statusMeta[b.status].label}</StatusChip>
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'bad' }) {
  return (
    <Card className="p-5">
      <p className="text-[13px] font-medium text-ink-2">{label}</p>
      <p className={cx('mt-2 truncate text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums', tone === 'bad' && 'text-bad')}>{value}</p>
      <p className="mt-2 text-[12px] text-ink-2">{sub}</p>
    </Card>
  )
}

/* Edit waste type and size */
function EditBin({ b, onClose, onSaved }: { b: BinRecord; onClose: () => void; onSaved: () => void }) {
  const [wasteType, setWasteType] = useState<WasteType>(b.wasteType)
  const [size, setSize] = useState<BinSize>(b.size)
  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${b.id}`}
      subtitle="Property and location are fixed once the collector first scans the QR."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              updateBin(b.id, { wasteType, size })
              onSaved()
            }}
          >
            <Check className="size-4" strokeWidth={2.5} />
            Save changes
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Waste type</span>
          <Segmented label="Waste type" options={['General', 'Recyclable', 'Organic'] as WasteType[]} value={wasteType} onChange={setWasteType} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Bin size</span>
          <Segmented label="Bin size" options={['120 L', '240 L', '1,100 L'] as BinSize[]} value={size} onChange={setSize} />
        </div>
      </div>
    </Modal>
  )
}

export function BinDetail() {
  const { id } = useParams()
  const bins = useAllBins()
  const collectors = useCollectors()
  const b = bins.find((x) => x.id === id)
  const [editing, setEditing] = useState(false)
  const [retiring, setRetiring] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  // History depends only on the bin's identity and live status
  const history = useMemo(() => (b ? binHistory(b) : []), [b?.id, b?.status, b?.lastCollected]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!b) {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <h1 className="text-[22px] font-semibold">Bin not found</h1>
        <p className="mt-2 text-[14px] text-ink-2">It may have been created in an earlier session. Prototype data resets when the page reloads.</p>
        <Link to="/bins" className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-white">
          <ArrowLeft className="size-4" />
          Back to bins
        </Link>
      </Card>
    )
  }

  const ci = collectors.findIndex((c) => c.id === b.collectorId)
  const collector = ci >= 0 ? collectors[ci] : null
  const insideArea = collector ? pointInPolygon(b.position, collector.area) : false
  const covering = collectors.find((c) => pointInPolygon(b.position, c.area)) ?? null

  const past = history.filter((v) => v.status !== 'due')
  const done = past.filter((v) => v.status !== 'missed').length
  const rate = past.length ? Math.round((done / past.length) * 100) : null
  const missed30 = past.filter((v) => v.status === 'missed').length
  const unverified30 = past.filter((v) => v.status === 'unverified').length
  const qrLabel = b.qr === 'active' ? 'Active' : b.qr === 'linked' ? 'Linked' : 'Not set'

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div>
        <Link to="/bins" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" />
          Bins
        </Link>
      </div>

      {/* Header */}
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <span className="grid size-[72px] shrink-0 place-items-center rounded-[22px] bg-brand-50 text-brand">
          <Trash2 className="size-8" strokeWidth={1.5} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em] tabular-nums">{b.id}</h1>
            {b.retired ? <StatusChip tone="idle">Retired</StatusChip> : <BinStatus b={b} />}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <MapPin className="size-4 text-ink-2" />
              {b.property}
            </span>
            <span>{zoneName(b.zoneId)}</span>
            <span>
              {b.wasteType} · {b.size}
            </span>
          </div>
        </div>
        {b.retired ? (
          <Button
            onClick={() => {
              restoreBin(b.id)
              setToast(`${b.id} back in service · link a QR label and assign a collector`)
            }}
          >
            <ArchiveRestore className="size-4" />
            Put back in service
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="quiet" onClick={() => setRetiring(true)}>
              <Archive className="size-4" />
              Retire
            </Button>
            <Button variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              Edit
            </Button>
            <Button onClick={() => setAssigning(true)}>
              <UserRoundCog className="size-4" />
              {collector ? 'Reassign' : 'Assign collector'}
            </Button>
          </div>
        )}
      </Card>

      {b.retired && (
        <OutOfServiceBanner
          title={`Retired on ${b.retired.date}`}
          text={<>Reason: {b.retired.reason}. It’s off every list, map and route{b.retired.qrCode ? `, and its label ${b.retired.qrCode} no longer scans` : ''}. Collection history below stays on record.</>}
        />
      )}

      {/* Warnings */}
      {!collector && !b.retired && (
        <div className="flex items-start gap-3 rounded-card bg-accent-50 p-4 text-[13px]">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-accent-dark" />
          <p>
            <span className="font-semibold">No collector services this bin.</span>{' '}
            {covering ? `It sits inside ${covering.name}’s route area, so they’re the natural fit.` : 'It is outside every route area. Assign someone, or extend a nearby route area.'}
          </p>
        </div>
      )}
      {collector && !insideArea && !b.retired && (
        <div className="flex items-start gap-3 rounded-card bg-warn-50 p-4 text-[13px]">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
          <p>
            <span className="font-semibold">Outside {collector.name.split(' ')[0]}’s route area.</span> It was assigned by hand, so it won’t appear in their generated walking order until the area covers it.
          </p>
        </div>
      )}

      {/* Numbers */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Last collected" value={b.lastCollected ?? 'Never'} sub={b.status === 'missed' ? 'Missed on today’s route' : b.status === 'pending' ? 'Due later today' : b.status === 'new' ? 'Not on a route yet' : 'Scanned by collector'} tone={b.status === 'missed' ? 'bad' : undefined} />
        <Kpi label="Service rate" value={rate === null ? '–' : `${rate}%`} sub={unverified30 ? `Last 30 days · ${unverified30} GPS unverified` : 'Last 30 days'} tone={rate !== null && rate < 85 ? 'bad' : undefined} />
        <Kpi label="Missed" value={String(missed30)} sub="Last 30 days" tone={missed30 >= 2 ? 'bad' : undefined} />
        <Kpi label="QR code" value={qrLabel} sub={b.qrCode ?? 'No code assigned yet'} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* History */}
        <Card className="p-5 lg:col-span-7">
          <CardHeader title="Collection history" subtitle={history.length ? 'Every 2 days · last 30 days' : 'No visits yet'} />
          {history.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-sunken p-5 text-[13px] text-ink-2">
              Visits appear here once the collector first scans the QR and the bin is on a collector’s route.
            </p>
          ) : (
            <ol className="mt-4 flex flex-col">
              {history.map((v, i) => {
                const m = visitMeta[v.status]
                return (
                  <li key={i} className="relative flex gap-4 pb-4 last:pb-0">
                    {/* timeline rail */}
                    {i < history.length - 1 && <span className="absolute top-4 left-[5px] h-full w-px bg-line" />}
                    <span className={cx('relative mt-1.5 size-[11px] shrink-0 rounded-full ring-4 ring-surface', m.dot)} />
                    <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                      <div className="min-w-0">
                        <span className="text-[14px] font-semibold">{fmtDay(v.date)}</span>
                        <span className={cx('ml-2 text-[13px] font-medium', m.text)}>{m.label}</span>
                        {v.note && <p className="text-[12px] text-ink-2">{v.note}</p>}
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-2 tabular-nums">
                        {v.time ? (
                          <>
                            <Clock className="size-3.5 text-ink-3" />
                            {v.time}
                          </>
                        ) : v.status === 'due' ? (
                          <>
                            <CalendarClock className="size-3.5 text-ink-3" />
                            On today’s route
                          </>
                        ) : (
                          '–'
                        )}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </Card>

        {/* Side */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          <Card className="overflow-hidden p-0">
            <div className="p-5 pb-4">
              <CardHeader title="Location" subtitle={`${b.position[0].toFixed(5)}, ${b.position[1].toFixed(5)}`} />
            </div>
            <div className="relative mx-2 mb-2 h-[240px] overflow-hidden rounded-[18px]">
              <MapContainer center={b.position} zoom={17} scrollWheelZoom={false} className="absolute inset-0">
                <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
                {collector && (
                  <Polygon positions={collector.area} interactive={false} pathOptions={{ color: '#063B19', weight: 2, fillColor: '#063B19', fillOpacity: 0.08, dashArray: '5 4' }} />
                )}
                <CircleMarker center={b.position} radius={14} interactive={false} pathOptions={{ stroke: false, fillColor: '#D34E15', fillOpacity: 0.18 }} />
                <CircleMarker center={b.position} radius={7} interactive={false} pathOptions={{ color: '#fff', weight: 2.5, fillColor: '#D34E15', fillOpacity: 1 }} />
              </MapContainer>
            </div>
            <p className="flex items-start gap-2 px-5 pt-2 pb-5 text-[12px] text-ink-2">
              <Smartphone className="mt-0.5 size-3.5 shrink-0" />
              {b.qr === 'active' ? 'GPS locked at the collector’s first QR scan. Scans taken far from this spot are marked GPS unverified.' : 'Approximate (from the property). The exact GPS is locked at the collector’s first QR scan.'}
            </p>
          </Card>

          <Card className="p-5">
            <CardHeader title="Collector" />
            {collector ? (
              <Link to={`/collectors/${collector.id}`} className="mt-4 flex items-center gap-3 rounded-2xl border border-line p-3 transition-colors hover:bg-sunken">
                <Avatar initials={collector.initials} index={ci} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{collector.name}</span>
                  <span className="block truncate text-[12px] text-ink-2">
                    {contractors.find((k) => k.id === collector.contractorId)?.name} · {zoneName(collector.zoneId)}
                  </span>
                </span>
                <ChevronRight className="size-4 text-ink-3" />
              </Link>
            ) : (
              <p className="mt-3 text-[13px] text-ink-2">Not assigned yet.</p>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader title="Details" />
            <dl className="mt-3 divide-y divide-line text-[13px]">
              {[
                ['Property', b.property],
                ['Zone', zoneName(b.zoneId)],
                ['Waste type', b.wasteType],
                ['Size', b.size],
                ['QR code', b.qrCode ? `${b.qrCode} · ${qrLabel.toLowerCase()}` : 'No code assigned yet'],
                ['Registered', b.createdAt > 1e12 ? 'Today' : 'Pilot launch'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-2">{k}</dt>
                  <dd className="text-right font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            {b.qr !== 'active' && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-info-50 p-3 text-[12px] text-ink">
                <QrCode className="mt-0.5 size-3.5 shrink-0 text-info" />
                Waiting for the collector to scan and activate the QR at the property.
              </p>
            )}
            <Link to={b.qrCode ? `/qr-codes/${b.qrCode}` : '/qr-codes'} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline">
              <QrCode className="size-4" />
              {b.qrCode ? `Open ${b.qrCode} · scans and label` : 'Generate a QR code'}
            </Link>
          </Card>
        </div>
      </div>

      {editing && (
        <EditBin
          b={b}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            setToast('Bin updated')
          }}
        />
      )}
      <AssignDialog
        open={assigning}
        bins={[b]}
        onClose={() => setAssigning(false)}
        onConfirm={(cid) => {
          assignBins([b.id], cid)
          setAssigning(false)
          setToast(`${b.id} assigned to ${collectors.find((c) => c.id === cid)?.name}`)
        }}
      />
      {retiring && (
        <ReasonDialog
          title={`Retire ${b.id}?`}
          subtitle={`${b.property}. The bin leaves every list, map and route${collector ? `, and ${collector.name} stops collecting it` : ''}${b.qrCode ? `. Its label ${b.qrCode} is retired too` : ''}.`}
          reasons={['Damaged beyond repair', 'Removed from the property', 'Property demolished or vacant', 'Registered by mistake']}
          confirmLabel="Retire bin"
          onClose={() => setRetiring(false)}
          onConfirm={(reason) => {
            retireBin(b.id, reason)
            setRetiring(false)
            setToast(`${b.id} retired`)
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
