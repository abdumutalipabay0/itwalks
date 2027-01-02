/* A creature of clay that moves: the physics says where its body and its legs are, everything else follows from that:
   tail and ears swing late, feet stand flat, eyes look around and blink.  (MIT)

   const p = createPuppet(rig, {mesh, paint})
   p.pose({pos, quat}, {dt, look, mood, lift, squash, ...})      pos, quat: of all bodies as MuJoCo lists them (metres)
   draw(puppets) -> things for clay.frame */
import {place, mul, qabout, qmul, norm, cross, dot, clamp, lerp, turnv} from './math.js'
import {WORLD} from './rig.js'
import {color} from './clay.js'

const IDENT = place([0, 0, 0])
const Z = [0, 0, 1]
const Y = [0, 1, 0]
const X = [1, 0, 0]
const at = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14]]
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Turned about a point: m afterwards. */
const about = (p, q, m) => mul(mul(place(p, q), place([-p[0], -p[1], -p[2]])), m)
/** The shortest turn from one direction to another, at most `most` radians of it. */
function between(a, b, most = 9) {
  const c = cross(a, b)
  const s = Math.hypot(...c)
  const d = dot(a, b)
  const w = Math.atan2(s, d)
  return s < 1e-6 ? [1, 0, 0, 0] : qabout(c, Math.min(w, most))
}

/** What a face can say: how far the lids are open, how large the middle of the eye is, which mouth. */
export const MOODS = {
  calm: {open: .62, pupil: .58, face: 0}, glad: {open: .8, pupil: .66, face: 0},
  scared: {open: 1.3, pupil: .36, face: 2}, dizzy: {open: .9, pupil: .34, face: 1},
  bored: {open: .14, pupil: .54, face: 1}, proud: {open: .4, pupil: .6, face: 0},
  curious: {open: 1, pupil: .68, face: 0}
}

