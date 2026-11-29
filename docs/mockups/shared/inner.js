// Before/after slider: the range input moves the dividing line
document.querySelectorAll('.ba input').forEach((r) => {
  const box = r.closest('.ba')
  const set = () => box.style.setProperty('--x', r.value + '%')
  r.addEventListener('input', set); set()
})

// Sticky steps: show the picture of the step in the middle of the screen
const pins = document.querySelectorAll('.sticky .pin img')
const count = document.querySelector('.sticky .pin .count')
if (pins.length) {
  const so = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return
    const i = +e.target.dataset.i
    pins.forEach((p, k) => p.classList.toggle('on', k === i))
    if (count) count.textContent = 'Step ' + (i + 1) + ' of ' + pins.length
  }), { rootMargin: '-45% 0px -45% 0px' })
  document.querySelectorAll('.step').forEach((s) => so.observe(s))
}

// Counters: switch between "before the level" lines and real numbers (mockup only)
document.querySelectorAll('.toggle').forEach((t) => t.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return
  t.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b))
  const live = b.dataset.mode === 'live'
  document.querySelectorAll('[data-stat-card]').forEach((c) => {
    c.querySelector('.fallback').hidden = live
    const n = c.querySelector('[data-count]'); n.hidden = !live
    if (live) { delete n.dataset.done; countUp(n) }
  })
}))

// Contact form: show the thank-you (mockup only, nothing is sent)
const form = document.querySelector('form.card')
if (form) form.addEventListener('submit', (e) => {
  e.preventDefault()
  form.style.display = 'none'
  document.querySelector('.sent').style.display = 'flex'
})
