/* flash.html: with the made-up board of firmware/sim behind Web Serial, and, where Espressif's QEMU is there, with an emulated ESP32 that is empty at first: esptool-js writes the program of web/flash/firmware/
   onto it, the chip starts again, takes the robot and says how its WiFi is called.    ITWALKS_QEMU=path/to/qemu-system-xtensa node --test web/test/flash.test.mjs */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {after, before, test} from 'node:test'
import {CHROME, ROOT, sleep, start} from './chrome.mjs'
import {qr, wifi} from '../flash/qr.js'

const QEMU = process.env.ITWALKS_QEMU, made = path.join(ROOT, 'web/flash/firmware/manifest.json'), skip = !CHROME && 'needs Chrome', timeout = 120000
let chrome
before(async () => { if (CHROME) chrome = await start() })
after(() => chrome?.stop())
/** Opens the page with this script in front of it. */
async function open(script, {hash = '#dog-mg996r', rules, ...o} = {}) {
  const p = await chrome.open('web/icon.svg', {width: 1280, height: 800, rules, ...o}); await p.send('Page.addScriptToEvaluateOnNewDocument', {source: script}); p.errors.length = 0
  await p.send('Page.navigate', {url: p.url.replace('web/icon.svg', 'web/flash.html') + hash}); await p.until("document.body&&document.body.dataset.page&&!/^wait/.test(document.body.dataset.page)")
  p.page = n => p.until(`document.body.dataset.page==='${n}'`, 60000, 'the page ' + n)
  p.press = t => p.js(t => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === t && b.offsetParent); if (!b) throw new Error('no button ' + t); b.click() }, t)
  p.title = () => p.js("document.querySelector('h1').textContent"); p.text = () => p.js("document.querySelector('#say').innerText")
  return p
}
/** The made-up board as a port. how: what else the page is told. */
const sim = (how = '') => `{const made=(async()=>{const {Board}=await import(new URL('../firmware/sim/board.js',location.href));const b=window.board=(await Board.start({seed:7})).run(4);const port=b.port();port.connected=true;${how};return port})();
  Object.defineProperty(navigator,'serial',{value:Object.assign(new EventTarget(),{requestPort:()=>made,getPorts:async()=>[await made]})})}`

