/* The front page in a real browser: few words that everybody can read, the very dog of the download, which stays in its place and on its feet, a page that scrolls wherever the finger starts and comes to rest only where
   something is to be seen, and a still that nobody sees change into the live robot. And what was there before: the page with all robots, the page of each, links that were shared.  (MIT)

     ITWALKS_MUJOCO=path/to/package node --test web/test/front.test.mjs */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {missing, ROOT, start} from './chrome.mjs'

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), html = read('web/index.html'), css = read('web/home/page.css'), all = read('web/robots/index.html'), names = [...all.matchAll(/<a href="robot\.html#([\w-]+)">/g)].map(m => m[1])
const about = n => JSON.parse(read(`gallery/${n}/about.json`)), size = f => fs.statSync(path.join(ROOT, 'web', f)).size, SERVOS = ['MG996R', 'DS3235']
let chrome
test.before(async () => { if (!missing) chrome = await start() })
test.after(() => chrome?.stop())
const DESK = {width: 1440, height: 900}, PHONE = {width: 390, height: 844, mobile: true}, LOW = {width: 390, height: 664, mobile: true}, SIZES = Object.entries({desk: DESK, phone: PHONE})
const wait = ms => new Promise(ok => setTimeout(ok, ms)), state = p => p.js('itwalks.state')
/** The page with its live robot, and with the physics when that is asked for. */
async function front(o, {physics = true, query = ''} = {}) { const p = await chrome.open('web/index.html' + query, o); await p.until('window.ok', 30000, 'the live robot'); if (physics) await p.until('itwalks.state.physics', 45000, 'the physics'); return p }
const touch = (p, type, x, y) => p.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]})
const mouse = (p, type, x, y, buttons = 0) => p.send('Input.dispatchMouseEvent', {type, x, y, button: buttons || type === 'mouseReleased' ? 'left' : 'none', buttons, clickCount: type === 'mouseMoved' ? 0 : 1})
const key = async (p, k, text) => { for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', {type, key: k, code: k, windowsVirtualKeyCode: {Tab: 9, Enter: 13, Escape: 27, ArrowRight: 39, ArrowLeft: 37}[k], ...type === 'keyDown' && text && {text}}) }
const count = t => t.replace(/<(svg|style|script)[\s\S]*?<\/\1>/g, ' ').replace(/<wbr>|<\/?i>/g, '').replace(/&nbsp;/g, ' ').replace(/<[^>]+>/g, ' ').split(/[\s,?.:“”]+/).filter(Boolean), part = (a, b) => html.slice(html.indexOf(a), html.indexOf(b))

test('few words, and whole sentences: at most 35 in the first window and 190 on the page', () => {
  const logo = 1, first = [...count(part('<section id="hero"', '</section>')), ...count(part('<button type="button" id="open"', '<button type="button" id="throw"'))], page = count(part('<main>', '</body>').replace(/\/<wbr>/g, '/'))
  assert.ok(first.length + logo <= 35, `${first.length + logo}: ${first.join(' ')}`); assert.ok(page.length + logo <= 190, `${page.length + logo}: ${page.join(' ')}`)
})

test('the first words are plain: each scene has a line and one sentence, and how it was tested stands once, near the end of the README', () => {
  const scenes = [...html.matchAll(/<div class="say"><h2>(.+?)<\/h2><p>(.+?)<\/p><\/div>/g)]; assert.equal(scenes.length, 4); for (const [, h, p] of scenes) assert.ok(/\.$/.test(h.replace(/<[^>]+>/g, '')) && /^[A-Z].+\.$/.test(p) && count(p).length < 20, h)
  const top = f => read(f).split('\n').slice(0, 45).join('\n').replace(/\([^)]*\)/g, ''), readme = read('README.md')
  for (const [f, t] of [['index.html', html], ['flash.html', read('web/flash.html') + read('web/flash/flash.js')], ...['README.md', 'dog/README.md', 'dog/build.md', 'dog/parts.md', 'dog/ds3225/build.md', 'dog/ds3225/parts.md', 'dog/mg996r/README.md', 'dog/mg996r/build.md', 'dog/mg996r/parts.md'].map(f => [f, top(f)]), ...SERVOS.map(n => [n + '.html', read(`web/dog/${n}.html`).slice(0, 40000)])]) assert.doesNotMatch(t, /\bin (the )?simulation|simulated|emulated/i, f)
  assert.equal(readme.split('Tested in simulation.').length, 2); assert.ok(readme.indexOf('Tested in simulation.') > readme.length * .9)
})

