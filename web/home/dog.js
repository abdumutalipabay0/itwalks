/* The robot of the front page: which parts it has, how it comes apart, how it lies on the floor, its colours. The shapes, sizes and places come from dog.py itself (make/real.py, make/build.mjs).  (MIT)
   All lengths in mm, x forward, y left, z up, each part in the frame of the link that carries it, as in robot.xml; all joints at 0: as it is drawn. */
import {MODEL} from './model/dog.js'
import {place, qabout, qmul, turnv, add, lerp} from './math.js'

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], RAD = Math.PI / 180, U = .001
export const SERVOS = Object.keys(MODEL.dogs), LEGS = [{f: 1, s: 1}, {f: 1, s: -1}, {f: -1, s: 1}, {f: -1, s: -1}]            // front left, front right, rear left, rear right: the order of the joints
export const SIZE = Object.fromEntries(SERVOS.map(n => [n, MODEL.dogs[n].size]))
/** Between two dogs, while the one becomes the other. */
export const between = (a, b, t) => t <= 0 || a === b ? a : t >= 1 ? b : {...a, ...Object.fromEntries(['out', 'thigh', 'shin', 'lean', 'shank', 'stand', 'top'].map(k => [k, lerp(a[k], b[k], t)])), knee: a.knee.map((v, i) => lerp(v, b.knee[i], t)), sole: a.sole.map((v, i) => lerp(v, b.sole[i], t)), home: a.home.map((v, i) => lerp(v, b.home[i], t))}
/** On its feet, as it stands before the first step; dip: bent in its knees so far that it is so many mm lower. */
export function crouch(S, dip = 0) {
  if (!dip) return S.home
  const at = h => { const k = Math.acos((h * h + S.thigh ** 2 - S.shin ** 2) / (2 * h * S.thigh)); return [k, -Math.asin(S.thigh * Math.sin(k) / S.shin) - k] }, h = -(S.knee[1] + S.sole[1]), a = at(h - 2), b = at(h - 2 - dip)
  return S.home.map((x, i) => i % 3 ? x + b[i % 3 - 1] - a[i % 3 - 1] : x)
}

/* The parts. way: where it goes when the robot comes apart, mm: in a wide window, in a high one; wait: when it leaves, 0 first, .36 last: the order of the building guide backwards. inside: hidden while the robot is whole, so it throws no shadow of its own;
   dark: seen only through a gap then, so hardly any light falls on it; deep: so well hidden that it is not even drawn. bow: it does not go there straight, but swings out so far on its way. trim: screws, bearings and what else goes with a part, but not on the floor with it. deck: the tray with its boards, or the lid: where one plugs in, they hang over the body. */
