/* A creature that has never walked learns it, and everybody may watch: many copies try at once, and the next ones take
   after the best. The walk, the search (CMA-ES) and the physics are those of engine.js; here is only the order of the
   lessons, made for drawings. It starts with weak versions of a few common rhythms, so the first tries look like first
   tries.  (MIT)

   const school = learn(engine, creature, {seed, signal, onTry, budget, patience, seconds, start})
     -> a promise of the outcome. school.enough(): stop now and keep the best so far
     onTry({tries, budget, part, far, sample: [{gait, far, fell, seconds}], gait, seconds})
                once per generation. part: 'first' (to walk at all), 'steady' (also in curves, and when pushed). far:
                metres of the best of all tries so far, in 5 seconds. sample: up to 12 tries of this generation, good
                and
                bad mixed. If it returns a promise, the learning waits for it: so the page decides how fast time goes by
     budget     exactly so many tries, however long that takes: for tests and for make_examples.mjs
     patience   without a budget it makes as many tries as the machine can calculate in so many seconds (10), but enough
                to walk: 2500, on two legs 8000. It ends earlier when it walks and does not get any further
     seconds    {most: 40, stuck: 15}: after so long it ends in any case; after so long without any progress it gives up
     start      a gait from before: go on from there ("practise more")
     outcome    {ok, gait, speed: m/s, far: m in 8 s, steady: 0..1, the share of walks that stayed up although somebody
                pushed and steered, turn: degrees a second in a curve, 0 if it cannot, fell, tries, seconds, log}
   engine.live(creature.robot, outcome.gait) and Walker show it. gait.drive is there as engine.steer makes it:
   Walker.step([1, 0, turn, 1]) with turn from -1 (right) to 1 (left) walks a curve.
   ok: false: explain.js knows what to say. */
import {CMA, Layout, Rng, eigh, seeds, steerBasis} from '../engine.js'

const W = 11
const WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2']
const TICK = .02
const range = n => Array.from({length: n}, (_, i) => i)
const sum = a => a.reduce((s, v) => s + v, 0)
const mean = a => sum(a) / (a.length || 1)
const clip = (v, a, b) => Math.min(b, Math.max(a, v))
/** The flat numbers of the search -> a gait as engine.js and links know it, and back. */
export function open(a) {
  const n = (a.length - 1) / W
  const o = {}
  WAVES.forEach((h, c) => { o[h] = range(n).map(j => a[1 + j * W + c]) })
  o.fb = range(n).map(j => Array.from(a.subarray(6 + j * W, 12 + j * W)))
  o.freq = a[0]
  return o
}
export const flat = g => Float64Array.from([
  g.freq, ...g.off.flatMap((_, j) => [...WAVES.map(h => g[h][j]), ...g.fb[j]])
])
const least = (f, n) => {
  const i = range(f.length).sort((a, b) => f[b] - f[a])
  return i.slice(0, n)
}
// how much of a good idea it begins with, how wildly the first ones differ, how many try one idea at a time
const NAIVE = .25
const SPREAD = .6
const POP = 12
// steps a second: twice what the ideas of engine.js say, because they spare their motors; fewer than HURRY costs
// points, or it learns to creep; MAX is the limit
const FAST = 2
const HURRY = 1.2
const MAX = 2.6
const ROOM = .75      // a drawing has no motors that burn: they may work hard without losing points

const LONG = 5      // seconds of a try. All are equally long, or the metres could not be compared

