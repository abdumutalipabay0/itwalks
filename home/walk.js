/* The dog in the physics engine: the robot.xml and the walking program that lie in the download, word for word, in the browser. It has no sense of balance, as the real one has none: it plays its steps and trusts its four feet.  (MIT) */
import {SIZE} from './dog.js'
import {clamp, yawOf} from './math.js'

const TICK = .02, W = 2 * Math.PI
export const BALL = {r: .022, kg: .35, far: 1.4, v: {DS3235: 4.65, MG996R: 4.4}}      // a steel ball, thrown as hard as the dog can take it: make/sim.mjs says so
/** The model of the page: the robot of the download, and a ball. */
export const world = ({xml}) => xml.replace('</worldbody>', `<body name="ball" pos="9 9 ${BALL.r}"><freejoint/><geom type="sphere" size="${BALL.r}" mass="${BALL.kg}" contype="3" conaffinity="0" friction=".5 .01 .001" solref=".01 .5"/></body></worldbody>`).replace(/timestep="[\d.]+"/, 'timestep="0.0025"')

/** The walking program, as arduino/ and controller.py play it: five waves for each servo, and what forward, sideways and turning add to them. */
export class Program {
  constructor(g) { this.g = g; this.home = g.home.slice(7); this.t = 0; this.stick = [0, 0, 0, 0]; this.on = false }
  /** want: [forward, left, turn left], -1..1 each, and whether it steps at all -> twelve angles */
  step([v, l, r, go]) {
    const {g, stick: s} = this, [back, side, turn] = g.can, to = [clamp(v, -back, 1), side ? clamp(l, -1, 1) : 0, turn ? clamp(r, -1, 1) : 0, go ? 1 : 0]
    if (go && !this.on) { this.on = true; this.t = 0; s[3] = 1 } else if (!s[3]) this.on = false
    for (let i = 0; i < 4; i++) s[i] += clamp(to[i] - s[i], -2.5 * TICK, 2.5 * TICK)      // a command takes effect over 0.4 s
    if (!this.on) return this.home
    this.t += TICK; const a = W * g.freq * this.t, w = [1, Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a)], k = Math.min(1, this.t / .4) * s[3], e = [s[0] - 1, s[1], s[2] * (1 - .6 * Math.abs(s[0]))]
    return this.home.map((h, j) => h + k * w.reduce((o, x, i) => o + x * (g.waves[i][j] + e[0] * g.steer[0][i][j] + e[1] * g.steer[1][i][j] + e[2] * g.steer[2][i][j]), 0))
  }
}

