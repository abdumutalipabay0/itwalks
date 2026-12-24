/* The page: pick a robot, change it, watch it learn, drive it, take it with you. Everything runs here; there is no server.  (MIT)
   engine.js learns, scene.js draws, show.js and drive.js move what is drawn, body.js stretches the robot, share.js puts it into a link. */
import {createEngine, SERVOS, steerText} from './engine.js'
import {createScene} from './scene.js'
import {createDrive} from './drive.js'
import {standing, looping, heats, TESTS} from './show.js'
import {derive, neutral, pairChoices, measure, stronger, kgcm, pretty} from './body.js'
import {limits, toHash, fromHash} from './share.js'
import {START} from './start.js'

const $ = id => document.getElementById(id), el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e }
const cm = v => v >= 1 ? v.toFixed(2) + ' m' : (v * 100).toFixed(v < .1 ? 1 : 0) + ' cm', kilo = v => v < .9995 ? Math.round(v * 1000) + ' g' : v.toFixed(2) + ' kg', pct = v => Math.round(v * 100) + '%'
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches
// a phone gets hot and has few fast cores: it practises half as much, and the page says so
const phone = touch && Math.min(screen.width, screen.height) < 700, cores = navigator.hardwareConcurrency || 4, workers = Math.max(1, phone ? Math.min(cores - 1, 4) : Math.min(cores - 1, 12))

const S = {mode: 'design', animal: 'dog', base: START.dog.robot, p: neutral(START.dog.robot), robot: START.dog.robot, facts: START.dog.facts, gait: null, result: null, seed: START.dog.seed, sent: false}
let engine = null, view = null, parts = null, drive = null, show = null, job = null, aim = null, far = null, last = 0

// ------------------------------------------------------------------ physics, loaded when it is first needed

function physics() {
  if (!engine) {
    engine = createEngine({workers})
    engine.ready.catch(() => { engine = null })
  }
  return engine.ready
}
const offline = e => { console.warn(e); return 'The physics engine did not load (1.5 MB). Check the connection and try again.' }
addEventListener('pointerover', e => { if (e.target.closest?.('#side')) physics().catch(() => {}) }, {passive: true})
$('side').addEventListener('focusin', () => physics().catch(() => {}))

// ------------------------------------------------------------------ the picture

const scene = createScene($('gl'), {
  grab: (x, y, e) => drive?.grab(x, y, e), move: (x, y, e, busy) => drive?.move(x, y, e, busy), drop: e => drive?.drop(e),
})
if (!scene) { document.body.replaceChildren(el('p', 'This page draws with WebGL 2. Please open it in a current browser.')); throw new Error('no WebGL 2') }
const CAMS = {design: [-.95, .3], learn: [-.72, .42], result: [-1.05, .28]}
function look(mode) { const [az, l] = CAMS[mode] || CAMS.design; Object.assign(scene.cam, {az, el: l, zoom: 1, touched: false}) }
function setParts(facts) { const old = parts; parts = scene.parts(facts.geoms); if (old) scene.drop(old); return parts }
/** Show the robot of S.facts: walking if it is an untouched animal that has learned before, standing if not. */
function display() {
  setParts(S.facts)
  const known = S.mode !== 'json' && pristine()
  view = known && !still ? looping(parts, S.facts, START[S.animal].loop) : standing(parts, S.facts)
  aim = null
  caption(known)
}
const pristine = () => S.animal && S.robot === START[S.animal].robot
function caption(known) {
  const c = $('caption')
  c.replaceChildren()
  if (S.mode !== 'design') return
  if (known) {
    const b = el('button', 'Drive it')
    b.onclick = () => { S.gait = START[S.animal].gait; S.result = START[S.animal].result; S.took = 0; ride() }
    c.append(el('span', `This ${S.animal} has learned to walk before.`), b)
  } else if (S.gait) {
    const b = el('button', 'Drive it')
    b.onclick = () => ride(S.result ? {finish: S.result.spare_kg === undefined} : {exam: true})
    c.append(el('span', 'This one has learned to walk.'), b)
  } else c.append(el('span', 'A new body. It cannot walk yet.'))
}

