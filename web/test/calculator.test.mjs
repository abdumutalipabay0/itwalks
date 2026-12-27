/* The calculator in a real browser: the first window at every width, what opens below it, and every way that people go from there. The numbers are in lab.test.mjs, a slow network in cold.test.mjs.  (MIT)

     ITWALKS_MUJOCO=path/to/package node --test web/test/calculator.test.mjs */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {missing, ROOT, sleep, start} from './chrome.mjs'

let chrome
test.before(async () => { if (!missing) chrome = await start() })
test.after(() => chrome?.stop())
const DESK = {width: 1280, height: 800}, PHONE = {width: 390, height: 844, mobile: true}, settled = 'window.lab&&lab.engine?.mj&&lab.A.state&&!lab.A.first&&!document.querySelector("#answer").matches(".wait,.none")'
const open = async (o = {}) => { const p = await chrome.open('web/lab.html', {...DESK, ...o}); await p.until(settled, 90000, 'an answer'); return p }
/** Words that are to be seen: not those of a closed line, a list, or a table for screen readers. */
const words = p => p.js(() => { let n = 0; const t = document.createTreeWalker(document.body, 4); while (t.nextNode()) { const e = t.currentNode.parentElement; if (!e.closest('.vh,script,style,[aria-hidden=true],[role=listbox]') && e.checkVisibility({visibilityProperty: true})) n += t.currentNode.data.split(/\s+/).filter(x => /\w/.test(x)).length } return n })
/** Texts that are to be seen and smaller than this, and what sticks out at the side. */
const look = (p, least) => p.js(least => ({small: [...document.querySelectorAll('body *')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.vh') && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < least).map(e => `${e.tagName}#${e.id} ${e.textContent.slice(0, 30)}`), wide: document.documentElement.scrollWidth - innerWidth}), least)

test('the first window: the dog stands beside the words, the three labels on one line, everything inside, at every width', {skip: missing, timeout: 90000}, async () => {
  const p = await open()
  try {
    assert.equal(await p.js('document.documentElement.className'), 'simple', 'the live dog has taken the place of its picture')
    for (const [width, height, mobile] of [[320, 568, 1], [360, 740, 1], [390, 844, 1], [600, 900], [768, 1024], [900, 700], [1024, 768], [1280, 720], [1280, 800], [1440, 900], [1720, 1000], [2560, 1300]]) {
      await p.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: !!mobile}); await sleep(900)
      for (let k = 0; k < 20 && !await p.js('lab.bounds[0]>=0&&lab.bounds[2]<=innerWidth&&lab.bounds[2]-lab.bounds[0]>.3*Math.min(innerWidth,900)'); k++) await sleep(200)      // a slow machine still draws the last width
      const [boxes, tops, fields, more] = await p.js(() => { const box = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }, of = q => { const words = document.createRange(); words.selectNodeContents(document.querySelector(q)); const w = words.getBoundingClientRect(); return [w.left, w.top, w.right, w.bottom] }; return [[of('h1'), lab.bounds, of('#head')], [...document.querySelectorAll('.field label')].map(e => Math.round(e.getBoundingClientRect().top)), [...document.querySelectorAll('.field input')].map(e => e.getBoundingClientRect()).map(r => [r.top, r.width]), box('#full')] })
      const [words, dog, head] = boxes, apart = (a, b) => a[3] <= b[1] + 1 || b[3] <= a[1] + 1 || a[2] <= b[0] + 1 || b[2] <= a[0] + 1, what = `${width}x${height}`
      assert.ok(apart(words, dog), `${what}: the dog ${dog.map(Math.round)} stands on the words ${words.map(Math.round)}`); assert.ok(apart(head, dog), `${what}: the dog stands on the answer`); assert.ok(dog[0] >= 0 && dog[2] <= width && dog[1] >= 0 && dog[2] - dog[0] > .3 * Math.min(width, 900), `${what}: the dog at ${dog.map(Math.round)}`)
      for (const row of Object.values(Object.groupBy(tops.map((t, i) => [t, fields[i][0]]), x => Math.round(x[1] / 40)))) assert.equal(new Set(row.map(x => x[0])).size, 1, `${what}: labels at ${tops}`)
      assert.ok(fields.every(f => f[1] > 125), `${what}: fields of ${fields.map(f => Math.round(f[1]))}`); assert.ok(width < 700 || height < 740 || more[3] <= height, `${what}: the button is below the window`)
      const {small, wide} = await look(p, 16); assert.deepEqual(small, [], what); assert.ok(wide <= 0, `${what}: ${wide} px too wide`)
    }
    assert.equal(await p.js('location.hash'), '', 'who has asked nothing has a clean address'); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('the answer says yes or no, and the question is about the dog that fits the servo', {skip: missing, timeout: 120000}, async () => {
  const p = await open(), again = async () => { await sleep(120); await p.until(settled, 60000, 'the next answer') }, now = () => p.js(() => ['servo', 'total', 'leg'].map(i => document.getElementById(i).value).concat(document.querySelector('#head').textContent.replaceAll('\u00a0', ' '), lab.S.robot.servo))
  const dogs = await p.js(async () => { const {robotOf, KG} = await import(new URL('printed.js', location)), {measure} = await import(new URL('body.js', location)); return Object.fromEntries(['DS3235', 'MG996R'].map(n => [n, [String(KG[n]), String(+(100 * measure(robotOf(n)).leg).toFixed(1))]])) })
  try {
    for (const [n, dog] of [['DS3235', 'DS3235'], ['MG996R', 'MG996R'], ['DS3218', 'DS3235'], ['MG995', 'MG996R']]) {
      if (n !== 'DS3235') { await p.type('#servo', n); await again() }
      const [servo, kg, cm, says, ref] = await now(); assert.deepEqual([servo, kg, cm, ref], [n, ...dogs[dog], n], 'the weight and the legs of the printed dog, on these servos'); assert.match(says, /^Yes\. To walk, it may weigh up to [\d.]+ kg\.$/, `the site offers this dog for ${n}, and here it says: ${says}`)
    }
    await p.type('#servo', 'SG90'); await again(); assert.ok((await now())[1] < 1, 'nobody prints a dog of 2.6 kg for 9 g servos'); await p.type('#servo', 'MG996R'); await again()
    assert.equal(await p.js('location.hash'), '#ask=robot-dog,MG996R')
    const q = await chrome.open('web/lab.html', {...DESK, hash: '#ask=dog12,MG996R'}); try { await q.until(settled, 60000); assert.deepEqual(await q.js(() => [lab.Q.body.id, document.querySelector('#total').value, document.querySelector('#leg').value]), ['robot-dog', ...dogs.MG996R], 'a link that only names the servo'); assert.deepEqual(q.errors, []) } finally { await q.close() }
    const old = await chrome.open('web/lab.html', {...DESK, hash: '#ask=dog12,MG996R,2kg,14cm'}); try { await old.until(settled, 60000); assert.deepEqual(await old.js(() => [lab.Q.body.id, document.querySelector('#total').value]), ['dog12', '2'], 'an old link keeps its robot'); assert.deepEqual(old.errors, []) } finally { await old.close() }
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('the page grows: four blocks, no list over them, letters that everybody can read, the rest behind one line', {skip: missing, timeout: 120000}, async () => {
  for (const o of [DESK, {width: 1720, height: 1000}, PHONE]) {
    const p = await open(o)
    try {
      await p.click('#full'); await sleep(1200)
      const s = await p.js(() => ({lists: [...document.querySelectorAll('[role=listbox]')].filter(e => !e.hidden).length, blocks: [...document.querySelectorAll('h2')].filter(e => e.id !== 'head' && e.getClientRects().length).map(e => e.textContent), rest: document.querySelector('#others').open, wires: document.querySelector('#wiring').open, top: document.querySelector('#heavy h2').getBoundingClientRect().top, more: document.querySelector('#full').getClientRects().length, dog: lab.bounds, chart: document.querySelector('#chart2').getBoundingClientRect().toJSON()}))
      assert.equal(s.lists, 0, 'a list opens unasked'); assert.deepEqual(s.blocks, ['How heavy may it be?', 'Teach it to walk', 'Cheap copies?', 'Power']); assert.equal(s.rest || s.wires, false); assert.equal(s.more, 0); assert.ok(s.top > 0 && s.top < 480, `the first block stands at ${s.top}`); assert.ok(s.dog[1] >= 0 && s.dog[3] <= o.height, `the dog is not beside the chart: ${s.dog.map(Math.round)}`); const n = await words(p); assert.ok(n < 190, `${n} words`)
      for (const more of [0, 1]) { if (more) await p.js('document.querySelector("#others").open=document.querySelector("#wiring").open=true'); const {small, wide} = await look(p, 15); assert.deepEqual(small, []); assert.ok(wide <= 0, `${wide} px too wide`) }
      assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('servo, weight, legs, a weak copy, a battery: each changes the answer, the address and the ways on', {skip: missing, timeout: 120000}, async () => {
  const p = await open(), head = () => p.js(() => document.querySelector('#head').textContent.replaceAll('\u00a0', ' ')), again = async () => { await sleep(120); await p.until(settled, 60000, 'the next answer') }
  try {
    await p.type('#total', '12'); await sleep(700); await again(); assert.equal(await head(), 'No. At 12 kg this dog sinks.'); await p.until('document.querySelectorAll("#helps button").length>1', 60000, 'what would help'); await p.js(() => lab.A.done); assert.ok(await p.js('document.querySelector("#full").getBoundingClientRect().bottom<=document.querySelector("footer").getBoundingClientRect().top'), 'the button stands on the last line'); await p.until('lab.rest.sunk', 20000, 'the dog goes down'); assert.ok(await p.js('document.querySelector(".teach").hidden'), 'nobody teaches a dog that lies on the floor')
    await p.type('#servo', 'MG996R'); await p.type('#total', '1.4'); await p.type('#leg', '18.5'); await sleep(700); await again(); assert.match(await p.js('location.hash'), /^#ask=robot-dog,MG996R,1\.4kg,/); assert.match(await head(), /^Yes\. To walk, it may weigh up to/)
    await p.click('#full'); await sleep(900); assert.match(await p.js('document.querySelector(".keep").href'), /#ask=robot-dog,MG996R/)
    await p.click('#half'); await again(); assert.match(await p.js('location.hash'), /MG996R@50%/); assert.equal(await p.js('document.querySelector("#half").getAttribute("aria-checked")'), 'true'); await p.click('#half'); await again(); assert.doesNotMatch(await p.js('location.hash'), /@/)
    await p.click('#others summary'); await p.click('#strong [data-s="0.7"]'); await again(); assert.match(await p.js('location.hash'), /MG996R@70%/); await p.click('#strong [data-s="1"]'); await again()
    await p.type('#supply', '4 AA'); await again(); assert.match(await head(), /^No\. On 4 AA this dog/); await p.until('/^Try/.test(document.querySelector("#helps .go")?.textContent)', 60000, 'a better battery'); assert.match(await p.js('document.querySelector("#amps").textContent'), /fuse/); assert.match(await p.js('document.querySelector("#feed").textContent'), /too weak/)
    const at = await p.js(() => { const e = document.querySelector('.dot'); e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }), mouse = (type, x, y) => p.send('Input.dispatchMouseEvent', {type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1})
    await mouse('mousePressed', ...at); for (let i = 1; i < 9; i++) { await mouse('mouseMoved', at[0], at[1] - 8 * i); await sleep(30) } await mouse('mouseReleased', at[0], at[1] - 64); await sleep(300); assert.ok(await p.js('lab.Q.total>1.5'), 'the dot moves the weight'); await again()
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('behind the last line: other robots, legs, length, faults, a tested servo, the count, a text for a forum, the own robot', {skip: missing, timeout: 150000}, async () => {
  const p = await open(), again = async () => { await sleep(120); await p.until(settled, 60000, 'the next answer') }
  try {
    await p.click('#full'); await p.click('#others summary'); await p.until('document.querySelectorAll("#zoo button").length>11', 20000, 'the robots')
    await p.click('#zoo [data-name=hexapod18]'); await again(); assert.equal(await p.js('lab.S.facts.joints'), 18); assert.match(await p.js('document.querySelector("#ours").textContent'), /Grey numbers are ours/)
    await p.click('#legs button:nth-child(1)'); await again(); assert.match(await p.js('location.hash'), /legs/)
    await p.click('#zoo [data-name=spotmicro]'); await again(); assert.match(await p.js('document.querySelector("#about").innerText'), /Not made or approved/)
    await p.click('#symptoms [data-id=resets]'); assert.ok(await p.js('document.querySelectorAll("#causes details").length>2&&document.querySelector("#causes").innerText.includes("Test")')); await p.click('#symptoms [data-id=resets]'); assert.ok(await p.js('document.querySelector("#causes").hidden'))
    await p.js(() => { const e = document.querySelector('#count'); e.value = 8; e.dispatchEvent(new Event('change')) }); await again(); assert.match(await p.js('location.hash'), /8servos/)
    await p.js(() => { const e = document.querySelector('#liftG0'); e.value = 600; e.dispatchEvent(new Event('change')) }); await again(); assert.ok(await p.js('lab.Q.servo.ref.test==="600 g at 10 cm"'))
    await p.js('navigator.clipboard.writeText=t=>{window.copied=t;return Promise.resolve()}'); await p.click('#forum'); await p.until('window.copied', 15000, 'the text'); assert.match(await p.js('copied'), /^Spot Micro.*\n[\s\S]*This is a simulation[\s\S]*lab\.html#/)
    await p.click('#edit'); await p.until('document.body.dataset.mode==="json"&&/This works/.test(document.querySelector("#codeSays").textContent)', 20000, 'the JSON'); await p.js(() => { const c = document.querySelector('#code'), r = JSON.parse(c.value); r.name = 'mine'; c.value = JSON.stringify(r); c.dispatchEvent(new Event('input')) }); await sleep(400); await p.until('/This works/.test(document.querySelector("#codeSays").textContent)', 20000, 'the changed one')
    await p.js('history.back()'); await again(); assert.equal(await p.js('document.body.dataset.mode'), 'design', 'Back from the JSON'); await p.click('#edit'); await p.until('/This works/.test(document.querySelector("#codeSays").textContent)', 20000)
    await p.click('#unjson'); await again(); await p.until('/^#walk=/.test(location.hash)', 10000, 'the own robot in the address'); assert.equal(await p.js('document.querySelector("#zoo span").textContent'), 'Mine'); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('it learns, walks, and goes to the page for the board; Back leads to the walking dog and to the question; the example race; a walk and a race from a link', {skip: missing, timeout: 1500000}, async () => {
  const p = await open({cores: 6}), mode = () => p.js('document.body.dataset.mode')
  try {
    const head = await p.js(() => document.querySelector('#head').textContent)
    await p.click('#full'); await p.click('#seeSample'); await p.until('document.body.dataset.mode==="race"&&lab.T.track?.mode==="race"', 30000, 'the race'); assert.match(await p.js('document.querySelector("#raceTitle").textContent'), /^Take MG996R/); for (const w of [1280, 390]) { await p.send('Emulation.setDeviceMetricsOverride', {width: w, height: 800, deviceScaleFactor: 1, mobile: false}); await sleep(300); const {small, wide} = await look(p, 15); assert.deepEqual(small, []); assert.ok(wide <= 0) } await p.send('Emulation.setDeviceMetricsOverride', {...DESK, deviceScaleFactor: 1, mobile: false})
    const race = await p.js(async () => { const {raceToHash} = await import(new URL('share.js', location)); return raceToHash({robot: lab.S.robot, need: lab.T.need, entries: lab.T.entries}) })
    await p.click('#raceBack'); await p.until(settled, 60000); assert.equal(await p.js('document.querySelector("#head").textContent'), head, 'the question of before is there again')
    await p.click('#learnIt'); await p.until('document.body.dataset.mode==="learn"', 5000); assert.equal(await p.js('document.querySelectorAll("#learn button:not([hidden])").length'), 1, 'one button while it learns'); await p.js('history.back()'); await p.until(settled, 20000, 'Back while it learns'); assert.equal(await mode(), 'design')
    await p.click('#learnIt'); await p.until('!document.querySelector("#enough").hidden', 500000, 'the last round'); await sleep(2500); await p.click('#enough'); await p.until('document.body.dataset.mode==="result"&&lab.S.result', 500000, 'the walk')
    assert.match(await p.js('document.querySelector("#rTitle").textContent'), /^Your dog .*walk/); await p.until('/^#walk=/.test(location.hash)', 500000, 'the robot in the address'); const walk = await p.js('location.hash'), able = await p.js('!document.querySelector("#board").hidden')
    if (able) {
      await p.until('document.querySelector("#steerSays").hidden', 500000, 'it can turn'); await p.click('#board'); await p.until('/flash\\.html$/.test(location.pathname)&&location.hash==="#last"', 15000, 'the page for the board'); const file = await p.js('JSON.parse(localStorage.getItem("itwalks.robot"))'); assert.ok(file.name && file.picture.meshes.length > 20, 'the printed dog goes along')
      await p.js('history.back()'); await p.until('/lab\\.html$/.test(location.pathname)&&document.body.dataset.mode==="result"', 60000, 'Back to the walking dog'); assert.match(await p.js('document.querySelector("#rTitle").textContent'), /^Your dog walks/)
      await p.js('history.back()'); await p.until(settled, 60000, 'Back to the question'); assert.equal(await mode(), 'design'); assert.equal(await p.js('document.querySelector("#head").textContent'), head)
      await p.js('document.querySelector("#full").click()'); await p.click('#lastWalk a'); await p.until('document.body.dataset.mode==="result"', 60000, 'your last walk'); await p.click('#change'); await p.until(settled, 60000, 'and back')
    }
    assert.deepEqual(p.errors, [])
    for (const [hash, m] of [[walk, 'result'], [race, 'race']]) { const q = await chrome.open('web/lab.html', {...DESK, hash}); try { await q.until(`document.body.dataset.mode==="${m}"`, 60000, 'the link'); await sleep(1500); assert.deepEqual(q.errors, []); if (m === 'result') { assert.match(await q.js('document.querySelector("#rTitle").textContent'), /^This robot/, 'somebody sent it'); await q.click('#change'); await q.until(settled, 60000, 'the question about it') } } finally { await q.close() } }
  } finally { await p.close() }
})

test('a race of the own robot: it learns at once, only servos that can hold it, names on one line', {skip: missing, timeout: 200000}, async () => {
  const p = await open({cores: 6})
  try {
    await p.click('#full'); await p.click('#which'); assert.doesNotMatch(await p.js('document.querySelector("#race").innerText'), /weighs|Holds/, 'an empty table'); await p.until('/\\d dogs are learning/.test(document.querySelector("#raceTitle").textContent)', 20000, 'learning'); await p.until('document.querySelectorAll("#lanes th[scope=col]").length>1', 5000)
    const [names, weak, lines] = await p.js(() => [lab.T.servos, Object.values(lab.T.holds).length && lab.T.servos.some(s => lab.T.holds[s]?.ok === false), [...document.querySelectorAll('#lanes th[scope=col]')].map(e => e.getBoundingClientRect().height)]); assert.ok(names.includes('DS3235') && names.includes('DS3218') && names.length < 4, names.join()); assert.ok(!weak, 'one is too weak'); assert.ok(lines.every(h => h < 60), `heads ${lines}`)
    await p.click('#raceStop'); await sleep(600); assert.match(await p.js('document.querySelector("#raceLead").textContent'), /Stopped/); await p.js('history.back()'); await p.until(settled, 60000, 'the question'); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('the robots of the gallery: each on a light page, with its sentence, and one can drive it', {skip: missing, timeout: 120000}, async () => {
  for (const [n, o] of [['cat', DESK], ['turtle', PHONE], ['spider', DESK]]) {
    const p = await chrome.open('web/robots/robot.html', {...o, hash: '#' + n}); try {
      await p.until('window.robotPage?.ready', 20000, n); const s = await p.js(() => ({says: document.querySelector('#sentence').textContent, drive: !document.querySelector('#driveIt').hidden, files: document.querySelector('#files').href, wide: document.documentElement.scrollWidth - innerWidth, open: document.querySelector('details').open})); assert.equal(s.says, `\u201c${JSON.parse(fs.readFileSync(path.join(ROOT, `gallery/${n}/about.json`), 'utf8')).sentence}\u201d`); assert.match(s.files, /github\.com/); assert.ok(s.wide <= 0 && !s.open); assert.equal(s.drive, n !== 'spider')
      if (s.drive) { await p.click('#driveIt'); await p.until('!document.querySelector("#drive").hidden', 30000, 'the physics'); await p.click('#ball'); await sleep(600) } assert.deepEqual(p.errors, [])
    } finally { await p.close() }
  }
})

test('with less motion the robot keeps still, and the page is the same in a dark system', {skip: missing, timeout: 60000}, async () => {
  const p = await open({reduced: true})
  try {
    await p.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: 'dark'}, {name: 'prefers-reduced-motion', value: 'reduce'}]}); await p.click('#full'); await sleep(500)
    const a = await p.js('lab.scene.cam.az'); await sleep(700); assert.equal(await p.js('lab.scene.cam.az'), a); assert.equal(await p.js('getComputedStyle(document.querySelector("#servo")).backgroundColor'), 'rgb(255, 255, 255)'); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})
