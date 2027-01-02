/* Lines on paper: cleaning, measuring and filling what somebody drew by hand. Everything here is flat, with y upwards.
   (MIT) */
export const clip = (v, a, b) => Math.min(b, Math.max(a, v))
export const mix = (a, b, t) => a + (b - a) * t
export const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const long = p => {
  let s = 0
  for (let i = 1; i < p.length; i++) s += far(p[i], p[i - 1])
  return s
}
export const box = pts => {
  let a = Infinity
  let b = Infinity
  let c = -Infinity
  let d = -Infinity
  for (const [x, y] of pts) {
    if (x < a) a = x
    if (y < b) b = y
    if (x > c) c = x
    if (y > d) d = y
  }
  return [a, b, c, d]
}

/** The same line with points at even distances. `closed`: the last point leads back to the first. */
export function even(p, step, closed = false) {
  const q = closed ? [...p, p[0]] : p
  const all = long(q)
  const n = Math.max(closed ? 3 : 1, Math.round(all / step))
  const out = [[...q[0]]]
  if (!(all > 0)) return out
  let i = 1
  let done = 0
  for (let k = 1; k <= n; k++) {
    const want = all * k / n
    while (i < q.length - 1 && done + far(q[i], q[i - 1]) < want) {
      done += far(q[i], q[i - 1])
      i++
    }
    const l = far(q[i], q[i - 1]) || 1
    const t = clip((want - done) / l, 0, 1)
    out.push([mix(q[i - 1][0], q[i][0], t), mix(q[i - 1][1], q[i][1], t)])
  }
  if (closed) out.pop()
  return out
}

/** Takes the shaking of the hand out of a line and leaves its shape: every point becomes the mean of its neighbours,
    `n` times. */
export function calm(p, n = 2, closed = false) {
  let q = p
  for (let k = 0; k < n; k++) {
    q = q.map((v, i) => {
      if (!closed && (i === 0 || i === q.length - 1)) return v
      const a = q[(i + q.length - 1) % q.length]
      const b = q[(i + 1) % q.length]
      return [(a[0] + 2 * v[0] + b[0]) / 4, (a[1] + 2 * v[1] + b[1]) / 4]
    })
  }
  return q
}

/** Does a closed line cross itself? */
export function crosses(p) {
  const n = p.length
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  for (let i = 0; i < n; i++) {
    const a = p[i]
    const b = p[(i + 1) % n]
    for (let k = i + 2; k < n; k++) {
      if (i === 0 && k === n - 1) continue
      const c = p[k]
      const d = p[(k + 1) % n]
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true
    }
  }
  return false
}

/** How often a closed line runs around every point of a grid. Not 0 means inside, also where it crosses itself. */
export function wind(p, {x0, y0, c, w, h}, out = new Int8Array(w * h)) {
  for (let r = 0; r < h; r++) {
    const y = y0 + (r + .5) * c
    const hits = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i]
      const b = p[(i + 1) % p.length]
      if (a[1] <= y !== b[1] <= y) hits.push([a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), a[1] <= y ? 1 : -1])
    }
    hits.sort((a, b) => a[0] - b[0])
    for (let k = 0, turns = 0, i = 0; i < w; i++) {
      const x = x0 + (i + .5) * c
      while (k < hits.length && hits[k][0] <= x) turns += hits[k++][1]
      if (turns) out[r * w + i] = 1
    }
  }
  return out
}

/** A grid of square cells over a box, with a margin. */
export const grid = ([a, b, c, d], cell, margin = 3) => ({
  x0: a - margin * cell, y0: b - margin * cell, c: cell, w: Math.ceil((c - a) / cell) + 2 * margin,
  h: Math.ceil((d - b) / cell) + 2 * margin
})

