/* The signed-in app: bottom tabs (Home, Activity, Scan, Map, Profile) and the scan flow on top */
import { useEffect, useRef, useState } from 'react'
import { House, ScanLine, ListChecks, CircleUser, MapPin, CloudUpload, Check, CircleSlash, TriangleAlert, LogOut, Smartphone, RefreshCw, Download, ShieldCheck, Camera, Wifi, WifiOff, Radio } from 'lucide-react'
import { sendPosition, signOut, fetchHistory, uploadMyPicture, removeMyPicture, ApiError, type Collector } from '../api'
import { squarePicture } from '../square'
import { useStore, startAutoSync, waitingCount, syncNow, clearStore, fmtTime, ago, todayAbujaOf, todayAbuja, APP_VERSION, getState, type Stop, type PickupRecord } from '../store'
import { watchLocation, useLocation, sharePosition, stopSharingPosition } from '../geo'
import { useOnline } from '../online'
import { Home } from './Home'
import { TopBar, myPictureUrl } from './TopBar'
import { Scanner, ScanResult, StopDetails } from './Scan'
import { FixChip, FixPickupSheet, MyFixes } from './Fix'
import { todaysPickups } from '../today'
import { PERIODS, groupByDay, pickupsInPeriod, type HistoryScan, type Period } from '../history'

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
  // The status bar takes the colour of the top of the screen: light on every tab, dark green on Profile
  useStatusBar(tab === 'profile' ? BRAND : CANVAS)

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
    <div className="mx-auto flex swas-min-h-screen w-full max-w-[440px] flex-col bg-canvas pb-[calc(104px+env(safe-area-inset-bottom))] md:max-w-[560px]">
      {(tab === 'home' || tab === 'map') && <Home map={tab === 'map'} onMap={(open) => setTab(open ? 'map' : 'home')} onScan={(s) => (setDetails(null), setFlow({ kind: 'scan', expect: s }))} onDetails={setDetails} onProfile={() => setTab('profile')} />}
      {tab === 'activity' && <Activity name={collector.name} onProfile={() => setTab('profile')} onSaved={(m) => setToast({ m, tone: 'good' })} />}
      {tab === 'profile' && <Profile collector={collector} />}

      <StopDetails stop={details} onClose={() => setDetails(null)} onScan={(s) => (setDetails(null), setFlow({ kind: 'scan', expect: s }))} onSaved={(m) => finish(m, 'warn')} />
      <Toast message={toast?.m ?? null} tone={toast?.tone} onDone={() => setToast(null)} />

      {/* Bottom tabs: a see-through frosted pill. One colour: the green Scan button in the middle; the tab you're on is a green icon with a dot. */}
      <nav aria-label="Main" className="pointer-events-none fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
        <div className="swas-glassbar pointer-events-auto flex items-center gap-1 rounded-full p-1.5">
          <TabBtn icon={House} label="Home" on={tab === 'home'} onClick={() => setTab('home')} />
          <TabBtn icon={ListChecks} label="Activity" on={tab === 'activity'} onClick={() => setTab('activity')} badge={waitingCount(st)} />
          <button type="button" onClick={() => setFlow({ kind: 'scan' })} aria-label="Scan a bin" className="mx-1 grid size-14 place-items-center rounded-full bg-brand text-white shadow-[0_8px_18px_-6px_rgb(6_59_25/0.7)] transition-transform active:scale-95">
            <ScanLine className="size-6" />
          </button>
          <TabBtn icon={MapPin} label="Map" on={tab === 'map'} onClick={() => setTab('map')} />
          <TabBtn icon={CircleUser} label="Profile" on={tab === 'profile'} onClick={() => setTab('profile')} />
        </div>
      </nav>
    </div>
  )
}

function TabBtn({ icon: Icon, label, on, onClick, badge }: { icon: typeof House; label: string; on: boolean; onClick: () => void; badge?: number }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-current={on ? 'page' : undefined} className={cx('relative grid size-12 place-items-center rounded-full transition-colors', on ? 'text-brand' : 'text-[#7c877f] active:bg-white/60')}>
      <Icon className="size-[22px]" strokeWidth={on ? 2.3 : 1.8} />
      {on && <span className="absolute bottom-1 size-[5px] rounded-full bg-brand" />}
      {!!badge && <span className="absolute top-1.5 right-1 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">{badge}</span>}
    </button>
  )
}

