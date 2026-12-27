/* What the person sees on the phone: find the wires, set the zero, drive; and one leg on a table, while the rest is not built yet. Which page it is follows from the state of the board alone, so one may close it and come back.  (MIT)
   The messages: PROTOCOL.md. The picture: robot.js. In the program all of this is one file (firmware/build.py). */
import {Body, camera, createStage, put} from './robot.js'

const $ = id => document.getElementById(id), RAD = Math.PI / 180, calm = matchMedia('(prefers-reduced-motion:reduce)'), clamp = (x, a, b) => x < a ? a : x > b ? b : x, cap = s => s && s[0].toUpperCase() + s.slice(1)
const h = (tag, more = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(more)) k in e && typeof v !== 'string' || k === 'className' || k === 'textContent' ? e[k] = v : e.setAttribute(k, v); e.append(...inside.flat().filter(x => x != null && x !== false)); return e }
const icon = path => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = path; return s }
const button = (kind, text, act, more) => { const b = h('button', {type: 'button', className: kind, ...more}, text); b.onclick = act; return b }
const shake = (ms = 18) => { try { navigator.vibrate?.(ms) } catch {} }
const memory = {get: (k, usual) => { try { return JSON.parse(localStorage.getItem('itwalks.' + k)) ?? usual } catch { return usual } }, set: (k, v) => { try { localStorage.setItem('itwalks.' + k, JSON.stringify(v)) } catch {} }}

// ------------------------------------------------------------------ the line to the board
const line = {up: false, ever: false, name: memory.get('wifi', ''), waits: new Map(), n: 0, ws: null, heard: 0, polls: 0, failed: 0}
let S = null, robot = null, body = null, pose = null, stage = null
function hear(m) {
  line.heard = performance.now()
  if (!line.up) { line.up = line.ever = true; lost(); hello() }
  if (m.event === 'pose') { pose = {...m, at: performance.now(), was: pose}; delete pose.was?.was; if (shown === 'holding' && pose.was?.deg?.join() !== m.deg.join()) stir(); return }
  if (m.event === 'state') return news(m)
  line.waits.get(m.re)?.(m); line.waits.delete(m.re)
}
/** One message. -> its answer; null if none came. */
const ask = m => new Promise(ok => {
  const id = ++line.n, done = a => { clearTimeout(late); line.waits.delete(id); ok(a) }, late = setTimeout(done, 4000, null)
  if (line.polls) return fetch('do', {method: 'POST', body: JSON.stringify({id, ...m})}).then(r => r.json()).then(a => { done(a); poll() }, () => done(null))
  if (line.ws?.readyState !== 1) return done(null)
  line.waits.set(id, done); line.ws.send(JSON.stringify({id, ...m}))
})
/** The same; what went wrong is said. */
async function tell(m) { const a = await ask(m); if (!a) say('No answer. Tap it again.'); else if (!a.ok && a.code !== 'stopped') say(a.say); return a?.ok ? a : null }
function open() {
  const ws = line.ws = new WebSocket(`ws://${location.host}/ws`)
  ws.onopen = () => { line.failed = 0; line.heard = performance.now() }
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data) } catch { return } if (ws === line.ws) hear(m) }
  ws.onclose = () => { if (ws !== line.ws) return; line.ws = null; gone(); if (++line.failed > 2) fetch('state').then(r => { if (!r.ok) throw 0; line.polls = setInterval(poll, 300) }).catch(() => setTimeout(open, 900)); else setTimeout(open, 700) }
}
/** Where a WebSocket does not get through: asking, three times a second. */
const poll = () => fetch('state').then(r => r.json()).then(hear, () => { if (performance.now() - line.heard > 3000) { clearInterval(line.polls); line.polls = 0; gone(); setTimeout(open, 900) } })
function gone() { if (!line.up) return; line.up = false; for (const done of [...line.waits.values()]) done(null); hold(null); lost() }
const watch = () => ask({do: 'watch', hz: 20})
async function hello() { const a = await ask({do: 'hello'}); if (a?.wifi) memory.set('wifi', line.name = a.wifi); line.about = a; watch() }
setInterval(() => { if (line.ws?.readyState === 1 && performance.now() - line.heard > 3000) line.ws.close() }, 500)

let loading = null
async function news(s) {
  const before = S; S = s
  if (s.robot && s.file !== robot?.mark && loading !== s.file) {
    loading = s.file
    try { const r = await (await fetch('robot.json')).json(); r.mark = s.file; robot = r; body = new Body(r); stage?.load(body); at.done = new Set(memory.get('zero.' + r.body, [])); at.yaw = memory.get('yaw', body.yaw); at.behind = undefined } catch (e) { console.warn(e); setTimeout(() => { if (loading === s.file) loading = null }, 800) }
  }
  if (!s.robot) robot = body = null
  if (before && s.why.code && s.why.code !== before.why.code && ['standing', 'walking'].includes(s.state)) say(s.why.say)
  show()
}

// ------------------------------------------------------------------ words
let quiet = 0
/** Above the buttons, whatever page it is: nobody taps through words. */
const above = () => { const r = document.querySelector('#main .act')?.getBoundingClientRect(); $('toast').style.setProperty('--up', r?.height ? `${Math.round(innerHeight - r.top + 10)}px` : '16px') }
function say(text) { if (!text) return; $('toast').textContent = text; above(); $('toast').classList.add('on'); clearTimeout(quiet); quiet = setTimeout(() => $('toast').classList.remove('on'), 2600 + 45 * text.length) }
let missing = 0
function lost() {
  clearTimeout(missing); const old = $('lost')
  if (line.up) { old?.remove(); return }
  if (!old) document.body.append(h('div', {id: 'lost', role: 'status'}, h('div', {className: 'wait'}), h('h1', {}, line.ever ? 'No contact.' : 'Looking for it.'), h('p')))
  missing = setTimeout(() => { const p = $('lost')?.querySelector('p'); if (p) p.textContent = `Is it switched on? Is this phone in its WiFi${line.name ? ', ' + line.name : ''}? There is no internet in it. Stay all the same.` }, line.ever ? 1500 : 4000)
}
function battery() {
  const v = $('volts'), b = robot?.battery, kind = S?.battery || '', key = kind + (S?.volts ?? '')
  if (v.key === key) return; v.key = key; v.className = kind; v.replaceChildren()
  if (kind === 'out') return v.append('No battery')
  if (S.volts === null || !kind) return
  const full = b ? clamp((S.volts - b.low) / (b.full - b.low), .04, 1) : .5, s = icon(`<rect x="1" y="1" width="23" height="13" rx="3.5"/><path d="M26.500 5.500v4"/><rect class="fill" x="3.500" y="3.500" width="${(18 * full).toFixed(1)}" height="8" rx="1.500"/>`)
  s.setAttribute('viewBox', '0 0 28 15'); v.append(s, kind === 'ok' ? '' : kind === 'warn' ? 'Soon empty' : 'Empty'); v.setAttribute('aria-label', `Battery ${S.volts.toFixed(1)} volts`)
}

