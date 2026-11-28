/* Sign in: type your email, then the 6-digit code sent to it. */
import { useState } from 'react'
import { Loader2, Mail } from 'lucide-react'
import { ApiError, requestCode } from '../api'
import { carry, go } from '../route'
import { Button, ErrorNote, Logo, Screen, Title, cx } from '../ui'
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
    <Screen>
      <form onSubmit={send} className="flex flex-1 flex-col">
        <div className="mt-6 flex items-center gap-2.5">
          <Logo size={36} />
          <span className="text-[17px] font-semibold tracking-[-0.02em]">SWAS</span>
        </div>
        <Title sub="Enter your email and we’ll send you a 6-digit code.">Sign in</Title>
        <label className="mt-8 flex flex-col gap-2">
          <span className="text-[14px] font-semibold">Email</span>
          <span className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-3" />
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
              className={cx('h-14 w-full rounded-2xl border bg-surface pr-4 pl-12 text-[16px] outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:ring-2 focus:ring-brand/15', err ? 'border-bad' : 'border-line')}
            />
          </span>
        </label>
        <ErrorNote>{err?.message}</ErrorNote>
        {offerSignUp && (
          <p className="mt-1">
            <Button variant="link" type="button" onClick={signUp}>
              Sign up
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
              'Send code'
            )}
          </Button>
          <p className="flex flex-wrap items-center justify-center text-[14px] text-ink-2">
            New to SWAS?
            <Button variant="link" type="button" onClick={signUp}>
              Sign up
            </Button>
          </p>
        </div>
      </form>
    </Screen>
  )
}
