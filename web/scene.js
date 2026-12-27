/* The 3D picture: any number of robots, their shadows, a camera, picking with the mouse. The light is that of the front page (home/draw.js), so a robot looks the same on every page; here is what
   the calculator needs besides: shapes out of numbers, colors, paleness, a pointer that finds the robot.  (MIT) */
import {createDraw, unpack} from './home/draw.js'
import {PALETTE} from './home/dog.js'
import {look} from './home/math.js'

// ---- math (matrices are column-major, quaternions w x y z)
export const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o }
export const TR = (p, q) => {
  const [w, x, y, z] = q
  return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0, 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0, p[0], p[1], p[2], 1])
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l) }
export const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], clip = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => a - 2 * Math.PI * Math.round(a / 2 / Math.PI)
export const rot = (M, v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]]
export const rotT = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[4] * v[0] + M[5] * v[1] + M[6] * v[2], M[8] * v[0] + M[9] * v[1] + M[10] * v[2]]
export const at = M => [M[12], M[13], M[14]]
const H = Math.PI / 2

/** Matrices of every body from a run of x y z, w x y z numbers; between two of them if B is given. */
export const pose = (A, nb, B = A, u = 0) => Array.from({length: nb}, (_, b) => {
  const o = b * 7, p = [0, 1, 2].map(i => A[o + i] * (1 - u) + B[o + i] * u)
  let s = 0
  for (let i = 3; i < 7; i++) s += A[o + i] * B[o + i]
  s = s < 0 ? -1 : 1
  const r = [3, 4, 5, 6].map(i => A[o + i] * (1 - u) + s * B[o + i] * u), l = Math.hypot(...r) || 1
  return TR(p, r.map(x => x / l))
})
/** The same from MuJoCo's two lists. */
export const poses = (xpos, xquat, nb) => { const o = new Float64Array(nb * 7); for (let b = 0; b < nb; b++) { for (let i = 0; i < 3; i++) o[b * 7 + i] = xpos[b * 3 + i]; for (let i = 0; i < 4; i++) o[b * 7 + 3 + i] = xquat[b * 4 + i] } return o }

// ---- shapes: triangles as x y z, nx ny nz
/** A turned part from its profile: [radius, height, and the normal there]. */
export function turned(prof, N = 28) {
  const v = [], P = prof.length, o = []
  for (let i = 0; i < P; i++) for (let j = 0; j <= N; j++) { const a = j / N * 2 * Math.PI, [r, z, nr, nz] = prof[i]; v.push(r * Math.cos(a), r * Math.sin(a), z, nr * Math.cos(a), nr * Math.sin(a), nz) }
  for (let i = 0; i < P - 1; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; for (const k of [a, b, a + 1, a + 1, b, b + 1]) for (let c = 0; c < 6; c++) o.push(v[k * 6 + c]) }
  return o
}
const arc = (r, a0, a1, z0) => Array.from({length: 11}, (_, i) => { const a = a0 + (a1 - a0) * i / 10; return [r * Math.cos(a), z0 + r * Math.sin(a), Math.cos(a), Math.sin(a)] })
export function shape(t, s) {                 // t: MuJoCo's geom type
  if (t === 2) return turned(arc(s[0], -H, H, 0))
  if (t === 3) return turned([...arc(s[0], -H, 0, -s[1]), ...arc(s[0], 0, H, s[1])])
  if (t === 5) return turned([[0, -s[1], 0, -1], [s[0], -s[1], 0, -1], [s[0], -s[1], 1, 0], [s[0], s[1], 1, 0], [s[0], s[1], 0, 1], [0, s[1], 0, 1]])
  if (t === 4) {
    const o = turned(arc(1, -H, H, 0))
    for (let i = 0; i < o.length; i += 6) { for (let c = 0; c < 3; c++) { o[i + c] *= s[c]; o[i + 3 + c] /= s[c] } const n = norm([o[i + 3], o[i + 4], o[i + 5]]); o[i + 3] = n[0]; o[i + 4] = n[1]; o[i + 5] = n[2] }
    return o
  }
  const o = []
  for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const g of [-1, 1]) {
    const q = (u, v) => { const p = [0, 0, 0], n = [0, 0, 0]; p[a] = u * s[a]; p[b] = v * s[b]; p[c] = g * s[c]; n[c] = g; return [...p, ...n] }
    const A = q(-1, -1), B = q(1, -1), C = q(1, 1), D = q(-1, 1)
    o.push(...A, ...B, ...C, ...A, ...C, ...D)
  }
  return o
}
/** A flat figure on the floor from x y pairs, three per triangle. */
export const flatShape = p => p.flatMap(([x, y]) => [x, y, 0, 0, 0, 1])
export const ring = (r0, r1, N = 48) => flatShape(Array.from({length: N}, (_, i) => { const p = (r, k) => [r * Math.cos(2 * Math.PI * k / N), r * Math.sin(2 * Math.PI * k / N)]; return [p(r0, i), p(r1, i), p(r1, i + 1), p(r0, i), p(r1, i + 1), p(r0, i + 1)] }).flat())

