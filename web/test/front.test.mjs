/* The front page and the pages of its robots in a real browser: light before anybody scrolls, the first robot can be driven, nothing is promised that this browser cannot do,
   old links still open the calculator, every robot has its page, its films and its picture for links.  (MIT)

     ITWALKS_MUJOCO=path/to/package node --test web/test/front.test.mjs */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {missing, ROOT, start} from './chrome.mjs'

const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8'), names = [...html.matchAll(/data-film="robots\/([\w-]+)\/walk"/g)].map(m => m[1])
const about = n => JSON.parse(fs.readFileSync(path.join(ROOT, `gallery/${n}/about.json`), 'utf8')), size = f => fs.statSync(path.join(ROOT, 'web', f)).size

test('every robot of the gallery is on the page, with all that belongs to it and the words of its about.json', () => {
  assert.deepEqual(names, fs.readFileSync(path.join(ROOT, 'gallery/order.txt'), 'utf8').split(/\s+/).filter(Boolean))
  const text = html.replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&')
  for (const n of names) {
    for (const f of ['index.html', 'walk.mp4', 'walk-dark.mp4', 'still.webp', 'still-dark.webp', 'card.jpg']) assert.ok(size(`robots/${n}/${f}`) > 1000, `${n}/${f}`)
    const a = about(n)
    for (const k of ['sentence', 'servos', 'money', 'mind']) assert.ok(text.includes(a[k]), `${n}: ${k} is not the one of about.json; run gallery/make.py`)
    assert.ok(text.includes(`${a.worlds} of 100 worlds`) && text.includes(`designed in ${a.minutes} minutes`), n)
    const [, colour, verdict] = html.split(`data-film="robots/${n}/walk"`)[1].match(/<b(?: class="(\w+)")?>([^<]+)<\/b>/)
    assert.deepEqual([verdict.toUpperCase(), colour], [a.verdict, {'WALKS': undefined, 'WALKS, WITH PROBLEMS': 'look', 'DOES NOT WALK': 'no'}[a.verdict]], `${n}: only a clean verdict is green`)
    const film = fs.readFileSync(path.join(ROOT, `web/robots/${n}/index.html`), 'utf8')
    assert.ok(film.includes(`"${a.worlds} of 100"`), `${n}: its page counts other worlds than the caption`)
  }
  assert.ok(size('../assets/robots.webp') < 5e6, 'robots.webp is over 5 MB')
})

test('"Drive it" stands on every robot that has something to drive, and on no other', () => {
  for (const [i, n] of names.entries()) {
    const live = !/"live":null/.test(fs.readFileSync(path.join(ROOT, `web/robots/${n}/index.html`), 'utf8')), [, to, says] = html.match(new RegExp(`href="robots/${n}/index\\.html(#live)?" data-film.*?<span class="open">([^<]+)<`))
    if (i) assert.deepEqual([to, says], live ? ['#live', 'Drive it'] : [undefined, 'Open in 3D'], n)
    else assert.ok(live && to === undefined && html.includes(`data-robot="robots/${n}/index.html"`), 'the first robot is the one that is live on the page itself')
  }
})

test('a link to a robot shows that robot', () => {
  const seen = new Set()
  for (const n of names) {
    const head = fs.readFileSync(path.join(ROOT, `web/robots/${n}/index.html`), 'utf8').split('<style>')[0], b = fs.readFileSync(path.join(ROOT, `web/robots/${n}/card.jpg`))
    assert.ok(head.includes(`<meta property="og:image" content="https://abdumutalipabay0.github.io/itwalks/robots/${n}/card.jpg">`) && head.includes('<meta name="twitter:card" content="summary_large_image">'), n)
    let i = 2; while (b[i + 1] < 0xc0 || b[i + 1] > 0xc2) i += 2 + b.readUInt16BE(i + 2)      // the frame of a JPEG holds its size
    assert.deepEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [1200, 630], n)
    seen.add(b.toString('base64'))
  }
  assert.equal(seen.size, names.length, 'two robots share a picture')
})

