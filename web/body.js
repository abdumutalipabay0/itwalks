/* A robot from a few sliders: takes a robot.json and stretches it. Knows nothing about the page.  (MIT) */
import {SERVOS} from './engine.js'

const r4 = v => Math.round(v * 1e4) / 1e4, scale = (v, k) => Array.isArray(v) ? v.map(x => typeof x === 'number' ? r4(x * k) : x) : v
const isVec = v => Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number'), len = v => Math.hypot(...v)
export const MAX_SERVOS = 40

/** Limbs that are pairs of the same leg, front to back: their number can change. */
export function legPairs(base) {
  const all = Array.isArray(base?.limbs) ? base.limbs : [], used = new Set(all.map(l => l?.on).filter(Boolean)), like = l => JSON.stringify(l.links.map(k => [k.axis, !!k.to, !!k.foot]))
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
    l.links.forEach((q, j) => { for (const f of ['to', 'from']) if (isVec(A.links[j][f]) && isVec(B.links[j][f])) q[f] = mix(A.links[j][f], B.links[j][f], u) })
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

/** Lengths in meters for the labels: the longest leg, and the body from nose to tail. */
export function measure(o) {
  let leg = 0, a = Infinity, b = -Infinity
  for (const l of o.limbs || []) if (l?.mirror) leg = Math.max(leg, (l.links || []).reduce((s, k) => s + (isVec(k?.to) ? len(k.to) : 0), 0))
  for (const s of o.body || []) { if (!s || s.ghost) continue; const x = isVec(s.at) ? s.at[0] : 0, h = isVec(s.size) ? s.size[0] / 2 : s.radius || .01; a = Math.min(a, x - h); b = Math.max(b, x + h) }
  return {leg, body: b > a ? b - a : 0}
}

/** The next servo that is clearly stronger, of the same kind if there is one. */
export function stronger(name) {
  const s = SERVOS[name]
  if (!s) return null
  const up = Object.entries(SERVOS).filter(([, x]) => x.torque > 1.4 * s.torque).sort((a, b) => a[1].torque - b[1].torque)
  return (up.find(([, x]) => x.bus === s.bus) || up[0])?.[0] || null
}
export const kgcm = s => s.torque / .0980665

/** JSON as a person would write it: short things on one line. */
export function pretty(v, tab = '', wide = 130) {
  const line = v => v === null || typeof v !== 'object' ? JSON.stringify(v) ?? 'null' : Array.isArray(v) ? `[${v.map(line).join(', ')}]` : `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${line(x)}`).join(', ')}}`
  const flat = line(v)
  if (v === null || typeof v !== 'object' || flat.length + tab.length < wide) return flat
  const t = tab + '  ', [a, b] = Array.isArray(v) ? '[]' : '{}', rows = Array.isArray(v) ? v.map(x => pretty(x, t, wide)) : Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pretty(x, t, wide)}`)
  return `${a}\n${rows.map(r => t + r).join(',\n')}\n${tab}${b}`
}
