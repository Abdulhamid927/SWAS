import { test } from 'node:test'
import assert from 'node:assert/strict'
import { strength } from './strength.ts'

test('an empty password has no bars', () => {
  assert.equal(strength(''), 0)
})

test('under 10 characters is one bar, the minimum is two', () => {
  assert.equal(strength('short'), 1)
  assert.equal(strength('a'.repeat(9)), 1)
  assert.equal(strength('a'.repeat(10)), 2)
})

test('longer passwords fill more bars, up to four', () => {
  assert.equal(strength('a'.repeat(14)), 3)
  assert.equal(strength('a'.repeat(18)), 4)
  assert.equal(strength('a short sentence is easy to remember'), 4)
})
