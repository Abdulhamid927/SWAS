// Home page: scroll and mouse effects, ported from the approved mockup (shared/home.js).
import './main'
import './home.css'
import type { Stats } from './main'

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const wide = () => window.innerWidth > 960
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const q = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)
const qa = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)]
/** 0 when the section's top reaches the top of the screen, 1 when its end does */
const prog = (el: HTMLElement) => clamp(-el.getBoundingClientRect().top / Math.max(1, el.offsetHeight - window.innerHeight))

/* 2. Statement: each word lights up as you read down the page */
const lit = q('[data-lit]')
let words: HTMLElement[] = []
if (lit) {
  const text = lit.textContent ?? ''
  lit.textContent = ''
  text.split(' ').forEach((w, i) => {
    if (i) lit.append(' ')
    const s = document.createElement('span')
    s.textContent = w
    lit.append(s)
  })
  words = qa('span', lit)
}

/* 3. The missed week: five days, then the same Monday with SWAS */
const week = q('[data-week]')
const DAYS = [
  { say: 'The bin is full and waiting at the gate.', mc: '#e0a106', bg: '#f1f3ef', fg: '#121714', wait: 'Waiting since this morning' },
  { say: 'No truck. Bags start to pile up beside it.', mc: '#e07a06', bg: '#ece4d8', fg: '#121714', wait: 'Waiting 1 day' },
  { say: 'The smell reaches the gate. Nobody knows who to call.', mc: '#d34e15', bg: '#e2cdbb', fg: '#121714', wait: 'Waiting 2 days' },
  { say: 'Neighbours start a second pile down the road.', mc: '#e0473a', bg: '#3b1a13', fg: '#ffffff', wait: 'Waiting 3 days' },
  { say: 'Someone burns it. And the complaint goes nowhere.', mc: '#ff5a4f', bg: '#1c0c09', fg: '#ffffff', wait: 'Waiting 4 days' },
  { say: 'Monday’s missed pickup shows up on Monday, and it’s fixed the same day.', mc: '#7dffa8', bg: '#063b19', fg: '#ffffff', wait: 'Fixed in about 5 hours' },
]
let wIdx = -1
function setWeek(w: HTMLElement, i: number) {
  if (i === wIdx) return
  wIdx = i
  const d = DAYS[i]
  const st = q('.h-stage', w)!
  const days = q('[data-days]', w)!
  st.style.setProperty('--wbg', d.bg)
  st.style.setProperty('--wfg', d.fg)
  days.style.transform = `translateY(${-i * (days.firstElementChild as HTMLElement).offsetHeight}px)`
  q('[data-say]', w)!.textContent = d.say
  q('[data-wait]', w)!.textContent = d.wait
  q('[data-wlbl]', w)!.textContent = i === 5 ? 'The same Monday, with SWAS' : 'A missed pickup, without SWAS'
  q('[data-meter]', w)!.style.setProperty('--mc', d.mc)
  qa('[data-meter] i', w).forEach((m, k) => m.classList.toggle('on', i === 5 || k <= i))
  qa('.right img', w).forEach((m, k) => m.classList.toggle('on', k === i))
  q('[data-stamp]', w)!.classList.toggle('on', i >= 2 && i < 5)
  q('[data-ok]', w)!.classList.toggle('on', i === 5)
}

/* 5. One scan, up close: scrolling zooms into the label */
const scan = q('[data-scan]')
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a))
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
function setScan(el: HTMLElement, p: number) {
  const s = el.style
  s.setProperty('--z', (1 + 1.7 * ease(seg(p, 0.1, 0.5))).toFixed(3))
  s.setProperty('--io', (1 - seg(p, 0.06, 0.16)).toFixed(2))
  s.setProperty('--sh', (0.35 - 0.2 * seg(p, 0.1, 0.3) + 0.4 * seg(p, 0.58, 0.7)).toFixed(2))
  const b = seg(p, 0.42, 0.6)
  s.setProperty('--bo', b > 0 && b < 1 ? '1' : '0')
  s.setProperty('--by', (46 + 9.5 * Math.abs(Math.sin(b * Math.PI * 1.5))).toFixed(2) + '%')
  qa('[data-chip]', el).forEach((c) => c.classList.toggle('on', p > 0.56 + Number(c.dataset.chip) * 0.05))
  q('[data-end]', el)!.classList.toggle('on', p > 0.82)
}

