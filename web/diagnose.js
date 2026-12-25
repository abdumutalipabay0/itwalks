/* Fault finder for a walking robot that exists and misbehaves.  (MIT)  Pure functions: no simulation, no network, no dependencies but voltsLimit from power.js, browser and node.

   INTERFACE
   diagnose({symptom, limits, power, facts}) -> [{id, cause, why, test, fix, weight, first, danger, confirmed, of}]
     Possible causes, not a verdict: print them under a heading like "Look here first". Most likely first. Show those with `first` (at most three), the rest behind "more". All texts are ready to print.
       id: short name of the cause, stays the same      cause, why, test, fix: text; `why` has this robot's numbers, or says that they are missing
       weight: 0..1, only for the order. NOT a probability, never print it
       danger: true when the numbers say that something can burn or break. Those come first, and every other test then waits until it is fixed
       confirmed, of: this cause was found in `confirmed` of the `of` solved cases with this symptom (notes: research2/faults.md). Small numbers, no percentages
   nextQuestion({symptom, limits, power, facts}) -> {fact, ask, how} | null
     The one missing thing that would help most, and how to find it out. null: nothing important is missing, or it would need a test that is not safe now.
   SYMPTOMS: [{id, label, before}]      sinks, shakes, resets, hot, falls, one_leg. `before`: print it above the list, null for most

   Everything but `symptom` may be missing or null.
     limits: from limits(). Used: level, load, joint, mass, leg, max_kg
     power:  from powerCheck() in power.js. Used: stand, walk, start_up, verdict, dangers, fix
     facts, all optional:
       servo          entry of the servo table, with its name; its numbers are never written down here
       count          how many servos
       supply         from findSupply() in power.js: tells whether a regulator or the Arduino is in between. Its parts work too: source, between
       weight_known, leg_known    true when the visitor gave the number. Otherwise the text says that it is our guess
       volts_rest     at a servo plug, robot switched on, no load on the legs
       volts_standing at the same plug while the robot stands or tries to
       volts_battery  at the battery at that same moment
       lifted_ok      held in the air, do all legs move as they should?
       alone_ok       does the bad servo work well when it is the only one plugged in?
       swap_follows   two equal servos swapped: did the fault move along with the servo?
       touch_stops    does the shaking stop when you hold the leg lightly?
       brain_ok       fed from USB or its own battery, does the controller keep running while the servos move?
       at_once        did it smoke or get hot the moment the battery was plugged in?
       skip: [fact]   questions the visitor cannot answer: they are not asked again */

import {voltsLimit} from './power.js'

export const SYMPTOMS = [
  {id: 'sinks', label: 'sinks or cannot get up', before: null},
  {id: 'shakes', label: 'shakes or twitches', before: null},
  {id: 'resets', label: 'resets or loses the servos', before: null},
  {id: 'hot', label: 'gets hot, smokes or burns', before: 'Unplug the battery now. Do not use a servo, wire or battery again that smoked, melted or is swollen. Never charge or press a swollen battery. Put it outside, away from anything that burns, and take it to battery recycling.'},
  {id: 'falls', label: 'walks badly or falls', before: null},
  {id: 'one_leg', label: 'one leg is weaker or wrong', before: null},
]

/** Solved cases per symptom, and how often each cause was found. Counted by script from faults.md, 25 Dec 2026. A 0 is usual advice that nobody confirmed. */
export const CONFIRMED = {
  sinks: {of: 9, overload: 2, wires: 2, supply: 1, regulator: 1, horn: 1, servo: 1, brain: 1},
  shakes: {of: 9, supply: 2, play: 2, signal: 2, regulator: 1, code: 1, brain: 1, wires: 0, overload: 0},
  resets: {of: 13, brain: 5, supply: 3, regulator: 1, board: 1, arduino: 1, servo: 1, cable: 1, wires: 0},
  hot: {of: 3, servo: 2, polarity: 1, overload: 0},
  falls: {of: 2, overload: 1, gait: 1, supply: 0, regulator: 0, wires: 0, horn: 0},
  one_leg: {of: 6, horn: 2, type: 2, servo: 1, code: 1},
}

