/* The page: ask whether these servos carry a robot, watch it stand or sink, let it learn to walk, drive it, take it with you. Everything runs here; there
   is no server.  (MIT)
   ask.js finds the words, chart.js draws the limits, engine.js computes and learns, power.js knows batteries, diagnose.js faults, scene.js draws, show.js,
   race.js and drive.js move what is drawn, body.js stretches the robot, share.js puts it into a link. */
import {createEngine, SERVOS, BASIS, steerText, withServo, findServo, moves, servo as servoOf} from './engine.js'
import {createScene, shape, mul} from './scene.js'
import {createDrive} from './drive.js'
import {standing, resting, looping, heats, TESTS} from './show.js'
import {derive, neutral, carry, deck, countServos, pairChoices, measure, stronger, kgcm, pretty} from './body.js'
import {limits, toHash, fromHash, raceToHash, raceFromHash} from './share.js'
import {createRace, pickServos, servoName, servoData, ownServo, holding, entry, judged, answer, passes, jointName, typical, COLORS, MAX_LANES, HOT, EXAMPLE} from './race.js'
import {START} from './start.js'
import * as Ask from './ask.js'
import {createChart} from './chart.js'
import {setPower, findSupply, supplyText, powerCheck} from './power.js'
import {SYMPTOMS, diagnose, nextQuestion} from './diagnose.js'

const $ = id => document.getElementById(id), el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e }
const cm = v => v >= 1 ? v.toFixed(2) + ' m' : (v * 100).toFixed(v < .1 ? 1 : 0) + ' cm', kilo = v => v < .9995 ? Math.round(v * 1000) + ' g' : v.toFixed(2) + ' kg', pct = v => Math.round(v * 100) + '%'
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
const offline = e => { console.warn(e); return 'The physics engine did not load (1.5 MB). Check the connection and try again.' }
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
  const from = rest && S.mode === 'design' ? {pose: rest.pose, high: rest.high} : null
  if (T.track || rest || S.sample) leave()
  setParts(S.facts)
  if (engine?.mj && S.facts.live) rest = resting(engine.mj, parts, S.facts, still, from)
  view = rest || standing(parts, S.facts)
  aim = null
}
const pristine = () => S.animal && S.robot === START[S.animal].robot
/** A click on the robot pushes it a little, away from you. */
function poke(x, y) { const v = scene.view; if (!v) return; const h = scene.cast(parts, view.frame(0).actors[0].M, v.eye, scene.ray(x, y)); if (h) rest.push(-.35 * Math.cos(scene.cam.az), -.35 * Math.sin(scene.cam.az)) }

let room = null, roomT = 0, swing = 0
/** The part of the picture that no panel covers, so that the robot stands in the middle of it. */
function space(t) {
  if (t < roomT) return room
  roomT = t + 250
  const v = $('view').getBoundingClientRect(), m = $('meters').getBoundingClientRect(), d = $('drive').getBoundingClientRect(), c = $('caption').getBoundingClientRect(), s = $('sample').getBoundingClientRect(), k = $('clock').getBoundingClientRect(), p = $('replay').getBoundingClientRect()
  return room = [S.sample && innerWidth > 760 ? s.bottom - v.top : m.height ? m.bottom - v.top : k.height && innerWidth <= 760 ? k.bottom - v.top : 0, Math.min(v.height, ...[d, c, p].map(b => b.height ? b.top - v.top : Infinity))]
}
function frame(t) {
  const gap = Math.min(1, (t - last) / 1000), dt = Math.min(.05, gap)
  last = t
  try {
    if (drive) drive.advance(gap)
    const f = drive ? {...drive.frame(), far: 2.9 * S.facts.size, span: 2.3 * S.facts.size} : view?.frame(S.sample && T.paused ? 0 : gap)
    if (f && rest && view === rest && S.mode === 'design') f.things = cargo()
    if (f) {
      const k = drive ? f.follow : f.race ? 60 : show && view === show ? 4 : 12, ease = (a, b) => a + (b - a) * (1 - Math.exp(-dt * k))
      aim = aim ? aim.map((v, i) => ease(v, f.aim[i])) : f.aim
      far = far ? far + (f.far - far) * (1 - Math.exp(-dt * (f.race ? 60 : 6))) : f.far
      if (S.mode === 'design' && rest && !S.sample && !still && !scene.cam.touched) scene.cam.az = CAMS.design[0] + .16 * Math.sin((swing += dt) * .35)      // a slow look from side to side shows its depth
      scene.draw({...f, aim, far, room: space(t)})
      if (drive) { band(); strip(); const h = drive.hovering(); if (h !== null) $('gl').style.cursor = h ? 'grab' : 'default' }
      if (view === show && show) heat(f)
      if (f.race) raceFrame()
      if (rest && view === rest) restFrame()
    }
  } catch (e) { console.error(e); if (drive) { drive.end(); drive = null; say('The simulation stopped. Teach it again, or reload the page.', 6000); view = standing(parts, S.facts) } }
  requestAnimationFrame(frame)
}

// ------------------------------------------------------------------ design

function mode(m) {
  S.mode = m; roomT = 0; document.body.dataset.mode = m
  if (m !== 'result') document.body.classList.remove('tune')
  $('tags').replaceChildren(); $('say').classList.remove('on')
  if (m !== 'design') $('caption').replaceChildren()
  if (innerWidth > 760) { $('side').scrollTop = $('answer').scrollTop = 0 } else scrollTo(0, 0)
}
function leave() {                            // stop whatever runs
  job?.abort(new DOMException('stopped', 'AbortError')); job = null
  if (drive) { drive.end(); drive = null }
  if (show) { if (view === show) view = null; show.end(); show = null }
  if (rest) { if (view === rest) view = null; rest.end(); rest = null; $('tags').replaceChildren(); $('lead').setAttribute('hidden', '') }
  if (S.sample) { S.sample = false; paintSample(); $('tags').replaceChildren(); $('caption').replaceChildren(); look('design'); far = null }
  T.weak?.abort(new DOMException('stopped', 'AbortError')); T.weak = null
  if (T.track) { running++; staged++; if (view === T.track) view = null; T.track.end(); T.track = null }
}

// ------------------------------------------------------------------ the question

/** What the visitor told us. total and leg stay null until somebody gives a number: then the size is ours and the page says so. */
const Q = {body: Ask.BODIES[0], servo: {name: 'MG996R', ref: 'MG996R'}, own: false, strength: 1, total: null, leg: null, supply: null, supplyText: '', built: false, symptom: null, told: {}}
/** What came out: limits() of this robot, the limits of good copies, amps, the supply, what would help. */
const A = {res: null, chart: [], copies: [], quick: null, check: null, level: null, tips: [], says: null}
let bodies = [...Ask.BODIES], dial = null, touched = false, allBodies = false
const plainServo = () => typeof S.base.servo === 'string' || !S.base.servo ? servoName(S.base.servo || 'MG996R') : null

/** The robot of a question, before its size: the body with its sliders and these servos at this strength. */
function shaped(q = Q) {
  const ref = Ask.weaker(q.servo.ref, q.strength), mixed = q.body.yours && !q.own && q.strength > .995, r = derive(S.base, S.p)
  return mixed || typeof ref === 'string' && ref === plainServo() ? r : withServo(r, ref)
}
/** With its leg length and its total weight, as far as somebody gave them. */
const make = async (q = Q) => q.leg || q.total ? (await engine.sized(shaped(q), {leg: q.leg || undefined, mass: q.total || undefined})).robot : shaped(q)