// ------------------------------------------------------------------ which page
const at = {yaw: 38, part: null, taken: null, joint: null, horn: false, travel: null, stage: 'fit', so: new Set(), done: new Set(), warm: new Map()}
const partOf = j => body.parts.findIndex(p => p.joints.includes(j)), found = j => !S.find || !S.find.left.includes(j)
// A robot that is not whole: `built` says which joints are there. The zero is asked only of those that have none yet
const exists = j => !S.built || S.built.includes(j), asked = j => S.zero.asks.includes(j), order = () => body.parts.flatMap(p => p.joints).filter(asked)
/** Is this link there? Its joint is, or something hangs on it that is there. */
const there = (l, have = exists) => { const g = own(l); return g >= 0 && have(g) || robot.joints.some((_, j) => have(j) && body.of[j] >= 0 && own(body.links[body.of[j]].on) === g) }
/** Is there a trunk, or only a leg that somebody has clamped to a table? */
const trunk = () => !S.built || body.links.some((_, l) => own(l) < 0 && there(l))
const lets = () => line.about?.servos?.kind === 'bus' || robot?.servo?.bus === 'feetech'
function page() {
  const {state, need, find, zero} = S
  if (state === 'finding') {
    if (find.asks !== 'moved') { at.part = at.taken = null; return find.asks }
    if (at.plug !== find.plug + ':' + find.done) { at.plug = find.plug + ':' + find.done; at.part = body?.parts.length === 1 ? 0 : null; at.taken = null }
    return !body ? 'wait' : at.taken !== null ? 'taken' : at.part === null ? 'what:' + find.done : 'which:' + at.part
  }
  at.plug = null; at.empty = false
  if (state === 'trying') { at.try ||= 'on'; if (at.setup && line.about) return 'try'; at.asks ||= plugs().then(() => { at.asks = null; show() }); return 'wait' }
  if (at.try === 'ends') at.try = null
  if (at.try && need !== 'board' && ['new', 'setup', 'ready', 'stopped'].includes(state)) return 'try'
  if (state === 'zero') {
    if (!body) return 'wait'
    // leg by leg; then all together, whether each goes the right way; then how far they turn, and last whose horn has to come off
    if (at.zero !== S.robot + S.file) { Object.assign(at, {zero: S.robot + S.file, travel: null, shows: null, horn: false, joint: null, stage: 'fit', so: new Set()}) }
    if (at.travel === null) { at.travel = 'asks'; ask({do: 'setup'}).then(a => { at.travel = robot.servo.travels && a?.setup && S.zero?.asks.every(j => !a.setup.travel[j]) ? 'open' : 'known'; show() }) }
    if (at.travel === 'asks' || !zero.there && at.joint === null && at.stage === 'fit') return 'going'
    if (at.stage === 'fit') { if (at.joint === null) at.joint = order().find(j => !at.done.has(j)) ?? null; if (at.joint !== null) return 'leg:' + at.joint; at.stage = 'same' }
    if (at.stage !== 'after') return at.stage
    if (at.travel === 'back') { if (zero.deg || !zero.there) return 'going'; at.travel = 'known' }
    if (at.travel !== 'known') return 'travel'
    if (at.joint !== null) return (at.horn ? 'horn:' : 'leg:') + at.joint
    const off = zero.short.find(j => !at.so.has(j))
    if (off !== undefined) return 'tooth:' + off
    if (!at.ends) { at.ends = true; forgetZero(); tell({do: 'done'}).then(() => { at.ends = false }) }
    return shown || 'wait'
  }
  at.zero = null
  if (state === 'middle') return 'middle'
  if (state === 'rising' || state === 'resting') return state
  if (state === 'standing' || state === 'walking') return 'drive'
  if (state === 'holding' || state === 'stepping') return body ? state : 'wait'
  if (state === 'low') return 'low'
  return need === 'robot' ? 'robot' : !body ? 'wait' : need === 'board' ? 'board' : need === 'wires' ? 'wires' : need === 'zero' ? 'zero' : S.built ? 'part' : 'ready'
}
let shown = '', screen = null, told = ''
function show() {
  if (!S) return
  battery()
  const key = page(), why = ['ready', 'part', 'wires', 'zero', 'board'].includes(key) ? S.why.say : ''        // these say what happened
  if (key !== shown || why !== told) {
    hold(null); shown = key; told = why
    const [name, n] = key.split(':'), s = screen = PAGES[name](n === undefined ? n : +n), main = $('main'), parts = []
    main.className = s.className || ''; document.body.dataset.page = name
    if (s.title) parts.push(h('div', {className: 'say in'}, s.steps && steps(s.steps), h('h1', {}, s.title), s.text && h('p', {}, s.text)))
    if (s.pic) { s.room = h('div', {className: 'pic' + (s.turns ? ' turns' : '')}, s.pic === true ? [] : s.pic); parts.push(s.room); if (s.turns) turning(s.room) }
    if (s.more) parts.push(...s.more)
    if (s.act) parts.push(h('div', {className: 'act in'}, s.act))
    main.replaceChildren(...parts); $('ink').replaceChildren(); ink = ''
    if (matchMedia('(any-hover:hover)').matches === false) main.querySelector('h1')?.scrollIntoView?.({block: 'nearest'})
  }
  screen.news?.(); above()
  stir()
}
const steps = ([k, n, now]) => h('div', {className: 'steps', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(n), 'aria-valuenow': String(k), 'aria-label': `${k} of ${n}`}, Array.from({length: n}, (_, i) => h('i', {className: i < k ? 'on' : now ? i === k ? 'now' : '' : ''})))
const forgetZero = () => { at.done.clear(); memory.set('zero.' + robot.body, []) }, anew = () => { forgetZero(); tell({do: 'find', fresh: true}) }, more = () => { shake(); tell({do: 'find'}) }, enough = () => { shake(); forgetZero(); tell({do: 'enough'}) }
const halt = () => button('', 'Stop', () => { shake(40); tell({do: 'stop'}) })
const stop = (more = {}, text = 'Stop') => button('dark', text, () => { shake(40); hold(null); ask({do: 'stop'}).then(a => { if (!a) say('No answer. Pull the plug of the battery if you have to.'); else if (!a.ok) say(a.say) }) }, more)

