/* The moment between paper and world. The drawing swells into clay, the camera sinks from above to the side and turns
   the creature with it, so that it never leaves its place on the screen,
   and then it drops onto its feet.  (MIT)

   const r = createRise({stage, board, made, puppet, above, beside}); r.step(dt): true when it stands. r.lay(...): the
   same creature flat on the paper, walking there like a film of cut paper */
import {mul, place, qabout, qmul, clamp, lerp, ease, wrap} from './math.js'
import {eyeOf} from './stage.js'
import {WORLD} from './rig.js'

const X = [1, 0, 0]
const Z = [0, 0, 1]
const G = 11
/** Where a creature lies on the board: the middle of its body, how it is turned, how much larger it is than in the
    world. frame: {x0, y0, D}: the grid of its strokes on the board. */
export function onPaper(made, {x0, y0, D}) {
  const k = D / 1000
  const {at, along} = made.paper
  const v = [along[0] * k, -along[1] * k]
  return {
    p: [x0 + at[0] * k, y0 - at[1] * k], turn: wrap(Math.atan2(v[1], v[0]) - (made.faces < 0 ? Math.PI : 0)),
    size: Math.hypot(...v) / (made.facts.meters * WORLD)
  }
}
/** From the world of the physics to where it is shown. flat: 1 = lies on the paper, 0 = stands. thick: 0 = a sheet, 1 =
    round. root: the middle of its body in the world of the physics. */
export function lay({pos, turn = 0, size = 1, flat = 1, thick = 1, faces = 1, root}) {
  const q = qmul(qabout(Z, turn * flat), qmul(qabout(X, -Math.PI / 2 * flat), faces < 0 ? [0, 0, 0, 1] : [1, 0, 0, 0]))
  return mul(
    place(pos, q),
    mul(
      place([0, 0, 0], [1, 0, 0, 0], [size, size * Math.max(.02, thick), size]), place([-root[0], -root[1], -root[2]])
    )
  )
}

/** The way back: it lies down and becomes the drawing again, while the camera climbs over it. at: where it stands, in
    the world; yaw: its heading. done: then everything has to be moved by -shift, so that the board is where it always
    is. */
export function createSink({stage, board, made, puppet, frame, at, yaw = 0, above, seconds = 1.15}) {
  const on = onPaper(made, frame)
  const root = [0, 0, -made.rig.floor]
  const S = {pos: made.stand.pos, quat: made.stand.quat}
  const half = made.rig.size.side
  const shift = [at[0] - on.p[0], at[1] - on.p[1]]
  const me = {t: 0, done: false, shift}
  const el0 = stage.cam.el
  const home = made.faces < 0 ? Math.PI : 0
  puppet.fresh()
  stage.go(() => {
    const a = above()
    return {...a, t: [a.t[0] + shift[0], a.t[1] + shift[1], 0]}
  }, seconds)
  me.step = dt => {
    me.t += dt
    const e = clamp((stage.cam.el - el0) / (Math.PI / 2 - el0))
    const late = clamp((me.t - seconds + .12) / .3)
    const thick = 1 - ease(late)
    stage.up = 1 - ease(clamp(e * 1.1))
    stage.gone = 1 - clamp((me.t - seconds - .02) / .2)
    const flat = ease(e)
    const z = lerp(root[2], .02 + half * on.size * .6 * thick, flat) + .3 * Math.sin(Math.PI * flat)
    puppet.out = mul(
      place([at[0], at[1], 0]),
      mul(
        place([0, 0, 0], qabout(Z, wrap(yaw - home) * (1 - flat))),
        lay({pos: [0, 0, z], turn: on.turn, size: lerp(1, on.size, flat), flat, thick, faces: made.faces, root})
      )
    )
    puppet.pose(S, {dt, mood: 'calm', stir: .3, drawn: flat})
    me.done = me.t > seconds + .26
    return me.done
  }
  return me
}

export function createRise({
  stage, board, made, puppet, frame, beside, hop = .26, wait = .34, seconds = 1.35, quick = false, late = 0
}) {
  const on = onPaper(made, frame)
  const high = -made.rig.floor
  const S = {pos: made.stand.pos, quat: made.stand.quat}
  const root = [0, 0, high]
  const me = {t: 0, done: false, landed: 0, out: null}
  let thick = 0
  let tv = 0
  let size = on.size
  let fall = 0
  let v = 0
  let sq = 0
  let sv = 0
  let el0 = null
  let started = false
  puppet.fresh()
  me.end = [0, 0, high]
  const half = made.rig.size.side
  me.step = dt => {
    me.t += dt
    const t = me.t - late
    if (t > .1) {
      tv += ((1 - thick) * 330 - tv * 17) * Math.min(dt, .03)
      thick += tv * Math.min(dt, .03)
    }
    stage.gone = clamp((t - .09) / .15)
    puppet.hidden = t < .07      // until then there is only ink
    if (!started && t > wait) {
      started = true
      el0 = stage.cam.el
      stage.go(beside, quick ? .9 * seconds : seconds)
    }
    const e1 = beside().el
    const flat = started ? clamp((stage.cam.el - e1) / (el0 - e1)) : 1
    const e = 1 - flat
    stage.up = ease(clamp(e * 1.15))
    size = lerp(on.size, 1, ease(e))
    const swell = 1 + .07 * Math.sin(Math.PI * clamp((t - .1) / .4))
    let z
    if (e < .985 && !fall) {
      z = lerp(.02 + half * on.size * .6 * clamp(thick), high + hop, e) + .06 * Math.sin(Math.PI * e)
    } else {
      if (!fall) {
        fall = 1e-6
        me.z = high + hop
        v = 0
      }
      v -= G * dt
      me.z += v * dt
      if (me.z < high) {
        me.z = high
        if (!me.landed) {
          me.landed = t
          sv = -3.9
        }
        v = 0
      }
      z = me.z
    }
    const w = 2 * Math.PI * 4.2
    for (let i = 0; i < 2; i++) {
      const h = Math.min(dt, .033) / 2
      sv += (-w * w * sq - .36 * w * sv) * h
      sq += sv * h
    }
    sq = clamp(sq, -.34, .25)
    const p = [lerp(on.p[0], 0, ease(e)), lerp(on.p[1], 0, ease(e)), z]
    const air = fall && !me.landed
    const calm = me.landed && t - me.landed > .3
    puppet.out = lay({
      pos: p, turn: on.turn, size: size * swell, flat, thick: clamp(thick, .03, 1.3), faces: made.faces, root
    })
    const c = eyeOf(stage.cam)
    const s = made.faces < 0 ? -1 : 1
    puppet.pose(S, {
      dt, squash: sq + (air ? .07 : 0), mood: air || e > .6 && !me.landed ? 'scared' : calm ? 'curious' : 'calm',
      look: calm && t - me.landed < .9 ? [s * c[0], s * c[1], c[2]] : null, stir: calm ? 1 : .2,
      drawn: fall ? me.drawn = Math.max(0, (me.drawn ?? 1) - dt / .2) : 1
    })
    me.done = me.landed > 0 && t - me.landed > (quick ? .25 : .95)
    return me.done
  }
  return me
}
