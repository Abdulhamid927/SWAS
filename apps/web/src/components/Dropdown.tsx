import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cx } from './ui'

/*
  Small popover menu anchored to its trigger.
  Closes on outside click, Escape, or when an item calls close().
*/
export function Dropdown({
  trigger,
  children,
  align = 'left',
  width = 240,
  label,
}: {
  trigger: (open: boolean) => ReactNode
  children: (close: () => void) => ReactNode
  align?: 'left' | 'right'
  width?: number
  label: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)} className="block rounded-full">
        {trigger(open)}
      </button>
      {open && (
        <div
          role="menu"
          style={{ width }}
          className={cx(
            'absolute top-[calc(100%+8px)] z-[1500] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[20px] border border-line bg-surface p-1.5 shadow-[0_24px_48px_-20px_rgb(18_23_20/0.35)] animate-[swas-pop_.16s_ease-out]',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

/* A selectable row (for single-choice menus like period and zone) */
export function MenuOption({ selected, onClick, children, hint }: { selected?: boolean; onClick: () => void; children: ReactNode; hint?: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={!!selected}
      onClick={onClick}
      className={cx(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] transition-colors',
        selected ? 'bg-brand-50 font-semibold text-brand' : 'text-ink hover:bg-sunken',
      )}
    >
      <span className="flex-1">{children}</span>
      {hint && <span className="text-[12px] font-normal text-ink-3">{hint}</span>}
      <Check className={cx('size-4 shrink-0', selected ? 'opacity-100' : 'opacity-0')} strokeWidth={2.5} />
    </button>
  )
}
