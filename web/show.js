/* What there is to see besides driving: a robot as drawn, one that stands on its own servos in the physics engine, and a heat of candidates side by side.
   Each has frame(dt) -> {actors, things, aim, far, span}.  (MIT) */
import {Walker, EXAM} from './engine.js'
import {TR, pose, poses, shape, ring, clip} from './scene.js'
import {TICK} from './drive.js'

const ORANGE = [1, .463, .165]

/** How far a robot reaches to each side of its path. */
export function reach(facts) {
  let r = .02
  for (const g of facts.geoms) r = Math.max(r, Math.abs(facts.bodies.xpos[3 * g.b + 1]) + Math.max(...g.s) * .5)
  return r
}

/** Standing as drawn. */
export function standing(parts, facts) {
  const nb = facts.bodies.xpos.length / 3, M = pose(poses(facts.bodies.xpos, facts.bodies.xquat, nb), nb)
  return {frame: () => ({actors: [{parts, M}], aim: [M[1][12], M[1][13], facts.height * .62], far: 3.1 * facts.size})}
}

const UP = 1.1, HAND = .8      // seconds: to straighten the legs again, for a hand to put it back

/** The robot on its own servos in the physics engine, told to stand still. Weak servos let it sink, so you see it before you read it.
    from: another one of these that stood or lay here before; the new robot starts in its pose and with its strength, so that a moving slider does not make it jump. */
