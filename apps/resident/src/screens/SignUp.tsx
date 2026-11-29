/* Sign up: your details, your home on a map, your bins and consent. Then the code step, then Waiting. */
import { useState } from 'react'
import { Loader2, LocateFixed, Plus, X } from 'lucide-react'
import { ApiError, signUp, type SignUpBody } from '../api'
import { PinMap, type Pin } from '../PinMap'
import { carry, go } from '../route'
import { BackBar, Button, Card, ErrorNote, Screen, Title, cx } from '../ui'
import { CodeStep } from './Code'
import { Waiting } from './Waiting'

const WASTE = ['General', 'Recyclable', 'Organic']
const SIZES = ['120 L', '240 L', '1,100 L']
const MAX_BINS = 6
const CONSENT = 'I agree that AEPB and SWAS may keep my name, phone, email and address to run waste collection at my home. I can ask for them to be removed at any time.'

type Step = { s: 'form' } | { s: 'code'; email: string; resendIn: number } | { s: 'waiting'; email: string; name: string }

export function SignUp() {
  const [step, setStep] = useState<Step>({ s: 'form' })
  if (step.s === 'code') return <CodeStep email={step.email} resendIn={step.resendIn} onBack={() => setStep({ s: 'form' })} onChangeEmail={() => setStep({ s: 'form' })} onPending={(name) => setStep({ s: 'waiting', email: step.email, name })} />
  if (step.s === 'waiting') return <Waiting email={step.email} name={step.name} onSignIn={() => go({ page: 'sign-in' })} />
  return <Form onSent={(email, resendIn) => setStep({ s: 'code', email, resendIn })} />
}

const fieldCls = (bad = false) => cx('h-14 w-full rounded-2xl border bg-surface px-4 text-[16px] outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:ring-2 focus:ring-brand/15', bad ? 'border-bad' : 'border-line')

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[14px] font-semibold">{label}</span>
      {children}
      {hint && <span className="-mt-0.5 text-[13px] text-ink-2">{hint}</span>}
    </label>
  )
}

