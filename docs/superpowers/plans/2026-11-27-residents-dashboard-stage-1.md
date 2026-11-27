# Residents' dashboard, Stage 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Residents get their own phone-first web dashboard (sign in by email code, Home, Pickups with disputes, Reports with office replies), can join in two ways (registered by the team, or self sign-up approved by the office), and every bin label's QR opens a public "Report a problem with this bin" page.

**Architecture:** One migration adds resident accounts and widens `reports` so a report can come from a collector, a resident or an anonymous bin scan. A new `ResidentController` (`/res/...`, Bearer token, sessions of kind `resident`) serves a new `apps/resident` Vite app, built like `apps/collector`. Office additions extend the existing review, reports, households, collectors and contractors endpoints and pages. Collectors only ever see resident reports the office sent them as jobs.

**Tech Stack:** NestJS 11 + Postgres (PGlite locally), zod, node:test; React 19 + Vite 8 + Tailwind 4 + Leaflet; Resend email.

**Spec:** `docs/superpowers/specs/2026-11-27-residents-dashboard-design.md` (approved by Innocent, 27 Nov 2026). Read it with this plan; where they differ, the spec wins.

## Global Constraints

- PC holds fictional sample data only. Tests and the demo seed use made-up names, emails and phones.
- Never paste, log or commit keys (RESEND_API_KEY, DATABASE_URL). Never display `.env.local` or `/etc/swas/api.env`.
- Nothing goes live until Innocent says "publish"; back up the live database before any server update. No push or merge without his go-ahead.
- Code style: no semicolons, single quotes, plain-English comments, sentence-case UI copy, no ALL CAPS labels.
- A resident request is always limited, on the server, to the resident's own household (spec §4).
- Residents see a collector as first name and code only: `Amina (COL-004)`. Never surname or phone.
- Collector pickup records are never edited directly. A dispute changes a scan only by an admin decision, through `applyCorrection` (original kept in `original_result` / `original_reason`).
- Sign-in codes: 10-minute expiry (`CODE_MINUTES`), 5 tries (`CODE_TRIES`), `RESEND_SECONDS = 60`, per-hour cap (`CODES_PER_HOUR`), same as collectors.
- Resident sessions: kind `resident`, 90 days.
- Disputes and missed-pickup reports: up to 7 days back (today counts as day 0), refused on the server after that.
- Resident photos: shrunk on the phone to about 200 KB; server still enforces JPEG/PNG/WebP and the existing 2.5 MB cap.
- The residents' app is all-new code: no admin-dashboard code is shipped in it. Look: flat cards, canvas `#f1f3ef`, Urbanist, brand colours, works at 320 px.
- Collector-app reports keep working unchanged; the collector app version goes to `0.6.0`.
- Every resident action and every admin decision about residents goes in the audit log and Live activity. Resident sign-ins are events with `read: true`.

## Review Focus

1. **A resident tampering with ids** (another household's `binId`, `scanId`, report id or photo id in a request) must get 404, never data. Tests in Tasks 6, 7.
2. **The same email used twice** (self sign-up with an email that already has an approved account, or the office adding an email used by another household) must be refused with the spec's words, not create a second account. Tests in Tasks 4, 5.
3. **A day on the 7-day edge and timezone edges**: a pickup at 23:30 Lagos time 7 days ago is still disputable; 8 days ago is not. Dates are always Lagos dates (`localDate`). Tests in Tasks 2, 7.
4. **A collector phone with an old app** that still sends `resolutions` for a resident report must get it refused (`office_only`), and its download must never contain resident reports, names, phones or resident words. Tests in Task 10.
5. **Anonymous bin-scan flooding** (same IP or same label, many reports) must be throttled with a clear message, and an unknown or retired label must say so instead of erroring. Tests in Task 8.

---

### Task 1: Migration 11, resident accounts and wider reports

**Files:**
- Modify: `apps/api/src/schema.ts` (append migration 11 to the list)
- Test: `apps/api/src/test/api.test.ts` (new `describe('residents: database', ...)` inserted just before `describe('admin team and roles', ...)`)

**Interfaces:**
- Produces (tables and columns every later task uses):
  - `resident_accounts (id uuid pk default gen_random_uuid(), email text not null, name text not null, phone text not null, property_id uuid null references properties(id), resident_row_id uuid null references residents(id), status text not null check in ('pending','approved','rejected'), reject_reason text, self_signup boolean not null default false, signup jsonb null, email_verified_at timestamptz, first_signed_in_at timestamptz, last_seen_at timestamptz, created_at timestamptz not null default now(), created_by_admin uuid null references admins(id), decided_at timestamptz, decided_by uuid null references admins(id), closed_at timestamptz)`
  - unique index `resident_accounts_email` on `lower(email)` where `closed_at is null`; unique index `resident_accounts_household` on `property_id` where `closed_at is null and status <> 'rejected' and property_id is not null`
  - `signup` jsonb shape: `{ address, district?, lat, lng, accuracy?, bins: [{ wasteType, size }], accessNote?, consentAt }`
  - `login_codes`: `collector_id` drops not null; add `resident_id uuid references resident_accounts(id) on delete cascade`; check exactly one of the two is set; index `(resident_id, created_at desc)`
  - `sessions.kind` check becomes `('admin','collector','resident')`; `audit_log.actor_kind` check becomes `('admin','collector','resident','system')`
  - `reports`: add `reporter text not null default 'collector' check in ('collector','resident','anonymous')`, `resident_id uuid references resident_accounts(id)`, `subject_collector_id uuid references collectors(id)`, `scan_id uuid references scans(id)`, `missed_date date`, `caller_name text`, `caller_phone text`, `dispute_decision text check in ('confirmed','not_happened')`, `decided_by uuid references admins(id)`, `decided_at timestamptz`, `job_collector_id uuid references collectors(id)`, `job_instruction text`, `job_sent_at timestamptz`, `job_done_at timestamptz`, `job_note text`; `collector_id` drops not null; check `reporter <> 'collector' or collector_id is not null`; status check becomes `('open','in_progress','resolved')`; kind check becomes the existing six plus `'Problem with the collector'`, `'Bin damaged or stolen'`, `'Label torn or missing'`, `'Neighbour hiding bins or blocking collectors'`, `'Safety or something else'`, `'Disputed pickup'`; unique index `reports_one_dispute` on `(scan_id)` where `kind = 'Disputed pickup'`; index `(job_collector_id)` where `job_done_at is null`
  - `report_replies (id bigint generated always as identity pk, report_id uuid not null references reports(id), at timestamptz not null default now(), admin_id uuid not null references admins(id), body text not null)`, index `(report_id, at)`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL in `residents: database` with `relation "resident_accounts" does not exist`.

- [ ] **Step 3: Append migration 11 to `schema.ts`** with a one-line comment (`// 11: residents' accounts; reports from residents and bin scans, replies, disputes and jobs`). Drop and re-add the named checks (`reports_kind_check`, `reports_status_check`, `sessions_kind_check`, `audit_log_actor_kind_check`); look up the real constraint names with `\d` in a scratch PGlite if a drop fails.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS, all existing tests still pass (106 before this plan).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/schema.ts apps/api/src/test/api.test.ts
git commit -m "API: migration 11, resident accounts and resident reports"
```

---

### Task 2: Resident rules in one place (pure helpers)

**Files:**
- Create: `apps/api/src/residents.ts`
- Test: `apps/api/src/test/residents.test.ts`

**Interfaces:**
- Produces:
  - `RESIDENT_KINDS = ['Missed pickup', 'Full bin', 'Problem with the collector', 'Bin damaged or stolen', 'Label torn or missing', 'Neighbour hiding bins or blocking collectors', 'Illegal dumping', 'Safety or something else'] as const` (what residents and bin scanners may pick; `'Disputed pickup'` only comes from Pickups)
  - `KIND_WORDS: Record<string, string>`: resident-facing words, e.g. `'Full bin' → 'Full bin (before pickup day)'`, `'Safety or something else' → 'Safety or something else in my area'`, others unchanged
  - `NEVER_A_JOB = ['Disputed pickup', 'Problem with the collector']` (plus any `reporter = 'anonymous'` report, checked in Task 9)
  - `DISPUTE_DAYS = 7`, `RESIDENT_SESSION_DAYS = 90`, `RESIDENT_REPORTS_PER_DAY = 20`
  - `nextPickup(days: number[], today: string): string | null` (first Lagos date ≥ today whose weekday is in `days`; null when `days` is empty)
  - `canDispute(date: string, today: string): boolean` (true when `today − 7 days ≤ date ≤ today`, dates as `YYYY-MM-DD`)
  - `collectorShown(c: { name: string; code: string } | null): string` (`'Amina (COL-004)'`, or `'Not assigned yet'`)
  - `labelWords(q: { state: string; printed_at: string | null; delivered_at: string | null; placed_on: 'bin' | 'property' | null } | null): 'Waiting to print' | 'On the way' | 'On the bin' | 'On the gate or wall' | 'No label yet'`

- [ ] **Step 1: Write the failing tests**

```ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canDispute, collectorShown, labelWords, nextPickup } from '../residents'

