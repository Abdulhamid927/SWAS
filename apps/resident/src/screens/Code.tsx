/* Enter the 6-digit code from the email. Shared by sign-in and sign-up.
   One real input (so phones can paste or auto-fill the code), drawn as 6 boxes. */
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, Loader2, Mail } from 'lucide-react'
import { ApiError, requestCode, session, verifyCode } from '../api'
import { Button, ErrorNote, cx, maskEmail } from '../ui'
import { AuthFrame, BigTitle, FloatCard, GoButton, HELP, TopLink } from '../AuthFrame'
import { codeFrom } from '../words'

export function CodeStep({ email, resendIn, onBack, onChangeEmail, onPending }: { email: string; resendIn: number; onBack: () => void; onChangeEmail: () => void; onPending: (name: string) => void }) {
  const [code, setCode] = useState('')
  const [resendAt, setResendAt] = useState(Date.now() + resendIn * 1000)
  const [now, setNow] = useState(Date.now())
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const left = Math.max(0, Math.ceil((resendAt - now) / 1000))

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [])

  const submit = async (c: string) => {
    if (c.length !== 6 || busy) return
    setBusy(true)
    setError('')
    try {
      const r = await verifyCode(email, c)
      if (r.pending) onPending(r.name)
      else session.set({ token: r.token, resident: { id: r.resident.id, name: r.resident.name, email: r.resident.email, propertyId: r.resident.propertyId } })
    } catch (x) {
      setError((x as ApiError).message)
      setCode('')
      setBusy(false)
      input.current?.focus()
    }
  }

  const resend = async () => {
    setResending(true)
    setNote('')
    setError('')
    try {
      const r = await requestCode(email)
      setCode('')
      setResendAt(Date.now() + r.resendInSeconds * 1000)
      setNote('New code sent. Only the newest code works.')
    } catch (x) {
      const a = x as ApiError
      if (a.code === 'wait') setResendAt(Date.now() + (a.retryAfter ?? 60) * 1000)
      else setError(a.message)
    }
    setResending(false)
    input.current?.focus()
  }

  return (
    <AuthFrame
      photo="scan"
      focus="55% 45%"
      cardAt="middle-left"
      card={<FloatCard icon={<Mail className="size-5" />} tone="brand" pulse label="Email" when="just now" title="Your SWAS sign-in code" text={`Sent to ${maskEmail(email)}`} />}
      caption="The same code system the collectors use at your gate."
      top={
        <TopLink onClick={onBack}>
          <ChevronLeft className="size-5" /> Back
        </TopLink>
      }
      foot={HELP}
    >
      <div className="swas-screen flex flex-col">
        <BigTitle sub="It’s in your email.">Enter your code.</BigTitle>
        <p className="mt-4 text-[16px] leading-relaxed text-ink-2">
          We sent 6 digits to <b className="font-semibold break-all text-ink">{maskEmail(email)}</b>. It can take a minute. If you can’t see it, look in spam or junk.
        </p>
        <label className="relative mt-8 block" onClick={() => input.current?.focus()}>
          <span className="sr-only">6-digit code</span>
          <input
            ref={input}
            value={code}
            onChange={(e) => {
              const v = codeFrom(e.target.value)
              setCode(v)
              if (v.length === 6) void submit(v)
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            autoFocus
            disabled={busy}
            className="absolute inset-0 z-10 size-full cursor-text opacity-0"
            aria-invalid={!!error}
          />
          <span className="grid grid-cols-6 gap-1.5 min-[360px]:gap-2" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => {
              const active = i === Math.min(code.length, 5)
              return (
                <span key={i} className={cx('grid h-14 place-items-center rounded-2xl border-[1.5px] bg-surface text-[24px] font-semibold tabular-nums transition-colors min-[360px]:h-16 min-[360px]:text-[26px] lg:h-[66px]', error && !code ? 'border-bad bg-bad-50' : active && !busy ? 'border-brand' : 'border-transparent')}>
                  {code[i] ?? (active && !busy ? <span className="h-7 w-0.5 animate-pulse rounded bg-brand" /> : '')}
                </span>
              )
            })}
          </span>
        </label>
        <ErrorNote>{error}</ErrorNote>
        <GoButton disabled={code.length < 6 || busy} onClick={() => void submit(code)} className="mt-6">
          {busy ? (
            <>
              <Loader2 className="size-5 animate-spin" /> Checking…
            </>
          ) : (
            'Continue'
          )}
        </GoButton>
        <div className="mt-3 flex flex-col items-center text-center text-[14px] text-ink-2">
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
      </div>
    </AuthFrame>
  )
}
