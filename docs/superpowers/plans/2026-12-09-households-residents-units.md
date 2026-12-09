# Households, residents and units Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registration offers Household or Resident; households can list unlimited units (label + name, with consent) from a Units page; big-estate residents sign up alone at a shared address with their own bins.

**Architecture:** Every place (`properties` row) gets a `kind` (`household` default, or `resident`) and, for residents, a `unit` (their house or flat). A new `units` table hangs off a household. The API carries `kind`/`unit` through office add, self sign-up and approval, skips duplicate flags for residents, and serves units to the owner (`/res/units`) and the office (`/api/households/:id/units`, `/api/units/:id`). The residents' app adds a type choice before sign-up and a Units page for households; the office dashboard adds the choice to its add form, tags and a filter on the list, a Units card and "Others at this address" on the place's page.

**Tech Stack:** NestJS + zod + Postgres (PGlite in tests) in `apps/api`; React + Vite + Tailwind in `apps/resident` and `apps/web`; `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-households-residents-units-design.md`

## Global Constraints

- Migrations are append-only: add migration **16** at the end of `SCHEMA` in `apps/api/src/schema.ts`; never edit 1 to 15.
- `kind` values exactly `'household'` and `'resident'`; default `'household'` for every existing and every old-client row.
- Units are always called **units** in code and copy, never residents. The person on a place is called **Owner** (household) or **Resident** (resident) on screen; storage stays in `residents` / `resident_accounts`.
- Never write names or phone numbers into the audit log (`apps/api/src/audit.ts` header rule): unit audit summaries use the unit **label** and the household address only.
- Consent before saving a person's name: unit create requires `consent: true`; store `consent_at`.
- The collector sync API (`SyncBody` in `apps/api/src/sync.ts`) must keep accepting payloads with no `kind` (old phones in the field). The current collector app has no registration screen, so it needs no UI change (corrects spec call 5).
- Copy: sample data only, no AEPB name, no em dashes.
- Any new residents' app page path must be added to the residents' page list in `/etc/caddy/Caddyfile` and `deploy/site/Caddyfile.snippet` (handbook 5k): `/units`.
- Show Innocent the "How are you registering?" screen and the Units page as mockups before building them (standing rule: designs before building).
- Commit only when Innocent asks; deploy with a database copy first.

## Review Focus

1. Unit labels that differ only by capitals or spaces ("Flat A" vs " flat a ") count as the same label: second one refused with 409 "This household already has a unit called <label as typed, trimmed>." (Task 3).
2. A resident account can never reach units: `/res/units` answers 403 for a resident, and the residents' app sends `/units` to Home for them (Tasks 3, 6).
3. An old collector app sync payload without `kind` registers a Household with no error (Task 1).
4. Erasing a unit's name removes it from the API, the export and the screen, keeps the label, and no unit name ever appears in `audit_log.summary` (Task 3).
5. A resident sign-up without a house or flat is refused with a clear message; a household sign-up that sends a `unit` stores none (Task 2).

---

### Task 1: Data model, office add and duplicate rules

**Files:**
- Modify: `apps/api/src/schema.ts` (append migration 16)
- Modify: `apps/api/src/households.ts` (`NewHousehold`, `createHousehold`)
- Modify: `apps/api/src/sync.ts` (duplicate check ignores residents)
- Modify: `apps/api/src/controllers/households.controller.ts` (list and detail return `kind`, `unit`, `same_address`)
- Test: `apps/api/src/test/api.test.ts` (new `describe('households and residents: kinds')`)

**Interfaces:**
- Produces: columns `properties.kind`, `properties.unit`; table `units`; `NewHousehold` fields `kind: 'household' | 'resident'` (default `'household'`) and `unit?: string` (1 to 60 chars, required when `kind === 'resident'`, dropped for households); exported `nearbyPlace(q, lat, lng, radiusM, kind)` in `households.ts` returning `{ id } | undefined` (returns undefined when `kind === 'resident'`; otherwise ignores places whose kind is `'resident'`); `GET /api/households` rows and `GET /api/households/:id` gain `kind`, `unit`; detail gains `same_address: { id, kind, unit, address }[]` (live places within `duplicateRadiusM`, excluding itself; empty for households with no neighbours).

