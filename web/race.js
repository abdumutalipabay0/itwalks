/* "Which servos do I need?": the same robot on several servos, side by side on one track. The first half decides (plain functions, tested in
   lab.test.mjs), the second half shows it: createRace() simulates one robot per lane and says what to draw. The page around it is in lab.js.  (MIT)

   entry: one racer, made by entry() from a row of engine.compare: {servo, mass, cooks, gait, result, distances: [meters in 10 s, one per changed world, 0 if it
   fell]}. Without a gait it was out before it could learn: too weak to stand. */
import {Walker, SERVOS, EXAM} from './engine.js'
import {pose, poses, mul, clip, flatShape} from './scene.js'
import {TICK} from './drive.js'

export const MAX_LANES = 4, HOT = EXAM.warm, SURE = EXAM.clean        // a servo may average about a third of its stall torque; the robot must make it in 9 of 10 worlds
/** Lane colors. They tell the racers apart and mean nothing else. */
export const COLORS = ['#7c5cc4', '#2f74c0', '#e08a1e', '#1f9c8b']
export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)

// ------------------------------------------------------------------ servos

export const servoName = s => typeof s === 'string' ? Object.keys(SERVOS).find(k => k.toLowerCase() === s.toLowerCase()) || s : s?.name || 'custom'
export const servoData = s => typeof s === 'string' ? SERVOS[servoName(s)] : s
/** A weight on an arm: grams at centimeters from the shaft -> newton meters. */
export const lifted = (g, cm) => g / 1000 * 9.80665 * cm / 100
/** What a shop page says (kg cm, seconds per 60 degrees, grams) -> a servo for robot.json. */
export const ownServo = ({kgcm, sec, grams, name = 'My servo'}) => ({name, torque: +(kgcm * .0980665).toFixed(4), speed: +(Math.PI / 3 / sec).toFixed(3), mass: +(grams / 1000).toFixed(5)})

const PWM = ['MG90S', 'MG996R', 'DS3218']
/** Who races if nobody says otherwise: a weak, a medium and a strong hobby servo, and the robot's own. holds: {name: {ok, share}} from engine.canStand. */
export function pickServos(own, holds) {
  const pick = [...PWM], ok = n => holds[n]?.ok
  if (ok('MG90S') && holds.MG90S.share < .25) pick.splice(2, 1)                    // a light robot: the big one would only be ballast
  if (ok('MG90S') && !pick.includes('DS3218')) pick.unshift('SG90')
  if (!ok('DS3218') || holds.DS3218.share > .3) pick.push('STS3215-12V')           // a heavy one: the strongest there is
  if (own && !pick.some(p => servoName(own) === p)) pick.push(own)
  return pick.slice(-MAX_LANES).sort((a, b) => servoData(a).torque - servoData(b).torque || servoData(a).mass - servoData(b).mass)
}

// ------------------------------------------------------------------ the answer

/** engine.canStand in short. cooks: it does stand, but the servos would overheat from that alone. */
export const holding = s => ({ok: s.stands, level: s.level, share: s.load, cooks: !s.stands && !/cannot hold|only because/.test(s.says[0] || '')})
export const entry = (row, servo) => ({servo, mass: row.mass, cooks: holding(row.stand).cooks, gait: row.gait, result: row.result, distances: row.distances.map((d, i) => row.up[i] ? d : 0)})
const sorted = a => [...a].sort((x, y) => x - y)
export const typical = d => { const s = sorted(d), n = s.length; return n ? n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 : 0 }
/** A bad world: nine of ten are better. */
export const unlucky = d => d.length ? sorted(d)[Math.floor((1 - SURE) * d.length)] : 0
export const hottest = e => e.result?.load ? Object.entries(e.result.load).reduce((a, b) => b[1] > a[1] ? b : a) : null

