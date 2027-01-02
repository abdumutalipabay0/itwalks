/* Clay from formulas: a shape is a function that says how far away its skin is (below 0: inside). Several of them melt into each other and become one mesh over bones.
   Everything here is symmetric: only the left half (y >= 0) is calculated, the right half is its mirror image.  (MIT)

   sculpt(parts, {h}) -> {verts, index, n}: 28 bytes a corner: place (3 floats), normal and the dark of the corners (4 bytes), bones (4), how much of each (4), colour and "may be painted on" (4)
     parts: [{f, box, bone, bone2, on, k, color, paint}]
       f      (x, y, z) -> distance;  box: [[x, x], [y, y], [z, z]] around it
       bone   its bone, or (x, y, z) -> [[bone, how much], ...];  bone2: the bone of its mirror image, if that is another one
       on     the part that it grows from: at the seam the two share their bones;  k: how softly it melts in */

// ---- noise, for a surface made by hand
const H = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295 * 2 - 1 }
export function lumps(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), m = (a, b, t) => a + (b - a) * t; return m(m(m(H(X, Y, Z), H(X + 1, Y, Z), u), m(H(X, Y + 1, Z), H(X + 1, Y + 1, Z), u), v), m(m(H(X, Y, Z + 1), H(X + 1, Y, Z + 1), u), m(H(X, Y + 1, Z + 1), H(X + 1, Y + 1, Z + 1), u), v), w) }

// ---- shapes
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25 }
const around = (pts, r) => [0, 1, 2].map(k => [Math.min(...pts.map(p => p[k])) - r, Math.max(...pts.map(p => p[k])) + r])
/** A rod with two round ends of different size. */
export function rod(a, b, r1, r2) {
  const A = a, B = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = B[0] ** 2 + B[1] ** 2 + B[2] ** 2 || 1e-9, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2
  const f = (x, y, z) => {
    const px = x - A[0], py = y - A[1], pz = z - A[2], t = px * B[0] + py * B[1] + pz * B[2], u = t - l2, qx = px * l2 - B[0] * t, qy = py * l2 - B[1] * t, qz = pz * l2 - B[2] * t, x2 = qx * qx + qy * qy + qz * qz, y2 = t * t * l2, z2 = u * u * l2, k = Math.sign(rr) * rr * rr * x2
    return a2 <= 0 ? Math.sqrt(px * px + py * py + pz * pz) - r1 : Math.sign(u) * a2 * z2 > k ? Math.sqrt(x2 + z2) * il2 - r2 : Math.sign(t) * a2 * y2 < k ? Math.sqrt(x2 + y2) * il2 - r1 : (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - r1
  }
  return {f, box: around([a, b], Math.max(r1, r2))}
}
export function egg(c, r) { return {box: c.map((v, i) => [v - r[i], v + r[i]]), f: (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.sqrt(a * a + b * b + d * d), u = a / r[0], v = b / r[1], w = d / r[2], k1 = Math.sqrt(u * u + v * v + w * w) || 1e-6; return k0 < 1e-4 ? -Math.min(...r) : k0 * (k0 - 1) / k1 }} }
/** A foot: an egg that stands flat. */
export function foot(c, r, floor) { const e = egg(c, r); return {box: e.box, f: (x, y, z) => -smin(-e.f(x, y, z), z - floor, .012)} }

/** How far from a closed line, and where on it. */
function near(P, x, z) { let b = 1e9, bx = 0, bz = 0, ins = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], c = P[i], ux = c[0] - a[0], uz = c[1] - a[1]; let t = ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz || 1); t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = a[0] + t * ux, qz = a[1] + t * uz, d = (x - qx) * (x - qx) + (z - qz) * (z - qz); if (d < b) { b = d; bx = qx; bz = qz } if ((a[1] > z) !== (c[1] > z) && x < (c[0] - a[0]) * (z - a[1]) / (c[1] - a[1]) + a[0]) ins = !ins } return [Math.sqrt(b), bx, bz, ins] }
/** A closed line, puffed up like a balloon: the height over the sheet is the root of what solves "its curvature is the same everywhere". A circle becomes a ball.
    k: how thick, 1 = a ball. grow: how much is laid on all around, as thick as the pen was. high(x, z): half the thickness there. */
