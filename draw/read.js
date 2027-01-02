/* What did somebody draw? Strokes come in, and every one of them gets a part: body, leg, head, tail, eye ... It forgives much: lines that do not close or cross themselves, legs that begin beside
   the body or in the middle of it, all legs in one zigzag, legs before the body, a whole animal in one outline. It never throws: what cannot become a creature comes back with a reason.  (MIT)

   sort(strokes) -> {ok, why, kinds: [what each stroke is], ...parts}. Fast enough to be asked after every stroke.
   A stroke is {points: [[x, y], ...], color: '#rrggbb'} or only the list of points, in any unit, y downwards as on a screen. Inside everything is as large as the drawing: 1 is its longer side, y goes up. */
import {area, box, calm, clip, crosses, deep, edge, encloses, even, far, grid, grow, long, mix, nearest, wind} from './flat.js'

export const INK = '#33312e', MOST = 24                // the colour of a stroke without one; more strokes than this are dust
const STEP = .01, NEAR = .15, hex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : INK
const middle = p => { const b = box(p); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] }, size = p => { const b = box(p); return Math.max(b[2] - b[0], b[3] - b[1]) }
const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1)

/** Points that are numbers, without repetitions, and not more than anybody can draw. */
function clean(s) {
  const p = Array.isArray(s) ? s : Array.isArray(s?.points) ? s.points : [], out = []
  for (const q of p.length > 6000 ? p.filter((_, i) => i % Math.ceil(p.length / 6000) === 0) : p) {
    const x = Array.isArray(q) ? q[0] : q?.x, y = Array.isArray(q) ? q[1] : q?.y
    if (typeof x !== 'number' || typeof y !== 'number' || !(Math.abs(x) < 1e6) || !(Math.abs(y) < 1e6)) continue
    if (!out.length || far(out.at(-1), [x, y]) > 1e-6) out.push([x, y])
  }
  return out
}

/** Highest and lowest places of a line, in turns; smaller waves than `least` do not count. */
function turns(z, least) {
  const out = []
  let hi = 0, lo = 0, up = null
  for (let i = 1; i < z.length; i++) {
    if (z[i] > z[hi]) hi = i
    if (z[i] < z[lo]) lo = i
    if (up !== false && z[hi] - z[i] > least) { out.push({i: hi, top: true}); up = false; lo = i } else if (up !== true && z[i] - z[lo] > least) { out.push({i: lo, top: false}); up = true; hi = i }
  }
  if (up === false) out.push({i: lo, top: false}); else if (up === true) out.push({i: hi, top: true})
  return out
}

/** How often a line turns around itself: a ring once, a spiral more often. */
function around(p) { const q = even(p, .03); let a = 0; for (let i = 2; i < q.length; i++) { const u = [q[i - 1][0] - q[i - 2][0], q[i - 1][1] - q[i - 2][1]], v = [q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]]; a += Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) } return Math.abs(a) / 2 / Math.PI }

/** Two lines down the same leg, left and right of it -> the line in the middle, and half the distance between them. */
function between(a, b) { const n = 24, A = even(a, long(a) / n), B = even(b, long(b) / n), p = [], r = []; for (let i = 0; i <= n; i++) { const u = A[Math.min(i, A.length - 1)], v = B[Math.min(i, B.length - 1)]; p.push([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]); r.push(far(u, v) / 2) } return {p, r} }

