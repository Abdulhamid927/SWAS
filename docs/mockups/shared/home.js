// Home page, round 3: all the scroll and mouse effects. Mockup only.
(() => {
  const wide = () => window.innerWidth > 960
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const prog = (el) => { // 0 when the section's top reaches the top of the screen, 1 when its end does
    const r = el.getBoundingClientRect()
    return clamp(-r.top / (el.offsetHeight - window.innerHeight))
  }

  // 2. Statement: each word lights up as you read down the page
  const lit = document.querySelector('[data-lit]')
  let words = []
  if (lit) {
    lit.innerHTML = lit.textContent.split(' ').map((w) => `<span>${w}</span>`).join(' ')
    words = [...lit.querySelectorAll('span')]
  }

  // 3. The missed week
  const week = document.querySelector('[data-week]')
  const DAYS = [
    { say: 'The bin is full and waiting at the gate.', mc: '#e0a106', bg: '#f1f3ef', fg: '#121714', wait: 'Waiting since this morning' },
    { say: 'No truck. Bags start to pile up beside it.', mc: '#e07a06', bg: '#ece4d8', fg: '#121714', wait: 'Waiting 1 day' },
    { say: 'The smell reaches the gate. Nobody knows who to call.', mc: '#d34e15', bg: '#e2cdbb', fg: '#121714', wait: 'Waiting 2 days' },
    { say: 'Neighbours start a second pile down the road.', mc: '#e0473a', bg: '#3b1a13', fg: '#ffffff', wait: 'Waiting 3 days' },
    { say: 'Someone burns it. And the complaint goes nowhere.', mc: '#ff5a4f', bg: '#1c0c09', fg: '#ffffff', wait: 'Waiting 4 days' },
    { say: 'Monday’s missed pickup shows up on Monday, and it’s fixed the same day.', mc: '#7dffa8', bg: '#063b19', fg: '#ffffff', wait: 'Fixed in about 5 hours' },
  ]
  let wIdx = -1
  function setWeek(i) {
    if (i === wIdx) return; wIdx = i
    const d = DAYS[i], st = week.querySelector('.h-stage')
    st.style.setProperty('--wbg', d.bg); st.style.setProperty('--wfg', d.fg)
    const days = week.querySelector('[data-days]')
    days.style.transform = `translateY(${-i * days.firstElementChild.offsetHeight}px)`
    week.querySelector('[data-say]').textContent = d.say
    week.querySelector('[data-wait]').textContent = d.wait
    week.querySelector('[data-wlbl]').textContent = i === 5 ? 'The same Monday, with SWAS' : 'A missed pickup, without SWAS'
    week.querySelector('[data-meter]').style.setProperty('--mc', d.mc)
    week.querySelectorAll('[data-meter] i').forEach((m, k) => m.classList.toggle('on', i === 5 || k <= i))
    week.querySelectorAll('.right img').forEach((m, k) => m.classList.toggle('on', k === i))
    week.querySelector('[data-stamp]').classList.toggle('on', i >= 2 && i < 5)
    week.querySelector('[data-ok]').classList.toggle('on', i === 5)
  }

  // 5. One scan, up close
  const scan = document.querySelector('[data-scan]')
  const seg = (p, a, b) => clamp((p - a) / (b - a))
  const ease = (t) => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
  function setScan(p) {
    const s = scan.style
    s.setProperty('--z', (1 + 1.7 * ease(seg(p, .1, .5))).toFixed(3))
    s.setProperty('--io', (1 - seg(p, .06, .16)).toFixed(2))
    s.setProperty('--sh', (.35 - .2 * seg(p, .1, .3) + .4 * seg(p, .58, .7)).toFixed(2))
    const b = seg(p, .42, .6)
    s.setProperty('--bo', b > 0 && b < 1 ? 1 : 0)
    s.setProperty('--by', (46 + 9.5 * Math.abs(Math.sin(b * Math.PI * 1.5))).toFixed(2) + '%')
    scan.querySelectorAll('[data-chip]').forEach((c) => c.classList.toggle('on', p > .56 + c.dataset.chip * .05))
    scan.querySelector('[data-end]').classList.toggle('on', p > .82)
  }

  // 6. Step cards: the one underneath shrinks and dims as the next slides over it
  const cards = [...document.querySelectorAll('.scard')]
  function setStack() {
    const vh = window.innerHeight
    cards.forEach((c, i) => {
      const next = cards[i + 1]
      if (!next) return
      const top = parseFloat(getComputedStyle(c).top)
      const t = clamp((vh - next.getBoundingClientRect().top) / (vh - top))
      c.style.transform = `scale(${1 - .06 * t})`
      c.style.filter = `brightness(${1 - .3 * t})`
    })
  }

  let ticking = false
  function frame() {
    ticking = false
    const vh = window.innerHeight
    if (lit) {
      const r = lit.getBoundingClientRect()
      const p = clamp((vh * .85 - r.top) / (r.height + vh * .35))
      const n = Math.round(p * words.length)
      words.forEach((w, k) => w.classList.toggle('on', k < n))
    }
    if (week) setWeek(Math.min(5, Math.floor(prog(week) * 6)))
    if (scan) setScan(prog(scan))
    if (cards.length) setStack()
  }
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame) } }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  frame()

  // 4. Odometer numbers: each digit rolls into place when the section comes into view
  function buildOdo(el) {
    const val = el.dataset.odo, unit = el.dataset.unit
    let k = 0
    el.innerHTML = [...val].map((ch) => {
      if (!/\d/.test(ch)) return `<span>${ch}</span>`
      const col = Array.from({ length: 20 }, (_, j) => `<span>${j % 10}</span>`).join('')
      return `<span class="dg"><span data-d="${ch}" style="transition-delay:${(k++) * 90}ms">${col}</span></span>`
    }).join('') + `<small>${unit}</small>`
  }
  document.querySelectorAll('[data-odo]').forEach(buildOdo)
  const oo = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return
    e.target.querySelectorAll('[data-d]').forEach((s) => { s.style.transform = `translateY(${-(10 + +s.dataset.d)}em)` })
    oo.unobserve(e.target)
  }), { threshold: .5 })
  document.querySelectorAll('[data-odo]').forEach((el) => oo.observe(el))

  // 7. Dashboard: the phone and cards tilt with the mouse
  const tilt = document.querySelector('[data-tilt]')
  if (tilt) {
    const rig = tilt.querySelector('.rig')
    tilt.addEventListener('mousemove', (e) => {
      if (!wide()) return
      const r = tilt.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5
      rig.style.transform = `rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 20).toFixed(2)}deg)`
    })
    tilt.addEventListener('mouseleave', () => { rig.style.transform = '' })
  }

  // 8. Report list: a photo follows the mouse over each line
  const peek = document.querySelector('.h-peek')
  const list = document.querySelector('[data-peeklist]')
  if (peek && list) {
    const img = peek.querySelector('img')
    list.querySelectorAll('.h-item').forEach((it, i) => {
      it.addEventListener('mouseenter', () => {
        img.src = it.dataset.img; peek.style.setProperty('--rot', (i % 2 ? 4 : -4) + 'deg'); peek.classList.add('on')
      })
    })
    list.addEventListener('mouseleave', () => peek.classList.remove('on'))
    list.addEventListener('mousemove', (e) => { peek.style.left = e.clientX + 40 + 'px'; peek.style.top = e.clientY + 'px' })
  }

  // 9. A sample round on the map: houses turn green as the truck passes; one is missed, reported and fixed
  const map = document.querySelector('[data-map]')
  if (map) {
    const NS = 'http://www.w3.org/2000/svg'
    const svg = map.querySelector('svg')
    const route = [[60, 110], [740, 110], [740, 290], [60, 290], [60, 470], [740, 470]]
    const mk = (tag, at) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); svg.appendChild(n); return n }
    // extra side streets for a city feel
    ;[[[400, 30], [400, 110]], [[220, 290], [220, 380]], [[580, 470], [580, 540]], [[740, 290], [790, 290]]].forEach((s) =>
      mk('polyline', { class: 'street', points: s.map((p) => p.join(',')).join(' ') }))
    mk('polyline', { class: 'street', points: route.map((p) => p.join(',')).join(' ') })
    mk('polyline', { class: 'route', points: route.map((p) => p.join(',')).join(' ') })
    // houses on both sides of the three long streets, in the order the truck reaches them
    const NAMES = ['Palm Close', 'Acacia Way', 'Iroko Street']
    const houses = []
    ;[110, 290, 470].forEach((y, row) => {
      const xs = []; for (let x = 110; x <= 690; x += 82) xs.push(x)
      if (row === 1) xs.reverse()
      xs.forEach((x, k) => [-1, 1].forEach((side) => {
        const r = mk('rect', { class: 'hs', x: x - 13, y: y + side * 36 - 10, width: 26, height: 20, rx: 5 })
        const c = mk('circle', { class: 'pop', cx: x, cy: y + side * 36, r: 6 })
        houses.push({ r, c, x, name: `${2 * (k + 1) + (side > 0 ? 1 : 0) + row * 20} ${NAMES[row]}` })
      }))
    })
    const truck = mk('circle', { cx: route[0][0], cy: route[0][1], r: 11, fill: '#d34e15', stroke: '#fff', 'stroke-width': 3 })
    // route length helpers for moving the truck
    const segs = route.slice(1).map((p, i) => ({ a: route[i], b: p, len: Math.hypot(p[0] - route[i][0], p[1] - route[i][1]) }))
    const total = segs.reduce((s, x) => s + x.len, 0)
    const at = (t) => { let d = t * total; for (const s of segs) { if (d <= s.len) { const f = d / s.len; return [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f] } d -= s.len } return route[route.length - 1] }

    const doneEl = map.closest('.grid').querySelector('[data-done]')
    const progEl = map.closest('.grid').querySelector('[data-prog]')
    const feed = map.closest('.grid').querySelector('[data-feed]')
    const bubble = map.querySelector('[data-bubble]')
    map.closest('.grid').querySelector('[data-total]').textContent = houses.length
    const MISS = 25
    const clock = (m) => { const h = 7 + Math.floor((30 + m) / 60), mm = (30 + m) % 60; return `${h}:${String(mm).padStart(2, '0')} am` }
    const log = (color, text, time) => {
      const li = document.createElement('li'); li.innerHTML = `<i style="background:${color}"></i>${text}<time>${time}</time>`
      feed.prepend(li); while (feed.children.length > 4) feed.lastChild.remove()
    }
    let timer = null
    function run() {
      clearInterval(timer); feed.innerHTML = ''; bubble.classList.remove('on')
      houses.forEach((h) => { h.r.setAttribute('class', 'hs'); h.c.setAttribute('class', 'pop') })
      let i = 0, done = 0
      const steps = houses.length + 14
      timer = setInterval(() => {
        const t = Math.min(1, i / houses.length)
        const [x, y] = at(t); truck.setAttribute('cx', x); truck.setAttribute('cy', y)
        if (i < houses.length) {
          const h = houses[i]
          if (i === MISS) {
            h.r.setAttribute('class', 'hs miss'); log('var(--bad)', `${h.name} missed`, clock(i))
            setTimeout(() => {
              const mr = map.getBoundingClientRect(), hr = h.r.getBoundingClientRect()
              bubble.style.left = Math.min(mr.width - 220, hr.left - mr.left + 18) + 'px'; bubble.style.top = (hr.top - mr.top - 64) + 'px'
              bubble.classList.add('on'); log('var(--accent)', 'Report sent by the resident', clock(i + 2))
            }, 700)
          } else {
            h.r.setAttribute('class', 'hs done'); h.c.setAttribute('class', 'pop go'); done++
            if (i % 5 === 0) log('var(--good)', `${h.name} collected`, clock(i))
          }
        }
        if (i === steps - 4) {
          const h = houses[MISS]; h.r.setAttribute('class', 'hs done'); h.c.setAttribute('class', 'pop go'); done++
          bubble.classList.remove('on'); log('var(--good)', `${h.name} fixed, collector sent back`, '2:31 pm')
        }
        doneEl.textContent = done; progEl.style.width = (done / houses.length * 100) + '%'
        if (++i > steps) clearInterval(timer)
      }, 140)
    }
    const mo = new IntersectionObserver((es) => { if (es[0].isIntersecting) { run(); mo.disconnect() } }, { threshold: .4 })
    mo.observe(map)
    map.closest('.grid').querySelector('[data-replay]').addEventListener('click', run)
  }

  // 10. Impact: rings fill and numbers count up when they come into view
  const imp = document.querySelector('.h-rings')
  if (imp) {
    const io = new IntersectionObserver((es) => {
      if (!es[0].isIntersecting) return
      imp.querySelectorAll('[data-ring]').forEach((c) => { c.style.strokeDashoffset = 314 * (1 - +c.dataset.ring) })
      imp.querySelectorAll('[data-count]').forEach((n) => window.countUp && countUp(n))
      io.disconnect()
    }, { threshold: .4 })
    io.observe(imp)
  }

  // Buttons lean towards the mouse a little
  document.querySelectorAll('.h-mag').forEach((b) => {
    b.addEventListener('mousemove', (e) => {
      const r = b.getBoundingClientRect()
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .2}px,${(e.clientY - r.top - r.height / 2) * .3}px)`
    })
    b.addEventListener('mouseleave', () => { b.style.transform = '' })
  })
})()
