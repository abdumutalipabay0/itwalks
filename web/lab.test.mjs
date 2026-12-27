/* Sliders and links of the page.  node --test web/lab.test.mjs     (ITWALKS_MUJOCO=path/to/package also builds every slider setting)  (MIT) */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import zlib from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {createEngine, SERVOS, Walker, withServo, servo, moves} from './engine.js'
import {derive, neutral, carry, pairChoices, countServos, pretty, stronger, legPairs, measure, sprawls, spread, feetAt, planted, fitted} from './body.js'
import {fromHash, toHash, limits, raceToHash, raceFromHash} from './share.js'
import {answer, judged, passes, holding, jointName, pickServos, lifted, ownServo, typical, unlucky, servoName, EXAMPLE} from './race.js'
import {START} from './start.js'
import {DOGS, KG, clothe, dogFor, fits, partsOf, robotOf, sketch, weights} from './printed.js'
import {MODEL, SIZE} from './home/dog.js'
import fs from 'node:fs'
import * as Ask from './ask.js'
import {steps} from './chart.js'
import {resting} from './show.js'
import {setPower, findSupply, powerCheck, underLoad, voltsLimit} from './power.js'

setPower(JSON.parse(fs.readFileSync(new URL('power.json', import.meta.url), 'utf8')))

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
  assert.deepEqual(['SG90', 'S3003', 'MG996R', 'STS3215-12V', 'STS3250', 'mine'].map(stronger), ['MG92B', 'MG995', 'DS3218', 'STS3250', null, null], 'the same kind and size, and one that people know')
  for (const s of Object.keys(SERVOS)) { const n = stronger(s); if (n) assert.ok(moves(SERVOS[n]) > 1.4 * moves(SERVOS[s])) }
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
  const got = await raceFromHash(EXAMPLE), dog = robotOf('MG996R'), E = got.entries(countServos(dog)), light = r => ({...r, body: r.body.map(b => ({...b, mass: 0}))})
  assert.deepEqual(light(got.robot), light(dog), 'the printed dog has changed: run web/make_answers.mjs'); assert.ok(E.length >= 3 && E.every(e => typeof e.servo === 'string')); assert.ok(answer('dog', E, got.need).pick >= 0); assert.ok(EXAMPLE.length < 6000)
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

// ---- will these servos carry it?

const mg = Ask.takeServo('mg996r'), ids = [...Ask.BODIES.map(b => b.id), 'sesame', 'spotmicro']

test('the page fetches the physics that the engine asks for', () => {
  const html = fs.readFileSync(new URL('lab.html', import.meta.url), 'utf8'), url = fs.readFileSync(new URL('engine.js', import.meta.url), 'utf8').match(/MUJOCO_JS = '([^']+)'/)[1]
  for (const u of [url, url.replace(/mujoco\.js$/, 'mujoco.wasm')]) assert.ok(html.includes(`href="${u}"`), `lab.html preloads another version than ${u}: then everybody loads it twice`)
})

test('the printed dog: its joints, its weight, its parts, and which one fits the servos', async () => {
  assert.deepEqual(['MG995', 'MG996R', 'HS-645MG', 'DS3218', 'DS3225', 'DS3235'].map(dogFor), ['MG996R', 'MG996R', 'MG996R', 'DS3235', 'DS3235', 'DS3235']); assert.equal(dogFor(Ask.takeServo('10kg').ref), 'MG996R'); assert.equal(dogFor(Ask.takeServo('25kg').ref), 'DS3235')
  const was = {...KG}; await weights(async n => JSON.parse(fs.readFileSync(new URL(`home/model/${n}.json`, import.meta.url), 'utf8'))); assert.deepEqual(KG, was, 'the dog weighs something else now: run web/make_answers.mjs')
  for (const n of DOGS) {
    const r = robotOf(n), S = SIZE[n], f = fits(r), parts = partsOf(f); assert.equal(robotOf(n), r); assert.ok(Math.abs(measure(r).leg * 1000 - S.thigh - S.shin) < .1); assert.equal(f.name, n); assert.ok(parts.length > 20 && parts.every(p => MODEL.dogs[n].meshes[p.mesh.split('/')[1]] && p.L.every(Number.isFinite)), n); assert.deepEqual([...new Set(parts.map(p => p.b))].sort((a, b) => a - b), Array.from({length: 13}, (_, i) => i + 1), 'every body has a part')
    assert.deepEqual(limits(r), undefined)
  }
  assert.ok(fits(START.dog.robot), 'the dog of the tool wears the same parts'); for (const b of Ask.BODIES.slice(1)) assert.equal(fits(b.robot), null, b.id); assert.equal(fits(derive(robotOf('DS3235'), {...neutral(robotOf('DS3235')), pairs: 3})), null)
})

test('the printed dog before the physics is there: as the engine builds it', {skip: !process.env.ITWALKS_MUJOCO}, async () => {
  const e = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: 0}); await e.ready
  for (const n of DOGS) { const r = robotOf(n), f = await e.build(r), s = sketch(r, f.mass); assert.deepEqual(s.names, f.names); assert.equal(s.servos, f.servos); assert.deepEqual(f.overlaps, []); assert.ok(f.notes.every(t => /closer to the hips/.test(t)), f.notes.join()); const near = f.eased ? .02 : 2e-3; for (const k of ['height', 'size', 'mass']) assert.ok(Math.abs(s[k] - f[k]) < near, `${n} ${k} ${s[k]} ${f[k]}`); f.bodies.xpos.forEach((v, i) => assert.ok(Math.abs(v - s.bodies.xpos[i]) < near)); assert.deepEqual(s.feet.map(x => [x.b, x.name]), f.feet.map(x => [x.b, x.name])) }
  e.close()
})

