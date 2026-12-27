/* Two instruments. The chart: leg length across, or how far out the feet stand, total weight up, the zones, and a dot that is the robot. Drag it with a mouse or a finger, or move it with the
   arrow keys. The gauge: one number on a scale, for the scene. Plain SVG, no library. They know nothing about servos: ask.js says where the zones are, lab.js
   what a move means.  (MIT)

   const c = createChart(box, {move(leg, kg), done(leg, kg), reset()})      // move: while it is dragged, done: let go, or a key; reset: Home key or double click
   c.set({chart, span, leg, kg, out, ours, busy, level})      // out: `leg` is how far out the feet stand; chart: from limits() or onSupply(), it may still be growing; span: the leg lengths it will reach; ours: nobody has given a number yet, so the dot is hollow
   const g = createGauge(box, title); g.set({max, zones: [{to, cls, name}], from, to, text, cls}) */
import {between, zone, ZONES, kg as weight, exact, cm} from './ask.js'

const NS = 'http://www.w3.org/2000/svg', clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const make = (tag, attr = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attr) e.setAttribute(k, attr[k]); if (text !== undefined) e.textContent = text; return e }
/** Round steps for an axis: about n of them. */
export const steps = (a, b, n) => { const raw = (b - a) / n, p = 10 ** Math.floor(Math.log10(raw)), u = [1, 2, 5, 10].find(k => k * p >= raw) * p, o = []; for (let v = Math.ceil(a / u - 1e-9) * u; v <= b + 1e-9; v += u) o.push(+v.toFixed(6)); return o }

const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, GLIDE = 700
/** Half way between two charts of the same leg lengths, so that a limit is seen to fall when the volts fall. */
const mix = (a, b, u) => Object.fromEntries(Object.keys(b).map(k => { const x = Math.max(a[k] ?? (k === 'stand' || k === 'steady' ? a.holds : 0) ?? 0, a.bare), y = Math.max(b[k] ?? 0, b.bare); return [k, k === 'leg' ? b.leg : x + (y - x) * u] }))

/** What goes across, in words. */
const LEG = {axis: 'legs, cm', of: v => `legs of ${v}`, title: 'Leg length', all: 'How heavy it may be, for each leg length', move: 'left and right the leg length'}
const FEET = {axis: 'feet out, cm', of: v => `feet ${v} out`, title: 'Feet out', all: 'How heavy it may be, for each distance of the feet', move: 'left and right how far out the feet stand'}

