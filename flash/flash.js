/* flash.html: the program and the robot go onto the board, then the phone takes over.  (MIT)
   cable.js  the board on the cable · board.js  its picture · robot.js  the picture of the robot, as on the phone · qr.js  the code for the phone · esptool.js  by Espressif · firmware/, robot.js  written by firmware/build.py site */
import {Body, camera, createStage} from './robot.js'
import {BOARD} from './board.js'
import {Cable, Trouble, again, flash, whole} from './cable.js'
import {qr, qrPath, wifi} from './qr.js'
import {createStand} from '../home/stand.js'

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion:reduce)'), clamp = (x, a, b) => x < a ? a : x > b ? b : x, ease = x => x * x * (3 - 2 * x), RAD = Math.PI / 180
const h = (tag, more = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(more)) k in e && typeof v !== 'string' || k === 'className' || k === 'textContent' ? e[k] = v : e.setAttribute(k, v); e.append(...inside.flat().filter(x => x != null && x !== false)); return e }
const button = (kind, text, act) => { const b = h('button', {type: 'button', className: kind}, text); b.onclick = act; return b }
const FIRMWARE = new URL('./firmware/manifest.json', import.meta.url), SERIAL = 'serial' in navigator, HAND = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 820
const look = {name: '', part: 0, warm: 0, plugged: false, boot: false}
let robot = null, coming = null, busy = false, manifest = null

// ------------------------------------------------------------------ what it says
/** One page: {title, text, act: [buttons], small, bar: 0..1 or 'waits'} */
function show(name, {title, text = '', act = [], small = '', bar}) {
  look.name = name; document.body.dataset.page = name
  $('say').querySelector('h1').textContent = title; $('text').replaceChildren(...[text].flat()); $('act').replaceChildren(...[act].flat()); $('small').replaceChildren(...[small].flat())
  $('bar').hidden = bar === undefined; $('bar').classList.toggle('waits', bar === 'waits'); if (typeof bar === 'number') step(bar, title)
  $('which').hidden = !['start', 'browser', 'computer'].includes(name)
  stir()
}
function step(x, title) { look.part = x; $('bar').firstElementChild.style.width = `${100 * x}%`; $('bar').setAttribute('aria-valuenow', Math.round(100 * x)); if (title === undefined) $('say').querySelector('h1').textContent = `${Math.floor(100 * x)}%`; stir() }
const list = rows => h('ol', {}, rows.map(r => h('li', {}, h('span', {}, r)))), link = (text, href) => h('a', {href, target: '_blank', rel: 'noopener'}, text)
const byHand = () => button('quiet', 'Or by hand', hand), go = text => button('hot', text, run)

function start() {
  Object.assign(look, {part: 0, plugged: false, boot: false})
  if (HAND) return show('computer', {title: 'Open this page on a computer.', text: 'Use Chrome or Edge there, and connect the ESP32 board with a USB cable. You need your phone afterwards.', act: share()})
  if (!SERIAL) return show('browser', {title: 'Open this page in Chrome.', text: 'Edge works too. This browser cannot talk to a board on a USB cable.', act: [copy('hot'), byHand()]})
  show('start', {title: 'Put the program on the board.', text: 'Connect the ESP32 board to this computer with a USB cable, then press the button. Leave the battery off.', act: go('Load the program')})
}
const copy = kind => { const b = button(kind, 'Copy the link', async () => { try { await navigator.clipboard.writeText(location.href); b.textContent = 'Copied' } catch { prompt('Copy this link', location.href) } setTimeout(() => { b.textContent = 'Copy the link' }, 1800) }); return b }
const share = () => navigator.share ? button('hot', 'Send it to me', () => navigator.share({title: 'itwalks', url: location.href}).catch(() => {})) : copy('hot')
const TROUBLE = {
  busy: ['The board is busy.', 'Another program is using it. Close the Arduino IDE, the serial monitor or the slicer, then press the button.'],
  lost: ['The cable came out.', 'Nothing is broken. Plug it in again, then press the button.'],
  small: ['This board is too small.', 'It has less than 4 MB of memory, and the program needs that much.'],
  write: ['The program did not arrive.', 'Nothing is broken. Try another cable or another USB socket.'],
  boot: ['The board does not answer.', 'Hold the BOOT button, press EN once and let go of BOOT. Then try again.'],
  silent: ['The board does not answer.', 'Press the EN button on the board once, then try again.'],
  offline: ['The program did not load.', 'Look whether this computer has internet, then try again.'],
}
function trouble(e) {
  console.warn(e)
  const back = button('hot', 'Try again', run)
  if (e.code === 'chip') return show('trouble', {title: 'This chip does not fit.', text: `${e.more ? `This is an ${e.more}. ` : ''}The program runs on the ESP32, ESP32-S3, ESP32-S2 and ESP32-C3.`, act: back})
  if (e.code === 'refused') return show('trouble', {title: 'The board refused it.', text: e.more, act: back})
  const [title, text] = TROUBLE[e.code] || ['Something went wrong.', 'Pull the cable out, plug it in again and press the button.']
  show('trouble', {title, text, act: [back, ['write', 'boot'].includes(e.code) && byHand()].filter(Boolean)})
}
const none = () => show('none', {title: 'Is the board not in the list?', text: list(['Try another USB cable. Many can only charge.', 'Plug it straight into the computer, without a hub.', h('span', {}, 'Windows and older Macs need a driver: ', link('CP210x', 'https://www.silabs.com/developer-tools/usb-to-uart-bridge-vcp-drivers'), ' or ', link('CH340', 'https://www.wch-ic.com/downloads/CH341SER_EXE.html'), '.')]), act: go('Try again')})