test('the clothes for the page of the board: every joint stays, the parts come along', () => {
  const n = 'MG996R', r = robotOf(n), at = a => a.map(v => v * 1000), leg = l => [1, -1].flatMap(s => [[0, at([l.at[0], s * l.at[1], 0])], [null, at([0, s * l.links[0].to[1], 0])], [null, at(l.links[1].to)]]), links = [{on: -1, shapes: []}]; for (const l of r.limbs) for (const [on, p] of leg(l)) links.push({on: on ?? links.length - 1, at: p, turned: [1, 0, 0, 0], turns: [], shapes: []})
  const ready = JSON.parse(fs.readFileSync(new URL('flash/robots/dog-mg996r.json', import.meta.url), 'utf8')), got = clothe({links, meshes: []}, ready, fits(r)); assert.deepEqual(got.links.map(l => [l.on, l.at]), links.map(l => [l.on, l.at])); assert.ok(got.links.every(l => l.shapes.length)); assert.equal(got.meshes.length, ready.picture.meshes.length)
  assert.ok(JSON.stringify(got).length < 1.2 * JSON.stringify(ready.picture).length, 'the board has little room')
})

test('yes, no, or only to stand', () => {
  const v = o => { const r = reading(o), {word, rest} = Ask.verdict(r); return `${word} ${rest}` }
  assert.equal(v({total: 1.39}), 'Yes. To walk, it may weigh up to 2.2 kg.'); assert.equal(v({total: 5, mass: 5}), 'No. At 5 kg this dog sinks.'); assert.equal(v({total: 2.4, mass: 2.4, load: .45}), 'Only to stand. To walk, it may weigh up to 2.2 kg.'); assert.equal(v({total: 2.4, mass: 2.4, load: .6}), 'No. It stands, but its servos overheat.')
  assert.equal(v({total: 1.39, supply: '4 AA'}), 'No. On 4 AA this dog goes down when it walks.'); assert.equal(v({total: 1.39, supply: '2S LiPo 2200 mAh'}), 'No. 8.4 V is too much for MG996R.'); assert.match(v({feet: 2, total: 1}), /^Yes, to stand\./)
  for (const supply of [undefined, '4 AA', '9 V block', '2S LiPo 2200 mAh through a 10 A buck', 'USB power bank']) for (const mass of [.9, 1.39, 2.4, 5]) for (const load of [.1, .6]) { const t = v({supply, mass, total: mass, load}); assert.ok(!/undefined|null|NaN|\bit walks\b(?<!when it walks)|  /.test(t), t); assert.match(t, /^(Yes|No|Only to stand)[.,] .+\.$/) }
})

test('the bodies of the front page are the robot files of the skill', () => {
  const file = n => JSON.parse(fs.readFileSync(new URL(`../skills/itwalks/robots/${n}.json`, import.meta.url), 'utf8')), same = {dog12: 'dog', hexapod18: 'hexapod'}
  for (const b of Ask.BODIES) assert.deepEqual(b.robot, file(same[b.id] || b.id), b.id)
  const by = id => Ask.BODIES.find(b => b.id === id).robot; assert.deepEqual(['spider12', 'spider8', 'spider'].map(id => +spread(by(id)).toFixed(4)), [.045, .045, .05], 'as real ones stand, see ask.js'); assert.deepEqual(Ask.BODIES.filter(b => b.legs === 4).map(b => [countServos(b.robot), b.robot.limbs.length]), [[12, 2], [8, 2]])
  assert.equal(new Set(ids).size, ids.length)
})

test('weights and lengths, as people write them', () => {
  for (const [t, v] of [['2', 2], ['2kg', 2], ['1,5 kg', 1.5], ['900 g', .9], ['900', .9], ['2 lb', .907], ['1.5-2.0 KG', 2], ['3,5Kg-4 Kg (max)', 4], ['500g to 700g', .7], ['', null], ['  ', null]]) { const k = Ask.readKg(t); assert.ok(v === null ? k === null : Math.abs(k - v) < 1e-3, `${t}: ${k}`) }
  for (const [t, v] of [['14', .14], ['14cm', .14], ['140 mm', .14], ['140', .14], ['5 in', .127], ['5"', .127], ['0.14 m', .14], ['8 + 12.2', .202], ['80mm + 122 mm', .202], ['2 x 7 cm', .14], ['13,13', .26], ['12,5', .125], ['7,25', .0725], ['3" + 4"', .1778], ['', null]]) { const k = Ask.readLeg(t); assert.ok(v === null ? k === null : Math.abs(k - v) < 1e-6, `${t}: ${k}`) }
  for (const t of ['heavy', '0', '-', '9999 kg']) assert.ok(Number.isNaN(Ask.readKg(t)), t)
  assert.ok(Number.isNaN(Ask.readLeg('long')))
})

test('a typed servo: the exact one, else your number, else the nearest name', () => {
  for (const t of ['9-gram servos', '9g servos', 'micro servo', '9g']) assert.equal(Ask.takeServo(t).name, 'SG90', t)
  assert.equal(Ask.takeServo('mg 996 r').name, 'MG996R'); assert.equal(Ask.takeServo('20kg').why, 'number'); assert.ok(Math.abs(Ask.takeServo('20 kg cm').ref.torque - 1.961) < .001)
  assert.deepEqual(Ask.takeServo('MG996R 600 g at 10 cm').ref, {name: 'MG996R', test: '600 g at 10 cm'}); assert.throws(() => Ask.takeServo('banana'), {name: 'Problem'}); assert.throws(() => Ask.takeServo(' '), {name: 'Problem'})
  for (const n of Object.keys(SERVOS)) for (const k of [1, .7, .5, .3]) { const s = servo(Ask.weaker(n, k)), full = servo(n); assert.ok(Math.abs(Math.min(s.lift ?? s.torque, s.torque) / Math.min(full.lift ?? full.torque, full.torque) - k) < .01, `${n} ${k}`); assert.equal(s.mass, full.mass) }
  assert.ok(Math.abs(servo(Ask.weaker(Ask.takeServo('20kg').ref, .5)).torque - .98) < .01); assert.match(Ask.servoLine('MG996R'), /measured on a similar one/); assert.match(Ask.servoLine('MG90S'), /measured/); assert.match(Ask.servoLine('MG92B'), /listed only/); assert.match(Ask.servoLine(Ask.takeServo('20kg').ref), /estimate/)
})

