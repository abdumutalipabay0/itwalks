/* Batteries, regulators and wires.  (MIT)     node --test web/test/power.test.mjs */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {setPower, realRobots, findSupply, supplyText, underLoad, powerCheck, voltsLimit, strengthAt, wireOhms} from '../power.js'

const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')), data = read('../power.json')
setPower(data)
const servos = Object.fromEntries(read('../servos.json').servos.map(s => [s.name, s])), {MG996R, SG90, DS3218} = servos
const within = (v, a, b, what = '') => assert.ok(v >= a && v <= b, `${what} ${v} is not in ${a} to ${b}`)

// every battery text of the 93 collected questions, as it stands there; null: it does not say enough
const TYPED = {
  '6 V NiMH 2000 mAh': '5 AA NiMH cells 2000 mAh', '3xAA, then PC supply 5 V 14 A': 'lab or PC supply 5 V 14 A | 3 AA alkaline cells', '7.2 V NiMH or LiPo 2400 mAh': '7.2 V NiMH pack | 2S LiPo 2400 mAh',
  '6 V wall adapter, 1000 mA': 'wall adapter 6 V 1 A', '2S LiPo 2600 mAh': '2S LiPo 2600 mAh', '8 AA in two groups': '2 x 4 AA alkaline cells side by side', '40 A supply': null,
  '3S LiPo 3000 mAh from another build': '3S LiPo 3000 mAh', LiPo: null, '2S LiPo or 2 Li-ion': '2S LiPo | 2 Li-ion cells in a row', 'three 9 V blocks': '3 x 9 V block side by side', '2S 5000 mAh 20C': '2S LiPo 5000 mAh',
  'four AA': '4 AA alkaline cells', '2S LiPo 5200 mAh 30C, 20 A step-down': '2S LiPo 5200 mAh, through a step-down converter 20 A', '2S LiPo': '2S LiPo', '4 AA': '4 AA alkaline cells', '8 NiMH AA 2600 mAh': '8 AA NiMH cells 2600 mAh',
  '2S 6000 mAh 25C or 3S 3000 mAh 75C': '2S LiPo 6000 mAh | 3S LiPo 3000 mAh', 'LiFe 6.6 V': '2S LiFe', '2S 5200 mAh 50C, 12 A buck': '2S LiPo 5200 mAh, through a step-down converter 12 A',
  'two 3S LiPo, 5 A buck': '2 x 3S LiPo side by side, through a step-down converter 5 A', '3S': '3S LiPo', '2S 5000 mAh 40C': '2S LiPo 5000 mAh', '4 AA, then PC supply': '4 AA alkaline cells', '4 NiMH AA 3000 mAh': '4 AA NiMH cells 3000 mAh',
  '4 AAA or 9 V block': '4 AAA alkaline cells | 9 V block', '4 AA per 3 servos': '4 AA alkaline cells, straight to the servos, one for every 3 servos', undecided: null,
  'two 18650, 20 A buck': '2 18650 cells in a row, through a step-down converter 20 A', '6 V NiMH 2300 mAh or 7.2 V LiPo': '5 AA NiMH cells 2300 mAh | 2S LiPo',
  '4S or 6S, two 20 A bucks': '4S LiPo, through 2 x step-down converter 20 A | 6S LiPo, through 2 x step-down converter 20 A', 'SY8205 converter': null, 'two packs of 8 AA': '2 x 8 AA alkaline cells side by side',
  '1 A power bank or 2x 18650': 'power bank 5 V 1 A | 2 18650 cells in a row', 'LiFe 6.6 V 2000 mAh': '2S LiFe 2000 mAh', 'wants under 500 g': null, '8 AA in series': '8 AA alkaline cells', '4 AA, 6 V': '4 AA alkaline cells',
  '7.2 V NiMH 2400 mAh, then a drill pack': '7.2 V NiMH pack 2400 mAh', '7.4 V LiPo': '2S LiPo', '3S LiPo, 9 A buck': '3S LiPo, through a step-down converter 9 A', '5 V 9 A supply': 'wall adapter 5 V 9 A',
  '2S 1000 mAh 20C, regulator': '2S LiPo 1000 mAh, through a step-down converter', 'LiPo?': null, '12 Eneloop AA': '12 AA NiMH cells', several: null, '6 V 3 A supply': 'wall adapter 6 V 3 A', '5 V 3 A pack': 'power bank 5 V 3 A',
  'one Li-ion cell 5000 mAh, five boosters': '1 Li-ion cell 5000 mAh, through 5 x step-up converter', '2S 8000 mAh': '2S LiPo 8000 mAh', 'power bank, 12 V or 2x 18650': 'power bank 5 V 2.1 A | 2 18650 cells in a row', '18650 or NiMH': null,
  'two Li-ion 2200 mAh in series': '2 Li-ion cells in a row 2200 mAh', '5 V 2.5 A charger': 'USB charger 5 V 2.5 A', 'from the Uno': 'USB port, through the Arduino', '5.3 V': null, 'two 2S LiPo in parallel': '2 x 2S LiPo side by side', '7.4 V': '2S LiPo',
  '2x 18650': '2 18650 cells in a row', '7.2 V NiCd RC pack': '7.2 V NiCd pack'}
