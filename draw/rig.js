/* A creature as lines and sizes (shape.js, `form`) -> what it is made of in clay, and the bones inside.  (MIT)

   model(form) -> {parts, rig}. parts go to sculpt() in field.js; rig is plain data, so that the worker can send it to
   the page:
     bones   [{kind, up, rest, ...}], parents first. kind 'body': moved by the physics, b is its number there; 'foot':
             sits at the end of a shin and likes to stand flat;
             'loose': has no motor, it hangs on a spring and follows late: tails, ears, hair, and the head as well. tip:
             its far end, soft: swings a second, calm: how soon it stops, most: how far it bends
     eyes    [{bone, at, r, side, lid}]; beads: round things such as a nose [{bone, at, r, color}]
     paint   what was drawn inside the lines, for the canvas that the clay is painted with (puppet.js)
   Lengths are those of the world that one sees: WORLD times a metre of the physics. */
import {balloon, egg, flap, foot, rod} from './field.js'
import {box as boxOf, clip, deep, even, far, long, mix, nearest} from './flat.js'

export const WORLD = 1.45
export const BONES = 48
const ss = (a, b, x) => {
  const t = clip((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const middle = p => {
  const b = boxOf(p)
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
}
const PEN = .0105      // so much clay lies outside of the line: half a pen

export function model(form) {
  const S = WORLD * form.scale
  const up = p => p.map(([x, z]) => [x * S, z * S])
  const P = up(form.P)
  const floor = form.floor * S
  const B = boxOf(P)
  const w = B[2] - B[0]
  const h = B[3] - B[1]
  const bones = []
  const parts = []
  const rig = {bones, eyes: [], beads: [], floor, two: form.two, color: form.color}
  const bone = o => bones.push(o) - 1
  const part = o => {
    parts.push(o)
    return o
  }
  const skin = balloon(P, form.wide, {grow: PEN})
  const trunk = bone({kind: 'body', b: 1, up: -1, rest: [0, 0, 0]})
  // ---- the body bends a little: a head that nods, and behind in a long one
  const eye0 = form.eyes.find(e => e.on === -1)
  const e0 = eye0 && [eye0.p[0] * S, eye0.p[1] * S]
  const reach = e0 ? Math.hypot(...e0) : 0
  let head = -1
  let rump = -1
  if (reach > .15) {
    head = bone({
      kind: 'loose', up: trunk, rest: [e0[0] * .5, 0, e0[1] * .5], tip: [e0[0], 0, e0[1]], soft: 5.2, calm: .3,
      most: .2
    })
  }
  if (w > 1.45 * h && w > .45) {
    rump = bone({kind: 'loose', up: trunk, rest: [-.07 * w, 0, 0], tip: [B[0], 0, 0], soft: 5.5, calm: .32, most: .16})
  }
  const hd = (x, z) => head < 0 ? 0 : ss(.4, .74, (x * e0[0] + z * e0[1]) / reach / reach)
  const rm = x => rump < 0 ? 0 : ss(-.02 * w, -.26 * w, x)
  const ofTrunk = (x, y, z) => {
    const a = hd(x, z)
    const b = (1 - a) * rm(x)
    const l = []
    if (a > .004) l.push([head, a])
    if (b > .004) l.push([rump, b])
    if (1 - a - b > .004) l.push([trunk, 1 - a - b])
    return l
  }
  const nearBone = (x, z) => hd(x, z) > .5 ? head : rm(x) > .5 ? rump : trunk
  const body = part({f: skin.f, box: skin.box, bone: ofTrunk, k: .03, color: rgb(form.color), paint: true})

  // ---- legs: thigh and shin are those of the physics, the foot is a joint of its own
  const flatFeet = form.legs.length < 6
  rig.legs = form.legs.map((l, i) => {
    const color = rgb(l.color)
    const R = clip(1.25 * l.R + .008, .027, .078) * S
    const r = clip((l.ribs ? 1 : 1.2) * l.r + .01, .024, .066) * S
    const at = k => [l.path[k][0] * S, l.y[k] * S, l.path[k][1] * S]
    const n = l.path.length - 1
    const b = 2 + 6 * i
    const mine = []
    for (const s of [0, 1]) {
      const g = s ? -1 : 1
      const v = ([x, y, z]) => [x * S, g * y * S, z * S]
      // where its clay stands off from the leg of the physics, because somebody drew both legs: see ledPair in shape.js
      const lean = l.lean && {trunk, dx: l.lean[s].dx * S, turn: l.lean[s].turn, hip: v(l.H)}
      const a = bone({kind: 'body', b: b + 3 * s + 1, up: trunk, rest: v(l.H), lean})
      const c = bone({kind: 'body', b: b + 3 * s + 2, up: a, rest: v(l.K), lean})
      mine.push([a, c, flatFeet ? bone({kind: 'foot', up: c, rest: v(l.F), stiff: form.two}) : c])
    }
    const [[a1, c1, f1], [a2, c2, f2]] = mine
    const run = (from, to, m, r0, r1, bone, bone2, on, k) => {
      let last = on
      const ks = Array.from({length: m + 1}, (_, j) => Math.round(mix(from, to, j / m)))
      for (let j = 0; j < m; j++) {
        if (ks[j + 1] > ks[j]) {
          last = part({
            ...rod(at(ks[j]), at(ks[j + 1]), mix(r0, r1, j / m), mix(r0, r1, (j + 1) / m)), bone, bone2, on: last,
            k: j ? .003 : k, color, leg: i
          })
        }
      }
      return last
    }
    const rk = mix(R, r, .62)
    const bend = (i0, i1) => {
      const a = l.path[i0]
      const z = l.path[i1]
      const m = l.path[i0 + i1 >> 1]
      return Math.abs((m[0] - a[0]) * (z[1] - a[1]) - (m[1] - a[1]) * (z[0] - a[0])) / (far(a, z) ** 2 || 1) > .035
        ? 3
        : 1
    }
    const thigh = run(0, l.knee, bend(0, l.knee), R, rk, a1, a2, body, .034)
    const shin = run(l.knee, n, bend(l.knee, n), rk, r, c1, c2, thigh, .012)
    const F = l.F.map(v => v * S)
    if (form.two) {
      const q = l.shoe
      const hz = Math.max(.036, 1.9 * q.c * S)
      part({
        ...foot([l.toe * S, F[1], floor + hz], [q.a * S + .006, q.b * S, hz], floor), bone: f1, bone2: f2, on: shin,
        k: .022, color, leg: i
      })
    } else {
      const size = [
        Math.max(.049, 1.55 * r) + .4 * Math.abs(l.reach) * S, Math.max(.036, 1.28 * r), Math.max(.029, 1.02 * r)
      ]
      part({
        ...foot([F[0] + (l.reach ? .5 * l.reach * S : .012), F[1] + .004, floor + size[2]], size, floor), bone: f1,
        bone2: f2, on: shin, k: .02, color, leg: i
      })
    }
    return mine
  })

  // ---- everything else hangs on something: on the body, or on something that hangs on it already
  const blobs = form.blobs.map(o => {
    const q = up(o.P)
    const b = boxOf(q)
    return {
      kind: 'blob', P: q, c: middle(q), size: Math.max(b[2] - b[0], b[3] - b[1]), color: o.color,
      eyed: form.eyes.some(e => e.on === form.blobs.indexOf(o))
    }
  })
  const lines = []
  const noseAt = e0 || [0, 0]
  for (const l of form.lines) {
    const p = up(l.p)
    const size = l.size * S
    if (l.round && size < .09) {
      const at = middle(p)
      rig.beads.push({at, size, color: l.color, far: far(at, noseAt)})
      continue
    }
    if (size < .012) {
      rig.beads.push({at: p[0], size: .03, color: l.color, far: 9})
      continue
    }
    lines.push({kind: 'line', p: even(p, .012), len: long(p), color: l.color, ring: l.round})
  }
  const gap = (o, q) =>
    o === 'body' ? -deep(P, q) : o.kind === 'blob' ? -deep(o.P, q) : nearest(o.p, q, false)[0] - .012
  const place = (o, q) =>
    o === 'body' ? nearest(P, q)[1] : o.kind === 'blob' ? nearest(o.P, q)[1] : nearest(o.p, q, false)[1]
  const ends = o => o.kind === 'blob' ? even(o.P, .03, true) : [o.p[0], o.p.at(-1)]
  const on = [{o: 'body', part: body, bone: nearBone}]
  const todo = [...blobs, ...lines]
  while (todo.length) {
    let best = null
    for (const o of todo) {
      for (const t of on) {
        for (const q of ends(o)) {
          const d = Math.max(-.03, gap(t.o, q)) + (o.kind === 'line' && o.ring ? .005 : 0)
          if (!best || d < best.d - 1e-6) best = {d, o, t, q}
        }
      }
    }
    const {o, t, q} = best
    const color = rgb(o.color)
    const base = t.bone(...q)
    todo.splice(todo.indexOf(o), 1)
    let root = t.part
    // a head that was drawn beside the body gets a neck. Lines bring theirs along: see joinUp in read.js
    if (best.d > .012 && (o.kind === 'blob' || o.ring)) {
      const to = place(t.o, q)
      const r = o.kind === 'blob' ? clip(.16 * o.size, .02, .034) : .014
      root = part({...rod([to[0], 0, to[1]], [q[0], 0, q[1]], r, r * .9), bone: base, on: t.part, k: .024, color})
    }
    if (o.kind === 'blob') {
      const b = balloon(o.P, o.size < .16 ? .55 : .85, {grow: PEN * .8})
      const big = o.size > .13 && (o.eyed || o.size > .2)
      const own = big && bones.length < BONES
        ? bone({
            kind: 'loose', up: base, rest: [q[0], 0, q[1]], tip: [o.c[0], 0, o.c[1]], soft: 4.2, calm: .22, most: .24
          })
        : base
      on.push({
        o, part: part({f: b.f, box: b.box, bone: own, on: root, k: .014, color, paint: true}), bone: () => own,
        skin: b, blob: o
      })
      o.bone = own
      o.skin = b
      continue
    }
    let p = o.p
    if (far(p.at(-1), q) < far(p[0], q)) p = [...p].reverse()
    const both = Math.max(...ends(o).map(e => gap(t.o, e))) < .035
    const skinOf = t.o === 'body' ? skin : t.o.skin
    // whoever was drawn from the front has both arms already
    const arm = skinOf && !o.ring && !form.front
      && (both && p.filter(v => skinOf.in(...v)).length > .6 * p.length
        || p[0][0] > mix(B[0], B[2], .45) && p.at(-1)[1] < p[0][1] - .02 && p.at(-1)[0] < B[2] + .12 && o.len < .32)
    const r0 = clip(.011 + .06 * o.len, .0135, .0235)
    const r1 = (o.len > .1 ? .68 : .82) * r0
    const m = clip(Math.ceil(o.len / .05), 2, 9)
    const free = BONES - bones.length
    const n = both ? 0 : Math.min(o.len < .09 ? 1 : o.len < .2 ? 2 : 3, arm ? free >> 1 : free)
    const at = k => p[Math.round(k / m * (p.length - 1))]
    const start = arm ? skinOf.high(...p[0]) * .9 : 0
    const side = k =>
      arm ? both ? Math.max(skinOf.high(...at(k)) * .97, .012) : start + (.05 + .03 * k / m) * ss(0, .5, k / m) : 0
    const v = (k, g) => {
      const [x, z] = at(k)
      return [x, g * side(k), z]
    }
    const chains = []
    for (const g of arm ? [1, -1] : [1]) {
      const c = []
      for (let j = 0; j < n; j++) {
        const a = Math.round(j * m / n)
        const z = Math.round((j + 1) * m / n)
        c.push(
          bone({
            kind: 'loose', up: j ? c[j - 1] : base, rest: v(a, g), tip: v(z, g),
            soft: (arm ? 2.6 : o.len < .1 ? 4.5 : 3.1) + .4 * j, calm: arm ? .16 : .13, most: o.len < .1 ? .5 : .62
          })
        )
      }
      chains.push(c)
    }
    const of = (c, k) => c.length ? c[Math.min(n - 1, Math.floor((k + .01) * n / m))] : base
    let last = root
    // it bends like rubber and not like a chain: near a joint both of its bones have a say
    const along = (x, z) => {
      let d = 9
      let s = 0
      for (let k = 0; k < m; k++) {
        const a = at(k)
        const b = at(k + 1)
        const ux = b[0] - a[0]
        const uz = b[1] - a[1]
        const t = clip(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz || 1), 0, 1)
        const e = Math.hypot(x - a[0] - t * ux, z - a[1] - t * uz)
        if (e < d) {
          d = e
          s = (k + t) / m
        }
      }
      return s
    }
    const soft = c => !c.length
      ? base
      : (x, y, z) => {
          const s = along(x, z) * n
          const j = clip(Math.round(s), 0, n)
          const w = ss(-.5, .5, s - j)
          const a = j ? c[j - 1] : base
          const b = j < n ? c[j] : c[n - 1]
          return a === b ? [[a, 1]] : [[a, 1 - w], [b, w]]
        }
    for (let k = 0; k < m; k++) {
      last = part({
        ...rod(v(k, 1), v(k + 1, 1), mix(r0, r1, k / m), mix(r0, r1, (k + 1) / m)), bone: soft(chains[0]),
        bone2: chains[1] && soft(chains[1]), on: last, k: k ? .003 : .024, color
      })
    }
    on.push({
      o: {kind: 'line', p}, part: last,
      bone: (x, z) => {
        let b = 0
        let d = 9
        for (let k = 0; k <= m; k++) {
          const e = far(at(k), [x, z])
          if (e < d) {
            d = e
            b = k
          }
        }
        return of(chains[0], Math.min(m - 1, b))
      }
    })
  }
  const holder = q => on.reduce((a, t) => {
    const d = gap(t.o, q)
    return d < a.d ? {d, t} : a
  }, {d: 9})
  for (const b of rig.beads) {
    const {t, d} = holder(b.at)
    if (d > 0) b.at = place(t.o, b.at)      // it touches what it belongs to
    b.bone = t.bone(...b.at)
    b.r = clip(.62 * b.size, .017, .045)
    b.at = [b.at[0], 0, b.at[1]]
    delete b.size
  }

  // ---- what was drawn inside: ears that flap, and everything else is painted on
  const eyes = form.eyes.map(e => ({...e, p: [e.p[0] * S, e.p[1] * S], r: e.r * S}))
  const marks = []
  const ears = []
  for (const k of form.marks) {
    const q = up(k.p)
    const b = boxOf(q)
    const c = middle(q)
    const W = b[2] - b[0]
    const T = b[3] - b[1]
    const t = k.on < 0 ? null : blobs[k.on]
    const sk = t ? t.skin : skin
    if (k.round && ears.length < 2 && T > 1.12 * W && T > .075
      && eyes.some(e => e.on === k.on && far(e.p, c) < .2 && e.p[0] > c[0] - .03)) {
      ears.push({q, b, c, t, sk, color: k.color})
    } else {
      marks.push({...k, p: q})
    }
  }
  for (const {q, b, t, sk, color} of ears) {
    const top = q.reduce((a, p) => p[1] > a[1] ? p : a)
    const low = q.reduce((a, p) => p[1] < a[1] ? p : a)
    const y1 = sk.high(top[0], top[1] - .015) + .002
    const y0 = Math.max(y1 + .03, Math.max(...q.map(p => sk.high(...p))) + .012)
    const side = z => mix(y0, y1, ss(b[1], b[3], z))
    const T = b[3] - b[1]
    const pair = [1, -1].map(g => bone({
      kind: 'loose', up: t ? t.bone : nearBone(...top), rest: [top[0], g * y1 * .9, top[1] - .01],
      tip: [low[0], g * y0, low[1]], soft: 2.9, calm: .15, most: .6, out: g
    }))
    part({
      ...flap(q, side, clip(.45 - T, .22, .42), .008), bone: pair[0], bone2: pair[1],
      on: t ? on.find(a => a.blob === t).part : body, k: .008, color: rgb(color)
    })
  }

  // ---- eyes sit deep in the clay, a pair of them wherever one was drawn; on a stalk it is a single one
  for (const e of eyes) {
    const t = e.on === null ? null : e.on < 0 ? {skin, P, color: form.color} : blobs[e.on]
    if (!t) {
      const {t: a, d} = holder(e.p)
      const bone = a.bone(...e.p)
      if (d > .01) {
        // nothing holds it: then it gets a stalk
        const to = place(a.o, e.p)
        part({
          ...rod([to[0], 0, to[1]], [e.p[0], 0, e.p[1]], .017, .014), bone, on: a.part, k: .02, color: rgb(form.color)
        })
      }
      rig.eyes.push({ bone, at: [e.p[0], 0, e.p[1]], r: clip(1.2 * e.r, .034, .06), side: 0, lid: form.color })
      continue
    }
    const d = deep(t.P, e.p)
    const r = Math.min(clip(e.drawn && e.r ? 1.15 * e.r : .040, .034, .066), Math.max(.027, d + .016))
    const y = Math.max(t.skin.high(...e.p) * .84, .86 * r)
    for (const g of [1, -1]) {
      rig.eyes.push({bone: e.on < 0 ? nearBone(...e.p) : t.bone, at: [e.p[0], g * y, e.p[1]], r, side: g, lid: t.color})
    }
  }
  rig.face = eyes[0].on === null
    ? {P, skin, e: [eyes[0].p[0], Math.min(eyes[0].p[1], B[3] - .05)]}
    : {P: eyes[0].on < 0 ? P : blobs[eyes[0].on].P, e: eyes[0].p}
  rig.paint = paintOf(
    form, rig.face, marks, [P, ...blobs.map(b => b.P)],
    form.legs.map(l => ({p: up(l.path), r: clip(1.25 * l.R + .008, .027, .078) * S}))
  )
  delete rig.face
  // a thumb was pressed into it, here and there
  rig.prints = []
  let seed = 11
  const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647
  for (let i = 0; i < 400 && rig.prints.length < 3; i++) {
    const q = [mix(B[0], B[2], rnd()), mix(B[1], B[3], rnd())]
    const r = mix(.05, .08, rnd())
    if (deep(P, q) > r * .8 && rig.prints.every(o => Math.hypot(o[0] - q[0], o[2] - q[1]) > .19)
      && eyes.every(e => far(e.p, q) > r + .05)) rig.prints.push([q[0], skin.high(...q), q[1], r])
  }
  const all = [0, 1, 2].map(k => [
    Math.min(...parts.map(p => p.box[k][0]), ...rig.eyes.map(e => e.at[k] - e.r)),
    Math.max(...parts.map(p => p.box[k][1]), ...rig.eyes.map(e => e.at[k] + e.r))
  ])
  rig.size = {back: all[0][0], front: all[0][1], side: all[1][1], low: floor, high: all[2][1]}
  return {parts, rig}
}

/** What the brush does: spots, lines and a mouth. If nobody drew a mouth it gets one where there is room. */
function paintOf(form, face, marks, shapes, legs) {
  const b = boxOf(shapes.flat())
  const box = [b[0] - .02, b[1] - .02, b[2] - b[0] + .04, b[3] - b[1] + .04]
  const [ex, ez] = face.e
  const same = k => k.on < 0 ? form.color : form.blobs[k.on].color
  const near = marks.filter(k => !k.round && k.size > .03)
  const c = k => middle(k.p)
  const own = near.find(k => {
    const [x, z] = c(k)
    return z < ez && far([x, z], [ex, ez]) < .26
  })
  let mouth = null
  if (!own) {
    let best = -9
    for (const s of [1, .8, .62, .5]) {
      for (let dx = -.06; dx < .17; dx += .015) {
        for (let dz = -.19; dz < -.055; dz += .012) {
          const m = [ex + dx, ez + dz]
          const a = [m[0] + .046 * s, m[1] + .014 * s]
          const z = [m[0] - .046 * s, m[1] + .012 * s]
          const q = [m[0], m[1] - .016 * s]
          const room = Math.min(deep(face.P, a), deep(face.P, z), deep(face.P, q))
          if (room < .016) continue
          const free = Math.min(...legs.map(l => Math.min(...[a, z, q].map(v => nearest(l.p, v, false)[0])) - l.r))
          if (free < .004 && s > .55) continue      // not below a thigh
          const v = 1.6 * s - 7 * Math.abs(dx - .045) - 9 * Math.abs(dz + .105) + 3 * Math.min(room, .04)
          if (v > best) {
            best = v
            mouth = {at: m, s}
          }
        }
      }
    }
  }
  return {
    box, mouth,
    marks: marks.map(k =>
      ({p: k.p, color: k.color, round: k.round, size: k.size * WORLD * form.scale, same: k.color === same(k)}))
  }
}
