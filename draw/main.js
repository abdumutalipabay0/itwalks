/* Draw a creature. It learns to walk.  (MIT)

   The way through the page: draw -> rise -> learn -> walk, and from there a race, a video, a link, or back to the
   sheet. This file
   holds that way together. The parts:
     board.js     the sheet and the marker               read.js, shape.js   strokes -> a creature, a robot with motors
     workshop.js  asks the sculptor for a body           sculptor.js, rig.js, sculpt.js, field.js   clay around its
                  bones
     example.js   the animal that draws itself           rise.js     from the paper into the world, and back
     learn.js     the search for a walk, in the physics of ../engine.js      show.js   a dozen copies try it
     actor.js     one body in the physics                puppet.js   its eyes, ears and tail       pins.js    six pins
     stage.js     camera, light, hills                   clay.js, kit.js     the renderer, and what lies around
     link.js      a creature in an address               film.js     the video       race.js     two of them, 5 metres
     buttons.js   text and buttons    steer.js   keys and thumb    quality.js   how fine the picture is    words.js
                  every word
   Nothing is sent anywhere. */
import {createBoard} from './board.js'
import {$, createButtons, createText} from './buttons.js'
import {color, createClay} from './clay.js'
import {DRAWINGS} from './drawings.js'
import {createExample, placeOn} from './example.js'
import {explain, say as why} from './explain.js'
import {C, stock, stockWorld} from './kit.js'
import {cleanName, open, pack, round, smooth} from './link.js'
import {clamp, ease, lerp, mul, place, qabout, qmul, wrap} from './math.js'
import {createPins} from './pins.js'
import {draw, faces} from './puppet.js'
import {createQuality} from './quality.js'
import {WORLD} from './rig.js'
import {createRise, createSink, lay} from './rise.js'
import {createStage, eyeOf} from './stage.js'
import {createSteering} from './steer.js'
import {nameFor, words} from './words.js'
import {createWorkshop} from './workshop.js'

const Q = new URLSearchParams(location.search)
const DEG = Math.PI / 180
const canvas = $('set')
const KEPT = 'itwalks-draw'
const lang = /^ru/i.test(Q.get('lang') || navigator.language) ? 'ru' : 'en'
const T = words(lang)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const touch = matchMedia('(hover: none)').matches
const sleep = ms => new Promise(ok => setTimeout(ok, ms))
const ownAddress = location.pathname + location.search
const one = new Intl.NumberFormat(lang, {minimumFractionDigits: 1, maximumFractionDigits: 1})
const tenths = v => one.format(v)
document.documentElement.lang = lang
document.title = T.title.join(' ')

const text = createText(T, {touch})
const {say, title} = text
const clay = createClay(canvas, {size: touch ? 1536 : 2048, slices: touch ? 768 : 1024, looks: touch ? 12 : 20})
if (!clay) {
  title(T.title)
  say(T.nogl, true)
  document.querySelectorAll('.screen').forEach(s => { s.hidden = true })
  await new Promise(() => {})
}
const stage = createStage(clay, canvas)
const board = createBoard(clay, stage)
const pins = createPins()
const buttons = createButtons({T, clay, stage, calm, colours: {pick: choose}})
const workshop = createWorkshop({clay, touch})
const quality = createQuality({clay, stage, canvas, touch, changed: () => { board.dirty = true }})
const example = createExample({stage, board, workshop, load, touch})
const steering = createSteering({pad: $('pad'), active: () => mode === 'walk', steered})
stock(clay)

// ---- where we are. hero: the creature on the table. rival: the one it has to beat. mine: one's own in a race. last: the one before
let mode = 'start'
let hero = null
let rival = null
let mine = null
let last = null
let gift = null
let quiet = false
let rise = null
let sink = null
let show = null
let teach = null
let actor = null
let film = null
let race = null
/** For the tests, and for whoever looks around in the console. */
const page = window.page = {
  stage, board, clay, errors: [], frames: 0, T, DRAWINGS, place: d => placeOn(stage, d), go: learnNow, back, walk,
  toss, load, get mode() { return mode }, get hero() { return hero }, get actor() { return actor },
  get show() { return show }, get film() { return film }, get race() { return race }, get pins() { return pins },
  get level() { return quality.level }, get fps() { return quality.fps },
  get demo() { return example.on ? example : null }
}
function setMode(m) {
  mode = m
  if (m !== 'walk') {
    text.unname()
    $('made').hidden = true
  }
  canvas.classList.toggle('pen', m === 'draw' && !touch)
  if (m === 'draw') title(T.title)
  quality.forget()
}
/** Waits until something is true in one of the next pictures. */
const waiting = new Set()
const until = f => new Promise(ok => waiting.add({f, ok}))
const home = made => [0, 0, made.faces < 0 ? Math.PI : 0]

// ---- what comes behind the first picture: the physics, and then quietly the rest, so that it is there without a network, too
let physics = null
const parts = {}
function load() {
  return physics ||= (async () => {
    const files = ['../engine.js', './actor.js', './show.js', './learn.js'].map(f => import(f))
    const [E, A, S, L] = await Promise.all(files)
    const n = navigator.hardwareConcurrency || 4
    const engine = E.createEngine({workers: clamp(n > 3 ? n - 2 : n - 1, 1, 10)})
    await engine.ready
    page.engine = engine
    for (const f of ['film', 'race', 'print']) part(f).catch(() => {})
    return {engine, ...A, ...S, learn: L.learn}
  })().catch(e => {
    physics = null
    throw e
  })
}
async function part(name) { return parts[name] ||= await import(`./${name}.js`) }
/** Something broke in there: the next one begins with a new engine. */
function dropPhysics() {
  page.engine?.close()
  physics = null
}

