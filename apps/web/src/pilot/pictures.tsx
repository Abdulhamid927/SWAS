/* Profile pictures on the dashboard.
   One request (/api/pictures) lists who has a picture; every <Face> reads that shared list. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useRole } from '../auth/auth'
import { Avatar } from '../components/ui'
import { ApiError, api } from './api'
import { squarePicture } from './square'

export type FaceKind = 'admin' | 'collector' | 'resident' | 'household'
export type PictureMap = Record<FaceKind, Record<string, string>>

const EMPTY: PictureMap = { admin: {}, collector: {}, resident: {}, household: {} }
let map: PictureMap = EMPTY
let loaded = false
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function load(): Promise<void> {
  loading ??= api<Partial<PictureMap>>('/pictures')
    .then((d) => {
      map = { ...EMPTY, ...d }
      loaded = true
      listeners.forEach((l) => l())
    })
    .catch(() => {
      /* no pictures is fine: everyone keeps their initials */
    })
    .finally(() => {
      loading = null
    })
  return loading
}

/** Load the list again (after someone's picture was added, replaced or removed) */
export function refreshPictures(): Promise<void> {
  return load()
}

/** The shared list of pictures; loads it the first time any page asks */
export function usePictures(): PictureMap {
  useEffect(() => {
    if (!loaded) void load()
  }, [])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => map,
  )
}

const initialsOf = (n: string) => n.replace(/^(Mr|Mrs|Ms|Dr)\.? /, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?'

/** A person's (or household's) circle: their picture, or their initials when they have none */
export function Face({ kind, id, name, size = 26, index = 0 }: { kind: FaceKind; id: string | null | undefined; name: string | null | undefined; size?: number; index?: number }) {
  const pics = usePictures()
  const photo = id ? pics[kind]?.[id] : undefined
  return <Avatar initials={initialsOf(name ?? '')} size={size} index={index} photo={photo} />
}

/** Send a new picture for yourself (`/me/picture`), then refresh the list. Throws with a plain-English message. */
export async function uploadMyPicture(file: File): Promise<void> {
  const blob = await squarePicture(file)
  let res: Response
  try {
    const body = new FormData()
    body.append('file', blob, 'picture.jpg')
    res = await fetch('/api/me/picture', { method: 'POST', body, credentials: 'same-origin' })
  } catch {
    throw new ApiError(0, 'The SWAS server can’t be reached. Check the internet connection and try again.')
  }
  if (!res.ok) {
    const json = await res.json().catch(() => null)
    const msg = Array.isArray(json?.message) ? json.message.join(', ') : json?.message
    throw new ApiError(res.status, msg ?? `The picture wasn’t saved (error ${res.status}). Try again.`)
  }
  await refreshPictures()
}

export async function removeMyPicture(): Promise<void> {
  await api('/me/picture', { method: 'DELETE' })
  await refreshPictures()
}

/** Super admin: remove someone else's picture */
export async function removePictureOf(kind: 'admin' | 'collector' | 'resident', id: string): Promise<void> {
  await api(`/pictures/${kind}/${id}`, { method: 'DELETE' })
  await refreshPictures()
}

/** "Remove picture" for someone else: only super admins see it, and only when that person has a picture */
export function RemovePictureButton({ kind, id, name, className }: { kind: 'admin' | 'collector' | 'resident'; id: string; name: string; className?: string }) {
  const role = useRole()
  const pics = usePictures()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (role !== 'super_admin' || !pics[kind]?.[id]) return null
  const go = async () => {
    if (!window.confirm(`Remove ${name}’s picture? They go back to showing their initials.`)) return
    setBusy(true)
    setErr(null)
    try {
      await removePictureOf(kind, id)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className={className}>
      <button type="button" disabled={busy} onClick={() => void go()} className="text-[13px] font-semibold text-bad hover:underline disabled:opacity-50">
        {busy ? 'Removing…' : 'Remove picture'}
      </button>
      {err && (
        <span role="alert" className="mt-1 block text-[12px] font-medium text-bad">
          {err}
        </span>
      )}
    </span>
  )
}
