// About page: the masthead picture opens as it scrolls in, and the story moves sideways (desktop only).
import './main'

const wide = () => window.innerWidth > 960
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v: number) => Math.min(1, Math.max(0, v))

const frame = document.querySelector<HTMLElement>('[data-frame]')
const hs = document.querySelector<HTMLElement>('[data-hstory]')
const track = hs?.querySelector<HTMLElement>('[data-track]')
const bar = hs?.querySelector<HTMLElement>('[data-bar]')
const chap = hs?.querySelector<HTMLElement>('[data-chap]')

let ticking = false
function frameTick() {
  ticking = false
  const vh = window.innerHeight
  if (frame) {
    const p = clamp((vh - frame.getBoundingClientRect().top) / (vh * 0.9))
    frame.style.setProperty('--cl', still || !wide() ? '0%' : (8 - 8 * p).toFixed(2) + '%')
  }
  if (hs && track && bar && chap) {
    if (wide()) {
      const p = clamp(-hs.getBoundingClientRect().top / Math.max(1, hs.offsetHeight - vh))
      const max = track.scrollWidth - window.innerWidth + 48
      track.style.transform = `translateX(${-max * p}px)`
      bar.style.width = p * 100 + '%'
      const n = track.children.length
      chap.textContent = `Chapter ${Math.min(n, Math.floor(p * n) + 1)} of ${n}`
    } else track.style.transform = 'none'
  }
}
const onScroll = () => {
  if (!ticking) {
    ticking = true
    requestAnimationFrame(frameTick)
  }
}
window.addEventListener('scroll', onScroll, { passive: true })
window.addEventListener('resize', onScroll)
frameTick()
