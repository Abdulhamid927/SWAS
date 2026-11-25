/* First-run screens: three swipeable photo slides, then "Get started".
   Photos live in public/onboarding (free Pexels photos, see CREDITS.md there).
   Each slide has one small "app moment" laid over the photo (the next stop, the bin's
   QR label, the waiting pickups) so a collector sees what the app does before signing in. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MapPin, Check, CloudUpload, Navigation } from 'lucide-react'
import { Button, Logo, cx } from '../ui'

type Slide = { photo: string; pos: string; title: string; text: string; moment: ReactNode }

const SLIDES: Slide[] = [
  {
    photo: '/onboarding/route.jpg',
    pos: '50% 35%',
    title: 'Know your next stop.',
    text: 'Your stops for the day, in order, with the address and how to get in.',
    moment: <NextStop />,
  },
  {
    photo: '/onboarding/scan.jpg',
    pos: '72% 50%',
    title: 'Scan the bin. That’s the record.',
    text: 'Point your camera at the label on the bin. The time and place are saved for you.',
    moment: <BinLabel />,
  },
  {
    photo: '/onboarding/abuja.jpg',
    pos: '50% 40%',
    title: 'No network? Keep going.',
    text: 'Pickups wait safely on your phone and send by themselves when you’re back online.',
    moment: <Waiting />,
  },
]

export function Welcome({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const last = i === SLIDES.length - 1
  const next = () => (last ? onDone() : setI(i + 1))
  // Swipe left/right between slides
  const start = useRef<number | null>(null)
  const onDown = (e: React.PointerEvent) => (start.current = e.clientX)
  const onUp = (e: React.PointerEvent) => {
    if (start.current == null) return
    const dx = e.clientX - start.current
    start.current = null
    if (dx < -45 && !last) setI(i + 1)
    if (dx > 45 && i > 0) setI(i - 1)
  }
  // Load the other photos early so swiping never shows a blank
  useEffect(() => {
    SLIDES.forEach((s) => (new Image().src = s.photo))
  }, [])

  return (
    <div className="relative mx-auto flex h-dvh w-full max-w-[440px] touch-pan-y flex-col overflow-hidden bg-brand select-none" onPointerDown={onDown} onPointerUp={onUp}>
      {/* Photos cross-fade underneath */}
      <div className="absolute inset-x-0 top-0 h-[64%]">
        {SLIDES.map((s, n) => (
          <img key={s.photo} src={s.photo} alt="" draggable={false} style={{ objectPosition: s.pos }} className={cx('absolute inset-0 size-full object-cover transition-[opacity,transform] duration-700 ease-out', n === i ? 'scale-100 opacity-100' : 'scale-105 opacity-0')} />
        ))}
        {/* Brand tint: keeps white text readable on any photo */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(6_59_25/0.55)_0%,rgb(6_59_25/0)_28%,rgb(6_59_25/0)_55%,rgb(6_59_25/0.75)_100%)]" />
      </div>

      {/* Top bar over the photo */}
      <div className="relative z-10 flex items-center justify-between px-5 pt-[max(14px,env(safe-area-inset-top))]">
        <span className="flex items-center gap-2 text-white">
          <Logo size={28} />
          <span className="text-[15px] font-semibold">SWAS Collector</span>
        </span>
        {!last && (
          <button type="button" onClick={onDone} className="h-10 rounded-full px-4 text-[14px] font-semibold text-white/90 hover:bg-white/10">
            Skip
          </button>
        )}
      </div>

      {/* The app moment for this slide, sitting on the photo just above the sheet */}
      <div className="relative z-10 flex flex-1 items-end justify-center px-5 pb-6">
        <div key={i} className="swas-moment w-full">
          {SLIDES[i].moment}
        </div>
      </div>

      {/* White sheet with the words */}
      <div className="relative z-10 rounded-t-[30px] bg-surface px-6 pt-6 pb-[max(20px,env(safe-area-inset-bottom))]">
        <Progress n={SLIDES.length} at={i} onPick={setI} />
        <div key={i} className="swas-words mt-5 min-h-[124px]">
          <h1 className="text-[30px] leading-[1.08] font-semibold tracking-[-0.035em] text-balance">{SLIDES[i].title}</h1>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-2">{SLIDES[i].text}</p>
        </div>
        <Button className="mt-6" onClick={next}>
          {last ? 'Get started' : 'Next'}
        </Button>
      </div>
    </div>
  )
}