export function createPuppet(rig, {mesh, paint, seed = 0, pale = 0} = {}) {
  const lids = rig.eyes.map(e => color(e.lid))
  const beads = rig.beads.map(b => color(b.color))
  const loose = rig.bones.map(b => b.kind === 'loose' ? {p: null, v: [0, 0, 0]} : null)
  const back = rig.bones.map(b => place(b.rest.map(v => -v)))
  const me = {
    rig, mesh, paint, seed, pale, M: [], eyes: [], open: .6, pupil: .58, face: 0, look: [.86, 0, .04], out: IDENT,
    tint: [1, 1, 1], hidden: false, at: [0, 0, 0]
  }
  let blink = 1 + seed * 1.7 % 3
  let shut = 0
  let glance = 0
  let aim = [.8, 0, 0]
  let clock = 0
  const fresh = () => { for (const l of loose) if (l) l.p = null }
  /** o: dt; mood: one of MOODS; look: a place in the world of the physics, or null = ahead and around; lift: so much
      higher; squash: below 0 flatter, above 0 longer; still: no springs; drawn: 1 = its legs are turned as on the paper
      */
  me.pose = ({pos, quat}, {
    dt = 1 / 60, mood = 'calm', look = null, lift = 0, squash = 0, still = false, stir = 1, level = 1, drawn = 0
  } = {}) => {
    const M = me.M
    const B = rig.bones
    const U = WORLD
    clock += dt
    const root = [pos[3] * U, pos[4] * U, pos[5] * U + lift]
    const press = squash
      ? mul(
          place([root[0], root[1], 0]),
          mul(
            place([0, 0, 0], [1, 0, 0, 0], [1 - .5 * squash, 1 - .5 * squash, 1 + squash]),
            place([-root[0], -root[1], 0])
          )
        )
      : null
    me.at = root
    for (let i = 0; i < B.length; i++) {
      const b = B[i]
      let m
      if (b.kind === 'body') {
        const j = b.b
        m = mul(
          place([pos[3 * j] * U, pos[3 * j + 1] * U, pos[3 * j + 2] * U + lift], [quat[4 * j], quat[4 * j + 1],
            quat[4 * j + 2], quat[4 * j + 3]]), back[i]
        )
        if (press) m = mul(press, m)
        // somebody drew both legs of a pair: each stands a little off from that of the physics, and in the air it is
        // turned as it was drawn
        if (b.lean) {
          const {trunk, dx, turn, hip} = b.lean
          const T = M[trunk]
          if (drawn) m = mul(m, mul(place(hip, qabout(Y, turn * drawn)), place(hip.map(v => -v))))
          for (const k of [0, 1, 2]) m[12 + k] += T[k] * dx
        }
      } else if (b.kind === 'foot') {
        m = M[b.up]
        if (!b.stiff && level) {
          const o = at(m, b.rest)
          const up = m[10]
          const low = 1 - .6 * ss(.03, .14, o[2] - (b.rest[2] - rig.floor))
          const w = level * ss(.3, .75, up) * low
          if (w > .01) {
            const z = norm([m[8], m[9], m[10]])
            const q = between(z, Z)
            m = about(o, q.map((v, k) => k ? v * w : v * w + 1 - w).map((v, k, a) => v / Math.hypot(...a)), m)
          }
        }
      } else {
        const P = M[b.up]
        const o = at(P, b.rest)
        const t = at(P, b.tip)
        const l = loose[i]
        const rest = [t[0] - o[0], t[1] - o[1], t[2] - o[2]]
        const n = Math.hypot(...rest) || 1e-6
        if (still || !l.p || Math.hypot(l.p[0] - t[0], l.p[1] - t[1], l.p[2] - t[2]) > 4 * n + .2) {
          l.p = t
          l.v = [0, 0, 0]
          l.o = o
          m = P
        } else {
          const w = 2 * Math.PI * b.soft
          const k = w * w
          const c = 2 * b.calm * w
          const steps = Math.max(1, Math.ceil(dt * 150))
          const h = dt / steps
          const from = l.t || t
          for (let s = 1; s <= steps; s++) {
            const f = s / steps
            for (let j = 0; j < 3; j++) {
              const T = from[j] + (t[j] - from[j]) * f
              l.v[j] += (k * (T - l.p[j]) - c * (l.v[j])) * h
              l.p[j] += l.v[j] * h
            }
          }
          const way = [l.p[0] - o[0], l.p[1] - o[1], l.p[2] - o[2]]
          const a = rest.map(v => v / n)
          const q = between(a, norm(way), b.most)
          const e = turnv(q, rest)
          const r = Math.hypot(way[0] - e[0], way[1] - e[1], way[2] - e[2])
          if (r > .6 * n) {
            const g = .6 * n / r
            l.p = [0, 1, 2].map(j => o[j] + e[j] + (way[j] - e[j]) * g)
          }
          m = about(o, q, P)
        }
        l.t = t
      }
      M[i] = m
    }
    // ---- the face
    const F = MOODS[mood] || MOODS.calm
    const quick = 1 - Math.exp(-dt * 14)
    blink -= dt
    if (blink < 0) {
      shut = .15
      blink = 1.6 + 3.4 * ((Math.sin(clock * 91.7 + me.seed * 13) + 1) / 2)
    }
    shut = Math.max(0, shut - dt)
    me.open += (F.open - me.open) * quick
    me.pupil += (F.pupil - me.pupil) * quick
    me.face = F.face
    const lid = shut > 0 && mood !== 'scared' ? lerp(me.open, -.75, Math.sin(Math.PI * clamp(shut / .15))) : me.open
    // nobody looks at one place for long
    glance -= dt
    if (glance < 0) {
      glance = .5 + 1.9 * ((Math.sin(clock * 57.3 + me.seed * 7) + 1) / 2)
      const a = Math.sin(clock * 33.1 + me.seed)
      const c = Math.sin(clock * 71.9 + me.seed * 3)
      aim = [.8, .42 * a * stir, .3 * c * stir]
    }
    me.eyes = rig.eyes.map((e, i) => {
      const m = M[e.bone]
      const o = at(m, e.at)
      let d
      if (look) {
        const w = norm([look[0] - o[0], look[1] - o[1], look[2] - o[2]])
        d = [m[0] * w[0] + m[1] * w[1] + m[2] * w[2], m[4] * w[0] + m[5] * w[1] + m[6] * w[2],
          m[8] * w[0] + m[9] * w[1] + m[10] * w[2]]
      } else if (mood === 'dizzy') {
        const a = clock * 9 * (i % 2 ? -1 : 1) + i
        d = [.72, .6 * e.side + .5 * Math.cos(a), .5 * Math.sin(a)]
      } else {
        d = [aim[0], .52 * e.side + aim[1], aim[2]]
      }
      const out = e.side ? [.58, .8 * e.side, .06] : [.35, d[1] < 0 ? -.9 : .9, .05]
      d = norm(d)
      // an eye cannot look into its own head
      const k = dot(d, norm(out))
      if (k < .62) {
        const t = clamp((.62 - k) / 1.2, 0, 1)
        d = norm(d.map((v, j) => lerp(v, out[j], .25 + .75 * t)))
      }
      const was = me.eyes[i]?.d || d
      const n = norm(was.map((v, j) => lerp(v, d[j], 1 - Math.exp(-dt * 20))))
      return {d: n, m, e, lid}
    })
    return me
  }
  me.fresh = fresh
  me.things = () => {
    const A = me.out
    const ball = []
    const cover = []
    const nose = []
    me.eyes.forEach(({d, m, e, lid}, i) => {
      const yaw = Math.atan2(d[1], d[0])
      const pit = -Math.asin(clamp(d[2], -1, 1))
      const W = mul(A, mul(m, place(e.at)))
      const side = qabout(Z, e.side ? e.side * .5 : Math.sign(d[1] || -1) * .9)
      ball.push({
        bones: [mul(W, place([0, 0, 0], qmul(qabout(Z, yaw), qabout(Y, pit)), e.r))], color: WHITE, kind: 1,
        pupil: me.pupil
      })
      cover.push({
        bones: [mul(W, place([0, 0, 0], qmul(side, qabout(Y, -lid)), e.r))], color: lids[i], pale: me.pale, grain: .05,
        seed: me.seed
      })
    })
    rig.beads.forEach((b, i) => nose.push({
      bones: [mul(A, mul(me.M[b.bone], place(b.at, [1, 0, 0, 0], [b.r, b.r * 1.12, b.r * .92])))], color: beads[i],
      rough: .36, gloss: 2.2, grain: .04
    }))
    return {
      body: {bones: me.M.map(m => mul(A, m)), color: me.tint, pale: me.pale, face: me.face, seed: me.seed, grain: 1.5},
      ball, cover, nose
    }
  }
  return me
}
const WHITE = color('#fffaf0')