export function balloon(P, k = .8, {g = .005, grow = 0} = {}) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
  const B = [[x0, x1], [z0, z1]]; x0 -= .05; z0 -= .05; x1 += .05; z1 += .05
  const nx = Math.ceil((x1 - x0) / g) + 1, nz = Math.ceil((z1 - z0) / g) + 1, u = new Float32Array(nx * nz), d = new Float32Array(nx * nz), bx = new Float32Array(nx * nz), bz = new Float32Array(nx * nz), band = []
  const of = A => (x, z) => { let a = (x - x0) / g, b = (z - z0) / g; a = a < 0 ? 0 : a > nx - 1.001 ? nx - 1.001 : a; b = b < 0 ? 0 : b > nz - 1.001 ? nz - 1.001 : b; const i = a | 0, j = b | 0, s = a - i, t = b - j, q = j * nx + i; return (A[q] * (1 - s) + A[q + 1] * s) * (1 - t) + (A[q + nx] * (1 - s) + A[q + nx + 1] * s) * t }, get = of(u), deepAt = of(d)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, x = x0 + i * g, z = z0 + j * g, [e, px, pz, ins] = near(P, x, z), l = e || 1e-9, s = ins ? 1 : -1; d[q] = s * e; bx[q] = px + (x - px) / l * s * 2.2 * g; bz[q] = pz + (z - pz) / l * s * 2.2 * g; if (d[q] > 0 && d[q] < 1.3 * g) band.push(q); u[q] = d[q] > 0 ? e * e : 0 }
  const deep = []; for (let j = 1; j < nz - 1; j++) for (const odd of [0, 1]) for (let i = 1; i < nx - 1; i++) if ((i + j & 1) === odd && d[j * nx + i] >= 1.3 * g) deep.push(j * nx + i)
  for (let n = 0, off = 1; n < 420 && (n < 30 || off > 2e-4 * g); n++) {
    off = 0
    for (let pass = 0; pass < 2; pass++) for (const q of deep) { if ((q % nx + (q / nx | 0) & 1) !== pass) continue; const v = 1.88 * ((u[q - 1] + u[q + 1] + u[q - nx] + u[q + nx]) / 4 + g * g - u[q]); u[q] += v; if (v > off || -v > off) off = Math.abs(v) }
    for (const q of band) u[q] = d[q] * get(bx[q], bz[q]) / (2.2 * g)
  }
  for (let q = 0; q < u.length; q++) if (d[q] <= 0) bx[q] = d[q] * Math.max(.02, get(bx[q], bz[q]) / (2.2 * g))
  for (let q = 0; q < u.length; q++) if (d[q] <= 0) u[q] = bx[q]
  const k2 = 1 / (k * k), e = g
  const f = (x, y, z) => { const v = get(x, z), F = y * y * k2 - v, gx = (get(x + e, z) - get(x - e, z)) / (2 * e), gz = (get(x, z + e) - get(x, z - e)) / (2 * e), gy = 2 * y * k2, e_ = F / Math.sqrt(gx * gx + gy * gy + gz * gz + 4 * Math.abs(F) + 1e-7); return (v < 0 ? Math.max(e_, -deepAt(x, z)) : e_) - grow }      // beside the sheet nothing is nearer than the line itself
  let most = 0; for (const v of u) most = Math.max(most, v); const t = k * Math.sqrt(most) + grow
  return {f, high: (x, z) => k * Math.sqrt(Math.max(0, get(x, z))) + grow, in: (x, z) => get(x, z) > 0, box: [[B[0][0] - grow, B[0][1] + grow], [-t, t], [B[1][0] - grow, B[1][1] + grow]], most: t}
}
/** The flap of an ear: a thin balloon that leans away from the head. side(z): where its middle is. */
export function flap(P, side, k, grow) { const b = balloon(P, k, {g: .004, grow}), zs = b.box[2], ys = [side(zs[0]), side(zs[1])]; return {f: (x, y, z) => b.f(x, y - side(z), z) * .9, box: [b.box[0], [Math.min(...ys) - b.most, Math.max(...ys) + b.most], zs]} }

