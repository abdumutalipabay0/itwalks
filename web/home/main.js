/* The front page: one robot, and everything that happens to it.  (MIT)
   dog.js  the parts and joints · model/  the meshes and the walk, from the finished dog · walk.js  the physics · stage.js  camera and places · draw.js  light */
import {BOUGHT, CLAY, EXTRA, HOT, LEGS, MODEL, PAINT, PALETTE, PARTS, SERVOS, SIZE, between, matrix, posed, tinted} from './dog.js'
import {BALL, Body, Film} from './walk.js'
import {createDraw, unpack} from './draw.js'
import {PLUG, SCENES, STOPS, ajar, apart, apartAt, byAxes, camera, cameras, corners, dipAt, dirs, layAt, meshOf, raised, rest, swing} from './stage.js'
import {ASK, DRIVE, LEGS as TURNS, ROOT, ROUND, STILL, UP, props, tale, wires} from './plug.js'
import {GLASS, PAGE, SAYS, STICK, createPhone, onGlass} from './phone.js'
import {add, clamp, cross, dot, ease, lerp, look, mix3, mul, norm, place, qabout, qinv, qmul, slerp, turnv, wrap, yawOf} from './math.js'

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)], root = document.documentElement, canvas = $('#dog'), sheet = $('#get'), paper = $('#paper'), U = .001
const calm = matchMedia('(prefers-reduced-motion: reduce)'), tall = matchMedia('(max-aspect-ratio: 9/10)'), small = Math.min(innerWidth, innerHeight) < 700 || navigator.hardwareConcurrency < 5
const kind = () => tall.matches ? 'tall' : 'wide', only = /[?&]still/.test(location.search)      // ?still: nothing moves; make/stills.mjs takes its pictures there
/** The servo in the address: a link that somebody sent keeps it. */
const asked = () => { const n = decodeURIComponent(location.hash).replace('#servo=', ''); return SERVOS.includes(n) ? n : null }
if (asked()) $('#' + asked()).checked = true

// ------------------------------------------------------------------ the window: what the words leave free belongs to the robot
const probe = Object.assign(document.createElement('div'), {style: 'position:fixed;top:0;left:0;width:100%;height:100svh;visibility:hidden;pointer-events:none'}); document.body.append(probe)
let vw = 0, vh = 0, W = 0, H = 0, dpr = 1, most = 2, draw = null, rooms = null, word = null, dirty = 3
function size() {
  vw = probe.clientWidth; vh = probe.clientHeight
  const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(Math.max(devicePixelRatio || 1, 2), most, Math.sqrt(7e6 / (W * H)))      // twice as fine as an ordinary screen shows: long edges without steps
  const w = Math.round(W * dpr), h = Math.round(H * dpr); if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h }
  const t = kind() === 'tall', box = e => { const b = e.getBoundingClientRect(); return {x: b.left, y: b.top, w: b.width, h: b.height} }, act = $('#act').offsetTop, head = $('header').getBoundingClientRect(), pad = head.left
  /** What a scene says: how far its words reach, to the right and down. */
  const said = q => { const L = $$(q + ' .say>*').flatMap(e => [...e.childNodes]).filter(n => n.nodeType === 3).flatMap(n => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()] }); return {x: Math.max(...L.map(b => b.right)), y: Math.max(...L.map(b => b.bottom))} }
  const beside = ({x, y}) => t ? {x: 14, y: y + 14, w: vw - 28, h: act - y - 34} : {x: x + 30, y: 24, w: vw - x - 60, h: act - 44}, film = beside(said('#apart')), end = beside(said('#hit')), y = Math.max(said('#box').y, head.bottom) + (t ? 16 : 28)
  // where one plugs in: the phone stands at the right, above the button, as one holds it; the dog has the rest
  const wide = Math.min(act - 44, vw * .62); $('#plug').style.setProperty('--wide', `${vw - wide * 74 / 156 - 2 * pad - 36}px`); const low = said('#plug').y
  const hp = t ? Math.min(vw * .84, (act - low) * .56) : wide, wp = hp * 74 / 156, phone = {x: vw - wp - (t ? 14 : pad + 6), y: t ? act - 14 - hp : 24 + (act - 44 - hp) / 2, w: wp, h: hp}, plug = t ? {x: 10, y: low + 6, w: vw * .84, h: (act - low) * .62} : {x: pad - 8, y: low + 10, w: phone.x - pad - 16, h: vh - 58 - low}
  word = {h: $('#parts').offsetHeight, w: Object.fromEntries(['parts', 'program', 'guide', 'list'].map(n => [n, $('#' + n).offsetWidth]))}
  rooms = {hero: box($('#place')), film, laid: {x: pad, y, w: vw - 2 * pad, h: act - (t ? 18 : 28) - y}, end: t ? {...end, h: end.h - 40} : end, plug, phone, roam: t ? {x: 4, y: low + 12, w: vw - 8, h: (phone.y - low) * 1.32} : plug}
  cams.clear(); dirty = 3
}

// ------------------------------------------------------------------ the state of things
const cams = new Map(), data = {}, here = new Set(), wired = {}
let servo = $('input[name=servo]:checked')?.value || SERVOS[0], shown = servo, pick = null, s = 0, to = 0, live = false, frozen = null, soft = 1, mj = null, body = new Film(servo), time = 0, last = 0, cam = null, set = null, view = null, pan = [0, 0]
const smooth = (t, a, b) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x) }
const sizeNow = () => pick ? between(SIZE[pick.from], SIZE[pick.to], ease(pick.t, .16, .74)) : SIZE[shown], now = () => live ? {body: body.pose, joints: body.joints} : plugged(rest(sizeNow(), dipAt(s) + story.dip))
const blend = (a, b, t) => t <= 0 ? a : t >= 1 ? b : {body: {p: mix3(a.body.p, b.body.p, t), q: slerp(a.body.q, b.body.q, t)}, joints: a.joints.map((x, i) => lerp(x, b.joints[i], t))}
/** As it is drawn: when it has walked, it finds its way back to its place. */
const drawn = () => frozen && soft < 1 ? blend(frozen, now(), ease(soft)) : now()

