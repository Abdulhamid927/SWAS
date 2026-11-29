import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Eye, EyeOff, CircleAlert, KeyRound, Loader2 } from 'lucide-react'
import { AuthLayout, BigTitle, FloatCard, OfficeBadge, TopLink, goBtn, nightField } from '../auth/AuthLayout'
import { strength } from '../auth/strength'
import { cx } from '../components/ui'
import { api } from '../pilot/api'

/* ------------------------------------------------------------------
   Opened from the emailed link: a new admin chooses their password,
   or an admin sets a new one after a super admin reset it.
   The link works once and expires after 7 days.
------------------------------------------------------------------- */
export function SetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const navigate = useNavigate()
  const [info, setInfo] = useState<{ name: string; username: string; purpose: 'invite' | 'reset' } | null>(null)
  const [gone, setGone] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return setGone('This link is incomplete. Open it again from the email.')
    api<{ name: string; username: string; purpose: 'invite' | 'reset' }>(`/auth/link?token=${encodeURIComponent(token)}`, { quiet401: true })
      .then(setInfo)
      .catch((e: Error) => setGone(e.message))
  }, [token])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (pw.length < 10) return setErr('Use at least 10 characters.')
    if (pw !== again) return setErr('The two passwords don’t match.')
    setBusy(true)
    try {
      const r = await api<{ username: string }>('/auth/set-password', { body: { token, password: pw }, quiet401: true })
      navigate(`/login?set=1&u=${encodeURIComponent(r.username)}`, { replace: true })
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  const first = info?.name.replace(/^(Mr|Mrs|Ms|Dr)\.? /, '').split(/\s+/)[0]
  const bars = strength(pw)
  const barColour = ['', '#e0473a', '#e0a106', '#7dffa8', '#1d8a4a'][bars]

  return (
    <AuthLayout
      photo="office"
      focus="50% 50%"
      card={<FloatCard icon={<KeyRound className="size-5" />} label="Security" when="you only" title="Only you know it" text="Not even a super admin can see it" />}
      caption="One password. Your whole office day."
      top={<TopLink href="/login">Back to sign in</TopLink>}
      foot="Signing in on a shared computer? Leave “keep me signed in” off."
    >
      <OfficeBadge />
      <BigTitle sub={info?.purpose === 'reset' ? 'password.' : 'new password.'}>{info?.purpose === 'reset' ? 'Set a new' : 'Choose your'}</BigTitle>
      <p className="mt-4 text-[16px] leading-relaxed text-white/65">
        {info ? (
          <>
            Hello {first}. Your username is <b className="font-semibold text-white">{info.username}</b>.
          </>
        ) : (
          'For the SWAS dashboard.'
        )}
      </p>

      <div className="mt-8">
        {gone ? (
          <div className="flex flex-col gap-4">
            <div role="alert" className="flex items-start gap-2 rounded-2xl bg-[#ff6b6b]/12 px-4 py-3 text-[14px] font-medium text-[#ff9d9d]">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span>{gone}</span>
            </div>
            <Link to="/login" className={goBtn}>
              Go to sign-in
            </Link>
          </div>
        ) : !info ? (
          <p className="flex items-center gap-2 text-[15px] text-white/65">
            <Loader2 className="size-4 animate-spin" /> Checking the link…
          </p>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            {/* Lets password managers save the username with the password */}
            <input type="text" name="username" autoComplete="username" value={info.username} readOnly hidden />
            <label className="flex flex-col gap-2">
              <span className="text-[14px] font-semibold">New password</span>
              <span className="relative">
                <input className={cx(nightField, 'pr-14')} type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white">
                  {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              </span>
              <span aria-hidden className="mt-1 flex gap-1.5">
                {[1, 2, 3, 4].map((n) => (
                  <i key={n} className="h-1.5 flex-1 rounded-full bg-white/10 transition-colors" style={n <= bars ? { background: barColour } : undefined} />
                ))}
              </span>
              <span className="text-[13px] text-white/55">At least 10 characters. A short sentence is easy to remember and hard to guess.</span>
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-[14px] font-semibold">Type it again</span>
              <input className={nightField} type={show ? 'text' : 'password'} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
            </label>
            {err && (
              <p role="alert" className="flex items-start gap-2 rounded-2xl bg-[#ff6b6b]/12 px-4 py-3 text-[14px] font-medium text-[#ff9d9d]">
                <CircleAlert className="mt-0.5 size-4 shrink-0" /> {err}
              </p>
            )}
            <button type="submit" disabled={busy} className={cx(goBtn, 'mt-2')}>
              {busy && <Loader2 className="size-5 animate-spin" />}
              {busy ? 'Saving…' : 'Save password'}
            </button>
          </form>
        )}
      </div>
    </AuthLayout>
  )
}
