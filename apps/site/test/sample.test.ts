import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SAMPLE, USE_SAMPLE, withSample } from '../src/sample.ts'

const NONE = { households: null, pickups: null, answered: null, verifiedPct: null, replyHours: null }

test('every counter has a sample figure, and samples are switched on for now', () => {
  assert.equal(USE_SAMPLE, true)
  for (const v of Object.values(SAMPLE)) assert.equal(typeof v, 'number')
})

test('counters without a real number get the sample figure, and say so', () => {
  const r = withSample(NONE)
  assert.deepEqual(r.stats, SAMPLE)
  assert.equal(r.sample, true)
})

test('a real number always wins over the sample', () => {
  const r = withSample({ ...NONE, pickups: 12_345 })
  assert.equal(r.stats.pickups, 12_345)
  assert.equal(r.stats.households, SAMPLE.households)
  assert.equal(r.sample, true)
  const all = withSample({ households: 600, pickups: 12_000, answered: 250, verifiedPct: 95, replyHours: 3.2 })
  assert.equal(all.sample, false)
})

test('with samples off, missing counters stay empty', () => {
  const r = withSample(NONE, false)
  assert.deepEqual(r.stats, NONE)
  assert.equal(r.sample, false)
})