/* 6. Step cards: the one underneath shrinks and dims as the next slides over it */
const cards = qa('.scard')
function setStack() {
  const vh = window.innerHeight
  cards.forEach((c, i) => {
    const next = cards[i + 1]
    if (!next) return
    const top = parseFloat(getComputedStyle(c).top) || 0
    const t = clamp((vh - next.getBoundingClientRect().top) / Math.max(1, vh - top))
    c.style.transform = `scale(${1 - 0.06 * t})`
    c.style.filter = `brightness(${1 - 0.3 * t})`
  })
}

let ticking = false
function frame() {
  ticking = false
  const vh = window.innerHeight
  if (lit) {
    const r = lit.getBoundingClientRect()
    const n = Math.round(clamp((vh * 0.85 - r.top) / (r.height + vh * 0.35)) * words.length)
    words.forEach((w, k) => w.classList.toggle('on', k < n))
  }
  if (week) setWeek(week, Math.min(5, Math.floor(prog(week) * 6)))
  if (scan) setScan(scan, prog(scan))
  if (cards.length) setStack()
}
const onScroll = () => {
  if (!ticking) {
    ticking = true
    requestAnimationFrame(frame)
  }
}
window.addEventListener('scroll', onScroll, { passive: true })
window.addEventListener('resize', onScroll)
frame()

/* 4. Odometer numbers: each digit rolls into place when the section comes into view */
qa('[data-odo]').forEach((el) => {
  const val = el.dataset.odo ?? ''
  const unit = el.dataset.unit ?? ''
  el.setAttribute('aria-label', `${val} ${unit}`)
  let k = 0
  el.innerHTML =
    [...val]
      .map((ch) => {
        if (!/\d/.test(ch)) return `<span aria-hidden="true">${ch}</span>`
        const col = Array.from({ length: 20 }, (_, j) => `<span>${j % 10}</span>`).join('')
        return `<span class="dg" aria-hidden="true"><span data-d="${ch}" style="transition-delay:${k++ * 90}ms">${col}</span></span>`
      })
      .join('') + `<small aria-hidden="true">${unit}</small>`
})
const rollOdo = (el: Element) =>
  qa('[data-d]', el).forEach((s) => {
    s.style.transform = `translateY(${-(10 + Number(s.dataset.d))}em)`
  })
if (still) qa('[data-odo]').forEach(rollOdo)
else {
  const oo = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (!e.isIntersecting) return
        rollOdo(e.target)
        oo.unobserve(e.target)
      }),
    { threshold: 0.5 },
  )
  qa('[data-odo]').forEach((el) => oo.observe(el))
}

/* 7. Dashboard: the phone and cards tilt with the mouse */
const tilt = q('[data-tilt]')
if (tilt && !still) {
  const rig = q('.rig', tilt)!
  tilt.addEventListener('mousemove', (e) => {
    if (!wide()) return
    const r = tilt.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    rig.style.transform = `rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 20).toFixed(2)}deg)`
  })
  tilt.addEventListener('mouseleave', () => {
    rig.style.transform = ''
  })
}

/* 8. Report list: on touch screens (no hover), the row in the middle of the screen lights up */
const rep = q('.h-list')
if (rep && matchMedia('(hover: none)').matches) {
  rep.classList.add('is-touch')
  const rows = qa('.h-item', rep)
  const io = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) rows.forEach((r) => r.classList.toggle('on', r === e.target))
      }),
    { rootMargin: '-45% 0px -45% 0px' },
  )
  rows.forEach((r) => io.observe(r))
}