test('the short link goes there and back, for every body and servo', () => {
  for (const body of ids) for (const n of [...Object.keys(SERVOS), '20kg', '9.4kg']) for (const [strength, total, leg, supply] of [[1, null, null, ''], [.7, 2, .14, ''], [.5, null, .2, ''], [1, 1.35, null, '4 AA'], [1, null, null, '2S LiPo 2200 mAh 25C through a 10 A buck'], [1, 1, .1, 'two 18650, 5 V 3 A buck']]) {
    const h = Ask.askHash({body, servo: Ask.takeServo(n), strength, total, leg, supply}), q = Ask.readAsk(h, ids)
    const far = Ask.askHash({body, servo: Ask.takeServo(n), strength, total, leg, out: true, supply}), f = Ask.readAsk(far, ids); assert.deepEqual([f.leg, f.out, f.supply], [leg, !!leg, supply], far); assert.equal(Ask.askHash(f), far); assert.equal(q.out, false)
    assert.ok(q.servo, h); assert.equal(q.legs, null); assert.equal(Ask.askHash(q), h); assert.deepEqual([q.body, q.strength, q.total, q.leg, q.supply], [body, strength, total, leg, supply], h); assert.ok(!/\s/.test(h))
  }
  assert.equal(Ask.askHash({body: 'dog12', servo: mg, strength: 1, total: 2, leg: .14, supply: ''}), '#ask=dog12,MG996R,2kg,14cm'); assert.equal(Ask.askHash({body: 'dog12', servo: mg, strength: 1, supply: '4 AA'}), '#ask=dog12,MG996R,,,4+AA')
  for (const b of Ask.BODIES) for (const n of pairChoices(b.robot)) { const id = Ask.bodyName(b, n), q = Ask.readAsk(`#ask=${id},SG90,,,4+AA`, ids); assert.deepEqual([q.body, q.legs, q.supply], [b.id, legPairs(b.robot).length === n ? null : 2 * n, '4 AA'], id) }
  assert.deepEqual(['#ask=spider 4 legs,SG90', '#ask=Spider-4legs,SG90'].map(h => Ask.readAsk(h, ids)).map(q => [q.body, q.legs]), [['spider', 4], ['spider', 4]])
  assert.deepEqual(['#ask=biped-6servos,MG996R', '#ask=biped 6 servos', '#ask=dog 8 servos', '#ask=dog12 14 servos', '#ask=dog12', '#ask=spider-4legs-10servos'].map(h => Ask.readAsk(h, ids)).map(q => [q.body, q.legs, q.count]), [['biped', null, 6], ['biped', null, 6], ['dog8', null, null], ['dog12', null, 14], ['dog12', null, null], ['spider', 4, 10]])
  for (const n of [4, 6, 14]) { const q = Ask.readAsk(`#ask=${Ask.bodyName(Ask.BODIES.find(b => b.id === 'biped'), null, n)},MG996R`, ids); assert.deepEqual([q.body, q.count], ['biped', n]) }
  const half = Ask.forCount(QUICK, .5); assert.deepEqual([half.stall, half.regulator, half.walk[1]], [9.6, 7, 4.71]); assert.equal(Ask.forCount(QUICK, 1), QUICK)
})

test('a link written by hand, and a broken one', () => {
  const q = Ask.readAsk('#ask=Dog, mg996 , 14cm, 900g', ids); assert.deepEqual([q.body, q.servo.name, q.leg, q.total], ['dog12', 'MG996R', .14, .9]); assert.equal(Ask.readAsk('#ask=dog8', ids).servo, null); assert.equal(Ask.readAsk('#walk=z', ids), null); assert.equal(Ask.readAsk('', ids), null)
  assert.equal(Ask.readAsk('#ask=dog12,MG996R,,,4+AA', ids).supply, '4 AA'); assert.deepEqual((({leg, out, total}) => [leg, out, total])(Ask.readAsk('#ask=hexapod, 20kg, 12 cm out, 5kg', ids)), [.12, true, 5])
  for (const h of ['#ask', '#ask=', '#ask=cat', '#ask=dog12,banana', '#ask=dog12,MG996R@900%', '#ask=dog12,MG996R,7', '#ask=dog12,MG996R,0kg', '#ask=dog12,<img src=x>', '#ask=' + 'a'.repeat(400), '#ask=%E0%A4%A']) assert.throws(() => Ask.readAsk(h, ids), {name: 'Problem'}, h)
})

/** Made-up limits: 3.8 kg on good volts, half of that on half of the strength. */
const COPIES = [[1, 3.8, 2.2], [.7, 2.8, 1.4], [.5, 2, 1], [.3, 1.2, null]].map(([strength, holds, race]) => ({strength, holds, race}))

