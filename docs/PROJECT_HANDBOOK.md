# SWAS project handbook

Everything about the SWAS project in one place: what was built, where it runs, which accounts and services it uses, and how to look after it.

**No secrets are written here.** Passwords, API keys and database passwords live only where noted below and never in this file, in chat or in GitHub.

Last updated: 29 November 2026

---

## 1. The project

| | |
|---|---|
| Name | SWAS (Smart Waste Administration System) |
| Client | AEPB (Abuja Environmental Protection Board), Abuja |
| Built by | Innocent, Urbanice Firm Ltd. |
| Pilot contractor shown in the apps | Urbanice Firm Ltd. (a name only) |
| Pilot target | 100 households (print about 120 QR labels for spares) |
| Map | OpenStreetMap (the boss chose this; Google Maps is on hold) |
| Office (shown on the public website) | Garima Plaza, Arab Road, Kubwa, Abuja, Nigeria |
| Office phone and WhatsApp | +234 702 551 5771 |
| Office email on the public website | none for now (contact form only) |
| Office hours | 24 hours, 7 days a week |

**How it works**
- Collectors use the phone app to register households, scan bin QR codes, and report full or overflowing bins.
- Admins use the dashboard to see progress, a live map of collectors, and reports.
- Collectors create their own account with their own email and confirm it with a 6-digit code. An admin must approve every new sign-up before that collector gets access.
- While the app is open, each collector's phone sends its position about every 30 seconds. The dashboard map shows each collector's position and path for today.

## 2. Live addresses

| What | Address |
|---|---|
| Admin dashboard | https://admin.swaswaste.com |
| Collector app (installable on phones) | https://collect.swaswaste.com |
| Residents' dashboard | https://resident.swaswaste.com (live since 29 Nov 2026) |
| Company email (separate, on NairaHost) | mail.swaswaste.com (webmail and mail apps). The old NairaHost website is no longer shown at swaswaste.com; its files are still on NairaHost |
| SWAS public website + residents' dashboard | https://swaswaste.com (**live since 29 Nov 2026**; see 9 › 5h). www.swaswaste.com forwards here. resident.swaswaste.com still shows the dashboard itself until phase B (GO-LIVE.md step 8) |

