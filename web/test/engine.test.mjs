/* Does the browser engine agree with the Python tool?

     npm pack @mujoco/mujoco@4.2.0 && tar xzf mujoco-mujoco-4.2.0.tgz          (anywhere outside this folder)
     ITWALKS_MUJOCO=path/to/package node --test web/test/

   Without ITWALKS_MUJOCO only what needs no physics is tested. reference.json comes from make_reference.py. All of it takes some minutes. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {CMA, EXAM, LIMITS, QUICK, Rng, SERVOS, STEER, Walker, createEngine, eigh, examRows, findServo, judge, powerPlan, reach, score, seeds, servo, servoTest, sinksIn, steerBasis, steerText, withServo} from '../engine.js'
import {SHA, TEXT} from './tool.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), ref = JSON.parse(fs.readFileSync(path.join(here, 'reference.json'), 'utf8'))
const robot = n => JSON.parse(fs.readFileSync(path.join(here, '../../skills/itwalks/robots', n + '.json'), 'utf8'))
const at = process.env.ITWALKS_MUJOCO, skip = at ? false : 'set ITWALKS_MUJOCO to the unpacked @mujoco/mujoco package to run this'
const url = at && pathToFileURL(path.resolve(at.endsWith('.js') ? at : path.join(at, 'mujoco.js'))).href, NAMES = Object.keys(ref.robots)
let shared
const engine = () => shared ||= createEngine({mujocoUrl: url, workers: 2})
test.after(() => shared?.close())

/** The exam rounds some of its numbers, and a last digit may tip over: how much that is, by where the number stands. */
const digit = where => /\.(load|foot_on_ground)\.|\.(hottest|from_height)$|\.(walking|peak)_range\.\d$/.test(where) ? .0101 : /\.heading_off$|\.heading\.\w+$/.test(where) ? .101 : /\.peak_torque\./.test(where) ? .00101 : 0
/** Every number in `want` within rel (of the largest number next to it) or abs. */
function close(got, want, rel, abs, where = '') {
  if (typeof want === 'number') return assert.ok(Math.abs(got - want) <= Math.max(abs, rel * Math.abs(want), digit(where)), `${where}: ${got}, Python says ${want}`)
  if (want === null || typeof want !== 'object') return assert.equal(got, want, where)
  const keys = Object.keys(want), big = Math.max(0, ...keys.map(k => typeof want[k] === 'number' ? Math.abs(want[k]) : 0))
  if (Array.isArray(want)) assert.equal(got.length, want.length, `${where}: length`)
  for (const k of keys) close(got[k], want[k], rel, Array.isArray(want) ? Math.max(abs, rel * big) : abs, `${where}.${k}`)
}
const rows = (a, n) => Array.from({length: a.length / n}, (_, i) => Array.from(a.slice(i * n, i * n + n)))

const leaves = (o, at = '', out = {}) => { if (o !== null && typeof o === 'object') for (const k of Object.keys(o)) leaves(o[k], `${at}.${k}`, out); else out[at] = o; return out }
/** Some walks are so wild, or so near to falling, that a start one billionth of a meter higher or lower changes their numbers. Python cannot be nearer to these
    than they are to themselves. So if `close` fails, run it again from such starts: every number of Python must lie among the four, or beside them by at most
    three times their span. A count of worlds may differ by one, a word must be the same in one of them. */
async function same(t, got, want, rel, abs, what, source, run) {
  let first
  try { return close(got, want, rel, abs, what) } catch (e) { first = e.message }
  const e = engine(), r = await e.robot(source), z = r.home[2], fresh = () => { r.kit_ = null; r.id = ++e.count }, all = [got], mask = v => typeof v === 'string' ? v.replace(/[\d.]+/g, '#') : v      // to the workers it is a new robot
  try { for (const h of [1e-9, -1e-9, 2e-9]) { r.home[2] = z + h; fresh(); all.push(await run()) } } finally { r.home[2] = z; fresh() }
  const flat_ = all.map(a => leaves(a))
  for (const [k, v] of Object.entries(leaves(want))) {
    const mine = flat_.filter(a => k in a).map(a => a[k])
    if (typeof v !== 'number') { assert.ok(mine.some(x => mask(x) === mask(v)), `${what}${k}: ${mine}, Python says ${v}`); continue }
    const lo = Math.min(...mine), hi = Math.max(...mine), more = Math.max(abs, rel * Math.abs(v), digit(k), 3 * (hi - lo), Number.isInteger(v) ? 1 : 0)
    assert.ok(v >= lo - more && v <= hi + more, `${what}${k}: ${mine} from four starts, Python says ${v}`)
  }
  t.diagnostic(`${what} does not repeat itself, and Python is as near as its repeats (${first})`)
}