function Form({ onSent }: { onSent: (email: string, resendIn: number) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState(carry.email)
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [district, setDistrict] = useState('')
  const [pin, setPin] = useState<(Pin & { accuracy?: number }) | null>(null)
  const [locating, setLocating] = useState(false)
  const [locNote, setLocNote] = useState('')
  const [bins, setBins] = useState([{ wasteType: 'General', size: '240 L' }])
  const [note, setNote] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)

  const okEmail = /^\S+@\S+\.\S+$/.test(email.trim())
  const valid = name.trim().length >= 2 && okEmail && phone.replace(/\D/g, '').length >= 7 && address.trim().length >= 3 && !!pin && bins.length >= 1 && consent

  const useMyLocation = () => {
    setLocNote('')
    if (!('geolocation' in navigator)) return setLocNote('This phone can’t share its location. Tap the map instead.')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPin({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) })
        setLocating(false)
      },
      (e) => {
        setLocNote(e.code === e.PERMISSION_DENIED ? 'Location is switched off for this page. Tap the map to place the pin instead.' : 'We couldn’t find your location. Tap the map to place the pin instead.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    )
  }

  const setBin = (i: number, change: Partial<(typeof bins)[number]>) => setBins(bins.map((b, j) => (j === i ? { ...b, ...change } : b)))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy || !pin) return
    setBusy(true)
    setErr(null)
    const body: SignUpBody = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      address: address.trim(),
      lat: pin.lat,
      lng: pin.lng,
      bins,
      consent: true,
    }
    if (district.trim()) body.district = district.trim()
    if (note.trim()) body.accessNote = note.trim()
    // Only a pin that came from the phone's own location has an accuracy
    if (pin.accuracy !== undefined) body.accuracy = pin.accuracy
    try {
      const r = await signUp(body)
      onSent(body.email, r.resendInSeconds)
    } catch (x) {
      const a = x as ApiError
      // A code went out less than a minute ago: carry on and use that one
      if (a.code === 'wait') onSent(body.email, a.retryAfter ?? 60)
      else setErr(a)
      setBusy(false)
    }
  }

  const toSignIn = () => {
    carry.email = email.trim()
    go({ page: 'sign-in' })
  }

  return (
    <Screen wide>
      <BackBar onBack={toSignIn} label="Back to sign in" />
      <form onSubmit={submit} className="flex flex-1 flex-col">
        <Title sub="Tell us about your home. We’ll email you a 6-digit code to confirm your email, then the office checks your sign-up.">Sign up</Title>

        <Card className="mt-6 flex flex-col gap-5">
          <Field label="Full name">
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Amina Bello" className={fieldCls()} maxLength={100} />
          </Field>
          <Field label="Email">
            <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={(e) => (setEmail(e.target.value), setErr(null))} placeholder="you@example.com" className={fieldCls(!!err)} maxLength={200} />
          </Field>
          <Field label="Phone number">
            <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 0800 000 0001" className={fieldCls()} maxLength={20} />
          </Field>
        </Card>

        <Card className="mt-3 flex flex-col gap-5">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Your home</h2>
          <Field label="Address">
            <input autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House number and street" className={fieldCls()} maxLength={200} />
          </Field>
          <Field label="District or area (optional)">
            <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Garki" className={fieldCls()} maxLength={100} />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-[14px] font-semibold">Where your home is</span>
            <PinMap pin={pin} onPin={(p) => setPin(p)} className="h-64 w-full overflow-hidden rounded-2xl" />
            <p className="text-[13px] text-ink-2">{pin ? 'Drag the pin to fine-tune it.' : 'Tap the map to drop a pin on your home, or use your location.'}</p>
            <Button variant="ghost" type="button" onClick={useMyLocation} disabled={locating} className="h-12">
              {locating ? <Loader2 className="size-5 animate-spin" /> : <LocateFixed className="size-5" />} {locating ? 'Finding you…' : 'Use my location'}
            </Button>
            {locNote && <p className="text-[13px] font-medium text-warn">{locNote}</p>}
          </div>
          <Field label="Access note (optional)" hint="For example: blue gate, ring the bell.">
            <input value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls()} maxLength={200} />
          </Field>
        </Card>

        <Card className="mt-3 flex flex-col gap-4">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Your bins</h2>
          {bins.map((b, i) => (
            <div key={i} className="flex flex-col gap-2">
              <div className="flex h-8 items-center justify-between">
                <span className="text-[14px] font-semibold">Bin {i + 1}</span>
                {bins.length > 1 && (
                  <button type="button" onClick={() => setBins(bins.filter((_, j) => j !== i))} aria-label={`Remove bin ${i + 1}`} className="-mr-2 grid size-11 place-items-center rounded-full text-ink-2 hover:bg-sunken active:bg-line/60">
                    <X className="size-5" />
                  </button>
                )}
              </div>
              {/* Two columns that can shrink, so the row fits a 320 px phone */}
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-2">
                <label className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-ink-2">Waste type</span>
                  <select value={b.wasteType} onChange={(e) => setBin(i, { wasteType: e.target.value })} className={cx(fieldCls(), 'min-w-0 px-3')}>
                    {WASTE.map((w) => (
                      <option key={w}>{w}</option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-ink-2">Size</span>
                  <select value={b.size} onChange={(e) => setBin(i, { size: e.target.value })} className={cx(fieldCls(), 'min-w-0 px-3')}>
                    {SIZES.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          ))}
          {bins.length < MAX_BINS && (
            <Button variant="ghost" type="button" className="h-12" onClick={() => setBins([...bins, { wasteType: 'General', size: '240 L' }])}>
              <Plus className="size-5" /> Add another bin
            </Button>
          )}
        </Card>

        <label className="mt-4 flex items-start gap-3 rounded-[var(--radius-card)] bg-surface p-5">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-brand" />
          <span className="text-[14px] leading-relaxed text-ink-2">{CONSENT}</span>
        </label>

        <ErrorNote>{err?.message}</ErrorNote>
        {(err?.code === 'exists' || err?.code === 'waiting') && (
          <p className="mt-1">
            <Button variant="link" type="button" onClick={toSignIn}>
              Sign in instead
            </Button>
          </p>
        )}

        <div className="mt-auto flex flex-col gap-2 pt-8">
          <Button type="submit" disabled={!valid || busy}>
            {busy ? (
              <>
                <Loader2 className="size-5 animate-spin" /> Sending code…
              </>
            ) : (
              'Sign up'
            )}
          </Button>
          <p className="flex flex-wrap items-center justify-center text-[14px] text-ink-2">
            Already have an account?
            <Button variant="link" type="button" onClick={toSignIn}>
              Sign in
            </Button>
          </p>
        </div>
      </form>
    </Screen>
  )
}