// ---- drawing
function choose(h) {
  board.pick(h)
  buttons.picked(h)
}
/** The world takes the colour of the body as soon as there is one. */
function dress(h) {
  stage.paint(h)
  if (!$('draw').hidden) buttons.clay($('draw'))
}
/** The one sentence that helps now. */
function hint() {
  const s = board.read
  const n = board.strokes.length
  const legs = s.legs || []
  $('undo').disabled = $('clear').disabled = !n || example.on
  $('last').hidden = !last || n > 0 || example.on
  $('undo').hidden = $('clear').hidden = !$('last').hidden
  $('go').setAttribute('aria-disabled', !(s.ok || s.why === 'legs' || example.on))
  if (example.on || quiet || lending) return
  if (!n) return say(rival ? T.beatHint : T.first)
  if (board.full) return say(T.full)
  if (!s.ok) return say(s.why === 'legs' ? T.legs : why(s.why === 'dot' || s.body ? s.why : 'body', lang))
  if (gift) return say(T.gift)
  const copied = legs.length === 1 && !legs[0].mate && legs[0].line === n - 1
  say(copied ? T.twin : T.more)
}
let lending = false      // the marker is just drawing two legs
let ready = 0
board.onRead = s => {
  if (!example.on && s.body) dress(s.body.color)
  hint()
  clearTimeout(ready)
  if (s.ok && !example.on) ready = setTimeout(() => workshop.prepare(board.strokes), 260)
}
/** Somebody touched the sheet: from now on it is theirs. */
function takeOver() {
  if (!example.stop()) return
  board.clear()
  choose(board.color)
  hint()
}
/** "Surprise me": every drawing once, in any order, before one comes again. */
const bag = []
async function surprise() {
  takeOver()
  if (!bag.length) bag.push(...DRAWINGS.map((d, i) => i).sort(() => Math.random() - .5))
  const d = DRAWINGS[bag.pop()]
  stage.gone = 0
  board.clear()
  board.pen.color = board.color
  say('')
  gift = d
  if (calm) {
    board.load(placeOn(stage, d))
  } else if (!await board.hand(placeOn(stage, d), {speed: 4.6, pause: .05})) return
  board.away()
  hint()
  if (document.activeElement === $('any')) $('go').focus({preventScroll: true})
}

// ---- from the sheet into the world
/** The camera beside a creature, a little in front of it, and along with it. where() -> [x, y, heading] */
function beside(made, where, {side = stage.tall ? 44 : 57, rect, asp = stage.w / stage.h, up = 7.5, near = 1} = {}) {
  const s = made.rig.size
  const L = s.front - s.back
  const H = s.high - s.low
  const W = 2 * s.side
  const a = side * DEG
  const [x, y, yaw] = where()
  const tall = asp < .8
  const low = !rect && !tall && stage.h < 520
  const w = (L * Math.sin(a) + W * Math.cos(a)) * (tall ? 1.14 : .98)
  const mid = (s.front + s.back) / 2
  const r = rect
    || (tall ? [.06, .2, .94, .665] : low ? [.3, .2, .8, .8] : H > .85 * L ? [.4, .13, .86, .79] : [.21, .24, .84, .785])
  const c = stage.fit({
    t: [x + mid * Math.cos(yaw), y + mid * Math.sin(yaw), H * .5], w, h: H * 1.06,
    az: yaw - (made.faces < 0 ? -1 : 1) * a, el: up * DEG, fov: tall ? .5 : .385, rect: r, aspect: asp
  })
  c.d = Math.max(c.d * near, 1.75)
  return c
}
/** The camera before the crowd: it goes along with the best one. */
function crowdAim(h, s) {
  const r = h.rig.size
  const L = r.front - r.back
  const k = clamp(Math.max((r.high - r.low) / .5, L / .8), .85, 1.5)
  const {tall} = stage
  let x = null
  return (dt = 0) => {
    const lead = s && !s.again ? Math.max(s.lead, 0) * WORLD : 0
    const want = Math.max(tall ? -.3 * L : -.06 * k, lead - (tall ? .4 * L : .42))
    x = x === null ? want : lerp(x, want, 1 - Math.exp(-dt * (want > x ? 2.6 : 9)))
    return tall
      ? {
          t: [x * h.faces, .5, .24 * k], d: 4.9 * k, az: (-90 + h.faces * 36) * DEG, el: 17 * DEG, fov: .5, sx: 0,
          sy: -.12
        }
      : {
          t: [x * h.faces, .4, .2 * k], d: 4.3 * k, az: (-90 + h.faces * 5) * DEG, el: 11 * DEG, fov: .425, sx: 0,
          sy: -.24
        }
  }
}
/** How much of the table around a creature needs shadows. */
function around(h) {
  const s = h.rig.size
  return Math.max(1.05, 1.25 * Math.max(s.front - s.back, s.high - s.low))
}
/** A body that the sculptor has made comes onto the stage. */
function enter(made) {
  hero = made
  hero.puppet = workshop.dressUp(made, 'hero')
  clay.mesh('crowd', made.crowd)
  stockWorld(clay, T.m)
  stage.dir = made.faces
  stage.paint(made.color)
}
function getUp(made) {
  // it hops: the tall ones need room above
  const s = made.rig.size
  const tall = s.high - s.low > .85 * (s.front - s.back)
  const at = beside(made, () => home(made), {side: 80, near: tall ? 1.25 : 1})
  rise = createRise({stage, board, made, puppet: made.puppet, frame: made.frame, beside: () => at, quick: calm})
}
async function learnNow() {
  if (example.on) {
    // whoever does not want to draw takes the example
    const d = example.what || DRAWINGS[0]
    takeOver()
    example.drop()
    board.load(placeOn(stage, d))
    gift = d
  }
  if (mode !== 'draw') return
  if (board.busy) {
    board.still()
    if (gift) board.load(placeOn(stage, gift))
  }
  if (board.read.why === 'legs') {
    // a house, a car, a potato: the marker helps
    say(T.lent)
    lending = true
    const done = await board.hand(
      board.ownLegs(stage.toBoard(0, stage.h - (stage.tall ? 262 : 118))[1]), {speed: 2.6, pause: .12}
    )
    lending = false
    board.away()
    if (!done || mode !== 'draw') return hint()
    await sleep(650)
  }
  if (!board.read.ok) {
    hint()
    buttons.nudge()
    return
  }
  const m = await workshop.prepare(board.strokes)
  if (!m.ok) {
    say(m.why === 'load' ? T.unloaded : why(m.why, lang))
    buttons.nudge()
    return
  }
  if (mode !== 'draw') return
  enter({...m, sheet: board.strokes, name: gift?.name?.[lang] || nameFor(lang, m.facts)})
  setMode('rise')
  buttons.screen('')
  say('')
  text.hush()
  board.away()
  getUp(hero)
  await begin()
}

