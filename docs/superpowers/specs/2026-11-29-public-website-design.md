# Public website at swaswaste.com — design (for Innocent's approval, 29 Nov 2026)

## Why
swaswaste.com today is an old NairaHost test site ("Clean Abuja") with no real data. Innocent wants one proper public website that explains SWAS to anyone curious, and lets residents register and log in in the same place. It should look like a polished, image-rich modern site (references: Everfield "pinging" body, AgriNova / PeaceCraft / SK Builders heroes), not a template.

## Decisions (Innocent's)
- Four pages: **Home, About, How it works, Contact**. Home and About have at least 6 sections each; each page tells a story: problem → steps → solution → impact.
- **Only residents** register on the website and use their dashboard there. The header also has an **"Admin login"** link to admin.swaswaste.com and a **"Resident login"** link to /login (Innocent, 29 Nov 2026). The collector app is not linked.
- The residents' dashboard moves into swaswaste.com: **/register**, **/login**, **/home** (plus /pickups and /reports). resident.swaswaste.com forwards there.
- **No mention of the pilot** anywhere on the website.
- **Live counters**, each hidden until it reaches its level, then showing the real number with a count-up when it scrolls into view: households registered ≥ 500; pickups recorded ≥ 10,000; reports answered ≥ 200; verified at the gate (scan + location) shown once ≥ 1,000 pickups exist and only if ≥ 90%; average time to an office reply shown once ≥ 100 reports exist and only if under 24 h. Until then, that spot shows a confident true line (no invented numbers).
- Design: the approved mockups (round 2, approved 29 Nov 2026): Home `docs/mockups/home-v3/`, About `docs/mockups/about/`, How it works `docs/mockups/how-it-works/`, Contact `docs/mockups/contact/`, plus Privacy and 404. Brand colours and Urbanist font. Sources in `docs/mockups/src/`, styles and scripts in `docs/mockups/shared/`. `home-v2` is superseded.
- Hero image: the AI-generated "collector scanning a bin in a clean estate" (`docs/mockups/home-v2/hero.jpg`); the other AI pictures are in `docs/mockups/shared/img/` (see its `CREDITS.md`).
- Images: only pictures nobody can claim against the company: no recognisable faces, no readable brands or logos. Free-licence (Pexels) or AI-generated; Innocent will replace some with his own later, so swapping a picture must be a file replace, not a code change.
- The company email on NairaHost must keep working.

## Decisions (my calls, for Innocent to check)
1. **A separate small website app, `apps/site`**: plain HTML pages built with Vite, a little TypeScript, no React. Fast on a phone, easy for Google to read, and each page is a real file. The residents' dashboard stays its own React app (`apps/resident`), served from the same address.
2. **The residents' dashboard lives under `/app/` for its files** (scripts, icons), while its screens use the short addresses /login, /register, /home, /pickups, /reports. This keeps the website's files and the dashboard's files from clashing.
3. **Contact form**: messages are saved in the database (new table, migration 13), show in the dashboard's notifications ("New message from the website", with the message text), and are emailed to the office address set on the server. Spam guard: a hidden trap field plus at most 5 messages an hour from one connection. A dedicated "Website messages" page in the dashboard is left for later.
4. **Counters are worked out on the server** (`GET /res/stats`, no sign-in needed): below its level a counter comes back empty, so small numbers never reach a browser. Refreshed at most every 10 minutes.
5. **Signed-in residents are signed out once** when the dashboard moves (sign-ins are saved per web address). They sign in again with an emailed code. With few residents today, this is simpler and safer than moving sign-ins across addresses.
6. **Emails sent to residents** (approved, rejected, instructions) will link to https://swaswaste.com/login instead of resident.swaswaste.com.
7. **www.swaswaste.com forwards to swaswaste.com.** resident.swaswaste.com forwards: / → /home, /sign-in → /login, /sign-up → /register, anything else → the same path.
8. **Email stays put**: the MX record points to mail.swaswaste.com, which has its own A record at NairaHost. Only the `@` and `www` A records change. Webmail is then reached at mail.swaswaste.com (not swaswaste.com/webmail).
9. Pictures are stored with the website (`apps/site/public/images/`), each in two sizes, with `CREDITS.md` listing where each came from.

