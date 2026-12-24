/* itwalks in the browser: robot.json in, a walking gait out. No server, no build step.  (MIT)

   A port of skills/itwalks/scripts/itwalks.py (flat floor, robot.json only). When you change one, change the other: web/test compares them.

   import {createEngine, Walker} from './engine.js'
   const engine = createEngine({mujocoUrl, workers, workerUrl})        // all optional; workers: 0 = everything in this thread
   await engine.ready                                                  // MuJoCo is loaded (1.5 MB); engine.mj is the module, for Walker

   await engine.build(robot)                 -> what `check` tells, plus {geoms, bodies, live} to draw it standing. Throws Problem (plain message).
   await engine.train(robot, {budget, seed, imu, start, maxLoad, signal, onProgress})       -> gait, same keys as gait.json
   await engine.exam(robot, gait, {worlds, shove, spare, seed, maxLoad, signal, onProgress}) -> same keys as result.json, with verdict and problems
   await engine.practise(robot, {...both})   -> {gait, result}: train and exam, with up to two longer tries
   await engine.finish(robot, gait, result, {steer, signal, onProgress})  -> {gait, result} with gait.drive, result.steering and extra weight; steerText(result) says it in words
   await engine.walk(robot, {...all})        -> {gait, result}: practise and finish, what `itwalks walk` does
   await engine.steer(robot, gait, {signal, onProgress})  -> gait.drive (put it there yourself), or null
   await engine.ride(robot, gait, {rides, seconds})       -> {rides, upright}
   await engine.live(robot, gait)            -> the payload of Python's live(): everything Walker or the 3D page needs
   await engine.scene(robot, gait, facts)    -> one entry of DATA.robots for viewer.html (10 s of recorded walk + live)
   await engine.sketch(robot, gait)          -> Arduino sketch, text
   engine.close()

   A robot is robot.json as an object or as text. A servo is a name from SERVOS (upper or lower case), {torque, speed, mass, ...} or
   {name, test: '300 g at 4 cm'}, a known one that somebody tested; "servo_test": '300 g at 4 cm' in robot.json does the same.

   await engine.canStand(robot, {servo, worlds: 4, seed: 5, signal})       // servo: put this one into every joint first
     Does it hold its own weight, also on a floor without grip and with warm servos? Only the standing part of the exam, in fewer worlds, no gait
     needed. A fraction of a second. -> {
       stands: boolean                       // false: the exam will say DOES NOT WALK with any gait. Close calls (load near 0.5) can go either way
       level: 'no' | 'problem' | 'ok'        // 'problem': it stands, but not when weak or warm, or its servos overheat from standing
       says: [text]                          // why, in the words of the exam; empty when 'ok'
       load: 0..1, joint: name               // the hardest working servo: average torque / listed stall torque
       loads: {joint: 0..1}
       held_no_grip, held_grip, held_no_grip_weak, held_grip_weak: 0..1      // share of the worlds in which it kept its pose; weak: 70% of the torque
       mass: kg, servos: text}               // with the weight of these servos

   await engine.compare(robot, [servo, ...], {budget, seed, imu, start, fMax, maxLoad, worlds: 100, shove: false, spare: false, signal, onProgress})
     The same body on several servos (default: all of SERVOS). Each learns its own gait, all at the same time; a servo that cannot hold the robot is out
     at once. budget: walks per servo, as in train. worlds: changed worlds in the exam. -> one row per servo, in the order given: {
       servo: name, mass: kg, stand: what canStand says
       out: null | text                      // why it was out before learning; then gait and result are null, distances and up are empty
       gait, result                          // as from train and exam; result.copies and result.spare_kg only with spare: true
       distances: [m], up: [boolean]         // per changed world: how far it got in 10 s, and whether it was still up
       seconds}                              // from the start of compare until this row was done
     reach(row, 2) -> the share of the changed worlds in which it is up and got at least 2 m; 0 for a row that is out
     onProgress gets, with {index, servo} of the row: {phase: 'stand', stand}, {phase: 'out', why}, everything train and exam report, {phase: 'done', row}.
     It throws Problem for an unknown servo and signal.reason (an AbortError) when stopped; then all servos stop.

   onProgress({phase: 'train', round: 1..3, ideas: [{label, score}], walks, budget, best, bestGait, sample: [{gait, score, fell, distance}], history, seconds})
     once per generation. `sample` has up to 12 gaits of the generation that was just tried, good and bad mixed, to show side by side.
   exam and steer report {phase, part, done: 0..1}; steer also {sample: [{gait, stick, score}]}, to show candidates that try a command.

   const w = new Walker(engine.mj, live); w.step([forward, side, turn, go]); w.qpos, w.xpos, w.xquat     // 20 ms per step; w.delete() at the end

   The training is a part of its own: the sections `gait` and `search` below, Engine.train and Engine.practise. Everything else only needs a gait
   {freq, off, sin, cos, sin2, cos2, fb, mode} and, for steering, CMA. So a new way to learn in itwalks.py changes nothing outside of them.

   The same seed gives the same gait on any number of workers: all random numbers are drawn here or from a seed that travels with each walk. */

export const VERSION = '0.2.0'
export const MUJOCO_JS = 'https://cdn.jsdelivr.net/npm/@mujoco/mujoco@4.2.0/mujoco.js'
export const CTRL_DT = .02                    // the controller runs at 50 Hz, like a hobby servo
const WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2'], NW = 5, NS = 6, W = NW + NS      // per joint: 5 wave numbers, then 6 posture gains
const ODD = [-1, 1, -1, -1, 1, -1]            // sign of each signal seen in a left-right mirror
const SIG_SCALE = [1, 1, 1, .1, .1, .1]
const PACE = 8, HEAT = 14                     // how much the search values speed, and cool motors
const HOT = .33                               // a servo that averages more than about a third of its stall torque overheats
const IDLE = {pwm: [.14, .36], bus: [.06, .14]}      // share of its stall current that a servo draws without load, where nobody lists it
const PRINTED = 600                           // kg/m3: a 3D-printed part, walls and infill, not solid plastic
const AHEAD = [1, 0, 0, 1]                    // the stick: forward, side, turn, go
/** The exam. The same numbers as EXAM in itwalks.py; the search never sees these worlds. */
export const EXAM = {worlds: 100, seconds: 10, friction: [.5, 1.2], mass: .2, strength: [.7, 1], stiff: [5, 10], delay: 3, noise: .01, tilt: .03,
  nudge: .2, nudge_time: [4, 7], nudge_lasts: .1,                      // m/s, s, s
  clean: .9, half: .5,                                                 // share of worlds: below `clean` a problem, below `half` it does not walk
  warm: .36, hot: .5,                                                  // average torque / stall torque: above `warm` a problem, above `hot` it does not walk
  slow: [.02, .1], still: [.01, .05],                                  // m/s and body lengths/s: a problem, does not walk
  few: 40, copies: [.45, .6], ladder: [.9, .8, .7, .6, .5, .4, .3], ladder_worlds: 12,
  bump: .006, loads: [.1, .2, .3, .4, .5, .75, 1], load_worlds: 16, load_check: 48,
  no_grip: .1, grip: 1, slippery: .3, grippy: 1.2, weak: .7, stand_worlds: 16, held: .75, risen: .85, level: .9,
  sunk: .003}                                                          // m that overlapping parts may sink deeper than drawn
const PI = Math.PI, RAD = PI / 180

// stall torque N*m, no-load speed rad/s, mass kg, body size m, all at `volts`. amps: stall current. idle: least and most amps while it turns
// without load. rated: the maker's own limit for lasting load, as a share of stall torque. What is missing nobody lists: it gets an estimate.
// Every number with its source: skills/itwalks/references/servos.md
export const SERVOS = {
  'SG90': {torque: .176, speed: 10.5, mass: .009, size: [.023, .012, .027], volts: 4.8, amps: .6, idle: [.09, .25]},
  'ES08MA-II': {torque: .148, speed: 8.7, mass: .012, size: [.023, .0115, .024], volts: 4.8},
  'MG90S': {torque: .176, speed: 10.5, mass: .0134, size: [.023, .012, .029], volts: 4.8, amps: .7, idle: [.10, .25]},
  'MG92B': {torque: .304, speed: 8.1, mass: .0138, size: [.023, .012, .031], volts: 4.8},
  'S3003': {torque: .311, speed: 4.55, mass: .037, size: [.040, .020, .036], volts: 4.8, amps: .43, idle: [.105, .105]},
  'MG996R': {torque: .92, speed: 6.2, mass: .055, size: [.041, .020, .043], volts: 4.8, amps: 2, idle: [.17, .72]},
  'DS3218': {torque: 1.96, speed: 7.5, mass: .060, size: [.040, .020, .040], volts: 6.8, amps: 2.6},
  'DS3225': {torque: 2.40, speed: 7.5, mass: .060, size: [.040, .020, .0405], volts: 6.8, amps: 2.9},
  'DS3235': {torque: 3.43, speed: 9.5, mass: .060, size: [.040, .020, .0385], volts: 7.4, amps: 2.3},
  'STS3215': {bus: 'feetech', torque: 1.91, speed: 5.5, mass: .055, size: [.045, .025, .035], volts: 7.4, amps: 2.5, idle: [.15, .15], rated: .26},
  'STS3215-12V': {bus: 'feetech', torque: 2.94, speed: 4.7, mass: .055, size: [.045, .025, .035], volts: 12, amps: 2.7, idle: [.2, .2], rated: .33},
  'XL330-M288': {bus: 'dynamixel', torque: .52, speed: 10.8, mass: .018, size: [.020, .034, .026], volts: 5, amps: 1.47},
  'XL430-W250': {bus: 'dynamixel', torque: 1.50, speed: 6.4, mass: .0572, size: [.0285, .0465, .034], volts: 12, amps: 1.4},
}

/** Something the person can fix; the message is written for them. */
export class Problem extends Error { constructor(m) { super(m); this.name = 'Problem' } }

// ------------------------------------------------------------------ small math

const sum = a => { let s = 0; for (const v of a) s += v; return s }
const mean = a => a.length ? sum(a) / a.length : 0
const max = a => { let s = -Infinity; for (const v of a) if (v > s) s = v; return s }
const min = a => { let s = Infinity; for (const v of a) if (v < s) s = v; return s }
const clip = (v, a, b) => v < a ? a : v > b ? b : v
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
const norm = a => Math.sqrt(dot(a, a))
const range = n => Array.from({length: n}, (_, i) => i)
const zeros = (n, m) => m === undefined ? new Float64Array(n) : range(n).map(() => new Float64Array(m))
const wrap = a => { a = (a + PI) % (2 * PI); return (a < 0 ? a + 2 * PI : a) - PI }
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 }
const ptp = a => max(a) - min(a)
const argmax = a => { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i; return k }
const order = a => range(a.length).sort((i, j) => a[i] - a[j] || i - j)          // stable, like numpy's

/** Round half to even, as Python and numpy do. */
function rint(x) { const f = Math.floor(x), d = x - f; return d < .5 ? f : d > .5 ? f + 1 : f % 2 ? f + 1 : f }
const round = (x, k = 0) => { const s = 10 ** k; return rint(x * s) / s }
function fixed(x, k) {                        // f"{x:.{k}f}"
  const t = x * 2 ** (k + 1)                  // an exact tie in decimal is a multiple of 5^-k 2^-(k+1): only then do the two languages differ
  let s = x.toFixed(k)
  if (Number.isInteger(t) && Math.abs(Math.abs(x) * 10 ** k % 1 - .5) < 1e-9) s = round(x, k).toFixed(k)
  return Object.is(x, -0) ? '-' + s : s
}
const percent = v => fixed(v * 100, 0) + '%'

/** Solve A x = B for a small square A (rows); B is a list of rows. Gauss with pivots. */
function solve(A, B) {
  const n = A.length, M = A.map((r, i) => [...r, ...B[i]]), w = M[0].length
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (p !== c) [M[p], M[c]] = [M[c], M[p]]
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c]
      if (f) for (let k = c; k < w; k++) M[r][k] -= f * M[c][k]
    }
  }
  for (let c = n - 1; c >= 0; c--) for (let k = n; k < w; k++) {
    for (let r = c + 1; r < n; r++) M[c][k] -= M[c][r] * M[r][k]
    M[c][k] /= M[c][c]
  }
  return M.map(r => r.slice(n))
}

/** Damped pseudo-inverse J' (J J' + lam I)^-1 of a few rows J; returns joints x rows. */
function pinv(J, lam) {
  const n = J.length, S = range(n).map(i => range(n).map(k => dot(J[i], J[k]) + (i === k ? lam(i) : 0)))
  const inv = solve(S, range(n).map(i => range(n).map(k => +(i === k))))
  return range(J[0].length).map(j => range(n).map(k => { let s = 0; for (let i = 0; i < n; i++) s += J[i][j] * inv[i][k]; return s }))
}

/** x with x M = w in the least-squares sense, for rows M that do not depend on each other. */
function encodeRows(M, w) {
  const b = M.map(r => dot(r, w)), S = M.map(r => M.map(q => dot(r, q)))
  if (S.every((r, i) => r.every((v, k) => i === k || v === 0))) return b.map((v, i) => v / S[i][i])
  return solve(S, b.map(v => [v])).map(r => r[0])
}

/** Eigenvalues and vectors (columns of V) of a symmetric matrix given as rows. Householder, then QL: the EISPACK pair tred2 + tql2. */
export function eigh(A) {
  const n = A.length, V = A.map(r => Float64Array.from(r)), d = Float64Array.from(V[n - 1]), e = new Float64Array(n)
  for (let i = n - 1; i > 0; i--) {
    let scale = 0, h = 0
    for (let k = 0; k < i; k++) scale += Math.abs(d[k])
    if (scale === 0) {
      e[i] = d[i - 1]
      for (let j = 0; j < i; j++) { d[j] = V[i - 1][j]; V[i][j] = 0; V[j][i] = 0 }
    } else {
      for (let k = 0; k < i; k++) { d[k] /= scale; h += d[k] * d[k] }
      let f = d[i - 1], g = f > 0 ? -Math.sqrt(h) : Math.sqrt(h)
      e[i] = scale * g; h -= f * g; d[i - 1] = f - g
      for (let j = 0; j < i; j++) e[j] = 0
      for (let j = 0; j < i; j++) {
        f = d[j]; V[j][i] = f; g = e[j] + V[j][j] * f
        for (let k = j + 1; k <= i - 1; k++) { g += V[k][j] * d[k]; e[k] += V[k][j] * f }
        e[j] = g
      }
      f = 0
      for (let j = 0; j < i; j++) { e[j] /= h; f += e[j] * d[j] }
      const hh = f / (h + h)
      for (let j = 0; j < i; j++) e[j] -= hh * d[j]
      for (let j = 0; j < i; j++) {
        f = d[j]; g = e[j]
        for (let k = j; k <= i - 1; k++) V[k][j] -= f * e[k] + g * d[k]
        d[j] = V[i - 1][j]; V[i][j] = 0
      }
    }
    d[i] = h
  }
  for (let i = 0; i < n - 1; i++) {
    V[n - 1][i] = V[i][i]; V[i][i] = 1
    const h = d[i + 1]
    if (h !== 0) {
      for (let k = 0; k <= i; k++) d[k] = V[k][i + 1] / h
      for (let j = 0; j <= i; j++) {
        let g = 0
        for (let k = 0; k <= i; k++) g += V[k][i + 1] * V[k][j]
        for (let k = 0; k <= i; k++) V[k][j] -= g * d[k]
      }
    }
    for (let k = 0; k <= i; k++) V[k][i + 1] = 0
  }
  for (let j = 0; j < n; j++) { d[j] = V[n - 1][j]; V[n - 1][j] = 0 }
  V[n - 1][n - 1] = 1; e[0] = 0
  for (let i = 1; i < n; i++) e[i - 1] = e[i]
  e[n - 1] = 0
  let f = 0, tst = 0
  for (let l = 0; l < n; l++) {
    tst = Math.max(tst, Math.abs(d[l]) + Math.abs(e[l]))
    let m = l
    while (m < n - 1 && Math.abs(e[m]) > 2.3e-16 * tst) m++
    if (m > l) for (let it = 0; it < 60; it++) {
      let g = d[l], p = (d[l + 1] - g) / (2 * e[l]), r = Math.hypot(p, 1)
      if (p < 0) r = -r
      d[l] = e[l] / (p + r); d[l + 1] = e[l] * (p + r)
      const dl1 = d[l + 1]
      let h = g - d[l]
      for (let i = l + 2; i < n; i++) d[i] -= h
      f += h; p = d[m]
      let c = 1, c2 = c, c3 = c, s = 0, s2 = 0
      const el1 = e[l + 1]
      for (let i = m - 1; i >= l; i--) {
        c3 = c2; c2 = c; s2 = s; g = c * e[i]; h = c * p; r = Math.hypot(p, e[i])
        e[i + 1] = s * r; s = e[i] / r; c = p / r; p = c * d[i] - s * g; d[i + 1] = h + s * (c * g + s * d[i])
        for (let k = 0; k < n; k++) { const v = V[k]; h = v[i + 1]; v[i + 1] = s * v[i] + c * h; v[i] = c * v[i] - s * h }
      }
      p = -s * s2 * c3 * el1 * e[l] / dl1; e[l] = s * p; d[l] = c * p
      if (!(Math.abs(e[l]) > 2.3e-16 * tst)) break
    }
    d[l] += f; e[l] = 0
  }
  return {w: d, V}
}

/** Seeded random numbers (sfc32). */
export class Rng {
  constructor(seed) {
    let h = seed >>> 0, mix = () => { h = (h + 0x9e3779b9) | 0; let t = h ^ (h >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0 }
    this.a = mix(); this.b = mix(); this.c = mix(); this.k = 1; this.spare = null
    for (let i = 0; i < 12; i++) this.int()
  }
  int() {
    const t = (((this.a + this.b) | 0) + this.k) | 0
    this.k = (this.k + 1) | 0; this.a = this.b ^ (this.b >>> 9); this.b = (this.c + (this.c << 3)) | 0
    this.c = (this.c << 21) | (this.c >>> 11); this.c = (this.c + t) | 0
    return t >>> 0
  }
  uniform(a = 0, b = 1) { return a + (b - a) * ((this.int() >>> 5) * 67108864 + (this.int() >>> 6)) / 9007199254740992 }
  normal() {
    if (this.spare !== null) { const v = this.spare; this.spare = null; return v }
    let u, v, s
    do { u = this.uniform(-1, 1); v = this.uniform(-1, 1); s = u * u + v * v } while (s >= 1 || s === 0)
    s = Math.sqrt(-2 * Math.log(s) / s); this.spare = v * s
    return u * s
  }
}

// quaternions are w, x, y, z
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]]
function zTo(v) {                             // the turn that brings z onto the unit vector v
  const s = Math.hypot(v[0], v[1])
  if (s < 1e-10) return v[2] < 0 ? [0, 1, 0, 0] : [1, 0, 0, 0]
  const a = Math.atan2(s, v[2]) / 2, k = Math.sin(a) / s
  return [Math.cos(a), -v[1] * k, v[0] * k, 0]
}
const turn = (axis, a) => { const q = [Math.cos(a / 2), 0, 0, 0]; q[axis + 1] = Math.sin(a / 2); return q }

// ------------------------------------------------------------------ robot.json -> MuJoCo model

/** A value the way Python's repr writes it: the messages are the same in both tools. */
function repr(v) {
  if (v === null || v === undefined) return 'None'
  if (v === true) return 'True'
  if (v === false) return 'False'
  if (typeof v === 'string') return v.includes("'") && !v.includes('"') ? `"${v}"` : `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  if (Array.isArray(v)) return '[' + v.map(repr).join(', ') + ']'
  if (typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => repr(k) + ': ' + repr(x)).join(', ') + '}'
  return String(v)
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const get = (o, k, d) => has(o, k) ? o[k] : d
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
function num(v, what) {
  const x = typeof v === 'string' && !v.trim() ? NaN : Array.isArray(v) || v === null ? NaN : Number(v)
  if (!Number.isFinite(x)) throw new Problem(`${what} must be a number, got ${repr(v)}`)
  return x
}

/** Everything about a servo: a name from SERVOS, your own numbers, or {name, test: '300 g at 4 cm'}: a known one that was measured. */
export function servo(ref) {
  if (isObject(ref) && has(ref, 'test')) {
    const s = servo(ref.name), [torque, tested] = servoTest(ref.test, s)
    return {...s, torque, listed: s.torque, tested}
  }
  if (isObject(ref)) {
    const missing = ['mass', 'speed', 'torque'].filter(k => !has(ref, k))
    if (missing.length) throw new Problem(`custom servo needs ${repr(missing)} (N*m, rad/s, kg)`)
    if (!['torque', 'speed', 'mass'].every(k => typeof ref[k] === 'number' && ref[k] > 0)) throw new Problem('custom servo: torque, speed and mass must be numbers above 0 (N*m, rad/s, kg)')
    return {size: [.03, .02, .03], name: 'custom', ...ref}
  }
  for (const [name, s] of Object.entries(SERVOS)) if (name.toLowerCase() === String(ref).toLowerCase()) return {name, ...s}
  throw new Problem(`unknown servo ${repr(ref)}. Known: ${Object.keys(SERVOS).join(', ')}; or give {"torque": N*m, "speed": rad/s, "mass": kg}`)
}

/** Stall current, and whether it is only an estimate. Known servos turn 41-76% of volts x stall amps into torque x speed. Without a figure take
    55%. A listing that promises more than 85% cannot be right: then the current is raised to that. */
function stallAmps(s) {
  if (!s.volts) return [s.amps ? +s.amps : null, !s.amps]
  const work = (s.listed ?? s.torque) * s.speed / s.volts      // a weak copy does not draw less
  return s.amps ? [Math.max(+s.amps, work / .85), work / .85 > s.amps] : [work / .55, true]
}
/** Least and most current without load, as shares of the stall current. */
const idleShare = s => s.idle ? s.idle.map(i => i / stallAmps(s)[0]) : IDLE[s.bus ? 'bus' : 'pwm']

/** '300 g at 4 cm' -> [torque in N*m, what it means next to the listing]. */
export function servoTest(text, listed) {
  const m = /^\s*([\d.]+)\s*(g|kg|oz|lb)\s*(?:at|@|x)\s*([\d.]+)\s*(mm|cm|m|in)\s*$/.exec(String(text).toLowerCase().replaceAll(',', '.'))
  const got = m ? 9.81 * Number(m[1]) * {g: .001, kg: 1, oz: .02835, lb: .4536}[m[2]] * Number(m[3]) * {mm: .001, cm: .01, m: 1, in: .0254}[m[4]] : NaN
  if (Number.isNaN(got)) throw new Problem(`servo test ${repr(text)}: write what it lifted and how far from the shaft, like "300 g at 4 cm"`)
  const share = got / listed.torque, facts = `${text} is ${fixed(got, 2)} N*m, ${percent(share)} of the ${fixed(listed.torque, 2)} N*m listed for the ${listed.name}`
  if (!(share >= .1 && share <= 1.6)) throw new Problem(`servo test: ${facts}. That is hard to believe. Check grams against kilograms, the distance (from the middle of the shaft), and the name of the servo`)
  return [got, `Servo test: ${facts}` + (share >= .9 ? '. As good as listed.' : share >= .6 ? '. Weaker than listed, as many copies are; everything here is computed with what you measured.'
    : '. Far below the listing: a bad copy, a supply that sags, or a different servo. Test a second one before you build with them.')
    + (share > 1.1 && listed.volts ? ` More than listed is normal at a higher voltage than the listing's ${listed.volts} V.` : '')]
}

function rgba(c, dflt = [.85, .85, .87]) {
  if (c === null || c === undefined) return [...dflt, 1]
  if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).concat(1)
  throw new Problem(`color must look like #rrggbb, got ${repr(c)}`)
}

const AXES = {roll: [1, 0, 0], pitch: [0, 1, 0], yaw: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]}
export const TRAVEL = {forward: 0, left: -90, right: 90, backward: 180}
const SHAPES = ['box', 'sphere', 'capsule', 'cylinder', 'ellipsoid'], DARK = [.13, .14, .17, 1]
const TYPE = {plane: 0, sphere: 2, capsule: 3, ellipsoid: 4, cylinder: 5, box: 6}

function vec(v, what, n = 3) {
  if (!(Array.isArray(v) && v.length === n && v.every(x => typeof x === 'number'))) throw new Problem(`${what} must be ${n} numbers in meters, got ${repr(v)}`)
  return [...v]
}

const SHAPE = ['shape', 'size', 'at', 'rotate', 'radius', 'length', 'width', 'from', 'to', 'mass', 'density', 'color', 'ghost', 'name', 'about'].sort()
const LIMB = ['name', 'links', 'mirror', 'on', 'at', 'color', 'servo', 'about'].sort(), LINK = [...SHAPE, 'axis', 'range', 'servo', 'foot', 'extra'].sort()

/** A misspelled `mass` would otherwise be a wrong robot with a right verdict. */
function knownKeys(d, allowed, where) {
  if (!isObject(d)) throw new Problem(`${where}: expected {...}, got ${repr(d)}`)
  const odd = Object.keys(d).filter(k => !allowed.includes(k)).sort()
  if (odd.length) throw new Problem(`${where}: unknown key(s) ${repr(odd)}; it can have ${repr(allowed)}`)
  for (const k of ['mirror', 'ghost']) if (typeof get(d, k, false) !== 'boolean') throw new Problem(`${where}: ${k} must be true or false without quotes, got ${repr(d[k])}`)
}

