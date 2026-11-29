/* ------------------------------------------------------------------
   Reports: problems collectors log in the field (closed by them with an
   after photo), and reports residents send from their dashboard.
   - Residents' reports: the office replies, sets "We're on it", resolves
     with a note, and can send the report to a collector as a job.
   - Disputed pickups: the office decides "Pickup confirmed" or "Pickup
     didn't happen" (the scan is then marked not collected; the original
     is kept). Disputes and problems with a collector never go to a collector.
   The office always sees which resident made a report.
------------------------------------------------------------------- */
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, MapPin, ChevronDown, House, MessageSquare, Send, Hourglass, CircleCheck, Truck, ThumbsUp, ThumbsDown, ExternalLink } from 'lucide-react'
import { Card, CardHeader, PillToggle, StatusChip, cx } from '../../components/ui'
import { Dropdown, MenuOption } from '../../components/Dropdown'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { useRole } from '../../auth/auth'
import { api, useApi, ApiError, NEVER_A_JOB, type Collector, type HouseholdDetail, type Report, type ReportDetail } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, RowLink, Loading, fmtDate, fmtDateTime, ago, RESULT_LABEL, RESULT_TONE } from '../ui'
import { PilotMap } from '../PilotMap'
import { PhotoImg, PhotoViewer } from './Households'
import { Face } from '../pictures'

export function PilotReports() {
  return (
    <PilotGate>
      <List />
    </PilotGate>
  )
}

