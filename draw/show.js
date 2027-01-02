/* How it learns, for everybody to see: up to twelve copies try what the search has just tried, in the same physics. At
   first they tumble; each time they start again it goes a little better, and faster.  (MIT)

   const s = createShow({engine, live, rig, count, dir}); s.onTry goes to learn(); s.step(dt); s.finish() -> a promise:
   the last ones are through */
import {createActor} from './actor.js'
import {createPuppet} from './puppet.js'
import {WORLD} from './rig.js'
import {clamp, ease, lerp, place} from './math.js'

const TURN = [[1, 0, 0, 0], [0, 0, 0, 1]]
/** When to look: after so many tries. In between the search runs on and nobody waits for it. */
const STOPS = [1, 240, 800, 1700, 3000, 4800, 7000, 10000]
const stop = n => STOPS[n] ?? STOPS.at(-1) * 1.5 ** (n - STOPS.length + 1)
// seconds of their time, and how fast these pass
const SHOWN = [[3.3, 1.15], [3.7, 1.5], [4.5, 1.9], [5, 2.3], [5, 2.5], [5, 2.7]]
const DEPTH = 3.3      // so far back may the last one stand

/** times: as SHOWN, for the film. */
export function createShow({engine, live, rig, count = 12, dir = 1, mesh = 'crowd', paint = 'crowd', times = SHOWN}) {
  const me = {shown: 0, best: 0, far: 0, tries: 0, lead: 0, state: 'wait', dir, left: null}
  const long = rig.size.front - rig.size.back
  // everybody has a lane of its own, as wide as its body: whoever is thick has fewer neighbours
  const width = Math.max(.25, 2.15 * rig.size.side + .03)
  const lanes = Array.from({length: Math.min(count, Math.max(5, Math.floor(DEPTH / width) + 1))}, (_, i) => i)
  // the best one runs in front; the others behind it, mixed, not in a row like soldiers
  const actors = lanes.map(i => {
    const p = createPuppet(rig, {
      mesh, paint, seed: i * 1.37 + .3, pale: [0, .16, .3, .06, .38, .2, .44, .12, .3, .42, .24, .08][i % 12]
    })
    const a = createActor(engine, live, p)
    a.lane = i
    a.at = [
      [0, -.5, .1, -.34, -.72, 0, -.46, .14, -.66, -.2, .06, -.5][i % 12] * long - rig.size.front,
      i ? (i + .08 * Math.sin(i * 5.1)) * width : 0
    ]
    a.size = 0
    p.hidden = true
    return a
  })
  let latest = null
  let given = null
  let go = null
  let t = 0
  let secs = 3
  let pace = 1
  let gen = -1
  let from = 0
  let over = null
  let phase = 'out'
  let flagV = 0
  me.actors = actors
  me.flag = .1
  me.flagLift = me.flagSize = 0
  me.onTry = p => {
    latest = p
    if (p.tries < stop(me.shown)) return
    return new Promise(ok => { go = ok })
  }
  /** Nobody has to wait any longer. */
  me.release = () => {
    go?.()
    go = null
  }
  me.finish = () => new Promise(ok => {
    over = ok
    me.release()
    if (phase === 'run') secs = Math.min(secs, t + .5 * pace)
  })
  /** once more: nothing new has arrived, so the last ones run again and nobody looks at an empty table. */
  const start = (p, again = false) => {
    given = p
    me.repeats = again
    if (!again) {
      latest = null
      me.shown++
      gen++
      me.release()
      me.first ||= p
      me.last = p
    }
    const s = times[Math.min(times.length - 1, gen)]
    me.again = gen > 0
    secs = Math.min(s[0], Math.max(2.5, ...p.sample.map(o => o.seconds || 0), 3.3))
    pace = s[1]
    t = 0
    phase = 'in'
    from = me.tries
    me.far = p.far
    // the best in front, and next to it those that fell: they are worth a look
    const row = [p.sample[0], ...p.sample.slice(1).sort((a, b) => b.fell - a.fell || a.far - b.far)]
    actors.forEach((a, i) => {
      const o = row[i % row.length]
      a.on = i < p.sample.length
      if (!a.on) return
      a.gait(o.gait)
      a.stand(0, 0, 0)
      a.off = (gen ? .01 : .05) + .016 * i + .06 * ((i * 7) % 5) / 5
      a.jump = 0
    })
  }
  const end = () => {
    const ok = over
    over = null
    me.state = 'done'
    ok()
  }
  /** Does the search wait for the show? */
  Object.defineProperty(me, 'waited', {get: () => !!go})
  me.step = dt => {
    if (phase === 'out' && !over && (latest || given) && actors.every(a => a.size <= 0)) start(latest || given, !latest)
    if (over && phase === 'out') end()
    if (phase === 'in') phase = 'run'
    if (phase === 'run') {
      t += dt * pace
      if (t > .5 * pace) me.again = false
      const k = clamp(t / secs)
      me.tries = Math.round(lerp(from, given.tries, Math.min(1, k * 1.25)))
      if (t >= secs || me.repeats && latest && t > .8 * pace) {
        phase = 'out'
        me.tries = given.tries
        me.best = Math.max(me.best, given.far)
        if (over) end()
      }
    }
    let lead = phase === 'run' ? 0 : me.lead
    actors.forEach((a, i) => {
      const p = a.puppet
      if (!a.on) {
        p.hidden = true
        return
      }
      const want = phase === 'run' && t / pace > a.off ? 1 : 0
      a.size = clamp(a.size + (want ? dt / .2 : me.state === 'done' && i === 0 ? 0 : -dt / .07))
      p.hidden = a.size <= 0
      if (p.hidden) return
      if (phase === 'run' && t / pace > a.off + .12) a.step(dt * pace)
      const d = a.x
      if (phase === 'run' && !a.fallen && d > lead) lead = d
      if (phase === 'run' && !a.fallen && d > me.best && d <= given.far + .05) me.best = d
      const s = a.size < 1 && want ? 1 + 1.9 * (a.size - 1) ** 3 + .9 * (a.size - 1) ** 2 : ease(a.size)
      const x = dir * a.at[0]
      const y = a.at[1]
      p.out = place([x, y, 0], TURN[dir < 0 ? 1 : 0], [s, s, Math.max(.02, s * (want ? 1 : a.size))])
      const bored = a.time > 1.2 && a.speed < .05 && !a.fallen
      a.pose(dt, {
        mood: me.mood, calm: bored ? 'bored' : i === 0 && gen > 2 ? 'glad' : 'calm',
        look: bored ? [a.x * WORLD + .2, -3, .6] : null
      })
    })
    me.lead = lead
    // the flag stands where the best one got to, and hops when somebody gets further
    if (gen >= 0 && (gen || t > 1.1)) me.flagSize = clamp(me.flagSize + dt / .35)
    const goal = Math.max(.06, me.best)
    const d = goal - me.flag
    flagV += (d * 90 - flagV * 15) * Math.min(dt, .03)
    me.flag += flagV * Math.min(dt, .03)
    me.flagLift = clamp(Math.abs(flagV) * .09, 0, .12)
  }
  me.delete = () => {
    me.release()
    for (const a of actors) a.delete()
  }
  return me
}
