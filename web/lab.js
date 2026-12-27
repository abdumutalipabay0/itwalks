/* The page: ask whether these servos carry a robot, watch it stand or sink, let it learn to walk, drive it, take it with you. Everything runs here; there
   is no server.  (MIT)
   ask.js finds the words, chart.js draws the limits, engine.js computes and learns, power.js knows batteries, diagnose.js faults, scene.js draws, show.js,
   race.js and drive.js move what is drawn, body.js stretches the robot, share.js puts it into a link. */
import {createEngine, SERVOS, steerText, withServo, moves, servo as servoOf} from './engine.js'
import {createScene, turned, mul, paint as painted} from './scene.js'
import {DOGS, KG, clothe, dogFor, fetchDog, fits, partsOf, robotOf, sketch, weights} from './printed.js'
import {MODEL} from './home/model/dog.js'
import {HERO} from './home/model/hero.js'
import {createDrive} from './drive.js'
import {controls} from './steer.js'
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

/** The first of the robots here: the printed dog. Its body, its weight and its parts are those of the front page, see printed.js. */
const OURS = {id: 'robot-dog', name: 'Robot dog', what: '12 servos', noun: 'dog', robot: robotOf('DS3235'), first: true, ours: true}, SEED = 1
const S = {mode: 'design', animal: null, base: OURS.robot, p: neutral(OURS.robot), robot: OURS.robot, facts: sketch(OURS.robot, KG.DS3235), gait: null, result: null, seed: SEED, sent: false}
let engine = null, view = null, rest = null, parts = null, drive = null, show = null, job = null, last = 0

// ------------------------------------------------------------------ physics, loaded when it is first needed

function physics() {
  if (!engine) {
    engine = createEngine({workers})
    engine.ready.then(() => { if (S.mode === 'json') hold(S.robot) }, () => { engine = null })
  }
  return engine.ready
}
const offline = e => { console.warn(e); return e.name === 'OtherFile' ? e.message + ' Please load the page again later.' : 'The physics engine did not load (1.5 MB). Check the connection and try again.' }

// ------------------------------------------------------------------ the picture

let press = null
const scene = createScene($('gl'), {
  scrolls: () => S.mode === 'design',
  grab: (x, y, e) => { press = [x, y]; return drive?.grab(x, y, e) }, drop: e => drive?.drop(e),
  move: (x, y, e, busy) => { if (view && view === T.track && !e.buttons && e.pointerType !== 'touch') $('gl').style.cursor = T.entries && T.entries[T.track.pick(x, y)]?.gait ? 'pointer' : 'grab'; return drive?.move(x, y, e, busy) },
})
if (!scene) { document.body.replaceChildren(el('p', 'This page draws with WebGL 2. Please open it in a current browser.')); throw new Error('no WebGL 2') }
$('gl').addEventListener('click', e => { if (view && view === T.track && T.entries && !job && press && Math.hypot(e.offsetX - press[0], e.offsetY - press[1]) < 6) driveRacer(T.track.pick(e.offsetX, e.offsetY)); if (rest && view === rest && press && Math.hypot(e.offsetX - press[0], e.offsetY - press[1]) < 6) poke(e.offsetX, e.offsetY) })
const NARROW = phone || innerWidth < 761, CAMS = {race: NARROW ? [-.82, .56] : [-1.1, .42],      // on a narrow screen more along the track, so that all of it fits
  design: [HERO.wide.az, HERO.wide.el], learn: [-1.24, .56], result: [-.92, .24]}
let goal = null                               // where the camera is going: it swings there, for whoever likes motion
function look(mode) { const [az, l] = CAMS[mode] || CAMS.design; goal = {az, el: l}; Object.assign(scene.cam, {zoom: 1, touched: false}); if (still || !last) Object.assign(scene.cam, goal) }
/** A robot whose color nobody chose wears the colors of the front page: dark, with orange servos. */
const HOUSE = [.2, .212, .23], ORANGE = [1, .463, .165], CASE = [.13, .14, .17], alike = (a, b) => Math.hypot(...a.map((v, k) => v - b[k])) < .03
const plainColor = () => S.mode !== 'json' && !Q.body.yours && S.p.color === neutral(S.base).color
const skins = {}, meshes = {}                  // which printed dogs are here: true, or false: not to be had. meshes: their corners, until the still picture is measured
/** The parts of a printed dog, once. */
const bring = name => bring[name] ||= fetchDog(name, (model, bytes, of) => { meshes[name] = {model, bytes}; scene.load(model, bytes, of) }, scene.unpack).then(() => true, e => { console.warn(e); return false }).then(ok => { skins[name] = ok; if (parts?.soon || S.mode === 'design') { Object.assign(parts, {soon: false}, dress(S.facts)); awake() } })
/** The printed parts for this robot, if they fit on it: what fits() says. null: it is drawn as boxes. 'soon': the parts are on their way. */
function skin(robot) {
  const f = fits(robot); if (!f) return null
  if (skins[f.name] === undefined) bring(f.name)
  const n = skins[f.name] ? f.name : DOGS.find(n => skins[n])
  return n ? {...f, name: n} : skins[f.name] === undefined ? 'soon' : null
}
/** What to draw of a robot: the printed dog, with the color of its lane on its hips, or the shapes of its robot.json. */
function dress(f, {robot = S.robot, lane = null, plain = plainColor()} = {}) {
  const own = rgb(f.color), on = skin(robot)
  if (on === 'soon') return Object.assign(scene.parts(f.geoms, {shown: [], size: f.size}), {soon: true})
  if (on) { const c = lane ? rgb(lane) : plain ? null : own, pal = c && painted(c, MODEL.mat.accent, true, .4), hip = c && [...painted(c, MODEL.mat.black, true, .4), ...pal]; return scene.parts(f.geoms, {size: f.size, shown: partsOf(on).map(p => ({...p, pal: /\/fork$/.test(p.mesh) ? hip : pal}))}) }
  const c = lane && rgb(lane); return scene.parts(c ? f.geoms.map(g => alike(g.c, own) ? {...g, c} : g) : !plain ? f.geoms : f.geoms.map(g => alike(g.c, own) ? {...g, c: HOUSE} : alike(g.c, CASE) ? {...g, c: ORANGE} : g), {size: f.size})
}
function setParts(facts) { return parts = dress(facts) }
/** Show the robot of S.facts: on its servos in the physics engine as soon as that is there, as drawn until then. */
function display() {
  const from = rest && S.mode === 'design' ? {pose: rest.pose, high: rest.high, strength: rest.strength} : null
  if (T.track || rest) leave()
  setParts(S.facts)
  if (engine?.mj && S.facts.live) rest = resting(engine.mj, parts, S.facts, still, from)
  view = rest || standing(parts, S.facts)
  if (from && rest) dims()      // the same robot, changed: its lines stay with it
  awake()
}
/** A click on the robot pushes it a little, away from you. */
function poke(x, y) { const v = scene.view; if (!v) return; const h = scene.cast(parts, view.frame(0).actors[0].M, v.eye, scene.ray(x, y)); if (h) rest.push(-.35 * Math.cos(scene.cam.az), -.35 * Math.sin(scene.cam.az)) }

