/* "Will these servos carry it?": everything the front page thinks and says, without a page: what somebody typed, the short link, the one sentence, the lines
   about power, the text for a forum. The physics is in engine.js (limits), the battery in power.js, faults in diagnose.js, the drawing in chart.js, and
   lab.js puts them together.  (MIT)

   Rules for every text here: never "it walks"; what comes from our own size says so; a limit is "about". */
import {Problem, SERVOS, BASIS, servo, moves, findServo, servoTest} from './engine.js'
import {START} from './start.js'

// two more bodies, the same as skills/itwalks/robots/*.json (lab.test.mjs compares them): this folder is all that the website has
const DOG8 = {"name":"dog8","about":"small four-legged dog with two servos per leg: it cannot step sideways","servo":"MG996R","color":"#e9c46a","body":[{"shape":"box","size":[0.22,0.1,0.06],"mass":0.45},{"shape":"box","at":[0.14,0,0.05],"size":[0.07,0.06,0.06],"mass":0.05},{"shape":"box","at":[0.185,0,0.04],"size":[0.03,0.035,0.03],"mass":0.01,"color":"#2b2d42"}],"limbs":[{"name":"fore","mirror":true,"at":[0.09,0.075,0],"links":[{"axis":"pitch","to":[-0.05,0,-0.075],"range":[-60,60]},{"axis":"pitch","to":[0.045,0,-0.085],"range":[-60,60],"foot":{"shape":"sphere","radius":0.013,"color":"#2b2d42"}}]},{"name":"hind","mirror":true,"at":[-0.09,0.075,0],"links":[{"axis":"pitch","to":[-0.05,0,-0.075],"range":[-60,60]},{"axis":"pitch","to":[0.045,0,-0.085],"range":[-60,60],"foot":{"shape":"sphere","radius":0.013,"color":"#2b2d42"}}]}]}
const HEXAPOD12 = {"name":"hexapod12","about":"six-legged walker with two servos per leg: one swings, one lifts","servo":"MG90S","color":"#2a9d8f","body":[{"shape":"box","size":[0.18,0.08,0.03],"mass":0.18},{"shape":"cylinder","at":[0.05,0,0.025],"radius":0.022,"length":0.02,"mass":0.02,"color":"#ffffff"}],"limbs":[{"name":"front","mirror":true,"at":[0.075,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]},{"name":"mid","mirror":true,"at":[0,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]},{"name":"back","mirror":true,"at":[-0.075,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]}]}
/** What is it? id: also the name in a link. like: the animal of start.js whose picture and race fit. first: on the page at once, the rest behind "More". */
export const BODIES = [
  {id: 'dog12', name: 'Dog', what: '12 servos', noun: 'dog', like: 'dog', robot: START.dog.robot, first: true},
  {id: 'dog8', name: 'Dog', what: '8 servos', noun: 'dog', robot: DOG8, first: true},
  {id: 'hexapod18', name: 'Hexapod', what: '18 servos', noun: 'hexapod', like: 'hexapod', robot: START.hexapod.robot, first: true},
  {id: 'hexapod12', name: 'Hexapod', what: '12 servos', noun: 'hexapod', robot: HEXAPOD12, first: true},
  {id: 'spider', name: 'Spider', what: '24 servos', noun: 'spider', like: 'spider', robot: START.spider.robot, first: true},
  {id: 'crab', name: 'Crab', what: '18 servos', noun: 'crab', like: 'crab', robot: START.crab.robot},
  {id: 'lizard', name: 'Lizard', what: '11 servos', noun: 'lizard', like: 'lizard', robot: START.lizard.robot},
  {id: 'biped', name: 'Biped', what: '10 servos', noun: 'biped', like: 'biped', robot: START.biped.robot},
]
const ALSO = {dog: 'dog12', hexapod: 'hexapod18', spotmicro: 'spotmicro', 'spot-micro': 'spotmicro', spot: 'spotmicro'}
/** Robots that somebody published and we drew: presets.json, written by make_pages.py. */
export const known = p => ({id: p.id, name: p.name, what: p.what, noun: p.name, robot: p.robot, preset: p})
export const bodyId = t => { const s = String(t).toLowerCase().replace(/[\s_]+/g, ''); return ALSO[s] || s }

