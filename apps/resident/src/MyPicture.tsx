/* My own profile picture. The server wants the sign-in token, so the picture is fetched and shown from memory.
   One shared copy, so the side menu and the Home screen always agree. Nobody without a picture sees the initials circle. */
import { useRef, useState, useSyncExternalStore } from 'react'
import { ApiError, res, session } from './api'
import { squarePicture } from './square'
import { cx } from './ui'

type State = { url: string; loaded: boolean }
let state: State = { url: '', loaded: false }
let token = ''
const listeners = new Set<() => void>()
const set = (s: State) => {
  if (state.url && state.url !== s.url) URL.revokeObjectURL(state.url)
  state = s
  listeners.forEach((l) => l())
}

async function fetchPicture(t: string) {
  let url = ''
  try {
    const r = await fetch('/res/me/picture', { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' })
    if (r.ok) url = URL.createObjectURL(await r.blob())
  } catch {
    /* no network or no picture: the initials circle shows */
  }
  // Signed out or a different person in the meantime: drop it
  if (session.get()?.token !== t) {
    if (url) URL.revokeObjectURL(url)
    return
  }
  set({ url, loaded: true })
}

function sync() {
  const t = session.get()?.token ?? ''
  if (t === token) return
  token = t
  set({ url: '', loaded: false })
  if (t) void fetchPicture(t)
}
session.subscribe(sync)
sync()

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const useState_ = () => useSyncExternalStore(subscribe, () => state)

/** The face: my picture, or my initials in a circle when there is none (or it will not load) */
export function Face({ name, size, className }: { name: string; size: number; className?: string }) {
  const { url } = useState_()
  const [broken, setBroken] = useState('')
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?'
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) }
  if (url && broken !== url) return <img src={url} alt="" onError={() => setBroken(url)} style={style} className={cx('shrink-0 rounded-full object-cover', className)} />
  return (
    <span aria-hidden style={style} className={cx('grid shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand', className)}>
      {initials}
    </span>
  )
}

/** "Change picture" and "Remove picture", with what went wrong in plain words */
export function PictureActions({ className }: { className?: string }) {
  const { url } = useState_()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await job()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const pick = (file: File | undefined) => {
    if (!file) return
    void run(async () => {
      const blob = await squarePicture(file).catch(() => {
        throw new Error('We couldn’t read that photo. Try another one.')
      })
      const form = new FormData()
      form.append('file', blob, 'picture.jpg')
      await res('/me/picture', { form })
      await fetchPicture(token)
    })
  }
  const remove = () =>
    void run(async () => {
      await res('/me/picture', { method: 'DELETE' })
      set({ url: '', loaded: true })
    })

  const btn = 'inline-flex h-9 items-center rounded-full px-3 text-[13px] font-semibold text-brand hover:bg-brand-50 disabled:opacity-45'
  return (
    <div className={className}>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <div className="flex flex-wrap gap-x-1">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className={btn}>
          {busy ? 'Saving…' : 'Change picture'}
        </button>
        {url && (
          <button type="button" disabled={busy} onClick={remove} className={cx(btn, 'text-ink-2 hover:bg-sunken')}>
            Remove picture
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 px-3 text-[13px] font-medium text-bad">{error}</p>}
    </div>
  )
}
