/* Shared building blocks: same look as the SWAS dashboard, sized for a phone and a thumb */
import { useEffect, type ReactNode } from 'react'
import { ArrowLeft, Check, CircleAlert } from 'lucide-react'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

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

/** The sign-in pages (Create account, Log in, codes). Fills the whole window on every screen:
    on a phone, one column edge to edge; from tablet width a photo fills the left half and the form sits on the right,
    so there are never empty white strips beside a narrow column. */
export function Screen({ children, className, photo = '/onboarding/team.jpg' }: { children: ReactNode; className?: string; photo?: string }) {
  return (
    <div className="swas-screen flex swas-min-h-screen w-full bg-canvas">
      <div aria-hidden className="relative hidden w-1/2 shrink-0 overflow-hidden md:block">
        <img src={photo} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(4_33_15/0.1)_40%,rgb(4_25_12/0.85))]" />
        <div className="absolute inset-x-10 bottom-10 text-white">
          <Logo size={36} />
          <p className="mt-4 max-w-[16ch] text-[34px] leading-[1.08] font-medium tracking-[-0.03em]">Cleaner streets, one bin at a time.</p>
        </div>
      </div>
      <div className={cx('mx-auto flex w-full max-w-[440px] flex-col px-5 pt-[max(16px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))] md:max-w-[480px] md:justify-center md:px-10 md:py-12', className)}>{children}</div>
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

/** Full-width button, tall enough for gloves and a moving bus */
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

export const maskEmail = (e: string) => e

/** Panel that slides up from the bottom (details, reasons). Tap outside or the handle to close. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" onClick={onClose} className="swas-fade absolute inset-0 bg-ink/45" />
      <div className="swas-sheet relative swas-max-h-sheet w-full max-w-[440px] overflow-y-auto rounded-t-[28px] bg-surface px-5 pt-2.5 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
        <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
        {children}
      </div>
    </div>
  )
}

/** Short message at the bottom that goes away by itself */
export function Toast({ message, tone = 'good', onDone }: { message: string | null; tone?: 'good' | 'warn'; onDone: () => void }) {
  useEffect(() => {
    if (!message) return
    const t = setTimeout(onDone, 3200)
    return () => clearTimeout(t)
  }, [message]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!message) return null
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-50 flex justify-center px-5">
      <p className={cx('swas-pop flex items-center gap-2 rounded-full px-4 py-2.5 text-[14px] font-semibold text-white shadow-pop', tone === 'good' ? 'bg-brand' : 'bg-warn')}>
        <Check className="size-4" strokeWidth={3} /> {message}
      </p>
    </div>
  )
}

export function Chip({ tone = 'idle', children }: { tone?: 'good' | 'warn' | 'bad' | 'idle' | 'info' | 'brand'; children: ReactNode }) {
  const c = { good: 'bg-good-50 text-good', warn: 'bg-warn-50 text-warn', bad: 'bg-bad-50 text-bad', idle: 'bg-idle-50 text-idle', info: 'bg-info-50 text-info', brand: 'bg-brand-50 text-brand' }[tone]
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap', c)}>{children}</span>
}