// ---- it learns
const resting = nu => {
  const none = () => Array(nu).fill(0)
  return {
    off: none(), sin: none(), cos: none(), sin2: none(), cos2: none(),
    fb: Array.from({length: nu}, () => Array(6).fill(0)), freq: 1, mode: 'free'
  }
}
/** The search begins while the creature still gets up, so that its first tries are ready in time. start: a gait to go
    on from. */
async function begin(start) {
  const h = hero
  const slowly = setTimeout(() => { if (mode === 'rise' && hero === h) say(T.wait) }, 2600)
  const risen = () => until(() => mode !== 'rise' || rise?.done)
  let L
  let s = null
  try {
    L = await load()
  } catch {
    clearTimeout(slowly)
    await risen()
    if (hero === h && mode === 'rise') fail({why: 'offline'})
    return
  }
  clearTimeout(slowly)
  const me = teach = {stop: new AbortController(), enough: 0, last: null, news: 0}
  const lost = () => teach !== me
  try {
    const live = await L.engine.live(h.robot, start || resting(h.facts.joints))
    const count = quality.level > 4 ? 5 : touch || quality.level > 2 ? 8 : 12
    s = L.createShow({engine: L.engine, live, rig: h.rig, count, dir: h.faces})
    clay.paint('crowd', faces(h.rig.paint, 384))
    me.run = L.learn(L.engine, h, {
      seed: +(Q.get('seed') || 0) || 1 + Math.floor(Math.random() * 1e6), signal: me.stop.signal,
      patience: touch ? 12 : h.facts.height > 1.3 * h.facts.base ? 10 : 6.5,
      onTry: p => {
        me.last = p
        me.news = 0
        return s.onTry(p)
      }, ...start && {start}
    })
    me.run.catch(() => {})
    await risen()
    if (lost()) return s.delete()
    show = s
    setMode('learn')
    countUp()
    buttons.screen('learn')
    say(quality.slow ? T.slowly : T.metres)
    stage.go(crowdAim(h, s), calm ? .3 : 1.15)
    const out = await Promise.race([me.run, watchOver(me, s)])
    await s.finish()
    if (lost()) return
    teach = null
    h.outcome = out
    h.lessons = {first: h.lessons?.first || s.first, last: s.last}
    const walks = out.gait && (out.ok || me.enough && out.best > .35)
    if (!walks) return fail(out)
    h.gait = round(out.gait)
    if (!rival) return await walk()
    mine = h
    await raceNow()
  } catch (e) {
    if (lost()) return s?.delete()
    page.errors.push(String(e?.stack || e))
    await risen()
    if (lost()) return
    teach = show = null
    me.stop.abort()
    s?.delete()
    dropPhysics()
    fail({why: 'broke'})
  }
}
/** Nobody waits for ever: if the search does not answer any more, "Good enough" takes the best one so far, and without
    it somebody hears that something broke. */
async function watchOver(me, s) {
  for (;;) {
    await sleep(250)
    if (teach !== me) return new Promise(() => {})
    if (document.hidden || s.waited) continue
    me.news += .25
    if (me.enough) me.enough += .25
    const p = me.last
    if (me.enough > 3 && p) {
      me.stop.abort()
      if (me.news > 3) dropPhysics()
      return {
        ok: p.far > .5, gait: p.gait, speed: p.far / 5, far: p.far, best: p.far, steady: .5, turn: 0, drag: 0,
        tries: p.tries
      }
    }
    if (me.news > (p ? 15 : 40)) throw new Error('the search does not answer')
  }
}
function countUp() { if (show) title([T.try(Math.max(1, show.tries)), T.best(tenths(show.best))]) }
function fail(o) {
  const h = hero
  const e = o.why === 'offline' ? null : explain({facts: h.facts}, o, lang)
  const lead = show?.actors[0]
  const turn = home(h)[2]
  setMode('fail')
  if (show) show.mood = 'dizzy'
  title(e ? T.failed : T.title)
  say(e ? e.text : T.offline)
  buttons.screen('fail')
  h.place =
    lead ? [h.faces * (lead.at[0] + lead.x * WORLD), lead.at[1] + lead.y * WORLD, lead.yaw + turn] : [0, 0, turn]
  stage.go(() => beside(h, () => [h.place[0], h.place[1], turn], {side: 75, near: 1.25}), 1)
}

