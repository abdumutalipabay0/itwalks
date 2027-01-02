/* Strokes on paper -> a creature: a robot that engine.js can teach to walk, and a skin that shows it as it was drawn, only round.  (MIT)

   shape(strokes, {size, detail}) -> {ok: true, robot, skin, form, stand, facts, kinds, paper}, or {ok: false, why, kinds}: say(why) in explain.js has the words. Never throws.
     strokes   [{points: [[x, y], ...], color: '#rrggbb'}], in the order they were drawn, y downwards, any unit
     robot     robot.json: meters, x forward, y left, z up. A leg is a limb with `mirror`, so every stroke becomes two legs
     skin      [{b, a, c, p, q, kind, on}]: b = number of the body it hangs on, counted as engine.build and scene.js do (1 is the trunk), a = triangles (x y z, nx ny nz per corner) in the frame of
               that body, c = color [r, g, b] from 0 to 1, kind = body, line (the pencil line around it), leg, foot, extra (tail, ears, horns), mark, eye, pupil, glint. scene.parts(skin) takes it as it is
               It is made when somebody asks for it: the page itself takes `form` to sculpt with (rig.js)
     form      the same creature as lines and sizes, before anything became triangles; 1 is the longer side of the drawing, the middle of the body is 0, 0, x forward, z up
     stand     {xpos, xquat, bodies}: the standing pose as MuJoCo would list it, to show the creature before the physics is loaded
     facts     what explain.js needs: lengths as shares of the drawing, and box: [back, front, top] in meters with tail, horns and all, on the floor below the trunk: for the camera
     options   size: meters of the longer side (.6). detail: 1, or less for copies that nobody looks at closely: .4 has half the triangles
     paper     {to(x, y) -> [X, Z] in meters in the frame of the standing trunk, back([X, Z]) -> [x, y], faces: 1 | -1}. -1: it looks to the left on the paper, so look at it from its left side (+y), otherwise from -y
     kinds     what each stroke became: body, leg, head, line, mark, eye, dust */
import {ball, cap, from, patch, puff, tube} from './puff.js'
import {box, calm, clip, deep, even, far, long, mix, nearest, within} from './flat.js'
import {mean, middle, size, sort} from './read.js'

export const SIZE = .6                         // m: the longer side of a drawing. About a cat
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), r4 = v => Math.round(v * 1e4) / 1e4, v4 = a => a.map(r4)
const PAPER = [1, .99, .965], BLACK = [.13, .12, .11]
/** The crayon as an area, and as a line on top of it. */
const fill = h => blend(rgb(h), PAPER, .16), dark = h => blend(rgb(h), BLACK, .55)
const G = 9.81

export function shape(strokes, o = {}) {
  const s = sort(strokes)
  if (!s.ok) return {ok: false, why: s.why, kinds: s.kinds}
  try { return build(s, o) } catch (e) { return {ok: false, why: 'muddle', kinds: s.kinds, error: String(e?.stack || e)} }
}

/** A first look at an unfinished drawing, as sort() read it: which way it looks and where its eyes are, in the units of the strokes. null without a body. */
export function glance(s) {
  if (!s.body) return null
  const o = {eyes: [], blobs: [], lines: [], legs: [], ...s}, f = facing(o), [cx, cz] = middle(o.body.P), T = p => { const q = p.map(([x, z]) => [f * (x - cx), z - cz]); return f > 0 ? q : q.reverse() }, P = T(o.body.P), out = ([x, z]) => [x * s.D + s.left, s.low - z * s.D]
  const eyes = o.eyes.length ? o.eyes.map(e => ({at: out(e.at), r: e.r * s.D, drawn: true})) : [face(P, null, o.blobs.map(b => { const q = T(b.P), [x, z] = middle(q); return {q, b: {most: {x, z}}} }), box(P))].map(e => ({at: out([f * e.p[0] + cx, e.p[1] + cz]), r: e.r * s.D, drawn: false}))
  return {faces: f, eyes, out}
}

