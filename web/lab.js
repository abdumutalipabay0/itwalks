/* The page: ask whether these servos carry a robot, watch it stand or sink, let it learn to walk, drive it, take it with you. Everything runs here; there
   is no server.  (MIT)
   ask.js finds the words, chart.js draws the limits, engine.js computes and learns, power.js knows batteries, diagnose.js faults, scene.js draws, show.js,
   race.js and drive.js move what is drawn, body.js stretches the robot, share.js puts it into a link. */
import {createEngine, SERVOS, steerText, withServo, moves, servo as servoOf} from './engine.js'
import {createScene, shape, mul} from './scene.js'
import {createDrive} from './drive.js'
import {standing, resting, heats, reach, TESTS} from './show.js'
import {derive, neutral, carry, deck, countServos, pairChoices, measure, sprawls, spread, feetAt, planted, fitted, stronger, stronger_, popular, kgcm, pretty} from './body.js'
import {limits, toHash, fromHash, raceToHash, raceFromHash} from './share.js'
import {createRace, pickServos, servoName, servoData, ownServo, holding, entry, judged, answer, passes, jointName, typical, rgb, COLORS, MAX_LANES, HOT, EXAMPLE} from './race.js'
import {START} from './start.js'
import * as Ask from './ask.js'
import {createChart, createGauge} from './chart.js'
import {setPower, findSupply, powerCheck, underLoad, voltsLimit, realRobots} from './power.js'
import {SYMPTOMS, diagnose, nextQuestion} from './diagnose.js'

const $ = id => document.getElementById(id), el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e }
const cm = v => v >= 1 ? v.toFixed(2) + ' m' : (v * 100).toFixed(v < .1 ? 1 : 0) + ' cm', kilo = v => v < .9995 ? Math.round(v * 1000) + ' g' : v.toFixed(2) + ' kg', pct = v => Math.round(v * 100) + '%'
/** A number and its unit stay on one line. */
const glue = t => t.replace(/(\d) (?=(?:V|A|kg|g|cm|mAh|AAA?|AWG|m|s)\b)/g, '$1\u00a0')
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches
// a phone gets hot and has few fast cores: it practises half as much, and the page says so
const phone = touch && Math.min(screen.width, screen.height) < 700, cores = navigator.hardwareConcurrency || 4, workers = Math.max(1, phone ? Math.min(cores - 1, 4) : Math.min(cores - 1, 12))

const S = {mode: 'design', animal: 'dog', base: START.dog.robot, p: neutral(START.dog.robot), robot: START.dog.robot, facts: START.dog.facts, gait: null, result: null, seed: START.dog.seed, sent: false, sample: false}
let engine = null, view = null, rest = null, parts = null, drive = null, show = null, job = null, aim = null, far = null, last = 0

// ------------------------------------------------------------------ physics, loaded when it is first needed

function physics() {
  if (!engine) {
    engine = createEngine({workers})
    engine.ready.then(() => { if (S.mode === 'json') hold(S.robot) }, () => { engine = null })
  }
  return engine.ready
}
const offline = e => { console.warn(e); return e.name === 'OtherFile' ? e.message + ' Please load the page again later.' : 'The physics engine did not load (1.5 MB). Check the connection and try again.' }
addEventListener('pointerover', e => { if (e.target.closest?.('#side')) physics().catch(() => {}) }, {passive: true})
$('side').addEventListener('focusin', () => physics().catch(() => {}))

// ------------------------------------------------------------------ the picture

let press = null
const scene = createScene($('gl'), {
  grab: (x, y, e) => { press = [x, y]; return drive?.grab(x, y, e) }, drop: e => drive?.drop(e),
  move: (x, y, e, busy) => { if (view && view === T.track && !e.buttons && e.pointerType !== 'touch') $('gl').style.cursor = T.entries && T.entries[T.track.pick(x, y)]?.gait ? 'pointer' : 'grab'; return drive?.move(x, y, e, busy) },
})
if (!scene) { document.body.replaceChildren(el('p', 'This page draws with WebGL 2. Please open it in a current browser.')); throw new Error('no WebGL 2') }
$('gl').addEventListener('click', e => { if (view && view === T.track && T.entries && !job && press && Math.hypot(e.offsetX - press[0], e.offsetY - press[1]) < 6) driveRacer(T.track.pick(e.offsetX, e.offsetY)); if (rest && view === rest && press && Math.hypot(e.offsetX - press[0], e.offsetY - press[1]) < 6) poke(e.offsetX, e.offsetY) })
const CAMS = {race: phone || innerWidth < 761 ? [-.82, .56] : [-1.22, .5],      // on a narrow screen more along the track, so that all of it fits
  design: [-.95, .26], learn: [-.72, .42], result: [-1.05, .28]}
function look(mode) { const [az, l] = CAMS[mode] || CAMS.design; Object.assign(scene.cam, {az, el: l, zoom: 1, touched: false}) }
function setParts(facts) { const old = parts; parts = scene.parts(facts.geoms); if (old) scene.drop(old); return parts }
/** Show the robot of S.facts: on its servos in the physics engine as soon as that is there, as drawn until then. */
function display() {
  const from = rest && S.mode === 'design' ? {pose: rest.pose, high: rest.high, strength: rest.strength} : null
  if (T.track || rest || S.sample) leave()
  setParts(S.facts)
  if (engine?.mj && S.facts.live) rest = resting(engine.mj, parts, S.facts, still, from)
  view = rest || standing(parts, S.facts)
  aim = null; if (from && rest) dims()      // the same robot, changed: its lines stay with it
}
const pristine = () => S.animal && S.robot === START[S.animal].robot
/** A click on the robot pushes it a little, away from you. */
function poke(x, y) { const v = scene.view; if (!v) return; const h = scene.cast(parts, view.frame(0).actors[0].M, v.eye, scene.ray(x, y)); if (h) rest.push(-.35 * Math.cos(scene.cam.az), -.35 * Math.sin(scene.cam.az)) }

let room = null, roomT = 0, swing = 0, free_ = null, under = 40      // under: where the scales end, so that no label runs into them
/** The part of the picture that no panel covers, so that the robot stands in the middle of it. */
function space(t) {
  if (t < roomT) return free_
  roomT = t + 250
  const box = id => $(id).getBoundingClientRect(), v = box('view'), m = box('meters'), d = box('drive'), c = box('caption'), s = box('sample'), k = box('clock'), p = box('replay'), narrow = innerWidth <= 760
  if (S.mode === 'design' && !S.sample) {     // the scales stand above the robot, or beside it where the picture is low and wide
    const g = box('gauges'), low = v.height < 480, beside = low && v.width > 600; under = beside ? 40 : (g.height ? g.bottom - v.top : 20) + 14
    return free_ = beside ? [0, v.height, g.width ? g.right - v.left : 0, v.width] : [low && g.height ? g.bottom - v.top - 6 : 0, low ? (c.height ? c.top - v.top : v.height) - ($('nudge').hidden ? 0 : 38) : v.height - 108, 0, v.width]
  }
  return free_ = [S.sample && !narrow ? s.bottom - v.top : m.height ? m.bottom - v.top : k.height && narrow ? k.bottom - v.top : 0, Math.min(v.height, ...[d, c, p].map(b => b.height ? b.top - v.top : Infinity)), 0, v.width]
}
function frame(t) {
  const gap = Math.min(1, (t - last) / 1000), dt = Math.min(.05, gap)
  last = t
  try {
    if (drive) drive.advance(gap)
    const f = drive ? {...drive.frame(), far: 2.9 * S.facts.size, span: 2.3 * S.facts.size} : view?.frame(S.sample && T.paused ? 0 : gap)
    if (f && rest && view === rest && S.mode === 'design') f.things = cargo()
    if (f) {
      const k = drive ? f.follow : f.race ? 60 : show && view === show ? 4 : 12, ease = (a, b, q = k) => a + (b - a) * (1 - Math.exp(-dt * q))
      aim = aim ? aim.map((v, i) => ease(v, f.aim[i])) : f.aim
      far = far ? far + (f.far - far) * (1 - Math.exp(-dt * (f.race ? 60 : 6))) : f.far
      if (S.mode === 'design' && rest && !S.sample && !still && !scene.cam.touched) scene.cam.az = CAMS.design[0] + .16 * Math.sin((swing += dt) * .35)      // a slow look from side to side shows its depth
      const free = space(t); room = room && !still && Math.abs(room[3] - free[3]) < 2 ? room.map((v, i) => ease(v, free[i], 7)) : free
      scene.draw({...f, aim, far, room})
      if (drive) { band(); strip(); const h = drive.hovering(); if (h !== null) $('gl').style.cursor = h ? 'grab' : 'default' }
      if (view === show && show) heat(f)
      if (f.race) raceFrame()
      if (rest && view === rest) restFrame(dt)
    }
  } catch (e) { console.error(e); if (drive) { drive.end(); drive = null; say('The simulation stopped. Teach it again, or reload the page.', 6000); view = standing(parts, S.facts) } }
  requestAnimationFrame(frame)
}

// ------------------------------------------------------------------ design

function mode(m) {
  S.mode = m; roomT = 0; room = null; document.body.dataset.mode = m
  if (m !== 'result') document.body.classList.remove('tune')
  $('tags').replaceChildren(); $('say').classList.remove('on')
  if (m !== 'design') $('caption').replaceChildren()
  if (innerWidth > 760) { $('side').scrollTop = $('answer').scrollTop = 0 } else scrollTo(0, 0)
}
function leave() {                            // stop whatever runs
  job?.abort(new DOMException('stopped', 'AbortError')); job = null
  if (drive) { drive.end(); drive = null }
  if (show) { if (view === show) view = null; show.end(); show = null }
  A.halt?.abort(new DOMException('stopped', 'AbortError'))
  if (rest) { if (view === rest) view = null; rest.end(); rest = null; $('tags').replaceChildren(); for (const id of ['lead', 'dimLeg', 'dimMass']) $(id).setAttribute('hidden', '') }
  if (S.sample) { S.sample = false; paintSample(); $('tags').replaceChildren(); $('caption').replaceChildren(); look('design'); far = null }
  T.weak?.abort(new DOMException('stopped', 'AbortError')); T.weak = null
  if (T.track) { running++; staged++; if (view === T.track) view = null; T.track.end(); T.track = null }
}

// ------------------------------------------------------------------ the question

/** What the visitor told us. total and leg stay null until somebody gives a number: then the size is ours and the page says so. leg: see size(). count: how many servos the supply has to feed, if not
    those of the body. */
const Q = {body: Ask.BODIES[0], servo: {name: 'MG996R', ref: 'MG996R'}, own: false, strength: 1, total: null, leg: null, count: null, supply: null, supplyText: '', built: false, symptom: null, told: {}}
/** What came out: limits() of this robot, the limits of good copies, amps, the supply, what would help. state: judge() of ask.js, null while nobody knows. plan: what to buy, while there is no battery. base: limits() with
    steady volts, for the robot of `key`, so that a new battery is answered at once. */
const A = {res: null, chart: [], copies: [], quick: null, check: null, plan: null, state: null, tips: [], says: null, base: null, key: ''}, FRESH = {res: null, chart: [], copies: [], quick: null, check: null, plan: null, state: null, tips: []}
let bodies = [...Ask.BODIES], dial = null, touched = false, allBodies = false, cells = null      // cells: the battery data: null on its way, true there, false not to be had
const plainServo = () => typeof S.base.servo === 'string' || !S.base.servo ? servoName(S.base.servo || 'MG996R') : null

/** The robot of a question, before its size: the body with its sliders and these servos at this strength. */
function shaped(q = Q) {
  const ref = Ask.weaker(q.servo.ref, q.strength), mixed = q.body.yours && !q.own && q.strength > .995, r = derive(S.base, S.p)
  return mixed || typeof ref === 'string' && ref === plainServo() ? r : withServo(r, ref)
}
/** The one length that counts, m: for legs under the body the leg itself, for legs out to the side how far out the feet stand. */
const size = r => sprawls(r) ? spread(r) : measure(r).leg
/** The engine, the command line and the short link count every link of a leg, people only the upper and the lower one. So many times longer is their number. */
const every = r => { const m = measure(r); return m.leg ? m.all / m.leg : 1 }
/** With its size and its total weight, as far as somebody gave them. */
async function make(q = Q) {
  let r = shaped(q), leg
  if (q.leg) if (sprawls(r)) r = feetAt(r, q.leg); else leg = q.leg * every(r)
  return leg || q.total ? (await engine.sized(r, {leg, mass: q.total || undefined})).robot : r
}

/** The servo a robot.json names; one that nobody can name stays as it is in the file. */
const robotServo = r => { const n = typeof r.servo === 'string' || !r.servo ? servoName(r.servo || 'MG996R') : null; return n ? {name: n, ref: n} : {name: r.servo.name || 'its own servo', ref: r.servo} }
/** A robot from the JSON view or from a link takes the first place among the bodies. */
function mine(r, facts) {
  const b = {id: 'own', name: cap(String(r.name || 'Yours')).slice(0, 12), what: `${facts.joints} servos`, noun: 'robot', robot: r, yours: true}
  bodies = [b, ...bodies.filter(x => !x.yours)]; pictures.delete('own')
  Object.assign(S, {animal: null, base: r, robot: r, p: neutral(r), facts, gait: null, result: null}); Object.assign(Q, {body: b, servo: robotServo(r), own: false, strength: 1, total: null, leg: null}); Object.assign(A, FRESH)
}
function choose(name) { pickBody(bodies.find(b => b.id === name) || bodies.find(b => b.like === name) || bodies[0]) }
/** The body as it comes for the servo that somebody chose. An advice to take another servo leaves the robot as it is. */
const comes = (b, ref = Q.servo.ref) => b.yours || b.preset ? b.robot : fitted(b.robot, ref)
/** Another body. The servo stays if the visitor chose it; weight and leg length were of the old one. */
function pickBody(b, keep) {
  leave()
  if (!Q.own) Q.servo = robotServo(b.robot)
  const known = b.like && START[b.like], r = comes(b)
  Object.assign(S, {animal: b.like || null, base: r, robot: r, p: neutral(r), facts: known ? known.facts : S.facts, gait: null, result: null, seed: known ? known.seed : 0, sent: false})
  if (!keep) Object.assign(Q, {total: null, leg: null, strength: 1, count: null})
  Q.body = b
  Object.assign(A, FRESH)
  if (S.mode !== 'design') { mode('design'); look('design') }
  far = null; knobs(); if (known) display()
  changed()
}

/** The controls, from what is known. */
function knobs() {
  const {p, base} = S, n = pairChoices(base)
  zoo()
  $('legsRow').hidden = !n.length
  $('legs').replaceChildren(...n.map(k => { const b = el('button', String(2 * k)); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === p.pairs); b.tabIndex = k === p.pairs ? 0 : -1; b.onclick = () => { S.p.pairs = k; touch_(); knobs(); $('legs').querySelector('[aria-checked=true]')?.focus() }; return b }))
  $('size').value = p.size; $('name').value = p.name; $('color').value = p.color
  const out = sprawls(base); $('leg').closest('label').hidden = !(size(base) > 0); $('q4').textContent = out ? 'Weight and feet' : 'Weight and leg length'; $('legName').textContent = out ? 'Foot to lifting servo' : 'Upper + lower leg'
  fields()
}
/** The size class of a known servo: does it fit where the printed parts expect one? */
const theClass = ref => SERVOS[ref?.name || ref]?.class
function fields() {
  const typing = document.activeElement
  if (typing !== $('servo')) $('servo').value = Q.servo.name
  if (typing !== $('supply')) $('supply').value = Q.supplyText
  if (typing !== $('total')) $('total').value = Q.total ? +Q.total.toFixed(2) : ''
  if (typing !== $('leg')) $('leg').value = Q.leg ? +(Q.leg * 100).toFixed(1) : ''
  try { $('servoSays').textContent = Q.servo.ref ? Ask.servoLine(Q.servo.ref) + (Q.servo.also ? ' ' + Q.servo.also : '') : 'As in your file.' } catch (e) { $('servoSays').textContent = e.message }
  const fits = Q.body.preset?.fits; if (fits && theClass(Q.servo.ref) && !fits.includes(theClass(Q.servo.ref))) $('servoSays').textContent += ` It does not fit the printed parts of ${Q.body.name}.`
  $('servoSays').classList.remove('bad')
  $('betweenRow').hidden = !Q.supply
  if (Q.supply) { const k = Q.supply.between?.kind || 'straight'; $('between').value = /^(buck|bec|boost)$/.test(k) ? 'buck' : /^(arduino|breadboard)$/.test(k) ? 'arduino' : 'straight'; $('betweenAmps').hidden = $('between').value !== 'buck'; if (typing !== $('regAmps')) $('regAmps').value = Q.supply.between?.amps || '' }
  $('supplySays').textContent = Q.supply ? [Q.supply.read, ...Q.supply.unsure || []].filter(Boolean).map(t => cap(t).replace(/[.]?$/, '.')).join(' ') : Q.supplyText && cells !== true ? cells === null ? 'Loading the battery data…' : 'The battery data did not load, so we cannot check this battery. That is not an all-clear. Reload the page to try again.' : Q.supplyText ? 'We cannot read this one, so we cannot warn you either: that is not an all-clear. Try "4 AA", "2S LiPo 2200 mAh" or "5 V 3 A adapter".' : ''
  $('supplySays').classList.toggle('bad', !!Q.supplyText && !Q.supply)
}
function numbers() {
  const f = S.facts, m = measure(S.robot), kinds = f.servos.split(', ')
  $('oSize').textContent = cm(m.body); $('size').setAttribute('aria-valuetext', $('oSize').textContent)
  $('sMass').textContent = kilo(f.mass); $('sServos').textContent = f.joints; $('sKind').textContent = kinds.length === 1 ? `× ${kinds[0].replace(/^\d+x /, '')}` : 'servos of several kinds'
  if (S.mode === 'json') hold(S.robot)
  const n = budget(f)
  $('teachSays').textContent = `${n.toLocaleString('en')} tries per robot` + (phone ? ', fewer than on a laptop' : f.effort > 1e4 ? ', a few minutes' : ', a minute or two')
}
const budget = f => phone ? f.effort / 2 : f.effort
/** On the first page only what went wrong, right under the title; in the JSON view also what the engine has noticed. */
function notes(list, bad) {
  const all = (list || []).filter(t => !/^(Parts that overlap|Just standing)/.test(t)), first = S.mode === 'design'
  $('news').textContent = first && bad ? all.map(plain).join(' ') : ''; $('news').hidden = !$('news').textContent
  $('notes').replaceChildren(...first ? [] : all.map(t => el('p', plain(t), bad ? 'bad' : t.startsWith('The legs were drawn straight') ? 'info' : '')))
}
/** The engine writes for the command line; say the same for this page. */
const plain = t => t.replace(/ or search longer \(--walks \d+\)/, ' or practise longer').replace(/, or search longer/i, ', or practise longer').replace('Search longer', 'Practise longer').replace('; for a robot with fewer than 4 feet also try --imu', '')
  .replace('Run again with another --seed', 'Teach it again').replace('Run `motors`, shorten', 'Take a stronger servo, shorten').replace(' Use "mirror": true for paired limbs if that was not on purpose.', ' In the JSON, "mirror": true makes a pair.')