/** The servo a robot.json names; one that nobody can name stays as it is in the file. */
const robotServo = r => { const n = typeof r.servo === 'string' || !r.servo ? servoName(r.servo || 'MG996R') : null; return n ? {name: n, ref: n} : {name: r.servo.name || 'its own servo', ref: r.servo} }
/** A robot from the JSON view or from a link takes the first place among the bodies. */
function mine(r, facts) {
  const b = {id: 'own', name: cap(String(r.name || 'Yours')).slice(0, 12), what: `${facts.joints} servos`, noun: 'robot', robot: r, yours: true}
  bodies = [b, ...bodies.filter(x => !x.yours)]; pictures.delete('own')
  Object.assign(S, {animal: null, base: r, robot: r, p: neutral(r), facts, gait: null, result: null}); Object.assign(Q, {body: b, servo: robotServo(r), own: false, strength: 1, total: null, leg: null}); Object.assign(A, {res: null, chart: [], copies: [], quick: null, check: null, level: null, tips: []})
}
function choose(name) { pickBody(bodies.find(b => b.id === name) || bodies.find(b => b.like === name) || bodies[0]) }
/** Another body. The servo stays if the visitor chose it; weight and leg length were of the old one. */
function pickBody(b, keep) {
  leave()
  const known = b.like && START[b.like], r = b.robot
  Object.assign(S, {animal: b.like || null, base: r, robot: r, p: neutral(r), facts: known ? known.facts : S.facts, gait: null, result: null, seed: known ? known.seed : 0, sent: false})
  if (!keep) Object.assign(Q, {total: null, leg: null, strength: 1})
  Q.body = b
  if (!Q.own) Q.servo = robotServo(r)
  Object.assign(A, {res: null, chart: [], copies: [], quick: null, check: null, level: null, tips: []})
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
  $('leg').closest('label').hidden = !(measure(base).leg > 0)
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
  try { $('servoSays').textContent = Q.servo.ref ? Ask.servoLine(Q.servo.ref) : 'As in your file.' } catch (e) { $('servoSays').textContent = e.message }
  const fits = Q.body.preset?.fits; if (fits && theClass(Q.servo.ref) && !fits.includes(theClass(Q.servo.ref))) $('servoSays').textContent += ` It does not fit the printed parts of ${Q.body.name}.`
  $('servoSays').classList.remove('bad')
  $('betweenRow').hidden = !Q.supply
  if (Q.supply) { const k = Q.supply.between?.kind || 'straight'; $('between').value = /^(buck|bec|boost)$/.test(k) ? 'buck' : /^(arduino|breadboard)$/.test(k) ? 'arduino' : 'straight'; $('betweenAmps').hidden = $('between').value !== 'buck'; if (typing !== $('regAmps')) $('regAmps').value = Q.supply.between?.amps || '' }
  $('supplySays').textContent = Q.supply ? [Q.supply.read, ...Q.supply.unsure || []].filter(Boolean).map(t => cap(t).replace(/[.]?$/, '.')).join(' ') : Q.supplyText ? 'We do not know this one. Try "4 AA", "2S LiPo 2200 mAh" or "5 V 3 A adapter".' : ''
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
function notes(list, bad) {
  $('notes').replaceChildren(...(list || []).filter(t => !/^(Parts that overlap|Just standing)/.test(t) && !(S.mode === 'design' && !bad)).map(t => el('p', plain(t), bad ? 'bad' : t.startsWith('The legs were drawn straight') ? 'info' : '')))
}
/** The engine writes for the command line; say the same for this page. */
const plain = t => t.replace(/ or search longer \(--walks \d+\)/, ' or practise longer').replace(/, or search longer/i, ', or practise longer').replace('Search longer', 'Practise longer').replace('; for a robot with fewer than 4 feet also try --imu', '')
  .replace('Run again with another --seed', 'Teach it again').replace('Run `motors`, shorten', 'Take a stronger servo, shorten').replace(' Use "mirror": true for paired limbs if that was not on purpose.', ' In the JSON, "mirror": true makes a pair.')

let want = false, busy = false
/** The visitor changed something: from now on the address holds the question. */
function touch_() { touched = true; A.note = null; if (S.sample) leave(); changed() }
/** Draw it as soon as the engine has built it; when changes come faster than that, only the last one counts. */
function changed() { want = true; asked++; S.gait = S.result = null; if (!A.first) A.tips = []; if (!dial?.held) waiting(); build() }
async function build() {
  if (busy) return
  busy = true
  while (want) {
    want = false
    try {
      await physics()
      limits(shaped())
      const r = await make()
      const f = await engine.build(r)
      if (want || S.mode !== 'design') continue
      S.robot = r; S.facts = f; numbers(); notes(A.note ? [A.note] : [], true); fields()
      if (!Q.total && !trunks.has(Q.body)) trunks.set(Q.body, f.weights.trunk)
      if (S.sample) continue
      display(); if (rest) rest.facts = f
      if (dial?.held) { if (Q.supply && A.check) rest?.tune({strength: A.check.stand.strength}); continue }      // the engine is asked when the dot is let go
      think()
    } catch (e) { if (!want) { if (e.name !== 'Problem') console.warn(e); if (e.name !== 'Problem' && A.first) notes([offline(e) + ' The numbers here are stored ones, for our dog.'], true); else trouble(e.name === 'Problem' ? cap(e.message) : offline(e)) } }
  }
  busy = false
}
/** No answer: say why, in the place of the answer. */
function trouble(text) { A.level = null; $('answer').classList.add('none'); $('level').hidden = true; $('head').textContent = text; $('why').textContent = $('ours').textContent = ''; $('answer').classList.remove('wait'); caption() }

let asked = 0
const charts = new Map(), keep = (k, v) => { charts.delete(k); charts.set(k, v); if (charts.size > 40) charts.delete(charts.keys().next().value) }
/** Leg lengths of the chart: around the body as it came, so that the picture holds still while its dot moves. */
function legGrid() {
  const L = measure(derive(S.base, S.p)).leg, a = [.6, .8, 1, 1.2, 1.4, 1.6].map(k => +(k * L).toFixed(4))
  if (Q.leg && (Q.leg < a[0] || Q.leg > a.at(-1))) a.push(Q.leg)
  return a.sort((x, y) => x - y)
}
const f_leg = () => measure(S.robot).leg
const chartKey = (q = Q) => JSON.stringify([shaped(q), legGrid()]), copyKey = () => JSON.stringify([shaped({...Q, strength: 1}), Q.leg])

/** Ask the engine about the robot that stands there: first this robot, then weak copies, then the chart. Newer questions stop older ones. */
const think = () => { A.done = ask_(); return A.done }
async function ask_() {
  const me = ++asked, here = () => me === asked && S.mode === 'design' && !S.sample, robot = S.robot, f = S.facts, servos = S.robot.servo
  const ck = chartKey(), pk = copyKey(), chart = charts.get(ck), copies = charts.get(pk)
  if (!A.first) { A.chart = chart || (A.ck === ck ? A.chart : []); A.copies = copies || [] }      // the same chart, not finished yet, may stay until the new one has caught up
  A.ck = ck
  A.bare = f.weights.servos + f.weights.limbs
  try {
    A.quick = await engine.quickPower(robot).catch(() => null)
    A.check = Q.supply ? feedCheck(f) : null
    if (!here()) return
    const strength = A.check ? Math.min(1, A.check.stand.strength) : 1
    rest?.tune({strength})
    const take = (res, part) => {
      if (!here()) return
      A.level = level(res)
      if (part === 'stand') { sinks(res); $('answer').classList.remove('wait'); caption(); $('answer').classList.add('wait'); return }      // it stands or sinks before the limits are known
      if (A.first && part !== 'done') return      // the stored answer is whole already
      A.first = false; A.res = res; $('answer').classList.remove('wait')
      if (Q.strength > .995 && !copies) A.copies = res.copies
      if (!chart && res.chart.length >= A.chart.length) A.chart = res.chart
      paint(); if (was !== A.level) sinks({...res, level: A.level})
    }
    let was = null
    const res = await engine.limits(robot, {legs: chart ? [f_leg()] : legGrid(), strength, onProgress: p => { take(p.result, p.part); was = A.level }})
    if (!here()) return
    if (Q.strength > .995) keep(pk, res.copies)
    if (!chart && res.chart.length) keep(ck, res.chart)
    take(res, 'done')
    if (!A.copies.length && Q.strength < .995) {      // what good copies would do stays in the row beside the weak ones
      const good = await engine.limits(await make({...Q, strength: 1}), {legs: [f_leg()]})
      keep(pk, good.copies); if (!here()) return
      A.copies = good.copies; paint()
    }
    await tips(here)
  } catch (e) { if (e.name !== 'AbortError' && here()) { if (e.name !== 'Problem') console.warn(e); trouble(e.name === 'Problem' ? cap(e.message) : 'The simulation stopped: ' + e.message) } }
}
const theServo = () => { try { return servoOf(S.robot.servo ?? 'MG996R') } catch { return null } }
function feedCheck(f) { try { const s = servoOf(Q.servo.ref); return powerCheck(Q.supply, s, f.joints, A.quick) } catch (e) { console.warn(e); return null } }
/** The level with this supply. Standing decides whether it sinks; for walking the battery has to give much more. */
const alone = r => { const h = r.max_kg?.holds, w = r.max_kg?.race; return !h || r.mass > h * 1.001 ? 'sinks' : !w || r.mass > w * 1.001 ? 'doubtful' : 'race' }
function level(res) {
  A.drops = !!A.check && res.level !== 'sinks' && res.copies.length === 4 && A.check.walk.strength < .97 * A.check.stand.strength && Ask.holdsAt(res.copies, A.check.walk.strength) < res.mass
  if (A.drops) return 'sinks'
  if (res.level === 'race' && A.check && (A.check.verdict === 'no' || res.copies.length === 4 && Ask.holdsAt(res.copies, A.check.walk.strength, 'race') < res.mass)) return 'doubtful'
  return res.level
}
function facts4() {                           // what the sentence needs
  const f = S.facts, r = A.res, m = measure(S.robot), c = A.check, dip = r && r.level === 'race' ? c?.walk : c?.stand
  const feed = c && r ? {name: feedName(), volts: dip.volts_at_servo, strength: dip.strength, alone: A.live ? A.live : alone(r), drops: A.drops && !A.live ? {volts: c.walk.volts_at_servo, strength: c.walk.strength} : null} : null
  return {body: Q.body, count: f.joints, servo: f.servos.includes(', ') ? 'servos' : Q.servo.name, strength: Q.strength, total: Q.total, leg: Q.leg, mass: Q.total && (dial?.held || Math.abs(Q.total - f.mass) < .03 * f.mass) ? Q.total : f.mass, at: Q.leg || m.leg, feet: f.feet.length, level: A.level, load: r?.load, max: r?.max_kg, feed}
}
const feedName = () => { const s = Q.supply?.source; if (!s) return 'this supply'; return Q.supplyText.length < 26 ? Q.supplyText.replace(/^(a|an|the) /i, '') : supplyText(Q.supply).split(',')[0] }

// ---- painting the answer

function waiting() { if (A.first && !touched) return; A.first = false; $('answer').classList.add('wait'); caption() }
const PILL = {sinks: 'Sinks', doubtful: 'Stands, walking doubtful', race: 'Stands, worth a race'}
function paint() {
  if (S.mode !== 'design' || !A.res) return
  const r = facts4(), s = A.says = Ask.sentence(r), c = A.check
  $('answer').classList.remove('none'); $('answer').dataset.level = r.level; $('level').hidden = false; $('level').className = r.level; $('level').textContent = r.feed?.drops ? 'Stands, but goes down' : r.level === 'race' && r.feet < 3 ? 'Stands' : PILL[r.level]
  const risk = c?.verdict === 'danger' ? c.dangers?.length ? c.dangers : [c.why] : []      // what can burn comes before everything else
  if ($('danger').textContent !== risk.join('')) $('danger').replaceChildren(...risk.map(t => el('p', t)))
  if ($('head').textContent !== s.head) $('head').textContent = s.head
  $('why').textContent = [Ask.tooLight(Q.total, A.bare), s.more].filter(Boolean).join(' ')
  $('ours').replaceChildren(...s.ours ? [el('span', s.ours), ' ', button('Enter yours', () => { $(Q.total ? 'leg' : 'total').focus() }, 'text')] : [])
  dial.set({chart: A.chart, span: legGrid(), leg: r.at, kg: r.mass, ours: !Q.total && !Q.leg, level: r.level, busy: !A.chart.length})
  $('proof').textContent = starved(r) ? 'Here in your browser, with a supply that keeps its volts.' : 'Here in your browser, on several servos. A few minutes.'
  $('plotSays').textContent = !A.chart.length ? 'Working it out…' : starved(r) ? 'If the volts stay up' : 'Drag the dot'
  paintCopies(); paintPower(r); paintTips(); paintCauses(); paintAbout(); caption(); address4()
}
/** Is it the supply, and not the servos, that brings it down? */
const starved = r => !!r.feed && (!!r.feed.drops || r.level !== r.feed.alone)
const button = (text, f, cls) => { const b = el('button', text, cls); b.type = 'button'; b.onclick = f; return b }
function paintCopies() {
  const box = $('copies').querySelector('[role=radiogroup]'), had = box.contains(document.activeElement)
  $('copies').hidden = Q.body.yours && !plainServo() && !Q.own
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
  $('copiesSays').textContent = 'The heaviest total that still stands. Cheap copies differ a lot, so press one to see it.'
}
function paintPower(r) {
  const [, box] = $('power').children, rows = [], c = A.check, dl = el('dl')
  $('power').hidden = !A.quick && !c
  const row = (k, v, more, cls) => { const d = el('div', undefined, cls), b = el('dd', v); if (more) b.append(' ', el('small', more)); d.append(el('dt', k), b); dl.append(d) }
  for (const [k, v, more] of Ask.powerRows(A.quick)) row(k, v, more)
  if (c) {
    const v = el('p', undefined, 'feed ' + c.verdict); v.append(c.why || Ask.VERDICT[c.verdict] + '.')
    if (c.verdict !== 'danger') rows.push(v)
    const t = el('dl'); for (const x of Ask.supplyRows(c)) { const d = el('div'), b = el('dd', `${x.volts.toFixed(1)} V`); b.append(' ', el('small', `${pct(x.share)} strength${x.why ? ', ' + x.why : ''}`)); d.append(el('dt', x.t), b); t.append(d) }
    rows.push(el('h4', 'At the servos, on ' + feedName()), t)
    if (c.fix?.length && !starved(r) && c.verdict !== 'danger') { const u = el('ul'); u.append(...c.fix.slice(0, 3).map(x => el('li', x))); rows.push(u) }
    rows.push(el('h4', 'What they want'))
  }
  box.replaceChildren(...rows, dl)
}
/** At most three changes, each with a button that makes it. */
function paintTips() {
  $('helps').hidden = !A.tips.length
  $('helps').lastElementChild.replaceChildren(...A.tips.map(t => { const a = el('article', t.text, t.text.length > 90 ? 'long' : ''); if (t.use) a.append(button(t.label, t.use)); return a }))
}
function paintCauses() {
  const box = $('causes'), known = SYMPTOMS.find(x => x.id === Q.symptom); box.hidden = !Q.built || !known
  if (box.hidden) { box.replaceChildren(); return }
  const about = {symptom: Q.symptom, limits: A.res, power: A.check, facts: {servo: safeServo(), count: S.facts.joints, supply: Q.supply, weight_known: !!Q.total || !!Q.body.yours, leg_known: !!Q.leg || !!Q.body.yours, ...Q.told}}
  let list = [], next = null
  try { list = diagnose(about) || []; next = nextQuestion(about) } catch (e) { console.warn(e) }
  const fresh = !box.children.length || box.dataset.of !== Q.symptom, open = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.id)), show = list.filter(c => c.first), first = show.length ? show : list.slice(0, 3), more = list.filter(c => !first.includes(c))
  const item = (c, i) => { const d = document.createElement('details'), s = el('summary', c.cause, c.danger ? 'danger' : ''); d.dataset.id = c.id; d.open = fresh ? i === 0 : open.has(c.id); const l = el('dl'); for (const [k, v] of [['Why', c.why], ['Test', c.test], ['Fix', c.fix]]) if (v) { const r = el('div'); r.append(el('dt', k), el('dd', v)); l.append(r) } d.append(s, l); return d }
  const others = document.createElement('details'); others.className = 'others'; others.dataset.id = 'others'; others.open = !fresh && open.has('others'); others.append(el('summary', `${more.length} more`), ...more.map(c => item(c, 1)))
  box.dataset.of = Q.symptom
  box.replaceChildren(...known.before ? [el('p', known.before, 'feed danger')] : [], el('h3', 'Look here first'), ...first.map(item), ...more.length ? [others] : [], ...next ? [question(next)] : [], el('p', 'We cannot see your robot. Several causes can be true at once, and the test tells them apart.', 'small'))
  if (Object.keys(Q.told).length) box.lastChild.append(' ', button('Forget my answers', () => { Q.told = {}; paintCauses() }, 'text'))
}
/** One question at a time: the one whose answer changes the list most. */
function question({fact, ask, how}) {
  const box = el('div', undefined, 'ask'), row = el('div'), tell = v => { Q.told = {...Q.told, [fact]: v}; paintCauses(); $('causes').querySelector('.ask button, .ask input')?.focus({preventScroll: true}) }, skip = button('I cannot tell', () => { Q.told = {...Q.told, skip: [...Q.told.skip || [], fact]}; paintCauses() }, 'text')
  const field = {weight_known: 'total', leg_known: 'leg', supply: 'supply', servo: 'servo'}[fact]
  if (field) row.append(button('Enter it', () => $(field).focus()), skip)
  else if (/^volts/.test(fact)) { const i = document.createElement('input'), l = el('label', undefined, 'unit'); i.type = 'number'; i.min = 0; i.max = 30; i.step = 'any'; i.inputMode = 'decimal'; i.setAttribute('aria-label', ask); const take = () => { const v = i.valueAsNumber; if (Number.isFinite(v) && v >= 0 && v <= 30) tell(v) }; i.onkeydown = e => { if (e.key === 'Enter') take() }; l.append(i, ' V'); row.append(l, button('OK', take), skip) }
  else row.append(button(fact === 'at_once' ? 'At once' : 'Yes', () => tell(true)), button(fact === 'at_once' ? 'Later' : 'No', () => tell(false)), skip)
  box.append(el('b', ask), ...how ? [el('p', how, 'small')] : [], row); return box
}
const safeServo = () => { try { return servoOf(Q.servo.ref) } catch { return null } }
/** A published robot: whose it is, and what people say who built it. */
function paintAbout() {
  const p = Q.body.preset, box = $('about'); box.hidden = !p
  if (!p) return
  const a = (t, url) => { const l = el('a', t); l.href = url; l.rel = 'noopener'; return l }, note = el('p', p.note + ' ', 'small'); note.append(a('The project', p.project))
  const u = el('ul'); u.append(...p.builders.map(b => { const li = el('li', `With ${b.servo}: ${b.says} `); li.append(a('Source', b.url)); return li }))
  box.replaceChildren(el('h3', 'What builders report'), u, note)
}
/** What stands there, under the robot. */
function caption() {
  const c = $('caption')
  if (S.mode !== 'design' || S.sample) return
  const f = S.facts, lv = $('answer').classList.contains('wait') && !dial?.held ? null : A.level, m = facts4().mass, more = lv === 'sinks' && rest ? [rest.extra && `${pct(rest.extra)} heavier`, rest.slick && 'on a smooth floor'].filter(Boolean).join(' and ') : ''
  if (!engine?.mj && !A.res) { c.replaceChildren(el('span', $('answer').classList.contains('none') ? 'As drawn, without physics' : 'Loading the physics, 1.5 MB…')); return }
  const b = el('b', lv ? A.check?.verdict === 'danger' ? 'Do not connect this' : A.drops ? 'Goes down' : {sinks: 'Sinks', doubtful: 'Stands', race: 'Stands'}[lv] : '…', A.check?.verdict === 'danger' && lv ? 'sinks' : lv || 'wait')
  c.replaceChildren(b, el('span', `${Ask.exact(m)}, ${Ask.cm(Q.leg || measure(S.robot).leg)} legs, ${f.joints} × ${f.servos.includes(', ') ? 'servos' : Q.servo.name}${more ? `. Shown ${more}` : ''}`))
}
function address4() {
  if (!touched || S.mode !== 'design') return
  try { const h = Q.body.yours ? null : Ask.askHash({...Q, body: Q.body.id, supply: Q.supply ? Q.supplyText : ''}); if (h) { own_ = h; history.replaceState(null, '', h); for (const a of document.querySelectorAll('a.keep')) a.href = a.href.split('#')[0] + h } else address() } catch (e) { console.warn(e) }
}

