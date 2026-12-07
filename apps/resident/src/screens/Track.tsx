/* "Track your collector" (approved design v2, Part 3).
   TrackCard: the collection-day card on Home (how close, the 4-step bar, Track live, Notify me).
   TrackPage: the live map with a timeline, then the Collected view (time, who, how close the scan was, a quick rating).
   Households only see the collector on their own collection day, while the round is on, and not after their bin is done. */
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Bell, Check, Frown, Laugh, Meh, Smile } from 'lucide-react'
import { go } from '../route'
import { distanceWords, etaWords, expectedAt, headline, steps } from '../track'
import { TrackMap } from '../TrackMap'
import type { Track } from '../types'
import { Button, Card, ErrorNote, cx } from '../ui'
import { allowPhoneAlerts, closeToast, rate, refreshTrack, setNotify, useTrack } from '../useTrack'
import { timeLagos } from '../words'
import { LoadFailed, Loading } from './Shell'

const LIVE = (s: Track['state']) => s === 'on_the_way' || s === 'nearly'
const STEP_NAMES = ['Started', 'Your street', 'Nearly there', 'Collected']

/** The photo behind the card: the label scan once collected, the gate before the round, the street otherwise */
const photoFor = (s: Track['state'], w: 800 | 1600) => `${import.meta.env.BASE_URL}auth/${s === 'collected' ? 'scan' : s === 'not_started' ? 'gate' : 'estate'}-${w}.jpg`

/** The orange "Live" pill */
function LivePill({ light }: { light?: boolean }) {
  return (
    <span className={cx('inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold', light ? 'bg-accent-50 text-accent' : 'bg-accent text-white')}>
      <span className={cx('swas-blink size-1.5 rounded-full', light ? 'bg-accent' : 'bg-white')} />
      Live
    </span>
  )
}