/** Distance from q to a line, and the nearest place on it. */
export function nearest(p, q, closed = true) {
  let best = [Infinity, null, 0]
  for (let i = 0, n = closed ? p.length : p.length - 1; i < n; i++) {
    const a = p[i]
    const b = p[(i + 1) % p.length]
    const x = b[0] - a[0]
    const y = b[1] - a[1]
    const l = x * x + y * y
    const t = l ? clip(((q[0] - a[0]) * x + (q[1] - a[1]) * y) / l, 0, 1) : 0
    const u = a[0] + t * x
    const v = a[1] + t * y
    const d = Math.hypot(q[0] - u, q[1] - v)
    if (d < best[0]) best = [d, [u, v], i]
  }
  if (!best[1]) {
    const d = far(p[0], q)
    return [d, p[0], 0]
  }
  return best
}
export function within(p, q) {
  let t = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i]
    const b = p[(i + 1) % p.length]
    if (a[1] <= q[1] !== b[1] <= q[1] && a[0] + (q[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0]) < q[0]) {
      t += a[1] <= q[1] ? 1 : -1
    }
  }
  return t !== 0
}
/** How deep a point is inside a closed line; below zero: how far outside. */
export const deep = (p, q) => (within(p, q) ? 1 : -1) * nearest(p, q)[0]

export const area = p => {
  let s = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i]
    const b = p[(i + 1) % p.length]
    s += a[0] * b[1] - b[0] * a[1]
  }
  return s / 2
}
/** What a line encloses, even if it crosses itself. */
export function encloses(p) {
  const b = box(p)
  const c = Math.max(b[2] - b[0], b[3] - b[1]) / 48
  if (!(c > 0)) return 0
  const g = grid(b, c, 1)
  const m = wind(p, g)
  let n = 0
  for (const v of m) n += v
  return n * c * c
}

/** Cells of a mask that hang together: number of each cell from 1, and how many cells each group has. */
export function groups(m, {w, h}) {
  const id = new Int32Array(w * h)
  const sizes = [0]
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || id[s]) continue
    const me = sizes.length
    const todo = [s]
    let n = 0
    id[s] = me
    while (todo.length) {
      const i = todo.pop()
      const x = i % w
      n++
      for (const k of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (k >= 0 && k < m.length && m[k] && !id[k]) {
          id[k] = me
          todo.push(k)
        }
      }
    }
    sizes.push(n)
  }
  return {id, sizes}
}
/** Grows (or with a negative n shrinks) a mask by n cells, round corners. */
export function grow(m, {w, h}, n) {
  const k = Math.ceil(Math.abs(n))
  const want = n > 0 ? 1 : 0
  const out = m.slice()
  const near = []
  for (let y = -k; y <= k; y++) {
    for (let x = -k; x <= k; x++) if (Math.hypot(x, y) <= Math.abs(n) + .01) near.push([x, y])
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!!m[y * w + x] === !!want) {
        for (const [a, b] of near) {
          const u = x + a
          const v = y + b
          if (u >= 0 && v >= 0 && u < w && v < h) out[v * w + u] = want
        }
      }
    }
  }
  return out
}
/** The outer edge of the largest piece of a mask, as a closed line that runs against the clock. */
export function edge(m, g) {
  const {w, h, x0, y0, c} = g
  const {id, sizes} = groups(m, g)
  const big = sizes.indexOf(Math.max(...sizes))
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && id[y * w + x] === big
  if (!(big > 0)) return []
  let s = 0
  while (id[s] !== big) s++
  // from the lowest left cell along its lower side, the piece always on the left
  const from = [s % w, Math.floor(s / w)]
  const out = []
  let [x, y] = from
  let dx = 1
  let dy = 0
  do {
    out.push([x0 + x * c, y0 + y * c])
    x += dx
    y += dy
    // the cells ahead on the left and on the right of the way
    const l = on(x + (dx - dy - 1) / 2, y + (dy + dx - 1) / 2)
    const r = on(x + (dx + dy - 1) / 2, y + (dy - dx - 1) / 2)
    if (r) {
      [dx, dy] = [dy, -dx]
    } else if (!l) [dx, dy] = [-dy, dx]
  } while ((x !== from[0] || y !== from[1]) && out.length < 20000)
  return out
}
