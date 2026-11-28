import { Fragment } from 'react'
import { NavLink } from 'react-router'
import { signOut, useSession } from '../auth/auth'
import { LayoutGrid, Users, CircleUserRound, QrCode, Megaphone, Map as MapIcon, CalendarDays, PanelLeftClose, PanelLeftOpen, X, KeyRound, LogOut, Home, ListChecks, FileBarChart, Hexagon, LifeBuoy, ShieldCheck, ScrollText, ClipboardCheck, Building2, type LucideIcon } from 'lucide-react'
import { cx } from '../components/ui'
import { useApi, type Collector, type Report, type ReviewCounts } from '../pilot/api'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

/* Day-to-day work. Every page reads the real data on the SWAS server. */
const nav: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutGrid },
  { to: '/live-map', label: 'Map view', icon: MapIcon },
  { to: '/households', label: 'Households & bins', icon: Home },
  { to: '/collections', label: 'Collections', icon: ListChecks },
  { to: '/collectors', label: 'Collectors', icon: Users },
  { to: '/contractors', label: 'Contractors', icon: Building2 },
  { to: '/users', label: 'Residents', icon: CircleUserRound },
  { to: '/reports', label: 'Reports', icon: Megaphone },
  { to: '/review', label: 'Review', icon: ClipboardCheck },
  { to: '/qr-codes', label: 'QR codes', icon: QrCode },
]
/* Set-up and oversight */
const manage: NavItem[] = [
  { to: '/schedules', label: 'Schedules', icon: CalendarDays },
  { to: '/areas', label: 'Areas', icon: Hexagon },
  { to: '/pilot-report', label: 'Pilot report', icon: FileBarChart },
  { to: '/team', label: 'Admin team', icon: ShieldCheck },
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

/* Badges: real counts from the server, refreshed in the background */
function useBadges(): Record<string, number | undefined> {
  const signedIn = useSession()?.source === 'api'
  const cols = useApi<{ collectors: Collector[] }>(signedIn ? '/collectors' : null, { pollMs: 60_000 })
  const reps = useApi<{ reports: Report[] }>(signedIn ? '/reports' : null, { pollMs: 60_000 })
  const rev = useApi<ReviewCounts>(signedIn ? '/review/counts' : null, { pollMs: 60_000 })
  const waiting = (cols.data?.collectors ?? []).filter((c) => c.status === 'pending').length
  const open = (reps.data?.reports ?? []).filter((r) => r.status === 'open').length
  const toReview = (rev.data?.duplicates ?? 0) + (rev.data?.corrections ?? 0) + (rev.data?.signups ?? 0)
  return { '/collectors': waiting || undefined, '/reports': open || undefined, '/review': toReview || undefined }
}

const bottomLink = (isActive: boolean, collapsed: boolean) =>
  cx('flex h-11 items-center gap-3 rounded-full text-[14px] font-medium transition-colors', collapsed ? 'justify-center' : 'px-4', isActive ? 'swas-gloss bg-brand text-white' : 'text-ink-2 hover:bg-sunken hover:text-ink')

export function Sidebar({ collapsed, canToggle, onToggle, drawer, onClose }: { collapsed: boolean; canToggle: boolean; onToggle: () => void; drawer?: boolean; onClose?: () => void }) {
  const badges = useBadges()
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
        {canToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="grid size-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          </button>
        )}
        {drawer && (
          <button type="button" onClick={onClose} aria-label="Close menu" className="grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-sunken hover:text-ink">
            <X className="size-5" />
          </button>
        )}
      </div>

      {!collapsed && <div className="px-3 pb-2 text-[11px] font-semibold tracking-[0.08em] text-ink-3 uppercase">Menu</div>}

      <nav className="flex flex-col gap-1">
        {[...nav, ...manage].map(({ to, label, icon: Icon }) => {
          const badge = badges[to]
          return (
            <Fragment key={to}>
              {to === manage[0].to && (collapsed ? <span className="mx-auto my-2 h-px w-8 bg-line" /> : <div className="px-3 pt-4 pb-2 text-[11px] font-semibold tracking-[0.08em] text-ink-3 uppercase">Manage</div>)}
              <NavLink
                to={to}
                end={to === '/'}
                title={collapsed ? label : undefined}
                className={({ isActive }) =>
                  cx('group relative flex h-12 items-center gap-3 rounded-full text-[15px] font-medium transition-colors', collapsed ? 'justify-center' : 'px-4', isActive ? 'swas-gloss bg-brand text-white' : 'text-ink-2 hover:bg-sunken hover:text-ink')
                }
              >
                <Icon className="size-5 shrink-0" strokeWidth={1.75} />
                {!collapsed && <span className="flex-1">{label}</span>}
                {badge !== undefined &&
                  (collapsed ? (
                    <span className="absolute top-2 right-3 size-2 rounded-full bg-accent ring-2 ring-white" />
                  ) : (
                    <span className="swas-gloss-accent grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">{badge}</span>
                  ))}
              </NavLink>
            </Fragment>
          )
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-1 pt-4">
        <NavLink to="/help" title={collapsed ? 'Help' : undefined} className={({ isActive }) => bottomLink(isActive, collapsed)}>
          <LifeBuoy className="size-[18px]" strokeWidth={1.75} />
          {!collapsed && 'Help'}
        </NavLink>
        <NavLink to="/account" title={collapsed ? 'My account' : undefined} className={({ isActive }) => bottomLink(isActive, collapsed)}>
          <KeyRound className="size-[18px]" strokeWidth={1.75} />
          {!collapsed && 'My account'}
        </NavLink>
        <button type="button" onClick={() => signOut(true)} title={collapsed ? 'Log out' : undefined} className={bottomLink(false, collapsed)}>
          <LogOut className="size-[18px]" strokeWidth={1.75} />
          {!collapsed && 'Log out'}
        </button>
      </div>
    </aside>
  )
}
