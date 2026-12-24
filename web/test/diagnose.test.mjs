/* The fault finder: order, dangers, texts, and the solved cases once more.  (MIT)
     node --test web/test/diagnose.test.mjs */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {CONFIRMED, SYMPTOMS, diagnose, nextQuestion} from '../diagnose.js'
import {findSupply, powerCheck, setPower} from '../power.js'

const read = f => JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', f), 'utf8'))
setPower(read('power.json'))
const SERVO = Object.fromEntries(read('servos.json').servos.map(s => [s.name, s])), IDS = SYMPTOMS.map(s => s.id)

/** A robot as the page would hand it over. */
function robot(symptom, name, count, text, facts = {}, limits = null) {
  const servo = name ? SERVO[name] : undefined, supply = text ? findSupply(text) : undefined
  if (name) assert.ok(servo, name)
  if (text) assert.ok(supply, text)
  return {symptom, limits, power: servo && supply ? powerCheck(supply, servo, count) : null, facts: {...facts, servo, count, supply}}
}
const top = q => diagnose(q).filter(d => d.first).map(d => d.id)
const limits = (level, mass = 2, leg = .14, holds = 2.6, load = .3) => ({level, mass, leg, load, joint: 'knee', max_kg: {holds, race: .7 * holds}})
const known = {weight_known: true, leg_known: true}

test('without any number: causes in the order of the solved cases, and the question that helps most', () => {
  for (const s of IDS) {
    const all = diagnose({symptom: s}), shown = all.filter(d => d.first)
    assert.ok(shown.length >= 2 && shown.length <= 3, `${s}: ${shown.length}`)
    assert.deepEqual(all.map(d => d.weight), all.map(d => d.weight).sort((a, b) => b - a))
    assert.equal(shown[0].confirmed, Math.max(...Object.entries(CONFIRMED[s]).filter(([k]) => k !== 'of').map(x => x[1])), s)
    assert.ok(!all.some(d => d.danger))
    for (const d of all) assert.match(d.why, /None of your numbers/)
    assert.ok(nextQuestion({symptom: s}).ask)
  }
  assert.equal(nextQuestion({symptom: 'hot'}).fact, 'at_once')
  assert.equal(nextQuestion({symptom: 'one_leg'}).fact, 'swap_follows')
  assert.throws(() => diagnose({symptom: 'sings'}), /unknown symptom/)
  assert.throws(() => nextQuestion({}), /unknown symptom/)
})

test('numbers go before counts', () => {
  assert.equal(top(robot('sinks', 'MG996R', 12, '4 AA', known, limits('race')))[0], 'supply')
  assert.equal(top(robot('sinks', 'MG996R', 12, '2S LiPo 2200 mAh 25C, 6 V 20 A BEC', known, limits('sinks', 3.4, .2, 2.1, 1)))[0], 'overload')
  // measured beats computed: the estimate says weak, the meter says fine
  const q = robot('sinks', 'MG996R', 12, '4 AA', {...known, volts_rest: 6, volts_standing: 5.8}, limits('doubtful'))
  assert.equal(top(q)[0], 'overload')
  assert.ok(!top(q).includes('supply'))
})

test('the supply in one piece or in two', () => {
  const q = robot('resets', 'SG90', 12, '4 AA through the Arduino'), {supply, ...rest} = q.facts, two = {...q, facts: {...rest, source: supply.source, between: supply.between}}
  assert.deepEqual(diagnose(two), diagnose(q))
  assert.deepEqual(nextQuestion(two), nextQuestion(q))
})

test('where the volts get lost', () => {
  const at = (text, volts_battery, volts_standing, volts_rest) => top(robot('sinks', 'SG90', 12, text, {volts_battery, volts_standing, volts_rest}))[0]
  assert.equal(at('two 18650, 6 V 20 A buck', 8, 2.5, 6), 'regulator')                    // Arduino 527490
  assert.equal(at('5 V 10 A adapter', 5.1, 4, 5.1), 'wires')                              // like Arduino 581984
  assert.equal(at('4 AA', 3.4, 3.3, 6), 'supply')
  assert.match(diagnose(robot('sinks', 'DS3225SG', 12, '5 V 30 A adapter', {volts_rest: 5, volts_standing: 4.9})).find(d => d.id === 'supply').why, /our table needs 7.4 V/)
  assert.ok(!diagnose(robot('sinks', 'SG90', 12, '4 AA')).some(d => d.id === 'regulator'), 'no regulator, no regulator fault')
})