// ---- the dot

/** While it is dragged the robot follows at once: a new weight in the running physics, a new leg length as fast as the engine can build it. */
function dragged(leg, m) {
  const was = Q.leg || measure(S.robot).leg, before = A.level
  Q.total = m; Q.leg = leg; touched = true; fields()
  A.live = Ask.zone(A.chart, leg, m); A.level = A.live
  const p = Ask.between(A.chart, leg); if (A.res && p) A.res = {...A.res, max_kg: {holds: p.holds > p.bare ? p.holds : null, race: p.race > p.bare ? p.race : null}}
  paint()
  if (Math.abs(leg - was) < 1e-6 && rest) { 
    rest.tune({more: m - S.facts.mass})
    if (A.level !== 'sinks' && rest.sunk) rest.lift()
    if (A.level !== before && A.res) sinks({level: A.level, joint: A.res.joint, load: A.res.load * m / A.res.mass, says: []})
  } else { want = true; build() }
}
function let_go(leg, m) { Q.total = m; Q.leg = leg; A.live = null; touch_() }

// ---- what would help

/** Shorter legs and less weight are read from the chart, a stronger servo is tried in the standing test. Whether it walks shows only the race. */
async function tips(here) {
  const r = facts4(), out = [], use = (text, label, q) => out.push({text, label, use: () => { Object.assign(Q, q); if (q.servo) Q.own = true; touch_() }})
  if (starved(r) || A.check?.verdict === 'danger') {      // other legs or servos would not help: they want amps
    const t = `2S LiPo 2200 mAh 25C through a ${Math.ceil(A.quick?.regulator || 10)} A buck`
    out.push(...(A.check.fix || []).slice(0, 2).map((text, i) => ({text, ...!i && Q.supplyText !== t && {label: 'Try such a supply', use() { Q.supplyText = t; Q.supply = findSupply(t); touch_() }}})))
  } else if (r.level !== 'race') {
    const goal = A.chart.length && ['race', 'holds'].find(k => { for (let l = Math.floor((r.at - .005) * 200) / 200; l >= A.chart[0].leg; l -= .005) { const p = Ask.between(A.chart, l); if (p[k] > p.bare && p[k] >= r.mass) { if (k === 'race' || r.level === 'sinks') use(`Legs of ${Ask.cm(l)} instead of ${Ask.cm(r.at)}: ${k === 'race' ? 'worth a race' : 'it stands'}.`, `Use ${Ask.cm(l)}`, {leg: l, total: Q.total}); return true } } return false })
    const lim = r.max?.race || r.level === 'sinks' && r.max?.holds
    if (lim && lim < r.mass) { const m = Math.floor(lim * 20) / 20; if (m > A.bare) use(`${Ask.exact(m)} in all instead of ${Ask.exact(r.mass)}: ${r.max.race ? 'worth a race' : 'it stands'}.`, `Use ${Ask.exact(m)}`, {total: m, leg: Q.leg}) }
    A.tips = out.slice(); if (here()) paintTips()
    const now = safeServo(), fits = Q.body.preset?.fits
    if (now) {
      const all = Object.keys(SERVOS).filter(n => moves(SERVOS[n]) > moves(now) * 1.1 && (!fits || fits.includes(SERVOS[n].class))).sort((a, b) => !!SERVOS[a].bus !== !!now.bus ? 1 : !!SERVOS[b].bus !== !!now.bus ? -1 : moves(SERVOS[a]) - moves(SERVOS[b]))
      for (const n of all) {
        const q = {...Q, servo: {name: n, ref: n}, strength: 1}, h = await make(q).then(r => engine.canStand(r)).catch(() => null)
        if (!here()) return
        if (!h || h.level !== 'ok' || h.load > HOT) continue
        const s = SERVOS[n]
        out.push({text: `${n} instead: standing takes ${pct(h.load)} of its strength${A.res.load < 1.5 ? `, not ${pct(A.res.load)}` : ''}.${s.class !== now.class ? ' It has another size, so other brackets.' : ''}${!!s.bus !== !!now.bus ? ' It needs a bus board.' : ''}`, label: `Use ${n}`, use: () => { Object.assign(Q, {servo: {name: n, ref: n}, own: true, strength: 1}); touch_() }})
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
  input.addEventListener('focus', () => { dirty = false; input.select(); show() }); input.addEventListener('click', () => { if (list.hidden) show() })
  input.addEventListener('input', () => { dirty = true; show() })
  input.addEventListener('blur', () => { shut(); if (dirty) take(null) })
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) show(); if (items.length) mark((at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + items.length) % items.length) }
    else if (e.key === 'Enter') { e.preventDefault(); take(at >= 0 ? items[at] : null) } else if (e.key === 'Escape') { if (!list.hidden) { e.stopPropagation(); dirty = false; shut(); fields() } }
  })
}
pickField($('servo'), $('servoList'), text => {
  const all = () => Object.keys(SERVOS).sort((a, b) => moves(SERVOS[a]) - moves(SERVOS[b])).map(n => ({label: n, note: `${(moves(SERVOS[n]) / .0980665).toFixed(1)} kg cm, ${SERVOS[n].basis === 'similar' ? 'similar one measured' : SERVOS[n].basis}`, value: {name: n, ref: n}}))
  if (!text.trim()) return all()
  try { return findServo(text).map(h => ({label: h.name, note: h.why === 'number' ? 'just this number, as sold' : h.why === 'test' ? 'your test' : `${(moves(servoOf(h.servo)) / .0980665).toFixed(1)} kg cm, ${SERVOS[h.name]?.basis === 'similar' ? 'similar one measured' : SERVOS[h.name]?.basis || ''}`, value: Ask.pickHit(h)})) } catch { return [] }
}, (v, text) => {
  try { const s = v || Ask.takeServo(text); servoOf(s.ref); Object.assign(Q, {servo: {name: s.name, ref: s.ref}, own: true, strength: 1}); $('servo').value = s.name; $('servo').setAttribute('aria-invalid', false); touch_() }
  catch (e) { $('servo').setAttribute('aria-invalid', true); $('servoSays').textContent = cap(e.message) + '.'; $('servoSays').classList.add('bad') }
})
const SUPPLIES = [['4 AA', 'batteries, 6 V when new'], ['4 AA NiMH', 'rechargeable'], ['6 V 5 cell NiMH 2000 mAh', 'RC pack'], ['two 18650', 'in a row, 7.4 V'], ['2S LiPo 2200 mAh 25C', '7.4 V'], ['2S LiPo 2200 mAh 25C through a 10 A buck', 'set to 5 or 6 V'], ['9 V block', ''], ['USB power bank', '5 V'], ['5 V 3 A adapter', ''], ['5 V 10 A adapter', ''], ['5 V pin of the Arduino', '']]
pickField($('supply'), $('supplyList'), text => [...Q.supplyText ? [{label: 'I do not know yet', note: '', value: ''}] : [], ...SUPPLIES.filter(([t]) => !text.trim() || t.toLowerCase().includes(text.trim().toLowerCase())).map(([t, n]) => ({label: t, note: n, value: t}))], (v, text) => {
  const t = (v ?? text).trim().slice(0, 120); Q.supplyText = t; Q.supply = null
  try { Q.supply = t ? findSupply(t) : null } catch (e) { console.warn(e) }
  $('supply').value = t; fields(); touch_()
})
const between = () => { if (!Q.supply) return; const k = $('between').value, a = typedNumber('regAmps'), was = Q.supply.between || {}; Q.supply = {...Q.supply, between: k === 'buck' ? {...was, kind: /^(buck|bec|boost)$/.test(was.kind) ? was.kind : 'buck', volts: was.volts ?? null, amps: a, count: was.count || 1} : {kind: k, volts: null, amps: null, count: 1}}; Q.supplyText = Q.supplyText.replace(/,? (through|via|with) (a|an|the) .*$|,? straight.*$/i, '') + (k === 'buck' ? ` through a ${a ? a + ' A ' : ''}buck` : k === 'arduino' ? ' through the Arduino' : ''); $('supply').value = Q.supplyText; Q.supply = findSupply(Q.supplyText) || Q.supply; fields(); touch_() }
$('between').onchange = between; $('regAmps').onchange = between