// ------------------------------------------------------------------ the one button
async function run() {
  if (busy) return
  if (!robot && coming) { busy = true; await coming.catch(() => {}); busy = false }      // pressed before the robot has arrived
  if (!robot) return $('mine').showModal()
  busy = true; let cable = null
  try {
    look.boot = false
    let port = await pick(); if (!port) return
    look.plugged = true
    show('look', {title: 'Looking at the board.', text: 'This takes a moment.', bar: 'waits'})
    if (!manifest) { const r = await fetch(FIRMWARE, {cache: 'no-cache'}).catch(() => null); if (!r?.ok) throw new Trouble('offline'); manifest = await r.json() }
    cable = new Cable(port); await cable.open()
    let hello = await cable.hello(2600)
    if (hello?.itwalks !== manifest.version) {        // nothing on it yet, or an older one
      await cable.close()
      const writing = chip => ({title: '0%', text: `The program goes onto your ${chip || 'board'}. Leave the cable in.`, bar: 0})
      await flash(port, manifest, FIRMWARE, {
        boot: () => { look.boot = true; if (look.name !== 'boot') show('boot', {title: 'Hold the BOOT button.', text: 'It is the small button beside the USB socket. Keep it down until this page goes on.', bar: 'waits'}) },
        found: chip => { look.held = look.boot; look.boot = false; show('write', writing(chip)) },
        step: x => step(.9 * x),
      })
      show('wake', {title: 'The board is starting.', text: look.held ? 'Let go of BOOT.' : 'One moment.', bar: 'waits'}); look.part = .9
      cable = await again(port)
      while (!cable) {                                // some boards want to be asked: their own USB comes back as another port, or they still wait for a program
        await new Promise(ok => show('press', {title: 'Press the EN button once.', text: 'It is the other small button on the board, sometimes called RST. Then press Done here.', act: button('hot', 'Done', ok)}))
        port = await pick(); if (!port) return
        show('wake', {title: 'The board is starting.', text: 'One moment.', bar: 'waits'}); cable = await again(port, 6000)
      }
      hello = await cable.hello(4000)
    }
    if (!hello) throw new Trouble('silent')
    show('robot', {title: 'Loading your robot.', text: 'The board gets the size of your robot and the way it walks.', bar: .9})
    if (hello.state?.state && !['new', 'setup', 'ready', 'stopped', 'low'].includes(hello.state.state)) await cable.ask({do: 'off'})
    await cable.put(robot.text, x => step(.9 + .1 * x, ''))
    let w = null; for (let k = 0; !w?.ok; k++) { if (k > 4) throw new Trouble('silent'); w = await cable.ask({do: 'wifi'}, 3000) }
    done(w, await cable.ask({do: 'state'}))
  } catch (e) { trouble(e) } finally { busy = false; await cable?.close() }
}
async function pick() {
  show('pick', {title: 'Choose your board.', text: 'The browser shows a list. Your board is called CP2102, CH340, USB Serial or USB JTAG in it.', bar: undefined})
  try { return await navigator.serial.requestPort() } catch (e) { if (e.name === 'NotFoundError') none(); else trouble(new Trouble('busy', e)); return null }
}
function done(w, s) {
  step(1, 'Take your phone.'); look.warm = 1
  const code = qr(wifi(w.name, w.password)), svg = code && `<svg viewBox="-1 -1 ${code.length + 2} ${code.length + 2}" role="img" aria-label="Code for the WiFi of the robot"><path d="${qrPath(code)}"/></svg>`, box = h('div', {className: 'code'}); if (svg) box.innerHTML = svg
  const why = s?.state?.why
  show('done', {title: 'Take your phone.', text: list(['Pull out the USB cable and connect the battery.', 'Scan this code with your phone. The page of the robot opens by itself. If it does not, open 192.168.4.1', 'Your phone may say that this WiFi has no internet. Stay in it.']), small: [why?.code === 'radio_off' ? why.say + ' ' : '', button('', 'Load another robot', start)],
    act: h('div', {className: 'join'}, svg ? box : '', h('dl', {}, h('div', {}, h('dt', {}, 'WiFi'), h('dd', {id: 'ssid'}, w.name)), h('div', {}, h('dt', {}, 'Password'), h('dd', {id: 'pass'}, w.password))))})
}

