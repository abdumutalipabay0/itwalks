/* A flat outline becomes a body: the line stays where it is, and what it encloses swells up like a balloon between two
   sheets of cloth. Also round limbs, balls and patches.
   Everything comes back as triangles, x y z and the normal nx ny nz for each corner, which is what scene.js takes.
   (MIT)

   How: solve  u_xx + u_zz = -4  inside the outline, 0 on it. In a circle that gives u = r² - d², so the surface y² = u
               is a ball; in a long strip it is a round
   sausage; and in every other shape something smooth in between. The surface y² = u crosses the paper at a right angle,
   so there is no seam and no hole. */
import {box, clip, grid, mix, nearest, within} from './flat.js'

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => {
  const l = Math.hypot(...a) || 1
  return a.map(v => v / l)
}

/** outline: closed line of [x, z]. wide: how thick it gets, 1 = as round as a ball. cells: how fine, along the longer
    side. -> {at(x, z): half the thickness there, normal(x, z), most: {x, z, t}: the thickest place, volume, balls:
    round shapes that fill it, for the physics, triangles()} */
export function puff(outline, {wide = 1, cells = 44} = {}) {
  const b = box(outline)
  const g = grid(b, Math.max(b[2] - b[0], b[3] - b[1]) / cells, 3)
  const {w, h, c, x0, y0: z0} = g
  const n = w * h
  // d: distance to the outline, above 0 inside
  const at = (i, k) => [x0 + (i + .5) * c, z0 + (k + .5) * c]
  const d = new Float64Array(n)
  const u = new Float64Array(n)
  for (let k = 0; k < h; k++) {
    for (let i = 0; i < w; i++) {
      const p = at(i, k)
      const q = nearest(outline, p)[0]
      d[k * w + i] = within(outline, p) ? Math.max(q, c * .02) : -Math.max(q, c * .02)
    }
  }
  // successive over-relaxation. Beside the outline the 0 lies between two points of the grid, `1 / k` of a cell away
  const in_ = []
  const near = [-1, 1, -w, w]
  for (let s = 0; s < n; s++) {
    if (d[s] > 0) {
      let all = 0
      const k = near.map(o => {
        const v = d[s + o] > 0 ? 1 : 1 / clip(d[s] / (d[s] - d[s + o]), .12, 1)
        all += v
        return v
      })
      in_.push([s, k, all])
    }
  }
  const fast = 2 / (1 + Math.sin(Math.PI / Math.max(8, Math.min(w, h) - 4)))
  for (let turn = 0, off = 1; turn < 400 && off > 1e-4 * c; turn++) {
    off = 0
    for (const [s, k, all] of in_) {
      const v = (4 * c * c + (d[s - 1] > 0 ? k[0] * u[s - 1] : 0) + (d[s + 1] > 0 ? k[1] * u[s + 1] : 0)
            + (d[s - w] > 0 ? k[2] * u[s - w] : 0) + (d[s + w] > 0 ? k[3] * u[s + w] : 0)) / all - u[s]
      u[s] += fast * v
      off = Math.max(off, Math.abs(v))
    }
  }
  // outside it goes on downwards as steeply as it came, so that the edge lies exactly on the line
  let top = 0
  let steep = 0
  let count = 0
  for (const [s] of in_) {
    if (u[s] > u[top]) top = s
    if (d[s] < 1.5 * c) {
      steep += u[s] / d[s]
      count++
    }
  }
  steep = count ? steep / count : 1
  const inner = d.map(v => v > 0 ? 1 : 0)
  const f = u.slice()
  for (let s = 0; s < n; s++) {
    if (!inner[s]) {
      let a = 0
      let m = 0
      const x = s % w
      for (const o of [...near, -w - 1, -w + 1, w - 1, w + 1]) {
        const q = s + o
        if (q >= 0 && q < n && Math.abs(q % w - x) < 2 && inner[q]) {
          a += u[q] / d[q]
          m++
        }
      }
      f[s] = (m ? a / m : steep) * d[s]
    }
  }
  const look = (F, x, z) => {
    const a = clip((x - x0) / c - .5, 0, w - 1.001)
    const b_ = clip((z - z0) / c - .5, 0, h - 1.001)
    const i = Math.floor(a)
    const k = Math.floor(b_)
    const s = k * w + i
    return mix(mix(F[s], F[s + 1], a - i), mix(F[s + w], F[s + w + 1], a - i), b_ - k)
  }
  const gx = new Float64Array(n)
  const gz = new Float64Array(n)
  for (let k = 1; k < h - 1; k++) {
    for (let i = 1; i < w - 1; i++) {
      const s = k * w + i
      gx[s] = (f[s + 1] - f[s - 1]) / 2 / c
      gz[s] = (f[s + w] - f[s - w]) / 2 / c
    }
  }
  const half = (x, z) => wide * Math.sqrt(Math.max(0, look(f, x, z)))
  const normal = (x, z) => unit([-look(gx, x, z), 2 * half(x, z) / wide / wide, -look(gz, x, z)])
  let volume = 0
  for (const [s] of in_) volume += 2 * wide * Math.sqrt(u[s]) * c * c
  const [mx, mz] = at(top % w, Math.floor(top / w))

  /** Balls that fill it, the largest first: where the outline is furthest away and no other ball is yet. */
  const balls = most => {
    const out = []
    while (out.length < most) {
      let best = null
      let r = 0
      for (const [s] of in_) {
        const p = at(s % w, Math.floor(s / w))
        const free = Math.min(d[s], ...out.map(o => 1.35 * (Math.hypot(p[0] - o.x, p[1] - o.z) - .55 * o.r)))
        if (free > r) {
          r = free
          best = {x: p[0], z: p[1], r: d[s], t: wide * Math.sqrt(u[s])}
        }
      }
      if (!best || out.length && best.r < .22 * out[0].r) break
      out.push(best)
    }
    return out
  }

  /** The skin: "surface nets". Every cell of space that the surface passes through gets one corner, and neighbours are
      joined. */
  const triangles = () => {
    const deepest = Math.sqrt(u[top])
    const m = 2 * Math.ceil(deepest / c + 1.5)
    const val = (i, j, k) => f[k * w + i] - ((j - m / 2) * c) ** 2
    const corner = new Map()
    const P = []
    const N = []
    const out = []
    const key = (i, j, k) => (k * w + i) * (m + 1) + j
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
    const F = (x, y, z) => look(f, x, z) - y * y
    for (let k = 0; k < h - 1; k++) {
      for (let i = 0; i < w - 1; i++) {
        const hi = Math.max(f[k * w + i], f[k * w + i + 1], f[k * w + w + i], f[k * w + w + i + 1])
        if (hi <= 0) continue
        for (let j = 0; j < m; j++) {
          const v = [0, 1, 2, 3, 4, 5, 6, 7].map(q => val(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)))
          const pos = v.filter(x => x > 0).length
          if (!pos || pos === 8) continue
          let x = 0
          let y = 0
          let z = 0
          let q = 0
          for (const [a, b_] of E) {
            if (v[a] > 0 !== v[b_] > 0) {
              const t = v[a] / (v[a] - v[b_])
              x += (a & 1) + t * ((b_ & 1) - (a & 1))
              y += (a >> 1 & 1) + t * ((b_ >> 1 & 1) - (a >> 1 & 1))
              z += (a >> 2) + t * ((b_ >> 2) - (a >> 2))
              q++
            }
          }
          let p = [x0 + (i + .5 + x / q) * c, (j + y / q - m / 2) * c, z0 + (k + .5 + z / q) * c]
          for (let turn = 0; turn < 4; turn++) {
            const a = [look(gx, p[0], p[2]), -2 * p[1], look(gz, p[0], p[2])]
            const l = a[0] * a[0] + a[1] * a[1] + a[2] * a[2]
            if (l < 1e-12) break
            const s = clip(F(...p) / l, -c * .4 / Math.sqrt(l), c * .4 / Math.sqrt(l))
            p = p.map((o, r) => o - s * a[r])
          }
          N.push(unit([-look(gx, p[0], p[2]), 2 * p[1] / wide, -look(gz, p[0], p[2])]))
          p[1] *= wide
          corner.set(key(i, j, k), P.length)
          P.push(p)
        }
      }
    }
    const quad = (a, b_, c_, d_, flip) => {
      const q = [a, b_, c_, d_].map(k => corner.get(k))
      if (q.some(v => v === undefined)) return
      for (const s of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) out.push(...P[q[s]], ...N[q[s]])
    }
    for (let k = 1; k < h - 1; k++) {
      for (let i = 1; i < w - 1; i++) {
        for (let j = 1; j < m; j++) {
          const a = val(i, j, k) > 0
          if (a !== val(i + 1, j, k) > 0) {
            quad(key(i, j - 1, k - 1), key(i, j, k - 1), key(i, j, k), key(i, j - 1, k), !a)
          }
          if (a !== val(i, j + 1, k) > 0) {
            quad(key(i - 1, j, k - 1), key(i - 1, j, k), key(i, j, k), key(i, j, k - 1), !a)
          }
          if (a !== val(i, j, k + 1) > 0) {
            quad(key(i - 1, j - 1, k), key(i, j - 1, k), key(i, j, k), key(i - 1, j, k), !a)
          }
        }
      }
    }
    // tips that are narrower than the grid, such as the end of a tail: a thin sheet between the lines closes them
    const fine = c / 3
    const y = .12 * c * wide
    for (let z = b[1] + fine / 2; z < b[3]; z += fine) {
      const hits = []
      for (let i = 0; i < outline.length; i++) {
        const p = outline[i]
        const q = outline[(i + 1) % outline.length]
        if (p[1] <= z !== q[1] <= z) hits.push(p[0] + (z - p[1]) / (q[1] - p[1]) * (q[0] - p[0]))
      }
      hits.sort((p, q) => p - q)
      for (let i = 0; i + 1 < hits.length; i += 2) {
        for (let x = hits[i], far = hits[i + 1]; x < far; x += c) {
          const e = Math.min(far, x + c)
          const t = look(f, (x + e) / 2, z)
          if (t > 3 * c * c) continue
          for (const s of [1, -1]) {
            const A = [x, s * y, z - fine / 2]
            const B = [e, s * y, z - fine / 2]
            const C = [e, s * y, z + fine / 2]
            const D = [x, s * y, z + fine / 2]
            for (const v of s > 0 ? [A, C, B, A, D, C] : [A, B, C, A, C, D]) out.push(...v, 0, s, 0)
          }
        }
      }
    }
    return Float32Array.from(out)
  }
  return {
    at: half, normal, most: {x: mx, z: mz, t: wide * Math.sqrt(u[top])}, volume, balls, triangles, wide,
    inside: (x, z) => look(f, x, z) > 0
  }
}