/* 9. A sample round on the map: houses turn green as the truck passes; one is missed, reported and fixed */
const map = q('[data-map]')
if (map) {
  const NS = 'http://www.w3.org/2000/svg'
  const grid = map.closest('.grid')!
  const svg = q<SVGSVGElement>('svg', map)!
  const route = [[60, 110], [740, 110], [740, 290], [60, 290], [60, 470], [740, 470]]
  const mk = (tag: string, attrs: Record<string, string | number>) => {
    const n = document.createElementNS(NS, tag)
    for (const k in attrs) n.setAttribute(k, String(attrs[k]))
    svg.appendChild(n)
    return n
  }
  const pts = (ps: number[][]) => ps.map((p) => p.join(',')).join(' ')
  const side: number[][][] = [[[400, 30], [400, 110]], [[220, 290], [220, 380]], [[580, 470], [580, 540]], [[740, 290], [790, 290]]]
  side.forEach((s) => mk('polyline', { class: 'street', points: pts(s) }))
  mk('polyline', { class: 'street', points: pts(route) })
  mk('polyline', { class: 'route', points: pts(route) })
  const NAMES = ['Palm Close', 'Acacia Way', 'Iroko Street']
  const houses: { r: Element; c: Element; name: string }[] = []
  ;[110, 290, 470].forEach((y, row) => {
    const xs: number[] = []
    for (let x = 110; x <= 690; x += 82) xs.push(x)
    if (row === 1) xs.reverse()
    xs.forEach((x, k) =>
      [-1, 1].forEach((sd) => {
        const r = mk('rect', { class: 'hs', x: x - 13, y: y + sd * 36 - 10, width: 26, height: 20, rx: 5 })
        const c = mk('circle', { class: 'pop', cx: x, cy: y + sd * 36, r: 6 })
        houses.push({ r, c, name: `${2 * (k + 1) + (sd > 0 ? 1 : 0) + row * 20} ${NAMES[row]}` })
      }),
    )
  })
  const truck = mk('circle', { cx: route[0][0], cy: route[0][1], r: 11, fill: '#d34e15', stroke: '#fff', 'stroke-width': 3 })
  const segs = route.slice(1).map((p, i) => ({ a: route[i], b: p, len: Math.hypot(p[0] - route[i][0], p[1] - route[i][1]) }))
  const total = segs.reduce((s, x) => s + x.len, 0)
  const at = (t: number) => {
    let d = t * total
    for (const s of segs) {
      if (d <= s.len) {
        const f = d / s.len
        return [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f]
      }
      d -= s.len
    }
    return route[route.length - 1]
  }
  const moveTruck = ([x, y]: number[]) => {
    truck.setAttribute('cx', String(x))
    truck.setAttribute('cy', String(y))
  }
  const doneEl = q('[data-done]', grid)!
  const progEl = q('[data-prog]', grid)!
  const feed = q('[data-feed]', grid)!
  const bubble = q('[data-bubble]', map)!
  q('[data-total]', grid)!.textContent = String(houses.length)
  const MISS = 25
  const clock = (m: number) => {
    const h = 7 + Math.floor((30 + m) / 60)
    const mm = (30 + m) % 60
    return `${h}:${String(mm).padStart(2, '0')} am`
  }
  const log = (color: string, text: string, time: string) => {
    const li = document.createElement('li')
    const dot = document.createElement('i')
    dot.style.background = color
    const tm = document.createElement('time')
    tm.textContent = time
    li.append(dot, text, tm)
    feed.prepend(li)
    while (feed.children.length > 4) feed.lastElementChild!.remove()
  }
  const setCount = (done: number) => {
    doneEl.textContent = String(done)
    progEl.style.width = (done / houses.length) * 100 + '%'
  }
  const mark = (h: (typeof houses)[number], cls: 'done' | 'miss' | '') => {
    h.r.setAttribute('class', cls ? `hs ${cls}` : 'hs')
    h.c.setAttribute('class', cls === 'done' ? 'pop go' : 'pop')
  }
  let timer = 0
  const reset = () => {
    clearInterval(timer)
    feed.innerHTML = ''
    bubble.classList.remove('on')
    houses.forEach((h) => mark(h, ''))
  }
  /** The finished round, shown straight away when motion is reduced */
  function finish() {
    reset()
    houses.forEach((h) => mark(h, 'done'))
    moveTruck(route[route.length - 1])
    log('var(--bad)', `${houses[MISS].name} missed`, clock(MISS))
    log('var(--accent)', 'Report sent by the resident', clock(MISS + 2))
    log('var(--good)', `${houses[houses.length - 1].name} collected`, clock(houses.length))
    log('var(--good)', `${houses[MISS].name} fixed, collector sent back`, '2:31 pm')
    setCount(houses.length)
  }
  function run() {
    if (still) return finish()
    reset()
    let i = 0
    let done = 0
    const steps = houses.length + 14
    timer = window.setInterval(() => {
      moveTruck(at(Math.min(1, i / houses.length)))
      if (i < houses.length) {
        const h = houses[i]
        if (i === MISS) {
          mark(h, 'miss')
          log('var(--bad)', `${h.name} missed`, clock(i))
          const when = i
          setTimeout(() => {
            const mr = map!.getBoundingClientRect()
            const hr = h.r.getBoundingClientRect()
            bubble.style.left = Math.max(8, Math.min(mr.width - 220, hr.left - mr.left + 18)) + 'px'
            bubble.style.top = Math.max(8, hr.top - mr.top - 64) + 'px'
            bubble.classList.add('on')
            log('var(--accent)', 'Report sent by the resident', clock(when + 2))
          }, 700)
        } else {
          mark(h, 'done')
          done++
          if (i % 5 === 0) log('var(--good)', `${h.name} collected`, clock(i))
        }
      }
      if (i === steps - 4) {
        mark(houses[MISS], 'done')
        done++
        bubble.classList.remove('on')
        log('var(--good)', `${houses[MISS].name} fixed, collector sent back`, '2:31 pm')
      }
      setCount(done)
      if (++i > steps) clearInterval(timer)
    }, 140)
  }
  const mo = new IntersectionObserver(
    (es) => {
      if (es[0].isIntersecting) {
        run()
        mo.disconnect()
      }
    },
    { threshold: 0.4 },
  )
  mo.observe(map)
  q('[data-replay]', grid)!.addEventListener('click', run)
}

