/* Clay from formulas: a shape is a function that says how far away its skin is (below 0: inside). sculpt.js melts
   several
   of them into each other.  (MIT) */

// ---- noise, for a surface made by hand
const H = (x, y, z) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995) | 0
  h = Math.imul(h ^ h >>> 13, 1274126177)
  return ((h ^ h >>> 16) >>> 0) / 4294967295 * 2 - 1
}
export function lumps(x, y, z) {
  const X = Math.floor(x)
  const Y = Math.floor(y)
  const Z = Math.floor(z)
  const f = t => t * t * (3 - 2 * t)
  const u = f(x - X)
  const v = f(y - Y)
  const w = f(z - Z)
  const m = (a, b, t) => a + (b - a) * t
  return m(
    m(m(H(X, Y, Z), H(X + 1, Y, Z), u), m(H(X, Y + 1, Z), H(X + 1, Y + 1, Z), u), v),
    m(m(H(X, Y, Z + 1), H(X + 1, Y, Z + 1), u), m(H(X, Y + 1, Z + 1), H(X + 1, Y + 1, Z + 1), u), v), w
  )
}

// ---- shapes
/** The smaller one of two distances, with a soft seam. */
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * .25
}
const around = (pts, r) => [0, 1, 2].map(k => [Math.min(...pts.map(p => p[k])) - r, Math.max(...pts.map(p => p[k])) + r])
/** A rod with two round ends of different size. */
export function rod(a, b, r1, r2) {
  const A = a
  const B = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const l2 = B[0] ** 2 + B[1] ** 2 + B[2] ** 2 || 1e-9
  const rr = r1 - r2
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  const f = (x, y, z) => {
    const px = x - A[0]
    const py = y - A[1]
    const pz = z - A[2]
    const t = px * B[0] + py * B[1] + pz * B[2]
    const u = t - l2
    const qx = px * l2 - B[0] * t
    const qy = py * l2 - B[1] * t
    const qz = pz * l2 - B[2] * t
    const x2 = qx * qx + qy * qy + qz * qz
    const y2 = t * t * l2
    const z2 = u * u * l2
    const k = Math.sign(rr) * rr * rr * x2
    return a2 <= 0
      ? Math.sqrt(px * px + py * py + pz * pz) - r1
      : Math.sign(u) * a2 * z2 > k
      ? Math.sqrt(x2 + z2) * il2 - r2
      : Math.sign(t) * a2 * y2 < k ? Math.sqrt(x2 + y2) * il2 - r1 : (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - r1
  }
  return {f, box: around([a, b], Math.max(r1, r2)), from: [...a, r1]}
}
export function egg(c, r) {
  return {
    box: c.map((v, i) => [v - r[i], v + r[i]]),
    f: (x, y, z) => {
      const a = (x - c[0]) / r[0]
      const b = (y - c[1]) / r[1]
      const d = (z - c[2]) / r[2]
      const k0 = Math.sqrt(a * a + b * b + d * d)
      const u = a / r[0]
      const v = b / r[1]
      const w = d / r[2]
      const k1 = Math.sqrt(u * u + v * v + w * w) || 1e-6
      return k0 < 1e-4 ? -Math.min(...r) : k0 * (k0 - 1) / k1
    }
  }
}
/** A foot: an egg that stands flat. */
export function foot(c, r, floor) {
  const e = egg(c, r)
  return {box: e.box, from: [...c, r[2]], f: (x, y, z) => -smin(-e.f(x, y, z), z - floor, .012)}
}

/** How far from a closed line, and where on it. */
function near(P, x, z) {
  let b = 1e9
  let bx = 0
  let bz = 0
  let ins = false
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[j]
    const c = P[i]
    const ux = c[0] - a[0]
    const uz = c[1] - a[1]
    let t = ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz || 1)
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const qx = a[0] + t * ux
    const qz = a[1] + t * uz
    const d = (x - qx) * (x - qx) + (z - qz) * (z - qz)
    if (d < b) {
      b = d
      bx = qx
      bz = qz
    }
    if ((a[1] > z) !== (c[1] > z) && x < (c[0] - a[0]) * (z - a[1]) / (c[1] - a[1]) + a[0]) ins = !ins
  }
  return [Math.sqrt(b), bx, bz, ins]
}
/** A closed line, puffed up like a balloon: the height over the sheet is the root of what solves "its curvature is the
    same everywhere". A circle becomes a ball. k: how thick, 1 = a ball. grow: how much is laid on all around, as thick
    as the pen was. high(x, z): half the thickness there. */