/** One solid. Sizes are full lengths in meters; a capsule/cylinder may run `from` -> `to`. */
function addShape(body, s, where, color, flip = 1) {
  const kind = get(s, 'shape', has(s, 'to') ? 'capsule' : 'box'), m = v => [v[0], v[1] * flip, v[2]]
  if (!SHAPES.includes(kind)) throw new Problem(`${where}: unknown shape ${repr(kind)}. Known: ${SHAPES.join(', ')}`)
  const g = {type: kind, rgba: rgba(s.color, color.slice(0, 3)), solid: !s.ghost}
  if (has(s, 'to')) {
    const a = m(vec(get(s, 'from', [0, 0, 0]), where)), b = m(vec(s.to, where)), d = b.map((v, i) => v - a[i]), len = norm(d)
    if (len < 1e-4) throw new Problem(`${where}: \`from\` and \`to\` are the same point`)
    const r = num(get(s, 'radius', .01), `${where} radius`)
    if (kind === 'box') {
      const w = num(get(s, 'width', 2 * r), `${where} width`)
      g.pos = a.map((v, i) => (v + b[i]) / 2); g.size = [w / 2, r, len / 2]; g.quat = zTo(d.map(v => v / len))
    } else { g.fromto = [...a, ...b]; g.size = [r] }
  } else {
    g.pos = m(vec(get(s, 'at', [0, 0, 0]), where))
    if (kind === 'sphere') g.size = [num(get(s, 'radius', .02), `${where} radius`)]
    else if (kind === 'capsule' || kind === 'cylinder') g.size = [num(get(s, 'radius', .01), `${where} radius`), num(get(s, 'length', .05), `${where} length`) / 2]
    else g.size = vec(s.size, `${where} size`).map(v => v / 2)
    if (has(s, 'rotate')) {                   // about the fixed axes, x first
      const e = vec(s.rotate, `${where} rotate`).map((v, i) => v * RAD * (i === 1 ? 1 : flip))
      g.quat = qmul(turn(2, e[2]), qmul(turn(1, e[1]), turn(0, e[0])))
    }
  }
  if (has(s, 'mass')) g.mass = num(s.mass, `${where} mass`)
  else g.density = g.solid ? num(get(s, 'density', PRINTED), `${where} density`) : 50
  body.geoms.push(g)
}

/** robot.json -> a tree of bodies. Every part is written in the robot's own frame, in its standing pose: x forward, y left, z up. */
export function buildTree(robot) {
  if (!isObject(robot)) throw new Problem('a robot is a JSON object with `body` and `limbs`')
  const known = ['about', 'body', 'color', 'limbs', 'name', 'servo', 'travel'], odd = Object.keys(robot).filter(k => !known.includes(k)).sort()
  if (odd.length) throw new Problem(`unknown key(s) ${repr(odd)}; a robot has ${repr(known)}`)
  if (!robot.body || !robot.limbs || !robot.body.length || !robot.limbs.length) throw new Problem('a robot needs `body` (list of shapes) and `limbs` (list)')
  const color = rgba(robot.color, [.93, .45, .22]), dflt = get(robot, 'servo', 'MG996R'), way = get(robot, 'travel', 'forward')
  if (!has(TRAVEL, way)) throw new Problem(`travel must be one of ${Object.keys(TRAVEL).join(', ')}`)
  const yaw = TRAVEL[way] * RAD, part = (name, pos) => ({name, pos, geoms: [], kids: [], joint: null})
  const root = part('base', [0, 0, 0]), bodies = new Map(), servos = {}
  root.quat = [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)]
  robot.body.forEach((s, i) => { knownKeys(s, SHAPE, `body[${i}]`); addShape(root, s, `body[${i}]`, color) })
  robot.limbs.forEach((limb, li) => {
    knownKeys(limb, LIMB, `limbs[${li}]`)
    const name = get(limb, 'name', `limb${li}`), links = limb.links
    if (!links || !links.length) throw new Problem(`limb ${repr(name)} needs \`links\``)
    for (const [side, flip] of limb.mirror ? [['L', 1], ['R', -1]] : [['', 1]]) {
      let parent = root
      const tail = side && '_' + side
      if (limb.on) {
        const p = bodies.has(limb.on) ? limb.on : limb.on + tail
        if (!bodies.has(p)) throw new Problem(`limb ${repr(name)} sits on ${repr(limb.on)}, which is not an earlier link. Links so far: ${[...bodies.keys()].join(', ') || 'none'}`)
        parent = bodies.get(p)
      }
      const at = vec(get(limb, 'at', [0, 0, 0]), `limb ${name} at`), col = rgba(limb.color, color.slice(0, 3))
      let pos = [at[0], at[1] * flip, at[2]]
      links.forEach((ln, k) => {
        const where = `limb ${name} link ${k}`
        knownKeys(ln, LINK, where)
        let ax = get(ln, 'axis', 'pitch')
        ax = typeof ax === 'string' && has(AXES, ax) ? AXES[ax] : vec(ax, `${where} axis`)
        const l = norm(ax)
        if (!(l >= 1e-6)) throw new Problem(`${where}: axis must not be [0, 0, 0]`)
        ax = ax.map((v, i) => v / l * (flip < 0 && i !== 1 ? -1 : 1))
        const sv = servo(get(ln, 'servo', get(limb, 'servo', dflt)))
        // the servo sits in the parent part, at the joint, its long side in the plane of the limb
        parent.geoms.push({type: 'box', pos, size: sv.size.map(v => v / 2), mass: +sv.mass, rgba: DARK, solid: false, quat: Math.abs(ax[1]) < .5 ? turn(2, PI / 2) : undefined})
        const b = part(`${name}${k}${tail}`, pos)
        if (bodies.has(b.name) || b.name === 'base') throw new Problem(`two limbs are named ${repr(name)}; give each its own name`)
        parent.kids.push(b)
        const rng = vec(get(ln, 'range', [-60, 60]), `${where} range (degrees)`, 2).map(v => v * RAD)
        if (!(rng[0] <= 0 && 0 <= rng[1])) throw new Problem(`${where}: range must include 0, the pose as drawn`)
        b.joint = {name: b.name, axis: ax, range: rng, sv}
        if (has(ln, 'to')) {
          addShape(b, {...ln, shape: get(ln, 'shape', 'capsule')}, where, col, flip)
          const to = vec(ln.to, `${where} to`)
          pos = [to[0], to[1] * flip, to[2]]
        } else pos = [0, 0, 0]
        for (let sh of [...get(ln, 'extra', []), ...has(ln, 'foot') ? [ln.foot] : []]) {
          knownKeys(sh, SHAPE, `${where} foot or extra`)
          if (!has(sh, 'at') && !has(sh, 'to')) sh = {...sh, at: [pos[0], pos[1] * flip, pos[2]]}
          addShape(b, sh, `${where} extra`, col, flip)
        }
        if (!has(ln, 'to') && !(ln.extra && ln.extra.length) && !has(ln, 'foot'))      // two servos stacked at one point: a bracket
          b.geoms.push({type: 'sphere', pos: [0, 0, 0], size: [.008], mass: .005, rgba: DARK, solid: false})
        bodies.set(b.name, b); servos[b.name] = sv; parent = b
      })
    }
  })
  return {name: get(robot, 'name', 'robot'), root, servos}
}

const BUMPS = [480, 240]                       // one height every 2.5 cm
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The tree as MuJoCo XML, with servos modelled as hobby servos: full torque at 8 degrees of error, falling to 0 at the no-load speed.
    play: degrees of free travel between every motor and its link. feet: add the sensors the search needs. balls: something to throw at it. hard: the exam's floor, four times as stiff as MuJoCo's own, with round friction.
    bumps: their height; `Runner` fills them in. */
function mjcf(t, {excludes = [], feet = null, play = 0, dt = .005, iters = [10, 10], cone = 'pyramidal', balls = 0, ball = 0, ballMass = 0, hard = false, bumps = 0} = {}) {
  const v = a => a.map(String).join(' '), out = [], firm = hard ? ' solref=".01 1"' : ''
  const body = (b, tab) => {
    out.push(`${tab}<body name="${esc(b.name)}" pos="${v(b.pos)}"${b.quat ? ` quat="${v(b.quat)}"` : ''}>`)
    const j = b.joint
    if (!j) out.push(`${tab}  <joint name="free" type="free"/>`)
    else {
      const {torque, speed} = j.sv, arm = torque * .04 / speed, damp = torque / speed, axis = `axis="${v(j.axis)}" limited="true"`
      out.push(`${tab}  <joint name="${esc(j.name)}" ${axis} range="${v(j.range)}" armature="${arm}" damping="${damp}" frictionloss="${.02 * torque}"/>`)
      if (play) out.push(`${tab}  <joint name="${esc(j.name)}_play" ${axis} range="${-play / 2 * RAD} ${play / 2 * RAD}" armature="${arm * .02}" damping="${damp * .01}"/>`)
    }
    for (const g of b.geoms) out.push(`${tab}  <geom type="${g.type}" size="${v(g.size)}" ${g.fromto ? `fromto="${v(g.fromto)}"` : `pos="${v(g.pos)}"`}${g.quat ? ` quat="${v(g.quat)}"` : ''} ${
      g.mass !== undefined ? `mass="${g.mass}"` : `density="${g.density}"`} rgba="${v(g.rgba)}" ${g.solid ? 'contype="3" conaffinity="2" friction="1 .01 .001"' : 'contype="0" conaffinity="0" group="1"'}${firm}/>`)
    for (const [i, f] of (feet || []).entries()) if (f.body === b.name) out.push(`${tab}  <site name="foot${i}" pos="${v(f.at)}" size=".001" group="4"/>`)
    for (const k of b.kids) body(k, tab + '  ')
    out.push(`${tab}</body>`)
  }
  body(t.root, '    ')
  for (let k = 0; k < balls; k++) out.push(`    <body name="ball${k}" pos="-50 ${3 * k} ${ball}"><freejoint/><geom type="sphere" size="${ball}" mass="${ballMass}" contype="3" conaffinity="3" friction=".8 .01 .001"/></body>`)
  const joints = []
  const walk = b => { if (b.joint) joints.push(b.joint); b.kids.forEach(walk) }
  walk(t.root)
  return `<mujoco model="${esc(t.name)}">
  <compiler angle="radian"/>
  <option timestep="${dt}" integrator="implicitfast" iterations="${iters[0]}" ls_iterations="${iters[1]}" cone="${hard ? 'elliptic' : cone}"${hard ? ' impratio="5"' : ''}/>
  <size memory="4M"/>
${bumps ? `  <asset><hfield name="ground_bumps" nrow="${BUMPS[1]}" ncol="${BUMPS[0]}" size="6 3 ${bumps} .05"/></asset>\n` : ''}  <worldbody>
    <geom name="ground" type="plane" size="0 0 1" contype="0" conaffinity="1" friction="1 .01 .001" rgba=".93 .94 .95 1"${firm}/>
${bumps ? `    <geom name="ground_bumps" type="hfield" hfield="ground_bumps" contype="0" conaffinity="1" friction="1 .01 .001"${firm}/>\n` : ''}${out.join('\n')}
  </worldbody>
${excludes.length ? `  <contact>\n${excludes.map(([a, b]) => `    <exclude body1="${esc(a)}" body2="${esc(b)}"/>`).join('\n')}\n  </contact>\n` : ''}  <actuator>
${joints.map(({name, sv}) => { const kp = sv.torque / (8 * RAD); return `    <general name="${esc(name)}" joint="${esc(name)}" gainprm="${kp}" biastype="affine" biasprm="0 ${-kp}" forcelimited="true" forcerange="${-sv.torque} ${sv.torque}"/>` }).join('\n')}
  </actuator>
${feet ? `  <sensor>
${feet.map((_, i) => `    <framepos name="foot${i}_pos" objtype="site" objname="foot${i}"/>`).join('\n')}
${feet.map((f, i) => `    <contact name="foot${i}_on" body1="${esc(f.body)}" body2="world"/>`).join('\n')}
    <contact name="trunk_on" body1="base" body2="world"/>
  </sensor>
` : ''}</mujoco>`
}

function compile(mj, xml) {
  try { return mj.MjModel.from_xml_string(xml) } catch (e) {
    const m = String(e?.message ?? e).replace(/^(Error: )?MuJoCo Error: (Loading error: )?(Error: )?/, '').trim()
    throw new Problem(m || 'MuJoCo cannot build this robot')
  }
}

/** Lowest world z of a geom. */
function lowest(m, d, g) {
  const R = d.geom_xmat, z = d.geom_xpos[3 * g + 2], s = m.geom_size, a = R[9 * g + 6], b = R[9 * g + 7], c = R[9 * g + 8], t = m.geom_type[g]
  const s0 = s[3 * g], s1 = s[3 * g + 1], s2 = s[3 * g + 2]
  if (t === TYPE.sphere) return z - s0
  if (t === TYPE.capsule) return z - s0 - Math.abs(c) * s1
  if (t === TYPE.cylinder) return z - Math.abs(c) * s1 - s0 * Math.sqrt(Math.max(0, 1 - c * c))
  if (t === TYPE.ellipsoid) return z - Math.hypot(a * s0, b * s1, c * s2)
  return z - Math.abs(a) * s0 - Math.abs(b) * s1 - Math.abs(c) * s2
}

/** A compiled robot, its standing pose, and what is known about its joints. Lives in the main thread; workers get `kit()`. */
export class Robot {
  constructor(mj, source, maxLoad = HOT) {
    this.mj = mj; this.source = source; this.maxLoad = maxLoad
    if (isObject(source) && has(source, 'servo_test')) {      // what the person's own servo lifted
      const {servo_test: test, ...rest} = source
      source = test ? {...rest, servo: {name: get(rest, 'servo', 'MG996R'), test}} : rest
    }
    try { this.tree = buildTree(source) } catch (e) {
      if (e instanceof Problem) throw e
      throw new Problem(`this robot.json has a value of the wrong kind (${e.message})`)
    }
    this.name = this.tree.name; this.servos = this.tree.servos; this.about = source.about || ''
    this.play = 2                             // degrees of free play in every servo: hobby gears have some
    this.fq = this.fv = 0; this.root = 1; this.excludes = []
    // parts that overlap as drawn may do so while it walks
    let m = compile(mj, mjcf(this.tree)), d = new mj.MjData(m)
    const bodies = []                         // ids are in the order the XML names them
    const walk = b => { bodies.push(b); b.kids.forEach(walk) }
    walk(this.tree.root)
    this.bodies = ['world', ...bodies.map(b => b.name)]
    d.qpos[2] += 50
    mj.mj_forward(m, d)
    const con = d.contact, pairs = new Map()
    for (let i = 0; i < d.ncon; i++) {
      const c = con.get(i), a = m.geom_bodyid[c.geom1], b = m.geom_bodyid[c.geom2]
      c.delete?.()
      if (a !== b && a && b) pairs.set(Math.min(a, b) * 1e4 + Math.max(a, b), [Math.min(a, b), Math.max(a, b)])
    }
    con.delete?.()
    this.excludes = [...pairs].sort((a, b) => a[0] - b[0]).map(([, [a, b]]) => [this.bodies[a], this.bodies[b]])
    d.delete(); m.delete()
    m = this.model = compile(mj, mjcf(this.tree, {excludes: this.excludes})); d = this.data = new mj.MjData(m)
    this.jac3 = [new mj.DoubleBuffer(3 * m.nv), new mj.DoubleBuffer(3 * m.nv)]
    this.nu = m.nu; this.nbody = m.nbody
    const js = bodies.filter(b => b.joint).map(b => b.joint)
    this.names = js.map(j => j.name)
    this.qadr = range(this.nu).map(i => 7 + i); this.dadr = range(this.nu).map(i => 6 + i)      // one hinge per body, in the same order
    this.lo = js.map(j => j.range[0]); this.hi = js.map(j => j.range[1])
    this.stall = js.map(j => +j.sv.torque); this.speed = js.map(j => +j.sv.speed)
    const amps = js.map(j => stallAmps(j.sv)[0])
    this.amps = amps.includes(null) ? null : amps
    this.idle = this.amps && js.map(j => sum(idleShare(j.sv)) / 2)
    this.tested = js.map(j => j.sv.tested).find(Boolean) || ''
    this.jbody = range(this.nu).map(i => m.jnt_bodyid[i + 1])
    this.parent = Array.from(m.body_parentid)
    const q = Float64Array.from(m.qpos0)
    q[0] = q[1] = 0; q[2] = 5
    d.qpos.set(q); mj.mj_forward(m, d)
    const names = [{solid: false}, ...bodies.flatMap(b => b.geoms)]
    this.solid = range(m.ngeom).filter(g => names[g].solid)
    if (!this.solid.length) throw new Problem('nothing on the robot can touch the floor')
    q[2] = 5 - min(this.solid.map(g => lowest(m, d, g))) + .001
    this.home = q; this.bent = false
    this.pose(q)
    // `height` is that of the trunk. Its frame may lie on the floor or above its back: then `lift` is what is missing to the middle of the trunk
    const trunk = this.solid.filter(g => m.geom_bodyid[g] === 1), mid = trunk.length ? (min(trunk.map(g => lowest(m, d, g))) + max(trunk.map(g => 2 * d.geom_xpos[3 * g + 2] - lowest(m, d, g)))) / 2 : d.subtree_com[5]
    this.lift = .6 * mid < q[2] && q[2] < 1.6 * mid ? 0 : mid - q[2]
    this.findFeet(); this.bend(); this.pose(this.home)
    this.height = d.xpos[5] + this.lift; this.leans = d.subtree_com[4] - this.home[1]; this.baseY = d.xpos[4]
    const gx = a => this.solid.map(g => d.geom_xpos[3 * g + a])
    this.size = Math.max(ptp(gx(0)), ptp(gx(1)), max(this.solid.map(g => d.geom_xpos[3 * g + 2] + m.geom_rbound[g])), .05)
    this.mass = m.body_subtreemass[1]
    this.R0 = Array.from(d.xmat.subarray(9, 18)); this.yaw0 = Math.atan2(this.R0[3], this.R0[0])
    this.findFeet(); this.mirror()
    this.footSites = this.feet.map(({b, p}) => ({body: this.bodies[b], at: this.toLocal(b, p)}))
    this.P0 = {xpos: Array.from(d.xpos), xquat: Array.from(d.xquat)}
  }

  delete() { for (const o of [...this.jac3, this.data, this.model]) o.delete() }
  pose(q) { this.data.qpos.set(q); this.mj.mj_forward(this.model, this.data) }
  toLocal(b, p) { const R = this.data.xmat, x = this.data.xpos, d = [0, 1, 2].map(i => p[i] - x[3 * b + i]); return [0, 1, 2].map(k => sum([0, 1, 2].map(i => R[9 * b + 3 * i + k] * d[i]))) }
  toWorld(b, v) { const R = this.data.xmat, x = this.data.xpos; return [0, 1, 2].map(i => x[3 * b + i] + sum([0, 1, 2].map(k => R[9 * b + 3 * i + k] * v[k]))) }
  /** How point p of body b moves (and turns) with each joint: two lists of 3 rows. */
  jacobian(b, p) {
    this.mj.mj_jac(this.model, this.data, this.jac3[0], this.jac3[1], p, b)
    const nv = this.model.nv, [J, Jr] = this.jac3.map(x => { const v = x.GetView(); return [0, 1, 2].map(i => this.dadr.map(a => v[i * nv + a])) })
    return [J, Jr]
  }

  /** A foot is an end of the tree whose lowest point stands on the floor (within 15% of height). */
  findFeet() {
    const {model: m, data: d} = this, under = (c, b) => { while (c > 0) { c = this.parent[c]; if (c === b) return true } return false }
    this.feet = []; this.jac = []; this.jacr = []
    this.axes = range(this.nu).map(j => Array.from(d.xaxis.subarray(3 * j + 3, 3 * j + 6)))
    for (let b = 2; b < m.nbody; b++) {
      if (range(m.nbody).some(c => under(c, b))) continue                  // every link has a joint, so a foot has nothing below it
      const gs = this.solid.filter(g => m.geom_bodyid[g] === b)
      if (!gs.length) continue
      let g = gs[0]
      for (const x of gs) if (lowest(m, d, x) < lowest(m, d, g)) g = x
      const z = lowest(m, d, g)
      if (z < .15 * (this.home[2] + this.lift) + .004) this.feet.push({b, p: [d.geom_xpos[3 * g], d.geom_xpos[3 * g + 1], z]})
    }
    for (const {b, p} of this.feet) { const [J, Jr] = this.jacobian(b, p); this.jac.push(J); this.jacr.push(Jr) }
  }

  /** Can this foot be pulled up without swinging it forward or tilting it? If not, the leg is straight. */
  straight(J, Jr) {
    const use = range(this.nu).filter(j => Math.abs(this.axes[j][1]) * (Math.max(...J.map(r => Math.abs(r[j]))) > 1e-6) > .7)
    if (use.length < 2) return false
    const h = this.home[2] + this.lift, hold = [use.map(j => J[0][j])]
    if (use.length >= 3) hold.push(use.map(j => Jr[1][j] * h))
    let up = use.map(j => J[2][j])
    // take out what the held rows can do (least squares; a direction a thousand times weaker than the other counts as none)
    const {w, V} = eigh(hold.map(a => hold.map(b => dot(a, b)))), top = max(w)
    for (let k = 0; k < w.length; k++) {
      if (w[k] <= 1e-6 * top) continue
      const u = use.map((_, j) => sum(hold.map((r, i) => r[j] * V[i][k])) / Math.sqrt(w[k])), c = dot(u, up)
      up = up.map((v, j) => v - c * u[j])
    }
    return norm(up) < .12 * h
  }

  /** A straight leg cannot shorten, so it cannot step. If the legs stand straight, bend them a little: feet flat, straight below where they
      were, `depth` of body height closer. */
  bend(depth = .07) {
    if (!this.feet.length || !this.jac.every((J, i) => this.straight(J, this.jacr[i]))) return
    const {mj, model: m, data: d, home, nu} = this, H = home[2] + this.lift, half = range(nu).map(j => (this.lo[j] + this.hi[j]) / 2), best = home.slice()
    const lim = (v, j) => clip(v, this.lo[j], this.hi[j])
    for (const [f, {b, p}] of this.feet.entries()) {
      const use = range(nu).map(j => +(Math.max(...this.jac[f].map(r => Math.abs(r[j]))) > 1e-6)), knee = this.axes.map(a => +(Math.abs(a[1]) > .7))
      this.pose(home)
      const R0 = Array.from(d.xmat.subarray(9 * b, 9 * b + 9)), local = this.toLocal(b, p), goal = [p[0], p[1], p[2] + depth * H]
      let found = null
      for (let trial = 0; trial < 12; trial++) {
        const rng = new Rng(trial), q = home.slice()
        for (let j = 0; j < nu; j++) q[7 + j] = lim(q[7 + j] + (trial ? rng.uniform(-.6, .6) : .25 * Math.sign(half[j])) * knee[j] * use[j], j)
        let e
        for (let it = 0; it < 80; it++) {
          d.qpos.set(q); mj.mj_kinematics(m, d); mj.mj_comPos(m, d)
          const at = this.toWorld(b, local), [Jp, Jr] = this.jacobian(b, at), R = d.xmat.subarray(9 * b, 9 * b + 9)
          const E = (i, k) => R0[3 * i] * R[3 * k] + R0[3 * i + 1] * R[3 * k + 1] + R0[3 * i + 2] * R[3 * k + 2]
          const rot = [E(2, 1) - E(1, 2), E(0, 2) - E(2, 0), E(1, 0) - E(0, 1)]
          const J = [...Jp, ...Jr.map(r => r.map(v => .1 * v))].map(r => r.map((v, j) => v * use[j]))
          e = [...goal.map((v, i) => v - at[i]), ...rot.map(v => .05 * v)]
          if (norm(e) < 1e-4) break
          const x = solve(J.map(a => J.map(c => dot(a, c))).map((r, i) => (r[i] += 1e-5, r)), e.map(v => [v])).map(r => r[0])
          for (let j = 0; j < nu; j++) q[7 + j] = lim(q[7 + j] + sum(J.map((r, i) => r[j] * x[i])), j)
        }
        let cost = max(range(nu).map(j => Math.abs(q[7 + j] - home[7 + j])))
        // knees may bend either way; prefer the way the joint limits suggest
        cost -= .2 * (sum(range(nu).map(j => Math.sign(half[j]) * (q[7 + j] - home[7 + j]) * use[j])) > 0)
        if (norm(e) < .01 * H && (!found || cost < found.cost)) { found = {cost, q}; if (!trial) break }
      }
      if (!found) return
      for (let j = 0; j < nu; j++) if (use[j]) best[7 + j] = found.q[7 + j]
    }
    this.pose(best)
    best[2] += .001 - min(this.solid.map(g => lowest(m, d, g)))
    this.home = best; this.bent = true
  }

