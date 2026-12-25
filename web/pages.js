/* What the quiet pages share: servos.html, test-your-servo.html, known.html.  (MIT)  The upper half is plain sums and links, tested in web/test/pages.test.mjs. */
export const KG_CM = .0980665, REPO = 'https://github.com/abdumutalipabay0/itwalks'
export const kg = v => v == null ? null : (v / KG_CM).toFixed(1)
/** The notes in servos.json speak of N m, shops of kg cm: "0.86 N m" becomes "8.8 kg cm (0.86 N m)". */
export const inKg = t => t.replace(/(\d+(?:\.\d+)?) N m\b/g, (all, v) => `${kg(Number(v))} kg cm (${all})`)
/** Digits as people read them: 0.96, 7.9, 23. */
export const short = v => v >= 10 ? String(Math.round(v)) : v.toFixed(v < 1 ? 2 : 1)

/** The first number in a text. "0,6" is 0.6. */
export const number = t => { const m = /\d+(?:\.\d+)?/.exec(String(t ?? '').replaceAll(',', '.')); return m ? Number(m[0]) : null }

/** A link back into the tool with this servo. If the visitor came from there, `hash` holds his question, and only the servo in it changes. */
export function askLink(servo, hash = '') {
  const m = /^#ask=([\w%. -]+),[^,]*((?:,[^,]*){0,3})$/.exec(hash)
  return `lab.html#ask=${m ? m[1] : 'dog12'},${encodeURIComponent(servo).replaceAll('%40', '@').replaceAll('%20', '')}${m ? m[2] : ''}`
}

/** The servo in '#ask=dog12,MG996R@70%25,2kg', or ''. */
export function askServo(hash) {
  const m = /^#ask=[^,]*,([^,]*)/.exec(hash)
  if (!m) return ''
  try { return decodeURIComponent(m[1].replace(/%(?![0-9a-f]{2})/gi, '%25')).split('@')[0].slice(0, 40) } catch { return '' }
}

/** What a servo lifts, in kg cm: the best of the tries, at `arm` cm. The stick pulls too, at its middle. null: not enough numbers yet. */
export function lifted({lifts, arm, stickGrams, stickCm}) {
  const best = Math.max(0, ...lifts.filter(v => v > 0))
  return best && arm > 0 ? (best * arm + (stickGrams > 0 && stickCm > 0 ? stickGrams * stickCm / 2 : 0)) / 1000 : null
}

/** What to say about it. `counts`: what the tool uses for this servo, kg cm, or null if it does not know the servo. */
export function liftSays(got, counts, name) {
  if (counts == null) return {text: 'We have no number for this servo yet, so yours is new.', odd: !(got > .3 && got < 100)}
  const share = got / counts, is = `That is ${Math.round(share * 100)}% of the ${counts.toFixed(1)} kg cm we count for the ${name}.`
  if (share < .1 || share > 1.6) return {odd: true, text: is + ' Hard to believe: check grams against kilograms, and that the distance is in centimeters, from the middle of the shaft.'}
  return {odd: false, text: is + (share >= .9 ? ' As good as expected.' : share >= .6 ? ' Weaker than expected, as many copies are.' : ' Far below: a weak copy, or a supply that sags. Test a second one before you build with them.')}
}

/** The form on GitHub, filled in. Nothing is sent: the visitor reads it there and sends it himself. The keys are the ids in servo-test.yml. */
export function issueLink(fields) {
  const q = new URLSearchParams({template: 'servo-test.yml', title: `Servo test: ${fields.servo || ''}`.trim()})
  for (const [k, v] of Object.entries(fields)) if (v) q.set(k, String(v).slice(0, 200))
  return `${REPO}/issues/new?${q}`
}

/** Amps of a blocked servo as the tool counts them, and what they rest on: 'given', 'raised' (the listing promises more power than it takes in) or 'estimate'.
    The same sum as stallAmps() in engine.js. */
export function amps(s) {
  const work = s.torque * s.speed / s.volts
  if (!s.stall_amps) return {amps: work / .55, why: 'estimate'}
  return work / .85 > s.stall_amps ? {amps: work / .85, why: 'raised'} : {amps: s.stall_amps, why: 'given'}
}

/** The source of one number of a servo, from servos.json. */
export const sourceOf = (s, what) => s.sources.find(x => x.what.includes(what))
/** The listing's strength has no key of its own: it is in the source that names the figure, or else in the test, which quotes it. */
export const listingOf = s => { const v = String(Number(kg(s.claimed))); return s.sources.find(x => x.url && x.basis === 'listed' && new RegExp(`(^|[^\\d.])${v.replace('.', '\\.')}( |$)`).test(x.read)) ?? sourceOf(s, 'torque') }

// ---- the page. Text from data files goes in as text, never as HTML.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null && v !== false) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v)
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false))
  return e
}
export const out = (href, ...text) => /^https:\/\//.test(href) ? h('a', {href, rel: 'noopener'}, ...text) : h('span', {}, ...text)
export async function load(name) { const r = await fetch(name); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json() }
