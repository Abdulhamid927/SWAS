import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canDispute, collectorShown, homeFrom, labelWords, monthStart, nextPickup } from '../residents'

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

test('the home screen window covers the whole month, even on the 31st', () => {
  assert.equal(monthStart('2026-10-31'), '2026-10-01')
  assert.equal(homeFrom('2026-10-31', '2020-01-01'), '2026-10-01') // 30 days back would be Oct 2
  assert.equal(homeFrom('2026-10-05', '2020-01-01'), '2026-09-06') // early in the month: last 30 days win
  assert.equal(homeFrom('2026-10-31', '2026-10-10'), '2026-10-10') // never before registration
})

test('a retired label shows as no label yet, printed or not', () => {
  assert.equal(labelWords({ state: 'retired', printed_at: null, delivered_at: null, placed_on: null }), 'No label yet')
  assert.equal(labelWords({ state: 'retired', printed_at: '2026-11-20', delivered_at: '2026-11-21', placed_on: 'bin' }), 'No label yet')
})