/** An outline that does not cross itself, against the clock, from one that may. */
function tidy(p) {
  let q = calm(even(p, STEP), 2)
  // the line often runs on a little after it has met its beginning: cut off what hangs over
  const n = q.length, part = Math.ceil(n * .22)
  let cut = null
  for (let i = 0; i < part && !cut; i++) for (let k = n - 2; k > n - part && k > i + 2; k--) {
    const [a, b, c, d] = [q[i], q[i + 1], q[k], q[k + 1]], s = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0) { cut = [i + 1, k + 1]; break }
  }
  if (cut) q = q.slice(...cut)
  q = calm(even(q, STEP, true), 2, true)
  if (crosses(q)) {
    const g = grid(box(q), 1 / 150, 6), m = grow(grow(wind(q, g), g, 2), g, -2), e = edge(m, g)
    if (e.length > 8) q = calm(even(e, STEP, true), 4, true)
  }
  return area(q) < 0 ? q.reverse() : q
}
/** A body from one line: as thick as a sausage. */
function sausage(p, r) { const g = grid(box(p), 1 / 110, Math.ceil(r * 110) + 3), m = new Int8Array(g.w * g.h); for (let k = 0; k < g.h; k++) for (let i = 0; i < g.w; i++) if (nearest(p, [g.x0 + (i + .5) * g.c, g.y0 + (k + .5) * g.c], false)[0] < r) m[k * g.w + i] = 1; return calm(even(edge(m, g), STEP, true), 4, true) }

/** The body is the line that encloses most. Nobody closes it exactly, and some draw it in two or three strokes. */
function findBody(L, forced) {
  const rate = l => l.enc * (l.gap < .35 * l.len ? 1 : .4), able = L.filter(l => l.len > .12)
  if (!able.length) return null
  let b = able.find(l => l.i === forced) || able.reduce((a, l) => rate(l) > rate(a) ? l : a), p = b.p, used = [b.i]
  for (let again = true; again && far(p[0], p.at(-1)) > .07;) {
    again = false
    for (const l of able) {
      if (used.includes(l.i)) continue
      for (const q of [l.p, [...l.p].reverse()]) {
        const r = far(p.at(-1), q[0]) < .07 ? [...p, ...q] : far(p[0], q.at(-1)) < .07 ? [...q, ...p] : null
        if (r && encloses(r) > 1.25 * encloses(p) + .004 && far(r[0], r.at(-1)) < .8 * far(p[0], p.at(-1))) { p = r; used.push(l.i); again = true; break }
      }
      if (again) break
    }
  }
  const enc = encloses(p), len = long(p)
  // no outline at all, as in a stick figure: a line that lies flat and has others hanging on it
  const hang = l => L.filter(o => o !== l && Math.min(nearest(l.p, o.p[0], false)[0], nearest(l.p, o.p.at(-1), false)[0]) < .05).length, flat = l => { const a = box(l.p); return a[2] - a[0] > .15 && a[2] - a[0] > 1.5 * (a[3] - a[1]) && l.enc < .01 ? l.len * hang(l) : 0 }
  const s = able.reduce((a, l) => flat(l) > flat(a) ? l : a), stick = () => ({p: sausage(s.p, clip(.13 * s.len, .035, .09)), used: [s.i], stick: true})
  if (enc < .05 && hang(s) > 1 && flat(s) && !used.includes(s.i)) return stick()
  if (enc > .012 && enc > .03 * len * len / 4) return {p: tidy(p), used}
  if (flat(s)) return stick()
  return enc > .005 ? {p: tidy(p), used} : null
}

