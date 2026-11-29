// What the contact form shows for each answer from POST /res/contact.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sendContact, OFFLINE, type ContactForm } from '../src/send.ts'

const form: ContactForm = { name: 'Ada Test', email: 'ada@example.com', phone: '', topic: 'missed', message: 'The truck did not come today.', website: '' }
const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

test('200: sent', async () => {
  assert.deepEqual(await sendContact(form, reply(200, { ok: true })), { kind: 'sent' })
})
test('400: the message goes under its field', async () => {
  const r = await sendContact(form, reply(400, { statusCode: 400, message: 'email: Enter a valid email address' }))
  assert.deepEqual(r, { kind: 'field', field: 'email', text: 'Enter a valid email address' })
})
test('429: the server message is shown', async () => {
  const r = await sendContact(form, reply(429, { code: 'too_many', message: 'Too many messages from this connection. Please try again in an hour or call the office.' }))
  assert.deepEqual(r, { kind: 'error', text: 'Too many messages from this connection. Please try again in an hour or call the office.' })
})
test('network failure: the offline line', async () => {
  const r = await sendContact(form, async () => { throw new TypeError('Failed to fetch') })
  assert.deepEqual(r, { kind: 'error', text: OFFLINE })
  assert.equal(OFFLINE, 'We couldn’t send your message. Check your connection and try again.')
})
test('the empty phone is left out and the body is JSON', async () => {
  let sent: RequestInit | undefined
  await sendContact(form, async (_u: string, init?: RequestInit) => { sent = init; return new Response('{"ok":true}', { status: 200 }) })
  const body = JSON.parse(String(sent?.body))
  assert.equal(body.phone, undefined)
  assert.equal(body.topic, 'missed')
  assert.equal(sent?.method, 'POST')
})