export function balloon(P, k = .8, {g = .005, grow = 0} = {}) {
  let x0 = 1e9
  let x1 = -1e9
  let z0 = 1e9
  let z1 = -1e9
  for (const [x, z] of P) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    z0 = Math.min(z0, z)
    z1 = Math.max(z1, z)
  }
  const B = [[x0, x1], [z0, z1]]
  x0 -= .05
  z0 -= .05
  x1 += .05
  z1 += .05
  const nx = Math.ceil((x1 - x0) / g) + 1
  const nz = Math.ceil((z1 - z0) / g) + 1
  const u = new Float32Array(nx * nz)
  const d = new Float32Array(nx * nz)
  const bx = new Float32Array(nx * nz)
  const bz = new Float32Array(nx * nz)
  const band = []
  const of = A => (x, z) => {
    let a = (x - x0) / g
    let b = (z - z0) / g
    a = a < 0 ? 0 : a > nx - 1.001 ? nx - 1.001 : a
    b = b < 0 ? 0 : b > nz - 1.001 ? nz - 1.001 : b
    const i = a | 0
    const j = b | 0
    const s = a - i
    const t = b - j
    const q = j * nx + i
    return (A[q] * (1 - s) + A[q + 1] * s) * (1 - t) + (A[q + nx] * (1 - s) + A[q + nx + 1] * s) * t
  }
  const get = of(u)
  const deepAt = of(d)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i
      const x = x0 + i * g
      const z = z0 + j * g
      const [e, px, pz, ins] = near(P, x, z)
      const l = e || 1e-9
      const s = ins ? 1 : -1
      d[q] = s * e
      bx[q] = px + (x - px) / l * s * 2.2 * g
      bz[q] = pz + (z - pz) / l * s * 2.2 * g
      if (d[q] > 0 && d[q] < 1.3 * g) band.push(q)
      u[q] = d[q] > 0 ? e * e : 0
    }
  }
  const deep = []
  for (let j = 1; j < nz - 1; j++) {
    for (const odd of [0, 1]) {
      for (let i = 1; i < nx - 1; i++) { if ((i + j & 1) === odd && d[j * nx + i] >= 1.3 * g) deep.push(j * nx + i) }
    }
  }
  for (let n = 0, off = 1; n < 420 && (n < 30 || off > 2e-4 * g); n++) {
    off = 0
    for (let pass = 0; pass < 2; pass++) {
      for (const q of deep) {
        if ((q % nx + (q / nx | 0) & 1) !== pass) continue
        const v = 1.88 * ((u[q - 1] + u[q + 1] + u[q - nx] + u[q + nx]) / 4 + g * g - u[q])
        u[q] += v
        if (v > off || -v > off) off = Math.abs(v)
      }
    }
    for (const q of band) u[q] = d[q] * get(bx[q], bz[q]) / (2.2 * g)
  }
  for (let q = 0; q < u.length; q++) { if (d[q] <= 0) bx[q] = d[q] * Math.max(.02, get(bx[q], bz[q]) / (2.2 * g)) }
  for (let q = 0; q < u.length; q++) if (d[q] <= 0) u[q] = bx[q]
  const k2 = 1 / (k * k)
  const e = g
  // beside the sheet nothing is nearer than the line itself
  const f = (x, y, z) => {
    const v = get(x, z)
    const F = y * y * k2 - v
    const gx = (get(x + e, z) - get(x - e, z)) / (2 * e)
    const gz = (get(x, z + e) - get(x, z - e)) / (2 * e)
    const gy = 2 * y * k2
    const e_ = F / Math.sqrt(gx * gx + gy * gy + gz * gz + 4 * Math.abs(F) + 1e-7)
    return (v < 0 ? Math.max(e_, -deepAt(x, z)) : e_) - grow
  }
  let most = 0
  for (const v of u) most = Math.max(most, v)
  const t = k * Math.sqrt(most) + grow
  return {
    f, high: (x, z) => k * Math.sqrt(Math.max(0, get(x, z))) + grow, in: (x, z) => get(x, z) > 0,
    box: [[B[0][0] - grow, B[0][1] + grow], [-t, t], [B[1][0] - grow, B[1][1] + grow]], most: t
  }
}
/** The flap of an ear: a thin balloon that leans away from the head. side(z): where its middle is. */
export function flap(P, side, k, grow) {
  const b = balloon(P, k, {g: .004, grow})
  const zs = b.box[2]
  const ys = [side(zs[0]), side(zs[1])]
  return {
    f: (x, y, z) => b.f(x, y - side(z), z) * .9,
    box: [b.box[0], [Math.min(...ys) - b.most, Math.max(...ys) + b.most], zs]
  }
}