const short = f => f && [f, ...f.others].map(x => x.read.replace(', straight to the servos', x.per ? ', straight to the servos' : '')).join(' | ')

test('every battery text from the questions is understood, or refused', () => { for (const [text, want] of Object.entries(TYPED)) assert.equal(short(findSupply(text)), want, text) })

test('other spellings', () => {
  for (const [text, want] of Object.entries({'4xAA': '4 AA alkaline cells', 'AA x4': '4 AA alkaline cells', 'four rechargeable AA': '4 AA NiMH cells', '7,4 V LiPo 5,000 mAh': '2S LiPo 5000 mAh', '3 cell lipo 2.2Ah': '3S LiPo 2200 mAh', '9V battery': '9 V block',
    '2s lipo 2200mah with UBEC 5A 6V': '2S LiPo 2200 mAh, through a BEC 6 V 5 A', '3S 2200mAh, XL4015 set to 6V': '3S LiPo 2200 mAh, through a step-down converter 6 V 5 A', '2S LiPo, 2 x 5V 5A UBEC': '2S LiPo, through 2 x BEC 5 V 5 A',
    '9V for the Arduino, 4 AA for the servos': '4 AA alkaline cells', '5V 3A adapter through the Arduino': 'wall adapter 5 V 3 A, through the Arduino', '2 18650 in parallel': '2 18650 cells side by side', '4 AA through a breadboard': '4 AA alkaline cells, through a breadboard or thin jumper wires'}))
    assert.equal(short(findSupply(text)), want, text)
  for (const text of ['', null, undefined, 'AA', '18650', '6V', '12V', 'batteries', 'my cat', '100 AA', 'car battery', '12V lead acid', 'BEC 5V 3A', '0S LiPo', 'LiPo 1500mah', '3x 9V in series', '4 D cells']) assert.equal(findSupply(text), null, String(text))
})

test('what we had to assume is said', () => {
  assert.match(findSupply('2S LiPo').unsure.join(), /Size of the pack not given/)
  assert.match(findSupply('8 AA').unsure.join(), /in one row, 12 V/)
  assert.match(findSupply('2x18650 9900mAh').unsure.join(), /No 18650 holds 9900/)
  assert.deepEqual(findSupply('2S LiPo 2200 mAh').unsure, [])
})

test('cells fall as they did on the bench', () => {
  const one = {name: 'load', volts: 4.8, torque: 1, speed: 6, amps: 50}, at = (text, amps) => underLoad(findSupply(text), one, 1, amps, {wires: {awg: 12, meters: .1}}).volts_at_servo
  within(at('4 AA NiMH', 1.2), 4.43, 4.75, 'four Eneloop at 1.2 A')              // stefanv: 4.43 to 4.68 V
  within(at('4 AA', 2) / 4, .85, 1.05, 'alkaline AA at 2 A')                       // lygte-info: 0.99 V without a holder
  within(at('9 V block', .2), 6.3, 7.5, '9 V block at 0.2 A')                      // lygte-info: 6.5 V at 0.1 Ah used, 7.7 V before
  within(at('two 18650', 5) / 2, 3.1, 3.5, '18650 at 5 A')                         // lygte-info: NCR18650B 3.35 V half empty
  within(underLoad(findSupply('4 AA'), one, 1, 2).minutes, 6, 12, 'alkaline AA at 2 A, minutes')
})