// ---- the camera. A shot: S pixels for a slope of 1, the middle of the picture at (cx, cy), the eye `dist` away from `aim`. The first one is exactly that of the still picture, which lies there until the robot is live
let room = null, roomT = 0, swing = 0, shot = null, seen = true, fit = null      // seen: is the picture on the screen? fit: what calibrate() found
const image = $('still'), root = document.documentElement
/** Where the dog is in the still picture, against where the camera of the front page sees the live one: then one can take the place of the other. */
function calibrate() {
  const m = meshes.DS3235; if (!m || !image.naturalWidth) return
  const iw = image.naturalWidth, ih = image.naturalHeight, w = 600, h = Math.round(w * ih / iw), c = Object.assign(document.createElement('canvas'), {width: w, height: h}), x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(image, 0, 0, w, h)
  const px = x.getImageData(0, 0, w, h).data, a = [w, h, -1, -1]; for (let i = 3, k = 0; i < px.length; i += 4, k++) if (px[i] > 250) { const u = k % w, v = k / w | 0; a[0] = Math.min(a[0], u); a[1] = Math.min(a[1], v); a[2] = Math.max(a[2], u + 1); a[3] = Math.max(a[3], v + 1) }
  const H = HERO.wide, ce = Math.cos(H.el), eye = [H.dist * ce * Math.cos(H.az), H.dist * ce * Math.sin(H.az), H.at + H.dist * Math.sin(H.el)], X = [-Math.sin(H.az), Math.cos(H.az), 0], B = [ce * Math.cos(H.az), ce * Math.sin(H.az), Math.sin(H.el)], Y = [-Math.sin(H.el) * Math.cos(H.az), -Math.sin(H.el) * Math.sin(H.az), ce], b = [9, 9, -9, -9]
  const robot = robotOf('DS3235'), M = standing(null, sketch(robot, 1)).frame().actors[0].M, V = new Int16Array(m.bytes, 0, m.model.verts * 8), dot3 = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
  for (const p of partsOf(fits(robot))) { const g = m.model.meshes[p.mesh.split('/')[1]], T = mul(M[p.b], p.L); for (let i = g.v[0]; i < g.v[0] + g.v[1]; i += 2) { const v = [V[8 * i] * g.k, V[8 * i + 1] * g.k, V[8 * i + 2] * g.k], e = [0, 1, 2].map(k => T[k] * v[0] + T[4 + k] * v[1] + T[8 + k] * v[2] + T[12 + k] - eye[k]), d = -dot3(e, B), X_ = dot3(e, X) / d, Y_ = -dot3(e, Y) / d; b[0] = Math.min(b[0], X_); b[1] = Math.min(b[1], Y_); b[2] = Math.max(b[2], X_); b[3] = Math.max(b[3], Y_) } }
  if (a[2] < 0) return
  const k = iw / w, s = (a[2] - a[0]) * k / (b[2] - b[0]); fit = {w: iw, h: ih, s, x: a[0] * k - b[0] * s, y: a[3] * k - b[3] * s}; for (const n in meshes) delete meshes[n]
}
/** The live robot takes the place of the picture. */
function awake() { if (!root.classList.contains('still') || !parts || parts.soon) return; calibrate(); if (Q.body.ours && !fit && !image.complete) { image.onload = image.onerror = awake; return } shot = null; paintNow(); root.classList.remove('still') }
/** The shot of the first page: the picture is laid out by the style sheet, and the camera follows it. */
function opening() {
  const H = HERO.wide, v = $('view').getBoundingClientRect(), r = image.getBoundingClientRect(), w = r.width || v.width, h = r.height || v.height, l = r.width ? r.left - v.left : 0, t = r.height ? r.top - v.top : 0
  // a dog of the usual size as in the picture, a longer or higher robot from a little farther away
  const k = Math.max(Q.body.ours ? .8 : .1, S.facts.size / .3679 * (sprawls(S.robot) ? 1.22 : 1), (S.facts.height + .06) / .254)
  if (fit) { const q = Math.min(w / fit.w, h / fit.h); return {S: fit.s * q, cx: l + (w - fit.w * q) / 2 + fit.x * q, cy: t + (h - fit.h * q) * .42 + fit.y * q, dist: H.dist * k, aim: [0, 0, H.at * k]} }
  const s = Math.min(w / H.w, h / H.h); return {S: s, cx: l + w / 2 + H.x * s, cy: t + h * .46 + H.y * s, dist: H.dist * k, aim: [0, 0, H.at * k]}
}
/** The part of the picture that nothing covers, so that the robot stands in the middle of it. */
function space(t) {
  if (t < roomT) return room
  roomT = t + 250
  const box = id => $(id).getBoundingClientRect(), v = box('view'), d = box('drive'), c = box('caption'), k = box('clock'), p = box('replay'), narrow = innerWidth <= 760
  seen = v.bottom > -60 && v.top < innerHeight + 60
  return room = [k.height && (narrow || v.height < 480) ? k.bottom - v.top : 0, Math.min(v.height, ...[d, c, p].map(b => b.height && b.top < v.bottom ? b.top - v.top : Infinity)), 0, v.width]
}
/** The shot that a scene asks for: f.far away from f.aim, in the middle of the free part. */
function filmed(f) {
  const W = $('view').clientWidth, H = $('view').clientHeight, [y0, y1, x0, x1] = room
  return {S: H / 2 / Math.tan(.3), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, dist: f.far * Math.max(1, Math.min(1.7, .86 * H / Math.max(80, y1 - y0)), 1.15 * H / Math.max(80, x1 - x0)), aim: f.aim}
}
let lastScene = null
/** Again what was there: after a small picture was taken with the big canvas. */
function paintNow() { if (S.mode === 'design') { space(1e12); roomT = 0; shot = opening() } if (view && !lastScene) lastScene = view.frame(0); if (lastScene && shot) scene.draw({...lastScene, aim: shot.aim, lens: shot}) }
function frame(t) {
  const gap = Math.min(1, (t - last) / 1000), dt = Math.min(.05, gap)
  last = t; space(t)
  if (S.mode === 'design' && !seen) { requestAnimationFrame(frame); return }      // nobody looks: it waits, and sinks before the eyes of whoever scrolls there
  try {
    if (drive) drive.advance(gap)
    const f = drive ? {...drive.frame(), far: 2.9 * S.facts.size} : view?.frame(gap)
    if (f && rest && view === rest && S.mode === 'design') f.things = cargo()
    if (f) {
      const cam = scene.cam, to = S.mode === 'design' ? opening() : filmed(f), k = drive ? f.follow : f.race ? 60 : show && view === show ? 4 : 12, ease = (a, b, q) => a + (b - a) * (1 - Math.exp(-dt * q))
      shot = !shot || still && S.mode === 'design' ? to : {S: ease(shot.S, to.S, 6), cx: ease(shot.cx, to.cx, 6), cy: ease(shot.cy, to.cy, 6), dist: ease(shot.dist, to.dist, f.race ? 60 : 5), aim: shot.aim.map((v, i) => ease(v, to.aim[i], S.mode === 'design' ? 5 : k))}
      if (goal && !cam.touched) { const az = goal.az + (S.mode === 'design' && rest && !still ? .16 * Math.sin((swing += dt) * .35) : 0); cam.az = ease(cam.az, az, 3.2); cam.el = ease(cam.el, goal.el, 3.2) }      // a slow look from side to side shows its depth
      lastScene = f; scene.draw({...f, aim: shot.aim, lens: shot}); scene.pace(gap)
      if (drive) { hands.band(); strip(); const h = drive.hovering(); if (h !== null) $('gl').style.cursor = h ? 'grab' : 'default' }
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
  if (m !== 'design') $('caption').replaceChildren(); if (m === 'json') grow()
  scrollTo(0, 0)
}
/** One question and one answer become the whole page. */
function grow() { if (root.classList.contains('simple')) { root.classList.remove('simple'); roomT = 0; stillRace(); dispatchEvent(new Event('resize')) } }
$('full').onclick = () => { grow(); const h = $('heavy').querySelector('h2'); h.tabIndex = -1; h.focus({preventScroll: true}); (NARROW ? h : $('heavy')).scrollIntoView({behavior: still ? 'auto' : 'smooth', block: 'start'}) }
function leave() {                            // stop whatever runs
  job?.abort(new DOMException('stopped', 'AbortError')); job = null
  if (drive) { drive.end(); drive = null }
  if (show) { if (view === show) view = null; show.end(); show = null }
  A.halt?.abort(new DOMException('stopped', 'AbortError'))
  if (rest) { if (view === rest) view = null; rest.end(); rest = null; $('tags').replaceChildren(); for (const id of ['lead', 'dimLeg', 'dimMass']) $(id).setAttribute('hidden', '') }
  T.weak?.abort(new DOMException('stopped', 'AbortError')); T.weak = null
  if (T.track) { running++; staged++; if (view === T.track) view = null; T.track.end(); T.track = null }
}

// ------------------------------------------------------------------ the question

/** What the visitor told us. total and leg stay null until somebody gives a number: then the size is ours and the page says so. leg: see size(). count: how many servos the supply has to feed, if not
    those of the body. */
const Q = {body: OURS, servo: {name: 'DS3235', ref: 'DS3235'}, own: false, strength: 1, total: null, leg: null, count: null, supply: null, supplyText: '', built: false, symptom: null, told: {}}
/** What came out: limits() of this robot, the limits of good copies, amps, the supply, what would help. state: judge() of ask.js, null while nobody knows. plan: what to buy, while there is no battery. base: limits() with
    steady volts, for the robot of `key`, so that a new battery is answered at once. */
const A = {res: null, chart: [], copies: [], quick: null, check: null, plan: null, state: null, tips: [], says: null, base: null, key: ''}, FRESH = {res: null, chart: [], copies: [], quick: null, check: null, plan: null, state: null, tips: []}
let bodies = [OURS, ...Ask.BODIES], dial = null, touched = false, cells = null      // cells: the battery data: null on its way, true there, false not to be had
const plainServo = () => typeof S.base.servo === 'string' || !S.base.servo ? servoName(S.base.servo || 'MG996R') : null

/** The robot of a question, before its size: the body with its sliders and these servos at this strength. */
function shaped(q = Q) {
  const ref = Ask.weaker(q.servo.ref, q.strength), mixed = q.body.yours && !q.own && q.strength > .995, r = derive(S.base, S.p)
  return mixed || typeof ref === 'string' && ref === plainServo() ? r : withServo(r, ref)
}
/** The one length that counts, m: for legs under the body the leg itself, for legs out to the side how far out the feet stand. */
const size = r => sprawls(r) ? spread(r) : measure(r).leg
/** What the printed dog weighs as it comes, kg; undefined for other robots, and once somebody has stretched it. */
const comesWith = (q = Q) => q.body.ours && S.p.pairs === 2 && Math.abs(S.p.size - 1) < .001 ? KG[DOGS.find(n => robotOf(n) === S.base)] : undefined
/** The engine, the command line and the short link count every link of a leg, people only the upper and the lower one. So many times longer is their number. */
const every = r => { const m = measure(r); return m.leg ? m.all / m.leg : 1 }
/** With its size and its total weight, as far as somebody gave them. */
async function make(q = Q) {
  let r = shaped(q), leg
  if (q.leg) if (sprawls(r)) r = feetAt(r, q.leg); else leg = q.leg * every(r)
  const mass = q.total || comesWith(q); return leg || mass ? (await engine.sized(r, {leg, mass})).robot : r
}

/** The servo a robot.json names; one that nobody can name stays as it is in the file. */
const robotServo = r => { const n = typeof r.servo === 'string' || !r.servo ? servoName(r.servo || 'MG996R') : null; return n ? {name: n, ref: n} : {name: r.servo.name || 'its own servo', ref: r.servo} }
/** A robot from the JSON view or from a link takes the first place among the bodies. */
function mine(r, facts) {
  const b = {id: 'own', name: cap(String(r.name || 'Yours')).slice(0, 12), what: `${facts.joints} servos`, noun: 'robot', robot: r, yours: true}
  bodies = [b, ...bodies.filter(x => !x.yours)]; pictures.delete('own')
  Object.assign(S, {animal: null, base: r, robot: r, p: neutral(r), facts, gait: null, result: null}); Object.assign(Q, {body: b, servo: robotServo(r), own: false, strength: 1, total: null, leg: null}); Object.assign(A, FRESH)
}
function choose(name) { pickBody(name === 'dog' ? OURS : bodies.find(b => b.id === name) || bodies.find(b => b.like === name) || OURS) }
let toy = null
/** For 9 g servos nobody prints a dog of 2.6 kg: then it comes in two thirds of the size, with a light body. */
const tinyDog = ref => { let s = null; try { s = servoOf(ref) } catch { return null } return s.mass < .03 ? toy ||= derive(robotOf('MG996R'), {...neutral(robotOf('MG996R')), leg: .68, size: .68, load: .17}) : null }
/** The body as it comes for the servo that somebody chose: of the printed dog there are two. An advice to take another servo leaves the robot as it is. */
const comes = (b, ref = Q.servo.ref) => b.yours || b.preset ? b.robot : b.ours ? tinyDog(ref) || robotOf(dogFor(ref)) : fitted(b.robot, ref)
/** Other servos: the body comes in another size, and the sliders stay where they are. */
function rebase() { const b = comes(Q.body); if (b !== S.base) { S.p = {...S.p, servo: neutral(b).servo}; S.base = b } }
/** Another body. The servo stays if the visitor chose it; weight and leg length were of the old one. */
function pickBody(b, keep) {
  leave()
  if (!Q.own) Q.servo = robotServo(b.robot)
  const known = b.like && START[b.like], r = comes(b)
  Object.assign(S, {animal: b.like || null, base: r, robot: r, p: neutral(r), facts: known ? known.facts : S.facts, gait: null, result: null, seed: known ? known.seed : b.ours ? SEED : 0, sent: false}); if (b.ours) S.facts = drawn_(r)
  if (!keep) Object.assign(Q, {total: null, leg: null, strength: 1, count: null})
  Q.body = b
  Object.assign(A, FRESH)
  if (S.mode !== 'design') { mode('design'); look('design') }
  knobs(); if (known || b.ours) display()
  changed()
}

/** The printed dog before the physics has built it. */
const drawn_ = r => sketch({...r, servo: Q.servo.name}, Q.total || comesWith() || 1)

/** The controls, from what is known. */
function knobs() {
  const {p, base} = S, n = pairChoices(base)
  zoo()
  $('legsRow').hidden = !n.length
  $('legs').replaceChildren(...n.map(k => { const b = el('button', String(2 * k)); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === p.pairs); b.tabIndex = k === p.pairs ? 0 : -1; b.onclick = () => { S.p.pairs = k; touch_(); knobs(); $('legs').querySelector('[aria-checked=true]')?.focus() }; return b }))
  $('size').value = p.size; $('name').value = p.name; $('color').value = p.color === neutral(base).color && !Q.body.yours && !Q.body.ours ? '#33363b' : p.color
  const out = sprawls(base); $('leg').closest('.field').hidden = !(size(base) > 0); $('legName').textContent = out ? 'Feet' : 'Legs'; $('legHint').textContent = out ? 'out from the servo' : 'upper + lower part'
  fields()
}
/** The size class of a known servo: does it fit where the printed parts expect one? */
const theClass = ref => SERVOS[ref?.name || ref]?.class
function fields() {
  const typing = document.activeElement
  if (typing !== $('servo')) $('servo').value = Q.servo.name
  if (typing !== $('supply')) $('supply').value = Q.supplyText
  // the numbers of the printed dog stand there like typed ones, those of another robot are grey until somebody gives his own
  const kgs = +S.facts.mass.toFixed(2), long = size(S.robot) ? +(100 * size(S.robot)).toFixed(1) : '', {ours} = Q.body
  if (typing !== $('total')) $('total').value = Q.total ? +Q.total.toFixed(2) : ours ? kgs : ''
  if (typing !== $('leg')) $('leg').value = Q.leg ? +(Q.leg * 100).toFixed(1) : ours ? long : ''
  $('total').placeholder = kgs; $('leg').placeholder = long
  let kg = '', says = Q.servo.also || '', bad = false
  try { if (Q.servo.ref) kg = `${(moves(servoOf(Q.servo.ref)) / .0980665).toFixed(1)} kg cm` } catch (e) { says = e.message; bad = true }
  const fits = Q.body.preset?.fits; if (fits && theClass(Q.servo.ref) && !fits.includes(theClass(Q.servo.ref))) says += ` It does not fit the printed parts of ${Q.body.name}.`
  $('servoKg').textContent = kg || '\u00a0'; $('servoSays').textContent = says.trim(); $('servoSays').classList.toggle('bad', bad)
  $('betweenRow').hidden = !Q.supply
  if (Q.supply) { const k = Q.supply.between?.kind || 'straight'; $('between').value = /^(buck|bec|boost)$/.test(k) ? 'buck' : /^(arduino|breadboard)$/.test(k) ? 'arduino' : 'straight'; $('betweenAmps').hidden = $('between').value !== 'buck'; if (typing !== $('regAmps')) $('regAmps').value = Q.supply.between?.amps || '' }
  $('supplySays').textContent = Q.supply ? (Q.supply.unsure || []).filter(Boolean).map(t => cap(t).replace(/[.]?$/, '.')).join(' ') : Q.supplyText && cells !== true ? cells === null ? 'Loading the battery data…' : 'The battery data did not load, so this battery is not checked. Reload the page.' : Q.supplyText ? 'We cannot read this one, so it is not checked. Try "4 AA", "2S LiPo 2200 mAh" or "5 V 3 A adapter".' : ''
  $('supplySays').classList.toggle('bad', !!Q.supplyText && !Q.supply)
}
function numbers() {
  const f = S.facts, m = measure(S.robot), kinds = f.servos.split(', ')
  $('oSize').textContent = cm(m.body); $('size').setAttribute('aria-valuetext', $('oSize').textContent)
  $('sMass').textContent = kilo(f.mass); $('sServos').textContent = f.joints; $('sKind').textContent = kinds.length === 1 ? kinds[0].replace(/^\d+x /, '') : 'servos of several kinds'
  if (S.mode === 'json') hold(S.robot)
  $('teachSays').textContent = phone ? 'A few minutes. A laptop practises twice as long.' : f.effort > 1e4 ? 'A few minutes.' : 'A minute or two.'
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
function touch_() { touched = true; A.note = null; fields(); changed() }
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
  $('helps').hidden = true; $('ours').replaceChildren(...[...twin ? [['MG996R', 'standard'], ['SG90', '9 g']] : [['SG90', '9 g'], ['MG996R', 'standard']], ['DS3218', 'standard, sold as 20 kg']].flatMap(([n, size]) => [button(`${n} (${size})`, () => { Object.assign(Q, {servo: {name: n, ref: n}, own: true, strength: 1}); rebase(); $('servo').value = n; $('servo').setAttribute('aria-invalid', false); touch_() }), ' '])); A.tips = []
}
/** No answer: say why, in the place of the answer. */
/** The state of the answer, for the styles: wait, none. */
const flag = (k, on) => { $('answer').classList.toggle(k, on); $('page').classList.toggle(k, on); if (k === 'none') alone(on) }
/** Without limits there is no chart. */
const alone = on => { $('page').classList.toggle('alone', on); roomT = 0 }
function trouble(text) { A.state = null; flag('none', true); $('helps').hidden = true; $('head').textContent = text; $('why').textContent = $('ours').textContent = ''; $('danger').replaceChildren(); flag('wait', false); caption(); gauges() }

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
  const me = ++asked, here = () => me === asked && S.mode === 'design', robot = planted(S.robot), f = S.facts, key = JSON.stringify(robot), wide = sprawls(robot), own = size(robot), all = measure(robot).all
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
      A.first = false; A.res = res; A.state = st; flag('wait', false)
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
  return {body: Q.body, count: f.joints, servos: Q.count, servo: f.servos.includes(', ') ? 'servos' : Q.servo.name, strength: Q.strength, total: Q.total || (Q.body.ours ? f.mass : null), leg: Q.leg || (Q.body.ours ? size(S.robot) : null), mass: Q.total && (A.first || held() || Math.abs(Q.total - f.mass) < .03 * f.mass) ? Q.total : f.mass, at: Q.leg || size(S.robot), out, feet: f.feet.length, load: r?.load, max: r?.max_kg, gets_up: r?.gets_up, volts: SERVOS[Q.servo.name] && !f.servos.includes(', ') ? SERVOS[Q.servo.name].volts : null, five: r && !r.guess && !A.check && fifth(safeServo()) ? Ask.atFive(r, fifth(safeServo())) : null, check: A.check, quick: A.quick, sup: Q.supply, unread: !!Q.supplyText && !Q.supply, least: out ? null : A.chart.find(p => p.holds)?.leg, ...A.state}
}
/** Is it the supply, and not the servos, that brings it down? */
const starved = () => !!A.check && !!A.state && ['sinks', 'drops', 'doubtful', 'race'].indexOf(A.state.id) < ['sinks', 'drops', 'doubtful', 'race'].indexOf(A.state.alone)

// ---- painting the answer