const way = (wait, wide, high, o = {}) => ({wait, wide, high, ...o}), IN = {inside: true, deep: true}, TRIM = {trim: true, inside: true}, DARK = {inside: true, dark: true}, TRAY = {...IN, deck: 'tray'}
const both = (id, w, o = {}) => ({[id + 0]: {...w, mesh: id}, [id + 1]: {...w, mesh: id, wide: [-w.wide[0], w.wide[1], w.wide[2]], high: [-w.high[0], w.high[1], w.high[2]], mirror: [-1, 1, 1], ...o}})
const BODY = {
  drawer: way(0, [118, 0, -162], [0, 0, -150], {bow: [-300, 0, 40]}), battery: way(0, [108, 0, -112], [0, 0, -105], {...IN, bow: [-300, 0, 16]}), latch: way(0, [-262, 0, 34], [-120, 0, 60]),
  cap: way(0, [-300, 0, 0], [-150, 0, 60]), backPlate: way(.01, [-262, 0, 0], [-120, 0, 60]), plug: way(.03, [-226, 0, 0], [-100, 0, 60], {inside: true}), tail: way(.06, [-176, 0, 0], [-80, 0, 60]), tailTrim: way(.05, [-206, 0, 0], [-92, 0, 60], {mesh: 'noseTrim', mirror: [-1, 1, 1], ...TRIM}), fuse: way(.08, [-134, 0, 26], [-50, 0, 118], IN),
  window: way(.01, [262, 0, 0], [130, 0, 60]), camera: way(.03, [232, 0, 0], [112, 0, 60]), nose: way(.06, [176, 0, 0], [92, 0, 60]), noseTrim: way(.05, [206, 0, 0], [104, 0, 60], TRIM),
  lid: way(.06, [0, 0, 205], [0, 0, 330], {deck: 'lid'}), lidTrim: way(.03, [0, 0, 245], [0, 0, 380], {trim: true, deck: 'lid'}), usbPlug: way(.05, [0, 60, 0], [0, 40, 90]),
  trayTrim: way(.11, [0, 0, 172], [0, 0, 290], {trim: true, ...TRAY}), tray: way(.14, [0, 0, 104], [0, 0, 226], TRAY), ...Object.fromEntries(['pca', 'esp', 'power', 'regulator1', 'regulator2', 'converter'].map(n => [n, way(.12, [0, 0, 136], [0, 0, 262], TRAY)])),
  ...both('shoulder', way(.16, [92, 0, 0], [44, 0, 90])), ...both('ring', way(.15, [70, 0, 0], [30, 0, 90], {trim: true, ...DARK})), ...both('shoulderTrim', way(.14, [150, 0, 0], [70, 0, 90], {...TRIM, deep: true})), hull: way(.3, [0, 0, 0], [0, 0, 90])}
const LEG = {                                  // for the front left leg; the others are mirrored
  foot: ['shin', way(.2, [70, 122, -142], [40, 66, 0])], shin: ['shin', way(.22, [70, 122, -110], [40, 66, 34])], shinTrim: ['shin', way(.2, [70, 88, -110], [40, 44, 34], TRIM)], ringKnee: ['shin', way(.19, [70, 148, -110], [40, 86, 34], {round: true})], shinAxle: ['shin', way(.18, [70, 164, -110], [40, 100, 34], TRIM)],
  forkTrim: ['hip', way(.22, [70, 168, 26], [40, 82, 112], TRIM)], ringHip: ['hip', way(.23, [70, 148, 26], [40, 66, 112], {round: true})], fork: ['hip', way(.26, [70, 122, 26], [40, 44, 112])],
  bearings: ['thigh', way(.24, [70, 154, -70], [40, 90, 62], {trim: true, ...DARK})], thigh: ['thigh', way(.24, [70, 122, -70], [40, 66, 62])], heel: ['thigh', way(.21, [56, 122, -94], [30, 66, 44])], strip: ['thigh', way(.21, [82, 122, -46], [48, 66, 78])], cover: ['thigh', way(.22, [70, 2, -70], [40, 0, 62])], thighTrim: ['thigh', way(.26, [70, 24, -70], [40, 10, 62], {trim: true, ...DARK})]}
