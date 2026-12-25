/* What a battery really gives to the servos.  (MIT)  No simulation, no dependencies, browser and node.

   INTERFACE (others write against it). Units: V, A, ohm, minutes. power.py has the same functions with the same results: set_power, find_supply, supply_text,
   volts_limit, under_load, power_check. Numbers and their sources: power.json. Load it once:
     setPower(await (await fetch('power.json')).json())             in node: setPower(JSON.parse(fs.readFileSync('web/power.json', 'utf8')))

   findSupply(text) -> null when the text does not say enough (no source, "LiPo" without cells, a supply without volts), else {
     source: {kind,                 // 'alkaline' 'nimh' 'nicd' '9v' 'li-ion' 'lipo' 'life' 'powerbank' 'charger' 'adapter' 'bench' (lab or PC supply) 'usb' 'arduino'
              cells, parallel,      // in a row; how many such rows side by side. cells is null for a supply that is not a battery
              size,                 // 'AA' 'AAA' '18650' '9 V' 'pack' or null
              volts: [empty, full], // of the whole pack, without load
              volts_mid, ohms,      // half used; the whole pack with its holder and lead, middle example
              ohms_range,           // [good, bad] example of the same thing
              amps_max, amps_range, // what the whole pack gives for some seconds: middle, [bad, good]
              mah, basis},          // mah null: not said. basis: 'measured' | 'sheet' | 'estimate'
     between: {kind,                // 'straight' 'buck' 'bec' 'boost' 'arduino' 'breadboard' (servo current runs through that board)
               volts, amps, count,  // of its output; null where the text does not say; count: how many of them share the servos
               also},               // 'arduino' | 'breadboard': a regulator, and behind it the current still runs through that board. Missing: no
     per: null | n,                 // "4 AA per 3 servos": every n servos have a supply of their own
     others: [supply],              // "4 AA or a 9 V block", "4 AA, then a wall adapter 5 V 3 A": with "or" the first is the answer, with "then" the last. The rest is here
     read, unsure: [text]}          // what we understood, in words; what we had to assume, to show next to it

   underLoad(supply, servo, count, amps, {moment: false, wires: null}) -> {
     volts_at_servo, strength,      // strength: share of the torque in the servo table, a little over 1 above the table's volts
     amps,                          // what really flows into all servos; less than asked when the supply cannot give it
     battery_amps,                  // the same moment, out of the battery (differs when a regulator is between)
     limit: null | 'battery' | 'regulator' | 'wires' | 'over-voltage',
     shuts_down,                    // true: more is asked than the supply or regulator can give. It limits or switches off, and the servos reset
     minutes,                       // rough time at this load; null when it is not a battery
     range: {volts: [low, high], strength: [low, high], minutes: [low, high] | null},       // a bad and a good example of the same supply
     says: [text]}
     Do not print volts_at_servo when shuts_down is true: nobody knows them, and strength then only says that the robot goes down.
     amps: what all servos together ask for, at the volts of the table. Infinity: as much as they can take, all blocked.
     moment: for a tenth of a second, when regulators give their peak; start_up is counted like this, close to the blocked amps. wires: {awg, meters} of the lead, one way, if known.

   powerCheck(supply, servo, count, quickPower) -> {
     stand, walk, peak: underLoad(...),        // at the lower ends of quickPower: what it takes at least
     most: {stand, walk, peak},                // at the upper ends
     start_up, all_stalled: underLoad(...),
     verdict: 'ok' | 'tight' | 'no' | 'danger',      // Nobody knows the amps of a robot well, so there are two ends. no: too weak even at the lower one. ok: enough at
                                                     // the upper one too. tight: between them. Built robots stand and walk on supplies that fail at the upper end
     why: text, dangers: [text], fix: [text], unsure: [text]}     // one sentence; what can burn or break; what helps, best first; what we had to assume
                                                                  // battery safety (fuse, wires, charger) is always among the first two of `fix`: show at least two, also when the verdict is danger
     quickPower: {stand, stand_range: [low, high], walk: [low, high], peak: [low, high], stall} from engine.js. Without it: a rough estimate from the servo alone.

   supplyText(supply) -> '4 AA alkaline cells, straight to the servos'
   voltsLimit(servo) -> {volts, basis, url}    // the most the servo may get. servo.volts_max wins, then power.json, else an estimate from its volts
   strengthAt(servo, volts) -> share           // of the torque in the servo table. servo.at: [[volts, torque], ...] where somebody gives it for several volts
   wireOhms(awg, meters) -> ohms, there and back
   servo: an entry of SERVOS or of servos.json with its name ({name, volts, torque, speed, amps or stall_amps, bus or kind}). Its numbers are never copied here.

   How it is counted. A motor's current follows its torque, so a robot that needs a certain push asks for the same amps at any voltage. The most a servo can
   push falls with the volts it gets. So we look for the point where volts and amps fit together: volts = open volts - ohms x amps, and the amps can never be more
   than those of blocked servos at these volts. That is simple, and fits what cells do for minutes, not for milliseconds. */

let D = null
export const setPower = data => { D = data }
const data = () => { if (!D) throw new Error('power.js: call setPower(data of power.json) first'); return D }

// ------------------------------------------------------------------ small things

const rnd = (v, n = 2) => Math.floor(v * 10 ** n + .5) / 10 ** n            // the same rounding as in Python
const say = (v, n = 1) => String(rnd(v, n))
const amp = v => say(v, v < 10 ? 1 : 0)

/** Blocked amps of one servo. The same rule as stallAmps in engine.js: a missing number is estimated, an impossible one is raised. */
function stallOf(s) {
  if (!s.volts || !s.torque) throw new Error('power.js: the servo needs volts and torque')
  const amps = s.amps ?? s.stall_amps, work = (s.listed ?? s.torque) * (s.speed || 6) / s.volts
  return amps ? Math.max(amps, work / .85) : work / .55
}

export function voltsLimit(servo) {
  if (servo.volts_max) return {volts: servo.volts_max, basis: 'sheet', url: null}
  const known = data().servo_volts[servo.name]
  if (Array.isArray(known) && servo.name !== 'guess') return {volts: known[0], basis: known[1], url: D.sources[known[2]].url}
  const row = D.servo_volts.guess.find(g => servo.volts <= g[0] + 1e-9)
  return {volts: row ? row[1] : servo.volts, basis: 'estimate', url: null}
}

/** The share of its strength in the table that a servo has at these volts. Where somebody gives its strength at several volts (`at`): straight lines between these points,
    below the lowest in proportion to the volts. Otherwise in proportion below the volts of the table. Above the highest point half of what the volts promise, as measured
    servos gained, and never more than at the most volts it may get. */
export function strengthAt(servo, v) {
  const r = v / servo.volts, most = voltsLimit(servo).volts, P = (servo.at || []).map(p => Array.isArray(p) ? p : [p.volts, p.torque]).sort((a, b) => a[0] - b[0])      // servos.json has more in each point
  if (P.length < 2) return r <= 1 ? r : 1 + .5 * (Math.min(r, Math.max(1, most / servo.volts)) - 1)
  const torque = u => {
    const k = P.findIndex(p => p[0] >= u), [a, s] = P[Math.max(0, k < 0 ? P.length - 1 : k - 1)], [b, t] = P[Math.max(0, k)]
    return k < 0 ? s * (1 + .5 * (Math.min(u, Math.max(a, most)) / a - 1)) : k === 0 ? s * u / a : s + (t - s) * (u - a) / (b - a)
  }
  return torque(v) / torque(servo.volts)
}

