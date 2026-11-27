# Labels made at registration, printed and delivered later

Date: 27 Nov 2026. Status: waiting for Innocent's approval. Nothing is built yet.

## Why

For the pilot, the Urbanice team visits each household in person to register it. Labels are not printed on site. The plan is:

1. At the house, register the household. The system makes a QR code for each bin there and then.
2. Back in the office (usually the next day), print the labels with the address on them and laminate them.
3. Deliver them free. Either the resident puts them up, or a team member goes back and puts them on.
4. A label goes on the bin. If the bin isn't suitable, it goes on the property instead (the gate or a wall).

Labels are now printed away from the house and arrive later, so two risks need covering:
- a household can be forgotten between registration and delivery;
- a label can end up on the wrong bin.

The design follows each label from the moment it's made until it's up, and shows the office who is still waiting.

## Goals

- Making the labels is part of "Add household", with no separate step to make a batch first.
- The office can see a list of households whose labels still need printing or delivering, and can print them as a batch.
- Each printed label shows the address and the bin, so whoever puts it up gets it on the right bin.
- The system records delivery, and whether the label went on the bin or on the property.
- The first scan double-checks that the label is on the right bin.
- Pickups in the few days before a label arrives can still be recorded.

## Non-goals (for now)

- **Registration fees or payment.** These are a future way to raise money, not part of the pilot.
- Printing on site, or using a portable printer.
- One label per household. It stays one label per bin, even when both labels go on the gate.
- A resident card, or an SMS with their details.
- A registration screen in the collector phone app. Field registration uses the dashboard's "Add household" form, opened on a phone.

## Anti-goals (would make this a failure even if it works)

- **Putting the address inside the QR code.** The code stays a plain number (`QR-0142`). Anyone with a phone can read what's inside a QR code, and addresses get corrected. The address is only printed as text next to the code.
- Letting a household drop out of sight because its label was never printed or delivered.
- Making the current flow worse: the "make a batch of blank labels, then put one on a bin" flow keeps working exactly as it does now.

## Constraints

- On site, the dashboard needs mobile data. The form doesn't work offline.
- Only fictional sample data on the dev PC.
- Nothing goes live until Innocent says "publish". Back up the live database before updating the server.
- Follow the existing code style (no semicolons, single quotes, long lines), and add one numbered migration in `schema.ts`.

## Approaches considered

- **A. The full journey (chosen).** Labels are made in "Add household", and a "Labels to print" list feeds a print sheet showing the address. The label is marked printed, then marked delivered with where it was put. The first scan asks for confirmation. This is the most work, but it covers the gap between registration and delivery, which is where things get lost.
- **B. Just the printing.** Make labels in "Add household" and add the address to the print sheet. Quicker, but nothing shows whose labels haven't gone out, and some would be missed.
- **C. One label per household.** Fewer labels to laminate, but the collector would have to pick the bins after every scan and the records would need reworking. Rejected for the pilot.

Innocent chose **A**.

## The design

### Stages of a label

Each label made this way goes through these stages:

| Stage | How it's known |
|---|---|
| Made | linked to its bin when the household is added (`state = 'linked'`, `printed_count = 0`) |
| Printed | `printed_count > 0` |
| Delivered | `delivered_at` is set, together with `placed_on` |
| Up and working | the bin has its first scan |

The dashboard shows the stage wherever a label appears. Example chips: "Waiting to print", "Printed, not delivered", "Delivered, waiting for first scan", "Working".

### 1. Add household (dashboard, used on a phone at the house)