test('every way on is there: the downloads, GitHub, calculator, servos, a picture for links', () => {
  for (const n of SERVOS) assert.ok(size(`home/model/servo-${n}.webp`) < 15e3, n)
  assert.deepEqual([...html.slice(html.indexOf('<footer>'), html.indexOf('</footer>')).matchAll(/<a href="([^"]+)">([^<]+)/g)].map(m => [m[2], m[1]]), [['GitHub', 'https://github.com/abdumutalipabay0/itwalks'], ['Calculator', 'lab.html'], ['Servos', 'servos.html']])
  for (const n of SERVOS) assert.ok(fs.existsSync(path.join(ROOT, `web/dog/${n}.html`)), 'guide and list of ' + n)
  const card = fs.readFileSync(path.join(ROOT, 'web/card.png')); assert.deepEqual([card.readUInt32BE(16), card.readUInt32BE(20)], [1200, 630])
  assert.match(html, /<meta property="og:image" content="https:\/\/abdumutalipabay0\.github\.io\/itwalks\/card\.png">/)
})

test('the dog of the page is the dog of the download: its robot.xml, its walk, its price; and every part has one place on the floor', async () => {
  const {FLOOR, MODEL, PARTS, SERVOS: known, SIZE} = await import('../home/dog.js'), {plan} = await import('../home/stage.js')
  assert.deepEqual([...known].sort(), [...SERVOS].sort()); assert.deepEqual([...html.matchAll(/<input type="radio" name="servo" id="(\w+)" value="(\w+)"/g)].flatMap(m => [m[1], m[2]]), SERVOS.flatMap(n => [n, n]))
  assert.ok(html.includes(`<p id="cost">${MODEL.dogs.DS3235.cost}</p>`), 'the page says another price than parts.md: ' + MODEL.dogs.DS3235.cost)
  const {cost} = await import('../home/make/sheets.mjs')
  for (const n of SERVOS) {
    const inZip = f => execFileSync('unzip', ['-p', path.join(ROOT, `web/dog/${n}.zip`), `robot-dog-${n}/for changes/${f}`], {encoding: 'utf8', maxBuffer: 1e8}), page = JSON.parse(read(`web/home/model/${n}.json`)), g = JSON.parse(inZip('walk/gait.json')), xml = inZip('walk/robot.xml')
    assert.equal(MODEL.dogs[n].cost, cost(inZip('parts.md')), n + ': another price than in the download'); assert.match(MODEL.dogs[n].cost, /^Building it costs about \$\d+ plus the 12 servos\. Printing takes about \d+ hours\.$/)
    assert.ok(Math.abs(g.freq - page.freq) < 1e-3 && ['off', 'sin', 'cos', 'sin2', 'cos2'].every((k, i) => g[k].every((v, j) => Math.abs(v - page.waves[i][j]) < 1e-4)), n + ': the page walks another walk than the download. node web/home/make/build.mjs, stills.mjs, zips.mjs')
    const kg = x => [...x.matchAll(/ mass="([\d.]+)"/g)].reduce((s, m) => s + +m[1], 0); assert.ok(Math.abs(kg(xml) - kg(page.xml)) < 1e-6, n + ': another weight'); assert.equal((page.xml.match(/<joint /g) || []).length, 13)
    for (const p of PARTS) assert.ok(p.servo ? MODEL.things.meshes[n] : MODEL.dogs[n].meshes[p.mesh] || p.mesh === 'battery', p.id)
    const f = plan({x: 0, y: 0, w: 1300, h: 640}, {h: 24, w: {}}, 40, n), lie = [...f.at.entries()].map(([id, q]) => [id, q.x - q.w / 2, q.y - q.h / 2, q.x + q.w / 2, q.y + q.h / 2])
    for (const p of PARTS) if (!p.way.trim && p.id !== 'converter') assert.ok(f.at.has(p.id), p.id + ' has no place on the floor')
    for (const [i, a] of lie.entries()) for (const b of lie.slice(i + 1)) assert.ok(a[3] <= b[1] + 1e-6 || b[3] <= a[1] + 1e-6 || a[4] <= b[2] + 1e-6 || b[4] <= a[2] + 1e-6, `${a[0]} lies on ${b[0]}`)
    assert.ok(SIZE[n].thigh > 60)
  }
  assert.ok(FLOOR.printed.length)
})

test('the downloads are whole projects', {todo: fs.existsSync(path.join(ROOT, 'web/dog/STAND-IN.txt')) ? read('web/dog/STAND-IN.txt').split('\n').slice(1, 4).join(' / ') : false}, () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'web/dog/STAND-IN.txt')))
  for (const n of SERVOS) {
    const zip = path.join(ROOT, `web/dog/${n}.zip`), all = execFileSync('unzip', ['-Z1', zip], {encoding: 'utf8'}).split('\n').filter(Boolean), top = new Set(all.map(f => f.split('/')[1]).filter(Boolean)); assert.deepEqual([...top].sort(), [...n === 'DS3235' ? ['Start here for DS3225.html'] : [], 'Start here.html', 'for changes', 'print', 'program'], 'what lies on top')
    for (const r of [/\/print\/\w+\.stl$/, /\/program\/.*\.ino$/, /\/for changes\/build\.md$/, /\/for changes\/parts\.md$/, /\/for changes\/dog\.py$/, /\/for changes\/README\.md$/]) assert.ok(all.some(f => r.test(f)), `${n}: ${r}`)
    const say = f => execFileSync('unzip', ['-p', zip, `robot-dog-${n}/${f}`], {encoding: 'utf8', maxBuffer: 1e8}), first = say('Start here.html'), text = first.replace(/<style>[\s\S]*?<\/style>|<[^>]+>/g, ' ')
    for (const f of all.filter(f => /\.(md|html|py)$/.test(f) && !/itwalks_core/.test(f))) assert.doesNotMatch(say(f.split('/').slice(1).join('/')), /nobody has (printed|built)/i, f)
    assert.match(text, /Shopping list.*Print.*Program.*Guide/s); assert.match(text, new RegExp(`${n} servo`)); assert.match(text, /Together\s+about \$\d+/); assert.ok([...first.matchAll(/<img src="([^"]{0,30})/g)].length > 10); assert.doesNotMatch(first, /<img src="(?!data:)/, 'a picture that stays behind when somebody moves the page')
    assert.ok(first.includes(`flash.html#dog-${n.toLowerCase()}`))
    const site = read(`web/dog/${n}.html`); for (const [, f] of site.matchAll(/<img src="([^"]+)"/g)) assert.ok(size('dog/' + f) > 500, f); for (const id of ['guide', 'list']) assert.ok(site.includes(`<article class="sheet" id="${id}">`), id)
  }
})

