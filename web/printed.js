/* The printed dog of the front page as a robot of the calculator: its robot.json, its weight, which of the two fits a servo, and its printed parts on the joints of the physics.
   Everything comes from home/model/, so it follows when home/make/build.mjs runs again.  (MIT) */
import {MODEL, PARTS, SIZE} from './home/dog.js'
import {place, qabout} from './home/math.js'
import {moves, servo as servoOf} from './engine.js'

const r4 = v => Math.round(v * 10) / 1e4, Y = [0, 1, 0], ID = [1, 0, 0, 0]      // mm -> m
export const DOGS = Object.keys(MODEL.dogs), COLOR = '#ff762a'
/** Both with battery and with nothing on their backs, kg: so the first answer waits for nothing. weights() reads them from the files of the dogs, and calculator.test.mjs holds them against each other. */
export const KG = {DS3235: 2.8, MG996R: 2.7}
export async function weights(read = n => fetch(new URL(`home/model/${n}.json`, import.meta.url)).then(r => r.json())) {
  for (const n of DOGS) { const {xml, load = 0} = await read(n), kg = +([...xml.matchAll(/ mass="([\d.]+)"/g)].reduce((s, m) => s + +m[1], 0) - load).toFixed(1); if (kg > .2) KG[n] = kg }
  return KG
}

/** Which dog fits these servos: the small one for MG995, MG996R and what is weaker, the big one from the DS3218 on. */
const strong = n => moves(servoOf(n)), BORDER = Math.sqrt(strong('MG996R') * strong('DS3218'))
export const dogFor = ref => { let k = 0; try { k = moves(servoOf(ref)) } catch { return 'DS3235' } return k < BORDER ? 'MG996R' : 'DS3235' }

const made = new Map()
/** Its robot.json: joints and feet stand where those of the printed dog stand. The same name gives the same object. */
export function robotOf(name) {
  if (made.has(name)) return made.get(name)
  const S = SIZE[name], to = ([x, z]) => [r4(x), 0, r4(z)]
  const leg = (n, x) => ({name: n, mirror: true, at: [r4(x), r4(S.y), 0], links: [{axis: 'roll', to: [0, r4(S.out), 0], range: [-30, 30]}, {axis: 'pitch', to: to(S.knee), range: [-60, 60]}, {axis: 'pitch', to: to(S.sole), range: [-60, 60], foot: {shape: 'sphere', radius: r4(S.foot), color: '#2b2d42'}}]})
  const r = {name: 'dog', about: 'The printed robot dog of itwalks', servo: name, color: COLOR, body: [{shape: 'box', at: [0, 0, r4((S.top + S.belly) / 2)], size: [r4(2 * S.nose), r4(2 * S.half), r4(S.top - S.belly)], mass: 1.7}], limbs: [leg('fore', S.x), leg('hind', -S.x)]}
  made.set(name, r); return r
}

/** Is this a dog that the printed parts fit on? Four equal legs, each with a hip that rolls, a thigh and a shin. -> what they have to be stretched by, or null */
export function fits(robot) {
  const [F, H, ...more] = robot.limbs || [], b = robot.body?.[0], ax = l => l?.links?.map(k => k.axis).join(), flat = k => Array.isArray(k?.to) && Math.abs(k.to[1]) < 1e-3
  if (more.length || !F?.mirror || !H?.mirror || F.on || H.on || ax(F) !== 'roll,pitch,pitch' || ax(H) !== ax(F) || !b || b.shape !== 'box' || !Array.isArray(b.size)) return null
  if ([F, H].some(l => !Array.isArray(l.at) || Math.abs(l.at[2] || 0) > 1e-3 || !l.links.slice(1).every(flat) || l.links[0].to?.[0] || l.links[0].to?.[2]) || !(F.at[0] > 0) || !(H.at[0] < 0)) return null
  const known = new Set(['The printed robot dog of itwalks', 'small four-legged dog']); if (!known.has(robot.about)) return null      // a robot of somebody else keeps its own shape
  return {name: dogFor(robot.servo || 'MG996R'), body: b, limbs: [F, H]}
}

