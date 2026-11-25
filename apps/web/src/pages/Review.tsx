import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip } from 'react-leaflet'
import { FilePenLine, GitMerge, Check, X, Camera, ArrowRight, Trash2, Ruler, Recycle, Phone, Inbox } from 'lucide-react'
import { Card, StatusChip, Avatar, cx } from '../components/ui'
import { Button, Toast } from '../components/overlay'
import { zoneName } from '../data/binStore'
import { getCollector } from '../data/collectorStore'
import { useCorrections, useMerges, decideCorrection, decideMerge, correctionLabel, type CorrectionRequest, type CorrectionKind, type MergeCase } from '../data/reviewStore'

/* ------------------------------------------------------------------
   Review: changes collectors send from the field. Nothing changes in
   the records until the admin approves it.
------------------------------------------------------------------- */

type Tab = 'corrections' | 'merges'

const kindIcon: Record<CorrectionKind, typeof Trash2> = { status: Trash2, size: Ruler, wasteType: Recycle, phone: Phone }

function Who({ collectorId, when }: { collectorId: string; when: string }) {
  const c = getCollector(collectorId)
  return (
    <span className="inline-flex items-center gap-2 text-[12px] text-ink-2">
      {c && <Avatar initials={c.initials} size={22} index={Number(c.id.split('-')[1])} />}
      <span>
        {c ? <Link to={`/collectors/${c.id}`} className="font-semibold text-ink hover:underline">{c.name}</Link> : 'A collector'} · {when}
      </span>
    </span>
  )
}

function Decided({ status, when }: { status: string; when: string | null }) {
  const meta: Record<string, { label: string; tone: 'good' | 'idle' | 'info' }> = {
    approved: { label: 'Approved', tone: 'good' },
    declined: { label: 'Declined', tone: 'idle' },
    merged: { label: 'Merged', tone: 'good' },
    separate: { label: 'Kept both', tone: 'info' },
  }
  return (
    <span className="flex items-center gap-2">
      <StatusChip tone={meta[status].tone}>{meta[status].label}</StatusChip>
      {when && <span className="text-[12px] text-ink-3">{when}</span>}
    </span>
  )
}

/* ---------------- Correction request ---------------- */
function CorrectionCard({ c, onDone }: { c: CorrectionRequest; onDone: (msg: string) => void }) {
  const Icon = kindIcon[c.kind]
  const pending = c.status === 'pending'
  return (
    <Card className={cx('p-5', !pending && 'opacity-80')}>
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand">
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] font-semibold">{correctionLabel[c.kind]}</h3>
            <span className="font-mono text-[12px] font-semibold text-ink-3">{c.id}</span>
          </div>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {c.userId ? <Link to={`/users/${c.userId}`} className="hover:underline">{c.property}</Link> : c.property} · {zoneName(c.zoneId)}
            {c.binId && (
              <>
                {' · '}
                <Link to={`/bins/${c.binId}`} className="font-mono hover:underline">{c.binId}</Link>
              </>
            )}
          </p>
        </div>
        {pending ? (
          <div className="flex gap-2">
            <Button variant="ghost" className="h-10 px-4" onClick={() => { decideCorrection(c.id, false); onDone(`${c.id} declined · record unchanged`) }}>
              <X className="size-4" />
              Decline
            </Button>
            <Button className="h-10 px-4" onClick={() => { decideCorrection(c.id, true); onDone(`${correctionLabel[c.kind]} updated`) }}>
              <Check className="size-4" />
              Approve change
            </Button>
          </div>
        ) : (
          <Decided status={c.status} when={c.decided} />
        )}
      </div>

      {/* What changes */}
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-sunken px-4 py-3 text-[14px]">
        <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Change</span>
        <span className="text-ink-2 line-through decoration-ink-3">{c.from}</span>
        <ArrowRight className="size-4 text-ink-3" />
        <span className="font-semibold text-good">{c.to}</span>
      </div>

      <p className="mt-3 text-[14px] leading-relaxed text-ink">“{c.note}”</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Who collectorId={c.collectorId} when={c.submitted} />
        <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium', c.photo ? 'bg-brand-50 text-brand' : 'bg-sunken text-ink-3')}>
          <Camera className="size-3.5" />
          {c.photo ? 'Photo attached' : 'No photo'}
        </span>
      </div>
    </Card>
  )
}

