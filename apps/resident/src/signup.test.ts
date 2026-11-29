import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONSENT, partReady, type SignUpFields } from './signup.ts'

const blank: SignUpFields = { name: '', email: '', phone: '', address: '', pin: false, bins: 1, consent: false }
const part1 = { ...blank, name: 'Amina Bello', email: 'amina@example.com', phone: '0800 000 0001' }
const part2 = { ...part1, address: '12 Palm Close', pin: true }

test('step 1 needs a name, a real-looking email and a phone number', () => {
  assert.equal(partReady(1, blank), false)
  assert.equal(partReady(1, part1), true)
  assert.equal(partReady(1, { ...part1, email: 'amina@' }), false)
  assert.equal(partReady(1, { ...part1, phone: '123' }), false)
  assert.equal(partReady(1, { ...part1, name: 'A' }), false)
})

test('step 2 needs an address and a pin on the map', () => {
  assert.equal(partReady(2, part1), false)
  assert.equal(partReady(2, { ...part1, address: '12 Palm Close' }), false)
  assert.equal(partReady(2, part2), true)
})

test('step 3 needs at least one bin and the consent box', () => {
  assert.equal(partReady(3, part2), false)
  assert.equal(partReady(3, { ...part2, consent: true }), true)
  assert.equal(partReady(3, { ...part2, consent: true, bins: 0 }), false)
})

test('step 3 is only ready when the earlier steps are too', () => {
  assert.equal(partReady(3, { ...blank, consent: true }), false)
})

test('the consent wording names SWAS and not AEPB', () => {
  assert.match(CONSENT, /SWAS may keep/)
  assert.doesNotMatch(CONSENT, /AEPB/)
})
