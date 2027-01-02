/* Strokes on paper -> a creature: a robot that engine.js can teach to walk.  (MIT)

   shape(strokes, {size}) -> {ok: true, robot, form, stand, facts, kinds, paper, lines}, or {ok: false, why, kinds}:
   say(why) in explain.js has the words. Never throws.
     strokes   [{points: [[x, y], ...], color: '#rrggbb'}], in the order they were drawn, y downwards, any unit
     size      meters of the longer side of the drawing (.6)
     robot     robot.json: meters, x forward, y left, z up. A leg is a limb with `mirror`: a stroke becomes two legs,
               and
               so do two strokes that somebody drew as the left and the right leg
     form      the same creature as lines and sizes, for the sculptor (rig.js); 1 is the longer side of the drawing, the
               middle of the body is 0, 0, x forward, z up
     stand     {xpos, xquat, bodies}: the standing pose as MuJoCo would list it, to show the creature before the physics
               is loaded
     facts     what explain.js needs: lengths as shares of the drawing, and box: [back, front, top] in meters with tail,
               horns and all, on the floor below the trunk
     paper     {to(x, y) -> [X, Z] in meters in the frame of the standing trunk, back([X, Z]) -> [x, y], faces: 1 | -1}.
               -1: it looks to the left on the paper, so look at it from its left side (+y), otherwise from -y
     kinds     what each stroke became: body, leg, head, line, mark, eye, dust
     lines     everything in between, for skin.js, which makes simple triangles of the creature */
import {puff} from './puff.js'
import {box, calm, clip, deep, even, far, long, mix, nearest, within} from './flat.js'
import {mean, middle, size, sort} from './read.js'

export const SIZE = .6      // m: the longer side of a drawing. About a cat
const r4 = v => Math.round(v * 1e4) / 1e4
const v4 = a => a.map(r4)
const G = 9.81

export function shape(strokes, o = {}) {
  const s = sort(strokes)
  if (!s.ok) return {ok: false, why: s.why, kinds: s.kinds}
  try {
    return build(s, o)
  } catch (e) {
    return {ok: false, why: 'muddle', kinds: s.kinds, error: String(e?.stack || e)}
  }
}

/** A first look at an unfinished drawing, as sort() read it: which way it looks and where its eyes are, in the units of
    the strokes. null without a body. */
export function glance(s) {
  if (!s.body) return null
  const o = {eyes: [], blobs: [], lines: [], legs: [], ...s}
  const f = facing(o)
  const [cx, cz] = middle(o.body.P)
  const T = p => {
    const q = p.map(([x, z]) => [f * (x - cx), z - cz])
    return f > 0 ? q : q.reverse()
  }
  const P = T(o.body.P)
  const out = ([x, z]) => [x * s.D + s.left, s.low - z * s.D]
  const eyes = o.eyes.length
    ? o.eyes.map(e => ({at: out(e.at), also: e.also && out(e.also), r: e.r * s.D, drawn: true}))
    : [face(
          P, null,
          o.blobs.map(b => {
            const q = T(b.P)
            const [x, z] = middle(q)
            return {q, b: {most: {x, z}}}
          }), box(P)
        )].map(e => ({at: out([f * e.p[0] + cx, e.p[1] + cz]), r: e.r * s.D, drawn: false}))
  return {faces: f, eyes, out}
}

/** Which way does it look? Many small hints, +: to the right. */
function facing({body, legs, lines, blobs, eyes}) {
  const b = box(body.P)
  const c = (b[0] + b[2]) / 2
  const half = (b[2] - b[0]) / 2 || 1
  const side = x => clip((x - c) / half, -1, 1)
  let v = 0
  // where it looks is where it goes
  for (const e of eyes) {
    const d = e.look ? (e.look[0] - e.at[0]) / e.r : 0
    v += 2.5 * side(e.at[0]) / eyes.length + (Math.abs(d) > .12 ? 6 * Math.sign(d) / eyes.length : 0)
  }
  for (const o of blobs) {
    const m = middle(o.P)
    v += 2.5 * side(m[0]) * (m[1] > b[1] + .3 * (b[3] - b[1]) ? 1 : .2)
  }
  const top = body.P.filter(p => p[1] > b[3] - .2 * (b[3] - b[1]))      // a long neck
  v += 1.5 * side(mean(top.map(p => p[0]))) * clip((b[3] - b[1]) / (b[2] - b[0]), .2, 1)
  // feet point ahead
  for (const g of legs.flatMap(g => g.mate ? [g, g.mate] : [g])) {
    if (g.toe) {
      const d = g.toe.at(-1)[0] - g.low[0]
      if (Math.abs(d) > .02) v += Math.sign(d) * 1.2
    }
  }
  for (const l of lines) {
    const [a, z] =
      nearest(body.P, l.p[0])[0] < nearest(body.P, l.p.at(-1))[0] ? [l.p[0], l.p.at(-1)] : [l.p.at(-1), l.p[0]]
    const k = side(a[0])
    if (Math.abs(k) < .5) continue
    // ears and horns are short; what leads away from the end is a tail
    v += l.len < .16 && a[1] > b[1] + .5 * (b[3] - b[1])
      ? .8 * k
      : Math.abs(z[0] - c) > Math.abs(a[0] - c) + .03 ? -.9 * k : 0
  }
  return v < 0 ? -1 : 1
}

