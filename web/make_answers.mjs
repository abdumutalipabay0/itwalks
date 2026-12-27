/* What the calculator knows about the printed dog before anything is loaded, computed again: its weight (KG in printed.js), the first answer (FIRST in ask.js), the race on its button (EXAMPLE in race.js).  (MIT)
     ITWALKS_MUJOCO=path/to/package node web/make_answers.mjs      after home/make/build.mjs has run with another dog; three minutes. Then web/make_pictures.mjs, and node --test web/lab.test.mjs says whether all fits. */
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createEngine, withServo} from './engine.js'
import {measure} from './body.js'
import {DOGS, robotOf, weights} from './printed.js'
import {answer, entry, typical} from './race.js'
import {raceToHash} from './share.js'

const at = f => new URL(f, import.meta.url), change = (f, was, now) => { const s = fs.readFileSync(at(f), 'utf8'); if (!was.test(s)) throw new Error(`${f} has no ${was}`); fs.writeFileSync(at(f), s.replace(was, () => now)); console.log('written:', f) }
const kg = await weights(async n => JSON.parse(fs.readFileSync(at(`home/model/${n}.json`), 'utf8')))
change('printed.js', /export const KG = \{[^}]*\}/, `export const KG = {${DOGS.map(n => `${n}: ${kg[n]}`).join(', ')}}`)
const engine = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: 4}); await engine.ready

const big = robotOf('DS3235'), first = (await engine.sized(withServo(big, 'DS3235'), {mass: kg.DS3235})).robot
change('ask.js', /export const FIRST = .*/, 'export const FIRST = ' + JSON.stringify({ask: {servo: 'DS3235', total: kg.DS3235, leg: +measure(big).leg.toFixed(4)}, res: await engine.limits(first), quick: await engine.quickPower(first)}))

// the small dog on the three servos that people own. Learning is a search: of two tries the one where the cheapest servo does it
const list = ['MG996R', 'DS3218', 'DS3235'], {robot} = await engine.sized(withServo(robotOf('MG996R'), 'MG996R'), {mass: kg.MG996R}); let best = null
for (const seed of [1, 2]) {
  const rows = await engine.compare(robot, list, {seed}), entries = rows.map((r, i) => entry(r, list[i])), far = Math.max(...entries.map(e => typical(e.distances))), need = Math.min(1, Math.floor(6 * far) / 10), {pick, why} = answer('dog', entries, need); console.log(seed, why)
  if (pick >= 0 && (!best || pick < best.pick)) best = {pick, hash: await raceToHash({robot, need, entries})}
}
engine.close(); if (!best) throw new Error('none of these servos moves the small dog')
change('race.js', /export const EXAMPLE = '[^']*'/, `export const EXAMPLE = '${best.hash}'`)
