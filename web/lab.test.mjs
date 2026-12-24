/* Sliders and links of the page.  node --test web/lab.test.mjs     (ITWALKS_MUJOCO=path/to/package also builds every slider setting)  (MIT) */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import zlib from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {createEngine, SERVOS, Walker, withServo} from './engine.js'
import {derive, neutral, carry, pairChoices, countServos, pretty, stronger, legPairs} from './body.js'
import {fromHash, toHash, limits, raceToHash, raceFromHash} from './share.js'
import {answer, judged, passes, holding, jointName, pickServos, lifted, ownServo, typical, unlucky, servoName, EXAMPLE} from './race.js'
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
  assert.equal(stronger('SG90'), 'MG92B'); assert.equal(stronger('MG996R'), 'DS3218'); assert.equal(stronger('STS3215-12V'), null); assert.equal(stronger('mine'), null)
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

// ---- which servos do I need

const gait = START.dog.gait, racer = (servo, mass, m, more = {}) => ({servo, mass, cooks: false, gait, distances: Array.from({length: 20}, (_, i) => m * (.9 + .01 * i)), result: {verdict: 'WALKS', load: {a: .2}, problems: [], power: {walking: 3}}, ...more})
const weak = (servo, mass, cooks = false) => ({servo, mass, cooks, gait: null, result: null, distances: []}), say = a => [a.head, a.why.replaceAll('\u00a0', ' ')]
const field = [weak('MG90S', .9), racer('MG996R', 1.39, 2.2), racer('DS3218', 1.45, 4)]

test('the answer names the lightest one that does the job, and why', () => {
  assert.deepEqual(say(answer('dog', field, 1)), ['Take MG996R', 'MG90S cannot hold this dog up. MG996R walks 2.2 m in 10 s and stays cool.'])
  assert.deepEqual(say(answer('dog', field, 3)), ['Take DS3218', 'MG90S cannot hold this dog up. MG996R only walks 2.2 m in 10 s. DS3218 walks 4.0 m in 10 s and stays cool.'])
  assert.equal(answer('dog', field, 9).pick, -1); assert.deepEqual(say(answer('dog', [weak('SG90', 1, true)], 1)), ['SG90 does not do the job', 'SG90 would overheat just holding this dog up.'])
  assert.equal(answer('dog', [field[2], field[1]], 1).pick, 1, 'the order on the track does not matter')
  assert.equal(judged(racer('MG996R', 1, 3, {result: {verdict: 'WALKS, WITH PROBLEMS', load: {a: .1, b: .4}}}), 1).code, 'hot'); assert.equal(judged(racer('MG996R', 1, 3, {result: {verdict: 'DOES NOT WALK', load: {a: .1}}}), 1).code, 'stuck')
  const falls = racer('MG996R', 1, 3, {distances: [...Array(8).fill(3), 0, 0, 0]})
  assert.equal(judged(falls, 1).code, 'shaky'); assert.equal(unlucky(falls.distances), 0); assert.equal(typical(falls.distances), 3)
})

test('if nobody makes it: the longest distance that still passes, and which joint gives way', () => {
  for (const e of field) { const m = passes(e); if (m) { assert.ok(judged(e, m).pass); assert.ok(!judged(e, m + .1).pass) } else assert.ok(!judged(e, .1).pass) }
  assert.equal(passes(field[0]), 0); assert.ok(passes(field[1]) > 1.9 && passes(field[1]) < 2.2); assert.equal(passes(racer('MG996R', 1, 3, {result: {verdict: 'WALKS', load: {a: .45}}})), 0, 'a shorter way does not cool a servo')
  const s = {stands: false, level: 'no', load: .9, joint: 'hind2_L', held_grip: 1, held_no_grip: 0}
  assert.deepEqual(holding(s), {ok: false, level: 'no', share: .9, joint: 'hind2_L', cooks: false, slips: true}); assert.equal(holding({...s, held_no_grip: 1}).cooks, true); assert.equal(holding({...s, held_grip: 0}).slips, false)
  assert.equal(jointName('hind2_L'), 'left hind, joint 3'); assert.equal(jointName('tail0'), 'tail, joint 1'); assert.equal(jointName('odd'), 'odd')
})

test('the example on the first page is a race of the dog that is there', async () => {
  const got = await raceFromHash(EXAMPLE), E = got.entries(countServos(START.dog.robot))
  assert.deepEqual(got.robot, START.dog.robot); assert.ok(E.length >= 3 && E.every(e => typeof e.servo === 'string')); assert.ok(answer('dog', E, got.need).pick >= 0); assert.ok(EXAMPLE.length < 6000)
})