/* Which slide you're on: three bars, the current one filled orange */
function Progress({ n, at, onPick }: { n: number; at: number; onPick: (i: number) => void }) {
  return (
    <div className="flex gap-1.5" role="tablist" aria-label="Slides">
      {Array.from({ length: n }, (_, k) => (
        <button key={k} type="button" role="tab" aria-selected={k === at} aria-label={`Slide ${k + 1} of ${n}`} onClick={() => onPick(k)} className="group flex h-6 flex-1 items-center">
          <span className={cx('h-1.5 w-full rounded-full transition-colors duration-300', k === at ? 'bg-accent' : k < at ? 'bg-brand' : 'bg-line')} />
        </button>
      ))}
    </div>
  )
}

/* ---------------- the three "app moments" ---------------- */
function NextStop() {
  return (
    <div className="mx-auto max-w-[320px] rounded-[22px] bg-white/95 p-4 shadow-pop backdrop-blur">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-white">
          <MapPin className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-accent">Up next · stop 2 of 6</p>
          <p className="truncate text-[15px] font-semibold">Plot 14, Wuse Zone 4</p>
          <p className="text-[12px] text-ink-2">Gate on the left · ring the bell</p>
        </div>
        <span className="flex shrink-0 flex-col items-center text-brand">
          <Navigation className="size-4" />
          <span className="text-[12px] font-semibold tabular-nums">350 m</span>
        </span>
      </div>
    </div>
  )
}

/* The same label the team sticks on every bin */
function BinLabel() {
  return (
    <div className="relative mr-4 ml-auto w-[196px]">
      <div className="swas-stick rounded-[18px] bg-white p-3.5 shadow-pop">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-brand">
          <Logo size={14} /> SWAS · AEPB pilot
        </div>
        <FakeQr className="mx-auto mt-2.5 size-[112px]" />
        <p className="mt-2 text-center font-mono text-[15px] font-bold tracking-[0.08em]">QR-00142</p>
      </div>
      <span className="swas-saved absolute -right-5 -bottom-3 flex items-center gap-1.5 rounded-full bg-good py-1.5 pr-3.5 pl-2 text-[13px] font-semibold text-white shadow-pop">
        <span className="grid size-5 place-items-center rounded-full bg-white/25">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
        Pickup saved · 09:05
      </span>
    </div>
  )
}

function Waiting() {
  return (
    <div className="mx-auto flex max-w-[320px] items-center gap-3 rounded-full bg-white/95 py-2.5 pr-5 pl-2.5 shadow-pop backdrop-blur">
      <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-warn-50 text-warn">
        <CloudUpload className="size-5" />
        <span className="absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-white">3</span>
      </span>
      <div>
        <p className="text-[14px] font-semibold">3 pickups waiting</p>
        <p className="text-[12px] text-ink-2">They’ll send when you have network</p>
      </div>
    </div>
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

/* ---------------- Get started ---------------- */
export function Start({ onPick }: { onPick: (m: 'create' | 'login') => void }) {
  return (
    <div className="swas-screen relative mx-auto flex min-h-dvh w-full max-w-[440px] flex-col bg-surface">
      <div className="relative h-[46dvh] min-h-[280px] overflow-hidden">
        <img src="/onboarding/street.jpg" alt="" className="absolute inset-0 size-full object-cover" style={{ objectPosition: '50% 60%' }} />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(6_59_25/0.5)_0%,rgb(6_59_25/0.1)_40%,rgb(255_255_255/0)_70%,#fff_100%)]" />
        <span className="absolute top-[max(14px,env(safe-area-inset-top))] left-5 flex items-center gap-2 text-white">
          <Logo size={28} />
          <span className="text-[15px] font-semibold">SWAS Collector</span>
        </span>
      </div>
      <div className="-mt-10 flex flex-1 flex-col px-6 pb-[max(20px,env(safe-area-inset-bottom))]">
        <span className="relative grid size-16 place-items-center rounded-[20px] bg-white shadow-pop">
          <Logo size={40} />
        </span>
        <h1 className="mt-5 text-[32px] leading-[1.06] font-semibold tracking-[-0.035em] text-balance">Your next collection starts here.</h1>
        <p className="mt-3 text-[16px] leading-relaxed text-ink-2">New here? Create an account with your own email. An admin approves it, then you sign in with a code we email you. No password to remember.</p>
        <div className="mt-auto flex flex-col gap-3 pt-8">
          <Button onClick={() => onPick('create')}>Create an account</Button>
          <Button variant="ghost" onClick={() => onPick('login')}>
            Log in
          </Button>
        </div>
      </div>
    </div>
  )
}