// ------------------------------------------------------------------ the pages
const WEAK = ['battery_out', 'power_dip', 'servo_board_lost', 'brownout', 'crash', 'radio_off', 'storage', 'stop']
/** What to say here, unless something happened that one has to know first. */
const unless = (title, text) => WEAK.includes(S.why.code) ? {title: HAPPENED[S.why.code] || 'Something is wrong.', text: S.why.say} : {title, text}
const HAPPENED = {battery_out: 'No battery.', power_dip: 'It let go.', servo_board_lost: 'It let go.', sensor_lost: 'It let go.', brownout: 'It started again.', crash: 'It stumbled.', hot: 'A servo is hot.', fell: 'It fell.', no_sensor: 'No motion sensor.', stop: 'Stopped.', off: 'Stopped.', idle: 'It lay down.', battery_low: 'Empty.'}
const back = icon.bind(null, '<path d="M15 5l-7 7 7 7"/>')
const PAGES = {
  wait: () => ({title: 'One moment.', pic: true}),
  robot: () => ({title: 'Which robot?', text: 'Its file is called robot-NAME.json. itwalks writes it with every walk.', pic: h('div'), act: chooser('hot', 'Choose the file')}),
  board: () => {
    if (S.servos === 'pca9685') return {title: 'One servo board is missing.', text: 'There were two, and only one answers. Check the four small wires between them. It keeps looking.', pic: true, act: h('div', {className: 'quiet'}, button('', 'I took it off: find the wires again', anew))}
    const bus = lets()
    if (S.why.code === 'servo_board_lost') return {title: 'Pull the battery plug.', text: 'A wire of the servo board is loose, and the legs may still push. Then push all four in, at both ends. It keeps looking.', className: 'board', pic: h('div', {className: 'pins'}, ['3.3 V', 'GND', 'SDA', 'SCL'].map(x => h('b', {}, x)))}
    return {title: bus ? 'No servo answers.' : 'Where is the servo board?', text: bus ? 'Are they switched on, and is the adapter wired to the ESP32? It keeps looking.' : `Four small wires go to the ESP32. SDA and SCL to any two free pins, ${{'ESP32-S2': '33 and 35', 'ESP32-S3': '8 and 9', 'ESP32-C3': '8 and 9'}[line.about?.chip] || '21 and 22'} for instance. It keeps looking.`, className: 'board',
      pic: bus ? true : h('div', {className: 'pins'}, ['3.3 V', 'GND', 'SDA', 'SCL'].map(x => h('b', {}, x))), act: bus ? null : h('div', {className: 'quiet'}, button('', 'The servos hang on the ESP32 itself', () => tell({do: 'board', servos: 'pins'})))}
  },
  wires: () => ({...unless('Plug the servos in anywhere.', 'Robot on its stand, or your first leg clamped to a table. Battery on. Turn this picture until it lies like yours. Then hands away: one servo after the other jumps.'), pic: true, turns: true, act: [button('hot', 'Start', () => { shake(); tell({do: 'find'}) }), h('div', {className: 'quiet'}, button('', 'The horns are not on', () => tell({do: 'middle'})), button('', 'Try one servo', alone))],
    paint: () => { const c = whole(.96); return c && {pictures: [{cam: c.cam, floor: body.floor, things: dress(body.at(body.home), {plate: true})}], ink: c.front} }}),
  what: () => {
    const dots = body.parts.map((p, i) => button('dot', '', () => { shake(); at.part = i; show() }, {'aria-label': cap(p.name), style: stage ? 'visibility:hidden' : ''}))
    if (!stage) dots.forEach((d, i) => d.append(cap(body.parts[i].name)))
    const undo = button('', 'Undo', () => tell({do: 'undo'})), rest = h('div', {className: 'quiet', hidden: true}, button('', 'The rest is not built yet', enough))
    return {title: 'What moved?', text: `It swings again and again. Tap ${body.parts.every(p => /leg/.test(p.name)) ? 'the leg' : 'it'}.`, steps: [S.find.done, S.find.of, true], pic: dots, turns: true, act: [rest, h('div', {className: 'quiet'}, button('', 'Nothing', () => tell({do: 'nothing'}).then(a => { if (a) { at.empty = true; show() } })), button('', 'Two at once', () => tell({do: 'two'})), undo, halt())],
      news: () => { dots.forEach((d, i) => d.classList.toggle('full', body.parts[i].joints.every(found))); rest.hidden = !(at.empty && S.find.done) },
      paint() {
        const c = whole(.96, 36); if (!c) return
        return {pictures: [{cam: c.cam, floor: body.floor, things: dress(body.at(body.home), {found: true, glass: true})}], ink: c.front + spots(dots, body.parts, c.room, c.cam)}
      }}
  },
  which: i => {
    const part = body.parts[i], M = body.at(body.home), ways = part.joints.flatMap(j => [1, -1].map(way => ({j, way, box: null})))
    for (const w of ways) { const big = swing(w.j), q = body.bent(w.j, body.home[w.j] + w.way * big), N = body.at(q); w.path = Array.from({length: 13}, (_, k) => body.tip(part, body.at(body.bent(w.j, body.home[w.j] + w.way * big * k / 8)))); w.points = [...body.points(N, part.links)] }
    const points = [...body.points(M, part.links), ...ways.flatMap(w => [...w.points, ...w.path])], span = part.joints.length > 4 ? 'min-height:104px' : ''
    // left in the picture stands left, whichever way the robot lies
    const left = w => { const c = camera(points, {yaw: at.yaw, el: 24}, {x: 0, y: 0, w: 100, h: 100}), [a, b] = [c.to(w.path[0]), c.to(w.path[8])]; return b[0] - a[0] + .6 * (b[1] - a[1]) }
    for (let k = 0; k < ways.length; k += 2) if (left(ways[k]) > left(ways[k + 1])) [ways[k], ways[k + 1]] = [ways[k + 1], ways[k]]
    for (const w of ways) w.tile = button('tile', stage ? '' : h('span', {}, `${cap(robot.joints[w.j].says)}: ${w.way > 0 ? robot.joints[w.j].plus : robot.joints[w.j].minus}`), async () => {
      if (at.busy) return; at.busy = true; shake(30); w.tile.classList.add('picked')
      const a = await ask({do: 'moved', joint: w.j, way: w.way}); at.busy = false
      if (a?.ok) { at.empty = false; return }
      w.tile.classList.remove('picked')
      if (a?.code === 'joint_taken') { at.taken = {j: w.j, way: w.way}; show() } else say(a ? a.say : 'No answer. Tap it again.')
    }, {'aria-label': `${cap(robot.joints[w.j].says)}: ${w.way > 0 ? robot.joints[w.j].plus : robot.joints[w.j].minus}`, style: span})
    const tiles = h('div', {className: 'tiles in'}, ways.map(w => w.tile))
    return {title: 'Which one is it?', text: 'Look again: it goes out, waits, comes back.', steps: [S.find.done, S.find.of, true], more: [tiles], act: h('div', {className: 'quiet'}, body.parts.length > 1 && button('', 'Another leg', () => { at.part = null; show() }), button('', 'Undo', () => tell({do: 'undo'})), halt()),
      paint(t) {
        const all = tiles.getBoundingClientRect(), k = beat(t), pictures = []; let marks = ''
        for (const w of ways) {
          const r = w.tile.getBoundingClientRect(), y0 = Math.max(r.top, all.top), y1 = Math.min(r.bottom, all.bottom); if (y1 - y0 < 8) continue
          const cam = camera(points, {yaw: at.yaw, el: 24}, {x: r.left, y: r.top, w: r.width, h: r.height}, .84), go = body.home[w.j] + w.way * swing(w.j) * k
          cam.clip = {x: r.left, y: y0, w: r.width, h: y1 - y0}
          pictures.push({cam, shade: false, things: body.links.map((_, l) => ({link: l, m: null, tint: !part.links[l] ? [...CLAY, 1] : body.moves[w.j][l] ? HOT : [.72, .72, .71, .9], alpha: part.links[l] ? 1 : .3})), q: body.bent(w.j, go)})
          if (y1 - y0 > r.height - 4) marks += arrow(w.path.map(cam.to))
        }
        return {pictures, ink: marks}
      }}
  },
  taken: () => { const {j, way} = at.taken; return {title: 'This one again?', text: `You tapped the ${robot.joints[j].says} before. Is it the one that moves now?`, pic: true, turns: true,
    act: h('div', {className: 'row'}, button('hot', 'Yes', () => tell({do: 'moved', joint: j, way, instead: true}).then(() => { at.taken = null })), button('pale', 'No', () => { at.taken = null; at.part = null; show() })), paint: t => one(j, way * swing(j) * beat(t))} },
  two: () => fault('Two on one plug.'),
  missing: () => {
    const {left, of, done} = S.find, f = fault(!done ? 'Nothing moved.' : left.length > of / 2 ? `${done} of ${of} moved.` : left.length > 1 ? 'Some did not move.' : 'One did not move.', left)
    if (done && left.length > of / 2) f.text = 'Is that all there is yet? If not, push the other plugs in all the way, the brown or black wire at ground.'
    return f
  },
  again: () => ({title: 'Still there?', pic: true, act: button('hot', 'Again', () => tell({do: 'again'})), paint: () => { const c = whole(.94); return c && {pictures: [{cam: c.cam, floor: body.floor, things: dress(body.at(body.home), {found: true, plate: true})}]} }}),
  zero: () => ({...unless(S.built ? `${S.built.length} of ${robot.joints.length} found.` : `All ${robot.joints.length} found.`, trunk() ? 'Next: every leg as in the picture. They all jump, one after the other: hands away.' : 'Clamp it to a table as in the picture, the foot in the air. Next it jumps into this pose: hands away.'), pic: true, turns: true, act: [button('hot', 'Go on', () => { shake(); tell({do: 'zero'}) }), h('div', {className: 'quiet'}, S.built && button('', 'I built more', more), button('', 'Find the wires again', anew))],
    paint: () => { const c = whole(.96); return c && {pictures: [{cam: c.cam, floor: body.floor, things: dress(body.at(body.home), {plate: true, found: true})}]} }}),
  going: () => ({title: 'Hands away.', text: trunk() ? 'Every leg goes to its place.' : 'It goes to its place.', pic: true, act: stop(), paint: () => { const c = whole(.96); return c && {pictures: [{cam: c.cam, floor: body.floor, things: dress(body.at(now(body.home)), {plate: true})}]} }}),
  travel: () => {                                    // strong servos are sold with 180 and with 270 degrees, under one name
    const tiles = [1, 1.5].map(k => button('tile', stage ? '' : h('span', {}, k > 1 ? 'Far: about 60 degrees' : 'Less: about 40 degrees'), async () => { shake(30); if (k > 1 && !await tell({do: 'travel', deg: 270}) || k === 1 && !await tell({do: 'travel', deg: 180})) return; at.travel = 'back'; if (!await tell({do: 'show', deg: 0})) at.travel = 'open'; show() }, {'aria-label': k > 1 ? 'As far as this: a servo of 270 degrees' : 'Only so far: a servo of 180 degrees'}))
    const box = h('div', {className: 'tiles in', style: 'grid-auto-rows:minmax(112px,min(100%,300px));align-content:center'}, tiles)
    return {title: 'How far did it turn?', text: `Look at the ${robot.joints[wide()].says}${from(wide())}. Which picture is it? All servos have to be of one kind.`, more: [box], act: stop(),
      news() { if (at.travel === 'open') { at.travel = 'shows'; ask({do: 'show'}).then(a => { if (a?.ok) at.shows = a; else at.travel = 'known'; show() }) } },
      paint() {
        const a = at.shows; if (!a) return
        const p = body.parts[partOf(a.joint)], zero = body.home[a.joint], ways = [1, 1.5].map(k => body.at(body.bent(a.joint, zero + a.deg * k))), points = [body.at(body.home), ...ways].flatMap(M => body.points(M, p.links)), v = sight(a.joint)
        return {pictures: tiles.map((tile, i) => { const r = box4(tile.getBoundingClientRect()), cam = camera(points, v, r, .82); cam.clip = r; return {cam, shade: false, things: painted(ways[i], l => !p.links[l] ? [[...CLAY, 1], .3] : body.moves[a.joint][l] ? [HOT, 1] : [null, 1])} })}
      }}
  },
  leg: j => {
    const name = cap(robot.joints[j].says), way = turnsTo(j), list = order(), k = list.indexOf(j), out = h('output'), arrows = way.map(w => { const b = h('button', {type: 'button', 'aria-label': w.by > 0 ? robot.joints[j].plus : robot.joints[j].minus}, turnIcon(w)); repeat(b, () => ask({do: 'trim', joint: j, by: w.by * .5}).then(a => { if (a && !a.ok) say(a.say); return a?.ok })); return b })
    return {title: name, className: 'fit', text: `Seen${from(j)}. Press the arrows until yours stands like this.`, steps: [k, list.length, true], pic: true, act: [h('div', {className: 'trim'}, arrows[0], out, arrows[1]), button('hot', 'It fits', () => {
      shake(30); if (S.zero.tooth.includes(j) && !S.zero.short.includes(j)) say('Its horn sits a tooth off. Here that does no harm.')
      next(j) }), h('div', {className: 'quiet'}, button('', 'Back', () => { at.joint = list[k - 1]; show() }, {hidden: !k || at.stage !== 'fit'}), button('', 'Servos off', () => tell({do: 'off'})))],
      news: () => { out.textContent = `${Math.abs(S.zero.trim[j]).toFixed(1)}°` }, paint: () => zeroLook(j)}
  },
  same: () => ({title: 'Does yours do the same?', text: together(), pic: true, turns: true, act: [button('hot', 'Yes', () => { shake(30); at.stage = 'after'; dance(null); show() }), h('div', {className: 'quiet'}, button('', 'No, one goes another way', () => { at.stage = 'odd:0'; show() }), halt())],
    news: () => dance(rounds()), paint: () => dancing(rounds()[at.beat || 0])}),
  odd: k => {                                        // one kind of joint after the other. Who goes against the others had his arrow tapped wrongly
    const all = rounds(), now_ = all[k], on = () => { shake(30); at.stage = k + 1 < all.length ? 'odd:' + (k + 1) : 'after'; if (at.stage === 'after') dance(null); show() }, wrong = async j => { shake(30); if (await tell({do: 'flip', joint: j})) say(`Put right: the ${robot.joints[j].says}. Look again.`) }
    if (now_.length === 1) return {title: cap(robot.joints[now_[0]].says), text: 'Does it swing as in the picture?', className: 'fit', steps: [k, all.length, true], pic: true, turns: true, act: [button('hot', 'Yes', on), h('div', {className: 'quiet'}, button('', 'No, the other way', () => wrong(now_[0])), halt())], news: () => dance([now_]), paint: () => dancing(now_)}
    const dots = now_.map(j => button('dot', '', () => wrong(j), {'aria-label': cap(robot.joints[j].says), style: stage ? 'visibility:hidden' : ''}))
    if (!stage) dots.forEach((d, i) => d.append(cap(robot.joints[now_[i]].says)))
    return {title: 'Which one goes the other way?', text: 'Tap it. It is put right at once.', steps: [k, all.length, true], pic: dots, turns: true, act: [button('hot', 'None, all the same', on), h('div', {className: 'quiet'}, button('', 'Something else moves', async () => { await ask({do: 'off'}); anew() }), halt())],
      news: () => dance([now_]), paint() { const p = dancing(now_); if (p) p.ink += spots(dots, now_.map(j => body.parts[partOf(j)]), p.room, p.pictures[0].cam); return p }}
  },
  tooth: j => ({title: 'One tooth off.', text: `The horn of the ${robot.joints[j].says}, the piece on its shaft, sits a tooth too far. So the servo comes to its end too early.`, pic: true, act: [button('hot', 'Put it right', async () => { shake(30); if (await tell({do: 'tooth', joint: j})) { at.horn = true; at.joint = j; show() } }), h('div', {className: 'quiet'}, button('', 'Leave it so', () => { at.so.add(j); show() }), halt())], paint: () => zeroLook(j)}),
  horn: j => ({title: 'Horn off, horn on.', text: `The leg has turned by a tooth. ${cap(robot.joints[j].says)}: screw out, pull the horn off. Push it on again so that the leg stands as here. Screw in.`, pic: true, act: button('hot', 'Done', () => { at.horn = false; show() }), paint: () => zeroLook(j)}),
  middle: () => ({title: 'All in the middle.', text: robot?.servo?.jig ? 'Now the horns go on, each with its cap of the jig.' : 'Now put the horns on, so that every leg stands as here.', pic: true, turns: true, act: button('hot', 'Done', () => tell({do: 'off'})), paint: () => { const c = body && whole(.96); return c && {pictures: [{cam: c.cam, floor: body.floor, things: dress(body.at(body.home), {plate: true})}], ink: c.front} }}),
  ready: () => {
    const why = S.why.say, first = !memory.get('stood.' + robot.body, false)
    return {title: HAPPENED[S.why.code] || 'Ready.', text: why ? why : !S.can.lie ? 'Hold it by its body until it stands.' : first ? 'The first time, leave it on its stand. Does it walk well in the air? Then onto the floor.' : 'It gets up slowly.', pic: true, turns: true,
      act: button('hot', 'Stand', () => { shake(30); tell({do: 'stand'}) }), paint: () => standing(S.can.lie ? body.joints.map(j => j.rest) : body.joints.map(j => j.stand))}
  },
  // one leg on a table, or whatever there is by now: it walks in the air and holds still, and never stands up
  part: () => {
    const c = S.why.code, odd = S.why.say && !['stop', 'off'].includes(c)
    return {title: odd ? c === 'idle' ? 'It let go.' : HAPPENED[c] || 'Something is wrong.' : 'Let it walk.', text: odd ? S.why.say : trunk() ? 'On its stand, the legs in the air. Then hands away.' : 'Clamp it to a table, the foot in the air. Then hands away.', steps: [S.built.length, robot.joints.length], pic: true, turns: true,
      act: [h('div', {className: 'row'}, button('hot', 'Walk', () => { shake(30); tell({do: 'step'}) }), button('pale', 'Hold still', () => { shake(30); tell({do: 'hold'}) })), h('div', {className: 'quiet'}, button('', 'I built more', more))], paint: () => piece(body.joints.map(j => j.stand))}
  },
  stepping: () => ({title: 'It walks.', text: 'Slowly at first, then at full speed. After 3\u00a0minutes it lets go.', steps: [S.built.length, robot.joints.length], pic: true, turns: true, act: [h('div', {className: 'row'}, button('pale', 'Hold still', () => { shake(30); tell({do: 'hold'}) }), stop({}, 'Let go')), h('div', {className: 'quiet'})], paint: () => piece(now(body.joints.map(j => j.stand)))}),
  holding: () => {
    const clock = h('output', {className: 'clock', 'aria-label': 'It holds for'})
    return {title: 'It holds.', text: 'Push a kitchen scale up against the foot, or hang a load on it. After 30\u00a0minutes it lets go.', steps: [S.built.length, robot.joints.length], pic: true, turns: true, act: [stop({}, 'Let go'), h('div', {className: 'quiet'}, button('', 'Walk', () => { shake(30); tell({do: 'step'}) }), clock)],
      news: () => { const t = S.air?.for || 0; clock.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }, paint: () => piece(now(body.joints.map(j => j.stand)))}
  },
  // one servo alone, before anybody builds or buys the rest: how far does it turn, what does it lift?
  try: () => {
    const all = line.about?.servos?.plugs || [], keys = all.map(p => button('', String(p), () => { shake(); tell({do: 'try', plug: p}) }, {disabled: !!at.setup?.plug.includes(p), 'aria-label': 'Plug ' + p})), halt_ = stop(), why = () => WEAK.includes(S.why.code) && S.why.code !== 'stop' && S.why.say !== at.old      // not what happened before somebody came here
    const pic = stick()
    return {title: 'Try a servo.', className: 'tries', pic, flat: true, act: [h('div', {className: 'plugs'}, keys), h('div', {className: 'row'}, halt_, button('pale', 'Done', () => { at.try = 'ends'; if (S.state === 'trying') ask({do: 'off'}); show() }))], text: ' ',
      news() { const on = S.try?.plug; if (S.try) at.old = null; halt_.disabled = on === undefined; keys.forEach((k, i) => k.classList.toggle('on', all[i] === on)); document.querySelector('.say p').textContent = why() ? S.why.say : on === undefined ? 'One servo, a stick on its horn. Hands away, then tap the number of its plug.' : 'Measure how far the end of the stick moves. Not at all? Brown or black wire to ground, battery on.' },
      paint(t) { const k = S.try ? beat(t) : 0; for (const [g, deg] of [[pic.querySelector('.is'), 30], [pic.querySelector('.far'), 45]]) g.setAttribute('transform', `rotate(${-deg * k})`) }}
  },
  rising: () => ({title: S.can?.lie === false ? 'Hold it.' : 'Hands away.', text: S.why.say || 'It gets up.', pic: true, act: stop(), paint: () => standing(now(body.joints.map(j => j.rest)))}),
  resting: () => ({title: S.can?.lie === false ? 'Hold it.' : 'It lies down.', text: S.why.say || null, pic: true, act: stop(), paint: () => standing(now(body.joints.map(j => j.stand)))}),
  low: () => ({title: 'Empty.', text: S.why.say, pic: true, paint: () => standing(body.joints.map(j => j.rest))}),
  drive: () => {
    memory.set('stood.' + robot.body, true)
    const knob = h('div', {className: 'knob'}), stick = h('div', {className: 'stick', role: 'application', 'aria-label': 'Drive. Arrow keys work too.', tabindex: '0'}, icon('<path d="M9.500 3.600L12 1.800l2.500 1.800" class="u"/><path d="M9.500 20.400l2.500 1.800 2.500-1.800" class="d"/><path d="M3.600 9.500L1.800 12l1.800 2.500M20.400 9.500l1.800 2.500-1.800 2.500" class="t"/>'), knob), can = S.can || {}
    const svg = stick.querySelector('svg'); svg.style.strokeWidth = .7; if (!can.back) svg.querySelector('.d').remove(); if (!can.turn) svg.querySelector('.t').remove()
    const move = e => { const r = stick.getBoundingClientRect(), k = r.width * .31; let x = (e.clientX - r.left - r.width / 2) / k, y = (e.clientY - r.top - r.height / 2) / k; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l } if (!can.back) y = Math.min(y, 0); if (!can.turn) x = 0; knob.style.transform = `translate(${x * k}px,${y * k}px)`; drive({forward: -y, turn: -x}) }
    const free = () => { stick.classList.remove('held'); knob.style.transform = '' }
    stick.onpointerdown = e => { e.preventDefault(); stick.setPointerCapture(e.pointerId); stick.classList.add('held'); hold(free); move(e) }
    stick.onpointermove = e => { if (stick.classList.contains('held')) move(e) }
    stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = () => { if (stick.classList.contains('held')) hold(null) }
    const side = (way, path) => { const b = h('button', {type: 'button', 'aria-label': way > 0 ? 'Step left' : 'Step right'}, icon(path)); b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); shake(); hold(() => {}); drive({side: way}) }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => hold(null); return b }
    return {className: 'drive', pic: true, turns: true, more: [button('pale lie', S.can.lie ? 'Lie down' : 'Let go', () => { shake(); hold(null); tell({do: 'rest'}) }), h('div', {className: 'pad in'}, can.side ? side(1, '<path d="M20 12H5M11 5.500L4.500 12l6.500 6.500"/>') : h('i'), stick, can.side ? side(-1, '<path d="M4 12h15M13 5.500l6.500 6.500-6.500 6.500"/>') : h('i'))],
      act: h('div', {className: 'row'}, stop({style: 'flex-grow:2'}), button('pale', 'Servos off', () => { shake(40); hold(null); tell({do: 'off'}) }, {style: 'flex-basis:20px;font-size:18px'})), paint: () => standing(now(body.joints.map(j => j.stand)), true)}
  },
}
const fault = (title, left) => ({title, text: S.find.say, pic: true, turns: true, act: [button('hot', 'Again', () => { shake(); tell({do: 'again'}) }), left && S.find.done > 0 && button('pale long', 'The rest is not built yet', enough), h('div', {className: 'quiet'}, button('', 'Undo', () => tell({do: 'undo'})), button('', 'Stop', () => ask({do: 'stop'})))],
  paint: () => { const c = whole(.94); return c && {pictures: [{cam: c.cam, floor: body.floor, things: left && left.length > S.find.of / 2 && S.find.done ? painted(body.at(body.home), l => there(l, found) ? [null, 1] : GHOST) : left && left.length < S.find.of ? painted(body.at(body.home), l => [own(l) >= 0 && left.includes(own(l)) ? HOT : null, 1], true) : dress(body.at(body.home), {found: true, plate: true})}]} }})