/** Does this one do the job? The distance can change without asking the engine again: that is what `distances` is for. */
export function judged(e, need) {
  const d = e.distances || [], mid = typical(d), bad = unlucky(d), hot = hottest(e)?.[1] ?? null, made = d.length ? d.filter(v => v >= need).length / d.length : 0, o = {mid, bad, hot, made}
  const no = (code, word) => ({...o, pass: false, code, word})
  if (!e.gait || !d.length) return e.cooks ? no('cooks', 'overheats') : no('weak', 'too weak')
  if (hot > HOT) return no('hot', 'gets too hot')
  if (e.result?.verdict === 'DOES NOT WALK') return no('stuck', 'does not walk')
  if (mid < need) return no('slow', 'too slow')
  if (made < SURE) return no('shaky', 'not in every world')
  return {...o, pass: true, code: 'pass', word: 'does the job'}
}
const m1 = v => v.toFixed(v < 9.95 ? 1 : 0) + '\u00a0m', TEN = '10\u00a0s', listed = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1)
/** -> {pick: index or -1, head, why}: one plain sentence, and the reason. */
export function answer(name, entries, need) {
  const J = entries.map(e => judged(e, need)), order = entries.map((_, i) => i).sort((a, b) => entries[a].mass - entries[b].mass || servoData(entries[a].servo).torque - servoData(entries[b].servo).torque), pick = order.find(i => J[i].pass) ?? -1
  const N = i => servoName(entries[i].servo), group = (list, code, say) => { const g = list.filter(i => J[i].code === code); return g.length ? [say(listed(g.map(N)), g)] : [] }
  const fails = list => [
    ...group(list, 'weak', s => `${s} cannot hold this ${name} up.`), ...group(list, 'cooks', s => `${s} would overheat just holding this ${name} up.`), ...group(list, 'stuck', s => `${s} did not find a walk.`), ...group(list, 'hot', (s, g) => `${s} would get too hot${g.length === 1 ? `: ${Math.round(J[g[0]].hot * 100)}% of its strength on average` : ''}.`),
    ...group(list, 'slow', (s, g) => g.length === 1 ? `${s} only walks ${m1(J[g[0]].mid)} in ${TEN}.` : `${s} are too slow.`), ...group(list, 'shaky', (s, g) => g.length === 1 ? `${s} makes it in only ${Math.round(J[g[0]].made * 100)}% of the changed worlds.` : `${s} do not make it in every world.`)]
  if (pick < 0) {
    const all = J.every(j => j.code === 'weak' || j.code === 'cooks')
    return {pick, head: 'None of these does the job', why: fails(order).join(' ') + (all ? ' Try stronger servos, shorter legs or less weight.' : J.some(j => j.code === 'slow' || j.code === 'shaky') ? ' Try a shorter distance, stronger servos or longer legs.' : ' Try stronger servos or less weight.')}
  }
  const j = J[pick], cool = j.hot === null ? '' : j.hot <= .3 ? ' and stays cool' : ' and gets warm, but not too hot'
  return {pick, head: `Take ${N(pick)}`, why: [...fails(order.slice(0, order.indexOf(pick))), `${N(pick)} walks ${m1(j.mid)} in ${TEN}${cool}.`].join(' ')}
}

// ------------------------------------------------------------------ painting on the floor

const INK = [.45, .49, .55], DARK = [.13, .15, .19], WHITE = [.99, .99, .99]
const quad = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]]
const SEG = [[0, 1.6, 1, 1.8], [.8, .9, 1, 1.8], [.8, 0, 1, .9], [0, 0, 1, .2], [0, 0, .2, .9], [0, .9, .2, 1.8], [0, .8, 1, 1]], ON = ['012345', '12', '01346', '01236', '1256', '02356', '023456', '012', '0123456', '012356']
/** "1.5 m" as triangles, about 2 high, centered on x = 0. */
function digits(text) {
  let x = 0
  const o = []
  for (const c of text) {
    if (c === ' ') { x += .35; continue }
    if (c === '.') { o.push(...quad(x, 0, x + .24, .24)); x += .5; continue }
    if (c === 'm') { for (const a of [0, .6, 1.2]) o.push(...quad(x + a, 0, x + a + .2, 1.15)); o.push(...quad(x, .95, x + 1.4, 1.15)); x += 1.7; continue }
    if (c === '1') x -= .7
    for (const s of ON[+c]) { const [a, b, e, f] = SEG[+s]; o.push(...quad(x + a, b, x + e, f)) }
    x += 1.3
  }
  return o.map(([a, b]) => [a - x / 2 + .15, b])
}
const put = (sx, sy, x, y, z = .0008) => new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, x, y, z, 1])

// ------------------------------------------------------------------ the race

export const RACE = 10, READY = 1.1
/** Worlds to race in: as in the exam, but always the same two, so that everybody sees the same race. */
export const WORLDS = {good: {}, bad: {grip: .55, weight: 1.15, motor: .8}}
const REST = nu => ({...Object.fromEntries(['off', 'sin', 'cos', 'sin2', 'cos2'].map(k => [k, Array(nu).fill(0)])), fb: Array.from({length: nu}, () => [0, 0, 0, 0, 0, 0]), freq: 1, drive: null})

