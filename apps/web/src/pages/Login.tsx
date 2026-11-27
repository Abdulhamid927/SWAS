import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Eye, EyeOff, CircleAlert, CircleCheck, Loader2, ArrowRight } from 'lucide-react'
import { cx } from '../components/ui'
import { signIn, useSession, lockRemaining, clearSignedOutFlag } from '../auth/auth'
import { AuthLayout } from '../auth/AuthLayout'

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

  const inputCls = 'h-12 w-full rounded-full bg-sunken px-5 text-[15px] text-ink outline-none ring-brand/20 transition-shadow placeholder:text-ink-3 focus:bg-surface focus:ring-2 focus:shadow-[inset_0_0_0_1px_var(--color-brand)] disabled:opacity-60'

  return (
    <AuthLayout eyebrow="Smart Waste Administration System" title={<>Sign in to the<br />SWAS dashboard</>} subtitle="For AEPB and Urbanice admins on the waste pilot.">
      {passwordSet && !error && (
        <div role="status" className="mb-4 flex items-center justify-center gap-2 rounded-full bg-good-50 px-4 py-2.5 text-[13px] font-medium text-good">
          <CircleCheck className="size-4 shrink-0" />
          Password saved. Sign in with it now.
        </div>
      )}
      {signedOut && !error && (
        <div role="status" className="mb-4 flex items-center justify-center gap-2 rounded-full bg-good-50 px-4 py-2.5 text-[13px] font-medium text-good">
          <CircleCheck className="size-4 shrink-0" />
          You’ve signed out.
        </div>
      )}
      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-2xl bg-bad-50 px-4 py-3 text-[13px] font-medium text-bad">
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
          className={inputCls}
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
            className={cx(inputCls, 'pr-14')}
          />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-full text-ink-2 hover:bg-line/60">
            {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
          </button>
        </div>

        <label className="mt-1 flex cursor-pointer items-center justify-center gap-2 text-[13px] text-ink-2 select-none">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-[#063B19]" />
          Keep me signed in on this device for 7 days
        </label>

        <button
          type="submit"
          disabled={busy || locked}
          className={cx('mt-2 flex h-12 items-center justify-center gap-2 rounded-full bg-ink pr-2 pl-6 text-[14px] font-medium text-white transition-colors hover:bg-brand', (busy || locked) && 'cursor-not-allowed opacity-70')}
        >
          <span className="flex-1 text-center">{busy ? 'Checking…' : locked ? 'Locked for a moment' : 'Sign in'}</span>
          <span className="grid size-9 place-items-center rounded-full bg-white/15">{busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}</span>
        </button>
      </form>

      <p className="mt-5 text-center text-[12px] text-ink-2">Forgot your password? Ask a super admin to reset it.</p>
    </AuthLayout>
  )
}