test('danger comes first and stops every test that needs power', () => {
  const free = /^(?:Unplug|Leave the battery unplugged|Switch off and unplug|Only after the danger above is fixed: )/
  for (const s of IDS) for (const text of ['3S LiPo 2200 mAh 25C', '4 AA through the Arduino']) {
    const q = robot(s, 'MG996R', 12, text), all = diagnose(q)
    assert.ok(all[0].danger && all[0].first && all[0].weight === 1, `${s} ${text}`)
    for (const d of all) assert.match(d.test, free, `${s} ${text} ${d.id}`)
    assert.ok(!/volts_|_ok|touch|swap/.test(nextQuestion(q)?.fact ?? ''), 'asks for nothing that needs power')
  }
  const smoke = diagnose({symptom: 'hot', facts: {at_once: true}})
  assert.deepEqual([smoke[0].id, smoke[0].danger], ['polarity', true])
  assert.match(SYMPTOMS.find(s => s.id === 'hot').before, /^Unplug the battery now/)
})

test('our own guess of the weight is called a guess and proves less', () => {
  const of = facts => diagnose({symptom: 'sinks', limits: limits('sinks'), facts}).find(d => d.id === 'overload')
  assert.match(of({}).why, /our guess, not yours/)
  assert.doesNotMatch(of(known).why, /guess/)
  assert.match(of({weight_known: true}).why, /leg length is our guess/)
  assert.ok(of({}).weight < of(known).weight)
  assert.match(diagnose({symptom: 'sinks', limits: {level: 'sinks', mass: 2, leg: .3, max_kg: null}}).find(d => d.id === 'overload').fix, /even the bare robot is too heavy/)
})

test('one test separates the causes of a bad leg', () => {
  assert.equal(top({symptom: 'one_leg', facts: {swap_follows: true}})[0], 'servo')
  assert.equal(top({symptom: 'one_leg', facts: {swap_follows: false}})[0], 'horn')
  assert.ok(!top({symptom: 'one_leg', facts: {swap_follows: false}}).includes('servo'))
  assert.equal(top({symptom: 'shakes', facts: {touch_stops: true}})[0], 'play')
  assert.equal(top({symptom: 'resets', facts: {brain_ok: true}})[0], 'brain')
})

test('questions: not twice, not what the visitor cannot answer', () => {
  const seen = new Set(), facts = {skip: []}
  for (let q; (q = nextQuestion({symptom: 'sinks', facts}));) { assert.ok(!seen.has(q.fact)); seen.add(q.fact); facts.skip.push(q.fact) }
  assert.equal(seen.size, 6)
  assert.equal(nextQuestion({symptom: 'sinks', facts: {servo: SERVO.SG90, supply: findSupply('4 AA'), volts_standing: 3, ...known, lifted_ok: true}}), null)
})

test('solved cases: the confirmed cause is among the first three', () => {
  // The lists were made from these cases, so this only guards against breaking them. It does not prove that the finder is right about new ones.
  // Weight, leg and volts are from the threads where they were told; the level of `limits`, some volts and the answers to our questions are filled in to fit.
  for (const [id, cause, q] of [
    ['Arduino 479774', 'overload', robot('sinks', 'S3003', 8, '6 V NiMH 2000 mAh', known, limits('sinks', .91, .127, .6, 1))],
    ['Arduino 492845', 'overload', robot('sinks', 'SG90', 12, '5 V 14 A adapter', {volts_rest: 5, volts_standing: 4.6}, limits('doubtful'))],
    ['Arduino 849894', 'supply', robot('shakes', 'MG996R', 12, '4 AA')],
    ['Arduino 527490', 'regulator', robot('sinks', 'SG90', 18, 'two 18650, 6 V 20 A buck', {volts_battery: 8, volts_rest: 6, volts_standing: 2.5})],
    ['Arduino 576000', 'supply', robot('sinks', 'DS3218', 4, null, {volts_standing: 4})],
    ['Arduino 581984', 'wires', robot('sinks', 'DS3218', 2, '5 V 10 A adapter', {volts_rest: 5.1, volts_standing: 4.6, volts_battery: 5.1})],
    ['Arduino 1011633', 'supply', robot('resets', 'SG90', 4, '9 V block')],
    ['Arduino 651321', 'code', robot('one_leg', 'SG90', 18, null, {alone_ok: true})],
    ['Arduino SE 48020', 'arduino', robot('resets', 'SG90', 6, 'USB through the Arduino')],
    ['ZeroBug', 'brain', robot('resets', null, 20, null, {volts_standing: 3, volts_rest: 4})],
    ['PiDog 4997', 'servo', robot('resets', null, 12, null, {swap_follows: true})],
    ['PiDog 1557', 'servo', robot('one_leg', null, 12, null, {alone_ok: false})],
    ['PiDog 1430', 'play', robot('shakes', null, 12, null, {touch_stops: true})],
    ['RoboDog falls', 'gait', robot('falls', 'MG996R', 12, null, {}, limits('race'))],
  ]) assert.ok(top(q).includes(cause), `${id}: ${cause} not in ${top(q)}`)
})

