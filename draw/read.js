/* What did somebody draw? Strokes come in, and every one of them gets a part: body, leg, head, tail, eye ...
   It forgives much: lines that do not close or cross themselves, legs that begin beside the body or in the middle of
   it, all legs in one zigzag, legs before the body, a whole animal in one outline, a snake that is only one line, a
   stick figure. It never throws: what cannot become a creature comes back with a reason.  (MIT)

   sort(strokes) -> {ok, why, kinds: [what each stroke is], ...parts}. Fast enough to be asked after every stroke.
   A stroke is {points: [[x, y], ...], color: '#rrggbb'} or only the list of points, in any unit, y downwards as on a
   screen. Inside everything is as large as the drawing: 1 is its longer side, y goes up.

   legs     [{p, r, toe, low, color, mate}]. mate: the same kind of leg on the other side of the body, if somebody drew
            both. Without a mate the other side gets a copy
   joints   [{from, to, color, i}]: short lines that the page adds where a tail, a horn or a head begins beside the body
            */
import {area, box, calm, clip, crosses, deep, edge, encloses, even, far, grid, grow, long, mix, nearest, wind} from './flat.js'

// the colour of a stroke without one; more strokes than this are dust
export const INK = '#33312e'
export const MOST = 40
const STEP = .01
const NEAR = .15
const JOIN = .2      // what begins further away than this does not belong to the creature
const hex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : INK
const middle = p => {
  const b = box(p)
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
}
const size = p => {
  const b = box(p)
  return Math.max(b[2] - b[0], b[3] - b[1])
}
const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1)

/** Points that are numbers, without repetitions, and not more than anybody can draw. */
function clean(s) {
  const p = Array.isArray(s) ? s : Array.isArray(s?.points) ? s.points : []
  const out = []
  for (const q of p.length > 6000 ? p.filter((_, i) => i % Math.ceil(p.length / 6000) === 0) : p) {
    const x = Array.isArray(q) ? q[0] : q?.x
    const y = Array.isArray(q) ? q[1] : q?.y
    if (typeof x !== 'number' || typeof y !== 'number' || !(Math.abs(x) < 1e6) || !(Math.abs(y) < 1e6)) continue
    if (!out.length || far(out.at(-1), [x, y]) > 1e-6) out.push([x, y])
  }
  return out
}

/** Highest and lowest places of a line, in turns; smaller waves than `least` do not count. */
function turns(z, least) {
  const out = []
  let hi = 0
  let lo = 0
  let up = null
  for (let i = 1; i < z.length; i++) {
    if (z[i] > z[hi]) hi = i
    if (z[i] < z[lo]) lo = i
    if (up !== false && z[hi] - z[i] > least) {
      out.push({i: hi, top: true})
      up = false
      lo = i
    } else if (up !== true && z[i] - z[lo] > least) {
      out.push({i: lo, top: false})
      up = true
      hi = i
    }
  }
  if (up === false) {
    out.push({i: lo, top: false})
  } else if (up === true) out.push({i: hi, top: true})
  return out
}

/** How often a line turns around itself: a ring once, a spiral more often. */
function around(p) {
  const q = even(p, .03)
  let a = 0
  for (let i = 2; i < q.length; i++) {
    const u = [q[i - 1][0] - q[i - 2][0], q[i - 1][1] - q[i - 2][1]]
    const v = [q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]]
    a += Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
  }
  return Math.abs(a) / 2 / Math.PI
}

/** Two lines down the same leg, left and right of it -> the line in the middle, and half the distance between them. */
function between(a, b) {
  const n = 24
  const A = even(a, long(a) / n)
  const B = even(b, long(b) / n)
  const p = []
  const r = []
  for (let i = 0; i <= n; i++) {
    const u = A[Math.min(i, A.length - 1)]
    const v = B[Math.min(i, B.length - 1)]
    p.push([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2])
    r.push(far(u, v) / 2)
  }
  return {p, r}
}

