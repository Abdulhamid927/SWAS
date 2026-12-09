/* End-to-end tests: a real server on a throwaway in-memory database, fictional data only */
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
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

// Resident sign-in helpers, shared by the residents' describes
let residentToken = ''
async function residentSignIn(email: string) {
  assert.equal((await call('/res/auth/request-code', { body: { email } })).status, 200)
  return call('/res/auth/verify', { body: { email, code: lastCode() } })
}
/** Skips the 60-second wait by ageing Chidi's codes, then signs Chidi in again and returns the token */
async function residentSignIn2() {
  await db.query(`update login_codes set created_at = created_at - interval '2 minutes' where resident_id = (select id from resident_accounts where lower(email) = 'chidi.test@example.com')`)
  const v = await residentSignIn('chidi.test@example.com')
  assert.equal(v.status, 200)
  return v.data.token as string
}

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

describe('review queue', () => {
  const now = () => new Date().toISOString()
  const fix = (corrections: unknown[]) => call('/app/sync', { token: collectorToken, body: { corrections } })
  const review = async () => (await call('/api/review', { cookie })).data
  const C_SCAN = randomUUID()
  const C_SIZE = randomUUID()
  const C_ADDR = randomUUID()

  test('a collector asks to fix their own pickup, a bin size and an address; nothing changes yet', async () => {
    const r = await fix([
      { id: C_SCAN, kind: 'scan_result', targetId: S_FAR, to: 'collected', note: 'I was at the bin, GPS was slow', createdAt: now() },
      { id: C_SIZE, kind: 'bin_size', targetId: B1, to: '120 L', createdAt: now() },
      { id: C_ADDR, kind: 'address', targetId: H1, to: 'Plot 1A, Test Street', createdAt: now() },
    ])
    assert.deepEqual(r.data.accepted.corrections, [C_SCAN, C_SIZE, C_ADDR])
    assert.equal((await db.one('select result from scans where id = $1', [S_FAR])).result, 'unverified')
    assert.equal((await db.one('select size from bins where id = $1', [B1])).size, '240 L')
    const boot = await call('/app/bootstrap', { token: collectorToken })
    assert.equal(boot.data.myCorrections.find((c: any) => c.id === C_SIZE).status, 'pending')
  })

  test('the server refuses fixes that make no sense', async () => {
    const r = await fix([
      { id: randomUUID(), kind: 'waste_type', targetId: B1, to: 'General', createdAt: now() },
      { id: randomUUID(), kind: 'bin_size', targetId: B1, to: '1,100 L', createdAt: now() },
      { id: randomUUID(), kind: 'bin_size', targetId: randomUUID(), to: '120 L', createdAt: now() },
      { id: randomUUID(), kind: 'waste_type', targetId: B1, to: 'Glass', createdAt: now() },
      { id: randomUUID(), kind: 'scan_result', targetId: S_NEAR, to: 'not_collected', createdAt: now() },
    ])
    assert.deepEqual(r.data.rejected.map((x: any) => x.reason.split(':')[0]), ['no_change', 'already_waiting', 'unknown_record', 'bad_value', 'note_needed'])
  })

  test('admins see each request with the value before and after, in words', async () => {
    const counts = (await call('/api/review/counts', { cookie })).data
    assert.equal(counts.corrections, 3)
    const c = (await review()).corrections.find((x: any) => x.id === C_SCAN)
    assert.equal(c.from_words, 'Collected, GPS unverified')
    assert.equal(c.to_words, 'Collected')
    assert.equal(c.collector_name, 'Test Collector One')
    assert.equal(c.scan.bin_code.startsWith('BN-'), true)
  })

  test('approving applies the fix and keeps the original pickup result', async () => {
    assert.equal((await call(`/api/review/corrections/${C_SCAN}/approve`, { cookie, body: {} })).status, 200)
    const s = await db.one('select result, original_result from scans where id = $1', [S_FAR])
    assert.equal(s.result, 'collected')
    assert.equal(s.original_result, 'unverified')
    assert.equal((await call(`/api/review/corrections/${C_SIZE}/approve`, { cookie, body: {} })).status, 200)
    assert.equal((await db.one('select size from bins where id = $1', [B1])).size, '120 L')
    assert.equal((await call(`/api/review/corrections/${C_SIZE}/approve`, { cookie, body: {} })).status, 409)
  })

  test('rejecting needs a reason, changes nothing, and the collector sees why', async () => {
    assert.equal((await call(`/api/review/corrections/${C_ADDR}/reject`, { cookie, body: {} })).status, 400)
    assert.equal((await call(`/api/review/corrections/${C_ADDR}/reject`, { cookie, body: { note: 'The plot number on the gate is 1' } })).status, 200)
    assert.equal((await db.one('select address from properties where id = $1', [H1])).address, 'Plot 1, Test Street')
    const mine = (await call('/app/bootstrap', { token: collectorToken })).data.myCorrections.find((c: any) => c.id === C_ADDR)
    assert.equal(mine.status, 'rejected')
    assert.equal(mine.decision_note, 'The plot number on the gate is 1')
    assert.equal((await review()).decided.corrections.length, 3)
  })

  const H3 = randomUUID()
  const H4 = randomUUID()
  const B3 = randomUUID()
  const B4 = randomUUID()
  let labels: string[] = []
  test('possible duplicates show both households side by side', async () => {
    labels = (await call('/api/qr/generate', { cookie, body: { count: 3 } })).data.codes
    const far = off(800)
    await call('/app/sync', {
      token: collectorToken,
      body: {
        properties: [
          { id: H3, address: 'Plot 30, Merge Street', lat: far[0], lng: G[1], days: [2], registeredAt: daysAgo(2) },
          { id: H4, address: 'Plot 30 Merge St', lat: far[0] + 4 / 111_000, lng: G[1], days: [4], accessNote: 'Blue gate', registeredAt: daysAgo(1) },
        ],
        residents: [{ id: randomUUID(), propertyId: H4, fullName: 'Second Registration', phone: '0800 000 3333', consent: true, consentAt: daysAgo(1) }],
        bins: [
          { id: B3, propertyId: H3, wasteType: 'General', size: '240 L', qrCode: labels[0], lat: far[0], lng: G[1], createdAt: daysAgo(2) },
          { id: B4, propertyId: H4, wasteType: 'Recyclable', size: '120 L', qrCode: labels[1], lat: far[0], lng: G[1], createdAt: daysAgo(1) },
        ],
      },
    })
    const d = (await review()).duplicates.find((x: any) => x.id === H4)
    assert.equal(d.existing.id, H3)
    assert.ok(d.distance_m <= 5)
    assert.equal(d.incoming.bins.length, 1)
    assert.equal((await call('/api/review/counts', { cookie })).data.duplicates, 2)
  })

  test('same place: merging moves residents and bins to the household kept', async () => {
    const r = await call(`/api/review/duplicates/${H4}/merge`, { cookie, body: { keep: 'existing' } })
    assert.equal(r.status, 200)
    assert.equal(r.data.kept, H3)
    const gone = await db.one('select removed_at, merged_into from properties where id = $1', [H4])
    assert.ok(gone.removed_at)
    assert.equal(gone.merged_into, H3)
    const kept = (await call(`/api/households/${H3}`, { cookie })).data
    assert.equal(kept.bins.length, 2)
    assert.equal(kept.residents.length, 1)
    assert.equal(kept.household.access_note, 'Blue gate')
    assert.ok(!(await call('/api/households', { cookie })).data.households.some((h: any) => h.id === H4))
    assert.equal((await call(`/api/review/duplicates/${H4}/merge`, { cookie, body: { keep: 'existing' } })).status, 409)
  })

  test('a phone that still has the merged household sends records to the one kept', async () => {
    const lateBin = randomUUID()
    const rep = randomUUID()
    await call('/app/sync', {
      token: collectorToken,
      body: {
        bins: [{ id: lateBin, propertyId: H4, wasteType: 'Organic', size: '120 L', qrCode: labels[2], lat: off(800)[0], lng: G[1], createdAt: now() }],
        reports: [{ id: rep, kind: 'Full bin', propertyId: H4, reportedAt: now() }],
      },
    })
    assert.equal((await db.one('select property_id from bins where id = $1', [lateBin])).property_id, H3)
    assert.equal((await db.one('select property_id from reports where id = $1', [rep])).property_id, H3)
    assert.ok(!(await call('/app/bootstrap', { token: collectorToken })).data.households.some((h: any) => h.id === H4))
  })

  test('different places: the warning clears and both households stay', async () => {
    assert.equal((await call(`/api/review/duplicates/${H2}/separate`, { cookie, body: {} })).status, 200)
    const hs = (await call('/api/households', { cookie })).data.households
    assert.equal(hs.find((h: any) => h.id === H2).possible_duplicate_of, null)
    assert.ok(hs.some((h: any) => h.id === H1))
    assert.equal((await call(`/api/review/duplicates/${H2}/separate`, { cookie, body: {} })).status, 409)
    assert.deepEqual((await call('/api/review/counts', { cookie })).data, { duplicates: 0, corrections: 0, signups: 0, disputes: 0, residentReports: 0 })
  })

  test('every decision is in the audit log, with no resident names', async () => {
    const entries = (await call('/api/audit?limit=500', { cookie })).data.entries
    for (const a of ['duplicate.merge', 'duplicate.separate', 'correction.approve', 'correction.reject']) assert.ok(entries.some((e: any) => e.action === a), a)
    const merge = entries.find((e: any) => e.action === 'duplicate.merge')
    assert.match(merge.summary, /Plot 30 Merge St and Plot 30, Merge Street/)
    assert.ok(!JSON.stringify(entries).includes('Second Registration'))
    const appr = entries.find((e: any) => e.action === 'correction.approve' && /Bin size/.test(e.summary))
    assert.match(appr.summary, /240 L → 120 L/)
  })
})

describe('contractors', () => {
  let K = ''
  test('an admin adds a contractor; names are unique and details are checked', async () => {
    const r = await call('/api/contractors', { cookie, body: { name: 'Test Waste Ltd', contactName: 'Test Manager', phone: '0800 000 4444', email: 'ops@waste.example' } })
    assert.equal(r.status, 201)
    K = r.data.contractor.id
    assert.equal((await call('/api/contractors', { cookie, body: { name: 'test waste LTD' } })).status, 409)
    assert.equal((await call('/api/contractors', { cookie, body: { name: 'Other Ltd', email: 'not-an-email' } })).status, 400)
  })

  test('a collector is linked to one contractor', async () => {
    assert.equal((await call(`/api/collectors/${collectorId}/contractor`, { cookie, method: 'PUT', body: { contractorId: K } })).status, 200)
    const c = (await call('/api/collectors', { cookie })).data.collectors.find((x: any) => x.id === collectorId)
    assert.equal(c.contractor_name, 'Test Waste Ltd')
    assert.equal((await call(`/api/collectors/${collectorId}/contractor`, { cookie, method: 'PUT', body: { contractorId: randomUUID() } })).status, 400)
  })

  test('the scorecard adds up the work on its collectors’ rounds', async () => {
    const r = (await call('/api/contractors', { cookie })).data
    const k = r.contractors.find((x: any) => x.id === K)
    const homes = (await db.one('select count(*)::int as n from properties where collector_id = $1 and removed_at is null', [collectorId])).n
    const verified = (await db.one(`select count(*)::int as n from scans where collector_id = $1 and result = 'collected'`, [collectorId])).n
    assert.equal(k.stats.collectors, 1)
    assert.equal(k.stats.households, homes)
    assert.equal(k.stats.verified, verified)
    assert.equal(k.stats.due, k.stats.collected + k.stats.missed)
    assert.ok(k.stats.due > 0)
    assert.equal(k.stats.rate, k.stats.collected / k.stats.due)
    assert.equal(r.unassigned.households + k.stats.households, (await db.one('select count(*)::int as n from properties where collector_id is not null and removed_at is null')).n)
  })

  test('one contractor’s page shows each collector and every day', async () => {
    const d = (await call(`/api/contractors/${K}`, { cookie })).data
    assert.equal(d.contractor.name, 'Test Waste Ltd')
    assert.equal(d.collectors.length, 1)
    assert.equal(d.collectors[0].name, 'Test Collector One')
    assert.equal(d.series.length, 30)
    assert.equal(d.series.reduce((a: number, x: any) => a + x.due, 0), d.stats.due)
    assert.equal((await call(`/api/contractors/${randomUUID()}`, { cookie })).status, 404)
  })

  test('scorecards download as CSV', async () => {
    const one = await call(`/api/contractors/${K}?format=csv&from=2026-01-01&to=2026-01-31`, { cookie })
    assert.equal(one.status, 200)
    assert.match(one.res.headers.get('content-disposition') ?? '', /swas-scorecard-test-waste-ltd-2026-01-01-to-2026-01-31\.csv/)
    assert.match(one.data, /Scorecard: Test Waste Ltd/)
    assert.match(one.data, /Collection rate/)
    const all = await call('/api/contractors?format=csv', { cookie })
    assert.match(all.data, /Test Waste Ltd,Active/)
  })

  test('a switched-off contractor gets no new collectors, and can be switched back on', async () => {
    assert.equal((await call(`/api/contractors/${K}`, { cookie, method: 'PATCH', body: { name: 'Test Waste Services' } })).status, 200)
    await call(`/api/contractors/${K}/deactivate`, { cookie, body: {} })
    assert.equal((await call(`/api/collectors/${collectorId}/contractor`, { cookie, method: 'PUT', body: { contractorId: K } })).status, 400)
    await call(`/api/contractors/${K}/reactivate`, { cookie, body: {} })
    assert.equal((await call(`/api/collectors/${collectorId}/contractor`, { cookie, method: 'PUT', body: { contractorId: K } })).status, 200)
  })

  test('contractor changes are in the audit log', async () => {
    const entries = (await call('/api/audit?limit=500', { cookie })).data.entries
    for (const a of ['contractor.add', 'contractor.edit', 'contractor.deactivate', 'contractor.reactivate', 'collector.contractor']) assert.ok(entries.some((e: any) => e.action === a), a)
    assert.ok(entries.some((e: any) => /from no contractor to Test Waste Ltd/.test(e.summary)))
    assert.ok(entries.some((e: any) => e.action === 'contractor.edit' && e.before.name === 'Test Waste Ltd' && e.after.name === 'Test Waste Services'))
  })
})

