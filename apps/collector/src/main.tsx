import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { checkSession, useSession } from './api'
import { AuthFlow } from './screens/Auth'
import { SignedIn } from './screens/Tabs'
import { clearStore, getState } from './store'

function App() {
  const s = useSession()
  // Check the saved sign-in when the app opens (kept as-is when offline)
  useEffect(() => {
    void checkSession()
  }, [])
  // A different person signed in on this phone: start clean
  if (s && getState().day && getState().day!.me.id !== s.collector.id) clearStore()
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
