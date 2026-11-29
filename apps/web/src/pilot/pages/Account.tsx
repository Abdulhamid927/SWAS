/* My account: who's signed in, and change password (on the SWAS server) */
import { useRef, useState, type FormEvent } from 'react'
import { Eye, EyeOff, CircleCheck, Camera } from 'lucide-react'
import { Card, CardHeader } from '../../components/ui'
import { Button } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { useSession, roleLabel } from '../../auth/auth'
import { api } from '../api'
import { PilotGate } from '../ui'
import { Face, usePictures, uploadMyPicture, removeMyPicture } from '../pictures'

export function Account() {
  const session = useSession()
  const name = session?.name ?? ''
  const initials = name.replace(/^(Mr|Mrs|Ms|Dr)\.? /, '').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <div className="mx-auto max-w-[640px]">
      <h1 className="mb-5 text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">My account</h1>
      <Card className="mb-4 p-5">
        <div className="flex items-center gap-4">
          <Face kind="admin" id={session?.id} name={name || initials} size={64} />
          <div className="min-w-0">
            <p className="text-[17px] font-semibold">{name}</p>
            <p className="text-[13px] text-ink-2">
              {roleLabel(session?.role)} · username {session?.username}
            </p>
          </div>
        </div>
        <PilotGate>
          <MyPicture id={session?.id} />
        </PilotGate>
      </Card>
      <PilotGate>
        <ChangePassword />
      </PilotGate>
    </div>
  )
}

function MyPicture({ id }: { id: string | undefined }) {
  const pics = usePictures()
  const has = !!id && !!pics.admin[id]
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    setDone(null)
    try {
      await fn()
      setDone(what)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const pick = (file: File | undefined) => {
    if (input.current) input.current.value = ''
    if (file) void run('Picture saved.', () => uploadMyPicture(file))
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="text-[13px] text-ink-2">Your picture shows next to your name on this dashboard. Anyone signed in to SWAS can see it.</p>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => input.current?.click()}>
          <Camera className="size-4" /> {busy ? 'Saving…' : 'Change picture'}
        </Button>
        {has && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void run('Picture removed.', removeMyPicture)}>
            Remove picture
          </Button>
        )}
      </div>
      {done && (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-2xl bg-good-50 px-4 py-3 text-[13px] font-medium text-good">
          <CircleCheck className="size-4" /> {done}
        </p>
      )}
      {err && (
        <p role="alert" className="mt-3 rounded-2xl bg-bad-50 px-4 py-3 text-[13px] font-medium text-bad">
          {err}
        </p>
      )}
    </div>
  )
}

function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const errors = {
    next: next.length > 0 && next.length < 10 && 'Use at least 10 characters',
    again: again.length > 0 && again !== next && 'The two new passwords don’t match',
  }
  const ok = current && next.length >= 10 && again === next

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ok || busy) return
    setBusy(true)
    setErr(null)
    try {
      await api('/auth/password', { body: { current, next } })
      setDone(true)
      setCurrent('')
      setNext('')
      setAgain('')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader title="Change password" subtitle="At least 10 characters. Other devices signed in to your account are signed out; this one stays signed in." />
      {done && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-2xl bg-good-50 px-4 py-3 text-[13px] font-medium text-good">
          <CircleCheck className="size-4" /> Password changed.
        </p>
      )}
      <form onSubmit={submit} className="mt-4 flex flex-col gap-4" noValidate>
        <Field label="Current password">
          <input className={inputCls} type={show ? 'text' : 'password'} value={current} onChange={(e) => (setCurrent(e.target.value), setDone(false))} autoComplete="current-password" />
        </Field>
        <Field label="New password" error={errors.next}>
          <input className={inputCls} type={show ? 'text' : 'password'} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="New password again" error={errors.again}>
          <input className={inputCls} type={show ? 'text' : 'password'} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </Field>
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2 select-none">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-4 accent-[#063B19]" />
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />} Show passwords
        </label>
        {err && (
          <p role="alert" className="rounded-2xl bg-bad-50 px-4 py-3 text-[13px] font-medium text-bad">
            {err}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={!ok || busy}>
            {busy ? 'Saving…' : 'Change password'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
