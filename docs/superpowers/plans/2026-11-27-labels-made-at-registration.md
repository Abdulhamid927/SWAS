# Labels made at registration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Add household" makes each bin's label at the house. The office then prints personalised labels from a "To print and deliver" list and marks them delivered, recording where each one went. The collector app double-checks the first scan, and can log pickups made before a label arrives.

**Architecture:** One new migration (10) adds delivery fields to `qr_codes` and a `Wrong label` report kind. The API gains `makeLabel`, a queue endpoint and a delivered endpoint, and passes `'new'` through the existing household and label endpoints. The web app gets a new `LabelQueue.tsx` view, a personalised print sheet and a `DeliverDialog`. The collector app gets a first-scan confirmation and "Log without label".

**Tech Stack:** NestJS and zod. The database is PGlite on the dev PC and pg on the server. React, react-router and Tailwind for the web app. The collector app is a React PWA. Tests use `node --test` (`pnpm test` in `apps/api`).

**Spec:** `docs/superpowers/specs/2026-11-27-labels-made-at-registration-design.md`

## Global Constraints

- Code style: no semicolons, single quotes, long lines. Don't run plain prettier. If you need formatting, use `--print-width 250`.
- The QR code stays `QR-` plus digits. The address never goes inside the QR, only as printed text.
- One label per bin. `placed_on` is `'bin'` or `'property'`. UI wording: "On the bin" / "On the gate or wall".
- A bin is locked at registration only when "Use my location" was used **and** accuracy ≤ **50 m** (`LOCK_ACCURACY_M`).
- Overview flags households whose labels were printed and not delivered after **3 days**.
- A pickup made before the label arrives: `result = 'unverified'`, `reason = 'Label not up yet'`.
- A pre-printed label picked in "Add household" counts as delivered at once, with `placed_on = 'bin'`.
- Audit entries and events never include resident names.
- Fictional sample data only. Nothing is deployed. Publishing is a separate step that needs Innocent's "publish".
- Before every commit: `pnpm test` in `apps/api` passes, and `pnpm build` passes in any app you touched.

## Review Focus

1. **The `'new'` keyword in lower or mixed case** (e.g. `"New"`) must still mean "make a label", not fail the `QR-` pattern. Test in Task 1.
2. **Two bins both set to "new"** must get two different codes. The duplicate-label check must not treat two `'new'` values as a clash. Test in Task 1.
3. **Marking delivered a label that was never printed, or is retired, or isn't on a bin** must be refused with a clear message, and nothing may be half-saved. Test in Task 2.
4. **A household that gets a replacement label after its first labels were delivered** must reappear in the queue with only the new label. Test in Task 2.
5. **An offline phone** that synced a "Log without label" pickup after the label was marked delivered must still have the pickup accepted, as unverified. Test in Task 3.

---

### Task 0: Put the finished office tools on their own branch

The working tree already holds the finished, unpublished office tools and Overview fixes. They need their own commit before this work starts.

- [ ] **Step 1:** `git switch -c office-tools-and-labels` in `C:\Users\DELL\Desktop\swas`
- [ ] **Step 2:** `pnpm test` in `apps/api`. Expected: 83 pass.
- [ ] **Step 3:** Commit everything except `docs/superpowers/`: `git add apps docs/PROJECT_HANDBOOK.md` then `git commit -m "Office tools: add households, bins and labels from the dashboard; Overview map and card fixes"`
- [ ] **Step 4:** `git add docs/superpowers` then `git commit -m "Design and plan: labels made at registration"`

### Task 1: API — make labels at registration (migration 10, `makeLabel`, `'new'`)

**Files:**
- Create: `apps/api/src/labels.ts`
- Modify: `apps/api/src/schema.ts` (append migration 10), `apps/api/src/controllers/households.controller.ts` (`NewBin`, `NewHousehold`, `add`, `insertBin`), `apps/api/src/controllers/bins.controller.ts` (`generate` uses `makeLabel`; `PUT bins/:id/qr` accepts `'new'`; `POST qr/printed` sets `printed_at`), `apps/api/src/audit.ts` (household.add and bin.label summaries mention labels made)
- Test: `apps/api/src/test/api.test.ts`. Add a new `describe('labels made at registration', …)` after `'dashboard tools for households, bins and labels'`.

