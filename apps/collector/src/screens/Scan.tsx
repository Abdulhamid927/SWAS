/* ------------------------------------------------------------------
   Scanning a bin and logging the pickup:
   1. Scanner: camera reads the QR label (or type the code printed under it)
   2. Result: does the label match this stop? How far are you from the bin?
   3. Log pickup, or "Couldn't collect" with a reason
   Location and time are taken automatically. Works offline.
------------------------------------------------------------------- */
import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { ArrowLeft, Keyboard, Flashlight, CircleCheck, TriangleAlert, CircleHelp, CircleX, Trash2, MapPinOff, Navigation, Info, Clock, ExternalLink, CircleSlash, ScanLine, Tag, Check } from 'lucide-react'
import { useStore, getState, binForLabel, householdOf, parseLabel, todaysStops, distanceM, fmtDistance, fmtTime, addPickup, addReport, firstScanPending, newId, type Bin, type Household, type Stop } from '../store'
import { currentFix, useLocation, type Fix } from '../geo'
import { Button, Chip, ErrorNote, Sheet, cx } from '../ui'
import { FixChip, FixHouseholdSheet } from './Fix'

/* ================= 1. Scanner ================= */
type CamState = 'starting' | 'on' | 'denied' | 'none'

export function Scanner({ expect, onBack, onCode }: { expect?: Stop; onBack: () => void; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [cam, setCam] = useState<CamState>('starting')
  const [typing, setTyping] = useState(false)
  const [torch, setTorch] = useState<boolean | null>(null)
  const track = useRef<MediaStreamTrack | null>(null)
  const done = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer = 0
    let stopped = false
    const found = (text: string) => {
      const code = parseLabel(text)
      if (!code || done.current) return
      done.current = true
      navigator.vibrate?.(60)
      onCode(code)
    }
    ;(async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setCam('none')
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
      } catch (e) {
        return setCam((e as DOMException).name === 'NotAllowedError' ? 'denied' : 'none')
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop())
      const v = video.current!
      v.srcObject = stream
      await v.play().catch(() => {})
      setCam('on')
      track.current = stream.getVideoTracks()[0]
      const caps = (track.current.getCapabilities?.() ?? {}) as { torch?: boolean }
      if (caps.torch) setTorch(false)
      // The phone's own QR reader when it has one (fast); otherwise read the picture ourselves
      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector
      const native = Native ? new Native({ formats: ['qr_code'] }) : null
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const tick = async () => {
        if (stopped || done.current) return
        if (v.readyState >= 2 && v.videoWidth) {
          try {
            if (native) {
              const r = await native.detect(v)
              if (r[0]) found(r[0].rawValue)
            } else {
              // Read the middle of the picture, scaled down: fast enough on cheap phones
              const side = Math.min(v.videoWidth, v.videoHeight) * 0.8
              const sx = (v.videoWidth - side) / 2
              const sy = (v.videoHeight - side) / 2
              canvas.width = canvas.height = 480
              ctx.drawImage(v, sx, sy, side, side, 0, 0, 480, 480)
              const img = ctx.getImageData(0, 0, 480, 480)
              const r = jsQR(img.data, 480, 480, { inversionAttempts: 'dontInvert' })
              if (r) found(r.data)
            }
          } catch {
            /* a bad frame; try the next one */
          }
        }
        timer = window.setTimeout(tick, native ? 120 : 160)
      }
      void tick()
    })()
    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleTorch = async () => {
    if (!track.current || torch == null) return
    try {
      await track.current.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch {
      /* not supported after all */
    }
  }

  return (
    <div className="fixed inset-0 z-40 mx-auto flex max-w-[440px] flex-col bg-[#0b120e] text-white">
      <video ref={video} playsInline muted className={cx('absolute inset-0 size-full object-cover', cam !== 'on' && 'opacity-0')} />
      {/* Darken around the target square */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="relative aspect-square w-[72%] max-w-[300px] rounded-[28px] shadow-[0_0_0_100vmax_rgb(6_20_12/0.62)]">
          {['top-0 left-0 border-t-4 border-l-4 rounded-tl-[28px]', 'top-0 right-0 border-t-4 border-r-4 rounded-tr-[28px]', 'bottom-0 left-0 border-b-4 border-l-4 rounded-bl-[28px]', 'bottom-0 right-0 border-r-4 border-b-4 rounded-br-[28px]'].map((c) => (
            <span key={c} className={cx('absolute size-12 border-accent', c)} />
          ))}
          {cam === 'on' && <span className="swas-scanline absolute inset-x-6 h-0.5 rounded-full bg-accent/90 shadow-[0_0_12px_2px_rgb(211_78_21/0.7)]" />}
        </div>
      </div>

      <div className="relative z-10 flex items-center justify-between px-4 pt-[max(14px,env(safe-area-inset-top))]">
        <button type="button" onClick={onBack} aria-label="Back" className="grid size-11 place-items-center rounded-full bg-white/12 backdrop-blur">
          <ArrowLeft className="size-5" />
        </button>
        {torch != null && (
          <button type="button" onClick={toggleTorch} aria-label={torch ? 'Turn light off' : 'Turn light on'} className={cx('grid size-11 place-items-center rounded-full backdrop-blur', torch ? 'bg-white text-ink' : 'bg-white/12')}>
            <Flashlight className="size-5" />
          </button>
        )}
      </div>
      <div className="relative z-10 px-6 pt-4 text-center">
        <p className="text-[20px] font-semibold tracking-[-0.02em]">Scan the bin’s QR label</p>
        <p className="mt-1 text-[14px] text-white/75">{expect ? expect.household.address : 'Point the camera at the label'}</p>
      </div>

      <div className="relative z-10 mt-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))]">
        {cam === 'denied' && <CamNote title="Camera is blocked">Allow the camera for this app in your phone’s settings, or type the code printed under the QR.</CamNote>}
        {cam === 'none' && <CamNote title="No camera available">Type the code printed under the QR instead.</CamNote>}
        <p className="mb-3 flex items-center justify-center gap-2 text-center text-[13px] text-white/75">
          <Clock className="size-4" /> Your location and the time are saved automatically
        </p>
        <button type="button" onClick={() => setTyping(true)} className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-white/12 text-[16px] font-semibold backdrop-blur active:bg-white/20">
          <Keyboard className="size-5" /> Type the code instead
        </button>
      </div>

      <TypeCode open={typing} onClose={() => setTyping(false)} onCode={(c) => ((done.current = true), onCode(c))} />
    </div>
  )
}

function CamNote({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4 rounded-2xl bg-white/10 p-4 backdrop-blur">
      <p className="font-semibold">{title}</p>
      <p className="mt-0.5 text-[14px] text-white/80">{children}</p>
    </div>
  )
}

function TypeCode({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (c: string) => void }) {
  const [v, setV] = useState('')
  const digits = v.replace(/\D/g, '')
  const code = digits ? `QR-${digits.padStart(4, '0')}` : ''
  return (
    <Sheet open={open} onClose={onClose} title="Type the label code">
      <p className="mt-1 text-[14px] text-ink-2">It’s printed under the QR, like QR-0142. Just the numbers is fine.</p>
      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (digits) onCode(code)
        }}
      >
        <div className="flex h-14 items-center rounded-2xl border border-line px-4 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
          <span className="text-[18px] font-semibold text-ink-3">QR-</span>
          <input value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoFocus placeholder="0142" className="h-full flex-1 bg-transparent text-[18px] font-semibold tracking-[0.06em] text-ink outline-none" aria-label="Label number" />
        </div>
        <Button type="submit" className="mt-4" disabled={!digits}>
          Use {code || 'this code'}
        </Button>
      </form>
    </Sheet>
  )
}

