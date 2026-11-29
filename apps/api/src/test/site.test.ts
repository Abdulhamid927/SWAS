/* The public website's counters: each stays hidden (null) until it reaches its level */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gateStats, type RawStats } from '../site'

const zero: RawStats = { households: 0, pickups: 0, verifiedPickups: 0, answered: 0, residentReports: 0, replyHoursAvg: null }

test('below every level, nothing shows', () => {
  assert.deepEqual(gateStats({ households: 499, pickups: 9999, verifiedPickups: 8000, answered: 199, residentReports: 99, replyHoursAvg: 3 }),
    { households: null, pickups: null, answered: null, verifiedPct: null, replyHours: null })
})
test('at the levels, real numbers show', () => {
  assert.deepEqual(gateStats({ households: 500, pickups: 10000, verifiedPickups: 9100, answered: 200, residentReports: 100, replyHoursAvg: 23.94 }),
    { households: 500, pickups: 10000, answered: 200, verifiedPct: 91, replyHours: 23.9 })
})
test('verified share shows from 1,000 pickups, only at 90% or more', () => {
  assert.equal(gateStats({ ...zero, pickups: 1000, verifiedPickups: 900 }).verifiedPct, 90)
  assert.equal(gateStats({ ...zero, pickups: 1000, verifiedPickups: 899 }).verifiedPct, null)
  assert.equal(gateStats({ ...zero, pickups: 999, verifiedPickups: 999 }).verifiedPct, null)
})
test('reply time shows only under 24 hours', () => {
  assert.equal(gateStats({ ...zero, residentReports: 100, replyHoursAvg: 24 }).replyHours, null)
  assert.equal(gateStats({ ...zero, residentReports: 100, replyHoursAvg: null }).replyHours, null)
  assert.equal(gateStats({ ...zero, residentReports: 99, replyHoursAvg: 2 }).replyHours, null)
})
