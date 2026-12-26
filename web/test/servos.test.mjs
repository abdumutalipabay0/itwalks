/* The servo table, the search field and the two torques.  (MIT)
     node --test web/test/servos.test.mjs            with ITWALKS_MUJOCO=path/to/package also the motor itself */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {SERVOS, Walker, createEngine, findServo, moves, servo, withServo} from '../engine.js'

const here = path.dirname(fileURLToPath(import.meta.url)), read = f => fs.readFileSync(path.join(here, f), 'utf8'), near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`)
const wasm = process.env.ITWALKS_MUJOCO, skip = wasm ? false : 'set ITWALKS_MUJOCO to the folder of the npm package @mujoco/mujoco'

test('one source: engine.js and the copy for the page say what servos.json says', () => {
  const raw = read('../../skills/itwalks/references/servos.json'), {servos} = JSON.parse(raw)
  assert.equal(read('../servos.json'), raw, 'run python web/make_servos.py')
  assert.deepEqual(servos.map(s => s.name), Object.keys(SERVOS))
  for (const s of servos) {
    const t = SERVOS[s.name]
    assert.deepEqual([t.torque, t.lift, t.speed, t.mass, t.volts, t.amps ?? null, t.idle, t.rated, t.basis, t.copies, t.tests, t.class, t.also, t.bus], [s.torque, s.lift, s.speed, s.mass, s.volts, s.stall_amps, s.idle, s.rated, s.basis, s.copies, s.tests?.map(x => [x.torque, x.who]), s.class, s.also, s.bus], s.name)
    t.size.forEach((v, i) => near(v * 1000, s.size[i], 1e-6))
  }
})

test('the search field', () => {
  for (const [text, name] of [['mg995', 'MG995'], ['MG 996 R', 'MG996R'], ['12x TowerPro mg-996r', 'MG996R'], ['XL430', 'XL430-W250'], ['ds3225 25kg', 'DS3225'], ['DS3225SG', 'DS3225SG'], ['JX PDI-6221MG', 'PDI-6221MG'], ['STS3215 12V', 'STS3215-12V']]) {
    const [hit] = findServo(text)
    assert.deepEqual([hit.name, hit.servo, hit.why], [name, name, 'name'], text)
  }
  for (const text of ['20kg', '20 kg cm', '20kg/cm', '20kgcm', '20,0 kg.cm', '1.961 Nm', '20']) {
    const hits = findServo(text), own = hits.at(-1).servo
    assert.deepEqual([hits.map(h => h.why), hits[0].name], [['below', 'below', 'below', 'number'], 'DS3225'], text)
    near(servo(own).torque, 1.961, 1e-3); assert.equal(own.name, '20 kg cm servo'); assert.equal(own.basis, 'listed')
  }
  assert.deepEqual(findServo('it lifted 600 g at 10 cm').map(h => [h.why, h.servo.torque, h.servo.basis]), [['test', .5886, 'yours']])
  near(servo(findServo('mg996r 600 g at 10 cm')[0].servo).torque, .5886)
  for (const text of ['', '?', 'SG9000', '0 kg', 'banana', 'x']) assert.deepEqual(findServo(text), [], text)
  assert.throws(() => findServo('MG996R 60 kg at 10 cm'), {name: 'Problem', message: /hard to believe/})
})

test('two torques: it moves with one, heat and current count against the other', {skip, timeout: 60000}, async () => {
  const engine = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(wasm), 'mujoco.js')).href, workers: 1}), dog = JSON.parse(read('../../skills/itwalks/robots/dog.json')), x = SERVOS['XL430-W250']
  try {
    await engine.ready
    const r = await engine.robot(withServo(dog, 'xl430')), weak = {...servo('XL430'), torque: x.lift, name: 'weak'}
    assert.deepEqual([r.stall[0], r.full[0]], [x.lift, x.torque]); near(r.model.actuator_forcerange[1], x.lift)
    const [a, b] = await Promise.all([engine.canStand(withServo(dog, 'XL430')), engine.canStand(withServo(dog, weak))])
    assert.deepEqual([a.held_grip, a.held_no_grip_weak], [b.held_grip, b.held_no_grip_weak]); near(a.load / b.load, x.lift / x.torque, .05)      // moves the same, stays cooler
    await assert.rejects(engine.sketch(withServo(dog, 'LX-16A'), {fb: [[0]]}), {name: 'Problem', message: /no Arduino sketch/})
    const live = await engine.live(withServo(dog, 'XL430'), {...Object.fromEntries(['off', 'sin', 'cos', 'sin2', 'cos2'].map(k => [k, Array(12).fill(0)])), fb: Array(12).fill(Array(6).fill(0)), freq: 1})
    assert.deepEqual([live.stall[0], live.full[0]], [x.lift, x.torque])
    const old = new Walker(engine.mj, {...live, full: undefined}), now = new Walker(engine.mj, live)      // a link made before there were two torques still runs
    for (let i = 0; i < 25; i++) { old.step(); now.step() }
    assert.ok(old.amps > now.amps && now.amps > 0)
    old.delete(); now.delete()
  } finally { engine.close() }
  near(moves(servo({name: 'XL430', test: '485 g at 10 cm'})), .4758, 1e-3)
})