// ------------------------------------------------------------------ plug in anywhere: the story runs while one looks at it (plug.js), and comes and goes with the page
let clock = only ? STILL : 0, story = null, phone = null, painted = ''
/** What somebody does with the phone. held: how long the story waits for him; due: the moment it jumps to when he has tapped the right leg, and from when on it may; hand: he taps in this round; wrong: when he tapped another leg; thumb: where he pushes the stick; free: when he let go. */
const play = {round: 0, held: 0, due: null, hand: false, seen: false, wrong: [-9, -9, -9, -9], hover: -1, over: false, thumb: null, stick: [0, 0], free: -9, done: false}
const reading = () => sheet.open || paper.open, near = x => Math.abs(x - PLUG) < .07, holding = () => smooth(s, SCENES.take[0], SCENES.close[1] - .04), steered = () => !!play.thumb || time - play.free < 3
function narrate() {
  const k = smooth(s, ...SCENES.plug) * (1 - smooth(s, ...SCENES.leave)), t = tale(clock, play.held), mine = steered()
  story = {...t, there: k, roam: (1 - t.open) * k, open: t.open * k, up: t.up * k, legs: t.legs.map(l => ({...l, out: l.out * k, hot: l.hot * smooth(k, .8, .97)})), touch: {...t.touch, show: play.hand && t.touch.on !== 'knob' || mine || play.done ? 0 : t.touch.show * k}, stick: mine ? play.stick : t.stick, live: calm.matches ? play.done && mine : t.live}
}
/** The story goes on. It shows the first tap; before the second it waits for somebody who wants to do it himself, and as long as a thumb is on the stick, it is his. */
function tick(dt) {
  hover(); if (!play.thumb) play.stick = play.stick.map(v => v * Math.exp(-dt * 16))
  if (calm.matches) { const c = play.done ? DRIVE[0] : STILL; if (c !== clock || steered()) dirty = 2; clock = c; return }
  dirty = 2
  if (play.due && clock >= play.due[1]) { clock = play.due[0]; play.due = null; return }
  if (steered()) { if (clock < DRIVE[0] + .1) clock += dt; return }
  if (play.free > 0) { play.free = -9; clock = DRIVE[1] }
  if (!play.due && clock <= ASK && clock + dt > ASK && play.held < (play.over ? 6 : play.round || play.seen ? 3 : 0)) { clock = ASK; play.held += dt; return }
  clock += dt; if (clock >= ROUND) { clock = 0; Object.assign(play, {round: play.round + 1, held: 0, hand: false}) }
}
const anew = () => { clock = 0; Object.assign(play, {round: 0, held: 0, due: null, hand: false, seen: false, thumb: null, free: -9, done: false}) }
/** On its stand, and one leg swings. */
const plugged = ({body: b, joints}) => ({body: {p: add(b.p, [0, 0, UP * U], story.up), q: b.q}, joints: story.legs.reduce((j, l, i) => l.out ? swing(j, i, l.out) : j, joints)})

// ------------------------------------------------------------------ what the dog wants. The page holds the stick of its remote control: forward, sideways, turn; the walking program does the rest
const ptr = {x: 0, y: 0, on: false, at: -99, down: null, grab: null}, mind = {turn: false, go: false, since: 0, balls: 0, busy: 0, arrived: -1, halt: -9}
const OUTSIDE = ['nose', 'tail', ...[0, 1, 2, 3].flatMap(i => ['fork' + i, 'shin' + i, 'foot' + i])].map(id => PARTS.find(p => p.id === id))
/** Where it is in the picture, in pixels: [left, top, right, bottom]. */
function bounds(at = drawn()) {
  const D = sizeNow(), P = posed(at.body, at.joints, D, SIZE[shown], MODEL.dogs[shown].places), box = [1e9, 1e9, -1e9, -1e9]
  for (const part of OUTSIDE) for (const v of corners(P.get(part.id), meshOf(part, shown))) { const [x, y] = project(v); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y) }
  return box
}
const pointed = () => s < .5 && ptr.on && !ptr.grab && time - ptr.at < 7 && !reading(), reachOf = () => clamp((ptr.x - rooms.hero.x - rooms.hero.w / 2) / (rooms.hero.w * .42), -1, 1)
function want() {
  const hit = body.t - body.struck
  if (hit > 0 && hit < .9) return [0, 0, 0, 1]                    // after a ball it steps on the spot until it stands well again
  if (ptr.grab) { const b = bounds(), k = clamp((ptr.x - (b[0] + b[2]) / 2) / (b[2] - b[0]) * 1.6, -1, 1), off = wrap(cam.az + 1.35 * k - body.yaw); return Math.abs(k) < .2 ? [0, 0, 0, 0] : [Math.abs(off) < .8 ? 1 : 0, 0, clamp(off * 2.6, -1, 1), 1] }      // pulled, it comes along like a dog on a lead
  if (near(s)) return [story.stick[0], 0, story.stick[1], Math.hypot(...story.stick) > .06 ? 1 : 0]                    // as the thumb says
  if (calm.matches || time - mind.halt < 1.6 || hit > -.6 && hit <= 0) return [0, 0, 0, 0]
  let goal = 0, walk = 0
  if (s < .5) {
    if (pointed()) { const k = reachOf(); goal = cam.az + 1.35 * k; walk = Math.abs(k) > .3 ? 1 : 0 } else { const t = time - mind.since; goal = -.12 - .4 * Math.sin(t * .42); walk = 1 }      // nobody there: it strolls and shows its side
  }
  const off = wrap(goal - body.yaw), most = s < .5 ? .16 : .3; if (Math.abs(off) > most) mind.turn = true; else if (Math.abs(off) < .05) mind.turn = false
  if (Math.abs(off) > .8) walk *= .5                       // half as fast while it turns round: on the spot the larger dog would raise its nose twice as high
  const turn = mind.turn || walk ? clamp(off * 2.6, -1, 1) : 0
  return [walk, 0, turn, walk || Math.abs(turn) > .05 ? 1 : 0]
}
/** The camera goes along, so the dog keeps its place in the window; it only gets a little ahead of us, towards the pointer, and gives way when something hits it. */
let speed = [0, 0], back = 1      // back: how much further away the camera stands, because the dog turns its long side to us or raises its nose
function follow(dt) {
  const p = body.pose.p, {R, C} = dirs(cam.az), room = s < .5 ? rooms.hero : near(s) ? rooms.roam : rooms.end, b = bounds(), px = cam.S / cam.dist, ahead = pointed() ? reachOf() * Math.max(0, room.w - b[2] + b[0]) * (kind() === 'tall' ? .2 : .42) : 0
  if (!near(s)) { const y = project(cam.at)[1], need = back * Math.max((b[2] - b[0]) / (room.w * (kind() === 'tall' ? .92 : .89)), (y - b[1]) / (y - room.y - 16)), k = 1 - Math.exp(-dt / (need > back ? .1 : 1.2)); back += (Math.max(1, need) - back) * k }
  const slow = 1 - Math.exp(-dt / .5), k = 1 - Math.exp(-dt / .45), side = ((b[0] + b[2]) / 2 - room.x - room.w / 2 - ahead) / px, deep = dot([p[0] - pan[0], p[1] - pan[1], 0], C)
  const edge = kind() === 'tall' ? 16 : Math.max(18, room.w * .055), out = Math.min(0, b[0] - room.x - edge) + Math.max(0, b[2] - room.x - room.w + edge), quick = out ? out / px * (1 - Math.exp(-dt / .06)) : 0      // never over a word, never out of the window
  speed = speed.map((v, i) => v + ((body.v ? body.v[i] : 0) - v) * slow); pan = pan.map((x, i) => x + (R[i] * side + C[i] * deep) * k + R[i] * quick + speed[i] * dt)
}