let want = false, busy = false
/** The visitor changed something: from now on the address holds the question. */
function touch_() { touched = true; A.note = null; if (S.sample) leave(); fields(); changed() }
/** Draw it as soon as the engine has built it; when changes come faster than that, only the last one counts. */
function changed() { want = true; asked++; S.gait = S.result = null; if (!A.first) A.tips = []; if (!held()) waiting(); build() }
async function build() {
  if (busy) return
  busy = true
  while (want) {
    want = false
    try {
      await physics()
      limits(shaped())
      const r = await make()
      const f = await engine.build(planted(r))
      if (want || S.mode !== 'design') continue
      S.robot = r; S.facts = f; numbers(); notes(A.note ? [A.note] : [], true); fields()
      if (!trunks.has(S.base)) trunks.set(S.base, (Q.total ? await engine.build(planted(S.base)) : f).weights.trunk)
      if (S.sample) continue
      display(); if (rest) rest.facts = f
      if (held()) { if (Q.supply && A.check) rest?.tune({strength: A.check.stand.strength}); continue }      // the engine is asked when the dot is let go
      think()
    } catch (e) { if (!want) { if (e.name !== 'Problem') console.warn(e); if (e.name !== 'Problem' && A.first) notes([offline(e) + ' The numbers here are stored ones, for our dog.'], true); else trouble(e.name === 'Problem' ? cap(e.message) : offline(e)) } }
  }
  busy = false
}
/** A servo that is not in the table: no answer is better than one about another servo, with its volts and its dangers. Three usual sizes are one press away. */
function strange(text) {
  const twin = /99\d/.test(text)                // MZ996, DM996: most likely the same servo under another name
  asked++; A.halt?.abort(new DOMException('stopped', 'AbortError')); trouble(`We do not know "${text.trim().slice(0, 30)}". ${twin ? 'It sounds like a copy of the MG996R. Take that one, or type its strength, like 15kg.' : 'Type its strength, like 20kg, or take the usual one of its size.'}`)
  $('ours').replaceChildren(...[...twin ? [['MG996R', 'standard'], ['SG90', '9 g']] : [['SG90', '9 g'], ['MG996R', 'standard']], ['DS3218', 'standard, sold as 20 kg']].flatMap(([n, size]) => [button(`${n} (${size})`, () => { Object.assign(Q, {servo: {name: n, ref: n}, own: true, strength: 1}); S.base = comes(Q.body); $('servo').value = n; $('servo').setAttribute('aria-invalid', false); touch_() }, 'text'), ' '])); A.tips = []; nudge()
}
/** No answer: say why, in the place of the answer. */
function trouble(text) { A.state = null; $('answer').classList.add('none'); $('level').hidden = true; $('head').textContent = text; $('why').textContent = $('ours').textContent = ''; $('danger').replaceChildren(); $('answer').classList.remove('wait'); caption(); gauges() }

let asked = 0
const charts = new Map(), keep = (k, v) => { charts.delete(k); charts.set(k, v); if (charts.size > 40) charts.delete(charts.keys().next().value) }
/** What the chart shows across: around the body as it came, so that the picture holds still while its dot moves. */
function grid() {
  const r = derive(S.base, S.p), L = size(r), a = (sprawls(r) ? [.5, .65, .8, 1, 1.3, 1.6] : [.6, .8, 1, 1.2, 1.4, 1.6]).map(k => +(k * L).toFixed(4))
  if (Q.leg && (Q.leg < a[0] || Q.leg > a.at(-1))) a.push(Q.leg, +(Q.leg * (Q.leg < a[0] ? .9 : 1.12)).toFixed(4))      // and a little room beside the dot
  return a.sort((x, y) => x - y)
}
const chartKey = (q = Q) => JSON.stringify(shaped(q)), copyKey = () => JSON.stringify([shaped({...Q, strength: 1}), Q.leg])
/** The answer of limits() with the lengths of this page. k: size() of the robot against all links of its longest leg. */
const paged = (res, k) => ({...res, leg: res.leg * k, chart: res.chart.map(p => ({...p, leg: +(p.leg * k).toFixed(5)}))})
/** The chart of a body with its legs out to the side. The engine would make the legs longer; here they stay as they are and only stand further out or in, as on the bench. From this robot
    outwards, because a neighbour tells where to look. own: {leg, holds, race, bare} of this robot; tell: gets what is there so far. */
async function feetChart(own, xs, signal, tell) {
  const base = shaped(), out = xs.some(x => Math.abs(x / own.leg - 1) < .001) ? [own] : [], kg = v => v === null ? null : +v.toFixed(3)
  engine.jobs++                               // as its own functions do: no robot is thrown away while this works with it
  try {
    await Promise.all([xs.filter(x => x > own.leg * 1.001), xs.filter(x => x < own.leg * .999).reverse()].map(async side => {
      let last = own
      for (const x of side) {
        const r = await engine.robot(planted(feetAt(base, x))), u = last.leg / x, near = [last.holds, last.race].filter(Boolean).flatMap(v => [.85, 1, 1.18].map(y => v * u * y))
        const [holds, race] = await engine.limit(r, 1, near, signal, (last.race || 0) * u, Math.ceil(engine.workers / 3) || 1)
        // never promise that a robot holds more with its feet further out
        const pick = (now, was) => x > own.leg ? now === null || was === null ? null : Math.min(now, was) : Math.max(now || 0, was || 0) || null
        last = {leg: x, holds: kg(pick(holds, last.holds)), race: kg(pick(race, last.race)), bare: kg(r.scaled().bare)}
        out.push(last); out.sort((a, b) => a.leg - b.leg); tell(out.slice())
      }
    }))
  } finally { engine.jobs-- }
  return out
}

/** Ask the engine about the robot that stands there: first this robot, then weak copies, then the chart. Newer questions stop older ones. */
const think = () => { A.done = ask_(); return A.done }
async function ask_() {
  const me = ++asked, here = () => me === asked && S.mode === 'design' && !S.sample, robot = planted(S.robot), f = S.facts, key = JSON.stringify(robot), wide = sprawls(robot), own = size(robot), all = measure(robot).all
  A.halt?.abort(new DOMException('a newer question came', 'AbortError')); const {signal} = A.halt = new AbortController()
  const ck = chartKey(), pk = copyKey(), known = charts.get(ck) || [], missing = grid().filter(x => !known.some(p => Math.abs(p.leg / x - 1) < .001)), chart = missing.length ? null : known, copies = charts.get(pk)
  const all_ = more => [...known, ...more.filter(p => !known.some(k => Math.abs(k.leg / p.leg - 1) < .001))].sort((a, b) => a.leg - b.leg)      // points that are known stay, only missing ones are asked for
  if (!A.first) { A.chart = known.length || A.ck !== ck ? known : A.chart; A.copies = copies || [] }      // the same chart, not finished yet, may stay until the new one has caught up
  A.ck = ck
  A.bare = f.weights.servos + f.weights.limbs
  try {
    const quick = await engine.quickPower(robot).catch(() => null)
    if (!here()) return                       // an old question must not write over a newer one
    A.quick = Ask.forCount(quick, (Q.count || f.joints) / f.joints)
    A.check = Q.supply ? feedCheck(f, Q.supply) : null; A.plan = Q.supply ? null : feedCheck(f, readSupply('4 AA'))      // no battery yet: what it says against a weak one is what to buy
    const c = A.check, strength = c && Ask.left(c.stand) || 1      // when it gives up there is no strength to count with
    let feet = null
    const take = (raw, part) => {
      if (!here()) return
      const res = part === 'known' ? raw : paged(raw, own / all), st = Ask.judge(res, c)
      if (wide && !chart && part !== 'known') feet ||= feetChart({leg: own, ...res.copies.find(x => x.strength === 1), bare: A.bare}, missing, signal, x => { if (here()) { A.chart = all_(x); paint() } }).then(x => { keep(ck, all_(x)) }, e => { if (e.name !== 'AbortError') console.warn(e) })
      if (A.first && part !== 'done' || c && part !== 'done' && res.copies.length < 4) return      // the stored answer is whole already; and a weak battery needs the weak copies
      A.first = false; A.res = res; A.state = st; $('answer').classList.remove('wait')
      if (Q.strength > .995 && !copies) A.copies = res.copies
      if (!wide && !chart && all_(res.chart).length >= A.chart.length) A.chart = all_(res.chart)
      act(); paint()
    }
    if (A.key === key && A.base && c) take({...A.base, level: undefined}, 'known')      // only the battery is new: the limits are known
    const last = await engine.limits(robot, {legs: chart || wide ? [all] : missing.map(x => x * all / own), strength, onProgress: p => take(p.result, p.part)}), res = paged(last, own / all)
    if (!here()) return
    if (strength === 1) { A.base = res; A.key = key } else if (A.key !== key) A.base = null
    if (Q.strength > .995) keep(pk, res.copies)
    if (!chart && !wide) keep(ck, all_(res.chart))
    take(last, 'done')
    await feet; if (!here()) return
    if (!A.copies.length && Q.strength < .995) {      // what good copies would do stays in the row beside the weak ones
      const good = await engine.limits(planted(await make({...Q, strength: 1})), {legs: [all]})
      keep(pk, good.copies); if (!here()) return
      A.copies = good.copies; paint()
    }
    await tips(here)
  } catch (e) { if (e.name !== 'AbortError' && here()) { if (e.name !== 'Problem') console.warn(e); trouble(e.name === 'Problem' ? cap(e.message) : 'The simulation stopped: ' + e.message) } }
}
/** The supply and all servos together. peak: the hardest moment of a walk, which powerCheck() only mentions. */
function feedCheck(f, supply) { if (!supply) return null; try { const own = servoOf(Q.servo.ref), s = SERVOS[own.name] ? own : {...own, name: 'this servo'}, n = Q.count || f.joints; return powerCheck(supply, s, n, A.quick) } catch (e) { console.warn(e); return null } }
/** The limits as they are on this supply: the chart of the page. */
function chartNow() {
  const full = !A.res?.guess && A.res?.copies?.find(c => c.strength === 1)
  return Ask.onSupply(Ask.through(A.chart, full && {leg: Q.leg || size(S.robot), holds: full.holds, race: full.race, bare: A.bare}), A.res?.copies || [], A.check)
}
/** What is left of the strength on a good 5 V supply; null where nobody would use one. */
const fifth = s => { try { return s?.volts > 5.4 && !s.bus ? underLoad(findSupply('5 V 90 A supply'), s, 1, .01).strength : null } catch { return null } }
function reading() {                          // what the sentence needs
  const f = S.facts, r = A.res, out = sprawls(S.robot)
  return {body: Q.body, count: f.joints, servos: Q.count, servo: f.servos.includes(', ') ? 'servos' : Q.servo.name, strength: Q.strength, total: Q.total, leg: Q.leg, mass: Q.total && (held() || Math.abs(Q.total - f.mass) < .03 * f.mass) ? Q.total : f.mass, at: Q.leg || size(S.robot), out, feet: f.feet.length, load: r?.load, max: r?.max_kg, gets_up: r?.gets_up, volts: SERVOS[Q.servo.name] && !f.servos.includes(', ') ? SERVOS[Q.servo.name].volts : null, five: r && !r.guess && !A.check && fifth(safeServo()) ? Ask.atFive(r, fifth(safeServo())) : null, check: A.check, quick: A.quick, sup: Q.supply, unread: !!Q.supplyText && !Q.supply, least: out ? null : A.chart.find(p => p.holds)?.leg, ...A.state}
}
/** Is it the supply, and not the servos, that brings it down? */
const starved = () => !!A.check && !!A.state && ['sinks', 'drops', 'doubtful', 'race'].indexOf(A.state.id) < ['sinks', 'drops', 'doubtful', 'race'].indexOf(A.state.alone)

// ---- painting the answer

