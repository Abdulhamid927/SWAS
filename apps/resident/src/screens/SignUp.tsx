/* Sign up: first the choice (a household or a resident on an estate), then three short steps (signup.ts):
   about you, your home on a map, your bins and consent.
   Then the code step, then Waiting. One form; the request sent to the server is the same as before. */
import { useState } from 'react'
import { ArrowLeft, Building2, Home as HomeIcon, Loader2, LocateFixed, MapPin, Plus, QrCode, X } from 'lucide-react'
import { ApiError, signUp, type Pending, type SignUpBody } from '../api'
import { PinMap, type Pin } from '../PinMap'
import { carry, go } from '../route'
import { Button, ErrorNote, cx } from '../ui'
import { AuthFrame, BigTitle, FloatCard, GoButton, HELP, authField, type Photo } from '../AuthFrame'
import { CONSENT, partReady, type Kind, type Part } from '../signup'
import { CodeStep } from './Code'
import { Waiting } from './Waiting'

const WASTE = ['General', 'Recyclable', 'Organic']
const SIZES = ['120 L', '240 L', '1,100 L']
const MAX_BINS = 6

type Step = { s: 'form' } | { s: 'code'; email: string; resendIn: number } | ({ s: 'waiting'; email: string } & Pending)

export function SignUp() {
  const [step, setStep] = useState<Step>({ s: 'form' })
  if (step.s === 'code') return <CodeStep email={step.email} resendIn={step.resendIn} onChangeEmail={() => setStep({ s: 'form' })} onPending={(p) => setStep({ s: 'waiting', email: step.email, ...p })} />
  if (step.s === 'waiting') return <Waiting email={step.email} who={step} onSignIn={() => go({ page: 'sign-in' })} />
  return <Form onSent={(email, resendIn) => setStep({ s: 'code', email, resendIn })} />
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[14px] font-semibold">{label}</span>
      {children}
      {hint && <span className="-mt-0.5 text-[13px] text-ink-2">{hint}</span>}
    </label>
  )
}

/** The photo, card and words for each step */
const LOOK: Record<Part, { photo: Photo; focus: string; title: string; sub: string; lead: string; caption: string }> = {
  1: { photo: 'gate', focus: '50% 40%', title: 'Join SWAS.', sub: 'It’s free.', lead: 'First, a little about you. We’ll email you a 6-digit code to confirm your email.', caption: 'Your bins, collected at your gate.' },
  2: { photo: 'estate', focus: '50% 50%', title: 'Your home.', sub: 'Where we collect.', lead: 'Your address, and a pin on the map at your gate.', caption: 'One pin, and the round knows where you are.' },
  3: { photo: 'label', focus: '50% 45%', title: 'Your bins.', sub: 'Then you’re done.', lead: 'Tell us which bins you have. The office checks your sign-up before your first pickup.', caption: 'Each bin gets a label. Each pickup gets a scan.' },
}
const CARD: Record<Part, React.ReactNode> = {
  1: <FloatCard icon={<HomeIcon className="size-5" />} tone="brand" label="Sign up" when="3 steps" title="You, your home, your bins" text="Free, anywhere in Abuja" />,
  2: <FloatCard icon={<MapPin className="size-5" />} tone="accent" label="Map" when="your home" title="Pinned at your gate" text="So the collector finds you first time" />,
  3: <FloatCard icon={<QrCode className="size-5" />} tone="ink" label="Label" when="each bin" title="SW-0412" text="Every bin gets its own code to scan" />,
}

/** The first screen: who is registering */
const CHOOSE = { photo: 'estate' as Photo, focus: '50% 50%', title: 'Join SWAS.', sub: 'It’s free.', lead: 'First, tell us who is registering.', caption: 'One address, many homes. Each one counted.' }
const CHOOSE_CARD = <FloatCard icon={<Building2 className="size-5" />} tone="brand" label="Sign up" when="your choice" title="Household or resident" text="Then 3 short steps" />
const KINDS: { kind: Kind; icon: typeof HomeIcon; title: string; text: string }[] = [
  { kind: 'household', icon: HomeIcon, title: 'A household', text: 'You own the home, or run a compound or small estate. Everyone there shares your bins. You can add flats or units later.' },
  { kind: 'resident', icon: Building2, title: 'A resident on an estate', text: 'You live on an estate that shares one address. You get your own bin.' },
]
/** Step 1's words depend on who is registering */
const PART1: Record<Kind, { title: string; sub: string; lead: string }> = {
  household: { title: 'The owner’s details.', sub: 'That’s you.', lead: 'Only the owner signs in. We’ll email you a 6-digit code to confirm your email.' },
  resident: { title: 'About you.', sub: 'Your own sign-in.', lead: 'A little about you. We’ll email you a 6-digit code to confirm your email.' },
}