// ---- it walks
/** quick: without a journey of the camera. note: what to say first. */
async function walk({quick = false, note = ''} = {}) {
  const h = hero
  const L = await load()
  const live = await L.engine.live(h.robot, h.gait)
  if (hero !== h) return
  h.live = live
  h.puppet.hidden = false
  h.puppet.out = place([0, 0, 0])
  actor?.delete()
  actor = L.createActor(L.engine, live, h.puppet)
  // it goes on where the best one of the crowd was
  const s = show
  const lead = s?.actors[0]
  const turn = home(h)[2]
  show = null
  if (lead?.on) {
    const x = h.faces * (lead.at[0] / WORLD + lead.x)
    const y = lead.at[1] / WORLD + h.faces * lead.y
    actor.adopt(lead.walker.qpos, x, y, turn)
    actor.getUp(.6)
  } else {
    actor.stand(0, 0, turn)
  }
  actor.home = [actor.x, actor.y]
  s?.delete()
  setMode('walk')
  steering.reset()
  pins.clear()
  Object.assign(h, {walked: 0, throws: 0, strikes: 0})
  text.naming(h.name)

  const steers = !!h.gait.drive
  const e = h.outcome && explain({facts: h.facts}, h.outcome, lang)
  $('walk').classList.toggle('straight', !steers)
  for (const b of document.querySelectorAll('.key[data-way=left],.key[data-way=right]')) b.hidden = !steers
  $('practise').hidden = h.guest || !(e || h.outcome?.steady < .8)
  $('duel').hidden = h.guest || !last || last === h
  $('beat').hidden = !h.guest
  $('video').hidden = !!h.guest
  for (const b of [$('ball'), $('link')]) b.classList.toggle('only', !!h.guest)
  const how = !steers ? T.straight : touch ? T.thumb : T.keys
  say(note || (h.outcome && !h.outcome.ok ? T.early : e ? e.text : how))
  buttons.screen('walk')
  text.fit()

  const follow = h.follow = {x: actor.x * WORLD, y: actor.y * WORLD, yaw: actor.yaw}
  stage.go((dt = 0) => {
    const k = 1 - Math.exp(-dt * 7)
    const a = actor || follow
    if (actor) {
      follow.x = lerp(follow.x, (a.x + a.vx / 7) * WORLD, k)
      follow.y = lerp(follow.y, (a.y + a.vy / 7) * WORLD, k)
      follow.yaw += wrap(a.yaw - follow.yaw) * (1 - Math.exp(-dt * 1.15))
    }
    return beside(h, () => [follow.x, follow.y, follow.yaw])
  }, quick ? .01 : calm ? .3 : 1.35)
  address(h).then(url => { h.url = url })
  const P = await part('print').catch(() => ({}))
  $('print').hidden = !P.open || !!h.guest
  buttons.clay($('walk'))
}
function steered() {
  if (!hero || hero.steered) return
  hero.steered = true
  setTimeout(() => { if (mode === 'walk' && !hero.throws) say(T.hit[touch ? 1 : 0]) }, 1800)
}
/** A ball from where the camera stands. */
function toss() {
  if (!actor || actor.rising) return
  const c = eyeOf(stage.cam)
  const s = .62 + .1 * Math.random()
  const a = Math.random() * .7 - .35
  const [x, y, z] = [actor.x * WORLD, actor.y * WORLD, .3].map((v, i) => lerp(c[i], v, s) / WORLD)
  const dx = x - actor.x
  const dy = y - actor.y
  const C = Math.cos(a)
  const S = Math.sin(a)
  const ball = actor.throwBall([actor.x + dx * C - dy * S, actor.y + dx * S + dy * C,
    Math.max(.3, z * WORLD + .18) / WORLD])
  if (!ball) return
  actor.watch = ball
  hero.throws++
  page.thrown = (page.thrown || 0) + 1
}
/** Six pins stand in its way, and when all are down, or far behind, the next six do. */
function bowl(dt) {
  const a = actor
  const h = hero
  const r = h.rig.size
  const C = Math.cos(a.yaw)
  const S = Math.sin(a.yaw)
  const behind = Math.hypot(pins.x - a.x, pins.y - a.y) > 3.6
  if (h.walked > 4.5 && !a.fallen && !a.rising && (pins.gone || behind)) {
    const far = r.front / WORLD + (h.gait.drive ? 1 : .5) + clamp(a.speed, 0, .8)
    const aside = h.gait.drive ? .35 * Math.sin(h.walked * 7.3) : 0
    pins.set(a.x + C * far - S * aside, a.y + S * far + C * aside, a.yaw)
    if (!h.pinned) say(T.pins)
    h.pinned = true
  }
  // its feet: as long and as wide as it stands. And the balls
  const long = .5 * (r.front - r.back) / WORLD
  const mid = .5 * (r.front + r.back) / WORLD
  const wide = r.side / WORLD
  const touching = []
  for (let k = -1; k <= 1; k++) {
    touching.push({x: a.x + C * (mid + k * (long - wide)), y: a.y + S * (mid + k * (long - wide)), r: wide})
  }
  for (const o of a.balls) {
    const [x, y, z] = a.body(o.b).map(v => v / WORLD)
    if (o.left > 0 && z < .25) touching.push({x, y, r: o.r})
  }
  const before = pins.left
  pins.step(dt, touching)
  if (!before || pins.left || pins.gone) return
  say(T.strike(tenths(pins.time)))
  h.strikes++
  setTimeout(() => pins.clear(), 1400)
}

