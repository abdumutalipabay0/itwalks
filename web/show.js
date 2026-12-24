/* What there is to see besides driving: a robot that stands, one that walks in a loop without any physics, and a heat of candidates side by side.
   Each has frame(dt) -> {actors, things, aim, far, span}.  (MIT) */
import {Walker, EXAM} from './engine.js'
import {TR, mul, pose, poses, shape, ring, clip} from './scene.js'
import {TICK} from './drive.js'

const ORANGE = [.89, .34, .18]

/** How far a robot reaches to each side of its path. */
export function reach(facts) {
  let r = .02
  for (const g of facts.geoms) r = Math.max(r, Math.abs(facts.bodies.xpos[3 * g.b + 1]) + Math.max(...g.s) * .5)
  return r
}

/** Standing as drawn. */
export function standing(parts, facts) {
  const nb = facts.bodies.xpos.length / 3, M = pose(poses(facts.bodies.xpos, facts.bodies.xquat, nb), nb)
  return {frame: () => ({actors: [{parts, M}], aim: [M[1][12], M[1][13], facts.height * .62], far: 3.1 * facts.size, span: 2 * facts.size})}
}

/** The recorded loop of start.js, for ever: at its end it is moved along by one stretch and starts again. */
export function looping(parts, facts, L) {
  const nb = facts.bodies.xpos.length / 3, raw = new Int16Array(Uint8Array.from(atob(L.frames), c => c.charCodeAt(0)).buffer), step = nb * 7
  const F = Array.from({length: L.n}, (_, i) => Float64Array.from(raw.subarray(i * step, (i + 1) * step), (v, j) => j % 7 < 3 ? v * L.scale : v / 32000))
  let t = 0, G = TR([0, 0, 0], [1, 0, 0, 0])
  const next = TR([L.dx, L.dy, 0], [Math.cos(L.turn / 2), 0, 0, Math.sin(L.turn / 2)])
  return {frame(dt) {
    t += dt / L.seconds
    while (t >= 1) { t--; G = mul(G, next); if (Math.hypot(G[12], G[13]) > 500) G[12] = G[13] = 0 }
    const x = t * L.n, i = Math.min(L.n - 1, Math.floor(x)), last = i === L.n - 1, A = pose(F[i], nb), B = last ? pose(F[0], nb).map(m => mul(next, m)) : pose(F[i + 1], nb), u = x - i
    const M = A.map((a, b) => mul(G, a.map((v, j) => v * (1 - u) + B[b][j] * u)))      // frames are close together: blending the matrices is good enough
    return {actors: [{parts, M}], aim: [M[1][12], M[1][13], facts.height * .62], far: 3.1 * facts.size, span: 2 * facts.size}
  }}
}