/** Which way does it look? Many small hints, +: to the right. */
function facing({body, legs, lines, blobs, eyes}) {
  const b = box(body.P), c = (b[0] + b[2]) / 2, half = (b[2] - b[0]) / 2 || 1, side = x => clip((x - c) / half, -1, 1)
  let v = 0
  for (const e of eyes) { const d = e.look ? (e.look[0] - e.at[0]) / e.r : 0; v += 2.5 * side(e.at[0]) / eyes.length + (Math.abs(d) > .12 ? 6 * Math.sign(d) / eyes.length : 0) }      // where it looks is where it goes
  for (const o of blobs) { const m = middle(o.P); v += 2.5 * side(m[0]) * (m[1] > b[1] + .3 * (b[3] - b[1]) ? 1 : .2) }
  const top = body.P.filter(p => p[1] > b[3] - .2 * (b[3] - b[1]))      // a long neck
  v += 1.5 * side(mean(top.map(p => p[0]))) * clip((b[3] - b[1]) / (b[2] - b[0]), .2, 1)
  for (const g of legs) if (g.toe) { const d = g.toe.at(-1)[0] - g.low[0]; if (Math.abs(d) > .02) v += Math.sign(d) * 1.2 }      // feet point ahead
  for (const l of lines) {
    const [a, z] = nearest(body.P, l.p[0])[0] < nearest(body.P, l.p.at(-1))[0] ? [l.p[0], l.p.at(-1)] : [l.p.at(-1), l.p[0]], k = side(a[0])
    if (Math.abs(k) < .5) continue
    v += l.len < .16 && a[1] > b[1] + .5 * (b[3] - b[1]) ? .8 * k : Math.abs(z[0] - c) > Math.abs(a[0] - c) + .03 ? -.9 * k : 0      // ears and horns are short; what leads away from the end is a tail
  }
  return v < 0 ? -1 : 1
}