test('who has DS3225 finds the papers for three regulators: a page of its own in the download and on the site, and each page leads to the other one', () => {
  const inZip = f => execFileSync('unzip', ['-p', path.join(ROOT, 'web/dog/DS3235.zip'), `robot-dog-DS3235/${f}`], {encoding: 'utf8', maxBuffer: 1e8}), plan = read('dog/ds3225/pictures/power_board.svg')
  for (const [own, other, there, drawn] of [[inZip('Start here for DS3225.html'), inZip('Start here.html'), ['Start%20here.html', 'Start%20here%20for%20DS3225.html'], src => Buffer.from(src.split(',')[1], 'base64').toString()], [read('web/dog/DS3225.html'), read('web/dog/DS3235.html'), ['DS3235.html', 'DS3225.html'], src => read('web/dog/' + src)]]) {
    for (const [t, to] of [[own, there[0]], [other, there[1]]]) for (const id of ['list', 'guide']) assert.ok(t.includes(`href="${to}#${id}"`), `${to}#${id}`)
    assert.match(own, /DS3225 servo<\/a>/); assert.match(own, /<li><b>3<\/b><div><strong><a [^>]+>Regulator/); assert.match(other, /<li><b>2<\/b><div><strong><a [^>]+>Regulator/); assert.ok(own.includes('flash.html#dog-ds3235') && !own.includes('#dog-ds3225'), 'both take the same program')
    assert.equal(drawn(own.match(/<img src="([^"]+)" alt="Plan of the power board"/)[1]), plan); assert.notEqual(drawn(other.match(/<img src="([^"]+)" alt="Plan of the power board"/)[1]), plan)
  }
  for (const [, f] of read('web/dog/DS3225.html').matchAll(/<img src="([^"]+)"/g)) assert.ok(size('dog/' + f) > 500, f)
  for (const n of [...SERVOS, 'DS3225']) assert.doesNotMatch(read(`web/dog/${n}.html`), /href="print\//, 'the site has no print files beside its pages')
})

test('the README says the numbers of this dog, and no text has a gap or shouts', async () => {
  const {lines} = await import('../home/make/readme.mjs'), own = read('README.md').split('\n'); for (const l of Object.values(lines(path.join(ROOT, 'dog')))) assert.ok(own.includes(l), 'node web/home/make/readme.mjs dog: ' + l)
  const texts = execFileSync('git', ['ls-files', '*.md', '*.html', '*.svg'], {cwd: ROOT, encoding: 'utf8'}).split('\n').filter(f => f && fs.existsSync(path.join(ROOT, f))); assert.ok(texts.length > 60)
  for (const f of texts) { const x = read(f).replace(/data:[\w/+-]+;base64,[\w+/=]+/g, ''); const bad = x.match(/%(?![0-9A-F]{2})[A-Z][A-Z0-9]*%|\bbe the first\b|\bfirst (one )?to build/i); assert.ok(!bad, `${f}: ${bad?.[0]}`) }
  for (const f of ['README.md', 'firmware/README.md', 'dog/README.md', 'dog/mg996r/README.md']) for (const [, a, b] of read(f).matchAll(/\]\((?!https?:|#)([^)#\s]+)|src="(?!https?:)([^"]+)"/g)) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), a || b)), `${f}: ${a || b} is not there`)
})

test('it comes apart as one can take it apart: a servo leaves its thigh by the open side, a thigh its fork downwards, and the lowest thing is one that the page looks at', async () => {
  const {MODEL, PARTS, SIZE, posed} = await import('../home/dog.js'), {ajar, apart, corners, meshOf, rest} = await import('../home/stage.js'), {add} = await import('../home/math.js'), of = id => PARTS.find(p => p.id === id)
  for (const [what, way] of [['half', ajar], ['wide', p => apart(p, 1, false)], ['high', p => apart(p, 1, true)]]) for (let leg = 0; leg < 4; leg++) {
    const go = n => way(of(n + leg)), thigh = go('thigh'), side = leg % 2 ? -1 : 1
    for (const n of ['hip', 'knee']) { const d = go(n).map((v, i) => v - thigh[i]); assert.ok(Math.abs(d[0]) < 1 && Math.abs(d[2]) < 1 && d[1] * side < -20, `${what}, ${n}${leg}: ${d}`) }
    const d = go('fork').map((v, i) => v - thigh[i]); assert.ok(d[2] > 40 && Math.abs(d[1]) < 25, `${what}, fork${leg}: ${d}`)
  }
  for (const n of SERVOS) for (const high of [false, true]) {
    const S = SIZE[n], {body, joints} = rest(S), P = posed(body, joints, S, S, MODEL.dogs[n].places), low = p => { const g = P.get(p.id); return Math.min(...corners({...g, p: add(g.p, apart(p, 1, high), .001)}, meshOf(p, n)).map(c => c[2])) }
    const last = PARTS.reduce((a, b) => low(b) < low(a) ? b : a); assert.match(last.id, /^(foot|shin|drawer|stop|battery)/, n)
  }
})

test('nothing comes from other servers except MuJoCo, and that is checked by its sum', () => {
  const shown = html.replace(/<meta [^>]*>/g, '').replace(/<a [^>]*>/g, ''); assert.doesNotMatch(shown + css, /https?:\/\/|@import/); assert.doesNotMatch(read('web/home/main.js') + read('web/home/draw.js') + read('web/home/stage.js') + read('web/home/dog.js') + read('web/home/walk.js'), /https?:\/\//)
  const [a, b] = ['web/home/physics.js', 'web/engine.js'].map(f => [...read(f).matchAll(/@mujoco\/mujoco@[\d.]+|[\w+/]{43}=/g)].map(m => m[0])); assert.equal(a.length, 3); for (const x of a) assert.ok(b.includes(x), x + ' is not what engine.js loads')
})

for (const [what, o] of [...SIZES, ['low phone', LOW], ['small phone', {width: 360, height: 640, mobile: true}], ['tiny phone', {width: 320, height: 568, mobile: true}], ['tablet', {width: 768, height: 1024}], ['lying phone', {width: 844, height: 390, mobile: true}], ['large', {width: 1920, height: 1080}]]) {
  test(`${what}: every word of every scene is in the window, large enough to read, and nothing sticks out of the window with the two ways`, {skip: missing, timeout: 60000}, async () => {
    const p = await front(o, {physics: false, query: '?still'})
    try {
      const look = () => p.js(() => {
        const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b }, ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05), sheet = document.querySelector('#get')
        const seen = e => { for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (+c.opacity < .5 || c.visibility === 'hidden' || c.display === 'none') return false } return e.getClientRects().length > 0 }
        const text = [...(sheet.open ? sheet : document.body).querySelectorAll('*')].filter(e => !/^(SCRIPT|STYLE)$/.test(e.tagName) && (sheet.open || !sheet.contains(e)) && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && seen(e) && e.id !== 'said')
        const back = e => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/, 0\)$|transparent/.test(c)) return c } return 'rgb(236,236,234)' }, box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) }
        return {words: text.map(e => [e.textContent.trim().slice(0, 24), parseFloat(getComputedStyle(e).fontSize), ratio(getComputedStyle(e).color, back(e)), box(e)]), tap: ['#open', '#next', '#zip', '#load', '#get .close', '[data-copy]', ...['MG996R', 'DS3235'].map(n => `label:has(#${n})`)].map(q => [q, document.querySelector(q)]).filter(x => seen(x[1])).map(([q, e]) => [q, box(e)]), wide: document.documentElement.scrollWidth - innerWidth, sheet: sheet.scrollWidth - sheet.clientWidth}
      })
      for (const s of [0, 1, 2, 3.2, 4.2, 'open']) {
        if (s === 'open') await p.js('document.querySelector("#open").click()'); else await p.js(`itwalks.at(${s})`); await wait(300); const {words, tap, wide, sheet} = await look()
        assert.ok(words.length > 1, 'no words at ' + s); assert.ok(wide <= 0 && sheet <= 0, `${s}: it can be pushed sideways`)
        for (const [t, px, r, [l, y, rr, b]] of words) { assert.ok(px >= 16, `${s}: "${t}" has ${px} px`); assert.ok(r >= 7, `${s}: "${t}" is pale, ${r.toFixed(1)}`); assert.ok(l >= 0 && rr <= o.width + 1 && (s === 'open' || y >= 0 && b <= o.height + 1), `${s}: "${t}" sticks out: ${[l, y, rr, b]}`) }
        for (const [q, [l, t, r, b]] of tap) assert.ok(r - l >= 44 && b - t >= 44, `${q} is too small for a thumb: ${r - l} x ${b - t}`)
        if (s !== 'open' && s !== 0) {      // what a scene shows gets the room that its own words leave
          const [rooms, say] = await p.js(q => [itwalks.rooms, [...document.querySelectorAll(q + ' .say *')].flatMap(e => [...e.childNodes]).filter(n => n.nodeType === 3).flatMap(n => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()].map(b => [b.left, b.top, b.right, b.bottom]) })], {1: '#apart', 2: '#box', 3.2: '#plug', 4.2: '#hit'}[s]), r = rooms[{1: 'film', 2: 'laid', 3.2: 'plug', 4.2: 'end'}[s]]
          assert.ok(say.length > 1 && r.w > o.width * .4 && r.h > 150, `${s}: ${JSON.stringify(r)}`); for (const [l, t, rr, b] of say) assert.ok(r.x >= rr || r.y >= b || r.x + r.w <= l || r.y + r.h <= t, `${s}: the room ${JSON.stringify(r)} lies on words ${[l, t, rr, b].map(Math.round)}`)
          if (s === 4.2) for (const n of SERVOS) { const b = await p.js(`(itwalks.set('${n}'),itwalks.at(4.2),itwalks.box)`); for (const [l, t, rr, u] of say) assert.ok(b[0] >= rr - 4 || b[2] <= l || b[1] >= u - 4 || b[3] <= t, `${n} covers ${[l, t, rr, u].map(Math.round)}: ${b.map(Math.round)}`) }
        }
        const over = words.filter(w => !words.some(v => v !== w && v[0].includes(w[0]))), hit = over.flatMap((a, i) => over.slice(i + 1).filter(c => s !== 'open' && a[3][0] < c[3][2] - 2 && c[3][0] < a[3][2] - 2 && a[3][1] < c[3][3] - 4 && c[3][1] < a[3][3] - 4).map(c => a[0] + ' / ' + c[0])); assert.deepEqual(hit, [], s + ': words lie on each other')
      }
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  })
  if (what !== 'tiny phone') test(`${what}: for a minute, and with the pointer in every corner, the robot covers no word and stays on its feet, with both servos`, {skip: missing, timeout: 180000}, async () => {
    const p = await front(o)
    try {
      const words = await p.js(() => [...document.querySelectorAll('h1,#hero p,legend,label span,#open')].flatMap(e => { const q = document.createRange(); q.selectNodeContents(e); return (e.id ? [e.getBoundingClientRect()] : [...q.getClientRects()]).map(r => [e.textContent, r.left, r.top, r.right, r.bottom]) })), edge = o.width > o.height ? -10 : 0
      const free = (where, b) => { for (const [q, l, t, r, u] of words) assert.ok(b[2] <= l + 14 || b[0] >= r - 14 || b[3] <= t + 6 || b[1] >= u - 16, `${where}: the robot ${b.map(Math.round)} lies on "${q}" ${[l, t, r, u].map(Math.round)}`); assert.ok(b[0] >= edge && b[2] <= o.width - edge, `${where}: it walks out of the picture, ${b.map(Math.round)}`) }
      for (const n of SERVOS) {
        await p.until(`itwalks.state.here.includes("${n}")`, 20000); await p.js(`itwalks.set('${n}')`); await p.until('itwalks.state.live', 5000)
        const idle = await p.js('itwalks.run(60)'); free(n + ' alone', idle.box); assert.ok(!idle.fell, n + ' fell by itself')
        if (!o.mobile) for (const [x, y] of [[4, 4], [o.width - 4, 4], [o.width * .6, o.height * .4]]) { await mouse(p, 'mouseMoved', x, y); await wait(60); const r = await p.js('itwalks.run(6)'); free(`${n}, pointer at ${x | 0} ${y | 0}`, r.box); assert.ok(!r.fell, n + ' fell') }
      }
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  })
}

