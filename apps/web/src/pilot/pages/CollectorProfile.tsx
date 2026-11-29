/* ------------------------------------------------------------------
   One collector: their phone, today's path on the map, the households
   on their round coloured by today's pickup, and their recent scans.
   Built from the server's existing lists (read only).
------------------------------------------------------------------- */
import { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, CloudOff, Download, Mail, Phone, Smartphone } from 'lucide-react'
import { Card, CardHeader, StatusChip, cx } from '../../components/ui'
import { CollectorContractor } from './Contractors'
import { useApi, type ApiError, type Collector, type CollectorComplaint, type DueRow, type HouseholdRow, type LivePosition, type ScanRow } from '../api'
import { PilotGate, ErrorLine, Empty, Table, Loading, Tile, RowLink, ago, addDays, daysLabel, fmtDate, fmtDateTime, todayLocal, RESULT_LABEL, RESULT_TONE } from '../ui'
import { PilotMap, STATUS_COLOR, isStale, minutesAgo } from '../PilotMap'
import { downloadCsv, stamp } from '../../lib/csv'
import { Face, RemovePictureButton } from '../pictures'

export function CollectorProfile() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

const RANK: Record<DueRow['status'], number> = { collected: 0, pending: 1, missed: 2 }

function Inner() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const today = todayLocal()
  const from = addDays(today, -13)
  const list = useApi<{ collectors: Collector[] }>('/collectors', { pollMs: 30_000 })
  const live = useApi<{ collectors: LivePosition[] }>('/collectors/live', { pollMs: 15_000 })
  const hh = useApi<{ households: HouseholdRow[] }>('/households', { pollMs: 60_000 })
  const due = useApi<{ due: DueRow[] }>(`/due?from=${today}`, { pollMs: 30_000 })
  // Residents' complaints and disputes about this collector, with who made each one (office only)
  const about = useApi<{ complaints: CollectorComplaint[] }>(`/collectors/${id}`, { pollMs: 60_000 })
  const scans = useApi<{ total: number; scans: ScanRow[] }>(`/collections?collector=${encodeURIComponent(id)}&from=${from}&to=${today}&limit=200`, { pollMs: 30_000 })

  const c = list.data?.collectors.find((x) => x.id === id)
  const pos = live.data?.collectors.find((x) => x.id === id)
  const round = useMemo(() => (hh.data?.households ?? []).filter((h) => h.collector_id === id), [hh.data, id])
  const status = useMemo(() => {
    const m = new Map<string, DueRow['status']>()
    for (const d of due.data?.due ?? []) {
      if (d.date !== today) continue
      const was = m.get(d.property_id)
      if (!was || RANK[d.status] > RANK[was]) m.set(d.property_id, d.status)
    }
    return m
  }, [due.data, today])

  if (list.loading && !list.data) return <Loading />
  if (list.data && !c)
    return (
      <Card>
        <Empty title="Collector not found">
          They may have been declined. <Link to="/collectors" className="font-semibold text-brand underline">Back to collectors</Link>
        </Empty>
      </Card>
    )
  if (!c) return <ErrorLine error={list.error} onRetry={list.reload} />

  const rows = scans.data?.scans ?? []
  // Abuja is UTC+1 all year
  const todayRows = rows.filter((s) => new Date(new Date(s.scanned_at).getTime() + 3600_000).toISOString().slice(0, 10) === today)
  const verified = rows.filter((s) => s.result === 'collected').length
  const dueToday = round.filter((h) => status.has(h.id))
  const doneToday = dueToday.filter((h) => status.get(h.id) === 'collected').length
  const staleSync = c.active && (!c.last_sync_at || Date.now() - new Date(c.last_sync_at).getTime() > 24 * 3600_000)

  const exportScans = () =>
    downloadCsv(`swas-${c.code}-scans-${stamp()}.csv`, [
      ['Scanned at', 'Result', 'Distance from bin (m)', 'Reason', 'Bin', 'Address', 'Area'],
      ...rows.map((s) => [fmtDateTime(s.scanned_at), RESULT_LABEL[s.result], s.distance_m, s.reason, s.bin_code, s.address, s.area_name]),
    ])

  return (
    <div className="flex flex-col gap-4">
      <Link to="/collectors" className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Collectors
      </Link>

      {/* Who */}
      <Card className="flex flex-wrap items-center gap-4 p-5">
        <Face kind="collector" id={c.id} name={c.name} size={56} index={Number(c.code.replace(/\D/g, '')) || 0} />
        <div className="min-w-[200px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[24px] font-semibold tracking-[-0.03em]">{c.name}</h1>
            {c.status === 'pending' ? (
              <StatusChip tone="warn">Waiting for approval</StatusChip>
            ) : !c.active ? (
              <StatusChip tone="idle">Switched off</StatusChip>
            ) : !c.first_signed_in_at ? (
              <StatusChip tone="info">Not signed in yet</StatusChip>
            ) : (
              <StatusChip tone="good">Active</StatusChip>
            )}
          </div>
          <p className="text-[13px] text-ink-2">
            {c.code}, on the team since {fmtDate(c.created_at)}
          </p>
          <RemovePictureButton kind="collector" id={c.id} name={c.name} className="mt-1 inline-block" />
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
            <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 hover:text-brand">
              <Phone className="size-3.5 text-ink-3" /> {c.phone}
            </a>
            <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 break-all hover:text-brand">
              <Mail className="size-3.5 text-ink-3" /> {c.email}
            </a>
          </div>
          {c.status === 'approved' && (
            <div className="mt-3">
              <CollectorContractor collector={c} onChanged={() => void list.reload()} />
            </div>
          )}
        </div>
        <Link to="/collectors" className="rounded-full bg-sunken px-4 py-2 text-[13px] font-semibold hover:bg-line">
          Edit or switch off
        </Link>
      </Card>

      {/* Numbers */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        <Tile tone="brand" label="Today’s round" value={`${doneToday}/${dueToday.length}`} hint={dueToday.length ? 'households collected' : 'nobody due today'} />
        <Tile label="Scans today" value={c.scans_today} hint={`${c.scans_total} in total`} />
        <Tile label="GPS verified (14 days)" value={rows.length ? `${Math.round((verified / rows.length) * 100)}%` : '-'} hint={`${verified} of ${rows.length} scans`} />
        <Tile label="Reports sent" value={c.reports} hint="full, overflowing or damaged bins" />
        <Tile label="Upheld disputes" value={c.upheld_disputes ?? 0} tone={c.upheld_disputes ? 'bad' : undefined} hint="pickups residents disputed that didn’t happen" />
        <Tile label="Resident complaints" value={c.resident_complaints ?? 0} tone={c.resident_complaints ? 'warn' : undefined} hint="“Problem with the collector” reports" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Map: their round and today's path */}
        <Card className="p-5">
          <CardHeader title="Round and today’s path" subtitle={pos ? (isStale(pos.at) ? `Phone last seen ${minutesAgo(pos.at)}` : `Out now, position ${minutesAgo(pos.at)}`) : 'No position shared today. It appears while the collector app is open.'} />
          <div className="mt-4">
            <PilotMap
              height={420}
              live={pos ? [pos] : []}
              points={round.map((h) => {
                const st = status.get(h.id)
                return { id: h.id, lat: h.lat, lng: h.lng, color: STATUS_COLOR[st ?? 'none'], label: `${h.address}${st ? ` · ${st}` : ''}`, onClick: () => navigate(`/households/${h.id}`) }
              })}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-[12px] text-ink-2">
            {(
              [
                ['collected', 'Collected'],
                ['pending', 'Still to do'],
                ['missed', 'Missed'],
                ['none', 'Not due today'],
              ] as const
            ).map(([k, l]) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ background: STATUS_COLOR[k] }} /> {l}
              </span>
            ))}
          </div>
        </Card>

        {/* Phone */}
        <Card className="p-5">
          <CardHeader title="Phone" subtitle="How the collector app last talked to the server" />
          <dl className="mt-4 flex flex-col gap-3 text-[14px]">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-2">Last synced</dt>
              <dd className={cx('inline-flex items-center gap-1 font-semibold', staleSync && 'text-bad')}>
                {staleSync && <CloudOff className="size-3.5" />}
                {ago(c.last_sync_at)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-2">Last seen</dt>
              <dd className="font-semibold">{ago(c.last_seen_at)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-2">Waiting on phone</dt>
              <dd className="font-semibold">{c.pending_count ? `${c.pending_count} records` : 'None'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-2">App version</dt>
              <dd className="inline-flex items-center gap-1 font-semibold">
                <Smartphone className="size-3.5 text-ink-3" />
                {c.app_version ?? '-'}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-2">First signed in</dt>
              <dd className="font-semibold">{c.first_signed_in_at ? fmtDate(c.first_signed_in_at) : 'Not yet'}</dd>
            </div>
            {pos?.accuracy != null && (
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2">GPS accuracy</dt>
                <dd className="font-semibold">±{Math.round(pos.accuracy)} m</dd>
              </div>
            )}
          </dl>
          {staleSync && <p className="mt-4 rounded-2xl bg-bad-50 px-4 py-3 text-[13px] text-bad">This phone hasn’t synced for over a day. Ask the collector to open the app with network.</p>}
        </Card>
      </div>

      {/* What residents said about them */}
      <ComplaintsCard list={about.data?.complaints ?? null} error={about.error} onRetry={about.reload} />

      {/* Scans */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-0">
          <CardHeader title="Scans in the last 14 days" subtitle={`${todayRows.length} today, ${scans.data?.total ?? rows.length} in all`} />
          {rows.length > 0 && (
            <button type="button" onClick={exportScans} className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-4 py-2 text-[13px] font-semibold hover:bg-line">
              <Download className="size-4" /> Download CSV
            </button>
          )}
        </div>
        <ErrorLine error={scans.error} onRetry={scans.reload} />
        {scans.loading && !scans.data ? (
          <Loading />
        ) : rows.length ? (
          <Table head={['When', 'Result', 'Household', 'Bin', 'Distance']}>
            {rows.slice(0, 60).map((s) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap">{fmtDateTime(s.scanned_at)}</td>
                <td>
                  <StatusChip tone={RESULT_TONE[s.result]}>{RESULT_LABEL[s.result]}</StatusChip>
                  {s.reason && <div className="mt-1 text-[12px] text-ink-2">{s.reason}</div>}
                </td>
                <td>
                  <RowLink to={`/households/${s.property_id}`}>{s.address}</RowLink>
                  {s.area_name && <div className="text-[12px] text-ink-2">{s.area_name}</div>}
                </td>
                <td className="whitespace-nowrap">{s.bin_code}</td>
                <td className="tabular-nums">{s.distance_m == null ? '-' : `${Math.round(s.distance_m)} m`}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="No scans in the last 14 days">Scans show here once the collector scans bins with the app.</Empty>
        )}
      </Card>

      {/* Round */}
      <Card>
        <div className="p-5 pb-0">
          <CardHeader title={`Households on the round (${round.length})`} subtitle="Change who collects a household from its own page" />
        </div>
        {round.length ? (
          <Table head={['Household', 'Area', 'Collection days', 'Today', 'Last collected']}>
            {round.map((h) => {
              const st = status.get(h.id)
              return (
                <tr key={h.id}>
                  <td>
                    <RowLink to={`/households/${h.id}`}>{h.address}</RowLink>
                  </td>
                  <td>{h.area_name ?? <span className="text-ink-3">None</span>}</td>
                  <td>{daysLabel(h.collection_days)}</td>
                  <td>{st ? <StatusChip tone={st === 'collected' ? 'good' : st === 'missed' ? 'bad' : 'idle'}>{st === 'pending' ? 'Still to do' : st === 'collected' ? 'Collected' : 'Missed'}</StatusChip> : <span className="text-ink-3">Not due</span>}</td>
                  <td className="whitespace-nowrap">{ago(h.last_collected)}</td>
                </tr>
              )
            })}
          </Table>
        ) : (
          <Empty title="No households on this round yet">Open a household and choose this collector under “Round”.</Empty>
        )}
      </Card>
    </div>
  )
}

const DISPUTE_WORDS = { not_happened: 'Upheld: didn’t happen', confirmed: 'Pickup confirmed' } as const

/** Residents' complaints and disputes about the collector. Each shows the resident who made it, so the office can tell it came from a resident. */
function ComplaintsCard({ list, error, onRetry }: { list: CollectorComplaint[] | null; error: ApiError | null; onRetry: () => void }) {
  return (
    <Card>
      <div className="p-5 pb-0">
        <CardHeader title="From residents" subtitle="Disputed pickups and complaints about this collector, newest first. The resident’s name is for the office only." />
      </div>
      <ErrorLine error={error} onRetry={onRetry} />
      {!list ? (
        !error && <Loading />
      ) : list.length ? (
        <Table head={['Report', 'From', 'Household', 'When', 'Status']}>
          {list.map((r) => (
            <tr key={r.id}>
              <td>
                <RowLink to={`/reports/${r.id}`}>{r.kind}</RowLink>
              </td>
              <td className="whitespace-nowrap">{r.from ?? 'A resident'}</td>
              <td>{r.property_id ? <RowLink to={`/households/${r.property_id}`}>{r.address ?? 'Open household'}</RowLink> : <span className="text-ink-3">-</span>}</td>
              <td className="whitespace-nowrap">{fmtDateTime(r.reported_at)}</td>
              <td>
                {r.dispute_decision ? (
                  <StatusChip tone={r.dispute_decision === 'not_happened' ? 'bad' : 'good'}>{DISPUTE_WORDS[r.dispute_decision]}</StatusChip>
                ) : r.status === 'resolved' ? (
                  <StatusChip tone="good">Resolved</StatusChip>
                ) : r.status === 'in_progress' ? (
                  <StatusChip tone="info">We’re on it</StatusChip>
                ) : (
                  <StatusChip tone="warn">{r.kind === 'Disputed pickup' ? 'Waiting for a decision' : 'Open'}</StatusChip>
                )}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="Nothing from residents">Disputed pickups and complaints residents make about this collector show here.</Empty>
      )}
    </Card>
  )
}
