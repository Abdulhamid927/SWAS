/* Run with: pnpm test (Node's own test runner; it reads TypeScript directly) */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codeFrom } from './code.ts'

test('a pasted email line gives the 6-digit code', () => {
  assert.equal(codeFrom('Subject: 123456 is your SWAS sign-in code'), '123456')
  assert.equal(codeFrom('12 34 56 78'), '123456')
  assert.equal(codeFrom('12a'), '12')
})