// ------------------------------------------------------------------ small things

const num = v => typeof v === 'number' && Number.isFinite(v)
const say = (v, n = 1) => String(Math.floor(v * 10 ** n + .5) / 10 ** n)
const kg = m => m < .995 ? `${Math.max(1, Math.round(100 * m))}0 g` : `${say(m, 2)} kg`
const pct = v => `${say(100 * v, 0)}%`
const METER = 'Set the multimeter to DC volts, red lead in the V socket, never in the A socket. Push the tips into the back of one servo plug: black on minus, red on plus. They must not touch each other.'
const HOLD = 'Put a box just under the body to catch it, and stop if anything gets hot.'

/** The most this servo may get, or null when nobody can say. */
const most = servo => { try { return voltsLimit(servo).volts } catch { return null } }

/** The facts, with the supply in one piece however it was handed over. */
const tidy = facts => { const f = facts ?? {}; return {...f, supply: f.supply ?? (f.source || f.between ? {source: f.source, between: f.between} : null)} }

/** All that the causes look at, worked out once. */
function look({symptom, limits, power, facts}) {
  const f = tidy(facts), L = limits ?? null, P = power ?? null, between = f.supply?.between?.kind ?? null, source = f.supply?.source?.kind ?? null, behind = f.supply?.between?.also ?? null
  const regulated = /^(?:buck|bec|boost)$/.test(between ?? '')
  // measured beats computed: a sag of a fifth is a fault, a tenth is a hint
  const rest = num(f.volts_rest) ? f.volts_rest : null, stand = num(f.volts_standing) ? f.volts_standing : null, full = rest ?? f.servo?.volts ?? null
  const sag = stand !== null && full ? 1 - stand / full : null
  const max = most(f.servo), seen = Math.max(rest ?? 0, stand ?? 0), high = max && seen > 1.03 * max ? {volts: seen, max, burns: seen > 1.2 * max} : null      // the same two steps as in power.js
  const at = P && (symptom === 'sinks' || symptom === 'hot' ? P.stand : symptom === 'resets' ? P.start_up : P.walk)
  const blind = regulated ? !f.supply.between.amps : Boolean(f.supply?.source && !f.supply.source.cells && !f.supply.source.label)      // our estimate then only hopes that the amps are there
  let volts = 0                                            // how strongly the numbers say that too little arrives at the servos
  const gap = stand !== null && num(f.volts_battery) ? f.volts_battery - stand : null, low = stand !== null && num(f.servo?.volts) && stand < .8 * f.servo.volts      // steady, but too few for this servo
  if (sag !== null) volts = sag >= .2 ? 3 : sag >= .1 || gap >= .4 && !regulated ? 1.5 : low ? 1 : -2
  else if (at) volts = P.stand?.shuts_down ? 2.5 : at.shuts_down ? 2 : at.strength < .7 ? 2 : at.strength < .85 ? 1 : P.verdict === 'ok' || !blind && at.strength >= .95 && at.range?.strength?.[0] >= .75 ? -1 : .5      // "tight" because of too many volts is no sign of too few
  // where they get lost: battery steady and plug low means behind the battery
  let where = null
  if (sag !== null && volts >= 1.5 && gap !== null) {
    const empty = f.supply?.source?.volts?.[0]
    if (regulated) where = num(empty) && f.volts_battery < .85 * empty ? 'supply' : 'regulator'      // the battery is fine, what comes after it is not
    else if (gap < .4) where = 'supply'
    else if (f.supply) where = 'wires'
  } else if (volts === 1 && low) where = 'supply'
  else if (sag === null && volts > 0) where = {battery: 'supply', regulator: 'regulator', wires: 'wires'}[at?.limit] ?? null
  // a step-down regulator needs about 2 V more than it gives; two lithium cells for 6 V are too few when they are nearly empty
  const cells = f.supply?.source?.cells, gives = f.supply?.between?.volts || Math.max(6, f.servo?.volts ?? 0), thin = regulated && between !== 'boost' && cells && f.supply.source.volts[0] < gives + 1.5
  return {symptom, f, L, P, at, high, thin, blind: blind && sag === null, between, source, behind, rest, stand, full, sag, gap, low, volts, where, fed: sag !== null && volts < 0, name: f.servo?.name ?? 'the servos', regulated, known: Boolean(f.supply), arduino: between === 'arduino' || source === 'arduino' || behind === 'arduino'}
}