/* ---------------- Registration merge ---------------- */
function Side({ title, tone, name, phone, property, sameName, samePhone, extra }: { title: string; tone: 'old' | 'new'; name: string | null; phone: string | null; property: string; sameName: boolean; samePhone: boolean; extra: string }) {
  const hl = 'rounded bg-accent-50 px-1 font-semibold text-accent-dark'
  return (
    <div className="min-w-0 flex-1 rounded-2xl border border-line p-4">
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">
        <span className={cx('size-2.5 rounded-full', tone === 'old' ? 'bg-brand' : 'bg-accent')} />
        {title}
      </div>
      <div className="mt-2 text-[15px] font-semibold">{property}</div>
      <dl className="mt-2 grid grid-cols-[72px_1fr] gap-y-1 text-[13px]">
        <dt className="text-ink-3">Resident</dt>
        <dd><span className={cx(sameName && hl)}>{name ?? 'None registered'}</span></dd>
        <dt className="text-ink-3">Phone</dt>
        <dd className="tabular-nums"><span className={cx(samePhone && hl)}>{phone ?? '—'}</span></dd>
      </dl>
      <div className="mt-2 text-[12px] text-ink-2">{extra}</div>
    </div>
  )
}

function MergeMap({ m }: { m: MergeCase }) {
  const a = m.existing.position
  const b = m.incoming.position
  const center: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return (
    <div className="relative h-[180px] overflow-hidden rounded-[18px] lg:h-auto lg:min-h-[180px] lg:w-[240px] lg:shrink-0">
      <MapContainer center={center} zoom={18} scrollWheelZoom={false} zoomControl={false} attributionControl={false} className="absolute inset-0">
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
        <Polyline positions={[a, b]} pathOptions={{ color: '#121714', weight: 1.5, dashArray: '4 4' }}>
          <Tooltip permanent direction="center" className="swas-map-label swas-map-label--area">{m.distance} m</Tooltip>
        </Polyline>
        <CircleMarker center={a} radius={8} pathOptions={{ color: '#fff', weight: 2.5, fillColor: '#063B19', fillOpacity: 1 }} />
        <CircleMarker center={b} radius={8} pathOptions={{ color: '#fff', weight: 2.5, fillColor: '#D34E15', fillOpacity: 1 }} />
      </MapContainer>
    </div>
  )
}

