/* Where the camera stands and where every part lies, for each moment of the page.  (MIT)
   Nothing here knows a pixel of the layout: every scene gets its room, a rectangle that the words leave free, and the camera goes so far away that the things just fill it.
   The camera is a crop of one large picture: S pixels for a slope of 1, its middle at (cx, cy). So the still picture can lie exactly under the live robot with some lines of CSS. */
import {BOUGHT, FLOOR, LEGS, MODEL, PARTS, SIZE, crouch, posed} from './dog.js'
import {HERO} from './model/hero.js'
import {LIFT, UP} from './plug.js'
import {add, clamp, dot, ease, lerp, look, mix3, qabout, qmul, turnv} from './math.js'

const U = .001, Z = [0, 0, 1]
export const dirs = az => ({C: [Math.cos(az), Math.sin(az), 0], R: [-Math.sin(az), Math.cos(az), 0]})
/** It stands in the middle; dip: so many mm deep in its knees. */
export const rest = (S, dip = 0) => ({body: {p: [0, 0, (S.stand - dip) * U], q: [1, 0, 0, 0]}, joints: crouch(S, dip)})
/** One leg swings out at its hip, k: 0..1. */
export const swing = (joints, leg, k) => joints.map((x, i) => i === 3 * leg + 1 ? x - .5 * k : x)
export const meshOf = (part, servo) => part.servo ? MODEL.things.meshes[servo] : MODEL.dogs[servo].meshes[part.mesh] || MODEL.things.meshes[part.mesh === 'battery' ? 'battery2' : part.mesh]
const eyeOf = (at, az, el, d) => [at[0] + d * Math.cos(el) * Math.cos(az), at[1] + d * Math.cos(el) * Math.sin(az), at[2] + d * Math.sin(el)]

/** The scenes along the page, in windows of scrolling; and the places where it comes to rest. */
export const SCENES = {open: [.06, .92], lay: [1.06, 1.9], take: [2.12, 2.86], close: [2.5, 3.08], plug: [2.5, 3.14], leave: [3.34, 3.94], stand: 4.06}
export const STOPS = [0, 1, 2, 3.2, 4.2], PLUG = STOPS[3]
/** How far apart it is, and how far the parts lie on the floor. */
export const dipAt = s => 16 * Math.sin(Math.PI * clamp((s - 3.84) / .2)) ** 2      // it lands on its legs
export const apartAt = s => ease(s, ...SCENES.open) * (1 - clamp((s - SCENES.close[0]) / (SCENES.close[1] - SCENES.close[0]))), layAt = s => s < 2.06 ? clamp((s - SCENES.lay[0]) / (SCENES.lay[1] - SCENES.lay[0])) : 1 - clamp((s - SCENES.take[0]) / (SCENES.take[1] - SCENES.take[0]))

// ------------------------------------------------------------------ the first window
export const hero = (room, k) => { const H = HERO[k], S = Math.min(room.w / H.w, room.h / H.h); return {S, az: H.az, el: H.el, dist: H.dist, at: [0, 0, H.at], cx: room.x + room.w / 2 + H.x * S, cy: room.y + room.h / 2 + H.y * S} }

// ------------------------------------------------------------------ apart: the way of every part stands in dog.js
/** The way of a part when the dog is t (0..1) apart, mm. high: a phone has its room above, not beside. */
export function apart(part, t, high) {
  const w = part.way, k = ease(t, w.wait, w.wait + .64); if (!k) return [0, 0, 0]
  const {f, s} = LEGS[part.leg >= 0 ? part.leg : part.of ?? 0], [x, y, z] = high ? w.high : w.wide, turn = part.leg >= 0 || part.servo
  if (w.bow) { const b = Math.sin(Math.PI * k); return [x * k + w.bow[0] * b, y * k + w.bow[1] * b, z * k + w.bow[2] * b] }
  return turn ? [x * f * k, y * s * k, z * k] : [x * k, y * k, z * k]
}
/** Only so far as one sees into it: for the change of the servos. All parts of a leg go the same share of their way, so a servo comes out of the open side of its thigh and not through a wall. */
const HALF = .55
export const ajar = part => { const d = apart(part, 1, false); return d.map(v => v * (part.leg >= 0 ? HALF : Math.min(1, 92 / Math.hypot(...d, 1)))) }

/** Where one plugs in, the boards and the lid hang over it: how high, mm. */
export const raised = part => LIFT[part.way.deck] || 0

