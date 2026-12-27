/* Any plug on any pin: the wires, the stand, the phone, and what happens in which second.  (MIT)
   The wires are drawn here from the finished dog: they come up at both ends of its tray and go to the pins of its power board, wherever dog.py has put them. Millimetres. */
import {MAT, MODEL, SIZE} from './dog.js'
import {add, clamp, cross, lerp, norm} from './math.js'
import {GLASS} from './phone.js'

const TWO = 2 * Math.PI, smooth = (t, a, b) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x) }

// ------------------------------------------------------------------ shapes
class Shape {
  v = []; t = []
  put(p, n, mat, u = 0, w = 0) { return this.v.push([...p, ...n, mat, u, w]) - 1 }
  /** A skin along a line. Each row: {p, a, b: half its width and half its thickness, as vectors} */
  skin(rows, mat, sides = 8) {
    const first = this.v.length
    rows.forEach(({p, a, b}, i) => {
      const T = norm(add(rows[Math.min(rows.length - 1, i + 1)].p, rows[Math.max(0, i - 1)].p, -1)), before = rows[Math.max(0, i - 1)], next = rows[Math.min(rows.length - 1, i + 1)], way = Math.hypot(...add(next.p, before.p, -1)) || 1, slope = (Math.hypot(...next.a) - Math.hypot(...before.a)) / way
      for (let k = 0; k < sides; k++) { const c = Math.cos(TWO * k / sides), s = Math.sin(TWO * k / sides), la = Math.hypot(...a) || 1e-6, lb = Math.hypot(...b) || 1e-6, n = norm(add(add(a.map(x => x * c / la ** 2), b, s / lb ** 2), T, -slope / Math.max(la, lb))); this.put(add(add(p, a, c), b, s), n, mat) }
    })
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < sides; k++) { const q = first + i * sides, a = q + k, b = q + (k + 1) % sides; this.t.push(a, b, b + sides, a, b + sides, a + sides) }
  }
  /** A box around c; X, Y, Z: half its edges, as vectors that turn to the right. */
  box(c, X, Y, Z, mat) {
    for (const [n, u, v] of [[X, Y, Z], [Y, Z, X], [Z, X, Y]]) for (const s of [1, -1]) { const o = add(c, n, s), m = norm(n).map(x => x * s), i = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.put(add(add(o, u, a), v, b), m, mat)); s > 0 ? this.t.push(i[0], i[1], i[2], i[0], i[2], i[3]) : this.t.push(i[0], i[2], i[1], i[0], i[3], i[2]) }
  }
}
/** Shapes as draw.load() wants them: 16 bytes a corner, then the triangles. */
function pack(shapes) {
  const all = Object.entries(shapes), verts = all.reduce((n, [, s]) => n + s.v.length, 0), index = all.reduce((n, [, s]) => n + s.t.length, 0), out = new ArrayBuffer(verts * 16 + index * 2), d = new DataView(out), meshes = {}, K = 1 / 60; let nv = 0, nt = 0
  for (const [name, s] of all) {
    meshes[name] = {v: [nv, s.v.length], t: [nt, s.t.length], k: K}
    s.v.forEach(([x, y, z, a, b, c, m, u, w], i) => { const o = (nv + i) * 16;[x, y, z].forEach((q, j) => d.setInt16(o + 2 * j, Math.round(q / K), true)); [a, b, c].forEach((q, j) => d.setInt8(o + 8 + j, Math.round(q * 127))); d.setUint8(o + 11, m); d.setUint16(o + 12, Math.round(clamp(u) * 65535), true); d.setUint16(o + 14, Math.round(clamp(w) * 65535), true) })
    s.t.forEach((q, i) => d.setUint16(verts * 16 + (nt + i) * 2, q, true)); nv += s.v.length; nt += s.t.length
  }
  return [{verts, index, meshes}, out]
}

