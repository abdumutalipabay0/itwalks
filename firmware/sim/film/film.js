/* The film: from a bare ESP32 to a walking dog. The pages are the real ones, and so is the program behind them (sim/board.js); the robot beside the phone moves in MuJoCo as its servos do.
   window.frame() makes one picture, 1/30 s later than the last one.  (MIT) */
import {Body, camera, createStage, mul} from '/firmware/pages/robot.js'
import {Board} from '/firmware/sim/board.js'

const $ = id => document.getElementById(id), DT = 1 / 30, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = x => { x = clamp(x); return x * x * (3 - 2 * x) }, lerp = (a, b, t) => a + (b - a) * t, RAD = Math.PI / 180
const file = await (await fetch('/film/robot.json')).text(), full = new Body(await (await fetch('/film/drawing.json')).json()), phys = await (await fetch('/film/physics.json')).json()
const stage = createStage($('gl')); stage.load(full)

// ------------------------------------------------------------------ time
let t = 0, fast = 1; const waits = [], moves = new Set()
const wait = s => new Promise(ok => waits.push({at: t + s, ok})), until = async (what, most = 60) => { for (let k = 0; k < most * 30; k++) { if (await what()) return; await wait(DT) } throw new Error('it never came: ' + what) }
/** f(0..1) over some seconds of the film. */
const move = (s, f) => new Promise(ok => moves.add({from: t, s, f, ok}))
const settle = () => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = ok; c.port2.postMessage(0) })

// ------------------------------------------------------------------ the robot: MuJoCo, and its servos as sim/board.js has them
const mj = await (await import('/mujoco/mujoco.js')).default({print() {}, printErr() {}}), m = mj.MjModel.from_xml_string(phys.xml), d = new mj.MjData(m)
const robot = {hangs: true, high: .062, x: 0, n: 0}
const board = window.board = await Board.start({seed: 11, robot: null})
const HANG = phys.home[2] + robot.high
function put(joints, z) { mj.mj_resetData(m, d); d.qpos.set([0, 0, z, 1, 0, 0, 0, ...joints.map(a => a * RAD)]); d.ctrl.set(joints.map(a => a * RAD)); mj.mj_forward(m, d) }
put(full.home, HANG)
function physics(s) {
  const n = Math.round(s / .005), want = board.robot ? board.truth : full.home
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 12; j++) d.ctrl[j] = want[j] * RAD
    mj.mj_step(m, d)
    if (robot.hangs) { d.qpos.set([0, 0, robot.z ?? HANG, 1, 0, 0, 0]); d.qvel.fill(0, 0, 6) }
  }
}

// ------------------------------------------------------------------ the picture
const q4 = (p, [w, x, y, z]) => new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0, 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0, ...p, 1])
const view = {yaw: 54, el: 16, x: 0, y: 0, room: {x: 40, y: 120, w: 820, h: 540}, stand: 1, know: () => 1, glow: null}, home = full.seen.flat()
const CLAY = [.875, .875, .862], HOT = [1, .463, .165, 1], own = l => { for (let i = l; i >= 0; i = full.links[i].on) { const j = full.links[i].turns.find(t => t.joint !== undefined); if (j) return j.joint } return -1 }
const flat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -full.pic.high * .001, 1])
function world() {
  const q = [...d.qpos.subarray(7, 19)].map(a => a / RAD), root = mul(q4([...d.qpos.subarray(0, 3)], [...d.qpos.subarray(3, 7)]), flat), M = full.at(q).map(x => mul(root, x)), up = HANG - phys.home[2]
  const [x, y] = [view.x, view.y], shift = home.map(p => [p[0] + x, p[1] + y, p[2] + (view.lift ?? up)]), cam = camera([...shift, [x + .19, y, 0], [x - .19, y, 0]], {yaw: view.yaw, el: view.el}, view.room, view.fill ?? .9, 4.6)
  const things = full.links.map((_, l) => { const j = own(l), k = view.know(j); return {link: l, m: M[l], tint: view.glow !== null && j >= 0 && full.moves[view.glow][l] ? HOT : k < 1 ? [...CLAY, 1 - k] : null} })
  if (view.stand > .01) things.push({link: full.plate, m: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, view.stand, 0, 0, 0, up + full.floor * -view.stand * 0 - full.floor * (view.stand - 1) * 0 + (view.standZ ?? 0), 1])})
  // the light and its shadow go along with the robot
  const lo = full.lo.slice(), hi = full.hi.slice(); full.lo = [lo[0] + x, lo[1] + y, 0]; full.hi = [hi[0] + x, hi[1] + y, hi[2] + up]
  stage.draw([{cam, things, floor: 0, go: [0, 0, 0, view.dots ?? 0]}]); full.lo = lo; full.hi = hi
  return cam
}
Object.assign(view, {standZ: -full.floor})        // the boards reach from the belly down to the floor
{ const up = -full.floor; robot.high = up; robot.z = phys.home[2] + up; put(full.home, robot.z) }