// ---- back to the sheet
/** keep: the creature lies down and is the drawing again. Otherwise it goes away, but the page remembers it. */
async function back(keep) {
  quiet = false
  const h = hero
  const s = show
  const at =
    mode === 'walk' ? [actor.x * WORLD, actor.y * WORLD, actor.yaw] : mode === 'race' ? null : h?.place || [0, 0, 0]
  if (!keep && mode !== 'race' && h?.gait && !h.guest) last = h
  if (!keep && mode === 'race' && mine) last = mine
  teach?.stop.abort()
  teach = show = null
  setMode('sink')
  buttons.screen('')
  say('')
  title(T.title)
  stage.ruler = [0, 1, 0, 0]
  stage.label = [0, .36, 12, 0]
  if (keep && h && at) {
    sink = createSink({
      stage, board, made: h, puppet: h.puppet, frame: h.frame, at, yaw: at[2], above: stage.above,
      seconds: calm ? .3 : 1.15
    })
    await until(() => sink.done)
  } else {
    board.clear()
    going = 1
    stage.gone = 0
    const c = stage.cam
    const a = {...stage.above(), t: [c.t[0], c.t[1], 0]}
    const top = Math.PI / 2
    stage.go(() => a, calm ? .3 : 1)
    await until(() => {
      stage.up = 1 - ease(clamp((stage.cam.el - c.el) / (top - c.el) * 1.1))
      going = Math.max(0, going - .09)
      return stage.up < .002 && stage.cam.el > top - .002
    })
  }
  s?.delete()
  actor?.delete()
  race?.delete()
  sink = actor = race = null
  stage.set(stage.above)
  stage.up = stage.gone = 0
  if (!keep) hero = gift = null
  setMode('draw')
  board.pen.want = 0
  choose(board.color)
  hint()
  buttons.screen('draw')
  board.dirty = true
}
let going = 0      // how much is still to be seen of a creature that goes away
/** From the empty sheet back to the creature before. */
async function bringBack() {
  const h = last
  if (!h || mode !== 'draw') return
  enter(h)
  h.guest = false
  board.strokes = h.sheet
  await walk()
}

// ---- a race: against the creature from a link, or against one's own last one
async function raceNow() {
  const L = await load()
  const a = mine
  const b = rival
  let R
  try {
    R = await part('race')
  } catch {
    rival = null
    return walk({note: T.unloaded})
  }
  actor?.delete()
  race?.delete()
  show?.delete()
  actor = show = null
  a.puppet.hidden = false
  const r = race = await R.createRace({...L, clay, stage, a, b, dressUp: workshop.dressUp})
  const here = () => race === r && mode === 'race'
  setMode('race')
  buttons.screen('')
  title([T.race])
  say(`${a.name} · ${b.name}`, true)
  stage.dir = 1
  stage.go(r.aim, calm ? .3 : 1.2)
  await sleep(calm ? 300 : 1300)
  for (const w of T.ready) {
    if (!here()) return
    title([w])
    await sleep(620)
  }
  r.start()
  say('')
  await until(() => !here() || r.over)
  if (!here()) return
  const {winner, gap} = r.result
  const [won, by] = !winner
    ? T.nobody
    : gap === null ? T.alone(winner.name) : gap > .25 ? T.won(winner.name, tenths(gap)) : T.close(winner.name)
  title([won])
  say(by)
  buttons.screen('race')
}
function countMetres() {
  if (race.running && race.t > .7) {
    title(race.runners.map(o => T.way(o.made.name, tenths(clamp(o.x, 0, parts.race.METRES)))))
  }
}
function duel() {
  mine = hero
  rival = last
  raceNow()
}
async function stroll() {
  race?.delete()
  race = rival = null
  enter(mine)
  hero.guest = false
  board.strokes = mine.sheet
  await walk()
}

// ---- links
const address = async h =>
  location.origin + location.pathname + await pack({strokes: h.strokes, name: h.name, gait: h.gait})
async function copy(id) {
  const h = id === 'racelink' ? mine : hero
  const url = h.url || await address(h)
  page.link = url
  history.replaceState(null, '', url.slice(url.indexOf('#')))
  if (touch && navigator.share) return navigator.share({title: h.name, url}).catch(() => {})
  let done = await navigator.clipboard?.writeText(url).then(() => true, () => false)
  if (!done) {
    const t = document.createElement('textarea')
    t.value = url
    document.body.append(t)
    t.select()
    try { done = document.execCommand('copy') } catch { done = false }
    t.remove()
  }
  if (done) {
    buttons.flash(id, T.copied)
  } else {
    say(T.inbar)
  }
}
/** A creature from a link: it is drawn once more, quickly, and then it walks. own: it is not from a friend, but what
    was on this page before the browser took the picture away. */