for (const [id, key, read] of [['total', 'total', Ask.readKg], ['leg', 'leg', Ask.readLeg]]) {
  const take = () => {
    const v = read($(id).value), bad = Number.isNaN(v) || key === 'leg' && v && (v < .02 || v > 1.2) || key === 'total' && v > 40
    $(id).setAttribute('aria-invalid', bad); $('sizeSays').textContent = bad ? key === 'leg' ? 'Leg length: a number in cm, 2 to 120.' : 'Total weight: a number in kg, at most 40. "900 g" and "2 lb" work too.' : ''
    if (bad || v === Q[key]) return
    Q[key] = v; touch_()
  }
  let soon = 0
  $(id).oninput = () => { clearTimeout(soon); soon = setTimeout(take, 450) }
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

const pictures = new Map(), ALIKE = {dog8: 'dog12', hexapod12: 'hexapod18', spotmicro: 'dog12'}      // pale, until the engine is there and can draw the right one
function zoo() {
  const first = [...bodies.filter(b => b.first), ...bodies.filter(b => b.preset)], more = bodies.filter(b => !b.first && !b.preset && !b.yours), open = allBodies || more.includes(Q.body), had = $('zoo').contains(document.activeElement)
  const tile = b => { const t = el('button'), c = document.createElement('canvas'), on = b === Q.body; t.type = 'button'; t.dataset.name = b.id; t.setAttribute('role', 'radio'); t.setAttribute('aria-checked', on); t.tabIndex = on ? 0 : -1; c.width = 208; c.height = 124; t.append(c, el('span', b.name), el('small', b.preset ? 'published' : b.what)); t.setAttribute('aria-label', `${b.name}, ${b.what}`); t.onclick = () => { touched = true; pickBody(b); $('zoo').querySelector('[aria-checked=true]')?.focus({preventScroll: true}) }; const own = pictures.get(b.id), pic = own || pictures.get(ALIKE[b.id]); if (pic) c.getContext('2d').drawImage(pic, 0, 0); c.classList.toggle('guess', !own); return t }
  const own = Q.body.yours ? [tile(Q.body)] : [], m = el('button', open ? 'Your own, as JSON' : 'More…', 'plus'); m.type = 'button'; m.dataset.name = 'more'; m.setAttribute('aria-expanded', open); m.onclick = () => { if (open) { $('edit').click(); return } allBodies = true; zoo(); $('zoo').querySelector(`[data-name=${more[0].id}]`)?.focus() }
  $('zoo').replaceChildren(...own, ...[...first, ...open ? more : []].map(tile), m)
  if (![...$('zoo').children].some(b => b.tabIndex === 0)) $('zoo').firstChild.tabIndex = 0
  m.tabIndex = 0
  if (had) $('zoo').querySelector('[aria-checked=true]')?.focus({preventScroll: true})
}
/** Arrow keys move inside a radio group, as everywhere else. */
for (const id of ['zoo', 'legs', 'when', 'symptoms']) $(id).addEventListener('keydown', arrows)
$('copies').addEventListener('keydown', arrows)
function arrows(e) {
  const d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key], b = e.target.closest('[role=radio]'), all = b ? [...b.parentElement.querySelectorAll('[role=radio]')] : [], i = all.indexOf(b)
  if (!d || i < 0) return
  e.preventDefault(); const to = all[(i + d + all.length) % all.length], box = b.parentElement; to.focus(); to.click(); if (!to.isConnected) box.querySelector('[aria-checked=true]')?.focus()
}

