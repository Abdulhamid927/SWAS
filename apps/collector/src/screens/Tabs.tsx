/* The signed-in app: bottom tabs (Home, Activity, Scan, Map, Profile) and the scan flow on top */
import { useEffect, useRef, useState } from 'react'
import { House, ScanLine, ListChecks, CircleUser, MapPin, CloudUpload, Check, CircleSlash, TriangleAlert, LogOut, Smartphone, RefreshCw, Download, ShieldCheck, Camera } from 'lucide-react'
import { sendPosition, signOut, fetchMyPicture, uploadMyPicture, removeMyPicture, ApiError, type Collector } from '../api'
import { squarePicture } from '../square'
import { useStore, startAutoSync, waitingCount, syncNow, clearStore, fmtTime, ago, todayAbujaOf, todayAbuja, APP_VERSION, getState, type Stop, type PickupRecord } from '../store'
import { watchLocation, useLocation, sharePosition, stopSharingPosition } from '../geo'
import { useOnline } from '../online'
import { Home, SyncStrip } from './Home'
import { Scanner, ScanResult, StopDetails } from './Scan'
import { FixChip, FixPickupSheet, MyFixes } from './Fix'
import { todaysPickups } from '../today'

/** Same words the server uses for a pickup logged before the bin's label arrived */
const NO_LABEL_REASON = 'Label not up yet'
import { Button, CANVAS, Chip, Toast, cx, useStatusBar } from '../ui'

const BRAND = '#063b19'

type Tab = 'home' | 'activity' | 'map' | 'profile'
type Flow = null | { kind: 'scan'; expect?: Stop } | { kind: 'result'; code: string; expect?: Stop }