/** A constant of the Python tool as it stands there now: dict(...) of numbers and tuples. */
function python(name) {
  const from = TEXT.indexOf(`\n${name} = dict(`)
  assert.ok(from > 0, `no part of itwalks has ${name} = dict(...)`)
  const words = TEXT.slice(from + name.length + 4).replace(/#.*/g, '').matchAll(/dict\(|\w+(?==)|[(),]|-?[\d.]+/g), next = () => words.next().value[0]
  const read = word => {
    if (word !== '(' && word !== 'dict(') return Number(word)
    const out = word === '(' ? [] : {}
    for (let w; (w = next()) !== ')';) if (w !== ',') { if (word === '(') out.push(read(w)); else out[w] = read(next()) }
    return out
  }
  return read(next())
}

function sameBody(r, want, what) {
  const m = r.model, dof = a => r.dadr.map(i => a[i])
  assert.ok(Math.abs(r.eased - want.eased) < 1e-9, `${what}: feet pulled in by ${r.eased}, Python ${want.eased}`)
  assert.deepEqual([r.names, r.bodies, r.bent, r.symmetric, r.twin, r.twinSign, r.excludes], [want.names, want.bodies, want.bent, want.symmetric, want.twin, want.twin_sign, want.overlaps], what)
  close({mass: r.mass, height: r.height, lift: r.lift, leans: r.leans, size: r.size, yaw0: r.yaw0}, {mass: want.mass, height: want.height, lift: want.lift, leans: want.leans, size: want.size, yaw0: want.yaw0}, 1e-7, 1e-8, what)
  close({body_mass: m.body_mass, body_inertia: rows(m.body_inertia, 3), body_ipos: rows(m.body_ipos, 3), armature: dof(m.dof_armature), damping: dof(m.dof_damping), friction: dof(m.dof_frictionloss)},
    {body_mass: want.body_mass, body_inertia: want.body_inertia, body_ipos: want.body_ipos, armature: want.armature, damping: want.damping, friction: want.friction}, 1e-6, 1e-9, what)
  close({home: r.home, range: r.lo.map((v, j) => [v, r.hi[j]]), stall: r.stall, speed: r.speed, amps: r.amps, idle: r.idle, feet: r.feet.map(({b, p}) => [b, ...p]), jac: r.jac},
    {home: want.home, range: want.range, stall: want.stall, speed: want.speed, amps: want.amps, idle: want.idle, feet: want.feet, jac: want.jac}, 1e-6, 2e-7, what)
}

test('small math: eigenvectors, random numbers, CMA on a bent valley', () => {
  const rng = new Rng(3), n = 40, A = Array.from({length: n}, () => Array.from({length: n}, () => rng.normal())), S = A.map((r, i) => r.map((_, k) => A[i][k] + A[k][i])), {w, V} = eigh(S)
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
    let s = 0, o = 0
    for (let q = 0; q < n; q++) { s += V[i][q] * w[q] * V[k][q]; o += V[q][i] * V[q][k] }
    assert.ok(Math.abs(s - S[i][k]) < 1e-10 && Math.abs(o - (i === k)) < 1e-12)
  }
  const x = Array.from({length: 200000}, () => rng.normal()), mean = x.reduce((a, b) => a + b) / x.length, sd = Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / x.length)
  assert.ok(Math.abs(mean) < .01 && Math.abs(sd - 1) < .01)
  const es = new CMA([-1, 1, -1, 1, -1, 1], .3, 16, rng), f = x => { let s = 0; for (let i = 0; i < 5; i++) s -= 100 * (x[i + 1] - x[i] ** 2) ** 2 + (1 - x[i]) ** 2; return s }
  for (let i = 0; i < 600; i++) { const X = es.ask(); es.tell(X, X.map(f)) }
  assert.ok(es.best[0] > -1e-8, `Rosenbrock reached ${es.best[0]}`)
})

test('the same constants as in the Python tool today, also where reference.json is older', () => {
  for (const [name, mine] of Object.entries({EXAM, LIMITS, QUICK, STEER})) assert.deepEqual(mine, python(name), `${name} differs: copy it from skills/itwalks/scripts/itwalks_core into engine.js`)
})

test('the same bodies as Python: weights, ranges, home pose, feet, twins, Jacobians', {skip}, async t => {
  for (const n of NAMES) await t.test(n, async () => sameBody(await engine().robot(robot(n)), ref.robots[n], n))
  for (const [n, want] of Object.entries(ref.more)) await t.test(n, async () => sameBody(await engine().robot(robot(n)), want, n))
  await t.test('every shape, straight legs, limbs on limbs', async () => {
    const r = await engine().robot(ref.odd.robot)
    assert.ok(r.bent)
    sameBody(r, ref.odd.body, 'odd')
  })
  await t.test('a trunk far from its own frame', async () => { const r = await engine().robot(ref.high.robot); assert.ok(r.lift > .1); sameBody(r, ref.high.body, 'high') })
})