test('volts and amps fit together', () => {
  for (const text of ['4 AA', '9 V block', '2S LiPo 2200 mAh', '2S LiPo, 10 A buck 6 V', '5 V 3 A adapter', 'two 18650', '4 AA through a breadboard'])
    for (const servo of [SG90, MG996R, DS3218]) {
      let last = Infinity
      for (const amps of [.5, 1, 2, 4, 8, 16, Infinity]) {
        const u = underLoad(findSupply(text), servo, 12, amps), what = `${text} ${servo.name} ${amps}`
        assert.ok(u.volts_at_servo <= last + 1e-9, what); last = u.volts_at_servo                                           // more load, never more volts
        for (const v of [u.volts_at_servo, u.strength, u.amps, u.battery_amps]) assert.ok(Number.isFinite(v) && v >= 0, what)
        assert.ok(u.amps <= amps + .01, what)
        assert.ok(u.range.volts[0] <= u.volts_at_servo && u.volts_at_servo <= u.range.volts[1] && u.range.strength[0] <= u.strength && u.strength <= u.range.strength[1], what)
      }
    }
})

test('strength at other volts: straight lines between measured points, else the volts, above the table half of what they promise', () => {
  const s = {volts: 6, torque: 1, speed: 6, volts_max: 8}, at = [[4, .5], [6, 1], [7, 1.2]], near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} ${b}`)
  for (const [a, v, want] of [[null, 3, .5], [null, 7, 1 + .5 / 6], [null, 9, 1 + 1 / 6], [at, 2, .25], [at, 5, .75], [at, 6.5, 1.1], [at, 12, 1.2 * (1 + .5 / 7)]]) near(strengthAt(a ? {...s, at: a} : s, v), want, `${a} at ${v} V`)
  near(strengthAt(MG996R, 5), .776 / .96, 'one MG995 on a scale: 7.9 kg cm at 5 V, 9.8 at 6')
})

test('each limit has its name', () => {
  const load = (text, servo, n, amps, how) => underLoad(findSupply(text), servo, n, amps, how)
  assert.equal(load('4 AA', MG996R, 12, 5).limit, 'battery')
  assert.equal(load('2S LiPo 5000 mAh', MG996R, 12, 5).limit, 'over-voltage')
  assert.equal(load('2S LiPo 5000 mAh, 5 A buck 6 V', MG996R, 12, 8).limit, 'regulator')
  assert.equal(load('5 V 20 A bench supply', MG996R, 12, 10, {wires: {awg: 26, meters: .5}}).limit, 'wires')
  assert.equal(load('5 V 14 A PC supply', SG90, 12, 2).limit, null)
  const off = load('6 V 1 A adapter', MG996R, 18, 8)
  assert.ok(off.shuts_down && off.minutes === null && !/About .* V at the servos/.test(off.says.join()))
  assert.equal(load('5 V 9 A supply', MG996R, 12, 5).minutes, null)
  assert.ok(load('2S LiPo, 10 A BEC 6 V', MG996R, 8, Infinity, {moment: true}).volts_at_servo >= load('2S LiPo, 10 A BEC 6 V', MG996R, 8, Infinity).volts_at_servo)       // a peak is easier than a lasting load
})

test('the answers people got in the forums', () => {
  const says = (text, servo, n) => powerCheck(findSupply(text), servo, n)
  assert.equal(says('four AA', MG996R, 12).verdict, 'no')
  assert.equal(says('4 AA', MG996R, 18).verdict, 'no')
  assert.equal(says('5 A buck, two 3S LiPo', MG996R, 18).verdict, 'no')
  assert.equal(says('5 V 14 A PC supply', SG90, 12).verdict, 'ok')
  const over = says('2S 8000 mAh', MG996R, 18)
  assert.equal(over.verdict, 'danger'); assert.match(over.why, /Too many volts: 8.4 V/); assert.match(over.fix[0], /BEC or converter/)
  const third = says('two 18650, 20 A buck', SG90, 18)                               // solved in the thread by a third cell
  assert.equal(third.verdict, 'tight'); assert.match(third.fix.join(), /One more cell/)
  assert.equal(says('from the Uno', SG90, 4).verdict, 'danger')
  assert.match(says('2S LiPo 2200 mAh, 5 V 5 A BEC, on a breadboard', SG90, 12).fix.join(), /fuse/)
  assert.equal(says('4 AA through a breadboard', MG996R, 12).verdict, 'danger')
})

test('a danger never gets lost, and quickPower is used', () => {
  const quick = {stand: 1, walk: [2, 3], peak: [3, 4], stall: 19}, c = powerCheck(findSupply('2S LiPo 2200 mAh, 15 A BEC 6 V'), MG996R, 12, quick)
  assert.equal(c.verdict, 'ok'); assert.deepEqual([c.stand.amps, c.walk.amps, c.most.walk.amps], [1, 2, 3])      // the lower end decides, the upper one warns
  for (const s of Object.values(servos)) for (const text of ['2S LiPo', '3S LiPo', '4S LiPo', '8 AA', '12 V 5 A adapter']) {
    const x = findSupply(text), {verdict} = powerCheck(x, s, 12), full = x.source.volts[1]
    if (full > 1.4 * voltsLimit(s).volts) assert.equal(verdict, 'danger', `${text} ${s.name}`)
  }
})

/** Amps as quickPower() gives them, without physics: x is how much of its strength a servo needs just to stand. */
const quickOf = (s, n, x = .3) => {
  const all = n * Math.max(s.stall_amps || 0, (s.listed ?? s.torque) * s.speed / s.volts / (s.stall_amps ? .85 : .55)), one = all / n, idle = s.idle ? s.idle.map(a => a / one) : [.14, .36], at = (k, share) => all * (idle[k] + (1 - idle[k]) * share)
  return {stand_range: [all * (.01 + .3 * x), all * (.01 + x)], stand: all * (.01 + x), walk: [at(0, .14), at(1, .22)], peak: [at(0, .24), at(1, .43)], stall: all}
}
test('robots that walk: never "no" and never "danger"; supplies that failed: never "ok"', () => {
  // Built robots and questions of the research notes. The rule was changed with these cases in view, so this only guards against breaking it
  const rows = JSON.parse(fs.readFileSync(new URL('../power.json', import.meta.url), 'utf8')).real.robots, strong = {name: 'sold as 35 kg', volts: 6, torque: 2.43, speed: 7.5, stall_amps: 3.8, volts_max: 6}      // Yertle's servo, measured by a tester
  for (const r of rows) { const s = servos[r.servo] || strong, c = powerCheck(findSupply(r.supply), s, r.n, quickOf(s, r.n)); assert.match(c.verdict, /ok|tight/, `${r.who}: ${c.why}`); assert.match(r.url, /^https:/) }
  for (const [name, n, text] of [['PDI-6221MG', 18, '6 V 1 A adapter'], ['MG996R', 18, '4 AA'], ['MG90S', 12, '4 AA'], ['MG995', 18, '4 AA'], ['SG90', 12, '4 NiMH AA 3000 mAh'], ['MG90S', 18, '12 V 5 A adapter through a 5 V 4 A buck'], ['SG90', 18, 'two 18650 through a 20 A buck set to 6 V'],
    ['MG995', 18, '5 V 9 A adapter'], ['MG995', 18, '3S LiPo through a 5 A buck set to 6 V'], ['SG90', 12, '4 AA through a LM2596'], ['SG90', 8, '4 AA']]) { const c = powerCheck(findSupply(text), servos[name], n, quickOf(servos[name], n)); assert.notEqual(c.verdict, 'ok', `${n} ${name} on ${text}`) }
  assert.deepEqual(realRobots(servos.MG996R, 18).map(r => r.n), [18, 18]); assert.equal(realRobots(servos.SG90, 12)[0].servo, 'SG90'); assert.deepEqual(realRobots(servos.STS3215, 12), []); assert.deepEqual(realRobots(servos.SG90, 2), [])
})

test('what we advise passes our own check', () => {
  for (const s of Object.values(servos)) for (const n of [4, 8, 12, 18]) {
    const fix = powerCheck(findSupply('4 AAA'), s, n).fix.find(f => /LiPo of about/.test(f)), m = fix?.match(/a (\dS) LiPo of about (\d+) mAh and a BEC or converter that gives ([\d.]+) V and (\d+) A/)
    if (!m) continue
    const text = `${m[1]} LiPo ${m[2]} mAh, BEC ${m[3]} V ${m[4]} A`, c = powerCheck(findSupply(text), s, n)
    // 45 to 67 A lose something in any wire: then it may be tight, as long as it is not weak (70%)
    assert.ok(c.verdict === 'ok' || c.verdict === 'tight' && (c.most.walk.minutes < 5 || c.most.walk.strength >= .7), `${n} x ${s.name}, ${text}: ${c.verdict}, ${c.why}`)
  }
})

test('power.json: every number has a basis and a source that exists', () => {
  const used = new Set()
  for (const part of ['cells', 'holders', 'supplies', 'between']) for (const [name, x] of Object.entries(data[part])) {
    if (typeof x === 'string') continue
    assert.ok(['measured', 'sheet', 'estimate'].includes(x.basis), name)
    if (x.basis !== 'estimate') assert.ok(x.from.length, name)
    for (const f of x.from) { assert.ok(data.sources[f], f); used.add(f) }
  }
  for (const [name, x] of Object.entries(data.servo_volts)) if (/^(MG|DS|STS|XL)/.test(name)) { assert.ok(data.sources[x[2]], name); assert.ok(servos[name], name) }
  for (const s of Object.values(data.sources)) assert.ok(/^https:\/\//.test(s.url) && s.read)
  assert.ok(!/\u2014/.test(JSON.stringify(data) + fs.readFileSync(new URL('../power.js', import.meta.url), 'utf8')), 'no em dashes')
  assert.ok(Math.abs(wireOhms(22, .5) - .0529) < 1e-9)
  assert.equal(supplyText(findSupply('4 AA')), '4 AA alkaline cells, straight to the servos')
})

// ---- found by the check of 25 Dec 2026: each of these once gave a beginner a dangerous or a wrong answer

const verdict = (text, servo = MG996R, n = 12) => powerCheck(findSupply(text), servo, n)

test('a regulator that is not there does not make a LiPo safe', () => {
  for (const text of ['2S LiPo without a regulator', '2S LiPo, no buck', "2S LiPo, don't have a BEC", '2S LiPo, don\u2019t have a buck', '2S LiPo directly, do I need a regulator?', '2S LiPo instead of a buck converter', '2S LiPo, regulator is missing',
    '2S LiPo, 5V 3A BEC for the Arduino', '2S LiPo with a 5 A UBEC powering the Arduino']) {
    const c = verdict(text)
    assert.equal(findSupply(text).between.kind, 'straight', text); assert.equal(c.verdict, 'danger', text); assert.match(c.why, /Too many volts: 8.4 V/, text)
  }
  for (const text of ['I have no idea, 2S LiPo with 10A BEC', '2S LiPo, no breadboard, 10 A BEC', '2S LiPo, 5V BEC for Arduino and servos']) assert.equal(findSupply(text).between.kind, 'bec', text)
  assert.equal(findSupply('4 AA, not through the Arduino').between.kind, 'straight')
})

test('a board behind the regulator is still a danger', () => {
  assert.match(verdict('2S LiPo 2200 mAh, 5 V 5 A BEC, on a breadboard', SG90).dangers.join(), /breadboard is good for about 1 A/)
  assert.match(verdict('2S LiPo, 5 V buck into the Arduino 5V pin', SG90).dangers.join(), /through the Arduino: it gives about 0.5 A/)
})

test('volts are read as they are, not lower', () => {
  const full = text => findSupply(text).source.volts[1]
  assert.equal(full('12 V power bank'), 12); assert.equal(full('power bank 12V 2A'), 12); assert.equal(full('USB-C PD trigger 9V'), 9); assert.equal(full('power bank'), 5.1)
  assert.equal(full('4 AA li-ion'), 16.8); assert.equal(full('2 x 14500'), 8.4); assert.equal(findSupply('4 AA lithium'), null)                // 1.5 or 3.7 V, we do not know
  assert.equal(full('11.1V Li-ion pack'), 12.6); assert.equal(full('7.4 V Li-ion 5200 mAh'), 8.4); assert.equal(full('2 x 3.7V 18650 in series'), 8.4)
  assert.equal(full('two 7.4V LiPo in series'), 16.8); assert.equal(full('8.4 V battery'), 8.4); assert.equal(full('12V LiPo'), 12.6)
  assert.equal(full('4 x 18650 2 in series 2 in parallel'), 8.4); assert.equal(findSupply('two 18650 30A').source.type, 'li-ion strong')
})

test('a 9 V block is too many volts at rest and too weak under load, and no converter saves it', () => {
  for (const s of [SG90, MG996R]) {
    const c = verdict('9 V block', s)
    assert.equal(c.verdict, 'danger'); assert.match(c.why, /9.6 V.*also too weak/); assert.match(c.fix[0], /Do not use a 9 V block/)
  }
  within(underLoad(findSupply('9 V block'), {name: 'x', volts: 4.8, torque: 1, speed: 6, amps: 50}, 1, .1).volts_at_servo, 6.7, 7.5, 'lygte-info: 7.2 V at 0.1 A, 0.1 Ah used')
})

test('fuse, wires and charger are among the first two lines, also when we are the ones who say LiPo', () => {
  for (const s of Object.values(servos)) for (const n of [4, 12, 18]) for (const text of ['4 AA', '9 V block', '2S LiPo', '2S LiPo, 5 A buck', 'two 18650', '3S LiPo 2200 mAh through the Arduino', '5 V 3 A adapter', '7.2 V NiMH pack', '2S LiFe', '2S LiPo, buck, breadboard']) {
    const c = powerCheck(findSupply(text), s, n), what = `${text} ${n} ${s.name}`, says = c.fix.join(' ')
    if (/^(?:lipo|li-ion|life)$/.test(findSupply(text).source.kind) || /LiPo of about/.test(says)) assert.match(c.fix.slice(0, 2).join(' '), /(?:a fuse of about [\d.]+ A|its own fuse).* charger, and stay with it/, what)
    if (c.dangers.length) assert.ok(c.fix.length, what)
    if (/converter that gives/.test(says)) assert.match(says, /Measure its volts before you connect a servo/, what)
    assert.doesNotMatch([c.why, ...c.dangers, ...c.fix].join(' '), /undefined|NaN|null|Infinity|Many do it|two that share/, what)
    const m = says.match(/a fuse of about ([\d.]+) A close to its plus side, power wires of (\d+) AWG/)
    if (m) assert.ok(data.wires.awg[m[2]][1] >= +m[1], `${what}: the wire must outlast the fuse`)
  }
  assert.match(verdict('two 2S LiPo in parallel').fix.join(), /side by side only when they are the same type and equally full/)
})

test('no advice above what a servo is made for, and no limit above what we know', () => {
  assert.match(verdict('2S LiPo', servos['XL330-M288']).fix[0], /gives 5 V/)                       // 5 V recommended, 6 V is the end
  assert.match(verdict('2S LiPo, 12 V boost', SG90).fix[0], /gives 5 V/)
  assert.equal(voltsLimit(servos.MG90S).volts, 6); assert.equal(voltsLimit({name: '35 kg cm servo', volts: 7.4, torque: 3}).volts, 7.4)
  assert.equal(verdict('2S LiPo 5000 mAh', {name: '35 kg cm servo', volts: 7.4, torque: 3.4, speed: 9.5}).verdict, 'tight')
})

test('"then" means now, and 7.4 V for a 12 V servo is not called weak amps', () => {
  assert.equal(findSupply('4 AA, then a wall adapter 5 V 10 A').source.kind, 'adapter')
  assert.match(findSupply('4 AA, then PC supply').unsure.join(), /supply you had before/)
  assert.match(verdict('7.4 V LiPo', servos['STS3215-12V'], 14).why, /Too few volts for STS3215-12V: it needs 12 V/)
})

test('unknown amps are said first, not "enough to walk"', () => assert.match(verdict('one Li-ion cell 5000 mAh, five boosters', SG90).why, /We do not know that/))
