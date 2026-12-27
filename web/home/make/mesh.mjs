/* A small kit for hard-surface shapes: everything has chamfers, because an edge without one catches no light.  (MIT)
   A shape is {p: [x, y, z, ...], t: [a, b, c, ...]}. Outlines are lists of [x, y], counter-clockwise. */

export const TAU = Math.PI * 2, RAD = Math.PI / 180

// ---- outlines
export const arc = (x, y, r, a, b, n) => Array.from({length: n + 1}, (_, i) => { const t = a + (b - a) * i / n; return [x + r * Math.cos(t), y + r * Math.sin(t)] })
export const circle = (r, n = 32, x = 0, y = 0) => arc(x, y, r, 0, TAU, n).slice(0, -1)
export const rrect = (w, h, r, n = 5, x = 0, y = 0) => [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([i, j, q]) => arc(x + i * (w / 2 - r), y + j * (h / 2 - r), r, q * TAU / 4, (q + 1) * TAU / 4, n))
/** Corners cut or rounded: pts [x, y, r]. */
export function round(pts, n = 5) {
  const out = []
  pts.forEach(([x, y, r = 0], i) => {
    if (!r) return out.push([x, y])
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length], u = unit([a[0] - x, a[1] - y]), v = unit([b[0] - x, b[1] - y])
    const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2, d = r / Math.tan(half), m = unit([u[0] + v[0], u[1] + v[1]]), c = [x + m[0] * r / Math.sin(half), y + m[1] * r / Math.sin(half)]
    const s = Math.atan2(y + u[1] * d - c[1], x + u[0] * d - c[0]); let e = Math.atan2(y + v[1] * d - c[1], x + v[0] * d - c[0])
    while (e - s > Math.PI) e -= TAU; while (e - s < -Math.PI) e += TAU
    out.push(...arc(c[0], c[1], r, s, e, n))
  })
  return out
}
/** What a belt around two discs looks like: a leg. */
export function belt(x1, y1, r1, x2, y2, r2, n = 14) {
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), b = Math.acos((r1 - r2) / d)
  return [...arc(x1, y1, r1, a + b, a - b + TAU, n + 4), ...arc(x2, y2, r2, a - b, a + b, n)]
}
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l) }
const area = o => o.reduce((s, [x, y], i) => { const [a, b] = o[(i + 1) % o.length]; return s + x * b - a * y }, 0) / 2
export const ccw = o => area(o) < 0 ? o.slice().reverse() : o
/** Every side moved inwards by d. */
function inset(o, d) {
  if (!d) return o
  const n = o.length
  return o.map((p, i) => {
    const a = o[(i + n - 1) % n], b = o[(i + 1) % n], u = unit([p[0] - a[0], p[1] - a[1]]), v = unit([b[0] - p[0], b[1] - p[1]]), k = 1 + u[0] * v[0] + u[1] * v[1]
    return k < .15 ? p : [p[0] - d * (u[1] + v[1]) / k, p[1] + d * (u[0] + v[0]) / k]
  })
}