/** lanes: [{facts: engine.build(robot on this servo), color}], nearest first. The robots start with their noses on x = 0 and walk along x. */
export function createRace(mj, scene, lanes) {
  const still = xml => xml.replace(/^ *<body name="ball\d+" pos="-50 .*<\/body>\n/gm, ''), size = Math.max(...lanes.map(l => l.facts.size)), high = Math.max(...lanes.map(l => l.facts.height))
  const R = lanes.map(({facts, color}, i) => {
    const w = new Walker(mj, {...facts.live, xml: still(facts.live.xml), balls: []}), nb = facts.bodies.xpos.length / 3, m = w.model, jersey = rgb(color), body = rgb(facts.color), near = c => Math.hypot(...c.map((v, k) => v - body[k])) < .03
    const parts = scene.parts(facts.geoms.map(g => near(g.c) ? {...g, c: jersey} : g)), P = poses(w.xpos, w.xquat, nb), M = pose(P, nb)
    let front = 0, side = 0
    for (const p of parts) { const T = mul(M[p.b], p.L); for (let k = 0; k < p.a.length; k += 6) { const [x, y, z] = p.a.subarray(k, k + 3); front = Math.max(front, T[0] * x + T[4] * y + T[8] * z + T[12]); side = Math.max(side, Math.abs(T[1] * x + T[5] * y + T[9] * z + T[13])) } }
    return {i, w, nb, parts, front, side, height: facts.height, facts, A: P, B: P, M, gait: null, down: 0, pale: 0, way: 0, lost: false,
      was: {friction: m.geom_friction.slice(), mass: m.body_mass.slice(), force: m.actuator_forcerange.slice(), gain: m.actuator_gainprm.slice(), bias: m.actuator_biasprm.slice()}}
  })
  const front = Math.max(...R.map(r => r.front)), lane = 2 * Math.max(...R.map(r => r.side)) + .16 * size, wide = lane * R.length, y = i => (i - (R.length - 1) / 2) * lane
  // the track, painted once
  const one = scene.vao(flatShape(quad(0, -.5, 1, .5))), box = lane / 6, rows = Math.max(4, Math.round(wide / box)), cell = wide / rows
  const check = scene.vao(flatShape(Array.from({length: rows}, (_, k) => quad(k % 2 * cell, k * cell - wide / 2, (k % 2 + 1) * cell, (k + 1) * cell - wide / 2)).flat()))
  const tall = clip(.3 * size, .05, .16), marks = new Map(), mark = x => { const k = (Number.isInteger(x) ? x : x.toFixed(1)) + ' m'; if (!marks.has(k)) marks.set(k, scene.vao(flatShape(digits(k)))); return marks.get(k) }
  let need = 1, unit = 1, t = 0, acc = 0, mode = 'rest', world = 'good', length = 4, done = null, eye = null
  const change = (r, o) => {                  // the same model on another floor, heavier, or with weak motors
    const {model: k} = r.w, {was} = r, F = k.geom_friction, G = k.actuator_gainprm, B = k.actuator_biasprm, C = k.actuator_forcerange, s = o.motor ?? 1, ng = G.length / k.nu, nb = B.length / k.nu
    for (let i = 0; i < F.length; i += 3) F[i] = was.friction[i] * (o.grip ?? 1)
    k.body_mass.set(was.mass.map(v => v * (o.weight ?? 1)))
    for (let j = 0; j < k.nu; j++) { G[j * ng] = was.gain[j * ng] * s; B[j * nb + 1] = was.bias[j * nb + 1] * s; C[2 * j] = was.force[2 * j] * s; C[2 * j + 1] = was.force[2 * j + 1] * s }
  }
  const begin = (r, gait, o) => {
    change(r, o); r.gait = gait; r.w.setGait(gait ? {...gait, drive: null} : REST(r.w.model.nu)); r.w.reset(-front, y(r.i)); r.w.stick = [1, 0, 0, 0]
    r.A = r.B = poses(r.w.xpos, r.w.xquat, r.nb); r.x0 = r.w.qpos[0]; r.down = 0; r.way = 0; r.crossed = 0
  }
  const step = () => {
    const racing = mode === 'race', go = racing ? t >= READY && t < READY + RACE : mode === 'heat'
    for (const r of R) {
      if (racing && Math.abs(t - READY) < TICK / 2) { r.w.t = 0; r.w.stick = [1, 0, 0, 1]; r.x0 = r.w.qpos[0] }       // from here on it is the walk of the exam, tick for tick
      r.w.step([1, 0, 0, go && !r.down ? 1 : 0]); r.A = r.B; r.B = poses(r.w.xpos, r.w.xquat, r.nb)
      if (go) { r.way = r.w.qpos[0] - r.x0; if (racing && !r.crossed && r.way >= need) r.crossed = t - READY }
      if (!r.down && r.w.down) r.down = t || TICK
    }
    t += TICK
    if (racing && t > READY + RACE + .7) { mode = 'over'; done?.() }
  }
  const self = {
    lanes: R, get time() { return t }, get clock() { return clip(t - READY, 0, RACE) }, get mode() { return mode }, get world() { return world }, get wide() { return wide }, size,
    set need(v) { need = v }, get need() { return need }, set length(v) { length = Math.max(v, .5) },
    /** A short try of the newest gaits, while they learn. null: just stand there, if it can. */
    heat(gaits) { t = acc = 0; mode = 'heat'; world = 'good'; R.forEach((r, i) => { if (!r.lost || !r.gait) begin(r, gaits[i], WORLDS.good) }) },
    /** Ten seconds for all, in one world. Resolves when it is over. */
    race(gaits, where = 'good') { t = acc = 0; mode = 'race'; world = where; R.forEach((r, i) => begin(r, gaits[i], WORLDS[where])); return new Promise(ok => { done = ok }) },
    /** Straight to the end of a race, for people who asked for less motion. */
    skip() { while (mode === 'race') step(); acc = 0; for (const r of R) r.A = r.B },
    frame(dt) {
      if (mode === 'race' || mode === 'heat') { acc += Math.min(dt, .06); while (acc >= TICK && mode !== 'over') { acc -= TICK; step() } } else acc = 0
      const u = clip(acc / TICK, 0, 1), over = mode === 'over'
      for (const r of R) { r.M = pose(r.A, r.nb, r.B, u); r.pale += ((r.down || r.lost ? .5 : 0) - r.pale) * .05 }
      // the floor
      unit = Math.max(need, length) > 3 ? 1 : .5
      const bar = .006 * Math.max(1, size / .3), things = [], long = Math.max(need, length) + 2 * size, last = Math.ceil(long / unit) * unit
      if (need > 0) { things.push({flat: true, m: check, c: DARK, M: put(1, 1, need, 0, .0016)}, {flat: true, m: one, c: WHITE, M: put(2 * cell, wide, need, 0, .0012)}) }
      things.push({flat: true, m: one, c: DARK, M: put(3 * bar, wide, -1.5 * bar, 0, .0012)})
      for (let x = unit; x < last + .01; x += unit) things.push({flat: true, m: one, c: INK, M: put(bar, wide, x - bar / 2, 0)}, {flat: true, m: mark(x), c: INK, M: put(tall / 2, tall / 2, x, -wide / 2 - 1.5 * tall)})
      for (let i = 0; i <= R.length; i++) things.push({flat: true, m: one, c: [.74, .78, .83], M: put(last, bar, 0, y(i) - lane / 2)})
      // the camera: whoever is still in the race, then everybody
      const xs = R.map(r => r.M[1][12]), on = over || t < READY + 1.6 ? xs : xs.filter((_, i) => !R[i].lost && !(R[i].down && t - R[i].down > 1.2)), top = Math.max(...on, ...on.length ? [] : xs), finish = need + cell
      let a = Math.min(...on.length ? on : xs) - .8 * size, b = top + 1.15 * size
      if (mode === 'race' && t > READY && need > 0 && top > need - 3.2 * size && top < need + 1.5 * size) b = Math.max(b, finish)
      if (over) { a = Math.min(-.6 * size, ...xs.map(x => x - .6 * size)); b = Math.max(b, need > 0 ? finish : 0) }
      if (mode === 'heat') b = Math.max(b, 1.4 * size)
      a = Math.max(a, b - 9 * size - (over ? 99 : 0))
      const goal = [(a + b) / 2, b - a], k = 1 - Math.exp(-dt * (over ? 1.8 : 3.2))
      eye = eye ? eye.map((v, i) => v + (goal[i] - v) * k) : goal
      const [W, H] = scene.view ? [scene.view.W, scene.view.H] : [16, 9], el = Math.sin(scene.cam.el), tight = 1 / .62
      return {actors: R.map(r => ({parts: r.parts, M: r.M, pale: r.pale})), things, aim: [eye[0], -.06 * wide, .35 * high], far: Math.max(eye[1] * tight * Math.min(H / W, .87) * (over ? 1.1 : 1.3), (wide * Math.max(.4, el) + 1.5 * high) * tight * 1.12), span: Math.max(.62 * eye[1] + size, .75 * wide + size), race: self}
    },
    /** Where the name of a racer belongs on the screen. */
    tag(r) { return scene.onto([r.M[1][12], y(r.i) + .1 * lane, Math.max(r.M[1][14] + .5 * r.height, .7 * r.height) + .12 * size]) },
    /** The racer under the pointer. */
    pick(px, py) { const v = scene.view; if (!v) return -1; const d = scene.ray(px, py); let best = -1, l = Infinity; for (const r of R) { const h = scene.cast(r.parts, r.M, v.eye, d); if (h) { const q = Math.hypot(...h.p.map((x, i) => x - v.eye[i])); if (q < l) { l = q; best = r.i } } } return best },
    end() { for (const r of R) { r.w.delete(); scene.drop(r.parts) } for (const m of [one, check, ...marks.values()]) scene.free(m) },
  }
  return self
}
