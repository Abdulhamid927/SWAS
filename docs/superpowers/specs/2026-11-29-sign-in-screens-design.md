# Sign-in screens in the website's style (design)

**Approved by Innocent, 29 Nov 2026**, from the clickable mockup `docs/mockups/sign-in/index.html` ("Yes, build them").

## Why
The public website (swaswaste.com) now has a clear look: large photos, a two-tone heading, flat white fields on a light background, an orange main button and one floating white "notification" card. The admin sign-in and the residents' sign-in/sign-up still looked like the older dashboard. Innocent wants them to feel like the same product: minimal, with beautiful pictures.

## What gets built
- **Residents (`apps/resident`)**, four screens on one shared layout:
  - Sign in (email) → Code (6 digits) → signed in, or Waiting if not yet approved.
  - Sign up in **three steps** (about you → your home with the map pin → your bins and consent) → Code → Waiting.
  - Waiting: a three-step tracker (account created ✓, the office checks your address, you get an email).
- **Admin (`apps/web`)**: Sign in and Set password, in the dark "night" version of the same layout.

## The layout (all screens)
- **Computer (1024 px and wider):** the form on the left on the canvas colour (`#f1f3ef`; admin: night `#07120c`), a full-height rounded photo on the right (sticky) with a caption and one floating white card. The photo eases from 107 % to 100 % when the screen opens; the card slides in; the tick draws itself.
- **Phones and tablets:** the photo on top (about 38 % of the screen, smaller on short phones), the form slides up over it as a rounded sheet. The logo sits on the photo.
- Heading: big, tight, two-tone ("Welcome back." / grey "See every pickup.").
- Fields: flat white, no border line; a thin green line while typing; red when wrong.
- Main button: orange pill. Reduced motion respected.

| Screen | Photo | Card |
|---|---|---|
| Resident sign in | porch (phone with green tick) | "Bin SW-0412 collected" |
| Code | scan | "Your SWAS sign-in code", pulsing |
| Sign up 1 | gate | "You, your home, your bins" |
| Sign up 2 | estate | "Pinned at your gate" |
| Sign up 3 | label | "SW-0412, its own code" |
| Waiting | office | "Checking your home", pulsing |
| Admin sign in | truck | today's rounds (no numbers, see rulings) |
| Set password | office | "Only you know it" |

## Must not change
Every field, check, error message, API call and step of today's flows: one hidden input drawn as six boxes for the code (so phones can paste and auto-fill), "keep me signed in" (7 days), lock-out countdown, signed-out and password-saved notes, the set-password link checks, the real map (`PinMap`) and "Use my location".

## Approaches considered
1. **Shared layout component per app** (chosen): one `AuthFrame` (residents) and a new `AuthLayout` (admin) that take the photo, card, caption and form. Screens keep their logic; only their markup changes.
2. Copy the mockup's HTML/CSS into each app: fastest, but duplicates the website's CSS in a third style system and fights Tailwind.
3. Make the sign-in screens part of the public website (`apps/site`): one design system, but splits each app's sign-in from its own code and session handling. Rejected.

## Rulings (my calls)
- **Consent wording** without AEPB, as shown in the approved mockup: "I agree that SWAS may keep my name, phone, email and address to run waste collection at my home. I can ask for them to be removed at any time." Cost if wrong: one line in `SignUp.tsx`.
- **Admin card shows no numbers.** The sign-in page can't read the dashboard's data before sign-in, and invented numbers on the office's own login would mislead staff. The card says "Today's rounds" with a small decorative bar chart and "Live from the collectors' phones". Cost: none; numbers can be added later from a public endpoint.
- **Admin greeting** follows the time of day on the computer ("Good morning / afternoon / evening").
- **AEPB and "pilot"** words leave the admin sign-in, like the website.
- **Pictures** are the website's own (same credits, `apps/site/public/images/CREDITS.md`), copied into each app's `public/auth/` in two sizes; no more Unsplash link.

## Left to the builder
Exact spacing and breakpoints, icon choices (lucide), how the sign-up step state is kept (one form, three parts), test names.