test('the same words about a wrong drawing', {skip}, async () => {
  for (const [bad, says] of ref.bad) await assert.rejects(engine().build(bad), e => {
    assert.equal(e.name, 'Problem', `${JSON.stringify(bad)} gives ${e.stack}`)
    if (says) assert.equal(e.message, says)
    return true
  })
})

test('the same servos: data sheets, limits of the exam, what a tested servo is worth, and what has to feed them', {skip}, async () => {
  const changed = [...new Set([...Object.keys(SERVOS), ...Object.keys(ref.servos)])].filter(k => JSON.stringify(SERVOS[k]) !== JSON.stringify(ref.servos[k]))
  assert.deepEqual(changed, [], `reference.json was made with other numbers for ${changed.join(', ')}: run make_reference.py again. --quick is enough if none of the six robots learned or was examined on them`)
  assert.deepEqual(EXAM, ref.exam)
  for (const [name, says, torque, words] of ref.tests) {
    if (torque === null) { assert.throws(() => servoTest(says, servo(name)), {name: 'Problem', message: words}); continue }
    const [got, text] = servoTest(says, servo(name))
    close(got, torque, 1e-8, 0, says)
    assert.equal(text, words)
  }
  const T = ref.tested, r = await engine().robot(T.robot), other = await engine().robot(withServo(T.robot, 'DS3218'))
  sameBody(r, T.body, 'tested')
  assert.equal(r.tested, T.tested)
  close([powerPlan(r, 3.1, 7.7), (await engine().live(T.robot, ref.robots.dog.gait)).idle, other.stall], [T.power, T.idle, T.other], 1e-6, 1e-6, 'tested')
  assert.equal(withServo(T.robot, 'mg996r').servo_test, T.robot.servo_test)      // still the servo that was tested
  for (const [sv, want] of ref.power) { const r = await engine().robot(withServo(robot('dog'), sv)); for (const [k, amps] of [[0, [.8, 2]], [1, [5, 11]]]) if (want[k] !== undefined) close(powerPlan(r, ...amps), want[k], 1e-6, 1e-6, JSON.stringify(sv)) }
})

test('the same starting ideas', {skip}, async () => {
  for (const n of NAMES) {
    const r = await engine().robot(robot(n)), S = seeds(r, r.feet.length < 4, 3)
    ref.robots[n].seeds.forEach((want, i) => {
      const {label, lay, x} = S[i], g = lay.expand(x.map(v => v + .1), 3), pick = c => Array.from({length: r.nu}, (_, j) => g[1 + 11 * j + c])
      assert.deepEqual([label, lay.mode, lay.dim], [want.label, want.mode, want.dim], n)
      close({x, off: pick(0), sin: pick(1), cos: pick(2), freq: g[0]}, {x: want.x, ...want.gait}, 1e-5, 1e-7, `${n} ${label}`)
    })
  }
})

const flat = g => Float64Array.from([g.freq, ...g.off.flatMap((_, j) => [g.off[j], g.sin[j], g.cos[j], g.sin2[j], g.cos2[j], ...g.fb[j]])])

test('the same walk: distance, torque, current, score', {skip}, async t => {
  // a walk is a chain of thousands of contacts, so on another processor the last digits may drift apart; here they agree to 6
  for (const n of NAMES) await t.test(n, async t => {
    const want = ref.robots[n], r = await engine().robot(robot(n)), w = want.world, g = flat(want.gait), kinds = {
      ideal: {seconds: 10}, world: {seconds: 5, lat: 2, world: {friction: w.friction, mass: Float64Array.from(w.mass), motor: Float64Array.from(w.motor)}},
      loose: {seconds: 5, lat: 1, model: 'loose'}, fine_loose: {seconds: 2, model: 'play1'}, push: {seconds: 4, push: [125, .1, -.05]}}
    for (const [k, kind] of Object.entries(kinds)) {
      const run = async () => { const [a] = await engine().sim(r, [{gait: g, ...kind}]); return {fell: a.fell, distance: a.distance, score: score(r, a, kind.seconds), rms: a.torque_rms, power: a.power, amps: a.amps, down: a.down} }
      const a = await run(), {fell, distance, score: points, torque_rms: rms, power, amps, down} = want.runs[k]
      t.diagnostic(`${k}: ${a.distance.toFixed(4)} m, Python ${distance.toFixed(4)}; score ${a.score.toFixed(3)}, Python ${points.toFixed(3)}`)
      await same(t, a, {fell, distance, score: points, rms, power, amps, down}, .002, .002, `${n} ${k}`, robot(n), run)
    }
  })
})