function waiting() { if (A.first && !touched) return; A.first = false; flag('wait', true); caption() }
function paint() {
  if (S.mode !== 'design' || !A.res || !A.state) return
  const r = reading(), s = A.says = Ask.sentence(r), c = A.check, put = (id, t) => { t = glue(t); if ($(id).textContent !== t) $(id).textContent = t }, bold = t => el('b', glue(t)), v = Ask.verdict(r, s), said = glue(`${v.word} ${v.rest}`)
  flag('none', false); $('answer').dataset.level = s.level; if ($('head').textContent !== said) $('head').replaceChildren(el('span', v.word, v.level), glue(' ' + v.rest))
  const risks = c?.verdict === 'danger' ? c.dangers?.length ? c.dangers : [c.why] : []      // what can burn comes before everything else
  if ($('danger').textContent !== risks.join('')) $('danger').replaceChildren(...risks.map(t => el('p', t)))
  put('why', [Ask.tooLight(Q.total, A.bare), s.extra].filter(Boolean).join(' '))
  $('ours').replaceChildren(...s.ours ? ['Grey numbers are ours. ', button('Type yours', () => { $(Q.total ? 'leg' : 'total').focus() }, 'text')] : [])
  // the two limits stand over the chart; legs like posts have none
  const {holds, race} = r.max || {}, posts = Ask.posts(r), more = []
  const line = (...t) => { const s = el('span'); s.append(...t); more.push(s, ' ') }
  if (!posts && race) line('To walk, up to ', bold(Ask.kg(race)), '.'); else if (!posts && holds) line('Too weak to walk.')
  if (!posts) holds ? line('To stand, up to ', bold(Ask.kg(holds)), '.') : line('Too heavy, even without a body.')
  if ($('limits').textContent !== more.map(x => x.textContent ?? x).join('')) $('limits').replaceChildren(...more)
  const chart = chartNow()
  dial.set({chart, span: grid(), out: r.out, leg: r.at, kg: r.mass, ours: !r.total && !r.leg, level: r.id, busy: !chart.length})
  $('plotSays').textContent = !A.chart.length ? 'Working it out\u2026' : starved() ? Ask.supplyName(Q.supply).length < 24 ? `On ${Ask.supplyName(Q.supply)}` : 'On this supply' : 'Drag the dot'
  // servos that carry it can learn at once, others look for better ones first
  const able = A.state.alone !== 'sinks'; for (const b of document.querySelectorAll('.teach')) b.hidden = !able; $('which').textContent = able ? 'Race other servos' : 'Find servos that do'; $('which').classList.toggle('go', !able)
  paintCopies(); paintPower(); paintTips(); paintCauses(); paintAbout(); caption(); gauges(); address4()
}
const button = (text, f, cls) => { const b = el('button', text, cls); b.type = 'button'; b.onclick = f; return b }
/** One switch for the usual fear, that they are half as strong; the other shares stand with the settings. */
function paintCopies() {
  const posts = Ask.posts(reading()), box = $('strong').querySelector('[role=radiogroup]'), had = box.contains(document.activeElement)
  alone(posts); $('copies').hidden = $('strong').hidden = posts || Q.body.yours && !plainServo() && !Q.own || A.copies.length === 4 && A.copies.every(c => !c.holds)
  box.replaceChildren(...[1, .7, .5, .3].map(k => {
    const c = A.copies.find(c => c.strength === k) || {strength: k}
    const on = Math.abs(c.strength - Q.strength) < .005, b = button('', () => { Q.strength = c.strength; touch_(); box.querySelector(`[data-s="${c.strength}"]`)?.focus({preventScroll: true}) })
    b.dataset.s = c.strength; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1
    const full = c.strength === 1, walk = c.race ? glue(Ask.kg(c.race)) : c.race === undefined ? '\u2026' : 'no'
    b.append(el('span', full ? 'Good' : pct(c.strength)), el('b', walk)); b.setAttribute('aria-label', `${full ? 'As in our table' : pct(c.strength) + ' of the strength'}: ${c.race ? 'walks up to ' + Ask.kg(c.race) : 'too weak to walk'}`)
    return b
  }))
  if (![...box.children].some(b => b.tabIndex === 0) && box.firstChild) box.firstChild.tabIndex = 0
  if (had) box.querySelector('[aria-checked=true]')?.focus({preventScroll: true})
  const c = A.copies.find(c => c.strength === .5), says = $('copiesSays'), b = t => el('b', glue(t)); says.replaceChildren(...!c ? ['\u2026'] : c.race ? ['Half as strong? Then stay under ', b(Ask.kg(c.race)), ' to walk.'] : c.holds ? ['Half as strong? Then it only stands, up to ', b(Ask.kg(c.holds)), '.'] : ['Half as strong? Then they cannot even hold it up.']); $('half').setAttribute('aria-checked', Math.abs(Q.strength - .5) < .005)
  const servo = safeServo(), r = A.res, mark = servo && r && !(r.max_kg.race > .95 * r.max_kg.holds) && Ask.passMark(A.copies, r.mass, moves(servo)), g = v => v < 1000 ? `${v} g` : `${+(v / 1000).toFixed(1)} kg`
  $('passes').textContent = mark?.walk ? glue(`So heavy it may be, to walk. One good enough for ${Ask.kg(r.mass)} lifts ${g(mark.walk)} at 10 cm.`) : 'So heavy it may be, to walk.'; address5()
}
$('half').onclick = () => { Q.strength = Math.abs(Q.strength - .5) < .005 ? 1 : .5; touch_() }
/** The most volts of a servo; null until power.json is there. */
const limitOf = s => { try { return voltsLimit(s) } catch { return null } }
/** What to buy, in two lines, and what has to be said about it. Amps, fuse and wire stand behind "Wiring details". */
function paintPower() {
  const c = A.check, q = A.quick, rows = Ask.powerTable(q, c), servo = safeServo(), t = el('table'), head = el('tr'), body = el('tbody'), top = [], fine = []
  $('power').hidden = !rows.length && !Q.supplyText; if (document.activeElement !== $('count')) $('count').value = Q.count || S.facts.joints
  if (!rows.length) return
  const th = (text, scope) => { const h = el('th', text); h.scope = scope; return h }, thead = el('thead')
  head.append(el('td'), th(`${Q.count || S.facts.joints} servos together`, 'col'), ...c ? [th('Volts left', 'col')] : []); thead.append(head)
  for (const x of rows) { const r = el('tr'), a = el('td', x.amps); if (x.note) a.append(el('small', x.note)); r.append(th(x.what, 'row'), a, ...c ? [el('td', x.volts, x.bad ? 'bad' : '')] : []); body.append(r) }
  t.append(thead, body); let note = ''
  const buy = !c && A.plan && Ask.shopping(A.plan, findSupply), dl = el('dl'), line = (k, v) => { const d = el('div'); d.append(el('dt', k), el('dd', glue(v))); dl.append(d) }
  if (buy) line('Battery', buy.value)
  if (q && servo && limitOf(servo)) line('Regulator', Ask.regulator(servo, limitOf(servo), q, c || A.plan).value.replace(', at least', ','))
  if (c) {
    const poor = c.verdict === 'no' || /^(sinks|drops)$/.test(A.state.id); top.push(el('p', c.verdict === 'danger' ? Ask.STATE.danger + '.' : poor ? 'This supply is too weak.' : cap(Ask.rough(c.why, c.most.walk)), 'feed ' + c.verdict))
    if (c.verdict !== 'ok' && c.fix?.length) { const u = el('ul'); u.append(...c.fix.slice(0, 2).map(x => el('li', x))); fine.push(u) }
    const limit = servo && limitOf(servo); if (limit?.basis === 'estimate') note = `We found no safe source for the most volts of ${/servo$/.test(Q.servo.name) ? 'this servo' : Q.servo.name} and count ${+limit.volts.toFixed(1)} V. Look it up before you connect it.`
  }
  top.push(dl)
  if (buy) {                                  // the care comes in two halves: how to charge it is for everybody, the fuse for whoever wires it
    const [how, charge] = buy.care.split(/(?<=\.) (?=Charge )/); top.push(el('p', charge ? charge.replace('Charge it', 'Charge a LiPo') : buy.care)); if (charge) fine.push(el('p', how))
    if (buy.text) fine.push(button('Count with this battery', () => feed(buy.text), 'text'))
  }
  // what our estimate is held against
  const real = q && servo ? realRobots(servo, Q.count || S.facts.joints) : [], list = el('ul'); list.append(...real.map(x => { const li = el('li', glue(Ask.runsOn(x)) + ', '), l = el('a', x.who); l.href = x.url; l.rel = 'noopener'; li.append(l); return li })); $('real').replaceChildren(...real.length ? [el('p', 'Real robots:'), list] : [])
  if (Q.count) note = `The robot in the picture has ${S.facts.joints} servos. ` + note
  $('feed').replaceChildren(...top); $('amps').replaceChildren(t, ...fine, el('p', (note ? note.trim() + ' ' : '') + 'Volts and amps are estimates.', 'hint'))
}
/** At most three changes, each with a button that makes it. The first sentence says what, the rest is small print. */
function paintTips() {
  $('helps').hidden = !A.tips.length
  $('helps').replaceChildren(...A.tips.slice(0, 3).map(t => { const a = el('article'); a.append(el('p', glue(t.text))); if (t.use) a.append(button(glue(t.label), t.use, t.strong ? 'go' : '')); return a }))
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
  box.replaceChildren(...known.before ? [el('p', known.before, 'feed danger')] : [], el('h3', 'Look here first'), ...first.map(item), ...more.length ? [others] : [], ...next ? [question(first.some(c => c.test.includes(next.how.slice(0, 60))) ? {...next, how: 'Measure as in the test above.'} : next)] : [], el('p', 'Several can be true at once. The test tells them apart.', 'hint'))
  if (Object.keys(Q.told).length) box.lastChild.append(' ', button('Forget my answers', () => { Q.told = {}; paintCauses() }, 'text'))
}
/** Which moment of the supply a text of diagnose.js speaks about, by the volts it names. */
const moment = text => { const v = /about ([\d.]+) V reach/.exec(text || '')?.[1], c = A.check; return v && c ? [c.most.stand, c.most.walk, c.start_up].find(u => Math.abs(u.volts_at_servo - v) < .06) : null }
/** The advice about the supply stands in full under the answer; here one line is enough. */
const once = fix => { const t = A.tips.map(t => t.full).find(x => x && fix.startsWith(x)), h = t && Ask.parts(t)[0]; return t ? `${/LiPo of about|BEC or converter/.test(t) ? 'A stronger supply' : h} (see Power).` : fix }
/** One question at a time: the one whose answer changes the list most. */
function question({fact, ask, how}) {
  if (fact === 'leg_known') [ask, how] = sprawls(S.robot) ? ['How far out do its feet stand?', 'Measure along the floor, from a foot to the servo that lifts its leg.'] : ['How long is a leg?', 'Upper plus lower leg, from the servo that lifts it to the foot.']
  const box = el('div', undefined, 'ask'), row = el('div'), tell = v => { Q.told = {...Q.told, [fact]: v}; paintCauses(); $('causes').querySelector('.ask button, .ask input')?.focus({preventScroll: true}) }, skip = button('I cannot tell', () => { Q.told = {...Q.told, skip: [...Q.told.skip || [], fact]}; paintCauses() }, 'text')
  const field = {weight_known: 'total', leg_known: 'leg', supply: 'supply', servo: 'servo'}[fact]
  if (field) row.append(button('Enter it', () => $(field).focus()), skip)
  else if (/^volts/.test(fact)) { const i = document.createElement('input'), l = el('label', undefined, 'unit'); i.type = 'number'; i.min = 0; i.max = 30; i.step = 'any'; i.inputMode = 'decimal'; i.setAttribute('aria-label', ask); const take = () => { const v = i.valueAsNumber; if (Number.isFinite(v) && v >= 0 && v <= 30) tell(v) }; i.onkeydown = e => { if (e.key === 'Enter') take() }; l.append(i, ' V'); row.append(l, button('OK', take), skip) }
  else row.append(button(fact === 'at_once' ? 'At once' : 'Yes', () => tell(true)), button(fact === 'at_once' ? 'Later' : 'No', () => tell(false)), skip)
  box.append(el('b', ask), ...how ? [el('p', how, 'hint')] : [], row); return box
}
const safeServo = () => { try { return servoOf(Q.servo.ref) } catch { return null } }
/** A published robot: whose it is, what people say who built it, and whether we see it darker than they do. */
function paintAbout() {
  const p = Q.body.preset, box = $('about'); box.hidden = !p
  if (!p) return
  const a = (t, url) => { const l = el('a', t); l.href = url; l.rel = 'noopener'; return l }, note = el('p', p.note + ' ', 'hint'); note.append(a('The project', p.project))
  const u = el('ul'); u.append(...p.builders.map(b => { const li = el('li', `With ${b.servo}: ${b.says} `); li.append(a('Source', b.url)); return li }))
  const theirs = p.builders.some(b => b.servo === Q.servo.name && /\bstand\b|walking is possible/.test(b.says)), harsh = theirs && Q.strength > .995 && !starved() && A.res?.load > .5
  box.replaceChildren(el('h3', 'What builders report'), u, ...harsh ? [el('p', `We are harsher: here just standing takes ${pct(A.res.load)} of their strength.`)] : [], note)
}
/** Under the robot: only what the answer does not say. */
function caption() {
  if (S.mode !== 'design') return
  const c = $('caption'), none = $('answer').classList.contains('none'), s = A.state && A.says && !none ? A.says : null, shown = s?.level === 'sinks' && rest && !held() ? [rest.extra && `${pct(rest.extra)} heavier`, rest.slick && 'on a smooth floor'].filter(Boolean).join(' and ') || rest.tired && 'some minutes later: the servos get too hot' : ''
  c.replaceChildren(...!engine?.mj && !A.res && !none ? [el('span', 'Loading the physics, 1.5 MB\u2026')] : shown ? [el('span', `Shown ${shown}`)] : [])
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
  try { const h = shortLink(); if (h) { own_ = asking = h; history.replaceState(null, '', h); address5() } else { const r = S.robot; toHash(r, null, Q.supply ? Q.supplyText : '').then(h => { if (S.mode === 'design' && r === S.robot) { own_ = asking = h; history.replaceState(null, '', h) } }) } } catch (e) { console.warn(e) }
}

/** The pages about servos keep the question, so that a way leads back to it. */
function address5() { const h = touched && shortLink(); if (h) for (const a of document.querySelectorAll('a.keep')) a.href = a.href.split('#')[0] + h }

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
  if (asked === me) let_go(leg, total); else { old(false); document.body.classList.remove('moving') }
}

