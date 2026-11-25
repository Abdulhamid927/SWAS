/* Problem reports from the field (overflow, dumping, damaged bins…), with before and after photos */
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, MapPin } from 'lucide-react'
import { Card, CardHeader, PillToggle, StatusChip } from '../../components/ui'
import { useApi, ApiError, type Report, type Photo } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, RowLink, Loading, fmtDateTime, ago } from '../ui'
import { PilotMap } from '../PilotMap'
import { PhotoImg, PhotoViewer } from './Households'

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

function List() {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? 'all'
  const { data, error, loading, reload } = useApi<{ reports: Report[] }>(`/reports${status === 'all' ? '' : `?status=${status}`}`, { pollMs: 30_000 })
  const rows = data?.reports ?? []
  return (
    <div>
      <PageHeader title="Reports" subtitle="Logged by collectors in the field, and closed by them with an after photo.">
        <PillToggle
          options={[
            { value: 'all', label: 'All' },
            { value: 'open', label: 'Open' },
            { value: 'resolved', label: 'Resolved' },
          ]}
          value={status}
          onChange={(v) => setParams(v === 'all' ? {} : { status: v }, { replace: true })}
        />
      </PageHeader>
      <ErrorLine error={error} onRetry={reload} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : rows.length ? (
          <Table head={['Report', 'Where', 'Status', 'Reported', 'By', 'Photos']}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <RowLink to={`/pilot/reports/${r.id}`}>{r.kind}</RowLink>
                  {r.note && <div className="max-w-[320px] truncate text-[12px] text-ink-2">{r.note}</div>}
                </td>
                <td>{r.address ?? (r.bin_code ? r.bin_code : 'GPS only')}</td>
                <td>{r.status === 'open' ? <StatusChip tone="bad">Open · {ago(r.reported_at)}</StatusChip> : <StatusChip tone="good">Resolved in {hoursBetween(r.reported_at, r.resolved_at!)}</StatusChip>}</td>
                <td className="whitespace-nowrap">{fmtDateTime(r.reported_at)}</td>
                <td className="whitespace-nowrap">{r.collector_name}</td>
                <td className="tabular-nums">{r.photos?.length ?? 0}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="No reports">{status === 'open' ? 'Nothing is open right now.' : 'Collectors report problems from the app; they show up here.'}</Empty>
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
  const { data, error, loading } = useApi<{ report: Report; photos: Photo[] }>(`/reports/${id}`)
  const [photo, setPhoto] = useState<string | null>(null)
  if (loading && !data) return <Loading />
  if (!data) return <ErrorLine error={error ?? new ApiError(404, 'Report not found.')} />
  const { report: r, photos } = data
  const before = photos.filter((p) => p.owner_type === 'report')
  const after = photos.filter((p) => p.owner_type === 'report_after')
  return (
    <div>
      <Link to="/pilot/reports" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Reports
      </Link>
      <PageHeader title={r.kind} subtitle={`Reported ${fmtDateTime(r.reported_at)} by ${r.collector_name}`}>
        {r.status === 'open' ? <StatusChip tone="bad">Open</StatusChip> : <StatusChip tone="good">Resolved</StatusChip>}
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <CardHeader title="What was reported" />
            <p className="mt-3 text-[15px]">{r.note || <span className="text-ink-3">No note</span>}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <dt className="text-ink-2">Bin</dt>
                <dd className="font-semibold">{r.bin_code ?? '-'}</dd>
              </div>
              <div>
                <dt className="text-ink-2">Household</dt>
                <dd className="font-semibold">{r.property_id ? <RowLink to={`/pilot/households/${r.property_id}`}>{r.address}</RowLink> : '-'}</dd>
              </div>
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
            {r.resolution && <p className="mt-4 rounded-2xl bg-good-50 px-4 py-3 text-[14px] text-good">{r.resolution}</p>}
          </Card>
          <Card className="p-5">
            <CardHeader title="Photos" subtitle="Before (when reported) and after (when resolved)" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {(
                [
                  ['Before', before],
                  ['After', after],
                ] as const
              ).map(([label, list]) => (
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
        </div>
        <Card className="p-5">
          <CardHeader title="Location">
            {r.lat != null && (
              <a href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
                <MapPin className="size-3.5" /> Open in Maps
              </a>
            )}
          </CardHeader>
          <div className="mt-4">{r.lat != null ? <PilotMap height={320} points={[{ id: r.id, lat: r.lat, lng: r.lng, color: '#b42335', label: r.kind }]} /> : <Empty title="No GPS" />}</div>
        </Card>
      </div>
      <PhotoViewer id={photo} onClose={() => setPhoto(null)} />
    </div>
  )
}