test('the same search: given the same random numbers, the whole training comes out the same, on two, four and eight legs', {skip, timeout: 1200000}, async t => {
  for (const {robot: n, budget, seed, best, ...want} of ref.search) {
    let last                                  // the choice among the finalists: 256 long walks, some of them of bad gaits
    const e = engine(), pick = e.choose
    await e.ready
    e.choose = async (r, gaits, ...more) => { const found = await pick.call(e, r, gaits, ...more); last = {gaits, found}; return found }
    let g
    try { g = await e.train(robot(n), {budget, seed}) } finally { delete e.choose }
    const got = {best: g.history.map(h => h[1]), freq: g.freq, sin: g.sin, off: g.off, fb: g.fb}, at = last.found.indexOf(g.chosen)
    t.diagnostic(`${n}: ${g.idea}, ${g.evals} walks, rank ${g.chosen.rank}, Python ${want.chosen.rank}`)
    assert.deepEqual([g.idea, g.evals, g.chosen.sturdy], [want.idea, want.evals, want.chosen.sturdy], n)
    const {idea, evals, chosen, score: points, ...numbers} = want
    close(got, {best, ...numbers}, 1e-3, 2e-3, `search ${n}`)
    assert.equal(g.score, g.chosen.score)
    await same(t, g.chosen, chosen, 1e-3, 2e-3, `choice ${n}`, robot(n), async () => (await e.choose(await e.robot(robot(n)), last.gaits, new Rng(seed * 1000003 + 1)))[at])
  }
})

test('the same steering: what it is made of, a scripted ride, and the whole search', {skip, timeout: 1200000}, async () => {
  for (const n of NAMES) {
    const want = ref.robots[n], r = await engine().robot(robot(n)), B = steerBasis(r, want.gait), all = [B.even, B.odd]
    close(all.map(b => b.map(v => [Math.hypot(...v), v.reduce((s, q, i) => s + q * (2 * i / (v.length - 1) - 1), 0)])), want.basis, 1e-5, 1e-6, `${n} basis`)
    const D = Float64Array.from([...B.even[0], ...B.odd[0], ...B.odd[1]]), [M] = await engine().sim(r, [{gait: flat(want.gait), seconds: 5, D, stick: want.ride.stick.flat(), hold: 50}])
    assert.equal(M.fell, want.ride.fell, n)
    close({seconds: M.seconds, rms: M.torque_rms}, {seconds: want.ride.seconds, rms: want.ride.torque_rms}, .002, .002, `${n} ride`)
    if (!M.fell) close({dx: M.dx, dy: M.dy, yaw: M.yaw}, {dx: want.ride.dx, dy: want.ride.dy, yaw: want.ride.yaw}, .002, .002, `${n} ride`)
  }
  const usual = {...STEER}
  for (const {robot: n, gait = ref.robots[n].gait, drive: want, rounds} of ref.steer) {
    Object.assign(STEER, rounds)
    let d
    try { d = await engine().steer(typeof n === 'string' ? robot(n) : n, gait) } finally { Object.assign(STEER, usual) }
    close(d, want, 1e-3, 1e-3, `steer ${n.name || n}`)
    if (n !== 'dog') continue
    const ride = await engine().ride(robot(n), {...ref.robots[n].gait, drive: d})
    assert.ok(ride.rides === 64 && ride.upright > 50, JSON.stringify(ride))
    assert.match(steerText({steering: {...d, ...ride}}), /^back .* deg\/s; \d+ of 64 rides/)
  }
})

test('parts that go through each other', {skip}, async () => {
  const {robot: source, gait, fell, overlaps, sinks_in: want} = ref.overlap, r = await engine().robot(source), [M] = await engine().sim(r, [{gait: flat(gait), seconds: 10, trace: 8}]), got = sinksIn(r, M.path)
  assert.deepEqual([M.fell, r.excludes, got.parts], [fell, overlaps, want.parts])
  assert.ok(want.deeper > EXAM.sunk && Math.abs(got.deeper - want.deeper) < 1e-4, `${got.deeper}, Python ${want.deeper}`)
  assert.equal(sinksIn(await engine().robot(robot('dog')), M.path), null)
})

