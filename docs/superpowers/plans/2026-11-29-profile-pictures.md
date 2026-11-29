# Profile pictures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Collectors, residents and office staff can upload a profile picture; resident and collector pictures show next to their names across the pilot dashboard.

**Architecture:** Three new `photos.owner_type` kinds (`face_admin`, `face_collector`, `face_resident`). One person has at most one face photo; uploading replaces it. The dashboard loads `GET /api/pictures` once (a map of person → photo id) and shows each picture with the existing `GET /api/photos/:id`. Each app shrinks and square-crops the picture on the device before upload.

**Tech Stack:** NestJS + Postgres/PGlite (apps/api), React + Vite + Tailwind (apps/web, apps/collector, apps/resident), node:test.

**Spec:** `docs/superpowers/specs/2026-11-29-profile-pictures-design.md`

## Global Constraints

- Branch `residents-stage-1`. Never push, merge, publish, or run the demo seed (`seed-demo`, `--reset`).
- Fictional sample data only. Never read SAMPLE-LOGIN.txt, FIRST-ADMIN.txt, DEMO-LOGINS.txt, `.env*`; in OUTBOX.txt only Subject lines.
- Commit only the files of your own task (`git add <paths>`, never `git add -A`); other tasks may be committing in parallel. If `index.lock` exists, wait a few seconds and retry.
- Commit messages end with a blank line then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Plain-English UI copy, sentence case, no jargon. Errors say what happened and what to do.
- Server limit: 1,000,000 bytes per picture; JPEG/PNG/WebP only. Client output: 512 × 512 JPEG, quality 0.85.
- Anyone without a picture keeps the current initials circle.
- Only signed-in people can see any picture.
- Phone layouts must work at 320 px with no sideways scroll.

## Review Focus

