/* Sign in: type your email, then the 6-digit code sent to it. */
import { useState } from 'react'
import { Loader2, Mail } from 'lucide-react'
import { ApiError, requestCode } from '../api'
import { carry, go } from '../route'
import { Button, ErrorNote, cx } from '../ui'
import { AuthFrame, BigTitle, DrawnTick, FloatCard, GoButton, HELP, authField } from '../AuthFrame'
import { CodeStep } from './Code'
import { Waiting } from './Waiting'

type Step = { s: 'email' } | { s: 'code'; email: string; resendIn: number } | { s: 'waiting'; email: string; name: string }

export function SignIn() {
  const [step, setStep] = useState<Step>({ s: 'email' })
  if (step.s === 'code') return <CodeStep email={step.email} resendIn={step.resendIn} onBack={() => setStep({ s: 'email' })} onChangeEmail={() => setStep({ s: 'email' })} onPending={(name) => setStep({ s: 'waiting', email: step.email, name })} />
  if (step.s === 'waiting') return <Waiting email={step.email} name={step.name} onSignIn={() => setStep({ s: 'email' })} />
  return <EmailStep onSent={(email, resendIn) => setStep({ s: 'code', email, resendIn })} />
}

function EmailStep({ onSent }: { onSent: (email: string, resendIn: number) => void }) {
  const [email, setEmail] = useState(carry.email)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const valid = /^\S+@\S+\.\S+$/.test(email.trim())

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setErr(null)
    const address = email.trim().toLowerCase()
    try {
      const r = await requestCode(address)
      onSent(address, r.resendInSeconds)
    } catch (x) {
      const a = x as ApiError
      // A code went out less than a minute ago: carry on and use that one
      if (a.code === 'wait') onSent(address, a.retryAfter ?? 60)
      else setErr(a)
      setBusy(false)
    }
  }

  const signUp = () => {
    carry.email = email.trim()
    go({ page: 'sign-up' })
  }
  // The server says what is wrong: no account, or a sign-up that was not approved. Either way, signing up (again) is the way on.
  const offerSignUp = err?.code === 'not_found' || err?.code === 'rejected'

  return (
    <AuthFrame
      photo="porch"
      focus="60% 40%"
      cardAt="top-right"
      card={<FloatCard icon={<DrawnTick />} label="SWAS" when="7:42 am" title="Bin SW-0412 collected" text="12 Palm Close, scanned at your gate" />}
      caption="Every pickup at your gate, on your phone."
      captionSub="Signing in is free. No password, just a code by email."
      top={
        <span className="text-[14px] text-ink-2">
          New here?{' '}
          <button type="button" onClick={signUp} className="h-11 font-semibold text-brand underline-offset-4 hover:underline">
            Sign up
          </button>
        </span>
      }
      foot={HELP}
    >
      <form onSubmit={send} className="swas-screen flex flex-col">
        <BigTitle sub="See every pickup.">Welcome back.</BigTitle>
        <p className="mt-4 text-[16px] leading-relaxed text-ink-2">Type the email you signed up with. We’ll send you a 6-digit code, no password needed.</p>
        <label className="mt-8 flex flex-col gap-2">
          <span className="text-[14px] font-semibold">Email</span>
          <span className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-[18px] size-5 -translate-y-1/2 text-ink-3" />
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={email}
              onChange={(e) => (setEmail(e.target.value), setErr(null))}
              placeholder="you@example.com"
              className={cx(authField(!!err), 'pl-12')}
            />
          </span>
        </label>
        <ErrorNote>{err?.message}</ErrorNote>
        {offerSignUp && (
          <p className="mt-1">
            <Button variant="link" type="button" onClick={signUp}>
              Sign up instead
            </Button>
          </p>
        )}
        <GoButton type="submit" disabled={!valid || busy} className="mt-6">
          {busy ? (
            <>
              <Loader2 className="size-5 animate-spin" /> Sending code…
            </>
          ) : (
            'Send my code'
          )}
        </GoButton>
        <p className="mt-4 text-center text-[13px] text-ink-3">The code works for 10 minutes. Only the newest one works.</p>
      </form>
    </AuthFrame>
  )
}