// ------------------------------------------------------------------ the two pages
/** Loads a page with a clock of its own and what it finds in place of the network. */
async function open(frame, url, before) { frame.src = 'about:blank'; await new Promise(ok => { frame.onload = ok; window.dress = before; frame.src = url }); return frame.contentWindow }
const laptop = w => { const port = window.port = board.port(); port.connected = true; Object.defineProperty(w.navigator, 'serial', {value: Object.assign(new w.EventTarget(), {requestPort: () => wait(.45).then(() => port), getPorts: async () => [port]})}) }
const phone = w => { w.WebSocket = class { constructor() { return board.socket() } }; const f = w.fetch.bind(w); w.fetch = (u, o) => /^(state|do|robot\.json)$/.test(u) ? board.fetch('/' + u, o) : f(u, o) }
let A = null, B = null
const finger = (x, y, o = 1) => { $('finger').style.transform = `translate(${x}px,${y}px)`; $('finger').style.opacity = o }, at = {x: 1100, y: 760}, K = 324 / 413
/** The finger goes to a point of the phone's page. */
async function go(x, y, s = .32) { const r = $('screen').getBoundingClientRect(), k = r.width / 390, X = r.left + x * k, Y = r.top + y * k, {x: x0, y: y0} = at; await move(s / Math.min(fast, 2.5), a => { const e = ease(a); finger(at.x = lerp(x0, X, e), at.y = lerp(y0, Y, e)) }) }
const spot = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, ev = (e, type, x, y) => e.dispatchEvent(new (e.ownerDocument.defaultView.PointerEvent)(type, {bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, pointerType: 'touch'}))
async function press(down = .1) { await move(down / Math.min(fast, 2), a => { $('finger').style.scale = lerp(1, .8, a) }); move(.12, a => { $('finger').style.scale = lerp(.8, 1, a) }) }
async function tap(e, s) { const [x, y] = spot(e); await go(x, y, s); await press(); const D = e.ownerDocument.defaultView.Element.prototype; ev(e, 'pointerdown', x, y); ev(e, 'pointerup', x, y); e.click(); void D }
const by = (w, text) => [...w.document.querySelectorAll('button')].find(b => b.textContent.trim() === text && b.offsetParent), shown = () => B.look.shown, on = (...n) => until(() => n.includes(shown().split(':')[0]))
const words = async (text, s = .35) => { const h = $('words').firstElementChild; if (+getComputedStyle(h).opacity) await move(.2, a => { h.style.opacity = 1 - a }); h.textContent = text; if (text) await move(s, a => { h.style.opacity = ease(a); h.style.transform = `translateY(${(1 - ease(a)) * 12}px)` }) }
const speed = x => { fast = x; $('fast').textContent = `${x} x faster`; move(.2, a => { $('fast').style.opacity = x > 1 ? a : 0 }) }

