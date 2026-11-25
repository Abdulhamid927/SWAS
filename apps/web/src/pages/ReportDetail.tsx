import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { MapContainer, TileLayer, CircleMarker } from 'react-leaflet'
import { ArrowLeft, UserRoundCog, Camera, Phone, Smartphone, ChevronRight, Check, AlarmClock, ImageOff } from 'lucide-react'
import { Card, CardHeader, Avatar, StatusChip, statusMeta, cx } from '../components/ui'
import { Modal, Button, Toast } from '../components/overlay'
import { KindIcon } from '../components/ReportBits'
import { statusChip } from './Reports'
import { useBins, zoneName } from '../data/binStore'
import { useCollectors } from '../data/collectorStore'
import { useUsers } from '../data/userStore'
import { useReports, isOpen, isOverdue, assignReport, ago, dueText, fmtDateTime, slaHours, type Report } from '../data/reportStore'

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'bad' | 'good' }) {
  return (
    <Card className="p-5">
      <p className="text-[13px] font-medium text-ink-2">{label}</p>
      <p className={cx('mt-2 text-[24px] leading-none font-semibold tracking-[-0.02em]', tone === 'bad' && 'text-bad', tone === 'good' && 'text-good')}>{value}</p>
      <p className="mt-2 text-[12px] text-ink-2">{sub}</p>
    </Card>
  )
}