// ------------------------------------------------------------------ by hand
async function hand() {
  const steps = $('steps'); steps.replaceChildren('One moment.'); $('hand').showModal()
  try { manifest ||= await (await fetch(FIRMWARE)).json() } catch { steps.replaceChildren('The program did not load. Try again in a moment.'); return }
  const CHIPS = {'ESP32': 'esp32', 'ESP32-S3': 'esp32s3', 'ESP32-S2': 'esp32s2', 'ESP32-C3': 'esp32c3'}, choose = h('select', {'aria-label': 'Chip'}, manifest.builds.map(b => h('option', {value: b.chipFamily}, b.chipFamily))), command = h('code'), name = () => `itwalks-${manifest.version}-${CHIPS[choose.value]}.bin`
  const say = () => { command.textContent = `pipx run esptool --chip ${CHIPS[choose.value]} write-flash 0 ${name()}` }; choose.onchange = say; say()
  const save = (data, as) => { const a = h('a', {download: as, href: URL.createObjectURL(new Blob([data]))}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000) }
  const get = button('dark', 'Get the program', async () => { get.disabled = true; try { save(await whole(manifest, FIRMWARE, choose.value), name()) } catch { get.textContent = 'It did not load' } get.disabled = false }), file = button('pale', 'Get the robot', () => robot ? save(robot.text, robot.file) : $('mine').showModal())
  steps.replaceChildren(h('ol', {}, h('li', {}, 'Your chip: ', choose, h('div', {className: 'row'}, get, file)), h('li', {}, 'In the folder of the download, with the board on its cable:', command), h('li', {}, 'Ask it for the name and password of its WiFi: open this, type wifi, press Enter.', h('code', {}, 'pipx run --spec pyserial pyserial-miniterm - 115200')), h('li', {}, 'Join that WiFi with your phone and open 192.168.4.1. It asks for the file of the robot.')))
}