/** An outline that does not cross itself, against the clock, from one that may. */
function tidy(p) {
  let q = calm(even(p, STEP), 2)
  // the line often runs on a little after it has met its beginning: cut off what hangs over
  const n = q.length
  const part = Math.ceil(n * .22)
  let cut = null
  for (let i = 0; i < part && !cut; i++) {
    for (let k = n - 2; k > n - part && k > i + 2; k--) {
      const [a, b, c, d] = [q[i], q[i + 1], q[k], q[k + 1]]
      const s = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      if (s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0) {
        cut = [i + 1, k + 1]
        break
      }
    }
  }
  if (cut) q = q.slice(...cut)
  q = calm(even(q, STEP, true), 2, true)
  if (crosses(q)) {
    const g = grid(box(q), 1 / 150, 6)
    const m = grow(grow(wind(q, g), g, 2), g, -2)
    const e = edge(m, g)
    if (e.length > 8) q = calm(even(e, STEP, true), 4, true)
  }
  return area(q) < 0 ? q.reverse() : q
}
/** A body from one line: as thick as a sausage. */
function sausage(p, r) {
  const g = grid(box(p), 1 / 110, Math.ceil(r * 110) + 3)
  const m = new Int8Array(g.w * g.h)
  for (let k = 0; k < g.h; k++) {
    for (let i = 0; i < g.w; i++) {
      if (nearest(p, [g.x0 + (i + .5) * g.c, g.y0 + (k + .5) * g.c], false)[0] < r) m[k * g.w + i] = 1
    }
  }
  return calm(even(edge(m, g), STEP, true), 4, true)
}

/** Is this line a body by itself, such as a snake or a worm? Then its ends are far apart, and it waves to both sides of
    the straight way between them, or hardly leaves it. An arch or a half circle is an outline that nobody closed. */
function isWorm(l) {
  if (l.gap < .4 * l.len || l.len < .2) return false
  const a = l.p[0]
  const z = l.p.at(-1)
  const aside = l.p.map(q => ((q[0] - a[0]) * (z[1] - a[1]) - (q[1] - a[1]) * (z[0] - a[0])) / l.gap)
  const one = Math.max(...aside)
  const other = -Math.min(...aside)
  return Math.min(one, other) > Math.max(.02, .18 * Math.max(one, other)) || Math.max(one, other) < .12 * l.gap
}
/** The back of a stick figure: a line that stands upright and has two legs at its lower end. */
function findBack(able, L) {
  for (const l of able) {
    const B = box(l.p)
    const h = B[3] - B[1]
    if (l.gap < .7 * l.len || h < .15 || h < 1.2 * (B[2] - B[0])) continue
    const [low, top] = l.p[0][1] < l.p.at(-1)[1] ? [l.p[0], l.p.at(-1)] : [l.p.at(-1), l.p[0]]
    let legs = 0
    for (const o of L) {
      if (o === l || o.gap < .3 * o.len && o.enc > .0012) continue
      const falls = q => low[1] - q[1] > .35 * h
      const near = q => far(q, low) < .07
      const [a, z] = [o.p[0], o.p.at(-1)]
      // both legs in one stroke
      if (near(a) && falls(z) || near(z) && falls(a)) {
        legs++
      } else if (falls(a) && falls(z) && nearest(o.p, low, false)[0] < .07) legs += 2
    }
    const head = L.some(o => o !== l && o.gap < .3 * o.len && o.enc > .0012 && nearest(o.p, top)[0] < .1)
    if (legs === 2 && (head || h > .25)) return l
  }
  return null
}
/** The long line with a head at one end: a snake. */
function findSnake(able, L) {
  const head = L.reduce((a, l) => l.enc > (a?.enc || .0012) && l.gap < .3 * l.len ? l : a, null)
  return able.find(l => l !== head && l.len > .5 && isWorm(l)
      && (!head || l.len > 2.6 * head.size && Math.min(nearest(head.p, l.p[0])[0], nearest(head.p, l.p.at(-1))[0]) < .08))
    || null
}

