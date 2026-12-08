// Home hero: four photos fade one into the next every few seconds, each with its own headline
// ("Every bin, accounted for." and so on), a caption and a progress bar. The menu bar is in navbar.ts.

const hero = document.querySelector<HTMLElement>('[data-hero]')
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
