/* Locked-phone alerts: who gets them, when, and only once. Real database in memory; sending is replaced so nothing leaves the PC. Fictional data. */
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import webpush from 'web-push'
import { Db } from '../db'
import { pushAfterPosition, pushAfterScans, pushKeys } from '../push'

let db: Db
const sent: { endpoint: string; body: any }[] = []
const COL = randomUUID()
const NEAR = randomUUID() // 120 m from the collector, alerts on
const FAR = randomUUID() // 900 m away
const OFF = randomUUID() // 100 m away, but the resident turned alerts off
const at: [number, number] = [9.03, 7.49]
const north = (m: number): [number, number] => [at[0] + m / 111_000, at[1]]

before(async () => {
  db = await Db.open({})
  ;(webpush as any).sendNotification = async (sub: { endpoint: string }, payload: string) => {
    if (sub.endpoint.includes('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 })
    sent.push({ endpoint: sub.endpoint, body: JSON.parse(payload) })
    return { statusCode: 201 }
  }
  await db.query(`insert into collectors (id, name, phone, email, password_hash) values ($1, 'Musa Test', '0800', 'musa.test@example.com', 'x')`, [COL])
  const all = '{0,1,2,3,4,5,6}'
  for (const [id, m, notify, endpoint] of [
    [NEAR, 120, true, 'https://push.example/near'],
    [FAR, 900, true, 'https://push.example/far'],
    [OFF, 100, false, 'https://push.example/off'],
  ] as const) {
    const [lat, lng] = north(m)
    await db.query(`insert into properties (id, address, lat, lng, collection_days, registered_at, collector_id) values ($1, 'Test home', $2, $3, $4, now() - interval '30 days', $5)`, [id, lat, lng, all, COL])
    await db.query(`insert into bins (id, property_id, waste_type, size, lat, lng, created_at) values ($1, $2, 'General', '240 L', $3, $4, now() - interval '30 days')`, [randomUUID(), id, lat, lng])
    const acc = await db.one<{ id: string }>(`insert into resident_accounts (email, name, phone, property_id, status, notify_collected) values ($1, 'Test Resident', '0800', $2, 'approved', $3) returning id`, [`${m}.test@example.com`, id, notify])
    await db.query(`insert into push_subscriptions (resident_id, endpoint, p256dh, auth) values ($1, $2, 'p256dh-test-key-xxxxxxxx', 'auth-test-key')`, [acc!.id, endpoint])
  }
})
after(() => db.close?.())

test('push keys are made once and kept', async () => {
  const a = await pushKeys(db)
  assert.ok(a.publicKey.length > 60)
  assert.equal((await db.query(`select 1 from app_settings where key = 'vapid'`)).rows.length, 1)
})

test('"nearly there" goes only to waiting households within 200 m that want it, once a day', async () => {
  await pushAfterPosition(db, { id: COL, name: 'Musa Test' }, at)
  assert.deepEqual(sent.map((s) => s.endpoint), ['https://push.example/near'])
  assert.equal(sent[0].body.title, 'Musa is nearly at your house')
  assert.equal(sent[0].body.url, '/track')
  await pushAfterPosition(db, { id: COL, name: 'Musa Test' }, at)
  assert.equal(sent.length, 1)
})

test('"collected" goes after the pickup syncs, with the time and how close the scan was', async () => {
  const bin = await db.one<{ id: string }>('select id from bins where property_id = $1', [FAR])
  const id = randomUUID()
  await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, lat, lng, distance_m, result) values ($1, $2, $3, now(), 9.03, 7.49, 4.2, 'collected')`, [id, bin!.id, COL])
  await pushAfterScans(db, { name: 'Musa Test', code: 'COL-001' }, [id])
  const last = sent.at(-1)!
  assert.equal(last.endpoint, 'https://push.example/far')
  assert.equal(last.body.title, 'Your bin has been collected')
  assert.match(last.body.body, /by Musa \(COL-001\) · label scanned 4 m from your gate$/)
  // A collected household gets no "nearly there" afterwards
  const before = sent.length
  await pushAfterPosition(db, { id: COL, name: 'Musa Test' }, north(900))
  assert.equal(sent.length, before)
})

test('a phone the browser has forgotten is removed', async () => {
  await db.query(`update push_subscriptions set endpoint = 'https://push.example/gone' where endpoint = 'https://push.example/off'`)
  await db.query('update resident_accounts set notify_collected = true')
  await pushAfterPosition(db, { id: COL, name: 'Musa Test' }, north(100))
  assert.equal((await db.query(`select 1 from push_subscriptions where endpoint like '%gone'`)).rows.length, 0)
})