export function resting(mj, parts, facts, calm, from) {
  const nb = facts.bodies.xpos.length / 3, {live} = facts, w = new Walker(mj, {...live, xml: still(live.xml), balls: []}), k = w.model, d = w.data, {nu} = k, F = k.geom_friction, was = F.slice(), mass = k.body_mass.slice(), root = live.root ?? 1, high = live.qpos[2], names = live.names
  const inertia = k.body_inertia.slice(), motor = {force: k.actuator_forcerange.slice(), gain: k.actuator_gainprm.slice(), bias: k.actuator_biasprm.slice()}, ng = motor.gain.length / nu, nbias = motor.bias.length / nu, home = live.qadr.map(a => live.qpos[a])
  let A = poses(w.xpos, w.xquat, nb), B = A, acc = 0, t = 0, asked = false, load = 1, more = 0, strength = 1, low = 0, bent = 0, slick = false, tired = 0
  let way = null, step_ = null, hand = null      // {q, t}: from these angles to the standing pose. {t}: it tries to walk. {q, t}: somebody lifts it
  const sunk = () => w.qpos[2] < EXAM.held * high, ease = u => { u = clip(u, 0, 1); return u * u * (3 - 2 * u) }, legs = strides(k, d, facts)
  /** Where the servos are told to go. After a rest on the floor they get there slowly, as a sketch with a soft start does: at once would throw it on its back. */
  const aims = () => { const u = way ? ease(way.t / UP) : 1; return home.map((v, j) => (way ? way.q[j] + (v - way.q[j]) * u : v) + (step_ ? legs(j, step_.t) : 0)) }
  const step = () => {
    if (hand) {                               // it cannot get up alone: along the shortest way, in a small arc
      const u = ease((hand.t += TICK) / HAND), q = hand.q.map((v, i) => i < 3 ? v + ([0, 0, high][i] - v) * u : v)
      let s = 0; for (let i = 3; i < 7; i++) s += q[i] * live.qpos[i]
      for (let i = 3; i < q.length; i++) q[i] = q[i] * (1 - u) + (i < 7 && s < 0 ? -1 : 1) * live.qpos[i] * u
      const l = Math.hypot(...q.slice(3, 7)); for (let i = 3; i < 7; i++) q[i] /= l
      q[2] += .12 * high * Math.sin(Math.PI * u); d.qpos.set(q); d.qvel.fill(0); mj.mj_forward(k, d)
      if (hand.t >= HAND) { hand = null; low = 0 }
    } else {
      if (tired && !sunk()) { tired = Math.min(.9, tired + .16 * TICK); weaken(); t = Math.min(t, 6) }
      d.ctrl.set(aims()); for (let i = 0; i < w.nsub; i++) mj.mj_step(k, d)
      if (way && (way.t += TICK) >= UP) way = null
      if (step_ && ((step_.t += TICK) > 1.6 || sunk())) step_ = null
    }
    t += TICK; low = sunk() ? low + TICK : 0; bent = way || w.qpos[2] > .88 * high ? 0 : bent + TICK
  }
  const weigh = () => {                       // more: kilograms in the trunk on top of the model; load: the exam's "heavier than drawn"
    const now = Math.max(.02 * mass[root], mass[root] + more), q = now / mass[root]
    k.body_mass.set(mass.map((v, b) => load * (b === root ? now : v))); k.body_inertia.set(inertia.map((v, i) => load * (Math.floor(i / 3) === root ? q * v : v)))
  }
  const weaken = () => { const strong = strength * (1 - tired); for (let j = 0; j < nu; j++) { k.actuator_gainprm[j * ng] = motor.gain[j * ng] * strong; k.actuator_biasprm[j * nbias + 1] = motor.bias[j * nbias + 1] * strong; for (const i of [2 * j, 2 * j + 1]) k.actuator_forcerange[i] = motor.force[i] * strong } }
  const floor = () => { for (let i = 0; i < F.length; i += 3) F[i] = slick ? EXAM.no_grip : was[i] }
  const begin = () => { weigh(); w.reset(); t = acc = low = bent = 0; way = step_ = hand = null; A = B = poses(w.xpos, w.xquat, nb) }
  const settle = () => { if (calm) { for (let i = 0; i < 4 / TICK; i++) step(); A = B = poses(w.xpos, w.xquat, nb) } }      // for people who asked for less motion: only how it ends
  const angles = () => Array.from(live.qadr, a => d.qpos[a]), slowly = () => { way = {q: angles(), t: 0} }
  if (from?.pose.length === w.qpos.length) {  // the same joints: keep the pose, at the height that fits the new legs
    const q = from.pose; strength = from.strength ?? 1; weaken(); w.qpos.set(q); w.qpos[2] = q[2] * high / from.high; mj.mj_forward(k, d); slowly(); A = B = poses(w.xpos, w.xquat, nb)
  }
  return {
    get sunk() { return sunk() }, get age() { return t }, get low() { return low }, get pose() { return Array.from(w.qpos) }, get strength() { return strength }, get busy() { return !!(way || hand) }, high,
    /** Seconds that it has not been quite up, after it had time to get up by itself. */
    get bent() { return bent }, helped: false,
    /** Its middle of mass. */
    get middle() { const c = d.subtree_com; return [c[3 * root], c[3 * root + 1], c[3 * root + 2]] },
    /** How much heavier than drawn it is shown: 0, .1 or .2. */
    get extra() { return +(load - 1).toFixed(2) }, get slick() { return slick }, get tired() { return !!tired },
    /** Change it while it stands there: kilograms more or less in the trunk, and what is left of the servos' strength. When strength comes back, it gets up by itself. */
    tune(o) {
      if (o.more !== undefined) more = o.more
      if (o.strength !== undefined) { if (o.strength > strength + .02) { slowly(); this.helped = false } strength = o.strength }
      if (sunk() && !way) slowly()
      load = 1; slick = false; tired = 0; floor(); weigh(); weaken(); asked = false; t = Math.min(t, 2); settle()
    },
    /** It tries to walk: one pair of feet after the other goes up. For a supply that breaks down when the servos ask for more. */
    walk() { step_ = {t: 0}; t = Math.min(t, 2) },
    /** Put it back on its feet, as a hand would. */
    lift() { if (hand) return; asked = slick = false; load = 1; tired = 0; floor(); weigh(); weaken(); way = step_ = null; hand = {q: Array.from(d.qpos), t: 0}; t = 0; settle() },
    /** The exam says that it sinks. Some hold it just as drawn, but not every copy of them on every floor: find the smallest change, within the exam's, that
        brings this one down, and show that. slips: it sinks only where the floor has no grip. */
    fail(slips) {
      if (asked) return
      asked = true; way = hand = null
      if (sunk()) return                      // it lies there already
      search: for (slick of slips ? [true] : [false, true]) for (load of [1, 1 + EXAM.mass / 2, 1 + EXAM.mass]) { floor(); begin(); while (t < 4 && !sunk()) step(); if (sunk()) break search }
      if (!sunk()) { load = 1; slick = false; floor(); tired = .01 }      // they hold it, but only until they are too hot: then they get weaker and weaker
      begin(); settle()
    },
    /** Where a joint is, for a label. */
    spot(name) { const j = k.actuator_trnid[2 * names.indexOf(name)], x = d.xanchor; return [x[3 * j], x[3 * j + 1], x[3 * j + 2]] },
    /** Along one leg: its joints from the hip down and its foot. foot: index in facts.feet. */
    leg(foot) { const {b} = facts.feet[foot], L = chain(k, b).map(j => [0, 1, 2].map(i => d.xanchor[3 * j + i])), M = pose(A, nb, B, clip(acc / TICK, 0, 1))[b], q = legs.at[foot]; return [...L, [0, 1, 2].map(i => M[i] * q[0] + M[4 + i] * q[1] + M[8 + i] * q[2] + M[12 + i])] },
    /** Matrix of the trunk as it is drawn, for what lies on it. */
    get trunk() { return pose(A, nb, B, clip(acc / TICK, 0, 1))[root] },
    /** A nudge with a finger. */
    push(x, y) { w.push(x, y); t = Math.min(t, 6) },
    frame(dt) {
      acc += Math.min(dt, .06)
      while (acc >= TICK) { acc -= TICK; A = B; if (t < 12) { step(); B = poses(w.xpos, w.xquat, nb) } }      // by then nothing moves any more
      return {actors: [{parts, M: pose(A, nb, B, clip(acc / TICK, 0, 1))}], aim: [0, 0, facts.height * .62], far: 3.1 * facts.size}
    },
    end() { w.delete() },
  }
}
/** The joints between the trunk and this body, the hip first. */
const chain = (k, b) => { const o = []; for (; b > 0; b = k.body_parentid[b]) for (let j = 0; j < k.njnt; j++) if (k.jnt_bodyid[j] === b && k.jnt_type[j] === 3) o.unshift(j); return o }
/** Steps on the spot for any robot that stands in its pose now: (joint, seconds) -> what to add to its angle. Every second foot goes up, then the others. */
function strides(k, d, facts) {
  const nu = k.nu, order = [...new Set(facts.feet.map(f => +f.at[0].toFixed(3)))].sort((a, b) => b - a), long = .16 * Math.max(...facts.feet.map(f => { const [j] = chain(k, f.b); return j === undefined ? 0 : d.xanchor[3 * j + 2] - f.at[2] })), add = Array.from({length: nu}, () => [0, 0]), joint = Array.from({length: nu}, (_, j) => k.actuator_trnid[2 * j])
  const at = facts.feet.map(f => {
    const J = chain(k, f.b), cols = J.map(j => { const a = [0, 1, 2].map(i => d.xaxis[3 * j + i]), r = [0, 1, 2].map(i => f.at[i] - d.xanchor[3 * j + i]); return [a[1] * r[2] - a[2] * r[1], a[2] * r[0] - a[0] * r[2], a[0] * r[1] - a[1] * r[0]] })
    // straight up with as little turning as possible: least squares, by a few steps of descent
    const q = J.map(() => 0), err = () => [0, 1, 2].map(i => (i === 2 ? long : 0) - cols.reduce((s, c, j) => s + c[i] * q[j], 0)), size = cols.reduce((s, c) => s + c[0] ** 2 + c[1] ** 2 + c[2] ** 2, 1e-9)
    for (let n = 0; n < 400; n++) { const e = err(); cols.forEach((c, j) => { q[j] += (c[0] * e[0] + c[1] * e[1] + c[2] * e[2]) / size }) }
    const team = (order.indexOf(+f.at[0].toFixed(3)) + (f.at[1] > 0)) % 2; J.forEach((j, i) => { const m = joint.indexOf(j); if (m >= 0) add[m][team] += clip(q[i], -.7, .7) })
    const b = f.b, X = facts.bodies, M = TR([0, 1, 2].map(i => X.xpos[3 * b + i]), [0, 1, 2, 3].map(i => X.xquat[4 * b + i])), v = f.at.map((x, i) => x - M[12 + i])
    return [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[4] * v[0] + M[5] * v[1] + M[6] * v[2], M[8] * v[0] + M[9] * v[1] + M[10] * v[2]]      // the foot, seen from its own link
  })
  return Object.assign((j, t) => { const x = t * 2.6, team = Math.floor(x) % 2; return add[j][team] * Math.sin(Math.PI * (x % 1)) }, {at})
}