/* ================= 2. Result ================= */
type Verdict = 'match' | 'locate' | 'far' | 'nogps' | 'otherStop' | 'notToday' | 'unknown' | 'already'
/** Same rule as the server: a bin placed on the dashboard map locks to the first scan within 300 m of its pin, with GPS at least ±50 m */
const LOCK_RADIUS_M = 300
const LOCK_ACCURACY_M = 50

export function ScanResult({ code, expect, onScanAgain, onDone }: { code: string; expect?: Stop; onScanAgain: () => void; onDone: (msg: string, tone?: 'good' | 'warn') => void }) {
  const st = useStore()
  const { fix: live } = useLocation()
  const [fix, setFix] = useState<Fix | null>(live)
  const [locating, setLocating] = useState(true)
  const [skipping, setSkipping] = useState(false)
  useEffect(() => {
    void currentFix().then((f) => {
      if (f) setFix(f)
      setLocating(false)
    })
  }, [])

  const bin = binForLabel(st, code)
  const house = bin ? householdOf(st, bin.property_id) : null
  const stops = todaysStops(st)
  const stop = bin ? stops.find((s) => s.household.id === bin.property_id) : undefined
  const idx = stop ? stops.filter((s) => s.status !== 'pending').length + (stop.status === 'pending' ? 1 : 0) : 0
  const dist = bin && fix ? distanceM([fix.lat, fix.lng], [bin.lat, bin.lng]) : null
  const radius = st.day?.rules.verifyRadiusM ?? 50
  const doneToday = stop && stop.status !== 'pending' ? stop : null

  let v: Verdict
  if (!bin) v = 'unknown'
  else if (expect && expect.household.id !== bin.property_id) v = 'otherStop'
  else if (doneToday) v = 'already'
  else if (!stop) v = 'notToday'
  else if (dist == null) v = 'nogps'
  // A bin placed on the dashboard map: this scan sets its exact spot (the server checks the same rule)
  else if (bin.gps_locked === false && dist <= LOCK_RADIUS_M && (fix?.accuracy ?? 0) <= LOCK_ACCURACY_M) v = 'locate'
  else if (dist <= radius) v = 'match'
  else v = 'far'

  // First scan of a label made in the office: check it's on the right bin before it counts
  const ask = !!bin && !!house && v !== 'unknown' && v !== 'otherStop' && v !== 'already' && firstScanPending(st, bin)
  const wrongBin = () => {
    if (!bin || !house) return
    addReport({ id: newId(), kind: 'Wrong label', binId: bin.id, propertyId: house.id, lat: fix?.lat, lng: fix?.lng, note: `Scanned ${code}: the collector says it is on the wrong bin`, reportedAt: new Date().toISOString() })
    onDone('Office told about the wrong label. Nothing logged.', 'warn')
  }

  const log = () => {
    if (!bin || !house) return
    addPickup({ id: newId(), binId: bin.id, qrCode: code, propertyId: house.id, address: house.address, scannedAt: new Date().toISOString(), lat: fix?.lat, lng: fix?.lng, accuracy: fix?.accuracy, distanceM: v === 'locate' ? 0 : (dist ?? undefined) })
    onDone(`Pickup saved · ${house.address}`)
  }

  const head = stop && v !== 'otherStop' ? `Stop ${idx} of ${stops.length}` : 'Scanned label'
  return (
    <div className="swas-screen mx-auto flex swas-min-h-screen w-full max-w-[440px] flex-col bg-canvas px-4 pt-[max(12px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onScanAgain} aria-label="Scan again" className="-ml-1 grid size-11 place-items-center rounded-full hover:bg-sunken">
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-accent">{head}</p>
          <p className="truncate text-[16px] font-semibold">{house?.address ?? code}</p>
        </div>
      </div>

      <Verdict v={v} dist={dist} radius={radius} locating={locating} accuracy={fix?.accuracy} expect={expect} house={house} done={doneToday} />

      {bin && house && <BinCard bin={bin} house={house} code={code} />}

      <div className="mt-auto flex flex-col gap-2.5 pt-6">
        {v === 'unknown' || v === 'otherStop' ? (
          <>
            <Button onClick={onScanAgain}>
              <ScanLine className="size-5" /> Scan again
            </Button>
            {v === 'otherStop' && (
              <Button variant="ghost" onClick={log}>
                Log pickup at {house?.address} instead
              </Button>
            )}
          </>
        ) : v === 'already' ? (
          <>
            <Button onClick={() => onDone('Nothing new saved', 'warn')}>Back to my stops</Button>
            <Button variant="ghost" onClick={log}>
              Log another pickup here
            </Button>
          </>
        ) : ask ? (
          <>
            <div className="rounded-3xl bg-surface p-4 shadow-card">
              <p className="flex items-center gap-2 text-[16px] font-semibold">
                <Tag className="size-5 text-brand" /> Is this the right bin?
              </p>
              <p className="mt-1 text-[15px] text-ink-2">
                This label is for {house!.address}, {bin!.waste_type} {bin!.size}.
              </p>
            </div>
            <Button onClick={log} disabled={locating && !fix}>
              <Check className="size-5" /> {locating && !fix ? 'Getting your location…' : 'Yes, log it'}
            </Button>
            <Button variant="ghost" onClick={wrongBin}>
              <CircleX className="size-5" /> No, wrong bin
            </Button>
          </>
        ) : (
          <>
            <Button onClick={log} disabled={locating && !fix}>
              {locating && !fix ? 'Getting your location…' : 'Log pickup'}
            </Button>
            <Button variant="ghost" onClick={() => setSkipping(true)}>
              <CircleSlash className="size-5" /> Couldn’t collect or blocked
            </Button>
          </>
        )}
      </div>

      {bin && house && <SkipSheet open={skipping} onClose={() => setSkipping(false)} bins={[bin]} house={house} fix={fix} code={code} onSaved={(m) => onDone(m, 'warn')} />}
    </div>
  )
}

