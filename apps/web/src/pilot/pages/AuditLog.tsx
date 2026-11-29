/* ------------------------------------------------------------------
   Audit log: every change on the dashboard, every sign-in and every
   phone sync, newest first. Entries can't be edited or deleted; the
   check at the top recomputes each entry's fingerprint to prove it.
------------------------------------------------------------------- */
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ShieldCheck, ShieldAlert, Download, Search, ChevronDown, Smartphone, UserRound, Cog, Loader2, House } from 'lucide-react'
import { Card, cx } from '../../components/ui'
import { inputCls, pillSelectCls } from '../../components/form'
import { apiUrl, useApi } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Loading, fmtDateTime, todayLocal, addDays } from '../ui'
import { Face, usePictures } from '../pictures'

interface Entry {
  id: number
  at: string
  actor_kind: 'admin' | 'collector' | 'resident' | 'system'
  actor_id: string | null
  actor_name: string
  action: string
  entity: string | null
  entity_id: string | null
  summary: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  hash: string
}
type Verify = { ok: true; count: number; checkedAt: string } | { ok: false; count: number; brokenAt: number; at: string }

const PAGE = 50
const WHAT: [string, string][] = [
  ['', 'Everything'],
  ['household', 'Households'],
  ['resident', 'Residents'],
  ['resident_account', 'Resident accounts'],
  ['report', 'Reports'],
  ['collector', 'Collectors'],
  ['sign_in', 'Sign-ins and sign-outs'],
  ['admin', 'Admin team'],
  ['area', 'Areas'],
  ['bin', 'Bins'],
  ['qr', 'QR codes'],
  ['correction', 'Corrections'],
  ['sync', 'Phone syncs'],
]

export function AuditLog() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

function Inner() {
  const [params, setParams] = useSearchParams()
  const get = (k: string) => params.get(k) ?? ''
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        if (v) p.set(k, v)
        else p.delete(k)
        return p
      },
      { replace: true },
    )
  const [text, setText] = useState(get('q'))
  const [shown, setShown] = useState(PAGE)

  const query = new URLSearchParams()
  for (const k of ['q', 'from', 'to', 'actor', 'entity']) if (get(k)) query.set(k, get(k))
  const list = useApi<{ total: number; entries: Entry[]; actors: { actor_id: string; actor_name: string; actor_kind: string }[] }>(`/audit?${query}&limit=${shown}`, { pollMs: 30_000 })
  const verify = useApi<Verify>('/audit/verify', { pollMs: 120_000 })
  const entries = list.data?.entries ?? []
  const filtered = [...query.keys()].length > 0
  const today = todayLocal()

  return (
    <div>
      <PageHeader title="Audit log" subtitle="Every change made on the dashboard, every sign-in and every phone sync. Entries can only be added, never changed or deleted.">
        <a href={apiUrl(`/audit?${query}&format=csv`)} className="inline-flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-[14px] font-semibold shadow-card hover:bg-sunken">
          <Download className="size-4" /> Download CSV
        </a>
      </PageHeader>

      {/* Is the log intact? */}
      <ChainStatus v={verify.data} loading={verify.loading && !verify.data} onCheck={verify.reload} />

      <Card>
        <form
          className="flex flex-wrap items-center gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault()
            set('q', text.trim())
            setShown(PAGE)
          }}
        >
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search the log</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" />
            <input value={text} onChange={(e) => setText(e.target.value)} onBlur={() => set('q', text.trim())} placeholder="Search: an address, a name, a bin code…" className={cx(inputCls, 'pl-10')} />
          </label>
          <select aria-label="What changed" value={get('entity')} onChange={(e) => (set('entity', e.target.value), setShown(PAGE))} className={pillSelectCls}>
            {WHAT.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select aria-label="Who" value={get('actor')} onChange={(e) => (set('actor', e.target.value), setShown(PAGE))} className={pillSelectCls}>
            <option value="">Anyone</option>
            {(list.data?.actors ?? []).map((a) => (
              <option key={a.actor_id} value={a.actor_id}>
                {a.actor_name}
                {a.actor_kind === 'collector' ? ' (collector)' : a.actor_kind === 'resident' ? ' (resident)' : ''}
              </option>
            ))}
          </select>
          <select
            aria-label="When"
            value={get('from') === today && get('to') === today ? 'today' : get('from') === addDays(today, -6) ? '7' : get('from') === addDays(today, -29) ? '30' : get('from') ? 'custom' : ''}
            onChange={(e) => {
              const v = e.target.value
              setShown(PAGE)
              setParams(
                (p) => {
                  if (!v) (p.delete('from'), p.delete('to'))
                  else if (v === 'today') (p.set('from', today), p.set('to', today))
                  else (p.set('from', addDays(today, -(Number(v) - 1))), p.delete('to'))
                  return p
                },
                { replace: true },
              )
            }}
            className={pillSelectCls}
          >
            <option value="">Any time</option>
            <option value="today">Today</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            {get('from') && ![today, addDays(today, -6), addDays(today, -29)].includes(get('from')) && <option value="custom">From {get('from')}</option>}
          </select>
        </form>

        <ErrorLine error={list.error} onRetry={list.reload} />
        {list.loading && !list.data ? (
          <Loading />
        ) : entries.length ? (
          <>
            <p className="px-5 pb-2 text-[12px] text-ink-2">
              {list.data!.total} {list.data!.total === 1 ? 'entry' : 'entries'}
              {filtered ? ' match' : ''}, newest first
            </p>
            <ol className="border-t border-line">
              {entries.map((e) => (
                <Row key={e.id} e={e} />
              ))}
            </ol>
            {entries.length < (list.data?.total ?? 0) && (
              <div className="flex justify-center p-4">
                <button type="button" onClick={() => setShown((n) => n + PAGE)} className="inline-flex items-center gap-2 rounded-full bg-sunken px-5 py-2 text-[13px] font-semibold hover:bg-line">
                  {list.loading && <Loader2 className="size-4 animate-spin" />} Show {Math.min(PAGE, list.data!.total - entries.length)} more
                </button>
              </div>
            )}
          </>
        ) : (
          <Empty title={filtered ? 'Nothing matches' : 'Nothing recorded yet'}>{filtered ? 'Try another search, or clear the filters.' : 'Entries appear as admins make changes, sign in, and as collectors’ phones sync.'}</Empty>
        )}
      </Card>
    </div>
  )
}