test('what the example says is what its robots do', {skip: !process.env.ITWALKS_MUJOCO}, async () => {
  const e = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: 0}), got = await raceFromHash(EXAMPLE), E = got.entries(12), {pick} = answer('dog', E, got.need)
  await e.ready
  for (const [i, x] of E.entries()) {
    const r = withServo(got.robot, x.servo), h = holding(await e.canStand(r)), w = new Walker(e.mj, await e.live(r, x.gait || E[pick].gait)), mass = (await e.build(r)).mass
    for (let k = 0; k < 500; k++) w.step()
    assert.ok(Math.abs(mass - x.mass) < 1e-3, `${x.servo} weighs ${mass}`); assert.equal(h.ok, !!x.gait, x.servo)
    if (x.gait) assert.ok(!w.down && Math.abs(w.qpos[0] / typical(x.distances) - 1) < .25, `${x.servo} walks ${w.qpos[0]}, typically ${typical(x.distances)}`); else assert.ok(w.qpos[0] < got.need, x.servo)
    w.delete()
  }
  e.close()
})

test('servos to try, and a servo of my own', () => {
  const h = o => Object.fromEntries(Object.keys(SERVOS).map(k => [k, {ok: k in o, level: o[k] || 'no', share: .2}])), weak = {MG92B: 'problem'}, good = {MG996R: 'ok', DS3218: 'ok', DS3235: 'ok'}
  assert.deepEqual(pickServos('MG996R', h({...weak, ...good})), ['MG90S', 'MG996R', 'DS3218'], 'a dog'); assert.deepEqual(pickServos('MG996R', h({SG90: 'ok', MG90S: 'ok', MG92B: 'ok', ...good})), ['SG90', 'MG92B', 'MG996R'], 'a small robot')
  assert.deepEqual(pickServos(null, h({})), ['MG996R', 'DS3218', 'DS3235'], 'nobody can hold it: the strongest'); assert.deepEqual(pickServos(null, h({DS3235: 'ok'})), ['DS3218', 'DS3235'])
  for (const own of [...Object.keys(SERVOS), {name: 'x', torque: 1, speed: 5, mass: .05}, null]) for (const o of [{}, weak, good, {DS3235: 'ok'}, {SG90: 'ok', MG90S: 'ok', MG92B: 'ok', ...good}]) { const p = pickServos(own, h(o)); assert.ok(p.length > 1 && p.length <= 4 && new Set(p.map(servoName)).size === p.length); if (own) assert.ok(p.some(x => servoName(x) === servoName(own)), JSON.stringify(own)) }
  assert.ok(Math.abs(lifted(1000, 10) - .980665) < 1e-9); const o = ownServo({kgcm: 9.4, sec: .17, grams: 55})
  assert.ok(Math.abs(o.torque - .9218) < 1e-3 && Math.abs(o.speed - 6.16) < .01 && o.mass === .055)
  assert.equal(carry(START.dog.robot, 0), START.dog.robot); assert.equal(carry(START.dog.robot, .3).body.at(-1).mass, .3); assert.equal(START.dog.robot.body.length, 3)
})

test('a link brings back the whole race, and a bad one is refused', async () => {
  const own = ownServo({kgcm: 12, sec: .2, grams: 50}), entries = [weak('MG90S', .886, true), racer('MG996R', 1.39, 2.2), racer(own, 1.4, 3)], h = await raceToHash({robot: START.dog.robot, need: 1.2, entries}), got = await raceFromHash(h), back = got.entries(12)
  assert.ok(h.length < 5000, h.length + ' letters'); assert.equal(got.need, 1.2); assert.deepEqual(got.robot, START.dog.robot); assert.deepEqual(back.map(e => e.servo), entries.map(e => e.servo)); assert.equal(back[0].cooks, true)
  assert.deepEqual(answer('dog', back, 1), answer('dog', entries, 1)); assert.ok(back[1].distances.every((d, i) => Math.abs(d - entries[1].distances[i]) < .006)); assert.throws(() => got.entries(13), /damaged/)
  assert.equal(await raceFromHash('#walk=zAAAA'), null); assert.equal(await fromHash(h), null)
  const raw = JSON.parse(zlib.inflateRawSync(Buffer.from(h.slice(7), 'base64url'))), bad = f => { const o = structuredClone(raw); f(o); return '#race=z' + zlib.deflateRawSync(JSON.stringify(o)).toString('base64url') }
  for (const x of ['#race', '#race=zAAAA', bad(o => { o.e = [] }), bad(o => { o.e = Array(5).fill(o.e[0]) }), bad(o => { o.n = 'x' }), bad(o => { o.e[0].s = 'evil' }), bad(o => { o.e[2].s.name = '<img src=x>' }), bad(o => { o.r.name = 'x\ny' }), bad(o => { o.e = {length: 1} })]) await assert.rejects(raceFromHash(x), {name: 'Problem'}, x.slice(0, 40))
  for (const f of [o => { o.e[1].m = -1 }, o => { o.e[1].d = Array(500).fill(1) }, o => { o.e[1].d[0] = 1e9 }, o => { o.e[1].w = 7 }, o => { o.e[1].g.w[0] = 'a' }, o => { o.e[1].p = 1e9 }]) { const r = await raceFromHash(bad(f)); assert.throws(() => r.entries(12), {name: 'Problem'}) }
})
