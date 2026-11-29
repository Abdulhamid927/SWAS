/* Run with: pnpm test. Rules for the once-a-day pages. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayLine, firstName, greeting, reminderFor, shouldShowDaily } from './daily.ts'

test('greeting follows the hour', () => {
  assert.equal(greeting(5), 'Good morning')
  assert.equal(greeting(11), 'Good morning')
  assert.equal(greeting(12), 'Good afternoon')
  assert.equal(greeting(16), 'Good afternoon')
  assert.equal(greeting(17), 'Good evening')
  assert.equal(greeting(23), 'Good evening')
})

test('first name skips titles', () => {
  assert.equal(firstName('Mr Musa Bello'), 'Musa')
  assert.equal(firstName('Aisha Bello'), 'Aisha')
  assert.equal(firstName('  Dr. Emeka  '), 'Emeka')
  assert.equal(firstName(''), '')
  // Sample accounts are named like "Demo Amina Yusuf": same first name as the home screen
  assert.equal(firstName('Demo Amina Yusuf'), 'Amina')
  assert.equal(firstName('Demo Collector'), 'Demo')
})

test('day line counts stops', () => {
  assert.equal(dayLine(0, 0), 'No pickups on your round today')
  assert.equal(dayLine(1, 0), '1 stop today · 0 done')
  assert.equal(dayLine(18, 3), '18 stops today · 3 done')
})

test('reminder is the same all day and changes the next day', () => {
  assert.deepEqual(reminderFor('2026-11-29'), reminderFor('2026-11-29'))
  assert.notDeepEqual(reminderFor('2026-11-29'), reminderFor('2026-11-30'))
  assert.ok(reminderFor('2027-01-01').title.length > 0)
})

test('daily pages show once per Abuja day', () => {
  assert.equal(shouldShowDaily(() => null, '2026-11-29'), true)
  assert.equal(shouldShowDaily(() => '2026-11-29', '2026-11-29'), false)
  assert.equal(shouldShowDaily(() => '2026-11-28', '2026-11-29'), true)
})

test('blocked storage never shows the daily pages', () => {
  assert.equal(
    shouldShowDaily(() => {
      throw new Error('blocked')
    }, '2026-11-29'),
    false,
  )
})
