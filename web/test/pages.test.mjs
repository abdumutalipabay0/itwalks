/* Sums and links of the quiet pages.  (MIT)      node --test web/test/pages.test.mjs */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {amps, askLink, askServo, inKg, issueLink, lifted, liftSays, listingOf, sourceOf} from '../pages.js'

const here = path.dirname(fileURLToPath(import.meta.url)), read = f => fs.readFileSync(path.join(here, f), 'utf8'), {servos} = JSON.parse(read('../servos.json'))

test('links into the tool keep the question and change only the servo', () => {
  assert.equal(askLink('MG996R'), 'lab.html#ask=dog12,MG996R')
  assert.equal(askLink('DS3218', '#ask=hexapod18,MG90S,2kg,14cm'), 'lab.html#ask=hexapod18,DS3218,2kg,14cm')
  assert.equal(askLink('MG996R@70%', '#ask=spotmicro,20kg'), 'lab.html#ask=spotmicro,MG996R@70%25')
  assert.equal(askLink('DS3218', '#ask=dog12,MG996R,,,2S+LiPo%3B+UBEC+5+A'), 'lab.html#ask=dog12,DS3218,,,2S+LiPo%3B+UBEC+5+A')      // the supply stays
  for (const odd of ['#race=zabc', '#ask=', '#ask=dog12', '#ask=a,b,c,d,e,f', '#ask="><b>,x']) assert.equal(askLink('SG90', odd), 'lab.html#ask=dog12,SG90', odd)
  assert.deepEqual(['#ask=dog12,MG996R@70%25,2kg', '#ask=dog12,20kg', '#ask=dog12,MG996R@70%,2kg', '#ask=dog12,%ff', ''].map(askServo), ['MG996R', '20kg', 'MG996R', '', ''])
})

test('the bottle test', () => {
  assert.equal(lifted({lifts: [600], arm: 10}), 6)
  assert.equal(lifted({lifts: [600, null, 620], arm: 10, stickGrams: 8, stickCm: 20}), 6.28)
  for (const o of [{lifts: [null], arm: 10}, {lifts: [600], arm: null}, {lifts: [600], arm: 0}]) assert.equal(lifted(o), null)
  assert.match(liftSays(6.3, 7.9, 'MG996R').text, /80%.*Weaker/); assert.match(liftSays(2, 7.9, 'x').text, /Far below/); assert.match(liftSays(8, 7.9, 'x').text, /As good/)
  assert.ok(liftSays(79, 7.9, 'x').odd && liftSays(.0079, 7.9, 'x').odd && !liftSays(6, null).odd && liftSays(6000, null).odd)
})

test('the form is filled by its own field names, and nothing else gets in', () => {
  const ids = [...read('../../.github/ISSUE_TEMPLATE/servo-test.yml').matchAll(/^ {4}id: (\w+)/gm)].map(m => m[1]), u = new URL(issueLink({servo: 'MG996R & x', lifts: '600, 620', arm: '10', stick: '8 g, 20 cm', volts: '5', copies: '1', shop: ''}))
  assert.equal(u.origin + u.pathname, 'https://github.com/abdumutalipabay0/itwalks/issues/new')
  assert.equal(u.searchParams.get('servo'), 'MG996R & x')
  for (const k of u.searchParams.keys()) assert.ok(['template', 'title', ...ids].includes(k), k)
})

test('every number in the table has a link or the word estimate', () => {
  for (const s of servos) {
    for (const what of ['torque', 'speed', 'mass', 'size', 'volts']) { const x = sourceOf(s, what); assert.ok(x && (x.url || x.basis === 'estimate' && /^Estimate/.test(x.read)), `${s.name} ${what}`) }
    if (s.measured) assert.ok(sourceOf(s, 'measured').url, s.name)
    if (s.stall_amps) assert.ok(sourceOf(s, 'stall_amps').url, s.name)
    assert.ok(listingOf(s).url, s.name)
  }
  assert.equal(inKg('It could be 0.86 N m.'), 'It could be 8.8 kg cm (0.86 N m).')
})

test('amps are counted as in the tool', () => {
  const says = Object.fromEntries([...read('../../skills/itwalks/references/servos.md').matchAll(/^\| (\S+) \|.*?we count ([\d.]+)/gm)].map(m => [m[1], m[2]]))      // written by make_servos.py
  assert.deepEqual(Object.fromEntries(servos.filter(s => amps(s).why === 'raised').map(s => [s.name, amps(s).amps.toFixed(1)])), says)
  assert.ok(servos.every(s => (amps(s).why === 'estimate') === !s.stall_amps))
})

test('plain texts', () => {
  for (const f of ['servos.html', 'test-your-servo.html', 'known.html', 'known.json', 'presets.json']) assert.doesNotMatch(read('../' + f), /[\u2013\u2014]/, f)
})
