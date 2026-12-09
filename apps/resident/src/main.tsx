import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { res, session, useSession, type Resident } from './api'
import { afterSignIn, carry, replace, useRoute, type Route } from './route'
import { HomeScreen } from './screens/Home'
import { NewReport } from './screens/NewReport'
import { PickupsScreen } from './screens/Pickups'
import { ReportsPage } from './screens/Reports'
import { Shell } from './screens/Shell'
import { SignIn } from './screens/SignIn'
import { SignUp } from './screens/SignUp'
import { TrackPage } from './screens/Track'
import { UnitsPage } from './screens/Units'

/** Check the saved sign-in when the app opens, and keep the name fresh. Offline: keep it as it is. */
async function checkSession() {
  const s = session.get()
  if (!s) return
  try {
    const r = await res<{ resident: { name: string; email: string }; household: { kind: 'household' | 'resident' } }>('/me')
    const resident: Resident = { ...s.resident, name: r.resident.name, email: r.resident.email, kind: r.household.kind }
    session.set({ token: s.token, resident })
  } catch {
    /* a refused sign-in clears itself in api.ts; anything else (no network, no household yet) keeps it */
  }
}

function Signed({ route }: { route: Route }) {
  switch (route.page) {
    case 'pickups':
      return <PickupsScreen />
    case 'track':
      return <TrackPage />
    // One component for both, so on a computer the list stays loaded beside the open report
    case 'reports':
      return <ReportsPage id={null} />
    case 'units':
      return <UnitsPage />
    case 'report':
      return <ReportsPage id={route.id} />
    case 'new-report':
      // A new key per prefill, so a different dispute starts a clean form
      return <NewReport key={`${route.kind}|${route.scanId}|${route.missedDate}|${route.binId}`} prefill={route} />
    default:
      return <HomeScreen />
  }
}

function App() {
  const s = useSession()
  const route = useRoute()
  // On opening the app, and again after each sign-in (the kind decides whether Units shows)
  useEffect(() => {
    void checkSession()
  }, [s?.token])
  // A resident on an estate has no Units page
  useEffect(() => {
    if (route.page === 'units' && s?.resident.kind === 'resident') replace({ page: 'home' })
  }, [route.page, s?.resident.kind])
  // Sign-in screens are only for people who are signed out; everything else needs a sign-in
  useEffect(() => {
    if (s && (route.page === 'sign-in' || route.page === 'sign-up')) {
      // Back to the screen they asked for before signing in (Review Focus 5), else home
      replace(afterSignIn(carry.next))
      carry.next = ''
    }
    if (!s && route.page !== 'sign-in' && route.page !== 'sign-up') {
      carry.next = location.pathname + location.search
      replace({ page: 'sign-in' })
    }
  }, [s, route.page])
  if (!s) return route.page === 'sign-up' ? <SignUp /> : <SignIn />
  if (route.page === 'sign-in' || route.page === 'sign-up') return null
  return (
    <Shell route={route}>
      <Signed route={route} />
    </Shell>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
