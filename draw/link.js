/* A creature in a link: its strokes, its name and its walk, and nothing that is kept on a server.
   Links are written by strangers. So the reader takes a fixed list of numbers and one short text, checks the range of
   each and how many there are, and refuses everything else.
   The name is letters, digits and a few signs; the page shows it as text and never as HTML.  (MIT)

   even(strokes)                         -> the same strokes on a grid of 1000 x 1000 and with fewer points. Learn with
   these: then a link is exactly the creature that learned
   pack({strokes, name, gait})           -> '#c=...'; gait may be missing
   await open(hash)                      -> {strokes, name, gait}, or null if the address has no creature. Throws
   BadLink
   smooth(points)                        -> a round line through the points, to draw it */
export class BadLink extends Error {
  constructor(m) {
    super(m)
    this.name = 'BadLink'
  }
}
export const MOST = {link: 16000, bytes: 60000, strokes: 40, points: 220, name: 28, motors: 64}
const GRID = 1000
const WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2']
const MODES = ['alternate', 'together', 'free']
const FINE = 4096
const WILD = 100
const tame = v => Math.max(-WILD, Math.min(WILD, v))
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const NAME = /^[\p{L}\p{N}\p{M} .,'’()!?&+-]+$/u
/** What a name may be, or '' */
export const cleanName = s => {
  const t = String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  return [...t].length <= MOST.name && NAME.test(t) ? t : ''
}

// ---- lines: as few points as the eye needs
function thin(p, e) {
  const keep = new Uint8Array(p.length)
  keep[0] = keep[p.length - 1] = 1
  const todo = [[0, p.length - 1]]
  while (todo.length) {
    const [a, b] = todo.pop()
    const A = p[a]
    const B = p[b]
    const x = B[0] - A[0]
    const y = B[1] - A[1]
    const l = Math.hypot(x, y)
    let far_ = 0
    let at = 0
    for (let i = a + 1; i < b; i++) {
      const d = l > 1e-9 ? Math.abs((p[i][0] - A[0]) * y - (p[i][1] - A[1]) * x) / l : far(p[i], A)
      if (d > far_) {
        far_ = d
        at = i
      }
    }
    if (far_ > e) {
      keep[at] = 1
      todo.push([a, at], [at, b])
    }
  }
  return p.filter((_, i) => keep[i])
}
export function even(strokes) {
  const list = strokes.filter(s => s.points.length).slice(0, MOST.strokes)
  const all = list.flatMap(s => s.points)
  if (!all.length) return []
  const x0 = Math.min(...all.map(p => p[0]))
  const y0 = Math.min(...all.map(p => p[1]))
  const D = Math.max(Math.max(...all.map(p => p[0])) - x0, Math.max(...all.map(p => p[1])) - y0) || 1
  return list.map(({points, color}) => {
    const q = points.map(p => [(p[0] - x0) / D * GRID, (p[1] - y0) / D * GRID])
    let e = 1.6
    let o = thin(q, e)
    while (o.length > MOST.points) o = thin(q, e *= 1.5)
    const out = []
    for (const p of o) {
      const v = p.map(Math.round)
      if (!out.length || v[0] !== out.at(-1)[0] || v[1] !== out.at(-1)[1]) out.push(v)
    }
    if (out.length === 1) out.push([out[0][0] + 1, out[0][1] + 1])
    return {points: out, color: /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#2b1d24'}
  })
}
/** Catmull-Rom, but a sharp corner stays one. */
export function smooth(p, gap = 9) {
  if (p.length < 3) return p.map(q => [...q])
  const out = []
  const sharp = i => {
    if (i <= 0 || i >= p.length - 1) return true
    const a = [p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]]
    const b = [p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]]
    return (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b) || 1) < .2
  }
  for (let i = 0; i < p.length - 1; i++) {
    const b = p[i]
    const c = p[i + 1]
    const a = sharp(i) ? b : p[i - 1]
    const d = sharp(i + 1) ? c : p[i + 2]
    const n = Math.max(1, Math.round(far(b, c) / gap))
    for (let k = 0; k < n; k++) {
      const t = k / n
      const f = j => .5
        * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t
          + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)
      out.push([f(0), f(1)])
    }
  }
  out.push([...p.at(-1)])
  return out
}

// ---- numbers <-> bytes: small ones take one byte
class Writer {
  b = []
  byte(v) { this.b.push(v & 255) }
  whole(v) {
    v = Math.round(v)
    while (v > 127) {
      this.b.push(v & 127 | 128)
      v = Math.floor(v / 128)
    }
    this.b.push(v)
  }
  sign(v) {
    v = Math.round(v)
    this.whole(v < 0 ? -2 * v - 1 : 2 * v)
  }
}
class Reader {
  constructor(u) {
    this.u = u
    this.i = 0
  }
  byte(most = 255) {
    if (this.i >= this.u.length) throw new BadLink('it ends too early')
    const v = this.u[this.i++]
    if (v > most) throw new BadLink('a number is too large')
    return v
  }
  whole(most) {
    let v = 0
    let k = 1
    for (let n = 0; ; n++) {
      if (n > 4) throw new BadLink('a number is too long')
      const b = this.byte()
      v += (b & 127) * k
      k *= 128
      if (b < 128) break
    }
    if (v > most) throw new BadLink('a number is too large')
    return v
  }
  sign(most) {
    const v = this.whole(2 * most + 1)
    return v % 2 ? -(v + 1) / 2 : v / 2
  }
}