- Each bin's label picker gets a new first choice, **"Make a new label for this bin"**, selected by default. The existing choices stay: pick an unused label, or no label.
- On save, the server makes the code (the same `QR-` numbering as today's batches), links it to the bin, and sets `linked_at`. All of this happens in the same transaction as the household.
- **Location:** if "Use my location" was used and the accuracy is 50 m or better, the bins are created with `gps_locked_at = now()`. The team stood at the house, so the "first scan sets the spot" step isn't needed. If the household was placed by dropping a pin on the map, it stays unlocked, as it is now.
- After saving, the confirmation message says something like "2 labels made. They're in Labels to print."
- If the team picks an existing (pre-printed) label instead, it's assumed to be stuck on there and then: it's marked delivered straight away, on the bin.
- **Replacing a lost or torn label** (the existing "Replace label" dialog) also gets "Make a new label". The new label then goes through the same stages: waiting to print, then delivered.

### 2. Labels to print (office)

- The QR labels page gets a new view, **"To print and deliver"**, which opens by default whenever anything is waiting.
- It groups labels by household. Each row shows the address, area, date registered, its bins with their codes, and the stage.
- Filters: Waiting to print / Printed, not delivered / All.
- Tick households, then **Print**. This opens the print sheet for those labels, and they're marked printed as today's flow does (`POST /qr/printed`).
- The page heading shows the counts, e.g. "6 households waiting to print, 4 printed and waiting to be delivered".

### 3. The personalised print sheet

- It keeps today's 63 × 68 mm label, 12 to an A4 sheet, so a whole sheet can go in an A4 laminating pouch and be cut up afterwards.
- A label made for a household shows:
  - the address (large, up to 2 lines, then cut off with "…");
  - the area;
  - the QR code;
  - the waste type and size, e.g. "General 240 L";
  - the code (`QR-0142`);
  - "SWAS · AEPB pilot".
- Blank batch labels (with no household) print exactly as they do today.
- Labels are sorted by household, then by bin, so one house's labels sit next to each other on the sheet.

### 4. Marking labels delivered

- On the household page's Bins card, and in the "To print and deliver" list, there's a **"Mark delivered"** action.
- A dialog lists the household's printed labels. For each one, you choose where it went: **On the bin** or **On the gate or wall**. The default is On the bin. The delivery date defaults to today.
- When you save, each label's `delivered_at`, `placed_on` and `delivered_by` are set.
- Bulk option: in the list, tick several households and choose "Mark delivered". Every label is marked "On the bin", and individual ones can be changed later on the household page.
- The label's page and the household page show "Delivered 28 Nov · on the gate". In the collector app, the stop's details show "Label on the gate or wall" so a new collector knows where to look.

### 5. Collector app: first-scan check

- When a collector scans a label whose bin has never been scanned, the app shows the household and bin before logging: "This label is for 12 Aminu Kano Cres, General 240 L. Is this that bin?"
  - **Yes, log it**: the pickup is logged as normal.
  - **No, wrong bin**: no pickup is logged. A "wrong label" note goes to the office. It appears in the Overview's "needs attention" list and on the label's page, so the office can swap the label.
- After the first good scan, scans of that label go straight to the normal result, as they do today.
- The app's version number is raised.

### 6. Pickups before the label arrives

- A stop in the collector app whose bin's label isn't delivered yet gets an extra button: **"Log without label (label not up yet)"**.
- It saves a scan with `result = 'unverified'` and the reason "Label not up yet". The distance is still worked out against the household's location, so there's no change to the database's scan table.
- The button disappears once the label is marked delivered.

### 7. Records and help

- New audit entries:
  - "Made label QR-0142 for bin … at 12 Aminu Kano Cres" (or one entry for each household added);
  - "Marked N labels delivered at …";
  - "Wrong label reported on QR-0142".
  - Like every audit entry, these never include resident names.
- In Overview, "needs attention" counts households whose labels were printed more than 3 days ago but not delivered, plus any "wrong label" reports.
- Help guides:
  - update "Add a household from the office": it's now also used at the house, and labels are made automatically;
  - new guide "Print, laminate and deliver labels";
  - update the collector help about the first-scan question.
- Update the handbook's list of what's built.

### Database (migration 10)

- `qr_codes.delivered_at timestamptz`
- `qr_codes.placed_on text check (placed_on in ('bin', 'property'))`
- `qr_codes.delivered_by uuid` (the admin who marked it)
- Existing labels that are already on a bin get `delivered_at = linked_at` and `placed_on = 'bin'`, so they don't show up as waiting.

### API

- `POST /api/households`: each bin's `qrCode` can be a code, absent (no label), or `'new'` (make one). The response lists the codes it made.
- `GET /api/qr/queue`: households with labels waiting to print or waiting to be delivered, together with their bins and labels.
- `POST /api/qr/delivered` with `{ labels: [{ code, placedOn }], deliveredAt? }`
- `GET /qr` and `GET /qr/:id` add `delivered_at`, `placed_on`, the delivering admin's name, the address and the bin type and size (for the print sheet).
- The collector bootstrap adds, for each bin: `label_delivered` (true or false), `placed_on`, and `first_scan_done` (true or false).
- Collector sync takes a "wrong label" note: either the existing `reports` table with a new kind, or an event. The builder picks one and records it in DECISIONS.md.

## Calls I made (Innocent, please check)

1. Keep today's 63 × 68 mm label and laminate whole A4 sheets, so no new label size or paper is needed.
2. "Make a new label" is the default for each bin in "Add household".
3. A bin registered with a good phone location is locked at once, with no first-scan lock needed.
4. "Needs attention" flags a household once its labels have been printed and undelivered for **3 days**.
5. Pickups before delivery are logged as "unverified", with the reason "Label not up yet".
6. A pre-printed label picked during "Add household" counts as delivered at once, on the bin.
7. "Replace label" can also make a new label, which then waits to be printed and delivered like the others.

## Left to the builder

- The exact look of the new list, the dialogs and the label layout, following the existing dashboard style.
- Where "wrong label" notes are stored (see API).
- Tests: add to `api.test.ts`. Cover making labels in "Add household", the queue, marking delivered, migration backfill, the location lock rule, and wrong-label notes.
