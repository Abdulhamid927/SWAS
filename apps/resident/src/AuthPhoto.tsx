/* A photo from one of my own reports. The server wants the sign-in token, so it is fetched and shown from memory. */
import { useEffect, useState } from 'react'
import { session } from './api'

export function AuthPhoto({ id, className }: { id: string; className?: string }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    let made = ''
    fetch(`/res/photos/${id}`, { headers: { Authorization: `Bearer ${session.get()?.token ?? ''}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('no photo'))))
      .then((b) => {
        // Gone before the photo arrived: nothing to make, nothing to clean up
        if (!live) return
        made = URL.createObjectURL(b)
        setUrl(made)
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [id])
  if (failed) return <span className="grid size-24 place-items-center rounded-2xl bg-sunken px-2 text-center text-[12px] text-ink-2">Photo not available</span>
  if (!url) return <span className="block size-24 animate-pulse rounded-2xl bg-sunken" />
  return <img src={url} alt="Photo with your report" className={className} />
}
