/* "Will these servos carry it?": everything the front page thinks and says, without a page: what somebody typed, the short link, the one sentence, the lines
   about power, the text for a forum. The physics is in engine.js (limits), the battery in power.js, faults in diagnose.js, the drawing in chart.js, and
   lab.js puts them together.  (MIT)

   Rules for every text here: never "it walks"; what comes from our own size says so; a limit is "about"; volts and amps under load are a range, because cells
   and regulators of the same name differ that much; a state has one name, the same in the badge, in the sentence and under the robot. */
import {Problem, SERVOS, proof, servo, moves, findServo, namesIn, servoTest} from './engine.js'
import {START} from './start.js'
import {legPairs} from './body.js'
import {strengthAt} from './power.js'

// more bodies, the same as skills/itwalks/robots/*.json (lab.test.mjs compares them): this folder is all that the website has. The four-legged spiders are what people
// ask about most after the dog and the big hexapod
const DOG8 = {"name":"dog8","about":"small four-legged dog with two servos per leg: it cannot step sideways","servo":"MG996R","color":"#e9c46a","body":[{"shape":"box","size":[0.22,0.1,0.06],"mass":0.45},{"shape":"box","at":[0.14,0,0.05],"size":[0.07,0.06,0.06],"mass":0.05},{"shape":"box","at":[0.185,0,0.04],"size":[0.03,0.035,0.03],"mass":0.01,"color":"#2b2d42"}],"limbs":[{"name":"fore","mirror":true,"at":[0.09,0.075,0],"links":[{"axis":"pitch","to":[-0.05,0,-0.075],"range":[-60,60]},{"axis":"pitch","to":[0.045,0,-0.085],"range":[-60,60],"foot":{"shape":"sphere","radius":0.013,"color":"#2b2d42"}}]},{"name":"hind","mirror":true,"at":[-0.09,0.075,0],"links":[{"axis":"pitch","to":[-0.05,0,-0.075],"range":[-60,60]},{"axis":"pitch","to":[0.045,0,-0.085],"range":[-60,60],"foot":{"shape":"sphere","radius":0.013,"color":"#2b2d42"}}]}]}
const HEXAPOD12 = {"name":"hexapod12","about":"six-legged walker with two servos per leg: one swings, one lifts","servo":"MG90S","color":"#2a9d8f","body":[{"shape":"box","size":[0.18,0.08,0.03],"mass":0.18},{"shape":"cylinder","at":[0.05,0,0.025],"radius":0.022,"length":0.02,"mass":0.02,"color":"#ffffff"}],"limbs":[{"name":"front","mirror":true,"at":[0.075,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]},{"name":"mid","mirror":true,"at":[0,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]},{"name":"back","mirror":true,"at":[-0.075,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]}]}
// a four-legged spider as most people build it. Its feet stand 4.5 cm out from the servos that lift them, because the most copied design stands with 3.5 to 4.6 cm (the
// sketch of RegisHsu, github.com/kkmgc/arduino-quadruped-robot). On SG90 it weighs 360 g; the only one in our questions whose weight was given: "near 300 g"
const SPIDER12 = {"name":"spider12","about":"four-legged spider on tiny servos","servo":"MG90S","color":"#7b4bd1","body":[{"shape":"ellipsoid","size":[0.1,0.08,0.04],"mass":0.104},{"shape":"sphere","radius":0.045,"at":[-0.085,0,0.015],"mass":0.026},{"shape":"sphere","radius":0.007,"at":[0.046,0.014,0.014],"ghost":true,"color":"#ffffff"},{"shape":"sphere","radius":0.007,"at":[0.046,-0.014,0.014],"ghost":true,"color":"#ffffff"}],"limbs":[{"name":"front","mirror":true,"at":[0.04,0.03,0],"links":[{"axis":"yaw","to":[0.018,0.024,0],"range":[-45,45]},{"axis":[0.8,-0.6,0],"to":[0.0315,0.042,0.0342]},{"axis":[0.8,-0.6,0],"to":[-0.0045,-0.006,-0.1042],"radius":0.006}]},{"name":"back","mirror":true,"at":[-0.04,0.03,0],"links":[{"axis":"yaw","to":[-0.018,0.024,0],"range":[-45,45]},{"axis":[0.8,0.6,0],"to":[-0.0315,0.042,0.0342]},{"axis":[0.8,0.6,0],"to":[0.0045,-0.006,-0.1042],"radius":0.006}]}]}
const SPIDER8 = {"name":"spider8","about":"four-legged walker with two servos per leg: one swings, one lifts","servo":"MG90S","color":"#7b4bd1","body":[{"shape":"box","size":[0.18,0.08,0.03],"mass":0.117},{"shape":"cylinder","at":[0.05,0,0.025],"radius":0.022,"length":0.02,"mass":0.013,"color":"#ffffff"}],"limbs":[{"name":"front","mirror":true,"at":[0.075,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]},{"name":"back","mirror":true,"at":[-0.075,0.045,0],"links":[{"axis":"yaw","to":[0,0.025,0],"range":[-40,40]},{"axis":"roll","to":[0,0.045,-0.065],"range":[-50,50],"radius":0.006,"foot":{"shape":"sphere","radius":0.008,"color":"#2b2d42"}}]}]}
/** What is it? id: also the name in a link. like: the animal of start.js whose picture and race fit. first: on the page at once, the rest behind "More". */
export const BODIES = [
  {id: 'dog12', name: 'Dog', what: '12 servos', noun: 'dog', like: 'dog', robot: START.dog.robot, first: true},
  {id: 'dog8', name: 'Dog', what: '8 servos', noun: 'dog', robot: DOG8, first: true},
  {id: 'hexapod18', name: 'Hexapod', what: '18 servos', noun: 'hexapod', like: 'hexapod', robot: START.hexapod.robot, first: true},
  {id: 'hexapod12', name: 'Hexapod', what: '12 servos', noun: 'hexapod', robot: HEXAPOD12, first: true},
  {id: 'spider12', name: 'Spider', what: '12 servos', legs: 4, noun: 'spider', robot: SPIDER12, first: true},
  {id: 'spider8', name: 'Spider', what: '8 servos', legs: 4, noun: 'spider', robot: SPIDER8, first: true},
  {id: 'spider', name: 'Spider', what: '24 servos', legs: 8, noun: 'spider', like: 'spider', robot: START.spider.robot},
  {id: 'crab', name: 'Crab', what: '18 servos', noun: 'crab', like: 'crab', robot: START.crab.robot},
  {id: 'lizard', name: 'Lizard', what: '11 servos', noun: 'lizard', like: 'lizard', robot: START.lizard.robot},
  {id: 'biped', name: 'Biped', what: '10 servos', noun: 'biped', like: 'biped', robot: START.biped.robot},
]
const ALSO = {dog: 'dog12', hexapod: 'hexapod18', spotmicro: 'spotmicro', 'spot-micro': 'spotmicro', spot: 'spotmicro'}
/** Robots that somebody published and we drew: presets.json, written by make_pages.py. */
export const known = p => ({id: p.id, name: p.name, what: p.what, noun: p.name, robot: p.robot, preset: p})
export const bodyId = t => { const s = String(t).toLowerCase().replace(/[\s_]+/g, ''); return ALSO[s] || s }
/** 'spider-4legs', 'biped-6servos': a body with another number of legs, or a robot of which only the amps are asked for another number of servos. What it has anyway is not said. */
export const bodyName = (b, pairs, servos) => { const own = legPairs(b.robot).length; return b.id + (own && pairs && pairs !== own ? `-${2 * pairs}legs` : '') + (servos ? `-${servos}servos` : '') }