// ------------------------------------------------------------------ which robot
const NAMES = {'dog-mg996r': 'Dog, MG996R', 'dog-ds3235': 'Dog, DS3225–35'}, DOGS = {'dog-mg996r': 'MG996R', 'dog-ds3235': 'DS3235'}
function take(text, title, file) {
  const r = JSON.parse(text); if (!r.itwalks || !r.picture || !r.joints?.length) throw new Error('no robot')
  robot = {text, title: title || r.name, file: file || `robot-${r.name.replace(/[^\w-]/g, '_')}.json`, body: new Body(r)}
  stage?.load(board); stage?.load(robot.body, true); turned = null; stir()
}
async function ready(name) { const r = await fetch(new URL(`./robots/${name}.json`, import.meta.url)); if (!r.ok) throw new Error(name); take(await r.text(), NAMES[name], `robot-${name}.json`); if (stand) { robot.dog = DOGS[name]; if (look.name !== 'done') look.warm = 1; stand.load(robot.dog).catch(() => { stand = null }).then(stir) } const i = document.querySelector(`input[value="${name}"]`); if (i) i.checked = true }
function mine(text, title, file) { take(text, title, file); $('own').querySelector('span').textContent = `Your own: ${robot.title}`; $('own').querySelector('input').checked = true; $('mine').close(); $('oops').textContent = '' }
async function files(all) {                            // a file, or everything in a folder: the newest walk of every robot
  const hits = [...all].filter(f => /(^|\/)robot-[^/]+\.json$/.test(f.webkitRelativePath || f.name) || all.length === 1).sort((a, b) => b.lastModified - a.lastModified)
  for (const f of hits) try { mine(await f.text(), null, f.name); return } catch {}
  $('oops').textContent = all.length > 1 ? 'There is no robot-NAME.json in this folder. itwalks writes one with every walk, from version 0.4.' : 'This is no robot file. It is called robot-NAME.json.'; if (!$('mine').open) $('mine').showModal()
}
for (const [id, folder] of [['file', false], ['folder', true]]) $(id).onclick = () => { const f = h('input', {type: 'file', ...folder ? {webkitdirectory: true} : {accept: '.json,application/json'}}); f.onchange = () => files(f.files); f.click() }
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over') }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over') })
addEventListener('drop', async e => {
  e.preventDefault(); document.body.classList.remove('over'); if (busy) return
  const found = [], walk = async (x, deep) => { if (x.isFile) found.push(await new Promise((ok, no) => x.file(ok, no))); else if (deep < 5 && !/node_modules|^\./.test(x.name)) { const r = x.createReader(); for (;;) { const part = await new Promise((ok, no) => r.readEntries(ok, no)); if (!part.length) break; for (const y of part) if (y.isDirectory || /^robot-.+\.json$/.test(y.name)) await walk(y, deep + 1) } } }
  for (const x of [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean)) await walk(x, 0).catch(() => {})
  files(found.length ? found : e.dataTransfer.files)
})
for (const i of document.querySelectorAll('input[name=robot]')) i.addEventListener('click', () => { if (i.value === 'own') $('mine').showModal(); else { history.replaceState(null, '', '#' + i.value); robot = null; coming = ready(i.value); coming.catch(() => {}) } })
$('mine').addEventListener('close', () => { const i = robot && document.querySelector(`input[value="${/^robot-(dog-\w+)\.json$/.exec(robot.file)?.[1]}"]`); if (i) i.checked = true })        // nothing of his own chosen: the dog of before
for (const d of document.querySelectorAll('dialog')) { d.querySelector('.close').onclick = () => d.close(); d.onclick = e => { if (e.target === d) d.close() } }
/** A walk in the address: the robot and its gait, as the calculator puts them there. */
async function fromLink() {
  const [{fromHash}, {createEngine}, {robotFile, robotText}] = await Promise.all([import('../share.js'), import('../engine.js'), import('../robotfile.js')]), got = await fromHash(location.hash), engine = createEngine({workers: 1})
  try { const r = await engine.robot(got.robot), gait = got.gait(r.nu); if (!gait) throw new Error('This link holds a robot, but no walk.'); mine(robotText(robotFile(r, gait))) } finally { engine.close?.() }
}
async function which() {
  const hash = decodeURIComponent(location.hash.slice(1)), last = () => { try { return localStorage.getItem('itwalks.robot') } catch { return null } }
  if (hash.startsWith('walk=')) { show('wait', {title: 'One moment.', text: 'The robot in this link is getting ready.', bar: 'waits'}); try { await fromLink(); return } catch (e) { console.warn(e); $('oops').textContent = e.name === 'Problem' || /no walk/.test(e.message) ? e.message[0].toUpperCase() + e.message.slice(1) + (e.message.endsWith('.') ? '' : '.') : 'This link did not open.'; $('mine').showModal() } }
  const named = {'dog-mg996r': 'dog-mg996r', 'dog-ds3235': 'dog-ds3235', 'servo=mg996r': 'dog-mg996r', 'servo=ds3235': 'dog-ds3235'}[hash.toLowerCase()]
  if (!named && last()) try { mine(last()); if (hash === 'last' || !hash) return } catch {}
  await (coming = ready(named || 'dog-mg996r'))
}

