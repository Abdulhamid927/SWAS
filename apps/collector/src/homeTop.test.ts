/* Run with: pnpm test. What the calm top of Home says. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leftLine, progressPct, routeLength, syncNote } from './homeTop.ts'

test('big number is the stops left', () => {
  assert.deepEqual(leftLine(15, 10), { big: '10', label: 'stops left' })
  assert.deepEqual(leftLine(15, 1), { big: '1', label: 'stop left' })
})

test('no number when the round is done or empty', () => {
  assert.deepEqual(leftLine(15, 0), { big: null, label: 'All done for today' })
  assert.deepEqual(leftLine(0, 0), { big: null, label: 'No stops today' })
})

test('progress is a share of the round', () => {
  assert.equal(progressPct(5, 15), 33.3)
  assert.equal(progressPct(0, 0), 0)
  assert.equal(progressPct(15, 15), 100)
})

test('route length walks from me through the stops in order', () => {
  // 1 unit apart each, with a straight-line distance function
  const d = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1])
  assert.equal(routeLength([0, 0], [[0, 1], [0, 2], [0, 4]], d), 4)
  assert.equal(routeLength(null, [[0, 1]], d), null)
  assert.equal(routeLength([0, 0], [], d), null)
})

test('sync note only speaks up when something needs attention', () => {
  assert.equal(syncNote(true, 0), null)
  assert.equal(syncNote(true, 3), '3 pickups waiting to send')
  assert.equal(syncNote(true, 1), '1 pickup waiting to send')
  assert.equal(syncNote(false, 0), 'Offline · pickups are saved on this phone')
  assert.equal(syncNote(false, 2), 'Offline · 2 pickups saved on this phone')
})
