import { Fragment } from 'react'
import { NavLink } from 'react-router'
import { signOut } from '../auth/auth'
import { LayoutGrid, Trash2, Users, CircleUserRound, QrCode, Megaphone, ClipboardCheck, Map as MapIcon, CalendarDays, Building2, ScrollText, PanelLeftClose, PanelLeftOpen, X, Settings, LogOut, Home, ListChecks, FileBarChart, Hexagon, type LucideIcon } from 'lucide-react'
import { useMode } from '../pilot/mode'
import { cx } from '../components/ui'
import { useBins, useQrCodes, binForQr } from '../data/binStore'
import { useRequests } from '../data/userStore'
import { useReports, isOverdue } from '../data/reportStore'
import { useCorrections, useMerges } from '../data/reviewStore'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

/* Day-to-day work */
const nav: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutGrid },
  { to: '/live-map', label: 'Map view', icon: MapIcon },
  { to: '/bins', label: 'Bins', icon: Trash2 },
  { to: '/qr-codes', label: 'QR codes', icon: QrCode },
  { to: '/collectors', label: 'Collectors', icon: Users },
  { to: '/users', label: 'Users', icon: CircleUserRound },
  { to: '/reports', label: 'Reports', icon: Megaphone },
  { to: '/review', label: 'Review', icon: ClipboardCheck },
]
/* Pilot mode: real field data only */
const pilotNav: NavItem[] = [
  { to: '/pilot', label: 'Overview', icon: LayoutGrid },
  { to: '/pilot/households', label: 'Households', icon: Home },
  { to: '/pilot/collections', label: 'Collections', icon: ListChecks },
  { to: '/pilot/reports', label: 'Reports', icon: Megaphone },
  { to: '/pilot/collectors', label: 'Collectors', icon: Users },
  { to: '/pilot/qr', label: 'QR labels', icon: QrCode },
  { to: '/pilot/areas', label: 'Pilot areas', icon: Hexagon },
  { to: '/pilot/summary', label: 'Pilot report', icon: FileBarChart },
]
/* Set-up and oversight */
const manage: NavItem[] = [
  { to: '/schedules', label: 'Schedules', icon: CalendarDays },
  { to: '/contractors', label: 'Contractors', icon: Building2 },
  { to: '/audit', label: 'Audit log', icon: ScrollText },
]

export function Logo({ collapsed }: { collapsed: boolean }) {
  return (
    <div className={cx('flex items-center gap-3', collapsed && 'justify-center')}>
      <svg viewBox="0 0 32 32" className="size-10 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="10" fill="#063B19" />
        <path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill="#fff" />
        <circle cx="21.5" cy="21.5" r="3" fill="#D34E15" />
      </svg>
      {!collapsed && (
        <div className="leading-tight">
          <div className="text-[19px] font-bold tracking-[-0.02em] text-brand">SWAS</div>
          <div className="text-[11px] font-medium text-ink-2">by Urbanice · AEPB</div>
        </div>
      )}
    </div>
  )
}

