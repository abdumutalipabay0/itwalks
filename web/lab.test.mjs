/* Sliders and links of the page.  node --test web/lab.test.mjs     (ITWALKS_MUJOCO=path/to/package also builds every slider setting)  (MIT) */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import zlib from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {createEngine, SERVOS} from './engine.js'
import {derive, neutral, pairChoices, countServos, pretty, stronger, legPairs} from './body.js'
import {fromHash, toHash, limits} from './share.js'
import {START} from './start.js'

const all = Object.entries(START), link = o => '#walk=z' + zlib.deflateRawSync(Buffer.from(typeof o === 'string' ? o : JSON.stringify(o))).toString('base64url')

test('neutral sliders change nothing, and nothing changes the original', () => {
  for (const [name, {robot}] of all) {
    const was = JSON.stringify(robot), p = neutral(robot)
    assert.equal(JSON.stringify(derive(robot, p)), was, name)
    derive(robot, {...p, leg: 1.3, size: .8, load: 2, color: '#000000'})
    assert.equal(JSON.stringify(robot), was, name)
    assert.deepEqual(JSON.parse(pretty(robot)), robot, name)
  }
})

test('legs: the right number, each with its own name', () => {
  assert.deepEqual(pairChoices(START.dog.robot), [2, 3, 4]); assert.deepEqual(pairChoices(START.spider.robot), [2, 3, 4, 5])
  assert.deepEqual(pairChoices(START.biped.robot), []); assert.deepEqual(pairChoices(START.lizard.robot), [])
  for (const [name, {robot}] of all) for (const n of pairChoices(robot)) {
    const r = derive(robot, {...neutral(robot), pairs: n}), names = r.limbs.map(l => l.name)
    assert.equal(legPairs(r).length, n, name); assert.equal(countServos(r), n * 6, name); assert.equal(new Set(names).size, names.length, name)
  }
})

test('every slider setting gives a robot the engine can build', {skip: !process.env.ITWALKS_MUJOCO}, async () => {
  const e = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: 0})
  await e.ready
  for (const [name, {robot}] of all) for (const pairs of [undefined, ...pairChoices(robot)]) for (const leg of [.6, 1.6]) for (const size of [.6, 1.8]) for (const [load, servo] of [[.4, 'SG90'], [3, 'STS3215-12V']]) {
    const p = {...neutral(robot), leg, size, load, servo, ...pairs && {pairs}}, f = await e.build(derive(robot, p)), what = `${name} ${JSON.stringify(p)}`
    assert.ok(f.mass > .05 && f.mass < 20, what); assert.equal(f.joints, countServos(derive(robot, p)), what); assert.ok(f.feet.length >= 2, what + ' feet ' + f.feet.length)
  }
  e.close()
})

test('a stronger servo is stronger, up to the strongest', () => {
  assert.equal(stronger('SG90'), 'MG996R'); assert.equal(stronger('MG996R'), 'DS3218'); assert.equal(stronger('STS3215-12V'), null); assert.equal(stronger('mine'), null)
  for (const s of Object.keys(SERVOS)) { const n = stronger(s); if (n) assert.ok(SERVOS[n].torque > SERVOS[s].torque) }
})

test('a link brings back the robot and its walk', async () => {
  for (const [name, {robot, gait}] of all) {
    const h = await toHash(robot, gait), o = await fromHash(h), nu = gait.off.length, g = o.gait(nu)
    assert.deepEqual(o.robot, robot, name); assert.ok(h.length < 3000, `${name}: ${h.length} letters`)
    for (const k of ['off', 'sin', 'cos', 'sin2', 'cos2']) g[k].forEach((v, j) => assert.ok(Math.abs(v - gait[k][j]) < 6e-5))
    assert.deepEqual(g.fb.map(r => r.length), gait.fb.map(r => r.length)); assert.throws(() => o.gait(nu + 1), /damaged/)
    if (gait.drive && (gait.drive.back || gait.drive.side || gait.drive.turn)) assert.ok(g.drive.waves.length === 3 && g.drive.waves.every(a => a.length === 5 && a.every(b => b.length === nu))); else assert.ok(!g.drive)
  }
  assert.equal((await fromHash(await toHash(START.dog.robot, null))).gait(12), null)
  assert.equal(await fromHash(''), null); assert.equal(await fromHash('#about'), null)
})

test('a bad link is refused with a plain message', async () => {
  const dog = f => { const r = structuredClone(START.dog.robot); f(r); return link({v: 1, r}) }
  for (const h of ['#walk', '#walk=z', '#walk=zAAAA', '#walk=<b>', '#walk=j' + 'A'.repeat(40000), link(' '.repeat(5e6)), link([]), link('null'), link({v: 2, r: {}}), link({v: 1, r: 5}),
    dog(r => { r.name = 'x\n#include <y>' }), dog(r => { r.name = '<img src=x>' }), dog(r => { r.limbs[0].name = 'a*/' }), dog(r => { r.body[0].size = [1, 2, '3'] }), dog(r => { r.body[0].mass = 1e9 }), dog(r => { r.servo = 'evil' }),
    dog(r => { r.servo = {torque: 1, speed: 1, mass: .01, bus: 'constructor'} }), dog(r => { r.limbs = Array(30).fill(r.limbs[0]) }), dog(r => { r.about = 'a'.repeat(300) })]) await assert.rejects(fromHash(h), {name: 'Problem'}, h.slice(0, 60))
  const {robot} = await fromHash(link('{"v":1,"r":{"__proto__":{"a":1},"constructor":2,"extra":3,"body":[{"shape":"box","onload":1}],"limbs":[]}}'))
  assert.deepEqual(Object.keys(robot), ['body', 'limbs']); assert.deepEqual(robot.body, [{shape: 'box'}]); assert.equal(robot.a, undefined)
  assert.throws(() => limits({limbs: [{mirror: true, links: Array(12).fill({})}, {mirror: true, links: Array(12).fill({})}]}), /48 servos/)
})