const softBtn = 'inline-flex h-12 items-center justify-center gap-2 rounded-full bg-surface text-[15px] font-semibold text-ink hover:bg-sunken disabled:opacity-60'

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
  const [part, setPart] = useState<Part>(1)
  // Household or resident: picked on the first screen (chosen), changeable by going back to it
  const [kind, setKind] = useState<Kind | null>(null)
  const [chosen, setChosen] = useState(false)
  const [unit, setUnit] = useState('')

  const fields = { kind, unit, name, email, phone, address, pin: !!pin, bins: bins.length, consent }
  const ready = partReady(part, fields)
  const valid = partReady(3, fields)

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

  const toSignIn = () => {
    carry.email = email.trim()
    go({ page: 'sign-in' })
  }
  const next = () => {
    if (part < 3 && ready) {
      setPart((part + 1) as Part)
      window.scrollTo({ top: 0 })
    }
  }
  const back = () => {
    setErr(null)
    if (part > 1) setPart((part - 1) as Part)
    else setChosen(false)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    // Enter on steps 1 and 2 moves on instead of sending
    if (part < 3) return next()
    if (!valid || busy || !pin) return
    setBusy(true)
    setErr(null)
    const body: SignUpBody = {
      kind: kind ?? 'household',
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      address: address.trim(),
      lat: pin.lat,
      lng: pin.lng,
      bins,
      consent: true,
    }
    if (kind === 'resident') body.unit = unit.trim()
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

  const signInLink = (
    <span className="text-[14px] whitespace-nowrap text-ink-2">
      Already registered?{' '}
      <button type="button" onClick={toSignIn} className="h-11 font-semibold text-brand underline-offset-4 hover:underline">
        Sign in
      </button>
    </span>
  )

  if (!chosen)
    return (
      <AuthFrame photo={CHOOSE.photo} focus={CHOOSE.focus} card={CHOOSE_CARD} caption={CHOOSE.caption} top={signInLink} foot={HELP}>
        <form onSubmit={(e) => (e.preventDefault(), kind && setChosen(true))} className="swas-screen flex flex-col" noValidate>
          <BigTitle sub={CHOOSE.sub}>{CHOOSE.title}</BigTitle>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-2">{CHOOSE.lead}</p>
          <div role="radiogroup" aria-label="Who is registering" className="mt-8 flex flex-col gap-3">
            {KINDS.map(({ kind: k, icon: Icon, title, text }) => {
              const on = kind === k
              return (
                <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setKind(k)} className={cx('flex items-start gap-4 rounded-[20px] border-2 p-[18px] text-left transition-colors', on ? 'border-brand bg-brand-50' : 'border-transparent bg-surface hover:bg-sunken')}>
                  <span className={cx('grid size-11 shrink-0 place-items-center rounded-[14px]', on ? 'bg-brand text-white' : 'bg-sunken text-brand')}>
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold tracking-[-0.01em]">{title}</span>
                    <span className="mt-1 block text-[14px] leading-relaxed text-ink-2">{text}</span>
                  </span>
                  <span aria-hidden className={cx('mt-0.5 size-[22px] shrink-0 rounded-full', on ? 'border-[7px] border-brand' : 'border-2 border-line')} />
                </button>
              )
            })}
          </div>
          <div className="mt-8">
            <GoButton type="submit" disabled={!kind}>
              Continue
            </GoButton>
            <p className="mt-3 text-center text-[13px] text-ink-3">Then 3 short steps</p>
          </div>
        </form>
      </AuthFrame>
    )

  const L = part === 1 && kind ? { ...LOOK[1], ...PART1[kind] } : part === 2 && kind === 'resident' ? { ...LOOK[2], lead: 'The estate’s address, your house or flat, and a pin on the map at your gate.' } : LOOK[part]
  return (
    <AuthFrame
      photo={L.photo}
      focus={L.focus}
      cardAt={part === 2 ? 'middle-left' : 'top-right'}
      card={CARD[part]}
      caption={L.caption}
      top={signInLink}
      foot={HELP}
    >
      <form onSubmit={submit} className="flex flex-col" noValidate>
        {/* Where you are: three bars */}
        <div className="mb-7 flex items-center gap-3">
          <span className="flex flex-1 gap-1.5" aria-hidden>
            {([1, 2, 3] as const).map((n) => (
              <span key={n} className={cx('h-1.5 flex-1 rounded-full transition-colors', n <= part ? 'bg-accent' : 'bg-line')} />
            ))}
          </span>
          <span className="text-[13px] font-semibold text-ink-2">Step {part} of 3</span>
        </div>

        <div key={part} className="swas-screen flex flex-col">
          <BigTitle sub={L.sub}>{L.title}</BigTitle>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-2">{L.lead}</p>

          {part === 1 && (
            <div className="mt-8 flex flex-col gap-5">
              <Field label="Full name">
                <input autoFocus autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Amina Bello" className={authField()} maxLength={100} />
              </Field>
              <Field label="Email">
                <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={(e) => (setEmail(e.target.value), setErr(null))} placeholder="you@example.com" className={authField(!!err)} maxLength={200} />
              </Field>
              <Field label="Phone number">
                <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 0800 000 0001" className={authField()} maxLength={20} />
              </Field>
            </div>
          )}

          {part === 2 && (
            <div className="mt-8 flex flex-col gap-5">
              <Field label={kind === 'resident' ? 'The estate’s address' : 'Address'}>
                <input autoFocus autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={kind === 'resident' ? 'Estate name and street' : 'House number and street'} className={authField()} maxLength={200} />
              </Field>
              {kind === 'resident' && (
                <Field label="Your house or flat on the estate" hint="So the collector finds your bin.">
                  <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. Block C, Flat 4" className={authField()} maxLength={60} />
                </Field>
              )}
              <Field label="District or area (optional)">
                <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Kubwa" className={authField()} maxLength={100} />
              </Field>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-semibold">Where your home is</span>
                <PinMap pin={pin} onPin={(p) => setPin(p)} className="h-64 w-full overflow-hidden rounded-2xl" />
                <p className="text-[13px] text-ink-2">{pin ? 'Drag the pin to fine-tune it.' : 'Tap the map to drop a pin on your gate, or use your location.'}</p>
                <button type="button" onClick={useMyLocation} disabled={locating} className={softBtn}>
                  {locating ? <Loader2 className="size-5 animate-spin" /> : <LocateFixed className="size-5" />} {locating ? 'Finding you…' : 'Use my location'}
                </button>
                {locNote && <p className="text-[13px] font-medium text-warn">{locNote}</p>}
              </div>
              <Field label="Access note (optional)" hint="For example: blue gate, ring the bell.">
                <input value={note} onChange={(e) => setNote(e.target.value)} className={authField()} maxLength={200} />
              </Field>
            </div>
          )}

          {part === 3 && (
            <div className="mt-8 flex flex-col gap-4">
              {bins.map((b, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <div className="flex h-8 items-center justify-between">
                    <span className="text-[14px] font-semibold">Bin {i + 1}</span>
                    {bins.length > 1 && (
                      <button type="button" onClick={() => setBins(bins.filter((_, j) => j !== i))} aria-label={`Remove bin ${i + 1}`} className="-mr-2 grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface">
                        <X className="size-5" />
                      </button>
                    )}
                  </div>
                  {/* Two columns that can shrink, so the row fits a 320 px phone */}
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-2">
                    <label className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-[13px] font-semibold text-ink-2">Waste type</span>
                      <select value={b.wasteType} onChange={(e) => setBin(i, { wasteType: e.target.value })} className={cx(authField(), 'min-w-0 px-3')}>
                        {WASTE.map((w) => (
                          <option key={w}>{w}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-[13px] font-semibold text-ink-2">Size</span>
                      <select value={b.size} onChange={(e) => setBin(i, { size: e.target.value })} className={cx(authField(), 'min-w-0 px-3')}>
                        {SIZES.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ))}
              {bins.length < MAX_BINS && (
                <button type="button" className={softBtn} onClick={() => setBins([...bins, { wasteType: 'General', size: '240 L' }])}>
                  <Plus className="size-5" /> Add another bin
                </button>
              )}
              <label className="mt-2 flex items-start gap-3 rounded-2xl bg-surface p-4">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-brand" />
                <span className="text-[14px] leading-relaxed text-ink-2">{CONSENT}</span>
              </label>
            </div>
          )}
        </div>

        <ErrorNote>{err?.message}</ErrorNote>
        {(err?.code === 'exists' || err?.code === 'waiting') && (
          <p className="mt-1">
            <Button variant="link" type="button" onClick={toSignIn}>
              Sign in instead
            </Button>
          </p>
        )}

        <div className="mt-8 flex items-center gap-3">
          <button type="button" onClick={back} aria-label={part > 1 ? 'Back a step' : 'Back to household or resident'} className="grid size-[58px] shrink-0 place-items-center rounded-full bg-surface text-ink hover:bg-sunken">
            <ArrowLeft className="size-5" />
          </button>
          {part < 3 ? (
            <GoButton type="submit" disabled={!ready}>
              Next
            </GoButton>
          ) : (
            <GoButton type="submit" disabled={!valid || busy}>
              {busy ? (
                <>
                  <Loader2 className="size-5 animate-spin" /> Sending code…
                </>
              ) : (
                'Sign up and send my code'
              )}
            </GoButton>
          )}
        </div>
      </form>
    </AuthFrame>
  )
}
