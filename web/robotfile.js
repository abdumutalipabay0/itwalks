/* robot-NAME.json for the ready-made program of an ESP32, from a robot and a walk of this page. The same numbers as robot_file.py of the tool (web/test/robotfile.test.mjs).  (MIT)
   What each key means: firmware/PROTOCOL.md. */
import {Problem, cellsFor, crc32, divider, firstPose, jointWays, steers} from './engine.js'

const RAD = Math.PI / 180, WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2'], AWAY = {forward: 'back', back: 'forward', left: 'right', right: 'left', up: 'down', down: 'up'}, LEG = {1: ['leg'], 2: ['hip', 'knee'], 3: ['shoulder', 'hip', 'knee']}
/** Teeth of the shaft, where it is not what its size says: 21 for small servos, 25 for all others. */
const TEETH = {'MG92B': 20, 'MG90D': 20, 'SF006PRO': 40, 'FS90': 20, 'HD-1160A': 25, 'Mini Pupper servo': 25, 'HS-422': 24, 'HS-311': 24, 'HS-475HB': 24, 'HS-485HB': 24, 'HS-645MG': 24, 'HS-5645MG': 24, 'DS5160': 18, 'DS5180': 18, 'SCS0009': 20}
const rint = x => { const f = Math.floor(x), d = x - f; return d < .5 ? f : d > .5 ? f + 1 : f % 2 ? f + 1 : f }, round = (x, k) => { const v = +Number(x).toFixed(k); return Math.abs(v - x) * 10 ** k > .5 ? rint(x * 10 ** k) / 10 ** k + 0 : v + 0 }
const max = a => a.reduce((x, y) => x > y ? x : y, -Infinity)

