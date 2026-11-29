# Collector first screens and daily start: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the collector app's welcome slides with direction B, and add the two once-a-day pages shown before the app or the log-in page.

**Architecture:** Pure rules live in `apps/collector/src/daily.ts` (tested with `node --test`). The screens live in `screens/Onboarding.tsx` (first time) and `screens/Daily.tsx` (once a day plus "Welcome back"), with one shared `PhotoPage` shell. `main.tsx` shows the daily pages before `SignedIn` or `AuthFlow`.

**Tech Stack:** React 19, Tailwind v4, lucide-react, Vite PWA (`apps/collector`).

**Spec:** `docs/superpowers/specs/2026-11-29-collector-onboarding-design.md`

## Global Constraints

- Type: Urbanist, semibold (600) headlines at about 30px, tracking -0.035em. No 800/900 weights.
- Night background `#07120c`; orange line `#ff7a3d` on dark; buttons use `bg-accent`.
- Phone keys: `swas.welcomed` (existing), `swas.dailySeen` = `todayAbuja()` date. Storage errors count as "seen".
- Reduced motion stops the float, scan line and zoom.
- Branch `collector-onboarding`; nothing goes live without Innocent's go-ahead.

## Review Focus

1. Storage blocked (private mode): the app never loops back to the daily pages. Test: `shouldShowDaily` with a reader that throws → false.
2. Midnight in Abuja while the app is open: the pages show again on the next open, never in the middle of a screen. (`main.tsx` decides on mount only.)
3. A new collector on day one sees the first-time pages only, not both. Test: finishing the welcome pages marks today as seen.
4. A signed-in collector with no stops today: the card says "No pickups on your round today". Test: `dayLine(0, 0)`.
5. Hours 11, 12, 16, 17 and 23: the greeting boundaries. Test: `greeting`.

---

### Task 1: Rules (`daily.ts`)

**Files:** Create `apps/collector/src/daily.ts` and `apps/collector/src/daily.test.ts`

**Produces:**
- `greeting(hour: number): string`: before 12 → 'Good morning', before 17 → 'Good afternoon', otherwise 'Good evening'.
- `abujaHour(d?: Date): number`
- `firstName(name: string): string`: the first word, ignoring Mr/Mrs/Ms/Dr.
- `dayLine(total: number, done: number): string`: 0 → 'No pickups on your round today'; otherwise `'${total} stops today · ${done} done'`, or 'stop' when total is 1.
- `REMINDERS` (4 items: {title, text}) and `reminderFor(date: string)`, rotating by day of the year.
- `shouldShowDaily(read: () => string | null, today: string): boolean`: false if read throws.
- `markDailySeen(today: string): void`

- [ ] Write the tests: greeting boundaries (11→morning, 12→afternoon, 16→afternoon, 17→evening, 23→evening); firstName('Mr Musa Bello')→'Musa'; dayLine(0,0), dayLine(1,0)='1 stop today · 0 done', dayLine(18,3); reminderFor is stable for a date and differs between consecutive dates; shouldShowDaily (null→true, today→false, yesterday→true, throws→false).
- [ ] Run `pnpm --filter ./apps/collector test`. Expected: FAIL (module missing).
- [ ] Implement. Run again. Expected: PASS. Commit.

### Task 2: First-time pages (direction B)

**Files:** Modify `apps/collector/src/screens/Onboarding.tsx` (rewrite `Welcome` and `Start`; keep the exports and props) and `apps/collector/src/index.css` (`swas-float` and `swas-scan` animations, off with reduced motion).

- [ ] Add `PhotoPage` (exported): full photo (`photo`, `pos`), night fade, logo row with an optional Skip, a floating `card` slot, `eyebrow`/`title`/`text`, and a footer slot.
- [ ] Welcome: the 4 pages from the spec table (page 4 has no photo and shows the three steps), dots, an orange round next button, swipe kept. Start: centred title, orange "Create an account", outlined "Log in".
- [ ] `tsc --noEmit` passes. Check in the swas-collector preview at 375×812. Commit.

### Task 3: Once-a-day pages and wiring

**Files:** Create `apps/collector/src/screens/Daily.tsx`. Modify `apps/collector/src/main.tsx` and `apps/collector/src/screens/Auth.tsx`.

- [ ] `Daily({ name?: string; total?: number; done?: number; onDone })`: two `PhotoPage`s. Page 1 greeting: signed in → `${greeting}, ${firstName}.` with the `dayLine` card; signed out → 'Ready for today's route?' with the "Your route is ready" card. Page 2 is `reminderFor(today)`. Skip and finish call `markDailySeen` and then `onDone`.
- [ ] Auth: a new step `back` ("Welcome back.", orange Log in → email/login, a "New here? Create an account" link → email/create). It's the starting step when `swas.welcomed` is set. Finishing Welcome also calls `markDailySeen`.
- [ ] main.tsx: `const [daily, setDaily] = useState(() => welcomed() && shouldShowDaily(...))`. When it's on, render `<Daily …/>` (signed in: name and `todaysStops(getState())` counts), otherwise the current tree.
- [ ] Tests and `tsc` pass. In the preview, check a fresh phone, a returning signed-out collector, and the second open the same day. Commit.

### Task 4: Photos

**Files:** `apps/collector/public/onboarding/*.jpg` and `CREDITS.md`

- [ ] Make the photos in the spec: a close-up of the scan, a street with no signal, a second gate scene. Save each about 1080 px wide as JPG under 250 KB, together with `hero.jpg`. Update `CREDITS.md`. Point the pages at them. Commit.
