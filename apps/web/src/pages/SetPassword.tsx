import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Eye, EyeOff, CircleAlert, Loader2 } from 'lucide-react'
import { AuthLayout } from '../auth/AuthLayout'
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

  const inputCls = 'h-12 w-full rounded-full bg-sunken px-5 text-[15px] text-ink outline-none ring-brand/20 transition-shadow placeholder:text-ink-3 focus:bg-surface focus:ring-2 focus:shadow-[inset_0_0_0_1px_var(--color-brand)]'
  const first = info?.name.replace(/^(Mr|Mrs|Ms|Dr)\.? /, '').split(/\s+/)[0]

  return (
    <AuthLayout
      eyebrow="Smart Waste Administration System"
      title={info?.purpose === 'reset' ? <>Set a new<br />password</> : <>Choose your<br />password</>}
      subtitle={info ? `Hello ${first}. Your username is ${info.username}.` : 'For the SWAS dashboard.'}
    >
      {gone ? (
        <div className="flex flex-col gap-4">
          <div role="alert" className="flex items-start gap-2 rounded-2xl bg-bad-50 px-4 py-3 text-[13px] font-medium text-bad">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span>{gone}</span>
          </div>
          <Link to="/login" className="text-center text-[14px] font-semibold text-brand hover:underline">
            Go to sign-in
          </Link>
        </div>
      ) : !info ? (
        <p className="flex items-center gap-2 text-[14px] text-ink-2">
          <Loader2 className="size-4 animate-spin" /> Checking the link…
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {/* Lets password managers save the username with the password */}
          <input type="text" name="username" autoComplete="username" value={info.username} readOnly hidden />
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">New password</span>
            <span className="relative">
              <input className={inputCls} type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-3 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-2 hover:text-ink">
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
            <span className="text-[12px] text-ink-2">At least 10 characters. A short sentence is easy to remember and hard to guess.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">Type it again</span>
            <input className={inputCls} type={show ? 'text' : 'password'} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
          </label>
          {err && (
            <p role="alert" className="flex items-start gap-2 rounded-2xl bg-bad-50 px-4 py-3 text-[13px] font-medium text-bad">
              <CircleAlert className="mt-0.5 size-4 shrink-0" /> {err}
            </p>
          )}
          <button type="submit" disabled={busy} className="swas-gloss mt-1 flex h-12 items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-semibold text-white disabled:opacity-60">
            {busy && <Loader2 className="size-4 animate-spin" />}
            {busy ? 'Saving…' : 'Save password'}
          </button>
        </form>
      )}
    </AuthLayout>
  )
}