  /** Find each joint's left-right twin about the vertical plane through the travel direction. */
  mirror() {
    const {data: d, nu: n} = this, c = this.baseY, at = (a, i) => [a[3 * i], a[3 * i + 1] - c, a[3 * i + 2]], far = (a, b) => Math.hypot(a[0] - b[0], a[1] + b[1], a[2] - b[2])
    const depth = this.jbody.map(b => { let k = 0; while (b > 0) { b = this.parent[b]; k++ } return k }), tol = .03 * this.size + .002
    const P = range(n).map(i => at(d.xanchor, i + 1)), T = this.jbody.map(b => at(d.subtree_com, b))      // where the limb goes, not only where it starts
    this.twin = Array(n).fill(-1); this.twinSign = Array(n).fill(1)
    for (let i = 0; i < n; i++) {
      let best = Infinity
      for (let k = 0; k < n; k++) {
        if (depth[k] !== depth[i]) continue
        const e = far(P[k], P[i]) + far(T[k], T[i]), a = this.axes[i], b = this.axes[k], s = -a[0] * b[0] + a[1] * b[1] - a[2] * b[2]
        if (e < 2 * tol && Math.abs(s) > .95 && e < best) { best = e; this.twin[i] = k; this.twinSign[i] = Math.sign(s) }
      }
    }
    for (let i = 0; i < n; i++) if (this.twin[i] >= 0 && this.twin[this.twin[i]] !== i) this.twin[i] = -1
    const leg = range(n).map(j => !this.jac.length || this.jac.some(J => J.some(r => Math.abs(r[j]) > 1e-6)))
    // a stray neck may have no twin; a leg joint may not
    this.symmetric = leg.every((l, j) => !l || this.twin[j] >= 0) && this.twin.filter(t => t >= 0).length / n >= .75
  }

  /** Everything a worker needs to run walks: numbers, and the model as XML in its versions. */
  kit() {
    if (this.kit_) return this.kit_
    const {nu, nbody, qadr, dadr, lo, hi, stall, speed, amps, idle, yaw0, height, lift} = this, o = {excludes: this.excludes, feet: this.footSites}
    const loose = {qadr: qadr.map((_, i) => 7 + 2 * i), dadr: dadr.map((_, i) => 6 + 2 * i), home: new Float64Array(7 + 2 * nu)}
    loose.home.set(this.home.subarray(0, 7))
    for (let i = 0; i < nu; i++) loose.home[7 + 2 * i] = this.home[7 + i]
    const fine = {dt: .001, iters: [50, 30]}
    return this.kit_ = {nu, nbody, nf: this.feet.length, lo, hi, stall, speed, amps, idle, yaw0, height, lift, models: {
      tight: {xml: mjcf(this.tree, o), qadr, dadr, home: this.home},
      loose: {xml: mjcf(this.tree, {...o, play: this.play}), ...loose},
      hard: {xml: mjcf(this.tree, {...o, play: this.play, hard: true}), ...loose},
      bumps: {xml: mjcf(this.tree, {...o, play: this.play, hard: true, bumps: EXAM.bump}), ...loose, bumps: true},
      fine: {xml: mjcf(this.tree, {...o, dt: .001, iters: [100, 50], cone: 'elliptic'}), qadr, dadr, home: this.home},
      play1: {xml: mjcf(this.tree, {...o, play: this.play, ...fine}), ...loose},
      play2: {xml: mjcf(this.tree, {...o, play: 2 * this.play, ...fine}), ...loose}}}
  }
}

// ------------------------------------------------------------------ simulation: one gait in one world (runs in the workers)

// what a walk returns, in this order; then per foot `down`, per joint `torque_max` and `torque_rms`
const KITS = 16                               // robots a worker remembers; Runner and Pool must forget the same ones
const METRICS = ['distance', 'side', 'seconds', 'fell', 'turn', 'tilt', 'power', 'slip', 'drag', 'yaw', 'dx', 'dy', 'amps', 'amps_max'], NM = METRICS.length

/** Runs walks with models it compiles once and keeps. A walk: {model, gait, seconds, world, lat, seed, tilt, noise, push, D, stick, hold, lead, shift, script, path, low}.
    push: [step, vx, vy, steps it is spread over]. shift: what to add to the start pose: x, y, z, joints. script: joint targets per step instead of a gait.
    path: also return x, y, height, heading and uprightness after every step. trace: instead of path, all positions at every n-th step of the physics. low: a trunk below this share of its height has fallen.
    stick: commands of `hold` steps each; before them the robot walks `lead` steps straight ahead, and dx, dy and yaw count from there. */
export class Runner {
  constructor(mj) { this.mj = mj; this.kits = new Map(); this.ready = new Map() }

  add(id, kit) {
    if (this.kits.has(id)) return
    while (this.kits.size >= KITS) this.drop(this.kits.keys().next().value)      // a page may try many robots; keep the last few
    this.kits.set(id, kit)
  }
  free(key) { const v = this.ready.get(key); this.ready.delete(key); v.d.delete(); v.m.delete() }
  drop(id) { for (const key of [...this.ready.keys()]) if (key.startsWith(id + ' ')) this.free(key); this.kits.delete(id) }
  close() { for (const id of [...this.kits.keys()]) this.drop(id) }

  get(id, name) {
    const key = id + ' ' + name, old = this.ready.get(key)
    if (old) { this.ready.delete(key); this.ready.set(key, old); return old }                // the one not used for longest goes first
    while (this.ready.size >= 20) this.free(this.ready.keys().next().value)                  // 5 MB each
    const src = this.kits.get(id).models[name], m = compile(this.mj, src.xml), d = new this.mj.MjData(m)
    if (src.bumps) {
      const rng = new Rng(11), h = Float64Array.from({length: BUMPS[0] * BUMPS[1]}, () => rng.uniform()), a = min(h), b = max(h)
      m.hfield_data.set(h.map(v => (v - a) / (b - a)))
    }
    // the worlds change these; keep what the model says
    const base = {friction: m.geom_friction.slice(), mass: m.body_mass.slice(), inertia: m.body_inertia.slice(), ipos: m.body_ipos.slice(), force: m.actuator_forcerange.slice(), gain: m.actuator_gainprm.slice(), bias: m.actuator_biasprm.slice()}
    const v = {...src, m, d, base, nsub: Math.max(1, Math.round(CTRL_DT / m.opt.timestep)), world: null}
    this.ready.set(key, v)
    return v
  }

  /** A copy of the robot with different friction, mass and motor strength. */
  enter(v, w) {
    if (v.world === w) return
    const {m, base: b} = v, fr = m.geom_friction, mass = m.body_mass, I = m.body_inertia
    v.world = w
    fr.set(b.friction); mass.set(b.mass); I.set(b.inertia); m.body_ipos.set(b.ipos); m.actuator_forcerange.set(b.force); m.actuator_gainprm.set(b.gain); m.actuator_biasprm.set(b.bias)
    if (!w) return
    for (let g = 0; g < fr.length; g += 3) fr[g] = w.friction
    for (let i = 0; i < mass.length; i++) { mass[i] *= w.mass[i]; for (let k = 0; k < 3; k++) I[3 * i + k] *= w.mass[i] }
    if (w.load) {                             // something strapped to the trunk: {kg, at}, `at` in the trunk's own frame
      const old = mass[1], {kg, at} = w.load, away = at.map((v, k) => v - m.body_ipos[3 + k]), far = dot(away, away)
      for (let k = 0; k < 3; k++) { m.body_ipos[3 + k] += away[k] * kg / (old + kg); I[3 + k] += old * kg / (old + kg) * far }
      mass[1] = old + kg
    }
    const F = m.actuator_forcerange, G = m.actuator_gainprm, B = m.actuator_biasprm, ng = G.length / m.nu, nb = B.length / m.nu
    for (let i = 0; i < m.nu; i++) { const s = w.motor[i], k = s * (w.stiff || 1); F[2 * i] *= s; F[2 * i + 1] *= s; G[ng * i] *= k; B[nb * i + 1] *= k }
  }

  walk(id, w) {
    const kit = this.kits.get(id), v = this.get(id, w.model || 'tight'), {mj} = this, {m, d, nsub, qadr, dadr} = v, {nu, nf, lo, hi, stall, speed, amps, idle, height, lift} = kit
    this.enter(v, w.world || null)
    mj.mj_resetData(m, d)
    // views into MuJoCo's memory; compiling a model can move it, stepping cannot
    const qpos = d.qpos, qvel = d.qvel, ctrl = d.ctrl, warm = d.qacc_warmstart, sen = d.sensordata
    const rng = w.seed === undefined ? null : new Rng(w.seed), noise = w.noise || 0
    qpos.set(v.home)
    if (w.tilt) for (let j = 0; j < nu; j++) qpos[qadr[j]] += w.tilt * rng.normal()
    if (w.shift) { for (let i = 0; i < 3; i++) qpos[i] += w.shift[i]; for (let j = 0; j < nu; j++) qpos[qadr[j]] += w.shift[3 + j] }
    const steps = Math.round(w.seconds / CTRL_DT), script = w.script || null, low = (w.low ?? .45) * height, stiff = w.world?.stiff || 1, g = w.gait || [0], freq = g[0], D = w.D || null
    let feels = false
    if (!script) for (let j = 0; j < nu; j++) for (let s = NW; s < W; s++) if (g[1 + j * W + s] !== 0) feels = true
    const lat = w.lat || 0, hist = new Float64Array(4 * nu), u = new Float64Array(nu), kp = new Float64Array(nu), back = new Float64Array(nu), home = new Float64Array(nu)
    const N0 = NM + nf + 2 * nu, out = new Float64Array(N0 + (w.path ? 5 * steps : w.trace ? m.nq * Math.ceil(steps * nsub / w.trace) : 0)), down = out.subarray(NM, NM + nf), top = out.subarray(NM + nf, NM + nf + nu), sq = out.subarray(NM + nf + nu, N0)
    for (let j = 0; j < nu; j++) { kp[j] = stall[j] / (8 * RAD) * stiff; back[j] = stall[j] / speed[j]; home[j] = v.home[qadr[j]] }
    const foot = new Float64Array(2 * nf), path = new Float64Array(nf), on = new Float64Array(nf), stick = [1, 0, 0, 1]
    const lead = w.lead || 0, cy = Math.cos(kit.yaw0), sy = Math.sin(kit.yaw0), h0 = Math.cos(kit.yaw0 / 2), h3 = -Math.sin(kit.yaw0 / 2)
    const sg = new Float64Array(NS), sn = new Float64Array(NS)
    const rec = w.record ? new Float64Array(steps * nsub * m.nq) : null
    const feel = () => {                      // posture in the travel frame: x is the way it goes, whatever the body faces
      const a = qpos[3], b = qpos[4], c = qpos[5], e = qpos[6], qw = a * h0 - e * h3, qx = b * h0 + c * h3, qy = c * h0 - b * h3, qz = a * h3 + e * h0
      sg[0] = Math.atan2(2 * (qw * qx + qy * qz), 1 - 2 * (qx * qx + qy * qy))
      sg[1] = Math.asin(clip(2 * (qw * qy - qz * qx), -1, 1))
      sg[2] = Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz))
      sg[3] = cy * qvel[3] - sy * qvel[4]; sg[4] = sy * qvel[3] + cy * qvel[4]; sg[5] = qvel[5]
    }
    feel()
    let fell = 0, tAlive = 0, dist = 0, side = 0, turned = 0, tilt = 0, power = 0, slip = 0, drag = 0, yaw = 0, last = 0, ref = 0, ampSum = 0, ampMax = 0, x0 = qpos[0], y0 = qpos[1], x = x0, y = y0
    for (let k = 0; k < steps; k++) {
      const t = k * CTRL_DT, a = 2 * PI * freq * t, s1 = Math.sin(a), c1 = Math.cos(a), s2 = Math.sin(2 * a), c2 = Math.cos(2 * a)
      let ramp = Math.min(1, t / .4), e0 = 0, e1 = 0, e2 = 0
      if (D) {                                // a command takes effect over 0.4 s; walking and turning at once turns less sharply
        const at = 4 * Math.floor((k - lead) / (w.hold || steps))
        if (lead && k === lead) { x0 = qpos[0]; y0 = qpos[1]; yaw = 0 }
        for (let i = 0; i < 4; i++) stick[i] += clip((k < lead ? AHEAD[i] : w.stick[at + i]) - stick[i], -CTRL_DT / .4, CTRL_DT / .4)
        e0 = stick[0] - 1; e1 = stick[1]; e2 = stick[2] * (1 - .6 * Math.abs(stick[0])); ramp *= stick[3]
      }
      if (feels) {
        for (let i = 0; i < NS; i++) sn[i] = noise ? sg[i] + noise * (i < 3 ? 1 : 5) * rng.normal() : sg[i]
        if (D) { if (Math.abs(e2) > .02) ref = sn[2]; sn[2] = wrap(sn[2] - ref) }      // while it turns, any heading is the right one
        for (let i = 0; i < NS; i++) sn[i] = clip(sn[i] * SIG_SCALE[i], -1, 1)
      }
      const now = hist.subarray((k & 3) * nu, (k & 3) * nu + nu)
      if (script) for (let j = 0, at = nu * Math.min(k, script.length / nu - 1); j < nu; j++) now[j] = clip(script[at + j], lo[j], hi[j])
      else for (let j = 0; j < nu; j++) {
        const o = 1 + j * W
        let s = g[o] + g[o + 1] * s1 + g[o + 2] * c1 + g[o + 3] * s2 + g[o + 4] * c2
        if (D) for (let c = 0; c < 3; c++) {
          const e = c === 0 ? e0 : c === 1 ? e1 : e2, i = c * NW * nu + j
          if (e) s += e * (D[i] + D[i + nu] * s1 + D[i + 2 * nu] * c1 + D[i + 3 * nu] * s2 + D[i + 4 * nu] * c2)
        }
        s = home[j] + ramp * s
        if (feels) for (let i = 0; i < NS; i++) s += g[o + NW + i] * sn[i]
        now[j] = clip(s, lo[j], hi[j])
      }
      const from = Math.max(0, k - lat) & 3
      for (let j = 0; j < nu; j++) ctrl[j] = u[j] = hist[from * nu + j]
      if (w.push && k >= w.push[0] && k < w.push[0] + (w.push[3] || 1)) { qvel[0] += w.push[1]; qvel[1] += w.push[2] }
      warm.fill(0)                            // each control step starts afresh, as in Python's rollouts
      let pw = 0, am = 0, tr = 0
      path.fill(0); on.fill(0)
      for (let s = 0; s < nsub; s++) {
        mj.mj_step(m, d)
        if (rec) rec.set(qpos, (k * nsub + s) * m.nq)
        if (w.trace && (k * nsub + s) % w.trace === 0) out.set(qpos, N0 + (k * nsub + s) / w.trace * m.nq)
        for (let j = 0; j < nu; j++) {        // what the shaft delivers (and what heats the motor): drive minus back-EMF
          const S = stall[j], vj = qvel[dadr[j]], tq = clip(clip(kp[j] * (u[j] - qpos[qadr[j]]), -S, S) - back[j] * vj, -S, S), at = Math.abs(tq)
          if (at > top[j]) top[j] = at
          sq[j] += tq * tq / nsub; pw += at * Math.abs(vj)
          if (amps) am += (idle[j] + (1 - idle[j]) * at / S) * amps[j]
        }
        for (let i = 0; i < nf; i++) {
          const fx = sen[3 * i], fy = sen[3 * i + 1], c = sen[3 * nf + i] > 0
          if (s) { path[i] += Math.hypot(fx - foot[2 * i], fy - foot[2 * i + 1]); if (c) on[i]++ }
          if (c) down[i] += 1 / nsub
          foot[2 * i] = fx; foot[2 * i + 1] = fy
        }
        if (sen[4 * nf] > 0) tr++
      }
      if (nsub > 1 && nf) { let s = 0; for (let i = 0; i < nf; i++) s += path[i] / (CTRL_DT * (nsub - 1) / nsub) * on[i] / (nsub - 1); slip += s / nf }
      drag += tr / nsub; power += pw / nsub; am /= nsub; ampSum += am
      if (am > ampMax) ampMax = am
      feel()
      const up = Math.cos(sg[0]) * Math.cos(sg[1]), z = qpos[2] + lift * up
      x = qpos[0]; y = qpos[1]
      if (!(up > .5 && z > low && z < 2.2 * height + .05)) { fell = 1; if (rec) for (let i = (k + 1) * nsub; i < steps * nsub; i++) rec.copyWithin(i * m.nq, (i - 1) * m.nq, i * m.nq); if (k < lead) { x0 = x; y0 = y; yaw = 0 } break }
      tAlive += CTRL_DT; dist = x - x0; side = Math.abs(y - y0); turned += Math.abs(sg[2]); yaw += wrap(sg[2] - last); last = sg[2]; tilt += 1 - up
      if (w.path) out.set([x, y, z, yaw, up], N0 + 5 * k)
    }
    const n = Math.max(1, tAlive / CTRL_DT)
    out.set([dist, side, tAlive, fell, turned / n, tilt / n, power / n, slip / n, drag / n, yaw, x - x0, y - y0, ampSum / n, ampMax])
    for (let i = 0; i < nf; i++) down[i] /= n
    for (let j = 0; j < nu; j++) sq[j] = Math.sqrt(sq[j] / n)
    return rec ? {out, rec} : out
  }
}

function unpack(a, nf, nu) {
  const o = {}
  for (let i = 0; i < NM; i++) o[METRICS[i]] = a[i]
  o.fell = a[3] > 0; o.down = a.subarray(NM, NM + nf); o.torque_max = a.subarray(NM + nf, NM + nf + nu); o.torque_rms = a.subarray(NM + nf + nu, NM + nf + 2 * nu); o.path = a.subarray(NM + nf + 2 * nu)
  return o
}

// ------------------------------------------------------------------ gait: a sine per joint + posture feedback

// Inside, a gait is one flat array: steps per second, then per joint off, sin, cos, sin2, cos2 and six posture gains.
const flat = g => Float64Array.from([g.freq, ...g.off.flatMap((_, j) => [...WAVES.map(h => g[h][j]), ...g.fb[j]])])
function open(a) {
  const n = (a.length - 1) / W, o = {}
  WAVES.forEach((h, c) => { o[h] = range(n).map(j => a[1 + j * W + c]) })
  o.fb = range(n).map(j => Array.from(a.subarray(1 + j * W + NW, 1 + j * W + W))); o.freq = a[0]
  return o
}
const hertz = (x, fMax) => fMax * (.12 + .88 / (1 + Math.exp(-x)))
const unhertz = (f, fMax) => { const r = clip((f / fMax - .12) / .88, .02, .98); return Math.log(r / (1 - r)) }

/** Maps the few numbers that are searched to a gait; the last of them is the frequency. */
class Rows {
  get dim() { return this.M.length + 1 }
  expand(x, fMax) {
    const g = new Float64Array(1 + this.n * W)
    g[0] = hertz(x[this.M.length], fMax)
    for (let i = 0; i < this.M.length; i++) { const r = this.M[i], v = x[i]; for (let k = 0; k < r.length; k++) if (r[k]) g[k + 1] += v * r[k] }
    return g
  }
  encode(g, fMax) { return Float64Array.from([...encodeRows(this.M, g.subarray(1)), unhertz(g[0], fMax)]) }
}

/** Every joint's own numbers. mode 'alternate': the right side does what the left did half a step ago. 'together': both at once. 'free': no symmetry. */
export class Layout extends Rows {
  constructor(r, mode, feedback) {
    super()
    const n = this.n = r.nu, half = mode === 'alternate' ? -1 : 1, done = new Set()
    this.mode = mode; this.feedback = feedback; this.M = []
    for (let i = 0; i < n; i++) {
      if (done.has(i)) continue
      const amp = Math.min((r.hi[i] - r.lo[i]) / 2, 1), off = Math.max(.1, Math.min(r.hi[i], 1, -r.lo[i])), t = r.twin[i], s = r.twinSign[i], tie = mode !== 'free' && r.symmetric && t >= 0
      for (let c = 0; c < W; c++) {
        if (c >= NW && !feedback) continue
        const v = new Float64Array(n * W), size = c === 0 ? off * .5 : c < 3 ? amp * .5 : c < 5 ? amp * .3 : .5
        v[i * W + c] = size
        if (tie) {
          const f = c === 0 || c === 3 || c === 4 ? s : c < 3 ? s * half : s * ODD[c - NW]
          if (t === i) { if (f < 0) continue } else v[t * W + c] = f * size
        }
        this.M.push(v)
      }
      done.add(i)
      if (tie) done.add(t)
    }
  }
}

/** The first, coarse search: a couple of dozen numbers about feet, not joints. How far they step, how high, how much the body sways, where they
    stand, and how they shift when the body tilts. Each leg's Jacobian turns a foot motion into joint angles, so any leg works. */
export class FootLayout extends Rows {
  constructor(r, mode, phases, feedback) {
    super()
    const n = this.n = r.nu, h = r.height, J = r.jac, F = range(r.feet.length), rows = this.M = [], x0 = []
    this.mode = mode; this.feedback = feedback
    const own = range(n).map(j => F.filter(i => Math.max(...J[i].map(q => Math.abs(q[j]))) > 1e-6).length === 1)      // moves exactly one foot
    const P = r.feet.map(({p}) => p.map((v, k) => v - r.home[k])), far = Math.max(...P.map(p => Math.abs(p[0])), 1e-6), deep = ptp(P.map(p => p[0])) > .1 * h
    const side = P.map(p => Math.abs(p[1]) < .02 * r.size ? 0 : Math.sign(p[1])), front = P.map(p => deep ? p[0] / far : 0), long = front.some(v => v)
    const inv = F.map(i => {
      const Jr = J[i].map(q => q.map((v, j) => own[j] ? v : 0)), lam = (.12 * Math.max(...range(n).map(j => norm(Jr.map(q => q[j]))), 1e-6)) ** 2
      return pinv(Jr, () => lam)
    })
    const X = 0, Y = 1, Z = 2
    const add = (start, size, parts) => {     // parts: column, axis, weight per foot
      const v = new Float64Array(n * W)
      for (const [col, ax, wt] of parts) for (const i of F) for (let j = 0; j < n; j++) v[j * W + col] += inv[i][j][ax] * wt(i) * size
      if (v.some(q => Math.abs(q) > 1e-9)) { rows.push(v); x0.push(start) }
    }
    const c = i => Math.cos(phases[i]), s = i => Math.sin(phases[i]), c2 = i => Math.cos(2 * phases[i]), s2 = i => Math.sin(2 * phases[i]), one = () => 1, neg = f => i => -f(i)
    // with a = wt + phase: x = -stride cos a, z = lift sin a, so the foot is up while it swings forward
    add(1, .24 * h, [[2, X, neg(c)], [1, X, s]])
    add(1, .12 * h, [[1, Z, c], [2, Z, s]])
    add(0, .06 * h, [[2, Z, c], [1, Z, neg(s)]])
    add(0, .05 * h, [[3, Z, c2], [4, Z, s2]])
    add(0, .05 * h, [[4, Z, c2], [3, Z, neg(s2)]])
    add(0, .06 * h, [[3, X, c2], [4, X, s2]])
    if (mode === 'alternate' && F.length < 4) {      // sway: all feet left, then right, once per step cycle
      add(0, .12 * h, [[1, Y, one]])
      add(0, .12 * h, [[2, Y, one]])
    }
    add(0, .10 * h, [[0, X, one]])
    add(0, .10 * h, [[0, Y, i => side[i]]])
    add(0, .10 * h, [[0, Z, one]])
    if (long) {
      add(0, .08 * h, [[0, Z, i => front[i]]])
      add(0, .12 * h, [[1, X, i => s(i) * front[i]], [2, X, i => -c(i) * front[i]]])
    }
    if (feedback) {
      for (const k of [0, 3]) {               // angle, then its rate
        add(0, .5 * h, [[5 + k, Y, one]])     // tipping sideways: put the feet there
        add(0, .5 * h, [[5 + k, Z, i => side[i]]])
        add(0, .5 * h, [[6 + k, X, one]])
        if (long) add(0, .5 * h, [[6 + k, Z, i => front[i]]])
        add(0, .3 * h, [[7 + k, X, i => side[i]]])      // turning: longer push on one side
      }
      const near = b => norm([0, 1, 2].map(k => r.model.body_pos[3 * b + k])) < .15 * h      // a two-axis ankle: the joint before is that close
      for (const [col, ax] of [[5, X], [6, Y]]) {        // flat feet: ankles answer body tilt directly
        const v = new Float64Array(n * W)
        for (const {b} of r.feet) for (let j = 0; j < n; j++)
          if (own[j] && (r.jbody[j] === b || r.jbody[j] === r.parent[b] && near(b))) v[j * W + col] = .5 * r.axes[j][ax]
        if (F.length < 4 && v.some(q => Math.abs(q) > 1e-6)) { rows.push(v); x0.push(0) }
      }
    }
    if (own.some(o => !o)) {                  // spine, neck, tail: their own sines
      for (const v of new Layout(r, r.symmetric ? mode : 'free', false).M)
        if (v.every((q, k) => !q || !own[Math.floor(k / W)] && (k % W === 1 || k % W === 2))) { rows.push(v); x0.push(0) }
    }
    this.x0 = x0
  }
}