/** Evidence for one of the three places where volts get lost. */
const lost = (c, place) => c.volts <= 0 ? c.volts : c.where === null ? c.volts - (place === 'supply' ? 0 : .5) : c.where === place ? c.volts : c.volts - 2

const PLACE = {supply: 'the battery or adapter', regulator: 'the regulator', wires: 'the wires'}
const lostText = (c, place) => c.blind && place === (c.regulated ? 'regulator' : 'supply') && !c.at?.shuts_down ? `You did not say how many amps ${PLACE[place].replace(' or adapter', '')} gives.${c.at ? ` The servos ask for about ${say(c.at.amps)} A ${c.symptom === 'resets' ? 'when they all start' : c.symptom === 'sinks' || c.symptom === 'hot' ? 'only to stand' : 'when it walks'}.` : ''}`
  : c.volts > 0 && c.where && c.where !== place ? `The numbers point to ${PLACE[c.where]} instead.` : voltsText(c)

/** What power.js would change first. When that is a LiPo, its fuse and charger must stand right beside it. */
function repair(P) {
  const first = P?.fix?.[0], care = P?.fix?.find(x => /^A LiPo needs care/.test(x))
  return first && /LiPo of about/.test(first) && care ? `${first} ${care}` : first
}

function voltsText(c) {
  if (c.stand !== null && c.sag < .1 && c.gap >= .4 && !c.regulated) return `You measured ${say(c.f.volts_battery)} V at the battery and ${say(c.stand)} V at the servos at the same moment. The rest gets lost on the way.`
  if (c.stand !== null && c.sag < .1 && c.low) return `You measured ${say(c.stand)} V at the servos under load. It hardly falls, but the strength in our table needs ${say(c.f.servo.volts)} V.`
  if (c.stand !== null) return c.sag >= .1 ? `You measured ${say(c.stand)} V at the servos under load${c.rest !== null ? ` and ${say(c.rest)} V without` : c.full ? `; ${c.name} should get about ${say(c.full)} V` : ''}. That is too much loss.`
    : c.high ? `You measured ${say(c.stand)} V at the servos under load. That is not too little but too much: ${c.name} may get ${say(c.high.max)} V.`
    : `You measured ${say(c.stand)} V at the servos under load, so they do get their volts.`
  if (!c.at) return ''
  const when = c.symptom === 'sinks' || c.symptom === 'hot' ? 'when it stands' : c.symptom === 'resets' ? 'when all servos start at once' : 'when it walks'
  if (c.at.shuts_down) return `Our estimate: ${when}, the servos ask for more amps than this supply gives.`
  return num(c.at.volts_at_servo) && num(c.at.strength) ? `Our estimate: ${when}, about ${say(c.at.volts_at_servo)} V reach the servos, ${pct(Math.min(1, c.at.strength))} of the strength in our table.` : ''
}

function loadText(c) {
  const {L, f} = c
  if (!L || !L.level) return ''
  const guess = f.weight_known === true && f.leg_known === true ? '' : f.weight_known === true ? ' The leg length is our guess, not yours.' : f.leg_known === true ? ' The weight is our guess, not yours.' : ' Weight and leg length are our guess, not yours.'
  const most = L.max_kg?.holds, part = num(L.load) && L.load > 0 ? ` The hardest working servo uses ${pct(Math.min(1, L.load))} of its strength only to stand; for a long time about a third is fine.` : ''
  const size = num(L.mass) && num(L.leg) ? `At ${kg(L.mass)} and ${say(100 * L.leg, 0)} cm legs` : 'At this size'
  if (L.level === 'sinks') return `${size} it is too heavy for ${c.name}${num(most) && most > 0 ? `: they hold about ${kg(most)}` : ''}.${guess}`
  return `${size} ${c.name} can hold it${L.level === 'doubtful' ? ', but hardly while walking' : ''}.${part}${guess}`
}