test('the program beside the page is made of the source that lies here', {skip: !fs.existsSync(made) && 'python firmware/build.py site'}, () => {
  const m = JSON.parse(fs.readFileSync(made, 'utf8')), dir = path.join(ROOT, 'firmware/itwalks'), names = fs.readdirSync(dir).filter(f => !f.startsWith('.')).sort((a, b) => a < b ? -1 : 1), all = createHash('sha256')
  for (const f of names) { all.update(f); all.update(Buffer.from(fs.readFileSync(path.join(dir, f), 'latin1').replaceAll('\r\n', '\n'), 'latin1')) }
  assert.equal(m.source, all.digest('hex'), 'the program is older than its source: python firmware/build.py, then python firmware/build.py site')
  assert.deepEqual(m.builds.map(b => b.chipFamily), ['ESP32', 'ESP32-S3', 'ESP32-S2', 'ESP32-C3'])
  for (const b of m.builds) { assert.deepEqual(b.parts.map(p => p.offset).slice(1), [0x8000, 0xE000, 0x10000]); for (const p of b.parts) assert.ok(fs.statSync(path.join(path.dirname(made), p.path)).size > 1000) }
})
test('robot.js is the one of the phone, and the robots are files of this program', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'web/flash/robot.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'firmware/pages/robot.js'), 'utf8'), 'python firmware/build.py site')
  for (const f of ['dog-mg996r', 'dog-ds3235']) { const r = JSON.parse(fs.readFileSync(path.join(ROOT, `web/flash/robots/${f}.json`), 'utf8')); assert.deepEqual([r.itwalks, r.joints.length, r.legs.length, r.rest_after, r.servo.jig], [1, 12, 4, 60, true], 'python web/flash/make.py dog') }
})
test('a board that has the program already gets its robot, and the phone its WiFi', {skip, timeout}, async () => {
  const p = await open(sim())
  await p.page('start'); await p.press('Load the program'); await p.page('done')
  const [ssid, pass, d, state, robot] = await p.js(() => [document.querySelector('#ssid').textContent, document.querySelector('#pass').textContent, document.querySelector('.code path').getAttribute('d'), window.board.state, window.board.robot.name])
  assert.deepEqual([state.state, state.need, robot], ['setup', 'wires', 'dog-MG996R']); assert.match(ssid, /^itwalks-\w{4}$/); assert.match(pass, /^\w{4}-\w{4}$/)
  const M = qr(wifi(ssid, pass)); assert.equal(d.split('M').length - 1, M.reduce((s, r) => s + r.filter((x, i) => x && !r[i - 1]).length, 0))
  await p.press('Load another robot'); await p.page('start'); assert.deepEqual(p.errors.filter(e => !e.includes('favicon')), []); await p.close()
})
test('pressed before the robot has arrived, the button waits for it', {skip, timeout}, async () => {
  const p = await open(sim(), {rules: [{file: 'dog-mg996r.json', late: 1500}]}); await p.press('Load the program'); await p.page('done'); assert.deepEqual(await p.js("[document.querySelector('#mine').open,window.board.robot.name]"), [false, 'dog-MG996R']); await p.close()
})
test('what goes wrong is said in a few words', {skip, timeout}, async () => {
  let p = await open("Object.defineProperty(navigator,'serial',{value:Object.assign(new EventTarget(),{requestPort:async()=>{throw new DOMException('No port selected','NotFoundError')},getPorts:async()=>[]})})")
  await p.press('Load the program'); await p.page('none'); assert.match(await p.text(), /only charge/); await p.close()
  p = await open(sim("port.open=async()=>{throw new DOMException('Failed to open serial port.','NetworkError')}")); await p.press('Load the program'); await p.page('trouble'); assert.equal(await p.title(), 'The board is busy.'); await p.close()
  // the cable comes out while the robot goes over; plugged in again, it goes on
  p = await open(sim("const o=port.open;port.open=async a=>{await o(a);if(window.cut)return;window.cut=1;const w=port.writable;let n=0;port.writable={getWriter(){const x=w.getWriter();return{write:async b=>{if(++n>20)throw new DOMException('The device has been lost.','NetworkError');return x.write(b)},releaseLock:()=>x.releaseLock()}}}}"))
  await p.press('Load the program'); await p.page('trouble'); assert.equal(await p.title(), 'The cable came out.'); await p.press('Try again'); await p.page('done'); await p.close()
  p = await open('delete Navigator.prototype.serial'); await p.page('browser'); assert.match(await p.text(), /Edge/)
  if (fs.existsSync(made)) { await p.press('Or by hand'); await p.until("document.querySelector('#steps code')"); assert.match(await p.js("document.querySelector('#steps').innerText"), /pipx run esptool --chip esp32 write-flash 0 itwalks-[\d.]+-esp32\.bin/) }
  await p.close()
  p = await open('', {width: 390, height: 844, mobile: true}); await p.page('computer'); await p.close()
})
test('the robot: from the address, from a file, from a folder, from the last walk', {skip, timeout}, async () => {
  const own = fs.readFileSync(path.join(ROOT, 'firmware/sim/robot-dog.json'), 'utf8'), label = "document.querySelector('input[name=robot]:checked').nextSibling.textContent"
  let p = await open('', {hash: '#dog-ds3235'}); await p.until(`${label}==='Dog, DS3225–35'`)
  const give = (names, t) => p.js((names, t) => { const d = new DataTransfer(); names.forEach(n => d.items.add(new File([n.includes('robot-') ? t : '{}'], n))); document.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: d})) }, names, t)
  await give(['notes.json'], ''); await p.until("document.querySelector('#oops').textContent.includes('no robot file')")
  await give(['report.md', 'robot-dog.json', 'gait.json'], own); await p.until(`${label}==='Your own: dog'`); await p.close()
  p = await open(`localStorage.setItem('itwalks.robot',${JSON.stringify(own)})`, {hash: ''}); await p.until(`${label}==='Your own: dog'`); await p.close()
})
test('who chooses another dog gets that one, also over a slow line', {skip, timeout}, async () => {
  const p = await open(sim(), {rules: [{file: 'dog-ds3235.json', late: 1500}]}), choose = v => p.js(v => document.querySelector(`input[value="${v}"]`).click(), v), chosen = () => p.js("document.querySelector('input[name=robot]:checked').value")
  await sleep(500); await choose('dog-ds3235'); await p.press('Load the program'); await p.page('done'); assert.equal(await p.js('window.board.robot.name'), 'dog-DS3235')
  await p.press('Load another robot'); await p.page('start'); await choose('dog-mg996r'); await choose('own'); await sleep(500); await p.js("document.querySelector('#mine .close').click()"); await sleep(100); assert.equal(await chosen(), 'dog-mg996r')
  await p.press('Load the program'); await p.page('done'); assert.equal(await p.js('window.board.robot.name'), 'dog-MG996R'); await p.close()
})
test('the robot from a link of the calculator', {skip: skip || !process.env.ITWALKS_MUJOCO && 'needs ITWALKS_MUJOCO', timeout}, async () => {
  const {toHash} = await import('../share.js'), ref = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/test/reference.json'), 'utf8')), {gait, steered} = ref.robots.dog, robot = JSON.parse(fs.readFileSync(path.join(ROOT, 'skills/itwalks/robots/dog.json'), 'utf8'))
  const p = await open(sim(), {hash: await toHash(robot, {...gait, drive: {back_speed: .1, side_speed: 0, turn_rate: .5, curve_rate: .5, ...steered.drive}})}); await p.until("document.querySelector('input[name=robot]:checked')?.nextSibling.textContent==='Your own: dog'", 60000)
  await p.press('Load the program'); await p.page('done'); assert.equal(await p.js('window.board.state.robot'), 'dog'); await p.close()
})
test('an empty ESP32, emulated: written by the page, started again, and the robot is in it', {skip: skip || !QEMU && 'needs ITWALKS_QEMU' || !fs.existsSync(made) && 'python firmware/build.py site', timeout: 900000}, async () => {
  const {chip} = await import('../../firmware/test/chip.mjs'), c = await chip(QEMU), p = await open(c.script)
  try {
    await p.press('Load the program'); await p.page('write'); assert.match(await p.text(), /onto your ESP32\./)
    await p.until("document.body.dataset.page==='done'||document.body.dataset.page==='trouble'", 800000, 'the end'); assert.equal(await p.title(), 'Take your phone.', await p.text() + c.log.slice(-1500))
    assert.deepEqual([c.starts.includes('boot'), c.starts.at(-1)], [true, 'run']); assert.match(await p.js("document.querySelector('#ssid').textContent"), /^itwalks-\w{4}$/)
  } finally { await p.close(); await c.stop() }
})
test('a board that does not start its boot program by itself: hold BOOT, and it goes on', {skip: skip || !QEMU && 'needs ITWALKS_QEMU' || !fs.existsSync(made) && 'python firmware/build.py site', timeout: 300000}, async () => {
  const {chip} = await import('../../firmware/test/chip.mjs'), c = await chip(QEMU, {stubborn: true}), p = await open(c.script)
  try {
    await p.press('Load the program'); await p.until("document.body.dataset.page==='boot'", 120000, 'the page boot'); assert.equal(await p.title(), 'Hold the BOOT button.')
    c.hold = true; await p.until("document.body.dataset.page==='write'", 150000, 'the page write')
  } finally { await p.close(); await c.stop() }
})
