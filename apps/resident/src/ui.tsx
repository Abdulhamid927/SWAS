/* Shared building blocks: same look as the SWAS dashboard, sized for a phone and a thumb (works from 320 px wide) */
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { ArrowLeft, CircleAlert } from 'lucide-react'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** The computer layout's width (Tailwind's lg). Phones never cross it, so code that only matters on a computer can wait for it. */
const WIDE = '(min-width: 1024px)'
const wideQuery = () => (typeof matchMedia === 'function' ? matchMedia(WIDE) : null)
/** True on a window 1024 px or wider; updates when the window is resized */
export const useWide = () =>
  useSyncExternalStore(
    (l) => {
      const q = wideQuery()
      q?.addEventListener('change', l)
      return () => q?.removeEventListener('change', l)
    },
    () => wideQuery()?.matches ?? false,
  )

/** Page background behind the cards (same as --color-canvas in index.css) */
export const CANVAS = '#f1f3ef'

/** Colours the phone's status bar (time, battery) to match the screen, so the app reaches the top edge.
    Puts the previous colour back when the screen closes. */
export function useStatusBar(color: string) {
  useEffect(() => {
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
    const before = metas.map((m) => m.content)
    metas.forEach((m) => (m.content = color))
    return () => metas.forEach((m, i) => (m.content = before[i]))
  }, [color])
}

/** One phone-width column with room for the notch and the home bar.
    On a computer (1024 px and wider) it becomes a centred card on the canvas: a white 480 px card,
    or for a long form (`wide`) a 640 px column whose sections are cards of their own. */
export function Screen({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return (
    <div className="lg:grid lg:min-h-dvh lg:place-items-center lg:overflow-x-clip lg:px-6 lg:py-10">
      <div className={cx('swas-screen mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-5 pt-[max(16px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))] lg:min-h-0', wide ? 'lg:max-w-[640px] lg:p-0' : 'lg:max-w-[480px] lg:rounded-[var(--radius-card)] lg:bg-surface lg:p-10', className)}>
        {children}
      </div>
    </div>
  )
}

export function BackBar({ onBack, label = 'Back' }: { onBack: () => void; label?: string }) {
  return (
    <div className="-ml-2 flex h-12 items-center">
      <button type="button" onClick={onBack} aria-label={label} className="grid size-11 place-items-center rounded-full text-ink hover:bg-sunken active:bg-line/60">
        <ArrowLeft className="size-5" />
      </button>
    </div>
  )
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mt-2">
      <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">{children}</h1>
      {sub && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{sub}</p>}
    </div>
  )
}

/** Full-width button, tall enough for a thumb */
export function Button({ variant = 'primary', className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'link' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full text-[16px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        variant === 'primary' && 'swas-gloss h-14 w-full bg-brand text-white hover:bg-brand-800 active:bg-brand-800',
        variant === 'danger' && 'h-14 w-full bg-bad text-white hover:bg-[#9a1d2d]',
        variant === 'ghost' && 'h-14 w-full border border-line bg-surface text-ink hover:bg-sunken active:bg-sunken',
        variant === 'link' && 'h-11 px-2 text-[15px] text-brand underline-offset-4 hover:underline disabled:no-underline',
        className,
      )}
    />
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-2xl bg-bad-50 px-4 py-3 text-[14px] font-medium text-bad">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

/** The SWAS mark, same as the dashboard */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#063B19" />
      <path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill="#fff" />
      <circle cx="21.5" cy="21.5" r="3" fill="#D34E15" />
    </svg>
  )
}

/** "e•••@example.com": enough to recognise the address, not enough to read it out loud */
export const maskEmail = (e: string) => {
  const [name, domain] = e.split('@')
  if (!domain) return e
  return `${name.slice(0, 1)}•••@${domain}`
}

/** A flat white card on the canvas */
/** A flat card. `tone` sets the background, so a coloured card never fights the white one in the class list. */
export function Card({ children, className, tone = 'surface' }: { children: ReactNode; className?: string; tone?: 'surface' | 'brand' }) {
  return <div className={cx('rounded-[var(--radius-card)] p-5', tone === 'brand' ? 'bg-brand text-white' : 'bg-surface', className)}>{children}</div>
}