function Verdict({ v, dist, radius, locating, accuracy, expect, house, done }: { v: Verdict; dist: number | null; radius: number; locating: boolean; accuracy?: number; expect?: Stop; house: Household | null; done: Stop | null }) {
  const cfg: Record<Verdict, { icon: typeof CircleCheck; tone: string; ring: string; title: string; text: string }> = {
    match: { icon: CircleCheck, tone: 'text-good', ring: 'bg-good-50', title: 'Verified', text: `The label matches this stop and you’re ${fmtDistance(dist ?? 0)} from the bin.` },
    locate: { icon: CircleCheck, tone: 'text-good', ring: 'bg-good-50', title: 'Verified', text: 'This bin was added in the office. Logging this pickup saves its exact spot, so later scans are checked against it.' },
    far: { icon: TriangleAlert, tone: 'text-warn', ring: 'bg-warn-50', title: 'Label matches, but you’re far', text: `You’re ${fmtDistance(dist ?? 0)} from where this bin was registered (should be within ${radius} m). You can still log it; it’ll be marked GPS unverified.` },
    nogps: { icon: MapPinOff, tone: 'text-warn', ring: 'bg-warn-50', title: locating ? 'Label matches. Finding you…' : 'Label matches. No location yet', text: locating ? 'Getting a GPS reading. Stand in the open if it takes long.' : 'Your phone didn’t give a location. You can still log it; it’ll be marked GPS unverified. Check location is on.' },
    otherStop: { icon: CircleX, tone: 'text-bad', ring: 'bg-bad-50', title: 'This label is for another bin', text: `You were at ${expect?.household.address ?? 'a different stop'}, but this label belongs to ${house?.address ?? 'another household'}. Check you scanned the right bin.` },
    notToday: { icon: CircleHelp, tone: 'text-info', ring: 'bg-info-50', title: 'Not on today’s list', text: 'This bin isn’t one of your stops today. Log it only if you really collected it.' },
    unknown: { icon: CircleHelp, tone: 'text-bad', ring: 'bg-bad-50', title: 'This label isn’t on a bin yet', text: 'A label goes on a bin when you register the household, or when an admin puts it on a bin in the office. Check the code, or tell your admin.' },
    already: { icon: CircleCheck, tone: 'text-brand', ring: 'bg-brand-50', title: done?.status === 'skipped' ? 'Already marked as couldn’t collect' : 'Already collected today', text: done?.at ? `Saved at ${fmtTime(done.at)}${done.reason ? ` · ${done.reason}` : ''}.` : '' },
  }
  const c = cfg[v]
  const Icon = c.icon
  return (
    <section className="mt-4 flex flex-col items-center rounded-card bg-surface px-5 py-7 text-center shadow-card">
      <span className={cx('swas-pop grid size-24 place-items-center rounded-full', c.ring)}>
        <Icon className={cx('size-14', c.tone)} strokeWidth={1.75} />
      </span>
      <h1 className="mt-4 text-[24px] font-semibold tracking-[-0.03em]">{c.title}</h1>
      <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{c.text}</p>
      {(v === 'match' || v === 'far') && (
        <p className={cx('mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold', v === 'match' ? 'bg-good-50 text-good' : 'bg-warn-50 text-warn')}>
          <Navigation className="size-3.5" /> {fmtDistance(dist ?? 0)} from the bin{accuracy ? ` · GPS ±${accuracy} m` : ''}
        </p>
      )}
    </section>
  )
}