// 2026-11-25 is a Wednesday (weekday 3)
test('next pickup is today, a later day this week, or none', () => {
  assert.equal(nextPickup([], '2026-11-25'), null)
  assert.equal(nextPickup([3], '2026-11-25'), '2026-11-25')
  assert.equal(nextPickup([1], '2026-11-25'), '2026-11-30')
  assert.equal(nextPickup([5, 1], '2026-11-25'), '2026-11-27')
})
test('disputes reach back 7 days and no further', () => {
  assert.equal(canDispute('2026-11-18', '2026-11-25'), true)
  assert.equal(canDispute('2026-11-17', '2026-11-25'), false)
  assert.equal(canDispute('2026-11-26', '2026-11-25'), false)
})
test('collectors show first name and code only', () => {
  assert.equal(collectorShown({ name: 'Amina Bello Yusuf', code: 'COL-004' }), 'Amina (COL-004)')
  assert.equal(collectorShown(null), 'Not assigned yet')
})
test('label state in resident words', () => {
  assert.equal(labelWords(null), 'No label yet')
  assert.equal(labelWords({ state: 'linked', printed_at: null, delivered_at: null, placed_on: null }), 'Waiting to print')
  assert.equal(labelWords({ state: 'linked', printed_at: '2026-11-20', delivered_at: null, placed_on: null }), 'On the way')
  assert.equal(labelWords({ state: 'linked', printed_at: '2026-11-20', delivered_at: '2026-11-21', placed_on: 'property' }), 'On the gate or wall')
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL to compile, `Cannot find module '../residents'`.

- [ ] **Step 3: Implement `apps/api/src/residents.ts`** using `weekday` and date maths from `lib.ts` (dates as UTC-midnight strings, as `datesBetween` does).

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/residents.ts apps/api/src/test/residents.test.ts
git commit -m "API: resident rules (next pickup, 7-day limit, collector name, label words)"
```

---

### Task 3: Resident sign-in

**Files:**
- Modify: `apps/api/src/auth.ts` (resident type, guard, AuthService methods; `sendCode` takes an owner)
- Modify: `apps/api/src/signins.ts` (kind `'resident'`, wording "the residents' dashboard")
- Modify: `apps/api/src/mailer.ts` (`codeEmail` gets an `app: 'collector' | 'resident'` option for the wording; subject still starts with the 6 digits)
- Create: `apps/api/src/controllers/resident.controller.ts` (`@Controller('res')`)
- Modify: `apps/api/src/server.ts` (register controller and `ResidentGuard`)
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: sign-in', ...)`)

**Interfaces:**
- Consumes: Task 1 tables; `RESIDENT_SESSION_DAYS` (Task 2).
- Produces:
  - `interface ResidentUser { id: string; name: string; email: string; propertyId: string | null; status: 'pending' | 'approved' | 'rejected' }`
  - `ResidentGuard` (only `status = 'approved'` and `closed_at is null` pass), `residentOf(req): ResidentUser`
  - `AuthService.resolve(token, kind: 'admin' | 'collector' | 'resident')`, `createSession(kind, ...)`, `endAllSessions(kind, ...)` widened to include `'resident'`
  - `AuthService.residentRequestCode(email): Promise<{ sentTo, resendInSeconds, expiresInMinutes, purpose }>`
  - `AuthService.residentVerify(email, code): Promise<{ token: string; resident: ResidentUser } | { pending: true; name: string; message: string } | never>`
  - Routes: `POST /res/auth/request-code {email}`, `POST /res/auth/verify {email, code}`, `POST /res/auth/sign-out` (guarded), `GET /res/me` stub returning `{ resident }` (filled in Task 6)
  - Copy constants: `RES_UNKNOWN = 'We don’t have that email. Sign up, or ask the office to add you.'`, `RES_PENDING = 'Thanks, your email is confirmed. The office will check your sign-up and email you when it’s approved.'`
  - Rejected account sign-in: 401 `{ code: 'rejected', message: 'We couldn’t approve your sign-up: <reason>. You can sign up again with corrected details.' }`

- [ ] **Step 1: Write the failing tests**

```ts
async function residentSignIn(email: string) {
  assert.equal((await call('/res/auth/request-code', { body: { email } })).status, 200)
  const v = await call('/res/auth/verify', { body: { email, code: lastCode() } })
  return v
}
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
    const s = await db.one<{ days: number }>(`select round(extract(epoch from expires_at - created_at) / 86400)::int as days from sessions where kind = 'resident' order by created_at desc limit 1`)
    assert.equal(s!.days, 90)
    const me = await call('/res/me', { token: v.data.token })
    assert.equal(me.data.resident.email, 'chidi.test@example.com')
    const ev = await db.one<{ title: string; read_at: string | null }>(`select title, read_at from events where kind = 'signin' order by id desc limit 1`)
    assert.equal(ev!.title, 'Chidi Okafor signed in to the residents’ dashboard')
    assert.ok(ev!.read_at)
    assert.equal((await call('/app/me', { token: v.data.token })).status, 401) // a resident token is not a collector token
  })
  test('codes can’t be asked for twice in a minute', async () => {
    await call('/res/auth/request-code', { body: { email: 'chidi.test@example.com' } })
    assert.equal((await call('/res/auth/request-code', { body: { email: 'chidi.test@example.com' } })).status, 429)
  })
  test('sign-out ends the session and is recorded', async () => {
    const v = await residentSignIn2()
    assert.equal((await call('/res/auth/sign-out', { method: 'POST', token: v })).status, 200)
    assert.equal((await call('/res/me', { token: v })).status, 401)
  })
})
```

`residentSignIn2()` is a test helper that clears `login_codes` for the account (`update login_codes set created_at = created_at - interval '2 minutes' where resident_id = ...`) and signs in again, returning the token. Keep one shared `residentToken` (Chidi, household `H1`) for later describes.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL, `/res/auth/request-code` returns 404 from Nest (no route).

- [ ] **Step 3: Implement.** Generalise `sendCode(owner: { kind: 'collector' | 'resident'; id; name; email }, purpose)` to read and write `login_codes.collector_id` or `.resident_id`; keep `codeHash(owner.id, code)`. `resolve('resident')` returns `id, name, email, property_id as "propertyId", status` where `closed_at is null`, and updates `last_seen_at`. `residentVerify` on an approved account sets `email_verified_at`, `first_signed_in_at`, `last_seen_at`, creates the session and calls `recordSignIn(db, { kind: 'resident', id, name }, false, {})`. Sign-out resolves first, then ends the session, then `recordSignIn(..., true)`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS, including the existing collector sign-in tests.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "API: residents sign in with an emailed code (90-day sessions)"
```

---

### Task 4: Self sign-up and the office's Sign-ups decisions

**Files:**
- Create: `apps/api/src/households.ts` (move the body of `POST /api/households` here so sign-up approval reuses it)
- Modify: `apps/api/src/controllers/households.controller.ts` (call `createHousehold`)
- Modify: `apps/api/src/controllers/resident.controller.ts` (`POST /res/auth/sign-up`)
- Modify: `apps/api/src/auth.ts` (`residentSignUp`)
- Modify: `apps/api/src/controllers/review.controller.ts` (sign-ups list, counts, three decisions)
- Modify: `apps/api/src/mailer.ts` (`residentApprovedEmail`, `residentRejectedEmail`)
- Modify: `apps/api/src/audit.ts` (RULES for the three decisions), `apps/api/src/events.ts` (EventKind `'resident'`)
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: self sign-up and approval', ...)`)