test('the page says what it knows about its own errors, in the numbers of known.json', () => {
  const k = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/known.json'), 'utf8')), {of, scores: [ours, always, alone]} = k.earlier.find(e => e.version === '0.1.0'), text = html.replace(/<[^>]+>/g, '')
  assert.match(html, /href="known\.html"/)
  assert.ok(text.includes(`${of} robots that people had built and was right about ${ours.right}`) && text.includes(`without itwalks was right about ${alone.right.join(' to ')}`) && ours.right === always.right)
  assert.equal(text.includes('Version 0.2 has no result yet'), k.status !== 'done', 'the front page and known.json disagree about version 0.2')
})

test('the folders that the page links to are there, whole, and name no folder of our computer', () => {
  const whole = {cat: ['build.md', 'parts.py', 'solid.py', 'print/TEST_FIRST.stl', 'print/body_1x.stl', 'robot.xml', 'arduino/cat/cat.ino'], crab: ['BUILD.md', 'print/test_cradle.stl', 'simulation/robot.xml', 'arduino/crab/crab.ino']}
  const linked = [...html.matchAll(/itwalks\/tree\/main\/(gallery\/([\w-]+)\/folder)"/g)]
  assert.deepEqual(linked.map(m => m[2]), Object.keys(whole))
  for (const [, at, name] of linked) {
    const files = fs.readdirSync(path.join(ROOT, at), {recursive: true}).map(String)
    for (const f of ['answer.md', 'robot.html', 'walk.mp4', ...whole[name]]) assert.ok(files.includes(f), `${name}: ${f}`)
    for (const f of files) { const p = path.join(ROOT, at, f); if (fs.statSync(p).isFile()) assert.doesNotMatch(fs.readFileSync(p, 'latin1'), /\/(?:private\/|Users\/|home\/\w|var\/folders)/, f) }
  }
})

let chrome
const here = p => p.until(() => document.readyState !== 'loading', 15000, 'the page')      // on a slow computer a question can come before the page
test.before(async () => { if (!missing) chrome = await start() })
test.after(() => chrome?.stop())

const DESK = {width: 1280, height: 800}, PHONE = {width: 390, height: 844, mobile: true}, SIZES = Object.entries({desk: DESK, phone: PHONE})
const FRAME = "document.querySelector('.first iframe')?.contentWindow", LIVE = "!!document.querySelector('.drive.live')", note = p => p.js("document.querySelector('.drive p').textContent")
const wait = ms => new Promise(ok => setTimeout(ok, ms))
/** The physics runs. With a mouse and a quick page it starts by itself; a server on GitHub has no mouse, so there the button has to do it, as for everybody else. */
async function alive(p) {
  await p.until(() => document.readyState === 'complete', 30000, 'the page')
  if (!await p.js(() => matchMedia('(hover:hover) and (pointer:fine)').matches && performance.getEntriesByType('navigation')[0].loadEventStart < 2400)) {
    await wait(1500); assert.equal(await p.js("document.querySelectorAll('iframe').length"), 0, 'physics that nobody asked for'); await p.js("document.querySelector('.drive .go').click()")
  }
  await p.until(LIVE, 45000, 'the physics')
}

for (const [what, o] of SIZES) test(`${what}: films run, no physics before the page has loaded and none at all without a tap on a phone, under 3 MB before scrolling`, {skip: missing, timeout: 120000}, async t => {
  const p = await chrome.open('web/index.html', o)
  try {
    if (o.mobile) await p.until(() => document.querySelector('.stage video')?.currentTime > .3, 15000, 'the first film'); else await alive(p)
    await wait(1500)
    assert.ok(!p.asked.some(f => /engine|power\.json/.test(f)), 'the front page loads the calculator: ' + p.asked)
    if (o.mobile) assert.equal(await p.js("document.querySelectorAll('iframe').length"), 0, 'a phone loads physics that nobody asked for')
    else assert.ok(await p.js(() => performance.getEntriesByType('resource').filter(e => /\.mp4|robots\/\w+\/index\.html/.test(e.name)).every(e => e.startTime >= performance.getEntriesByType('navigation')[0].loadEventStart)), 'films or physics came before the page')
    const pictures = await p.js(() => [...document.querySelectorAll('.stage video')].map(v => v.src).concat([...document.images].filter(i => i.naturalWidth).map(i => i.currentSrc)).map(u => u.split('/web/')[1]))
    const sum = [...pictures, 'index.html', 'front.css', 'front.js', 'live.js'].reduce((s, f) => s + size(f), 0)      // whole films, also if only a part has come yet
    t.diagnostic(`${(sum / 1e6).toFixed(2)} MB: ${pictures.join(' ')}`)
    assert.ok(sum < 3e6, `${sum} bytes`)
    assert.ok(await p.js(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out to the side')
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

for (const [what, o] of SIZES) test(`${what}: the first robot comes alive on the page: it can be pulled and steered, a ball knocks it over, and out of sight it rests`, {skip: missing, timeout: 180000}, async () => {
  const p = await chrome.open('web/index.html', o), S = FRAME + '.itwalks.sim'
  const point = (type, x, y) => o.mobile ? p.send('Input.dispatchTouchEvent', {type: {down: 'touchStart', move: 'touchMove', up: 'touchEnd'}[type], touchPoints: type === 'up' ? [] : [{x, y, id: 1}]})
    : p.send('Input.dispatchMouseEvent', {type: {down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased'}[type], x, y, button: 'left', buttons: type === 'up' ? 0 : 1, clickCount: 1})
  const middle = q => p.js(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, q)
  try {
    await here(p)
    if (o.mobile) { const [x, y] = await middle('.drive .go'); await point('down', x, y); await point('up', x, y) }
    await (o.mobile ? p.until(LIVE, 45000, 'the physics') : alive(p)); await wait(600)
    await p.until(() => { const f = document.querySelector('.first iframe').getBoundingClientRect(); return f.top < innerHeight / 2 && getComputedStyle(document.querySelector('.first .stage')).visibility === 'hidden' }, 10000, 'the robot in the place of the film')
    assert.equal(await p.js(() => getComputedStyle(document.querySelector('.first iframe')).colorScheme), 'light dark', 'on a dark page the robot would stand in a white box: headless Chrome does not show it, Safari does')
    // pull
    const [x, y] = await middle('.first iframe'); let held = false
    for (const dy of [0, -15, -30, 15, -45]) { await point('down', x, y + dy); await point('move', x + 4, y + dy - 4); await wait(80); held = await p.js(S + '.holding()'); if (held) { for (let i = 1; i < 6; i++) { await point('move', x + 5 * i, y + dy - 3 * i); await wait(30) } break } await point('up', x, y) }
    assert.ok(held && await p.js(S + '.state().pull') > 0, 'nobody can pull the robot'); await point('up', x, y)
    // steer: hold the arrow. In step with the simulation, not with this computer
    await p.js(S + '.run(4)'); const yaw = await p.js(S + '.state().yaw'), [bx, by] = await middle('[data-go=l]')
    await point('down', bx, by); await wait(100); await p.js(S + '.run(4)'); const turned = await p.js(S + '.state().yaw') - yaw; await point('up', bx, by)
    assert.ok(turned > .2, `it turned by ${turned}`)
    // the game
    await p.click('.drive .ball'); assert.match(await note(p), /^Ball 1, \d+ g$/)
    for (let i = 0; i < 12 && !/knocked/.test(await note(p)); i++) { await p.js(S + '.run(1.6)'); if (!/knocked/.test(await note(p))) await p.click('.drive .ball') }
    assert.match(await note(p), /^It stood \d+ balls\. The next one weighed \d+ g and knocked it over\. Putting it back on its feet\.$/)
    await p.until(new Function("return !/knocked/.test(document.querySelector('.drive p').textContent)"), 10000, 'the usual words')
    // out of sight
    await p.js(() => scrollTo(0, 3000)); await wait(500); const t0 = await p.js(S + '.state().t'); await wait(500)
    assert.equal(await p.js(S + '.state().t'), t0, 'it goes on where nobody sees it')
    await p.js(() => scrollTo(0, 0)); await p.until(`${S}.state().t>${t0}`, 5000, 'the robot to go on')
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('without WebGL, without the CDN or with less motion the film or the still stays, and nothing is promised', {skip: missing, timeout: 90000}, async () => {
  const dead = "HTMLCanvasElement.prototype.getContext=(o=>function(t,...a){return /webgl/.test(t)?null:o.call(this,t,...a)})(HTMLCanvasElement.prototype.getContext)"
  const no3d = await chrome.open('web/known.html', DESK)
  try {
    await no3d.send('Page.addScriptToEvaluateOnNewDocument', {source: dead}); await no3d.send('Page.navigate', {url: no3d.url.replace('known', 'index')})
    await no3d.until(() => document.querySelector('.stage.on video') && !document.querySelector('.drive'), 15000, 'the film without a promise')
    assert.ok(await no3d.js(() => !document.querySelector('#try') && !document.querySelector('iframe')))
    const words = "[document.querySelector('#title').textContent,document.querySelector('#numbers').checkVisibility(),document.querySelector('figure').innerText,document.querySelector('figure video')?.videoWidth]"
    await no3d.send('Page.navigate', {url: no3d.url.replace('known.html', `robots/${names[0]}/index.html`)}); await no3d.until(() => document.querySelector('figure video')?.videoWidth > 0, 15000, 'the film on the page of the robot')
    const [title, figures, says] = await no3d.js(words); assert.equal(title, about(names[0]).name); assert.ok(figures); assert.match(says, /no WebGL 2\)\. This is its film/)
    assert.deepEqual(no3d.errors, [])
  } finally { await no3d.close() }
  const off = await chrome.open('web/index.html', {...DESK, rules: [{file: f => /mujoco\.(js|wasm)$/.test(f), missing: true}]})
  try {
    await off.until(() => document.querySelector('.stage.on video'), 15000, 'the film'); await wait(1500)
    assert.match(await note(off), /^Steer it/, 'nobody asked, so nobody is told')
    await off.click('.drive .go'); await off.until(() => /did not load\. The film still shows/.test(document.querySelector('.drive p').textContent), 15000, 'the sentence')
    assert.ok(await off.js(() => !document.querySelector('iframe') && !document.querySelector('.go').disabled && !!document.querySelector('.stage.on')))
    assert.deepEqual(off.errors, [])
  } finally { await off.close() }
  const calm = await chrome.open('web/index.html', {...DESK, reduced: true})
  try {
    await here(calm); await wait(1500); assert.equal(await calm.js("document.querySelectorAll('iframe,video').length"), 0)
    await calm.js("document.querySelector('.drive .go').focus()"); for (const type of ['keyDown', 'keyUp']) await calm.send('Input.dispatchKeyEvent', {type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...type === 'keyDown' && {text: '\r'}})
    await calm.until(LIVE, 30000, 'the physics after Enter'); assert.equal(await calm.js('document.activeElement.dataset.go'), 'f', 'who came with the keyboard has lost the place'); assert.deepEqual(calm.errors, [])
  } finally { await calm.close() }
})

test('the page of each robot says what it can do: only one that can turn is steered, the spider says why it is not driven', {skip: missing, timeout: 120000}, async () => {
  for (const n of names) {
    const p = await chrome.open(`web/robots/${n}/index.html`, {...DESK, hash: '#live'}), said = "document.querySelector('#say.on')?.textContent"
    try {
      const live = !/"live":null/.test(fs.readFileSync(path.join(ROOT, `web/robots/${n}/index.html`), 'utf8'))
      await p.until(live ? '!!window.itwalks?.sim' : said, 30000, n)
      if (live) { const [turns, hint] = await p.js("[itwalks.sim.can.l,document.querySelector('#hint').textContent]"); assert.equal(/steer/.test(hint), turns, `${n}: ${hint}`); if (!turns) assert.match(hint, /has not learned to turn|only learned to walk forward/) }
      else assert.equal(await p.js(said), 'This one walks with a program of its own, so it can only be replayed here.')
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('the game is the same in viewer.html and in drive.js: the same balls, the same words', {skip: missing, timeout: 120000}, async () => {
  for (const n of ['dog', 'turtle']) {
    const p = await chrome.open(`web/robots/${n}/index.html`, {...DESK, hash: '#live', reduced: true})
    try {
      await p.until('!!window.itwalks?.sim', 30000)
      const [his, mine, fast, fast2] = await p.js(async () => {
        const {createDrive} = await import(new URL('../../drive.js', location)), m = engine.MjModel.from_xml_string(LIVE.xml), d = new engine.MjData(m); d.qpos.set(LIVE.qpos); engine.mj_forward(m, d)
        const feet = R[0].feet.map((f, h) => { const s = engine.mj_name2id(m, 6, 'foot' + h); return {b: m.site_bodyid[s], at: [...d.site_xpos.slice(3 * s, 3 * s + 3)], name: f.name} })
        const play = (s, heard) => { s.run(1); for (let i = 0; i < 14; i++) { s.throwBall(); s.run(1.4) } s.run(2.5); s.throwBall(); const {x, y, z} = s.state(); s.end(); return [...heard, x.toFixed(4), y.toFixed(4), z.toFixed(4)] }
        const hammer = (s, heard) => { heard.length = 0; s.run(1); for (let i = 0; i < 900 && heard.every(x => /^Ball/.test(x)); i++) { s.throwBall(); s.run(.02) } s.end(); return [...heard] }      // Enter held on the button
        const a = [], b = []; itwalks.heard = (what, s) => what === 'say' && a.push(s)
        const his = () => simulate(engine, LIVE, true), mine = () => createDrive(engine, {vao: () => ({}), free() {}, cast: () => null}, LIVE, {parts: [], nb: R[0].nb, size: DATA.size, feet}, {say: s => b.push(s), meters() {}, pad() {}})
        return [play(his(), a), play(mine(), b), hammer(his(), a), hammer(mine(), b)]
      })
      assert.deepEqual(mine, his); assert.deepEqual(fast2, fast)
      assert.match(fast.at(-1), /^It stood (\d\d|[2-9]) balls\. The (next|last) one weighed (\d+ g|\d\.\d kg)/, 'balls were taken away before they arrived: ' + fast.join('\n'))
      const weights = his.map(s => s.match(/^Ball (\d+), ([\d.]+) (k?)g/)).filter(Boolean).map(([, k, w, kilo]) => [+k, w * (kilo ? 1000 : 1)])
      weights.slice(1).forEach(([k, w], i) => assert.ok(k === 1 ? w === weights[0][1] : w > weights[i][1], `${n}: ball ${k} weighs ${w} g`))
      if (n === 'dog') assert.ok(his.some(s => /^It stood \d+ balls\. The next one weighed \d+ g and knocked it over\. Putting it back on its feet\.$/.test(s)), his.join('\n'))
      else assert.ok(his.some(s => /^It stood \d+ balls\. The last one weighed [\d.]+ kg, more than 3 times the robot\. The robot wins\.$/.test(s)) && !his.some(s => /knocked/.test(s)), his.join('\n'))      // flat: it slides
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('down to the end of the page: every robot walks, nothing is missing', {skip: missing, timeout: 60000}, async () => {
  const p = await chrome.open('web/index.html', {width: 1280, height: 800})
  try {
    await here(p)
    for (const n of names) {
      await p.js(n => document.querySelector(`[data-film="robots/${n}/walk"]`).scrollIntoView({block: 'center'}), n)
      await p.until(new Function(`return document.querySelector('[data-film="robots/${n}/walk"].on video')?.currentTime > .2 || !!document.querySelector('[data-film="robots/${n}/walk"].live')`), 15000, `the film of ${n}, or the robot itself`)
    }
    await p.js(() => scrollTo(0, document.documentElement.scrollHeight)); await new Promise(ok => setTimeout(ok, 500))
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

for (const [what, o] of SIZES) test(`${what}: the first screen says that it is a simulation, how to get it, and that one can drive the robot`, {skip: missing, timeout: 30000}, async () => {
  const p = await chrome.open('web/index.html', o)
  try {
    await here(p); assert.ok(await p.js(() => { const b = document.querySelector('#ours b'), r = b.getBoundingClientRect(); return /throw a ball/.test(b.textContent) && /simulation/.test(document.querySelector('#ours').textContent) && r.bottom < innerHeight }))
    const [head, line, says, stage, button] = await p.js(() => ['h1', '#install', '#try', '.first .stage', '.drive .go'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.top, r.bottom] }))
    assert.ok(head[1] <= line[0] && line[1] <= says[0] && says[1] < 640, 'headline, command and what one can do here come first'); assert.ok(button[1] < o.height)
    if (o.mobile) assert.ok(says[1] <= stage[0] + 48, 'and the robot after them')
  } finally { await p.close() }
})

for (const [what, o] of SIZES) test(`${what}: every robot's page shows its sentence, a way back to the front page and one to the project`, {skip: missing, timeout: 90000}, async () => {
  for (const n of names) {
    const p = await chrome.open(`web/robots/${n}/index.html`, {...o, reduced: true})
    try {
      await p.until(() => !!window.itwalks && document.readyState === 'complete', 20000, n)
      const [asked, home, room] = await p.js(() => { const a = document.querySelector('#home'), r = a.getBoundingClientRect(), h = document.querySelector('#head').getBoundingClientRect(), low = document.querySelector(innerWidth > 720 ? '#low' : '#views').getBoundingClientRect()
        return [document.querySelector('#asked').checkVisibility() && document.querySelector('#asked').innerText, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a && a.href, low.top - h.bottom] })
      assert.equal(asked, `“${about(n).sentence}”`)
      assert.match(String(home), /\/web\/index\.html$/, `${n}: nobody can tap the link home`)
      assert.ok(await p.js(() => { const a = document.querySelector('#note a'), r = a.getBoundingClientRect(); return /github\.com/.test(a.href) && r.width > 20 && r.bottom <= innerHeight && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a }), `${n}: no link to the project`)
      assert.equal(await p.js(() => document.querySelector('#files')?.href || null), fs.existsSync(path.join(ROOT, `gallery/${n}/folder`)) ? `https://github.com/abdumutalipabay0/itwalks/tree/main/gallery/${n}/folder` : null)
      assert.ok(room > 200, `${n}: ${room} pixels are left for the robot`)          // about 250 with the letters of a Mac or a phone; those of Linux are wider
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('who wants less motion gets still pictures', {skip: missing, timeout: 30000}, async () => {
  const p = await chrome.open('web/index.html', {reduced: true})
  try { await new Promise(ok => setTimeout(ok, 800)); assert.equal(await p.js(() => document.querySelectorAll('video').length), 0); assert.ok(!p.asked.some(f => /mp4$/.test(f))) } finally { await p.close() }
})

test('a film that does not come leaves the still', {skip: missing, timeout: 30000}, async () => {
  const p = await chrome.open('web/index.html', {rules: [{file: f => f.endsWith('.mp4'), missing: true}]})
  try {
    await p.until(() => document.querySelector('.stage video') && document.querySelector('.stage img').naturalWidth > 0, 10000, 'the still')
    await new Promise(ok => setTimeout(ok, 1000))
    assert.equal(await p.js(() => document.querySelectorAll('.stage.on').length), 0)
    assert.equal(await p.js(() => getComputedStyle(document.querySelector('.stage picture')).opacity), '1')
  } finally { await p.close() }
})

test('a link that was shared before the calculator moved opens the calculator with its question', {skip: missing, timeout: 60000}, async () => {
  const p = await chrome.open('web/index.html', {hash: '#ask=spider12,SG90,350g,8.5cm+out,4+AA', width: 1440, height: 900})
  try {
    await p.until(() => /lab\.html$/.test(location.pathname) && window.lab?.A.res && !lab.A.first, 45000, 'the answer in the calculator')
    assert.match(await p.js(() => location.hash), /^#ask=spider12,SG90/)
    assert.match(await p.js(() => document.querySelector('#head').textContent), /spider/)
    await p.until(() => /^Try /.test(document.querySelector('#nudge').textContent) && !document.querySelector('#nudge').hidden, 20000, 'the button with a better battery')
    for (const [width, height] of [[1440, 900], [1280, 800], [1100, 700], [820, 1180], [390, 844]]) {
      await p.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false}); await new Promise(ok => setTimeout(ok, 400))
      const [button, line] = await p.js(() => ['#nudge', '#caption'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }))
      assert.ok(button[3] <= line[1] || line[3] <= button[1] || button[2] <= line[0] || line[2] <= button[0], `${width}x${height}: the button ${button.map(Math.round)} lies on the verdict ${line.map(Math.round)}`)
    }
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})