function BinCard({ bin, house, code }: { bin: Bin; house: Household; code: string }) {
  return (
    <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold text-ink-2">Bin</p>
        <Chip tone="brand">{code}</Chip>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[14px]">
        <Field k="Bin" v={bin.code} />
        <Field k="Size" v={bin.size} />
        <Field k="Type" v={bin.waste_type} />
      </div>
      {house.access_note && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-sunken px-3 py-2 text-[14px]">
          <Info className="mt-0.5 size-4 shrink-0 text-brand" /> {house.access_note}
        </p>
      )}
    </section>
  )
}
const Field = ({ k, v }: { k: string; v: string }) => (
  <div className="rounded-2xl bg-sunken px-3 py-2">
    <p className="text-[11px] text-ink-2">{k}</p>
    <p className="font-semibold">{v}</p>
  </div>
)

/* ================= 3. Couldn't collect ================= */
const REASONS = ['Bin wasn’t put out', 'Gate locked, no access', 'Bin blocked by a car or building work', 'Resident asked us not to collect', 'Bin is damaged', 'Something else'] as const

export function SkipSheet({ open, onClose, bins, house, fix, code, onSaved }: { open: boolean; onClose: () => void; bins: Bin[]; house: Household; fix: Fix | null; code?: string; onSaved: (msg: string) => void }) {
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null)
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    if (!reason) return setErr('Pick a reason.')
    if (reason === 'Something else' && note.trim().length < 3) return setErr('Say what happened, in a few words.')
    const f = fix ?? (await currentFix(4000))
    const text = reason === 'Something else' ? note.trim() : note.trim() ? `${reason}: ${note.trim()}` : reason
    const now = new Date().toISOString()
    // Every bin at the stop gets the same reason
    for (const bin of bins) addPickup({ id: newId(), binId: bin.id, qrCode: bins.length === 1 ? code : undefined, propertyId: house.id, address: house.address, scannedAt: now, lat: f?.lat, lng: f?.lng, accuracy: f?.accuracy, distanceM: f ? distanceM([f.lat, f.lng], [bin.lat, bin.lng]) : undefined, notCollectedReason: text.slice(0, 200) })
    // A damaged bin also goes to the admin as a report to fix
    if (reason === 'Bin is damaged') addReport({ id: newId(), kind: 'Damaged bin', binId: bins[0]?.id, propertyId: house.id, lat: f?.lat, lng: f?.lng, note: note.trim() || undefined, reportedAt: now })
    onSaved(`Saved: couldn’t collect · ${house.address}`)
  }
  return (
    <Sheet open={open} onClose={onClose} title="Why couldn’t you collect?">
      <p className="mt-1 text-[14px] text-ink-2">{house.address}. Your admin sees this, so the household can be followed up.</p>
      <div className="mt-4 flex flex-col gap-2" role="radiogroup">
        {REASONS.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => (setReason(r), setErr(null))} className={cx('flex min-h-13 items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[15px] font-medium transition-colors', reason === r ? 'border-brand bg-brand-50' : 'border-line')}>
            <span className={cx('grid size-5 shrink-0 place-items-center rounded-full border-2', reason === r ? 'border-brand' : 'border-ink-3')}>{reason === r && <span className="size-2.5 rounded-full bg-brand" />}</span>
            {r === 'Bin is damaged' ? (
              <span className="flex items-center gap-1.5">
                {r} <Trash2 className="size-4 text-ink-3" />
              </span>
            ) : (
              r
            )}
          </button>
        ))}
      </div>
      <label className="mt-4 block">
        <span className="text-[14px] font-semibold">{reason === 'Something else' ? 'What happened?' : 'Add a note (optional)'}</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={160} className="mt-2 w-full rounded-2xl border border-line px-4 py-3 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/15" />
      </label>
      <ErrorNote>{err}</ErrorNote>
      <Button className="mt-4" onClick={() => void save()}>
        Save
      </Button>
    </Sheet>
  )
}

