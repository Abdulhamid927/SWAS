// Home, section 6 "Four steps": the steps on the left, a photo with the SWAS phone on the right.
// Laptop: the section is pinned while you scroll, and scrolling moves through the four steps.
// Phone: the steps play on their own while the photo is on screen. A tap on a step shows it
// (on a laptop it scrolls there; on a phone it also stops the auto play).

const sec = document.querySelector<HTMLElement>('[data-steps]')

if (sec) {
  const steps = [...sec.querySelectorAll<HTMLButtonElement>('.stp')]
  const photos = [...sec.querySelectorAll<HTMLElement>('.ph')]
  const views = [...sec.querySelectorAll<HTMLElement>('.view')]
  const fill = sec.querySelector<HTMLElement>('[data-fill]')!
  const cap = sec.querySelector<HTMLElement>('[data-cap]')!
  const capbar = sec.querySelector<HTMLElement>('[data-capbar]')!
  const stage = sec.querySelector<HTMLElement>('.stg')!
  const phone = sec.querySelector<HTMLElement>('.sph')!
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const wide = matchMedia('(min-width: 901px)')

  // The square code on the bin label (a made-up sample pattern)
  const qr = sec.querySelector<HTMLElement>('[data-qr]')
  const seed = '11111110101111111010010111101000101110111010101110101000101011011111101011010010101010011010100011101111111100101'
  if (qr) for (let k = 0; k < 121; k++) {
    const i = document.createElement('i')
    if (seed[k % seed.length] === '0') i.className = 'o'
    i.style.setProperty('--d', String(k))
    qr.append(i)
  }

  let cur = -1
  const show = (n: number) => {
    if (n === cur) return
    cur = n
    steps.forEach((s, j) => {
      s.classList.toggle('on', j === n)
      s.classList.toggle('done', j < n)
      s.setAttribute('aria-selected', String(j === n))
    })
    photos.forEach((p, j) => p.classList.toggle('on', j === n))
    views.forEach((v, j) => v.classList.toggle('on', j === n))
    // Photos load lazily; ask for the next one early so it is ready when it fades in
    const next = photos[n + 1] as HTMLImageElement | undefined
    if (next) next.loading = 'eager'
    fill.style.setProperty('--fill', (n / (steps.length - 1)) * 100 + '%')
    cap.textContent = `Step ${n + 1} of ${steps.length}`
  }
  show(0)

  // The phone is drawn at 250 x 514 and scaled to fit the photo
  const fit = () => phone.style.setProperty('--k', String(Math.min(1, (stage.clientHeight * (wide.matches ? 0.9 : 0.8)) / 514, (stage.clientWidth * (wide.matches ? 0.5 : 0.8)) / 250)))
  new ResizeObserver(fit).observe(stage)
  fit()

  // Laptop: scroll position picks the step
  const onScroll = () => {
    if (!wide.matches) return
    const r = sec.getBoundingClientRect()
    const p = Math.min(0.999, Math.max(0, -r.top / Math.max(1, sec.offsetHeight - innerHeight)))
    show(Math.floor(p * steps.length))
    capbar.style.setProperty('--p', ((p * steps.length) % 1) * 100 + '%')
  }
  addEventListener('scroll', onScroll, { passive: true })
  onScroll()

  // Phone: play through the steps while the photo is on screen
  const STEP = 5200
  let raf = 0
  let t0 = 0
  const tick = (now: number) => {
    const p = (now - t0) / STEP
    capbar.style.setProperty('--p', Math.min(1, p) * 100 + '%')
    if (p >= 1) {
      show((cur + 1) % steps.length)
      t0 = now
    }
    raf = requestAnimationFrame(tick)
  }
  const startAuto = () => {
    if (still || wide.matches || raf) return
    t0 = performance.now()
    raf = requestAnimationFrame(tick)
  }
  const stopAuto = () => {
    cancelAnimationFrame(raf)
    raf = 0
    capbar.style.setProperty('--p', '0%')
  }
  let tapped = false
  new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting && !tapped ? startAuto() : stopAuto())), { threshold: 0.4 }).observe(stage)
  wide.addEventListener('change', () => {
    stopAuto()
    fit()
    onScroll()
  })

  steps.forEach((s, j) =>
    s.addEventListener('click', () => {
      if (wide.matches) {
        const top = sec.getBoundingClientRect().top + scrollY + (sec.offsetHeight - innerHeight) * ((j + 0.5) / steps.length)
        scrollTo({ top, behavior: still ? 'auto' : 'smooth' })
      } else {
        tapped = true
        stopAuto()
        show(j)
      }
    }),
  )
}