// ------------------------------------------------------------------ the story
const says = (j, way) => { const x = B.look.body.joints[j], s = `${x.says}: ${way > 0 ? x.plus : x.minus}`; return s[0].toUpperCase() + s.slice(1) }
async function round(slow) {                       // the robot moves something, the person taps what it was
  await on('what'); const m = board.look(); if (slow) await wait(slow)
  if (!m) return tap(by(B, 'Nothing'), .3)
  const part = B.look.body.parts.findIndex(p => p.joints.includes(m.joint)), was = B.look.at.plug
  await until(() => B.document.querySelector('.dot')?.style.visibility === 'visible'); await tap(B.document.querySelectorAll('.dot')[part], slow ? .5 : .3); await on('which'); if (slow) await wait(slow * .8)
  await tap([...B.document.querySelectorAll('.tile')].find(b => b.getAttribute('aria-label') === says(m.joint, m.way)), slow ? .45 : .3); await until(() => B.look.at.plug !== was || B.look.S.state !== 'finding')
}
async function fit(j, pause) {                      // plus and minus until the leg stands as in the picture
  const zero = B.look.body.joints[j].zero, off = () => zero - board.truth[j]
  for (let k = 0; k < 90 && Math.abs(off()) > .45; k++) { const label = says(j, off()).split(': ')[1], b = [...B.document.querySelectorAll('.trim button')].find(b => b.getAttribute('aria-label') === label), [x, y] = spot(b); if (!k) { await go(x, y, .35); await press() } const was = B.look.S.zero.trim[j]; ev(b, 'pointerdown', x, y); ev(b, 'pointerup', x, y); await until(() => B.look.S.zero.trim[j] !== was, 3); await wait(k < 3 && pause ? .12 : .05) }
}
async function story() {
  // 1. the board on its cable
  $('phone').style.transform = 'translateX(460px)'
  A = await open($('page'), '/web/flash.html#dog-ds3235', laptop)
  await until(() => A.document.body.dataset.page === 'start' && A.document.querySelector('input:checked')); await wait(1.3)
  const arrow = (x, y, o = 1) => { $('arrow').style.transform = `translate(${x}px,${y}px)`; $('arrow').style.opacity = o }, b = by(A, 'Load the program'), [bx, by_] = spot(b)
  await move(.8, a => arrow(lerp(760, bx + 20, ease(a)), lerp(650, by_ + 8, ease(a)), clamp(a * 4))); await wait(.15); b.click(); move(.5, a => arrow(bx + 20, by_ + 8, 1 - a))
  await until(() => A.document.body.dataset.page === 'done'); await wait(2.3)
  // 2. the phone. The robot of the page becomes the one on the table
  B = await open($('screen'), '/firmware/pages/index.html?look', phone); await until(() => B.look?.shown === 'wires'); B.look.at.yaw = 112
  await wait(.3)
  move(.6, a => { $('page').style.opacity = 1 - ease(a) }).then(() => { $('page').remove(); A = null }); await move(.75, a => { $('phone').style.transform = `translateX(${460 * (1 - ease(a))}px)` })
  move(.5, a => { $('true').style.opacity = a * .75 }); await wait(1.1)
  // 3. plugged in anywhere
  const pic = B.document.querySelector('.pic'), r = pic.getBoundingClientRect(), y = r.top + r.height * .55; await go(130, y, .4); await press(.1); ev(pic, 'pointerdown', 130, y)
  await move(.9, a => { const x = lerp(130, 130 + (112 - view.yaw) / .55, ease(a)), s = $('screen').getBoundingClientRect(), k = s.width / 390; finger(at.x = s.left + x * k, at.y = s.top + y * k); ev(pic, 'pointermove', x, y) }); ev(pic, 'pointerup', 236, y); await wait(.45)
  await tap(by(B, 'Start'), .5)
  words('What moved?')
  await round(1.5); await round(1); await round(.6); words(''); await wait(.2); speed(3)
  while (B.look.S.state === 'finding') {  if (shown().startsWith('what')) await round(0); else await wait(DT) }
  speed(1); await on('zero'); words('All found.'); await wait(1.2)
  // 4. the zero
  await tap(by(B, 'Go on'), .4); words(''); await on('leg'); words('Leg by leg, as in the picture.'); let fits = 0
  while (B.look.S.state === 'zero') {
    await until(() => /^(leg|same|travel)/.test(shown()) || B.look.S.state !== 'zero'); if (B.look.S.state !== 'zero') break
    const was = shown(), next = () => until(() => shown() !== was || B.look.S.state !== 'zero', 8)
    if (was === 'same') { speed(1); words('All feet the same way?'); await wait(5.2); await tap(by(B, 'Yes'), .4); words(''); await next(); continue }
    if (was === 'travel') { await until(() => B.look.at.shows && B.look.S.zero.there); await wait(1); await tap(B.document.querySelector('.tile'), .4); await next(); continue }
    const j = +was.split(':')[1]; view.glow = null; await fit(j, fits < 2); fits++; await wait(fits < 3 ? .35 : .05); await tap(by(B, 'It fits'), .3); await next()
    if (fits === 2) { speed(4); words('') }
  }
  speed(1); await on('ready'); view.glow = null; finger(at.x, at.y, 0); await wait(.4)
  // 5. onto the floor
  const lying = full.joints.map(j => j.rest), z0 = robot.z, from = [...d.qpos.subarray(7, 19)].map(a => a / RAD); robot.fold = lying; let low = null
  await move(1.1, a => { const e = ease(a), q = from.map((v, i) => lerp(v, lying[i], e)), M = full.at(q); low ??= Math.min(...full.at(lying).flatMap((x, l) => full.points(full.at(lying), full.links.map((_, i) => i === l)).map(p => p[2]))) - full.pic.high * .001; robot.z = lerp(z0, -low + .002, e); robot.set = q; view.stand = 1 - ease(a * 1.6); view.lift = lerp(-full.floor, 0, e); void M })
  view.stand = 0; view.dots = full.size * .13; robot.set = null; board.servos.forEach((s, i) => { const j = board.robot.joints[i]; s.at = s.way * (lying[i] - j.zero) - s.horn }); robot.hangs = false; await wait(.4)
  await tap(by(B, 'Stand'), .5); words('Stand.'); await until(() => B.look.S.state === 'standing', 14); await wait(.5); words('')
  // 6. it walks
  const stick = B.document.querySelector('.stick'), [sx, sy] = spot(stick), R = stick.getBoundingClientRect().width * .3; await go(sx, sy, .4); await press(.1); ev(stick, 'pointerdown', sx, sy); view.follow = true
  const push = async (x0, y0, x1, y1, s) => move(s, a => { const e = ease(a), x = sx + R * lerp(x0, x1, e), y = sy - R * lerp(y0, y1, e), p = $('screen').getBoundingClientRect(), k = p.width / 390; finger(at.x = p.left + x * k, at.y = p.top + y * k); ev(stick, 'pointermove', x, y) })
  words('It walks.'); await push(0, 0, 0, 1, .4); await wait(3.4); words(''); move(4, a => { view.yaw = lerp(54, 30, ease(a)) }); await push(0, 1, -.62, .75, .5); await wait(3); await push(-.62, .75, 0, 1, .4); await wait(1.8); await push(0, 1, 0, 0, .3); ev(stick, 'pointerup', sx, sy); await go(300, 900, .5); await wait(1)
  $('end').innerHTML = (await (await fetch('/web/logo.svg')).text()) + '<p>github.com/abdumutalipabay0/itwalks</p>'; await move(.5, a => { $('end').style.opacity = ease(a) }); await wait(2.2); window.over = true
}

