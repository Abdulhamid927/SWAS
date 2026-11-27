# SWAS Decisions Log

Local copy, saved 22 Nov 2026. The live, editable version is the shared doc:
https://claude.ai/artifact/5BCzeocpGZ3K6AmgBzctgN. If the two differ, the live doc wins.

## Overview

SWAS is one multi-tenant web platform for the Garki, Abuja pilot: one backend that holds all data and rules, and three role-scoped dashboards (Admin, Collector, User). AEPB is the anchor tenant; contractors are sub-organisations under it.

This log records every decision made while reviewing the SWAS Development Specification v3. Where a decision here differs from the spec, this log wins. The main changes so far: bins are their own entity under each property, collectors are assigned a drawn route area, and the collector app is online-first rather than fully offline.

Build partners: Innocent (product owner, decisions, review and testing) and Claude (code). The admin Overview page prototype is built with sample data.

## Spec gaps resolved

| # | Topic | Decision | Adds to the build |
| --- | --- | --- | --- |
| 1 | Contractor access | No contractor login. Admins manage all contractors and collectors; contractors receive scorecards as exports. | Scorecard export |
| 2 | Collector QR rights | Collectors can only activate a code (bind it on site and lock its GPS). Generating batches, unlinking and reassigning stay admin-only. | Collector access to the QR activate endpoint |
| 3 | Schedules | Admins set schedules. Users read their own property's schedule; collectors read schedules for their assigned bins. Residents can request a change, which an admin approves or rejects. | Schedule change request entity and queue |
| 4 | Photos | Required for collector incidents and for overflow and dumping reports; optional for full-bin and missed-pickup reports. Compressed on the phone to about 200 KB before upload. | Media storage service |
| 5 | Corrections | Synced collection records are never edited. A collector flags their own record and proposes a fix; an admin approves or rejects it; the audit keeps both versions. | Correction request entity and queue |
| 6 | Offline registration | Saved as pending with a temporary ID. On sync the server checks for existing properties within about 20 m or at the same address. Likely duplicates go to an admin merge queue; clean ones go live, and collections logged against them carry over. | Merge queue |
| 7 | GPS trust | A fourth status, Unconfirmed location, for scans at bins whose QR is not yet activated. Excluded from verified-rate metrics; the collector is prompted to activate the QR. | Fourth GPS status |
| 8 | Audit trail | Append-only, hash-chained log: each entry includes a hash of the previous one, so any edit or deletion is detectable. | Hash chain in the audit service |

## Collector connectivity

The collector app is online-first and switches to offline mode automatically when the network drops or is too weak. This replaces the spec's "fully offline" requirement.

- **Switching:** automatic, with a banner such as "Offline – 12 records waiting to sync". Switches back and syncs on its own when signal returns.
- **Weak signal:** a save that does not reach the server within a few seconds is stored on the phone instead.
- **App still opens offline:** the app shell is cached on the phone (service worker).
- **Pre-downloaded while online:** today's route, assigned bins and their properties.
- **Works offline:** scan and log collections, incidents with photos, pending registrations.
- **Needs signal:** live alerts, the live map, route optimisation, other collectors' reports.
- **Safe sync:** every record carries a unique ID, so a retried upload is never counted twice.
- **Maps offline:** Google Maps terms do not allow offline tiles, so offline routes show as an ordered list with distances plus the collector's GPS position.
- **Devices:** not chosen yet. Design for low-end Android (Tecno, Infinix, itel); pick a reference test phone before Phase 3.

## Data model changes

A property has one or more bins, each with its own QR code; each bin is assigned to one collector who works inside a drawn route area.

```
Property (address, owner, type)
  └── Bin ── own QR code, waste type, size, GPS locked at QR activation
        └── assigned to → Collector (works only inside their route area)
                              └── scans, logs → Collection record (one per bin scan, locked after sync)
```