function next(j) { at.done.add(j); if (at.stage === 'fit') memory.set('zero.' + robot.body, [...at.done]); else at.so.add(j); const list = order(), k = list.indexOf(j); at.joint = at.stage === 'fit' ? list[k + 1] ?? null : null; if (at.joint === null && at.stage === 'fit') at.stage = 'same'; show() }

// ------------------------------------------------------------------ all of them together: does the real one do what the picture does?
/** The first joint of every leg, then the second of every leg, and so on. */
const rounds = () => Array.from({length: Math.max(...body.parts.map(p => p.joints.length))}, (_, k) => body.parts.filter(p => k < p.joints.length && exists(p.joints[k])).map(p => p.joints[k])).filter(r => r.length)
const together = () => rounds().every(r => r.length === 1) ? 'One joint after the other swings.' : body.parts.every(p => /leg/.test(p.name)) ? 'All feet swing the same way, together.' : 'All of it swings the same way, together.'
/** How far each joint goes, so that all feet go the same way. A little: nobody has said yet whether its servo turns 180 or 270 degrees. */
function sway(joints) {
  const M = body.at(body.home), foot = (j, d) => { const p = body.parts[partOf(j)], a = body.sole(p, M), b = body.sole(p, body.at(body.bent(j, body.home[j] + d))); return b.map((v, k) => v - a[k]) }
  const first = foot(joints[0], 5), f = body.front, axes = [[Math.cos(f), Math.sin(f), 0], [-Math.sin(f), Math.cos(f), 0], [0, 0, 1]], along = (v, a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2]
  const total = axes.map(a => joints.reduce((s, j) => s + Math.abs(along(foot(j, 5), a)), 0)), axis = axes[total.indexOf(Math.max(...total))], out = body.home.map(() => 0)
  for (const j of joints) { const a = robot.joints[j], room = Math.min(a.high - a.zero, a.zero - a.low) / 1.5; out[j] = Math.round(Math.max(3, Math.min(14, 14 / (a.ratio || 1), room)) * (along(foot(j, 5), axis) < 0 ? -1 : 1) * 10) / 10 }
  return out
}
let turn = 0, dances = null
/** Swings these joints to both sides, round after round, until the page changes. */
async function dance(what) {
  if (!what) { turn++; dances = null; return ask({do: 'show', deg: body.home.map(() => 0)}) }
  if (dances === shown) return
  dances = shown
  const me = ++turn, on = () => me === turn && S?.state === 'zero' && shown === dances
  while (on()) for (const [i, joints] of what.entries()) {
    const by = sway(joints), far = Math.max(...by.map(Math.abs)); at.beat = i
    for (const [way, wide] of [[1, 1], [-1, 2], [0, 1]]) { if (!on()) { if (me === turn) dances = null; return } await ask({do: 'show', deg: by.map(v => v * way)}); await sleep(far * wide * 25 + (way ? 350 : 700)) }
  }
  if (me === turn) dances = null
}
const sleep = ms => new Promise(ok => setTimeout(ok, ms))
function dancing(joints) { const c = whole(.96, 36); return c && {pictures: [{cam: c.cam, floor: body.floor, things: painted(body.at(now(body.home)), l => [joints.some(j => body.moves[j][l]) ? HOT : null, 1], true)}], ink: c.front, room: c.room} }
/** The joint that shows best how far the servos turn: the same one that the board takes. */
const wide = () => { const room = j => Math.max(robot.joints[j].high - robot.joints[j].zero, robot.joints[j].zero - robot.joints[j].low); return robot.joints.reduce((b, _, j) => asked(j) && (b < 0 || room(j) > room(b) + .5) ? j : b, -1) }
/** A button that goes on as long as a finger is on it, but never faster than the board answers. */
function repeat(b, act) {
  let down = 0, busy = false
  const go = async first => { const mine = down; if (busy) return; busy = true; const ok = await act(); busy = false; if (ok && down === mine && down) setTimeout(() => down === mine && down && go(), first ? 380 : 90) }
  b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); down = performance.now() || 1; shake(8); go(true) }
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { down = 0 }
  b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act() } }
}
/** Which plugs there are, and on which of them the robot hangs. */
async function plugs() { line.about = await ask({do: 'hello'}) || line.about; at.setup = (await ask({do: 'setup'}))?.setup || at.setup }
/** The page for one servo. */
async function alone() {
  at.old = S?.why.say; await ask({do: 'off'}); await plugs()
  if (!line.about?.servos?.plugs.length) { if (!await tell({do: 'board'})) return; await plugs() }
  at.try = 'on'; show()
}
function chooser(kind, text) {
  const f = h('input', {type: 'file', accept: '.json,application/json', hidden: true}), b = button(kind, text, () => f.click())
  f.onchange = async () => { const x = f.files[0]; f.value = ''; if (!x) return; b.disabled = true; try { const t = await x.text(); if (!JSON.parse(t).itwalks) throw 0; const a = await (await fetch('robot.json', {method: 'PUT', body: t})).json(); if (a.ok) { $('more').close?.(); say(`This is ${a.robot} now.`) } else say(a.say) } catch { say('This is no robot file.') } b.disabled = false }
  return [b, f]
}