// ------------------------------------------------------------------ the wires
/** On which of the twelve places of the power board each servo sits: roll, hip, knee of front left, front right, rear left, rear right. In no order: that is the point. */
const PINS = [4, 9, 1, 7, 2, 11, 8, 0, 6, 3, 10, 5], RUNS = 30
export const LIFT = {tray: 46, lid: 98}, ROOT = -14                          // how high the boards and the lid hang while one looks into it; where the wires start
const curve = (a, b, c, d, t) => [0, 1, 2].map(i => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * b[i] + 3 * (1 - t) * t * t * c[i] + t ** 3 * d[i])
/** The wires of a dog, its plug and its stand, for draw.load(): {model, bytes, lines: the way of each wire}. They are drawn for boards that hang LIFT.tray higher than they sit. */
export function wires(name) {
  const D = MODEL.dogs[name], P = D.places.pins, {tray, hull} = D.meshes, out = {}, lines = PINS.map((pin, n) => {
    const leg = n / 3 | 0, k = n % 3, f = leg < 2 ? 1 : -1, s = leg % 2 ? -1 : 1, top = add(P[pin], [0, 0, LIFT.tray + 13]), end = f > 0 ? [tray.hi[0], hull.hi[0]] : [tray.lo[0], hull.lo[0]]
    // up beside the tray, over its edge, and down onto a pin
    const from = [lerp(...end, .4), s * (9 + 11 * k), ROOT], high = LIFT.tray + 24 + 8 * (n * 5 % 4), reach = from[0] - top[0]
    return Array.from({length: RUNS + 1}, (_, i) => curve(from, [from[0] + f * 5, from[1], from[2] + high * 1.15], [top[0] + reach * .12, top[1] + (from[1] - top[1]) * .1, top[2] + high * .56], top, i / RUNS))
  })
  lines.forEach((line, n) => {
    const wire = out['wire' + n] = new Shape()
    for (const w of [-1, 0, 1]) wire.skin(line.map((p, i) => { const T = norm(add(line[Math.min(RUNS, i + 1)], line[Math.max(0, i - 1)], -1)), W = norm(add([0, 1, 0], T, -T[1])), N = cross(T, W); return {p: add(p, W, 2.3 * w), a: W.map(x => x * 1.2), b: N.map(x => x * 1.2)} }), [MAT.rubber, MAT.wire, MAT.horn][w + 1], 6)
  })
  out.end = new Shape(); out.end.box([0, 0, -6.5], [1.25, 0, 0], [0, 3.9, 0], [0, 0, 7], MAT.case)
  // two boards, one through the other, as they lie in the download
  const S = SIZE[name], w = 36, h = S.stand + UP + S.belly; out.stand = new Shape()
  for (const a of [.35, .35 + Math.PI / 2]) out.stand.box([0, 0, h / 2], [w * Math.cos(a), w * Math.sin(a), 0], [-1.7 * Math.sin(a), 1.7 * Math.cos(a), 0], [0, 0, h / 2], MAT.board)
  const [model, packed] = pack(out); return {model, bytes: packed, lines}
}
/** The phone, in the size that the floor plan makes room for: a band of metal, dark glass, and the glass that lives. */
function phone([w, h, z], print) {
  const s = new Shape(), [W, H, T] = [37, 78, 4], N = 12, edge = (inset, r, z, n, mat, out = null) => { const first = s.v.length; for (let c = 0; c < 4; c++) for (let i = 0; i <= N; i++) { const a = Math.PI / 2 * (c + i / N), x = Math.cos(a), y = Math.sin(a), sx = [1, -1, -1, 1][c], sy = [1, 1, -1, -1][c]; s.put([sx * (W - inset - r) + r * x, sy * (H - inset - r) + r * y, z], n || norm([x * out[0], y * out[0], out[1]]), mat) } return [first, 4 * (N + 1)] }
  const band = (A, B) => { for (let i = 0; i < A[1]; i++) { const j = (i + 1) % A[1]; s.t.push(A[0] + i, A[0] + j, B[0] + j, A[0] + i, B[0] + j, B[0] + i) } }, lid = ([o, n], up) => { for (let i = 1; i + 1 < n; i++) up ? s.t.push(o, o + i, o + i + 1) : s.t.push(o, o + i + 1, o + i) }
  // from behind to the front, round at the edges
  const rings = Array.from({length: 7}, (_, i) => { const a = -Math.PI / 2 + Math.PI * i / 6; return edge(1.5 * (1 - Math.cos(a)), 11.5 - 1.5 * (1 - Math.cos(a)), (T - 1.5) * Math.sign(a) + 1.5 * Math.sin(a), null, MAT.keys, [Math.cos(a), Math.sin(a)]) })
  for (let i = 0; i < 6; i++) band(rings[i], rings[i + 1])
  lid(edge(1.5, 10, -T, [0, 0, -1], MAT.keys), false); lid(edge(1.35, 10.2, T + .1, [0, 0, 1], MAT.glass), true)
  const [o, n] = edge(W - w / 2, 9, z, [0, 0, 1], MAT.decalScreen); for (let i = o; i < o + n; i++) { const v = s.v[i]; v[7] = print[0] + (v[0] / w + .5) * print[2]; v[8] = print[1] + (.5 - v[1] / h) * print[3] } lid([o, n], true)
  return s
}
/** What is the same for every dog. */
export const props = () => pack({phone: phone(GLASS, MODEL.print.phone)})