**Interfaces:**
- Consumes: Task 3 (`sendCode` with a resident owner, `residentVerify` returning `{ pending: true }`).
- Produces:
  - `createHousehold(q: Queryable, by: AdminUser, b: NewHouseholdBody): Promise<{ id: string; bins: { id: string; qrCode: string | null }[] }>` exported from `households.ts`, along with `NewHousehold`/`NewBin` zod schemas (moved, unchanged)
  - `POST /res/auth/sign-up` body: `{ name, email, phone, address, district?, lat, lng, accuracy?, bins: [{ wasteType, size }] (1–6), accessNote?, consent: true }` → same shape as request-code (`purpose: 'verify'`). Email with an approved or pending-and-confirmed account: 409 `'This email already has an account. Sign in instead.'` / `'This email is waiting for approval.'`. A rejected or never-confirmed account with the same email is replaced by the new details.
  - Verify on a pending account sets `email_verified_at`, writes event kind `'resident'` "New resident sign-up" (`detail: name · address`, `link: '/review?tab=signups'`), and an audit entry `resident.sign_up` (actor kind `resident`).
  - `GET /api/review` adds `signups: [{ id, name, email, phone, signup, created_at, nearby: [{ id, address, distance_m, has_account }] }]` (confirmed pending accounts only; nearby = households within `cfg.duplicateRadiusM`)
  - `GET /api/review/counts` adds `signups: number`
  - `POST /api/review/signups/:id/approve` body `{ address, district?, lat, lng, days: number[], collectorId: string | null, accessNote?, bins: [{ wasteType, size }] }`: creates the household with `createHousehold` (bins with `qrCode: 'new'`, so labels join "To print and deliver"), a `residents` row (`full_name`, `phone`, `consent = true`, `consent_at` = sign-up `consentAt`, `consent_by_admin` = approver), sets the account `approved`, `property_id`, `resident_row_id`, `decided_*`; emails `residentApprovedEmail`; event "Resident sign-up approved"
  - `POST /api/review/signups/:id/link` body `{ propertyId }`: 409 `'That household already has a resident account. Reject this sign-up with a reason instead.'` when it has one; otherwise approves onto that household, no new labels
  - `POST /api/review/signups/:id/reject` body `{ reason }` (3–300 chars): status `rejected`, `reject_reason`; emails `residentRejectedEmail`
  - Emails: subject `'You’re approved. Your SWAS labels are on the way'` with sign-in link `https://resident.swaswaste.com`; subject `'We couldn’t approve your SWAS sign-up'` with the reason in the body
  - Audit actions: `resident.approve`, `resident.link`, `resident.reject` (entity `resident_account`)

- [ ] **Step 1: Write the failing tests**

```ts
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
    const audit = await db.one<any>(`select action from audit_log order by id desc limit 1`)
    assert.equal(audit.action, 'resident.approve')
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
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL, `/res/auth/sign-up` 404.

- [ ] **Step 3: Implement** as in Interfaces. The move of `createHousehold` must leave `POST /api/households` behaviour identical (the existing "dashboard tools for households, bins and labels" tests prove it). The approval runs in one `db.tx`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS, all describes.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "API: residents sign up from anywhere; office approves, links or rejects"
```

---

### Task 5: Way in 1, the team registers the resident's email

**Files:**
- Modify: `apps/api/src/households.ts` (`NewHousehold` gains `residentEmail?: string`)
- Modify: `apps/api/src/controllers/households.controller.ts` (account routes; household detail includes the account)
- Modify: `apps/api/src/mailer.ts` (`residentInstructionsEmail`)
- Modify: `apps/api/src/audit.ts` (RULES)
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: registered by the team', ...)`)

**Interfaces:**
- Consumes: `createHousehold` (Task 4).
- Produces:
  - `residentEmail` on create: makes an `approved` account (`created_by_admin`, `self_signup = false`, name/phone from `resident` when given, else name `'Resident'` and phone `''`), linked to the new `residents` row
  - `GET /api/households/:id` adds `residentAccount: { id, email, status, first_signed_in_at, last_seen_at } | null`
  - `PUT /api/households/:id/resident-account` body `{ email }`: adds or changes the email; 409 `'That email is already used by another household.'`
  - `POST /api/households/:id/resident-account/instructions`: emails how to sign in (subject `'How to sign in to your SWAS residents’ dashboard'`); 404 when there is no account
  - Audit actions: `household.resident_account`, `household.resident_instructions`

- [ ] **Step 1: Write the failing tests**

```ts
describe('residents: registered by the team', () => {
  test('an email on Add household gives an approved account that can sign in at once', async () => {
    const h = await call('/api/households', { cookie, body: { address: '4 Test Street, Garki', lat: off(900)[0], lng: off(900)[1], days: [2], resident: { fullName: 'Emeka Test', phone: '08000000005', consent: true }, residentEmail: 'emeka.test@example.com', bins: [] } })
    assert.equal(h.status, 201)
    const d = await call(`/api/households/${h.data.id}`, { cookie })
    assert.equal(d.data.residentAccount.status, 'approved')
    assert.equal((await residentSignIn('emeka.test@example.com')).status, 200)
  })
  test('an email used by another household is refused', async () => {
    const r = await call(`/api/households/${H2}/resident-account`, { method: 'PUT', cookie, body: { email: 'EMEKA.test@example.com' } })
    assert.equal(r.status, 409)
    assert.equal(r.data.message, 'That email is already used by another household.')
  })
  test('send sign-in instructions emails the resident', async () => {
    await call(`/api/households/${H2}/resident-account`, { method: 'PUT', cookie, body: { email: 'funke.test@example.com' } })
    assert.equal((await call(`/api/households/${H2}/resident-account/instructions`, { method: 'POST', cookie })).status, 200)
    assert.equal(mailer.sent.at(-1)!.to, 'funke.test@example.com')
  })
})
```