function waiting() { if (A.first && !touched) return; A.first = false; $('answer').classList.add('wait'); caption() }
function paint() {
  if (S.mode !== 'design' || !A.res || !A.state) return
  const r = reading(), s = A.says = Ask.sentence(r), c = A.check, put = (id, t) => { t = glue(t); if ($(id).textContent !== t) $(id).textContent = t }
  $('answer').classList.remove('none'); $('answer').dataset.level = s.level; $('level').hidden = false; $('level').className = 'lamp ' + s.level; put('level', s.badge)
  const risks = c?.verdict === 'danger' ? c.dangers?.length ? c.dangers : [c.why] : []      // what can burn comes before everything else
  if ($('danger').textContent !== risks.join('')) $('danger').replaceChildren(...risks.map(t => el('p', t)))
  put('honest', s.honest); put('head', s.head); put('why', [Ask.tooLight(Q.total, A.bare), s.more].filter(Boolean).join(' '))
  $('ours').replaceChildren(...s.ours ? [el('span', s.ours), ' ', button('Enter yours', () => { $(Q.total ? 'leg' : 'total').focus() }, 'text')] : [])
  const chart = chartNow()
  dial.set({chart, span: grid(), out: r.out, leg: r.at, kg: r.mass, ours: !Q.total && !Q.leg, level: r.id, busy: !chart.length})
  $('proof').textContent = c && r.id !== 'race' ? 'In your browser, with a supply that keeps its volts. You get the Arduino code of the walk.' : 'A few minutes in your browser, on several servos. You get the Arduino code of the walk.'
  $('plotSays').textContent = !A.chart.length ? 'Working it out…' : starved() ? Ask.supplyName(Q.supply).length < 24 ? `On ${Ask.supplyName(Q.supply)}` : 'On this supply' : 'Drag the dot'
  paintCopies(); paintPower(); paintTips(); paintCauses(); paintAbout(); caption(); gauges(); address4()
}
const button = (text, f, cls) => { const b = el('button', text, cls); b.type = 'button'; b.onclick = f; return b }
function paintCopies() {
  const box = $('copies').querySelector('[role=radiogroup]'), had = box.contains(document.activeElement)
  $('plot').hidden = Ask.posts(reading()); $('copies').hidden = $('plot').hidden || Q.body.yours && !plainServo() && !Q.own
  box.replaceChildren(...[1, .7, .5, .3].map(k => {
    const c = A.copies.find(c => c.strength === k) || {strength: k}
    const on = Math.abs(c.strength - Q.strength) < .005, b = button('', () => { Q.strength = c.strength; touch_(); $('copies').querySelector(`[data-s="${c.strength}"]`)?.focus({preventScroll: true}) })
    b.dataset.s = c.strength; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1
    const full = c.strength === 1
    b.append(el('span', full ? 'as listed' : pct(c.strength)), el('b', c.holds ? Ask.kg(c.holds) : c.holds === null ? 'too weak' : '…')); b.setAttribute('aria-label', `${full ? 'As in our table' : pct(c.strength) + ' of the strength'}: ${c.holds ? 'up to ' + Ask.kg(c.holds) : 'too weak to stand'}`)
    return b
  }))
  if (![...box.children].some(b => b.tabIndex === 0) && box.firstChild) box.firstChild.tabIndex = 0
  if (had) box.querySelector('[aria-checked=true]')?.focus({preventScroll: true})
  const servo = safeServo(), r = A.res, mark = servo && r && !(r.max_kg.race > .95 * r.max_kg.holds) && Ask.passMark(A.copies, r.mass, moves(servo)), g = v => v < 1000 ? `${v} g` : `${+(v / 1000).toFixed(1)} kg`, how = el('a', 'How to test'); how.href = 'test-your-servo.html'; how.className = 'keep'
  $('copiesSays').replaceChildren(...mark?.stand ? [el('span', glue(`Test one before you buy ${S.facts.joints}: at ${Ask.exact(r.mass)} it must lift about ${g(mark.stand)} at 10 cm for standing${mark.walk ? `, ${g(mark.walk)} for walking` : ''}.`)), ' ', how] : [el('span', 'The heaviest total that still stands. Press one to see it.')])
}
/** The most volts of a servo; null until power.json is there. */
const limitOf = s => { try { return voltsLimit(s) } catch { return null } }
function paintPower() {
  const [, box] = $('power').children, c = A.check, r_ = reading(), q = A.quick, rows = Ask.powerTable(q, c), servo = safeServo(), t = el('table'), head = el('tr'), body = el('tbody'), out = [], after = []
  $('power').hidden = !rows.length
  if (!rows.length || document.activeElement?.id === 'count') return      // somebody types there
  const th = (text, scope) => { const h = el('th', text); h.scope = scope; return h }, thead = el('thead')
  const all = th('', 'col'), n = document.createElement('input'); n.type = 'number'; n.id = 'count'; n.min = 1; n.max = 60; n.value = Q.count || S.facts.joints; n.setAttribute('aria-label', 'How many servos the battery feeds'); n.onkeydown = e => { if (e.key === 'Enter') n.blur() }; n.onblur = () => { const v = n.valueAsNumber; if (Number.isInteger(v) && v > 0 && v <= 60 && v !== (Q.count || S.facts.joints)) { Q.count = v === S.facts.joints ? null : v; touch_() } else paintPower() }
  if (q) all.append(n, ' servos together')
  head.append(el('td'), all, ...c ? [th('Volts left, roughly', 'col')] : []); thead.append(head)
  for (const x of rows) { const r = el('tr'), a = el('td', x.amps); if (x.note) a.append(el('small', x.note)); r.append(th(x.what, 'row'), a, ...c ? [el('td', x.volts, x.bad ? 'bad' : '')] : []); body.append(r) }
  let note = ''
  const buy = !c && A.plan && Ask.shopping(A.plan, findSupply)
  if (q && servo && limitOf(servo)) { const g = Ask.regulator(servo, limitOf(servo), q, c || A.plan), r = el('tr'), v = el('td', g.value); if (c) v.colSpan = 2; if (g.note) v.append(el('small', g.note)); r.append(th('Regulator', 'row'), v); body.append(r) }
  if (buy) { const r = el('tr'), d = buy.text && feedCheck(S.facts, findSupply(buy.text)), v = el('td', buy.value + (Ask.lasts(d) ? `, runs ${Ask.lasts(d)} ` : ' ')); if (buy.text) v.append(button('Try it', () => feed(buy.text), 'text')); r.append(th('Battery', 'row'), v); body.append(r); after.push(el('p', buy.care, 'small')) }
  const real = q && servo ? realRobots(servo, Q.count || S.facts.joints) : []      // what our estimate is held against
  if (real.length) { const r = el('tr'), v = el('td', undefined, 'real'); if (c) v.colSpan = 2; real.forEach((x, i) => { const l = el('a', x.who); l.href = x.url; l.rel = 'noopener'; v.append(i ? '; ' : '', glue(Ask.runsOn(x)) + ' (', l, ')') }); r.append(th('Real robots', 'row'), v); body.append(r) }
  t.append(thead, body)
  if (c) {
    const poor = c.verdict === 'no' || /^(sinks|drops)$/.test(A.state.id), v = el('p', c.verdict === 'danger' ? Ask.STATE.danger + '. Volts and amps below only show why.' : poor ? 'This supply is too weak.' : cap(Ask.rough(c.why, c.most.walk)), 'feed ' + c.verdict); out.push(v)
    if (!starved() && c.verdict !== 'danger' && !Ask.depends(r_) && c.fix?.length) { const u = el('ul'); u.append(...c.fix.slice(0, 3).map(x => el('li', x))); after.push(u) }
    const limit = servo && limitOf(servo); if (limit?.basis === 'estimate') note = `We found no safe source for the most volts of ${/servo$/.test(Q.servo.name) ? 'this servo' : Q.servo.name} and count ${+limit.volts.toFixed(1)} V. Look it up before you connect it.`
  }
  if (Q.count) note = `Amps and volts for ${Q.count} servos. The robot in the picture has ${S.facts.joints}. ` + note
  const from = (q?.notes || []).filter(t => !/ trained walks /.test(t)).join(' ')      // "an estimate" stands in the title, and real robots say more than our walks
  box.replaceChildren(...out, t, ...after, ...[note, from].filter(Boolean).map(t => el('p', t, 'small')))
}
/** At most three changes, each with a button that makes it. The first sentence says what, the rest is small print. */
function paintTips() {
  $('helps').hidden = !A.tips.length
  $('helps').lastElementChild.replaceChildren(...A.tips.map(t => { const [head, rest] = t.fine === undefined ? [t.text, ''] : [t.text, t.fine], a = el('article', glue(head), (head + rest).length > 90 ? 'long' : ''); if (rest) a.append(el('small', glue(rest))); if (t.use) a.append(button(glue(t.label), t.use, t.strong ? 'go' : '')); return a }))
  nudge()
}
function paintCauses() {
  const box = $('causes'), known = SYMPTOMS.find(x => x.id === Q.symptom); box.hidden = !Q.built || !known
  if (box.hidden) { box.replaceChildren(); return }
  const about = {symptom: Q.symptom, limits: A.res, power: A.check && {...A.check, ...A.check.most}, facts: {servo: safeServo(), count: Q.count || S.facts.joints, supply: Q.supply, weight_known: !!Q.total || !!Q.body.yours, leg_known: !!Q.leg || !!Q.body.yours, ...Q.told}}
  let list = [], next = null
  try { list = diagnose(about) || []; next = nextQuestion(about) } catch (e) { console.warn(e) }
  const fresh = !box.children.length || box.dataset.of !== Q.symptom, open = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.id)), show = list.filter(c => c.first), first = show.length ? show : list.slice(0, 3), more = list.filter(c => !first.includes(c))
  const item = (c, i) => { const d = document.createElement('details'), s = el('summary', c.cause, c.danger ? 'danger' : ''); d.dataset.id = c.id; d.open = fresh ? i === 0 : open.has(c.id); const l = el('dl'); for (const [k, v] of [['Why', Ask.rough(c.why, moment(c.why))], ['Test', c.test], ['Fix', once(c.fix)]]) if (v) { const r = el('div'); r.append(el('dt', k), el('dd', v)); l.append(r) } d.append(s, l); return d }
  const others = document.createElement('details'); others.className = 'others'; others.dataset.id = 'others'; others.open = !fresh && open.has('others'); others.append(el('summary', `${more.length} more`), ...more.map(c => item(c, 1)))
  box.dataset.of = Q.symptom
  box.replaceChildren(...known.before ? [el('p', known.before, 'feed danger')] : [], el('h3', 'Look here first'), ...first.map(item), ...more.length ? [others] : [], ...next ? [question(first.some(c => c.test.includes(next.how.slice(0, 60))) ? {...next, how: 'Measure as in the test above.'} : next)] : [], el('p', `We cannot see your robot. ${/sinks|falls|hot/.test(Q.symptom) ? sprawls(S.robot) ? `Here its feet stand ${Ask.cm(Q.leg || size(S.robot))} out from the servos that lift them; further out they need stronger servos. ` : 'Here its feet stand under the body, as in the picture; further out they need stronger servos. ' : ''}Several causes can be true at once, and the test tells them apart.`, 'small'))
  if (Object.keys(Q.told).length) box.lastChild.append(' ', button('Forget my answers', () => { Q.told = {}; paintCauses() }, 'text'))
}
/** Which moment of the supply a text of diagnose.js speaks about, by the volts it names. */
const moment = text => { const v = /about ([\d.]+) V reach/.exec(text || '')?.[1], c = A.check; return v && c ? [c.most.stand, c.most.walk, c.start_up].find(u => Math.abs(u.volts_at_servo - v) < .06) : null }
/** The advice about the supply stands in full under "What would help"; here one line is enough. */
const once = fix => { const t = A.tips.map(t => t.full).find(x => x && fix.startsWith(x)), h = t && Ask.parts(t)[0]; return t ? `${/LiPo of about|BEC or converter/.test(t) ? 'A stronger supply' : h} (see "What would help").` : fix }
/** One question at a time: the one whose answer changes the list most. */
function question({fact, ask, how}) {
  if (fact === 'leg_known') [ask, how] = sprawls(S.robot) ? ['How far out do its feet stand?', 'Measure along the floor, from a foot to the servo that lifts its leg.'] : ['How long is a leg?', 'Upper plus lower leg, from the servo that lifts it to the foot.']
  const box = el('div', undefined, 'ask'), row = el('div'), tell = v => { Q.told = {...Q.told, [fact]: v}; paintCauses(); $('causes').querySelector('.ask button, .ask input')?.focus({preventScroll: true}) }, skip = button('I cannot tell', () => { Q.told = {...Q.told, skip: [...Q.told.skip || [], fact]}; paintCauses() }, 'text')
  const field = {weight_known: 'total', leg_known: 'leg', supply: 'supply', servo: 'servo'}[fact]
  if (field) row.append(button('Enter it', () => $(field).focus()), skip)
  else if (/^volts/.test(fact)) { const i = document.createElement('input'), l = el('label', undefined, 'unit'); i.type = 'number'; i.min = 0; i.max = 30; i.step = 'any'; i.inputMode = 'decimal'; i.setAttribute('aria-label', ask); const take = () => { const v = i.valueAsNumber; if (Number.isFinite(v) && v >= 0 && v <= 30) tell(v) }; i.onkeydown = e => { if (e.key === 'Enter') take() }; l.append(i, ' V'); row.append(l, button('OK', take), skip) }
  else row.append(button(fact === 'at_once' ? 'At once' : 'Yes', () => tell(true)), button(fact === 'at_once' ? 'Later' : 'No', () => tell(false)), skip)
  box.append(el('b', ask), ...how ? [el('p', how, 'small')] : [], row); return box
}
const safeServo = () => { try { return servoOf(Q.servo.ref) } catch { return null } }
/** A published robot: whose it is, what people say who built it, and whether we see it darker than they do. */
function paintAbout() {
  const p = Q.body.preset, box = $('about'); box.hidden = !p
  if (!p) return
  const a = (t, url) => { const l = el('a', t); l.href = url; l.rel = 'noopener'; return l }, note = el('p', p.note + ' ', 'small'); note.append(a('The project', p.project))
  const u = el('ul'); u.append(...p.builders.map(b => { const li = el('li', `With ${b.servo}: ${b.says} `); li.append(a('Source', b.url)); return li }))
  const theirs = p.builders.some(b => b.servo === Q.servo.name && /\bstand\b|walking is possible/.test(b.says)), harsh = theirs && Q.strength > .995 && !starved() && A.res?.load > .5
  box.replaceChildren(el('h3', 'What builders report'), u, ...harsh ? [el('p', `We are harsher than these reports: here just standing takes ${pct(A.res.load)} of the servos' strength.`, 'feed tight')] : [], note)
}
/** Under the robot: its state in the same words as the answer, and the reason. On a phone this is what stays on the screen while somebody types. */
function caption() {
  const c = $('caption')
  if (S.mode !== 'design' || S.sample) return
  if (!engine?.mj && !A.res) { c.replaceChildren(el('span', $('answer').classList.contains('none') ? 'As drawn, without physics' : 'Loading the physics, 1.5 MB…')); return }
  const s = A.state && A.says && (!$('answer').classList.contains('wait') || held()) ? A.says : null, shown = s?.level === 'sinks' && rest ? [rest.extra && `${pct(rest.extra)} heavier`, rest.slick && 'on a smooth floor'].filter(Boolean).join(' and ') : ''
  c.replaceChildren(el('b', s ? s.badge : $('answer').classList.contains('none') ? 'No answer' : 'Working it out…', 'lamp ' + (s ? s.level : 'wait')), ...s?.brief ? [el('span', glue(s.brief) + (shown ? `. Shown ${shown}` : ''))] : [])
}
/** One press under the robot: first what most people have at home, then the supply that would do. */
function nudge() {
  const b = $('nudge'), t = A.tips.find(t => t.strong), v = A.quick?.volts, first = !Q.supplyText && !Q.built && A.state && A.state.id !== 'sinks' && v && v < 6.5
  b.hidden = !(t || first) || S.sample || held(); b.textContent = glue(t ? t.short || t.label : 'What if it runs on 4 AA?'); b.onclick = t ? t.use : () => feed('4 AA')
  document.body.classList.toggle('nudged', !b.hidden); roomT = 0
}
/** Another supply, as if somebody had typed it. */
function feed(text) { Q.supplyText = text; Q.supply = readSupply(text); $('supply').value = text; fields(); touch_() }
/** The question as a short link. A body that was stretched or came from a file does not fit into one: null. */
function shortLink() {
  if (Q.body.yours || Math.abs(S.p.size - 1) > .001) return null
  const other = comes(Q.body) !== S.base, leg = Q.leg || other && size(S.robot)      // drawn for servos of another size: then the link has to name the size, or it would open another robot
  return Ask.askHash({...Q, total: Q.total || other && S.facts.mass, out: sprawls(S.base), leg: leg && (sprawls(S.base) ? leg : leg * every(S.base)), body: Ask.bodyName(Q.body, S.p.pairs, Q.count), supply: Q.supply ? Q.supplyText : ''})
}
function address4() {
  if (!touched || S.mode !== 'design') return
  try { const h = shortLink(); if (h) { own_ = h; history.replaceState(null, '', h); for (const a of document.querySelectorAll('a.keep')) a.href = a.href.split('#')[0] + h } else { const r = S.robot; toHash(r, null, Q.supply ? Q.supplyText : '').then(h => { if (S.mode === 'design' && r === S.robot) { own_ = h; history.replaceState(null, '', h) } }) } } catch (e) { console.warn(e) }
}

// ---- the dot

let gliding = false
/** Is the dot on its way, in somebody's hand or by itself? Then the numbers are guesses from the chart, and the engine is asked when it rests. */
function held() { return gliding || !!dial?.held }
/** An advice about size or weight that somebody takes: within a second the dot goes there by itself, the robot with it, and one sees where it begins to stand. */
async function glide(leg, total) {
  const x = Q.leg || size(S.robot), m = Q.total || S.facts.mass, to = [leg || x, total || m], t0 = performance.now(), me = ++asked
  gliding = !still
  for (let u = 0; gliding && u < 1;) {
    u = Math.min(1, (performance.now() - t0) / 900); const e = u * u * (3 - 2 * u); dragged(x + (to[0] - x) * e, m + (to[1] - m) * e)
    await new Promise(requestAnimationFrame)
    if (asked !== me) break                   // somebody changed something else meanwhile
  }
  gliding = false
  if (asked === me) let_go(leg, total); else { $('rest').classList.remove('old'); $('tell').style.height = ''; document.body.classList.remove('moving') }
}

/** While it is dragged the robot follows at once: a new weight in the running physics, a new leg length as fast as the engine can build it. */
function dragged(leg, m) {
  document.body.classList.add('moving')
  const tell = $('tell'); if (!tell.style.height) tell.style.height = Math.max(tell.offsetHeight, 100) + 'px'      // the chart must not move under the finger when the words above it change
  const was = Q.leg || size(S.robot), from = A.held ||= {res: A.res, leg: was}, chart = chartNow()
  Q.total = m; Q.leg = leg; touched = true; fields(); A.tips = []; $('rest').classList.add('old')      // what stands below the chart is about the robot from before
  A.state = {id: Ask.zone(chart, leg, m), alone: Ask.zone(A.chart, leg, m)}
  const p = Ask.between(A.chart, leg), up = v => v > p.bare ? v : null; if (from.res && p) A.res = {...from.res, guess: true, mass: m, load: Math.min(1, p.race > p.bare ? Ask.TRAINED.border * m / p.race : from.res.load * m / from.res.mass * leg / from.leg), max_kg: {holds: up(p.holds), race: up(p.race)}}      // a guess until it is let go
  if (Math.abs(leg - was) < 1e-6 && rest) rest.tune({more: m - S.facts.mass}); else { want = true; build() }
  act(true); paint()
}
function let_go(leg, m) { document.body.classList.remove('moving'); $('tell').style.height = ''; Q.total = m; Q.leg = leg; A.held = null; $('rest').classList.remove('old'); touch_() }

// ---- what would help

/** Does it stand, and with how much left? The first thing that limits() knows; the rest is not waited for. */
async function stands(robot) {
  const c = new AbortController(); let level = null
  try { await engine.limits(robot, {legs: [measure(robot).all], signal: c.signal, onProgress: p => { level ||= p.result.level; c.abort(new DOMException('enough', 'AbortError')) }}) } catch (e) { if (!level) throw e }
  return level
}

/** What costs nothing comes first: feet closer in or shorter legs, then less weight. Both are read from the chart; a stronger servo is tried in the standing test. Whether it walks shows only
    the race. */
async function tips(here) {
  const r = reading(), out = [], use = (text, label, q, fine, more) => out.push({text, fine, label, ...more, use: () => { glide(q.leg, q.total) }}), c = A.check
  if (starved() || c?.verdict === 'danger' || Ask.depends(r)) {      // other legs or servos would not help: they want amps
    // the same battery with a better regulator, if that is enough, else the battery that we would buy
    const servo = servoOf(Q.servo.ref), holds = t => { const s = t && t !== Q.supplyText && findSupply(t); return s && /ok|tight/.test(powerCheck(s, servo, Q.count || S.facts.joints, A.quick).verdict) ? s : null }
    let from = c, text = Ask.better(c, Q.supplyText, findSupply), sup = holds(text)
    if (!sup) { const weak = feedCheck(S.facts, findSupply('4 AA')), buy = weak && Ask.shopping(weak, findSupply); if (buy && holds(buy.text)) { from = weak; text = buy.text; sup = findSupply(text) } }
    const list = from.fix || [], at = Math.max(0, list.findIndex(x => /gives [\d.]+ V and [\d.]+ A/.test(x)))
    for (const [i, full] of list.slice(0, Math.max(2, at + 1)).entries()) { const [text_, fine] = Ask.parts(full); out.push({text: text_, fine, full, ...i === at && sup && {label: `Try ${Ask.supplyName(sup)}`, strong: true, use: () => feed(text)}}) }
    A.tips = out.slice(); if (here()) paintTips()
    // before somebody pays for stronger servos: said only if even a very good example of this supply starves them too
    const n = c.verdict !== 'danger' && stronger(Q.servo.name)
    if (n) {
      const count = Q.count || S.facts.joints, q = await make({...Q, servo: {name: n, ref: n}, strength: 1}).then(r => engine.quickPower(planted(r))).catch(() => null), x = q && powerCheck(Q.supply, SERVOS[n], count, Ask.forCount(q, count / S.facts.joints)), off = u => u.shuts_down || u.range.strength[1] < .5
      if (!here()) return
      if (x && (off(x.stand) || off(x.walk))) out.push(Ask.noHelp(n, off(x.stand) ? 'standing' : 'walking', (off(x.stand) ? (q.stand_range || [q.stand])[0] : q.walk[0]) * count / S.facts.joints, /^(sinks|drops)$/.test(r.id)))
    }
  } else if (r.id !== 'race') {
    // the longest legs, or the feet furthest out, that would do. The chart is straight between its points and the truth is not, so the engine tries it before we say it
    const fits_ = k => { for (let l = Math.floor((r.at - .005) * 200) / 200; l >= A.chart[0].leg; l -= .005) { const p = Ask.between(A.chart, l); if (p[k] > p.bare && p[k] * .98 >= r.mass) return l } return 0 }
    const goal = A.chart.length ? ['race', 'holds'].find(fits_) : null
    if (goal === 'race' || goal && r.id === 'sinks') for (let l = fits_(goal), i = 0; i < 4 && l >= A.chart[0].leg; i++, l -= .005) {
      const level = await stands(planted(await make({...Q, leg: l}))).catch(() => null), better = goal === 'race' ? 'walking is worth a try' : 'it stands'
      if (!here()) return
      if (level !== 'race' && (goal === 'race' || level !== 'doubtful')) continue
      use(r.out ? `Feet ${Ask.cm(l)} out instead of ${Ask.cm(r.at)}: ${better}.` : `Legs of ${Ask.cm(l)} instead of ${Ask.cm(r.at)}: ${better}.`, `Use ${Ask.cm(l)}`, {leg: l, total: Q.total}, r.out ? 'It costs nothing: the legs stay, only their angles change.' : '', r.out && {strong: true, short: `Pull its feet in to ${Ask.cm(l)}`})
      break
    }
    const lim = r.max?.race || r.id === 'sinks' && r.max?.holds
    if (lim && lim < r.mass) { const m = Math.floor(lim * 20) / 20; if (m > A.bare) use(`${Ask.exact(m)} in all instead of ${Ask.exact(r.mass)}: ${r.max.race ? 'walking is worth a try' : 'it stands'}.`, `Use ${Ask.exact(m)}`, {total: m, leg: Q.leg}) }
    A.tips = out.slice(); if (here()) paintTips()
    const now = safeServo(), fits = Q.body.preset?.fits
    if (now) {
      for (const n of stronger_(now, 1.1).filter(n => !fits || fits.includes(SERVOS[n].class)).slice(0, 12)) {      // each one is tried, so not all of the table
        const q = {...Q, servo: {name: n, ref: n}, strength: 1}, h = await make(q).then(r => engine.canStand(planted(r))).catch(() => null)
        if (!here()) return
        if (!h || h.level !== 'ok' || h.load > HOT) continue
        const s = SERVOS[n]
        out.push({text: `${n} instead: standing takes ${pct(h.load)} of its strength${r.id === 'sinks' ? '' : `, not ${pct(A.res.load)}`}.${s.class !== now.class ? ' It has another size, so other brackets.' : ''}${!!s.bus !== !!now.bus ? ' It needs a bus board.' : ''}`, label: `Use ${n}`, use: () => { Object.assign(Q, {servo: {name: n, ref: n}, own: true, strength: 1}); touch_() }})
        break
      }
    }
  }
  A.tips = out; if (here()) { paintTips(); space(0) }
}