/** A round line through points in space, r[i] thick at point i, with round ends. `closed`: a ring. sides: how many
    edges around. every: 2 leaves out every second point. */
export function tube(p, r, {sides = 8, closed = false, every = 1} = {}) {
  if (every > 1 && p.length > 3 * every) {
    const keep = (_, i) => i % every === 0 || !closed && i === p.length - 1
    r = r.filter(keep)
    p = p.filter(keep)
  }
  const n = p.length
  const out = []
  if (n < 2) return n ? ball(p[0], [r[0], r[0], r[0]]) : new Float32Array(0)
  const dir = p.map((_, i) => unit(
    [0, 1, 2].map(k =>
      p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)][k] - p[closed ? (i + n - 1) % n : Math.max(0, i - 1)][k])
  ))
  // one direction across is carried along the line, so that the tube does not twist
  let a = unit(cross(dir[0], Math.abs(dir[0][1]) < .9 ? [0, 1, 0] : [1, 0, 0]))
  const rings = []
  const ring = (o, t, rad, tip) => {
    const b = cross(t, a)
    rings.push(Array.from({length: sides}, (_, k) => {
      const f = 2 * Math.PI * k / sides
      const q = [0, 1, 2].map(i => Math.cos(f) * a[i] + Math.sin(f) * b[i])
      const s = Math.sqrt(Math.max(0, 1 - tip * tip))
      return [o.map((v, i) => v + rad * (s * q[i] + tip * t[i])), q.map((v, i) => s * v + tip * t[i])]
    }))
  }
  const caps = [-1, -.87, -.5]
  const d = i => dir[i]
  if (!closed) for (const c of caps) ring(p[0], d(0), r[0], c)
  for (let i = 0; i < n; i++) {
    const t = d(i)
    const k = a[0] * t[0] + a[1] * t[1] + a[2] * t[2]
    a = unit(a.map((v, j) => v - k * t[j]))
    ring(p[i], t, r[i], 0)
  }
  if (closed) {
    rings.push(rings[0])
  } else {
    for (const c of [...caps].reverse()) ring(p[n - 1], d(n - 1), r[n - 1], -c)
  }
  // where a ring closes, the carried direction may have turned a little: start with the nearest corner
  let shift = 0
  if (closed) {
    let best = Infinity
    for (let s = 0; s < sides; s++) {
      const e = Math.hypot(...rings[n - 1][0][0].map((v, i) => v - rings[0][s][0][i]))
      if (e < best) {
        best = e
        shift = s
      }
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const s = closed && i === n - 1 ? shift : 0
      const [A, B, C, D] = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1 + s) % sides],
        rings[i + 1][(k + s) % sides]]
      for (const q of [A, B, C, A, C, D]) out.push(...q[0], ...q[1])
    }
  }
  return Float32Array.from(out)
}

