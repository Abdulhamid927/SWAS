# Public Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** swaswaste.com becomes the public SWAS website (Home, About, How it works, Contact) with residents' register, log in and dashboard on the same address.

**Architecture:** A new static multi-page Vite app `apps/site` (plain HTML + CSS + small TypeScript) for the public pages. The existing React app `apps/resident` is rebuilt with `base: '/app/'` and short screen addresses (/login, /register, /home, /pickups, /reports). Caddy serves both from one domain and sends `/res/*` to the API. The API gains two public routes: live counters (`GET /res/stats`) and the contact form (`POST /res/contact`).

**Tech Stack:** Vite 7 multi-page (site), React 19 + Vite + Tailwind (resident), NestJS + Postgres/PGlite (api), node:test, Caddy.

**Spec:** `docs/superpowers/specs/2026-11-29-public-website-design.md`
**Approved look:** `docs/mockups/home-v2/index.html` (+ `hero.jpg`, `CREDITS.md`)

## Global Constraints

- Branch `public-site` (from `main`). Never push, merge, publish, change DNS, or run the demo seed (`seed-demo`, `--reset`).
- Fictional sample data only. Never read SAMPLE-LOGIN.txt, FIRST-ADMIN.txt, DEMO-LOGINS.txt, `.env*`; in OUTBOX.txt only Subject lines.
- Commit messages end with a blank line then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `git add <paths>`, never `git add -A`.
- No word "pilot" anywhere in `apps/site` (checked by a test). No link to collect.swaswaste.com or admin.swaswaste.com in `apps/site`.
- Counter levels (exact): households ≥ 500; pickups ≥ 10,000; answered reports ≥ 200; verified % shown only when pickups ≥ 1,000 and value ≥ 90; reply time shown only when resident reports ≥ 100 and average < 24 h. Below a level the value is `null`.
- Pictures: no recognisable faces, no readable brands/logos. Each picture is a file in `apps/site/public/images/` (two widths: `<name>.jpg` 1600 px, `<name>-800.jpg` 800 px) listed in `apps/site/public/images/CREDITS.md`. Swapping a picture = replacing the file with the same name.
- Brand: Urbanist; brand #063b19, brand-700 #13602f, brand-100 #dde9e0, brand-50 #eef4ef, accent #d34e15, canvas #f1f3ef, ink #121714, ink-2 #545c57, ink-3 #7c847f, good #1d8a4a, bad #b42335.
- Plain-English copy, sentence case. Placeholders for missing office details read exactly `[office phone]`, `[office email]`, `[office address]`, `[office hours]` and are listed in the site README.
- Every page works at 320 px with no sideways scroll; `prefers-reduced-motion` turns off the marquee and count-up (numbers show final values).

## Review Focus

1. A brand-new server (0 households, 0 scans) → `/res/stats` returns all `null` and every counter spot shows its confident line, never "0".
2. `/res/stats` unreachable or slow (API down) → the pages still render fully with the confident lines; no console error that breaks other scripts.
3. A resident with an old bookmark `resident.swaswaste.com/sign-in` or `/reports/abc` → lands on the matching swaswaste.com screen.
4. Contact form sent twice quickly, or with the hidden trap field filled, or 6 times in an hour → only valid ones are saved; the 6th gets 429 with a plain message; trap-filled ones get 200 but are not saved (bots learn nothing).
5. A resident who opens swaswaste.com/home while signed out → goes to /login, and after signing in returns to /home (not to the public home page `/`).

---

### Task 1: API — live counters and contact messages

**Files:**
- Modify: `apps/api/src/schema.ts` (migration 13: `contact_messages`)
- Create: `apps/api/src/site.ts` (pure helpers + queries)
- Create: `apps/api/src/controllers/site.controller.ts`, register it next to `ResidentController`
- Modify: `apps/api/src/events.ts` (`EventKind` gains `'website'`)
- Modify: `apps/api/src/mailer.ts` (resident links → `https://swaswaste.com/login`; new `contactEmail`)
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
- [ ] **Step 2: Failing route tests** in `api.test.ts`: `GET /res/stats` on the empty test database → 200, all five `null`, cache header as above; `POST /res/contact` valid → 200 and one `contact_messages` row and one `events` row of kind `website`; with `website: 'x'` → 200 and no row; message of 5 chars → 400; 6th valid post from the same client → 429 with `code: 'too_many'`; `residentApprovedEmail` text contains `https://swaswaste.com/login` and not `resident.swaswaste.com`.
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