/** Group positions that are closer than tol; returns the group number of each, in order. */
function lanes(v, tol) {
  const o = order(v), g = Array(v.length).fill(0)
  let k = 0
  for (let i = 1; i < o.length; i++) { if (v[o[i]] - v[o[i - 1]] > tol) k++; g[o[i]] = k }
  return g
}

/** Which left-right symmetry a phase pattern has. */
function footMode(r, P, ph) {
  if (!r.symmetric) return 'free'
  const d = P.map((p, i) => {
    const e = P.map(q => Math.hypot(q[0] - p[0], q[1] + p[1]))
    return Math.cos(ph[i] - ph[e.indexOf(min(e))])
  })
  return min(d) > .99 ? 'together' : max(d) < -.99 ? 'alternate' : 'free'
}

/** Starting ideas, one island each: {label, lay, x}. */
export function seeds(r, feedback, fMax) {
  const F = r.feet, out = []
  if (F.length >= 2) {
    const P = F.map(({p}) => p.map((v, k) => v - r.home[k])), row = lanes(P.map(p => -p[0]), .08 * r.size), col = lanes(P.map(p => -p[1]), .08 * r.size)
    for (const c of new Set(col)) {           // row: how manieth in its own column, front first
      const i = range(F.length).filter(k => col[k] === c)
      order(i.map(k => -P[k][0])).forEach((k, at) => { row[i[k]] = at })
    }
    const nr = max(row) + 1, pats = {alternate: row.map((v, i) => PI * ((v + col[i]) % 2))}      // chessboard: trot, tripod, or left-right-left
    if (nr > 1) {
      pats.wave = row.map((v, i) => PI * col[i] - 2 * PI * v / nr * (nr === 2 ? .5 : 1))
      pats.bound = row.map(v => PI * (v % 2))
    } else pats.hop = row.map(() => 0)
    // slower patterns for small tall robots, faster for low ones: a leg swings like a pendulum
    const f0 = clip(.5 / Math.sqrt(r.height), .7, .75 * fMax)
    for (const [k, ph] of Object.entries(pats)) for (const q of k === 'alternate' ? [.8, 1.4] : [1]) {
      const lay = new FootLayout(r, footMode(r, P, ph), ph, feedback)
      if (lay.M.length) out.push({label: `${k} ${fixed(q * f0, 1)} Hz`, lay, x: [...lay.x0, unhertz(q * f0, fMax)]})
    }
    const lay = new FootLayout(r, footMode(r, P, pats.alternate), pats.alternate, feedback)
    if (lay.M.length) out.push({label: 'small steps', lay, x: [...lay.x0.map((v, i) => i ? v : .4 * v), unhertz(1.4 * f0, fMax)]})
  } else {                                    // no legs: a wave that runs along the body
    r.pose(r.home)
    const x = range(r.nu).map(j => r.data.xanchor[3 * j + 3]), x0 = min(x), L = Math.max(ptp(x), .05)
    for (const k of [1, 1.6]) for (const mode of ['together', 'alternate']) {
      const lay = new Layout(r, r.symmetric ? mode : 'free', feedback), g = new Float64Array(1 + r.nu * W)
      g[0] = 1.2
      x.forEach((v, j) => { const a = 2 * PI * k * (v - x0) / L; g[2 + j * W] = .35 * Math.cos(a); g[3 + j * W] = .35 * Math.sin(a) })
      if (lay.dim > 1) out.push({label: `ripple x${k} ${mode}`, lay, x: lay.encode(g, fMax)})
    }
  }
  return out
}

// ------------------------------------------------------------------ search

/** Meters per second in body lengths, minus falling, drifting, wobbling and waste. */
export function score(r, M, seconds, heat = 1) {
  const L = Math.max(r.height, .05), v = M.distance / seconds / L, pace = PACE * M.distance / seconds / Math.sqrt(9.81 * L)      // Froude: comparable for any size
  const live = M.seconds / seconds, going = clip(v / .5, 0, 1)             // staying up only counts on the way somewhere
  const lazy = mean(Array.from(M.down, d => Math.max(0, .2 - d) + Math.max(0, d - .9)))
  const cot = M.power / (r.mass * 9.81 * Math.max(M.distance / Math.max(M.seconds, .1), .05)), hot = Array.from(M.torque_rms, (t, j) => Math.max(0, t / r.stall[j] - r.maxLoad))
  return pace * (v > 0 ? live : 1) + live * (.2 + going) - .5 * M.side / seconds / L - .4 * M.turn - M.tilt - .5 * M.slip / L - M.drag - 3 * lazy
    - .02 * Math.min(cot, 20) - heat * HEAT * max(hot) - heat * HEAT / 2 * mean(hot)
}

/** Covariance matrix adaptation evolution strategy (Hansen's tutorial, active-free version). */
export class CMA {
  constructor(x, sigma, pop, rng) {
    const n = this.n = x.length, mu = this.mu = pop >> 1, w = range(mu).map(i => Math.log(mu + .5) - Math.log(i + 1)), s = sum(w)
    this.x = Float64Array.from(x); this.sigma = sigma; this.pop = pop; this.rng = rng; this.w = w.map(v => v / s)
    const me = this.me = 1 / dot(this.w, this.w)
    this.cs = (me + 2) / (n + me + 5); this.cc = (4 + me / n) / (n + 4 + 2 * me / n); this.c1 = 2 / ((n + 1.3) ** 2 + me)
    this.cmu = Math.min(1 - this.c1, 2 * (me - 2 + 1 / me) / ((n + 2) ** 2 + me)); this.d = 1 + 2 * Math.max(0, Math.sqrt((me - 1) / (n + 1)) - 1) + this.cs
    this.C = zeros(n, n); this.B = zeros(n, n)
    for (let i = 0; i < n; i++) this.C[i][i] = this.B[i][i] = 1
    this.D = new Float64Array(n).fill(1); this.ps = zeros(n); this.pc = zeros(n); this.g = 0
    this.chi = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n)); this.best = [-Infinity, this.x.slice()]
  }
  ask() {                                     // y = B D B' z, not B D z: then it does not matter which way the eigenvectors point
    const {n, B, D, rng} = this
    this.Y = range(this.pop).map(() => {
      const z = Float64Array.from({length: n}, () => rng.normal()), t = new Float64Array(n)
      for (let i = 0; i < n; i++) { const r = B[i], v = z[i]; for (let k = 0; k < n; k++) t[k] += v * r[k] }
      for (let k = 0; k < n; k++) t[k] *= D[k]
      return Float64Array.from({length: n}, (_, i) => dot(B[i], t))
    })
    return this.Y.map(y => y.map((v, i) => this.x[i] + this.sigma * v))
  }
  tell(X, f) {
    const {n, mu, w, me, cs, cc, c1, cmu, B, D, C} = this, o = range(f.length).sort((a, b) => f[b] - f[a] || a - b)
    if (f[o[0]] > this.best[0]) this.best = [f[o[0]], X[o[0]].slice()]
    const y = o.slice(0, mu).map(i => this.Y[i]), yw = Float64Array.from({length: n}, (_, i) => { let s = 0; for (let k = 0; k < mu; k++) s += w[k] * y[k][i]; return s })
    this.x = this.x.map((v, i) => v + this.sigma * yw[i]); this.g++
    const z = Float64Array.from({length: n}, (_, k) => { let s = 0; for (let i = 0; i < n; i++) s += yw[i] * B[i][k]; return s / D[k] }), a = Math.sqrt(cs * (2 - cs) * me)
    this.ps = this.ps.map((v, i) => (1 - cs) * v + a * dot(B[i], z))
    const len = norm(this.ps), h = len / Math.sqrt(1 - (1 - cs) ** (2 * this.g)) < (1.4 + 2 / (n + 1)) * this.chi ? Math.sqrt(cc * (2 - cc) * me) : 0
    this.pc = this.pc.map((v, i) => (1 - cc) * v + h * yw[i])
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = 0
      for (let k = 0; k < mu; k++) s += w[k] * y[k][i] * y[k][j]
      C[i][j] = C[j][i] = (1 - c1 - cmu) * C[i][j] + c1 * this.pc[i] * this.pc[j] + cmu * s
    }
    this.sigma *= Math.exp(Math.min(.6, cs / this.d * (len / this.chi - 1)))
    if (this.g % Math.max(1, Math.floor(1 / (10 * n * (c1 + cmu)))) === 0) { const e = eigh(C); this.B = e.V; this.D = e.w.map(v => Math.sqrt(Math.max(v, 1e-12))) }
  }
}

/** How many walks to try. Two legs are harder than four. */
export const effort = r => r.feet.length < 4 ? 24000 : 10000

/** Changed copies of the world: friction, part masses, motor strength. */
function worlds(r, n, rng, hard = 1, strength = [1 - .3 * hard, 1]) {
  return range(n).map(() => ({friction: rng.uniform(1 - .5 * hard, 1 + .2 * hard), mass: Float64Array.from({length: r.nbody}, () => rng.uniform(1 - .2 * hard, 1 + .2 * hard)),
    motor: Float64Array.from({length: r.nu}, () => rng.uniform(...strength))}))
}

const best3 = isl => isl.slice(0, 3).map(({label, f}) => ({label, score: round(f, 3)}))
const now = () => performance.now() / 1000
const stop = signal => { if (signal?.aborted) throw signal.reason ?? new DOMException('stopped', 'AbortError') }

// ------------------------------------------------------------------ MuJoCo and the workers

const inNode = typeof process === 'object' && !!process.versions?.node && typeof document === 'undefined'

/** Load MuJoCo's own browser build. Give the compiled wasm along to save every worker the download and the compiling. */
export async function loadMujoco(url = MUJOCO_JS, wasm) {
  const load = (await import(/* @vite-ignore */ url)).default, quiet = {print() {}, printErr() {}}      // wild gaits make the physics explode; nobody needs a warning about each
  if (!wasm) return load(quiet)
  return new Promise((ok, no) => load({...quiet, instantiateWasm(imports, done) { WebAssembly.instantiate(wasm, imports).then(i => done(i, wasm), no); return {} }}).then(ok, no))
}
async function compileWasm(url) {
  const at = new URL('mujoco.wasm', url).href
  if (at.startsWith('file:')) return WebAssembly.compile(await (await import('node:fs/promises')).readFile(new URL(at)))
  const r = await fetch(at)
  if (!r.ok) throw new Error(`could not download MuJoCo (${r.status})`)
  return WebAssembly.compile(await r.arrayBuffer())
}

/** Hands walks out to workers and collects what they return, in order. Without workers it does them here, in short turns, so the page stays alive. */
class Pool {
  constructor({url, wasm, mj, workers, workerUrl}) { Object.assign(this, {url, wasm, workerUrl}); this.local = new Runner(mj); this.want = workers; this.team = []; this.queue = []; this.closed = false; this.served = new Map(); this.key = 0 }

  async start() {
    const made = await Promise.allSettled(range(this.want).map(() => this.hire()))
    this.team = made.filter(m => m.status === 'fulfilled').map(m => m.value)
    this.why = made.find(m => m.status === 'rejected')?.reason
    if (this.closed) this.close()
  }
  async hire() {
    let w
    if (inNode) { const T = (await import('node:worker_threads')).Worker; w = new T(this.workerUrl); w.unref() } else w = new Worker(this.workerUrl, {type: 'module'})
    const me = {w, busy: new Map(), kits: new Set()}
    await new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error('a worker did not start')), 60000)
      timer.unref?.()
      const hear = m => {
        if (m.type === 'ready') { clearTimeout(timer); ok() } else if (m.type === 'broken') { clearTimeout(timer); w.terminate(); no(new Error(m.message)) } else this.done(me, m)
      }, fail = e => { clearTimeout(timer); no(new Error(e?.message || 'a worker could not start')); this.lose(me, e) }
      if (inNode) { w.on('message', hear); w.on('error', fail) } else { w.onmessage = e => hear(e.data); w.onerror = fail; w.onmessageerror = fail }
      w.postMessage({type: 'start', url: this.url, wasm: this.wasm})
    })
    return me
  }
  /** A worker died (out of memory, most likely): give its walks to the others. */
  lose(me) {
    if (!this.team.includes(me)) return
    this.team = this.team.filter(t => t !== me); this.queue.unshift(...me.busy.values()); me.busy.clear()
    if (this.team.length) this.feed(); else this.alone()
  }
  done(me, m) {
    const part = me.busy.get(m.key), {job} = part
    me.busy.delete(m.key)
    if (m.type === 'failed') job.no(new Error(m.message))
    else this.keep(part, m.outs)
    this.feed()
  }
  keep({job, at}, outs) { at.forEach((i, k) => { job.outs[i] = outs[k] }); job.left -= at.length; if (!job.left) job.ok(job.outs) }

  /** walks -> what each returned, same order. */
  run(id, kit, walks, signal) {
    stop(signal)
    if (!walks.length) return Promise.resolve([])
    return new Promise((ok, no) => {
      const quit = () => { this.queue = this.queue.filter(p => p.job !== job); no(signal.reason ?? new DOMException('stopped', 'AbortError')) }
      const end = f => v => { signal?.removeEventListener('abort', quit); f(v) }
      const job = {id, kit, walks, outs: Array(walks.length), left: walks.length, ok: end(ok), no: end(no)}
      signal?.addEventListener('abort', quit, {once: true})
      // the long ones first, so that nobody waits for a last straggler; a few at a time, so that the page can watch
      const cost = walks.map(w => -w.seconds * ({loose: 1.6, hard: 2, bumps: 3, fine: 8, play1: 8, play2: 8}[w.model] || 1)), at = order(cost), size = clip(Math.floor(walks.length / (6 * Math.max(1, this.team.length))), 1, 8)
      for (let i = 0; i < at.length; i += size) this.queue.push({job, at: at.slice(i, i + size)})
      if (this.team.length) this.feed(); else this.alone()
    })
  }
  /** Several robots may learn at once: the one that has waited longest is next. */
  next() {
    let at = 0, old = Infinity
    const seen = new Set()
    this.queue.forEach(({job: {id}}, i) => { if (!seen.has(id)) { seen.add(id); const t = this.served.get(id) ?? -1; if (t < old) { old = t; at = i } } })
    const [part] = this.queue.splice(at, 1)
    this.served.set(part.job.id, ++this.key)
    return part
  }
  feed() {
    // two parts each: the second waits in the worker's mailbox, so it never idles between them
    for (let deep = 1; deep <= 2; deep++) for (const me of this.team) {
      if (!this.queue.length) return
      if (me.busy.size >= deep) continue
      const part = this.next(), {id, kit, walks} = part.job, key = this.key
      if (!me.kits.has(id)) {
        if (me.kits.size >= KITS) me.kits.delete(me.kits.values().next().value)      // the worker forgets the same one
        me.kits.add(id); me.w.postMessage({type: 'kit', id, kit})
      }
      me.busy.set(key, part)
      me.w.postMessage({type: 'walks', key, id, walks: part.at.map(i => walks[i])})
    }
  }
  async alone() {
    if (this.working) return
    this.working = true
    while (this.queue.length && !this.closed) {
      const t = performance.now()
      while (this.queue.length && performance.now() - t < 12) {
        const part = this.next()
        try { this.local.add(part.job.id, part.job.kit); this.keep(part, part.at.map(i => this.local.walk(part.job.id, part.job.walks[i]))) } catch (e) { part.job.no(e) }
      }
      await new Promise(ok => setTimeout(ok, 0))
    }
    this.working = false
  }
  close() { this.closed = true; for (const {w} of this.team) w.terminate(); this.team = []; for (const p of this.queue) p.job.no(new Error('the engine was closed')); this.queue = []; this.local.close() }
}

// ------------------------------------------------------------------ the engine

export function createEngine(o = {}) { return new Engine(o) }

const cores = () => clip((globalThis.navigator?.hardwareConcurrency || 4) - 1, 1, 12)

class Engine {
  constructor({mujocoUrl = MUJOCO_JS, workers = cores(), workerUrl = new URL('./worker.js', import.meta.url)}) {
    this.robots = new Map(); this.closed = false; this.jobs = 0; this.old = []
    // a robot must not be thrown away while something still works with it
    for (const k of ['train', 'practise', 'examine', 'steer', 'ride', 'finish', 'canStand', 'compare', 'scene']) this[k] = async (...a) => {
      this.jobs++
      try { return await Engine.prototype[k].apply(this, a) } finally { if (!--this.jobs) for (const r of this.old.splice(0)) r.delete() }
    }
    this.ready = (async () => {
      const url = new URL(mujocoUrl, globalThis.location?.href ?? import.meta.url).href, wasm = await compileWasm(url)
      this.mj = await loadMujoco(url, wasm)
      this.pool = new Pool({url, wasm, mj: this.mj, workers, workerUrl})
      await this.pool.start()
      this.workers = this.pool.team.length
      return this
    })()
    this.ready.catch(() => {})                // whoever awaits it gets the error; nobody else needs a warning
  }

  /** The compiled robot. The same JSON gives the same object. */
  async robot(source, maxLoad = HOT) {
    await this.ready
    const text = typeof source === 'string' ? source : JSON.stringify(source)
    let r = this.robots.get(text)
    if (!r) {
      let json
      try { json = JSON.parse(text) } catch (e) { throw new Problem(`not valid JSON: ${e.message}`) }
      r = new Robot(this.mj, json); r.id = this.count = (this.count || 0) + 1
      if (this.robots.size >= KITS) { const [k, old] = this.robots.entries().next().value; this.robots.delete(k); if (this.jobs) this.old.push(old); else old.delete() }
    } else this.robots.delete(text)           // back in line as the newest
    this.robots.set(text, r); r.maxLoad = maxLoad
    return r
  }

  close() { this.closed = true; this.ready.then(() => { this.pool.close(); for (const r of this.robots.values()) r.delete(); this.robots.clear() }, () => {}) }

  /** Run walks; metrics as objects. */
  async sim(r, walks, signal) { return (await this.pool.run(r.id, r.kit(), walks, signal)).map(a => unpack(a, r.feet.length, r.nu)) }

  /** Every gait in `n` worlds, half of them with loose gears. Returns [gait][world] metrics. extra(p, world): more for one walk. */
  async trial(r, gaits, seconds, n, rng, hard, {asDrawn = true, extra = () => ({}), ...more} = {}, signal) {
    const k = n >> 1, m = n - k, W1 = asDrawn ? [null, ...worlds(r, m - 1, rng, hard)] : worlds(r, m, rng, hard), W2 = worlds(r, k, rng, hard), walks = []
    gaits.forEach((gait, p) => {
      W1.forEach((world, i) => walks.push({gait, seconds, world, lat: i % 3, seed: rng.int(), ...more, ...extra(p, i)}))
      W2.forEach((world, i) => walks.push({model: 'loose', gait, seconds, world, lat: i % 3, seed: rng.int(), ...more, ...extra(p, m + i)}))
    })
    const M = await this.sim(r, walks, signal)
    return gaits.map((_, p) => M.slice(p * n, p * n + n))
  }

  // ---------------------------------------------------------------- build

  async build(source) {
    const r = await this.robot(source), z = new Float64Array(1 + r.nu * W), notes = []
    z[0] = 1
    this.pool.local.add(r.id, r.kit())
    const M = unpack(this.pool.local.walk(r.id, {gait: z, seconds: 2}), r.feet.length, r.nu), load = Array.from(M.torque_rms, (t, j) => t / r.stall[j]), k = argmax(load)
    const far = r.names.find((k, j) => !r.servos[k].bus && Math.max(Math.abs(r.lo[j]), Math.abs(r.hi[j]), Math.abs(r.home[7 + j])) > 91 * RAD), big = Math.max(r.size, r.height)
    if (far) notes.push(`${far} may turn more than 90 degrees from its middle. An ordinary PWM servo cannot: the sketch stops it there. Keep \`range\` within -90 to 90.`)
    if (big > 3) notes.push(`It is ${fixed(big, 1)} m large. Lengths are in meters: was one of them written in millimeters?`)
    if (Math.abs(r.leans) > .05 * r.size) notes.push(`Its weight sits ${fixed(Math.abs(r.leans) * 1000, 0)} mm off the middle. Is a part of the body missing on the other side?`)
    if (M.fell) notes.push('It cannot even stand: it tips over or folds in 2 s. Put the feet under and around the body.')
    if (!r.symmetric) notes.push('Not left-right symmetric, so the search is harder. Use "mirror": true for paired limbs if that was not on purpose.')
    if (r.feet.length < 2) notes.push('Fewer than two feet reach the ground as drawn. Check the lowest points of the legs.')
    if (load[k] > HOT) notes.push(`Just standing, ${r.names[k]} already holds ${percent(load[k])} of its stall torque. Stronger servo, shorter legs or less weight.`)
    if (r.bent) notes.push('The legs were drawn straight, and a straight leg cannot step, so it starts with bent knees.')
    if (r.excludes.length) notes.push('Parts that overlap as drawn (fine at a joint): ' + r.excludes.slice(0, 6).map(p => p.join('+')).join(', '))
    return {name: r.name, about: r.about, joints: r.nu, names: r.names, servos: servoList(r), tested: r.tested, mass: r.mass, servo_mass: sum(r.names.map(n => +r.servos[n].mass)), height: r.height, size: r.size,
      feet: r.feet.map(({b, p}) => ({b, name: footLabel(r.bodies[b]), at: p})), symmetric: r.symmetric, bent: r.bent, overlaps: r.excludes, stands: !M.fell,
      standing_load: Object.fromEntries(r.names.map((n, j) => [n, load[j]])), effort: effort(r), imu: r.feet.length < 4, notes, weights: weights(r),
      ...look(r), bodies: r.P0, live: liveOf(r, open(z))}
  }

  // ---------------------------------------------------------------- learn

  /** Search in three rounds: many ideas briefly, the best three longer, then the winner under disturbance. */
  async train(source, {budget, seed = 0, imu, start, maxLoad, signal, onProgress, fMax = 3} = {}) {
    const r = await this.robot(source, maxLoad), feedback = imu ?? r.feet.length < 4, rng = new Rng(seed), t0 = now(), hist = []
    budget ||= effort(r)
    let evals = 0, isl = seeds(r, feedback, fMax).map(s => ({label: s.label, lay: s.lay, es: new CMA(s.x, s.lay instanceof FootLayout ? .35 : .25, 16, rng)}))
    if (!isl.length) throw new Problem('no feet on the floor and no spine to ripple: nothing to walk with')
    if (start) {
      const lay = new Layout(r, start.mode, feedback)
      isl = [{label: 'previous gait', lay, es: new CMA(lay.encode(flat(start), fMax), .12, 24, rng)}, ...isl.slice(0, 4)]
    }
    const step = async (round_, group, seconds, nw, hard, heat) => {
      const Xs = group.map(g => g.es.ask()), gaits = group.flatMap((g, i) => Xs[i].map(x => g.lay.expand(x, fMax)))
      const M = nw === 1 ? (await this.sim(r, gaits.map(gait => ({gait, seconds})), signal)).map(m => [m]) : await this.trial(r, gaits, seconds, nw, rng, hard, {noise: .01}, signal)
      const f = M.map(row => { const s = row.map(m => score(r, m, seconds, heat)); return .6 * mean(s) + .4 * min(s) })
      Xs.flat().forEach((x, i) => { f[i] -= .002 * dot(x.subarray(0, -1), x.subarray(0, -1)) })
      evals += gaits.length * nw
      let i = 0
      group.forEach((g, k) => {
        const part = f.slice(i, i += Xs[k].length), top = max(part)
        g.es.tell(Xs[k], part)
        g.f = .7 * (g.f ?? top) + .3 * top
      })
      hist.push([round(now() - t0, 2), max(group.map(g => g.f))])
      if (onProgress) {
        const o = range(f.length).sort((a, b) => f[b] - f[a]), lead = o.slice(0, 4), rest = o.slice(4), n = Math.min(8, rest.length)
        for (let j = 0; j < n; j++) lead.push(rest[Math.floor((j + .5) * rest.length / n)])
        onProgress({phase: 'train', round: round_, ideas: best3([...group].sort((a, b) => b.f - a.f)), walks: evals, budget, best: hist.at(-1)[1], bestGait: open(gaits[o[0]]),
          sample: lead.map(j => ({gait: open(gaits[j]), score: f[j], fell: M[j][0].fell, distance: M[j][0].distance, seconds: M[j][0].seconds})), history: hist, seconds: now() - t0})
      }
    }
    // counted in walks, not seconds, so a slow computer takes longer but finds the same gait
    const until = async (share, ...how) => { do await step(...how); while (evals < share * budget) }
    const long = r.feet.length < 4 ? 2 : 1    // two legs often fall late: watch them for longer
    await until(.25, 1, isl, 3 * long, 1, 0, .3)
    let top = isl.sort((a, b) => b.f - a.f).slice(0, 3)
    for (const g of top) { delete g.f; g.es.sigma = Math.max(g.es.sigma, .12) }
    await until(.5, 2, top, 4 * long, 3, .7, 1)
    let g = top.sort((a, b) => b.f - a.f)[0]
    if (g.lay instanceof FootLayout) {        // from feet to single joints: same gait, more freedom
      const lay = new Layout(r, g.lay.mode, feedback)
      g = {label: g.label, lay, es: new CMA(lay.encode(g.lay.expand(g.es.x, fMax), fMax), .06, 20, rng), f: g.f}
    }
    await until(1, 3, [g], 4 * long, 5, 1, 1)
    // choose between the search mean and its best sample on worlds neither has seen
    const cand = [g.es.x, g.es.best[1]].map(x => g.lay.expand(x, fMax)), f = (await this.trial(r, cand, 8, 24, rng, 1, {}, signal)).map(row => row.map(m => score(r, m, 8)))
    const w = mean(f[1]) + min(f[1]) > mean(f[0]) + min(f[0]) ? 1 : 0
    return {...open(cand[w]), score: round(mean(f[w]), 3), mode: g.lay.mode, idea: g.label, evals, seconds: round(now() - t0, 1), history: hist}
  }

