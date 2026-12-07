import { test } from 'node:test'
import assert from 'node:assert/strict'
import { track, type TrackInput } from '../tracking'

const now = Date.parse('2026-12-08T09:00:00Z')
const home: [number, number] = [9.07, 7.48]
const base: TrackInput = { now, dueToday: true, nextDate: '2026-12-08', home, scan: null, position: null, othersPending: [] }
// About 111 m per 0.001 degree of latitude
const north = (m: number) => ({ lat: home[0] + m / 111_000, lng: home[1], at: '2026-12-08T08:58:00Z' })

test('not a collection day: nothing about the collector', () => {
  const t = track({ ...base, dueToday: false, nextDate: '2026-12-11', position: north(300) })
  assert.equal(t.state, 'not_today')
  assert.equal(t.collector, null)
})

test('no recent position: not started (an old position is not shown)', () => {
  assert.equal(track(base).state, 'not_started')
  const old = track({ ...base, position: { ...north(300), at: '2026-12-08T08:40:00Z' } })
  assert.equal(old.state, 'not_started')
  assert.equal(old.collector, null)
})

test('on the way: distance, stops before and a time guess', () => {
  const t = track({ ...base, position: north(600), othersPending: [[home[0] + 300 / 111_000, home[1]], [home[0] + 2000 / 111_000, home[1]]] })
  assert.equal(t.state, 'on_the_way')
  assert.ok(Math.abs(t.distanceM! - 600) < 5)
  assert.equal(t.stopsBefore, 1)
  assert.equal(t.etaMin, Math.round((t.distanceM! / 1.2 + 120) / 60))
})

test('nearly there within 200 m', () => {
  assert.equal(track({ ...base, position: north(150) }).state, 'nearly')
})

test('collected: the time and how close the scan was, and no more position', () => {
  const t = track({ ...base, position: north(5), scan: { result: 'collected', at: '2026-12-08T08:59:00Z', distanceM: 4.4, reason: null } })
  assert.equal(t.state, 'collected')
  assert.equal(t.scannedM, 4)
  assert.equal(t.collector, null)
  const n = track({ ...base, scan: { result: 'not_collected', at: '2026-12-08T08:59:00Z', distanceM: 3, reason: 'Gate locked' } })
  assert.equal(n.state, 'not_collected')
  assert.equal(n.reason, 'Gate locked')
})

test('push: only households within 200 m get "nearly there"', async () => {
  const { nearlyHomes } = await import('../push')
  const homes = [{ id: 'a', lat: home[0] + 150 / 111_000, lng: home[1] }, { id: 'b', lat: home[0] + 400 / 111_000, lng: home[1] }]
  assert.deepEqual(nearlyHomes(home, homes).map((h) => h.id), ['a'])
})
