import { Navigate, Outlet, useLocation } from 'react-router'
import { isSignedIn, signedOutByUser, useSession } from './auth'

/* Every dashboard page sits inside this: signed-out visitors go to the login page,
   then come back to the page they asked for */
export function RequireAuth() {
  useSession()
  const loc = useLocation()
  if (!isSignedIn()) return <Navigate to={signedOutByUser() ? '/login?out=1' : `/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return <Outlet />
}