describe('dashboard tools for households, bins and labels', () => {
  // A fictional spot in Wuse, away from the other test households
  const P: [number, number] = [9.0700, 7.4700]
  let L: string[] = []
  let house = ''
  let labelled = ''
  let bare = ''
  const bootBin = async (id: string) => (await call('/app/bootstrap', { token: collectorToken })).data.bins.find((b: any) => b.id === id)

  test('an admin adds a household with its bins, labels and a consenting resident', async () => {
    L = (await call('/api/qr/generate', { cookie, body: { count: 5 } })).data.codes
    const r = await call('/api/households', {
      cookie,
      body: { address: 'Plot 40, Dashboard Close', lat: P[0], lng: P[1], days: [2, 5], collectorId, resident: { fullName: 'Test Caller', phone: '0800 000 5555', consent: true }, bins: [{ wasteType: 'General', size: '240 L', qrCode: L[0].toLowerCase() }, { wasteType: 'Recyclable', size: '120 L' }] },
    })
    assert.equal(r.status, 201)
    house = r.data.household.id
    ;[labelled, bare] = r.data.bins.map((b: any) => b.id)
    const d = (await call(`/api/households/${house}`, { cookie })).data
    assert.equal(d.household.collector_id, collectorId)
    assert.equal(d.household.added_by_admin_name, 'Test Admin')
    assert.equal(d.residents[0].consent_by_name, 'Test Admin')
    assert.equal(d.bins.length, 2)
    assert.equal(d.bins[0].qr_code, L[0])
    assert.equal(d.bins[0].gps_locked_at, null, 'a bin placed on the map waits for its first scan')
    assert.equal((await call('/api/qr', { cookie })).data.codes.find((q: any) => q.code === L[0]).state, 'linked')
    // The collector's phone gets it, ready to scan
    assert.equal((await bootBin(labelled)).gps_locked, false)
  })

  test('the server refuses labels that are taken, unknown or used twice, and residents without consent', async () => {
    const base = { address: 'Plot 41, Dashboard Close', lat: P[0] + 0.01, lng: P[1], days: [1] }
    assert.equal((await call('/api/households', { cookie, body: { ...base, bins: [{ wasteType: 'General', size: '240 L', qrCode: L[0] }] } })).status, 400)
    assert.equal((await call('/api/households', { cookie, body: { ...base, bins: [{ wasteType: 'General', size: '240 L', qrCode: 'QR-99999' }] } })).status, 400)
    assert.equal((await call('/api/households', { cookie, body: { ...base, bins: [{ wasteType: 'General', size: '240 L', qrCode: L[1] }, { wasteType: 'General', size: '240 L', qrCode: L[1] }] } })).status, 400)
    assert.equal((await call('/api/households', { cookie, body: { ...base, resident: { fullName: 'No Consent', phone: '0800 000 6666', consent: false }, bins: [] } })).status, 400)
    assert.equal((await call('/api/households', { cookie, body: { ...base, collectorId: randomUUID(), bins: [] } })).status, 400)
    // Nothing half-saved
    assert.equal((await db.one(`select count(*)::int as n from properties where address = 'Plot 41, Dashboard Close'`)).n, 0)
  })

  test('the first good scan near the pin sets the bin’s exact spot; a far scan doesn’t', async () => {
    const far = [P[0] + 400 / 111_000, P[1]]
    const near = [P[0] + 40 / 111_000, P[1]]
    const s1 = randomUUID()
    const s2 = randomUUID()
    const s3 = randomUUID()
    await call('/app/sync', { token: collectorToken, body: { scans: [{ id: s1, qrCode: L[0], scannedAt: new Date().toISOString(), lat: far[0], lng: far[1], accuracy: 8 }] } })
    assert.equal((await db.one('select result from scans where id = $1', [s1])).result, 'unverified')
    assert.equal((await bootBin(labelled)).gps_locked, false)
    await call('/app/sync', { token: collectorToken, body: { scans: [{ id: s2, qrCode: L[0], scannedAt: new Date().toISOString(), lat: near[0], lng: near[1], accuracy: 8 }] } })
    assert.equal((await db.one('select result from scans where id = $1', [s2])).result, 'collected')
    const b = await bootBin(labelled)
    assert.equal(b.gps_locked, true)
    assert.ok(Math.abs(b.lat - near[0]) < 1e-9, 'the bin moved to where it was scanned')
    // From now on scans are checked against that exact spot
    await call('/app/sync', { token: collectorToken, body: { scans: [{ id: s3, qrCode: L[0], scannedAt: new Date().toISOString(), lat: P[0], lng: P[1], accuracy: 8 }] } })
    assert.equal((await db.one('select distance_m from scans where id = $1', [s3])).distance_m, 40)
  })

  test('a label goes on a bin that has none; replacing a label retires the old one for good', async () => {
    assert.equal((await call(`/api/bins/${bare}/qr`, { cookie, method: 'PUT', body: { qrCode: L[1] } })).status, 200)
    const r = await call(`/api/bins/${labelled}/qr`, { cookie, method: 'PUT', body: { qrCode: L[2] } })
    assert.equal(r.status, 200)
    assert.equal(r.data.replaced, L[0])
    const codes = (await call('/api/qr', { cookie })).data.codes
    assert.equal(codes.find((q: any) => q.code === L[0]).state, 'retired')
    assert.equal(codes.find((q: any) => q.code === L[2]).state, 'linked')
    assert.equal((await call(`/api/bins/${bare}/qr`, { cookie, method: 'PUT', body: { qrCode: L[0] } })).status, 400, 'a retired label never comes back')
    assert.equal((await call(`/api/bins/${bare}/qr`, { cookie, method: 'PUT', body: { qrCode: L[2] } })).status, 400, 'a label on another bin can’t move')
    // The old label's page still shows the bin it was on and the scans from its time there
    const old = (await call(`/api/qr/${L[0]}`, { cookie })).data
    assert.equal(old.onBinNow, false)
    assert.equal(old.bin.id, labelled)
    assert.equal(old.scans.length, 3)
    assert.match(old.label.retired_reason, new RegExp(`Replaced by ${L[2]}`))
    const now = (await call(`/api/qr/${L[2]}`, { cookie })).data
    assert.equal(now.onBinNow, true)
    assert.equal(now.scans.length, 0)
    assert.equal((await call('/api/qr/QR-99999', { cookie })).status, 404)
  })

  test('a bin’s size and waste type can change; a bin can be added to a household', async () => {
    const e = await call(`/api/bins/${bare}`, { cookie, method: 'PATCH', body: { size: '240 L' } })
    assert.equal(e.status, 200)
    assert.equal(e.data.bin.size, '240 L')
    assert.equal(e.data.bin.waste_type, 'Recyclable')
    assert.equal((await call(`/api/bins/${bare}`, { cookie, method: 'PATCH', body: { size: '50 L' } })).status, 400)
    const a = await call('/api/bins', { cookie, body: { propertyId: house, wasteType: 'Organic', size: '120 L', qrCode: L[3] } })
    assert.equal(a.status, 201)
    assert.match(a.data.bin.code, /^BN-\d{5}$/)
    assert.equal((await call(`/api/households/${house}`, { cookie })).data.bins.length, 3)
  })

  test('retiring a label on a bin leaves the bin waiting for a new one', async () => {
    const r = await call(`/api/qr/${L[1]}/retire`, { cookie, body: { reason: 'Label torn off' } })
    assert.equal(r.status, 200)
    assert.equal(r.data.binNeedsLabel.id, bare)
    const d = (await call(`/api/households/${house}`, { cookie })).data
    assert.equal(d.bins.find((b: any) => b.id === bare).qr_code, null)
    assert.equal((await call(`/api/qr/${L[1]}/retire`, { cookie, body: { reason: 'Again' } })).status, 400)
    assert.equal((await call(`/api/qr/${L[1]}`, { cookie })).data.bin.id, bare)
  })

  test('a retired bin can’t be edited or labelled', async () => {
    await call(`/api/bins/${bare}/retire`, { cookie, body: { reason: 'Bin stolen' } })
    assert.equal((await call(`/api/bins/${bare}`, { cookie, method: 'PATCH', body: { size: '120 L' } })).status, 404)
    assert.equal((await call(`/api/bins/${bare}/qr`, { cookie, method: 'PUT', body: { qrCode: L[4] } })).status, 400)
  })

  test('many households go on one collector’s round at once', async () => {
    const ids = (await call('/api/households', { cookie })).data.households.slice(0, 3).map((h: any) => h.id)
    const r = await call('/api/households/round', { cookie, body: { ids, collectorId } })
    assert.equal(r.status, 200)
    assert.equal(r.data.updated, ids.length)
    const off = await call('/api/households/round', { cookie, body: { ids: [house], collectorId: null } })
    assert.equal(off.data.updated, 1)
    assert.equal((await call(`/api/households/${house}`, { cookie })).data.household.collector_id, null)
    assert.equal((await call('/api/households/round', { cookie, body: { ids, collectorId: randomUUID() } })).status, 400)
    await call('/api/households/round', { cookie, body: { ids: [house], collectorId } })
  })

  test('every change is in the audit log, without the resident’s name', async () => {
    const entries = (await call('/api/audit?limit=500', { cookie })).data.entries
    for (const a of ['household.add', 'household.round_bulk', 'bin.add', 'bin.edit', 'bin.label', 'qr.retire']) assert.ok(entries.some((e: any) => e.action === a), a)
    assert.ok(entries.some((e: any) => e.summary === `Replaced label ${L[0]} with ${L[2]} on bin ${e.summary.split(' on bin ')[1]}`))
    assert.ok(entries.some((e: any) => e.action === 'household.round_bulk' && /households on Test Collector One/.test(e.summary)))
    assert.ok(!JSON.stringify(entries).includes('Test Caller'))
  })
})

describe('labels made at registration', () => {
  // Fictional spots in Garki, away from the other test households
  const Q: [number, number] = [9.0400, 7.4400]
  const at = (i: number): [number, number] => [Q[0] + i * 0.002, Q[1]]
  const label = async (code: string) => db.one('select code, state, printed_count, printed_at, delivered_at, placed_on from qr_codes where code = $1', [code])
  const add = (i: number, bins: unknown[], extra: Record<string, unknown> = {}) => call('/api/households', { cookie, body: { address: `Plot ${i}, Label Street`, lat: at(i)[0], lng: at(i)[1], days: [1], bins, ...extra } })
  let made: string[] = []
  let madeHouse = ''

  test('"new" makes a label for each bin, linked but not printed or delivered', async () => {
    const r = await add(1, [{ wasteType: 'General', size: '240 L', qrCode: 'new' }, { wasteType: 'Recyclable', size: '120 L', qrCode: 'New' }])
    assert.equal(r.status, 201)
    made = r.data.labelsMade
    madeHouse = r.data.household.id
    assert.equal(made.length, 2)
    assert.notEqual(made[0], made[1])
    for (const c of made) {
      assert.match(c, /^QR-\d{4,}$/)
      const l = await label(c)
      assert.equal(l.state, 'linked')
      assert.equal(l.printed_count, 0)
      assert.equal(l.delivered_at, null)
    }
    const d = (await call(`/api/households/${madeHouse}`, { cookie })).data
    assert.deepEqual(d.bins.map((b: any) => b.qr_code).sort(), [...made].sort())
  })

  test('a pre-printed label picked at registration counts as delivered on the bin', async () => {
    const [code] = (await call('/api/qr/generate', { cookie, body: { count: 1 } })).data.codes
    const r = await add(2, [{ wasteType: 'General', size: '240 L', qrCode: code }])
    assert.equal(r.status, 201)
    assert.deepEqual(r.data.labelsMade, [])
    const l = await label(code)
    assert.notEqual(l.delivered_at, null)
    assert.equal(l.placed_on, 'bin')
  })

  test('a good phone location locks the bins at once; a map pin or poor accuracy does not', async () => {
    const lockOf = async (r: any) => (await db.one('select gps_locked_at from bins where id = $1', [r.data.bins[0].id])).gps_locked_at
    assert.notEqual(await lockOf(await add(3, [{ wasteType: 'General', size: '240 L', qrCode: 'new' }], { accuracy: 12 })), null)
    assert.equal(await lockOf(await add(4, [{ wasteType: 'General', size: '240 L', qrCode: 'new' }], { accuracy: 80 })), null)
    assert.equal(await lockOf(await add(5, [{ wasteType: 'General', size: '240 L', qrCode: 'new' }])), null)
  })

  test('replacing a label with "new" retires the old one and makes a fresh undelivered label', async () => {
    const bin = (await call(`/api/households/${madeHouse}`, { cookie })).data.bins.find((b: any) => b.qr_code === made[0])
    const r = await call(`/api/bins/${bin.id}/qr`, { cookie, method: 'PUT', body: { qrCode: 'new' } })
    assert.equal(r.status, 200)
    const fresh = r.data.bin.qr_code
    assert.match(fresh, /^QR-\d{4,}$/)
    assert.notEqual(fresh, made[0])
    assert.equal((await label(made[0])).state, 'retired')
    const l = await label(fresh)
    assert.equal(l.state, 'linked')
    assert.equal(l.delivered_at, null)
    made[0] = fresh
  })

  test('adding a bin with "new" makes its label, waiting to print', async () => {
    const r = await call('/api/bins', { cookie, body: { propertyId: madeHouse, wasteType: 'Organic', size: '120 L', qrCode: 'NEW' } })
    assert.equal(r.status, 201)
    assert.match(r.data.bin.qr_code, /^QR-\d{4,}$/)
    const l = await label(r.data.bin.qr_code)
    assert.equal(l.state, 'linked')
    assert.equal(l.delivered_at, null)
    await call(`/api/bins/${r.data.bin.id}/retire`, { cookie, body: { reason: 'Test bin' } })
  })

  test('printing sets printed_at once', async () => {
    await call('/api/qr/printed', { cookie, body: { codes: [made[1]] } })
    const first = (await label(made[1])).printed_at
    assert.notEqual(first, null)
    await call('/api/qr/printed', { cookie, body: { codes: [made[1]] } })
    const l = await label(made[1])
    assert.equal(l.printed_count, 2)
    assert.equal(new Date(l.printed_at).getTime(), new Date(first).getTime())
  })

  test('the audit log says when labels were made', async () => {
    const entries = (await call('/api/audit?limit=500', { cookie })).data.entries
    assert.ok(entries.some((e: any) => e.action === 'household.add' && /Plot 1, Label Street .*with 2 bins; made 2 new labels/.test(e.summary)))
    assert.ok(entries.some((e: any) => e.action === 'bin.label' && e.summary.startsWith('Replaced label QR-') && e.summary.endsWith('(new label, waiting to print)')))
  })

  const queued = async (id: string) => (await call('/api/qr/queue', { cookie })).data.households.find((h: any) => h.id === id)
  let fresh = ''

  test('the queue lists households waiting to print, then to deliver', async () => {
    const r = await add(6, [{ wasteType: 'General', size: '240 L', qrCode: 'new' }, { wasteType: 'Organic', size: '120 L', qrCode: 'new' }], { district: 'Garki' })
    fresh = r.data.household.id
    const [a, b] = r.data.labelsMade
    let h = await queued(fresh)
    assert.equal(h.stage, 'print')
    assert.equal(h.address, 'Plot 6, Label Street')
    assert.equal(h.district, 'Garki')
    assert.deepEqual(h.labels.map((l: any) => l.code).sort(), [a, b].sort())
    assert.ok(h.labels.every((l: any) => l.bin_code && l.waste_type && l.size && l.printed_count === 0))
    await call('/api/qr/printed', { cookie, body: { codes: [a] } })
    assert.equal((await queued(fresh)).stage, 'print')
    await call('/api/qr/printed', { cookie, body: { codes: [b] } })
    h = await queued(fresh)
    assert.equal(h.stage, 'deliver')
    assert.ok(h.labels.every((l: any) => l.printed_at))
    const d = await call('/api/qr/delivered', { cookie, body: { labels: [{ code: a, placedOn: 'bin' }, { code: b, placedOn: 'property' }] } })
    assert.equal(d.status, 200)
    assert.equal(d.data.delivered, 2)
    assert.equal(await queued(fresh), undefined)
    const bins = (await call(`/api/households/${fresh}`, { cookie })).data.bins
    assert.deepEqual(bins.map((x: any) => x.placed_on).sort(), ['bin', 'property'])
    assert.ok(bins.every((x: any) => x.delivered_at && x.printed_count === 1))
  })

  test('delivering refuses unprinted, retired and unknown labels and saves nothing', async () => {
    // made[0] is on madeHouse's bin and was never printed; made[1] is printed
    const bad = await call('/api/qr/delivered', { cookie, body: { labels: [{ code: made[1], placedOn: 'bin' }, { code: made[0], placedOn: 'bin' }] } })
    assert.equal(bad.status, 400)
    assert.match(bad.data.message, /hasn.t been printed yet/)
    assert.equal((await label(made[1])).delivered_at, null)
    const old = (await db.one(`select code from qr_codes where state = 'retired' order by retired_at desc limit 1`)).code
    await call('/api/qr/printed', { cookie, body: { codes: [old] } })
    assert.equal((await call('/api/qr/delivered', { cookie, body: { labels: [{ code: old, placedOn: 'bin' }] } })).status, 400)
    assert.equal((await call('/api/qr/delivered', { cookie, body: { labels: [{ code: 'QR-99999', placedOn: 'bin' }] } })).status, 400)
    const [loose] = (await call('/api/qr/generate', { cookie, body: { count: 1 } })).data.codes
    await call('/api/qr/printed', { cookie, body: { codes: [loose] } })
    const r = await call('/api/qr/delivered', { cookie, body: { labels: [{ code: loose, placedOn: 'bin' }] } })
    assert.equal(r.status, 400)
    assert.match(r.data.message, /isn.t on a bin/)
    assert.equal((await call('/api/qr/delivered', { cookie, body: { labels: [] } })).status, 400)
  })

  test('placement can be changed after delivery', async () => {
    await call('/api/qr/delivered', { cookie, body: { labels: [{ code: made[1], placedOn: 'property' }] } })
    await call('/api/qr/delivered', { cookie, body: { labels: [{ code: made[1], placedOn: 'bin' }], deliveredAt: '2026-11-20T10:00:00.000Z' } })
    const d = (await call(`/api/qr/${made[1]}`, { cookie })).data.label
    assert.equal(d.placed_on, 'bin')
    assert.equal(d.delivered_by_name, 'Test Admin')
    assert.equal(new Date(d.delivered_at).toISOString(), '2026-11-20T10:00:00.000Z')
    const row = (await call('/api/qr', { cookie })).data.codes.find((q: any) => q.code === made[1])
    assert.equal(row.placed_on, 'bin')
    assert.equal(row.address, 'Plot 1, Label Street')
    assert.ok(row.waste_type && row.size && row.printed_at)
  })

  test('a replacement label brings the household back to the queue with only the new label', async () => {
    const bin = (await call(`/api/households/${fresh}`, { cookie })).data.bins[0]
    const r = await call(`/api/bins/${bin.id}/qr`, { cookie, method: 'PUT', body: { qrCode: 'new' } })
    const h = await queued(fresh)
    assert.equal(h.stage, 'print')
    assert.deepEqual(h.labels.map((l: any) => l.code), [r.data.bin.qr_code])
  })

  test('delivering is in the audit log', async () => {
    const entries = (await call('/api/audit?limit=500', { cookie })).data.entries
    assert.ok(entries.some((e: any) => e.action === 'qr.delivered' && /2 labels delivered at Plot 6, Label Street/.test(e.summary)))
  })

  // For the collector app: a household whose labels haven't reached it yet
  let waitHouse = ''
  let waitBin = ''
  let waitCode = ''
  const boot = async (id: string) => (await call('/app/bootstrap', { token: collectorToken })).data.bins.find((b: any) => b.id === id)
  const sync = (body: unknown) => call('/app/sync', { token: collectorToken, body })

  test('bootstrap tells the phone whether each label is delivered, where it is, and if it has had its first scan', async () => {
    const r = await add(7, [{ wasteType: 'General', size: '240 L', qrCode: 'new' }])
    waitHouse = r.data.household.id
    waitBin = r.data.bins[0].id
    waitCode = r.data.labelsMade[0]
    let b = await boot(waitBin)
    assert.equal(b.label_delivered, false)
    assert.equal(b.placed_on, null)
    assert.equal(b.first_scan_done, false)
    const gate = (await call(`/api/households/${fresh}`, { cookie })).data.bins.find((x: any) => x.placed_on === 'property')
    b = await boot(gate.id)
    assert.equal(b.label_delivered, true)
    assert.equal(b.placed_on, 'property')
    assert.equal(b.first_scan_done, false)
  })

  test('a pickup logged without a label is saved as unverified with the reason "Label not up yet"', async () => {
    const id = randomUUID()
    const r = await sync({ scans: [{ id, binId: waitBin, noLabel: true, scannedAt: new Date().toISOString(), lat: at(7)[0], lng: at(7)[1], accuracy: 5 }] })
    assert.deepEqual(r.data.accepted.scans, [id])
    const s = await db.one('select result, reason, distance_m from scans where id = $1', [id])
    assert.equal(s.result, 'unverified')
    assert.equal(s.reason, 'Label not up yet')
    assert.equal(s.distance_m, 0)
    assert.equal((await db.one('select gps_locked_at from bins where id = $1', [waitBin])).gps_locked_at, null, 'no lock without the label')
    // A no-label pickup must name the bin
    const r2 = await sync({ scans: [{ id: randomUUID(), qrCode: waitCode, noLabel: true, scannedAt: new Date().toISOString() }] })
    assert.equal(r2.data.rejected.length, 1)
    assert.match(r2.data.rejected[0].reason, /no_label_needs_bin/)
  })

  test('a no-label pickup synced after the label was delivered is still accepted', async () => {
    await call('/api/qr/printed', { cookie, body: { codes: [waitCode] } })
    await call('/api/qr/delivered', { cookie, body: { labels: [{ code: waitCode, placedOn: 'bin' }] } })
    const id = randomUUID()
    const r = await sync({ scans: [{ id, binId: waitBin, noLabel: true, scannedAt: daysAgo(1), lat: at(7)[0], lng: at(7)[1] }] })
    assert.deepEqual(r.data.accepted.scans, [id])
    assert.equal((await db.one('select result from scans where id = $1', [id])).result, 'unverified')
    // Pickups without the label don't count as the label's first scan
    assert.equal((await boot(waitBin)).first_scan_done, false)
    await sync({ scans: [{ id: randomUUID(), qrCode: waitCode, scannedAt: new Date().toISOString(), lat: at(7)[0], lng: at(7)[1], accuracy: 5 }] })
    assert.equal((await boot(waitBin)).first_scan_done, true)
  })

  test('a collector can report a wrong label', async () => {
    const id = randomUUID()
    const r = await sync({ reports: [{ id, kind: 'Wrong label', binId: waitBin, propertyId: waitHouse, note: `Scanned ${waitCode}: the collector says it is on the wrong bin`, reportedAt: new Date().toISOString() }] })
    assert.deepEqual(r.data.accepted.reports, [id])
    const open = (await call('/api/reports?status=open', { cookie })).data.reports
    assert.ok(open.some((x: any) => x.id === id && x.kind === 'Wrong label'))
    wrongId = id
  })

  let wrongId = ''
  test('a wrong-label report shows on the label page and in the activity feed', async () => {
    const d = (await call(`/api/qr/${waitCode}`, { cookie })).data
    assert.ok(d.reports.some((x: any) => x.id === wrongId && x.kind === 'Wrong label' && x.status === 'open'))
    const events = (await call('/api/events', { cookie })).data.events
    assert.ok(events.some((e: any) => e.title === `Wrong label reported on ${waitCode}`))
  })

  test('a bin registered at the bin in the app counts as delivered, on the bin', async () => {
    const [code] = (await call('/api/qr/generate', { cookie, body: { count: 1 } })).data.codes
    const id = randomUUID()
    const r = await sync({ bins: [{ id, propertyId: waitHouse, wasteType: 'Organic', size: '120 L', qrCode: code, lat: at(7)[0], lng: at(7)[1], createdAt: new Date().toISOString() }] })
    assert.deepEqual(r.data.accepted.bins, [id])
    const l = (await call(`/api/qr/${code}`, { cookie })).data.label
    assert.ok(l.delivered_at)
    assert.equal(l.placed_on, 'bin')
    assert.equal((await boot(id)).label_delivered, true)
    const q = (await call('/api/qr/queue', { cookie })).data.households
    assert.ok(!q.some((h: any) => h.labels.some((x: any) => x.code === code)))
  })
})

