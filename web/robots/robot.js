/* One robot of the gallery, by its name in the address (#cat): the sentence it was made from, the robot as it walks, and "Drive it". Shapes, steps, numbers and the physics are those of the page that
   gallery/make.py writes for it, NAME/index.html; here they stand in the light of the other pages.  (MIT) */
import {createScene, TR, pose, sub, cross, dot, norm} from '../scene.js'
import {createDrive} from '../drive.js'
import {createEngine} from '../engine.js'
import {controls} from '../steer.js'

const $ = id => document.getElementById(id), NAMES = ['cat', 'crab', 'dino', 'dog', 'turtle', 'spider', 'cola'], still = matchMedia('(prefers-reduced-motion: reduce)').matches
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer
let scene = null, robot = null, drive = null, engine = null, shown = '', last = 0, shot = null
const hands = controls(() => drive)

/** Triangles of a packed mesh: round where two faces meet flatly, sharp at an edge. */
function triangles(m) {
  const v = new Int16Array(bytes(m.v)), f = m.u ? new Uint16Array(bytes(m.f)) : new Int32Array(bytes(m.f)), at = i => [v[3 * i] * m.s, v[3 * i + 1] * m.s, v[3 * i + 2] * m.s], key = i => `${v[3 * i] >> 3},${v[3 * i + 1] >> 3},${v[3 * i + 2] >> 3}`, around = new Map(), N = [], out = []
  for (let i = 0; i < f.length; i += 3) { const [a, b, c] = [0, 1, 2].map(j => at(f[i + j])), n = cross(sub(b, a), sub(c, a)); N.push(n); for (let j = 0; j < 3; j++) { const k = key(f[i + j]); if (!around.has(k)) around.set(k, []); around.get(k).push(n) } }
  for (let i = 0; i < f.length; i += 3) { const n = N[i / 3], u = norm(n); for (let j = 0; j < 3; j++) { const s = [0, 0, 0]; for (const o of around.get(key(f[i + j]))) if (dot(norm(o), u) > .72) for (let k = 0; k < 3; k++) s[k] += o[k]; out.push(...at(f[i + j]), ...norm(s)) } }
  return out
}
/** The words of the test, for whoever has not taken part in it. */
const said = t => { const w = t.replace(/, \w+_\w+$/, '').replace(/^bad to good (.+), at .*$/, 'volts on $1'); return w[0].toUpperCase() + w.slice(1) }
async function load(name) {
  const page = new DOMParser().parseFromString(await fetch(`${name}/index.html`).then(r => { if (!r.ok) throw new Error(r.status); return r.text() }), 'text/html')
  const D = JSON.parse([...page.scripts].map(s => /^const DATA=(.*);$/m.exec(s.textContent)?.[1]).find(Boolean)), R = D.robots[0], sheet = D.sheet, meshes = D.meshes.map(triangles)
  if (name !== shown) return
  drive?.end(); drive = null; $('drive').hidden = true
  const title = name === 'dog' ? 'Yellow dog' : D.title; document.title = `${title}, made with itwalks`; $('name').textContent = title; $('sentence').textContent = page.getElementById('asked')?.textContent || ''
  $('files').href = page.getElementById('files')?.href || `https://github.com/abdumutalipabay0/itwalks/tree/main/gallery/${name}`
  $('driveIt').hidden = !R.live; $('files').hidden = false; $('why').textContent = R.live ? '' : 'It walks with a program of its own: watch it.'; $('whole').href = `${name}/index.html`
  $('meters').replaceChildren(...sheet.numbers.map(([v, what]) => { const d = document.createElement('div'), t = document.createElement('dt'), n = document.createElement('dd'); t.textContent = said(what); n.textContent = v; d.append(t, n); return d })); $('needs').textContent = [sheet.needs, ...sheet.fixes].join(' '); $('note').textContent = sheet.more
  const F = new Int16Array(bytes(R.frames)), run = R.nb * 7, n = F.length / run, frame = i => Float64Array.from(F.subarray(i * run, i * run + run), (v, j) => j % 7 < 3 ? v * R.scale : v / 32000), geoms = R.geoms.map(g => g.m === undefined || g.m === null ? g : {...g, t: 7, a: meshes[g.m]})
  const parts = scene.parts(geoms, {size: D.size}), M0 = pose(frame(0), R.nb)
  // where the feet are: the lowest point of every body that comes near the floor
  const low = new Map(); for (const g of parts.solid) for (let i = 0; i < g.a.length; i += 18) { const L = g.L, p = [0, 1, 2].map(k => L[k] * g.a[i] + L[4 + k] * g.a[i + 1] + L[8 + k] * g.a[i + 2] + L[12 + k]), M = M0[g.b], w = [0, 1, 2].map(k => M[k] * p[0] + M[4 + k] * p[1] + M[8 + k] * p[2] + M[12 + k]); if (w[2] < .06 * D.size && (!low.has(g.b) || w[2] < low.get(g.b)[2])) low.set(g.b, w) }
  robot = {name, D, R, parts, n, frame, t: 0, feet: [...low].map(([b, at]) => ({b, at, name: ''})), high: M0[1][14]}; shot = null
}

