# Collector app: first screens and the daily start

Date: 29 Nov 2026. Approved mockup: `docs/mockups/collector-onboarding/index.html` (direction B). The other directions are in `index-three-directions.html` in the same folder.

## Why

Innocent wants collectors to look at something before they get into the app, not land straight on sign-in. New collectors should understand what the app does and how their account gets approved. Collectors coming back should get a short start-of-day moment.

## Goals

1. **First time** (nothing on the phone yet): four swipe pages, then the sign-up / log-in choice.
2. **Once a day**: the first time a collector opens the app each day (Abuja time), they see two swipe pages before anything else, even when already signed in. If they're signed out, the log-in page comes after the two pages. If they're signed in, the app comes after them.
3. The look is from Innocent's reference: a full photo, dark at the bottom, an orange line above the headline, and an orange round next button. **Type stays the SWAS style** (Urbanist, semibold headlines at the app's current sizes). No heavy 800-weight type.

## Not doing

- No change to how sign-up or log-in work (email, 6-digit code, office approval). The email and code pages keep their current look.
- No change to the screens after sign-in.
- No new server data. Everything comes from what the phone already holds.

## Anti-goals

- The two daily pages must never slow a collector down in the middle of a round. They show once a day, can be skipped with one tap, and never come back the same day.
- They must never block the app when there's no network.

## Approaches considered

- **A**: the reference screens as they are. Rejected: they only describe the app.
- **B** (chosen): the same look, with a small real piece of the app floating on each photo, plus an "How your account works" page.
- **C**: a road-and-truck progress bar. Not chosen. It could be added later as the progress indicator.
- **When the daily pages show:** "only before log-in" was rejected, because sessions last 30 days so collectors would rarely see them. "Every app open" was rejected because collectors open the app many times along a round. Chosen: **once a day**.

## Design

### First time: before signing up (replaces the current `Welcome` and `Start`)

Each page has a full photo, a dark green-black fade to `#07120c`, the SWAS Collector logo and "Skip" at the top, and a floating white card on the photo with a gentle up-down float. At the bottom: the orange line, the headline, a line of text, progress dots and the orange round next button. Swiping works in both directions.

| # | Orange line | Headline | Floating card |
|---|---|---|---|
| 1 | Built for your daily route | A cleaner street starts with you. | Next stop · 2 of 18 / Plot 14, Palm Close / Gate on the left · 300 m |
| 2 | One scan, done | Scan the bin. That's the record. | QR label with a moving orange scan line, "Pickup saved 07:42" |
| 3 | Works without network | No network? Keep going. | "3 pickups waiting · They'll send by themselves" |
| 4 | Before you start | How your account works | (no photo) Three numbered steps: sign up with your email; the office approves you; sign in with a code |

Page 5 is the sign-in choice: "Your next collection starts here." / "Let's get you ready for the day ahead.", an orange "Create an account" button, and an outlined "Log in" button.

The cards on pages 1–3 use sample content (they illustrate the app). "Skip" goes straight to page 5.

### Once a day: two pages

- **Page 1:** orange line "Welcome back". Headline "Good morning." / "Good afternoon." / "Good evening." (Abuja time).
  - Signed in: the headline adds the collector's first name ("Good morning, Musa."), and the card shows the real count from `todaysStops`: "18 stops today · 3 done". With no stops today, it says "No pickups on your round today".
  - Signed out: the headline asks "Ready for today's route?" and the card says "Your route is ready · Log in to see your stops".
- **Page 2:** orange line "Before you go". One reminder, rotating by the day of the year:
  - "Scan every bin" (even empty ones: it's your proof you came)
  - "Damaged label? Report it" (from the bin's page)
  - "Wear your vest" (so residents know you're SWAS)
  - "No network? Keep going" (pickups send later)
- **Then:** signed in, the app. Signed out, the "Welcome back." log-in page, with an orange "Log in" button and a small "New here? Create an account" link underneath. Both lead to the existing email page in the right mode.

"Skip" and the last next button both mark today as seen.

### Rules for what shows

- Phone key `swas.welcomed` (already there): if it's missing, show the first-time pages. Finishing or skipping them also counts as today's daily pages, so a new collector doesn't get both on day one.
- New phone key `swas.dailySeen` = today's Abuja date (`todayAbuja()`). If it isn't today, show the two daily pages. Storage that can't be read or written counts as "seen" so the app never loops.
- The daily pages show before both `SignedIn` and `AuthFlow` (decided in `main.tsx`).

### Photos

New photos in `apps/collector/public/onboarding/`, two sizes like the website (or one about 1080 px wide, under 200 KB each): an Abuja street, a collector in a green shirt and hi-vis vest, green bins with QR labels, a white-and-green truck. No text, no logos, no faces close up. Already made: `hero` (a collector scanning a bin's label at a gate, early morning). To make: a close-up of the scan, a collector at work on a street with no signal, and a second collector at a gate for the daily page. Each is listed in `CREDITS.md` as "AI-generated for SWAS". The photo on the "How your account works" page is optional; it has a plain night background.

### Motion

The card floats, the scan line moves, pages cross-fade with a slight zoom (as now), and the dots stretch on the current page. With reduced motion on, all of it stops.

## Left to the builder

Exact spacing, the dot and button sizes, and how the pages are split across files. Keep the current `Button` and `Logo` components where they fit. Keep the existing swipe code. Tests: the rules for what shows (first time, daily seen today, no storage, date change) and the greeting by hour.