test('the same exam: every test, number, verdict and word, on the robot\'s own servo, a weak and a strong one', {skip, timeout: 900000}, async t => {
  if (SHA !== ref.tool) t.diagnostic(`the Python tool (${SHA.slice(0, 12)}) is not the version that reference.json was made from (${ref.tool.slice(0, 12)}): run make_reference.py again`)
  const usual = {...EXAM}
  Object.assign(EXAM, ref.small)                  // fewer worlds, the same tests
  try {
    for (const [n, source, x] of [...NAMES.flatMap(n => ref.robots[n].exams.map(x => [n, robot(n), x])), ['dog drawn 20 cm higher', ref.high.robot, ref.high]]) {
      const {servo, rows, result: want} = x, drawn = servo ? withServo(source, servo) : source, what = `${n} on ${servo?.torque ?? servo ?? 'its own servo'}`
      const run = async () => { const {servos, seconds_to_learn, walks_tried, ...got} = await engine().exam(drawn, ref.robots[n.split(' ')[0]].gait); if (want.fell) got.sinks_in = want.sinks_in; return {...got, rows: examRows(got)} }      // Python goes on after the fall, here the walk ends
      const got = await run()
      t.diagnostic(`${what}: ${got.verdict}, ${got.disturbed.walked} of ${got.disturbed.worlds}, stands at ${Math.max(...Object.values(got.stand.load))}, Python ${want.verdict}, ${want.disturbed.walked}`)
      assert.deepEqual(Object.keys(got).sort(), [...Object.keys(want), 'rows'].sort(), what)
      await same(t, got, {...want, rows}, .002, .002, what, drawn, run)
    }
  } finally { Object.assign(EXAM, usual) }
})

test('up to three tries until a gait is sturdy, the last one twice as long; the best of them takes the exam once', {skip}, async () => {
  const e = engine(), {train} = e, tries = [], exams = []
  await e.ready
  let ranks
  e.train = async (r, {budget, seed}) => { const [rank, sturdy] = ranks[tries.length]; tries.push([budget, seed]); return {chosen: {rank, sturdy}, seconds: 1, evals: 10, freq: rank} }
  e.exam = async (r, g, {seed}) => { exams.push([g.freq, seed]); return {verdict: 'WALKS'} }
  try {
    ranks = [[5, false], [9, false], [7, false]]
    const {gait} = await e.practise(robot('dog'), {seed: 2})
    assert.deepEqual([tries, exams, gait.seconds, gait.evals], [[[10000, 2], [10000, 1002], [20000, 2002]], [[9, undefined]], 3, 30])
    ranks = [[5, false], [4, true]]; tries.length = exams.length = 0
    await e.practise(robot('dog'))
    assert.deepEqual([tries.length, exams], [2, [[5, undefined]]])
    ranks = [[5, false]]; tries.length = exams.length = 0
    await e.practise(robot('dog'), {once: true})
    assert.deepEqual([tries.length, exams.length], [1, 1])
  } finally { e.train = train; delete e.exam }
})

test('can it stand? The quick answer is the answer of the exam', {skip}, async t => {
  const took = [], ask = async (r, o) => { const t0 = performance.now(), c = await engine().canStand(r, o); took.push(performance.now() - t0); return c }
  await engine().ready
  for (const n of NAMES) {
    for (const servo of ['SG90', 'MG996R', 'STS3215-12V']) {
      const c = await ask(robot(n), {servo}), full = await engine().canStand(robot(n), {servo, worlds: EXAM.stand_worlds, seed: 9})
      const [low, high] = [c.load, full.load].sort((a, b) => a - b), close_ = high - low < .05 && [EXAM.warm, EXAM.hot].some(b => low <= b && b <= high)      // a border between the two: it can go either way, as the top of engine.js says
      if (close_) t.diagnostic(`${n} ${servo}: a close call, ${c.load} and ${full.load}`); else assert.deepEqual([c.stands, c.level], [full.stands, full.level], `${n} ${servo}: ${c.load}, ${full.load}`)
      assert.ok(c.mass > 0 && c.load === Math.max(...Object.values(c.loads)) && c.load === c.loads[c.joint], `${n} ${servo}`)
      // a robot that folds up lies differently every time, and so does its load: only one that stands can be compared
      if (c.stands) assert.ok(Math.abs(c.load - full.load) < .05, `${n} ${servo} ${c.load} ${full.load}`)
      assert.ok(c.stands ? c.says.every(s => s.length > 20) : /too weak|cooks/.test(c.says[0]), `${n} ${servo} ${c.says}`)
    }
    for (const {servo, result: {stand: s}} of ref.robots[n].exams) {      // and Python's
      const c = await ask(robot(n), {servo}), load = Math.max(...Object.values(s.load))
      assert.equal(c.stands, Math.min(s.held_no_grip, s.held_grip) >= EXAM.half && load <= EXAM.hot, `${n} ${JSON.stringify(servo)}, Python: ${JSON.stringify(s)}`)
    }
  }
  took.sort((a, b) => a - b)
  t.diagnostic(`${took.length} answers, ${took[took.length >> 1].toFixed(0)} ms in the middle, ${took.at(-1).toFixed(0)} ms at most`)
  assert.ok(took[took.length >> 1] < 1000)
})