describe('sign-ins and sign-outs in Live activity', () => {
  const events = async () => (await call('/api/events?limit=50', { cookie })).data
  const audit = async () => (await call('/api/audit?limit=50', { cookie })).data.entries
  const adminName = async () => (await call('/api/auth/me', { cookie })).data.admin.name

  test('an admin signing in to the dashboard shows in Live activity, without ringing the bell', async () => {
    const before = (await events()).unread
    const r = await call('/api/auth/login', { body: { username: 'testadmin', password: ADMIN_PW } })
    assert.equal(r.status, 200)
    const name = await adminName()
    const e = await events()
    const ev = e.events.find((x: any) => x.title === `${name} signed in to the dashboard`)
    assert.ok(ev)
    assert.equal(ev.kind, 'signin')
    assert.ok(ev.read_at, 'sign-ins do not add to the unread count')
    assert.equal(e.unread, before)
    // The extra session is signed out again in the next test
    adminSecond = r.res.headers.get('set-cookie')!.split(';')[0]
  })

  let adminSecond = ''
  test('an admin signing out of the dashboard shows in Live activity and the audit log', async () => {
    const name = await adminName()
    assert.equal((await call('/api/auth/logout', { cookie: adminSecond, body: {} })).status, 200)
    assert.ok((await events()).events.some((x: any) => x.title === `${name} signed out of the dashboard` && x.kind === 'signout'))
    assert.ok((await audit()).some((x: any) => x.action === 'admin.sign_out' && x.actor_name === name && x.summary === 'Signed out of the dashboard'))
    // The audit log can show every sign-in and sign-out on their own
    const only = (await call('/api/audit?entity=sign_in&limit=50', { cookie })).data.entries
    assert.ok(only.length >= 2 && only.every((x: any) => /^(admin|collector)\.sign_(in|out)$/.test(x.action)))
  })

  test('signing out with no session records nothing', async () => {
    const n = (await events()).events.length
    await call('/api/auth/logout', { body: {} })
    await call('/app/auth/logout', { body: {} })
    assert.equal((await events()).events.length, n)
  })

  let phone = ''
  test('a collector signing in to the app shows in Live activity and the audit log', async () => {
    await call('/app/auth/request-code', { body: { email: 'one@test.example' } })
    const r = await call('/app/auth/verify', { body: { email: 'one@test.example', code: lastCode() } })
    assert.equal(r.status, 200)
    phone = r.data.token
    const ev = (await events()).events.find((x: any) => x.title === 'Test Collector One signed in to the app')
    assert.ok(ev)
    assert.equal(ev.kind, 'signin')
    assert.ok((await audit()).some((x: any) => x.action === 'collector.sign_in' && x.actor_kind === 'collector' && x.actor_name === 'Test Collector One'))
  })

  test('a collector signing out of the app shows in Live activity and the audit log', async () => {
    assert.equal((await call('/app/auth/logout', { token: phone, body: {} })).status, 200)
    assert.ok((await events()).events.some((x: any) => x.title === 'Test Collector One signed out of the app' && x.kind === 'signout'))
    assert.ok((await audit()).some((x: any) => x.action === 'collector.sign_out' && x.actor_name === 'Test Collector One'))
    // The collector's other phone session still works
    assert.equal((await call('/app/me', { token: collectorToken })).status, 200)
  })
})

describe('residents: database', () => {
  test('a resident report needs no collector, a collector report still does', async () => {
    const acc = (await db.one<{ id: string }>(`insert into resident_accounts (email, name, phone, status) values ('ada.test@example.com', 'Ada Test', '08000000001', 'pending') returning id`))!
    await db.query(`insert into reports (id, kind, reporter, resident_id, reported_at) values ($1, 'Full bin', 'resident', $2, now())`, [randomUUID(), acc.id])
    await assert.rejects(db.query(`insert into reports (id, kind, reported_at) values ($1, 'Full bin', now())`, [randomUUID()]))
    await assert.rejects(db.query(`insert into resident_accounts (email, name, phone, status) values ('ADA.TEST@example.com', 'Copy', '08000000002', 'pending')`))
    const s = await db.one<{ n: number }>(`select count(*)::int as n from reports where status = 'in_progress'`)
    assert.equal(s!.n, 0)
    await db.query(`delete from reports where resident_id = $1`, [acc.id])
    await db.query(`delete from resident_accounts where id = $1`, [acc.id])
  })
})

describe('residents: sign-in', () => {
  test('an unknown email gets no code and the spec’s message', async () => {
    const before = mailer.sent.length
    const r = await call('/res/auth/request-code', { body: { email: 'nobody.test@example.com' } })
    assert.equal(r.status, 404)
    assert.match(r.data.message, /We don’t have that email/)
    assert.equal(mailer.sent.length, before)
  })
  test('an approved resident signs in for 90 days, and it shows in Live activity', async () => {
    await db.query(`insert into resident_accounts (email, name, phone, property_id, status, email_verified_at) values ('chidi.test@example.com', 'Chidi Okafor', '08000000003', $1, 'approved', now())`, [H1])
    const v = await residentSignIn('chidi.test@example.com')
    assert.equal(v.status, 200)
    assert.ok(v.data.token)
    assert.match(mailer.sent.at(-1)!.subject, /^\d{6} /)
    const s = await db.one<{ days: number }>(`select round(extract(epoch from expires_at - created_at) / 86400)::int as days from sessions where kind = 'resident' order by created_at desc limit 1`)
    assert.equal(s!.days, 90)
    const me = await call('/res/me', { token: v.data.token })
    assert.equal(me.data.resident.email, 'chidi.test@example.com')
    const ev = await db.one<{ title: string; read_at: string | null }>(`select title, read_at, link from events where kind = 'signin' order by id desc limit 1`)
    assert.equal(ev!.title, 'Chidi Okafor signed in to the residents’ dashboard')
    assert.ok(ev!.read_at)
    assert.equal((ev as any).link, `/households/${H1}`)
    assert.equal((await call('/app/me', { token: v.data.token })).status, 401) // a resident token is not a collector token
    residentToken = v.data.token
  })
  test('codes can’t be asked for twice in a minute', async () => {
    assert.equal((await call('/res/auth/request-code', { body: { email: 'chidi.test@example.com' } })).status, 429)
  })
  test('sign-out ends the session and is recorded', async () => {
    const t = await residentSignIn2()
    assert.equal((await call('/res/auth/sign-out', { method: 'POST', token: t })).status, 200)
    assert.equal((await call('/res/me', { token: t })).status, 401)
    const ev = await db.one<{ title: string }>(`select title from events where kind = 'signout' order by id desc limit 1`)
    assert.equal(ev!.title, 'Chidi Okafor signed out of the residents’ dashboard')
    // The shared session for later tests is still valid
    assert.equal((await call('/res/me', { token: residentToken })).status, 200)
  })
  test('a signed-up resident who is still waiting only confirms their email', async () => {
    await db.query(`insert into resident_accounts (email, name, phone, status) values ('wait.test@example.com', 'Wale Test', '08000000004', 'pending')`)
    const r = await residentSignIn('wait.test@example.com')
    assert.equal(r.status, 200)
    assert.equal(r.data.pending, true)
    assert.ok(!r.data.token)
    assert.match(r.data.message, /The office will check your sign-up/)
  })
  test('a rejected resident is told why', async () => {
    await db.query(`insert into resident_accounts (email, name, phone, status, reject_reason, email_verified_at) values ('no.test@example.com', 'Nora Test', '08000000005', 'rejected', 'address not found', now())`)
    const r = await call('/res/auth/request-code', { body: { email: 'no.test@example.com' } })
    assert.equal(r.status, 401)
    assert.equal(r.data.code, 'rejected')
    assert.match(r.data.message, /address not found/)
  })
  test('a wrong code is refused', async () => {
    await db.query(`update login_codes set created_at = created_at - interval '2 minutes' where resident_id = (select id from resident_accounts where lower(email) = 'chidi.test@example.com')`)
    assert.equal((await call('/res/auth/request-code', { body: { email: 'chidi.test@example.com' } })).status, 200)
    const wrong = lastCode() === '000000' ? '111111' : '000000'
    assert.equal((await call('/res/auth/verify', { body: { email: 'chidi.test@example.com', code: wrong } })).status, 400)
  })
  test('/res/me needs a resident session', async () => {
    assert.equal((await call('/res/me')).status, 401)
  })
})

describe('residents: self sign-up and approval', () => {
  const form = { name: 'Bisi Adeyemi', email: 'bisi.test@example.com', phone: '08000000004', address: '12 Test Close, Wuse 2', district: 'Wuse 2', lat: 9.07, lng: 7.47, bins: [{ wasteType: 'General', size: '240 L' }], accessNote: 'Blue gate', consent: true }
  let signupId = ''
  test('sign up, confirm email, wait for approval', async () => {
    assert.equal((await call('/res/auth/sign-up', { body: form })).status, 200)
    const v = await call('/res/auth/verify', { body: { email: form.email, code: lastCode() } })
    assert.equal(v.data.pending, true)
    const r = await call('/api/review', { cookie })
    signupId = r.data.signups.find((s: any) => s.email === form.email).id
    assert.equal((await call('/api/review/counts', { cookie })).data.signups, 1)
    assert.equal((await call('/res/auth/sign-up', { body: form })).status, 409)
    const ev = await db.one<any>(`select title, detail, link from events where kind = 'resident' order by id desc limit 1`)
    assert.equal(ev.title, 'New resident sign-up')
    assert.equal(ev.detail, 'Bisi Adeyemi · 12 Test Close, Wuse 2')
    assert.equal(ev.link, '/review?tab=signups')
    const au = await db.one<any>(`select actor_kind, action from audit_log order by id desc limit 1`)
    assert.deepEqual([au.actor_kind, au.action], ['resident', 'resident.sign_up'])
  })
  test('approving makes the household, its resident, bins and labels waiting to print', async () => {
    const a = await call(`/api/review/signups/${signupId}/approve`, { cookie, body: { ...form, days: [1, 4], collectorId: null } })
    assert.equal(a.status, 200)
    const acc = await db.one<any>(`select status, property_id, resident_row_id from resident_accounts where id = $1`, [signupId])
    assert.equal(acc.status, 'approved')
    const labels = await db.query<any>(`select q.printed_at from bins b join qr_codes q on q.code = b.qr_code where b.property_id = $1`, [acc.property_id])
    assert.equal(labels.rows.length, 1)
    assert.equal(labels.rows[0].printed_at, null)
    assert.match(mailer.sent.at(-1)!.subject, /You’re approved/)
    assert.match(mailer.sent.at(-1)!.text, /https:\/\/swaswaste\.com\/login/)
    const audit = await db.one<any>(`select action, entity from audit_log order by id desc limit 1`)
    assert.equal(audit.action, 'resident.approve')
    assert.equal(audit.entity, 'resident_account')
    const res = await db.one<any>(`select full_name, consent from residents where id = $1`, [acc.resident_row_id])
    assert.deepEqual([res.full_name, res.consent], ['Bisi Adeyemi', true])
    // Approving again is refused
    assert.equal((await call(`/api/review/signups/${signupId}/approve`, { cookie, body: { ...form, days: [1], collectorId: null } })).status, 409)
  })
  test('linking refuses a household that already has an account; reject needs a reason', async () => {
    await call('/res/auth/sign-up', { body: { ...form, email: 'bisi2.test@example.com' } })
    await call('/res/auth/verify', { body: { email: 'bisi2.test@example.com', code: lastCode() } })
    const id = (await call('/api/review', { cookie })).data.signups[0].id
    const h = (await db.one<any>(`select property_id from resident_accounts where id = $1`, [signupId])).property_id
    assert.equal((await call(`/api/review/signups/${id}/link`, { cookie, body: { propertyId: h } })).status, 409)
    assert.equal((await call(`/api/review/signups/${id}/reject`, { cookie, body: { reason: '' } })).status, 400)
    assert.equal((await call(`/api/review/signups/${id}/reject`, { cookie, body: { reason: 'Address not found' } })).status, 200)
    const r = await call('/res/auth/request-code', { body: { email: 'bisi2.test@example.com' } })
    assert.equal(r.data.code, 'rejected')
    assert.match(r.data.message, /Address not found/)
    assert.match((await db.one<any>(`select action from audit_log order by id desc limit 1`)).action, /resident\.reject/)
  })
  test('a rejected person can sign up again; linking onto a free household adds no labels', async () => {
    const again = { ...form, email: 'bisi2.test@example.com', name: 'Bisi Two', lat: 9.03, lng: 7.49 }
    await db.query(`update login_codes set created_at = created_at - interval '2 minutes'`)
    assert.equal((await call('/res/auth/sign-up', { body: again })).status, 200)
    await call('/res/auth/verify', { body: { email: again.email, code: lastCode() } })
    const r = (await call('/api/review', { cookie })).data.signups
    assert.equal(r.length, 1)
    assert.equal(r[0].name, 'Bisi Two')
    // H1 is registered at the garki spot (G) and has Chidi's account
    const near = r[0].nearby.find((n: any) => n.id === H1)
    assert.ok(near)
    assert.equal(near.has_account, true)
    const free = await db.one<any>(`select id from properties where id = $1`, [H2])
    const before = (await db.one<any>('select count(*)::int as n from qr_codes')).n
    const l = await call(`/api/review/signups/${r[0].id}/link`, { cookie, body: { propertyId: free.id } })
    assert.equal(l.status, 200)
    assert.equal((await db.one<any>('select count(*)::int as n from qr_codes')).n, before)
    const acc = await db.one<any>(`select status, property_id from resident_accounts where id = $1`, [r[0].id])
    assert.deepEqual([acc.status, acc.property_id], ['approved', H2])
    assert.equal((await db.one<any>(`select action from audit_log order by id desc limit 1`)).action, 'resident.link')
  })
  test('too many new sign-ups in an hour are refused, whatever the address', async () => {
    // 30 fictional sign-ups that never confirmed their email, all in the last hour
    for (let i = 0; i < 30; i++) await db.query(`insert into resident_accounts (email, name, phone, status, self_signup) values ($1, 'Flood Test', '08000000010', 'pending', true)`, [`flood${i}.test@example.com`])
    try {
      const sent = mailer.sent.length
      const r = await call('/res/auth/sign-up', { body: { ...form, email: 'late.test@example.com' } })
      assert.equal(r.status, 429)
      assert.equal(r.data.message, 'Too many sign-ups right now. Please try again in an hour.')
      assert.equal(mailer.sent.length, sent)
      assert.equal((await db.one<any>(`select count(*)::int as n from resident_accounts where email = 'late.test@example.com'`)).n, 0)
    } finally {
      await db.query(`delete from resident_accounts where email like 'flood%.test@example.com'`)
    }
  })
})

