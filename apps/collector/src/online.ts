/* Whether the phone has network right now */
import { useSyncExternalStore } from 'react'

const subscribe = (l: () => void) => {
  addEventListener('online', l)
  addEventListener('offline', l)
  return () => {
    removeEventListener('online', l)
    removeEventListener('offline', l)
  }
}
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine)
