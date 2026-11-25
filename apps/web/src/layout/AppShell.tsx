import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { FlaskConical } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { verifySession } from '../auth/auth'
import { isPilotPath, setMode, useMode } from '../pilot/mode'

const KEY = 'swas.sidebarCollapsed'
const NARROW = '(max-width: 1023px)'
const PHONE = '(max-width: 767px)'

/* Remember the sidebar state per viewer; works fine if storage is blocked */
function readCollapsed() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/* Track a media query (tablet: icon rail; phone: menu drawer) */
function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const narrow = useMedia(NARROW)
  const phone = useMedia(PHONE)
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()
  // A saved server sign-in may have expired: check once on load
  useEffect(() => {
    void verifySession()
  }, [])
  // Close the phone menu after navigating, and whenever the screen grows past phone size
  useEffect(() => setMenuOpen(false), [pathname, phone])
  // Esc closes it; the page behind doesn't scroll while it's open
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [menuOpen])

  useEffect(() => {
    try {
      localStorage.setItem(KEY, collapsed ? '1' : '0')
    } catch {
      /* storage unavailable - ignore */
    }
  }, [collapsed])

  return (
    <div className="flex min-h-full gap-3 p-3 sm:gap-4 sm:p-4">
      {/* Desktop: full sidebar (collapsible). Tablet: icon rail. Phone: hidden, opened from the menu button */}
      {!phone && <Sidebar collapsed={collapsed || narrow} canToggle={!narrow} onToggle={() => setCollapsed((c) => !c)} />}
      {phone && menuOpen && (
        <div className="fixed inset-0 z-[1800] flex" role="dialog" aria-modal="true" aria-label="Menu">
          <Sidebar collapsed={false} canToggle={false} onToggle={() => {}} drawer onClose={() => setMenuOpen(false)} />
          <button type="button" aria-label="Close menu" className="flex-1 animate-[swas-fade_.2s_ease-out] bg-ink/35 backdrop-blur-[2px]" onClick={() => setMenuOpen(false)} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-5 sm:gap-6">
        <TopBar onMenu={phone ? () => setMenuOpen(true) : undefined} />
        <main className="min-w-0 flex-1">
          <ScrollToTop />
          {!isPilotPath(pathname) && <DemoBanner />}
          <Outlet />
        </main>
      </div>
    </div>
  )
}

/* Start each page at the top (the browser otherwise keeps the old scroll position) */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

/* Every page that shows sample data says so, so nobody mistakes it for pilot results */
function DemoBanner() {
  const mode = useMode()
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-accent-50 px-4 py-2.5 text-[13px] text-accent-dark">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold tracking-[0.04em] text-white uppercase">
        <FlaskConical className="size-3" /> Demo
      </span>
      <span className="flex-1 font-medium">Sample city data showing the full product. These are not pilot results.</span>
      <Link to="/pilot" onClick={() => setMode('pilot')} className="font-semibold underline">
        {mode === 'pilot' ? 'Back to the pilot' : 'Switch to pilot data'}
      </Link>
    </div>
  )
}
