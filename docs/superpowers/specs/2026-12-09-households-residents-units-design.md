# Households, residents and units: design

Agreed with Innocent, 8 to 9 December 2026. Status: **approved by Innocent on 9 Dec 2026**. Plan: `docs/superpowers/plans/2026-12-09-households-residents-units.md`. Nothing built yet.

This is part 4 (and part 3) of a set of four changes Innocent asked for on 8 Dec 2026. The other two are separate and small:
- Part 1: remove every "back to home page" arrow from the sign-in and sign-up screens (and "← swaswaste.com" in the residents' dashboard menu).
- Part 2: a friendlier screen after a resident signs up and confirms their email (thank you, the office is checking, we'll email you, then the dashboard opens). Design shown to Innocent before building.

## Why

SWAS treats every sign-up as one household with one person, but real places are not like that:

- **A small estate or compound with one owner.** Several houses or flats, one owner, one big shared bin. Everyone in the units puts their rubbish in that bin and the collector empties it on pickup days. Only the owner deals with SWAS.
- **A big estate.** Many residents share one estate address, but a single bin is not enough, so each resident needs their own bin and their own sign-up.

Innocent also wants "household" and "resident" to be different things: a household is not a resident, so registering one should not ask for "resident" details.

## What success looks like

- Anyone registering (on the website, at the office, or with a collector in the field) first picks **Household** or **Resident**.
- A household owner can list as many units (Flat A, Unit B, House C...) as they like from a **Units** page in their dashboard. Residents never see that page.
- Residents of a big estate can each sign up with the same estate address and get their own bin, without the office being told they are duplicates. The office can still see who shares an address.

## Goals

1. Two account types, chosen at registration: **Household** and **Resident**.
2. Units under a household: a label and a person's name, with consent, as many as the owner wants.
3. Big-estate residents sign up on their own with the shared address and get their own bins.
4. The office "Add household" form, the collector app and the website sign-up all use the same two types. The office form's optional "resident" section goes; the type choice replaces it.

## Non-goals

- Units do not get their own sign-in, bins, labels, pickups or reports. (A report from the owner can mention a unit in its text, as today.)
- No "estate" record that residents pick from a list (option B, turned down: someone would have to register each estate first).
- No change to billing (SWAS has none), to the public website counters, or to how pickups are scanned.

## Anti-goals (would count as failure even if it works)

- The word "resident" meaning two things in the office dashboard (an account type and a person in a unit). Units are always called **units**.
- Saving a unit's person's name without their consent being recorded.
- An old copy of the collector app on a phone in the field breaking, or losing households it registered offline, because the server changed.

## Approaches considered

**How units are stored** (Innocent picked the first):
- **A new units list, one per household** (picked). Clean and matches exactly what was asked; "resident" keeps one meaning.
- Reuse the existing `residents` table with a unit label added. Would reuse the office's Residents page, export and erase, but makes "resident" mean two things.

**How big-estate residents share an address** (Innocent picked the first):
- **Each resident signs up alone with the same address** (picked). Works on day one, needs nobody to set the estate up first.
- Register the estate once and let residents pick it from a list. Exact grouping, but needs a new kind of account and an extra setup step.

## The design

### Two kinds of registration

Every registered place (`properties` row) gets a **kind**:

| Kind | Who | Bins | Units page | Duplicate warning |
|---|---|---|---|---|
| **Household** | the owner of a house, compound or small estate | shared by everyone in it (one or more) | yes | as today |
| **Resident** | one person on a big estate that shares one address | their own | no | not raised for a resident (see "Sharing an address") |

Every place that exists today becomes a **Household** (the default), so nothing already registered changes.

The person attached to the place keeps being stored where it is today (the `residents` table: name, phone, consent; and `resident_accounts` for a sign-in). The screens call that person **Owner** on a household and **Resident** on a resident. No data moves.

A **Resident** also gives **their house or flat** on the estate (for example "Block C, Flat 4"), required, so the collector can find their bin. It shows next to the address everywhere the address shows ("Flat 4 · Sunrise Estate, Lokogoma").

### Units

A household's list of units. Each unit has:
- **Label** (required): "Flat A", "Unit 2", "House C". Unique within the household, ignoring capitals.
- **Name** (required): the person living there.
- **Consent**: the owner ticks "This person agreed to be listed on SWAS" when adding. Stored with the time and who added it.

Units have nothing else: no bins, no sign-in, no pickups. All units share the household's bins.

Who can change units:
- **The owner**, from the **Units** page in their dashboard: add, rename, change the name, remove. As many as they like.
- **The office**, from the household's page in the dashboard: see the list, add, edit, remove, and **erase a unit's name on request** (the label stays, the name is removed, same as erasing a person today). The office also needs this for households that have no sign-in.

Units are included in the household's data export, and removing or erasing is recorded in the audit log like other personal data.

### Registration screens

**Website sign-up (residents' dashboard app):** a new first screen before today's three steps:

```
How are you registering?

( ) A household
    You own the home, or run a compound or small estate.
    Everyone there shares your bins. You can add flats or units later.

( ) A resident on an estate
    You live on an estate that shares one address.
    You get your own bin.
```

Then the existing three steps, with small wording changes:
- Household: step 1 says "The owner's details".
- Resident: step 2 asks for the estate's address and pin plus **"Your house or flat on the estate"** (required).

**Office "Add household" form (admin dashboard):** the same choice at the top. The optional "Add a resident" section is removed. Instead:
- Household: **Owner** name, phone, consent, and an optional email to give them a sign-in (same fields as today's optional section, now part of the household and labelled Owner).
- Resident: **Resident** name, phone, consent, house or flat, optional email.
The page title and menu stay "Households" (the list shows both kinds, with a small Household / Resident tag and a filter).

**Collector app:** the current collector app (0.9.0) has no screen for registering households, so it needs no change. The server's sync API still accepts household registrations from old copies of the app; those never send a kind and are treated as Household. (Corrected 9 Dec 2026 while planning: the first draft assumed collectors register in the field.)

### The residents' dashboard

- `GET /res/me` returns the kind.
- **Household:** a **Units** item in the menu (desktop sidebar and phone menu). The page lists units with "Add a unit", and each unit can be edited or removed. An empty list shows a short line on what units are for and the add button.
- **Resident:** no Units item; the page is not reachable (a direct link goes to Home).
- Home shows the place as "Sunrise Estate, Lokogoma" for a household and "Flat 4 · Sunrise Estate, Lokogoma" for a resident.

### Office approval of sign-ups

- The review queue shows the kind on each sign-up.
- **Household sign-ups:** exactly as today (approve as a new household, or link to an existing household that has no account).
- **Resident sign-ups:** always approved as a new place with their own bins and labels. No "link to existing household", since a resident always has their own bin. The card shows "N other residents at this address" (see below) so the office can sanity-check.

### Sharing an address (big estates)

Today, a new place within `duplicateRadiusM` of another one is flagged as a possible duplicate. With this change:
- A new **Resident** is never flagged, and a new place is never flagged *because of* a nearby Resident. Households near households are flagged as today.
- On a resident's page in the office dashboard: **"Others at this address"**, meaning every live place (residents and households) within the same radius, each with its house or flat, so the office sees the whole estate. Grouping is by the map pin, not the typed address, so different spellings of the address still group together.

### Data changes (one new migration at the end of `apps/api/src/schema.ts`)

- `properties.kind text not null default 'household' check (kind in ('household', 'resident'))`
- `properties.unit text`: the resident's house or flat; required by the API when kind is resident, empty for households.
- New table `units`: `id`, `property_id` (references properties), `label`, `full_name`, `consent_at`, `added_by_resident` / `added_by_admin`, `created_at`, `updated_at`, `removed_at`, `erased_at`, `erased_by`; unique live label per household (lower-cased).
- `resident_accounts.signup` (json) carries `kind` and `unit` from the sign-up form; the approval copies them onto the new place.

### API changes (in outline)

- Sign-up body, office new-household body and collector sync body accept `kind` (default household) and `unit` (required for resident).
- `createHousehold` and the sync handler set `kind` / `unit` and skip the duplicate check for residents.
- Residents' API: `GET/POST/PATCH/DELETE /res/units` for the signed-in owner, refused (403) for a resident account.
- Office API: units on `GET /api/households/:id`, plus add, edit, remove and erase-name endpoints, all audit-logged.
- `GET /api/households` returns kind and unit for the list filter and tag.

## Constraints

- Migrations are append-only; never edit a shipped one.
- The collector app works offline and phones may run an old version for days: the sync API must keep accepting payloads without `kind`.
- Personal data rules stay: consent before saving a name, export and erase on request, audit log, no real resident data on a personal PC.
- Sample data only in anything shown publicly; no AEPB name; no em dashes in copy.
- Keep tests and builds green; deploy with a database copy first, as usual.

## Left to the builder

- Exact screen layouts, following the existing residents' dashboard and admin styles (show the Units page and the "How are you registering?" screen to Innocent before building them).
- Endpoint names and validation details beyond the outline above.
- Whether "Others at this address" is a card on the place's page or a filter on the list (pick the clearer one).
- Letting the office switch a place between Household and Resident later, for when someone picked the wrong one (switching to Resident needs a house or flat, and is refused while the household has units).

## Calls made by Claude, to check

1. Units need a recorded consent tick from the owner (from the existing rule that nobody's details are saved without consent).
2. The office can add, edit, remove and erase units too, not only the owner.
3. A resident must give their house or flat on the estate.
4. The office's add form keeps an Owner section (name, phone, consent, optional email) for households, replacing the old optional resident section.
5. ~~The collector app gets the same Household / Resident choice.~~ Not needed: the collector app has no registration screen (see Collector app above).
6. Duplicate warnings are switched off for residents and grouping is by map pin.
7. Existing places all become Households.