- **QR codes** move from properties to bins (one-to-one with the bin).
- **Collection records, GPS checks and QR activation** are per bin.
- **Reports** name a specific bin; full-bin alerts go to that bin's collector.
- **Collectors** get a route area (polygon drawn by the admin) plus a daily ordered walking path generated from the bins inside it.
- **New entities:** Bin, Route area, Schedule change request, Correction request, Registration merge candidate.
- Two bins at one property may go to different collectors (e.g. general waste and recyclables).

## Admin dashboard

Built first, in Reference 1's (Quixotic) design system, starting with three sidebar items: Overview, Bins and Collectors.

### Design direction

| Source | What we take |
| --- | --- |
| Reference 1 (Quixotic) | The design system: light grey page, white cards with ~24 px corners, pill nav and toggles, big numbers with grey decimals, ↗ circle buttons, borderless tables with status dots, avatar stacks |
| Reference 2 (AeuxGlobal) | Map card inside the dashboard, zone table with sparklines, labelled sidebar with badge counts |
| Reference 3 (Finora) | Strip of big KPI numbers, time period selector, live feed card |

Status colours (amber, red, blue, grey) sit alongside the brand colours, always with a text label; grey decimals darkened for contrast.

### Brand colours

| Colour | Hex | Contrast with white | Safe for |
| --- | --- | --- | --- |
| Forest green | #063B19 | 12.75 : 1 | Any text size, white text on green, icons, active nav |
| Burnt orange | #D34E15 | 4.31 : 1 | Large or bold text (18 px+, or 14 px+ bold), icons, fills |
| Burnt orange, darker | #B8410F | 5.52 : 1 | Small orange text and links |

Orange on green is only 2.96 : 1, so orange text never sits on green. **Colour roles (green-led):** green for active nav, primary buttons, chart bars and selected items; orange sparingly for the highlighted chart bar, badge counts and one key action per page (e.g. + Create bin). Sidebar stays white.

### Navigation

Labelled left sidebar with badge counts; expands or collapses to an icon rail (always a rail on narrow screens). Top bar: search, notifications, profile.

- **Overview:** KPIs, live map, live activity feed, "needs your attention" strip.
- **Bins:** create, list and filter, assign to collectors (one or in bulk).
- **Collectors:** create collectors and profiles, assign a route area, see their bins.

### Bins page

List columns: Bin ID, property, zone, waste type, QR status, assigned collector, last collected, status. Filters for zone, collector, unassigned and QR status, plus search and bulk "Assign to collector".

Create-bin fields (confirmed): property (search or create inline), waste type, bin size, assigned collector (optional), QR code (link now or activate on site), location (from the property until the QR is activated). No colour or photo field. Schedules stay per property or zone. Bins outside every route area show as "Outside any route".

Assigning suggests the collector whose route area covers the bin, and warns (without blocking) if another is chosen.

### New collector form

1. **Profile:** name, phone, photo, contractor, staff ID, login details.
2. **Route:** full-screen map of Garki; the admin draws the collector's area; bins inside highlight.
3. **Review bins:** count inside the area, which are already assigned elsewhere, assign in one click.

Each morning the system orders a collector's bins into a walking path; the admin can drag to reorder. Redrawing shows bins gained and lost before saving.

**Route areas cannot overlap.** A crossing area is highlighted in red with the other collector named, and saving is blocked until fixed.

## Tech stack

TypeScript end to end, with a custom NestJS backend on PostgreSQL + PostGIS (chosen over Supabase for control and portable hosting).

| Layer | Choice |
| --- | --- |
| Frontend | React + Vite, one web app with role-based sections |
| Styling | Tailwind CSS (+ shadcn/ui where useful) |
| Collector offline | vite-plugin-pwa (service worker) + Dexie (IndexedDB) |
| Maps | Google Maps JS API + Terra Draw (OpenStreetMap in the prototype) |
| QR | zxing-wasm (scan), qrcode + pdf-lib (print batches) |
| Backend | Node.js + NestJS |
| Database | PostgreSQL + PostGIS |
| Background jobs | BullMQ + Redis |
| Real-time | Socket.IO + Web Push |
| Photos | S3-compatible object storage |
| Packaging | Docker; pnpm workspace |