// ---- the fields

/** A text field with a list under it. find(text) -> [{label, note, value}], choose(value or null, text). Nothing that is typed is lost: leaving the field takes it. */
function pickField(input, list, find, choose) {
  let items = [], at = -1, dirty = false
  const shut = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); at = -1 }
  const mark = i => { at = i; [...list.children].forEach((o, k) => o.setAttribute('aria-selected', k === i)); const o = list.children[i]; if (o) { input.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({block: 'nearest'}) } else input.removeAttribute('aria-activedescendant') }
  const show = () => {
    items = find(dirty ? input.value : '')
    list.replaceChildren(...items.map((x, i) => { const fits = list.id === 'servoList' && Q.body.preset?.fits, o = el('div', undefined, 'opt' + (fits && theClass(x.value?.ref) && !fits.includes(theClass(x.value.ref)) ? ' unfit' : '')); o.id = `${list.id}${i}`; o.setAttribute('role', 'option'); o.setAttribute('aria-selected', false); o.append(el('b', x.label), el('span', (o.classList.contains('unfit') ? 'does not fit, ' : '') + (x.note || ''))); o.onpointerdown = e => e.preventDefault(); o.onclick = () => take(x); return o }))
    list.hidden = !items.length; input.setAttribute('aria-expanded', !!items.length); at = -1
  }
  const take = x => { dirty = false; shut(); choose(x ? x.value : null, x ? x.label : input.value) }
  input.addEventListener('focus', () => { dirty = false; input.select(); show() }); input.addEventListener('click', () => { if (list.hidden) { dirty = false; input.select(); show() } })
  input.addEventListener('input', () => { dirty = true; show() })
  input.addEventListener('blur', () => { shut(); if (dirty) take(null) })
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) show(); if (items.length) mark((at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + items.length) % items.length) }
    else if (e.key === 'Enter') { e.preventDefault(); take(at >= 0 ? items[at] : null) } else if (e.key === 'Escape') { if (!list.hidden) { e.stopPropagation(); dirty = false; shut(); fields() } }
  })
}
pickField($('servo'), $('servoList'), text => {
  const all = () => Object.keys(SERVOS).sort((a, b) => popular(b) - popular(a) || moves(SERVOS[a]) - moves(SERVOS[b])).map(n => ({label: n, note: `${(moves(SERVOS[n]) / .0980665).toFixed(1)} kg cm, ${SERVOS[n].basis === 'similar' ? 'similar one measured' : SERVOS[n].basis}`, value: {name: n, ref: n}}))
  if (!text.trim()) return all()
  try { return Ask.servosFor(text).map(h => ({label: h.name, note: h.why === 'number' ? 'just this number, as sold' : h.why === 'test' ? 'your test' : `${(moves(servoOf(h.servo)) / .0980665).toFixed(1)} kg cm, ${SERVOS[h.name]?.basis === 'similar' ? 'similar one measured' : SERVOS[h.name]?.basis || ''}`, value: Ask.pickHit(h)})) } catch { return [] }
}, (v, text) => {
  if (!v && !text.trim()) { $('servo').value = Q.servo.name; $('servo').setAttribute('aria-invalid', false); fields(); return }
  try { const s = v || Ask.takeServo(text); servoOf(s.ref); Object.assign(Q, {servo: {name: s.name, ref: s.ref, also: v ? '' : Ask.mixed(text, s.name)}, own: true, strength: 1}); S.base = comes(Q.body); $('servo').value = s.name; $('servo').setAttribute('aria-invalid', false); touch_() }
  catch (e) { $('servo').setAttribute('aria-invalid', true); $('servoSays').textContent = `${cap(e.message)}.`; $('servoSays').classList.add('bad'); strange(text) }
})
const SUPPLIES = [['4 AA', 'batteries, 6 V when new'], ['4 AA NiMH', 'rechargeable'], ['6 V 5 cell NiMH 2000 mAh', 'RC pack'], ['two 18650', 'in a row, 7.4 V'], ['2S LiPo 2200 mAh 25C', '7.4 V'], ['2S LiPo 2200 mAh 25C through a 10 A buck', 'set to 5 or 6 V'], ['9 V block', ''], ['USB power bank', '5 V'], ['5 V 3 A adapter', ''], ['5 V 10 A adapter', ''], ['5 V pin of the Arduino', '']]
pickField($('supply'), $('supplyList'), text => [...Q.supplyText ? [{label: 'I do not know yet', note: '', value: ''}] : [], ...SUPPLIES.filter(([t]) => !text.trim() || t.toLowerCase().includes(text.trim().toLowerCase())).map(([t, n]) => ({label: t, note: n, value: t}))], (v, text) => {
  feed((v ?? text).trim().slice(0, 120))
})
const between = () => { if (!Q.supply) return; const k = $('between').value, a = typedNumber('regAmps'), was = Q.supply.between || {}; Q.supply = {...Q.supply, between: k === 'buck' ? {...was, kind: /^(buck|bec|boost)$/.test(was.kind) ? was.kind : 'buck', volts: was.volts ?? null, amps: a, count: was.count || 1} : {kind: k, volts: null, amps: null, count: 1}}; Q.supplyText = Q.supplyText.replace(/,? (through|via|with) (a|an|the) .*$|,? straight.*$/i, '') + (k === 'buck' ? ` through a ${a ? a + ' A ' : ''}buck` : k === 'arduino' ? ' through the Arduino' : ''); $('supply').value = Q.supplyText; Q.supply = readSupply(Q.supplyText) || Q.supply; fields(); touch_() }
$('between').onchange = between; $('regAmps').onchange = between

for (const [id, key, read] of [['total', 'total', Ask.readKg], ['leg', 'leg', Ask.readLeg]]) {
  const take = () => {
    const v = read($(id).value), bad = Number.isNaN(v) || key === 'leg' && v && (v < .01 || v > 1.2) || key === 'total' && v > 40
    $(id).setAttribute('aria-invalid', bad); $('sizeSays').textContent = bad ? key === 'leg' ? `${sprawls(S.base) ? 'From a foot to the servo that lifts its leg' : 'Upper plus lower leg'}: a number in cm, 1 to 120.` : 'Total weight: a number in kg, at most 40. "900 g" and "2 lb" work too.' : ''
    if (bad || v === Q[key]) return
    Q[key] = v; touch_()
  }
  let soon = 0
  $(id).oninput = () => { clearTimeout(soon); soon = setTimeout(take, 450) }
  const mark = $(id === 'leg' ? 'dimLeg' : 'dimMass'); $(id).onfocus = () => mark.classList.add('on'); $(id).onblur = () => mark.classList.remove('on')      // the robot shows what is meant
  $(id).onchange = () => { clearTimeout(soon); take(); fields() }
  $(id).onkeydown = e => { if (e.key === 'Enter') { clearTimeout(soon); take() } }
}
$('liftG0').onchange = $('liftCm0').onchange = () => {
  const g = typedNumber('liftG0'), c = typedNumber('liftCm0')
  if (!g || !c) return
  try { const s = Ask.tested(Q.servo.ref, g, c); Object.assign(Q, {servo: s, own: true, strength: 1}); touch_() } catch (e) { $('servoSays').textContent = cap(e.message) + '.'; $('servoSays').classList.add('bad') }
}
$('size').oninput = e => { S.p.size = +e.target.value; touch_() }
$('color').oninput = e => { S.p.color = e.target.value; touch_() }
$('name').onchange = e => { S.p.name = e.target.value.trim() || neutral(S.base).name; e.target.value = S.p.name; touch_() }

// ---- planning it, or built it

$('symptoms').append(...SYMPTOMS.map(({id, label}, i) => { const b = button(label, () => { Q.symptom = id; Q.told = {}; stageOf(); paintCauses(); if (innerWidth <= 760) scrollBy(0, $('causes').getBoundingClientRect().top - $('stage').offsetHeight - 6) }); b.setAttribute('role', 'radio'); b.dataset.id = id; return b }))
function stageOf() {
  for (const b of $('when').children) { const on = !!b.dataset.built === Q.built; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1 }
  $('symptoms').hidden = !Q.built; [...$('symptoms').children].forEach((b, i) => { const on = b.dataset.id === Q.symptom; b.setAttribute('aria-checked', on); b.tabIndex = on || !Q.symptom && !i ? 0 : -1 })
}
for (const b of $('when').children) b.onclick = () => { Q.built = !!b.dataset.built; stageOf(); paintCauses() }

// ---- what is it?

const pictures = new Map(), ALIKE = {dog8: 'dog12', hexapod12: 'hexapod18', spotmicro: 'dog12', spider12: 'spider'}      // pale, until the engine is there and can draw the right one
function zoo() {
  const first = [...bodies.filter(b => b.yours), ...bodies.filter(b => b.first), ...bodies.filter(b => b.preset)], more = bodies.filter(b => !b.first && !b.preset && !b.yours), open = allBodies || more.includes(Q.body), had = $('zoo').contains(document.activeElement)
  const tile = b => { const t = el('button'), c = document.createElement('canvas'), on = b === Q.body, what = `${countServos(b.robot)} servos`; t.type = 'button'; t.dataset.name = b.id; t.setAttribute('role', 'radio'); t.setAttribute('aria-checked', on); t.tabIndex = on ? 0 : -1; c.width = 208; c.height = 124; t.append(c, el('span', b.name), el('small', what)); t.setAttribute('aria-label', `${b.name}${b.legs ? `, ${b.legs} legs` : ''}, ${what}${b.preset ? ', a published robot' : ''}`); t.onclick = () => { touched = true; pickBody(b); $('zoo').querySelector('[aria-checked=true]')?.focus({preventScroll: true}) }; const own = pictures.get(b.id), pic = own || pictures.get(ALIKE[b.id]); if (pic) c.getContext('2d').drawImage(pic, 0, 0); c.classList.toggle('guess', !own); return t }
  $('zoo').replaceChildren(...[...first, ...open ? more : []].map(tile))
  $('moreBodies').hidden = open; $('moreBodies').setAttribute('aria-expanded', open)
  if (had) $('zoo').querySelector('[aria-checked=true]')?.focus({preventScroll: true})
}
$('moreBodies').onclick = () => { allBodies = true; zoo(); $('zoo').querySelector('[data-name=crab]')?.focus() }
$('ownJson').onclick = () => $('edit').click()
/** Arrow keys move inside a radio group, as everywhere else. */
for (const id of ['zoo', 'legs', 'when', 'symptoms']) $(id).addEventListener('keydown', arrows)
$('copies').addEventListener('keydown', arrows)
function arrows(e) {
  const d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key], b = e.target.closest('[role=radio]'), all = b ? [...b.parentElement.querySelectorAll('[role=radio]')] : [], i = all.indexOf(b)
  if (!d || i < 0) return
  e.preventDefault(); const to = all[(i + d + all.length) % all.length], box = b.parentElement; to.focus(); to.click(); if (!to.isConnected) box.querySelector('[aria-checked=true]')?.focus()
}

/** A small picture from the same renderer: drawn on the big canvas, and cut out where something is, so that it fills its place whatever shape the canvas has. far: distance in
    sizes of what is drawn, enough to have all of it in the picture. */
