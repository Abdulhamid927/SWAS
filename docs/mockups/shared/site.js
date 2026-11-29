
// Fade sections in as they scroll into view, and count numbers up once
const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return
  e.target.classList.add('in')
  e.target.querySelectorAll('[data-count]').forEach(countUp)
  io.unobserve(e.target)
}), { threshold: 0.2 })
document.querySelectorAll('.rv').forEach((el) => io.observe(el))
function countUp(el) {
  if (el.dataset.done) return; el.dataset.done = 1
  const to = +el.dataset.count, dec = +(el.dataset.dec || 0), pre = el.dataset.pre || '', suf = el.dataset.suf || ''
  const unit = el.querySelector('small')?.outerHTML || ''
  const t0 = performance.now(), dur = 1600
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur), v = to * (1 - Math.pow(1 - k, 3))
    el.innerHTML = pre + v.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf + unit
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
