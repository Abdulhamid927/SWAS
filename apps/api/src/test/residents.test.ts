import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canDispute, collectorShown, labelWords, nextPickup } from '../residents'

// 2026-11-25 is a Wednesday (weekday 3)
test('next pickup is today, a later day this week, or none', () => {
  assert.equal(nextPickup([], '2026-11-25'), null)
  assert.equal(nextPickup([3], '2026-11-25'), '2026-11-25')
  assert.equal(nextPickup([1], '2026-11-25'), '2026-11-30')
  assert.equal(nextPickup([5, 1], '2026-11-25'), '2026-11-27')
})
test('disputes reach back 7 days and no further', () => {
  assert.equal(canDispute('2026-11-18', '2026-11-25'), true)
  assert.equal(canDispute('2026-11-17', '2026-11-25'), false)
  assert.equal(canDispute('2026-11-26', '2026-11-25'), false)
})
test('collectors show first name and code only', () => {
  assert.equal(collectorShown({ name: 'Amina Bello Yusuf', code: 'COL-004' }), 'Amina (COL-004)')
  assert.equal(collectorShown(null), 'Not assigned yet')
})
test('label state in resident words', () => {
  assert.equal(labelWords(null), 'No label yet')
  assert.equal(labelWords({ state: 'linked', printed_at: null, delivered_at: null, placed_on: null }), 'Waiting to print')
  assert.equal(labelWords({ state: 'linked', printed_at: '2026-11-20', delivered_at: null, placed_on: null }), 'On the way')
  assert.equal(labelWords({ state: 'linked', printed_at: '2026-11-20', delivered_at: '2026-11-21', placed_on: 'property' }), 'On the gate or wall')
})
