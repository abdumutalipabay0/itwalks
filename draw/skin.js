/* A creature as simple triangles, without the sculptor: for tools that want to show it or to print it. The page itself
   does
   not load this file.  (MIT)

   skinOf(shape(strokes), {detail}) -> [{b, a, c, p, q, kind, on}]
     b      number of the body it hangs on, counted as engine.build and scene.js do: 1 is the trunk
     a      triangles, x y z and nx ny nz for each corner, in the frame of that body
     c      colour [r, g, b] from 0 to 1
     kind   body, line (the pencil line around it), leg, foot, extra (tail, ears, horns), mark, eye, pupil, glint
   detail: 1, or less for copies that nobody looks at closely: .4 has half the triangles. scene.parts(skin) takes it as
   it is */
import {calm, clip, even, long, mix, nearest, within} from './flat.js'
import {ball, cap, from, patch, puff, tube} from './puff.js'
import {middle, size} from './read.js'
import {face} from './shape.js'

const PAPER = [1, .99, .965]
const BLACK = [.13, .12, .11]
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t))
/** The crayon as an area, and as a line on top of it. */
const fill = h => blend(rgb(h), PAPER, .16)
const dark = h => blend(rgb(h), BLACK, .55)
function scaled(a, k) {
  for (let i = 0; i < a.length; i += 6) {
    a[i] *= k
    a[i + 1] *= k
    a[i + 2] *= k
  }
  return a
}