// ------------------------------------------------------------------ the causes
// e: what this robot's numbers say, from -2 (against) over 0 (nothing known) to 3 (clearly for). null: impossible for this robot.
// off: true when its test is done with the battery unplugged, so it is safe at any time

const CAUSES = {
  overload: {
    name: 'Too much weight or too long a lever for the servos',
    e: c => {
      let e = !c.L ? 0 : c.L.level === 'sinks' ? 2.5 : c.L.level === 'doubtful' ? 1 : num(c.L.load) && c.L.load > .36 ? 1 : -1
      if (c.L && c.f.weight_known !== true) e -= Math.sign(e) * .5            // our own guess of the weight proves less
      if (c.f.lifted_ok === true) e += .5
      if (c.f.lifted_ok === false) e -= 1.5
      return c.fed ? e + 1 : e
    },
    why: c => [loadText(c), c.f.lifted_ok === true ? 'It moves well in the air, so it is the weight that stops it.' : c.f.lifted_ok === false ? 'It is wrong in the air too, so weight is not the reason.' : '', c.fed ? voltsText(c) : ''].filter(Boolean).join(' '),
    test: c => c.symptom === 'hot' ? 'Use only servos that never smoked. Rest the body on a box so that the feet hang free, let it move for 5 minutes and stay with it. Switch off and touch the servos briefly. Cool in the air but hot on the ground: it is the load.'
      : c.symptom === 'falls' ? 'Let it stand still on all legs for one minute, then lift one foot by hand. If the others give way, they are too weak to walk.'
      : c.symptom === 'shakes' ? 'Lift the robot off the ground. If the shaking stops in the air and comes back on the ground, the load is too much.'
      : 'Move the feet closer to the body, straight under the lifting servos, and try again. If it now stands, the lever was too long. It costs nothing.',
    fix: c => {
      const most = c.L?.max_kg?.holds, over = num(most) && num(c.L.mass) ? c.L.mass - most : null
      if (c.L?.level === 'sinks' && !num(most)) return 'Shorter legs or stronger servos. At this leg length even the bare robot is too heavy for these servos.'
      return `${over > 0 ? `Take off ${kg(over)} or more, or` : 'First'} bring the feet closer to the body or make the legs shorter: half the distance needs half the strength. Only then buy stronger servos, and check that the supply can feed them.`
    },
  },
  supply: {
    name: 'The battery or adapter cannot give enough amps',
    e: c => lost(c, 'supply'),
    why: c => lostText(c, 'supply'),
    test: c => `${METER} Read it with the legs in the air, then while the robot stands. ${HOLD} If it falls by more than a fifth, measure at the battery too. The battery falls as well: it is too weak or empty. No meter: try new cells, or rechargeable ones fully charged in their own charger. Never charge alkaline cells.`,
    fix: c => c.volts > 0 && repair(c.P) || 'A battery made for high current (a NiMH pack, or a LiPo with a fuse), with volts that fit the servos and its own charger. Alkaline AA cells and 9 V blocks are too weak for most walking robots.',
  },
  regulator: {
    name: 'The regulator is too small, or gets too few volts',
    e: c => c.known && !c.regulated ? null : c.thin && c.sag === null ? Math.max(1.5, lost(c, 'regulator')) : Math.max(c.blind ? .5 : -2, lost(c, 'regulator')),
    why: c => (c.thin && c.sag === null ? `Your battery falls to about ${say(c.f.supply.source.volts[0])} V before it is empty. A regulator needs about 2 V more than it gives, and fails first when the robot pushes. ` : '') + (c.thin && c.where === 'supply' ? '' : lostText(c, 'regulator')) || (c.regulated && c.f.supply.between.amps ? `Yours is sold as ${say(c.f.supply.between.amps)} A. Cheap ones give less for long.` : ''),
    test: () => `${METER} Read the input and the output of the regulator while the robot stands. ${HOLD} Input steady but output falls: the regulator is the weak part.`,
    fix: c => (c.at?.limit === 'regulator' || c.where === 'regulator') && repair(c.P) || 'A regulator for more amps, or one for each half of the legs with the outputs not joined. Its input needs about 2 V more than its output, so perhaps one more cell in a row. Measure its output before you connect a servo.',
  },
  wires: {
    name: 'Volts get lost in thin wires, plugs or a breadboard',
    e: c => c.between === 'breadboard' || c.behind === 'breadboard' ? Math.max(1.5, lost(c, 'wires')) : lost(c, 'wires'),
    why: c => c.between === 'breadboard' || c.behind === 'breadboard' ? `Your servo current runs through a breadboard. ${voltsText(c)}`.trim() : lostText(c, 'wires'),
    test: () => `${METER} Read it while the robot stands, then read the battery at the same moment. ${HOLD} More than half a volt between the two is lost on the way.`,
    fix: () => 'Take the servo power off the breadboard. Run short, thick wires (18 AWG or thicker) from the supply to the servo board, soldered or in screw terminals.',
  },
  brain: {
    name: 'The controller loses its own power for a moment',
    e: c => c.f.brain_ok === true ? 3 : c.f.brain_ok === false ? -2 : c.volts > 0 ? c.volts - (c.symptom === 'resets' ? 0 : 1.5) : 0,      // low volts at the servos are low volts for a controller that shares them
    why: c => c.f.brain_ok === true ? 'With its own power it keeps running, so the servos pull its supply down.' : voltsText(c),
    test: () => 'Feed only the controller from USB or its own small battery, and take its plus wire off the servo supply. Leave ground joined. If it now keeps running while the servos move, this was it.',
    fix: () => 'Give the controller its own regulator or battery, with ground joined to the servos. Start the servos one after another. A 1000 to 2200 uF capacitor at the input of the controller helps with short dips. It must be made for at least double the volts there, and plus and minus the right way round, or it bursts.',
  },
  arduino: {
    off: () => true,
    name: 'The servos are fed through the Arduino',
    e: c => c.arduino ? 3 : c.known ? null : 0,
    why: c => c.arduino ? 'You said that the servo power goes through the Arduino. It is not made for that and can burn.' : '',
    test: () => 'Unplug everything and follow the red servo wires. If they end at the 5V pin of the Arduino, this is it.',
    fix: () => 'Give the servos their own supply. Only the signal wires and ground go to the Arduino.',
  },
  signal: {
    off: () => true,
    name: 'No common ground, or a disturbed signal',
    e: c => (c.f.lifted_ok === false ? 1 : 0) + (c.fed ? 1 : 0) - (c.f.touch_stops === true ? 1 : 0),
    why: c => [c.f.lifted_ok === false ? 'It also happens in the air, so weight is not the reason.' : '', c.fed ? voltsText(c) : ''].filter(Boolean).join(' '),
    test: () => 'Switch off and unplug. With the meter on the beep setting, touch minus of the servo supply and GND of the controller. No beep: the ground wire is missing.',
    fix: () => 'Join minus of the servo supply and GND of the controller with a wire. Keep signal wires short and away from the thick power wires.',
  },
  play: {
    name: 'Play in the joint, or a very cheap servo that hunts for its position',
    e: c => c.f.touch_stops === true ? 3 : c.f.touch_stops === false ? -1.5 : c.fed ? .5 : 0,
    why: c => c.f.touch_stops === true ? 'It stops when you hold it lightly. That is typical for play, not for a weak supply.' : c.fed ? voltsText(c) : '',
    test: () => 'While it shakes, hold the leg lightly with two fingers. If it stops and starts again when you let go, it is play.',
    fix: () => 'Tighten the servo and its horn. A thin fibre washer or a rubber band on the joint calms it. If it is only one servo, swap it.',
  },
  servo: {
    off: c => c.symptom === 'hot',
    name: 'A servo is damaged or worn out',
    e: c => (c.f.swap_follows === true ? 3 : c.f.swap_follows === false ? -2 : 0) + (c.f.alone_ok === false ? 1.5 : c.f.alone_ok === true ? -2 : 0),
    why: c => c.f.swap_follows === true ? 'The fault moved along with the servo.' : c.f.swap_follows === false ? 'The fault stayed at its place when you swapped the servo, so the servo is probably fine.'
      : c.f.alone_ok === false ? 'It does not work well even as the only one plugged in.' : c.f.alone_ok === true ? 'It works well alone, so the servo is probably fine.' : '',
    test: c => c.symptom === 'hot' ? 'Unplug it and take it off the leg. Turn its arm slowly by hand. If it jams at one place, a gear is broken. Do not plug in a servo that smoked.'
      : c.symptom === 'resets' ? 'Rest the body on a box. Unplug one servo at a time and try again. If the resets end without one of them, that servo is bad.'
      : 'Switch off and swap two equal servos between two legs. If the fault moves along with the servo, the servo is bad.',
    fix: () => 'Put in a new servo of the same type. Before you fasten its arm, let it go to its middle position, and make sure that the leg never pushes against a stop.',
  },
  horn: {
    name: 'The servo arm sits wrong, or the leg is not calibrated',
    e: c => (c.f.swap_follows === false ? 2 : c.f.swap_follows === true ? -1.5 : 0) + (c.f.lifted_ok === false ? .5 : 0),
    why: c => c.f.swap_follows === false ? 'The fault stayed at the leg when you swapped the servo.' : c.f.lifted_ok === false ? 'It is wrong in the air too, so weight is not the reason.' : '',
    test: () => 'Hold the robot in the air and send all servos to their middle position. Compare left and right. A leg that stands at another angle, or a servo that hums against a stop, has its arm on wrong.',
    fix: () => 'Take the arm off that servo, send the servo to its middle, put the arm back on at the angle from the plan, then calibrate. If a servo hums against a stop, switch off at once.',
  },
  type: {
    name: 'That servo is made for endless turning (a 360 degree servo)',
    e: c => c.f.swap_follows === false ? -2 : c.f.swap_follows === true ? 1 : 0,
    why: c => c.f.swap_follows === false ? 'The fault stayed at the leg when you swapped the servo.' : c.f.swap_follows === true ? 'The fault moved along with the servo.' : '',
    test: () => 'Take the leg off that servo and send it to 45, then to 135 degrees. A normal servo stops at both. One that keeps turning is the wrong type.',
    fix: () => 'Swap it for the 180 degree version. They look the same, so read the listing.',
  },
  code: {
    name: 'The program sends that leg something wrong',
    e: c => (c.f.alone_ok === true && c.symptom === 'one_leg' ? 1 : 0) + (c.f.swap_follows === false ? .5 : 0) - (c.f.swap_follows === true ? 1.5 : 0),      // where all servos fail, "works alone" speaks for the amps, not for the program
    why: c => c.f.alone_ok === true ? 'The servo works well alone, so look at what it is told when all legs move.' : c.f.swap_follows === false ? 'The fault stayed at the leg when you swapped the servo.' : '',
    test: () => 'Hold the robot in the air and let only this leg move, with nothing else in the program. If it is right alone and wrong with the others, it is the program.',
    fix: () => 'Print the angle that is sent to each servo and compare the bad leg with a good one. Look for a wrong pin, a wrong sign or a missing "else".',
  },
  board: {
    name: 'The servo board is damaged',
    e: c => c.f.alone_ok === false ? -1 : 0,
    why: () => '',
    test: () => `${METER} Is there voltage at the screw terminal of the servo board but none at the servo plugs? Then the board is dead, not the servos.`,
    fix: () => 'A new servo board. Many small ones are not made for the current of large servos: run thick wires from the supply to the servos, and only the signal through the board.',
  },
  cable: {
    name: 'A plug or cable is loose or gets pulled',
    e: () => 0,
    why: () => '',
    test: () => 'Rest the body on a box and switch on. Move one leg at a time and watch the cables. Then wiggle each plug gently. If it resets, you found the place.',
    fix: () => 'Take off screen and USB cables before it walks. Give every cable some slack at the joints and fasten the plugs.',
  },
  polarity: {
    off: () => true,
    name: 'Plus and minus are swapped, or there is a short circuit',
    e: c => c.f.at_once === true ? 3 : c.f.at_once === false ? -2 : 0,
    why: c => c.f.at_once === true ? 'It happened the moment the battery was plugged in.' : '',
    test: () => 'Leave the battery unplugged. Compare the colours on both halves of the plug: red must meet red. Then, with the meter on the beep setting, touch plus and minus of the robot side. A lasting beep means a short circuit.',
    fix: () => 'Correct the plug before you connect anything again. Makers do not agree on which side is plus. Put a fuse close to the battery. What smoked has to be replaced.',
  },
  gait: {
    name: 'The weight is not over the feet that stay on the ground',
    e: c => (c.L && c.L.level === 'race' ? .5 : c.L?.level === 'sinks' ? -1.5 : 0) + (c.volts < 0 ? .5 : 0),
    why: c => c.L?.level === 'race' ? `${loadText(c)} So strength is probably not the reason.` : '',
    test: () => 'Stop it in the middle of a step, with one foot up, and hold it lightly. If it tips towards the lifted foot, the weight is in the wrong place.',
    fix: () => 'Move the body over the other feet before a foot goes up. Take smaller and slower steps, set the feet a little wider, and move the battery to the middle. No walk yet? "Prove it" below finds one for this body and gives you its Arduino code.',
  },
}