/** While it is dragged the robot follows at once: a new weight in the running physics, a new leg length as fast as the engine can build it. */
function dragged(leg, m) {
  document.body.classList.add('moving')
  const was = Q.leg || size(S.robot), from = A.held ||= {res: A.res, leg: was}, chart = chartNow()
  Q.total = m; Q.leg = leg; touched = true; fields(); old(true)      // what stands below the chart is about the robot from before
  A.state = {id: Ask.zone(chart, leg, m), alone: Ask.zone(A.chart, leg, m)}
  const p = Ask.between(A.chart, leg), up = v => v > p.bare ? v : null; if (from.res && p) A.res = {...from.res, guess: true, mass: m, load: Math.min(1, p.race > p.bare ? Ask.TRAINED.border * m / p.race : from.res.load * m / from.res.mass * leg / from.leg), max_kg: {holds: up(p.holds), race: up(p.race)}}      // a guess until it is let go
  if (Math.abs(leg - was) < 1e-6 && rest) rest.tune({more: m - S.facts.mass}); else { want = true; build() }
  act(true); paint()
}
function let_go(leg, m) { document.body.classList.remove('moving'); Q.total = m; Q.leg = leg; A.held = null; old(false); touch_() }
/** While the dot moves nothing above it may change its height, or the chart runs away from the finger. */
function old(on) { for (const id of ['copies', 'power', 'helps']) $(id).classList.toggle('old', on); $('answer').style.height = on ? $('answer').style.height || $('answer').offsetHeight + 'px' : '' }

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
  const r = reading(), out = [], use = (text, full, label, q, more) => out.push({text, full, label, ...more, use: () => { glide(q.leg, q.total) }}), c = A.check
  if (starved() || c?.verdict === 'danger' || Ask.depends(r)) {      // other legs or servos would not help: they want amps
    // the same battery with a better regulator, if that is enough, else the battery that we would buy
    const servo = servoOf(Q.servo.ref), holds = t => { const s = t && t !== Q.supplyText && findSupply(t); return s && /ok|tight/.test(powerCheck(s, servo, Q.count || S.facts.joints, A.quick).verdict) ? s : null }
    let from = c, text = Ask.better(c, Q.supplyText, findSupply), sup = holds(text)
    if (!sup) { const weak = feedCheck(S.facts, findSupply('4 AA')), buy = weak && Ask.shopping(weak, findSupply); if (buy && holds(buy.text)) { from = weak; text = buy.text; sup = findSupply(text) } }
    const list = from.fix || [], at = Math.max(0, list.findIndex(x => /gives [\d.]+ V and [\d.]+ A/.test(x)))
    for (const [i, full] of list.slice(0, Math.max(2, at + 1)).entries()) { const go = i === at && sup; if (go || c.verdict === 'danger' && !i) out.push({text: go ? cap(Ask.supplyName(sup)) + ' would do.' : Ask.parts(full)[0], full, ...go && {label: 'Try it', strong: true, use: () => feed(text)}}) }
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
      use(r.out ? `Feet ${Ask.cm(l)} out: ${better}.` : `Legs of ${Ask.cm(l)}: ${better}.`, r.out ? `Feet ${Ask.cm(l)} out instead of ${Ask.cm(r.at)}: ${better}. It costs nothing: the legs stay, only their angles change.` : `Legs of ${Ask.cm(l)} instead of ${Ask.cm(r.at)}: ${better}.`, `Use ${Ask.cm(l)}`, {leg: l, total: Q.total}, r.out && {strong: true})
      break
    }
    const lim = r.max?.race || r.id === 'sinks' && r.max?.holds
    if (lim && lim < r.mass) { const m = Math.floor(lim * 20) / 20; if (m > A.bare) use(...[`${Ask.exact(m)} in all: `, `${Ask.exact(m)} in all instead of ${Ask.exact(r.mass)}: `].map(t => t + (r.max.race ? 'walking is worth a try.' : 'it stands.')), `Use ${Ask.exact(m)}`, {total: m, leg: Q.leg}) }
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
  A.tips = out; if (here()) paintTips()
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
  input.addEventListener('focus', () => { dirty = false; input.select() }); input.addEventListener('click', () => { if (list.hidden) { dirty = false; input.select(); show() } })      // the list opens for whoever asks: a click, a letter, an arrow
  input.addEventListener('input', () => { dirty = true; show() })
  input.addEventListener('blur', () => { shut(); if (dirty) take(null) })
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) show(); if (items.length) mark((at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + items.length) % items.length) }
    else if (e.key === 'Enter') { e.preventDefault(); take(at >= 0 ? items[at] : null) } else if (e.key === 'Escape') { if (!list.hidden) { e.stopPropagation(); dirty = false; shut(); fields() } }
  })
}
pickField($('servo'), $('servoList'), text => {
  const all = () => Object.keys(SERVOS).sort((a, b) => popular(b) - popular(a) || moves(SERVOS[a]) - moves(SERVOS[b])).map(n => ({label: n, note: `${(moves(SERVOS[n]) / .0980665).toFixed(1)} kg cm`, value: {name: n, ref: n}}))
  if (!text.trim()) return all()
  try { return Ask.servosFor(text).map(h => ({label: h.name, note: h.why === 'number' ? 'just this number' : h.why === 'test' ? 'your test' : `${(moves(servoOf(h.servo)) / .0980665).toFixed(1)} kg cm`, value: Ask.pickHit(h)})) } catch { return [] }
}, (v, text) => {
  if (!v && !text.trim()) { $('servo').value = Q.servo.name; $('servo').setAttribute('aria-invalid', false); fields(); return }
  try { const s = v || Ask.takeServo(text); servoOf(s.ref); Object.assign(Q, {servo: {name: s.name, ref: s.ref, also: v ? '' : Ask.mixed(text, s.name)}, own: true, strength: 1}); rebase(); $('servo').value = s.name; $('servo').setAttribute('aria-invalid', false); touch_() }
  catch (e) { $('servo').setAttribute('aria-invalid', true); $('servoKg').textContent = '\u00a0'; strange(text) }
})
const SUPPLIES = [['4 AA', '6 V'], ['4 AA NiMH', 'rechargeable'], ['6 V 5 cell NiMH 2000 mAh', ''], ['two 18650', '7.4 V'], ['2S LiPo 2200 mAh 25C', '7.4 V'], ['2S LiPo 2200 mAh 25C through a 10 A buck', ''], ['9 V block', ''], ['USB power bank', ''], ['5 V 3 A adapter', ''], ['5 V 10 A adapter', ''], ['5 V pin of the Arduino', '']]
pickField($('supply'), $('supplyList'), text => [...Q.supplyText ? [{label: 'I do not know yet', note: '', value: ''}] : [], ...SUPPLIES.filter(([t]) => !text.trim() || t.toLowerCase().includes(text.trim().toLowerCase())).map(([t, n]) => ({label: t, note: n, value: t}))], (v, text) => {
  feed((v ?? text).trim().slice(0, 120))
})
const between = () => { if (!Q.supply) return; const k = $('between').value, a = typedNumber('regAmps'), was = Q.supply.between || {}; Q.supply = {...Q.supply, between: k === 'buck' ? {...was, kind: /^(buck|bec|boost)$/.test(was.kind) ? was.kind : 'buck', volts: was.volts ?? null, amps: a, count: was.count || 1} : {kind: k, volts: null, amps: null, count: 1}}; Q.supplyText = Q.supplyText.replace(/,? (through|via|with) (a|an|the) .*$|,? straight.*$/i, '') + (k === 'buck' ? ` through a ${a ? a + ' A ' : ''}buck` : k === 'arduino' ? ' through the Arduino' : ''); $('supply').value = Q.supplyText; Q.supply = readSupply(Q.supplyText) || Q.supply; fields(); touch_() }
$('between').onchange = between; $('regAmps').onchange = between

for (const [id, key, read] of [['total', 'total', Ask.readKg], ['leg', 'leg', Ask.readLeg]]) {
  const take = () => {
    const v = read($(id).value), bad = Number.isNaN(v) || key === 'leg' && v && (v < .01 || v > 1.2) || key === 'total' && v > 40
    $(id).setAttribute('aria-invalid', bad); $('sizeSays').textContent = bad ? key === 'leg' ? `${sprawls(S.base) ? 'From a foot to the servo that lifts its leg' : 'Upper plus lower leg'}: a number in cm, 1 to 120.` : 'Total weight: a number in kg, at most 40. "900 g" and "2 lb" work too.' : ''
    if (bad || v === Q[key] || !Q[key] && Q.body.ours && Math.abs(v - (key === 'leg' ? size(S.robot) : S.facts.mass)) < .0006) return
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
{ const n = $('count'), take = () => { const v = n.valueAsNumber; if (Number.isInteger(v) && v > 0 && v <= 60 && v !== (Q.count || S.facts.joints)) { Q.count = v === S.facts.joints ? null : v; touch_() } else n.value = Q.count || S.facts.joints }; n.onchange = take; n.onkeydown = e => { if (e.key === 'Enter') n.blur() } }
$('size').oninput = e => { S.p.size = +e.target.value; touch_() }
$('color').oninput = e => { S.p.color = e.target.value; touch_() }
$('name').onchange = e => { S.p.name = e.target.value.trim() || neutral(S.base).name; e.target.value = S.p.name; touch_() }

// ---- built it, and it ...

$('symptoms').append(...SYMPTOMS.map(({id, label}, i) => { const b = button(label, () => { const on = Q.symptom !== id; Q.symptom = on ? id : null; Q.built = on; Q.told = {}; stageOf(); paintCauses() }); b.setAttribute('role', 'radio'); b.dataset.id = id; return b }))      // a second press takes it back
function stageOf() { [...$('symptoms').children].forEach((b, i) => { const on = b.dataset.id === Q.symptom; b.setAttribute('aria-checked', on); b.tabIndex = on || !Q.symptom && !i ? 0 : -1 }) }

// ---- what is it?

const pictures = new Map(), ALIKE = {dog8: 'robot-dog', hexapod12: 'hexapod18', spotmicro: 'robot-dog', spider12: 'spider'}      // pale, until the engine is there and can draw the right one
function zoo() {
  const all = [...bodies.filter(b => b.yours), ...bodies.filter(b => b.first && (b.id !== 'dog12' || b === Q.body)), ...bodies.filter(b => b.preset), ...bodies.filter(b => !b.first && !b.preset && !b.yours)], had = $('zoo').contains(document.activeElement)
  const tile = b => { const t = el('button'), c = document.createElement('canvas'), on = b === Q.body, what = `${countServos(b.robot)} servos`; t.type = 'button'; t.dataset.name = b.id; t.setAttribute('role', 'radio'); t.setAttribute('aria-checked', on); t.tabIndex = on ? 0 : -1; c.width = 300; c.height = 180; t.append(c, el('span', b.name), el('small', what)); t.setAttribute('aria-label', `${b.name}${b.legs ? `, ${b.legs} legs` : ''}, ${what}${b.preset ? ', a published robot' : ''}`); t.onclick = () => { touched = true; pickBody(b); $('zoo').querySelector('[aria-checked=true]')?.focus({preventScroll: true}) }; const own = pictures.get(b.id), pic = own || pictures.get(ALIKE[b.id]); if (pic) c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height); c.classList.toggle('guess', !own); return t }
  $('zoo').replaceChildren(...all.map(tile))
  if (had) $('zoo').querySelector('[aria-checked=true]')?.focus({preventScroll: true})
}
/** Arrow keys move inside a radio group, as everywhere else. */
for (const id of ['zoo', 'legs', 'symptoms']) $(id).addEventListener('keydown', arrows)
$('strong').addEventListener('keydown', arrows)
function arrows(e) {
  const d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key], b = e.target.closest('[role=radio]'), all = b ? [...b.parentElement.querySelectorAll('[role=radio]')] : [], i = all.indexOf(b)
  if (!d || i < 0) return
  e.preventDefault(); const to = all[(i + d + all.length) % all.length], box = b.parentElement; to.focus(); to.click(); if (!to.isConnected) box.querySelector('[aria-checked=true]')?.focus()
}

/** A small picture from the same renderer: drawn on the big canvas, and cut out where something is, so that it fills its place whatever shape the canvas has. far: distance in
    sizes of what is drawn, enough to have all of it in the picture. */
function snapshot(out, view, size, far, cam) {
  const cv = $('gl'), keep = {...scene.cam}, shape = cv.clientHeight / cv.clientWidth
  if (!cv.clientWidth) return
  Object.assign(scene.cam, {zoom: 1, ...cam}); scene.draw({...view, far: far * size * Math.max(1, 1.6 * shape)}); Object.assign(scene.cam, keep); const W = cv.width, H = cv.height
  const probe = document.createElement('canvas'), n = probe.width = 240, m = probe.height = Math.max(1, Math.round(n * H / W)), c = probe.getContext('2d', {willReadFrequently: true}); c.drawImage(cv, 0, 0, W, H, 0, 0, n, m)
  const px = c.getImageData(0, 0, n, m).data; let x0 = n, x1 = -1, y0 = m, y1 = -1
  for (let i = 3, k = 0; i < px.length; i += 4, k++) if (px[i] > 40) { const x = k % n, y = k / n | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  if (x1 < 0) return
  const s = W / n, k = 1.12 * Math.max((x1 - x0 + 1) * s / out.width, (y1 - y0 + 1) * s / out.height), w = out.width * k, h = out.height * k
  out.getContext('2d').drawImage(cv, (x0 + x1 + 1) / 2 * s - w / 2, (y0 + y1 + 1) / 2 * s - h / 2, w, h, 0, 0, out.width, out.height); paintNow()
}
/** A body as a picture of its own. */
function likeness(id, f, w = 900, h = 540) { const b = bodies.find(b => b.id === id), c = document.createElement('canvas'); c.width = w; c.height = h; snapshot(c, standing(dress(f, {robot: b.ours ? S.base : b.robot, plain: !b.yours}), f).frame(0), f.size, 3.3, b.ours ? {az: HERO.wide.az, el: HERO.wide.el} : {az: -.95, el: .3}); return c }
/** The bodies, each drawn once. */
function portrait(id, f) {
  const c = likeness(id, f); pictures.set(id, c)
  const t = $('zoo').querySelector(`[data-name="${id}"] canvas`); if (t) { t.width = 300; t.classList.remove('guess'); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height) }
}
/** The example race as a small still on its button: the same dog on three servos. */
async function stillRace() {
  if (stillRace.done) return; stillRace.done = true
  const robot = robotOf('MG996R'), f = sketch(robot, 1), apart = 2 * reach(f) + .8 * f.size; await Promise.all([bring('MG996R'), document.fonts?.ready])
  const actors = [0, 1, 2].map(i => { const parts = dress(f, {robot, lane: COLORS[i]}); return {parts, M: standing(parts, f).frame(0).actors[0].M.map(m => { const q = m.slice(); q[12] += .7 * f.size * i; q[13] += apart * (i - 1); return q })} })
  snapshot($('seeSample').querySelector('canvas'), {actors, aim: [.6 * f.size, 0, .5 * f.height]}, f.size, 5.2, {az: -1, el: .4})
}
/** The small pictures of the bodies, when somebody opens the list. Those without stored facts can only be drawn once the engine is there. */
async function portraits() {
  if (portraits.done) return; portraits.done = true; await presets
  await bring('DS3235'); portrait(OURS.id, sketch(OURS.robot, 1)); for (const b of bodies) if (b.like && !pictures.has(b.id)) portrait(b.id, START[b.like].facts)
  zoo()
  await physics()
  for (const b of bodies) if (!pictures.has(b.id)) try { portrait(b.id, await engine.build(planted(b.robot))); await new Promise(requestAnimationFrame) } catch (e) { console.warn(b.id, e) }
}
$('others').addEventListener('toggle', () => { if ($('others').open) portraits().catch(e => { portraits.done = false; console.warn(e) }) })

