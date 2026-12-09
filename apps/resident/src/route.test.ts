/* Run with: pnpm test (Node's own test runner; it reads TypeScript directly) */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { menuFor, navFor, parseRoute, pathFor } from './route.ts'

test('routes', () => {
  assert.deepEqual(parseRoute('/', ''), { page: 'home' })
  assert.deepEqual(parseRoute('/reports/new', '?kind=Full%20bin'), { page: 'new-report', kind: 'Full bin' })
  assert.deepEqual(parseRoute('/nonsense', ''), { page: 'home' })
})

test('other pages', () => {
  assert.deepEqual(parseRoute('/pickups', ''), { page: 'pickups' })
  assert.deepEqual(parseRoute('/reports', ''), { page: 'reports' })
  assert.deepEqual(parseRoute('/reports/abc-123', ''), { page: 'report', id: 'abc-123' })
  assert.deepEqual(parseRoute('/sign-in', ''), { page: 'sign-in' })
  assert.deepEqual(parseRoute('/sign-up', ''), { page: 'sign-up' })
  assert.deepEqual(parseRoute('/pickups/', ''), { page: 'pickups' })
})

test('new report details come from the address', () => {
  assert.deepEqual(parseRoute('/reports/new', '?kind=Disputed%20pickup&scanId=s1'), { page: 'new-report', kind: 'Disputed pickup', scanId: 's1' })
  assert.deepEqual(parseRoute('/reports/new', '?kind=Missed%20pickup&missedDate=2026-11-20&binId=b1'), { page: 'new-report', kind: 'Missed pickup', missedDate: '2026-11-20', binId: 'b1' })
  assert.deepEqual(parseRoute('/reports/new', ''), { page: 'new-report' })
})

test('bad addresses fall back safely', () => {
  assert.deepEqual(parseRoute('/reports/%E0%A4%A', ''), { page: 'home' })
  assert.deepEqual(parseRoute('/reports/new', '?kind=Missed%20pickup&missedDate=tomorrow'), { page: 'new-report', kind: 'Missed pickup' })
  assert.deepEqual(parseRoute('/reports/new', '?missedDate=2026-11-20'), { page: 'new-report', missedDate: '2026-11-20' })
})

test('the menu marks the right page', () => {
  assert.equal(navFor({ page: 'home' }), 'home')
  assert.equal(navFor({ page: 'pickups' }), 'pickups')
  assert.equal(navFor({ page: 'reports' }), 'reports')
  assert.equal(navFor({ page: 'report', id: 'abc' }), 'reports')
  assert.equal(navFor({ page: 'new-report' }), null)
})

test('swaswaste.com addresses', async () => {
  const { pathFor, afterSignIn } = await import('./route.ts')
  assert.deepEqual(parseRoute('/login', ''), { page: 'sign-in' })
  assert.deepEqual(parseRoute('/register', ''), { page: 'sign-up' })
  assert.deepEqual(parseRoute('/home', ''), { page: 'home' })
  assert.deepEqual(parseRoute('/sign-in', ''), { page: 'sign-in' }) // old bookmark
  assert.equal(pathFor({ page: 'home' }), '/home')
  assert.equal(pathFor({ page: 'sign-in' }), '/login')
  assert.equal(pathFor({ page: 'sign-up' }), '/register')
  assert.equal(pathFor({ page: 'pickups' }), '/pickups')
  // After signing in, back to the screen that was asked for; never to a sign-in screen
  assert.deepEqual(afterSignIn('/reports/abc'), { page: 'report', id: 'abc' })
  assert.deepEqual(afterSignIn('/home'), { page: 'home' })
  assert.deepEqual(afterSignIn(''), { page: 'home' })
  assert.deepEqual(afterSignIn('/login'), { page: 'home' })
})

test('units has its own address and menu item, for households only', () => {
  assert.deepEqual(parseRoute('/units', ''), { page: 'units' })
  assert.equal(pathFor({ page: 'units' }), '/units')
  assert.equal(navFor({ page: 'units' }), 'units')
  assert.deepEqual(menuFor('household'), ['home', 'pickups', 'reports', 'units'])
  assert.deepEqual(menuFor('resident'), ['home', 'pickups', 'reports'])
})
