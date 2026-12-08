// The floating menu bar on every page: fixed at the top, above every section. It reads the section
// behind it and switches between white text (photos, dark sections) and dark text (light sections).

const nav = document.querySelector<HTMLElement>('.topnav.float')

if (nav) {
  // Out of its section (a hero is often its own layer) so the bar stays above everything on the page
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
  // the first check can run before the page styles arrive (a dark hero then looks white), so check again once they have
  addEventListener('load', onScroll)
  setTimeout(onScroll, 400)
  setTimeout(onScroll, 1500)
}