function build(s, o) {
  const {size: big = SIZE, detail = 1} = o
  const {body, eyes} = s, two = s.legs.length === 1, f = facing(s)
  const cells = Math.round(34 * Math.sqrt(detail)), every = Math.max(1, Math.round(1 / Math.sqrt(detail))), N = n => Math.max(5, Math.round(n * Math.sqrt(detail)))      // how many edges a round thing has
  // ---- stand it up: turn the paper until the feet are level, then the floor is a line
  const lows = s.legs.map(g => g.low), mx = mean(lows.map(p => p[0])), mz = mean(lows.map(p => p[1])), xx = lows.reduce((a, p) => a + (p[0] - mx) ** 2, 0), slope = xx > .008 ? lows.reduce((a, p) => a + (p[0] - mx) * (p[1] - mz), 0) / xx : 0
  const tilt = clip(Math.atan(slope), -.2, .2), C = Math.cos(tilt), S = Math.sin(tilt), [cx, cz] = middle(body.P), turn = ([x, z]) => [f * (C * (x - cx) + S * (z - cz)), C * (z - cz) - S * (x - cx)], T = p => p.map(turn)
  const unturn = ([X, Z]) => { const a = f * X; return [C * a - S * Z + cx, S * a + C * Z + cz] }
  const P = f > 0 ? T(body.P) : T(body.P).reverse(), B = box(P), feet = s.legs.map(g => turn(g.low)), uneven = Math.max(...feet.map(p => p[1])) - Math.min(...feet.map(p => p[1]))
  let floor = Math.min(...feet.map(p => p[1]))
  const room = B[1] - floor, longer = clip(.05 - room, 0, .12)      // the belly needs a little air below it
  floor -= longer
  const high = B[3] - floor                      // its height

  const plump = puff(P, {wide: .9, cells: 34})
  // ---- legs
  const legs = s.legs.map((g, i) => {
    const q = T(g.p), w = q.map(p => deep(P, p)), r = g.r
    let e = 0; w.forEach((v, k) => { if (v > 0) e = k })
    // the hip sits a little inside. A leg that begins beside the body is led to it
    let a = e
    while (a > 0 && w[a] < .045 && w[a - 1] > 0) a--
    let p = q.slice(a), rr = r?.slice(a)
    if (w[a] <= .012) { const [, n] = nearest(P, p[0]), m = middle(P), l = far(n, m) || 1, k = .03 / l; p = [[mix(n[0], m[0], k), mix(n[1], m[1], k)], ...p]; rr = rr && [rr[0], ...rr] }
    const hip = p[0], end = p.at(-1), k = (hip[1] - floor) / Math.max(hip[1] - end[1], .03)
    p = p.map(([x, z]) => [x, hip[1] + (z - hip[1]) * k])
    return {g, p, rr, hip, i, k}
  }).sort((a, b) => b.hip[0] - a.hip[0])         // front legs first
  legs.forEach((l, i) => { l.name = 'leg' + i })
  // feet that stand closer together than it is tall fall over at the first step: spread them
  const ends = legs.map(l => l.p.at(-1)[0]), tall = plump.most.z - floor, base0 = Math.max(...ends) - Math.min(...ends), lack = two ? 0 : clip(.62 * tall - base0, 0, .3)
  if (lack > .01) legs.forEach((l, i) => { const mid = (Math.max(...ends) + Math.min(...ends)) / 2, t = base0 > .01 ? (ends[i] - mid) / base0 : (legs.length - 1) / 2 === i ? 0 : .5 - i / (legs.length - 1), [, hz] = l.hip, z1 = l.p.at(-1)[1]; l.p = l.p.map(([x, z]) => [x + lack * t * clip((hz - z) / (hz - z1), 0, 1), z]) })
  const gaps = legs.map((l, i) => Math.min(...legs.map((o, k) => k === i ? 9 : Math.max(far(o.hip, l.hip), .6 * Math.abs(o.p.at(-1)[0] - l.p.at(-1)[0]))))), lengths = legs.map(l => long(l.p)), leg = Math.max(...lengths)
  // how wide it stands: a tall one needs its feet further apart
  const weight = mix(floor, plump.most.z, 1) - floor, need = two ? .2 * weight : clip(.24 * weight, .05, .17), thick = legs.map(l => Math.max(...[0, .03, .06, .1].map(d => plump.at(l.hip[0], l.hip[1] + d)))), wide = .9 * clip(need / (.72 * mean(thick) + .02), .85, 1.9)
  const trunk = Math.abs(wide - .9) > .02 ? puff(P, {wide, cells: 34}) : plump
  for (const [i, l] of legs.entries()) {
    const t = thick[i] * wide / .9, len = lengths[i], calmed = calm(even(l.p, .012), 3)
    l.R = clip(l.rr ? .92 * mean(l.rr) : .3 * Math.max(...[0, .04, .08].map(d => deep(P, [l.hip[0], l.hip[1] + d]))) + .008, .016, Math.min(.06, .2 * len, .42 * gaps[i]))
    l.R = clip(l.R, .014, .075); l.r = l.rr ? .88 * l.R : .68 * l.R                   // at the hip, and at the foot
    l.sole = Math.max(.017, 1.05 * l.r)                                               // the ball it stands on
    l.y = Math.max(.66 * t, .9 * l.R, .02); l.out = Math.max(l.y + Math.tan(two ? .03 : .07) * (l.hip[1] - floor), Math.min(need, l.y + .2 * (l.hip[1] - floor)))
    if (two) {                                 // on two legs it needs shoes: large, and round below like a rocking chair, so that it swings back by itself
      l.shoe = {a: clip(.36 * weight, .05, .17), b: clip(.24 * weight, .04, .11), c: clip(.055 * weight, .014, .03)}
      l.out = Math.max(l.out, 1.04 * l.shoe.b); l.y = Math.max(l.y, .6 * l.out); l.sole = 1.7 * l.shoe.c
    }
    // the path ends where the ball of the foot sits; what runs along the floor is the foot itself
    let k = calmed.length - 1
    while (k > 3 && calmed[k][1] < floor + Math.max(l.sole, .03)) k--
    let end = calmed[calmed.length - 1], heel = [calmed[Math.min(k + 1, calmed.length - 1)][0], floor + l.sole]
    const toe = l.g.toe ? T(l.g.toe).filter(p => p[1] < feet[0][1] + .08).reduce((m, p) => Math.abs(p[0] - heel[0]) > Math.abs(m[0] - heel[0]) ? p : m, end) : end, reach = clip(Math.abs(toe[0] - heel[0]) > Math.abs(end[0] - heel[0]) ? toe[0] - heel[0] : end[0] - heel[0], -.1, .1)
    l.reach = Math.abs(reach) > .03 ? reach : 0
    l.path = [...calmed.slice(0, k + 1), heel]
    // the knee is where the line bends most. A straight leg gets a small bend: without one it could not lift its foot
    const a = l.path[0], z = heel, n = [-(z[1] - a[1]), z[0] - a[0]], m = Math.hypot(...n) || 1, off = l.path.map(p => ((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]) / m)
    const at = l.path.map((_, i) => long(l.path.slice(0, i + 1))), all = at.at(-1)
    let knee = -1
    off.forEach((v, i) => { if (at[i] > .22 * all && at[i] < .8 * all && (knee < 0 || Math.abs(v) > Math.abs(off[knee]))) knee = i })
    if (knee < 1) { l.path = even([a, z], m / 12); knee = 6; return bendIt(l, 0, knee) }
    if (Math.abs(off[knee]) < .03 * m) at.forEach((v, i) => { if (Math.abs(v - .5 * all) < Math.abs(at[knee] - .5 * all)) knee = i })
    bendIt(l, off[knee], knee)
  }
  function bendIt(l, off, knee) {
    const a = l.path[0], z = l.path.at(-1), m = far(a, z) || 1, least = .09 * m, n = [-(z[1] - a[1]) / m, (z[0] - a[0]) / m], back = n[0] < 0 ? 1 : -1      // knees go backwards, as most robots have them
    if (Math.abs(off) < least) { const add = (Math.abs(off) > .025 * m ? Math.sign(off) : back) * least - off; l.path = l.path.map((p, i) => { const t = i <= knee ? i / knee : (l.path.length - 1 - i) / (l.path.length - 1 - knee), w = Math.sin(Math.PI / 2 * clip(t, 0, 1)); return [p[0] + add * w * n[0], p[1] + add * w * n[1]] }) }
    l.knee = knee
  }
  const sides = (l, p) => mix(l.y, l.out, clip((l.hip[1] - p[1]) / (l.hip[1] - floor - l.sole), 0, 1)), at3 = (l, p) => [p[0], sides(l, p), p[1]]
  for (const l of legs) { l.H = at3(l, l.path[0]); l.K = at3(l, l.path[l.knee]); l.F = at3(l, l.path.at(-1)) }

  // ---- weight and motors
  const m = v => v * big, toes = l => l.F[0] + (l.reach ? Math.sign(l.reach) : 1) * .28 * l.shoe.a, xs = legs.flatMap(l => two ? [toes(l)] : l.reach ? [l.F[0], l.F[0] + l.reach] : [l.F[0]]), fore = Math.max(...xs), aft = Math.min(...xs), kilos = clip(.9 + 190 * trunk.volume * big ** 3, 1, 3.2), legMass = .03 * kilos
  const balls = trunk.balls(5), sizes = balls.map(b => b.r * b.r * b.t), sum = sizes.reduce((a, v) => a + v, 0), gx = balls.reduce((a, b, i) => a + b.x * sizes[i], 0) / sum, gz = balls.reduce((a, b, i) => a + b.z * sizes[i], 0) / sum
  // its battery lies where it helps: low, and so that the weight comes to lie between the feet
  const inX = two ? [(fore + aft) / 2, (fore + aft) / 2] : [aft + .3 * (fore - aft), fore - .3 * (fore - aft)], wantX = clip(gx, ...inX), share = .45, bx = clip((wantX - (1 - share) * gx) / share, B[0] + .03, B[2] - .03), column = [0, 1].map(k => { const z = P.filter(p => Math.abs(p[0] - bx) < .03).map(p => p[1]); return z.length ? Math[k ? 'max' : 'min'](...z) : gz }), bz = mix(column[0], column[1], .3)
  const trunkMass = kilos * (1 - .06 * 2 * legs.length * .5), reachM = m(leg), torque = clip(1.5 * kilos * G * reachM / Math.max(2, legs.length), .8, 12), motor = {torque: r4(torque), speed: 10, mass: .02, size: [.03, .02, .03]}
  // the egg of a shoe out of round bars, because those are quick to calculate: the middle one lowest, the outer ones a little higher
  function shoeOf({shoe: {a, b, c}, sole, K, F}, [, y, z]) {
    const x = toes({F, reach: 0, shoe: {a}}) - K[0], r = .8 * c, bar = (side, half) => ({shape: 'capsule', from: v4([m(x - half), y + m(side), z + m(r + c * (1 - Math.sqrt(1 - (side / b) ** 2)) - sole)]), to: v4([m(x + half), y + m(side), z + m(r + c * (1 - Math.sqrt(1 - (side / b) ** 2)) - sole)]), radius: r4(m(r)), mass: .01})
    return [bar(0, .62 * a), bar(.68 * b, .4 * a), bar(-.68 * b, .4 * a)]
  }
  const robot = {name: 'creature', servo: motor, color: body.color,
    body: [...balls.map((b, i) => ({at: v4([m(b.x), 0, m(b.z)]), ...b.t > 1.15 * b.r ? {shape: 'capsule', radius: r4(m(.95 * b.r)), length: r4(m(2 * Math.min(b.t - b.r, b.r))), rotate: [90, 0, 0]} : {shape: 'sphere', radius: r4(m(.95 * b.r))}, mass: r4(trunkMass * (1 - share) * sizes[i] / sum)})),
      {shape: 'sphere', at: v4([m(bx), 0, m(bz)]), radius: r4(m(.03)), mass: r4(trunkMass * share), ghost: true, name: 'battery'}],
    limbs: legs.map(l => {
      const k = [0, 1, 2].map(i => m(l.K[i] - l.H[i])), a = [0, 1, 2].map(i => m(l.F[i] - l.K[i])), foot = two ? shoeOf(l, a) : l.reach ? {shape: 'capsule', from: v4(a), to: v4([a[0] + m(l.reach), a[1], a[2]]), radius: r4(m(l.sole)), mass: .01} : {shape: 'sphere', radius: r4(m(l.sole)), mass: .01}
      return {name: l.name, mirror: true, at: v4(l.H.map(m)), color: l.g.color, links: [
        {axis: 'roll', range: [-25, 25]},      // lets the foot step aside: needed to turn, and not to fall sideways
        {axis: 'pitch', to: v4(k), radius: r4(m(.7 * l.R)), range: [-55, 55], ghost: true, mass: r4(legMass * .6)},
        {axis: 'pitch', to: v4(a), radius: r4(m(.8 * l.r)), range: [-60, 60], mass: r4(legMass * .4), ...two ? {foot: foot[0], extra: foot.slice(1)} : {foot}}]}
    })}

  const per = 3                                  // joints of a leg: sideways, hip, knee
  const blobQ = s.blobs.map(o => f > 0 ? T(o.P) : T(o.P).reverse())
  // how it stands before any physics is there: every part where its joint is, nothing turned
  const places = [[0, 0, 0], [0, 0, -floor]], O = s.unit
  for (const l of legs) for (const y of [1, -1]) for (const q of [l.H, l.H, l.K]) places.push([q[0], y * q[1], q[2] - floor])
  const stand = {xpos: Float64Array.from(places.flat().map(v => v * big)), xquat: Float64Array.from(places.flatMap(() => [1, 0, 0, 0])), bodies: places.length}
  let back = 0, front = 0, top = 0
  for (const p of [P, ...blobQ, ...s.lines.map(l => T(l.p)), s.eyes.map(e => turn(e.at))]) for (const [x, z] of p) { back = Math.min(back, m(x - .012)); front = Math.max(front, m(x + .012)); top = Math.max(top, m(z + .012)) }
  for (const l of legs) { back = Math.min(back, m(l.F[0])); front = Math.max(front, m(l.F[0])) }
  const facts = {box: [back, front, top - floor * big].map(r4), legs: legs.length, feet: 2 * legs.length, pairs: legs.length, joints: 2 * legs.length * per, leg: r4(Math.min(...legs.map(l => l.hip[1] - floor)) / high), room: r4((B[1] - floor) / high), height: r4(high), length: r4(B[2] - B[0]), base: r4(fore - aft), stance: r4(2 * mean(legs.map(l => l.out))), weight: r4(gz - floor), body: r4(trunk.volume), thin: r4(mean(legs.map(l => l.R))), uneven: r4(uneven), longer: r4(longer),
    off: r4(clip(gx, aft, fore) - gx), lean: r4(wantX - (share * bx + (1 - share) * gx)), two, stick: body.stick, cut: s.cut, kilos: r4(kilos), torque: r4(torque), meters: big, floor: r4(floor * big)}
  // ---- what somebody needs who wants to sculpt it
  const index = on => on === 'body' ? -1 : on ? s.blobs.indexOf(on) : null, found = eyes.length ? eyes.map(e => ({p: turn(e.at), on: index(e.on), r: e.r, drawn: true})) : [face(P, trunk, s.blobs.map((o, i) => ({q: blobQ[i], b: {most: {x: middle(blobQ[i])[0], z: middle(blobQ[i])[1]}}, i})), B)].map(e => ({p: e.p, on: e.on === trunk ? -1 : e.at, r: e.r, drawn: false}))
  const form = {P, wide, floor, two, scale: big, color: body.color, eyes: found,
    legs: legs.map(l => ({color: l.g.color, path: l.path, knee: l.knee, y: l.path.map(p => sides(l, p)), R: l.R, r: l.r, sole: l.sole, reach: l.reach, shoe: l.shoe || null, toe: two ? toes(l) : l.F[0], H: l.H, K: l.K, F: l.F, ribs: !!l.rr})),
    blobs: s.blobs.map((o, i) => ({P: blobQ[i], color: o.color})), lines: s.lines.map(l => ({p: T(l.p), color: l.color, round: l.round, size: l.size})), marks: s.marks.map(k => ({p: T(k.p), color: k.color, round: k.round && k.enc > .0006 && k.turn < 1.5, size: k.size, enc: k.enc, on: index(k.on)}))}
  return {ok: true, robot, get skin() { return drawSkin() }, form, stand, facts, kinds: s.kinds, paper: {to: (x, y) => turn(O([x, y])).map(v => v * big), back: q => { const [x, z] = unturn([q[0] / big, q[1] / big]); return [x * s.D + s.left, s.low - z * s.D] }, faces: f}}

  // ---- what one sees, as triangles
  function drawSkin() {
  const skin = [], put = (on, b, kind, c, a, o) => { if (a.length) skin.push({on, b, kind, c: c.map(v => Math.round(v * 1e3) / 1e3), a: scaled(from(a, o || [0, 0, 0]), big), p: [0, 0, 0], q: [1, 0, 0, 0]}) }
  const pen = .0062, flat = (p, y = 0) => p.map(([x, z]) => [x, y, z]), base = (kind, c, a) => put('base', 1, kind, c, a), line = (p, c, r = pen) => base('line', c, tube(flat(p), p.map((_, i) => r * (1 + .16 * Math.sin(i * .37) + .1 * Math.sin(i * 1.13))), {sides: N(6), closed: true, every}))
  base('body', fill(body.color), (cells === 34 ? trunk : puff(P, {wide, cells})).triangles());      // the robot is the same with any detail
   line(even(P, .014, true), dark(body.color))
  const blobs = s.blobs.map(o => { const q = f > 0 ? T(o.P) : T(o.P).reverse(), b = puff(q, {wide: .9, cells: clip(Math.round(cells * size(q) / size(P) * 1.3), 14, 30)}); base('body', fill(o.color), b.triangles()); line(even(q, .012, true), dark(o.color)); return {o, q, b} })
  const surface = on => on === 'body' ? trunk : blobs.find(b => b.o === on)?.b || trunk
  for (const l of s.lines) {
    let q = calm(even(T(l.p), .014), 2)
    if (l.round && l.size < .09) { base('extra', l.color === body.color ? dark(l.color) : rgb(l.color), ball([...flat([middle(q)])[0]], [l.size * .52, l.size * .52, l.size * .52], {sides: N(14)})); continue }      // a nose
    if (q.length < 2) { base('extra', rgb(l.color), ball([...flat(q)[0]], [.014, .014, .014], {sides: 10})); continue }
    if (nearest(P, q[0])[0] > nearest(P, q.at(-1))[0] && !within(P, q[0])) q.reverse()
    // what hangs down in front are arms: two of them. Everything else stays in the middle
    const arm = q[0][0] > mix(B[0], B[2], .45) && q.at(-1)[1] < q[0][1] - .02 && q.at(-1)[0] < B[2] + .12 && long(q) < .35, y = arm ? .8 * Math.max(...q.slice(0, 4).map(p => trunk.at(...p))) : 0
    for (const side of arm ? [1, -1] : [1]) base('extra', rgb(l.color), tube(q.map(([x, z], i) => [x, side * y * (1 + .25 * i / q.length), z]), q.map((_, i) => mix(.0145, .0095, i / (q.length - 1))), {sides: N(8), every}))
  }
  for (const k of s.marks) {
    const on = surface(k.on), q = calm(even(T(k.p), Math.min(.012, k.size / 7), k.round), 1, k.round), c = k.color === (k.on === 'body' ? body : k.on).color ? dark(k.color) : rgb(k.color)
    if (k.round && k.enc > .0006) { base('mark', k.color === body.color ? blend(fill(k.color), BLACK, .22) : rgb(k.color), patch(q, on, clip(.18 * k.size, .004, .03))); for (const y of [1, -1]) base('line', dark(k.color), tube(q.map(([x, z]) => [x, y * (on.at(x, z) + .001), z]), q.map(() => .0045), {sides: N(6), closed: true, every})) } else if (q.length < 3) for (const y of [1, -1]) base('mark', c, ball([q[0][0], y * on.at(...q[0]), q[0][1]], [.01, .006, .01], {sides: 10}))
    else for (const y of [1, -1]) base('mark', c, tube(q.map(([x, z]) => [x, y * (on.at(x, z) + .0015), z]), q.map(() => .0055), {sides: N(6), every}))
  }
  // ---- eyes: where they were drawn, or where a face would be
  const see = (o, r, n) => {                  // a white ball and where it looks: ahead, and to the side that it sits on
    const look = [n[0] + .55, n[1], n[2] + .05], ll = Math.hypot(...look), d = look.map(v => v / ll)
base('pupil', [.09, .08, .08], cap(o, 1.025 * r, d, .56, N(24))); base('glint', [1, 1, 1], cap(o, 1.05 * r, [d[0] + .22, d[1], d[2] + .3], .15, N(12)))
  }, white = (o, r) => base('eye', [.99, .985, .96], ball(o, [r, r, r], {sides: N(24)}))
  for (const e of eyes.length ? eyes.map(e => ({p: turn(e.at), on: e.on && surface(e.on), r: e.r})) : [face(P, trunk, blobs, B)]) {
    const r = clip(e.r, .019, .065)
    if (!e.on) { const o = [e.p[0], 0, e.p[1]]; white(o, r); for (const y of [1, -1]) see(o, r, [0, y, 0]); continue }      // on a stalk: one ball that looks to both sides
    const n = e.on.normal(...e.p), up = e.on.at(...e.p)
    for (const y of [1, -1]) { const m = [n[0], y * n[1], n[2]], o = [e.p[0] - .1 * r * m[0], y * up - .1 * r * m[1], e.p[1] - .1 * r * m[2]]; white(o, r); see(o, r, m) }
  }
  legs.forEach((l, i) => {
    const c = fill(l.g.color), up3 = l.path.slice(0, l.knee + 1), low3 = l.path.slice(l.knee), all = l.path.length - 1, rad = k => l.rr ? mix(l.R, l.r, k / all) : mix(l.R, l.r, Math.sqrt(k / all))
    for (const [side, y] of [['L', 1], ['R', -1]]) {
      const P3 = p => { const q = at3(l, p); return [q[0], y * q[1], q[2]] }, b = 2 + (2 * i + (y < 0 ? 1 : 0)) * per + per - 2, hip = [l.H[0], y * l.H[1], l.H[2]], knee = [l.K[0], y * l.K[1], l.K[2]], foot = [l.F[0], y * l.F[1], l.F[2]], w = Math.max(l.sole, 1.12 * l.r)
      put(`${l.name}${per - 2}_${side}`, b, 'leg', c, tube(up3.map(P3), up3.map((_, k) => rad(k)), {sides: N(12), every}), hip)
      put(`${l.name}${per - 1}_${side}`, b + 1, 'leg', c, tube(low3.map(P3), low3.map((_, k) => rad(k + l.knee)), {sides: N(12), every}), knee)
      if (two) { put(`${l.name}${per - 1}_${side}`, b + 1, 'foot', c, ball([toes(l), foot[1], floor + 1.9 * l.shoe.c], [l.shoe.a, l.shoe.b, 1.9 * l.shoe.c], {sides: N(22)}), knee); continue }
      const toe = l.reach || .9 * w, len = Math.abs(toe) / 2 + w
      put(`${l.name}${per - 1}_${side}`, b + 1, 'foot', c, ball([foot[0] + toe / 2, foot[1], foot[2] + .02 * w], [len, 1.2 * w, 1.0 * w], {sides: N(16)}), knee)
    }
  })
  return skin
  }
}
function scaled(a, k) { for (let i = 0; i < a.length; i += 6) { a[i] *= k; a[i + 1] *= k; a[i + 2] *= k } return a }

