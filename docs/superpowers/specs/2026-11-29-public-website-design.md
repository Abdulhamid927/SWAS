# Public website at swaswaste.com — design (for Innocent's approval, 29 Nov 2026)

## Why
swaswaste.com today is an old NairaHost test site ("Clean Abuja") with no real data. Innocent wants one proper public website that explains SWAS to anyone curious, and lets residents register and log in in the same place. It should look like a polished, image-rich modern site (references: Everfield "pinging" body, AgriNova / PeaceCraft / SK Builders heroes), not a template.

## Decisions (Innocent's)
- Four pages: **Home, About, How it works, Contact**. Home and About have at least 6 sections each; each page tells a story: problem → steps → solution → impact.
- **Only residents** register and log in on the website. Collectors and admins are not linked or mentioned as logins (collect.swaswaste.com and admin.swaswaste.com stay as they are).
- The residents' dashboard moves into swaswaste.com: **/register**, **/login**, **/home** (plus /pickups and /reports). resident.swaswaste.com forwards there.
- **No mention of the pilot** anywhere on the website.
- **Live counters**, each hidden until it reaches its level, then showing the real number with a count-up when it scrolls into view: households registered ≥ 500; pickups recorded ≥ 10,000; reports answered ≥ 200; verified at the gate (scan + location) shown once ≥ 1,000 pickups exist and only if ≥ 90%; average time to an office reply shown once ≥ 100 reports exist and only if under 24 h. Until then, that spot shows a confident true line (no invented numbers).
- Design: the approved Home mockup `docs/mockups/home-v2/index.html` (hero A, full-frame photo; image cards with short captions underneath; brand colours and Urbanist font).
- Hero image: the AI-generated "collector scanning a bin in a clean estate" (`docs/mockups/home-v2/hero.jpg`).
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

**Header (all pages):** logo, Home / About / How it works / Contact, "Log in", "Register" button. On a phone: a menu button. If the visitor is signed in, "Log in" becomes "My dashboard".

**Footer (all pages):** short description, page links, Register / Log in / Privacy, office contact details, © line, big SWAS wordmark.

**Home** (as the approved mockup): full-frame hero; "What SWAS is" (Known / Labelled / Answered); "The bin nobody came for" (a week in five photos); Abuja by the numbers (sourced facts with count-up); "One label changes everything"; Four steps; "Your waste, in your pocket" (dashboard); Report a problem (sideways photo cards); One pickup, three views; Impact (live counters or confident lines); moving strip; final register banner.

**About** (7 sections): hero ("Why SWAS exists", full-frame photo); the story (Abuja's waste problem in plain words, with a photo pair); what we believe (three principles as photo cards: every home counts / proof, not promises / every problem answered); who is behind SWAS (Urbanice Firm Ltd., working with AEPB, only if AEPB agrees to be named; otherwise "with the Abuja authorities" wording is left out); how we protect your details (privacy cards: collectors never see your name or phone, you can ask for your details to be removed, etc.); impact (same live counters); register banner.

**How it works** (7 sections): hero; the four steps in depth (each with a large picture and what you do / what we do); the bin label explained (what a scan records: code, place, time); when something goes wrong (report → office reply → fixed, as a timeline); disagreeing with a pickup within 7 days; questions and answers (accordion); register banner.

**Contact** (5 sections): hero with the main ways to reach the office (phone/WhatsApp, email, office address, opening hours as cards); contact form (name, email, phone optional, topic: register help / missed pickup / my bin / something else, message); where to find us (a map of the office); short questions and answers ("I already registered, how do I log in?"); register banner.

**Also:** a friendly "page not found" page, `robots.txt`, `sitemap.xml`, a sharing picture and description for each page (WhatsApp/Facebook previews), and a privacy page (short, plain-English) linked from the footer and the register form.

## Goals / non-goals / anti-goals
- Goal: the four pages, register/log in/dashboard on swaswaste.com, live counters, contact form; works at 320 px with no sideways scroll; quick on a phone.
- Non-goal: a dashboard page for website messages (notifications + email for now); a blog or news; languages other than English.
- Anti-goal: any word about the pilot; any number SWAS hasn't reached; any face or brand in a picture; breaking the company email; a link to the collector or admin sites.

## Still needed from Innocent before going live (placeholders until then)
Office phone/WhatsApp, office email (also where contact messages go), office address and hours; is registering free; which areas can register; may we name AEPB and use its logo; any of his own photos.

## Going live (only after Innocent says "publish")
Database copy and Hostinger snapshot → update the server (build site, move the dashboard, Caddy blocks for swaswaste.com, www and resident) → check with the server's address directly before DNS → Innocent changes the NairaHost `@` and `www` A records to 189.105.32.173 → certificates issue automatically → check the site, register a test household, check email still arrives at the company mailbox.