/** The body is the line that encloses most. Nobody closes it exactly, and some draw it in two or three strokes. */
function findBody(L, forced) {
  const rate = l => l.enc * (l.gap < .35 * l.len ? 1 : .4)
  const able = L.filter(l => l.len > .12)
  if (!able.length) return null
  const rod = (l, r) => ({p: sausage(l.p, r), used: [l.i], stick: true})
  if (forced === undefined) {
    const back = findBack(able, L)
    if (back) return {...rod(back, clip(.15 * back.len, .05, .085)), upright: true}
    const snake = findSnake(able, L)
    if (snake) return rod(snake, clip(.055 * snake.len, .04, .062))
  }
  const b = able.find(l => l.i === forced) || able.reduce((a, l) => rate(l) > rate(a) ? l : a)
  let p = b.p
  let used = [b.i]
  for (let again = true; again && far(p[0], p.at(-1)) > .07;) {
    again = false
    for (const l of able) {
      if (used.includes(l.i)) continue
      for (const q of [l.p, [...l.p].reverse()]) {
        const r = far(p.at(-1), q[0]) < .07 ? [...p, ...q] : far(p[0], q.at(-1)) < .07 ? [...q, ...p] : null
        if (r && encloses(r) > 1.25 * encloses(p) + .004 && far(r[0], r.at(-1)) < .8 * far(p[0], p.at(-1))) {
          p = r
          used.push(l.i)
          again = true
          break
        }
      }
      if (again) break
    }
  }
  const enc = encloses(p)
  const len = long(p)
  // no outline at all, as in a dog of sticks: a line that lies flat and has others hanging on it
  const hang = l =>
    L.filter(o => o !== l && Math.min(nearest(l.p, o.p[0], false)[0], nearest(l.p, o.p.at(-1), false)[0]) < .05).length
  const flat = l => {
    const a = box(l.p)
    return a[2] - a[0] > .15 && a[2] - a[0] > 1.5 * (a[3] - a[1]) && l.enc < .01 ? l.len * hang(l) : 0
  }
  const s = able.reduce((a, l) => flat(l) > flat(a) ? l : a)
  const stick = () => rod(s, clip(.13 * s.len, .035, .09))
  if (enc < .05 && hang(s) > 1 && flat(s) && !used.includes(s.i)) return stick()
  if (used.length === 1 && isWorm(b)) return rod(b, clip(.055 * b.len, .04, .062))
  if (enc > .012 && enc > .03 * len * len / 4) return {p: tidy(p), used}
  if (flat(s)) return stick()
  return enc > .005 ? {p: tidy(p), used} : null
}

/** One stroke -> the legs in it: one, or as many as its zigzag has lowest points. Each {p: from the top to the floor,
    r: half its width where two lines go down beside each other, toe}. */
