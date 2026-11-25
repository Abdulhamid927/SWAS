# SWAS Pilot Plan (for confirmation)

Draft 3, 23 Nov 2026. Built so far: the backend (section 5) and the dashboard connection (section 6). Next: the collector app (section 3), which Innocent confirms before it's built.

## 1. Goal

Show AEPB that SWAS works in the field, so they fund the full build.

- **Who goes into the field:** **5 collectors** (most likely). They use the app to:
  - visit households and register residents and bins (name, phone, address, GPS, photo);
  - run collection rounds by scanning bins;
  - report problems.
- **Who uses the dashboard:** Urbanice admins (Innocent and whoever he adds). Admins watch the data come in and manage it. They don't use the collector app.
- **How many:** about **300 properties** (households), each with a QR-labelled bin.
- **Where:** the pilot area isn't decided yet, so nothing in the app or backend is tied to a particular district.
- **Where the data comes from:** every property and resident in the pilot comes from the field. The 5 collectors visit each household and record it with the app. Claude does not generate any pilot data. Fictional records are used only to test the build on this PC, and they never go into the real system.
- **What AEPB sees:** real bins being registered, scanned and reported on, offline or online, appearing live on the dashboard.

What counts as success for the demo:

- The 300 properties are registered, with their GPS positions and bin photos.
- Collection rounds have run over a few weeks, with the scans showing on the live map.
- Problem reports with photos show up in Reports.
- Records made offline are shown arriving once the network comes back.

## 2. What becomes real and what stays sample data

| Part | Pilot | Why |
| --- | --- | --- |
| Collector app (register, scan, report, offline sync) | **Real** | This is the thing we're proving |
| Backend: database, photo storage, logins | **Real** (small) | Links the app and the dashboard |
| Dashboard: Overview numbers, live map, activity feed | **Real data** | What AEPB will watch |
| Dashboard: Bins, bin detail, Residents (properties), Reports, QR codes | **Real data** | Shows the collected records |
| Dashboard: Collectors | **Real data** (the 5 collectors, with their registrations, scans and reports) | |
| Contractors, Schedules, Review queue, Admin team, Audit log | **Sample data** | Shows the full product; build for real after funding |

The dashboard gets a **Pilot / Full demo** switch:

- **Pilot** shows only the real field data.
- **Full demo** shows the complete sample city.

Pages that are still sample data carry a small "Demo" badge, so nobody mistakes sample numbers for pilot results.

## 3. The collector app, screen by screen

