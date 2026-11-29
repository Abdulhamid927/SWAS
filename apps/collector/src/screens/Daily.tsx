/* The once-a-day pages: the first time a collector opens the app each day (Abuja time).
   Page 1: a greeting and today's round (real numbers from the phone when signed in).
   Page 2: one reminder, taking turns by day. Then the app, or the log-in page. */
import { CalendarCheck, Truck } from 'lucide-react'
import { abujaHour, dayLine, firstName, greeting, markDailySeen, reminderFor } from '../daily'
import { todayAbuja } from '../store'
import { Card, ScanCard, SwipePages, type Page } from './Onboarding'

export function Daily({ name, total, done, onDone }: { name?: string; total?: number; done?: number; onDone: () => void }) {
  const today = todayAbuja()
  const hello = greeting(abujaHour())
  const first = name ? firstName(name) : ''
  const r = reminderFor(today)
  const signedIn = name != null
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long' }).format(new Date())

  const pages: Page[] = [
    {
      photo: '/onboarding/team.jpg',
      pos: '40% 50%',
      eyebrow: 'Welcome back',
      title: signedIn ? `${hello}${first ? `, ${first}` : ''}.` : `${hello}. Ready for today’s route?`,
      text: signedIn ? 'Your stops are ready, in order, with how to get in.' : 'Your stops are waiting, in order, with how to get in.',
      card: (
        <Card>
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-white">{signedIn ? <CalendarCheck className="size-5" /> : <Truck className="size-5" />}</span>
            <div>
              <p className="text-[12px] text-ink-3">Today · {weekday}</p>
              <p className="text-[15px] font-semibold">{signedIn ? (total != null ? dayLine(total, done ?? 0) : 'Your round is on its way') : 'Your route is ready'}</p>
              <p className="text-[12px] text-ink-2">{signedIn ? (total != null ? 'Tap next to start' : 'It loads when you have network') : 'Log in to see your stops'}</p>
            </div>
          </div>
        </Card>
      ),
    },
    {
      photo: '/onboarding/scan-close.jpg',
      pos: '55% 50%',
      eyebrow: 'Before you go',
      title: r.title + '.',
      text: 'One small thing that keeps every pickup on the record.',
      card: <ScanCard label="Today’s reminder" title={r.title} note={r.text} />,
    },
  ]

  const finish = () => {
    markDailySeen(today)
    onDone()
  }
  return <SwipePages pages={pages} onDone={finish} doneLabel={signedIn ? 'Open the app' : 'Continue to log in'} />
}
