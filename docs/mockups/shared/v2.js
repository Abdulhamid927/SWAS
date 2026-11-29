// Inner pages, round 2. Each block only runs if its section is on the page.
const wide = () => window.innerWidth > 960
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ABOUT: the big picture opens from a narrow frame to full width as it scrolls in
const frame = document.querySelector('[data-frame]')
// ABOUT: scrolling down moves the story sideways
const hs = document.querySelector('[data-hstory]')
const track = hs && hs.querySelector('[data-track]')
const bar = hs && hs.querySelector('[data-bar]')
const chap = hs && hs.querySelector('[data-chap]')

function onScroll() {
  const vh = window.innerHeight
  if (frame) {
    const r = frame.getBoundingClientRect()
    const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.9)))
    frame.style.setProperty('--cl', reduced || !wide() ? '0%' : (8 - 8 * p).toFixed(2) + '%')
  }
  if (hs && wide()) {
    const r = hs.getBoundingClientRect()
    const p = Math.min(1, Math.max(0, -r.top / (hs.offsetHeight - vh)))
    const max = track.scrollWidth - window.innerWidth + 48
    track.style.transform = `translateX(${-max * p}px)`
    bar.style.width = (p * 100) + '%'
    const n = track.children.length
    chap.textContent = 'Chapter ' + Math.min(n, Math.floor(p * n) + 1) + ' of ' + n
  } else if (track) track.style.transform = 'none'
}
if (frame || hs) { window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll); onScroll() }

// HOW IT WORKS: the phone screen and the picture behind it follow the step in view
const jsteps = document.querySelectorAll('.jstep')
if (jsteps.length) {
  const screens = document.querySelectorAll('.dev .screen')
  const backs = document.querySelectorAll('.journey .backdrop img')
  const show = (i) => {
    screens.forEach((s, k) => s.classList.toggle('on', k === i))
    backs.forEach((b, k) => b.classList.toggle('on', k === i))
    jsteps.forEach((s, k) => s.classList.toggle('on', k === i))
  }
  const jo = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) show(+e.target.dataset.step) }),
    { rootMargin: '-45% 0px -45% 0px' })
  jsteps.forEach((s) => jo.observe(s))
  show(0)
}

// HOW IT WORKS: "days since the pickup" slider
const days = document.getElementById('days')
if (days) {
  const out = document.getElementById('daysOut')
  const v = document.querySelector('[data-verdict]')
  const dots = v.querySelector('[data-dots]')
  dots.innerHTML = '<i></i>'.repeat(11)
  const set = () => {
    const d = +days.value, ok = d <= 7, left = 7 - d
    out.innerHTML = d + '<small>' + (d === 1 ? 'day' : 'days') + '</small>'
    v.className = 'verdict ' + (ok ? 'yes' : 'no')
    v.querySelector('[data-vt]').textContent = ok ? 'Yes, you can still disagree.' : 'Too late to disagree.'
    v.querySelector('[data-vp]').textContent = ok
      ? (left === 0 ? 'Today is your last day. ' : 'You have ' + left + (left === 1 ? ' day' : ' days') + ' left. ') + 'Open the pickup and tap “This didn’t happen”.'
      : 'The 7 days have passed, so the record stands. You can still send the office a message if something is wrong.'
    dots.querySelectorAll('i').forEach((x, k) => x.classList.toggle('in', k <= d))
  }
  days.addEventListener('input', set); set()
}

// CONTACT: "office open now" light, from Abuja time (sample hours: Mon to Fri, 8 am to 5 pm)
const st = document.querySelector('[data-status]')
if (st) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Lagos' }))
  const day = now.getDay(), h = now.getHours()
  const open = day >= 1 && day <= 5 && h >= 8 && h < 17
  st.classList.toggle('closed', !open)
  st.querySelector('[data-status-text]').textContent = open ? 'The office is open now' : 'The office is closed. We’ll reply next working day'
  const today = document.querySelector('[data-hours] [data-d="' + day + '"]')
  if (today) today.classList.add('today')
}

// CONTACT: picking a topic fills in the form and changes the advice above it
const opts = document.querySelectorAll('.opt')
if (opts.length) {
  const sel = document.querySelector('[data-topic-select]')
  const title = document.querySelector('[data-hint-title]')
  const hint = document.querySelector('[data-hint]')
  const HINTS = {
    missed: ['A missed pickup', 'Already registered? <a href="#">Log in and report it</a> instead. It goes to the same office, and you can follow the reply on your dashboard.'],
    bin: ['My bin or label', 'Registered households can report a broken bin or a torn label from the dashboard with a photo. <a href="#">Log in to report it</a>.'],
    register: ['Registering', 'Most questions are answered on <a href="../how-it-works/index.html">How it works</a>. Still stuck? Tell us your street and what happened.'],
    other: ['Something else', 'Ideas, partnerships or press. Tell us who you are and we’ll get back to you.'],
  }
  const pick = (t) => {
    opts.forEach((o) => o.setAttribute('aria-pressed', o.dataset.topic === t))
    sel.value = t; title.textContent = HINTS[t][0]; hint.innerHTML = HINTS[t][1]
  }
  opts.forEach((o) => o.addEventListener('click', () => pick(o.dataset.topic)))
  sel.addEventListener('change', () => pick(sel.value))
  document.querySelector('[data-form]').addEventListener('submit', (e) => {
    e.preventDefault() // mockup only, nothing is sent
    document.querySelector('[data-sent]').hidden = false
  })
}
