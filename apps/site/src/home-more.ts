// Home page, round 4 (approved Dec 2026): the week, before and after, the film,
// the goal map, the colour bins game and UGSI. Styles in home-more.css.
import './home-more.css'

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const q = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)
const qa = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)]
const rand = (a: number, b: number) => a + Math.random() * (b - a)
/** Run f once, the first time el is at least `th` visible */
const once = (el: Element, f: () => void, th = 0.3) => {
  const io = new IntersectionObserver(
    (es) => {
      if (es[0].isIntersecting) {
        io.disconnect()
        f()
      }
    },
    { threshold: th },
  )
  io.observe(el)
}

/* ===== 3. THE WEEK: seven days of an uncollected bin, then the fix =====
   The section is 9 screens tall; the stage sticks while each screen of scrolling moves one day on. */
type Fx = 'flies' | 'litter' | 'fire' | 'rain' | 'mosq'
type Day = { k: string; t: string; b: string; fill: number; tint: string; harm: number; over?: boolean; fx?: Fx }
const DAYS: Day[] = [
  { k: 'Monday', t: 'Bins out, ready.', b: 'Bags tied, lids shut, everything at the gate on time. The household has done its part.', fill: 62, tint: 'transparent', harm: 0 },
  { k: 'Tuesday', t: 'Full, and nobody came.', b: 'Collection day comes and goes. No truck, no call, no record that anyone missed it. And the bags keep coming.', fill: 100, tint: 'rgba(40,30,0,.12)', harm: 0 },
  { k: 'Wednesday', t: 'The smell. Then the flies.', b: 'Two days in the Abuja heat. The food waste starts to rot, the smell reaches next door, and the flies get there first.', fill: 100, fx: 'flies', tint: 'rgba(70,60,0,.22)', harm: 2 },
  { k: 'Thursday', t: 'Spilling into the street.', b: 'The lid will not close. Dogs and wind do the rest, and the waste spreads past the gate into the gutter.', fill: 100, over: true, fx: 'litter', tint: 'rgba(60,40,10,.2)', harm: 3 },
  { k: 'Friday', t: 'Someone sets it on fire.', b: 'To get rid of it, someone lights it. Burning plastic sends toxic smoke into homes and lungs, worst for children and older people.', fill: 100, over: true, fx: 'fire', tint: 'rgba(140,50,0,.22)', harm: 4 },
  { k: 'Saturday', t: 'The rain carries it away.', b: "A storm washes what is left into the drain. The drain blocks, the road floods, and the waste ends up on someone else's street.", fill: 100, over: true, fx: 'rain', tint: 'rgba(10,30,60,.42)', harm: 5 },
  { k: 'Sunday', t: 'Still water. Mosquitoes.', b: 'Old bottles and bags hold the rainwater. Within days they breed mosquitoes, and with them comes malaria.', fill: 100, over: true, fx: 'mosq', tint: 'rgba(10,40,40,.42)', harm: 6 },
  { k: 'With SWAS', t: '', b: '', fill: 20, tint: 'transparent', harm: 0 },
]
type P = { x: number; y: number; vx: number; vy: number; r: number; a: number; life: number; smoke: boolean; c: string }