HTTPS certificates are issued and renewed automatically by Caddy (Let's Encrypt).

## 3. Code

| | |
|---|---|
| GitHub repository (private) | https://github.com/urbaniceit-dotcom/Smartwaste-SWAS- |
| Branch | `main` |
| Folder on the development PC | `C:\Users\DELL\Desktop\swas` |
| Layout | pnpm workspace: `apps/api` (NestJS API), `apps/web` (admin dashboard), `apps/collector` (phone app, PWA), `apps/resident` (residents' dashboard, live), `apps/site` (public website at swaswaste.com; built, not published yet) |
| Tools | Node 26, pnpm 12.21.0, TypeScript, React + Vite, NestJS, Leaflet |

**Running it on the development PC (fictional demo data only)**
- Dashboard: port 5173. API: port 3001. Collector app: port 5174. Residents' app: port 5175 (the `site` launch entry also uses 5175, so run one at a time).
- Public website: port 5176 (`swas-site`); start `swas-api-demo` too for the counters and the contact form. Resident login / Register on the preview open the residents' dashboard from `apps/resident/dist` (like the live site); after changing the dashboard, rebuild it with `pnpm --filter ./apps/resident build`.
- Sign-in screens (29 Nov 2026, built in the website's style, not published yet): residents' sign in, code, sign up in three steps and waiting share `apps/resident/src/AuthFrame.tsx`; the admin's sign in and set password use the dark `apps/web/src/auth/AuthLayout.tsx`. Their photos are the website's own, copied into each app's `public/auth/` (credits in `CREDITS.md` there). Design: `docs/superpowers/specs/2026-11-29-sign-in-screens-design.md`, mockup `docs/mockups/sign-in/index.html`.
- Launch settings: `C:\Users\DELL\Desktop\urbanice-landing\.claude\launch.json` (`swas-web`, `swas-api-demo`, `swas-collector`, `swas-resident`, `swas-site`).
- Demo sign-in codes are written to `apps/api/data/demo/OUTBOX.txt`. Demo emails look like `demo1@swas-demo.example`.
- `npm run seed:demo` **resets** the demo database.
- Rule: no real resident data on a personal PC. Real pilot data lives only on the server.

## 4. Server (VPS)

| | |
|---|---|
| Provider | Hostinger (hPanel), bought by Innocent |
| Plan | KVM 1 (1 CPU, 4 GB memory, 50 GB disk), **paid monthly** |
| Location | France |
| System | Ubuntu 24.04 LTS |
| IP address | 189.105.32.173 |
| Hostname | srv2198689.hstgr.cloud |

**Getting in**
- From the development PC: `ssh -i ~/.ssh/swas_vps root@189.105.32.173`. Only this key works; password login is switched off.
- Emergency access: Hostinger hPanel → VPS → **Web console**.
- The SSH key is called `swas-setup-dell-pc` in Hostinger. Its private half is only on the Dell PC (`C:\Users\DELL\.ssh\swas_vps`). If that PC is lost, remove the key in Hostinger and add a new one.

**Security set up on 25 Nov 2026**
- Login with key only; root password login is off.
- Firewall (ufw): only ports 22 (login), 80 and 443 (web) are open.
- fail2ban: an address that gets the login wrong 5 times within 10 minutes is blocked for 1 hour.
- Security updates install automatically every day.
- The app runs under its own account, `swas`, not as root.
- PostgreSQL only accepts connections from inside the server.

**What is installed and where**

| What | Where |
|---|---|
| Node 26, pnpm 12 | system |
| PostgreSQL 16, database `swas`, user `swas` | system |
| Caddy (web server and HTTPS) | config in `/etc/caddy/Caddyfile` |
| SWAS code (from GitHub) | `/home/swas/app` |
| Published dashboard and collector files | `/srv/swas/web`, `/srv/swas/collector`, `/srv/swas/resident` (and `/srv/swas/site` once the public website is published) |
| Uploaded files (photos etc.) | `/home/swas/storage` |
| API settings and secrets | `/etc/swas/api.env` (readable only by root and the app) |
| API service | `swas-api` (systemd; restarts by itself) |
| Nightly backups | `/var/backups/swas/daily` (last 14 nights) and `/var/backups/swas/weekly` (last 8 Sundays), root only. Run by `swas-backup.timer` at 01:00 UTC (02:00 Abuja). Script and timer are kept in the code under `deploy/backup/` |
| GitHub read-only deploy key | `/home/swas/.ssh/github_deploy` (called `swas-vps` in GitHub → Settings → Deploy keys) |
| First admin password (until first sign-in) | `/home/swas/app/apps/api/FIRST-ADMIN.txt`. Read it in the Web console, sign in, change the password, then delete the file. |

**Useful commands on the server (run as root)**

| Command | What it does |
|---|---|
| `swas-update` | Gets the latest code from GitHub, builds it, publishes it and restarts the API |
| `swas-backup` | Makes a backup now (database and uploaded files). It also runs by itself every night |
| `swas-backup --status` | Shows whether last night's backup worked, and lists the copies kept |
| `swas-set-mail-key` | Asks for the Resend API key (hidden while typing), saves it and starts the API |
| `systemctl status swas-api` | Shows whether the API is running |
| `journalctl -u swas-api -n 50` | Shows the API's recent log |
| `systemctl reload caddy` | Reloads the web server after changing the Caddyfile |

## 5. Domain and DNS

| | |
|---|---|
| Domain | swaswaste.com |
| Registrar | NameSilo (registered 14 Nov 2026, **expires 14 Nov 2027**). Ask the owner which account it is in. |
| DNS run by | NairaHost (nameservers ds3.nairahost.ng and ds4.nairahost.ng) |
| Where to edit DNS | NairaHost client area → hosting plan → DirectAdmin → DNS Management |

**DNS records added for SWAS**

| Name | Type | Value |
|---|---|---|
| admin | A | 189.105.32.173 |
| collect | A | 189.105.32.173 |
| resident | A | 189.105.32.173 (added 29 Nov 2026) |
| resend._domainkey | TXT | the DKIM key from Resend |
| send | CNAME | send.forge.rmta.net |
| rsend | CNAME | rsend-euw1.forge.rmta.net |
| _dmarc | TXT | v=DMARC1; p=none; |

Leave the other records (`@`, `www`, `mail`, `ftp`, MX, TXT) alone. They run the company website and email.

**At the public website's go-live only:** `@` and `www` change to A `189.105.32.173`. `mail`, MX and the TXT records stay exactly as they are, so company email keeps working (webmail then at mail.swaswaste.com). Steps: `deploy/site/GO-LIVE.md`.

## 6. Hosting for the company website (NairaHost)

| | |
|---|---|
| Plan | Direct Admin Hosting – Starter Plan |
| Price | ₦1,500 per quarter. **Next due 6 Feb 2027.** |
| Server | server3.nairahost.ng, IP 82.38.4.100 |
| Holds | the website and email for swaswaste.com |
| Copy of the old website | Browsable copy of its public pages saved 29 Nov 2026 on the development PC: `C:\Users\DELL\Desktop\swaswaste-old-website-2026-11-29` (open `index.html`). Pages only, not its code or database; a full copy comes from DirectAdmin → Create/Restore Backups. |

## 7. Outside services

| Service | Used for | Status |
|---|---|---|
| Hostinger | VPS that runs SWAS | Active, paid monthly |
| GitHub (`urbaniceit-dotcom`) | Code storage | Active; the deploy key `swas-vps` is read-only |
| NairaHost | DNS, company website and email | Active |
| NameSilo | Domain registration | Active until 14 Nov 2027 |
| Resend | Sends login and approval emails from `codes@swaswaste.com` | Active. Domain verified 25 Nov 2026 (Ireland region). The key `swas-vps` has sending access only and is stored on the server. |
| Google Cloud (project "SWAS", swas-515813) | Google Maps | On hold; OpenStreetMap is used instead. You may want to unlink the card from billing. |
| OpenStreetMap | Maps in the dashboard and the collector app | In use, free |

## 8. Where secrets live (never written down here)

| Secret | Where it lives |
|---|---|
| Database password | Only in `/etc/swas/api.env` on the server (created by the server itself) |
| Resend API key | Only in `/etc/swas/api.env`, typed in with `swas-set-mail-key` |
| Admin dashboard password | Held by the admin; the first one is in `FIRST-ADMIN.txt` until that file is deleted |
| VPS root password | Held by Innocent; never shared |
| Hostinger, GitHub, NairaHost, NameSilo and Resend logins | Held by Innocent / the company |

## 9. Still to do

1. ~~Resend: verify the domain and set the key~~ (done 25 Nov 2026; SWAS is live).
2. ~~First admin sign-in, password change, delete `FIRST-ADMIN.txt`~~ (done).
3. ~~Test sign-up, approval and login on a real phone~~ (done 25 Nov 2026).
4. **Server backups.** ~~Nightly database backup~~: live since 27 Nov 2026. Every night at 02:00 Abuja time the server saves a copy of the database and uploaded files, checks the copy reads back, and keeps 14 nightly and 8 weekly copies. If it fails, "Nightly backup failed" appears in the dashboard's notifications. A full restore into a test database was checked on 27 Nov 2026 and matched the live data. **Hostinger (off the server):** automatic VPS backup schedule is **Weekly** (checked 27 Nov 2026); **the first weekly backup was made on 2 Dec 2026** (confirmed in hPanel by Innocent on 7 Dec 2026). Check on 7 Dec 2026: the server's own nightly backups had run every night from 28 Nov to 7 Dec, with weekly copies on 29 Nov and 6 Dec; disk 5% used. A manual snapshot was taken 27 Nov 2026 12:52 (stored in France); snapshots expire after about a day, so take a new one (hPanel → VPS → Backups → New snapshot) right before any risky server change. Restoring a snapshot takes about 30 minutes and replaces the whole server.
   - **To restore** (only if the live data is lost or damaged; take a fresh `swas-backup` first): `systemctl stop swas-api`, then `sudo -u postgres pg_restore --clean --if-exists -d swas /var/backups/swas/daily/<file>.dump`, then `systemctl start swas-api`.
5. **Merge the dashboards**: done and live since 27 November 2026 (commit 04c163a). One admin dashboard on real data. Phase 1: every page that can be real today. Phase 2: (1) admin team and roles: Super admin, Operations, Viewer; new admins get an emailed link to choose their password; the first admin became Super admin; (2) audit log: every admin change, sign-in and phone sync, hash-chained and append-only, with a chain check and CSV download; (3) review queue: possible duplicate households (merge them or mark them as different places) and corrections collectors ask for from the app (pickup result, bin size or waste type, address), approved or rejected on the dashboard; collector app 0.3.0 is live; (4) contractors: each collector belongs to one contractor; each contractor has a scorecard (collection rate, missed pickups, GPS-verified scans, reports) for any dates, downloadable as CSV, plus a CSV comparing all contractors; contractors don’t sign in. Database copy taken before this update: /root/backups/swas-before-merge-20261127-0206.dump on the VPS (restore with pg_restore if ever needed).
5a. **Overview fixes and office tools** for households, bins and labels: **live since 27 Nov 2026** (commit cb32479). Overview map always shows, including collectors' phones before any household exists; Overview cards line up at every screen size. Admins can now add a household from the office (map pin, days, collector, bins with labels, resident only with consent), add a bin, change a bin's size or type, retire a bin, put a label on a bin or replace it (the old label is retired for good), open any label's page (bin, scans, reprint, put on a bin, retire), and put many households on one collector's round at once. A bin added in the office sits at the household pin until the collector's first good scan at the bin (within 300 m, GPS ±50 m or better) sets its exact spot. Database migration 9. Collector app 0.4.0 knows about these bins. All changes are in the audit log.
5b. **Labels made at registration** (for on-site registration in the pilot): **live since 27 Nov 2026** (commit cb32479, merged from branch `office-tools-and-labels` with 5a). Database copy taken before this update: /root/backups/swas-before-labels-20261127-0831.dump on the VPS (restore with pg_restore if ever needed); update log /root/backups/update-20261127.log. "Add household" (used on a phone at the house, with "Use my location") makes a new label for each bin; with GPS ±50 m or better the bins are fixed where you stand. QR codes › "To print and deliver" lists households waiting: print (each label shows the address and bin type as text; the QR holds only the code), laminate the A4 sheet, then "Mark delivered" with on the bin / on the gate or wall. Overview flags labels printed and not delivered after 3 days, and "Wrong labels" reported by collectors. Collector app 0.5.0 asks "Is this the right bin?" on a label's first scan, and can "Log without label" (saved as unverified) before a label arrives. Database migration 10. Design and plan: `docs/superpowers/specs/2026-11-27-labels-made-at-registration-design.md` and `docs/superpowers/plans/2026-11-27-labels-made-at-registration.md`. Registration fees are a future idea, not part of the pilot.
5c. **Dashboard look matches the collector app** (live since 27 Nov 2026): page background #f1f3ef, flat white cards with no shadow or outline. Set in `apps/web/src/index.css` (`--color-canvas`, `--shadow-card`); keep it the same as `apps/collector/src/index.css`.
5d. **Sign-ins and sign-outs in Live activity** (**live since 27 Nov 2026**, commit 6122fdd; database copy before it: /root/backups/swas-before-signins-20261127-1209.dump): every sign-in and sign-out on the dashboard and the collector app shows in Live activity and the notifications list (e.g. "Innocent signed in to the app"), and goes in the audit log under "Sign-ins and sign-outs". They don't add to the red unread count, except a collector's first ever sign-in. Failed dashboard sign-ins stay in the audit log only. The residents' app will do the same once it exists. Code: `apps/api/src/signins.ts`.
5e. **Collector app 0.5.1: Activity keeps today's pickups after signing out** (**live since 27 Nov 2026**, commit 6316e10; database copy before it: /root/backups/swas-before-activity-20261127-1227.dump). Signing out clears the phone (on purpose, for privacy), which used to leave Activity saying "nothing recorded" although the pickups were safe on the server. Activity now also lists today's pickups the server already has, with the server's own result (verified, GPS unverified, label not up yet, couldn't collect). Test with `pnpm test` in `apps/collector`.
5f. **Dashboard on phones: notifications and menus stay on screen** (live since 27 Nov 2026, commit 6316e10). Drop-down menus slide back inside the screen (16 px from each edge); notification titles wrap to two lines. Code: `apps/web/src/components/Dropdown.tsx`.
5g. **Residents' dashboard, Stage 1** (**live since 29 Nov 2026**, commit db58a42; database copy before it: /root/backups/swas-before-residents-20261129-0110.dump; Hostinger snapshot taken just before; update log /root/backups/update-residents-20261129.log; previous Caddyfile and update script kept as /root/backups/Caddyfile.before-residents and /root/backups/swas-update.before-residents). Residents sign up with their email and a 6-digit code; the office approves each sign-up (Review › Sign-ups: approve as a new household, link to an existing one, or reject). Residents see their next pickup and their full pickup history, and can report a problem (for example a full bin, a missed pickup, a damaged or missing bin, or a problem with the collector) or dispute a pickup within 7 days. The office replies, marks "We're on it", resolves, decides disputes (pickup confirmed / didn't happen) and can send a job to a collector; collectors see only the job, never the resident's name, phone or words. Collector app 0.6.0 has an "Office jobs" list. Database migration 11. **Profile pictures** (same push): collectors (app 0.6.2), residents and office staff can upload a picture; collector and resident pictures show next to their names across the dashboard and on the live map; only a Super admin can remove someone else's; removing resident details deletes the picture. Database migration 12. Design and plan: `docs/superpowers/specs/2026-11-29-profile-pictures-design.md`, `docs/superpowers/plans/2026-11-29-profile-pictures.md`. QR labels are unchanged (no web address inside; for collectors only). Design and plan: `docs/superpowers/specs/2026-11-27-residents-dashboard-design.md` and `docs/superpowers/plans/2026-11-27-residents-dashboard-stage-1.md`.
   - **How it was published (for reference):** (1) merge the branch to `main` and push; (2) NairaHost DNS: add `resident` A `189.105.32.173`; (3) on the server take a database copy (`sudo -u postgres pg_dump -Fc swas > /root/backups/swas-before-residents-<date>.dump`) and a Hostinger snapshot; (4) compare `deploy/resident/swas-update` with the live `/usr/local/sbin/swas-update` (`diff`) so nothing in the live one is lost, then copy it over (it also builds and publishes `apps/resident`) and run `swas-update` (the API applies migration 11 itself when it starts); (5) add the block in `deploy/resident/Caddyfile.snippet` to `/etc/caddy/Caddyfile`, then `caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy` (if the `security` block ever gets a Content-Security-Policy, it must allow `blob:` images, or residents' report photos won't show); (6) open https://resident.swaswaste.com on a phone, sign up with a test email, approve it on the dashboard, sign in.
   - Later: Stage 2 (photo on "Done" for office jobs in the collector app, and the rest of the spec's Stage 2).
5h. **Public website at swaswaste.com** (**live since 29 Nov 2026**, phase A of `deploy/site/GO-LIVE.md`: merged to `main` and pushed, commit ad40a3b; database copy `/root/backups/swas-before-site-20261129-1202.dump`, update log `/root/backups/update-site-20261129.log`, old Caddyfile `/root/backups/Caddyfile.before-site`; Hostinger snapshot taken; NairaHost `@` and `www` A records changed to 189.105.32.173, email records unchanged). **Left to do:** set `CONTACT_TO` (Innocent will bring the SWAS office email; until then contact messages are only saved and shown in the dashboard), test company email both ways, then phase B (resident.swaswaste.com forwards to swaswaste.com). Four pages (Home, About, How it works, Contact) plus Privacy and a "page not found" page, in `apps/site` (plain HTML built with Vite, no React). The residents' dashboard moves to the same address: /register, /login, /home, /pickups, /reports (its files under /app/); resident.swaswaste.com will forward there. Header: Home / About / How it works / Contact, "Admin login" (admin.swaswaste.com), "Resident login" (becomes "My dashboard" when signed in) and "Register"; on phones a menu button. No AEPB name or logo and no email address on the site for now.
   - **Live counters** (households ≥ 500, pickups ≥ 10,000, reports answered ≥ 200, verified at the gate once ≥ 1,000 pickups and only if ≥ 90 %, office reply time once ≥ 100 reports and only if under 24 h) come from `GET /res/stats`, worked out at most every 10 minutes; below its level a counter shows a plain true line instead. Code: `apps/api/src/site.ts`. **For now (Innocent, 29 Nov 2026) sample figures fill every counter that has no real number yet** (1,240 households, 18,560 pickups, 312 answered, 96 %, 4.6 h), with a small line "Sample figures for now…" under them. A real number always replaces its sample. When real data is ready, set `USE_SAMPLE = false` in `apps/site/src/sample.ts` and publish.
   - **Later updates:** 29 Nov 2026, commit 3797f45 (live): the "Counted, not estimated" counters became five animated cards (bars, homes, gauge, answered reports, reply-time slider; code in `apps/site/index.html` section 10, `src/home.css`, `src/home.ts`), and both sign-in screens got a "Back to home page" link to swaswaste.com. Database copy before it: `/root/backups/swas-before-counters-20261129-1254.dump`; update log `/root/backups/update-counters-20261129.log`.
   - **If a PC still shows the old site** (LiteSpeed 404 pages) after the DNS change, that PC has the old address cached: run `ipconfig /flushdns` or wait a few hours. Everyone else already gets the new site.
   - **Contact form** → `POST /res/contact`: saved in the database (table `contact_messages`, migration 13), shown in the dashboard's notifications as "New message from the website", and emailed to `CONTACT_TO` in `/etc/swas/api.env` (Innocent sets it at go-live). Spam guard: hidden trap field and at most 5 messages an hour per connection.
   - **Office details on the site** (phone/WhatsApp, address, 24/7): written in `apps/site/partials/footer.html`, `apps/site/contact/index.html`, `apps/site/privacy/index.html`, and `apps/site/src/office.ts`. Change every copy when one changes (search the folder for the old value).
   - **Pictures:** `apps/site/public/images/`, two sizes each (`name-1600.jpg`, `name-800.jpg`), listed in `CREDITS.md` (AI-generated for SWAS, or Pexels free licence; no faces or brands). To use your own photo, save it over both files with the same names and update its line in `CREDITS.md`; no code change.
   - **New home sections (approved and built 8 Dec 2026; live since 8 Dec 2026, commit a913d67; database copy `/root/backups/swas-before-home-v4-20261208.dump`, update log `/root/backups/update-home-v4-20261208.log`):** the week (Monday to Sunday plus "With SWAS", scroll-driven, with flies, litter, fire, rain and mosquito effects; new Thursday and Friday pictures thu-spill and fri-burn), a before/after slider (3 pairs), a 15 s collection film (3 AI clips with the SWAS phone messages over them; its own section), the goal (four goals played on a sample map), the Colour Bin Solution (a small sorting game plus real bin photos) and UGSI (Urbanice Green School Initiative: first outreach Chalcedony Schools, Kubwa, 20 Nov 2026; the site shows only "201 pupils reached so far" plus a short text on the work on the ground; Innocent asked on 8 Dec to drop the schools, trees and progress-line parts). Order on the page: week, before/after, facts, film, scan, steps, dashboard, report, live map, goal, colour bins, UGSI (id="ugsi"), impact. Code: `apps/site/index.html` (sections 3, 3b, 4b, 9b, 9c, 9d), `apps/site/src/home-more.ts` and `home-more.css` (all classes scoped under h-wk, h-ba, h-fm, h-gl, h-cb, h-ug because styles.css has global rules such as .screen, .tabs, .panel, .who, .mini, .bx). New pictures in `apps/site/public/images/` (all listed in CREDITS.md), film clips in `apps/site/public/film/`. Approved mockup: `docs/mockups/home-v2/additions.html` (the raw AI originals in `docs/mockups/home-v2/gen/`, about 49 MB, are kept only on Innocent's PC and are left out of git). Pictures and clips were made with the ElevenLabs account (about 9,600 credits used this month, about 570 left; flow "SWAS website: collection film and before/after"). Decided 8 Dec: the school's consent for the children's photos is fine; UGSI stays a section on the home page with no menu link. Before/after slider redone (8 Dec, at Innocent's request): two places, a street corner and a family gate, each a real mess and then the same spot clean (pictures ba-street-* and ba-gate-*, made with HeyGen Nano Banana 2 free images and one ElevenLabs Seedream 4.5 edit; the old b1/a1 to b3/a3 pictures were removed). Pins on the photo name what changed (red on the mess side, green on the clean side; on phones only the dots show, the chips that listed them under the photo were removed on 8 Dec at Innocent's request) and a street score follows the handle. A third place would need new image credits. Film redo on hold (8 Dec): Innocent wanted about 30 to 40 s with a standard green rear-loader compactor truck and the full story (truck pulls in, resident comes out, they greet, collector scans the bin, empties it, puts it back, drives off, resident sees "Collected" on her phone). ElevenLabs had 569 credits on 8 Dec, about 29 after the before/after pictures (the film needs about 20,000); HeyGen free images used up for December and Canva refused it twice (AI limit, resets 19 Dec). Innocent said to leave the current 15 s film as it is for now.
   - **New home hero (live since 8 Dec 2026, commit 20b5fd1; database copy `/root/backups/swas-before-hero-steps-20261208-1033.dump`, update log `/root/backups/update-hero-steps-20261208.log`):** four photos fade one into the next every 5.6 s with a slow zoom (hero-pickup, hero-return, hero-gate, hero-street; Figma AI, listed in CREDITS.md; 1376 px wide). Each photo brings its own headline, all on one promise: "Every bin, accounted for." / "Every gate, served on time." / "Every pickup, on your phone." / "Every street, kept clean." Urbanist type, white text, softer body text, side labels, a description with Register your home and How it works, and a glass card "98% collected on time" marked as a sample. The site menu floats over the home page as a see-through glass bar (no border, light blur, faint shadow; darker once you scroll). On phones and tablets its menu button opens a panel under the bar and turns into an X. Other pages keep their own header and full-screen menu. Code: `apps/site/index.html` (section 1), `src/home-hero.ts`, hero rules in `src/home.css`, `.topnav.float` and `.menu.drop` in `src/styles.css`, the drop mode in `src/main.ts`, and `<!-- include:header-float -->` (vite.config.ts). Test: "home hero" in `test/site.test.ts`. Approved mockup: `docs/mockups/hero-v6/` (earlier rounds hero-v3 to hero-v5). The old hero picture hero-1600/800 stays for the share image (og:image).
   - **Film section removed (8 Dec 2026, at Innocent's request; live since 8 Dec 2026, commit 20b5fd1):** the black "One pickup, from the first step to the record." section with the 15 s film is gone from the home page, with its code (section 4b in `index.html`, the h-fm styles in `home-more.css`, the film script in `home-more.ts`), the three clips in `public/film/` and the film stills k1-collector, k2-resident and k3-scan (their CREDITS.md lines removed too). They are still in git history before this change if ever wanted back. The film redo noted above is no longer planned for the website. Order on the page now: hero, statement, week, before/after, facts, scan, steps, dashboard, report, live map, goal, colour bins, UGSI, impact, closing line.
   - **"Four steps" redesigned (8 Dec 2026, at Innocent's request; live since 8 Dec 2026, commit 20b5fd1):** the stacked step cards are replaced by one panel: the four steps on the left on a line that fills as you go (only the current step opens), and on the right the step's photo (porch, office, label, scan) with a SWAS phone over it showing that step (the form filling in, the approval checks and pickup days, the bin label SW-0412, the "collected 7:42 am" message; all sample data). On a laptop the section stays pinned while you scroll through the four steps, and clicking a step scrolls to it; on phones the steps play on their own every 5.2 s until you tap one. Code: section 6 in `apps/site/index.html`, `src/home-steps.ts`, the h-steps rules in `src/home.css`. Its class names are unusual on purpose (stp, stg, sph, ssc, sbx, sdays, sqr) because styles.css has global .step, .stage, .phone, .bx, .days and .qr rules that would leak in. Test: "home steps" in `test/site.test.ts`. Approved mockup: `docs/mockups/steps-v1/`.
   - **Floating menu bar stays on top (8 Dec 2026):** it is moved out of the hero to the top of the page by `home-hero.ts` (the hero is its own layer, which let later sections draw over the bar), and it sits at z-index 1000 (the phone menu panel 1002, its backdrop 1001).
   - **Floating menu bar follows the background (8 Dec 2026, at Innocent's request; live since 8 Dec 2026, commit 60d3abc; database copy `/root/backups/swas-before-navbar-fire-20261208-1150.dump`, update log `/root/backups/update-navbar-fire-20261208.log`):** the logo text was black because the bar left the hero and took the page's dark text colour; it now sets white text itself. The glass is white at low opacity with a heavier blur (24px), so content behind it is hard to read. `home-hero.ts` checks what sits just under the bar as you scroll: over a photo or a dark section the bar stays clear glass with white text; over a light section it adds `.light` (frosted white at 68%, dark text, dark Register button, dark menu icon). Styles are in `styles.css` under the floating bar block.
   - **Week section clears the bar (8 Dec 2026, at Innocent's request; live since 8 Dec 2026, commit 60d3abc):** in the Monday to Sunday section the day circles, the days-waiting counter and the harm chips sat at the top of the screen, under the floating bar, so the orange past-day circles showed as a blurred orange blob behind the logo (most visible by Friday). `home-more.css` now starts them below the bar: 112px from the top on a laptop (chips 240px), and on a phone the day circles at 90px and the counter at 136px.
   - **Friday fire: no more orange flash (8 Dec 2026, at Innocent's request; live since 8 Dec 2026, commit 60d3abc):** on Friday a large orange disc kept rising from the bottom of the screen and vanishing. Cause in `home-more.ts`: when a fire spark burnt out it was recycled, sometimes into a smoke puff (60 to 160px wide, starting just below the screen), but was still drawn that frame in solid spark orange. A recycled particle now waits until the next frame before it is drawn. Checked: about 18,900 sparks drawn over 8 seconds, no large orange discs.
   - **Menu bar glass made thick (8 Dec 2026, at Innocent's request; live since 8 Dec 2026, commit 79f5681; database copy `/root/backups/swas-before-glass-20261208-1157.dump`, update log `/root/backups/update-glass-20261208.log`):** content behind the bar must not show at all. Blur raised from 24px to 56px everywhere. Over photos and dark sections the backdrop is also dimmed (`brightness(.72)`) under a 20% white tint (22% once scrolled), so white text stays clear. Over light sections it is 86% white with the same 56px blur.
   - **Blur was never applied in Chrome or Edge (found 8 Dec 2026; fixed live since 8 Dec 2026, commit aa0dfbf; database copy `/root/backups/swas-before-blur-20261208-1429.dump`, update log `/root/backups/update-blur-20261208.log`):** the CSS compressor in the build (Vite 8, lightningcss) treats `backdrop-filter` and `-webkit-backdrop-filter` as one property and keeps only the last one written, so the built CSS had only the Safari form. Every frosted surface (menu bar, hero card, drop-down menu, photo tags) was just a see-through tint in Chrome and Edge. Rule from now on: **write only `backdrop-filter` in the site CSS**; the build adds the `-webkit-` form itself. Test glass on the built site (`npm run build`, then the `swas-site-built` preview on port 5182), not the dev server, which does not compress CSS. Same fix: the hero card now uses the bar's glass (56px blur), and `home-hero.ts` re-checks the bar's light/dark mode after the page loads, since a check before the home styles arrive wrongly put it in light mode over the hero.
   - **Fixed floating bar on every page (8 Dec 2026, at Innocent's request; live since 8 Dec 2026, commit bdfa181; database copy `/root/backups/swas-before-fixed-bar-20261208-1440.dump`, update log `/root/backups/update-fixed-bar-20261208.log`):** on the inner pages (About, How it works, Contact, Privacy, 404) the bar used to scroll away with the page. Now every header include builds the same `topnav float` bar (`vite.config.ts`), and its script moved from `home-hero.ts` to `src/navbar.ts`, loaded by `main.ts` on every page (moves the bar to the top of the page, light/dark switching). `include:header` and `include:header-light` also add a `.nav-space` spacer (106px laptop, 90px phone) so the page's first lines start below the bar; the home page (`include:header-float`) has none. The old `topnav dark` / plain `topnav` variants are no longer used. Checked on the built site at phone and laptop sizes: the bar stays put when scrolled, every heading starts below it, and the menu opens.
   - **Go-live:** `deploy/site/GO-LIVE.md` in two phases. **Phase A:** copies (database, Caddyfile, update script, `/srv/swas/resident`), snapshot, the Caddy blocks in `deploy/site/Caddyfile.snippet` replacing the old resident block (resident.swaswaste.com keeps showing the dashboard), new `swas-update` run straight after, `CONTACT_TO`, the email-records check, then NairaHost `@` and `www` → 189.105.32.173 and checks over HTTPS. **Phase B**, only once swaswaste.com has its certificate: `deploy/site/Caddyfile.resident-forward.snippet` makes resident.swaswaste.com forward to swaswaste.com (temporary forwards). Rollback puts back the Caddyfile, the resident files and the update script. Emails to residents already link to swaswaste.com/login.
   - Still needed from Innocent: the SWAS office email for contact messages (to type on the server as `CONTACT_TO`); his own photos later.
5i. **Collector app 0.7.0: new look** (**live since 29 Nov 2026**, merged from branch `collector-onboarding`, commit 9f303da; database copy before it: `/root/backups/swas-before-collector070-20261129-2132.dump`; update log `/root/backups/update-collector070-20261129.log`; no database change).
   - **First screens:** a new phone gets 4 welcome pages with photos, then "Your next collection starts here" (Create an account / Log in). A phone that has used the app before gets "Welcome back." instead. Code: `apps/collector/src/screens/Onboarding.tsx`, `Auth.tsx`; photos in `apps/collector/public/onboarding/` (AI-generated, listed in `CREDITS.md`).
   - **Once a day** (Abuja date, before the app or the log-in page): two pages, a greeting with today's stop count and one reminder that changes daily. Phone key `swas.dailySeen`. Code: `src/daily.ts`, `screens/Daily.tsx`.
   - **Home:** a calm dark-green top with one big "stops left" number, the distance, one progress line, and a dot on the initials for sending (green sent, orange waiting, yellow offline). A short "Send now" line appears only when pickups wait or the phone is offline. Code: `src/homeTop.ts`.
   - **Tab bar:** white bar with a notch; Home, Activity, Scan (orange, in the notch), Map (the full-screen map, now its own tab), Profile.
   - **Activity and Profile** got the same dark top. **Sync now** is on both (no longer on Home, by Innocent's choice).
   - **0.7.1** (live 29 Nov 2026, commit 888548e; database copy `/root/backups/swas-before-collector071-20261129-2138.dump`): on older phone browsers (before Chrome 108) the welcome pages filled only the top half of the screen, white below, because they used the `dvh` height unit. Full-screen pages now use the `swas-h-screen` / `swas-min-h-screen` classes in `src/index.css` (100vh first, dvh only where supported). Don't use `h-dvh` / `min-h-dvh` in the collector app.
   - **0.7.2** (live 29 Nov 2026, commit 15b2135; database copy `/root/backups/swas-before-collector072-20261129-2147.dump`): 0.7.1 missed two pages. "Welcome back" (after signing out) and "Your next collection starts here" had a misspelled class (`min-swas-h-screen`), so they still shrank on older phones. Also: the orange Scan button now centres with a plain CSS transform (`.swas-fab-center`), not Tailwind's `-translate-x-1/2` (the `translate` property needs Chrome 104+), and no longer jumps while pressed. Avoid `translate-*` classes for anything that must be centred.
   - Still in the earlier look: Create account and Log in forms, the cards lower on Home, Stop details, and the scanning screens. All screens: `docs/mockups/collector-onboarding/screens.html`.
5j. **Collector app 0.8.0: Activity filter** (**live since 30 Nov 2026**, commit 3f116ab; database copy before it: `/root/backups/swas-before-collector080-20261130-1410.dump`; update log `/root/backups/update-collector080-20261130.log`; no database change). Activity has three buttons at the top: **Today**, **7 days**, **30 days**. The big number counts the chosen period; 7 and 30 days list pickups by day ("Yesterday · 14", "Tue 24 Nov · 16"). The phone keeps only about a week, so 7 and 30 days come from the server: `GET /app/history?days=1|7|30` (the collector's own pickups only, addresses only, no resident details), merged with pickups still waiting on the phone. Offline it shows what the phone has and says so. The choice is remembered on the phone (key `swas.activityPeriod`). Code: `apps/collector/src/history.ts` (tests in `history.test.ts`), Activity in `src/screens/Tabs.tsx`, endpoint in `apps/api/src/controllers/app.controller.ts`.
5k. **Collector app 0.9.0 (new look) and "Track your collector" for households** (**live since 7 Dec 2026**, commit d84375c; database copy before it: `/root/backups/swas-before-collector090-20261207-1428.dump`; Caddyfile copy `/root/backups/Caddyfile-before-track-20261207`; update log `/root/backups/update-collector090-20261207.log`). Approved design: `docs/mockups/collector-redesign/v2.html` (Option A with option C's top bar).
   - **Collector app:** sign-in and welcome screens fill the whole window (laptop too). New Home: top bar (logo, Route/Map/Stops switch, small picture with a sending dot), green hero with a ring, finish-time guess and next stop, "Households can see you coming" card, this-week strip, bento cards (collected today, walked today, days in a row, waiting to send), stops list. Frosted green-only bottom bar. Code: `apps/collector/src/screens/Home.tsx`, `TopBar.tsx`, `Tabs.tsx`, `src/homeStats.ts` (tests `homeStats.test.ts`).
   - **Households (residents' dashboard):** on collection day Home shows how far the collector is ("350 m · about 6 min · 2 stops before you"), a 4-step bar (Started, Your street, Nearly there, Collected), **Track live** (page `/track`: live map, timeline) and a **Notify me when collected** switch (on by default; also alerts at 200 m). After the pickup: "Collected. 9:21 today.", the collector's name and code, "Bin label scanned 4 m from your gate", a 4-face rating, Report a problem. No extra step for collectors (Innocent's decision). Alerts show inside the app and as a phone notification while the app is open. Code: `apps/resident/src/screens/Track.tsx`, `TrackMap.tsx`, `track.ts` (tests `track.test.ts`), `useTrack.ts`.
   - **Privacy rule (agreed):** a household sees the collector's position only on its own collection day, only while the collector's phone sent a position in the last 10 minutes, and never after its bin is collected or marked not collected. First name and code only.
   - **Server:** `GET /res/track`, `POST /res/track/notify`, `POST /res/track/rating` in `apps/api/src/controllers/resident.controller.ts`; the rules in `apps/api/src/tracking.ts` (tests `src/test/tracking.test.ts`). **Migration 14:** `resident_accounts.notify_collected` and table `pickup_ratings` (one rating per household per day). Take a database copy before deploying.
   - **Alerts on a locked phone (web push):** "X is nearly at your house" (within 200 m) and "Your bin has been collected", once per household per day, only with "Notify me" on. The phone asks for permission when the resident taps "Allow alerts on this phone" (or turns the switch on); tapping an alert opens `/track`. Service worker: `apps/resident/public/sw.js` (served at `/app/sw.js`); phone side `apps/resident/src/push.ts`; server side `apps/api/src/push.ts` (tests `src/test/push.test.ts`), sent after a collector's position (`POST /app/position`) and sync. **Migration 15:** tables `push_subscriptions`, `app_settings`, `push_sent`. The push keys were made by the server on first use and are kept in the database (`app_settings`, key `vapid`); never print them. On iPhone, alerts only work after "Add to Home Screen".
   - **Caddy:** `/track` was added to the residents' page list in `/etc/caddy/Caddyfile` (and `deploy/site/Caddyfile.snippet`). Any new residents' page needs adding there too.
6. **After the merge:** build the **residents dashboard** and the **collectors dashboard** (the spec's three role-based dashboards: Admin, Collector, User).
7. Household registration screens (batch 3).
8. **Public SWAS website** at swaswaste.com: designs approved 29 Nov 2026 (mockups in `docs/mockups/`); **live since 29 Nov 2026** (see 5h). Design and plan: `docs/superpowers/specs/2026-11-29-public-website-design.md`, `docs/superpowers/plans/2026-11-29-public-website.md`. Decided: registering is free for now; anyone living anywhere in Abuja can register; details kept while registered; no AEPB name or logo on the website for now; no email shown; header has "Admin login" (admin.swaswaste.com) and "Resident login"; the website uses the dashboard logo ("by Urbanice"). Still needed: the SWAS office email for contact messages (`CONTACT_TO` on the server); own photos later.
8b. **Marketing (done 30 Nov 2026):** a 2-minute SWAS film and six A4 posters. They live outside this repo in `Desktop/swas-promo`. Read `swas-promo/NOTES.md` before changing them; it lists every file, design and the render command.
8c. **Households, residents and units (LIVE 9 Dec 2026, commit fa68a60).** Design: `docs/superpowers/specs/2026-12-09-households-residents-units-design.md`; plan: `docs/superpowers/plans/2026-12-09-households-residents-units.md`; approved mockup: `docs/mockups/units-v1/` (Innocent asked for no example chips under the unit label). What it does:
   - Every registered place is a **Household** (an owner; everyone there shares its bins) or a **Resident** (one person on a big estate, own bins, with their house or flat, e.g. "Block C, Flat 4"). Existing places are all Households. Database migration 16: `properties.kind`, `properties.unit`, new table `units`.
   - Website sign-up starts with "How are you registering?" (household or resident on an estate). Residents give the estate's address and their house or flat. A resident's sign-up can only be approved as new, never linked to an existing household.
   - Residents are never flagged as duplicates, and nothing is flagged because of a resident nearby. A resident's page in the dashboard shows "Others at this address" (everyone at the same map pin).
   - **Units:** a household owner lists flats or houses (label + person's name + consent tick) from a new **Units** page in the residents' dashboard (`/units`). Residents never see it. The office can add, change, remove and erase a unit's name on the household page, and switch a place between Household and Resident (refused while a household still has units). Units are in the data export; the audit log keeps labels only, never names.
   - Office "Add household" now starts with Household / Resident on an estate; the person section is "Owner" (optional) or "Resident" (required).
   - API: `GET/POST /res/units`, `PATCH/DELETE /res/units/:id` (403 "Units are for households." for residents); `POST /api/households/:id/units`, `PATCH/DELETE /api/units/:id`, `POST /api/units/:id/erase`, `PUT /api/households/:id/kind`.
   - **Went live 9 Dec 2026:** database copy `/root/backups/before-units-20261209-0511.dump`, old Caddyfile `/root/backups/Caddyfile-before-units-20261209-0511`, update log `/root/backups/update-units-*.log`. Steps used: commit and push; database copy; add `/units` to the residents' pages line (`@dash path ...`) in the live `/etc/caddy/Caddyfile` (already in `deploy/site/Caddyfile.snippet`) and reload Caddy; `swas-update`; check `/units` opens the residents' app and `select kind from properties limit 1` works. The collector app needs no change: the sync API still accepts households sent without a kind (as Household).
8d. **Friendlier waiting screen and no back-to-home arrows (LIVE 9 Dec 2026, commit 7dadeb3).** After someone confirms their email and before the office approves them, they see a green tick, "You're in, <name>. Almost ready.", whether they registered as a Household or a Resident on an estate, three steps (email confirmed, office checks the home, email then sign in), and four tiles of what waits on their dashboard (a household sees "Your flats or units", a resident "Your own bin"). Approved mockup: `docs/mockups/waiting-v1/`. The API's confirm reply for a waiting sign-up now includes `kind` and `unit`. "Back to home page" is gone from the login and sign-up pages, and "swaswaste.com" from the dashboard sidebar; the SWAS logo on the photo still leads to the home page. Database copy before going live: `/root/backups/before-waiting-20261209-0527.dump`.
8e. **Live data cleared for internal testing (9 Dec 2026, Innocent's request).** Everything was deleted from the live database except the 2 admin accounts, their sign-ins, `admin_links`, `app_settings` and the audit log (it can only be added to, so its 78 older entries stay; Innocent chose to keep them). Gone: households, residents and their sign-ins, the collector (Abdulhamid, COL-001, must be added again and sign in again), bins, QR labels, pickups, GPS positions, reports, photos (files in `/home/swas/storage` too), units, alerts, push subscriptions. Numbering restarts: the next collector is COL-001, bins and labels start at 1. Backups taken just before: database `/root/backups/before-clear-20261209-0943.dump`, photos `/root/backups/storage-before-clear-20261209-0943.tgz`. To bring the old data back: `pg_restore` the dump into the database and unpack the tgz into `/home/swas`.
8f. **QR labels on A5 (LIVE 9 Dec 2026, commit d2ac22e).** "Print labels" (QR labels page and the to-print queue) prints one label per A5 page: the QR is 118 mm across on a household's label (address, bin type and code around it) and 128 mm on a blank batch label. The old sheet of 12 labels per A4 is gone. The pilot report still prints on A4. In the print window pick A5 paper and "Actual size" (100%), not "Fit to page". Code: `PrintedLabel` / `PrintLabels` in `apps/web/src/pilot/pages/QrLabels.tsx`, the `.a5` and `@page label` rules in `apps/web/src/index.css`. Approved mockup and test PDF: `docs/mockups/label-a5/`. Database copy before going live: `/root/backups/before-labels-a5-20261209-1004.dump`.
9. Update `docs/PILOT_PLAN.md` and `docs/DECISIONS.md` with the recent decisions.
10. **Clear the test data before the pilot** (agreed 29 Nov 2026: after the team demo, only when Innocent says go). As of 29 Nov the live data is test only (1 admin, 1 collector, 2 households, 1 resident account, 3 QR codes, 470 GPS points, 29 audit entries). Steps: database copy + Hostinger snapshot; empty every data table except `admins` (keep Innocent's account); empty the audit log by switching its no-delete lock off and straight back on, then record "pilot started"; remove stored photo files; check the dashboard and residents' app open empty and sign-in still works. Old test QR stickers stop working; test residents must sign up again.

**Renewal dates to remember**
- Hostinger VPS: monthly. First period expires 25 Dec 2026.
- NairaHost hosting: 6 Feb 2027.
- swaswaste.com domain: 14 Nov 2027.