export function Sidebar({ collapsed, canToggle, onToggle, drawer, onClose }: { collapsed: boolean; canToggle: boolean; onToggle: () => void; drawer?: boolean; onClose?: () => void }) {
  // Badge = bins that still need a collector
  const unassigned = useBins().filter((b) => !b.collectorId).length
  // Schedules badge = schedule change requests waiting for a decision
  const pendingReqs = useRequests().filter((r) => r.status === 'pending').length
  // QR badge = codes on bins that have never been printed
  const unprinted = useQrCodes().filter((q) => q.printed === 0 && binForQr(q.code)).length
  // Reports badge = reports past their response target
  const overdueReports = useReports().filter((r) => isOverdue(r)).length
  // Review badge = field corrections and duplicate registrations waiting
  const toReview = useCorrections().filter((c) => c.status === 'pending').length + useMerges().filter((m) => m.status === 'pending').length
  const mode = useMode()
  const pilot = mode === 'pilot'
  // Pilot: the full product's sample-only pages sit in their own section, marked Demo
  const items = pilot ? [...pilotNav, ...manage] : [...nav, ...manage]
  const badges: Record<string, number | undefined> = pilot ? {} : { '/bins': unassigned || undefined, '/qr-codes': unprinted || undefined, '/schedules': pendingReqs || undefined, '/reports': overdueReports || undefined, '/review': toReview || undefined }
  return (
    <aside
      className={cx(
        'flex shrink-0 flex-col bg-surface p-3',
        drawer
          ? 'h-full w-[min(288px,86vw)] overflow-y-auto rounded-r-card shadow-pop'
          : cx('sticky top-4 h-[calc(100vh-2rem)] overflow-y-auto rounded-card shadow-card transition-[width] duration-300 [scrollbar-width:none]', collapsed ? 'w-[68px] sm:w-[76px]' : 'w-[248px]'),
      )}
    >
      <div className={cx('flex items-center px-1.5 pt-2 pb-6', collapsed ? 'flex-col gap-4' : 'justify-between')}>
        <Logo collapsed={collapsed} />
        {canToggle && <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="grid size-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
        >
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
        </button>}
        {drawer && (
          <button type="button" onClick={onClose} aria-label="Close menu" className="grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-sunken hover:text-ink">
            <X className="size-5" />
          </button>
        )}
      </div>

      {!collapsed && <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">Menu</div>}

      <nav className="flex flex-col gap-1">
        {items.map(({ to, label, icon: Icon }) => {
          const badge = badges[to]
          const demoOnly = pilot && manage.some((m) => m.to === to)
          return (
          <Fragment key={to}>
          {to === manage[0].to && (collapsed ? <span className="mx-auto my-2 h-px w-8 bg-line" /> : <div className="px-3 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{pilot ? 'Full product · sample data' : 'Manage'}</div>)}
          <NavLink
            to={to}
            end={to === '/' || to === '/pilot'}
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              cx(
                'group relative flex h-12 items-center gap-3 rounded-full text-[15px] font-medium transition-colors',
                collapsed ? 'justify-center' : 'px-4',
                isActive ? 'swas-gloss bg-brand text-white' : 'text-ink-2 hover:bg-sunken hover:text-ink',
              )
            }
          >
            <Icon className="size-5 shrink-0" strokeWidth={1.75} />
            {!collapsed && <span className="flex-1">{label}</span>}
            {!collapsed && demoOnly && <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[10px] font-bold tracking-[0.04em] text-accent-dark uppercase group-[.active]:bg-white/15 group-[.active]:text-white">Demo</span>}
            {badge !== undefined &&
              (collapsed ? (
                <span className="absolute top-2 right-3 size-2 rounded-full bg-accent ring-2 ring-white" />
              ) : (
                <span className="swas-gloss-accent grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">
                  {badge}
                </span>
              ))}
          </NavLink>
          </Fragment>
          )
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-1 pt-4">
        <NavLink
          to="/settings"
          title={collapsed ? 'Settings' : undefined}
          className={({ isActive }) =>
            cx('flex h-11 items-center gap-3 rounded-full text-[14px] font-medium transition-colors', collapsed ? 'justify-center' : 'px-4', isActive ? 'swas-gloss bg-brand text-white' : 'text-ink-2 hover:bg-sunken hover:text-ink')
          }
        >
          <Settings className="size-[18px]" strokeWidth={1.75} />
          {!collapsed && 'Settings'}
        </NavLink>
        <button
          type="button"
          onClick={() => signOut(true)}
          title={collapsed ? 'Log out' : undefined}
          className={cx('flex h-11 items-center gap-3 rounded-full text-[14px] font-medium text-ink-2 transition-colors hover:bg-sunken hover:text-ink', collapsed ? 'justify-center' : 'px-4')}
        >
          <LogOut className="size-[18px]" strokeWidth={1.75} />
          {!collapsed && 'Log out'}
        </button>
      </div>
    </aside>
  )
}