export function wireOhms(awg, meters) {
  const w = data().wires.awg[String(awg)]
  return w ? 2 * meters * w[0] : null
}

// ------------------------------------------------------------------ reading what people type

const WORDS = {a: 1, an: 1, one: 1, single: 1, two: 2, dual: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, sixteen: 16}
const REG = String.raw`(?:u-?bec|s-?bec|bec|step-?down|step-?up|buck-?boost|buck|boosters?|boost|lm2596s?|xl4015|xl4016|mp1584|regulators?|(?:dc-?dc )?converters?)`
const BOARD = String.raw`(?:arduino|uno|nano|mega|esp32|esp8266|5 ?v pin|bread ?board|dupont|jumper wires?)`
const LITHIUM = v => ({3.6: 1, 3.7: 1, 4.2: 1, 7.2: 2, 7.4: 2, 8.4: 2, 10.8: 3, 11.1: 3, 12.6: 3, 14.4: 4, 14.8: 4, 16.8: 4, 18.5: 5, 22.2: 6})[v]

function tidy(text) {
  let t = ' ' + String(text ?? '').toLowerCase().replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[×✕*]/g, 'x').replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-') + ' '
  t = t.replace(/(\d),(\d{3})(?=\s*mah)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2')                         // 5,000 mAh; 7,4 V
  t = t.replace(/(\d)\s*(?:volts?|vdc|v dc)\b/g, '$1 v').replace(/(\d)\s*(?:amps?|amperes?)\b/g, '$1 a').replace(/(\d)\s*ma\b/g, (m, d) => d + ' ma').replace(/(\d)([va])\b/g, '$1 $2')
  t = t.replace(/\b(\d+(?:\.\d+)?) ma\b/g, (m, n) => `${+n / 1000} a`).replace(/\b(\d+(?:\.\d+)?) ?ah\b/g, (m, n) => `${rnd(+n * 1000, 0)} mah`)
  t = t.replace(/\bli-?po(?:ly)?s?\b|\blithium[- ]poly(?:mer)?\b/g, 'lipo').replace(/\bli-?fe(?:po4?)?\b/g, 'life').replace(/\b(?:li-?ion|lithium[- ]ion|liion)s?\b/g, 'li-ion')
  t = t.replace(/\bni-?mhs?\b|\beneloops?\b|\brechargeables?\b/g, 'nimh').replace(/\bni-?ca?ds?\b/g, 'nicd').replace(/\bdouble[- ]a\b/g, 'aa').replace(/\btriple[- ]a\b/g, 'aaa')
  t = t.replace(/\b18650s\b/g, '18650').replace(/\bmignon\b/g, 'aa').replace(/(\d)(aaa?)\b/g, '$1 $2').replace(/(\d) a[- ]rated\b/g, '$1 a').replace(/\bdc ?-? ?dc\b(?! ?(?:step|buck|boost|converter))/g, 'converter')
  t = t.replace(/\b(\d+) (?:x )?1\.5 v (?=cells?\b|batter)/g, '$1 aa ').replace(/\b\d+(?:\.\d+)? v ?- ?\d+(?:\.\d+)? v\b/g, ' ')      // "5.3 v-32 v to 1.2 v-32 v 12 a": what a converter could do, not what it is set to
  t = t.replace(/\bpower ?banks?\b/g, 'powerbank').replace(/\bstep (down|up)\b/g, 'step-$1').replace(/\b(\d+)x(?=[a-z\d ])/g, '$1 x ')
  t = t.replace(/(\d) ?s(\d) ?p\b/g, '$1 s $2 p').replace(/\b(\d+) ?s\b/g, '$1 s').replace(/\b(\d+)[- ]?cells?\b/g, '$1 cell').replace(/\b(\d+(?:\.\d+)?) ?c\b/g, '$1 c')
  return t.replace(/\s+/g, ' ')
}
const pick = (t, re) => { const m = t.match(re); return m ? +m[1] : null }
const num = w => w === undefined || w === null ? null : WORDS[w] ?? (Number.isFinite(+w) ? +w : null)
const NUM = '(\\d+|' + Object.keys(WORDS).join('|') + ')', COUNT = '(\\d+|' + Object.keys(WORDS).slice(2).join('|') + ')(?! ?[va]\\b)'      // "20 a" is not one of something

/** The first match of a pattern that begins with NUM, where that number stands alone: not the 7 of "3.7", not the 2 of "5 2 s". Said without looking behind,
    which Safari learned only in 2023: there the whole page would fail to load. */
function counted(t, pattern) {
  const re = new RegExp(`\\b${pattern}`, 'g')
  for (let m; (m = re.exec(t)); re.lastIndex = m.index + 1) if (!/(?:\d |\.)$/.test(t.slice(0, m.index))) return m
  return null
}

/** "without a regulator", "do I need a buck?", "not through the Arduino": what is not there must not count as there. A 2S LiPo would look safe. */
const NOT_THERE = new RegExp(`\\b(?:no|not|without|w/o|never|dont|don't|doesn't|isn't|instead of|needs?|should i (?:use|add|buy|get)) (?:(?!lipo|life|nimh|nicd|li-ion|aaa?\\b|cell|18650|powerbank)[a-z'-]+ |\\d+(?:\\.\\d+)? ?[va] ){0,4}?(?:${REG}|${BOARD})s?\\b(?: ${REG}s?\\b)?|\\b(?:${REG}|${BOARD})s? (?:is |are |was )?(?:not|missing|later)\\b`
  // "2S LiPo, 5 V BEC for the Arduino": the servos get nothing from that one
  + `|(?:\\b\\d+(?:\\.\\d+)? ?[va] ){0,2}\\b(?:${REG})s? (?:(?:is |only |just )*(?:for|to|powers|powering|feeds|feeding)) (?:only |just )?(?:the |my |an? )?(?:arduino|uno|nano|mega|board|logic|esp32|raspberry|pi|controller|receiver)\\b(?! 5 ?v| ?(?:and|\\+|&) (?:the |my |all )?servos?)`, 'g')