/** A box with soft edges, half sizes s: like a printed part, not like a drawing of one. */
function softBox(s) {
  const r = Math.min(.007, .3 * Math.min(...s)), row = h => [0, .5, 1].map(t => -h + r * (1 - Math.cos(t * H))).concat([1, .5, 0].map(t => h - r * (1 - Math.cos(t * H)))), o = []
  for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const g of [-1, 1]) {
    const A = row(s[a]), B = row(s[b]), at = (i, j) => { const p = [0, 0, 0], q = [0, 0, 0]; p[a] = A[i]; p[b] = B[j]; p[c] = g * s[c]; for (let k = 0; k < 3; k++) q[k] = clip(p[k], r - s[k], s[k] - r); const n = norm(sub(p, q)); return [...q.map((v, k) => v + r * n[k]), ...n] }
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const P = at(i, j), Q = at(i + 1, j), R = at(i + 1, j + 1), T = at(i, j + 1); o.push(...P, ...Q, ...R, ...P, ...R, ...T) }
  }
  return o
}

// ---- colors: what the page writes as 0..1 or #ff762a -> the material of home/draw.js: linear light and roughness; metal, own light, printed, keeps its color in every light
const rows = PALETTE.a.length / 4, CLAY = [.6, .6, .585, .8], lin = c => c.map(v => v ** 2.2)
export const hexColor = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
const PIECE = 6 * 60000                      // a mesh has at most 65535 corners
const paints = new Map(), once = (map, k, f) => { if (!map.has(k)) map.set(k, f()); return map.get(k) }
/** One color for one material. bright: a signal color, which the light only makes lighter or darker. */
export const paint = (c, material = 0, bright = Math.max(...c) - Math.min(...c) > .45, rough = .46) => once(paints, [c.map(v => v.toFixed(3)), material, bright, rough].join(), () => [[material, [...lin(c), rough], [0, 0, 0, bright ? 1 : 0]]])
const pales = new Map(), ids = new Map()
/** The same colors, k (0..1) of the way to grey clay. */
function paler(pal, k) {
  const n = Math.round(12 * k); if (!n) return pal
  if (!ids.has(pal)) ids.set(pal, ids.size)
  return once(pales, ids.get(pal) + ':' + n, () => Array.from({length: rows}, (_, i) => { const own = pal?.find(p => p[0] === i), a = own ? own[1] : [...PALETTE.a.subarray(4 * i, 4 * i + 4)], b = own ? own[2] : [...PALETTE.b.subarray(4 * i, 4 * i + 4)], u = n / 12; return [i, a.map((v, j) => v + (CLAY[j] - v) * u), b.map((v, j) => j === 3 ? (u > .3 ? 0 : v) : v * (1 - u))] }))
}