// ------------------------------------------------------------------ JSON

let before = null, typed = 0
$('edit').onclick = () => { before = S.robot; asked++; $('code').value = pretty(S.robot); mode('json'); here_('json'); display(); tryCode() }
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

/** Its name in a title: "spider12" is the name of a file, the robot is a spider. */
const called = () => Q.body.yours ? S.sent ? 'This robot' : fits(S.robot) ? 'Your dog' : cap(String(S.robot.name || 'robot')) : Q.body.preset ? Q.body.name : 'Your ' + Q.body.noun
let latest = null, enough = false, testing = false
async function teach({longer = false} = {}) {
  const start = longer && S.gait ? S.gait : undefined
  leave()
  const me = job = new AbortController()
  latest = null; enough = testing = false; look('learn'); mode('learn')
  $('learnTitle').textContent = `${called()} is learning`; $('learnLead').textContent = engine?.mj ? 'It starts with no idea how to walk.' : 'Loading the physics, 1.5 MB…'
  $('lWalks').textContent = '0'; bar(0); $('enough').hidden = true; $('stop').hidden = $('stop').disabled = false; here_('learn')
  view = standing(parts, S.facts)
  try {
    await physics()
    if (!S.facts.live) S.robot = await make()      // somebody was faster than the first answer
    const facts = await engine.build(S.robot)
    if (me.signal.aborted) throw me.signal.reason
    S.facts = facts; setParts(facts)
    view = show = heats(engine.mj, scene, parts, facts, facts.live, 5)
    $('learnLead').textContent = start ? 'It goes on from what it knows.' : phone ? 'It starts with no idea how to walk. A few minutes, please.' : 'It starts with no idea how to walk.'
    const n = budget(facts) * (longer ? 2 : 1), t0 = performance.now()
    let out
    try { out = await engine.practise(S.robot, {budget: n, once: true, seed: S.seed, start, signal: me.signal, onProgress: p => { if (job === me) progress(p) }}) } catch (e) {
      if (!enough || job !== me) throw e
      const gait = {...latest.bestGait, mode: 'free', evals: latest.walks, seconds: latest.seconds}
      const signal = (job = new AbortController()).signal
      out = {gait, result: await engine.exam(S.robot, gait, {spare: false, signal, onProgress: progress})}
      if (signal.aborted) throw signal.reason
    }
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
for (const b of document.querySelectorAll('.teach')) b.onclick = () => teach()
$('stop').onclick = () => { const j = job; $('stop').disabled = true; j?.abort(new DOMException('stopped', 'AbortError')) }
$('enough').onclick = () => { enough = true; $('enough').hidden = true; job?.abort(new DOMException('enough', 'AbortError')) }

const bar = share => { $('track').firstElementChild.style.width = 100 * share + '%'; $('track').setAttribute('aria-valuenow', Math.round(100 * share)) }
function progress(p) {
  if (p.phase === 'exam') {
    if (!testing) { testing = true; $('learnLead').textContent = 'Now the exam, in worlds it has never seen.'; $('enough').hidden = true; $('stop').hidden = false; if (show && latest) begin() }
    bar(p.done); return
  }
  latest = p
  if (p.round > 1) $('learnLead').textContent = p.round === 2 ? 'It has found some ways to walk.' : 'Now it trains the best one.'
  $('lWalks').textContent = p.walks.toLocaleString('en'); bar(Math.min(1, p.walks / p.budget)); $('stop').hidden = p.round > 2; $('enough').hidden = p.round < 3
  if (!show.running) begin()
}
/** The next heat: the best walk in the middle, then good and bad ones from the same round. */
function begin() {
  if (testing) { show.start(TESTS({...latest.bestGait}, S.facts.height)); tags(TESTS().map(t => t.name)); $('caption').replaceChildren(); return }
  const s = latest.sample, k = show.places, pick = s.length <= k ? s : [s[0], ...Array.from({length: k - 1}, (_, i) => s[1 + Math.round(i * (s.length - 2) / (k - 2))])]
  show.start(pick); tags([])
  $('caption').replaceChildren(el('span', 'The one in color did best.'))
}
function heat({run}) {
  if (show.time > (testing ? 4.2 : 3.4) && !(testing && S.gait)) begin()
  const t = $('tags').children
  for (let i = 0; i < t.length; i++) { const M = run[i].M[1], [x, y, d] = scene.onto([M[12] - .62 * S.facts.size, M[13], S.facts.height * .7]); t[i].style.left = x + 'px'; t[i].style.top = y + 'px'; t[i].classList.toggle('fell', !!run[i].down); t[i].hidden = d < 0 }
}
const tags = names => $('tags').replaceChildren(...names.map(n => el('span', n)))

// ------------------------------------------------------------------ driving

let sayT = 0, steering = false
const hands = controls(() => drive)
const say = (s, ms = 3500) => { const e = $('say'); e.textContent = s; e.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('on'), ms) }
const ui = {
  say, learning: () => steering,
  meters({speed: v, way, amps, peak, load, servo}) { $('mSpeed').textContent = v.toFixed(2) + ' m/s'; $('mWay').textContent = way.toFixed(2) + ' m'; if (amps !== null) $('mAmps').textContent = amps.toFixed(1) + ' A'; $('mLoad').textContent = pct(load); $('mLoadBox').classList.toggle('hot', load > .36) },
  pad: o => hands.pad(o),
}
/** S.gait takes the stage. finish: also find the spare weight and teach it to steer, while it already walks. */
async function ride({finish = false, exam = false} = {}) {
  try {
    if (!engine?.mj) say('Loading the physics engine, 1.5 MB…', 60000)
    await physics()
    const facts = await engine.build(S.robot), live = await engine.live(S.robot, S.gait)
    leave()
    S.facts = facts; setParts(facts); S.quick = await engine.quickPower(S.robot).catch(() => null)
    mode('result'); look('result'); if (S.gait) address()
    drive = createDrive(engine.mj, scene, live, {parts, nb: facts.bodies.xpos.length / 3, size: facts.size, feet: facts.feet}, ui, {cruise: !still})
    for (const k of ['weight', 'grip', 'motor']) { $(k).value = {weight: 0, grip: 1, motor: 100}[k]; tune(k) }
    $('mAmpsBox').hidden = !live.amps
  } catch (e) { say(e.name === 'Problem' ? cap(e.message) : offline(e), 7000); return }
  steering = finish; hint(); verdict()
  if (!finish && !exam) return
  const me = job = new AbortController(), {signal} = me
  try {
    if (exam) {
      const r = await engine.exam(S.robot, S.gait, {signal}), d = S.gait.drive
      if (d) { const {waves, ...can} = d; r.steering = {...can, ...await engine.ride(S.robot, S.gait, {signal})} }
      if (job !== me) return
      S.result = r
    } else {
      const o = await engine.finish(S.robot, S.gait, S.result, {signal, onProgress: p => { if (job === me) $('steerSays').textContent = `It still learns to turn: ${Math.round(100 * p.done)}%` }})
      if (job !== me) return
      S.gait = o.gait; S.result = o.result; steering = false
      if (o.gait.drive) { drive?.learned(o.gait); if (drive && o.result.steering && (o.gait.drive.back || o.gait.drive.turn || o.gait.drive.side)) say(!o.gait.drive.turn ? 'It has learned more moves. It cannot turn yet.' : touch ? 'It can steer now. Hold an arrow.' : 'It can steer now. Use the arrow keys.', 4500) }
    }
    job = null; steering = false; verdict(); hint(); address()
  } catch (e) { if (job === me) { steering = false; job = null; if (e.name !== 'AbortError') console.warn(e); verdict(); hint() } }
}
function hint() { $('steerSays').hidden = !steering; if (steering) $('steerSays').textContent = 'It still learns to turn.' }
function tune(k) { const t = drive.tune(k, +$(k).value), o = $('o' + cap(k)); o.textContent = t; $(k).setAttribute('aria-valuetext', t) }
for (const k of ['weight', 'grip', 'motor']) { $(k).oninput = () => drive && tune(k); $(k).onpointerup = e => e.target.blur() }
$('more').onclick = () => $('more').setAttribute('aria-expanded', document.body.classList.toggle('tune'))

addEventListener('keydown', e => { if (e.key === 'Escape' && job && /^(learn|race)$/.test(S.mode)) $(S.mode === 'learn' ? 'stop' : 'raceStop').click() })
function strip() {                            // which foot stood on the ground during the last 1.6 s
  const F = S.facts.feet, c = $('feet').querySelector('canvas'), x = c.getContext('2d'), w = c.width, pad = 104
  $('feet').hidden = !F.length
  if (!F.length || !c.offsetWidth) return
  const h = F.length * 30 + 2; if (c.height !== h) { c.height = h; c.style.height = h / 2 + 'px' }
  x.clearRect(0, 0, w, h); x.font = '500 21px "Instrument Sans",system-ui'
  F.forEach((f, k) => { x.fillStyle = '#585b60'; x.fillText(f.name.slice(0, 11), 0, k * 30 + 21); x.fillStyle = 'rgba(21,23,26,.08)'; x.fillRect(pad, k * 30 + 5, w - pad, 20); x.fillStyle = '#15171a'; for (let i = 0; i < 80; i++) if (drive.foot(k, i)) x.fillRect(pad + i / 80 * (w - pad), k * 30 + 5, (w - pad) / 80 + 1, 20) })
}

// ------------------------------------------------------------------ which servos do I need

/** The race: who runs, what they did, and what was asked for. entries stay until the robot or its load changes. */
const T = {example: false, servos: [], list: null, all: false, chosen: false, mine: null, holds: {}, entries: null, extra: 0, need: 1, asked: false, track: null, live: [], sent: false, back: null, of: null, order: 0, shown: false}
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
  if (!engine?.mj) { $('hold').firstElementChild.textContent = 'Can these servos hold it?'; return }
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
const joint = (name, share) => `${jointName(name)}: ${share < 1 ? pct(share) + '' : 'too weak'}`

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
    label()
  }
  if (id === 'drops' && phase === 2 && doing.t > STAND + 1.8 && !doing.late) { doing.late = true; if (!rest.sunk) rest.fail(false) }      // near the limit: show what the exam found
}
/** A ring around the servo that works too hard. What it means stands under the robot. */
function label() {
  if (!A.state || !A.res) return              // no answer: nothing to mark
  const down = A.state.id === 'sinks' || A.state.id === 'drops', r = A.res
  rest.ok = !down; rest.weak = !starved() && (down || r.load > HOT) ? r.joint : null
}
const LOADS = [{to: 36, cls: 'good', name: 'fine'}, {to: 50, cls: 'mid', name: 'warm'}, {to: 100, cls: 'poor', name: 'too hot'}], dials = {load: createGauge($('gLoad'), 'Strength used just to stand'), volts: createGauge($('gVolts'), 'Servo volts')}
/** The two scales: strength under the cheap copies, volts under the battery. */
function gauges() {
  const c = A.check, r = A.res, st = A.state; $('gLoad').hidden = !r || !st; $('gVolts').hidden = !r || !st || !c
  if (!r || !st) return
  const load = st.id === 'sinks' ? 1 : r.load
  dials.load.set({max: 100, zones: LOADS, to: 100 * load, text: st.id === 'sinks' ? 'over 100%' : load < .05 ? 'under 5%' : pct(load), cls: load > .5 ? 'sinks' : load > HOT ? 'doubtful' : 'race'})
  const servo = c && safeServo(); if (!servo) return
  const most = voltsLimit(servo).volts, least = servo.volts < .95 * most ? servo.volts : .85 * servo.volts, u = c.verdict === 'danger' ? null : c.walk, b = Q.supply.between, set = b.volts || Ask.bestVolts(servo, {volts: most}), idle = /^(buck|bec|boost)$/.test(b.kind) ? [set, set] : Q.supply.source.volts      // what can burn does so at rest, what is too weak falls while it walks
  const [from, to] = u ? u.shuts_down ? [0, 0] : u.range.volts : idle, V = v => +v.toFixed(1), top = Math.max(1.36 * most, 1.08 * idle[1])
  dials.volts.set({title: u ? 'Volts while it walks' : 'Volts', max: top, zones: [{to: least, cls: 'poor', name: 'too few'}, {to: most, cls: 'good', name: `${V(least)} to ${V(most)} V`}, {to: top, cls: 'poor', name: 'can burn'}], from: Math.min(from, to - .03 * top), to, mid: u ? u.volts_at_servo : (from + to) / 2,
    text: u ? u.shuts_down ? 'gives up' : Ask.volts(u) : `${V(idle[0]) === V(idle[1]) ? '' : V(idle[0]) + ' to '}${V(idle[1])} V`, cls: u && (u.shuts_down || u.strength < .7) || to > 1.03 * most ? 'sinks' : u && u.strength < .85 ? 'doubtful' : 'race'})
}
/** Every frame of the standing robot: what it does next, the label of the weakest joint, the dimensions. */
function restFrame(dt) {
  if (doing.rest === rest && S.mode === 'design') moment_(dt)
  $('lead').toggleAttribute('hidden', !rest.weak)
  const t = $('tags').firstElementChild, [line, ring] = $('lead').children, [x, y] = rest.weak ? scene.onto(rest.spot(rest.weak)) : []
  if (rest.weak) { ring.setAttribute('cx', x); ring.setAttribute('cy', y); $('lead').classList.toggle('bad', !rest.ok); if (!t) line.setAttribute('d', '') }
  if (rest.weak && t) {                       // the words stand above the robot, a line leads to the joint
    const w = $('view').clientWidth, h = t.offsetWidth / 2 + 8, T0 = rest.trunk, top = scene.onto([T0[12], T0[13], T0[14] + .5 * S.facts.size])[1], x0 = room?.[2] || 0, X = clamp(x, x0 + h, w - h), over = 40, Y = clamp(top, Math.min(over, y - 24), y - 24)
    t.style.left = X + 'px'; t.style.top = Y + 'px'; line.setAttribute('d', `M${clamp(x, X - h + 14, X + h - 14)} ${Y}L${x} ${y - 7}`)
  }
  dims()
  if (rest.ok && !rest.busy && rest.bent > .7 && !rest.helped) { rest.helped = true; rest.lift() }      // these servos hold it, but it cannot get up alone: a hand helps, once
}
/** Leg length, or how far out a foot stands, and the weight, drawn on the robot as on a technical drawing: so everybody sees what is meant by them. */
function dims() {
  const L = $('dimLeg'), M = $('dimMass'), on = S.mode === 'design' && !!rest; L.toggleAttribute('hidden', !on); M.toggleAttribute('hidden', !on)
  if (!on) return
  const f = S.facts, small = innerWidth < 761, xy = p => scene.onto(p), out = sprawls(S.robot), R = v => v.toFixed(1)
  // among the longest legs on this side of the robot one with nothing behind its outer side: there it is measured
  const legs = f.feet.map((_, i) => rest.leg(i)).map(p => out || p.length < 4 || Q.body.id === 'sesame' ? p : p.slice(1)), long = legs.map(p => out ? Math.hypot(p.at(-1)[0] - p[1][0], p.at(-1)[1] - p[1][1]) : p.slice(1).reduce((s, q, i) => s + Math.hypot(...q.map((v, k) => v - p[i][k])), 0)), most = Math.max(...long), mid = xy(rest.middle)[0]
  L.toggleAttribute('hidden', !(most > 0))
  if (!dims.leg || dims.of !== rest || performance.now() - dims.t > 900) { const all = legs.map((p, i) => { const [x, , far] = xy(p.at(-1)); return {i, x, out: Math.abs(x - mid), far} }), half = all.reduce((s, o) => s + o.far, 0) / all.length, near = all.filter(o => o.far <= half && long[o.i] > .96 * most); for (const o of near) o.behind = all.filter(q => (q.x - o.x) * (o.x - mid) > 0).length; dims.leg = (near.sort((a, b) => a.behind - b.behind || b.out - a.out)[0] || all[0]).i; dims.of = rest; dims.t = performance.now() }
  const leg = legs[dims.leg], P = leg.map(xy), side = P.at(-1)[0] < mid ? -1 : 1, text = Ask.cm(Q.leg || size(S.robot))
  if (out) {                                  // on the floor, from below the servo that lifts the leg to the foot
    const [x, y] = leg[1], [a, b] = [[x, y, 0], [...leg.at(-1).slice(0, 2), 0]].map(xy), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l * 6, -(b[0] - a[0]) / l * 6], tick = p => `M${R(p[0] - n[0])} ${R(p[1] - n[1])}L${R(p[0] + n[0])} ${R(p[1] + n[1])}`
    L.firstChild.setAttribute('d', `M${P[1].slice(0, 2).map(R).join(' ')}L${R(a[0])} ${R(a[1])}L${R(b[0])} ${R(b[1])}${tick(a)}${tick(b)}`)
    L.lastChild.setAttribute('text-anchor', side < 0 ? 'end' : 'start'); L.lastChild.setAttribute('x', R(clamp(b[0] + 10 * side, 74, $('view').clientWidth - 74))); L.lastChild.setAttribute('y', R(b[1] + 20))
  } else {
    const d = (small ? 13 : 19) + (skin(S.robot) ? .034 * (shot?.S || 0) / (shot?.dist || 1) : 0), N = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; return n[0] * side < 0 ? n.map(v => -v) : n }), O = P.map((p, i) => [p[0] + d * N[i][0], p[1] + d * N[i][1]]), at = O.slice(1, -1).reduce((a, b) => b[0] * side > a[0] * side ? b : a, O.length > 2 ? O[1] : O[0])
    L.firstChild.setAttribute('d', 'M' + O.map(p => p.map(R).join(' ')).join('L') + [0, P.length - 1].map(i => `M${R(P[i][0] + 5 * N[i][0])} ${R(P[i][1] + 5 * N[i][1])}L${R(P[i][0] + (d + 5) * N[i][0])} ${R(P[i][1] + (d + 5) * N[i][1])}`).join(''))
    L.lastChild.setAttribute('text-anchor', side < 0 ? 'end' : 'start'); L.lastChild.setAttribute('x', R(clamp(at[0] + 9 * side, 74, $('view').clientWidth - 74))); L.lastChild.setAttribute('y', R(at[1] + 7))
  }
  if (L.lastChild.textContent !== text) L.lastChild.textContent = text
  // the weight: a mark on its back, over the middle of mass
  const k = rest.trunk, m = rest.middle, [dx, dy] = [m[0] - k[12], m[1] - k[13]], z = deck(S.robot)[2] + (fits(S.robot) ? .002 : 0), on_ = [k[0] * dx + k[1] * dy, k[4] * dx + k[5] * dy], [cx, cy] = xy([0, 1, 2].map(i => k[i] * on_[0] + k[4 + i] * on_[1] + k[8 + i] * z + k[12 + i])), top = z + (cargo.high || 0), lx = cx - (small ? 34 : 60), ly = Math.max(xy([0, 1, 2].map(i => k[i] * on_[0] + k[4 + i] * on_[1] + k[8 + i] * top + k[12 + i]))[1] - (small ? 30 : 62), small ? 24 : 34)
  M.children[0].setAttribute('d', `M${R(cx - 5)} ${R(cy - 6)}L${R(lx + 12)} ${R(ly)}H${R(lx - 2)}`); M.children[1].setAttribute('transform', `translate(${R(cx)} ${R(cy)})`)
  const T = M.lastChild; T.setAttribute('x', R(lx - 6)); T.setAttribute('y', R(ly + 7)); T.setAttribute('text-anchor', 'end'); T.textContent = `${Ask.exact(held() && Q.total ? Q.total : f.mass)}`
}
/** What it weighs more than the robot as it comes, as a plate of steel on its back, as large as such a plate is: one sees what the servos have to carry. */
function cargo() {
  const own = trunks.get(S.base), more = own === undefined ? 0 : S.facts.weights.trunk - own + (held() && Q.total ? Q.total - S.facts.mass : 0); cargo.high = 0
  if (!(more > .04) || !rest) return []
  const r = Math.cbrt(more / 7850 / Math.PI / .3), h = .3 * r, [x, y, z] = deck(S.robot); cargo.high = h
  return [{mesh: PLATE(), pal: painted([.33, .345, .37], 0, false, .34), M: mul(rest.trunk, new Float32Array([r, 0, 0, 0, 0, r, 0, 0, 0, 0, h, 0, x, y, z + .002, 1]))}]
}
const trunks = new Map(), PLATE = () => scene.vao(turned([[0, 0, 0, -1], [.96, 0, 0, -1], [1, .1, .8, -.6], [1, .9, .8, .6], [.96, 1, 0, 1], [.8, 1, 0, 1], [.78, .86, 0, 1], [.4, .86, 0, 1], [.38, 1, 0, 1], [.16, 1, 0, 1], [.14, .7, 0, 1], [0, .7, 0, 1]], 48), 'plate')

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
  $('servos').replaceChildren(...all().sort((a, b) => servoData(a).torque - servoData(b).torque).map(s => {
    const n = servoName(s), d = servoData(s), l = el('label'), box = document.createElement('input'), bar = el('span', undefined, 'bar'), t = el('span', n), h = T.holds[n]
    box.type = 'checkbox'; box.checked = on.has(n); box.disabled = !!job || (on.has(n) ? on.size < 2 : on.size >= MAX_LANES); l.dataset.name = n
    t.append(el('small', `${kgcm(d).toFixed(1)} kg cm, ${Math.round(d.mass * 1000)} g${d.bus ? ', bus servo' : ''}`)); bar.append(el('i')); l.append(box, t, bar, el('em', h ? h.ok ? pct(h.share) : h.cooks ? 'too hot' : 'too weak' : ''))
    if (h) gauge(bar, h)
    box.onchange = () => { T.chosen = true; T.servos = all().filter(x => servoName(x) === n ? box.checked : on.has(servoName(x))).sort((a, b) => servoData(a).torque - servoData(b).torque); outdated(); picker(); $('servos').querySelector(`[data-name="${CSS.escape(n)}"] input`)?.focus() }
    return l
  }))
  $('allServos').hidden = T.all; $('allServos').textContent = `All ${Object.keys(SERVOS).length} servos`
}
$('allServos').onclick = async () => { T.all = true; picker(); await holdAll().catch(e => { if (e.name !== 'AbortError') console.warn(e) }); picker() }

