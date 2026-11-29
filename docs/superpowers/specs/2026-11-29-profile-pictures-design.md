# Profile pictures — design (approved by Innocent, 29 Nov 2026)

## Why
Innocent asked, before the residents' branch is pushed: collectors, residents and admins can upload a profile picture, and resident and collector pictures show in the dashboard wherever their name appears. Faces make the dashboard easier to scan and help office staff recognise the people they deal with.

## Decisions (Innocent's)
- Pictures show for **all** office roles (Super admin, Operations, Viewer), not only Super admin.
- Built as approved: one new kind of photo, one lookup the dashboard loads once.

## Decisions (my calls, stated to Innocent and approved)
- Square crop, shrunk on the device before sending (512 × 512 JPEG, under 1 MB). A new picture replaces the old one.
- Each person can remove their own picture. A Super admin can remove anyone's.
- Anyone without a picture keeps today's initials circle.
- Resident pictures are personal data: "remove resident details" (erase) deletes them; the household export lists them; only signed-in people can see them.
- Viewers may upload/remove their own picture (it is not a change to the work data).

## Approaches considered
1. **Chosen — photos table + one lookup.** Add three photo kinds (`face_admin`, `face_collector`, `face_resident`) to the existing `photos` table. The dashboard loads `GET /api/pictures` once (a small map of person → photo id) and shows `/api/photos/:id`. No list query changes.
2. Picture column on every person table and in every list response: about 15 queries touched; slower and riskier.
3. Per-person picture URL fetched blindly: hundreds of 404s on every page.

## Goals / non-goals
- Goal: upload in all three apps; pictures next to collector and resident names across the real (pilot) dashboard pages and the top bar.
- Non-goal: the old demo pages under `apps/web/src/pages/` (mock data, not used by the pilot dashboard).
- Non-goal: offline queueing of picture uploads in the collector app (needs network; say so).
- Anti-goal: any real resident data on this PC; any picture visible without signing in.