function build(s, o) {
  const {size: big = SIZE} = o
  const {body} = s
  const two = s.legs.length === 1
  const f = facing(s)
  const eyes = s.eyes.map(e => e.also && f * (e.also[0] - e.at[0]) > 0 ? {...e, at: e.also} : e)
  // ---- stand it up: turn the paper until the feet are level, then the floor is a line
  const all = s.legs.flatMap(g => g.mate ? [g, g.mate] : [g])
  const lows = all.map(g => g.low)
  const mx = mean(lows.map(p => p[0]))
  const mz = mean(lows.map(p => p[1]))
  const xx = lows.reduce((a, p) => a + (p[0] - mx) ** 2, 0)
  const slope = xx > .008 ? lows.reduce((a, p) => a + (p[0] - mx) * (p[1] - mz), 0) / xx : 0
  const tilt = clip(Math.atan(slope), -.2, .2)
  const C = Math.cos(tilt)
  const S = Math.sin(tilt)
  const [cx, cz] = middle(body.P)
  const turn = ([x, z]) => [f * (C * (x - cx) + S * (z - cz)), C * (z - cz) - S * (x - cx)]
  const T = p => p.map(turn)
  const unturn = ([X, Z]) => {
    const a = f * X
    return [C * a - S * Z + cx, S * a + C * Z + cz]
  }
  const P = f > 0 ? T(body.P) : T(body.P).reverse()
  const B = box(P)
  const feet = all.map(g => turn(g.low))
  const uneven = Math.max(...feet.map(p => p[1])) - Math.min(...feet.map(p => p[1]))
  let floor = Math.min(...feet.map(p => p[1]))
  // the belly needs a little air below it
  const room = B[1] - floor
  const longer = clip(.05 - room, 0, .12)
  floor -= longer
  const high = B[3] - floor      // its height

  const plump = puff(P, {wide: .9, cells: 34})
  // ---- legs
  /** One stroke -> from the hip, a little inside the body, straight down to the floor. */
  const led = g => {
    const q = T(g.p)
    const w = q.map(p => deep(P, p))
    let e = 0
    w.forEach((v, k) => { if (v > 0) e = k })
    let a = e
    while (a > 0 && w[a] < .045 && w[a - 1] > 0) a--
    let p = q.slice(a)
    let rr = g.r?.slice(a)
    // a leg that begins beside the body is led to it
    if (w[a] <= .012) {
      const [, n] = nearest(P, p[0])
      const m = middle(P)
      const k = .03 / (far(n, m) || 1)
      p = [[mix(n[0], m[0], k), mix(n[1], m[1], k)], ...p]
      rr = rr && [rr[0], ...rr]
    }
    const hip = p[0]
    const end = p.at(-1)
    const k = (hip[1] - floor) / Math.max(hip[1] - end[1], .03)
    return {p: p.map(([x, z]) => [x, hip[1] + (z - hip[1]) * k]), rr, hip}
  }
  /** Both legs of a pair were drawn, and the robot is the same on the left and on the right. So it gets the leg in the
      middle between them, and lean says how the clay of each side stands off from that: dx to the front, and by how
      much it is turned until it touches the ground. */
  const ledPair = g => {
    const [a, b] = [led(g), led(g.mate)]
    const n = 30
    const [A, B] = [a, b].map(l => even(l.p, long(l.p) / n))
    const p = A.map((q, i) => [(q[0] + B[i][0]) / 2, (q[1] + B[i][1]) / 2])
    const size = [a, b].map(l => l.rr && mean(l.rr)).filter(Boolean)
    const ahead = g => g.toe ? f * (g.toe.at(-1)[0] - g.low[0]) : -9
    const lean = [a, b].map(l => {
      const dx = clip(l.hip[0] - p[0][0], -.05, .05)
      const foot = l.p.at(-1)[0] - p.at(-1)[0] - dx
      return {dx, turn: -Math.atan2(foot, p[0][1] - p.at(-1)[1])}
    })
    // whoever looks at it sees the first one of the two: on its right side if it goes to the right
    return {
      p, rr: size.length ? p.map(() => mean(size)) : undefined, hip: p[0], lean: f > 0 ? lean.reverse() : lean,
      toe: (ahead(g) > ahead(g.mate) ? g : g.mate).toe
    }
  }
  // front legs first
  const legs = s.legs.map((g, i) => ({g, i, ...g.mate ? ledPair(g) : led(g)})).sort((a, b) => b.hip[0] - a.hip[0])
  legs.forEach((l, i) => { l.name = 'leg' + i })
  // feet that stand closer together than it is tall fall over at the first step: spread them
  const ends = legs.map(l => l.p.at(-1)[0])
  const tall = plump.most.z - floor
  const base0 = Math.max(...ends) - Math.min(...ends)
  const lack = two ? 0 : clip(.62 * tall - base0, 0, .3)
  if (lack > .01) {
    legs.forEach((l, i) => {
      const mid = (Math.max(...ends) + Math.min(...ends)) / 2
      const t = base0 > .01 ? (ends[i] - mid) / base0 : (legs.length - 1) / 2 === i ? 0 : .5 - i / (legs.length - 1)
      const [, hz] = l.hip
      const z1 = l.p.at(-1)[1]
      l.p = l.p.map(([x, z]) => [x + lack * t * clip((hz - z) / (hz - z1), 0, 1), z])
    })
  }
  const gaps = legs.map((l, i) => Math.min(
    ...legs.map((o, k) => k === i ? 9 : Math.max(far(o.hip, l.hip), .6 * Math.abs(o.p.at(-1)[0] - l.p.at(-1)[0])))
  ))
  const lengths = legs.map(l => long(l.p))
  const leg = Math.max(...lengths)
  // how wide it stands: a tall one needs its feet further apart
  const weight = mix(floor, plump.most.z, 1) - floor
  const need = two ? .2 * weight : clip(.24 * weight, .05, .17)
  const thick = legs.map(l => Math.max(...[0, .03, .06, .1].map(d => plump.at(l.hip[0], l.hip[1] + d))))
  const wide = .9 * clip(need / (.72 * mean(thick) + .02), .85, 1.9)
  const trunk = Math.abs(wide - .9) > .02 ? puff(P, {wide, cells: 34}) : plump
  for (const [i, l] of legs.entries()) {
    const t = thick[i] * wide / .9
    const len = lengths[i]
    const calmed = calm(even(l.p, .012), 3)
    l.R = clip(
      l.rr ? .92 * mean(l.rr) : .3 * Math.max(...[0, .04, .08].map(d => deep(P, [l.hip[0], l.hip[1] + d]))) + .008,
      .016, Math.min(.06, .2 * len, .42 * gaps[i])
    )
    l.R = clip(l.R, .014, .075)
    l.r = l.rr ? .88 * l.R : .68 * l.R      // at the hip, and at the foot
    l.sole = Math.max(.017, 1.05 * l.r)      // the ball it stands on
    l.y = Math.max(.66 * t, .9 * l.R, .02)
    l.out = Math.max(
      l.y + Math.tan(two ? .03 : .07) * (l.hip[1] - floor), Math.min(need, l.y + .2 * (l.hip[1] - floor))
    )
    if (two) {
      // on two legs it needs shoes: large, and round below like a rocking chair, so that it swings back by itself
      l.shoe = {a: clip(.36 * weight, .05, .17), b: clip(.24 * weight, .04, .11), c: clip(.055 * weight, .014, .03)}
      l.out = Math.max(l.out, 1.04 * l.shoe.b)
      l.y = Math.max(l.y, .6 * l.out)
      l.sole = 1.7 * l.shoe.c
    }
    // the path ends where the ball of the foot sits; what runs along the floor is the foot itself
    let k = calmed.length - 1
    while (k > 3 && calmed[k][1] < floor + Math.max(l.sole, .03)) k--
    let end = calmed[calmed.length - 1]
    let heel = [calmed[Math.min(k + 1, calmed.length - 1)][0], floor + l.sole]
    const drawn = l.toe || l.g.toe
    const toe = drawn
      ? T(drawn).filter(p => p[1] < feet[0][1] + .08)
          .reduce((m, p) => Math.abs(p[0] - heel[0]) > Math.abs(m[0] - heel[0]) ? p : m, end)
      : end
    const reach = clip(
      Math.abs(toe[0] - heel[0]) > Math.abs(end[0] - heel[0]) ? toe[0] - heel[0] : end[0] - heel[0], -.1, .1
    )
    l.reach = Math.abs(reach) > .03 ? reach : 0
    l.path = [...calmed.slice(0, k + 1), heel]
    // the knee is where the line bends most. A straight leg gets a small bend: without one it could not lift its foot
    const a = l.path[0]
    const z = heel
    const n = [-(z[1] - a[1]), z[0] - a[0]]
    const m = Math.hypot(...n) || 1
    const off = l.path.map(p => ((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]) / m)
    const at = l.path.map((_, i) => long(l.path.slice(0, i + 1)))
    const all = at.at(-1)
    let knee = -1
    off.forEach((v, i) => {
      if (at[i] > .22 * all && at[i] < .8 * all && (knee < 0 || Math.abs(v) > Math.abs(off[knee]))) knee = i
    })
    if (knee < 1) {
      l.path = even([a, z], m / 12)
      knee = 6
      return bendIt(l, 0, knee)
    }
    if (Math.abs(off[knee]) < .03 * m) {
      at.forEach((v, i) => { if (Math.abs(v - .5 * all) < Math.abs(at[knee] - .5 * all)) knee = i })
    }
    bendIt(l, off[knee], knee)
  }
  function bendIt(l, off, knee) {
    // knees go backwards, as most robots have them
    const a = l.path[0]
    const z = l.path.at(-1)
    const m = far(a, z) || 1
    const least = .09 * m
    const n = [-(z[1] - a[1]) / m, (z[0] - a[0]) / m]
    const back = n[0] < 0 ? 1 : -1
    if (Math.abs(off) < least) {
      const add = (Math.abs(off) > .025 * m ? Math.sign(off) : back) * least - off
      l.path = l.path.map((p, i) => {
        const t = i <= knee ? i / knee : (l.path.length - 1 - i) / (l.path.length - 1 - knee)
        const w = Math.sin(Math.PI / 2 * clip(t, 0, 1))
        return [p[0] + add * w * n[0], p[1] + add * w * n[1]]
      })
    }
    l.knee = knee
  }
  const sides = (l, p) => mix(l.y, l.out, clip((l.hip[1] - p[1]) / (l.hip[1] - floor - l.sole), 0, 1))
  const at3 = (l, p) => [p[0], sides(l, p), p[1]]
  for (const l of legs) {
    l.H = at3(l, l.path[0])
    l.K = at3(l, l.path[l.knee])
    l.F = at3(l, l.path.at(-1))
  }

  // ---- weight and motors
  const m = v => v * big
  const toes = l => l.F[0] + (l.reach ? Math.sign(l.reach) : 1) * .28 * l.shoe.a
  const xs = legs.flatMap(l => two ? [toes(l)] : l.reach ? [l.F[0], l.F[0] + l.reach] : [l.F[0]])
  const fore = Math.max(...xs)
  const aft = Math.min(...xs)
  const kilos = clip(.9 + 190 * trunk.volume * big ** 3, 1, 3.2)
  const legMass = .03 * kilos
  const balls = trunk.balls(5)
  const sizes = balls.map(b => b.r * b.r * b.t)
  const sum = sizes.reduce((a, v) => a + v, 0)
  const gx = balls.reduce((a, b, i) => a + b.x * sizes[i], 0) / sum
  const gz = balls.reduce((a, b, i) => a + b.z * sizes[i], 0) / sum
  // its battery lies where it helps: low, and so that the weight comes to lie between the feet
  const inX = two ? [(fore + aft) / 2, (fore + aft) / 2] : [aft + .3 * (fore - aft), fore - .3 * (fore - aft)]
  const wantX = clip(gx, ...inX)
  const share = .45
  const bx = clip((wantX - (1 - share) * gx) / share, B[0] + .03, B[2] - .03)
  const column = [0, 1].map(k => {
    const z = P.filter(p => Math.abs(p[0] - bx) < .03).map(p => p[1])
    return z.length ? Math[k ? 'max' : 'min'](...z) : gz
  })
  const bz = mix(column[0], column[1], .3)
  const trunkMass = kilos * (1 - .06 * 2 * legs.length * .5)
  const reachM = m(leg)
  const torque = clip(1.5 * kilos * G * reachM / Math.max(2, legs.length), .8, 12)
  const motor = {torque: r4(torque), speed: 10, mass: .02, size: [.03, .02, .03]}
  // the egg of a shoe out of round bars, because those are quick to calculate: the middle one lowest, the outer ones a
  // little higher
  function shoeOf({shoe: {a, b, c}, sole, K, F}, [, y, z]) {
    const x = toes({F, reach: 0, shoe: {a}}) - K[0]
    const r = .8 * c
    const bar = (side, half) => ({
      shape: 'capsule',
      from: v4([m(x - half), y + m(side), z + m(r + c * (1 - Math.sqrt(1 - (side / b) ** 2)) - sole)]),
      to: v4([m(x + half), y + m(side), z + m(r + c * (1 - Math.sqrt(1 - (side / b) ** 2)) - sole)]), radius: r4(m(r)),
      mass: .01
    })
    return [bar(0, .62 * a), bar(.68 * b, .4 * a), bar(-.68 * b, .4 * a)]
  }
  const robot = {
    name: 'creature', servo: motor, color: body.color,
    body: [
      ...balls.map((b, i) => ({
        at: v4([m(b.x), 0, m(b.z)]),
        ...b.t > 1.15 * b.r
          ? {
              shape: 'capsule', radius: r4(m(.95 * b.r)), length: r4(m(2 * Math.min(b.t - b.r, b.r))),
              rotate: [90, 0, 0]
            }
          : {shape: 'sphere', radius: r4(m(.95 * b.r))}, mass: r4(trunkMass * (1 - share) * sizes[i] / sum)
      })),
      {
        shape: 'sphere', at: v4([m(bx), 0, m(bz)]), radius: r4(m(.03)), mass: r4(trunkMass * share), ghost: true,
        name: 'battery'
      }
    ],
    limbs: legs.map(l => {
      const k = [0, 1, 2].map(i => m(l.K[i] - l.H[i]))
      const a = [0, 1, 2].map(i => m(l.F[i] - l.K[i]))
      const foot = two
        ? shoeOf(l, a)
        : l.reach
        ? {shape: 'capsule', from: v4(a), to: v4([a[0] + m(l.reach), a[1], a[2]]), radius: r4(m(l.sole)), mass: .01}
        : {shape: 'sphere', radius: r4(m(l.sole)), mass: .01}
      return {
        name: l.name, mirror: true, at: v4(l.H.map(m)), color: l.g.color,
        links: [
          {axis: 'roll', range: [-25, 25]},      // lets the foot step aside: needed to turn, and not to fall sideways
          {axis: 'pitch', to: v4(k), radius: r4(m(.7 * l.R)), range: [-55, 55], ghost: true, mass: r4(legMass * .6)},
          {
            axis: 'pitch', to: v4(a), radius: r4(m(.8 * l.r)), range: [-60, 60], mass: r4(legMass * .4),
            ...two ? {foot: foot[0], extra: foot.slice(1)} : {foot}
          }
        ]
      }
    })
  }

  const per = 3      // joints of a leg: sideways, hip, knee
  const blobQ = s.blobs.map(o => f > 0 ? T(o.P) : T(o.P).reverse())
  // how it stands before any physics is there: every part where its joint is, nothing turned
  const places = [[0, 0, 0], [0, 0, -floor]]
  const O = s.unit
  for (const l of legs) {
    for (const y of [1, -1]) { for (const q of [l.H, l.H, l.K]) places.push([q[0], y * q[1], q[2] - floor]) }
  }
  const stand = {
    xpos: Float64Array.from(places.flat().map(v => v * big)),
    xquat: Float64Array.from(places.flatMap(() => [1, 0, 0, 0])), bodies: places.length
  }
  let back = 0
  let front = 0
  let top = 0
  for (const p of [P, ...blobQ, ...s.lines.map(l => T(l.p)), s.eyes.map(e => turn(e.at))]) {
    for (const [x, z] of p) {
      back = Math.min(back, m(x - .012))
      front = Math.max(front, m(x + .012))
      top = Math.max(top, m(z + .012))
    }
  }
  for (const l of legs) {
    back = Math.min(back, m(l.F[0]))
    front = Math.max(front, m(l.F[0]))
  }
  const facts = {
    box: [back, front, top - floor * big].map(r4), legs: legs.length, feet: 2 * legs.length, pairs: legs.length,
    joints: 2 * legs.length * per, leg: r4(Math.min(...legs.map(l => l.hip[1] - floor)) / high),
    room: r4((B[1] - floor) / high), height: r4(high), length: r4(B[2] - B[0]), base: r4(fore - aft),
    stance: r4(2 * mean(legs.map(l => l.out))), weight: r4(gz - floor), body: r4(trunk.volume),
    thin: r4(mean(legs.map(l => l.R))), uneven: r4(uneven), longer: r4(longer), off: r4(clip(gx, aft, fore) - gx),
    lean: r4(wantX - (share * bx + (1 - share) * gx)), two, stick: body.stick, cut: s.cut, kilos: r4(kilos),
    torque: r4(torque), meters: big, floor: r4(floor * big)
  }
  // ---- what somebody needs who wants to sculpt it
  const index = on => on === 'body' ? -1 : on ? s.blobs.indexOf(on) : null
  const found = eyes.length
    ? eyes.map(e => ({p: turn(e.at), on: index(e.on), r: e.r, drawn: true}))
    : [face(
          P, trunk,
          s.blobs.map((o, i) => ({q: blobQ[i], b: {most: {x: middle(blobQ[i])[0], z: middle(blobQ[i])[1]}}, i})), B
        )].map(e => ({p: e.p, on: e.on === trunk ? -1 : e.at, r: e.r, drawn: false}))
  const form = {
    P, wide, floor, two, front: two && !!s.legs[0].mate, scale: big, color: body.color, eyes: found,
    legs: legs.map(l => ({
      color: l.g.color, path: l.path, knee: l.knee, y: l.path.map(p => sides(l, p)), R: l.R, r: l.r, sole: l.sole,
      reach: l.reach, shoe: l.shoe || null, toe: two ? toes(l) : l.F[0], H: l.H, K: l.K, F: l.F, ribs: !!l.rr,
      lean: l.lean || null
    })), blobs: s.blobs.map((o, i) => ({P: blobQ[i], color: o.color})),
    lines: s.lines.map(l => ({p: T(l.p), color: l.color, round: l.round, size: l.size})),
    marks: s.marks.map(k => ({
      p: T(k.p), color: k.color, round: k.round && k.enc > .0006 && k.turn < 1.5, size: k.size, enc: k.enc,
      on: index(k.on)
    }))
  }
  return {
    ok: true, robot, form, stand, facts, kinds: s.kinds,
    paper: {
      to: (x, y) => turn(O([x, y])).map(v => v * big),
      back: q => {
        const [x, z] = unturn([q[0] / big, q[1] / big])
        return [x * s.D + s.left, s.low - z * s.D]
      }, faces: f
    }, lines: {s, P, B, T, f, wide, trunk, legs, eyes, two, floor, big, per, at3, toes, turn}
  }
}