/** One stroke -> the legs in it: one, or as many as its zigzag has lowest points. Each {p: from the top to the floor, r: half its width where two lines go down beside each other, toe}. */
function legsIn(l, P) {
  let p = l.p
  if (l.gap < .04 && l.enc > .0008) { let k = 0; p.forEach((q, i) => { if (q[1] > p[k][1]) k = i }); p = [...p.slice(k), ...p.slice(0, k + 1)] }      // a closed loop begins at its highest point
  const z = p.map(q => q[1]), s = p.map(q => deep(P, q)), T = turns(z, Math.max(.04, .3 * (Math.max(...z) - Math.min(...z)))), lows = T.filter(t => !t.top).map(t => t.i), out = []
  for (const [k, at] of lows.entries()) {
    const high = (a, b) => { let m = a; for (let i = a; i <= b; i++) if (z[i] > z[m]) m = i; return m }
    const a = k ? high(lows[k - 1], at) : 0, b = k < lows.length - 1 ? high(at, lows[k + 1]) : p.length - 1, A = p.slice(a, at + 1), B = p.slice(at, b + 1).reverse()
    const fallA = Math.max(...A.map(q => q[1])) - z[at], fallB = Math.max(...B.map(q => q[1])) - z[at], okA = k > 0 || Math.max(...s.slice(a, at + 1)) > -NEAR, okB = k < lows.length - 1 || Math.max(...s.slice(at, b + 1)) > -NEAR
    if (okA && okB && Math.min(fallA, fallB) > .6 * Math.max(fallA, fallB) && A.length > 2 && B.length > 2) { out.push({...between(A, B), toe: null, low: p[at], line: l.i}); continue }
    const first = okA && (!okB || fallA >= fallB), way = first ? A : B, rest = first ? p.slice(at, b + 1) : p.slice(a, at + 1).reverse()
    if (way.length > 2 && (okA || okB)) out.push({p: way, r: null, toe: rest.length > 2 ? rest : null, low: p[at], line: l.i})
  }
  return out
}

/** Legs that are part of the outline itself, as in a cookie cutter: narrow pieces that stand on the floor and join further up. -> {P: the outline without them, legs}, or null */
function cutLegs(P) {
  const g = grid(box(P), 1 / 150, 3), m = wind(P, g), {w, h, c, x0, y0} = g, floor = box(P)[1], wide = box(P)[2] - box(P)[0], high = box(P)[3] - floor
  const rows = Array.from({length: h}, (_, k) => { const r = []; for (let i = 0; i < w; i++) if (m[k * w + i]) { if (i && m[k * w + i - 1]) r.at(-1)[1] = i; else r.push([i, i]) } return r }), touch = (a, b) => a[0] <= b[1] + 1 && b[0] <= a[1] + 1, legs = []
  rows.forEach((row, k) => { for (const run of row) {
    if (rows[k - 1]?.some(o => touch(o, run)) || y0 + k * c > floor + .3 * high) continue
    const way = [run]; let r = k
    for (;;) {
      const next = (rows[r + 1] || []).filter(o => touch(o, way.at(-1)))
      if (next.length !== 1 || rows[r].filter(o => touch(o, next[0])).length > 1) break
      const now = way.map(o => o[1] - o[0]).sort((a, b) => a - b)[way.length >> 1]
      if (way.length > 4 && next[0][1] - next[0][0] > 1.7 * now + 3) break
      way.push(next[0]); r++
    }
    const widths = way.map(o => (o[1] - o[0] + 1) * c), mid = [...widths].sort((a, b) => a - b)[widths.length >> 1]
    if (way.length * c > .09 && way.length * c > .8 * mid && mid < .3 * wide + .02) legs.push({k, way, mid, r})
  } })
  if (!legs.length || legs.length > 8) return null
  const out = []
  for (const {k, way, mid} of legs) {
    way.forEach((o, i) => { if (i < way.length - 1) for (let x = o[0]; x <= o[1]; x++) m[(k + i) * w + x] = 0 })
    const p = way.map((o, i) => [x0 + ((o[0] + o[1]) / 2 + .5) * c, y0 + (k + i) * c]).reverse(), last = p[0], up = [[last[0], last[1] + .05], ...p]
    out.push({p: calm(even(up, STEP), 6), r: even(up, STEP).map(() => mid / 2), toe: null, low: p.at(-1), line: -1})
  }
  const e = edge(grow(grow(m, g, -2), g, 2), g)
  return e.length > 20 ? {P: calm(even(e, STEP, true), 5, true), legs: out} : null
}