/** Its visible parts on the bodies of the engine: [{b: body, L: matrix in its frame, mesh}]. Bodies: 1 the trunk, then hip, thigh, shin of front left, front right, rear left, rear right. */
export function partsOf(fit) {
  const {name, body, limbs} = fit, S = SIZE[name], M = MODEL.dogs[name].meshes, mm = v => v * 1000, at = body.at || [0, 0, 0]
  const ky = mm(body.size[1]) / (2 * S.half), kz = mm(body.size[2]) / (S.top - S.belly), z0 = mm(at[2]) - (S.top + S.belly) / 2 * kz, far = [mm(limbs[0].at[0]) - S.x, mm(-limbs[1].at[0]) - S.x], end = Math.max(Math.abs(M.hull.lo[0]), M.hull.hi[0])
  const out = [], put = (b, part, p, q, s) => out.push({b, mesh: name + '/' + part.mesh, L: place(p.map(v => v / 1000), q, s.map((v, i) => v * part.m[i] / 1000))})
  for (const part of PARTS) {
    const m = M[part.mesh]; if (part.servo || part.way.inside || !m) continue
    if (part.link === 'body') {               // the hull grows between the hips, what stands in front of them and behind only moves
      const mid = m.lo[0] < -30 && m.hi[0] > 30, front = (m.lo[0] + m.hi[0]) * part.m[0] * (part.q?.[0] === 0 ? -1 : 1) > 0
      if (mid) { const a = (end + far[0]) / end, b = (end + far[1]) / end; put(1, part, [(far[0] - far[1]) / 2, 0, z0], ID, [(a + b) / 2, ky, kz]) } else put(1, part, [front ? far[0] : -far[1], 0, z0], part.q || ID, [1, ky, kz])
      continue
    }
    const l = limbs[part.leg >> 1], s = part.leg % 2 ? -1 : 1, b = 2 + 3 * part.leg, [hip, thigh, shin] = l.links, out_ = mm(hip.to[1]), y0 = S.y * ky - mm(l.at[1]), len = k => mm(Math.hypot(k.to[0], k.to[2])), q = k => qabout(Y, Math.asin(-k.to[0] * 1000 / len(k)))
    if (part.link === 'hip') put(b, part, [0, s * y0, 0], ID, [1, (out_ - y0) / S.out, 1])
    else if (part.link === 'thigh') put(b + 1, part, [0, 0, 0], q(thigh), [1, 1, len(thigh) / S.thigh])
    else if (part.mesh === 'foot') { const d = len(shin) - S.shin, a = q(shin); put(b + 2, part, [-2 * a[0] * a[2] * d, 0, -(1 - 2 * a[2] * a[2]) * d], a, [1, 1, 1]) } else put(b + 2, part, [0, 0, 0], q(shin), [1, 1, len(shin) / S.shin])
  }
  return out
}

/** What engine.build says about it, as far as a picture and the first words need it: for the time before the physics is there. */
export function sketch(robot, mass) {
  const [b] = robot.body, [F, H] = robot.limbs, foot = F.links[2].foot.radius, high = +(foot - F.links[1].to[2] - F.links[2].to[2]).toFixed(4), pos = [0, 0, 0, 0, 0, high], feet = [], names = []
  for (const l of [F, H]) for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    const [x, y, z] = l.at, [h, t, c] = l.links.map(k => k.to), Yy = s * (y + h[1]), k = pos.length / 3
    pos.push(x, s * y, high + (z || 0), x, Yy, high, x + t[0], Yy, high + t[2]); feet.push({b: k + 2, name: `${l.name} ${S}`, at: [x + t[0] + c[0], Yy, .001]}); for (const i of [0, 1, 2]) names.push(`${l.name}${i}_${S}`)
  }
  const top = high + b.at[2], size = Math.max(b.size[0], Math.hypot(...b.size) / 2 + top)
  return {name: robot.name, about: robot.about, joints: 12, names, servos: `12x ${robot.servo}`, mass, height: high, size, feet, eased: 0, effort: 1e4, notes: [], weights: {servos: 0, trunk: mass, limbs: 0}, color: robot.color, geoms: [{b: 1, t: 6, s: b.size.map(v => v / 2), p: b.at, q: ID, c: [.17, .18, .2]}], bodies: {xpos: pos, xquat: Array.from({length: pos.length / 3}, () => ID).flat()}}
}