Route ordering: Google's Directions service handles ~25 stops; larger routes use Google's Route Optimization API or VROOM.

**Build order changed:** screens before backend, using fictional sample data on a personal PC (no real resident data). Code lives in `C:\Users\DELL\Desktop\swas` (app in `apps/web`).

## Pilot backend (23 Nov 2026)

Built in `apps/api`, following the tech stack above: NestJS on PostgreSQL. On a dev PC it runs on PGlite (Postgres inside Node, no install), so it was built and tested without Docker or accounts. With `DATABASE_URL` set it uses a real PostgreSQL server; no code changes.

- **Two local databases:** `data/pilot` starts empty and only ever holds what the field team collects. `data/demo` holds fictional test data (`pnpm seed:demo`). The demo seed refuses to run against a real server.
- **Sign-in:** admins (dashboard, httpOnly cookie) and collectors (app, bearer token). Passwords stored as salted scrypt hashes; sessions as SHA-256 of a random token; 5 wrong tries lock for 30 s. Admins create collector logins and get a one-time password; collectors change it on first sign-in.
- **Sync:** one batch endpoint for households, residents, bins, scans, reports and resolutions. Phone-made IDs make retries safe. The server re-checks consent (required), QR labels (must be ours and unused) and scan distance (50 m = verified).
- **Missed pickups:** worked out when asked from each household's own collection days; no end-of-day job.
- **Privacy:** the app's download has no resident names or phones. Admins can export a household's data or erase a resident's name and phone on request.
- **Not built yet:** the dashboard still uses sample data (next step), PostGIS (plain lat/lng for the pilot), photo storage on S3 (local folder for now), live push updates (the dashboard will refresh on a timer).

## Pilot collector app (23 Nov 2026)

A web app added to the home screen, as the stack above already chose (service worker + IndexedDB), not a store app. It's free on Android and iPhone with no Apple Developer account, one version for both, and it updates itself. Trade-off accepted: iPhones only send while the app is open, so collectors send the same day. Store apps can come with the full build after funding. Screens are in PILOT_PLAN.md section 3.

## Open and deferred questions