export function createChart(box, on = {}) {
  const svg = make('svg', {role: 'group'}), back = make('g', {'aria-hidden': 'true'}), tip = make('g', {'aria-hidden': 'true', class: 'tip', visibility: 'hidden'}), dot = make('g', {class: 'dot', role: 'slider', tabindex: 0, 'aria-orientation': 'vertical'}), across = () => s?.out ? FEET : LEG
  const guide = make('g', {'aria-hidden': 'true', class: 'guide'}), table = document.createElement('table'), aside = document.createElement('div')
  aside.className = 'vh'; aside.append(table); svg.append(back, guide, tip, dot); box.append(svg, aside)      // a table alone does not shrink to a pixel
  // made once: a finger that holds the dot loses it when the circle under it is replaced
  dot.append(make('circle', {r: 30, class: 'reach'}), make('circle', {r: 21, class: 'halo'}), make('circle', {r: 12, class: 'core'}), make('path', {d: 'M-5 -22L0 -27L5 -22M-5 22L0 27L5 22M-22 -5L-27 0L-22 5M22 -5L27 0L22 5', class: 'arrows'})); dot.classList.add('off')
  const L = 38, R = 10, T = 30, B = 50
  let W = 0, H = 0, s = null, X0 = 0, X1 = 1, Y1 = 1, held = null, used = false, now = [], gliding = 0      // now: the chart as it is drawn at this moment
  const X = v => L + (v - X0) / (X1 - X0) * (W - L - R), Y = v => H - B - v / Y1 * (H - T - B), legAt = x => X0 + (x - L) / (W - L - R) * (X1 - X0), kgAt = y => (H - B - y) / (H - T - B) * Y1

  /** The axes stay where they are while the dot is held, or it would run away from the finger. A weak supply does not move them either: then one sees the limit fall. */
  function frame() {
    const P = s.chart, most = p => Math.max(p.steady ?? p.holds ?? 0, p.bare), top = Math.max(...P.map(most))
    X0 = Math.min(P[0].leg, s.leg, ...s.span || []); X1 = Math.max(P.at(-1).leg, s.leg, ...s.span || [])
    const low = Math.min(...P.map(most)), at = between(P, s.leg), up = most(at)
    // short legs carry a lot: without a cap the rest of the picture would be squeezed flat
    Y1 = Math.max(Math.min(top * 1.12, Math.max(2.4 * up, 1.6 * low)), s.kg * 1.18, up * 1.25, at.bare * 1.6)
  }
  /** From the chart that is drawn to the new one. */
  function glide() {
    cancelAnimationFrame(gliding)
    const from = now, to = s.chart, t0 = performance.now()
    if (calm || document.hidden || from.length !== to.length || from.length < 2 || from.some((p, i) => p.leg !== to[i].leg) || JSON.stringify(from) === JSON.stringify(to)) { now = to; paint(); return }
    const run = t => { const u = clamp((t - t0) / GLIDE, 0, 1), e = u * u * (3 - 2 * u); now = u < 1 ? to.map((p, i) => mix(from[i], p, e)) : to; paint(u < 1); if (u < 1) gliding = requestAnimationFrame(run) }
    gliding = requestAnimationFrame(run)
  }
  let words_ = []                             // boxes that are taken: {x, y, w, h}, x and y in the middle
  const hits = (x, y, w, h = 20) => words_.some(o => Math.abs(x - o.x) < (w + o.w) / 2 && Math.abs(y - o.y) < (h + o.h) / 2), wide = t => t.length * 9.4 + 6
  function paint(moving) {
    if (!W || !s) return
    back.replaceChildren(); guide.replaceChildren()
    const top = T, floor = H - B
    const defs = make('defs')
    const cut = make('clipPath', {id: 'chart-clip'}); cut.append(make('rect', {x: L, y: top, width: W - L - R, height: floor - top, rx: 14})); defs.append(cut); back.append(defs)
    const g = make('g', {'clip-path': 'url(#chart-clip)'}); back.append(g)
    g.append(make('rect', {x: L, y: top, width: W - L - R, height: floor - top, class: 'z none'}))
    const full = now.length > 1, A0 = now[0].leg, A1 = now.at(-1).leg, xs = now.map(p => p.leg), P = xs.map(v => between(now, v)), fed = full && P.some(p => p.steady > 1.04 * p.holds), path = (k, close) => P.map((p, i) => `${i ? 'L' : 'M'}${X(p.leg)} ${Y(p[k])}`).join('') + (close ? `L${X(A1)} ${floor + 9}L${X(A0)} ${floor + 9}Z` : '')
    if (full) {
      g.append(make('rect', {x: X(A0), y: top, width: X(A1) - X(A0), height: floor - top, class: 'z sinks'}))
      // each zone lies on the one above it, so there are no seams; a white line keeps neighbours apart
      for (const [k, cls] of [['holds', 'doubtful'], ['race', 'race'], ['bare', 'bare']]) g.append(make('path', {d: path(k, true), class: 'z ' + cls}), make('path', {d: path(k), class: 'seam'}))
    }
    const ups = steps(0, Y1, 5), legs = steps(X0 * 100, X1 * 100, W < 430 ? 3 : 5)
    if (full) {
      if (fed) g.append(make('path', {d: path('steady'), class: 'steady'}))
      g.append(make('path', {d: path('holds'), class: 'limit'}))
    }
    for (const v of ups) if (Y(v) > top + 4) back.append(make('text', {x: L - 9, y: Y(v) + 5, class: 'tick', 'text-anchor': 'end'}, String(v)))
    for (const v of legs) if (X(v / 100) < W - R - 4) back.append(make('text', {x: X(v / 100), y: floor + 21, class: 'tick', 'text-anchor': 'middle'}, String(v)))
    back.append(make('text', {x: W - R, y: H - 5, class: 'axis', 'text-anchor': 'end'}, across().axis), make('text', {x: L, y: top - 11, class: 'axis'}, 'weight, kg'))
    words_ = []; point()
    if (!full || moving) return
    const names = {sinks: ['sinks'], drops: ['goes down'], doubtful: ['only stands'], race: ['may walk'], bare: ['servos alone']}
    for (const [k, up, down] of [[fed && s.level !== 'sinks' ? 'drops' : 'sinks', () => Y1, p => p.holds], ['doubtful', p => p.holds, p => p.race], ['race', p => p.race, p => p.bare], ['bare', p => p.bare, () => 0]]) {
      // the name goes where the zone is thickest and nothing else is in the way
      let best = null
      for (const t of names[k]) {
        const w = wide(t)
        for (let x = X(A0) + 6 + w / 2; x <= X(A1) - 6 - w / 2; x += 7) {
          const at = [x - w / 2, x, x + w / 2].map(v => between(now, legAt(v))), a = Math.max(top, ...at.map(p => Y(up(p)))), b = Math.min(floor, ...at.map(p => Y(down(p))))
          if (b - a < 25) continue
          for (const y of [(a + b) / 2, a + 14, b - 13]) if (!hits(x, y, w)) { const room = Math.min(b - a, 80) - Math.abs(y - (a + b) / 2) * .4; if (!best || room > best.room + .5) best = {t, x, y, room} }
        }
        if (best) break
      }
      if (best) { back.append(make('text', {x: best.x, y: best.y + 6, class: 'name', 'text-anchor': 'middle'}, best.t)); words_.push({x: best.x, y: best.y, w: wide(best.t), h: 21}) }
    }
  }
  function point() {
    const x = X(clamp(s.leg, X0, X1)), y = Y(clamp(s.kg, 0, Y1)), p = between(now, s.leg), floor = H - B
    guide.replaceChildren(make('path', {d: `M${L} ${y}H${x}V${floor}`, class: 'cross'}))
    words_ = [{x, y, w: 58, h: 58}, {x: (L + x) / 2, y, w: x - L, h: 3}, {x, y: (y + floor) / 2, w: 3, h: floor - y}]
    // how far is it to the limit? the answer of the sentence, in the picture
    const call = (v, say, cls = '') => {
      const q = Y(v), room = [W - R - x - 14, x - L - 14]
      guide.append(make('circle', {cx: x, cy: q, r: 5, class: 'at ' + cls}))
      // the words stand beside their mark: where no other word is, and if there is a choice not on the limit either
      const spots = say.flatMap(t => [0, 1].filter(k => wide(t) < room[k]).flatMap(side => [q - 14, q + 16, q - 30].map(y => { const w = wide(t); return {t, side, w, y, at: x + (side ? -1 : 1) * (12 + w / 2)} }))).filter(o => o.y > T + 10 && o.y < floor - 10 && !hits(o.at, o.y, o.w, 18))
      const line = (o, k) => { const a = [-1, 1].map(d => between(now, legAt(o.at + d * o.w / 2))).map(p => p[k] === undefined ? NaN : Y(p[k])); return Math.min(...a) < o.y + 10 && Math.max(...a) > o.y - 10 }, best = spots.find(o => !line(o, 'holds') && !line(o, 'steady')) || spots[0]
      if (!best) return
      guide.append(make('text', {x: x + (best.side ? -12 : 12), y: best.y + 6, class: 'limit-text ' + cls, 'text-anchor': best.side ? 'end' : 'start'}, best.t)); words_.push({x: best.at, y: best.y, w: best.w, h: 20})
    }
    if (p) {
      const most = p.steady ?? p.holds, weak = p.steady > p.holds * 1.04, lines = [[p.holds, weak ? 'on this battery ' : 'stand '], [p.race, 'walk ']]
      if (weak && Y(p.steady) >= T) lines.unshift([p.steady, 'good battery ', 'soft'])
      if (most > p.bare && Y(most) >= T) guide.append(make('line', {x1: x, x2: x, y1: y, y2: Y(p.steady !== undefined && s.kg > p.holds ? Math.max(p.holds, p.bare) : most), class: 'gap'}))
      for (const [v, text, cls] of lines) if (v > 1.05 * p.bare && Y(v) >= T && Math.abs(Y(v) - y) > 20 && !(text[0] === 'w' && v > p.holds * .97)) call(v, [weight(v)], cls)
    }
    dot.classList.toggle('ours', !!s.ours); dot.classList.toggle('used', used); dot.classList.remove('off')
    dot.setAttribute('transform', `translate(${x} ${y})`)
    const z = zone(s.chart, s.leg, s.kg)
    dot.setAttribute('aria-valuemin', 0); dot.setAttribute('aria-valuemax', +Y1.toFixed(1)); dot.setAttribute('aria-valuenow', +s.kg.toFixed(2)); dot.setAttribute('aria-valuetext', `${exact(s.kg)}, ${across().of(cm(s.leg))}${s.level || z ? ': ' + ZONES[s.level || z].toLowerCase() : ''}`)
  }
  /** What the picture says, for people who cannot see it. */
  function words() {
    const cap = document.createElement('caption'), head = document.createElement('tr'); cap.textContent = across().all; svg.setAttribute('aria-label', across().all); dot.setAttribute('aria-label', `Your robot on the chart. Up and down arrows change the total weight, ${across().move}.`)
    head.append(...[across().title, 'Stands up to', 'Worth a try up to', 'Servos and legs alone'].map(t => { const e = document.createElement('th'); e.scope = 'col'; e.textContent = t; return e }))
    table.replaceChildren(cap, head, ...s.chart.map(p => { const r = document.createElement('tr'); r.append(...[cm(p.leg), p.holds ? weight(p.holds) : 'never', p.race ? weight(p.race) : 'never', weight(p.bare)].map(t => { const d = document.createElement('td'); d.textContent = t; return d })); return r }))
  }

  const place = e => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  /** To round numbers, and never below what servos and legs weigh. */
  const snap = (leg, m) => { leg = clamp(Math.round(leg * 200) / 200, X0, X1); const p = between(s.chart, leg), u = Y1 < 1 ? .01 : .05; return [leg, clamp(Math.max(Math.round(m / u) * u, p ? p.bare : .05), .02, Y1)] }
  const go = (leg, m, end) => { used = true; [s.leg, s.kg] = snap(leg, m); s.ours = false; s.level = null; point(); on[end ? 'done' : 'move']?.(s.leg, s.kg) }
  dot.addEventListener('pointerdown', e => { if (!s?.chart.length || e.button) return; e.preventDefault(); dot.setPointerCapture(e.pointerId); const [x, y] = place(e); held = {dx: X(s.leg) - x, dy: Y(s.kg) - y, moved: false}; dot.classList.add('held'); tip.setAttribute('visibility', 'hidden'); dot.focus({preventScroll: true}) })
  dot.addEventListener('touchstart', e => { if (s?.chart.length) e.preventDefault() }, {passive: false})      // or the page scrolls away under the finger: touch-action does not reach into an SVG everywhere
  dot.addEventListener('pointermove', e => { if (!held) return; const [x, y] = place(e); held.moved = true; go(legAt(x + held.dx), kgAt(y + held.dy)) })
  const drop = () => { if (!held) return; const {moved} = held; held = null; dot.classList.remove('held'); if (moved) go(s.leg, s.kg, true) }
  dot.addEventListener('pointerup', drop); dot.addEventListener('pointercancel', drop); dot.addEventListener('lostpointercapture', drop)
  svg.addEventListener('click', e => { if (!s?.chart.length || dot.contains(e.target)) return; const [x, y] = place(e); if (x > L && x < W - R && y > T && y < H - B) go(legAt(x), kgAt(y), true) })
  dot.addEventListener('dblclick', () => on.reset?.())
  dot.addEventListener('keydown', e => {
    const k = {ArrowUp: [0, 1], ArrowDown: [0, -1], PageUp: [0, 5], PageDown: [0, -5], ArrowLeft: [-1, 0], ArrowRight: [1, 0]}[e.key]
    if (e.key === 'Home') { e.preventDefault(); on.reset?.(); return }
    if (!k || !s?.chart.length || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault(); const u = Y1 < 1 ? .01 : .05, f = e.shiftKey ? 5 : 1; go(s.leg + k[0] * .005 * f, s.kg + k[1] * u * f, true)
  })
  svg.addEventListener('pointermove', e => {
    const [x, y] = place(e)
    if (held || !s?.chart.length || e.pointerType === 'touch' || dot.contains(e.target) || x < L || x > W - R || y < T || y > H - B) { tip.setAttribute('visibility', 'hidden'); return }
    const leg = legAt(x), m = kgAt(y), p = between(s.chart, leg), t = make('text', {x: 0, y: 0}, `${s.out ? across().of(cm(leg)) : cm(leg)}, ${weight(m)}: ${m < p.bare ? 'not possible' : ZONES[zone(s.chart, leg, m)].toLowerCase()}`)
    tip.replaceChildren(t); tip.removeAttribute('visibility')
    const w = t.getComputedTextLength() + 24, tx = clamp(x - w / 2, 0, W - w), ty = y > T + 46 ? y - 46 : y + 18
    t.setAttribute('x', tx + 12); t.setAttribute('y', ty + 22); tip.prepend(make('rect', {x: tx, y: ty, width: w, height: 32, rx: 9}))
  })
  svg.addEventListener('pointerleave', () => tip.setAttribute('visibility', 'hidden'))
  new ResizeObserver(() => { const r = box.getBoundingClientRect(); if (!r.width || r.width === W && r.height === H) return; W = r.width; H = r.height; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); if (s?.chart.length) { if (!held) frame(); now = s.chart; paint() } }).observe(box)

  return {
    get held() { return !!held },
    set(o) {
      const same = s && JSON.stringify(s.chart) === JSON.stringify(o.chart)
      if (held) { if (!same) { s.chart = now = o.chart; paint(); words() } return }      // the finger knows better where the dot is
      s = {...o}; box.classList.toggle('busy', !!o.busy); svg.classList.toggle('empty', !o.chart.length)
      if (!o.chart.length) { now = []; guide.replaceChildren(); dot.classList.add('off'); dot.setAttribute('aria-disabled', 'true'); back.replaceChildren(); return }
      dot.removeAttribute('aria-disabled')
      frame(); if (W) glide(); else now = o.chart
      if (!same) words()
    },
  }
}