export function skinOf({lines}, {detail = 1} = {}) {
  const {s, P, B, T, f, wide, trunk, legs, eyes, two, floor, big, per, at3, toes, turn} = lines
  const {body} = s
  // how many edges a round thing has
  const cells = Math.round(34 * Math.sqrt(detail))
  const every = Math.max(1, Math.round(1 / Math.sqrt(detail)))
  const N = n => Math.max(5, Math.round(n * Math.sqrt(detail)))
  const skin = []
  const put = (on, b, kind, c, a, o) => {
    if (a.length) {
      skin.push({
        on, b, kind, c: c.map(v => Math.round(v * 1e3) / 1e3), a: scaled(from(a, o || [0, 0, 0]), big), p: [0, 0, 0],
        q: [1, 0, 0, 0]
      })
    }
  }
  const pen = .0062
  const flat = (p, y = 0) => p.map(([x, z]) => [x, y, z])
  const base = (kind, c, a) => put('base', 1, kind, c, a)
  const line = (p, c, r = pen) => base(
    'line', c,
    tube(flat(p), p.map((_, i) => r * (1 + .16 * Math.sin(i * .37) + .1 * Math.sin(i * 1.13))), {
      sides: N(6), closed: true, every
    })
  )
  // the robot is the same with any detail
  base('body', fill(body.color), (cells === 34 ? trunk : puff(P, {wide, cells})).triangles())
  line(even(P, .014, true), dark(body.color))
  const blobs = s.blobs.map(o => {
    const q = f > 0 ? T(o.P) : T(o.P).reverse()
    const b = puff(q, {wide: .9, cells: clip(Math.round(cells * size(q) / size(P) * 1.3), 14, 30)})
    base('body', fill(o.color), b.triangles())
    line(even(q, .012, true), dark(o.color))
    return {o, q, b}
  })
  const surface = on => on === 'body' ? trunk : blobs.find(b => b.o === on)?.b || trunk
  for (const l of s.lines) {
    let q = calm(even(T(l.p), .014), 2)
    // a nose
    if (l.round && l.size < .09) {
      base(
        'extra', l.color === body.color ? dark(l.color) : rgb(l.color),
        ball([...flat([middle(q)])[0]], [l.size * .52, l.size * .52, l.size * .52], {sides: N(14)})
      )
      continue
    }
    if (q.length < 2) {
      base('extra', rgb(l.color), ball([...flat(q)[0]], [.014, .014, .014], {sides: 10}))
      continue
    }
    if (nearest(P, q[0])[0] > nearest(P, q.at(-1))[0] && !within(P, q[0])) q.reverse()
    // what hangs down in front are arms: two of them. Everything else stays in the middle
    const arm =
      q[0][0] > mix(B[0], B[2], .45) && q.at(-1)[1] < q[0][1] - .02 && q.at(-1)[0] < B[2] + .12 && long(q) < .35
    const y = arm ? .8 * Math.max(...q.slice(0, 4).map(p => trunk.at(...p))) : 0
    for (const side of arm ? [1, -1] : [1]) {
      base(
        'extra', rgb(l.color),
        tube(
          q.map(([x, z], i) => [x, side * y * (1 + .25 * i / q.length), z]),
          q.map((_, i) => mix(.0145, .0095, i / (q.length - 1))), {sides: N(8), every}
        )
      )
    }
  }
  for (const k of s.marks) {
    const on = surface(k.on)
    const q = calm(even(T(k.p), Math.min(.012, k.size / 7), k.round), 1, k.round)
    const c = k.color === (k.on === 'body' ? body : k.on).color ? dark(k.color) : rgb(k.color)
    if (k.round && k.enc > .0006) {
      base(
        'mark', k.color === body.color ? blend(fill(k.color), BLACK, .22) : rgb(k.color),
        patch(q, on, clip(.18 * k.size, .004, .03))
      )
      for (const y of [1, -1]) {
        base(
          'line', dark(k.color),
          tube(q.map(([x, z]) => [x, y * (on.at(x, z) + .001), z]), q.map(() => .0045), {
            sides: N(6), closed: true, every
          })
        )
      }
    } else if (q.length < 3) {
      for (const y of [1, -1]) {
        base('mark', c, ball([q[0][0], y * on.at(...q[0]), q[0][1]], [.01, .006, .01], {sides: 10}))
      }
    } else {
      for (const y of [1, -1]) {
        base(
          'mark', c,
          tube(q.map(([x, z]) => [x, y * (on.at(x, z) + .0015), z]), q.map(() => .0055), {sides: N(6), every})
        )
      }
    }
  }
  // ---- eyes: where they were drawn, or where a face would be
  const see = (o, r, n) => {
    // a white ball and where it looks: ahead, and to the side that it sits on
    const look = [n[0] + .55, n[1], n[2] + .05]
    const ll = Math.hypot(...look)
    const d = look.map(v => v / ll)
    base('pupil', [.09, .08, .08], cap(o, 1.025 * r, d, .56, N(24)))
    base('glint', [1, 1, 1], cap(o, 1.05 * r, [d[0] + .22, d[1], d[2] + .3], .15, N(12)))
  }
  const white = (o, r) => base('eye', [.99, .985, .96], ball(o, [r, r, r], {sides: N(24)}))
  for (const e of eyes.length
    ? eyes.map(e => ({p: turn(e.at), on: e.on && surface(e.on), r: e.r}))
    : [face(P, trunk, blobs, B)]) {
    const r = clip(e.r, .019, .065)
    // on a stalk: one ball that looks to both sides
    if (!e.on) {
      const o = [e.p[0], 0, e.p[1]]
      white(o, r)
      for (const y of [1, -1]) see(o, r, [0, y, 0])
      continue
    }
    const n = e.on.normal(...e.p)
    const up = e.on.at(...e.p)
    for (const y of [1, -1]) {
      const m = [n[0], y * n[1], n[2]]
      const o = [e.p[0] - .1 * r * m[0], y * up - .1 * r * m[1], e.p[1] - .1 * r * m[2]]
      white(o, r)
      see(o, r, m)
    }
  }
  legs.forEach((l, i) => {
    const c = fill(l.g.color)
    const up3 = l.path.slice(0, l.knee + 1)
    const low3 = l.path.slice(l.knee)
    const all = l.path.length - 1
    const rad = k => l.rr ? mix(l.R, l.r, k / all) : mix(l.R, l.r, Math.sqrt(k / all))
    for (const [side, y] of [['L', 1], ['R', -1]]) {
      const P3 = p => {
        const q = at3(l, p)
        return [q[0], y * q[1], q[2]]
      }
      const b = 2 + (2 * i + (y < 0 ? 1 : 0)) * per + per - 2
      const hip = [l.H[0], y * l.H[1], l.H[2]]
      const knee = [l.K[0], y * l.K[1], l.K[2]]
      const foot = [l.F[0], y * l.F[1], l.F[2]]
      const w = Math.max(l.sole, 1.12 * l.r)
      put(
        `${l.name}${per - 2}_${side}`, b, 'leg', c,
        tube(up3.map(P3), up3.map((_, k) => rad(k)), {sides: N(12), every}), hip
      )
      put(
        `${l.name}${per - 1}_${side}`, b + 1, 'leg', c,
        tube(low3.map(P3), low3.map((_, k) => rad(k + l.knee)), {sides: N(12), every}), knee
      )
      if (two) {
        put(
          `${l.name}${per - 1}_${side}`, b + 1, 'foot', c,
          ball([toes(l), foot[1], floor + 1.9 * l.shoe.c], [l.shoe.a, l.shoe.b, 1.9 * l.shoe.c], {sides: N(22)}), knee
        )
        continue
      }
      const toe = l.reach || .9 * w
      const len = Math.abs(toe) / 2 + w
      put(
        `${l.name}${per - 1}_${side}`, b + 1, 'foot', c,
        ball([foot[0] + toe / 2, foot[1], foot[2] + .02 * w], [len, 1.2 * w, w], {sides: N(16)}), knee
      )
    }
  })
  return skin
}