test('the same answers in the search field for servos', () => {
  for (const [text, hits, known] of ref.find) {
    if (!hits) { assert.throws(() => findServo(text), {name: 'Problem', message: known}, text); continue }
    const got = findServo(text)
    close([got, got.map(h => servo(h.servo))], [hits, known], 1e-8, 0, text)
    assert.deepEqual(got.map(h => Object.keys(h).sort()), hits.map(h => Object.keys(h).sort()), text)
  }
})

test('the same short list of servos to try first', {skip}, async () => {
  for (const [n, [servos, below]] of Object.entries(ref.short)) assert.deepEqual(await engine().shortlist(robot(n)), {servos, below}, n)
  const rows = await engine().compare({...robot('dog'), body: [{shape: 'box', size: [.2, .1, .05], mass: 90}]}, undefined, {budget: 1})
  assert.deepEqual(rows, [], 'nothing holds ninety kilograms, so nothing learns')
})

const twin = x => typeof x === 'string' ? x.replace(/_[LR]\b/g, '') : x      // left and right carry the same; which of them is ahead by a billionth does not matter
test('the same limits: how heavy, on weak copies, with other legs, in the same words; and the same amps before any training', {skip, timeout: 300000}, async t => {
  assert.deepEqual([LIMITS, QUICK], [ref.border, ref.quick], 'reference.json was made with other limits: run make_reference.py --quick')
  await engine().ready
  for (const {robot: n, servo, strength, legs, limits: want, power, sized} of ref.limits) {
    const parts = [], what = `${n} on ${servo ? JSON.stringify(servo) : 'its own servo'}${strength < 1 ? ` at ${strength}` : ''}`, t0 = performance.now()
    let first
    const got = await engine().limits(robot(n), {servo, strength, legs, onProgress: p => { first ??= performance.now() - t0; parts.push(p) }}), all = performance.now() - t0
    t.diagnostic(`${what}: ${got.level}, holds ${got.max_kg.holds} kg, race ${got.max_kg.race} kg; first answer after ${first.toFixed(0)} ms, all after ${all.toFixed(0)} ms`)
    assert.deepEqual([got.level, twin(got.joint), got.says.map(twin), Object.keys(got).sort()], [want.level, twin(want.joint), want.says.map(twin), Object.keys(want).sort()], what)
    close({...got, joint: 0, says: 0}, {...want, joint: 0, says: 0}, .01, .002, what)      // where legs just give way the last digits decide, so 1%
    assert.ok(parts[0].part === 'robot' && parts[0].result.level === got.level && parts[0].result.max_kg.holds === got.max_kg.holds && parts[0].result.copies.length === 1, what)
    assert.ok(parts.at(-1).done === 1 && parts.every((p, i) => !i || p.done > parts[i - 1].done), what)
    assert.ok(!/\bwalks\b/i.test(got.says.join(' ')), 'it must never promise a walk')
    close(await engine().quickPower(robot(n), servo), power, 1e-3, .011, `${what} amps`)
    for (const [i, o] of [{mass: .1, leg: .2}, {mass: 5}].entries()) {
      const {robot: r, bare} = await engine().sized(robot(n), {servo, ...o})
      close([r, bare, (await engine().robot(r)).mass], sized[i], 1e-7, 1e-7, `${what} sized`)
    }
  }
})

test('limits: weaker supply, a newer question stops the older one, errors in plain words', {skip, timeout: 60000}, async () => {
  const e = engine(), dog = robot('dog'), full = await e.limits(dog), weak = await e.limits(dog, {strength: .4})
  assert.deepEqual([weak.max_kg, weak.copies, weak.chart], [full.max_kg, full.copies, full.chart])      // the limits are those of the servo
  assert.ok(weak.load > .5 * full.load && ['sinks', 'doubtful', 'race'].indexOf(weak.level) <= ['sinks', 'doubtful', 'race'].indexOf(full.level) && /with 40% of their torque/.test(weak.says[0]), weak.says[0])
  const sunk = await e.limits(dog, {strength: .12})
  assert.ok(sunk.level === 'sinks' && /legs give way|cannot hold/.test(sunk.says[0]), sunk.says[0])
  const older = assert.rejects(e.limits(dog, {servo: 'DS3218'}), {name: 'AbortError'}), newer = await e.limits(dog)
  await older
  assert.deepEqual(newer, full)
  const stop = new AbortController(), t = performance.now()
  setTimeout(() => stop.abort(), 100)
  await assert.rejects(e.limits(robot('spider'), {signal: stop.signal}), {name: 'AbortError'})
  assert.ok(performance.now() - t < 1500)
  await assert.rejects(e.limits(dog, {servo: 'no such servo'}), {name: 'Problem'})
  await assert.rejects(e.limits('{'), {name: 'Problem', message: /not valid JSON/})
  assert.equal(await e.quickPower(dog, {torque: 1, speed: 6, mass: .05}), null)      // no volts, no amps
})

