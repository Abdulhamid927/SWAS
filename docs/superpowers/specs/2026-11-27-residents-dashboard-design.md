# Residents' dashboard: design

Date: 27 Nov 2026. Product owner: Innocent (Urbanice Firm Ltd., for AEPB). Status: draft for approval.

## 1. Intent and the why

Residents become the office's **eyes on the ground**. Collectors aren't always perfect: some may skip a bin, fake a pickup, or behave badly. Things also happen between pickups: a bin gets damaged or stolen, a label is torn off, something goes wrong in the area. The resident is the one person who sees what really happens at their gate, so they need a way to tell AEPB **the moment it happens**, without waiting for the collector to come round. AEPB can then send someone to put it right.

Residents also get a proper account of their own (a real role, like admin and collector): their home, their pickups, their bins, their details and their requests. It must have room to grow, since more resident features will come later (payments, notices from AEPB, ratings).

What the office gets: feedback from the people who live there; reports that arrive straight away; disputes that catch pickups logged but not done; and requests in one queue.

## 2. Goals

1. Residents sign in with **email and a 6-digit code**. No passwords, no text-message costs. The code is sent through the Resend account SWAS already uses (free plan: 3,000 emails a month, 100 a day).
2. **Two ways in:**
   - **Registered by the team:** the team registers the household at the house, as now, and records the resident's email. The resident can sign in straight away.
   - **Self sign-up on the website, from anywhere** (no area restriction). An admin approves the sign-up, which creates the household and its labels, and the labels go to "To print and deliver".
3. A phone-first **residents' web dashboard**:
   - Home
   - Pickups
   - Reports
   - Requests
   - My details
4. **Reporting first:** reports reach the office instantly, can include a photo, and the office replies.
5. **Disputes:** a resident can say "this didn't happen" about any pickup logged at their bins, and the office sees a dispute against that collector's pickup.
6. **QR labels hold a web address** (`https://swaswaste.com/b/QR-0142`), so scanning a bin with any phone camera opens "Report a problem with this bin". The collector app keeps working.
7. Everything residents do shows in the office dashboard, Live activity and the audit log.

## 3. Non-goals (not in this project)

- No text-message (SMS) sign-in, and no WhatsApp.
- No direct messages between residents and collectors. Everything goes through the office.
- No payments or registration fees. That's a future idea (see DECISIONS, 27 Nov).
- No more than one account per household in this project. Extra household members come later.
- No landing page and no move to `swaswaste.com/resident`. Those come with the public website project; see §9 on addresses.
- No ratings or surveys yet.
- No "My week" section in the collector app yet (agreed for later).
- No separate collector dashboard. This was decided on 27 Nov: the collector app is the collectors' dashboard.

## 4. Anti-goals (would make this a failure even if it works)

- **A resident sees another household's details.** Every resident request must be limited, on the server, to the resident's own household.
- **Residents see a collector's surname or phone number.** They see first name and code only ("Amina (COL-004)").
- **Reporting is slow or hidden.** "Report a problem" must always be one tap from Home.
- **A resident's report or dispute changes a collector's record by itself.** Records are only changed by an admin decision, under the existing corrections rule (DECISIONS: synced records are never edited, and the audit keeps both versions).
- **Sign-in emails get flooded or abused.** Code requests must be rate-limited, as collector codes are.
- **Real resident data on Innocent's PC.** As always, the PC holds fictional sample data only.

## 5. Constraints

- **No money to spend:** free email (Resend), no SMS, no new paid services.
- **Existing stack:**
  - NestJS API with Postgres;
  - a migration list in `apps/api/src/schema.ts`;
  - the audit interceptor and `writeAudit`;
  - events (`addEvent`) and `recordSignIn` for sign-ins;
  - React, Vite and Tailwind apps in the pnpm workspace.
- **The residents' dashboard is its own web app,** `apps/resident`, built like `apps/collector` (same look: flat cards, canvas `#f1f3ef`, the Urbanist font, brand colours). Its interface is all-new: no admin-dashboard code is shipped to residents.
- **Phones first:** most residents will use cheap Android phones, often on weak data. Pages must be light and must work at 320 px width. On a computer they use the wider screen.
- **Privacy:** consent is recorded at sign-up or registration. Residents can ask for removal (the existing admin "remove resident details" flow).
- **Never edited directly:** collector pickup records (see anti-goals).
- **Publishing:** nothing goes live until Innocent says "publish", and the live database is backed up first.

## 6. Approaches considered

**A. A separate residents' web dashboard (chosen).**
- **What:** its own website, phone-first and installable to the home screen, served at its own address and sharing the same API.
- **Why chosen:**
  - it's built for residents;
  - no office code reaches residents' phones;
  - it can grow without touching the office dashboard.
- **Cost:** a third app, kept small by reusing the collector app's components and sign-in screens.

