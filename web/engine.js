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

   onProgress({phase: 'train', round: 1..3, ideas: [{label, score}], walks, budget, best, bestGait, sample: [{gait, score, fell, distance}], history, seconds})
     once per generation. `sample` has up to 12 gaits of the generation that was just tried, good and bad mixed, to show side by side.
   exam and steer report {phase, part, done: 0..1}; steer also {sample: [{gait, stick, score}]}, to show candidates that try a command.

   const w = new Walker(engine.mj, live); w.step([forward, side, turn, go]); w.qpos, w.xpos, w.xquat     // 20 ms per step; w.delete() at the end

   The same seed gives the same gait on any number of workers: all random numbers are drawn here or from a seed that travels with each walk. */

export const VERSION = '0.2.0'
export const MUJOCO_JS = 'https://cdn.jsdelivr.net/npm/@mujoco/mujoco@4.2.0/mujoco.js'
export const CTRL_DT = .02                    // the controller runs at 50 Hz, like a hobby servo
const WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2'], NW = 5, NS = 6, W = NW + NS      // per joint: 5 wave numbers, then 6 posture gains
const ODD = [-1, 1, -1, -1, 1, -1]            // sign of each signal seen in a left-right mirror
const SIG_SCALE = [1, 1, 1, .1, .1, .1]
const PACE = 8, HEAT = 14                     // how much the search values speed, and cool motors
const HOT = .33                               // a servo that averages more than about a third of its stall torque overheats
const IDLE = .06                              // a servo that turns without load draws about this share of its stall current
const PRINTED = 600                           // kg/m3: a 3D-printed part, walls and infill, not solid plastic
const AHEAD = [1, 0, 0, 1]                    // the stick: forward, side, turn, go
const PI = Math.PI, RAD = PI / 180