// ------------------------------------------------------------------ a picture
const SOCKET = PARTS.find(p => p.id === 'hip0')
/** How far it opens while it gets other servos: at once, and shut again just before it walks on. */
const opened = t => (1 - (1 - clamp(t / .3)) ** 3) * (1 - smooth(t, .7, .97))
/** Nothing hangs under the floor: how much higher the dog flies while it is apart, m. */
const LOWEST = PARTS.filter(q => /^(foot|shin|drawer|stop|battery)/.test(q.mesh || ''))
const wayOf = (part, e, open) => e > 0 ? apart(part, e, kind() === 'tall') : ajar(part).map(v => v * open)
function risen(pose, P) {
  const e = apartAt(s), open = pick ? opened(pick.t) : 0; if (!e && !open) return 0
  let low = 0; for (const q of LOWEST) { const g = P.get(q.id); for (const c of corners({...g, p: add(g.p, turnv(pose.body.q, wayOf(q, e, open)), U)}, meshOf(q, shown))) low = Math.min(low, c[2]) } return -low
}
/** When a part lies down, 0..1. First what is printed, from the left of the picture to the right, so that nothing has to fly through what still hangs there; then what is bought; the servos last, straight into their rows. */
const FLIGHT = .3
function turnOf(part) {
  if (part.servo) return .5 + .15 * set.order.servos.indexOf(part.id) / 11
  const bought = BOUGHT.indexOf(part.id); return bought >= 0 ? .41 + .008 * bought : .4 * set.order.printed.indexOf(part.id) / (set.order.printed.length - 1)
}
function scene() {
  const items = [], t = pick ? pick.t : 0, e = apartAt(s), lay = layAt(s), open = pick ? opened(t) : 0, high = kind() === 'tall', table = qabout([0, 0, 1], cam.az), D = sizeNow(), places = MODEL.dogs[shown].places
  const pose = drawn(), P = posed(pose.body, pose.joints, D, SIZE[shown], places), whole = !e && !lay && !open && !story.open, rise = risen(pose, P), dim = lerp(.2, 1, smooth(Math.max(e, open, story.open, lay), .02, .3))
  for (const part of PARTS) {
    if (whole && part.way.deep) continue
    let {p, q, s: z} = P.get(part.id)
    const lift = raised(part) * story.open
    if (lift) { const a = e > 0 ? apart(part, e, high)[2] : 0; p = add(p, turnv(pose.body.q, [0, 0, (lift - a + Math.hypot(lift - a, 9 * e)) / 2]), U) }      // it stops half way down
    if (e > 0 || open) { p = add(p, turnv(pose.body.q, wayOf(part, e, open)), U); p[2] += rise }
    if (part.servo && pick) { const n = part.of, grow = t < .45 ? 1 - smooth(t, .04 + n * .02, .22 + n * .02) : part === SOCKET ? (t > pick.land ? 1 : 0) : smooth(t, .46 + n * .03, .62 + n * .03); if (grow < .02) continue; z = z.map(v => v * grow) }
    if (lay > 0) {
      const f = set.floor.at.get(part.id)
      if (part.way.trim || !f) { const k = 1 - smooth(lay, 0, .1); if (k < .02) continue; z = z.map(v => v * k) } else {
        const w = turnOf(part), l = ease(lay, w, w + FLIGHT)
        p = mix3(p, turnv(table, f.p), l); p[2] += Math.sin(Math.PI * l) * .11; q = slerp(q, qmul(table, f.q), l)
      }
    }
    items.push({mesh: part.servo ? shown : part.mesh === 'battery' ? 'battery2' : shown + '/' + part.mesh, m: matrix({p, q, s: z}), pal: hot(part) || (part.servo ? PAINT[shown] : null), noShadow: !!part.way.trim || whole && !!part.way.inside, dim: part.way.dark ? dim : 1})
  }
  if (story.there > 0) plugItems(items, pose.body)
  if (lay > .8) for (const id of EXTRA) { const f = set.floor.at.get(id); if (!f || id === 'phone' && s > SCENES.take[0]) continue; const k = smooth(lay, .84, .97) * (1 + .035 * (lifted[id] || 0)); if (k > .02) items.push({mesh: id, m: matrix({p: turnv(table, [f.p[0] + (1 - k) * f.c[0], f.p[1] + (1 - k) * f.c[1], f.p[2]]), q: qmul(table, f.q), s: [U * k, U * k, U * k]}), pal: null, lives: id === 'phone'}) }
  if (s > SCENES.take[0] && s < SCENES.leave[1]) phoneItems(items)
  if (pick?.from3 && t <= pick.land) {        // the one that was picked flies from its picture to its place in the leg
    const l = ease(t, 0, pick.land), g = P.get(SOCKET.id), b = {p: add(g.p, turnv(pose.body.q, ajar(SOCKET).map(v => v * open)), U), q: g.q}, a = pick.from3; b.p[2] += rise
    const p = mix3(a.p, b.p, l); p[2] += Math.sin(Math.PI * l) * .05; items.push({mesh: pick.to, m: place(p, slerp(a.q, b.q, ease(l, .2, 1)), lerp(a.k, 1, l) * U), pal: PAINT[pick.to], noShadow: l < .3})
  }
  if (live && body.ballOn) { const b = body.ball, d = Math.hypot(b.p[0] - pan[0], b.p[1] - pan[1]); if (b.p[2] > -.1 && d < 3) items.push({mesh: 'ball', m: place(b.p, b.q, BALL.r), noShadow: d > .5}) }
  return items
}
/** A leg that moves by itself is orange. */
const hot = part => { const l = story.legs[part.leg]; return l?.hot > .01 && part.link !== 'hip' ? tinted(HOT, l.hot, part.servo ? shown : null) : null }
/** The wires, their plugs, the stand. */
function plugItems(items, b) {
  const own = wired[shown]; if (!own) return
  const at = (p, z = 1, k = 1) => ({p: add(b.p, turnv(b.q, p), U), q: b.q, s: [U * k, U * k, U * k * z]}), grown = n => smooth(s, SCENES.close[1] - .3 + n * .014, SCENES.close[1] - .06 + n * .014), low = .22 + .78 * story.open
  if (story.open > .03) own.lines.forEach((line, n) => {
    const k = grown(n); if (k <= 0) return
    const h = n % 3 === 1 ? story.legs[n / 3 | 0].hot : 0, pal = h > .01 ? tinted(HOT, h) : null, i = k * (line.length - 1), a = line[Math.floor(i)], c = line[Math.ceil(i)], e = mix3(a, c, i % 1)
    items.push({mesh: shown + '/wire' + n, m: matrix(at([0, 0, ROOT * (1 - low)], low)), pal, part: k, fat: 1.9 * h}, {mesh: shown + '/end', m: matrix(at([e[0], e[1], ROOT + (e[2] - ROOT) * low], 1, 1 + .4 * h)), pal})      // its wire is twice as thick, up to the plug
  })
  if (story.up > .01) { const foot = smooth(story.up, 0, .3); items.push({mesh: shown + '/stand', m: matrix({p: [0, 0, 0], q: [1, 0, 0, 0], s: [U * foot, U * foot, U * story.up]}), pal: null, noShadow: foot < .6}) }
}
/** The phone: from its place on the floor into the hand, and away. Its place in the window decides, not in the room. */
function phoneItems(items) {
  const f = set.floor.at.get('phone'), k = set.floor.k, h = holding(), g = smooth(s, ...SCENES.leave), r = rooms.phone, from = [rooms.laid.x + rooms.laid.w / 2 + f.x * k, rooms.laid.y + set.floor.H / 2 + f.y * k], x = lerp(from[0], r.x + r.w / 2, smooth(s, SCENES.take[0], 2.74)), y = lerp(from[1], r.y + r.h / 2, h) + g * g * vh * 1.1, high = Math.exp(lerp(Math.log(.156 * k), Math.log(r.h), h)), deep = cam.S * .156 / high
  const F = norm([0, 1, 2].map(i => cam.at[i] - cam.eye[i])), R = norm(cross(F, [0, 0, 1])), T = cross(R, F), p = [0, 1, 2].map(i => cam.eye[i] + deep * (F[i] + (x - cam.cx) / cam.S * R[i] - (y - cam.cy) / cam.S * T[i]))
  const q = qmul(byAxes(R, T, F.map(v => -v)), qmul(qabout([0, 1, 0], -.16 * h), qabout([1, 0, 0], -.06 * h))); phone.q = q; phone.p = p
  items.push({mesh: 'phone', m: place(p, q, U), pal: null, lives: true, noShadow: h > .2})
}
const knob = () => [STICK.x - story.stick[1] * STICK.way, STICK.y - story.stick[0] * STICK.way]
/** The robot on the phone, and the page around it: painted when something on them is another than before. */
function page() {
  if (s < 1.5 || s > SCENES.leave[1]) return
  const S = SIZE[shown], what = story.page === 'what', c = set.pages[what ? 'what' : 'drive'], fine = Math.min(2, rooms.phone.w * GLASS[0] / 74 / PAGE[0] * dpr * 1.15), grid = PAGE.map(v => Math.round(v * fine)), v = eyes(c, ...PAGE), see = p => { const [x, y, z] = [0, 1, 2].map(i => v.view[i] * p[0] + v.view[4 + i] * p[1] + v.view[8 + i] * p[2] + v.view[12 + i]); return [c.cx - c.S * x / z, c.cy + c.S * y / z] }
  if (what) phone.dots = spread(LEGS.map(({f, s: d}) => see([(f * S.x + .88 * (S.knee[0] + S.sole[0])) * U, d * (S.y + .88 * S.out) * U, (S.stand + .88 * (S.knee[1] + S.sole[1])) * U])))
  const pose = what || !live ? rest(S) : {body: {p: [0, 0, body.pose.p[2]], q: [1, 0, 0, 0]}, joints: body.joints}, key = [shown, story.page, ...grid, ...story.legs.map(l => l.known.toFixed(2)), ...what ? [] : pose.joints.map(x => x.toFixed(3))].join()
  if (key !== painted) {
    painted = key; const P = posed({p: add(pose.body.p, [0, 0, what ? .03 : 0]), q: pose.body.q}, pose.joints, S, S, MODEL.dogs[shown].places)
    const items = PARTS.filter(q => !q.way.deep).map(q => ({mesh: q.servo ? shown : shown + '/' + q.mesh, m: matrix(P.get(q.id)), dim: q.way.dark ? .2 : 1, noShadow: !!q.way.inside, pal: what ? tinted(CLAY, 1 - (q.leg < 0 ? Math.min(...story.legs.map(l => l.known)) : story.legs[q.leg].known)) : null}))
    draw.frame({view: v.view, proj: v.proj, eye: c.eye, items, focus: [0, 0, .34], high: .22, light: c.light, az: c.az, palette: PALETTE, print: shown, into: grid})
  }
  const n = (S.nose + S.shin * .1) * U, w = .001 * S.shin, arrow = what && [[n, .11], [n + .32 * w, .11], [n + .32 * w, .27], [n + .7 * w, 0], [n + .32 * w, -.27], [n + .32 * w, -.11], [n, -.11]].map(([a, b]) => see([a, b * w, 0])), tip = arrow && see([n + .8 * w, 0, 0])
  const on = story.touch.on === 'knob' ? knob() : phone.dots[story.touch.on], waits = clock === ASK && !calm.matches ? .5 - .5 * Math.cos(play.held * 5.46) : 0, much = calm.matches ? 0 : 13
  const touch = on && {x: on[0], y: on[1], r: clamp(20 * PAGE[0] / (rooms.phone.w * GLASS[0] / 74), 24, 38), show: story.touch.show, press: story.touch.press}
  const image = phone.paint({page: story.page, done: story.done, touch, stick: [-story.stick[1], story.stick[0]], front: arrow && {shape: 'M' + arrow.map(q => q.map(x => x.toFixed(1))).join('L') + 'Z', x: Math.max(32, tip[0]), y: tip[1] + 26},
    dots: phone.dots.map(([x, y], i) => { const a = story.taps[i], w = time - play.wrong[i]; return {x: x + (w < 1 ? much * Math.sin(w * 40) * Math.exp(-6 * w) : 0), y, full: story.legs[i].known, big: 1 + .12 * waits + .1 * (play.hover === i), press: story.there * Math.max(smooth(a, -.06, .03) * (1 - smooth(a, .16, .34)), w < 1 ? 1 - smooth(w, .1, .3) : 0), rings: story.there ? clamp(a / .55) : 0} })}, fine); if (image) draw.setPage(image)
}
/** Two buttons that are close to each other move apart, as on the real page. */
const spread = on => { for (let n = 0; n < 14; n++) for (let i = 0; i < on.length; i++) for (let k = 0; k < i; k++) { const d = [on[i][0] - on[k][0], on[i][1] - on[k][1]], l = Math.hypot(...d) || 1, miss = (70 - l) / 2; if (miss > 0) for (const x of [0, 1]) { on[i][x] += d[x] / l * miss; on[k][x] -= d[x] / l * miss } } return on }
const project = v => { const x = view[0] * v[0] + view[4] * v[1] + view[8] * v[2] + view[12], y = view[1] * v[0] + view[5] * v[1] + view[9] * v[2] + view[13], z = -(view[2] * v[0] + view[6] * v[1] + view[10] * v[2] + view[14]); return [cam.cx + cam.S * x / z, cam.cy - cam.S * y / z] }
function aim() {
  const k = kind(); set = cams.get(shown); if (!set) { cams.set(shown, set = cameras(rooms, k, shown, word, k === 'tall' ? 28 : 40)); labels() }
  cam = camera(set, s, (pick ? 1 + .22 * opened(pick.t) : 1) * back, story.roam); const at = live ? pan : frozen ? frozen.pan.map(v => v * (1 - ease(soft))) : [0, 0]
  for (const v of [cam.eye, cam.at, cam.focus]) { v[0] += at[0]; v[1] += at[1] }
  if (pick) { const a = drawn(), k = risen(a, posed(a.body, a.joints, sizeNow(), SIZE[shown], MODEL.dogs[shown].places)); cam.eye[2] += k; cam.at[2] += k }      // the camera goes up with it
  ({view, proj: cam.proj} = eyes(cam, W, H))
}
/** What a camera sees in a window of w x h. */
function eyes(c, w, h) {
  const near = Math.max(.08 * c.dist, Math.min(c.dist - 3, c.S * .1 / rooms.phone.h)), far = Math.min(6 * c.dist, c.dist + 6)
  return {view: look(c.eye, c.at), proj: new Float32Array([2 * c.S / w, 0, 0, 0, 0, 2 * c.S / h, 0, 0, 1 - 2 * c.cx / w, 2 * c.cy / h - 1, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0])}
}
const lampAside = () => ease(s, 1.2, 1.6) * (1 - ease(s, 2.3, 2.75))
function render() { page(); reach(); draw.frame({glass: MODEL.print.phone, view, proj: cam.proj, eye: cam.eye, items: scene(), focus: cam.focus, high: cam.high, light: cam.light, az: cam.az, palette: PALETTE, top: 1 - lampAside(), print: shown}) }