let sayT = 0
const say = (s, ms = 3500) => { const e = $('say'); e.textContent = s; e.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('on'), ms) }
$('driveIt').onclick = async () => {
  const r = robot; $('driveIt').disabled = true; say('Loading the physics, 1.5 MB\u2026', 60000)
  try {
    engine ||= createEngine({workers: 1}); await engine.ready; if (r !== robot) return
    drive = createDrive(engine.mj, scene, r.R.live, {parts: r.parts, nb: r.R.nb, size: r.D.size, feet: r.feet}, {say, meters() {}, pad: o => hands.pad(o)}, {cruise: !still})
    $('drive').hidden = false; $('driveIt').hidden = true; say(matchMedia('(hover: none)').matches ? 'Hold an arrow.' : 'Use the arrow keys.')
  } catch (e) { console.warn(e); engine = null; say('The physics did not load. Check the connection and try again.', 7000) }
  $('driveIt').disabled = false
}
function step(t) {
  const gap = Math.min(1, (t - last) / 1000); last = t; requestAnimationFrame(step)
  if (!robot) return
  const {R, D, parts, frame, n} = robot
  let f; if (drive) { drive.advance(gap); f = drive.frame(); hands.band() } else {
    robot.t = (robot.t + (still ? 0 : gap) * D.fps) % (n - 1); const i = Math.floor(robot.t), M = pose(frame(i), R.nb, frame(i + 1), robot.t - i); f = {actors: [{parts, M}], aim: [M[1][12], M[1][13], robot.high * .7], follow: 6}
  }
  const W = $('view').clientWidth, H = $('view').clientHeight, foot = $('drive').hidden ? 0 : Math.max(0, $('view').getBoundingClientRect().bottom - $('drive').getBoundingClientRect().top), k = 1 - Math.exp(-Math.min(.05, gap) * (f.follow || 6))
  const to = {S: H / 2 / Math.tan(.3), cx: W / 2, cy: (H - foot) / 2, dist: 2.5 * D.size * Math.max(1, 1.1 * H / W), aim: f.aim}; shot = shot && Math.hypot(shot.aim[0] - to.aim[0], shot.aim[1] - to.aim[1]) < 3 * D.size ? {...to, aim: shot.aim.map((v, i) => v + (to.aim[i] - v) * k)} : to
  scene.draw({...f, aim: shot.aim, lens: shot}); scene.pace(gap)
}
const go = () => { const n = location.hash.slice(1); shown = NAMES.includes(n) ? n : 'cat'; robot = null; load(shown).catch(e => { console.warn(e); $('name').textContent = 'This robot did not load'; $('sentence').textContent = 'Reload the page to try again.' }) }
let press = null
scene = createScene($('gl'), {grab: (x, y, e) => { press = [x, y]; return drive?.grab(x, y, e) }, move: (x, y, e, busy) => drive?.move(x, y, e, busy), drop: e => drive?.drop(e)})
if (scene) { Object.assign(scene.cam, {az: -.9, el: .24}); addEventListener('hashchange', go); go(); requestAnimationFrame(t => { last = t; step(t) }) } else { $('name').textContent = 'This page draws with WebGL 2'; $('sentence').textContent = 'Please open it in a current browser.' }
/** For make_pictures.mjs: the robot alone, in the middle of its walk. */
window.robotPage = {get ready() { return robot?.name === shown }, async picture(w, h) {
  const cv = $('gl'), {R, D, parts, frame, n} = robot, c = Object.assign(document.createElement('canvas'), {width: w, height: h}), M = pose(frame(Math.round(n * .3)), R.nb)
  scene.cam.az = -.86; scene.cam.el = .26; scene.draw({actors: [{parts, M}], aim: [M[1][12], M[1][13], robot.high * .75], lens: {S: cv.clientHeight / 2 / Math.tan(.3), cx: cv.clientWidth / 2, cy: cv.clientHeight / 2, dist: 2.3 * D.size}})
  const H = cv.height, W_ = H * w / h; c.getContext('2d').drawImage(cv, (cv.width - W_) / 2, 0, W_, H, 0, 0, w, h); return c.toDataURL('image/webp', .86)
}}