function legsIn(l, P) {
  let p = l.p
  // a closed loop begins at its highest point
  if (l.gap < .04 && l.enc > .0008) {
    let k = 0
    p.forEach((q, i) => { if (q[1] > p[k][1]) k = i })
    p = [...p.slice(k), ...p.slice(0, k + 1)]
  }
  const z = p.map(q => q[1])
  const s = p.map(q => deep(P, q))
  const T = turns(z, Math.max(.04, .3 * (Math.max(...z) - Math.min(...z))))
  const lows = T.filter(t => !t.top).map(t => t.i)
  const out = []
  for (const [k, at] of lows.entries()) {
    const high = (a, b) => {
      let m = a
      for (let i = a; i <= b; i++) if (z[i] > z[m]) m = i
      return m
    }
    const a = k ? high(lows[k - 1], at) : 0
    const b = k < lows.length - 1 ? high(at, lows[k + 1]) : p.length - 1
    const A = p.slice(a, at + 1)
    const B = p.slice(at, b + 1).reverse()
    const fallA = Math.max(...A.map(q => q[1])) - z[at]
    const fallB = Math.max(...B.map(q => q[1])) - z[at]
    // it begins low, at the side of the body, and goes up first: like the leg of a spider
    const up = k > 0 && !lows[k - 1] || k < lows.length - 1 && lows[k + 1] === p.length - 1
    const okA = k > 0 || Math.max(...s.slice(a, at + 1)) > -NEAR
    const okB = k < lows.length - 1 || Math.max(...s.slice(at, b + 1)) > -NEAR
    if (okA && okB && Math.min(fallA, fallB) > .6 * Math.max(fallA, fallB) && A.length > 2 && B.length > 2) {
      out.push({...between(A, B), toe: null, low: p[at], line: l.i, up})
      continue
    }
    const first = okA && (!okB || fallA >= fallB)
    const way = first ? A : B
    const rest = first ? p.slice(at, b + 1) : p.slice(a, at + 1).reverse()
    if (way.length > 2 && (okA || okB)) {
      out.push({p: way, r: null, toe: rest.length > 2 ? rest : null, low: p[at], line: l.i, up})
    }
  }
  return out
}

/** Legs that are part of the outline itself, as in a cookie cutter: narrow pieces that stand on the floor and join
    further up. -> {P: the outline without them, legs}, or null */
function cutLegs(P) {
  const g = grid(box(P), 1 / 150, 3)
  const m = wind(P, g)
  const {w, h, c, x0, y0} = g
  const floor = box(P)[1]
  const wide = box(P)[2] - box(P)[0]
  const high = box(P)[3] - floor
  const rows = Array.from({length: h}, (_, k) => {
    const r = []
    for (let i = 0; i < w; i++) {
      if (m[k * w + i]) {
        if (i && m[k * w + i - 1]) {
          r.at(-1)[1] = i
        } else {
          r.push([i, i])
        }
      }
    }
    return r
  })
  const touch = (a, b) => a[0] <= b[1] + 1 && b[0] <= a[1] + 1
  const legs = []
  rows.forEach((row, k) => {
    for (const run of row) {
      if (rows[k - 1]?.some(o => touch(o, run)) || y0 + k * c > floor + .3 * high) continue
      const way = [run]
      let r = k
      for (;;) {
        const next = (rows[r + 1] || []).filter(o => touch(o, way.at(-1)))
        if (next.length !== 1 || rows[r].filter(o => touch(o, next[0])).length > 1) break
        const now = way.map(o => o[1] - o[0]).sort((a, b) => a - b)[way.length >> 1]
        if (way.length > 4 && next[0][1] - next[0][0] > 1.7 * now + 3) break
        way.push(next[0])
        r++
      }
      const widths = way.map(o => (o[1] - o[0] + 1) * c)
      const mid = [...widths].sort((a, b) => a - b)[widths.length >> 1]
      if (way.length * c > .09 && way.length * c > .8 * mid && mid < .3 * wide + .02) legs.push({k, way, mid, r})
    }
  })
  if (!legs.length || legs.length > 8) return null
  const out = []
  for (const {k, way, mid} of legs) {
    way.forEach((o, i) => { if (i < way.length - 1) for (let x = o[0]; x <= o[1]; x++) m[(k + i) * w + x] = 0 })
    const p = way.map((o, i) => [x0 + ((o[0] + o[1]) / 2 + .5) * c, y0 + (k + i) * c]).reverse()
    const last = p[0]
    const up = [[last[0], last[1] + .05], ...p]
    out.push({p: calm(even(up, STEP), 6), r: even(up, STEP).map(() => mid / 2), toe: null, low: p.at(-1), line: -1})
  }
  const e = edge(grow(grow(m, g, -2), g, 2), g)
  return e.length > 20 ? {P: calm(even(e, STEP, true), 5, true), legs: out} : null
}

