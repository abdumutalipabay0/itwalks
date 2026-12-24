/* Leg length across, total weight up, three zones, and a dot that is the robot. Drag it with a mouse or a finger, or move it with the arrow keys.
   Plain SVG, no library. It knows nothing about servos: ask.js says where the zones are, lab.js what a move means.  (MIT)

   const c = createChart(box, {move(leg, kg), done(leg, kg), reset()})      // move: while it is dragged, done: let go, or a key; reset: Home key or double click
   c.set({chart, span, leg, kg, ours, busy, level})      // chart: from limits(), it may still be growing; span: the leg lengths it will reach; ours: nobody has given a number yet, so the dot is hollow */
import {between, zone, ZONES, kg as weight, exact, cm} from './ask.js'

const NS = 'http://www.w3.org/2000/svg', clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const make = (tag, attr = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attr) e.setAttribute(k, attr[k]); if (text !== undefined) e.textContent = text; return e }
/** Round steps for an axis: about n of them. */
export const steps = (a, b, n) => { const raw = (b - a) / n, p = 10 ** Math.floor(Math.log10(raw)), u = [1, 2, 5, 10].find(k => k * p >= raw) * p, o = []; for (let v = Math.ceil(a / u - 1e-9) * u; v <= b + 1e-9; v += u) o.push(+v.toFixed(6)); return o }

