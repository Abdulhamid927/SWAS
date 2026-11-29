import { test } from 'node:test'
import assert from 'node:assert/strict'
import { binsWords, codeFrom, monthLine, nextPickupLine, pickupLine, resultWords, statusWords, timeLagos, dayWords } from './words.ts'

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

test('this month reads in words, even when nothing is due yet', () => {
  assert.deepEqual(monthLine({ done: 0, due: 0 }), { strong: '', rest: 'No pickups due yet this month' })
  assert.deepEqual(monthLine({ done: 3, due: 4 }), { strong: '3 of 4', rest: ' pickups done' })
})

test('a pasted email line gives the 6-digit code', () => {
  assert.equal(codeFrom('Subject: 123456 is your SWAS sign-in code'), '123456')
  assert.equal(codeFrom('12a'), '12')
})

test('computer table words', () => {
  assert.equal(resultWords({ date: '2026-11-24', status: 'collected', at: '2026-11-24T08:05:00Z' } as any), 'Collected')
  assert.equal(resultWords({ date: '2026-11-24', status: 'not_collected', reason: 'Gate locked' } as any), 'Couldn’t collect: Gate locked')
  assert.equal(resultWords({ date: '2026-11-24', status: 'missed' } as any), 'Missed')
  assert.equal(binsWords([]), '')
  assert.equal(binsWords([{ wasteType: 'General', size: '240 L' }]), 'General, 240 L')
  assert.equal(binsWords([{ wasteType: 'General', size: '240 L' }, { wasteType: 'Recycling', size: '120 L' }]), 'All 2 bins')
})