/** Columns are racers, rows are questions: it fits a phone that way. The rows that few people need open with a button. */
function table() {
  const box = $('lanes'), t = el('table'), head = el('tr'), E = T.entries && T.shown ? T.entries : null, J = E?.map(e => judged(e, T.need)), best = E ? answer(what(), E, T.need).pick : -1
  head.append(el('td'))
  T.servos.forEach((s, i) => { const h = el('th', undefined, i === best ? 'best' : ''), d = el('i'); h.scope = 'col'; d.style.background = COLORS[i]; h.append(d, servoName(s)); head.append(h) })
  t.append(head)
  const row = (label, f, more, fine) => { const r = el('tr', undefined, fine ? 'fine' : ''), h = el('th', label); h.scope = 'row'; if (more) h.append(el('small', more)); r.append(h); T.servos.forEach((s, i) => { const v = f(servoName(s), i), c = el('td', undefined, i === best ? 'best' : ''); c.append(v ?? ''); r.append(c) }); t.append(r) }
  const mark = (text, cls) => el('span', text, cls), live = i => T.live[i]
  const own_rows = fine => {
    row('Robot weighs', (n, i) => T.lanes?.[i] ? kilo(T.lanes[i].mass) : E ? kilo(E[i].mass) : '\u2026', '', fine)
    row('Holds itself up', n => { const h = T.holds[n]; if (!h) return '\u2026'; const o = el('span'), b = el('span', undefined, 'bar'); b.append(el('i')); gauge(b, h); o.append(h.ok ? pct(h.share) : mark(h.cooks ? 'too hot' : 'no', 'bad'), b); return o }, 'of its strength', fine)
  }
  if (!E) {
    if (job) row('Learning', (n, i) => { const p = live(i); if (T.holds[n]?.ok === false) return mark('too weak', 'bad'); const o = el('span', p?.done >= 1 ? 'ready' : pct(p?.done || 0)), b = el('span', undefined, 'bar ink'), k = el('i'); k.style.width = 100 * (p?.done || 0) + '%'; b.append(k); o.append(b); return o }); else if (T.entries) row('Learning', () => 'done')
    own_rows(!!job)
  } else {
    const m = v => v.toFixed(v < 9.95 ? 2 : 1) + ' m', dash = '\u2013', c = i => !!E[i].gait
    row('In 10 seconds', (n, i) => c(i) ? mark(J[i].mid ? m(Math.max(0, J[i].mid)) : 'falls', J[i].mid < T.need ? 'bad' : '') : dash)
    row('On a bad day', (n, i) => c(i) ? mark(J[i].bad ? m(Math.max(0, J[i].bad)) : 'falls', J[i].bad < T.need ? 'bad' : '') : dash)
    row('Good enough?', (n, i) => mark(J[i].pass ? 'Yes' : cap(J[i].word), J[i].pass ? 'good' : 'bad'))
    own_rows(true)
    row('Hottest servo', (n, i) => c(i) && J[i].hot !== null ? mark(pct(J[i].hot), J[i].hot > HOT ? 'bad' : '') : dash, `at most ${pct(HOT)}`, true)
    row('Current', (n, i) => { const p = E[i].result?.power; return c(i) && p ? p.walking.toFixed(1) + ' A' : dash }, '', true)
    row('Exam', (n, i) => { const k = E[i].result?.problems?.length || 0; return !c(i) ? dash : k ? `${k} problem${k > 1 ? 's' : ''}` : 'passed' }, '', true)
    if (T.weak || E.some(e => e.result?.copies)) row('Cheap copies', (n, i) => { const k = E[i].result?.copies; return k ? mark(`${k.walked} of ${k.worlds}`, k.walked < .9 * k.worlds ? 'bad' : '') : i === best && T.weak ? 'trying\u2026' : dash }, 'with 45 to 60% strength', true)
    row('', (n, i) => { if (!E[i].gait) return ''; const b = el('button', 'Drive'); b.type = 'button'; b.setAttribute('aria-label', `Drive the one with ${n}`); b.onclick = () => driveRacer(i); return b })
  }
  box.replaceChildren(t); $('lanesAll').hidden = !E && !job
}
$('lanesAll').onclick = () => { const on = $('lanes').classList.toggle('all'); $('lanesAll').textContent = on ? 'Fewer numbers' : 'All numbers'; $('lanesAll').setAttribute('aria-expanded', on) }
/** Title, reason, sliders and buttons from T. */
function paintRace() {
  const E = T.shown && T.entries, busy = !!job
  $('raceGo').hidden = $('raceBack').hidden = busy; $('raceStop').hidden = !busy; $('raceLink').hidden = $('raceSays').hidden = !E; if (!E) $('raceUse').hidden = true
  $('raceGo').textContent = !T.entries ? 'Race' : T.example ? 'Race them myself' : 'Race again'; $('raceGo').classList.toggle('go', !T.entries || T.example)
  $('raceTag').hidden = !E || !(T.example || T.sent); $('raceTag').textContent = T.example ? 'An example' : 'Sent to you'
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
  $('raceUse').hidden = a.pick < 0 || T.example; $('raceUse').classList.toggle('go', !T.example); $('raceLink').hidden = T.example; $('raceUse').textContent = `Use ${n}`; $('raceUse').onclick = () => adopt(E[a.pick].servo)
  because()
}
/** Something changed that the finished race does not cover. */
function outdated() {
  T.entries = null; T.shown = T.sent = T.example = false; if (S.mode === 'race') here_('race')
  $('raceTitle').textContent = 'Which servos do I need?'; $('raceTitle').className = ''; $('raceLead').textContent = T.extra ? `With ${kilo(T.extra)} on its back. Press Race to see who still makes it.` : 'Press Race to see who makes it.'
  paintRace(); stage().catch(e => { if (e.name !== 'AbortError') $('raceLead').textContent = e.name === 'Problem' ? cap(e.message) : offline(e) })
}

