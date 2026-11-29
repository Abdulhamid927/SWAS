import { Link } from 'react-router'
import { useState, type ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { BinStatus } from '../data/sample'

/* Small class-name joiner */
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

/* White rounded card - the core surface from Reference 1 */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('rounded-card bg-surface shadow-card', className)}>{children}</section>
}

/* Card header: title + quiet subtitle on the left, actions on the right */
export function CardHeader({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-[180px] flex-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  )
}

/* The ↗ circle button that opens a card's full page */
export function OpenButton({ label, onDark, to }: { label: string; onDark?: boolean; to: string }) {
  const cls = 'grid size-10 shrink-0 place-items-center rounded-full border transition-colors'
  return (
    <Link
      to={to}
      aria-label={label}
      title={label}
      className={cx(cls, onDark ? 'border-white/15 text-white hover:bg-white/10' : 'border-line text-ink hover:border-brand hover:bg-brand hover:text-white')}
    >
      <ArrowUpRight className="size-[18px]" strokeWidth={1.75} />
    </Link>
  )
}

/* Segmented pill toggle (Monthly / Annually style) */
export function PillToggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div role="tablist" className="inline-flex rounded-full bg-sunken p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors',
            o.value === value ? 'swas-gloss bg-brand text-white' : 'text-ink-2 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* Status: always a dot + a text label, never colour alone */
export const statusMeta: Record<BinStatus, { label: string; dot: string; chip: string; hex: string }> = {
  collected: { label: 'Collected', dot: 'bg-good', chip: 'bg-good-50 text-good', hex: '#1d8a4a' },
  pending: { label: 'Pending', dot: 'bg-idle', chip: 'bg-idle-50 text-idle', hex: '#8a9190' },
  missed: { label: 'Missed', dot: 'bg-bad', chip: 'bg-bad-50 text-bad', hex: '#b42335' },
  unverified: { label: 'GPS unverified', dot: 'bg-warn', chip: 'bg-warn-50 text-warn', hex: '#c58a12' },
}

export function StatusChip({ tone, children }: { tone: 'good' | 'warn' | 'bad' | 'info' | 'idle'; children: ReactNode }) {
  const tones = {
    good: 'bg-good-50 text-good',
    warn: 'bg-warn-50 text-warn',
    bad: 'bg-bad-50 text-bad',
    info: 'bg-info-50 text-info',
    idle: 'bg-idle-50 text-idle',
  }
  const dots = { good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', info: 'bg-info', idle: 'bg-idle' }
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold', tones[tone])}>
      <span className={cx('size-1.5 rounded-full', dots[tone])} />
      {children}
    </span>
  )
}

/* Big number with the decimals in quiet grey (Reference 1) */
export function BigNumber({ value, decimals = 0, suffix, className }: { value: number; decimals?: number; suffix?: string; className?: string }) {
  const [whole, dec] = value.toFixed(decimals).split('.')
  return (
    <span className={cx('font-semibold tracking-[-0.03em] tabular-nums', className)}>
      {Number(whole).toLocaleString('en-NG')}
      {dec && <span className="opacity-55">.{dec}</span>}
      {suffix && <span className="opacity-55">{suffix}</span>}
    </span>
  )
}

/* Avatar circle: a profile picture when there is one, otherwise initials */
const avatarTints = ['#dde9e0', '#fcefe8', '#e8eefb', '#fdf3dc', '#efe9f7']
export function Avatar({ initials, index = 0, size = 32, ring, photo }: { initials: string; index?: number; size?: number; ring?: boolean; photo?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null)
  const showPhoto = !!photo && failed !== photo
  return (
    <span
      className={cx('grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-ink', ring && 'ring-2 ring-white')}
      style={{ width: size, height: size, background: avatarTints[index % avatarTints.length], fontSize: size * 0.36 }}
    >
      {showPhoto ? <img src={`/api/photos/${photo}`} alt="" loading="lazy" onError={() => setFailed(photo)} className="size-full object-cover" /> : initials}
    </span>
  )
}
