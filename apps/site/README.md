# SWAS public website (swaswaste.com)

Plain HTML pages built with Vite. No framework; each page has one small script.

- `pnpm --filter @swas/site dev` runs it on http://localhost:5176 (start the API on 3001 for live counters and the contact form).
- `pnpm --filter @swas/site build` writes `dist/`; `pnpm --filter @swas/site test` checks every page for forbidden words, placeholders, missing pictures and credits.

## Shared parts
`partials/` holds the header, footer, SVG icons and the register banner. A page includes one with `<!-- include:header -->` (photo hero, white text), `<!-- include:header-light -->` (white page), `<!-- include:footer -->`, `<!-- include:icons -->` or `<!-- include:register-banner -->`. `<body data-page="home|about|how|contact">` marks the current menu link.

## Office details
Phone, WhatsApp, address and hours are written as plain text in `partials/footer.html`, `contact/index.html` and `privacy/index.html`, and kept as values in `src/office.ts` for scripts. When one changes, search the folder for the old value and change every copy.

## Swapping a picture
Pictures live in `public/images/`, each in two widths: `name-1600.jpg` and `name-800.jpg`. To use your own photo, save it over both files with the same names (about 1600 px and 800 px wide, JPEG), then update its line in `public/images/CREDITS.md`. No code changes needed. Keep faces unrecognisable and brands unreadable.