test('legs out to the side: what counts is how far out the feet stand, and only the angles change', () => {
  const by = id => Ask.BODIES.find(b => b.id === id).robot, drop = r => -r.limbs.find(l => l.mirror).links.slice(1).reduce((s, k) => s + k.to[2], 0)
  assert.deepEqual(Ask.BODIES.filter(b => sprawls(b.robot)).map(b => b.id), ['hexapod18', 'hexapod12', 'spider12', 'spider8', 'spider', 'crab', 'lizard'])
  for (const p of JSON.parse(fs.readFileSync(new URL('presets.json', import.meta.url), 'utf8')).presets) assert.equal(sprawls(p.robot), false, p.id)
  assert.deepEqual(['dog12', 'dog8', 'hexapod18'].map(id => measure(by(id))).map(m => [m.leg, m.all, m.out].map(v => +v.toFixed(3))), [[.186, .216, 0], [.186, .186, 0], [.19, .22, .085]], 'a dog has an upper and a lower leg; the piece that goes out to the side is not counted')
  for (const b of Ask.BODIES.filter(b => sprawls(b.robot))) {
    const r = b.robot, own = spread(r), was = JSON.stringify(r); assert.equal(feetAt(r, own), r)
    for (const k of [.2, .5, .8, 1.3, 1.6, 2.5]) { const q = feetAt(r, k * own), m = measure(q); assert.ok(Math.abs(spread(q) - k * own) < 3e-4, `${b.id} ${k}`); assert.ok(k > 1.4 || Math.abs(m.leg - measure(r).leg) < 3e-4, `${b.id} ${k}: as long as before`); assert.ok(drop(q) > .45 * drop(r), `${b.id} ${k}: off the floor`); assert.deepEqual(q.body, r.body); const back = feetAt(q, own); assert.ok(k > 1.4 || r.limbs[0].links.length < 3 || Math.abs(drop(back) - drop(r)) < 1e-3, `${b.id} ${k}: and back`) }
    assert.equal(JSON.stringify(r), was, 'the original stays'); const q = planted(r); assert.deepEqual({...q, limbs: 0}, {...r, limbs: 0}); assert.deepEqual(q.limbs.map(l => l.links.map(k => k.to)), r.limbs.map(l => l.links.map(k => k.to)))
  }
  // more legs for the spider: each still lifts straight up in its own direction
  for (const n of [2, 3, 4]) { const s = by('spider12'), q = derive(s, {...neutral(s), pairs: n}); assert.equal(countServos(q), 6 * n); for (const l of q.limbs) for (const k of l.links.slice(1)) assert.ok(Math.abs(k.axis[0] * k.to[0] + k.axis[1] * k.to[1]) < 2e-4, JSON.stringify(k)) }
  assert.equal(planted(by('dog12')), by('dog12')); assert.equal(feetAt(by('dog12'), .1), by('dog12'))
})

test('nobody gave a size: the body comes in the size of its servos', () => {
  const by = id => Ask.BODIES.find(b => b.id === id).robot, long = r => measure(r).leg
  for (const b of Ask.BODIES) assert.equal(fitted(b.robot, b.robot.servo), b.robot, b.id)
  const small = fitted(by('hexapod18'), 'MG90S'), big = fitted(by('spider12'), 'MG996R'); assert.equal(fitted(by('hexapod18'), 'SG90'), small, 'the same question, the same object'); assert.equal(fitted(by('dog12'), 'STS3215'), by('dog12')); assert.equal(fitted(by('dog12'), Ask.takeServo('20kg').ref), by('dog12'))
  assert.ok(Math.abs(spread(small) - .058) < .001); assert.ok(Math.abs(long(small) / long(by('hexapod18')) - .68) < .01); assert.ok(Math.abs(spread(big) - 1.5 * spread(by('spider12'))) < .001); assert.deepEqual([small.name, small.servo, countServos(small)], [by('hexapod18').name, by('hexapod18').servo, 18]); assert.ok(sprawls(small) && sprawls(big))
})

test('the feet stay where they are for the test of standing, and further out they carry less', {skip: !process.env.ITWALKS_MUJOCO}, async () => {
  const e = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: 0}); await e.ready
  const ask = async (id, name, out, mass) => { const r = planted((await e.sized(feetAt(withServo(Ask.BODIES.find(b => b.id === id).robot, Ask.takeServo(name).ref), out), {mass})).robot), f = await e.build(r), l = await e.limits(r, {legs: [measure(r).all]}); assert.equal(f.eased, 0, `${id} ${name} ${out}: the engine has moved its feet`); return l }
  // two robots of builders who measured this distance: a spider that could not get up and then could, with nothing changed but its feet, and one with eight servos
  const [far, near, legs] = [await ask('spider12', 'SG90', .125, .35), await ask('spider12', 'SG90', .085, .35), await ask('spider8', 'S3003', .127, .91)]      // nobody weighed the first one; .35 is what its twelve servos and a light body weigh
  assert.equal(far.level, 'sinks'); assert.notEqual(near.level, 'sinks'); assert.ok(near.max_kg.holds > 1.5 * far.max_kg.holds); assert.equal(legs.level, 'sinks')
  // the page draws its chart with the engine's own search
  const [holds, race] = await e.limit(await e.robot(planted(feetAt(withServo(Ask.BODIES.find(b => b.id === 'hexapod18').robot, 'MG996R'), .12))), 1, [], undefined, 0, 1); assert.ok(holds > race && race > .8 && holds < 3.5, `${holds} ${race}`); assert.equal(typeof e.jobs, 'number')
  e.close()
})

test('what one servo must lift, before somebody buys twelve', () => {
  const m = Ask.passMark(COPIES, 1.39, .775); assert.deepEqual([m.stand, m.walk].map(g => g > 100 && g < 800 && g % 10 === 0), [true, true]); assert.ok(m.walk > 1.5 * m.stand)
  for (const mass of [.5, 1.39, 2.1]) { const m = Ask.passMark(COPIES, mass, 1), k = m.walk / 1e4 * 9.81; assert.ok(Math.abs(Ask.holdsAt(COPIES, k, 'race') - mass) < .05, `${mass}: ${JSON.stringify(m)}`) }
  assert.equal(Ask.passMark(COPIES, 3, .775).walk, null); assert.equal(Ask.passMark(COPIES, 5, .775).stand, null); assert.equal(Ask.passMark([], 1, 1), null)
})