// stall torque N*m, no-load speed rad/s, mass kg, body size m, stall current A: see itwalks.py for the sources
export const SERVOS = {
  'SG90': {torque: .176, speed: 10.5, mass: .009, size: [.023, .012, .027], volts: 4.8, amps: .6},
  'MG90S': {torque: .176, speed: 10.5, mass: .0134, size: [.023, .012, .029], volts: 4.8, amps: .7},
  'MG996R': {torque: .92, speed: 6.2, mass: .055, size: [.041, .020, .043], volts: 4.8, amps: 2.5},
  'DS3218': {torque: 1.96, speed: 7.5, mass: .060, size: [.040, .020, .040], volts: 6.8},
  'STS3215': {bus: 'feetech', torque: 1.91, speed: 5.5, mass: .055, size: [.045, .025, .035], volts: 7.4, amps: 2.5},
  'STS3215-12V': {bus: 'feetech', torque: 2.94, speed: 4.7, mass: .055, size: [.045, .025, .035], volts: 12, amps: 2.7},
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

export function servo(ref) {
  if (isObject(ref)) {
    const missing = ['mass', 'speed', 'torque'].filter(k => !has(ref, k))
    if (missing.length) throw new Problem(`custom servo needs ${repr(missing)} (N*m, rad/s, kg)`)
    for (const k of ['torque', 'speed', 'mass']) if (!(num(ref[k], `custom servo ${k}`) > 0)) throw new Problem(`custom servo ${k} must be above 0, got ${repr(ref[k])}`)
    return {size: [.03, .02, .03], name: 'custom', ...ref}
  }
  for (const [name, s] of Object.entries(SERVOS)) if (name.toLowerCase() === String(ref).toLowerCase()) return {name, ...s}
  throw new Problem(`unknown servo ${repr(ref)}. Known: ${Object.keys(SERVOS).join(', ')}; or give {"torque": N*m, "speed": rad/s, "mass": kg}`)
}

/** Stall current, and whether it is only an estimate: known servos turn 43-76% of volts x stall amps into torque x speed; take 55%. */
function stallAmps(s) {
  if (s.amps) return [+s.amps, false]
  if (!s.volts) return [null, true]
  return [s.torque * s.speed / .55 / s.volts, true]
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

/** One solid. Sizes are full lengths in meters; a capsule/cylinder may run `from` -> `to`. */
function addShape(body, s, where, color, flip = 1) {
  if (!isObject(s)) throw new Problem(`${where}: a shape must look like {"shape": "box", "size": [x, y, z]}, got ${repr(s)}`)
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
  robot.body.forEach((s, i) => addShape(root, s, `body[${i}]`, color))
  robot.limbs.forEach((limb, li) => {
    if (!isObject(limb)) throw new Problem(`limbs[${li}] must be an object with \`links\`, got ${repr(limb)}`)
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
        if (!isObject(ln)) throw new Problem(`${where} must be an object, got ${repr(ln)}`)
        let ax = get(ln, 'axis', 'pitch')
        ax = typeof ax === 'string' && has(AXES, ax) ? AXES[ax] : vec(ax, `${where} axis`)
        const l = norm(ax)
        if (!(l > 0)) throw new Problem(`${where} axis has no direction`)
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
          if (isObject(sh) && !has(sh, 'at') && !has(sh, 'to')) sh = {...sh, at: [pos[0], pos[1] * flip, pos[2]]}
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

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The tree as MuJoCo XML, with servos modelled as hobby servos: full torque at 8 degrees of error, falling to 0 at the no-load speed.
    play: degrees of free travel between every motor and its link. feet: add the sensors the search needs. balls: something to throw at it. */
function mjcf(t, {excludes = [], feet = null, play = 0, dt = .005, iters = [10, 10], cone = 'pyramidal', balls = 0, ball = 0, ballMass = 0} = {}) {
  const v = a => a.map(String).join(' '), out = []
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
      g.mass !== undefined ? `mass="${g.mass}"` : `density="${g.density}"`} rgba="${v(g.rgba)}" ${g.solid ? 'contype="3" conaffinity="2" friction="1 .01 .001"' : 'contype="0" conaffinity="0" group="1"'}/>`)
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
  <option timestep="${dt}" integrator="implicitfast" iterations="${iters[0]}" ls_iterations="${iters[1]}" cone="${cone}"/>
  <size memory="4M"/>
  <worldbody>
    <geom name="ground" type="plane" size="0 0 1" contype="0" conaffinity="1" friction="1 .01 .001" rgba=".93 .94 .95 1"/>
${out.join('\n')}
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
    this.pose(q); this.findFeet(); this.bend(); this.pose(this.home)
    this.height = d.xpos[5]; this.baseY = d.xpos[4]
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
      if (z < .15 * this.home[2] + .004) this.feet.push({b, p: [d.geom_xpos[3 * g], d.geom_xpos[3 * g + 1], z]})
    }
    for (const {b, p} of this.feet) { const [J, Jr] = this.jacobian(b, p); this.jac.push(J); this.jacr.push(Jr) }
  }

  /** Can this foot be pulled up without swinging it forward or tilting it? If not, the leg is straight. */
  straight(J, Jr) {
    const use = range(this.nu).filter(j => Math.abs(this.axes[j][1]) * (Math.max(...J.map(r => Math.abs(r[j]))) > 1e-6) > .7)
    if (use.length < 2) return false
    const h = this.home[2], hold = [use.map(j => J[0][j])]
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
    const {mj, model: m, data: d, home, nu} = this, H = home[2], half = range(nu).map(j => (this.lo[j] + this.hi[j]) / 2), best = home.slice()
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
    const {nu, nbody, qadr, dadr, lo, hi, stall, speed, amps, yaw0, height} = this, o = {excludes: this.excludes, feet: this.footSites}
    const loose = {qadr: qadr.map((_, i) => 7 + 2 * i), dadr: dadr.map((_, i) => 6 + 2 * i), home: new Float64Array(7 + 2 * nu)}
    loose.home.set(this.home.subarray(0, 7))
    for (let i = 0; i < nu; i++) loose.home[7 + 2 * i] = this.home[7 + i]
    const fine = {dt: .001, iters: [50, 30]}
    return this.kit_ ||= {nu, nbody, nf: this.feet.length, lo, hi, stall, speed, amps, yaw0, height, models: {
      tight: {xml: mjcf(this.tree, o), qadr, dadr, home: this.home},
      loose: {xml: mjcf(this.tree, {...o, play: this.play}), ...loose},
      fine: {xml: mjcf(this.tree, {...o, dt: .001, iters: [100, 50], cone: 'elliptic'}), qadr, dadr, home: this.home},
      play1: {xml: mjcf(this.tree, {...o, play: this.play, ...fine}), ...loose},
      play2: {xml: mjcf(this.tree, {...o, play: 2 * this.play, ...fine}), ...loose}}}
  }
}

// ------------------------------------------------------------------ simulation: one gait in one world (runs in the workers)

// what a walk returns, in this order; then per foot `down`, per joint `torque_max` and `torque_rms`
const METRICS = ['distance', 'side', 'seconds', 'fell', 'turn', 'tilt', 'power', 'slip', 'drag', 'yaw', 'dx', 'dy', 'amps', 'amps_max'], NM = METRICS.length

/** Runs walks with models it compiles once and keeps. A walk: {model, gait, seconds, world, lat, seed, tilt, noise, push, D, stick, hold, lead}.
    stick: commands of `hold` steps each; before them the robot walks `lead` steps straight ahead, and dx, dy and yaw count from there. */
export class Runner {
  constructor(mj) { this.mj = mj; this.kits = new Map() }

  add(id, kit) {
    if (this.kits.has(id)) return
    while (this.kits.size >= 4) this.drop(this.kits.keys().next().value)      // a page may try many robots; keep the last few
    this.kits.set(id, {...kit, ready: {}})
  }
  drop(id) { for (const v of Object.values(this.kits.get(id)?.ready || {})) { v.d.delete(); v.m.delete() } this.kits.delete(id) }
  close() { for (const id of [...this.kits.keys()]) this.drop(id) }

  get(kit, name) {
    if (kit.ready[name]) return kit.ready[name]
    const src = kit.models[name], m = compile(this.mj, src.xml), d = new this.mj.MjData(m)
    // the worlds change these; keep what the model says
    const base = {friction: m.geom_friction.slice(), mass: m.body_mass.slice(), inertia: m.body_inertia.slice(), force: m.actuator_forcerange.slice(), gain: m.actuator_gainprm.slice(), bias: m.actuator_biasprm.slice()}
    return kit.ready[name] = {...src, m, d, base, nsub: Math.max(1, Math.round(CTRL_DT / m.opt.timestep)), world: null}
  }

  /** A copy of the robot with different friction, mass and motor strength. */
  enter(v, w) {
    if (v.world === w) return
    const {m, base: b} = v, fr = m.geom_friction, mass = m.body_mass, I = m.body_inertia
    v.world = w
    fr.set(b.friction); mass.set(b.mass); I.set(b.inertia); m.actuator_forcerange.set(b.force); m.actuator_gainprm.set(b.gain); m.actuator_biasprm.set(b.bias)
    if (!w) return
    for (let g = 0; g < fr.length; g += 3) fr[g] = w.friction
    for (let i = 0; i < mass.length; i++) { mass[i] *= w.mass[i]; for (let k = 0; k < 3; k++) I[3 * i + k] *= w.mass[i] }
    if (w.load) { const old = mass[1]; mass[1] += w.load; for (let k = 3; k < 6; k++) I[k] *= mass[1] / old }
    const F = m.actuator_forcerange, G = m.actuator_gainprm, B = m.actuator_biasprm, ng = G.length / m.nu, nb = B.length / m.nu
    for (let i = 0; i < m.nu; i++) { const s = w.motor[i]; F[2 * i] *= s; F[2 * i + 1] *= s; G[ng * i] *= s; B[nb * i + 1] *= s }
  }

  walk(id, w) {
    const kit = this.kits.get(id), v = this.get(kit, w.model || 'tight'), {mj} = this, {m, d, nsub, qadr, dadr} = v, {nu, nf, lo, hi, stall, speed, amps, height} = kit
    this.enter(v, w.world || null)
    mj.mj_resetData(m, d)
    // views into MuJoCo's memory; compiling a model can move it, stepping cannot
    const qpos = d.qpos, qvel = d.qvel, ctrl = d.ctrl, warm = d.qacc_warmstart, sen = d.sensordata
    const rng = w.seed === undefined ? null : new Rng(w.seed), noise = w.noise || 0
    qpos.set(v.home)
    if (w.tilt) for (let j = 0; j < nu; j++) qpos[qadr[j]] += w.tilt * rng.normal()
    const steps = Math.round(w.seconds / CTRL_DT), freq = w.gait[0], g = w.gait, D = w.D || null
    let feels = false
    for (let j = 0; j < nu; j++) for (let s = NW; s < W; s++) if (g[1 + j * W + s] !== 0) feels = true
    const lat = w.lat || 0, hist = new Float64Array(4 * nu), u = new Float64Array(nu), kp = new Float64Array(nu), back = new Float64Array(nu), home = new Float64Array(nu)
    const out = new Float64Array(NM + nf + 2 * nu), down = out.subarray(NM, NM + nf), top = out.subarray(NM + nf, NM + nf + nu), sq = out.subarray(NM + nf + nu)
    for (let j = 0; j < nu; j++) { kp[j] = stall[j] / (8 * RAD); back[j] = stall[j] / speed[j]; home[j] = v.home[qadr[j]] }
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
      for (let j = 0; j < nu; j++) {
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
      if (w.push && w.push[0] === k) { qvel[0] += w.push[1]; qvel[1] += w.push[2] }
      warm.fill(0)                            // each control step starts afresh, as in Python's rollouts
      let pw = 0, am = 0, tr = 0
      path.fill(0); on.fill(0)
      for (let s = 0; s < nsub; s++) {
        mj.mj_step(m, d)
        if (rec) rec.set(qpos, (k * nsub + s) * m.nq)
        for (let j = 0; j < nu; j++) {        // what the shaft delivers (and what heats the motor): drive minus back-EMF
          const S = stall[j], vj = qvel[dadr[j]], tq = clip(clip(kp[j] * (u[j] - qpos[qadr[j]]), -S, S) - back[j] * vj, -S, S), at = Math.abs(tq)
          if (at > top[j]) top[j] = at
          sq[j] += tq * tq / nsub; pw += at * Math.abs(vj)
          if (amps) am += (IDLE + (1 - IDLE) * at / S) * amps[j]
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
      const up = Math.cos(sg[0]) * Math.cos(sg[1]), z = qpos[2]
      x = qpos[0]; y = qpos[1]
      if (!(up > .5 && z > .45 * height && z < 2.2 * height + .05)) { fell = 1; if (rec) for (let i = (k + 1) * nsub; i < steps * nsub; i++) rec.copyWithin(i * m.nq, (i - 1) * m.nq, i * m.nq); if (k < lead) { x0 = x; y0 = y; yaw = 0 } break }
      tAlive += CTRL_DT; dist = x - x0; side = Math.abs(y - y0); turned += Math.abs(sg[2]); yaw += wrap(sg[2] - last); last = sg[2]; tilt += 1 - up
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
  o.fell = a[3] > 0; o.down = a.subarray(NM, NM + nf); o.torque_max = a.subarray(NM + nf, NM + nf + nu); o.torque_rms = a.subarray(NM + nf + nu)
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
function worlds(r, n, rng, hard = 1) {
  return range(n).map(() => ({friction: rng.uniform(1 - .5 * hard, 1 + .2 * hard), mass: Float64Array.from({length: r.nbody}, () => rng.uniform(1 - .2 * hard, 1 + .2 * hard)),
    motor: Float64Array.from({length: r.nu}, () => rng.uniform(1 - .3 * hard, 1))}))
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
  constructor({url, wasm, mj, workers, workerUrl}) { Object.assign(this, {url, wasm, workerUrl}); this.local = new Runner(mj); this.want = workers; this.team = []; this.queue = []; this.closed = false }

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
      const cost = walks.map(w => -w.seconds * ({loose: 1.6, fine: 8, play1: 8, play2: 8}[w.model] || 1)), at = order(cost), size = clip(Math.floor(walks.length / (6 * Math.max(1, this.team.length))), 1, 8)
      for (let i = 0; i < at.length; i += size) this.queue.push({job, at: at.slice(i, i + size)})
      if (this.team.length) this.feed(); else this.alone()
    })
  }
  feed() {
    // two parts each: the second waits in the worker's mailbox, so it never idles between them
    for (let deep = 1; deep <= 2; deep++) for (const me of this.team) {
      if (!this.queue.length) return
      if (me.busy.size >= deep) continue
      const part = this.queue.shift(), {id, kit, walks} = part.job, key = this.key = (this.key || 0) + 1
      if (!me.kits.has(id)) {
        if (me.kits.size >= 4) me.kits.delete(me.kits.values().next().value)      // the worker forgets the same one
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
        const part = this.queue.shift()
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
    this.robots = new Map(); this.closed = false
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
      if (this.robots.size >= 8) { const [k, old] = this.robots.entries().next().value; this.robots.delete(k); old.delete() }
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
    if (M.fell) notes.push('It cannot even stand: it tips over or folds in 2 s. Put the feet under and around the body.')
    if (!r.symmetric) notes.push('Not left-right symmetric, so the search is harder. Use "mirror": true for paired limbs if that was not on purpose.')
    if (r.feet.length < 2) notes.push('Fewer than two feet reach the ground as drawn. Check the lowest points of the legs.')
    if (load[k] > HOT) notes.push(`Just standing, ${r.names[k]} already holds ${percent(load[k])} of its stall torque. Stronger servo, shorter legs or less weight.`)
    if (r.bent) notes.push('The legs were drawn straight, and a straight leg cannot step, so it starts with bent knees.')
    if (r.excludes.length) notes.push('Parts that overlap as drawn (fine at a joint): ' + r.excludes.slice(0, 6).map(p => p.join('+')).join(', '))
    return {name: r.name, about: r.about, joints: r.nu, names: r.names, servos: servoList(r), mass: r.mass, servo_mass: sum(r.names.map(n => +r.servos[n].mass)), height: r.height, size: r.size,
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
    let n = o.budget || effort(r), best = null
    for (let k = 0; k < 3; k++) {
      const tell = o.onProgress && (p => o.onProgress({...p, attempt: k + 1}))
      const gait = await this.train(source, {...o, budget: n, seed: (o.seed || 0) + 1000 * k, onProgress: tell}), result = await this.exam(source, gait, {spare: false, ...o, seed: undefined, onProgress: tell})
      const rank = [levels.indexOf(result.verdict), Math.floor(result.disturbed.walked * 10 / result.disturbed.worlds), result.speed]
      const first = best && rank.findIndex((v, i) => v !== best.rank[i])
      if (!best || first >= 0 && rank[first] > best.rank[first]) best = {rank, gait, result}
      const level = best.rank[0]
      if (o.once || level === 2 || level === 1 && k) break
      if (level === 0) n *= 2
    }
    return {gait: best.gait, result: best.result}
  }

  // ---------------------------------------------------------------- is it any good

  /** Everything here uses worlds and physics settings the search never saw. `shove` and `spare` cost about as much as the rest together. */
  async exam(source, gait, {worlds: n = 100, seed = 12345, shove = true, spare = true, maxLoad, signal, onProgress} = {}) {
    const r = await this.robot(source, maxLoad), rng = new Rng(seed), g = flat(gait), named = a => Object.fromEntries(r.names.map((k, j) => [k, a[j]])), feels = gait.fb.some(b => b.some(v => v))
    let done = 0
    const all = 3 + shove + spare + feels, tell = part => onProgress?.({phase: 'exam', part, done: ++done / all})
    const [M, F, ...loose] = await this.sim(r, [{gait: g, seconds: 10}, {gait: g, seconds: 10, model: 'fine'}, ...['play1', 'play2'].flatMap(model => [0, 1, 2].map(lat => ({gait: g, seconds: 10, model, lat})))], signal)
    const out = {distance_10s: M.distance, speed: M.distance / 10, fell: M.fell, drift: M.side, foot_on_ground: Array.from(M.down, v => round(v, 2)), trunk_drags: M.drag, slip: M.slip, power_w: M.power}
    out.load = named(Array.from(M.torque_rms, (t, j) => round(t / r.stall[j], 2))); out.peak_torque = named(Array.from(M.torque_max, v => round(v, 3)))
    out.fine_physics = {distance: F.distance, fell: F.fell}
    tell('a perfect world')
    const [H] = await this.trial(r, [g], 10, n, rng, 1, {asDrawn: false, tilt: .03, noise: .01}, signal), walked = M => M.filter(m => !m.fell && m.distance > Math.max(.3 * out.distance_10s, .25 * r.height)).length
    out.disturbed = {worlds: n, walked: walked(H), fell: H.filter(m => m.fell).length, median_distance: median(H.map(m => m.distance)), worst_distance: min(H.map(m => m.distance))}
    tell('changed worlds')
    out.play = {}
    for (const i of [0, 1]) { const B = loose.slice(3 * i, 3 * i + 3); out.play[String(r.play * (i + 1))] = B.some(m => m.fell) ? 0 : median(B.map(m => m.distance)) / 10 }
    tell('loose gears')
    if (shove) {                              // one shove from a random side, at increasing strength
      out.shove = 0
      for (const v of [.1, .2, .3, .4, .6, .8]) {
        const S = await this.sim(r, range(32).map(() => { const a = rng.uniform(0, 2 * PI); return {gait: g, seconds: 6, push: [125, v * Math.cos(a), v * Math.sin(a)]} }), signal)
        if (S.filter(m => m.fell).length > 3.2) break
        out.shove = v
      }
      tell('shoves')
    }
    if (spare) { [out.spare_kg, out.spare_kg_more] = out.fell ? [0, false] : await this.spareWeight(r, g, signal); tell('extra weight') }
    out.power = powerPlan(r, M.amps, Math.max(M.amps_max, median(H.map(m => m.amps_max)))); out.weights = weights(r)
    if (feels) {
      const [B] = await this.trial(r, [flat({...gait, fb: gait.fb.map(b => b.map(() => 0))})], 10, n, rng, 1, {asDrawn: false, tilt: .03}, signal)
      out.walked_without_sensor = walked(B); tell('without the sensor')
    }
    Object.assign(out, {mass: r.mass, height: r.height, joints: r.nu, servos: servoList(r), seconds_to_learn: gait.seconds, walks_tried: gait.evals})
    return Object.assign(out, judge(r, out))
  }

  /** How much can be strapped onto its trunk before this gait gives up? 12 changed worlds per step. */
  async spareWeight(r, g, signal) {
    const shares = [.1, .2, .3, .4, .5, .75, 1], base = worlds(r, 12, new Rng(99), .7), [{distance: alone}] = await this.sim(r, [{gait: g, seconds: 8}], signal)
    let best = 0
    for (const k of shares) {
      const M = await this.sim(r, base.map(w => ({gait: g, seconds: 8, world: {...w, load: k * r.mass}})), signal), hot = max(r.stall.map((s, j) => mean(M.map(m => m.torque_rms[j])) / s))
      if (M.filter(m => m.fell).length > 1 || median(M.map(m => m.distance)) < .5 * alone || hot > Math.max(.36, r.maxLoad + .03)) break
      best = k
    }
    return [best * r.mass, best === 1]
  }

  // ---------------------------------------------------------------- steering: one gait, driven like a toy car

  /** Teach a walking robot to go backwards, turn and step sideways, then find how hard it may do each: every command must work, both ways, in 16
      changed worlds and without cooking a servo. Returns what goes into gait.drive, or null for a robot without legs. */
  async steer(source, gait, {seed = 77, maxLoad, signal, onProgress} = {}) {
    const r = await this.robot(source, maxLoad), nu = r.nu, legs2 = r.feet.length < 4, twice = legs2 ? 2 : 1
    if (r.feet.length < 2) return null
    const t0 = now(), rng = new Rng(seed), g = flat(gait), {even, odd} = steerBasis(r, gait), L = Math.max(r.height, .05), tied = r.symmetric && (gait.mode || 'free') !== 'free'
    const start = Float64Array.from([...even[0], ...odd[0], ...odd[1]]), D = start.slice(), row = 5 * nu, put = (c, v, k = 1) => { const E = D.slice(); for (let i = 0; i < row; i++) E[c * row + i] = k * v[i]; return E }
    const mix = (x, B) => { const v = new Float64Array(row); x.forEach((k, i) => { for (let q = 0; q < row; q++) v[q] += k * B[i][q] }); return v }
    const all = twice * (STEER.back + STEER.turn) + 3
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
        return (size ? got / size : 1 + got) + 2 * m.live - 2 - .5 * m.tilt - .5 * m.slip / L - m.drag       // told to do nothing: 1 for doing nothing
      })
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
        j.x0 = j.B.map((_, i) => +(i === j.start)); j.es = new CMA(j.x0, STEER.sigma, STEER.pop, rng)
      }
      for (let k = 0; k < rounds; k++) {
        const sticks = [], Ds = []
        for (const j of jobs) {
          j.X = j.es.ask()
          for (const x of j.X) { const E = put(j.c, mix(x, j.B)); for (const s of j.sticks) { sticks.push(s); Ds.push(E) } }
        }
        const f = (await test(sticks, Ds, STEER.worlds, STEER.seconds, legs2)).map((ms, i) => value(ms, sticks[i]))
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
      await search([{c: 0, B: even, start: 0, sticks: [[-1, 0, 0, 1], [0, 0, 0, 1], ...legs2 ? [[0, 0, 0, 0]] : []]}], twice * STEER.back, 'backwards')
      await search([{c: 1, B: odd, start: 0, sticks: [[0, 1, 0, 1]]}, {c: 2, B: odd, start: 1, sticks: [[0, 0, 1, 1], [1, 0, 1, 1]]}], twice * STEER.turn, 'turning and sideways')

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
    if (out.spare_kg === undefined) [out.spare_kg, out.spare_kg_more] = await this.spareWeight(r, flat(gait), signal)
    const drive = steer ? await this.steer(source, gait, {maxLoad, signal, onProgress}) : null
    if (drive) {
      const {waves, ...can} = drive
      gait = {...gait, drive}; out.steering = can
      Object.assign(can, await this.ride(source, gait, {signal}))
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
    const {rec} = run.walk(r.id, {gait: flat(gait), seconds, record: true}), {m, d} = run.get(run.kits.get(r.id), 'tight'), n = seconds * fps, nb = m.nbody, P = new Float64Array(n * nb * 7), on = r.feet.map(() => '')
    run.enter(run.kits.get(r.id).ready.tight, null)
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

const STEER = {sigma: .12, pop: 12, worlds: 4, seconds: 3, back: 14, turn: 10}       // the search: `back` and `turn` are its two rounds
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
  const J = r.feet.map(({b}, i) => {          // a leg with joints to spare keeps its sole flat
    const at = r.toWorld(b, local[i]), [lin, rot] = r.jacobian(b, at)
    P.push(at.map((v, k) => v - d.subtree_com[3 + k]))
    return [...lin, ...rot.map(a => a.map(v => .1 * height * v))]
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

/** What the servos draw while they walk, and what has to feed them. */
export function powerPlan(r, amps, peak) {
  const volts = new Set(r.names.map(n => r.servos[n].volts)), v = [...volts][0]
  if (!r.amps || volts.size !== 1 || !v) return null
  const stalled = sum(r.amps)
  let need = Math.min(1.5 * peak, stalled), cells = 2
  need = need > 2 ? Math.ceil(need) : Math.ceil(need * 2) / 2
  while (!(3.3 * cells > v + .7) && cells < 19) cells++      // an empty pack must still be above what the regulator needs
  const draw = a => v * a / .85 + 1.5                        // regulator losses, and a small computer
  const watts = draw(amps), hardest = draw(peak) / (3.3 * cells), grams = ah => 3.7 * cells * ah / 130 * 1000 + 10, ten = Math.max(watts / 6 / .8 / (3.7 * cells), hardest / C_RATE), tens = x => rint(x / 10) * 10
  return {volts: v, walking: round(amps, 2), peak: round(peak, 2), all_stalled: round(stalled, 1), regulator: need, cells, watts: round(watts, 1), battery_peak: round(hardest, 1),
    packs: PACKS.filter(ah => hardest / ah <= C_RATE).map(ah => ({mah: rint(ah * 1000), grams: tens(grams(ah)), minutes: rint(.8 * 3.7 * cells * ah / watts * 60), c: round(hardest / ah, 1)})),
    ten_minutes: {mah: tens(ten * 1000), grams: tens(grams(ten))}, estimated: r.names.some(n => stallAmps(r.servos[n])[1])}
}

/** A verdict in words, and what to change. */
export function judge(robot, r) {
  const bad = [], warn = [], slow = r.distance_10s < .5 * Math.max(robot.height, .05), hot = Object.entries(r.load).filter(([, v]) => v > .36), fp = r.fine_physics, [deg, loose] = Object.entries(r.play)[0]
  if (r.fell) bad.push('It falls over even in the ideal world. Widen the stance, lower the body, enlarge the feet, or search longer (--walks 60000).')
  else if (slow) bad.push('It stays up but barely moves. Give the legs more reach (joint ranges, longer links), stronger servos, or less weight; for a robot with fewer than 4 feet also try --imu.')
  if (!bad.length && r.disturbed.walked < .9 * r.disturbed.worlds) warn.push(`Fragile: it kept walking in only ${r.disturbed.walked} of ${r.disturbed.worlds} changed worlds. Lower the body, widen the stance, or search longer.`)
  if (!bad.length && (fp.fell || fp.distance < .6 * r.distance_10s)) warn.push(`Finer physics disagrees (${fixed(fp.distance, 2)} m against ${fixed(r.distance_10s, 2)} m): this gait leans on simulator error. Run again with another --seed.`)
  if (!bad.length && loose < .5 * r.speed) warn.push(`Needs tight gears: with ${deg} degrees of play in every servo it ${loose ? `slows to ${fixed(loose, 2)} m/s` : 'falls'}. Hobby servos have that much or more. Search longer, widen the stance, or shorten the legs.`)
  if (hot.length) {
    const [n, v] = hot.reduce((a, b) => b[1] > a[1] ? b : a)
    warn.push(`${hot.length} of ${robot.nu} servos will overheat: ${n} averages ${percent(v)} of its stall torque (a third is about the most a servo can hold for long). Run \`motors\`, shorten the legs, or cut weight.`)
  }
  if (r.trunk_drags > .05) warn.push('The trunk touches the ground while walking.')
  if (r.slip > .35 * Math.max(r.speed, .02)) warn.push(`The feet slide (${fixed(r.slip, 2)} m/s while touching). Real grip will change the speed.`)
  const p = r.power, kg = r.weights
  if (!bad.length && p && kg && r.spare_kg !== undefined && p.ten_minutes.grams / 1000 > kg.trunk + r.spare_kg)
    warn.push(`No weight left for the battery: one for ten minutes weighs about ${p.ten_minutes.grams} g, but the trunk is declared as ${fixed(kg.trunk * 1000, 0)} g `
      + `for frame, battery and electronics together, and the robot can carry only ${fixed(r.spare_kg * 1000, 0)} g more. Give the trunk its real weight, or use fewer or smaller servos.`)
  return {verdict: bad.length ? 'DOES NOT WALK' : warn.length ? 'WALKS, WITH PROBLEMS' : 'WALKS', problems: [...bad, ...warn]}
}

/** What the 3D page and Walker need to simulate this robot by themselves: the model as XML and the gait. */
function liveOf(r, gait, balls = 3) {
  const size = clip(.22 * r.height, .012, .09), volts = new Set(r.names.map(n => r.servos[n].volts)), n = (a, k = 5) => Array.from(a, v => Array.isArray(v) ? v.map(x => round(x, k)) : round(v, k))
  return {mjs: MUJOCO_JS, xml: mjcf(r.tree, {excludes: r.excludes, balls, ball: size, ballMass: .06 * r.mass}), root: 1, fq: 0, fv: 0, yaw0: round(r.yaw0, 6), height: r.height, mass: r.mass, qpos: n(r.home, 6),
    lo: n(r.lo), hi: n(r.hi), stall: n(r.stall), speed: n(r.speed), qadr: r.qadr, dadr: r.dadr, amps: r.amps && n(r.amps), idle: IDLE, volts: volts.size === 1 ? [...volts][0] ?? null : null, names: r.names,
    balls: range(balls).map(k => r.nbody + k), ball: size, gait: {...Object.fromEntries([...WAVES, 'fb'].map(k => [k, n(gait[k])])), freq: gait.freq, drive: gait.drive ?? null}}
}

// ------------------------------------------------------------------ Arduino: the same templates as in itwalks.py

const SKETCH = o => `// ${o.name}: walking gait found by itwalks. ${o.n} servos, ${fixed(o.freq, 2)} steps per second.
${o.note}
//
// REMOTE CONTROL: type into the Serial Monitor (9600 baud), or use a Bluetooth serial module such as an HC-05 on the
// same serial port (unplug it while you upload). One letter is one command, and it goes on until the next one:
${o.keys}//
// BEFORE THE FIRST RUN: hold the robot in the air. With all joints at 0 it must stand as in the drawing.
// If a joint is off, change TRIM (degrees). If it turns the wrong way, change its DIR to -1.
#include <Wire.h>
#include <${o.header}>
#ifndef PROGMEM                    // the tables live in flash: an Uno has only 2 KB of RAM
#define PROGMEM
#endif
#ifndef pgm_read_float
#define pgm_read_float(p) (*(const float *)(p))
#endif
#define REMOTE Serial              // where the commands come from; Serial2, say, if a Bluetooth module sits there

const int N = ${o.n};
// joint:                    ${o.names}
const float HOME_[N] PROGMEM = {${o.home}};
const float LOW_[N] PROGMEM  = {${o.lo}};
const float HIGH_[N] PROGMEM = {${o.hi}};
const float GAIT[5][N] PROGMEM = {   // offset, sin, cos, sin of the double angle, cos of the double angle
${o.gait}};
${o.steer}int8_t DIR[N] = {${o.dirs}};
float TRIM[N] = {${o.trims}};
const float FREQ = ${fixed(o.freq, 4)};
${o.imu_const}
float angle(int i, float rad) { return DIR[i] * (rad + TRIM[i] * 0.0174533); }
${o.driver}

float want[4] = {1, 0, 0, 1};      // the stick: forward, side, turn, go. It starts by walking forward
float now_[4] = {1, 0, 0, 1};      // the stick as the legs feel it: a command takes effect over 0.4 s
unsigned long heard = 0;

void listen() {
  while (REMOTE.available()) {
    char c = REMOTE.read();
    if (!strchr("${o.letters}", c) || !c) continue;
    if (millis() - heard > 100) { want[0] = want[1] = want[2] = 0; want[3] = 1; }   // after a pause: a new command
    heard = millis();
${o.cases}    if (c == 'x') { want[0] = want[1] = want[2] = want[3] = 0; }
  }
}

unsigned long next_, tick = 0;
void setup() {
  REMOTE.begin(9600);
  Wire.begin();
  startServos();
  float u[N];
  for (int i = 0; i < N; i++) u[i] = pgm_read_float(&HOME_[i]);
  sendAll(u);
${o.imu_setup}  delay(3000);                      // stand still, then walk
  next_ = millis();
}

void loop() {
  if ((long)(millis() - next_) < 0) return;
  next_ += 20;                      // 50 times a second
  listen();
  for (int k = 0; k < 4; k++) now_[k] += constrain(want[k] - now_[k], -0.05, 0.05);
  float t = tick++ * 0.02, a = 6.2831853 * fmod(FREQ * t, 1.0);
  float ramp = (t < 0.4 ? t / 0.4 : 1) * now_[3];
  float wave[5] = {1, sin(a), cos(a), sin(2 * a), cos(2 * a)};
${o.steer_use}${o.imu_loop}  float u[N];
  for (int i = 0; i < N; i++) {
    float s = 0;
    for (int h = 0; h < 5; h++) {
      float w = pgm_read_float(&GAIT[h][i]);
${o.steer_add}      s += w * wave[h];
    }
    u[i] = pgm_read_float(&HOME_[i]) + ramp * s;
${o.imu_use}    u[i] = constrain(u[i], pgm_read_float(&LOW_[i]), pgm_read_float(&HIGH_[i]));
  }
  sendAll(u);
}
`

const DRIVERS = {
  pwm: ['Adafruit_PWMServoDriver.h', o => `// Boards: any Arduino or ESP32, plus ${o.boards} PCA9685 servo driver${o.s}${o.imu}.
// Library: "Adafruit PWM Servo Driver Library". Servos need their own supply, not the Arduino's pin.
// Joint number i goes to channel i.`, o => `
const float US_PER_RAD = 636.6;   // 500-2500 us over 180 degrees: check your servo
Adafruit_PWMServoDriver board[] = {${o.init}};
void startServos() { for (int b = 0; b < ${o.boards}; b++) { board[b].begin(); board[b].setPWMFreq(50); }
  Wire.setClock(400000); }         // the usual 100 kHz is too slow for many servos
void sendAll(const float *rad) {
  for (int i = 0; i < N; i++) board[i / 16].writeMicroseconds(i % 16, constrain(1500 + angle(i, rad[i]) * US_PER_RAD, 500, 2500));
}`],
  feetech: ['SCServo.h', o => `// These are serial-bus servos: a PCA9685 cannot drive them.
// Boards: a board with a free Serial1 (ESP32, Mega, Teensy), plus a Feetech bus servo adapter${o.imu}.
// Library: "SCServo" from Feetech. First give the servos the ids 1, 2, 3... one at a time, in the order of the joints below.`, o => `
SMS_STS bus;
uint8_t ids[N], acc[N];
int16_t pos[N];
uint16_t vel[N];
void startServos() {
  Serial1.begin(1000000);         // on an ESP32: Serial1.begin(1000000, SERIAL_8N1, RX_PIN, TX_PIN)
  bus.pSerial = &Serial1;
  for (int i = 0; i < N; i++) { ids[i] = i + 1; acc[i] = 0; vel[i] = 0; }   // 0: as fast as it can
}
void sendAll(const float *rad) {
  for (int i = 0; i < N; i++) pos[i] = constrain(2048 + angle(i, rad[i]) * 651.9, 0, 4095);   // 4096 steps a turn
  bus.SyncWritePosEx(ids, N, pos, vel, acc);
}`],
  dynamixel: ['Dynamixel2Arduino.h', o => `// These are serial-bus servos: a PCA9685 cannot drive them.
// Board: OpenRB-150 (or an Arduino with a DYNAMIXEL Shield: set DIR_PIN to 2)${o.imu}. Library: "Dynamixel2Arduino".
// First use DYNAMIXEL Wizard to give the servos the ids 1, 2, 3... in the order of the joints below, and 1000000 baud.`, o => `
const int DIR_PIN = -1;
Dynamixel2Arduino bus(Serial1, DIR_PIN);
void startServos() {
  bus.begin(1000000);
  bus.setPortProtocolVersion(2.0);
  for (int i = 1; i <= N; i++) { bus.torqueOff(i); bus.setOperatingMode(i, OP_POSITION); bus.torqueOn(i); }
}
void sendAll(const float *rad) {
  for (int i = 0; i < N; i++) bus.setGoalPosition(i + 1, 180 + angle(i, rad[i]) * 57.2958, UNIT_DEGREE);
}`],
}

const IMU_CODE = o => `
// Posture feedback from an MPU6050, mounted flat: its x axis forward, y left, z up.
const float GAIN[N][6] PROGMEM = {${o.gain}};
const float TC = ${fixed(o.c, 4)}, TS = ${fixed(o.s, 4)};   // travel direction against the body's x axis
float roll_ = 0, pitch_ = 0, yaw_ = 0, bias[3] = {0, 0, 0};

void readImu(float *a, float *g) {
  int16_t v[7];
  Wire.beginTransmission(0x68); Wire.write(0x3B); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 14);
  for (int i = 0; i < 7; i++) { int hi = Wire.read(); int lo = Wire.read(); v[i] = (int16_t)((hi << 8) | lo); }
  for (int i = 0; i < 3; i++) { a[i] = v[i] / 16384.0; g[i] = v[i + 4] / 131.0 * 0.0174533 - bias[i]; }
}

void posture(float *sig, float dt) {
  float a[3], g[3]; readImu(a, g);
  float ax = TC * a[0] - TS * a[1], ay = TS * a[0] + TC * a[1];
  float gx = TC * g[0] - TS * g[1], gy = TS * g[0] + TC * g[1];
  roll_  = 0.98 * (roll_  + gx * dt) + 0.02 * atan2(ay, a[2]);
  pitch_ = 0.98 * (pitch_ + gy * dt) + 0.02 * atan2(-ax, sqrt(ay * ay + a[2] * a[2]));
  yaw_ += g[2] * dt;
  float s[6] = {roll_, pitch_, yaw_, gx / 10, gy / 10, g[2] / 10};
  for (int i = 0; i < 6; i++) sig[i] = constrain(s[i], -1, 1);
}
`

/** The steering part of a gait, or null if it has none or no direction worked. */
export const steers = gait => { const d = gait.drive; return d && (d.back || d.side || d.turn) ? d : null }

function sketch(r, gait) {
  const n = r.nu, fb = gait.fb, dr = steers(gait), imu = fb.some(b => b.some(v => v)), boards = (n + 15) >> 4, nums = a => Array.from(a, v => fixed(v, 4)).join(', '), kinds = new Set(r.names.map(k => r.servos[k].bus || 'pwm'))
  const [header, note, driver] = DRIVERS[kinds.size === 1 ? [...kinds][0] : 'pwm'] || DRIVERS.pwm, table = T => T.map(a => '  {' + nums(a) + '},\n').join('')
  const fill = {boards, s: boards > 1 ? 's' : '', imu: imu ? ', and an MPU6050 motion sensor' : '', init: range(boards).map(b => `Adafruit_PWMServoDriver(0x${(0x40 + b).toString(16).padStart(2, '0')})`).join(', ')}
  const can = dr || {back: 0, side: 0, turn: 0}, keys = [['w', 'forward', 'want[0] = 1; want[1] = 0;']]
  if (can.back) keys.push(['s', 'back', `want[0] = ${-can.back}; want[1] = 0;`])
  if (can.turn) keys.push(['a', 'turn left on the spot', 'want[2] = 1; want[1] = 0;'], ['d', 'turn right on the spot', 'want[2] = -1; want[1] = 0;'])
  if (can.side) keys.push(['q', 'step left', 'want[0] = want[2] = 0; want[1] = 1;'], ['e', 'step right', 'want[0] = want[2] = 0; want[1] = -1;'])
  let text = keys.map(([k, v]) => `//   ${k}  ${v}\n`).join('') + '//   x  stop and stand\n'
  if (can.turn) text += '// Letters sent together add up: wa walks forward in a curve to the left' + (can.back ? ', sd goes back and turns right.\n' : '.\n')
  const missing = [['back', 'go backwards'], ['turn', 'turn'], ['side', 'step sideways']].filter(([k]) => !can[k]).map(([, v]) => v)
  if (missing.length) text += gait.drive !== undefined ? `// This robot did not learn to ${missing.join(' or ')}.\n` : '// This gait was made without steering.\n'
  return SKETCH({name: r.name, n, freq: gait.freq, header, driver: driver(fill), names: r.names.join(', '),
    note: note(fill) + (kinds.size > 1 ? '\n// WARNING: this robot mixes PWM and serial-bus servos. Only the PWM ones can work with this sketch.' : ''),
    keys: text, letters: keys.map(k => k[0]).join('') + 'x', cases: keys.map(([k, , v]) => `    if (c == '${k}') { ${v} }\n`).join(''),
    home: nums(r.home.subarray(7)), lo: nums(r.lo), hi: nums(r.hi), gait: table(WAVES.map(h => gait[h])), dirs: range(n).map(() => '1').join(', '), trims: range(n).map(() => '0').join(', '),
    steer: dr ? '// what the stick adds to the gait: forward (counted from full speed), side, turn; same five rows each\n'
      + 'const float STEER[3][5][N] PROGMEM = {\n' + dr.waves.map(T => ' {\n' + table(T) + ' },\n').join('') + '};\n' : '',
    steer_use: dr ? '  float e[3] = {now_[0] - 1, now_[1], now_[2] * (1 - 0.6f * fabs(now_[0]))};   // turns less sharply while it also walks\n' : '',
    steer_add: dr ? '      for (int c = 0; c < 3; c++) if (e[c] != 0) w += e[c] * pgm_read_float(&STEER[c][h][i]);\n' : '',
    imu_const: imu ? IMU_CODE({gain: fb.map(b => '{' + nums(b) + '}').join(', '), c: Math.cos(r.yaw0), s: Math.sin(r.yaw0)}) : '',
    imu_use: imu ? '    for (int k = 0; k < 6; k++) u[i] += pgm_read_float(&GAIN[i][k]) * sig[k];\n' : '',
    imu_setup: imu ? '  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission();\n'
      + '  delay(500);\n  { float a[3], g[3], s[3] = {0, 0, 0};\n'
      + '    for (int k = 0; k < 200; k++) { readImu(a, g); for (int i = 0; i < 3; i++) s[i] += g[i] / 200; delay(3); }\n'
      + '    for (int i = 0; i < 3; i++) bias[i] = s[i]; }\n' : '',
    imu_loop: imu ? '  float sig[6];\n  posture(sig, 0.02);\n' + (dr ? '  if (fabs(e[2]) > 0.02) yaw_ = sig[2] = 0;     // while it turns, any heading is the right one\n' : '') : ''})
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
  get down() { this.feel(); return Math.cos(this.sig[0]) * Math.cos(this.sig[1]) < .5 || this.data.qpos[2] < .45 * this.live.height }      // has it fallen?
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