// ------------------------------------------------------------------ the answer

/** What can burn or break, from the numbers in power.js. Its own entry, always on top. */
function dangers(c) {
  const list = (c.P?.dangers ?? []).filter(d => !(/Arduino/.test(d) && c.arduino && 'arduino' in CONFIRMED[c.symptom]))
  // what the meter says counts, also when we know nothing about the supply
  if (c.high?.burns && !list.some(d => /Too many volts/.test(d))) list.unshift(`You measured ${say(c.high.volts)} V at the servos, and ${c.name} may get ${say(c.high.max)} V at most. It can burn.`)
  if (!list.length) return []
  const volts = /Too many volts|You measured/.test(list[0])
  return [{
    id: volts ? 'volts' : 'danger', cause: volts ? 'Too many volts for the servos' : 'The way it is powered can burn something', why: list.join(' '),
    test: volts ? `Unplug the servos first. Then set the multimeter to DC volts and measure plus and minus where the servos get their power.` : 'Unplug the battery. Look and smell for melted plastic at plugs, breadboard and wires, and for a swollen battery.',
    fix: c.high?.burns && !/^Put /.test(c.P?.fix?.[0]) ? `Set the regulator lower, or put one between battery and servos. Measure it before you connect a servo: at most ${say(c.high.max)} V.` : repair(c.P) ?? 'Do not switch it on again before this is changed.', weight: 1, danger: true, confirmed: 0, of: CONFIRMED[c.symptom].of,
  }]
}

