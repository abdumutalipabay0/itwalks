/* Films the live robot page while somebody plays with it: a ball, another one, then a pull. The page's own physics, under a clock of our own, so that every picture is exact.
   ITWALKS_MUJOCO=... node assets/play.mjs dog out.webp [light|dark] [--stills folder]     needs Chrome and img2webp  (MIT) */
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {start} from '../web/test/chrome.mjs'

const [robot, out, theme = 'light'] = process.argv.slice(2), W = 960, H = 540, FPS = 20, SECONDS = +process.env.SECONDS || 12, SEED = +process.env.SEED || 7
// when each thing happens, in seconds, and where the hand takes hold, in pixels
const P = {balls: [1.2, 2.9], come: 4.4, grab: 5.2, up: 6.1, drop: 7.8, x: 480, y: 200, dx: 60, dy: -110, closer: 3, ...JSON.parse(process.env.PLAN || '{}')}, QUICK = !!process.env.QUICK
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'play-')), chrome = await start(), p = await chrome.open(`web/robots/${robot}/index.html`, {hash: '#live-clean', width: W, height: H})
await p.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: theme}]})
await p.send('Emulation.setDeviceMetricsOverride', {width: W, height: H, deviceScaleFactor: 1, mobile: false})
await p.send('Page.addScriptToEvaluateOnNewDocument', {source: `{
  let now = 0, q = [], n = 0, s = ${SEED}; const real = requestAnimationFrame.bind(window)
  window.requestAnimationFrame = f => { q.push(f); return ++n }; window.cancelAnimationFrame = () => {}; performance.now = () => now
  Math.random = () => (s = s * 16807 % 2147483647) / 2147483647
  const late = [], wait = setTimeout.bind(window), stop = clearTimeout.bind(window)
  window.setTimeout = (f, ms, ...a) => ms > 400 && window.filming ? late.push({f, at: now + ms, a}) + 1e9 : wait(f, ms, ...a)      // the page's messages go by the clock of the film too
  window.clearTimeout = n => n > 1e9 ? late[n - 1e9 - 1] && (late[n - 1e9 - 1].f = null) : stop(n)
  window.film = ms => { now += ms; const go = q; q = []; for (const f of go) f(now); for (const l of late) if (l.f && l.at <= now) { const f = l.f; l.f = null; f(...l.a) } }; window.shown = () => new Promise(ok => real(() => real(ok)))
}`})
await p.send('Page.reload', {})
await p.until('window.film&&window.itwalks&&document.readyState=="complete"', 20000)
for (let i = 0; i < 400 && !await p.js('!!window.itwalks.sim'); i++) { await p.js('film(16)'); await new Promise(ok => setTimeout(ok, 50)) }
await p.js(`{ const c = document.createElement('style'); c.textContent = '#info,#feet,#panel,#bar,#sheet{visibility:hidden!important}html body.clean #say{display:block!important;top:auto!important;bottom:22px!important;font-size:23px;padding:11px 22px;max-width:640px;transition:none}#hand{position:fixed;left:0;top:0;width:34px;height:34px;z-index:9;pointer-events:none;opacity:0;transition:none}#tag{position:fixed;right:18px;bottom:14px;font:500 15px system-ui;opacity:.62}'
  document.head.append(c)
  document.body.insertAdjacentHTML('beforeend', '<div id="tag">simulation</div><svg id="hand" viewBox="0 0 24 24"><path d="M5 2l14 11h-7l4 8-3 1.4-4-8-4 4.600z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>') }`)
const mouse = (type, x, y) => p.send('Input.dispatchMouseEvent', {type, x, y, button: type === 'mouseMoved' && !held ? 'none' : 'left', buttons: held ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1})
const hand = (x, y, o) => p.js((x, y, o) => { const h = document.getElementById('hand'); h.style.transform = `translate(${x - 6}px,${y - 3}px)`; h.style.opacity = o }, x, y, o)
let held = false
await p.js('window.filming = true')
for (let i = 0; i < (P.closer ?? 3); i++) await p.send('Input.dispatchMouseEvent', {type: 'mouseWheel', x: W / 2, y: H / 2, deltaX: 0, deltaY: -120})
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t), N = SECONDS * FPS, files = []
for (let i = 0; i < 40; i++) await p.js('film(25)')       // a second of walking before the film begins
for (let k = 0; k < N; k++) {
  const t = k / FPS
  if (P.balls.some(b => k === Math.round(b * FPS))) await p.js('itwalks.sim.throwBall()')
  if (t >= P.come && t < P.drop + .6) {
    const {x: cx, y: cy} = P, a = ease((t - P.come) / (P.grab - P.come)), b = ease((t - P.grab) / (P.up - P.grab)), wag = t > P.up ? 34 * Math.sin((t - P.up) * 5) : 0
    const x = W * .9 + (cx - W * .9) * a + P.dx * b + wag, y = H * .92 + (cy - H * .92) * a + P.dy * b
    if (!held && t >= P.grab && t < P.drop) { await mouse('mouseMoved', x, y); held = true; await mouse('mousePressed', x, y) }
    else if (held && t >= P.drop) { held = false; await mouse('mouseReleased', x, y) }
    else await mouse('mouseMoved', x, y)
    await hand(x, y, t < P.drop ? 1 : Math.max(0, 1 - (t - P.drop) / .5))
  }
  await p.js(`film(${500 / FPS});film(${500 / FPS});shown()`)
  if (QUICK && k % 8) continue             // a look at the plan: every eighth picture
  const f = path.join(dir, `f${String(k).padStart(4, '0')}.png`); await p.shot(f); files.push(f)
}
console.log(p.errors)
await p.close(); await chrome.stop()
const keep = process.argv.indexOf('--stills'); if (keep > 0) { fs.mkdirSync(process.argv[keep + 1], {recursive: true}); for (const [i, f] of files.entries()) if (QUICK || i % 10 === 0) fs.copyFileSync(f, path.join(process.argv[keep + 1], path.basename(f))) }
const r = spawnSync('img2webp', ['-loop', '0', '-lossy', '-q', '62', '-m', '6', '-d', String(1000 / FPS), ...files, '-o', out], {stdio: 'inherit'})
fs.rmSync(dir, {recursive: true, force: true}); console.log(r.status, fs.statSync(out).size)
