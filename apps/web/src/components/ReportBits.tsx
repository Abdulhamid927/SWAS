import { Trash2, CalendarX2, Waves, Construction, Wrench } from 'lucide-react'
import { cx } from './ui'
import type { ReportKind } from '../data/reportStore'

const kindMeta: Record<ReportKind, { icon: typeof Trash2; tint: string }> = {
  'Full bin': { icon: Trash2, tint: 'bg-brand-50 text-brand' },
  'Missed pickup': { icon: CalendarX2, tint: 'bg-warn-50 text-warn' },
  Overflow: { icon: Waves, tint: 'bg-bad-50 text-bad' },
  'Illegal dumping': { icon: Construction, tint: 'bg-accent-50 text-accent-dark' },
  'Damaged bin': { icon: Wrench, tint: 'bg-info-50 text-info' },
}

/* Icon for a report kind, in a tinted tile (or plain, inline) */
export function KindIcon({ kind, size = 18, plain }: { kind: ReportKind; size?: number; plain?: boolean }) {
  const { icon: Icon, tint } = kindMeta[kind]
  if (plain) return <Icon style={{ width: size, height: size }} />
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-xl', tint)} style={{ width: size + 20, height: size + 20 }}>
      <Icon style={{ width: size, height: size }} strokeWidth={1.75} />
    </span>
  )
}
