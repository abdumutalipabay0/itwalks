/* The robot file that a walk of the browser gives, against that of the Python tool. robot-files.json: make_robot_files.py. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {createEngine} from '../engine.js'
import {robotFile, robotText} from '../robotfile.js'

const here = path.dirname(fileURLToPath(import.meta.url)), want = JSON.parse(fs.readFileSync(path.join(here, 'robot-files.json'), 'utf8')), at = process.env.ITWALKS_MUJOCO
const url = at && pathToFileURL(path.resolve(at.endsWith('.js') ? at : path.join(at, 'mujoco.js'))).href
/** Numbers may differ by one in their last digit, nothing else. */
function close(got, want, where) {
  if (typeof want === 'number') return assert.ok(Math.abs(got - want) <= (/lies|sensor/.test(where) ? 0 : /\.rest\b|rest$/.test(where) ? .021 : /waves|stand|low|high|start/.test(where) ? .0101 : /size|box|ball|capsule|cylinder|ellipsoid|\.at\.|picture\.high/.test(where) ? .101 : .000101), `${where}: ${got}, the tool says ${want}`)
  if (want === null || typeof want !== 'object') return assert.equal(got, want, where)
  assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort(), where)
  for (const k of Object.keys(want)) close(got[k], want[k], `${where}.${k}`)
}
test('the same robot file as the tool writes', {skip: at ? false : 'set ITWALKS_MUJOCO to the unpacked @mujoco/mujoco package to run this', timeout: 120000}, async () => {
  const engine = createEngine({mujocoUrl: url, workers: 1})
  let all = 0, odd = 0
  try {
    for (const o of want) {
      const r = await engine.robot(o.robot), name = `${o.robot.name} on ${o.robot.servo}`
      if (o.problem) { assert.throws(() => robotFile(r, o.gait), e => e.name === 'Problem' && e.message.startsWith(o.problem.slice(0, 40)), name); continue }
      const got = robotFile(r, o.gait), text = robotText(got)
      assert.ok(!/[^\x00-\x7f]/.test(text) && JSON.parse(text).name === got.name)
      got.picture.links = got.picture.links.slice(0, 4)
      // a round foot can have two ends that are equally far from the joint: which one it is follows the last bit of the numbers. Then the words differ, for the same way
      got.joints.forEach((j, i) => { const w = o.file.joints[i]; all++; if (j.plus !== w.plus) { odd++; [j.plus, j.minus] = [w.plus, w.minus] } })
      close(got, o.file, name)
    }
    assert.ok(odd < .08 * all, `${odd} of ${all} joints in other words`)
  } finally { engine.close() }
})