let staged = 0
/** Put the racers on the track, standing. */
/** What to know about the winner, under its numbers. */
function because() {
  const e = T.entries?.[T.pick], lift = e?.result?.must_lift, near = e ? pulled(T.lanes?.[T.pick]) : null
  const lines = [near && `It walks with its feet ${near[1]} out, not ${near[0]}. Build it like that.`, ...(e?.result?.problems || []).slice(0, 2).map(plain),
    lift?.length && `One servo must lift ${lift.map(x => `${x.grams} g at ${x.arm} cm`).join(' and ')}. Test one first.`]
  $('raceSays').replaceChildren(...lines.filter(Boolean).map(t => el('span', t)))
}
/** On the first page the feet stay where the visitor has them. Where a robot walks the engine may pull them in, and whoever builds it has to know that. -> [as drawn, as it walks] or null */
function pulled(facts, robot = S.robot) {
  const e = sprawls(robot) && facts?.eased, m = measure(robot)
  return e ? [m.out, Math.round(200 * (m.out - e * (m.out + m.all - m.leg))) / 200].map(Ask.cm) : null
}
/** Under the table. */
function raceNote() {
  const most = (T.lanes || []).filter(Boolean).reduce((a, b) => (b.eased || 0) > (a?.eased || 0) ? b : a, null), near = pulled(most)
  $('askSays').textContent = T.entries && T.shown ? '' : near ? `They stand with their feet ${near[1]} out, not ${near[0]}. Build yours like that.` : ''
}
async function stage() {
  const me = ++staged, r = laden(), list = [...T.servos], F = [], own = fits(r); if (own) await bring(own.name)
  for (const s of list) F.push(await engine.build(withServo(r, s)))
  if (me !== staged || S.mode !== 'race') return false
  T.track?.end(); T.lanes = F; running++; $('caption').replaceChildren()
  view = T.track = createRace(engine.mj, scene, F.map((facts, i) => ({facts, color: COLORS[i]})), (facts, lane) => dress(facts, {lane}))
  T.track.need = T.entries ? T.need : 0
  T.track.lanes.forEach((l, i) => { l.lost = T.entries ? !T.entries[i].gait : T.holds[servoName(list[i])]?.ok === false })
  T.track.heat(list.map(() => null)); tags(list.map(servoName)); [...$('tags').children].forEach((t, i) => { t.style.setProperty('--c', COLORS[i]) })
  table(); raceNote(); if (T.shown) because()      // only now it is known how they stand
  return true
}
async function openRace(fresh = false) {
  leave(); mode('race'); look('race'); here_('race'); $('raceTitle').focus({preventScroll: true})
  if (T.of !== S.robot || fresh && T.example) { Object.assign(T, {of: S.robot, example: false, sent: false, extra: 0, entries: null, chosen: false, holds: {}, list: null, all: false, asked: false, need: 1, lanes: null}); T.servos = [] }
  $('raceTitle').textContent = `The ${what()}s are learning`; $('raceTitle').className = ''; $('raceLead').textContent = engine?.mj ? LEARN + 'Then they race.' : 'Loading the physics, 1.5 MB…'; T.shown = !!T.entries; T.live = []
  if (T.entries) { paintRace(); picker() } else { $('lanes').replaceChildren(); $('pick').hidden = true; for (const id of ['raceGo', 'raceStop', 'raceUse', 'raceLink', 'lanesAll', 'raceTag', 'fixes', 'raceSays', 'clock', 'replay']) $(id).hidden = true; $('raceBack').hidden = false }      // nothing empty stands there while it starts
  const ok = await ready(); $('pick').hidden = false
  if (ok) { if (T.entries) { await stage(); run() } else learnRace() }
}
/** The servos that people own, in every size of robot. */
const LEARN = 'Each one learns its own walk. ', OWNED = ['SG90', 'MG90S', 'MG92B', 'MG996R', 'DS3218', 'DS3235']
/** Who races if nobody chose: the robot's own servo and the next ones that people own, only those that can hold it. */
async function field() {
  const own = S.robot.servo && servoData(S.robot.servo) ? S.robot.servo : null, me = own && servoData(own), size = me?.class === '9g' || me?.mass < .03 ? OWNED.slice(0, 3) : OWNED.slice(3), list = [...me?.bus ? [] : size, ...own && !size.includes(servoName(own)) ? [own] : []]
  const fine = h => h && h.ok && !h.cooks, able = async names => { const H = await Promise.all(names.map(n => canStand(withServo(laden(), n)).catch(() => null))); names.forEach((n, i) => { T.holds[servoName(n)] = H[i] || {ok: false, share: 1} }); return names.filter((_, i) => fine(H[i])) }
  let out = await able(list)
  if (out.length < 2) out = [...out, ...(await able(stronger_(out.length ? servoData(out[0]) : me || SERVOS.MG996R, 1.2).filter(n => !list.some(x => servoName(x) === n)).slice(0, 8))).slice(0, 3 - out.length)]
  return out.sort((a, b) => servoData(a).torque - servoData(b).torque)
}
async function ready() {
  try {
    await physics()
    if (!T.chosen && !T.entries && !T.servos.length) T.servos = await field()
    if (T.servos.length < 1) { await choices(); T.servos = pickServos(S.robot.servo && servoData(S.robot.servo) ? S.robot.servo : null, T.holds, T.list) } else if (!await holdAll()) return false
    picker(); return S.mode === 'race'
  } catch (e) { const t = e.name === 'Problem' ? cap(e.message) : offline(e); if (T.shown) $('caption').replaceChildren(el('span', t)); else $('raceLead').textContent = t; return false }      // an answer that stands there stays
}
/** The list for "Change the race": what else could carry this robot. Asked for when somebody opens it. */
async function choices() {
  if (T.list && T.listAt === T.extra) return
  await physics(); const at = T.extra, of = T.of, {servos, below} = await engine.shortlist(laden(), {most: 7}); if (of !== T.of || at !== T.extra) return
  Object.assign(T, {list: [...below ? [below] : [], ...servos], listAt: at}); await holdAll(); picker()
}
$('pick').addEventListener('toggle', () => { if ($('pick').open && S.mode === 'race') choices().catch(e => { if (e.name !== 'AbortError') console.warn(e) }) })

/** All of them learn at the same time, each its own walk; then they race. */
async function learnRace() {
  job?.abort(new DOMException('stopped', 'AbortError'))
  const me = job = new AbortController(), {signal} = me, r = laden(), list = [...T.servos], names = list.map(servoName), t0 = performance.now()
  T.entries = null; T.shown = T.sent = T.example = false; T.live = list.map(() => null); here_('race'); picker(); paintRace()
  $('raceTitle').textContent = `${list.length} ${what()}s are learning`; $('raceTitle').className = ''; $('raceLead').textContent = LEARN + 'Then they race.'
  $('pick').open = false; scrollTo(0, 0)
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
    $('caption').replaceChildren(el('span', w === 'bad' ? 'Half the grip, 15% heavier, weaker motors.' : weak.length && best?.gait ? `${weak.join(' and ')} cannot even stand safely, so ${weak.length > 1 ? 'they try' : 'it tries'} the best walk of the others.` : waits.length && best?.gait ? `${waits.join(' and ')} did not pass the standing test, so ${waits.length > 1 ? 'they stay' : 'it stays'} at the start.` : touch ? 'Tap a robot to drive it.' : 'Click a robot to drive it.'))
    tr.need = T.need; tr.lanes.forEach((l, i) => { l.lost = !E[i].gait }); const over = tr.race(gaits, w)
    if (still) tr.skip()
    await over
  }
  if (!T.shown) { $('raceTitle').textContent = 'They race'; const skip = el('button', 'Skip', 'text'); skip.type = 'button'; skip.onclick = tell; $('raceLead').replaceChildren('Ten seconds. ', skip) }
  await go(world || (best?.gait ? 'good' : 'bad'))      // if nobody can stand, there is nothing to see on a good floor
  if (!here()) return
  if (!T.shown) tell()
  if (world || still || !best?.gait) return
  await pause(3200)                             // the bad world once
  if (here() && tr.mode === 'over') await go(tr.world === 'bad' ? 'good' : 'bad')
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
async function raceAddress() { if (T.example) return; try { const h = await raceToHash({robot: laden(), need: T.need, entries: T.entries}); if (S.mode === 'race' && T.entries) here_('race', h) } catch (e) { console.warn(e) } }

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
    const h = t.offsetWidth / 2 + 6, X0 = clamp(x, h, w - h); let Y = Math.max(y, $('view').clientHeight < 480 ? 88 : 118)
    for (const [X, q, g] of at) if (Math.abs(X - X0) < h + g && Math.abs(q - Y) < 38) Y = q < 160 ? q + 38 : q - 38      // beside the other one, and never out of the picture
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
function adopt(servo) { T.before = null; Object.assign(Q, {servo: {name: servoName(servo), ref: servo}, own: true, strength: 1, ...T.extra && {total: S.facts.mass + T.extra}}); T.of = null; touched = true; home() }
// ---- the way back. Everything that one enters from the question is one step of the history, whatever happens in it: Back of the browser leads to the question again, and from the next page to the walking robot
const written = new Set()                     // links that this page wrote itself: nobody sent them
let asking = '', kept = null                  // the question in the address; and the question itself, while a robot from a link is here
const stash = () => ({S: {robot: S.robot, base: S.base, p: S.p, animal: S.animal, facts: S.facts, seed: S.seed}, Q: {...Q}})
/** The view is `at` now. hash: what the address holds from here on; without one it keeps that of the question. */
function here_(at, hash) {
  if (hash) { written.add(hash); own_ = hash }
  const inside = !!history.state?.at; history[inside || S.opened ? 'replaceState' : 'pushState'](inside || !S.opened ? {at} : null, '', hash || location.pathname + location.search + asking)
}
/** Back to the question, the way of the browser if there is one. */
let going = 0
function home() { if (!history.state?.at) return ask_again(true); leave(); const me = ++going; history.back(); setTimeout(() => { if (me === going) ask_again(true) }, 900) }      // the second half: a browser that did not go back
function ask_again(clean) {
  const was = T.example && T.of === S.robot && T.before || kept; if (was) { Object.assign(S, was.S); Object.assign(Q, was.Q) }      // after the example, or a robot from a link, the question of before is there again
  T.before = kept = null; leave(); Object.assign(S, {sent: false, opened: false}); T.back = null; $('toRace').hidden = true; if (clean) { asking = ''; history.replaceState(null, '', location.pathname + location.search) }
  Object.assign(A, {res: null}); mode('design'); look('design'); knobs(); display(); changed()
  if (Q.body.yours && portraits.done) portrait('own', S.facts)
}
addEventListener('popstate', () => {
  going++
  if (history.state?.at || S.mode === 'design') return      // forward: hashchange opens what the address holds
  if (S.opened && !kept && location.hash) return            // the page was loaded again on the way: hashchange opens the question
  own_ = location.hash; if (S.opened && !kept) { S.opened = false; choose('dog') } else ask_again()
})

$('which').onclick = () => openRace(true)
$('raceGo').onclick = async () => { if (await ready()) learnRace() }
$('raceStop').onclick = () => job?.abort(new DOMException('stopped', 'AbortError'))
$('raceBack').onclick = () => home()
$('toRace').onclick = () => { const b = T.back; leave(); $('toRace').hidden = true; Object.assign(S, b.S); Object.assign(Q, b.Q); T.back = null; openRace() }
$('good').onclick = () => run('good'); $('bad').onclick = () => run('bad'); $('rerun').onclick = () => run(T.track?.world || 'good')
$('need').oninput = e => { T.asked = true; T.need = +e.target.value; paintRace() }
$('need').onchange = () => { if (T.entries && T.shown) raceAddress() }
let sag = 0
$('extra').oninput = e => { T.extra = +e.target.value / 1000; $('oExtra').textContent = T.extra ? '+' + kilo(T.extra) : 'none'; e.target.setAttribute('aria-valuetext', $('oExtra').textContent); holdAll().catch(() => {}); clearTimeout(sag); sag = setTimeout(outdated, 180) }
const typedNumber = id => { const e = $(id), v = e.valueAsNumber; return Number.isFinite(v) && e.checkValidity() ? v : null }
$('liftG').oninput = $('liftCm').oninput = () => { const g = typedNumber('liftG'), c = typedNumber('liftCm'); if (g && c) { $('myTorque').value = +(g * c / 1000).toFixed(2); $('mySays').textContent = `That is ${+(g * c / 1000).toFixed(2)} kg cm.` } }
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
$('raceLink').onclick = async () => copyLink($('raceLink'), await raceToHash({robot: laden(), need: T.need, entries: T.entries}), () => {})
/** A finished race, from a link or the example of this page. The answer needs no physics, so it is there at once; the robots follow. */
async function showRace(got, example) {
  const {robot} = got, entries = got.entries(countServos(robot))      // checked in share.js
  leave()
  Object.assign(T, {of: example ? S.robot : robot, extra: 0, need: got.need, asked: !example, chosen: true, servos: entries.map(e => e.servo), mine: entries.map(e => e.servo).find(s => typeof s === 'object') || null, holds: {}, list: null, all: false, entries, shown: true, sent: !example, example, live: [], lanes: null})
  $('need').max = Math.max(3, Math.ceil(got.need), Math.ceil(1.3 * Math.max(...entries.map(e => typical(e.distances)))))
  const here = () => T.entries === entries && S.mode === 'race'
  view = null
  mode('race'); look('race'); paintRace(); picker(); $('caption').replaceChildren(el('span', 'Loading the physics, 1.5 MB\u2026')); $('raceBack').disabled = true
  try {
    await physics()
    if (!example) { const f = await engine.build(robot); if (!Q.body.yours) kept ||= stash(); mine(robot, f); Object.assign(S, {seed: 0, sent: false, opened: true}); T.of = robot; numbers() }
  } finally { $('raceBack').disabled = false }
  if (!here() || !await stage()) return
  $('clock').hidden = false; look('race'); run()
  holdAll().then(picker, e => console.warn(e))
}
async function openShared(hash) {
  const got = await raceFromHash(hash)
  if (!got) return false
  await showRace(got, false)
  return true
}

