/* ------------------------------------------------------------------
   Fills the DEMO database (data/demo) with FICTIONAL test data so the
   dashboard can be tried before field work starts. It never touches the
   pilot database or a real server.
     node dist/seed-demo.js           (only if the demo database is empty)
     node dist/seed-demo.js --reset   (wipe the demo database first)
   Collector emails for testing are written to data/demo/DEMO-LOGINS.txt.
------------------------------------------------------------------- */
import { randomUUID } from 'node:crypto'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Config } from './config'
import { Db } from './db'
import { addEvent } from './events'
import { localDate } from './lib'
import { runSync } from './sync'

const ROOT = resolve(__dirname, '..')
const DIR = join(ROOT, 'data', 'demo')

// Deterministic randomness so the demo looks the same each time
let seed = 20261123
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]

const COLLECTORS = ['Demo Collector Amina', 'Demo Collector Bayo', 'Demo Collector Chidi', 'Demo Collector Dupe', 'Demo Collector Emeka']
const STREETS = ['Demo Close', 'Sample Street', 'Test Crescent', 'Example Avenue', 'Placeholder Road']
const FIRST = ['Ada', 'Bola', 'Chinedu', 'Danjuma', 'Efe', 'Funmi', 'Garba', 'Hadiza', 'Ifeanyi', 'Jumoke', 'Kabir', 'Lami']
const ACCESS = ['Gate on the left, ring the bell', 'Bin is behind the generator house', 'Rear access through the side lane', '', 'Ask the security man at the gate', '']
const DAY_SETS = [[1, 3, 5], [2, 4, 6], [1, 4], [2, 5], [3, 6], [1, 2, 3, 4, 5, 6], [6]]
const CENTER: [number, number] = [9.0305, 7.4895]