export function diagnose({symptom, limits = null, power = null, facts = null} = {}) {
  const seen = CONFIRMED[symptom]
  if (!seen) throw new Error(`diagnose: unknown symptom ${symptom}`)
  const c = look({symptom, limits, power, facts}), most = Math.max(...Object.entries(seen).filter(([k]) => k !== 'of').map(([, n]) => n))
  let rows = Object.keys(seen).filter(id => id !== 'of').map(id => {
    const cause = CAUSES[id], e = cause.e(c), n = seen[id]
    if (e === null) return null
    const said = cause.why(c), why = !said ? 'None of your numbers speaks for or against it yet.' : e <= -1 && !/probably (?:fine|not)/.test(said) ? `${said} That speaks against it.` : said, danger = e >= 3 && (id === 'arduino' || id === 'polarity')
    // numbers first: half a step of evidence weighs more than all solved cases together
    return {e, id, cause: cause.name, why, test: cause.test(c), fix: cause.fix(c), weight: danger ? 1 : .9 * Math.min(1, Math.max(0, (e + 2) / 5)) + .08 * n / most, danger, confirmed: n, of: seen.of, off: Boolean(cause.off?.(c))}
  }).filter(Boolean)
  rows.sort((a, b) => b.weight - a.weight)
  // battery, regulator and wires share one symptom, low volts. Say it once, then how to tell them apart
  const told = new Set()
  for (const x of rows) if (x.e > 0 && c.volts > 0 && told.has(x.why)) x.why = 'The same low volts can come from here. The test tells them apart.'; else told.add(x.why)
  // advice that nobody confirmed is only shown when a number speaks for it, or when there is little else
  rows = rows.filter((r, i) => r.confirmed || r.e >= 1 || i < 3 && r.e >= 0)
  const top = dangers(c), all = [...top, ...rows], unsafe = all.some(r => r.danger)
  let shown = 0
  return all.map(({e = 3, off, ...r}) => ({
    ...r, weight: Math.round(100 * r.weight) / 100, first: (r.danger || e > -1) && shown++ < 3,
    // a test with the power on must wait while something can burn
    test: unsafe && !r.danger && !off ? `Only after the danger above is fixed: ${r.test}` : r.test,
  }))
}

