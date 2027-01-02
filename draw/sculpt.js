/* Shapes from formulas (field.js) -> one skin of clay over bones.  (MIT)

   sculpt(parts, {h}) -> {verts, index, n}: 28 bytes a corner: place (3 floats), normal and the dark of the corners (4
   bytes), bones (4), how much of each (4), colour and "may be painted on" (4)
     parts: [{f, box, bone, bone2, on, k, color, paint, leg, from}]
       f      (x, y, z) -> distance, below 0 inside;  box: [[x, x], [y, y], [z, z]] around it
       bone   its bone, or (x, y, z) -> [[bone, how much], ...];  bone2: the bone of its mirror image, if that is
              another
       on     the part that it grows from: at the seam the two share their bones;  k: how softly it melts in
       leg    the number of its leg; from: [x, y, z, radius] where this piece of the leg begins

   All parts melt into each other, but a leg only melts into the body, where it begins. Otherwise two feet that stand
   close
   together would become one lump, and tear when the legs move apart. So there is one skin for the body and one for each
   leg, all on the same grid of points: where only one of them has something to say, they have the same corners, and
   there
   they are sewn together without a seam.
   Everything is symmetric: only what belongs to the left side is calculated, the right side is its mirror image. */
import {lumps, smin} from './field.js'

export const SIDE = 28      // bytes of a corner
// the softest seam: see `k` of a thigh in rig.js
const NEARBY = 5.2
const MELT = .034
const WHITE = [255, 255, 255]
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
// about a point of the grid: the leg has a say here; the body has; it is near the free part of the leg
const MINE = 1
const BODY = 2
const LOW = 4

/** Where the cells of a surface have their corner: the middle of the places where it cuts the edges. null: nowhere. */
function cut(v) {
  let m = 0
  for (let c = 0; c < 8; c++) if (v[c] < 0) m |= 1 << c
  if (!m || m === 255) return null
  let x = 0
  let y = 0
  let z = 0
  let n = 0
  for (const [a, b] of EDGES) {
    if ((m >> a & 1) === (m >> b & 1)) continue
    const t = v[a] / (v[a] - v[b])
    x += (a & 1) + ((b & 1) - (a & 1)) * t
    y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t
    z += (a >> 2) + ((b >> 2) - (a >> 2)) * t
    n++
  }
  return [x / n, y / n, z / n]
}
/** A value between the points of a grid. */
function between(A, nx, ny, nz, a, b, c) {
  a = a < 0 ? 0 : a > nx - 1.001 ? nx - 1.001 : a
  b = b < 0 ? 0 : b > ny - 1.001 ? ny - 1.001 : b
  c = c < 0 ? 0 : c > nz - 1.001 ? nz - 1.001 : c
  const i = a | 0
  const j = b | 0
  const k = c | 0
  const s = a - i
  const t = b - j
  const r = c - k
  const q = (k * ny + j) * nx + i
  const l = nx * ny
  const low = (A[q] * (1 - s) + A[q + 1] * s) * (1 - t) + (A[q + nx] * (1 - s) + A[q + nx + 1] * s) * t
  const high = (A[q + l] * (1 - s) + A[q + l + 1] * s) * (1 - t) + (A[q + l + nx] * (1 - s) + A[q + l + nx + 1] * s) * t
  return low * (1 - r) + high * r
}
const beside = (q, x, y, z) => {
  // how far a point is from a box
  const u = Math.max(q[0][0] - x, 0, x - q[0][1])
  const v = Math.max(q[1][0] - y, 0, y - q[1][1])
  const w = Math.max(q[2][0] - z, 0, z - q[2][1])
  return Math.sqrt(u * u + v * v + w * w)
}

