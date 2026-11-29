// How it works: the moving truck, the phone that follows the step in view, and the 7-day checker.
import './main'
import { verdict } from './checker'

const still = matchMedia('(prefers-reduced-motion: reduce)').matches

/* Hero: with reduced motion the truck waits at "Recorded" */
const truck = document.querySelector<SVGGElement>('[data-truck]')
if (truck && still) {
  truck.querySelector('animateMotion')?.remove()
  truck.setAttribute('transform', 'translate(700 90)')
}

/* The journey: the phone screen and the picture behind it follow the step in view */
const jsteps = [...document.querySelectorAll<HTMLElement>('.jstep')]
if (jsteps.length) {
  const screens = document.querySelectorAll('.dev .screen')
  const backs = document.querySelectorAll('.journey .backdrop img')
  const show = (i: number) => {
    screens.forEach((s, k) => s.classList.toggle('on', k === i))
    backs.forEach((b, k) => b.classList.toggle('on', k === i))
    jsteps.forEach((s, k) => s.classList.toggle('on', k === i))
  }
  const jo = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) show(Number((e.target as HTMLElement).dataset.step))
  }), { rootMargin: '-45% 0px -45% 0px' })
  jsteps.forEach((s) => jo.observe(s))
  show(0)
}

/* "Days since the pickup" checker */
const days = document.querySelector<HTMLInputElement>('#days')
const out = document.querySelector<HTMLOutputElement>('#daysOut')
const box = document.querySelector<HTMLElement>('[data-verdict]')
if (days && out && box) {
  const dots = box.querySelector<HTMLElement>('[data-dots]')!
  dots.innerHTML = '<i></i>'.repeat(11)
  const set = () => {
    const d = Number(days.value)
    const v = verdict(d)
    out.innerHTML = `${d}<small>${v.unit}</small>`
    box.className = 'verdict ' + (v.ok ? 'yes' : 'no')
    box.querySelector('[data-vt]')!.textContent = v.title
    box.querySelector('[data-vp]')!.textContent = v.text
    dots.querySelectorAll('i').forEach((x, k) => x.classList.toggle('in', k <= d))
  }
  days.addEventListener('input', set)
  set()
}