export function SignedIn({ collector }: { collector: Collector }) {
  const [tab, setTab] = useState<Tab>('home')
  const [flow, setFlow] = useState<Flow>(null)
  const [details, setDetails] = useState<Stop | null>(null)
  const [toast, setToast] = useState<{ m: string; tone: 'good' | 'warn' } | null>(null)
  // The status bar takes the page colour, so the app runs right up to the time and battery
  const st = useStore()
  // The status bar takes the colour of the top of the screen: dark green over Home's top, the page colour elsewhere
  useStatusBar((tab === 'home' || tab === 'map') && st.day ? BRAND : CANVAS)

  useEffect(() => {
    startAutoSync()
    watchLocation()
    // Admins follow rounds on the dashboard map while the app is open
    sharePosition(sendPosition)
    return () => stopSharingPosition()
  }, [])
  // Phone back button closes the scan flow instead of leaving the app.
  // One history entry per open flow; closing with an on-screen button removes it again.
  const open = !!flow
  useEffect(() => {
    if (!open) return
    if (!history.state?.flow) history.pushState({ flow: true }, '')
    const onPop = () => {
      if (!history.state?.flow) setFlow(null)
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [open])
  const closeFlow = () => {
    setFlow(null)
    if (history.state?.flow) history.back()
  }

  const finish = (m: string, tone: 'good' | 'warn' = 'good') => {
    closeFlow()
    setDetails(null)
    setTab('home')
    setToast({ m, tone })
    scrollTo({ top: 0 })
  }

  if (flow?.kind === 'scan') return <Scanner expect={flow.expect} onBack={closeFlow}onCode={(code) => setFlow({ kind: 'result', code, expect: flow.expect })} />
  if (flow?.kind === 'result') return <ScanResult code={flow.code} expect={flow.expect} onScanAgain={() => setFlow({ kind: 'scan', expect: flow.expect })} onDone={finish} />

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col bg-canvas pb-[calc(104px+env(safe-area-inset-bottom))]">
      {(tab === 'home' || tab === 'map') && <Home map={tab === 'map'} onMap={(open) => setTab(open ? 'map' : 'home')} onScan={(s) => (setDetails(null), setFlow({ kind: 'scan', expect: s }))} onDetails={setDetails} />}
      {tab === 'activity' && <Activity onSaved={(m) => setToast({ m, tone: 'good' })} />}
      {tab === 'profile' && <Profile collector={collector} />}

      <StopDetails stop={details} onClose={() => setDetails(null)} onScan={(s) => (setDetails(null), setFlow({ kind: 'scan', expect: s }))} onSaved={(m) => finish(m, 'warn')} />
      <Toast message={toast?.m ?? null} tone={toast?.tone} onDone={() => setToast(null)} />

      {/* Bottom tabs: a white bar with a notch; Scan sits in the notch, clear of the other icons */}
      <nav className="swas-tabbar fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[440px]" aria-label="Main">
        <div className="swas-notch bg-surface pb-[env(safe-area-inset-bottom)]">
          <div className="grid h-[64px] grid-cols-[1fr_1fr_88px_1fr_1fr] items-stretch px-1">
            <TabBtn icon={House} label="Home" on={tab === 'home'} onClick={() => setTab('home')} />
            <TabBtn icon={ListChecks} label="Activity" on={tab === 'activity'} onClick={() => setTab('activity')} badge={waitingCount(st)} />
            <button type="button" onClick={() => setFlow({ kind: 'scan' })} className="flex flex-col items-center justify-end pb-2 text-[11px] font-bold text-accent">
              Scan
            </button>
            <TabBtn icon={MapPin} label="Map" on={tab === 'map'} onClick={() => setTab('map')} />
            <TabBtn icon={CircleUser} label="Profile" on={tab === 'profile'} onClick={() => setTab('profile')} />
          </div>
        </div>
        <button type="button" onClick={() => setFlow({ kind: 'scan' })} aria-label="Scan a bin" className="swas-fab absolute top-0 left-1/2 grid size-[62px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-white">
          <ScanLine className="size-[27px]" />
        </button>
      </nav>
    </div>
  )
}

function TabBtn({ icon: Icon, label, on, onClick, badge }: { icon: typeof House; label: string; on: boolean; onClick: () => void; badge?: number }) {
  return (
    <button type="button" onClick={onClick} aria-current={on ? 'page' : undefined} className={cx('relative flex h-full w-full flex-col items-center justify-center gap-1 pt-1 text-[11px] font-semibold transition-colors', on ? 'text-brand' : 'text-ink-3')}>
      {on && <span className="absolute top-2 h-[3px] w-[18px] rounded-full bg-accent" />}
      <span className="relative">
        <Icon className="size-[22px]" strokeWidth={on ? 2.2 : 1.8} />
        {!!badge && <span className="absolute -top-1.5 left-3 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-white ring-2 ring-surface">{badge}</span>}
      </span>
      {label}
    </button>
  )
}

/* ---------------- Activity: what this phone recorded, and whether it reached the server ---------------- */
function Activity({ onSaved }: { onSaved: (m: string) => void }) {
  const st = useStore()
  const [fixing, setFixing] = useState<PickupRecord | null>(null)
  const today = todayAbuja()
  const mine = [...st.records].sort((a, b) => b.scannedAt.localeCompare(a.scannedAt))
  // Today: this phone's pickups plus the ones the server already has (signing out clears the phone)
  const d = st.day
  const todays = todaysPickups({
    records: st.records,
    serverToday: d && d.today === today ? d.todayScans : [],
    today,
    dayOf: todayAbujaOf,
    placeOf: (binId) => {
      const b = d?.bins.find((x) => x.id === binId)
      const h = b && d?.households.find((x) => x.id === b.property_id)
      return h ? { address: h.address, propertyId: h.id } : null
    },
    noLabelReason: NO_LABEL_REASON,
  })
  const earlier = mine.filter((r) => todayAbujaOf(r.scannedAt) !== today).slice(0, 30)
  const collected = todays.filter((r) => !r.notCollectedReason).length
  const skipped = todays.length - collected
  return (
    <div className="flex flex-col gap-4 px-4 pt-[max(28px,calc(env(safe-area-inset-top)+20px))] pb-6">
      <h1 className="px-1 text-[26px] font-semibold tracking-[-0.03em]">Activity</h1>
      <SyncStrip />
      <section className="grid grid-cols-3 gap-2">
        <Stat n={collected} label="Collected" />
        <Stat n={skipped} label="Couldn’t collect" />
        <Stat n={waitingCount(st)} label="Waiting to send" accent />
      </section>
      <List title="Today" rows={todays} onFix={setFixing} empty="Nothing recorded today yet. Pickups you log show here." />
      {earlier.length > 0 && <List title="Earlier this week" rows={earlier} onFix={setFixing} />}
      <MyFixes />
      <FixPickupSheet record={fixing} onClose={() => setFixing(null)} onSaved={onSaved} />
    </div>
  )
}

const Stat = ({ n, label, accent }: { n: number; label: string; accent?: boolean }) => (
  <div className="rounded-card bg-surface p-3 shadow-card">
    <p className={cx('text-[26px] leading-none font-semibold tracking-[-0.03em] tabular-nums', accent && n > 0 && 'text-accent')}>{n}</p>
    <p className="mt-1.5 text-[12px] leading-tight text-ink-2">{label}</p>
  </div>
)

function List({ title, rows, empty, onFix }: { title: string; rows: PickupRecord[]; empty?: string; onFix: (r: PickupRecord) => void }) {
  const radius = getState().day?.rules.verifyRadiusM ?? 50
  return (
    <section>
      <h2 className="px-1 pb-2 text-[14px] font-semibold text-ink-2">{title}</h2>
      {rows.length ? (
        <ul className="overflow-hidden rounded-card bg-surface shadow-card">
          {rows.map((r) => {
            const skip = !!r.notCollectedReason
            // The server's verdict when it has one; otherwise the phone's best guess
            const unverified = !skip && (r.serverResult ? r.serverResult !== 'collected' : r.noLabel || !(r.distanceM != null && r.distanceM <= radius))
            return (
              <li key={r.id} className="flex items-start gap-3 border-b border-line/70 px-4 py-3 last:border-0">
                <span className={cx('mt-0.5 grid size-8 shrink-0 place-items-center rounded-full', skip ? 'bg-warn-50 text-warn' : 'bg-brand text-white')}>{skip ? <CircleSlash className="size-4" /> : <Check className="size-4" strokeWidth={3} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[15px] font-semibold">{r.address}</span>
                    <span className="shrink-0 text-[12px] text-ink-2 tabular-nums">{fmtTime(r.scannedAt)}</span>
                  </span>
                  <span className="block text-[13px] text-ink-2">{skip ? `Couldn’t collect · ${r.notCollectedReason}` : r.noLabel ? 'Collected · label not up yet' : unverified ? 'Collected · GPS unverified' : 'Collected · verified'}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {r.state === 'waiting' && (
                      <Chip tone="warn">
                        <CloudUpload className="size-3.5" /> Waiting to send
                      </Chip>
                    )}
                    {r.state === 'sent' && (
                      <Chip tone="good">
                        <Check className="size-3.5" /> Sent
                      </Chip>
                    )}
                    {r.state === 'rejected' && (
                      <Chip tone="bad">
                        <TriangleAlert className="size-3.5" /> Not accepted
                      </Chip>
                    )}
                    <FixChip targetId={r.id} />
                  </span>
                  {r.state === 'sent' && (
                    <button type="button" onClick={() => onFix(r)} className="mt-1 -ml-1 h-9 px-1 text-[13px] font-semibold text-brand underline-offset-4 hover:underline">
                      Something wrong? Ask for a fix
                    </button>
                  )}
                  {r.state === 'rejected' && <span className="mt-1 block text-[12px] text-bad">{r.rejectReason}</span>}
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="rounded-card bg-surface px-5 py-8 text-center text-[14px] text-ink-2 shadow-card">{empty}</p>
      )}
    </section>
  )
}

/* ---------------- Profile: who's signed in, this phone, sign out ---------------- */
function Profile({ collector }: { collector: Collector }) {
  const st = useStore()
  const online = useOnline()
  const { fix, error } = useLocation()
  const waiting = waitingCount(st)
  const [confirm, setConfirm] = useState(false)
  const [pic, setPic] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [picError, setPicError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  // Own picture, fetched with the sign-in token (an <img> can't send it). Offline: initials stay.
  const loadPic = async () => {
    const b = await fetchMyPicture()
    setPic((old) => {
      if (old) URL.revokeObjectURL(old)
      return b ? URL.createObjectURL(b) : null
    })
  }
  useEffect(() => {
    void loadPic()
  }, [])
  useEffect(() => () => setPic((old) => (old && URL.revokeObjectURL(old), null)), [])
  const change = async (file?: File) => {
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    setBusy(true)
    setPicError(null)
    try {
      await uploadMyPicture(await squarePicture(file))
      await loadPic()
    } catch (e) {
      setPicError(e instanceof ApiError ? e.message : 'We couldn’t read that photo. Pick a different one.')
    }
    setBusy(false)
  }
  const remove = async () => {
    setBusy(true)
    setPicError(null)
    try {
      await removeMyPicture()
      await loadPic()
    } catch (e) {
      setPicError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.')
    }
    setBusy(false)
  }
  const initials = collector.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone
  const ios = /iphone|ipad/i.test(navigator.userAgent)
  return (
    <div className="flex flex-col gap-4 px-4 pt-[max(28px,calc(env(safe-area-inset-top)+20px))] pb-6">
      <h1 className="px-1 text-[26px] font-semibold tracking-[-0.03em]">Profile</h1>
      <section className="swas-gloss flex items-center gap-4 rounded-card bg-brand p-5 text-white">
        {pic ? (
          <img src={pic} alt="" onError={() => setPic(null)} className="size-14 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-white/15 text-[20px] font-semibold">{initials}</span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-[19px] font-semibold">{collector.name}</span>
          <span className="block truncate text-[13px] text-white/75">
            {collector.code} · {collector.email}
          </span>
          <span className="block truncate text-[13px] text-white/75">Urbanice Firm Ltd. · AEPB pilot</span>
        </span>
      </section>

      <section className="rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-[15px] font-semibold">Your picture</h2>
        <p className="mt-0.5 text-[13px] text-ink-2">Admins and your team see it next to your name.</p>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void change(e.target.files?.[0])} />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="ghost" className="!h-12 !w-auto min-w-0 flex-1 px-4" disabled={!online || busy} onClick={() => fileRef.current?.click()}>
            <Camera className="size-4" /> {busy ? 'Saving…' : 'Change picture'}
          </Button>
          {pic && (
            <Button variant="ghost" className="!h-12 !w-auto min-w-0 flex-1 px-4" disabled={!online || busy} onClick={() => void remove()}>
              Remove picture
            </Button>
          )}
        </div>
        {!online && <p className="mt-2 text-[13px] text-ink-2">You need a network connection to change your picture.</p>}
        {picError && <p className="mt-2 text-[13px] font-medium text-bad">{picError}</p>}
      </section>

      <section className="rounded-card bg-surface shadow-card">
        <h2 className="px-4 pt-4 text-[15px] font-semibold">This phone</h2>
        <dl className="divide-y divide-line/70 px-4 text-[14px]">
          <Row k="Network" v={online ? 'Online' : 'Offline'} />
          <Row k="Waiting to send" v={waiting ? `${waiting} record${waiting === 1 ? '' : 's'}` : 'Nothing'} />
          <Row k="Last checked" v={ago(st.lastCheck)} />
          <Row k="Location" v={error === 'denied' ? 'Blocked: allow it in settings' : fix ? `On · ±${fix.accuracy} m` : 'Looking…'} warn={error === 'denied'} />
          <Row k="Live position" v={error === 'denied' ? 'Not shared' : 'Shared with admins while the app is open'} />
          <Row k="App version" v={APP_VERSION} />
        </dl>
        <div className="p-4 pt-2">
          <Button variant="ghost" className="!h-12" disabled={!online || st.syncing} onClick={() => void syncNow()}>
            <RefreshCw className={cx('size-4', st.syncing && 'animate-spin')} /> Sync now
          </Button>
        </div>
      </section>

      {!standalone && (
        <section className="flex gap-3 rounded-card bg-surface p-4 shadow-card">
          <Download className="mt-0.5 size-5 shrink-0 text-brand" />
          <div className="text-[14px]">
            <p className="font-semibold">Put SWAS on your home screen</p>
            <p className="mt-0.5 text-ink-2">{ios ? 'In Safari, tap Share, then “Add to Home Screen”.' : 'In Chrome, tap the ⋮ menu, then “Install app” or “Add to Home screen”.'} It then opens like a normal app and works offline.</p>
          </div>
        </section>
      )}

      <section className="flex gap-3 rounded-card bg-surface p-4 shadow-card">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand" />
        <p className="text-[14px] text-ink-2">Records are kept on this phone only until they’re sent. Your sign-in lasts 30 days on this phone.</p>
      </section>

      {confirm ? (
        <section className="rounded-card bg-surface p-4 shadow-card">
          {waiting ? (
            <>
              <p className="flex items-start gap-2 text-[14px] font-medium text-bad">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {waiting} record{waiting === 1 ? ' hasn’t' : 's haven’t'} been sent yet. Signing out would delete {waiting === 1 ? 'it' : 'them'} from this phone.
              </p>
              <p className="mt-1 text-[14px] text-ink-2">Get network and tap Sync now first.</p>
            </>
          ) : (
            <p className="text-[14px] text-ink-2">Sign out of this phone? You’ll need a new code from your email to sign back in.</p>
          )}
          <div className="mt-3 flex gap-2">
            <Button variant="ghost" className="!h-12" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              className="!h-12"
              onClick={async () => {
                await signOut()
                clearStore()
              }}
            >
              {waiting ? 'Sign out anyway' : 'Sign out'}
            </Button>
          </div>
        </section>
      ) : (
        <Button variant="ghost" onClick={() => setConfirm(true)}>
          <LogOut className="size-5" /> Sign out
        </Button>
      )}
      <p className="flex items-center justify-center gap-1.5 text-[12px] text-ink-3">
        <Smartphone className="size-3.5" /> SWAS Collector · Urbanice for AEPB
      </p>
    </div>
  )
}

const Row = ({ k, v, warn }: { k: string; v: string; warn?: boolean }) => (
  <div className="flex items-center justify-between py-3">
    <dt className="text-ink-2">{k}</dt>
    <dd className={cx('font-semibold', warn && 'text-bad')}>{v}</dd>
  </div>
)
