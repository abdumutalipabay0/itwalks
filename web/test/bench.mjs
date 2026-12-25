// Every built-in robot learns from scratch, to compare with the table in validation/README.md.   ITWALKS_MUJOCO=... node web/test/bench.mjs robot,robot seed,seed [workers] [out.json]
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {createEngine} from '../engine.js'

const here = path.dirname(fileURLToPath(import.meta.url)), [robots = 'dog', list = '0', workers = '3', file] = process.argv.slice(2), rows = []
const e = createEngine({mujocoUrl: pathToFileURL(path.resolve(process.env.ITWALKS_MUJOCO, 'mujoco.js')).href, workers: +workers})
await e.ready
for (const n of robots.split(',')) for (const seed of list.split(',')) {
  const t = performance.now(), json = JSON.parse(fs.readFileSync(path.join(here, '../../skills/itwalks/robots', n + '.json'))), {gait, result: x} = await e.practise(json, {seed: +seed})
  const hot = Math.max(...Object.values(x.load)), s = (performance.now() - t) / 1000
  console.log(`${n.padEnd(8)} seed ${seed}  ${x.speed.toFixed(2)} m/s  ${x.disturbed.walked}/100  hottest ${(hot * 100).toFixed(0)}%  shove ${x.shove}  ${x.verdict}  ${gait.idea}  score ${gait.score}  ${gait.evals} walks in ${gait.seconds} s, all ${s.toFixed(0)} s ${x.problems.join(' ')}`)
  rows.push({robot: n, seed: +seed, speed: x.speed, walked: x.disturbed.walked, hottest: hot, shove: x.shove, verdict: x.verdict, idea: gait.idea, score: gait.score, gait})
  if (file) fs.writeFileSync(file, JSON.stringify(rows))
}
e.close()