test('texts: short, plain, no dashes, no gaps, for every mix of facts', () => {
  const yes = [undefined, true, false], power = ['4 AA', '3S LiPo 2200 mAh 25C', '2S LiPo 5000 mAh 30C, 6 V 20 A buck', '4 AA through the Arduino', null]
  for (const s of IDS) for (const text of power) for (const L of [null, limits('sinks'), limits('race')]) for (const a of yes) for (const b of yes) {
    const q = robot(s, 'MG996R', 12, text, {lifted_ok: a, touch_stops: a, swap_follows: b, alone_ok: b, brain_ok: a, at_once: b}, L), all = diagnose(q)
    assert.ok(all.filter(d => d.first).length <= 3 && all[0].first)
    assert.equal(new Set(all.map(d => d.id)).size, all.length)
    for (const d of all) {
      assert.ok(d.weight >= 0 && d.weight <= 1 && d.confirmed <= d.of)
      for (const k of ['cause', 'why', 'test', 'fix']) {
        assert.ok(d[k].length > 10 && d[k].length < 620, `${s} ${d.id} ${k}: ${d[k].length}`)
        assert.doesNotMatch(d[k], /undefined|NaN|null|Infinity|\u2014|\u2013|  /, `${s} ${d.id} ${k}: ${d[k]}`)
      }
    }
    nextQuestion(q)
  }
})

// ---- found by the check of 25 Dec 2026

test('measured over-voltage is a danger, also when nobody told us the battery', () => {
  const [d] = diagnose(robot('hot', 'MG996R', 12, null, {volts_rest: 8.2, volts_standing: 7.9}))
  assert.deepEqual([d.id, d.danger], ['volts', true]); assert.match(d.why, /You measured 8.2 V.*6.6 V at most/); assert.match(d.fix, /at most 6.6 V/)
  assert.ok(diagnose(robot('resets', 'MG996R', 12, '2S LiPo, 6 V 20 A buck', {volts_rest: 8.1}))[0].danger, 'a regulator that is set wrong')
  assert.ok(!diagnose(robot('hot', 'MG996R', 12, null, {volts_rest: 6, volts_standing: 5.8})).some(x => x.danger))
})

test('no test and no fix that can hurt', () => {
  for (const s of IDS) for (const text of [null, '4 AA', '9 V block', '2S LiPo, 5 A buck']) for (const d of diagnose(robot(s, 'MG996R', 12, text))) {
    const what = `${s} ${text} ${d.id}`
    if (/multimeter to DC volts. Push|DC volts, red lead/.test(d.test)) assert.match(d.test, /V socket, never in the A socket/, what)          // in the A socket the meter shorts the battery
    assert.doesNotMatch(d.test, /charge it fully/, what)                                                                                       // it can be alkaline
    if (/uF capacitor/.test(d.fix)) assert.match(d.fix, /double the volts/, what)
    if (/LiPo of about/.test(d.fix)) assert.match(d.fix, /fuse.*charger/, what)
  }
  assert.match(SYMPTOMS.find(s => s.id === 'hot').before, /Never charge or press a swollen battery/)
})

test('too many volts are no sign of too few, and a thin margin points to the regulator', () => {
  assert.notEqual(top(robot('sinks', 'S3003', 8, '6 V NiMH 2000 mAh'))[0], 'supply')                // Arduino 479774: it was the legs
  assert.equal(top(robot('sinks', 'SG90', 18, 'two 18650, 20 A buck'))[0], 'regulator')            // Arduino 527490, without the measured volts
  assert.ok(top(robot('sinks', 'SG90', 18, '2S 1000 mAh 20C, regulator')).includes('regulator'), 'amps not told')
  assert.ok(top(robot('shakes', 'SG90', 12, '2S LiPo, 10 A BEC, breadboard')).includes('wires'))
})