/** Small pictures of the bodies, drawn once with the same renderer. */
function portrait(id, f) {
  const cv = $('gl'), keep = {...scene.cam}, c = document.createElement('canvas'), x = c.getContext('2d'), ps = scene.parts(f.geoms), v = standing(ps, f).frame(0)
  c.width = 208; c.height = 124
  Object.assign(scene.cam, {az: -.95, el: .3, zoom: 1}); scene.draw({...v, far: 2.2 * f.size, bare: true})
  const k = Math.min(cv.width / c.width, cv.height / c.height), w = c.width * k, h = c.height * k
  x.drawImage(cv, (cv.width - w) / 2, (cv.height - h) / 2, w, h, 0, 0, c.width, c.height)
  scene.drop(ps); Object.assign(scene.cam, keep); pictures.set(id, c)
  const t = $('zoo').querySelector(`[data-name="${id}"] canvas`); if (t) { t.width = 208; t.classList.remove('guess'); t.getContext('2d').drawImage(c, 0, 0) }
}
/** The bodies without stored facts can only be drawn once the engine is there. */
async function portraits() {
  for (const b of bodies) if (b.like && !pictures.has(b.id)) portrait(b.id, START[b.like].facts)
  zoo()
  await physics()
  for (const b of bodies) if (!pictures.has(b.id)) try { portrait(b.id, await engine.build(b.robot)) } catch (e) { console.warn(b.id, e) }
}

