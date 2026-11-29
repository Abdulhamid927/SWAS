import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { checkSession, useSession } from './api'
import { AuthFlow, seen } from './screens/Auth'
import { Daily } from './screens/Daily'
import { readDailySeen, shouldShowDaily } from './daily'
import { SignedIn } from './screens/Tabs'
import { clearStore, getState, todayAbuja, todaysStops } from './store'

function App() {
  const s = useSession()
  // Once a day (Abuja time), before the app or the log-in page; decided once when the app opens.
  // A brand-new phone gets the first-time pages instead (they count as today's).
  // (Already signed in counts as "been here before", for phones signed in before these pages existed.)
  const [daily, setDaily] = useState(() => (s != null || seen()) && shouldShowDaily(readDailySeen, todayAbuja()))
  // Check the saved sign-in when the app opens (kept as-is when offline)
  useEffect(() => {
    void checkSession()
  }, [])
  // A different person signed in on this phone: start clean
  if (s && getState().day && getState().day!.me.id !== s.collector.id) clearStore()
  if (daily) {
    const st = getState()
    const stops = s && st.day ? todaysStops(st) : null
    return <Daily name={s ? (st.day?.me.name ?? s.collector.name) : undefined} total={stops?.length} done={stops?.filter((x) => x.status !== 'pending').length} onDone={() => setDaily(false)} />
  }
  return s ? <SignedIn key={s.collector.id} collector={s.collector} /> : <AuthFlow />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Offline support: only in the built app (in development it would cache stale files)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'))
}
