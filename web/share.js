/* A robot and its gait in a link. The link is written by strangers, so what comes in is size-limited, copied key by key and checked;
   nothing from it is ever used as HTML.  (MIT) */
import {Problem, SERVOS} from './engine.js'
import {countServos, MAX_SERVOS} from './body.js'

const MAX_LINK = 30000, MAX_TEXT = 200000, WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2'], MODES = ['alternate', 'together', 'free'], K = 1e4
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v), finite = (v, max = 1e4) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max
const NAME = /^[\p{L}\p{N} _.,'()+-]{1,40}$/u        // names end up in file names and in a comment of the Arduino sketch: no line breaks, no quotes

/** Is it small enough for a browser, and are its names harmless? For every robot, typed in or received. */
export function limits(o) {
  if (!isObject(o)) return
  const list = (v, n, what) => { if (Array.isArray(v) && v.length > n) throw new Problem(`${what}: ${v.length}, and this page takes ${n} at most`) }
  list(o.body, 60, 'shapes in `body`'); list(o.limbs, 24, 'limbs')
  const name = (v, what) => { if (v !== undefined && !(typeof v === 'string' && NAME.test(v))) throw new Problem(`${what} must be 1 to 40 letters, digits, spaces or . , ' ( ) + - _`) }
  name(o.name, 'the name')
  if (o.about !== undefined && !(typeof o.about === 'string' && o.about.length <= 200)) throw new Problem('`about` must be a text of at most 200 letters')
  const servo = s => { if (isObject(s)) { name(s.name, 'a servo name'); if (s.bus !== undefined && !['feetech', 'dynamixel'].includes(s.bus)) throw new Problem('servo bus must be "feetech" or "dynamixel"'); if (s.size !== undefined && !(Array.isArray(s.size) && s.size.length === 3 && s.size.every(v => finite(v, 1) && v > 0))) throw new Problem('servo size must be 3 numbers in meters') } }
  servo(o.servo)
  for (const l of Array.isArray(o.limbs) ? o.limbs : []) if (isObject(l)) {
    name(l.name, 'a limb name'); servo(l.servo); list(l.links, 12, 'links in one limb')
    for (const k of Array.isArray(l.links) ? l.links : []) if (isObject(k)) { servo(k.servo); list(k.extra, 12, 'extra shapes on one link') }
  }
  const n = Array.isArray(o.limbs) ? countServos(o) : 0
  if (n > MAX_SERVOS) throw new Problem(`${n} servos: this page teaches robots with up to ${MAX_SERVOS}. The command line tool has no such limit`)
}

const SHAPE = {shape: 'text', size: 'vec', at: 'vec', to: 'vec', from: 'vec', rotate: 'vec', radius: 'num', length: 'num', width: 'num', mass: 'num', density: 'num', color: 'text', ghost: 'flag'}
const pick = {
  text: v => typeof v === 'string' && v.length <= 200 ? v : undefined, num: v => finite(v) ? v : undefined, flag: v => typeof v === 'boolean' ? v : undefined,
  vec: v => Array.isArray(v) && v.length <= 3 && v.every(x => finite(x)) ? [...v] : undefined, axis: v => pick.text(v) ?? pick.vec(v),
  servo: v => isObject(v) ? copy(v, {torque: 'num', speed: 'num', mass: 'num', volts: 'num', amps: 'num', size: 'vec', bus: 'text', name: 'text'}) : pick.text(v),
  shape: v => isObject(v) ? copy(v, SHAPE) : undefined, shapes: v => Array.isArray(v) ? v.slice(0, 61).map(pick.shape) : undefined,
  link: v => isObject(v) ? copy(v, {...SHAPE, axis: 'axis', range: 'vec', servo: 'servo', foot: 'shape', extra: 'shapes'}) : undefined, links: v => Array.isArray(v) ? v.slice(0, 13).map(pick.link) : undefined,
  limb: v => isObject(v) ? copy(v, {name: 'text', mirror: 'flag', at: 'vec', on: 'text', color: 'text', servo: 'servo', links: 'links'}) : undefined, limbs: v => Array.isArray(v) ? v.slice(0, 25).map(pick.limb) : undefined,
}
function copy(v, keys) {
  const o = {}
  for (const [k, how] of Object.entries(keys)) if (Object.hasOwn(v, k)) { const x = pick[how](v[k]); if (x === undefined) throw new Problem(`the link has a bad value for "${k}"`); o[k] = x }
  return o
}
const clean = v => { if (!isObject(v)) throw new Problem('the link has no robot in it'); const o = copy(v, {name: 'text', about: 'text', body: 'shapes', limbs: 'limbs', color: 'text', servo: 'servo', travel: 'text'}); limits(o); return o }

// ---- the gait: whole numbers, in ten-thousandths
const ints = a => a.map(v => Math.round(v * K))
export function packGait(g) {
  const o = {f: Math.round(g.freq * K), w: ints(WAVES.flatMap(h => g[h]))}, d = g.drive
  if (MODES.includes(g.mode)) o.m = g.mode
  if (g.fb.some(r => r.some(v => v))) o.b = ints(g.fb.flat())
  if (d && (d.back || d.side || d.turn)) { o.d = ints([d.back, d.side, d.turn, d.back_speed, d.side_speed, d.turn_rate, d.curve_rate || 0]); o.s = ints(d.waves.flat(2)) }
  return o
}
export function unpackGait(o, nu) {
  if (!isObject(o)) return null
  const bad = () => { throw new Problem('the gait in the link is damaged') }, nums = (v, n, max) => Array.isArray(v) && v.length === n && v.every(x => Number.isInteger(x) && Math.abs(x) <= max * K) ? v.map(x => x / K) : bad()
  const cut = (a, n) => Array.from({length: a.length / n}, (_, i) => a.slice(i * n, i * n + n)), [freq] = nums([o.f], 1, 10), w = cut(nums(o.w, 5 * nu, 7), nu)
  if (!(freq > .05)) bad()
  const g = {...Object.fromEntries(WAVES.map((h, i) => [h, w[i]])), fb: o.b === undefined ? w[0].map(() => [0, 0, 0, 0, 0, 0]) : cut(nums(o.b, 6 * nu, 100), 6), freq, mode: MODES.includes(o.m) ? o.m : 'free'}
  if (o.d !== undefined) {
    const [back, side, turn, back_speed, side_speed, turn_rate, curve_rate] = nums(o.d, 7, 1000)
    if (![back, side, turn].every(v => v >= 0 && v <= 1)) bad()
    g.drive = {back, side, turn, back_speed, side_speed, turn_rate, curve_rate, waves: cut(cut(nums(o.s, 15 * nu, 20), nu), 5)}
  }
  return g
}

// ---- text <-> link
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
async function through(u, stream, max = Infinity) {       // stops as soon as it is too long: a small link can unpack to gigabytes
  const r = new Blob([u]).stream().pipeThrough(stream).getReader(), parts = []
  let n = 0
  for (;;) { const {done, value} = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel().catch(() => {}); throw new Problem('the robot in the link is too big') } parts.push(value) }
  const o = new Uint8Array(n); let at = 0
  for (const p of parts) { o.set(p, at); at += p.length }
  return o
}