const SIDE = 28, NEARBY = 5.2
/** parts -> mesh. See above. */
export function sculpt(parts, {h = .006, box, rough = .0021, grain = 17, tau = .013} = {}) {
  const [X, Y, Z] = box || [0, 1, 2].map(k => { const a = Math.min(...parts.map(p => p.box[k][0])), b = Math.max(...parts.map(p => p.box[k][1])); return [a - 2.5 * h, b + 2.5 * h] })
  // the middle of the first layer of cells lies on y = 0, so that both halves share its corners
  const nx = Math.ceil((X[1] - X[0]) / h / 4) * 4 + 1, ny = Math.ceil((Y[1] + h / 2) / h / 4) * 4 + 1, nz = Math.ceil((Z[1] - Z[0]) / h / 4) * 4 + 1, D = new Float32Array(nx * ny * nz), sy = nx, sz = nx * ny, py = j => (j - .5) * h
  const Bx = (nx - 1) / 4 + 1, By = (ny - 1) / 4 + 1, Bz = (nz - 1) / 4 + 1, lists = Array(Bx * By * Bz), wide = new Float32Array(Bx * By * Bz)
  const noise = (x, y, z) => rough ? rough * (lumps(x * grain, y * grain, z * grain) + .5 * lumps(x * grain * 2.3 + 9, y * grain * 2.3, z * grain * 2.3)) : 0
  const field = (L, x, y, z) => { if (y < 0) y = -y; let d = L[0].f(x, y, z); for (let i = 1; i < L.length; i++) { const p = L[i], e = p.f(x, y, z); if (e < d + p.k) d = smin(d, e, p.k) } return d + noise(x, y, z) }
  const radius = 2 * 1.7321 * h
  // first roughly, in blocks of 4 x 4 x 4; finely where the skin is, and only with the parts that are near
  for (let c = 0; c < Bz; c++) for (let b = 0; b < By; b++) for (let a = 0; a < Bx; a++) {
    const x = X[0] + (4 * a + 2) * h, y = py(4 * b + 2), z = Z[0] + (4 * c + 2) * h, ds = []; let best = 1e9
    for (const p of parts) { const q = p.box, u = Math.max(q[0][0] - x, 0, x - q[0][1]), v = Math.max(q[1][0] - y, 0, y - q[1][1]), w = Math.max(q[2][0] - z, 0, z - q[2][1]), far = Math.sqrt(u * u + v * v + w * w); if (far > best + 2 * radius + .05) continue; const d = far > .12 ? far : p.f(x, y, z); ds.push([p, d]); if (d < best) best = d }
    const L = ds.filter(([p, d]) => d < best + 2 * radius + p.k + .012).map(v => v[0]), id = (c * By + b) * Bx + a; lists[id] = L; wide[id] = best
    const far = Math.abs(best) > NEARBY * h + radius * .4, d0 = far ? best : 0
    for (let k = 4 * c; k < Math.min(nz, 4 * c + 4); k++) for (let j = 4 * b; j < Math.min(ny, 4 * b + 4); j++) for (let i = 4 * a; i < Math.min(nx, 4 * a + 4); i++) D[k * sz + j * sy + i] = far ? d0 : field(L, X[0] + i * h, py(j), Z[0] + k * h)
  }
  const listAt = (x, y, z) => lists[(Math.max(0, Math.min(Bz - 1, (z - Z[0]) / h / 4 | 0)) * By + Math.max(0, Math.min(By - 1, ((y < 0 ? -y : y) / h + .5) / 4 | 0))) * Bx + Math.max(0, Math.min(Bx - 1, (x - X[0]) / h / 4 | 0))]
  const lerp3 = (A, nx, ny, nz, a, b, c) => { a = a < 0 ? 0 : a > nx - 1.001 ? nx - 1.001 : a; b = b < 0 ? 0 : b > ny - 1.001 ? ny - 1.001 : b; c = c < 0 ? 0 : c > nz - 1.001 ? nz - 1.001 : c; const i = a | 0, j = b | 0, k = c | 0, s = a - i, t = b - j, r = c - k, q = (k * ny + j) * nx + i, sl = nx * ny; return ((A[q] * (1 - s) + A[q + 1] * s) * (1 - t) + (A[q + nx] * (1 - s) + A[q + nx + 1] * s) * t) * (1 - r) + ((A[q + sl] * (1 - s) + A[q + sl + 1] * s) * (1 - t) + (A[q + sl + nx] * (1 - s) + A[q + sl + nx + 1] * s) * t) * r }
  const finely = (x, y, z) => lerp3(D, nx, ny, nz, (x - X[0]) / h, Math.abs(y) / h + .5, (z - Z[0]) / h), roughly = (x, y, z) => lerp3(wide, Bx, By, Bz, (x - X[0]) / h / 4 - .5, (Math.abs(y) / h + .5) / 4 - .5, (z - Z[0]) / h / 4 - .5)
  // one corner in every cell that the skin passes through
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], at = [], tri = [], v = [0, 0, 0, 0, 0, 0, 0, 0]
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = k * sz + j * sy + i; let m = 0; for (let c = 0; c < 8; c++) { v[c] = D[q + (c & 1) + (c >> 1 & 1) * sy + (c >> 2) * sz]; if (v[c] < 0) m |= 1 << c } if (!m || m === 255) continue
    let x = 0, y = 0, z = 0, n = 0; for (const [a, b] of EDGES) if ((m >> a & 1) !== (m >> b & 1)) { const t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++ }
    id[q] = P.length / 3; P.push(X[0] + (i + x / n) * h, j ? py(j + y / n) : 0, Z[0] + (k + z / n) * h); at.push(q)
  }
  for (const q of at) { const i = q % nx, j = (q / nx | 0) % ny, k = q / sz | 0, a = D[q] < 0
    for (const [s, u, w, ok] of [[1, sy, sz, j && k], [sy, sz, 1, k && i], [sz, 1, sy, i && j]]) { if (!ok || a === D[q + s] < 0 || s === sy && !j) continue; const c0 = id[q], c1 = id[q - u], c2 = id[q - u - w], c3 = id[q - w]; if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) continue; a ? tri.push(c0, c1, c2, c0, c2, c3) : tri.push(c0, c2, c1, c0, c3, c2) } }
  // ---- each corner: exactly onto the skin, its normal, how dark it is there, its bones and its colour
  const n = P.length / 3, twin = new Int32Array(n); let all = n
  for (let i = 0; i < n; i++) twin[i] = (at[i] / nx | 0) % ny ? all++ : i
  const out = new ArrayBuffer(all * SIDE), F = new Float32Array(out), S = new Int8Array(out), U = new Uint8Array(out), e = h * .9, W = SIDE / 4, tc = Math.max(.0016, .3 * h)
  for (let i = 0; i < n; i++) {
    let x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], gx, gy, gz; const mid = twin[i] === i, L = listAt(x, y, z)
    for (let r = 0; r < 2; r++) { gx = field(L, x + e, y, z) - field(L, x - e, y, z); gy = mid ? 0 : field(L, x, y + e, z) - field(L, x, y - e, z); gz = field(L, x, y, z + e) - field(L, x, y, z - e); const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= l; gy /= l; gz /= l; if (!r) { const d = Math.max(-h, Math.min(h, field(L, x, y, z))) * .8; x -= gx * d; y -= gy * d; z -= gz * d; if (y < 0) y = 0 } }
    let o = 0, w = 1; for (const t of [.008, .018, .034, .06, .095]) { const far = t > 4 * h; o += Math.max(0, 1 - (far ? roughly : finely)(x + gx * t, y + gy * t, z + gz * t) / t) * w; w *= .72 }
    const dark = Math.round(254 * Math.max(.1, 1 - .42 * o)) - 127, ds = L.map(p => p.f(x, y, z)); let m = 0; for (let j = 1; j < ds.length; j++) if (ds[j] < ds[m]) m = j
    let cw = 0; const col = [0, 0, 0, 0]; for (let j = 0; j < ds.length; j++) { const u = (ds[j] - ds[m]) / tc; if (u > 6) continue; const c = L[j].color || WHITE, v = Math.exp(-u); cw += v; col[0] += c[0] * v; col[1] += c[1] * v; col[2] += c[2] * v; col[3] += (L[j].paint ? 255 : 0) * v }
    for (const side of mid ? [1] : [1, -1]) {
      const q = side > 0 ? i : twin[i], share = new Map(), give = (b, v) => share.set(b, (share.get(b) || 0) + v)
      F[q * W] = x; F[q * W + 1] = side * y; F[q * W + 2] = z; S[q * SIDE + 12] = gx * 127; S[q * SIDE + 13] = side * gy * 127; S[q * SIDE + 14] = gz * 127; S[q * SIDE + 15] = dark
      L.forEach((p, j) => { if (j !== m && p.on !== L[m] && L[m].on !== p) return; const v = Math.exp(-(ds[j] - ds[m]) / tau); if (v < .01) return; const own = side < 0 && p.bone2 !== undefined ? p.bone2 : p.bone; if (typeof own === 'function') for (const [b, s] of own(x, y, z)) give(b, v * s); else give(own, v) })
      const s = [...share].filter(a => a[1] > .004).sort((a, b) => b[1] - a[1]).slice(0, 4), t = s.reduce((a, b) => a + b[1], 0); let left = 255
      for (let c = s.length - 1; c >= 0; c--) { const r = c ? Math.floor(s[c][1] / t * 255) : left; left -= r; U[q * SIDE + 16 + c] = s[c][0]; U[q * SIDE + 20 + c] = r }
      for (let c = 0; c < 4; c++) U[q * SIDE + 24 + c] = col[c] / cw
    }
  }
  const k = tri.length, index = all > 65535 ? new Uint32Array(2 * k) : new Uint16Array(2 * k)
  for (let i = 0; i < k; i += 3) { index[i] = tri[i]; index[i + 1] = tri[i + 1]; index[i + 2] = tri[i + 2]; index[k + i] = twin[tri[i]]; index[k + i + 1] = twin[tri[i + 2]]; index[k + i + 2] = twin[tri[i + 1]] }
  return {verts: U, index, n: all}
}
const WHITE = [255, 255, 255], EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]