// ------------------------------------------------------------------ on the floor, seen from straight above
export const byAxes = (x, y, z) => { const t = x[0] + y[1] + z[2]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [s / 4, (y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s] } if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [(y[2] - z[1]) / s, s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s] } if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(z[0] - x[2]) / s, (y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s] } const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(x[1] - y[0]) / s, (z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4] }
const base = qabout(Z, Math.PI / 2), FLAT = [1, 0, 0, 0], FRONT = byAxes([0, 0, 1], [1, 0, 0], [0, 1, 0]), BACK = byAxes([0, 0, -1], [-1, 0, 0], [0, 1, 0]), SIDE = {1: byAxes([-1, 0, 0], [0, 0, 1], [0, 1, 0]), [-1]: byAxes([1, 0, 0], [0, 0, -1], [0, 1, 0])}
const LIES = {nose: FRONT, window: FRONT, camera: FRONT, shoulder0: FRONT, shoulder1: BACK, tail: BACK, backPlate: BACK, cap: BACK, latch: BACK, plug: BACK, stop: base, usbPlug: SIDE[1], fork: FRONT, shin: BACK}, OUTSIDE = /^(thigh|heel|bayCover|ring)/
const partOf = Object.fromEntries(PARTS.map(p => [p.id, p])), kindOf = id => partOf[id]?.servo ? 'servo' : id.replace(/\d$/, '')
/** Everything a part needs to lie down: its middle, its turn, its size on the floor (m). */
function flat(id, servo) {
  const part = partOf[id], n = kindOf(id), m = part ? meshOf(part, servo) : MODEL.things.meshes[id], s = (part?.m || [1, 1, 1]).slice()
  const q = qmul(base, part?.servo ? SIDE[-1] : OUTSIDE.test(n) ? SIDE[s[1]] : n === 'cover' ? SIDE[-s[1]] : LIES[id] || (n === 'fork' && s[0] < 0 ? BACK : LIES[n]) || FLAT)
  const c = turnv(q, [0, 1, 2].map(i => (m.lo[i] + m.hi[i]) / 2 * s[i] * U)), a = [0, 1, 2].map(i => turnv(q, [0, 1, 2].map(j => i === j ? (m.hi[j] - m.lo[j]) / 2 * U : 0))), e = [0, 1, 2].map(i => Math.abs(a[0][i]) + Math.abs(a[1][i]) + Math.abs(a[2][i]))
  return {q, c, w: 2 * e[1], h: 2 * e[0], z: e[2]}
}
const NEAR = .011, WORD = 12                  // m between two parts; pixels between a word and what it stands over
/** The floor plan for a room, in pixels: the arrangement that shows things largest. -> {k: pixels for a metre, at: id -> {p, q}, names, w, h} */
export function plan(room, word, far, servo) {
  const seen = new Map(), leaf = id => { if (!seen.has(id)) seen.set(id, flat(id, servo)); return seen.get(id) }
  const size = (t, col) => { if (typeof t === 'string') return leaf(t); const a = t.map(x => size(x, !col)), g = NEAR * (a.length - 1), sum = k => a.reduce((s, q) => s + q[k], g), most = k => Math.max(...a.map(q => q[k])); return col ? {w: most('w'), h: sum('h')} : {w: sum('w'), h: most('h')} }
  const G = (name, of) => ({name, of, ...size(of, true), px: (word.w[name] || 0) + 14}), line = word.h + WORD, wide = (c, k) => Math.max(...c.map(g => Math.max(g.w * k, g.px))), pro = G('program', [['phone']]), gui = G('guide', [['guide']])
  // each arrangement: rows of columns of groups
  const plans = [G('parts', FLOOR.printed)].flatMap(p => FLOOR.bought.map(b => G('list', b)).flatMap(b => [[[[p], [pro, gui], [b]]], [[[p]], [[pro, gui], [b]]], [[[p]], [[pro], [gui], [b]]], [[[p], [pro, gui]], [[b]]]]))
  let best = null
  for (const R of plans) {
    const need = k => ({w: Math.max(...R.map(r => r.reduce((s, c) => s + wide(c, k), far * (r.length - 1)))), h: R.reduce((s, r) => s + Math.max(...r.map(c => c.reduce((h, g) => h + g.h * k + line, far * (c.length - 1)))), far * (R.length - 1))})
    let lo = 50, hi = 4000; for (let i = 0; i < 24; i++) { const k = (lo + hi) / 2, n = need(k); n.w <= room.w && n.h <= room.h ? lo = k : hi = k }
    if (!best || lo > best.k * 1.02) best = {k: lo, R, ...need(lo)}
  }
  const {k, R} = best, at = new Map(), names = {}, H = Math.min(room.h, best.h * 1.12)
  // x to the right, y down, both from the upper left corner of the room, m
  const put = (t, col, x, y, w, h) => {
    if (typeof t === 'string') { const f = leaf(t), X = x + f.w / 2, Y = y + (t === 'list' ? f.h : h) / 2; return at.set(t, {p: [Y - f.c[0], X - f.c[1], f.z - f.c[2]], q: f.q, c: f.c, x: X, y: Y, w: f.w, h: f.h}) }
    const a = t.map(s => size(s, !col)), key = col ? 'h' : 'w', free = (col ? h : w) - a.reduce((s, q) => s + q[key], 0), g = a.length > 1 ? free / (a.length - 1) : 0; let o = 0
    t.forEach((c, i) => { col ? put(c, false, x, y + o, w, a[i].h) : put(c, true, x + o, y, a[i].w, h); o += a[i][key] + g })
  }
  let y = 0; const gapY = R.length > 1 ? (H - R.reduce((s, r) => s + Math.max(...r.map(c => c.reduce((h, g) => h + g.h * k + line, far * (c.length - 1)))), 0)) / (R.length - 1) : 0
  for (const r of R) {
    const tall = R.length > 1 ? Math.max(...r.map(c => c.reduce((h, g) => h + g.h * k + line, far * (c.length - 1)))) : H, free = room.w - r.reduce((s, c) => s + wide(c, k), 0), only = r.length === 1, g = only ? 0 : free / (r.length - 1); let x = 0
    for (const c of r) {
      const w = only ? room.w : wide(c, k), loose = tall - c.reduce((h, q) => h + q.h * k + line, 0), between = c.length > 1 ? loose / (c.length - 1) : 0; let yy = y
      for (const q of c) { const h = c.length > 1 ? q.h * k : tall - line; names[q.name] = [x, yy]; put(q.of, true, x / k, (yy + line) / k, q.name === 'parts' || q.name === 'list' ? w / k : q.w, h / k); yy += line + h + between }
      x += w + g
    }
    y += tall + gapY
  }
  const mid = [H / 2 / k, room.w / 2 / k]; for (const f of at.values()) { f.p[0] -= mid[0]; f.p[1] -= mid[1]; f.x -= mid[1]; f.y -= mid[0] }
  return {k, at, names, w: room.w / k, h: H / k, H}
}