/** A race that this page has run before, on its own dog. What somebody asked stays asked. */
$('seeSample').onclick = async () => {
  asked++; const back = stash()
  const base = robotOf('MG996R'); Object.assign(Q, {body: OURS, servo: {name: 'MG996R', ref: 'MG996R'}, own: true, strength: 1, total: null, leg: null}); Object.assign(S, {animal: null, base, robot: base, p: neutral(base), seed: SEED}); S.facts = drawn_(base)
  T.before = back
  try { const got = await raceFromHash(EXAMPLE); S.robot = got.robot; here_('race'); await showRace(got, true) } catch (e) { home(); notes([offline(e)], true) }
}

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
  if (r) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', MARK[kind]); s.append(p); v.append(s, cap(r.verdict.toLowerCase())) }
  v.hidden = !r || kind === 'good' || kind === 'bad'; $('rTitle').textContent = kind === 'bad' ? `${name} does not walk yet` : `${name} walks`
  const long = r && kind !== 'bad' && lasting(r)
  $('rLead').textContent = !r ? 'Drive it. The exam runs beside it.' : kind === 'bad' ? 'Watch how it fails, then change something.' : glue(`${r.speed.toFixed(2)} m/s${long ? `, about ${long} minutes on a battery` : ''}.`)
  $('takeSays').textContent = ''; $('board').hidden = kind === 'bad'
  problems(r); rows(r)
}
/** The battery that the calculator names for this robot, and what it is good for with the amps of the walk that it has learned now. */
function battery(r) {
  const own = safeServo(), q = S.quick, p = r?.power; if (!own || !q || !p || cells !== true) return null
  const n = S.facts.joints, check = (text, quick) => { try { const x = text && findSupply(text); return x && powerCheck(x, SERVOS[own.name] ? own : {...own, name: 'this servo'}, n, quick) } catch { return null } }, weak = check('4 AA', q), buy = weak && Ask.shopping(weak, findSupply)
  return buy && {value: buy.value, check: check(buy.text, {...q, walk: [p.walking, p.walking], peak: [p.peak, p.peak]})}
}
const lasting = r => { const v = battery(r)?.check?.walk.minutes; return v ? v < 10 ? Math.max(1, Math.round(v)) : Math.round(v / 2) * 2 : 0 }
/** What the exam found, in a few words; its own ones stand with the numbers. */
const brief = t => /cooks|overheat|too hot/i.test(t) ? 'Its servos get too hot.' : /ideal world|falls/i.test(t) ? 'It falls as soon as the floor or the weight is a little different.' : /barely moves/.test(t) ? 'It barely moves.' : /Fragile|tight gears/.test(t) ? 'Loose gears bring it down.' : Ask.parts(plain(t))[0]
function problems(r) {
  const next = SERVOS[Q.servo.name] && stronger(Q.servo.name), at = size(S.robot), far_ = sprawls(S.robot), box = $('problems')
  // servos that can hardly hold the robot up: longer legs would make that worse
  const heavy = S.facts.notes.some(t => t.startsWith('Just standing'))
  box.replaceChildren(...(r?.problems || []).map(t => {
    const a = el('article', heavy && /barely moves/.test(t) ? 'It stays up but barely moves: the servos are too weak for this body.' : brief(t)), d = el('div'), add = (label, f) => { const b = el('button', label); b.type = 'button'; b.onclick = f; d.append(b) }
    const fix = (label, f) => add(label, () => { leave(); f(); touched = true; retry() })
    if (next && (/overheat|barely moves|No weight left|falls over/.test(t) || heavy && /tight gears|Fragile/.test(t))) fix(`Use ${next} servos`, () => Object.assign(Q, {servo: {name: next, ref: next}, own: true, strength: 1}))
    if (at && (/overheat|falls over|Fragile|tight gears/.test(t) || heavy && /barely moves/.test(t))) fix(far_ ? 'Pull the feet in' : 'Shorten the legs', () => { Q.leg = Math.round(at * .85 * 200) / 200 })
    if (!heavy && /longer legs|longer links|barely moves/.test(t) && at && !far_) fix('Lengthen the legs', () => { Q.leg = Math.round(at * 1.15 * 200) / 200 })
    if (/Fragile|tight gears|falls|barely moves|physics disagrees/.test(t)) add('Practise longer', () => teach({longer: true}))
    if (d.children.length) a.append(d)
    return a
  }))
}
/** Apply a fix and learn again at once. */
async function retry() {
  try { await physics(); const r = await make(); limits(r); S.facts = await engine.build(r); S.robot = r; S.gait = null; setParts(S.facts); knobs(); numbers(); teach() } catch (e) { home(); notes([e.name === 'Problem' ? e.message : offline(e)], true) }
}
/** All numbers, for whoever opens the line. */
function rows(r) {
  const box = $('facts'), row = (k, v, more, wait) => { const d = el('div'), b = el('dd', glue(v), wait ? 'wait' : ''); if (more) b.append(el('small', more)); d.append(el('dt', k), b); box.append(d) }, f = S.facts
  box.replaceChildren()
  if (!r) { row('Servos', f.servos.replace('x ', ' x ')); row('Weight', kilo(f.mass)); return }
  const loads = Object.entries(r.load).sort((a, b) => b[1] - a[1]), p = r.power, near = pulled(f), b = battery(r)
  for (const t of r.problems || []) row('Found', '', plain(t))
  if (r.walks_tried || S.gait.evals) row('Walks tried', (r.walks_tried || S.gait.evals).toLocaleString('en'))
  row('Exam', `${r.disturbed.walked} of ${r.disturbed.worlds} worlds`, 'Slippery floors, other weights, weak motors, late signals, loose gears')
  row('Servos', r.servos.replace(/(\d)x /g, '$1 x '), `The hottest uses ${pct(loads[0][1])} of its strength. A third is about the most it can hold for long.`)
  if (near) row('Feet', `${near[1]} out`, `Pulled in from ${near[0]}: the servos have less to carry`)
  if (f.imu) row('Sensor', 'MPU6050', 'With two legs it needs to feel how it leans')
  if (r.verdict === 'DOES NOT WALK') return
  if (p) row('Current', `${p.walking.toFixed(1)} A at ${p.volts} V`, `Peaks of ${p.peak.toFixed(1)} A. Buy a regulator for at least ${p.regulator} A${p.estimated ? ' (stall current estimated)' : ''}.`)
  if (b) row('Battery', b.value)
  if (r.spare_kg !== undefined) row('Can also carry', r.spare_kg ? kilo(Math.round(r.spare_kg * 100) / 100) + (r.spare_kg_more ? ' or more' : '') : 'nothing more', `It weighs ${kilo(r.mass)} itself`)
  if (!steering && r.steering) { const [can, ...rest] = steerText(r).split('; '); row('Steering', cap(can), rest.map(t => cap(t)).join('. ')) }
}

$('change').onclick = () => home()
$('again').onclick = () => { S.sent = false; $('toRace').hidden = true; teach() }

// ------------------------------------------------------------------ take it with you

const file = () => String(S.robot.name || 'robot').normalize('NFKD').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40).toLowerCase() || 'robot'
function save(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'text/plain'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000) }
$('file').onclick = () => { save(file() + '.json', pretty(S.robot) + '\n'); $('takeSays').textContent = 'Saved.' }
$('sketch').onclick = async () => {
  try { save(file() + '.ino', await engine.sketch(S.robot, S.gait)) } catch (e) { if (e.name !== 'Problem') throw e; $('takeSays').textContent = cap(e.message) + '.'; return }
  $('takeSays').textContent = 'Saved. Hold the robot in the air for the first run, and check that every joint turns the right way.'
}
/** The ready-made program: flash.html finds the robot where this leaves it. The printed dog goes there in its printed parts. */
$('board').onclick = async () => {
  try {
    const {robotFile, robotText} = await import('./robotfile.js'), file = robotFile(await engine.robot(S.robot), S.gait), on = fits(S.robot)
    if (on) try { const r = await fetch(`flash/robots/dog-${on.name.toLowerCase()}.json`); if (r.ok) file.picture = clothe(file.picture, await r.json(), on) } catch (e) { console.warn(e) }
    localStorage.setItem('itwalks.robot', robotText(file)); location.href = 'flash.html#last'
  } catch (e) { if (e.name !== 'Problem') console.warn(e); $('takeSays').textContent = e.name === 'Problem' ? cap(e.message) + '.' : 'This browser keeps nothing for the next page. Copy the link, and put flash.html in the place of lab.html.' }
}
/** The robot goes into the address, so that reloading the page does not lose it. */
let own_ = ''
async function address() {
  try { const h = await toHash(S.robot, S.gait); if (S.mode !== 'result') return; here_('result', h); if (!S.sent) { localStorage.setItem('itwalks.walk', h); offer() } } catch (e) { console.warn(e) }
}
/** The last walk that this browser has learned. */
function offer() { let h = null; try { h = localStorage.getItem('itwalks.walk') } catch { /* this browser keeps nothing */ } $('lastWalk').hidden = !h; if (h) $('lastWalk').firstElementChild.href = h }
$('lastWalk').onclick = e => { e.preventDefault(); const h = $('lastWalk').firstElementChild.getAttribute('href'); written.add(h); kept = stash(); history.pushState({at: 'result'}, '', h); own_ = ''; open(h) }
async function copyLink(b, hash, says) {
  const url = location.href.split('#')[0] + hash
  try { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; says(url.length) } catch { prompt('Copy this link', url) }
  setTimeout(() => { b.textContent = 'Copy link' }, 1800)
}
$('link').onclick = async () => copyLink($('link'), await toHash(S.robot, S.gait), () => { $('takeSays').textContent = 'The robot and its walk are in the link.' })
/** What somebody typed about the supply. */
const readSupply = t => { try { return t ? findSupply(t.replace(/(\d) ?(aaa?)s?\b/gi, '$1 $2')) : null } catch (e) { console.warn(e); return null } }
/** #ask=dog12,MG996R,2kg,14cm: a question, nothing trained inside. */
function openAsk(hash) {
  const q = Ask.readAsk(hash, bodies.filter(b => !b.yours).map(b => b.id))
  if (!q) return false
  touched = true; own_ = asking = hash
  if (q.body === 'dog12' && !q.total && !q.leg && !q.legs) q.body = OURS.id      // "the dog on these servos": then it is the one that one can print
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
    leave(); const own = written.has(hash) || !!history.state?.at; if (S.mode === 'design' && !Q.body.yours) kept ||= stash()
    mine(got.robot, facts); Object.assign(S, {gait, seed: 0, sent: !own, opened: true}); Object.assign(Q, {supplyText: got.supply, supply: readSupply(got.supply)}); own_ = hash; if (gait === null) kept = null
    if (gait) { numbers(); await ride({exam: true}) } else { mode('design'); look('design'); knobs(); display(); changed() }
  } catch (e) {
    if (e.name === 'Problem') { A.note = `That link does not work: ${e.message}. Here is our dog.`; Object.assign(Q, {own: false, supply: null, supplyText: ''}); choose('dog'); history.replaceState(null, '', location.pathname + location.search) } else { notes([offline(e)], true); $('caption').replaceChildren(el('span', offline(e))) }      // the address keeps the link: loading the page again may work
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
  $('proveSays').textContent = 'The link in it opens the same robot.'
  setTimeout(() => { $('forum').textContent = 'Copy this answer' }, 1800)
}
/** Robots that other people published, with their numbers and links. */
const presets = (async () => { try { const r = await fetch('presets.json'); if (!r.ok) throw new Error(r.status); bodies = [...bodies, ...(await r.json()).presets.map(Ask.known)]; knobs() } catch (e) { console.warn('presets', e) } })()
const powers = (async () => { try { const r = await fetch('power.json'); if (!r.ok) throw new Error(r.status); setPower(await r.json()); cells = true } catch (e) { cells = false; console.warn('power', e) } if (Q.supplyText) { Q.supply = readSupply(Q.supplyText); fields() } })()      // somebody may have typed a battery already
addEventListener('hashchange', () => open(location.hash))

/** Who comes without a question gets one about the dog of the front page, with its answer: FIRST of ask.js has it before the physics is there. If that dog has changed since, its own files say so. */
const plain_ = root.classList.contains('simple') && !location.hash, fresh = Ask.FIRST.ask.total === KG.DS3235 && Math.abs(Ask.FIRST.ask.leg - measure(OURS.robot).leg) < .001      // fresh: the stored answer is about this dog
look('design'); knobs(); stageOf(); numbers(); display(); offer(); if (!root.classList.contains('simple')) stillRace()
if (plain_ && fresh) { const {quick} = Ask.FIRST, res = paged(Ask.FIRST.res, size(S.robot) / measure(S.robot).all); Object.assign(A, {first: true, res, quick, chart: res.chart, copies: res.copies, state: Ask.judge(res), bare: 0, ck: chartKey()}); keep(A.ck, res.chart); keep(copyKey(), res.copies); paint() } else caption()
requestAnimationFrame(t => { last = t; frame(t) })
const kgWas = {...KG}, files = weights().catch(e => { console.warn(e) })
Promise.all([presets, powers, files]).then(() => {
  if (!Q.total && Q.body.ours && KG[Q.servo.name in KG ? Q.servo.name : 'DS3235'] !== kgWas[Q.servo.name in KG ? Q.servo.name : 'DS3235']) A.first = false
  if (/^#(walk|race|ask)/.test(location.hash) && location.hash !== own_) open(location.hash); else changed()      // own_: the question that somebody asked while this was loading
})
/** For tests. */
window.lab = {S, Q, A, make, KG, /** Where the robot is in the window: [left, top, right, bottom] in pixels. */ get bounds() {
  const M = view?.frame(0).actors[0].M, r = $('gl').getBoundingClientRect(), b = [1e9, 1e9, -1e9, -1e9]; if (!M || !scene.view) return null
  for (const a of parts.solid) for (let i = 0; i < a.a.length; i += 24) { const T = mul(M[a.b], a.L), p = [0, 1, 2].map(k => T[k] * a.a[i] + T[4 + k] * a.a[i + 1] + T[8 + k] * a.a[i + 2] + T[12 + k]), [x, y] = scene.onto(p); b[0] = Math.min(b[0], r.left + x); b[1] = Math.min(b[1], r.top + y); b[2] = Math.max(b[2], r.left + x); b[3] = Math.max(b[3], r.top + y) }
  return b
}, get rest() { return rest }, get dial() { return dial }, workers, scene, get drive() { return drive }, get engine() { return engine }, get show() { return show }, T, teach, choose, picture: (id, w, h) => Q.body.id === id && rest ? likeness(id, S.facts, w, h) : null}