let room = null, roomT = 0
/** The part of the picture that no panel covers, so that the robot stands in the middle of it. */
function space(t) {
  if (t < roomT) return room
  roomT = t + 250
  const v = $('view').getBoundingClientRect(), m = $('meters').getBoundingClientRect(), d = $('drive').getBoundingClientRect(), c = $('caption').getBoundingClientRect()
  return room = [m.height ? m.bottom - v.top : 0, Math.min(v.height, d.height ? d.top - v.top : Infinity, c.height ? c.top - v.top : Infinity)]
}
function frame(t) {
  const gap = Math.min(1, (t - last) / 1000), dt = Math.min(.05, gap)
  last = t
  try {
    if (drive) drive.advance(gap)
    const f = drive ? {...drive.frame(), far: 2.9 * S.facts.size, span: 2.3 * S.facts.size} : view?.frame(gap)
    if (f) {
      const k = drive ? f.follow : show && view === show ? 4 : 12, ease = (a, b) => a + (b - a) * (1 - Math.exp(-dt * k))
      aim = aim ? aim.map((v, i) => ease(v, f.aim[i])) : f.aim
      far = far ? far + (f.far - far) * (1 - Math.exp(-dt * 6)) : f.far
      if (S.mode === 'design' && !still && !scene.cam.touched && !pristine()) scene.cam.az += dt * .16
      scene.draw({...f, aim, far, room: space(t)})
      if (drive) { band(); strip(); const h = drive.hovering(); if (h !== null) $('gl').style.cursor = h ? 'grab' : 'default' }
      if (view === show && show) heat(f)
    }
  } catch (e) { console.error(e); if (drive) { drive.end(); drive = null; say('The simulation stopped. Teach it again, or reload the page.', 6000); view = standing(parts, S.facts) } }
  requestAnimationFrame(frame)
}

// ------------------------------------------------------------------ design

function mode(m) {
  S.mode = m; roomT = 0; $('edit').textContent = m === 'json' ? 'Back to the sliders' : 'Edit the JSON'; document.body.dataset.mode = m
  if (m !== 'result') document.body.classList.remove('tune')
  $('tags').replaceChildren(); $('say').classList.remove('on')
  if (m !== 'design') $('caption').replaceChildren()
  if (innerWidth > 760) $('side').scrollTop = 0; else scrollTo(0, 0)
}
function leave() {                            // stop whatever runs
  job?.abort(new DOMException('stopped', 'AbortError')); job = null
  if (drive) { drive.end(); drive = null }
  if (show) { if (view === show) view = null; show.end(); show = null }
}

function choose(name) {
  leave()
  const r = START[name].robot
  Object.assign(S, {animal: name, base: r, robot: r, p: neutral(r), facts: START[name].facts, gait: null, result: null, seed: START[name].seed, sent: false})
  knobs(); notes(S.facts.notes); numbers(); mode('design'); look('design'); far = null; display()
}