function snapshot(out, view, size, far, cam) {
  const cv = $('gl'), dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth * dpr | 0, H = cv.clientHeight * dpr | 0, keep = {...scene.cam}
  if (!W || !H) return
  Object.assign(scene.cam, {zoom: 1, ...cam}); scene.draw({...view, far: far * size, bare: true}); Object.assign(scene.cam, keep)
  const probe = document.createElement('canvas'), n = probe.width = 240, m = probe.height = Math.max(1, Math.round(n * H / W)), c = probe.getContext('2d', {willReadFrequently: true}); c.drawImage(cv, 0, 0, W, H, 0, 0, n, m)
  const px = c.getImageData(0, 0, n, m).data; let x0 = n, x1 = -1, y0 = m, y1 = -1
  for (let i = 3, k = 0; i < px.length; i += 4, k++) if (px[i] > 24) { const x = k % n, y = k / n | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  if (x1 < 0) return
  const s = W / n, k = 1.06 * Math.max((x1 - x0 + 1) * s / out.width, (y1 - y0 + 1) * s / out.height), w = out.width * k, h = out.height * k
  out.getContext('2d').drawImage(cv, (x0 + x1 + 1) / 2 * s - w / 2, (y0 + y1 + 1) / 2 * s - h / 2, w, h, 0, 0, out.width, out.height)
}
/** The bodies, each drawn once. */
function portrait(id, f) {
  const c = document.createElement('canvas'), ps = scene.parts(f.geoms); c.width = 208; c.height = 124
  snapshot(c, standing(ps, f).frame(0), f.size, 2.6, {az: -.95, el: .3}); scene.drop(ps); pictures.set(id, c)
  const t = $('zoo').querySelector(`[data-name="${id}"] canvas`); if (t) { t.width = 208; t.classList.remove('guess'); t.getContext('2d').drawImage(c, 0, 0) }
}
/** The example race as a small still on its button: the same dog on three servos. */
function stillRace() {
  const f = START.dog.facts, own = rgb(f.color), wide = 2 * reach(f) + .1 * f.size
  const actors = [0, 1, 2].map(i => { const c = rgb(COLORS[i]), parts = scene.parts(f.geoms.map(g => Math.hypot(...g.c.map((v, k) => v - own[k])) < .03 ? {...g, c} : g)); return {parts, M: standing(parts, f).frame(0).actors[0].M.map(m => { const q = m.slice(); q[12] += .75 * f.size * i; q[13] += wide * (i - 1); return q })} })
  snapshot($('seeSample').querySelector('canvas'), {actors, aim: [.75 * f.size, 0, .5 * f.height], span: 3 * f.size}, f.size, 4.6, {az: -1.15, el: .42}); for (const a of actors) scene.drop(a.parts)
}
/** The bodies without stored facts can only be drawn once the engine is there. */
async function portraits() {
  for (const b of bodies) if (b.like && !pictures.has(b.id)) portrait(b.id, START[b.like].facts)
  stillRace()
  zoo()
  await physics()
  for (const b of bodies) if (!pictures.has(b.id)) try { portrait(b.id, await engine.build(planted(b.robot))) } catch (e) { console.warn(b.id, e) }
}

// ------------------------------------------------------------------ JSON

let before = null, typed = 0
$('edit').onclick = () => { before = S.robot; asked++; $('code').value = pretty(S.robot); mode('json'); display(); tryCode(); if (innerWidth <= 760) scrollTo(0, 0) }
$('unjson').onclick = () => {
  clearTimeout(typed); $('teach').disabled = false; touched = true
  home()
}
$('code').oninput = () => { clearTimeout(typed); typed = setTimeout(tryCode, 250); $('teach').disabled = true }
async function tryCode() {
  const says = (t, no) => { $('codeSays').textContent = t; $('codeSays').classList.toggle('no', !!no); $('teach').disabled = !!no }, text = $('code').value
  let r
  try { if (text.length > 200000) throw new Error('more than 200,000 letters'); r = JSON.parse(text) } catch (e) { says('Not valid JSON: ' + e.message, true); return }
  try {
    limits(r)
    if (!engine?.mj) says('Loading the physics engine…')
    await physics()
    const f = await engine.build(planted(r))
    if (S.mode !== 'json' || $('code').value !== text) return
    if (JSON.stringify(r) !== JSON.stringify(before)) mine(r, f)
    S.facts = f; numbers(); notes(f.notes); display()
    says(`This works: ${f.joints} servos, ${f.feet.length} feet on the floor.`)
  } catch (e) { if (S.mode === 'json' && $('code').value === text) says(e.name === 'Problem' ? cap(e.message) : offline(e), true) }
}
const cap = s => /^\w+\[/.test(s) ? s : s[0].toUpperCase() + s.slice(1)      // body[0] stays as it is written in the file

// ------------------------------------------------------------------ learning

const STEPS = [['Try many ideas', 'Short walks: long steps, small steps, trot, crawl'], ['Keep the best three', 'Fast is not enough now: the floor gets slippery, the gears loose, the motors weak'], ['Fine-tune the winner', 'Joint by joint, in worse and worse worlds'], ['Exam', '100 new worlds it has never seen']]
$('steps').append(...STEPS.map(([a, b]) => { const li = el('li'), s = el('span', a); s.append(el('span', b)); li.append(s); return li }))
const step = k => [...$('steps').children].forEach((li, i) => { li.className = i < k ? 'done' : i === k ? 'now' : ''; if (i === k) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current') })

/** Its name in a title: "spider12" is the name of a file, the robot is a spider. */
const called = () => { const n = cap(String(S.robot.name || 'robot')); return Q.body.yours ? n : n.replace(/\d+$/, '') || n }
let dots = [], crest = [], top = 1, latest = null, enough = false, testing = false
async function teach({longer = false} = {}) {
  const start = longer && S.gait ? S.gait : undefined
  leave()
  const me = job = new AbortController()
  dots = []; crest = []; latest = null; enough = testing = false; look('learn'); if (phone) scene.cam.el = .62; mode('learn'); step(0); chart()
  $('learnTitle').textContent = `${called()} is learning`; $('learnLead').textContent = engine?.mj ? 'It starts with no idea how to walk.' : 'Loading the physics engine, 1.5 MB…'
  $('lWalks').textContent = $('lSec').textContent = '0'; speed('lSpeed', 0); $('track').firstElementChild.style.width = 0; $('enough').hidden = true; $('stop').disabled = false
  view = standing(parts, S.facts)
  try {
    await physics()
    const facts = await engine.build(S.robot)
    if (me.signal.aborted) throw me.signal.reason
    S.facts = facts; setParts(facts)
    view = show = heats(engine.mj, scene, parts, facts, facts.live, phone ? 5 : 7)
    aim = far = null
    $('learnLead').textContent = start ? 'It goes on from what it knows.' : phone ? 'It starts with no idea how to walk. On a phone it practises half as long as on a laptop.' : 'It starts with no idea how to walk.'
    const n = budget(facts) * (longer ? 2 : 1), t0 = performance.now()
    let out
    const clock = setInterval(() => { $('lSec').textContent = Math.round((performance.now() - t0) / 1000) }, 250)
    try { out = await engine.practise(S.robot, {budget: n, once: true, seed: S.seed, start, signal: me.signal, onProgress: p => { if (job === me) progress(p) }}) } catch (e) {
      if (!enough || job !== me) throw e
      const gait = {...latest.bestGait, mode: 'free', evals: latest.walks, seconds: latest.seconds}
      const signal = (job = new AbortController()).signal
      out = {gait, result: await engine.exam(S.robot, gait, {spare: false, signal, onProgress: progress})}
      if (signal.aborted) throw signal.reason
    } finally { clearInterval(clock) }
    S.gait = out.gait; S.result = out.result; S.sent = false; S.seed++
    S.took = (performance.now() - t0) / 1000
    if (view === show && testing) await new Promise(ok => { const wait = () => show && show.time < 3.6 && !document.hidden ? setTimeout(wait, 100) : ok(); wait() })      // let the exam that is on screen end
    if (S.mode === 'learn') await ride({finish: true})
  } catch (e) {
    if (job && job !== me && !job.signal.aborted) return
    if (e.name !== 'AbortError') console.warn(e)
    leave()
    if (S.mode !== 'learn') return
    home()
    if (e.name !== 'AbortError') notes([e.name === 'Problem' ? e.message : engine ? 'The search stopped: ' + e.message : offline(e)], true)
  }
}
$('teach').onclick = () => teach()
$('stop').onclick = () => { const j = job; $('stop').disabled = true; j?.abort(new DOMException('stopped', 'AbortError')) }
$('enough').onclick = () => { enough = true; $('enough').hidden = true; job?.abort(new DOMException('enough', 'AbortError')) }

const speed = (id, v) => { const e = $(id); e.replaceChildren(v.toFixed(2), el('small', ' m/s')) }
function progress(p) {
  if (p.phase === 'exam') {
    step(3)
    if (!testing) { testing = true; $('learnLead').textContent = 'The exam: one robot, in worlds it has not practised in.'; $('enough').hidden = true; if (show && latest) begin() }
    $('track').firstElementChild.style.width = 100 * p.done + '%'
    return
  }
  latest = p
  if (p.round > 1) $('learnLead').textContent = p.round === 2 ? 'It has found some ways to walk. Now they have to hold up.' : 'One walk is left. It gets better joint by joint.'
  step(p.round - 1)
  $('lWalks').textContent = p.walks.toLocaleString('en'); $('track').firstElementChild.style.width = Math.min(100, 100 * p.walks / p.budget) + '%'
  $('enough').hidden = p.round < 2
  // speed: meters over the whole time it was given, so that an early fall does not look fast
  const long = Math.max(...p.sample.map(s => s.seconds)), v = s => Math.max(0, s.distance) / Math.max(long, 3)
  for (const s of p.sample) dots.push([p.walks, v(s), s.fell])
  const b = v(p.sample[0]); crest.push([p.walks, b]); top = p.budget
  speed('lSpeed', Math.max(...crest.slice(-5).map(c => c[1])))
  chart()
  if (!show.running) begin()
}
/** The next heat: the best walk in the middle, then good and bad ones from the same round. */
function begin() {
  if (testing) { show.start(TESTS({...latest.bestGait}, S.facts.height)); tags(TESTS().map(t => t.name)); $('caption').replaceChildren(el('span', 'The same walk, in different worlds.')); return }
  const s = latest.sample, k = show.places, pick = s.length <= k ? s : [s[0], ...Array.from({length: k - 1}, (_, i) => s[1 + Math.round(i * (s.length - 2) / (k - 2))])]
  show.start(pick); tags([])
  $('caption').replaceChildren(el('span', `${k} of the walks it has just tried. The one in color did best.`))
}
function heat({run}) {
  if (show.time > (testing ? 4.2 : 3.4) && !(testing && S.gait)) begin()
  const t = $('tags').children
  for (let i = 0; i < t.length; i++) { const M = run[i].M[1], [x, y, d] = scene.onto([M[12], M[13], S.facts.height * 1.1 + S.facts.size * .3]); t[i].style.left = x + 'px'; t[i].style.top = y + 'px'; t[i].classList.toggle('fell', !!run[i].down); t[i].hidden = d < 0 }
}
const tags = names => $('tags').replaceChildren(...names.map(n => el('span', n)))

/** Every try as a dot, the best of each round as a line. One axis, meters per second. */
function chart() {
  const c = $('chart'), W = c.clientWidth, H = c.clientHeight, k = Math.min(2, devicePixelRatio || 1), x = c.getContext('2d')
  if (!W) return
  if (c.width !== W * k) { c.width = W * k; c.height = H * k }
  x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H); x.font = '12px ui-sans-serif,system-ui,sans-serif'
  const high = Math.max(.1, ...dots.map(d => d[1])) * 1.12, unit = [.05, .1, .2, .5, 1, 2].find(u => high / u <= 3.2) || 5, X = v => 30 + v / top * (W - 38), Y = v => H - 6 - v / high * (H - 16)
  x.lineWidth = 1; x.textAlign = 'right'; x.textBaseline = 'middle'
  for (let v = 0; v <= high; v += unit) { x.strokeStyle = 'rgba(27,31,39,.1)'; x.beginPath(); x.moveTo(30, Y(v) + .5); x.lineTo(W, Y(v) + .5); x.stroke(); x.fillStyle = '#5f6673'; x.fillText(v ? v.toFixed(unit < .1 ? 2 : 1) : '0', 24, Y(v)) }
  for (const [a, b, fell] of dots) { x.fillStyle = fell ? 'rgba(95,102,115,.22)' : 'rgba(95,102,115,.5)'; x.beginPath(); x.arc(X(a), Y(b), 2, 0, 7); x.fill() }
  if (!crest.length) return
  x.strokeStyle = '#e4572e'; x.lineWidth = 2; x.lineJoin = 'round'; x.beginPath(); crest.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](X(a), Y(b))); x.stroke()
  const [a, b] = crest.at(-1); x.fillStyle = '#e4572e'; x.beginPath(); x.arc(X(a), Y(b), 4, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.stroke()
}

// ------------------------------------------------------------------ driving

let sayT = 0, steering = false
const say = (s, ms = 3500) => { const e = $('say'); e.textContent = s; e.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('on'), ms) }
const two = (id, a, b) => $(id).replaceChildren(a, ...b ? [el('small', b)] : [])
const ui = {
  say, learning: () => steering,
  meters({speed: v, way, amps, peak, load, servo}) { $('mSpeed').textContent = v.toFixed(2) + ' m/s'; $('mWay').textContent = way.toFixed(2) + ' m'; if (amps !== null) two('mAmps', amps.toFixed(1) + ' A', `peak ${peak.toFixed(1)} A`); two('mLoad', pct(load), servo); $('mLoadBox').classList.toggle('hot', load > .36) },
  pad({can, on, going}) { for (const b of $('pad').children) { b.disabled = !can[b.dataset.go]; b.classList.toggle('on', on.has(b.dataset.go)) } $('go').textContent = going ? 'Stop' : 'Walk' },
}
/** S.gait takes the stage. finish: also find the spare weight and teach it to steer, while it already walks. */
async function ride({finish = false, exam = false} = {}) {
  try {
    if (!engine?.mj) say('Loading the physics engine, 1.5 MB…', 60000)
    await physics()
    const facts = await engine.build(S.robot), live = await engine.live(S.robot, S.gait)
    leave()
    S.facts = facts; setParts(facts)
    mode('result'); look('result')
    drive = createDrive(engine.mj, scene, live, {parts, nb: facts.bodies.xpos.length / 3, size: facts.size, feet: facts.feet}, ui, {cruise: !still})
    aim = far = null
    for (const k of ['weight', 'grip', 'motor']) { $(k).value = {weight: 0, grip: 1, motor: 100}[k]; tune(k) }
    $('mAmpsBox').hidden = !live.amps; $('meters').hidden = false
  } catch (e) { say(e.name === 'Problem' ? cap(e.message) : offline(e), 7000); return }
  steering = finish; hint(); verdict()
  if (!finish && !exam) { address(); return }
  const me = job = new AbortController(), {signal} = me
  try {
    if (exam) {
      const r = await engine.exam(S.robot, S.gait, {signal}), d = S.gait.drive
      if (d) { const {waves, ...can} = d; r.steering = {...can, ...await engine.ride(S.robot, S.gait, {signal})} }
      if (job !== me) return
      S.result = r
    } else {
      const o = await engine.finish(S.robot, S.gait, S.result, {signal, onProgress: p => { if (job === me) { const s = $('steerSays'); if (s) s.textContent = `Learning it now, ${Math.round(100 * p.done)}%` } }})
      if (job !== me) return
      S.gait = o.gait; S.result = o.result; steering = false
      if (o.gait.drive) { drive?.learned(o.gait); if (drive && o.result.steering && (o.gait.drive.back || o.gait.drive.turn || o.gait.drive.side)) say(!o.gait.drive.turn ? 'It has learned more moves. It cannot turn yet.' : touch ? 'It can steer now. Hold an arrow.' : 'It can steer now. Use the arrow keys.', 4500) }
    }
    job = null; steering = false; verdict(); hint(); address()
  } catch (e) { if (job === me) { steering = false; job = null; if (e.name !== 'AbortError') console.warn(e); verdict(); hint() } }
}
function hint() {
  if (!drive) return
  const c = drive.can, moves = c.l || c.b || c.sl
  $('hint').textContent = steering ? 'It walks forward. Turning and going back come next. Drag the robot to pull it.' : (S.result?.verdict === 'DOES NOT WALK' ? 'Space stops it. ' : moves ? `${c.l ? 'Arrow keys steer' : c.b ? 'The up and down arrows walk' : 'The up arrow walks'}${c.sl ? ', Q and E step sideways' : ''}, space stops. ` : 'It only learned to walk forward; space stops it. ') + 'Drag the robot to pull it. Every ball is heavier than the last.'
}
function tune(k) { const t = drive.tune(k, +$(k).value), o = $('o' + cap(k)); o.textContent = t; $(k).setAttribute('aria-valuetext', t) }
for (const k of ['weight', 'grip', 'motor']) { $(k).oninput = () => drive && tune(k); $(k).onpointerup = e => e.target.blur() }
$('ball').onclick = () => drive?.throwBall(); $('go').onclick = () => drive?.go()
$('more').onclick = () => $('more').setAttribute('aria-expanded', document.body.classList.toggle('tune'))
$('drive').addEventListener('click', e => { if (e.detail) document.activeElement?.blur() })      // after a mouse click the space bar belongs to the robot again

const KEYS = {ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', KeyQ: 'sl', KeyE: 'sr'}
const own = e => drive && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
addEventListener('keydown', e => {
  if (!own(e)) return
  if (e.code === 'Space') { if (/^(BUTTON|A)$/.test(e.target.tagName)) return; e.preventDefault(); if (!e.repeat) drive.go() } else if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) drive.press(e.code, KEYS[e.code]) }
})
addEventListener('keydown', e => { if (e.key === 'Escape' && job && /^(learn|race)$/.test(S.mode)) $(S.mode === 'learn' ? 'stop' : 'raceStop').click() })
addEventListener('keyup', e => { if (KEYS[e.code]) drive?.press(e.code, null) })
addEventListener('blur', () => drive?.release()); document.addEventListener('visibilitychange', () => { if (document.hidden) drive?.release() })
{                                             // the pad: hold, slide from arrow to arrow, use two thumbs
  const pad = $('pad'), over = e => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('#pad button'); drive?.press('p' + e.pointerId, b && !b.disabled ? b.dataset.go : null) }
  pad.onpointerdown = e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); const b = e.target.closest('button'); if (b?.disabled) drive?.press('x', b.dataset.go); over(e) }
  pad.onpointermove = e => { if (pad.hasPointerCapture(e.pointerId)) over(e) }
  pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = e => drive?.press('p' + e.pointerId, null)
  pad.oncontextmenu = e => e.preventDefault()
  for (const b of pad.children) {
    b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) drive?.press('b', b.dataset.go) } }
    b.onkeyup = e => { if (e.key === ' ' || e.key === 'Enter') drive?.press('b', null) }
  }
}
function band() {
  const g = $('band').firstElementChild, b = drive.band()
  g.toggleAttribute('hidden', !b)
  if (!b) return
  const [l, a, c, s] = g.children, [x, y] = b.from, [X, Y] = b.to, set = (e, o) => { for (const i in o) e.setAttribute(i, o[i]) }
  set(l, {x1: x, y1: y, x2: X, y2: Y, 'stroke-width': 6 - 3.6 * b.share}); set(a, {cx: x, cy: y}); set(c, {cx: X, cy: Y}); set(s, {x: X + 17, y: Y - 12}); s.textContent = b.newton.toFixed(1) + ' N'
}
function strip() {                            // which foot stood on the ground during the last 1.6 s
  const F = S.facts.feet, c = $('feet').querySelector('canvas'), x = c.getContext('2d'), w = c.width, pad = 104
  $('feet').hidden = !F.length
  if (!F.length || !c.offsetWidth) return
  const h = F.length * 30 + 2; if (c.height !== h) { c.height = h; c.style.height = h / 2 + 'px' }
  x.clearRect(0, 0, w, h); x.font = '500 20px ui-sans-serif,system-ui'
  F.forEach((f, k) => { x.fillStyle = '#5f6673'; x.fillText(f.name.slice(0, 11), 0, k * 30 + 21); x.fillStyle = 'rgba(27,31,39,.08)'; x.fillRect(pad, k * 30 + 5, w - pad, 20); x.fillStyle = S.facts.color; for (let i = 0; i < 80; i++) if (drive.foot(k, i)) x.fillRect(pad + i / 80 * (w - pad), k * 30 + 5, (w - pad) / 80 + 1, 20) })
}

// ------------------------------------------------------------------ which servos do I need

/** The race: who runs, what they did, and what was asked for. entries stay until the robot or its load changes. */
const T = {example: false, paused: false, servos: [], list: null, all: false, chosen: false, mine: null, holds: {}, entries: null, extra: 0, need: 1, asked: false, track: null, live: [], sent: false, back: null, of: null, order: 0, shown: false}
const canStand = async r => holding(await engine.canStand(r))
const what = () => Q.body.noun, laden = () => carry(S.robot, T.extra)
/** The list to choose from: at most eight servos that people use, with one that is just too weak, all of the table on request, and always what races, the robot's own and mine. */
function all() {
  const out = [...T.all ? Object.keys(SERVOS) : T.list || []]
  for (const s of [...T.servos, ...T.of?.servo ? [T.of.servo] : [], ...T.mine ? [T.mine] : []]) { const i = out.findIndex(x => servoName(x) === servoName(s)); if (i < 0) out.push(s); else if (typeof s === 'object') out[i] = s }
  return out
}

/** One bar for one question: how much of its strength does a servo need just to hold the robot? */
function gauge(bar, h) { const i = bar.firstElementChild; i.style.width = clamp(h.share * 100, 2, 100) + '%'; bar.className = 'bar ' + (!h.ok ? 'bad' : h.level === 'problem' || h.share > HOT ? 'warn' : 'good') }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), holdText = h => h.cooks ? `They would overheat just holding this robot: ${pct(h.share)} of their strength` : !h.ok ? h.slips ? 'They hold it only while the feet do not slide' : 'These servos cannot hold it up' : h.level === 'problem' ? `${h.share > HOT ? 'They can hold it, but get hot' : 'They hold it only while they are fresh'}: ${pct(h.share)} of their strength` : `These servos can hold it: ${pct(h.share)} of their strength`
function holdSays(h) { const [p, bar] = $('hold').children; p.replaceChildren(holdText(h), ...h.ok && h.level === 'ok' ? [] : [el('small', `The weakest: ${jointName(h.joint)}.${h.ok ? '' : ' Stronger servos, shorter legs or less weight help.'}`)]); gauge(bar, h) }
let nextHold = null, checking = false
/** Only the newest question counts, but a check that runs may end: so the answer keeps up while a slider moves. */
async function hold(r) {
  nextHold = r
  if (!engine?.mj) { $('hold').firstElementChild.textContent = 'Can these servos hold it? Checking…'; return }
  if (checking) return
  checking = true
  while (nextHold) {
    const r = nextHold
    nextHold = null
    try { const h = await canStand(planted(r)); holdSays(h); if (rest && r === S.robot) sinks(h) } catch (e) { if (e.name !== 'Problem') console.warn(e) }
  }
  checking = false
}
/** The JSON view: the exam's test of standing, nothing else. h: holding() of race.js. */
function sinks(h) {
  rest.weak = h.level === 'ok' ? null : h.joint; rest.ok = h.level !== 'no'
  $('tags').replaceChildren(...rest.weak ? [el('span', joint(h.joint, rest.ok ? h.share : 1), rest.ok ? '' : 'fell')] : [])
  if (!rest.ok) rest.fail(h.slips)
}
const joint = (name, share) => `${jointName(name)}: ${share < 1 ? pct(share) + (innerWidth > 760 ? ' of its strength' : '') : 'too weak'}`

/** The robot in the scene does what the answer says. Without a battery it stands or sinks. With one, three moments follow each other: nothing moves yet, it stands,
    it tries to walk. The servos pull more and more amps, the volts fall, and with too few of them it goes down. */