## Approaches considered
1. **Chosen: separate static site + the existing residents' app on one address.** Fast pages, simple to edit, nothing in the residents' app is rebuilt.
2. Put the four public pages inside the React residents' app: one app, but slower first load, weaker for Google, and every text edit means touching app code.
3. A website builder or WordPress on NairaHost: easy edits, but login/register would live on a different system, the design would be harder to match, and it adds a second server to look after.

## Pages and sections

**Header (all pages):** the same logo as the admin dashboard and collector app (green square with a white leaf and an orange dot, "SWAS", "by Urbanice"), Home / About / How it works / Contact, "Admin login", "Resident login", "Register" button. On a phone: a menu button. If the resident is signed in, "Resident login" becomes "My dashboard".

**Footer (all pages):** short description, page links, Register / Log in / Privacy, office contact details, © line, big SWAS wordmark.

**Home** (`home-v3`, 11 sections): hero ("Did the truck come today? Now you'll know.", slow drift, words rise in, a scan pulse and a pickup alert); a statement that lights up word by word as you scroll; the missed week (pinned: Monday to Friday of a missed pickup, then "With SWAS"); sourced Abuja numbers rolling in like a meter; one scan, up close (pinned zoom into the bin label, what the scan records); four step cards that stack; the dashboard on a phone that tilts with the mouse; report a problem (list with a photo that follows the cursor); a sample collection round on a map (one missed house, then fixed, with Replay); impact (live counters or confident lines); closing line "Your street, on the record." filled with a photo, with Register / How it works.

**About** (7 sections): masthead "Clean streets start with a record." with a picture that opens as you scroll; the belief in one sentence with small pictures inside the words; the story in four chapters, moving sideways as you scroll (a plain list on phones); what we won't compromise on (four tiles); one home, three views (what the resident, the collector and the office each see; the collector's view hides name, phone and reports); built in Abuja, for Abuja (Urbanice Firm Ltd.; AEPB not mentioned for now); register section ("Live numbers appear here once 500 households have joined.").

**How it works** (7 sections): hero with a truck driving the route; the journey with a phone that changes screen as each step scrolls by; one scan, one receipt (what a scan records); when something goes wrong (sample report conversation and status tracker); "days since the pickup" checker for the 7-day rule; questions and answers in two columns; register banner.

**Contact** (5 sections): "Talk to us." hero with an office-open light and a sample reply; big rows for phone, WhatsApp, email and address; pick what your message is about (four picture cards that set the topic and give advice, e.g. registered residents report a missed pickup from their dashboard); the form (name, email, phone optional, topic, message) beside "What happens next"; map with opening hours. The open light only shows once the real hours are known.

**Also:** a friendly "page not found" page, `robots.txt`, `sitemap.xml`, a sharing picture and description for each page (WhatsApp/Facebook previews), and a privacy page (short, plain-English) linked from the footer and the register form.

## Goals / non-goals / anti-goals
- Goal: the four pages, register/log in/dashboard on swaswaste.com, live counters, contact form; works at 320 px with no sideways scroll; quick on a phone.
- Non-goal: a dashboard page for website messages (notifications + email for now); a blog or news; languages other than English.
- Anti-goal: any word about the pilot; any number SWAS hasn't reached; any face or brand in a picture; breaking the company email; a link to the collector or admin sites.

## Office details (from Innocent, 29 Nov 2026)
- Phone and WhatsApp: +234 702 551 5771
- Email: none shown on the website for now; contact messages go to the address set on the server at go-live
- Address: Garima Plaza, Arab Road, Kubwa, Abuja, Nigeria
- Hours: open 24 hours, 7 days a week
- Registering is free for now; anyone living anywhere in Abuja can register
- Details are kept for as long as the person is registered; deleted when they leave or ask
- AEPB: not mentioned on the website for now, no logo

## Still needed from Innocent
The office email to receive contact messages (set on the server at go-live). His own photos later; the AI and free pictures are used until then.

## Going live (only after Innocent says "publish")
Database copy and Hostinger snapshot → update the server (build site, move the dashboard, Caddy blocks for swaswaste.com, www and resident) → check with the server's address directly before DNS → Innocent changes the NairaHost `@` and `www` A records to 189.105.32.173 → certificates issue automatically → check the site, register a test household, check email still arrives at the company mailbox.
