/* Writes web/start.js: the six animals, each with a gait it learned in this engine and one loop of its walk, so that the page can show a walking
   robot before it has loaded any physics.  (MIT)

     ITWALKS_MUJOCO=path/to/package node web/make_start.mjs [folder that keeps the learned gaits] [threads]

   Learning takes some minutes. A gait that is already in the folder is not learned again; run it anew after changes to the engine or the robots. */
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL, fileURLToPath} from 'node:url'
import {createEngine, Walker} from './engine.js'

const here = path.dirname(fileURLToPath(import.meta.url)), [keep = path.join(here, 'gaits'), threads = '3'] = process.argv.slice(2), NAMES = ['dog', 'crab', 'spider', 'hexapod', 'lizard', 'biped']
const SEEDS = {crab: 2, biped: 4}                            // which try to show, if it is not the first
const FRAMES = 24                             // per step of the gait; the page interpolates
fs.mkdirSync(keep, {recursive: true})
const engine = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: +threads})
await engine.ready

/** One or two steps that repeat for ever: the end is blended into what came before the start, moved along. */
function loop(live, nb) {
  const w = new Walker(engine.mj, live), T = 1 / live.gait.freq, rows = [], at = t => {
    const i = Math.min(rows.length - 2, Math.floor(t / .02)), u = t / .02 - i, A = rows[i], B = rows[i + 1]
    return blend(A, B, u)
  }
  const blend = (A, B, u) => {
    const o = new Float64Array(A.length)
    for (let b = 0; b < A.length; b += 7) {
      let s = 0, l = 0
      for (let i = 3; i < 7; i++) s += A[b + i] * B[b + i]
      s = s < 0 ? -1 : 1
      for (let i = 0; i < 7; i++) { o[b + i] = A[b + i] * (1 - u) + (i < 3 ? 1 : s) * B[b + i] * u; if (i > 2) l += o[b + i] ** 2 }
      for (let i = 3; i < 7; i++) o[b + i] /= Math.sqrt(l)
    }
    return o
  }
  for (let k = 0; k < 500; k++) { rows.push(Float64Array.from(Array.from({length: nb}, (_, b) => [...w.xpos.subarray(3 * b, 3 * b + 3), ...w.xquat.subarray(4 * b, 4 * b + 4)]).flat())); w.step() }
  w.delete()
  const yaw = A => Math.atan2(2 * (A[10] * A[13] + A[11] * A[12]), 1 - 2 * (A[12] ** 2 + A[13] ** 2))
  // move a whole pose so that body 1 of A comes to lie on body 1 of B, seen from above
  const shift = (A, B) => { let r = yaw(B) - yaw(A); r -= 2 * Math.PI * Math.round(r / 2 / Math.PI); return {r, x: A[7], y: A[8], X: B[7], Y: B[8]} }
  const move = (A, g) => {
    const o = A.slice(), c = Math.cos(g.r), s = Math.sin(g.r), h = Math.cos(g.r / 2), k = Math.sin(g.r / 2)
    for (let b = 0; b < A.length; b += 7) {
      const x = A[b] - g.x, y = A[b + 1] - g.y, [q, i, j, l] = A.slice(b + 3, b + 7)
      o[b] = g.X + c * x - s * y; o[b + 1] = g.Y + s * x + c * y
      o[b + 3] = h * q - k * l; o[b + 4] = h * i - k * j; o[b + 5] = h * j + k * i; o[b + 6] = h * l + k * q
    }
    return o
  }
  let best
  for (const n of [1, 2]) for (let t0 = 3; t0 < 7; t0 += .05) {
    const A = at(t0), B = at(t0 + n * T), M = move(A, shift(A, B))
    let e = 0
    for (let b = 1; b < nb; b++) for (let i = 3; i < 7; i++) e = Math.max(e, Math.abs(Math.abs(M[7 * b + i]) - Math.abs(B[7 * b + i])))
    e += Math.abs(shift(A, B).r) + .01 * n
    if (!best || e < best.e) best = {e, n, t0}
  }
  const {n, t0} = best, D = n * T, g = shift(at(t0), at(t0 + D)), F = [], start = at(t0)
  for (let i = 0; i < n * FRAMES; i++) {
    const u = i / (n * FRAMES), late = Math.max(0, (u - .6) / .4)
    F.push(late ? blend(at(t0 + u * D), move(at(t0 + u * D - D), g), late) : at(t0 + u * D))
  }
  // written about the place where body 1 starts
  const P = new Int16Array(F.length * nb * 7), scale = 2 * live.height * 8 / 32000
  F.forEach((A, i) => { for (let j = 0; j < A.length; j++) P[i * nb * 7 + j] = Math.round(j % 7 > 2 ? A[j] * 32000 : (A[j] - (j % 7 === 0 ? start[7] : j % 7 === 1 ? start[8] : 0)) / scale) })
  const dx = g.X - g.x, dy = g.Y - g.y
  return {seconds: +D.toFixed(4), n: F.length, scale, dx: +dx.toFixed(5), dy: +dy.toFixed(5), turn: +g.r.toFixed(5), error: +best.e.toFixed(3), frames: Buffer.from(P.buffer).toString('base64')}
}

const short = (v, k) => JSON.parse(JSON.stringify(v, (_, x) => typeof x === 'number' && !Number.isInteger(x) ? +x.toFixed(k) : x)), out = {}
for (const name of NAMES) {
  const robot = JSON.parse(fs.readFileSync(path.join(here, '../skills/itwalks/robots', name + '.json'))), file = path.join(keep, name + '.json')
  if (!fs.existsSync(file)) {
    const t = performance.now(), {gait, result} = await engine.walk(robot, {seed: SEEDS[name] || 0})
    fs.writeFileSync(file, JSON.stringify({gait, result}))
    console.log(name, 'learned in', Math.round((performance.now() - t) / 1000), 's')
  }
  const {gait, result} = JSON.parse(fs.readFileSync(file)), b = await engine.build(robot), live = await engine.live(robot, gait), l = loop(live, b.bodies.xpos.length / 3), {history, ...g} = gait
  const {foot_on_ground, peak_torque, fine_physics, ...r} = result
  console.log(name, result.verdict, result.speed.toFixed(2), 'm/s', result.disturbed.walked, JSON.stringify({...gait.drive, waves: undefined}), 'loop', l.n, 'frames, error', l.error)
  delete b.live
  out[name] = {seed: SEEDS[name] || 0, robot, facts: short(b, 4), gait: short(g, 4), result: short(r, 3), loop: l}
}
fs.writeFileSync(path.join(here, 'start.js'), '// Made by make_start.mjs: the six animals, what they learned, and a loop of each walk. Do not edit.\nexport const START = ' + JSON.stringify(out) + '\n')
console.log('start.js', fs.statSync(path.join(here, 'start.js')).size, 'bytes')
engine.close()
