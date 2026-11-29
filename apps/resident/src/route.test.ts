/* Run with: pnpm test (Node's own test runner; it reads TypeScript directly) */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { navFor, parseRoute } from './route.ts'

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