async function main() {
  if (process.env.DATABASE_URL) throw new Error('Refusing to seed: DATABASE_URL is set. Demo data only goes into the local demo database.')
  if (process.argv.includes('--reset') && existsSync(DIR)) rmSync(DIR, { recursive: true, force: true })
  const db = await Db.open({ dir: DIR })
  if ((await db.one<{ n: number }>('select count(*)::int as n from collectors'))!.n) {
    await addExtras(db)
    console.log('The demo database already has data (sample positions and sign-up refreshed). Run with --reset to start it again.')
    return db.close()
  }

  // Collectors (fictional), with logins for testing the app
  const logins: string[] = []
  const collectors = []
  for (const [i, name] of COLLECTORS.entries()) {
    const email = `demo${i + 1}@swas-demo.example`
    const c = await db.one('insert into collectors (name, phone, email, must_change_password, first_signed_in_at) values ($1, $2, $3, false, now()) returning id, code, name, email', [name, `0800 000 00${String(i + 1).padStart(2, '0')}`, email])
    collectors.push(c)
    logins.push(`${c.code}  ${email}`)
  }

  // A demo area around the pilot spot
  const d = 0.006
  await db.query('insert into areas (name, polygon) values ($1, $2)', ['Demo area', JSON.stringify([[CENTER[0] - d, CENTER[1] - d], [CENTER[0] - d, CENTER[1] + d], [CENTER[0] + d, CENTER[1] + d], [CENTER[0] + d, CENTER[1] - d]])])

  // QR labels
  const qr: string[] = []
  for (let i = 1; i <= 60; i++) {
    const code = `QR-${String(i).padStart(4, '0')}`
    await db.query('insert into qr_codes (code, printed_count) values ($1, 1)', [code])
    qr.push(code)
  }
  await db.query(`select setval('qr_seq', 60)`)

  const cfg = new Config(join(ROOT, 'storage', 'demo'))
  const now = Date.now()
  const at = (daysAgo: number, hour: number) => new Date(now - daysAgo * 86400_000 - (new Date(now).getUTCHours() + 1 - hour) * 3600_000).toISOString()

  // 40 households registered over the first week, 8 per collector
  const bins: { id: string; lat: number; lng: number; days: number[]; by: (typeof collectors)[number]; since: number }[] = []
  for (let i = 0; i < 40; i++) {
    // Demo collector 1 gets extra households so a full round can be tried in the app
    const by = i % 4 === 0 ? collectors[0] : collectors[i % collectors.length]
    const since = 14 - Math.floor(i / 6)
    const lat = CENTER[0] + (rnd() - 0.5) * 0.009
    const lng = CENTER[1] + (rnd() - 0.5) * 0.009
    const days = by === collectors[0] ? [0, 1, 2, 3, 4, 5, 6] : pick(DAY_SETS)
    const pid = randomUUID()
    const bid = randomUUID()
    await runSync(db, cfg, by, {
      properties: [{ id: pid, address: `Plot ${10 + i * 3}, ${pick(STREETS)}`, district: 'Garki (demo)', lat, lng, accuracy: 6 + Math.round(rnd() * 10), days, accessNote: pick(ACCESS) || undefined, registeredAt: at(since, 9) }],
      residents: [{ id: randomUUID(), propertyId: pid, fullName: `${pick(FIRST)} Demo-Resident`, phone: `0800 000 ${String(1000 + i)}`, consent: true, consentAt: at(since, 9) }],
      bins: [{ id: bid, propertyId: pid, wasteType: pick(['General', 'General', 'General', 'Recyclable', 'Organic'] as const), size: pick(['120 L', '240 L', '240 L', '1,100 L'] as const), qrCode: qr[i], lat, lng, createdAt: at(since, 9) }],
      scans: [],
      reports: [],
      resolutions: [],
      jobsDone: [],
      corrections: [],
    })
    bins.push({ id: bid, lat, lng, days, by, since })
  }

  // Collection rounds: most due bins scanned, a few missed, a few GPS unverified
  for (let ago = 13; ago >= 0; ago--) {
    const date = localDate(now - ago * 86400_000)
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay()
    for (const by of collectors) {
      // Demo collector 1's round today is left open, to try in the app
      if (ago === 0 && by === collectors[0]) continue
      const scans = []
      for (const b of bins.filter((x) => x.by === by && x.since > ago && x.days.includes(wd))) {
        const roll = rnd()
        if (roll < 0.08) continue // missed
        if (ago === 0 && roll > 0.6) continue // still to do today
        const far = roll > 0.93
        scans.push({ id: randomUUID(), binId: b.id, scannedAt: at(ago, 7 + Math.floor(rnd() * 4)), lat: b.lat + (far ? 0.002 : (rnd() - 0.5) * 0.0003), lng: b.lng, accuracy: 5 + Math.round(rnd() * 12) })
      }
      if (scans.length) await runSync(db, cfg, by, { properties: [], residents: [], bins: [], scans, reports: [], resolutions: [], jobsDone: [], corrections: [], pendingAfter: 0, appVersion: '0.1.0-demo' })
    }
  }

  // A few problem reports, some resolved
  const kinds = ['Overflow', 'Illegal dumping', 'Damaged bin', 'Overflow', 'Full bin'] as const
  for (const [i, kind] of kinds.entries()) {
    const b = bins[i * 7]
    const id = randomUUID()
    await runSync(db, cfg, b.by, { properties: [], residents: [], bins: [], scans: [], reports: [{ id, kind, binId: b.id, lat: b.lat, lng: b.lng, note: `Demo report: ${kind.toLowerCase()} near the bin`, reportedAt: at(6 - i, 10) }], resolutions: i < 3 ? [{ reportId: id, resolution: 'Cleared and bin put back (demo)', resolvedAt: at(6 - i, 16) }] : [], jobsDone: [], corrections: [] })
  }
  // One collector still has records waiting on their phone
  await db.query('update collectors set pending_count = 7, last_sync_at = $2 where id = $1', [collectors[3].id, new Date(now - 26 * 3600_000)])

  await addExtras(db)
  writeFileSync(join(DIR, 'DEMO-LOGINS.txt'), `SWAS demo database: fictional collector emails (for testing the app only).\nSign in with one of these. With no email account set up, the code appears in OUTBOX.txt in this folder.\n\n${logins.join('\n')}\n`)
  console.log('Demo database ready: 5 collectors, 40 households, 2 weeks of collections, 5 reports, 2 residents with a report and a dispute, 1 resident sign-up. All fictional.')
  await db.close()
}

/**
 * Safe to run again: today's sample phone positions (so the live map has something to show)
 * and one sample sign-up waiting for approval. All fictional.
 */
async function addExtras(db: Db) {
  const cols = (await db.query<{ id: string }>(`select id from collectors where status = 'approved' and active order by code limit 3`)).rows
  const now = Date.now()
  await db.query(`delete from positions where at >= now() - interval '1 day'`)
  for (const [k, c] of cols.entries()) {
    // A walk along the demo streets over the last 40 minutes, one point every 2 minutes; the third phone went quiet 25 minutes ago
    const start: [number, number] = [CENTER[0] - 0.004 + k * 0.004, CENTER[1] - 0.004]
    const stop = k === 2 ? 25 : 0
    for (let m = 40; m >= stop; m -= 2) {
      const t = (40 - m) / 40
      const lat = start[0] + Math.sin(t * Math.PI) * 0.002 * (k % 2 ? -1 : 1)
      const lng = start[1] + t * 0.008
      await db.query('insert into positions (collector_id, at, lat, lng, accuracy) values ($1, $2, $3, $4, $5)', [c.id, new Date(now - m * 60_000), lat, lng, 6 + k * 3])
    }
  }
  if (!(await db.one(`select 1 from collectors where email = 'signup@swas-demo.example'`))) {
    await db.query(
      `insert into collectors (name, phone, email, must_change_password, active, status, self_signup, email_verified_at, created_at) values ($1, $2, $3, false, false, 'pending', true, now(), now() - interval '2 hours')`,
      ['Demo Signup Fatima', '0800 000 0099', 'signup@swas-demo.example'],
    )
  }
  await addResidents(db)
}