export function learn(engine, creature, o = {}) {
  let enough = false
  const run = school(engine, creature, o, () => enough)
  run.enough = () => { enough = true }
  return run
}
async function school(engine, {robot, facts}, o, enough) {
  const {seed = 1, signal, onTry, patience = 10, seconds = {}, start, steer = true} = o
  const {most: longest = 40, stuck = 15} = seconds
  let {budget} = o
  const legs2 = facts.feet < 4
  const r = await engine.robot(robot, ROOM)
  const rng = new Rng(seed)
  const t0 = performance.now()
  const secs = () => (performance.now() - t0) / 1000
  const log = []
  const over = () => enough() || signal?.aborted
  // a slow machine makes as many tries as it takes to walk; a fast one goes on practising for `patience` seconds and
  // gets better
  const fewest = legs2 ? 8000 : 2500
  const most = legs2 ? 24000 : 8000
  const given = budget
  budget ||= fewest
  let tries = 0
  let far = 0
  let busy = 0
  // the time that somebody has waited. A pause in a hidden tab does not count
  let clock = 0
  let gained = 0      // when somebody last got further
  let better = 0      // when the best one last got better: also steadier, or better in curves
  let peak = -9      // how good it was then
  let upright = 0      // the share of the last tries that stayed on their feet
  let H = 1
  const walks = () => far > Math.max(.9 * H, .25)
  /** Time to go on to the next lesson, or to end: it walks and does not get any further, or there is no hope. */
  const tired = from => over()
    || !given
      && (clock > longest && (tries > 1200 || clock > 1.5 * longest)
        || (walks()
          ? clock - Math.max(gained, better) > (upright > .7 ? 3 : 7) && tries - from > .12 * budget
          : clock - gained > stuck && tries > 600))
  const nothing = why => ({
    ok: false, why, gait: null, speed: 0, far: 0, steady: 0, turn: 0, fell: true, lasted: 0, drag: 0, tries,
    seconds: secs(), log
  })
  const ideas = seeds(r, true, MAX)
  H = Math.max(r.height, .05)
  const pace = Math.sqrt(9.81 * H)
  if (!ideas.length || !r.feet.length) return nothing('feet')
  const beat = v => {
    const f = clip((.12 + .88 / (1 + Math.exp(-v))) * FAST, .2, .85)
    return Math.log((f - .12) / (1 - f))
  }
  /** How good was a try? Meters first; falling, dragging the belly and wobbling cost. */
  const rate = (m, sec) => {
    const v = m.distance / sec / pace
    const alive = m.seconds / sec
    const lazy = mean(Array.from(m.down, d => Math.max(0, .2 - d) + Math.max(0, d - .9)))
    return 8 * v * (v > 0 ? alive : 1) + alive * (.2 + clip(v / .15, 0, 1)) - .5 * m.side / sec / H - .5 * m.turn
      - 1.5 * m.tilt - .5 * m.slip / H - 1.5 * m.drag - 3 * lazy - (m.fell ? .5 : 0)
  }
  /** Worlds in which something happens: a push from any side, a floor with more or less grip, legs that do not stand
      quite right. */
  const trouble = (n, sec, much) => range(n)
    .map(() => {
      const a = rng.uniform(0, 2 * Math.PI)
      const v = much * .07 * pace / 5
      return {
        seed: rng.int(), tilt: .04 * much,
        push: [Math.floor(rng.uniform(.2, .6) * sec / TICK), v * Math.cos(a), v * Math.sin(a), 5],
        world: {friction: rng.uniform(1 - .3 * much, 1 + .2 * much), motor: new Float64Array(r.nu).fill(1)}
      }
    })
  const tell = async (part, gaits, M, order, sec) => {
    if (!onTry) return
    const lead = order.slice(0, 4)
    const rest = order.slice(4)
    for (let j = 0, n = Math.min(8, rest.length); j < n; j++) lead.push(rest[Math.floor((j + .5) * rest.length / n)])
    await onTry({
      tries, budget, far, part, seconds: secs(), gait: gaits(order[0]),
      sample: lead.map(j =>
        ({ gait: gaits(j), far: M[j].distance * LONG / sec, fell: M[j].fell, seconds: M[j].seconds }))
    })
  }

  // ---- to walk
  let isl = ideas.filter((s, i) => legs2 || ideas.findIndex(q => q.label.split(' ')[0] === s.label.split(' ')[0]) === i)
    .map(s => ({
      label: s.label, lay: s.lay,
      es: new CMA(s.x.map((v, i) => i < s.x.length - 1 ? NAIVE * v : beat(v)), legs2 ? .35 : SPREAD, POP, rng), f: -9
    }))
  if (start) {
    const lay = new Layout(r, start.mode || 'free', true)
    isl = [{label: 'before', lay, es: new CMA(lay.encode(flat(start), MAX), .08, 20, rng), f: -9}]
  }
  const nu = r.nu
  const row = 5 * nu
  const tied = g => r.symmetric && g.lay.mode !== 'free'
  const gaitOf = (g, x) => g.lay.expand(x.subarray(0, g.lay.dim), MAX)
  /** How its legs move in a curve, next to how they move straight ahead. The first numbers of x are the gait, the
      others say by how much each foot then steps further or to the side. */
  const curve = (g, x) => {
    const D = new Float64Array(3 * row)
    if (g.odd) {
      D.set(g.even[0], 0)
      g.odd.forEach((o, i) => {
        const k = x[g.lay.dim + i]
        if (k) for (let q = 0; q < row; q++) D[2 * row + q] += k * o[q]
      })
    }
    return D
  }
  const teachTurns = g => {
    // from here on it also practises curves. In the mirror a curve to the left is one to the right: then one side is enough
    const x = g.es.x
    const {even, odd} = steerBasis(r, {...open(gaitOf(g, x)), mode: g.lay.mode})
    const first = start?.drive ? 0 : 1
    const much = legs2 ? .4 : 1
    g.even = even
    g.odd = start?.drive ? [Float64Array.from(start.drive.waves[2].flat()), ...odd] : odd
    // what it has found out about the gait stays: which numbers belong together, and how far to look around
    const old = g.es
    const n = g.lay.dim
    const es = g.es = new CMA([...x.subarray(0, n), ...g.odd.map((_, i) => i === first ? much : 0)], .25, POP + 4, rng)
    const k = (Math.max(old.sigma, .05) / es.sigma) ** 2
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) es.C[i][j] = k * old.C[i][j]
    const e = eigh(es.C)
    es.B = e.V
    es.D = e.w.map(v => Math.sqrt(Math.max(v, 1e-12)))
  }
  // rad/s that are worth reaching: 50 degrees a second
  const TURN = .9
  const left = [[1, 0, 1, 1], [1, 0, 0, 1]].flat()
  const right = [[1, 0, -1, 1], [1, 0, 0, 1]].flat()
  const lesson = async (part, much, sec = LONG) => {
    const began = performance.now()
    const Xs = isl.map(g => g.es.ask())
    const all = []
    const kids = isl.flatMap((g, i) => Xs[i].map(x => ({g, x, gait: gaitOf(g, x)})))
    const T = [{}, ...much ? trouble(1, sec, much) : []]
    const B = much ? trouble(2, sec, .7 * much) : []
    const lead = 30 + Math.floor(rng.uniform() * 40)
    const hold = Math.ceil((sec / TICK - lead) / 2)
    for (const k of kids) {
      k.at = all.length
      for (const t of T) all.push({gait: k.gait, seconds: sec, ...t})
      if (k.g.odd) {
        const D = curve(k.g, k.x)
        for (const [i, stick] of (tied(k.g) ? [left] : [left, right]).entries()) {
          all.push({gait: k.gait, seconds: sec, D, stick, hold, lead, ...B[i]})
        }
      }
      k.n = all.length - k.at
    }
    const t1 = performance.now()
    const M = await engine.sim(r, all, signal)
    busy += (performance.now() - t1) / 1000
    if (!given && tries) budget = clip(Math.round((tries + all.length) / busy * patience), fewest, most)
    const f = kids.map(k => {
      const s = M.slice(k.at, k.at + T.length).map(m => rate(m, sec))
      for (let i = T.length; i < k.n; i++) {
        const m = M[k.at + i]
        const yaw = (i > T.length ? -1 : 1) * m.yaw / (TURN * hold * TICK)
        s.push(s[0] * .4 + 2.2 * clip(yaw, -1, 1) - (m.fell ? 2 : 0) - 1.5 * m.tilt - m.drag + .8 * m.seconds / sec)
      }
      let w = 0
      for (let i = 0; i < k.x.length; i++) if (i !== k.g.lay.dim - 1) w += k.x[i] * k.x[i]
      return .6 * mean(s) + .4 * Math.min(...s) - .002 * w - 2 * Math.max(0, HURRY - k.gait[0])
    })
    tries += all.length
    let at = 0
    isl.forEach((g, k) => {
      const mine = f.slice(at, at += Xs[k].length)
      g.es.tell(Xs[k], mine)
      g.f = g.f < -8 ? Math.max(...mine) : .6 * g.f + .4 * Math.max(...mine)
    })
    const order = least(f, f.length)
    const one = kids.map(k => M[k.at])
    const best = sec === LONG ? Math.max(...one.map(m => m.fell ? 0 : m.distance)) : 0
    if (best > far + Math.max(.05, .04 * far)) gained = clock
    far = Math.max(far, best)
    upright = mean(M.map(m => +!m.fell))
    const good = Math.max(...isl.map(g => g.f))
    if (good > peak + .25) {
      peak = good
      better = clock
    }
    log.push({tries, seconds: +secs().toFixed(2), far: +far.toFixed(2), part})
    const t2 = performance.now()
    await tell(part, i => ({...open(kids[i].gait), mode: kids[i].g.lay.mode}), one, order, sec)
    clock += (t2 - began) / 1000 + Math.min(4, (performance.now() - t2) / 1000)
  }
  if (!start) while (tries < .3 * budget && !tired(0)) await lesson('first', 0)
  for (const [keep, until, much, turns] of legs2
    ? [[3, .5, .5], [1, .7, 1], [1, 1, .8, true]]
    : [[2, .6, .7, true], [1, 1, 1, true]]) {
    isl = isl.sort((a, b) => b.f - a.f).slice(0, keep)
    for (const g of isl) {
      g.es.sigma = Math.max(g.es.sigma, .1)
      g.es.best = [-Infinity, g.es.x.slice()]
      g.f = -9
      if (steer && turns && !g.odd) teachTurns(g)
    }
    peak = -9
    const from = tries
    while (tries < until * budget && !tired(from)) await lesson('steady', much)
  }
  // ---- which one is it? Settled in new worlds: eight seconds alone; then somebody steers and pushes
  const settle = async () => {
    const last = isl.flatMap(g => [g.es.x, g.es.best[1]].map(x => ({g, x, gait: gaitOf(g, x)})))
    const N = tries / busy < 250 ? 8 : 16      // on a slow machine nobody wants to wait for the exam
    const keys = [[1, 0, 0, 1], [1, 0, 1, 1], [1, 0, -1, 1], [0, 0, 0, 0]]
    const rides = trouble(N, 8, .8)
      .map(t => ({...t, hold: 75, stick: range(6).flatMap(() => keys[Math.floor(rng.uniform() * 3.5)])}))
    const turns = [1, -1].flatMap(t => trouble(6, 5, .5).map(w => ({...w, lead: 50, stick: [1, 0, t, 1]})))
    const sharp = [1, .7, .45, 0]
    const exam = async list => {
      const M = await engine.sim(
        r,
        list.flatMap(({gait, D}) => [
          {gait, seconds: 8}, ...rides.map(t => ({gait, D, seconds: 8, ...t})),
          ...turns.map(t => ({gait, D, seconds: 5, ...t}))
        ]), signal
      )
      const n = 1 + rides.length + turns.length
      const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1]
      return list.map((c, i) => {
        const [m, ...a] = M.slice(i * n, i * n + n)
        const b = a.splice(N)
        const deg = Math.min(mid(b.slice(0, 6).map(m => m.yaw)), -mid(b.slice(6).map(m => m.yaw))) / 4 * 180 / Math.PI
        const steady = mean([...a, ...b].map(m => +!m.fell))
        return {...c, m, steady, deg, mark: rate(m, 8) + 5 * steady + .04 * clip(deg, 0, 50) - (m.fell ? 4 : 0)}
      })
    }
    const less = (D, k) => D.map((v, i) => i < 2 * row ? v : k * v)
    const grades = await exam(last.flatMap(c => {
      const D = curve(c.g, c.x)
      return c.g.odd ? sharp.map(k => ({...c, D: less(D, k)})) : [{...c, D}]
    }))
    const win = grades.sort((a, b) => b.mark - a.mark)[0]
    const {m, g, D} = win
    const can = win.deg > 4
    const gait = {...open(win.gait), mode: g.lay.mode}
    const ok = !m.fell && m.distance > Math.max(1.2 * H, .3)
    if (can) {
      gait.drive = {
        back: 0, side: 0, turn: 1, turn_rate: Math.round(win.deg),
        waves: nest(D, nu).map(T => T.map(a => a.map(v => Math.round(v * 1e5) / 1e5)))
      }
    }
    return {
      ok, gait, idea: g.label, speed: m.distance / 8, far: m.distance, steady: win.steady,
      turn: can ? Math.round(win.deg) : 0, fell: m.fell, lasted: m.seconds, drag: m.drag, turned: m.turn,
      down: Array.from(m.down), best: far, tries, seconds: secs(), log
    }
  }
  let out = await settle()
  // it still falls, or stays where it is: twice it may go on, with longer walks, before somebody has to hear that it
  // did not work
  for (let again = 0; again < 2 && !out.ok && !over() && (given || clock < .8 * longest && clock - gained < stuck); again++) {
    const end = tries + .25 * budget
    while (tries < end && !over() && (given || clock < longest)) await lesson('steady', .8, 8)
    out = await settle()
  }
  if (signal?.aborted) throw signal.reason
  return out
}
const nest = (D, nu) => range(3)
  .map(c => range(5).map(h => Array.from(D.subarray((5 * c + h) * nu, (5 * c + h + 1) * nu))))