const still = xml => xml.replace(/^ *<body name="ball\d+" pos="-50 .*<\/body>\n/gm, '')      // nobody throws balls here

/** Several gaits next to each other, the best one in the middle and in full color. start(list) begins a heat; each entry: {gait, name, world, push}. */
export function heats(mj, scene, parts, facts, live, places) {
  const nb = facts.bodies.xpos.length / 3, lane = 2 * reach(facts) + .5 * facts.size, xml = still(live.xml), W = Array.from({length: places}, () => new Walker(mj, {...live, xml, balls: []}))
  const y = i => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * lane, m = W[0].model, was = {friction: m.geom_friction.slice(), mass: m.body_mass.slice(), force: m.actuator_forcerange.slice(), gain: m.actuator_gainprm.slice(), bias: m.actuator_biasprm.slice()}
  const mark = scene.vao(ring(.95, 1), 'ring'), R = Math.max(reach(facts), .5 * facts.size) * 1.02
  let run = [], acc = 0, t = 0
  const world = (w, o = {}) => {              // the same model on another floor, heavier, or with weak motors
    const {model: k} = w, F = k.geom_friction, G = k.actuator_gainprm, B = k.actuator_biasprm, C = k.actuator_forcerange, s = o.motor ?? 1, ng = G.length / k.nu, nbias = B.length / k.nu
    for (let i = 0; i < F.length; i += 3) F[i] = o.grip ?? was.friction[i]
    k.body_mass.set(was.mass.map(v => v * (o.weight ?? 1)))
    for (let j = 0; j < k.nu; j++) { G[j * ng] = was.gain[j * ng] * s; B[j * nbias + 1] = was.bias[j * nbias + 1] * s; C[2 * j] = was.force[2 * j] * s; C[2 * j + 1] = was.force[2 * j + 1] * s }
  }
  const self = {
    places, get time() { return t }, get running() { return run.length > 0 },
    start(list) {
      t = acc = 0
      run = list.slice(0, places).map((c, i) => {
        const w = W[i]
        world(w, c.world); w.setGait({drive: null, ...c.gait}); w.reset(0, y(i))
        const p = poses(w.xpos, w.xquat, nb)
        return {...c, w, A: p, B: p, down: 0, pale: i ? .62 : 0}
      })
    },
    step() {
      for (const r of run) {
        if (r.push && Math.abs(t - r.push[0]) < TICK / 2) r.w.push(r.push[1], r.push[2])
        r.w.step([1, 0, 0, r.down ? 0 : 1]); r.A = r.B; r.B = poses(r.w.xpos, r.w.xquat, nb)
        if (!r.down && r.w.down) r.down = t || TICK
      }
      t += TICK
    },
    frame(dt) {
      acc += Math.min(dt, .06)
      while (acc >= TICK) { acc -= TICK; self.step() }
      const u = clip(acc / TICK, 0, 1)
      for (const r of run) { r.M = pose(r.A, nb, r.B, u); if (r.down) r.pale += (.86 - r.pale) * .05 }
      const xs = run.map(r => r.M[1][12]), best = xs[0] ?? 0, wide = lane * (run.length - 1), far_ = 1.5 * facts.size, low = Math.max(best - far_, Math.min(...xs, best)), high = Math.min(best + far_, Math.max(...xs, best)), v = scene.view, el = Math.sin(scene.cam.el), things = []
      if (run.length) { const a = run[0].M[1]; things.push({flat: true, mesh: mark, c: ORANGE, M: new Float32Array([R, 0, 0, 0, 0, R, 0, 0, 0, 0, 1, 0, a[12], a[13], .0015, 1])}) }
      return {actors: run.map(r => ({parts, M: r.M, pale: r.pale})), things, aim: [(low + high) / 2, 0, facts.height * .5], far: Math.max(1.2 * (wide * el + 1.7 * facts.size), (high - low + 1.75 * facts.size + .3 * wide) * 1.12 * (v ? v.H / v.W : 1)) / .619, run}
    },
    end() { for (const w of W) w.delete() },
  }
  return self
}

/** What the exam changes, one robot per change. */
export const TESTS = (gait, h) => [{name: 'as drawn'}, {name: 'slippery floor', world: {grip: .5}}, {name: '20% heavier', world: {weight: 1.2}}, {name: 'weak motors', world: {motor: .7}}, {name: 'shoved', push: [1.5, 0, .3]}].map(t => ({...t, gait}))