Check the real create status code and response field in the existing "dashboard tools" tests and use the same.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL, `residentAccount` undefined.

- [ ] **Step 3: Implement** as in Interfaces.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "API: the team can give a household a resident account"
```

---

### Task 6: Home and Pickups for residents

**Files:**
- Modify: `apps/api/src/schedule.ts` (`dueBetween(db, from, to, opts?: { propertyId?: string })`)
- Modify: `apps/api/src/controllers/resident.controller.ts`
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: home and pickups', ...)`)

**Interfaces:**
- Consumes: `nextPickup`, `canDispute`, `collectorShown`, `labelWords` (Task 2); `ResidentGuard` (Task 3).
- Produces:
  - `GET /res/me` → `{ resident: { name, firstName, email }, household: { address, district, accessNote } , collector: string /* collectorShown */, bins: [{ id, code, wasteType, size, label: labelWords(...) }], nextPickup: { date: string; collectedAt: string | null } | null, month: { done: number; due: number }, recent: PickupDay[] /* last 5 */ }`
  - `GET /res/pickups?before=YYYY-MM-DD` → `{ days: PickupDay[], more: boolean }`: 30 days per page, newest first, never earlier than the household's registration
  - `PickupDay = { date, status: 'collected' | 'missed' | 'not_collected' | 'pending', scanId: string | null, at: string | null, reason: string | null, canDispute: boolean, canReportMissed: boolean, disputed: boolean, missedReported: boolean }` (one row per day, not per bin: collected when every due bin was collected; `not_collected` when a scan says so, with the collector's reason)
  - Pending accounts never reach these routes (guard).

- [ ] **Step 1: Write the failing tests**

```ts
describe('residents: home and pickups', () => {
  test('home shows only first name and code for the collector, and the household’s bins', async () => {
    const me = await call('/res/me', { token: residentToken })
    assert.equal(me.status, 200)
    assert.match(me.data.collector, /^[^ ]+ \(COL-\d{3,}\)$|^Not assigned yet$/)
    assert.ok(me.data.bins.every((b: any) => typeof b.label === 'string'))
    assert.equal(JSON.stringify(me.data).includes('0800'), false) // no collector phone
  })
  test('pickups list due days with a dispute button only within 7 days', async () => {
    const p = await call('/res/pickups', { token: residentToken })
    assert.equal(p.status, 200)
    for (const d of p.data.days) {
      const age = (Date.parse(localDate(Date.now())) - Date.parse(d.date)) / 86400_000
      if (age > 7) assert.equal(d.canDispute || d.canReportMissed, false)
    }
  })
  test('a resident never sees another household', async () => {
    const r = await call(`/res/pickups?before=2026-01-01&propertyId=${H2}`, { token: residentToken })
    assert.ok(r.data.days.every((d: any) => !('propertyId' in d)))
  })
})
```

Seed in a `before` of this describe: set `H1`'s `collection_days` to every day, insert one fictional scan on `H1`'s bin 9 days ago and one 2 days ago, so both sides of the limit appear.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL, `/res/pickups` 404.

- [ ] **Step 3: Implement.** Use `dueBetween` with `propertyId` for statuses, and a scans query for times, reasons and scan ids (latest scan per day). `month` counts days this Lagos month up to today.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS, including the existing "schedules, missed pickups and the pilot summary" tests (proves `dueBetween` unchanged without `opts`).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "API: residents see their next pickup, bins and pickup history"
```

---

### Task 7: Resident reports, disputes and photos

**Files:**
- Modify: `apps/api/src/controllers/resident.controller.ts`
- Modify: `apps/api/src/events.ts` (EventKind `'resident_report'`, `'dispute'`)
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: reports and disputes', ...)`)

**Interfaces:**
- Consumes: Task 2 constants; Task 6 pickup days.
- Produces:
  - `POST /res/reports` (multipart: fields + optional `file`) body `{ id: uuid, kind: RESIDENT_KINDS[number] | 'Disputed pickup', note: string (0–1000; required 3+ for 'Problem with the collector' and 'Safety or something else'), binId?, lat?, lng?, scanId? (disputes only, required), missedDate? ('Missed pickup' from Pickups) }` → `{ ok: true, id }`; safe to retry with the same `id`
  - Rules: `binId` and `scanId` must be on the resident's household, else 404; dispute and `missedDate` outside `canDispute` → 400 `'You can only report pickups from the last 7 days.'`; second dispute on a scan → 409 `'You’ve already said this pickup didn’t happen.'`; more than `RESIDENT_REPORTS_PER_DAY` today → 429 `'You’ve sent a lot of reports today. Try again tomorrow, or call the office.'`
  - `subject_collector_id`: dispute → the scan's `collector_id`; 'Problem with the collector' → the household's `collector_id`, or the collector of the latest scan at the household if that differs or there is none assigned; otherwise null
  - Writes `reporter = 'resident'`, `resident_id`, `property_id`; photo (if any) to storage as `photos (owner_type 'report')`; event `'dispute'` "Pickup disputed by a resident" or `'resident_report'` "<kind> reported by a resident" (`detail: resident name · address`, `link: /reports/<id>`); audit `resident.report` (actor kind `resident`)
  - `GET /res/reports` → `{ reports: [{ id, kind, kindWords, note, status: 'open' | 'in_progress' | 'resolved', reported_at, resolution, missed_date, scan_date, photos: string[], replies: [{ at, body }] }] }` own only, newest first
  - `GET /res/photos/:id`: only photos of the resident's own reports, else 404

- [ ] **Step 1: Write the failing tests**

```ts
describe('residents: reports and disputes', () => {
  const form = (f: Record<string, string>) => { const d = new FormData(); for (const [k, v] of Object.entries(f)) d.append(k, v); return d }
  test('a full-bin report reaches the office with the resident’s name', async () => {
    const id = randomUUID()
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id, kind: 'Full bin', note: 'Overflowing since Monday', binId: B1 }) })).status, 200)
    const r = await db.one<any>(`select reporter, resident_id, collector_id from reports where id = $1`, [id])
    assert.equal(r.reporter, 'resident')
    assert.equal(r.collector_id, null)
    const ev = await db.one<any>(`select detail from events where link = $1`, [`/reports/${id}`])
    assert.match(ev.detail, /Chidi Okafor/)
  })
  test('a dispute links the scan and its collector, once, within 7 days', async () => {
    const recent = (await call('/res/pickups', { token: residentToken })).data.days.find((d: any) => d.canDispute && d.scanId)
    const id = randomUUID()
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id, kind: 'Disputed pickup', note: 'Bin still full', scanId: recent.scanId }) })).status, 200)
    const r = await db.one<any>(`select subject_collector_id, scan_id from reports where id = $1`, [id])
    assert.equal(r.subject_collector_id, collectorId)
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Disputed pickup', note: 'Again', scanId: recent.scanId }) })).status, 409)
  })
  test('an old pickup or another household’s bin is refused', async () => {
    const old = await db.one<any>(`select id from scans where bin_id = $1 and scanned_at < now() - interval '8 days' limit 1`, [B1])
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Disputed pickup', note: 'x', scanId: old.id }) })).status, 400)
    const other = await db.one<any>(`select id from bins where property_id = $1 limit 1`, [H2])
    assert.equal((await call('/res/reports', { token: residentToken, form: form({ id: randomUUID(), kind: 'Full bin', note: 'x', binId: other.id }) })).status, 404)
  })
  test('the resident lists only their own reports', async () => {
    const r = await call('/res/reports', { token: residentToken })
    assert.ok(r.data.reports.length >= 2)
    assert.equal((await call('/res/reports', { token: otherResidentToken })).data.reports.length, 0)
  })
})
```