const wk = q('[data-wk]')
if (wk) {
  const phs = qa('.ph', wk)
  const giant = q('[data-wk-giant]', wk)!
  const rail = qa('[data-wk-rail] i', wk)
  const copy = q('[data-wk-copy]', wk)!
  const kEl = q('[data-wk-k]', wk)!
  const tEl = q('[data-wk-t]', wk)!
  const bEl = q('[data-wk-b]', wk)!
  const daysEl = q('[data-wk-days]', wk)!
  const fill = q('[data-wk-fill]', wk)!
  const lid = q('[data-wk-lid]', wk)!
  const over = q('[data-wk-over]', wk)!
  const harm = qa('[data-wk-harm] span', wk)
  const tint = q('[data-wk-tint]', wk)!
  const clean = q('[data-wk-clean]', wk)!
  const cv = q<HTMLCanvasElement>('[data-wk-fx]', wk)!
  const ctx = cv.getContext('2d')!
  const dpr = Math.min(devicePixelRatio || 1, 2)
  let W = 0
  let H = 0
  let fx: Fx | undefined
  let parts: P[] = []
  let cur = -1

  const size = () => {
    W = cv.clientWidth
    H = cv.clientHeight
    cv.width = W * dpr
    cv.height = H * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  /** One particle for the current day's effect. `fresh` scatters it over the screen instead of at the edge. */
  const make = (fresh: boolean): P => {
    const p: P = { x: 0, y: 0, vx: 0, vy: 0, r: 2, a: rand(0, 6.28), life: fresh ? rand(0, 1) : 0, smoke: false, c: '' }
    if (fx === 'flies' || fx === 'mosq') Object.assign(p, { x: rand(W * 0.45, W * 0.95), y: rand(H * 0.35, H * 0.85), vx: fx === 'mosq' ? rand(1.5, 3) : rand(1.2, 2.2), r: fx === 'mosq' ? 1.6 : 2.6 })
    else if (fx === 'litter') Object.assign(p, { x: fresh ? rand(0, W) : -20, y: rand(H * 0.55, H), vx: rand(0.6, 2), vy: rand(-0.3, 0.3), r: rand(3, 7), c: ['#e9e3cf', '#c8d3d9', '#d8b98a', '#f2f2f2'][Math.floor(Math.random() * 4)] })
    else if (fx === 'fire')
      Object.assign(
        p,
        Math.random() < 0.35
          ? { smoke: true, x: rand(W * 0.35, W * 0.8), y: fresh ? rand(0, H) : H + 40, vy: rand(-1.2, -0.5), vx: rand(-0.2, 0.5), r: rand(60, 160), a: rand(0.05, 0.14) }
          : { x: rand(W * 0.4, W * 0.8), y: fresh ? rand(H * 0.3, H) : H, vy: rand(-3, -1), vx: rand(-0.6, 0.6), r: rand(1, 2.6) },
      )
    else if (fx === 'rain') Object.assign(p, { x: rand(-100, W), y: fresh ? rand(0, H) : -20, vy: rand(14, 22), r: rand(14, 30) })
    return p
  }
  const seed = () => {
    parts = []
    if (still || !fx) return
    const n = { flies: 18, litter: 26, fire: 120, rain: 260, mosq: 28 }[fx]
    for (let i = 0; i < n; i++) parts.push(make(true))
  }
  const draw = () => {
    requestAnimationFrame(draw)
    const r = wk.getBoundingClientRect()
    if (r.bottom < 0 || r.top > innerHeight) return
    ctx.clearRect(0, 0, W, H)
    const now = performance.now()
    parts.forEach((p, i) => {
      if (fx === 'flies' || fx === 'mosq') {
        p.a += rand(-0.6, 0.6) * (fx === 'mosq' ? 1.6 : 1)
        p.x += Math.cos(p.a) * p.vx
        p.y += Math.sin(p.a) * p.vx
        if (p.x < W * 0.35 || p.x > W || p.y < H * 0.2 || p.y > H) p.a += Math.PI
        ctx.fillStyle = 'rgba(10,10,10,.9)'
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, 7)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,.35)'
        ctx.beginPath()
        ctx.ellipse(p.x - p.r, p.y - p.r, p.r * 1.2, Math.abs(Math.sin(now / 18 + i) * p.r * 1.4) + 0.4, -0.5, 0, 7)
        ctx.fill()
      } else if (fx === 'litter') {
        p.x += p.vx
        p.y += p.vy + Math.sin(p.x / 40) * 0.4
        p.a += 0.05
        if (p.x > W + 20) Object.assign(p, make(false))
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.a)
        ctx.globalAlpha = 0.85
        ctx.fillStyle = p.c
        ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r)
        ctx.restore()
      } else if (fx === 'fire') {
        p.x += p.vx
        p.y += p.vy
        if (p.smoke) {
          if (p.y < -p.r) Object.assign(p, make(false))
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r)
          g.addColorStop(0, `rgba(60,55,50,${p.a})`)
          g.addColorStop(1, 'rgba(60,55,50,0)')
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.r, 0, 7)
          ctx.fill()
          p.r += 0.25
        } else {
          p.life += 0.008
          if (p.y < 0 || p.life > 1) Object.assign(p, make(false))
          ctx.fillStyle = `rgba(255,${120 + Math.floor(Math.random() * 90)},30,${1 - p.life})`
          ctx.beginPath()
          ctx.arc(p.x + Math.sin(p.y / 20) * 3, p.y, p.r, 0, 7)
          ctx.fill()
        }
      } else if (fx === 'rain') {
        p.x += p.vy * 0.25
        p.y += p.vy
        if (p.y > H) Object.assign(p, make(false))
        ctx.strokeStyle = 'rgba(200,220,255,.45)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(p.x - p.r * 0.25, p.y - p.r)
        ctx.stroke()
      }
    })
  }
  const set = (i: number) => {
    if (i === cur) return
    cur = i
    const d = DAYS[i]
    phs.forEach((p, j) => p.classList.toggle('on', j === Math.min(i, 6)))
    giant.style.transform = `translateY(${-i * 19}vw)`
    rail.forEach((r, j) => {
      r.classList.toggle('now', j === i)
      r.classList.toggle('past', j > 0 && j < i && i < 7)
    })
    clean.classList.toggle('on', i === 7)
    if (i < 7) {
      kEl.textContent = d.k
      tEl.textContent = d.t
      bEl.textContent = d.b
      copy.classList.remove('swap')
      void copy.offsetWidth
      copy.classList.add('swap')
    }
    daysEl.textContent = String(i === 7 ? 0 : i)
    fill.style.height = d.fill + '%'
    fill.style.background = i === 0 || i === 7 ? 'var(--good)' : i < 3 ? '#d99a06' : 'var(--bad)'
    lid.style.transform = d.over ? 'rotate(-28deg)' : 'none'
    over.style.opacity = d.over ? '1' : '0'
    harm.forEach((h, j) => h.classList.toggle('on', j < d.harm))
    tint.style.background = d.tint
    fx = d.fx
    seed()
  }
  const onScroll = () => {
    const r = wk.getBoundingClientRect()
    set(Math.floor(clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 0.9999) * DAYS.length))
  }
  size()
  addEventListener('resize', () => {
    size()
    seed()
  })
  addEventListener('scroll', onScroll, { passive: true })
  onScroll()
  requestAnimationFrame(draw)
}

