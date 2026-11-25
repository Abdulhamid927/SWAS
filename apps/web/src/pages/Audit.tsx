import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ShieldCheck, ShieldAlert, Search, Download, RotateCcw, FlaskConical, Link2 } from 'lucide-react'
import { Card, Avatar, cx } from '../components/ui'
import { Button, Toast } from '../components/overlay'
import { pillSelectCls } from '../components/form'
import { useAudit, verifyChain, tamperDemo, undoTamper, isTampered, auditAreas, type AuditEntry } from '../data/auditStore'
import { initialsOf } from '../data/collectorStore'

/* ------------------------------------------------------------------
   Audit log: every change, who made it and when. Read-only.
   The integrity check recomputes the hash chain (decision #8).
------------------------------------------------------------------- */

const PAGE = 40
const areaLabel = (id: string) => auditAreas.find((a) => a.id === id)?.label ?? id
const areaTint: Record<string, string> = {
  bins: 'bg-brand-50 text-brand',
  collectors: 'bg-info-50 text-info',
  routes: 'bg-info-50 text-info',
  users: 'bg-accent-50 text-accent-dark',
  qr: 'bg-sunken text-ink-2',
  reports: 'bg-warn-50 text-warn',
  review: 'bg-warn-50 text-warn',
  schedules: 'bg-brand-50 text-brand',
  contractors: 'bg-sunken text-ink-2',
  team: 'bg-bad-50 text-bad',
}

const dayLabel = (t: number) => {
  const d = new Date(t)
  const today = new Date()
  const y = new Date()
  y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}
