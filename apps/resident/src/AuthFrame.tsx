/* The layout for the sign-in, code, sign-up and waiting screens, in the public website's style.
   Computer (1024 px and wider): the form on the left, a tall rounded photo on the right with a caption
   and one floating white card. Phones and tablets: the photo on top, the form slides up over it.
   Pictures: public/auth/ (copied from the website, see public/auth/CREDITS.md). */
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Logo, cx } from './ui'

export type Photo = 'porch' | 'scan' | 'gate' | 'estate' | 'label' | 'office'

const ALT: Record<Photo, string> = {
  porch: 'A resident on the porch at dusk, holding a phone that shows a green tick',
  scan: 'A collector scans the label on a green bin with a phone',
  gate: 'A woman wheels a green bin out through her gate',
  estate: 'An Abuja estate from above, with green bins at the gates',
  label: 'A SWAS label with a QR code being pressed onto a green bin',
  office: 'A quiet office desk by a window, a laptop showing a map of pickups',
}
/** The public website's home page. Always the full address: on resident.swaswaste.com, "/" is the dashboard itself. */
export const HOME_URL = 'https://swaswaste.com/'

/** "Back to home page", top left of every sign-in screen */
export function HomeLink() {
  return (
    <a href={HOME_URL} className="-ml-2 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-[14px] font-semibold text-ink-2 hover:text-ink">
      <ArrowLeft className="size-4" /> Back to home page
    </a>
  )
}

const src = (p: Photo, w: 800 | 1600) => `${import.meta.env.BASE_URL}auth/${p}-${w}.jpg`

/** Where the floating card sits on the computer's photo (on phones it always sits at the bottom left) */
type CardAt = 'top-right' | 'middle-left' | 'middle-right'
const AT: Record<CardAt, string> = {
  'top-right': 'lg:top-9 lg:right-9 lg:left-auto lg:bottom-auto',
  'middle-left': 'lg:top-[38%] lg:left-9 lg:bottom-auto',
  'middle-right': 'lg:top-[30%] lg:right-9 lg:left-auto lg:bottom-auto',
}

export function AuthFrame({
  photo,
  focus,
  card,
  cardAt = 'top-right',
  caption,
  captionSub,
  top,
  foot,
  children,
}: {
  photo: Photo
  /** CSS object-position, to keep the subject in view when the photo is cropped */
  focus?: string
  card: ReactNode
  cardAt?: CardAt
  caption?: string
  captionSub?: string
  /** A small link at the top of the form side (e.g. back, or "Already registered? Sign in") */
  top?: ReactNode
  foot?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[minmax(440px,46%)_1fr]">
      {/* The photo: on top on phones, the right-hand side on a computer */}
      <div className="relative lg:order-2 lg:p-4 lg:pl-0">
        <div className="relative h-[38svh] min-h-[230px] max-h-[420px] overflow-hidden bg-brand lg:sticky lg:top-4 lg:h-[calc(100dvh-32px)] lg:max-h-none lg:min-h-[560px] lg:rounded-[30px]">
          <img
            key={photo}
            src={src(photo, 1600)}
            srcSet={`${src(photo, 800)} 800w, ${src(photo, 1600)} 1600w`}
            sizes="(min-width: 1024px) 54vw, 100vw"
            alt={ALT[photo]}
            fetchPriority="high"
            className="swas-auth-img absolute inset-0 size-full object-cover"
            style={focus ? { objectPosition: focus } : undefined}
          />
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(4_16_9/0.45)_0%,rgb(4_16_9/0)_30%,rgb(4_16_9/0)_50%,rgb(4_16_9/0.78)_100%)] lg:bg-[linear-gradient(180deg,rgb(4_16_9/0.25)_0%,rgb(4_16_9/0)_28%,rgb(4_16_9/0)_50%,rgb(4_16_9/0.78)_100%)]" />
          {/* The logo sits on the photo and also leads to the website's home page */}
          <a href={HOME_URL} aria-label="SWAS home page" className="absolute top-[max(18px,env(safe-area-inset-top))] left-5 z-10 flex items-center gap-2.5 rounded-xl text-white lg:top-9 lg:left-9">
            <Logo size={34} />
            <span className="leading-none">
              <b className="block text-[18px] font-extrabold tracking-[-0.02em]">SWAS</b>
              <small className="mt-0.5 block text-[11px] font-medium opacity-80">by Urbanice</small>
            </span>
          </a>
          <div className={cx('swas-auth-card absolute bottom-12 left-4 z-10 w-[min(330px,calc(100%-32px))] lg:w-[min(340px,calc(100%-72px))]', AT[cardAt])}>{card}</div>
          {caption && (
            <div className="absolute inset-x-9 bottom-8 z-10 hidden text-white lg:block">
              <p className="max-w-[520px] text-[clamp(26px,2.5vw,38px)] leading-[1.05] font-semibold tracking-[-0.04em]">{caption}</p>
              {captionSub && <p className="mt-3 text-[14px] text-white/80">{captionSub}</p>}
            </div>
          )}
        </div>
      </div>

      {/* The form: a sheet over the photo on phones, the left-hand side on a computer */}
      <main className="relative z-10 -mt-7 flex min-h-[calc(100svh-38svh+28px)] flex-col rounded-t-[28px] bg-canvas px-5 pt-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-8 lg:mt-0 lg:min-h-dvh lg:rounded-none lg:px-[clamp(28px,5vw,72px)] lg:pt-9 lg:pb-8">
        <div className="mx-auto flex w-full max-w-[480px] flex-wrap items-center justify-between gap-x-4 lg:mx-0 lg:max-w-none">
          <HomeLink />
          {top}
        </div>
        <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center py-7 lg:mx-0 lg:max-w-[430px] lg:py-12">{children}</div>
        {foot && <p className="mx-auto w-full max-w-[480px] text-[13px] leading-relaxed text-ink-3 lg:mx-0 lg:max-w-none">{foot}</p>}
      </main>
    </div>
  )
}

