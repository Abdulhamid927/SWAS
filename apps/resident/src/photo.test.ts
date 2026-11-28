import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitInside } from './photo.ts'

test('photos keep their shape and fit the size', () => {
  assert.deepEqual(fitInside(4000, 3000, 1280), [1280, 960])
  assert.deepEqual(fitInside(800, 600, 1280), [800, 600])
})

test('tall photos fit too', () => {
  assert.deepEqual(fitInside(3000, 4000, 1280), [960, 1280])
  assert.deepEqual(fitInside(4000, 3000, 960), [960, 720])
})
