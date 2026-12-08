// Checks every page and partial of the public website for things that must never ship:
// pilot wording, links to the collector app, placeholders, AEPB, missing pictures or credits.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SKIP = new Set(['node_modules', 'dist', 'public'])

function htmlFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p))
    else if (name.endsWith('.html')) out.push(p)
  }
  return out
}
const rel = (p: string) => relative(ROOT, p).split(sep).join('/')
const files = htmlFiles(ROOT)
const pages = files.map((p) => ({ name: rel(p), text: readFileSync(p, 'utf8') }))
const IMAGES = join(ROOT, 'public', 'images')
const credits = existsSync(join(IMAGES, 'CREDITS.md')) ? readFileSync(join(IMAGES, 'CREDITS.md'), 'utf8') : ''

test('at least one page exists', () => {
  assert.ok(pages.some((p) => p.name === 'index.html'), 'index.html is missing')
})

test('no forbidden words or links on any page', () => {
  for (const { name, text } of pages) {
    assert.doesNotMatch(text, /pilot/i, `${name} mentions the pilot`)
    assert.doesNotMatch(text, /collect\.swaswaste\.com/, `${name} links the collector app`)
    assert.doesNotMatch(text, /\[(office|WhatsApp|is registering|areas that|how long|AEPB)[^\]]*\]/, `${name} has a placeholder`)
    assert.doesNotMatch(text, /AEPB|Environmental Protection Board/, `${name} mentions AEPB`)
    assert.doesNotMatch(text, /@urbanice\.com/, `${name} shows an urbanice email`)
    assert.doesNotMatch(text, /pexels\.com/, `${name} loads a picture from Pexels`)
    assert.doesNotMatch(text, /Mockup only/i, `${name} has mockup text`)
  }
})

test('the admin link lives only in the header and footer', () => {
  for (const { name, text } of pages) {
    if (name === 'partials/header.html' || name === 'partials/footer.html') continue
    assert.doesNotMatch(text, /admin\.swaswaste\.com/, `${name} links the admin site`)
  }
  const header = pages.find((p) => p.name === 'partials/header.html')
  assert.ok(header, 'partials/header.html is missing')
  assert.match(header.text, /href="https:\/\/admin\.swaswaste\.com"[^>]*rel="noopener"/)
  assert.match(header.text, /Resident login/)
})

test('the footer shows the office phone and address', () => {
  const footer = pages.find((p) => p.name === 'partials/footer.html')
  assert.ok(footer, 'partials/footer.html is missing')
  assert.match(footer.text, /\+234 702 551 5771/)
  assert.match(footer.text, /Garima Plaza/)
})