const SIDE = 28      // bytes of a corner: see sculpt.js
/** A turned thing from its profile [radius, height], all of one bone: a pencil, an eyelid. Sharp corners: give the
    point twice. */
export function turned(prof, N = 40) {
  const P = prof.length
  const n = P * (N + 1)
  const out = new ArrayBuffer(n * SIDE)
  const F = new Float32Array(out)
  const B = new Int8Array(out)
  const U = new Uint8Array(out)
  const tri = []
  prof.forEach(([r, z], i) => {
    const a = prof[Math.max(0, i - 1)]
    const b = prof[Math.min(P - 1, i + 1)]
    const p = a[0] === r && a[1] === z ? [r, z] : a
    const q = b[0] === r && b[1] === z ? [r, z] : b
    let nr = q[1] - p[1]
    let nz = p[0] - q[0]
    const l = Math.hypot(nr, nz) || 1
    nr /= l
    nz /= l
    for (let j = 0; j <= N; j++) {
      const t = j / N * 2 * Math.PI
      const c = Math.cos(t)
      const s = Math.sin(t)
      const k = i * (N + 1) + j
      F.set([r * c, r * s, z], k * SIDE / 4)
      B.set([nr * c * 127, nr * s * 127, nz * 127, 127], k * SIDE + 12)
      U[k * SIDE + 20] = 255
      U.set([255, 255, 255, 0], k * SIDE + 24)
    }
  })
  for (let i = 0; i < P - 1; i++) {
    for (let j = 0; j < N; j++) {
      const a = i * (N + 1) + j
      const b = a + N + 1
      tri.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  return {verts: U, index: new Uint16Array(tri), n}
}
/** A ball; f: how lumpy. */
export function sphere(f = 0, k = 3, rows = 40, N = 64) {
  const m = turned(
    Array.from({length: rows + 1}, (_, i) => {
      const a = -Math.PI / 2 + Math.PI * i / rows
      return [Math.max(1e-5, Math.cos(a)), Math.sin(a)]
    }), N
  )
  if (f) {
    const F = new Float32Array(m.verts.buffer)
    const W = SIDE / 4
    for (let i = 0; i < m.n; i++) {
      const x = F[W * i]
      const y = F[W * i + 1]
      const z = F[W * i + 2]
      const s = 1 + f * (lumps(x * k + 5, y * k, z * k) + .4 * lumps(x * 2.4 * k, y * 2.4 * k + 3, z * 2.4 * k))
      F[W * i] *= s
      F[W * i + 1] *= s
      F[W * i + 2] *= s
    }
  }
  return m
}