/** Where would its face be? In a head of its own, or in the part of the body that is furthest ahead and up and still thick enough. */
function face(P, trunk, blobs, B) {
  const heads = blobs.filter(b => size(b.q) > .17).sort((a, b) => middle(b.q)[0] + .5 * middle(b.q)[1] - middle(a.q)[0] - .5 * middle(a.q)[1])
  if (heads.length && middle(heads[0].q)[0] > B[0] + .5 * (B[2] - B[0])) { const {b} = heads[0], r = size(heads[0].q) / 2, p = [b.most.x + .22 * r, b.most.z + .2 * r]; return {p, on: b, at: heads[0].i, r: .26 * r} }
  let best = null, top = -Infinity
  const w = B[2] - B[0], h = B[3] - B[1]
  for (let i = 1; i < 40; i++) for (let k = 1; k < 40; k++) { const p = [B[0] + w * i / 40, B[1] + h * k / 40]; if (!within(P, p)) continue; const d = deep(P, p), v = 1.0 * p[0] + 1.15 * p[1] + .8 * Math.min(d, .07) - (d < .032 ? 9 * (.032 - d) : 0); if (v > top) { top = v; best = {p, d} } }
  return {p: best.p, on: trunk, r: clip(.45 * best.d, .022, .042)}
}
