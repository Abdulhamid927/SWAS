/* Run with: pnpm test (Node's own test runner; it reads TypeScript directly) */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { squareCrop } from './square.ts'

test('a wide picture is cropped from the middle, sideways', () => {
  assert.deepEqual(squareCrop(800, 600), { sx: 100, sy: 0, size: 600 })
})

test('a tall picture is cropped from the middle, up and down', () => {
  assert.deepEqual(squareCrop(600, 900), { sx: 0, sy: 150, size: 600 })
})

test('a square picture is used whole', () => {
  assert.deepEqual(squareCrop(500, 500), { sx: 0, sy: 0, size: 500 })
})
