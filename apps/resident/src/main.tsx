import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { res, session, useSession, type Resident } from './api'
import { replace, useRoute } from './route'
import { SignedInPlaceholder } from './screens/Home'
import { SignIn } from './screens/SignIn'
import { SignUp } from './screens/SignUp'

/** Check the saved sign-in when the app opens, and keep the name fresh. Offline: keep it as it is. */
async function checkSession() {
  const s = session.get()
  if (!s) return
  try {
    const r = await res<{ resident: { name: string; email: string } }>('/me')
    const resident: Resident = { ...s.resident, name: r.resident.name, email: r.resident.email }
    session.set({ token: s.token, resident })
  } catch {
    /* a refused sign-in clears itself in api.ts; anything else (no network, no household yet) keeps it */
  }
}

function App() {
  const s = useSession()
  const route = useRoute()
  useEffect(() => {
    void checkSession()
  }, [])
  // Sign-in screens are only for people who are signed out; everything else needs a sign-in
  useEffect(() => {
    if (s && (route.page === 'sign-in' || route.page === 'sign-up')) replace({ page: 'home' })
    if (!s && route.page !== 'sign-in' && route.page !== 'sign-up') replace({ page: 'sign-in' })
  }, [s, route.page])
  if (!s) return route.page === 'sign-up' ? <SignUp /> : <SignIn />
  if (route.page === 'sign-in' || route.page === 'sign-up') return null
  return <SignedInPlaceholder route={route} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
