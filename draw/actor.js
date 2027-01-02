/* A creature with a body in the physics: it walks by its gait, can be steered, pushed and hit, falls, and gets up
   again.  (MIT)

   const a = createActor(engine, live, puppet); a.stand(x, y, yaw); a.step(seconds, [forward, 0, turn, go]);
   a.pose(seconds)
   x and y are metres of the physics. What one sees is WORLD times as large. */
import {Walker} from '../engine.js'
import {WORLD} from './rig.js'
import {clamp, lerp, slerp, qmul, qabout, yawOf, ease} from './math.js'

const TICK = .02
export function createActor(engine, live, puppet) {
  const w = new Walker(engine.mj, live)
  const nb = w.data.xpos.length / 3
  const A = {pos: new Float64Array(3 * nb), quat: new Float64Array(4 * nb)}
  const B = {pos: new Float64Array(3 * nb), quat: new Float64Array(4 * nb)}
  const P = {pos: new Float64Array(3 * nb), quat: new Float64Array(4 * nb)}
  const nj = live.qpos.length
  const me = {
    puppet, walker: w, live, mood: 'calm', fallen: 0, x: 0, y: 0, z: 0, yaw: 0, way: 0, rising: 0, time: 0, squash: 0,
    speed: 0, vx: 0, vy: 0, look: null, home: [0, 0]
  }
  let rest = 0
  let sv = 0
  let vz = 0
  let lastZ = null
  let from = null
  let to = null
  let fright = 0
  const keep = o => {
    o.pos.set(w.xpos)
    o.quat.set(w.xquat)
  }
  const both = () => {
    keep(B)
    A.pos.set(B.pos)
    A.quat.set(B.quat)
  }
  const read = () => {
    const q = w.qpos
    me.x = q[0]
    me.y = q[1]
    me.z = q[2]
    me.yaw = yawOf([q[3], q[4], q[5], q[6]])
    me.way = Math.hypot(me.x - me.home[0], me.y - me.home[1])
  }
  const upright = (x, y, yaw) => {
    const q = Array.from(live.qpos)
    const r = qmul(qabout([0, 0, 1], yaw), q.slice(3, 7))
    q[0] = x
    q[1] = y
    for (let i = 0; i < 4; i++) q[3 + i] = r[i]
    return q
  }
  me.stand = (x = 0, y = 0, yaw = 0) => {
    w.reset(x, y)
    w.data.qpos.set(upright(x, y, yaw))
    engine.mj.mj_forward(w.model, w.data)
    w.ref = yaw
    w.stick = [0, 0, 0, 0]
    me.fallen = me.rising = me.time = rest = sv = me.squash = fright = 0
    me.vx = me.vy = 0
    lastZ = null
    me.home = [x, y]
    both()
    read()
    me.yaw = yaw
    puppet.fresh()
  }
  me.gait = g => w.setGait(g)
  /** Takes over the pose of another one of its kind, at another place. */
  me.adopt = (q, x, y, yaw) => {
    const p = Array.from(q)
    const r = qmul(qabout([0, 0, 1], yaw), p.slice(3, 7))
    p[0] = x
    p[1] = y
    for (let i = 0; i < 4; i++) p[3 + i] = r[i]
    w.data.qpos.set(p.slice(0, nj))
    w.data.qvel.fill(0)
    engine.mj.mj_forward(w.model, w.data)
    both()
    read()
    puppet.fresh()
  }
  me.step = (dt, want = [1, 0, 0, 1]) => {
    if (me.rising) return rise(dt)
    rest += dt
    let n = 0
    while (rest >= TICK && n++ < 12) {
      rest -= TICK
      A.pos.set(B.pos)
      A.quat.set(B.quat)
      w.step(want)
      keep(B)
      me.time += TICK
    }
    if (n > 12) rest = 0
    const x = me.x
    const y = me.y
    read()
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 3)
      me.speed = lerp(me.speed, Math.hypot(me.x - x, me.y - y) / dt, .1)
      me.vx = lerp(me.vx, (me.x - x) / dt, k)
      me.vy = lerp(me.vy, (me.y - y) / dt, k)
    }
    me.fallen = w.down ? me.fallen + dt : 0
  }
  /** From wherever it lies back onto its feet, with a hop. */
  me.getUp = (seconds = .62) => {
    if (me.rising) return
    me.fallen = 0
    from = Array.from(w.qpos)
    to = upright(from[0], from[1], yawOf(from.slice(3, 7)))
    me.rising = 1e-6
    me.riseIn = seconds
  }
  function rise(dt) {
    me.rising += dt / me.riseIn
    const t = clamp(me.rising)
    const e = ease(t)
    const q = w.data.qpos
    const r = slerp(from.slice(3, 7), to.slice(3, 7), e)
    for (let i = 7; i < nj; i++) q[i] = lerp(from[i], to[i], e)
    q[0] = to[0]
    q[1] = to[1]
    q[2] = lerp(from[2], to[2], e) + .5 * live.height * Math.sin(Math.PI * Math.min(1, t * 1.04)) * (t < .96 ? 1 : 0)
    for (let i = 0; i < 4; i++) q[3 + i] = r[i]
    w.data.qvel.fill(0)
    engine.mj.mj_forward(w.model, w.data)
    both()
    read()
    if (t >= 1) {
      me.rising = 0
      me.fallen = 0
      w.t = 0
      w.stick = [0, 0, 0, 0]
      w.ref = me.yaw
      rest = 0
      sv = -2.4
    }
  }
  me.scare = (s = .8) => { fright = s }
  /** One picture. o goes to the puppet: look (a place in the units one sees), lift, mood. */
  me.pose = (dt, o = {}) => {
    const t = me.rising ? 1 : clamp(rest / TICK)
    for (let i = 0; i < P.pos.length; i++) P.pos[i] = lerp(A.pos[i], B.pos[i], t)
    for (let b = 0; b < nb; b++) {
      let d = 0
      for (let k = 0; k < 4; k++) d += A.quat[4 * b + k] * B.quat[4 * b + k]
      const s = d < 0 ? -1 : 1
      let l = 0
      for (let k = 0; k < 4; k++) {
        const v = P.quat[4 * b + k] = lerp(A.quat[4 * b + k], s * B.quat[4 * b + k], t)
        l += v * v
      }
      l = Math.sqrt(l) || 1
      for (let k = 0; k < 4; k++) P.quat[4 * b + k] /= l
    }
    // clay gives way: it gets flatter when it lands and longer when it leaps
    const z = P.pos[5] + (o.lift || 0) / WORLD
    const v = lastZ === null || !dt ? vz : (z - lastZ) / dt
    if (lastZ !== null && dt) {
      sv -= clamp((v - vz) * .9, -3, 3)
      vz = v
    }
    lastZ = z
    const h = Math.min(dt, .033)
    const k = 2 * Math.PI * 4.6
    for (let i = 0; i < 2; i++) {
      sv += (-k * k * me.squash - .42 * k * sv) * h / 2
      me.squash += sv * h / 2
    }
    me.squash = clamp(me.squash, -.3, .22)
    const q = [P.quat[4], P.quat[5], P.quat[6], P.quat[7]]
    const up = 1 - 2 * (q[1] * q[1] + q[2] * q[2])
    fright = Math.max(0, fright - dt)
    me.mood = o.mood
      || (fright > 0
        ? 'scared'
        : me.rising ? 'glad' : me.fallen > .35 ? 'dizzy' : up < .8 || me.fallen ? 'scared' : o.calm || 'calm')
    puppet.pose(P, {
      dt, level: o.level ?? 1, squash: me.squash + (o.squash || 0), lift: o.lift || 0, look: o.look ?? null,
      mood: me.mood, stir: o.stir ?? 1
    })
    return me
  }
  me.pos = P.pos
  me.turns = P.quat
  me.body = b => [P.pos[3 * b] * WORLD, P.pos[3 * b + 1] * WORLD, P.pos[3 * b + 2] * WORLD]
  me.delete = () => w.delete()
  // ---- balls
  let next = 0
  const balls = me.balls = live.balls.map(b => ({b, r: live.ball, left: 0, hit: false}))
  const m = w.model
  /** A ball that flies to where the creature will be. from: a place in metres. */
  me.throwBall = from => {
    const o = balls[next++ % balls.length]
    if (!o) return null
    const j = m.body_jntadr[o.b]
    const qa = m.jnt_qposadr[j]
    const va = m.jnt_dofadr[j]
    const q = w.data.qpos
    const v = w.data.qvel
    const far = Math.hypot(from[0] - q[0], from[1] - q[1])
    const T = clamp(far / 3.4, .28, .5)
    const aim = [q[0] + v[0] * T, q[1] + v[1] * T, q[2] + .12 * live.height]
    q.set([...from, 1, 0, 0, 0], qa)
    v.set([(aim[0] - from[0]) / T, (aim[1] - from[1]) / T, (aim[2] - from[2]) / T + 9.81 * T / 2, 0, 0, 0], va)
    o.left = 7
    o.hit = false
    o.born = me.time
    for (const S of [A, B]) {
      S.pos.set(from, 3 * o.b)
      S.quat.set([1, 0, 0, 0], 4 * o.b)
    }
    return o
  }
  me.tidyBalls = dt => {
    for (const o of balls) {
      if (o.left > 0) {
        o.left -= dt
        if (o.left <= 0) {
          const j = m.body_jntadr[o.b]
          const qa = m.jnt_qposadr[j]
          w.data.qpos.set([-50, 3 * o.b, live.ball, 1, 0, 0, 0], qa)
          w.data.qvel.fill(0, m.jnt_dofadr[j], m.jnt_dofadr[j] + 6)
        }
      }
    }
  }
  me.stand()
  return me
}
