import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Bell, ChevronDown, Menu, TriangleAlert, MapPinOff, CircleX, CloudUpload, UserPlus, Settings, LifeBuoy, LogOut, KeyRound, Search, type LucideIcon } from 'lucide-react'
import { Avatar, PillToggle, cx } from '../components/ui'
import { Dropdown } from '../components/Dropdown'
import { GlobalSearch } from '../components/GlobalSearch'
import { signOut, useSession } from '../auth/auth'
import { setMode, useMode, type Mode } from '../pilot/mode'
import { api, useApi, type EventRow } from '../pilot/api'
import { EventIcon } from '../pilot/events'
import { ago } from '../pilot/ui'

/* Real notifications from the SWAS server (registrations, syncs, reports, duplicates) */
function ServerNotifications() {
  const navigate = useNavigate()
  const { data, reload } = useApi<{ events: EventRow[]; unread: number }>('/events?limit=30', { pollMs: 30_000 })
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
          <ul className="max-h-[380px] overflow-y-auto">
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
                    <span className={cx('block truncate text-[14px]', n.read_at ? 'font-medium text-ink-2' : 'font-semibold')}>{n.title}</span>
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

/* Signed in on the server: real events. Offline sign-in (Full demo): the sample list below. */
function Notifications() {
  const session = useSession()
  return session?.source === 'api' ? <ServerNotifications /> : <SampleNotifications />
}

/* Pilot = real field data; Full demo = the sample city */
function ModeSwitch({ mode }: { mode: Mode }) {
  const navigate = useNavigate()
  return (
    <div className="hidden rounded-full bg-surface p-1 shadow-card md:block" title="Pilot shows real field data. Full demo shows the sample city.">
      <PillToggle
        options={[
          { value: 'pilot', label: 'Pilot' },
          { value: 'demo', label: 'Full demo' },
        ]}
        value={mode}
        onChange={(m) => {
          setMode(m)
          navigate('/')
        }}
      />
    </div>
  )
}

/* Pilot search: goes to Households filtered by the words typed */
function PilotSearch() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    navigate(`/pilot/households${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
  }
  return (
    <form onSubmit={submit} role="search" className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface px-4 shadow-card sm:h-12 md:max-w-[420px]">
      <Search className="size-[18px] shrink-0 text-ink-2" />
      <label htmlFor="pilot-search" className="sr-only">
        Search households
      </label>
      <input id="pilot-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search address, resident or phone" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
    </form>
  )
}

/* Sample notifications for the Full demo */
interface Note {
  id: string
  icon: LucideIcon
  tint: string
  title: string
  detail: string
  time: string
  to: string
}
const seedNotes: Note[] = [
  { id: 'n1', icon: TriangleAlert, tint: 'bg-bad-50 text-bad', title: 'Area 7 below target', detail: 'Completion is under 85% today', time: '12 min ago', to: '/collectors?zone=a7' },
  { id: 'n2', icon: CircleX, tint: 'bg-bad-50 text-bad', title: '16 missed pickups flagged', detail: 'Auto-flagged against today’s schedules', time: '25 min ago', to: '/bins?status=missed' },
  { id: 'n3', icon: MapPinOff, tint: 'bg-warn-50 text-warn', title: '6 bins outside any route', detail: 'No collector’s area covers them', time: '1 h ago', to: '/bins?quick=outside' },
  { id: 'n4', icon: CloudUpload, tint: 'bg-brand-50 text-brand', title: 'Offline records synced', detail: 'Emeka Nwosu · 14 records', time: '2 h ago', to: '/collectors/col-4' },
  { id: 'n5', icon: UserPlus, tint: 'bg-info-50 text-info', title: 'Collector added', detail: 'Blessing Okon joined Zenith Environmental', time: 'Yesterday', to: '/collectors/col-16' },
]

function SampleNotifications() {
  const navigate = useNavigate()
  const [unread, setUnread] = useState<Set<string>>(() => new Set(['n1', 'n2', 'n3']))
  const count = unread.size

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
              {count}
            </span>
          )}
        </span>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-3 pt-2 pb-2.5">
            <p className="text-[15px] font-semibold">Notifications</p>
            <button
              type="button"
              disabled={!count}
              onClick={() => setUnread(new Set())}
              className="text-[12px] font-semibold text-brand hover:underline disabled:text-ink-3 disabled:no-underline"
            >
              Mark all as read
            </button>
          </div>
          <ul className="max-h-[380px] overflow-y-auto">
            {seedNotes.map((n) => {
              const isUnread = unread.has(n.id)
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUnread((s) => {
                        const next = new Set(s)
                        next.delete(n.id)
                        return next
                      })
                      close()
                      navigate(n.to)
                    }}
                    className="flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-sunken"
                  >
                    <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', n.tint)}>
                      <n.icon className="size-[17px]" strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block truncate text-[14px]', isUnread ? 'font-semibold' : 'font-medium text-ink-2')}>{n.title}</span>
                      <span className="block truncate text-[12px] text-ink-2">{n.detail}</span>
                      <span className="mt-0.5 block text-[11px] text-ink-3">{n.time}</span>
                    </span>
                    {isUnread && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Dropdown>
  )
}


function ProfileMenu() {
  const navigate = useNavigate()
  const session = useSession()
  const name = session?.name ?? 'Mr Abdulhamid'
  const initials = name.replace(/^(Mr|Mrs|Ms|Dr)\.? /, '').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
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
            <span className="block text-[11px] text-ink-2">AEPB Admin</span>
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
              <p className="truncate text-[12px] text-ink-2">Admin · AEPB pilot</p>
            </div>
          </div>
          {session?.source === 'api' ? (
            <div className="mx-1 mb-1 rounded-xl bg-brand-50 px-3 py-2 text-[12px] text-brand">Signed in on the SWAS server</div>
          ) : (
            <div className="mx-1 mb-1 rounded-xl bg-accent-50 px-3 py-2 text-[12px] text-accent-dark">Offline sign-in · Full demo only</div>
          )}
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              navigate('/account')
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink transition-colors hover:bg-sunken"
          >
            <KeyRound className="size-[17px]" strokeWidth={1.75} />
            My account & password
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              navigate('/settings')
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink transition-colors hover:bg-sunken"
          >
            <Settings className="size-[17px]" strokeWidth={1.75} />
            Admin team & roles
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              navigate('/help')
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink transition-colors hover:bg-sunken"
          >
            <LifeBuoy className="size-[17px]" strokeWidth={1.75} />
            Help & support
          </button>
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              signOut(true)
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-bad transition-colors hover:bg-bad-50"
          >
            <LogOut className="size-[17px]" strokeWidth={1.75} />
            Log out
          </button>
        </div>
      )}
    </Dropdown>
  )
}

export function TopBar({ onMenu }: { onMenu?: () => void }) {
  const mode = useMode()
  return (
    <header className="flex items-center gap-2 sm:gap-3">
      {/* Phones: open the menu drawer */}
      {onMenu && (
        <button type="button" onClick={onMenu} aria-label="Open menu" className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-card hover:bg-sunken">
          <Menu className="size-5" strokeWidth={1.9} />
        </button>
      )}
      {/* Pilot: search the real households. Full demo: search the sample city (Ctrl K). */}
      {mode === 'pilot' ? <PilotSearch /> : <GlobalSearch />}

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <ModeSwitch mode={mode} />
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  )
}