  /** Learn and take the exam. A robot that does not walk gets two longer tries, one that walks with problems gets one more. */
  async practise(source, o = {}) {
    const r = await this.robot(source, o.maxLoad), levels = ['DOES NOT WALK', 'WALKS, WITH PROBLEMS', 'WALKS']
    let n = o.budget || effort(r), best = null, tries = 0
    for (let k = 0; k < 3; k++) {
      const tell = o.onProgress && (p => o.onProgress({...p, attempt: k + 1}))
      tries = k + 1
      const gait = await this.train(source, {...o, budget: n, seed: (o.seed || 0) + 1000 * k, onProgress: tell}), result = await this.exam(source, gait, {spare: false, ...o, seed: undefined, onProgress: tell})
      const rank = [levels.indexOf(result.verdict), Math.floor(result.disturbed.walked * 10 / result.disturbed.worlds), result.speed]
      const first = best && rank.findIndex((v, i) => v !== best.rank[i])
      if (!best || first >= 0 && rank[first] > best.rank[first]) best = {rank, gait, result}
      const level = best.rank[0]
      if (o.once || level === 2 || level === 1 && k) break
      if (level === 0) n *= 2
    }
    // the best of several was chosen by its exam, so that one flatters it: a new one counts
    if (tries > 1) best.result = await this.exam(source, best.gait, {spare: false, ...o, seed: 54321, onProgress: o.onProgress && (p => o.onProgress({...p, attempt: tries}))})
    return {gait: best.gait, result: best.result}
  }

  // ---------------------------------------------------------------- is it any good

  /** The exam: EXAM.md has the reason for every number. Everything here uses worlds and physics settings the search never saw.
      spare: also weak copies of the servos, and how much more it can carry; that and `shove` cost about as much as the rest. */
  async exam(source, gait, o = {}) { return (await this.examine(source, gait, o)).result }

  /** exam, and how far it went in every changed world: {result, distances, up}. */
  async examine(source, gait, {worlds: n = EXAM.worlds, seed = 12345, shove = true, spare = true, maxLoad, signal, onProgress} = {}) {
    const r = await this.robot(source, maxLoad), E = EXAM, rng = new Rng(seed), g = flat(gait), named = a => Object.fromEntries(r.names.map((k, j) => [k, a[j]])), feels = gait.fb.some(b => b.some(v => v))
    let done = 0
    const all = 5 + shove + 2 * spare + feels, tell = part => onProgress?.({phase: 'exam', part, done: ++done / all}), walk = (what, part) => what.then(v => { tell(part); return v })
    // all random numbers are drawn here, in Python's order; then everything runs at once, so that no worker waits
    const many = this.hard(r, g, n, rng), stopgo = this.stopAndGo(r, gait, rng), bumps = this.hard(r, g, E.few, rng, {model: 'bumps'}), stand = this.stand(r, rng)
    const [[M, F, ...loose], H, S, B, st] = await Promise.all([
      walk(this.sim(r, [{gait: g, seconds: 10, trace: 8}, {gait: g, seconds: 10, model: 'fine'}, ...['play1', 'play2'].flatMap(model => [0, 1, 2].map(lat => ({gait: g, seconds: 10, model, lat})))], signal), 'a perfect world'),
      walk(many(signal), 'changed worlds'), walk(stopgo(signal), 'stop and go'), walk(bumps(signal), 'bumps'), walk(stand(signal), 'standing and getting up')])
    const speed = M.distance / 10, ok = H.map(walked(r, speed)), count = a => a.filter(Boolean).length
    const out = {distance_10s: M.distance, speed, fell: M.fell, drift: M.side, heading_off: round(M.yaw / RAD, 1), foot_on_ground: Array.from(M.down, v => round(v, 2)), trunk_drags: M.drag, slip: M.slip, power_w: M.power}
    out.peak_torque = named(Array.from(M.torque_max, v => round(v, 3))); out.fine_physics = {distance: F.distance, fell: F.fell}; out.sinks_in = sinksIn(r, M.path)
    out.disturbed = {worlds: n, walked: count(ok), calm: count(H.map(m => m.calm)), fell: count(H.map(m => m.fell)), median_distance: median(H.map(m => m.distance)), worst_distance: min(H.map(m => m.distance))}
    out.load = named(r.stall.map((s, j) => round(Math.max(M.torque_rms[j] / s, mean(H.map(m => m.load[j]))), 2)))
    const rated = r.names.map(k => r.servos[k].rated).filter(Boolean)
    out.rated = rated.length ? min(rated) : null      // what the maker allows for long, where he says it
    out.stop = S(speed); out.bumps = {height: E.bump, worlds: E.few, walked: count(B.map(walked(r, speed)))}; out.stand = st; out.play = {}
    for (const i of [0, 1]) { const P = loose.slice(3 * i, 3 * i + 3); out.play[String(r.play * (i + 1))] = P.some(m => m.fell) ? 0 : median(P.map(m => m.distance)) / 10 }
    if (shove) {                              // one shove at increasing strength: from 8 sides, each at 4 moments of the step
      out.shove = 0
      for (const v of [.1, .2, .3, .4, .6, .8]) {
        const P = await this.sim(r, range(32).map(k => ({gait: g, seconds: 6, push: [125 + 7 * (k >> 3), v * Math.cos(k * PI / 4), v * Math.sin(k * PI / 4)]})), signal)
        if (P.filter(m => m.fell).length > 3.2) break
        out.shove = v
      }
      tell('shoves')
    }
    if (spare) {
      out.copies = await this.weakCopies(r, g, speed, rng, signal); tell('weak copies of the servos')
      Object.assign(out, out.fell ? {spare_kg: 0, spare_kg_more: false, spare_check: null} : await this.spareWeight(r, g, speed, signal)); tell('extra weight')
    }
    out.power = powerPlan(r, M.amps, Math.max(M.amps_max, median(H.map(m => m.amps_max)))); out.weights = weights(r)
    if (feels) {
      out.walked_without_sensor = count((await this.hard(r, flat({...gait, fb: gait.fb.map(b => b.map(() => 0))}), n, rng)(signal)).map(walked(r, speed))); tell('without the sensor')
    }
    Object.assign(out, {mass: r.mass, height: r.height, length: Math.max(r.size, r.height), joints: r.nu, servos: servoList(r), seconds_to_learn: gait.seconds, walks_tried: gait.evals})
    return {result: Object.assign(out, judge(r, out)), distances: H.map(m => m.distance), up: H.map(m => !m.fell)}
  }

  /** n worlds with everything wrong at once: friction, weight, weak motors, soft or stiff servos, delay, loose gears, a nudge, noise, a crooked start.
      Draws the random numbers now and returns the function that runs the walks, or only those from..to of them. */
  hard(r, g, n, rng, {strength = EXAM.strength, given = null, stick = null, seconds = EXAM.seconds, model = 'hard', D = null, path = false} = {}) {
    const E = EXAM, shift = range(n).map(() => new Float64Array(3 + r.nu)), tick = t => Math.floor(t / CTRL_DT), lasts = rint(E.nudge_lasts / CTRL_DT)
    for (const s of shift) for (let j = 0; j < r.nu; j++) s[3 + j] = E.tilt * rng.normal()
    if (model === 'bumps') { for (const s of shift) s[0] = rng.uniform(-4, -2); for (const s of shift) { s[1] = rng.uniform(-1, 1); s[2] = E.bump } }
    const first = tick(E.nudge_time[0]), begin = shift.map(() => first + Math.floor(rng.uniform() * (tick(E.nudge_time[1]) - first))), a = shift.map(() => rng.uniform(0, 2 * PI))
    const W = given || worlds(r, n, rng, 1, strength), stiff = shift.map(() => 8 / rng.uniform(...E.stiff)), seeds_ = shift.map(() => rng.int())
    const walks = shift.map((s, i) => ({model, gait: g, seconds, shift: s, world: {...W[i], stiff: stiff[i]}, lat: i % E.delay, noise: E.noise, seed: seeds_[i],
      push: [begin[i], E.nudge / lasts * Math.cos(a[i]), E.nudge / lasts * Math.sin(a[i]), lasts], ...stick && {stick: stick[i], hold: 1, D: D || new Float64Array(3 * NW * r.nu)}, ...path && {path}}))
    return async (signal, from = 0, to = n) => (await this.sim(r, walks.slice(from, to), signal)).map((m, i) => {
      // `own`: share of what this very servo can do. `load`: share of what the label says. A servo that is weak because it is warm or the battery
      // is low needs the same current for the same torque, so the label counts for heat; a bad copy needs more, so there its own share counts.
      m.own = Array.from(m.torque_rms, (t, j) => t / r.stall[j]); m.load = m.own.map((v, j) => v * W[from + i].motor[j])
      m.calm = m.seconds >= begin[from + i] * CTRL_DT - 1e-6
      return m
    })
  }

  /** Walk, stand, walk on, and if it can steer: left, stand, right. The least anybody will do with it. Run it, then give it the ideal speed. */
  stopAndGo(r, gait, rng) {
    const n = EXAM.few, still = [0, 0, 0, 0], d = steers(gait), turns = !!d?.turn, plan = [[AHEAD, 4], [still, 2.5], [AHEAD, 4], ...turns ? [[[0, 0, 1, 1], 2.5], [still, 1], [[0, 0, -1, 1], 2.5]] : []]
    const late = range(n).map(() => Math.floor(rng.uniform() * 50)), ends = []
    for (const [, t] of plan) ends.push((ends.at(-1) || 0) + Math.floor(t / CTRL_DT))
    const steps = ends.at(-1) + 50, part = k => ends.filter(e => e <= k).length
    const stick = late.map(l => Float64Array.from(range(steps).flatMap(k => plan[Math.min(part(k - l), plan.length - 1)][0])))
    const run = this.hard(r, flat(gait), n, rng, {stick, seconds: steps * CTRL_DT, path: true, D: d && Float64Array.from(d.waves.flat(2))})
    return async signal => {
      const M = await run(signal), up = range(n).filter(i => !M[i].fell), at = (i, e, back = 0) => M[i].path.subarray(5 * (e + late[i] - back - 1)), when = M.map((m, i) => m.fell ? part(m.seconds / CTRL_DT - late[i] + 1e-6) : -1)
      const creep = up.map(i => { const a = at(i, ends[1]), b = at(i, ends[1], 50); return Math.hypot(a[0] - b[0], a[1] - b[1]) })      // m/s, in the last second of standing
      const spin = k => median(up.map(i => (at(i, ends[k])[3] - at(i, ends[k], 100)[3]) / RAD / 2)), fell = f => when.filter(f).length
      return speed => ({worlds: n, upright: up.length, again: up.filter(i => at(i, ends[2])[0] - at(i, ends[1])[0] > .3 * speed * 3).length, creep: up.length ? median(creep) : 0,      // it may take a second to get going
        turn_rate: !turns ? null : up.length ? Math.min(spin(3), -spin(5)) : 0, fell_when: {walking: fell(k => k === 0), stopping: fell(k => k === 1), starting: fell(k => k === 2), turning: fell(k => k > 2)}})
    }
  }

  /** Move the joints as U says (one row per step) on every floor, at full and at reduced strength, n worlds each. */
  script(r, U, floors, rise, rng, n) {
    const E = EXAM, {model: m, data: d} = r, q = r.home.slice(), nu = r.nu, shift = new Float64Array(3 + nu)
    let tall = null
    for (const x of [U.at(-1), U[0]]) {       // how high it should end, and where it starts
      q.set(x, 7); r.pose(q)
      q[2] += .001 - min(r.solid.map(g => lowest(m, d, g))); tall ??= q[2] + r.lift
    }
    r.pose(r.home)
    shift[2] = q[2] - r.home[2]
    for (let j = 0; j < nu; j++) shift[3 + j] = U[0][j] - r.home[7 + j]
    const flatU = new Float64Array(U.length * nu), walks = floors.flatMap(mu => [1, E.weak].flatMap(s => worlds(r, n, rng, 1, [s, s]).map(w => ({model: 'hard', script: flatU, seconds: U.length * CTRL_DT, shift, world: {...w, friction: mu}, path: true, low: -1}))))
    U.forEach((x, k) => flatU.set(x, k * nu))
    return async signal => {
      const M = await this.sim(r, walks, signal), good = m => !m.fell && m.path.at(-3) >= (rise ? E.risen : E.held) * tall && m.path.at(-1) > E.level, cell = (f, s) => M.slice((2 * f + s) * n, (2 * f + s + 1) * n)
      return {ok: floors.map((_, f) => [0, 1].map(s => mean(cell(f, s).map(m => +good(m))))), load: r.stall.map((S, j) => max(floors.map((_, f) => mean(cell(f, 0).map(m => m.torque_rms[j])) / S))), low: (q[2] + r.lift) / tall}
    }
  }

  /** Does it hold its standing pose, also where the floor does not help? */
  hold(r, rng, n = EXAM.stand_worlds) {
    const run = this.script(r, Array(200).fill(r.home.slice(7)), [EXAM.no_grip, EXAM.grip], false, rng, n)
    return async signal => {
      const {ok, load} = await run(signal)
      return {held_no_grip: ok[0][0], held_grip: ok[1][0], held_no_grip_weak: ok[0][1], held_grip_weak: ok[1][1], load: Object.fromEntries(r.names.map((k, j) => [k, round(load[j], 2)])), rise: null}
    }
  }

  /** hold, and: does it get up by itself? */
  stand(r, rng) {
    const E = EXAM, hold = this.hold(r, rng)
    if (r.feet.length < 4) return hold
    const {poses, lies} = fold(r), U = range(225).map(k => {      // slowly out of the lowest pose, and gently into the last
      const t = clip((k * CTRL_DT - .5) / 2.5, 0, 1), x = (1 - t * t * (3 - 2 * t)) * (poses.length - 1), i = Math.min(Math.floor(x), Math.max(0, poses.length - 2)), b = poses[i + 1] || poses[i]
      return poses[i].map((v, j) => v + (b[j] - v) * (x - i))
    }), rise = this.script(r, U, [E.slippery, E.grippy], true, rng, E.stand_worlds)
    return async signal => {
      const [out, {ok, low}] = await Promise.all([hold(signal), rise(signal)])
      return {...out, rise: {from_floor: lies, from_height: round(low, 2), slippery: ok[0][0], grippy: ok[1][0], slippery_weak: ok[0][1], grippy_weak: ok[1][1]}}
    }
  }

  /** The same robot with servos that give half of what their label says, and how weak they may get. */
  async weakCopies(r, g, speed, rng, signal) {
    const E = EXAM, n = E.ladder_worlds, good = walked(r, speed), hottest = M => max(r.stall.map((_, j) => mean(M.map(m => m.own[j])))), few = this.hard(r, g, E.few, rng, {strength: E.copies})
    const ladder = this.hard(r, g, n * E.ladder.length, rng, {given: E.ladder.flatMap(k => worlds(r, n, rng, 1, [k, k]))}), [M, rungs] = await Promise.all([few(signal), this.climb(ladder, n, E.ladder.length, M => M.filter(good).length >= n - 1 && hottest(M) <= E.hot, signal)])
    return {worlds: E.few, walked: M.filter(good).length, hottest: round(hottest(M), 2), works_down_to: rungs ? E.ladder[rungs - 1] : null}
  }

  /** How many steps of n worlds each are fine, before the first that is not? Later ones need not be tried, so it goes two by two. */
  async climb(run, n, steps, fine, signal) {
    for (let i = 0; i < steps; i += 2) {
      const M = await run(signal, i * n, Math.min(i + 2, steps) * n)
      for (let k = 0; k * n < M.length; k++) if (!fine(M.slice(k * n, k * n + n))) return i + k
    }
    return steps
  }

  /** How much can be strapped on top of its trunk before it gives up? Every step in worlds with all faults, and the answer once more in new ones. */
  async spareWeight(r, g, speed, signal) {
    const E = EXAM, rng = new Rng(99), {model: m, data: d} = r
    r.pose(r.home)
    const top = max(range(m.ngeom).filter(k => m.geom_bodyid[k] === 1).map(k => 2 * d.geom_xpos[3 * k + 2] - lowest(m, d, k))), at = r.toLocal(1, [d.xipos[3], d.xipos[4], top + .02])
    const loaded = (shares, n) => this.hard(r, g, n * shares.length, rng, {given: shares.flatMap(k => worlds(r, n, rng).map(w => ({...w, load: {kg: k * r.mass, at}})))}), good = walked(r, speed)
    const fine = M => median(M.map(m => m.distance)) >= .5 * speed * E.seconds && max(r.stall.map((_, j) => mean(M.map(m => m.load[j])))) <= Math.max(E.warm, r.maxLoad + .03)
    const n = E.load_worlds
    let i = await this.climb(loaded(E.loads, n), n, E.loads.length, M => M.filter(good).length >= n - 1 && fine(M), signal), check = {walked: 0, worlds: 0}
    while (i) {
      const M = await loaded([E.loads[i - 1]], E.load_check)(signal)
      check = {walked: M.filter(good).length, worlds: E.load_check}
      if (check.walked >= E.clean * check.worlds && fine(M)) break
      i--
    }
    return {spare_kg: (i ? E.loads[i - 1] : 0) * r.mass, spare_kg_more: i === E.loads.length, spare_check: check}
  }

  /** The exam's own test of standing, in fewer worlds: `worlds` for each of four cases (little and good grip, full strength and 70%). See the top. */
  async canStand(source, {servo: sv, worlds: n = 4, seed = 5, signal} = {}) {
    const r = await this.robot(sv ? withServo(source, sv) : source), {load, rise, ...held} = await this.hold(r, new Rng(seed), n)(signal), {bad, warn} = standing({load, ...held}, r.nu), k = argmax(r.names.map(j => load[j]))
    return {stands: !bad.length, level: bad.length ? 'no' : warn.length ? 'problem' : 'ok', says: [...bad, ...warn], load: load[r.names[k]], joint: r.names[k], loads: load, ...held, mass: r.mass, servos: servoList(r)}
  }

  /** The same body on several servos, each with its own weight, torque and speed. See the top. */
  async compare(source, servos = Object.keys(SERVOS), {signal, onProgress, budget, seed, imu, start, fMax, maxLoad, worlds: n, shove = false, spare = false} = {}) {
    stop(signal)
    const names = servos.map(s => servo(s).name), me = new AbortController(), quit = () => me.abort(signal.reason), t0 = now(), robots = servos.map(s => withServo(source, s))
    signal?.addEventListener('abort', quit, {once: true})
    const o = {signal: me.signal, budget, seed, imu, start, fMax, maxLoad}
    try {
      const rows = await Promise.all(robots.map(async (robot, index) => {
        const tell = p => onProgress?.({index, servo: names[index], ...p}), stand = await this.canStand(robot, {signal: me.signal, worlds: EXAM.stand_worlds}), row = {servo: names[index], mass: stand.mass, stand, out: null, gait: null, result: null, distances: [], up: [], seconds: 0}
        tell({phase: 'stand', stand})
        if (!stand.stands) row.out = stand.says[0]
        return {robot, index, tell, row}
      }))
      for (const {row, tell} of rows) if (row.out) { row.seconds = round(now() - t0, 1); tell({phase: 'out', why: row.out}) }
      await Promise.all(rows.filter(({row}) => !row.out).map(async ({robot, tell, row}) => {
        row.gait = await this.train(robot, {...o, onProgress: tell})
        Object.assign(row, await this.examine(robot, row.gait, {worlds: n, maxLoad, shove, spare, signal: me.signal, onProgress: tell}))
        row.seconds = round(now() - t0, 1)
        tell({phase: 'done', row})
      }))
      return rows.map(({row}) => row)
    } catch (e) { me.abort(e); throw e } finally { signal?.removeEventListener('abort', quit) }      // one failed: the others stop too
  }

  // ---------------------------------------------------------------- steering: one gait, driven like a toy car

