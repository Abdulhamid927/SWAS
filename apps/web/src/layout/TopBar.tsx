import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Bell, ChevronDown, Menu, LifeBuoy, LogOut, KeyRound, Search } from 'lucide-react'
import { Avatar, cx } from '../components/ui'
import { Dropdown } from '../components/Dropdown'
import { signOut, useSession, roleLabel } from '../auth/auth'
import { api, useApi, type EventRow } from '../pilot/api'
import { EventIcon } from '../pilot/events'
import { ago, DatasetChip } from '../pilot/ui'

/* Notifications from the SWAS server: sign-ups waiting, registrations, syncs, reports, duplicates */
function Notifications() {
  const navigate = useNavigate()
  const signedIn = useSession()?.source === 'api'
  const { data, reload } = useApi<{ events: EventRow[]; unread: number }>(signedIn ? '/events?limit=30' : null, { pollMs: 30_000 })
  const count = data?.unread ?? 0
  const markAll = async () => {
    await api('/events/read-all', { body: {} }).catch(() => {})
    void reload()
  }
  return (
    <Dropdown
      label={count ? `Notifications, ${count} unread` : 'Notifications'}
      align="right"
      width={360}
      trigger={(open) => (
        <span className={cx('relative grid size-11 place-items-center rounded-full text-ink shadow-card transition-colors sm:size-12', open ? 'bg-sunken' : 'bg-surface hover:bg-sunken')}>
          <Bell className="size-[19px]" strokeWidth={1.75} />
          {count > 0 && (
            <span className="absolute top-1.5 right-1.5 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] leading-[18px] font-bold text-white ring-2 ring-white">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </span>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-3 pt-2 pb-2.5">
            <p className="text-[15px] font-semibold">Notifications</p>
            <button type="button" disabled={!count} onClick={markAll} className="text-[12px] font-semibold text-brand hover:underline disabled:text-ink-3 disabled:no-underline">
              Mark all as read
            </button>
          </div>
          <ul className="max-h-[min(380px,calc(100dvh-140px))] overflow-y-auto">
            {(data?.events ?? []).map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (!n.read_at) void api(`/events/${n.id}/read`, { body: {} }).then(reload, () => {})
                    close()
                    if (n.link) navigate(n.link)
                  }}
                  className="flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-sunken"
                >
                  <EventIcon kind={n.kind} />
                  <span className="min-w-0 flex-1">
                    <span className={cx('line-clamp-2 block text-[14px] leading-snug', n.read_at ? 'font-medium text-ink-2' : 'font-semibold')}>{n.title}</span>
                    {n.detail && <span className="block truncate text-[12px] text-ink-2">{n.detail}</span>}
                    <span className="mt-0.5 block text-[11px] text-ink-3">{ago(n.at)}</span>
                  </span>
                  {!n.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                </button>
              </li>
            ))}
            {data && !data.events.length && <li className="px-3 py-8 text-center text-[13px] text-ink-2">No notifications yet.</li>}
          </ul>
        </div>
      )}
    </Dropdown>
  )
}

/* Search: opens Households & bins filtered by the words typed */
function Search_() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    navigate(`/households${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
  }
  return (
    <form onSubmit={submit} role="search" className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface px-4 shadow-card sm:h-12 md:max-w-[420px]">
      <Search className="size-[18px] shrink-0 text-ink-2" />
      <label htmlFor="top-search" className="sr-only">
        Search households
      </label>
      <input id="top-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search address, resident or phone" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
    </form>
  )
}

function ProfileMenu() {
  const navigate = useNavigate()
  const session = useSession()
  const name = session?.name ?? 'Admin'
  const initials = name.replace(/^(Mr|Mrs|Ms|Dr)\.? /, '').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const item = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink transition-colors hover:bg-sunken'
  return (
    <Dropdown
      label="Account menu"
      align="right"
      width={264}
      trigger={(open) => (
        <span className={cx('flex h-11 items-center gap-2.5 rounded-full py-1.5 pr-1.5 pl-1.5 shadow-card transition-colors sm:h-12 sm:pr-4', open ? 'bg-sunken' : 'bg-surface hover:bg-sunken')}>
          <Avatar initials={initials} size={36} />
          <span className="hidden text-left leading-tight sm:block">
            <span className="block text-[13px] font-semibold">{name}</span>
            <span className="block text-[11px] text-ink-2">{roleLabel(session?.role)}</span>
          </span>
          <ChevronDown className={cx('hidden size-4 text-ink-2 transition-transform sm:block', open && 'rotate-180')} />
        </span>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center gap-3 px-3 pt-2 pb-3">
            <Avatar initials={initials} size={42} />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold">{name}</p>
              <p className="truncate text-[12px] text-ink-2">{roleLabel(session?.role)} · {session?.username}</p>
            </div>
          </div>
          <div className="my-1 h-px bg-line" />
          <button type="button" role="menuitem" onClick={() => (close(), navigate('/account'))} className={item}>
            <KeyRound className="size-[17px]" strokeWidth={1.75} />
            My account & password
          </button>
          <button type="button" role="menuitem" onClick={() => (close(), navigate('/help'))} className={item}>
            <LifeBuoy className="size-[17px]" strokeWidth={1.75} />
            Help & support
          </button>
          <div className="my-1 h-px bg-line" />
          <button type="button" role="menuitem" onClick={() => (close(), signOut(true))} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-bad transition-colors hover:bg-bad-50">
            <LogOut className="size-[17px]" strokeWidth={1.75} />
            Log out
          </button>
        </div>
      )}
    </Dropdown>
  )
}

export function TopBar({ onMenu }: { onMenu?: () => void }) {
  return (
    <header className="flex items-center gap-2 sm:gap-3">
      {/* Phones: open the menu drawer */}
      {onMenu && (
        <button type="button" onClick={onMenu} aria-label="Open menu" className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-card hover:bg-sunken">
          <Menu className="size-5" strokeWidth={1.9} />
        </button>
      )}
      <Search_ />
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {/* On a PC running the demo database this says so, so test data is never mistaken for pilot results */}
        <span className="hidden lg:block">
          <DatasetChip />
        </span>
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  )
}
