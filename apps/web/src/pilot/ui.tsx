/* Shared bits for the pilot pages: dates, page header, "server not running" state, tables */
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ServerOff, LogIn, Database, FlaskConical, Loader2, CircleAlert } from 'lucide-react'
import { Card, cx } from '../components/ui'
import { useSession, signOut } from '../auth/auth'
import { checkServer, useServer, type ApiError } from './api'

/* ---------------- dates (Abuja time) ---------------- */
const TZ = 'Africa/Lagos'
export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }) : '-')
export const fmtDateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '-')
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
export function ago(iso: string | null | undefined) {
  if (!iso) return 'Never'
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 2 * 86400) return 'Yesterday'
  return `${Math.floor(s / 86400)} days ago`
}
/** Today in Abuja as YYYY-MM-DD */
export const todayLocal = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10)
export const addDays = (date: string, n: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10)

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function daysLabel(days: number[] | null | undefined) {
  if (!days?.length) return 'No days set'
  const d = [...days].sort()
  if (d.length === 7) return 'Daily'
  if (d.join() === '1,2,3,4,5,6') return 'Mon to Sat'
  // Monday first reads more naturally
  return [...d.filter((x) => x !== 0), ...d.filter((x) => x === 0)].map((x) => DAY_SHORT[x]).join(' · ')
}

export const pct = (v: number | null | undefined) => (v == null ? '-' : `${Math.round(v * 100)}%`)

export const RESULT_LABEL = { collected: 'Collected', unverified: 'GPS unverified', not_collected: 'Couldn’t collect' } as const
export const RESULT_TONE = { collected: 'good', unverified: 'warn', not_collected: 'bad' } as const

/* ---------------- page header ---------------- */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">{title}</h1>
          <DatasetChip />
        </div>
        {subtitle && <p className="mt-1 text-[14px] text-ink-2">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

/** Says which data the server holds, so test data is never mistaken for pilot results */
export function DatasetChip() {
  const s = useServer()
  if (s.dataset === 'demo')
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-50 px-2.5 py-1 text-[12px] font-semibold text-accent-dark" title="The server is running on the demo database: fictional households for testing">
        <FlaskConical className="size-3.5" /> Demo database · fictional data
      </span>
    )
  if (s.dataset === 'pilot')
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[12px] font-semibold text-brand" title="Real field data from the pilot">
        <Database className="size-3.5" /> Pilot data
      </span>
    )
  return null
}

/* ---------------- states ---------------- */
/** Pilot pages need a server sign-in. Shows why not, instead of an empty page. */
export function PilotGate({ children }: { children: ReactNode }) {
  const session = useSession()
  const server = useServer()
  const down = server.reachable === false
  // While the server is down, look again every 10 seconds and carry on by itself when it's back
  useEffect(() => {
    if (!down) return
    const t = setInterval(() => void checkServer(), 10_000)
    return () => clearInterval(t)
  }, [down])
  if (session?.source === 'api' && down) {
    return (
      <Notice icon={ServerOff} title="Can’t reach the SWAS server">
        The pilot data lives on the SWAS server, and it isn’t answering. This page comes back by itself when it is. On this PC, start it in the <code className="rounded bg-sunken px-1">swas</code> folder with:
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-sunken px-4 py-3 text-[13px]">pnpm --filter @swas/api start:demo</pre>
        <div className="mt-4">
          <button type="button" onClick={() => void checkServer()} className="h-10 rounded-full bg-brand px-5 text-[13px] font-semibold text-white hover:bg-brand-800">
            Try again now
          </button>
        </div>
      </Notice>
    )
  }
  if (session?.source !== 'api') {
    return (
      <Notice icon={server.reachable ? LogIn : ServerOff} title={server.reachable ? 'Sign in again to see pilot data' : 'The SWAS server isn’t running'}>
        {server.reachable ? (
          <>
            You signed in while the server was off, so only the Full demo is open. Sign in again to load the pilot data.
            <div className="mt-4">
              <button type="button" onClick={() => signOut()} className="h-10 rounded-full bg-brand px-5 text-[13px] font-semibold text-white hover:bg-brand-800">
                Sign in again
              </button>
            </div>
          </>
        ) : (
          <>
            Pilot pages read the field data from the SWAS server. Start it, then sign in again. On this PC, in the <code className="rounded bg-sunken px-1">swas</code> folder:
            <pre className="mt-3 overflow-x-auto rounded-2xl bg-sunken px-4 py-3 text-[13px]">pnpm --filter @swas/api start:demo</pre>
            <p className="mt-3">
              Or switch to <b>Full demo</b> at the top to show the sample city.
            </p>
          </>
        )}
      </Notice>
    )
  }
  return <>{children}</>
}

export function Notice({ icon: Icon, title, children }: { icon: typeof ServerOff; title: string; children: ReactNode }) {
  return (
    <Card className="mx-auto mt-6 max-w-[620px] p-7">
      <span className="grid size-12 place-items-center rounded-full bg-sunken text-ink-2">
        <Icon className="size-6" strokeWidth={1.75} />
      </span>
      <h2 className="mt-4 text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
      <div className="mt-2 text-[14px] leading-relaxed text-ink-2">{children}</div>
    </Card>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-[14px] text-ink-2">
      <Loader2 className="size-4 animate-spin" /> {label}
    </div>
  )
}

export function ErrorLine({ error, onRetry }: { error: ApiError | null; onRetry?: () => void }) {
  if (!error) return null
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-bad-50 px-4 py-3 text-[13px] font-medium text-bad">
      <CircleAlert className="size-4 shrink-0" />
      <span className="flex-1">{error.message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-semibold underline">
          Try again
        </button>
      )}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="text-[15px] font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-[440px] text-[13px] text-ink-2">{children}</p>}
    </div>
  )
}

/* ---------------- tables ---------------- */
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto', className)}>
      <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
        <thead>
          <tr className="border-b border-line text-[12px] font-semibold tracking-[0.02em] text-ink-2">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 font-semibold whitespace-nowrap first:pl-6 last:pr-6">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line/70 [&>tr:last-child]:border-0 [&_td]:px-4 [&_td]:py-3 [&_td:first-child]:pl-6 [&_td:last-child]:pr-6">{children}</tbody>
      </table>
    </div>
  )
}

export function RowLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="font-semibold text-ink hover:text-brand hover:underline">
      {children}
    </Link>
  )
}

/* ---------------- number tile ---------------- */
export function Tile({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'brand' | 'bad' | 'warn' }) {
  return (
    <section className={cx('rounded-card p-5 shadow-card', tone === 'brand' ? 'swas-gloss bg-brand text-white' : 'bg-surface')}>
      <p className={cx('text-[13px] font-medium', tone === 'brand' ? 'text-white/75' : 'text-ink-2')}>{label}</p>
      <p className={cx('mt-2 text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-warn')}>{value}</p>
      {hint && <p className={cx('mt-2 text-[12px]', tone === 'brand' ? 'text-white/70' : 'text-ink-2')}>{hint}</p>}
    </section>
  )
}
