/* Pickup history, newest first, 30 days a page. Collected and missed days within 7 days can be reported. */
import { useEffect, useState } from 'react'
import { res } from '../api'
import { go } from '../route'
import { Button, ErrorNote, Title, cx } from '../ui'
import type { PickupDay } from '../types'
import { longDay, pickupLine } from '../words'
import { Loading } from './Shell'

type Page = { days: PickupDay[]; more: boolean; next: string | null }
const TONE: Record<string, string> = { collected: 'text-good', missed: 'text-bad', not_collected: 'text-warn', pending: 'text-ink-2' }

export function PickupsScreen() {
  const [days, setDays] = useState<PickupDay[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async (before?: string) => {
    setBusy(true)
    setError('')
    try {
      const p = await res<Page>(`/pickups${before ? `?before=${before}` : ''}`)
      setDays((old) => [...(before ? (old ?? []) : []), ...p.days])
      setNext(p.more ? p.next : null)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  useEffect(() => {
    void load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="mt-4" />
      <Title sub="You can report a pickup from the last 7 days.">Pickups</Title>
      <ErrorNote>{error}</ErrorNote>
      {error && (
        <Button variant="ghost" className="mt-3" onClick={() => void load(days?.length ? (next ?? undefined) : undefined)}>
          Try again
        </Button>
      )}
      {!days && !error && <Loading />}
      {days && days.length === 0 && !error && <p className="mt-6 rounded-[var(--radius-card)] bg-surface p-5 text-[15px] text-ink-2">No pickups yet. They will show here once your pickup days start.</p>}
      <ul className="mt-5 flex flex-col gap-2">
        {days?.map((d) => (
          <li key={d.date} className="rounded-[var(--radius-card)] bg-surface p-4">
            <p className="text-[15px] font-semibold">{longDay(d.date)}</p>
            <p className={cx('mt-0.5 text-[14px] font-medium', TONE[d.status])}>{pickupLine(d)}</p>
            {d.canDispute && !d.disputed && d.scanId && (
              <Button variant="ghost" className="mt-3 h-12" onClick={() => go({ page: 'new-report', kind: 'Disputed pickup', scanId: d.scanId! })}>
                This didn’t happen
              </Button>
            )}
            {d.canReportMissed && !d.missedReported && (
              <Button variant="ghost" className="mt-3 h-12" onClick={() => go({ page: 'new-report', kind: 'Missed pickup', missedDate: d.date })}>
                Report missed pickup
              </Button>
            )}
            {(d.disputed || d.missedReported) && <p className="mt-2 text-[13px] font-semibold text-ink-2">Already reported</p>}
          </li>
        ))}
      </ul>
      {next && (
        <Button variant="ghost" className="mt-4" disabled={busy} onClick={() => void load(next)}>
          {busy ? 'Loading…' : 'Show older'}
        </Button>
      )}
    </>
  )
}