  /** Teach a walking robot to go backwards, turn and step sideways, then find how hard it may do each: every command must work, both ways, in 16
      changed worlds and without cooking a servo. Returns what goes into gait.drive, or null for a robot without legs. */
  async steer(source, gait, {seed = 77, maxLoad, signal, onProgress} = {}) {
    const r = await this.robot(source, maxLoad), nu = r.nu, legs2 = r.feet.length < 4, rounds1 = STEER.back * (legs2 ? 2 : 1), rounds2 = STEER.turn * (legs2 ? 3 : 1)
    if (r.feet.length < 2) return null
    const t0 = now(), rng = new Rng(seed), g = flat(gait), {even, odd} = steerBasis(r, gait), L = Math.max(r.height, .05), tied = r.symmetric && (gait.mode || 'free') !== 'free'
    const start = Float64Array.from([...even[0], ...odd[0], ...odd[1]]), D = start.slice(), row = 5 * nu, put = (c, v, k = 1) => { const E = D.slice(); for (let i = 0; i < row; i++) E[c * row + i] = k * v[i]; return E }
    const mix = (x, B) => { const v = new Float64Array(row); x.forEach((k, i) => { for (let q = 0; q < row; q++) v[q] += k * B[i][q] }); return v }
    const all = rounds1 + rounds2 + 3
    let done = 0, tries = 1
    const tell = (part, more) => onProgress?.({phase: 'steer', part, done: Math.min(1, ++done / all / tries), ...more})
    /* Every stick with its D, in n worlds. walking: it first walks ahead for a second, and in every world the command comes at another moment of the
       step, because a robot can fall over the change itself. dx, dy and yaw come back per second since the command. */
    const test = async (sticks, Ds, n, sec, walking) => {
      const lead = range(n).map(i => walking ? 50 + Math.floor(50 / gait.freq * (.618 * i % 1)) : 0), steps = max(lead) + Math.round(sec / CTRL_DT)
      const M = await this.trial(r, sticks.map(() => g), steps * CTRL_DT, n, new Rng(Math.floor(rng.uniform() * 2 ** 30)), 1, {extra: (p, w) => ({D: Ds[p], stick: sticks[p], lead: lead[w]})}, signal)
      for (const ms of M) ms.forEach((m, w) => { const s = (steps - lead[w]) * CTRL_DT; m.dx /= s; m.dy /= s; m.yaw /= s; m.live = m.seconds / (steps * CTRL_DT) })
      return M
    }
    const mid = (ms, k) => median(ms.map(m => m[k])), loads = ms => r.stall.map((s, j) => mean(ms.map(m => m.torque_rms[j])) / s)
    const speed = Math.max(mid((await test([AHEAD], [D], 16, 5, legs2))[0], 'dx'), 1e-6), turnTo = clip(150 * speed / L, 20, 60) * RAD       // what is worth reaching: beyond this it gets no more points
    /** Did the body do what the stick said? 1 = fully, minus falling, wandering off and hot servos. */
    const value = (ms, [v, s, t]) => {
      const f = ms.map(m => {
        let got = 0, size = 0
        for (const [have, want, unit, spin] of [[m.dx, v * speed * .8, speed], [m.dy, s * speed * .5, speed], [m.yaw, t * turnTo * (1 - .6 * Math.abs(v)), turnTo, true]]) {
          if (v && t && !spin) continue                      // in a curve x and y are not straight
          if (Math.abs(want) > 1e-9) { got += clip(have / want, -1, 1); size++ } else got -= Math.min(Math.abs(have) / unit, 1.5)
        }
        // told to do nothing: a point for doing nothing. On two legs that is no virtue
        let v_ = (size ? got / size : legs2 ? .5 * got : 1 + got) + 2 * m.live - 2 - .5 * m.tilt - .5 * m.slip / L - m.drag
        if (legs2) { const over = r.stall.map((S, j) => Math.max(0, m.torque_rms[j] / S - r.maxLoad)); v_ -= 10 * max(over) + 5 * mean(over) }      // gentle motions fall less often, so here every world counts by itself
        return v_
      })
      if (legs2) return .6 * mean(f) + .4 * min(f)
      // heat as the exam below sees it: averaged over the worlds. Judged world by world, standing still would win
      const over = loads(ms).map(l => Math.max(0, l - Math.max(.38, r.maxLoad + .02)))
      return .6 * mean(f) + .4 * min(f) - 10 * max(over) - 5 * mean(over)
    }
    /** Each job tunes one row of D. Jobs that do not need each other share the simulations. */
    const search = async (jobs, rounds, part) => {
      for (const j of jobs) {
        if (!tied) {                          // no mirror to rely on: any change goes, and practise both ways
          j.B = [...j.B, ...(j.c ? even : odd)]
          j.sticks = [...j.sticks, ...j.sticks.filter(([, s, t]) => s || t).map(([v, s, t, go]) => [v, -s, -t, go])]
        }
        j.x0 = j.B.map((_, i) => +(i === j.start))
        if (legs2) {                          // no two of these changes touch the same number, so the nearest mix is found one by one
          const first = j.B[j.start]
          j.B = jointBasis(r, gait.mode || 'free', j.c > 0); j.x0 = j.B.map(b => dot(b, first) / Math.max(dot(b, b), 1e-12))
        }
        j.es = new CMA(j.x0, legs2 ? .1 : STEER.sigma, legs2 ? 16 : STEER.pop, rng)
      }
      for (let k = 0; k < rounds; k++) {
        const sticks = [], Ds = []
        for (const j of jobs) {
          j.X = j.es.ask()
          for (const x of j.X) { const E = put(j.c, mix(x, j.B)); for (const s of j.sticks) { sticks.push(s); Ds.push(E) } }
        }
        const f = (await test(sticks, Ds, STEER.worlds, STEER.seconds, false)).map((ms, i) => value(ms, sticks[i]))
        let i = 0
        for (const j of jobs) j.es.tell(j.X, j.X.map(x => {
          const q = f.slice(i, i += j.sticks.length)
          return .5 * mean(q) + .5 * min(q) - .005 * sum(x.map((v, k) => (v - j.x0[k]) ** 2))
        }))
        tell(part, {sample: range(6).map(k => { const at = Math.floor((k + .5) * Ds.length / 6); return {stick: sticks[at], score: f[at], gait: {...gait, drive: {back: 1, side: 1, turn: 1, waves: nest(Ds[at], nu)}}} })})
      }
      for (const j of jobs) D.set(mix(j.es.x, j.B), j.c * row)
    }
    const attempt = async () => {
      D.set(start)
      await search([{c: 0, B: even, start: 0, sticks: [[-1, 0, 0, 1], [0, 0, 0, 1]]}], rounds1, 'backwards')
      await search([{c: 1, B: odd, start: 0, sticks: [[0, 1, 0, 1]]}, {c: 2, B: odd, start: 1, sticks: [[0, 0, 1, 1], [1, 0, 1, 1]]}], rounds2, 'turning and sideways')

      // how hard may it do each: full strength first, less only if that fails
      const n = 16, hot = Math.max(.42, r.maxLoad + .05), out = {back: 0, side: 0, turn: 0, back_speed: 0, side_speed: 0, turn_rate: 0, curve_rate: 0}
      const ways = {back: [[-1, 0, 0, 1]], side: [[0, 1, 0, 1], [0, -1, 0, 1]], turn: [[0, 0, 1, 1], [0, 0, -1, 1], [1, 0, 1, 1], [1, 0, -1, 1]]}
      for (const scales of [[1], [.7, .5, .35], [.25, .15]]) {
        const todo = scales.flatMap(k => Object.keys(ways).filter(name => !out[name]).map(name => [k, name]))
        if (!todo.length) break
        const sticks = [AHEAD], Ds = [D]
        for (const [k, name] of todo) for (const s of ways[name]) { sticks.push(name === 'back' ? [-k, 0, 0, 1] : s); Ds.push(D.map((v, i) => i < row ? v : k * v)) }
        const M = await test(sticks, Ds, n, 5, true), top = M.map(ms => max(loads(ms))), ok = M.map((ms, i) => ms.filter(m => m.fell).length <= 1 && (i === 0 || top[i] < Math.max(hot, top[0])))      // no hotter than walking ahead in the same worlds
        let i = 1
        for (const [k, name] of todo) {
          const js = ways[name].map(() => i++), vx = js.map(j => mid(M[j], 'dx')), vy = js.map(j => mid(M[j], 'dy')), vr = js.map(j => mid(M[j], 'yaw') / RAD)
          if (out[name] || !js.every(j => ok[j])) continue
          if (name === 'back') { if (-vx[0] > .25 * k * speed) { out.back = k; out.back_speed = -vx[0] } } else if (name === 'side') {
            const go = Math.min(vy[0], -vy[1])
            if (go > .15 * speed && max(vx.map(Math.abs)) < .8 * go) { out.side = k; out.side_speed = go }
          } else {
            const rate = vr.map((v, q) => q % 2 ? -v : v)
            if (min(rate) > 4) { out.turn = k; out.turn_rate = Math.min(rate[0], rate[1]); out.curve_rate = Math.min(rate[2], rate[3]) }
          }
        }
        tell('how hard it may steer')
      }
      const got = [out.back_speed / speed / .8, out.side_speed / speed / .5, out.turn_rate * RAD / turnTo].map(v => Math.min(v, 1))
      return {ways: got.filter(v => v > 0).length, got: sum(got), out, D: D.slice()}
    }
    let best = await attempt()
    if (best.ways < 3) {                      // a direction is missing: one more try from the start
      tries = 2
      const b = await attempt()
      if (b.ways > best.ways || (b.ways === best.ways && b.got > best.got)) best = b
    }
    const {out} = best
    D.set(best.D)
    for (let i = row; i < 2 * row; i++) { D[i] *= out.side; D[i + row] *= out.turn }
    if (!steers({drive: out})) D.fill(0)
    onProgress?.({phase: 'steer', part: 'done', done: 1})
    return {...out, waves: nest(D, nu).map(T => T.map(a => a.map(v => round(v, 5)))), seconds: round(now() - t0, 1)}
  }

  /** A child with the remote control: a new random command every 1.5 s, in changed worlds. How many rides end on its feet? */
  async ride(source, gait, {rides = 64, seconds = 20, seed = 4242, signal} = {}) {
    const r = await this.robot(source), {back, side, turn, waves} = gait.drive, rng = new Rng(seed), D = Float64Array.from(waves.flat(2)), hold = 75, parts = Math.ceil(seconds / CTRL_DT / hold)
    const keys = [AHEAD, [0, 0, 0, 0], ...back ? [[-back, 0, 0, 1]] : [], ...turn ? [[0, 0, 1, 1], [0, 0, -1, 1], [1, 0, 1, 1], [1, 0, -1, 1]] : [], ...side ? [[0, 1, 0, 1], [0, -1, 0, 1]] : [], ...back && turn ? [[-back, 0, 1, 1], [-back, 0, -1, 1]] : []]
    const sticks = range(rides >> 2).map(() => range(parts).flatMap(() => keys[Math.floor(rng.uniform() * keys.length)])), g = flat(gait)       // each ride in 4 worlds
    const M = await this.trial(r, sticks.map(() => g), seconds, 4, rng, 1, {asDrawn: false, tilt: .03, noise: .01, extra: p => ({D, stick: sticks[p], hold})}, signal)
    return {rides: 4 * sticks.length, upright: M.flat().filter(m => !m.fell).length}
  }

  /** For a gait that walks: how much more it can carry, and how to steer it. Returns {gait, result} with gait.drive and result.steering filled in. */
  async finish(source, gait, result, {steer = true, maxLoad, signal, onProgress} = {}) {
    if (result.verdict === 'DOES NOT WALK') return {gait, result}
    const r = await this.robot(source, maxLoad), out = {...result}
    if (!out.stand) Object.assign(out, await this.exam(source, gait, {spare: false, maxLoad, signal, onProgress}))      // a result from before this exam
    if (out.verdict === 'DOES NOT WALK') return {gait, result: out}
    if (!out.spare_check) Object.assign(out, await this.spareWeight(r, flat(gait), out.speed, signal))
    if (!out.copies) out.copies = await this.weakCopies(r, flat(gait), out.speed, new Rng(98), signal)
    const drive = steer ? await this.steer(source, gait, {maxLoad, signal, onProgress}) : null
    if (drive) {
      const {waves, ...can} = drive
      gait = {...gait, drive}; out.steering = can
      Object.assign(can, await this.ride(source, gait, {signal}))
      if (drive.turn) out.stop = (await this.stopAndGo(r, gait, new Rng(97))(signal))(out.speed)
    }
    return {gait, result: Object.assign(out, judge(r, out))}
  }

  /** Everything `itwalks walk` does: practise, exam, extra weight, steering. */
  async walk(source, o = {}) { const {gait, result} = await this.practise(source, o); return this.finish(source, gait, result, o) }

  // ---------------------------------------------------------------- what comes out

  async live(source, gait) { return liveOf(await this.robot(source), gait) }
  async sketch(source, gait) { return sketch(await this.robot(source), gait) }

  async scene(source, gait, facts = [], lane = 0) {
    const r = await this.robot(source), {mj} = this, fps = 30, run = this.pool.local, seconds = 10
    run.add(r.id, r.kit())
    const {rec} = run.walk(r.id, {gait: flat(gait), seconds, record: true}), {m, d} = run.get(r.id, 'tight'), n = seconds * fps, nb = m.nbody, P = new Float64Array(n * nb * 7), on = r.feet.map(() => '')
    run.enter(run.get(r.id, 'tight'), null)
    for (let k = 0; k < n; k++) {
      const s = Math.min(rec.length / m.nq - 1, Math.floor(k / fps / .005 + 1e-9))
      d.qpos.set(rec.subarray(s * m.nq, (s + 1) * m.nq)); d.qvel.fill(0)
      mj.mj_forward(m, d)
      for (let b = 0; b < nb; b++) { P.set(d.xpos.subarray(3 * b, 3 * b + 3), (k * nb + b) * 7); P.set(d.xquat.subarray(4 * b, 4 * b + 4), (k * nb + b) * 7 + 3) }
      r.feet.forEach((_, i) => { on[i] += d.sensordata[3 * r.feet.length + i] > 0 ? '1' : '0' })
    }
    let far = .5
    for (let i = 0; i < P.length; i++) if (i % 7 < 3) far = Math.max(far, Math.abs(P[i]))
    const scale = far / 32000, F = new Int16Array(P.length)
    for (let i = 0; i < P.length; i++) F[i] = rint(i % 7 < 3 ? P[i] / scale : P[i] * 32000)
    const bytes = new Uint8Array(F.buffer)
    let bin = ''
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return {name: r.name, nb, root: 1, scale, lane, ...look(r), frames: btoa(bin), facts, feet: r.feet.map(({b}, i) => ({name: footLabel(r.bodies[b]), on: on[i]})), live: liveOf(r, gait)}
  }
}

export const STEER = {sigma: .12, pop: 12, worlds: 4, seconds: 3, back: 14, turn: 10}       // the search: `back` and `turn` are its two rounds
const nest = (D, nu) => range(3).map(c => range(5).map(h => Array.from(D.subarray((5 * c + h) * nu, (5 * c + h + 1) * nu))))

/** The changes to the joint waves that steering is made of: a dozen numbers about feet, not one per joint. The gait already swings every foot by
    some stride at some moment; keep the moment and the lift, and point the stride elsewhere, or move where the foot stands. Returns {even, odd},
    each a list of 5 waves x joints. Even ones look the same in the mirror: faster, slower, backwards. Odd ones flip their sign in it, so that
    steering left is the mirror image of steering right. even[0] is `forward`, odd[0] `side`, odd[1] `turn`. */
export function steerBasis(r, gait) {
  const {nu, height, data: d} = r, F = range(r.feet.length), N = range(nu), q = r.home.slice()
  r.pose(r.home)
  const local = r.feet.map(({b, p}) => r.toLocal(b, p))
  for (const j of N) q[7 + j] = clip(q[7 + j] + gait.off[j], r.lo[j], r.hi[j])
  r.pose(q)
  let P = []
  const J = r.feet.map(({b}, i) => {
    const at = r.toWorld(b, local[i]), [lin] = r.jacobian(b, at)
    P.push(at.map((v, k) => v - d.subtree_com[3 + k]))
    return lin
  })
  const far = Math.max(...P.map(p => Math.max(Math.abs(p[0]), Math.abs(p[1]))), 1e-6)
  P = P.map(p => p.map(v => v / far))
  const moves = (i, j) => Math.abs(J[i][0][j]) > 1e-6 || Math.abs(J[i][1][j]) > 1e-6 || Math.abs(J[i][2][j]) > 1e-6, single = N.map(j => F.filter(i => moves(i, j)).length === 1)      // a spine moves several feet at once
  const own = J.map((A, i) => A.map(a => a.map((v, j) => single[j] && moves(i, j) ? v : 0)))
  const inv = own.map(A => { const trace = sum(A.map(a => dot(a, a))); return pinv(A, () => 1e-6 * trace + 1e-12) })
  const G = WAVES.map((h, k) => k ? gait[h] : N.map(() => 0)), swing = G.map(w => own.map(A => [0, 1, 2].map(k => dot(A[k], w))))           // wave x foot x (x, y, z)
  const neg = a => a.map(v => Array.isArray(v) ? neg(v) : -v), late = w => [w[0], neg(w[2]), w[1], neg(w[4]), w[3]]                          // the same motion a quarter of a period later
  const after = late(swing), spine = Float64Array.from(G.flatMap(w => w.map((v, j) => single[j] ? 0 : v)))
  const x = i => P[i][0], y = i => P[i][1], one = () => 1, left = i => Math.sign(round(P[i][1], 3)), X = 0, Y = 1, Z = 2
  /** Each foot's motion along axis k, sent along `way` instead. */
  const move = (m, k, way, share) => { const v = new Float64Array(5 * nu); for (let h = 0; h < 5; h++) for (const i of F) for (const j of N) v[h * nu + j] += m[h][i][k] * share(i) * inv[i][j][way]; return v }
  /** Wave h of every foot, in body heights. */
  const shift = (h, way, share, size) => { const v = new Float64Array(5 * nu); for (const i of F) for (const j of N) v[h * nu + j] += inv[i][j][way] * share(i) * size * height; return v }
  const plus = (a, b, k = 1) => a.map((v, i) => v + k * b[i])
  const even = [plus(move(swing, 0, X, one), spine), spine, move(swing, 2, Z, one), move(swing, 1, Y, one), move(after, 0, X, one), move(after, 2, Z, one),
    move(swing, 0, X, x), move(swing, 2, Z, x), shift(0, X, one, .3), shift(0, Y, left, .3), shift(0, Z, one, .3), shift(0, Z, x, .3)]
  const odd = [move(swing, 0, Y, one), plus(move(swing, 0, Y, x), move(swing, 0, X, y), -1), move(swing, 0, X, y), move(after, 0, Y, one), move(after, 0, Y, x),
    move(after, 0, X, y), move(swing, 2, Z, y), move(swing, 0, Y, i => Math.abs(y(i))), shift(0, Y, one, .3), shift(0, Y, x, .3), shift(0, Z, y, .3), shift(0, X, y, .3)]
  const [same, other] = gait.mode === 'together' ? [odd, even] : [even, odd]      // half a step later is the mirror image, or not
  for (const h of [1, 2]) { same.push(shift(h, Y, one, .15)); other.push(shift(h, Y, left, .15), shift(h, X, one, .15)) }                    // sway
  for (const j of N) if (!single[j] && r.twin[j] === j && r.twinSign[j] < 0) { const v = new Float64Array(5 * nu); v[j] = .3; odd.push(v) }     // a spine can bend into the curve
  return {even, odd}
}

/** The same two kinds of change, joint by joint: more numbers, more freedom. For two legs, where it matters what the hips and ankles do
    and not only where the foot goes. */
export function jointBasis(r, mode, odd) {
  const {nu, lo, hi} = r, half = mode === 'alternate' ? [1, -1, -1, 1, 1] : [1, 1, 1, 1, 1], out = []
  for (let j = 0; j < nu; j++) for (let h = 0; h < NW; h++) {
    const D = new Float64Array(NW * nu), t = r.twin[j], amp = Math.min((hi[j] - lo[j]) / 2, 1), v = D[h * nu + j] = h ? amp * (h < 3 ? .5 : .3) : .5 * Math.max(.1, Math.min(hi[j], 1, -lo[j]))
    if (r.symmetric && mode !== 'free' && t >= 0) {
      const f = r.twinSign[j] * half[h] * (odd ? -1 : 1)
      if (t < j || (t === j && f < 0)) continue
      D[h * nu + t] = f * v
    }
    out.push(D)
  }
  return out
}

/** What the remote control can do, in words. */
export function steerText(result) {
  const d = result.steering
  if (!d) return 'only walks forward and stops'
  const ways = [[d.back, `back ${fixed(d.back_speed, 2)} m/s`, 'go backwards'], [d.side, `sideways ${fixed(d.side_speed, 2)} m/s`, 'step sideways'], [d.turn, `turns ${fixed(d.turn_rate, 0)} deg/s`, 'turn']]
  const can = ways.filter(w => w[0]).map(w => w[1]).join(', ') || 'only walks forward and stops', cannot = ways.filter(w => !w[0]).map(w => w[2]).join(' or ')
  return can + (cannot ? `; it did not learn to ${cannot}` : '') + `; ${d.upright} of ${d.rides} rides with random commands stayed up`
    + (d.upright < .9 * d.rides ? '. Careful: it may fall when the command changes' : '')
}

/** The robot's shapes for drawing, as in DATA.robots[..]: body, type, size, position, quaternion, color. */
function look(r) {
  const m = r.model, geoms = []
  let best = [0, [.9, .45, .2]]
  for (let g = 0; g < m.ngeom; g++) {
    if (m.geom_type[g] === TYPE.plane || m.geom_rgba[4 * g + 3] === 0) continue
    const c = Array.from(m.geom_rgba.subarray(4 * g, 4 * g + 3)), r5 = a => Array.from(a, v => round(v, 5))
    geoms.push({b: m.geom_bodyid[g], t: m.geom_type[g], s: r5(m.geom_size.subarray(3 * g, 3 * g + 3)), p: r5(m.geom_pos.subarray(3 * g, 3 * g + 3)), q: r5(m.geom_quat.subarray(4 * g, 4 * g + 4)), c: c.map(v => round(v, 3))})
    if (m.geom_rbound[g] > best[0] && max(c) - min(c) > .15) best = [m.geom_rbound[g], c]
  }
  return {geoms, color: '#' + best[1].map(v => rint(255 * v).toString(16).padStart(2, '0')).join('')}
}

function footLabel(name) {
  const k = name.lastIndexOf('_'), side = name.slice(k + 1)
  return k > 0 && (side === 'L' || side === 'R') ? `${name.slice(0, k).replace(/\d+$/, '')} ${side}` : name.slice(0, 11)
}

function servoList(r) {
  const c = {}
  for (const n of r.names) c[r.servos[n].name] = (c[r.servos[n].name] || 0) + 1
  return Object.entries(c).map(([k, v]) => `${v}x ${k}`).join(', ')
}

/** Where the kilograms are: servos, legs, trunk. */
function weights(r) {
  const servos = sum(r.names.map(n => +r.servos[n].mass)), trunk = r.model.body_mass[1] - sum(r.names.map((n, j) => r.parent[r.jbody[j]] === 1 ? +r.servos[n].mass : 0))
  return {servos, trunk, limbs: r.mass - servos - trunk}
}

const PACKS = [.5, 1, 1.5, 2.2, 3.3, 5, 8]     // Ah, common sizes
const C_RATE = 15                             // a small lithium pack gives this many times its capacity in amps for a moment, whatever the label promises

/** Lithium cells in series: even an empty pack must be above what the regulator needs. */
function cellsFor(volts) { let c = 2; while (!(3.3 * c > volts + .7) && c < 19) c++; return c }
/** Battery volts for each volt at the Arduino's pin, so that a full battery gives less than 3.3 V: safe for every board. */
function divider(cells) { let k = 2; while (!(4.2 * cells / k < 3.2)) k++; return k }

/** What the servos draw while they walk, and what has to feed them. Nobody agrees what a cheap servo draws just to turn, so currents come as a
    range (walking_range, peak_range: [least, most]); regulator and battery are chosen for its upper end. */
export function powerPlan(r, amps, peak) {
  const volts = new Set(r.names.map(n => r.servos[n].volts)), v = [...volts][0]
  if (!r.amps || volts.size !== 1 || !v) return null
  const stalled = sum(r.amps), idle = [0, 1].map(k => sum(r.names.map((n, j) => idleShare(r.servos[n])[k] * r.amps[j])) / stalled), mid = mean(idle)
  const span = a => idle.map(i => round(stalled * (i + (1 - i) * Math.max(0, a / stalled - mid) / (1 - mid)), 2)), walking = span(amps), hard = span(peak), top = Math.max(peak, hard[1]), cells = cellsFor(v)
  let need = Math.min(1.5 * top, stalled)
  need = need > 2 ? Math.ceil(need - 1e-9) : Math.ceil(need * 2 - 1e-9) / 2      // ten servos of 0.7 A are 7 A, not 7.000000000000001
  const draw = a => v * a / .85 + 1.5                        // regulator losses, and a small computer
  const watts = draw(amps), hardest = draw(top) / (3.3 * cells), grams = ah => 3.7 * cells * ah / 130 * 1000 + 10, ten = Math.max(watts / 6 / .8 / (3.7 * cells), hardest / C_RATE), tens = x => rint(x / 10) * 10
  return {volts: v, walking: round(amps, 2), peak: round(peak, 2), walking_range: walking, peak_range: hard, all_stalled: round(stalled, 1), regulator: need, cells, watts: round(watts, 1), battery_peak: round(hardest, 1),
    packs: PACKS.filter(ah => hardest / ah <= C_RATE).map(ah => ({mah: rint(ah * 1000), grams: tens(grams(ah)), minutes: rint(.8 * 3.7 * cells * ah / watts * 60), c: round(hardest / ah, 1)})),
    ten_minutes: {mah: tens(ten * 1000), grams: tens(grams(ten))}, estimated: r.names.some(n => stallAmps(r.servos[n])[1])}
}

/** Parts that overlap as drawn do not touch in the simulation. Which of them goes deepest while it walks (trace: positions on the way), and how much
    deeper than drawn (m)? */
export function sinksIn(r, trace) {
  const {mj, model: m, data: d} = r, name = g => r.bodies[m.geom_bodyid[g]], drawn = new Set(r.excludes.flatMap(([a, b]) => [a + ' ' + b, b + ' ' + a])), P = r.solid.flatMap(a => r.solid.filter(b => a < b && drawn.has(name(a) + ' ' + name(b))).map(b => [a, b]))
  if (!P.length) return null
  const gaps = q => { d.qpos.set(q); mj.mj_kinematics(m, d); return P.map(([a, b]) => Math.min(0, mj.mj_geomDistance(m, d, a, b, .01, null))) }, at = gaps(r.home), deep = P.map(() => 0)
  for (let i = 0; i + m.nq <= trace.length; i += m.nq) {
    const q = trace.subarray(i, i + m.nq)
    if (q[3] || q[4] || q[5] || q[6]) gaps(q).forEach((v, k) => { deep[k] = Math.min(deep[k], v) })      // zeros: it had fallen by then
  }
  r.pose(r.home)
  const more = at.map((v, k) => v - deep[k]), k = argmax(more)
  return {parts: P[k].map(name), deeper: more[k]}
}

/** Up at the end, and a third of the way it goes in the ideal world. */
const walked = (r, speed) => m => !m.fell && m.distance > Math.max(.3 * speed * EXAM.seconds, .25 * r.height)

/** What the standing test says: `bad` if it cannot be done at all. */
function pose(st) {
  const E = EXAM, bad = [], warn = []
  if (Math.min(st.held_no_grip, st.held_grip) < E.half) {
    const where = st.held_grip < E.half ? 'It cannot hold itself up' : 'It stands only because its feet push sideways against the floor; on a smooth floor it sinks'
    bad.push(`${where}: the servos are too weak for the standing pose, even at full strength. Stronger servos, shorter legs, feet closer under the hips, or less weight.`)
  } else if (Math.min(st.held_no_grip, st.held_grip, st.held_no_grip_weak, st.held_grip_weak) < E.clean)
    warn.push('It stands with fresh servos, but not when they are warm and the battery is low (70% of the listed torque). Stronger servos, shorter legs or less weight.')
  return {bad, warn}
}
/** Heat: a third of stall is what makers allow for long. */
function heat(load, doing, nu) {
  const E = EXAM, [n, x] = Object.entries(load).reduce((a, b) => b[1] > a[1] ? b : a), many = Object.values(load).filter(v => v > E.warm).length, fix = 'Run `motors`, shorten the legs, or cut weight.'
  if (x > E.hot) return {bad: [`It cooks its servos: ${doing}, ${n} averages ${percent(x)} of its stall torque. At more than half a servo overheats within a few minutes or less, so this is a stunt, not a walk. ${fix}`], warn: []}
  return {bad: [], warn: x > E.warm ? [`${many} of ${nu} servos will overheat after some minutes: ${doing}, ${n} averages ${percent(x)} of its stall torque (a third is about the most a servo can give for long). ${fix}`] : []}
}
const standing = (st, nu) => { const a = pose(st), b = heat(st.load, 'just standing', nu); return {bad: [...a.bad, ...b.bad], warn: [...a.warn, ...b.warn]} }