/** A ball, or an egg with three half sizes. turn: [a direction for its long x axis]. */
export function ball(o, s, {sides = 18, turn = null} = {}) {
  const out = []
  const rows = Math.max(6, sides >> 1)
  const X = turn ? unit(turn) : [1, 0, 0]
  const Y = turn ? unit(cross([0, 0, 1], X)) : [0, 1, 0]
  const Z = turn ? cross(X, Y) : [0, 0, 1]
  const q = (i, k) => {
    const a = Math.PI * i / rows - Math.PI / 2
    const b = 2 * Math.PI * k / sides
    const v = [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]
    const m = unit(v.map((x, j) => x / s[j]))
    const to = (e, j) => X[j] * e[0] + Y[j] * e[1] + Z[j] * e[2]
    const e = v.map((x, j) => x * s[j])
    return [...[0, 1, 2].map(j => o[j] + to(e, j)), ...[0, 1, 2].map(j => to(m, j))]
  }
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < sides; k++) {
      const A = q(i, k)
      const B = q(i, k + 1)
      const C = q(i + 1, k + 1)
      const D = q(i + 1, k)
      if (i) out.push(...A, ...B, ...C)
      if (i < rows - 1) out.push(...A, ...C, ...D)
    }
  }
  return Float32Array.from(out)
}

