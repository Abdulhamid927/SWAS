/* ------------------------------------------------------------------
   Pilot / Full demo switch.
   - Pilot: only the real field data from the SWAS server (/pilot pages).
   - Full demo: the complete sample city, to show AEPB the whole product.
   Remembered per browser; works if storage is blocked.
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'

export type Mode = 'pilot' | 'demo'
const KEY = 'swas.mode'

function read(): Mode {
  try {
    return localStorage.getItem(KEY) === 'demo' ? 'demo' : 'pilot'
  } catch {
    return 'pilot'
  }
}

let mode: Mode = read()
const listeners = new Set<() => void>()

export function setMode(m: Mode) {
  mode = m
  try {
    localStorage.setItem(KEY, m)
  } catch {
    /* storage blocked: the switch still works until reload */
  }
  listeners.forEach((l) => l())
}

export const useMode = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => mode,
  )

/** Pages that never show sample data, so they get no "Demo" banner */
export const isPilotPath = (path: string) => path === '/pilot' || path.startsWith('/pilot/') || path === '/account' || path === '/help'