describe('residents: registered by the team', () => {
  test('an email on Add household gives an approved account that can sign in at once', async () => {
    const h = await call('/api/households', { cookie, body: { address: '4 Test Street, Garki', lat: off(900)[0], lng: off(900)[1], days: [2], resident: { fullName: 'Emeka Test', phone: '08000000005', consent: true }, residentEmail: 'emeka.test@example.com', bins: [] } })
    assert.equal(h.status, 201)
    const d = await call(`/api/households/${h.data.household.id}`, { cookie })
    assert.equal(d.data.residentAccount.status, 'approved')
    assert.equal(d.data.residentAccount.email, 'emeka.test@example.com')
    const acc = await db.one<any>(`select name, phone, self_signup, created_by_admin from resident_accounts where lower(email) = 'emeka.test@example.com'`)
    assert.deepEqual([acc.name, acc.phone, acc.self_signup, !!acc.created_by_admin], ['Emeka Test', '08000000005', false, true])
    assert.equal((await residentSignIn('emeka.test@example.com')).status, 200)
  })
  test('an email used by another household is refused', async () => {
    const r = await call(`/api/households/${H2}/resident-account`, { method: 'PUT', cookie, body: { email: 'EMEKA.test@example.com' } })
    assert.equal(r.status, 409)
    assert.equal(r.data.message, 'That email is already used by another household.')
  })
  test('send sign-in instructions emails the resident', async () => {
    assert.equal((await call(`/api/households/${H2}/resident-account`, { method: 'PUT', cookie, body: { email: 'funke.test@example.com' } })).status, 200)
    assert.equal((await call(`/api/households/${H2}/resident-account/instructions`, { method: 'POST', cookie })).status, 200)
    assert.equal(mailer.sent.at(-1)!.to, 'funke.test@example.com')
    assert.equal(mailer.sent.at(-1)!.subject, 'How to sign in to your SWAS residents’ dashboard')
    assert.equal((await db.one<any>(`select action from audit_log order by id desc limit 1`)).action, 'household.resident_instructions')
    // Both show in Live activity without ringing the bell, with the address only
    const address = (await db.one<any>('select address from properties where id = $1', [H2])).address
    const evs = (await db.query<any>(`select title, detail, read_at from events where link = $1 order by id desc limit 2`, [`/households/${H2}`])).rows
    assert.deepEqual(evs.map((e: any) => e.title), ['Sign-in instructions emailed to a resident', 'Resident sign-in email changed'])
    for (const e of evs) {
      assert.equal(e.detail, address)
      assert.ok(e.read_at)
    }
  })
  test('changing the email keeps the account and ends its sessions; instructions need an account', async () => {
    const before = await db.one<any>(`select id from resident_accounts where property_id = $1 and closed_at is null`, [H2])
    await db.query(`update login_codes set created_at = created_at - interval '2 minutes'`)
    assert.equal((await residentSignIn('funke.test@example.com')).status, 200)
    assert.equal((await db.one<any>(`select count(*)::int as n from sessions where kind = 'resident' and user_id = $1`, [before.id])).n, 1)
    assert.equal((await call(`/api/households/${H2}/resident-account`, { method: 'PUT', cookie, body: { email: 'funke2.test@example.com' } })).status, 200)
    const after = await db.one<any>(`select id, email from resident_accounts where property_id = $1 and closed_at is null`, [H2])
    assert.deepEqual([after.id, after.email], [before.id, 'funke2.test@example.com'])
    assert.equal((await db.one<any>(`select count(*)::int as n from sessions where kind = 'resident' and user_id = $1`, [before.id])).n, 0)
    assert.equal((await db.one<any>(`select action from audit_log order by id desc limit 1`)).action, 'household.resident_account')
    assert.equal((await db.one<any>(`select title from events where link = $1 order by id desc limit 1`, [`/households/${H2}`])).title, 'Resident sign-in email changed')
    const bare = await call('/api/households', { cookie, body: { address: '5 Test Street, Garki', lat: off(1500)[0], lng: off(1500)[1], days: [3], bins: [] } })
    assert.equal((await call(`/api/households/${bare.data.household.id}/resident-account/instructions`, { method: 'POST', cookie })).status, 404)
    assert.equal((await call(`/api/households/${bare.data.household.id}`, { cookie })).data.residentAccount, null)
  })
  test('a failed instructions email is a 502, is logged, and leaves no audit row', async () => {
    const audits = async () => (await db.one<any>(`select count(*)::int as n from audit_log where action = 'household.resident_instructions'`)).n
    const before = await audits()
    const send = mailer.send
    const err = console.error
    const logged: unknown[][] = []
    mailer.send = async () => {
      throw new Error('mail down')
    }
    console.error = (...a: unknown[]) => void logged.push(a)
    try {
      const r = await call(`/api/households/${H2}/resident-account/instructions`, { method: 'POST', cookie })
      assert.equal(r.status, 502)
      assert.equal(r.data.code, 'email_failed')
      assert.equal(r.data.emailed, false)
    } finally {
      mailer.send = send
      console.error = err
    }
    assert.equal(await audits(), before)
    assert.ok(logged.some((a) => String(a[0]).includes('sign-in instructions')))
  })
  test('Add household with an email owned by another household is refused and adds nothing', async () => {
    const n = async () => (await db.one<any>('select count(*)::int as n from properties')).n
    const before = await n()
    const r = await call('/api/households', { cookie, body: { address: '6 Test Street, Garki', lat: off(2100)[0], lng: off(2100)[1], days: [1], residentEmail: 'emeka.test@example.com', bins: [] } })
    assert.equal(r.status, 409)
    assert.equal(r.data.message, 'That email is already used by another household.')
    assert.equal(await n(), before)
  })
  test('an email waiting on a self sign-up still blocks', async () => {
    await db.query(`insert into resident_accounts (email, name, phone, status, self_signup) values ('wait2.test@example.com', 'Wait Two', '08000000007', 'pending', true)`)
    const r = await call(`/api/households/${H2}/resident-account`, { method: 'PUT', cookie, body: { email: 'WAIT2.test@example.com' } })
    assert.equal(r.status, 409)
    assert.equal(r.data.message, 'That email is already used by another household.')
  })
  test('an email from a rejected account is free to use', async () => {
    await db.query(`insert into resident_accounts (email, name, phone, status, reject_reason, self_signup) values ('tolu.test@example.com', 'Tolu Test', '08000000006', 'rejected', 'Address not found', true)`)
    assert.equal((await call(`/api/households/${H2}/resident-account`, { method: 'PUT', cookie, body: { email: 'tolu.test@example.com' } })).status, 200)
    assert.equal((await db.one<any>(`select count(*)::int as n from resident_accounts where lower(email) = 'tolu.test@example.com' and closed_at is null`)).n, 1)
  })
})

describe('residents: home and pickups', () => {
  const lagosMidday = (n: number) => new Date(`${localDate(Date.now() - n * 24 * 3600_000)}T12:00:00+01:00`).toISOString()
  const S_RECENT = randomUUID()
  const S_OLD = randomUUID()
  const S_H2 = randomUUID()
  before(async () => {
    // Fictional history. This changes shared H1/B1 state (days, registration, bin age) for the describes after this one.
    // H1 is collected every day and registered long ago; H2 gets one scan yesterday
    await db.query(`update properties set collection_days = '{0,1,2,3,4,5,6}', registered_at = $2 where id = $1`, [H1, daysAgo(40)])
    await db.query(`update bins set created_at = $2 where id = $1`, [B1, daysAgo(40)])
    await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, result) values ($1, $2, $3, $4, 'collected'), ($5, $2, $3, $6, 'collected')`, [S_RECENT, B1, collectorId, lagosMidday(2), S_OLD, lagosMidday(9)])
    let h2bin = await db.one<{ id: string }>('select id from bins where property_id = $1 and retired_at is null limit 1', [H2])
    if (!h2bin) {
      h2bin = { id: randomUUID() }
      await db.query(`insert into bins (id, property_id, waste_type, size, lat, lng, created_at) values ($1, $2, 'General', '240 L', $3, $4, $5)`, [h2bin.id, H2, G[0], G[1], daysAgo(40)])
    }
    await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, result) values ($1, $2, $3, $4, 'collected')`, [S_H2, h2bin.id, collectorId, lagosMidday(1)])
  })
  test('home shows only first name and code for the collector, and the household’s bins', async () => {
    const me = await call('/res/me', { token: residentToken })
    assert.equal(me.status, 200)
    assert.match(me.data.collector, /^[^ ]+ \(COL-\d{3,}\)$|^Not assigned yet$/)
    assert.ok(me.data.bins.length >= 1)
    assert.ok(me.data.bins.every((b: any) => typeof b.label === 'string'))
    assert.equal(JSON.stringify(me.data).includes('0800'), false) // no collector phone
    assert.equal(me.data.resident.email, 'chidi.test@example.com')
    assert.equal(me.data.resident.firstName, 'Chidi')
    assert.ok(me.data.nextPickup.date)
    assert.equal(me.data.recent.length, 5)
    // Every day is due since registration, so the month holds one due day per day so far and one collected day per seeded scan inside it
    const today = localDate(Date.now())
    const mStart = `${today.slice(0, 8)}01`
    assert.equal(me.data.month.due, Number(today.slice(8)))
    const scanned = (await db.query<{ scanned_at: string }>(`select scanned_at from scans where bin_id = $1 and result <> 'not_collected'`, [B1])).rows
    assert.equal(me.data.month.done, new Set(scanned.map((x) => localDate(x.scanned_at)).filter((d) => d >= mStart)).size)
    assert.deepEqual(Object.keys(me.data.resident).sort(), ['email', 'firstName', 'name'])
  })
  test('pickups list due days with a dispute button only within 7 days', async () => {
    const p = await call('/res/pickups', { token: residentToken })
    assert.equal(p.status, 200)
    assert.equal(p.data.days.length, 30)
    assert.equal(p.data.more, true)
    const today = localDate(Date.now())
    for (const d of p.data.days) {
      const age = (Date.parse(today) - Date.parse(d.date)) / 86400_000
      if (age > 7) assert.equal(d.canDispute || d.canReportMissed, false)
      assert.equal(d.disputed, false)
      assert.equal(d.missedReported, false)
    }
    const recent = p.data.days.find((d: any) => d.scanId === S_RECENT)
    assert.equal(recent.status, 'collected')
    assert.equal(recent.date, localDate(Date.now() - 2 * 24 * 3600_000))
    assert.equal(recent.canDispute, true)
    const old = p.data.days.find((d: any) => d.scanId === S_OLD)
    assert.equal(old.status, 'collected')
    assert.equal(old.canDispute, false)
    const missed = p.data.days.find((d: any) => d.status === 'missed' && d.date >= localDate(Date.now() - 7 * 24 * 3600_000))
    assert.equal(missed.canReportMissed, true)
    assert.equal(missed.canDispute, false)
    assert.equal(JSON.stringify(p.data).includes('0800'), false)
  })
  test('older pages follow on and stop at registration', async () => {
    const first = (await call('/res/pickups', { token: residentToken })).data
    const oldest = first.days.at(-1).date
    const next = (await call(`/res/pickups?before=${oldest}`, { token: residentToken })).data
    assert.ok(next.days.length >= 1 && next.days[0].date < oldest)
    assert.equal(next.more, false)
    assert.ok(next.days.every((d: any) => d.date >= localDate(daysAgo(40))))
    assert.equal((await call('/res/pickups?before=nonsense', { token: residentToken })).status, 400)
  })
  test('paging can always continue, even over a stretch with no due days', async () => {
    try {
      await db.query(`update properties set collection_days = '{}' where id = $1`, [H1])
      const first = (await call('/res/pickups', { token: residentToken })).data
      assert.deepEqual(first.days, [])
      assert.equal(first.more, true)
      assert.match(first.next, /^\d{4}-\d{2}-\d{2}$/)
      let page = first
      for (let i = 0; i < 5 && page.more; i++) page = (await call(`/res/pickups?before=${page.next}`, { token: residentToken })).data
      assert.equal(page.more, false)
      assert.equal(page.next, null)
    } finally {
      await db.query(`update properties set collection_days = '{0,1,2,3,4,5,6}' where id = $1`, [H1])
    }
  })
  test('a resident never sees another household', async () => {
    const plain = await call('/res/pickups', { token: residentToken })
    assert.equal(JSON.stringify(plain.data).includes(S_H2), false)
    const sneaky = await call(`/res/pickups?propertyId=${H2}`, { token: residentToken })
    assert.deepEqual(sneaky.data, plain.data)
    assert.ok(plain.data.days.every((d: any) => !('propertyId' in d) && d.scanId !== S_H2))
  })
})