1. A Viewer uploading their own picture → allowed (it is not a change to work data); a Viewer removing someone else's → 403.
2. Uploading a second picture → the old file and row are deleted; the map shows the new photo id (so browsers don't show the cached old one).
3. Erasing a resident's account details → their face photo row and file are gone, and the dashboard map no longer lists them.
4. A household whose resident account is closed or rejected → no household picture.
5. A broken or missing picture file → the initials circle shows, not a broken image.

---

### Task 1: API — store, serve, remove pictures

**Files:**
- Modify: `apps/api/src/schema.ts` (new migration, next number after the latest)
- Create: `apps/api/src/faces.ts`
- Modify: `apps/api/src/photos.ts` (widen `ownerType` union)
- Modify: `apps/api/src/auth.ts` (`VIEWER_MAY` gains `/^\/api\/me\/picture$/`)
- Modify: controllers — admin routes (misc or a new `faces.controller.ts` registered where the others are), `app.controller.ts` (collector), `resident.controller.ts`, `households.controller.ts` (erase + export)
- Test: `apps/api/src/test/api.test.ts` and/or `residents.test.ts` (follow existing upload tests)

**Interfaces — Produces (exact routes and shapes later tasks use):**
- `GET /api/pictures` (AdminGuard, all roles) → `{ admin: Record<adminId, photoId>, collector: Record<collectorId, photoId>, resident: Record<residentAccountId, photoId>, household: Record<propertyId, photoId> }`. `household` = the picture of that property's open (`closed_at is null`), non-rejected resident account.
- `POST /api/me/picture` (AdminGuard, multipart field `file`) → `{ ok: true, id: photoId }`; `DELETE /api/me/picture` → `{ ok: true }`.
- `DELETE /api/pictures/:kind/:id` with kind `admin|collector|resident` — super admin only (403 `{ code: 'super_admin_only', message: 'Only a super admin can remove someone else’s picture.' }`), 404 when there is no picture, writes an audit entry.
- Collector (Bearer, CollectorGuard): `GET /app/picture` (streams own picture, 404 if none), `POST /app/picture`, `DELETE /app/picture`.
- Resident (ResidentGuard): `GET /res/me/picture`, `POST /res/me/picture`, `DELETE /res/me/picture`, same behaviour.
- Upload errors: no file → 400 `file: missing`; wrong type → 400 (existing `checkPhoto` message); over 1,000,000 bytes → 400 `file: the picture must be under 1 MB`.
- `faces.ts`: `setFace(cfg, db, kind, ownerId, file) → Promise<string>` (deletes old rows+files, saves new, returns photo id); `removeFace(cfg, db, kind, ownerId) → Promise<boolean>`; `faceMap(db)`.

- [ ] **Step 1: Write failing tests** — upload/replace/remove for each of the three people; `GET /api/pictures` contents incl. `household`; Viewer can upload own (200) but gets 403 on `DELETE /api/pictures/collector/:id`; Operations gets 403 too; super admin removes a collector's picture (200, then map lacks it); over-size → 400; erase of a household's resident account removes its face row; household export lists `profile_picture` (uploaded date or null) per resident account; collector `GET /app/picture` 404 before upload.
- [ ] **Step 2: Run** `pnpm --filter @swas/api test` — Expected: the new tests FAIL, the 167 existing pass.
- [ ] **Step 3: Implement** migration (drop + re-add `photos_owner_type_check` with the three new kinds), `faces.ts`, routes, VIEWER_MAY, erase and export changes. Upload routes use `FileInterceptor('file', { limits: { fileSize: 1_000_000 } })` and turn Multer's size error into the 400 above.
- [ ] **Step 4: Run** `pnpm --filter @swas/api test` — Expected: all pass. Then `pnpm --filter @swas/api build` — Expected: exit 0.
- [ ] **Step 5: Commit** `API: profile pictures for admins, collectors and residents`.

### Task 2: Dashboard — show pictures, upload own, super admin remove

**Files:**
- Modify: `apps/web/src/components/ui.tsx` (`Avatar` gains optional `photo?: string | null`: shows `<img src={apiUrl('/photos/' + photo)}>` cropped round, falls back to initials on load error)
- Create: `apps/web/src/pilot/pictures.tsx` — `usePictures()` (loads `/api/pictures` once, shared module cache, re-renders subscribers), `refreshPictures()`, `<Face kind="collector"|"resident"|"household"|"admin" id name size index? />`
- Create: `apps/web/src/pilot/square.ts` — `squareCrop(w, h) → { sx, sy, size }` (centre square) and `squarePicture(file: File, px = 512) → Promise<Blob>` (canvas, JPEG 0.85)
- Modify pilot pages wherever a collector or resident name appears: Collectors, CollectorProfile, Collections, Households (list + HouseholdPage), Residents (sign-ups), Reports (list + detail), ReviewQueue, PilotOverview, PilotMap, Schedules, Team, AuditLog (when the actor is a collector/admin with an id available — skip where no id is in the data); `layout/TopBar.tsx` (own picture).
- Modify: `pilot/pages/Account.tsx` — "Change picture" / "Remove picture" for yourself (all roles); calls `refreshPictures()` after.
- Super admin only: "Remove picture" on CollectorProfile, HouseholdPage (resident account) and Team (other admins).

**Interfaces — Consumes:** Task 1 routes above, exactly.

- [ ] **Step 1:** If apps/web has a test runner, add tests for `squareCrop` (e.g. `squareCrop(800, 600)` → `{ sx: 100, sy: 0, size: 600 }`; `squareCrop(600, 900)` → `{ sx: 0, sy: 150, size: 600 }`); if not, put `squareCrop` where an existing runner can test it and note the ruling.
- [ ] **Step 2:** Implement; do not change the old demo pages under `apps/web/src/pages/`.
- [ ] **Step 3: Run** `pnpm --filter @swas/web build` — Expected: exit 0.
- [ ] **Step 4: Commit** `Dashboard: profile pictures next to names, upload your own`.

### Task 3: Collector app — upload own picture

**Files:**
- Create: `apps/collector/src/square.ts` + `square.test.ts` (same `squareCrop` / `squarePicture` contract and test values as Task 2)
- Modify: the collector's own profile / account area (find it in `screens/Tabs.tsx` or `Home.tsx`) — show own picture (fetched with the Bearer token as a blob URL), "Change picture", "Remove picture". Offline: button disabled with "You need a network connection to change your picture."
- Modify: `apps/collector/src/api.ts` (calls), version bump to 0.6.2 wherever the version lives.

- [ ] **Step 1:** Write `square.test.ts`; run `pnpm --filter @swas/collector test` — Expected: FAIL (module missing).
- [ ] **Step 2:** Implement; run tests — Expected: all pass; `pnpm --filter @swas/collector build` exit 0.
- [ ] **Step 3: Commit** `Collector app 0.6.2: profile picture`.

### Task 4: Residents' dashboard — upload own picture

**Files:**
- Create: `apps/resident/src/square.ts` + `square.test.ts` (same contract and values)
- Modify: where the resident's name shows (header / Home, and the computer-layout side panel) — own picture via Bearer blob URL (follow `AuthPhoto.tsx`), "Change picture", "Remove picture".
- Modify: `apps/resident/src/api.ts`.

- [ ] **Step 1:** Write `square.test.ts`; run `pnpm --filter @swas/resident test` — Expected: FAIL.
- [ ] **Step 2:** Implement; run tests — Expected: all pass; `pnpm --filter @swas/resident build` exit 0. Check 320 px and ≥1024 px layouts still have no sideways scroll.
- [ ] **Step 3: Commit** `Residents' dashboard: profile picture`.