async function guest(o, own = false) {
  quiet = true
  setMode('draw')
  buttons.screen('')
  title([o.name || ' '])
  say('', true)
  stage.paint(C.tomato)
  const P = load()
  const {w, h} = stage
  const free = stage.tall ? [26, .2 * h, w - 26, .78 * h] : [.22 * w, .25 * h, .8 * w, .84 * h]
  P.catch(() => {})
  const d = {strokes: o.strokes.map(s => ({points: smooth(s.points), color: s.color}))}
  const list = placeOn(stage, d, free)
  const made = workshop.knead(o.strokes)
  await board.hand(list, {speed: calm ? 40 : 7, pause: .02})
  const m = await made
  if (!m.ok || o.gait && o.gait.off.length !== m.facts.joints) return bad(m.why === 'load' ? T.unloaded : T.badlink)
  enter({
    ...m, strokes: o.strokes, frame: workshop.grid(list).frame, name: o.name || nameFor(lang, m.facts), gait: o.gait,
    guest: !!o.gait && !own, sheet: list
  })
  board.away()
  board.strokes = list
  setMode('rise')
  title([hero.name])
  getUp(hero)
  if (!o.gait) return begin()
  await until(() => rise.done)
  try { await P } catch { return say(T.offline) }
  await walk()
}
function bad(note) {
  quiet = false
  board.clear()
  history.replaceState(null, '', ownAddress)
  setMode('draw')
  buttons.screen('draw')
  say(note, true)
}
/** What is on the page now, for the time after a reload: phones take the graphics away when they need them elsewhere.
    */
async function keep() {
  const strokes = hero?.strokes || (example.on ? [] : workshopStrokes())
  if (!strokes.length || hero?.guest) return
  sessionStorage.setItem(KEPT, await pack({strokes, name: hero?.name || '', gait: hero?.gait || null}))
}
const workshopStrokes = () => board.strokes.length ? workshop.grid(board.strokes).strokes : []
async function kept() {
  const t = sessionStorage.getItem(KEPT)
  sessionStorage.removeItem(KEPT)
  return t ? open(t) : null
}

// ---- the video
async function record() {
  let F
  try { F = await part('film') } catch { return say(T.unloaded) }
  if (mode !== 'walk') return
  const shape = touch || stage.w / stage.h < .8 ? 'tall' : 'wide'
  film = F.createFilm({
    T, clay, stage, board, set: canvas, hero, load, beside, crowdAim, flag, draw, tenths, say: t => say(t, true),
    mould: e => {
      buttons.clay($('film'))
      buttons.focus(e)
    },
    done: note => {
      film = null
      setMode('walk')
      size = ''      // it had a sheet of its own
      resize()
      walk({quick: true, note})
    }
  })
  setMode('film')
  buttons.screen('film')
  film.again(shape)
}

// ---- hands and keys
const at = e => stage.toBoard(e.clientX, e.clientY)
let finger = null
canvas.addEventListener('pointerdown', e => {
  if (e.button > 0) return
  $('name').blur()
  if (mode === 'walk') return toss()
  if (mode !== 'draw' || !document.body.classList.contains('at-draw') || finger !== null) return
  takeOver()
  gift = null
  board.still()
  if (board.full) return hint()
  finger = e.pointerId
  canvas.setPointerCapture?.(finger)
  board.pen.want = board.pen.shown = 1
  board.begin(at(e))
  e.preventDefault()
})
canvas.addEventListener('pointermove', e => {
  if (mode !== 'draw') return
  if (finger === e.pointerId) {
    board.draw((e.getCoalescedEvents?.() || []).concat(e).map(at))
  } else if (e.pointerType === 'mouse' && !example.on && !board.busy) board.hover(at(e))
})
const lift = e => {
  if (finger !== e.pointerId) return
  finger = null
  board.end()
  if (e.pointerType !== 'mouse') board.away()
}
canvas.addEventListener('pointerup', lift)
canvas.addEventListener('pointercancel', lift)
canvas.addEventListener('pointerleave', e => {
  if (e.pointerType === 'mouse' && finger === null && !example.on && !board.busy) board.away()
})
canvas.addEventListener('contextmenu', e => e.preventDefault())
document.addEventListener('gesturestart', e => e.preventDefault())
addEventListener('keydown', e => {
  const typing = document.activeElement === $('name')
  const {body} = document
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && mode === 'draw' && !example.on && board.strokes.length) {
    e.preventDefault()
    board.undo()
  } else if (e.code === 'Space' && mode === 'walk' && !typing && [body, canvas].includes(document.activeElement)) {
    e.preventDefault()
    toss()
  } else if (e.key === 'Escape' && mode === 'film') {
    film?.close()
  }
})
const press = {
  undo: () => {
    gift = null
    board.undo()
  },
  clear: () => {
    gift = null
    board.clear()
  }, any: surprise, go: learnNow, last: bringBack,
  enough: () => {
    if (!teach) return
    teach.enough ||= .01
    teach.run?.enough()
    show?.release()
  }, change: () => back(true),
  again: async () => {
    const s = show
    show = null
    s?.delete()
    setMode('rise')
    buttons.screen('')
    say('')
    stage.go(() => beside(hero, () => home(hero), {side: 80}), .7)
    rise = {step() {}, done: true}
    await begin()
  },
  practise: async () => {
    const {gait, puppet} = hero
    setMode('rise')
    buttons.screen('')
    say('')
    puppet.out = place([0, 0, 0])
    actor?.stand(...home(hero))
    rise = {step() {}, done: true}
    await begin(gait)
  },
  other: () => {
    history.replaceState(null, '', ownAddress)
    rival = null
    back(false)
  },
  another: () => {
    rival = null
    back(false)
  },
  beat: () => {
    rival = {...hero, guest: true}
    history.replaceState(null, '', ownAddress)
    back(false)
  }, ball: toss, throw: toss, link: () => copy('link'), racelink: () => copy('racelink'), rematch: raceNow, duel,
  stroll, video: record, tall: () => film?.again('tall'), wide: () => film?.again('wide'), back: () => film?.close(),
  how: () => $('answer').showModal(), close: () => $('answer').close(), rename: () => $('name').select(),
  print: async () => {
    const [{shape}, {skinOf}, {open}] = await Promise.all([import('./shape.js'), import('./skin.js'), part('print')])
    const c = shape(hero.strokes)
    open?.({...c, skin: skinOf(c), strokes: hero.strokes}, hero.gait, hero.name)
  }
}
for (const [id, f] of Object.entries(press)) $(id).onclick = () => f()
$('answer').addEventListener('click', e => { if (e.target === $('answer')) $('answer').close() })
$('name')
  .addEventListener('input', () => {
    const n = cleanName($('name').value)
    if (n) hero.name = n
    hero.url = null
    text.fit()
  })