describe('residents: reports and disputes', () => {
  const form = (f: Record<string, string>, photo = false) => {
    const d = new FormData()
    for (const [k, v] of Object.entries(f)) d.append(k, v)
    if (photo) d.append('file', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])], { type: 'image/jpeg' }), 'p.jpg')
    return d
  }
  let otherResidentToken = ''
  before(async () => {
    await db.query(`update login_codes set created_at = created_at - interval '2 minutes' where resident_id = (select id from resident_accounts where lower(email) = 'emeka.test@example.com')`)
    const v = await residentSignIn('emeka.test@example.com')
    assert.equal(v.status, 200)
    otherResidentToken = v.data.token
    if (!(await db.one('select 1 from bins where property_id = $1 and retired_at is null', [H2]))) {
      await db.query(`insert into bins (id, property_id, waste_type, size, lat, lng, created_at) values ($1, $2, 'General', '240 L', $3, $4, $5)`, [randomUUID(), H2, G[0], G[1], daysAgo(40)])
    }
  })
  test('a full-bin report reaches the office with the resident’s name', async () => {
    const id = randomUUID()
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id, kind: 'Full bin', note: 'Overflowing since Monday', binId: B1, lat: '', lng: '' }) })).status, 200)
    const r = await db.one<any>(`select reporter, resident_id, collector_id, property_id, status from reports where id = $1`, [id])
    assert.equal(r.reporter, 'resident')
    assert.ok(r.resident_id)
    assert.equal(r.property_id, H1)
    assert.equal(r.collector_id, null)
    assert.equal(r.status, 'open')
    const ev = await db.one<any>(`select kind, detail from events where link = $1`, [`/reports/${id}`])
    assert.equal(ev.kind, 'resident_report')
    assert.match(ev.detail, /Chidi Okafor/)
    assert.ok(await db.one(`select 1 from audit_log where action = 'resident.report' and entity_id = $1 and actor_kind = 'resident'`, [id]))
  })
  test('a dispute links the scan and its collector, once, within 7 days', async () => {
    const recent = (await call('/res/pickups', { token: residentToken })).data.days.find((d: any) => d.canDispute && d.scanId)
    const id = randomUUID()
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id, kind: 'Disputed pickup', note: 'Bin still full', scanId: recent.scanId }) })).status, 200)
    const r = await db.one<any>(`select subject_collector_id, scan_id from reports where id = $1`, [id])
    assert.equal(r.subject_collector_id, collectorId)
    assert.equal((await db.one<any>(`select kind from events where link = $1`, [`/reports/${id}`])).kind, 'dispute')
    const again = await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Disputed pickup', note: 'Again', scanId: recent.scanId }) })
    assert.equal(again.status, 409)
    assert.equal(again.data.message, 'You’ve already said this pickup didn’t happen.')
    const day = (await call('/res/pickups', { token: residentToken })).data.days.find((d: any) => d.scanId === recent.scanId)
    assert.equal(day.disputed, true)
  })
  test('an old pickup or another household’s bin is refused', async () => {
    const old = await db.one<any>(`select id from scans where bin_id = $1 and scanned_at < now() - interval '8 days' limit 1`, [B1])
    const o = await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Disputed pickup', note: 'x', scanId: old.id }) })
    assert.equal(o.status, 400)
    assert.equal(o.data.message, 'You can only report pickups from the last 7 days.')
    const other = await db.one<any>(`select id from bins where property_id = $1 limit 1`, [H2])
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Full bin', note: 'x', binId: other.id }) })).status, 404)
    const h2scan = await db.one<any>(`select s.id from scans s join bins b on b.id = s.bin_id where b.property_id = $1 limit 1`, [H2])
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Disputed pickup', note: 'x', scanId: h2scan.id }) })).status, 404)
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Disputed pickup', note: 'x' }) })).status, 400)
  })
  test('a missed pickup needs a missed day in the last 7 days, once', async () => {
    const days = (await call('/res/pickups', { token: residentToken })).data.days
    const missed = days.find((d: any) => d.canReportMissed)
    const ok = await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Missed pickup', note: '', missedDate: missed.date }) })
    assert.equal(ok.status, 200)
    const again = await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Missed pickup', missedDate: missed.date }) })
    assert.equal(again.status, 409)
    assert.equal(again.data.message, 'You’ve already reported this day.')
    const collectedDay = days.find((d: any) => d.status === 'collected' && d.canDispute)
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Missed pickup', missedDate: collectedDay.date }) })).status, 400)
    const oldDay = days.find((d: any) => !d.canDispute && !d.canReportMissed && d.status === 'missed')
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Missed pickup', missedDate: oldDay.date }) })).data.message, 'You can only report pickups from the last 7 days.')
    // From the Reports screen there is no date
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Missed pickup' }) })).status, 200)
  })
  test('collector problems need a note and point at the collector', async () => {
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Problem with the collector', note: 'ok' }) })).status, 400)
    const id = randomUUID()
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id, kind: 'Problem with the collector', note: 'Left the bin on the road' }) })).status, 200)
    assert.equal((await db.one<any>(`select subject_collector_id from reports where id = $1`, [id])).subject_collector_id, collectorId)
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Safety or something else', note: '' }) })).status, 400)
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Wrong label', note: 'xxx' }) })).status, 400)
  })
  test('retrying with the same id is safe; another resident’s id is a conflict', async () => {
    const id = randomUUID()
    const f = () => form({ id, kind: 'Illegal dumping', note: 'Rubbish by the road', lat: '9.03', lng: '7.49' })
    assert.equal((await call('/res/reports', { token: residentToken, form: f() })).status, 200)
    const again = await call('/res/reports', { token: residentToken, form: f() })
    assert.equal(again.status, 200)
    assert.deepEqual(again.data, { ok: true, id })
    assert.equal((await db.one<any>(`select count(*)::int as n from reports where id = $1`, [id])).n, 1)
    assert.equal((await call('/res/reports', { token: otherResidentToken, form: f() })).status, 409)
  })
  test('a photo is stored, listed and shown only to its owner', async () => {
    const id = randomUUID()
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id, kind: 'Bin damaged or stolen', note: 'Lid broken', binId: B1 }, true) })).status, 200)
    const list = (await call('/res/reports', { token: residentToken })).data.reports.find((r: any) => r.id === id)
    assert.equal(list.photos.length, 1)
    const got = await call(`/res/photos/${list.photos[0]}`, { token: residentToken })
    assert.equal(got.status, 200)
    assert.equal(got.res.headers.get('content-type'), 'image/jpeg')
    assert.equal((await call(`/res/photos/${list.photos[0]}`, { token: otherResidentToken })).status, 404)
    assert.equal((await call(`/res/photos/${list.photos[0]}`)).status, 401)
    const bad = new FormData()
    for (const [k, v] of Object.entries({ id: randomUUID(), kind: 'Full bin', note: '' })) bad.append(k, v)
    bad.append('file', new Blob(['hello'], { type: 'text/plain' }), 'x.txt')
    assert.equal((await call('/res/reports', { token: residentToken, form: bad })).status, 400)
  })
  test('the resident lists only their own reports, newest first', async () => {
    const r = await call('/res/reports', { token: residentToken })
    assert.ok(r.data.reports.length >= 2)
    const times = r.data.reports.map((x: any) => Date.parse(x.reported_at))
    assert.deepEqual([...times].sort((a, b) => b - a), times)
    const d = r.data.reports.find((x: any) => x.kind === 'Disputed pickup')
    assert.equal(d.kindWords, 'Disputed pickup')
    assert.ok(d.scan_date)
    assert.deepEqual(d.replies, [])
    assert.equal(r.data.reports.find((x: any) => x.kind === 'Full bin').kindWords, 'Full bin (before pickup day)')
    assert.equal((await call('/res/reports', { token: otherResidentToken })).data.reports.length, 0)
  })
  test('a pickup saved without GPS proof or a label can still be disputed', async () => {
    // The resident sees any pickup that isn't "not collected" as collected, so they can dispute it
    const sid = randomUUID()
    await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, result, reason) values ($1, $2, $3, $4, 'unverified', 'Label not up yet')`, [sid, B1, collectorId, daysAgo(3)])
    const id = randomUUID()
    const r = await call('/res/reports', { token: residentToken, form: form({ id, kind: 'Disputed pickup', note: 'Nobody came that day', scanId: sid }) })
    assert.equal(r.status, 200)
    assert.equal((await db.one<any>('select scan_id from reports where id = $1', [id])).scan_id, sid)
  })
  test('too many reports in a day are refused', async () => {
    const have = (await db.one<any>(`select count(*)::int as n from reports where property_id = $1 and reporter = 'resident' and reported_at >= now() - interval '1 day'`, [H1])).n
    for (let i = have; i < 20; i++) await db.query(`insert into reports (id, kind, property_id, note, reporter, reported_at) values ($1, 'Illegal dumping', $2, 'filler', 'resident', now())`, [randomUUID(), H1])
    const r = await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Full bin', note: 'x' }) })
    assert.equal(r.status, 429)
    assert.equal(r.data.message, 'You’ve sent a lot of reports today. Try again tomorrow, or call the office.')
    await db.query(`delete from reports where note = 'filler'`)
  })
})

describe('residents: office handles reports', () => {
  let c0: { disputes: number; residentReports: number }
  const counts = async () => (await call('/api/review/counts', { cookie })).data
  before(async () => {
    c0 = await counts()
  })
  test('the office sees who complained, replies, and the resident reads the reply', async () => {
    const list = await call('/api/reports?from=resident', { cookie })
    const full = list.data.reports.find((r: any) => r.kind === 'Full bin' && r.reporter === 'resident')
    assert.equal(full.reported_by.name, 'Chidi Okafor')
    assert.equal(list.data.reports.some((r: any) => r.reporter === 'collector'), false)
    assert.equal((await call(`/api/reports/${full.id}/replies`, { cookie, body: { body: 'A collector is on the way today.' } })).status, 200)
    assert.equal((await call(`/api/reports/${full.id}/status`, { cookie, body: { status: 'in_progress' } })).status, 200)
    const mine = (await call('/res/reports', { token: residentToken })).data.reports.find((r: any) => r.id === full.id)
    assert.equal(mine.status, 'in_progress')
    assert.equal(mine.replies[0].body, 'A collector is on the way today.')
    const one = await call(`/api/reports/${full.id}`, { cookie })
    assert.equal(one.data.replies[0].body, 'A collector is on the way today.')
    assert.ok(one.data.replies[0].admin_name)
    // The reply shows in Live activity, without ringing the bell, with only the address
    const ev = await db.one<any>(`select title, detail, read_at from events where link = $1 and title like 'Office replied%' order by id desc limit 1`, [`/reports/${full.id}`])
    assert.ok(ev)
    assert.ok(ev.read_at)
    assert.equal(ev.detail, full.address)
    // Open and in progress both count as waiting
    assert.equal((await counts()).residentReports, c0.residentReports)
  })
  test('a resident report goes only to an approved, switched-on collector, and not once resolved', async () => {
    const full = (await call('/api/reports?from=resident', { cookie })).data.reports.find((r: any) => r.kind === 'Full bin')
    const job = (collectorId: string) => call(`/api/reports/${full.id}/job`, { cookie, body: { collectorId, instruction: 'Empty the bin today' } })
    assert.equal((await job(randomUUID())).status, 400)
    await db.query('update collectors set active = false where id = $1', [collectorId])
    assert.equal((await job(collectorId)).status, 400)
    await db.query('update collectors set active = true, status = $2 where id = $1', [collectorId, 'pending'])
    assert.equal((await job(collectorId)).status, 400)
    await db.query('update collectors set status = $2 where id = $1', [collectorId, 'approved'])
    assert.equal((await job(collectorId)).status, 200)
    const sent = (await call(`/api/reports/${full.id}`, { cookie })).data.report
    assert.equal(sent.job.collector_id, collectorId)
    assert.equal(sent.job.instruction, 'Empty the bin today')
    assert.equal((await call(`/api/reports/${full.id}/resolve`, { cookie, body: { note: 'Emptied' } })).status, 200)
    assert.equal((await counts()).residentReports, c0.residentReports - 1)
    const again = await call(`/api/reports/${full.id}/resolve`, { cookie, body: { note: 'Emptied' } })
    assert.equal(again.status, 409)
    assert.equal(again.data.message, 'This report is already resolved.')
    assert.equal((await job(collectorId)).status, 409)
    assert.equal((await call(`/api/reports/${full.id}/status`, { cookie, body: { status: 'open' } })).status, 409)
    assert.ok(await db.one(`select 1 from audit_log where action = 'report.resolve' and entity_id = $1`, [full.id]))
    // A decision about a dispute can't be made on a report that isn't one
    assert.equal((await call(`/api/reports/${full.id}/dispute`, { cookie, body: { decision: 'confirmed', note: 'Not a dispute' } })).status, 409)
  })
  test('a collector’s report takes no status or reply for a resident; a dispute is decided, not resolved', async () => {
    const s = await call(`/api/reports/${REP}/status`, { cookie, body: { status: 'in_progress' } })
    assert.equal(s.status, 409)
    assert.equal(s.data.message, 'Only a resident’s report has a status and replies for the resident.')
    const rep = await call(`/api/reports/${REP}/replies`, { cookie, body: { body: 'Hello' } })
    assert.equal(rep.status, 409)
    assert.equal(rep.data.message, 'Only a resident’s report has a status and replies for the resident.')
    const d = (await call('/api/reports?from=resident', { cookie })).data.reports.find((r: any) => r.kind === 'Disputed pickup' && r.status !== 'resolved')
    const r = await call(`/api/reports/${d.id}/resolve`, { cookie, body: { note: 'Sorted it' } })
    assert.equal(r.status, 409)
    assert.equal(r.data.message, 'Decide a disputed pickup with “Pickup confirmed” or “Pickup didn’t happen”.')
    assert.notEqual((await db.one<any>('select status from reports where id = $1', [d.id])).status, 'resolved')
  })
  test('confirming a dispute leaves the scan alone, and a dispute “in progress” still counts as waiting', async () => {
    const real = await db.one<any>(`select resident_id, property_id, subject_collector_id, scan_id, bin_id from reports where kind = 'Disputed pickup' limit 1`)
    const scan = await db.one<any>(`select s.id from scans s where s.bin_id = $1 and s.id <> $2 and not exists (select 1 from reports r where r.scan_id = s.id) limit 1`, [B1, real.scan_id])
    const id = randomUUID()
    await db.query(
      `insert into reports (id, kind, property_id, note, reporter, resident_id, subject_collector_id, scan_id, reported_at) values ($1, 'Disputed pickup', $2, 'Seeded dispute', 'resident', $3, $4, $5, now())`,
      [id, real.property_id, real.resident_id, real.subject_collector_id, scan.id],
    )
    assert.equal((await counts()).disputes, c0.disputes + 1)
    assert.equal((await call(`/api/reports/${id}/status`, { cookie, body: { status: 'in_progress' } })).status, 200)
    assert.equal((await counts()).disputes, c0.disputes + 1)
    const before = await db.one<any>('select result, original_result from scans where id = $1', [scan.id])
    assert.equal((await call(`/api/reports/${id}/dispute`, { cookie, body: { decision: 'confirmed', note: 'The scan and GPS agree' } })).status, 200)
    assert.deepEqual(await db.one<any>('select result, original_result from scans where id = $1', [scan.id]), before)
    const r = await db.one<any>('select status, dispute_decision, resolution, decided_by from reports where id = $1', [id])
    assert.equal(r.status, 'resolved')
    assert.equal(r.dispute_decision, 'confirmed')
    assert.equal(r.resolution, 'The scan and GPS agree')
    assert.ok(r.decided_by)
    assert.equal((await counts()).disputes, c0.disputes)
  })
  test('upholding a dispute marks the scan not collected and keeps the original', async () => {
    const d = (await call('/api/reports?from=resident', { cookie })).data.reports.find((r: any) => r.kind === 'Disputed pickup' && r.status !== 'resolved')
    assert.equal(d.subject_collector.id, collectorId)
    const before = await db.one<any>(`select s.result, s.original_result from scans s join reports r on r.scan_id = s.id where r.id = $1`, [d.id])
    const was = before.original_result ?? before.result
    assert.equal((await call(`/api/reports/${d.id}/dispute`, { cookie, body: { decision: 'not_happened', note: 'Photo shows a full bin' } })).status, 200)
    const s = await db.one<any>(`select s.result, s.original_result from scans s join reports r on r.scan_id = s.id where r.id = $1`, [d.id])
    assert.equal(s.result, 'not_collected')
    assert.equal(s.original_result, was)
    const r = await db.one<any>(`select status, dispute_decision, decided_by from reports where id = $1`, [d.id])
    assert.equal(r.status, 'resolved')
    assert.equal(r.dispute_decision, 'not_happened')
    assert.ok(r.decided_by)
    assert.equal((await call(`/api/reports/${d.id}/dispute`, { cookie, body: { decision: 'confirmed', note: 'Changed my mind' } })).status, 409)
    const c = (await call('/api/collectors', { cookie })).data.collectors.find((x: any) => x.id === collectorId)
    assert.equal(c.upheld_disputes, 1)
    const page = await call(`/api/collectors/${collectorId}`, { cookie })
    assert.equal(page.data.complaints[0].from, 'Chidi Okafor')
    assert.equal((await counts()).disputes, c0.disputes - 1)
  })
  test('disputes and complaints about a collector can’t become collector jobs', async () => {
    const all = (await call('/api/reports?from=resident', { cookie })).data.reports
    const d = all.find((r: any) => r.kind === 'Disputed pickup')
    assert.equal((await call(`/api/reports/${d.id}/job`, { cookie, body: { collectorId, instruction: 'Check it' } })).status, 409)
    const c = all.find((r: any) => r.kind === 'Problem with the collector')
    assert.equal((await call(`/api/reports/${c.id}/job`, { cookie, body: { collectorId, instruction: 'Check it' } })).status, 409)
  })
  test('no audit entry holds a resident’s name, and residents are logged only as “Resident”', async () => {
    const { rows } = await db.query<any>(`select action, actor_kind, actor_name, summary, before, after from audit_log`)
    const actions = new Set(rows.map((r: any) => r.action))
    for (const a of ['report.reply', 'report.status', 'report.resolve', 'report.dispute', 'report.job', 'resident.sign_in', 'resident.sign_out', 'resident.sign_up', 'resident.report']) assert.ok(actions.has(a), a)
    // Every resident name used in these tests (capitalised, so the emails don't count)
    const names = /Chidi|Okafor|Bisi|Adeyemi|Emeka|Wale|Nora|Tolu|Funke|Ada Test|Wait Two/
    for (const r of rows) {
      if (r.actor_kind === 'resident') assert.equal(r.actor_name, 'Resident', r.action)
      assert.equal(names.test(`${r.actor_kind === 'resident' ? r.actor_name : ''} ${r.summary} ${r.before} ${r.after}`), false, r.action)
    }
  })
  test('the contractor CSV has the two counts, with the right numbers and no resident names', async () => {
    const r = await call('/api/contractors?format=csv', { cookie })
    assert.equal(r.data.includes('Chidi'), false)
    const lines = String(r.data).split('\r\n')
    const head = lines[0].split(',')
    const up = head.indexOf('Upheld disputes')
    const comp = head.indexOf('Resident complaints')
    assert.ok(up > 0 && comp > up)
    const rows = lines.slice(1, lines.findIndex((l, i) => i > 0 && l === '')).map((l) => l.split(','))
    const sum = (i: number) => rows.reduce((s, c) => s + Number(c[i] || 0), 0)
    const upheld = (await db.one<any>(`select count(*)::int as n from reports where dispute_decision = 'not_happened' and reported_at >= now() - interval '29 days'`)).n
    const complaints = (await db.one<any>(`select count(*)::int as n from reports where kind = 'Problem with the collector' and subject_collector_id is not null and reported_at >= now() - interval '29 days'`)).n
    assert.ok(upheld >= 1 && complaints >= 1)
    assert.equal(sum(up), upheld)
    assert.equal(sum(comp), complaints)
  })
})

describe('residents: collector jobs', () => {
  const JOB_REPORT = randomUUID()
  before(async () => {
    // A fresh resident report (the earlier one was resolved), with the resident's own wording in the note
    const res = await db.one<{ id: string }>(`select id from resident_accounts where lower(email) = 'chidi.test@example.com'`)
    await db.query(`insert into reports (id, kind, reporter, resident_id, property_id, bin_id, note, reported_at) values ($1, 'Full bin', 'resident', $2, $3, $4, 'Overflowing since Monday', now())`, [JOB_REPORT, res!.id, H1, B1])
  })
  test('the collector download has jobs but no resident reports or names', async () => {
    assert.equal((await call(`/api/reports/${JOB_REPORT}/job`, { cookie, body: { collectorId, instruction: 'Extra stop today: bin is full' } })).status, 200)
    const b = await call('/app/bootstrap', { token: collectorToken })
    assert.equal(b.data.openReports.some((r: any) => r.id === JOB_REPORT), false)
    assert.equal(b.data.jobs[0].instruction, 'Extra stop today: bin is full')
    assert.equal(b.data.jobs[0].id, JOB_REPORT)
    assert.equal(JSON.stringify(b.data.jobs).includes('Chidi'), false)
    assert.equal(JSON.stringify(b.data.jobs).includes('Overflowing since Monday'), false)
  })
  test('a collector’s history covers today, 7 days or 30 days, only their own pickups', async () => {
    const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400_000).toISOString()
    const ids = { d0: randomUUID(), d5: randomUUID(), d20: randomUUID(), d40: randomUUID(), other: randomUUID() }
    await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, result) values ($1, $2, $3, now(), 'collected')`, [ids.d0, B1, collectorId])
    for (const [id, ago] of [[ids.d5, 5], [ids.d20, 20], [ids.d40, 40]] as const) await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, result) values ($1, $2, $3, $4, 'collected')`, [id, B1, collectorId, at(ago)])
    const other = await db.one<{ id: string }>(`select id from collectors where id <> $1 limit 1`, [collectorId])
    if (other) await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, result) values ($1, $2, $3, now(), 'collected')`, [ids.other, B1, other.id])
    const got = async (days?: string) => ((await call(`/app/history${days ? `?days=${days}` : ''}`, { token: collectorToken })).data.scans as any[]).map((x) => x.id)
    const today = await got()
    assert.ok(today.includes(ids.d0) && !today.includes(ids.d5))
    const week = await got('7')
    assert.ok(week.includes(ids.d0) && week.includes(ids.d5) && !week.includes(ids.d20))
    const month = await got('30')
    assert.ok(month.includes(ids.d20) && !month.includes(ids.d40))
    assert.equal(month.includes(ids.other), false)
    const one = (await call('/app/history?days=30', { token: collectorToken })).data.scans.find((x: any) => x.id === ids.d5)
    assert.ok(one.address)
    assert.equal((await call('/app/history?days=30')).status, 401)
  })
  test('the office’s dispute note never reaches the collector’s scan list', async () => {
    // Today's pickup, disputed by the resident and upheld by the office through the real route
    const id = randomUUID()
    await db.query(`insert into scans (id, bin_id, collector_id, scanned_at, result) values ($1, $2, $3, now(), 'collected')`, [id, B1, collectorId])
    const res = await db.one<{ id: string }>(`select id from resident_accounts where lower(email) = 'chidi.test@example.com'`)
    const rep = randomUUID()
    await db.query(
      `insert into reports (id, kind, reporter, resident_id, property_id, bin_id, scan_id, subject_collector_id, note, reported_at) values ($1, 'Disputed pickup', 'resident', $2, $3, $4, $5, $6, 'Bin still full', now())`,
      [rep, res!.id, H1, B1, id, collectorId],
    )
    assert.equal((await call(`/api/reports/${rep}/dispute`, { cookie, body: { decision: 'not_happened', note: 'Resident says the bin was left full' } })).status, 200)
    assert.match((await db.one<any>('select reason from scans where id = $1', [id])).reason, /^Resident dispute upheld: /)
    const b = await call('/app/bootstrap', { token: collectorToken })
    const mine = b.data.todayScans.find((x: any) => x.id === id)
    assert.equal(mine.result, 'not_collected')
    assert.equal(mine.reason, 'Corrected by the office')
    assert.equal(JSON.stringify(b.data).includes('Resident dispute'), false)
    assert.equal(JSON.stringify(b.data).includes('left full'), false)
  })
  test('a collector adds photos only to their own reports and to jobs sent to them', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])
    const photo = (ownerType: string, ownerId: string) => {
      const f = new FormData()
      f.set('id', randomUUID())
      f.set('ownerType', ownerType)
      f.set('ownerId', ownerId)
      f.set('file', new Blob([jpeg], { type: 'image/jpeg' }), 'p.jpg')
      return f
    }
    const res = await db.one<{ id: string }>(`select id from resident_accounts where lower(email) = 'chidi.test@example.com'`)
    const other = randomUUID()
    await db.query(`insert into reports (id, kind, reporter, resident_id, property_id, note, reported_at) values ($1, 'Full bin', 'resident', $2, $3, 'Not sent to anyone', now())`, [other, res!.id, H1])
    for (const t of ['report', 'report_after']) {
      const r = await call('/app/photos', { token: collectorToken, form: photo(t, other) })
      assert.equal(r.status, 403, t)
    }
    assert.equal((await db.one<any>(`select count(*)::int as n from photos where owner_id = $1`, [other])).n, 0)
    assert.equal((await call('/app/photos', { token: collectorToken, form: photo('report_after', JOB_REPORT) })).status, 200)
    await db.query('delete from reports where id = $1', [other])
  })
  test('an old app can’t resolve a resident report; a job can only be marked done', async () => {
    const s = await call('/app/sync', { token: collectorToken, body: { resolutions: [{ reportId: JOB_REPORT, resolution: 'Emptied it', resolvedAt: new Date().toISOString() }], jobsDone: [{ reportId: JOB_REPORT, doneAt: new Date().toISOString() }] } })
    assert.equal(s.data.rejected[0].reason, 'office_only')
    assert.deepEqual(s.data.accepted.jobsDone, [JOB_REPORT])
    const r = await db.one<any>(`select status, job_done_at from reports where id = $1`, [JOB_REPORT])
    assert.notEqual(r.status, 'resolved')
    assert.ok(r.job_done_at)
    assert.equal((await call('/app/bootstrap', { token: collectorToken })).data.jobs.some((j: any) => j.id === JOB_REPORT), false)
  })
  test('a job can’t be marked done by a collector it wasn’t sent to', async () => {
    const s = await call('/app/sync', { token: collectorToken, body: { jobsDone: [{ reportId: randomUUID(), doneAt: new Date().toISOString() }] } })
    assert.equal(s.data.rejected[0].reason, 'not_your_job')
  })
})