function hoursBetween(a: string, b: string) {
  const h = (new Date(b).getTime() - new Date(a).getTime()) / 3600_000
  return h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`
}

const isDispute = (r: Pick<Report, 'kind'>) => r.kind === 'Disputed pickup'

/** Open / We're on it / Resolved, with how long it has been */
function ReportStatus({ r, long }: { r: Report; long?: boolean }) {
  if (r.status === 'resolved') return <StatusChip tone="good">{long || !r.resolved_at ? 'Resolved' : `Resolved in ${hoursBetween(r.reported_at, r.resolved_at)}`}</StatusChip>
  if (r.status === 'in_progress') return <StatusChip tone="info">We’re on it</StatusChip>
  return <StatusChip tone="bad">{long ? 'Open' : `Open · ${ago(r.reported_at)}`}</StatusChip>
}

/** Small marker on residents' reports, so they're never mistaken for a collector's */
function FromResident() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-info-50 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-info">
      <House className="size-3" /> From a resident
    </span>
  )
}

type From = 'all' | 'collector' | 'resident'
const FROM: { value: From; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'collector', label: 'From collectors' },
  { value: 'resident', label: 'From residents' },
]

function List() {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? 'all'
  const from = (params.get('from') as From | null) ?? 'all'
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        if (v === 'all') p.delete(k)
        else p.set(k, v)
        return p
      },
      { replace: true },
    )
  const qs = new URLSearchParams()
  if (status !== 'all') qs.set('status', status)
  if (from !== 'all') qs.set('from', from)
  const query = qs.toString()
  const { data, error, loading, reload } = useApi<{ reports: Report[] }>(`/reports${query ? `?${query}` : ''}`, { pollMs: 30_000 })
  const rows = data?.reports ?? []
  const fromLabel = (FROM.find((f) => f.value === from) ?? FROM[0]).label
  return (
    <div>
      <PageHeader title="Reports" subtitle="Problems logged by collectors in the field, and reports and disputed pickups from residents.">
        <PillToggle
          options={[
            { value: 'all', label: 'All' },
            { value: 'open', label: 'Open' },
            { value: 'in_progress', label: 'We’re on it' },
            { value: 'resolved', label: 'Resolved' },
          ]}
          value={status}
          onChange={(v) => set('status', v)}
        />
        <Dropdown
          label={`Who sent them: ${fromLabel}`}
          align="right"
          width={220}
          trigger={(open) => (
            <span className={cx('inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition-colors', from !== 'all' ? 'swas-gloss bg-brand text-white' : open ? 'bg-line' : 'bg-sunken hover:bg-line')}>
              {fromLabel}
              <ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} />
            </span>
          )}
        >
          {(close) =>
            FROM.map((f) => (
              <MenuOption key={f.value} selected={f.value === from} onClick={() => (set('from', f.value), close())}>
                {f.label}
              </MenuOption>
            ))
          }
        </Dropdown>
      </PageHeader>
      <ErrorLine error={error} onRetry={reload} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : rows.length ? (
          <Table head={['Report', 'Where', 'Status', 'Reported', 'By', 'Photos']}>
            {rows.map((r) => (
              <tr key={r.id} className={cx(isDispute(r) && r.status !== 'resolved' && 'bg-warn-50/60')}>
                <td>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <RowLink to={`/reports/${r.id}`}>{r.kind}</RowLink>
                    {r.reporter === 'resident' && <FromResident />}
                  </div>
                  {r.note && <div className="max-w-[320px] truncate text-[12px] text-ink-2">{r.note}</div>}
                </td>
                <td>{r.address ?? (r.bin_code ? r.bin_code : 'GPS only')}</td>
                <td>
                  <ReportStatus r={r} />
                </td>
                <td className="whitespace-nowrap">{fmtDateTime(r.reported_at)}</td>
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    {r.reporter === 'resident' ? <Face kind="household" id={r.reported_by?.property_id} name={r.reported_by?.name} size={24} /> : <Face kind="collector" id={r.collector_id} name={r.collector_name} size={24} />}
                    {r.reporter === 'resident' ? (r.reported_by?.name ?? 'A resident') : r.collector_name}
                  </span>
                </td>
                <td className="tabular-nums">{r.photos?.length ?? 0}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="No reports">
            {status === 'open' ? 'Nothing is open right now.' : from === 'resident' ? 'Residents report problems from their dashboard. They show up here.' : 'Collectors report problems from the app, and residents from their dashboard. They show up here.'}
          </Empty>
        )}
      </Card>
    </div>
  )
}

export function PilotReportPage() {
  return (
    <PilotGate>
      <Detail />
    </PilotGate>
  )
}

function Detail() {
  const { id = '' } = useParams()
  const { data, error, loading, reload } = useApi<ReportDetail>(`/reports/${id}`)
  const [photo, setPhoto] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const canAct = useRole() !== 'viewer'
  if (loading && !data) return <Loading />
  if (!data) return <ErrorLine error={error ?? new ApiError(404, 'Report not found.')} />
  const { report: r, photos, replies, scan } = data
  const resident = r.reporter === 'resident'
  const before = photos.filter((p) => p.owner_type === 'report')
  const after = photos.filter((p) => p.owner_type === 'report_after')
  const done = (m: string) => (setToast(m), void reload())
  const photoGroups = ([
    [resident ? 'From the resident' : 'Before', before],
    ['After', after],
  ] as const).filter(([, list]) => !resident || list.length > 0)
  return (
    <div>
      <Link to="/reports" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Reports
      </Link>
      <PageHeader title={r.kind} subtitle={resident ? `From a resident, ${fmtDateTime(r.reported_at)}` : `Reported ${fmtDateTime(r.reported_at)} by ${r.collector_name}`}>
        {resident && <FromResident />}
        <ReportStatus r={r} long />
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          {isDispute(r) && <DisputeCard r={r} scan={scan} canAct={canAct && r.status !== 'resolved'} onDone={done} />}
          <Card className="p-5">
            <CardHeader title="What was reported" />
            <p className="mt-3 text-[15px] break-words">{r.note || <span className="text-ink-3">No note</span>}</p>
            <dl className="mt-4 grid gap-3 text-[13px] sm:grid-cols-2">
              {resident && (
                <div>
                  <dt className="text-ink-2">Made by</dt>
                  <dd className="flex flex-wrap items-center gap-x-1 font-semibold">
                    <Face kind="household" id={r.reported_by?.property_id} name={r.reported_by?.name} size={28} />
                    <span className="ml-1">{r.reported_by?.name ?? 'A resident'}</span>
                    {r.reported_by?.property_id && (
                      <>
                        {', '}
                        <RowLink to={`/households/${r.reported_by.property_id}`}>{r.reported_by.address ?? 'open household'}</RowLink>
                      </>
                    )}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-ink-2">Bin</dt>
                <dd className="font-semibold">{r.bin_code ?? '-'}</dd>
              </div>
              {!resident && (
                <div>
                  <dt className="text-ink-2">Household</dt>
                  <dd className="font-semibold">{r.property_id ? <RowLink to={`/households/${r.property_id}`}>{r.address}</RowLink> : '-'}</dd>
                </div>
              )}
              {r.subject_collector && !isDispute(r) && (
                <div>
                  <dt className="text-ink-2">About the collector</dt>
                  <dd className="font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Face kind="collector" id={r.subject_collector.id} name={r.subject_collector.name} size={28} />
                      <RowLink to={`/collectors/${r.subject_collector.id}`}>
                        {r.subject_collector.name} ({r.subject_collector.code})
                      </RowLink>
                    </span>
                  </dd>
                </div>
              )}
              {r.missed_date && (
                <div>
                  <dt className="text-ink-2">Pickup day missed</dt>
                  <dd className="font-semibold">{fmtDate(r.missed_date)}</dd>
                </div>
              )}
              <div>
                <dt className="text-ink-2">Arrived on server</dt>
                <dd className="font-semibold">{fmtDateTime(r.received_at)}</dd>
              </div>
              {r.resolved_at && (
                <div>
                  <dt className="text-ink-2">Resolved</dt>
                  <dd className="font-semibold">
                    {fmtDateTime(r.resolved_at)} · {hoursBetween(r.reported_at, r.resolved_at)}
                  </dd>
                </div>
              )}
            </dl>
            {r.resolution && <p className="mt-4 rounded-2xl bg-good-50 px-4 py-3 text-[14px] break-words text-good">{r.resolution}</p>}
          </Card>

          {resident && <OfficeActions r={r} canAct={canAct} onDone={done} />}
          {resident && <Replies r={r} replies={replies} canAct={canAct} onDone={done} />}

          {photoGroups.length > 0 && (
            <Card className="p-5">
              <CardHeader title="Photos" subtitle={resident ? 'Sent by the resident with the report' : 'Before (when reported) and after (when resolved)'} />
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {photoGroups.map(([label, list]) => (
                  <div key={label}>
                    <p className="mb-2 text-[13px] font-semibold text-ink-2">{label}</p>
                    {list.length ? (
                      <div className="grid grid-cols-2 gap-2">
                        {list.map((p) => (
                          <button key={p.id} type="button" onClick={() => setPhoto(p.id)} className="aspect-square overflow-hidden rounded-2xl bg-sunken">
                            <PhotoImg id={p.id} className="size-full object-cover" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-2xl bg-sunken px-4 py-6 text-center text-[13px] text-ink-3">None yet</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
        <Card className="h-fit min-w-0 p-5">
          <CardHeader title="Location">
            {r.lat != null && (
              <a href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
                <MapPin className="size-3.5" /> Open in Maps
              </a>
            )}
          </CardHeader>
          <div className="mt-4">
            {r.lat != null && r.lng != null ? (
              <PilotMap height={320} points={[{ id: r.id, lat: r.lat, lng: r.lng, color: '#b42335', label: r.kind }]} />
            ) : (
              <Empty title={r.property_id ? 'At the household' : 'No GPS'}>{r.property_id && r.address ? r.address : undefined}</Empty>
            )}
          </div>
        </Card>
      </div>
      <PhotoViewer id={photo} onClose={() => setPhoto(null)} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

/* ======================= disputed pickup ======================= */
function DisputeCard({ r, scan, canAct, onDone }: { r: Report; scan: ReportDetail['scan']; canAct: boolean; onDone: (m: string) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const decide = async (decision: 'confirmed' | 'not_happened') => {
    if (note.trim().length < 3) return setErr('Write a short note on how you checked. The resident sees it.')
    setBusy(true)
    setErr(null)
    try {
      await api(`/reports/${r.id}/dispute`, { body: { decision, note: note.trim() } })
      onDone(decision === 'not_happened' ? 'Dispute upheld. The pickup no longer counts as collected.' : 'Pickup confirmed. The record stays as it is.')
    } catch (e) {
      // The server says why (already resolved, or not a disputed pickup); fall back only if it gave no words
      setErr((e as ApiError).message || 'Someone already decided on this one. Refresh to see the latest.')
      setBusy(false)
    }
  }
  const who = r.subject_collector
  return (
    <Card className={cx('p-5', r.status !== 'resolved' && 'ring-2 ring-warn/40')}>
      <CardHeader title="Disputed pickup" subtitle="The resident says this pickup didn’t happen. Check with the collector and the GPS before you decide." />
      <div className="mt-4 rounded-2xl bg-warn-50 p-4 text-[14px]">
        {scan ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[12px] text-ink-2">The pickup</dt>
              <dd className="font-semibold">
                {r.bin_code ?? 'Bin'}, {fmtDateTime(scan.scanned_at)}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-ink-2">Recorded as</dt>
              <dd className="flex flex-wrap items-center gap-1.5">
                <StatusChip tone={RESULT_TONE[scan.result]}>{RESULT_LABEL[scan.result]}</StatusChip>
                {scan.original_result && scan.original_result !== scan.result && <span className="text-[12px] text-ink-2">(was {RESULT_LABEL[scan.original_result]})</span>}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-ink-2">Collector</dt>
              <dd className="font-semibold">
                {who ? (
                  <RowLink to={`/collectors/${who.id}`}>
                    {who.name} ({who.code})
                  </RowLink>
                ) : scan.collector_name ? (
                  `${scan.collector_name} (${scan.collector_code})`
                ) : (
                  '-'
                )}
              </dd>
            </div>
            {r.property_id && (
              <div>
                <dt className="text-[12px] text-ink-2">Pickup history</dt>
                <dd>
                  <Link to={`/households/${r.property_id}`} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                    Open the household <ExternalLink className="size-3.5" />
                  </Link>
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-ink-2">The pickup this dispute is about can’t be found.</p>
        )}
      </div>
      {r.dispute_decision ? (
        <p className={cx('mt-4 flex items-start gap-2 rounded-2xl px-4 py-3 text-[14px] font-medium', r.dispute_decision === 'not_happened' ? 'bg-bad-50 text-bad' : 'bg-good-50 text-good')}>
          {r.dispute_decision === 'not_happened' ? <ThumbsDown className="mt-0.5 size-4 shrink-0" /> : <ThumbsUp className="mt-0.5 size-4 shrink-0" />}
          <span>
            {r.dispute_decision === 'not_happened' ? 'Decided: the pickup didn’t happen. It no longer counts as collected, and the original record is kept.' : 'Decided: the pickup was confirmed. The record stays as it is.'}
            {r.decided_at && <span className="block text-[12px] font-normal opacity-80">{fmtDateTime(r.decided_at)}</span>}
          </span>
        </p>
      ) : canAct ? (
        <div className="mt-4 flex flex-col gap-3">
          <Field label="Note for the record" hint="The resident sees it">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} placeholder="For example: the collector’s phone was 400 m away at that time" className={cx(inputCls, 'h-auto resize-none py-2.5')} />
          </Field>
          {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => void decide('confirmed')}>
              <ThumbsUp className="size-4" /> Pickup confirmed
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void decide('not_happened')}>
              <ThumbsDown className="size-4" /> Pickup didn’t happen
            </Button>
          </div>
          <p className="text-[12px] text-ink-2">“Pickup didn’t happen” marks the pickup as not collected and counts as an upheld dispute on the collector’s page. Either way the report is resolved.</p>
        </div>
      ) : (
        r.status !== 'resolved' && <p className="mt-4 text-[13px] text-ink-2">View only: an operations or super admin decides.</p>
      )}
    </Card>
  )
}

/* ======================= what the office does with a resident's report ======================= */
function OfficeActions({ r, canAct, onDone }: { r: Report; canAct: boolean; onDone: (m: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [resolving, setResolving] = useState(false)
  const [sending, setSending] = useState(false)
  const open = r.status !== 'resolved'
  const canBeJob = !NEVER_A_JOB.includes(r.kind)
  // Disputes are decided in their own card
  if (isDispute(r)) return null
  const setStatus = async (status: 'open' | 'in_progress') => {
    setBusy(true)
    setErr(null)
    try {
      await api(`/reports/${r.id}/status`, { body: { status } })
      onDone(status === 'in_progress' ? 'Marked “We’re on it”. The resident sees it.' : 'Back to open')
    } catch (e) {
      setErr((e as ApiError).status === 409 ? 'This report is already resolved. Refresh to see the latest.' : (e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card className="p-5">
      <CardHeader title="What the office is doing" subtitle={open ? 'The resident sees the status and your replies in their dashboard.' : 'This report is resolved.'} />
      {r.job && <JobStatus job={r.job} />}
      {canAct && open && (
        <div className="mt-4 flex flex-wrap gap-2">
          {r.status === 'open' ? (
            <Button variant="ghost" disabled={busy} onClick={() => void setStatus('in_progress')}>
              <Hourglass className="size-4" /> We’re on it
            </Button>
          ) : (
            !r.job && (
              <Button variant="ghost" disabled={busy} onClick={() => void setStatus('open')}>
                Back to open
              </Button>
            )
          )}
          {canBeJob && (
            <Button variant="ghost" disabled={busy} onClick={() => setSending(true)}>
              <Truck className="size-4" /> {r.job ? 'Send to another collector' : 'Send to a collector'}
            </Button>
          )}
          <Button disabled={busy} onClick={() => setResolving(true)}>
            <CircleCheck className="size-4" /> Resolve
          </Button>
        </div>
      )}
      {canAct && open && !canBeJob && <p className="mt-3 text-[12px] text-ink-2">Reports about a collector stay with the office and can’t be sent to a collector.</p>}
      {!canAct && open && <p className="mt-3 text-[13px] text-ink-2">View only: an operations or super admin replies and resolves.</p>}
      {err && <p className="mt-3 text-[13px] font-medium text-bad">{err}</p>}
      {resolving && <ResolveDialog r={r} onClose={() => setResolving(false)} onDone={(m) => (setResolving(false), onDone(m))} />}
      {sending && <JobDialog r={r} onClose={() => setSending(false)} onDone={(m) => (setSending(false), onDone(m))} />}
    </Card>
  )
}

function JobStatus({ job }: { job: NonNullable<Report['job']> }) {
  return (
    <div className="mt-4 flex items-start gap-3 rounded-2xl border border-line p-4">
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', job.done_at ? 'bg-good-50 text-good' : 'bg-info-50 text-info')}>
        <Truck className="size-4" />
      </span>
      <div className="min-w-0 text-[14px]">
        <p className="font-semibold">
          Sent to{' '}
          <Link to={`/collectors/${job.collector_id}`} className="hover:underline">
            {job.collector_name ?? 'a collector'}
          </Link>{' '}
          <span className="font-normal text-ink-2">{ago(job.sent_at).toLowerCase()}</span>
        </p>
        {job.instruction && <p className="mt-0.5 break-words text-ink-2">“{job.instruction}”</p>}
        <p className="mt-2">{job.done_at ? <StatusChip tone="good">Done {fmtDateTime(job.done_at)}</StatusChip> : <StatusChip tone="info">Waiting for the collector</StatusChip>}</p>
        {job.note && <p className="mt-2 break-words text-[13px] text-ink-2">Collector’s note: {job.note}</p>}
        {job.done_at && <p className="mt-2 text-[12px] text-ink-2">Check it’s fixed, then resolve the report. The resident sees it as resolved only once you do.</p>}
      </div>
    </div>
  )
}

function ResolveDialog({ r, onClose, onDone }: { r: Report; onClose: () => void; onDone: (m: string) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const resolve = async () => {
    if (note.trim().length < 3) return setErr('Write a short note on what was done. The resident sees it.')
    setBusy(true)
    setErr(null)
    try {
      await api(`/reports/${r.id}/resolve`, { body: { note: note.trim() } })
      onDone('Report resolved')
    } catch (e) {
      setErr((e as ApiError).status === 409 ? 'This report is already resolved. Refresh to see the latest.' : (e as ApiError).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Resolve this report"
      subtitle={`${r.reported_by?.name ?? 'The resident'} sees your note with the report.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void resolve()} disabled={busy}>
            {busy ? 'Resolving…' : 'Resolve'}
          </Button>
        </>
      }
    >
      <Field label="What was done">
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} placeholder="For example: the bin was emptied this afternoon" className={cx(inputCls, 'h-auto resize-none py-2.5')} />
      </Field>
      {err && <p className="mt-2 text-[13px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

/** Send a resident's report to a collector as a job. The collector sees the address, the bin, the job and the instruction, never the resident. */
function JobDialog({ r, onClose, onDone }: { r: Report; onClose: () => void; onDone: (m: string) => void }) {
  const team = useApi<{ collectors: Collector[] }>('/collectors')
  const home = useApi<HouseholdDetail>(r.property_id ? `/households/${r.property_id}` : null)
  const working = (team.data?.collectors ?? []).filter((c) => c.active && c.status === 'approved')
  const own = home.data?.household.collector_id ?? null
  const [picked, setPicked] = useState<string | null>(null)
  // Usually the household's own collector
  const chosen = picked ?? (own && working.some((c) => c.id === own) ? own : '')
  const [instruction, setInstruction] = useState(r.kind === 'Full bin' ? 'Extra stop today: empty the full bin.' : '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const send = async () => {
    if (!chosen) return setErr('Choose a collector.')
    if (instruction.trim().length < 3) return setErr('Write a short instruction for the collector.')
    setBusy(true)
    setErr(null)
    try {
      await api(`/reports/${r.id}/job`, { body: { collectorId: chosen, instruction: instruction.trim() } })
      const c = working.find((x) => x.id === chosen)
      onDone(`Sent to ${c?.name ?? 'the collector'}. It reaches their app at the next sync.`)
    } catch (e) {
      const a = e as ApiError
      // 409 is either "already resolved" or "can't be sent to a collector": show the server's own words
      setErr(a.status === 400 ? 'That collector can’t take jobs: they need to be approved and switched on. Choose another.' : a.message || 'This report can’t be sent right now. Refresh to see the latest.')
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Send to a collector"
      subtitle="They see the address, the bin, the job and your instruction in their app. Never the resident’s name, phone or words."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void send()} disabled={busy || !chosen}>
            <Send className="size-4" /> {busy ? 'Sending…' : 'Send'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Collector" hint={own && chosen === own ? 'The household’s own collector' : undefined}>
          <select value={chosen} onChange={(e) => setPicked(e.target.value)} disabled={team.loading && !team.data} className={cx(inputCls, 'cursor-pointer')}>
            <option value="">Choose a collector</option>
            {working.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Instruction" hint={`${instruction.trim().length}/300`}>
          <textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={3} maxLength={300} placeholder="For example: extra stop today, empty the full bin" className={cx(inputCls, 'h-auto resize-none py-2.5')} />
        </Field>
        <p className="text-[12px] text-ink-2">The report stays open. When the collector marks the job done, check it and resolve the report.</p>
        {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
      </div>
    </Modal>
  )
}

/* ======================= replies to the resident ======================= */
function Replies({ r, replies, canAct, onDone }: { r: Report; replies: ReportDetail['replies']; canAct: boolean; onDone: (m: string) => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const send = async () => {
    if (!text.trim()) return
    setBusy(true)
    setErr(null)
    try {
      await api(`/reports/${r.id}/replies`, { body: { body: text.trim() } })
      setText('')
      onDone('Reply sent. The resident sees it in their dashboard.')
    } catch (e) {
      setErr((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card className="p-5">
      <CardHeader title="Replies to the resident" subtitle={`${r.reported_by?.name ?? 'The resident'} reads these with the report, in order.`} />
      <ol className="mt-4 flex flex-col gap-2">
        {replies.map((x, i) => (
          <li key={i} className="rounded-2xl bg-sunken px-4 py-3">
            <p className="text-[14px] break-words whitespace-pre-line">{x.body}</p>
            <p className="mt-1 text-[12px] text-ink-2">
              {x.admin_name ?? 'The office'} · {fmtDateTime(x.at)}
            </p>
          </li>
        ))}
        {!replies.length && (
          <li className="flex items-center gap-2 text-[13px] text-ink-2">
            <MessageSquare className="size-4" /> No replies yet.
          </li>
        )}
      </ol>
      {canAct && (
        <div className="mt-4 flex flex-col gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000} aria-label="Reply to the resident" placeholder="Write to the resident" className={cx(inputCls, 'h-auto resize-none py-2.5')} />
          {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
          <div className="flex justify-end">
            <Button disabled={busy || !text.trim()} onClick={() => void send()}>
              <Send className="size-4" /> {busy ? 'Sending…' : 'Send reply'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