const SERVO_WAY = {hip: way(.3, [70, 58, -70], [40, 30, 62], DARK), knee: way(.3, [70, 58, -70], [40, 30, 62], DARK), roll: way(.32, [30, 0, 0], [14, 0, 90], DARK)}
/** Every part of a dog: {id, mesh, link, leg, servo, p, q, m: how it sits in its link and which way it is mirrored, way}. */
export const PARTS = (() => {
  const out = [], P = MODEL.dogs.DS3235.places
  const body = (id, w, mesh = w.mesh || id, p = [0, 0, 0], m = w.mirror || [1, 1, 1]) => out.push({id, mesh, link: 'body', leg: -1, p, q: [1, 0, 0, 0], m, way: w})
  for (const [id, w] of Object.entries(BODY)) body(id, w)
  P.stops.forEach((x, i) => body('stop' + i, way(0, BODY.drawer.wide, BODY.drawer.high, {...IN, bow: BODY.drawer.bow}), 'stop', [x, 0, 0]))
  LEGS.forEach(({f, s}, i) => { body('bayCover' + i, way(.1, [f * 14, s * 34, 46], [f * 8, s * 22, 150]), 'bayCover', [0, 0, 0], [f, s, 1]); body('rollTrim' + i, way(.27, [f * 46, 0, 0], [f * 24, 0, 90], {...TRIM, deep: true}), 'rollTrim', [0, 0, 0], [f, s, 1]) })
  LEGS.forEach(({f, s}, leg) => {
    const side = s > 0 ? 'L' : 'R'
    for (const n of ['roll', 'hip', 'knee']) out.push({id: n + leg, servo: true, link: n === 'roll' ? 'body' : 'thigh', leg: n === 'roll' ? -1 : leg, of: leg, at: n === 'roll' ? 'rollServo' + (f > 0 ? 'F' : 'R') + side : n + 'Servo' + side, m: [1, 1, 1], way: SERVO_WAY[n]})
    for (const [n, [link, w]] of Object.entries(LEG)) out.push({id: n + leg, mesh: n, link, leg, p: [0, 0, 0], q: null, m: [link === 'hip' ? f : 1, s, 1], way: w})
  })
  return out
})()

/** Where everything is, in metres: Map of id -> {p, q, s}. body: {p, q}, j: the twelve joints, S: the size of the dog, has: the size its meshes were drawn for. */
export function posed(body, j, S, has = S, places) {
  const out = new Map(), links = LEGS.map(({f, s}, i) => {
    const hip = {p: [f * S.x, s * S.y, 0], q: qabout(X, j[3 * i])}, tq = qmul(hip.q, qabout(Y, j[3 * i + 1])), tp = add(hip.p, turnv(hip.q, [0, s * S.out, 0]))
    return {hip, thigh: {p: tp, q: tq}, shin: {p: add(tp, turnv(tq, [S.knee[0], 0, S.knee[1]])), q: qmul(tq, qabout(Y, j[3 * i + 2]))}}
  })
  const kt = S.thigh / has.thigh, ks = S.shin / has.shin, lean = qabout(Y, S.lean * RAD), shank = qabout(Y, S.shank * RAD)
  for (const part of PARTS) {
    let {p, q, m} = part
    if (part.servo) { ({p, q} = places[part.at]); if (part.link === 'thigh') p = [p[0] * kt, p[1], p[2] * kt] } else if (part.link === 'thigh') { q = lean; m = [m[0], m[1], kt] } else if (part.link === 'shin') { q = shank; if (part.mesh === 'foot') p = turnv(shank, [0, 0, (1 - ks) * has.shin]); else m = [m[0], m[1], ks] } else q ||= [1, 0, 0, 0]
    if (part.leg >= 0) { const l = links[part.leg][part.link]; p = add(l.p, turnv(l.q, p)); q = qmul(l.q, q) }
    out.set(part.id, {p: add(body.p, turnv(body.q, [p[0] * U, p[1] * U, p[2] * U])), q: qmul(body.q, q), s: [m[0] * U, m[1] * U, m[2] * U]})
  }
  return out
}
export const matrix = ({p, q, s}) => place(p, q, s)

