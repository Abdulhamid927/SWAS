/* Icons for server events (notifications and the activity list) */
import { CloudUpload, MapPinOff, Megaphone, CircleCheck, UserPlus, UserX, QrCode, Copy, ShieldOff, Bell, LogIn, LogOut, House, MessageSquareWarning, ShieldQuestion, Mail, type LucideIcon } from 'lucide-react'
import { cx } from '../components/ui'

const map: Record<string, { icon: LucideIcon; tint: string }> = {
  sync: { icon: CloudUpload, tint: 'bg-brand-50 text-brand' },
  unverified: { icon: MapPinOff, tint: 'bg-warn-50 text-warn' },
  report: { icon: Megaphone, tint: 'bg-bad-50 text-bad' },
  report_resolved: { icon: CircleCheck, tint: 'bg-good-50 text-good' },
  collector: { icon: UserPlus, tint: 'bg-info-50 text-info' },
  collector_off: { icon: UserX, tint: 'bg-idle-50 text-idle' },
  qr: { icon: QrCode, tint: 'bg-brand-50 text-brand' },
  duplicate: { icon: Copy, tint: 'bg-warn-50 text-warn' },
  resident_erased: { icon: ShieldOff, tint: 'bg-idle-50 text-idle' },
  signin: { icon: LogIn, tint: 'bg-good-50 text-good' },
  signout: { icon: LogOut, tint: 'bg-idle-50 text-idle' },
  // Residents: sign-ups and decisions on them, their reports, their disputed pickups
  resident: { icon: House, tint: 'bg-info-50 text-info' },
  resident_report: { icon: MessageSquareWarning, tint: 'bg-accent-50 text-accent-dark' },
  dispute: { icon: ShieldQuestion, tint: 'bg-warn-50 text-warn' },
  // Messages from the public website's contact form
  website: { icon: Mail, tint: 'bg-brand-50 text-brand' },
}

export function EventIcon({ kind }: { kind: string }) {
  const m = map[kind] ?? { icon: Bell, tint: 'bg-sunken text-ink-2' }
  return (
    <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', m.tint)}>
      <m.icon className="size-[17px]" strokeWidth={1.9} />
    </span>
  )
}