/** A scale with named zones and a bar on it, for the scene: is the value good or bad? The bar glides, so one sees the volts fall. */
export function createGauge(box, title) {
  const e = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x }
  const head = e('p'), name = e('span', '', title), said = e('b'), scale = e('div', 'scale'), names = e('div', 'names'), bar = e('i', 'bar'), pin = e('i', 'pin')
  head.append(name, said); scale.append(bar, pin); box.replaceChildren(head, scale, names)
  let max = 1, was = ''
  const at = v => clamp(v / max, 0, 1) * 100
  return {
    /** max and zones: [{to, cls, name}], from left to right, once per scale. from, to: the ends of the bar, mid: the usual value in between. text: the value in words. cls: how good it is. */
    set({zones, from = 0, to, mid, text, cls, ...o}) {
      if (o.max) max = o.max
      if (o.title) name.textContent = o.title
      if (zones && was !== (was = JSON.stringify([max, zones]))) {
        let a = 0
        scale.replaceChildren(...zones.map(z => { const x = e('i', 'z ' + z.cls); x.style.left = at(a) + '%'; x.style.width = at(z.to) - at(a) + '%'; a = z.to; return x }), bar, pin); a = 0
        names.replaceChildren(...zones.map(z => { const x = e('span', z.cls, z.name); x.style.left = at(a) + '%'; x.style.width = at(z.to) - at(a) + '%'; a = z.to; return x }))
      }
      if (to !== undefined) { bar.style.left = at(from) + '%'; bar.style.right = 100 - at(to) + '%'; bar.hidden = to <= 0; pin.hidden = mid === undefined || to <= 0; if (mid !== undefined) { pin.style.left = at(mid) + '%'; bar.classList.add('wide') } }
      if (text !== undefined) said.textContent = text
      if (cls !== undefined) box.dataset.is = cls
    },
  }
}