// ------------------------------------------------------------------ words: here or gone, and none of them moves
const tags = ['parts', 'program', 'guide', 'list'].map(n => [n, $('#' + n)]), WORDS = [['#hero', -1, .05], ['#apart', .16, 1.25], ['#box .say', 1.5, 2.3], ['#plug', 2.6, 3.4], ['#hit', 3.86, 99]].map(([q, a, b]) => [$(q), a, b]), TAGS = {parts: [1.38, 2.46], list: [1.8, 2.2], program: [1.8, 2.16], guide: [1.8, 2.16]}
let told = ''
/** The names over the things on the floor. Guide and list are links; each reaches over its whole sheet. */
function labels() {
  for (const [n, el] of tags) {
    const [x, y] = set.floor.names[n].map((v, i) => v + (i ? rooms.laid.y : rooms.laid.x)), a = el.firstElementChild, f = set.floor.at.get(n), k = set.floor.k; el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
    if (a && f) for (const [q, v] of Object.entries({l: rooms.laid.x + rooms.laid.w / 2 + (f.x - f.w / 2) * k - x, t: rooms.laid.y + set.floor.H / 2 + (f.y - f.h / 2) * k - y, w: f.w * k, h: f.h * k})) a.style.setProperty('--' + q, v.toFixed(1) + 'px')
  }
}
const lifted = {guide: 0, list: 0}
function words() {
  const on = [...WORDS.map(([el, a, b]) => [el, s >= a && s < b]), ...tags.map(([n, el]) => [el, s >= TAGS[n][0] && s < TAGS[n][1]])], key = on.map(q => +q[1]).join('')
  if (key === told) return
  told = key; for (const [el, y] of on) el.classList.toggle('on', y)
  const end = on[WORDS.length - 1][1]; if (end !== root.classList.contains('end')) { root.classList.toggle('end', end); if (end) mind.arrived = time; if (document.activeElement === $('#next') && end) $('#throw').focus({preventScroll: true}) }
}