/** hands: {grab(x, y, event), move(x, y, event), drop(event)}, each returns true if the pointer is busy with the robot and not with the camera. scrolls(): is the wheel for the page now? */
export function createScene(cv, hands = {}) {
  const small = Math.min(innerWidth, innerHeight) < 700 || (navigator.hardwareConcurrency || 8) < 5, paint3d = createDraw(cv, {small})
  if (!paint3d) return null
  let count = 0
  /** Triangles (x y z, nx ny nz for each corner) as a mesh of home/draw.js -> its name. */
  const mesh = (a, name = 'm' + ++count) => {
    const n = a.length / 6, size = a.reduce((m, v, i) => i % 6 < 3 ? Math.max(m, Math.abs(v)) : m, 1e-9), k = 32700 / size, b = new ArrayBuffer(n * 16 + n * 2), w = new Int16Array(b), c = new Int8Array(b), t = new Uint16Array(b, n * 16)
    if (n > 65535) throw new Error('too many corners')
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) { w[8 * i + j] = Math.round(a[6 * i + j] * k); c[16 * i + 8 + j] = Math.round(a[6 * i + 3 + j] * 127) } }
    for (let i = 0; i < n; i += 3) {          // every triangle has to turn its front outwards
      const p = j => a.slice(6 * (i + j), 6 * (i + j) + 3), g = cross(sub(p(1), p(0)), sub(p(2), p(0))), turned = dot(g, a.slice(6 * i + 3, 6 * i + 6)) + dot(g, a.slice(6 * i + 9, 6 * i + 12)) + dot(g, a.slice(6 * i + 15, 6 * i + 18)) < 0
      t[i] = i; t[i + 1] = turned ? i + 2 : i + 1; t[i + 2] = turned ? i + 1 : i + 2
    }
    paint3d.load({verts: n, index: n, meshes: {[name]: {v: [0, n], t: [0, n], k: 1 / k}}}, b); return name
  }
  const known = new Map(), unit = (k, f) => once(known, k, () => mesh(f(), k)), sized = (M, s) => { const o = new Float32Array(M); for (let i = 0; i < 12; i++) o[i] *= s[i >> 2]; return o }, up = (L, z) => { const o = new Float32Array(L); for (let i = 0; i < 3; i++) o[12 + i] += L[8 + i] * z; return o }
  /** A shape of the engine -> what to draw: a box has its own mesh for each size, all others are one ball and one drum in other sizes. */
  const drawn = ({t, s, p, q, a}) => {
    const L = TR(p, q); if (a) return Array.from({length: Math.ceil(a.length / PIECE)}, (_, i) => [mesh(a.slice(i * PIECE, i * PIECE + PIECE)), L])
    const ball = () => unit('ball_', () => shape(2, [1])), drum = () => unit('drum_', () => shape(5, [1, 1]))
    if (t === 6) return [[unit('box ' + s.map(v => (v * 1e4).toFixed()).join(), () => softBox(s)), L]]
    if (t === 2) return [[ball(), sized(L, [s[0], s[0], s[0]])]]
    if (t === 4) return [[ball(), sized(L, s)]]
    if (t === 5) return [[drum(), sized(L, [s[0], s[0], s[1]])]]
    return [[drum(), sized(L, [s[0], s[0], s[1]])], ...[-1, 1].map(k => [ball(), sized(up(L, k * s[1]), [s[0], s[0], s[0]])])]
  }

  // the camera: drag, pinch, wheel. `zoom` counts in sizes of what is shown
  const cam = {az: -1.05, el: .28, zoom: 1, min: .3, max: 6, touched: false}, pts = new Map(), here = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  let view = null, most = paint3d.poor ? .6 : 2, slow = 0
  const near = k => { cam.zoom = clip(cam.zoom * k, cam.min, cam.max) }
  cv.onpointerdown = e => {
    const p = here(e)
    if (view && hands.grab?.(...p, e)) { cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; return }
    pts.set(e.pointerId, p); cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; cam.touched = true
  }
  cv.onpointermove = e => {
    const q = here(e), p = pts.get(e.pointerId)
    if (view && hands.move?.(...q, e, pts.size)) return
    if (!p) return
    if (pts.size === 2) { const o = [...pts].find(([k]) => k !== e.pointerId)[1]; near(Math.hypot(p[0] - o[0], p[1] - o[1]) / Math.max(Math.hypot(q[0] - o[0], q[1] - o[1]), 1)) }
    else { cam.az -= (q[0] - p[0]) * .008; cam.el = clip(cam.el + (q[1] - p[1]) * .006, .03, 1.5) }
    p[0] = q[0]; p[1] = q[1]
  }
  cv.onpointerup = cv.onpointercancel = e => { if (hands.drop?.(e)) { cv.style.cursor = 'grab'; return } pts.delete(e.pointerId); cv.style.cursor = 'grab' }
  cv.addEventListener('wheel', e => { if (hands.scrolls?.() && !e.ctrlKey) return; e.preventDefault(); near(Math.exp(e.deltaY * .001)) }, {passive: false})

  const ray = (x, y) => { const {S, cx, cy, z, X, Y} = view, u = (x - cx) / S, v = (cy - y) / S; return norm([0, 1, 2].map(i => X[i] * u + Y[i] * v - z[i])) }
  const onto = p => { const {eye, S, cx, cy, z, X, Y} = view, e = sub(p, eye), d = -dot(e, z); return [cx + S * dot(e, X) / d, cy - S * dot(e, Y) / d, d] }

  return {gl: paint3d.gl, cam, ray, onto, mesh, unpack, load: paint3d.load, has: paint3d.has, get view() { return view },
    /** Triangles that lie or fly around: marks on the floor, a ball. A name comes back; the same key gives the same mesh. */
    vao: (a, key) => key ? unit(key, () => a) : mesh(a), free() {},
    /** A robot to draw and to pick. geoms: as engine.build gives them, {b, t, s, p, q, c}, or with triangles of their own in `a`. shown: other things to draw on its bodies instead, [{b, L, mesh, pal}]; the pointer still feels the geoms. size: m. */
    parts(geoms, {shown = null, size = .4} = {}) {
      const solid = geoms.map(g => { const a = new Float32Array(g.a || shape(g.t, g.s)); let r = 0; for (let i = 0; i < a.length; i += 6) r = Math.max(r, Math.hypot(a[i], a[i + 1], a[i + 2])); return {b: g.b, L: TR(g.p, g.q), a, r} })
      return {solid, size, drawn: shown || geoms.flatMap(g => drawn(g).map(([mesh, L]) => ({b: g.b, L, mesh, pal: paint(g.c)})))}
    },
    /** The nearest triangle of a robot along a ray. */
    cast(parts, M, o, d, only) {
      let best = null
      for (const a of parts.solid) {
        if (only !== undefined && a.b !== only) continue
        const T = mul(M[a.b], a.L), p = rotT(T, sub(o, at(T))), q = rotT(T, d), k = -dot(p, q), c = plus(p, q, k), v = a.a
        if (dot(c, c) > a.r * a.r) continue
        for (let i = 0; i < v.length; i += 18) {
          const A = [v[i], v[i + 1], v[i + 2]], E = [v[i + 6] - A[0], v[i + 7] - A[1], v[i + 8] - A[2]], G = [v[i + 12] - A[0], v[i + 13] - A[1], v[i + 14] - A[2]], h = cross(q, G), det = dot(E, h)
          if (Math.abs(det) < 1e-14) continue
          const s = sub(p, A), u = dot(s, h) / det
          if (u < 0 || u > 1) continue
          const w = cross(s, E), t = dot(q, w) / det
          if (t < 0 || u + t > 1) continue
          const l = dot(G, w) / det
          if (l > 0 && (!best || l < best.l)) best = {l, b: a.b}
        }
      }
      return best && {b: best.b, p: plus(o, d, best.l)}
    },
    /** A machine that cannot keep up gets fewer pixels and plainer light, not fewer pictures. */
    pace(dt) { if (paint3d.poor) return; slow = dt > .024 ? slow + 1 : Math.max(0, slow - .25); if (slow > 25 && (most > 1 || paint3d.rich)) { if (most > 1.4 || !paint3d.rich) most = Math.max(1, most - .35); else paint3d.plain(); slow = 0 } },
    /** actors: [{parts, M, pale}], things: [{mesh, M, c or pal, flat}], aim: what the camera looks at, far: its distance at zoom 1. room: [top, bottom, left, right] in pixels, the part of the canvas that no panel covers.
        lens: {S, cx, cy, dist} instead of far and room: pixels for a slope of 1, the middle of the picture, how far away the eye is. */
    draw({actors, things = [], aim, far, room = null, lens = null}) {
      const W = cv.clientWidth, Hh = cv.clientHeight; if (!W || !Hh) return
      const dpr = Math.min(Math.max(devicePixelRatio || 1, small ? 1.5 : 2), most, Math.sqrt(6e6 / (W * Hh))), w = Math.round(W * dpr), h = Math.round(Hh * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
      const [y0, y1, x0 = 0, x1 = W] = room || [0, Hh], z = lens ? lens.dist * cam.zoom : far * cam.zoom * Math.max(1, Math.min(1.7, .86 * Hh / Math.max(80, y1 - y0)), 1.15 * Hh / Math.max(80, x1 - x0)), ce = Math.cos(cam.el), eye = [aim[0] + z * ce * Math.cos(cam.az), aim[1] + z * ce * Math.sin(cam.az), aim[2] + z * Math.sin(cam.el)]
      const S = lens ? lens.S : Hh / 2 / Math.tan(.3), cx = lens ? lens.cx : (x0 + x1) / 2, cy = lens ? lens.cy : (y0 + y1) / 2, back = norm(sub(eye, aim)), X = norm(cross([0, 0, 1], back)), Y = cross(back, X), n = Math.max(.05 * z, z - 4), f = z + 8
      view = {eye, W, H: Hh, S, cx, cy, z: back, X, Y}
      const items = [], spots = []; let size = 0
      for (const {parts, M, pale = 0} of actors) { size = Math.max(size, parts.size); spots.push([M[1][12], M[1][13]]); for (const a of parts.drawn) items.push({mesh: a.mesh, m: mul(M[a.b], a.L), pal: paler(a.pal || null, pale)}) }
      for (const a of things) items.push({mesh: a.mesh, m: a.M, pal: a.pal || paint(a.c, 0, false, a.flat ? .9 : .46), noShadow: !!a.flat})
      const lo = [0, 1].map(i => Math.min(aim[i], ...spots.map(p => p[i]))), hi = [0, 1].map(i => Math.max(aim[i], ...spots.map(p => p[i]))), focus = spots.length ? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) / 2 + .92 * size] : [aim[0], aim[1], 1]
      const C = [Math.cos(cam.az), Math.sin(cam.az)], R = [-C[1], C[0]]
      paint3d.frame({view: look(eye, aim), proj: new Float32Array([2 * S / W, 0, 0, 0, 0, 2 * S / Hh, 0, 0, 1 - 2 * cx / W, 2 * cy / Hh - 1, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]), eye, items, focus, high: .6 * (size || .3), light: [C[0] * .42 - R[0] * .3, C[1] * .42 - R[1] * .3, .95], az: cam.az, palette: PALETTE})
    }}
}