**B. Resident pages inside the admin dashboard website.**
- **Why rejected:**
  - every office page is built around desktop office work;
  - residents' phones would load the whole office app;
  - a mistake in who-sees-what would show residents office screens.

**C. Inside the collector app, with roles.**
- **Why rejected:** the collector app is an offline field tool. Mixing residents in makes both harder to use and to change.

Innocent picked A on 27 Nov 2026, once it was clear that A is a web dashboard (opened in any browser), not a store app.

## 7. What gets built

### 7.1 Resident accounts and sign-in

- **New resident accounts,** separate from today's `residents` rows, which hold consented name and phone. Each account has:
  - email (unique), name and phone;
  - its household (the property);
  - status: `pending` (signed up, waiting), `approved` or `rejected` (with a reason);
  - email-confirmed time, first sign-in, last seen.

  The builder decides the table shape. An account links to its household's `residents` row where there is one.
- **Sign-in:**
  - The resident types their email and gets a 6-digit code by email, exactly as collectors do (`login_codes` flow: 10-minute expiry, 5 tries, rate-limited requests).
  - Sessions use the existing `sessions` table with a new kind `resident`, and last 90 days.
  - Sign-in and sign-out are recorded with `recordSignIn` (extend it with `resident`, "the residents' dashboard").
- **Unknown email:** "We don't have that email. Sign up, or ask the office to add you." No code is sent.
- **Pending account:** they can confirm their email. They then see "Waiting for approval" and nothing else.
- **Rejected account:** they see the reason, and can sign up again with corrected details.

### 7.2 Way in 1: registered by the team

- "Add household" (dashboard) gets an optional **resident email** field, next to the existing consented name and phone. Giving an email creates an approved resident account for that household.
- The household page gets **"Resident account"**. It shows the email and status, with:
  - "Add email" / "Change email";
  - "Send sign-in instructions", which emails the resident how to sign in.
- **Email already used:** if an email already belongs to another account, the dashboard refuses: "That email is already used by another household."

### 7.3 Way in 2: self sign-up and approval

**Sign-up form** (residents' website, "Sign up"):
- name, email and phone;
- address: free text, plus district or area name;
- pin on a map, or "Use my location";
- bins: one or more, each with waste type and size (the same choices as the dashboard);
- an optional access note ("blue gate, ring the bell");
- a consent tick, with short consent text.

**After the form:**
- They confirm their email with the 6-digit code. The account becomes `pending`, and they see "Waiting for approval".
- **Office notice:** an event "New resident sign-up", plus a count on the Overview's Needs attention list.
- **New "Sign-ups" tab** on the dashboard's Review page. It shows each pending sign-up with its map pin, and nearby registered households (within the duplicate radius). Admin actions:
  - **Approve as a new household:** the admin sets collection days and collector (both may be left empty: "Not on a round"), and can edit the address, pin and bins first. This creates the household, its `residents` row (with consent from the sign-up), its bins and **a new label per bin**. The labels go to "To print and deliver" (the existing queue). The account becomes approved.
  - **Link to an existing household:** used when the household is already registered. No new labels. If that household already has an account, the admin can't link; they reject with a reason instead.
  - **Reject:** a reason is required.
- **Emails:** "You're approved. Your labels are on the way" (with a sign-in link), or "We couldn't approve your sign-up: [reason]".
- **Recording:** every decision goes in the audit log and Live activity.
- **No area check anywhere:** households outside every drawn area show as "Outside any area" (an existing filter).

### 7.4 Home

- **Header:** address, plus the resident's first name.
- **Next pickup:**
  - worked out from the household's collection days (Africa/Lagos);
  - if no days are set: "Not scheduled yet. The office will set your pickup days";
  - if today is a pickup day and today's pickup is logged, it shows "Collected today at 9:45".
- **Your collector:** first name and code ("Amina (COL-004)"), or "Not assigned yet".
- **Their bins:** waste type and size, each with its label state, in resident words:
  - waiting to print;
  - on the way;
  - on the bin / on the gate or wall.
- **A big "Report a problem" button.**
- **This month:** "11 of 12 pickups done", plus the last few pickups.

### 7.5 Pickups

- **History:** every due day for this household, newest first, back to registration (paged).
- **Each day shows** collected (time) / missed / couldn't collect (with the collector's reason) / not due yet. These come from the same logic the dashboard uses for missed pickups.
- **Time limit:** residents can dispute a pickup, or report a missed one, **up to 7 days back** (Innocent, 27 Nov). Older days show no button, and the server refuses them. Figures already given to AEPB therefore never change.
- **Per pickup:** "This didn't happen". It opens a short form (an optional note and an optional photo) and creates a **dispute**:
  - a resident report of kind "Disputed pickup", linked to the scan;
  - the scan's collector is attached automatically;
  - one dispute per scan.