describe('residents: merging households that have accounts', () => {
  const add = async (address: string, metres: number, email?: string) => {
    const r = await call('/api/households', { cookie, body: { address, lat: off(metres)[0], lng: off(metres)[1], days: [1], bins: [], ...(email ? { residentEmail: email } : {}) } })
    assert.equal(r.status, 201)
    return r.data.household.id as string
  }
  test('the resident account moves to the household kept', async () => {
    const kept = await add('7 Merge Close, Garki', 9000)
    const dup = await add('7 Merge Cl, Garki', 9002, 'merge1.test@example.com')
    assert.equal((await db.one<any>('select possible_duplicate_of from properties where id = $1', [dup])).possible_duplicate_of, kept)
    assert.equal((await call(`/api/review/duplicates/${dup}/merge`, { cookie, body: { keep: 'existing' } })).status, 200)
    const acc = await db.one<any>(`select property_id from resident_accounts where lower(email) = 'merge1.test@example.com' and closed_at is null`)
    assert.equal(acc.property_id, kept)
    assert.equal((await call(`/api/households/${kept}`, { cookie })).data.residentAccount.email, 'merge1.test@example.com')
  })
  test('two households that both have an account can’t be merged', async () => {
    const a = await add('8 Merge Close, Garki', 10000, 'merge2.test@example.com')
    const b = await add('8 Merge Cl, Garki', 10002, 'merge3.test@example.com')
    const m = await call(`/api/review/duplicates/${b}/merge`, { cookie, body: { keep: 'new' } })
    assert.equal(m.status, 409)
    assert.equal(m.data.message, 'Both households have a resident account. Close one first.')
    for (const id of [a, b]) assert.equal((await db.one<any>('select removed_at from properties where id = $1', [id])).removed_at, null)
    assert.equal((await db.one<any>(`select property_id from resident_accounts where lower(email) = 'merge3.test@example.com'`)).property_id, b)
    // Leave the queue clear for the tests after this one
    assert.equal((await call(`/api/review/duplicates/${b}/separate`, { cookie, body: {} })).status, 200)
  })
})

describe('residents: data requests cover the resident account', () => {
  let hid = ''
  let rid = ''
  let token = ''
  before(async () => {
    const h = await call('/api/households', { cookie, body: { address: '9 Privacy Road, Garki', lat: off(12000)[0], lng: off(12000)[1], days: [1], resident: { fullName: 'Kemi Test', phone: '08000000009', consent: true }, residentEmail: 'kemi.test@example.com', bins: [] } })
    assert.equal(h.status, 201)
    hid = h.data.household.id
    rid = (await call(`/api/households/${hid}`, { cookie })).data.residents[0].id
    const v = await residentSignIn('kemi.test@example.com')
    assert.equal(v.status, 200)
    token = v.data.token
    const f = new FormData()
    for (const [k, v] of Object.entries({ id: randomUUID(), kind: 'Illegal dumping', note: 'Rubbish dumped by the gate' })) f.append(k, v)
    assert.equal((await call('/res/reports', { token, form: f })).status, 200)
  })
  test('the export has the resident account and its reports', async () => {
    const ex = (await call(`/api/households/${hid}/export`, { cookie })).data
    assert.equal(ex.resident_accounts.length, 1)
    const a = ex.resident_accounts[0]
    assert.equal(a.email, 'kemi.test@example.com')
    assert.equal(a.status, 'approved')
    assert.ok(a.created_at)
    assert.ok(a.approved_at)
    assert.ok('signup' in a)
    assert.equal(a.reports.length, 1)
    assert.equal(a.reports[0].kind, 'Illegal dumping')
    assert.equal(a.reports[0].note, 'Rubbish dumped by the gate')
  })
  test('a removal that fails part-way leaves nothing half-erased', async () => {
    const acc = await db.one<any>(`select id from resident_accounts where lower(email) = 'kemi.test@example.com'`)
    const audits = async () => (await db.one<any>(`select count(*)::int as n from audit_log where action = 'resident.erase'`)).n
    const before = await audits()
    // Make the last step (signing the resident out) fail, as a broken database would
    await db.query(`create function test_no_session_delete() returns trigger language plpgsql as $$ begin raise exception 'sessions locked for the test'; end $$`)
    await db.query(`create trigger test_no_session_delete before delete on sessions for each row execute function test_no_session_delete()`)
    const err = console.error
    console.error = () => {}
    try {
      assert.equal((await call(`/api/residents/${rid}/erase`, { cookie, body: { reason: 'Asked in the app' } })).status, 500)
    } finally {
      console.error = err
      await db.query('drop trigger test_no_session_delete on sessions')
      await db.query('drop function test_no_session_delete()')
    }
    const r = await db.one<any>('select full_name, erased_at from residents where id = $1', [rid])
    assert.deepEqual([r.full_name, r.erased_at], ['Kemi Test', null])
    const a = await db.one<any>('select email, name, closed_at from resident_accounts where id = $1', [acc.id])
    assert.deepEqual([a.email, a.name, a.closed_at], ['kemi.test@example.com', 'Kemi Test', null])
    assert.equal(await audits(), before)
    assert.equal((await call('/res/me', { token })).status, 200)
  })
  test('removing the resident’s details closes their account and signs them out', async () => {
    const id = (await db.one<any>(`select id from resident_accounts where lower(email) = 'kemi.test@example.com'`)).id
    assert.equal((await call(`/api/residents/${rid}/erase`, { cookie, body: { reason: 'Asked in the app' } })).status, 200)
    const a = await db.one<any>(`select id, email, name, phone, signup, closed_at from resident_accounts where id = $1`, [id])
    assert.deepEqual([a.email, a.name, a.phone, a.signup], [`removed-${id}@invalid`, '', '', null])
    assert.ok(a.closed_at)
    assert.equal((await db.one<any>(`select count(*)::int as n from resident_accounts where lower(email) = 'kemi.test@example.com'`)).n, 0)
    // Neither the old email nor the placeholder can get a code or sign in
    const sent = mailer.sent.length
    for (const email of ['kemi.test@example.com', a.email]) {
      assert.ok([400, 404].includes((await call('/res/auth/request-code', { body: { email } })).status), email)
      assert.notEqual((await call('/res/auth/verify', { body: { email, code: '123456' } })).status, 200, email)
    }
    assert.equal((await call(`/api/households/${hid}/resident-account/instructions`, { method: 'POST', cookie })).status, 404)
    assert.equal(mailer.sent.length, sent)
    assert.equal(mailer.sent.some((m) => m.to.endsWith('@invalid')), false)
    assert.equal((await db.one<any>(`select count(*)::int as n from sessions where kind = 'resident' and user_id = $1`, [a.id])).n, 0)
    assert.equal((await call('/res/me', { token })).status, 401)
    assert.equal((await call(`/api/households/${hid}`, { cookie })).data.residentAccount, null)
    assert.equal(JSON.stringify((await call(`/api/households/${hid}/export`, { cookie })).data).includes('Kemi'), false)
  })
})