const ASK = {
  supply: ['What powers the servos, and what sits between battery and servos?', 'Read the label of the battery or adapter, and of the regulator if there is one.'],
  servo: ['Which servos are in the legs?', 'The name is on the sticker on the case.'],
  volts_standing: ['How many volts reach a servo while the robot stands or tries to?', `${METER} ${HOLD}`],
  weight_known: ['How heavy is the whole robot, with battery?', 'Put it on a kitchen scale.'],
  leg_known: ['How long is a leg?', 'Measure from the first joint at the body along the leg to the foot.'],
  lifted_ok: ['Does it move as it should when you hold it in the air?', 'Hold it by the body, fingers away from the joints.'],
  touch_stops: ['Does the shaking stop when you hold the leg lightly?', 'Two fingers are enough. Do not work against the servo.'],
  brain_ok: ['Does the controller keep running when it has its own power?', 'Feed only the controller from USB or a small battery, take its plus wire off the servo supply, leave ground joined.'],
  at_once: ['Did it start the moment you plugged in the battery, or after some minutes?', 'Do not plug it in again to find out.'],
  swap_follows: ['Swap the bad servo with an equal one from another leg. Does the fault move along?', 'Switch off before you unplug or swap anything.'],
  alone_ok: ['Does that servo work well when it is the only one plugged in?', 'Unplug the others and rest the body on a box.'],
}
const ORDER = {
  sinks: ['servo', 'supply', 'volts_standing', 'weight_known', 'leg_known', 'lifted_ok'],
  shakes: ['supply', 'volts_standing', 'touch_stops', 'lifted_ok', 'servo'],
  resets: ['supply', 'brain_ok', 'volts_standing', 'servo'],
  hot: ['at_once', 'servo', 'supply', 'weight_known', 'leg_known'],
  falls: ['servo', 'weight_known', 'supply', 'volts_standing', 'leg_known'],
  one_leg: ['swap_follows', 'alone_ok', 'lifted_ok'],
}
const POWERED = new Set(['volts_standing', 'lifted_ok', 'touch_stops', 'brain_ok', 'swap_follows', 'alone_ok'])      // needs the robot switched on

export function nextQuestion({symptom, limits = null, power = null, facts = null} = {}) {
  if (!ORDER[symptom]) throw new Error(`nextQuestion: unknown symptom ${symptom}`)
  const f = tidy(facts), unsafe = diagnose({symptom, limits, power, facts}).some(r => r.danger)
  const has = k => k.endsWith('_known') ? f[k] === true : f[k] !== undefined && f[k] !== null
  const fact = ORDER[symptom].find(k => !has(k) && !f.skip?.includes(k) && !(unsafe && POWERED.has(k)))
  return fact ? {fact, ask: ASK[fact][0], how: ASK[fact][1]} : null
}