/** [name of the leg, its joints from the trunk to the foot], the front left one first. */
function legsOf(r) {
  const n = r.feet.length, J = r.jac.map(j => j[0].map((_, k) => Math.max(...j.map(a => Math.abs(a[k]))) > 1e-6)), one = r.names.map((_, k) => J.filter(a => a[k]).length === 1), mid = [0, 1, 2].map(k => r.feet.reduce((s, f) => s + f.p[k], 0) / (n || 1)), at = r.feet.map(f => f.p.map((v, k) => v - mid[k]))
  const row = at.map(p => rint(p[0] / Math.max(.12 * r.size, 1e-6)) + 0), rows = [...new Set(row)].sort((a, b) => b - a), depth = b => { let k = 0; while (b > 0) { b = r.parent[b]; k++ } return k }, legs = []
  for (const i of at.map((_, i) => i).sort((a, b) => row[b] - row[a] || at[b][1] - at[a][1])) {
    let side = Math.abs(at[i][1]) < .02 * r.size ? 'middle' : at[i][1] > 0 ? 'left' : 'right', place = rows.length === 1 ? '' : row[i] === rows[0] ? 'front' : row[i] === rows.at(-1) ? 'back' : 'middle'
    if (rows.length > 3) { place = ''; side = `${side} ${rows.indexOf(row[i]) + 1}` }
    const joints = r.names.map((_, k) => k).sort((a, b) => depth(r.jbody[a]) * 1000 + a - depth(r.jbody[b]) * 1000 - b).filter(k => J[i][k] && one[k])
    let name = `${place} ${side}`.trim(); while (legs.some(l => l.name === name)) name += ' too'
    legs.push({name, joints})
  }
  return legs.filter(l => l.joints.length)
}
/** What a person calls every joint: front left knee. */
function called(r, legs) {
  const out = [], R = r.R0, turned = a => [0, 1, 2].map(k => Math.abs(R[k] * a[0] + R[3 + k] * a[1] + R[6 + k] * a[2]))
  for (const {name, joints} of legs) {
    const axis = joints.map(j => { const a = turned(r.axes[j]); return a.indexOf(Math.max(...a)) }); let words = LEG[joints.length]
    if (words && joints.length === 3 && axis[0] === 2) words = ['hip', 'thigh', 'knee']
    if (!words || r.feet.length < 4) {
      const swing = axis.map((a, k) => a === 1 ? k : -1).filter(k => k >= 0)
      words = axis.map((a, k) => { const n = a === 1 ? swing.indexOf(k) : 0; return a === 1 ? swing.length < 3 ? ['hip', 'ankle'][+(n > 0)] : ['hip', 'knee', 'ankle'][Math.min(n, 2)] : a === 2 ? 'hip turn' : swing.length && k > swing.at(-1) ? 'ankle side' : 'hip side' })
    }
    joints.forEach((j, k) => { out[j] = `${name} ${words[k]}` + (words.filter(w => w === words[k]).length > 1 ? ` ${k + 1}` : '') })
  }
  return r.names.map((n, j) => (out[j] ?? (n.replace(/[^\p{L}\p{N}_]|_/gu, ' ').toLowerCase().replace(/(?<![a-z])l(?![a-z])/g, 'left').replace(/(?<![a-z])r(?![a-z])/g, 'right').replace(/\s+/g, ' ').trim() || n)).slice(0, 46))
}
/** The robot to draw, in millimetres and degrees: links, each hanging on an earlier one, with their shapes. */
function picture(r) {
  const m = r.model, mm = a => Array.from(a, v => round(v * 1000, 1)), q4 = a => Array.from(a, v => round(v, 4)), hex = c => '#' + Array.from(c.slice(0, 3), v => rint(255 * Math.min(1, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
  const kind = {6: 'box', 2: 'ball', 3: 'capsule', 5: 'cylinder', 4: 'ellipsoid'}, links = []
  for (let b = 1; b < m.nbody; b++) {
    const j = r.jbody.indexOf(b), turns = j < 0 ? [] : [{axis: q4(m.jnt_axis.subarray(3 * j + 3, 3 * j + 6)), at: mm(m.jnt_pos.subarray(3 * j + 3, 3 * j + 6)), joint: j}], shapes = []
    for (let g = 0; g < m.ngeom; g++) {
      if (m.geom_bodyid[g] !== b || m.geom_rgba[4 * g + 3] === 0) continue
      const what = kind[m.geom_type[g]], s = mm(m.geom_size.subarray(3 * g, 3 * g + 3)), quat = m.geom_quat.subarray(4 * g, 4 * g + 4)
      if (what) shapes.push({[what]: what === 'ball' ? s[0] : what === 'box' || what === 'ellipsoid' ? s : s.slice(0, 2), at: mm(m.geom_pos.subarray(3 * g, 3 * g + 3)), ...Math.max(...[1, 0, 0, 0].map((v, k) => Math.abs(quat[k] - v))) > 1e-4 && {turned: q4(quat)}, color: hex(m.geom_rgba.subarray(4 * g, 4 * g + 4))})
    }
    const on = b === 1 ? -1 : r.parent[b] - 1
    links.push({on, ...on >= 0 && {at: mm(m.body_pos.subarray(3 * b, 3 * b + 3)), turned: q4(m.body_quat.subarray(4 * b, 4 * b + 4))}, turns, shapes})
  }
  return {up: q4(r.home.subarray(3, 7)), high: round(r.home[2] * 1000, 1), front: round(r.yaw0 / RAD, 2), links, meshes: []}
}

/** r: a Robot of the engine, `await engine.robot(source)`. supply: {name, low, full} in volts, if somebody named one. -> the file as an object; Problem, in words, if the program cannot move this robot. */
export function robotFile(r, gait, supply) {
  if (r.source?.wiring) throw new Problem('this robot has `wiring`. Its file comes from the command line: itwalks.py sketch robot.json gait.json')
  const sv = r.names.map(n => r.servos[n]), kinds = [...new Set(sv.map(s => s.bus || 'pwm'))]
  if (kinds.length > 1) throw new Problem('it mixes servos on a bus with ordinary ones')
  if (!['pwm', 'feetech'].includes(kinds[0])) throw new Problem(`the ready-made program cannot speak to the ${sv[0].name} yet`)
  if (r.nu > 32) throw new Problem(`the ready-made program moves 32 servos, and this robot has ${r.nu}`)
  const bus = kinds[0] === 'feetech', deg = (a, k = 2) => Array.from(a, v => round(v / RAD, k)), reach = (bus ? 180 : 90) * RAD, lo = r.lo.map(v => Math.max(v, -reach)), hi = r.hi.map(v => Math.min(v, reach)), dr = steers(gait), legs = legsOf(r), says = called(r, legs)
  const ways = jointWays(r, 6), pose = firstPose(r).pose.map((v, j) => Math.min(hi[j], Math.max(lo[j], v))), [stand, rest, low, high] = [Array.from(r.home.subarray(7)), pose, lo, hi].map(a => deg(a))
  const joints = r.names.map((name, i) => {
    const [a, words] = ways[i], [who, where] = words.split(' goes '), other = `${who} goes ${where.replace(/\b(forward|back|left|right|up|down)\b(?! edge)/g, w => AWAY[w])}`, [plus, minus] = a >= 0 ? [words, other] : [other, words]
    return {name: name.slice(0, 31), says: says[i], zero: 0, stand: stand[i], rest: rest[i], low: low[i], high: high[i], plus, minus}
  })
  const volts = sv.map(s => s.volts).filter(Boolean), cells = volts.length ? cellsFor(max(volts)) : 2, full = supply?.full ?? round(4.2 * cells, 1), empty = supply?.low ?? round(3.3 * cells, 1), s = sv[0], feel = gait.fb.some(a => a.some(v => v))
  const quoted = x => JSON.stringify(x).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')), list = a => `[${a.join(', ')}]`
  let k = 2; while (!(full / k < 3.2)) k++
  return {
    itwalks: 1, name: r.name.split(/\s+/).filter(Boolean).join(' ').slice(0, 32), body: crc32(list([list(r.names.map(quoted)), list(joints.map(() => '0.0')), quoted(kinds[0]), list(joints.map(() => 'null'))])).toString(16).padStart(8, '0'),
    servo: {name: s.name, bus: kinds[0], board: bus ? '' : r.nu <= 8 ? 'pins' : 'pca9685', teeth: TEETH[s.name] ?? (s.mass < .02 ? 21 : 25), ...!bus && s.torque > 1.2 && {travels: [180, 270]}},
    battery: {name: supply?.name ?? `${cells} lithium cells`, low: empty, full, divider: k, ...!supply && {guess: true}},
    sensor: feel, lies: r.feet.length >= 4, joints, legs,
    walk: {freq: round(gait.freq, 5), back: dr ? +dr.back : 0, side: dr ? +dr.side : 0, turn: dr ? +dr.turn : 0, front: round(r.yaw0 / RAD, 3), waves: [WAVES.map(h => gait[h]), ...dr ? dr.waves : []].map(w => w.map(row => deg(row))), ...feel && {feel: gait.fb.map(a => Array.from(a, v => round(v, 4)))}},
    picture: picture(r),
  }
}
/** The file as text: plain ASCII, so that a letter is a byte. */
export const robotText = file => JSON.stringify(file).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '\n'