/* ===== 3b. BEFORE AND AFTER: drag the handle; pins name what changed and the street score follows.
   It starts on the mess and sweeps across once by itself, so people see it moves. ===== */
const ba = q('[data-ba]')
if (ba) {
  const bef = q<HTMLImageElement>('[data-ba-bef]', ba)!
  const aft = q<HTMLImageElement>('[data-ba-aft]', ba)!
  const pinsEl = q('[data-ba-pins]', ba)!
  const scoreEl = q('[data-ba-score]')!
  const bar = q('[data-ba-bar]')!
  const notes = q('[data-ba-notes]')
  let noteKey = ''
  // Pins: x and y in % of the picture; b shows on the mess side, a on the clean side
  type Pin = { x: number; y: number; s: 'b' | 'a'; t: string }
  type Place = { b: string; a: string; balt: string; aalt: string; score: [number, number]; pins: Pin[] }
  const PLACES: Record<string, Place> = {
    street: {
      b: 'ba-street-before', a: 'ba-street-after',
      balt: 'The same street before SWAS: a heap of rubbish on the kerb, a tipped bin, a choked drain and a goat eating waste',
      aalt: 'The street with SWAS: swept, the drain clear, bins standing at the kerb and flowers along it',
      score: [12, 96],
      pins: [
        { x: 29, y: 54, s: 'b', t: 'Animals feeding on waste' },
        { x: 52, y: 66, s: 'b', t: 'Rubbish dumped for 9 days' },
        { x: 82, y: 88, s: 'b', t: 'Drain choked with plastic' },
        { x: 50, y: 52, s: 'a', t: 'Bins emptied every Tuesday' },
        { x: 41, y: 74, s: 'a', t: 'Kerb planted and kept tidy' },
        { x: 81, y: 86, s: 'a', t: 'Drain flowing again' },
      ],
    },
    gate: {
      b: 'ba-gate-before', a: 'ba-gate-after',
      balt: "A family's gate before SWAS: overflowing bins, bags and food waste on the driveway, burnt rubbish and a stray dog",
      aalt: 'The same gate with SWAS: a clean driveway, two green bins with lids shut and flowers in the pots',
      score: [18, 97],
      pins: [
        { x: 12, y: 74, s: 'b', t: 'Rubbish burnt by the wall' },
        { x: 42, y: 80, s: 'b', t: 'Bags left at the gate' },
        { x: 60, y: 63, s: 'b', t: 'Stray dogs tearing bags' },
        { x: 27, y: 58, s: 'a', t: 'Bins back, lids shut' },
        { x: 58, y: 82, s: 'a', t: 'Driveway swept clean' },
        { x: 90, y: 62, s: 'a', t: 'Plants alive again' },
      ],
    },
  }
  let place = PLACES.street
  let pins: { el: HTMLElement; pin: Pin }[] = []
  let p = still ? 50 : 92
  let dragging = false
  let run = 0
  const drawPins = () => {
    pinsEl.innerHTML = ''
    pins = place.pins.map((pin) => {
      const el = document.createElement('span')
      el.className = `pin ${pin.s}${(pin.s === 'b' ? pin.x > 25 : pin.x > 70) ? ' flip' : ''}`
      el.style.left = pin.x + '%'
      el.style.top = pin.y + '%'
      el.innerHTML = `<i></i><em>${pin.t}</em>`
      pinsEl.append(el)
      return { el, pin }
    })
  }
  const set = (v: number) => {
    p = clamp(v, 0, 100)
    ba.style.setProperty('--p', p + '%')
    ba.setAttribute('aria-valuenow', String(Math.round(p)))
    const vis = pins.filter(({ el, pin }) => el.classList.toggle('show', pin.s === 'b' ? pin.x < p - 3 : pin.x > p + 3))
    // On phones the labels are hidden on the picture and listed under it instead
    const key = vis.map((v) => v.pin.t).join('|')
    if (notes && key !== noteKey) {
      noteKey = key
      notes.innerHTML = vis.map((v) => `<span class="${v.pin.s}">${v.pin.t}</span>`).join('')
    }
    const [lo, hi] = place.score
    const sc = Math.round(hi + ((lo - hi) * p) / 100)
    scoreEl.textContent = String(sc)
    bar.style.width = sc + '%'
    bar.style.background = `hsl(${Math.round(4 + 1.32 * sc)} 72% 46%)`
  }
  const at = (e: PointerEvent) => {
    const r = ba.getBoundingClientRect()
    set(((e.clientX - r.left) / r.width) * 100)
  }
  /** Start on the mess, sweep to nearly all clean, settle in the middle */
  const sweep = () => {
    if (still) return
    const id = ++run
    const keys: [number, number][] = [[92, 0], [92, 350], [10, 2000], [10, 2500], [50, 3300]]
    const t0 = performance.now()
    const step = (now: number) => {
      if (id !== run) return
      const t = now - t0
      let i = 0
      while (i < keys.length - 1 && t > keys[i + 1][1]) i++
      if (i >= keys.length - 1) return set(50)
      const [a, ta] = keys[i]
      const [b, tb] = keys[i + 1]
      const k = (t - ta) / (tb - ta)
      set(a + (b - a) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2))
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  ba.addEventListener('pointerdown', (e) => {
    dragging = true
    run++
    ba.setPointerCapture(e.pointerId)
    at(e)
  })
  ba.addEventListener('pointermove', (e) => dragging && at(e))
  ba.addEventListener('pointerup', () => (dragging = false))
  ba.addEventListener('pointercancel', () => (dragging = false))
  ba.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    run++
    set(p + (e.key === 'ArrowLeft' ? -5 : 5))
  })
  const btns = qa<HTMLButtonElement>('[data-ba-pl]')
  btns.forEach((btn) =>
    btn.addEventListener('click', () => {
      btns.forEach((x) => x.classList.toggle('on', x === btn))
      place = PLACES[btn.dataset.baPl ?? 'street'] ?? PLACES.street
      const pic = (img: HTMLImageElement, name: string, alt: string) => {
        img.srcset = `/images/${name}-800.jpg 800w, /images/${name}-1600.jpg 1376w`
        img.src = `/images/${name}-1600.jpg`
        img.alt = alt
      }
      pic(bef, place.b, place.balt)
      pic(aft, place.a, place.aalt)
      drawPins()
      set(still ? 50 : 92)
      sweep()
    }),
  )
  drawPins()
  set(p)
  once(ba, sweep, 0.5)
}