Migration 16 contents:
```sql
alter table properties add column kind text not null default 'household' check (kind in ('household', 'resident'));--;
alter table properties add column unit text;--;
create table units (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id),
  label text not null,
  full_name text,
  consent_at timestamptz not null,
  added_by_resident uuid references resident_accounts(id),
  added_by_admin uuid references admins(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  erased_at timestamptz,
  erased_by uuid references admins(id)
);--;
create unique index units_label on units (property_id, lower(btrim(label))) where removed_at is null;--;
create index units_property on units (property_id) where removed_at is null
```

- [ ] **Step 1: Write the failing tests**

```ts
describe('households and residents: kinds', () => {
  test('existing and old-client places are households', async () => {
    const r = await db.one<any>(`select kind, unit from properties where id = $1`, [H1])
    assert.deepEqual([r.kind, r.unit], ['household', null])
  })
  test('the office adds a resident with a house or flat, never flagged as a duplicate', async () => {
    const body = { kind: 'resident', unit: 'Block C, Flat 4', address: '1 Sample Estate, Lokogoma', lat: G[0], lng: G[1], days: [2], bins: [{ wasteType: 'General', size: '120 L', qrCode: 'new' }], resident: { fullName: 'Test Resident One', phone: '08000000101', consent: true } }
    const a = await call('/api/households', { cookie, body })
    assert.equal(a.status, 201)
    const p = await db.one<any>(`select kind, unit, possible_duplicate_of from properties where id = $1`, [a.data.id])
    assert.deepEqual([p.kind, p.unit, p.possible_duplicate_of], ['resident', 'Block C, Flat 4', null])
    const d = await call(`/api/households/${a.data.id}`, { cookie })
    assert.ok(d.data.same_address.some((x: any) => x.id === H1))
  })
  test('a resident needs a house or flat; a household drops one', async () => {
    const base = { address: '2 Sample Estate', lat: 9.1, lng: 7.5, days: [], bins: [] }
    assert.equal((await call('/api/households', { cookie, body: { ...base, kind: 'resident' } })).status, 400)
    const h = await call('/api/households', { cookie, body: { ...base, unit: 'Flat 9' } })
    assert.equal((await db.one<any>(`select kind, unit from properties where id = $1`, [h.data.id])).unit, null)
  })
  test('a household next to a resident is not flagged', async () => {
    const h = await call('/api/households', { cookie, body: { address: '3 Sample Estate', lat: G[0] + 0.00001, lng: G[1], days: [], bins: [] } })
    // H1 is a household at G, so this is flagged against H1, never against the resident added above
    const p = await db.one<any>(`select possible_duplicate_of from properties where id = $1`, [h.data.id])
    assert.equal(p.possible_duplicate_of, H1)
  })
  test('an old collector sync without kind still registers a household', async () => {
    const id = randomUUID()
    const s = await call('/app/sync', { token: collectorToken, body: { properties: [{ id, address: '4 Sample Road', lat: 9.2, lng: 7.6, days: [1], registeredAt: new Date().toISOString() }] } })
    assert.equal(s.status, 200)
    assert.equal((await db.one<any>(`select kind from properties where id = $1`, [id])).kind, 'household')
  })
})
```
(Use the sync path and status the existing `describe('field sync')` tests use if they differ from `/app/sync` / 200.)

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/api && npm test`
Expected: the new tests fail (`column "kind" does not exist`).

- [ ] **Step 3: Implement** migration 16; `kind`/`unit` on `NewHousehold` with a zod `superRefine` ("Add the house or flat on the estate"); `createHousehold` writes them and uses `nearbyPlace`; `sync.ts` uses `nearbyPlace` with kind `'household'`; list and detail queries select `kind`, `unit`, and detail builds `same_address` with the same radius query.

- [ ] **Step 4: Run to verify they pass**

Run: `cd apps/api && npm test`
Expected: all tests pass, including every existing `describe`.

- [ ] **Step 5: Commit** (only when Innocent asks; otherwise leave staged work uncommitted)

---

### Task 2: Self sign-up, approval and `/res/me`

**Files:**
- Modify: `apps/api/src/controllers/resident.controller.ts` (`SignUp`, `me`)
- Modify: `apps/api/src/auth.ts` (sign-up stores `kind`/`unit` in `resident_accounts.signup`)
- Modify: `apps/api/src/controllers/review.controller.ts` (approve copies kind/unit; link refused for residents; review list shows kind, unit, `same_address`)
- Test: `apps/api/src/test/api.test.ts` (extend `describe('residents: self sign-up and approval')`)

**Interfaces:**
- Consumes: `NewHousehold` `kind`/`unit` and `createHousehold` from Task 1.
- Produces: `SignUp` body fields `kind` (default `'household'`), `unit` (required for resident, message "Add your house or flat on the estate"); `GET /api/review` signups gain `kind`, `unit`, `same_address: number`; `POST /api/review/signups/:id/link` answers 400 "A resident always gets their own bin, so approve them as new." for a resident sign-up; `/res/me` `household` gains `kind: 'household' | 'resident'`, `unit: string | null`.

- [ ] **Step 1: Write the failing tests**

```ts
test('a resident sign-up needs a house or flat, and is approved as a resident', async () => {
  const r = { ...form, email: 'estate.test@example.com', kind: 'resident' }
  assert.equal((await call('/res/auth/sign-up', { body: r })).status, 400)
  assert.equal((await call('/res/auth/sign-up', { body: { ...r, unit: 'Flat 2' } })).status, 200)
  await call('/res/auth/verify', { body: { email: r.email, code: lastCode() } })
  const s = (await call('/api/review', { cookie })).data.signups.find((x: any) => x.email === r.email)
  assert.deepEqual([s.kind, s.unit], ['resident', 'Flat 2'])
  assert.equal((await call(`/api/review/signups/${s.id}/link`, { cookie, body: { propertyId: H2 } })).status, 400)
  const a = await call(`/api/review/signups/${s.id}/approve`, { cookie, body: { ...form, days: [3], collectorId: null } })
  assert.equal(a.status, 200)
  const p = await db.one<any>(`select kind, unit from properties where id = $1`, [a.data.household.id])
  assert.deepEqual([p.kind, p.unit], ['resident', 'Flat 2'])
})
test('a household sign-up keeps no unit, and /res/me says which kind', async () => {
  // reuse Chidi (a household) from the sign-in describe
  const me = await call('/res/me', { token: await residentSignIn2() })
  assert.deepEqual([me.data.household.kind, me.data.household.unit], ['household', null])
})
```

- [ ] **Step 2: Run to verify they fail** — `cd apps/api && npm test`; expected: the two new tests fail.
- [ ] **Step 3: Implement** as in Interfaces. The office cannot change kind or unit in the approve body; they come from the stored sign-up.
- [ ] **Step 4: Run to verify they pass** — `cd apps/api && npm test`; all pass.
- [ ] **Step 5: Commit** (only when asked)

---

### Task 3: Units API, kind switch, export and erase

**Files:**
- Create: `apps/api/src/units.ts` (zod bodies and the shared queries)
- Modify: `apps/api/src/controllers/resident.controller.ts` (owner endpoints)
- Modify: `apps/api/src/controllers/households.controller.ts` (office endpoints, detail `units`, export)
- Modify: `apps/api/src/audit.ts` (rules for the office routes; summaries use label and address only)
- Test: `apps/api/src/test/api.test.ts` (new `describe('units')`)

**Interfaces:**
- Produces, in `units.ts`: `NewUnit = z.object({ label: string 1..40 trimmed, fullName: string 2..100 trimmed, consent: z.literal(true) })`, `EditUnit = NewUnit.omit({ consent }).partial()`; `listUnits(q, propertyId): Promise<{ id, label, full_name: string | null, erased: boolean, created_at }[]>` ordered by label (natural: `Flat 2` before `Flat 10`, use `localeCompare` with `numeric: true` in JS); `addUnit(q, propertyId, body, by: { resident?: string; admin?: string })`; a 409 `ConflictException('This household already has a unit called <label>.')` on the unique index.
- Residents' endpoints (ResidentGuard): `GET /res/units`, `POST /res/units`, `PATCH /res/units/:id`, `DELETE /res/units/:id` (sets `removed_at`). All answer **403** "Units are for households." when the account's place has `kind = 'resident'`, and 404 for a unit on another household. Each change writes `writeAudit` with `actorKind: 'resident'`, actions `unit.add`, `unit.edit`, `unit.remove`.
- Office endpoints (AdminGuard): `POST /api/households/:id/units`, `PATCH /api/units/:id`, `DELETE /api/units/:id`, `POST /api/units/:id/erase` (body `{ reason }`, sets `full_name = null`, `erased_at`, `erased_by`), `PUT /api/households/:id/kind` (body `{ kind, unit? }`; switching to resident needs `unit` and is refused with 409 "Remove this household's units first." while it has live units). Audit actions `unit.add`, `unit.edit`, `unit.remove`, `unit.erase`, `household.kind`.
- `GET /api/households/:id` gains `units` (from `listUnits`); the export includes `units` with names (erased ones as erased).

- [ ] **Step 1: Write the failing tests**

```ts
describe('units', () => {
  test('the owner adds units; the same label in other capitals is refused', async () => {
    const t = await residentSignIn2()
    assert.equal((await call('/res/units', { token: t, body: { label: 'Flat A', fullName: 'Test Unit One', consent: true } })).status, 201)
    const dup = await call('/res/units', { token: t, body: { label: ' flat a ', fullName: 'Test Unit Two', consent: true } })
    assert.equal(dup.status, 409)
    assert.equal(dup.data.message, 'This household already has a unit called flat a.')
    assert.equal((await call('/res/units', { token: t, body: { label: 'Flat B', fullName: 'Test Unit Two' } })).status, 400) // no consent
    const list = (await call('/res/units', { token: t })).data.units
    assert.deepEqual(list.map((u: any) => u.label), ['Flat A'])
  })
  test('a resident account cannot use units', async () => {
    // sign in the resident approved in Task 2 (estate.test@example.com)
    const v = await residentSignIn('estate.test@example.com')
    assert.equal((await call('/res/units', { token: v.data.token })).status, 403)
  })
  test('the office erases a unit name: label stays, name gone, never in the audit log', async () => {
    const d = await call(`/api/households/${H1}`, { cookie })
    const u = d.data.units[0]
    assert.equal((await call(`/api/units/${u.id}/erase`, { cookie, body: { reason: 'Asked by the person' } })).status, 200)
    const after = (await call(`/api/households/${H1}`, { cookie })).data.units[0]
    assert.deepEqual([after.label, after.full_name, after.erased], ['Flat A', null, true])
    const leaks = await db.one<any>(`select count(*)::int as n from audit_log where summary like '%Test Unit%'`)
    assert.equal(leaks.n, 0)
  })
  test('a household with units cannot become a resident', async () => {
    assert.equal((await call(`/api/households/${H1}/kind`, { cookie, body: { kind: 'resident', unit: 'Flat 1' } })).status, 409)
  })
})
```

- [ ] **Step 2: Run to verify they fail** — `cd apps/api && npm test`.
- [ ] **Step 3: Implement** `units.ts` and the endpoints per Interfaces.
- [ ] **Step 4: Run to verify they pass** — `cd apps/api && npm test`; all pass.
- [ ] **Step 5: Commit** (only when asked)

---

### Task 4: Mockups for Innocent (no product code)

**Files:**
- Create: `docs/mockups/units-v1/index.html` (static, website style, sample data)

**Interfaces:**
- Produces: two screens side by side at phone and laptop width: (a) **How are you registering?** with the two choices and their copy from the spec; (b) the **Units** page with three sample units (Flat A, Flat B, Flat C with fictional names), the "Add a unit" form open (Label, Name, consent tick "This person agreed to be listed on SWAS"), and the empty state ("No units yet. Add each flat or house on your property, so the office knows who shares your bins.").

- [ ] **Step 1:** Build the static page using the residents' app colours and type (`apps/resident/src/index.css`).
- [ ] **Step 2:** Open it in the browser pane (`swas-mockups` launch entry, port 5180, path `/units-v1/`), screenshot both widths.
- [ ] **Step 3:** Show Innocent; apply his changes; get a clear yes before Tasks 5 and 6.

---

### Task 5: Residents' app sign-up: the type choice

**Files:**
- Modify: `apps/resident/src/signup.ts` (`SignUpFields` gains `kind`, `unit`; `partReady` rules)
- Modify: `apps/resident/src/api.ts` (`SignUpBody` gains `kind`, `unit?`)
- Modify: `apps/resident/src/screens/SignUp.tsx` (choice screen before step 1; wording per kind; unit field in step 2 for residents)
- Test: `apps/resident/src/signup.test.ts`

**Interfaces:**
- Consumes: API `SignUp` fields from Task 2.
- Produces: `type Kind = 'household' | 'resident'`; `SignUpFields.kind: Kind | null`, `SignUpFields.unit: string`; `partReady(part, f)` is false for every part while `kind` is null, and part 2 also needs `unit.trim().length >= 1` when `kind === 'resident'`.

- [ ] **Step 1: Write the failing tests**

```ts
test('no step is ready before choosing household or resident', () => {
  assert.equal(partReady(1, { ...full, kind: null }), false)
})
test('a resident needs a house or flat for step 2; a household does not', () => {
  assert.equal(partReady(2, { ...full, kind: 'resident', unit: '' }), false)
  assert.equal(partReady(2, { ...full, kind: 'resident', unit: 'Flat 2' }), true)
  assert.equal(partReady(2, { ...full, kind: 'household', unit: '' }), true)
})
```
(`full` is the existing complete-fields fixture in `signup.test.ts`, extended with `kind: 'household', unit: ''`.)

- [ ] **Step 2: Run to verify they fail** — `cd apps/resident && npm test`.
- [ ] **Step 3: Implement** per the approved mockup: step 1 heading "The owner's details" for households; step 2 label "The estate's address" and a required "Your house or flat on the estate" field for residents; the body sends `kind` and, for residents only, `unit`.
- [ ] **Step 4: Run to verify they pass** — `cd apps/resident && npm test && npm run build`.
- [ ] **Step 5: Check in the browser** — `swas-api-demo` + `swas-resident`; sign up once as each kind; confirm the review queue shows the kind.
- [ ] **Step 6: Commit** (only when asked)

---

### Task 6: Residents' app Units page

**Files:**
- Modify: `apps/resident/src/route.ts` (`{ page: 'units' }`, `/units`; `navFor` returns `'units'`)
- Modify: `apps/resident/src/types.ts` (`Me.household.kind`, `Me.household.unit`)
- Create: `apps/resident/src/screens/Units.tsx`
- Modify: `apps/resident/src/screens/Shell.tsx` (Units item only when `me.household.kind === 'household'`)
- Modify: `apps/resident/src/main.tsx` (render Units; a resident on `/units` is sent to Home)
- Modify: `apps/resident/src/screens/Home.tsx` (resident shows "Flat 4 · address")
- Modify: `deploy/site/Caddyfile.snippet` (add `/units` to the residents' pages)
- Test: `apps/resident/src/route.test.ts`

**Interfaces:**
- Consumes: `/res/units` endpoints (Task 3), `/res/me` kind/unit (Task 2).
- Produces: `parseRoute('/units', '')` → `{ page: 'units' }`; `navFor({ page: 'units' })` → `'units'`; `menuFor(kind: 'household' | 'resident')` in `route.ts` returning the menu page list (`['home','pickups','reports','units']` for household, without `'units'` for resident).

- [ ] **Step 1: Write the failing tests**

```ts
test('units has its own address and menu item, for households only', () => {
  assert.deepEqual(parseRoute('/units', ''), { page: 'units' })
  assert.equal(navFor({ page: 'units' }), 'units')
  assert.deepEqual(menuFor('household'), ['home', 'pickups', 'reports', 'units'])
  assert.deepEqual(menuFor('resident'), ['home', 'pickups', 'reports'])
})
```

- [ ] **Step 2: Run to verify they fail** — `cd apps/resident && npm test`.
- [ ] **Step 3: Implement** the page per the approved mockup: list, add (label, name, consent tick), edit, remove with a confirm; 409 message shown under the label field.
- [ ] **Step 4: Run to verify they pass** — `cd apps/resident && npm test && npm run build`.
- [ ] **Step 5: Check in the browser** at phone and laptop width as a household and as a resident (no Units item; `/units` lands on Home).
- [ ] **Step 6: Commit** (only when asked)

---

### Task 7: Office dashboard

**Files:**
- Modify: `apps/web/src/pilot/api.ts` (`HouseholdRow.kind/unit`, `HouseholdDetail.kind/unit/units/same_address`, `Signup.kind/unit/same_address`, unit calls)
- Modify: `apps/web/src/pilot/pages/BinTools.tsx` (`AddHouseholdDrawer`: Household / Resident choice at the top replaces the `withResident` checkbox; Household shows an **Owner** section, Resident shows a **Resident** section plus "House or flat on the estate"; `ApproveSignupDrawer` shows the kind)
- Modify: `apps/web/src/pilot/pages/Households.tsx` (list: Household / Resident tag and a kind filter; detail: "Owner and consent" or "Resident and consent" heading, a **Units** card for households with add/edit/remove/erase, an **Others at this address** card for residents, a "Change to Household / Resident" action)
- Modify: `apps/web/src/pilot/pages/ReviewQueue.tsx` (kind tag on sign-ups; hide "Link to existing" for residents; "N others at this address")

**Interfaces:**
- Consumes: Task 1 to 3 endpoints and fields.

- [ ] **Step 1:** Implement the API types and calls; `cd apps/web && npm run build` passes.
- [ ] **Step 2:** Implement the screens; reuse `Choice` from `BinTools.tsx` for the type choice and the existing `EraseDialog` pattern for unit erase.
- [ ] **Step 3: Check in the browser** (`swas-api-demo` + `swas-web`): add one of each kind; add, edit, erase a unit; approve a resident sign-up; the list filter shows each kind.
- [ ] **Step 4:** `cd apps/web && npm test && npm run build` pass.
- [ ] **Step 5: Commit** (only when asked)

---

### Task 8: Handbook and release

**Files:**
- Modify: `docs/PROJECT_HANDBOOK.md`

- [ ] **Step 1:** Handbook: a new numbered item describing kinds, units, endpoints, the Caddy `/units` line, "not committed or live yet".
- [ ] **Step 2:** Full check: `cd apps/api && npm test`, `cd apps/resident && npm test && npm run build`, `cd apps/web && npm test && npm run build`.
- [ ] **Step 3:** When Innocent says deploy: database copy, add `/units` to the live `/etc/caddy/Caddyfile` residents' pages and reload Caddy, `swas-update`, check `/units` returns the residents' app and the migration ran (`select kind from properties limit 1`), then mark live in the handbook.