// ------------------------------------------------------------------ time
const alive = () => !pick && (s < .05 && to < .06 || s > SCENES.stand + .06 || !only && near(s) && near(to) && story.live)
function wake(on) {
  if (on === live) return
  if (on) { body.reset(); pan = [0, 0]; speed = [0, 0]; frozen = null; soft = 1; mind.turn = false; mind.since = time; live = true } else { if (mind.halt > 0) mind.halt = -9; const n = now(); frozen = {...n, pan, long: .4 + .3 * Math.abs(yawOf(n.body.q))}; soft = calm.matches ? 1 : 0; live = false; ptr.down = ptr.grab = null; body.pull = null; root.classList.remove('near', 'grab') }
}
function enliven(name) { const old = body; try { body = mj && data[name] ? new Body(mj, name, data[name]) : new Film(name, data[name]) } catch (e) { console.info('Without physics: ' + e.message); mj = null; body = new Film(name, data[name]) } old.free(); pan = [0, 0]; speed = [0, 0] }
async function choose(name) {
  if (name === servo) return
  servo = name; tell(); mind.busy = time; history.replaceState(null, '', '#servo=' + name)
  if (!root.classList.contains('live') || !root.classList.contains('film')) return      // no 3D, or not yet: the download follows all the same
  await fetchDog(name).catch(() => {}); if (servo !== name || !here.has(name) || shown === name && !pick) return
  if (pick) { pick.t = 1; settlePick() }
  if (s > .1) { shown = name; enliven(name); dirty = 3; return }
  aim(); wake(false)
  // the picture of the servo is on the page, the servo flies in the scene: it starts where the picture lies, as large as it is there
  const b = $(`#${name}+img`).getBoundingClientRect(), r = ray(b.left + b.width / 2, b.top + b.height * .55), d = cam.dist * .8, m = MODEL.things.meshes[name], q = qabout([0, 0, 1], cam.az + Math.PI / 2 - .5), k = b.height * .62 / 48 * d / cam.S / U, c = turnv(q, [0, 1, 2].map(i => (m.lo[i] + m.hi[i]) / 2 * k * U))
  pick = {t: 0, to: name, from: shown, long: calm.matches ? .01 : 1.25, land: .54, from3: {p: [0, 1, 2].map(i => cam.eye[i] + r[i] * d - c[i]), q, k}}; dirty = 3
}
function settlePick() { shown = pick.to; enliven(pick.to); pick = null; mind.busy = time }
/** A machine that cannot keep up gets fewer pixels and plainer light, not fewer pictures: step by step, until it is quick enough. If that helps nothing, the browser itself shows only thirty a second, to save its battery, and everything stays as it was. */
const LEVELS = [[2, true], [1.7, true], [1.7, false], [1.4, false], [1.15, false], [1, false]]
let slow = 0, seen = 0, level = 0, took = 0, sum = 0, many = 0
function pace(ms) {
  if (level < 0 || ++seen < 30 || ms > 400) return
  sum += ms; many++; slow = ms > 21 ? slow + (ms > 45 ? 3 : 1) : Math.max(0, slow - .3); if (many > 90) { sum = ms; many = 1 }
  if (slow < 16 || level >= LEVELS.length - 1) return
  const now = sum / many; if (level > 1 && now > .9 * took && now < 37) { level = -1; most = 2; draw.plain(false) } else { if (level < 2) took = now; [most] = LEVELS[++level]; draw.plain(!LEVELS[level][1]) }
  slow = seen = sum = many = 0; size()
}
function frame(ms) {
  requestAnimationFrame(frame)
  const gone = ms - last, dt = Math.min(.05, gone / 1000 || .016); last = ms; time += dt
  // the film runs at its own pace, however fast somebody scrolls: one has to see it come apart
  const d = to - s; if (Math.abs(d) > .0004) { const v = (s > 2.02 && s < 3.1 ? .84 : .62) * Math.max(1, Math.abs(d) ** 1.4); s = calm.matches ? to : s + clamp(d * (1 - Math.exp(-dt * 8)), -v * dt, v * dt); dirty = 2 }
  if (pick) { pick.t = Math.min(1, pick.t + dt / pick.long); if (pick.t > .42) shown = pick.to; dirty = 2; if (pick.t >= 1) settlePick() }
  if (s > PLUG - .16 && s < PLUG + .07 && near(to)) { if (!reading()) tick(dt) } else { play.thumb = null; if (Math.abs(s - PLUG) > .8) anew() }
  for (const n in lifted) { const on = s > 1.8 && s < 2.2 && $(`#${n} a`).matches(':hover,:focus-visible') ? 1 : 0, d = on - lifted[n]; if (d) { lifted[n] = Math.abs(d) < .02 ? on : lifted[n] + d * (1 - Math.exp(-dt * 14)); dirty = 2 } }
  narrate()
  if (soft < 1) { soft = Math.min(1, soft + dt / (frozen?.long || .45)); dirty = 2 }
  if ((!live || near(s)) && back > 1) { back = Math.max(1, 1 + (back - 1) * Math.exp(-dt * 5) - .001); dirty = 2 }
  wake(alive()); aim()
  if (live) {
    if (ptr.grab) { const g = ptr.grab, r = ray(ptr.x, ptr.y), p = [0, 1, 2].map(i => cam.eye[i] + r[i] * g.far(r)); p[2] = Math.max(.03, p[2]); body.pull = {at: g.at, to: p} } else body.pull = null
    itself()
    if (!calm.matches || ptr.grab || body.ballOn || dirty > 0) { body.run(dt, want); follow(dt); aim(); dirty = Math.max(dirty, 1) }
  }
  if (dirty > 0) { dirty--; render(); words(); pace(gone) }
}
/** Balls that nobody threw: one in the first window, so that one sees what it can take; and one when somebody comes to the last. It stops and stands before they come. */
function itself() {
  if (calm.matches || reading() || !(body instanceof Body)) return
  if (near(s)) return                       // here the thumb leads
  if (mind.halt > 0 && time - mind.halt > .75) { mind.halt = -9; return toss() }
  if (s < .05) { const busy = Math.max(mind.busy, ptr.down ? time : 0, began - .1); if (!mind.balls && mind.halt < 0 && time - busy > 1.9 && !ptr.grab && !document.activeElement?.matches('input:focus-visible')) mind.halt = time } else if (mind.arrived >= 0 && time - mind.arrived > .5) { mind.arrived = -1; mind.halt = time }
}

