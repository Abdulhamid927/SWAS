/* End-to-end tests: a real server on a throwaway in-memory database, fictional data only */
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '../config'
import { Db } from '../db'
import { hashPassword, localDate } from '../lib'
import { MemoryMailer } from '../mailer'
import { createServer } from '../server'

const mailer = new MemoryMailer()
const lastCode = () => /^(\d{6}) /.exec(mailer.sent.at(-1)!.subject)![1]

let base = ''
let db: Db
let close: () => Promise<void>
const storage = mkdtempSync(join(tmpdir(), 'swas-test-'))
const ADMIN_PW = 'test-admin-password-1'

async function call(path: string, opts: { method?: string; body?: unknown; cookie?: string; token?: string; form?: FormData } = {}) {
  const headers: Record<string, string> = {}
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  if (opts.cookie) headers.cookie = opts.cookie
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  const res = await fetch(base + path, { method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'), headers, body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined) })
  const type = res.headers.get('content-type') ?? ''
  const data = type.includes('json') ? await res.json() : await res.text()
  return { status: res.status, data: data as any, res }
}

// A spot in Garki (fictional households placed around it)
const G: [number, number] = [9.0300, 7.4900]
const off = (m: number): [number, number] => [G[0] + m / 111_000, G[1]]
const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600_000).toISOString()

let cookie = ''
let collectorToken = ''
let collectorId = ''
let qr: string[] = []
const H1 = randomUUID()
const H2 = randomUUID()
const R1 = randomUUID()
const B1 = randomUUID()
const S_NEAR = randomUUID()
const S_FAR = randomUUID()
const REP = randomUUID()

before(async () => {
  db = await Db.open({})
  await db.query('insert into admins (username, name, password_hash) values ($1, $2, $3)', ['testadmin', 'Test Admin', await hashPassword(ADMIN_PW)])
  const app = await createServer(db, new Config(storage), { logger: false, mailer })
  await app.listen(0, '127.0.0.1')
  const addr = app.getHttpServer().address() as import('node:net').AddressInfo
  base = `http://127.0.0.1:${addr.port}`
  close = async () => {
    await app.close()
    await db.close()
    rmSync(storage, { recursive: true, force: true })
  }
})
after(async () => close())

describe('admin sign-in', () => {
  test('rejects a wrong password with a neutral message', async () => {
    const r = await call('/api/auth/login', { body: { username: 'testadmin', password: 'nope' } })
    assert.equal(r.status, 401)
    assert.equal(r.data.message, 'Wrong username or password.')
  })
  test('pages need a session', async () => {
    assert.equal((await call('/api/collectors')).status, 401)
  })
  test('signs in and sets an httpOnly cookie', async () => {
    const r = await call('/api/auth/login', { body: { username: 'TestAdmin', password: ADMIN_PW } })
    assert.equal(r.status, 200)
    const set = r.res.headers.get('set-cookie') ?? ''
    assert.match(set, /swas_session=/)
    assert.match(set, /HttpOnly/i)
    cookie = set.split(';')[0]
    assert.equal((await call('/api/auth/me', { cookie })).data.admin.username, 'testadmin')
  })
})

describe('collectors and their app accounts', () => {
  test('admin adds a collector by email; no password is made', async () => {
    const r = await call('/api/collectors', { cookie, body: { name: 'Test Collector One', phone: '0800 000 0001', email: 'one@test.example' } })
    assert.equal(r.status, 201)
    assert.match(r.data.collector.code, /^COL-\d{3}$/)
    assert.equal(r.data.tempPassword, undefined)
    collectorId = r.data.collector.id
  })
  test("an email the admin didn't add gets no code", async () => {
    const r = await call('/app/auth/request-code', { body: { email: 'stranger@test.example' } })
    assert.equal(r.status, 404)
    assert.equal(r.data.code, 'not_on_team')
    assert.equal(mailer.sent.length, 0)
  })
  test("the collector gets a code by email, and can't ask again straight away", async () => {
    const r = await call('/app/auth/request-code', { body: { email: 'ONE@test.example' } })
    assert.equal(r.status, 200)
    assert.equal(r.data.resendInSeconds, 60)
    assert.equal(mailer.sent.length, 1)
    assert.equal(mailer.sent[0].to, 'one@test.example')
    const again = await call('/app/auth/request-code', { body: { email: 'one@test.example' } })
    assert.equal(again.status, 429)
    assert.equal(again.data.code, 'wait')
  })
  test('a wrong code is refused and says how many tries are left', async () => {
    const good = lastCode()
    const bad = good === '000000' ? '111111' : '000000'
    const r = await call('/app/auth/verify', { body: { email: 'one@test.example', code: bad } })
    assert.equal(r.status, 400)
    assert.equal(r.data.code, 'wrong')
    assert.match(r.data.message, /4 tries left/)
  })
  test('the right code signs the app in', async () => {
    const r = await call('/app/auth/verify', { body: { email: 'one@test.example', code: lastCode() } })
    assert.equal(r.status, 200)
    assert.equal(r.data.collector.email, 'one@test.example')
    collectorToken = r.data.token
    assert.equal((await call('/app/me', { token: collectorToken })).data.collector.name, 'Test Collector One')
    // A used code can't be used twice
    assert.equal((await call('/app/auth/verify', { body: { email: 'one@test.example', code: lastCode() } })).status, 400)
    const list = await call('/api/collectors', { cookie })
    assert.ok(list.data.collectors.find((c: { id: string }) => c.id === collectorId).first_signed_in_at)
  })
  test('the app can\'t reach admin pages', async () => {
    assert.equal((await call('/api/collectors', { token: collectorToken })).status, 401)
  })
})

describe('collectors who sign up in the app', () => {
  let newId = ''
  let token = ''
  test('sign-up emails a code to confirm the email, and gives no sign-in yet', async () => {
    const r = await call('/app/auth/sign-up', { body: { name: 'Test Signup Two', phone: '0800 000 0002', email: 'Two@Test.example' } })
    assert.equal(r.status, 200)
    assert.equal(r.data.purpose, 'verify')
    assert.equal(r.data.token, undefined)
    assert.equal(mailer.sent.at(-1)!.to, 'two@test.example')
    assert.match(mailer.sent.at(-1)!.subject, /confirms your SWAS email/)
    // Not on the admin list until the email is confirmed
    const list = await call('/api/collectors', { cookie })
    assert.equal(list.data.collectors.find((c: { email: string }) => c.email === 'two@test.example'), undefined)
  })
  test('an existing account can’t sign up again', async () => {
    const r = await call('/app/auth/sign-up', { body: { name: 'Someone', phone: '0800 000 0009', email: 'one@test.example' } })
    assert.equal(r.status, 409)
    assert.equal(r.data.code, 'exists')
  })
  test('the right code confirms the email and waits for an admin', async () => {
    const r = await call('/app/auth/verify', { body: { email: 'two@test.example', code: lastCode() } })
    assert.equal(r.status, 200)
    assert.equal(r.data.pending, true)
    assert.equal(r.data.token, undefined)
    const list = await call('/api/collectors', { cookie })
    const c = list.data.collectors.find((x: { email: string }) => x.email === 'two@test.example')
    assert.equal(c.status, 'pending')
    assert.equal(c.active, false)
    newId = c.id
    // Asking for a sign-in code now says it's waiting
    const again = await call('/app/auth/request-code', { body: { email: 'two@test.example' } })
    assert.equal(again.status, 401)
    assert.equal(again.data.code, 'pending')
  })
  test('admin approves: they get an email and can sign in', async () => {
    const r = await call(`/api/collectors/${newId}/approve`, { cookie, method: 'POST' })
    assert.equal(r.status, 200)
    assert.equal(r.data.emailed, true)
    assert.match(mailer.sent.at(-1)!.subject, /approved/)
    assert.equal((await call(`/api/collectors/${newId}/approve`, { cookie, method: 'POST' })).status, 404)
    // Pretend the 60-second wait since the confirm-email code has passed
    await db.query(`update login_codes set created_at = created_at - interval '2 minutes'`)
    assert.equal((await call('/app/auth/request-code', { body: { email: 'two@test.example' } })).status, 200)
    const v = await call('/app/auth/verify', { body: { email: 'two@test.example', code: lastCode() } })
    assert.equal(v.status, 200)
    token = v.data.token
    assert.ok(token)
  })
  test('a declined sign-up can’t sign in and leaves the list', async () => {
    await call('/app/auth/sign-up', { body: { name: 'Test Signup Three', phone: '0800 000 0003', email: 'three@test.example' } })
    await call('/app/auth/verify', { body: { email: 'three@test.example', code: lastCode() } })
    const id = (await call('/api/collectors', { cookie })).data.collectors.find((x: { email: string }) => x.email === 'three@test.example').id
    assert.equal((await call(`/api/collectors/${id}/decline`, { cookie, method: 'POST' })).status, 200)
    const r = await call('/app/auth/request-code', { body: { email: 'three@test.example' } })
    assert.equal(r.data.code, 'declined')
    assert.equal((await call('/api/collectors', { cookie })).data.collectors.find((x: { id: string }) => x.id === id), undefined)
  })
  test('the phone shares its position and the dashboard sees it live', async () => {
    const t0 = Date.now() - 60_000
    assert.equal((await call('/app/position', { token, body: { lat: G[0], lng: G[1], accuracy: 8, at: new Date(t0).toISOString() } })).status, 200)
    // Too soon after the last one: skipped
    assert.equal((await call('/app/position', { token, body: { lat: G[0], lng: G[1], at: new Date(t0 + 3000).toISOString() } })).data.skipped, true)
    await call('/app/position', { token, body: { lat: off(40)[0], lng: G[1], accuracy: 6, at: new Date(t0 + 30_000).toISOString() } })
    assert.equal((await call('/app/position', { body: { lat: G[0], lng: G[1] } })).status, 401)
    const live = await call('/api/collectors/live', { cookie })
    assert.equal(live.status, 200)
    const me = live.data.collectors.find((c: { id: string }) => c.id === newId)
    assert.equal(me.trail.length, 2)
    assert.ok(Math.abs(me.lat - off(40)[0]) < 1e-9)
    assert.equal((await call('/api/collectors/live', { token })).status, 401)
  })
})

describe('field sync', () => {
  test('admin creates QR labels', async () => {
    const r = await call('/api/qr/generate', { cookie, body: { count: 3 } })
    qr = r.data.codes
    assert.deepEqual(qr, ['QR-0001', 'QR-0002', 'QR-0003'])
  })

  test('registers households, a consented resident, a bin and scans', async () => {
    const yesterday = new Date(Date.now() - 24 * 3600_000)
    const ydow = new Date(`${localDate(yesterday)}T00:00:00Z`).getUTCDay()
    const r = await call('/app/sync', {
      token: collectorToken,
      body: {
        appVersion: '0.1.0',
        pendingAfter: 2,
        properties: [
          { id: H1, address: 'Plot 1, Test Street', lat: G[0], lng: G[1], days: [ydow, 3, 3], registeredAt: daysAgo(3) },
          { id: H2, address: 'Plot 2, Test Street', lat: off(10)[0], lng: G[1], days: [1], registeredAt: daysAgo(3) },
        ],
        residents: [
          { id: R1, propertyId: H1, fullName: 'Test Resident', phone: '0800 000 1111', consent: true, consentAt: daysAgo(3) },
          { id: randomUUID(), propertyId: H2, fullName: 'No Consent', phone: '0800 000 2222', consent: false, consentAt: daysAgo(3) },
        ],
        bins: [
          { id: B1, propertyId: H1, wasteType: 'General', size: '240 L', qrCode: qr[0], lat: G[0], lng: G[1], createdAt: daysAgo(3) },
          { id: randomUUID(), propertyId: H2, wasteType: 'General', size: '240 L', qrCode: 'QR-9999', lat: G[0], lng: G[1], createdAt: daysAgo(3) },
        ],
        scans: [
          { id: S_NEAR, binId: B1, scannedAt: new Date().toISOString(), lat: off(20)[0], lng: G[1] },
          { id: S_FAR, qrCode: qr[0], scannedAt: new Date().toISOString(), lat: off(300)[0], lng: G[1] },
        ],
        reports: [{ id: REP, kind: 'Overflow', binId: B1, note: 'Test overflow', reportedAt: new Date().toISOString() }],
      },
    })
    assert.equal(r.status, 200)
    assert.equal(r.data.accepted.properties.length, 2)
    assert.equal(r.data.accepted.residents.length, 1)
    assert.equal(r.data.accepted.bins.length, 1)
    assert.equal(r.data.accepted.scans.length, 2)
    const reasons = r.data.rejected.map((x: any) => x.reason.split(':')[0]).sort()
    assert.deepEqual(reasons, ['consent_missing', 'unknown_qr'])
  })

  test('sending the same batch again stores nothing twice', async () => {
    const r = await call('/app/sync', { token: collectorToken, body: { scans: [{ id: S_NEAR, binId: B1, scannedAt: new Date().toISOString(), lat: G[0], lng: G[1] }] } })
    assert.deepEqual(r.data.accepted.scans, [S_NEAR])
    assert.equal((await db.one<{ n: number }>('select count(*)::int as n from scans'))!.n, 2)
  })

  test('the server decides verified vs unverified by distance, and flags the near-duplicate', async () => {
    const log = await call('/api/collections', { cookie })
    const byId = Object.fromEntries(log.data.scans.map((s: any) => [s.id, s]))
    assert.equal(byId[S_NEAR].result, 'collected')
    assert.equal(byId[S_FAR].result, 'unverified')
    assert.ok(byId[S_FAR].distance_m > 250)
    const dup = await db.one('select possible_duplicate_of from properties where id = $1', [H2])
    assert.equal(dup.possible_duplicate_of, H1)
  })

  test('QR label is now linked and can\'t be reused', async () => {
    const r = await call('/app/sync', { token: collectorToken, body: { bins: [{ id: randomUUID(), propertyId: H2, wasteType: 'General', size: '240 L', qrCode: qr[0], lat: G[0], lng: G[1], createdAt: new Date().toISOString() }] } })
    assert.match(r.data.rejected[0].reason, /^qr_in_use/)
  })

  test('the dashboard sees last sync and records waiting', async () => {
    const r = await call('/api/collectors', { cookie })
    const c = r.data.collectors.find((x: any) => x.id === collectorId)
    assert.ok(c.last_sync_at)
    assert.equal(c.pending_count, 0)
    assert.equal(c.households, 2)
    assert.equal(c.app_version, '0.1.0')
  })
})

describe('schedules, missed pickups and the pilot summary', () => {
  test('a bin due yesterday with no scan is missed', async () => {
    const r = await call('/api/missed', { cookie })
    assert.ok(r.data.missed.some((m: any) => m.bin_id === B1 && m.date === localDate(Date.now() - 24 * 3600_000)))
  })
  test('the dashboard can list everything due on a day with its status', async () => {
    const day = localDate(Date.now() - 24 * 3600_000)
    const r = await call(`/api/due?from=${day}`, { cookie })
    assert.equal(r.status, 200)
    assert.ok(r.data.due.some((d: any) => d.bin_id === B1 && d.status === 'missed'))
    const h = await call('/api/health')
    assert.equal(h.data.dataset, 'pilot')
  })

  test('custom days can be set per household', async () => {
    const r = await call(`/api/households/${H2}/days`, { cookie, method: 'PUT', body: { days: [5, 1, 1] } })
    assert.deepEqual(r.data.household.collection_days, [1, 5])
  })
  test('admin can move a household between rounds and set its access note', async () => {
    type H = { id: string; collector_id: string | null; collector_name: string | null; access_note: string | null }
    const find = async () => (await call('/api/households', { cookie })).data.households.find((h: H) => h.id === H2) as H
    // Registered by the collector, so it starts on their round
    assert.equal((await find()).collector_id, collectorId)
    assert.equal((await find()).collector_name, 'Test Collector One')
    let r = await call(`/api/households/${H2}/round`, { cookie, method: 'PUT', body: { accessNote: '  Ask the security man at the gate ' } })
    assert.equal(r.data.household.access_note, 'Ask the security man at the gate')
    // The collector's phone gets the note at its next sync
    const boot = await call('/app/bootstrap', { token: collectorToken })
    assert.equal(boot.data.households.find((h: H) => h.id === H2).access_note, 'Ask the security man at the gate')
    // Off every round, then back; an unknown collector is refused
    r = await call(`/api/households/${H2}/round`, { cookie, method: 'PUT', body: { collectorId: null } })
    assert.equal(r.data.household.collector_id, null)
    assert.equal((await find()).collector_name, null)
    assert.equal((await call(`/api/households/${H2}/round`, { cookie, method: 'PUT', body: { collectorId: randomUUID() } })).status, 404)
    assert.equal((await call(`/api/households/${H2}/round`, { cookie, method: 'PUT', body: { accessNote: 'x'.repeat(201) } })).status, 400)
    r = await call(`/api/households/${H2}/round`, { cookie, method: 'PUT', body: { collectorId, accessNote: '' } })
    assert.equal(r.data.household.collector_id, collectorId)
    assert.equal(r.data.household.access_note, null)
    // The collector's app can't change rounds
    assert.equal((await call(`/api/households/${H2}/round`, { token: collectorToken, method: 'PUT', body: { collectorId: null } })).status, 401)
  })
  test('summary adds it all up', async () => {
    const r = await call('/api/summary', { cookie })
    assert.equal(r.data.totals.households, 2)
    assert.equal(r.data.totals.residentsWithConsent, 1)
    assert.equal(r.data.collection.scansVerified, 1)
    assert.equal(r.data.collection.scansUnverified, 1)
    assert.ok(r.data.collection.missed >= 1)
    assert.equal(r.data.reports.total, 1)
    assert.equal(r.data.series.length, 30)
  })
  test('collections log exports as CSV', async () => {
    const r = await call('/api/collections?format=csv', { cookie })
    assert.match(r.res.headers.get('content-type') ?? '', /text\/csv/)
    assert.match(r.data, /Collected \(GPS verified\)/)
  })
})

describe('photos, consent and data requests', () => {
  test('a photo is refused before its record has synced, then accepted and served to admins', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])
    const form = (owner: string) => {
      const f = new FormData()
      f.set('id', randomUUID())
      f.set('ownerType', 'report')
      f.set('ownerId', owner)
      f.set('file', new Blob([jpeg], { type: 'image/jpeg' }), 'p.jpg')
      return f
    }
    assert.equal((await call('/app/photos', { token: collectorToken, form: form(randomUUID()) })).status, 409)
    const ok = await call('/app/photos', { token: collectorToken, form: form(REP) })
    assert.equal(ok.status, 200)
    const rep = await call(`/api/reports/${REP}`, { cookie })
    assert.equal(rep.data.photos.length, 1)
    const img = await fetch(`${base}/api/photos/${rep.data.photos[0].id}`, { headers: { cookie } })
    assert.equal(img.headers.get('content-type'), 'image/jpeg')
    assert.equal((await fetch(`${base}/api/photos/${rep.data.photos[0].id}`)).status, 401)
  })
  test('the household page shows who recorded consent and when', async () => {
    const r = await call(`/api/households/${H1}`, { cookie })
    assert.equal(r.data.residents[0].consent, true)
    assert.equal(r.data.residents[0].consent_by_name, 'Test Collector One')
    assert.ok(r.data.residents[0].consent_at)
  })
  test('export, then erase a resident on request', async () => {
    const ex = await call(`/api/households/${H1}/export`, { cookie })
    assert.equal(ex.data.residents[0].full_name, 'Test Resident')
    const er = await call(`/api/residents/${R1}/erase`, { cookie, body: { reason: 'Resident asked by phone' } })
    assert.equal(er.status, 200)
    const after = await call(`/api/households/${H1}`, { cookie })
    assert.equal(after.data.residents[0].full_name, null)
    assert.ok(after.data.residents[0].erased_at)
  })
})

