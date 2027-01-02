/* What lies around on the table: the six colours and the world that goes with each, the marker, eyes and lids, the
   flag, and lumps of clay that are the buttons of the page.  (MIT) */
import {color} from './clay.js'
import {place, qabout, norm, lerp} from './math.js'
import {sphere, turned} from './field.js'
import {sculpt} from './sculpt.js'

export const C = {
  tomato: '#dd5f49', mustard: '#f0ac2e', leaf: '#6f9f5a', blue: '#4b86b8', pink: '#f0a19a', choco: '#6b3b31',
  cream: '#f6eddd', ink: '#2b1d24', white: '#fffaf0', sea: '#2f7f86'
}
export const SIX = ['tomato', 'mustard', 'leaf', 'blue', 'pink', 'choco']
/** What the ink of a marker lets through: a little deeper than the clay of the same colour. */
const INKS = {
  [C.tomato]: [.84, .1, .045], [C.mustard]: [.93, .43, .03], [C.leaf]: [.2, .46, .11], [C.blue]: [.08, .3, .62],
  [C.pink]: [.9, .36, .33], [C.choco]: [.2, .055, .03], [C.ink]: [.05, .02, .03], [C.cream]: [.86, .76, .58]
}
export const ink = h => INKS[h] || color(h)
/** Every colour of a creature has its world: calm, and the opposite of its own. hills: [where around, how far, how
    wide, how deep, how high, colour] */
export const WORLDS = {
  tomato: {
    flag: C.mustard, ball: C.mustard, table: '#d9bf9b', wall: '#90b0b1', tint: [1, .5, .34],
    hills: ['#86a98a', '#7aa59c', '#94b08a']
  },
  mustard: {
    flag: C.tomato, ball: C.tomato, table: '#d9aea0', wall: '#93b3c4', tint: [1, .6, .42],
    hills: ['#7fa7a0', '#7597ad', '#8fae9a']
  },
  leaf: {
    flag: C.tomato, ball: C.tomato, table: '#dfc2a2', wall: '#b6b4c8', tint: [1, .6, .4],
    hills: ['#c79a86', '#a98a9c', '#cfab8c']
  },
  blue: {
    flag: C.tomato, ball: C.mustard, table: '#e0c199', wall: '#d9bba6', tint: [1, .58, .4],
    hills: ['#94ad82', '#7f9f8d', '#b3ad7c']
  },
  pink: {
    flag: C.tomato, ball: C.sea, table: '#cdb99c', wall: '#8fb3ad', tint: [1, .56, .44],
    hills: ['#6f9f8c', '#5f8f92', '#87a98b']
  },
  choco: {
    flag: C.tomato, ball: C.mustard, table: '#dcc09a', wall: '#a3bfbd', tint: [1, .55, .38],
    hills: ['#9fb284', '#7fa593', '#cfa56f']
  }
}
/** The world for a creature: by the colour that is nearest to that of its body. */
export const worldOf = h => {
  const a = color(h)
  let best = 'tomato'
  let d = 9
  for (const k of SIX) {
    const b = color(C[k])
    const e = Math.hypot(...a.map((v, i) => Math.sqrt(v) - Math.sqrt(b[i])))
    if (e < d) {
      d = e
      best = k
    }
  }
  return {...WORLDS[best], name: best, body: h, on: .3 * a[0] + .6 * a[1] + .1 * a[2] > .3 ? C.ink : C.white}
}

// ---- light: above the sheet, and in the world behind it
export const HUD = {
  from: [.42, .5, .76], key: [1.62, 1.54, 1.42], sky: [.42, .45, .5], low: [.5, .42, .34], back: [.14, .13, .12],
  gobo: 0
}
export const ABOVE = {
  from: [.5, .56, .7], key: [1.27, 1.2, 1.1], sky: [.345, .33, .315], low: [.5, .42, .34], back: [.075, .07, .064],
  gobo: .5, pane: .5, soft: 1.25
}
export const BESIDE = {
  from: [.62, -.26, .77], key: [1.5, 1.4, 1.24], sky: [.48, .53, .6], low: [.62, .52, .4], back: [.2, .21, .22],
  gobo: .5, pane: 1.35, soft: 1.15
}
export const between = (a, b, t) => {
  const o = {}
  for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => lerp(v, b[k][i], t)) : lerp(a[k], b[k], t)
  return o
}