/** Somebody who draws only the near side gets a copy of each leg on the far side. But whoever draws both sides has
    drawn all legs: four legs of a dog, the two of a person, the eight of a spider. Then neighbours belong together, one
    on the left and one on the right. */
function pairUp(legs, {P, upright}, blobs) {
  const x = g => (g.p[0][0] + 2 * g.low[0]) / 3
  const all = [...legs].sort((a, b) => x(a) - x(b))
  const n = all.length
  const B = box(P)
  const w = B[2] - B[0]
  const h = B[3] - B[1]
  const space = (a, b) => far(a.p[0], b.p[0]) + far(a.low, b.low)
  if (n === 2) {
    const head = blobs.some(b => {
      const [u, v] = middle(b.p)
      return v > B[3] - .05 && Math.abs(u - (B[0] + B[2]) / 2) < .35 * w + .03
    })
    const hips = Math.abs(all[0].out[0] - all[1].out[0])
    if (!upright && !(h > 1.5 * w) && !(head && h > .8 * w) && hips > .28 * w) return legs
  } else if (n < 4) return legs
  // a spider of four strokes, whose legs go up before they go down, was drawn from one side
  if (n === 4 && all.filter(g => g.up).length > 2) return legs
  // neighbours together, and if there is an odd one it stays alone where that fits best
  const best = Array.from({length: n + 1}, () => [Infinity, Infinity])
  const how = best.map(() => [0, 0])
  best[0][0] = 0
  for (let i = 1; i <= n; i++) {
    for (const odd of [0, 1]) {
      if (odd && best[i - 1][0] < best[i][1]) {
        best[i][1] = best[i - 1][0]
        how[i][1] = 1
      }
      const two = i > 1 ? best[i - 2][odd] + space(all[i - 2], all[i - 1]) : Infinity
      if (two < best[i][odd]) {
        best[i][odd] = two
        how[i][odd] = 2
      }
    }
  }
  const out = []
  for (let i = n, odd = n % 2; i > 0;) {
    if (how[i][odd] === 1) {
      out.push(all[--i])
      odd = 0
    } else {
      const two = [all[i - 2], all[i - 1]].sort((a, b) => a.line - b.line)
      out.push({...two[0], mate: two[1]})
      i -= 2
    }
  }
  return out.reverse()
}

/** Shoes and wheels that were drawn by themselves: they belong to the leg that ends there. */
function shoes(legs, loose, P) {
  return loose.filter(l => {
    const gap = g => nearest(l.p, g.low, l.round)[0]
    const g = legs.length && legs.reduce((a, b) => gap(b) < gap(a) ? b : a)
    const b = box(l.p)
    const body = -Math.max(...l.p.map(q => deep(P, q)))
    if (!g || gap(g) > .05 || body < .05 || l.size > .3 || b[3] > g.low[1] + .6 * (g.p[0][1] - g.low[1])) return false
    const side = Math.abs(b[0] - g.low[0]) > Math.abs(b[2] - g.low[0]) ? b[0] : b[2]
    if (b[1] < g.low[1] - .01) {
      g.low = [g.low[0], b[1]]
      g.p = [...g.p, g.low]
      if (g.r) g.r = [...g.r, g.r.at(-1)]
    }
    g.toe = [g.low, [side, g.low[1]]]
    return true
  })
}

/** Tails, horns and heads that begin a little beside the body are joined to it with a short line. A line that crosses
    the body, as the two arms of a stick figure often do, becomes two. What is further away than JOIN belongs to
    something else on the paper. -> {blobs, lines, far: [what was left out], joints} */