// ---- triangles for a flat shape with holes (ears, holes joined by a bridge)
function ears(outer, holes) {
  let ring = outer.map((p, i) => ({p, i})), base = outer.length
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), inside = (p, a, b, c) => cross(a, b, p) > -1e-9 && cross(b, c, p) > -1e-9 && cross(c, a, p) > -1e-9
  const hs = holes.map(h => { const r = h.map((p, i) => ({p, i: base + i})).reverse(); base += h.length; return r }).sort((a, b) => Math.max(...b.map(q => q.p[0])) - Math.max(...a.map(q => q.p[0])))
  for (const h of hs) {
    let best = -1, k = 0
    const cut = (a, b, c, d) => { const x = cross(a, b, c), y = cross(a, b, d), z = cross(c, d, a), w = cross(c, d, b); return x * y < -1e-12 && z * w < -1e-12 }
    // the shortest bridge from any corner of the hole to any corner of what is there, that crosses nothing
    const walls = [ring, ...hs.slice(hs.indexOf(h))], pairs = []
    h.forEach((m, a) => ring.forEach((q, i) => pairs.push([(q.p[0] - m.p[0]) ** 2 + (q.p[1] - m.p[1]) ** 2, a, i]))); pairs.sort((x, y) => x[0] - y[0])
    pairs.some(([d, a0, i]) => {
      const M = h[a0].p, q = ring[i]
      for (const w of walls) for (let j = 0; j < w.length; j++) if (cut(M, q.p, w[j].p, w[(j + 1) % w.length].p)) return false
      const a = ring[(i + ring.length - 1) % ring.length].p, b = ring[(i + 1) % ring.length].p, convex = cross(a, q.p, b) >= 0, s = cross(a, q.p, M) >= 0, t = cross(q.p, b, M) >= 0
      if (!(convex ? s && t : s || t)) return false
      best = i; k = a0; return true
    })
    if (best < 0) throw new Error('no bridge')
    ring = [...ring.slice(0, best + 1), ...h.slice(k), ...h.slice(0, k + 1), ...ring.slice(best)]
  }
  const t = []; let guard = 0
  while (ring.length > 3 && guard++ < 9999) {
    let pick = -1, score = -2
    for (let i = 0; i < ring.length; i++) {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length]
      if (cross(a.p, b.p, c.p) <= 1e-9) continue
      if (ring.some(q => q !== a && q !== b && q !== c && !(q.p[0] === a.p[0] && q.p[1] === a.p[1]) && !(q.p[0] === b.p[0] && q.p[1] === b.p[1]) && !(q.p[0] === c.p[0] && q.p[1] === c.p[1]) && inside(q.p, a.p, b.p, c.p))) continue
      const u = unit([a.p[0] - b.p[0], a.p[1] - b.p[1]]), v = unit([c.p[0] - b.p[0], c.p[1] - b.p[1]]), s = u[0] * v[0] + u[1] * v[1]      // the sharpest corner first keeps triangles short
      if (s > score) { score = s; pick = i }
    }
    if (pick < 0) { pick = ring.findIndex((b, i) => Math.abs(cross(ring[(i + ring.length - 1) % ring.length].p, b.p, ring[(i + 1) % ring.length].p)) < 1e-6); if (pick < 0) break; ring.splice(pick, 1); continue }
    t.push(ring[(pick + ring.length - 1) % ring.length].i, ring[pick].i, ring[(pick + 1) % ring.length].i); ring.splice(pick, 1)
  }
  if (ring.length === 3) t.push(...ring.map(q => q.i))
  return t
}