for (const [what, o] of [['phone', PHONE], ['low phone', LOW]]) test(`${what}: a finger scrolls wherever it starts; a tap on the robot throws a ball, a pull to the side pulls it`, {skip: missing, timeout: 90000}, async () => {
  const p = await front(o)
  try {
    const middle = await p.js(() => { const b = itwalks.box, c = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }; return {robot: [(b[0] + b[2]) / 2, b[1] + (b[3] - b[1]) * .3], servo: c('label:has(#DS3235)'), headline: c('h1'), floor: [innerWidth - 12, b[3] + 6]} }), went = {}
    for (const [where, [x, y]] of Object.entries(middle)) {
      await p.js('scrollTo(0,0)'); await p.until('itwalks.state.live&&scrollY===0', 12000, 'the top'); await wait(300)
      const up = Math.min(140, y - 20); await touch(p, 'touchStart', x, y); for (let i = 1; i <= 10; i++) { await touch(p, 'touchMove', x, y - up * i / 10); await wait(16) } await wait(120); went[where] = Math.round(await p.js('scrollY') / up * 100); await touch(p, 'touchEnd')
      await p.until(`Math.abs(scrollY-innerHeight*itwalks.STOPS[1])<3`, 6000, 'one push from ' + where + ' leads to the next scene'); await wait(250)
    }
    assert.ok(Math.min(...Object.values(went)) > 60, 'scrolled, in percent of the way of the finger: ' + JSON.stringify(went))
    await p.js('scrollTo(0,0)'); await p.until('itwalks.state.live&&scrollY===0', 12000); await p.js('itwalks.run(6)')
    const at = () => p.js(() => { const b = itwalks.box; return [(b[0] + b[2]) / 2, b[1] + (b[3] - b[1]) * .3] }), balls = (await state(p)).ball, [x, y] = await at()
    await touch(p, 'touchStart', x, y); await wait(60); await touch(p, 'touchEnd'); await wait(100); assert.equal((await state(p)).ball, balls + 1, 'a tap throws no ball')
    await wait(1800); const [a, b] = await at(); await touch(p, 'touchStart', a, b); for (let i = 1; i < 8; i++) { await touch(p, 'touchMove', a + i * 8, b); await wait(30) } assert.ok((await state(p)).grab, 'nobody can pull the robot'); await touch(p, 'touchEnd'); await wait(100); assert.ok(!(await state(p)).grab)
    const after = await p.js('itwalks.run(4)'); assert.ok(!after.fell && (await state(p)).tilt < .2, 'it fell when somebody pulled'); assert.equal(await p.js('scrollY'), 0); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('one ball comes by itself in the first five seconds, and only one; every ball at the end moves it so that one sees it, and none throws it over', {skip: missing, timeout: 120000}, async () => {
  const p = await front(DESK)
  try {
    const r = await p.js('itwalks.run(4)'); assert.ok(r.lean > .12, `the first ball: it leans by ${(r.lean * 57.3).toFixed(0)} degrees`); const n = (await state(p)).ball; const more = await p.js('itwalks.run(20)'); assert.equal((await state(p)).ball, n); assert.ok(!more.fell)
    await p.js('scrollTo(0,1e6)'); await p.until('itwalks.state.live&&itwalks.state.s>4.15', 20000, 'the last scene'); const own = await p.js('itwalks.run(4)'); assert.ok(own.lean > .12, 'no ball at the end')
    for (const s of SERVOS) {
      await p.js(`document.querySelector("#${s}").click()`); await p.until(`itwalks.state.shown==="${s}"&&itwalks.state.live`, 15000); await p.js('itwalks.run(2)')
      for (let i = 0; i < 9; i++) { await p.js('document.querySelector("#throw").click()'); const h = await p.js('itwalks.run(2.6)'); assert.ok(!h.fell, `${s}: ball ${i} threw it over`); assert.ok(h.lean > .12, `${s}: ball ${i} leans it by only ${(h.lean * 57.3).toFixed(1)} degrees`) }
    }
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

for (const [what, o] of SIZES) test(`${what}: the still and the live robot are the same picture, nothing jumps, and the page weighs little`, {skip: missing, timeout: 60000}, async () => {
  const still = await chrome.open('web/index.html', {...o, dpr: 2, rules: [{file: 'main.js', missing: true}]}), live = await front({...o, dpr: 2}, {physics: false, query: '?still'})
  try {
    await still.until('document.querySelector("#still img").complete&&document.readyState==="complete"', 15000); await still.js('document.documentElement.className="film"'); await wait(300)
    const shot = async p => (await p.send('Page.captureScreenshot', {format: 'png'})).data, [a, b] = [await shot(still), await shot(live)]
    const far = await live.js(async (a, b) => {
      const read = async d => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height) }
      const box = d => { const r = document.querySelector('#place').getBoundingClientRect(), k = d.width / innerWidth, o = [1e9, 1e9, -1e9, -1e9]; for (let y = r.top * k | 0; y < r.bottom * k; y++) for (let x = r.left * k | 0; x < Math.min(r.right * k, d.width); x++) { const i = 4 * (y * d.width + x); if (d.data[i] < 90 && d.data[i + 1] < 90) { o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], y) } } return o.map(v => v / k) }
      const [p, q] = [box(await read(a)), box(await read(b))]; return [p, q, Math.max(...p.map((v, i) => Math.abs(v - q[i])))]
    }, a, b)
    assert.ok(far[2] <= 3, `the still stands at ${far[0]}, the live robot at ${far[1]}`)
  } finally { await still.close(); await live.close() }
  const p = await front(o)
  try {
    const [shift, own, before] = await p.js(async () => { let s = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) s += e.value }).observe({type: 'layout-shift', buffered: true}); await new Promise(ok => setTimeout(ok, 400)); const r = performance.getEntriesByType('resource'), load = performance.getEntriesByType('navigation')[0].loadEventEnd
      return [s, r.filter(e => e.name.startsWith(location.origin) && e.startTime < window.ok).reduce((n, e) => n + e.decodedBodySize, 0), r.filter(e => /jsdelivr/.test(e.name) && e.startTime < load).length] })
    assert.ok(shift < .001, `things jump: ${shift}`); assert.ok(own < 6e5, `${own} bytes of our own until it lives`); assert.equal(before, 0, 'the physics came before the page')
  } finally { await p.close() }
})