// ---- meshes that every page needs
const lid = () => {
  const P = []
  const a1 = Math.PI / 2
  for (let i = 0; i <= 20; i++) {
    const a = a1 - i / 20 * a1
    P.push([Math.max(1e-5, 1.13 * Math.cos(a)), 1.13 * Math.sin(a)])
  }
  for (let i = 1; i <= 8; i++) {
    const a = -i / 8 * Math.PI
    P.push([1.055 + .075 * Math.cos(a), .075 * Math.sin(a)])
  }
  P.push([.98, .2])
  return turned(P.reverse(), 48)
}
const slab = (w, h, z = .019, e = .015, r = h / 2) => {
  const a = w / 2
  const b = h / 2
  const c = 3
  const box = [[-a - .012, a + .012], [-b - .012, b + .012], [-z - .008, z + .008]]
  return sculpt(
    [{
        k: .01, bone: 0, box,
        f: (x, y, q) => {
          const u = Math.max(0, Math.abs(x) - a + r)
          const v = Math.max(0, Math.abs(y) - b + r)
          const d = Math.hypot(u, v) - r
          const top = z - .9 * Math.max(0, .006 + d * .12)
          const s = d + e
          const t = Math.abs(q) - top + e
          return Math.min(Math.max(s, t), 0) + Math.hypot(Math.max(s, 0), Math.max(t, 0)) - e
        }
      }], {h: .0032, box, rough: .0011, grain: 20}
  )
}
const MARKER = {
  nib: [[1e-5, 0], [.0056, .0008], [.0106, .004], [.0131, .01], [.0144, .03], [.0144, .03], [.0148, .034]],
  collar: [[.0125, .028], [.0165, .03], [.019, .034], [.029, .07], [.0305, .078], [.0305, .078], [.034, .078],
    [.036, .08]],
  barrel: [[.036, .0795], [.0375, .084], [.0385, .1], [.0385, .4], [.0375, .415], [.034, .424], [.028, .428],
    [1e-5, .43]], ring: [[.0384, .33], [.0398, .333], [.0398, .352], [.0384, .355]]
}
export function stock(clay) {
  clay.mesh('ball', sphere())
  clay.mesh('lump', sphere(.035))
  clay.mesh('lid', lid())
  for (const k in MARKER) clay.mesh('pen-' + k, turned(MARKER[k]))
}
export function stockWorld(clay, unit) {
  if (clay.has('pole')) return
  // the metres on the table, in one picture side by side: 0 m, 1 m, 2 m ...
  const c = document.createElement('canvas')
  const n = 12
  const w = 340
  const h = 200
  c.width = n * w
  c.height = h
  const g = c.getContext('2d')
  g.fillStyle = '#000'
  g.fillRect(0, 0, c.width, h)
  g.filter = 'blur(1.6px)'
  g.fillStyle = '#fff'
  g.font = '880 128px Onest'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (let i = 0; i < n; i++) {
    g.save()
    g.translate((i + .5) * w, h / 2)
    g.scale(1, 1.42)
    g.fillText(`${i} ${unit}`, 0, 4)
    g.restore()
  }
  clay.stamp(c)
  clay.mesh(
    'pole',
    turned([[1e-5, 0], [.011, 0], [.011, 0], [.01, .5], [.01, .5], [.016, .505], [.018, .518], [.012, .53],
      [1e-5, .534]])
  )
  clay.mesh('flag', slab(.19, .125, .009, .007, .025))
  clay.mesh(
    'pin',
    turned([[1e-5, 0], [.03, 0], [.034, .004], [.045, .05], [.0475, .075], [.043, .105], [.029, .145], [.0215, .17],
      [.0225, .187], [.029, .208], [.0295, .222], [.0225, .238], [.011, .2455], [1e-5, .247]])
  )
}
/** The marker with its tip at a place. lean: a quaternion. */
export const marker = (tip, lean, h, s = 1) => ['nib', 'collar', 'barrel', 'ring'].map(k => ({
  mesh: 'pen-' + k,
  of: [{bones: [place(tip, lean, s)], color: color(k === 'nib' || k === 'barrel' ? h : C.cream), grain: 2, rough: .45}]
}))