function ChainStatus({ v, loading, onCheck }: { v: Verify | undefined | null; loading: boolean; onCheck: () => void }) {
  if (loading || !v)
    return (
      <Card className="mb-4 flex items-center gap-3 p-4 text-[14px] text-ink-2">
        <Loader2 className="size-5 animate-spin" /> Checking every entry…
      </Card>
    )
  return v.ok ? (
    <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
      <span className="grid size-10 place-items-center rounded-full bg-good-50 text-good">
        <ShieldCheck className="size-5" />
      </span>
      <div className="min-w-[200px] flex-1">
        <p className="text-[14px] font-semibold">Chain intact: nothing has been changed or removed</p>
        <p className="text-[12px] text-ink-2">
          All {v.count} entries checked {fmtDateTime(v.checkedAt)}. Each entry carries a fingerprint of the one before it, so an edited or deleted entry would show here.
        </p>
      </div>
      <button type="button" onClick={onCheck} className="rounded-full bg-sunken px-4 py-2 text-[13px] font-semibold hover:bg-line">
        Check again
      </button>
    </Card>
  ) : (
    <Card className="mb-4 flex flex-wrap items-center gap-3 p-4 ring-2 ring-bad/40">
      <span className="grid size-10 place-items-center rounded-full bg-bad-50 text-bad">
        <ShieldAlert className="size-5" />
      </span>
      <div className="min-w-[200px] flex-1">
        <p className="text-[14px] font-semibold text-bad">The chain is broken at entry {v.brokenAt}</p>
        <p className="text-[12px] text-ink-2">
          Entry {v.brokenAt} ({fmtDateTime(v.at)}) or the one before it was changed or removed outside SWAS. The {v.count} entries before it are intact. Tell the Urbanice project team straight away and don’t restore anything yourself.
        </p>
      </div>
    </Card>
  )
}

