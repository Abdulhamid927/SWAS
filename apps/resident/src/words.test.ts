import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextPickupLine, pickupLine, statusWords, timeLagos, dayWords } from './words.ts'

test('pickup words', () => {
  assert.equal(nextPickupLine(null, '2026-11-25'), 'Not scheduled yet. The office will set your pickup days')
  assert.equal(nextPickupLine({ date: '2026-11-25', collectedAt: '2026-11-25T08:45:00Z' }, '2026-11-25'), 'Collected today at 9:45')
  assert.equal(nextPickupLine({ date: '2026-11-27', collectedAt: null }, '2026-11-25'), 'Friday 27 November')
  assert.equal(pickupLine({ date: '2026-11-24', status: 'not_collected', reason: 'Gate locked' } as any), 'Couldn’t collect: Gate locked')
  assert.equal(statusWords('in_progress'), 'We’re on it')
})

test('today, tomorrow and the other pickup states', () => {
  assert.equal(nextPickupLine({ date: '2026-11-25', collectedAt: null }, '2026-11-25'), 'Today')
  assert.equal(nextPickupLine({ date: '2026-11-26', collectedAt: null }, '2026-11-25'), 'Tomorrow')
  assert.equal(pickupLine({ date: '2026-11-24', status: 'collected', at: '2026-11-24T08:05:00Z' } as any), 'Collected at 9:05')
  assert.equal(pickupLine({ date: '2026-11-24', status: 'missed' } as any), 'Missed')
  assert.equal(pickupLine({ date: '2026-11-24', status: 'not_collected', reason: null } as any), 'Couldn’t collect')
  assert.equal(pickupLine({ date: '2026-11-27', status: 'pending' } as any), 'Not due yet')
  assert.equal(statusWords('open'), 'Open')
  assert.equal(statusWords('resolved'), 'Resolved')
})

test('times are Lagos time, and days read in words', () => {
  assert.equal(timeLagos('2026-11-25T23:30:00Z'), '0:30')
  assert.equal(dayWords('2026-11-27'), 'Fri 27 Nov')
})
