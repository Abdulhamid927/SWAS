/* The screens a collector sees before the app (direction B, approved 29 Nov 2026,
   docs/superpowers/specs/2026-11-29-collector-onboarding-design.md):
   - Welcome: first time on this phone, four swipe pages, then Start (create an account / log in).
   - WelcomeBack: the log-in page for a collector who has been here before.
   - SwipePages / PhotoPage are shared with the once-a-day pages (Daily.tsx).
   Full photo, night fade at the bottom, orange line, SWAS type (semibold, not heavy).
   Photos live in public/onboarding (see CREDITS.md there). */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, CloudUpload, MapPin, Navigation } from 'lucide-react'
import { Logo, cx } from '../ui'

export type Page = {
  photo?: string
  pos?: string
  eyebrow: string
  title: string
  text: string
  /** A small piece of the app floating on the photo */
  card?: ReactNode
  /** Instead of a card: content under the title (the "How your account works" steps) */
  body?: ReactNode
}

/** Orange main button and the outlined one, for the night pages */
export const goBtn = 'flex h-14 w-full items-center justify-center rounded-2xl bg-accent text-[16px] font-semibold text-white shadow-[0_14px_30px_-14px_rgb(211_78_21/0.9)] transition-colors hover:bg-accent-dark active:bg-accent-dark'
export const lineBtn = 'flex h-14 w-full items-center justify-center rounded-2xl border border-white/30 text-[16px] font-semibold text-white transition-colors hover:bg-white/10 active:bg-white/10'

function Brand() {
  return (
    <span className="flex items-center gap-2 text-white">
      <Logo size={28} />
      <span className="text-[15px] font-semibold">SWAS Collector</span>
    </span>
  )
}

/* Photos cross-fade under every page; the night fade keeps white words readable on any photo */
function Photos({ photos, at }: { photos: { src?: string; pos?: string }[]; at: number }) {
  return (
    <div className="absolute inset-0" aria-hidden>
      {photos.map((p, n) =>
        p.src ? (
          <img key={n} src={p.src} alt="" draggable={false} style={{ objectPosition: p.pos ?? '50% 50%' }} className={cx('absolute inset-0 size-full object-cover transition-[opacity,transform] duration-700 ease-out', n === at ? 'scale-100 opacity-100' : 'scale-105 opacity-0')} />
        ) : null,
      )}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(7_18_12/0.6)_0%,rgb(7_18_12/0.05)_22%,rgb(7_18_12/0.15)_42%,rgb(7_18_12/0.9)_64%,#07120c_80%)] md:hidden" />
      {/* Tablet and laptop: the photo fills the window, darker on the right where the words sit */}
      <div className="absolute inset-0 hidden bg-[linear-gradient(90deg,rgb(7_18_12/0.15)_25%,rgb(7_18_12/0.88)_62%),linear-gradient(180deg,rgb(7_18_12/0.5),transparent_25%)] md:block" />
    </div>
  )
}

/** Swipeable photo pages with dots and the orange round next button. Skip and the last next both call onDone. */
export function SwipePages({ pages, onDone, doneLabel = 'Continue' }: { pages: Page[]; onDone: () => void; doneLabel?: string }) {
  const [i, setI] = useState(0)
  const last = i === pages.length - 1
  const next = () => (last ? onDone() : setI(i + 1))
  const start = useRef<number | null>(null)
  const onDown = (e: React.PointerEvent) => (start.current = e.clientX)
  const onUp = (e: React.PointerEvent) => {
    if (start.current == null) return
    const dx = e.clientX - start.current
    start.current = null
    if (dx < -45 && !last) setI(i + 1)
    if (dx > 45 && i > 0) setI(i - 1)
  }
  // Load every photo early so swiping never shows a blank
  useEffect(() => {
    pages.forEach((p) => p.photo && (new Image().src = p.photo))
  }, [pages])
  const p = pages[i]

  return (
    <div className="relative flex swas-h-screen w-full touch-pan-y flex-col overflow-hidden bg-[#07120c] text-white select-none" onPointerDown={onDown} onPointerUp={onUp}>
      <Photos photos={pages.map((x) => ({ src: x.photo, pos: x.pos }))} at={i} />

      <div className="relative z-10 flex items-center justify-between px-5 pt-[max(14px,env(safe-area-inset-top))] md:px-10 md:pt-8">
        <Brand />
        <button type="button" onClick={onDone} className="h-10 rounded-full px-4 text-[14px] font-semibold text-white/90 hover:bg-white/10">
          Skip
        </button>
      </div>

      {/* The app moment for this page, floating on the photo */}
      <div className="relative z-10 mx-auto flex w-full max-w-[440px] flex-1 items-center justify-center px-5 md:absolute md:inset-y-0 md:left-[8vw] md:max-w-[380px]">
        {p.card && (
          <div key={i} className="swas-moment w-full max-w-[340px]">
            <div className="swas-float">{p.card}</div>
          </div>
        )}
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[440px] px-6 pb-[max(22px,env(safe-area-inset-bottom))] md:mt-auto md:mr-[8vw] md:mb-auto md:max-w-[420px] md:pb-0">
        <div key={i} className="swas-words">
          <p className="text-[14px] font-semibold text-[#ff7a3d]">{p.eyebrow}</p>
          <h1 className="mt-2 text-[30px] leading-[1.08] font-semibold tracking-[-0.035em] text-balance">{p.title}</h1>
          <p className="mt-3 text-[16px] leading-relaxed text-white/70">{p.text}</p>
          {p.body}
        </div>
        <div className="mt-7 flex items-center justify-between">
          <Dots n={pages.length} at={i} onPick={setI} />
          <button type="button" onClick={next} aria-label={last ? doneLabel : 'Next'} className="grid size-14 place-items-center rounded-full bg-accent text-white shadow-[0_14px_30px_-12px_rgb(211_78_21/0.9)] transition-colors hover:bg-accent-dark active:bg-accent-dark">
            <ArrowRight className="size-6" strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  )
}