/** The dog, alive. */
export class Body {
  constructor(mj, servo, data) {
    this.m = mj.MjModel.from_xml_string(world(data)); this.d = new mj.MjData(this.m)
    Object.assign(this, {mj, servo, data, S: SIZE[servo], z: data.home[2], left: 0, n: 0, pull: null, down: 0, t: 0, struck: -9, ballOn: false}); this.kg = this.m.body_mass.reduce((a, b) => a + b, 0) - BALL.kg; this.reset()
  }
  /** Goes on where the film is, in the middle of a step. */
  take(film) {
    this.reset(film.x, film.y, film.yaw, film.joints); this.q[2] = film.pose.p[2]; this.q.set(film.pose.q, 3); this.v.set([film.v[0], film.v[1], 0], 0); this.program = film.program || this.program; this.mj.mj_forward(this.m, this.d)
  }
  view() { const d = this.d; if (!this.q || !this.q.length) { this.q = d.qpos; this.v = d.qvel; this.c = d.ctrl; this.f = d.xfrc_applied } }
  reset(x = 0, y = 0, yaw = 0, j = this.S.home) {
    this.mj.mj_resetData(this.m, this.d); this.q = null; this.view()
    this.q.set([x, y, this.z, Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2), ...j, 9, 9, BALL.r, 1, 0, 0, 0]); this.c.set(j); this.mj.mj_forward(this.m, this.d); this.program = new Program(this.data); this.down = 0; this.pull = null; this.ballOn = false
  }
  get pose() { this.view(); const q = this.q; return {p: [q[0], q[1], q[2]], q: [q[3], q[4], q[5], q[6]]} }
  get joints() { this.view(); return [...this.q.subarray(7, 19)] }
  get ball() { this.view(); const q = this.q; return {p: [q[19], q[20], q[21]], q: [q[22], q[23], q[24], q[25]]} }
  get yaw() { return yawOf(this.pose.q) }
  /** How far it leans, in radians, and how fast it goes. */
  get tilt() { this.view(); const [, x, y] = this.q.subarray(3, 7); return Math.acos(clamp(1 - 2 * (x * x + y * y), -1, 1)) }
  get stepping() { return this.program.on }
  /** A ball from a place to a place on the body, m. */
  throwBall(from, at) {
    this.view(); const T = Math.hypot(at[0] - from[0], at[1] - from[1]) / (BALL.v[this.servo] * (this.stepping ? .82 : 1))
    this.q.set([...from, 1, 0, 0, 0], 19); this.v.set([(at[0] - from[0]) / T, (at[1] - from[1]) / T, (at[2] - from[2]) / T + 9.81 * T / 2, 3, -9, 2], 18); this.ballOn = true; this.struck = this.t + T
  }
  /** Goes on by some seconds. want() is asked for the stick fifty times a second, as often as the board does. */
  run(seconds, want) {
    this.left = Math.min(this.left + seconds, .06); const dt = this.m.opt.timestep, n = Math.round(TICK / dt)
    for (; this.left >= dt; this.left -= dt) { if (this.n++ % n === 0) this.think(want); this.mj.mj_step(this.m, this.d); this.view(); this.t += dt }
    if (!Number.isFinite(this.q[0] + this.q[2] + this.q[7])) this.reset()
  }
  think(want) {
    const F = this.f, g = this.kg * 9.81; F.fill(0, 6, 12)
    if (this.pull) {                          // a rubber band from the finger to the place where it took hold
      const {at, to} = this.pull, [qw, qx, qy, qz] = this.q.subarray(3, 7), tx = 2 * (qy * at[2] - qz * at[1]), ty = 2 * (qz * at[0] - qx * at[2]), tz = 2 * (qx * at[1] - qy * at[0]), r = [at[0] + qw * tx + qy * tz - qz * ty, at[1] + qw * ty + qz * tx - qx * tz, at[2] + qw * tz + qx * ty - qy * tx]
      const e = [0, 1, 2].map(i => (to[i] - this.q[i] - r[i]) * g * 3 - this.v[i] * g * .4), l = Math.hypot(e[0], e[1]), k = Math.min(1, .15 * g / (l || 1)); for (let i = 0; i < 2; i++) F[6 + i] = e[i] * k      // it leads, it does not lift, and it steadies: more than this would throw over anything that stands on four small feet
      const I = this.kg * .014; F[9] = I * (120 * 2 * (qy * qz - qw * qx) - 14 * this.v[3]); F[10] = I * (-120 * 2 * (qx * qz + qw * qy) - 14 * this.v[4])
    }
    // pulled over all the same: a hand puts it back on its feet
    if (!this.down && this.tilt > .9) this.down = this.t || .001
    if (this.down) {
      const t = this.t - this.down, up = clamp((t - .4) / .5), I = this.kg * .014, [w, x, y, z] = this.q.subarray(3, 7), ux = 2 * (x * z + w * y), uy = 2 * (y * z - w * x), over = 1 - 2 * (x * x + y * y) < -.7 ? .6 : 0
      F[9] = up * I * (90 * (uy + over * (1 - 2 * (x * x + z * z))) - 14 * this.v[3]); F[10] = up * I * (90 * (-ux - over * 2 * (x * y - w * z)) - 14 * this.v[4]); F[8] = up * g * .9 * (1 - clamp((t - 1.3) / .6)) * clamp((this.z + .02 - this.q[2]) / .03)
      this.c.set(this.S.home); this.program = new Program(this.data); if (t > 2 && this.tilt < .15) this.down = 0; else if (t > 4) this.down = this.t - .3; return
    }
    this.c.set(this.program.step(want()))
  }
  free() { this.d.delete(); this.m.delete() }
}
/** Before the physics has come, or where it never does: the same walk as a film of its joints, one round of steps recorded from the physics (make/build.mjs), and the body goes on as it went there. */
export class Film {
  constructor(servo, data) { Object.assign(this, {servo, data, S: SIZE[servo], x: 0, y: 0, yaw: 0, tilt: 0, down: 0, struck: -9, t: 0, ballOn: false, program: data ? new Program(data) : null}); this.look() }
  reset(x = 0, y = 0, yaw = 0) { Object.assign(this, {x, y, yaw}); if (this.data) this.program = new Program(this.data); this.look() }
  get stepping() { return !!this.program?.on }
  /** What the record says at this moment of the step: {j: joints, z, roll, pitch, vx, vy, turn}, between standing, walking and turning as the stick stands. */
  at() {
    const {stick: [v, , r, on], t} = this.program, {clips, freq} = this.data, out = Array(18).fill(0), rest = [...this.S.home, this.S.stand * .001, 0, 0, 0, 0, 0], all = Math.min(1, t / .4) * on, turn = Math.min(1, Math.abs(r)), go = clamp(v), sum = Math.max(1, turn + go)
    const add = (c, w) => { if (w <= 0) return 0; const p = (t * freq % 1) * c.length, i = p | 0, k = p - i, a = c[i], b = c[(i + 1) % c.length]; for (let n = 0; n < 18; n++) out[n] += w * (a[n] + (b[n] - a[n]) * k); return w }
    const w = add(clips.walk, all * go / sum) + add(r > 0 ? clips.left : clips.right, all * turn / sum); return out.map((x, i) => x + (1 - w) * rest[i])
  }
  look() {
    const a = this.program?.on ? this.at() : [...this.S.home, this.S.stand * .001, 0, 0, 0, 0, 0], h = this.yaw / 2, q = (w, x, y, z) => [w, x, y, z], [cr, sr, cp, sp, cy, sy] = [Math.cos(a[13] / 2), Math.sin(a[13] / 2), Math.cos(a[14] / 2), Math.sin(a[14] / 2), Math.cos(h), Math.sin(h)]
    this.now = a; this.joints = a.slice(0, 12); this.pose = {p: [this.x, this.y, a[12]], q: q(cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy)}
    this.v = [Math.cos(this.yaw) * a[15] - Math.sin(this.yaw) * a[16], Math.sin(this.yaw) * a[15] + Math.cos(this.yaw) * a[16], 0]
  }
  run(dt, want) {
    if (!this.program) return
    this.left = (this.left || 0) + dt; while (this.left >= TICK) { this.left -= TICK; this.t += TICK; this.program.step(want()); this.x += this.v[0] * TICK; this.y += this.v[1] * TICK; this.yaw += this.now[17] * TICK; this.look() }
  }
  throwBall() {} free() {}
}