test('several servos learn side by side: same gait as alone, the weak one is out at once, and it can be stopped', {skip, timeout: 900000}, async () => {
  const heavy = {...robot('dog'), body: [{shape: 'box', size: [.2, .1, .05], mass: 1.2}]}, seen = [], servos = ['SG90', 'MG996R', 'DS3218'], budget = 600
  const rows = await engine().compare(heavy, servos, {budget, worlds: 12, onProgress: p => seen.push(p)}), [weak, a, b] = rows
  assert.deepEqual(rows.map(r => r.servo), servos)
  assert.ok(weak.out && !weak.gait && !weak.result && /too weak|cooks/.test(weak.out), String(weak.out))
  assert.ok(a.mass < b.mass && a.distances.length === 12 && b.up.length === 12 && a.result.verdict && a.gait.freq > 0)
  assert.ok(reach(a, 0) >= reach(a, .5) && reach(a, 1e9) === 0 && reach(weak, 0) === 0)
  const alone = await engine().train(withServo(heavy, 'DS3218'), {budget})
  assert.deepEqual([alone.sin, alone.freq], [b.gait.sin, b.gait.freq])
  // both are seen learning before either is done
  const first = i => seen.findIndex(p => p.index === i && p.phase === 'train'), done = i => seen.findIndex(p => p.index === i && p.phase === 'done')
  assert.ok(first(1) < done(2) && first(2) < done(1) && done(1) > 0 && seen.some(p => p.index === 0 && p.phase === 'out' && p.why))
  const stop = new AbortController(), t = performance.now()
  setTimeout(() => stop.abort(), 500)
  await assert.rejects(engine().compare(heavy, servos, {signal: stop.signal}), {name: 'AbortError'})
  assert.ok(performance.now() - t < 2500)
  await assert.rejects(engine().compare(heavy, ['no such servo']), {name: 'Problem'})
})

test('the same sketch, scene, live data, power plan and verdicts', {skip}, async () => {
  for (const n of NAMES) {
    const want = ref.robots[n], r = await engine().robot(robot(n)), {xml, gait, names, stall, speed, ...L} = await engine().live(robot(n), want.gait), s = await engine().scene(robot(n), want.gait)
    assert.equal(await engine().sketch(robot(n), want.gait), want.sketch, n)
    if (want.steered) assert.equal(await engine().sketch(robot(n), {...want.gait, drive: want.steered.drive}), want.steered.sketch, n)
    if (want.steered?.drive.turn) {           // a robot that turns only on the spot: one line differs, and it is Python's
      const spot = (await engine().sketch(robot(n), {...want.gait, drive: {...want.steered.drive, curve_rate: .7}})).split('\n').filter(l => !want.steered.sketch.includes(l))
      assert.equal(spot.length, 1, n); assert.ok(TEXT.includes(`"${spot[0]}\\n"`), spot[0])
    }
    close(L, want.live, 1e-6, 2e-6, n)
    assert.deepEqual([names, gait.freq, gait.drive], [want.names, want.gait.freq, null])
    close(powerPlan(r, want.runs.ideal.amps, want.runs.ideal.amps_max), want.power, 1e-6, 1e-6, n)
    assert.equal(s.color, want.scene.color)
    assert.deepEqual(s.feet.map(f => f.name), want.scene.feet)
    close(s.geoms, want.scene.geoms, 0, 2e-5, n)
    assert.equal(atob(s.frames).length, 300 * r.nbody * 7 * 2)
  }
  // where a round foot has two ends equally far from the joint, Python's words follow the last bit of the numbers: there only the main direction counts
  const main = (s, name) => name === 'odd' ? s.replace(/( goes \w+) and \w+/g, '$1') : s
  for (const {robot: r, gait, sketch} of ref.sketches) assert.equal(main(await engine().sketch(r, gait), r.name), main(sketch, r.name), `${r.name} on ${r.servo}`)
  const dog = await engine().robot(robot('dog'))
  for (const [res, want] of ref.judge) assert.deepEqual(judge(dog, res), want)
})

test('a robot that is wired already walks here, but its program comes from the command line', {skip}, async () => {
  const wired = {...robot('dog8'), wiring: {board: 'Nano', pulse: 1500, joints: {}}}, facts = await engine().build(wired)
  assert.equal(facts.joints, 8)
  await assert.rejects(engine().sketch(wired, ref.robots.dog.gait), {name: 'Problem', message: /`wiring`.*itwalks\.py sketch robot\.json gait\.json/})
})

