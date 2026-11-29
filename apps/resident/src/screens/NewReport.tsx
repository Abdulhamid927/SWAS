/* Report a problem, dispute a pickup ("This didn't happen") or report a missed pickup. The type comes from the address when it is prefilled. */
import { useRef, useState } from 'react'
import { ArrowLeft, Camera, CheckCircle2, Loader2, LocateFixed, X } from 'lucide-react'
import { res, type ApiError } from '../api'
import { shrinkPhoto } from '../photo'
import { go, type Route } from '../route'
import { Button, ErrorNote, cx } from '../ui'
import { useLoad } from '../load'
import type { Me } from '../types'
import { NOTE_REQUIRED, REPORT_KINDS, longDay } from '../words'

type Prefill = Extract<Route, { page: 'new-report' }>

/** A fresh id for this report. Kept for retries, so a second tap never makes a second report. */
function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const fieldCls = 'w-full rounded-2xl border border-line bg-surface px-4 text-[16px] outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:ring-2 focus:ring-brand/15'

export function NewReport({ prefill }: { prefill: Prefill }) {
  const dispute = prefill.kind === 'Disputed pickup' && !!prefill.scanId
  const missedDay = prefill.kind === 'Missed pickup' && !!prefill.missedDate
  const fixed = dispute || missedDay
  const startKind = fixed ? prefill.kind! : REPORT_KINDS.some((k) => k.kind === prefill.kind) ? prefill.kind! : ''
  const [kind, setKind] = useState(startKind)
  const [note, setNote] = useState('')
  const [binId, setBinId] = useState(prefill.binId ?? '')
  const [where, setWhere] = useState<{ lat: number; lng: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const [locNote, setLocNote] = useState('')
  const [photo, setPhoto] = useState<{ blob: Blob; name: string } | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const id = useRef(newId())
  // Set the moment Send is tapped, before the screen redraws, so a quick double tap sends once
  const sending = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  // Bins are only needed for the open form, not for a dispute or a missed day
  const { data: me } = useLoad<Me>('/me')

  const needNote = NOTE_REQUIRED.includes(kind)
  const valid = !!kind && (!needNote || note.trim().length >= 3) && !photoBusy

  const pickPhoto = async (file?: File) => {
    if (!file) return
    setError('')
    setPhotoBusy(true)
    try {
      setPhoto({ blob: await shrinkPhoto(file), name: file.name })
    } catch {
      // For example a HEIC photo the browser cannot open
      setError('That photo can’t be used. Please choose a JPEG or PNG photo.')
    }
    setPhotoBusy(false)
    if (input.current) input.current.value = ''
  }

  const useMyLocation = () => {
    setLocNote('')
    if (!('geolocation' in navigator)) return setLocNote('This phone can’t share its location. The report will use your home.')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setWhere({ lat: p.coords.latitude, lng: p.coords.longitude })
        setLocating(false)
      },
      () => {
        setLocNote('We couldn’t find your location. The report will use your home.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    )
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy || sending.current) return
    sending.current = true
    setBusy(true)
    setError('')
    const form = new FormData()
    form.set('id', id.current)
    form.set('kind', kind)
    form.set('note', note.trim())
    if (dispute) form.set('scanId', prefill.scanId!)
    if (missedDay) form.set('missedDate', prefill.missedDate!)
    if (!fixed && binId) form.set('binId', binId)
    if (!fixed && where) {
      form.set('lat', String(where.lat))
      form.set('lng', String(where.lng))
    }
    if (photo) form.set('file', photo.blob, 'photo.jpg')
    try {
      await res('/reports', { form })
      setSent(true)
    } catch (x) {
      const a = x as ApiError
      // Nothing is lost when there is no network: the same report can be sent again
      // No household: the app shows the "home isn't set up" screen on its own, so there is nothing more to say here
      setError(a.offline ? `${a.message} Your report is still here. Tap Send again when you are back online.` : a.message)
      sending.current = false
      setBusy(false)
    }
  }

  // On a computer the form (and the thank-you) sits in a centred white card
  if (sent)
    return (
      <div className="flex flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[640px] lg:flex-none lg:rounded-[var(--radius-card)] lg:bg-surface lg:p-8">
      <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
        <span className="swas-pop grid size-24 place-items-center rounded-[28px] bg-good-50 text-good">
          <CheckCircle2 className="size-11" strokeWidth={1.6} />
        </span>
        <h1 className="mt-7 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">Sent to the office</h1>
        <p className="mt-3 max-w-[320px] text-[15px] leading-relaxed text-ink-2">Thank you. We’ll show their reply under Reports.</p>
        <Button className="mt-8" onClick={() => go({ page: 'reports' })}>
          See my reports
        </Button>
        <Button variant="link" className="mt-1" onClick={() => go({ page: 'home' })}>
          Back to Home
        </Button>
      </div>
      </div>
    )

  const heading = dispute ? 'This didn’t happen' : missedDay ? 'Report missed pickup' : 'Report a problem'
  return (
    <div className="flex flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[640px] lg:flex-none lg:rounded-[var(--radius-card)] lg:bg-surface lg:p-8">
      <div className="-ml-2 flex h-12 items-center lg:-mt-4">
        <button type="button" onClick={() => history.back()} aria-label="Back" className="grid size-11 place-items-center rounded-full hover:bg-sunken">
          <ArrowLeft className="size-5" />
        </button>
      </div>
      <form onSubmit={send} className="flex flex-1 flex-col">
        <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">{heading}</h1>
        {dispute && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">Tell us if the pickup was logged as collected but your bin was not emptied. The office will look into it.</p>}
        {missedDay && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">Your bins were not collected on {longDay(prefill.missedDate!)}.</p>}

        <div className="mt-6 flex flex-col gap-5">
          {!fixed && (
            <label className="flex flex-col gap-2">
              <span className="text-[14px] font-semibold">What is it about?</span>
              <select value={kind} onChange={(e) => setKind(e.target.value)} className={cx(fieldCls, 'h-14')}>
                <option value="" disabled>
                  Choose one
                </option>
                {REPORT_KINDS.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {k.words}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-2">
            <span className="text-[14px] font-semibold">{needNote ? 'Tell us what happened' : 'Note (optional)'}</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={1000} className={cx(fieldCls, 'py-3')} placeholder={needNote ? 'A few words are enough' : ''} />
          </label>

          {!fixed && me && me.bins.length > 0 && (
            <label className="flex flex-col gap-2">
              <span className="text-[14px] font-semibold">Which bin? (optional)</span>
              <select value={binId} onChange={(e) => setBinId(e.target.value)} className={cx(fieldCls, 'h-14')}>
                <option value="">Not about one bin</option>
                {me.bins.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.wasteType}, {b.size}
                  </option>
                ))}
              </select>
            </label>
          )}

          {!fixed && (
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-semibold">Where is it?</span>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setWhere(null)} aria-pressed={!where} className={cx('h-12 rounded-2xl border px-2 text-[14px] font-semibold', !where ? 'border-brand bg-brand-50 text-brand' : 'border-line bg-surface text-ink-2')}>
                  At my home
                </button>
                <button type="button" onClick={useMyLocation} aria-pressed={!!where} disabled={locating} className={cx('flex h-12 items-center justify-center gap-1.5 rounded-2xl border px-2 text-[14px] font-semibold', where ? 'border-brand bg-brand-50 text-brand' : 'border-line bg-surface text-ink-2')}>
                  {locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" />} Use my location
                </button>
              </div>
              {where && <p className="text-[13px] text-ink-2">The report will use where you are now.</p>}
              {locNote && <p className="text-[13px] font-medium text-warn">{locNote}</p>}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-[14px] font-semibold">Photo (optional)</span>
            <input ref={input} type="file" accept="image/*" className="sr-only" id="photo" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
            {photo ? (
              <div className="flex items-center gap-3 rounded-2xl bg-surface p-3 lg:bg-sunken">
                <Camera className="size-5 shrink-0 text-brand" />
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{photo.name}</span>
                <span className="shrink-0 text-[12px] text-ink-2">{Math.round(photo.blob.size / 1000)} KB</span>
                <button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-sunken">
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <label htmlFor="photo" className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-full border border-line bg-surface text-[15px] font-semibold">
                {photoBusy ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />} {photoBusy ? 'Getting the photo ready…' : 'Add a photo'}
              </label>
            )}
          </div>
        </div>

        <ErrorNote>{error}</ErrorNote>

        <div className="mt-auto pt-8 pb-2 lg:pb-0">
          <Button type="submit" disabled={!valid || busy}>
            {busy ? (
              <>
                <Loader2 className="size-5 animate-spin" /> Sending…
              </>
            ) : (
              'Send'
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