/** The two-tone heading: "Welcome back." with a grey second line */
export function BigTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <h1 className="text-[clamp(36px,4.2vw,56px)] leading-[0.98] font-semibold tracking-[-0.05em]">
      {children}
      {sub && <span className="block text-ink-3">{sub}</span>}
    </h1>
  )
}

/** The floating white card on the photo, like "Bin SW-0412 collected" on the website */
export function FloatCard({ icon, tone = 'good', label, when, title, text, pulse }: { icon: ReactNode; tone?: 'good' | 'brand' | 'accent' | 'ink'; label: string; when: string; title: string; text: string; pulse?: boolean }) {
  const bg = { good: 'bg-good', brand: 'bg-brand', accent: 'bg-accent', ink: 'bg-ink' }[tone]
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-3.5 rounded-[22px] bg-surface px-4 py-3.5 text-ink shadow-[0_40px_80px_-30px_rgb(0_0_0/0.6)] lg:px-[18px] lg:py-[15px]">
      <span className={cx('relative grid size-10 place-items-center rounded-[13px] text-white lg:size-[46px] lg:rounded-[15px]', bg, pulse && 'swas-pulse')}>{icon}</span>
      <span className="min-w-0">
        <span className="flex justify-between gap-2.5 text-[12px] text-ink-3">
          <span>{label}</span>
          <span>{when}</span>
        </span>
        <b className="mt-0.5 block text-[15px] font-bold tracking-[-0.01em] lg:text-[16px]">{title}</b>
        <span className="block text-[13px] text-ink-2">{text}</span>
      </span>
    </div>
  )
}

/** A tick that draws itself when the card arrives */
export function DrawnTick() {
  return (
    <svg viewBox="0 0 24 24" className="swas-tick size-[22px]" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

/** A flat white field with no border line; a thin green line while typing, red when wrong */
export const authField = (bad = false) =>
  cx('h-14 w-full rounded-2xl border-[1.5px] bg-surface px-[18px] text-[16px] outline-none transition-colors placeholder:text-[#a8aea9] focus:border-brand', bad ? 'border-bad' : 'border-transparent')

/** The small link at the top of the form side */
export function TopLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="-mr-2 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-[14px] font-medium text-ink-2 hover:text-ink">
      {children}
    </button>
  )
}

/** The office's number, for anyone stuck */
export const HELP = (
  <>
    Trouble signing in? Call or WhatsApp{' '}
    <a href="tel:+2347025515771" className="font-semibold whitespace-nowrap text-ink-2">
      +234 702 551 5771
    </a>
    , any time.
  </>
)

/** The orange main button, like the website's */
export function GoButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex h-[58px] w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-[16px] font-semibold text-white shadow-[0_14px_30px_-14px_rgb(211_78_21/0.8)] transition-colors hover:bg-accent-dark active:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none',
        className,
      )}
    />
  )
}