/* ================= Stop details ================= */
export function StopDetails({ stop, onClose, onScan, onSaved }: { stop: Stop | null; onClose: () => void; onScan: (s: Stop) => void; onSaved: (m: string) => void }) {
  const { fix } = useLocation()
  const [skip, setSkip] = useState(false)
  const [fixing, setFixing] = useState(false)
  if (!stop) return null
  const h = stop.household
  const away = fix ? distanceM([fix.lat, fix.lng], [h.lat, h.lng]) : null
  const area = getState().day?.areas.find((a) => a.id === h.area_id)?.name
  // Bins whose labels haven't arrived yet: the pickup can still be logged, as unverified
  const noLabel = stop.bins.filter((b) => b.label_delivered === false)
  const onGate = stop.bins.some((b) => b.placed_on === 'property')
  const logWithoutLabel = () => {
    const now = new Date().toISOString()
    for (const b of noLabel) addPickup({ id: newId(), binId: b.id, propertyId: h.id, address: h.address, scannedAt: now, lat: fix?.lat, lng: fix?.lng, accuracy: fix?.accuracy, distanceM: fix ? distanceM([fix.lat, fix.lng], [b.lat, b.lng]) : undefined, noLabel: true })
    onSaved(`Pickup saved without label · ${h.address}`)
  }
  return (
    <>
      <Sheet open={!skip && !fixing} onClose={onClose} title={h.address}>
        <p className="mt-0.5 text-[14px] text-ink-2">{[h.district, area, away != null && `${fmtDistance(away)} away`].filter(Boolean).join(' · ')}</p>
        {stop.status !== 'pending' && (
          <p className="mt-3">
            <Chip tone={stop.status === 'done' ? 'good' : 'warn'}>{stop.status === 'done' ? `Collected ${fmtTime(stop.at!)}` : `Couldn’t collect · ${stop.reason}`}</Chip>
          </p>
        )}
        {h.access_note && (
          <p className="mt-4 flex items-start gap-2 rounded-2xl bg-sunken px-3 py-2.5 text-[15px]">
            <Info className="mt-0.5 size-4 shrink-0 text-brand" /> {h.access_note}
          </p>
        )}
        {onGate && (
          <p className="mt-2 flex items-start gap-2 rounded-2xl bg-sunken px-3 py-2.5 text-[15px]">
            <Tag className="mt-0.5 size-4 shrink-0 text-brand" /> Label on the gate or wall
          </p>
        )}
        <h3 className="mt-5 text-[14px] font-semibold text-ink-2">Bins</h3>
        <ul className="mt-2 flex flex-col gap-2">
          {stop.bins.map((b) => (
            <li key={b.id} className="flex items-center justify-between rounded-2xl bg-sunken px-4 py-3">
              <span>
                <span className="block font-semibold">{b.code}</span>
                <span className="text-[13px] text-ink-2">
                  {b.size} · {b.waste_type}
                </span>
                <span className="mt-1 block empty:hidden">
                  <FixChip targetId={b.id} />
                </span>
              </span>
              {b.label_delivered === false ? <Chip tone="warn">Label not up yet</Chip> : b.qr_code && <Chip tone="brand">{b.qr_code}</Chip>}
            </li>
          ))}
        </ul>
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}&travelmode=walking`} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand">
          Directions in Google Maps <ExternalLink className="size-4" />
        </a>
        <div className="mt-5 flex flex-col gap-2.5">
          <Button onClick={() => onScan(stop)}>
            <ScanLine className="size-5" /> Scan QR
          </Button>
          {stop.status === 'pending' && noLabel.length > 0 && (
            <Button variant="ghost" onClick={logWithoutLabel}>
              Log without label (label not up yet)
            </Button>
          )}
          {stop.status === 'pending' && (
            <Button variant="ghost" onClick={() => setSkip(true)}>
              <CircleSlash className="size-5" /> Couldn’t collect or blocked
            </Button>
          )}
          <Button variant="link" className="w-full" onClick={() => setFixing(true)}>
            Address or bin details wrong? Report a mistake
          </Button>
        </div>
      </Sheet>
      <FixHouseholdSheet stop={stop} open={fixing} onClose={() => setFixing(false)} onSaved={(m) => (setFixing(false), onSaved(m))} />
      {stop.bins.length > 0 && <SkipSheet open={skip} onClose={() => setSkip(false)} bins={stop.bins} house={h} fix={fix} onSaved={(m) => (setSkip(false), onSaved(m))} />}
    </>
  )
}