export function sculpt(parts, {h = .006, box, rough = .0021, grain = 17, tau = .013} = {}) {
  const around = k => {
    const a = Math.min(...parts.map(p => p.box[k][0]))
    const b = Math.max(...parts.map(p => p.box[k][1]))
    return [a - 2.5 * h, b + 2.5 * h]
  }
  const [X, Y, Z] = box || [0, 1, 2].map(around)
  const steps = l => Math.ceil(l / h / 4) * 4 + 1
  // the middle of the first layer of cells lies on y = 0, so that both halves share its corners
  const nx = steps(X[1] - X[0])
  const ny = steps(Y[1] + h / 2)
  const nz = steps(Z[1] - Z[0])
  const sy = nx
  const sz = nx * ny
  const px = i => X[0] + i * h
  const py = j => (j - .5) * h
  const pz = k => Z[0] + k * h
  const noise = (x, y, z) => rough
    && rough
      * (lumps(x * grain, y * grain, z * grain) + .5 * lumps(x * grain * 2.3 + 9, y * grain * 2.3, z * grain * 2.3))
  /** How far away the skin of these parts is, all melted together. */
  const melted = (L, x, y, z, d = L[0].f(x, y, z), from = 1) => {
    for (let i = from; i < L.length; i++) {
      const p = L[i]
      const e = p.f(x, y, z)
      if (e < d + p.k) d = smin(d, e, p.k)
    }
    return d
  }
  const field = (L, x, y, z) => {
    if (y < 0) y = -y
    return melted(L, x, y, z) + noise(x, y, z)
  }
  const reach = 2 * 1.7321 * h      // from the middle of a block of 4 x 4 x 4 points to its corner
  const fine = d => Math.abs(d) <= NEARBY * h + reach * .4

  // ---- first roughly, in blocks; finely where the skin is, and only with the parts that are near
  const Bx = (nx - 1) / 4 + 1
  const By = (ny - 1) / 4 + 1
  const Bz = (nz - 1) / 4 + 1
  const blocks = Bx * By * Bz
  const all = {D: new Float32Array(nx * ny * nz), wide: new Float32Array(blocks), lists: Array(blocks)}
  const hasLegs = parts.some(p => p.leg !== undefined)
  const body = hasLegs ? {D: new Float32Array(nx * ny * nz), wide: new Float32Array(blocks), lists: Array(blocks)} : all
  const still = parts.filter(p => p.leg === undefined)
  const inBlock = (a, b, c, f) => {
    for (let k = 4 * c; k < Math.min(nz, 4 * c + 4); k++) {
      for (let j = 4 * b; j < Math.min(ny, 4 * b + 4); j++) {
        for (let i = 4 * a; i < Math.min(nx, 4 * a + 4); i++) f(k * sz + j * sy + i, i, j, k)
      }
    }
  }
  const nearParts = (list, x, y, z) => {
    const ds = []
    let best = 1e9
    for (const p of list) {
      const far = beside(p.box, x, y, z)
      if (far > best + 2 * reach + .05) continue
      const d = far > .12 ? far : p.f(x, y, z)
      ds.push([p, d])
      if (d < best) best = d
    }
    return [best, ds.filter(([p, d]) => d < best + 2 * reach + p.k + .012).map(v => v[0])]
  }
  for (let c = 0; c < Bz; c++) {
    for (let b = 0; b < By; b++) {
      for (let a = 0; a < Bx; a++) {
        const id = (c * By + b) * Bx + a
        const x = px(4 * a + 2)
        const y = py(4 * b + 2)
        const z = pz(4 * c + 2)
        for (const [G, list] of hasLegs ? [[all, parts], [body, still]] : [[all, parts]]) {
          const [best, L] = nearParts(list, x, y, z)
          const same = G === body && hasLegs && !all.lists[id].some(p => p.leg !== undefined)
          G.lists[id] = L
          G.wide[id] = best
          if (same) {
            inBlock(a, b, c, q => { body.D[q] = all.D[q] })
          } else if (!fine(best)) {
            inBlock(a, b, c, q => { G.D[q] = best })
          } else {
            inBlock(a, b, c, (q, i, j, k) => { G.D[q] = field(L, px(i), py(j), pz(k)) })
          }
        }
      }
    }
  }
  const blockOf = (x, y, z) => {
    const in_ = (v, n) => Math.max(0, Math.min(n - 1, v / 4 | 0))
    return (in_((z - Z[0]) / h, Bz) * By + in_((y < 0 ? -y : y) / h + .5, By)) * Bx + in_((x - X[0]) / h, Bx)
  }
  /** The distance from the grid: quick, and good enough for the dark of the corners. */
  const quick = (G, x, y, z, far) => {
    const a = (x - X[0]) / h
    const b = Math.abs(y) / h + .5
    const c = (z - Z[0]) / h
    return far ? between(G.wide, Bx, By, Bz, a / 4 - .5, b / 4 - .5, c / 4 - .5) : between(G.D, nx, ny, nz, a, b, c)
  }

  // ---- corners: {x, y, z, leg, free}. A number for each, twice as large, and one more for its mirror image
  const corners = []
  const tri = []
  const eight = [0, 0, 0, 0, 0, 0, 0, 0]
  const own = new Int32Array(nx * ny * nz).fill(-2)
  /** The corner of the skin of the body in this cell; left of the middle it is the mirror image of one on the right. */
  const bodyCorner = (i, j, k) => {
    const flip = j < 0 ? 1 : 0
    const q = k * sz + (flip ? -j : j) * sy + i
    if (own[q] === -2) {
      for (let c = 0; c < 8; c++) eight[c] = body.D[q + (c & 1) + (c >> 1 & 1) * sy + (c >> 2) * sz]
      const t = cut(eight)
      const m = flip ? -j : j
      own[q] = t ? corners.push({x: px(i + t[0]), y: m ? py(m + t[1]) : 0, z: pz(k + t[2]), mid: !m}) - 1 : -1
    }
    return own[q] < 0 ? -1 : 2 * own[q] + (corners[own[q]].mid ? 0 : flip)
  }
  const quad = (inside, a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    inside ? tri.push(a, b, c, a, c, d) : tri.push(a, c, b, a, d, c)
  }

  // ---- the skin of each leg, on its own piece of the grid. It also has the body in it, where the two melt together
  const limbs = []
  for (const g of [...new Set(parts.map(p => p.leg))].filter(g => g !== undefined)) {
    const P = parts.filter(p => p.leg === g)
    // as soon as a joint of the leg is clear of the body, the leg goes on alone
    const clear = P.map(p => !still.some(o => o.f(p.from[0], Math.abs(p.from[1]), p.from[2]) < p.from[3] + MELT + .008))
    let first = P.length
    while (first > 1 && clear[first - 1]) first--
    const lo = [0, 1, 2].map(k => Math.min(...P.map(p => p.box[k][0])) - MELT - 3 * h)
    const hi = [0, 1, 2].map(k => Math.max(...P.map(p => p.box[k][1])) + MELT + 3 * h)
    const i0 = Math.max(0, Math.floor((lo[0] - X[0]) / h))
    const i1 = Math.min(nx - 1, Math.ceil((hi[0] - X[0]) / h))
    const j0 = Math.max(2 - ny, Math.floor(lo[1] / h + .5))
    const j1 = Math.min(ny - 1, Math.ceil(hi[1] / h + .5))
    const k0 = Math.max(0, Math.floor((lo[2] - Z[0]) / h))
    const k1 = Math.min(nz - 1, Math.ceil((hi[2] - Z[0]) / h))
    const mx = i1 - i0 + 1
    const my = j1 - j0 + 1
    const mz = k1 - k0 + 1
    const size = mx * my * mz
    const alone = new Float32Array(size).fill(1)
    const both = new Float32Array(size)
    const flags = new Uint8Array(size)
    const bodyAt = (i, j, k) => k * sz + (j > 0 ? j : 1 - j) * sy + i
    for (let k = k0; k <= k1; k += 4) {
      for (let j = j0; j <= j1; j += 4) {
        for (let i = i0; i <= i1; i += 4) {
          const x = px(i + 1.5)
          const y = py(j + 1.5)
          const z = pz(k + 1.5)
          let d = 1e9
          for (const p of P) if (beside(p.box, x, y, z) < d) d = Math.min(d, p.f(x, y, z))
          const near = d < reach + MELT + 2 * h
          for (let c = k; c < Math.min(k + 4, k1 + 1); c++) {
            for (let b = j; b < Math.min(j + 4, j1 + 1); b++) {
              for (let a = i; a < Math.min(i + 4, i1 + 1); a++) {
                const q = ((c - k0) * my + b - j0) * mx + a - i0
                const d0 = body.D[bodyAt(a, b, c)]
                both[q] = d0
                flags[q] = BODY
                if (!near) continue
                const x = px(a)
                const y = py(b)
                const z = pz(c)
                const n = noise(x, Math.abs(y), z)
                let least = 1e9
                let m = 0
                let e = 0
                for (let s = 0; s < P.length; s++) {
                  const v = P[s].f(x, y, z)
                  e = s ? v < e + P[s].k ? smin(e, v, P[s].k) : e : v
                  if (v < least) {
                    least = v
                    m = s
                  }
                }
                // far from its own skin the body is only known roughly
                const L = body.lists[blockOf(x, y, z)]
                const D = fine(body.wide[blockOf(x, y, z)]) || !L.length ? d0 : field(L, x, y, z)
                alone[q] = e + n
                let u = D - n
                for (const p of P) {
                  const v = p.f(x, y, z)
                  if (v < u + p.k) u = smin(u, v, p.k)
                }
                both[q] = u + n
                flags[q] = (e < D - n + MELT ? MINE : 0) | (D - n < e + MELT ? BODY : 0) | (m >= first ? LOW : 0)
              }
            }
          }
        }
      }
    }
    // what stands in the eight points of a cell
    const says = new Uint8Array(size)
    const ax = mx
    const az = mx * my
    for (let c = 0; c < mz - 1; c++) {
      for (let b = 0; b < my - 1; b++) {
        for (let a = 0; a < mx - 1; a++) {
          const q = c * az + b * ax + a
          for (let e = 0; e < 8; e++) says[q] |= flags[q + (e & 1) + (e >> 1 & 1) * ax + (e >> 2) * az]
        }
      }
    }
    limbs.push({g, P, first, i0, j0, k0, mx, my, mz, ax, az, alone, both, flags, says, made: [new Map(), new Map()]})
  }
  /** Does this edge of the grid belong to the place where this leg melts into the body? Then the leg draws the skin
      there. s: which way the edge goes, 0 = x, 1 = y, 2 = z. */
  const claims = (l, i, j, k, s) => {
    const a = i - l.i0
    const b = j - l.j0
    const c = k - l.k0
    if (a < 1 || b < 1 || c < 1 || a > l.mx - 3 || b > l.my - 3 || c > l.mz - 3) return false
    const q = (c * l.my + b) * l.mx + a
    const [d, u, w] = [[1, l.ax, l.az], [l.ax, l.az, 1], [l.az, 1, l.ax]][s]
    if (l.flags[q] & l.flags[q + d] & LOW) return false
    return ((l.says[q] | l.says[q - u] | l.says[q - u - w] | l.says[q - w]) & MINE) > 0
  }

  // ---- the skin of the body, where no leg is
  const W = [[1, sy, sz], [sy, sz, 1], [sz, 1, sy]]
  const step = [
    [[0, 0, 0], [0, -1, 0], [0, -1, -1], [0, 0, -1]], [[0, 0, 0], [0, 0, -1], [-1, 0, -1], [-1, 0, 0]],
    [[0, 0, 0], [-1, 0, 0], [-1, -1, 0], [0, -1, 0]]
  ]
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const q = k * sz + j * sy + i
        const inside = body.D[q] < 0
        for (let s = 0; s < 3; s++) {
          if (inside === body.D[q + W[s][0]] < 0) continue
          if (s === 0 ? !j || !k : s === 1 ? !j || !k || !i : !i || !j) continue
          if (limbs.some(l => claims(l, i, j, k, s) || claims(l, i, s === 1 ? -j : 1 - j, k, s))) continue
          quad(inside, ...step[s].map(([a, b, c]) => bodyCorner(i + a, j + b, k + c)))
        }
      }
    }
  }
  for (const l of limbs) {
    const V = [[1, l.ax, l.az], [l.ax, l.az, 1], [l.az, 1, l.ax]]
    /** free: the skin of the leg alone. */
    const corner = (a, b, c, free) => {
      const q = (c * l.my + b) * l.mx + a
      const says = l.says[q]
      if (!free && !(says & MINE)) return bodyCorner(a + l.i0, b + l.j0, c + l.k0)
      const melts = !free && (says & BODY) > 0
      const made = l.made[melts ? 1 : 0]
      const A = melts ? l.both : l.alone
      if (!made.has(q)) {
        for (let e = 0; e < 8; e++) eight[e] = A[q + (e & 1) + (e >> 1 & 1) * l.ax + (e >> 2) * l.az]
        const t = cut(eight)
        made.set(
          q,
          t
            ? corners.push({x: px(a + l.i0 + t[0]), y: py(b + l.j0 + t[1]), z: pz(c + l.k0 + t[2]), limb: l, melts}) - 1
            : -1
        )
      }
      const id = made.get(q)
      return id < 0 ? -1 : 2 * id
    }
    for (let c = 1; c < l.mz - 2; c++) {
      for (let b = 1; b < l.my - 2; b++) {
        for (let a = 1; a < l.mx - 2; a++) {
          const q = (c * l.my + b) * l.mx + a
          for (let s = 0; s < 3; s++) {
            const free = (l.flags[q] & l.flags[q + V[s][0]] & LOW) > 0
            const A = free ? l.alone : l.both
            const inside = A[q] < 0
            if (inside === A[q + V[s][0]] < 0) continue
            if (!free && !claims(l, a + l.i0, b + l.j0, c + l.k0, s)) continue
            quad(inside, ...step[s].map(([i, j, k]) => corner(a + i, b + j, c + k, free)))
          }
        }
      }
    }
  }

  // ---- each corner: exactly onto the skin, its normal, how dark it is there, its bones and its colour
  let n = 0
  const left = new Int32Array(corners.length)
  const right = new Int32Array(corners.length)
  corners.forEach((v, i) => {
    left[i] = n++
    right[i] = v.mid ? left[i] : n++
  })
  const out = new ArrayBuffer(n * SIDE)
  const F = new Float32Array(out)
  const S = new Int8Array(out)
  const U = new Uint8Array(out)
  const e = h * .9
  const tc = Math.max(.0016, .3 * h)
  corners.forEach((v, i) => {
    let {x, y, z} = v
    const {mid, limb, melts} = v
    const block = blockOf(x, y, z)
    const near = body.lists[block]
    const L = !limb ? all.lists[block].length ? all.lists[block] : near : melts ? [...near, ...limb.P] : limb.P
    const f = !limb
      ? (x, y, z) => field(near, x, y, z)
      : (x, y, z) => {
          const a = Math.abs(y)
          return noise(x, a, z) + (melts ? melted(limb.P, x, y, z, melted(near, x, a, z), 0) : melted(limb.P, x, y, z))
        }
    let gx
    let gy
    let gz
    for (let r = 0; r < 2; r++) {
      gx = f(x + e, y, z) - f(x - e, y, z)
      gy = mid ? 0 : f(x, y + e, z) - f(x, y - e, z)
      gz = f(x, y, z + e) - f(x, y, z - e)
      const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
      gx /= l
      gy /= l
      gz /= l
      if (r) break
      const d = Math.max(-h, Math.min(h, f(x, y, z))) * .8
      x -= gx * d
      y -= gy * d
      z -= gz * d
      if (y < 0 && !limb) y = 0
    }
    const ds = L.map(p => p.f(x, p.leg === undefined ? Math.abs(y) : y, z))
    let m = 0
    for (let j = 1; j < ds.length; j++) if (ds[j] < ds[m]) m = j
    // the dark of the corners. A leg does not get dark from its neighbours: they will not stay there
    let free = 0
    if (limb) {
      const trunk = melts ? Math.min(...ds.slice(0, near.length)) : MELT
      const leg = Math.min(...melts ? ds.slice(near.length) : ds)
      free = Math.max(0, Math.min(1, (trunk - leg) / MELT))
    }
    let o = 0
    let w = 1
    for (const t of [.008, .018, .034, .06, .095]) {
      const a = x + gx * t
      const b = y + gy * t
      const c = z + gz * t
      const far = t > 4 * h
      let d = free < 1 ? quick(all, a, b, c, far) : 0
      if (free) d += (Math.min(quick(body, a, b, c, far), melted(limb.P, a, b, c)) - d) * free
      o += Math.max(0, 1 - d / t) * w
      w *= .72
    }
    const dark = Math.round(254 * Math.max(.1, 1 - .42 * o)) - 127
    const col = [0, 0, 0, 0]
    let cw = 0
    ds.forEach((d, j) => {
      const u = (d - ds[m]) / tc
      if (u > 6) return
      const c = L[j].color || WHITE
      const v = Math.exp(-u)
      cw += v
      col[0] += c[0] * v
      col[1] += c[1] * v
      col[2] += c[2] * v
      col[3] += (L[j].paint ? 255 : 0) * v
    })
    for (const side of mid ? [1] : [1, -1]) {
      const q = side > 0 ? left[i] : right[i]
      const share = new Map()
      const give = (b, v) => share.set(b, (share.get(b) || 0) + v)
      F.set([x, side * y, z], q * SIDE / 4)
      S.set([gx * 127, side * gy * 127, gz * 127, dark], q * SIDE + 12)
      L.forEach((p, j) => {
        if (j !== m && p.on !== L[m] && L[m].on !== p) return
        const v = Math.exp(-(ds[j] - ds[m]) / tau)
        if (v < .01) return
        const own = side < 0 && p.bone2 !== undefined ? p.bone2 : p.bone
        if (typeof own !== 'function') {
          give(own, v)
        } else {
          for (const [b, s] of own(x, y, z)) give(b, v * s)
        }
      })
      const s = [...share].filter(a => a[1] > .004).sort((a, b) => b[1] - a[1]).slice(0, 4)
      const t = s.reduce((a, b) => a + b[1], 0)
      let rest = 255
      for (let c = s.length - 1; c >= 0; c--) {
        const r = c ? Math.floor(s[c][1] / t * 255) : rest
        rest -= r
        U[q * SIDE + 16 + c] = s[c][0]
        U[q * SIDE + 20 + c] = r
      }
      for (let c = 0; c < 4; c++) U[q * SIDE + 24 + c] = col[c] / cw
    }
  })
  // ---- and everything once more in the mirror
  const k = tri.length
  const index = n > 65535 ? new Uint32Array(2 * k) : new Uint16Array(2 * k)
  const here = c => c & 1 ? right[c >> 1] : left[c >> 1]
  const there = c => c & 1 ? left[c >> 1] : right[c >> 1]
  for (let i = 0; i < k; i += 3) {
    index.set([here(tri[i]), here(tri[i + 1]), here(tri[i + 2])], i)
    index.set([there(tri[i]), there(tri[i + 2]), there(tri[i + 1])], k + i)
  }
  return {verts: U, index, n}
}