/** The robot on its own servos in the physics engine, told to stand still. Weak servos let it sink, so you see it before you read it. */
export function resting(mj, parts, facts, calm) {
  const nb = facts.bodies.xpos.length / 3, w = new Walker(mj, {...facts.live, xml: still(facts.live.xml), balls: []}), k = w.model, F = k.geom_friction, was = F.slice(), mass = k.body_mass.slice(), high = facts.live.qpos[2], names = facts.live.names
  let A = poses(w.xpos, w.xquat, nb), B = A, acc = 0, t = 0, asked = false, load = 1
  const sunk = () => w.qpos[2] < EXAM.held * high, step = () => { w.step([0, 0, 0, 0]); t += TICK }
  const begin = () => { k.body_mass.set(mass.map(v => load * v)); w.reset(); w.stick = [0, 0, 0, 0]; t = acc = 0; A = B = poses(w.xpos, w.xquat, nb) }
  return {
    get sunk() { return sunk() }, get heavy() { return load > 1 }, get age() { return t },
    /** The exam says that it sinks, slips: only where the floor has no grip. Some hold it just as drawn, but not every copy: find out how much heavier it
        has to be, within the exam's 20%, and show that one. */
    fail(slips) {
      if (asked) return
      asked = true
      if (slips) for (let i = 0; i < F.length; i += 3) F[i] = EXAM.no_grip
      for (load of [1, 1 + EXAM.mass / 2, 1 + EXAM.mass]) { begin(); while (t < 4 && !sunk()) step(); if (sunk()) break }
      if (!sunk()) load = 1
      begin()
      if (calm) { while (t < 4) step(); A = B = poses(w.xpos, w.xquat, nb) }
    },
    /** Where a joint is, for a label. */
    spot(name) { const j = k.actuator_trnid[2 * names.indexOf(name)], x = w.data.xanchor; return [x[3 * j], x[3 * j + 1], x[3 * j + 2]] },
    frame(dt) {
      acc += Math.min(dt, .06)
      while (acc >= TICK) { acc -= TICK; A = B; if (t < 12) { step(); B = poses(w.xpos, w.xquat, nb) } }      // by then nothing moves any more
      return {actors: [{parts, M: pose(A, nb, B, clip(acc / TICK, 0, 1))}], aim: [0, 0, facts.height * .62], far: 3.1 * facts.size, span: 2 * facts.size}
    },
    end() { w.delete() },
  }
}

const still = xml => xml.replace(/^ *<body name="ball\d+" pos="-50 .*<\/body>\n/gm, '')      // nobody throws balls here

/** Several gaits next to each other, the best one in the middle and in full color. start(list) begins a heat; each entry: {gait, name, world, push}. */
export function heats(mj, scene, parts, facts, live, places) {
  const nb = facts.bodies.xpos.length / 3, lane = 2 * reach(facts) + .22 * facts.size, xml = still(live.xml), W = Array.from({length: places}, () => new Walker(mj, {...live, xml, balls: []}))
  const y = i => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * lane, m = W[0].model, was = {friction: m.geom_friction.slice(), mass: m.body_mass.slice(), force: m.actuator_forcerange.slice(), gain: m.actuator_gainprm.slice(), bias: m.actuator_biasprm.slice()}
  const mark = scene.vao(ring(.93, 1)), R = Math.max(reach(facts), .5 * facts.size) * 1.02, line = scene.vao(shape(6, [1, 1, 1]))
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
      const xs = run.map(r => r.M[1][12]), best = xs[0] ?? 0, wide = lane * Math.max(3, run.length), low = Math.min(0, best, ...xs), high = Math.max(0, best, ...xs), mid = .4 * clip(best, low, high) + .3 * (low + high), things = [{flat: true, m: line, c: [.62, .67, .73], M: new Float32Array([.004, 0, 0, 0, 0, wide / 2, 0, 0, 0, 0, .0006, 0, .62 * facts.size, 0, 0, 1])}]
      if (run.length) { const a = run[0].M[1]; things.push({flat: true, m: mark, c: ORANGE, M: new Float32Array([R, 0, 0, 0, 0, R, 0, 0, 0, 0, 1, 0, a[12], a[13], .0015, 1])}) }
      return {actors: run.map(r => ({parts, M: r.M, pale: r.pale})), things, aim: [mid, 0, facts.height * .4], far: Math.max(3.2 * facts.size, 1.42 * wide + 1.6 * facts.size) + .75 * (high - low), span: Math.max(2 * facts.size, .7 * wide + 1.4 * facts.size), run}
    },
    end() { for (const w of W) w.delete(); scene.free(mark); scene.free(line) },
  }
  return self
}

/** What the exam changes, one robot per change. */
export const TESTS = (gait, h) => [{name: 'as drawn'}, {name: 'slippery floor', world: {grip: .5}}, {name: '20% heavier', world: {weight: 1.2}}, {name: 'weak motors', world: {motor: .7}}, {name: 'shoved', push: [1.5, 0, .3]}].map(t => ({...t, gait}))
