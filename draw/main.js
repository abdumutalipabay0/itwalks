/* Draw a creature. It learns to walk.  (MIT)

   The way through the page: draw -> rise -> learn -> walk, and from there a race, a video, a link, or back to the sheet.
     board.js   the sheet, the marker, and what the page understands of the strokes      read.js, shape.js  strokes -> creature, a robot with motors
     sculptor.js, rig.js, field.js   clay around its bones, made in a worker              puppet.js  eyes, ears, tail
     rise.js    from the paper into the world          stage.js   camera, light, hills     clay.js    the renderer
     learn.js   the search for a walk, in the physics of ../engine.js      show.js  twelve copies try it      actor.js  one body in the physics
     link.js    the creature in an address             film.js    the video               words.js   every word
   Nothing is sent anywhere. */
import {createClay, color} from './clay.js'
import {C, SIX, mould, stock, stockWorld} from './kit.js'
import {createStage, eyeOf} from './stage.js'
import {createBoard} from './board.js'
import {createPuppet, draw, faces} from './puppet.js'
import {createRise, createSink, lay, onPaper} from './rise.js'
import {DRAWINGS} from './drawings.js'
import {explain, say as why} from './explain.js'
import {WORLD} from './rig.js'
import {cleanName, even, open, pack, round, smooth} from './link.js'
import {nameFor, words} from './words.js'
import {clamp, ease, lerp, mul, place, qabout, qmul, wrap} from './math.js'

const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search), lang = Q.get('lang') || (/^ru/i.test(navigator.language) ? 'ru' : 'en'), T = words(lang), set = $('set'), body = document.body, DEG = Math.PI / 180, sleep = ms => new Promise(ok => setTimeout(ok, ms))
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches
document.documentElement.lang = lang; document.title = T.title.join(' ')

