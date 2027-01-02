/* The first seconds: a hand draws an animal, the drawing gets round and walks off the sheet, and the next one comes. It
   goes on
   for as long as nobody touches the sheet.  (MIT) */
import {DRAWINGS} from './drawings.js'
import {open, smooth} from './link.js'
import {clamp} from './math.js'
import {lay, onPaper} from './rise.js'
import {WORLD} from './rig.js'

const ORDER = [0, 9, 2, 6, 1]
const sleep = ms => new Promise(ok => setTimeout(ok, ms))

/** A drawing of about 400 x 340 points -> strokes on the sheet, as large as there is room. free: [left, top, right,
    bottom] in points of the screen. */
export function placeOn(stage, d, free) {
  const list = d.strokes.map(s => ({points: smooth(s.points, 1e9), color: s.color}))
  const {w: W, h: H} = stage
  const xs = list.flatMap(s => s.points.map(p => p[0]))
  const ys = list.flatMap(s => s.points.map(p => p[1]))
  const x0 = Math.min(...xs)
  const y0 = Math.min(...ys)
  const w = Math.max(...xs) - x0
  const h = Math.max(...ys) - y0
  const [l, t, r, b] = free
    || (stage.tall
      ? [26, .235 * H, W - 26, H - 262]
      : H < 520
      ? [.4 * W, .13 * H, .96 * W, H - 88]
      : h > .8 * w ? [.46 * W, .1 * H, .9 * W, H - 150] : [.2 * W, .33 * H, .84 * W, H - 158])
  const k = Math.min((r - l) / w, (b - t) / h)
  const x = (l + r - k * w) / 2
  const y = (t + b - k * h) / 2
  return list.map(s =>
    ({ pts: s.points.map(p => stage.toBoard(x + (p[0] - x0) * k, y + (p[1] - y0) * k)), color: s.color }))
}

export function createExample({stage, board, workshop, load, touch}) {
  const me = {on: false, what: null, puppet: null}
  let round = 0
  let walking = null
  let finish = null
  /** Its walk: from the physics, if that is there already; until then from a recording of the first one. */
  async function rehearse(d, recorded) {
    const E = await import('./examples.js')
    const o = await open(E.WALKS[d.id])
    if (recorded) return {strokes: o.strokes, pose: E.film(), end() {}}
    const L = await load()
    let t0 = 0
    let actor = null
    let asked = false
    const pose = (t, made) => {
      if (!asked) {
        asked = true
        L.engine.live(made.robot, o.gait)
          .then(live => { actor = L.createActor(L.engine, live, {fresh() {}, pose() {}}) })
      }
      const dt = t - t0
      t0 = t
      if (!actor) return {pos: Float64Array.from(made.stand.pos), quat: made.stand.quat}
      actor.step(Math.min(dt, .1))
      actor.pose(0)
      return {pos: Float64Array.from(actor.pos), quat: actor.turns}
    }
    return {strokes: o.strokes, pose, end: () => actor?.delete()}
  }
  /** One that gets round and walks over the sheet until it has left it. */
  function walk(act, made, puppet) {
    const on = onPaper(made, made.frame)
    const end = stage.wide / 2 + on.size * 1.1
    let t = 0
    let thick = 0
    let v = 0
    let x0 = null
    let clock = 0
    let gone = false
    return dt => {
      t += dt
      if (t > .06) {
        v += ((1 - thick) * 330 - v * 15) * Math.min(dt, .03)
        thick += v * Math.min(dt, .03)
      }
      if (me.on) stage.gone = clamp((t - .08) / .22)
      const go = clamp((t - .75) / .3)
      clock += dt * (go > 0 ? me.on ? 1 : 2.6 : 0)      // somebody else wants to draw here: it hurries
      const P = act.pose(clock, made)
      x0 ??= P.pos[3]
      const x = (P.pos[3] - x0) * WORLD * on.size * made.faces
      const y = P.pos[4]
      for (let i = 1; i < P.pos.length; i += 3) P.pos[i] -= y
      puppet.out = lay({
        pos: [on.p[0] + x, on.p[1], .02 + made.rig.size.side * on.size * .62 * clamp(thick)], turn: on.turn,
        size: on.size * (1 + .08 * Math.sin(Math.PI * clamp((t - .06) / .4))), thick: clamp(thick, .03, 1.3) * .8,
        faces: made.faces, root: [P.pos[3] * WORLD, 0, made.stand.pos[5] * WORLD]
      })
      puppet.pose(P, {
        dt, mood: t < .5 || !go ? 'curious' : 'glad',
        squash: t < .75 && t > .45 ? -.12 * Math.sin(Math.PI * (t - .45) / .3) : 0
      })
      board.dirty = true
      gone ||= Math.abs(on.p[0] + x) > end || t > 14
      return gone
    }
  }
  me.start = async () => {
    const mine = ++round
    const here = () => me.on && mine === round
    me.on = true
    for (let n = 0; here(); n++) {
      let d = DRAWINGS[ORDER[n % ORDER.length]]
      const act = await rehearse(d, !n).catch(() => rehearse(d = DRAWINGS[0], true))
      if (!here()) return act.end()
      me.what = d
      board.clear()
      stage.gone = 0
      const list = placeOn(stage, d)
      await sleep(n ? 500 : 250)
      if (!here()) return act.end()
      const kneaded = workshop.knead(act.strokes, {fine: touch ? .0072 : .006, crowd: 0})
      await board.hand(list, {speed: 2.1, pause: .12})
      const made = {...await kneaded, frame: workshop.grid(list).frame}
      await sleep(520)
      if (!here() || !made.ok) return act.end()
      board.away()
      me.puppet = workshop.dressUp(made, 'demo')
      walking = walk(act, made, me.puppet)
      await new Promise(ok => { finish = ok })
      act.end()
      if (!here()) return
      board.clear()
      stage.gone = 0
    }
  }
  me.step = dt => {
    if (!walking?.(dt)) return
    walking = me.puppet = null
    finish()
  }
  /** Somebody touched the sheet: from now on it is theirs. Whoever is walking there hurries away. */
  me.stop = () => {
    if (!me.on) return false
    me.on = false
    board.still()
    stage.gone = 0
    return true
  }
  /** Off the table at once. */
  me.drop = () => {
    me.stop()
    walking = me.puppet = null
    finish?.()
  }
  return me
}
