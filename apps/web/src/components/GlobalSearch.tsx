import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import {
  Search, Trash2, Users, CircleUserRound, Megaphone, QrCode, Building2, LayoutGrid, Map as MapIcon, ClipboardCheck, CalendarDays, ScrollText, Settings, LifeBuoy, CornerDownLeft, X, type LucideIcon,
} from 'lucide-react'
import { cx } from './ui'
import { useAllBins, useQrCodes, zoneName } from '../data/binStore'
import { useAllCollectors } from '../data/collectorStore'
import { useAllUsers } from '../data/userStore'
import { useReports } from '../data/reportStore'
import { useContractors } from '../data/contractorStore'

/* ------------------------------------------------------------------
   Global search in the top bar. Finds bins (ID, property, QR code),
   collectors (name, staff ID, phone), residents (name, property, phone,
   email), reports, QR codes, contractors and pages.
   Ctrl K (⌘K on Mac) or "/" jumps to it; arrows + Enter open a result.
------------------------------------------------------------------- */

interface Hit {
  key: string
  group: string
  icon: LucideIcon
  title: string
  sub: string
  to: string
  score: number
  muted?: boolean
}

const pages: { title: string; to: string; icon: LucideIcon; words: string }[] = [
  { title: 'Overview', to: '/', icon: LayoutGrid, words: 'home dashboard kpi' },
  { title: 'Map view', to: '/live-map', icon: MapIcon, words: 'live map full screen' },
  { title: 'Bins', to: '/bins', icon: Trash2, words: 'bin registry create' },
  { title: 'QR codes', to: '/qr-codes', icon: QrCode, words: 'labels print generate' },
  { title: 'Collectors', to: '/collectors', icon: Users, words: 'field team routes' },
  { title: 'Users', to: '/users', icon: CircleUserRound, words: 'residents people' },
  { title: 'Reports', to: '/reports', icon: Megaphone, words: 'complaints full bin missed dumping' },
  { title: 'Review', to: '/review', icon: ClipboardCheck, words: 'corrections merges duplicates' },
  { title: 'Schedules', to: '/schedules', icon: CalendarDays, words: 'pickup days calendar' },
  { title: 'Contractors', to: '/contractors', icon: Building2, words: 'companies scorecards' },
  { title: 'Audit log', to: '/audit', icon: ScrollText, words: 'history changes activity' },
  { title: 'Admin team & roles', to: '/settings', icon: Settings, words: 'settings staff permissions invite' },
  { title: 'Help & support', to: '/help', icon: LifeBuoy, words: 'how to guide faq contact' },
]

