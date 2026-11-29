import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Eye, EyeOff, CircleAlert, CircleCheck, Loader2, Route } from 'lucide-react'
import { cx } from '../components/ui'
import { signIn, useSession, lockRemaining, clearSignedOutFlag } from '../auth/auth'
import { AuthLayout, BigTitle, FloatCard, OfficeBadge, TopLink, goBtn, nightField } from '../auth/AuthLayout'
import { greeting } from '../auth/greeting'

/* ------------------------------------------------------------------
   Sign-in page. The whole dashboard is behind this (see RequireAuth).
------------------------------------------------------------------- */

/* Only allow going back to a page inside the dashboard */
const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/login') ? n : '/')

export function Login() {
  const session = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const signedOut = params.get('out') === '1'
  const passwordSet = params.get('set') === '1'

  const [username, setUsername] = useState(() => (params.get('set') === '1' ? (params.get('u') ?? '') : ''))
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lockMs, setLockMs] = useState(lockRemaining())
  const userRef = useRef<HTMLInputElement>(null)
  const passRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    ;(params.get("set") === "1" && params.get("u") ? passRef : userRef).current?.focus()
    clearSignedOutFlag()
  }, [])
  // Count down while the form is locked
  useEffect(() => {
    if (!lockMs) return
    const t = setInterval(() => setLockMs(lockRemaining()), 500)
    return () => clearInterval(t)
  }, [lockMs])

  if (session) return <Navigate to={next} replace />

  const locked = lockMs > 0

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || locked) return
    setBusy(true)
    setError(null)
    const res = await signIn(username, password, remember)
    setBusy(false)
    if (res.ok) {
      navigate(next, { replace: true })
      return
    }
    setError(res.error)
    if (res.lockedMs) setLockMs(res.lockedMs)
    setPassword('')
    passRef.current?.focus()
  }

  /* Decorative bars on the card: no numbers, the page can't read the dashboard before sign-in */
  const bars = [38, 62, 48, 80, 56, 92, 70]

  return (
    <AuthLayout
      photo="truck"
      focus="55% 50%"
      card={
        <FloatCard icon={<Route className="size-5" />} pulse label="SWAS" when="Live" title="Today’s rounds" text="Live from the collectors’ phones">
          <span aria-hidden className="mt-3.5 hidden h-12 items-end gap-1.5 sm:flex">
            {bars.map((h, i) => (
              <span key={i} className={cx('swas-auth-bar flex-1 rounded-md', i === bars.length - 1 ? 'bg-accent' : 'bg-brand/80')} style={{ height: `${h}%`, animationDelay: `${0.7 + i * 0.06}s` }} />
            ))}
          </span>
        </FloatCard>
      }
      caption="Every round, every gate, every report. In one place."
      top={<TopLink href="https://swaswaste.com">swaswaste.com</TopLink>}
      foot="Forgot your password? Ask a super admin to reset it."
    >
      <OfficeBadge />
      <BigTitle sub="Today’s rounds are waiting.">{greeting(new Date().getHours())}</BigTitle>

      <div className="mt-8">
        {passwordSet && !error && (
          <div role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-[#7dffa8]/10 px-4 py-3 text-[14px] font-medium text-[#7dffa8]">
            <CircleCheck className="size-4 shrink-0" />
            Password saved. Sign in with it now.
          </div>
        )}
        {signedOut && !error && (
          <div role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-[#7dffa8]/10 px-4 py-3 text-[14px] font-medium text-[#7dffa8]">
            <CircleCheck className="size-4 shrink-0" />
            You’ve signed out.
          </div>
        )}
        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-2xl bg-[#ff6b6b]/12 px-4 py-3 text-[14px] font-medium text-[#ff9d9d]">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              {error}
              {locked && <> ({Math.ceil(lockMs / 1000)} s)</>}
            </span>
          </div>
        )}

        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <label htmlFor="login-user" className="sr-only">
            Username
          </label>
          <input
            id="login-user"
            ref={userRef}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            disabled={locked}
            placeholder="Username"
            className={nightField}
          />
          <label htmlFor="login-pass" className="sr-only">
            Password
          </label>
          <div className="relative">
            <input
              id="login-pass"
              ref={passRef}
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={locked}
              placeholder="Password"
              className={cx(nightField, 'pr-14')}
            />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white">
              {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
            </button>
          </div>

          {/* "Keep me signed in" as a switch */}
          <label className="mt-1 flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[14px] text-white/70 select-none">
            <span>Keep me signed in on this computer for 7 days</span>
            <span className="relative shrink-0">
              <input type="checkbox" role="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
              <span className="block h-7 w-12 rounded-full bg-white/15 transition-colors peer-checked:bg-[#1d8a4a] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#7dffa8]" />
              <span className="pointer-events-none absolute top-1 left-1 size-5 rounded-full bg-white transition-transform peer-checked:translate-x-5" />
            </span>
          </label>

          <button type="submit" disabled={busy || locked} className={cx(goBtn, 'mt-3')}>
            {busy && <Loader2 className="size-5 animate-spin" />}
            {busy ? 'Checking…' : locked ? 'Locked for a moment' : 'Sign in'}
          </button>
        </form>
      </div>
    </AuthLayout>
  )
}