$('name')
  .addEventListener('change', () => {
    const h = hero
    $('name').value = h.name
    text.fit()
    address(h).then(url => { h.url = url })
  })
$('name').addEventListener('keydown', e => {
  if (e.key === 'Enter') $('name').blur()
  e.stopPropagation()
})

// ---- every picture
let size = ''
function resize() {
  if (mode === 'film') {
    buttons.clay($('film'))
    film?.frame()
    return
  }
  const now = `${innerWidth}x${innerHeight}`
  const other = size && size !== now
  stage.size(innerWidth, innerHeight)
  quality.apply()
  if (size !== now) {
    size = now
    board.size()
    if (other && example.on) {
      example.drop()
      example.start()
    }
  }
  text.fit()
  buttons.clayAll()
  if (mode === 'draw') stage.set(stage.above)
}
let before = 0
let turned = 0
/** What stands on the table in each part of the way. Each gives {near: where shadows are needed, focus, ink}. */
const sheet = () => [0, 0, Math.max(stage.wide, stage.high) * .56, .2]
const scenes = {
  draw(dt, out) {
    const walking = example.puppet
    example.step(dt)
    out.push(...board.things({eyes: !(walking && example.on)}))
    if (example.puppet) out.push(...draw([example.puppet]))
    if (!board.dirty && !walking) return null      // nothing moves: the picture may stay
    board.dirty = false
    return {near: sheet(), ink: stage.up < .999}
  },
  rise(dt, out) {
    rise?.step(dt)
    if (rise && !rise.t) stand(dt)
    out.push(...board.things({eyes: (rise?.t || 9) < .07}), ...draw([hero.puppet]))
    return {
      near: stage.up < .5 ? sheet() : [rise?.t ? hero.puppet.out[12] : 0, 0, around(hero) * 1.2, .5],
      ink: stage.up < .999
    }
  },
  learn(dt, out) {
    const s = show
    if (!s) {
      stand(dt)
      out.push(...draw([hero.puppet]))
    } else {
      s.step(mode === 'learn' ? dt : Math.min(dt, .02))
      out.push(...draw(s.actors.map(a => a.puppet)))
      flag(out, hero.faces * s.flag * WORLD, -.3, s.flagLift, pop(s.flagSize))
      if (mode === 'learn' && ++turned & 1) countUp()
    }
    stage.ruler = [0, hero.faces * WORLD, -.62, 3.4]
    stage.label = [-1.06, .37, 12, lerp(stage.label[3], 1, 1 - Math.exp(-dt * 4))]
    stage.up = Math.min(1, stage.up + dt)
    const c = stage.cam.t
    return {near: [c[0], c[1] + .35, stage.tall ? 2 : 2.35, .6], focus: stage.cam.d * .97}
  },
  walk(dt, out) {
    const a = actor
    const h = hero
    stage.up = Math.min(1, stage.up + dt * 2)
    a.step(dt, steering.stick())
    a.tidyBalls(dt)
    if (a.fallen > 1.25) a.getUp()
    h.walked += dt
    const ball = a.watch?.left > 5.6 ? a.watch : null
    const seen = ball && a.body(ball.b)
    if (ball && !ball.hit && Math.hypot(...seen.map((v, i) => v - [a.x, a.y, a.z][i] * WORLD)) < .3) {
      ball.hit = true
      a.scare(.55)
    }
    a.pose(dt, {look: seen, calm: !steering.go ? 'curious' : h.walked < 2.5 ? 'glad' : 'calm'})
    bowl(dt)
    pins.things(out, color(C.cream))
    const flying = a.balls.filter(o => o.left > 0)
    if (flying.length) out.push({mesh: 'lump', of: flying.map(o => lump(a, o))})
    out.push(...draw([h.puppet]))
    if (h.walked > 7 && $('made').hidden) $('made').hidden = false
    return {near: [h.follow.x, h.follow.y, around(h) * 1.15, .5]}
  },
  race(dt, out) {
    race.step(dt)
    race.things(out, flag)
    if (++turned % 4 === 0) countMetres()
    stage.up = 1
    stage.ruler = [0, WORLD, race.line[0], race.line[1]]
    stage.label = [race.line[0] - .46, .37, 6, 1]
    return {near: race.near(), focus: stage.cam.d}
  },
  sink(dt, out) {
    if (sink) {
      sink.step(dt)
      if (!sink.done) {
        out.push(...draw([hero.puppet]))
        return {near: [...sink.shift, Math.max(stage.wide, stage.high) * .6, .4], ink: sink.shift}
      }
      stage.set(stage.above)
      stage.up = stage.gone = 0
      out.push(...board.things())
      return {near: sheet(), ink: true}
    }
    const c = stage.cam.t
    if (hero && actor && going > 0) {
      actor.pose(dt)
      const k = ease(going)
      const m = place([0, 0, 0], [1, 0, 0, 0], k)
      const x = actor.x * WORLD
      const y = actor.y * WORLD
      m[12] = x - x * k
      m[13] = y - y * k
      hero.puppet.out = m
      out.push(...draw([hero.puppet]))
    }
    return {near: [c[0], c[1], 1.6, .5], ink: true}
  }
}
scenes.fail = scenes.learn