// ------------------------------------------------------------------ the picture: the robot is of clay until the program is in it. The two dogs are those of the front page, in their colours; only while the program goes over they are clay, and the colours rise with it
const CLAY = [.855, .855, .845], HOT = [1, .463, .165, 1], board = new Body(BOARD)
let stage = null, stand = null, turned = null, frame = 0, last = 0
const stir = () => { if (!frame) frame = requestAnimationFrame(paint) }
function paint(t) {
  frame = 0; if (document.hidden || !stage) return
  const dt = Math.min(.05, (t - last) / 1000); last = t
  const r = $('room').getBoundingClientRect(), y = r.top + scrollY, pictures = [], ink = [], wide = r.width > r.height * .9, up = {x: r.left, y: y - (wide ? 40 : 0), w: r.width, h: r.height * (look.name === 'done' ? 1 : .68) + (wide ? 40 : 0)}, low = {x: r.left + r.width * .16, y: y + r.height * .64, w: r.width * .8, h: r.height * .36}
  const dog = stand && robot?.dog, to = look.name === 'done' || dog && !['write', 'press', 'wake', 'robot'].includes(look.name) ? 1 : look.part; look.warm += clamp(to - look.warm, -dt * 2, dt * .9)
  if (!dog || r.width <= 60 || r.height <= 60) stand?.clear(); else stand.draw(dog, innerHeight > innerWidth ? {x: up.x, y: y + 16, w: up.w, h: r.height * (look.name === 'done' ? .9 : .6) - 16} : {x: up.x, y: up.y + up.h * .07, w: up.w, h: up.h * .86}, look.warm)
  if (robot && !dog && r.width > 60 && r.height > 60) {
    turned ||= (() => { const q = robot.body.joints.map(j => j.stand), M = robot.body.at(q), seen = robot.body.points(M), bottom = Math.min(...seen.map(p => p[2])), order = robot.body.links.map((_, i) => { const p = robot.body.points(M, robot.body.links.map((_, k) => k === i)); return p.length ? p.reduce((s, x) => s + x[2], 0) / p.length : 0 }), rank = order.map(z => order.filter(x => x < z).length / order.length); return {M, seen, bottom, rank} })()
    const {M, seen, bottom, rank} = turned
    pictures.push({cam: camera(seen, {yaw: robot.body.front / RAD + 36, el: 17}, up, .86), body: robot.body, floor: bottom, things: robot.body.links.map((_, i) => { const k = clamp(look.warm * 1.25 * (rank.length) - rank[i] * rank.length, 0, 1); return {link: i, m: M[i], tint: k < 1 ? [...CLAY, 1 - k] : null} })})
  }
  if (look.name !== 'done' && r.height > 60) {
    const M = board.at([]), s = t % 3400, out = look.plugged || calm.matches ? 0 : s < 1300 ? 1 - ease(s / 1300) : s < 2700 ? 0 : ease((s - 2700) / 700), press = look.boot ? .5 + .5 * Math.sin(t / 260) : 0
    M[2] = M[2].slice(); M[2][12] -= .017 * out; if (press) { M[1] = M[1].slice(); M[1][14] -= .0005 * press }
    const cam = camera([...board.seen[0], [-.043, -.006, .006], [-.043, .006, 0]], {yaw: 126, el: 40}, low, .92, 5)
    pictures.push({cam, body: board, floor: -.0095, things: board.links.map((_, i) => ({link: i, m: M[i], tint: i === 1 && look.boot ? HOT : i === 2 && look.name === 'start' ? null : null}))})
    if (look.boot) { const [x, z] = cam.to([-.0226, .009, .0034]); ink.push(`<circle cx="${x.toFixed(1)}" cy="${z.toFixed(1)}" r="${(20 + 5 * press).toFixed(1)}" fill="none" stroke="#ff762a" stroke-width="5"/><text x="${x.toFixed(1)}" y="${(z + 74).toFixed(1)}" text-anchor="middle" font-size="26" font-weight="700" fill="#15171a" stroke="#efefed" stroke-width="7" stroke-linejoin="round" paint-order="stroke">BOOT</text>`) }
    if (look.name === 'press') { const [x, z] = cam.to([-.0226, -.009, .004]); ink.push(`<circle cx="${x.toFixed(1)}" cy="${z.toFixed(1)}" r="22" fill="none" stroke="#ff762a" stroke-width="5"/><text x="${x.toFixed(1)}" y="${(z - 34).toFixed(1)}" text-anchor="middle" font-size="26" font-weight="700" fill="#15171a" stroke="#efefed" stroke-width="7" stroke-linejoin="round" paint-order="stroke">EN</text>`) }
  }
  stage.draw(pictures); const all = ink.join(''); if ($('ink').innerHTML !== all) $('ink').innerHTML = all
  if (Math.abs(look.warm - to) > .002 || look.boot || (!look.plugged && !calm.matches && look.name !== 'done')) stir()
}
try { stage = createStage($('gl')); stage?.load(board) } catch (e) { console.warn(e) }
try { stand = createStand($('dog')) } catch (e) { console.warn(e) }
addEventListener('resize', stir); document.addEventListener('visibilitychange', stir); addEventListener('hashchange', () => { if (!busy) (coming = which()).then(start, start) })
navigator.serial?.addEventListener?.('disconnect', () => { if (look.name === 'done') return })
start(); (coming = which()).then(start, e => { console.warn(e); start() })