// ------------------------------------------------------------------ hands
const ray = (x, y) => { const f = norm([0, 1, 2].map(i => cam.at[i] - cam.eye[i])), r = norm(cross(f, [0, 0, 1])), u = cross(r, f), a = (x - cam.cx) / cam.S, b = -(y - cam.cy) / cam.S; return norm([0, 1, 2].map(i => f[i] + a * r[i] + b * u[i])) }
/** Where a line from the eye meets the dog: the body, or roughly its legs. */
function touches(x, y, loose = 1) {
  if (!live) return null
  if (near(s)) { const b = rooms.phone; if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return null }      // the phone stands in front of it
  const r = ray(x, y), {p, q} = body.pose, iq = qinv(q), o = turnv(iq, [0, 1, 2].map(i => cam.eye[i] - p[i])).map(v => v / U), d = turnv(iq, r)
  let best = null
  for (const [c, h] of [[[0, 0, 3], [158, 52, 41]], [[110, 0, -70], [62, 116, 110]], [[-130, 0, -70], [62, 116, 110]]]) {
    let a = -1e9, b = 1e9; for (let i = 0; i < 3; i++) { const k = h[i] * loose, t1 = (c[i] - k - o[i]) / d[i], t2 = (c[i] + k - o[i]) / d[i]; a = Math.max(a, Math.min(t1, t2)); b = Math.min(b, Math.max(t1, t2)) }
    if (a < b && b > 0 && (!best || a < best.t)) best = {t: a}
  }
  if (!best) return null
  const at = o.map((v, i) => (v + d[i] * best.t) * U), far = [.13, .05, .03]
  return {at: at.map((v, i) => clamp(v, i === 2 ? -.01 : -far[i], far[i])), t: best.t * U}
}
const free = e => !reading() && !e.target.closest?.('label,button,a,dialog,input,#glass')
/** A ball: square into the middle of the flank, from the side where no words stand, in a high window now from the one side, now from the other. Or to the place that somebody touched. */
let turns = 0
function toss(x, y) {
  if (!live) return
  const {R, C} = dirs(cam.az), {p, q} = body.pose, side = turnv(q, [0, 1, 0]), k = turns++, right = Math.sign(dot(side, R)) || 1
  let flank = kind() === 'tall' && k % 2 ? -right : right, ahead = [.035, -.045, 0][k % 3]
  const h = x === undefined ? null : touches(x, y, 1.1); if (h) { flank = Math.sign(dot(side, C)) || 1; ahead = clamp(h.at[0], -.06, .06) }
  const at = add(p, turnv(q, [ahead, flank * .05, .012])), from = add(add(at, side, flank * BALL.far), C, .15); from[2] = .09
  body.throwBall(from, at); mind.balls++; dirty = 2
}
// The phone: a tap on a ring, a thumb on the stick. Two elements lie over it, so that the browser knows where one can press, and where a finger that goes up does not scroll.
const glass = Object.assign(document.createElement('div'), {id: 'glass', hidden: true}), grip = Object.assign(document.createElement('div'), {id: 'grip'}); glass.setAttribute('aria-hidden', 'true'); glass.append(grip); document.body.append(glass)
const onWindow = p => project(add(phone.p, turnv(phone.q, onGlass(p)), U)), onPage = e => { const q = qinv(phone.q), o = turnv(q, add(cam.eye, phone.p, -1)).map(v => v / U), d = turnv(q, ray(e.clientX, e.clientY)), k = (GLASS[2] - o[2]) / d[2]; return [((o[0] + k * d[0]) / GLASS[0] + .5) * PAGE[0], (.5 - (o[1] + k * d[1]) / GLASS[1]) * PAGE[1]] }
let placed = ''
function reach() {
  const on = near(s) && !only; let is = ''
  if (on && phone.p) { const c = [[0, 0], [PAGE[0], 0], PAGE, [0, PAGE[1]]].map(onWindow), x = Math.min(...c.map(p => p[0])), y = Math.min(...c.map(p => p[1])), [a, b] = onWindow([STICK.x, STICK.y]), r = Math.max(24, Math.hypot(a - onWindow([STICK.x + STICK.r, STICK.y])[0], 0)); is = [x, y, Math.max(...c.map(p => p[0])) - x, Math.max(...c.map(p => p[1])) - y, a - x - r, b - y - r, 2 * r].map(v => v.toFixed(0)).join('px ') + 'px ' + story.page }
  if (is === placed) return
  placed = is; glass.hidden = !is; if (!is) return
  const [x, y, w, h, a, b, r] = is.split(' '); Object.assign(glass.style, {left: x, top: y, width: w, height: h}); Object.assign(grip.style, {left: a, top: b, width: r, height: r, display: story.page === 'drive' ? '' : 'none'})
}
/** The ring under a finger: a small phone has small rings, so it need not be exact. */
function ringAt(e) { if (story.page !== 'what') return -1; const [x, y] = onPage(e), d = phone.dots.map((p, i) => story.legs[i].known > .5 ? 1e9 : Math.hypot(p[0] - x, p[1] - y)), i = d.indexOf(Math.min(...d)); return d[i] < Math.max(44, 24 * PAGE[0] / rooms.phone.w) ? i : -1 }
/** Where the mouse is, also when it lay there before the phone came. */
function hover() { const b = rooms.phone; play.over = ptr.on && ptr.x > b.x && ptr.x < b.x + b.w && ptr.y > b.y && ptr.y < b.y + b.h; play.hover = play.over && !glass.hidden ? ringAt({clientX: ptr.x, clientY: ptr.y}) : -1; glass.style.cursor = play.hover < 0 ? '' : 'pointer' }
glass.onclick = e => {
  const i = ringAt(e); play.seen = true; if (i < 0 || play.due) return
  if (calm.matches) { if (i === 0) play.done = play.hand = true; return }
  const now = TURNS.find(([, a, tap]) => clock > a + .05 && clock < tap); if (!now) return
  if (now[0] === i) { play.hand = true; play.due = [now[2], now[1] + .33] } else { play.wrong[i] = time; play.held = Math.min(play.held, 1) }
}
const push = e => { const [x, y] = onPage(e), a = [(x - STICK.x) / STICK.way, (STICK.y - y) / STICK.way], l = Math.max(1, Math.hypot(...a)); play.stick = [a[1] / l, -a[0] / l] }
grip.onpointerdown = e => { if (e.button || clock > DRIVE[1] + .6 && !calm.matches) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); play.thumb = e.pointerId; clock = Math.min(clock, DRIVE[1]); push(e) }
grip.onpointermove = e => { if (play.thumb === e.pointerId) push(e) }
grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = e => { if (play.thumb === e.pointerId) { play.thumb = null; play.free = time } }
grip.onclick = e => e.stopPropagation()