const digits = (s: string) => s.replace(/\D/g, '')
/* 3 = starts with the query, 2 = a word starts with it, 1 = contains it, 0 = no match */
function score(q: string, ...fields: (string | null | undefined)[]) {
  let best = 0
  const qd = digits(q)
  for (const f of fields) {
    if (!f) continue
    const v = f.toLowerCase()
    if (v.startsWith(q)) return 3
    if (v.split(/[\s,·-]+/).some((w) => w.startsWith(q))) best = Math.max(best, 2)
    else if (v.includes(q)) best = Math.max(best, 1)
    // Phone numbers match with or without spaces
    if (qd.length >= 4 && digits(f).includes(qd)) best = Math.max(best, 2)
  }
  return best
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const PER_GROUP = 4

export function GlobalSearch() {
  const navigate = useNavigate()
  const bins = useAllBins()
  const collectors = useAllCollectors()
  const users = useAllUsers()
  const reports = useReports()
  const qrs = useQrCodes()
  const contractors = useContractors()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)

  // Ctrl K / ⌘K or "/" (when not typing elsewhere) jumps to search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
        setOpen(true)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // Click outside closes the results
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const q = query.trim().toLowerCase()
  const hits = useMemo(() => {
    if (!q) return pages.slice(0, 8).map((p): Hit => ({ key: p.to, group: 'Jump to', icon: p.icon, title: p.title, sub: '', to: p.to, score: 0 }))
    const groups: Hit[][] = [
      pages.map((p) => ({ key: p.to, group: 'Pages', icon: p.icon, title: p.title, sub: '', to: p.to, score: score(q, p.title, p.words) })),
      bins.map((b) => ({
        key: b.id, group: 'Bins', icon: Trash2, title: `${b.id} · ${b.property}`, sub: [zoneName(b.zoneId), `${b.wasteType} ${b.size}`, b.qrCode, b.retired && 'Retired'].filter(Boolean).join(' · '),
        to: `/bins/${b.id}`, score: score(q, b.id, b.property, b.qrCode, b.retired?.qrCode), muted: !!b.retired,
      })),
      collectors.map((c) => ({
        key: c.id, group: 'Collectors', icon: Users, title: c.name, sub: [c.staffId, zoneName(c.zoneId), c.phone, c.inactive && 'Deactivated'].filter(Boolean).join(' · '),
        to: `/collectors/${c.id}`, score: score(q, c.name, c.staffId, c.phone), muted: !!c.inactive,
      })),
      users.map((u) => ({
        key: u.id, group: 'Residents', icon: CircleUserRound, title: u.name, sub: [u.property, u.phone, u.removed && 'Removed'].filter(Boolean).join(' · '),
        to: `/users/${u.id}`, score: score(q, u.name, u.property, u.phone, u.email), muted: !!u.removed,
      })),
      reports.map((r) => ({
        key: r.id, group: 'Reports', icon: Megaphone, title: `${r.kind} · ${r.property}`, sub: `${r.id} · ${zoneName(r.zoneId)} · ${r.status}`,
        to: `/reports/${r.id}`, score: score(q, r.id, r.property, r.kind, r.reporter),
      })),
      qrs.map((x) => ({ key: x.code, group: 'QR codes', icon: QrCode, title: x.code, sub: [x.batch, x.retired && 'Retired'].filter(Boolean).join(' · '), to: `/qr-codes/${x.code}`, score: score(q, x.code), muted: !!x.retired })),
      contractors.map((c) => ({ key: c.id, group: 'Contractors', icon: Building2, title: c.name, sub: `${c.contact} · ${c.phone}`, to: `/contractors/${c.id}`, score: score(q, c.name, c.contact, c.phone, c.rc) })),
    ]
    return groups.flatMap((g) =>
      g
        .filter((h) => h.score > 0)
        // Best matches first; things out of service go last
        .sort((a, b) => b.score - a.score || Number(a.muted ?? 0) - Number(b.muted ?? 0) || a.title.localeCompare(b.title, 'en', { numeric: true }))
        .slice(0, PER_GROUP),
    )
  }, [q, bins, collectors, users, reports, qrs, contractors])

  const go = (h: Hit | undefined) => {
    if (!h) return
    navigate(h.to)
    setOpen(false)
    setQuery('')
    input.current?.blur()
  }

  // Group headers between runs of the same group
  const rows: ReactNode[] = []
  hits.forEach((h, i) => {
    if (i === 0 || hits[i - 1].group !== h.group)
      rows.push(
        <li key={`g-${h.group}`} role="presentation" className="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-[0.06em] text-ink-3 uppercase">
          {h.group}
        </li>,
      )
    rows.push(
      <li
        key={`${h.group}-${h.key}`}
        id={`search-opt-${i}`}
        role="option"
        aria-selected={i === active}
        onMouseEnter={() => setActive(i)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => go(h)}
        className={cx('flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2', i === active ? 'bg-brand-50' : 'hover:bg-sunken', h.muted && 'opacity-60')}
      >
        <span className={cx('grid size-8 shrink-0 place-items-center rounded-xl', i === active ? 'bg-brand text-white' : 'bg-sunken text-ink-2')}>
          <h.icon className="size-4" strokeWidth={1.9} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium">{h.title}</span>
          {h.sub && <span className="block truncate text-[12px] text-ink-2">{h.sub}</span>}
        </span>
        {i === active && <CornerDownLeft className="size-4 shrink-0 text-ink-3 max-sm:hidden" />}
      </li>,
    )
  })

  return (
    <div ref={box} className="relative min-w-0 flex-1 md:max-w-[460px]">
      <label className="flex h-11 min-w-0 items-center gap-2.5 rounded-full bg-surface px-4 shadow-card transition-shadow focus-within:shadow-pop focus-within:ring-2 focus-within:ring-brand/25 sm:h-12 sm:gap-3 sm:px-5">
        <Search className="size-[18px] shrink-0 text-ink-2" strokeWidth={1.75} />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Search everything"
          aria-expanded={open}
          aria-controls="global-search-results"
          aria-activedescendant={open && hits[active] ? `search-opt-${active}` : undefined}
          autoComplete="off"
          placeholder="Search bins, properties, collectors…"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => (setQuery(e.target.value), setActive(0), setOpen(true))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, hits.length - 1)))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)))
            else if (e.key === 'Enter') (e.preventDefault(), go(hits[active]))
            else if (e.key === 'Escape') query ? setQuery('') : (setOpen(false), input.current?.blur())
          }}
          className="w-full min-w-0 bg-transparent text-[14px] outline-none placeholder:text-ink-3"
        />
        {query ? (
          <button type="button" aria-label="Clear search" onClick={() => (setQuery(''), input.current?.focus())} className="grid size-6 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken">
            <X className="size-4" />
          </button>
        ) : (
          <kbd className="hidden shrink-0 rounded-md bg-sunken px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-ink-2 sm:block">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        )}
      </label>

      {open && (
        <div className="fixed inset-x-3 top-[64px] z-[1700] overflow-hidden rounded-card bg-surface shadow-pop ring-1 ring-line sm:absolute sm:inset-x-0 sm:top-[calc(100%+8px)] md:min-w-[460px]">
          <ul id="global-search-results" role="listbox" aria-label="Search results" className="max-h-[min(70vh,520px)] overflow-y-auto p-2">
            {rows}
            {q && hits.length === 0 && (
              <li className="px-3 py-6 text-center text-[13px] text-ink-2">
                Nothing matches “{query.trim()}”. Try a bin ID (BN-00150), a street, a name or a phone number.
              </li>
            )}
          </ul>
          <div className="flex items-center gap-3 border-t border-line bg-sunken/60 px-4 py-2 text-[11px] text-ink-3 max-sm:hidden">
            <span>↑↓ to move</span>
            <span>Enter to open</span>
            <span>Esc to close</span>
          </div>
        </div>
      )}
    </div>
  )
}