const REST = .4, STAND = 1.25      // seconds: when the second and the third moment begin
let doing = {}
/** now: straight to the last moment, while the dot is dragged. */
function act(now) {
  if (!rest || !A.state) return
  const id = A.state.id, sup = A.check ? Q.supplyText : '', same = doing.rest === rest && doing.id === id && doing.sup === sup
  if (!same) doing = {rest, id, sup, t: now || !sup ? STAND : 0, phase: -1}
  if (!same || now) moment_(); else label()
}
/** What is left of the strength at this moment; never quite nothing, because a dead servo still turns hard. */
const share_ = u => Ask.left(u) || .03
function moment_(dt = 0) {
  doing.t += dt
  const c = A.check, id = doing.id, phase = doing.t < REST ? 0 : doing.t < STAND || c && id === 'sinks' ? 1 : 2      // what sinks never gets to walk
  if (phase !== doing.phase) {
    doing.phase = phase
    if (phase && !doing.on) {                 // now the servos hold it, with what the supply leaves them
      doing.on = true; rest.tune({strength: c ? share_(c.stand) : 1})
      if (id === 'sinks' && !held()) { rest.fail((A.res.says || []).some(t => /smooth floor/.test(t))); caption() }
    }
    if (phase === 2 && id === 'drops') { rest.tune({strength: share_(c.walk)}); rest.walk() }
    label(); gauges()
  }
  if (id === 'drops' && phase === 2 && doing.t > STAND + 1.8 && !doing.late) { doing.late = true; if (!rest.sunk) rest.fail(false) }      // near the limit: show what the exam found
}
/** Beside the robot: the volts that reach the servos when they are too few, else the servo that works hardest when it works too hard. */
function label() {
  if (!A.state || !A.res) return              // no answer: nothing to write beside the robot
  const st = A.state, r = A.res, down = st.id === 'sinks' || st.id === 'drops', u = st.id === 'drops' ? A.check?.walk : A.check?.stand
  rest.ok = !down
  let text = ''
  if (starved()) { if (down && doing.phase >= (st.id === 'drops' ? 2 : 1)) text = u.shuts_down ? A.says?.brief || 'the supply gives up' : `${Ask.volts(u)} at the servos` } else if (down || r.load > HOT) text = joint(r.joint, down ? 1 : r.load)
  rest.weak = text && !(starved() && innerWidth < 900) ? r.joint : null; if (innerWidth < 900) text = ''      // a small picture has no room for words: a ring marks the joint, the scale and the line below say the rest
  if ($('tags').textContent !== text) $('tags').replaceChildren(...text ? [el('span', text, down ? 'fell' : '')] : [])
}
const LOADS = [{to: 36, cls: 'good', name: 'fine for long'}, {to: 50, cls: 'mid', name: 'warm'}, {to: 100, cls: 'poor', name: 'overheats'}], dials = {load: createGauge($('gLoad'), 'Strength used just to stand'), volts: createGauge($('gVolts'), 'Servo volts')}
/** The two scales in the scene. */
function gauges() {
  const c = A.check, r = A.res, st = A.state, on = !!r && !!st && !!rest && S.mode === 'design' && !S.sample; $('gauges').hidden = !on
  if (!on) return
  const phase = doing.phase ?? 2, down = st.id === 'sinks' && phase > 0 || st.id === 'drops' && phase === 2, load = down ? 1 : r.load
  dials.load.set({title: st.id === 'drops' && phase === 2 ? 'To stand, on the volts left' : 'Strength used just to stand', max: 100, zones: LOADS, to: 100 * load, text: down ? 'over 100%' : load < .05 ? 'under 5%' : pct(load), cls: load > .5 ? 'sinks' : load > HOT ? 'doubtful' : 'race'})
  $('gVolts').hidden = !c; document.body.classList.toggle('fed', !!c)
  const servo = c && safeServo(); if (!servo) return
  const most = voltsLimit(servo).volts, least = servo.volts < .95 * most ? servo.volts : .85 * servo.volts, src = Q.supply.source.volts, b = Q.supply.between, set = b.volts || Ask.bestVolts(servo, {volts: most}), idle = /^(buck|bec|boost)$/.test(b.kind) ? [set, set] : src
  const u = [null, c.stand, c.walk][phase], [from, to] = u ? u.shuts_down ? [0, 0] : u.range.volts : idle, V = v => +v.toFixed(1), top = Math.max(1.36 * most, 1.08 * idle[1])
  dials.volts.set({title: 'Servo volts, ' + ['at rest', 'standing', 'walking'][phase], max: top, zones: [{to: least, cls: 'poor', name: 'too few'}, {to: most, cls: 'good', name: `${V(least)} to ${V(most)} V`}, {to: top, cls: 'poor', name: 'can burn'}], from: Math.min(from, to - .03 * top), to, mid: u ? u.volts_at_servo : (from + to) / 2,
    text: u ? u.shuts_down ? 'gives up' : Ask.volts(u) : `${V(idle[0]) === V(idle[1]) ? '' : V(idle[0]) + ' to '}${V(idle[1])} V`, cls: u && (u.shuts_down || u.strength < .7) || to > 1.03 * most ? 'sinks' : u && u.strength < .85 ? 'doubtful' : 'race'})
}
/** Every frame of the standing robot: what it does next, the label of the weakest joint, the dimensions. */
function restFrame(dt) {
  if (doing.rest === rest && S.mode === 'design') moment_(dt)
  $('lead').toggleAttribute('hidden', !rest.weak)
  const t = $('tags').firstElementChild, [line, ring] = $('lead').children, [x, y] = rest.weak ? scene.onto(rest.spot(rest.weak)) : []
  if (rest.weak) { ring.setAttribute('cx', x); ring.setAttribute('cy', y); $('lead').classList.toggle('bad', !rest.ok); if (!t) line.setAttribute('d', '') }
  if (rest.weak && t) {                       // the words stand above the robot, a line leads to the joint
    const w = $('view').clientWidth, h = t.offsetWidth / 2 + 8, T0 = rest.trunk, top = scene.onto([T0[12], T0[13], T0[14] + .5 * S.facts.size])[1], x0 = room?.[2] || 0, X = clamp(x, x0 + h, w - h), over = X - h < 340 && !x0 ? $('gauges').offsetHeight + 48 : 30, Y = clamp(top, Math.min(over, y - 24), y - 24)
    t.style.left = X + 'px'; t.style.top = Y + 'px'; line.setAttribute('d', `M${clamp(x, X - h + 14, X + h - 14)} ${Y}L${x} ${y - 7}`)
  }
  dims()
  if (rest.ok && !rest.busy && rest.bent > .7 && !rest.helped) { rest.helped = true; rest.lift() }      // these servos hold it, but it cannot get up alone: a hand helps, once
}
/** Leg length, or how far out a foot stands, and the weight, drawn on the robot as on a technical drawing: so everybody sees what is meant by them. */
function dims() {
  const L = $('dimLeg'), M = $('dimMass'), on = S.mode === 'design' && !S.sample && !!rest; L.toggleAttribute('hidden', !on); M.toggleAttribute('hidden', !on)
  if (!on) return
  const f = S.facts, small = innerWidth < 761, own = Q.body.preset || Q.body.yours, xy = p => scene.onto(p), out = sprawls(S.robot), R = v => v.toFixed(1)
  // among the longest legs on this side of the robot one with nothing behind its outer side: there it is measured
  const legs = f.feet.map((_, i) => rest.leg(i)).map(p => out || p.length < 4 || Q.body.id === 'sesame' ? p : p.slice(1)), long = legs.map(p => out ? Math.hypot(p.at(-1)[0] - p[1][0], p.at(-1)[1] - p[1][1]) : p.slice(1).reduce((s, q, i) => s + Math.hypot(...q.map((v, k) => v - p[i][k])), 0)), most = Math.max(...long), mid = xy(rest.middle)[0]
  L.toggleAttribute('hidden', !(most > 0))
  if (!dims.leg || dims.of !== rest || performance.now() - dims.t > 900) { const all = legs.map((p, i) => { const [x, , far] = xy(p.at(-1)); return {i, x, out: Math.abs(x - mid), far} }), half = all.reduce((s, o) => s + o.far, 0) / all.length, near = all.filter(o => o.far <= half && long[o.i] > .96 * most); for (const o of near) o.behind = all.filter(q => (q.x - o.x) * (o.x - mid) > 0).length; dims.leg = (near.sort((a, b) => a.behind - b.behind || b.out - a.out)[0] || all[0]).i; dims.of = rest; dims.t = performance.now() }
  const leg = legs[dims.leg], P = leg.map(xy), side = P.at(-1)[0] < mid ? -1 : 1, text = `${Ask.cm(Q.leg || size(S.robot))}${out ? ' out' : ''}${Q.leg || own || small ? '' : ', ours'}`
  if (out) {                                  // on the floor, from below the servo that lifts the leg to the foot
    const [x, y] = leg[1], [a, b] = [[x, y, 0], [...leg.at(-1).slice(0, 2), 0]].map(xy), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l * 6, -(b[0] - a[0]) / l * 6], tick = p => `M${R(p[0] - n[0])} ${R(p[1] - n[1])}L${R(p[0] + n[0])} ${R(p[1] + n[1])}`
    L.firstChild.setAttribute('d', `M${P[1].slice(0, 2).map(R).join(' ')}L${R(a[0])} ${R(a[1])}L${R(b[0])} ${R(b[1])}${tick(a)}${tick(b)}`)
    L.lastChild.setAttribute('text-anchor', side < 0 ? 'end' : 'start'); L.lastChild.setAttribute('x', R(b[0] + 10 * side)); L.lastChild.setAttribute('y', R(b[1] + 16))
  } else {
    const d = small ? 13 : 19, N = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; return n[0] * side < 0 ? n.map(v => -v) : n }), O = P.map((p, i) => [p[0] + d * N[i][0], p[1] + d * N[i][1]]), at = O.slice(1, -1).reduce((a, b) => b[0] * side > a[0] * side ? b : a, O.length > 2 ? O[1] : O[0])
    L.firstChild.setAttribute('d', 'M' + O.map(p => p.map(R).join(' ')).join('L') + [0, P.length - 1].map(i => `M${R(P[i][0] + 5 * N[i][0])} ${R(P[i][1] + 5 * N[i][1])}L${R(P[i][0] + (d + 5) * N[i][0])} ${R(P[i][1] + (d + 5) * N[i][1])}`).join(''))
    L.lastChild.setAttribute('text-anchor', side < 0 ? 'end' : 'start'); L.lastChild.setAttribute('x', R(at[0] + 9 * side)); L.lastChild.setAttribute('y', R(at[1] + 4))
  }
  if (L.lastChild.textContent !== text) L.lastChild.textContent = text
  // the weight: a mark on its back, over the middle of mass
  const k = rest.trunk, m = rest.middle, [dx, dy] = [m[0] - k[12], m[1] - k[13]], z = deck(S.robot)[2], on_ = [k[0] * dx + k[1] * dy, k[4] * dx + k[5] * dy], [cx, cy] = xy([0, 1, 2].map(i => k[i] * on_[0] + k[4 + i] * on_[1] + k[8 + i] * z + k[12 + i])), lx = cx - (small ? 34 : 52), ly = Math.max(Math.min(cy - (small ? 24 : 44), xy([k[12], k[13], k[14] + .4 * f.size])[1] - 4), lx - 90 < $('gauges').offsetWidth + 22 ? under : 40)
  M.children[0].setAttribute('d', `M${R(cx - 5)} ${R(cy - 6)}L${R(lx + 12)} ${R(ly)}H${R(lx - 2)}`); M.children[1].setAttribute('transform', `translate(${R(cx)} ${R(cy)})`)
  const T = M.lastChild; T.setAttribute('x', R(lx - 6)); T.setAttribute('y', R(ly + 4)); T.setAttribute('text-anchor', 'end'); T.textContent = `${Ask.exact(held() && Q.total ? Q.total : f.mass)}${Q.total || own || small ? '' : ', ours'}`
}
/** What it weighs more than our own drawing, as a block of battery weight on its back: a heavy robot should look like one. */
function cargo() {
  const own = trunks.get(S.base), more = own === undefined ? 0 : S.facts.weights.trunk - own + (held() && Q.total ? Q.total - S.facts.mass : 0)
  if (!(more > .04) || !rest) return []
  const a = Math.cbrt(more / 2000 / 1.2), [x, y, z] = deck(S.robot)
  return [{m: BOX(), c: [.33, .37, .43], M: mul(rest.trunk, new Float32Array([a, 0, 0, 0, 0, a / 2, 0, 0, 0, 0, .3 * a, 0, x, y, z + .3 * a, 1]))}]
}
const trunks = new Map()
let box_ = null
const BOX = () => box_ ||= scene.vao(shape(6, [1, 1, 1]))

/** The same for every servo there is, with the weight that is set now. */
async function holdAll() {
  const me = ++T.order, r = laden()
  await Promise.all([...T.servos, ...all().filter(x => !T.servos.includes(x))].map(async s => {
    const h = await canStand(withServo(r, s)).catch(e => { if (e.name !== 'Problem') throw e; return {ok: false, share: 1} })
    if (me !== T.order) return
    T.holds[servoName(s)] = h
    const row = [...$('servos').children].find(l => l.dataset.name === servoName(s))
    if (row) { gauge(row.querySelector('.bar'), h); row.querySelector('em').textContent = h.ok ? pct(h.share) : h.cooks ? 'too hot' : 'too weak' }
  }))
  if (me !== T.order) return false
  if (S.mode === 'race') table()
  return true
}

/** The list to choose from: every servo with its bar, up to four of them ticked. */
function picker() {
  const on = new Set(T.servos.map(servoName))
  $('pickSays').textContent = [...on].join(', ')
  $('servos').replaceChildren(...all().sort((a, b) => servoData(a).torque - servoData(b).torque).map(s => {
    const n = servoName(s), d = servoData(s), l = el('label'), box = document.createElement('input'), bar = el('span', undefined, 'bar'), t = el('span', n), h = T.holds[n]
    box.type = 'checkbox'; box.checked = on.has(n); box.disabled = !!job || (on.has(n) ? on.size < 2 : on.size >= MAX_LANES); l.dataset.name = n
    t.append(el('small', `${kgcm(d).toFixed(1)} kg·cm, ${Math.round(d.mass * 1000)} g${d.bus ? ', bus servo' : ''}`)); bar.append(el('i')); l.append(box, t, bar, el('em', h ? h.ok ? pct(h.share) : h.cooks ? 'too hot' : 'too weak' : ''))
    if (h) gauge(bar, h)
    box.onchange = () => { T.chosen = true; T.servos = all().filter(x => servoName(x) === n ? box.checked : on.has(servoName(x))).sort((a, b) => servoData(a).torque - servoData(b).torque); outdated(); picker(); $('servos').querySelector(`[data-name="${CSS.escape(n)}"] input`)?.focus() }
    return l
  }))
  $('allServos').hidden = T.all; $('allServos').textContent = `All ${Object.keys(SERVOS).length} servos`
}
$('allServos').onclick = async () => { T.all = true; picker(); await holdAll().catch(e => { if (e.name !== 'AbortError') console.warn(e) }); picker() }