/** Sliders and labels from S.p. */
function knobs() {
  const {p, base} = S, n = pairChoices(base)
  for (const b of $('zoo').children) { const on = b.dataset.name === S.animal; b.setAttribute('aria-checked', on); b.tabIndex = on || !S.animal ? 0 : -1 }
  $('legsRow').hidden = !n.length; $('legRow').hidden = !(measure(base).leg > 0)
  $('legs').replaceChildren(...n.map(k => { const b = el('button', String(2 * k)); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === p.pairs); b.tabIndex = k === p.pairs ? 0 : -1; b.onclick = () => { S.p.pairs = k; changed(); knobs(); $('legs').querySelector('[aria-checked=true]')?.focus() }; return b }))
  for (const k of ['leg', 'size', 'load']) $(k).value = p[k]
  const own = !SERVOS[p.servo]
  $('servo').replaceChildren(...Object.entries(SERVOS).map(([k, s]) => new Option(`${k}, ${kgcm(s).toFixed(1)} kg·cm, ${Math.round(s.mass * 1000)} g`, k)), ...own ? [new Option('its own servo', p.servo)] : [])
  $('servo').value = p.servo; $('name').value = p.name; $('color').value = p.color
}
function numbers() {
  const f = S.facts, m = measure(S.robot), kinds = f.servos.split(', '), hot = Math.max(...Object.values(f.standing_load))
  $('oLeg').textContent = cm(m.leg); $('oSize').textContent = cm(m.body); $('oLoad').textContent = kilo(f.weights.trunk)
  $('leg').setAttribute('aria-valuetext', $('oLeg').textContent); $('size').setAttribute('aria-valuetext', $('oSize').textContent); $('load').setAttribute('aria-valuetext', $('oLoad').textContent)
  $('sMass').textContent = kilo(f.mass); $('sServos').textContent = f.joints; $('sKind').textContent = kinds.length === 1 ? `× ${kinds[0].replace(/^\d+x /, '')}` : 'servos of several kinds'
  $('sLoad').textContent = f.stands ? pct(hot) : 'falls'; $('sLoadBox').classList.toggle('hot', !f.stands || hot > .33)
  const n = budget(f)
  $('teachSays').textContent = `${n.toLocaleString('en')} tries` + (phone ? ', fewer than on a laptop' : f.effort > 1e4 ? ', a few minutes' : ', a minute or two')
}
const budget = f => phone ? f.effort / 2 : f.effort
function notes(list, bad) {
  $('notes').replaceChildren(...(list || []).filter(t => !t.startsWith('Parts that overlap')).map(t => el('p', plain(t), bad ? 'bad' : t.startsWith('The legs were drawn straight') ? 'info' : '')))
}
/** The engine writes for the command line; say the same for this page. */
const plain = t => t.replace(/ or search longer \(--walks \d+\)/, ' or practise longer').replace(/, or search longer/i, ', or practise longer').replace('Search longer', 'Practise longer').replace('; for a robot with fewer than 4 feet also try --imu', '')
  .replace('Run again with another --seed', 'Teach it again').replace('Run `motors`, shorten', 'Take a stronger servo, shorten').replace(' Use "mirror": true for paired limbs if that was not on purpose.', ' In the JSON, "mirror": true makes a pair.')

let want = null, busy = false
/** Something was changed: draw it as soon as the engine has built it; when changes come faster than that, only the last one counts. */
function changed() { want = derive(S.base, S.p); if (JSON.stringify(want) === JSON.stringify(S.base) && S.animal) want = S.base; S.gait = S.result = null; build() }
async function build() {
  if (busy) return
  busy = true
  while (want) {
    const r = want
    want = null
    if (!engine?.mj) $('sMass').textContent = '…'
    try {
      limits(r)
      await physics()
      const f = await engine.build(r)
      if (want || S.mode !== 'design') continue
      S.robot = r; S.facts = f; notes(f.notes); numbers(); display(); $('teach').disabled = false
    } catch (e) { if (!want) { notes([e.name === 'Problem' ? e.message : offline(e)], true); $('teach').disabled = e.name === 'Problem' } }
  }
  busy = false
}

for (const [name] of Object.entries(START)) {
  const b = el('button'), c = document.createElement('canvas')
  b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.name = name; c.width = 208; c.height = 124; b.append(c, el('span', name)); b.onclick = () => choose(name)
  $('zoo').append(b)
}
/** Arrow keys move inside a radio group, as everywhere else. */
for (const id of ['zoo', 'legs']) $(id).addEventListener('keydown', e => {
  const d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key], all = [...$(id).children], i = all.indexOf(e.target.closest('button'))
  if (!d || i < 0) return
  e.preventDefault(); all[(i + d + all.length) % all.length].click(); $(id).querySelector('[aria-checked=true]')?.focus()
})
for (const k of ['leg', 'size', 'load']) $(k).oninput = e => { S.p[k] = +e.target.value; changed() }
$('servo').onchange = e => { S.p.servo = e.target.value; changed() }
$('color').oninput = e => { S.p.color = e.target.value; changed() }
$('name').onchange = e => { S.p.name = e.target.value.trim() || neutral(S.base).name; e.target.value = S.p.name; changed() }

