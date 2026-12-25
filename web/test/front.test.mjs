/* The front page in a real browser: light before anybody scrolls, old links still open the calculator, every robot has its page and its films.  (MIT)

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
    for (const f of ['index.html', 'walk.mp4', 'walk-dark.mp4', 'still.webp', 'still-dark.webp']) assert.ok(size(`robots/${n}/${f}`) > 1000, `${n}/${f}`)
    const a = about(n)
    for (const k of ['sentence', 'servos', 'money', 'mind']) assert.ok(text.includes(a[k]), `${n}: ${k} is not the one of about.json; run gallery/make.py`)
    assert.ok(text.includes(`${a.worlds} of 100 worlds`) && text.includes(`${a.minutes} minutes`), n)
    const film = fs.readFileSync(path.join(ROOT, `web/robots/${n}/index.html`), 'utf8')
    assert.ok(film.includes(`"${a.worlds} of 100"`), `${n}: its page counts other worlds than the caption`)
  }
  assert.ok(size('../assets/six.webp') < 5e6, 'six.webp is over 5 MB')
})

let chrome
test.before(async () => { if (!missing) chrome = await start() })
test.after(() => chrome?.stop())

for (const [what, o] of Object.entries({desk: {width: 1280, height: 800}, phone: {width: 390, height: 844, mobile: true}})) test(`${what}: films run, no physics, under 3 MB before scrolling`, {skip: missing, timeout: 60000}, async t => {
  const p = await chrome.open('web/index.html', o)
  try {
    await p.until(() => document.querySelector('.stage video')?.currentTime > .3, 15000, 'the first film')
    await new Promise(ok => setTimeout(ok, 1500))
    assert.ok(!p.asked.some(f => /mujoco|\.wasm|engine|power\.json/.test(f)), 'the front page loads physics: ' + p.asked)
    const pictures = await p.js(() => [...document.querySelectorAll('.stage video')].map(v => v.src).concat([...document.images].filter(i => i.naturalWidth).map(i => i.currentSrc)).map(u => u.split('/web/')[1]))
    const sum = [...pictures, 'index.html', 'front.css', 'front.js'].reduce((s, f) => s + size(f), 0)      // whole films, also if only a part has come yet
    t.diagnostic(`${(sum / 1e6).toFixed(2)} MB: ${pictures.join(' ')}`)
    assert.ok(sum < 3e6, `${sum} bytes`)
    assert.ok(await p.js(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out to the side')
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('down to the end of the page: every robot walks, nothing is missing', {skip: missing, timeout: 60000}, async () => {
  const p = await chrome.open('web/index.html', {width: 1280, height: 800})
  try {
    for (const n of names) {
      await p.js(n => document.querySelector(`[data-film="robots/${n}/walk"]`).scrollIntoView({block: 'center'}), n)
      await p.until(new Function(`return document.querySelector('[data-film="robots/${n}/walk"].on video')?.currentTime > .2`), 15000, `the film of ${n}`)
    }
    await p.js(() => scrollTo(0, document.documentElement.scrollHeight)); await new Promise(ok => setTimeout(ok, 500))
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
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
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})