function tick(now) {
  requestAnimationFrame(tick)
  const ms = now - before
  const dt = clamp(ms / 1000, .001, .09)
  before = now
  for (const w of waiting) {
    if (!w.f()) continue
    waiting.delete(w)
    w.ok()
  }
  if (document.hidden || mode === 'start') return
  if (mode === 'film') return film?.step(dt)
  if (!scenes[mode]) return
  stage.step(dt)
  if (stage.up < .999) board.step(dt)
  const out = []
  const scene = scenes[mode](dt, out)
  if (!scene) return quality.forget()
  const metres = mode === 'learn' || mode === 'fail' || mode === 'race'
  if (!metres && stage.label[3] > 0) {
    stage.label = [stage.label[0], stage.label[1], 12, Math.max(0, stage.label[3] - dt * 1.2)]
  }
  const {near, focus = null, ink = false} = scene
  stage.picture({things: out, near, focus, ink: stage.up < .9 && ink, time: now / 1000})
  page.frames++
  page.drawn = now
  quality.watch(ms)
}
/** The creature stands where it is and breathes. */
function stand(dt) {
  const h = hero
  const root = [0, 0, -h.rig.floor]
  h.puppet.out = lay({pos: root, turn: 0, size: 1, flat: 0, thick: 1, faces: h.faces, root})
  h.puppet.pose(h.stand, {dt, mood: mode === 'fail' ? 'dizzy' : 'curious', squash: .015 * Math.sin(before / 260)})
}
const pop = t => t >= 1 ? 1 : t <= 0 ? 0 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2
function lump(a, o) {
  const turn = [0, 1, 2, 3].map(k => a.walker.xquat[4 * o.b + k])
  const r = o.r * WORLD * Math.min(1, o.left / .25)
  return {bones: [place(a.body(o.b), turn, r)], color: color(stage.world.ball), grain: .05}
}
/** A flag on a pole, in the wind. */
function flag(out, x, y, up = 0, size = 1) {
  if (size <= 0) return
  const t = before / 1000
  const pole = place([x, y, up], qmul(qabout([1, 0, 0], .03), qabout([0, 1, 0], .04)), size)
  const cloth = place([.1, 0, .44], qmul(qabout([0, 0, 1], .09 * Math.sin(t * 2.3)), qabout([1, 0, 0], Math.PI / 2)))
  out.push({mesh: 'pole', of: [{bones: [pole], color: color(C.cream), grain: 2}]}, {
    mesh: 'flag', of: [{bones: [mul(pole, cloth)], color: color(stage.world.flag), grain: 2}]
  })
}

// ---- begin
addEventListener('resize', resize)
addEventListener('orientationchange', resize)
addEventListener('hashchange', () => {
  const other = /^#c=/.test(location.hash) && location.hash !== page.link?.slice(page.link.indexOf('#'))
  if (other || !location.hash && hero?.guest) location.reload()
})
addEventListener('error', e => page.errors.push(e.message))
addEventListener('unhandledrejection', e => page.errors.push(String(e.reason?.stack || e.reason)))
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault()
  Promise.race([keep().catch(() => {}), sleep(1500)]).then(() => sleep(300)).then(() => location.reload())
})
stage.size(innerWidth, innerHeight)
stage.set(stage.above)
choose(C.tomato)
resize()
setMode('draw')
requestAnimationFrame(tick)

const old = await kept().catch(() => null)
let sent = null
let broken = false
try { sent = old ? null : await open(location.hash) } catch { broken = true }
if (old?.gait) {
  guest(old, true)
} else if (sent) {
  guest(sent)
} else {
  buttons.screen('draw')
  if (broken) {
    bad(T.badlink)
  } else if (old || calm) {
    board.load(
      placeOn(stage, old ? {strokes: old.strokes.map(s => ({points: smooth(s.points), color: s.color}))} : DRAWINGS[0])
    )
    if (!old) gift = DRAWINGS[0]
    hint()
  } else {
    example.start()
    say(T.demo)
    hint()
  }
}
document.fonts.load('880 40px Onest').then(() => {
  text.fit()
  setTimeout(() => stockWorld(clay, T.m), 900)
})
setTimeout(() => load().catch(() => {}), 350)