/** A turned thing from its profile [radius, height], all of one bone: a pencil, an eyelid. Sharp corners: give the point twice. */
export function turned(prof, N = 40) {
  const P = prof.length, n = P * (N + 1), out = new ArrayBuffer(n * SIDE), F = new Float32Array(out), B = new Int8Array(out), U = new Uint8Array(out), tri = []
  prof.forEach(([r, z], i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(P - 1, i + 1)], p = a[0] === r && a[1] === z ? [r, z] : a, q = b[0] === r && b[1] === z ? [r, z] : b; let nr = q[1] - p[1], nz = p[0] - q[0]; const l = Math.hypot(nr, nz) || 1; nr /= l; nz /= l
    for (let j = 0; j <= N; j++) { const t = j / N * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t), k = i * (N + 1) + j; F.set([r * c, r * s, z], k * SIDE / 4); B.set([nr * c * 127, nr * s * 127, nz * 127, 127], k * SIDE + 12); U[k * SIDE + 20] = 255; U.set([255, 255, 255, 0], k * SIDE + 24) } })
  for (let i = 0; i < P - 1; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; tri.push(a, a + 1, b, a + 1, b + 1, b) }
  return {verts: U, index: new Uint16Array(tri), n}
}
/** A ball; f: how lumpy. */
export function sphere(f = 0, k = 3, rows = 40, N = 64) {
  const m = turned(Array.from({length: rows + 1}, (_, i) => { const a = -Math.PI / 2 + Math.PI * i / rows; return [Math.max(1e-5, Math.cos(a)), Math.sin(a)] }), N)
  if (f) { const F = new Float32Array(m.verts.buffer), W = SIDE / 4; for (let i = 0; i < m.n; i++) { const x = F[W * i], y = F[W * i + 1], z = F[W * i + 2], s = 1 + f * (lumps(x * k + 5, y * k, z * k) + .4 * lumps(x * 2.4 * k, y * 2.4 * k + 3, z * 2.4 * k)); F[W * i] *= s; F[W * i + 1] *= s; F[W * i + 2] *= s } }
  return m
}