/** Columns are racers, rows are questions: it fits a phone that way. */
function table() {
  const box = $('lanes'), t = el('table'), head = el('tr'), E = T.entries && T.shown ? T.entries : null, J = E?.map(e => judged(e, T.need)), best = E ? answer(what(), E, T.need).pick : -1
  head.append(el('td'))
  T.servos.forEach((s, i) => { const h = el('th', undefined, i === best ? 'best' : ''), d = el('i'); h.scope = 'col'; d.style.background = COLORS[i]; h.append(d, servoName(s)); head.append(h) })
  t.append(head)
  const row = (label, f, more) => { const r = el('tr'), h = el('th', label); h.scope = 'row'; if (more) h.append(el('small', more)); r.append(h); T.servos.forEach((s, i) => { const v = f(servoName(s), i), c = el('td', undefined, i === best ? 'best' : ''); c.append(v ?? ''); r.append(c) }); t.append(r) }
  const mark = (text, cls) => el('span', text, cls), live = i => T.live[i]
  row('Robot weighs', (n, i) => T.lanes?.[i] ? kilo(T.lanes[i].mass) : E ? kilo(E[i].mass) : '…')
  row('Holds itself up', n => { const h = T.holds[n]; if (!h) return '…'; const o = el('span'), b = el('span', undefined, 'bar'); b.append(el('i')); gauge(b, h); o.append(h.ok ? pct(h.share) : mark(h.cooks ? 'too hot' : 'no', 'bad'), b); return o }, 'of its strength')
  if (!E && !job) { if (T.entries) row('Learning', () => 'done') } else if (!E) row('Learning', (n, i) => { const p = live(i); if (T.holds[n]?.ok === false) return 'too weak'; const o = el('span', p?.done >= 1 ? 'ready' : pct(p?.done || 0)), b = el('span', undefined, 'bar ink'), k = el('i'); k.style.width = 100 * (p?.done || 0) + '%'; b.append(k); o.append(b); return o })
  else {
    const m = v => v.toFixed(v < 9.95 ? 2 : 1) + ' m', dash = '–', c = i => !!E[i].gait
    row('Typical world', (n, i) => c(i) ? mark(J[i].mid ? m(Math.max(0, J[i].mid)) : 'falls', J[i].mid < T.need ? 'bad' : '') : dash, 'walks in 10 s')
    row('Bad world', (n, i) => c(i) ? mark(J[i].bad ? m(Math.max(0, J[i].bad)) : 'falls', J[i].bad < T.need ? 'bad' : '') : dash, '9 of 10 are better')
    row('Hottest servo', (n, i) => c(i) && J[i].hot !== null ? mark(pct(J[i].hot), J[i].hot > HOT ? 'bad' : '') : dash, `at most ${pct(HOT)}`)
    row('Current', (n, i) => { const p = E[i].result?.power; return c(i) && p ? p.walking.toFixed(1) + ' A' : dash })
    row('Exam', (n, i) => { const k = E[i].result?.problems?.length || 0; return !c(i) ? dash : k ? `${k} problem${k > 1 ? 's' : ''}` : 'passed' }, 'stops, bumps, faults')
    if (T.weak || E.some(e => e.result?.copies)) row('Cheap or fake', (n, i) => { const k = E[i].result?.copies; return k ? mark(`${k.walked} of ${k.worlds}`, k.walked < .9 * k.worlds ? 'bad' : '') : i === best && T.weak ? 'trying…' : dash }, 'walk with 45 to 60% of the strength')
    row('Verdict', (n, i) => mark(cap(J[i].word), J[i].pass ? 'good' : 'bad'))
    row('', (n, i) => { if (!E[i].gait) return ''; const b = el('button', 'Drive'); b.type = 'button'; b.setAttribute('aria-label', `Drive the one with ${n}`); b.onclick = () => driveRacer(i); return b })
  }
  box.replaceChildren(t)
}
/** Title, reason, sliders and buttons from T. */
function paintRace() {
  const E = T.shown && T.entries, busy = !!job
  $('raceGo').hidden = $('raceBack').hidden = busy; $('raceStop').hidden = !busy; $('raceTake').hidden = $('raceSays').hidden = !E
  $('raceGo').textContent = !T.entries ? 'Race' : T.example ? 'Run it in my browser' : 'Race again from zero'; $('raceGo').classList.toggle('go', !T.entries || T.example)
  $('raceTag').hidden = !E || !(T.example || T.sent); $('raceTag').firstElementChild.textContent = T.example ? 'Example' : 'From a link'; $('raceTag').lastElementChild.textContent = T.example ? 'Learned earlier, by this page.' : 'Measured in the browser of the sender.'
  $('clock').hidden = $('replay').hidden = !T.entries
  $('oNeed').textContent = T.need.toFixed(1) + ' m'; $('need').value = T.need; $('need').setAttribute('aria-valuetext', T.need.toFixed(1) + ' meters')
  $('oExtra').textContent = T.extra ? '+' + kilo(T.extra) : 'none'; $('extra').value = T.extra * 1000; $('extra').setAttribute('aria-valuetext', $('oExtra').textContent); $('extra').disabled = $('myAdd').disabled = busy
  raceNote()
  if (T.track) T.track.need = T.need
  table()
  if (!E) { $('fixes').hidden = true; return }
  const a = answer(what(), E, T.need); T.pick = a.pick; help(E, a.pick < 0)
  const n = a.pick >= 0 ? servoName(E[a.pick].servo) : ''
  $('raceTitle').textContent = a.head; $('raceLead').textContent = a.why; $('raceTitle').className = a.pick < 0 ? 'no' : ''
  $('raceUse').hidden = a.pick < 0; $('raceUse').textContent = `Use ${n} in my robot`; $('raceUse').onclick = () => adopt(E[a.pick].servo)
  because()
}
/** Something changed that the finished race does not cover. */
function outdated() {
  T.entries = null; T.shown = T.sent = T.example = false; forget()
  $('raceTitle').textContent = 'Which servos do I need?'; $('raceTitle').className = ''; $('raceLead').textContent = T.extra ? `With ${kilo(T.extra)} on its back. Press Race to see who still makes it.` : 'Press Race to see who makes it.'
  paintRace(); stage().catch(e => { if (e.name !== 'AbortError') $('raceLead').textContent = e.name === 'Problem' ? cap(e.message) : offline(e) })
}
const forget = () => { if (/^#race/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search) }

let staged = 0
/** Put the racers on the track, standing. */
/** What to know about the winner, under its numbers. */
function because() {
  const e = T.entries?.[T.pick], n = e ? servoName(e.servo) : '', lift = e?.result?.must_lift, near = e ? pulled(T.lanes?.[T.pick]) : null
  const lines = [near && `It walks with its feet pulled in from ${near[0]} out to about ${near[1]}. Yours has to stand like that too.`, ...(e?.result?.problems || []).slice(0, 3).map(plain),
    lift?.length && `Needs servos that lift at least ${lift.map(x => `${x.grams} g at ${x.arm} cm`).join(' and ')}: test one first. We count ${lift.map(x => `${x.counted} g`).join(' and ')} for ${n}.`]
  $('raceSays').replaceChildren(...lines.filter(Boolean).map(t => el('span', t)), 'Measured in changed worlds: slippery floors, other weights, weak motors, loose gears.')
}
/** On the first page the feet stay where the visitor has them. Where a robot walks the engine may pull them in, and whoever builds it has to know that. -> [as drawn, as it walks] or null */
function pulled(facts, robot = S.robot) {
  const e = sprawls(robot) && facts?.eased, m = measure(robot)
  return e ? [m.out, Math.round(200 * (m.out - e * (m.out + m.all - m.leg))) / 200].map(Ask.cm) : null
}
/** Under the table. */
function raceNote() {
  const most = (T.lanes || []).filter(Boolean).reduce((a, b) => (b.eased || 0) > (a?.eased || 0) ? b : a, null), near = pulled(most)
  $('askSays').textContent = T.entries && T.shown ? 'A new weight needs a new race.' : near ? `They pull their feet in as far as their servos need it, here from ${near[0]} out to about ${near[1]}. Yours has to stand like that too.` : ''
}
async function stage() {
  const me = ++staged, r = laden(), list = [...T.servos], F = []
  for (const s of list) F.push(await engine.build(withServo(r, s)))
  if (me !== staged || S.mode !== 'race' && !S.sample) return false
  T.track?.end(); T.lanes = F; running++; $('caption').replaceChildren()
  view = T.track = createRace(engine.mj, scene, F.map((facts, i) => ({facts, color: COLORS[i]}))); aim = far = null
  T.track.need = T.entries ? T.need : 0
  T.track.lanes.forEach((l, i) => { l.lost = T.entries ? !T.entries[i].gait : T.holds[servoName(list[i])]?.ok === false })
  T.track.heat(list.map(() => null)); tags(list.map(servoName)); [...$('tags').children].forEach((t, i) => { t.style.setProperty('--c', COLORS[i]) })
  table(); raceNote(); if (T.shown) because()      // only now it is known how they stand
  return true
}
async function openRace(fresh = false) {
  leave(); mode('race'); look('race'); $('raceTitle').focus({preventScroll: true})
  if (T.of !== S.robot || fresh && T.example) { Object.assign(T, {of: S.robot, example: false, sent: false, extra: 0, entries: null, chosen: false, holds: {}, list: null, all: false, asked: false, need: 1, lanes: null}); T.servos = [] }
  $('raceTitle').textContent = 'Which servos do I need?'; $('raceTitle').className = ''; $('raceLead').textContent = engine?.mj ? '' : 'Loading the physics engine, 1.5 MB…'; T.shown = !!T.entries; T.live = []
  paintRace(); picker()
  if (await ready()) { if (T.entries) { await stage(); run() } else learnRace() }
}
async function ready() {
  try {
    await physics()
    if (!T.list || T.listAt !== T.extra) { const {servos, below} = await engine.shortlist(laden(), {most: 7}); Object.assign(T, {list: [...below ? [below] : [], ...servos], listAt: T.extra}) }
    if (!await holdAll()) return false
    if (!T.chosen && !T.entries) T.servos = pickServos(S.robot.servo && servoData(S.robot.servo) ? S.robot.servo : null, T.holds, T.list)
    picker(); return S.mode === 'race'
  } catch (e) { const t = e.name === 'Problem' ? cap(e.message) : offline(e); if (T.shown) $('caption').replaceChildren(el('span', t)); else $('raceLead').textContent = t; return false }      // an answer that stands there stays
}

const LEARN = phone ? 'Each one learns its own walk now, with a quarter of the practice it gets on a laptop. ' : 'Each one learns its own walk now. '
/** All of them learn at the same time, each its own walk; then they race. */
async function learnRace() {
  job?.abort(new DOMException('stopped', 'AbortError'))
  const me = job = new AbortController(), {signal} = me, r = laden(), list = [...T.servos], names = list.map(servoName), t0 = performance.now()
  T.entries = null; T.shown = T.sent = T.example = false; T.live = list.map(() => null); forget(); picker(); paintRace()
  $('raceTitle').textContent = `${list.length} ${what()}s, ${list.length} kinds of servos`; $('raceTitle').className = ''; $('raceLead').textContent = LEARN + 'Then they race.'
  $('pick').open = false; if (innerWidth <= 760) scrollTo(0, 0); else $('side').scrollTop = 0
  try {
    if (!await stage() || signal.aborted) throw signal.reason || new DOMException('stopped', 'AbortError')
    const rows = await engine.compare(r, list, {signal, seed: S.seed, ...phone && {budget: Math.round(S.facts.effort / 4)}, onProgress: p => {
      const i = p.index ?? names.indexOf(servoName(p.servo)), was = T.live[i]
      if (job !== me || i < 0) return
      const done = p.phase === 'train' ? .9 * Math.min(1, p.walks / p.budget) : p.phase === 'exam' ? .9 + .1 * p.done : p.done ?? was?.done ?? 0
      T.live[i] = {done: p.phase === 'out' ? 1 : Math.max(done, was?.done || 0), gait: p.bestGait || was?.gait || null}
      const all = T.live.filter((_, k) => T.holds[names[k]]?.ok !== false), share = all.reduce((s, l) => s + (l?.done || 0), 0) / Math.max(1, all.length), sec = (performance.now() - t0) / 1000, left = sec / share - sec
      if (sec > 4 && share > .06) $('raceLead').textContent = LEARN + `Then they race, in ${left < 12 ? 'a few seconds' : left < 55 ? `about ${Math.ceil(left / 10) * 10} seconds` : left < 90 ? 'about a minute' : `about ${Math.round(left / 60)} minutes`}.`
    }})
    if (job !== me) return
    const entries = rows.map((row, i) => entry(row, list[i]))
    job = null; T.entries = entries; T.took = (performance.now() - t0) / 1000
    const best = Math.max(0, ...entries.map(e => typical(e.distances)))
    if (!T.asked) T.need = best ? clamp(Math.floor(6 * best) / 10, .2, 1) : 1
    $('need').max = Math.max(3, Math.ceil(best * 1.3))
    picker(); paintRace(); run()
  } catch (e) {
    if (job !== me && job) return
    job = null
    if (S.mode !== 'race') return
    if (e.name !== 'AbortError') console.warn(e)
    $('raceTitle').textContent = 'Which servos do I need?'; $('raceLead').textContent = e.name === 'AbortError' ? 'Stopped. Change something, or press Race.' : e.name === 'Problem' ? cap(e.message) : 'The search stopped: ' + e.message
    picker(); paintRace()
  }
}
let running = 0, drawn = 0
const pause = ms => new Promise(ok => setTimeout(ok, ms))
/** Run it: on a good floor, and once more in a bad world. The answer is told at the first finish. */
async function run(world) {
  const me = ++running, tr = T.track, E = T.entries, best = E.reduce((a, b) => typical(b.distances) > typical(a?.distances || []) ? b : a, null), here = () => me === running && T.track === tr && view === tr
  if (!tr) return
  tr.need = T.need
  // a servo that is out shows why with the best walk of the others; if it would get through on this easy floor, it stays at the start: it did not pass
  const gaits = E.map((e, i) => e.gait || (best?.gait && tr.misses(i, best.gait) ? best.gait : null)), waits = E.filter((e, i) => !gaits[i]).map(e => servoName(e.servo))
  const go = async w => {
    for (const [id, k] of [['good', 'good'], ['bad', 'bad']]) $(id).setAttribute('aria-pressed', k === w)
    const weak = E.filter((e, i) => !e.gait && gaits[i]).map(e => servoName(e.servo))
    $('caption').replaceChildren(el('span', w === 'bad' ? 'A bad world: half the grip, 15% heavier, weaker motors.' : weak.length && best?.gait ? `${weak.join(' and ')} cannot even stand safely, so ${weak.length > 1 ? 'they try' : 'it tries'} the best walk of the others.` : waits.length && best?.gait ? `${waits.join(' and ')} did not pass the standing test, so ${waits.length > 1 ? 'they stay' : 'it stays'} at the start.` : touch ? 'Ten seconds. Tap a robot to drive it.' : 'Ten seconds. Click a robot to drive it.'))
    tr.need = T.need; tr.lanes.forEach((l, i) => { l.lost = !E[i].gait }); const over = tr.race(gaits, w)
    if (still) tr.skip()
    await over
  }
  if (!T.shown) { $('raceTitle').textContent = 'They race'; const skip = el('button', 'Skip to the answer', 'text'); skip.type = 'button'; skip.onclick = tell; $('raceLead').replaceChildren('Ten seconds, and a line to cross. ', skip) }
  await go(world || (best?.gait ? 'good' : 'bad'))      // if nobody can stand, there is nothing to see on a good floor
  if (!here()) return
  if (!T.shown) tell()
  if (world || still || !best?.gait) return
  do {                                          // the bad world once; on the first page both in turn, until somebody stops it
    await pause(3200)
    while (S.sample && T.paused && here()) await pause(200)
    if (here() && tr.mode === 'over') await go(tr.world === 'bad' ? 'good' : 'bad')
  } while (S.sample && here())
}
function tell() { T.shown = true; paintRace(); raceAddress(); weakTest() }
/** Afterwards, for the winner only, because it takes as long as an exam: does it still walk if its servos are weak copies? */
async function weakTest() {
  const e = T.entries?.[T.pick], E = T.entries
  if (!e?.gait || T.example || T.sent || !e.result?.disturbed || e.result.copies || T.weak) return
  const me = T.weak = new AbortController(); table()
  try { const o = await engine.finish(withServo(laden(), e.servo), e.gait, e.result, {steer: false, signal: me.signal}); if (T.entries === E) e.result = o.result } catch (x) { if (x.name !== 'AbortError') console.warn(x) }
  if (T.weak === me) T.weak = null
  if (S.mode === 'race' && T.entries === E) paintRace()
}
async function raceAddress() { if (T.example) return; try { const h = await raceToHash({robot: laden(), need: T.need, entries: T.entries}); if (S.mode === 'race' && T.entries) { own_ = h; history.replaceState(null, '', h) } } catch (e) { console.warn(e) } }

/** Every frame of the race: names over the robots, the clock, and new tries while they learn. */
function raceFrame() {
  const tr = T.track, tag = $('tags').children, racing = tr.mode === 'race'
  if (job && performance.now() - drawn > 400) { drawn = performance.now(); table() }
  if (job && tr.mode === 'heat' && tr.time > 3.6 && !still) tr.heat(T.live.map(l => l?.gait || null))
  $('clock').firstElementChild.textContent = tr.clock.toFixed(1)
  const at = []
  tr.lanes.forEach((l, i) => {
    const t = tag[i]
    if (!t) return
    const [x, y, d] = tr.tag(l), n = servoName(T.servos[i]), w = $('view').clientWidth, m = Math.max(0, l.way).toFixed(2) + ' m'
    t.textContent = tr.mode === 'heat' ? n : l.lost && !l.gait ? `${n} is out` : l.down && !l.lost ? `${n} fell at ${m}` : `${n} ${m}`
    if (t.hidden = d < 0 || x < -10 || x > w + 10) return      // its robot has left the picture
    const h = t.offsetWidth / 2 + 6, X0 = clamp(x, h, w - h); let Y = Math.max(y, 32)
    for (const [X, q, g] of at) if (Math.abs(X - X0) < h + g && Math.abs(q - Y) < 22) Y = q < 46 ? q + 22 : q - 22      // beside the other one, and never out of the picture
    at.push([X0, Y, h]); t.style.left = X0 + 'px'; t.style.top = Y + 'px'; t.classList.toggle('won', !!l.crossed && racing && !l.lost); t.classList.toggle('pick', T.shown && !racing && i === T.pick)
  })
}
/** A racer takes the whole stage; its robot is the one on screen from then on. */
function driveRacer(i) {
  const e = T.entries?.[i]
  if (!e?.gait) return
  T.back = {S: {robot: S.robot, base: S.base, p: S.p, animal: S.animal, facts: S.facts, gait: S.gait, result: S.result, sent: S.sent}, Q: {...Q}}
  const r = withServo(laden(), e.servo), whole = !!e.result?.disturbed
  Object.assign(Q, {servo: {name: servoName(e.servo), ref: e.servo}, own: true, strength: 1, ...T.extra && {total: S.facts.mass + T.extra}})
  Object.assign(S, {robot: r, facts: T.lanes[i], gait: e.gait, result: whole ? e.result : null, sent: T.sent, took: 0}); T.shown = true
  ride(whole ? {finish: true} : {exam: true}); $('toRace').hidden = false
}
/** The answer becomes the servo of the first page. */
function adopt(servo) { Object.assign(Q, {servo: {name: servoName(servo), ref: servo}, own: true, strength: 1, ...T.extra && {total: S.facts.mass + T.extra}}); T.of = null; touched = true; home() }
/** Back to the question. */
function home() {
  leave(); S.sent = false; T.back = null; $('toRace').hidden = true; history.replaceState(null, '', location.pathname + location.search)
  Object.assign(A, {res: null}); mode('design'); look('design'); far = null; knobs(); display(); changed()
  if (Q.body.yours && !pictures.has('own')) portrait('own', S.facts)
}

$('which').onclick = () => openRace(true)
$('raceGo').onclick = async () => { if (await ready()) learnRace() }
$('raceStop').onclick = () => job?.abort(new DOMException('stopped', 'AbortError'))
$('raceBack').onclick = home
$('toRace').onclick = () => { const b = T.back; leave(); $('toRace').hidden = true; Object.assign(S, b.S); Object.assign(Q, b.Q); T.back = null; openRace() }
$('good').onclick = () => run('good'); $('bad').onclick = () => run('bad'); $('rerun').onclick = () => run(T.track?.world || 'good')
$('need').oninput = e => { T.asked = true; T.need = +e.target.value; paintRace() }
$('need').onchange = () => { if (T.entries && T.shown) raceAddress() }
let sag = 0
$('extra').oninput = e => { T.extra = +e.target.value / 1000; $('oExtra').textContent = T.extra ? '+' + kilo(T.extra) : 'none'; e.target.setAttribute('aria-valuetext', $('oExtra').textContent); holdAll().catch(() => {}); clearTimeout(sag); sag = setTimeout(outdated, 180) }
const typedNumber = id => { const e = $(id), v = e.valueAsNumber; return Number.isFinite(v) && e.checkValidity() ? v : null }
$('liftG').oninput = $('liftCm').oninput = () => { const g = typedNumber('liftG'), c = typedNumber('liftCm'); if (g && c) { $('myTorque').value = +(g * c / 1000).toFixed(2); $('mySays').textContent = `That is ${+(g * c / 1000).toFixed(2)} kg·cm.` } }
$('myAdd').onclick = async () => {
  const k = typedNumber('myTorque'), s = typedNumber('mySpeed'), g = typedNumber('myMass')
  if (!k || !s || !g) { $('mySays').textContent = 'Strength, speed and weight must be numbers above zero.'; return }
  const again = T.mine && T.servos.includes(T.mine)
  T.servos = T.servos.filter(x => x !== T.mine); T.mine = ownServo({kgcm: k, sec: s, grams: g}); T.chosen = true
  if (T.servos.length >= MAX_LANES) T.servos.pop()
  T.servos = [...T.servos, T.mine].sort((a, b) => servoData(a).torque - servoData(b).torque)
  $('mySays').textContent = again ? 'Changed. Press Race.' : 'It is on the track. Press Race.'
  T.entries = null; T.shown = false; picker()      // the old race did not have this one
  if (await holdAll()) outdated()
}
$('raceLink').onclick = async () => copyLink($('raceLink'), await raceToHash({robot: laden(), need: T.need, entries: T.entries}), n => { $('raceSays').textContent = `The link is ${n.toLocaleString('en')} letters long: the robot, the servos and their walks are inside. Whoever opens it sees this race at once. There is no server.` })
/** A finished race, from a link or the example of the first page. The answer needs no physics, so it is there at once; the robots follow. */
async function showRace(got, example) {
  const {robot} = got, entries = got.entries(countServos(robot))      // checked in share.js
  leave()
  Object.assign(T, {of: example ? S.robot : robot, extra: 0, need: got.need, asked: !example, chosen: true, servos: entries.map(e => e.servo), mine: entries.map(e => e.servo).find(s => typeof s === 'object') || null, holds: {}, list: null, all: false, entries, shown: true, sent: !example, example, paused: false, live: [], lanes: null})
  $('need').max = Math.max(3, Math.ceil(got.need), Math.ceil(1.3 * Math.max(...entries.map(e => typical(e.distances)))))
  const here = () => T.entries === entries && (example ? S.sample : S.mode === 'race')
  if (example) { S.sample = true; paintSample() } else {
    view = {frame: () => ({actors: [], aim: [0, 0, .1], far: 2, span: 2})}
    mode('race'); look('race'); paintRace(); picker(); $('caption').replaceChildren(el('span', 'Loading the physics engine, 1.5 MB…')); $('raceBack').disabled = true
  }
  try {
    await physics()
    if (!example) { mine(robot, await engine.build(robot)); Object.assign(S, {seed: 0, sent: false}); T.of = robot; numbers() }
  } finally { $('raceBack').disabled = false }
  if (!here() || !await stage()) return
  $('clock').hidden = false; look('race'); run()
  if (!example) holdAll().then(picker, e => console.warn(e))
}
async function openShared(hash) {
  const got = await raceFromHash(hash)
  if (!got) return false
  await showRace(got, false)
  return true
}

/** The first page opens with a race that this page has run before, on its own dog. */
async function sample() {
  const got = await raceFromHash(EXAMPLE)
  if (S.mode === 'design') await showRace(got, true)
}
function paintSample() {
  $('sample').hidden = !S.sample; document.body.classList.toggle('sample', S.sample); $('clock').hidden = S.sample; nudge(); gauges()
  if (!S.sample) return
  $('caption').replaceChildren(el('span', 'Loading the race, 1.5 MB…'))
  const a = answer('dog', T.entries, T.need)
  T.pick = a.pick
  $('sampleAsk').textContent = `This dog has to walk ${+T.need.toFixed(1)} m in 10 s.`
  $('sampleHead').textContent = a.head; $('sampleWhy').textContent = a.why; $('samplePause').hidden = still; $('samplePause').textContent = 'Pause'
}
$('sampleAll').onclick = () => openRace()
$('sampleEnd').onclick = () => home()
$('seeSample').onclick = () => { asked++; if (Q.body.id !== 'dog12' || !pristine()) { Object.assign(Q, {body: bodies.find(b => b.id === 'dog12'), servo: {name: 'MG996R', ref: 'MG996R'}, own: false, strength: 1, total: null, leg: null}); Object.assign(S, {animal: 'dog', base: START.dog.robot, robot: START.dog.robot, p: neutral(START.dog.robot), facts: START.dog.facts, seed: START.dog.seed}); knobs() } touched = false; history.replaceState(null, '', location.pathname + location.search); scrollTo(0, 0); sample().catch(e => { home(); notes([offline(e)], true) }) }
$('samplePause').onclick = e => { T.paused = !T.paused; e.target.textContent = T.paused ? 'Go on' : 'Pause' }

// ---- nobody does the job: what would help?

let helping = 0
/** Up to three changes, each with a button. A change of the body or of the servo is tried in the engine before it is offered: the servo must hold the robot
    with it. Whether it also walks well is what the next race shows. */
async function help(E, needed) {
  const me = ++helping, box = $('fixes'), N = servoName, tip = (text, label, f) => { const a = el('article', text), b = el('button', label); b.type = 'button'; b.onclick = f; a.append(b); box.append(a); box.hidden = false }
  box.replaceChildren(); box.hidden = true
  if (!needed) return
  const far = E.map(passes), best = far.indexOf(Math.max(...far)), strong = E.reduce((a, b) => servoData(b.servo).torque > servoData(a.servo).torque ? b : a).servo
  if (far[best]) tip(`${N(E[best].servo)} makes ${far[best].toFixed(1)} m in 9 of 10 worlds.`, `Ask for ${far[best].toFixed(1)} m`, () => { T.asked = true; T.need = far[best]; paintRace(); raceAddress() })
  try {
    await physics()
    const fine = h => h && h.ok && h.level === 'ok' && h.share <= HOT, test = r => canStand(r).catch(() => null), here = () => me === helping && S.mode === 'race' && T.entries === E
    // a stronger servo that has not raced, of the whole table
    const more = stronger_(servoData(strong), 1.01).filter(s => !T.servos.some(x => N(x) === s)).slice(0, 12)
    const holds = await Promise.all(more.map(s => test(withServo(laden(), s)))), k = holds.findIndex(fine)
    if (!here()) return
    if (k >= 0) tip(`${N(more[k])} is stronger and can hold this robot: ${pct(holds[k].share)} of its strength.`, `Race ${N(more[k])} too`, () => { T.servos = [...T.servos.slice(T.servos.length >= MAX_LANES ? 1 : 0), more[k]].sort((a, b) => servoData(a).torque - servoData(b).torque); T.chosen = true; T.asked = true; learnRace() })
    if (!/weak|cooks|hot|stuck/.test(judged(E.find(e => e.servo === strong), T.need).code)) return      // shorter legs do not make it faster
    // another body for the strongest one that raced
    const f = S.facts, at = size(S.robot), far_ = sprawls(S.robot), full = f.mass + T.extra, shorter = at > 0 ? [.9, .8, .7, .6, .5, .4].map(k => Math.round(at * k * 200) / 200) : [], lighter = [.8, .6, .4, .3, .2].map(k => Math.round((full - (f.weights.trunk + T.extra) * (1 - k)) * 100) / 100)
    const now = await test(withServo(laden(), strong)), less = h => fine(h) && (!now || !now.ok || h.share < now.share - .02), body = q => { const n = {...Q, servo: {name: N(strong), ref: strong}, own: true, strength: 1, total: full, ...q}; return {q: n} }
    const first = async list => { const H = await Promise.all(list.map(async b => { b.r = await make(b.q); return test(b.r) })), i = H.findIndex(less); return i < 0 ? null : {...list[i], h: H[i]} }
    const [short, light] = await Promise.all([first(shorter.map(leg => body({leg}))), first(lighter.map(total => body({total})))])
    const both = short || light ? null : await first(shorter.map((leg, i) => body({leg, total: lighter[Math.min(i, lighter.length - 1)]})))
    if (!here()) return
    const use = b => async () => { const g = await engine.build(b.r).catch(() => null); if (!g || !here()) return; Object.assign(Q, b.q); Object.assign(S, {robot: b.r, facts: g, gait: null, result: null}); Object.assign(T, {of: b.r, extra: 0, holds: {}, entries: null, shown: false, example: false, chosen: true, asked: true}); if (await ready()) learnRace() }
    const then = b => `, ${N(strong)} can hold it: ${pct(b.h.share)} of its strength.`, leg = b => cm(b.q.leg)
    if (short) tip(`${far_ ? `With its feet ${leg(short)} out` : `With legs of ${leg(short)}`} instead of ${cm(at)}${then(short)}`, far_ ? 'Pull the feet in and race' : 'Shorten the legs and race', use(short))
    if (light) tip(`At ${kilo(light.q.total)} in all instead of ${kilo(full)}${then(light)}`, 'Make it lighter and race', use(light))
    if (both) tip(`With ${far_ ? `its feet ${leg(both)} out` : `legs of ${leg(both)}`} and ${kilo(both.q.total)} in all${then(both)}`, 'Change both and race', use(both))
    if (!box.children.length) { box.append(el('article', (far_ ? 'Feet much closer in' : 'Much shorter legs') + ' and a much lighter body do not save it either. Start from a smaller robot, or with more legs.')); box.hidden = false }
  } catch (e) { if (e.name !== 'AbortError') console.warn(e) }
}

// ------------------------------------------------------------------ the verdict

const MARK = {good: 'M4 12.5l5 5L20 6.5', warn: 'M12 5v9M12 18.6v.1', bad: 'M6 6l12 12M18 6L6 18'}
function verdict() {
  const r = S.result, v = $('verdict'), kind = !r ? '' : r.verdict === 'WALKS' ? 'good' : r.verdict === 'DOES NOT WALK' ? 'bad' : 'warn', name = called()
  v.className = kind; v.replaceChildren()
  if (r) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', MARK[kind]); s.append(p); v.append(s, r.verdict) } else v.append(' Taking the exam…')
  $('rTitle').textContent = kind === 'bad' ? `${name} does not walk yet` : `${name} walks`
  $('rLead').textContent = !r ? (S.sent ? 'Somebody sent you this robot.' : T.back ? `This is the one that raced on ${servoName(S.robot.servo)}.` : 'It learned this walk earlier.') + ' It walks here, live, in a physics simulation. Your browser is checking now how good it is.'
    : kind === 'bad' ? 'Watch how it fails, then change something.' : S.sent ? 'Somebody sent you this robot. The numbers below were measured just now, in your browser.' : `It found this walk by itself, after ${(r.walks_tried || S.gait.evals || 0).toLocaleString('en')} tries${S.took ? ` in ${Math.round(S.took)} seconds` : ''}. Now it is yours to drive.`
  $('takeSays').textContent = `The link opens this robot${kind === 'bad' ? '' : ', already walking'}. There is no server: the robot is in the link itself.`
  problems(r); rows(r)
  $('again').textContent = S.sent ? 'Teach it from scratch' : 'Teach it again'
}
function problems(r) {
  const next = SERVOS[Q.servo.name] && stronger(Q.servo.name), at = size(S.robot), far_ = sprawls(S.robot), box = $('problems')
  // servos that can hardly hold the robot up: longer legs would make that worse
  const heavy = S.facts.notes.some(t => t.startsWith('Just standing'))
  box.replaceChildren(...(r?.problems || []).map(t => {
    const a = el('article', heavy && /barely moves/.test(t) ? 'It stays up but barely moves. The servos are too weak for this body: take stronger ones, shorter legs or less weight.' : plain(t)), d = el('div'), add = (label, f) => { const b = el('button', label); b.type = 'button'; b.onclick = f; d.append(b) }
    const fix = (label, f) => add(label, () => { leave(); f(); touched = true; retry() })
    if (next && (/overheat|barely moves|No weight left|falls over/.test(t) || heavy && /tight gears|Fragile/.test(t))) fix(`Use ${next} servos`, () => Object.assign(Q, {servo: {name: next, ref: next}, own: true, strength: 1}))
    if (at && (/overheat|falls over|Fragile|tight gears/.test(t) || heavy && /barely moves/.test(t))) fix(far_ ? 'Pull the feet in' : 'Shorten the legs', () => { Q.leg = Math.round(at * .85 * 200) / 200 })
    if (!heavy && /longer legs|longer links|barely moves/.test(t) && at && !far_) fix('Lengthen the legs', () => { Q.leg = Math.round(at * 1.15 * 200) / 200 })
    if (/Fragile|tight gears|falls over|barely moves|physics disagrees/.test(t)) add('Practise longer', () => teach({longer: true}))
    if (d.children.length) a.append(d)
    return a
  }))
}
/** Apply a fix and learn again at once. */
async function retry() {
  try { await physics(); const r = await make(); limits(r); S.facts = await engine.build(r); S.robot = r; S.gait = null; setParts(S.facts); knobs(); numbers(); teach() } catch (e) { home(); notes([e.name === 'Problem' ? e.message : offline(e)], true) }
}
function rows(r) {
  const box = $('facts'), row = (k, v, more, wait) => { const d = el('div'), b = el('dd', v, wait ? 'wait' : ''); if (more) b.append(el('small', more)); d.append(el('dt', k), b); box.append(d); return b }
  box.replaceChildren()
  const f = S.facts
  if (!r) { row('Servos', f.servos.replace('x ', ' × ')); row('Weight', kilo(f.mass)); return }
  const loads = Object.entries(r.load).sort((a, b) => b[1] - a[1]), p = r.power
  row('Speed', r.speed.toFixed(2) + ' m/s')
  row('Changed worlds', `walks in ${r.disturbed.walked} of ${r.disturbed.worlds}`, 'Slippery floors, other weights, weak motors, late signals, loose gears')
  row('Servos', r.servos.replace(/(\d)x /g, '$1 × '), `The hottest uses ${pct(loads[0][1])} of its strength on average. A third is about the most it can hold for long.`)
  const near = pulled(f); if (near) row('Feet', `${near[1]} out`, `Pulled in from ${near[0]}, because closer in the servos have less to carry`)
  if (f.imu) row('Sensor', 'MPU6050', 'With two legs it needs to feel how it leans')
  if (r.verdict === 'DOES NOT WALK') return
  if (p) {
    const fit = p.packs.find(x => x.minutes >= 10)
    row('Current', `${p.walking.toFixed(1)} A at ${p.volts} V`, `Peaks of ${p.peak.toFixed(1)} A. Buy a regulator for at least ${p.regulator} A${p.estimated ? ' (stall current estimated)' : ''}.`)
    row('Battery', fit ? `${p.cells} cells, ${fit.mah} mAh` : `${p.cells} cells, ${p.ten_minutes.mah} mAh`, fit ? `About ${fit.grams} g, for about ${fit.minutes} minutes` : `About ${p.ten_minutes.grams} g, for about ten minutes`)
  }
  if (r.spare_kg !== undefined) row('Can also carry', r.spare_kg ? kilo(Math.round(r.spare_kg * 100) / 100) + (r.spare_kg_more ? ' or more' : '') : 'nothing more', `It weighs ${kilo(r.mass)} itself`)
  else row('Can also carry', 'measuring…', '', true)
  if (steering) row('Steering', 'Learning it now, 0%', '', true).id = 'steerSays'
  else if (r.steering) { const [can, ...rest] = steerText(r).split('; '); row('Steering', cap(can), rest.map(t => cap(t)).join('. ')) }
  else row('Steering', 'Walks forward and stops')
}

$('change').onclick = home
$('again').onclick = () => { S.sent = false; $('toRace').hidden = true; teach() }

// ------------------------------------------------------------------ take it with you

const file = () => String(S.robot.name || 'robot').normalize('NFKD').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40).toLowerCase() || 'robot'
function save(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'text/plain'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000) }
$('file').onclick = () => { save(file() + '.json', pretty(S.robot) + '\n'); $('takeSays').textContent = 'Saved. The command line tool reads this file: itwalks walk ' + file() + '.json' }
$('sketch').onclick = async () => {
  try { save(file() + '.ino', await engine.sketch(S.robot, S.gait)) } catch (e) { if (e.name !== 'Problem') throw e; $('takeSays').textContent = cap(e.message) + '.'; return }
  $('takeSays').textContent = 'Saved. Before the first run, hold the robot in the air and check that every joint stands as drawn and turns the right way.'
}
/** The robot goes into the address, so that reloading the page does not lose it. */
let own_ = ''
async function address() { try { const h = await toHash(S.robot, S.gait); if (S.mode === 'result') { own_ = h; history.replaceState(null, '', h) } } catch (e) { console.warn(e) } }
async function copyLink(b, hash, says) {
  const url = location.href.split('#')[0] + hash
  try { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; says(url.length) } catch { prompt('Copy this link', url) }
  setTimeout(() => { b.textContent = 'Copy link' }, 1800)
}
$('link').onclick = async () => copyLink($('link'), await toHash(S.robot, S.gait), n => { $('takeSays').textContent = `The link is ${n.toLocaleString('en')} letters long, because the robot and its walk are inside. There is no server.` })
/** What somebody typed about the supply. */
const readSupply = t => { try { return t ? findSupply(t.replace(/(\d) ?(aaa?)s?\b/gi, '$1 $2')) : null } catch (e) { console.warn(e); return null } }
/** #ask=dog12,MG996R,2kg,14cm: a question, nothing trained inside. */
function openAsk(hash) {
  const q = Ask.readAsk(hash, bodies.filter(b => !b.yours).map(b => b.id))
  if (!q) return false
  touched = true; own_ = hash
  Object.assign(Q, {strength: q.strength, total: q.total, leg: q.leg, count: q.count, own: !!q.servo, supplyText: q.supply, supply: readSupply(q.supply), ...q.servo && {servo: q.servo}})
  pickBody(bodies.find(b => b.id === q.body), true)
  if (q.legs && pairChoices(S.base).includes(q.legs / 2)) { S.p.pairs = q.legs / 2; knobs(); changed() }
  if (q.leg && !(q.out && sprawls(S.base))) { Q.leg = q.out ? null : q.leg * size(S.base) / measure(S.base).all; fields() }      // the leg with all its links, as the command line writes it. If it stands out to the side: so far out is its foot in our pose
  return true
}
/** A robot from a link: written by a stranger, so share.js checks it key by key before anything uses it. */
async function open(hash) {
  if (hash === own_) return
  let got
  try {
    if (openAsk(hash)) return
    if (await openShared(hash)) return
    got = await fromHash(hash)
    if (!got) return
    $('caption').replaceChildren(el('span', 'Opening the robot from the link…'))
    await physics()
    const facts = await engine.build(got.robot), gait = got.gait(facts.joints)
    leave()
    mine(got.robot, facts); Object.assign(S, {gait, seed: 0, sent: true}); Object.assign(Q, {supplyText: got.supply, supply: readSupply(got.supply)}); own_ = hash
    if (gait) { numbers(); await ride({exam: true}) } else { mode('design'); look('design'); far = null; portrait('own', facts); knobs(); display(); changed() }
  } catch (e) {
    if (e.name === 'Problem') { A.note = `That link does not work: ${e.message}. Here is our dog instead.`; Object.assign(Q, {own: false, supply: null, supplyText: ''}); choose('dog'); history.replaceState(null, '', location.pathname + location.search) } else { notes([offline(e)], true); $('caption').replaceChildren(el('span', offline(e))) }      // the address keeps the link: loading the page again may work
  }
}
// ------------------------------------------------------------------ start

