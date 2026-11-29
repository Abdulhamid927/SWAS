import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { cx } from '../components/ui'

/* ------------------------------------------------------------------
   Layout for the sign-in pages ONLY (Login, SetPassword), in the public
   website's style, night version: the form on a deep green-black on the
   left, a tall rounded photo on the right with a caption and one floating
   white card. Phones and tablets: the photo on top, the form slides up
   over it. The rest of the dashboard keeps its own look.
   Pictures: public/auth/ (the website's own, see public/auth/CREDITS.md).
------------------------------------------------------------------- */

export type Photo = 'truck' | 'office'
const ALT: Record<Photo, string> = {
  truck: 'A SWAS collection truck on an Abuja street in the early morning',
  office: 'A quiet office desk by a window, a laptop showing a map of pickups',
}
/** The public website's home page */
export const HOME_URL = 'https://swaswaste.com/'

const src = (p: Photo, w: 800 | 1600) => `/auth/${p}-${w}.jpg`

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="10" fill="#fff" />
      <path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill="#063B19" />
      <circle cx="21.5" cy="21.5" r="3" fill="#D34E15" />
    </svg>
  )
}

function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-white">
      <Mark className="size-9" />
      <span className="leading-none">
        <b className="block text-[19px] font-extrabold tracking-[-0.02em]">SWAS</b>
        <small className="mt-0.5 block text-[11px] font-medium text-white/60">by Urbanice</small>
      </span>
    </span>
  )
}

export function AuthLayout({
  photo,
  focus,
  card,
  caption,
  top,
  foot,
  children,
}: {
  photo: Photo
  focus?: string
  card: ReactNode
  caption?: string
  /** A small link at the top right of the form side ("Back to home page" is always at the top left) */
  top?: ReactNode
  foot?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-h-dvh bg-[#07120c] text-white lg:grid lg:grid-cols-[minmax(440px,46%)_1fr]">
      {/* The photo: on top on phones, the right-hand side on a computer */}
      <div className="relative lg:order-2 lg:p-4 lg:pl-0">
        <div className="relative h-[34svh] min-h-[220px] max-h-[400px] overflow-hidden bg-[#0e1c14] lg:sticky lg:top-4 lg:h-[calc(100dvh-32px)] lg:max-h-none lg:min-h-[560px] lg:rounded-[30px]">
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
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(7_18_12/0.5)_0%,rgb(7_18_12/0)_32%,rgb(7_18_12/0)_50%,rgb(7_18_12/0.85)_100%)]" />
          {/* The logo sits on the photo and also leads to the website's home page */}
          <a href={HOME_URL} aria-label="SWAS home page" className="absolute top-[max(18px,env(safe-area-inset-top))] left-5 z-10 rounded-xl lg:top-9 lg:left-9">
            <Brand />
          </a>
          <div className="swas-auth-card absolute bottom-12 left-4 z-10 w-[min(330px,calc(100%-32px))] lg:top-9 lg:right-9 lg:bottom-auto lg:left-auto lg:w-[min(340px,calc(100%-72px))]">{card}</div>
          {caption && <p className="absolute inset-x-9 bottom-8 z-10 hidden max-w-[520px] text-[clamp(26px,2.5vw,38px)] leading-[1.05] font-semibold tracking-[-0.04em] text-white lg:block">{caption}</p>}
        </div>
      </div>

      {/* The form */}
      <section className="relative z-10 -mt-7 flex min-h-[calc(100svh-34svh+28px)] flex-col rounded-t-[28px] bg-[#07120c] px-5 pt-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-8 lg:mt-0 lg:min-h-dvh lg:rounded-none lg:px-[clamp(28px,5vw,72px)] lg:pt-9 lg:pb-8">
        <div className="mx-auto flex w-full max-w-[480px] items-center justify-between gap-4 lg:mx-0 lg:max-w-none">
          <TopLink href={HOME_URL}>Back to home page</TopLink>
          {top}
        </div>
        <div className="swas-auth-body mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center py-8 lg:mx-0 lg:max-w-[430px] lg:py-12">{children}</div>
        {foot && <p className="mx-auto w-full max-w-[480px] text-[13px] leading-relaxed text-white/45 lg:mx-0 lg:max-w-none">{foot}</p>}
      </section>
    </div>
  )
}

/** The mint "SWAS office" badge above the heading */
export function OfficeBadge() {
  return (
    <span className="inline-flex items-center gap-2 self-start rounded-full bg-[#7dffa8]/10 px-3 py-1.5 text-[13px] font-semibold text-[#7dffa8]">
      <span className="size-1.5 rounded-full bg-[#7dffa8]" /> SWAS office
    </span>
  )
}

/** The two-tone heading, night version */
export function BigTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <h1 className="mt-5 text-[clamp(36px,4.2vw,56px)] leading-[0.98] font-semibold tracking-[-0.05em] text-white">
      {children}
      {sub && <span className="block text-white/40">{sub}</span>}
    </h1>
  )
}

/** The floating white card on the photo */
export function FloatCard({ icon, label, when, title, text, pulse, children }: { icon: ReactNode; label: string; when: string; title: string; text: string; pulse?: boolean; children?: ReactNode }) {
  return (
    <div className="rounded-[22px] bg-white px-4 py-3.5 text-ink shadow-[0_40px_80px_-30px_rgb(0_0_0/0.6)] lg:px-[18px] lg:py-[15px]">
      <div className="grid grid-cols-[auto_1fr] items-center gap-3.5">
        <span className={cx('relative grid size-10 place-items-center rounded-[13px] bg-brand text-white lg:size-[46px] lg:rounded-[15px]', pulse && 'swas-auth-pulse')}>{icon}</span>
        <span className="min-w-0">
          <span className="flex justify-between gap-2.5 text-[12px] text-ink-3">
            <span>{label}</span>
            <span>{when}</span>
          </span>
          <b className="mt-0.5 block text-[15px] font-bold tracking-[-0.01em] lg:text-[16px]">{title}</b>
          <span className="block text-[13px] text-ink-2">{text}</span>
        </span>
      </div>
      {children}
    </div>
  )
}

/** A flat field on the night background: no border line, a thin mint line while typing */
export const nightField = 'h-14 w-full rounded-2xl border-[1.5px] border-transparent bg-white/[0.06] px-[18px] text-[16px] text-white outline-none transition-colors placeholder:text-white/30 focus:border-[#7dffa8] disabled:opacity-50'

/** The orange main button */
export const goBtn = 'flex h-[58px] w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-[16px] font-semibold text-white shadow-[0_14px_30px_-14px_rgb(211_78_21/0.9)] transition-colors hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none'

/** The small back link at the top */
export function TopLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="-mx-2 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-[14px] font-medium text-white/60 hover:text-white">
      <ArrowLeft className="size-4" /> {children}
    </a>
  )
}