/** Where would its face be? In a head of its own, or in the part of the body that is furthest ahead and up and still
    thick enough. */
export function face(P, trunk, blobs, B) {
  const heads = blobs.filter(b => size(b.q) > .17)
    .sort((a, b) => middle(b.q)[0] + .5 * middle(b.q)[1] - middle(a.q)[0] - .5 * middle(a.q)[1])
  // at the front end of the body, or on top of it
  const at = heads.length && middle(heads[0].q)
  if (at && (at[0] > B[0] + .5 * (B[2] - B[0]) || at[1] > B[3])) {
    const {b} = heads[0]
    const r = size(heads[0].q) / 2
    const p = [b.most.x + .22 * r, b.most.z + .2 * r]
    return {p, on: b, at: heads[0].i, r: .26 * r}
  }
  let best = null
  let top = -Infinity
  const w = B[2] - B[0]
  const h = B[3] - B[1]
  for (let i = 1; i < 40; i++) {
    for (let k = 1; k < 40; k++) {
      const p = [B[0] + w * i / 40, B[1] + h * k / 40]
      if (!within(P, p)) continue
      const d = deep(P, p)
      const v = p[0] + 1.15 * p[1] + .8 * Math.min(d, .07) - (d < .032 ? 9 * (.032 - d) : 0)
      if (v > top) {
        top = v
        best = {p, d}
      }
    }
  }
  return {p: best.p, on: trunk, r: clip(.45 * best.d, .022, .042)}
}