// ---- words into their places
const label = (id, t) => { const e = $(id); (e.querySelector(':scope>span') || e).textContent = t }
for (const [id, t] of Object.entries({undo: T.undo, clear: T.clear, any: T.any, go: T.go, enough: T.enough, again: T.again, change: T.change, other: T.other, practise: T.practise, ball: T.ball, link: T.link, video: T.video, print: T.print, beat: T.beat, another: T.other, stroll: T.walk, racelink: T.link, rematch: T.rematch, back: T.back, save: T.save, share: T.share, tall: T.tall, wide: T.wide, source: T.source})) label(id, t)
$('throw').setAttribute('aria-label', T.ball); $('name').setAttribute('aria-label', T.name); $('pad').setAttribute('aria-label', T.pad); $('made').querySelector('span').textContent = T.made; $('made').querySelector('a').setAttribute('aria-label', `${T.made} ${T.star}`); set.setAttribute('aria-label', T.board)
const ARROWS = {up: 'M12 20V5M5 11l7-7 7 7', left: 'M20 12H5M11 5l-7 7 7 7', down: 'M12 4v15M5 13l7 7 7-7', right: 'M4 12h15M13 5l7 7-7 7'}
document.querySelectorAll('.key').forEach((b, i) => { b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROWS[b.dataset.way]}"/></svg>`; b.setAttribute('aria-label', T.ways[i]) })
const hush = (on = true) => $('title').parentElement.classList.toggle('hush', on)
const title = lines => { hush(false); const [a, b] = $('title').children; a.textContent = lines[0]; b.textContent = lines[1] || ''; fitTitle() }
/** Big letters, but never wider than the screen. */
const fitTitle = () => { const h = $('title'), n = $('name'), room = $('title').parentElement.clientWidth; h.style.fontSize = ''; const most = Math.max(...[...h.children].map(s => s.scrollWidth)); if (most > room) h.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(h).fontSize) * room / most)}px`; if (!n.hidden) { n.style.fontSize = ''; const c = document.createElement('canvas').getContext('2d'), f = parseFloat(getComputedStyle(n).fontSize); c.font = `880 ${f}px Onest`; const w = c.measureText(n.value).width * .96, free = room - (innerWidth > 700 ? $('walk').querySelector('.tools').offsetWidth + 36 : 0); if (w > free) n.style.fontSize = `${Math.floor(f * free / w)}px` } }
const one = new Intl.NumberFormat(lang, {minimumFractionDigits: 1, maximumFractionDigits: 1}), tenths = v => one.format(v)
let sayT = 0
const say = (t, {now = false} = {}) => { const p = $('say'); if (p.textContent === t && !p.classList.contains('off')) return; clearTimeout(sayT); if (now || !p.textContent) { p.textContent = t; p.classList.toggle('off', !t); return } p.classList.add('off'); sayT = setTimeout(() => { p.textContent = t; p.classList.toggle('off', !t) }, 180) }

// ---- the table
const clay = createClay(set, {size: touch ? 1536 : 2048, slices: touch ? 768 : 1024, looks: touch ? 12 : 20})
if (!clay) { title(T.title); say(T.nogl, {now: true}); document.querySelectorAll('.screen').forEach(s => { s.hidden = true }); await new Promise(() => {}) }
const stage = createStage(clay, set), board = createBoard(clay, stage), page = window.page = {mode: 'start', stage, board, clay, errors: [], frames: 0}
stock(clay)

// ---- how much work a picture may be: as sharp as the machine can do smoothly
const LEVELS = [{dpr: 2, looks: 20, slices: 1024, samples: 4, lens: true}, {dpr: 1.5, looks: 14, slices: 1024, samples: 4, lens: true}, {dpr: 1.25, looks: 12, slices: 768, samples: 4, lens: true}, {dpr: 1, looks: 9, slices: 768, samples: 4, lens: true}, {dpr: .8, looks: 7, slices: 512, samples: 2, lens: false}, {dpr: .62, looks: 5, slices: 512, samples: 2, lens: false}, {dpr: .42, looks: 3, slices: 256, samples: 0, lens: false}]
let level = touch ? 1 : 0, slow = 0, well = 0, cap = 0, tried = false, test = null
const times = []
function grade() { const l = LEVELS[level]; Object.assign(clay.how, {looks: l.looks, slices: l.slices, samples: Math.min(l.samples, clay.gl.getParameter(clay.gl.MAX_SAMPLES)), lens: l.lens}); page.level = level; if (mode === 'film') return; stage.dpr = Math.min(l.dpr, devicePixelRatio || 1); set.width = Math.round(innerWidth * stage.dpr); set.height = Math.round(innerHeight * stage.dpr); board.dirty = true }
/** One long frame says nothing, because every computer has other things to do as well: the middle one of many counts. And a phone that saves its battery shows 30 pictures a second however
    little there is to do. So if less work does not make it faster, the good picture comes back and that speed is accepted. */
function watch(ms) {
  if (ms <= 0) return; times.push(ms); slow += ms; if (times.length < 8 || times.length < 50 && slow < 2500) return
  const mid = times.sort((a, b) => a - b)[times.length >> 1]; page.fps = 1000 / mid; times.length = slow = 0
  if (test) {
    if (mid < .85 * test.mid) test = null
    else if (test.n < 2 && level < LEVELS.length - 1) { test.n++; level++; grade(); return } else { level = test.from; cap = 1.2 * test.mid; test = null; grade(); return }
  }
  const low = mid > Math.max(cap, touch ? 27 : 21.5); well = low ? 0 : well + 1
  if (low && level < LEVELS.length - 1) { test = {mid, from: level, n: 1}; level = Math.min(LEVELS.length - 1, level + (mid > 70 ? 2 : 1)); grade() } else if (well > 11 && level > (touch ? 1 : 0) && !tried) { tried = true; well = 0; level--; grade() }
}

// ---- which buttons are there
let mode = 'start', byKey = false
addEventListener('keydown', e => { if (e.key === 'Tab' || e.key === 'Enter') byKey = true }, true); addEventListener('pointerdown', () => { byKey = false }, true)
const SCREENS = ['draw', 'learn', 'fail', 'walk', 'race', 'film']
function screen(name) {
  for (const s of SCREENS) { const e = $(s), on = s === name; clearTimeout(e.timer); if (on) { e.hidden = false; e.inert = false; e.classList.add('leave'); mouldAll(e); void e.offsetWidth; e.classList.remove('leave') } else if (!e.hidden) { e.inert = true; e.classList.add('leave'); e.timer = setTimeout(() => { e.hidden = true }, calm ? 0 : 260) } }
  if (byKey && name && name !== 'draw') ($(name).querySelector('.strong:not([hidden])') || set).focus({preventScroll: true})      // whoever came with the keyboard goes on with it
  body.classList.toggle('at-draw', name === 'draw'); body.classList.toggle('filming', name === 'film')
}
/** A row of buttons that is wider than the screen gets smaller letters: some languages need more of them. */
function fitRow(e) { for (const r of e.querySelectorAll('.main')) { const list = [...r.children].filter(b => !b.hidden && getComputedStyle(b).position !== 'absolute'); r.style.removeProperty('--fit'); if (!stage.tall || !list.length) continue; const room = r.clientWidth - 8 * (list.length - 1), need = list.reduce((s, b) => s + b.offsetWidth, 0); if (need > room) r.style.setProperty('--fit', Math.max(.6, room / need * .985)) } }
/** All lumps of clay below an element: those of the creature's colour have data-strong. */
function mouldAll(e) { fitRow(e); const W = stage.world; e.querySelectorAll('[data-clay]').forEach(b => { const h = b.dataset.hex || (b.classList.contains('strong') ? W.body : b.classList.contains('throw') ? W.ball : b.classList.contains('knob') ? W.ball === C.sea ? C.tomato : C.sea : C.cream); if (b.classList.contains('strong')) b.style.color = W.on; mould(clay, b, h) }) }

// ---- drawing
const colours = document.querySelector('.colours'); SIX.forEach((k, i) => { const b = document.createElement('button'); b.className = 'ball'; b.dataset.clay = 'ball'; b.dataset.hex = C[k]; b.dataset.seed = i + 1; b.setAttribute('aria-label', T.colours[i]); b.onclick = () => choose(C[k]); colours.append(b) })
function choose(h) { board.pick(h); for (const b of colours.children) b.setAttribute('aria-pressed', b.dataset.hex === h) }
/** The world takes the colour of the body as soon as there is one. */
const dress = h => { stage.paint(h); if (!$('draw').hidden) mouldAll($('draw')) }
let quiet = false, demo = null, hero = null, rival = null, mine = null, ready = 0
function hint() {
  const s = board.read, legs = s.legs?.length || 0, n = board.strokes.length
  $('undo').disabled = $('clear').disabled = !n || !!demo; $('go').setAttribute('aria-disabled', !s.ok && !demo)
  if (demo || quiet) return
  say(!n ? rival ? T.beatHint : T.first : !s.body ? why('body', lang) : s.ok ? legs < 2 ? T.twin : T.more : s.why === 'legs' ? T.legs : why(s.why, lang))
}
board.onRead = s => { if (!demo && s.body) dress(s.body.color); hint(); clearTimeout(ready); if (s.ok && !demo) ready = setTimeout(() => prepare().catch(() => {}), 260) }

// ---- clay out of strokes, in a worker
let worker = null, asked = 0; const waits = new Map()
const knead = (strokes, fine, crowd) => new Promise(ok => {
  if (!worker) { worker = new Worker(new URL('./sculptor.js', import.meta.url), {type: 'module'}); worker.onmessage = ({data}) => { waits.get(data.id)?.(data); waits.delete(data.id) }; worker.onerror = e => { for (const f of waits.values()) f({ok: false, why: 'muddle', error: e.message}); waits.clear(); worker = null } }
  waits.set(++asked, ok); worker.postMessage({id: asked, strokes, fine, crowd})
})
const grid = list => { const flipped = list.map(s => ({points: s.pts.map(([x, y]) => [x, -y]), color: s.color})), all = list.flatMap(s => s.pts), x0 = Math.min(...all.map(p => p[0])), y0 = Math.max(...all.map(p => p[1])), D = Math.max(Math.max(...all.map(p => p[0])) - x0, y0 - Math.min(...all.map(p => p[1]))) || 1; return {strokes: even(flipped), frame: {x0, y0, D}} }
let ahead = null
/** What lies on the sheet, as a creature. Already made while somebody still thinks about what to draw next. */
function prepare() { const g = grid(board.strokes), key = JSON.stringify(g.strokes); if (ahead?.key !== key) { ahead = {key, made: knead(g.strokes, touch ? .0068 : .0056, touch ? .0115 : .0092).then(m => ({...m, strokes: g.strokes, frame: g.frame}))} } return ahead.made }
function dressUp(made, name) { clay.mesh(name, made.fine); clay.paint(name, faces(made.rig.paint)); return createPuppet(made.rig, {mesh: name, paint: name, seed: .7}) }

// ---- the physics comes behind the first picture
let physics = null
const load = () => physics ||= (async () => { const [E, A, S, L] = await Promise.all([import('../engine.js'), import('./actor.js'), import('./show.js'), import('./learn.js')]), n = navigator.hardwareConcurrency || 4, engine = E.createEngine({workers: clamp(n > 3 ? n - 2 : n - 1, 1, 10)}); await engine.ready; page.engine = engine; return {engine, ...A, ...S, learn: L.learn} })().catch(e => { physics = null; throw e })
const rest = nu => ({off: Array(nu).fill(0), sin: Array(nu).fill(0), cos: Array(nu).fill(0), sin2: Array(nu).fill(0), cos2: Array(nu).fill(0), fb: Array.from({length: nu}, () => [0, 0, 0, 0, 0, 0]), freq: 1, mode: 'free'})

// ---- an example that draws itself and walks off, for as long as nobody touches the sheet
function place_(d, free) {                       // a drawing of 400 x 340 points -> strokes on the sheet, as large as there is room
  const list = d.strokes.map(s => ({points: smooth(s.points, 1e9), color: s.color})), all = list.flatMap(s => s.points), b = [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))], w = b[2] - b[0], h = b[3] - b[1], W = stage.w, H = stage.h
  const [l, t, r, o] = free || (stage.tall ? [26, .235 * H, W - 26, H - 262] : h > .8 * w ? [.46 * W, .1 * H, .9 * W, H - 150] : [.2 * W, .33 * H, .84 * W, H - 158]), k = Math.min((r - l) / w, (o - t) / h), x = (l + r) / 2 - k * w / 2, y = (t + o) / 2 - k * h / 2
  return list.map(s => ({pts: s.points.map(p => stage.toBoard(x + (p[0] - b[0]) * k, y + (p[1] - b[1]) * k)), color: s.color}))
}
async function example() {
  const me = demo = {off: false, puppet: null, what: null}, order = [0, 9, 2, 6, 1]; hint(); say(T.demo)
  for (let n = 0; !me.off; n++) {
    let d = DRAWINGS[order[n % order.length]]; const act = await rehearse(d, n).catch(() => rehearse(d = DRAWINGS[0], 0)); if (me.off) { act.end?.(); return } me.what = d
    board.clear(); stage.gone = 0; const list = place_(d); await sleep(n ? 500 : 250); if (me.off) return
    const made = knead(act.strokes, touch ? .0072 : .006, 0).then(m => ({...m, frame: grid(list).frame}))
    await board.hand(list, {speed: 2.1, pause: .12}); if (me.off) return
    const m = await made; await sleep(520); if (me.off || !m.ok) return
    board.away(); const p = me.puppet = dressUp(m, 'demo'), on = onPaper(m, m.frame); let t = 0, thick = 0, v = 0, x0 = null, clock = 0; const end = stage.wide / 2 + on.size * 1.1
    await new Promise(ok => {
      me.stop = ok; me.step = dt => {
        t += dt; if (t > .06) { v += ((1 - thick) * 330 - v * 15) * Math.min(dt, .03); thick += v * Math.min(dt, .03) } stage.gone = clamp((t - .08) / .22)
        const go = clamp((t - .75) / .3), fast = me.hurry ? 2.6 : 1; clock += dt * (go > 0 ? fast : 0); const P = act(clock, m); if (x0 === null) x0 = P.pos[3]
        const x = (P.pos[3] - x0) * WORLD * on.size * m.faces, y = P.pos[4]; for (let i = 1; i < P.pos.length; i += 3) P.pos[i] -= y
        p.out = lay({pos: [on.p[0] + x, on.p[1] + (P.pos[5] - m.stand.pos[5]) * 0, .02 + m.rig.size.side * on.size * .62 * clamp(thick)], turn: on.turn, size: on.size * (1 + .08 * Math.sin(Math.PI * clamp((t - .06) / .4))), thick: clamp(thick, .03, 1.3) * .8, faces: m.faces, root: [P.pos[3] * WORLD, 0, m.stand.pos[5] * WORLD]})
        p.pose(P, {dt, level: 1, mood: t < .5 ? 'curious' : go ? 'glad' : 'curious', look: null, squash: t < .75 && t > .45 ? -.12 * Math.sin(Math.PI * (t - .45) / .3) : 0}); board.dirty = true
        if (Math.abs(on.p[0] + x) > end || t > 14) ok()
      }
    })
    act.end?.(); me.puppet = null; me.step = null; if (me.off) return; board.clear(); stage.gone = 0
  }
}
/** Its walk: from the physics, if that is there already; until then from a recording of the first one. */
async function rehearse(d, n) {
  const E = await import('./examples.js'), o = await open(E.WALKS[d.id]); let act, w = null
  if (!n) act = E.film(); else {
    const L = await load(); let t0 = 0
    act = (t, m) => { if (!w) { w = {}; L.engine.live(m.robot, o.gait).then(live => { w = L.createActor(L.engine, live, {fresh() {}, pose() {}}) }) } const dt = t - t0; t0 = t; if (!w.step) return {pos: Float64Array.from(m.stand.pos), quat: m.stand.quat}; w.step(Math.min(dt, .1)); w.pose(0); return {pos: Float64Array.from(w.pos), quat: w.turns} }
  }
  if (n) act.end = () => w?.delete?.()
  act.strokes = o.strokes; return act
}
/** Somebody touched the sheet: from now on it is theirs. */
function takeOver() { if (!demo) return; const d = demo; demo = null; d.off = true; board.still(); if (d.puppet) { stage.gone = 0; leaving = d; d.hurry = true } else d.stop?.(); board.clear(); choose(board.color); hint() }
let leaving = null

async function surprise() {
  takeOver(); rubOut(); const d = DRAWINGS[lucky()]; stage.gone = 0; board.clear(); board.pen.color = board.color; say(''); page.surprise = d.id
  gift = d; if (calm) board.load(place_(d)); else if (!await board.hand(place_(d), {speed: 4.6, pause: .05})) return; board.away(); hint(); if (document.activeElement === $('any')) $('go').focus({preventScroll: true})
}
let gift = null, bag = []
const lucky = () => { if (!bag.length) bag = DRAWINGS.map((_, i) => i).sort(() => Math.random() - .5); return bag.pop() }
const rubOut = () => { gift = null }

// ---- from the sheet into the world
const aspect = () => stage.w / stage.h
/** Beside the creature, a little in front of it, and along with it. */
const beside = (made, where, {side = stage.tall ? 44 : 57, rect, asp = aspect(), up = 7.5, near = 1} = {}) => {
  const s = made.rig.size, L = s.front - s.back, H = s.high - s.low, W = 2 * s.side, dir = made.faces < 0 ? -1 : 1, a = side * DEG, high = H > .85 * L, tall = asp < .8, [x, y, yaw] = where()
  const w = (L * Math.sin(a) + W * Math.cos(a)) * (tall ? 1.14 : .98), mid = (s.front + s.back) / 2, r = rect || (tall ? [.06, .2, .94, .665] : high ? [.4, .13, .86, .79] : [.21, .24, .84, .785])
  const c = stage.fit({t: [x + mid * Math.cos(yaw), y + mid * Math.sin(yaw), H * .5], w, h: H * 1.06, az: yaw - dir * a, el: up * DEG, fov: tall ? .5 : .385, rect: r, aspect: asp}); c.d = Math.max(c.d * near, 1.75); return c
}
const upright = made => ({...made, name: gift?.name?.[lang] || nameFor(lang, made.facts)})
function near() { const s = hero.rig.size, r = Math.max(1.05, 1.25 * Math.max(s.front - s.back, s.high - s.low)); return r }

let rise = null, sink = null, show = null, teach = null, actor = null, film = null, race = null
async function learnNow() {
  if (demo) { const d = demo.what || DRAWINGS[0]; takeOver(); leaving = null; stage.gone = 0; board.load(place_(d)); gift = d }      // whoever does not want to draw takes the example
  if (mode !== 'draw') return; if (board.busy) { board.still(); if (gift) board.load(place_(gift)) }
  if (!board.read.ok) { hint(); nudge(); return }
  const m = await prepare(); if (!m.ok) { say(why(m.why, lang)); nudge(); return } if (mode !== 'draw') return
  hero = upright(m); hero.puppet = dressUp(hero, 'hero'); clay.mesh('crowd', m.crowd); stockWorld(clay, T.m); dress(m.color); stage.dir = m.faces; stage.paint(m.color)
  setMode('rise'); screen(''); say(''); hush(); board.away(); const home = () => [0, 0, hero.faces < 0 ? Math.PI : 0]
  const at = beside(hero, home, {side: 80}); rise = createRise({stage, board, made: hero, puppet: hero.puppet, frame: m.frame, beside: () => at, quick: calm})
  const school = begin(); await until(() => rise.done); await school
}
/** The search begins while the creature still gets up, so that its first tries are ready in time. */
async function begin(start) {
  const h = hero; let L; const slowly = setTimeout(() => { if (mode === 'rise' && hero === h) say(T.wait) }, 2600)
  try { L = await load() } catch { clearTimeout(slowly); say(T.offline); await until(() => mode !== 'rise' || rise?.done); if (hero === h) fail({why: 'offline'}); return }
  clearTimeout(slowly); const nu = h.facts.joints, live = await L.engine.live(h.robot, start || rest(nu)), stop = new AbortController(), seed = +(Q.get('seed') || 0) || 1 + Math.floor(Math.random() * 1e6)
  const s = L.createShow({engine: L.engine, live, rig: h.rig, count: level > 4 ? 5 : touch || level > 2 ? 8 : 12, dir: h.faces}); clay.paint('crowd', faces(h.rig.paint, 384)); const me = teach = {stop, enough: false}
  const run = L.learn(L.engine, h, {seed, signal: stop.signal, onTry: s.onTry, patience: touch ? 12 : h.facts.height > 1.3 * h.facts.base ? 10 : 6.5, ...start && {start}}); me.run = run; run.catch(() => {})
  await until(() => mode !== 'rise' || rise?.done); if (teach !== me) { s.delete(); return }
  show = s; setMode('learn'); countUp(); screen('learn'); say(''); const a = learnAim(h); stage.go(a, calm ? .3 : 1.15)
  let out; try { out = await run } catch (e) { if (teach === me) { s.delete(); if (e?.name !== 'AbortError') throw e } return }
  await s.finish(); if (teach !== me) return; teach = null; h.outcome = out
  if (out.gait && (out.ok || me.enough)) { h.gait = round(out.gait); if (rival) { mine = h; await raceNow() } else await walk() } else fail(out)
}
function learnAim(h) {
  const s = h.rig.size, H = s.high - s.low, L = s.front - s.back, dir = h.faces, k = clamp(Math.max(H / .5, L / .8), .85, 1.5); let x = null
  return (dt = 0) => { const lead = show && !show.again ? Math.max(show.lead, 0) * WORLD : 0, base = stage.tall ? -.3 * L : -.06 * k, want = Math.max(base, lead - (stage.tall ? .4 * L : .42)); x = x !== null ? lerp(x, want, 1 - Math.exp(-dt * (want > x ? 2.6 : 9))) : want; return stage.tall ? {t: [x * dir, .5, .24 * k], d: 4.9 * k, az: -90 * DEG + dir * 36 * DEG, el: 17 * DEG, fov: .5, sx: 0, sy: -.12} : {t: [x * dir, .4, .2 * k], d: 4.3 * k, az: -90 * DEG + dir * 5 * DEG, el: 11 * DEG, fov: .425, sx: 0, sy: -.24} }
}
function countUp() { if (!show) return; title([T.try(Math.max(1, show.tries)), T.best(tenths(show.best))]) }
function fail(o) {
  const h = hero, e = o.why === 'offline' ? null : explain({facts: h.facts}, o, lang); setMode('fail'); title(e ? T.failed : T.title); if (e) say(e.text); screen('fail'); $('change').focus({preventScroll: true})
  const at = show ? show.actors[0] : null; h.place = at ? [h.faces * (at.at[0] + at.x * WORLD), at.at[1] + at.y * WORLD, at.yaw + (h.faces < 0 ? Math.PI : 0)] : [0, 0, h.faces < 0 ? Math.PI : 0]; stage.go(() => beside(h, () => [h.place[0], h.place[1], h.faces < 0 ? Math.PI : 0], {side: 75, near: 1.25}), 1)
}

// ---- it walks
const want = {left: false, right: false, go: true, pad: null}
async function walk({quick = false} = {}) {
  const h = hero, L = await load(), live = await L.engine.live(h.robot, h.gait); if (hero !== h) return
  h.live = live; actor?.delete(); actor = L.createActor(L.engine, live, h.puppet); h.puppet.out = place([0, 0, 0])
  const s = show; show = null; const lead = s?.actors[0]
  if (lead?.on) { const turn = h.faces < 0 ? Math.PI : 0, x = h.faces * (lead.at[0] / WORLD + lead.x), y = lead.at[1] / WORLD + h.faces * lead.y; actor.adopt(lead.walker.qpos, x, y, turn); actor.getUp(.6) } else actor.stand(0, 0, h.faces < 0 ? Math.PI : 0)
  actor.home = [actor.x, actor.y]; s?.delete(); setMode('walk'); Object.assign(want, {left: false, right: false, go: true, pad: null}); h.walked = 0
  naming(h.name); const can = !!h.gait.drive; $('walk').classList.toggle('straight', !can); document.querySelectorAll('.key[data-way=left],.key[data-way=right]').forEach(b => { b.hidden = !can })
  const e = h.outcome && explain({facts: h.facts}, h.outcome, lang); $('practise').hidden = !(e || h.outcome?.steady < .8); fitTitle(); say(h.outcome && !h.outcome.ok ? T.early : e ? e.text : !can ? T.straight : touch ? T.thumb : T.keys)
  $('beat').hidden = !h.guest; $('video').hidden = h.guest; for (const b of [$('ball'), $('link')]) b.classList.toggle('only', !!h.guest); screen('walk'); fitTitle()
  const follow = {x: actor.x * WORLD, y: actor.y * WORLD, yaw: actor.yaw}; h.follow = follow
  const aim = (dt = 0) => { const k = 1 - Math.exp(-dt * 7), turn = wrap(actor.yaw - follow.yaw); follow.x = lerp(follow.x, (actor.x + actor.vx / 7) * WORLD, k); follow.y = lerp(follow.y, (actor.y + actor.vy / 7) * WORLD, k); follow.yaw += turn * (1 - Math.exp(-dt * 1.15)); return beside(h, () => [follow.x, follow.y, follow.yaw]) }
  stage.go(aim, quick ? .01 : calm ? .3 : 1.35); printer()
}
function naming(n) { const i = $('name'); $('title').hidden = true; i.hidden = false; i.value = n; fitTitle() }
function setMode(m) { mode = page.mode = m; if (m !== 'walk') { $('name').hidden = true; $('title').hidden = false; $('made').hidden = true } set.classList.toggle('pen', m === 'draw' && !touch); if (m === 'draw') title(T.title); times.length = slow = 0 }
async function printer() { if (page.print === undefined) page.print = await import('./print.js').then(m => typeof m.open === 'function' ? m.open : null, () => null); $('print').hidden = !page.print || !!hero?.guest; mouldAll($('walk')) }
function toss(aim) {
  if (!actor || actor.rising) return; const c = eyeOf(stage.cam), t = aim || [actor.x * WORLD, actor.y * WORLD, .3], s = .62 + .1 * Math.random(), from = [lerp(c[0], t[0], s) / WORLD, lerp(c[1], t[1], s) / WORLD, Math.max(.3, lerp(c[2], t[2], s) + .18) / WORLD], a = Math.random() * .7 - .35, dx = from[0] - actor.x, dy = from[1] - actor.y
  const o = actor.throwBall([actor.x + dx * Math.cos(a) - dy * Math.sin(a), actor.y + dx * Math.sin(a) + dy * Math.cos(a), from[2]]); if (o) { actor.watch = o; page.thrown = (page.thrown || 0) + 1 }
}
function balls(a, out) { const list = a.balls.filter(o => o.left > 0).map(o => { const p = a.body(o.b), s = o.r * WORLD * Math.min(1, o.left / .25); return {bones: [place(p, [0, 1, 2, 3].map(k => a.walker.xquat[4 * o.b + k]), s)], color: color(stage.world.ball), grain: .05} }); if (list.length) out.push({mesh: 'lump', of: list}) }

// ---- back to the sheet
async function back(keep) {
  quiet = false
  const h = hero, at = mode === 'walk' ? [actor.x * WORLD, actor.y * WORLD, actor.yaw] : mode === 'race' ? null : h?.place || [0, 0, 0]; teach?.stop.abort(); teach = null; const s = show; show = null; const puppet = h?.puppet
  setMode('sink'); screen(''); say(''); title(T.title); stage.ruler = [0, 1, 0, 0]; stage.label = [0, .36, 12, 0]
  if (keep && h && at) { sink = createSink({stage, board, made: h, puppet, frame: h.frame, at, yaw: at[2], above: stage.above, seconds: calm ? .3 : 1.15}); await until(() => sink.done) } else { board.clear(); gone = 1; const c = stage.cam, t = [c.t[0], c.t[1]]; stage.gone = 0; const a = {...stage.above(), t: [...t, 0]}, el = c.el; stage.go(() => a, calm ? .3 : 1); await until(() => { stage.up = 1 - ease(clamp((stage.cam.el - el) / (Math.PI / 2 - el) * 1.1)); gone = Math.max(0, gone - .09); return stage.up < .002 && stage.cam.el > 89.9 * DEG }) }
  sink = null; s?.delete(); actor?.delete(); actor = null; race?.delete(); race = null; stage.set(stage.above); stage.up = 0; stage.gone = 0; if (!keep) { hero = null; rubOut() } setMode('draw'); board.pen.want = 0; choose(board.color); hint(); screen('draw'); board.dirty = true
}
let gone = 0

// ---- a race against the creature from a link
async function raceNow() {
  const L = await load(), R = await import('./race.js'), a = mine, b = rival; actor?.delete(); actor = null; race?.delete(); show?.delete(); show = null
  race = await R.createRace({...L, clay, stage, a, b, dressUp}); setMode('race'); screen(''); title([T.race, '']); say(`${a.name} · ${b.name}`, {now: true}); stage.dir = 1; stage.go(race.aim, calm ? .3 : 1.2); page.race = race
  await sleep(calm ? 300 : 1300); for (const w of T.ready) { if (mode !== 'race') return; title([w, '']); await sleep(620) } const r = race; r.start(); say(''); await sleep(700); await until(() => { if (race === r && !r.over) title(r.runners.map(o => T.way(o.made.name, tenths(Math.max(0, Math.min(5, o.x)))))); return true }); await until(() => { if (race === r && !r.over && ++turned % 4 === 0) { const h = $('title').children; r.runners.forEach((o, i) => { h[i].textContent = T.way(o.made.name, tenths(Math.max(0, Math.min(5, o.x)))) }) } return r.over || race !== r }); await until(() => r.over || race !== r); if (race !== r) return
  const o = r.result, [won, by] = !o.winner ? T.nobody : o.gap === null ? T.alone(o.winner.name) : o.gap > .25 ? T.won(o.winner.name, tenths(o.gap)) : T.close(o.winner.name); title([won, '']); say(by); screen('race')
}

// ---- links
async function address() { return location.origin + location.pathname + await pack({strokes: hero.strokes, name: hero.name, gait: hero.gait}) }
async function copy(id) { const h = hero; if (id === 'racelink') hero = mine; const url = await address(); hero = h; page.link = url; history.replaceState(null, '', url.slice(url.indexOf('#'))); const b = $(id).querySelector('span'), old = T.link; try { if (touch && navigator.share) await navigator.share({title: hero.name, url}); else await navigator.clipboard.writeText(url) } catch (e) { if (e?.name === 'AbortError') return; const t = document.createElement('textarea'); t.value = url; body.append(t); t.select(); try { document.execCommand('copy') } catch { /* then it is in the address bar */ } t.remove() } b.textContent = T.copied; setTimeout(() => { b.textContent = old }, 1600) }
async function guest(o) {                       // somebody sent a creature: it is drawn once more, quickly, and then it walks
  quiet = true; demo = null; const d = {strokes: o.strokes.map(s => ({points: smooth(s.points), color: s.color}))}; setMode('draw'); screen(''); title([o.name || nameFor(lang, {feet: 4, length: 1, height: 1, body: 0}), '']); say('', {now: true}); stage.paint(C.tomato); const P = load(); P.catch(() => {})
  const list = place_(d, stage.tall ? [26, .2 * stage.h, stage.w - 26, .78 * stage.h] : [.22 * stage.w, .25 * stage.h, .8 * stage.w, .84 * stage.h]), g = grid(list), made = knead(o.strokes, touch ? .0068 : .0056, touch ? .0115 : .0092); await board.hand(list, {speed: calm ? 40 : 7, pause: .02}); const m = await made
  if (!m.ok || o.gait && o.gait.off.length !== m.facts.joints) { bad(); return }
  hero = {...m, strokes: o.strokes, frame: g.frame, name: o.name || nameFor(lang, m.facts), gait: o.gait, guest: !!o.gait}; hero.puppet = dressUp(hero, 'hero'); clay.mesh('crowd', m.crowd); stockWorld(clay, T.m); stage.dir = m.faces; stage.paint(m.color); board.away(); board.strokes = list; setMode('rise'); title([hero.name, ''])
  const at = beside(hero, () => [0, 0, hero.faces < 0 ? Math.PI : 0], {side: 80}); rise = createRise({stage, board, made: hero, puppet: hero.puppet, frame: g.frame, beside: () => at, quick: calm}); if (!o.gait) { await begin(); return }
  await until(() => rise.done); try { await P } catch { say(T.offline); return } await walk()
}
function bad() { quiet = false; board.clear(); history.replaceState(null, '', location.pathname + location.search); setMode('draw'); screen('draw'); say(T.badlink, {now: true}); page.bad = true }
$('beat').onclick = async () => { rival = {...hero}; rival.guest = true; history.replaceState(null, '', location.pathname + location.search); await back(false) }

// ---- hands and keys
const waiting = new Set(), until = f => new Promise(ok => waiting.add({f, ok}))
const at = e => stage.toBoard(e.clientX, e.clientY); let finger = null
set.addEventListener('pointerdown', e => {
  if (e.button > 0) return; $('name').blur()
  if (mode === 'draw' && body.classList.contains('at-draw')) { if (finger !== null) return; takeOver(); rubOut(); board.still(); finger = e.pointerId; set.setPointerCapture?.(finger); board.pen.want = board.pen.shown = 1; board.begin(at(e)); e.preventDefault() } else if (mode === 'walk') toss()
})
set.addEventListener('pointermove', e => { if (mode !== 'draw') return; if (finger === e.pointerId) board.draw((e.getCoalescedEvents?.() || []).concat(e).map(at)); else if (e.pointerType === 'mouse' && !demo && !board.busy) board.hover(at(e)) })
const lift = e => { if (finger !== e.pointerId) return; finger = null; board.end(); if (e.pointerType !== 'mouse') board.away() }
set.addEventListener('pointerup', lift); set.addEventListener('pointercancel', lift); set.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && finger === null && !demo && !board.busy) board.away() })
set.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault())
const nudge = () => { const b = $('go'); b.animate?.([{transform: 'translateX(0)'}, {transform: 'translateX(-7px)'}, {transform: 'translateX(6px)'}, {transform: 'translateX(-3px)'}, {transform: 'none'}], 300) }
$('undo').onclick = () => { rubOut(); board.undo() }; $('clear').onclick = () => { rubOut(); board.clear() }; $('any').onclick = surprise; $('go').onclick = learnNow
$('enough').onclick = () => { if (!teach) return; teach.enough = true; teach.run?.enough(); show?.release() }
$('change').onclick = () => back(true); $('other').onclick = () => { history.replaceState(null, '', location.pathname + location.search); rival = null; back(false) }; $('another').onclick = () => { rival = null; back(false) }
$('again').onclick = async () => { const s = show; show = null; s?.delete(); setMode('rise'); screen(''); say(''); stage.go(() => beside(hero, () => [0, 0, hero.faces < 0 ? Math.PI : 0], {side: 80}), .7); rise = {step() {}, done: true}; await begin() }
$('practise').onclick = async () => { const h = hero, g = h.gait; setMode('rise'); screen(''); say(''); h.puppet.out = place([0, 0, 0]); actor?.stand(0, 0, h.faces < 0 ? Math.PI : 0); rise = {step() {}, done: true}; await begin(g) }
$('ball').onclick = $('throw').onclick = () => toss(); $('link').onclick = () => copy('link'); $('racelink').onclick = () => copy('racelink'); $('rematch').onclick = () => raceNow()
$('stroll').onclick = async () => { hero = mine; race?.delete(); race = null; hero.puppet = dressUp(hero, 'hero'); stage.dir = hero.faces; stage.paint(hero.color); hero.guest = false; await walk() }
$('print').onclick = async () => { const {shape} = await import('./shape.js'); page.print?.({...shape(hero.strokes), strokes: hero.strokes}, hero.gait, hero.name) }
$('name').addEventListener('input', () => { const n = cleanName($('name').value); if (n) hero.name = n; fitTitle() }); $('name').addEventListener('change', () => { $('name').value = hero.name; fitTitle() }); $('name').addEventListener('keydown', e => { if (e.key === 'Enter') $('name').blur(); e.stopPropagation() })
const KEYS = {ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down'}
function steer(way, on) { const b = document.querySelector(`.key[data-way=${way}]`); b?.classList.toggle('held', on); if (way === 'left' || way === 'right') { want[way] = on; if (on) { want.go = true; steered() } } else if (on) { want.go = way === 'up'; steered() } }
const steered = () => { if (hero && !hero.steered) { hero.steered = true; setTimeout(() => { if (mode === 'walk') say(T.hit) }, 1800) } }
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && mode === 'draw' && !demo && board.strokes.length) { e.preventDefault(); board.undo() } return } if (mode === 'walk') { if (KEYS[e.code]) { steer(KEYS[e.code], true); e.preventDefault() } else if (e.code === 'Space' && (document.activeElement === body || document.activeElement === set)) { toss(); e.preventDefault() } } })
addEventListener('keyup', e => { if (KEYS[e.code]) steer(KEYS[e.code], false) }); addEventListener('blur', () => { for (const w of ['left', 'right']) steer(w, false) })
document.querySelectorAll('.key').forEach(b => { b.addEventListener('pointerdown', e => { b.setPointerCapture?.(e.pointerId); steer(b.dataset.way, true) }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => steer(b.dataset.way, false)); b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { steer(b.dataset.way, true); e.preventDefault() } }); b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') steer(b.dataset.way, false) }) })
{ const pad = $('pad'), knob = pad.querySelector('.knob'); let id = null; const move = e => { const r = pad.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); want.pad = [x / l, -y / l]; knob.style.transform = `translate(${x / l * 30}px,${y / l * 30}px)`; steered() }
  pad.addEventListener('pointerdown', e => { id = e.pointerId; pad.setPointerCapture?.(id); knob.style.transition = ''; move(e) }); pad.addEventListener('pointermove', e => { if (e.pointerId === id) move(e) }); for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, e => { if (e.pointerId !== id) return; id = null; want.pad = null; knob.style.transition = 'transform .25s cubic-bezier(.3,1.7,.5,1)'; knob.style.transform = '' }) }
const stick = () => { if (want.pad) { const [x, y] = want.pad; return [1, 0, Math.abs(x) < .15 ? 0 : -x, y < -.62 && Math.abs(x) < .6 ? 0 : 1] } return [1, 0, (want.left ? 1 : 0) - (want.right ? 1 : 0), want.go ? 1 : 0] }
for (const t of ['tall', 'wide']) $(t).onclick = () => film?.again(t)
$('video').onclick = async () => { const F = await import('./film.js'); film = F.createFilm({T, clay, stage, board, set, hero, load, beside, draw, mould: () => mouldAll($('film')), done() { film = null; setMode('walk'); grade(); resize(); walk({quick: true}) }}); setMode('film'); screen('film'); page.film = film; film.again(touch || aspect() < .8 ? 'tall' : 'wide') }
$('back').onclick = () => film?.close()

// ---- every picture
function resize() { if (mode === 'film') return; stage.size(innerWidth, innerHeight); grade(); const tall = stage.tall; if (resize.was !== `${innerWidth}x${innerHeight}`) { const grew = !!resize.was; resize.was = `${innerWidth}x${innerHeight}`; board.size(); if (grew && demo) { demo.off = true; demo.stop?.(); board.still(); demo = null; example() } } fitTitle(); for (const s of SCREENS) if (!$(s).hidden) mouldAll($(s)); page.tall = tall; if (mode === 'draw') stage.set(stage.above) }
let before = 0, turned = 0
function tick(now) {
  requestAnimationFrame(tick); const ms = now - before; before = now; const dt = clamp(ms / 1000, .001, .09); page.ms = ms
  for (const w of waiting) if (w.f()) { waiting.delete(w); w.ok() }
  if (document.hidden) return
  if (mode === 'film') { film?.step(dt); return }
  if (mode === 'start') return
  const out = []; let focus = null, near_ = [0, 0, Math.max(stage.wide, stage.high) * .56, .2], ink = false
  stage.step(dt); if (stage.up < .999) { board.step(dt); ink = true }
  if (mode === 'draw') {
    if (demo?.step) demo.step(dt); if (leaving) { leaving.step?.(dt); if (!leaving.puppet || Math.abs(leaving.puppet.out[12]) > stage.wide * .5 + .9 * 1) leaving = null }
    const p = demo?.puppet || leaving?.puppet; if (leaving) { stage.gone = 0; board.dirty = true } out.push(...board.things({eyes: !demo?.step})); if (p) out.push(...draw([p]))
    if (!board.dirty && !p) { times.length = slow = 0; return } board.dirty = false
  }
  if (mode === 'rise') { rise?.step(dt); out.push(...board.things({eyes: (rise?.t || 9) < .07}), ...draw([hero.puppet])); const m = hero.puppet.out; near_ = stage.up < .5 ? near_ : [m[12] * (rise?.t ? 1 : 0), 0, near() * 1.2, .5]; if (rise && !rise.t) actorPose(dt) }
  if (mode === 'sink') { if (sink) { sink.step(dt); out.push(...draw([hero.puppet])); const [x, y] = sink.shift; near_ = [x + hero.puppet.out[12] * 0, y, Math.max(stage.wide, stage.high) * .6, .4]; if (sink.done) { stage.set(stage.above); stage.up = 0; stage.gone = 0; near_ = [0, 0, Math.max(stage.wide, stage.high) * .56, .2]; out.length = 0; out.push(...board.things()) } } else if (hero && gone > 0) { const c = stage.cam.t; if (actor) { actor.pose(dt); const p = [actor.x * WORLD, actor.y * WORLD, 0]; hero.puppet.out = place(p, [1, 0, 0, 0], ease(gone)).map((v, i) => i === 12 ? p[0] - p[0] * ease(gone) : i === 13 ? p[1] - p[1] * ease(gone) : v); out.push(...draw([hero.puppet])) } near_ = [c[0], c[1], 1.6, .5] } else near_ = [stage.cam.t[0], stage.cam.t[1], 1.2, .2]; ink = !sink || (sink.done ? true : sink.shift) }
  if (mode === 'learn' || mode === 'fail') {
    const s = show, dir = hero.faces; if (s) { s.step(mode === 'learn' ? dt : Math.min(dt, .02)); out.push(...draw(s.actors.map(a => a.puppet))); flag(out, dir * s.flag * WORLD, -.3, s.flagLift, pop(s.flagSize)); if (mode === 'learn' && (++turned & 1)) countUp() } else if (mode === 'fail') { actorPose(dt); out.push(...draw([hero.puppet])) }
    stage.ruler = [0, dir * WORLD, -.62, 3.4]; stage.label = [-1.06, .37, 12, lerp(stage.label[3], 1, 1 - Math.exp(-dt * 4))]; stage.up = Math.min(1, stage.up + dt); const c = stage.cam.t; near_ = [c[0], c[1] + .35, stage.tall ? 2 : 2.35, .6]; focus = stage.cam.d * .97
  } else if (mode !== 'race' && stage.label[3] > 0) stage.label = [stage.label[0], stage.label[1], 12, Math.max(0, stage.label[3] - dt * 1.2)]
  if (mode === 'walk') {
    const a = actor, h = hero; stage.up = Math.min(1, stage.up + dt * 2); a.step(dt, stick()); a.tidyBalls(dt); if (a.fallen > 1.25) a.getUp(); h.walked += dt
    const o = a.watch && a.watch.left > 5.6 ? a.watch : null; if (o && !o.hit && Math.hypot(...a.body(o.b).map((v, i) => v - [a.x, a.y, a.z][i] * WORLD)) < .3) { o.hit = true; a.scare(.55) }
    a.pose(dt, {look: o ? a.body(o.b) : null, calm: !want.go ? 'curious' : h.walked < 2.5 ? 'glad' : 'calm', stir: 1}); balls(a, out); out.push(...draw([h.puppet])); near_ = [h.follow.x, h.follow.y, near() * 1.15, .5]
    if (h.walked > 7 && $('made').hidden && !h.guest) $('made').hidden = false
  }
  if (mode === 'race') { race.step(dt); race.things(out, flag); stage.up = 1; near_ = race.near(); focus = stage.cam.d; stage.ruler = [0, WORLD, race.line[0], race.line[1]]; stage.label = [race.line[0] - .46, .37, 6, 1] }
  stage.picture({things: out, near: near_, focus, ink: stage.up < .9 && ink, time: now / 1000}); page.frames++; page.drawn = now; watch(ms)
}
const actorPose = dt => { const h = hero; h.puppet.out = lay({pos: [0, 0, -h.rig.floor], turn: 0, size: 1, flat: 0, thick: 1, faces: h.faces, root: [0, 0, -h.rig.floor]}); h.puppet.pose(h.stand, {dt, mood: 'curious', squash: .015 * Math.sin(before / 260)}) }
const pop = t => t >= 1 ? 1 : t <= 0 ? 0 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2
function flag(out, x, y, up = 0, size = 1, tint) { if (size <= 0) return; const t = before / 1000, s = place([x, y, up], qmul(qabout([1, 0, 0], .03), qabout([0, 1, 0], .04)), size), m = place([.1, 0, .44], qmul(qabout([0, 0, 1], .09 * Math.sin(t * 2.3)), qabout([1, 0, 0], Math.PI / 2))); out.push({mesh: 'pole', of: [{bones: [s], color: color(C.cream), grain: 2}]}, {mesh: 'flag', of: [{bones: [mul(s, m)], color: color(tint || stage.world.flag), grain: 2}]}) }

// ---- begin
addEventListener('resize', resize); addEventListener('orientationchange', resize); addEventListener('hashchange', () => { if (/^#c=/.test(location.hash) && location.hash !== page.link?.slice(page.link.indexOf('#'))) location.reload() })
addEventListener('error', e => page.errors.push(e.message)); addEventListener('unhandledrejection', e => page.errors.push(String(e.reason?.stack || e.reason)))
set.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 300) })
stage.size(innerWidth, innerHeight); stage.set(stage.above); choose(C.tomato); resize(); title(T.title)
Object.assign(page, {go: learnNow, back, walk, toss, load, T, DRAWINGS, place: place_}); for (const [k, f] of Object.entries({hero: () => hero, actor: () => actor, show: () => show, demo: () => demo})) Object.defineProperty(page, k, {get: f})      // for the tests, and for whoever looks around in the console
setMode('draw'); requestAnimationFrame(tick)
let sent = null, broken = false; try { sent = await open(location.hash) } catch { broken = true }
if (sent) guest(sent); else { screen('draw'); if (broken) bad(); else if (calm) { board.load(place_(DRAWINGS[0])); demo = null; hint() } else example() }
document.fonts.load('880 40px Onest').then(() => { fitTitle(); setTimeout(() => stockWorld(clay, T.m), 900) })
setTimeout(() => load().catch(() => {}), 350)