/** {robot, gait} -> '#walk=...' */
export async function toHash(robot, gait) {
  const u = new TextEncoder().encode(JSON.stringify({v: 1, r: robot, ...gait && {g: packGait(gait)}}))
  try { return '#walk=z' + b64(await through(u, new CompressionStream('deflate-raw'))) } catch { return '#walk=j' + b64(u) }
}
/** '#walk=...' -> {robot, gait: nu => gait or null}, or null if there is no robot in the address. Throws Problem. */
export async function fromHash(hash) {
  const m = /^#walk=([jz])([\w-]*)$/.exec(hash)
  if (!m) { if (hash.startsWith('#walk')) throw new Problem('the link is not complete'); return null }
  if (hash.length > MAX_LINK) throw new Problem('the link is too long')
  let o
  try {
    let u = un64(m[2])
    if (m[1] === 'z') u = await through(u, new DecompressionStream('deflate-raw'), MAX_TEXT)
    o = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(u))
  } catch (e) { throw e instanceof Problem ? e : new Problem('the link is damaged or not complete') }
  if (!isObject(o) || o.v !== 1) throw new Problem('the link was made by another version of this page')
  const robot = clean(o.r)
  if (typeof robot.servo === 'string' && !Object.keys(SERVOS).some(k => k.toLowerCase() === robot.servo.toLowerCase())) throw new Problem('the link names a servo this page does not know')
  return {robot, gait: nu => unpackGait(o.g, nu)}
}