// ---- solids
/** An outline pulled up from z0 to z1, its edges broken by b (n steps; 1 is a flat chamfer). */
export function prism(outline, z0, z1, b = 0, {holes = [], n = 2, top = b, bottom = b, hb = b} = {}) {
  outline = ccw(outline); holes = holes.map(h => ccw(h))
  const p = [], t = [], lv = []
  const steps = (bev, end) => bev ? Array.from({length: n + 1}, (_, k) => { const a = k / n * TAU / 4; return end ? [1 - Math.cos(a), z1 - bev * (1 - Math.sin(a)), bev] : [1 - Math.sin(a), z0 + bev * (1 - Math.cos(a)), bev] }) : [[0, end ? z1 : z0, 0]]
  for (const s of [...steps(bottom, 0), ...steps(top, 1)]) lv.push(s)
  const wall = (o, sign, k0) => {
    const start = p.length / 3, m = o.length
    for (const [f, z, bev] of lv) for (const [x, y] of inset(o, sign * f * (sign < 0 ? Math.min(bev, k0) : bev))) p.push(x, y, z)
    for (let l = 0; l + 1 < lv.length; l++) for (let i = 0; i < m; i++) { const a = start + l * m + i, c = start + l * m + (i + 1) % m, d = a + m, e = c + m; sign > 0 ? t.push(a, c, e, a, e, d) : t.push(a, e, c, a, d, e) }
    return start
  }
  const starts = [wall(outline, 1, b), ...holes.map(h => wall(h, -1, hb))], all = [outline, ...holes]
  for (const last of [0, lv.length - 1]) {
    const f = lv[last], rings = all.map((o, i) => inset(o, (i ? -Math.min(f[2], hb) : f[2]) * f[0])), id = rings.flatMap((r, i) => r.map((_, j) => starts[i] + last * r.length + j)), c = ears(rings[0], rings.slice(1))
    for (let i = 0; i < c.length; i += 3) last ? t.push(id[c[i]], id[c[i + 1]], id[c[i + 2]]) : t.push(id[c[i]], id[c[i + 2]], id[c[i + 1]])
  }
  return {p, t}
}
/** Turned on a lathe: profile [[r, z], ...] from the bottom up, around z. */
export function lathe(profile, n = 32) {
  const p = [], t = [], m = profile.length
  for (let i = 0; i < n; i++) for (const [r, z] of profile) p.push(r * Math.cos(i * TAU / n), r * Math.sin(i * TAU / n), z)
  for (let i = 0; i < n; i++) for (let k = 0; k + 1 < m; k++) { const a = i * m + k, b = (i + 1) % n * m + k; if (profile[k][0]) t.push(a, b, b + 1); if (profile[k + 1][0]) t.push(a, b + 1, a + 1) }
  return {p, t}
}
/** A disc or a rod, with broken edges. */
export const drum = (r, z0, z1, b = .6, n = 32) => lathe([[0, z0], [r - b, z0], [r, z0 + b], [r, z1 - b], [r - b, z1], [0, z1]], n)
export const ball = (r, n = 24) => lathe(Array.from({length: n / 2 + 1}, (_, i) => { const a = -TAU / 4 + i / (n / 2) * TAU / 2; return [i && i < n / 2 ? r * Math.cos(a) : 0, r * Math.sin(a)] }), n)
/** Rings of the same number of points, joined; closed at both ends when cap. */
export function loft(rings, cap = true) {
  const p = rings.flat(2), t = [], m = rings[0].length
  for (let l = 0; l + 1 < rings.length; l++) for (let i = 0; i < m; i++) { const a = l * m + i, b = l * m + (i + 1) % m; t.push(a, b, b + m, a, b + m, a + m) }
  if (cap) for (const l of [0, rings.length - 1]) {
    const r = rings[l], flat = l ? r : r, [ax, ay] = [1, 2], c = ears(ccw(flat.map(q => [q[ax], q[ay]])), []), back = area(flat.map(q => [q[ax], q[ay]])) < 0
    for (let i = 0; i < c.length; i += 3) { const q = [c[i], c[i + 1], c[i + 2]].map(k => l * m + (back ? m - 1 - k : k)); (l ? 1 : 0) ? t.push(q[0], q[1], q[2]) : t.push(q[0], q[2], q[1]) }
  }
  return {p, t}
}
export const box = (w, d, h, b = 1, n = 2) => prism([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], -h / 2, h / 2, b, {n})
export const rbox = (w, d, h, r, b = 1, n = 2) => prism(rrect(w, d, r, 4), -h / 2, h / 2, b, {n})
/** A cable or a wire along points. */
export function tube(pts, r, n = 8) {
  const at = t => { const k = Math.min(pts.length - 2, Math.floor(t)), f = t - k, [a, b, c, d] = [pts[Math.max(0, k - 1)], pts[k], pts[k + 1], pts[Math.min(pts.length - 1, k + 2)]]; return b.map((_, i) => .5 * (2 * b[i] + (c[i] - a[i]) * f + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * f * f + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * f ** 3)) }
  const N = (pts.length - 1) * 6, P = Array.from({length: N + 1}, (_, i) => at(i / 6)), p = [], t = []
  let up = [0, 0, 1]
  P.forEach((q, i) => {
    const d = unit(P[Math.min(N, i + 1)].map((x, k) => x - P[Math.max(0, i - 1)][k])); if (Math.abs(d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) > .98) up = [1, 0, 0]
    const s = unit([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]), u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]]; up = u
    for (let k = 0; k < n; k++) { const a = k * TAU / n; for (let j = 0; j < 3; j++) p.push(q[j] + r * (Math.cos(a) * s[j] + Math.sin(a) * u[j])) }
  })
  for (let i = 0; i < N; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n; t.push(a, b, b + n, a, b + n, a + n) }
  for (let k = 1; k + 1 < n; k++) t.push(0, k + 1, k, N * n, N * n + k, N * n + k + 1)
  return {p, t}
}

// ---- moving
export const move = (g, x = 0, y = 0, z = 0) => ({...g, p: g.p.map((v, i) => v + [x, y, z][i % 3])})
export const scale = (g, x, y = x, z = x) => { const p = g.p.map((v, i) => v * [x, y, z][i % 3]), t = g.t.slice(); if (x * y * z < 0) for (let i = 0; i < t.length; i += 3) [t[i], t[i + 1]] = [t[i + 1], t[i]]; return {...g, p, t} }
export function turn(g, axis, deg) {
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), [a, b] = {x: [1, 2], y: [2, 0], z: [0, 1]}[axis], p = g.p.slice()
  for (let i = 0; i < p.length; i += 3) { const u = p[i + a], v = p[i + b]; p[i + a] = c * u - s * v; p[i + b] = s * u + c * v }
  return {...g, p}
}

