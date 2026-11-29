import { test } from 'node:test'
import assert from 'node:assert/strict'
import { squareCrop } from './square.ts'

test('a wide photo is cropped to its centre square', () => {
  assert.deepEqual(squareCrop(800, 600), { sx: 100, sy: 0, size: 600 })
})

test('a tall photo is cropped to its centre square', () => {
  assert.deepEqual(squareCrop(600, 900), { sx: 0, sy: 150, size: 600 })
})

test('a square photo is kept whole', () => {
  assert.deepEqual(squareCrop(500, 500), { sx: 0, sy: 0, size: 500 })
})