function joinUp(P, blobs, lines) {
  const on = [q => [Math.max(0, -deep(P, q)), nearest(P, q)[1]]]
  const todo = [...blobs, ...lines]
  const joints = []
  const out = {blobs: [], lines: [], far: [], joints}
  const places = o => o.P ? even(o.P, .04, true) : o.round ? even(o.p, .03) : o.p
  while (todo.length) {
    let best = [Infinity]
    for (const o of todo) {
      const Q = places(o)
      const line = !o.P && !o.round
      for (const [i, q] of Q.entries()) {
        const end = !line || !i || i === Q.length - 1
        if (!end && i % 3) continue
        for (const f of on) {
          const [d, to] = f(q)
          const cost = d + (end ? 0 : .03)
          if (cost < best[0]) best = [cost, d, o, q, to, end ? -1 : i]
        }
      }
    }
    const [, d, o, q, to, middle] = best
    if (d > JOIN) break
    todo.splice(todo.indexOf(o), 1)
    if (o.size < .05 && d > .03) {
      // a dot beside the body is no tail
      out.far.push(o)
      continue
    }
    if (middle > 0) {
      const halves = [o.p.slice(0, middle + 1).reverse(), o.p.slice(middle)].filter(p => long(p) > .04)
      if (halves.length > 1) {
        todo.push(...halves.map(p => ({...o, p, len: long(p), size: size(p), gap: far(p[0], p.at(-1))})))
        continue
      }
    }
    on.push(o.P ? q => [Math.max(0, -deep(o.P, q)), nearest(o.P, q)[1]] : q => nearest(o.p, q, false).slice(0, 2)) ;
    (o.P ? out.blobs : out.lines).push(o)
    if (d < .012 || o.size < .05) continue
    joints.push({from: q, to, color: o.color, i: o.i})
    if (o.P || o.round) continue
    if (far(o.p[0], q) < 1e-9) {
      o.p = [...even([to, q], STEP).slice(0, -1), ...o.p]
    } else {
      o.p = [...o.p, ...even([q, to], STEP).slice(1)]
    }
  }
  out.far.push(...todo)
  return out
}

/** How many strokes are legs. */
const lines = r => r.kinds.filter(k => k === 'leg').length