// ------------------------------------------------------------------ what people type

const number = t => { const m = /(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(t); return m ? Number(m[1].replace(',', '.')) : NaN }
/** '2', '900 g', '2 lb', '1,5 kg' -> kg. A bare number above 40 can only be grams. null: nothing there, NaN: not understood. */
export function readKg(text) {
  const t = String(text ?? '').trim().toLowerCase()
  if (!t) return null
  const v = number(t), kg = /lb|pound/.test(t) ? v * .4536 : /oz|ounce/.test(t) ? v * .02835 : /k/.test(t) ? v : /g/.test(t) || v > 40 ? v / 1000 : v
  return kg > .01 && kg < 100 ? kg : NaN
}
/** '14', '140 mm', '5 in', '5"', '0.14 m' -> meters. A bare number above 60 can only be millimeters. */
export function readLeg(text) {
  const t = String(text ?? '').trim().toLowerCase()
  if (!t) return null
  const v = number(t), m = /in|"|″/.test(t) ? v * .0254 : /mm/.test(t) ? v / 1000 : /cm/.test(t) ? v / 100 : /m/.test(t) ? v : v > 60 ? v / 1000 : v / 100
  return m > .005 && m < 3 ? m : NaN
}
export const kg = v => v < .0995 ? Math.round(v * 1000) + ' g' : v < .995 ? Math.round(v * 100) * 10 + ' g' : v.toFixed(v < 9.95 ? 1 : 0) + ' kg'
/** The number the visitor gave, as given; a limit is rounded with kg(). */
export const exact = v => v < .9995 ? Math.round(v * 1000) + ' g' : +v.toFixed(2) + ' kg'
export const cm = v => +(v * 100).toFixed(v < .1 ? 1 : 0) + ' cm'
const amps = v => v < .95 ? v.toFixed(1) + ' A' : v < 10 ? +v.toFixed(1) + ' A' : Math.round(v) + ' A', span = ([a, b]) => amps(a) === amps(b) ? amps(b) : `${amps(a).slice(0, -2)} to ${amps(b)}`
const pct = v => Math.round(v * 100) + '%', KGCM = .0980665, cap = s => s[0].toUpperCase() + s.slice(1), line = s => /[.!?]$/.test(s) ? s : s + '.'

// ------------------------------------------------------------------ the servo

/** A hit of findServo -> the servo as the page keeps it: {name, ref, why}. ref can stand in robot.json. */
export const pickHit = h => ({name: h.name, ref: h.servo, why: h.why})
/** What somebody typed and then left the field: the exact one, or their own number, before a mere neighbour. Throws Problem in plain words. */
export function takeServo(text) {
  const hits = String(text).trim() ? findServo(text) : [], h = hits.find(x => x.why === 'name' || x.why === 'test') || hits.find(x => x.why === 'number') || hits[0]
  if (!h) throw new Problem(`No servo "${String(text).trim().slice(0, 30)}" in our table. Type its strength instead, like 20kg, or what it lifted, like 600 g at 10 cm`)
  return pickHit(h)
}
/** The same servo with only a share of its strength: a weak copy. A known one stays known, so its amps and its size stay right. */
export function weaker(ref, share) {
  if (share >= .995) return ref
  const s = servo(ref), known = Object.hasOwn(SERVOS, s.name)
  if (!known) return {...ref, torque: +(s.torque * share).toFixed(4), ...s.lift && {lift: +(s.lift * share).toFixed(4)}}
  return {name: s.name, test: `${+(moves(s) * share / 9.81 * 1e4).toFixed(1)} g at 10 cm`}
}
/** "7.9 kg cm, measured on a similar one". Every number shows where it comes from. */
export function servoLine(ref) {
  const s = servo(ref), how = ref?.test ? 'your test' : typeof ref === 'string' ? BASIS[s.basis] : s.name === 'My servo' ? 'your test; speed and weight are an estimate' : 'the number you typed; speed and weight are an estimate'
  return `${(moves(s) / KGCM).toFixed(1)} kg cm at ${s.volts ? s.volts + ' V' : 'an unknown voltage'}, ${how}. ${+(s.mass * 1000).toFixed(1)}\u00a0g.`
}
/** "It lifted 600 g at 10 cm" for the servo that is chosen. */
export function tested(ref, grams, cm) {
  const s = servo(ref), name = Object.hasOwn(SERVOS, s.name) ? s.name : null, test = `${grams} g at ${cm} cm`
  if (!name) return takeServo(test)
  servoTest(test, servo(name))
  return {name, ref: {name, test}, why: 'test'}
}

// ------------------------------------------------------------------ the short link: #ask=dog12,MG996R@70%,2kg,14cm

const plainKg = v => +v.toFixed(3) + 'kg', plainCm = v => +(v * 100).toFixed(1) + 'cm'
/** q: {body, servo: {name, ref}, strength, total: kg or null, leg: m or null, supply: text}. A fifth part, the supply, is there only if one was chosen. */
export function askHash(q) {
  const s = servo(q.servo.ref), listed = Object.hasOwn(SERVOS, s.name), share = q.strength * (listed && s.tested ? moves(s) / moves(servo(s.name)) : 1)
  const name = listed ? s.name : +(moves(s) / KGCM).toFixed(1) + 'kg', parts = [q.body, name + (Math.abs(share - 1) > .004 ? `@${Math.round(share * 100)}%` : '')]
  const size = [q.total ? plainKg(q.total) : '', q.leg ? plainCm(q.leg) : ''], all = [...parts, ...size, q.supply ? encodeURIComponent(q.supply.trim().replace(/,/g, ' ').replace(/\s+/g, ' ')).replace(/%20/g, '+') : '']
  while (!all.at(-1)) all.pop()
  return '#ask=' + all.join(',')
}
/** -> the same, or null if the address asks nothing. `ids`: the bodies this page has. Written by people, so spaces, order of weight and leg, and big letters do not matter. */
export function readAsk(hash, ids) {
  if (!/^#ask\b/.test(hash)) return null
  let text
  try { text = decodeURIComponent(hash.replace(/^#ask=?/, '').replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/\+/g, ' ')) } catch { throw new Problem('the link is damaged') }
  if (text.length > 300) throw new Problem('the link is too long')
  const [b = '', s = '', ...rest] = text.split(',').map(x => x.trim()), body = bodyId(b)
  if (!ids.includes(body)) throw new Problem(b ? `the link asks about "${b.slice(0, 30)}". This page knows ${ids.join(', ')}` : 'the link does not say which robot. It should look like #ask=dog12,MG996R,2kg,14cm')
  const o = {body, servo: null, strength: 1, total: null, leg: null, supply: ''}
  if (s) {
    const m = /^(.*?)\s*@\s*(\d+(?:\.\d+)?)\s*%?$/.exec(s), hits = findServo(m ? m[1] : s), h = hits.find(x => x.why !== 'below' && x.why !== 'like')
    if (!h) throw new Problem(`the link names a servo this page does not know: "${s.slice(0, 30)}"`)
    o.servo = pickHit(h)
    if (m) { const v = m[2] / 100; if (!(v >= .1 && v <= 1.6)) throw new Problem('the strength in the link must be 10 to 160%'); if (v > 1) o.servo = {...o.servo, ref: stronger(h.servo, v)}; else o.strength = v }
  }
  for (const [i, t] of rest.entries()) {
    if (!t) continue
    if (i > 1) { o.supply = rest.slice(i).join(' ').slice(0, 120); break }
    if (/^[\d.]+\s*(kg|g|lb|oz)$/i.test(t)) o.total = good(readKg(t), t); else if (/^[\d.]+\s*(mm|cm|m|in|")$/i.test(t)) o.leg = good(readLeg(t), t); else if (i === 1 || /[a-z]/i.test(t)) { o.supply = rest.slice(i).join(' ').slice(0, 120); break } else throw new Problem(`the link has "${t.slice(0, 20)}" where a weight like 2kg or a leg length like 14cm belongs`)
  }
  return o
}
const good = (v, t) => { if (!v) throw new Problem(`the link has a size that cannot be right: "${t}"`); return v }
const stronger = (ref, v) => { const s = servo(ref); return typeof ref === 'string' ? {name: s.name, test: `${+(moves(s) * v / 9.81 * 1e4).toFixed(1)} g at 10 cm`} : {...ref, torque: +(s.torque * v).toFixed(4)} }

// ------------------------------------------------------------------ the chart in numbers

/** The limits at any leg length, straight lines between the points of limits(). Where the bare servos are too much, both limits lie on `bare`. */
export function between(chart, leg) {
  const P = chart.map(p => ({leg: p.leg, bare: p.bare, holds: Math.max(p.holds ?? p.bare, p.bare), race: Math.max(p.race ?? p.bare, p.bare)}))
  if (!P.length) return null
  let i = P.findIndex(p => p.leg >= leg)
  if (i <= 0) return {...P[i < 0 ? P.length - 1 : 0], leg}
  const a = P[i - 1], b = P[i], u = (leg - a.leg) / (b.leg - a.leg)
  return Object.fromEntries(['leg', 'bare', 'holds', 'race'].map(k => [k, a[k] + (b[k] - a[k]) * u]))
}
/** A first guess while somebody drags; the engine has the last word. */
export const zone = (chart, leg, mass) => { const p = between(chart, leg); return !p ? null : mass > p.holds || p.holds <= p.bare ? 'sinks' : mass > p.race ? 'doubtful' : 'race' }
export const ZONES = {sinks: 'Sinks', doubtful: 'Stands, walking doubtful', race: 'Worth a race'}

// ------------------------------------------------------------------ the one sentence

const wordy = b => /^(Sesame|Spot Micro)/.test(b.noun) ? b.noun : 'this ' + b.noun, 
  /** '12 MG996R', '12 servos of 20 kg cm', '12 of your servos' */
  count = (n, name) => / kg cm servo$/.test(name) ? `${n} servos of ${name.replace(/ servo$/, '')}` : name === 'My servo' ? `${n} of your servos` : `${n} ${name}`
/** r: {body, count, servo: name, strength, total, leg (both null: ours), mass, at: leg in use, feet, level, load, max, feed} -> {level, head, more, ours}
    feed: what the supply does, {name, volts, strength, alone: the level with a perfect supply, drops: null or {volts, strength} when it stands but walking pulls it down} or null.
    Two limits, never one: what holds standing still is far more than what can walk, and a single number would be read as "fine". */
export function sentence(r) {
  const it = wordy(r.body), who = `${count(r.count, r.servo)}${r.strength < .995 ? ` with ${pct(r.strength)} of their strength` : ''}`, {holds, race} = r.max || {}, legs = `with ${cm(r.at)} legs`, more = [], two = r.feet < 3
  const upTo = holds ? `about ${kg(holds)}` : '', still = `${who} hold up to ${upTo} ${legs}, standing still.`, room = two ? 'On two legs balance decides, and standing says nothing about that: only the race shows it.' : race > .95 * holds ? 'Standing hardly strains them, so it does not show how much of that they can walk with. Only the race does.' : race ? `For walking keep it under ${kg(race)}.` : 'Even at its lightest there is little left for walking.'
  const ours = r.body.preset || r.body.yours ? '' : !r.total && !r.leg ? `Our size, not yours: ${cm(r.at)} legs, ${exact(r.mass)}.` : !r.total ? `The weight is ours, not yours: ${exact(r.mass)}.` : !r.leg ? `The leg length is ours, not yours: ${cm(r.at)}.` : ''
  const hot = r.load > .5, heat = `Just standing at ${exact(r.mass)} takes ${pct(r.load)} of ${r.feed && r.feed.strength < .97 ? 'what is left of ' : ''}their strength: they overheat within minutes.`
  let head
  if (r.feed?.drops) {
    head = `On ${r.feed.name} ${it} goes down when it tries to walk.`
    more.push(`Standing, the servos get about ${r.feed.volts.toFixed(1)} V. Walking pulls that down to about ${r.feed.drops.volts.toFixed(1)} V, and ${pct(r.feed.drops.strength)} of their strength is left.${holds ? ` With a supply that keeps its volts they hold up to ${upTo}, standing still.` : ''}`)
  } else if (r.feed && r.level !== r.feed.alone && r.feed.strength < .97) {      // the supply decides, not the servos
    head = r.level === 'sinks' ? `On ${r.feed.name} ${it} sinks.` : `On ${r.feed.name} ${it} stands, but has little left for walking.`
    more.push(`The servos get about ${r.feed.volts.toFixed(1)} V and ${pct(r.feed.strength)} of their strength.${holds ? ` With a supply that keeps its volts they hold up to ${upTo}, standing still.` : ''}`)
  } else if (holds === null || holds === undefined) {
    head = `${who} are too weak for ${it}.`; more.push(`They cannot even hold up the bare legs and servos ${legs}. Shorter legs or stronger servos.`)
  } else if (!r.total && r.level === 'sinks') {
    head = `${who} are too weak for ${it}.`; more.push(`They hold it only up to ${upTo} ${legs}. ${ours ? 'Ours' : 'It'} weighs ${exact(r.mass)} and sinks.`)
  } else if (!r.total) {
    head = `${who} hold ${it} up to ${upTo}, standing still.`; more.push(room)
    if (hot) more.push(heat)
  } else if (r.level === 'sinks') { head = `At ${exact(r.mass)} ${it} sinks.`; more.push(still) }
  else if (r.level === 'doubtful') { head = hot ? `At ${exact(r.mass)} ${it} stands, but only until its servos get hot.` : `At ${exact(r.mass)} ${it} stands, but has little left for walking.`; more.push(still, room) }
  else { head = two ? `At ${exact(r.mass)} ${it} stands.` : `At ${exact(r.mass)} ${it} stands, and walking is worth a try.`; more.push(still, room) }
  if (r.feed && r.level === r.feed.alone && r.feed.strength < .9) more.push(`On ${r.feed.name} the servos get only about ${r.feed.volts.toFixed(1)} V, ${pct(r.feed.strength)} of their strength, so they hold less than that.`)
  return {level: r.level, head, more: more.join(' '), ours}
}
/** The heaviest total that holds with only a share of the strength, from the copies of limits(); what: 'race' for the heaviest that is worth a race. Below the weakest of them a straight line to nothing. */
export function holdsAt(copies, share, what = 'holds') {
  const P = [...copies.map(c => [c.strength, c[what] || 0]), [0, 0]].sort((a, b) => a[0] - b[0]), i = P.findIndex(p => p[0] >= share)
  if (i <= 0) return i ? P.at(-1)[1] : 0
  const [a, b] = [P[i - 1], P[i]]
  return a[1] + (b[1] - a[1]) * (share - a[0]) / (b[0] - a[0])
}
/** Asked for less than the servos and the legs weigh? */
export const tooLight = (total, bare) => total && bare && total < bare * .995 ? `The servos and legs alone weigh about ${exact(bare)}, so ${exact(total)} is not possible. The picture shows ${exact(bare)}.` : ''

// ------------------------------------------------------------------ power

/** Rows for the page: [label, value, small print]. p: quickPower(). */
export function powerRows(p) {
  if (!p) return []
  return [['Standing', 'about ' + amps(p.stand)], ['Walking', span(p.walk), p.peak ? `peaks of ${span(p.peak)}` : ''], ['All blocked at once', amps(p.stall)], ['Regulator', `at least ${amps(p.regulator)}`, `at ${p.volts} V`]]
}
const LIMIT = {battery: 'the battery cannot give more', regulator: 'the regulator cannot give more', wires: 'lost in the wires', 'over-voltage': 'too many volts'}
/** One line per moment for the supply that was chosen. c: powerCheck(). */
export const supplyRows = c => [['Standing', c.stand], ['Walking', c.walk], ['All start at once', c.start_up]].filter(([, u]) => u).map(([t, u]) => ({t, volts: u.volts_at_servo, share: u.strength, amps: u.amps, why: LIMIT[u.limit] || ''}))
export const VERDICT = {ok: 'This supply should do', tight: 'This supply is tight', no: 'This supply is too weak', danger: 'Do not connect this'}

/** The answer to the first question, our dog on MG996R, so that it is there before the physics is. lab.test.mjs computes it again and prints the new
    line if the engine has changed. */
export const FIRST = {"res":{"servo":"MG996R","basis":"similar","mass":1.385,"leg":0.2163,"level":"race","load":0.255,"joint":"hind2_L","says":["In simulation 12 MG996R hold this robot up to 3.83 kg in all with 22 cm legs. Yours, at 1.39 kg, has enough left to make a race worthwhile."],"max_kg":{"holds":3.835,"race":2.226},"copies":[{"strength":1,"holds":3.835,"race":2.226},{"strength":0.7,"holds":2.827,"race":1.444},{"strength":0.5,"holds":2.083,"race":0.983},{"strength":0.3,"holds":1.224,"race":null}],"chart":[{"leg":0.1298,"holds":6.731,"race":3.494,"bare":0.81},{"leg":0.1731,"holds":4.945,"race":2.744,"bare":0.843},{"leg":0.2163,"holds":3.835,"race":2.226,"bare":0.875},{"leg":0.2596,"holds":3.038,"race":1.695,"bare":0.908},{"leg":0.3028,"holds":2.213,"race":1.279,"bare":0.941},{"leg":0.3461,"holds":1.474,"race":null,"bare":0.973}]},"quick":{"volts":4.8,"stand":4.1,"walk":[4.1,9.41],"peak":[5.13,11.12],"stall":19.2,"regulator":17,"cells":2,"notes":["An estimate. The shares for walking come from 0 trained walks of 8 robots in simulation; nobody measured a real one."]}}

// ------------------------------------------------------------------ an answer for a forum

/** Five plain lines and the link. s: sentence(), r: as there, copies: from limits(), basis: servoLine(), tips: [text] */
export function forumText({r, s, copies = [], power, supply, basis, tips = [], url}) {
  const at = r.total || r.leg ? `${exact(r.mass)}, ${cm(r.at)} legs` : `${cm(r.at)} legs, ${exact(r.mass)}`, weak = copies.filter(c => c.strength < 1)
  return [`${cap(r.body.preset ? r.body.name : r.body.noun)}, ${count(r.count, r.servo).replace(' ', ' x ')}, ${at}.${s.ours ? ' ' + s.ours : ''}`,
    `${s.head} ${s.more}`,
    ...tips.length ? ['What would help: ' + tips.map(t => t.replace(/\.$/, '')).join('; ') + '.'] : [],
    ...weak.length ? ['If the servos are weak copies: ' + weak.map(c => `${c.holds ? `up to ${kg(c.holds)}` : 'too weak'} at ${pct(c.strength)} strength`).join(', ') + '.'] : [],
    ...power || supply ? [[power && `Current, an estimate: walking ${span(power.walk)}, all blocked ${amps(power.stall)}; regulator at least ${amps(power.regulator)} at ${power.volts} V.`, supply].filter(Boolean).join(' ')] : [],
    `A simulation (itwalks), nobody has built a robot from it yet. ${r.servo}: ${line(basis)}`, url].join('\n')
}

export {amps, span}