**Interfaces:**
- Produces:
  - `makeLabel(q: Queryable): Promise<string>`. Takes `nextval('qr_seq')`, inserts into `qr_codes` and returns the `QR-NNNN` code.
  - `LabelChoice = z.union([z.string().trim().toLowerCase().pipe(z.literal('new')), QrCode])`, exported from `labels.ts`. Use it in `NewBin.qrCode` (`.nullable().optional()`) and in the `Label` body of `PUT bins/:id/qr`.
  - `insertBin(q, propertyId, x, lat, lng, adminId, locked: boolean): Promise<{ id: string; code: string; qrCode: string | null; made: boolean }>`
  - The `POST /api/households` response adds `labelsMade: string[]`. The body adds `accuracy?: number` (0–5000).
  - The `PUT /api/bins/:id/qr` response `bin.qr_code` is the made code when `'new'` was sent.
- Migration 10, exact SQL:
  ```sql
  alter table qr_codes add column printed_at timestamptz;--;
  alter table qr_codes add column delivered_at timestamptz;--;
  alter table qr_codes add column placed_on text check (placed_on in ('bin', 'property'));--;
  alter table qr_codes add column delivered_by uuid references admins(id);--;
  update qr_codes set printed_at = created_at where printed_count > 0;--;
  update qr_codes set delivered_at = linked_at, placed_on = 'bin' where state = 'linked';--;
  alter table reports drop constraint reports_kind_check;--;
  alter table reports add constraint reports_kind_check check (kind in ('Overflow', 'Illegal dumping', 'Damaged bin', 'Missed pickup', 'Full bin', 'Wrong label'))
  ```

- [ ] **Step 1: Write failing tests**
  - `test('"new" makes a label for each bin, linked but not printed or delivered')`. POST a household with `bins: [{…, qrCode: 'new'}, {…, qrCode: 'New'}]`. Assert:
    - `r.data.labelsMade.length === 2`
    - the two codes are different and match `/^QR-\d{4,}$/`
    - in `qr_codes`: `state = 'linked'`, `printed_count = 0`, `delivered_at` null
  - `test('a pre-printed label picked at registration counts as delivered on the bin')`. Assert `delivered_at` is not null and `placed_on === 'bin'`.
  - `test('a good phone location locks the bins at once; a map pin or poor accuracy does not')`. Three households:
    - `accuracy: 12` → `gps_locked_at` not null
    - `accuracy: 80` → null
    - no accuracy → null
  - `test('replacing a label with "new" retires the old one and makes a fresh undelivered label')`. Assert the old label is `retired`, and the new one has `delivered_at` null.
  - `test('printing sets printed_at once')`. Call `/qr/printed` twice. Assert `printed_count = 2` and that `printed_at` is unchanged after the second call.
- [ ] **Step 2:** `pnpm test` in `apps/api`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement**
  - In `add`, filter `'new'` out of the duplicate and `freeLabel` checks.
  - `locked = b.accuracy != null && b.accuracy <= LOCK_ACCURACY_M` (import from `sync.ts`).
  - In `insertBin`:
    - with `'new'`, call `makeLabel` first;
    - set `gps_locked_at = now()` when `locked`;
    - for a picked existing code, also set `delivered_at = now(), placed_on = 'bin', delivered_by = adminId`.
  - `generate` loops `makeLabel`.
  - In `/qr/printed`, set `printed_at = coalesce(printed_at, now())`.
  - Audit summaries:
    - "Added household … with N bins; made labels QR-0142, QR-0143"
    - "Made new label QR-0150 for bin BN-00012 (replaces QR-0142)"
- [ ] **Step 4:** `pnpm test`. Expected: all pass.
- [ ] **Step 5:** Commit: `git commit -am "API: make labels when adding a household or replacing a label"` (and `git add apps/api/src/labels.ts`)