const boardIn = t => /(?:through|via|from|off|over|on|by|into) (?:the |my |an? )?(?:arduino|uno|nano|mega|esp32|esp8266|5 ?v (?:pin|rail))|\b5 ?v pin\b|\b(?:arduino|uno|nano|mega)(?:'s)? 5 ?v\b/.test(t) ? 'arduino'
  : /bread ?board|dupont|jumper wires?/.test(t) ? 'breadboard' : null

/** What stands between battery and servos, and the text without it. */
function readBetween(t) {
  // its numbers stand right before the word ("12 a buck", "two 20 a bucks", "6 v 3 a bec") or after it ("buck 5 a", "bec set to 6 v")
  const m = t.match(new RegExp(`(?:\\b${COUNT} (?:x )?)?((?:\\d+(?:\\.\\d+)? ?[va] ){0,2})(?:[a-z]+ ){0,1}?(${REG})s?\\b(?: (?:converters?|regulators?|modules?))?((?: ?(?:set|to|at|with|of|for|output|out|rated|up|max|stay|an?(?= \\d)|,|\\(|\\)|-|=|\\d+(?:\\.\\d+)? ?[va]\\b))*)`))
  if (m) {
    // "5 v 5 a bec, 7.4 v lipo": what comes after a comma belongs to the battery, if the regulator's own numbers stood before it
    if (m[2] && m[4].includes(',')) { const cut = m[4].indexOf(','); m[0] = m[0].slice(0, m[0].length - m[4].length + cut); m[4] = m[4].slice(0, cut) }
    const word = m[3], near = `${m[2]} ${m[4]}`, volts = [...near.matchAll(/(\d+(?:\.\d+)?) ?v\b/g)].map(x => +x[1]), before = pick(m[2], /(\d+(?:\.\d+)?) ?v\b/)
    // "2s lipo 7.4 v buck 5 a": 7.4 V is the battery's
    const own = volts.filter(v => !(v === before && LITHIUM(v) && !/bec/.test(word))), chip = {lm2596: 3, lm2596s: 3, xl4015: 5, xl4016: 8, mp1584: 3}[word]
    const kind = /bec/.test(word) ? 'bec' : /boost|step-up/.test(word) && !/buck/.test(word) ? 'boost' : 'buck'
    const rest = t.replace(m[0], own.length < volts.length ? ` ${before} v , ` : ' , ')
    return [{kind, volts: own.length ? own[own.length - 1] : null, amps: pick(near, /(\d+(?:\.\d+)?) ?a\b/) ?? chip ?? null, count: num(m[1]) ?? 1, ...boardIn(rest) && {also: boardIn(rest)}}, rest]
  }
  const board = boardIn(t)
  if (board === 'arduino')
    return [{kind: 'arduino', volts: D.between.arduino.volts, amps: D.between.arduino.amps, count: 1}, t.replace(/\b(?:5 ?v (?:pin|rail)|(?:arduino|uno|nano|mega)(?:'s)? 5 ?v)\b/g, ' ')]
  if (board) return [{kind: 'breadboard', volts: null, amps: D.between.breadboard.amps, count: 1}, t]
  return [{kind: 'straight', volts: null, amps: null, count: 1}, t]
}

/** One battery or supply out of one piece of text, or null. */
function readSource(t) {
  const unsure = [], volts = pick(t, /(\d+(?:\.\d+)?) ?v\b/), amps = pick(t, /(\d+(?:\.\d+)?) ?a\b/), mah = pick(t, /(\d+(?:\.\d+)?) ?mah\b/), label = pick(t, /(\d+(?:\.\d+)?) c\b/)
  const groups = num((t.match(new RegExp(`\\b(?:in|as) ${NUM} (?:groups|packs|rows|strings)`)) ?? [])[1]) ?? num((counted(t, `${NUM} (?:x )?(?:packs?|groups?|sets?|holders?) (?:of|with) `) ?? [])[1])
  const side = /parallel/.test(t), row = /\bseries\b/.test(t), rows = pick(t, /\b(\d+) (?:(?:are|is|cells?|batteries|of|them|each|connected|wired) )*in series\b/) ?? pick(t, /\b(\d+) s \d+ p\b/)      // cells of one row, when several rows stand side by side
  let m

  // small round cells: "4 aa", "aa x 4", "8 nimh aa", "four aa alkaline"
  // lithium cells in the size of an AA have 3.7 V: four of them are 16.8 V, not 6
  if (/\b14500\b/.test(t) || /\baa\b/.test(t) && (/\bli-ion\b/.test(t) && volts !== 1.5 || volts === 3.6 || volts === 3.7)) {
    const cells = num((counted(t, `${NUM}(?: x)? (?:x )?(?:(?!or |and |in )[a-z.\\d-]+ ){0,3}?(?:14500|aa)\\b`) ?? [])[1])
    if (!cells || cells > 6) return null
    unsure.push('Lithium cells in AA size have 3.7 V, not 1.5 V.')
    return pack('li-ion', 'li-ion false', '14500', side && !row ? 1 : cells, side && !row ? cells : 1, mah, null, unsure)
  }
  if (/\baaa?\b/.test(t) && /\blithium\b/.test(t)) return null                                         // 1.5 V or 3.7 V? We do not know

  if ((m = counted(t, `${NUM}(?: x)? (?:x )?(?:1\\.[25] v )?(?:(?!or |and |[va] )[a-z.\\d-]+ ){0,2}?(aaa|aa)\\b`)) || (m = t.match(/\b()(aaa|aa)(?: (?:batter(?:y|ies)|cells?|nimh|alkaline))* ?x ?(\d+)\b/))) {
    let cells = num(m[1] || m[3]), parallel = 1
    if (!cells || cells > 24) return null
    const kind = /nimh/.test(t) ? 'nimh' : /nicd/.test(t) ? null : 'alkaline', size = m[2].toUpperCase()
    if (!kind) return null
    if (kind === 'alkaline' && !/alkaline/.test(t)) unsure.push(`We take ${size} cells as alkaline, not rechargeable.`)
    if (groups > 1 && new RegExp(`(?:in|as) ${NUM} (?:groups|packs|rows|strings)`).test(t)) { if (cells % groups) return null; cells /= groups; parallel = groups }
    else if (groups > 1) parallel = groups
    else if (rows && rows < cells && cells % rows === 0 && (side || /\b\d+ s \d+ p\b/.test(t))) { parallel = cells / rows; cells = rows }
    if (side && !row && parallel === 1) { if (cells < 6 || cells % 4) return null; parallel = cells / 4; cells = 4; unsure.push(`We take it as ${parallel} rows of 4 cells.`) }
    if (cells > 6 && !row && !(volts && Math.abs(volts / cells - 1.35) < .2)) unsure.push(`We take all ${cells} cells in one row, ${say(cells * (kind === 'nimh' ? 1.2 : 1.5))} V. Two rows side by side give half the volts.`)
    return pack(kind, `${kind} ${size}`, size, cells, parallel, mah, null, unsure)
  }
  if (/\baaa?\b/.test(t)) return null                                                                    // AA, but how many?

  if (/\b9 ?v (?:block|batter|cell|alkaline|pp3)|\bpp3\b|\b6lr61\b|\b9 v\b.*\bblocks?\b/.test(t)) {
    const n = num((counted(t, `${NUM} (?:x )?9 v`) ?? [])[1]) ?? 1
    if (n > 1 && row) return null                                                                         // 18 V and more: not for servos, and nobody means it
    if (n > 1 && !side) unsure.push(`We take the ${n} blocks side by side.`)
    return pack('9v', '9v', '9 V', 1, n, null, null, unsure)
  }

  // lithium: cells by "2s", "3 cell", "2 x 18650", "two li-ion", or by the usual volts
  const life = /\blife\b/.test(t), nickel = /\bnimh\b/.test(t) ? 'nimh' : /\bnicd\b/.test(t) ? 'nicd' : null, round = /\b(?:18650|21700|li-ion)\b/.test(t), poly = /\blipo\b/.test(t)
  if (nickel && !round && !poly && !life) {
    const s = pick(t, /\b(\d+) (?:s|cell)\b/), cells = s ?? (volts ? Math.round(volts / 1.2) : null)
    if (!cells || cells > 12 || volts && !(s > 1 && Math.abs(volts - 1.2) < .06) && Math.abs(volts / cells - 1.2) > .06) return null      // "8 cells of 1.2 v": the volts of one
    const big = nickel === 'nicd' || cells >= 6 || mah > 2900 || /sub-?c|\brc (?:car|pack)/.test(t)
    if (!big) unsure.push('We take it as a pack of AA size cells.')
    return pack(nickel, big ? `${nickel} sub-C` : `${nickel} AA`, big ? 'pack' : 'AA', cells, num((counted(t, `${NUM} (?:x )?(?:packs|\\d+(?:\\.\\d+)? v)`) ?? [])[1]) ?? 1, mah, null, unsure)
  }
  const both = t.match(/\b(\d+) (?:in )?series\b.*?\b(\d+) (?:in )?parallel\b/)                                // "2 in series, 2 in parallel"
  const s = pick(t, /\b(\d+) s\b/) ?? (both && +both[1]) ?? pick(t, /\b(\d+) cell\b/), p = pick(t, /\b\d+ s (\d+) p\b/) ?? (both && +both[2])
  if (round && !(poly && s)) {
    const n = num((counted(t, `${NUM} (?:x )?(?:3\\.[67] v )?(?:(?!or |and |in |[va] )[a-z]+ ){0,2}?(?:18650|21700|li-ion)\\b`) ?? [])[1]) ?? pick(t, /\b(?:18650|21700|li-ion)(?: (?:batter(?:y|ies)|cells?))?(?: \d+ ?mah)? ?x ?(\d+)\b/)
    let cells = s ?? n ?? (volts ? LITHIUM(volts) ?? (volts === 12 ? 3 : null) : null), parallel = p ?? 1
    if (!cells || cells > 6) return null
    if (!s && side && !row) { parallel = cells; cells = 1 }
    else if (!s && n === 2 && cells === 2 && !row && !volts) unsure.push('We take the two cells in a row, 7.4 V.')
    const one = p && mah ? mah / p : mah                     // "2s2p 5000 mah" is the whole pack
    const type = one > D.cells['li-ion'].true_mah && !/21700/.test(t) && /18650/.test(t) ? 'li-ion false' : /\b(?:25r|30q|vtc\d|hg2|he2|he4)\b|high[- ](?:drain|current)|\b(?:20|25|30|35) ?a\b/.test(t) ? 'li-ion strong' : 'li-ion'
    if (type === 'li-ion false') unsure.push(`No 18650 holds ${say(one, 0)} mAh. Cells with such labels were measured at about 500 mAh and give little current.`)
    if (type === 'li-ion') unsure.push('18650 cells differ a lot: good ones give 20 A, cheap ones 1.5 A.')
    return pack('li-ion', type, /21700/.test(t) ? '21700' : /18650/.test(t) ? '18650' : null, cells, parallel, one, null, unsure)
  }
  if (life) {
    const cells = s ?? (volts ? Math.round(volts / 3.3) : null)
    if (!cells || cells > 6 || volts && Math.abs(volts / cells - 3.25) > .1) return null
    return pack('life', 'life', 'pack', cells, p ?? 1, mah, label, unsure)
  }
  const named = volts && (LITHIUM(volts) ?? (poly && volts === 12 ? 3 : undefined))
  if (poly || s || named && !/\b(?:supply|adapt[eo]r|charger|psu|bench|wall|converter)\b/.test(t) && !amps) {
    const cells = s ?? named
    if (!cells || cells > 6 || s && volts && named && named !== s) return null
    if (!poly) unsure.push('We take it as a LiPo.')
    const twin = num((counted(t, `${NUM} (?:x )?(?:\\d+ (?:s|cell)\\b|\\d+(?:\\.\\d+)? v|lipo|packs?)`) ?? [])[1])
    if (twin > 1 && !row && !side && cells === 1) unsure.push(`We take the ${twin} cells in a row, ${say(3.7 * twin)} V.`)
    if (twin > 1 && (row || !side && cells === 1)) return cells * twin > 6 ? null : pack('lipo', 'lipo', 'pack', cells * twin, 1, mah, label, unsure)      // two 2S packs in a row are 4S
    if (twin > 1 && !side) unsure.push(`We take the ${twin} packs side by side.`)
    return pack('lipo', 'lipo', 'pack', cells, p ?? (twin > 1 ? twin : 1), mah, label, unsure)
  }

  // not a battery that we can see into
  if (/\blead\b|\bcar battery\b|\bsla\b|\bdrill\b|\bsolar\b/.test(t)) return null
  if (/\bpowerbank\b/.test(t)) return supply('powerbank', volts, amps, mah, unsure, /\bpd\b/.test(t))
  if (/\b(?:lab|bench|pc|atx|computer) (?:power )?(?:supply|psu)\b|\bbench\b|\batx\b/.test(t)) return volts ? supply('bench', volts, amps, null, unsure) : null
  if (/\b(?:usb|phone) (?:wall )?(?:charger|adapt[eo]r|plug)\b|\bcharger\b/.test(t)) return volts && Math.abs(volts - 5) > .3 ? supply('adapter', volts, amps, null, unsure) : supply('charger', volts, amps, null, unsure)
  if (/\b(?:supply|adapt[eo]r|psu|wall ?wart|power brick|power source|wall power|mains|barrel)\b/.test(t)) return volts ? supply('adapter', volts, amps, null, unsure) : null
  if (/\b(?:battery )?pack\b/.test(t) && volts === 5 && amps) return supply('powerbank', volts, amps, mah, unsure)
  if (/\b(?:usb|laptop)\b/.test(t)) return supply('usb', volts, amps, null, unsure, /\bpd\b/.test(t))
  return null
}

/** Everything about a pack of cells, for the good, the middle and the bad example. */
function pack(kind, type, size, cells, parallel, mah, label, unsure) {
  const c = D.cells[type], hold = D.holders[type === '9v' ? '9v' : size === 'AA' || size === 'AAA' ? 'AA' : kind === 'li-ion' ? '18650' : 'pack'].ohms, perCell = size === 'AA' || size === 'AAA' || kind === 'li-ion'
  if (c.per_ah && !mah) unsure.push(`Size of the pack not given: counted as ${c.mah} mAh.`)
  const ah = c.per_ah ? (mah || c.mah) / 1000 : 1, known = c.per_ah && mah
  const ohms = [0, 1, 2].map(i => ((known || !c.per_ah ? c.ohms[i] / ah : c.ohms[i] / (ah * [2.5, 1, .5][i])) * cells + hold[i] * (perCell ? cells : 1)) / parallel)
  // a label can lie upwards, hardly downwards
  const amps = [0, 1, 2].map(i => (label && c.per_ah ? Math.min(label, c.amps[i]) : c.amps[i]) * (known || !c.per_ah ? ah : ah * [.5, 1, 2.5][i]) * parallel)
  if (kind === 'nimh' && size === 'AA' && mah > c.true_mah) unsure.push(`Few AA cells hold ${say(mah, 0)} mAh. One sold as 2700 gave 2200.`)
  return {source: {kind, cells, parallel, size, volts: [rnd(c.volts[0] * cells), rnd(c.volts[2] * cells)], volts_mid: rnd(c.volts[1] * cells), ohms: rnd(ohms[1], 4), ohms_range: [rnd(ohms[0], 4), rnd(ohms[2], 4)],
    amps_max: rnd(amps[1]), amps_range: [rnd(amps[0]), rnd(amps[2])], mah: mah || null, basis: c.basis, type}, unsure}
}

function supply(kind, volts, amps, mah, unsure, pd = false) {
  const s = D.supplies[kind], a = amps || s.amps, five = /^(?:powerbank|charger|usb)$/.test(kind)
  // a power bank or USB-C plug that is set to 9 or 12 V gives them, and burns 6 V servos
  const high = five && pd && volts > 5.5
  if (high) unsure.push(`We take it that the servos get the ${say(volts)} V of the ${s.name}.`)
  else if (five && volts && Math.abs(volts - 5) > .5) unsure.push(`A ${s.name} gives 5 V. We left out the ${say(volts)} V.`)
  const v = five && !high ? s.volts : volts
  if (!v || v > 30) return null
  if (!amps) unsure.push(a ? `Amps not given: counted as ${a} A.` : 'Amps not given: read them on its label.')
  return {source: {kind, cells: null, parallel: 1, size: null, volts: [v, v], volts_mid: v, ohms: s.ohms[1], ohms_range: [s.ohms[0], s.ohms[2]], amps_max: a ? rnd(a * s.true[1]) : null, amps_range: a ? [rnd(a * s.true[0]), rnd(a * s.true[2])] : null,
    mah: mah || null, basis: s.basis, type: kind, label: a}, unsure}
}

export function findSupply(text) {
  data()
  const t = tidy(text).replace(NOT_THERE, ' ').replace(/\b(9|12|15|20) ?v (?:usb )?powerbank\b|\bpowerbank (?:with |at |on |set to )?(9|12|15|20) ?v\b/g, (m, a, b) => `powerbank pd ${a ?? b} v`).replace(/\s+/g, ' '), per = num((t.match(new RegExp(`(?:per|for every|for each) ${NUM} servos?\\b`)) ?? [])[1])
  const parts = t.replace(/(?:per|for every|for each) \w+ servos?\b/g, ' ').split(/\bor\b|[,;.]? \bthen\b|;|\bvs\b|\/(?= ?[a-z])/), found = []
  let between = null, last = null, readable = false                    // readable: the last part said enough
  for (const part of parts) {
    const [b, rest] = readBetween(part)
    if (b.kind !== 'straight') between ??= b
    // "9 v for the arduino, 4 aa for the servos": the first feeds the board, not the servos
    const bits = rest.split(/,|\+| and (?=[a-z\d])/), logic = x => /\b(?:for|to|powers?|powering|feeds?) (?:the |my |an? )?(?:arduino|uno|nano|mega|board|logic|esp32|raspberry|pi)\b/.test(x)
    const own = bits.some(x => !logic(x) && readSource(` ${x} `)) ? bits.filter(x => !logic(x)).join(' ') : rest.replace(/,/g, ' ')
    // "7.2 v nimh or lipo 2400 mah": volts and size are said once for both
    let one = readSource(own.replace(/\s+/g, ' '))
    if (!one && last && /\b(?:lipo|nimh|nicd|life|li-ion)\b/.test(own) && !/\b\d+ s\b|\d ?v\b/.test(own)) one = readSource(` ${last} v ${own}`.replace(/\s+/g, ' '))
    last = pick(own, /(\d+(?:\.\d+)?) ?v\b/) ?? last
    if (!one && b.kind === 'arduino') one = supply('usb', null, .5, null, ['We take it that the Arduino gets its power by USB.'])
    // "4s or 6s, two bucks": the converter belongs to both; "4 aa, then ..." does not
    readable = Boolean(one)
    if (one) found.push({...one, b})
  }
  if (!found.length) return null
  const shared = !/\bthen\b/.test(t) && between
  const all = found.map(f => {
    const b = f.b.kind !== 'straight' ? f.b : shared || f.b, unsure = [...f.unsure], s = f.source
    if (/^(?:buck|bec|boost)$/.test(b.kind)) {
      if (!b.amps) unsure.push('Amps of the regulator not given: read them on it.')
      if (!b.volts) unsure.push('Volts behind the regulator not given: counted as set right for the servo.')
    }
    const one = {source: s, between: {...b}, per: per > 0 ? per : null, others: [], read: '', unsure}
    one.read = supplyText(one)
    return one
  })
  // "3 AA, then a PC supply": what comes last is what the robot has now
  if (/\bthen\b/.test(t)) { if (readable) all.reverse(); else all[0].unsure.push('We could not read what comes after "then", so this is the supply you had before.') }
  return {...all[0], others: all.slice(1)}
}

const BEHIND = {arduino: 'the Arduino', breadboard: 'a breadboard or thin jumper wires'}
export function supplyText(sup) {
  const s = sup.source, b = sup.between, n = s.cells, side = s.parallel > 1
  const name = {alkaline: `${n} ${s.size} alkaline cell${n > 1 ? 's' : ''}`, nimh: s.size === 'AA' || s.size === 'AAA' ? `${n} ${s.size} NiMH cells` : `${say(n * 1.2)} V NiMH pack`, nicd: `${say(n * 1.2)} V NiCd pack`, '9v': '9 V block',
    'li-ion': `${n} ${s.size ?? 'Li-ion'} cell${n > 1 ? 's in a row' : ''}`, lipo: `${n}S LiPo`, life: `${n}S LiFe`}[s.kind] ?? D.supplies[s.kind].name + (s.kind === 'usb' && s.volts[1] === 5 || s.kind === 'arduino' ? '' : ` ${say(s.volts[1], s.volts[1] === 5.1 ? 0 : 1)} V${s.label ? ` ${say(s.label)} A` : ''}`)
  const size = s.mah ? ` ${say(s.mah, 0)} mAh` : '', numbers = (b.volts ? ` ${say(b.volts)} V` : '') + (b.amps ? ` ${say(b.amps)} A` : '')
  const way = b.kind === 'straight' ? 'straight to the servos' : b.kind === 'arduino' ? 'through the Arduino' : b.kind === 'breadboard' ? 'through a breadboard or thin jumper wires'
    : `through ${b.count > 1 ? b.count + ' x' : 'a'} ${D.between[b.kind].name}${numbers}`
  if (side && n === 1 && s.kind === 'li-ion') return `${s.parallel} ${s.size ?? 'Li-ion'} cells${size} side by side, ${way}${b.also ? ' and ' + BEHIND[b.also] : ''}`
  return `${side ? `${s.parallel} x ` : ''}${name}${size}${side ? ' side by side' : ''}, ${way}${b.also ? ' and ' + BEHIND[b.also] : ''}${sup.per ? `, one for every ${sup.per} servos` : ''}`
}

// ------------------------------------------------------------------ volts and amps together

const MUCH = 1.2                                            // above the limit by this much is a danger; below it it is outside the data sheet: a warning

/** A source with fixed volts and a resistance into servos. want: amps; g: amps per volt of all servos when blocked. */
function meet(volts, ohms, want, g) {
  if (volts <= 0) return [0, 0]
  const v = volts - ohms * want
  if (want <= g * v) return [v, want]                      // enough for what they ask
  const low = volts / (1 + ohms * g)                       // the servos push with all they have at these volts
  return [low, g * low]
}

/** Volts behind the regulator. Not said: as in the servo table, or a little less where the battery is too low for that. */
function setTo(sup, servo) {
  const v = Math.min(servo.volts, voltsLimit(servo).volts)
  return sup.between.volts || (sup.between.kind === 'boost' || !sup.source.cells ? v : Math.min(v, Math.max(sup.source.volts_mid - 1.6, .8 * v)))
}

/** One example of the supply. which: 0 bad and nearly empty, 1 middle, 2 good and full. */
function solve(sup, servo, count, amps, which, {moment, wires}) {
  const s = sup.source, b = sup.between, kind = D.between[b.kind], g = count * stallOf(servo) / servo.volts, top = g * servo.volts, want = Math.min(amps, top)
  const usual = D.wires.usual.ohms, lead = wires && wireOhms(wires.awg, wires.meters), wire = (lead ? lead + .01 : usual[2 - which]) + (b.kind === 'breadboard' || b.also === 'breadboard' ? D.between.breadboard.ohms[2 - which] : 0)
  const open = [s.volts[0], s.volts_mid, s.volts[1]][which], inner = [s.ohms_range[1], s.ohms, s.ohms_range[0]][which]
  const own = D.supplies[s.kind], cap = !own ? Infinity : s.label ? moment ? s.label * own.burst : [s.amps_range[0], s.amps_max, s.amps_range[1]][which] : Infinity
  let volts, flow, out, limit = null, stops = false
  if (!kind || !kind.efficiency && b.kind !== 'arduino') {                                               // straight, or only through wires
    [volts, flow] = meet(open, inner + wire, want, g)
    out = flow
    if (flow > cap) { limit = 'battery'; if (flow > 1.1 * cap) { stops = true; flow = out = cap; volts = Math.min(volts, cap / g) } }
  } else {
    const set = setTo(sup, servo), drop = kind.drop[2 - which], most = !b.amps ? Infinity : b.amps * b.count * (moment ? kind.burst : kind.true[which])
    ;[volts, flow] = meet(set, wire, want, g)
    if (flow > most) { limit = 'regulator'; if (flow > 1.1 * most) { stops = true; flow = most; volts = Math.min(volts, most / g) } }
    // the battery side: a converter turns watts into watts, the Arduino's own regulator only burns the rest
    const usb = b.kind === 'arduino' && !s.cells, watts = (volts + wire * flow) * flow / (kind.efficiency || 1), root = open * open - 4 * inner * watts
    out = usb || b.kind === 'arduino' ? flow : root > 0 ? (open - Math.sqrt(root)) / (2 * inner) : Infinity
    const input = usb ? Infinity : out === Infinity ? 0 : open - inner * out
    if (!usb && b.kind !== 'boost' && input < set + drop || out === Infinity) {
      if (b.kind === 'boost') { flow = open * open / (4 * inner) * kind.efficiency / set; volts = Math.min(volts, flow / g); out = open / (2 * inner); limit = 'battery'; stops = true }
      else {                                               // too few volts at the input: the output follows the battery down
        const [v, i] = meet(open - drop, inner + wire, want, g)
        if (v < volts) { if (v < .95 * volts) limit = open < set + drop ? 'regulator' : 'battery'; volts = v; flow = Math.min(flow, i) }
        out = Math.min(flow, open / (2 * inner))
      }
    }
    if (out > cap) { limit = 'battery'; if (out > 1.1 * cap) { stops = true; flow *= cap / out; volts = Math.min(volts, flow / g); out = cap } }
  }
  volts = Math.max(0, volts)
  const strength = strengthAt(servo, volts)
  if (!limit && strength < .9) limit = wire * flow > .1 * servo.volts && wire > inner ? 'wires' : inner * out > .06 * open ? 'battery' : null
  return {volts, strength, amps: flow, out, limit, stops, open}
}

/** Minutes at this many amps out of the battery. */
function lasts(s, out, which) {
  const c = D.cells[s.type]
  if (!c && !(s.kind === 'powerbank' && s.mah) || !(out > 0)) return null
  if (!c) return s.mah * D.supplies.powerbank.yield * [.7, 1, 1.1][which] / 1000 / out * 60
  const i = out / s.parallel, spread = [.6, 1, 1.25][which]
  if (c.ah) {                                              // measured: how much is left of the cell at this current
    const t = c.ah, k = Math.max(0, Math.min(t.length - 2, t.findIndex(r => r[0] >= i) < 0 ? t.length - 2 : t.findIndex(r => r[0] >= i) - 1)), [a, b] = [t[k], t[k + 1]]
    return Math.min(3, a[1] * (i / a[0]) ** (Math.log(b[1] / a[1]) / Math.log(b[0] / a[0]))) / i * 60 * spread
  }
  const mah = s.type === 'li-ion false' ? c.mah : Math.min(s.mah || c.mah, c.per_ah ? Infinity : c.true_mah)
  return .8 * mah / 1000 / i * 60 * (s.mah ? spread : [.4, 1, 2][which])
}

export function underLoad(sup, servo, count, amps, {moment = false, wires = null} = {}) {
  data()
  const s = sup.source, groups = sup.per ? Math.max(1, count / sup.per) : 1, how = {moment, wires}                        // every group has its own supply
  const [bad, mid, good] = [0, 1, 2].map(k => solve(sup, servo, count / groups, amps / groups, k, how)), vmax = voltsLimit(servo).volts
  const straight = /^(?:straight|breadboard)$/.test(sup.between.kind), high = straight ? good.volts : sup.between.volts || 0, over = high > 1.03 * vmax, much = high > MUCH * vmax
  const time = [0, 1, 2].map(k => mid.stops ? null : lasts(s, [bad, mid, good][k].out, k)), tidyTime = m => m === null ? null : m < 10 ? rnd(m, 1) : rnd(m, 0)
  const limit = much ? 'over-voltage' : mid.limit ?? (over ? 'over-voltage' : null), says = []
  const most = s.amps_max && mid.out > s.amps_max * 1.05 && s.cells
  if (over) says.push(`Up to ${say(high)} V reach the servo. ${much ? 'It is made for' : 'Its limit is'} ${say(vmax)} V at most.`)
  if (mid.stops) says.push(`They ask for ${amp(Math.min(amps, count * stallOf(servo)))} A. The ${limit === 'regulator' ? 'regulator' : 'supply'} gives about ${amp(mid.amps * groups)} A, then it limits or switches off and the servos reset.`)
  else if (limit === 'regulator') says.push(mid.volts < .97 * setTo(sup, servo) ? 'The battery has too few volts for this regulator: it needs about 1.5 V more than it gives.' : 'The regulator works at its limit and gets hot.')
  else if (limit === 'battery') says.push(`Under this load the battery falls from ${say(mid.open)} to ${say(Math.max(0, mid.open - s.ohms * mid.out))} V.`)
  else if (limit === 'wires') says.push(`The wires and contacts eat ${say(mid.open - mid.volts)} V.`)
  if (most && !moment) says.push(`${amp(mid.out * groups)} A is more than this battery gives for long.`)
  if (!mid.stops) says.push(`About ${say(mid.volts)} V at the servos, ${rnd(100 * mid.strength, 0)}% of the strength in our table.`)
  return {volts_at_servo: rnd(mid.volts), strength: rnd(mid.strength), amps: rnd(mid.amps * groups), battery_amps: rnd(mid.out * groups), limit: limit ?? (most && !moment ? 'battery' : null), shuts_down: mid.stops, minutes: tidyTime(time[1]),
    range: {volts: [rnd(Math.min(bad.volts, mid.volts)), rnd(Math.max(good.volts, mid.volts))], strength: [rnd(Math.min(bad.strength, mid.strength)), rnd(Math.max(good.strength, mid.strength))],
      minutes: time[0] === null ? null : [tidyTime(Math.min(...time)), tidyTime(Math.max(...time))]}, says}
}

// ------------------------------------------------------------------ what robots that people built run on

/** At most two robots with servos like these, the nearest in number: [{n, servo, runs, who, url}] from power.json. None for bus servos, and none with fewer than half or more than
    twice as many servos. What their builders say, not our estimate. */
export function realRobots(servo, count) {
  const group = servo.bus || servo.kind === 'bus' ? null : /^(9g|mini)$/.test(servo.class) || servo.mass < .03 ? 'micro' : servo.torque < 1.3 ? 'standard' : 'strong', far = r => Math.abs(r.n - count), other = r => r.servo === servo.name ? 0 : 1
  return (D?.real.robots || []).filter(r => r.group === group && r.n <= 2 * count && count <= 2 * r.n).sort((a, b) => far(a) - far(b) || other(a) - other(b)).slice(0, 2)
}

// ------------------------------------------------------------------ the answer

const FUSES = [3, 5, 7.5, 10, 15, 20, 25, 30, 40]              // blade fuses that every car shop has

export function powerCheck(sup, servo, count, quick = null) {
  data()
  const stall = count * stallOf(servo), share = D.shares, q = quick ?? {stand: share.stand * stall, walk: share.walk.map(x => x * stall), peak: share.peak.map(x => x * stall)}
  const stand = underLoad(sup, servo, count, q.stand), walk = underLoad(sup, servo, count, q.walk[1]), start_up = underLoad(sup, servo, count, share.start * stall, {moment: true}), all_stalled = underLoad(sup, servo, count, Infinity)
  const peak = underLoad(sup, servo, count, (q.peak ?? q.walk)[1], {moment: true}), s = sup.source, low = {stand: q.stand_range?.[0] ?? q.stand, walk: q.walk[0], peak: (q.peak ?? q.walk)[0]},
    least = {stand: underLoad(sup, servo, count, low.stand), walk: underLoad(sup, servo, count, low.walk), peak: underLoad(sup, servo, count, low.peak, {moment: true})}, b = sup.between, limit = voltsLimit(servo), dangers = [], fix = [], lithium = /^(?:lipo|li-ion|life)$/.test(s.kind)
  const straight = /^(?:straight|breadboard)$/.test(b.kind), high = straight ? s.volts[1] : b.volts || 0, name = servo.name ?? 'this servo', sure = limit.basis === 'estimate' ? ' (our estimate)' : ''
  // before the robot stands almost nothing flows (5 to 10 mA per servo), and the servos get all volts, from a 9 V block too
  const over = high > MUCH * limit.volts, abit = !over && stand.range.volts[1] > 1.03 * limit.volts
  if (over) dangers.push(`Too many volts: ${say(high)} V ${straight && s.cells ? 'when full' : straight ? 'from the supply' : 'from the regulator'}, and ${name} may get ${say(limit.volts)} V at most${sure}. It can burn. Do not connect it like this.`)
  const inBoard = b.kind === 'arduino' || b.also === 'arduino' || s.kind === 'arduino', inBread = b.kind === 'breadboard' || b.also === 'breadboard'
  if (inBoard) dangers.push(`Servo current through the Arduino: it gives about ${say(D.between.arduino.amps)} A, the servos ask for ${amp(q.walk[1])} A and more. It resets, and its regulator or the USB port can break.`)
  if (inBread && q.walk[1] > D.between.breadboard.amps) dangers.push(`A breadboard is good for about ${say(D.between.breadboard.amps)} A. ${amp(q.walk[1])} A heats its contacts and can melt it.`)
  const groups = sup.per ? Math.max(1, count / sup.per) : 1
  const bears = lithium && s.amps_max ? (s.type === 'li-ion false' ? 1 : 1.2) * s.amps_max * groups : Infinity, warm = walk.battery_amps > bears && least.walk.battery_amps <= bears
  if (least.walk.battery_amps > bears) dangers.push(`Walking pulls ${amp(least.walk.battery_amps)} A or more out of a battery that is good for about ${amp(s.amps_max * groups)} A. It gets hot and can swell or burn.`)

  const down = stand.shuts_down || walk.shuts_down || peak.shuts_down, weak = walk.strength < .7 || stand.strength < .7, gone = least.stand.shuts_down || least.walk.shuts_down || least.peak.shuts_down, fails = gone || least.walk.strength < .5 || least.stand.strength < .5      // half: below it the page counts a servo as off, `alive` in ask.js
  const blind = b.amps === null && /^(?:buck|bec|boost)$/.test(b.kind) || !s.cells && !s.label
  const close = walk.strength < .85 || walk.range.strength[0] < .5 || start_up.shuts_down || start_up.strength < .5 || abit || blind || walk.minutes !== null && walk.minutes < 5 || walk.limit === 'battery'
  const verdict = dangers.length ? 'danger' : fails ? 'no' : down || weak || close ? 'tight' : 'ok'

  // what helps, best first
  const target = !straight && b.volts && !over ? Math.min(b.volts, limit.volts) : Math.min(limit.volts, servo.volts >= 6 ? servo.volts : limit.volts > 6 ? 6 : 5), need = Math.max(3, Math.ceil(Math.min(Math.max((q.peak ?? q.walk)[1], q.walk[1] / D.between.bec.true[0], .55 * stall), stall) - 1e-9))      // the label to look for: enough for the hardest moment, for walking on a poor one, and for all servos starting at once. No margin on top, robots that people built walk on less
  let newPack = false
  const cells = target > 9 ? 4 : target > 6.05 || need > 14 ? 3 : 2, bigLithium = s.kind === 'lipo' && s.cells >= cells
  const reg = `a BEC or converter that gives ${say(target)} V and ${need} A for long${need > 10 ? ' (or two, each for half of the servos, their plus wires not joined)' : ''}`
  const meter = ' Measure its volts before you connect a servo: new ones can be set to anything.'
  const pack = `a ${cells}S LiPo of about ${Math.max(1000, Math.ceil(need * 1.2 * target / (3.6 * cells) / 10 / .5) * 500)} mAh and ${reg}`
  if (over && s.kind === '9v') newPack = Boolean(fix.push(`Do not use a 9 V block for servos: too many volts at rest, far too few amps when they move. Use ${pack}.${meter}`))
  else if (over && s.amps_max && !s.cells && s.volts[1] * s.amps_max * .85 < target * (q.peak ?? q.walk)[1]) fix.push(`Use a supply that gives ${say(target)} V and ${need} A itself.`)
  else if (over) fix.push(`Put ${reg} between ${s.cells ? 'battery' : 'supply'} and servos.${meter}`)
  if (dangers.some(d => /Arduino/.test(d))) fix.push('Give the servos their own supply. The Arduino shares only ground and signal with them.')
  if (inBread) fix.push('Solder thick wires (18 AWG or thicker) or use screw terminals for the servo power. Only signals may go through the breadboard.')
  if (!over && (down || weak || walk.limit === 'battery' || s.kind === 'alkaline' || s.kind === '9v')) {
    if (walk.limit === 'regulator' && s.cells && s.volts_mid < (b.volts || servo.volts) + 1.6 && !walk.shuts_down) fix.push('Use a battery with one more cell in a row, or a regulator that works with less difference between input and output.')
    else if (/^(?:buck|bec|boost)$/.test(b.kind) && (walk.limit === 'regulator' || peak.limit === 'regulator')) fix.push(`Use ${reg}. Count on 40 to 70% of the amps printed on cheap boards.${meter}`)
    else if (!bigLithium || walk.limit === 'battery') newPack = Boolean(fix.push(`Use ${pack}.${meter}`))
  }
  const regulated = /^(?:buck|bec|boost)$/.test(b.kind)
  if (verdict === 'tight' && regulated && b.kind !== 'boost' && s.cells && s.volts[0] < (b.volts || Math.max(setTo(sup, servo), Math.min(6, limit.volts))) + 1.5) fix.push('One more cell in a row helps: a regulator wants 1.5 to 2 V more at its input than it gives, also when the battery is nearly empty.')
  if (s.kind === 'alkaline' && !over) fix.push(`Quick help: NiMH cells in the same holder. They hold their volts far better, but start at ${say(1.4 * s.cells)} V, not ${say(1.6 * s.cells)}.`)
  if (blind) fix.push(`Find out how many amps your ${!s.cells && !s.label ? 'supply' : 'regulator'} gives. You need about ${need} A.${regulated && !b.volts ? meter : ''}`)
  if (verdict !== 'ok' && !over && start_up.limit && (start_up.shuts_down || start_up.strength < .5)) fix.push('Start the servos one after another, 0.1 to 0.2 s apart, and feed the Arduino from its own supply, with ground joined, so that it does not reset.')
  if (abit) fix.push(`Up to ${say(stand.range.volts[1])} V when full is over the ${say(limit.volts)} V limit of ${name}${sure}. It can run hot and fail early. A regulator avoids it.`)
  // the page shows two or three lines, and the battery is what can start a fire: always among them, also when it is us who say "use a LiPo"
  if (lithium || newPack || / sub-C$/.test(s.type)) {
    const most = (q.peak ?? q.walk)[1], through = !straight || over || newPack, amps = most / groups * (through ? target / ((newPack ? 3.75 * cells : s.volts_mid) * .85) : 1)
    const fuse = FUSES.find(f => f >= 1.5 * amps), wire = [22, 20, 18, 16, 14, 12].find(g => D.wires.awg[g][1] >= Math.max(fuse ?? Infinity, 1.25 * most / groups)), type = newPack ? 'lipo' : s.kind
    const name = {lipo: 'LiPo', 'li-ion': 'Li-ion', life: 'LiFe'}[type]
    fix.splice(Math.min(1, fix.length), 0, (newPack ? 'A LiPo needs care: ' : 'Battery safety: ') + (wire ? `a fuse of about ${say(fuse)} A close to its plus side, power wires of ${wire} AWG or thicker` : 'split the servos into groups, each with its own fuse and thick wires')
      + (name ? `, stop at ${type === 'life' ? '2.8' : '3.3'} V per cell. Charge it only with a ${name} charger, and stay with it.` : '. A short circuit can melt its wires.')
      + (s.parallel > 1 && !newPack ? ' Join packs or cells side by side only when they are the same type and equally full.' : ''))
  }

  const pct = rnd(100 * walk.strength, 0), at = `about ${say(walk.volts_at_servo)} V at the servos`
  const who = walk.limit === 'regulator' || peak.limit === 'regulator' ? 'regulator' : 'supply'
  const why = over || dangers.length && b.kind !== 'straight' ? dangers[0] + (over && (down || weak) ? ' It is also too weak when the robot walks.' : '')
    : least.stand.shuts_down ? `The ${who} gives up when the robot only stands: the servos ask for ${amp(low.stand)} A or more.`
    : gone ? `The ${who} gives up when the robot walks: the servos ask for ${amp(least.walk.shuts_down ? low.walk : low.peak)} A or more.`
    : verdict === 'tight' && down ? `Perhaps enough: walking takes ${amp(q.walk[0])} to ${amp(q.walk[1])} A, and this ${who} gives about ${amp((stand.shuts_down ? stand : walk.shuts_down ? walk : peak).amps)} A.`

    : dangers.length ? dangers[0]
    : weak && !walk.limit ? `Too few volts for ${name}: it needs ${say(servo.volts)} V for the strength in our table, and walking leaves ${at}, ${pct}%.`
    : weak && verdict === 'tight' ? `Perhaps enough: walking takes ${amp(q.walk[0])} to ${amp(q.walk[1])} A, and at the upper end ${at.replace('at the', 'reach the')}.`
    : weak ? `This supply is too weak: walking leaves ${at}, ${pct}% of their strength.`
    : verdict === 'tight' ? (blind && walk.strength >= .85 ? `Enough if the ${s.cells || s.label ? 'regulator' : 'supply'} gives ${need} A. We do not know that.` : walk.strength < .85 ? `It is tight: walking leaves ${at}, ${pct}% of their strength.` : start_up.shuts_down || start_up.strength < .5 ? `Enough to walk, with ${at}, but not when all servos start at once.` : abit ? `Enough, with ${at}, but ${say(stand.range.volts[1])} V when full is more than ${name} should get.`
      : walk.minutes !== null && walk.minutes < 5 ? `Enough, with ${at}, but only for about ${say(walk.minutes, 0)} minutes.` : s.cells ? `It works with a good and full battery, with ${at}. A weak or empty one is not enough.` : `Just enough, with ${at}, if the supply gives what its label says. Many do not.`)
    : `Enough: ${at} while it walks.`
  return {...least, most: {stand, walk, peak}, start_up, all_stalled, verdict, why: why + (warm && verdict === 'tight' ? ` Walking may pull ${amp(walk.battery_amps)} A out of a battery that is good for about ${amp(s.amps_max * groups)} A: feel it after a minute, and stop if it gets warm.` : ''), dangers, fix, unsure: sup.unsure ?? []}
}