dial = createChart($('chart2'), {move: dragged, done: let_go, reset() { Object.assign(Q, {total: null, leg: null}); A.held = null; touch_() }})
$('forum').onclick = async () => {
  if (!A.says) return
  await Promise.race([A.done, new Promise(ok => setTimeout(ok, 9000))])      // the weak copies come last
  const r = reading(), page = location.href.split('#')[0], url = page + (shortLink() || await toHash(S.robot, null, Q.supply ? Q.supplyText : ''))
  const text = Ask.forumText({r, s: A.says, copies: A.copies, power: A.quick, basis: Q.servo.ref ? Ask.servoLine(Q.servo.ref) : 'as in the file', tips: A.tips.map(t => t.full || t.text), url})
  try { await navigator.clipboard.writeText(text); $('forum').textContent = 'Copied' } catch { prompt('Copy this text', text) }
  $('proveSays').textContent = 'The text has your question as a link. Whoever opens it sees the same robot.'
  setTimeout(() => { $('forum').textContent = 'Copy as a forum answer' }, 1800)
}
/** Robots that other people published, with their numbers and links. */
const presets = (async () => { try { const r = await fetch('presets.json'); if (!r.ok) throw new Error(r.status); bodies = [...bodies, ...(await r.json()).presets.map(Ask.known)]; knobs() } catch (e) { console.warn('presets', e) } })()
const powers = (async () => { try { const r = await fetch('power.json'); if (!r.ok) throw new Error(r.status); setPower(await r.json()); cells = true } catch (e) { cells = false; console.warn('power', e) } if (Q.supplyText) { Q.supply = readSupply(Q.supplyText); fields() } })()      // somebody may have typed a battery already
addEventListener('hashchange', () => open(location.hash))

look('design'); knobs(); stageOf(); numbers(); display()
if (!location.hash && Ask.FIRST) { const {quick} = Ask.FIRST, res = paged(Ask.FIRST.res, size(S.robot) / measure(S.robot).all); Object.assign(A, {first: true, res, quick, chart: res.chart, copies: res.copies, state: Ask.judge(res), bare: 0, ck: chartKey()}); keep(A.ck, res.chart); keep(copyKey(), res.copies); paint() } else caption()
requestAnimationFrame(t => { last = t; frame(t) })
Promise.all([presets, powers]).then(() => {
  portraits().catch(() => {})
  if (/^#(walk|race|ask)/.test(location.hash) && location.hash !== own_) open(location.hash); else changed()      // own_: the question that somebody asked while this was loading
})
new ResizeObserver(() => { if (S.mode === 'learn') chart() }).observe($('chart'))
/** For tests. */
window.lab = {S, Q, A, make, get rest() { return rest }, get dial() { return dial }, workers, scene, get drive() { return drive }, get engine() { return engine }, get show() { return show }, T, teach, choose}
