/* node web/home/make/stills.mjs DOG [prints|beds|servos|hero|flat|card|readme] : every picture of the front page. What is printed on things comes from the finished dog in DOG; the rest is taken from the live robot itself, so that
   nothing jumps when it takes over: the first still for wide and for high windows (and where it lies, in model/hero.js and page.css), the two servos, the pictures for browsers without 3D, the card for links, the icon for
   phones. After every build.mjs. Needs Chrome, cwebp and a Mac.  (MIT) */
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {DOGS} from './dog.mjs'
import {bedName, short} from './sheets.mjs'
const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '../..'), model = path.join(here, '../model'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stills-')), [from, only] = process.argv.slice(2)
process.env.ITWALKS_MUJOCO ||= tmp
const {start} = await import('../../test/chrome.mjs'), chrome = await start({gpu: true}), clear = p => p.send('Emulation.setDefaultBackgroundColorOverride', {color: {r: 0, g: 0, b: 0, a: 0}})
const webp = (png, out, q, alpha = 100) => { execFileSync('cwebp', ['-quiet', '-q', String(q), '-alpha_q', String(alpha), '-m', '6', '-sharp_yuv', png, '-o', out]); console.log(path.relative(web, out), fs.statSync(out).size, 'bytes') }

if (!only || only === 'prints') for (const [name, dir] of Object.entries(DOGS)) {
  const f = path.join(from, dir), read = x => fs.readFileSync(path.join(f, x), 'utf8'), step = fs.readFileSync(await studio(`step('${name}',412,309)`, 412, 309, 2)).toString('base64')      // the step of the guide in the colours of the page
  const p = await chrome.open('web/home/make/prints.html', {width: 1024, height: 1536}), png = path.join(tmp, 'prints.png'); await p.until('window.fill'); await clear(p)
  if (!await p.js(o => window.fill(o), {guide: read('build.md'), picture: 'data:image/png;base64,' + step, list: short(read('parts.md'))})) console.log(name + ': something on the sheets does not fit')
  await p.shot(png, {x: 0, y: 0, width: 1024, height: 1536}); await p.close(); webp(png, path.join(model, name + '.webp'), 78)
}
/** The print beds of a dog, from its own files: a part is a list of corners and triangles, a bed is as long and as wide as its printer. */
const bedsOf = dir => { const at = path.join(from, dir, 'print/plates'), num = (t, tag, names) => [...t.matchAll(new RegExp(`<${tag} ${names.map(n => `${n}="([^"]+)"`).join(' ')}`, 'g'))].flatMap(m => m.slice(1).map(Number)), mat = {graphite: 'shell', black: 'black', accent: 'accent'}
  return fs.readdirSync(at).filter(f => f.endsWith('.3mf')).sort().map(f => { const {code, color, of} = bedName(f); if (!mat[color]) throw new Error(`${f}: a bed whose name says no color that the pages know`); return {name: code, mat: of === 'TPU' && color === 'black' ? 'rubber' : mat[color], parts: execFileSync('unzip', ['-p', path.join(at, f), '3D/3dmodel.model'], {encoding: 'utf8', maxBuffer: 1e9}).split('<object ').slice(1).map(o => ({p: num(o, 'vertex', ['x', 'y', 'z']), t: num(o, 'triangle', ['v1', 'v2', 'v3'])}))} }) }
if (!only || only === 'beds') for (const [name, dir] of Object.entries(DOGS)) { const beds = bedsOf(dir), h = Math.ceil(beds.length / 4) * 290; webp(await studio((beds, h) => window.beds(beds, 960, h), 960, h, 1.25, false, [beds, h]), path.join(model, `beds-${name}.webp`), 76) }
/** A picture from make/studio.html. */
async function studio(call, w, h, dpr, empty = true, given = []) {
  const p = await chrome.open('web/home/make/studio.html', {width: w, height: h, dpr}), png = path.join(tmp, 'studio.png'); await p.until('window.ok', 60000)
  if (empty) await clear(p)
  await p.js(call, ...given); await p.js('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))'); if (!given.length) await p.js(call); await p.shot(png, {x: 0, y: 0, width: w, height: h}); const wrong = p.errors.filter(e => !e.includes('favicon')); if (wrong.length) console.log(wrong.join('\n')); await p.close(); return png
}
if (!only || only === 'servos') for (const n of Object.keys(DOGS)) webp(await studio(`servo('${n}',144,108)`, 144, 108, 2.6667), path.join(model, `servo-${n}.webp`), 82)

/** The page with nothing on it but the robot, on nothing. */
async function bare(o) {
  const p = await chrome.open('web/index.html?still', o); await p.until('window.ok', 60000)
  await p.js(`document.querySelectorAll('header,main>*:not(#hero),#hero>*:not(#place),#wall').forEach(e=>e.style.visibility='hidden');document.documentElement.style.background='none';1`); await clear(p); await p.js('new Promise(ok=>setTimeout(ok,500))'); return p      // the arrow fades
}
// fill: how much of its room the dog takes, across and up; low: so much below the middle, because it raises its nose when it turns
const VIEWS = {wide: {az: .62, el: .14, o: {width: 1440, height: 900, dpr: 1.5}, fill: [.76, .84], low: 0, q: 74}, tall: {az: .52, el: .16, o: {width: 390, height: 844, dpr: 2.6, mobile: true}, fill: [.84, .84], low: .005, q: 74}}, round = x => +x.toFixed(4)
const write = H => fs.writeFileSync(path.join(model, 'hero.js'), `// written by make/stills.mjs: how the first picture is taken, and how much of its room the larger dog needs, in slopes of the camera\nexport const HERO = ${JSON.stringify(H)}\n`)
if (!only || only === 'hero') {
  const H = Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, {az: v.az, el: v.el, dist: 1.5, at: .115, w: .4, h: .3, x: 0, y: 0}])), css = []; write(H)
  for (const [k, v] of Object.entries(VIEWS)) {
    const p = await chrome.open('web/index.html?still', v.o); await p.until('window.ok', 60000)
    const [x0, y0, x1, y1] = await p.js(() => { itwalks.set('DS3235'); const c = itwalks.cam; return itwalks.box.map((q, j) => (q - (j % 2 ? c.cy : c.cx)) / c.S) })
    Object.assign(H[k], {w: round((x1 - x0) / v.fill[0]), h: round((y1 - y0) / v.fill[1]), x: round(-(x0 + x1) / 2), y: round(v.low - (y0 + y1) / 2)}); await p.close()
  }
  write(H)
  for (const [k, v] of Object.entries(VIEWS)) {
    const p = await bare(v.o), at = await p.js(() => { const c = itwalks.cam, b = itwalks.box; return {S: c.S, cx: c.cx, cy: c.cy, b} })
    const crop = [Math.max((1 - at.cx) / at.S, (at.b[0] - at.cx) / at.S - .04), (at.b[1] - at.cy) / at.S - .012, Math.min((v.o.width - 1 - at.cx) / at.S, (at.b[2] - at.cx) / at.S + .1), (at.b[3] - at.cy) / at.S + .04].map(round), png = path.join(tmp, k + '.png')      // the shadow falls to the right
    await p.shot(png, {x: at.cx + crop[0] * at.S, y: at.cy + crop[1] * at.S, width: (crop[2] - crop[0]) * at.S, height: (crop[3] - crop[1]) * at.S}); await p.close()
    webp(png, path.join(model, `still-${k}.webp`), v.q)
    css.push(`${k === 'tall' ? '@media(max-aspect-ratio:9/10){' : ''}#still{--S:min(100cqw/${H[k].w},100cqh/${H[k].h});left:calc(50cqw + var(--S)*${round(H[k].x + crop[0])});top:calc(50cqh + var(--S)*${round(H[k].y + crop[1])});width:calc(var(--S)*${round(crop[2] - crop[0])});height:calc(var(--S)*${round(crop[3] - crop[1])})}${k === 'tall' ? '}' : ''}`)
  }
  const f = path.join(here, '../page.css'), t = fs.readFileSync(f, 'utf8'), a = t.indexOf('\n', t.indexOf('/* still:')) + 1; fs.writeFileSync(f, t.slice(0, a) + css.join('\n') + '\n/* /still */\n')
}
/** For the browsers without 3D: a scene of the page in a picture of w x h, on the colour of the page, so that no edge of a shadow shows. rooms: where things stand in it. */
async function flat(scene, w, h, rooms, out, q, dpr = 1.2) {
  const p = await bare({width: w, height: h, dpr}), png = path.join(tmp, 'flat.png'); await p.js(`document.documentElement.style.background='#f1f1ef'`)
  await p.js((n, r) => { itwalks.furnish(r); itwalks.at(itwalks.STOPS[n]) }, scene, rooms); await p.js('new Promise(ok=>setTimeout(ok,300))'); await p.shot(png, {x: 0, y: 0, width: w, height: h}); if (p.errors.length) console.log(p.errors.join('\n')); await p.close(); webp(png, out, q)
}
if (!only || only === 'flat') {
  const all = (w, h, x) => ({x, y: x, w: w - 2 * x, h: h - 24 - x})
  await flat(1, 1200, 760, {film: all(1200, 760, 10)}, path.join(model, 'apart.webp'), 74); await flat(2, 1200, 700, {laid: all(1200, 700, 16)}, path.join(model, 'laid.webp'), 70)
  await flat(3, 1200, 760, {plug: {x: 20, y: 14, w: 760, h: 716}, phone: {x: 838, y: 16, w: 338, h: 712}}, path.join(model, 'plug.webp'), 70, 1)
}
if (!only || only === 'card') { execFileSync('sips', ['-z', '630', '1200', await studio('card()', 1200, 630, 2, false), '--out', path.join(web, 'card.png')], {stdio: 'ignore'}); fs.copyFileSync(await studio('icon()', 180, 180, 1, false), path.join(web, 'icon-180.png')); console.log('card.png', fs.statSync(path.join(web, 'card.png')).size) }
if (only === 'readme') await flat(4, 1400, 860, {end: {x: 10, y: 10, w: 1380, h: 820}}, path.join(web, '../assets/robot-dog.webp'), 80, 1)      // only when it is asked for: a film may stand there
await chrome.stop(); fs.rmSync(tmp, {recursive: true, force: true})
