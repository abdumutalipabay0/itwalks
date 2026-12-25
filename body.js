/* A robot from a few sliders: takes a robot.json and stretches it. Knows nothing about the page.  (MIT) */
import {SERVOS, servo, moves} from './engine.js'

const r4 = v => Math.round(v * 1e4) / 1e4, scale = (v, k) => Array.isArray(v) ? v.map(x => typeof x === 'number' ? r4(x * k) : x) : v
const isVec = v => Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number'), len = v => Math.hypot(...v)
export const MAX_SERVOS = 40

/** Limbs that are pairs of the same leg, front to back: their number can change. */
export function legPairs(base) {
  const all = Array.isArray(base?.limbs) ? base.limbs : [], used = new Set(all.map(l => l?.on).filter(Boolean)), like = l => JSON.stringify(l.links.map(k => [isVec(k.axis) && Math.abs(k.axis[2]) < 1e-3 ? 'level' : k.axis, !!k.to, !!k.foot]))
  const legs = all.filter(l => l && l.mirror && !l.on && isVec(l.at) && Array.isArray(l.links) && l.links.every(k => k && typeof k === 'object'))
  if (legs.length < 2 || legs.some(l => like(l) !== like(legs[0]) || l.links.some((_, k) => used.has((l.name ?? '') + k)))) return []
  return [...legs].sort((a, b) => b.at[0] - a.at[0])
}
/** How many pairs make sense: every pair is two or three more servos to pay for, and to teach. */
export function pairChoices(base) {
  const legs = legPairs(base)
  if (!legs.length) return []
  const each = 2 * legs[0].links.length, rest = countServos(base) - legs.length * each
  return [2, 3, 4, 5].filter(n => (n <= Math.max(4, legs.length + 1)) && rest + n * each <= MAX_SERVOS)
}
export const countServos = base => (base.limbs || []).reduce((n, l) => n + (l?.links?.length || 0) * (l?.mirror ? 2 : 1), 0)

