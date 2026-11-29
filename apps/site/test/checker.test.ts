// The "days since the pickup" checker on How it works: 7 days to disagree with a pickup.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verdict } from '../src/checker.ts'

test('3 days after: can still disagree, 4 days left', () => {
  const v = verdict(3)
  assert.equal(v.ok, true)
  assert.equal(v.title, 'Yes, you can still disagree.')
  assert.equal(v.text, 'You have 4 days left. Open the pickup and tap “This didn’t happen”.')
})
test('6 days after: 1 day left (singular)', () => {
  assert.equal(verdict(6).text, 'You have 1 day left. Open the pickup and tap “This didn’t happen”.')
})
test('7 days after: last day', () => {
  const v = verdict(7)
  assert.equal(v.ok, true)
  assert.equal(v.text, 'Today is your last day. Open the pickup and tap “This didn’t happen”.')
})
test('8 days after: too late', () => {
  const v = verdict(8)
  assert.equal(v.ok, false)
  assert.equal(v.title, 'Too late to disagree.')
  assert.equal(v.text, 'The 7 days have passed, so the record stands. You can still send the office a message if something is wrong.')
})
test('day label is singular for 1', () => {
  assert.equal(verdict(1).unit, 'day')
  assert.equal(verdict(0).unit, 'days')
})