/** Many creatures -> few calls: everything of the same kind goes together. */
export function draw(list) {
  const by = new Map()
  const ball = []
  const cover = []
  const nose = []
  for (const p of list) {
    if (p.hidden) continue
    const t = p.things()
    const k = p.mesh + p.paint
    if (!by.has(k)) by.set(k, {mesh: p.mesh, paint: p.paint, paintBox: p.rig.paint.box, prints: p.rig.prints, of: []})
    by.get(k).of.push(t.body)
    ball.push(...t.ball)
    cover.push(...t.cover)
    nose.push(...t.nose)
  }
  return [...by.values(), {mesh: 'ball', of: ball}, {mesh: 'lid', of: cover}, {mesh: 'lump', of: nose}]
}

/** What was drawn inside the lines, and a mouth, on canvases for clay.paint: calm, worried, frightened. */
export function faces({box: [x0, z0, w, h], mouth, marks}, px = 768) {
  return [0, 1, 2].map(k => {
    const c = document.createElement('canvas')
    const s = px / Math.max(w, h)
    c.width = Math.max(4, Math.round(w * s / 4) * 4)
    c.height = Math.max(4, Math.round(h * s / 4) * 4)
    const g = c.getContext('2d')
    const sx = c.width / w
    const sz = c.height / h
    g.setTransform(sx, 0, 0, sz, -x0 * sx, -z0 * sz)
    g.lineCap = g.lineJoin = 'round'
    const path = (p, closed) => {
      g.beginPath()
      p.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q))
      if (closed) g.closePath()
    }
    for (const m of marks) {
      const c = m.same ? deeper(m.color) : m.color
      g.fillStyle = g.strokeStyle = c
      if (m.round) {
        path(m.p, true)
        g.fill()
        g.lineWidth = .012
        g.stroke()
      } else if (m.size < .012) {
        g.beginPath()
        g.arc(m.p[0][0], m.p[0][1], .0115, 0, 7)
        g.fill()
      } else {
        path(m.p)
        g.lineWidth = .0165
        g.stroke()
      }
    }
    if (mouth) {
      const {at: [x, z], s} = mouth
      g.strokeStyle = g.fillStyle = '#3d1410'
      g.lineWidth = .0092
      g.beginPath()
      if (k === 0) {
        g.moveTo(x - .046 * s, z + .012 * s)
        g.quadraticCurveTo(x, z - .032 * s, x + .046 * s, z + .014 * s)
        g.stroke()
      } else if (k === 1) {
        g.moveTo(x - .04 * s, z - .008 * s)
        g.bezierCurveTo(x - .014 * s, z + .016 * s, x + .01 * s, z - .018 * s, x + .04 * s, z + .004 * s)
        g.stroke()
      } else {
        g.ellipse(x + .006, z - .002, .019 * s, .025 * s, 0, 0, 7)
        g.fill()
      }
    }
    return c
  })
}
export const deeper = h =>
  '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * .58).toString(16).padStart(2, '0')).join('')
export {at, about, between, X, Y, Z, IDENT}