// ------------------------------------------------------------------ JSON

let before = null, typed = 0
$('edit').onclick = () => { before = S.robot; asked++; $('code').value = pretty(S.robot); mode('json'); display(); tryCode(); if (innerWidth <= 760) scrollTo(0, 0) }
$('unjson').onclick = () => {
  clearTimeout(typed); $('teach').disabled = false; touched = true
  if (Q.body.yours && !pictures.has('own')) portrait('own', S.facts)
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
    const f = await engine.build(r)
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

let dots = [], crest = [], top = 1, latest = null, enough = false, testing = false
async function teach({longer = false} = {}) {
  const start = longer && S.gait ? S.gait : undefined, name = S.robot.name || 'robot'
  leave()
  const me = job = new AbortController()
  dots = []; crest = []; latest = null; enough = testing = false; look('learn'); if (phone) scene.cam.el = .62; mode('learn'); step(0); chart()
  $('learnTitle').textContent = `${cap(String(name))} is learning`; $('learnLead').textContent = engine?.mj ? 'It starts with no idea how to walk.' : 'Loading the physics engine, 1.5 MB…'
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
  $('hint').textContent = steering ? 'It walks forward. Turning and going back come next. Drag the robot to pull it.' : (S.result?.verdict === 'DOES NOT WALK' ? 'Space stops it. ' : moves ? `${c.l ? 'Arrow keys steer' : c.b ? 'The up and down arrows walk' : 'The up arrow walks'}${c.sl ? ', Q and E step sideways' : ''}, space stops. ` : 'It only learned to walk forward; space stops it. ') + 'Drag the robot to pull it.'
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
const T = {example: false, paused: false, servos: [], chosen: false, mine: null, holds: {}, entries: null, extra: 0, need: 1, asked: false, track: null, live: [], sent: false, back: null, of: null, order: 0, shown: false}
const canStand = async r => holding(await engine.canStand(r))
const what = () => Q.body.noun, laden = () => carry(S.robot, T.extra), all = () => [...Object.keys(SERVOS), ...T.mine ? [T.mine] : []]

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
    try { const h = await canStand(r); holdSays(h); if (rest && r === S.robot) sinks(h) } catch (e) { if (e.name !== 'Problem') console.warn(e) }
  }
  checking = false
}
/** The robot stands on its servos. If they are too weak it goes down, and the weakest joint gets a label. r: limits() or holding(). */
function sinks(r) {
  if (!rest) return
  const ok = r.level === 'race' || r.level === 'ok', down = r.level === 'sinks' || r.level === 'no', slips = r.slips ?? (r.says || []).some(t => /smooth floor/.test(t)), share = r.load ?? r.share
  rest.weak = ok ? null : r.joint; rest.ok = !down
  $('tags').replaceChildren(...rest.weak ? [el('span', `${jointName(r.joint)}: ${share < 1 ? pct(share) + (innerWidth > 760 ? ' of its strength' : '') : 'too weak'}`, down ? 'fell' : '')] : [])
  if (down && A.drops && S.mode === 'design') { rest.drop = 1.6; $('tags').replaceChildren(); rest.weak = null }      // it stands first; the volts go down when it tries to walk
  else if (down) rest.fail(slips)
}
/** Every frame of the standing robot: the label of the weakest joint, and what it carries. */
function restFrame() {
  if (rest.drop && rest.age > rest.drop) { const c = A.check.walk; rest.drop = 0; rest.tune({strength: c.strength}); rest.fail(false); rest.weak = A.res.joint; $('tags').replaceChildren(el('span', `${c.volts_at_servo.toFixed(1)} V at the servos`, 'fell')) }
  $('lead').toggleAttribute('hidden', !(rest.weak && $('tags').firstElementChild))
  const t = $('tags').firstElementChild
  if (rest.weak && t) {                       // the words stand above the robot, a line leads to the joint
    const [x, y] = scene.onto(rest.spot(rest.weak)), w = $('view').clientWidth, h = t.offsetWidth / 2 + 8, T0 = rest.trunk, top = scene.onto([T0[12], T0[13], T0[14] + .5 * S.facts.size])[1], X = clamp(x, h, w - h), Y = clamp(top, 30, y - 30), [line, ring] = $('lead').children
    t.style.left = X + 'px'; t.style.top = Y + 'px'; line.setAttribute('d', `M${clamp(x, X - h + 14, X + h - 14)} ${Y}L${x} ${y - 7}`); ring.setAttribute('cx', x); ring.setAttribute('cy', y); $('lead').classList.toggle('bad', !rest.ok)
  }
  if (rest.ok && rest.low > 1.3 && rest.age < 11) rest.lift()      // it lies there from before, but these servos hold it: put it on its feet, as a hand would
}
/** What it weighs more than our own drawing, as a block of battery weight on its back: a heavy robot should look like one. */
function cargo() {
  const base = Q.body.like && START[Q.body.like].facts, own = base ? base.weights.trunk : trunks.get(Q.body), more = own === undefined ? 0 : S.facts.weights.trunk - own + (dial?.held && Q.total ? Q.total - S.facts.mass : 0)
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
    if (row) { gauge(row.querySelector('.bar'), h); row.querySelector('em').textContent = h.ok ? pct(h.share) : h.cooks ? 'overheats' : 'too weak' }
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
    t.append(el('small', `${kgcm(d).toFixed(1)} kg·cm, ${Math.round(d.mass * 1000)} g${d.bus ? ', bus servo' : ''}`)); bar.append(el('i')); l.append(box, t, bar, el('em', h ? h.ok ? pct(h.share) : h.cooks ? 'overheats' : 'too weak' : ''))
    if (h) gauge(bar, h)
    box.onchange = () => { T.chosen = true; T.servos = all().filter(x => servoName(x) === n ? box.checked : on.has(servoName(x))).sort((a, b) => servoData(a).torque - servoData(b).torque); outdated(); picker(); $('servos').querySelector(`[data-name="${CSS.escape(n)}"] input`)?.focus() }
    return l
  }))
}

