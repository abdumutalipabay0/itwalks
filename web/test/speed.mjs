// How fast is it here?   ITWALKS_MUJOCO=path/to/package node web/test/speed.mjs [robot...]
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {createEngine} from '../engine.js'

const here = path.dirname(fileURLToPath(import.meta.url)), ref = JSON.parse(fs.readFileSync(path.join(here, 'reference.json')))
if (!process.env.ITWALKS_MUJOCO) { console.log('set ITWALKS_MUJOCO to the unpacked @mujoco/mujoco package'); process.exit() }
const e = createEngine({mujocoUrl: pathToFileURL(path.resolve(process.env.ITWALKS_MUJOCO, 'mujoco.js')).href, workers: 0})
await e.ready
for (const n of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(ref.robots)) {
  const r = await e.robot(JSON.parse(fs.readFileSync(path.join(here, '../../skills/itwalks/robots', n + '.json')))), run = e.pool.local, {gait: g} = ref.robots[n], out = [n.padEnd(8)]
  const gait = Float64Array.from([g.freq, ...g.off.flatMap((_, j) => [g.off[j], g.sin[j], g.cos[j], g.sin2[j], g.cos2[j], ...g.fb[j]])])
  run.add(r.id, r.kit())
  for (const model of ['tight', 'loose']) {
    run.walk(r.id, {gait, seconds: 4, model})
    const t = performance.now()
    let k = 0
    while (performance.now() - t < 1500) { run.walk(r.id, {gait, seconds: 4, model}); k++ }
    const ms = (performance.now() - t) / k
    out.push(`${model}: ${(1000 / ms).toFixed(0)} walks of 4 s per second (${(ms * 1000 / 800).toFixed(1)} us per physics step)`)
  }
  console.log(out.join('  '))
}
e.close()