// ------------------------------------------------------------------ what happens when, in seconds
export const UP = 30, ASK = 1.55, STILL = 1.98, DRIVE = [3.02, 8.3], ROUND = DRIVE[1] + 2.1        // how high the stand lifts it, mm; here it waits for somebody who wants to tap; the moment of the still; the thumb is on the stick; when it begins again
/** Which leg, when it swings out, when it is tapped, when it is back: two that one sees well, then the others by themselves. */
export const LEGS = [[1, .06, .75, .9], [0, .95, 1.95, 2.12], [3, 2.12, 2.2, 2.32], [2, 2.36, 2.44, 2.56]]
const PAGE = [2.76, DRIVE[1] + 1.1], TOUCH = [[.16, 1, 0, 0], [.38, 1, 1, 0], [.67, 1, 1, 0], [.75, 1, 1, 1], [.87, 1, 1, 0], [1.05, 1, 0, 0], [ASK + .02, 0, 0, 0], [ASK + .2, 0, 1, 0], [1.87, 0, 1, 0], [1.95, 0, 1, 1], [2.07, 0, 1, 0], [2.25, 0, 0, 0], [2.78, 'knob', 0, 0], [2.94, 'knob', 1, 0], [DRIVE[0], 'knob', 1, 1], [DRIVE[1], 'knob', 1, 1], [DRIVE[1] + .25, 'knob', 0, 0]]
/** The state of the story at a second of it. held: for how many seconds it has waited at ASK; so long the leg swings again and again. */
export function tale(t, held = 0) {
  const legs = [], taps = [], drive = t > PAGE[0] && t < PAGE[1], over = t >= PAGE[1], again = 1 - .3 * (1 - Math.cos(TWO * held / 1.15)); let done = 0
  LEGS.forEach(([leg, a, tap, back], i) => {
    legs[leg] = {out: smooth(t, a, a + (i > 1 ? .12 : .32)) * (1 - smooth(t, back, back + .3)) * (i === 1 ? again : i > 1 ? .5 : 1), hot: smooth(t, a - .04, a + .1) * (1 - smooth(t, tap + .1, tap + .24)), known: over ? 0 : smooth(t, tap + .06, tap + .3)}; taps[leg] = t - tap; if (t > tap + .06 && !over) done += 3
  })
  const i = Math.max(1, TOUCH.findIndex(k => k[0] > t)), a = TOUCH[i - 1], b = TOUCH[i], k = t > a[0] ? smooth(t, a[0], b[0]) : 0, last = t >= TOUCH.at(-1)[0], push = t > DRIVE[0] && t < DRIVE[1]
  return {legs, taps, done, page: drive ? 'drive' : 'what', touch: {on: last ? 'knob' : a[1], show: last ? 0 : lerp(a[2], b[2], k), press: last ? 0 : lerp(a[3], b[3], k)}, live: t > DRIVE[0] && t < DRIVE[1] + .7,
    open: 1 - smooth(t, 2.46, 2.92) * (1 - smooth(t, PAGE[1], PAGE[1] + .8)), up: 1 - smooth(t, 2.55, 2.89) * (1 - smooth(t, DRIVE[1] + .8, DRIVE[1] + 1.5)), dip: 13 * Math.sin(Math.PI * clamp((t - 2.76) / .26)) ** 2,
    stick: push ? [smooth(t, DRIVE[0], DRIVE[0] + .25), .62 * Math.sin((t - DRIVE[0]) * 1.35) * smooth(t, DRIVE[0] + .3, DRIVE[0] + 1.2)] : [0, 0]}
}