const timeOf = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/* CSV download of what's on screen (generated in the browser) */
function downloadCsv(rows: AuditEntry[]) {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
  const lines = [
    ['#', 'When', 'Who', 'Area', 'Action', 'Target', 'Detail', 'Previous hash', 'Hash'].join(','),
    ...rows.map((e) => [e.seq, new Date(e.at).toISOString(), e.actor, areaLabel(e.area), e.action, e.target, e.detail ?? '', e.prev, e.hash].map((v) => esc(String(v))).join(',')),
  ]
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `swas-audit-log-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function Audit() {
  const entries = useAudit()
  const [query, setQuery] = useState('')
  const [area, setArea] = useState('all')
  const [actor, setActor] = useState('all')
  const [shown, setShown] = useState(PAGE)
  const [toast, setToast] = useState<string | null>(null)

  // Integrity check runs on every change to the log
  const check = useMemo(() => verifyChain(entries), [entries])
  const tampered = isTampered()

  const actors = useMemo(() => [...new Set(entries.map((e) => e.actor))].sort(), [entries])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...entries]
      .reverse()
      .filter((e) => (area === 'all' || e.area === area) && (actor === 'all' || e.actor === actor))
      .filter((e) => !q || `${e.action} ${e.target} ${e.detail ?? ''} ${e.actor}`.toLowerCase().includes(q))
  }, [entries, query, area, actor])

  // Group the visible rows by day
  const groups = useMemo(() => {
    const out: { day: string; items: AuditEntry[] }[] = []
    for (const e of rows.slice(0, shown)) {
      const day = dayLabel(e.at)
      if (out.at(-1)?.day !== day) out.push({ day, items: [] })
      out.at(-1)!.items.push(e)
    }
    return out
  }, [rows, shown])

  const today = entries.filter((e) => dayLabel(e.at) === 'Today').length

  return (
    <div className="flex flex-col gap-6 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">Oversight</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
            Audit log <span className="text-ink-3">{entries.length}</span>
          </h1>
          <p className="mt-1 max-w-[620px] text-[14px] text-ink-2">Every change in SWAS, who made it and when. Entries can’t be edited or deleted; each one is sealed to the one before it.</p>
        </div>
        <Button variant="ghost" onClick={() => (downloadCsv(rows), setToast(`Exported ${rows.length} entries`))}>
          <Download className="size-[17px]" strokeWidth={1.75} />
          Export CSV
        </Button>
      </div>

      {/* Integrity */}
      <Card className={cx('flex flex-wrap items-center gap-4 p-5', !check.ok && 'ring-2 ring-bad/40')}>
        <span className={cx('grid size-12 shrink-0 place-items-center rounded-2xl', check.ok ? 'bg-good-50 text-good' : 'bg-bad-50 text-bad')}>
          {check.ok ? <ShieldCheck className="size-6" strokeWidth={1.8} /> : <ShieldAlert className="size-6" strokeWidth={1.8} />}
        </span>
        <div className="min-w-[220px] flex-1">
          {check.ok ? (
            <>
              <p className="text-[16px] font-semibold">Chain intact</p>
              <p className="text-[13px] text-ink-2">
                All {check.checked} entries checked: nothing has been changed or removed. {today} {today === 1 ? 'change' : 'changes'} logged today.
              </p>
            </>
          ) : (
            <>
              <p className="text-[16px] font-semibold text-bad">Tampering detected at entry #{check.brokenAt}</p>
              <p className="text-[13px] text-ink-2">That entry no longer matches its seal, so it was changed after it was written. Every entry after it is now untrusted.</p>
            </>
          )}
        </div>
        {tampered ? (
          <Button variant="ghost" onClick={() => (undoTamper(), setToast('Demo undone · chain intact again'))}>
            <RotateCcw className="size-4" />
            Undo demo
          </Button>
        ) : (
          <Button variant="ghost" onClick={tamperDemo} title="Edits an old entry behind the system’s back, to show how the check catches it">
            <FlaskConical className="size-4" />
            Demo: tamper with an entry
          </Button>
        )}
      </Card>

      <Card className="p-3 sm:p-5">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 px-1 pb-4">
          <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-full bg-sunken px-4 max-sm:basis-full">
            <Search className="size-4 text-ink-2" />
            <input value={query} onChange={(e) => (setQuery(e.target.value), setShown(PAGE))} placeholder="Search action, bin, person…" className="w-full min-w-0 bg-transparent text-[13px] outline-none placeholder:text-ink-3" />
          </label>
          <select aria-label="Area" className={pillSelectCls} value={area} onChange={(e) => (setArea(e.target.value), setShown(PAGE))}>
            <option value="all">All areas</option>
            {auditAreas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <select aria-label="Who" className={pillSelectCls} value={actor} onChange={(e) => (setActor(e.target.value), setShown(PAGE))}>
            <option value="all">Everyone</option>
            {actors.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <span className="ml-auto text-[13px] text-ink-2">{rows.length} entries</span>
        </div>

        {rows.length === 0 && <p className="rounded-2xl bg-sunken p-5 text-[13px] text-ink-2">Nothing matches these filters.</p>}

        <div className="flex flex-col gap-5">
          {groups.map((g) => (
            <section key={g.day}>
              <h2 className="px-2 pb-2 text-[12px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{g.day}</h2>
              <ol className="flex flex-col">
                {g.items.map((e) => {
                  const broken = !check.ok && e.seq >= check.brokenAt
                  return (
                    <li key={e.seq} className={cx('flex items-start gap-3 rounded-2xl px-2 py-3 sm:gap-4', broken ? 'bg-bad-50/60' : 'hover:bg-sunken')}>
                      <span className="w-11 shrink-0 pt-1.5 text-[12px] font-semibold text-ink-2 tabular-nums">{timeOf(e.at)}</span>
                      {e.actor === 'System' ? (
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-[11px] font-bold text-ink-2">SW</span>
                      ) : (
                        <Avatar initials={initialsOf(e.actor.replace(/^Mr\s+/, ''))} index={actors.indexOf(e.actor)} size={32} />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] leading-snug">
                          <span className="font-semibold">{e.actor}</span> <span className="text-ink-2">{e.action.charAt(0).toLowerCase() + e.action.slice(1)}</span>{' '}
                          {e.link ? (
                            <Link to={e.link} className="font-semibold text-brand hover:underline">
                              {e.target}
                            </Link>
                          ) : (
                            <span className="font-semibold">{e.target}</span>
                          )}
                        </p>
                        {e.detail && <p className="mt-0.5 text-[13px] text-ink-2">{e.detail}</p>}
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
                          <span className={cx('rounded-full px-2 py-0.5 font-semibold', areaTint[e.area])}>{areaLabel(e.area)}</span>
                          <span className="inline-flex items-center gap-1 font-mono" title={`Sealed to entry #${e.seq - 1} (${e.prev})`}>
                            <Link2 className="size-3" />#{e.seq} · {e.hash.slice(0, 10)}
                          </span>
                          {broken && e.seq === (check.ok ? 0 : check.brokenAt) && <span className="font-semibold text-bad">Changed after it was written</span>}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>
          ))}
        </div>

        {rows.length > shown && (
          <div className="flex justify-center pt-4">
            <Button variant="ghost" onClick={() => setShown((n) => n + PAGE)}>
              Show older entries ({rows.length - shown} more)
            </Button>
          </div>
        )}
      </Card>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