test('every picture has alt text, exists, and is credited', () => {
  for (const { name, text } of pages) {
    for (const tag of text.match(/<img\b[^>]*>/g) ?? []) assert.match(tag, /\balt="/, `${name}: ${tag} has no alt`)
    for (const m of text.matchAll(/\/images\/([\w.-]+\.(?:jpg|png|webp|svg))/g)) {
      assert.ok(existsSync(join(IMAGES, m[1])), `${name} uses /images/${m[1]}, which does not exist`)
    }
  }
  const imgs = existsSync(IMAGES) ? readdirSync(IMAGES).filter((f) => f !== 'CREDITS.md') : []
  assert.ok(imgs.length > 0, 'public/images is empty')
  for (const f of imgs) assert.ok(credits.includes(f), `${f} is not listed in CREDITS.md`)
})

test('home shows five live counters, each with its fallback line', () => {
  const home = pages.find((p) => p.name === 'index.html')!.text
  const want: Record<string, string> = {
    households: 'Every registered home is on the map.',
    pickups: 'Every pickup is scanned at the gate.',
    answered: 'Every report gets a reply from the office.',
    verifiedPct: 'Checked by scan and location, not by word.',
    replyHours: 'Replies come from real people at the office.',
  }
  assert.equal((home.match(/data-stat-card/g) ?? []).length, 5)
  for (const [stat, line] of Object.entries(want)) {
    assert.match(home, new RegExp(`data-stat="${stat}"`), `no ${stat} counter`)
    assert.ok(home.includes(line), `no fallback line for ${stat}`)
  }
  assert.match(home, /<button[^>]*>[^<]*Replay/, 'Replay is not a button')
})

test('about page tells the story and names the company', () => {
  const about = pages.find((p) => p.name === 'about/index.html')
  assert.ok(about, 'about/index.html is missing')
  assert.match(about.text, /data-page="about"/)
  assert.match(about.text, /Urbanice Firm Ltd\./)
  assert.ok(about.text.includes('Live numbers appear here once 500 households have joined.'))
  assert.match(about.text, /<!-- include:header-light -->/)
})

test('how it works answers the two office questions with the real values', () => {
  const how = pages.find((p) => p.name === 'how-it-works/index.html')
  assert.ok(how, 'how-it-works/index.html is missing')
  assert.ok(how.text.includes('Yes. Registering is free for now.'))
  assert.ok(how.text.includes('Anyone living anywhere in Abuja can register.'))
  assert.match(how.text, /<!-- include:register-banner -->/)
})

const PUBLIC = ['index.html', 'about/index.html', 'how-it-works/index.html', 'contact/index.html', 'privacy/index.html']

test('every page has a title, description and sharing tags', () => {
  for (const name of [...PUBLIC, '404.html']) {
    const page = pages.find((p) => p.name === name)
    assert.ok(page, `${name} is missing`)
    assert.match(page.text, /<title>[^<]{10,}<\/title>/, `${name}: no title`)
    assert.match(page.text, /<meta name="description" content="[^"]{30,}">/, `${name}: no description`)
    assert.match(page.text, /<meta property="og:title" content="[^"]+">/, `${name}: no og:title`)
    assert.match(page.text, /<meta property="og:description" content="[^"]+">/, `${name}: no og:description`)
    assert.match(page.text, /<meta property="og:image" content="https:\/\/swaswaste\.com\/images\/hero-1600\.jpg">/, `${name}: no og:image`)
  }
})

test('the sitemap lists the five public pages', () => {
  const xml = readFileSync(join(ROOT, 'public', 'sitemap.xml'), 'utf8')
  for (const loc of ['https://swaswaste.com/', 'https://swaswaste.com/about/', 'https://swaswaste.com/how-it-works/', 'https://swaswaste.com/contact/', 'https://swaswaste.com/privacy/']) {
    assert.ok(xml.includes(`<loc>${loc}</loc>`), `sitemap is missing ${loc}`)
  }
})

test('contact form posts the fields the API expects, with a hidden trap', () => {
  const c = pages.find((p) => p.name === 'contact/index.html')!.text
  for (const n of ['name', 'email', 'phone', 'topic', 'message']) assert.match(c, new RegExp(`name="${n}"`), `no ${n} field`)
  assert.match(c, /<input name="website" tabindex="-1" autocomplete="off">/)
  assert.ok(c.includes('Open 24 hours, 7 days a week'))
  assert.doesNotMatch(c, /Sample hours|Africa\/Lagos/)
})

test('privacy points to the contact page, not an email address', () => {
  const p = pages.find((x) => x.name === 'privacy/index.html')!.text
  assert.ok(p.includes('For as long as you’re registered on SWAS.'))
  assert.match(p, /use the form on our <a href="\/contact\/"/)
  assert.doesNotMatch(p, /mailto:/)
})

test('home hero: four photos, a headline for each, and the floating menu bar', () => {
  const home = pages.find((p) => p.name === 'index.html')!.text
  const hero = home.slice(home.indexOf('<header class="h-hero"'), home.indexOf('</header>'))
  assert.match(home, /<!-- include:header-float -->/, 'home does not use the floating header')
  assert.equal((hero.match(/<img\b/g) ?? []).length, 4, 'the hero should have four photos')
  assert.equal((hero.match(/class="hl[ "]/g) ?? []).length, 4, 'the hero should have one headline per photo')
  for (const line of ['Every bin,', 'Every gate,', 'Every pickup,', 'Every street,']) assert.ok(hero.includes(line), `missing headline: ${line}`)
  assert.doesNotMatch(hero, /sortbin/, 'the sorting-bin photo is not part of the hero')
  assert.match(hero, /href="\/register"/, 'the hero has no Register link')
  assert.match(hero, /sample/i, 'the hero card must say its figure is a sample')
})

test('home steps: four tappable steps, each with its photo and phone screen', () => {
  const home = pages.find((p) => p.name === 'index.html')!.text
  const a = home.indexOf('<section class="h-steps"')
  const sec = home.slice(a, home.indexOf('</section>', a))
  assert.equal((sec.match(/<button class="stp/g) ?? []).length, 4, 'four step buttons')
  assert.equal((sec.match(/class="ph[ "]/g) ?? []).length, 4, 'one photo per step')
  assert.equal((sec.match(/class="view[ "]/g) ?? []).length, 4, 'one phone screen per step')
  for (const t of ['Register online', 'We approve your home', 'Your bins get labels', 'Every pickup is recorded']) assert.ok(sec.includes(t), `missing step: ${t}`)
  assert.doesNotMatch(sec, /scard/, 'the old stacked cards are gone')
})

test('every page gets the fixed floating menu bar', () => {
  const cfg = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8')
  assert.match(cfg, /replace\('NAVCLASS', 'topnav float'\)/, 'all header variants must become the floating bar')
  assert.match(cfg, /nav-space/, 'inner pages need the spacer under the fixed bar')
  const main = readFileSync(join(ROOT, 'src', 'main.ts'), 'utf8')
  assert.match(main, /import '\.\/navbar'/, 'main.ts (loaded on every page) must load the bar script')
  for (const p of pages.filter((p) => /<!-- include:header/.test(p.text))) assert.match(p.text, /<script type="module" src="\/src\/(main|home|about|how|contact)\.ts">/, `${p.name} loads no page script`)
})
