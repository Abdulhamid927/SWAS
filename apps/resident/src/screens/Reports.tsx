/* My reports: a list with status, and a detail with photos and the office's replies in order.
   On a phone the list and a report are separate screens. On a computer they sit side by side: the list on the left, the open report on the right. */
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { go } from '../route'
import { useLoad } from '../load'
import { Button, Card, Title, cx, useWide } from '../ui'
import type { MyReport } from '../types'
import { dayWords, statusWords } from '../words'
import { AuthPhoto } from '../AuthPhoto'
import { LoadFailed, Loading } from './Shell'

const CHIP: Record<string, string> = { open: 'bg-idle-50 text-idle', in_progress: 'bg-info-50 text-info', resolved: 'bg-good-50 text-good' }
const Chip = ({ s }: { s: string }) => <span className={cx('inline-flex shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap', CHIP[s] ?? CHIP.open)}>{statusWords(s)}</span>
const dateOf = (iso: string) => dayWords(new Date(new Date(iso).getTime() + 3600_000).toISOString().slice(0, 10))
const title = (r: MyReport) => (r.kind === 'Disputed pickup' ? 'Pickup disputed' : r.kindWords)

/** Reports (id null) or one report (id set). One component for both, so the computer's two panes keep the list loaded while you switch reports. */
export function ReportsPage({ id }: { id: string | null }) {
  const { data, error, reload } = useLoad<{ reports: MyReport[] }>('/reports')
  // A report opens at the top. Switching between the list and a report also fetches the latest replies (what is on screen stays meanwhile).
  // On a computer the list stays put beside the report, so only a phone jumps to the top
  const wide = useWide()
  const shown = useRef(id)
  useEffect(() => {
    if (id !== null && !wide) window.scrollTo(0, 0)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (shown.current === id) return
    shown.current = id
    if (!wide) window.scrollTo(0, 0)
    reload()
  }, [id, reload]) // eslint-disable-line react-hooks/exhaustive-deps
  if (id === null) {
    if (error && !data) return <LoadFailed message={error} onRetry={reload} />
    if (!data) return <Loading />
  }
  return (
    <div className="flex flex-1 flex-col lg:grid lg:flex-none lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start lg:gap-8">
      <section aria-label="Your reports" className={cx('flex-col', id === null ? 'flex' : 'hidden lg:flex')}>
        {data ? <ReportList reports={data.reports} selected={id} /> : !error && <Loading />}
      </section>
      <section className={cx('flex-col', id === null ? 'hidden lg:flex' : 'flex', 'lg:col-start-2 lg:min-h-[320px]')}>
        {id === null ? (
          <div className="mt-2 grid min-h-[320px] place-items-center rounded-[var(--radius-card)] border border-dashed border-line p-8 text-center">
            <p className="max-w-[300px] text-[15px] leading-relaxed text-ink-2">Choose a report to see the office’s replies</p>
          </div>
        ) : (
          <ReportDetail key={id} id={id} data={data} error={error} reload={reload} />
        )}
      </section>
    </div>
  )
}

function ReportList({ reports, selected }: { reports: MyReport[]; selected: string | null }) {
  return (
    <>
      <div className="mt-4 lg:mt-0" />
      <Title sub="What you have told the office, and what they said.">Reports</Title>
      <Button className="mt-5" onClick={() => go({ page: 'new-report' })}>
        Report a problem
      </Button>
      {reports.length === 0 && <p className="mt-4 rounded-[var(--radius-card)] bg-surface p-5 text-[15px] text-ink-2">You haven’t sent any reports.</p>}
      <ul className="mt-4 flex flex-col gap-2">
        {reports.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => go({ page: 'report', id: r.id })} aria-current={selected === r.id ? 'true' : undefined} className={cx('flex w-full items-start justify-between gap-3 rounded-[var(--radius-card)] bg-surface p-4 text-left active:bg-sunken', selected === r.id ? 'lg:bg-brand-50 lg:ring-2 lg:ring-brand' : 'lg:hover:bg-sunken')}>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold break-words">{title(r)}</span>
                <span className="mt-0.5 block text-[13px] text-ink-2">
                  {dateOf(r.reported_at)}
                  {r.replies.length > 0 ? ` · ${r.replies.length} ${r.replies.length === 1 ? 'reply' : 'replies'}` : ''}
                </span>
              </span>
              <Chip s={r.status} />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function ReportDetail({ id, data, error, reload }: { id: string; data: { reports: MyReport[] } | null; error: string; reload: () => void }) {
  const [big, setBig] = useState<string | null>(null)
  // On a computer the list is beside the report, so the back arrow is only needed on a phone (or while the list isn't there)
  const back = (
    <div className={cx('-ml-2 flex h-12 items-center', data && 'lg:hidden')}>
      <button type="button" onClick={() => go({ page: 'reports' })} aria-label="Back to reports" className="grid size-11 place-items-center rounded-full hover:bg-sunken">
        <ArrowLeft className="size-5" />
      </button>
    </div>
  )
  if (error && !data)
    return (
      <>
        {back}
        <LoadFailed message={error} onRetry={reload} />
      </>
    )
  if (!data)
    return (
      <>
        {back}
        <Loading />
      </>
    )
  const r = data.reports.find((x) => x.id === id)
  if (!r)
    return (
      <>
        {back}
        <p className="mt-4 text-[15px] text-ink-2 lg:mt-2">We couldn’t find that report.</p>
      </>
    )
  return (
    <div className="flex flex-col">
      {back}
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-[24px] leading-tight font-semibold tracking-[-0.03em] break-words">{title(r)}</h1>
        <Chip s={r.status} />
      </div>
      <p className="mt-1 text-[14px] text-ink-2">
        Sent {dateOf(r.reported_at)}
        {r.missed_date ? ` · for ${dayWords(r.missed_date)}` : ''}
        {r.scan_date ? ` · pickup on ${dayWords(r.scan_date)}` : ''}
      </p>
      {r.note && (
        <Card className="mt-4">
          <p className="text-[13px] font-semibold text-ink-2">What you wrote</p>
          <p className="mt-1 text-[15px] break-words whitespace-pre-wrap">{r.note}</p>
        </Card>
      )}
      {r.photos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {r.photos.map((p) => (
            <button key={p} type="button" onClick={() => setBig(big === p ? null : p)} className={cx('overflow-hidden rounded-2xl', big === p && 'w-full')} aria-label="Show photo bigger or smaller">
              <AuthPhoto id={p} className={big === p ? 'w-full' : 'size-24 object-cover'} />
            </button>
          ))}
        </div>
      )}
      <h2 className="mt-6 text-[17px] font-semibold tracking-[-0.02em]">From the office</h2>
      {r.replies.length === 0 && !r.resolution && <p className="mt-2 text-[14px] text-ink-2">No reply yet. We’ll show it here when the office writes back.</p>}
      <ul className="mt-2 flex flex-col gap-2">
        {r.replies.map((x, i) => (
          <li key={i} className="rounded-[var(--radius-card)] bg-surface p-4">
            <p className="text-[12px] font-semibold text-ink-2">{dateOf(x.at)}</p>
            <p className="mt-1 text-[15px] break-words whitespace-pre-wrap">{x.body}</p>
          </li>
        ))}
        {r.resolution && (
          <li className="rounded-[var(--radius-card)] bg-good-50 p-4">
            <p className="text-[12px] font-semibold text-good">Resolved</p>
            <p className="mt-1 text-[15px] break-words whitespace-pre-wrap">{r.resolution}</p>
          </li>
        )}
      </ul>
    </div>
  )
}