- [ ] **Resident sign-in and notifications:** SMS, WhatsApp or email. Deferred; needed by Phase 5.
- [ ] **Hosting and data residency:** global cloud or Nigerian data centre. Ask AEPB before the pilot.
- [ ] **Pilot scale and date:** unknown; design for growth.
- [ ] **Collector phones:** choose a reference test device before Phase 3.
- [ ] **Collector app designs:** export the Figma collector screens as PNGs for review.
- [ ] **Docker Desktop and Google Maps key:** set up later, ideally on company accounts.
- [ ] **QR scan rules (placeholders in the prototype):** a later scan counts as verified within **50 m** of the bin's locked GPS; the first scan only locks if it is within **2 km** of the registered property and GPS accuracy is **±30 m** or better. Confirm with AEPB and field-test on the reference phone.
- [ ] **QR label content:** labels encode `SWAS:QR-xxxx` (code only, no web address), so printed labels stay valid whatever domain the app uses. Confirm before the first real print run. Label size 63 × 68 mm, 12 per A4 sheet; check against the label stock AEPB buys (outdoor vinyl recommended).
- [ ] **Map boundaries (placeholders):** the six LGA (Area Council) shapes and zone centres on the live map are rough hand-drawn approximations, labelled "Boundaries approximate · prototype". Replace with official AEPB / FCDA GIS boundaries, and confirm the zone list per LGA, before the map is used for planning.
- [ ] **Review queue (prototype rules):** collectors send correction requests (bin size, waste type, a collection logged as missed, resident phone) and possible duplicate registrations from the field. The admin approves or declines on the Review page; records only change on approval. Duplicates are flagged on same name, same phone, similar address or within ~50 m. "Merge" keeps the existing property; "Keep both" adds the new one. Confirm which fields collectors may request changes to, whether a photo is required for a missed→collected fix, and the duplicate-matching rules.
- [ ] **Home zones (prototype rule):** every collector has a home zone (the zone they live in, chosen when they're added). Their route area must stay inside that zone, and bins are only offered to collectors from the bin's own zone. Zone outlines are placeholders: Garki's is a box around today's routes, other zones are circles. Confirm with AEPB whether a collector may ever cover a neighbouring zone, and get official zone/area boundaries.
- [ ] **Taking things out of service (prototype rules):** nothing is ever deleted. A collector is *deactivated* (their bins move to another collector in the same home zone, or go unassigned), a bin is *retired* (its QR label is retired too), a resident is *removed* (their pending schedule request is declined), a contractor is *suspended* (collectors keep working; no new collectors). Each asks for a reason and can be undone. Confirm the reason lists, and how long a removed resident's personal data is kept under the NDPA before it is erased.
- [ ] **Zone schedules (prototype rule):** each area has a default schedule (one of four day patterns) and a start time. Properties follow it unless they have their own (approved request or set by an admin); changing the zone doesn't touch those. Confirm the day patterns AEPB uses and how public holidays are handled.
- [ ] **Walking path:** the suggested order is nearest-next-stop from the route area's first corner; distance is straight-line × 1.3 and time adds 2 min per bin. An admin's custom order sticks until reset. Replace with Google Directions / Route Optimization once the key is set up, and confirm each collector's real starting point (depot or home).
- [ ] **Admin roles (prototype):** Super admin, Operations manager, Zone supervisor (one LGA or zone), Viewer; permission table on Settings › Admin team. At least one active super admin at all times; nobody can change their own role. Not enforced until staff sign-in exists. Confirm roles with AEPB.
- [ ] **Audit log:** every change writes an entry sealed to the one before it (prototype uses a fast 64-bit hash in the browser; production uses SHA-256 on the server). Confirm who may read and export it, and how long entries are kept.
- [ ] **Report response targets (placeholders):** Overflow 12 h, Full bin 24 h, Missed pickup 24 h, Illegal dumping 48 h, Damaged bin 72 h. Past the target a report shows as overdue. Confirm with AEPB, including who clears illegal dumping (AEPB team or contractor).

## Labels made at registration (27 Nov 2026)

1. **On-site registration:** the team registers households in person. Labels are made at registration, printed in the office (usually the next day), laminated and delivered free. No printing on site.
2. **One label per bin**, even when the label goes on the gate or wall because the bin isn't suitable. Where it went is recorded ("on the bin" / "on the gate or wall") and shown to the collector.
3. **The QR holds only the code** (QR-0142). The address and bin type are printed as text on the label, never inside the QR.
4. **Wrong-label notes** from collectors are reports of kind "Wrong label" (migration 10). They show on the Overview as "Wrong labels", not in the open reports count.
5. **Labels printed and not delivered for 3 days** are flagged on the Overview.
6. **Pickups before the label arrives** are logged as unverified, with the reason "Label not up yet", and never fix the bin's location.
7. **Registration fees** are a future way to raise funds, not part of the pilot.

## Corrections (22 Nov 2026)

1. **Reports:** the admin only sees reports and assigns (or reassigns) a collector. Admins don't log reports and don't resolve or close them. The collector sorts it out in the field and resolves it from the collector app (with an after photo); the result uploads to the dashboard.
2. **QR codes:** the admin creates codes and assigns them to properties. Only collectors scan codes in the field; scan results (GPS lock, collections) upload to the dashboard.
3. **Live map:** covers all of Abuja (FCT), not only Garki. The admin picks an LGA, then a zone, then areas within it, to see bin status and collectors' routes there.