const chart = [{leg: .1, holds: 4, race: 3, bare: .8}, {leg: .2, holds: 2, race: 1.5, bare: .9}, {leg: .3, holds: 1.2, race: null, bare: 1}, {leg: .4, holds: null, race: null, bare: 1.1}]
test('the chart: zones and round steps', () => {
  assert.ok(Math.abs(Ask.between(chart, .15).holds - 3) < 1e-9)
  assert.equal(Ask.zone(chart, .1, 2), 'race'); assert.equal(Ask.zone(chart, .1, 3.5), 'doubtful'); assert.equal(Ask.zone(chart, .1, 5), 'sinks'); assert.equal(Ask.zone(chart, .3, 1.1), 'doubtful'); assert.equal(Ask.zone(chart, .4, 1.1), 'sinks'); assert.equal(Ask.zone([], .1, 1), null)
  assert.deepEqual(steps(0, 4, 4), [0, 1, 2, 3, 4]); assert.ok(steps(13, 35, 6).every(v => v % 5 === 0))
})

/** What the page knows about a robot. */
const QUICK = {volts: 4.8, stand: 2, walk: [4.1, 9.41], peak: [5.13, 11.12], stall: 19.2, regulator: 17, cells: 2}
function reading(o = {}) {
  const {supply, servo: name = 'MG996R', mass = 1.39, load = .26, ...more} = o, max = o.max === undefined ? {holds: 3.8, race: 2.2} : o.max, copies = max.holds ? COPIES : COPIES.map(c => ({...c, holds: null, race: null}))
  const res = {mass, load, max_kg: max, copies, level: !max.holds || mass > max.holds ? 'sinks' : !max.race || mass > max.race ? 'doubtful' : 'race'}, sup = supply ? findSupply(supply) : null, s = servo(name), check = sup && powerCheck(sup, s, 12, QUICK)
  return {body: Ask.BODIES[0], count: 12, servo: name, strength: 1, total: null, leg: null, mass, at: .22, feet: 4, load, max, check, quick: QUICK, sup, ...Ask.judge({...res, level: check ? undefined : res.level}, check), res, ...more}
}
const say_ = o => Ask.sentence(reading(o))