function Dots({ n, at, onPick }: { n: number; at: number; onPick: (i: number) => void }) {
  return (
    <div className="flex items-center gap-1" role="tablist" aria-label="Pages">
      {Array.from({ length: n }, (_, k) => (
        <button key={k} type="button" role="tab" aria-selected={k === at} aria-label={`Page ${k + 1} of ${n}`} onClick={() => onPick(k)} className="grid h-8 place-items-center px-1">
          <span className={cx('block h-1.5 rounded-full transition-all duration-300', k === at ? 'w-6 bg-accent' : 'w-1.5 bg-white/30')} />
        </button>
      ))}
    </div>
  )
}

/** One still page on a photo: the sign-in choices */
export function PhotoPage({ photo, pos, children }: { photo: string; pos?: string; children: ReactNode }) {
  return (
    <div className="swas-screen relative flex swas-min-h-screen w-full flex-col overflow-hidden bg-[#07120c] text-white">
      <Photos photos={[{ src: photo, pos }]} at={0} />
      <div className="relative z-10 px-5 pt-[max(14px,env(safe-area-inset-top))] md:px-10 md:pt-8">
        <Brand />
      </div>
      <div className="relative z-10 mx-auto mt-auto w-full max-w-[440px] px-6 pb-[max(22px,env(safe-area-inset-bottom))] text-center md:mr-[8vw] md:mb-auto md:max-w-[400px] md:pb-0 md:text-left">{children}</div>
    </div>
  )
}

/* ---------------- first time ---------------- */
const WELCOME: Page[] = [
  {
    photo: '/onboarding/gate.jpg',
    pos: '62% 50%',
    eyebrow: 'Built for your daily route',
    title: 'A cleaner street starts with you.',
    text: 'Your stops for the day, in order, with the address and how to get in.',
    card: <NextStop />,
  },
  {
    photo: '/onboarding/scan-close.jpg',
    pos: '55% 50%',
    eyebrow: 'One scan, done',
    title: 'Scan the bin. That’s the record.',
    text: 'Point your camera at the label on the bin. The time and the place are saved for you.',
    card: <ScanCard />,
  },
  {
    photo: '/onboarding/road.jpg',
    pos: '45% 50%',
    eyebrow: 'Works without network',
    title: 'No network? Keep going.',
    text: 'Pickups wait safely on your phone and send by themselves when you’re back online.',
    card: <Waiting />,
  },
  {
    eyebrow: 'Before you start',
    title: 'How your account works',
    text: 'Three steps, once.',
    body: <Steps />,
  },
]

export function Welcome({ onDone }: { onDone: () => void }) {
  return <SwipePages pages={WELCOME} onDone={onDone} doneLabel="Get started" />
}

export function Start({ onPick }: { onPick: (m: 'create' | 'login') => void }) {
  return (
    <PhotoPage photo="/onboarding/team.jpg" pos="40% 50%">
      <h1 className="text-[32px] leading-[1.06] font-semibold tracking-[-0.035em] text-balance">Your next collection starts here.</h1>
      <p className="mt-3 text-[16px] leading-relaxed text-white/70">Let’s get you ready for the day ahead.</p>
      <div className="mt-8 flex flex-col gap-3">
        <button type="button" className={goBtn} onClick={() => onPick('create')}>
          Create an account
        </button>
        <button type="button" className={lineBtn} onClick={() => onPick('login')}>
          Log in
        </button>
      </div>
    </PhotoPage>
  )
}