// A finger that goes up or down always scrolls, wherever it starts: the browser takes it (touch-action) and tells us with pointercancel. A tap throws, a pull to the side pulls.
const on = (e, f) => addEventListener(e, f, {passive: true})
let fingers = 0
on('pointerdown', e => {
  if (!cam || !e.isPrimary || e.button || !free(e)) return
  Object.assign(ptr, {x: e.clientX, y: e.clientY, at: time, on: e.pointerType === 'mouse'}); mind.busy = time
  const h = touches(e.clientX, e.clientY, e.pointerType === 'mouse' ? 1 : 1.12); ptr.down = h ? {id: e.pointerId, x: e.clientX, y: e.clientY, h} : null
})
on('pointermove', e => {
  if (!cam || e.pointerType !== 'mouse' && e.pointerId !== ptr.down?.id) return
  Object.assign(ptr, {x: e.clientX, y: e.clientY, at: time, on: e.pointerType === 'mouse'})
  const d = ptr.down; if (d?.h && !ptr.grab && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) { const h = d.h, f = norm([0, 1, 2].map(i => cam.at[i] - cam.eye[i])), w = h.t * dot(ray(d.x, d.y), f); ptr.grab = {at: h.at, far: r => w / dot(r, f)}; root.classList.add('grab') }
  if (!d && e.pointerType === 'mouse') root.classList.toggle('near', !!(free(e) && touches(e.clientX, e.clientY)))
})
const leave = () => { ptr.down = null; if (ptr.grab) { ptr.grab = null; ptr.at = time - 5; root.classList.remove('grab') } }
on('pointerup', e => { const d = ptr.down; if (d?.id === e.pointerId) { if (!ptr.grab && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 8) toss(d.x, d.y); leave() } })
on('pointercancel', leave); on('blur', leave); document.addEventListener('pointerleave', () => { ptr.on = false })
document.addEventListener('dragstart', e => e.preventDefault())

// ------------------------------------------------------------------ along the page: it comes to rest only where something is to be seen, one scene further for every push
let ride = 0, stop = 0, still_ = 0
const top = x => Math.min(document.documentElement.scrollHeight - innerHeight, STOPS[x] * vh), scroll = () => { to = Math.min(scrollY / vh, STOPS.at(-1)) }
function go(n, long) {
  const goal = top(n), from = scrollY, me = ++ride; stop = n; let t0 = 0; long ||= 500 + 700 * Math.min(1.2, Math.abs(goal - from) / vh)
  if (calm.matches || Math.abs(goal - from) < 2) return scrollTo(0, goal)
  const step = t => { if (me !== ride) return; t0 ||= t; const k = Math.min(1, (t - t0) / long); scrollTo(0, from + (goal - from) * (k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2)); if (k < 1) requestAnimationFrame(step); else ride = 0 }
  requestAnimationFrame(step)
}
function settle() {
  if (fingers || ride && document.visibilityState === 'visible' && riding() || !root.classList.contains('live') || only) return
  const y = scrollY, near = STOPS.findIndex((_, i) => Math.abs(top(i) - y) < 3); if (near >= 0) return void (stop = near)
  const d = y - top(stop); if (Math.abs(d) < vh * .03) return go(stop, 250)
  let n = stop; if (d > 0) while (n < STOPS.length - 1 && top(n) < y) n++; else while (n > 0 && top(n) > y) n--
  go(n)
}
let moved = 0; const riding = () => performance.now() - moved < 60 && ride > 0
on('scroll', () => { scroll(); moved = performance.now(); clearTimeout(still_); still_ = setTimeout(settle, 170) }); on('resize', () => { size(); scroll(); if (draw) aim() })
for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) on(e, () => { ride = 0 })
on('touchstart', e => { fingers = e.touches.length }); for (const e of ['touchend', 'touchcancel']) on(e, x => { fingers = x.touches.length; clearTimeout(still_); still_ = setTimeout(settle, 170) })
$('#next').onclick = e => { e.preventDefault(); go(Math.min(STOPS.length - 1, STOPS.findIndex((_, i) => top(i) >= scrollY - 3 && i >= stop) + 1)) }
// who comes with the keyboard sees what has the focus
addEventListener('focusin', e => { if (!root.classList.contains('film') || !e.target.matches?.(':focus-visible')) return; const p = e.target.closest('#hero') ? 0 : e.target.closest('#box') ? 2 : e.target.closest('footer') ? STOPS.length - 1 : -1; if (p >= 0) { ride = 0; stop = p; scrollTo({top: top(p), behavior: 'instant'}) } })
for (const i of $$('input[name=servo]')) i.addEventListener('change', () => choose(i.value))
addEventListener('hashchange', () => { if (asked()) { $('#' + asked()).checked = true; choose(asked()) } })
$('#throw').onclick = () => toss()

// ------------------------------------------------------------------ the guide and the list, large: the same sheets as in the download (make/sheets.mjs)
const sheets = {}
for (const a of $$('#guide a,#list a')) a.onclick = async e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || !paper.showModal) return
  e.preventDefault(); const at = new URL(a.href), inside = paper.firstElementChild, room = inside.shadowRoot || inside.attachShadow({mode: 'open'}); room.replaceChildren(); paper.setAttribute('aria-label', a.textContent); paper.showModal(); paper.focus()
  try {
    const t = await (sheets[at.pathname] ||= fetch(at.pathname).then(r => { if (!r.ok) throw new Error(at.pathname); return r.text() })), d = new DOMParser().parseFromString(t, 'text/html'), part = d.querySelector(at.hash)
    for (const i of part.querySelectorAll('img')) i.src = new URL(i.getAttribute('src'), at)
    for (const l of part.querySelectorAll('a[href]')) { l.href = new URL(l.getAttribute('href'), at); l.target = '_blank'; l.rel = 'noopener' }
    room.replaceChildren(d.querySelector('style'), Object.assign(document.createElement('style'), {textContent: '.sheet{padding-top:12px}.sheet h1{padding:0}'}), part); inside.scrollTop = 0
  } catch { sheets[at.pathname] = null; location.href = at }
}

