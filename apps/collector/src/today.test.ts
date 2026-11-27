/* Run with: pnpm test (Node's own test runner; it reads TypeScript directly) */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { todaysPickups } from './today.ts'

const today = '2026-11-27'
const dayOf = (iso: string) => iso.slice(0, 10)
const places: Record<string, { address: string; propertyId: string }> = {
  b1: { address: 'Plot 1, Test Close', propertyId: 'h1' },
  b2: { address: 'Plot 2, Test Close', propertyId: 'h2' },
}
const placeOf = (binId: string) => places[binId] ?? null
const base = { today, dayOf, placeOf, noLabelReason: 'Label not up yet' }
const server = (x: Partial<{ id: string; bin_id: string; result: 'collected' | 'unverified' | 'not_collected'; reason: string | null; scanned_at: string; distance_m: number | null; mine: boolean }>) => ({
  id: 's1', bin_id: 'b1', result: 'collected' as const, reason: null, scanned_at: '2026-11-27T08:45:18Z', distance_m: 12, mine: true, ...x,
})

test('after signing out and back in, today’s pickups come from the server', () => {
  const rows = todaysPickups({ ...base, records: [], serverToday: [server({})] })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, 's1')
  assert.equal(rows[0].address, 'Plot 1, Test Close')
  assert.equal(rows[0].propertyId, 'h1')
  assert.equal(rows[0].state, 'sent')
  assert.equal(rows[0].serverResult, 'collected')
})

test('a pickup on the phone and on the server shows once, with the server’s result', () => {
  const local = { id: 's1', binId: 'b1', propertyId: 'h1', address: 'Plot 1, Test Close', scannedAt: '2026-11-27T08:45:18Z', distanceM: 12, state: 'sent' as const }
  const rows = todaysPickups({ ...base, records: [local], serverToday: [server({ result: 'unverified' })] })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].serverResult, 'unverified')
})

test('pickups still waiting on the phone show too, newest first', () => {
  const waiting = { id: 'p2', binId: 'b2', propertyId: 'h2', address: 'Plot 2, Test Close', scannedAt: '2026-11-27T10:00:00Z', state: 'waiting' as const }
  const rows = todaysPickups({ ...base, records: [waiting], serverToday: [server({})] })
  assert.deepEqual(rows.map((r) => r.id), ['p2', 's1'])
})

test('other collectors’ pickups and other days are left out', () => {
  const yesterday = { id: 'old', binId: 'b1', propertyId: 'h1', address: 'Plot 1, Test Close', scannedAt: '2026-11-26T09:00:00Z', state: 'sent' as const }
  const rows = todaysPickups({ ...base, records: [yesterday], serverToday: [server({ mine: false })] })
  assert.equal(rows.length, 0)
})

test('couldn’t-collect and no-label pickups from the server keep their meaning', () => {
  const rows = todaysPickups({
    ...base,
    records: [],
    serverToday: [server({ id: 'a', result: 'not_collected', reason: 'Gate locked' }), server({ id: 'b', bin_id: 'b2', result: 'unverified', reason: 'Label not up yet', scanned_at: '2026-11-27T09:00:00Z' })],
  })
  const a = rows.find((r) => r.id === 'a')!
  const b = rows.find((r) => r.id === 'b')!
  assert.equal(a.notCollectedReason, 'Gate locked')
  assert.equal(b.noLabel, true)
  assert.equal(b.notCollectedReason, undefined)
})

test('a pickup at a bin no longer on the list still shows', () => {
  const rows = todaysPickups({ ...base, records: [], serverToday: [server({ bin_id: 'gone' })] })
  assert.equal(rows[0].address, 'A bin no longer on your list')
})