/** Columns are racers, rows are questions: it fits a phone that way. */
function table() {
  const box = $('lanes'), t = el('table'), head = el('tr'), E = T.entries && T.shown ? T.entries : null, J = E?.map(e => judged(e, T.need)), best = E ? answer(what(), E, T.need).pick : -1
  head.append(el('td'))
  T.servos.forEach((s, i) => { const h = el('th', undefined, i === best ? 'best' : ''), d = el('i'); h.scope = 'col'; d.style.background = COLORS[i]; h.append(d, servoName(s)); head.append(h) })
  t.append(head)
  const row = (label, f, more) => { const r = el('tr'), h = el('th', label); h.scope = 'row'; if (more) h.append(el('small', more)); r.append(h); T.servos.forEach((s, i) => { const v = f(servoName(s), i), c = el('td', undefined, i === best ? 'best' : ''); c.append(v ?? ''); r.append(c) }); t.append(r) }
  const mark = (text, cls) => el('span', text, cls), live = i => T.live[i]
  row('Robot weighs', (n, i) => T.lanes?.[i] ? kilo(T.lanes[i].mass) : E ? kilo(E[i].mass) : '…')
  row('Holds itself up', n => { const h = T.holds[n]; if (!h) return '…'; const o = el('span'), b = el('span', undefined, 'bar'); b.append(el('i')); gauge(b, h); o.append(h.ok ? pct(h.share) : mark(h.cooks ? 'overheats' : 'no', 'bad'), b); return o }, 'of its strength')
  if (!E && !job) { if (T.entries) row('Learning', () => 'done') } else if (!E) row('Learning', (n, i) => { const p = live(i); if (T.holds[n]?.ok === false) return 'too weak'; const o = el('span', p?.done >= 1 ? 'ready' : pct(p?.done || 0)), b = el('span', undefined, 'bar ink'), k = el('i'); k.style.width = 100 * (p?.done || 0) + '%'; b.append(k); o.append(b); return o })
  else {
    const m = v => v.toFixed(v < 9.95 ? 2 : 1) + ' m', dash = '–', c = i => !!E[i].gait
    row('Typical world', (n, i) => c(i) ? mark(J[i].mid ? m(Math.max(0, J[i].mid)) : 'falls', J[i].mid < T.need ? 'bad' : '') : dash, 'walks in 10 s')
    row('Bad world', (n, i) => c(i) ? mark(J[i].bad ? m(Math.max(0, J[i].bad)) : 'falls', J[i].bad < T.need ? 'bad' : '') : dash, '9 of 10 are better')
    row('Hottest servo', (n, i) => c(i) && J[i].hot !== null ? mark(pct(J[i].hot), J[i].hot > HOT ? 'bad' : '') : dash, `at most ${pct(HOT)}`)
    row('Current', (n, i) => { const p = E[i].result?.power; return c(i) && p ? p.walking.toFixed(1) + ' A' : dash })
    row('Exam', (n, i) => { const k = E[i].result?.problems?.length || 0; return !c(i) ? dash : k ? `${k} problem${k > 1 ? 's' : ''}` : 'passed' }, 'stops, bumps, faults')
    if (T.weak || E.some(e => e.result?.copies)) row('Weak copies', (n, i) => { const k = E[i].result?.copies; return k ? mark(`${k.walked} of ${k.worlds}`, k.walked < .9 * k.worlds ? 'bad' : '') : i === best && T.weak ? 'trying…' : dash }, 'walk with 45 to 60% of the strength')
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
  $('askSays').textContent = E ? 'A new weight needs a new race.' : ''
  if (T.track) T.track.need = T.need
  table()
  if (!E) { $('fixes').hidden = true; return }
  const a = answer(what(), E, T.need); T.pick = a.pick; help(E, a.pick < 0)
  const n = a.pick >= 0 ? servoName(E[a.pick].servo) : ''
  $('raceTitle').textContent = a.head; $('raceLead').textContent = a.why; $('raceTitle').className = a.pick < 0 ? 'no' : ''
  $('raceUse').hidden = a.pick < 0; $('raceUse').textContent = `Use ${n} in my robot`; $('raceUse').onclick = () => adopt(E[a.pick].servo)
  const found = (E[a.pick]?.result?.problems || []).filter(Boolean)
  const weak = E[a.pick]?.result?.copies
  $('raceSays').replaceChildren(...found.slice(0, 3).map(t => el('span', plain(t))), ...weak ? [el('span', weak.works_down_to ? `Copies of the ${n} may have as little as ${pct(weak.works_down_to)} of the strength we count, and it still walks here.` : `With weak copies of the ${n} it does not walk. Test one before you buy more.`)] : []); $('raceSays').append('Measured in changed worlds: slippery floors, other weights, weak motors, loose gears.')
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
async function stage() {
  const me = ++staged, r = laden(), list = [...T.servos], F = []
  for (const s of list) F.push(await engine.build(withServo(r, s)))
  if (me !== staged || S.mode !== 'race' && !S.sample) return false
  T.track?.end(); T.lanes = F; running++; $('caption').replaceChildren()
  view = T.track = createRace(engine.mj, scene, F.map((facts, i) => ({facts, color: COLORS[i]}))); aim = far = null
  T.track.need = T.entries ? T.need : 0
  T.track.lanes.forEach((l, i) => { l.lost = T.entries ? !T.entries[i].gait : T.holds[servoName(list[i])]?.ok === false })
  T.track.heat(list.map(() => null)); tags(list.map(servoName)); [...$('tags').children].forEach((t, i) => { t.style.setProperty('--c', COLORS[i]) })
  table()
  return true
}
async function openRace(fresh = false) {
  leave(); mode('race'); look('race'); $('raceTitle').focus({preventScroll: true})
  if (T.of !== S.robot || fresh && T.example) { Object.assign(T, {of: S.robot, example: false, sent: false, extra: 0, entries: null, chosen: false, holds: {}, asked: false, need: 1, lanes: null}); T.servos = [] }
  $('raceTitle').textContent = 'Which servos do I need?'; $('raceTitle').className = ''; $('raceLead').textContent = engine?.mj ? '' : 'Loading the physics engine, 1.5 MB…'; T.shown = !!T.entries; T.live = []
  paintRace(); picker()
  if (await ready()) { if (T.entries) { await stage(); run() } else learnRace() }
}
async function ready() {
  try {
    await physics()
    if (!await holdAll()) return false
    if (!T.chosen && !T.entries) T.servos = pickServos(S.robot.servo && servoData(S.robot.servo) ? S.robot.servo : null, T.holds)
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
      if (sec > 4 && share > .06) $('raceLead').textContent = LEARN + `Then they race, in ${left < 12 ? 'a few seconds' : left < 75 ? `about ${Math.ceil(left / 10) * 10} seconds` : `about ${Math.round(left / 60)} minutes`}.`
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
    const h = t.offsetWidth / 2 + 6, X0 = x > -10 && x < w + 10 ? clamp(x, h, w - h) : x; let Y = Math.max(y, 32)
    for (const [X, q, g] of at) if (Math.abs(X - X0) < h + g && Math.abs(q - Y) < 22) Y = q - 22
    at.push([X0, Y, h]); t.style.left = X0 + 'px'; t.style.top = Y + 'px'; t.hidden = d < 0 || x < -h || x > w + h; t.classList.toggle('won', !!l.crossed && racing && !l.lost); t.classList.toggle('pick', T.shown && !racing && i === T.pick)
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
    Object.assign(T, {of: robot, extra: 0, need: got.need, asked: !example, chosen: true, servos: entries.map(e => e.servo), mine: entries.map(e => e.servo).find(s => typeof s === 'object') || null, holds: {}, entries, shown: true, sent: !example, example, paused: false, live: [], lanes: null})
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
  $('sample').hidden = !S.sample; document.body.classList.toggle('sample', S.sample); $('clock').hidden = S.sample; roomT = 0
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
    // a stronger servo that has not raced, first of the same kind: a bus servo needs another board
    const kind = s => servoData(s).bus === servoData(strong).bus
    const more = all().filter(s => servoData(s).torque > servoData(strong).torque && !T.servos.some(x => N(x) === N(s))).sort((a, b) => kind(b) - kind(a) || servoData(a).mass - servoData(b).mass || servoData(a).torque - servoData(b).torque)
    const holds = await Promise.all(more.map(s => test(withServo(laden(), s)))), k = holds.findIndex(fine)
    if (!here()) return
    if (k >= 0) tip(`${N(more[k])} is stronger and can hold this robot: ${pct(holds[k].share)} of its strength.`, `Race ${N(more[k])} too`, () => { T.servos = [...T.servos.slice(T.servos.length >= MAX_LANES ? 1 : 0), more[k]].sort((a, b) => servoData(a).torque - servoData(b).torque); T.chosen = true; T.asked = true; learnRace() })
    if (!/weak|cooks|hot|stuck/.test(judged(E.find(e => e.servo === strong), T.need).code)) return      // shorter legs do not make it faster
    // another body for the strongest one that raced
    const f = S.facts, at = measure(S.robot).leg, full = f.mass + T.extra, shorter = at > 0 ? [.9, .8, .7, .6, .5, .4].map(k => Math.round(at * k * 200) / 200) : [], lighter = [.8, .6, .4, .3, .2].map(k => Math.round((full - (f.weights.trunk + T.extra) * (1 - k)) * 100) / 100)
    const now = await test(withServo(laden(), strong)), less = h => fine(h) && (!now || !now.ok || h.share < now.share - .02), body = q => { const n = {...Q, servo: {name: N(strong), ref: strong}, own: true, strength: 1, total: full, ...q}; return {q: n} }
    const first = async list => { const H = await Promise.all(list.map(async b => { b.r = await make(b.q); return test(b.r) })), i = H.findIndex(less); return i < 0 ? null : {...list[i], h: H[i]} }
    const [short, light] = await Promise.all([first(shorter.map(leg => body({leg}))), first(lighter.map(total => body({total})))])
    const both = short || light ? null : await first(shorter.map((leg, i) => body({leg, total: lighter[Math.min(i, lighter.length - 1)]})))
    if (!here()) return
    const use = b => async () => { const g = await engine.build(b.r).catch(() => null); if (!g || !here()) return; Object.assign(Q, b.q); Object.assign(S, {robot: b.r, facts: g, gait: null, result: null}); Object.assign(T, {of: b.r, extra: 0, holds: {}, entries: null, shown: false, example: false, chosen: true, asked: true}); if (await ready()) learnRace() }
    const then = b => `, ${N(strong)} can hold it: ${pct(b.h.share)} of its strength.`, leg = b => cm(b.q.leg)
    if (short) tip(`With legs of ${leg(short)} instead of ${cm(at)}${then(short)}`, 'Shorten the legs and race', use(short))
    if (light) tip(`At ${kilo(light.q.total)} in all instead of ${kilo(full)}${then(light)}`, 'Make it lighter and race', use(light))
    if (both) tip(`With legs of ${leg(both)} and ${kilo(both.q.total)} in all${then(both)}`, 'Change both and race', use(both))
    if (!box.children.length) { box.append(el('article', 'Much shorter legs and a much lighter body do not save it either. Start from a smaller robot, or with more legs.')); box.hidden = false }
  } catch (e) { if (e.name !== 'AbortError') console.warn(e) }
}

// ------------------------------------------------------------------ the verdict

const MARK = {good: 'M4 12.5l5 5L20 6.5', warn: 'M12 5v9M12 18.6v.1', bad: 'M6 6l12 12M18 6L6 18'}
function verdict() {
  const r = S.result, v = $('verdict'), kind = !r ? '' : r.verdict === 'WALKS' ? 'good' : r.verdict === 'DOES NOT WALK' ? 'bad' : 'warn', name = cap(String(S.robot.name || 'robot'))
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
  const next = SERVOS[Q.servo.name] && stronger(Q.servo.name), at = measure(S.robot).leg, box = $('problems')
  // servos that can hardly hold the robot up: longer legs would make that worse
  const heavy = S.facts.notes.some(t => t.startsWith('Just standing'))
  box.replaceChildren(...(r?.problems || []).map(t => {
    const a = el('article', heavy && /barely moves/.test(t) ? 'It stays up but barely moves. The servos are too weak for this body: take stronger ones, shorter legs or less weight.' : plain(t)), d = el('div'), add = (label, f) => { const b = el('button', label); b.type = 'button'; b.onclick = f; d.append(b) }
    const fix = (label, f) => add(label, () => { leave(); f(); touched = true; retry() })
    if (next && (/overheat|barely moves|No weight left|falls over/.test(t) || heavy && /tight gears|Fragile/.test(t))) fix(`Use ${next} servos`, () => Object.assign(Q, {servo: {name: next, ref: next}, own: true, strength: 1}))
    if (measure(S.robot).leg && (/overheat|falls over|Fragile|tight gears/.test(t) || heavy && /barely moves/.test(t))) fix('Shorten the legs', () => { Q.leg = Math.round(at * .85 * 200) / 200 })
    if (!heavy && /longer legs|longer links|barely moves/.test(t) && measure(S.robot).leg) fix('Lengthen the legs', () => { Q.leg = Math.round(at * 1.15 * 200) / 200 })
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
$('sketch').onclick = async () => { save(file() + '.ino', await engine.sketch(S.robot, S.gait)); $('takeSays').textContent = 'Saved. Before the first run, hold the robot in the air and check that every joint stands as drawn and turns the right way.' }
/** The robot goes into the address, so that reloading the page does not lose it. */
let own_ = ''
async function address() { try { const h = await toHash(S.robot, S.gait); if (S.mode === 'result') { own_ = h; history.replaceState(null, '', h) } } catch (e) { console.warn(e) } }
async function copyLink(b, hash, says) {
  const url = location.href.split('#')[0] + hash
  try { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; says(url.length) } catch { prompt('Copy this link', url) }
  setTimeout(() => { b.textContent = 'Copy link' }, 1800)
}
$('link').onclick = async () => copyLink($('link'), await toHash(S.robot, S.gait), n => { $('takeSays').textContent = `The link is ${n.toLocaleString('en')} letters long, because the robot and its walk are inside. There is no server.` })
/** #ask=dog12,MG996R,2kg,14cm: a question, nothing trained inside. */
function openAsk(hash) {
  const q = Ask.readAsk(hash, bodies.filter(b => !b.yours).map(b => b.id))
  if (!q) return false
  touched = true; own_ = hash
  Object.assign(Q, {strength: q.strength, total: q.total, leg: q.leg, own: !!q.servo, supplyText: q.supply, supply: q.supply ? findSupply(q.supply) : null, ...q.servo && {servo: q.servo}})
  pickBody(bodies.find(b => b.id === q.body), true)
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
    mine(got.robot, facts); Object.assign(S, {gait, seed: 0, sent: true})
    if (gait) { numbers(); await ride({exam: true}) } else { mode('design'); look('design'); far = null; portrait('own', facts); knobs(); display(); changed() }
  } catch (e) {
    if (e.name === 'Problem') { A.note = `That link does not work: ${e.message}. Here is our dog instead.`; Object.assign(Q, {own: false, supply: null, supplyText: ''}); choose('dog'); history.replaceState(null, '', location.pathname + location.search) } else { notes([offline(e)], true); $('caption').replaceChildren(el('span', offline(e))) }      // the address keeps the link: loading the page again may work
  }
}
// ------------------------------------------------------------------ start

dial = createChart($('chart2'), {move: dragged, done: let_go, reset() { Object.assign(Q, {total: null, leg: null}); A.live = null; touch_() }})
$('forum').onclick = async () => {
  if (!A.says) return
  await Promise.race([A.done, new Promise(ok => setTimeout(ok, 9000))])      // the weak copies come last
  const r = facts4()
  const url = Q.body.yours ? location.href.split('#')[0] + await toHash(S.robot, null) : location.href.split('#')[0] + Ask.askHash({...Q, body: Q.body.id, supply: Q.supply ? Q.supplyText : ''}), c = A.check
  const text = Ask.forumText({r, s: A.says, copies: A.copies, power: A.quick, supply: c ? `On ${feedName()}: ${(c.why || Ask.VERDICT[c.verdict]).replace(/\.?$/, '.')}` : '', basis: Q.servo.ref ? Ask.servoLine(Q.servo.ref) : 'as in the file', tips: A.tips.map(t => t.text), url})
  try { await navigator.clipboard.writeText(text); $('forum').textContent = 'Copied' } catch { prompt('Copy this text', text) }
  $('proveSays').textContent = 'The text has your question as a link. Whoever opens it sees the same robot.'
  setTimeout(() => { $('forum').textContent = 'Copy as a forum answer' }, 1800)
}
/** Robots that other people published, with their numbers and links. */
const presets = (async () => { try { const r = await fetch('presets.json'); if (!r.ok) throw new Error(r.status); bodies = [...bodies, ...(await r.json()).presets.map(Ask.known)]; knobs() } catch (e) { console.warn('presets', e) } })()
const powers = (async () => { try { setPower(await (await fetch('power.json')).json()) } catch (e) { console.warn('power', e) } })()
addEventListener('hashchange', () => open(location.hash))

look('design'); knobs(); stageOf(); numbers(); display()
if (!location.hash && Ask.FIRST) { const {res, quick} = Ask.FIRST; Object.assign(A, {first: true, res, quick, chart: res.chart, copies: res.copies, level: res.level, bare: 0, ck: chartKey()}); keep(A.ck, res.chart); keep(copyKey(), res.copies); paint() } else caption()
requestAnimationFrame(t => { last = t; frame(t) })
Promise.all([presets, powers]).then(() => {
  portraits().catch(() => {})
  if (/^#(walk|race|ask)/.test(location.hash)) open(location.hash); else changed()
})
new ResizeObserver(() => { if (S.mode === 'learn') chart() }).observe($('chart'))
/** For tests. */
window.lab = {S, Q, A, make, get rest() { return rest }, get dial() { return dial }, workers, scene, get drive() { return drive }, get engine() { return engine }, get show() { return show }, T, teach, choose}