// ------------------------------------------------------------------ the two ways to get it
const WISH = {MG996R: 'with a camera', DS3235: 'with longer legs'}      // the MG996R already lifts as much as it can: longer legs are too much for it
function tell() { for (const e of $$('[data-servo]')) e.textContent = servo; $('[data-wish]').textContent = WISH[servo]; $('#other').hidden = servo !== 'DS3235'; $('#cost').textContent = MODEL.dogs[servo].cost; $('#zip').href = `dog/${servo}.zip`; $('#zip').download = `robot-dog-${servo}.zip`; $('#load').href = 'flash.html#dog-' + servo.toLowerCase(); for (const n of ['guide', 'list']) $(`#${n} a`).href = `dog/${servo}.html#${n}` }
$('#open').onclick = () => { $('#open').focus({preventScroll: true}); if (!sheet.open) sheet.showModal(); sheet.focus() }      // closing gives the focus back to whoever had it
for (const d of [sheet, paper]) { d.addEventListener('click', e => { if (e.target === d || e.target.closest('.close')) d.close() }); d.addEventListener('close', () => { mind.busy = time }) }
if (navigator.share && matchMedia('(pointer: coarse)').matches) { $('#send').hidden = false; $('#send').onclick = () => navigator.share({title: document.title, url: location.origin + location.pathname + '#servo=' + servo}).catch(() => {}) }
for (const b of $$('[data-copy]')) b.onclick = async () => {
  const what = b.querySelector('.what'), t = what.textContent.trim()
  try { await navigator.clipboard.writeText(t) } catch { getSelection().selectAllChildren(what); document.execCommand?.('copy') }
  b.classList.add('done'); $('#said').textContent = 'Copied'; clearTimeout(b.wait); b.wait = setTimeout(() => { b.classList.remove('done'); $('#said').textContent = '' }, 2000)
}

// ------------------------------------------------------------------ the beginning: the still stands there; the live dog takes its place in the same pose
const file = (f, how) => fetch(new URL('model/' + f, import.meta.url)).then(r => { if (!r.ok) throw new Error('no ' + f); return how(r) }), packed = f => file(f, r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
const coming = {}
/** The shapes of a dog, and then what is printed on its things. */
const fetchDog = n => coming[n] ||= packed(n + '.bin.gz').then(b => { const raw = unpack(MODEL.dogs[n], b), w = wired[n] = wires(n); draw.load(MODEL.dogs[n], raw, n + '/'); draw.load(w.model, w.bytes, n + '/'); here.add(n) })
/** How it walks. */
const steps = n => file(n + '.json', r => r.json()).then(d => { data[n] ||= d })
const paint = n => file(n + '.webp', r => r.blob()).then(createImageBitmap).then(b => { draw.setPrint(n, b); dirty = Math.max(dirty, 2) }).catch(() => {})
let began = 0
async function begin() {
  tell(); narrate()
  if (typeof DecompressionStream === 'undefined' || !(draw = createDraw(canvas, {small}))) throw new Error('no 3D here')
  if (draw.poor) { most = .6; level = -1; size() }          // without a graphics card: few points from the start
  phone = Object.assign(createPhone($('#logo')), {dots: []})
  size(); scroll(); s = to; stop = Math.max(0, STOPS.findIndex((_, i) => top(i) >= scrollY - 3))
  await Promise.all([packed('things.bin.gz').then(b => { draw.load(MODEL.things, unpack(MODEL.things, b)); draw.load(...props()) }), fetchDog(servo), steps(servo).catch(() => {}), ...['700', '500'].map(w => document.fonts.load(w + ' 20px "Instrument Sans"').catch(() => {}))]); if (!here.has(servo)) await fetchDog(servo)
  size(); shown = servo; enliven(servo); mind.since = 0
  if (only) await Promise.all(SERVOS.map(n => fetchDog(n).then(() => paint(n))))
  aim(); render(); words(); $('#still').remove(); root.classList.add('live'); window.ok = performance.now()
  if (only) return
  requestAnimationFrame(t => { last = t; frame(t) })
  const idle = () => (window.requestIdleCallback || (f => setTimeout(f, 200)))(async () => {
    const walks = Promise.all(SERVOS.map(steps)); paint(servo)
    if (navigator.connection?.saveData !== true) try { const m = (await import('./physics.js')).mujoco; const [f] = await Promise.all([m(), walks]); mj = f; swap() } catch (e) { console.info('Without physics: ' + e.message) }
    for (const n of SERVOS) if (n !== servo) { await fetchDog(n).catch(() => {}); paint(n) } 
  })
  document.readyState === 'complete' ? idle() : addEventListener('load', idle, {once: true})
}
/** The physics has come: it goes on from the middle of the step. */
function swap() { root.classList.add('ball'); began = time; if (pick || body.servo !== shown) return; const film = body, at = pan, v = speed; enliven(shown); if (live && body instanceof Body) { body.take(film); pan = at; speed = v } }
canvas.addEventListener('webglcontextlost', () => { live = false; root.classList.remove('film') })
/** For tests: the robot goes on by so many seconds at once. -> where in the picture it has been, how far it leaned, and whether it ever fell */
function run(seconds) { const all = [1e9, 1e9, -1e9, -1e9]; let fell = false, lean = 0; for (let t = 0; t < seconds; t += 1 / 60) { time += 1 / 60; itself(); body.run(1 / 60, want); follow(1 / 60); aim(); const b = bounds(); for (let i = 0; i < 4; i++) all[i] = Math[i < 2 ? 'min' : 'max'](all[i], b[i]); lean = Math.max(lean, body.tilt); fell ||= !!body.down } dirty = 3; return {box: all, fell, lean, yaw: body.yaw} }
window.itwalks = {run, STOPS, at(x, t = STILL) { back = 1; s = to = x; clock = t; narrate(); frozen = null; soft = 1; if (!alive()) live = false; aim(); render(); words() }, set(n) { $('#' + n).checked = true; servo = shown = n; tell(); enliven(n); this.at(0) }, toss, touches, get cam() { return cam }, get floor() { return set.floor }, get rooms() { return rooms }, /** Other rooms than the words leave, for the pictures of make/stills.mjs. */ furnish(r) { Object.assign(rooms, r); word = {h: 0, w: {}}; cams.clear() }, get story() { return {...story, clock, phone: {shows: story.page, says: SAYS[story.page], dots: phone.dots, ...phone.q && {at: phone.dots.map(onWindow), stick: onWindow([STICK.x, STICK.y])}, way: STICK.way * rooms.phone.w / PAGE[0] * GLASS[0] / 74}, held: play.held, round: play.round, hand: play.hand, steered: steered()} }, get box() { return bounds() },
  get state() { return {s, to, stop, live, servo, shown, physics: !!mj && body instanceof Body, dpr, level, tilt: body.tilt, fallen: body.down, pose: body.pose, yaw: body.yaw, steps: body.stepping, pick: pick?.t, ball: mind.balls, halts: mind.halt > 0, flying: !!body.ballOn && Math.hypot(body.ball.p[0] - body.pose.p[0], body.ball.p[1] - body.pose.p[1]) < 2.5, grab: !!ptr.grab, here: [...here]} }}
begin().catch(e => { root.classList.remove('film'); console.info(e.message) })