**Interfaces — Produces:** screen addresses `/home`, `/pickups`, `/reports`, `/reports/new`, `/reports/:id`, `/login`, `/register`. `parseRoute` still accepts the old `/sign-in`, `/sign-up` and `/` (→ sign-in or home as today) so in-app history keeps working.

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
- Create: `apps/site/package.json` (`@swas/site`; scripts `dev`, `build`, `test`: `node --test test/*.test.ts`), `vite.config.ts`, `tsconfig.json`, `README.md`
- Create: `apps/site/partials/header.html`, `footer.html`, `register-banner.html`
- Create: `apps/site/src/styles.css` (tokens + shared components from the mockup), `src/main.ts` (menu, reveal on scroll, count-up, counters, signed-in check)
- Create: `apps/site/public/images/*` + `CREDITS.md`, `public/favicon.svg` (copy from resident), `robots.txt`
- Create: `apps/site/test/site.test.ts`
- Modify: `C:\Users\DELL\Desktop\urbanice-landing\.claude\launch.json` (add `swas-site` on port 5176, proxy `/res/` to 3001 like the resident config)

**Interfaces — Produces:**
- Partials: `<!-- include:header -->`, `<!-- include:footer -->`, `<!-- include:register-banner -->` replaced at build/dev time by a small Vite plugin in `vite.config.ts` (`transformIndexHtml`). Header marks the current page link (`aria-current="page"`) from a `data-page` attribute on `<body>`.
- Multi-page inputs: `index.html`, `about/index.html`, `how-it-works/index.html`, `contact/index.html`, `privacy/index.html`, `404.html`.
- Counters: any element `<b data-stat="households|pickups|answered|verifiedPct|replyHours">` inside a `[data-stat-card]`; `main.ts` fetches `/res/stats` once (3 s timeout); a non-null value fills the number and counts up on view; null or a failed fetch keeps the card's `[data-fallback]` line visible and hides the number. Static facts use `data-count`/`data-dec`/`data-suf` as in the mockup.
- Signed-in check: if `localStorage` has the resident sign-in key used by `apps/resident/src/api.ts`, header "Log in" reads "My dashboard" and links to `/home` (wrapped in try/catch).
- Pictures: download each Pexels photo used in the mockup at w=1600 and w=800 into `public/images/` with readable names (e.g. `bins-plain-wall.jpg`), copy `docs/mockups/home-v2/hero.jpg` (make an 800 px copy). Use `<img srcset="… 800w, … 1600w" sizes="…" loading="lazy">` (hero: no lazy, `fetchpriority="high"`).

- [ ] **Step 1: Failing test** `site.test.ts` builds a list of every `.html` file in `apps/site` (excluding `node_modules`, `dist`) and asserts: no `/pilot/i`; no `collect.swaswaste.com` or `admin.swaswaste.com`; every `<img>` has `alt`; every `src="/images/…"` exists in `public/images`; every image file is listed in `CREDITS.md`.
- [ ] **Step 2: Run** `pnpm --filter @swas/site test` — Expected: FAIL (no pages yet → assert at least one page exists).
- [ ] **Step 3: Implement** the scaffold, partials, styles, `main.ts`, pictures, and a placeholder `index.html` using the partials.
- [ ] **Step 4: Run** test and `pnpm --filter @swas/site build` — Expected: pass, exit 0.
- [ ] **Step 5: Commit** `Website: scaffold, shared header and footer, pictures`.

### Task 4: Home page

**Files:** Modify `apps/site/index.html` (+ page-only CSS in `src/home.css` if needed).

