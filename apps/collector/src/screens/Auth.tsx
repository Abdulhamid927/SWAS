/* Sign-in screens: welcome (first time) or welcome back, get started, email (or sign-up form), check your email, enter the code, verifying.
   - Log in: type your email, then the 6-digit code sent to it.
   - Create an account: name, phone and your own email, then the code to confirm the email.
     The account then waits until an admin approves it; after that they log in like everyone else. */
import { useEffect, useRef, useState } from 'react'
import { Mail, Check, Loader2, Inbox, User, Phone, Hourglass } from 'lucide-react'
import { ApiError, requestCode, session, signUp, verifyCode } from '../api'
import { BackBar, Button, ErrorNote, Screen, Title, cx } from '../ui'
import { codeFrom } from '../code'
import { Start, Welcome, WelcomeBack } from './Onboarding'
import { markDailySeen } from '../daily'
import { todayAbuja } from '../store'

type Mode = 'create' | 'login'
type Step = { s: 'welcome' } | { s: 'start' } | { s: 'back' } | { s: 'email'; mode: Mode; email?: string } | { s: 'sent'; mode: Mode; email: string; resendAt: number } | { s: 'code'; mode: Mode; email: string; resendAt: number; error?: string } | { s: 'verify'; mode: Mode; email: string; code: string; resendAt: number } | { s: 'pending'; email: string; name?: string }

export const SEEN = 'swas.welcomed'
export const seen = () => {
  try {
    return localStorage.getItem(SEEN) === '1'
  } catch {
    return false
  }
}