describe('admin team and roles', () => {
  const linkToken = () => /token=([\w-]+)/.exec(mailer.sent.at(-1)!.text)![1]
  const login = async (username: string, password: string) => {
    const r = await call('/api/auth/login', { body: { username, password } })
    return { status: r.status, cookie: (r.res.headers.get('set-cookie') ?? '').split(';')[0], data: r.data }
  }
  let viewerId = ''
  let viewerCookie = ''
  let opsId = ''
  let opsCookie = ''
  let me = ''

  test('the first admin is a super admin, and sign-in says the role', async () => {
    const r = await call('/api/auth/me', { cookie })
    assert.equal(r.data.admin.role, 'super_admin')
    me = r.data.admin.id
  })
  test('a super admin invites a viewer by email; no password exists until they choose one', async () => {
    const r = await call('/api/admins', { cookie, body: { name: 'Test Viewer', username: 'viewer1', email: 'viewer@test.example', role: 'viewer' } })
    assert.equal(r.status, 201)
    assert.equal(r.data.emailed, true)
    assert.equal(r.data.link, undefined, 'the link only goes by email')
    viewerId = r.data.admin.id
    assert.equal(mailer.sent.at(-1)!.to, 'viewer@test.example')
    assert.match(mailer.sent.at(-1)!.text, /\/set-password\?token=/)
    assert.equal((await login('viewer1', 'anything-at-all')).status, 401)
  })
  test('usernames and emails must be unique', async () => {
    assert.equal((await call('/api/admins', { cookie, body: { name: 'Again', username: 'viewer1', email: 'other@test.example', role: 'viewer' } })).status, 409)
    assert.equal((await call('/api/admins', { cookie, body: { name: 'Again', username: 'viewer2', email: 'VIEWER@test.example', role: 'viewer' } })).status, 409)
  })
  test('the link greets them, sets the password once, and then stops working', async () => {
    const token = linkToken()
    const info = await call(`/api/auth/link?token=${token}`)
    assert.equal(info.data.username, 'viewer1')
    assert.equal(info.data.purpose, 'invite')
    assert.equal((await call('/api/auth/set-password', { body: { token, password: 'short' } })).status, 400)
    assert.equal((await call('/api/auth/set-password', { body: { token, password: 'viewer-password-1' } })).status, 200)
    assert.equal((await call('/api/auth/set-password', { body: { token, password: 'viewer-password-2' } })).status, 400)
    assert.equal((await call(`/api/auth/link?token=${token}`)).status, 400)
    const l = await login('viewer1', 'viewer-password-1')
    assert.equal(l.status, 200)
    assert.equal(l.data.admin.role, 'viewer')
    viewerCookie = l.cookie
  })
  test('a viewer can look and download but not change anything', async () => {
    assert.equal((await call('/api/households', { cookie: viewerCookie })).status, 200)
    assert.equal((await call('/api/collections?format=csv', { cookie: viewerCookie })).status, 200)
    const r = await call('/api/qr/generate', { cookie: viewerCookie, body: { count: 1 } })
    assert.equal(r.status, 403)
    assert.equal(r.data.code, 'view_only')
    assert.equal((await call('/api/admins', { cookie: viewerCookie, body: { name: 'Sneaky', username: 'sneaky', email: 's@test.example', role: 'super_admin' } })).status, 403)
    // ...but can still mark notifications read
    assert.equal((await call('/api/events/read-all', { cookie: viewerCookie, body: {} })).status, 200)
  })
  test('operations can do day-to-day work but not manage the team', async () => {
    const r = await call('/api/admins', { cookie, body: { name: 'Test Ops', username: 'ops1', email: 'ops@test.example', role: 'operations' } })
    opsId = r.data.admin.id
    await call('/api/auth/set-password', { body: { token: linkToken(), password: 'ops-password-123' } })
    opsCookie = (await login('ops1', 'ops-password-123')).cookie
    assert.ok([200, 201].includes((await call('/api/qr/generate', { cookie: opsCookie, body: { count: 1 } })).status))
    assert.equal((await call(`/api/admins/${viewerId}`, { method: 'PATCH', cookie: opsCookie, body: { role: 'super_admin' } })).status, 403)
    assert.equal((await call('/api/admins', { cookie: opsCookie })).status, 200, 'everyone can see the team')
  })
  test('a role change applies straight away', async () => {
    assert.equal((await call(`/api/admins/${viewerId}`, { method: 'PATCH', cookie, body: { role: 'operations' } })).status, 200)
    assert.ok([200, 201].includes((await call('/api/qr/generate', { cookie: viewerCookie, body: { count: 1 } })).status))
    await call(`/api/admins/${viewerId}`, { method: 'PATCH', cookie, body: { role: 'viewer' } })
  })
  test('nobody changes their own role or switches themselves off, and one super admin always stays', async () => {
    assert.equal((await call(`/api/admins/${me}`, { method: 'PATCH', cookie, body: { role: 'viewer' } })).status, 400)
    assert.equal((await call(`/api/admins/${me}/deactivate`, { cookie, body: {} })).status, 400)
    // With a second super admin, the first one can be changed by them
    await call(`/api/admins/${opsId}`, { method: 'PATCH', cookie, body: { role: 'super_admin' } })
    assert.equal((await call(`/api/admins/${me}`, { method: 'PATCH', cookie: opsCookie, body: { role: 'operations' } })).status, 200)
    // Now ops is the only super admin: they can't demote themselves
    assert.equal((await call(`/api/admins/${opsId}`, { method: 'PATCH', cookie: opsCookie, body: { role: 'operations' } })).status, 400)
    // Put things back
    await call(`/api/admins/${me}`, { method: 'PATCH', cookie: opsCookie, body: { role: 'super_admin' } })
    assert.equal((await call(`/api/admins/${opsId}`, { method: 'PATCH', cookie, body: { role: 'operations' } })).status, 200)
  })
  test('the last super admin can’t be switched off or demoted', async () => {
    await call(`/api/admins/${opsId}`, { method: 'PATCH', cookie, body: { role: 'super_admin' } })
    await call(`/api/admins/${opsId}/deactivate`, { cookie, body: {} })
    const r = await call(`/api/admins/${me}`, { method: 'PATCH', cookie: opsCookie, body: { role: 'viewer' } })
    assert.equal(r.status, 401, 'switched-off ops is signed out')
    await call(`/api/admins/${opsId}/reactivate`, { cookie, body: {} })
    await call(`/api/admins/${opsId}`, { method: 'PATCH', cookie, body: { role: 'operations' } })
  })
  test('switching an admin off signs them out; a reset link sets a new password', async () => {
    assert.equal((await call(`/api/admins/${viewerId}/deactivate`, { cookie, body: {} })).status, 200)
    assert.equal((await call('/api/auth/me', { cookie: viewerCookie })).status, 401)
    assert.equal((await login('viewer1', 'viewer-password-1')).status, 401)
    assert.equal((await call(`/api/admins/${viewerId}/send-link`, { cookie, body: {} })).status, 400, 'switch on first')
    await call(`/api/admins/${viewerId}/reactivate`, { cookie, body: {} })
    const r = await call(`/api/admins/${viewerId}/send-link`, { cookie, body: {} })
    assert.equal(r.data.purpose, 'reset')
    await call('/api/auth/set-password', { body: { token: linkToken(), password: 'viewer-password-new' } })
    assert.equal((await login('viewer1', 'viewer-password-1')).status, 401)
    assert.equal((await login('viewer1', 'viewer-password-new')).status, 200)
  })
  test('only the newest link works', async () => {
    await call(`/api/admins/${viewerId}/send-link`, { cookie, body: {} })
    const first = linkToken()
    await call(`/api/admins/${viewerId}/send-link`, { cookie, body: {} })
    assert.equal((await call(`/api/auth/link?token=${first}`)).status, 400)
    assert.equal((await call(`/api/auth/link?token=${linkToken()}`)).status, 200)
  })
})