/* ===== 4b. THE FILM: three clips on one 15 s timeline, the phone messages timed over them ===== */
const film = q('[data-film]')
if (film) {
  const shots = qa('.shot', film)
  const vids = shots.map((s) => q<HTMLVideoElement>('video', s))
  const cards = { trk: q('[data-film-c="trk"]', film)!, alr: q('[data-film-c="alr"]', film)!, col: q('[data-film-c="col"]', film)! }
  const sub = q('[data-film-sub]', film)!
  const tc = q('[data-film-tc]', film)!
  const me = q('[data-film-me]', film)!
  const endc = q('[data-film-end]', film)!
  const chap = qa<HTMLButtonElement>('[data-film-chap] button')
  const play = q<HTMLButtonElement>('[data-film-play]')!
  const pi = q('[data-film-pi]')!
  const LEN = 15
  const START = [0, 5, 8.3, 11.84]
  const SUBS: [number, number, string][] = [[0.4, 4.6, '6:58 am. Musa starts his round.'], [5.2, 8.1, 'Two streets away, her phone lights up.'], [8.6, 11.6, 'One scan at the gate.']]
  let T = 0
  let last = performance.now()
  let playing = false
  let seen = false
  let shot = -1
  vids.forEach((v) => {
    if (!v) return
    v.addEventListener('playing', () => ((v.previousElementSibling as HTMLElement).style.opacity = '0'))
    v.addEventListener('error', () => v.remove())
  })
  const show = (s: number) => {
    if (s === shot) return
    shot = s
    shots.forEach((el, i) => el.classList.toggle('on', i === Math.min(s, 2)))
    const v = vids[s]
    if (v && v.isConnected) {
      try {
        v.currentTime = Math.max(0, T - START[s])
      } catch {
        /* not loaded yet: it starts from 0 */
      }
      if (playing) v.play().catch(() => {})
    }
  }
  const render = () => {
    const s = T < 5 ? 0 : T < 8.3 ? 1 : T < 11.84 ? 2 : 3
    show(s)
    cards.trk.classList.toggle('on', T > 1.2 && T < 7.9)
    cards.alr.classList.toggle('on', T > 5.5 && T < 8.3)
    cards.col.classList.toggle('on', T > 9.6 && T < 11.84)
    me.style.setProperty('--x', clamp((T - 1.2) / 6.4) * 88 + '%')
    endc.classList.toggle('on', s === 3)
    const line = SUBS.find((x) => T >= x[0] && T < x[1])
    sub.textContent = line ? line[2] : ''
    sub.classList.toggle('on', !!line)
    // The 15 s film stands for about 44 minutes of the morning, from 6:58
    const secs = 6 * 3600 + 58 * 60 + Math.floor(T * 176)
    tc.textContent = [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60].map((n) => String(n).padStart(2, '0')).join(':')
    chap.forEach((c, i) => {
      const a = START[i]
      const b = START[i + 1] ?? LEN
      c.style.setProperty('--w', clamp((T - a) / (b - a)) * 100 + '%')
      c.classList.toggle('on', T >= a && T < b)
    })
  }
  const loop = (now: number) => {
    if (playing) {
      T += Math.min(now - last, 100) / 1000
      if (T >= LEN) {
        T = 0
        shot = -1
      }
      render()
    }
    last = now
    requestAnimationFrame(loop)
  }
  const setPlay = (v: boolean) => {
    playing = v
    play.setAttribute('aria-label', v ? 'Pause the film' : 'Play the film')
    pi.innerHTML = v ? '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>' : '<path d="M7 4l13 8-13 8z"/>'
    vids.forEach((vd, i) => {
      if (!vd || !vd.isConnected) return
      if (!v) vd.pause()
      else if (i === shot) vd.play().catch(() => {})
    })
  }
  play.addEventListener('click', () => setPlay(!playing))
  chap.forEach((c, i) =>
    c.addEventListener('click', () => {
      T = START[i]
      shot = -1
      render()
      setPlay(true)
    }),
  )
  new IntersectionObserver(
    (es) => {
      const vis = es[0].isIntersecting
      if (vis && !seen) {
        seen = true
        vids.forEach((v) => v && (v.preload = 'auto'))
        film.classList.add('open')
        // With reduced motion the film waits for the play button
        if (!still) setTimeout(() => setPlay(true), 900)
      } else if (seen && !still) setPlay(vis)
    },
    { threshold: 0.45 },
  ).observe(film)
  render()
  requestAnimationFrame(loop)
}

