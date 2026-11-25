import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, CheckCircle2 } from 'lucide-react'
import { cx } from './ui'

/* Close on Escape and lock page scroll while an overlay is open */
function useOverlay(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
}

/* Right-hand slide-over panel (used for Create bin) */
export function Drawer({ open, onClose, title, subtitle, children, footer }: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer: ReactNode
}) {
  useOverlay(open, onClose)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('input, button, select')?.focus()
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[2000] flex justify-end">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative m-3 flex w-full max-w-[520px] flex-col overflow-hidden rounded-card bg-surface shadow-2xl animate-[swas-drawer_.28s_ease-out]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line p-6">
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{title}</h2>
            {subtitle && <p className="mt-1 text-[13px] text-ink-2">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full border border-line text-ink-2 hover:bg-sunken hover:text-ink">
            <X className="size-[18px]" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-line bg-sunken/60 p-4">{footer}</div>
      </div>
    </div>,
    document.body,
  )
}

/* Centred dialog (used for Assign to collector) */
export function Modal({ open, onClose, title, subtitle, children, footer }: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer: ReactNode
}) {
  useOverlay(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[2000] grid place-items-center p-4">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative flex max-h-[90vh] w-full max-w-[520px] flex-col overflow-hidden rounded-card bg-surface shadow-2xl animate-[swas-pop_.2s_ease-out]">
        <div className="flex items-start justify-between gap-4 p-6 pb-2">
          <div>
            <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
            {subtitle && <p className="mt-1 text-[13px] text-ink-2">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink">
            <X className="size-[18px]" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-4">{children}</div>
        <div className="flex items-center justify-end gap-2 p-4 pt-2">{footer}</div>
      </div>
    </div>,
    document.body,
  )
}

/* Bottom-centre confirmation toast */
export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return
    const t = setTimeout(onDone, 3200)
    return () => clearTimeout(t)
  }, [message, onDone])
  if (!message) return null
  return createPortal(
    <div role="status" className="fixed bottom-6 left-1/2 z-[2100] -translate-x-1/2 animate-[swas-pop_.2s_ease-out]">
      <div className="flex items-center gap-2.5 rounded-full bg-ink py-3 pr-5 pl-4 text-[14px] font-medium text-white shadow-2xl">
        <CheckCircle2 className="size-[18px] text-[#7fd6a1]" />
        {message}
      </div>
    </div>,
    document.body,
  )
}

/* Shared buttons */
export function Button({ variant = 'primary', className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'accent' | 'ghost' | 'danger' | 'quiet' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        variant === 'primary' && 'swas-gloss bg-brand text-white hover:bg-brand-800',
        variant === 'accent' && 'bg-accent font-bold text-white swas-gloss-accent hover:bg-accent-dark',
        variant === 'ghost' && 'border border-line bg-surface text-ink hover:bg-sunken',
        // Destructive confirm (deactivate, retire, remove)
        variant === 'danger' && 'bg-bad text-white hover:bg-[#9a1d2d]',
        // Low-key action next to the main ones (e.g. Deactivate on a profile)
        variant === 'quiet' && 'text-ink-2 hover:bg-bad-50 hover:text-bad',
        className,
      )}
    />
  )
}
