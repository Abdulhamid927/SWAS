import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countByDay, finishGuess, pathLength, streak, weekOf } from './homeStats.ts'

test('week runs Monday to Sunday around today', () => {
  // 8 Dec 2026 is a Tuesday
  assert.deepEqual(weekOf('2026-12-08'), ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
  assert.equal(weekOf('2026-12-13')[0], '2026-12-07') // Sunday stays in the same week
  assert.equal(weekOf('2026-12-14')[0], '2026-12-14') // Monday starts a new one
})

test('pickups counted per day', () => {
  const m = countByDay(['2026-12-07T08:00', '2026-12-07T09:00', '2026-12-08T08:00'], (x) => x.slice(0, 10))
  assert.equal(m.get('2026-12-07'), 2)
  assert.equal(m.get('2026-12-08'), 1)
})

test('streak: days in a row with pickups; today and Sundays without pickups don’t break it', () => {
  const c = new Map([['2026-12-07', 3], ['2026-12-05', 2], ['2026-12-04', 1], ['2026-12-02', 4]])
  // Tue 8 (none yet), Mon 7, Sun 6 (skipped), Sat 5, Fri 4, Thu 3 empty -> stops
  assert.equal(streak(c, '2026-12-08'), 3)
  assert.equal(streak(new Map(), '2026-12-08'), 0)
})

test('finish guess from the pace so far', () => {
  const t = ['2026-12-08T07:00:00Z', '2026-12-08T07:10:00Z', '2026-12-08T07:20:00Z']
  const now = Date.parse('2026-12-08T07:20:00Z')
  assert.equal(finishGuess(t, 6, now), Date.parse('2026-12-08T08:20:00Z'))
  assert.equal(finishGuess(t.slice(0, 1), 6, now), null)
  assert.equal(finishGuess(t, 0, now), null)
})

test('path length adds the legs', () => {
  const flat = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])
  assert.equal(pathLength([[0, 0], [0, 3], [4, 3]], flat), 7)
  assert.equal(pathLength([], flat), 0)
})