/** A round piece of the skin of a ball, `wide` radians from its middle to its edge: a pupil on an eye. */
export function cap(o, r, d, wide, sides = 20) {
  const n = unit(d)
  const a = unit(cross(n, Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0]))
  const b = cross(n, a)
  const out = []
  const rows = 4
  const q = (i, k) => {
    const t = wide * i / rows
    const f = 2 * Math.PI * k / sides
    const v = [0, 1, 2].map(j => Math.cos(t) * n[j] + Math.sin(t) * (Math.cos(f) * a[j] + Math.sin(f) * b[j]))
    return [...o.map((x, j) => x + r * v[j]), ...v]
  }
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < sides; k++) {
      const A = q(i, k)
      const B = q(i, k + 1)
      const C = q(i + 1, k + 1)
      const D = q(i + 1, k)
      for (const v of i ? [A, C, B, A, D, C] : [A, D, C]) out.push(...v)
    }
  }
  return Float32Array.from(out)
}

/** A spot that lies on a puffed body, on both sides of it and a little raised: what somebody drew inside the outline.
    */
export function patch(outline, body, raised) {
  const n = outline.length
  const c = [0, 1].map(k => outline.reduce((s, p) => s + p[k], 0) / n)
  const rings = [0, .3, .55, .75, .9, 1]
  const out = []
  for (const side of [1, -1]) {
    const q = (i, k) => {
      const t = rings[i]
      const p = [mix(c[0], outline[k % n][0], t), mix(c[1], outline[k % n][1], t)]
      const m = body.normal(...p)
      const up = raised * Math.sqrt(1 - t * t)
      const y = body.at(...p)
      const away = unit([outline[k % n][0] - c[0], 0, outline[k % n][1] - c[1]])
      const v = unit(m.map((x, j) => x * (1.05 - t * .6) + away[j] * t * .6))
      return [p[0] + m[0] * up, side * (y + m[1] * up), p[1] + m[2] * up, v[0], side * v[1], v[2]]
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let k = 0; k < n; k++) {
        const A = q(i, k)
        const B = q(i, k + 1)
        const C = q(i + 1, k + 1)
        const D = q(i + 1, k)
        for (const v of i ? [A, B, C, A, C, D] : [A, C, D]) out.push(...v)
      }
    }
  }
  return Float32Array.from(out)
}

/** Several lists of triangles in one. */
export function join(list) {
  const out = new Float32Array(list.reduce((s, a) => s + a.length, 0))
  let at = 0
  for (const a of list) {
    out.set(a, at)
    at += a.length
  }
  return out
}
/** The same triangles, moved by -o: from the frame of the robot into the frame of a part that begins at o. */
export function from(a, o) {
  const b = a.slice()
  for (let i = 0; i < b.length; i += 6) for (let k = 0; k < 3; k++) b[i + k] -= o[k]
  return b
}