// ------------------------------------------------------------------ one picture
let failed = null, turns = 0
window.frame = async () => {
  if (failed) throw failed
  const f = $('page')?.contentWindow, g = $('screen').contentWindow
  t += DT; board.advance(DT * fast)
  for (const w of waits.splice(0)) w.at <= t + 1e-6 ? w.ok() : waits.push(w)
  for (const x of [...moves]) { const a = clamp((t - x.from) / Math.max(x.s, .001)); x.f(a); if (a >= 1) { moves.delete(x); x.ok() } }
  for (let k = 0; k < 6; k++) await settle()
  f?.tick?.(1000 * DT); g?.tick?.(1000 * DT * fast); for (let k = 0; k < 4; k++) await settle()
  if (robot.set) { d.qpos.set([0, 0, robot.z, 1, 0, 0, 0, ...robot.set.map(a => a * RAD)]); d.qvel.fill(0) } else for (let k = 0; k < fast; k++) physics(DT)
  if (view.follow) { view.x += (d.qpos[0] - view.x) * .3; view.y += (d.qpos[1] - view.y) * .3 }
  if (!$('page') || +$('page').style.opacity < 1) world()
  turns++; return {t, over: !!window.over, page: A ? A.document.body.dataset.page : shown?.() }
}
story().catch(e => { failed = e; console.error(e) }); window.ready = true