/* ---------------- Activity: what this phone recorded, and whether it reached the server ---------------- */
function Activity({ name, onProfile, onSaved }: { name: string; onProfile: () => void; onSaved: (m: string) => void }) {
  const st = useStore()
  const online = useOnline()
  const [fixing, setFixing] = useState<PickupRecord | null>(null)
  const [days, setDays] = useState<Period>(readPeriod)
  const choose = (p: Period) => {
    setDays(p)
    try {
      localStorage.setItem(PERIOD_KEY, String(p))
    } catch {
      /* not saved: the choice still works until the app closes */
    }
  }
  const today = todayAbuja()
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
  // 7 and 30 days: the phone keeps only about a week, so ask the server (again after each sync)
  const [history, setHistory] = useState<{ days: Period; scans: HistoryScan[] } | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (days === 1 || !online) return
    let live = true
    setLoading(true)
    fetchHistory(days)
      .then((r) => live && setHistory({ days, scans: r.scans }))
      .catch(() => {})
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [days, online, st.lastCheck])
  const server = history && history.days === days ? history.scans : null
  const rows = days === 1 ? todays : pickupsInPeriod({ records: st.records, server, today, days, dayOf: todayAbujaOf, noLabelReason: NO_LABEL_REASON })
  const groups = days === 1 ? [] : groupByDay(rows, today, todayAbujaOf)
  const collected = rows.filter((r) => !r.notCollectedReason).length
  const skipped = rows.length - collected
  const waiting = waitingCount(st)
  const period = PERIODS.find((p) => p.days === days)!
  return (
    <div className="flex flex-col gap-5 px-4 pb-6">
      <div className="-mb-1 pt-[max(12px,env(safe-area-inset-top))]">
        <TopBar title="Activity" name={name} onProfile={onProfile} />
      </div>
      <h2 className="px-1 text-[28px] leading-[1.12] font-medium tracking-[-0.03em]">
        <span className="tabular-nums">{collected}</span> {collected === 1 ? 'pickup' : 'pickups'}
        <span className="block text-ink-3">{days === 1 ? 'collected today.' : `in the ${period.eyebrow.toLowerCase()}.`}</span>
      </h2>
      <div role="tablist" aria-label="Show pickups from" className="-mt-1 grid grid-cols-3 gap-1 rounded-full bg-surface p-1">
        {PERIODS.map((p) => (
          <button key={p.days} type="button" role="tab" aria-selected={p.days === days} onClick={() => choose(p.days)} className={cx('h-10 rounded-full text-[13px] font-bold transition-colors', p.days === days ? 'bg-brand text-white' : 'text-ink-2')}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="-mt-1 flex gap-2">
        <span className="rounded-full bg-good-50 px-3 py-1.5 text-[12px] font-bold text-good">{collected} collected</span>
        <span className={cx('rounded-full px-3 py-1.5 text-[12px] font-bold', skipped ? 'bg-warn-50 text-warn' : 'bg-surface text-ink-2')}>{skipped ? `${skipped} couldn’t collect` : 'none missed'}</span>
      </div>
      <SyncPill waiting={waiting} />
      {days !== 1 && !server && (
        <p className="-mb-2 px-1 text-[13px] text-ink-2">
          {online ? (loading ? 'Loading your pickups…' : 'Couldn’t load older pickups. Showing what this phone has.') : `Offline. Showing pickups saved on this phone; connect to see all ${days} days.`}
        </p>
      )}
      {days === 1 ? (
        <List title="Today" rows={todays} onFix={setFixing} empty="Nothing recorded today yet. Pickups you log show here." />
      ) : groups.length ? (
        groups.map((g) => <List key={g.date} title={`${g.title} · ${g.rows.length}`} rows={g.rows} onFix={setFixing} />)
      ) : (
        <List title={period.eyebrow} rows={[]} onFix={setFixing} empty={loading ? 'Loading…' : `No pickups in the ${period.eyebrow.toLowerCase()}.`} />
      )}
      <MyFixes />
      <FixPickupSheet record={fixing} onClose={() => setFixing(null)} onSaved={onSaved} />
    </div>
  )
}

/** The Activity filter the collector chose last (Today if none) */
const PERIOD_KEY = 'swas.activityPeriod'
function readPeriod(): Period {
  try {
    const v = Number(localStorage.getItem(PERIOD_KEY))
    return v === 7 || v === 30 ? v : 1
  } catch {
    return 1
  }
}


/* Sending status in one line, with Sync now always at hand */
function SyncPill({ waiting }: { waiting: number }) {
  const st = useStore()
  const online = useOnline()
  const text = !online ? (waiting ? `Offline · ${waiting} saved on this phone` : 'Offline · pickups are saved here') : waiting ? `${waiting} waiting to send` : 'Everything sent'
  return (
    <div className="flex items-center gap-3 rounded-[22px] bg-surface py-2 pr-2 pl-3.5">
      <span className={cx('size-2.5 shrink-0 rounded-full', !online ? 'bg-[#e0b040]' : waiting ? 'bg-accent' : 'bg-good')} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[14px] font-semibold">{text}</span>
        <span className="block truncate text-[12px] text-ink-2">{st.lastError ? st.lastError : `Checked ${ago(st.lastCheck).toLowerCase()} · sends by itself`}</span>
      </span>
      <button type="button" onClick={() => void syncNow()} disabled={!online || st.syncing} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-50">
        <RefreshCw className={cx('size-4', st.syncing && 'animate-spin')} /> {st.syncing ? 'Syncing' : 'Sync now'}
      </button>
    </div>
  )
}

function List({ title, rows, empty, onFix }: { title: string; rows: PickupRecord[]; empty?: string; onFix: (r: PickupRecord) => void }) {
  const radius = getState().day?.rules.verifyRadiusM ?? 50
  return (
    <section>
      <h2 className="px-1 pb-2 text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
      {rows.length ? (
        <ul className="overflow-hidden rounded-[22px] bg-surface">
          {rows.map((r) => {
            const skip = !!r.notCollectedReason
            // The server's verdict when it has one; otherwise the phone's best guess
            const unverified = !skip && (r.serverResult ? r.serverResult !== 'collected' : r.noLabel || !(r.distanceM != null && r.distanceM <= radius))
            return (
              <li key={r.id} className="flex items-start gap-3 border-b border-line/70 px-4 py-3 last:border-0">
                <span className={cx('mt-0.5 grid size-9 shrink-0 place-items-center rounded-2xl', skip ? 'bg-warn-50 text-warn' : 'bg-brand-50 text-brand')}>{skip ? <CircleSlash className="size-4" /> : <Check className="size-4" strokeWidth={3} />}</span>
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
        <div className="flex flex-col items-center rounded-card bg-surface px-6 py-8 text-center shadow-card">
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand">
            <ScanLine className="size-6" />
          </span>
          <p className="mt-3 max-w-[26ch] text-[14px] text-ink-2">{empty}</p>
        </div>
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
    // Shared with the small picture in the top bar
    const u = await myPictureUrl(true)
    setPic(u)
  }
  useEffect(() => {
    void loadPic()
  }, [])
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
    <div className="flex flex-col gap-5 px-4 pb-6">
      <section className="swas-hero relative -mx-4 overflow-hidden rounded-b-[30px] px-5 pt-[max(28px,calc(env(safe-area-inset-top)+20px))] pb-7 text-white">
        <div className="relative z-[1] flex flex-col items-center text-center">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void change(e.target.files?.[0])} />
          <span className="relative">
            {pic ? (
              <img src={pic} alt="" onError={() => setPic(null)} className="size-24 rounded-full object-cover ring-4 ring-white/15" />
            ) : (
              <span className="grid size-24 place-items-center rounded-full bg-white/12 text-[32px] font-semibold ring-4 ring-white/10">{initials}</span>
            )}
            <button type="button" aria-label="Change picture" disabled={!online || busy} onClick={() => fileRef.current?.click()} className="swas-fab absolute -right-1 bottom-0 grid size-9 place-items-center rounded-full text-white ring-4 ring-brand disabled:opacity-60">
              <Camera className="size-4" />
            </button>
          </span>
          <h1 className="mt-4 text-[24px] leading-tight font-semibold tracking-[-0.03em]">{collector.name}</h1>
          <p className="mt-1 text-[13px] text-white/65">{collector.email}</p>
          <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[12.5px] ring-1 ring-white/10">
            <span className="font-semibold text-[#7dffa8]">{collector.code}</span>
            <span className="text-white/70">Urbanice Firm Ltd. · AEPB pilot</span>
          </span>
          {busy && <p className="mt-3 text-[13px] text-white/75">Saving your picture…</p>}
          {!online && <p className="mt-3 text-[13px] text-white/75">Connect to the internet to change your picture.</p>}
          {picError && <p className="mt-3 rounded-xl bg-white px-3 py-2 text-[13px] font-medium text-bad">{picError}</p>}
          {pic && online && !busy && (
            <button type="button" onClick={() => void remove()} className="mt-2 h-9 px-2 text-[13px] text-white/70 underline-offset-4 hover:underline">
              Remove picture
            </button>
          )}
        </div>
      </section>

      <section>
        <h2 className="px-1 pb-2 text-[15px] font-semibold tracking-[-0.01em]">This phone</h2>
        <div className="grid grid-cols-2 gap-2.5">
          <Tile icon={online ? Wifi : WifiOff} k="Network" v={online ? 'Online' : 'Offline'} tone={online ? 'good' : 'warn'} />
          <Tile icon={CloudUpload} k="Waiting to send" v={waiting ? `${waiting} record${waiting === 1 ? '' : 's'}` : 'Nothing'} tone={waiting ? 'warn' : 'good'} />
          <Tile icon={MapPin} k="Location" v={error === 'denied' ? 'Blocked' : fix ? `On · ±${fix.accuracy} m` : 'Looking…'} tone={error === 'denied' ? 'bad' : fix ? 'good' : undefined} />
          <Tile icon={Radio} k="Live position" v={error === 'denied' ? 'Not shared' : 'Shared while open'} />
        </div>
        {error === 'denied' && <p className="mt-2 px-1 text-[13px] text-bad">Allow location for this app in your phone’s settings, so pickups count as verified.</p>}
        <div className="mt-2.5 flex items-center gap-3 rounded-card bg-surface p-3 pl-4 shadow-card">
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[14px] font-semibold">Last checked {ago(st.lastCheck).toLowerCase()}</span>
            <span className="block text-[12px] text-ink-2">App version {APP_VERSION}</span>
          </span>
          <button type="button" onClick={() => void syncNow()} disabled={!online || st.syncing} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-45">
            <RefreshCw className={cx('size-4', st.syncing && 'animate-spin')} /> {st.syncing ? 'Syncing' : 'Sync now'}
          </button>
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
        <button type="button" onClick={() => setConfirm(true)} className="flex h-14 w-full items-center justify-center gap-2 rounded-card bg-surface text-[15px] font-semibold text-bad shadow-card active:bg-sunken">
          <LogOut className="size-5" /> Sign out
        </button>
      )}
      <p className="flex items-center justify-center gap-1.5 text-[12px] text-ink-3">
        <Smartphone className="size-3.5" /> SWAS Collector · Urbanice for AEPB
      </p>
    </div>
  )
}

function Tile({ icon: Icon, k, v, tone }: { icon: typeof House; k: string; v: string; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="rounded-card bg-surface p-3.5 shadow-card">
      <span className={cx('grid size-9 place-items-center rounded-xl', tone === 'good' ? 'bg-good-50 text-good' : tone === 'warn' ? 'bg-warn-50 text-warn' : tone === 'bad' ? 'bg-bad-50 text-bad' : 'bg-sunken text-ink-2')}>
        <Icon className="size-[18px]" />
      </span>
      <p className="mt-2.5 text-[12px] text-ink-2">{k}</p>
      <p className={cx('text-[15px] leading-tight font-semibold', tone === 'bad' && 'text-bad')}>{v}</p>
    </div>
  )
}