/** A verdict in words, and what to change. The limits and their reasons: EXAM.md. */
export function judge(robot, r) {
  const E = EXAM, bad = [...r.impossible || []], warn = [], D = r.disturbed, L = r.length, v = Math.min(r.speed, D.median_distance / E.seconds), share = (k, n) => k / Math.max(n, 1), mm = x => fixed(x * 1000, 0)
  if (r.fell) bad.push('It falls over even in the ideal world. Widen the stance, lower the body, enlarge the feet, or search longer (--walks 60000).')
  else if (r.speed < Math.max(E.still[0], E.still[1] * L)) bad.push(`It stays up but barely moves: ${fixed(r.speed * 100, 1)} cm/s. Give the legs more reach (joint ranges, longer links), stronger servos, or less weight; for a robot with fewer than 4 feet also try --imu.`
    + (r.drift > 4 * Math.abs(r.distance_10s) + .1 ? ` It went ${fixed(r.drift, 2)} m sideways: the exam expects forward to be +x.` : '') + (r.speed < -E.still[0] ? ' It walks backwards: the exam expects forward to be +x.' : ''))
  else if (share(D.calm, D.worlds) < E.half) bad.push(`It walks only in the ideal world: with ordinary faults (friction, weight, weak servos, delay, 2 degrees of gear play) it falls by itself in ${D.worlds - D.calm} of ${D.worlds} worlds. `
    + 'Lower the body, widen the stance, enlarge the feet, or search longer.')
  else if (share(D.walked, D.worlds) < E.clean) {
    const alone = D.worlds - D.calm, why = D.fell ? `${alone} fell by themselves, ${D.fell - alone} after a nudge of ${E.nudge} m/s` : 'in the others it stays up but hardly gets on'
    warn.push(`Fragile: with all faults at once it kept walking in only ${D.walked} of ${D.worlds} changed worlds (${why}). Lower the body, widen the stance, or search longer.`)
  }
  if (!bad.length && v < Math.max(E.slow[0], E.slow[1] * L)) (v < Math.max(E.still[0], E.still[1] * L) ? bad : warn).push(
    `It only creeps: ${fixed(Math.max(v, 0) * 100, 1)} cm/s in a typical changed world, less than ${v < E.still[1] * L ? 'a twentieth' : 'a tenth'} of its length per second or not much more than the play in its gears. Longer steps: more joint range, longer links, less weight.`)
  const st = r.stand, up = st.rise, held = pose(st)
  bad.push(...held.bad); warn.push(...held.warn)
  if (up && !bad.length) {
    const first = up.from_floor ? 'from lying on its trunk' : 'from its lowest pose'
    if (Math.min(up.slippery, up.grippy) < E.clean) {
      const floor = Math.max(up.slippery, up.grippy) < E.clean ? 'on any floor' : up.slippery < E.clean ? 'on a slippery floor' : 'on a floor with good grip, where the feet cannot slide'
      warn.push(`It cannot get up by itself ${first} ${floor}. Lift it into its pose, also after every fall, or use stronger servos or shorter thighs.`)
    } else if (Math.min(up.slippery_weak, up.grippy_weak) < E.clean) warn.push(`It gets up ${first} only with fresh servos and a full battery, not at 70% of the listed torque. Stronger servos or less weight.`)
  }
  for (const h of [heat(r.load, 'walking', robot.nu), heat(st.load, 'just standing', robot.nu)]) { bad.push(...h.bad); warn.push(...h.warn) }
  if (bad.length) return {verdict: 'DOES NOT WALK', problems: [...bad, ...warn]}
  const s = r.stop, ride = r.steering, b = r.bumps, fp = r.fine_physics
  if (!s) warn.push('It cannot be told to stop: act() has no `forward`. Add it, and let 0 mean standing still.')
  else if (share(s.upright, s.worlds) < E.clean) {
    const [when] = Object.entries(s.fell_when).reduce((a, b) => b[1] > a[1] ? b : a), says = {walking: 'while walking', stopping: 'when it stops', starting: 'when it starts again', turning: 'when it turns'}[when]
    warn.push(`It does not survive stop and go: ${s.worlds - s.upright} of ${s.worlds} fell in a walk with a stop in between, most of them ${says}. Bring the feet together before stopping, slow the change down, or enlarge the feet.`)
  } else if (share(s.again, s.upright) < E.clean) warn.push(`After a stop it walked on in only ${s.again} of ${s.upright} worlds.`)
  else if (s.creep > .5 * r.speed) warn.push(`It does not stand still when told to: it goes on at ${fixed(s.creep * 100, 0)} cm/s.`)
  if (ride && ride.rides !== undefined && ride.upright < E.clean * ride.rides) warn.push(`It may fall when the command changes: ${ride.upright} of ${ride.rides} rides with random commands stayed up. Give one command at a time, or enlarge the feet.`)
  if (b && share(b.walked, b.worlds) < E.clean) warn.push(`Flat floors only: on bumps of ${mm(b.height)} mm (a cable, the edge of a rug) it kept walking in ${b.walked} of ${b.worlds} worlds. Lift the feet higher or make them round and larger.`)
  if (fp.fell || fp.distance < .6 * r.distance_10s) warn.push(`Finer physics disagrees (${fixed(fp.distance, 2)} m against ${fixed(r.distance_10s, 2)} m): this gait leans on simulator error. Run again with another --seed.`)
  if (r.sinks_in && r.sinks_in.deeper > E.sunk) warn.push(`Parts go through each other: ${r.sinks_in.parts.join(' and ')} overlap as drawn, so the simulation lets them pass, and while walking they sink ${mm(r.sinks_in.deeper)} mm deeper. Draw them apart, or they will jam.`)
  if (r.trunk_drags > .05) warn.push('The trunk touches the ground while walking. Lift it higher, or bend the knees less.')
  if (r.slip > .35 * Math.max(r.speed, .02)) warn.push(`The feet slide (${fixed(r.slip, 2)} m/s while touching). Real grip will change the speed. Rubber feet, or a gait that lifts them.`)
  const p = r.power, kg = r.weights
  if (p && kg && r.spare_kg !== undefined && p.ten_minutes.grams / 1000 > kg.trunk + r.spare_kg)
    warn.push(`No weight left for the battery: one for ten minutes weighs about ${p.ten_minutes.grams} g, but the trunk is declared as ${fixed(kg.trunk * 1000, 0)} g `
      + `for frame, battery and electronics together, and the robot can carry only ${fixed(r.spare_kg * 1000, 0)} g more. Give the trunk its real weight, or use fewer or smaller servos.`)
  return {verdict: warn.length ? 'WALKS, WITH PROBLEMS' : 'WALKS', problems: warn}
}

/** The exam as [test, result] in words, for the page. */
export function examRows(r) {
  const D = r.disturbed, st = r.stand, s = r.stop, c = r.copies, up = st.rise, pc = percent, top = o => Object.entries(o).reduce((a, b) => b[1] > a[1] ? b : a), hot = top(r.load), warm = top(st.load), rate = s && s.turn_rate !== null
  const rows = [['Ideal world', r.fell ? 'falls' : `${fixed(r.distance_10s, 2)} m in 10 s; with all faults typically ${fixed(D.median_distance, 2)} m`],
    ['All faults at once', `kept walking in ${D.walked} of ${D.worlds} worlds (${D.worlds - D.calm} fell before the nudge, ${D.fell - D.worlds + D.calm} after it)`],
    ['Stop, go' + (rate ? ', turn' : ''), s ? `${s.upright} of ${s.worlds} stayed up` + (rate ? `, turns ${fixed(s.turn_rate, 0)} deg/s` : '') : 'cannot be told to stop']]
  if (r.bumps) rows.push([`Bumps of ${fixed(r.bumps.height * 1000, 0)} mm`, `kept walking in ${r.bumps.walked} of ${r.bumps.worlds} worlds`])
  rows.push(['Holds its pose', `${pc(Math.min(st.held_grip, st.held_no_grip))} of the worlds, ${pc(Math.min(st.held_grip_weak, st.held_no_grip_weak))} at 70% strength (lower figure of a floor with and without grip)`],
    ['Gets up', !up ? 'not tested: with fewer than four feet somebody has to set it up' : (up.from_floor ? '' : `from its lowest pose, ${pc(up.from_height)} of its height (the joints do not fold further): `)
      + `slippery floor ${pc(up.slippery)}, grippy ${pc(up.grippy)}; at 70% strength ${pc(up.slippery_weak)}, ${pc(up.grippy_weak)}`],
    ['Hottest servo', `${hot[0]} at ${pc(hot[1])} of stall torque walking; ${warm[0]} at ${pc(warm[1])} standing` + (r.rated ? `; its maker allows ${pc(r.rated)} for long` : '')])
  if (c) rows.push(['With cheap copies', `(45-60% of the listed torque) kept walking in ${c.walked} of ${c.worlds} worlds, hottest servo ${pc(c.hottest)}; ` + (c.works_down_to ? `works down to ${pc(c.works_down_to)} of the listed torque` : 'needs all of the listed torque')])
  if (r.spare_kg !== undefined) rows.push(['Can carry', r.spare_kg ? `${r.spare_kg_more ? 'more than ' : ''}${fixed(r.spare_kg, 2)} kg on the trunk (${r.spare_check.walked} of ${r.spare_check.worlds} worlds with all faults)` : 'nothing more'])
  return rows
}

/** Of a row of compare: the share of the changed worlds in which it is still up after 10 s and got at least this far. */
export const reach = (row, meters) => row.distances.length ? row.distances.filter((d, i) => row.up[i] && d >= meters).length / row.distances.length : 0

/** The same robot with this servo in every joint. */
export function withServo(source, sv) {
  const o = typeof source === 'string' ? JSON.parse(source) : structuredClone(source)
  const name = v => isObject(v) ? null : String(v).toLowerCase()
  if (name(sv) === null || name(sv) !== name(get(o, 'servo', 'MG996R'))) delete o.servo_test      // the test was made with the other servo
  o.servo = sv
  for (const l of o.limbs || []) { delete l.servo; for (const k of l.links || []) delete k.servo }
  return o
}

/** For the setup of the real robot: how far to move each joint out of the middle, and in words where that takes the leg. */
function jointWays(r) {
  const {mj, model: m, data: d, nu} = r, q = r.home.slice(), T = (M, v) => [0, 1, 2].map(k => M[k] * v[0] + M[3 + k] * v[1] + M[6 + k] * v[2]), size = v => Math.sqrt(dot(v, v))
  q.fill(0, 7); d.qpos.set(q); mj.mj_kinematics(m, d)
  const R = Array.from(d.xmat.subarray(9, 18)), under = (c, b) => { while (c > 0) { if (c === b) return true; c = r.parent[c] } return false }      // words are the robot's own: its front, its left
  const out = range(nu).map(i => {
    const [lo, hi] = [r.lo[i], r.hi[i]].map(v => v / RAD), deg = hi > 29.9 ? 30 : lo < -29.9 ? -30 : rint(hi >= -lo ? hi : lo), own = r.jbody[i]
    const moves = range(m.ngeom).filter(g => under(m.geom_bodyid[g], own)), touch = moves.filter(g => r.solid.includes(g)), solid = touch.length ? touch : moves, feet = r.feet.filter(f => under(f.b, own))
    let foot = null
    if (feet.length === 1) for (const g of r.solid.filter(g => m.geom_bodyid[g] === feet[0].b)) if (foot === null || lowest(m, d, g) < lowest(m, d, foot)) foot = g
    const axis = T(R, d.xaxis.subarray(3 * i + 3, 3 * i + 6)), at = Array.from(d.xanchor.subarray(3 * i + 3, 3 * i + 6)), flat_ = p => { const c = dot(axis, p); return p.map((v, k) => v - axis[k] * c) }      // what counts is the distance from the axis
    const place = (g, k) => {
      const M = d.geom_xmat, b = k.map((v, a) => m.geom_aabb[6 * g + a] + m.geom_aabb[6 * g + 3 + a] * v)
      return T(R, [0, 1, 2].map(a => d.geom_xpos[3 * g + a] + M[9 * g + 3 * a] * b[0] + M[9 * g + 3 * a + 1] * b[1] + M[9 * g + 3 * a + 2] * b[2] - at[a]))
    }
    let far = null, most = -1
    for (const g of foot !== null ? [foot] : solid) for (let k = 0; k < 27; k++) {
      const p = place(g, [Math.floor(k / 9) - 1, Math.floor(k / 3) % 3 - 1, k % 3 - 1]), l = size(flat_(p))
      if (l > most + 1e-9) { most = l; far = p }
    }
    let what = foot !== null ? 'the foot' : 'the far end', p = far
    if (foot !== null && m.geom_type[foot] === TYPE.box) {
      p = place(foot, [0, 0, 0])
      if (size(flat_(p)) < .6 * most) {       // an ankle: a flat foot tilts more than it travels
        const o = flat_(far.map((v, k) => v - p[k])), k = Math.abs(o[1]) > Math.abs(o[0]) ? 1 : 0
        what = `the ${[['back', 'front'], ['right', 'left']][k][+(o[k] > 0)]} edge of the foot`; p = far
      }
    }
    const a = deg * RAD, c = Math.cos(a), s = Math.sin(a), along = dot(axis, p) * (1 - c)      // Rodrigues
    const v = [0, 1, 2].map(k => p[k] * c + (axis[(k + 1) % 3] * p[(k + 2) % 3] - axis[(k + 2) % 3] * p[(k + 1) % 3]) * s + axis[k] * along - p[k])
    const big = [0, 1, 2].sort((x, y) => Math.abs(v[y]) - Math.abs(v[x]) || x - y)
    return [deg, `${what} goes ${big.filter(k => Math.abs(v[k]) > .4 * Math.abs(v[big[0]])).slice(0, 2).map(k => [['back', 'forward'], ['right', 'left'], ['down', 'up']][k][+(v[k] > 0)]).join(' and ')}`]
  })
  r.pose(r.home)
  return out
}

/** From standing down until the trunk lies on the floor, feet staying under their places as well as the legs allow.
    Returns the joint poses on the way (first: standing), and whether the trunk got there. */
function fold(r) {
  const {mj, model: m, data: d, nu} = r, q = r.home.slice(), F = range(r.feet.length), N = range(nu), low = gs => min(gs.map(g => lowest(m, d, g)))
  r.pose(q)
  const local = r.feet.map(({b, p}) => r.toLocal(b, p)), where = i => r.toWorld(r.feet[i].b, local[i]), P0 = F.map(where), trunk = r.solid.filter(g => m.geom_bodyid[g] === 1), all = range(m.ngeom).filter(g => m.geom_bodyid[g] === 1)
  const floor = low(r.solid), drop = low(trunk.length ? trunk : all) - floor, reach_ = r.jac.map(J => N.map(j => J.some(a => Math.abs(a[j]) > 1e-6)))
  const moves = reach_.map(a => a.map((v, j) => v && F.filter(i => reach_[i][j]).length === 1))       // a joint in the spine moves several feet: leave it alone
  const poses = [Array.from(q.subarray(7))], n = 24, end = lies => { r.pose(r.home); return {poses, lies} }
  for (let step = 1; step <= n && drop > .002; step++) {
    for (const i of F) for (let it = 0; it < 20; it++) {
      d.qpos.set(q); mj.mj_kinematics(m, d); mj.mj_comPos(m, d)
      const p = where(i), e = P0[i].map((v, k) => v + (k === 2 ? drop * step / n : 0) - p[k])
      if (Math.max(...e.map(Math.abs)) < 1e-4) break
      const J = r.jacobian(r.feet[i].b, p)[0].map(a => a.map((v, j) => moves[i][j] ? v : 0)), s = dot(J[2], J[2]) + 1e-6, up = J[2].map(v => v / s)      // height first, then sideways with what freedom is left
      const free = a => { const c = dot(a, up); return a.map((v, j) => v - c * J[2][j]) }, rest = [free(J[0]), free(J[1])], dq = up.map(v => v * e[2])
      const A = rest.map((a, x) => rest.map((b, y) => dot(a, b) + (x === y ? 1e-5 : 0))), z = solve(A, [0, 1].map(k => [e[k] - dot(J[k], dq)])).map(v => v[0]), back = N.map(j => rest[0][j] * z[0] + rest[1][j] * z[1]), c = dot(J[2], back)
      for (const j of N) q[7 + j] = clip(q[7 + j] + clip(dq[j] + back[j] - up[j] * c, -.2, .2), r.lo[j], r.hi[j])
    }
    r.pose(q)
    const short = Math.max(...F.map(i => Math.abs(P0[i][2] + drop * step / n - where(i)[2])))
    if (short > .02 * r.height + .002 || low(r.solid) < floor + drop * step / n - .006) return end(false)      // out of reach, or a knee is on the floor first
    poses.push(Array.from(q.subarray(7)))
  }
  return end(true)
}

/** What the 3D page and Walker need to simulate this robot by themselves: the model as XML and the gait. */
function liveOf(r, gait, balls = 3) {
  const size = clip(.22 * r.height, .012, .09), volts = new Set(r.names.map(n => r.servos[n].volts)), n = (a, k = 5) => Array.from(a, v => Array.isArray(v) ? v.map(x => round(x, k)) : round(v, k))
  return {mjs: MUJOCO_JS, xml: mjcf(r.tree, {excludes: r.excludes, balls, ball: size, ballMass: .06 * r.mass}), root: 1, fq: 0, fv: 0, yaw0: round(r.yaw0, 6), height: r.height, lift: r.lift, mass: r.mass, qpos: n(r.home, 6),
    lo: n(r.lo), hi: n(r.hi), stall: n(r.stall), speed: n(r.speed), qadr: r.qadr, dadr: r.dadr, amps: r.amps && n(r.amps), idle: r.amps ? round(dot(r.idle, r.amps) / sum(r.amps), 4) : .1, volts: volts.size === 1 ? [...volts][0] ?? null : null, names: r.names,
    balls: range(balls).map(k => r.nbody + k), ball: size, gait: {...Object.fromEntries([...WAVES, 'fb'].map(k => [k, n(gait[k])])), freq: gait.freq, drive: gait.drive ?? null}}
}

// ------------------------------------------------------------------ Arduino: the same templates as in itwalks.py

const SKETCH = o => `// ${o.name}: walking gait found by itwalks. ${o.n} servos, ${fixed(o.freq, 2)} steps per second.
${o.note}
//
// FIRST RUN: hold the robot up, feet in the air, and open the Serial Monitor (9600 baud). Nothing moves until you ask. Send
//   c  setup: every joint goes to its middle, one leg after another: the pose of the drawing. Screw the horns on so that it matches.
//      Then, always for the chosen servo:
//      5 (and Enter)  choose servo 5      n  the next one      + -  turn it by half a degree      f  reverse it
//      t  test: it moves, and the monitor says which way it should go      p  list all${o.clock_help}
//      S  save for good      R  forget all trims and directions      x  leave setup
//   g  get up: stand and wait for a command. Once a setup is saved, the robot does this by itself when it gets power.
//   o  all servos off
//
// REMOTE CONTROL: the same Serial Monitor, or a Bluetooth serial module such as an HC-05 on the same serial port (unplug it
// while you upload). One letter is one command:
${o.keys}// It stops by itself: when no command came for a while (STOP_AFTER)${o.fall_help}, and on a low battery (BATTERY_PIN).
#include <Wire.h>
#include <${o.header}>
#if defined(ARDUINO_ARCH_SAMD) || defined(ARDUINO_ARCH_SAM) || defined(ARDUINO_ARCH_MBED)
#define NO_EEPROM                  // these boards cannot remember the setup: S prints a line to paste below instead
#else
#include <EEPROM.h>
#endif
#ifndef PROGMEM                    // the tables live in flash: an Uno has only 2 KB of RAM
#define PROGMEM
#endif
#ifndef pgm_read_word
#define pgm_read_word(p) (*(const uint16_t *)(p))
#endif
#ifndef pgm_read_byte
#define pgm_read_byte(p) (*(const uint8_t *)(p))
#endif
#define REMOTE Serial              // where the commands come from; Serial2, say, if a Bluetooth module sits there

const unsigned long STOP_AFTER = 5000;    // ms without a command until it stops; 0 = walk until x
const int LEG_PAUSE = 250;                // ms between two legs when the servos start: all at once would pull the supply down
// Low battery: battery plus - ${o.r1}k resistor - this pin - 10k resistor - ground. Example: BATTERY_PIN = A0. -1 = not connected
const int BATTERY_PIN = -1;
const float LOW_BATTERY = ${fixed(o.low, 1)};           // volts; ${o.cells} lithium cells at 3.3 V each
const float DIVIDER = ${o.ratio};                  // battery volts for each volt at the pin
#if defined(ESP32)
const float ADC_STEP = 3.3 / 4095;
#elif defined(__AVR__)
const float ADC_STEP = 5.0 / 1023;
#else
const float ADC_STEP = 3.3 / 1023;
#endif

const int N = ${o.n};
const char NAMES[] PROGMEM = "${o.names} ";
const byte LEG_END[] = {${o.legs}};       // the servos start in these groups
// Tables in units of ${o.unit} rad. One column per joint, in the order of NAMES.
const int16_t HOME_[N] PROGMEM = {${o.home}};      // standing
const int16_t LOW_[N] PROGMEM  = {${o.lo}};
const int16_t HIGH_[N] PROGMEM = {${o.hi}};
const int8_t TEST[N] PROGMEM = {${o.tests}};      // degrees that t moves a joint
const int BLOCKS = ${o.blocks};
// Rows: offset, sin, cos, sin of the double angle, cos of the double angle.
// First block: walking forward.${o.blocks_note}
const int16_t GAIT[BLOCKS][5][N] PROGMEM = {
${o.gait}};
const float UNIT = ${o.unit}, FREQ = ${fixed(o.freq, 4)};

const bool SET_UP = false;         // true: the numbers below are already right for your robot
struct Setup { uint16_t id; int8_t dir[N], trim[N]; };     // trim in half degrees
Setup cal = {${o.id}u, {${o.dirs}},
                 {${o.trims}}};
${o.imu_const}
#define say(text) REMOTE.println(F(text))
int16_t table(const int16_t *p) { return (int16_t)pgm_read_word(p); }
float angle(int i, float rad) { return cal.dir[i] * rad + cal.trim[i] * 0.00872665; }     // of the servo, from its middle
${o.driver}

enum { LIMP, STANDING, SETTING };
byte mode = LIMP;
bool walked = false, low = false;
float want[4] = {0, 0, 0, 0};      // the stick: forward, side, turn, go
float now_[4] = {1, 0, 0, 0};      // the stick as the legs feel it: a command takes effect over 0.4 s
unsigned long heard = 0, next_ = 0, tick = 0;

void sayName(int i) {
  char c;
  for (const char *p = NAMES; (c = pgm_read_byte(p)); p++) {
    if (c == ' ') i--;
    else if (i == 0) REMOTE.write(c);
  }
}

void way(int i) {                  // where the test move should go, seen from the robot
  switch (i) {
${o.ways}  }
}

void halt() { want[0] = want[1] = want[2] = want[3] = 0; }

void letGo() { servosOff(); halt(); mode = LIMP; }

void switchOn(const float *u) {       // one leg after another
  for (byte k = 0; k < sizeof(LEG_END); k++) { sendAll(u, LEG_END[k]); delay(LEG_PAUSE); }
}

void standUp() {
  if (mode == LIMP) startServos();  // again: a dip of the supply may have reset the servo board or a servo
${o.imu_start}  float u[N];
  for (int i = 0; i < N; i++) u[i] = table(&HOME_[i]) * UNIT;
  halt();
  walked = low = false;
  now_[0] = 1; now_[1] = now_[2] = now_[3] = 0;
  switchOn(u);
  mode = STANDING;
  next_ = millis();
  say("Standing. Waiting for a command.");
}

void middle(int i, float rad) {    // all joints in the middle, joint i turned by rad
  float u[N];
  for (int k = 0; k < N; k++) u[k] = k == i ? rad : 0;
  if (mode == SETTING) sendAll(u, N); else switchOn(u);
}

int pick = 0, number = -1;
void show(int i) {
  REMOTE.print(i); REMOTE.print(' '); sayName(i);
  REMOTE.print(F("  trim ")); REMOTE.print(cal.trim[i]); REMOTE.println(cal.dir[i] < 0 ? F(" reversed") : F(""));
}

void save() {
#ifdef NO_EEPROM
  say("This board cannot save. Paste this over the old line, and set SET_UP to true:");
  REMOTE.print(F("Setup cal = {${o.id}u, {"));
  for (int i = 0; i < N; i++) { REMOTE.print(cal.dir[i]); REMOTE.print(i < N - 1 ? F(", ") : F("}, {")); }
  for (int i = 0; i < N; i++) { REMOTE.print(cal.trim[i]); REMOTE.print(i < N - 1 ? F(", ") : F("}};\\n")); }
#else
  EEPROM.put(0, cal);
#if defined(ESP32) || defined(ESP8266) || defined(ARDUINO_ARCH_RP2040)
  EEPROM.commit();
#endif
  say("Saved.");
#endif
}

bool load() {                      // false: never saved, or saved by a robot with other joints
#ifdef NO_EEPROM
  return SET_UP;
#else
#if defined(ESP32) || defined(ESP8266) || defined(ARDUINO_ARCH_RP2040)
  EEPROM.begin(sizeof(Setup));
#endif
  Setup s;
  EEPROM.get(0, s);
  if (s.id != cal.id) return SET_UP;
  cal = s;
  return true;
#endif
}

void choose() {
  if (number < 0) return;
  if (number < N) { pick = number; show(pick); } else say("There is no such servo.");
  number = -1;
}

void setupKey(char c) {
  if (c >= '0' && c <= '9') { number = min((number < 0 ? 0 : number) * 10 + c - '0', 999); return; }
  choose();
  int8_t &trim = cal.trim[pick], &dir = cal.dir[pick];
  switch (c) {
    case 'n': pick = (pick + 1) % N; break;
    case '+': if (trim < 60) trim++; break;      // more than 30 degrees: rather move the horn by a tooth
    case '-': if (trim > -60) trim--; break;
    case 'f': dir = -dir; break;
    case 'R': for (int i = 0; i < N; i++) { cal.dir[i] = 1; cal.trim[i] = 0; } say("All forgotten. S makes it last."); break;
    case 't':
      sayName(pick); REMOTE.print(F(" moves ")); REMOTE.print(abs((int8_t)pgm_read_byte(&TEST[pick]))); REMOTE.print(F(" degrees: "));
      way(pick); say(". Other way? Send f.");
      middle(pick, (int8_t)pgm_read_byte(&TEST[pick]) * 0.0174533); delay(1200); middle(pick, 0);
      return;
    case 'p': for (int i = 0; i < N; i++) show(i); return;
${o.clock_key}    case 'S': save(); return;
    case 'o': letGo(); say("Servos off."); return;
    case 'x': standUp(); return;
    default: return;
  }
  middle(pick, 0);
  show(pick);
}

void driveKey(char c) {
  if (c == 'g') { if (mode == STANDING) halt(); else standUp(); return; }
  if (c == 'o') { letGo(); say("Servos off."); return; }
  if (c == 'c') { halt(); middle(0, 0); mode = SETTING; say("Setup. All joints in the middle."); show(pick); return; }
  if (!strchr("${o.letters}", c) || !c) return;
  if (mode == LIMP) { say("Servos are off. g: get up, c: setup"); return; }
  if (low) { say("Battery low."); return; }
  if (millis() - heard > 100) { want[0] = want[1] = want[2] = 0; want[3] = 1; }   // after a pause: a new command
  heard = millis();
${o.cases}  if (c == 'x') halt();
  if (want[3] && !walked) { walked = true; tick = 0; now_[3] = 1; }     // the first step since it stood up: begin as in the simulation
}

void checkBattery() {
  static float volts = 0;
  if (BATTERY_PIN < 0) return;
  float v = analogRead(BATTERY_PIN) * ADC_STEP * DIVIDER;
  volts = volts ? volts + 0.02 * (v - volts) : v;           // a jerk of a servo is no empty battery
  if (volts < LOW_BATTERY && !low) { low = true; halt(); say("Battery low: stopped. Charge it."); }
}

void setup() {
  REMOTE.begin(9600);
  Wire.begin();
#ifdef WIRE_HAS_TIMEOUT
  Wire.setWireTimeout(3000, true);     // a loose wire must not freeze the legs
#endif
  bool ready = load();
  startServos();
  for (int i = 0, bad = 0; i < N; i++) if (!answers(i)) { if (!bad++) REMOTE.print(F("No answer from: ")); sayName(i); REMOTE.print(i < N - 1 ? F(" ") : F("\\n")); }
  if (ready) standUp();
  else say("New robot: servos off. Hold it in the air and send c for setup, or g to get up.");
  next_ = millis();
}

void loop() {
  if ((long)(millis() - next_) < 0) return;
  next_ += 20;                      // 50 times a second
  if ((long)(millis() - next_) > 100) next_ = millis();     // it was busy with something else: do not hurry after it
  while (REMOTE.available()) if (mode == SETTING) setupKey(REMOTE.read()); else driveKey(REMOTE.read());
  if (mode == SETTING) {               // a number needs no Enter: a short pause will do
    static byte quiet = 0;
    quiet = number < 0 ? 0 : quiet + 1;
    if (quiet > 25) choose();
  }
  if (mode != STANDING) return;
  checkBattery();
  if (STOP_AFTER && want[3] && millis() - heard > STOP_AFTER) { halt(); say("No command: stopped."); }
  if (walked) for (int k = 0; k < 4; k++) now_[k] += constrain(want[k] - now_[k], -0.05, 0.05);
  float t = tick * 0.02, a = 6.2831853 * fmod(FREQ * t, 1.0);
  if (walked) tick++;
  float ramp = (t < 0.4 ? t / 0.4 : 1) * now_[3];
  float wave[5] = {1, sin(a), cos(a), sin(2 * a), cos(2 * a)};
${o.stick}  int16_t mix[BLOCKS][5];           // whole numbers: float sums over all tables would take an Uno most of its 20 ms
  for (int c = 0; c < BLOCKS; c++) for (int h = 0; h < 5; h++) mix[c][h] = lround(8192 * ramp * e[c] * wave[h]);
${o.imu_loop}  float u[N];
  for (int i = 0; i < N; i++) {
    int32_t s = 0;
    for (int c = 0; c < BLOCKS; c++) for (int h = 0; h < 5; h++) if (mix[c][h]) s += (int32_t)mix[c][h] * table(&GAIT[c][h][i]);
    u[i] = (table(&HOME_[i]) + s / 8192.0) * UNIT;
${o.imu_use}    u[i] = constrain(u[i], table(&LOW_[i]) * UNIT, table(&HIGH_[i]) * UNIT);
  }
  sendAll(u, N);
}
`