`otherResidentToken` is Emeka from Task 5 (the helper signs him in again here). If H2 has no bin, insert a fictional one in this describe's `before`.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL, `POST /res/reports` 404.

- [ ] **Step 3: Implement** with `FileInterceptor('file', { limits: { fileSize: 2_500_000 } })` and the same `MIME_EXT` check as `AppController.photo` (move `MIME_EXT` and the storage write into a small shared helper `savePhoto(cfg, db, { id, ownerType, ownerId, file, takenAt })` in `apps/api/src/photos.ts`, and use it from both).

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS, including "photos, consent and data requests".

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "API: residents report problems and dispute pickups"
```

---

### Task 8: The public bin page and anonymous reports

**Files:**
- Modify: `apps/api/src/controllers/resident.controller.ts`
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: bin page', ...)`)

**Interfaces:**
- Consumes: `savePhoto` (Task 7), `RESIDENT_KINDS`.
- Produces:
  - `GET /res/bin/:code` (no sign-in) → `{ code: 'QR-0142', state: 'active' | 'retired' | 'unknown', area: string | null /* 'Outside any area' when none */, binId: string | null }` (404 never used; unknown → `state: 'unknown'`). No address, names or household id.
  - `POST /res/bin/:code/report` (multipart, no sign-in) `{ kind: RESIDENT_KINDS[number], note (3–1000), name? (≤100), phone? (≤20), file? }` → `reporter = 'anonymous'`, `bin_id`, `property_id` from the bin, `caller_name`, `caller_phone`, subject collector as in Task 7 for 'Problem with the collector'; event `'resident_report'` "<kind> reported from a bin scan" (`detail: 'Anonymous, from bin scan'` or the caller's name)
  - Limits (in-memory, like `failures` in `auth.ts`): 3 per IP per hour and 10 per label per day → 429 `'Too many reports from here. Try again later, or call the office.'`; unknown/retired label → 404 `'This label isn’t in use. Check the code on the bin.'`
  - Use `req.ip` behind Caddy: set `app.set('trust proxy', 'loopback')` in `server.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('residents: bin page', () => {
  test('a stranger sees the label and area only', async () => {
    const r = await call(`/res/bin/${qr[0].toLowerCase()}`)
    assert.equal(r.data.state, 'active')
    assert.equal(JSON.stringify(r.data).includes('address'), false)
    assert.equal((await call('/res/bin/QR-999999')).data.state, 'unknown')
  })
  test('anonymous reports are marked and throttled', async () => {
    const f = () => { const d = new FormData(); d.append('kind', 'Illegal dumping'); d.append('note', 'Rubbish dumped by the bin'); return d }
    assert.equal((await call(`/res/bin/${qr[0]}/report`, { form: f() })).status, 200)
    const r = await db.one<any>(`select reporter, caller_name from reports where reporter = 'anonymous' order by received_at desc limit 1`)
    assert.equal(r.reporter, 'anonymous')
    await call(`/res/bin/${qr[0]}/report`, { form: f() })
    await call(`/res/bin/${qr[0]}/report`, { form: f() })
    assert.equal((await call(`/res/bin/${qr[0]}/report`, { form: f() })).status, 429)
  })
})
```

`qr[0]` must be a label linked to a live bin by this point in the file; if not, link one in the describe's `before`.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL, `/res/bin/...` 404.

- [ ] **Step 3: Implement** as in Interfaces.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "API: public bin page with anonymous, rate-limited reports"
```

---

### Task 9: Office side of resident reports, and scorecards

**Files:**
- Modify: `apps/api/src/controllers/misc.controller.ts` (reports list, detail, five actions)
- Modify: `apps/api/src/controllers/collectors.controller.ts` (counts, complaints on the collector page)
- Modify: `apps/api/src/controllers/contractors.controller.ts` (scorecard and CSV)
- Modify: `apps/api/src/controllers/review.controller.ts` (counts `disputes`, `residentReports`)
- Modify: `apps/api/src/audit.ts` (RULES)
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: office handles reports', ...)`)

**Interfaces:**
- Consumes: `applyCorrection` (`review.ts`), `NEVER_A_JOB` (Task 2).
- Produces:
  - `GET /api/reports?status=open|in_progress|resolved&from=collector|resident` (`resident` covers resident + anonymous). Each row adds `reporter`, `reported_by: { name, property_id, address } | { name: caller_name ?? 'Anonymous', phone: caller_phone, anonymous: true } | null`, `subject_collector: { id, name, code } | null`, `dispute_decision`, `job: { collector_id, collector_name, instruction, sent_at, done_at, note } | null`. Existing `collector_name` stays for collector reports (left join).
  - `GET /api/reports/:id` adds the same plus `replies: [{ at, body, admin_name }]` and `scan: { id, scanned_at, result, original_result, collector_name, collector_code } | null`
  - `POST /api/reports/:id/replies {body: 1–1000}`; `POST /api/reports/:id/status {status: 'open' | 'in_progress'}`; `POST /api/reports/:id/resolve {note: 3–1000}` (any open report; sets `resolution`, `resolved_at`)
  - `POST /api/reports/:id/dispute {decision: 'confirmed' | 'not_happened', note: 3–1000}`: only open `'Disputed pickup'`; `not_happened` runs `applyCorrection(q, { kind: 'scan_result', target_id: scan_id, to_value: 'not_collected', note: 'Resident dispute upheld: ' + note })`; both resolve the report and set `dispute_decision`, `decided_*`
  - `POST /api/reports/:id/job {collectorId, instruction: 3–300}`: 409 `'This report can’t be sent to a collector.'` when `kind` in `NEVER_A_JOB` or `reporter = 'anonymous'` or `reporter = 'collector'`; collector must be approved and active
  - Collectors list: `reports` counts only `reporter = 'collector'`; add `upheld_disputes` (subject = c, `dispute_decision = 'not_happened'`) and `resident_complaints` (subject = c, kind `'Problem with the collector'`)
  - `GET /api/collectors/:id` adds `complaints: [{ id, kind, reported_at, status, dispute_decision, from: resident name | caller name | 'Anonymous', property_id, address }]` (subject = this collector, newest first)
  - Contractor `Scorecard` adds `upheldDisputes`, `residentComplaints`; CSV gets two columns `Upheld disputes`, `Resident complaints` (counts only, no names)
  - `GET /api/review/counts` adds `disputes` (open disputes) and `residentReports` (open/in-progress resident + anonymous reports that are not disputes)
  - Audit actions: `report.reply`, `report.status`, `report.resolve`, `report.dispute`, `report.job`

- [ ] **Step 1: Write the failing tests**