const KIND_ICON = { admin: UserRound, collector: Smartphone, resident: House, system: Cog }

function Row({ e }: { e: Entry }) {
  const [open, setOpen] = useState(false)
  const Icon = KIND_ICON[e.actor_kind] ?? UserRound
  const pics = usePictures()
  const hasFace = e.actor_kind !== 'system' && !!e.actor_id && !!pics[e.actor_kind]?.[e.actor_id]
  const changes = diff(e.before, e.after)
  const hasDetail = changes.length > 0 || !!e.after || !!e.before
  return (
    <li className="border-b border-line last:border-0">
      <button type="button" aria-expanded={open} disabled={!hasDetail} onClick={() => setOpen((o) => !o)} className={cx('flex w-full items-start gap-3 px-5 py-3 text-left', hasDetail && 'hover:bg-sunken/60')}>
        {hasFace && e.actor_kind !== 'system' && e.actor_id ? (
          <span className="mt-0.5 shrink-0">
            <Face kind={e.actor_kind} id={e.actor_id} name={e.actor_name} size={32} />
          </span>
        ) : (
        <span className={cx('mt-0.5 grid size-8 shrink-0 place-items-center rounded-full', e.actor_kind === 'system' ? 'bg-warn-50 text-warn' : e.actor_kind === 'collector' ? 'bg-accent-50 text-accent-dark' : e.actor_kind === 'resident' ? 'bg-info-50 text-info' : 'bg-brand-50 text-brand')}>
          <Icon className="size-4" />
        </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[14px]">{e.summary}</span>
          <span className="block text-[12px] text-ink-2">
            {e.actor_kind === 'resident' ? `Resident ${e.actor_name}` : e.actor_name} · {fmtDateTime(e.at)}
          </span>
        </span>
        {hasDetail && <ChevronDown className={cx('mt-1 size-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} />}
      </button>
      {open && (
        <div className="px-5 pb-4 pl-16">
          {changes.length > 0 ? (
            <table className="w-full max-w-[640px] text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-ink-2">
                  <th className="py-1 pr-3 font-medium">Field</th>
                  <th className="py-1 pr-3 font-medium">Before</th>
                  <th className="py-1 font-medium">After</th>
                </tr>
              </thead>
              <tbody>
                {changes.map(([k, b, a]) => (
                  <tr key={k} className="border-t border-line align-top">
                    <td className="py-1.5 pr-3 font-medium">{label(k)}</td>
                    <td className="py-1.5 pr-3 text-ink-2 line-through decoration-ink-3/50">{show(k, b)}</td>
                    <td className="py-1.5">{show(k, a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <dl className="grid max-w-[640px] grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
              {Object.entries(e.after ?? e.before ?? {}).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-2">{label(k)}</dt>
                  <dd>{show(k, v)}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-3 truncate text-[11px] text-ink-3" title={e.hash}>
            Entry {e.id} · fingerprint {e.hash.slice(0, 16)}…
          </p>
        </div>
      )}
    </li>
  )
}

/** Only the fields that changed */
function diff(b: Record<string, unknown> | null, a: Record<string, unknown> | null): [string, unknown, unknown][] {
  if (!b || !a) return []
  return [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k])).map((k) => [k, b[k], a[k]])
}

const LABELS: Record<string, string> = { collection_days: 'Collection days', collector: 'Round', access_note: 'Access note', erased: 'Erased', role: 'Role', active: 'Can sign in', status: 'Status', corners: 'Map corners', retired: 'Retired', reason: 'Reason', refused: 'Refused', closed: 'Reports closed' }
const label = (k: string) => LABELS[k] ?? k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ')
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
function show(k: string, v: unknown) {
  if (v === null || v === undefined || v === '') return <span className="text-ink-3">None</span>
  if (k === 'collection_days' && Array.isArray(v)) return v.length ? [...v].sort((x, y) => ((x as number) + 6) % 7 - ((y as number) + 6) % 7).map((d) => DAY[d as number]).join(', ') : 'No days'
  if (k === 'role') return String(v).replace('_', ' ').replace(/^./, (c) => c.toUpperCase())
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  return String(v)
}