// ---- buttons. They are pictures of real lumps of clay, made once for each size and colour
const PX = 900
const made = new Map()
function picture(clay, key, things, w, h, pad, dpr, tint) {
  if (!made.has(key)) {
    const k = 1 / PX
    const a = (w / 2 + pad) * k
    const b = (h / 2 + pad) * k
    const c = clay.still({
      view: {eye: [0, 0, 3], at: [0, 0, 0], up: [0, 1, 0], flat: [a, b]}, light: HUD,
      focus: [0, 0, Math.max(a, b) * 1.05, .08], things: things(), table: [1, 1, 1], tint
    }, Math.round((w + 2 * pad) * dpr) * 2, Math.round((h + 2 * pad) * dpr) * 2)
    const s = document.createElement('canvas')
    s.width = c.width / 2
    s.height = c.height / 2
    const g = s.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(c, 0, 0, s.width, s.height)
    made.set(key, s)
  }
  const from = made.get(key)
  const to = document.createElement('canvas')
  to.width = from.width
  to.height = from.height
  to.getContext('2d').drawImage(from, 0, 0)
  to.style.cssText = `left:${-pad}px;top:${-pad}px;width:${w + 2 * pad}px;height:${h + 2 * pad}px`
  to.setAttribute('aria-hidden', 'true')
  return to
}
/** Puts clay under an element. data-clay: pill, key, ball or dish. */
export function mould(clay, el, h = C.cream) {
  const w = el.offsetWidth
  const t = el.offsetHeight
  const kind = el.dataset.clay
  const k = 1 / PX
  const dpr = Math.min(2, devicePixelRatio || 1)
  const c = color(h)
  const key = [kind, w, t, h, dpr, el.dataset.seed || ''].join()
  if (!w || !t || el.dataset.made === key) return
  const tint = [1, .55, .4]
  const seed = +(el.dataset.seed || 0)
  const things = {
    ball: () => [{
        mesh: 'lump',
        of: [{
            bones: [place([0, 0, w / 2 * k * .82], qabout(norm([.3, .5, .8]), seed * 1.9 + .4), [w / 2 * k, w / 2 * k,
                w / 2 * k * .88])], color: c, grain: .045, seed: seed * 1.3
          }]
      }],
    dish: () => {
      if (!clay.has('dish')) {
        clay.mesh(
          'dish',
          turned(
            [[1e-5, .012], [.03, .0125], [.042, .016], [.05, .024], [.055, .0265], [.06, .0245], [.0635, .018],
              [.064, .01], [.062, 0]].reverse().map(([a, b]) => [a * w * k / .128, b])
          )
        )
      }
      return [{mesh: 'dish', of: [{bones: [place([0, 0, 0])], color: c, grain: 2}]}]
    },
    slab: () => {
      const id = `slab${w}x${t}`
      if (!clay.has(id)) clay.mesh(id, kind === 'key' ? slab(w * k, t * k, .02, .013, .02) : slab(w * k, t * k))
      return [{mesh: id, of: [{bones: [place([0, 0, .017])], color: c, grain: 1.6, seed: w * .013 + seed}]}]
    }
  }
  el.querySelector(':scope>canvas')?.remove()
  el.prepend(picture(clay, key, things[kind] || things.slab, w, t, 46, dpr, tint))
  el.dataset.made = key
}