```ts
describe('residents: office handles reports', () => {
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
  })
  test('upholding a dispute marks the scan not collected and keeps the original', async () => {
    const d = (await call('/api/reports?from=resident', { cookie })).data.reports.find((r: any) => r.kind === 'Disputed pickup')
    assert.equal((await call(`/api/reports/${d.id}/dispute`, { cookie, body: { decision: 'not_happened', note: 'Photo shows a full bin' } })).status, 200)
    const s = await db.one<any>(`select s.result, s.original_result from scans s join reports r on r.scan_id = s.id where r.id = $1`, [d.id])
    assert.equal(s.result, 'not_collected')
    assert.equal(s.original_result, 'collected')
    const c = (await call('/api/collectors', { cookie })).data.collectors.find((x: any) => x.id === collectorId)
    assert.equal(c.upheld_disputes, 1)
    const page = await call(`/api/collectors/${collectorId}`, { cookie })
    assert.equal(page.data.complaints[0].from, 'Chidi Okafor')
  })
  test('disputes and anonymous reports can’t become collector jobs', async () => {
    const all = (await call('/api/reports?from=resident', { cookie })).data.reports
    const anon = all.find((r: any) => r.reporter === 'anonymous')
    assert.equal((await call(`/api/reports/${anon.id}/job`, { cookie, body: { collectorId, instruction: 'Check it' } })).status, 409)
  })
  test('the contractor CSV has the two counts and no resident names', async () => {
    const r = await call('/api/contractors?format=csv', { cookie })
    assert.match(r.data, /Upheld disputes/)
    assert.equal(r.data.includes('Chidi'), false)
  })
})
```

