/* ITWALKS_MUJOCO=... node web/home/make/sim.mjs [seconds] : what the page asks of the dog, in the engine of the page, for both servos: does it walk, turn, stop; does every ball move it so that one sees it, and does it stay up?  (MIT) */
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import {SERVOS} from '../dog.js'
import {BALL, Body} from '../walk.js'
if (process.env.V) for (const n of SERVOS) BALL.v[n] = +process.env.V
const mj = await (await import(pathToFileURL(process.env.ITWALKS_MUJOCO + '/mujoco.js').href)).default({print() {}, printErr() {}}), long = +(process.argv[2] || 300), deg = 57.3
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
export const stand = b => { b.run(.05, () => [0, 0, 0, 0]); for (let i = 0; i < 25; i++) b.run(.02, () => [0, 0, 0, 0]) }
for (const n of SERVOS) {
  const b = new Body(mj, n, JSON.parse(fs.readFileSync(new URL(`../model/${n}.json`, import.meta.url), 'utf8'))), go = (sec, w) => { for (let i = 0; i < sec * 50; i++) b.run(.02, typeof w === 'function' ? w : () => w) }, out = []
  stand(b); let a = b.pose.p, y = b.yaw; go(4, [1, 0, 0, 1]); let e = b.pose.p; out.push(`${(Math.hypot(e[0] - a[0], e[1] - a[1]) / 4).toFixed(2)} m/s`); y = b.yaw; go(1.5, [0, 0, 1, 1]); out.push(`turns ${((b.yaw - y) * deg / 1.5).toFixed(0)} deg/s`); go(1.2, [0, 0, 0, 0]); out.push(b.stepping ? 'STILL STEPPING' : 'stands')
  // the balls of the page: square into the flank, from both sides; the dog stands, or it strolls when somebody taps on it
  for (const mode of ['stands', 'strolls']) {
    const lean = [], way = []; let down = 0
    for (let i = 0; i < 60; i++) {
      b.reset(); if (mode === 'stands') stand(b); else go(.8 + rnd(), [1, 0, rnd() - .5, 1])
      const p = b.pose.p, c = Math.cos(b.yaw), s = Math.sin(b.yaw), side = i % 2 ? 1 : -1, ahead = [.035, -.045, 0][i % 3], at = [p[0] + c * ahead - s * side * .05, p[1] + s * ahead + c * side * .05, p[2] + .012], k = (rnd() - .5) * .34, d = [-s * side + c * k, c * side + s * k], from = [at[0] + d[0] * BALL.far, at[1] + d[1] * BALL.far, .09]
      b.throwBall(from, at); const hit = b.struck; let most = 0; const o = b.pose.p; for (let t = 0; t < 125; t++) { b.run(.02, () => b.t > hit && b.t < hit + .9 ? [0, 0, 0, 1] : [0, 0, 0, 0]); most = Math.max(most, b.tilt * deg) }
      const q = b.pose.p; lean.push(most); way.push(Math.hypot(q[0] - o[0], q[1] - o[1]) * 1000); down += b.down || b.tilt > .3 ? 1 : 0
    }
    lean.sort((x, z) => x - z); out.push(`ball while it ${mode}: leans ${lean[0].toFixed(0)} to ${lean.at(-1).toFixed(0)}, half more than ${lean[30].toFixed(0)}, falls ${down}/60`)
  }
  let falls = 0, was = 0; b.reset(); for (let t = 0; t < long; t += 2) { const w = [[1, 0, 0, 1], [1, 0, rnd() * 2 - 1, 1], [0, 0, rnd() < .5 ? 1 : -1, 1], [0, 0, 0, 0], [0, 0, 0, 1]][rnd() * 5 | 0]; go(2, w); if (b.down && !was) falls++; was = b.down } out.push(`falls ${falls} times in ${long} s of going here and there`)
  b.pull = null; let up = 0; for (let i = 0; i < 4; i++) { b.reset(); b.q.set([Math.cos(.8), Math.sin(.8) * (i % 2 ? 1 : -1), 0, 0], 3); go(5, [0, 0, 0, 0]); up += !b.down && b.tilt < .1 } out.push(`put back on its feet ${up}/4`)
  console.log(`${n}, ${b.kg.toFixed(2)} kg, ball ${BALL.v[n]} m/s\n  ` + out.join('\n  ')); b.free()
}