export const neutral = base => ({pairs: legPairs(base).length, leg: 1, size: 1, load: 1, extra: 0, servo: typeof base.servo === 'string' ? servoName(base.servo) : base.servo ? 'custom' : 'MG996R', color: /^#[0-9a-f]{6}$/i.test(base.color) ? base.color : '#ed7338', name: String(base.name ?? 'robot')})
const servoName = s => Object.keys(SERVOS).find(k => k.toLowerCase() === s.toLowerCase()) || s

/** base + sliders -> a new robot.json. With neutral sliders it is the base itself, number for number. */
export function derive(base, p) {
  const o = structuredClone(base), n = neutral(base)
  if (p.name !== n.name) o.name = p.name
  if (p.color !== n.color) o.color = p.color
  if (p.servo !== n.servo) o.servo = p.servo
  const legs = legPairs(o)
  if (legs.length && p.pairs !== legs.length) pairs(o, legs, p.pairs)
  if (p.leg !== 1) for (const l of o.limbs) if (l.mirror) for (const k of l.links) for (const f of ['to', 'from']) if (k[f]) k[f] = scale(k[f], p.leg)
  if (p.size !== 1) {
    for (const s of o.body) for (const f of ['size', 'at', 'to', 'from', 'radius', 'length', 'width']) if (s[f] !== undefined) s[f] = Array.isArray(s[f]) ? scale(s[f], p.size) : r4(s[f] * p.size)
    for (const l of o.limbs) { if (l.at) l.at = scale(l.at, p.size); if (!l.mirror) for (const k of l.links) for (const f of ['to', 'from']) if (k[f]) k[f] = scale(k[f], p.size) }      // a spine or a tail belongs to the body
  }
  if (p.load !== 1) for (const s of o.body) if (!s.ghost) { if (s.mass !== undefined) s.mass = r4(s.mass * p.load); else s.density = r4((s.density ?? 600) * p.load) }
  return carry(o, p.extra)
}
const tiny = ref => servo(ref || 'MG996R').mass < .03, sizes = new Map()
/** The body for servos of this size. Nobody builds a hexapod with 19 cm legs on 9 g servos: on the small ones it comes with legs and body of two thirds, on the big ones half as large
    again. What it carries changes less than that would say, because boards and batteries do not shrink. This is only where we start, until somebody gives a size. With 18 MG90S it
    makes 640 g with the feet 6 cm out; a builder who measured his has 650 to 700 g and 6 cm. The same question gives the same object. */
export function fitted(robot, ref) {
  const was = tiny(robot.servo), now = tiny(ref)
  if (was === now) return robot
  if (!sizes.has(robot)) sizes.set(robot, derive(robot, {...neutral(robot), ...now ? {leg: .68, size: .68, load: .45} : {leg: 1.5, size: 1.5, load: 2}}))
  return sizes.get(robot)
}
/** The middle of its back: on top of the biggest part of the body. */
export function deck(robot) {
  const solid = robot.body.filter(s => !s.ghost), vol = s => isVec(s.size) ? s.size[0] * s.size[1] * s.size[2] : (s.radius || .01) ** 3, big = solid.reduce((a, b) => vol(b) > vol(a) ? b : a, solid[0])
  const [x, y, z] = big?.at || [0, 0, 0], top = isVec(big?.size) ? big.size[2] / 2 : big?.radius || 0
  return [x, y, z + top]
}
/** The robot with `kg` more on its back: a flat grey block, as heavy for its size as a battery. */
export function carry(robot, kg) {
  if (!kg) return robot
  const o = structuredClone(robot), a = Math.cbrt(kg / 2000 / 1.2), [x, y, z] = deck(o)
  o.body.push({shape: 'box', at: [r4(x), r4(y), r4(z + .3 * a)], size: [r4(2 * a), r4(a), r4(.6 * a)], mass: r4(kg), color: '#545e6e'})
  return o
}

const PLACES = {2: ['front', 'back'], 3: ['front', 'mid', 'back'], 4: ['front', 'second', 'third', 'back'], 5: ['front', 'second', 'third', 'fourth', 'back']}
/** More or fewer legs: place them evenly between the first and the last, and make room in the body. */
function pairs(o, legs, n) {
  const m = legs.length, long = Math.max(1, (n - 1) / (m - 1) * .8), mix = (a, b, u) => a.map((v, i) => r4(v * (1 - u) + b[i] * u))
  const taken = o.limbs.filter(l => !legs.includes(l)).map(l => l.name), names = PLACES[n]?.some(x => taken.includes(x)) === false ? PLACES[n] : Array.from({length: n}, (_, i) => 'pair' + (i + 1))
  const made = Array.from({length: n}, (_, i) => {
    const x = i / (n - 1) * (m - 1), k = Math.min(m - 2, Math.floor(x)), u = x - k, A = legs[k], B = legs[k + 1], l = structuredClone(u < .5 ? A : B)
    l.name = names[i]; l.at = mix(A.at, B.at, u); l.at[0] = r4(l.at[0] * long)
    l.links.forEach((q, j) => { for (const f of ['to', 'from', 'axis']) if (isVec(A.links[j][f]) && isVec(B.links[j][f])) q[f] = mix(A.links[j][f], B.links[j][f], u) })
    return l
  })
  const first = o.limbs.indexOf(legs[0]), rest = o.limbs.filter(l => !legs.includes(l))
  rest.splice(Math.min(first < 0 ? 0 : first, rest.length), 0, ...made); o.limbs = rest
  if (long === 1) return
  const big = o.body.filter(s => isVec(s.size)).sort((a, b) => b.size.reduce((x, y) => x * y) - a.size.reduce((x, y) => x * y))[0]
  if (!big) return
  const half = big.size[0] / 2, c = big.at?.[0] || 0
  for (const s of o.body) if (s !== big && isVec(s.at)) { const x = s.at[0] - c; s.at[0] = r4(Math.abs(x) > .5 * half ? s.at[0] + Math.sign(x) * (long - 1) * half : c + x * long) }      // the head stays at the front
  big.size[0] = r4(big.size[0] * long)
}

/** Lengths in meters. leg: the longest leg as people measure it, upper plus lower leg, without a first piece that only goes out to the side. all: with that piece, as
    the engine counts. out: see spread(). body: from nose to tail. */
export function measure(o) {
  let leg = 0, all = 0, a = Infinity, b = -Infinity
  for (const l of o.limbs || []) if (l?.mirror) {
    const L = (l.links || []).filter(k => isVec(k?.to)), sum = L => L.reduce((s, k) => s + len(k.to), 0), folds = String(L.at(-1)?.axis); all = Math.max(all, sum(L))
    while (L.length > 1 && String(L[0].axis) !== folds && Math.abs(L[0].to[2]) < .3 * len(L[0].to)) L.shift()
    leg = Math.max(leg, sum(L))
  }
  for (const s of o.body || []) { if (!s || s.ghost) continue; const x = isVec(s.at) ? s.at[0] : 0, h = isVec(s.size) ? s.size[0] / 2 : s.radius || .01; a = Math.min(a, x - h); b = Math.max(b, x + h) }
  return {leg, all, out: spread(o), body: b > a ? b - a : 0}
}

/** A leg that stands out to the side, as spiders and hexapods have it: a first servo swings it, on a short level piece, the others lift it about one level axis.
    -> {swing, links: the lifting ones, side: the level direction across that axis, out: how far the foot stands from the servo that lifts it} or null */
function lifting(l) {
  const [swing, ...links] = l?.mirror && Array.isArray(l.links) ? l.links : [], axis = links[0]?.axis, a = isVec(axis) ? axis : {roll: [1, 0, 0], pitch: [0, 1, 0]}[axis]
  if (swing?.axis !== 'yaw' || isVec(swing.to) && Math.abs(swing.to[2]) > .3 * len(swing.to) || !a || Math.abs(a[2]) > .05 * len(a) || links.some(k => !isVec(k?.to) || String(k.axis) !== String(axis))) return null
  const n = Math.hypot(a[0], a[1]), way = links.reduce((s, k) => s + (k.to[1] * a[0] - k.to[0] * a[1]) / n, 0), k = ((way || swing.to?.[1]) < 0 ? -1 : 1) / n
  return {swing, links, side: [-a[1] * k, a[0] * k], out: Math.abs(way)}
}
/** Does it stand with its legs out to the side? Then not the length of a leg counts, but how far out the feet stand. */
export const sprawls = o => (o.limbs || []).some(lifting)
/** How far that is, m: along the floor from the foot to the servo that lifts its leg. It is the lever that the weight pulls on. */
export const spread = o => Math.max(0, ...(o.limbs || []).map(l => lifting(l)?.out || 0))
/** The same robot with its feet so far out. The legs stay as long as they are and the body as high as it is, only the angles change, as on the bench. Where the legs do not reach
    that far the body comes down, to half at the most, and from there on the legs get longer. */
export function feetAt(robot, out) {
  const was = spread(robot), o = structuredClone(robot)
  if (!was || Math.abs(out - was) < 1e-4) return robot
  for (const l of o.limbs.map(lifting)) {
    if (!l) continue
    const {links, side} = l, y = l.out * out / was, at = k => k.to[0] * side[0] + k.to[1] * side[1], drop = -links.reduce((s, k) => s + k.to[2], 0), grow = q => { if (q > 1) for (const k of links) for (const f of ['to', 'from']) if (k[f]) k[f] = scale(k[f], q) }
    const move = (k, p, z) => { const d = p - at(k); k.to = [k.to[0] + d * side[0], k.to[1] + d * side[1], z].map(r4) }
    if (links.length > 2) { grow(y / l.out); continue }                           // too many joints for one answer
    const [a, b] = links, size = k => Math.hypot(at(k), k.to[2]), knee = b && at(a) * drop + a.to[2] * l.out < 0 ? -1 : 1, share = b ? .97 : 1      // the knee stays on its side, and never gets straight
    grow(Math.hypot(y, .5 * drop) / (share * (size(a) + (b ? size(b) : 0))))
    const A = size(a), B = b ? size(b) : 0, low = Math.sqrt(Math.max(0, (share * (A + B)) ** 2 - y ** 2)), h = b ? Math.min(drop, low) : low, d = Math.hypot(y, h)
    if (!b) { move(a, y, -h); continue }
    const t = Math.atan2(-h, y) + knee * Math.acos(Math.min(1, Math.max(-1, (A * A + d * d - B * B) / (2 * A * d)))), p = A * Math.cos(t), z = A * Math.sin(t)
    move(a, p, z); move(b, y - p, -h - z)
  }
  return o
}
/** For the test of standing only: the same robot, and its feet stay where they are. The engine pulls feet in as far as its servos need it, as long as every joint keeps room for
    a step; a swinging servo close to its end has none. Standing does not load that servo. */
export function planted(robot) {
  if (!sprawls(robot)) return robot
  const o = structuredClone(robot)
  for (const l of o.limbs.map(lifting)) if (l) { const [a, b] = l.swing.range || [-45, 45]; l.swing.range = -a > b ? [a, r4(-.16 * a)] : [r4(-.16 * b), b] }
  return o
}

/** Named in at least ten question threads or README files of walking robots: servos that people really buy. */
export const popular = name => (SERVOS[name]?.seen || 0) >= 10
/** Servos that move at least `k` times as much as s, the ones to suggest first: the same kind (a bus servo needs another board), the same size (it fits the same bracket),
    one that people really use, then the weakest. */
export const stronger_ = (s, k) => Object.keys(SERVOS).filter(n => moves(SERVOS[n]) > k * moves(s)).map(n => [n, SERVOS[n]])
  .sort(([a, x], [b, y]) => (!!x.bus !== !!s.bus) - (!!y.bus !== !!s.bus) || (x.class !== s.class) - (y.class !== s.class) || popular(b) - popular(a) || moves(x) - moves(y)).map(([n]) => n)
/** The next servo that is clearly stronger, or null. */
export const stronger = name => SERVOS[name] ? stronger_(SERVOS[name], 1.4)[0] || null : null
export const kgcm = s => s.torque / .0980665

/** JSON as a person would write it: short things on one line. */
export function pretty(v, tab = '', wide = 130) {
  const line = v => v === null || typeof v !== 'object' ? JSON.stringify(v) ?? 'null' : Array.isArray(v) ? `[${v.map(line).join(', ')}]` : `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${line(x)}`).join(', ')}}`
  const flat = line(v)
  if (v === null || typeof v !== 'object' || flat.length + tab.length < wide) return flat
  const t = tab + '  ', [a, b] = Array.isArray(v) ? '[]' : '{}', rows = Array.isArray(v) ? v.map(x => pretty(x, t, wide)) : Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pretty(x, t, wide)}`)
  return `${a}\n${rows.map(r => t + r).join(',\n')}\n${tab}${b}`
}