// ------------------------------------------------------------------ drive
let held = null, beatIt = 0
/** A finger goes down (free: what to do when it is up again), or up: null. */
function hold(free) { const was = held; held = null; clearInterval(beatIt); if (was) { was.free(); if (was.sent) ask({do: 'stop'}) } if (free) { held = {free, stops: S.stops, want: null, sent: false}; beatIt = setInterval(push, 120) } }
function drive(want) { if (!held) return; held.want = want; if (!held.sent) push() }
async function push() {
  const me = held; if (!me?.want || me.busy) return
  const {forward = 0, side = 0, turn = 0} = me.want, l = Math.hypot(forward, side, turn), k = l < .16 ? 0 : S.can?.speed ? 1 : 1 / l, f = x => Math.round(x * k * 100) / 100
  if (!k && !me.sent) return
  me.sent = me.busy = true
  const a = await ask({do: 'drive', forward: f(forward), side: f(side), turn: f(turn), stops: me.stops}); me.busy = false
  if (a && !a.ok && held === me) { held.sent = false; hold(null); if (a.code !== 'stopped') say(a.say) }
}
const KEYS = {ArrowUp: ['forward', 1], ArrowDown: ['forward', -1], ArrowLeft: ['turn', 1], ArrowRight: ['turn', -1], w: ['forward', 1], s: ['forward', -1], a: ['turn', 1], d: ['turn', -1], q: ['side', 1], e: ['side', -1]}, keys = new Set()
const byKeys = () => { const want = {}; for (const k of keys) { const [a, v] = KEYS[k]; want[a] = (want[a] || 0) + v } if (!S?.can?.back) want.forward = Math.max(0, want.forward || 0); return want }
addEventListener('keydown', e => { if (shown !== 'drive' || $('more').open) return; if (e.key === ' ' || e.key === 'Escape') { e.preventDefault(); hold(null); ask({do: 'stop'}) } else if (KEYS[e.key] && !e.repeat && !e.metaKey && !e.ctrlKey) { e.preventDefault(); keys.add(e.key); if (!held) hold(() => keys.clear()); drive(byKeys()) } })
addEventListener('keyup', e => { if (keys.delete(e.key)) keys.size ? drive(byKeys()) : hold(null) })
addEventListener('blur', () => hold(null)); document.addEventListener('visibilitychange', () => { if (document.hidden) hold(null); else stir() })
let pad = null
function gamepad() {                                  // where the browser gives one to a page like this
  const g = [...(navigator.getGamepads?.() || [])].find(Boolean); if (!g || !S) return
  const press = i => { const on = !!g.buttons[i]?.pressed, was = pad?.[i]; (pad ||= {})[i] = on; return on && !was }, dead = v => Math.abs(v) < .18 ? 0 : v
  if (press(1)) { hold(null); ask({do: 'stop'}) }
  if (press(0) && shown === 'ready') tell({do: 'stand'})
  if (shown !== 'drive') return
  const want = {forward: -dead(g.axes[1] || 0), turn: -dead(g.axes[0] || 0), side: S.can.side ? -dead(g.axes[2] || 0) : 0}, on = want.forward || want.turn || want.side
  if (on) { if (!held) { hold(() => {}); held.pad = true } if (held.pad) drive(want) } else if (held?.pad) hold(null)
}