/* ===== 9b. THE GOAL: each tab plays its story on a sample neighbourhood map; they cycle on their own ===== */
const gmap = q('[data-gmap]')
if (gmap) {
  const root = gmap.closest('section')!
  const svg = q<SVGSVGElement>('svg', gmap)!
  const NS = 'http://www.w3.org/2000/svg'
  const tabs = qa<HTMLButtonElement>('[data-gl-tab]', root)
  const hn = q('[data-gl-n]', gmap)!
  const hl = q('[data-gl-l]', gmap)!
  const panel = q('[data-gl-panel]', gmap)!
  const ic = q('[data-gl-ic]', gmap)!
  const pt = q('[data-gl-pt]', gmap)!
  const ps = q('[data-gl-ps]', gmap)!
  const mix = q('[data-gl-mix]', gmap)!
  const el = <T extends SVGElement>(tag: string, attrs: Record<string, string | number>, parent: Element = svg) => {
    const n = document.createElementNS(NS, tag) as T
    for (const k in attrs) n.setAttribute(k, String(attrs[k]))
    parent.appendChild(n)
    return n
  }
  const defs = el('defs', {})
  ;[150, 270, 390].forEach((y) => el('rect', { x: 0, y: y - 9, width: 600, height: 18, fill: '#16351f' }))
  ;[150, 300, 450].forEach((x) => el('rect', { x: x - 9, y: 0, width: 18, height: 508, fill: '#16351f' }))
  const heat = el('g', { opacity: 0, style: 'transition:opacity .8s' })
  ;([[80, 90, 120, '#c2321f'], [380, 330, 130, '#d99a06'], [520, 200, 90, '#c2321f']] as const).forEach(([x, y, r, c], i) => {
    const gr = el('radialGradient', { id: `gl-h${i}` }, defs)
    el('stop', { offset: 0, 'stop-color': c, 'stop-opacity': 0.8 }, gr)
    el('stop', { offset: 1, 'stop-color': c, 'stop-opacity': 0 }, gr)
    el('circle', { cx: x, cy: y, r, fill: `url(#gl-h${i})` }, heat)
  })
  const homes: SVGRectElement[] = []
  const rows = [[22, 50], [162, 190], [282, 310], [402, 430]]
  rows.forEach((ys) => {
    for (let c = 0; c < 4; c++)
      for (let k = 0; k < 4; k++)
        ys.forEach((y) => {
          const x = c * 150 + (c ? 16 : 12) + k * 31
          if (x + 22 <= c * 150 + 141) homes.push(el<SVGRectElement>('rect', { x, y, width: 22, height: 22, rx: 5, fill: '#2b4a35', style: 'transition:fill .5s' }))
        })
  })
  const route = el<SVGPathElement>('path', { d: 'M0 0', stroke: '#f2b705', 'stroke-width': 4, fill: 'none', 'stroke-dasharray': '8 8', 'stroke-linecap': 'round', opacity: 0 })
  const ping = el('circle', { r: 6, fill: 'none', stroke: '#ff5a3d', 'stroke-width': 3, opacity: 0 })
  const truck = el('circle', { r: 9, fill: '#f2b705', stroke: '#fff', 'stroke-width': 3, opacity: 0 })
  const SORT = ['#2f8f3f', '#f2b705', '#2167c4', '#7d847f']
  let mode = -1
  let run = 0
  let timers: number[] = []
  let auto = 0
  const later = (f: () => void, ms: number) => timers.push(window.setTimeout(f, ms))
  const paint = (h: SVGRectElement, c: string) => h.setAttribute('fill', c)
  const countTo = (n: number, ms: number) => {
    const id = run
    const t0 = performance.now()
    const st = (now: number) => {
      if (id !== run) return
      const k = clamp((now - t0) / ms)
      hn.textContent = String(Math.round(n * k))
      if (k < 1) requestAnimationFrame(st)
    }
    requestAnimationFrame(st)
  }
  const card = (bg: string, icon: string, a: string, b: string) => {
    ic.style.background = bg
    ic.textContent = icon
    pt.textContent = a
    ps.textContent = b
    panel.classList.add('on')
  }
  const go = (m: number) => {
    if (m === mode) return
    mode = m
    run++
    timers.forEach(clearTimeout)
    timers = []
    tabs.forEach((t, i) => {
      t.classList.toggle('on', i === m)
      t.setAttribute('aria-selected', String(i === m))
      const bar = q('.bar', t)!
      bar.style.animation = 'none'
      void bar.offsetWidth
      bar.style.animation = ''
    })
    panel.classList.remove('on')
    mix.hidden = true
    heat.setAttribute('opacity', '0')
    ;[route, ping, truck].forEach((x) => x.setAttribute('opacity', '0'))
    homes.forEach((h) => paint(h, '#2b4a35'))
    hn.textContent = '0'
    const order = homes.map((_, i) => i).sort(() => Math.random() - 0.5)
    const step = still ? 0 : 1800 / homes.length
    if (m === 0) {
      hl.textContent = 'homes collected today'
      order.forEach((i, j) => later(() => paint(homes[i], '#3fbf6c'), j * step))
      const miss = order.slice(-2)
      later(() => miss.forEach((i) => paint(homes[i], '#c2321f')), homes.length * step + 10)
      countTo(homes.length - 2, homes.length * step || 1)
      later(() => card('var(--bad)', '!', '2 homes missed on this round', 'Flagged at 9:15 am, a collector is on the way back.'), homes.length * step + 300)
      later(() => {
        miss.forEach((i) => paint(homes[i], '#3fbf6c'))
        hn.textContent = String(homes.length)
        card('var(--good)', '✓', 'Both fixed by 2:31 pm', 'No bin left at a gate overnight.')
      }, homes.length * step + 2600)
    } else if (m === 1) {
      hl.textContent = '% of homes sorting their waste'
      order.forEach((i, j) => later(() => paint(homes[i], j / homes.length < 0.72 ? SORT[(i * 7) % 4] : '#4a5a50'), j * step))
      countTo(72, 1800)
      later(() => {
        mix.hidden = false
        card('var(--g)', '♲', 'What the sorted waste is made of', 'Food 58%, plastic 21%, paper 13%, general 8%')
        const w = [58, 21, 13, 8]
        qa('i', mix).forEach((x, i) => {
          x.style.width = '0'
          setTimeout(() => (x.style.width = w[i] + '%'), 60)
        })
      }, 1900)
    } else if (m === 2) {
      hl.textContent = 'minutes from report to pickup'
      homes.forEach((h) => paint(h, '#3a5e45'))
      const h = homes[Math.floor(homes.length * 0.62)]
      const x = Number(h.getAttribute('x')) + 11
      const y = Number(h.getAttribute('y')) + 11
      later(() => {
        paint(h, '#ff5a3d')
        ping.setAttribute('cx', String(x))
        ping.setAttribute('cy', String(y))
        ping.setAttribute('opacity', '1')
        if (!still) ping.animate([{ r: '6px', opacity: 1 }, { r: '46px', opacity: 0 }], { duration: 1200, iterations: 3 })
      }, 300)
      later(() => card('var(--accent)', '!', 'Full bin reported, 14 Palm Close', 'Sent to Musa, the nearest collector, 600 m away.'), 700)
      const ry = [150, 270, 390].reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a))
      later(() => {
        const id = run
        route.setAttribute('d', `M 600 ${ry} L ${x} ${ry} L ${x} ${y}`)
        route.setAttribute('opacity', '1')
        truck.setAttribute('opacity', '1')
        const L = route.getTotalLength()
        const t0 = performance.now()
        const mv = (now: number) => {
          if (id !== run) return
          const k = still ? 1 : clamp((now - t0) / 2600)
          const pnt = route.getPointAtLength(L * k)
          truck.setAttribute('cx', String(pnt.x))
          truck.setAttribute('cy', String(pnt.y))
          hn.textContent = String(Math.round(k * 38))
          if (k < 1) requestAnimationFrame(mv)
          else {
            paint(h, '#3fbf6c')
            card('var(--good)', '✓', 'Collected 38 minutes later', 'Reported, sent, emptied, all on record.')
          }
        }
        requestAnimationFrame(mv)
      }, 1600)
    } else {
      hl.textContent = 'missed pickups this month'
      homes.forEach((h) => paint(h, '#2f5a3c'))
      heat.setAttribute('opacity', '1')
      countTo(41, 1200)
      later(() => card('var(--brand)', '↗', 'Area A misses 3 times more on Mondays', 'Decision: add a second truck to route 4 on Mondays.'), 1300)
    }
  }
  const cycle = () => {
    clearInterval(auto)
    if (!still) auto = window.setInterval(() => go((mode + 1) % 4), 6500)
  }
  tabs.forEach((t, i) =>
    t.addEventListener('click', () => {
      go(i)
      cycle()
    }),
  )
  once(gmap, () => {
    go(0)
    cycle()
  }, 0.4)
}