describe('areas and notifications', () => {
  test('drawing an area places the households inside it', async () => {
    const d = 0.002
    const r = await call('/api/areas', { cookie, body: { name: 'Test area', polygon: [[G[0] - d, G[1] - d], [G[0] - d, G[1] + d], [G[0] + d, G[1] + d], [G[0] + d, G[1] - d]] } })
    assert.equal(r.status, 201)
    assert.equal(r.data.households.moved, 2)
  })
  test('real events become notifications', async () => {
    const r = await call('/api/events', { cookie })
    const kinds = r.data.events.map((e: any) => e.kind)
    for (const k of ['collector', 'qr', 'duplicate', 'report', 'unverified', 'resident_erased']) assert.ok(kinds.includes(k), k)
    assert.ok(r.data.unread > 0)
    await call('/api/events/read-all', { cookie, body: {} })
    assert.equal((await call('/api/events', { cookie })).data.unread, 0)
  })
})

describe('passwords and sign-out', () => {
  test('admin changes password; the old one stops working', async () => {
    assert.equal((await call('/api/auth/password', { cookie, body: { current: ADMIN_PW, next: 'short' } })).status, 400)
    assert.equal((await call('/api/auth/password', { cookie, body: { current: ADMIN_PW, next: 'a-new-long-password' } })).status, 200)
    assert.equal((await call('/api/auth/login', { body: { username: 'testadmin', password: ADMIN_PW } })).status, 401)
  })
  test("admin can sign a collector's phone out", async () => {
    assert.equal((await call(`/api/collectors/${collectorId}/sign-out`, { cookie, body: {} })).status, 200)
    assert.equal((await call('/app/me', { token: collectorToken })).status, 401)
    // Sign back in for the next test (skip the 60-second wait)
    await db.query("update login_codes set created_at = created_at - interval '2 minutes'")
    await call('/app/auth/request-code', { body: { email: 'one@test.example' } })
    collectorToken = (await call('/app/auth/verify', { body: { email: 'one@test.example', code: lastCode() } })).data.token
    assert.equal((await call('/app/me', { token: collectorToken })).status, 200)
  })
  test('deactivating a collector signs their phone out', async () => {
    await call(`/api/collectors/${collectorId}/deactivate`, { cookie, body: {} })
    assert.equal((await call('/app/bootstrap', { token: collectorToken })).status, 401)
  })
  test('logout ends the session', async () => {
    await call('/api/auth/logout', { cookie, body: {} })
    assert.equal((await call('/api/auth/me', { cookie })).status, 401)
  })
  test('five wrong passwords lock the account briefly', async () => {
    for (let i = 0; i < 5; i++) await call('/api/auth/login', { body: { username: 'testadmin', password: 'wrong' } })
    assert.equal((await call('/api/auth/login', { body: { username: 'testadmin', password: 'a-new-long-password' } })).status, 429)
  })
})