export function sort(strokes) {
  try {
    const list = Array.isArray(strokes) ? strokes.slice(0, 400) : []
    const first = sortOut(list)
    if (!first.blobs?.length || first.body.stick) return first
    // a snail or an ant: the largest thing is its house or its tail, but the legs hang on something else. Then that is
    // the body
    let best = first
    for (const b of first.blobs.filter(b => b.enc > .012).sort((a, b) => b.enc - a.enc).slice(0, 4)) {
      const r = sortOut(list, b.i)
      const other = r.ok && first.kinds.every((k, i) => k !== 'body' || r.kinds[i] === 'head')
      if (other && (!best.ok || lines(r) > lines(best))) best = r
    }
    return best
  } catch {
    return {ok: false, why: 'muddle', kinds: [], marks: [], legs: [], lines: []}
  }
}
function sortOut(strokes, forced) {
  const kinds = strokes.map(() => 'dust')
  const raw = strokes.map((s, i) => ({i, q: clean(s), color: hex(s?.color)})).filter(l => l.q.length)
  const none = (why, more) => ({ok: false, why, kinds, lines: [], legs: [], marks: [], ...more})
  if (!raw.length) return none('empty')
  const b = box(raw.flatMap(l => l.q))
  const D = Math.max(b[2] - b[0], b[3] - b[1])
  if (!(D > 0)) return none('dot')
  const unit = q => [(q[0] - b[0]) / D, (b[3] - q[1]) / D]
  let L = raw.map(l => {
    const q = l.q.map(unit)
    const p = even(q, STEP)
    const len = long(p)
    return {...l, p, len, gap: far(p[0], p.at(-1)), enc: p.length > 3 ? encloses(p) : 0, size: size(p), turn: around(p)}
  })
  if (L.length > MOST) L = [...L].sort((x, y) => y.len - x.len).slice(0, MOST).sort((x, y) => x.i - y.i)
  const found = findBody(L, forced)
  const base = {D, unit, left: b[0], low: b[3]}
  if (!found || found.p.length < 8) return none('body', base)
  let P = found.p
  let legs = []
  let cut = false
  for (const i of found.used) kinds[i] = 'body'
  const body = {P, color: L.find(l => l.i === found.used[0]).color, stick: !!found.stick, upright: !!found.upright}
  const rest = L.filter(l => !found.used.includes(l.i))
  const lines = []
  const marks = []
  // everything that hangs down could be a leg; the floor is where the lowest of them ends
  const deepest = l => Math.max(...l.p.map(q => deep(P, q)), -9)
  const inner = l => l.p.filter(q => deep(P, q) > -.012).length / l.p.length
  const bottom = box(P)[1]
  const could = []
  for (const l of rest) {
    l.in = inner(l)
    l.near = deepest(l)
    if (l.in > .9 || l.near < -NEAR || l.size < .05) continue
    const round = l.gap < .25 * l.len && l.enc > .0012
    const B = box(l.p)
    if (round && B[3] - B[1] < 1.15 * (B[2] - B[0])) continue      // a head, a hump, a wheel: not a leg
    for (const g of legsIn(l, P)) {
      const s = g.p.map(q => deep(P, q))
      let e = 0
      s.forEach((v, i) => { if (v > 0) e = i })
      if (e >= g.p.length - 2) continue
      // against the clock: outside is on the right, so a line to the right is the underside
      const out = g.p[e]
      const [, , n] = nearest(P, out)
      const u = P[n]
      const v = P[(n + 1) % P.length]
      const away = (v[0] - u[0]) / (far(u, v) || 1)
      could.push({...g, e, fall: out[1] - g.low[1], under: away > .3, out})
    }
  }
  if (could.length) {
    const floor = Math.min(...could.filter(g => g.fall > .05).map(g => g.low[1]))
    legs = could.filter(g => g.fall > .05 && g.fall > (g.under ? .5 : .86) * (g.out[1] - floor))
    if (legs.every(g => g.low[1] > bottom + .02)) {
      for (const g of legs) kinds[g.line] = 'leg'
      if (legs.length) return none('short', {...base, body})
    }
  }
  if (!legs.length && !body.stick) {
    const c = cutLegs(P)
    if (c) {
      legs = c.legs.map(g => ({...g, out: g.p[0]}))
      P = body.P = c.P
      cut = true
    }
  }
  const legLines = new Set(legs.map(g => g.line))
  for (const g of legs) {
    if (g.line >= 0) kinds[g.line] = 'leg'
    g.color = g.line >= 0 ? L.find(l => l.i === g.line).color : body.color
  }
  const blobs = []
  for (const l of rest) {
    if (legLines.has(l.i)) continue
    const round = l.gap < .3 * l.len && l.enc > .0005
    if (l.in > .9) {
      kinds[l.i] = 'mark'
      marks.push({...l, round, on: 'body'})
    } else if (round && l.enc > .0025) {
      kinds[l.i] = 'head'
      blobs.push({...l, P: tidy(l.p)})
    } else {
      kinds[l.i] = 'line'
      lines.push({...l, round})
    }
  }
  // what lies inside a second round piece belongs to it
  for (const l of [...lines]) {
    const o = blobs.find(o => l.p.filter(q => deep(o.P, q) > -.01).length > .9 * l.p.length)
    if (o) {
      lines.splice(lines.indexOf(l), 1)
      kinds[l.i] = 'mark'
      marks.push({...l, on: o})
    }
  }
  for (const o of [...blobs]) {
    const big = blobs.find(q => q !== o && q.enc > o.enc && o.p.every(v => deep(q.P, v) > -.01))
    if (big) {
      blobs.splice(blobs.indexOf(o), 1)
      kinds[o.i] = 'mark'
      marks.push({...o, round: true, on: big})
    }
  }
  for (const m of marks) {
    if (m.on === 'body') {
      const o = blobs.find(o => m.p.every(v => deep(o.P, v) > -.01))
      if (o) m.on = o
    }
  }
  for (const list of [blobs, lines]) {
    for (const l of shoes(legs, list, P)) {
      list.splice(list.indexOf(l), 1)
      kinds[l.i] = 'leg'
    }
  }
  legs = pairUp(legs, body, blobs)
  const {blobs: heads, lines: tails, far: away, joints} = joinUp(P, blobs, lines)
  for (const l of away) kinds[l.i] = 'dust'
  for (const m of [...marks]) {
    if (!away.includes(m.on)) continue
    kinds[m.i] = 'dust'
    marks.splice(marks.indexOf(m), 1)
  }
  // eyes: rings with a dot in them, also on stalks; or one or two dots. Many dots are a pattern
  const seen = m => kinds[m.i] !== 'dust' && kinds[m.i] !== 'leg'
  const dots = rest.filter(m => m.size < .05 && seen(m))
  const loops = rest.filter(m => seen(m) && m.gap < .3 * m.len && m.size >= .03 && m.size < .17)
  const eyes = []
  for (const r of loops) {
    const d = dots.find(d => d !== r && d.size < .6 * r.size && !eyes.some(e => e.lines.includes(d.i))
      && deep(r.P ||= tidy(r.p), middle(d.p)) > 0)
    if (d && eyes.length < 4) {
      eyes.push({
        at: middle(r.p), look: middle(d.p), r: r.size / 2,
        on: heads.some(b => b.i === r.i) || tails.some(l => l.i === r.i)
          ? null
          : marks.find(m => m.i === r.i)?.on || null, lines: [r.i, d.i]
      })
    }
  }
  const specks = marks.filter(m => m.size < .05)
  if (!eyes.length && specks.length && specks.length < 3) {
    const d = [...specks].sort((a, b) => (b.on !== 'body') - (a.on !== 'body'))[0]
    eyes.push({
      at: middle(d.p), look: null, r: 0, on: d.on,
      lines: specks.filter(o => o.on === d.on && far(middle(o.p), middle(d.p)) < .15).map(o => o.i)
    })
  }
  // one or two empty rings high up in the body, or in a head: nobody draws a wheel there
  const rings = marks.filter(m =>
    m.round && m.size > .03 && m.size < .15 && (m.on !== 'body' || middle(m.p)[1] > mix(bottom, box(P)[3], .5)))
  if (!eyes.length && rings.length && marks.filter(m => m.round).length < 3) {
    const m = rings[0]
    eyes.push({
      at: middle(m.p), look: null, r: m.size / 2, on: m.on,
      lines: rings.filter(o => o.on === m.on && far(middle(o.p), middle(m.p)) < .2).map(o => o.i)
    })
  }
  // a face from the front has two eyes, side by side. In clay each half of the head gets one of them
  if (eyes.length === 2) {
    const [a, b] = eyes
    const side = Math.abs(a.at[0] - b.at[0])
    const up = Math.abs(a.at[1] - b.at[1])
    if (a.on && a.on === b.on && side > 1.5 * up) {
      a.also = b.at
      a.lines = [...a.lines, ...b.lines]
      eyes.pop()
    }
  } else if (eyes.length === 1 && eyes[0].lines.length === 2 && !eyes[0].look) {
    eyes[0].also = middle(
      rest.find(m => m.i === eyes[0].lines.find(i => far(middle(rest.find(o => o.i === i).p), eyes[0].at) > 1e-9)).p
    )
  }
  for (const e of eyes) for (const i of e.lines) kinds[i] = 'eye'
  const parts = {
    ...base, body, legs, lines: tails.filter(m => kinds[m.i] !== 'eye'),
    blobs: heads.filter(m => kinds[m.i] !== 'eye'), marks: marks.filter(m => kinds[m.i] === 'mark'), eyes, cut, kinds,
    joints
  }
  if (!legs.length) return {...parts, ok: false, why: 'legs'}
  return {...parts, ok: true, why: null}
}
export {mean, middle, mix, size}