Check the real shape of `GET /api/collectors` and `GET /api/collectors/:id` responses before writing the asserts (field names `collectors`, `collector`).

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/api test`
Expected: FAIL, `reported_by` undefined.

- [ ] **Step 3: Implement** as in Interfaces. Change every existing `join collectors c on c.id = r.collector_id` in reports queries to a `left join`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/api test`
Expected: PASS, including "contractors" and "review queue".

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "API: office replies to resident reports, decides disputes, sends jobs"
```

---

### Task 10: Collectors only get office jobs, never resident reports

**Files:**
- Modify: `apps/api/src/controllers/app.controller.ts` (bootstrap)
- Modify: `apps/api/src/sync.ts` (`resolutions` guard, new `jobsDone`)
- Modify: `apps/collector/src/store.ts` (types, `jobsDone` queue, `APP_VERSION = '0.6.0'`)
- Modify: `apps/collector/src/screens/Home.tsx` (an "Office jobs" list with "Done")
- Test: `apps/api/src/test/api.test.ts` (`describe('residents: collector jobs', ...)`), `apps/collector/src/label.test.ts` (new)

**Interfaces:**
- Consumes: job columns (Task 1), `POST /api/reports/:id/job` (Task 9).
- Produces:
  - Bootstrap `openReports` only `reporter = 'collector'`; new `jobs: [{ id, kind, bin_id, bin_code, address, instruction, sent_at }]` for `job_collector_id = me and job_done_at is null and status <> 'resolved'` (no resident name, phone or note)
  - Sync body `jobsDone: z.array(z.object({ reportId: uuid, note: string 0–500 optional, doneAt: When })).max(500).default([])`: only for jobs sent to this collector, else rejected `not_your_job`; sets `job_done_at`, `job_note`; event `'report'` "Office job done" (`detail: collector name · address`); the report stays open
  - Sync `resolutions` on a report whose `reporter <> 'collector'` → rejected `office_only`
  - A "Done" photo uses the existing photo queue with `ownerType: 'report_after'`
  - `SyncResult.accepted` gains `jobsDone: string[]`

- [ ] **Step 1: Write the failing tests**

```ts
describe('residents: collector jobs', () => {
  test('the collector download has jobs but no resident reports or names', async () => {
    const full = (await call('/api/reports?from=resident', { cookie })).data.reports.find((r: any) => r.kind === 'Full bin')
    assert.equal((await call(`/api/reports/${full.id}/job`, { cookie, body: { collectorId, instruction: 'Extra stop today: bin is full' } })).status, 200)
    const b = await call('/app/bootstrap', { token: collectorToken })
    assert.equal(b.data.openReports.some((r: any) => r.id === full.id), false)
    assert.equal(b.data.jobs[0].instruction, 'Extra stop today: bin is full')
    assert.equal(JSON.stringify(b.data.jobs).includes('Chidi'), false)
    assert.equal(JSON.stringify(b.data.jobs).includes('Overflowing since Monday'), false)
  })
  test('an old app can’t resolve a resident report; a job can only be marked done', async () => {
    const full = (await call('/api/reports?from=resident', { cookie })).data.reports.find((r: any) => r.kind === 'Full bin')
    const s = await call('/app/sync', { token: collectorToken, body: { resolutions: [{ reportId: full.id, resolution: 'Emptied it', resolvedAt: new Date().toISOString() }], jobsDone: [{ reportId: full.id, doneAt: new Date().toISOString() }] } })
    assert.equal(s.data.rejected[0].reason, 'office_only')
    assert.deepEqual(s.data.accepted.jobsDone, [full.id])
    const r = await db.one<any>(`select status, job_done_at from reports where id = $1`, [full.id])
    assert.notEqual(r.status, 'resolved')
    assert.ok(r.job_done_at)
  })
})
```

Use the real bootstrap path and rejected-item field names from `app.controller.ts` / `sync.ts` (`rejected: [{ type, id, reason }]`).

```ts
// apps/collector/src/label.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseLabel } from './store'
test('labels holding a web address still read as their code', () => {
  assert.equal(parseLabel('https://swaswaste.com/b/QR-0142'), 'QR-0142')
  assert.equal(parseLabel('https://resident.swaswaste.com/b/qr-0142'), 'QR-0142')
  assert.equal(parseLabel('SWAS:QR-0007'), 'QR-0007')
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @swas/api test` and `pnpm --filter @swas/collector test`
Expected: API FAIL (`jobs` undefined). Collector: if `parseLabel` is not case-insensitive the second assert fails; if it already passes, that's a finding about existing behaviour; keep the test and note it in the ledger.

- [ ] **Step 3: Implement** the API side, then the collector app: store the `jobs` list from bootstrap, a `jobsDone` outbox sent with the next sync, and on Home an "Office jobs" card list (address, bin code, kind, instruction, "Done" with optional note and photo). If `store.ts` imports browser-only code, move `parseLabel` into `apps/collector/src/label.ts` and re-export it from `store.ts`.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @swas/api test` then `pnpm --filter @swas/collector test` then `pnpm --filter @swas/collector build`
Expected: all PASS, build succeeds.

- [ ] **Step 5: Check in the preview.** Start `swas-api-demo` (after `pnpm --filter @swas/api build`) and `swas-collector`; send a job from the API with a fictional report; confirm the job shows on Home and "Done" clears it after sync. Screenshot without PINs or personal info.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src apps/collector/src
git commit -m "Collectors get office jobs only; resident reports stay with the office (app 0.6.0)"
```

---

### Task 11: QR labels hold a web address

**Files:**
- Modify: `apps/web/src/data/binStore.ts` (`qrPayload`)
- Test: `apps/web/src/data/labelUrl.test.ts` (new; add `"test": "node --test src/**/*.test.ts"` to `apps/web/package.json` and exclude `src/**/*.test.ts` in its tsconfig, as done in `apps/collector`)

**Interfaces:**
- Produces: `LABEL_URL_BASE = 'https://swaswaste.com/b/'` (one exported constant), `qrPayload(code) => LABEL_URL_BASE + code.toUpperCase()`. The printed text on the label does not change.

- [ ] **Step 1: Write the failing test**

```ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { qrPayload } from './binStore'
test('a label’s QR is the bin page address', () => {
  assert.equal(qrPayload('QR-0142'), 'https://swaswaste.com/b/QR-0142')
})
```

If `binStore.ts` can't load under node (browser imports), move `qrPayload` and `LABEL_URL_BASE` to `apps/web/src/data/labelUrl.ts` and import it in `binStore.ts` and `Qr.tsx`.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @swas/web test`
Expected: FAIL, actual `'SWAS:QR-0142'`.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/web test` then `pnpm --filter @swas/web build`
Expected: PASS, build succeeds. In the admin preview, open a label page, and decode the QR in the collector app's scanner (or check the SVG's payload) to confirm the address.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "Labels: QR codes open the bin page (https://swaswaste.com/b/<code>)"
```

---

### Task 12: Office dashboard pages

**Files:**
- Modify: `apps/web/src/pilot/pages/ReviewQueue.tsx` (Sign-ups tab, `?tab=signups`)
- Modify: `apps/web/src/pilot/pages/Reports.tsx` (and the report detail page it holds): "From a resident" / "Anonymous, from bin scan" badges, collector vs resident filter, who made it with link to the household, replies thread with reply box, "We're on it", "Resolve", dispute block with "Pickup confirmed" / "Pickup didn't happen", "Send to a collector" (hidden for `NEVER_A_JOB` and anonymous), job status
- Modify: `apps/web/src/pilot/pages/Households.tsx` (household page: "Resident account" card with Add email / Change email / Send sign-in instructions; Add household form: optional resident email)
- Modify: `apps/web/src/pilot/pages/CollectorProfile.tsx` ("Upheld disputes" and "Resident complaints" figures; complaints list with resident name and household link)
- Modify: `apps/web/src/pilot/pages/Collectors.tsx`, `Contractors.tsx` (the two new figures)
- Modify: `apps/web/src/pilot/pages/PilotOverview.tsx` (Needs attention: "Sign-ups waiting", "Disputes waiting", "Resident reports open", each linking to its page; hidden at zero)
- Modify: `apps/web/src/pilot/events.tsx` (icons for `resident`, `resident_report`, `dispute`), `apps/web/src/pilot/pages/AuditLog.tsx` (filter `['resident', 'Residents']`, actor kind `resident` shown as "Resident")
- Modify: `apps/web/src/pilot/api.ts` (types and calls for the endpoints of Tasks 4, 5, 9)

**Interfaces:**
- Consumes: every office endpoint from Tasks 4, 5 and 9, exactly as their Interfaces blocks give them.
- Produces: no new interfaces.

The web app has no component tests; this task is verified by type-check, build and the preview.

- [ ] **Step 1: Seed fictional demo data.** Extend `apps/api/src/seed-demo.ts`: two approved resident accounts on existing demo households, one pending confirmed sign-up, one resident Full bin report, one dispute on a recent scan, one anonymous bin report. Fictional names only (e.g. "Ngozi Demo", "Tunde Demo").

- [ ] **Step 2: Build the pages** listed above, following the existing page patterns (cards, `Dropdown`, the flat look from `index.css`). Sign-ups tab: each sign-up card shows name, email, phone, address, a small map with its pin and nearby households, then "Approve as a new household" (form prefilled from the sign-up: address, district, pin, bins, days, collector "Not on a round" allowed), "Link to an existing household" (pick from nearby), "Reject" (reason required).

- [ ] **Step 3: Check types and build**

Run: `pnpm --filter @swas/web build`
Expected: succeeds with no type errors.

- [ ] **Step 4: Check in the preview.** Rebuild and restart `swas-api-demo` with the demo seed, open `swas-web` (do not sign in as test accounts; use the already-signed-in admin tab). Walk: Overview shows the three Needs attention items → Review › Sign-ups → approve one → its labels appear in "To print and deliver" → Reports › filter "From residents" → reply and "We're on it" → uphold the dispute → collector page shows "Upheld disputes 1" → household page shows the Resident account card. Check at 375 px width too. Screenshots with personal info cropped.

- [ ] **Step 5: Commit**

```bash
git add apps/web apps/api/src/seed-demo.ts
git commit -m "Dashboard: sign-ups, resident reports and disputes, resident accounts"
```

---

### Task 13: Residents' app: set-up, sign-in and sign-up

**Files:**
- Create: `apps/resident/` (`package.json` name `@swas/resident`, `index.html`, `vite.config.ts` port `5175` with proxy `'/res/': 'http://127.0.0.1:3001'`, `tsconfig.json` excluding tests, `public/` with manifest and icons copied from `apps/collector/public`)
- Create: `apps/resident/src/main.tsx`, `index.css` (canvas `#f1f3ef`, Urbanist, brand tokens copied from `apps/collector/src/index.css`), `ui.tsx` (copy of collector `ui.tsx` pieces that are needed), `api.ts` (fetch `/res...`, Bearer token in `localStorage['swas.resident.token']`, wrapped in try/catch), `route.ts`
- Create: `apps/resident/src/screens/SignIn.tsx`, `SignUp.tsx`, `Waiting.tsx`
- Test: `apps/resident/src/route.test.ts`
- Modify: `C:\Users\DELL\Desktop\urbanice-landing\.claude\launch.json` (add `swas-resident`, port 5175, same shape as `swas-collector`)

**Interfaces:**
- Consumes: `/res/auth/*` (Tasks 3, 4).
- Produces:
  - `route.ts`: `type Route = { page: 'home' } | { page: 'pickups' } | { page: 'reports' } | { page: 'report'; id: string } | { page: 'new-report'; kind?: string; scanId?: string; missedDate?: string; binId?: string } | { page: 'sign-in' } | { page: 'sign-up' } | { page: 'bin'; code: string }`; `parseRoute(pathname: string, search: string): Route`; `go(r: Route): void` (history.pushState + an event); `/b/<code>` → `bin` with the code upper-cased
  - `api.ts`: `res<T>(path: string, opts?: { method?: string; body?: unknown; form?: FormData }): Promise<T>` throwing `ApiError { status, code?, message }`
- Screens: SignIn (email → "We sent a 6-digit code to e•••@example.com", code box, resend countdown 60 s, the spec's unknown/rejected messages with a "Sign up" link), SignUp (name, email, phone, address, district, Leaflet map with a draggable pin and "Use my location", bins list with waste type `General / Recyclable / Organic` and size `120 L / 240 L / 1,100 L`, access note, consent tick with text "I agree that AEPB and SWAS may keep my name, phone, email and address to run waste collection at my home. I can ask for them to be removed at any time."), then the code step, then Waiting ("Waiting for approval"), which is all a pending account sees.

- [ ] **Step 1: Write the failing test**

```ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRoute } from './route'
test('routes', () => {
  assert.deepEqual(parseRoute('/b/qr-0142', ''), { page: 'bin', code: 'QR-0142' })
  assert.deepEqual(parseRoute('/', ''), { page: 'home' })
  assert.deepEqual(parseRoute('/reports/new', '?kind=Full%20bin'), { page: 'new-report', kind: 'Full bin' })
  assert.deepEqual(parseRoute('/nonsense', ''), { page: 'home' })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm install` then `pnpm --filter @swas/resident test`
Expected: FAIL, cannot find `./route`.

- [ ] **Step 3: Implement** the set-up, `route.ts`, `api.ts` and the three screens. Same dependency versions as `apps/collector/package.json` (no `jsqr`).

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @swas/resident test` then `pnpm --filter @swas/resident build`
Expected: PASS, build succeeds.

- [ ] **Step 5: Check in the preview.** Start `swas-api-demo` and `swas-resident`; sign up with a fictional email; read only the Subject line of `apps/api/data/demo/OUTBOX.txt` for the code; confirm Waiting shows; approve it from the API tab; sign in. Check at 320 px and 375 px.

- [ ] **Step 6: Commit**

```bash
git add apps/resident pnpm-lock.yaml
git commit -m "Residents' app: sign in and sign up"
```

---

### Task 14: Residents' app: Home, Pickups, Reports and the bin page

**Files:**
- Create: `apps/resident/src/screens/Home.tsx`, `Pickups.tsx`, `Reports.tsx` (list + detail with replies), `NewReport.tsx`, `BinPage.tsx`
- Create: `apps/resident/src/photo.ts`
- Test: `apps/resident/src/photo.test.ts`, `apps/resident/src/words.test.ts`
- Create: `apps/resident/src/words.ts`

**Interfaces:**
- Consumes: `/res/me`, `/res/pickups`, `/res/reports`, `/res/photos/:id`, `/res/bin/:code` (Tasks 6–8); `route.ts`, `api.ts` (Task 13).
- Produces:
  - `photo.ts`: `fitInside(w: number, h: number, max: number): [number, number]` (keep aspect, longest side ≤ max) and `shrinkPhoto(file: File, targetBytes = 200_000): Promise<Blob>` (canvas, longest side 1280 then 960, JPEG quality 0.8 down to 0.5 until ≤ target)
  - `words.ts`: `pickupLine(d: PickupDay): string` ('Collected at 9:45', 'Missed', 'Couldn’t collect: <reason>', 'Not due yet'), `nextPickupLine(n: { date; collectedAt } | null, today: string): string` ('Not scheduled yet. The office will set your pickup days', 'Collected today at 9:45', 'Today', 'Tomorrow', 'Friday 27 November'), `statusWords(s): 'Open' | 'We’re on it' | 'Resolved'`; all times in Africa/Lagos

- [ ] **Step 1: Write the failing tests**

```ts
// photo.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitInside } from './photo'
test('photos keep their shape and fit the size', () => {
  assert.deepEqual(fitInside(4000, 3000, 1280), [1280, 960])
  assert.deepEqual(fitInside(800, 600, 1280), [800, 600])
})
// words.test.ts
import { nextPickupLine, pickupLine, statusWords } from './words'
test('pickup words', () => {
  assert.equal(nextPickupLine(null, '2026-11-25'), 'Not scheduled yet. The office will set your pickup days')
  assert.equal(nextPickupLine({ date: '2026-11-25', collectedAt: '2026-11-25T08:45:00Z' }, '2026-11-25'), 'Collected today at 9:45')
  assert.equal(nextPickupLine({ date: '2026-11-27', collectedAt: null }, '2026-11-25'), 'Friday 27 November')
  assert.equal(pickupLine({ date: '2026-11-24', status: 'not_collected', reason: 'Gate locked' } as any), 'Couldn’t collect: Gate locked')
  assert.equal(statusWords('in_progress'), 'We’re on it')
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @swas/resident test`
Expected: FAIL, modules missing.

- [ ] **Step 3: Implement** helpers, then screens:
  - **Home:** header (address, "Hello, <first name>"), next pickup card, "Your collector: Amina (COL-004)", bins with label words, a big "Report a problem" button (always visible without scrolling at 320 px), "This month: 11 of 12 pickups done", last few pickups, bottom tabs Home / Pickups / Reports, "Sign out".
  - **Pickups:** paged list ("Show older"); "This didn't happen" on disputable collected days and "Report missed pickup" on missed days within 7 days, both opening NewReport prefilled; "Already reported" when done.
  - **NewReport:** type (from `KIND_WORDS` order in the spec), note, optional bin, location (household / "Use my location"), optional photo (shrunk), Send; offline or error shows what to do.
  - **Reports:** list with status chips; detail with photos and office replies in order.
  - **BinPage (`/b/<code>`):** "Bin label QR-0142 · <area>", unknown/retired message; if signed in and the bin is one of theirs, go to NewReport with that bin; otherwise the anonymous form (type, note, optional photo, optional name and phone, "We'll only use these to call you back about this report").

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @swas/resident test` then `pnpm --filter @swas/resident build`
Expected: PASS, build succeeds; check the built JS size is under 250 KB gzip (`vite build` prints it).

- [ ] **Step 5: Check in the preview** (`swas-api-demo` + `swas-resident`, fictional accounts): Home, a dispute, a missed-pickup report, a report with a photo, the office reply from Task 12 showing, `/b/<code>` signed out (anonymous form) and signed in (own bin). At 320 px, 375 px and desktop. Screenshots with personal info cropped.

- [ ] **Step 6: Commit**

```bash
git add apps/resident
git commit -m "Residents' app: home, pickups with disputes, reports and the bin page"
```

---

### Task 15: Ready to publish (no publishing)

**Files:**
- Create: `deploy/resident/Caddyfile.snippet` (the site block to add on the server)
- Modify: `docs/PROJECT_HANDBOOK.md` (residents' app, address, DNS record, Caddy block, how `swas-update` builds and copies `apps/resident/dist`, the QR redirect, new commands and to-dos)
- Modify: `.gitattributes` only if new deploy files need LF (already covered by `deploy/** text eol=lf`)

**Interfaces:**
- Consumes: built `apps/resident/dist`.
- Produces: the exact steps Innocent and the server need when he says "publish".

- [ ] **Step 1: Write the Caddy block** (static files from `/home/swas/resident`, `/res/*` reverse-proxied to `127.0.0.1:3001`, SPA fallback to `index.html`, same headers as the collector block), modelled on the collector block in `/etc/caddy/Caddyfile` (read it over ssh; do not change the server).

- [ ] **Step 2: Write the DNS record** for whoever has NairaHost access: type `A`, host `resident`, value `189.105.32.173`, TTL default.

- [ ] **Step 3: Find out the NairaHost redirect.** Check (in the browser, Innocent signed in, or by asking him) whether NairaHost can redirect `swaswaste.com/b/*` to `https://resident.swaswaste.com/b/*` keeping the path. If it can't, change `LABEL_URL_BASE` (Task 11) to `https://resident.swaswaste.com/b/`, rerun `pnpm --filter @swas/web test`, update the test's expected value, and write the reason in the handbook. **Pilot labels must not be printed until this is settled.**

- [ ] **Step 4: Run everything**

Run: `pnpm --filter @swas/api test`, `pnpm --filter @swas/collector test`, `pnpm --filter @swas/web test`, `pnpm --filter @swas/resident test`, then `pnpm -r build`
Expected: all PASS, all builds succeed.

- [ ] **Step 5: Update the handbook** (no secrets), then commit

```bash
git add deploy docs/PROJECT_HANDBOOK.md apps/web
git commit -m "Residents' app: Caddy block, DNS record and publish steps"
```

- [ ] **Step 6: Stop and report to Innocent.** Publishing (DNS, Caddy, `swas-update` changes, database backup, migration 11 on live) waits for him to say "publish".
