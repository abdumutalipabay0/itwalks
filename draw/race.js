/* Two creatures, five metres. Each has its own physics, so nobody can trip the other; whoever falls gets up again, and
   the clock runs on.  (MIT) */
import {WORLD} from './rig.js'
import {clamp, lerp, place, wrap} from './math.js'
import {draw} from './puppet.js'

export const METRES = 5
const DEG = Math.PI / 180

/** a: yours, b: the one from the link. The taller one runs behind, or it would hide the other. */
export async function createRace({engine, createActor, stage, a, b, dressUp}) {
  const size = m => m.rig.size
  const gap = Math.max(.42, size(a).side + size(b).side + .16) / 2
  const runners = []
  const high = m => size(m).high - size(m).low
  const back = high(a) > high(b) ? 0 : 1
  for (const [i, m] of [a, b].entries()) {
    const p = dressUp(m, i ? 'rival' : 'hero')
    const live = await engine.live(m.robot, m.gait)
    const r = createActor(engine, live, p)
    p.out = place([0, i === back ? gap : -gap, 0])
    r.made = m
    r.end = null
    r.steers = !!m.gait.drive
    runners.push(r)
  }
  const H = Math.max(high(a), high(b))
  const L = Math.max(...runners.map(r => size(r.made).front - size(r.made).back))
  const me = {over: false, result: null, t: 0, running: false, line: [-gap - .42, gap + .62], runners}
  let x = 0
  let wide = 0
  let cheer = 0
  me.start = () => { me.running = true }
  const settle = () => {
    const [p, q] = runners
    const t = r => r.end ?? Infinity
    me.over = true
    me.running = false
    const w = t(p) === Infinity && t(q) === Infinity ? null : t(p) <= t(q) ? p : q
    const o = w === p ? q : p
    me.winner = w
    me.result = {winner: w && w.made, gap: w && o.end !== null ? o.end - w.end : null, seconds: w && w.end}
  }
  me.step = dt => {
    if (me.running) me.t += dt
    for (const r of runners) {
      const on = me.running && (r.end === null || r.x < METRES + .45)
      const turn = r.steers ? clamp(-2.2 * wrap(r.yaw) - 1.5 * r.y, -1, 1) : 0
      r.step(dt, [1, 0, turn, on ? 1 : 0])
      if (r.fallen > 1) r.getUp(.55)
      if (me.running && r.end === null && r.x >= METRES) r.end = me.t
      const won = me.over && me.winner === r
      if (won) {
        cheer += dt
        if (!r.rising && !r.fallen && cheer > .9 && cheer < 6) {
          cheer = 0
          r.getUp(.5)
        }
      }
      r.pose(dt, {calm: won ? 'glad' : me.over ? 'bored' : 'curious'})
    }
    const ends = runners.filter(r => r.end !== null)
    if (me.running && (ends.length === 2 || ends.length && me.t - ends[0].end > 6 || me.t > 40)) settle()
  }
  me.aim = (dt = 0) => {
    // at the end everybody looks at the winner
    const seen = me.winner ? [me.winner, me.winner] : runners
    const xs = seen.map(r => clamp(r.x, -1, METRES + .8) * WORLD)
    const to = (Math.max(...xs) * 1.3 + Math.min(...xs) * .7) / 2 + (stage.tall ? .1 : .25)
    const spread = Math.abs(xs[0] - xs[1])
    const k = dt ? 1 - Math.exp(-dt * 3.2) : 1
    x = lerp(x, to, k)
    wide = lerp(wide, spread, k)
    const s = clamp(Math.max(H / .5, L / .86), .9, 1.7)
    // an upright screen is narrow: as far back as the leader and the last one need to be in it
    return stage.tall
      ? {
          t: [x, 0, .3 * s], d: Math.max(3.5 * s + .8 * wide, 2.15 * (wide + 1.35 * L * 1.45) * .8 + 1.2),
          az: -42 * DEG, el: 17 * DEG, fov: .5, sx: 0, sy: -.05
        }
      : {t: [x, 0, .25 * s], d: 2.75 * s + .62 * wide, az: -66 * DEG, el: 13 * DEG, fov: .42, sx: 0, sy: -.2}
  }
  me.near = () => [x, 0, 1.5 + .6 * wide + .4 * L, .5]
  me.things = (out, flag) => {
    out.push(...draw(runners.map(r => r.puppet)))
    flag(out, METRES * WORLD, me.line[0] + .04)
    flag(out, METRES * WORLD, me.line[1] - .04)
  }
  me.delete = () => {
    for (const r of runners) r.delete()
    runners.length = 0
  }
  return me
}