*(Changed 23 Nov 2026: the collector app is a web app, not a store app. This goes back to the decisions log's original choice, a web app with offline storage.)*

- **What it is:** a web app the collector adds to their phone's home screen. It opens full screen with its own icon, like any other app.
- **Phones:** Android and iPhone, one version for both.
- **Cost:** nothing. No Play Store, no App Store, no Apple Developer account.
- **Installing:** open the app's web address once with network, sign in, then choose "Add to Home Screen" (iPhone: Safari's Share button; Android: Chrome's menu). The app saves itself on the phone and opens offline from then on.
- **Updates:** the phone picks up a new version by itself the next time the app opens with network. Nothing to reinstall.
- **What it uses on the phone:** the camera (QR labels and photos) and GPS. The phone asks permission the first time.
- **Built with:** React and Vite, like the dashboard, with a service worker so it opens offline and a small database on the phone (IndexedDB) for records waiting to send.

### Screens

1. **Sign in**
   - Email and the temporary password the admin gave them on the dashboard.
   - First sign-in: they choose their own password (at least 8 characters).
   - Stays signed in for 30 days, so it works offline after the first sign-in.
2. **Today (home)**
   - Sync strip at the top: "Everything sent · 2 min ago", or "12 waiting to send" with **Send now**. Red if records have waited since yesterday.
   - Today's round: "18 of 25 collected" with a progress bar.
   - Three big buttons: **Register household**, **Start round**, **Report a problem**.
   - Their own numbers today: households registered, bins scanned, reports.
3. **Register household** (one step per screen, with Back and Next)
   1. **Location:** stand at the gate. The app waits for a good GPS fix (within 15 m) and shows the accuracy. If another household is already registered within 20 m, it warns and asks "Is this a different household?".
   2. **Address:** plot or house number, street, district. Pilot area filled in automatically once areas are drawn.
   3. **Resident:** full name and phone number.
   4. **Consent:** the collector reads the consent text aloud and ticks "The resident agreed". Without the tick the app won't go on. Date, time and collector are saved with it.
   5. **Collection days:** Mon · Wed · Fri, Tue · Thu · Sat, Daily, Weekly, or pick any days.
   6. **Bin:** waste type (General, Recyclable, Organic) and size (120 L, 240 L, 1,100 L).
   7. **QR label:** stick a label on the bin and scan it. This links the label and locks the bin's GPS position. A label already used, or not one of ours, is refused on the spot.
   8. **Photo:** one photo of the bin in place. No people in the photo.
   9. **Check and save:** a summary of everything; **Save**. Saved on the phone at once, marked waiting to send.
4. **Collection round**
   - **List** of bins due today (from each household's own days), nearest first, with "Done" ticks. A **Map** tab shows the same bins when there is network.
   - **Scan** a bin's QR label:
     - within 50 m of the bin: green **Collected**;
     - further away: amber **Collected, GPS unverified**, with the distance shown;
     - a bin not due today: it asks "Not due today. Record it anyway?".
   - **Couldn't collect:** pick a reason (blocked, bin missing, nobody home, other) and optionally add a photo.
   - The round covers every pilot bin due today. Bins scanned by another collector show as done after the next sync.
5. **Report a problem**
   - Type: overflow, illegal dumping, damaged bin, missed pickup, full bin.
   - Scan the bin's label if there is one, or just use GPS.
   - Photo: required for overflow and illegal dumping, optional for the rest.
   - A short note. GPS and time are recorded automatically.
   - **Open reports:** the collector can close a report with what was done and an after photo.
6. **Waiting to send**
   - Every record not yet sent (registrations, scans, reports, photos), with **Send now** and the time of the last sync.
   - Anything the server refused is listed with the reason in plain words, for example "QR-0123 is already on another bin". The collector fixes it or shows an admin.
7. **Me**
   - Name and collector ID, change password, the app version, and **Sign out** (blocked while records are still waiting to send, so nothing is lost).

Left out of the pilot app: walking path editing, schedule requests and corrections. Resident names and phone numbers are never downloaded to the phones; the app only keeps the ones the collector entered until they're sent.

## 4. How offline mode works

- **Saved on the phone first.** Every registration, scan and report goes into a small database on the phone and is marked "waiting to send". Nobody waits for the network.
- **Opens with no network.** After the first open with network, the app itself is saved on the phone and opens anywhere.
- **Today's work downloaded each morning.** Opened with network at the start of the day, it downloads the bins due today, so the round works if the network drops later.
- **Sends by itself.** The app sends waiting records whenever there is a connection and keeps retrying. It's online-first, as agreed in the decisions log.
- **iPhone sends only while the app is open.** Collectors open the app once they're back in network, and send everything the same day. Don't clear browser data or use private browsing on these phones: unsent records live in the app's storage until they're sent.
- **No double counting.** Each record gets a unique ID on the phone, so a record that is sent twice is stored once.
- **Real scan time.** The phone records when the scan happened, and the server records when the scan arrived. A scan made offline at 07:10 still shows as 07:10, and a wrong phone clock can be spotted.
- **Photos go last.** Each photo is shrunk to about 200 KB on the phone and uploaded after the text records.
- **The server checks again.** It works out the distance from the bin itself and doesn't take the app's answer on trust.

## 5. Backend

- **What it runs on:** our own server (Node.js + NestJS) with a PostgreSQL database, as the decisions log chose. On a dev PC it runs on PGlite, a full Postgres that needs no installing, so it can be built and tested without any accounts. For the pilot it moves to any managed PostgreSQL plus a small server; the code doesn't change. *(Changed 23 Nov 2026: this replaces the earlier Supabase idea.)*
- **Who owns it:** the account is created at work, in Urbanice's name.

### Tables

| Table | Holds |
| --- | --- |
| `collectors` | The 5 field collectors: name, phone, email, active or not |
| `admins` | Urbanice staff who use the dashboard |
| `areas` | Pilot areas and their boundaries, drawn on the dashboard once the area is decided. Starts empty. |
| `properties` | Address, area, GPS, collection days, who registered it and when, photo, possible-duplicate flag |
| `residents` | Full name, phone, the property, consent given (yes, with date and time, and who recorded it) |
| `qr_codes` | Pre-printed label codes and their state (unused, linked to a bin, retired) |
| `bins` | Bin ID, property, waste type, size, QR code, locked GPS, in service or retired |
| `scans` | ID from the phone, bin, who scanned it, scan time, arrival time, GPS and its accuracy, distance from the bin, result (collected, unverified or couldn't collect), reason |
| `reports` | ID from the phone, type, bin (if any), GPS, note, who reported it, report time, arrival time, open or resolved |
| `photos` | Where each photo is stored and what it belongs to |

### Rules

- Collectors can add registrations, scans and reports, and read the bins and households they need in the field.
- Admins can read everything on the dashboard.
- Only admins can edit or retire records.
- Nobody can edit or delete a scan once it's stored.

### Size

- 300 properties and a few months of scans come to a few thousand rows.
- Photos come to a few hundred MB.
- Both fit comfortably on the smallest paid plan of most hosts, or a free tier.

## 6. Dashboard changes

- Replace the sample stores with reads from the SWAS API for the "Real" parts in section 2.
- Live updates, so new scans and reports appear on the map and in the feed without refreshing.
- The Pilot / Full demo switch and the "Demo" badges.
- **Missed bins:** each property has its own collection days. A bin that was due that day and not scanned by the end of the day is marked Missed.
- **Areas:** a simple tool to draw pilot areas once the location is decided. Properties already registered are placed in their area automatically from their GPS.

## 7. Privacy for the pilot

The pilot collects real people's names and phone numbers, so Nigeria's Data Protection Act applies. To stay on the right side of it:

- **Consent first.** The collector explains the pilot and gets a yes before recording anything. The app requires the consent tick, and it records when consent was given and who recorded it. A short card to leave with each household, for example: "Urbanice is running a waste collection pilot for AEPB. We store your name, phone, address and bin details only for this pilot. To have them removed, call [Urbanice number]."
- **Only what's needed.** Name, phone, address, GPS, bin details and a bin photo. Nothing else.
- **Limited access.** Only the 5 collectors (app) and Urbanice admins (dashboard) can sign in. The dashboard isn't public.
- **Removal on request.** An admin can remove a resident's details if they ask.
- **After the pilot.** Delete the personal details or hand them to AEPB under an agreement. Decide which before going live.
- **No people in photos.**
- **Where the data lives.** Real pilot data lives only on the company's hosted server and database, never on this personal PC. Note where the server is hosted, so we can answer AEPB's data-protection questions.

## 8. Who does what

**Claude, on this PC, using fictional data only:**

- The database tables and rules, as setup scripts.
- The collector app.
- The dashboard changes.
- A test run in which fake collectors register, go offline and sync.
- The setup steps written out for you.
- The real database starts **empty**. No test data is ever loaded into it, and the setup steps keep the test data and the real data apart.

**Innocent, at work:**

- Choose and set up hosting for the server and a managed PostgreSQL database, on a company account. Keep the database password in the server's settings. Never paste it in chat.
- Print about 350 QR labels, which leaves spares.
- Get the phones ready (Android and iPhone).
- Add the app to each phone's home screen, sign in once with network, and allow camera and location.
- Print the consent cards.
- Run the field work.

**Build order:**

1. Backend.
2. Collector app: registering and scanning first, then reports and photos.
3. Dashboard connection.
4. A field test in one street.
5. The full 300.

## 9. Innocent's answers (23 Nov 2026)

| Question | Answer | What it means for the build |
| --- | --- | --- |
| Pilot area | Not known yet | Nothing is tied to a district. Areas are drawn later; GPS places properties in them. |
| Collectors | Most likely 5, going into the field to collect the data | 5 collector logins for the app, added by an admin; easy to add more |
| Phones | Android and iPhone, without a paid subscription | A web app added to the home screen: free on both, one version, works offline. No Apple Developer account needed. |
| Resident details | Name, address and phone | Stored with a required consent tick; see section 7 |
| Collection days | Different for each household | Days chosen per property at registration; missed bins worked out per property |
| Data source | Collected in the field by the 5 collectors | The real database starts empty. Claude's fictional data is for testing on this PC only. |