// ------------------------------------------------------------------ what people type

const number = t => { const m = /(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(t); return m ? Number(m[1].replace(',', '.')) : NaN }
/** '2', '900 g', '2 lb', '1,5 kg' -> kg. A bare number above 40 can only be grams; of '1.5-2 kg' the heavy end counts. null: nothing there, NaN: not understood. */
export function readKg(text) {
  const t = String(text ?? '').trim().toLowerCase()
  if (!t) return null
  const range = /\d\s*(?:kg|g|lbs?|oz)?\s*(?:-|–|to|bis|\.\.+)\s*[\d.,]/.test(t), v = range ? Math.max(...t.match(/\d+(?:[.,]\d+)?|[.,]\d+/g).map(number)) : number(t), kg = /lb|pound/.test(t) ? v * .4536 : /oz|ounce/.test(t) ? v * .02835 : /k/.test(t) ? v : /g/.test(t) || v > 40 ? v / 1000 : v
  return kg > .01 && kg < 100 ? kg : NaN
}
/** '14', '140 mm', '5 in', '5"', '0.14 m' -> meters. A bare number above 60 can only be millimeters. The parts of a leg are added up: '8 + 12.2', '2 x 7 cm', '13,13'. */
export function readLeg(text) {
  const t = String(text ?? '').trim().toLowerCase(), size = (v, u) => /in|"|″/.test(u) ? v * .0254 : /mm/.test(u) ? v / 1000 : /cm/.test(u) ? v / 100 : /m/.test(u) ? v : v > 60 ? v / 1000 : v / 100
  if (!t) return null
  const twins = /^(\d{1,3}),\s*([1-9]\d{1,2})\b/.exec(t), two = twins && Math.max(twins[1] / twins[2], twins[2] / twins[1]) < 2.5 || /\d,\s+\d/.test(t), times = /^(\d)\s*[x×*]\s*(?=[\d.,])/.exec(t)
  const m = t.slice(times?.[0].length || 0).split(two ? /\s*,\s*/ : /\s*(?:\+|&|\band\b|\bplus\b)\s*/).reduce((sum, x) => sum + size(number(x), /[a-z"″]/.test(x) ? x : t.replace(/and|plus/g, '')), 0) * (times ? +times[1] : 1)
  return m > .005 && m < 3 ? m : NaN
}
export const kg = v => v < .0995 ? Math.round(v * 1000) + ' g' : v < .995 ? Math.round(v * 100) * 10 + ' g' : v.toFixed(v < 9.95 ? 1 : 0) + ' kg'
/** The number the visitor gave, as given; a limit is rounded with kg(). */
export const exact = v => v < .9995 ? Math.round(v * 1000) + ' g' : +v.toFixed(2) + ' kg'
export const cm = v => +(v * 100).toFixed(v < .1 || Math.abs(v * 200 - Math.round(v * 200)) < .02 ? 1 : 0) + ' cm'      // half centimeters are what people type and what the dot on the chart keeps to
/** All our amps are estimates, so they never look exact: 4.1 A is "4 A". */
export const amps = v => (v < .95 ? v.toFixed(1) : v < 5 ? half(v) : Math.round(v)) + ' A', span = ([a, b]) => amps(a) === amps(b) ? amps(b) : `${amps(a).slice(0, -2)} to ${amps(b)}`
const half = v => Math.round(v * 2) / 2, pct = v => Math.round(v * 100) + '%', KGCM = .0980665, cap = s => s[0].toUpperCase() + s.slice(1), line = s => /[.!?]$/.test(s) ? s : s + '.'

// ------------------------------------------------------------------ the servo

/** A hit of findServo -> the servo as the page keeps it: {name, ref, why}. ref can stand in robot.json. */
export const pickHit = h => ({name: h.name, ref: h.servo, why: h.why})
/** findServo, also for the words people use for the smallest ones: "9-gram servos", "micro servo". */
export const servosFor = text => { const t = String(text).trim().replace(/^(?:9[\s-]*g(?:rams?|r)?|micro)[\s-]*servos?$|^9[\s-]*gr(?:ams?)?$/i, '9g'); return t ? findServo(t) : [] }
/** What somebody typed and then left the field: the exact one, or their own number, before a mere neighbour. Throws Problem in plain words. */
export function takeServo(text) {
  const hits = servosFor(text), h = hits.find(x => x.why === 'name' || x.why === 'test') || hits.find(x => x.why === 'number') || hits.reduce((a, b) => !a || SERVOS[b.name].seen > SERVOS[a.name].seen ? b : a, null)      // of several that fit, the one that people use
  if (!h) throw new Problem(`No servo "${String(text).trim().slice(0, 30)}" in our table. Type its strength instead, like 20kg, or what it lifted, like 600 g at 10 cm`)
  return pickHit(h)
}
/** Somebody named two kinds: "8x MG996R and 4x SG90". Every joint gets one of them here, and that has to be said. name: the one that was taken. '' if there is no other. */
export function mixed(text, name) {
  const other = namesIn(text).filter(n => n !== name)
  return other.length ? `You also named ${other.join(' and ')}: here every joint gets ${name}. Two kinds in one robot work only in "Your own, as JSON".` : ''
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
  const s = servo(ref), how = ref?.test ? 'your test' : typeof ref === 'string' ? proof(s) : s.name === 'My servo' ? 'your test; speed and weight are an estimate' : 'the number you typed; speed and weight are an estimate'
  return `${(moves(s) / KGCM).toFixed(1)} kg cm at ${s.volts ? s.volts + ' V' : 'an unknown voltage'}, ${how}.`
}
/** "It lifted 600 g at 10 cm" for the servo that is chosen. */
export function tested(ref, grams, cm) {
  const s = servo(ref), name = Object.hasOwn(SERVOS, s.name) ? s.name : null, test = `${grams} g at ${cm} cm`
  if (!name) return takeServo(test)
  servoTest(test, servo(name))
  return {name, ref: {name, test}, why: 'test'}
}

// ------------------------------------------------------------------ the short link: #ask=dog12,MG996R@70%,2kg,14cm,4+AA   or #ask=hexapod18,SG90,900g,7cm+out

const plainKg = v => +v.toFixed(3) + 'kg', plainCm = v => +(v * 100).toFixed(1) + 'cm'
/** q: {body, servo: {name, ref}, strength, total: kg or null, leg: m or null, out: leg is how far out the feet stand, supply: text}. A fifth part, the supply, is there only if one was chosen. */
export function askHash(q) {
  const s = servo(q.servo.ref), listed = Object.hasOwn(SERVOS, s.name), share = q.strength * (listed && s.tested ? moves(s) / moves(servo(s.name)) : 1)
  const name = listed ? s.name.replace(/ /g, '+') : +(moves(s) / KGCM).toFixed(1) + 'kg', parts = [q.body, name + (Math.abs(share - 1) > .004 ? `@${Math.round(share * 100)}%` : '')]
  const size = [q.total ? plainKg(q.total) : '', q.leg ? plainCm(q.leg) + (q.out ? '+out' : '') : ''], all = [...parts, ...size, q.supply ? encodeURIComponent(q.supply.trim().replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ')).replace(/%20/g, '+') : '']
  while (!all.at(-1)) all.pop()
  return '#ask=' + all.join(',')
}
/** -> the same, or null if the address asks nothing. `ids`: the bodies this page has. Written by people, so spaces, order of weight and leg, and big letters do not matter. */
export function readAsk(hash, ids) {
  if (!/^#ask\b/.test(hash)) return null
  let text
  try { text = decodeURIComponent(hash.replace(/^#ask=?/, '').replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/\+/g, ' ')) } catch { throw new Problem('the link is damaged') }
  if (text.length > 300) throw new Problem('the link is too long')
  const [b = '', s = '', ...rest] = text.split(',').map(x => x.trim()), [, plain, l, n] = /^(.*?)(?:[\s-]*(\d+)[\s-]*legs?)?(?:[\s-]*(\d+)[\s-]*servos?)?$/i.exec(b), body = n && ids.includes(bodyId(plain + n)) ? bodyId(plain + n) : bodyId(plain)
  if (!ids.includes(body)) throw new Problem(b ? `the link asks about "${b.slice(0, 30)}". This page knows ${ids.join(', ')}` : 'the link does not say which robot. It should look like #ask=dog12,MG996R,2kg,14cm')
  const o = {body, legs: l ? +l : null, count: n && !body.endsWith(n) ? +n : null, servo: null, strength: 1, total: null, leg: null, out: false, supply: ''}
  if (s) {
    const m = /^(.*?)\s*@\s*(\d+(?:\.\d+)?)\s*%?$/.exec(s), hits = findServo(m ? m[1] : s), h = hits.find(x => x.why !== 'below' && x.why !== 'like')
    if (!h) throw new Problem(`the link names a servo this page does not know: "${s.slice(0, 30)}"`)
    o.servo = pickHit(h)
    if (m) { const v = m[2] / 100; if (!(v >= .1 && v <= 1.6)) throw new Problem('the strength in the link must be 10 to 160%'); if (v > 1) o.servo = {...o.servo, ref: stronger(h.servo, v)}; else o.strength = v }
  }
  for (const [i, t] of rest.entries()) {
    if (!t) continue
    if (i > 1) { o.supply = rest.slice(i).join(', ').slice(0, 120); break }
    if (/^[\d.]+\s*(kg|g|lb|oz)$/i.test(t)) o.total = good(readKg(t), t); else if (/^[\d.]+\s*(mm|cm|m|in|")(\s*out)?$/i.test(t)) { o.leg = good(readLeg(t.replace(/\s*out$/i, '')), t); o.out = /out$/i.test(t) } else if (i === 1 || /[a-z]/i.test(t)) { o.supply = rest.slice(i).join(', ').slice(0, 120); break } else throw new Problem(`the link has "${t.slice(0, 20)}" where a weight like 2kg or a leg length like 14cm belongs`)
  }
  return o
}
const good = (v, t) => { if (!v) throw new Problem(`the link has a size that cannot be right: "${t}"`); return v }
const stronger = (ref, v) => { const s = servo(ref); return typeof ref === 'string' ? {name: s.name, test: `${+(moves(s) * v / 9.81 * 1e4).toFixed(1)} g at 10 cm`} : {...ref, torque: +(s.torque * v).toFixed(4)} }

// ------------------------------------------------------------------ the chart in numbers

/** The limits at any leg length, straight lines between the points of limits(). Where the bare servos are too much, both limits lie on `bare`. */
export function between(chart, leg) {
  const P = chart.map(p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, k === 'leg' ? v : Math.max(v ?? p.bare, p.bare)])))
  if (!P.length) return null
  const i = P.findIndex(p => p.leg >= leg)
  if (i <= 0) return {...P[i < 0 ? P.length - 1 : 0], leg}
  const a = P[i - 1], b = P[i], u = (leg - a.leg) / (b.leg - a.leg)
  return Object.fromEntries(Object.keys(a).map(k => [k, a[k] + (b[k] - a[k]) * u]))
}
/** The chart with what a supply leaves of the strength. holds and race: while it walks, stand: while it stands, steady: if the volts did not fall. The copies
    were computed for this robot's legs; other lengths lose the same share, which is an approximation. */
export function onSupply(chart, copies, check) {
  const full = copies.length === 4 && copies.find(c => c.strength === 1)
  if (!check || !full?.holds) return chart
  const s0 = left(check.stand), s1 = Math.min(s0, left(check.walk)), f = s => holdsAt(copies, s) / full.holds, race = full.race ? holdsAt(copies, s1, 'race') / full.race : 0, cut = (v, k, bare) => v && v * k > bare ? v * k : null
  return chart.map(p => ({...p, stand: cut(p.holds, f(s0), p.bare), holds: cut(p.holds, f(s1), p.bare), race: cut(p.race, race, p.bare), steady: p.holds}))
}
/** The chart through the exact limits p: {leg, holds, race, bare} of this robot, so that the picture and the sentence name the same number. */
export const through = (chart, p) => chart.length < 2 || !p ? chart : [...chart.filter(q => Math.abs(q.leg / p.leg - 1) >= .002), p].sort((a, b) => a.leg - b.leg)
/** A first guess while somebody drags; the engine has the last word. */
export const zone = (chart, leg, mass) => { const p = between(chart, leg); return !p ? null : mass > (p.stand ?? p.holds) || (p.stand ?? p.holds) <= p.bare ? 'sinks' : mass > p.holds || p.holds <= p.bare ? 'drops' : mass > p.race ? 'doubtful' : 'race' }
export const ZONES = {sinks: 'Sinks', drops: 'Goes down when it walks', doubtful: 'Stands, walking doubtful', race: 'Worth a try'}

// ------------------------------------------------------------------ what the supply leaves

/** Volts as roughly as we know them: from a bad to a good example of the same supply, in half volts. '' when it gives up, because then nobody knows them.
    u: a moment of powerCheck(). bare: without "roughly", where the column says it. */
export function volts(u, bare) {
  if (u.shuts_down) return ''
  const [a, b] = u.range.volts, hi = b < 10 ? half(b) : Math.round(b), lo = Math.min(hi, Math.max(1, a < 10 ? half(a) : Math.round(a))), [about, roughly] = bare ? ['', ''] : ['about ', 'roughly ']
  return b < .95 ? bare ? 'under 1 V' : 'less than 1 V' : b - a < .4 ? `${about}${+u.volts_at_servo.toFixed(1)} V` : lo === hi ? `${about}${hi} V` : `${roughly}${lo} to ${hi} V`
}
/** power.js and diagnose.js name the middle of that range; the page says how wide it is. */
export const rough = (text, u) => !u ? text : text.replace(/about ([\d.]+) V (at the servos|reach the servos)(?:, \d+%(?: of (?:their strength|the strength in our table))?)?/g, (all, v, where) => volts(u) && Math.abs(v - u.volts_at_servo) < .06 ? `${volts(u)} ${where}` : all)
/** The share of the strength that is left. A supply that gives up leaves nothing: the servos reset. And below half of its volts we count a servo as off, because
    the chip inside stops: hexapods with 18 strong servos on 4 AA went down in the forum too (questions 52 and 68 of the research), though a quarter of their
    strength would have held them. Half is our choice, and a kind one. */
const alive = s => s < .5 ? 0 : Math.min(1, s)
export const left = u => u.shuts_down ? 0 : alive(u.strength)

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'], many = n => WORDS[n] || n, a = t => (/^(8|11|18)\b/.test(t) ? 'an ' : 'a ') + t
/** The supply as people would say it: "4 AA", "a 2S LiPo and a 6 V 17 A regulator". sup: from findSupply() of power.js. */
export function supplyName(sup) {
  const {kind, cells: n, parallel: p, size, volts: [, top], label} = sup.source, b = sup.between, V = v => +v.toFixed(1) + ' V', side = p > 1 ? ' side by side' : '', round = size === 'AA' || size === 'AAA'
  let t = round && kind !== 'li-ion' ? `${p > 1 ? p + ' x ' : ''}${n} ${kind === 'nimh' ? 'NiMH ' : ''}${size}` : kind === 'nimh' || kind === 'nicd' ? a(`${V(1.2 * n)} ${kind === 'nimh' ? 'NiMH' : 'NiCd'} pack`)
    : kind === '9v' ? p > 1 ? `${many(p)} 9 V blocks` : 'a 9 V block' : kind === 'li-ion' ? n > 1 && p > 1 ? `${p} x ${n} ${size || 'Li-ion'} cells` : `${many(n * p)} ${size || `Li-ion cell${n * p > 1 ? 's' : ''}`}${side}`
    : kind === 'lipo' || kind === 'life' ? p > 1 ? `${many(p)} ${n}S packs${side}` : `a ${n}S ${kind === 'lipo' ? 'LiPo' : 'LiFe'}` : kind === 'arduino' || b.kind === 'arduino' && kind === 'usb' ? 'the 5 V pin of the Arduino'
    : {powerbank: a(`${Math.abs(top - 5) > .3 ? V(top) + ' ' : ''}power bank`), charger: 'a USB charger', usb: 'a USB port', bench: a(`${V(top)} lab supply`)}[kind] || a(`${V(top)}${label ? ` ${label} A` : ''} adapter`)
  if (/^(buck|bec|boost)$/.test(b.kind)) { const what = `${b.volts ? V(b.volts) + ' ' : ''}${b.amps ? b.amps + ' A ' : ''}${b.kind === 'boost' ? 'booster' : 'regulator'}`; t += ` and ${b.count > 1 ? `${many(b.count)} ${what}s` : a(what)}` }
  if ((b.kind === 'arduino' || b.also === 'arduino') && !/Arduino/.test(t)) t += ' through the Arduino'
  if (b.kind === 'breadboard' || b.also === 'breadboard') t += ' through a breadboard'
  return t + (sup.per ? `, one for every ${sup.per} servos` : '')
}

/** How it does with this much of the strength left while it stands and while it walks. level: what the engine says about standing, if it was asked.
    fed_level in limits.py of the tool is the same sum. */
export function fedLevel(res, stand, walk, level) {
  const carries = (share, what) => share > 0 && holdsAt(res.copies, share, what) * 1.001 >= res.mass
  level ||= !carries(stand) ? 'sinks' : carries(stand, 'race') ? 'race' : 'doubtful'
  if (level !== 'sinks' && walk < .97 * stand && !carries(walk)) return 'drops'
  return level === 'race' && !carries(walk, 'race') ? 'doubtful' : level
}
/** Servos and supply together. res: limits() at the strength that is left while it stands. check: powerCheck(), with `peak` beside it if somebody asked for that moment.
    -> {id: 'sinks' | 'drops' | 'doubtful' | 'race', alone: the same if the volts did not fall, best, worst: with a very good and with a poor example of this supply} */
export function judge(res, check = null) {
  if (!check) return {id: res.level, alone: res.level}
  const all = res.copies.length === 4, ends = (c, i) => fedLevel(res, ...[c.stand, c.walk].map(u => alive(u.range.strength[i])))      // the lower end of the amps decides, the upper one only warns
  let id = !left(check.stand) ? 'sinks' : all ? fedLevel(res, left(check.stand), left(check.walk), res.level) : res.level
  if (all && check.peak?.shuts_down && id !== 'sinks') id = 'drops'
  if (id === 'race' && check.verdict === 'no') id = 'doubtful'
  return {id, alone: all ? fedLevel(res, 1, 1) : id, ...all && {best: ends(check, 1), worst: ends(check.most, 0)}}
}

/** Without a battery we count with the volts of the servo table, and many feed their servos 5 V. share: what is left of the strength then. -> {id, holds} */
export const atFive = (res, share) => res.copies.length === 4 ? {id: fedLevel(res, share, share), holds: holdsAt(res.copies, share)} : null
/** What goes wrong with the supply. when: the moment. -> {brief: for the line under the robot, long: for the answer} */
function strain({check: c, quick: q, sup}, when) {
  const u = c[when], b = sup.between, reg = u.limit === 'regulator', two = reg && b.count > 1, need = q ? q.volts : null, k = sup.source.kind
  const asks = !q ? '' : when === 'stand' ? `Standing alone pulls ${amps((q.stand_range || [q.stand])[0])} or more. ` : `Walking pulls ${amps(q[when][0])} or more. `
  const giver = reg ? b.kind === 'arduino' ? 'the Arduino' : two ? 'the regulators' : 'the regulator' : {powerbank: 'the power bank', charger: 'the charger', usb: 'the USB port', arduino: 'the Arduino', adapter: 'the adapter', bench: 'the lab supply'}[k] || 'the battery'
  const most = amps(u.amps < 1 ? u.amps : u.amps < 5 ? Math.floor(2 * u.amps) / 2 : Math.floor(u.amps))      // never rounded up
  if (u.shuts_down) return {brief: `${giver} give${two ? '' : 's'} up at about ${most}`, long: `${asks}${cap(giver)} give${two ? '' : 's'} about ${most}, then ${two ? 'they limit or switch' : 'it limits or switches'} off and the servos reset.`}
  const name = supplyName(sup)
  return {brief: `${name.length < 16 ? cap(name) + ': ' : ''}${volts(u)}${name.length < 16 ? '' : ' at the servos'}${need ? `, they need ${need}` : ''}`, long: `${asks}Under that load ${volts(u)} are left at the servos${need ? `, and they need ${need} V` : ''}.${u.limit === 'wires' ? ' A good part is lost in wires and contacts.' : ''}`}
}
/** The same supply can be better or worse than the middle that we count with. Said only where that changes the answer. */
function spread(j, sup) {
  const s = sup.source, b = sup.between, small = /^(alkaline|nimh|li-ion|9v)$/.test(s.kind), label = /^(buck|bec|boost)$/.test(b.kind) ? b.amps && `A regulator that really gives ${b.count > 1 ? 'the amps on its label' : `its ${b.amps} A`}` : !s.cells && s.label && `One that really gives its ${s.label} A`
  const good = label || (small ? 'Fresh, very good cells' : s.cells ? 'A very good, full battery' : 'A very good one'), [bad, plural] = small ? ['Old or nearly empty cells', true] : [s.cells ? 'A nearly empty battery' : 'A poor one', false]
  if (RANK[j.id] < 2 && RANK[j.best] > 1) return `${good} may just keep it up.`
  if (j.id === 'drops' && j.worst === 'sinks' && s.cells) return `With ${low(bad)} it sinks at once.`
  if (RANK[j.id] > 1 && RANK[j.worst] < 2) return `${bad} let${plural ? '' : 's'} it go down.`
  if (j.id === 'race' && j.worst === 'doubtful') return `${bad} leave${plural ? '' : 's'} little for walking.`
  return ''
}
const low = t => /^[A-Z] ?[a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t, given = v => amps(v < 1 ? v : v < 5 ? Math.floor(2 * v) / 2 : Math.floor(v))      // what a supply gives is never rounded up
const RANK = {sinks: 0, drops: 1, doubtful: 2, race: 3}, down = id => RANK[id] < 2

// ------------------------------------------------------------------ the one sentence

/** One state, one name: in the badge, in the sentence, under the robot, in a forum. */
export const STATE = {danger: 'Do not connect this', sinks: 'Sinks', drops: 'Goes down when it walks', hot: 'Stands, but overheats', doubtful: 'Stands, walking doubtful', tight: 'Stands, if the supply is good', race: 'Stands, worth a try', stands: 'Stands'}
/** What can burn or break, in short: the kind of it, a headline, a few words for the line under the robot. */
function risk(text, {check: c, sup, servo}) {
  const v = /([\d.]+) V/.exec(text)?.[1], most = /may get ([\d.]+) V/.exec(text)?.[1], pull = amps(c.walk.battery_amps)
  return /^Too many volts/.test(text) ? [`${v} V is too much for ${/ servos?$/.test(servo) ? 'these servos' : servo}.`, `${v} V, and they take ${most} V at most`] : /Arduino/.test(text) ? ['Servo current must not run through the Arduino.', 'the servo current runs through the Arduino']
    : /breadboard/.test(text) ? ['Too many amps for a breadboard.', `up to ${amps(c.most.walk.amps)} through a breadboard`] : /battery/.test(text) ? [`Too many amps for ${sup.source.cells ? 'this battery' : 'this supply'}.`, `walking pulls ${pull} or more out of a battery made for ${amps(sup.source.amps_max)}`] : [text, 'it can burn or break something']
}

const wordy = b => /^(Sesame|Spot Micro)/.test(b.noun) ? b.noun : 'this ' + b.noun,
  /** '12 MG996R', '12 servos of 20 kg cm', '12 of your servos' */
  count = (n, name) => / kg cm servo$/.test(name) ? `${n} servos of ${name.replace(/ servo$/, '')}` : name === 'My servo' ? `${n} of your servos` : `${n} ${name}`
// what "worth a try" means. border: the share of their strength that just standing takes, set from 64 robots trained in simulation. below: 40 fresh ones, drawn after the border was
// set; above: those of the 64 beyond it. Many of them had pulled their feet in before they learned, as the race does; stay: 22 more with their legs out to the side whose
// feet stayed where they were, at or below the border. From references/limits.md of the skill
export const TRAINED = {border: .37, below: {of: 40, walked: 37}, above: {of: 25, walked: 14}, stay: {of: 22, walked: 22}}
/** What became of simulated robots with as much or as little left, for a robot on steady volts. */
export function precedent(r, id) {
  if (r.feet < 3 || posts(r) || !r.load || !/^(race|doubtful|hot)$/.test(id) || r.check && RANK[r.id] < RANK[r.alone]) return ''
  const few = r.load > TRAINED.border, stay = r.out && !few, {of, walked} = few ? TRAINED.above : stay ? TRAINED.stay : TRAINED.below
  return `Of ${of} simulated robots with ${few ? 'so little' : 'this much'} strength left${stay ? ', whose feet stayed out,' : ''} ${walked === of ? 'all' : walked} learned to walk${few ? ', none without problems' : ''}.`
}
/** On this supply it stands and walking is worth a try, but a poor example of the same supply lets it go down: then the lamp is not green. */
export const depends = r => !!r.check && r.check.verdict !== 'danger' && r.id === 'race' && RANK[r.worst] < 2
/** Its legs stand like posts: the servos carry next to nothing, however heavy it gets. Sesame is such a robot. Then the limit of standing says nothing about a payload, and the page shows none. */
export const posts = r => !!r.max?.holds && !!r.max.race && (r.max.race > .95 * r.max.holds || r.max.holds > 50 * r.mass) && r.load < .05
/** r: {body, count, servo: name, strength, total, leg (both null: ours), mass, at: leg in use, or how far out the feet stand if `out`, feet, load, max, gets_up, volts: those of the servo table, or null, five: atFive() or null, id, alone, best, worst (from judge()), check, quick, sup: the supply or null}
    least: the shortest legs that lift this body. -> {id: key of STATE, badge, head, more, extra, brief, ours}. brief: the reason in a few words; extra: more in short, for a page whose chart shows the two limits.
    Two limits, never one: what holds standing still is far more than what can walk, and a single number would be read as "fine". */
export function sentence(r) {
  const it = wordy(r.body), who = `${count(r.count, r.servo)}${r.strength < .995 ? ` with ${pct(r.strength)} of their strength` : ''}${r.volts && !r.sup ? ` at ${r.volts} V` : ''}`, {holds, race} = r.max || {}, legs = r.out ? `with its feet ${cm(r.at)} out` : `with ${cm(r.at)} legs`, more = [], two = r.feet < 3, c = r.check, sized = r.total || r.body.preset || r.body.yours
  const upTo = holds ? `about ${kg(holds)}` : '', easy = posts(r), still = easy ? 'Its legs stand like posts, so its servos carry almost nothing.' : `${who} hold up to ${upTo} ${legs}, standing still.`, room = two ? 'On two legs balance decides, and standing says nothing about that: only the race shows it.' : easy ? 'That says little about walking. Only the race shows it.' : race ? `For walking keep it under ${kg(race)}.` : 'Even at its lightest there is little left for walking.'
  const ours = r.body.preset || r.body.yours ? '' : !r.total && !r.leg ? `Our size, not yours: ${r.out ? `feet ${cm(r.at)} out from the servos that lift them` : `${cm(r.at)} legs`}, ${exact(r.mass)}.` : !r.total ? `The weight is ours, not yours: ${exact(r.mass)}.` : !r.leg ? r.out ? `How far out the feet stand is ours, not yours: ${cm(r.at)}.` : `The leg length is ours, not yours: ${cm(r.at)}.` : ''
  const danger = c?.verdict === 'danger' && c.dangers?.length ? risk(c.dangers[0], r) : null, fed = c && RANK[r.id] < RANK[r.alone], hot = !fed && r.id === 'doubtful' && r.load > .5, on = r.sup ? `On ${supplyName(r.sup)}${/,/.test(supplyName(r.sup)) ? ',' : ''}` : ''
  const id = danger ? 'danger' : hot ? 'hot' : depends(r) ? 'tight' : r.id === 'race' && two ? 'stands' : r.id, heat = `Just standing at ${exact(r.mass)} takes ${pct(r.load)} of their strength: they overheat within minutes.`
  const less = []                             // said in the long answer only
  let head, brief
  if (danger) {                               // first what can burn; then what the servos could do on something else
    [head, brief] = danger
    if (holds) less.push(`On a supply that fits, ${still} ${room}`); more.push(holds ? less[0] : `And ${who} are too weak for ${it}, on any supply.`)
  } else if (fed) {                           // the supply decides, not the servos
    const when = r.id === 'sinks' ? 'stand' : c.walk.shuts_down || !c.peak?.shuts_down ? 'walk' : 'peak', w = strain(r, when)
    head = r.id === 'sinks' ? `${on} ${it} sinks.` : r.id === 'drops' ? `${on} ${it} goes down when it walks.` : `${on} ${it} stands, but has little left for walking.`
    brief = w.brief; less.push(spread(r, r.sup), r.alone === 'race' ? easy ? 'The servos are strong enough for standing: its legs stand like posts.' : `The servos are strong enough: with steady volts they hold up to ${upTo}, standing still.` : `Steady volts alone do not save it: even then ${r.alone === 'doubtful' ? 'little is left for walking' : 'it is too heavy'}.`); more.push(w.long, ...less)
  } else if (!holds && r.load < .5) {         // its servos hardly work, and still it does not stand: the body lies on the floor
    head = `${cap(legs)} ${it} does not get off the floor.`; brief = r.out ? 'its body lies on the floor' : 'the legs are too short for this body'
    more.push(`Its belly or its servos touch the ground, so strength does not matter here. ${r.out ? 'Closer to the body the feet lift it.' : `Is that the whole leg, upper and lower part?${r.least ? ` This body needs legs of about ${cm(r.least)} or more.` : ''}`}`)
  } else if (holds === null || holds === undefined) {
    head = `${who} are too weak for ${it}.`; brief = 'the bare legs are too much already'; more.push(`They cannot even hold up the bare legs and servos ${legs}. ${r.out ? 'Feet closer to the body' : 'Shorter legs'} or stronger servos.`)
  } else if (r.id === 'sinks') {
    brief = `${exact(r.mass)}, they hold about ${kg(holds)}`
    if (sized) { head = `At ${exact(r.mass)} ${it} sinks.`; more.push(still) } else { head = `${who} are too weak for ${it}.`; more.push(`They hold it only up to ${upTo} ${legs}. ${ours ? 'Ours' : 'It'} weighs ${exact(r.mass)} and sinks.`) }
  } else {
    brief = hot ? `standing takes ${pct(r.load)} of their strength` : r.id === 'doubtful' && race ? `${exact(r.mass)}, for walking under ${kg(race)}` : r.id === 'doubtful' ? 'little left for walking' : easy ? 'its servos carry almost nothing' : `${who.replace(/ at [\d.]+ V$/, '')} hold ${upTo}`
    if (id === 'tight') { head = `${on} ${it} stands, if ${r.sup.source.cells ? /^(AA|AAA|18650|21700|14500)$/.test(r.sup.source.size) ? 'the cells are good' : 'the battery is good and full' : 'it really gives what it promises'}.`; more.push(still, room) }
    else if (c && r.id === 'race') { head = `${on} ${it} stands${two ? '' : ', and walking is worth a try'}.`; more.push(still, room) }
    else if (!sized) { head = `${who} hold ${it} up to ${upTo}, standing still.`; more.push(room, hot ? heat : '') }
    else { head = hot ? `At ${exact(r.mass)} ${it} stands, but its servos overheat.` : r.id === 'doubtful' ? `At ${exact(r.mass)} ${it} stands, but has little left for walking.` : two ? `At ${exact(r.mass)} ${it} stands.` : `At ${exact(r.mass)} ${it} stands, and walking is worth a try.`; more.push(still, room, hot ? heat : '') }
    if (c) {                                  // the supply does not decide: one sentence about it
      const poor = c.verdict === 'no', hard = [c.most.stand, c.most.walk, c.most.peak].find(u => u.shuts_down)
      more.push(c.verdict === 'ok' ? `The servos get ${volts(c.most.walk)} while it walks, and that is enough.` : poor ? strain(r, 'walk').long : `The supply: ${low(rough(c.why, c.most.walk))}`, /weak or empty one is not enough|Many do not/.test(c.why) ? '' : spread(r, r.sup))
      if (id === 'tight' && hard && r.quick) brief = `walking takes ${span(r.quick.walk)}, it gives about ${given(hard.amps)}`; else if (id === 'tight' || !hot && r.id === 'race') brief = c.most.walk.shuts_down ? brief : `${volts(c.most.walk)} at the servos`
    }
  }
  if (!c && r.five && RANK[r.five.id] < RANK[r.id]) more.push(r.five.id === 'sinks' ? `On 5 V it sinks: then they hold about ${kg(r.five.holds)}.` : 'On 5 V little is left for walking.')
  if (r.gets_up === false && !danger && !down(r.id)) more.push('It holds this pose, but it cannot get up by itself: lift it onto its feet, also after every fall.')
  if (c && !danger && !fed && down(r.id) && c.verdict === 'no') more.push('And this supply is too weak as well.')
  if (r.unread) more.push('The battery is not counted: we could not read it, and that is not an all-clear.')
  if (r.sup && !c) more.push('We do not know how many volts and amps this servo needs, so we cannot check the supply. That is not an all-clear.')
  return {id, badge: STATE[id], level: id === 'race' || id === 'stands' ? 'race' : id === 'doubtful' || id === 'hot' || id === 'tight' ? 'doubtful' : 'sinks', head, brief, more: more.filter(Boolean).join(' '), extra: more.filter(t => t && (easy || t !== still && t !== room) && !less.includes(t)).join(' '), ours, honest: precedent(r, id) || 'Simulated in this pose.'}
}

/** The answer of the page to "Will these servos carry your robot?": yes, no, or only to stand, and why. s: sentence(r). -> {word, rest, level} */
export function verdict(r, s = sentence(r)) {
  const race = r.max?.race, walk = race ? `To walk, it may weigh up to ${kg(race)}.` : 'Little strength is left for walking.', fed = r.check && RANK[r.id] < RANK[r.alone], on = r.sup ? supplyName(r.sup) : '', say = (word, rest) => ({word, rest, level: s.level})
  if (/^(danger|sinks|drops)$/.test(s.id)) return say('No.', s.head)
  if (s.id === 'hot') return say('No.', 'It stands, but its servos overheat.')
  if (s.id === 'doubtful') return say('Only to stand.', fed ? `On ${on} little strength is left for walking.` : walk)
  if (s.id === 'tight') return say('Yes,', s.head.split(', ').at(-1))
  if (s.id === 'stands') return say('Yes, to stand.', 'On two legs balance decides, and only learning shows that.')
  return say('Yes.', posts(r) ? 'Its legs stand like posts, so its servos carry almost nothing.' : walk)
}

/** The heaviest total that holds with only a share of the strength, from the copies of limits(); what: 'race' for the heaviest that is worth a race. Below the weakest of them a straight line to nothing. */
export function holdsAt(copies, share, what = 'holds') {
  const P = [...copies.map(c => [c.strength, c[what] || 0]), [0, 0]].sort((a, b) => a[0] - b[0]), i = P.findIndex(p => p[0] >= share)
  if (i <= 0) return i ? P.at(-1)[1] : 0
  const [a, b] = [P[i - 1], P[i]]
  return a[1] + (b[1] - a[1]) * (share - a[0]) / (b[0] - a[0])
}
/** The other way round: what one servo has to lift so that this weight stands, and so that walking is worth a try, in grams at 10 cm. copies: from limits(), listed: what the
    servo lifts by our table, in N m. null where not even a servo as listed is enough. A bottle of water shows it, before somebody buys twelve. */
export function passMark(copies, mass, listed) {
  const need = what => { if (holdsAt(copies, 1, what) < mass) return null; let a = 0, b = 1; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (holdsAt(copies, m, what) < mass) a = m; else b = m } const g = b * listed / 9.81 * 1e4; return g < 100 ? Math.ceil(g / 5) * 5 : Math.ceil(g / 10) * 10 }
  return copies.length === 4 && mass ? {stand: need('holds'), walk: need('race')} : null
}
/** Asked for less than the servos and the legs weigh? */
export const tooLight = (total, bare) => total && bare && total < bare * .995 ? `The servos and legs alone weigh about ${exact(bare)}, so ${exact(total)} is not possible. The picture shows ${exact(bare)}.` : ''

// ------------------------------------------------------------------ power

/** The most a servo takes, and the volts to give it: what power.js advises, so that the page has one number for it. limit: voltsLimit() of power.js. */
export const bestVolts = (s, limit) => Math.min(limit.volts, s.volts >= 6 ? s.volts : limit.volts > 6 ? 6 : 5)
const ADVICE = /gives ([\d.]+) V and ([\d.]+) A/, advised = c => c?.fix.find(x => ADVICE.test(x))
/** What to buy, with the volts and amps of the advice, if there is one: a page with two numbers for one thing helps nobody. s: the servo, limit: voltsLimit(s),
    q: quickPower(), c: powerCheck() or null -> {value, note} */
export function regulator(s, limit, q, c) {
  const m = ADVICE.exec(advised(c) || ''), v = m ? +m[1] : bestVolts(s, limit), k = v / q.volts, V = x => +x.toFixed(1) + ' V', more = Math.floor(20 * (strengthAt(s, v) - 1) + 1e-9) * 5
  return {value: `${V(v)}, at least ${m ? m[2] + ' A' : amps(q.regulator)}`, note: more > 0 ? `At ${V(v)} they are about ${more}% stronger than at ${V(q.volts)}, and stalled they pull up to ${amps(q.stall * k)}.` : ''}
}
/** The same for another number of servos: a walking robot has as many as it has. */
export function forCount(q, k) {
  if (!q || k === 1) return q
  const x = v => +(v * k).toFixed(2), peak = q.peak.map(x), most = Math.min(Math.max(peak[1], x(q.walk[1]) / .7, .55 * q.stall * k), q.stall * k)
  return {...q, stand: x(q.stand), ...q.stand_range && {stand_range: q.stand_range.map(x)}, walk: q.walk.map(x), peak, stall: x(q.stall), regulator: most > 2 ? Math.ceil(most - 1e-9) : Math.ceil(2 * most - 1e-9) / 2}
}
/** How long it walks: from the upper end of the amps on a poor battery to the lower end on a good one. '' for a supply that is no battery or that lets it go down. */
export function lasts(c) {
  const b = c?.walk.range.minutes?.[1], a = (c?.most.walk.range.minutes || c?.walk.range.minutes)?.[0], r = m => m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5
  return !b || !/^(ok|tight)$/.test(c.verdict) ? '' : r(a) === r(b) ? `about ${r(b)} minutes` : `about ${r(a)} to ${r(b)} minutes`
}
/** "12 MG996R on a 9 A converter": one of realRobots() of power.js. */
export const runsOn = r => `${r.n} ${r.servo} on ${r.runs}`
/** The table of the page: [{what, amps, note, volts, bad}]. q: quickPower(), c: powerCheck() or null. */
export function powerTable(q, c) {
  // u: at the upper end of the amps, least: at the lower one. The volts span both
  const row = (what, u, a, note = '', least = u) => ({what, amps: a, note, volts: !u ? '' : least.shuts_down ? 'gives up' : u.shuts_down ? 'may give up' : volts({...u, range: {volts: [u.range.volts[0], least.range.volts[1]]}}, true), bad: !!u && (u.shuts_down || u.strength < .7)}), m = c?.most
  if (!q) return c ? [row('Standing', m.stand, '', '', c.stand), row('Walking', m.walk, '', '', c.walk), row('All at once', c.start_up, '')] : []
  // all servos blocked at once is what makes people give up. Only a battery that is there has to be held against it
  const notes = [q.peak && amps(q.peak[1]) !== amps(q.walk[1]) && `peaks up to ${amps(q.peak[1])}`, lasts(c) && `runs ${lasts(c)}`].filter(Boolean).join('; ')
  return [row('Standing', m?.stand, q.stand_range ? span(q.stand_range) : `about ${amps(q.stand)}`, '', c?.stand), row('Walking', m?.walk, span(q.walk), notes, c?.walk), ...c ? [row('All at once', c.start_up, amps(q.stall), 'starting, or stalled')] : []]
}
/** The supply that power.js would buy, as a text that the field understands; '' if there is nothing to buy. typed: what stands in the field now, find: findSupply. */
export function better(c, typed, find) {
  const t = advised(c), m = t && ADVICE.exec(t), pack = t && /a (\d)S LiPo of about (\d+) mAh/.exec(t)
  if (!m) return ''
  if (/Use a supply that gives/.test(t)) return `${m[1]} V ${m[2]} A adapter`
  const bits = typed.split(/\s*(?:[,;+]|\b(?:through|via|with|straight|and|into|off|over|from|on)\b)\s*/i), own = pack ? `${pack[1]}S LiPo ${pack[2]} mAh` : bits.map((_, i) => bits.slice(0, bits.length - i).join(' ')).find(x => find(x)?.between.kind === 'straight')      // the battery without what stood behind it
  const text = own && `${own} through a ${m[1]} V ${m[2]} A BEC`
  return text && find(text) ? text : ''
}
/** A battery for somebody who has none yet, and the care it needs. c: powerCheck() of any weak supply, because its advice is what we want. -> {value, care, text for the field} or null */
export function shopping(c, find) {
  const m = /a (\d)S LiPo of about (\d+) mAh/.exec(advised(c) || ''), care = c.fix.find(x => /^A LiPo needs care/.test(x))
  return m && care ? {value: `${m[1]}S LiPo, about ${m[2]} mAh`, care, text: better(c, '', find)} : null      // never a LiPo without its fuse and charger
}
/** An advice in two parts: what to do, and the small print. */
/** A stronger servo on this supply. a: the amps it takes at least; falls: the robot goes down already. If it stands today, the stronger one makes it worse. */
export const noHelp = (name, doing, a, falls) => ({text: `Stronger servos would ${falls ? 'change nothing' : 'make it worse'}.`, fine: `${name} on this supply: ${doing} asks for ${amps(a)} or more, and ${falls ? 'it goes down too' : 'then it goes down'}.`})
export const parts = t => { const m = /^(.+?[.:])\s+(?=[A-Za-z])(.+)$/.exec(t); return m && m[1].length > 24 ? [m[1], m[2]] : [t, ''] }

/** The first question, the dog of the front page, and its answer, so that it is there before the physics is. make_answers.mjs renews it; lab.test.mjs computes
    it again and prints the new line if the engine or the dog has changed. leg: upper + lower part, m; res.leg counts every link. */
export const FIRST = {"ask":{"servo":"DS3235","total":2.8,"leg":0.205},"res":{"servo":"DS3235","basis":"measured","mass":2.8,"leg":0.2498,"level":"race","load":0.242,"joint":"hind2_L","gets_up":true,"says":["In simulation 12 DS3235 hold this robot up to 7.33 kg in all with 25 cm legs. Yours, at 2.80 kg, has enough left to make a race worthwhile."],"max_kg":{"holds":7.334,"race":4.044},"copies":[{"strength":1,"holds":7.334,"race":4.044},{"strength":0.7,"holds":5.635,"race":2.909},{"strength":0.5,"holds":4.373,"race":2.124},{"strength":0.3,"holds":2.869,"race":1.356}],"chart":[{"leg":0.1499,"holds":13.697,"race":7.198,"bare":0.878},{"leg":0.1999,"holds":9.655,"race":5.222,"bare":0.916},{"leg":0.2498,"holds":7.334,"race":4.044,"bare":0.954},{"leg":0.2998,"holds":5.751,"race":3.258,"bare":0.991},{"leg":0.3497,"holds":4.544,"race":2.725,"bare":1.029},{"leg":0.3997,"holds":3.666,"race":2.294,"bare":1.067}],"posts":false},"quick":{"volts":7.4,"stand":4.84,"stand_range":[1.69,4.84],"walk":[7.35,9.84],"peak":[10.46,16.36],"stall":34.1,"regulator":19,"cells":3,"notes":["An estimate. The shares for walking come from 51 trained walks of 8 robots in simulation; nobody measured a real one."]}}

// ------------------------------------------------------------------ an answer for a forum

/** At most seven plain lines and the link, readable in any forum. s: sentence(), r: as there, copies: from limits(), basis: servoLine(), tips: [text] */
export function forumText({r, s, copies = [], power, basis, tips = [], url}) {
  const weak = posts(r) ? [] : copies.filter(c => c.strength < 1), who = r.body.preset ? r.body.name : r.body.noun, own = s.ours ? !r.total && !r.leg ? " (itwalks' own size, not yours)" : !r.total ? ' (the weight is a guess)' : r.out ? ' (how far out the feet stand is a guess)' : ' (the leg length is a guess)' : ''
  return [`${cap(who)}, ${count(r.count, r.servo).replace(/^(\d+) (?!servos of|of your)/, '$1 x ')}${r.sup ? ` on ${supplyName(r.sup)}` : ''}, ${r.out ? `feet ${cm(r.at)} out from the servos that lift them` : `${cm(r.at)} legs`}, ${exact(r.mass)} in all${own}.`,
    ...r.check?.dangers?.length ? r.check.dangers : [], `${s.head} ${s.more}`,
    ...tips.length ? ['What would help: ' + tips.map(line).join(' ')] : [],
    ...weak.length ? ['If the servos are cheap or fake ones: ' + weak.map(c => `${c.holds ? `up to ${kg(c.holds)}` : 'too weak'} at ${pct(c.strength)} strength`).join(', ') + '.'] : [],
    ...power ? [`Current${r.servos ? ` of ${r.servos} servos` : ''}, an estimate: standing ${power.stand_range ? span(power.stand_range) : amps(power.stand)}, walking ${span(power.walk)}, all stalled ${amps(power.stall)}.`] : [],
    `This is a simulation (itwalks). ${s.honest.replace(/^Simulated in this pose\.\s*/, '')} ${r.servo}: ${line(basis)}`, url].join('\n')
}

