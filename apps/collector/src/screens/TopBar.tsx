/* The top bar on every tab (Option A, with option C's top navigation): the SWAS mark, then either the
   Route / Map / Stops switch (Home and Map) or the tab's name, and a small round picture that opens Profile.
   The dot on the picture says whether everything is sent (green), something is waiting (orange) or the phone is offline (yellow). */
import { useEffect, useState } from 'react'
import { fetchMyPicture } from '../api'
import { useStore, waitingCount } from '../store'
import { useOnline } from '../online'
import { Logo, cx } from '../ui'

export type View = 'route' | 'map' | 'stops'

// One picture per app session, shared by every tab (Profile refreshes it after a change)
let cached: Promise<string | null> | null = null
export function myPictureUrl(refresh = false) {
  if (!cached || refresh) cached = fetchMyPicture().then((b) => (b ? URL.createObjectURL(b) : null))
  return cached
}

export function TopBar({ view, onView, title, name, onProfile }: { view?: View; onView?: (v: View) => void; title?: string; name: string; onProfile: () => void }) {
  const st = useStore()
  const online = useOnline()
  const waiting = waitingCount(st)
  const [pic, setPic] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void myPictureUrl().then((u) => live && setPic(u))
    return () => {
      live = false
    }
  }, [])
  const initials = name
    .split(/\s+/)
    .filter((w) => w && !/^(demo|collector|mr|mrs|ms|dr)\.?$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
  const tabs: { v: View; label: string }[] = [
    { v: 'route', label: 'Route' },
    { v: 'map', label: 'Map' },
    { v: 'stops', label: 'Stops' },
  ]
  return (
    <header className="flex items-center gap-2">
      <Logo size={36} />
      {view && onView ? (
        <nav aria-label="Show" className="flex rounded-full bg-surface p-[3px] shadow-[0_6px_16px_-12px_rgb(6_59_25/0.5)]">
          {tabs.map((t) => (
            <button key={t.v} type="button" aria-current={view === t.v ? 'page' : undefined} onClick={() => onView(t.v)} className={cx('h-8 rounded-full px-3.5 text-[13px] font-bold transition-colors', view === t.v ? 'bg-brand text-white' : 'text-ink-2 active:bg-sunken')}>
              {t.label}
            </button>
          ))}
        </nav>
      ) : (
        <h1 className="ml-1 text-[17px] font-bold tracking-[-0.01em]">{title}</h1>
      )}
      <button type="button" onClick={onProfile} aria-label="Profile" className="relative ml-auto size-[30px] shrink-0 rounded-full">
        {pic ? <img src={pic} alt="" onError={() => setPic(null)} className="size-full rounded-full object-cover" /> : <span className="grid size-full place-items-center rounded-full bg-brand-100 text-[11px] font-bold text-brand">{initials}</span>}
        <span className={cx('absolute -right-0.5 -bottom-0.5 size-[10px] rounded-full ring-2 ring-canvas', !online ? 'bg-[#e0b040]' : waiting ? 'bg-accent' : 'bg-good')} />
      </button>
    </header>
  )
}
