// Shared by every page: font, phone menu, scroll reveal, count-up numbers, live counters,
// and "My dashboard" for a signed-in resident.
import '@fontsource-variable/urbanist'
import './styles.css'
import './navbar'
import { withSample } from './sample'

/* ---------- phone menu ---------- */
const menu = document.getElementById('site-menu')
const openBtn = document.querySelector<HTMLButtonElement>('.menubtn')
if (menu && openBtn) {
  document.body.append(menu) // out of the hero, so nothing clips the full-screen panel
  // On the home hero the menu bar floats; there the menu drops down under it as a glass panel,
  // the menu button turns into an X, and a tap outside closes it.
  const drop = !!openBtn.closest('.topnav.float')
  const scrim = document.createElement('div')
  if (drop) {
    menu.classList.add('drop')
    menu.removeAttribute('aria-modal')
    scrim.className = 'menu-scrim'
    scrim.hidden = true
    document.body.append(scrim)
    scrim.addEventListener('click', () => close(false))
  }
  const close = (focusBack = true) => {
    menu.hidden = true
    scrim.hidden = true
    openBtn.setAttribute('aria-expanded', 'false')
    openBtn.setAttribute('aria-label', 'Open menu')
    document.body.classList.remove('menu-open')
    if (focusBack) openBtn.focus()
  }
  openBtn.addEventListener('click', () => {
    if (drop && !menu.hidden) return close()
    menu.hidden = false
    scrim.hidden = !drop
    openBtn.setAttribute('aria-expanded', 'true')
    if (drop) openBtn.setAttribute('aria-label', 'Close menu')
    document.body.classList.add('menu-open')
    menu.querySelector<HTMLElement>(drop ? 'nav a' : '.close')?.focus({ preventScroll: true })
  })
  menu.querySelector('.close')?.addEventListener('click', () => close())
  menu.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) close(false) })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) close() })
  // Keep Tab inside the open panel
  menu.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || drop) return
    const f = [...menu.querySelectorAll<HTMLElement>('a,button')]
    const first = f[0], last = f[f.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  })
  matchMedia('(min-width: 961px)').addEventListener('change', (m) => { if (m.matches && !menu.hidden) close(false) })
}

/* ---------- signed-in resident: "My dashboard" ---------- */
try {
  if (localStorage.getItem('swas.resident.token')) {
    document.querySelectorAll<HTMLAnchorElement>('[data-resident-link]').forEach((a) => { a.href = '/home'; a.textContent = 'My dashboard' })
  }
} catch { /* storage blocked: keep "Resident login" */ }

/* ---------- count-up numbers ---------- */
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
export function countUp(el: HTMLElement) {
  if (el.dataset.done) return
  el.dataset.done = '1'
  const to = Number(el.dataset.count), dec = Number(el.dataset.dec || 0)
  const pre = el.dataset.pre || '', suf = el.dataset.suf || ''
  const unit = el.querySelector('small')?.outerHTML || ''
  const fmt = (v: number) => pre + v.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf + unit
  if (still) { el.innerHTML = fmt(to); return }
  const t0 = performance.now(), dur = 1600
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / dur)
    el.innerHTML = fmt(to * (1 - Math.pow(1 - k, 3)))
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
const countIO = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return
  countUp(e.target as HTMLElement)
  countIO.unobserve(e.target)
}), { threshold: 0.4 })
export function watchCount(el: HTMLElement) { countIO.observe(el) }
document.querySelectorAll<HTMLElement>('[data-count]:not([data-stat])').forEach(watchCount)

/* ---------- reveal on scroll ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return
  e.target.classList.add('in')
  io.unobserve(e.target)
}), { threshold: 0.15 })
document.querySelectorAll('.rv').forEach((el) => io.observe(el))

/* ---------- live counters from /res/stats ---------- */
export type Stats = { households: number | null; pickups: number | null; answered: number | null; verifiedPct: number | null; replyHours: number | null }
const NONE: Stats = { households: null, pickups: null, answered: null, verifiedPct: null, replyHours: null }

export function applyStats(s: Stats, root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-stat-card]').forEach((card) => {
    const num = card.querySelector<HTMLElement>('[data-stat]')
    const fallback = card.querySelector<HTMLElement>('[data-fallback]')
    if (!num) return
    const v = s[num.dataset.stat as keyof Stats]
    const live = typeof v === 'number'
    num.hidden = !live
    if (fallback) fallback.hidden = live
    card.classList.toggle('is-live', live)
    if (live) { num.dataset.count = String(v); watchCount(num) }
  })
}

async function loadStats(): Promise<Stats> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 3000)
  try {
    const r = await fetch('/res/stats', { signal: ctl.signal, headers: { accept: 'application/json' } })
    if (!r.ok) return NONE
    const j = (await r.json()) as Partial<Stats>
    return { ...NONE, ...j }
  } catch {
    return NONE
  } finally {
    clearTimeout(timer)
  }
}
if (document.querySelector('[data-stat-card]')) {
  loadStats().then((live) => {
    // Sample figures fill any counter without a real number yet (see sample.ts), and say so
    const { stats: s, sample } = withSample(live)
    const note = document.querySelector<HTMLElement>('[data-sample-note]')
    if (note) note.hidden = !sample
    applyStats(s)
    document.dispatchEvent(new CustomEvent<Stats>('swas:stats', { detail: s }))
  })
}