/** The gait with the precision of a link. */
export const round = g => {
  const w = new Writer()
  putGait(w, g)
  return takeGait(new Reader(Uint8Array.from(w.b)))
}
function putGait(w, g) {
  const n = g.off.length
  const d = g.drive?.waves
  const D = d && [0, 1, 2].map(c => d[c].some(r => r.some(v => v)))
  w.byte(n)
  w.byte(Math.max(0, MODES.indexOf(g.mode ?? 'free')))
  w.whole(g.freq * 1e4)
  for (const h of WAVES) for (const v of g[h]) w.sign(tame(v) * FINE)
  const fb = g.fb.some(r => r.some(v => v))
  w.byte(fb ? 1 : 0)
  if (fb) for (const r of g.fb) for (const v of r) w.sign(tame(v) * 1000)
  w.byte(d ? 1 + D.reduce((a, v, i) => a + (v ? 2 << i : 0), 0) : 0)
  if (d) {
    w.whole(Math.max(0, g.drive.turn_rate || 0))
    d.forEach((c, i) => { if (D[i]) for (const r of c) for (const v of r) w.sign(tame(v) * FINE) })
  }
}
function takeGait(r) {
  const n = r.byte(MOST.motors)
  if (!n) throw new BadLink('a walk without legs')
  const mode = MODES[r.byte(2)]
  const freq = r.whole(6e4) / 1e4
  const g = {}
  if (freq < .05) throw new BadLink('no rhythm')
  const row = (m, most, k) => Array.from({length: m}, () => r.sign(most * k) / k)
  for (const h of WAVES) g[h] = row(n, WILD, FINE)
  g.fb =
    r.byte(1) ? Array.from({length: n}, () => row(6, WILD, 1000)) : Array.from({length: n}, () => [0, 0, 0, 0, 0, 0])
  g.freq = freq
  g.mode = mode
  const f = r.byte(15)
  if (f) {
    if (!(f & 1)) throw new BadLink('a strange number')
    const turn_rate = r.whole(2000)
    g.drive = {
      back: 0, side: 0, turn: 1, turn_rate,
      waves: [0, 1, 2].map(c => Array.from({length: 5}, () => f & 2 << c ? row(n, WILD, FINE) : Array(n).fill(0)))
    }
  }
  return g
}

// ---- text <-> bytes
const b64 = u => {
  let s = ''
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
async function through(u, stream, most = Infinity) {
  // stops as soon as it is too long: a small link can unpack to gigabytes
  const r = new Blob([u]).stream().pipeThrough(stream).getReader()
  const parts = []
  let n = 0
  for (;;) {
    const {done, value} = await r.read()
    if (done) break
    n += value.length
    if (n > most) {
      r.cancel().catch(() => {})
      throw new BadLink('it is too big')
    }
    parts.push(value)
  }
  const o = new Uint8Array(n)
  let at = 0
  for (const p of parts) {
    o.set(p, at)
    at += p.length
  }
  return o
}
export async function pack({strokes, name = '', gait = null}) {
  const w = new Writer()
  const t = new TextEncoder().encode(cleanName(name))
  w.byte(1)
  w.byte(gait ? 1 : 0)
  w.byte(t.length)
  for (const b of t) w.byte(b)
  w.byte(strokes.length)
  for (const {points, color} of strokes) {
    for (const k of [1, 3, 5]) w.byte(parseInt(color.slice(k, k + 2), 16))
    w.byte(points.length)
    let x = 0
    let y = 0
    for (const p of points) {
      w.sign(p[0] - x)
      w.sign(p[1] - y);
      [x, y] = p
    }
  }
  if (gait) putGait(w, gait)
  const u = Uint8Array.from(w.b)
  try {
    const z = await through(u, new CompressionStream('deflate-raw'))
    if (z.length < u.length) return '#c=z' + b64(z)
  } catch {
    /* an old browser: then it is a little longer */
  }
  return '#c=j' + b64(u)
}
export async function open(hash) {
  if (!/^#c=/.test(hash)) return null
  // in a sentence there is often a full stop or a bracket behind it, and it gets copied along
  hash = hash.replace(/(?:%[0-9a-f]{2}|[^\w-])+$/i, '')
  if (hash.length > MOST.link) throw new BadLink('it is too long')
  const m = /^#c=([jz])([\w-]+)$/.exec(hash)
  if (!m) throw new BadLink('it is not complete')
  let u
  try {
    u = un64(m[2])
    if (m[1] === 'z') u = await through(u, new DecompressionStream('deflate-raw'), MOST.bytes)
  } catch (e) {
    throw e instanceof BadLink ? e : new BadLink('it is damaged')
  }
  const r = new Reader(u)
  if (r.byte() !== 1) throw new BadLink('it comes from another version of this page')
  const has = r.byte(1)
  const n = r.byte(4 * MOST.name)
  const t = Uint8Array.from({length: n}, () => r.byte())
  let name = ''
  try {
    name = cleanName(new TextDecoder('utf-8', {fatal: true}).decode(t))
  } catch {
    throw new BadLink('the name is damaged')
  }
  const strokes = Array.from({length: r.byte(MOST.strokes)}, () => {
    const color = '#' + [0, 0, 0].map(() => r.byte().toString(16).padStart(2, '0')).join('')
    const k = r.byte(MOST.points)
    if (!k) throw new BadLink('an empty line')
    let x = 0
    let y = 0
    return {
      color,
      points: Array.from({length: k}, () => {
        x += r.sign(2 * GRID)
        y += r.sign(2 * GRID)
        if (x < -2 || y < -2 || x > GRID + 2 || y > GRID + 2) throw new BadLink('a line runs off the paper')
        return [x, y]
      })
    }
  })
  if (!strokes.length) throw new BadLink('there is nothing in it')
  const gait = has ? takeGait(r) : null
  if (r.i !== u.length) throw new BadLink('there is something behind it')
  return {strokes, name, gait}
}