- **Per missed day:** "Report missed pickup". This creates a "Missed pickup" report for that date.
- **Pickups by another collector:** disputes on pickups logged by someone other than the assigned collector attach to whoever logged them.

### 7.6 Reports

**Report types:**
- Missed pickup
- Full bin (before pickup day)
- Problem with the collector
- Bin damaged or stolen
- Label torn or missing
- Neighbour hiding bins or blocking collectors
- Illegal dumping
- Safety or something else in my area
- Disputed pickup (from Pickups only)

**Each report:**
- a type and a note;
- an optional photo, compressed on the phone to about 200 KB (the existing photos table and storage);
- an optional bin, chosen from their bins;
- location: the household, or "Use my location" for things nearby.

**Collector attached automatically:**
- **"Problem with the collector":** the household's assigned collector, or the one who last logged a pickup there if that was someone else. The resident never types a name.
- **Disputes:** the collector of the disputed scan.

**List and replies:**
- The resident's own reports are listed, newest first, each with a status: Open / We're on it / Resolved.
- Each report shows the office's replies in order.

**Office side:**
- Resident reports appear on the existing Reports page, marked "From a resident". There's a filter for collector vs resident reports.
- The admin can reply (the text goes to the resident), set "We're on it", and resolve with a note.
- Disputes are highlighted, and link to the scan and the collector. The office decides on a dispute with "Pickup confirmed" or "Pickup didn't happen".
  - **"Didn't happen":** the scan is marked through the existing corrections or audit mechanism, so it no longer counts as collected. The original is kept.
  - **The collector's page:** shows their number of upheld disputes.

The `reports` table today requires a collector. It needs:
- a reporter type, either collector or resident;
- a nullable collector;
- a resident account;
- the subject collector (whom a report is about);
- the linked scan;
- a status of open, in progress or resolved;
- the new types.

The builder decides the migration. Collector-app reports must keep working unchanged.