function AssignModal({ r, open, onClose, onDone }: { r: Report; open: boolean; onClose: () => void; onDone: (name: string) => void }) {
  const collectors = useCollectors()
  const bins = useBins()
  const binCollector = bins.find((b) => b.id === r.binId)?.collectorId ?? null
  // The bin's own collector first, then others in the same zone, then everyone
  const sorted = [...collectors].sort((a, b) => Number(b.id === binCollector) - Number(a.id === binCollector) || Number(b.zoneId === r.zoneId) - Number(a.zoneId === r.zoneId))
  const [pick, setPick] = useState<string | null>(r.assignedTo ?? binCollector)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={r.assignedTo ? 'Reassign report' : 'Assign to a collector'}
      subtitle="The collector sees it in their app as a task for this property."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={!pick} className="disabled:opacity-40" onClick={() => pick && (assignReport(r.id, pick), onDone(collectors.find((c) => c.id === pick)!.name))}>
            <Check className="size-4" strokeWidth={2.5} />
            Assign
          </Button>
        </>
      }
    >
      <ul className="flex max-h-[340px] flex-col gap-1.5 overflow-y-auto">
        {sorted.slice(0, 12).map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setPick(c.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left', pick === c.id ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}>
              <Avatar initials={c.initials} index={collectors.indexOf(c)} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold">{c.name}</span>
                <span className="block text-[12px] text-ink-2">{zoneName(c.zoneId)}{c.onDuty ? ' · on duty' : ' · off today'}</span>
              </span>
              {c.id === binCollector && <StatusChip tone="good">Bin’s collector</StatusChip>}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

export function ReportDetail() {
  const { id } = useParams()
  const reports = useReports()
  const bins = useBins()
  const collectors = useCollectors()
  const users = useUsers()
  const [assigning, setAssigning] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const r = reports.find((x) => x.id === id)
  if (!r) {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <h1 className="text-[22px] font-semibold">Report not found</h1>
        <p className="mt-2 text-[14px] text-ink-2">It may have been logged in an earlier session. Prototype data resets when the page reloads.</p>
        <Link to="/reports" className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-white">
          <ArrowLeft className="size-4" />
          Back to reports
        </Link>
      </Card>
    )
  }

  const now = Date.now()
  const open = isOpen(r)
  const overdue = isOverdue(r, now)
  const bin = bins.find((b) => b.id === r.binId) ?? null
  const collector = collectors.find((c) => c.id === r.assignedTo) ?? null
  const user = users.find((u) => u.id === r.userId) ?? null
  const others = reports.filter((x) => x.property === r.property && x.id !== r.id).slice(0, 4)
  const tookH = r.resolvedAt ? (r.resolvedAt.getTime() - r.createdAt.getTime()) / 3_600_000 : null

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div>
        <Link to="/reports" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" />
          Reports
        </Link>
      </div>

      {/* Header */}
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <KindIcon kind={r.kind} size={30} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">{r.kind}</h1>
            <span className="font-mono text-[14px] font-semibold text-ink-3">{r.id}</span>
            <StatusChip tone={statusChip[r.status].tone}>{statusChip[r.status].label}</StatusChip>
            {overdue && <StatusChip tone="bad">Overdue</StatusChip>}
          </div>
          <p className="mt-1.5 text-[13px] text-ink-2">
            {r.property} · {zoneName(r.zoneId)} · reported {ago(r.createdAt, now).toLowerCase()} by {r.reporter}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {open && (
            <Button variant={r.assignedTo ? 'ghost' : 'primary'} onClick={() => setAssigning(true)}>
              <UserRoundCog className="size-4" />
              {r.assignedTo ? 'Reassign collector' : 'Assign a collector'}
            </Button>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Response" value={open ? dueText(r, now) : 'Resolved'} sub={open ? `Target ${slaHours[r.kind]} h · due ${fmtDateTime(r.dueAt)}` : `Took ${tookH! < 1 ? `${Math.round(tookH! * 60)} min` : `${tookH!.toFixed(1)} h`} · target ${slaHours[r.kind]} h`} tone={overdue ? 'bad' : !open && tookH! <= slaHours[r.kind] ? 'good' : undefined} />
        <Kpi label="Assigned to" value={collector ? collector.name.split(' ')[0] : 'Nobody'} sub={collector ? collector.name : 'Assign a collector'} tone={!collector && open ? 'bad' : undefined} />
        <Kpi label="Bin today" value={bin ? statusMeta[bin.status === 'new' ? 'pending' : bin.status].label : 'No bin'} sub={bin ? `${bin.id} · last collected ${bin.lastCollected ?? 'never'}` : 'No bin registered here'} />
        <Kpi label="Photos" value={String(Number(r.photo) + Number(r.afterPhoto))} sub={[r.photo && 'from resident', r.afterPhoto && 'after fix'].filter(Boolean).join(' · ') || 'None yet'} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          {/* What the resident said */}
          <Card className="p-5">
            <CardHeader title="What the resident said" subtitle={`${fmtDateTime(r.createdAt)} · resident app`} />
            <blockquote className="mt-4 rounded-2xl bg-sunken p-4 text-[15px] leading-relaxed">“{r.note}”</blockquote>
            {r.photo ? (
              <div className="mt-3 flex h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-[repeating-linear-gradient(45deg,var(--color-sunken)_0_10px,transparent_10px_20px)] text-[13px] text-ink-2">
                <Camera className="size-6 text-ink-3" />
                Photo from the resident
                <span className="text-[11px] text-ink-3">Sample data · no real photo in the prototype</span>
              </div>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-[12px] text-ink-3">
                <ImageOff className="size-4" />
                No photo with this report
              </p>
            )}
          </Card>

          {/* Field result: comes from the collector app */}
          <Card className="p-5">
            <CardHeader title="Result from the field" subtitle={r.status === 'resolved' ? `Uploaded from the collector app · ${fmtDateTime(r.resolvedAt!)}` : 'The collector resolves this in their app; the result uploads here.'} />
            {r.status === 'resolved' ? (
              <>
                <div className="mt-4 rounded-2xl bg-good-50 p-4 text-[14px]">
                  <span className="font-semibold">{collector?.name ?? 'Collector'}: </span>
                  {r.resolution}
                </div>
                {r.afterPhoto && (
                  <div className="mt-3 flex h-[150px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-[repeating-linear-gradient(45deg,var(--color-sunken)_0_10px,transparent_10px_20px)] text-[13px] text-ink-2">
                    <Camera className="size-6 text-ink-3" />
                    Photo after the fix, taken by the collector
                    <span className="text-[11px] text-ink-3">Sample data · no real photo in the prototype</span>
                  </div>
                )}
              </>
            ) : (
              <p className={cx('mt-4 rounded-2xl px-4 py-5 text-center text-[13px]', collector ? 'bg-info-50 text-ink' : 'bg-warn-50 text-ink')}>
                {collector ? `Waiting for ${collector.name} to sort it out and resolve it from the collector app.` : 'No collector yet. Assign one so it gets sorted out.'}
              </p>
            )}
          </Card>

          {/* Timeline */}
          <Card className="p-5">
            <CardHeader title="Timeline" />
            <ol className="mt-4 flex flex-col">
              {[...r.events].reverse().map((e, i, arr) => (
                <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < arr.length - 1 && <span className="absolute top-6 left-[11px] h-[calc(100%-20px)] w-0.5 bg-line" />}
                  <span className={cx('relative mt-0.5 size-6 shrink-0 rounded-full border-4 border-surface', e.tone === 'good' ? 'bg-good' : e.tone === 'bad' ? 'bg-bad' : e.tone === 'info' ? 'bg-info' : 'bg-ink-3')} />
                  <span>
                    <span className="block text-[14px] font-semibold">{e.text}</span>
                    <span className="block text-[12px] text-ink-2">{fmtDateTime(e.at)} · {e.by}</span>
                  </span>
                </li>
              ))}
              {overdue && (
                <li className="mt-4 flex items-center gap-2 rounded-2xl bg-bad-50 px-3 py-2.5 text-[13px] font-medium text-bad">
                  <AlarmClock className="size-4" />
                  {dueText(r, now)}. Target was {slaHours[r.kind]} hours.
                </li>
              )}
            </ol>
          </Card>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-4">
          {/* Where */}
          <Card className="overflow-hidden p-0">
            <div className="p-5 pb-3">
              <CardHeader title="Location" subtitle={`${r.property} · ${zoneName(r.zoneId)}`} />
            </div>
            <div className="relative mx-2 mb-2 h-[200px] overflow-hidden rounded-[18px]">
              <MapContainer center={r.position} zoom={17} scrollWheelZoom={false} className="absolute inset-0">
                <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
                <CircleMarker center={r.position} radius={14} interactive={false} pathOptions={{ stroke: false, fillColor: overdue ? '#d23c3c' : '#D34E15', fillOpacity: 0.2 }} />
                <CircleMarker center={r.position} radius={7} interactive={false} pathOptions={{ color: '#fff', weight: 2.5, fillColor: overdue ? '#d23c3c' : '#D34E15', fillOpacity: 1 }} />
              </MapContainer>
            </div>
            {bin && (
              <Link to={`/bins/${bin.id}`} className="mx-5 mt-3 mb-5 flex items-center gap-3 rounded-2xl border border-line p-3 hover:bg-sunken">
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">{bin.id}</span>
                  <span className="block text-[12px] text-ink-2">{bin.wasteType} · {bin.size}</span>
                </span>
                <ChevronRight className="size-4 text-ink-3" />
              </Link>
            )}
          </Card>

          {/* People */}
          <Card className="p-5">
            <CardHeader title="People" />
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex items-center gap-3 rounded-2xl px-1 py-1.5">
                {user ? <Avatar initials={user.initials} index={users.indexOf(user)} size={36} /> : <span className="grid size-9 place-items-center rounded-full bg-sunken text-ink-3"><Phone className="size-4" /></span>}
                <span className="min-w-0 flex-1 text-[13px]">
                  <span className="block text-ink-2">Reported by</span>
                  {user ? <Link to={`/users/${user.id}`} className="font-semibold hover:underline">{r.reporter}</Link> : <span className="font-semibold">{r.reporter}</span>}
                  <span className="block text-[12px] text-ink-2">{r.phone}</span>
                </span>
                <Smartphone className="size-4 text-ink-3" aria-label="Resident app" />
              </div>
              {collector ? (
                <Link to={`/collectors/${collector.id}`} className="flex items-center gap-3 rounded-2xl px-1 py-1.5 hover:bg-sunken">
                  <Avatar initials={collector.initials} index={collectors.indexOf(collector)} size={36} />
                  <span className="text-[13px]">
                    <span className="block text-ink-2">Assigned collector</span>
                    <span className="font-semibold">{collector.name}</span>
                  </span>
                </Link>
              ) : (
                open && (
                  <button type="button" onClick={() => setAssigning(true)} className="rounded-2xl border border-dashed border-ink-3 px-3 py-2.5 text-[13px] font-semibold text-ink-2 hover:border-brand hover:text-brand">
                    Assign a collector
                  </button>
                )
              )}
            </div>
          </Card>

          {/* Other reports at this property */}
          <Card className="p-5">
            <CardHeader title="Same property" subtitle={others.length ? `${others.length} other report${others.length === 1 ? '' : 's'}` : 'No other reports here'} />
            {others.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5">
                {others.map((o) => (
                  <li key={o.id}>
                    <Link to={`/reports/${o.id}`} className="flex items-center gap-3 rounded-2xl px-1 py-1.5 hover:bg-sunken">
                      <KindIcon kind={o.kind} size={14} />
                      <span className="min-w-0 flex-1 text-[13px]">
                        <span className="block font-semibold">{o.kind}</span>
                        <span className="block text-[12px] text-ink-2">{ago(o.createdAt, now)}</span>
                      </span>
                      <StatusChip tone={statusChip[o.status].tone}>{statusChip[o.status].label}</StatusChip>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <AssignModal key={`a-${r.assignedTo}`} r={r} open={assigning} onClose={() => setAssigning(false)} onDone={(name) => (setAssigning(false), setToast(`Assigned to ${name}`))} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