test('the sentence: honest about whose size it is, and never sure that it walks', () => {
  const plain = say_(); assert.equal(plain.head, '12 MG996R hold this dog up to about 3.8 kg, standing still.'); assert.match(plain.more, /For walking keep it under 2.2 kg/); assert.equal(plain.badge, 'Stands, worth a try'); assert.match(plain.ours, /Our size, not yours: 22 cm legs, 1.39 kg/)
  assert.match(say_({feet: 2}).more, /balance decides/); assert.equal(say_({feet: 2}).badge, 'Stands'); assert.match(say_({total: 1.5}).ours, /leg length is ours/); assert.match(say_({leg: .2}).ours, /weight is ours/); assert.equal(say_({total: 2, leg: .2}).ours, '')
  assert.equal(say_({total: 5, mass: 5}).head, 'At 5 kg this dog sinks.'); assert.match(say_({total: 2.4, mass: 2.4, load: .45}).head, /stands, but has little left/); assert.match(say_({total: 2.4, mass: 2.4, load: .6}).head, /its servos overheat/); assert.equal(say_({total: 2.4, mass: 2.4, load: .6}).badge, 'Stands, but overheats')
  const wide = o => say_({body: Ask.BODIES.find(b => b.id === 'hexapod18'), count: 18, out: true, at: .125, ...o}); assert.match(wide().ours, /^Our size, not yours: feet 12.5 cm out from the servos that lift them, 1.39 kg\.$/); assert.match(wide({total: 1.39}).ours, /^How far out the feet stand is ours/); assert.match(wide({total: 5, mass: 5, leg: .125}).more, /hold up to about 3.8 kg with its feet 12.5 cm out, standing still/)
  assert.match(wide({leg: .3, at: .3, load: .1, max: {holds: null, race: null}}).head, /^With its feet 30 cm out this hexapod does not get off the floor/); assert.match(say_({gets_up: false}).more, /cannot get up by itself/); assert.ok(!/get up/.test(say_({gets_up: null}).more + say_({gets_up: false, total: 5, mass: 5}).more))
  assert.equal(plain.honest, 'Of 40 simulated robots with this much strength left 37 learned to walk.'); assert.match(say_({total: 2.4, mass: 2.4, load: .45}).honest, /^Of 25 simulated robots with so little strength left 14 learned/); for (const o of [{feet: 2}, {total: 5, mass: 5}, {supply: '4 AA'}]) assert.match(say_(o).honest, /^Simulated in this pose\.$/)
  const stay = {body: Ask.BODIES.find(b => b.id === 'hexapod18'), out: true, at: .085}; assert.equal(say_(stay).honest, 'Of 22 simulated robots with this much strength left, whose feet stayed out, all learned to walk.'); assert.match(say_({...stay, total: 2.4, mass: 2.4, load: .45}).honest, /^Of 25 simulated/)
  const border = fs.readFileSync(new URL('engine.js', import.meta.url), 'utf8').match(/LIMITS = \{border: ([\d.]+)/)[1]; assert.match(fs.readFileSync(new URL('ask.js', import.meta.url), 'utf8'), new RegExp(`TRAINED = \\{border: ${border},`), 'another border needs another count'); const told = fs.readFileSync(new URL('../skills/itwalks/references/limits.md', import.meta.url), 'utf8'); assert.match(told, new RegExp(`${Ask.TRAINED.below.of} fresh robots at or below the border\\. ${Ask.TRAINED.below.of - Ask.TRAINED.below.walked} of them failed`)); assert.match(told, new RegExp(`${Ask.TRAINED.stay.of} robots whose feet stayed where they were\\. All`))
  const posts = o => say_({load: .01, max: {holds: 7.9, race: 7.8}, ...o}); for (const o of [{total: 1}, {total: 1, supply: '4 AA'}, {total: 1, supply: '2S LiPo 2200 mAh'}]) assert.ok(!/7\.[89]/.test(posts(o).more + posts(o).head + posts(o).brief), 'the weight that legs like posts can bear is no payload'); assert.match(posts({total: 1}).more, /legs stand like posts/); assert.match(posts({mass: .285, total: .285, feet: 2, load: 0, max: {holds: 61043, race: 35878}}).more, /legs stand like posts/, 'a foot right under the hip')
  assert.equal(say_({volts: 6}).head, '12 MG996R at 6 V hold this dog up to about 3.8 kg, standing still.'); assert.equal(say_({volts: 6}).brief, '12 MG996R hold about 3.8 kg'); assert.ok(!/ at 6 V/.test(say_({volts: 6, supply: '4 AA'}).more), 'with a supply its volts count')
  const five = (mass, share) => say_({mass, total: mass, volts: 6.8, five: Ask.atFive(reading({mass}).res, share)}).more; assert.match(five(3.4, .74), /On 5 V it sinks: then they hold about 2.9 kg\./); assert.match(five(1.6, .74), /On 5 V little is left for walking\./); assert.ok(!/On 5 V/.test(five(1, .74) + five(3, .99)))
  assert.match(say_({max: {holds: null, race: null}, load: .97}).head, /12 MG996R are too weak for this dog/); assert.match(Ask.sentence({...reading(), servo: '20 kg cm servo'}).head, /^12 servos of 20 kg cm hold/); assert.match(say_({unread: true}).more, /not an all-clear/)
})

test('one state, one name, and the reason in a few words', () => {
  const aa = say_({supply: '4 AA'}); assert.deepEqual([aa.badge, aa.head, aa.level], ['Goes down when it walks', 'On 4 AA this dog goes down when it walks.', 'sinks']); assert.match(aa.brief, /^4 AA: roughly [\d.]+ to [\d.]+ V, they need 4.8$/); assert.match(aa.more, /Walking pulls 4 A or more/, 'only the lower end lets it go down'); assert.match(say_({supply: '4 AA NiMH'}).badge, /^Stands/, 'the upper end only warns')
  assert.equal(Ask.left({strength: .45}), 0); assert.equal(Ask.left({strength: .9, shuts_down: true}), 0); assert.equal(Ask.left({strength: 1.1}), 1); assert.equal(Ask.sentence({...reading({supply: '4 AA'}), count: 18, ...Ask.judge({mass: 1.7, load: .1, level: 'race', max_kg: {holds: 10, race: 5}, copies: COPIES.map(c => ({...c, holds: 10 * c.strength, race: 5 * c.strength}))}, reading({supply: '4 AA'}).check)}).badge, 'Goes down when it walks', 'strong servos do not help when they are off: questions 52 and 68')
  assert.match(say_({leg: .05, at: .05, load: .1, max: {holds: null, race: null}, least: .12}).head, /^With 5 cm legs this dog does not get off the floor/)
  const good = say_({supply: '2S LiPo 2000 mAh through a 6 V 17 A BEC'}); assert.equal(good.badge, 'Stands, worth a try'); assert.match(good.head, /^On a 2S LiPo and a 6 V 17 A regulator this dog stands/); assert.match(good.more, /roughly 3.5 to 6 V while it walks, and that is enough/)
  const lucky = {...reading({supply: '2S LiPo 2000 mAh through a 6 V 17 A BEC'}), worst: 'drops'}, l = Ask.sentence(lucky); assert.equal(Ask.depends(lucky), true); assert.deepEqual([l.badge, l.level, l.head], ['Stands, if the supply is good', 'doubtful', 'On a 2S LiPo and a 6 V 17 A regulator this dog stands, if the battery is good and full.'], 'a green lamp does not hang on lucky cells'); assert.match(l.brief, /at the servos$/)
  const some = say_({supply: '2S LiPo 2200 mAh through a 10 A buck'}), small = say_({supply: '2S LiPo 2200 mAh through a 3 A buck'}); assert.equal(some.badge, 'Stands, if the supply is good', 'a real Spot Micro walks on a 9 A converter'); assert.match(some.brief, /^walking takes 4 to 9 A, it gives about 6 A$/); assert.equal(small.badge, 'Goes down when it walks'); assert.match(small.brief, /the regulator gives up at about [\d.]+ A/); assert.ok(!/ V are left/.test(small.more), 'nobody knows the volts when it gives up')
  const burn = say_({supply: '2S LiPo 2200 mAh'}); assert.deepEqual([burn.badge, burn.head], ['Do not connect this', '8.4 V is too much for MG996R.']); assert.match(say_({supply: '5 V pin of the Arduino'}).head, /must not run through the Arduino/)
  for (const supply of [undefined, '4 AA', '4 AA NiMH', '9 V block', 'two 18650', '2S LiPo 2200 mAh', '2S LiPo 2200 mAh through a 5 A buck', '2S LiPo 2200 mAh through a 30 A buck', 'USB power bank', '5 V 3 A adapter', '6 V 20 A supply', '5 V pin of the Arduino', '4 AA on a breadboard']) for (const mass of [.9, 1.39, 2.4, 5]) for (const total of [null, mass]) for (const load of [.1, .6]) for (const feet of [2, 4]) {
    const s = say_({supply, mass, total, load, feet}), all = [s.badge, s.head, s.more, s.brief, s.ours].join(' '), what = `${supply} ${mass} ${total}: ${all}`
    assert.ok(!/(?<!when |while )\bit walks\b|will walk|\u2014|NaN|undefined|null|\[object|\d\.\d\d V|  /.test(all), what); assert.ok(Object.values(Ask.STATE).includes(s.badge), what); assert.ok(s.brief && s.brief.length < 64, what); assert.equal(/sinks|goes down/i.test(s.badge), /sinks|goes down when it walks|too weak|off the floor/.test(s.head), what)
  }
})

test('volts and amps never look more exact than they are', () => {
  const u = (a, b, v = (a + b) / 2, shuts_down = false) => ({range: {volts: [a, b]}, volts_at_servo: v, shuts_down})
  assert.deepEqual([u(.67, 2.05), u(3.47, 5.91), u(4.7, 4.76, 4.71), u(.1, .5), u(1, 5, 3, true), u(9.8, 11.8)].map(x => Ask.volts(x)), ['roughly 1 to 2 V', 'roughly 3.5 to 6 V', 'about 4.7 V', 'less than 1 V', '', 'roughly 10 to 12 V'])
  assert.deepEqual([.32, 1.23, 4.1, 9.41, 11.12].map(Ask.amps), ['0.3 A', '1 A', '4 A', '9 A', '11 A']); assert.equal(Ask.span([4.1, 9.41]), '4 to 9 A')
  const c = reading({supply: '4 AA'}).check; assert.match(c.why, /about 1.2 V at the servos, 19%/, 'the text of power.js has changed: is rough() still needed?'); assert.equal(Ask.rough(c.why, c.most.walk), 'This supply is too weak: walking leaves roughly 1 to 2 V at the servos.')
  assert.equal(Ask.rough('about 1.2 V reach the servos, 25% of the strength in our table.', c.most.walk), 'roughly 1 to 2 V reach the servos.')
})

test('the supply: its name, one voltage for one advice, and a button that keeps its promise', () => {
  const N = t => Ask.supplyName(findSupply(t)); assert.deepEqual(['4 AA', '4 AA NiMH', '9 V block', 'two 18650', '2S LiPo 2200 mAh 25C', '2S LiPo, 10 A buck', '2S LiPo, two 20 A bucks', 'USB power bank', '5 V 3 A adapter', '5 V pin of the Arduino', '4 AA on a breadboard', '6 V 5 cell NiMH 2000 mAh', '4 AA per 3 servos'].map(N),
    ['4 AA', '4 NiMH AA', 'a 9 V block', 'two 18650', 'a 2S LiPo', 'a 2S LiPo and a 10 A regulator', 'a 2S LiPo and two 20 A regulators', 'a power bank', 'a 5 V 3 A adapter', 'the 5 V pin of the Arduino', '4 AA through a breadboard', '5 NiMH AA', '4 AA, one for every 3 servos'])
  for (const name of Object.keys(SERVOS)) for (const supply of ['4 AA', '9 V block', 'two 18650', '2S LiPo 2200 mAh 25C', '2S LiPo 2200 mAh, 5 A buck', '3S LiPo', 'USB power bank', '5 V 3 A adapter', '5 V pin of the Arduino']) {
    const s = servo(name), all = 12 * Math.max(s.amps || 0, s.torque * s.speed / s.volts / (s.amps ? .85 : .55)), q = {volts: s.volts, stand: .21 * all, walk: [.21 * all, .49 * all], peak: [.27 * all, .58 * all], stall: all, regulator: Math.ceil(.87 * all)}, sup = findSupply(supply), c = powerCheck(sup, s, 12, q), text = Ask.better(c, supply, findSupply), box = Ask.regulator(s, voltsLimit(s), q, c), what = `${name} ${supply}: ${text} | ${box.value} | ${c.fix[0]}`
    if (text) { const [v, a] = [findSupply(text).between.volts ?? findSupply(text).source.volts[1], findSupply(text).between.amps ?? findSupply(text).source.label]; assert.equal(box.value, `${v} V, at least ${a} A`, what) } else assert.ok(/ok|tight/.test(c.verdict) || !c.fix.some(x => /gives [\d.]+ V and/.test(x)), what)
    assert.ok(!/undefined|NaN/.test(box.value + box.note), what)
    const buy = Ask.shopping(powerCheck(findSupply('4 AA'), s, 12, q), findSupply), d = powerCheck(findSupply(buy.text), s, 12, q); assert.match(buy.care, /fuse .*LiPo charger/); assert.ok(/ok|tight/.test(d.verdict), `${name} on ${buy.text}: ${d.why}`)
  }
  assert.match(Ask.better(reading({supply: '4 AA'}).check, '4 AA', findSupply), /^2S LiPo \d+ mAh through a 6 V 1[34] A BEC$/); assert.equal(Ask.regulator(servo('MG996R'), voltsLimit(servo('MG996R')), QUICK, null).value, '6 V, at least 17 A')
  assert.deepEqual(Ask.noHelp('DS3218', 'walking', 16.2, true), {text: 'Stronger servos would change nothing.', fine: 'DS3218 on this supply: walking asks for 16 A or more, and it goes down too.'}); assert.deepEqual(Ask.noHelp('DS3218', 'walking', 16.2, false), {text: 'Stronger servos would make it worse.', fine: 'DS3218 on this supply: walking asks for 16 A or more, and then it goes down.'}, 'it stands today')
  assert.equal(Ask.lasts(null), ''); assert.equal(Ask.lasts(reading({supply: '5 V 10 A adapter'}).check), ''); assert.equal(Ask.lasts(reading({supply: '4 AA'}).check), '', 'it goes down'); assert.match(Ask.lasts(reading({supply: '2S LiPo 5000 mAh through a 6 V 20 A BEC'}).check), /^about \d+ to \d+ minutes$/)
  const [head, fine] = Ask.parts(reading({supply: '4 AA'}).check.fix[0]); assert.match(head, /^Use a 2S LiPo .*\.$/); assert.match(fine, /^Measure its volts/); assert.deepEqual(Ask.parts('Short.'), ['Short.', ''])
  const t = Ask.powerTable(QUICK, reading({supply: '4 AA'}).check); assert.deepEqual(t.map(x => [x.what, x.amps]), [['Standing', 'about 2 A'], ['Walking', '4 to 9 A'], ['All at once', '19 A']]); assert.ok(t.every(x => / V$/.test(x.volts))); assert.deepEqual(Ask.powerTable(QUICK, null).map(x => x.what), ['Standing', 'Walking'], 'without a battery nobody has to read what blocked servos would take'); assert.ok(Ask.powerTable(QUICK, reading({supply: '5 V 1 A adapter'}).check).every(x => x.volts === 'gives up' && x.bad))
})

test('servos and supply together: the chart falls with the volts, and says the same as the sentence', () => {
  const full = [{leg: .15, holds: 5, race: 3, bare: .8}, {leg: .22, holds: 3.8, race: 2.2, bare: .88}, {leg: .3, holds: 2, race: null, bare: .95}]
  assert.equal(Ask.onSupply(full, COPIES, null), full)
  for (const supply of ['4 AA', '4 AA NiMH', '2S LiPo 2200 mAh through a 5 A buck', '2S LiPo 2000 mAh through a 6 V 17 A BEC', 'USB power bank']) for (const mass of [.95, 1.39, 2.4, 3.5, 4.5]) { const r = reading({supply, mass}), weak = Ask.onSupply(full, COPIES, r.check); assert.equal(Ask.zone(weak, .22, mass), r.id === 'doubtful' && r.check.verdict === 'no' ? Ask.zone(weak, .22, mass) : r.id, `${supply} ${mass}`); assert.ok(weak.every((p, i) => (p.holds ?? 0) <= full[i].holds && p.steady === full[i].holds)) }
  assert.deepEqual(Object.keys(Ask.between(Ask.onSupply(full, COPIES, reading({supply: '4 AA'}).check), .2)).sort(), ['bare', 'holds', 'leg', 'race', 'stand', 'steady'])
})

test('the robot in the scene: down on 4 AA, up again by its own strength when the volts are back', {skip: !process.env.ITWALKS_MUJOCO}, async () => {
  const e = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: 0}); await e.ready
  const run = (r, s) => { for (let i = 0; i < 50 * s; i++) r.frame(.02) }, high = r => r.pose[2] / r.high, up = r => { const q = r.pose; return 1 - 2 * (q[4] ** 2 + q[5] ** 2) }
  for (const id of ['dog12', 'dog8', 'hexapod18', 'spider12', 'crab']) {
    const r = resting(e.mj, [], await e.build(Ask.BODIES.find(b => b.id === id).robot), false); run(r, 1); assert.ok(high(r) > .9, `${id} stands: ${high(r)}`)
    r.tune({strength: .1}); r.walk(); run(r, 2); r.fail(false); run(r, 2); assert.ok(high(r) < .9, `${id} goes down: ${high(r)}`)
    r.tune({strength: 1}); let least = 1; for (let i = 0; i < 30; i++) { run(r, .1); least = Math.min(least, up(r)) } assert.ok(high(r) > .9 && least > .85, `${id} gets up without a somersault: ${high(r)}, ${least}`); r.end()
  }
  const r = resting(e.mj, [], await e.build(START.biped.robot), false); r.tune({strength: .05}); run(r, 2); r.tune({strength: 1}); run(r, 2); r.lift(); run(r, 2); assert.ok(high(r) > .95 && up(r) > .98, 'a hand puts it back on its feet'); r.end(); e.close()
})