/**
 * Safe to run again: two residents' accounts on demo households, one self sign-up waiting for approval,
 * a Full bin report from one resident and a disputed pickup from the other. All fictional.
 */
async function addResidents(db: Db) {
  if (await db.one(`select 1 from resident_accounts where email = 'ngozi.demo@example.com'`)) return
  // Two households with a recent pickup, so one of them can be disputed
  const homes = (
    await db.query<{ id: string; address: string; lat: number; lng: number; resident_id: string | null; scan_id: string; collector_id: string; bin_id: string }>(
      `select p.id, p.address, p.lat, p.lng,
              (select r.id from residents r where r.property_id = p.id and r.erased_at is null order by r.consent_at limit 1) as resident_id,
              s.id as scan_id, s.collector_id, s.bin_id
         from properties p
         join lateral (select s.id, s.collector_id, s.bin_id from scans s join bins b on b.id = s.bin_id
                        where b.property_id = p.id and s.result = 'collected' and s.scanned_at >= now() - interval '3 days' order by s.scanned_at desc limit 1) s on true
        where p.removed_at is null and not exists (select 1 from resident_accounts a where a.property_id = p.id and a.closed_at is null)
        order by p.address limit 2`,
    )
  ).rows
  if (homes.length < 2) return console.log('No households with a recent pickup, so no demo residents were added.')
  const [ngozi, tunde] = homes
  const account = async (h: (typeof homes)[number], name: string, email: string, phone: string) =>
    (
      await db.one<{ id: string }>(
        `insert into resident_accounts (email, name, phone, property_id, resident_row_id, status, self_signup, email_verified_at, first_signed_in_at, last_seen_at, created_at, decided_at)
         values ($1, $2, $3, $4, $5, 'approved', false, now() - interval '5 days', now() - interval '5 days', now() - interval '3 hours', now() - interval '6 days', now() - interval '6 days') returning id`,
        [email, name, phone, h.id, h.resident_id],
      )
    )!.id
  const ngoziId = await account(ngozi, 'Ngozi Demo', 'ngozi.demo@example.com', '0800 000 0201')
  const tundeId = await account(tunde, 'Tunde Demo', 'tunde.demo@example.com', '0800 000 0202')

  // Ngozi: her bin is full before pickup day
  const fullId = randomUUID()
  await db.query(
    `insert into reports (id, kind, bin_id, property_id, lat, lng, note, reported_at, reporter, resident_id)
     values ($1, 'Full bin', $2, $3, $4, $5, $6, now() - interval '2 hours', 'resident', $7)`,
    [fullId, ngozi.bin_id, ngozi.id, ngozi.lat, ngozi.lng, 'Demo: the bin is full and pickup is not until Friday.', ngoziId],
  )
  await addEvent(db, 'resident_report', 'Full bin reported by a resident', { detail: `Ngozi Demo · ${ngozi.address}`, link: `/reports/${fullId}` })

  // Tunde: says the latest pickup didn't happen
  const disputeId = randomUUID()
  await db.query(
    `insert into reports (id, kind, bin_id, property_id, lat, lng, note, reported_at, reporter, resident_id, subject_collector_id, scan_id)
     values ($1, 'Disputed pickup', $2, $3, $4, $5, $6, now() - interval '1 hour', 'resident', $7, $8, $9)`,
    [disputeId, tunde.bin_id, tunde.id, tunde.lat, tunde.lng, 'Demo: nobody came, the bin is still full.', tundeId, tunde.collector_id, tunde.scan_id],
  )
  await addEvent(db, 'dispute', 'Pickup disputed by a resident', { detail: `Tunde Demo · ${tunde.address}`, link: `/reports/${disputeId}` })

  // Kemi: signed up herself and confirmed her email, a few metres from Ngozi's household
  const signup = {
    address: `Flat 2, beside ${ngozi.address}`,
    district: 'Garki (demo)',
    lat: ngozi.lat + 0.00008,
    lng: ngozi.lng + 0.00005,
    accuracy: 12,
    bins: [
      { wasteType: 'General', size: '240 L' },
      { wasteType: 'Recyclable', size: '120 L' },
    ],
    accessNote: 'Blue gate, ring the bell',
    consentAt: new Date(Date.now() - 90 * 60_000).toISOString(),
  }
  await db.query(
    `insert into resident_accounts (email, name, phone, status, self_signup, signup, email_verified_at, created_at) values ($1, $2, $3, 'pending', true, $4, now() - interval '80 minutes', now() - interval '90 minutes')`,
    ['kemi.demo@example.com', 'Kemi Demo', '0800 000 0203', JSON.stringify(signup)],
  )
  await addEvent(db, 'resident', 'New resident sign-up', { detail: `Kemi Demo · ${signup.address}`, link: '/review?tab=signups' })
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