// ------------------------------------------------------------------ the camera
/** So far away, and so placed, that the points fill the room. */
function framed(points, room, S, az, el, fill = 1) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  for (const p of points) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]) }
  const at = lo.map((v, i) => (v + hi[i]) / 2); let dist = 3, box
  for (let i = 0; i < 9; i++) {
    const eye = eyeOf(at, az, el, dist), v = look(eye, at); box = [1e9, 1e9, -1e9, -1e9]
    for (const p of points) { const z = -(v[2] * p[0] + v[6] * p[1] + v[10] * p[2] + v[14]), x = (v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12]) / z * S, y = -(v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13]) / z * S; box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] }
    if (i < 8) dist *= Math.max((box[2] - box[0]) / (room.w * fill), (box[3] - box[1]) / (room.h * fill))
  }
  return {S, az, el, dist, at, cx: room.x + room.w / 2 - (box[0] + box[2]) / 2, cy: room.y + room.h / 2 - (box[1] + box[3]) / 2}
}
/** Points of a dog that comes apart, so high that nothing of it hangs under the floor. */
const above = L => { const low = L.reduce((a, p) => Math.min(a, p[2]), 0); return low ? L.map(p => [p[0], p[1], p[2] - low]) : L }
export const corners = (g, m) => { const o = []; for (const x of [m.lo[0], m.hi[0]]) for (const y of [m.lo[1], m.hi[1]]) for (const z of [m.lo[2], m.hi[2]]) o.push(add(g.p, turnv(g.q, [x * g.s[0], y * g.s[1], z * g.s[2]]))); return o }

/** The lamp stays at the upper left of the picture. */
const lamp = (az, l, c) => { const {C, R} = dirs(az); return [C[0] * c - R[0] * l, C[1] * c - R[1] * l, .95] }

