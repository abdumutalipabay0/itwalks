/* The one table of this page and the camera over it. Seen from above it is a drawing board; the camera sinks, and then
   the same table is a world with hills behind it. Never a cut.  (MIT)

   A camera is {t: what it looks at, d: how far away, az: from which side (-90° = from the front), el: how high, fov,
   sx, sy: where on the screen}.
   stage.go(aim, seconds): move to where aim() says, which is asked again in every picture, so that it can follow
   something. stage.picture({...}) draws. */
import {color} from './clay.js'
import {ABOVE, BESIDE, between, worldOf} from './kit.js'
import {place, clamp, lerp, wrap, ease} from './math.js'

const DEG = Math.PI / 180
const FOV = .42
export const swing = (a, b, t) => a + wrap(b - a) * t
/** Between two cameras. Distances are mixed by their ratio, or it would rush at the end. */
export const mixed = (a, b, t) => ({
  t: a.t.map((v, i) => lerp(v, b.t[i], t)), d: a.d * (b.d / a.d) ** t, az: swing(a.az, b.az, t),
  el: lerp(a.el, b.el, t), fov: lerp(a.fov, b.fov, t), sx: lerp(a.sx, b.sx, t), sy: lerp(a.sy, b.sy, t)
})
export const eyeOf = c => [
  c.t[0] + c.d * Math.cos(c.el) * Math.cos(c.az), c.t[1] + c.d * Math.cos(c.el) * Math.sin(c.az),
  c.t[2] + c.d * Math.sin(c.el)
]

