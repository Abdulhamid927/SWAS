// Home hero: four photos fade one into the next every few seconds, each with its own headline
// ("Every bin, accounted for." and so on), a caption and a progress bar. The floating menu bar
// reads the section behind it and switches between white text (photos, dark sections) and dark text.

const hero = document.querySelector<HTMLElement>('[data-hero]')
const nav = document.querySelector<HTMLElement>('.topnav.float')

if (nav) {
  // Out of the hero (its own layer) so the bar stays above every section on the page
  document.body.prepend(nav)
  // Look at what sits just under the bar: a photo or video, or a section's own background colour.
  // Light background -> the bar turns frosted white with dark text (.light); dark -> white text.
  const isLight = (el: Element | null): boolean => {
    for (; el && el !== document.documentElement; el = el.parentElement) {
      if (el instanceof HTMLImageElement || el instanceof HTMLVideoElement || el instanceof HTMLCanvasElement) return false
      const cs = getComputedStyle(el)
      if (cs.backgroundImage !== 'none' && cs.backgroundImage.includes('url(')) return false
      const m = cs.backgroundColor.match(/[\d.]+/g)
      if (m && (m[3] === undefined || +m[3] > 0.5)) {
        const [r, g, b] = m.map(Number)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150
      }
    }
    return true // nothing painted: the white page shows through
  }
  let raf = 0
  const check = () => {
    raf = 0
    nav.classList.toggle('scrolled', scrollY > 40)
    const box = nav.getBoundingClientRect()
    const y = box.bottom + 2
    const xs = [box.left + 30, box.left + box.width / 2, box.right - 30]
    // most of the three sample points decide, so a thin strip at one edge does not flip it
    const light = xs.filter((x) => isLight(document.elementsFromPoint(x, y).find((e) => !nav.contains(e)) ?? null)).length >= 2
    nav.classList.toggle('light', light)
  }
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(check) }
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll)
  check()
  // the first check can run before the home page styles arrive (the hero then looks white), so check again once they have
  addEventListener('load', onScroll)
  setTimeout(onScroll, 400)
  setTimeout(onScroll, 1500)
}

if (hero) {
  const imgs = [...hero.querySelectorAll<HTMLImageElement>('.h-slides img')]
  const heads = [...hero.querySelectorAll<HTMLElement>('[data-heads] .hl')]
  const bars = [...hero.querySelectorAll<HTMLElement>('[data-bars] i')]
  const cap = hero.querySelector<HTMLElement>('[data-cap]')
  const caps = ['Doorstep pickup', 'Back at your gate', 'Proof on your phone', 'A cleaner street']
  const STEP = 5600 // ms each photo stays on
  let i = 0
  let t0 = performance.now()

  const go = (n: number) => {
    i = n
    imgs.forEach((im, j) => {
      im.classList.toggle('on', j === i)
      if (j === (i + 1) % imgs.length) im.loading = 'eager' // fetch the next photo before it is needed
    })
    heads.forEach((h, j) => {
      h.classList.toggle('on', j === i)
      h.toggleAttribute('aria-hidden', j !== i)
    })
    bars.forEach((b, j) => b.style.setProperty('--p', j < i ? '100%' : '0%'))
    if (cap) cap.textContent = caps[i] ?? ''
    t0 = performance.now()
  }
  go(0)

  // With reduced motion the first photo and headline simply stay
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && imgs.length > 1) {
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / STEP)
      bars[i]?.style.setProperty('--p', `${p * 100}%`)
      if (p >= 1) go((i + 1) % imgs.length)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
}