/** The whole dog, standing, for a room of another page. */
export function portrait(room, servo, az = .62, el = .15) {
  const D = SIZE[servo], pose = rest(D), P = posed(pose.body, pose.joints, D, D, MODEL.dogs[servo].places), c = framed(PARTS.flatMap(part => corners(P.get(part.id), meshOf(part, servo))), room, 900, az, el, .94)
  return {...c, eye: eyeOf(c.at, az, el, c.dist), light: lamp(az, .3, .42)}
}
/** All cameras of a page for one size of window and one dog. rooms: {hero, film, laid, plug, roam, end}. pages: how the phone sees the dog, on a page of 390 x 845 */
export function cameras(rooms, k, servo, word, far) {
  const D = SIZE[servo], pose = rest(D), P = posed(pose.body, pose.joints, D, D, MODEL.dogs[servo].places), high = k === 'tall', h = hero(rooms.hero, k), S = h.S, all = e => above(PARTS.flatMap(part => { const g = P.get(part.id); return corners({...g, p: add(g.p, apart(part, e, high), U)}, meshOf(part, servo)) }))
  const floor = plan(rooms.laid, word, far, servo), FAR = 24, up = {S: floor.k * FAR, dist: FAR, az: h.az, el: 1.5704, at: [0, 0, 0], cx: rooms.laid.x + rooms.laid.w / 2, cy: rooms.laid.y + floor.H / 2}
  const light = {apart: {r: .5, high: .42, l: .3, c: .42}, laid: {r: .58 * Math.hypot(floor.w, floor.h), high: .06, l: .34, c: -.34}, stand: {r: .34, high: .22, l: .62, c: .5}, plug: {r: .37, high: .3, l: .3, c: .42}}, [l0, l1] = SCENES.lay, [t0, t1] = SCENES.take
  const open = framed(all(1), rooms.film, S, high ? .5 : .72, high ? .24 : .36), swung = LEGS.map((_, leg) => posed(pose.body, swing(pose.joints, leg, 1), D, D, MODEL.dogs[servo].places)), hung = PARTS.flatMap(part => { const g = (swung[part.leg] || P).get(part.id); return corners({...g, p: add(g.p, [0, 0, raised(part) + UP], U)}, meshOf(part, servo)) }), plugs = framed([...hung, [0, 0, 0]], rooms.plug, S, high ? .98 : .56, high ? .36 : .38, high ? .98 : .96), stand = framed(all(0), rooms.end, S, high ? .5 : .62, .15, high ? .98 : .74)
  const back = framed(all(1), rooms.plug, S, plugs.az, high ? .3 : .38, .98), {R} = dirs(open.az), from = part => { const g = P.get(part.id); return dot(add(g.p, apart(part, 1, high), U), R) }, inRow = L => L.sort((a, b) => from(a) - from(b)).map(p => p.id), order = {printed: inRow(PARTS.filter(p => !p.servo && floor.at.has(p.id) && !BOUGHT.includes(p.id))), servos: inRow(PARTS.filter(p => p.servo))}
  const front = [0, 1].map(s => [(D.nose + D.shin * (s ? .75 : .1)) * U, 0, 0]), still = c => ({...c, eye: eyeOf(c.at, c.az, c.el, c.dist), light: lamp(c.az, .3, .42)}), pages = {what: still(framed([...all(0), ...front], {x: 10, y: 172, w: 370, h: 594}, 900, .82, .63, .96)), drive: still(framed(all(0), {x: 12, y: 78, w: 366, h: 441}, 900, Math.PI + .42, .52, .9))}
  return {floor, order, pages, roam: {...framed(all(0), rooms.roam, S, plugs.az - .06, .3, high ? .92 : .86), ...light.stand}, keys: [{s: 0, ...h, ...light.stand}, {s: .06, ...h, ...light.stand}, {s: .66, ...open, ...light.apart}, {s: l0, ...open, ...light.apart}, {s: lerp(l0, l1, .62), ...up, ...light.laid}, {s: lerp(t0, t1, .3), ...up, ...light.laid}, {s: lerp(t0, t1, .86), ...back, ...light.apart}, {s: SCENES.plug[1], ...plugs, ...light.plug}, {s: SCENES.leave[0], ...plugs, ...light.plug}, {s: SCENES.stand, ...stand, ...light.stand}]}
}
/** One key on the way to another. From the eye of a person up to a view without perspective: how large it is and how far away it is go their own ways, so nothing swells in between. */
function between(a, b, t) {
  const m = q => lerp(a[q], b[q], t), g = q => Math.exp(lerp(Math.log(a[q]), Math.log(b[q]), t)), S = g('S')
  return {S, dist: S / Math.exp(lerp(Math.log(a.S / a.dist), Math.log(b.S / b.dist), t)), az: m('az'), el: m('el'), at: mix3(a.at, b.at, t), cx: m('cx'), cy: m('cy'), r: m('r'), l: m('l'), c: m('c'), high: g('high')}
}
/** The camera at a place of the page. bump: so much further away; roam: 0..1, how far it follows the dog that walks where one had plugged in. */
export function camera({keys, roam: free}, s, bump = 1, roam = 0) {
  let i = keys.findIndex(q => q.s > s); if (i < 0) i = keys.length
  const a = keys[Math.max(0, i - 1)], b = keys[Math.min(keys.length - 1, i)]; let q = between(a, b, b.s > a.s ? ease(s, a.s, b.s) : 0); if (roam > 0) q = between(q, free, roam)
  const dist = q.dist * bump; return {...q, dist, light: lamp(q.az, q.l, q.c), eye: eyeOf(q.at, q.az, q.el, dist), focus: [0, 0, q.r]}
}