const DRIVERS = {
  pwm: ['Adafruit_PWMServoDriver.h', o => `// Boards: any Arduino or ESP32, plus ${o.boards} PCA9685 servo driver${o.s}${o.imu}.
// Library: "Adafruit PWM Servo Driver Library". Servos need their own supply, not the Arduino's pin.
// Joint number i goes to channel i.`, o => `
const float US_PER_RAD = 636.6;   // 500-2500 us over 180 degrees. A 270 degree servo: 424.4. Test (t) and measure the angle
const int PULSE_MIN = ${o.us_min}, PULSE_MAX = ${o.us_max};   // us. If a servo hums at the end of its way, bring these closer to 1500
// The clock of each PCA9685 should be 25 MHz, but real ones run at 23 to 27, and all pulses are wrong by as much. To measure it: setup,
// choose a servo of that board, wire from its signal pin to CLOCK_PIN, send k. Write the number it prints here and upload again.
const float PWM_CLOCK[] = {${o.clocks}};
const int CLOCK_PIN = 2;
Adafruit_PWMServoDriver board[] = {${o.init}};
float tickUs(int b) { return floor(PWM_CLOCK[b] / 204800 + 0.5) * 1e6 / PWM_CLOCK[b]; }      // length of one of 4096 ticks at 50 Hz
void servosOff() { for (int i = 0; i < N; i++) board[i / 16].setPWM(i % 16, 0, 4096); }      // no pulse: the servo lets go
void startServos() {
  for (int b = 0; b < ${o.boards}; b++) { board[b].begin(); board[b].setOscillatorFrequency(PWM_CLOCK[b]); board[b].setPWMFreq(50); }
  Wire.setClock(400000);          // the usual 100 kHz is too slow for many servos
  servosOff();
}
bool answers(int i) { Wire.beginTransmission(0x40 + i / 16); return Wire.endTransmission() == 0; }
void sendAll(const float *rad, int count) {       // the first \`count\` servos; the others stay as they are
  float us[${o.boards}];
  for (int b = 0; b < ${o.boards}; b++) us[b] = tickUs(b);
  for (int i = 0; i < count; i++)
    board[i / 16].setPWM(i % 16, 0, lround(constrain(1500 + angle(i, rad[i]) * US_PER_RAD, PULSE_MIN, PULSE_MAX) / us[i / 16]));
}
void measureClock(int i) {
  int b = i / 16;
  float sum = 0, sent = lround(1500 / tickUs(b)) * tickUs(b);
  board[b].setPWM(i % 16, 0, lround(1500 / tickUs(b)));
  pinMode(CLOCK_PIN, INPUT);
  for (int k = 0; k < 20; k++) sum += pulseIn(CLOCK_PIN, HIGH, 50000) / 20.0;
  if (sum < 1200 || sum > 1800) { REMOTE.println(F("No servo pulse on CLOCK_PIN.")); return; }
  REMOTE.print(F("PWM_CLOCK of board ")); REMOTE.print(b); REMOTE.print(F(": ")); REMOTE.println((long)(PWM_CLOCK[b] * sent / sum));
}`],
  feetech: ['SCServo.h', o => `// These are serial-bus servos: a PCA9685 cannot drive them.
// Boards: a board with a free Serial1 (ESP32, Mega, Teensy), plus a Feetech bus servo adapter${o.imu}.
// Library: "SCServo" from Feetech. First give the servos the ids 1, 2, 3... one at a time, in the order of the joints below.`, o => `
SMS_STS bus;
uint8_t ids[N], acc[N];
int16_t pos[N];
uint16_t vel[N];
int holding = 0;                  // so many servos are switched on
void servosOff() { for (int i = 0; i < N; i++) bus.EnableTorque(i + 1, 0); holding = 0; }
void startServos() {
  Serial1.begin(1000000);         // on an ESP32: Serial1.begin(1000000, SERIAL_8N1, RX_PIN, TX_PIN)
  bus.pSerial = &Serial1;
  for (int i = 0; i < N; i++) { ids[i] = i + 1; acc[i] = 0; vel[i] = 0; }   // 0: as fast as it can
  servosOff();
}
bool answers(int i) { return bus.Ping(i + 1) == i + 1; }
void sendAll(const float *rad, int count) {       // the first \`count\` servos; the others stay as they are
  for (int i = 0; i < count; i++) pos[i] = constrain(2048 + angle(i, rad[i]) * 651.9, 0, 4095);   // 4096 steps a turn
  for (; holding < count; holding++) bus.EnableTorque(holding + 1, 1);
  bus.SyncWritePosEx(ids, count, pos, vel, acc);
}`],
  dynamixel: ['Dynamixel2Arduino.h', o => `// These are serial-bus servos: a PCA9685 cannot drive them.
// Board: OpenRB-150 (an Uno or Mega with a DYNAMIXEL Shield does not work with this sketch: the shield takes the port that this sketch talks to you on)${o.imu}. Library: "Dynamixel2Arduino".
// First use DYNAMIXEL Wizard to give the servos the ids 1, 2, 3... in the order of the joints below, and 1000000 baud.`, o => `
const int DIR_PIN = -1;
Dynamixel2Arduino bus(Serial1, DIR_PIN);
int holding = 0;                  // so many servos are switched on
void servosOff() { for (int i = 1; i <= N; i++) bus.torqueOff(i); holding = 0; }
void startServos() {
  bus.begin(1000000);
  bus.setPortProtocolVersion(2.0);
  servosOff();                    // the mode can only be changed while the servo is off
  for (int i = 1; i <= N; i++) bus.setOperatingMode(i, OP_POSITION);
}
bool answers(int i) { return bus.ping(i + 1); }
void sendAll(const float *rad, int count) {       // the first \`count\` servos; the others stay as they are
  for (; holding < count; holding++) bus.torqueOn(holding + 1);
  for (int i = 0; i < count; i++) bus.setGoalPosition(i + 1, 180 + angle(i, rad[i]) * 57.2958, UNIT_DEGREE);
}`],
}

const IMU_CODE = o => `
// Posture feedback from an MPU6050, mounted flat: its x axis forward, y left, z up.
const float FALLEN = 0.8;                 // rad: leaning further than this for 0.2 s is a fall, and the servos let go
const int16_t GAIN[N][6] PROGMEM = {${o.gain}};    // in 1/1000
const float TC = ${fixed(o.c, 4)}, TS = ${fixed(o.s, 4)};   // travel direction against the body's x axis
float roll_ = 0, pitch_ = 0, yaw_ = 0, bias[3] = {0, 0, 0};
byte down = 0, lost = 0;                  // steps in a row on its side, and without an answer from the sensor

bool readImu(float *a, float *g) {
  int16_t v[7];
  Wire.beginTransmission(0x68); Wire.write(0x3B); Wire.endTransmission(false);
  if (Wire.requestFrom(0x68, 14) != 14) return false;
  for (int i = 0; i < 7; i++) { int hi = Wire.read(); int lo = Wire.read(); v[i] = (int16_t)((hi << 8) | lo); }
  for (int i = 0; i < 3; i++) { a[i] = v[i] / 16384.0; g[i] = v[i + 4] / 131.0 * 0.0174533 - bias[i]; }
  return true;
}

bool startImu() {                         // the robot is still: what the gyro shows now is its error, and gravity says how it leans
  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0);
  if (Wire.endTransmission()) return false;
  delay(100);
  float a[3], g[3], sum[3], least, most;
  for (byte turn = 0; turn < 5; turn++) {
    for (int i = 0; i < 3; i++) bias[i] = sum[i] = 0;
    least = 99; most = -99;
    for (int k = 0; k < 100; k++) {
      if (!readImu(a, g)) return false;
      for (int i = 0; i < 3; i++) { sum[i] += g[i] / 100; least = min(least, g[i]); most = max(most, g[i]); }
      delay(3);
    }
    if (most - least < 0.3) break;
    REMOTE.println(F("Hold it still..."));
  }
  for (int i = 0; i < 3; i++) bias[i] = sum[i];
  float ax = TC * a[0] - TS * a[1], ay = TS * a[0] + TC * a[1];
  roll_ = atan2(ay, a[2]); pitch_ = atan2(-ax, sqrt(ay * ay + a[2] * a[2])); yaw_ = 0;
  down = lost = 0;
  return true;
}

bool posture(float *sig, float dt) {
  float a[3], g[3];
  if (!readImu(a, g)) return false;
  float ax = TC * a[0] - TS * a[1], ay = TS * a[0] + TC * a[1];
  float gx = TC * g[0] - TS * g[1], gy = TS * g[0] + TC * g[1];
  roll_  = 0.98 * (roll_  + gx * dt) + 0.02 * atan2(ay, a[2]);
  pitch_ = 0.98 * (pitch_ + gy * dt) + 0.02 * atan2(-ax, sqrt(ay * ay + a[2] * a[2]));
  yaw_ += g[2] * dt;
  float s[6] = {roll_, pitch_, yaw_, gx / 10, gy / 10, g[2] / 10};
  for (int i = 0; i < 6; i++) sig[i] = constrain(s[i], -1, 1);
  return true;
}
`

/** The steering part of a gait, or null if it has none or no direction worked. */
export const steers = gait => { const d = gait.drive; return d && (d.back || d.side || d.turn) ? d : null }

function sketch(r, gait) {
  const n = r.nu, fb = gait.fb, dr = steers(gait), imu = fb.some(b => b.some(v => v)), boards = (n + 15) >> 4, kinds = new Set(r.names.map(k => r.servos[k].bus || 'pwm')), kind = kinds.size === 1 ? [...kinds][0] : 'pwm'
  const [header, note, driver] = DRIVERS[kind], us = Math.max(.1, ...r.lo.map(Math.abs), ...r.hi.map(Math.abs)) < 1.41 ? 600 : 500      // 81 degrees each way, or all that a servo has
  const fill = {boards, s: boards > 1 ? 's' : '', imu: imu ? ', and an MPU6050 motion sensor' : '', us_min: us, us_max: 3000 - us, clocks: range(boards).map(() => '25.0e6').join(', '),
    init: range(boards).map(b => `Adafruit_PWMServoDriver(0x${(0x40 + b).toString(16).padStart(2, '0')})`).join(', ')}
  const can = dr || {back: 0, side: 0, turn: 0}, keys = [['w', 'forward', 'want[0] = 1; want[1] = 0;']]
  if (can.back) keys.push(['s', 'back', `want[0] = ${-can.back}; want[1] = 0;`])
  if (can.turn) keys.push(['a', 'turn left on the spot', 'want[2] = 1; want[1] = 0;'], ['d', 'turn right on the spot', 'want[2] = -1; want[1] = 0;'])
  if (can.side) keys.push(['q', 'step left', 'want[0] = want[2] = 0; want[1] = 1;'], ['e', 'step right', 'want[0] = want[2] = 0; want[1] = -1;'])
  let text = keys.map(([k, v]) => `//   ${k}  ${v}\n`).join('') + '//   x  stop and stand\n'
  if (can.turn) text += '// Letters sent together add up: wa walks forward in a curve to the left' + (can.back ? ', sd goes back and turns right.\n' : '.\n')
  const missing = [['back', 'go backwards'], ['turn', 'turn'], ['side', 'step sideways']].filter(([k]) => !can[k]).map(([, v]) => v)
  if (missing.length) text += gait.drive !== undefined ? `// This robot did not learn to ${missing.join(' or ')}.\n` : '// This gait was made without steering.\n'
  // the tables become whole numbers of two bytes: half the flash, and an Uno adds them up many times faster than floats
  const waves = [WAVES.map(h => gait[h]), ...dr ? dr.waves : []], home = r.home.subarray(7), [lo, hi] = [r.lo, r.hi].map(a => a.map(v => clip(v, -PI, PI)))
  const top = max([...waves.flat(2), ...home, ...lo, ...hi].map(Math.abs)), unit = [1e-4, 2e-4, 5e-4, 1e-3, 1e-2].find(u => top / u < 32767)
  if (!unit) throw new Problem('this gait has numbers that no joint can follow')
  const whole = (a, u = unit) => Array.from(a, v => String(rint(v / u))).join(', '), names = r.names.map(x => x.replace(/[^\p{L}\p{N}_.-]/gu, '_')), limb = names.map(x => x.replace(/\d+(?=(_[LR])?$)/, ''))      // fore2_L -> fore_L
  const ways = jointWays(r), said = new Map(), volts = r.names.map(k => r.servos[k].volts).filter(Boolean), cells = volts.length ? cellsFor(max(volts)) : 2, ratio = divider(cells)
  ways.forEach(([, words], i) => said.set(words, [...said.get(words) || [], i]))
  return SKETCH({name: r.name, n, freq: gait.freq, header, driver: driver(fill), names: names.join(' '), unit, cells, ratio, low: 3.3 * cells, r1: 10 * (ratio - 1),
    note: note(fill) + (kinds.size > 1 ? '\n// WARNING: this robot mixes PWM and serial-bus servos. Only the PWM ones can work with this sketch.' : ''),
    keys: text, letters: keys.map(k => k[0]).join('') + 'x', cases: keys.map(([k, , v]) => `  if (c == '${k}') { ${v} }\n`).join(''),
    home: whole(home), lo: whole(lo), hi: whole(hi), tests: ways.map(w => w[0]).join(', '), legs: range(n).map(i => i + 1).filter(i => i === n || limb[i] !== limb[i - 1]).join(', '),
    ways: [...said].map(([words, who]) => who.map(i => `    case ${i}:`).join('') + ` REMOTE.print(F("${words}")); break;\n`).join(''),
    blocks: waves.length, blocks_note: dr ? ' Then what the stick adds to it: forward (counted from full speed), side, turn.' : '', gait: waves.map(T => ' {\n' + T.map(a => '  {' + whole(a) + '},\n').join('') + ' },\n').join(''),
    id: sum([...names.join(' ')].map((c, k) => (k + 1) * c.codePointAt(0))) % 65521 + 1, dirs: range(n).map(() => '1').join(', '), trims: range(n).map(() => '0').join(', '),
    fall_help: imu ? ', after a fall (FALLEN: the servos let go)' : '', clock_help: kind === 'pwm' ? '      k  measure the clock (see PWM_CLOCK)' : '', clock_key: kind === 'pwm' ? "    case 'k': measureClock(pick); return;\n" : '',
    stick: dr ? '  float e[4] = {1, now_[0] - 1, now_[1], now_[2] * (1 - 0.6f * fabs(now_[0]))};   // turns less sharply while it also walks\n' : '  float e[1] = {1};\n',
    imu_const: imu ? IMU_CODE({gain: fb.map(b => '{' + whole(b.map(v => clip(v, -32, 32)), 1e-3) + '}').join(', '), c: Math.cos(r.yaw0), s: Math.sin(r.yaw0)}) : '',
    imu_use: imu ? '    for (int k = 0; k < 6; k++) u[i] += table(&GAIN[i][k]) * 0.001 * sig[k];\n' : '',
    imu_start: imu ? '  if (!startImu()) { letGo(); say("No motion sensor. Check its wires."); return; }\n' : '',
    imu_loop: !imu ? '' : `  float sig[6] = {0, 0, 0, 0, 0, 0};
  if (posture(sig, 0.02)) lost = 0;
  else if (++lost > 10) { letGo(); say("Motion sensor lost: servos off."); return; }
  down = fabs(roll_) > FALLEN || fabs(pitch_) > FALLEN ? down + 1 : 0;
  if (down > 10) { letGo(); say("Fell: servos off. Put it on its feet and send g."); return; }
` + (dr ? '  if (!walked || fabs(e[3]) > 0.02) yaw_ = sig[2] = 0;     // while it turns, any heading is the right one\n' : '  if (!walked) yaw_ = sig[2] = 0;\n')})
}

// ------------------------------------------------------------------ a robot to look at, on the page's own thread

/** Simulates what `live` describes, 20 ms per step, with the same control law as the search, the 3D page and the Arduino sketch. */
export class Walker {
  constructor(mj, live) {
    this.mj = mj; this.live = live; this.model = compile(mj, live.xml); this.data = new mj.MjData(this.model)
    this.nsub = Math.max(1, Math.round(CTRL_DT / this.model.opt.timestep)); this.sig = zeros(NS); this.u = zeros(live.qadr.length)
    this.setGait(live.gait); this.reset()
  }
  setGait(gait) {
    const d = gait.drive, n = this.u.length
    this.g = flat(gait); this.feels = gait.fb.some(b => b.some(v => v)); this.back = d ? d.back : 0
    this.D = d ? Float64Array.from(d.waves.flat(2)) : null
    if (this.D && this.D.length !== 3 * NW * n) throw new Problem('this gait was made for another robot')
  }
  /** Stand at x, y again, clock at zero. */
  reset(x = 0, y = 0) {
    const {data: d, live} = this
    this.mj.mj_resetData(this.model, d)
    d.qpos.set(live.qpos); d.qpos[0] = x; d.qpos[1] = y
    this.mj.mj_forward(this.model, d)
    this.t = 0; this.stick = [1, 0, 0, 1]; this.ref = 0; this.amps = 0; this.watts = 0
  }
  get qpos() { return this.data.qpos }        // views into MuJoCo's memory: read them again after every step, do not keep them
  get qvel() { return this.data.qvel }
  get xpos() { return this.data.xpos }
  get xquat() { return this.data.xquat }
  get down() { this.feel(); const up = Math.cos(this.sig[0]) * Math.cos(this.sig[1]); return up < .5 || this.data.qpos[2] + (this.live.lift || 0) * up < .45 * this.live.height }      // has it fallen?
  push(vx, vy) { this.data.qvel[0] += vx; this.data.qvel[1] += vy }
  feel() {
    const q = this.data.qpos, v = this.data.qvel, h = -this.live.yaw0 / 2, h0 = Math.cos(h), h3 = Math.sin(h), cy = Math.cos(2 * h), sy = -Math.sin(2 * h), s = this.sig
    const w = q[3] * h0 - q[6] * h3, x = q[4] * h0 + q[5] * h3, y = q[5] * h0 - q[4] * h3, z = q[3] * h3 + q[6] * h0
    s[0] = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)); s[1] = Math.asin(clip(2 * (w * y - z * x), -1, 1)); s[2] = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
    s[3] = cy * v[3] - sy * v[4]; s[4] = sy * v[3] + cy * v[4]; s[5] = v[5]
    return s
  }
  /** want: [forward -1..1, side -1..1 (left is +), turn -1..1 (left is +), go 0 or 1]. A gait that never learned to steer only walks and stops. */
  step(want = [1, 0, 0, 1]) {
    const {live, data: d, model: m, g, D, stick: k, u} = this, n = u.length, aim = D ? [clip(want[0], -this.back, 1), clip(want[1], -1, 1), clip(want[2], -1, 1), want[3] ? 1 : 0] : [1, 0, 0, want[3] ? 1 : 0]
    for (let i = 0; i < 4; i++) k[i] += clip(aim[i] - k[i], -CTRL_DT / .4, CTRL_DT / .4)
    const e = [k[0] - 1, k[1], k[2] * (1 - .6 * Math.abs(k[0]))], a = 2 * PI * g[0] * this.t, b = [1, Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a)], ramp = Math.min(1, this.t / .4) * k[3], s = this.feel()
    if (Math.abs(e[2]) > .02) this.ref = s[2]
    for (let j = 0; j < n; j++) {
      let v = 0
      for (let h = 0; h < NW; h++) { let w = g[1 + j * W + h]; if (D) for (let c = 0; c < 3; c++) w += e[c] * D[(c * NW + h) * n + j]; v += w * b[h] }
      v = live.qpos[live.qadr[j]] + ramp * v
      if (this.feels) for (let i = 0; i < NS; i++) v += g[1 + j * W + NW + i] * clip((i === 2 ? wrap(s[2] - this.ref) : s[i]) * SIG_SCALE[i], -1, 1)
      u[j] = clip(v, live.lo[j], live.hi[j])
    }
    d.ctrl.set(u)
    let amps = 0
    for (let i = 0; i < this.nsub; i++) {
      this.mj.mj_step(m, d)
      if (live.amps) for (let j = 0, f = d.actuator_force, v = d.qvel; j < n; j++) {
        const S = live.stall[j]
        amps += live.amps[j] * (live.idle + (1 - live.idle) * Math.abs(clip(f[j] - S / live.speed[j] * v[live.dadr[j]], -S, S)) / S)
      }
    }
    this.t += CTRL_DT; this.amps = amps / this.nsub; this.watts = this.amps * (live.volts || 0)
  }
  delete() { this.data.delete(); this.model.delete() }
}