function MergeCard({ m, onDone }: { m: MergeCase; onDone: (msg: string) => void }) {
  const pending = m.status === 'pending'
  const sameName = m.existing.name === m.incoming.name
  const samePhone = m.existing.phone === m.incoming.phone
  return (
    <Card className={cx('p-5', !pending && 'opacity-80')}>
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand">
          <GitMerge className="size-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] font-semibold">Possible duplicate property</h3>
            <span className="font-mono text-[12px] font-semibold text-ink-3">{m.id}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {m.reasons.map((r) => (
              <span key={r} className="rounded-full bg-sunken px-2.5 py-0.5 text-[12px] font-medium text-ink-2">{r}</span>
            ))}
          </div>
        </div>
        {pending ? (
          <div className="flex gap-2">
            <Button variant="ghost" className="h-10 px-4" onClick={() => { decideMerge(m.id, false); onDone(`Kept both · ${m.incoming.property} added as a new property`) }}>
              Keep both
            </Button>
            <Button className="h-10 px-4" onClick={() => { decideMerge(m.id, true); onDone(`Merged into ${m.existing.property}`) }}>
              <GitMerge className="size-4" />
              Merge
            </Button>
          </div>
        ) : (
          <Decided status={m.status} when={m.decided} />
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3 lg:flex-row">
        <Side
          title="Already registered"
          tone="old"
          name={m.existing.name}
          phone={m.existing.phone}
          property={m.existing.property}
          sameName={sameName}
          samePhone={samePhone}
          extra={`${zoneName(m.existing.zoneId)} · ${m.existing.bins} ${m.existing.bins === 1 ? 'bin' : 'bins'}`}
        />
        <Side
          title="New from the field"
          tone="new"
          name={m.incoming.name}
          phone={m.incoming.phone}
          property={m.incoming.property}
          sameName={sameName}
          samePhone={samePhone}
          extra={`Registered ${m.incoming.registered.toLowerCase().startsWith('today') || m.incoming.registered.toLowerCase().startsWith('yesterday') ? m.incoming.registered.toLowerCase() : `on ${m.incoming.registered}`}`}
        />
        <MergeMap m={m} />
      </div>
      <div className="mt-3">
        <Who collectorId={m.incoming.collectorId} when={`registered ${m.incoming.registered.toLowerCase()}`} />
      </div>
    </Card>
  )
}

/* ---------------- Page ---------------- */
export function Review() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'merges' ? 'merges' : 'corrections'
  const setTab = (t: Tab) => setParams(t === 'corrections' ? {} : { tab: t }, { replace: true })
  const [toast, setToast] = useState<string | null>(null)
  const corrections = useCorrections()
  const merges = useMerges()

  const pendingC = corrections.filter((c) => c.status === 'pending')
  const pendingM = merges.filter((m) => m.status === 'pending')
  const doneC = corrections.filter((c) => c.status !== 'pending')
  const doneM = merges.filter((m) => m.status !== 'pending')
  const pendingCount = tab === 'corrections' ? pendingC.length : pendingM.length

  const tabs: { value: Tab; label: string; icon: typeof Inbox; count: number; hint: string }[] = [
    { value: 'corrections', label: 'Correction requests', icon: FilePenLine, count: pendingC.length, hint: 'Collectors asked to fix synced records' },
    { value: 'merges', label: 'Registration merges', icon: GitMerge, count: pendingM.length, hint: 'Possible duplicate properties from the field' },
  ]

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">Review</h1>
        <p className="mt-1 text-[14px] text-ink-2">Changes collectors send from the field. Records only change when you approve them.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4" role="tablist">
        {tabs.map(({ value, label, icon: Icon, count, hint }) => {
          const active = tab === value
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(value)}
              className={cx('flex items-center gap-4 rounded-card bg-surface p-4 text-left shadow-card transition-all', active ? 'shadow-pop ring-[1.5px] ring-brand/80' : 'hover:-translate-y-0.5 hover:shadow-pop')}
            >
              <span className={cx('hidden size-12 shrink-0 place-items-center rounded-2xl sm:grid', active ? 'bg-brand text-white' : 'bg-brand-50 text-brand')}>
                <Icon className="size-5" strokeWidth={1.75} />
              </span>
              <span className="min-w-0">
                <span className="flex items-baseline gap-2">
                  <span className="text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{count}</span>
                  <span className="text-[14px] font-semibold">{label}</span>
                </span>
                <span className="mt-1 block truncate text-[12px] text-ink-2">{hint}</span>
              </span>
            </button>
          )
        })}
      </div>

      <section className="flex flex-col gap-4" aria-label="Waiting for you">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
          Waiting for you <span className="font-normal text-ink-3">· {pendingCount}</span>
        </h2>
        {pendingCount === 0 && (
          <Card className="flex flex-col items-center gap-2 p-10 text-center">
            <Check className="size-6 text-good" />
            <p className="text-[15px] font-semibold">All caught up</p>
            <p className="text-[13px] text-ink-2">New requests appear here when collectors send them.</p>
          </Card>
        )}
        {tab === 'corrections' ? pendingC.map((c) => <CorrectionCard key={c.id} c={c} onDone={setToast} />) : pendingM.map((m) => <MergeCard key={m.id} m={m} onDone={setToast} />)}
      </section>

      <section className="flex flex-col gap-4" aria-label="Decided">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
          Decided <span className="font-normal text-ink-3">· {tab === 'corrections' ? doneC.length : doneM.length}</span>
        </h2>
        {tab === 'corrections' ? doneC.map((c) => <CorrectionCard key={c.id} c={c} onDone={setToast} />) : doneM.map((m) => <MergeCard key={m.id} m={m} onDone={setToast} />)}
      </section>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