/* 10. Impact: each card's picture plays once when the section comes into view.
   The arc and the day line show the real numbers; the bars and the field of homes are pictures. */
const impact = q('[data-impact]')
const field = impact && q('[data-field]', impact)
if (field) {
  const n = 70
  // Light the homes in a loose wave from the left, so it reads as homes joining, not a progress bar
  for (let i = 0; i < n; i++) {
    const d = document.createElement('i')
    const col = i % 14
    d.style.setProperty('--d', `${(col * 0.07 + Math.random() * 0.5).toFixed(2)}s`)
    if (i === 23 || i === 51) d.className = 'alt'
    field.append(d)
  }
}
if (impact) qa<HTMLElement>('.h-bars i', impact).forEach((b, i) => b.style.setProperty('--i', String(i)))
document.addEventListener('swas:stats', (e) => {
  const s = (e as CustomEvent<Stats>).detail
  if (!impact || !Object.values(s).some((v) => typeof v === 'number')) return
  const play = () => {
    if (typeof s.verifiedPct === 'number') q<SVGPathElement>('[data-arc]', impact)!.style.strokeDashoffset = String(100 - clamp(s.verifiedPct, 0, 100))
    if (typeof s.replyHours === 'number') {
      const at = `${(clamp(s.replyHours / 24) * 100).toFixed(1)}%`
      q('[data-day-fill]', impact)!.style.width = at
      q('[data-day-pin]', impact)!.style.left = at
    }
    impact.classList.add('go')
  }
  const io = new IntersectionObserver(
    (es) => {
      if (es[0].isIntersecting) {
        play()
        io.disconnect()
      }
    },
    { threshold: 0.25 },
  )
  io.observe(q('.h-bento', impact)!)
})

/* Buttons lean towards the mouse a little */
if (!still)
  qa('.h-mag').forEach((b) => {
    b.addEventListener('mousemove', (e) => {
      const r = b.getBoundingClientRect()
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.2}px,${(e.clientY - r.top - r.height / 2) * 0.3}px)`
    })
    b.addEventListener('mouseleave', () => {
      b.style.transform = ''
    })
  })