function StepBar({ t, dark }: { t: Track; dark?: boolean }) {
  const s = steps(t)
  return (
    <div>
      <div className="flex gap-1" aria-hidden>
        {s.map((f, i) => (
          <i key={i} className={cx('relative h-[5px] flex-1 overflow-hidden rounded-full', dark ? 'bg-white/20' : 'bg-brand-100')}>
            <b className={cx('absolute inset-y-0 left-0 rounded-full transition-[width] duration-700', f >= 1 ? (dark ? 'bg-white' : 'bg-brand') : 'bg-accent')} style={{ width: `${f * 100}%` }} />
          </i>
        ))}
      </div>
      <div className={cx('mt-1.5 flex justify-between text-[11px] font-semibold', dark ? 'text-white/60' : 'text-ink-3')}>
        {STEP_NAMES.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
    </div>
  )
}

/** The switch, used on Home and on the live map */
export function NotifyRow({ t, tone = 'card' }: { t: Track; tone?: 'card' | 'soft' }) {
  const { phone } = useTrack()
  const [err, setErr] = useState('')
  const flip = () => {
    setErr('')
    setNotify(!t.notify).catch((e: Error) => setErr(e.message))
  }
  return (
    <div>
      <button type="button" role="switch" aria-checked={t.notify} onClick={flip} className={cx('flex w-full items-center gap-3 rounded-[var(--radius-card)] p-3.5 text-left', tone === 'card' ? 'bg-surface' : 'bg-brand-50')}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand">
          <Bell className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">Notify me when collected</span>
          <span className="block text-[13px] text-ink-2">And when {t.firstName ?? 'the collector'} is 200 m away</span>
        </span>
        <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', t.notify ? 'bg-brand' : 'bg-line')}>
          <span className={cx('absolute top-0.5 size-6 rounded-full bg-white shadow transition-[left]', t.notify ? 'left-[22px]' : 'left-0.5')} />
        </span>
      </button>
      {t.notify && phone === 'ask' && (
        <button type="button" onClick={() => void allowPhoneAlerts()} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-50 text-[14px] font-semibold text-brand hover:bg-brand-100">
          <Bell className="size-4" /> Allow alerts on this phone, even when it’s locked
        </button>
      )}
      {t.notify && phone === 'blocked' && <p className="mt-2 px-1 text-[13px] text-ink-2">Alerts are blocked for this site in your browser settings. You’ll still see them while SWAS is open.</p>}
      {t.notify && phone === 'on' && <p className="mt-2 px-1 text-[13px] text-good">Alerts are on for this phone, even when it’s locked.</p>}
      <ErrorNote>{err}</ErrorNote>
    </div>
  )
}

/** The in-app alert ("nearly there", "collected"), at the top of any screen that shows tracking */
export function TrackToast() {
  const { toast } = useTrack()
  if (!toast) return null
  return (
    <div role="status" className="fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-[1100] mx-auto flex max-w-[420px] items-start gap-3 rounded-[20px] bg-brand p-4 text-white shadow-[var(--shadow-pop)] lg:left-auto lg:right-6">
      <Bell className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">{toast.title}</p>
        <p className="text-[13px] text-white/80">{toast.body}</p>
      </div>
      <button type="button" onClick={closeToast} className="-m-1 rounded-full px-2 py-1 text-[13px] font-semibold text-white/80 hover:bg-white/10">
        OK
      </button>
    </div>
  )
}

/** Home's collection-day card. Shows nothing on other days (Home's own "Next pickup" card covers those). */
export function TrackCard() {
  const { track: t } = useTrack()
  if (!t || t.state === 'not_today') return null
  const h = headline(t)
  return (
    <section className="mt-4 lg:mt-0 xl:col-span-2" aria-label="Today's collection">
      <h2 className="text-[26px] leading-[1.1] font-semibold tracking-[-0.03em]">
        {h.title}
        <span className="block text-ink-3">{h.sub}</span>
      </h2>
      <div className="relative mt-3 overflow-hidden rounded-[var(--radius-card)] bg-brand text-white">
        {LIVE(t.state) ? (
          <TrackMap home={t.home} collector={t.collector} interactive={false} className="pointer-events-none h-[132px] opacity-95" />
        ) : (
          // A photo behind the card when there is no map, fading into the green so the words stay easy to read
          <>
            <img src={photoFor(t.state, 1600)} srcSet={`${photoFor(t.state, 800)} 800w, ${photoFor(t.state, 1600)} 1600w`} sizes="(min-width: 1024px) 800px, 100vw" alt="" className="absolute inset-0 size-full object-cover object-[68%_30%]" />
            <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgb(6_59_25/0.05)_0%,rgb(6_59_25/0.55)_38%,rgb(6_59_25/0.94)_68%,#063b19_100%)] lg:bg-[linear-gradient(90deg,#063b19_0%,rgb(6_59_25/0.9)_38%,rgb(6_59_25/0.5)_70%,rgb(6_59_25/0.15)_100%)]" />
          </>
        )}
        <div className={cx('relative p-5', !LIVE(t.state) && 'pt-[120px] lg:pt-6')}>
          {LIVE(t.state) ? (
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[34px] leading-none font-semibold tracking-[-0.03em]">{distanceWords(t.distanceM ?? 0)}</p>
                <p className="mt-1.5 text-[13px] text-white/75">{etaWords(t)}</p>
              </div>
              <LivePill />
            </div>
          ) : t.state === 'collected' ? (
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-full bg-white text-brand">
                <Check className="size-6" strokeWidth={2.8} />
              </span>
              <div>
                <p className="text-[17px] font-semibold">Collected by {t.collectorName}</p>
                <p className="text-[13px] text-white/75">{t.scannedM != null ? `Bin label scanned ${t.scannedM} m from your gate` : 'Bin label scanned'}</p>
              </div>
            </div>
          ) : t.state === 'not_collected' ? (
            <p className="text-[15px] text-white/85">If your bin was out, tell us and the office will follow it up.</p>
          ) : (
            <p className="text-[15px] text-white/85">{t.round && t.round.total ? `${t.round.done} of ${t.round.total} homes on the round done so far.` : 'You’ll see them on the map here as soon as they’re on the way.'}</p>
          )}
          <div className="mt-4">
            <StepBar t={t} dark />
          </div>
          {t.state === 'not_collected' ? (
            <button type="button" onClick={() => go({ page: 'new-report', kind: 'Missed pickup' })} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[15px] font-semibold text-brand">
              Report a problem
            </button>
          ) : (
            <button type="button" onClick={() => go({ page: 'track' })} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[15px] font-semibold text-brand">
              {t.state === 'collected' ? 'See details' : 'Track live'} <ArrowRight className="size-4" />
            </button>
          )}
        </div>
      </div>
      {t.state !== 'collected' && t.state !== 'not_collected' && (
        <div className="mt-3">
          <NotifyRow t={t} />
        </div>
      )}
    </section>
  )
}

/** /track: the live map, or the Collected view once the bin is done */
export function TrackPage() {
  const { track: t, error } = useTrack()
  // Opened from further down Home: start at the top
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  if (error && !t) return <LoadFailed message={error} onRetry={refreshTrack} />
  if (!t) return <Loading />
  if (t.state === 'collected') return <Collected t={t} />
  const h = headline(t)
  const live = LIVE(t.state)
  const now = Date.now()
  return (
    <div className="-mx-4 -mt-[max(16px,env(safe-area-inset-top))] -mb-[calc(92px+env(safe-area-inset-bottom))] flex min-h-dvh flex-col min-[360px]:-mx-5 lg:mx-0 lg:mt-0 lg:mb-0 lg:min-h-0 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-6">
      <div className="relative h-[46dvh] min-h-[260px] shrink-0 lg:h-[calc(100dvh-80px)] lg:overflow-hidden lg:rounded-[var(--radius-card)]">
        <TrackMap home={t.home} collector={t.collector} className="absolute inset-0" />
        <div className="absolute inset-x-4 top-[max(12px,env(safe-area-inset-top))] z-[500] flex items-center justify-between lg:top-4">
          <button type="button" onClick={() => (history.length > 1 ? history.back() : go({ page: 'home' }))} aria-label="Back" className="grid size-11 place-items-center rounded-full bg-surface shadow-[var(--shadow-pop)]">
            <ArrowLeft className="size-5" />
          </button>
          <span className="rounded-full bg-surface px-4 py-2.5 text-[14px] font-semibold shadow-[var(--shadow-pop)]">Live tracking</span>
          <span className="size-11" />
        </div>
      </div>
      <div className="relative z-[600] -mt-7 flex flex-1 flex-col rounded-t-[28px] bg-surface px-5 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] lg:mt-0 lg:rounded-[var(--radius-card)] lg:p-6">
        <i className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line lg:hidden" />
        {t.state === 'not_today' ? (
          <div>
            <p className="text-[24px] font-semibold tracking-[-0.02em]">No collection today</p>
            <p className="mt-1 text-[15px] text-ink-2">Tracking opens on your collection day, while the collector is on the round.</p>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">{live ? `${distanceWords(t.distanceM ?? 0)} away` : h.title}</p>
                <p className="mt-0.5 text-[14px] text-ink-2">{live ? etaWords(t) : h.sub}</p>
              </div>
              {live ? <LivePill light /> : null}
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-[18px] bg-canvas p-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-[14px] font-bold text-white">{(t.firstName ?? '?').slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">{t.collectorName} · SWAS collector</p>
                <p className="text-[13px] text-ink-2">ID checked by the office</p>
              </div>
            </div>
            <ol className="mt-5">
              <TimelineStep done={!!t.round?.startedAt || live} title="Round started" sub={t.round?.startedAt ? `${timeLagos(t.round.startedAt)}${t.round.total ? ` · ${t.round.done} of ${t.round.total} homes done` : ''}` : live ? 'On the round now' : 'Not started yet'} />
              <TimelineStep now={live} title={t.state === 'nearly' ? 'Nearly at your house' : 'On the way to you'} sub={live ? (t.state === 'nearly' ? 'Please put your bin at the gate now' : etaWords(t)) : t.state === 'not_collected' ? '' : 'Shows as soon as they set off'} />
              <TimelineStep last bad={t.state === 'not_collected'} title={t.state === 'not_collected' ? 'Not collected' : 'Your bin collected'} sub={t.state === 'not_collected' ? (t.reason ?? '') : live && t.etaMin != null ? `Expected about ${expectedAt(now, t.etaMin)}` : ''} />
            </ol>
            {t.state === 'not_collected' ? (
              <Button className="mt-5" onClick={() => go({ page: 'new-report', kind: 'Missed pickup' })}>
                Report a problem
              </Button>
            ) : (
              <div className="mt-5">
                <NotifyRow t={t} tone="soft" />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function TimelineStep({ title, sub, done, now, last, bad }: { title: string; sub: string; done?: boolean; now?: boolean; last?: boolean; bad?: boolean }) {
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {!last && <i className={cx('absolute top-5 bottom-0 left-[9px] w-0.5', done ? 'bg-brand' : 'bg-line')} />}
      <span className={cx('relative mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', done ? 'bg-brand text-white' : now ? 'bg-accent ring-4 ring-accent-50' : bad ? 'bg-bad' : 'border-2 border-line bg-surface')}>{done && <Check className="size-3" strokeWidth={3.4} />}</span>
      <div className="min-w-0">
        <p className={cx('text-[15px] font-semibold', !done && !now && !bad && 'text-ink-2')}>{title}</p>
        {sub && <p className="text-[13px] text-ink-2">{sub}</p>}
      </div>
    </li>
  )
}

const FACES = [
  { n: 1, Icon: Frown, label: 'Poor' },
  { n: 2, Icon: Meh, label: 'Okay' },
  { n: 3, Icon: Smile, label: 'Good' },
  { n: 4, Icon: Laugh, label: 'Great' },
]

function Collected({ t }: { t: Track }) {
  const [err, setErr] = useState('')
  const h = headline(t)
  const pick = (n: number) => {
    setErr('')
    rate(n).catch((e: Error) => setErr(e.message))
  }
  return (
    <div className="flex flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[480px]">
      <div className="-ml-2 flex h-12 items-center">
        <button type="button" onClick={() => go({ page: 'home' })} aria-label="Back" className="grid size-11 place-items-center rounded-full hover:bg-sunken">
          <ArrowLeft className="size-5" />
        </button>
      </div>
      <div className="mt-3 grid place-items-center">
        <span className="grid size-[76px] place-items-center rounded-full bg-brand text-white shadow-[0_0_0_10px_var(--color-brand-100),0_0_0_20px_var(--color-brand-50)]">
          <Check className="size-9" strokeWidth={2.8} />
        </span>
      </div>
      <h1 className="mt-8 text-center text-[30px] leading-[1.1] font-semibold tracking-[-0.03em]">
        {h.title}
        <span className="block text-ink-3">{h.sub}</span>
      </h1>
      <Card className="mt-6">
        <p className="text-[13px] font-semibold text-ink-2">Collected by</p>
        <p className="text-[17px] font-semibold">{t.collectorName}</p>
        <p className="mt-3 flex items-center gap-2 text-[14px] font-medium text-good">
          <Check className="size-4" strokeWidth={3} />
          {t.scannedM != null ? `Bin label scanned ${t.scannedM} m from your gate` : 'Bin label scanned at your house'}
        </p>
      </Card>
      <Card className="mt-3">
        <p className="text-[15px] font-semibold">How was today’s collection?</p>
        <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Rate today's collection">
          {FACES.map(({ n, Icon, label }) => (
            <button key={n} type="button" role="radio" aria-checked={t.rating === n} onClick={() => pick(n)} className={cx('flex h-16 flex-col items-center justify-center gap-1 rounded-2xl text-[12px] font-semibold transition-colors', t.rating === n ? 'bg-brand-50 text-brand ring-2 ring-brand' : 'bg-canvas text-ink-2 hover:bg-sunken')}>
              <Icon className="size-6" />
              {label}
            </button>
          ))}
        </div>
        {t.rating != null && <p className="mt-2 text-[13px] text-ink-2">Thank you. The office sees every rating.</p>}
        <ErrorNote>{err}</ErrorNote>
      </Card>
      <div className="mt-6 flex gap-3 pb-4 lg:mt-8">
        <Button variant="ghost" className="flex-1" onClick={() => go({ page: 'new-report' })}>
          Report a problem
        </Button>
        <Button className="flex-1" onClick={() => go({ page: 'home' })}>
          Done
        </Button>
      </div>
    </div>
  )
}
