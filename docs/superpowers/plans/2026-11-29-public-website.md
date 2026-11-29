# Public Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** swaswaste.com becomes the public SWAS website (Home, About, How it works, Contact, Privacy, 404) with residents' register, log in and dashboard on the same address.

**Architecture:** A new static multi-page Vite app `apps/site` (plain HTML + CSS + small TypeScript per page) for the public pages, ported from the approved mockups. The existing React app `apps/resident` is rebuilt with `base: '/app/'` and short screen addresses (/login, /register, /home, /pickups, /reports). Caddy serves both from one domain and sends `/res/*` to the API. The API gains two public routes: live counters (`GET /res/stats`) and the contact form (`POST /res/contact`).

**Tech Stack:** Vite 7 multi-page (site), React 19 + Vite + Tailwind (resident), NestJS + Postgres/PGlite (api), node:test, Caddy.

**Spec:** `docs/superpowers/specs/2026-11-29-public-website-design.md`

**Approved look (the source of truth for every page; port, don't redesign):**

| Page | Mockup (built output) | Mockup source | Page CSS / JS |
|---|---|---|---|
| Home | `docs/mockups/home-v3/index.html` | `docs/mockups/src/home.html` | `shared/home.css`, `shared/home.js` |
| About | `docs/mockups/about/index.html` | `src/about.html` | `shared/v2.css`, `shared/v2.js` |
| How it works | `docs/mockups/how-it-works/index.html` | `src/how-it-works.html` | `shared/v2.css`, `shared/v2.js` |
| Contact | `docs/mockups/contact/index.html` | `src/contact.html` | `shared/v2.css`, `shared/v2.js` |
| Privacy | `docs/mockups/privacy/index.html` | `src/privacy.html` | `shared/inner.css` |
| 404 | `docs/mockups/not-found/index.html` | `src/not-found.html` | `shared/inner.css` |

Shared by all: `docs/mockups/shared/site.css` (tokens, buttons, footer), `inner.css` (top menu, details/FAQ, form fields, 404), `parts.txt` (SVG icons + footer), `site.js` (reveal, `countUp`). View them with the `swas-mockups` launch config (port 5180). `home-v2` is the superseded home page; don't port it.

## Global Constraints

- Branch `public-site` (from `main`). Never push, merge, publish, change DNS, or run the demo seed (`seed-demo`, `--reset`).
- Fictional sample data only. Never read SAMPLE-LOGIN.txt, FIRST-ADMIN.txt, DEMO-LOGINS.txt, `.env*`; in OUTBOX.txt only Subject lines.
- Commit messages end with a blank line then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `git add <paths>`, never `git add -A`.
- No word "pilot" anywhere in `apps/site` (checked by a test). No link to collect.swaswaste.com in `apps/site`. The only link to `https://admin.swaswaste.com` is the header/menu/footer "Admin login" (from the header and footer partials).
- Counter levels (exact): households ≥ 500; pickups ≥ 10,000; answered reports ≥ 200; verified % shown only when pickups ≥ 1,000 and value ≥ 90; reply time shown only when resident reports ≥ 100 and average < 24 h. Below a level the value is `null`.
- Pictures: no recognisable faces, no readable brands/logos. Each picture is a file in `apps/site/public/images/` (two widths: `<name>.jpg` 1600 px, `<name>-800.jpg` 800 px) listed in `apps/site/public/images/CREDITS.md`. Swapping a picture = replacing the file with the same name.
- Brand: Urbanist; brand #063b19, brand-700 #13602f, brand-100 #dde9e0, brand-50 #eef4ef, accent #d34e15, canvas #f1f3ef, line #e3e6e0, ink #121714, ink-2 #545c57, ink-3 #8a918c, good #1d8a4a, bad #b42335.
- Plain-English copy, sentence case, copy exactly as in the mockups, except that every placeholder is replaced by the real value below (given by Innocent, 29 Nov 2026). The test in Task 3 fails if any `[`…`]` placeholder text is left in `apps/site`. All of these live once in `apps/site/src/office.ts` (and the partials), so a change is one edit:
  - Phone and WhatsApp (the same number): shown `+234 702 551 5771`; links `tel:+2347025515771` and `https://wa.me/2347025515771`.
  - Email: none shown on the website for now (Innocent, 29 Nov 2026). The contact page has three rows (Call, WhatsApp, Visit); the footer and Privacy point to the contact form instead of an address. Contact messages are still emailed to the `CONTACT_TO` address Innocent sets on the server at go-live (until then they are saved and appear in the dashboard notifications only).
  - Address: `Garima Plaza, Arab Road, Kubwa, Abuja, Nigeria`. Map: OpenStreetMap embed centred on Arab Road, Kubwa (about 9.155, 7.336; check the pin against the real building at go-live), plus a "Get directions" link to `https://www.openstreetmap.org/search?query=Garima%20Plaza%20Arab%20Road%20Kubwa%20Abuja`.
  - Hours: open 24 hours, 7 days a week. Shown as "Open 24 hours, 7 days a week" and "We reply any time, day or night."
  - Registering is free for now: "Yes. Registering is free for now."
  - Which areas can register: "Anyone living anywhere in Abuja can register."
  - How long details are kept: "For as long as you're registered on SWAS. If you leave, or ask us to remove your details, we delete them."
  - AEPB: not named and no AEPB logo anywhere on the website for now (Innocent, 29 Nov 2026). Remove every AEPB mention from the ported copy (footer "for AEPB, Abuja" becomes "in Abuja"; About "Built in Abuja, for Abuja" names Urbanice Firm Ltd. only and drops the AEPB slot). The Task 3 test fails on `/AEPB|Environmental Protection Board/`.
- Logo: the website uses the same logo as the admin dashboard and collector app (`apps/web/src/layout/Sidebar.tsx` `Logo`): the 32×32 mark (`rect` rx 10 fill #063B19, white leaf path `M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z`, orange dot `circle cx 21.5 cy 21.5 r 3` fill #D34E15) beside "SWAS" with "by Urbanice" under it (the dashboard's "· AEPB" is left off on the website) (white on dark headers). It replaces the mockups' leaf-in-circle mark in the header, phone menu, footer and favicon (`apps/web/public/favicon.svg`).
- Sample content that looks like live data (the phone screens, the live-round map, the report conversation, the "who sees what" household) stays labelled "sample" exactly where the mockups label it. The mockup-only toggles and yellow "Mockup only" notes are removed.
- Every page works at 320 px with no sideways scroll, and has three layouts: phone (under 600 px), tablet (600–960 px: two or three columns where the phone layout would leave one stretched column, as in the `min-width:600px and max-width:960px` blocks of `shared/home.css` and `shared/v2.css`) and desktop (over 960 px). Checked at 390, 600, 820, 1024 and 1440 px: no sideways scroll and no text overlapping other text. `prefers-reduced-motion: reduce` turns off every automatic animation (hero drift, word rise, pulses, truck, odometer roll, count-up, closing-line pan, floating cards, live-round playback auto-start): numbers show final values and pinned scroll sections still work because they follow the visitor's own scrolling.
- Scroll effects use one `requestAnimationFrame`-throttled scroll listener per page, `{ passive: true }`; no scroll library.

## Review Focus

1. A brand-new server (0 households, 0 scans) → `/res/stats` returns all `null` and every counter spot shows its confident line, never "0" and never an empty ring.
2. `/res/stats` unreachable or slow (API down) → the pages still render fully with the confident lines; no console error that breaks other scripts.
3. A resident with an old bookmark `resident.swaswaste.com/sign-in` or `/reports/abc` → lands on the matching swaswaste.com screen.
4. Contact form sent twice quickly, or with the hidden trap field filled, or 6 times in an hour → only valid ones are saved; the 6th gets 429 with a plain message; trap-filled ones get 200 but are not saved (bots learn nothing).
5. A resident who opens swaswaste.com/home while signed out → goes to /login, and after signing in returns to /home (not to the public home page `/`).
6. A short laptop screen (1366×650) or a phone turned sideways → the pinned sections (missed week, one scan, About story) still show their whole content without text cut off; on a phone the About story is a normal vertical list (as in the mockup).

---

### Task 1: API — live counters and contact messages

**Files:**
- Modify: `apps/api/src/schema.ts` (migration 13: `contact_messages`)
- Create: `apps/api/src/site.ts` (pure helpers + queries)
- Create: `apps/api/src/controllers/site.controller.ts`, register it next to `ResidentController`
- Modify: `apps/api/src/events.ts` (`EventKind` gains `'website'`)
- Modify: `apps/api/src/mailer.ts` (resident links → `https://swaswaste.com/login`; drop the word "pilot" from resident emails; new `contactEmail`)
- Modify: `apps/api/src/main.ts` (read `CONTACT_TO`)
- Test: `apps/api/src/test/site.test.ts` (pure), `apps/api/src/test/api.test.ts` (routes)

**Interfaces — Produces:**
- `GET /res/stats` (no sign-in) → `{ households: number|null, pickups: number|null, answered: number|null, verifiedPct: number|null, replyHours: number|null }`, header `Cache-Control: public, max-age=600`. Result cached in memory 10 minutes.
- `POST /res/contact` (no sign-in) body `{ name, email, phone?, topic: 'register'|'missed'|'bin'|'other', message, website? }` → 200 `{ ok: true }`; 400 with the existing `parse` error shape for bad fields (name 2–80 chars, valid email, message 10–2000 chars); 429 `{ code: 'too_many', message: 'Too many messages from this connection. Please try again in an hour or call the office.' }` after 5 saved messages per IP per rolling hour. If `website` is non-empty: 200 `{ ok: true }`, nothing saved.
- `site.ts`: `gateStats(raw: RawStats): Stats` where `RawStats = { households, pickups, verifiedPickups, answered, residentReports, replyHoursAvg: number|null }`; `readStats(db): Promise<RawStats>`.
- Definitions: households = properties with `removed_at is null`; pickups = scans with result in ('collected','unverified'); verifiedPct = round(100 × collected ÷ pickups); answered = reports with `reporter='resident'` having ≥ 1 `report_replies` row; replyHoursAvg = average hours from `reported_at` to the first reply over those answered reports, 1 decimal; residentReports = reports with `reporter='resident'`.
- Each saved message: row in `contact_messages (id uuid, name, email, phone, topic, message, ip text, created_at)`, `addEvent(db, 'website', 'New message from the website', { detail: '<name> (<email>): <first 300 chars>' })`, and if `CONTACT_TO` is set, `contactEmail(to, msg)` sent with reply-to the sender.

- [ ] **Step 1: Failing pure tests** in `site.test.ts`:
```ts
test('below every level, nothing shows', () => {
  assert.deepEqual(gateStats({ households: 499, pickups: 9999, verifiedPickups: 9999, answered: 199, residentReports: 99, replyHoursAvg: 3 }),
    { households: null, pickups: null, answered: null, verifiedPct: null, replyHours: null })
})
test('at the levels, real numbers show', () => {
  assert.deepEqual(gateStats({ households: 500, pickups: 10000, verifiedPickups: 9100, answered: 200, residentReports: 100, replyHoursAvg: 23.94 }),
    { households: 500, pickups: 10000, answered: 200, verifiedPct: 91, replyHours: 23.9 })
})
test('verified share shows from 1,000 pickups, only at 90% or more', () => {
  assert.equal(gateStats({ ...zero, pickups: 1000, verifiedPickups: 900 }).verifiedPct, 90)
  assert.equal(gateStats({ ...zero, pickups: 1000, verifiedPickups: 899 }).verifiedPct, null)
  assert.equal(gateStats({ ...zero, pickups: 999, verifiedPickups: 999 }).verifiedPct, null)
})
test('reply time shows only under 24 hours', () => {
  assert.equal(gateStats({ ...zero, residentReports: 100, replyHoursAvg: 24 }).replyHours, null)
  assert.equal(gateStats({ ...zero, residentReports: 100, replyHoursAvg: null }).replyHours, null)
})
```
(`zero` = all counts 0, `replyHoursAvg: null`.)
- [ ] **Step 2: Failing route tests** in `api.test.ts`: `GET /res/stats` on the empty test database → 200, all five `null`, cache header as above; `POST /res/contact` valid → 200 and one `contact_messages` row and one `events` row of kind `website`; with `website: 'x'` → 200 and no row; message of 5 chars → 400; 6th valid post from the same client → 429 with `code: 'too_many'`; `residentApprovedEmail` text contains `https://swaswaste.com/login`, not `resident.swaswaste.com`, and not `/pilot/i`.
- [ ] **Step 3: Run** `pnpm --filter @swas/api test` — Expected: new tests FAIL, existing pass.
- [ ] **Step 4: Implement** as in Interfaces. Rate limit kept in memory (Map ip → timestamps), IP from `req.ip` (Nest `@Ip()`); the app already runs behind Caddy, so set `trust proxy` only if it is not set already (check `main.ts`/`server.ts`).
- [ ] **Step 5: Run** `pnpm --filter @swas/api test` then `pnpm --filter @swas/api build` — Expected: all pass, exit 0.
- [ ] **Step 6: Commit** `API: public counters and website contact messages`.

### Task 2: Residents' dashboard moves to swaswaste.com addresses

**Files:**
- Modify: `apps/resident/vite.config.ts` (`base: '/app/'`)
- Modify: `apps/resident/src/route.ts` (+ `route.test.ts`)
- Modify: `apps/resident/index.html`, `public/manifest.webmanifest` (`start_url: '/home'`, `scope: '/'`, icon paths under `/app/`)
- Modify: any in-app link or text that names `resident.swaswaste.com` or `/sign-in`/`/sign-up` (search `apps/resident/src`)
- Modify: `apps/resident/src/screens/Shell.tsx` (a "← swaswaste.com" link to `/` in the header/side menu)

**Interfaces — Produces:** screen addresses `/home`, `/pickups`, `/reports`, `/reports/new`, `/reports/:id`, `/login`, `/register`. `parseRoute` still accepts the old `/sign-in`, `/sign-up` and `/` (→ sign-in or home as today) so in-app history keeps working. The sign-in storage key in `apps/resident/src/api.ts` is unchanged (Task 3 reads it).

- [ ] **Step 1: Failing tests** in `route.test.ts`:
```ts
assert.deepEqual(parseRoute('/login', ''), { page: 'sign-in' })
assert.deepEqual(parseRoute('/register', ''), { page: 'sign-up' })
assert.deepEqual(parseRoute('/home', ''), { page: 'home' })
assert.deepEqual(parseRoute('/sign-in', ''), { page: 'sign-in' })   // old bookmark
assert.equal(pathFor({ page: 'home' }), '/home')
assert.equal(pathFor({ page: 'sign-in' }), '/login')
assert.equal(pathFor({ page: 'sign-up' }), '/register')
```
- [ ] **Step 2: Run** `pnpm --filter @swas/resident test` — Expected: FAIL.
- [ ] **Step 3: Implement.** Signed-out visitors to a dashboard screen still go to `/login`, and after sign-in to the screen they asked for (Review Focus 5).
- [ ] **Step 4: Run** tests, then `pnpm --filter @swas/resident build` — Expected: pass, exit 0; `dist/index.html` references `/app/assets/…`.
- [ ] **Step 5: Commit** `Residents' dashboard: swaswaste.com addresses (/login, /register, /home)`.

### Task 3: Website app scaffold, shared parts, pictures

**Files:**
- Create: `apps/site/package.json` (`@swas/site`; scripts `dev`, `build`, `test`: `node --test test/*.test.ts`), `vite.config.ts`, `tsconfig.json`, `README.md` (where the office details live; how to swap a picture)
- Create: `apps/site/partials/header.html` (dark-on-photo and dark-on-white variants), `footer.html` (from `shared/parts.txt`), `icons.html` (the SVG symbols), `register-banner.html` (the `.ctaban` block used on How it works)
- Create: `apps/site/src/styles.css` (port of `shared/site.css` + `shared/inner.css` + `shared/v2.css`, minus home-v2-only rules and minus the mockup toggle), `src/home.css` (port of `shared/home.css`), `src/main.ts` (shared: phone menu, `.rv` reveal, `countUp`, counters, signed-in check)
- Create: `apps/site/public/images/*` + `CREDITS.md`, `public/favicon.svg` (copy from resident), `robots.txt`
- Create: `apps/site/test/site.test.ts`
- Modify: `C:\Users\DELL\Desktop\urbanice-landing\.claude\launch.json` (add `swas-site` on port 5176, proxy `/res/` to 3001 like the resident config)

**Interfaces — Produces:**
- Partials: `<!-- include:header -->` (or `<!-- include:header-light -->` for pages without a photo hero: About, Contact, Privacy), `<!-- include:footer -->`, `<!-- include:icons -->`, `<!-- include:register-banner -->` replaced at build/dev time by a small Vite plugin in `vite.config.ts` (`transformIndexHtml`). Header marks the current page link (`aria-current="page"`) from a `data-page` attribute on `<body>`.
- **Header buttons (Innocent, 29 Nov 2026):** after the page links, "Admin login" (quiet text link → `https://admin.swaswaste.com`, `rel="noopener"`), "Resident login" (→ `/login`) and the "Register" button (→ `/register`). The same three appear in the phone menu and the footer. The mockups' single "Log in" becomes "Resident login".
- `src/office.ts`: exports `OFFICE = { phoneShown, phoneTel, whatsapp, address, mapUrl, directionsUrl }` with the values in Global Constraints; pages and partials use the same values (the Task 3 test checks the footer partial shows them).
- **Phone menu (new; the mockups only hide the links):** under 960 px the header shows a menu button (`aria-expanded`, `aria-controls`) that opens a full-screen green panel with the four page links, "Admin login", "Resident login" and "Register"; Escape and a link click close it; focus returns to the button.
- Multi-page inputs: `index.html`, `about/index.html`, `how-it-works/index.html`, `contact/index.html`, `privacy/index.html`, `404.html`. Page scripts: `src/home.ts`, `src/about.ts`, `src/how.ts`, `src/contact.ts`, each a TypeScript port of the matching part of `shared/home.js` / `shared/v2.js` / `shared/inner.js`.
- Counters: any element `<b data-stat="households|pickups|answered|verifiedPct|replyHours">` inside a `[data-stat-card]`; `main.ts` fetches `/res/stats` once (3 s timeout) and dispatches a `swas:stats` event with the result (or all `null` on failure); a non-null value fills the number and counts up on view; null keeps the card's `[data-fallback]` line visible and hides the number (and its ring on Home). Static facts use `data-count`/`data-dec`/`data-suf`.
- Signed-in check: if `localStorage` has the resident sign-in key used by `apps/resident/src/api.ts`, header "Resident login" reads "My dashboard" and links to `/home` (wrapped in try/catch). "Admin login" never changes.
- Pictures (name → source), each at 1600 and 800 px:
  - AI (copy from `docs/mockups/shared/img/` and `docs/mockups/home-v2/hero.jpg`): `hero`, `estate`, `bin`, `scan`, `gate`, `office`, `truck`, `label`, `porch`.
  - Pexels (download `https://images.pexels.com/photos/<id>/pexels-photo-<id>.jpeg?auto=compress&cs=tinysrgb&w=1600` and `w=800`): `bins-kerb` 36086364, `bags-piling` 4651148, `waste-roadside` 12788174, `second-pile` 30093910, `burning-pile` 33621870, `bin-damaged` 31435398.
  - `CREDITS.md` copies the descriptions from `docs/mockups/shared/img/CREDITS.md` and `docs/mockups/home-v2/CREDITS.md`.
  - `<img srcset="… 800w, … 1600w" sizes="…" loading="lazy">`; the hero gets no `loading="lazy"` and `fetchpriority="high"`. CSS background pictures (Home closing line) use the 1600 file.

- [ ] **Step 1: Failing test** `site.test.ts` builds a list of every `.html` file in `apps/site` (excluding `node_modules`, `dist`) and asserts: at least one page exists; no `/pilot/i`; no `collect.swaswaste.com`; `admin.swaswaste.com` appears only in `partials/header.html` and `partials/footer.html`; no `[office …]`/`[is registering free]`-style placeholder (regex `/\[(office|WhatsApp|is registering|areas that|how long|AEPB)[^\]]*\]/`); no `AEPB` or `Environmental Protection Board`; no `@urbanice.com`; `+234 702 551 5771` and `Garima Plaza` appear in the footer partial; no `pexels.com` URL; every `<img>` has `alt`; every `/images/…` reference exists in `public/images`; every image file is listed in `CREDITS.md`; no `Mockup only` text.
- [ ] **Step 2: Run** `pnpm --filter @swas/site test` — Expected: FAIL.
- [ ] **Step 3: Implement** the scaffold, partials, styles, `main.ts`, phone menu, pictures, and a placeholder `index.html` using the partials.
- [ ] **Step 4: Run** test and `pnpm --filter @swas/site build` — Expected: pass, exit 0.
- [ ] **Step 5: Commit** `Website: scaffold, shared header and footer, pictures`.

### Task 4: Home page

**Files:** Modify `apps/site/index.html`; create `src/home.ts`; `src/home.css` from Task 3.

**Interfaces — Consumes:** `main.ts` counters and `swas:stats` (Task 3).

- [ ] **Step 1:** Port `docs/mockups/src/home.html` section by section, with `/images/…` pictures in place of `{{i:…}}` and Pexels links. Sections: hero (drift, word rise, scan pulse on the phone at 63.3% / 45.8% of the picture, pickup alert); statement that lights up word by word; the missed week (pinned, six states); sourced numbers as odometers; one scan, up close (pinned zoom to the label at 52.7% / 50.9% of `bin.jpg`); four step cards that stack; dashboard phone that tilts with the mouse; report list with no pictures: hovering or focusing a row lights it up (others fade, an orange dot slides in); on touch screens the row in the middle of the screen lights up as you scroll; sample live-round map with Replay; counters; closing line filled with `estate.jpg`.
- [ ] **Step 2:** Counters: replace the four mockup ring cards with five `data-stat-card`s (households, pickups, answered, verifiedPct, replyHours). Each card's ring fills to a fixed decorative share only when its value is non-null. Fallback lines: households "Every registered home is on the map."; pickups "Every pickup is scanned at the gate."; answered "Every report gets a reply from the office."; verifiedPct "Checked by scan and location, not by word."; replyHours "Replies come from real people at the office." Remove the "Mockup only" note.
- [ ] **Step 3:** Keyboard and reduced motion: the report list rows are focusable (`tabindex="0"`) and light up on focus as on hover; Replay is a real `<button>`; under `prefers-reduced-motion` the live round shows its finished state with Replay available and the odometers show final values.
- [ ] **Step 4: Verify** `pnpm --filter @swas/site test` and build pass; in the browser pane at 1440×900, 1366×650 and 375×812: no sideways scroll (`document.documentElement.scrollWidth <= innerWidth`), all images load, each pinned section reaches its last state, and with the API stopped the counters show the five fallback lines (Review Focus 1, 2, 6). Compare side by side with `docs/mockups/home-v3/index.html`.
- [ ] **Step 5: Commit** `Website: home page`.

### Task 5: About page

**Files:** Create `apps/site/about/index.html`, `src/about.ts`.

- [ ] **Step 1:** Port `docs/mockups/src/about.html`: masthead with the picture that opens from a narrow frame as it scrolls in; the one-sentence belief with small pictures inside the words; the sideways four-chapter story (pinned on desktop, a vertical list under 960 px); the four-tile "won't compromise on" grid; "One home, three views" (sample household, collector view with the name/phone/reports blacked out and marked "Hidden"); "Built in Abuja, for Abuja" naming Urbanice Firm Ltd. only (no AEPB name or logo slot); text name only while the file is missing, as in Global Constraints); the register section with the form preview and the line "Live numbers appear here once 500 households have joined."
- [ ] **Step 2: Verify** test + build; the three screen sizes as Task 4; the story's chapter label and bar follow the scroll.
- [ ] **Step 3: Commit** `Website: about page`.

### Task 6: How it works page

**Files:** Create `apps/site/how-it-works/index.html`, `src/how.ts`.

- [ ] **Step 1:** Port `docs/mockups/src/how-it-works.html`: route hero with the moving truck (SVG `animateMotion`; with reduced motion the truck sits at "Recorded" and the route is drawn); the journey with the sticky phone whose screen and background follow the step in view (on phones each step shows its picture instead); the scan picture with the receipt; the sample report conversation and status tracker; the "days since the pickup" checker (0–10, ≤ 7 = can still disagree, exact wording from `shared/v2.js`); questions in two columns (the "Is registering free?" and "Which areas can register?" answers use the real values from Global Constraints); the register banner.
- [ ] **Step 2: Verify** test + build; the three screen sizes; the checker at 3 days shows "Yes, you can still disagree." + "You have 4 days left. …", at 7 days "Today is your last day. …", at 8 days "Too late to disagree." (strings from `shared/v2.js` lines 56–61).
- [ ] **Step 3: Commit** `Website: how it works page`.

### Task 7: Contact page, privacy page, 404

**Files:** Create `apps/site/contact/index.html`, `src/contact.ts`, `privacy/index.html`, `404.html`, `public/sitemap.xml`.

**Interfaces — Consumes:** `POST /res/contact` from Task 1.

- [ ] **Step 1: Contact,** ported from `docs/mockups/src/contact.html`: "Talk to us." hero with the office-open light and the sample reply card; the three big contact rows (Call, WhatsApp, Visit; no Email row) with the real values and links from Global Constraints; the four picture topic cards that set the topic select and the advice text (texts from `shared/v2.js`; topic values `missed`, `bin`, `register`, `other`); the form (name, email, phone optional, topic, message, hidden trap field `website` off-screen with `tabindex="-1"` and `autocomplete="off"`) beside "What happens next"; the map with the hours table.
- [ ] **Step 2: Open 24/7:** the office is always open, so the hero light is always green and reads "We're here 24/7"; the seven-row hours table is replaced by one line "Open 24 hours, 7 days a week" (no "Sample hours" note); "What happens next" step 2 reads "Someone reads it" / "Any time, day or night." The mockup's Africa/Lagos open/closed logic is not ported. The map uses the Kubwa embed and "Get directions" link from Global Constraints.
- [ ] **Step 3: Sending:** `contact.ts` disables the button while sending; on 200 shows "✓ Message sent. We'll reply to your email." in the "What happens next" panel and clears the form; on 400 shows the field message under the field; on 429 shows the server message; on network failure "We couldn't send your message. Check your connection and try again." Message text is kept on any error.
- [ ] **Step 4:** Privacy: port `src/privacy.html` with the real retention line and "use the form on our contact page" in place of an email address (`Last updated` set to the build date's day). 404: port `src/not-found.html` (picture `bin`, links to Home and Register). `sitemap.xml` lists the five public pages on `https://swaswaste.com/`. Every page has `<title>`, meta description and `og:title`/`og:description`/`og:image` (`/images/hero.jpg`).
- [ ] **Step 5: Verify** test + build; with the demo API running (`swas-api-demo`) and the `swas-site` dev server, send one message from the browser pane → success text, and the `website` event exists; with the API stopped → the network-failure text; the three screen sizes for all three pages.
- [ ] **Step 6: Commit** `Website: contact, privacy and not-found pages`.

### Task 8: Server set-up files and handbook

**Files:**
- Create: `deploy/site/Caddyfile.snippet`, `deploy/site/swas-update` (copy of `deploy/resident/swas-update` + builds `@swas/site` into `/srv/swas/site`; resident still to `/srv/swas/resident`)
- Create: `deploy/site/GO-LIVE.md` (the go-live steps from the spec, with exact commands)
- Modify: `docs/PROJECT_HANDBOOK.md` (new section "5h. Public website", marked "built, not published")

**Interfaces — Produces (Caddy):**
```
swaswaste.com {
	import security
	handle /res/* { reverse_proxy 127.0.0.1:3001 }
	handle_path /app/* { root * /srv/swas/resident; file_server }
	@dash path /login /register /home /pickups /reports /reports/*
	handle @dash { root * /srv/swas/resident; header Cache-Control "no-cache"; rewrite * /index.html; file_server }
	handle { root * /srv/swas/site; try_files {path} {path}/index.html; file_server { status 404 } ... }
}
www.swaswaste.com { redir https://swaswaste.com{uri} permanent }
resident.swaswaste.com {
	redir /sign-in https://swaswaste.com/login permanent
	redir /sign-up https://swaswaste.com/register permanent
	redir / https://swaswaste.com/home permanent
	redir https://swaswaste.com{uri} permanent
}
```
(Write the real block with valid Caddy syntax: the site `handle` serves `404.html` with status 404 for unknown paths via `handle_errors`; HTML files get `Cache-Control: no-cache`, `/assets/*` and `/app/assets/*` get `public, max-age=31536000, immutable`; `/images/*` gets `public, max-age=86400`. Order the resident `redir`s so exact paths win — use `@matchers` with `path` and a final catch-all.)

- [ ] **Step 1:** Write the files. In `GO-LIVE.md`: database copy + Hostinger snapshot; `diff` new vs live `swas-update`; copy, run; add `CONTACT_TO` to `/etc/swas/api.env` (Innocent types the address on the server); add the Caddy blocks (replace the old resident block, keep a copy `/root/backups/Caddyfile.before-site`); `caddy validate` + reload; check with `curl --resolve swaswaste.com:443:189.105.32.173 -k https://swaswaste.com/` (certificate not issued yet, so `-k`); Innocent changes NairaHost `@` and `www` A records to 189.105.32.173 and leaves `mail`, MX, SPF/DKIM untouched; after DNS, check pages, register a test household, sign in, send a contact message, send a test email to the company mailbox; webmail is now at mail.swaswaste.com.
- [ ] **Step 2: Verify** locally that `caddy validate` passes if Caddy is available on this PC; if not, note "validated on the server at go-live" in GO-LIVE.md.
- [ ] **Step 3:** Update the handbook (addresses table: swaswaste.com = public website + residents; resident.swaswaste.com = forwards; DNS rows to change at go-live; where pictures live and how to swap one; where to fill in office hours and the other placeholders; the still-needed list).
- [ ] **Step 4: Commit** `Website: server set-up files and handbook`.
