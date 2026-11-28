/* The signed-in frame: a phone-width column and the three tabs along the bottom. */
import type { ReactNode } from 'react'
import { Home, ListChecks, MessageSquareWarning } from 'lucide-react'
import { signOut, useNoHome } from '../api'
import { go, type Route } from '../route'
import { Button, ErrorNote, cx } from '../ui'

const TABS = [
  { page: 'home', label: 'Home', icon: Home },
  { page: 'pickups', label: 'Pickups', icon: ListChecks },
  { page: 'reports', label: 'Reports', icon: MessageSquareWarning },
] as const

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const active = route.page === 'report' ? 'reports' : route.page
  const none = useNoHome()
  // An approved account with no household: say so, with no tabs and nothing to report
  if (none)
    return (
      <div className="swas-screen mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))] min-[360px]:px-5">
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.03em]">Your home isn’t set up yet</h1>
          <p className="mt-3 max-w-[320px] text-[15px] leading-relaxed text-ink-2">Please contact the office.</p>
        </div>
        <Button variant="ghost" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    )
  return (
    <>
      <div className="swas-screen mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(92px+env(safe-area-inset-bottom))] min-[360px]:px-5">{children}</div>
      {route.page !== 'new-report' && (
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 bg-surface pb-[env(safe-area-inset-bottom)]">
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
