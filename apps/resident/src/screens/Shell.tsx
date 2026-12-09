/* The signed-in frame. On a phone: a phone-width column and the menu tabs along the bottom (Units only for a household owner).
   On a computer (1024 px and wider): a side menu on the left and a wider content area. */
import type { ReactNode } from 'react'
import { Home, LayoutGrid, ListChecks, LogOut, MessageSquareWarning, Plus } from 'lucide-react'
import { signOut, useNoHome, useSession } from '../api'
import { go, menuFor, navFor, type Route } from '../route'
import { Face, PictureActions } from '../MyPicture'
import { Button, ErrorNote, Logo, cx } from '../ui'
import { TrackToast } from './Track'

const ALL_TABS = [
  { page: 'home', label: 'Home', icon: Home },
  { page: 'pickups', label: 'Pickups', icon: ListChecks },
  { page: 'reports', label: 'Reports', icon: MessageSquareWarning },
  { page: 'units', label: 'Units', icon: LayoutGrid },
] as const
/** The menu for this account: Units only for a household owner (hidden until /me says which kind) */
function useTabs() {
  const kind = useSession()?.resident.kind
  const pages = menuFor(kind ?? 'resident')
  return ALL_TABS.filter((t) => (pages as string[]).includes(t.page))
}

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const active = navFor(route)
  const none = useNoHome()
  const TABS = useTabs()
  // An approved account with no household: say so, with no tabs and nothing to report
  if (none)
    return (
      <div className="lg:grid lg:min-h-dvh lg:place-items-center lg:overflow-x-clip lg:px-6 lg:py-10">
      <div className="swas-screen mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))] min-[360px]:px-5 lg:min-h-0 lg:max-w-[480px] lg:rounded-[var(--radius-card)] lg:bg-surface lg:p-10">
        <div className="flex flex-1 flex-col items-center justify-center text-center lg:pb-8">
          <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.03em]">Your home isn’t set up yet</h1>
          <p className="mt-3 max-w-[320px] text-[15px] leading-relaxed text-ink-2">Please contact the office.</p>
        </div>
        <Button variant="ghost" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
      </div>
    )
  return (
    <>
      <SideMenu active={active} />
      <TrackToast />
      {/* Clipped sideways: the screen slides in from 14 px to the right, which must not make the page scroll sideways */}
      <div className="lg:overflow-x-clip lg:pl-[248px]">
        <div className="swas-screen mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(92px+env(safe-area-inset-bottom))] min-[360px]:px-5 lg:max-w-[1200px] lg:px-10 lg:pt-10 lg:pb-12">{children}</div>
      </div>
      {route.page !== 'new-report' && route.page !== 'track' && (
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="mx-auto flex h-[72px] max-w-[440px]">
          {TABS.map(({ page, label, icon: Icon }) => (
            <button key={page} type="button" onClick={() => go({ page })} aria-current={active === page ? 'page' : undefined} className={cx('flex flex-1 flex-col items-center justify-center gap-1 text-[12px] font-semibold', active === page ? 'text-brand' : 'text-ink-2')}>
              <Icon className="size-6" strokeWidth={active === page ? 2.4 : 1.8} />
              {label}
            </button>
          ))}
        </div>
      </nav>
      )}
    </>
  )
}

/** The computer's side menu: the logo, the menu pages, a way to report a problem, and who is signed in */
function SideMenu({ active }: { active: ReturnType<typeof navFor> }) {
  const s = useSession()
  const TABS = useTabs()
  const first = s?.resident.name.trim().split(/\s+/)[0] ?? ''
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col overflow-y-auto bg-surface px-4 py-6 lg:flex">
      <div className="flex items-center gap-2.5 px-3">
        <Logo size={34} />
        <span className="text-[17px] font-semibold tracking-[-0.02em]">SWAS</span>
      </div>
      <nav aria-label="Main" className="mt-8 flex flex-col gap-1">
        {TABS.map(({ page, label, icon: Icon }) => (
          <button key={page} type="button" onClick={() => go({ page })} aria-current={active === page ? 'page' : undefined} className={cx('flex h-11 items-center gap-3 rounded-full px-3 text-left text-[15px] font-semibold transition-colors', active === page ? 'bg-brand-50 text-brand' : 'text-ink-2 hover:bg-sunken hover:text-ink')}>
            <Icon className="size-5" strokeWidth={active === page ? 2.4 : 1.8} />
            {label}
          </button>
        ))}
      </nav>
      <Button className="mt-6 h-12 text-[15px]" onClick={() => go({ page: 'new-report' })}>
        <Plus className="size-5" /> Report a problem
      </Button>
      <div className="mt-auto border-t border-line px-3 pt-4">
        <div className="flex items-center gap-3">
          <Face name={s?.resident.name ?? ''} size={44} />
          {first && <p className="min-w-0 truncate text-[15px] font-semibold">{first}</p>}
        </div>
        <PictureActions className="-ml-3 mt-1" />
        <button type="button" onClick={() => void signOut()} className="-ml-2 mt-1 flex h-10 items-center gap-2 rounded-full px-2 text-[14px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
          <LogOut className="size-4" /> Sign out
        </button>
        {/* Back to the public website (same address, outside this app) */}
        <a href="/" className="-ml-2 mt-1 flex h-10 items-center gap-2 rounded-full px-2 text-[14px] font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
          ← swaswaste.com
        </a>
      </div>
    </aside>
  )
}

/** A failed load: what went wrong and a way to try again */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mt-6">
      <ErrorNote>{message}</ErrorNote>
      <Button variant="ghost" className="mt-3" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

export function Loading() {
  return <p className="mt-10 text-center text-[15px] text-ink-2">Loading…</p>
}