/* On the floor, like a tidy workbench. A row lies side by side, rows lie one below the other. What is printed; what one buys; and the program and the guide. */
/* Who lies where among equals follows from where it hangs before: from the left of the picture to the right. So their ways do not cross. */
const four = n => [1, 3, 0, 2].map(i => n + i), TWELVE = ['hip1', 'knee1', 'roll1', 'roll0', 'hip3', 'knee3', 'hip0', 'knee0', 'roll3', 'roll2', 'hip2', 'knee2'], servos = n => Array.from({length: 12 / n}, (_, i) => Array.from({length: n}, (_, k) => TWELVE[k * 12 / n + i]))
const STUFF = ['battery', ['pca', 'power'], ['esp', 'regulator1', 'regulator2'], ['converter', 'camera', 'plug', 'fuse'], 'screws', 'bearings']
export const FLOOR = {
  printed: [['hull', 'lid', 'tray'], ['shoulder0', 'nose', 'tail', 'shoulder1'], four('fork'), [...four('thigh'), ...four('shin')], ['drawer', 'window', 'backPlate'], [...four('cover'), ...four('bayCover'), ['heel1', 'heel3'], ['heel0', 'heel2'], ['cap', 'usbPlug'], ['stop0', 'stop1'], 'latch'], [...four('foot'), ...four('ringKnee'), ...four('ringHip'), ...four('strip')]],
  bought: [[['list', STUFF], ...servos(4)], [['list', STUFF, servos(4)]]]}
/** What one buys, in the order in which it lies down. */
export const BOUGHT = ['battery', 'power', 'pca', 'camera', 'esp', 'regulator1', 'regulator2', 'converter', 'plug', 'fuse']
export const EXTRA = ['phone', 'guide', 'list', 'screws', 'bearings']

// ------------------------------------------------------------------ colours: linear light, roughness; metal, own light, printed, keeps its colour in every light
const hex = (h, r) => [...[1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2), r]
export const ACCENT = '#ff762a'
/** The materials of the meshes, and two that only the browser needs (plug.js). */
const MORE = Object.keys(MODEL.mat).length
export const MAT = {...MODEL.mat, wire: MORE, board: MORE + 1}
const LOOK = {
  wire: ['#8f949b', .5], board: ['#b4b5b3', .85],
  shell: ['#50565e', .42], black: ['#1b1d21', .42], gloss: ['#1b1d21', .1], accent: [ACCENT, .5, 0, 0, 0, 1], rubber: ['#1b1d21', .72], steel: ['#a9afb7', .26, 1], case: ['#1d1f23', .42], mid: ['#1d1f23', .42], pcb: ['#2f7d4f', .45], blue: ['#1f4e9a', .45], gold: ['#c99b3f', .3, 1], yellow: ['#d8c33a', .42], tin: ['#2b3a67', .1], lens: ['#23372b', .1],
  wrap: ['#3b5f8f', .36], paper: ['#f7f7f5', .75], horn: ['#e9e9e4', .5], keys: ['#565b64', .4, 1], glass: ['#030304', .3], decalCase: ['#1b1c1f', .42, 0, 0, 1], decalPaper: ['#f7f7f5', .75, 0, .12, 1], decalWrap: ['#3b5f8f', .36, 0, 0, 1], decalScreen: ['#ffffff', .5, 0, .55, 1]}
const look = ([c, r, metal = 0, glow = 0, print = 0, hold = 0]) => [hex(c, r), [metal, glow, print, hold]]
export const KINDS = 28                       // as many as draw.js has room for
export const PALETTE = (() => { const a = new Float32Array(4 * KINDS), b = new Float32Array(4 * KINDS); for (const [k, v] of Object.entries(LOOK)) { const [c, d] = look(v), i = MAT[k]; a.set(c, 4 * i); b.set(d, 4 * i) } return {a, b} })()
export const PAINT = {DS3235: [[MODEL.mat.mid, ...look(['#24549c', .4, .5])]], MG996R: null}
/** Another colour for everything on a part: HOT, what moves just now; CLAY, what the phone does not know yet. k: how much of it, 0..1; name: the servo, or null for a printed part. */
export const HOT = look([ACCENT, .4, 0, 0, 0, 1]), CLAY = look(['#adada9', .8])
export const tinted = ([c, d], k, name = null) => Object.entries(LOOK).map(([n, v]) => { const i = MAT[n], own = PAINT[name]?.find(p => p[0] === i), [a, b] = own ? own.slice(1) : look(v); return [i, a.map((x, j) => lerp(x, c[j], k)), b.map((x, j) => lerp(x, d[j], k))] })
export {MODEL}
