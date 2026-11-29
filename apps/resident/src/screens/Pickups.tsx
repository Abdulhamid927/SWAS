/* Pickup history, newest first, 30 days a page. Collected and missed days within 7 days can be reported.
   Cards on a phone; a table on a computer (same data, same paging). */
import { useEffect, useState } from 'react'
import { res } from '../api'
import { useLoad } from '../load'
import { go } from '../route'
import { Button, ErrorNote, Title, cx, useWide } from '../ui'
import type { Me, PickupDay } from '../types'
import { binsWords, dayWords, longDay, pickupLine, resultWords, timeLagos } from '../words'
import { Loading } from './Shell'

type Page = { days: PickupDay[]; more: boolean; next: string | null }
const TONE: Record<string, string> = { collected: 'text-good', missed: 'text-bad', not_collected: 'text-warn', pending: 'text-ink-2' }

export function PickupsScreen() {
  const [days, setDays] = useState<PickupDay[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const wide = useWide()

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
      <ul className="mt-5 flex flex-col gap-2 lg:hidden">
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
      {/* Only mounted on a computer, so a phone never asks for /me here */}
      {wide && days && days.length > 0 && <PickupTable days={days} />}
      {next && (
        <Button variant="ghost" className="mt-4 lg:w-auto lg:self-start lg:px-6" disabled={busy} onClick={() => void load(next)}>
          {busy ? 'Loading…' : 'Show older'}
        </Button>
      )}
    </>
  )
}

/** The computer table: one row a day, with the report action where it is allowed */
function PickupTable({ days }: { days: PickupDay[] }) {
  // The home's bins, for the Bin column
  const { data: me } = useLoad<Me>('/me')
  const bins = me ? binsWords(me.bins) : ''
  const action = 'h-10 rounded-full border border-line bg-surface px-4 text-[14px] font-semibold text-ink whitespace-nowrap hover:bg-sunken'
  return (
    <div className="mt-6 hidden overflow-hidden rounded-[var(--radius-card)] bg-surface lg:block">
      <table className="w-full text-left text-[15px]">
        <thead>
          <tr className="border-b border-line text-[13px] font-semibold text-ink-2">
            <th scope="col" className="py-3 pr-4 pl-6 font-semibold">Date</th>
            <th scope="col" className="px-4 py-3 font-semibold">Bin</th>
            <th scope="col" className="px-4 py-3 font-semibold">Result</th>
            <th scope="col" className="px-4 py-3 font-semibold">Time</th>
            <th scope="col" className="py-3 pr-6 pl-4 text-right font-semibold">
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {days.map((d) => (
            <tr key={d.date}>
              <td className="py-3 pr-4 pl-6 font-semibold whitespace-nowrap">{dayWords(d.date)}</td>
              <td className="px-4 py-3 text-ink-2">{bins}</td>
              <td className={cx('px-4 py-3 font-medium', TONE[d.status])}>{resultWords(d)}</td>
              <td className="px-4 py-3 text-ink-2 tabular-nums">{d.status === 'collected' && d.at ? timeLagos(d.at) : '–'}</td>
              <td className="py-2 pr-6 pl-4 text-right">
                {d.canDispute && !d.disputed && d.scanId && (
                  <button type="button" className={action} onClick={() => go({ page: 'new-report', kind: 'Disputed pickup', scanId: d.scanId! })}>
                    This didn’t happen
                  </button>
                )}
                {d.canReportMissed && !d.missedReported && (
                  <button type="button" className={action} onClick={() => go({ page: 'new-report', kind: 'Missed pickup', missedDate: d.date })}>
                    Report missed
                  </button>
                )}
                {(d.disputed || d.missedReported) && <span className="text-[13px] font-semibold text-ink-2">Already reported</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