/* ===== 9c. COLOUR BINS: drag or tap each item into the right bin ===== */
const game = q('.h-cb .game')
if (game) {
  const ICON: Record<string, string> = {
    sachet: '<svg viewBox="0 0 40 40"><path d="M8 10h24l-2 22H10z" fill="#bfe1f7" stroke="#2167c4" stroke-width="2"/><text x="20" y="24" font-size="7" text-anchor="middle" fill="#2167c4" font-weight="700">WATER</text></svg>',
    bottle: '<svg viewBox="0 0 40 40"><rect x="16" y="3" width="8" height="5" rx="1" fill="#2f8f3f"/><path d="M15 8h10l3 6v20a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V14z" fill="#cfe8f5" stroke="#5b8fb0" stroke-width="2"/></svg>',
    paper: '<svg viewBox="0 0 40 40"><rect x="6" y="7" width="28" height="26" rx="2" fill="#f4f1e8" stroke="#8a918c" stroke-width="2"/><path d="M11 14h18M11 19h18M11 24h12" stroke="#8a918c" stroke-width="2"/></svg>',
    box: '<svg viewBox="0 0 40 40"><path d="M6 14l14-6 14 6v16l-14 6-14-6z" fill="#d8b98a" stroke="#8b6a3a" stroke-width="2"/><path d="M6 14l14 6 14-6M20 20v16" stroke="#8b6a3a" stroke-width="2" fill="none"/></svg>',
    peel: '<svg viewBox="0 0 40 40"><path d="M10 30c4-10 10-18 20-22-2 10-8 20-20 22z" fill="#f2d24b" stroke="#a88a12" stroke-width="2"/></svg>',
    rice: '<svg viewBox="0 0 40 40"><path d="M5 20h30a15 12 0 0 1-30 0z" fill="#fff" stroke="#8a918c" stroke-width="2"/><circle cx="14" cy="17" r="3" fill="#ece8dc"/><circle cx="21" cy="15" r="4" fill="#ece8dc"/><circle cx="28" cy="17" r="3" fill="#ece8dc"/></svg>',
    nappy: '<svg viewBox="0 0 40 40"><path d="M6 12h28l-4 16c-3 4-17 4-20 0z" fill="#f6f6f6" stroke="#8a918c" stroke-width="2"/></svg>',
    wrap: '<svg viewBox="0 0 40 40"><path d="M6 14l4 2h20l4-2v12l-4-2H10l-4 2z" fill="#e9b4c9" stroke="#a24d72" stroke-width="2"/></svg>',
  }
  // [name, icon, bin, why]: y plastics, b paper, g food, k general
  const ITEMS: [string, string, string, string][] = [
    ['Pure water sachet', 'sachet', 'y', 'Sachets are plastic. They go in yellow.'],
    ['Old exercise book', 'paper', 'b', 'Paper and books go in blue.'],
    ['Banana peel', 'peel', 'g', 'Peels and food scraps go in green. They can become compost.'],
    ['Plastic drink bottle', 'bottle', 'y', 'Bottles are plastic. Yellow bin.'],
    ['Used nappy', 'nappy', 'k', 'Nappies cannot be recycled. Grey bin.'],
    ['Leftover rice', 'rice', 'g', 'Food leftovers go in green.'],
    ['Cereal box', 'box', 'b', 'Card goes in blue, flattened if you can.'],
    ['Sweet wrapper', 'wrap', 'k', 'Shiny wrappers mix materials, so they go in grey.'],
  ]
  const item = q('[data-cb-item]', game)!
  const pic = q('[data-cb-pic]', game)!
  const name = q('[data-cb-name]', game)!
  const tip = q('[data-cb-tip]', game)!
  const bins = qa<HTMLButtonElement>('[data-cb-bin]', game)
  const score = q('[data-cb-score]', game)!
  const done = q('[data-cb-done]', game)!
  const BIN_NAME: Record<string, string> = { y: 'yellow', b: 'blue', g: 'green', k: 'grey' }
  let i = 0
  let res: (boolean | undefined)[] = []
  let busy = false
  let lv: Record<string, number> = { y: 0, b: 0, g: 0, k: 0 }
  const drawScore = () => (score.innerHTML = ITEMS.map((_, j) => `<i class="${res[j] === true ? 'yes' : res[j] === false ? 'no' : ''}"></i>`).join(''))
  const load = () => {
    const it = ITEMS[i]
    pic.innerHTML = ICON[it[1]]
    name.textContent = it[0]
    bins.forEach((b) => b.setAttribute('aria-label', `${b.getAttribute('aria-label')!.split(',').slice(0, 2).join(',')}`))
    item.style.transition = 'none'
    item.style.transform = 'translateY(-30px) scale(.9)'
    item.style.opacity = '0'
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        item.style.transition = 'transform .45s cubic-bezier(.2,.9,.3,1.3), opacity .3s'
        item.style.transform = ''
        item.style.opacity = '1'
      }),
    )
  }
  const finish = () => {
    const n = res.filter(Boolean).length
    q('[data-cb-dscore]', game)!.textContent = `${n} of ${ITEMS.length}, first time.`
    q('[data-cb-dmsg]', game)!.textContent = n === ITEMS.length ? 'Perfect. That is exactly what we teach in schools.' : 'A good start. In schools, it takes children about a week to get every one right.'
    done.classList.add('on')
    q<HTMLButtonElement>('[data-cb-again]', game)!.focus({ preventScroll: true })
  }
  const drop = (bin: HTMLButtonElement) => {
    if (busy) return
    const it = ITEMS[i]
    const ok = bin.dataset.cbBin === it[2]
    if (res[i] === undefined) res[i] = ok
    drawScore()
    if (ok) {
      busy = true
      const br = bin.getBoundingClientRect()
      const ir = item.getBoundingClientRect()
      const m = new DOMMatrix(getComputedStyle(item).transform)
      bin.classList.add('open')
      item.style.transition = still ? 'none' : 'transform .5s cubic-bezier(.5,0,.7,.4), opacity .5s'
      item.style.transform = `translate(${m.m41 + br.left + br.width / 2 - (ir.left + ir.width / 2)}px, ${m.m42 + br.top + br.height * 0.25 - (ir.top + ir.height / 2)}px) scale(.15)`
      item.style.opacity = '0'
      tip.className = 'tip yes'
      tip.textContent = 'Yes. ' + it[3]
      lv[it[2]]++
      const r = q('.lvl', bin)!
      const h = Math.min(lv[it[2]] * 36, 112)
      r.setAttribute('y', String(150 - h))
      r.setAttribute('height', String(h))
      setTimeout(() => {
        bin.classList.remove('open')
        i++
        busy = false
        if (i >= ITEMS.length) finish()
        else load()
      }, 750)
    } else {
      bin.classList.add('shake')
      setTimeout(() => bin.classList.remove('shake'), 450)
      tip.className = 'tip no'
      tip.textContent = `Not the ${BIN_NAME[bin.dataset.cbBin ?? 'k']} bin. ${it[3]}`
      item.style.transition = 'transform .45s cubic-bezier(.2,.9,.3,1.3)'
      item.style.transform = ''
    }
  }
  q('[data-cb-again]', game)!.addEventListener('click', () => {
    i = 0
    res = []
    lv = { y: 0, b: 0, g: 0, k: 0 }
    qa('.lvl', game).forEach((r) => {
      r.setAttribute('y', '150')
      r.setAttribute('height', '0')
    })
    tip.textContent = ''
    done.classList.remove('on')
    drawScore()
    load()
  })
  bins.forEach((b) => b.addEventListener('click', () => drop(b)))
  // Dragging: the bin under the pointer opens its lid
  let sx = 0
  let sy = 0
  let dragging = false
  let hot: HTMLButtonElement | undefined
  item.addEventListener('pointerdown', (e) => {
    if (busy) return
    dragging = true
    sx = e.clientX
    sy = e.clientY
    item.setPointerCapture(e.pointerId)
    item.classList.add('drag')
    item.style.transition = 'none'
  })
  item.addEventListener('pointermove', (e) => {
    if (!dragging) return
    item.style.transform = `translate(${e.clientX - sx}px, ${e.clientY - sy}px) rotate(${(e.clientX - sx) / 30}deg)`
    const o = bins.find((b) => {
      const r = b.getBoundingClientRect()
      return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top - 40 && e.clientY < r.bottom
    })
    if (o !== hot) {
      hot?.classList.remove('hot')
      hot = o
      hot?.classList.add('hot')
    }
  })
  const end = () => {
    if (!dragging) return
    dragging = false
    item.classList.remove('drag')
    if (hot) {
      const h = hot
      h.classList.remove('hot')
      hot = undefined
      drop(h)
    } else {
      item.style.transition = 'transform .45s cubic-bezier(.2,.9,.3,1.3)'
      item.style.transform = ''
    }
  }
  item.addEventListener('pointerup', end)
  item.addEventListener('pointercancel', end)
  drawScore()
  load()
}

/* ===== 9d. UGSI: the photos fly onto the board, the count rolls up, the pledge ticks itself ===== */
const board = q('[data-ug-board]')
if (board) {
  qa('.pol', board).forEach((p, i) => (p.style.transitionDelay = `${i * 90}ms`))
  if (still) board.classList.add('in')
  else once(board, () => board.classList.add('in'), 0.15)
  const cnt = q('[data-ug-cnt]')
  if (cnt && !still) {
    const target = Number(cnt.textContent) || 0
    cnt.textContent = '0'
    once(cnt, () => {
      const t0 = performance.now()
      const st = (now: number) => {
        const k = clamp((now - t0) / 1400)
        cnt.textContent = String(Math.round(target * (1 - Math.pow(1 - k, 3))))
        if (k < 1) requestAnimationFrame(st)
      }
      requestAnimationFrame(st)
    })
  }
  const pledge = q('[data-ug-pledge]')
  if (pledge) {
    const lis = qa('li', pledge)
    if (still) lis.forEach((l) => l.classList.add('on'))
    else once(pledge, () => lis.forEach((l, i) => setTimeout(() => l.classList.add('on'), 300 + i * 450)), 0.5)
  }
}