describe('audit log', () => {
  const log = async (q = '') => (await call(`/api/audit${q}`, { cookie })).data
  test('admin changes are recorded with who, what and the state before and after', async () => {
    const r = await log('?entity=household')
    const days = r.entries.find((e: any) => e.action === 'household.days')
    assert.ok(days, 'collection days change is logged')
    assert.equal(days.actor_name, 'Test Admin')
    assert.equal(days.actor_kind, 'admin')
    assert.ok(Array.isArray(days.before.collection_days) && Array.isArray(days.after.collection_days))
    assert.match(days.summary, /Changed collection days for/)
  })
  test('the team, sign-ins, collector syncs and data downloads are recorded', async () => {
    const all = (await log('?limit=500')).entries.map((e: any) => e.action)
    for (const a of ['admin.invite', 'admin.edit', 'admin.deactivate', 'admin.joined', 'admin.sign_in', 'collector.sync', 'collector.approve', 'resident.export', 'resident.erase', 'qr.generate', 'area.add']) assert.ok(all.includes(a), `${a} is logged`)
  })
  test('a role change says from and to', async () => {
    const e = (await log('?entity=admin&limit=500')).entries.find((x: any) => x.action === 'admin.edit' && /role from/.test(x.summary))
    assert.ok(e)
    assert.notEqual(e.before.role, e.after.role)
  })
  test('erasing a resident leaves no name or phone in the log', async () => {
    const text = JSON.stringify((await log('?limit=500')).entries)
    assert.ok(!text.includes('Test Resident'))
    assert.ok(!text.includes('0800 000 1111'))
    const er = (await log('?entity=resident')).entries[0]
    assert.equal(er.before.erased, false)
    assert.equal(er.after.erased, true)
  })
  test('failed sign-ins are recorded with the username, never the password', async () => {
    await call('/api/auth/login', { body: { username: 'nobody-here', password: 'secret-guess-123' } })
    const e = (await log('?q=nobody-here')).entries[0]
    assert.equal(e.action, 'admin.sign_in_failed')
    assert.ok(!JSON.stringify(e).includes('secret-guess-123'))
  })
  test('the chain checks out', async () => {
    const v = (await call('/api/audit/verify', { cookie })).data
    assert.equal(v.ok, true)
    assert.ok(v.count > 10)
  })
  test('the database refuses to change or delete entries', async () => {
    await assert.rejects(db.query("update audit_log set summary = 'nothing happened' where id = 1"))
    await assert.rejects(db.query('delete from audit_log where id = 1'))
  })
  test('if someone gets round that and edits an entry, the check finds it', async () => {
    const orig = (await db.one<{ summary: string }>('select summary from audit_log where id = 2'))!.summary
    await db.query('alter table audit_log disable trigger audit_log_no_update')
    await db.query("update audit_log set summary = 'nothing happened' where id = 2")
    const v = (await call('/api/audit/verify', { cookie })).data
    assert.equal(v.ok, false)
    assert.equal(v.brokenAt, 2)
    await db.query('update audit_log set summary = $1 where id = 2', [orig])
    await db.query('alter table audit_log enable trigger audit_log_no_update')
    assert.equal((await call('/api/audit/verify', { cookie })).data.ok, true)
  })
  test('the log downloads as CSV, safe to open in Excel', async () => {
    await call('/api/bins/' + B1 + '/retire', { cookie, body: { reason: '=HYPERLINK("http://bad.example")' } })
    const r = await call('/api/audit?format=csv', { cookie })
    assert.equal(r.status, 200)
    assert.match(r.data, /What happened/)
    assert.ok(!/,"?=HYPERLINK/.test(r.data), 'formula is not left at the start of a cell')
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

describe('profile pictures', () => {
  const jpeg = (n = 14) => new Blob([new Uint8Array(n).fill(0x11)], { type: 'image/jpeg' })
  const pic = (blob: Blob = jpeg()) => {
    const d = new FormData()
    d.append('file', blob, 'p.jpg')
    return d
  }
  const login = async (username: string, password: string) => {
    const r = await call('/api/auth/login', { body: { username, password } })
    assert.equal(r.status, 200)
    return (r.res.headers.get('set-cookie') ?? '').split(';')[0]
  }
  const map = async () => (await call('/api/pictures', { cookie })).data
  let cookie = '' // this describe's own super admin: earlier tests change the first admin's password
  let viewerCookie = ''
  let opsCookie = ''
  let myId = ''
  let viewerId = ''
  let hid = ''
  let rid = ''
  let accountId = ''
  let resToken = ''
  let ctoken = ''
  let collectorId = '' // this describe's own collector: earlier tests switch the first one off

  before(async () => {
    const pw = await hashPassword('pictures-test-pw-1')
    await db.query(`insert into admins (username, name, password_hash) values ('pic-super', 'Pic Super', $1)`, [pw])
    cookie = await login('pic-super', 'pictures-test-pw-1')
    viewerId = (await db.one<any>(`insert into admins (username, name, password_hash, role) values ('pic-viewer', 'Pic Viewer', $1, 'viewer') returning id`, [pw])).id
    await db.query(`insert into admins (username, name, password_hash, role) values ('pic-ops', 'Pic Ops', $1, 'operations')`, [pw])
    viewerCookie = await login('pic-viewer', 'pictures-test-pw-1')
    opsCookie = await login('pic-ops', 'pictures-test-pw-1')
    myId = (await call('/api/auth/me', { cookie })).data.admin.id
    const h = await call('/api/households', { cookie, body: { address: '4 Picture Lane, Garki', lat: off(15000)[0], lng: off(15000)[1], days: [1], resident: { fullName: 'Ngozi Test', phone: '08000000044', consent: true }, residentEmail: 'ngozi.test@example.com', bins: [] } })
    assert.equal(h.status, 201)
    hid = h.data.household.id
    rid = (await call(`/api/households/${hid}`, { cookie })).data.residents[0].id
    accountId = (await db.one<any>(`select id from resident_accounts where lower(email) = 'ngozi.test@example.com'`)).id
    await db.query("update login_codes set created_at = created_at - interval '2 minutes'")
    collectorId = (await db.one<any>(`insert into collectors (name, phone, email, password_hash, status) values ('Pic Collector', '08000000045', 'pic.collector@test.example', $1, 'approved') returning id`, [pw])).id
    await call('/app/auth/request-code', { body: { email: 'pic.collector@test.example' } })
    ctoken = (await call('/app/auth/verify', { body: { email: 'pic.collector@test.example', code: lastCode() } })).data.token
    assert.equal((await call('/app/me', { token: ctoken })).status, 200)
    const v = await residentSignIn('ngozi.test@example.com')
    assert.equal(v.status, 200)
    resToken = v.data.token
  })

  test('an admin adds, replaces and removes their own picture; the map follows', async () => {
    assert.equal((await map()).admin[myId], undefined)
    const a = await call('/api/me/picture', { cookie, form: pic() })
    assert.equal(a.status, 200)
    assert.equal(a.data.ok, true)
    assert.equal((await map()).admin[myId], a.data.id)
    assert.equal((await call(`/api/photos/${a.data.id}`, { cookie })).status, 200)
    const path = (await db.one<any>('select path from photos where id = $1', [a.data.id])).path
    const b = await call('/api/me/picture', { cookie, form: pic() })
    assert.notEqual(b.data.id, a.data.id)
    assert.equal((await map()).admin[myId], b.data.id)
    assert.equal((await db.one<any>(`select count(*)::int as n from photos where owner_type = 'admin_face' and owner_id = $1`, [myId])).n, 1)
    assert.equal(existsSync(join(storage, path)), false, 'old file is gone')
    assert.equal((await call('/api/me/picture', { method: 'DELETE', cookie })).status, 200)
    assert.equal((await map()).admin[myId], undefined)
    assert.equal((await call(`/api/photos/${b.data.id}`, { cookie })).status, 404)
  })

  test('uploads must be a small JPEG, PNG or WebP', async () => {
    assert.equal((await call('/api/me/picture', { cookie, form: new FormData() })).status, 400)
    const gif = new FormData()
    gif.append('file', new Blob(['GIF89a'], { type: 'image/gif' }), 'p.gif')
    assert.equal((await call('/api/me/picture', { cookie, form: gif })).status, 400)
    const big = await call('/api/me/picture', { cookie, form: pic(jpeg(1_000_001)) })
    assert.equal(big.status, 400)
    assert.match(JSON.stringify(big.data), /under 1 MB/)
    assert.equal((await call('/api/pictures')).status, 401)
    assert.equal((await call('/api/me/picture', { form: pic() })).status, 401)
  })

  test('a viewer may set their own picture but not remove anyone else’s', async () => {
    assert.equal((await call('/api/me/picture', { cookie: viewerCookie, form: pic() })).status, 200)
    assert.ok((await call('/api/pictures', { cookie: viewerCookie })).data.admin[viewerId])
    assert.equal((await call(`/api/pictures/admin/${myId}`, { method: 'DELETE', cookie: viewerCookie })).status, 403)
    assert.equal((await call('/api/me/picture', { method: 'DELETE', cookie: viewerCookie })).status, 200)
  })

  test('collectors have their own picture; only a super admin removes it for them', async () => {
    assert.equal((await call('/app/picture', { token: ctoken })).status, 404)
    assert.equal((await call('/app/picture')).status, 401)
    const up = await call('/app/picture', { token: ctoken, form: pic() })
    assert.equal(up.status, 200)
    assert.equal((await map()).collector[collectorId], up.data.id)
    const mine = await fetch(base + '/app/picture', { headers: { authorization: `Bearer ${ctoken}` } })
    assert.equal(mine.status, 200)
    assert.equal(mine.headers.get('content-type'), 'image/jpeg')
    assert.equal(mine.headers.get('cache-control'), 'private, no-store')
    const up2 = await call('/app/picture', { token: ctoken, form: pic() })
    assert.notEqual(up2.data.id, up.data.id)
    assert.equal((await map()).collector[collectorId], up2.data.id)
    assert.equal((await call('/app/picture', { token: ctoken, form: pic(jpeg(1_000_001)) })).status, 400)
    const byOps = await call(`/api/pictures/collector/${collectorId}`, { method: 'DELETE', cookie: opsCookie })
    assert.equal(byOps.status, 403)
    assert.equal(byOps.data.code, 'super_admin_only')
    assert.equal((await call(`/api/pictures/collector/${collectorId}`, { method: 'DELETE', cookie: viewerCookie })).status, 403)
    assert.equal((await call(`/api/pictures/collector/${collectorId}`, { method: 'DELETE', cookie })).status, 200)
    assert.equal((await map()).collector[collectorId], undefined)
    assert.equal((await call(`/api/pictures/collector/${collectorId}`, { method: 'DELETE', cookie })).status, 404)
    assert.ok((await db.one<any>(`select count(*)::int as n from audit_log where action = 'picture.remove'`)).n >= 1)
    await call('/app/picture', { token: ctoken, form: pic() })
    assert.equal((await call('/app/picture', { method: 'DELETE', token: ctoken })).status, 200)
    assert.equal((await call('/app/picture', { token: ctoken })).status, 404)
  })

  test('residents have their own picture, and the household shows it while the account is open', async () => {
    assert.equal((await call('/res/me/picture', { token: resToken })).status, 404)
    const up = await call('/res/me/picture', { token: resToken, form: pic() })
    assert.equal(up.status, 200)
    let m = await map()
    assert.equal(m.resident[accountId], up.data.id)
    assert.equal(m.household[hid], up.data.id)
    assert.equal((await call('/res/me/picture', { token: resToken })).status, 200)
    const own = await fetch(base + '/res/me/picture', { headers: { authorization: `Bearer ${resToken}` } })
    assert.equal(own.headers.get('cache-control'), 'private, no-store')
    const up2 = await call('/res/me/picture', { token: resToken, form: pic() })
    m = await map()
    assert.equal(m.resident[accountId], up2.data.id)
    assert.equal((await call('/res/me/picture', { token: resToken, form: pic(jpeg(1_000_001)) })).status, 400)
    assert.equal((await call('/res/me/picture', { form: pic() })).status, 401)
    await db.query(`update resident_accounts set closed_at = now() where id = $1`, [accountId])
    assert.equal((await map()).household[hid], undefined)
    await db.query(`update resident_accounts set closed_at = null, status = 'rejected' where id = $1`, [accountId])
    assert.equal((await map()).household[hid], undefined)
    await db.query(`update resident_accounts set status = 'approved' where id = $1`, [accountId])
    assert.equal((await map()).household[hid], up2.data.id)
  })

  test('the household export says whether there is a picture, not the picture', async () => {
    const ex = (await call(`/api/households/${hid}/export`, { cookie })).data
    assert.ok(!Number.isNaN(Date.parse(ex.resident_accounts[0].profile_picture)))
    const none = (await call(`/api/households/${H1}/export`, { cookie })).data
    for (const a of none.resident_accounts) assert.equal(a.profile_picture, null)
  })

  test('erasing the resident’s details removes their picture', async () => {
    const row = await db.one<any>(`select id, path from photos where owner_type = 'resident_face' and owner_id = $1`, [accountId])
    assert.ok(row)
    assert.equal((await call(`/api/residents/${rid}/erase`, { cookie, body: { reason: 'Asked in the app' } })).status, 200)
    assert.equal(await db.one(`select 1 from photos where owner_type = 'resident_face' and owner_id = $1`, [accountId]), null)
    assert.equal(existsSync(join(storage, row.path)), false)
    const m = await map()
    assert.equal(m.resident[accountId], undefined)
    assert.equal(m.household[hid], undefined)
  })
})

describe('public website: counters and contact messages', () => {
  test('counters on a small database are all hidden, and cached for 10 minutes', async () => {
    const r = await call('/res/stats')
    assert.equal(r.status, 200)
    assert.deepEqual(r.data, { households: null, pickups: null, answered: null, verifiedPct: null, replyHours: null })
    assert.equal(r.res.headers.get('cache-control'), 'public, max-age=600')
  })

  const msg = { name: 'Ngozi Test', email: 'ngozi.test@example.com', phone: '08000000000', topic: 'missed', message: 'The truck did not come to Palm Close today.' }
  const saved = async () => (await db.one<{ n: number }>('select count(*)::int as n from contact_messages'))!.n

  test('a valid message is saved and shows in notifications, whole, with phone and topic', async () => {
    const long = msg.message + ' ' + 'More detail. '.repeat(40)
    const r = await call('/res/contact', { body: { ...msg, message: long } })
    assert.equal(r.status, 200)
    assert.deepEqual(r.data, { ok: true })
    assert.equal(await saved(), 1)
    const ev = await db.one<{ title: string; detail: string }>(`select title, detail from events where kind = 'website' order by id desc limit 1`)
    assert.equal(ev!.title, 'New message from the website')
    assert.match(ev!.detail, /Ngozi Test \(ngozi\.test@example\.com, 08000000000\)/)
    assert.match(ev!.detail, /A missed pickup/)
    assert.ok(ev!.detail.includes(long.trim()), 'the whole message is in the notification')
  })

  test('the hidden trap field: answered ok, nothing saved', async () => {
    const r = await call('/res/contact', { body: { ...msg, website: 'http://spam.example' } })
    assert.equal(r.status, 200)
    assert.equal(await saved(), 1)
  })

  test('a too-short message is refused', async () => {
    const r = await call('/res/contact', { body: { ...msg, message: 'Hi' } })
    assert.equal(r.status, 400)
    assert.equal(await saved(), 1)
  })

  test('the 6th message in an hour from one connection is refused', async () => {
    for (let i = 0; i < 4; i++) assert.equal((await call('/res/contact', { body: msg })).status, 200)
    assert.equal(await saved(), 5)
    const r = await call('/res/contact', { body: msg })
    assert.equal(r.status, 429)
    assert.equal(r.data.code, 'too_many')
    assert.equal(await saved(), 5)
  })
})

describe('resident emails point to swaswaste.com', () => {
  test('approved, rejected, instructions and code emails', async () => {
    const { residentApprovedEmail, residentRejectedEmail, residentInstructionsEmail, codeEmail } = await import('../mailer')
    for (const m of [residentApprovedEmail('a@example.com', 'Ada Test'), residentRejectedEmail('a@example.com', 'Ada Test', 'Address not found'), residentInstructionsEmail('a@example.com', 'Ada Test')]) {
      assert.match(m.text + m.html, /https:\/\/swaswaste\.com\/(login|register)/)
      assert.doesNotMatch(m.text + m.html, /resident\.swaswaste\.com/)
      assert.doesNotMatch(m.text + m.html, /pilot/i)
    }
    const c = codeEmail('a@example.com', 'Ada Test', '123456', 10, 'sign-in', 'resident')
    assert.doesNotMatch(c.text + c.html, /pilot/i)
  })
})

/* ---- Households, residents and units (plan 2026-12-09). At the end of the file so the places added here
   (around the Garki spot G) change no counts in the describes above. ---- */
let estateResident = '' // the resident place added by the office below
describe('households and residents: kinds', () => {
  // Own admin and collector: earlier tests sign out, change the first admin's password and switch the first collector off
  before(async () => {
    const pw = await hashPassword('kinds-test-pw-1')
    await db.query(`insert into admins (username, name, password_hash) values ('kinds-super', 'Kinds Super', $1)`, [pw])
    const r = await call('/api/auth/login', { body: { username: 'kinds-super', password: 'kinds-test-pw-1' } })
    cookie = (r.res.headers.get('set-cookie') ?? '').split(';')[0]
    await db.query(`insert into collectors (name, phone, email, password_hash, status) values ('Kinds Collector', '08000000102', 'kinds.collector@test.example', $1, 'approved')`, [pw])
    await call('/app/auth/request-code', { body: { email: 'kinds.collector@test.example' } })
    collectorToken = (await call('/app/auth/verify', { body: { email: 'kinds.collector@test.example', code: lastCode() } })).data.token
  })
  test('existing and old-client places are households', async () => {
    const r = await db.one<any>(`select kind, unit from properties where id = $1`, [H1])
    assert.deepEqual([r.kind, r.unit], ['household', null])
  })
  test('the office adds a resident with a house or flat, never flagged as a duplicate', async () => {
    const body = { kind: 'resident', unit: 'Block C, Flat 4', address: '1 Sample Estate, Lokogoma', lat: G[0], lng: G[1], days: [2], bins: [{ wasteType: 'General', size: '120 L', qrCode: 'new' }], resident: { fullName: 'Test Resident One', phone: '08000000101', consent: true } }
    const a = await call('/api/households', { cookie, body })
    assert.equal(a.status, 201)
    estateResident = a.data.household.id
    const p = await db.one<any>(`select kind, unit, possible_duplicate_of from properties where id = $1`, [estateResident])
    assert.deepEqual([p.kind, p.unit, p.possible_duplicate_of], ['resident', 'Block C, Flat 4', null])
    const d = await call(`/api/households/${estateResident}`, { cookie })
    assert.equal(d.data.household.kind, 'resident')
    assert.ok(d.data.same_address.some((x: any) => x.id === H1))
    const row = (await call('/api/households', { cookie })).data.households.find((h: any) => h.id === estateResident)
    assert.deepEqual([row.kind, row.unit], ['resident', 'Block C, Flat 4'])
  })
  test('a resident needs a house or flat; a household drops one', async () => {
    const base = { address: '2 Sample Estate', lat: 9.1, lng: 7.5, days: [], bins: [] }
    const bad = await call('/api/households', { cookie, body: { ...base, kind: 'resident' } })
    assert.equal(bad.status, 400)
    assert.match(JSON.stringify(bad.data), /house or flat/)
    const h = await call('/api/households', { cookie, body: { ...base, unit: 'Flat 9' } })
    assert.equal(h.status, 201)
    const p = await db.one<any>(`select kind, unit from properties where id = $1`, [h.data.household.id])
    assert.deepEqual([p.kind, p.unit], ['household', null])
  })
  test('a household next to a resident is flagged against a household, never the resident', async () => {
    const h = await call('/api/households', { cookie, body: { address: '3 Sample Estate', lat: G[0] + 0.00001, lng: G[1], days: [], bins: [] } })
    const p = await db.one<any>(`select possible_duplicate_of from properties where id = $1`, [h.data.household.id])
    assert.ok(p.possible_duplicate_of)
    assert.notEqual(p.possible_duplicate_of, estateResident)
  })
  test('an old collector sync without kind still registers a household', async () => {
    const id = randomUUID()
    const s = await call('/app/sync', { token: collectorToken, body: { properties: [{ id, address: '4 Sample Road', lat: 9.2, lng: 7.6, days: [1], registeredAt: new Date().toISOString() }] } })
    assert.equal(s.status, 200)
    assert.equal((await db.one<any>(`select kind from properties where id = $1`, [id])).kind, 'household')
  })
})

describe('households and residents: self sign-up', () => {
  const form = { name: 'Estate Test', email: 'estate.test@example.com', phone: '08000000103', address: '1 Sample Estate, Lokogoma', lat: 9.0, lng: 7.3, bins: [{ wasteType: 'General', size: '120 L' }], consent: true }
  test('a resident sign-up needs a house or flat, and is approved as a resident', async () => {
    const r = { ...form, kind: 'resident' }
    const bad = await call('/res/auth/sign-up', { body: r })
    assert.equal(bad.status, 400)
    assert.match(JSON.stringify(bad.data), /house or flat/)
    assert.equal((await call('/res/auth/sign-up', { body: { ...r, unit: 'Flat 2' } })).status, 200)
    const v = await call('/res/auth/verify', { body: { email: r.email, code: lastCode() } })
    // The waiting screen says how they registered
    assert.deepEqual([v.data.pending, v.data.kind, v.data.unit], [true, 'resident', 'Flat 2'])
    const s = (await call('/api/review', { cookie })).data.signups.find((x: any) => x.email === r.email)
    assert.deepEqual([s.kind, s.unit, s.same_address], ['resident', 'Flat 2', 0])
    const link = await call(`/api/review/signups/${s.id}/link`, { cookie, body: { propertyId: H2 } })
    assert.equal(link.status, 400)
    assert.equal(link.data.message, 'A resident always gets their own bin, so approve them as new.')
    const a = await call(`/api/review/signups/${s.id}/approve`, { cookie, body: { ...form, days: [3], collectorId: null } })
    assert.equal(a.status, 200)
    const p = await db.one<any>(`select kind, unit, possible_duplicate_of from properties where id = $1`, [a.data.household.id])
    assert.deepEqual([p.kind, p.unit, p.possible_duplicate_of], ['resident', 'Flat 2', null])
  })
  test('a household sign-up keeps no unit', async () => {
    const h = { ...form, email: 'estate.house@example.com', kind: 'household', unit: 'Flat 7', lat: 9.01 }
    assert.equal((await call('/res/auth/sign-up', { body: h })).status, 200)
    await call('/res/auth/verify', { body: { email: h.email, code: lastCode() } })
    const s = (await call('/api/review', { cookie })).data.signups.find((x: any) => x.email === h.email)
    assert.deepEqual([s.kind, s.unit], ['household', null])
  })
  test('/res/me says which kind', async () => {
    const me = await call('/res/me', { token: await residentSignIn2() })
    assert.deepEqual([me.data.household.kind, me.data.household.unit], ['household', null])
  })
})

describe('units', () => {
  const owner = async () => residentSignIn2()
  test('the owner adds units; the same label in other capitals is refused', async () => {
    const t = await owner()
    const a = await call('/res/units', { token: t, body: { label: 'Flat A', fullName: 'Test Unit One', consent: true } })
    assert.equal(a.status, 201)
    const dup = await call('/res/units', { token: t, body: { label: ' flat a ', fullName: 'Test Unit Two', consent: true } })
    assert.equal(dup.status, 409)
    assert.equal(dup.data.message, 'This household already has a unit called flat a.')
    assert.equal((await call('/res/units', { token: t, body: { label: 'Flat B', fullName: 'Test Unit Two' } })).status, 400) // no consent
    for (const label of ['Flat 10', 'Flat 2']) assert.equal((await call('/res/units', { token: t, body: { label, fullName: 'Test Unit Three', consent: true } })).status, 201)
    const list = (await call('/res/units', { token: t })).data.units
    assert.deepEqual(list.map((u: any) => u.label), ['Flat 2', 'Flat 10', 'Flat A'])
    assert.equal((await db.one<any>(`select action, actor_kind from audit_log order by id desc limit 1`)).action, 'unit.add')
  })
  test('the owner renames and removes a unit; another household’s unit is not found', async () => {
    const t = await owner()
    const list = (await call('/res/units', { token: t })).data.units
    const ten = list.find((u: any) => u.label === 'Flat 10')
    assert.equal((await call(`/res/units/${ten.id}`, { token: t, method: 'PATCH', body: { label: 'Flat 11' } })).status, 200)
    const two = list.find((u: any) => u.label === 'Flat 2')
    assert.equal((await call(`/res/units/${two.id}`, { token: t, method: 'DELETE' })).status, 200)
    assert.deepEqual((await call('/res/units', { token: t })).data.units.map((u: any) => u.label), ['Flat 11', 'Flat A'])
    assert.equal((await call(`/res/units/${randomUUID()}`, { token: t, method: 'DELETE' })).status, 404)
  })
  test('a resident account cannot use units', async () => {
    await db.query(`update login_codes set created_at = created_at - interval '2 minutes' where resident_id = (select id from resident_accounts where lower(email) = 'estate.test@example.com')`)
    const v = await residentSignIn('estate.test@example.com')
    assert.equal(v.status, 200)
    const r = await call('/res/units', { token: v.data.token })
    assert.equal(r.status, 403)
    assert.equal(r.data.message, 'Units are for households.')
  })
  test('the office adds a unit and erases a unit name: label stays, name gone, never in the audit log', async () => {
    assert.equal((await call(`/api/households/${H1}/units`, { cookie, body: { label: 'House C', fullName: 'Test Unit Four', consent: true } })).status, 201)
    const d = await call(`/api/households/${H1}`, { cookie })
    const u = d.data.units.find((x: any) => x.label === 'Flat A')
    assert.equal((await call(`/api/units/${u.id}/erase`, { cookie, body: { reason: 'Asked by the person' } })).status, 200)
    const after = (await call(`/api/households/${H1}`, { cookie })).data.units.find((x: any) => x.id === u.id)
    assert.deepEqual([after.label, after.full_name, after.erased], ['Flat A', null, true])
    const ex = await call(`/api/households/${H1}/export`, { cookie })
    assert.ok(ex.data.units.some((x: any) => x.label === 'House C' && x.full_name === 'Test Unit Four'))
    const leaks = await db.one<any>(`select count(*)::int as n from audit_log where summary like '%Test Unit%'`)
    assert.equal(leaks.n, 0)
    assert.ok((await db.one<any>(`select count(*)::int as n from audit_log where action = 'unit.erase'`)).n >= 1)
  })
  test('a household with units cannot become a resident; one without can, with a house or flat', async () => {
    const r = await call(`/api/households/${H1}/kind`, { cookie, method: 'PUT', body: { kind: 'resident', unit: 'Flat 1' } })
    assert.equal(r.status, 409)
    assert.equal(r.data.message, 'Remove this household’s units first.')
    const h = await call('/api/households', { cookie, body: { address: '5 Sample Estate', lat: 9.3, lng: 7.7, days: [], bins: [] } })
    const id = h.data.household.id
    assert.equal((await call(`/api/households/${id}/kind`, { cookie, method: 'PUT', body: { kind: 'resident' } })).status, 400)
    assert.equal((await call(`/api/households/${id}/kind`, { cookie, method: 'PUT', body: { kind: 'resident', unit: 'Flat 5' } })).status, 200)
    assert.deepEqual(Object.values(await db.one<any>(`select kind, unit from properties where id = $1`, [id])), ['resident', 'Flat 5'])
    assert.equal((await call(`/api/households/${id}/units`, { cookie, body: { label: 'Flat A', fullName: 'Test Unit Five', consent: true } })).status, 403)
  })
})