/** Several shapes with their materials -> one mesh. Smooth over a curve, sharp at an edge; and a face that is really flat keeps the normal of a flat face to its last corner, or its triangles would show. */
export class Part {
  constructor() { this.v = []; this.t = []; this.at = new Map() }
  add(g, mat, {crease = 30, uv = null} = {}) {
    const T = g.t.length / 3, P = g.p, N = new Float64Array(T * 3), key = [], by = new Map(), edges = new Map(), q = i => `${Math.round(P[3 * i] * 500)},${Math.round(P[3 * i + 1] * 500)},${Math.round(P[3 * i + 2] * 500)}`, lim = Math.cos(crease * RAD)
    for (let i = 0; i < P.length / 3; i++) key.push(q(i))
    for (let f = 0; f < T; f++) {
      const [a, b, c] = [0, 1, 2].map(k => 3 * g.t[3 * f + k]), u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]
      N[3 * f] = u[1] * v[2] - u[2] * v[1]; N[3 * f + 1] = u[2] * v[0] - u[0] * v[2]; N[3 * f + 2] = u[0] * v[1] - u[1] * v[0]
      for (let k = 0; k < 3; k++) { const h = key[g.t[3 * f + k]], h2 = key[g.t[3 * f + (k + 1) % 3]], e = h < h2 ? h + '|' + h2 : h2 + '|' + h; by.has(h) ? by.get(h).push(f) : by.set(h, [f]); edges.has(e) ? edges.get(e).push(f) : edges.set(e, [f]) }
    }
    const len = f => Math.hypot(N[3 * f], N[3 * f + 1], N[3 * f + 2]), cos = (f, o) => (N[3 * f] * N[3 * o] + N[3 * f + 1] * N[3 * o + 1] + N[3 * f + 2] * N[3 * o + 2]) / (len(f) * len(o) || 1)
    // the flat faces: triangles that lie in one plane, side by side; wide ones stay flat
    const face = new Int32Array(T).map((_, i) => i), root = i => { while (face[i] !== i) i = face[i] = face[face[i]]; return i }
    for (const L of edges.values()) for (let i = 1; i < L.length; i++) if (cos(L[0], L[i]) > .99998) face[root(L[i])] = root(L[0])
    const sum = new Map(); for (let f = 0; f < T; f++) { const r = root(f), s = sum.get(r) || {area: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], n: [0, 0, 0]}; s.area += len(f) / 2; for (let k = 0; k < 3; k++) { s.n[k] += N[3 * f + k]; for (let j = 0; j < 3; j++) { const x = P[3 * g.t[3 * f + k] + j]; s.lo[j] = Math.min(s.lo[j], x); s.hi[j] = Math.max(s.hi[j], x) } } sum.set(r, s) }
    const flat = f => { const s = sum.get(root(f)); return s.area / (Math.hypot(s.hi[0] - s.lo[0], s.hi[1] - s.lo[1], s.hi[2] - s.lo[2]) || 1) > 3.2 ? unit(s.n) : null }
    // a splinter, so thin that its own direction means nothing, takes that of the widest face beside it
    const wide = f => { const c = [0, 1, 2].map(k => 3 * g.t[3 * f + k]), long = Math.max(...[0, 1, 2].map(k => Math.hypot(...[0, 1, 2].map(j => P[c[k] + j] - P[c[(k + 1) % 3] + j])))); if (len(f) / long > .03) return null; let best = null; for (let k = 0; k < 3; k++) { const a = key[g.t[3 * f + k]], b = key[g.t[3 * f + (k + 1) % 3]]; for (const o of edges.get(a < b ? a + '|' + b : b + '|' + a)) if (o !== f && (!best || len(o) > len(best[0]))) best = [o] } return best && len(best[0]) > len(f) ? unit([N[3 * best[0]], N[3 * best[0] + 1], N[3 * best[0] + 2]]) : null }
    for (let f = 0; f < T; f++) {
      const L = len(f); if (L < 1e-7) continue
      const ids = [], plane = flat(f) || wide(f)
      for (let k = 0; k < 3; k++) {
        const i = g.t[3 * f + k], n = [0, 0, 0]
        if (!plane) for (const o of by.get(key[i])) if (len(o) > 1e-9 && cos(f, o) > lim) { const s = flat(o); if (s) { n[0] = s[0] * 1e6; n[1] = s[1] * 1e6; n[2] = s[2] * 1e6; break } for (let j = 0; j < 3; j++) n[j] += N[3 * o + j] }      // a curve that runs into a flat face takes over its normal there
        const [x, y, z] = plane || unit(n), c = P.slice(3 * i, 3 * i + 3), U = uv ? uv(...c) : [0, 0], h = `${key[i]}|${Math.round(x * 60)},${Math.round(y * 60)},${Math.round(z * 60)}|${mat}|${U.map(w => w.toFixed(4))}`
        let id = this.at.get(h); if (id === undefined) { id = this.v.length; this.v.push([...c, x, y, z, mat, ...U]); this.at.set(h, id) }
        ids.push(id)
      }
      if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) this.t.push(...ids)
    }
    return this
  }
}