test('a name that is C code, HTML or a path stays a name in the sketch', {skip}, async () => {
  const rename = (name, limb) => { const r = JSON.parse(JSON.stringify(robot('dog'))); if (name) r.name = name; if (limb) r.limbs[0].name = limb; return r }, gait = ref.robots.dog.gait
  const plain = (await engine().sketch(rename('Rex'), gait)).split('\n')
  for (const name of ['x\n#error INJECTED\nint evil = 1;\n//', 'back\\', '*/ evil(); /*', '</script><script>alert(1)</script>', '../../evil', 'a\rb\u2028c', '..', 'Bob "the" dog']) {
    const text = (await engine().sketch(rename(name), gait)).split('\n')
    assert.equal(text.length, plain.length, name)
    text.forEach((line, i) => { if (line !== plain[i] && !/Setup cal = \{\d+u, \{/.test(line)) { assert.ok(plain[i].includes('Rex'), line); assert.match(line, /^\/\/ [\p{L}\p{N}_ .,'()+-]{1,40}: walking gait found by itwalks/u) } })
    assert.notEqual(/cal = \{(\d+)u/.exec(text.join())[1], /cal = \{(\d+)u/.exec(plain.join())[1], 'a setup that was saved for another robot must not move this one')
  }
  const text = await engine().sketch(rename('', 'x"; evil(); //\n#error'), gait), names = /NAMES\[\] PROGMEM = "([^\n]*)";/.exec(text)[1]
  assert.match(names, /^[\p{L}\p{N}_ .-]+$/u)
  assert.equal(text.split('\n').length, plain.length)
  assert.throws(() => servo({name: 'x', torque: .3, speed: 9, mass: .01, volts: '6; evil()'}), /must be numbers/)
})

test('Walker walks as far as the exam says, stops on command and gets up again', {skip}, async () => {
  for (const n of ['dog', 'crab', 'biped']) {
    const want = ref.robots[n], w = new Walker(engine().mj, await engine().live(robot(n), want.gait))
    for (let i = 0; i < 500; i++) w.step()
    assert.ok(Math.abs(w.qpos[0] - want.runs.ideal.distance) < .15 * want.runs.ideal.distance, `${n} ${w.qpos[0]}`)
    assert.ok(!w.down && w.amps > .3 * want.runs.ideal.amps && w.amps < 2.5 * want.runs.ideal.amps_max)
    if (n === 'dog') {                        // and does what the stick says
      const v = new Walker(engine().mj, await engine().live(robot(n), {...want.gait, drive: ref.steer[0].drive})), turned = s => { v.reset(); for (let i = 0; i < 60; i++) v.step(s); return v.feel()[2] }
      assert.ok(turned([0, 0, 1, 1]) > .5 && turned([0, 0, -1, 1]) < -.5)
      turned([0, 1, 0, 1]); for (let i = 0; i < 90; i++) v.step([0, 1, 0, 1])
      assert.ok(v.qpos[1] > .1, `went ${v.qpos[1]} m to the left`)
      turned([-1, 0, 0, 1]); for (let i = 0; i < 90; i++) v.step([-1, 0, 0, 1])
      assert.ok(v.qpos[0] < -.1, `went ${v.qpos[0]} m`)
      v.delete()
    }
    for (let i = 0; i < 50; i++) w.step([1, 0, 0, 0])
    const x = w.qpos[0]
    for (let i = 0; i < 50; i++) w.step([1, 0, 0, 0])
    assert.ok(Math.abs(w.qpos[0] - x) < .02, `${n} moved ${w.qpos[0] - x} while told to stand`)
    w.push(4, 4)
    for (let i = 0; i < 100; i++) w.step()
    w.reset(1, 2)
    assert.ok(!w.down && w.t === 0 && w.qpos[0] === 1 && w.qpos[1] === 2)
    w.delete()
  }
})

test('the same seed gives the same gait on any number of workers, and training can be stopped', {skip, timeout: 900000}, async () => {
  const o = {budget: 700, seed: 4}, seen = [], a = await engine().train(robot('dog'), {...o, onProgress: p => seen.push(p)}), all = [a]
  for (const workers of [0, 3]) {
    const e = createEngine({mujocoUrl: url, workers})
    all.push(await e.train(robot('dog'), o))
    assert.equal(e.workers, workers)
    e.close()
  }
  for (const g of all) assert.deepEqual([g.off, g.sin, g.fb, g.freq, g.score, g.evals], [a.off, a.sin, a.fb, a.freq, a.score, a.evals])
  assert.deepEqual([...new Set(seen.map(p => p.round))], [1, 2, 3])
  assert.ok(seen.every(p => p.sample.length > 5 && p.sample[0].gait.off.length === 12 && p.bestGait.freq > 0))
  const stop = new AbortController(), t = performance.now()
  setTimeout(() => stop.abort(), 200)
  await assert.rejects(engine().train(robot('dog'), {signal: stop.signal}), {name: 'AbortError'})
  assert.ok(performance.now() - t < 2000)
})