// ------------------------------------------------------------------ the picture
const CLAY = [.875, .875, .862], HOT = [1, .463, .165, 1], GHOST = [[.72, .73, .74, 1], .16]
let ink = ''
const box4 = r => ({x: r.left, y: r.top, w: r.width, h: r.height})
const own = l => { for (let i = l; i >= 0; i = body.links[i].on) { const t = body.links[i].turns.find(t => t.joint !== undefined); if (t) return t.joint } return -1 }
/** How far a joint swings in the pictures: a little further than the real one, or one would not see it on so small a picture. */
const swing = j => clamp(1.7 * (S.find?.turn || 12) / (robot.joints[j].ratio || 1), 8, 24)
/** 0..1: how far out the servo is just now, in time with the real one. */
function beat(t) {
  const p = pose, turn = S.try?.deg || S.find?.turn || 12
  if (p?.swing !== undefined && t - p.at < 400) { const w = p.was, k = w?.swing === undefined ? 1 : clamp((t - p.at) / Math.max(p.at - w.at, 30), 0, 1); return clamp((w?.swing === undefined ? p.swing : w.swing + (p.swing - w.swing) * k) / turn, 0, 1) }
  const s = t % 2600, e = x => x * x * (3 - 2 * x); return s < 500 ? e(s / 500) : s < 900 ? 1 : s < 1400 ? e((1400 - s) / 500) : 0
}
/** The angles that the servos are told just now. Those that are loose: as in `otherwise`. */
function now(otherwise) { const p = pose, t = performance.now(); if (!p?.deg || p.deg.length !== otherwise.length) return otherwise; const w = p.was, k = w?.deg ? clamp((t - p.at) / Math.max(p.at - w.at, 30), 0, 1) : 1; return p.deg.map((v, j) => v === null ? otherwise[j] : w?.deg?.[j] == null ? v : w.deg[j] + (v - w.deg[j]) * k) }
/** What is not built yet is a ghost, whatever the page wants to paint. */
const painted = (M, how, plate) => { const ghosts = S.built && !S.find; return [...body.links.map((_, l) => { const [tint, alpha] = ghosts && !there(l) ? GHOST : how(l); return {link: l, m: M[l], tint, alpha} }), ...plate && trunk() ? [{link: body.plate, m: UNIT}] : []] }
const UNIT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
/** found: what it does not know yet is of clay, and gets its colours when it is found. */
function dress(M, {found: by, plate, glass} = {}) {
  const t = performance.now(), all = !by || !S.find
  return painted(M, l => {
    const j = own(l), known = all || (j < 0 ? !S.find.left.length : found(j)), old = at.warm.get(l) ?? (known ? 1 : 0), to = known ? 1 : 0, dt = Math.min(.05, (t - (at.t || t)) / 1000), v = calm.matches ? to : old + clamp(to - old, -dt * 1.8, dt * 1.8); at.warm.set(l, v); if (v !== to) stir()
    return [v < 1 ? [...glass ? j < 0 ? [.5, .51, .53] : [.7, .71, .72] : CLAY, 1 - v] : null, glass && j < 0 ? .3 + .7 * v : 1]
  }, plate)
}
/** The whole robot in the room of the page, and an arrow on the floor at its front. */
function whole(fill, el = 28) {
  const room = box4(screen.room.getBoundingClientRect()); if (room.w < 20 || room.h < 20) return null
  const f = [Math.cos(body.front), Math.sin(body.front)], c = [0, 1].map(k => (body.lo[k] + body.hi[k]) / 2); let reach = 0
  for (const x of [body.lo[0], body.hi[0]]) for (const y of [body.lo[1], body.hi[1]]) reach = Math.max(reach, (x - c[0]) * f[0] + (y - c[1]) * f[1])
  const s = body.size, on = (a, b) => [c[0] + f[0] * a - f[1] * b, c[1] + f[1] * a + f[0] * b, body.floor], a = reach + s * .05, shape = [on(a, s * .03), on(a + s * .09, s * .03), on(a + s * .09, s * .075), on(a + s * .19, 0), on(a + s * .09, -s * .075), on(a + s * .09, -s * .03), on(a, -s * .03)], tip = on(a + s * .22, 0)
  const cam = camera([...body.seen.flat(), ...shape, tip, on(-reach, 0)], {yaw: at.yaw, el}, {x: room.x + 10, y: room.y + 4, w: room.w - 20, h: room.h - 18}, fill), p = shape.map(cam.to), q = cam.to(tip)
  return {cam, room, front: `<path d="M${p.map(v => v.map(x => x.toFixed(1)).join()).join('L')}Z" fill="#ff762a"/><text x="${clamp(q[0], room.x + 32, room.x + room.w - 32).toFixed(1)}" y="${Math.min(q[1] + (Math.abs(q[0] - room.x - room.w / 2) > room.w / 2 - 32 ? 26 : 6), room.y + room.h - 5).toFixed(1)}" text-anchor="middle" font-size="17" font-weight="700" fill="#15171a">front</text>`}
}
/** Puts a button on the foot of each leg. Where two feet are close to each other in the picture, the buttons move apart. -> their stalks */
function spots(dots, parts, room, cam) {
  const M = body.at(body.home), on = parts.map(p => { const a = body.joint(p.joints[0], M).at, b = body.sole(p, M); return cam.to([0, 1, 2].map(k => a[k] * .12 + b[k] * .88)) }), feet = on.map(s => s.slice()); let marks = ''
  for (let n = 0; n < 14; n++) for (let i = 0; i < on.length; i++) for (let k = 0; k < i; k++) { const d = [on[i][0] - on[k][0], on[i][1] - on[k][1]], l = Math.hypot(...d) || 1, miss = (70 - l) / 2; if (miss > 0) for (const x of [0, 1]) { on[i][x] += d[x] / l * miss; on[k][x] -= d[x] / l * miss } }
  dots.forEach((d, i) => { d.style.visibility = 'visible'; d.style.transform = `translate(${(on[i][0] - room.x).toFixed(1)}px,${(on[i][1] - room.y).toFixed(1)}px)`; const v = [on[i][0] - feet[i][0], on[i][1] - feet[i][1]], l = Math.hypot(...v); if (l > 27) marks += `<path d="M${feet[i].map(x => x.toFixed(1))}l${v.map(x => (x * (l - 24) / l).toFixed(1))}" stroke="#ff762a" stroke-width="4" stroke-linecap="round"/>` })
  return marks
}
function one(j, by) { const c = whole(.94); return c && {pictures: [{cam: c.cam, floor: body.floor, things: painted(body.at(body.bent(j, body.home[j] + by)), l => [body.moves[j][l] ? HOT : [...CLAY, 1], 1], true)}], ink: c.front} }
/** What there is of a robot that is not whole, large and in the air; the rest around it is a ghost. */
function piece(q) {
  const room = box4(screen.room.getBoundingClientRect()); if (room.w < 20 || room.h < 20) return null
  const cam = camera(body.points(body.at(body.joints.map(j => j.stand)), body.links.map((_, l) => there(l))), {yaw: at.yaw, el: 16}, {x: room.x + 24, y: room.y, w: room.w - 48, h: room.h}, .84, 6)
  return {pictures: [{cam, floor: body.floor, things: painted(body.at(q), () => [null, 1], true)}]}
}
/** A servo from above with a stick of 15 cm, and how far its end comes: for 30 degrees, and for a servo that goes half as far again. */
function stick() {
  const R = 232, P = (deg, r = R) => [r * Math.cos(deg * RAD), -r * Math.sin(deg * RAD)].map(v => v.toFixed(1)).join(' '), rod = c => `<g class="${c}"><path d="M0 0H${R}"/><circle r="17"/><circle r="3.500"/></g>`, tick = (deg, a, b) => `<path d="M${P(deg, R - 8)}L${P(deg, R + 8)}"/><text transform="translate(${P(deg, R + 16)})"><tspan y="-9">${a}</tspan><tspan class="of" x="0" y="12">${b}</tspan></text>`
  const e = h('div', {className: 'stick15'}); e.innerHTML = `<svg viewBox="-46 -216 372 274" role="img" aria-label="On a stick of 15 cm the end moves 8 cm if the servo turns 180 degrees, and 11.5 cm if it turns 270"><rect x="-26" y="-24" width="52" height="76" rx="7"/><path class="way" d="M${P(0)}A${R} ${R} 0 0 0 ${P(45)}"/>${rod('far')}${rod('is')}<g class="ticks">${tick(30, '8 cm', '180° servo')}${tick(45, '11.5 cm', '270° servo')}</g><text class="long" x="${R / 2 + 8}" y="34">15 cm</text></svg>`
  return e
}
/** On its feet, whatever the joints do; with drive: the floor goes by. */
const way = {x: 0, y: 0, a: 0, t: 0}
function standing(q, drives) {
  const room = box4(screen.room.getBoundingClientRect()); if (room.w < 20 || room.h < 20) return null
  const M = body.at(q), low = Math.min(...body.parts.map(p => body.tip(p, M)[2])), full = body.at(body.joints.map(j => j.stand)), z = Math.min(...body.parts.map(p => body.tip(p, full)[2])), lift = z - Math.min(low, ...drives ? [] : body.points(M, body.links.map((_, l) => own(l) < 0)).map(p => p[2] - .002)); for (const m of M) m[14] += lift
  body.stands ||= body.points(full); const t = performance.now(), dt = Math.min(.1, (t - way.t) / 1000); way.t = t
  if (drives && S.stick) { const [f, s, r] = S.stick, v = .5 * body.size * dt, x = body.front + way.a; way.x += v * (f * Math.cos(x) - s * Math.sin(x)); way.y += v * (f * Math.sin(x) + s * Math.cos(x)); way.a += .8 * r * dt }
  if (drives && at.behind === undefined) at.behind = body.front / RAD + 180 + 24
  return {pictures: [{cam: camera(body.stands, {yaw: drives ? at.behind : at.yaw, el: drives ? 30 : 20}, {x: room.x + 12, y: room.y + 8, w: room.w - 24, h: room.h - 16}, .9), floor: z - .001, go: drives ? [way.x, way.y, way.a, body.size * .13] : undefined, things: painted(M, () => [null, 1])}]}
}
/** From where one sees best how a joint turns: along its axis, from outside. */
function sight(j) {
  const M = body.at(body.home), {axis} = body.joint(j, M), f = body.front, ahead = axis[0] * Math.cos(f) + axis[1] * Math.sin(f), p = body.parts[partOf(j)], tip = body.tip(p, M), c = [0, 1].map(k => (body.lo[k] + body.hi[k]) / 2), x = (tip[0] - c[0]) * Math.cos(f) + (tip[1] - c[1]) * Math.sin(f), y = -(tip[0] - c[0]) * Math.sin(f) + (tip[1] - c[1]) * Math.cos(f)
  return Math.abs(axis[2]) > .7 ? {yaw: f / RAD + 180, el: 86} : Math.abs(ahead) > .7 ? {yaw: f / RAD + (x < -.01 ? 180 : 0), el: 5} : {yaw: f / RAD + (y < 0 ? -90 : 90), el: 5}
}
/** The same in words. */
const from = j => { const v = sight(j), a = Math.round((v.yaw - body.front / RAD) / 90); return v.el > 20 ? ' from above' : a === 0 ? ' from the front' : Math.abs(a) === 2 ? ' from behind' : a > 0 ? ' from its left side' : ' from its right side' }
/** Does the foot swing about this joint, as seen from where one looks, or does it only turn on the spot? */
const swings = (j, v) => { const p = body.parts[partOf(j)], M = body.at(body.home), a = body.joint(j, M), s = body.sole(p, M), d = s.map((x, k) => x - a.at[k]), n = d.reduce((t, x, k) => t + x * a.axis[k], 0); return Math.hypot(...d.map((x, k) => x - n * a.axis[k])) > .34 * p.long }
/** The two buttons of the zero: which way the foot goes in the picture, the one to the left first. */
function turnsTo(j) {
  const v = sight(j), p = body.parts[partOf(j)], c = camera(body.seen.flat(), v, {x: 0, y: 0, w: 100, h: 100}), foot = q => c.to(body.sole(p, body.at(q))), a = foot(body.home)
  if (!swings(j)) { const w = Math.sign(body.joint(j, body.at(body.home)).axis.reduce((t, x, k) => t + x * c.back[k], 0)) || 1; return [{by: w, round: 1}, {by: -w, round: -1}] }
  const w = [.5, -.5].map(k => { const b = foot(body.bent(j, body.home[j] + 16 * k)); return {by: k * 2, dx: b[0] - a[0], dy: b[1] - a[1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD} })
  return w.sort((a, b) => Math.abs(a.dx) > .4 * Math.abs(a.dy) ? a.dx - b.dx : b.dy - a.dy)
}
const turnIcon = w => icon(w.round ? `<g transform="scale(${w.round} 1)" transform-origin="12 12"><path d="M4.500 12a7.500 7.500 0 1 0 3-6M8.500 2.200L7 6.300l4 1.400"/></g>` : `<g transform="rotate(${w.angle.toFixed(0)} 12 12)"><path d="M4 12h15M13 5.500l6.500 6.500-6.500 6.500"/></g>`)
/** One leg as it should stand, large, with a line along it and one straight down. */
function zeroLook(j) {
  const room = box4(screen.room.getBoundingClientRect()); if (room.w < 20 || room.h < 20) return null
  const p = body.parts[partOf(j)], M = body.at(body.home), v = sight(j), k = p.joints.indexOf(j), foot = body.sole(p, M), at3 = [...p.joints.map(n => body.joint(n, M).at), foot]
  const cam = camera([...body.points(M, p.links), ...at3], v, {x: room.x + 30, y: room.y + 14, w: room.w - 60, h: room.h - 28}, .92, 16), flat = (a, b) => { const d = [0, 1, 2].map(n => b[n] - a[n]); return [d[0] * cam.right[0] + d[1] * cam.right[1] + d[2] * cam.right[2], d[0] * cam.up[0] + d[1] * cam.up[1] + d[2] * cam.up[2]] }
  cam.clip = {x: 0, y: room.y, w: innerWidth, h: innerHeight - room.y}
  const picture = {cam, things: painted(M, l => p.links[l] ? [null, 1] : [[...CLAY, own(l) < 0 ? .55 : 1], own(l) < 0 ? .5 : .16])}, dash = (a, b) => `<path d="M${a.map(x => x.toFixed(1))}L${b.map(x => x.toFixed(1))}" stroke="#15171a" stroke-width="2.500" stroke-dasharray="2 8" stroke-linecap="round"/>`
  if (!swings(j)) {                                  // it turns on the spot: the foot points straight ahead, or its sole lies level
    const F = cam.to(foot), up = v.el > 20, l = (up ? room.h : room.w) * .46
    return {pictures: [picture], ink: up ? dash([F[0], F[1] - l], [F[0], F[1] + l]) : dash([F[0] - l, F[1]], [F[0] + l, F[1]])}
  }
  // from this joint to the next one that lies apart from it in the picture; seen from the front or from above: the whole leg
  let a = k; while (a + 2 < at3.length && Math.hypot(...flat(at3[a], at3[a + 1])) < .22 * p.long) a++
  const side = v.el < 20 && Math.abs(Math.sin((v.yaw * RAD - body.front))) > .7, b = side ? a + 1 : at3.length - 1, A = cam.to(at3[a]), d = flat(at3[a], at3[b]), l = Math.hypot(...d) || 1, long = l * cam.S / cam.D, u = [d[0] / l, -d[1] / l]
  const down = v.el > 20 ? [Math.sign(u[0]) || 1, 0] : [0, 1], far = long + 16, deg = Math.acos(clamp(u[0] * down[0] + u[1] * down[1], -1, 1)) / RAD, r = Math.min(64, long * .55), P = (q, n) => [A[0] + q[0] * n, A[1] + q[1] * n], at2 = (q, n) => P(q, n).map(x => x.toFixed(1)).join(' ')
  let marks = dash(P(down, -22), P(down, Math.min(far, down[1] ? room.y + room.h - A[1] : 1e4))) + `<path d="M${at2(u, -22)}L${at2(u, far)}" stroke="#fff" stroke-width="8" stroke-linecap="round"/><path d="M${at2(u, -22)}L${at2(u, far)}" stroke="#ff762a" stroke-width="5" stroke-linecap="round"/>`
  if (deg > 4) { const m = [u[0] + down[0], u[1] + down[1]], n = Math.hypot(...m) || 1; marks += `<path d="M${at2(down, r)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${down[0] * u[1] - down[1] * u[0] > 0 ? 1 : 0} ${at2(u, r)}" fill="none" stroke="#15171a" stroke-width="2.500"/>` + label([A[0] + m[0] / n * (r + 26), A[1] + m[1] / n * (r + 26) + 6], `${Math.round(deg)}°`) }
  return {pictures: [picture], ink: marks + `<circle cx="${A[0].toFixed(1)}" cy="${A[1].toFixed(1)}" r="9" fill="#fff" stroke="#ff762a" stroke-width="5"/>`}
}
const label = ([x, y], text) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="20" font-weight="700" fill="#15171a" stroke="#f4f4f2" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${text}</text>`
/** Along the way of the foot, with a head at its end. */
function arrow(path) {
  const all = path.reduce((s, p, i) => i ? s + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0, 0); path = path.slice()
  if (all < 40) { const e = path.at(-1), f = path.at(-4), l = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1; path.push([e[0] + (e[0] - f[0]) / l * (40 - all), e[1] + (e[1] - f[1]) / l * (40 - all)]) }
  const n = path.length - 1, end = path[n], from = path[n - 3], a = Math.atan2(end[1] - from[1], end[0] - from[0]), w = k => [end[0] - 13 * Math.cos(a + k), end[1] - 13 * Math.sin(a + k)].map(x => x.toFixed(1)).join(' '), d = 'M' + path.map(p => p.map(x => x.toFixed(1)).join(' ')).join('L') + `M${w(.65)}L${end.map(x => x.toFixed(1)).join(' ')}L${w(-.65)}`
  return `<path d="${d}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#15171a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`
}
/** The picture turns under the finger. */
function turning(room) {
  let from = null
  room.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; const k = shown === 'drive' ? 'behind' : 'yaw'; from = {x: e.clientX, was: at[k], k}; room.setPointerCapture(e.pointerId) })
  room.addEventListener('pointermove', e => { if (!from) return; at[from.k] = from.was - (e.clientX - from.x) * .55; stir() })
  for (const x of ['pointerup', 'pointercancel']) room.addEventListener(x, () => { if (from?.k === 'yaw') memory.set('yaw', Math.round(at.yaw)); from = null })
}
let drawn = 0, frame = 0
const ALIVE = ['which', 'taken', 'stepping', 'try', 'drive', 'rising', 'resting', 'going', 'same', 'odd']
const stir = () => { if (!frame) frame = requestAnimationFrame(paint) }
function paint(t) {
  frame = 0
  if (document.hidden) return
  t = performance.now(); gamepad()
  const p = (screen?.flat || stage && body) && screen?.paint?.(t); at.t = t
  if (p) for (const x of p.pictures) if (x.q) { const M = body.at(x.q); for (const y of x.things) y.m ||= M[y.link] }
  stage?.draw(p ? p.pictures : null)
  const marks = p?.ink || ''; if (marks !== ink) $('ink').innerHTML = ink = marks
  drawn++
  if (ALIVE.includes(shown.split(':')[0]) || held) stir()
}
addEventListener('resize', stir); setInterval(() => { gamepad(); if (screen) stir() }, 1000); document.fonts?.ready.then(stir)