### Task 2: API — the queue, marking delivered, label details

**Files:**
- Modify: `apps/api/src/controllers/bins.controller.ts` (new `GET qr/queue`, `POST qr/delivered`; more fields in `GET qr` and `GET qr/:id`), `apps/api/src/controllers/households.controller.ts` (the household detail's bins add label fields), `apps/api/src/audit.ts` (rule `'POST /api/qr/delivered'` → action `qr.delivered`)
- Test: same describe block as Task 1.

**Interfaces:**
- `GET /api/qr/queue` → `{ households: QueueHousehold[] }`:
  ```ts
  type QueueLabel = { code: string; bin_id: string; bin_code: string; waste_type: string; size: string; printed_count: number; printed_at: string | null }
  type QueueHousehold = { id: string; address: string; district: string | null; area_name: string | null; registered_at: string; stage: 'print' | 'deliver'; labels: QueueLabel[] }
  ```
  It includes every live household with at least one label that is `state = 'linked'` and has `delivered_at` null. `labels` holds only those labels. `stage` is `'print'` if any of them has `printed_count = 0`, else `'deliver'`. Sort oldest `registered_at` first.
  - Declare this route **before** `GET qr/:id`, or `queue` gets parsed as a code.
- `POST /api/qr/delivered` takes `{ labels: { code: QrCode; placedOn: 'bin' | 'property' }[] (1–500), deliveredAt?: ISO string }` and returns `{ delivered: number }`.
  - It runs in one transaction. Each label must be `linked` and have `printed_count > 0`. Otherwise return 400: "`QR-0142` hasn't been printed yet. Print it first.", or "`QR-0142` isn't on a bin."
  - It sets `delivered_at = coalesce($deliveredAt, now())`, `placed_on` and `delivered_by`.
  - A label that's already delivered may be sent again, to change where it was placed.
  - Event: `'qr'`, "N labels delivered", with detail being the address(es).
- `GET /api/qr` rows add `printed_at, delivered_at, placed_on, district, waste_type, size`.
- The `GET /api/qr/:id` label adds `printed_at, delivered_at, placed_on, delivered_by_name`.
- The household detail's `bins[]` add `printed_count, delivered_at, placed_on` (left join `qr_codes` on `bins.qr_code`).

- [ ] **Step 1: Write failing tests**
  - `test('the queue lists households waiting to print, then to deliver')`:
    1. add a household with two `'new'` bins: it's in the queue with `stage 'print'` and two labels;
    2. print one label: still `'print'`;
    3. print both: `'deliver'`;
    4. mark both delivered: no longer in the queue.
  - `test('delivering refuses unprinted, retired and unknown labels and saves nothing')`. Send a batch of one good label and one unprinted one. Expect 400, and the good label still has `delivered_at` null.
  - `test('placement can be changed after delivery')`. Send `placedOn: 'property'` and then `'bin'`. Assert the final value and `delivered_by_name === 'Test Admin'` on `GET /qr/:id`.
  - `test('a replacement label brings the household back to the queue with only the new label')`.
  - `test('delivering is in the audit log')`. Assert there's an entry with action `qr.delivered` whose summary contains the address and no resident name.
- [ ] **Step 2:** `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the endpoints and fields as specified.
- [ ] **Step 4:** `pnpm test`. Expected: all pass.
- [ ] **Step 5:** Commit: "API: labels queue and marking labels delivered"

### Task 3: API — what the collector app needs

**Files:**
- Modify: `apps/api/src/controllers/app.controller.ts` (bootstrap bins), `apps/api/src/sync.ts` (`noLabel` on scans; `'Wrong label'` in the reports enum)
- Test: `api.test.ts`, same describe block.

**Interfaces:**
- Each bootstrap `bins[]` row adds:
  - `label_delivered: boolean`, i.e. `q.delivered_at is not null`. Bins with no label give `false`.
  - `placed_on: 'bin' | 'property' | null`
  - `first_scan_done: boolean`, true when there's a scan of the bin with `result <> 'not_collected'` and `scanned_at >= coalesce(q.linked_at, b.created_at)`.
- Sync `scans[]` items add `noLabel?: boolean`. With `noLabel`:
  - `binId` is required, otherwise reject `'no_label_needs_bin'`;
  - the GPS lock is skipped;
  - `result = 'unverified'`, `reason = 'Label not up yet'`;
  - the distance is still worked out against the bin.
- The `reports[].kind` enum adds `'Wrong label'`.

- [ ] **Step 1: Write failing tests**
  - `test('bootstrap tells the phone whether each label is delivered, where it is, and if it has had its first scan')`
  - `test('a pickup logged without a label is saved as unverified with the reason "Label not up yet"')`. Also assert the bin's `gps_locked_at` stays null.
  - `test('a no-label pickup synced after the label was delivered is still accepted')` (Review Focus 5)
  - `test('a collector can report a wrong label')`. Sync a report with kind `'Wrong label'`, then check it appears in `/api/reports` as open.
- [ ] **Step 2:** `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test`. Expected: all pass.
- [ ] **Step 5:** Commit: "API: label delivery details and no-label pickups for the collector app"

### Task 4: Web — "Make a new label" in Add household and Replace label

**Files:**
- Modify: `apps/web/src/pilot/pages/BinTools.tsx` (`LabelSelect`, `AddHouseholdDrawer`, `LabelDialog`), `apps/web/src/pilot/api.ts` (types from Tasks 1–3)

**Interfaces:**
- Consumes: Task 1's `'new'`, `accuracy`, `labelsMade`.
- Produces:
  - `LabelSelect` gains prop `allowNew?: boolean`. When it's set, the first option is `value 'new'`, text "Make a new label for this bin".
  - The `taken` list ignores `'new'`.
  - In `api.ts`: `QueueHousehold`, `QueueLabel`, the `QrRow` additions, and `Bin` gains `printed_count`, `delivered_at`, `placed_on`.

- [ ] **Step 1:** In `AddHouseholdDrawer`:
  - new bins default to `qrCode: 'new'`, with `allowNew` on;
  - keep the `accuracy` from "Use my location" in state, and clear it when the pin is moved by hand or by a map click;
  - send `accuracy` only while it's set.
- [ ] **Step 2:** In `onDone`:
  - when `labelsMade.length > 0`, the toast reads "`N` label(s) made. They're in To print and deliver.";
  - when the location was locked, add "Bins are fixed at your location."
- [ ] **Step 3:** `LabelDialog` sets `allowNew` and defaults to `'new'`. Success toast: "`BN-00012` has new label `QR-0150`, waiting to print. `QR-0142` is retired."
- [ ] **Step 4:** `pnpm build` in `apps/web`. Expected: success.
- [ ] **Step 5:** Commit: "Web: make a new label when adding a household or replacing a label"

### Task 5: Web — To print and deliver, personalised print sheet, Mark delivered

**Files:**
- Create: `apps/web/src/pilot/pages/LabelQueue.tsx`
- Modify:
  - `apps/web/src/pilot/pages/QrLabels.tsx`:
    - a view switch "To print and deliver" / "All labels", from URL `?view=queue`; it opens on the queue when the queue isn't empty;
    - `PrintLabels` takes `labels: PrintLabel[]`;
    - `LabelState` shows the stages;
    - the label page shows delivery.
  - `apps/web/src/pilot/pages/BinTools.tsx` (new `DeliverDialog`)
  - `apps/web/src/pilot/pages/Households.tsx`: on the Bins card, a stage chip for each bin, and a "Mark delivered" action shown when any label is printed and not delivered.

**Interfaces:**
- Consumes: `GET /qr/queue`, `POST /qr/printed`, `POST /qr/delivered`.
- Produces:
  - `type PrintLabel = { code: string; address?: string; district?: string | null; wasteType?: string; size?: string }`
  - `PrintLabels({ labels, onDone }: { labels: PrintLabel[] | null; onDone: (codes: string[]) => void })`
  - `DeliverDialog({ household, labels, onClose, onDone }: { household: { id: string; address: string }; labels: { code: string; bin_code: string; waste_type: string; size: string; placed_on: 'bin' | 'property' | null }[]; onClose: () => void; onDone: (msg: string) => void })`
  - `labelStage(l: { state: string; printed_count: number; delivered_at: string | null }, firstScanDone?: boolean): 'print' | 'deliver' | 'waiting_scan' | 'working' | 'retired' | 'unused'`, exported from `QrLabels.tsx`
- Chip wording: "Waiting to print", "Printed, not delivered", "Delivered, waiting for first scan", "Working", plus the existing "Unused" and "Retired".

- [ ] **Step 1:** `LabelQueue`:
  - Filters: Waiting to print / Printed, not delivered / All waiting.
  - Rows: checkbox, address with area, date registered, bin chips (`General 240 L · QR-0142`) and the stage.
  - A selection bar with **Print** and **Mark delivered**. Bulk delivery sends `placedOn: 'bin'` for every printed label of the ticked households. If a ticked household still has unprinted labels, a note says they were left out.
  - Each row also has its own **Mark delivered**, which opens `DeliverDialog`.
  - Header counts: "`N` households waiting to print · `M` printed and waiting to be delivered".
  - Empty state: "Nothing waiting. Labels made when you add a household show up here."
- [ ] **Step 2:** `PrintLabels` personalised layout, keeping 63 × 68 mm, 12 to an A4 sheet:
  - address in 2 lines max, with an ellipsis after that;
  - district;
  - QR;
  - "`General 240 L`";
  - code;
  - "SWAS · AEPB pilot".
  - Labels with no address render exactly as today.
  - Sort by address, then bin code.
  - The existing callers map `codes` to `{ code }`.
- [ ] **Step 3:** `DeliverDialog`:
  - one row per label, with a two-way choice: "On the bin" / "On the gate or wall" (default `'bin'`, or the current `placed_on`);
  - a date field that defaults to today;
  - Save posts to `/qr/delivered`;
  - toast: "`N` label(s) marked delivered at `address`".
- [ ] **Step 4:**
  - The label page's facts add "Delivered" (e.g. "28 Nov · on the gate or wall", or "Not yet").
  - The household Bins card shows the stage chip and "Mark delivered".
  - Viewers (`useRole() === 'viewer'`) see no actions.
- [ ] **Step 5:** `pnpm build` in `apps/web`. Expected: success.
- [ ] **Step 6:** Commit: "Web: To print and deliver list, personalised labels, mark delivered"

### Task 6: Web — Overview, the Wrong label report and Help

**Files:**
- Modify:
  - `apps/web/src/pages/Overview.tsx` (`NeedsAttention` gains two items)
  - `apps/web/src/data/reportStore.ts`: `ReportKind` and `reportKinds` add `'Wrong label'`, with an SLA of 48 h, plus sample text if that list must be complete
  - `apps/web/src/components/ReportBits.tsx`: a `'Wrong label'` icon (`Tag`) with the warn tint
  - `apps/web/src/pages/Help.tsx`

- [ ] **Step 1:** `NeedsAttention` gets two new items:
  - `{ id: 'labels', label: 'Labels not delivered', hint: 'Printed more than 3 days ago and not marked delivered yet', to: '/qr-codes?view=queue' }`. Its count is queue households with `stage 'deliver'` whose earliest `printed_at` is more than 3 days old. Fetch the queue with `useApi('/qr/queue')`.
  - `{ id: 'wrong', label: 'Wrong labels', hint: 'A collector says a label is on the wrong bin. Swap it.', to: '/reports' }`. Its count is open reports with kind `'Wrong label'`.
  - Also exclude `'Wrong label'` from the existing "Open reports" count, so it isn't counted twice.
- [ ] **Step 2:** Help:
  - update "Add a household from the office": it's also used at the house; "Use my location" fixes the bins; labels are made automatically;
  - new guide "Print, laminate and deliver labels";
  - extend "A bin's label is lost, torn or wrong" with the wrong-label report.
- [ ] **Step 3:** `pnpm build` in `apps/web`. Expected: success.
- [ ] **Step 4:** Commit: "Web: overdue and wrong labels in Overview, help guides"

### Task 7: Collector app — first-scan check, log without label, where the label is

**Files:**
- Modify: `apps/collector/src/store.ts`, `apps/collector/src/screens/Scan.tsx` (`ScanResult`, `StopDetails`), `apps/collector/src/screens/Home.tsx` (the "Up next" card)

**Interfaces:**
- Consumes: Task 3's bootstrap fields, `noLabel`, `'Wrong label'`.
- Produces, all in `store.ts`:
  - `Bin` adds `label_delivered?: boolean`, `placed_on?: 'bin' | 'property' | null`, `first_scan_done?: boolean`
  - `PickupRecord` adds `noLabel?: boolean`, mapped into the sync `scans[]`
  - `ReportRecord.kind` adds `'Wrong label'`
  - `firstScanPending(s: State, bin: Bin): boolean`, true when `bin.first_scan_done === false` and there's no local record for `bin.id` without `notCollectedReason`
  - Locally, the result of a `noLabel` record is `'unverified'`.
  - `APP_VERSION = '0.5.0'`

- [ ] **Step 1:** `ScanResult`. When the verdict is `match`, `locate` or `far` and `firstScanPending` is true, show a confirmation before the log button:
  - Title: "Is this the right bin?"
  - Text: "This label is for `address`, `waste type` `size`."
  - **Yes, log it** carries on as today.
  - **No, wrong bin** calls `addReport({ kind: 'Wrong label', binId, propertyId, lat, lng, note: 'Scanned QR-0142: the collector says it is on the wrong bin', reportedAt })`, then `onDone('Office told about the wrong label. Nothing logged.', 'warn')`.
- [ ] **Step 2:** `StopDetails`: if any bin at the stop has `label_delivered === false`, show the button **"Log without label (label not up yet)"**. It adds a pickup for each such bin with `noLabel: true`, the fix and the distance against the bin. Toast: "Pickup saved without label · `address`".
- [ ] **Step 3:** `StopDetails` and the Home "Up next" card: when any bin has `placed_on === 'property'`, show "Label on the gate or wall" next to the access note.
- [ ] **Step 4:** `pnpm build` in `apps/collector`. Expected: success.
- [ ] **Step 5:** Commit: "Collector app 0.5.0: first-scan check, pickups before the label arrives"

### Task 8: Check it all end to end and update the docs

- [ ] **Step 1:** `pnpm build` in `apps/api`. Then start the previews `swas-api-demo` (restart it), `swas-web` and `swas-collector`.
- [ ] **Step 2:** In the web preview:
  0. Migration 10 backfill check: the demo's existing labelled households must **not** appear in the queue, because their labels were already on bins.
  1. Add a household with two bins using "Use my location". Check the toast.
  2. Open QR labels, which should be on the queue: check the household's stage is "Waiting to print".
  3. Print, and check the sheet shows the address and bin.
  4. Mark delivered with one label on the gate.
  5. The household leaves the queue, and the label page says "on the gate or wall".
  6. Replace a label with "new": the household comes back.
  7. Check the audit log.
  8. Check phone width (375 px).
- [ ] **Step 3:** In the collector preview, signed in with the collector test account the demo provides:
  1. A bin waiting for its first scan shows the confirmation. "No, wrong bin" creates a report, which shows in the web Overview under "Wrong labels".
  2. A stop whose label is undelivered shows "Log without label".
- [ ] **Step 4:** `pnpm test` in `apps/api`. Expected: everything passes, i.e. 83 plus the new tests.
- [ ] **Step 5:**
  - Handbook: in item 5a (built, not live yet), add "labels made at registration, print queue, delivery, collector app 0.5.0".
  - `docs/DECISIONS.md`: add "Wrong-label notes are reports of kind 'Wrong label' (migration 10)" and "Labels printed and not delivered for 3 days are flagged".
- [ ] **Step 6:** Commit: "Docs: labels at registration"
