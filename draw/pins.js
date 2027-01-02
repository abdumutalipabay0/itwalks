/* Something to do on the wide plain: six clay pins. Whatever touches one, the creature, a ball or another pin, knocks
   it
   over.  (MIT)

   const p = createPins(); p.set(x, y, yaw): new ones, six in a triangle; p.step(dt, touching): touching = [{x, y, r}]
   in metres of
   the physics; p.left: how many still stand; p.things(out, color) */
import {WORLD} from './rig.js'
import {clamp, place, qabout, qmul} from './math.js'

// metres of the physics
const R = .03
const HIGH = .17
const GAP = .115
const G = 9.81
const pop = t => t >= 1 ? 1 : t <= 0 ? 0 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2

export function createPins() {
  const me = {left: 0, x: 0, y: 0, time: 0, gone: true}
  let pins = []
  let leaving = 0
  me.set = (x, y, yaw) => {
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    pins = []
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k <= row; k++) {
        const a = row * GAP * .87
        const b = (k - row / 2) * GAP
        pins.push({
          x: x + a * c - b * s, y: y + a * s + b * c, tilt: 0, v: 0, way: 0, down: false, born: -.07 * pins.length
        })
      }
    }
    Object.assign(me, {left: pins.length, x, y, time: 0, gone: false})
    leaving = 0
  }
  /** They sink away. */
  me.clear = () => { leaving ||= 1e-6 }
  const knock = (p, way, v) => {
    Object.assign(p, {down: true, way, v, tilt: .02})
    me.left--
  }
  me.step = (dt, touching) => {
    if (me.gone) return
    me.time += dt
    if (leaving) {
      leaving += dt / .35
      if (leaving > 1) me.gone = true
    }
    for (const p of pins) {
      p.born += dt
      if (!p.down && p.born > .3) {
        const t = touching.find(t => Math.hypot(t.x - p.x, t.y - p.y) < t.r + R)
        if (t) knock(p, Math.atan2(p.y - t.y, p.x - t.x), 2.5)
      }
      if (!p.down) continue
      // it tips over its edge like a rod, slides a little, and rocks once when it lies
      p.v += 1.5 * G / HIGH * Math.sin(p.tilt) * .55 * dt
      p.tilt += p.v * dt
      if (p.tilt > 1.5) {
        p.tilt = 1.5
        p.v *= -.22
      } else {
        p.x += Math.cos(p.way) * .16 * dt
        p.y += Math.sin(p.way) * .16 * dt
      }
      // and takes its neighbours along
      if (p.tilt > .5 && p.tilt < 1.45) {
        for (const q of pins) {
          if (q.down || q.born < .3) continue
          const d = Math.hypot(q.x - p.x, q.y - p.y)
          const off = Math.atan2(q.y - p.y, q.x - p.x) - p.way
          if (d < HIGH * Math.sin(p.tilt) + R && Math.cos(off) > .8) knock(q, p.way + .5 * Math.sin(off), 2.2)
        }
      }
    }
  }
  me.things = (out, color) => {
    if (me.gone) return
    const size = leaving ? 1 - clamp(leaving) : 1
    out.push({
      mesh: 'pin',
      of: pins.map((p, i) => {
        const turn = qmul(qabout([-Math.sin(p.way), Math.cos(p.way), 0], p.tilt), qabout([0, 0, 1], i * 1.7))
        return {
          bones: [place(
              [p.x * WORLD, p.y * WORLD, R * WORLD * .8 * Math.sin(p.tilt)], turn, size * pop(p.born / .3) || 1e-4
            )], color, grain: 2, seed: i * 1.3
        }
      })
    })
  }
  return me
}