test('an answer for a forum: short, plain, with the link', () => {
  for (const supply of [undefined, '4 AA', '2S LiPo 2200 mAh', '2S LiPo 2000 mAh through a 6 V 17 A BEC']) {
    const r = reading({supply}), text = Ask.forumText({r, s: Ask.sentence(r), copies: COPIES, power: QUICK, basis: Ask.servoLine('MG996R'), tips: r.check?.fix.slice(0, 2) || [], url: 'https://x/#ask=dog12,MG996R'}), lines = text.split('\n')
    assert.match(lines[0], supply === '4 AA' ? /^Dog, 12 x MG996R on 4 AA, 22 cm legs, 1.39 kg in all \(itwalks' own size, not yours\)\.$/ : /^Dog, 12 x MG996R/); assert.equal(lines.at(-1), 'https://x/#ask=dog12,MG996R'); assert.match(text, /This is a simulation/); assert.match(text, /1.2 kg at 30% strength/); assert.ok(lines.length <= 8 && !/undefined|NaN|\u2014|\[object/.test(text), text)
  }
  const r = reading({out: true, at: .085, body: Ask.BODIES.find(b => b.id === 'spider12'), servo: 'SG90'}); assert.match(Ask.forumText({r, s: Ask.sentence(r), copies: COPIES, power: QUICK, basis: 'listed', url: ''}), /^Spider, 12 x SG90, feet 8.5 cm out from the servos that lift them, 1.39 kg in all \(itwalks' own size, not yours\)\.\n/)
})

test('the stored first answer is what the engine says', {skip: !process.env.ITWALKS_MUJOCO}, async () => {
  const e = createEngine({mujocoUrl: pathToFileURL(path.join(path.resolve(process.env.ITWALKS_MUJOCO), 'mujoco.js')).href, workers: 0}), {ask} = Ask.FIRST, dog = robotOf('DS3235'), {robot} = await e.sized(withServo(dog, ask.servo), {mass: ask.total}), res = await e.limits(robot), quick = await e.quickPower(robot), now = {ask, res, quick}
  e.close(); assert.deepEqual(ask, {servo: 'DS3235', total: KG.DS3235, leg: +measure(dog).leg.toFixed(4)}, 'the first question is about the printed dog')
  const flat = (v, at = '') => typeof v === 'object' && v ? Object.entries(v).flatMap(([k, x]) => flat(x, `${at}.${k}`)) : [[at, v]], a = flat(now), b = new Map(flat(Ask.FIRST || {})), off = a.filter(([k, v]) => typeof v === 'number' ? !(Math.abs(v - b.get(k)) <= .02 * Math.abs(v) + 1e-6) : !/says|notes/.test(k) && v !== b.get(k))
  assert.equal(off.length, 0, `${off.slice(0, 3)}. In ask.js write:\nexport const FIRST = ${JSON.stringify(now)}`)
})
