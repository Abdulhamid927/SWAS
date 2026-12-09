/* Home: where I live, when the next pickup is, who collects, my bins, and a big way to report a problem.
   On a computer: two columns, the pickups on the left and the collector and bins on the right.
   Next pickup and Report a problem sit side by side from 1280 px; narrower than that they stack, so the pickup line stays short. */
import { MapPin, Trash2 } from 'lucide-react'
import { signOut } from '../api'
import { useLoad } from '../load'
import { Face, PictureActions } from '../MyPicture'
import { go } from '../route'
import { Button, Card, cx } from '../ui'
import type { Me } from '../types'
import { monthLine, nextPickupLine, pickupLine, dayWords, todayLagos } from '../words'
import { LoadFailed, Loading } from './Shell'
import { TrackCard } from './Track'
import { useTrack } from '../useTrack'

const LABEL_TONE: Record<string, string> = { 'On the bin': 'bg-good-50 text-good', 'On the gate or wall': 'bg-good-50 text-good', 'On the way': 'bg-info-50 text-info', 'Waiting to print': 'bg-warn-50 text-warn', 'No label yet': 'bg-idle-50 text-idle' }
const DAY_TONE: Record<string, string> = { collected: 'text-good', missed: 'text-bad', not_collected: 'text-warn', pending: 'text-ink-2' }

export function HomeScreen() {
  const { data: me, error, reload } = useLoad<Me>('/me')
  // On collection day the tracking card takes the place of "Next pickup"
  const { track } = useTrack()
  const collectionDay = !!track && track.state !== 'not_today'
  if (error && !me) return <LoadFailed message={error} onRetry={reload} />
  if (!me) return <Loading />
  const today = todayLagos()
  const month = monthLine(me.month)
  return (
    <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_auto_1fr] lg:gap-x-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <header className="mt-2 lg:col-start-1 lg:row-start-1 lg:mt-0">
        <div className="flex items-center gap-3 lg:hidden">
          <Face name={me.resident.name} size={56} />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-medium text-ink-2">Hello, {me.resident.firstName}</p>
            <PictureActions className="-ml-3" />
          </div>
        </div>
        <p className="hidden text-[15px] font-medium text-ink-2 lg:block">Hello, {me.resident.firstName}</p>
        <h1 className="mt-0.5 flex items-start gap-1.5 text-[22px] leading-tight font-semibold tracking-[-0.02em]">
          <MapPin className="mt-1 size-5 shrink-0 text-brand" />
          <span className="min-w-0 break-words">{me.household.kind === 'resident' && me.household.unit ? `${me.household.unit} · ${me.household.address}` : me.household.address}</span>
        </h1>
      </header>

      <div className="flex flex-col lg:col-start-1 lg:row-start-2 lg:mt-6 lg:grid lg:gap-4 xl:grid-cols-2">
        {collectionDay ? (
          <TrackCard />
        ) : (
          <Card tone="brand" className="mt-4 lg:mt-0 lg:p-6">
            <p className="text-[13px] font-semibold text-white/75">Next pickup</p>
            <p className="mt-1 text-[22px] leading-tight font-semibold tracking-[-0.02em]">{nextPickupLine(me.nextPickup, today)}</p>
          </Card>
        )}

        <Button className={cx('mt-3 lg:mt-0 lg:h-auto lg:min-h-14 lg:rounded-[var(--radius-card)] lg:text-[18px]', collectionDay && 'xl:col-span-2')} onClick={() => go({ page: 'new-report' })}>
          Report a problem
        </Button>
      </div>

      <div className="flex flex-col lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:block lg:self-start">
      <Card className="mt-3 lg:mt-0">
        <p className="text-[13px] font-semibold text-ink-2">Your collector</p>
        <p className="mt-0.5 text-[17px] font-semibold">{me.collector}</p>
      </Card>

      <Card className="mt-3">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Your bins</h2>
        {me.bins.length === 0 && <p className="mt-2 text-[14px] text-ink-2">No bins yet.</p>}
        <ul className="mt-2 divide-y divide-line">
          {me.bins.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand">
                <Trash2 className="size-5" />
              </span>
              <span className="min-w-0 flex-1 text-[15px] font-semibold">
                {b.wasteType}
                <span className="block text-[13px] font-medium text-ink-2">{b.size}</span>
              </span>
              <span className={cx('rounded-full px-2.5 py-1 text-right text-[12px] leading-tight font-semibold', LABEL_TONE[b.label])}>{b.label}</span>
            </li>
          ))}
        </ul>
      </Card>
      </div>

      <Card className="mt-3 lg:col-start-1 lg:row-start-3 lg:mt-4 lg:self-start lg:p-6">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">This month</h2>
        <p className="mt-1 text-[15px] text-ink-2">
          {month.strong && <b className="text-ink">{month.strong}</b>}
          {month.rest}
        </p>
        {me.recent.length > 0 && (
          <ul className="mt-2 divide-y divide-line">
            {me.recent.map((d) => (
              <li key={d.date} className="flex items-baseline justify-between gap-3 py-2.5 text-[14px]">
                <span className="shrink-0 font-semibold">{dayWords(d.date)}</span>
                <span className={cx('text-right font-medium', DAY_TONE[d.status])}>{pickupLine(d)}</span>
              </li>
            ))}
          </ul>
        )}
        <Button variant="link" className="mt-1 -ml-2" onClick={() => go({ page: 'pickups' })}>
          See all pickups
        </Button>
      </Card>

      {/* On a computer, Sign out is in the side menu */}
      <Button variant="ghost" className="mt-6 lg:hidden" onClick={() => void signOut()}>
        Sign out
      </Button>
    </div>
  )
}