/** Small pictures of the six animals, drawn once with the same renderer. */
function portraits() {
  const cv = $('gl'), keep = {...scene.cam}
  Object.assign(scene.cam, {az: -.95, el: .3, zoom: 1})
  for (const b of $('zoo').children) {
    const f = START[b.dataset.name].facts, ps = scene.parts(f.geoms), v = standing(ps, f).frame(0), c = b.querySelector('canvas'), x = c.getContext('2d')
    scene.draw({...v, far: 2.2 * f.size, bare: true})
    const k = Math.min(cv.width / c.width, cv.height / c.height), w = c.width * k, h = c.height * k
    x.drawImage(cv, (cv.width - w) / 2, (cv.height - h) / 2, w, h, 0, 0, c.width, c.height)
    scene.drop(ps)
  }
  Object.assign(scene.cam, keep)
}

// ------------------------------------------------------------------ JSON

let before = null, typed = 0
$('edit').onclick = () => {
  if (S.mode === 'json') { clearTimeout(typed); $('teach').disabled = false; knobs(); numbers(); notes(S.facts.notes); mode('design'); display(); return }
  before = {...S, p: {...S.p}}; $('code').value = pretty(S.robot); mode('json'); display(); tryCode()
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
    if (JSON.stringify(r) !== JSON.stringify(before.robot)) Object.assign(S, {base: r, robot: r, p: neutral(r), animal: null, gait: null, result: null})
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
  const start = longer && S.gait ? S.gait : undefined, before = S.gait, name = S.robot.name || 'robot'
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
    S.gait = before; mode('design'); look('design'); knobs(); display(); numbers()
    notes(e.name === 'AbortError' ? S.facts.notes : [e.name === 'Problem' ? e.message : engine ? 'The search stopped: ' + e.message : offline(e)], e.name !== 'AbortError')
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

// ------------------------------------------------------------------ the verdict

const MARK = {good: 'M4 12.5l5 5L20 6.5', warn: 'M12 5v9M12 18.6v.1', bad: 'M6 6l12 12M18 6L6 18'}
function verdict() {
  const r = S.result, v = $('verdict'), kind = !r ? '' : r.verdict === 'WALKS' ? 'good' : r.verdict === 'DOES NOT WALK' ? 'bad' : 'warn', name = cap(String(S.robot.name || 'robot'))
  v.className = kind; v.replaceChildren()
  if (r) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', MARK[kind]); s.append(p); v.append(s, r.verdict) } else v.append(' Taking the exam…')
  $('rTitle').textContent = kind === 'bad' ? `${name} does not walk yet` : `${name} walks`
  $('rLead').textContent = !r ? 'Somebody sent you this robot. It walks here, live, in a physics simulation. Your browser is checking now how good it is.'
    : kind === 'bad' ? 'Watch how it fails, then change something.' : S.sent ? 'Somebody sent you this robot. The numbers below were measured just now, in your browser.' : `It found this walk by itself, after ${(r.walks_tried || S.gait.evals || 0).toLocaleString('en')} tries${S.took ? ` in ${Math.round(S.took)} seconds` : ''}. Now it is yours to drive.`
  $('takeSays').textContent = `The link opens this robot${kind === 'bad' ? '' : ', already walking'}. There is no server: the robot is in the link itself.`
  problems(r); rows(r)
  $('again').textContent = S.sent ? 'Teach it from scratch' : 'Teach it again'
}
function problems(r) {
  const next = SERVOS[S.p.servo] && stronger(S.p.servo), box = $('problems')
  // servos that can hardly hold the robot up: longer legs would make that worse
  const heavy = S.facts.notes.some(t => t.startsWith('Just standing'))
  box.replaceChildren(...(r?.problems || []).map(t => {
    const a = el('article', heavy && /barely moves/.test(t) ? 'It stays up but barely moves. The servos are too weak for this body: take stronger ones, shorter legs or less weight.' : plain(t)), d = el('div'), add = (label, f) => { const b = el('button', label); b.type = 'button'; b.onclick = f; d.append(b) }
    const fix = (label, f) => add(label, () => { leave(); f(S.p); retry() })
    if (next && (/overheat|barely moves|No weight left|falls over/.test(t) || heavy && /tight gears|Fragile/.test(t))) fix(`Use ${next} servos`, p => { p.servo = next })
    if (measure(S.robot).leg && (/overheat|falls over|Fragile|tight gears/.test(t) || heavy && /barely moves/.test(t))) fix('Shorten the legs', p => { p.leg = Math.max(.6, Math.round((p.leg - .15) * 20) / 20) })
    if (!heavy && /longer legs|longer links|barely moves/.test(t) && measure(S.robot).leg) fix('Lengthen the legs', p => { p.leg = Math.min(1.6, Math.round((p.leg + .15) * 20) / 20) })
    if (/Fragile|tight gears|falls over|barely moves|physics disagrees/.test(t)) add('Practise longer', () => teach({longer: true}))
    if (d.children.length) a.append(d)
    return a
  }))
}
/** Apply a fix and learn again at once. */
async function retry() {
  const r = derive(S.base, S.p)
  try { limits(r); await physics(); S.facts = await engine.build(r); S.robot = r; S.gait = null; setParts(S.facts); knobs(); numbers(); notes(S.facts.notes); teach() } catch (e) { mode('design'); knobs(); display(); notes([e.name === 'Problem' ? e.message : offline(e)], true) }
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

$('change').onclick = () => { leave(); if (S.sent) S.sent = false; history.replaceState(null, '', location.pathname + location.search); mode('design'); look('design'); far = null; knobs(); numbers(); notes(S.facts.notes); display() }
$('again').onclick = () => { S.sent = false; teach() }

// ------------------------------------------------------------------ take it with you

const file = () => String(S.robot.name || 'robot').normalize('NFKD').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40).toLowerCase() || 'robot'
function save(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'text/plain'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000) }
$('file').onclick = () => { save(file() + '.json', pretty(S.robot) + '\n'); $('takeSays').textContent = 'Saved. The command line tool reads this file: itwalks walk ' + file() + '.json' }
$('sketch').onclick = async () => { save(file() + '.ino', await engine.sketch(S.robot, S.gait)); $('takeSays').textContent = 'Saved. Before the first run, hold the robot in the air and check that every joint stands as drawn and turns the right way.' }
/** The robot goes into the address, so that reloading the page does not lose it. */
let own_ = ''
async function address() { try { const h = await toHash(S.robot, S.gait); if (S.mode === 'result') { own_ = h; history.replaceState(null, '', h) } } catch (e) { console.warn(e) } }
$('link').onclick = async () => {
  const url = location.href.split('#')[0] + await toHash(S.robot, S.gait), b = $('link')
  try { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; $('takeSays').textContent = `The link is ${url.length.toLocaleString('en')} letters long, because the robot and its walk are inside. There is no server.` } catch { prompt('Copy this link', url) }
  setTimeout(() => { b.textContent = 'Copy link' }, 1800)
}
/** A robot from a link: written by a stranger, so share.js checks it key by key before anything uses it. */
async function open(hash) {
  if (hash === own_) return
  let got
  try {
    got = await fromHash(hash)
    if (!got) return
    $('caption').replaceChildren(el('span', 'Opening the robot from the link…'))
    await physics()
    const facts = await engine.build(got.robot), gait = got.gait(facts.joints)
    leave()
    Object.assign(S, {animal: null, base: got.robot, robot: got.robot, p: neutral(got.robot), facts, gait, result: null, seed: 0, sent: true})
    knobs(); numbers(); notes(facts.notes)
    if (gait) await ride({exam: true}); else { mode('design'); look('design'); far = null; display() }
  } catch (e) {
    if (e.name === 'Problem') { choose('dog'); notes([`That link does not work: ${e.message}. Here is a dog instead.`], true) } else { notes([offline(e)], true); caption(pristine()) }
    history.replaceState(null, '', location.pathname + location.search)
  }
}
addEventListener('hashchange', () => open(location.hash))

look('design'); portraits(); knobs(); numbers(); notes(S.facts.notes); display()
requestAnimationFrame(t => { last = t; frame(t) })
open(location.hash)
new ResizeObserver(() => { if (S.mode === 'learn') chart() }).observe($('chart'))
/** For tests. */
window.lab = {S, workers, scene, get drive() { return drive }, get engine() { return engine }, get show() { return show }, teach, choose}