export function createStage(clay, canvas) {
  const me = {
    w: 1, h: 1, dpr: 1, cam: null, world: worldOf('#dd5f49'), up: 0, ruler: [0, 1, 0, 0], label: [0, .36, 12, 0],
    pace: 1
  }
  let from = null
  let aim = null
  let p = 1
  let secs = 1
  let old = null
  let blend = 1
  let hill = 0
  let last = null
  let slide = [0, 0]
  let mid = null
  /** The board: how much of the table is seen from above. */
  me.size = (w, h) => {
    me.w = w
    me.h = h
    const tall = w / h < .8
    me.high = tall ? clamp(.74 / (w / h), 1.35, 1.9) : w / h < 1.25 ? 1.2 : 1.01
    me.wide = me.high * w / h
    me.tall = tall
  }
  me.above = () =>
    ({t: [0, 0, 0], d: me.high / 2 / Math.tan(FOV / 2), az: -Math.PI / 2, el: Math.PI / 2, fov: FOV, sx: 0, sy: 0})
  me.toBoard = (x, y) => [(x / me.w - .5) * me.wide, (.5 - y / me.h) * me.high]
  /** The camera from which a box of that width and height fills a part of the screen: [left, top, right, bottom] as
      shares of it. */
  me.fit = ({t, w, h, az, el = 8 * DEG, fov = FOV, rect, aspect = me.w / me.h}) => {
    const [l, o, r, b] = rect
    const k = 2 * Math.tan(fov / 2)
    const d = Math.max(h / k / (b - o), w / k / aspect / (r - l))
    return {t, d, az, el, fov, sx: l + r - 1, sy: 1 - o - b}
  }
  me.set = f => {
    aim = f
    me.cam = f()
    p = 1
  }
  me.go = (f, seconds = 1) => {
    from = me.cam
    aim = f
    p = 0
    secs = Math.max(.001, seconds)
  }
  me.paint = h => {
    const w = worldOf(h)
    if (w.body === me.world.body) return
    old = me.world
    me.world = w
    blend = me.up < .02 ? 1 : 0
  }
  /** up: 0 = a board, 1 = a world; the page moves it along with the camera. */
  me.step = dt => {
    p = Math.min(1, p + dt / secs)
    blend = Math.min(1, blend + dt / .8)
    const to = aim(dt)
    const c = me.cam = p < 1 ? mixed(from, to, ease(p)) : to
    const now = [...c.t]
    // the far hills hang behind a little when the camera travels along, and the light of the window lies on the table
    // while everything passes through it
    if (last) {
      const dx = now[0] - last[0]
      const dy = now[1] - last[1]
      if (Math.hypot(dx, dy) < 1) {
        hill += (dx * -Math.sin(c.az) + dy * Math.cos(c.az)) * .035
        const [Lx, Ly] = axes(lightFrom(c))
        slide[0] += dx * Lx[0] + dy * Lx[1]
        slide[1] += dx * Ly[0] + dy * Ly[1]
      }
    }
    last = now
    mid = now
  }
  const tone = k => {
    const a = color(me.world[k])
    return blend < 1 && old ? color(old[k]).map((v, i) => lerp(v, a[i], blend)) : a
  }
  const lightFrom = c => {
    const a = c.az + Math.PI / 2
    const side = me.dir || 1
    const f = between({from: ABOVE.from}, {from: [BESIDE.from[0] * side, BESIDE.from[1], BESIDE.from[2]]}, me.up).from
    const C = Math.cos(a * me.up)
    const S = Math.sin(a * me.up)
    return [C * f[0] - S * f[1], S * f[0] + C * f[1], f[2]]
  }
  const axes = L => {
    const l = Math.hypot(...L)
    const [x, y, z] = L.map(v => v / l)
    const n = Math.hypot(x, y) || 1
    const a = [-y / n, x / n, 0]
    return [a, [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]]]
  }
  const hills = (c, big) => {
    const out = []
    const W = [1, 1, 1].map((_, i) => {
      const a = color(me.world.hills[i])
      return blend < 1 && old ? color(old.hills[i]).map((v, k) => lerp(v, a[k], blend)) : a
    })
    for (let i = 0; i < 9; i++) {
      const [a, r, w, d, h] = RING[i % 3]
      const f = a + Math.floor(i / 3) * 120 * DEG + hill
      if (Math.abs(wrap(f - (c.az + Math.PI))) > 1.25) continue
      const R = r * (1 + .6 * big)
      const th = f - Math.PI / 2
      out.push({
        bones: [place(
            [c.t[0] + R * Math.cos(f), c.t[1] + R * Math.sin(f), -.28 * (1 + .42 * big)],
            [Math.cos(th / 2), 0, 0, Math.sin(th / 2)], [w * (1 + .6 * big), d * (1 - .2 * big), h * (1 + .42 * big)]
          )], color: W[i % 3], grain: 2.4, seed: i * 1.7
      })
    }
    return {mesh: 'lump', quiet: true, of: out}
  }
  /** things: what stands there; near: [x, y, half width, height] of what needs shadows; focus: how far away it has to
      be sharp. */
  me.picture = ({things, near, focus, ink = false, into = null, soft = 1, time = 0}) => {
    const c = me.cam
    const u = me.up
    const w = into ? into[0] : canvas.width
    const h = into ? into[1] : canvas.height
    const px = Math.min(w, h) / 900 * 8 * soft
    const big = clamp((c.d - 2.4) / 3.4, 0, 1.6)
    const turned = c.az + Math.PI / 2
    const L = between({...ABOVE, pane: .5 * me.high}, {...BESIDE, pane: BESIDE.pane * (.7 + .7 * big)}, u)
    L.from = lightFrom(c)
    L.slide = slide
    L.mid = mid
    const view = {
      eye: eyeOf(c), at: c.t, up: [-Math.sin(c.el) * Math.cos(c.az), -Math.sin(c.el) * Math.sin(c.az), Math.cos(c.el)],
      fov: c.fov, shift: [-c.sx, -c.sy], near: .05 * c.d / 2, far: 60
    }
    clay.inks.gone = ink ? me.gone || 0 : 1
    return clay.frame({
      view, light: L, focus: near,
      lens: [lerp(3, 2.1, u), focus ?? c.d, px * (u > .5 || u < .02 ? 1 : .6), lerp(.05, .15, u)],
      things: u > .03 ? [...things, hills(c, big)] : things,
      table: color(BOARD).map((v, i) => lerp(v, tone('table')[i], u)), wall: tone('wall'), tint: me.world.tint,
      rise: [0, lerp(1.5, 1.7, big)], ruler: me.ruler, label: me.label, ink: (me.gone || 0) < 1 && ink,
      move: [c.t[0], c.t[1], 0].map((v, i) => i < 2 ? v + 2.6 * big * (i ? Math.cos(turned) : -Math.sin(turned)) : 0),
      turn: turned, strength: lerp(.55, 1, u), glow: lerp(.2, .3, u), into, time
    })
  }
  return me
}
const BOARD = '#fbf7ef'
// three hills, and the same three again further around: [where, how far, how wide, how deep, how high]
const RING = [[122 * DEG, 3.95, 1.9, .5, .9], [84 * DEG, 4.1, 2.3, .45, 1.08], [45 * DEG, 3.9, 1.75, .5, .8]]
