/* Run with: pnpm test (Node's own test runner; it reads TypeScript directly) */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupByDay, periodStart, pickupsInPeriod, type HistoryScan } from './history.ts'

const today = '2026-11-30'
const dayOf = (iso: string) => iso.slice(0, 10)
const base = { today, dayOf, noLabelReason: 'Label not up yet' }
const scan = (x: Partial<HistoryScan>): HistoryScan => ({
  id: 's1', bin_id: 'b1', property_id: 'h1', address: 'Plot 1, Test Close', result: 'collected', reason: null, scanned_at: '2026-11-30T08:00:00Z', distance_m: 10, ...x,
})
const rec = (id: string, scannedAt: string, state: 'waiting' | 'sent' = 'sent') => ({ id, binId: 'b1', propertyId: 'h1', address: 'Plot 1, Test Close', scannedAt, distanceM: 10, state })

test('period start: today, 7 days back to the 24th, 30 days back to 1 Nov', () => {
  assert.equal(periodStart(today, 1), '2026-11-30')
  assert.equal(periodStart(today, 7), '2026-11-24')
  assert.equal(periodStart(today, 30), '2026-11-01')
  assert.equal(periodStart('2026-12-03', 7), '2026-11-27')
})

test('server pickups outside the period are left out', () => {
  const server = [scan({ id: 'a', scanned_at: '2026-11-30T08:00:00Z' }), scan({ id: 'b', scanned_at: '2026-11-24T08:00:00Z' }), scan({ id: 'c', scanned_at: '2026-11-23T08:00:00Z' })]
  assert.deepEqual(pickupsInPeriod({ ...base, records: [], server, days: 7 }).map((r) => r.id), ['a', 'b'])
  assert.deepEqual(pickupsInPeriod({ ...base, records: [], server, days: 1 }).map((r) => r.id), ['a'])
  assert.deepEqual(pickupsInPeriod({ ...base, records: [], server, days: 30 }).map((r) => r.id), ['a', 'b', 'c'])
})

test('a pickup still waiting on the phone shows, and one on both shows once with the server’s result', () => {
  const rows = pickupsInPeriod({ ...base, records: [rec('w', '2026-11-29T09:00:00Z', 'waiting'), rec('s1', '2026-11-30T08:00:00Z')], server: [scan({ result: 'unverified' })], days: 7 })
  assert.deepEqual(rows.map((r) => r.id), ['s1', 'w'])
  assert.equal(rows[0].serverResult, 'unverified')
  assert.equal(rows[1].state, 'waiting')
})

test('offline: what the phone has for the period', () => {
  const rows = pickupsInPeriod({ ...base, records: [rec('x', '2026-11-26T09:00:00Z'), rec('y', '2026-11-10T09:00:00Z')], server: null, days: 7 })
  assert.deepEqual(rows.map((r) => r.id), ['x'])
})

test('a pickup the server couldn’t collect keeps its reason', () => {
  const [r] = pickupsInPeriod({ ...base, records: [], server: [scan({ result: 'not_collected', reason: 'Gate locked' })], days: 7 })
  assert.equal(r.notCollectedReason, 'Gate locked')
})

test('rows grouped by day: Today, Yesterday, then dates', () => {
  const rows = pickupsInPeriod({ ...base, records: [], server: [scan({ id: 'a' }), scan({ id: 'b', scanned_at: '2026-11-29T10:00:00Z' }), scan({ id: 'c', scanned_at: '2026-11-24T10:00:00Z' })], days: 7 })
  const g = groupByDay(rows, today, dayOf)
  assert.deepEqual(g.map((x) => x.title), ['Today', 'Yesterday', 'Tue 24 Nov'])
})