/** For a collector who has been here before: log in first, creating an account is a small link */
export function WelcomeBack({ onPick }: { onPick: (m: 'create' | 'login') => void }) {
  return (
    <PhotoPage photo="/onboarding/gate.jpg" pos="62% 50%">
      <h1 className="text-[32px] leading-[1.06] font-semibold tracking-[-0.035em]">Welcome back.</h1>
      <p className="mt-3 text-[16px] leading-relaxed text-white/70">Log in with your email. We’ll send you a 6-digit code.</p>
      <button type="button" className={cx(goBtn, 'mt-8')} onClick={() => onPick('login')}>
        Log in
      </button>
      <p className="mt-4 text-[15px] text-white/70">
        New here?{' '}
        <button type="button" onClick={() => onPick('create')} className="h-11 px-1 font-semibold text-white underline-offset-4 hover:underline">
          Create an account
        </button>
      </p>
    </PhotoPage>
  )
}

/* ---------------- the floating app moments ---------------- */
export function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-[22px] bg-white p-4 text-ink shadow-[0_30px_60px_-24px_rgb(0_0_0/0.6)]">{children}</div>
}

function NextStop() {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-white">
          <MapPin className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-accent">Next stop · 2 of 18</p>
          <p className="truncate text-[15px] font-semibold">Plot 14, Palm Close</p>
          <p className="text-[12px] text-ink-2">Gate on the left · ring the bell</p>
        </div>
        <span className="flex shrink-0 flex-col items-center text-brand">
          <Navigation className="size-4" />
          <span className="text-[12px] font-semibold tabular-nums">300 m</span>
        </span>
      </div>
    </Card>
  )
}

export function ScanCard({ label = 'Bin label', title = 'QR-00142 · Plot 14', note }: { label?: string; title?: string; note?: string }) {
  return (
    <Card>
      <div className="flex items-center gap-3.5">
        <span className="relative shrink-0 overflow-hidden rounded-xl border border-line p-1">
          <FakeQr className="size-14" />
          <span className="swas-scanline absolute inset-x-0 h-0.5 bg-accent shadow-[0_0_10px_var(--color-accent)]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-ink-3">{label}</p>
          <p className="text-[15px] font-semibold">{title}</p>
          {note ? (
            <p className="text-[13px] leading-snug text-ink-2">{note}</p>
          ) : (
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-good-50 px-2.5 py-1 text-[12px] font-semibold text-good">
              <Check className="size-3.5" strokeWidth={3} /> Pickup saved · 07:42
            </span>
          )}
        </div>
      </div>
    </Card>
  )
}

function Waiting() {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="relative grid size-11 shrink-0 place-items-center rounded-2xl bg-warn-50 text-warn">
          <CloudUpload className="size-5" />
          <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-white">3</span>
        </span>
        <div>
          <p className="text-[12px] text-ink-3">No network</p>
          <p className="text-[15px] font-semibold">3 pickups waiting</p>
          <p className="text-[12px] text-ink-2">They’ll send by themselves</p>
        </div>
      </div>
    </Card>
  )
}

function Steps() {
  const steps: [string, string][] = [
    ['Sign up with your email', 'Your own email. We send a 6-digit code to check it.'],
    ['The office approves you', 'Usually the same day. We email you when it’s done.'],
    ['Sign in with a code', 'No password to remember. A new code each time.'],
  ]
  return (
    <ol className="mt-6">
      {steps.map(([t, d], k) => (
        <li key={t} className="relative grid grid-cols-[36px_1fr] gap-3 pb-5 last:pb-0">
          {k < steps.length - 1 && <span aria-hidden className="absolute top-10 bottom-1 left-[17px] w-0.5 bg-white/15" />}
          <span className="grid size-9 place-items-center rounded-full bg-[#7dffa8]/12 text-[15px] font-semibold text-[#7dffa8]">{k + 1}</span>
          <div className="pt-1">
            <p className="text-[16px] font-semibold">{t}</p>
            <p className="mt-0.5 text-[14px] leading-snug text-white/60">{d}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

/* A QR-looking pattern for the picture only (not a real code) */
function FakeQr({ className }: { className?: string }) {
  const N = 21
  const cells: [number, number][] = []
  let seed = 142
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280), seed / 233280)
  const finder = (x: number, y: number) => (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!finder(x, y) && rnd() > 0.52) cells.push([x, y])
  const Eye = ({ x, y }: { x: number; y: number }) => (
    <g>
      <rect x={x} y={y} width="7" height="7" rx="1.6" fill="#121714" />
      <rect x={x + 1} y={y + 1} width="5" height="5" rx="1" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" rx="0.6" fill="#063B19" />
    </g>
  )
  return (
    <svg viewBox={`0 0 ${N} ${N}`} className={className} aria-hidden shapeRendering="crispEdges">
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#121714" />
      ))}
      <Eye x={0} y={0} />
      <Eye x={N - 7} y={0} />
      <Eye x={0} y={N - 7} />
    </svg>
  )
}
