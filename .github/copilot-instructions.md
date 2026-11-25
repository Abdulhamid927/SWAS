# SWAS — instructions for AI coding assistants

Read this first. It carries the project context and the rules agreed with the owner (Innocent, Urbanice Firm Ltd.). Also read `docs/PILOT_PLAN.md` and `docs/DECISIONS.md`.

## What SWAS is
Smart Waste Administration System for **AEPB Abuja**, built by **Urbanice Firm Ltd.**
Pilot: Urbanice Firm Ltd. collectors (the pilot contractor, shown by name only) register **100** real households, stick QR labels on bins, and do collection rounds. The owner's team are the real admins.
Brand colours: green `#063B19`, orange `#D34E15`. Font: Urbanist. Write plain, friendly English for non-technical users.

## Repository layout (pnpm workspace)
- `apps/api` — NestJS 11 + Zod 4. Database: PGlite locally (`data/demo` or `data/pilot`), PostgreSQL in production via `DATABASE_URL`.
  - Migrations: a string array in `src/schema.ts`, statements split on `--;`. Add a new migration, never edit an old one.
  - Admin routes under `/api/*` (cookie session, `AdminGuard`). Collector app routes under `/app/*` (bearer token).
  - Sync: phone sends batches with phone-made UUIDs, idempotent. Server re-checks distance; verified if within `verifyRadiusM` = 50 m.
  - Mail: abstract `Mailer` → `OutboxMailer` (dev, writes `data/<dataset>/OUTBOX.txt`), `MemoryMailer` (tests), `ResendMailer` (production). With `DATABASE_URL` set but no Resend key the server refuses to start.
  - Scripts: `npm run build`, `npm run start:demo` (port 3001), `npm run seed:demo` (stop the API first — PGlite is single-process), `npm test` (31 tests, all must pass).
- `apps/web` — admin dashboard (Vite + React 19 + Tailwind v4), dev port 5173. Pilot pages in `src/pilot/pages`.
- `apps/collector` — collector phone app / PWA (Vite 8, React 19, Tailwind v4 with the dashboard's tokens, lucide-react, jsQR + BarcodeDetector, Leaflet + OpenStreetMap). Dev port 5174, proxies `/app/` to 3001. White mode, dashboard design system (not the dark style of the owner's reference screens; take only flow and content from those).
  - Key files: `src/store.ts` (offline store, sync, today's stops, route order), `src/geo.ts`, `src/RoundMap.tsx`, `src/screens/{Auth,Onboarding,Home,Scan,Tabs}.tsx`, `src/ui.tsx`.
  - Service worker only in production builds (`public/sw.js`, cache `swas-collector-v2`).
  - QR labels encode `SWAS:QR-0001`. Abuja time uses `Africa/Lagos`.

## Sign-in model (decided 25 Nov 2026 — keep it)
- Collectors sign in with **email + 6-digit code**, no passwords, no Google button. They use their own emails.
- **Self sign-up with admin approval:** in the app, "Create an account" (name, phone, email) → code emailed to confirm the email → account `status = 'pending'` → an admin approves or declines on the dashboard Collectors page ("Waiting for approval") → approval email → they log in. Admins can still add someone directly ("Add collector").
- Codes: 10 min validity, 60 s resend wait, 5 tries, 6 per hour.

## Status (25 Nov 2026)
Done and tested with demo data:
- Batch 1: sign-in screens, onboarding (stock photos in `public/onboarding`, credits in CREDITS.md).
- Batch 2: Home (sync strip, today's stops, route map online only, Up next, later/done lists), QR scanner with "type the code" fallback, scan result (verified within 50 m), Log pickup, Couldn't collect with reasons, Activity, Profile, bottom tabs.
- Dashboard: "Collector and access" card on each household page (reassign collector via `PUT /api/households/:id/round`, edit access note); collector name shown in the Households list.
- 25 Nov 2026 (boss's changes): pilot target 100; self sign-up + approval (migration 4, `POST /app/auth/sign-up`, `POST /api/collectors/:id/approve|decline`); live positions (`POST /app/position` every ~30 s while the app is open, `GET /api/collectors/live`, shown on the overview "Live map"); dashboard map uses Google Maps when `VITE_GOOGLE_MAPS_KEY` is set at build time, otherwise OpenStreetMap; pilot pages responsive (grid cells `min-width: 0` in index.css); overview collector tiles match the other tiles. 37 API tests.
- **Nothing is committed yet** (git repo exists, no commits, no remote).

Next (owner decides the order):
1. Batch 3 — household registration screens in the collector app (owner will share reference screens; confirm the plan with the owner before building).
2. Public SWAS website at `swaswaste.com` (plan first, confirm with owner).
3. GitHub: owner creates a **private** repo; then first commit + push. Before the first push, list the files going up and confirm no secrets/data are included.
4. Hosting: Hostinger **VPS (KVM 1 or 2)** recommended (API needs Node + PostgreSQL). Not bought yet. Data location decided by the owner's boss (24 Nov 2026): no need to ask AEPB; pick the closest available location (Europe — UK/France/Netherlands).
5. Domain `swaswaste.com`: registered 14 Nov 2026 at NameSilo via NairaHost (DNS on NairaHost). Can't transfer to Hostinger before ~13 Jan 2027; pointing DNS works anytime. Planned: `swaswaste.com` (website), `admin.` (dashboard), `collect.` (collector app).
6. Real phones need HTTPS for camera and GPS.
7. Postponed: "Connect to beever" (owner will discuss later).

## How the owner likes to work
- Innocent is not a developer. Explain in plain English, short, with tables or checklists when useful; no jargon without a one-line explanation.
- Before any big build, show a short plan and wait for "yes". Small fixes can go ahead.
- Test changes yourself in the browser at phone size (collector app) and share a screenshot rather than asking him to check.
- Give options with a clear recommendation; he decides. He handles purchases, logins and payments himself, with step-by-step guidance.
- Design: dashboard design system, white mode, appealing but clean; stock photos are welcome when he asks for more visual appeal.

## Rules — always follow
- **This PC holds fictional sample data only.** Never put real resident or collector data here; real pilot data lives only on the hosted system.
- **Never** paste, print, commit or display keys or secrets (`.env`, `.env.local`, `RESEND_API_KEY`, `DATABASE_URL`, Google Maps keys). Don't open `SAMPLE-LOGIN.txt` or `FIRST-ADMIN.txt`; don't repeat credential values in chat. Keys go into the server's settings, not into chat or code.
- The owner enters billing, card details and passwords themselves. Never email passwords.
- Don't commit or push unless the owner asks. Deploy is on hold.
- Confirm the plan with the owner before any big build.
- Ask before downloading files.
- Testing: use the demo database. Demo emails look like `demo1@swas-demo.example`; their sign-in codes appear in `apps/api/data/demo/OUTBOX.txt` (gitignored).
- `npm run seed:demo` **resets** the demo database (adds sample live positions and one sample sign-up); the admin is recreated on next start, so the owner must sign in again.
- Keep tests passing (`apps/api: npm test`) and builds green (`npm run build` in `apps/collector` and `apps/web`).