**All residents' reports go to the office. The office sends jobs to collectors** (Innocent, 27 Nov):
- No resident report goes to a collector's phone on its own. Collectors' work is collecting.
- **Sending a job:** on any resident report, the admin can press **"Send to a collector"** and pick the collector, usually the household's own. A "Full bin" report becomes an extra stop that day, for example.
- **What the collector sees:** the job in their app, with only what they need: the address, the bin, the job type and the office's instruction. They never see the resident's name, phone, or the resident's own words.
- **Closing a job:** the collector marks it "Done" (with an optional photo). The report stays open until the office checks it and resolves it.
- **What collectors never see:** disputes, "Problem with the collector" reports and anonymous bin-scan reports (with the caller's phone number). The office can't send these as jobs.
- **Who resolves resident reports:** only the office. Today the collector app downloads every open report and can resolve any of them, so the collector download and the sync "resolutions" must leave out resident reports (apart from jobs sent to that collector, which they can only mark Done).

**Who made a complaint is always shown to the office** (Innocent, 27 Nov):
- Every resident report and dispute shows the office **which resident made it**: their name, household address and a link to the household. Anonymous bin-scan reports show the caller's name and phone if given, otherwise "Anonymous".
- **On the collector's page:** complaints about that collector are listed with the resident's name and household on each one, so the office can tell they came from a resident, not the collector.
- **Scorecard figures:** resident reports never count as reports the collector filed. Upheld disputes and resident complaints are their own figures: "Upheld disputes" and "Resident complaints".
- **The contractor scorecard download** (sent outside AEPB) gives these as counts only, without residents' names (Claude's call, to protect residents' privacy).

### 7.7 Requests (stage 2)

**Request types:**
- change pickup days (the resident picks days);
- a new label (reason: lost, torn, damaged);
- an extra bin, or a bigger bin (type and size).

**Each request:**
- has a status: pending / approved / rejected, with the admin's note;
- is listed on the resident's Requests page.

**Office side:** a new "Requests" tab on the Review page.
- **Approving a day change** sets the household's days.
- **Approving a new label** replaces the bin's label with a new one (the existing "Replace label" flow). The new label goes to "To print and deliver".
- **Approving an extra bin** adds the bin with a new label.
- **Every decision** goes in the audit log and is emailed to the resident.

### 7.8 My details (stage 2)

- Shows what SWAS holds: name, phone, email, address, pin, bins, consent date, and how they were registered.
- **"Ask us to remove my details":** creates a request that an admin handles with the existing "remove resident details" action. On removal, the resident account is closed and signed out.
- **Phone and access note:** the resident can change them. The change is logged in the audit.
- **Address and pin:** changes go through a request, because an address change affects rounds.

### 7.9 QR labels become web addresses (stage 1, before pilot labels are printed)

- **What the QR holds:** printed labels' QR codes hold `https://swaswaste.com/b/<code>`. The printed text on the label is unchanged.
- **The collector app:** already reads any text containing `QR-NNNN` (`parseLabel`), so it keeps working. Add a test that proves it.
- **`swaswaste.com/b/<code>` today:**
  - swaswaste.com is the company website on NairaHost, so until the landing page project moves the domain, `/b/` must forward to the residents' site's bin page;
  - preferred: a redirect on NairaHost from `/b/*` to `https://resident.swaswaste.com/b/*`;
  - the builder confirms what NairaHost allows. If it can't redirect, use `https://resident.swaswaste.com/b/<code>` in the QR for now and note it. This is the one point where the domain shapes labels; see §9.
- **The bin page** (no sign-in needed):
  - shows only "Bin label QR-0142" and the area name. No address or names are shown to strangers;
  - offers "Report a problem with this bin": a type, a note, an optional photo, and an optional name and phone so the office can call back;
  - a signed-in resident whose household owns the bin gets their normal report form instead;
  - an unknown or retired label says so;
  - anonymous reports are rate-limited and marked "Anonymous, from bin scan" on the dashboard.
- **Existing labels** (with code-only QR) keep working with the collector app. The office can reprint them.

### 7.10 Office dashboard additions (summary)

- Review → Sign-ups (stage 1) and Requests (stage 2).
- Reports: resident reports, replies, statuses, disputes.
- Household page: Resident account card.
- Collector page: upheld disputes count.
- Overview, Needs attention:
  - new sign-ups waiting;
  - open resident reports (counted with the existing open reports, or as their own item; builder's call);
  - disputes waiting.
- Live activity / events: sign-ups, resident reports, disputes, requests, approvals, and resident sign-ins (sign-ins don't count as unread).
- Audit log: every resident action and every admin decision about residents.

### 7.11 Emails (stage 2, except sign-in codes and approval or rejection, which are stage 1)

- **Sent to residents:**
  - sign-in code;
  - approved / rejected;
  - office replied to your report;
  - report resolved;
  - request decided.
- **Format:** plain, short emails from `codes@swaswaste.com` (or a `no-reply@` on the same verified domain).
- **Stopping them:** residents can turn off non-essential emails in My details.

## 8. Stages

**Stage 1:**
- accounts and sign-in;
- both ways in, including self sign-up and approval;
- Home;
- Pickups with disputes;
- Reports with office replies;
- the QR web address and bin page;
- office additions for those;
- emails for codes and approval decisions.

**Stage 2:**
- Requests;
- My details, with changes and removal;
- emails on replies and decisions;
- turning emails off.

Each stage is planned, built, reviewed and published separately.

## 9. Addresses

- **For now:** `https://resident.swaswaste.com`, on the VPS like the other apps. Someone with access to the NairaHost DNS adds an A record for `resident` pointing to the VPS (189.105.32.173), and Caddy gets a site block for it. Innocent or the domain owner does the DNS step; the builder writes the exact record.
- **Later (landing page project):** `swaswaste.com/resident`, with the old address forwarding to it, alongside `/admin` and `/collector`.

## 10. Decided by Innocent

- Residents get a full dashboard and their own role, not report-only access (27 Nov).
- Sign-in is by email code, because SMS costs money (27 Nov).
- Self sign-up from the website, approved by an admin, followed by labels made and delivered. The team can also register residents at the house (27 Nov).
- No area limit: anyone, anywhere can sign up. The field team works mostly in Garki (27 Nov).
- Residents see the collector's first name and code (27 Nov).
- Approach A: a separate residents' web dashboard (27 Nov).
- All residents' reports go to the office. The office can send a job to a collector; collectors never get reports directly (27 Nov).
- Disputes and missed-pickup reports go back 7 days at most (27 Nov).
- The office always sees which resident made a complaint, with name and household (27 Nov).
- No separate collector dashboard; "My week" in the collector app comes later (27 Nov).

## 11. My calls (Claude's), for Innocent to check

- Messages go through the office, never directly between resident and collector. This protects collectors' numbers and keeps them working.
- Disputes never change a collector's record automatically. An admin decides.
- A collector marks a job Done; the office resolves the report.
- The contractor scorecard download shows complaint counts without residents' names.
- Sessions last 90 days.
- The bin page shows strangers no address or names.
- Two stages, with reporting and sign-up first.
- One account per household for now.

## 12. Left to the builder

- Table and column design, migration numbering, endpoint names.
- Component structure of `apps/resident`, and how much is shared with `apps/collector` (copying is fine).
- How the next pickup and history are worked out, using the dashboard's existing missed-pickup logic.
- Rate-limit numbers for anonymous bin reports.
- Exact copy for emails and screens, in the project's plain style.
- Whether open resident reports join the existing "Open reports" count or get their own Needs-attention item.
