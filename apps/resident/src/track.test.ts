import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alertFor, distanceWords, etaWords, expectedAt, headline, refreshMs, steps } from './track.ts'
import type { Track } from './types.ts'

const base: Track = {
  state: 'on_the_way', nextDate: '2026-12-08', home: [9.07, 7.48], collector: { lat: 9.073, lng: 7.48, at: '2026-12-08T08:00:00Z' },
  distanceM: 350, etaMin: 6, stopsBefore: 2, scannedAt: null, scannedM: null, reason: null,
  collectorName: 'Musa (COL-004)', firstName: 'Musa', round: { done: 12, total: 30, startedAt: '2026-12-08T06:10:00Z' }, notify: true, rating: null, refreshSec: 20,
}

test('distance and time words', () => {
  assert.equal(distanceWords(347), '350 m')
  assert.equal(distanceWords(4), '10 m')
  assert.equal(distanceWords(1240), '1.2 km')
  assert.equal(etaWords(base), 'about 6 min · 2 stops before you')
  assert.equal(etaWords({ etaMin: 1, stopsBefore: 0 }), 'about a minute · you’re next')
  assert.equal(expectedAt(Date.parse('2026-12-08T08:14:00Z'), 6), '9:20')
})

test('headlines', () => {
  assert.equal(headline(base).sub, 'Musa is on the way.')
  assert.equal(headline({ ...base, state: 'nearly' }).title, 'Musa is nearly here.')
  assert.equal(headline({ ...base, state: 'collected', scannedAt: '2026-12-08T08:21:00Z' }).sub, '9:21 today.')
  assert.equal(headline({ ...base, state: 'not_collected', reason: 'Gate locked' }).sub, 'Musa said: Gate locked')
})

test('the 4-step bar', () => {
  assert.deepEqual(steps({ state: 'not_started', distanceM: null }), [0, 0, 0, 0])
  assert.deepEqual(steps({ state: 'collected', distanceM: null }), [1, 1, 1, 1])
  const far = steps({ state: 'on_the_way', distanceM: 1900 })[1]
  const near = steps({ state: 'on_the_way', distanceM: 300 })[1]
  assert.ok(far < near && near <= 0.9)
})

test('alerts only on a change, and only when switched on', () => {
  const nearly = { ...base, state: 'nearly' as const }
  assert.equal(alertFor(null, nearly, true), null) // first look: no alert
  assert.equal(alertFor('on_the_way', nearly, false), null)
  assert.equal(alertFor('on_the_way', nearly, true)?.title, 'Musa is nearly at your house')
  assert.equal(alertFor('nearly', { ...base, state: 'collected', scannedAt: '2026-12-08T08:21:00Z' }, true)?.body, '9:21 by Musa (COL-004)')
  assert.equal(alertFor('nearly', nearly, true), null)
})

test('asks often only while the collector is coming', () => {
  assert.equal(refreshMs(base), 20_000)
  assert.equal(refreshMs({ ...base, state: 'collected' }), 120_000)
  assert.equal(refreshMs(null), 120_000)
})