// ------------------------------------------------------------------ everything else
$('dots').onclick = () => {
  const d = $('more'), row = (text, small, act) => button('', h('span', {}, text, small && h('small', {}, small)), () => { d.close(); act() }), off = () => tell({do: 'off'}), about = line.about
  /** These move servos, so it says that first. */
  const first = (text, m, before) => () => {
    if (['standing', 'walking'].includes(S?.state)) return say('First let it lie down.')
    d.replaceChildren(h('h2', {}, 'Hands away.'), h('p', {}, text), h('div', {className: 'row'}, button('hot', 'Go on', async () => { d.close(); before?.(); await off(); tell(m) }), button('dark', 'Back', () => { d.close(); $('dots').onclick() })))
    d.showModal()
  }
  const home = h('form', {}, h('input', {name: 'home', placeholder: 'Name of your WiFi', autocapitalize: 'off', autocomplete: 'off', maxlength: '32', required: true}), h('input', {name: 'pass', type: 'password', placeholder: 'Password', autocomplete: 'off', maxlength: '63'}), h('button', {className: 'dark', style: 'width:100%', type: 'submit'}, 'Join'))
  home.onsubmit = async e => { e.preventDefault(); const a = await tell({do: 'wifi', home: home.home.value, home_password: home.pass.value}); if (a) { d.close(); say(`It joins ${home.home.value}. Its own WiFi stays.`) } }
  d.replaceChildren(...[h('h2', {}, robot?.name || 'itwalks'), S && (S.volts !== null || S.battery === 'out') && h('p', {}, S.battery === 'out' ? 'No battery.' : `Battery: ${S.volts.toFixed(1)} volts`), row('Servos off', 'All of them, at once', off),
    S?.built && row('I built more', 'Finds only the new plugs', first('One new servo after the other jumps. The robot on its stand, or the leg clamped to a table.', {do: 'find'})),
    body && row('Find the wires again', 'If you plugged them in otherwise', first('One servo after the other jumps. The robot on its stand, or the leg clamped to a table.', {do: 'find', fresh: true}, forgetZero)),
    body && S.need !== 'wires' && row('Set the zero again', 'If a leg stands crooked', first('All servos jump, one after the other. The robot on its stand, or the leg clamped to a table.', {do: 'zero'}, forgetZero)),
    row('All servos to the middle', 'Before you put the horns on', first('Every servo that is plugged in jumps to its middle. First pull out the plugs of finished legs.', {do: 'middle'})), row('Try a servo', 'One alone, on any plug', () => ['standing', 'walking'].includes(S?.state) ? say('First let it lie down.') : alone()),
    ...chooser('', h('span', {}, 'Another robot, or a new walk', h('small', {}, 'Its file, robot-NAME.json'))), h('details', {}, h('summary', {style: 'min-height:58px;display:flex;align-items:center;font-size:20px;border-bottom:1px solid #15171a14'}, 'Into your own WiFi'), h('p', {}, 'Then it answers there as well, and everybody in that WiFi can drive it.'), home),
    h('p', {style: 'font-size:16px;opacity:.72'}, about ? `itwalks ${about.itwalks}, ${about.chip}. Its WiFi: ${about.wifi}. Its page: 192.168.4.1. Programs can drive it too: PROTOCOL.md on GitHub.` : ''), button('dark', 'Close', () => d.close())].filter(Boolean))
  d.showModal()
}
$('more').onclick = e => { if (e.target === $('more')) $('more').close() }

try { stage = createStage($('gl')) } catch (e) { console.warn(e) }
if (!stage) document.body.classList.add('words')
lost(); open()
if (/[?&]look\b/.test(location.search)) window.look = {at, get S() { return S }, get body() { return body }, get drawn() { return drawn }, get shown() { return shown }, camera, put, line, rounds, there, trunk}      // for the tests