- [ ] **Step 1:** Port `docs/mockups/home-v2/index.html` section by section using the shared header, footer, register banner and `public/images` pictures. Impact section uses `data-stat` cards with these fallback lines: households "Every registered home is on the map."; pickups "Every pickup is scanned at the gate."; answered "Every report gets a reply from the office."; verifiedPct "Checked by scan and location, not by word."; replyHours "Replies come from real people at the office." Remove the mockup's yellow "Mockup only" note. Report-carousel arrows scroll the row (buttons, keyboard-usable).
- [ ] **Step 2: Verify** `pnpm --filter @swas/site test` and build pass; in the browser pane at 1440 px and 375 px: no sideways scroll (`document.documentElement.scrollWidth === innerWidth`), all images load, with the API stopped the impact section shows the five fallback lines (Review Focus 1–2).
- [ ] **Step 3: Commit** `Website: home page`.

### Task 5: About page

**Files:** Create/modify `apps/site/about/index.html`.

- [ ] **Step 1:** Build the 7 sections from the spec (hero "Why SWAS exists"; the story; what we believe — three photo cards: "Every home counts", "Proof, not promises", "Every problem answered"; who is behind SWAS — Urbanice Firm Ltd., with the AEPB sentence wrapped in `<!-- needs AEPB permission -->` comments and hidden by default; how we protect your details — four cards: collectors see only your bin and address, never your name or phone / you can ask for your details to be removed / pictures only you and the office see / we never sell or share your details; impact counters (same cards as Home); register banner). Same card style as Home: picture with a short caption underneath.
- [ ] **Step 2: Verify** test + build; 1440 px and 375 px check as Task 4.
- [ ] **Step 3: Commit** `Website: about page`.

### Task 6: How it works page

**Files:** Create/modify `apps/site/how-it-works/index.html`.

- [ ] **Step 1:** 7 sections from the spec: hero; four steps in depth (each: large picture, "What you do", "What we do"); the bin label (code / place / time, reuse the label card); when something goes wrong (timeline: you report → the office replies → it's fixed, with a picture per stage); disagreeing with a pickup within 7 days; questions and answers as `<details>` (at least: Is registering free? `[is registering free]`; Which areas? `[areas that can register]`; I have no smartphone; What if my label is torn?; Can I change my pickup days?; Who sees my details?); register banner.
- [ ] **Step 2: Verify** test + build; layouts as Task 4.
- [ ] **Step 3: Commit** `Website: how it works page`.

### Task 7: Contact page, privacy page, 404

**Files:** Create/modify `apps/site/contact/index.html`, `src/contact.ts`, `privacy/index.html`, `404.html`, `public/sitemap.xml`.

**Interfaces — Consumes:** `POST /res/contact` from Task 1.

- [ ] **Step 1:** Contact: hero with four contact cards (placeholders); the form (labels above fields, topic as a select with: "Help with registering" → `register`, "A missed pickup" → `missed`, "My bin or label" → `bin`, "Something else" → `other`; hidden trap field `website` positioned off-screen, `tabindex="-1"`, `autocomplete="off"`); map of the office as an OpenStreetMap embed with `[office address]` pin placeholder; short Q&A; register banner. `contact.ts`: disables the button while sending; on 200 replaces the form with "Thanks — your message is with the office. We'll reply by email."; on 400 shows the field message under the field; on 429 shows the server message; on network failure "We couldn't send your message. Check your connection and try again." Message text is kept on error.
- [ ] **Step 2:** Privacy page in plain English (what we collect, why, who sees it, how to ask for removal, contact). 404 page: "We couldn't find that page" + links to Home and Register. `sitemap.xml` lists the five public pages on `https://swaswaste.com/`. Each page has `<title>`, meta description and `og:title`/`og:description`/`og:image` (`/images/hero.jpg`).
- [ ] **Step 3: Verify** test + build; with the demo API running (`swas-api-demo`) and `swas-site` dev server, send one message from the browser pane → success text, and the dashboard notification exists (`GET /api/notifications` in the demo, or the events table); with the API stopped → the network-failure text.
- [ ] **Step 4: Commit** `Website: contact, privacy and not-found pages`.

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
- [ ] **Step 3:** Update the handbook (addresses table: swaswaste.com = public website + residents; resident.swaswaste.com = forwards; DNS rows to change at go-live; where pictures live and how to swap one; the still-needed list).
- [ ] **Step 4: Commit** `Website: server set-up files and handbook`.
