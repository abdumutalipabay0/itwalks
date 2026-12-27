/* What the front page shows besides the printed parts, which come from dog.py by way of real.py: the servos, the sheets, the phone, the screws, the ball. Millimetres.  (MIT) */
import {Part, ball, belt, box, circle, drum, lathe, move, prism, rbox, rrect, tube, turn} from './mesh.mjs'

/** The two dogs, and where their files lie in the finished project. */
export const DOGS = {DS3235: '.', MG996R: 'mg996r'}
export const MAT = Object.fromEntries(['shell', 'black', 'gloss', 'accent', 'rubber', 'steel', 'case', 'mid', 'pcb', 'blue', 'gold', 'yellow', 'tin', 'lens', 'wrap', 'paper', 'horn', 'keys', 'glass', 'decalCase', 'decalPaper', 'decalWrap', 'decalScreen'].map((n, i) => [n, i]))
const {accent, steel, case: kase, mid, gold, wrap, paper, horn, keys, glass, rubber, yellow, decalCase, decalPaper, decalWrap, decalScreen} = MAT
/** Where things are printed in the picture of make/prints.html (0..1 of 1024 x 1536): [x, y, w, h]. */
export const PRINT = Object.fromEntries(Object.entries({DS3235: [0, 0, 256, 128], MG996R: [256, 0, 256, 128], wrap: [512, 0, 256, 128], guide: [0, 128, 480, 680], list: [480, 128, 480, 680], phone: [0, 808, 334, 724]}).map(([k, [x, y, w, h]]) => [k, [x / 1024, y / 1536, w / 1024, h / 1536]]))

/** A socket screw: its head up, at z = 0. */
const screw = (r = 2.2, h = 1.6, n = 14) => lathe([[0, 0], [r - .3, 0], [r, .3], [r, h - .3], [r - .35, h], [r * .52, h], [r * .5, h * .35], [0, h * .35]], n)
/** A flat print on a side: from a corner, along u and v (vectors), into a field of the picture. */
function decal(part, mat, o, u, v, f) {
  const p = []
  for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) for (let i = 0; i < 3; i++) p.push(o[i] + a * u[i] + b * v[i])
  const uu = u.reduce((s, x) => s + x * x, 0), vv = v.reduce((s, x) => s + x * x, 0)
  part.add({p, t: [0, 1, 2, 0, 2, 3]}, mat, {uv: (x, y, z) => { const d = [x - o[0], y - o[1], z - o[2]], a = d.reduce((s, w, i) => s + w * u[i], 0) / uu, b = d.reduce((s, w, i) => s + w * v[i], 0) / vv; return [f[0] + a * f[2], f[1] + (1 - b) * f[3]] }})
}

/** A servo with its metal horn, in the size that dog.py makes room for: the shaft on z, the face of the horn at 0, the long end to -x. */
export function servo(name, S) {
  const p = new Part(), lo = -S.face, x = S.end - S.L / 2, slab = (z0, z1, d, m, r = 1.2, b = .6) => p.add(move(rbox(S.L - d, S.W - d, z1 - z0, r, b), x, 0, (z0 + z1) / 2), m), H = S.H - 2, top = lo + S.H
  slab(lo, lo + 8, 0, kase); slab(lo + 7.9, lo + S.ear - 1.5, name === 'MG996R' ? 0 : .4, mid, 1.2, .3); slab(lo + S.ear - 1.6, lo + H, 0, kase)
  p.add(prism(rrect(S.over, S.W - .4, 1.5, 3, x, 0), lo + S.ear, lo + S.ear + S.earT, .4, {n: 1, hb: .2, holes: [-1, 1].flatMap(a => [-1, 1].map(b => circle(2.2, 14, x + a * S.hx / 2, b * S.hy / 2)))}), name === 'MG996R' ? kase : mid)
  p.add(move(prism(belt(0, 0, 9.2, -13, 0, 6, 12), 0, 2.4, .4), 0, 0, lo + H - .2), kase).add(drum(6.2, top - .4, top + 1.4, .3, 24), kase).add(drum(3.1, top + 1, -2.4, .2, 14), gold)
  p.add(prism(circle(10, 32), -2.5, 0, .4, {holes: [0, 1, 2, 3].map(i => circle(1.4, 10, 7 * Math.cos((i + .5) * Math.PI / 2), 7 * Math.sin((i + .5) * Math.PI / 2))), hb: .2}), steel).add(move(screw(2.9, 1.8), 0, 0, -.3), steel)
  for (const a of [1, -1]) for (const b of [1, -1]) p.add(move(screw(1.5, .8, 8), x + a * (S.L / 2 - 2.4), b * (S.W / 2 - 2.4), lo + H - .1), steel)
  const w = 33, h = 16.5, z = lo + 6.6
  for (const s of [1, -1]) decal(p, decalCase, [x - s * w / 2, -s * (S.W / 2 + .12), z], [s * w, 0, 0], [0, 0, h], PRINT[name])
  return p
}

const SHEET = [148, 210]                      // A5
const sheet = (k, thick) => { const [w, h] = SHEET, p = new Part().add(rbox(w, h, thick, 1, .2, 1), paper); decal(p, decalPaper, [-w / 2, -h / 2, thick / 2 + .1], [w, 0, 0], [0, h, 0], PRINT[k]); return p }
function phone() {
  const w = 74, h = 156, p = new Part().add(rbox(w, h, 8, 10, 1.6, 3), kase).add(move(rbox(w - 1.6, h - 1.6, .6, 9.4, .2, 1), 0, 0, 3.9), glass)
  const [a, b] = [68, 147.4]; decal(p, decalScreen, [-a / 2, -b / 2, 4.32], [a, 0, 0], [0, b, 0], PRINT.phone)
  return p
}
function battery() {                          // the pack of parts.md, with its lead and plug
  const [l, w, h] = [107, 34, 25], p = new Part().add(rbox(l, w, h, 4, 2, 3), wrap)
  decal(p, decalWrap, [-l / 2 + 6, -13, h / 2 + .1], [52, 0, 0], [0, 26, 0], PRINT.wrap)
  for (const [k, m] of [[-3.4, accent], [3.4, rubber]]) p.add(tube([[l / 2 - 1, k, 3], [l / 2 + 9, k * 1.3, 4], [l / 2 + 17, k * 1.2, 0], [l / 2 + 25, k, -6]], 1.8), m)
  return p.add(move(rbox(16, 16, 8.4, 2, .7), l / 2 + 30, 0, -7), gold)
}
function screws() {                           // a tidy square of what holds it together
  const p = new Part(), one = lathe([[0, 0], [1.5, 0], [1.5, 8], [2.75, 8], [2.75, 10.7], [2.4, 11], [1.4, 11], [1.4, 9.4], [0, 9.4]], 10)
  for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) p.add(move(turn(one, 'x', -90), (i - 5.5) * 7.6, (j - 1.5) * 15 - 5.5, 2.75), steel)
  return p
}
export const things = () => ({guide: sheet('guide', 2.4), list: sheet('list', .5), phone: phone(), battery2: battery(), screws: screws(), ball: new Part().add(ball(1, 40), accent)})