export function sort(strokes) {
  try {
    const list = Array.isArray(strokes) ? strokes.slice(0, 400) : [], first = sortOut(list)
    // a snail: the largest thing is its house, but the legs hang on something else. Then that is the body
    if (!first.ok && first.why === 'legs') for (const i of first.blobs.filter(b => b.enc > .025).sort((a, b) => b.enc - a.enc).map(b => b.i)) { const r = sortOut(list, i); if (r.ok) return r }
    return first
  } catch { return {ok: false, why: 'muddle', kinds: [], marks: [], legs: [], lines: []} }
}
function sortOut(strokes, forced) {
  const kinds = strokes.map(() => 'dust'), raw = strokes.map((s, i) => ({i, q: clean(s), color: hex(s?.color)})).filter(l => l.q.length), none = (why, more) => ({ok: false, why, kinds, lines: [], legs: [], marks: [], ...more})
  if (!raw.length) return none('empty')
  const b = box(raw.flatMap(l => l.q)), D = Math.max(b[2] - b[0], b[3] - b[1])
  if (!(D > 0)) return none('dot')
  const unit = q => [(q[0] - b[0]) / D, (b[3] - q[1]) / D]
  let L = raw.map(l => { const q = l.q.map(unit), p = even(q, STEP), len = long(p); return {...l, p, len, gap: far(p[0], p.at(-1)), enc: p.length > 3 ? encloses(p) : 0, size: size(p), turn: around(p)} })
  if (L.length > MOST) L = [...L].sort((x, y) => y.len - x.len).slice(0, MOST).sort((x, y) => x.i - y.i)
  const found = findBody(L, forced), base = {D, unit, left: b[0], low: b[3]}
  if (!found || found.p.length < 8) return none('body', base)
  let P = found.p, legs = [], cut = false
  for (const i of found.used) kinds[i] = 'body'
  const body = {P, color: L.find(l => l.i === found.used[0]).color, stick: !!found.stick}, rest = L.filter(l => !found.used.includes(l.i)), lines = [], marks = []
  // everything that hangs down could be a leg; the floor is where the lowest of them ends
  const deepest = l => Math.max(...l.p.map(q => deep(P, q)), -9), inner = l => l.p.filter(q => deep(P, q) > -.012).length / l.p.length, bottom = box(P)[1]
  const could = []
  for (const l of rest) {
    l.in = inner(l); l.near = deepest(l)
    if (l.in > .9 || l.near < -NEAR || l.size < .05) continue
    const round = l.gap < .25 * l.len && l.enc > .0012, B = box(l.p)
    if (round && B[3] - B[1] < 1.15 * (B[2] - B[0])) continue      // a head, a hump, a wheel: not a leg
    for (const g of legsIn(l, P)) {
      const s = g.p.map(q => deep(P, q)); let e = 0; s.forEach((v, i) => { if (v > 0) e = i })
      if (e >= g.p.length - 2) continue
      const out = g.p[e], [, , n] = nearest(P, out), u = P[n], v = P[(n + 1) % P.length], away = (v[0] - u[0]) / (far(u, v) || 1)      // against the clock: outside is on the right, so a line to the right is the underside
      could.push({...g, e, fall: out[1] - g.low[1], under: away > .3, out})
    }
  }
  if (could.length) {
    const floor = Math.min(...could.filter(g => g.fall > .05).map(g => g.low[1]))
    legs = could.filter(g => g.fall > .05 && g.fall > (g.under ? .5 : .86) * (g.out[1] - floor))
    if (legs.every(g => g.low[1] > bottom + .02)) { for (const g of legs) kinds[g.line] = 'leg'; if (legs.length) return none('short', {...base, body}) }
  }
  if (!legs.length) { const c = cutLegs(P); if (c) { legs = c.legs; P = body.P = c.P; cut = true } }
  const legLines = new Set(legs.map(g => g.line))
  for (const g of legs) { if (g.line >= 0) kinds[g.line] = 'leg'; g.color = g.line >= 0 ? L.find(l => l.i === g.line).color : body.color }
  const blobs = []
  for (const l of rest) {
    if (legLines.has(l.i)) continue
    const round = l.gap < .3 * l.len && l.enc > .0005
    if (l.near < -.35 && !rest.some(o => o !== l && Math.min(...[l.p[0], l.p.at(-1)].map(q => nearest(o.p, q, false)[0])) < .05)) continue      // somewhere else on the paper
    if (l.in > .9) { kinds[l.i] = 'mark'; marks.push({...l, round, on: 'body'}) } else if (round && l.enc > .0025) { kinds[l.i] = 'head'; blobs.push({...l, P: tidy(l.p)}) } else { kinds[l.i] = 'line'; lines.push({...l, round}) }
  }
  // what lies inside a second round piece belongs to it
  for (const l of [...lines]) { const o = blobs.find(o => l.p.filter(q => deep(o.P, q) > -.01).length > .9 * l.p.length); if (o) { lines.splice(lines.indexOf(l), 1); kinds[l.i] = 'mark'; marks.push({...l, on: o}) } }
  for (const o of [...blobs]) { const big = blobs.find(q => q !== o && q.enc > o.enc && o.p.every(v => deep(q.P, v) > -.01)); if (big) { blobs.splice(blobs.indexOf(o), 1); kinds[o.i] = 'mark'; marks.push({...o, round: true, on: big}) } }
  for (const m of marks) if (m.on === 'body') { const o = blobs.find(o => m.p.every(v => deep(o.P, v) > -.01)); if (o) m.on = o }
  // eyes: rings with a dot in them, also on stalks; or one or two dots. Many dots are a pattern
  const dots = rest.filter(m => m.size < .05 && !legLines.has(m.i)), loops = rest.filter(m => !legLines.has(m.i) && m.gap < .3 * m.len && m.size >= .03 && m.size < .17), eyes = []
  for (const r of loops) { const d = dots.find(d => d !== r && d.size < .6 * r.size && !eyes.some(e => e.lines.includes(d.i)) && deep(r.P ||= tidy(r.p), middle(d.p)) > 0); if (d && eyes.length < 4) eyes.push({at: middle(r.p), look: middle(d.p), r: r.size / 2, on: blobs.some(b => b.i === r.i) || lines.some(l => l.i === r.i) ? null : marks.find(m => m.i === r.i)?.on || null, lines: [r.i, d.i]}) }
  const specks = marks.filter(m => m.size < .05)
  if (!eyes.length && specks.length && specks.length < 3) { const d = [...specks].sort((a, b) => (b.on !== 'body') - (a.on !== 'body'))[0]; eyes.push({at: middle(d.p), look: null, r: 0, on: d.on, lines: specks.filter(o => o.on === d.on && far(middle(o.p), middle(d.p)) < .15).map(o => o.i)}) }
  // one or two empty rings high up in the body, or in a head: nobody draws a wheel there
  const rings = marks.filter(m => m.round && m.size > .03 && m.size < .15 && (m.on !== 'body' || middle(m.p)[1] > mix(bottom, box(P)[3], .5)))
  if (!eyes.length && rings.length && marks.filter(m => m.round).length < 3) { const m = rings[0]; eyes.push({at: middle(m.p), look: null, r: m.size / 2, on: m.on, lines: rings.filter(o => o.on === m.on && far(middle(o.p), middle(m.p)) < .2).map(o => o.i)}) }
  for (const e of eyes) for (const i of e.lines) kinds[i] = 'eye'
  const parts = {...base, body, legs, lines: lines.filter(m => kinds[m.i] !== 'eye'), blobs: blobs.filter(m => kinds[m.i] !== 'eye'), marks: marks.filter(m => kinds[m.i] === 'mark'), eyes, cut, kinds}
  if (!legs.length) return {...parts, ok: false, why: 'legs'}
  return {...parts, ok: true, why: null}
}
export {mean, middle, mix, size}