export function createChart(box, on = {}) {
  const svg = make('svg', {role: 'group', 'aria-label': 'How heavy it may be, for each leg length'}), back = make('g', {'aria-hidden': 'true'}), tip = make('g', {'aria-hidden': 'true', class: 'tip', visibility: 'hidden'}), dot = make('g', {class: 'dot', role: 'slider', tabindex: 0, 'aria-label': 'Your robot on the chart. Up and down arrows change the total weight, left and right the leg length.', 'aria-orientation': 'vertical'})
  const guide = make('g', {'aria-hidden': 'true', class: 'guide'}), table = document.createElement('table'), aside = document.createElement('div')
  aside.className = 'vh'; aside.append(table); svg.append(back, guide, tip, dot); box.append(svg, aside)      // a table alone does not shrink to a pixel
  // made once: a finger that holds the dot loses it when the circle under it is replaced
  dot.append(make('circle', {r: 24, class: 'reach'}), make('circle', {r: 15, class: 'halo'}), make('circle', {r: 8.5, class: 'core'}), make('path', {d: 'M-3.5 -20L0 -24L3.5 -20M-3.5 20L0 24L3.5 20M-20 -3.5L-24 0L-20 3.5M20 -3.5L24 0L20 3.5', class: 'arrows'})); dot.classList.add('off')
  const L = 38, R = 8, T = 10, B = 34
  let W = 0, H = 0, s = null, X0 = 0, X1 = 1, Y1 = 1, held = null, used = false
  const X = v => L + (v - X0) / (X1 - X0) * (W - L - R), Y = v => H - B - v / Y1 * (H - T - B), legAt = x => X0 + (x - L) / (W - L - R) * (X1 - X0), kgAt = y => (H - B - y) / (H - T - B) * Y1

  /** The axes stay where they are while the dot is held, or it would run away from the finger. */
  function frame() {
    const P = s.chart, top = Math.max(...P.map(p => Math.max(p.holds ?? 0, p.bare)))
    X0 = Math.min(P[0].leg, s.leg, ...s.span || []); X1 = Math.max(P.at(-1).leg, s.leg, ...s.span || [])
    const low = Math.min(...P.map(p => Math.max(p.holds ?? 0, p.bare))), at = between(P, s.leg)
    // short legs carry a lot: without a cap the rest of the picture would be squeezed flat
    Y1 = Math.max(Math.min(top * 1.12, Math.max(2.4 * at.holds, 1.6 * low)), s.kg * 1.18, at.holds * 1.25, at.bare * 1.6)
  }
  function paint() {
    if (!W || !s) return
    back.replaceChildren(); guide.replaceChildren()
    const top = T, floor = H - B, id = 'chart-hatch'
    const defs = make('defs'), h = make('pattern', {id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)'}); h.append(make('rect', {width: 6, height: 6, fill: '#eef1f4'}), make('line', {x1: 0, y1: 0, x2: 0, y2: 6, stroke: '#cfd6de', 'stroke-width': 2}))
    const cut = make('clipPath', {id: 'chart-clip'}); cut.append(make('rect', {x: L, y: top, width: W - L - R, height: floor - top, rx: 6})); defs.append(h, cut); back.append(defs)
    const g = make('g', {'clip-path': 'url(#chart-clip)'}); back.append(g)
    g.append(make('rect', {x: L, y: top, width: W - L - R, height: floor - top, class: 'z none'}))
    if (s.chart.length > 1) {
      const A0 = s.chart[0].leg, A1 = s.chart.at(-1).leg, xs = s.chart.map(p => p.leg), P = xs.map(v => between(s.chart, v)), path = (k, close) => P.map((p, i) => `${i ? 'L' : 'M'}${X(p.leg)} ${Y(p[k])}`).join('') + (close ? `L${X(A1)} ${floor + 9}L${X(A0)} ${floor + 9}Z` : '')
      g.append(make('rect', {x: X(A0), y: top, width: X(A1) - X(A0), height: floor - top, class: 'z sinks'}))
      // each zone lies on the one above it, so there are no seams; a white line keeps neighbours apart
      for (const [k, cls] of [['holds', 'doubtful'], ['race', 'race'], ['bare', 'bare']]) g.append(make('path', {d: path(k, true), class: 'z ' + cls, ...k === 'bare' && {fill: `url(#${id})`}}), make('path', {d: path(k), class: 'seam'}))
      g.append(make('path', {d: path('holds'), class: 'limit'}))
      const names = {sinks: ['sinks'], doubtful: ['stands, walking doubtful', 'walking doubtful', 'doubtful'], race: ['worth a race'], bare: ['lighter than its servos and legs', 'servos and legs alone']}
      for (const [k, up, down] of [['sinks', () => Y1, p => p.holds], ['doubtful', p => p.holds, p => p.race], ['race', p => p.race, p => p.bare], ['bare', p => p.bare, () => 0]]) {
        // the name goes where the zone is thickest and the words fit into it
        let best = null
        for (const t of names[k]) {
          const wide = t.length * 6.3
          for (let x = X(A0) + 8 + wide / 2; x <= X(A1) - 8 - wide / 2; x += 6) {
            const at = [x - wide / 2, x, x + wide / 2].map(v => between(s.chart, legAt(v))), a = Math.max(top, ...at.map(p => Y(up(p)))), b = Math.min(floor, ...at.map(p => Y(down(p)))), y = (a + b) / 2
            const cross = x - wide / 2 < X(s.leg) + 6 && Math.abs(y - Y(s.kg)) < 11 || Math.abs(x - X(s.leg)) < wide / 2 + 6 && y > Y(s.kg), near = Math.abs(x - X(s.leg)) < wide / 2 + 14 && Math.abs(y - Y(s.kg)) < 22 || Math.abs(x - X(s.leg) - 55) < wide / 2 + 62 && Math.abs(y - Y(between(s.chart, s.leg).holds)) < 18, room = b - a - (near ? 60 : cross ? 40 : 0)
            if (b - a > 17 && (!best || room > best.room + .5)) best = {t, x, y, room}
          }
          if (best && best.room > 0) break
        }
        if (best && best.room > -45) back.append(make('text', {x: best.x, y: best.y + 4, class: 'name', 'text-anchor': 'middle'}, best.t))
      }
    }
    for (const v of steps(0, Y1, 4)) if (Y(v) > top + 4) back.append(make('text', {x: L - 7, y: Y(v) + 4, class: 'tick', 'text-anchor': 'end'}, String(v)))
    const legs = steps(X0 * 100, X1 * 100, W < 330 ? 4 : 6)
    for (const v of legs) if (X(v / 100) < W - R - 4) back.append(make('text', {x: X(v / 100), y: floor + 16, class: 'tick', 'text-anchor': 'middle'}, String(v)))
    back.append(make('text', {x: L, y: H - 3, class: 'axis'}, 'leg length in cm'), make('text', {x: -(top + floor) / 2, y: 10, class: 'axis', 'text-anchor': 'middle', transform: 'rotate(-90)'}, 'total weight in kg'))
    point()
  }
  function point() {
    const x = X(clamp(s.leg, X0, X1)), y = Y(clamp(s.kg, 0, Y1)), p = between(s.chart, s.leg), floor = H - B
    guide.replaceChildren(make('path', {d: `M${L} ${y}H${x}V${floor}`, class: 'cross'}))
    if (p && p.holds > p.bare && Y(p.holds) >= T) {      // how far is it to the limit? the answer of the sentence, in the picture
      const q = Y(p.holds), t = weight(p.holds), right = x < W - R - 118
      guide.append(make('line', {x1: x, x2: x, y1: y, y2: q, class: 'gap'}), make('circle', {cx: x, cy: q, r: 3.5, class: 'at'}))
      if (Math.abs(q - y) > 20) guide.append(make('text', {x: x + (right ? 9 : -9), y: clamp(q - 7, T + 12, floor), class: 'limit-text', 'text-anchor': right ? 'start' : 'end'}, `stands up to ${t}`))
      const w = Y(p.race)                     // and to the end of the green
      if (p.race > 1.05 * p.bare && p.race < p.holds * .97 && Math.abs(w - y) > 13 && Math.abs(w - q) > 20) guide.append(make('circle', {cx: x, cy: w, r: 3.5, class: 'at'}), make('text', {x: x + (right ? 9 : -9), y: w - 6, class: 'limit-text', 'text-anchor': right ? 'start' : 'end'}, `green up to ${weight(p.race)}`))
    }
    dot.classList.toggle('ours', !!s.ours); dot.classList.toggle('used', used); dot.classList.remove('off')
    dot.setAttribute('transform', `translate(${x} ${y})`)
    const z = zone(s.chart, s.leg, s.kg)
    dot.setAttribute('aria-valuemin', 0); dot.setAttribute('aria-valuemax', +Y1.toFixed(1)); dot.setAttribute('aria-valuenow', +s.kg.toFixed(2)); dot.setAttribute('aria-valuetext', `${exact(s.kg)}, legs of ${cm(s.leg)}${s.level || z ? ': ' + ZONES[s.level || z].toLowerCase() : ''}`)
  }
  /** What the picture says, for people who cannot see it. */
  function words() {
    const cap = document.createElement('caption'), head = document.createElement('tr'); cap.textContent = 'Heaviest total weight for each leg length'
    head.append(...['Leg length', 'Stands up to', 'Worth a race up to', 'Servos and legs alone'].map(t => { const e = document.createElement('th'); e.scope = 'col'; e.textContent = t; return e }))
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
    const leg = legAt(x), m = kgAt(y), p = between(s.chart, leg), t = make('text', {x: 0, y: 0}, `${cm(leg)}, ${weight(m)}: ${m < p.bare ? 'not possible' : ZONES[zone(s.chart, leg, m)].toLowerCase()}`)
    tip.replaceChildren(t); tip.removeAttribute('visibility')
    const w = t.getComputedTextLength() + 16, tx = clamp(x - w / 2, 0, W - w), ty = y > T + 34 ? y - 34 : y + 14
    t.setAttribute('x', tx + 8); t.setAttribute('y', ty + 15); tip.prepend(make('rect', {x: tx, y: ty, width: w, height: 22, rx: 6}))
  })
  svg.addEventListener('pointerleave', () => tip.setAttribute('visibility', 'hidden'))
  new ResizeObserver(() => { const r = box.getBoundingClientRect(); if (!r.width || r.width === W && r.height === H) return; W = r.width; H = r.height; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); if (s) { if (!held) frame(); paint() } }).observe(box)

  return {
    get held() { return !!held },
    set(o) {
      const same = s && s.chart === o.chart
      if (held) { if (!same) { s.chart = o.chart; paint(); words() } return }      // the finger knows better where the dot is
      s = {...o}; box.classList.toggle('busy', !!o.busy); svg.classList.toggle('empty', !o.chart.length)
      if (!o.chart.length) { guide.replaceChildren(); dot.classList.add('off'); dot.setAttribute('aria-disabled', 'true'); back.replaceChildren(); return }
      dot.removeAttribute('aria-disabled')
      frame(); paint(); if (!same) words()
    },
  }
}
