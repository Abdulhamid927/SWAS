/* Placeholders behind sign-in. Task 14 fills in Home, Pickups and Reports; the routes are ready. */
import { signOut, useSession } from '../api'
import { go, type Route } from '../route'
import { Button, Card, Screen, Title } from '../ui'

const NAMES: Record<string, string> = { home: 'Home', pickups: 'Pickups', reports: 'Reports', report: 'Report', 'new-report': 'New report' }

export function SignedInPlaceholder({ route }: { route: Route }) {
  const s = useSession()
  const first = s?.resident.name.trim().split(/\s+/)[0]
  const title = NAMES[route.page] ?? 'Home'
  return (
    <Screen>
      <div className="mt-6" />
      <Title sub={route.page === 'home' ? 'Your pickups and reports will show here soon.' : 'This screen is coming soon.'}>{route.page === 'home' && first ? `Hello, ${first}` : title}</Title>
      <Card className="mt-6">
        <p className="text-[15px] text-ink-2">{title}</p>
      </Card>
      <div className="mt-auto flex flex-col gap-2 pt-8">
        {route.page !== 'home' && (
          <Button variant="ghost" onClick={() => go({ page: 'home' })}>
            Back to Home
          </Button>
        )}
        <Button variant="ghost" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </Screen>
  )
}