test('a servo changes the robot at once, the download, its price, the sentence and the address follow, and no servo on the page moves', {skip: missing, timeout: 60000}, async () => {
  const p = await front(DESK), row = () => p.js(() => [...document.querySelectorAll('label img')].map(e => [e.offsetLeft, e.offsetTop, e.offsetWidth])), {MODEL} = await import('../home/dog.js')
  try {
    await p.until('itwalks.state.here.length===2', 20000); const before = await row(), tall = async () => { await p.js('itwalks.set(itwalks.state.servo)'); const b = await p.js('itwalks.box'); return b[3] - b[1] }, big = await tall()
    for (const n of ['MG996R', 'DS3235']) {
      const [x, y] = await p.js(n => { const r = document.querySelector(`#${n}~span`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, n); await mouse(p, 'mousePressed', x, y, 1); await mouse(p, 'mouseReleased', x, y); await p.until(`itwalks.state.shown==="${n}"&&itwalks.state.live&&itwalks.state.pick===undefined`, 8000, n)
      assert.deepEqual(await row(), before); assert.deepEqual(await p.js(() => [document.querySelector('#zip').getAttribute('href'), document.querySelector('#zip').download, document.querySelector('#load').getAttribute('href'), document.querySelector('#cost').textContent, document.querySelector('li:nth-of-type(2) .what').textContent, location.hash]), [`dog/${n}.zip`, `robot-dog-${n}.zip`, 'flash.html#dog-' + n.toLowerCase(), MODEL.dogs[n].cost, `Make the ${n} robot dog ${n === 'MG996R' ? 'with a camera' : 'with longer legs'}.`, '#servo=' + n])
      if (n === 'MG996R') assert.ok(await tall() < big * .95, 'the dog for the MG996R is not smaller')
    }
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
  const q = await chrome.open('web/index.html', {...PHONE, hash: '#servo=MG996R'}); try { await q.until('window.ok', 30000); assert.equal((await state(q)).shown, 'MG996R', 'a link that somebody sent forgets his servo') } finally { await q.close() }
})

for (const [what, o] of SIZES) test(`${what}: scene after scene has its word, whole or not at all, one push leads one scene further, and nothing in the first window moves with the page`, {skip: missing, timeout: 90000}, async () => {
  const p = await front(o, {physics: false}), seen = () => p.js(() => [...document.querySelectorAll('h1,h2,h3')].filter(e => !e.closest('dialog')).map(e => { let a = 1; for (let q = e; q; q = q.parentElement) a = Math.min(a, +getComputedStyle(q).opacity); return [e.textContent, a] }).filter(x => x[1] > 0))
  try {
    const words = [['3D-print this robot dog.'], ['Print the parts, screw them together.'], ['The download is free.', 'Parts', 'Program', 'Guide', 'Shopping list'], ['Your phone sets it up.'], ['Push it. It stays on its feet.']]; assert.deepEqual((await seen()).map(x => x[0]), words[0])
    const place = () => p.js(() => ['h1', 'fieldset'].map(q => document.querySelector(q).getBoundingClientRect().top)), stood = await place(); await p.js('scrollTo(0,innerHeight*.12)'); await wait(60); assert.deepEqual(await place(), stood, 'the words slide with the page')
    await p.until(`Math.abs(scrollY-innerHeight*itwalks.STOPS[1])<3&&itwalks.state.s>.99`, 9000, 'a small push leads to the next scene'); await wait(400); assert.deepEqual(await seen(), words[1].map(w => [w, 1]))
    for (const i of [2, 3, 4]) { await p.js('document.querySelector("#next").click()'); await p.until(`itwalks.state.s>itwalks.STOPS[${i}]-.02`, 12000, words[i][0]); await wait(500); assert.deepEqual(await seen(), words[i].map(w => [w, 1])) }
    const [arrow, links] = await p.js(() => [getComputedStyle(document.querySelector('#next')).visibility, [...document.querySelectorAll('footer a')].map(a => { const r = a.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a })]); assert.deepEqual([arrow, links], ['hidden', [true, true, true]])
    await p.js('scrollTo(0,0)'); await p.until('itwalks.state.s<.01', 15000, 'the way back'); await wait(400); assert.deepEqual((await seen()).map(x => x[0]), words[0]); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('any plug, any pin: the phone says what the real page says, every wire comes to a pin of its own, two legs are tapped where one sees them well, and it soon walks', async () => {
  const {SAYS} = await import('../home/phone.js'), {ASK, DRIVE, LEGS, LIFT, ROUND, STILL, tale, wires} = await import('../home/plug.js'), {MODEL} = await import('../home/dog.js'), real = read('firmware/pages/app.js')
  for (const s of [...SAYS.what.filter(x => !/Tap the leg/.test(x)), ...SAYS.drive, SAYS.front]) assert.ok(real.includes(`'${s}'`) || real.includes(`>${s}<`), `"${s}" stands on no page of the robot`)
  assert.ok(real.includes("`It swings again and again. Tap ${body.parts.every(p => /leg/.test(p.name)) ? 'the leg' : 'it'}.`"), 'the page asks in other words now')
  for (const n of SERVOS) {
    const {lines, model, bytes} = wires(n), board = MODEL.dogs[n].meshes.power, ends = lines.map(l => l.at(-1)); assert.equal(lines.length, 12); assert.equal(bytes.byteLength, model.verts * 16 + model.index * 2)
    for (const [i, a] of ends.entries()) { for (const k of [0, 1]) assert.ok(a[k] > board.lo[k] - 1 && a[k] < board.hi[k] + 1, `${n}: wire ${i} ends beside the board`); assert.ok(Math.abs(a[2] - LIFT.tray - board.hi[2]) < 20); for (const b of ends.slice(i + 1)) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 2.4, `${n}: two wires on one pin`) }
    assert.ok(ends.some((a, i) => i && Math.sign(a[0] - ends[i - 1][0]) !== Math.sign(ends[1][0] - ends[0][0])), 'they sit in order: nobody sees that the order does not matter')
  }
  let asked = [], drove = 0
  for (let t = 0; t < ROUND; t += .02) { const s = tale(t), hot = s.legs.flatMap((l, i) => l.hot > .5 ? [i] : []); assert.ok(hot.length < 2, 'two legs at once'); if (hot.length && asked.at(-1) !== hot[0]) asked.push(hot[0]); if (s.live) { drove += .02; assert.ok(s.page === 'drive' && s.open === 0 && s.up === 0, `at ${t.toFixed(1)} s it walks with its lid open, or on its stand`) } }
  assert.deepEqual(asked, [1, 0, 3, 2], 'first the two in front'); assert.ok(drove > 4); assert.ok(DRIVE[0] < 3.2, 'it walks too late'); assert.ok(LEGS[3][2] - LEGS[1][2] < .6, 'the others take too long')
  const s = tale(STILL); assert.ok(s.page === 'what' && s.legs[0].out > .9 && s.legs[0].hot > .9 && s.touch.on === 0 && s.touch.show > .9 && s.touch.press > .5 && s.legs[1].known === 1, 'the still does not show a touch on the leg that swings'); assert.deepEqual(tale(0).legs, tale(ROUND - .001).legs, 'it jumps when it begins again')
  const w = tale(ASK, .55); assert.ok(w.legs[0].hot === 1 && w.legs[0].out < .6 && tale(ASK, 1.15).legs[0].out > .95, 'while it waits, the leg does not swing again and again')
})

for (const [what, o] of [...SIZES, ['low phone', LOW], ['laptop', {width: 1280, height: 800}]]) test(`${what}: where one plugs in, the leg swings by itself, the thumb pushes and the dog walks; nothing leaves the window or lies on a word, and with less motion a still tells the same`, {skip: missing, timeout: 120000}, async () => {
  const at = '(()=>{const w=itwalks.story,r=itwalks.rooms.phone;return{clock:w.clock,round:w.round,page:w.phone.shows,box:itwalks.box,title:document.querySelector("#plug .say").getBoundingClientRect().toJSON(),act:document.querySelector("#act").getBoundingClientRect().top,phone:[r.x,r.y,r.x+r.w,r.y+r.h],live:itwalks.state.live,pose:itwalks.state.pose.p,out:w.legs.map(l=>l.out),hot:w.legs.map(l=>l.hot),stick:w.stick}})()'
  const inside = (r, when) => { assert.ok(r.box[0] > -12 && r.box[2] < o.width + 12 && r.box[3] < o.height + 4, `${when}: the dog leaves the window, ${r.box.map(Math.round)}`); assert.ok(r.box[1] > r.title.bottom - 14, `${when}: the dog lies on the words, ${r.box.map(Math.round)}`); assert.ok(r.phone[0] >= 0 && r.phone[2] <= o.width && r.phone[1] >= 0 && r.phone[3] <= r.act, `${when}: the phone sticks out, ${r.phone.map(Math.round)}`); if (o.width > o.height) assert.ok(r.box[2] < r.phone[0] + 20, `${when}: the dog lies behind the phone, ${r.box.map(Math.round)}`) }
  const p = await front(o)
  try {
    await p.js('scrollTo(0,innerHeight*itwalks.STOPS[2])'); await p.until('Math.abs(itwalks.state.s-2)<.01', 15000); const t0 = Date.now(); await p.js('document.querySelector("#next").click()'); await p.until('itwalks.state.live&&Math.abs(itwalks.state.s-3.2)<.01', 20000, 'one push leads to the wires, and it walks'); if (Date.now() - t0 > 6500) console.log(`# ${what}: from the push to the walk ${Date.now() - t0} ms`)
    const seen = new Set(); let walked = 0, before = null
    for (const end = Date.now() + 60000; Date.now() < end;) { const r = await p.js(at); r.hot.forEach((v, i) => { if (v > .3) seen.add(i) }); if (before?.live && r.live) walked += Math.hypot(r.pose[0] - before.pose[0], r.pose[1] - before.pose[1]); inside(r, `${r.clock.toFixed(1)} s`); if (r.round > 1) break; before = r; await wait(80) }
    assert.equal(seen.size, 4, 'legs that swung: ' + [...seen]); assert.ok(walked > .4, `it walks ${walked.toFixed(2)} m`); assert.ok(!(await state(p)).fallen)
    await p.js('document.querySelector("#next").click()'); await p.until('itwalks.state.s>4.15&&itwalks.state.live', 15000, 'the last scene'); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
  const calm = await front({...o, reduced: true}, {physics: false})
  try {
    await calm.js('scrollTo(0,innerHeight*itwalks.STOPS[3])'); await calm.until('itwalks.state.s===itwalks.state.to&&itwalks.state.s>3.1', 8000); await wait(200); const a = await calm.js(at); await wait(900); const b = await calm.js(at)
    inside(a, 'still'); assert.ok(a.out[0] > .9 && a.page === 'what', 'the still shows no leg that swings'); assert.deepEqual([a.box, a.out, a.live], [b.box, b.out, false], 'it moves'); assert.deepEqual(calm.errors, [])
  } finally { await calm.close() }
})

for (const [what, o] of SIZES) test(`${what}: one plays it oneself: a wrong ring shakes and nothing else happens, the right one goes on, and the stick leads the dog; without a hand it goes on by itself`, {skip: missing, timeout: 120000}, async () => {
  const p = await front(o), tap = async ([x, y]) => { if (o.mobile) { await touch(p, 'touchStart', x, y); await wait(40); await touch(p, 'touchEnd') } else { await mouse(p, 'mouseMoved', x, y); await mouse(p, 'mousePressed', x, y, 1); await mouse(p, 'mouseReleased', x, y) } }
  const story = () => p.js(() => { const s = itwalks.story; return {known: s.legs.map(l => l.known), page: s.page, at: s.phone.at, stick: s.stick, hub: s.phone.stick, way: s.phone.way, held: s.held, clock: s.clock, hand: s.hand, cursor: document.querySelector('#glass').style.cursor} })
  try {
    await p.js('scrollTo(0,innerHeight*itwalks.STOPS[3])'); await p.until('itwalks.story.clock>.1', 15000, 'the scene'); let s = await story(); if (o.mobile) await tap(s.at[3]); else await mouse(p, 'mouseMoved', ...s.at[3])
    await p.until('itwalks.story.held>.2', 8000, 'it waits for the one who is there'); s = await story(); if (!o.mobile) { await mouse(p, 'mouseMoved', ...s.at[3]); await wait(60); assert.equal((await story()).cursor, 'pointer', 'no hand over the rings') }
    await tap(s.at[3]); await wait(500); s = await story(); assert.ok(!s.hand && s.known[0] === 0 && s.known[3] === 0 && s.page === 'what', 'a wrong ring counts'); await tap(s.at[0]); await p.until('itwalks.story.hand&&itwalks.story.legs[0].known===1', 4000, 'the right ring')
    await p.until('itwalks.state.live', 8000, 'it walks'); s = await story(); const [x, y] = s.hub, d = s.way * .7, yaw = (await state(p)).yaw, was = await p.js('scrollY')
    const move = (t, i) => o.mobile ? touch(p, t, x + d * i, y - d * i) : mouse(p, {touchStart: 'mousePressed', touchMove: 'mouseMoved', touchEnd: 'mouseReleased'}[t], x + d * i, y - d * i, t === 'touchEnd' ? 0 : 1)
    if (!o.mobile) await mouse(p, 'mouseMoved', x, y); await move('touchStart', 0); for (let i = 1; i <= 6; i++) { await move('touchMove', i / 6); await wait(25) } await wait(1600)
    s = await story(); const now = await state(p); assert.ok(s.stick[0] > .5 && s.stick[1] < -.5, 'the stick does not follow: ' + s.stick); assert.ok(now.live && now.yaw < yaw - .4 && !now.fallen, `it does not turn to the right: ${yaw.toFixed(2)}, ${now.yaw.toFixed(2)}`); assert.equal(await p.js('scrollY'), was, 'the page scrolls under the thumb')
    await move('touchEnd', 1); await wait(500); assert.ok(Math.hypot(...(await story()).stick) < .1, 'the stick stays where it was'); await p.until('itwalks.story.round===1', 15000, 'it begins again'); await p.until('itwalks.story.round===2', 30000, 'nobody taps, and it goes on by itself'); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('a ball that was on its way in the first window does not fly in another scene', {skip: missing, timeout: 120000}, async () => {
  const p = await front(DESK), drawn = 'itwalks.state.live&&itwalks.state.flying'
  try {
    for (const ms of [200, 700, 1000]) {
      await p.js('scrollTo(0,0)'); await p.until('itwalks.state.live&&itwalks.state.s<.05', 15000); await p.until('itwalks.state.halts||itwalks.state.ball>0', 8000, 'the first ball'); await wait(ms); await p.js('scrollTo(0,innerHeight*itwalks.STOPS[3])'); await p.until('itwalks.state.live&&itwalks.state.s>3', 20000, 'the wires')
      for (let i = 0; i < 25; i++) { assert.ok(!await p.js(drawn), `left after ${ms} ms: a ball where one plugs in`); await wait(100) }
    }
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

for (const [what, o] of SIZES) test(`${what}: guide and shopping list lie on the floor and open large, from the sheet itself, and close again`, {skip: missing, timeout: 60000}, async () => {
  const p = await front(o, {physics: false}), says = () => p.js('document.querySelector("#paper>div").shadowRoot.textContent')
  try {
    await p.js('scrollTo(0,innerHeight*itwalks.STOPS[2])'); await p.until('Math.abs(itwalks.state.s-2)<.01', 15000); await wait(300)
    for (const [n, r] of [['list', /DS3235 servo.*Together\s*about \$\d{3}/s], ['guide', /Hang on the legs/]]) {
      const [x, y] = await p.js(n => { const f = itwalks.floor, b = f.at.get(n), l = itwalks.rooms.laid; return [l.x + l.w / 2 + b.x * f.k, l.y + f.H / 2 + b.y * f.k] }, n); await mouse(p, 'mousePressed', x, y, 1); await mouse(p, 'mouseReleased', x, y)
      await p.until('document.querySelector("#paper").open&&document.querySelector("#paper>div").shadowRoot.textContent.length>500', 8000, n); assert.match(await says(), r)
      const [wide, px, pics] = await p.js(async () => { const d = document.querySelector('#paper>div'), a = d.shadowRoot.querySelector('article'), img = a.querySelector('img'); if (img) { img.scrollIntoView(); await img.decode() } return [d.scrollWidth - d.clientWidth, parseFloat(getComputedStyle(a).fontSize), img?.naturalWidth ?? 1] }); assert.ok(wide <= 0 && px >= 17 && pics > 0, `${n}: ${[wide, px, pics]}`)
      await key(p, 'Escape'); await p.until('!document.querySelector("#paper").open', 3000)
    }
    assert.ok(Math.abs((await state(p)).s - 2) < .01); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('the page that loads the program shows the same dog, in the same colours', {skip: missing, timeout: 60000}, async () => {
  for (const n of SERVOS) {
    const p = await chrome.open('web/flash.html', {...DESK, hash: '#dog-' + n.toLowerCase()})
    try {
      await p.until('document.querySelector("#which input:checked")', 15000); let seen
      for (const end = Date.now() + 20000; Date.now() < end; await wait(300)) {
        const shot = (await p.send('Page.captureScreenshot', {format: 'png'})).data
        seen = await p.js(async b => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); const r = document.querySelector('#room').getBoundingClientRect(), k = i.width / innerWidth, d = c.getImageData(r.left * k, r.top * k, r.width * k, r.height * k * .6).data; let hot = 0, dark = 0; for (let j = 0; j < d.length; j += 4) { if (d[j] > 200 && d[j + 1] > 70 && d[j + 1] < 160 && d[j + 2] < 90) hot++; else if (d[j] < 90 && d[j + 1] < 95) dark++ } return [hot, dark].map(x => Math.round(x / k / k)) }, shot)
        if (seen[0] > 500 && seen[1] > 12000) break
      }
      assert.ok(seen[0] > 500 && seen[1] > 12000, `${n}: orange and dark pixels ${seen}`); assert.deepEqual(p.errors.filter(e => !e.includes('favicon')), [])
    } finally { await p.close() }
  }
})

test('the small way on leads to the page that loads the program, with the servo that one has chosen', {skip: missing, timeout: 60000}, async () => {
  const p = await front({...DESK}, {physics: false})
  try {
    await p.js('document.querySelector("#MG996R").click();document.querySelector("#open").click()'); await p.until('document.querySelector("#get").open', 3000); await p.click('#load'); await p.until('/flash\\.html$/.test(location.pathname)&&document.querySelector("#which input:checked")?.value==="dog-mg996r"', 15000, 'the page that loads the program, with the right dog')
  } finally { await p.close() }
})

test('with the keyboard: choose, open, copy, close, and to the last line', {skip: missing, timeout: 60000}, async () => {
  const p = await front(DESK, {physics: false}), on = () => p.js(() => document.activeElement.id || document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label'))
  try {
    await key(p, 'Tab'); await key(p, 'Tab'); assert.equal(await on(), 'DS3235'); await key(p, 'ArrowLeft'); assert.equal(await on(), 'MG996R'); await p.until('itwalks.state.servo==="MG996R"', 5000)
    await key(p, 'Tab'); assert.equal(await on(), 'open'); await key(p, 'Enter', '\r'); await p.until('document.querySelector("#get").open', 3000, 'the window')
    await p.js('document.querySelector("[data-copy]").focus()'); await key(p, 'Enter', '\r'); await p.until('document.querySelector("#said").textContent==="Copied"&&document.querySelector("[data-copy]").classList.contains("done")', 3000, 'the tick')
    await key(p, 'Escape'); await p.until('!document.querySelector("#get").open', 3000); assert.equal(await on(), 'open', 'the focus is lost'); await key(p, 'Tab'); assert.equal(await on(), 'next')
    for (const n of ['Guide', 'Shopping list']) { await key(p, 'Tab'); assert.equal(await on(), n) } await p.until('Math.abs(itwalks.state.s-2)<.01', 15000, 'who comes to the guide with the keyboard sees it'); await key(p, 'Tab'); assert.equal(await on(), 'GitHub'); await p.until('itwalks.state.s>4.1', 15000, 'the last scene'); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('without the CDN it walks and comes apart all the same, with less motion it keeps still, without 3D the page is a page of pictures', {skip: missing, timeout: 90000}, async () => {
  const off = await chrome.open('web/index.html', {...DESK, rules: [{file: f => /mujoco\.(js|wasm)$/.test(f), missing: true}]})
  try { await off.until('window.ok', 30000); const x = (await state(off)).pose.p; await wait(2000); const y = await state(off); assert.ok(!y.physics && Math.hypot(y.pose.p[0] - x[0], y.pose.p[1] - x[1]) > .15, 'it stands'); await off.js('scrollTo(0,1e6)'); await off.until('itwalks.state.s>4.15', 20000, 'the film without the physics'); await wait(500); assert.ok(await off.js('document.querySelector("#throw").getBoundingClientRect().width<2'), 'a button for balls that nobody can throw'); assert.deepEqual(off.errors, []) } finally { await off.close() }
  const calm = await front({...DESK, reduced: true}); try { const a = (await state(calm)).pose.p; await wait(1500); const b = await state(calm); assert.ok(Math.hypot(b.pose.p[0] - a[0], b.pose.p[1] - a[1]) < .004 && b.ball === 0) } finally { await calm.close() }
  for (const f of ['main.js', 'stage.js']) { const p = await chrome.open('web/index.html', {...PHONE, rules: [{file: f, missing: true}]}); try { await p.until('!document.documentElement.classList.contains("film")', 15000, `the page of pictures without ${f}`); await p.js('document.querySelector("#open").click()'); await p.until('document.querySelector("#get").open', 3000, `the window without ${f}`) } finally { await p.close() } }
  const dead = 'HTMLCanvasElement.prototype.getContext=(o=>function(t,...a){return /webgl/.test(t)?null:o.call(this,t,...a)})(HTMLCanvasElement.prototype.getContext)'
  for (const [, o] of SIZES) {
    const p = await chrome.open('web/known.html', o)
    try {
      await p.send('Page.addScriptToEvaluateOnNewDocument', {source: dead}); await p.send('Page.navigate', {url: p.url.replace('known', 'index')}); await p.until('document.readyState==="complete"&&!document.documentElement.classList.contains("film")&&document.querySelector("#still img")?.naturalWidth>0', 15000, 'the page of pictures')
      await p.js(() => document.querySelector('#box').scrollIntoView()); await p.until('[...document.querySelectorAll(".flat")].every(i=>i.naturalWidth>0)', 10000, 'the pictures')
      const [says, wide, left] = await p.js(() => [document.querySelector('main').innerText.replace(/\s+/g, ' '), document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('h1,#apart h2,#parts,#plug h2,.flat')].map(e => Math.round(e.getBoundingClientRect().left))])
      assert.match(says, /3D-print this robot dog\. The files .*Which servos do you have\? .*Download for free.*Print the parts, screw them together\..*Parts Program Guide Shopping list.*Your phone sets it up\..*GitHub Calculator Servos/); assert.ok(wide <= 0); assert.ok(left.every(x => x === left[0]), 'not on one margin: ' + left); assert.deepEqual(p.errors, [])
      await p.js(() => { scrollTo(0, 0); document.querySelector('#MG996R').click() }); assert.deepEqual(await p.js('[document.querySelector("#zip").download,document.querySelector("#load").getAttribute("href")]'), ['robot-dog-MG996R.zip', 'flash.html#dog-mg996r'])
      await p.click('#open'); await p.until('document.querySelector("#get").open', 3000); assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('the calculator opens with one question and one answer about this dog, the servo table with a name and two numbers in a row', {skip: missing, timeout: 120000}, async () => {
  for (const [, o] of SIZES) for (const f of ['lab.html', 'servos.html']) {
    const p = await chrome.open('web/' + f, o)
    try {
      await p.until(f === 'lab.html' ? '/^(Yes|No|Only)/.test(document.querySelector("#head").textContent)' : 'document.querySelectorAll("tbody tr").length>5', 90000, 'the answer')
      const [words, small, wide] = await p.js(() => { const seen = e => { const c = getComputedStyle(e); return e.offsetParent && c.visibility !== 'hidden' }; return [document.body.innerText.split(/\s+/).filter(Boolean).length, [...document.querySelectorAll('body *')].filter(e => seen(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.textContent.slice(0, 30)), document.documentElement.scrollWidth - innerWidth] })
      assert.ok(words < (f === 'lab.html' ? 50 : 90), `${f}: ${words} words`); assert.deepEqual(small, [], f); assert.ok(wide <= 0, f)
      if (f === 'lab.html') assert.ok(await p.js('["servo","total","leg"].every(i=>document.getElementById(i).getBoundingClientRect().width>130)'), 'the fields are squeezed')
      if (f === 'lab.html') { await p.js('document.querySelector("#full").click()'); assert.ok(await p.js('document.querySelector("#plot").offsetParent!==null'), 'the rest does not open'); await p.js('document.querySelector("#others summary").click()'); assert.ok(await p.js('document.querySelector("#others").open&&document.querySelector("#zoo").getClientRects().length>0'), 'the other robots do not open') } else { await p.js('document.querySelector("tbody button").click()'); assert.ok(await p.js('document.querySelectorAll(".from a").length>1'), 'no sources') }
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('the page with all robots shows every robot of the gallery, and a way home', {skip: missing, timeout: 30000}, async () => {
  assert.deepEqual(names, read('gallery/order.txt').split(/\s+/).filter(Boolean)); for (const n of names) for (const f of ['index.html', 'walk.mp4', 'walk-dark.mp4', 'still.webp', 'still-dark.webp', 'card.jpg']) assert.ok(size(`robots/${n}/${f}`) > 1000, `${n}/${f}`)
  for (const [, o] of SIZES) { const p = await chrome.open('web/robots/index.html', o); try { await p.until('document.readyState==="complete"', 15000); await p.js('scrollTo(0,1e6)'); await p.until(() => [...document.images].every(i => i.naturalWidth > 0), 10000, 'the pictures'); const [says, home, wide] = await p.js(() => [[...document.querySelectorAll('.robots h2')].map(e => e.textContent), document.querySelector('header a').href, document.documentElement.scrollWidth - innerWidth]); assert.deepEqual(says, names.map(n => about(n).tile || about(n).name)); assert.match(home, /\/web\/index\.html$/); assert.ok(wide <= 0); assert.deepEqual(p.errors, []) } finally { await p.close() } }
  for (const n of names) assert.ok(read(`web/robots/${n}/index.html`).includes(`"${about(n).worlds} of 100"`), `${n}: its page counts other worlds than about.json`)
  assert.ok(size('../assets/robots.webp') < 5e6, 'robots.webp is over 5 MB')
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

for (const [what, o] of SIZES) test(`${what}: every robot's page shows its sentence, a way back to all robots and one to the project`, {skip: missing, timeout: 90000}, async () => {
  for (const n of names) {
    const p = await chrome.open(`web/robots/${n}/index.html`, {...o, reduced: true})
    try {
      await p.until(() => !!window.itwalks && document.readyState === 'complete', 20000, n)
      const [asked, home, room] = await p.js(() => { const a = document.querySelector('#home'), r = a.getBoundingClientRect(), h = document.querySelector('#head').getBoundingClientRect(), low = document.querySelector(innerWidth > 720 ? '#low' : '#views').getBoundingClientRect()
        return [document.querySelector('#asked').checkVisibility() && document.querySelector('#asked').innerText, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a && a.href, low.top - h.bottom] })
      assert.equal(asked, `“${about(n).sentence}”`)
      assert.match(String(home), /\/web\/robots\/index\.html$/, `${n}: nobody can tap the link home`)
      assert.ok(await p.js(() => { const a = document.querySelector('#note a'), r = a.getBoundingClientRect(); return /github\.com/.test(a.href) && r.width > 20 && r.bottom <= innerHeight && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a }), `${n}: no link to the project`)
      assert.equal(await p.js(() => document.querySelector('#files')?.href || null), fs.existsSync(path.join(ROOT, `gallery/${n}/folder`)) ? `https://github.com/abdumutalipabay0/itwalks/tree/main/gallery/${n}/folder` : null)
      assert.ok(room > 200, `${n}: ${room} pixels are left for the robot`)          // about 250 with the letters of a Mac or a phone; those of Linux are wider
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('a link that was shared before the calculator moved opens the calculator with its question', {skip: missing, timeout: 60000}, async () => {
  const p = await chrome.open('web/index.html', {hash: '#ask=spider12,SG90,350g,8.5cm+out,4+AA', width: 1440, height: 900})
  try {
    await p.until(() => /lab\.html$/.test(location.pathname) && window.lab?.A.res && !lab.A.first, 45000, 'the answer in the calculator')
    assert.match(await p.js(() => location.hash), /^#ask=spider12,SG90/)
    assert.match(await p.js(() => document.querySelector('#head').textContent), /spider/)
    await p.until(() => /^Try /.test(document.querySelector('#helps .go')?.textContent) && !document.querySelector('#helps').hidden, 20000, 'the button with a better battery')
    for (const [width, height] of [[1440, 900], [1280, 800], [1100, 700], [820, 1180], [390, 844]]) {
      await p.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false}); await new Promise(ok => setTimeout(ok, 400))
      const [button, line] = await p.js(() => ['#helps .go', '#head'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }))
      assert.ok(button[3] <= line[1] || line[3] <= button[1] || button[2] <= line[0] || line[2] <= button[0], `${width}x${height}: the button ${button.map(Math.round)} lies on the verdict ${line.map(Math.round)}`)
    }
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})