const coming = {}
/** The meshes of one dog, once: load(model, bytes, prefix) of home/draw.js takes them. */
export const fetchDog = (name, load, unpack) => coming[name] ||= fetch(new URL(`home/model/${name}.bin.gz`, import.meta.url)).then(r => { if (!r.ok) throw new Error('no meshes: ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }).then(b => { load(MODEL.dogs[name], unpack(MODEL.dogs[name], b), name + '/') }).catch(e => { delete coming[name]; throw e })

/** The same clothes for the page that loads the program onto a board: `picture` of a robot file (firmware/PROTOCOL.md) with the printed parts of a ready one, moved and stretched to the joints of this robot.
    ready: flash/robots/dog-ds3235.json or dog-mg996r.json. Its links are in the order of the bodies here: the trunk, then hip, thigh and shin of each leg. */
export function clothe(picture, ready, fit) {
  const from = ready.picture, S = SIZE[fit.name]; if (from.links.length !== 13 || picture.links.length !== 13) return picture
  const b64 = a => btoa(Array.from(new Uint8Array(a.buffer), v => String.fromCharCode(v)).join('')), un = (s, T) => new T(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer), len = v => Math.hypot(v[0], v[2]), lean = v => Math.asin(-v[0] / len(v)), meshes = []
  const links = picture.links.map((l, i) => {
    const kind = i ? (i - 1) % 3 : -1, was = from.links[i]; let sx = 1, sy = 1, along = null, turn = 0
    if (kind < 0) { sx = Math.abs(picture.links[1].at[0] / from.links[1].at[0]); sy = fit.body.size[1] * 1000 / (2 * S.half) } else if (kind === 0) sy = Math.abs(picture.links[i + 1].at[1] / from.links[i + 1].at[1]); else {
      const mine = kind === 1 ? picture.links[i + 1].at : fit.limbs[i > 6 ? 1 : 0].links[2].to.map(v => v * 1000), its = kind === 1 ? from.links[i + 1].at : [S.sole[0], 0, S.sole[1]]
      along = {d: [its[0] / len(its), 0, its[2] / len(its)], k: len(mine) / len(its)}; turn = lean(mine) - lean(its)
    }
    const shapes = was.shapes.filter(s => s.mesh !== undefined).map(s => {
      const m = from.meshes[s.mesh], P = un(m.points, Int16Array), M = place(s.at || [0, 0, 0], s.turned || ID), c = Math.cos(turn), z = Math.sin(turn), out = new Int16Array(P.length)
      for (let k = 0; k < P.length; k += 3) {
        const p = [P[k] * m.unit, P[k + 1] * m.unit, P[k + 2] * m.unit]; let v = [0, 1, 2].map(j => M[j] * p[0] + M[4 + j] * p[1] + M[8 + j] * p[2] + M[12 + j])
        if (along) { const h = (v[0] * along.d[0] + v[2] * along.d[2]) * (along.k - 1); v = [v[0] + h * along.d[0], v[1], v[2] + h * along.d[2]]; v = [c * v[0] + z * v[2], v[1], c * v[2] - z * v[0]] } else v = [v[0] * sx, v[1] * sy, v[2]]
        v.forEach((x, j) => { out[k + j] = Math.round(Math.max(-32700, Math.min(32700, x * 100))) })
      }
      meshes.push({unit: .01, points: b64(out), faces: m.faces}); return {mesh: meshes.length - 1, at: [0, 0, 0], color: s.color}
    })
    return {...l, shapes: shapes.length ? shapes : l.shapes}
  })
  return {...picture, links, meshes}
}