export function AuthFlow() {
  const [step, setStep] = useState<Step>(seen() ? { s: 'back' } : { s: 'welcome' })
  // Phone back button / swipe goes back a screen instead of leaving the app
  const stack = useRef<Step[]>([])
  const go = (next: Step) => {
    stack.current.push(step)
    history.pushState(null, '')
    setStep(next)
  }
  const back = () => history.back()
  useEffect(() => {
    const onPop = () => {
      const prev = stack.current.pop()
      if (prev) setStep(prev.s === 'verify' ? { ...prev, s: 'code' } : prev)
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  switch (step.s) {
    case 'welcome':
      return (
        <Welcome
          onDone={() => {
            try {
              localStorage.setItem(SEEN, '1')
            } catch {
              /* fine */
            }
            // The welcome pages count as today's daily pages too (no double screens on day one)
            markDailySeen(todayAbuja())
            go({ s: 'start' })
          }}
        />
      )
    case 'start':
      return <Start onPick={(mode) => go({ s: 'email', mode })} />
    case 'back':
      return <WelcomeBack onPick={(mode) => go({ s: 'email', mode })} />
    case 'email':
      return (
        <EmailStep
          key={step.mode}
          mode={step.mode}
          email={step.email}
          onBack={back}
          onSwitch={(mode, email) => setStep({ s: 'email', mode, email })}
          onPending={(email) => go({ s: 'pending', email })}
          onSent={(email, resendIn, mode) => go({ s: 'sent', mode, email, resendAt: Date.now() + resendIn * 1000 })}
        />
      )
    case 'pending':
      return (
        <Pending
          {...step}
          onLogin={() => {
            stack.current = stack.current.filter((x) => x.s === 'welcome' || x.s === 'start')
            setStep({ s: 'email', mode: 'login', email: step.email })
          }}
        />
      )
    case 'sent':
      return <Sent email={step.email} onBack={back} onNext={() => go({ ...step, s: 'code' })} />
    case 'code':
      return (
        <CodeStep
          {...step}
          onBack={back}
          onChangeEmail={() => {
            // Back to the email screen, dropping the code screens from history
            stack.current = stack.current.filter((x) => x.s === 'welcome' || x.s === 'start')
            setStep({ s: 'email', mode: step.mode, email: step.email })
          }}
          onResent={(resendIn) => setStep({ ...step, resendAt: Date.now() + resendIn * 1000, error: undefined })}
          onCode={(code) => setStep({ s: 'verify', mode: step.mode, email: step.email, code, resendAt: step.resendAt })}
        />
      )
    case 'verify':
      return (
        <Verifying
          {...step}
          onPending={(name) => {
            stack.current = stack.current.filter((x) => x.s === 'welcome' || x.s === 'start')
            setStep({ s: 'pending', email: step.email, name })
          }}
          onFail={(error) => setStep({ s: 'code', mode: step.mode, email: step.email, resendAt: step.resendAt, error })}
        />
      )
  }
}

/* ---------------- 3. Email (log in) or sign-up form (create an account) ---------------- */
const fieldCls = (bad: boolean) => cx('h-14 w-full rounded-full border bg-canvas pr-4 pl-12 text-[16px] outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/15', bad ? 'border-bad' : 'border-transparent')

function Field({ label, icon: Icon, children }: { label: string; icon: typeof Mail; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="px-1 text-[13px] font-semibold text-ink-2">{label}</span>
      <span className="relative">
        <Icon className="pointer-events-none absolute inset-y-0 left-4 my-auto size-5 text-ink-3" />
        {children}
      </span>
    </label>
  )
}

function EmailStep({ mode, email: initial = '', onBack, onSent, onSwitch, onPending }: { mode: Mode; email?: string; onBack: () => void; onSent: (email: string, resendIn: number, mode: Mode) => void; onSwitch: (mode: Mode, email: string) => void; onPending: (email: string) => void }) {
  const create = mode === 'create'
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<{ msg: string; code?: string } | null>(null)
  const okEmail = /^\S+@\S+\.\S+$/.test(email.trim())
  const okName = name.trim().length >= 2
  const okPhone = phone.replace(/\D/g, '').length >= 7
  const valid = okEmail && (!create || (okName && okPhone))
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setErr(null)
    const address = email.trim().toLowerCase()
    try {
      const r = create ? await signUp({ name: name.trim(), phone: phone.trim(), email: address }) : await requestCode(address)
      // Logging in after signing up but before confirming the email: it's still the confirm-email step
      onSent(address, r.resendInSeconds, r.purpose === 'verify' ? 'create' : 'login')
    } catch (x) {
      const a = x as ApiError
      // A code went out less than a minute ago: carry on and use that one
      if (a.code === 'wait') onSent(address, a.retryAfter ?? 60, mode)
      else if (a.code === 'pending') onPending(address)
      else setErr({ msg: a.message, code: a.code })
      setBusy(false)
    }
  }
  const clear = () => setErr(null)
  return (
    <Screen>
      <div className="flex items-center gap-3">
        <BackBar onBack={onBack} />
        {create && (
          <span className="flex flex-1 items-center gap-3" aria-label="Step 1 of 3">
            <span className="flex flex-1 gap-1.5">
              <i className="h-[5px] flex-1 rounded-full bg-brand" />
              <i className="h-[5px] flex-1 rounded-full bg-line" />
              <i className="h-[5px] flex-1 rounded-full bg-line" />
            </span>
            <span className="text-[12px] font-bold text-ink-3">1 of 3</span>
          </span>
        )}
      </div>
      <form onSubmit={send} className="flex flex-1 flex-col md:flex-none">
        <h1 className="mt-4 text-[30px] leading-[1.1] font-medium tracking-[-0.03em]">
          {create ? 'Join the team.' : 'Welcome back.'}
          <span className="block text-ink-3">{create ? 'Start collecting.' : 'Log in to your round.'}</span>
        </h1>
        <div className="mt-6 flex flex-col gap-4 rounded-[22px] bg-surface p-3.5">
          {create && (
            <>
              <Field label="Full name" icon={User}>
                <input autoComplete="name" autoFocus value={name} onChange={(e) => (setName(e.target.value), clear())} placeholder="e.g. Amina Bello" className={fieldCls(false)} maxLength={100} />
              </Field>
              <Field label="Phone number" icon={Phone}>
                <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => (setPhone(e.target.value), clear())} placeholder="e.g. 0803 123 4567" className={fieldCls(false)} maxLength={20} />
              </Field>
            </>
          )}
          <Field label="Email" icon={Mail}>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus={!create}
              value={email}
              onChange={(e) => (setEmail(e.target.value), clear())}
              placeholder="you@example.com"
              className={fieldCls(!!err)}
            />
          </Field>
        </div>
        <p className="mt-3 px-1 text-[13px] leading-relaxed text-ink-2">{create ? 'We’ll email a 6-digit code to confirm it. Then an admin approves your account.' : 'We’ll email you a 6-digit code.'}</p>
        <ErrorNote>{err?.msg}</ErrorNote>
        {(err?.code === 'exists' || err?.code === 'not_on_team') && (
          <p className="mt-1 text-[14px]">
            <Button variant="link" type="button" onClick={() => onSwitch(err.code === 'exists' ? 'login' : 'create', email)}>
              {err.code === 'exists' ? 'Log in instead' : 'Create an account'}
            </Button>
          </p>
        )}
        <div className="mt-auto flex flex-col gap-2 pt-8">
          <Button type="submit" disabled={!valid || busy}>
            {busy ? (
              <>
                <Loader2 className="size-5 animate-spin" /> Sending code…
              </>
            ) : create ? (
              'Create account'
            ) : (
              'Send code'
            )}
          </Button>
          <p className="flex items-center justify-center text-[14px] text-ink-2">
            {create ? 'Already have an account?' : 'New to SWAS?'}
            <Button variant="link" type="button" onClick={() => onSwitch(create ? 'login' : 'create', email)}>
              {create ? 'Log in' : 'Create an account'}
            </Button>
          </p>
        </div>
      </form>
    </Screen>
  )
}

/* ---------------- 4. Check your email ---------------- */
function Sent({ email, onBack, onNext }: { email: string; onBack: () => void; onNext: () => void }) {
  return (
    <Screen>
      <BackBar onBack={onBack} />
      <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
        <span className="swas-pop grid size-24 place-items-center rounded-[28px] bg-brand-50 text-brand">
          <Inbox className="size-11" strokeWidth={1.6} />
        </span>
        <h1 className="mt-7 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">Check your email</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">We sent a 6-digit code to</p>
        <p className="mt-1 max-w-full rounded-full bg-sunken px-4 py-1.5 text-[15px] font-semibold break-all">{email}</p>
        <p className="mt-5 max-w-[320px] text-[14px] leading-relaxed text-ink-2">It can take a minute. If you can’t see it, look in your spam or junk folder.</p>
      </div>
      <Button onClick={onNext}>Enter the code</Button>
    </Screen>
  )
}

/* ---------------- 5. Enter the code ---------------- */
function CodeStep({ email, resendAt, error, onBack, onChangeEmail, onResent, onCode }: { email: string; resendAt: number; error?: string; onBack: () => void; onChangeEmail: () => void; onResent: (resendIn: number) => void; onCode: (code: string) => void }) {
  const [code, setCode] = useState('')
  const [now, setNow] = useState(Date.now())
  const [note, setNote] = useState<string | null>(null)
  const [resending, setResending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const left = Math.max(0, Math.ceil((resendAt - now) / 1000))
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  const submit = (c = code) => {
    if (c.length === 6) onCode(c)
  }
  const resend = async () => {
    setResending(true)
    setNote(null)
    try {
      const r = await requestCode(email)
      setCode('')
      onResent(r.resendInSeconds)
      setNote('New code sent. Only the newest code works.')
    } catch (x) {
      const a = x as ApiError
      if (a.code === 'wait') onResent(a.retryAfter ?? 60)
      else setNote(a.message)
    }
    setResending(false)
    input.current?.focus()
  }
  return (
    <Screen>
      <BackBar onBack={onBack} />
      <Title
        sub={
          <>
            Type the 6-digit code we sent to <b className="font-semibold break-all text-ink">{email}</b>
          </>
        }
      >
        Enter your code
      </Title>
      {/* One real input (so phones can paste or auto-fill the code from the email), drawn as 6 boxes */}
      <label className="relative mt-8 block" onClick={() => input.current?.focus()}>
        <span className="sr-only">6-digit code</span>
        <input
          ref={input}
          value={code}
          onChange={(e) => {
            const v = codeFrom(e.target.value)
            setCode(v)
            if (v.length === 6) submit(v)
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          autoFocus
          className="absolute inset-0 z-10 size-full cursor-text opacity-0"
          aria-invalid={!!error}
        />
        <span className="grid grid-cols-6 gap-2" aria-hidden>
          {Array.from({ length: 6 }, (_, i) => {
            const active = i === Math.min(code.length, 5)
            return (
              <span key={i} className={cx('grid h-16 place-items-center rounded-2xl border bg-surface text-[26px] font-semibold tabular-nums transition-colors', error && !code ? 'border-bad bg-bad-50' : active ? 'border-brand ring-2 ring-brand/15' : code[i] ? 'border-ink-3' : 'border-line')}>
                {code[i] ?? (active ? <span className="h-7 w-0.5 animate-pulse rounded bg-brand" /> : '')}
              </span>
            )
          })}
        </span>
      </label>
      <ErrorNote>{!code && error}</ErrorNote>
      <div className="mt-5 flex flex-col items-center gap-1 text-center text-[14px] text-ink-2">
        {left > 0 ? (
          <p className="h-11 leading-[44px]">
            Didn’t get it? Resend in <b className="tabular-nums text-ink">{left}s</b>
          </p>
        ) : (
          <p className="flex items-center">
            Didn’t get it?
            <Button variant="link" onClick={resend} disabled={resending}>
              {resending ? 'Sending…' : 'Resend code'}
            </Button>
          </p>
        )}
        {note && <p className="text-[13px] font-medium text-brand">{note}</p>}
        <p className="flex items-center">
          Wrong email?
          <Button variant="link" onClick={onChangeEmail}>
            Change email
          </Button>
        </p>
      </div>
      <div className="mt-auto pt-8">
        <Button disabled={code.length < 6} onClick={() => submit()}>
          Continue
        </Button>
      </div>
    </Screen>
  )
}

/* ---------------- 6. Verifying ---------------- */
const CHECKS = { login: ['Checking the code', 'Matching it to your account', 'Almost there'], create: ['Checking the code', 'Confirming your email', 'Sending your sign-up to the admin'] }

function Verifying({ mode, email, code, onFail, onPending }: { mode: Mode; email: string; code: string; onFail: (error: string) => void; onPending: (name: string) => void }) {
  const [done, setDone] = useState(0)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    // Show each step for a moment so it reads, but never hold up a fast answer for long
    const tick = (n: number) => new Promise((r) => setTimeout(() => (setDone(n), r(null)), 550))
    const result = verifyCode(email, code)
    ;(async () => {
      await tick(1)
      try {
        const r = await result
        await tick(2)
        await tick(3)
        await new Promise((r) => setTimeout(r, 350))
        if (r.pending) onPending(r.name)
        else session.set(r)
      } catch (x) {
        const a = x as ApiError
        // Confirmed earlier (e.g. on another phone): it's just waiting for the admin
        if (a.code === 'pending') onPending('')
        else onFail(a.message)
      }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <span className="grid size-24 place-items-center rounded-full bg-brand-50">
          {done >= 3 ? <Check className="swas-pop size-11 text-brand" strokeWidth={2.4} /> : <Loader2 className="size-10 animate-spin text-brand" />}
        </span>
        <h1 className="mt-7 text-[28px] font-semibold tracking-[-0.03em]">{mode === 'create' ? 'Confirming your email' : 'Verifying your code'}</h1>
        <ul className="mt-7 flex w-full max-w-[300px] flex-col gap-3 text-left">
          {CHECKS[mode].map((c, i) => (
            <li key={c} className={cx('flex items-center gap-3 text-[15px] transition-colors', i < done ? 'text-ink' : i === done ? 'text-ink-2' : 'text-ink-3')}>
              <span className={cx('grid size-7 shrink-0 place-items-center rounded-full transition-colors', i < done ? 'bg-brand text-white' : 'border border-line')}>
                {i < done ? <Check className="swas-pop size-4" strokeWidth={3} /> : i === done ? <Loader2 className="size-3.5 animate-spin text-ink-3" /> : null}
              </span>
              {c}
            </li>
          ))}
        </ul>
        <p className="mt-8 text-[14px] text-ink-2">Hang tight, this only takes a moment.</p>
      </div>
    </Screen>
  )
}

/* ---------------- 7. Waiting for an admin (new sign-ups) ---------------- */
function Pending({ email, name, onLogin }: { email: string; name?: string; onLogin: () => void }) {
  const first = name?.split(/\s+/)[0]
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
        <span className="swas-pop grid size-24 place-items-center rounded-[28px] bg-accent-50 text-accent-dark">
          <Hourglass className="size-11" strokeWidth={1.6} />
        </span>
        <h1 className="mt-7 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">{first ? `Thanks, ${first}` : 'Waiting for approval'}</h1>
        <p className="mt-3 max-w-[330px] text-[15px] leading-relaxed text-ink-2">Your email is confirmed. An admin at Urbanice Firm Ltd. now needs to approve your account.</p>
        <p className="mt-4 max-w-full rounded-full bg-sunken px-4 py-1.5 text-[15px] font-semibold break-all">{email}</p>
        <p className="mt-4 max-w-[330px] text-[14px] leading-relaxed text-ink-2">We’ll email you when it’s approved. Then come back and log in with this email.</p>
      </div>
      <Button onClick={onLogin}>I’ve been approved, log in</Button>
    </Screen>
  )
}
