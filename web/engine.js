/* itwalks in the browser: robot.json in, a walking gait out. No server, no build step.  (MIT)

   A port of the Python tool in skills/itwalks/scripts (flat floor, robot.json only). When you change one, change the other: web/test compares them.

   import {createEngine, Walker} from './engine.js'
   const engine = createEngine({mujocoUrl, workers, workerUrl})        // all optional; mujocoUrl: a copy of the same version; workers: 0 = everything in this thread
   await engine.ready                                                  // MuJoCo is loaded (1.5 MB); engine.mj is the module, for Walker

   await engine.build(robot)                 -> what `check` tells, plus {geoms, bodies, live} to draw it standing. Throws Problem (plain message).
   await engine.train(robot, {budget, seed, imu, start, maxLoad, signal, onProgress})       -> gait, same keys as gait.json
   await engine.exam(robot, gait, {worlds, shove, spare, seed, maxLoad, signal, onProgress}) -> same keys as result.json, with verdict and problems
   await engine.practise(robot, {...both})   -> {gait, result}: train until a gait is sturdy (at most three times), then the exam, once
   await engine.finish(robot, gait, result, {steer, signal, onProgress})  -> {gait, result} with gait.drive, result.steering and extra weight; steerText(result) says it in words
   await engine.walk(robot, {...all})        -> {gait, result}: practise and finish, what `itwalks walk` does
   await engine.steer(robot, gait, {signal, onProgress})  -> gait.drive (put it there yourself), or null
   await engine.ride(robot, gait, {rides, seconds})       -> {rides, upright}
   await engine.live(robot, gait)            -> the payload of Python's live(): everything Walker or the 3D page needs
   await engine.scene(robot, gait, facts)    -> one entry of DATA.robots for viewer.html (10 s of recorded walk + live)
   await engine.sketch(robot, gait)          -> Arduino sketch, text
   engine.close()

   A robot is robot.json as an object or as text. A servo is a name from SERVOS (upper or lower case), {torque, speed, mass, ...} or
   {name, test: '300 g at 4 cm'}, a known one that somebody tested; "servo_test": '300 g at 4 cm' in robot.json does the same.

   await engine.canStand(robot, {servo, worlds: 4, seed: 5, signal})       // servo: put this one into every joint first
     Does it hold its own weight, also on a floor without grip and with warm servos? Only the standing part of the exam, in fewer worlds, no gait
     needed. A fraction of a second. -> {
       stands: boolean                       // false: the exam will say DOES NOT WALK with any gait. Close calls (load near 0.5) can go either way
       level: 'no' | 'problem' | 'ok'        // 'problem': it stands, but not when weak or warm, or its servos overheat from standing
       says: [text]                          // why, in the words of the exam; empty when 'ok'
       load: 0..1, joint: name               // the hardest working servo: average torque / stall torque
       loads: {joint: 0..1}
       held_no_grip, held_grip, held_no_grip_weak, held_grip_weak: 0..1      // share of the worlds in which it kept its pose; weak: 70% of the torque
       mass: kg, servos: text}               // with the weight of these servos

   await engine.limits(robot, {servo, legs, strength: 1, signal, onProgress})      // "will these servos carry it?" No gait, no training
     servo: put this one into every joint first. legs: leg lengths in m for the chart; without it six, 0.6 to 1.6 times this robot's.
     strength: share of their torque that the servos really have, from underLoad(): changes `level`, `load` and `says`, not the limits. -> {
       servo: name, basis: 'measured' | 'similar' | 'listed' | 'yours'
       mass: kg, leg: m                      // total weight; the longest leg, sum of its links
       level: 'sinks' | 'doubtful' | 'race', load: 0..1, joint: name, says: [text]      // this robot as it is
       gets_up: boolean | null               // false: it cannot get up by itself, neither on a smooth floor nor on one with grip. true is no promise. null on two or three feet
       posts: boolean                        // its legs stand like posts and its servos carry almost nothing: then max_kg, copies and chart are no limit of the servos
       max_kg: {holds, race}                 // the heaviest total at this leg length that does not sink, that is worth a race; null if the bare servos are too much
       copies: [{strength: 1 | .7 | .5 | .3, holds, race}]                              // the same for weak copies
       chart: [{leg, holds, race, bare}]}    // sorted by leg; bare: servos and legs alone, nothing lighter can exist
     onProgress gets {phase: 'limits', part, done: 0..1, result}. `result` is the same object with what is known so far. part 'robot' comes first:
     everything about this robot, with one copy and one point of the chart. Then 'copies' and 'chart', one by one and mixed; with a strength below 1 all
     copies first. A newer call to limits cancels the older one: that one throws an AbortError.
   await engine.quickPower(robot, servo)     // amps before any training: an estimate from walks of trained robots. servo: optional
     -> {volts, stand, stand_range: [low, stand], walk: [low, high], peak: [low, high], stall, regulator, cells, notes: [text]}, amps of all servos together; null without known volts
   await engine.sized(robot, {servo, mass, leg})      // the robot as somebody describes it: this servo everywhere, this total weight (kg, goes into the trunk), this
     leg length (m); all optional -> {robot: robot.json, bare}. bare: null, or kg of servos and legs alone if they weigh more than the wanted total: say so

   await engine.shortlist(robot, {most: 8, signal})      // which servos to try first, of the many in the table -> {servos: [name], below: name | null}
     servos: those that people really use (`seen` in SERVOS; three times for the kind the robot has, because a bus servo needs another board) and that hold this robot
     without overheating while it only stands, at most `most`, from weak to strong.
     below: the best known one that does not, weaker than all of them, to show where the limit is. The same list as `short_list` in limits.py of the tool.

   await engine.compare(robot, [servo, ...], {budget, seed, imu, start, fMax, maxLoad, worlds: 100, shove: false, spare: false, signal, onProgress})
     The same body on several servos (default: the short list). Each learns its own gait, all at the same time; a servo that cannot hold the robot is out
     at once. budget: walks per servo, as in train. worlds: changed worlds in the exam. -> one row per servo, in the order given: {
       servo: name, mass: kg, stand: what canStand says
       out: null | text                      // why it was out before learning; then gait and result are null, distances and up are empty
       gait, result                          // as from train and exam; result.copies and result.spare_kg only with spare: true
       distances: [m], up: [boolean]         // per changed world: how far it got in 10 s, and whether it was still up
       seconds}                              // from the start of compare until this row was done
     reach(row, 2) -> the share of the changed worlds in which it is up and got at least 2 m; 0 for a row that is out
     onProgress gets, with {index, servo} of the row: {phase: 'stand', stand}, {phase: 'out', why}, everything train and exam report, {phase: 'done', row}.
     It throws Problem for an unknown servo and signal.reason (an AbortError) when stopped; then all servos stop.

   onProgress({phase: 'train', round: 1..3, ideas: [{label, score}], walks, budget, best, bestGait, sample: [{gait, score, fell, distance}], history, seconds})
     once per generation. `sample` has up to 12 gaits of the generation that was just tried, good and bad mixed, to show side by side.
   exam and steer report {phase, part, done: 0..1}; steer also {sample: [{gait, stick, score}]}, to show candidates that try a command.

   const w = new Walker(engine.mj, live); w.step([forward, side, turn, go]); w.qpos, w.xpos, w.xquat     // 20 ms per step; w.delete() at the end

   The training is a part of its own: the sections `gait` and `search` below, Engine.train and Engine.practise. Everything else only needs a gait
   {freq, off, sin, cos, sin2, cos2, fb, mode} and, for steering, CMA. So a new way to learn in the Python tool changes nothing outside of them.

   The same seed gives the same gait on any number of workers: all random numbers are drawn here or from a seed that travels with each walk. */

export const VERSION = '0.4.0'
export const MUJOCO_JS = 'https://cdn.jsdelivr.net/npm/@mujoco/mujoco@4.2.0/mujoco.js'
/** SHA-256 of its two files. viewer.html has the same two. They are those of the package whose checksum stands in the npm registry. */
export const MUJOCO_SHA = {js: 'FWisJBLkEaBaD3adzO/X3q1L+vUDRr0E1lSWWp1NqhQ=', wasm: 'Zpt5eNrLW5WOncrPX9S4mZNTgSIXneyBjb7or9Q29Eo='}
export const CTRL_DT = .02                    // the controller runs at 50 Hz, like a hobby servo
const WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2'], NW = 5, NS = 6, W = NW + NS      // per joint: 5 wave numbers, then 6 posture gains
const ODD = [-1, 1, -1, -1, 1, -1]            // sign of each signal seen in a left-right mirror
const SIG_SCALE = [1, 1, 1, .1, .1, .1]
const PACE = 8, HEAT = 14                     // how much the search values speed, and cool motors
const HOT = .33                               // a servo that averages more than about a third of its stall torque overheats
const IDLE = {pwm: [.14, .36], bus: [.06, .14]}      // share of its stall current that a servo draws without load, where nobody lists it
// Holding is not lifting: friction in the gears helps. A servo that holds the share x of the most it can lift takes from hold[0] * x to hold[1] * x of its stall current,
// by what others measured, and `rest` without load. The upper end counts: 1 is as if friction did not help at all, and some servos come close to it after they have lifted
export const HOLD = {pwm: [.3, 1], bus: [.15, .7], rest: .01}
const PRINTED = 600                           // kg/m3: a 3D-printed part, walls and infill, not solid plastic
const AHEAD = [1, 0, 0, 1]                    // the stick: forward, side, turn, go
/** The exam. The same numbers as EXAM in rules.py of the tool; the search never sees these worlds. */
export const EXAM = {worlds: 100, seconds: 10, friction: [.5, 1.2], mass: .2, strength: [.7, 1], stiff: [5, 10], delay: 3, noise: .01, tilt: .03,
  nudge: .2, nudge_time: [4, 7], nudge_lasts: .1,                      // m/s, s, s
  clean: .9, half: .5,                                                 // share of worlds: below `clean` a problem, below `half` it does not walk
  warm: .36, hot: .5,                                                  // average torque / stall torque: above `warm` a problem, above `hot` it does not walk
  slow: [.02, .1], still: [.01, .05],                                  // m/s and body lengths/s: a problem, does not walk
  few: 40, copies: [.45, .6], ladder: [.9, .8, .7, .6, .5, .4, .3], ladder_worlds: 20,
  bump: .006, loads: [.1, .2, .3, .4, .5, .75, 1], load_worlds: 16, load_check: 48,
  no_grip: .1, grip: 1, slippery: .3, grippy: 1.2, weak: .7, stand_worlds: 16, held: .75, risen: .85, level: .9,
  sunk: .003,                                                          // m that overlapping parts may sink deeper than drawn
  knee: .5, kneel: .1,                                                 // a leg on its knee, and how much of the time it may be: only `exam` and `walk` of itwalks.py ask that so far
  low: .003, lean: 8,                                                  // a foot that hardly rises (m) and a trunk that leans (degrees): named in the report of itwalks.py, never judged, and not here
  clash: .003, turns: 2, warmed: .77}                                  // only `exam` and `walk` of itwalks.py use these three so far: parts drawn into each other, a controller that does not turn, warm servos on a battery
const PI = Math.PI, RAD = PI / 180

// Known servos, all at `volts`. torque: N*m when blocked, what heat and current are counted against. lift: N*m it can move, only where that is less. speed: rad/s
// without load. mass: kg. size: m. amps: stall current. idle: least and most amps while it turns without load. rated: the maker's own limit for lasting load,
// as a share of torque. What is missing nobody lists: it gets an estimate. basis: is the strength measured, measured on a similar one, or only listed?
// copies: how many were measured. also: other spellings. Every number with its source: skills/itwalks/references/servos.md
// holds: N*m it resisted without giving way, where somebody measured that and it is more than `lift`. at: [volts, torque] at several volts, where somebody gives them.
// seen: how many question threads and README files of walking robots name it
// servos.json, written by web/make_servos.py: do not edit here
export const SERVOS = {
  "SG90": {torque: 0.124, speed: 8.7, mass: 0.009, size: [0.023, 0.012, 0.029], volts: 5, volts_max: 6, amps: 0.6, idle: [0.09, 0.25], tests: [[0.08, "1 copy"], [0.167, "a shop"]], class: "9g", basis: "measured", copies: 2, seen: 106, also: ["SG90 9g", "9g servo", "SG90s"]},
  "ES08MA-II": {torque: 0.148, speed: 8.7, mass: 0.012, size: [0.023, 0.0115, 0.024], volts: 4.8, volts_max: 6, at: [[4.8, 0.148], [6, 0.178]], class: "9g", basis: "listed", copies: 0, seen: 2, also: ["ES08MA", "ES08MAII", "ES08MA 2"]},
  "MG90S": {torque: 0.118, speed: 10.5, mass: 0.0134, size: [0.023, 0.012, 0.029], volts: 5, volts_max: 6, amps: 0.7, idle: [0.1, 0.25], tests: [[0.053, "20 copies from one shop, 2012"], [0.118, "1 copy, 1.0 to 1.5 kg cm"], [0.167, "a shop"]], class: "9g", basis: "measured", copies: 22, seen: 89, also: ["MG90 S", "MG90"]},
  "MG92B": {torque: 0.304, speed: 8.1, mass: 0.0138, size: [0.023, 0.012, 0.031], volts: 5, volts_max: 6.6, at: [[5, 0.304], [6, 0.343]], class: "9g", basis: "listed", copies: 0, seen: 11, also: []},
  "MG90D": {torque: 0.206, speed: 10.5, mass: 0.013, size: [0.0228, 0.0122, 0.0285], volts: 4.8, volts_max: 6.6, amps: 0.7, idle: [0.12, 0.25], at: [[4.8, 0.206], [6.6, 0.235]], class: "9g", basis: "listed", copies: 0, seen: 6, also: ["TowerPro MG90D"]},
  "SG92R": {torque: 0.244, speed: 10.5, mass: 0.009, size: [0.023, 0.0122, 0.027], volts: 5, volts_max: 6, amps: 0.65, class: "9g", basis: "measured", copies: 1, seen: 3, also: ["TowerPro SG92R", "SG92"]},
  "HXT900": {torque: 0.118, speed: 8.7, mass: 0.0091, size: [0.021, 0.012, 0.022], volts: 4.8, volts_max: 6, amps: 0.7, idle: [0.1, 0.1], class: "9g", basis: "listed", copies: 0, seen: 3, also: ["Hextronik HXT900"]},
  "SF006PRO": {torque: 0.49, lift: 0.216, speed: 6.2, mass: 0.0135, size: [0.0228, 0.012, 0.0272], volts: 5, volts_max: 6, amps: 1.2, idle: [0.35, 0.35], rated: 0.15, class: "9g", basis: "listed", copies: 0, seen: 0, also: ["SF006 Pro", "PiDog V2 servo", "SunFounder SF006PRO"]},
  "FS90": {torque: 0.127, speed: 8.7, mass: 0.009, size: [0.0232, 0.0125, 0.022], volts: 4.8, volts_max: 6, amps: 0.7, idle: [0.1, 0.1], at: [[4.8, 0.127], [6, 0.147]], class: "9g", basis: "listed", copies: 0, seen: 2, also: ["Feetech FS90", "FS90-FB", "FS90-C"]},
  "HD-1160A": {torque: 0.196, speed: 8.7, mass: 0.017, size: [0.028, 0.0132, 0.0296], volts: 4.8, volts_max: 6, amps: 0.68, idle: [0.16, 0.16], at: [[4.8, 0.196], [6, 0.265]], class: "mini", basis: "listed", copies: 0, seen: 1, also: ["Power HD 1160A", "HD1160A"]},
  "Mini Pupper servo": {torque: 0.343, speed: 10.47, mass: 0.0125, size: [0.0232, 0.012, 0.0255], volts: 6, volts_max: 7.4, amps: 1.2, idle: [0.17, 0.17], rated: 0.33, class: "9g", basis: "listed", copies: 0, seen: 0, also: ["MP-Servo", "Mini Pupper 1 servo"]},
  "S3003": {torque: 0.314, speed: 4.55, mass: 0.037, size: [0.04, 0.02, 0.036], volts: 4.8, volts_max: 6, amps: 0.43, idle: [0.105, 0.105], at: [[4.8, 0.314], [6, 0.402]], class: "standard", basis: "listed", copies: 0, seen: 3, also: ["Futaba 3003"]},
  "SG5010": {torque: 0.356, speed: 5.51, mass: 0.047, size: [0.0406, 0.0205, 0.038], volts: 5, volts_max: 6, amps: 0.6, class: "standard", basis: "measured", copies: 1, seen: 3, also: ["SG-5010", "SG 5010", "TowerPro SG5010"]},
  "HS-422": {torque: 0.382, speed: 6.54, mass: 0.0455, size: [0.0406, 0.0198, 0.0366], volts: 6, volts_max: 6, amps: 0.75, idle: [0.13, 0.18], at: [[4.8, 0.304], [6, 0.382]], class: "standard", basis: "listed", copies: 0, seen: 1, also: ["HS422", "HS-425BB", "Hitec 422"]},
  "HS-311": {torque: 0.363, speed: 6.98, mass: 0.043, size: [0.04, 0.02, 0.0365], volts: 6, volts_max: 6, amps: 0.8, idle: [0.16, 0.18], at: [[4.8, 0.294], [6, 0.363]], class: "standard", basis: "listed", copies: 0, seen: 1, also: ["HS311", "HS-322HD", "HS322HD", "HS-322", "Hitec 311", "Hitec 322"]},
  "HS-475HB": {torque: 0.539, speed: 5.82, mass: 0.04, size: [0.0388, 0.0198, 0.036], volts: 6, volts_max: 6, amps: 1.1, at: [[4.8, 0.431], [6, 0.539]], class: "standard", basis: "listed", copies: 0, seen: 1, also: ["HS475HB", "HS-475", "HS475", "Hitec 475"]},
  "HS-485HB": {torque: 0.588, speed: 5.82, mass: 0.045, size: [0.0398, 0.0198, 0.038], volts: 6, volts_max: 6, amps: 1.2, idle: [0.15, 0.2], at: [[4.8, 0.471], [6, 0.588]], class: "standard", basis: "listed", copies: 0, seen: 0, also: ["HS485HB", "HS-485", "HS485", "Hitec 485", "HS-488HB"]},
  "HS-645MG": {torque: 0.941, speed: 5.24, mass: 0.0552, size: [0.0406, 0.0198, 0.0378], volts: 6, volts_max: 6, amps: 2.5, idle: [0.11, 0.45], at: [[4.8, 0.755], [6, 0.941]], class: "standard", basis: "listed", copies: 0, seen: 5, also: ["HS645MG", "HS-645", "HS645", "Hitec 645", "HS 645 MG", "HS-648MG"]},
  "HS-5645MG": {torque: 1.187, speed: 5.82, mass: 0.06, size: [0.0406, 0.0198, 0.0378], volts: 6, volts_max: 6, amps: 2.4, idle: [0.35, 0.45], at: [[4.8, 1.01], [6, 1.187]], class: "standard", basis: "listed", copies: 0, seen: 2, also: ["HS5645MG", "HS-5645", "HS5645", "Hitec 5645"]},
  "MG995": {torque: 0.96, speed: 7.0, mass: 0.055, size: [0.041, 0.02, 0.043], volts: 6, volts_max: 6.6, amps: 2.0, idle: [0.17, 0.4], at: [[5, 0.776], [6, 0.96], [7.2, 1.06]], tests: [[0.814, "1 copy"], [0.961, "1 copy"], [0.99, "1 copy"]], class: "standard", basis: "measured", copies: 3, seen: 24, also: ["MG995R", "MG 995"]},
  "MG996R": {torque: 0.96, speed: 7.0, mass: 0.055, size: [0.041, 0.02, 0.043], volts: 6, volts_max: 6.6, amps: 2.0, idle: [0.17, 0.4], at: [[5, 0.776], [6, 0.96], [7.2, 1.06]], tests: [[0.814, "1 copy"], [0.961, "1 copy"], [0.99, "1 copy"]], class: "standard", basis: "similar", copies: 3, seen: 93, also: ["MG996", "MG 996 R", "MG966R"]},
  "MG946R": {torque: 0.96, speed: 6.2, mass: 0.055, size: [0.0407, 0.0197, 0.0429], volts: 6, volts_max: 6.6, amps: 2.0, idle: [0.17, 0.4], at: [[5, 0.776], [6, 0.96], [7.2, 1.06]], tests: [[0.814, "1 copy"], [0.961, "1 copy"], [0.99, "1 copy"]], class: "standard", basis: "similar", copies: 3, seen: 2, also: ["MG946", "MG 946 R", "TowerPro MG946R"]},
  "MG958": {torque: 1.77, speed: 7.0, mass: 0.065, size: [0.0402, 0.0201, 0.0368], volts: 6.6, volts_max: 6.6, amps: 5.0, class: "standard", basis: "measured", copies: 1, seen: 1, also: ["MG 958", "TowerPro MG958"]},
  "RDS3115": {torque: 1.31, speed: 7.5, mass: 0.06, size: [0.04, 0.02, 0.04], volts: 6.8, volts_max: 6.8, amps: 2.9, class: "standard", basis: "estimate", copies: 0, seen: 2, also: ["RDS3115MG", "RDS3115 MG", "DS3115", "DS3115MG"]},
  "DS3218": {torque: 1.67, speed: 7.5, mass: 0.06, size: [0.04, 0.02, 0.0405], volts: 6.8, volts_max: 6.8, amps: 3.0, at: [[5, 1.19], [6, 1.3], [6.8, 1.67]], tests: [[1.51, "1 copy"], [1.834, "1 copy"]], class: "standard", basis: "measured", copies: 2, seen: 16, also: ["DS3218MG", "ANNIMOS 20KG", "Miuzei 20KG"]},
  "DS3218 PRO": {torque: 1.36, speed: 10.5, mass: 0.06, size: [0.04, 0.02, 0.0405], volts: 6.8, volts_max: 6.8, amps: 3.4, class: "standard", basis: "estimate", copies: 0, seen: 1, also: ["DS3218PRO", "DS3218PRO-180", "DS3218PRO-270", "DS3218MG PRO"]},
  "RDS3218": {torque: 1.94, speed: 6.2, mass: 0.06, size: [0.04, 0.02, 0.04], volts: 6.8, volts_max: 6.8, amps: 2.9, class: "standard", basis: "estimate", copies: 0, seen: 2, also: ["RDS3218MG", "RDS3218 MG", "RDS3120", "RDS3120MG"]},
  "DS3225": {torque: 1.95, speed: 7.5, mass: 0.06, size: [0.04, 0.02, 0.0405], volts: 6.8, volts_max: 6.8, amps: 3.5, at: [[5, 1.58], [6, 1.89], [6.8, 1.95]], class: "standard", basis: "measured", copies: 1, seen: 11, also: ["DS3225MG"]},
  "RDS3225": {torque: 2.3, speed: 6.2, mass: 0.06, size: [0.04, 0.02, 0.04], volts: 6.8, volts_max: 6.8, amps: 3.4, class: "standard", basis: "estimate", copies: 0, seen: 2, also: ["RDS3225MG", "DS3230", "DS3230MG"]},
  "DS3225SG": {torque: 2.25, speed: 11.6, mass: 0.06, size: [0.04, 0.02, 0.0405], volts: 7.4, volts_max: 7.4, amps: 1.6, at: [[6, 2.18], [7.4, 2.25]], class: "standard", basis: "measured", copies: 1, seen: 0, also: ["DS3225 SG", "DS3225 coreless"]},
  "DS3230 PRO": {torque: 1.64, speed: 11.6, mass: 0.06, size: [0.04, 0.02, 0.0405], volts: 6.8, volts_max: 6.8, amps: 4.6, class: "standard", basis: "estimate", copies: 0, seen: 1, also: ["DS3230PRO", "DS3230PRO-180", "DS3230PRO-270", "DS3230MG PRO"]},
  "DS3235": {torque: 2.24, speed: 7.6, mass: 0.06, size: [0.04, 0.02, 0.0385], volts: 7.4, volts_max: 7.4, amps: 2.84, idle: [0.25, 0.25], at: [[6, 2.05], [7.4, 2.24]], tests: [[2.03, "1 copy, type not named"], [2.442, "1 copy"]], class: "standard", basis: "measured", copies: 2, seen: 6, also: ["DS3235SG", "DS3235-270", "L-DS3235", "DS3235 coreless", "ZOSKAY 35KG"]},
  "DS3240": {torque: 3.1, speed: 6.2, mass: 0.06, size: [0.04, 0.02, 0.0405], volts: 6.8, volts_max: 6.8, amps: 4.6, class: "standard", basis: "estimate", copies: 0, seen: 3, also: ["DS3240MG"]},
  "DS5160": {torque: 4.12, speed: 7.0, mass: 0.158, size: [0.065, 0.03, 0.048], volts: 7.4, volts_max: 8.4, amps: 6.4, class: "large", basis: "estimate", copies: 0, seen: 2, also: ["RDS5160", "DS5160MG", "RDS5160MG"]},
  "DS5180": {torque: 5.77, speed: 5.0, mass: 0.158, size: [0.065, 0.03, 0.048], volts: 7.4, volts_max: 8.4, amps: 6.4, class: "large", basis: "estimate", copies: 0, seen: 2, also: ["DS5180MG", "DS5180SSG", "RDS5180"]},
  "PDI-6221MG": {torque: 1.21, speed: 6.5, mass: 0.062, size: [0.0405, 0.0202, 0.038], volts: 6, volts_max: 6, amps: 3.2, tests: [[1.167, "1 copy"], [1.255, "1 copy"]], class: "standard", basis: "measured", copies: 2, seen: 1, also: ["JX PDI-6221MG", "PDI6221", "JX6221", "JX 6221MG", "6221MG"]},
  "PDI-HV5523MG": {torque: 1.24, speed: 6.2, mass: 0.0556, size: [0.0405, 0.0202, 0.038], volts: 7.4, volts_max: 8.4, amps: 3.0, class: "standard", basis: "estimate", copies: 0, seen: 17, also: ["HV5523MG", "HV5523", "JX PDI-HV5523MG", "JX HV5523MG", "PDI-HV6223MG", "HV6223MG", "JX PDI-HV6223MG"]},
  "CLS6336HV": {torque: 2.89, speed: 9.5, mass: 0.063, size: [0.0405, 0.0202, 0.04], volts: 7.4, volts_max: 8.4, at: [[6.6, 2.26], [7.4, 2.89]], class: "standard", basis: "similar", copies: 1, seen: 11, also: ["CLS6336", "JX CLS6336HV", "JX CLS6336", "PDI-CLS6336HV"]},
  "LD-20MG": {torque: 1.853, speed: 5.24, mass: 0.068, size: [0.04, 0.02, 0.0405], volts: 7, volts_max: 7.4, amps: 2.5, idle: [0.1, 0.1], class: "standard", basis: "measured", copies: 1, seen: 0, also: ["LD20MG", "LD 20MG", "LewanSoul LD-20MG", "HPS-2018", "HPS-2018MG", "HPS2018"]},
  "LD-220MG": {torque: 1.853, speed: 6.54, mass: 0.068, size: [0.04, 0.02, 0.0405], volts: 7.4, volts_max: 8.4, amps: 2.7, idle: [0.1, 0.1], class: "standard", basis: "similar", copies: 1, seen: 1, also: ["LD220MG", "LD-220", "Hiwonder LD-220MG"]},
  "LD-27MG": {torque: 1.9, speed: 6.5, mass: 0.068, size: [0.04, 0.02, 0.0405], volts: 7.4, volts_max: 7.4, amps: 2.7, idle: [0.1, 0.1], at: [[6, 1.72], [6.6, 1.775], [7.4, 1.9]], class: "standard", basis: "measured", copies: 1, seen: 0, also: ["LD27MG", "LD-27", "HPS-2027MG", "HPS-2027"]},
  "LF-20MG": {torque: 2.13, speed: 6.5, mass: 0.06, size: [0.0407, 0.0205, 0.0395], volts: 6.6, volts_max: 6.6, amps: 3.5, at: [[6, 1.975], [6.6, 2.13]], tests: [[2.089, "1 copy"], [2.167, "1 LW-20MG"]], class: "standard", basis: "measured", copies: 3, seen: 0, also: ["Power HD LF-20MG", "LF20MG", "LW-20MG", "Power HD LW-20MG", "LW20MG"]},
  "TD-8120MG": {torque: 2.24, speed: 7.5, mass: 0.056, size: [0.04, 0.0205, 0.0405], volts: 7.2, volts_max: 7.2, amps: 3.4, idle: [0.21, 0.26], class: "standard", basis: "listed", copies: 0, seen: 1, also: ["TD8120MG", "TD-8120", "TD8120", "8120MG", "Diymore 8120MG", "TianKongRC TD-8120MG"]},
  "EZ-Robot HDD": {torque: 1.863, speed: 4.76, mass: 0.07, size: [0.045, 0.02, 0.035], volts: 7.4, volts_max: 8.4, amps: 3.0, class: "standard", basis: "listed", copies: 0, seen: 1, also: ["EZ-Robot servo", "EZ-Robot Heavy Duty Servo", "HDD servo"]},
  "STS3215": {bus: "feetech", torque: 1.91, speed: 5.5, mass: 0.055, size: [0.0452, 0.0247, 0.035], volts: 7.4, volts_max: 7.4, amps: 2.5, idle: [0.15, 0.15], rated: 0.26, at: [[6, 1.618], [7.4, 1.91]], class: "bus 45x25", basis: "listed", copies: 0, seen: 30, also: ["STS3215-7.4V", "ST3215-7.4V", "ST3215 7.4V", "STS3215-C001", "ST-3215-C001"]},
  "STS3215-12V": {bus: "feetech", torque: 2.94, speed: 4.7, mass: 0.055, size: [0.0452, 0.0247, 0.035], volts: 12, volts_max: 12.6, amps: 2.7, idle: [0.18, 0.2], rated: 0.33, class: "bus 45x25", basis: "measured", copies: 1, seen: 17, also: ["ST3215", "ST3215-12V", "STS3215 12V", "STS3215-C018", "ST-3215-C018", "STS3215-C047", "ST-3215-C047"]},
  "STS3250": {bus: "feetech", torque: 4.9, speed: 8.1, mass: 0.0745, size: [0.045, 0.025, 0.035], volts: 12, volts_max: 12, amps: 4.7, idle: [0.28, 0.28], rated: 0.32, class: "bus 45x25", basis: "measured", copies: 1, seen: 4, also: ["ST3250", "STS3250-C001", "ST-3250-C002", "STS3250-C002", "ST-3250-C001"]},
  "SCS0009": {bus: "feetech-scs", torque: 0.226, speed: 10.5, mass: 0.0132, size: [0.0232, 0.0121, 0.0253], volts: 6, volts_max: 7.4, amps: 1.0, idle: [0.15, 0.15], rated: 0.33, class: "bus 23x12", basis: "listed", copies: 0, seen: 3, also: ["SC09", "SC-0090", "SC-0090-C001", "Waveshare SC09"]},
  "STS3032": {bus: "feetech", torque: 0.441, speed: 11.6, mass: 0.02, size: [0.023, 0.012, 0.0275], volts: 6, volts_max: 6, amps: 1.2, idle: [0.15, 0.15], rated: 0.33, class: "bus 23x12", basis: "listed", copies: 0, seen: 2, also: ["ST3032", "ST-3032-C001", "STS3032-C036", "ST-3032-C036"]},
  "HD-1910": {bus: "feetech-hd", torque: 1.06, lift: 0.7, speed: 11.8, mass: 0.021, size: [0.034, 0.02, 0.023], volts: 7.4, volts_max: 8.4, amps: 2.0, idle: [0.21, 0.21], rated: 0.25, class: "bus HD-1910", basis: "estimate", copies: 0, seen: 11, also: ["HD-1910-C001", "HD1910M", "HD-1910M-C001", "Feetech 1910", "CF12-6", "Waveshare CF12-6"]},
  "HL-2915": {bus: "feetech-hls", torque: 1.393, lift: 0.89, speed: 11.5, mass: 0.0278, size: [0.034, 0.02, 0.023], volts: 12, volts_max: 12.6, amps: 1.5, idle: [0.16, 0.16], rated: 0.32, class: "bus HD-1910", basis: "estimate", copies: 0, seen: 2, also: ["HL-2915-C001", "Feetech HL-2915"]},
  "ST3020": {bus: "feetech", torque: 2.452, speed: 6.3, mass: 0.0617, size: [0.0402, 0.0202, 0.04], volts: 12, volts_max: 14, amps: 2.7, idle: [0.2, 0.2], class: "bus 40x20", basis: "listed", copies: 0, seen: 3, also: ["STS3020", "ST3020 12V", "Waveshare ST3020"]},
  "SCS15": {bus: "feetech-scs", torque: 1.53, speed: 6.7, mass: 0.0582, size: [0.0402, 0.0202, 0.04], volts: 7.4, volts_max: 8.4, amps: 2.5, idle: [0.27, 0.27], rated: 0.33, class: "bus 40x20", basis: "listed", copies: 0, seen: 1, also: ["SC15", "SCS15-C022", "SC-1500-C022", "Waveshare SC15"]},
  "LX-16A": {bus: "hiwonder", torque: 1.667, speed: 5.5, mass: 0.052, size: [0.0452, 0.0247, 0.0363], volts: 7.4, volts_max: 8.4, amps: 1.9, idle: [0.1, 0.1], class: "bus 45x25", basis: "listed", copies: 0, seen: 9, also: ["LX16A", "LewanSoul LX-16A"]},
  "HTD-45H": {bus: "hiwonder", torque: 4.413, speed: 5.8, mass: 0.064, size: [0.04, 0.0201, 0.04], volts: 11.1, volts_max: 12.6, amps: 3.0, idle: [0.1, 0.1], rated: 0.33, class: "bus 40x20", basis: "listed", copies: 0, seen: 1, also: ["Hiwonder HTD-45H"]},
  "HTS-30HS": {bus: "hiwonder", torque: 2.942, speed: 10.5, mass: 0.064, size: [0.04, 0.02, 0.0405], volts: 12, volts_max: 12.6, amps: 3.2, idle: [0.1, 0.1], rated: 0.33, class: "bus 40x20", basis: "listed", copies: 0, seen: 1, also: ["Hiwonder HTS-30HS"]},
  "XL330-M288": {bus: "dynamixel", torque: 0.52, speed: 10.8, mass: 0.018, size: [0.02, 0.034, 0.026], volts: 5, volts_max: 6, amps: 1.47, at: [[5, 0.52], [6, 0.6]], class: "bus XL330", basis: "listed", copies: 0, seen: 26, also: ["XL330", "XL330-M288-T"]},
  "XL430-W250": {bus: "dynamixel", torque: 1.5, lift: 0.95, speed: 6.4, mass: 0.0572, size: [0.0285, 0.0465, 0.034], volts: 12, volts_max: 12, amps: 1.4, idle: [0.15, 0.22], holds: 1.4, class: "bus XL430", basis: "similar", copies: 1, seen: 5, also: ["XL430", "XL430-W250-T", "2XL430", "2XL430-W250"]},
  "AX-12A": {bus: "dynamixel1", torque: 1.5, lift: 0.75, speed: 6.2, mass: 0.0546, size: [0.032, 0.05, 0.04], volts: 12, volts_max: 12, amps: 1.5, rated: 0.2, holds: 1.82, tests: [[0.66, "a shop"], [0.834, "a university, AX-12+"]], class: "bus AX", basis: "measured", copies: 2, seen: 18, also: ["AX-12", "AX-12+", "Dynamixel AX-12"]},
  "AX-18A": {bus: "dynamixel1", torque: 1.8, lift: 0.95, speed: 10.2, mass: 0.0559, size: [0.032, 0.05, 0.04], volts: 12, volts_max: 12, amps: 2.2, rated: 0.2, holds: 2.55, class: "bus AX", basis: "measured", copies: 1, seen: 4, also: ["AX-18", "AX-18F", "Dynamixel AX-18"]},
  "XL-320": {bus: "xl320", torque: 0.39, speed: 11.9, mass: 0.0167, size: [0.024, 0.036, 0.027], volts: 7.4, volts_max: 8.4, amps: 1.1, idle: [0.18, 0.18], rated: 0.2, class: "bus XL-320", basis: "listed", copies: 0, seen: 6, also: ["Dynamixel XL-320"]},
  "XC330-M288": {bus: "dynamixel", torque: 0.93, lift: 0.68, speed: 8.5, mass: 0.023, size: [0.02, 0.034, 0.026], volts: 5, volts_max: 6, amps: 1.8, idle: [0.23, 0.34], class: "bus XL330", basis: "listed", copies: 0, seen: 3, also: ["XC330", "XC330-M288-T", "Dynamixel XC330"]},
  "XC330-T288": {bus: "dynamixel", torque: 1.0, lift: 0.71, speed: 7.4, mass: 0.023, size: [0.02, 0.034, 0.026], volts: 12, volts_max: 12, amps: 0.88, idle: [0.1, 0.15], holds: 1.75, class: "bus XL330", basis: "measured", copies: 1, seen: 0, also: ["XC330-T288-T"]},
  "XC430-W240": {bus: "dynamixel", torque: 1.9, lift: 1.25, speed: 7.3, mass: 0.065, size: [0.0285, 0.0465, 0.034], volts: 12, volts_max: 14.8, amps: 1.4, idle: [0.07, 0.17], holds: 3.0, class: "bus XL430", basis: "measured", copies: 1, seen: 1, also: ["XC430", "XC430-W240-T", "XC430-T240BB", "XC430-T240BB-T", "Dynamixel XC430"]},
  "XM430-W210": {bus: "dynamixel", torque: 3.0, lift: 1.88, speed: 8.1, mass: 0.082, size: [0.0285, 0.0465, 0.034], volts: 12, volts_max: 14.8, amps: 2.3, idle: [0.14, 0.2], holds: 3.7, class: "bus XL430", basis: "measured", copies: 1, seen: 1, also: ["XM430-W210-T", "XM430-W210-R"]},
  "XM430-W350": {bus: "dynamixel", torque: 4.1, lift: 3.2, speed: 4.8, mass: 0.082, size: [0.0285, 0.0465, 0.034], volts: 12, volts_max: 14.8, amps: 2.3, idle: [0.14, 0.18], class: "bus XL430", basis: "listed", copies: 0, seen: 3, also: ["XM430", "XM430-W350-T", "XM430-W350-R", "Dynamixel XM430"]},
  "MX-28": {bus: "dynamixel", torque: 2.5, lift: 1.44, speed: 5.8, mass: 0.077, size: [0.0356, 0.0506, 0.0355], volts: 12, volts_max: 14.8, amps: 1.4, idle: [0.17, 0.25], class: "bus MX-28", basis: "listed", copies: 0, seen: 2, also: ["MX-28T", "MX-28R", "MX-28AT", "MX-28AR", "Dynamixel MX-28"]},
  "MX-64": {bus: "dynamixel", torque: 6.0, lift: 3.9, speed: 6.6, mass: 0.135, size: [0.0402, 0.0611, 0.041], volts: 12, volts_max: 14.8, amps: 4.1, idle: [0.13, 0.23], class: "bus MX-64", basis: "estimate", copies: 0, seen: 3, also: ["MX-64T", "MX-64R", "MX-64AT", "MX-64AR", "Dynamixel MX-64"]},
  "KRS-2552RHV": {bus: "kondo", torque: 1.373, speed: 7.5, mass: 0.0415, size: [0.041, 0.021, 0.0305], volts: 11.1, volts_max: 12, amps: 1.3, class: "bus KRS-2500", basis: "listed", copies: 0, seen: 0, also: ["KRS-2552", "KRS-2552HV", "KRS-2552R HV", "Kondo KRS-2552RHV"]},
}
// end of servos.json

/** Something the person can fix; the message is written for them. */
export class Problem extends Error { constructor(m) { super(m); this.name = 'Problem' } }
/** A name out of somebody's file, where it must stay a name: not C, HTML or a path. share.js already refuses such robots; this one also holds for whoever calls the engine directly. */
const harmless = s => String(s).replace(/[^\p{L}\p{N}_ .,'()+-]+/gu, '-').replace(/^[ .-]+|[ .-]+$/g, '').slice(0, 40).replace(/[ .-]+$/, '')

// ------------------------------------------------------------------ small math

const sum = a => { let s = 0; for (const v of a) s += v; return s }
const mean = a => a.length ? sum(a) / a.length : 0
const max = a => { let s = -Infinity; for (const v of a) if (v > s) s = v; return s }
const min = a => { let s = Infinity; for (const v of a) if (v < s) s = v; return s }
const clip = (v, a, b) => v < a ? a : v > b ? b : v
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
const norm = a => Math.sqrt(dot(a, a))
const range = n => Array.from({length: n}, (_, i) => i)
const zeros = (n, m) => m === undefined ? new Float64Array(n) : range(n).map(() => new Float64Array(m))
const wrap = a => { a = (a + PI) % (2 * PI); return (a < 0 ? a + 2 * PI : a) - PI }
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 }
/** numpy's percentile: straight lines between the sorted values. q: 0..1 */
const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y), k = q * (s.length - 1), i = Math.floor(k); return s[i] + (k - i) * ((s[i + 1] ?? s[i]) - s[i]) }
const ptp = a => max(a) - min(a)
const argmax = a => { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i; return k }
const order = a => range(a.length).sort((i, j) => a[i] - a[j] || i - j)          // stable, like numpy's

/** Round half to even, as Python and numpy do. */
function rint(x) { const f = Math.floor(x), d = x - f; return d < .5 ? f : d > .5 ? f + 1 : f % 2 ? f + 1 : f }
const round = (x, k = 0) => { const s = 10 ** k; return rint(x * s) / s }
function fixed(x, k) {                        // f"{x:.{k}f}"
  const t = x * 2 ** (k + 1)                  // an exact tie in decimal is a multiple of 5^-k 2^-(k+1): only then do the two languages differ
  let s = x.toFixed(k)
  if (Number.isInteger(t) && Math.abs(Math.abs(x) * 10 ** k % 1 - .5) < 1e-9) s = round(x, k).toFixed(k)
  return Object.is(x, -0) ? '-' + s : s
}
const percent = v => fixed(v * 100, 0) + '%'

/** Solve A x = B for a small square A (rows); B is a list of rows. Gauss with pivots. */
function solve(A, B) {
  const n = A.length, M = A.map((r, i) => [...r, ...B[i]]), w = M[0].length
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (p !== c) [M[p], M[c]] = [M[c], M[p]]
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c]
      if (f) for (let k = c; k < w; k++) M[r][k] -= f * M[c][k]
    }
  }
  for (let c = n - 1; c >= 0; c--) for (let k = n; k < w; k++) {
    for (let r = c + 1; r < n; r++) M[c][k] -= M[c][r] * M[r][k]
    M[c][k] /= M[c][c]
  }
  return M.map(r => r.slice(n))
}

/** Damped pseudo-inverse J' (J J' + lam I)^-1 of a few rows J; returns joints x rows. */
function pinv(J, lam) {
  const n = J.length, S = range(n).map(i => range(n).map(k => dot(J[i], J[k]) + (i === k ? lam(i) : 0)))
  const inv = solve(S, range(n).map(i => range(n).map(k => +(i === k))))
  return range(J[0].length).map(j => range(n).map(k => { let s = 0; for (let i = 0; i < n; i++) s += J[i][j] * inv[i][k]; return s }))
}

/** x with x M = w in the least-squares sense, for rows M that do not depend on each other. */
function encodeRows(M, w) {
  const b = M.map(r => dot(r, w)), S = M.map(r => M.map(q => dot(r, q)))
  if (S.every((r, i) => r.every((v, k) => i === k || v === 0))) return b.map((v, i) => v / S[i][i])
  return solve(S, b.map(v => [v])).map(r => r[0])
}

/** Eigenvalues and vectors (columns of V) of a symmetric matrix given as rows. Householder, then QL: the EISPACK pair tred2 + tql2. */
export function eigh(A) {
  const n = A.length, V = A.map(r => Float64Array.from(r)), d = Float64Array.from(V[n - 1]), e = new Float64Array(n)
  for (let i = n - 1; i > 0; i--) {
    let scale = 0, h = 0
    for (let k = 0; k < i; k++) scale += Math.abs(d[k])
    if (scale === 0) {
      e[i] = d[i - 1]
      for (let j = 0; j < i; j++) { d[j] = V[i - 1][j]; V[i][j] = 0; V[j][i] = 0 }
    } else {
      for (let k = 0; k < i; k++) { d[k] /= scale; h += d[k] * d[k] }
      let f = d[i - 1], g = f > 0 ? -Math.sqrt(h) : Math.sqrt(h)
      e[i] = scale * g; h -= f * g; d[i - 1] = f - g
      for (let j = 0; j < i; j++) e[j] = 0
      for (let j = 0; j < i; j++) {
        f = d[j]; V[j][i] = f; g = e[j] + V[j][j] * f
        for (let k = j + 1; k <= i - 1; k++) { g += V[k][j] * d[k]; e[k] += V[k][j] * f }
        e[j] = g
      }
      f = 0
      for (let j = 0; j < i; j++) { e[j] /= h; f += e[j] * d[j] }
      const hh = f / (h + h)
      for (let j = 0; j < i; j++) e[j] -= hh * d[j]
      for (let j = 0; j < i; j++) {
        f = d[j]; g = e[j]
        for (let k = j; k <= i - 1; k++) V[k][j] -= f * e[k] + g * d[k]
        d[j] = V[i - 1][j]; V[i][j] = 0
      }
    }
    d[i] = h
  }
  for (let i = 0; i < n - 1; i++) {
    V[n - 1][i] = V[i][i]; V[i][i] = 1
    const h = d[i + 1]
    if (h !== 0) {
      for (let k = 0; k <= i; k++) d[k] = V[k][i + 1] / h
      for (let j = 0; j <= i; j++) {
        let g = 0
        for (let k = 0; k <= i; k++) g += V[k][i + 1] * V[k][j]
        for (let k = 0; k <= i; k++) V[k][j] -= g * d[k]
      }
    }
    for (let k = 0; k <= i; k++) V[k][i + 1] = 0
  }
  for (let j = 0; j < n; j++) { d[j] = V[n - 1][j]; V[n - 1][j] = 0 }
  V[n - 1][n - 1] = 1; e[0] = 0
  for (let i = 1; i < n; i++) e[i - 1] = e[i]
  e[n - 1] = 0
  let f = 0, tst = 0
  for (let l = 0; l < n; l++) {
    tst = Math.max(tst, Math.abs(d[l]) + Math.abs(e[l]))
    let m = l
    while (m < n - 1 && Math.abs(e[m]) > 2.3e-16 * tst) m++
    if (m > l) for (let it = 0; it < 60; it++) {
      let g = d[l], p = (d[l + 1] - g) / (2 * e[l]), r = Math.hypot(p, 1)
      if (p < 0) r = -r
      d[l] = e[l] / (p + r); d[l + 1] = e[l] * (p + r)
      const dl1 = d[l + 1]
      let h = g - d[l]
      for (let i = l + 2; i < n; i++) d[i] -= h
      f += h; p = d[m]
      let c = 1, c2 = c, c3 = c, s = 0, s2 = 0
      const el1 = e[l + 1]
      for (let i = m - 1; i >= l; i--) {
        c3 = c2; c2 = c; s2 = s; g = c * e[i]; h = c * p; r = Math.hypot(p, e[i])
        e[i + 1] = s * r; s = e[i] / r; c = p / r; p = c * d[i] - s * g; d[i + 1] = h + s * (c * g + s * d[i])
        for (let k = 0; k < n; k++) { const v = V[k]; h = v[i + 1]; v[i + 1] = s * v[i] + c * h; v[i] = c * v[i] - s * h }
      }
      p = -s * s2 * c3 * el1 * e[l] / dl1; e[l] = s * p; d[l] = c * p
      if (!(Math.abs(e[l]) > 2.3e-16 * tst)) break
    }
    d[l] += f; e[l] = 0
  }
  return {w: d, V}
}

/** Seeded random numbers (sfc32). */
export class Rng {
  constructor(seed) {
    let h = seed >>> 0, mix = () => { h = (h + 0x9e3779b9) | 0; let t = h ^ (h >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0 }
    this.a = mix(); this.b = mix(); this.c = mix(); this.k = 1; this.spare = null
    for (let i = 0; i < 12; i++) this.int()
  }
  int() {
    const t = (((this.a + this.b) | 0) + this.k) | 0
    this.k = (this.k + 1) | 0; this.a = this.b ^ (this.b >>> 9); this.b = (this.c + (this.c << 3)) | 0
    this.c = (this.c << 21) | (this.c >>> 11); this.c = (this.c + t) | 0
    return t >>> 0
  }
  uniform(a = 0, b = 1) { return a + (b - a) * ((this.int() >>> 5) * 67108864 + (this.int() >>> 6)) / 9007199254740992 }
  normal() {
    if (this.spare !== null) { const v = this.spare; this.spare = null; return v }
    let u, v, s
    do { u = this.uniform(-1, 1); v = this.uniform(-1, 1); s = u * u + v * v } while (s >= 1 || s === 0)
    s = Math.sqrt(-2 * Math.log(s) / s); this.spare = v * s
    return u * s
  }
}

// quaternions are w, x, y, z
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]]
function zTo(v) {                             // the turn that brings z onto the unit vector v
  const s = Math.hypot(v[0], v[1])
  if (s < 1e-10) return v[2] < 0 ? [0, 1, 0, 0] : [1, 0, 0, 0]
  const a = Math.atan2(s, v[2]) / 2, k = Math.sin(a) / s
  return [Math.cos(a), -v[1] * k, v[0] * k, 0]
}
const turn = (axis, a) => { const q = [Math.cos(a / 2), 0, 0, 0]; q[axis + 1] = Math.sin(a / 2); return q }

// ------------------------------------------------------------------ robot.json -> MuJoCo model

/** A value the way Python's repr writes it: the messages are the same in both tools. */
function repr(v) {
  if (v === null || v === undefined) return 'None'
  if (v === true) return 'True'
  if (v === false) return 'False'
  if (typeof v === 'string') return v.includes("'") && !v.includes('"') ? `"${v}"` : `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  if (Array.isArray(v)) return '[' + v.map(repr).join(', ') + ']'
  if (typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => repr(k) + ': ' + repr(x)).join(', ') + '}'
  return String(v)
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const get = (o, k, d) => has(o, k) ? o[k] : d
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
function num(v, what) {
  const x = typeof v === 'string' && !v.trim() ? NaN : Array.isArray(v) || v === null ? NaN : Number(v)
  if (!Number.isFinite(x)) throw new Problem(`${what} must be a number, got ${repr(v)}`)
  return x
}

const plain = name => String(name).toLowerCase().replace(/[^a-z0-9]/g, '')
/** Every way to write a known servo, without spaces and dashes -> its name in the table. */
const spellings = () => new Map(Object.entries(SERVOS).flatMap(([name, s]) => [name, ...s.also].map(x => [plain(x), name])))
/** The torque a servo can move, N*m. Heat and current are counted against `torque`, which can be more. */
export const moves = s => Math.min(s.lift || s.torque, s.torque)

/** Everything about a servo: a name from SERVOS in any spelling, your own numbers, or {name, test: '300 g at 4 cm'}: one that you measured. */
export function servo(ref) {
  if (isObject(ref) && has(ref, 'test')) {
    const s = servo(ref.name), [got, tested] = servoTest(ref.test, s), {lift, ...mine} = s
    Object.assign(mine, {torque: got, listed: s.torque, tested, basis: 'yours', copies: 1})
    if (s.holds) mine.holds = s.holds * Math.min(1, got / moves(s))      // a weak copy gives way sooner too
    // a weak copy has less of both; a strong lift says nothing about heat
    return moves(s) < s.torque ? {...mine, torque: Math.max(got, s.torque * Math.min(1, got / moves(s))), lift: got} : mine
  }
  if (isObject(ref)) {
    const missing = ['mass', 'speed', 'torque'].filter(k => !has(ref, k))
    if (missing.length) throw new Problem(`custom servo needs ${repr(missing)} (N*m, rad/s, kg)`)
    if (!['torque', 'speed', 'mass', 'lift', 'volts', 'volts_max', 'amps', 'holds', 'rated', 'listed'].filter(k => has(ref, k)).every(k => typeof ref[k] === 'number' && ref[k] > 0)) throw new Problem('custom servo: torque, speed and mass must be numbers above 0 (N*m, rad/s, kg)')
    return {size: [.03, .02, .03], name: 'custom', basis: 'yours', ...ref}
  }
  const name = spellings().get(plain(ref))
  if (name) return {name, ...SERVOS[name]}
  throw new Problem(`unknown servo ${repr(ref)}. Known: ${Object.keys(SERVOS).join(', ')}; or give {"torque": N*m, "speed": rad/s, "mass": kg}`)
}

const KG_CM = .0980665                        // N*m
const LIFTED = '([0-9.]+)\\s*(g|kg|oz|lb)\\s*(?:at|@|x)\\s*([0-9.]+)\\s*(mm|cm|m|in)(?![a-z])'
const FILLER = ['servo', 'servos', 'kit', 'digital', 'analog', 'motor', 'motors', 'metal', 'gear', 'x', 'pcs']      // words around a name that say nothing about it
const STRENGTH = /(?:^|[^a-z0-9_.])([0-9]+(?:\.[0-9]+)?)\s*(kg|n[\s*.-]*cm|n[\s*.-]*m|oz)/
export const BASIS = {measured: 'measured', similar: 'measured on a similar one', estimate: "our estimate, nobody's test found", listed: "listed only, nobody's test found", yours: 'your number'}
/** Where the strength of a servo of our table comes from. Tests that differ are all named: "22 copies" beside the middle one would be wrong where 20 of them lifted less than half of it. */
export function proof(s) {
  const says = BASIS[s.basis], one = (s.tests || []).map(([t, who]) => `${fixed(t / KG_CM, 1)} (${who})`)
  if (!one.length || s.basis !== 'measured' && s.basis !== 'similar') return says + (s.basis === 'measured' && s.copies === 1 ? ', 1 copy' : '')
  return `${says}: the middle of ${one.slice(0, -1).join(', ')} and ${one.at(-1)}`
}
/** A match of LIFTED -> N*m, or null if it is no number. */
function liftedBy(m) {
  const t = m ? 9.81 * Number(m[1]) * {g: .001, kg: 1, oz: .02835, lb: .4536}[m[2]] * Number(m[3]) * {mm: .001, cm: .01, m: 1, in: .0254}[m[4]] : NaN
  return Number.isNaN(t) ? null : t
}
/** A servo of which only the torque is known. Speed, weight, size and volts are borrowed from the known PWM servo nearest in strength: an estimate. */
function like(torque, own) {
  const far = n => Math.abs(Math.log(SERVOS[n].torque / torque)), near = Object.keys(SERVOS).filter(n => !SERVOS[n].bus && SERVOS[n].basis !== 'estimate').reduce((a, b) => far(b) < far(a) ? b : a), {speed, mass, size, volts} = SERVOS[near]
  return [near, {...own, torque: round(torque, 4), speed, mass, size, volts}]
}

/** What somebody types into a search field: 'mg 996r', '20kg', '1.9 Nm', '600 g at 10 cm', 'MG996R 600 g at 10 cm'. Returns hits, the best first:
    {name, servo, why, says}. `servo` can stand in robot.json as it is. why: 'name': this one. 'like': the text is a part of its name. 'below': a known one,
    the nearest that is not stronger than the number. 'number': a servo of just that strength. 'test': the person's own, by what it lifted.
    Throws Problem for a test that nobody can believe. */
export function findServo(text) {
  text = String(text).toLowerCase().replaceAll(',', '.')
  const test = new RegExp(LIFTED).exec(text), kg = torque => `${fixed(torque / KG_CM, 1)} kg cm`, words = (test ? text.replace(test[0], () => ' ') : text).match(/[a-z0-9]+/g) || [], names = spellings()
  const hit = (name, why) => ({name, servo: name, why, says: `${kg(moves(SERVOS[name]))}, ${proof(SERVOS[name])}`})
  const keys = words.flatMap((_, i) => [1, 2, 3, 4].filter(n => i + n <= words.length).map(n => words.slice(i, i + n).join(''))).filter(k => names.has(k)), key = keys.reduce((a, b) => b.length > a.length ? b : a, '')
  if (key && test) { const name = names.get(key); return [{name, servo: {name, test: test[0]}, why: 'test', says: servoTest(test[0], servo(name))[1]}] }
  const partsOf = key => Object.keys(SERVOS).filter(n => [...names].some(([k, x]) => x === n && k.includes(key)))
  if (key) { const name = names.get(key); return [hit(name, 'name'), ...partsOf(plain(name)).filter(n => n !== name).map(n => hit(n, 'like'))] }
  if (test) {
    const torque = liftedBy(test)
    if (!torque) return []
    const [near, own] = like(torque, {name: 'My servo', basis: 'yours'})
    return [{name: 'My servo', servo: own, why: 'test', says: `${kg(torque)}, your measurement. Speed and weight are an estimate, borrowed from the ${near}.`}]
  }
  const m = STRENGTH.exec(text) || /^\s*([0-9]{1,2}(?:\.[0-9]+)?)()\s*$/.exec(text)
  if (m) {
    const torque = Number(m[1]) * {kg: KG_CM, '': KG_CM, nm: 1, ncm: .01, oz: .0070616}[plain(m[2])]
    if (!(torque > .001 && torque < 50)) return []
    const below = Object.keys(SERVOS).filter(n => moves(SERVOS[n]) <= torque * 1.001).sort((a, b) => moves(SERVOS[b]) - moves(SERVOS[a])).slice(0, 3)
    const name = `${round(torque / KG_CM, 1)} kg cm servo`, [near, own] = like(torque, {name, basis: 'listed'})
    return [...below.map(n => hit(n, 'below')), {name, servo: own, why: 'number', says: 'The number as you typed it. Sellers are often too kind: in a test of 16 servos the middle one gave 74% of its listing. '
      + `Speed and weight are an estimate, borrowed from the ${near}.`}]
  }
  for (const part of [words.join(''), words.filter(w => !FILLER.includes(w)).join('')]) if (part.length > 1 && partsOf(part).length) return partsOf(part).map(n => hit(n, 'like'))
  return []
}
/** All known servos that a text names, in any spelling: "8x MG996R and 4x SG90". */
export function namesIn(text) {
  const names = spellings(), words = String(text).toLowerCase().match(/[a-z0-9]+/g) || [], found = []
  for (let i = 0; i < words.length;) { let n = [4, 3, 2, 1].find(n => i + n <= words.length && names.has(words.slice(i, i + n).join(''))); if (n) { const name = names.get(words.slice(i, i + n).join('')); if (!found.includes(name)) found.push(name) } i += n || 1 }
  return found
}

/** Stall current, and whether it is only an estimate. Known servos turn 41-76% of volts x stall amps into torque x speed. Without a figure take
    55%. A listing that promises more than 85% cannot be right: then the current is raised to that. */
function stallAmps(s) {
  if (!s.volts) return [s.amps ? +s.amps : null, !s.amps]
  const work = (s.listed ?? s.torque) * s.speed / s.volts      // a weak copy does not draw less
  return s.amps ? [Math.max(+s.amps, work / .85), work / .85 > s.amps] : [work / .55, true]
}
/** Least and most current without load, as shares of the stall current. */
const idleShare = s => s.idle ? s.idle.map(i => i / stallAmps(s)[0]) : IDLE[s.bus ? 'bus' : 'pwm']

/** '300 g at 4 cm' -> [torque in N*m, what it means next to the number for this servo]. */
export function servoTest(text, known) {
  const got = liftedBy(new RegExp(`^\\s*${LIFTED}\\s*$`).exec(String(text).toLowerCase().replaceAll(',', '.'))), want = moves(known)
  if (got === null) throw new Problem(`servo test ${repr(text)}: write what it lifted and how far from the shaft, like "300 g at 4 cm"`)
  const share = got / want, facts = `${text} is ${fixed(got, 2)} N*m, ${percent(share)} of the ${fixed(want, 2)} N*m that itwalks counts for the ${known.name}`
  if (!(share >= .1 && share <= 1.6)) throw new Problem(`servo test: ${facts}. That is hard to believe. Check grams against kilograms, the distance (from the middle of the shaft), and the name of the servo`)
  return [got, `Servo test: ${facts}` + (share >= .9 ? '. As good as expected.' : share >= .6 ? '. Weaker than expected, as many copies are; everything here is computed with what you measured.'
    : '. Far below that: a bad copy, a supply that sags, or a different servo. Test a second one before you build with them.')
    + (share > 1.1 && known.volts ? ` More is normal at a higher voltage than ${known.volts} V.` : '')]
}

function rgba(c, dflt = [.85, .85, .87]) {
  if (c === null || c === undefined) return [...dflt, 1]
  if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).concat(1)
  throw new Problem(`color must look like #rrggbb, got ${repr(c)}`)
}

const AXES = {roll: [1, 0, 0], pitch: [0, 1, 0], yaw: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]}
export const TRAVEL = {forward: 0, left: -90, right: 90, backward: 180}
const SHAPES = ['box', 'sphere', 'capsule', 'cylinder', 'ellipsoid'], DARK = [.13, .14, .17, 1]
const TYPE = {plane: 0, sphere: 2, capsule: 3, ellipsoid: 4, cylinder: 5, box: 6}

function vec(v, what, n = 3) {
  if (!(Array.isArray(v) && v.length === n && v.every(x => typeof x === 'number'))) throw new Problem(`${what} must be ${n} numbers in meters, got ${repr(v)}`)
  return [...v]
}

const SHAPE = ['shape', 'size', 'at', 'rotate', 'radius', 'length', 'width', 'from', 'to', 'mass', 'density', 'color', 'ghost', 'name', 'about'].sort()
const LIMB = ['name', 'links', 'mirror', 'on', 'at', 'color', 'servo', 'about'].sort(), LINK = [...SHAPE, 'axis', 'range', 'servo', 'foot', 'extra'].sort()

/** A misspelled `mass` would otherwise be a wrong robot with a right verdict. */
function knownKeys(d, allowed, where) {
  if (!isObject(d)) throw new Problem(`${where}: expected {...}, got ${repr(d)}`)
  const odd = Object.keys(d).filter(k => !allowed.includes(k)).sort()
  if (odd.length) throw new Problem(`${where}: unknown key(s) ${repr(odd)}; it can have ${repr(allowed)}`)
  for (const k of ['mirror', 'ghost']) if (typeof get(d, k, false) !== 'boolean') throw new Problem(`${where}: ${k} must be true or false without quotes, got ${repr(d[k])}`)
}

/** One solid. Sizes are full lengths in meters; a capsule/cylinder may run `from` -> `to`. */
function addShape(body, s, where, color, flip = 1) {
  const kind = get(s, 'shape', has(s, 'to') ? 'capsule' : 'box'), m = v => [v[0], v[1] * flip, v[2]]
  if (!SHAPES.includes(kind)) throw new Problem(`${where}: unknown shape ${repr(kind)}. Known: ${SHAPES.join(', ')}`)
  const g = {type: kind, rgba: rgba(s.color, color.slice(0, 3)), solid: !s.ghost}
  if (has(s, 'to')) {
    const a = m(vec(get(s, 'from', [0, 0, 0]), where)), b = m(vec(s.to, where)), d = b.map((v, i) => v - a[i]), len = norm(d)
    if (len < 1e-4) throw new Problem(`${where}: \`from\` and \`to\` are the same point`)
    const r = num(get(s, 'radius', .01), `${where} radius`)
    if (kind === 'box') {
      const w = num(get(s, 'width', 2 * r), `${where} width`)
      g.pos = a.map((v, i) => (v + b[i]) / 2); g.size = [w / 2, r, len / 2]; g.quat = zTo(d.map(v => v / len))
    } else { g.fromto = [...a, ...b]; g.size = [r] }
  } else {
    g.pos = m(vec(get(s, 'at', [0, 0, 0]), where))
    if (kind === 'sphere') g.size = [num(get(s, 'radius', .02), `${where} radius`)]
    else if (kind === 'capsule' || kind === 'cylinder') g.size = [num(get(s, 'radius', .01), `${where} radius`), num(get(s, 'length', .05), `${where} length`) / 2]
    else g.size = vec(s.size, `${where} size`).map(v => v / 2)
    if (has(s, 'rotate')) {                   // about the fixed axes, x first
      const e = vec(s.rotate, `${where} rotate`).map((v, i) => v * RAD * (i === 1 ? 1 : flip))
      g.quat = qmul(turn(2, e[2]), qmul(turn(1, e[1]), turn(0, e[0])))
    }
  }
  if (has(s, 'mass')) g.mass = num(s.mass, `${where} mass`)
  else g.density = g.solid ? num(get(s, 'density', PRINTED), `${where} density`) : 50
  body.geoms.push(g)
}

/** robot.json -> a tree of bodies. Every part is written in the robot's own frame, in its standing pose: x forward, y left, z up. */
export function buildTree(robot) {
  if (!isObject(robot)) throw new Problem('a robot is a JSON object with `body` and `limbs`')
  const known = ['about', 'body', 'color', 'limbs', 'name', 'servo', 'travel', 'wiring'], odd = Object.keys(robot).filter(k => !known.includes(k)).sort()
  if (odd.length) throw new Problem(`unknown key(s) ${repr(odd)}; a robot has ${repr(known)}`)
  if (!robot.body || !robot.limbs || !robot.body.length || !robot.limbs.length) throw new Problem('a robot needs `body` (list of shapes) and `limbs` (list)')
  const color = rgba(robot.color, [.93, .45, .22]), dflt = get(robot, 'servo', 'MG996R'), way = get(robot, 'travel', 'forward')
  if (!has(TRAVEL, way)) throw new Problem(`travel must be one of ${Object.keys(TRAVEL).join(', ')}`)
  const yaw = TRAVEL[way] * RAD, part = (name, pos) => ({name, pos, geoms: [], kids: [], joint: null})
  const root = part('base', [0, 0, 0]), bodies = new Map(), servos = {}
  root.quat = [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)]
  robot.body.forEach((s, i) => { knownKeys(s, SHAPE, `body[${i}]`); addShape(root, s, `body[${i}]`, color) })
  robot.limbs.forEach((limb, li) => {
    knownKeys(limb, LIMB, `limbs[${li}]`)
    const name = get(limb, 'name', `limb${li}`), links = limb.links
    if (!links || !links.length) throw new Problem(`limb ${repr(name)} needs \`links\``)
    for (const [side, flip] of limb.mirror ? [['L', 1], ['R', -1]] : [['', 1]]) {
      let parent = root
      const tail = side && '_' + side
      if (limb.on) {
        const p = bodies.has(limb.on) ? limb.on : limb.on + tail
        if (!bodies.has(p)) throw new Problem(`limb ${repr(name)} sits on ${repr(limb.on)}, which is not an earlier link. Links so far: ${[...bodies.keys()].join(', ') || 'none'}`)
        parent = bodies.get(p)
      }
      const at = vec(get(limb, 'at', [0, 0, 0]), `limb ${name} at`), col = rgba(limb.color, color.slice(0, 3))
      let pos = [at[0], at[1] * flip, at[2]]
      links.forEach((ln, k) => {
        const where = `limb ${name} link ${k}`
        knownKeys(ln, LINK, where)
        let ax = get(ln, 'axis', 'pitch')
        ax = typeof ax === 'string' && has(AXES, ax) ? AXES[ax] : vec(ax, `${where} axis`)
        const l = norm(ax)
        if (!(l >= 1e-6)) throw new Problem(`${where}: axis must not be [0, 0, 0]`)
        ax = ax.map((v, i) => v / l * (flip < 0 && i !== 1 ? -1 : 1))
        const sv = servo(get(ln, 'servo', get(limb, 'servo', dflt)))
        // the servo sits in the parent part, at the joint, its long side in the plane of the limb
        parent.geoms.push({type: 'box', pos, size: sv.size.map(v => v / 2), mass: +sv.mass, rgba: DARK, solid: false, quat: Math.abs(ax[1]) < .5 ? turn(2, PI / 2) : undefined})
        const b = part(`${name}${k}${tail}`, pos)
        if (bodies.has(b.name) || b.name === 'base') throw new Problem(`two limbs are named ${repr(name)}; give each its own name`)
        parent.kids.push(b)
        const rng = vec(get(ln, 'range', [-60, 60]), `${where} range (degrees)`, 2).map(v => v * RAD)
        if (!(rng[0] <= 0 && 0 <= rng[1])) throw new Problem(`${where}: range must include 0, the pose as drawn`)
        b.joint = {name: b.name, axis: ax, range: rng, sv}
        if (has(ln, 'to')) {
          addShape(b, {...ln, shape: get(ln, 'shape', 'capsule')}, where, col, flip)
          const to = vec(ln.to, `${where} to`)
          pos = [to[0], to[1] * flip, to[2]]
        } else pos = [0, 0, 0]
        for (let sh of [...get(ln, 'extra', []), ...has(ln, 'foot') ? [ln.foot] : []]) {
          knownKeys(sh, SHAPE, `${where} foot or extra`)
          if (!has(sh, 'at') && !has(sh, 'to')) sh = {...sh, at: [pos[0], pos[1] * flip, pos[2]]}
          addShape(b, sh, `${where} extra`, col, flip)
        }
        if (!has(ln, 'to') && !(ln.extra && ln.extra.length) && !has(ln, 'foot'))      // two servos stacked at one point: a bracket
          b.geoms.push({type: 'sphere', pos: [0, 0, 0], size: [.008], mass: .005, rgba: DARK, solid: false})
        bodies.set(b.name, b); servos[b.name] = sv; parent = b
      })
    }
  })
  return {name: get(robot, 'name', 'robot'), root, servos}
}

const BUMPS = [480, 240]                       // one height every 2.5 cm
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Of one solid, m3. */
function volume({type, size: [a, b, c], fromto: f}) {
  if (type === 'box') return 8 * a * b * c
  const ball = 4 / 3 * PI * a * a * a
  return type === 'sphere' ? ball : type === 'ellipsoid' ? ball / a / a * b * c : PI * a * a * (f ? Math.hypot(f[3] - f[0], f[4] - f[1], f[5] - f[2]) : 2 * b) + (type === 'capsule' ? ball : 0)
}

/** The tree as MuJoCo XML, with servos modelled as hobby servos: full torque at 8 degrees of error, falling to 0 at the no-load speed.
    play: degrees of free travel between every motor and its link. feet: add the sensors the search needs. balls: something to throw at it. hard: the exam's floor, four times as stiff as MuJoCo's own, with round friction.
    bumps: their height; `Runner` fills them in. The sparse Jacobian gives the same numbers; with loose gears and many legs it takes 20 to 30% less time. */
function mjcf(t, {excludes = [], feet = null, play = 0, dt = .005, iters = [10, 10], cone = 'pyramidal', balls = 0, ball = 0, ballMass = 0, hard = false, bumps = 0} = {}) {
  const v = a => a.map(String).join(' '), out = [], firm = hard ? ' solref=".01 1"' : ''
  const body = (b, tab) => {
    out.push(`${tab}<body name="${esc(b.name)}" pos="${v(b.pos)}"${b.quat ? ` quat="${v(b.quat)}"` : ''}>`)
    const j = b.joint
    if (!j) out.push(`${tab}  <joint name="free" type="free"/>`)
    else {
      const torque = moves(j.sv), {speed} = j.sv, arm = torque * .04 / speed, damp = torque / speed, axis = `axis="${v(j.axis)}" limited="true"`
      out.push(`${tab}  <joint name="${esc(j.name)}" ${axis} range="${v(j.range)}" armature="${arm}" damping="${damp}" frictionloss="${.02 * torque}"/>`)
      if (play) out.push(`${tab}  <joint name="${esc(j.name)}_play" ${axis} range="${-play / 2 * RAD} ${play / 2 * RAD}" armature="${arm * .02}" damping="${damp * .01}"/>`)
    }
    for (const g of b.geoms) out.push(`${tab}  <geom type="${g.type}" size="${v(g.size)}" ${g.fromto ? `fromto="${v(g.fromto)}"` : `pos="${v(g.pos)}"`}${g.quat ? ` quat="${v(g.quat)}"` : ''} ${
      g.mass !== undefined ? `mass="${g.mass}"` : `density="${g.density}"`} rgba="${v(g.rgba)}" ${g.solid ? 'contype="3" conaffinity="2" friction="1 .01 .001"' : 'contype="0" conaffinity="0" group="1"'}${firm}/>`)
    for (const [i, f] of (feet || []).entries()) if (f.body === b.name) out.push(`${tab}  <site name="foot${i}" pos="${v(f.at)}" size=".001" group="4"/>`)
    for (const k of b.kids) body(k, tab + '  ')
    out.push(`${tab}</body>`)
  }
  body(t.root, '    ')
  for (let k = 0; k < balls; k++) out.push(`    <body name="ball${k}" pos="-50 ${3 * k} ${ball}"><freejoint/><geom type="sphere" size="${ball}" mass="${ballMass}" contype="3" conaffinity="3" friction=".8 .01 .001"/></body>`)
  const joints = []
  const walk = b => { if (b.joint) joints.push(b.joint); b.kids.forEach(walk) }
  walk(t.root)
  return `<mujoco model="${esc(t.name)}">
  <compiler angle="radian"/>
  <option timestep="${dt}" integrator="implicitfast" iterations="${iters[0]}" ls_iterations="${iters[1]}" cone="${hard ? 'elliptic' : cone}"${hard ? ' impratio="5"' : ''}${play && joints.length > 12 ? ' jacobian="sparse"' : ''}/>
  <size memory="4M"/>
${bumps ? `  <asset><hfield name="ground_bumps" nrow="${BUMPS[1]}" ncol="${BUMPS[0]}" size="6 3 ${bumps} .05"/></asset>\n` : ''}  <worldbody>
    <geom name="ground" type="plane" size="0 0 1" contype="0" conaffinity="1" friction="1 .01 .001" rgba=".93 .94 .95 1"${firm}/>
${bumps ? `    <geom name="ground_bumps" type="hfield" hfield="ground_bumps" contype="0" conaffinity="1" friction="1 .01 .001"${firm}/>\n` : ''}${out.join('\n')}
  </worldbody>
${excludes.length ? `  <contact>\n${excludes.map(([a, b]) => `    <exclude body1="${esc(a)}" body2="${esc(b)}"/>`).join('\n')}\n  </contact>\n` : ''}  <actuator>
${joints.map(({name, sv}) => { const top = moves(sv), kp = top / (8 * RAD); return `    <general name="${esc(name)}" joint="${esc(name)}" gainprm="${kp}" biastype="affine" biasprm="0 ${-kp}" forcelimited="true" forcerange="${-top} ${top}"/>` }).join('\n')}
  </actuator>
${feet ? `  <sensor>
${feet.map((_, i) => `    <framepos name="foot${i}_pos" objtype="site" objname="foot${i}"/>`).join('\n')}
${feet.map((f, i) => `    <contact name="foot${i}_on" body1="${esc(f.body)}" body2="world"/>`).join('\n')}
    <contact name="trunk_on" body1="base" body2="world"/>
  </sensor>
` : ''}</mujoco>`
}

function compile(mj, xml) {
  try { return mj.MjModel.from_xml_string(xml) } catch (e) {
    const m = String(e?.message ?? e).replace(/^(Error: )?MuJoCo Error: (Loading error: )?(Error: )?/, '').trim()
    throw new Problem(m || 'MuJoCo cannot build this robot')
  }
}

/** Lowest world z of a geom. */
function lowest(m, d, g) {
  const R = d.geom_xmat, z = d.geom_xpos[3 * g + 2], s = m.geom_size, a = R[9 * g + 6], b = R[9 * g + 7], c = R[9 * g + 8], t = m.geom_type[g]
  const s0 = s[3 * g], s1 = s[3 * g + 1], s2 = s[3 * g + 2]
  if (t === TYPE.sphere) return z - s0
  if (t === TYPE.capsule) return z - s0 - Math.abs(c) * s1
  if (t === TYPE.cylinder) return z - Math.abs(c) * s1 - s0 * Math.sqrt(Math.max(0, 1 - c * c))
  if (t === TYPE.ellipsoid) return z - Math.hypot(a * s0, b * s1, c * s2)
  return z - Math.abs(a) * s0 - Math.abs(b) * s1 - Math.abs(c) * s2
}

/** Extra or missing weight in the trunk: `more` kg, spread like the parts of the trunk around their middle `at`. */
function weigh(mj, m, d, {more, at}) {
  const mass = m.body_mass, I = m.body_inertia, p = m.body_ipos, old = mass[1]
  for (let k = 0; k < 3; k++) { p[3 + k] = (old * p[3 + k] + more * at[k]) / (old + more); I[3 + k] *= (old + more) / old }      // not exact, and nothing that stands notices
  mass[1] = old + more
  mj.mj_setConst(m, d)
}

/** A compiled robot, its standing pose, and what is known about its joints. Lives in the main thread; workers get `kit()`. */
export class Robot {
  constructor(mj, source, maxLoad = HOT) {
    this.mj = mj; this.source = source; this.maxLoad = maxLoad
    if (isObject(source) && has(source, 'servo_test')) {      // what the person's own servo lifted
      const {servo_test: test, ...rest} = source
      source = test ? {...rest, servo: {name: get(rest, 'servo', 'MG996R'), test}} : rest
    }
    try { this.tree = buildTree(source) } catch (e) {
      if (e instanceof Problem) throw e
      throw new Problem(`this robot.json has a value of the wrong kind (${e.message})`)
    }
    this.name = harmless(this.tree.name) || 'robot'; this.servos = this.tree.servos; this.about = source.about || ''
    this.play = 2                             // degrees of free play in every servo: hobby gears have some
    this.fq = this.fv = 0; this.root = 1; this.excludes = []
    // parts that overlap as drawn may do so while it walks
    let m = compile(mj, mjcf(this.tree)), d = new mj.MjData(m)
    const bodies = []                         // ids are in the order the XML names them
    const walk = b => { bodies.push(b); b.kids.forEach(walk) }
    walk(this.tree.root)
    this.bodies = ['world', ...bodies.map(b => b.name)]
    d.qpos[2] += 50
    mj.mj_forward(m, d)
    const con = d.contact, pairs = new Map()
    for (let i = 0; i < d.ncon; i++) {
      const c = con.get(i), a = m.geom_bodyid[c.geom1], b = m.geom_bodyid[c.geom2]
      c.delete?.()
      if (a !== b && a && b) pairs.set(Math.min(a, b) * 1e4 + Math.max(a, b), [Math.min(a, b), Math.max(a, b)])
    }
    con.delete?.()
    this.excludes = [...pairs].sort((a, b) => a[0] - b[0]).map(([, [a, b]]) => [this.bodies[a], this.bodies[b]])
    d.delete(); m.delete()
    m = this.model = compile(mj, mjcf(this.tree, {excludes: this.excludes})); d = this.data = new mj.MjData(m)
    this.jac3 = [new mj.DoubleBuffer(3 * m.nv), new mj.DoubleBuffer(3 * m.nv)]
    this.nu = m.nu; this.nbody = m.nbody
    const js = bodies.filter(b => b.joint).map(b => b.joint)
    this.names = js.map(j => j.name)
    this.qadr = range(this.nu).map(i => 7 + i); this.dadr = range(this.nu).map(i => 6 + i)      // one hinge per body, in the same order
    this.lo = js.map(j => j.range[0]); this.hi = js.map(j => j.range[1])
    this.stall = js.map(j => moves(j.sv)); this.full = js.map(j => +j.sv.torque)      // what the servos can move; what their heat and current are counted against
    this.speed = js.map(j => +j.sv.speed)
    // holding is not lifting: how many times what it lifts a servo holds in place. 1 unless somebody measured it, and never above its stall torque: there it switches
    // off or burns. Only the tests of standing still use it
    this.firm = js.map(j => Math.max(1, Math.min(j.sv.holds || 0, j.sv.torque) / moves(j.sv)))
    const amps = js.map(j => stallAmps(j.sv)[0])
    this.amps = amps.includes(null) ? null : amps
    this.idle = this.amps && js.map(j => sum(idleShare(j.sv)) / 2)
    this.tested = js.map(j => j.sv.tested).find(Boolean) || ''
    this.jbody = range(this.nu).map(i => m.jnt_bodyid[i + 1])
    this.parent = Array.from(m.body_parentid)
    const q = Float64Array.from(m.qpos0)
    q[0] = q[1] = 0; q[2] = 5
    d.qpos.set(q); mj.mj_forward(m, d)
    const names = [{solid: false}, ...bodies.flatMap(b => b.geoms)]
    this.solid = range(m.ngeom).filter(g => names[g].solid)
    if (!this.solid.length) throw new Problem('nothing on the robot can touch the floor')
    q[2] = 5 - min(this.solid.map(g => lowest(m, d, g))) + .001
    this.home = q; this.bent = false; this.eased = 0
    this.pose(q)
    // `height` is that of the trunk. Its frame may lie on the floor or above its back: then `lift` is what is missing to the middle of the trunk
    const trunk = this.solid.filter(g => m.geom_bodyid[g] === 1), mid = trunk.length ? (min(trunk.map(g => lowest(m, d, g))) + max(trunk.map(g => 2 * d.geom_xpos[3 * g + 2] - lowest(m, d, g)))) / 2 : d.subtree_com[5]
    this.lift = .6 * mid < q[2] && q[2] < 1.6 * mid ? 0 : mid - q[2]
    this.findFeet(); this.bend(); this.pose(this.home); this.findFeet()
    this.closer = this.poses()                // from here the feet may be pulled in: that depends on the weight
    const s = this.stands()
    this.home = s.home.slice(); this.eased = s.eased; this.pose(this.home)
    this.height = d.xpos[5] + this.lift; this.com0 = Array.from(d.subtree_com.subarray(3, 6)); this.leans = this.com0[1] - this.home[1]; this.baseY = d.xpos[4]
    const gx = a => this.solid.map(g => d.geom_xpos[3 * g + a])
    this.size = Math.max(ptp(gx(0)), ptp(gx(1)), max(this.solid.map(g => d.geom_xpos[3 * g + 2] + m.geom_rbound[g])), .05)
    this.mass = m.body_subtreemass[1]
    this.R0 = Array.from(d.xmat.subarray(9, 18)); this.yaw0 = Math.atan2(this.R0[3], this.R0[0])
    this.findFeet(); this.mirror()
    this.footSites = this.feet.map(({b, p}) => ({body: this.bodies[b], at: this.toLocal(b, p)}))
    this.P0 = {xpos: Array.from(d.xpos), xquat: Array.from(d.xquat)}
  }

  delete() { for (const o of [...this.jac3, this.data, this.model]) o.delete() }
  pose(q) { this.data.qpos.set(q); this.mj.mj_forward(this.model, this.data) }
  toLocal(b, p) { const R = this.data.xmat, x = this.data.xpos, d = [0, 1, 2].map(i => p[i] - x[3 * b + i]); return [0, 1, 2].map(k => sum([0, 1, 2].map(i => R[9 * b + 3 * i + k] * d[i]))) }
  toWorld(b, v) { const R = this.data.xmat, x = this.data.xpos; return [0, 1, 2].map(i => x[3 * b + i] + sum([0, 1, 2].map(k => R[9 * b + 3 * i + k] * v[k]))) }
  /** How point p of body b moves (and turns) with each joint: two lists of 3 rows. */
  jacobian(b, p) {
    this.mj.mj_jac(this.model, this.data, this.jac3[0], this.jac3[1], p, b)
    const nv = this.model.nv, [J, Jr] = this.jac3.map(x => { const v = x.GetView(); return [0, 1, 2].map(i => this.dadr.map(a => v[i * nv + a])) })
    return [J, Jr]
  }

  /** A foot is an end of the tree whose lowest point stands on the floor (within 15% of height). */
  findFeet() {
    const {model: m, data: d} = this, under = (c, b) => { while (c > 0) { c = this.parent[c]; if (c === b) return true } return false }
    this.feet = []; this.jac = []; this.jacr = []
    this.axes = range(this.nu).map(j => Array.from(d.xaxis.subarray(3 * j + 3, 3 * j + 6)))
    for (let b = 2; b < m.nbody; b++) {
      if (range(m.nbody).some(c => under(c, b))) continue                  // every link has a joint, so a foot has nothing below it
      const gs = this.solid.filter(g => m.geom_bodyid[g] === b)
      if (!gs.length) continue
      let g = gs[0]
      for (const x of gs) if (lowest(m, d, x) < lowest(m, d, g)) g = x
      const z = lowest(m, d, g)
      if (z < .15 * (this.home[2] + this.lift) + .004) this.feet.push({b, p: [d.geom_xpos[3 * g], d.geom_xpos[3 * g + 1], z]})
    }
    for (const {b, p} of this.feet) { const [J, Jr] = this.jacobian(b, p); this.jac.push(J); this.jacr.push(Jr) }
  }

  /** Can this foot be pulled up without swinging it forward or tilting it? If not, the leg is straight. */
  straight(J, Jr) {
    const use = range(this.nu).filter(j => Math.abs(this.axes[j][1]) * (Math.max(...J.map(r => Math.abs(r[j]))) > 1e-6) > .7)
    if (use.length < 2) return false
    const h = this.home[2] + this.lift, hold = [use.map(j => J[0][j])]
    if (use.length >= 3) hold.push(use.map(j => Jr[1][j] * h))
    let up = use.map(j => J[2][j])
    // take out what the held rows can do (least squares; a direction a thousand times weaker than the other counts as none)
    const {w, V} = eigh(hold.map(a => hold.map(b => dot(a, b)))), top = max(w)
    for (let k = 0; k < w.length; k++) {
      if (w[k] <= 1e-6 * top) continue
      const u = use.map((_, j) => sum(hold.map((r, i) => r[j] * V[i][k])) / Math.sqrt(w[k])), c = dot(u, up)
      up = up.map((v, j) => v - c * u[j])
    }
    return norm(up) < .12 * h
  }

  /** A straight leg cannot shorten, so it cannot step. If the legs stand straight, bend them a little: feet flat, straight below where they
      were, `depth` of body height closer. */
  bend(depth = .07) {
    if (!this.feet.length || !this.jac.every((J, i) => this.straight(J, this.jacr[i]))) return
    const {mj, model: m, data: d, home, nu} = this, H = home[2] + this.lift, half = range(nu).map(j => (this.lo[j] + this.hi[j]) / 2), best = home.slice()
    const lim = (v, j) => clip(v, this.lo[j], this.hi[j])
    for (const [f, {b, p}] of this.feet.entries()) {
      const use = range(nu).map(j => +(Math.max(...this.jac[f].map(r => Math.abs(r[j]))) > 1e-6)), knee = this.axes.map(a => +(Math.abs(a[1]) > .7))
      this.pose(home)
      const R0 = Array.from(d.xmat.subarray(9 * b, 9 * b + 9)), local = this.toLocal(b, p), goal = [p[0], p[1], p[2] + depth * H]
      let found = null
      for (let trial = 0; trial < 12; trial++) {
        const rng = new Rng(trial), q = home.slice()
        for (let j = 0; j < nu; j++) q[7 + j] = lim(q[7 + j] + (trial ? rng.uniform(-.6, .6) : .25 * Math.sign(half[j])) * knee[j] * use[j], j)
        let e
        for (let it = 0; it < 80; it++) {
          d.qpos.set(q); mj.mj_kinematics(m, d); mj.mj_comPos(m, d)
          const at = this.toWorld(b, local), [Jp, Jr] = this.jacobian(b, at), R = d.xmat.subarray(9 * b, 9 * b + 9)
          const E = (i, k) => R0[3 * i] * R[3 * k] + R0[3 * i + 1] * R[3 * k + 1] + R0[3 * i + 2] * R[3 * k + 2]
          const rot = [E(2, 1) - E(1, 2), E(0, 2) - E(2, 0), E(1, 0) - E(0, 1)]
          const J = [...Jp, ...Jr.map(r => r.map(v => .1 * v))].map(r => r.map((v, j) => v * use[j]))
          e = [...goal.map((v, i) => v - at[i]), ...rot.map(v => .05 * v)]
          if (norm(e) < 1e-4) break
          const x = solve(J.map(a => J.map(c => dot(a, c))).map((r, i) => (r[i] += 1e-5, r)), e.map(v => [v])).map(r => r[0])
          for (let j = 0; j < nu; j++) q[7 + j] = lim(q[7 + j] + sum(J.map((r, i) => r[j] * x[i])), j)
        }
        let cost = max(range(nu).map(j => Math.abs(q[7 + j] - home[7 + j])))
        // knees may bend either way; prefer the way the joint limits suggest
        cost -= .2 * (sum(range(nu).map(j => Math.sign(half[j]) * (q[7 + j] - home[7 + j]) * use[j])) > 0)
        if (norm(e) < .01 * H && (!found || cost < found.cost)) { found = {cost, q}; if (!trial) break }
      }
      if (!found) return
      for (let j = 0; j < nu; j++) if (use[j]) best[7 + j] = found.q[7 + j]
    }
    this.pose(best)
    best[2] += .001 - min(this.solid.map(g => lowest(m, d, g)))
    this.home = best; this.bent = true
  }

  /** The poses it may stand in, as a function of k. 0: as it is now. k: every foot k x 2.5% of the way closer to its hip, trunk as high as before; null if a foot
      cannot follow or a joint has no room left to step. The weight plays no part in this, so each pose is worked out once, when somebody asks for it. */
  poses() {
    const {mj, model: m, data: d, nu, feet, home: q0} = this, N = range(nu), F = range(feet.length), poses = [], q = q0.slice()
    const some = this.jac.map(J => N.map(j => J.some(r => Math.abs(r[j]) > 1e-6))), own = some.map(a => a.map((v, j) => v && F.filter(i => some[i][j]).length === 1))      // a joint in the spine moves several feet: leave it alone
    const local = feet.map(({b, p}) => this.toLocal(b, p)), used = N.filter(j => own.some(a => a[j])), can = F.length >= 4 && own.every(a => a.includes(true))
    const toHip = own.map((a, i) => { const j = a.indexOf(true) + 1; return [d.xanchor[3 * j] - feet[i].p[0], d.xanchor[3 * j + 1] - feet[i].p[1], 0] })
    /** What `stands` needs of the pose that MuJoCo has just worked out: feet, how each joint lifts them, the middle of the weight. */
    const now = () => { const at = F.map(i => this.toWorld(feet[i].b, local[i])); return {at, up: at.map((p, i) => this.jacobian(feet[i].b, p)[0][2]), com: Array.from(d.subtree_com.subarray(3, 6))} }
    const pull = k => {
      const goal = feet.map(({p}, i) => p.map((v, a) => v + k * .025 * toHip[i][a]))
      let worst
      for (let it = 0; it < 40; it++) {
        d.qpos.set(q); mj.mj_kinematics(m, d); mj.mj_comPos(m, d)
        worst = 0
        for (const i of F) {
          const at = this.toWorld(feet[i].b, local[i]), e = goal[i].map((v, a) => v - at[a]), J = this.jacobian(feet[i].b, at)[0].map(r => r.map((v, j) => own[i][j] ? v : 0))
          worst = Math.max(worst, ...e.map(Math.abs))
          const x = solve(J.map((a, r) => J.map((b, c) => dot(a, b) + (r === c ? 1e-6 : 0))), e.map(v => [v]))
          for (const j of N) q[7 + j] += J[0][j] * x[0][0] + J[1][j] * x[1][0] + J[2][j] * x[2][0]
        }
        for (const j of N) q[7 + j] = clip(q[7 + j], this.lo[j], this.hi[j])
        if (worst < 1e-4) break
      }
      if (worst > .002 || used.some(j => Math.min(q[7 + j] - this.lo[j], this.hi[j] - q[7 + j]) < .15 * (this.hi[j] - this.lo[j]))) return null      // out of reach, or no room left to step
      const P = now(), home = q.slice()
      this.pose(home)
      home[2] += .001 - min(this.solid.map(g => lowest(m, d, g)))
      return {...P, home}
    }
    poses.push({...now(), home: q0})
    return k => {
      const n = poses.length
      while (poses.length <= k) poses.push(can && poses.at(-1) ? pull(poses.length) : null)
      if (poses.length > n) this.pose(this.home)
      return poses[k]
    }
  }

  /** How it stands with `more` kg in the trunk at `at`, on servos of this strength. Standing is a load without a pause: if a servo needs more than `above` of its
      stall torque just to stand on a floor that does not help, the feet go closer to the hips until the worst one needs `aim`, by at most 40% of the way.
      Returns {home, eased: 0 to .4, share: what the worst servo needs then}. */
  stands(more = 0, at = [0, 0, 0], strength = 1, above = .28, aim = .25) {
    const old = this.model.body_subtreemass[1], kg = old + more, w = this.toWorld(1, at), xyz = [0, 1, 2]
    /** The weight on the feet as evenly as balance allows, straight up, and what that asks of the worst servo. */
    const share = ({at, up: J, com}) => {
      const [x, y] = [0, 1].map(a => (old * com[a] + more * w[a]) / kg), A = [at.map(() => 1), at.map(p => p[0] - x), at.map(p => p[1] - y)], {w: W, V} = eigh(A.map(a => A.map(b => dot(a, b)))), top = max(W), up = at.map(() => 0)
      for (let k = 0; k < 3; k++) if (W[k] > 1e-6 * top) for (let i = 0; i < up.length; i++) up[i] += kg * 9.81 * V[0][k] / W[k] * sum(xyz.map(a => V[a][k] * A[a][i]))
      return max(this.full.map((f, j) => Math.abs(sum(up.map((v, i) => v * J[i][j]))) / (f * strength)))
    }
    const first = share(this.closer(0))
    let best = [first, 0]
    if (first > above) for (let k = 1; k <= 16; k++) {
      const P = this.closer(k)
      if (!P) break
      const x = share(P)
      if (x < best[0]) best = [x, k]
      if (x <= aim) break
    }
    if (best[0] > .95 * first) best = [first, 0]
    return {home: this.closer(best[1]).home, eased: best[1] * .025, share: best[0]}
  }

  /** Find each joint's left-right twin about the vertical plane through the travel direction. */
  mirror() {
    const {data: d, nu: n} = this, c = this.baseY, at = (a, i) => [a[3 * i], a[3 * i + 1] - c, a[3 * i + 2]], far = (a, b) => Math.hypot(a[0] - b[0], a[1] + b[1], a[2] - b[2])
    const depth = this.jbody.map(b => { let k = 0; while (b > 0) { b = this.parent[b]; k++ } return k }), tol = .03 * this.size + .002
    const P = range(n).map(i => at(d.xanchor, i + 1)), T = this.jbody.map(b => at(d.subtree_com, b))      // where the limb goes, not only where it starts
    this.twin = Array(n).fill(-1); this.twinSign = Array(n).fill(1)
    for (let i = 0; i < n; i++) {
      let best = Infinity
      for (let k = 0; k < n; k++) {
        if (depth[k] !== depth[i]) continue
        const e = far(P[k], P[i]) + far(T[k], T[i]), a = this.axes[i], b = this.axes[k], s = -a[0] * b[0] + a[1] * b[1] - a[2] * b[2]
        if (e < 2 * tol && Math.abs(s) > .95 && e < best) { best = e; this.twin[i] = k; this.twinSign[i] = Math.sign(s) }
      }
    }
    for (let i = 0; i < n; i++) if (this.twin[i] >= 0 && this.twin[this.twin[i]] !== i) this.twin[i] = -1
    const leg = range(n).map(j => !this.jac.length || this.jac.some(J => J.some(r => Math.abs(r[j]) > 1e-6)))
    // a stray neck may have no twin; a leg joint may not
    this.symmetric = leg.every((l, j) => !l || this.twin[j] >= 0) && this.twin.filter(t => t >= 0).length / n >= .75
  }

  /** What a robot of this total weight weighs more in the trunk, and how it stands: the heavier and the weaker its servos, the closer the feet. Never lighter
      than servos and legs. */
  scaled(total, strength = 1) {
    const S = this.scales ||= (() => {
      const kg = weights(this), m = this.model, b = m.body_mass[1], on = range(this.nu).filter(j => this.parent[this.jbody[j]] === 1).map(j => [+this.servos[this.names[j]].mass, this.jbody[j]]), own = sum(on.map(o => o[0]))
      return {bare: this.mass - kg.trunk, trunk: kg.trunk, at: [0, 1, 2].map(k => b - own > 1e-6 ? (b * m.body_ipos[3 + k] - sum(on.map(([x, i]) => x * m.body_pos[3 * i + k]))) / (b - own) : m.body_ipos[3 + k]), known: new Map(), held: new Map()}
    })()
    if (total === undefined) return S
    const key = round(total, 6) + ' ' + strength
    if (!S.known.has(key)) { const more = Math.max(total, S.bare + 1e-4) - this.mass; S.known.set(key, {mass: this.mass + more, more, at: S.at, ...this.stands(more, S.at, strength)}) }
    return S.known.get(key)
  }

  /** Everything a worker needs to run walks: numbers, and the model as XML in its versions. */
  kit() {
    if (this.kit_) return this.kit_
    const {nu, nbody, qadr, dadr, lo, hi, stall, full, speed, amps, idle, yaw0, height, lift} = this, o = {excludes: this.excludes, feet: this.footSites}
    const loose = {qadr: qadr.map((_, i) => 7 + 2 * i), dadr: dadr.map((_, i) => 6 + 2 * i), home: new Float64Array(7 + 2 * nu)}
    loose.home.set(this.home.subarray(0, 7))
    for (let i = 0; i < nu; i++) loose.home[7 + 2 * i] = this.home[7 + i]
    const fine = {dt: .001, iters: [50, 30]}
    return this.kit_ = {nu, nbody, nf: this.feet.length, lo, hi, stall, full, speed, amps, idle, yaw0, height, lift, models: {
      tight: {xml: mjcf(this.tree, o), qadr, dadr, home: this.home},
      loose: {xml: mjcf(this.tree, {...o, play: this.play}), ...loose},
      firm: {xml: mjcf(this.tree, {...o, hard: true}), qadr, dadr, home: this.home},
      hard: {xml: mjcf(this.tree, {...o, play: this.play, hard: true}), ...loose},
      // `bumps` is the exam's floor. What is practised on has the same kind of bumps in other places
      bumps: {xml: mjcf(this.tree, {...o, play: this.play, hard: true, bumps: EXAM.bump}), ...loose, bumps: 12},
      practice: {xml: mjcf(this.tree, {...o, play: this.play, hard: true, bumps: EXAM.bump}), ...loose, bumps: 11},
      fine: {xml: mjcf(this.tree, {...o, dt: .001, iters: [100, 50], cone: 'elliptic'}), qadr, dadr, home: this.home},
      play1: {xml: mjcf(this.tree, {...o, play: this.play, ...fine}), ...loose},
      play2: {xml: mjcf(this.tree, {...o, play: 2 * this.play, ...fine}), ...loose}}}
  }
}

// ------------------------------------------------------------------ simulation: one gait in one world (runs in the workers)

// what a walk returns, in this order; then per foot `down`, per joint `torque_max` and `torque_rms`
const KITS = 16                               // robots a worker remembers; Runner and Pool must forget the same ones
const METRICS = ['distance', 'side', 'seconds', 'fell', 'turn', 'tilt', 'power', 'slip', 'drag', 'yaw', 'dx', 'dy', 'amps', 'amps_max'], NM = METRICS.length

/** Runs walks with models it compiles once and keeps. A walk: {model, gait, seconds, world, lat, seed, tilt, noise, push, D, stick, hold, lead, before, rest, shift, script, path, low}.
    push: [step, vx, vy, steps it is spread over]. shift: what to add to the start pose: x, y, z, joints. script: joint targets per step instead of a gait.
    path: also return x, y, height, heading and uprightness after every step. trace: instead of path, all positions at every n-th step of the physics. low: a trunk below this share of its height has fallen.
    stick: commands of `hold` steps each; before them the robot does what `before` says for `lead` steps (straight ahead if nothing), and dx, dy and yaw count
    from there. rest: [from, to], the steps in which a robot without a stick is told to stand. */
export class Runner {
  constructor(mj) { this.mj = mj; this.kits = new Map(); this.ready = new Map() }

  add(id, kit) {
    if (this.kits.has(id)) return
    while (this.kits.size >= KITS) this.drop(this.kits.keys().next().value)      // a page may try many robots; keep the last few
    this.kits.set(id, kit)
  }
  free(key) { const v = this.ready.get(key); this.ready.delete(key); v.d.delete(); v.m.delete() }
  drop(id) { for (const key of [...this.ready.keys()]) if (key.startsWith(id + ' ')) this.free(key); this.kits.delete(id) }
  close() { for (const id of [...this.kits.keys()]) this.drop(id) }

  get(id, name) {
    const key = id + ' ' + name, old = this.ready.get(key)
    if (old) { this.ready.delete(key); this.ready.set(key, old); return old }                // the one not used for longest goes first
    while (this.ready.size >= 20) this.free(this.ready.keys().next().value)                  // 5 MB each
    const src = this.kits.get(id).models[name], m = compile(this.mj, src.xml), d = new this.mj.MjData(m)
    if (src.bumps) {
      const rng = new Rng(src.bumps), h = Float64Array.from({length: BUMPS[0] * BUMPS[1]}, () => rng.uniform()), a = min(h), b = max(h)
      m.hfield_data.set(h.map(v => (v - a) / (b - a)))
    }
    // the worlds change these; keep what the model says
    const base = {friction: m.geom_friction.slice(), mass: m.body_mass.slice(), inertia: m.body_inertia.slice(), ipos: m.body_ipos.slice(), force: m.actuator_forcerange.slice(), gain: m.actuator_gainprm.slice(), bias: m.actuator_biasprm.slice(),
      rotor: m.dof_armature.slice(), rub: m.dof_frictionloss.slice(), damp: m.dof_damping.slice()}
    const v = {...src, m, d, base, nsub: Math.max(1, Math.round(CTRL_DT / m.opt.timestep)), world: null}
    this.ready.set(key, v)
    return v
  }

  /** A copy of the robot with different friction, mass and motor strength. */
  enter(v, w) {
    if (v.world === w) return
    const {m, base: b} = v, fr = m.geom_friction, mass = m.body_mass, I = m.body_inertia
    v.world = w
    fr.set(b.friction); mass.set(b.mass); I.set(b.inertia); m.body_ipos.set(b.ipos); m.actuator_forcerange.set(b.force); m.actuator_gainprm.set(b.gain); m.actuator_biasprm.set(b.bias)
    m.dof_armature.set(b.rotor); m.dof_frictionloss.set(b.rub); m.dof_damping.set(b.damp)
    if (v.heavy) { this.mj.mj_setConst(m, v.d); v.heavy = false }
    if (!w) return
    for (let g = 0; g < fr.length; g += 3) fr[g] = w.friction
    if (w.mass) for (let i = 0; i < mass.length; i++) { mass[i] *= w.mass[i]; for (let k = 0; k < 3; k++) I[3 * i + k] *= w.mass[i] }
    if (w.trunk) { weigh(this.mj, m, v.d, w.trunk); v.heavy = true }
    if (w.load) {                             // something strapped to the trunk: {kg, at}, `at` in the trunk's own frame
      const old = mass[1], {kg, at} = w.load, away = at.map((v, k) => v - m.body_ipos[3 + k]), far = dot(away, away)
      for (let k = 0; k < 3; k++) { m.body_ipos[3 + k] += away[k] * kg / (old + kg); I[3 + k] += old * kg / (old + kg) * far }
      mass[1] = old + kg
    }
    const F = m.actuator_forcerange, G = m.actuator_gainprm, B = m.actuator_biasprm, ng = G.length / m.nu, nb = B.length / m.nu
    // servos that are smaller by this share, as a servo test would build them: with their strength (it is in w.motor) their rotor, their friction and what slows them down shrink too
    if (w.small) for (const j of v.dadr) { m.dof_armature[j] *= w.small; m.dof_frictionloss[j] *= w.small; m.dof_damping[j] *= w.small }
    for (let i = 0; i < m.nu; i++) { const s = w.motor[i], k = s * (w.stiff || 1); F[2 * i] *= s; F[2 * i + 1] *= s; G[ng * i] *= k; B[nb * i + 1] *= k }
  }

  walk(id, w) {
    const kit = this.kits.get(id), v = this.get(id, w.model || 'tight'), {mj} = this, {m, d, nsub, qadr, dadr} = v, {nu, nf, lo, hi, stall, full, speed, amps, idle, height, lift} = kit
    this.enter(v, w.world || null)
    mj.mj_resetData(m, d)
    // views into MuJoCo's memory; compiling a model can move it, stepping cannot
    const qpos = d.qpos, qvel = d.qvel, ctrl = d.ctrl, warm = d.qacc_warmstart, sen = d.sensordata
    const rng = w.seed === undefined ? null : new Rng(w.seed), noise = w.noise || 0
    qpos.set(v.home)
    if (w.tilt) for (let j = 0; j < nu; j++) qpos[qadr[j]] += w.tilt * rng.normal()
    if (w.shift) { for (let i = 0; i < 3; i++) qpos[i] += w.shift[i]; for (let j = 0; j < nu; j++) qpos[qadr[j]] += w.shift[3 + j] }
    const steps = Math.round(w.seconds / CTRL_DT), script = w.script || null, low = (w.low ?? .45) * height, stiff = w.world?.stiff || 1, g = w.gait || [0], freq = g[0], D = w.D || null, before = w.before || AHEAD, rest = w.rest || null
    let feels = false
    if (!script) for (let j = 0; j < nu; j++) for (let s = NW; s < W; s++) if (g[1 + j * W + s] !== 0) feels = true
    const lat = w.lat || 0, hist = new Float64Array(4 * nu), u = new Float64Array(nu), kp = new Float64Array(nu), back = new Float64Array(nu), home = new Float64Array(nu)
    const N0 = NM + nf + 2 * nu, out = new Float64Array(N0 + (w.path ? 5 * steps : w.trace ? m.nq * Math.ceil(steps * nsub / w.trace) : 0)), down = out.subarray(NM, NM + nf), top = out.subarray(NM + nf, NM + nf + nu), sq = out.subarray(NM + nf + nu, N0)
    for (let j = 0; j < nu; j++) { kp[j] = stall[j] / (8 * RAD) * stiff; back[j] = stall[j] / speed[j]; home[j] = v.home[qadr[j]] }
    const foot = new Float64Array(2 * nf), path = new Float64Array(nf), on = new Float64Array(nf), stick = [1, 0, 0, 1]
    const lead = w.lead || 0, cy = Math.cos(kit.yaw0), sy = Math.sin(kit.yaw0), h0 = Math.cos(kit.yaw0 / 2), h3 = -Math.sin(kit.yaw0 / 2)
    const sg = new Float64Array(NS), sn = new Float64Array(NS)
    const rec = w.record ? new Float64Array(steps * nsub * m.nq) : null
    const feel = () => {                      // posture in the travel frame: x is the way it goes, whatever the body faces
      const a = qpos[3], b = qpos[4], c = qpos[5], e = qpos[6], qw = a * h0 - e * h3, qx = b * h0 + c * h3, qy = c * h0 - b * h3, qz = a * h3 + e * h0
      sg[0] = Math.atan2(2 * (qw * qx + qy * qz), 1 - 2 * (qx * qx + qy * qy))
      sg[1] = Math.asin(clip(2 * (qw * qy - qz * qx), -1, 1))
      sg[2] = Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz))
      sg[3] = cy * qvel[3] - sy * qvel[4]; sg[4] = sy * qvel[3] + cy * qvel[4]; sg[5] = qvel[5]
    }
    feel()
    let fell = 0, tAlive = 0, dist = 0, side = 0, turned = 0, tilt = 0, power = 0, slip = 0, drag = 0, yaw = 0, last = 0, ref = 0, ampSum = 0, ampMax = 0, x0 = qpos[0], y0 = qpos[1], x = x0, y = y0
    for (let k = 0; k < steps; k++) {
      const t = k * CTRL_DT, a = 2 * PI * freq * t, s1 = Math.sin(a), c1 = Math.cos(a), s2 = Math.sin(2 * a), c2 = Math.cos(2 * a)
      let ramp = Math.min(1, t / .4), e0 = 0, e1 = 0, e2 = 0
      if (D) {                                // a command takes effect over 0.4 s; walking and turning at once turns less sharply
        const at = 4 * Math.floor((k - lead) / (w.hold || steps))
        if (lead && k === lead) { x0 = qpos[0]; y0 = qpos[1]; yaw = 0 }
        for (let i = 0; i < 4; i++) stick[i] += clip((k < lead ? before[i] : w.stick[at + i]) - stick[i], -CTRL_DT / .4, CTRL_DT / .4)
        e0 = stick[0] - 1; e1 = stick[1]; e2 = stick[2] * (1 - .6 * Math.abs(stick[0])); ramp *= stick[3]
      } else if (rest) { stick[3] += clip((k >= rest[0] && k < rest[1] ? 0 : 1) - stick[3], -CTRL_DT / .4, CTRL_DT / .4); ramp *= stick[3] }
      if (feels) {
        for (let i = 0; i < NS; i++) sn[i] = noise ? sg[i] + noise * (i < 3 ? 1 : 5) * rng.normal() : sg[i]
        if (D) { if (Math.abs(e2) > .02) ref = sn[2]; sn[2] = wrap(sn[2] - ref) }      // while it turns, any heading is the right one
        for (let i = 0; i < NS; i++) sn[i] = clip(sn[i] * SIG_SCALE[i], -1, 1)
      }
      const now = hist.subarray((k & 3) * nu, (k & 3) * nu + nu)
      if (script) for (let j = 0, at = nu * Math.min(k, script.length / nu - 1); j < nu; j++) now[j] = clip(script[at + j], lo[j], hi[j])
      else for (let j = 0; j < nu; j++) {
        const o = 1 + j * W
        let s = g[o] + g[o + 1] * s1 + g[o + 2] * c1 + g[o + 3] * s2 + g[o + 4] * c2
        if (D) for (let c = 0; c < 3; c++) {
          const e = c === 0 ? e0 : c === 1 ? e1 : e2, i = c * NW * nu + j
          if (e) s += e * (D[i] + D[i + nu] * s1 + D[i + 2 * nu] * c1 + D[i + 3 * nu] * s2 + D[i + 4 * nu] * c2)
        }
        s = home[j] + ramp * s
        if (feels) for (let i = 0; i < NS; i++) s += g[o + NW + i] * sn[i]
        now[j] = clip(s, lo[j], hi[j])
      }
      const from = Math.max(0, k - lat) & 3
      for (let j = 0; j < nu; j++) ctrl[j] = u[j] = hist[from * nu + j]
      if (w.push && k >= w.push[0] && k < w.push[0] + (w.push[3] || 1)) { qvel[0] += w.push[1]; qvel[1] += w.push[2] }
      warm.fill(0)                            // each control step starts afresh, as in Python's rollouts
      let pw = 0, am = 0, tr = 0
      path.fill(0); on.fill(0)
      for (let s = 0; s < nsub; s++) {
        mj.mj_step(m, d)
        if (rec) rec.set(qpos, (k * nsub + s) * m.nq)
        if (w.trace && (k * nsub + s) % w.trace === 0) out.set(qpos, N0 + (k * nsub + s) / w.trace * m.nq)
        for (let j = 0; j < nu; j++) {        // what the shaft delivers (and what heats the motor): drive minus back-EMF
          const S = stall[j], vj = qvel[dadr[j]], tq = clip(clip(kp[j] * (u[j] - qpos[qadr[j]]), -S, S) - back[j] * vj, -S, S), at = Math.abs(tq)
          if (at > top[j]) top[j] = at
          sq[j] += tq * tq / nsub; pw += at * Math.abs(vj)
          if (amps) am += (idle[j] + (1 - idle[j]) * at / full[j]) * amps[j]
        }
        for (let i = 0; i < nf; i++) {
          const fx = sen[3 * i], fy = sen[3 * i + 1], c = sen[3 * nf + i] > 0
          if (s) { path[i] += Math.hypot(fx - foot[2 * i], fy - foot[2 * i + 1]); if (c) on[i]++ }
          if (c) down[i] += 1 / nsub
          foot[2 * i] = fx; foot[2 * i + 1] = fy
        }
        if (sen[4 * nf] > 0) tr++
      }
      if (nsub > 1 && nf) { let s = 0; for (let i = 0; i < nf; i++) s += path[i] / (CTRL_DT * (nsub - 1) / nsub) * on[i] / (nsub - 1); slip += s / nf }
      drag += tr / nsub; power += pw / nsub; am /= nsub; ampSum += am
      if (am > ampMax) ampMax = am
      feel()
      const up = Math.cos(sg[0]) * Math.cos(sg[1]), z = qpos[2] + lift * up
      x = qpos[0]; y = qpos[1]
      if (!(up > .5 && z > low && z < 2.2 * height + .05)) { fell = 1; if (rec) for (let i = (k + 1) * nsub; i < steps * nsub; i++) rec.copyWithin(i * m.nq, (i - 1) * m.nq, i * m.nq); if (k < lead) { x0 = x; y0 = y; yaw = 0 } break }
      tAlive += CTRL_DT; dist = x - x0; side = Math.abs(y - y0); turned += Math.abs(sg[2]); yaw += wrap(sg[2] - last); last = sg[2]; tilt += 1 - up
      if (w.path) out.set([x, y, z, yaw, up], N0 + 5 * k)
    }
    const n = Math.max(1, tAlive / CTRL_DT)
    out.set([dist, side, tAlive, fell, turned / n, tilt / n, power / n, slip / n, drag / n, yaw, x - x0, y - y0, ampSum / n, ampMax])
    for (let i = 0; i < nf; i++) down[i] /= n
    for (let j = 0; j < nu; j++) sq[j] = Math.sqrt(sq[j] / n)
    return rec ? {out, rec} : out
  }
}

function unpack(a, nf, nu) {
  const o = {}
  for (let i = 0; i < NM; i++) o[METRICS[i]] = a[i]
  o.fell = a[3] > 0; o.down = a.subarray(NM, NM + nf); o.torque_max = a.subarray(NM + nf, NM + nf + nu); o.torque_rms = a.subarray(NM + nf + nu, NM + nf + 2 * nu); o.path = a.subarray(NM + nf + 2 * nu)
  return o
}

// ------------------------------------------------------------------ gait: a sine per joint + posture feedback

// Inside, a gait is one flat array: steps per second, then per joint off, sin, cos, sin2, cos2 and six posture gains.
const flat = g => Float64Array.from([g.freq, ...g.off.flatMap((_, j) => [...WAVES.map(h => g[h][j]), ...g.fb[j]])])
function open(a) {
  const n = (a.length - 1) / W, o = {}
  WAVES.forEach((h, c) => { o[h] = range(n).map(j => a[1 + j * W + c]) })
  o.fb = range(n).map(j => Array.from(a.subarray(1 + j * W + NW, 1 + j * W + W))); o.freq = a[0]
  return o
}
const hertz = (x, fMax) => fMax * (.12 + .88 / (1 + Math.exp(-x)))
const unhertz = (f, fMax) => { const r = clip((f / fMax - .12) / .88, .02, .98); return Math.log(r / (1 - r)) }

/** Maps the few numbers that are searched to a gait; the last of them is the frequency. */
class Rows {
  get dim() { return this.M.length + 1 }
  expand(x, fMax) {
    const g = new Float64Array(1 + this.n * W)
    g[0] = hertz(x[this.M.length], fMax)
    for (let i = 0; i < this.M.length; i++) { const r = this.M[i], v = x[i]; for (let k = 0; k < r.length; k++) if (r[k]) g[k + 1] += v * r[k] }
    return g
  }
  encode(g, fMax) { return Float64Array.from([...encodeRows(this.M, g.subarray(1)), unhertz(g[0], fMax)]) }
}

/** Every joint's own numbers. mode 'alternate': the right side does what the left did half a step ago. 'together': both at once. 'free': no symmetry. */
export class Layout extends Rows {
  constructor(r, mode, feedback) {
    super()
    const n = this.n = r.nu, half = mode === 'alternate' ? -1 : 1, done = new Set()
    this.mode = mode; this.feedback = feedback; this.M = []
    for (let i = 0; i < n; i++) {
      if (done.has(i)) continue
      const amp = Math.min((r.hi[i] - r.lo[i]) / 2, 1), off = Math.max(.1, Math.min(r.hi[i], 1, -r.lo[i])), t = r.twin[i], s = r.twinSign[i], tie = mode !== 'free' && r.symmetric && t >= 0
      for (let c = 0; c < W; c++) {
        if (c >= NW && !feedback) continue
        const v = new Float64Array(n * W), size = c === 0 ? off * .5 : c < 3 ? amp * .5 : c < 5 ? amp * .3 : .5
        v[i * W + c] = size
        if (tie) {
          const f = c === 0 || c === 3 || c === 4 ? s : c < 3 ? s * half : s * ODD[c - NW]
          if (t === i) { if (f < 0) continue } else v[t * W + c] = f * size
        }
        this.M.push(v)
      }
      done.add(i)
      if (tie) done.add(t)
    }
  }
}

/** The first, coarse search: a couple of dozen numbers about feet, not joints. How far they step, how high, how much the body sways, where they
    stand, and how they shift when the body tilts. Each leg's Jacobian turns a foot motion into joint angles, so any leg works. */
export class FootLayout extends Rows {
  constructor(r, mode, phases, feedback) {
    super()
    const n = this.n = r.nu, h = r.height, J = r.jac, F = range(r.feet.length), rows = this.M = [], x0 = [], names = this.names = []
    this.mode = mode; this.feedback = feedback
    const own = range(n).map(j => F.filter(i => Math.max(...J[i].map(q => Math.abs(q[j]))) > 1e-6).length === 1)      // moves exactly one foot
    const P = r.feet.map(({p}) => p.map((v, k) => v - r.home[k])), far = Math.max(...P.map(p => Math.abs(p[0])), 1e-6), deep = ptp(P.map(p => p[0])) > .1 * h
    const side = P.map(p => Math.abs(p[1]) < .02 * r.size ? 0 : Math.sign(p[1])), front = P.map(p => deep ? p[0] / far : 0), long = front.some(v => v)
    const inv = F.map(i => {
      const Jr = J[i].map(q => q.map((v, j) => own[j] ? v : 0)), lam = (.12 * Math.max(...range(n).map(j => norm(Jr.map(q => q[j]))), 1e-6)) ** 2
      return pinv(Jr, () => lam)
    })
    const X = 0, Y = 1, Z = 2
    const add = (start, size, parts, name = '') => {     // parts: column, axis, weight per foot
      const v = new Float64Array(n * W)
      for (const [col, ax, wt] of parts) for (const i of F) for (let j = 0; j < n; j++) v[j * W + col] += inv[i][j][ax] * wt(i) * size
      if (v.some(q => Math.abs(q) > 1e-9)) { rows.push(v); x0.push(start); names.push(name) }
    }
    const c = i => Math.cos(phases[i]), s = i => Math.sin(phases[i]), c2 = i => Math.cos(2 * phases[i]), s2 = i => Math.sin(2 * phases[i]), one = () => 1, neg = f => i => -f(i)
    // with a = wt + phase: x = -stride cos a, z = lift sin a, so the foot is up while it swings forward
    add(1, .24 * h, [[2, X, neg(c)], [1, X, s]], 'stride')
    add(1, .12 * h, [[1, Z, c], [2, Z, s]], 'lift')
    add(0, .06 * h, [[2, Z, c], [1, Z, neg(s)]])
    add(0, .05 * h, [[3, Z, c2], [4, Z, s2]])
    add(0, .05 * h, [[4, Z, c2], [3, Z, neg(s2)]])
    add(0, .06 * h, [[3, X, c2], [4, X, s2]])
    if (mode === 'alternate' && F.length < 4) {      // sway: all feet left, then right, once per step cycle
      const over = Math.sign(sum(F.map(i => c(i) * side[i])))      // + is always: the body goes over the foot that stands
      add(0, .12 * h, [[1, Y, () => over]], 'sway')
      add(0, .12 * h, [[2, Y, one]])
    }
    add(0, .10 * h, [[0, X, one]])
    add(0, .10 * h, [[0, Y, i => side[i]]])
    add(0, .10 * h, [[0, Z, one]], 'crouch')
    if (long) {
      add(0, .08 * h, [[0, Z, i => front[i]]])
      add(0, .12 * h, [[1, X, i => s(i) * front[i]], [2, X, i => -c(i) * front[i]]])
    }
    if (feedback) {
      for (const k of [0, 3]) {               // angle, then its rate
        add(0, .5 * h, [[5 + k, Y, one]])     // tipping sideways: put the feet there
        add(0, .5 * h, [[5 + k, Z, i => side[i]]])
        add(0, .5 * h, [[6 + k, X, one]])
        if (long) add(0, .5 * h, [[6 + k, Z, i => front[i]]])
        add(0, .3 * h, [[7 + k, X, i => side[i]]])      // turning: longer push on one side
      }
      const near = b => norm([0, 1, 2].map(k => r.model.body_pos[3 * b + k])) < .15 * h      // a two-axis ankle: the joint before is that close
      for (const [col, ax] of [[5, X], [6, Y]]) {        // flat feet: ankles answer body tilt directly
        const v = new Float64Array(n * W)
        for (const {b} of r.feet) for (let j = 0; j < n; j++)
          if (own[j] && (r.jbody[j] === b || r.jbody[j] === r.parent[b] && near(b))) v[j * W + col] = .5 * r.axes[j][ax]
        if (F.length < 4 && v.some(q => Math.abs(q) > 1e-6)) { rows.push(v); x0.push(0) }
      }
    }
    if (own.some(o => !o)) {                  // spine, neck, tail: their own sines
      for (const v of new Layout(r, r.symmetric ? mode : 'free', false).M)
        if (v.every((q, k) => !q || !own[Math.floor(k / W)] && (k % W === 1 || k % W === 2))) { rows.push(v); x0.push(0) }
    }
    this.x0 = x0
  }
}

/** Group positions that are closer than tol; returns the group number of each, in order. */
function lanes(v, tol) {
  const o = order(v), g = Array(v.length).fill(0)
  let k = 0
  for (let i = 1; i < o.length; i++) { if (v[o[i]] - v[o[i - 1]] > tol) k++; g[o[i]] = k }
  return g
}

/** Which left-right symmetry a phase pattern has. */
function footMode(r, P, ph) {
  if (!r.symmetric) return 'free'
  const d = P.map((p, i) => {
    const e = P.map(q => Math.hypot(q[0] - p[0], q[1] + p[1]))
    return Math.cos(ph[i] - ph[e.indexOf(min(e))])
  })
  return min(d) > .99 ? 'together' : max(d) < -.99 ? 'alternate' : 'free'
}

const MARCH = {stride: .3, lift: .4, sway: 1.2, crouch: 1}      // the marching idea for two legs, in the units of FootLayout

/** Starting ideas, one island each: {label, lay, x}. */
export function seeds(r, feedback, fMax) {
  const F = r.feet, out = []
  if (F.length >= 2) {
    const P = F.map(({p}) => p.map((v, k) => v - r.home[k])), row = lanes(P.map(p => -p[0]), .08 * r.size), col = lanes(P.map(p => -p[1]), .08 * r.size)
    for (const c of new Set(col)) {           // row: how manieth in its own column, front first
      const i = range(F.length).filter(k => col[k] === c)
      order(i.map(k => -P[k][0])).forEach((k, at) => { row[i[k]] = at })
    }
    const nr = max(row) + 1, pats = {alternate: row.map((v, i) => PI * ((v + col[i]) % 2))}      // chessboard: trot, tripod, or left-right-left
    if (nr > 1) {
      pats.wave = row.map((v, i) => PI * col[i] - 2 * PI * v / nr * (nr === 2 ? .5 : 1))
      pats.bound = row.map(v => PI * (v % 2))
    } else pats.hop = row.map(() => 0)
    // slower patterns for small tall robots, faster for low ones: a leg swings like a pendulum
    const f0 = clip(.5 / Math.sqrt(r.height), .7, .75 * fMax)
    for (const [k, ph] of Object.entries(pats)) for (const q of k === 'alternate' ? [.8, 1.4] : [1]) {
      const lay = new FootLayout(r, footMode(r, P, ph), ph, feedback)
      if (lay.M.length) out.push({label: `${k} ${fixed(q * f0, 1)} Hz`, lay, x: [...lay.x0, unhertz(q * f0, fMax)]})
    }
    const lay = new FootLayout(r, footMode(r, P, pats.alternate), pats.alternate, feedback)
    if (lay.M.length) out.push({label: 'small steps', lay, x: [...lay.x0.map((v, i) => i ? v : .4 * v), unhertz(1.4 * f0, fMax)]})
    // what people write by hand for two legs: knees bent, the body over one foot, the other one up and a short step ahead
    if (F.length < 4 && lay.mode === 'alternate' && lay.M.length) for (const q of [.8, 1.1])
      out.push({label: `march ${fixed(q * f0, 1)} Hz`, lay, x: [...lay.x0.map((v, i) => MARCH[lay.names[i]] ?? v), unhertz(q * f0, fMax)]})
  } else {                                    // no legs: a wave that runs along the body
    r.pose(r.home)
    const x = range(r.nu).map(j => r.data.xanchor[3 * j + 3]), x0 = min(x), L = Math.max(ptp(x), .05)
    for (const k of [1, 1.6]) for (const mode of ['together', 'alternate']) {
      const lay = new Layout(r, r.symmetric ? mode : 'free', feedback), g = new Float64Array(1 + r.nu * W)
      g[0] = 1.2
      x.forEach((v, j) => { const a = 2 * PI * k * (v - x0) / L; g[2 + j * W] = .35 * Math.cos(a); g[3 + j * W] = .35 * Math.sin(a) })
      if (lay.dim > 1) out.push({label: `ripple x${k} ${mode}`, lay, x: lay.encode(g, fMax)})
    }
  }
  return out
}

// ------------------------------------------------------------------ search

/** Meters per second in body lengths, minus falling, drifting, wobbling and waste. */
export function score(r, M, seconds, heat = 1) {
  const L = Math.max(r.height, .05), v = M.distance / seconds / L, pace = PACE * M.distance / seconds / Math.sqrt(9.81 * L)      // Froude: comparable for any size
  const live = M.seconds / seconds, going = clip(v / .5, 0, 1)             // staying up only counts on the way somewhere
  const lazy = mean(Array.from(M.down, d => Math.max(0, .2 - d) + Math.max(0, d - .9)))
  const cot = M.power / (r.mass * 9.81 * Math.max(M.distance / Math.max(M.seconds, .1), .05)), hot = Array.from(M.torque_rms, (t, j) => Math.max(0, t / r.full[j] - r.maxLoad))
  return pace * (v > 0 ? live : 1) + live * (.2 + going) - .5 * M.side / seconds / L - .4 * M.turn - M.tilt - .5 * M.slip / L - M.drag - 3 * lazy
    - .02 * Math.min(cot, 20) - heat * HEAT * max(hot) - heat * HEAT / 2 * mean(hot)
}

/** Covariance matrix adaptation evolution strategy (Hansen's tutorial, active-free version). */
export class CMA {
  constructor(x, sigma, pop, rng) {
    const n = this.n = x.length, mu = this.mu = pop >> 1, w = range(mu).map(i => Math.log(mu + .5) - Math.log(i + 1)), s = sum(w)
    this.x = Float64Array.from(x); this.sigma = sigma; this.pop = pop; this.rng = rng; this.w = w.map(v => v / s)
    const me = this.me = 1 / dot(this.w, this.w)
    this.cs = (me + 2) / (n + me + 5); this.cc = (4 + me / n) / (n + 4 + 2 * me / n); this.c1 = 2 / ((n + 1.3) ** 2 + me)
    this.cmu = Math.min(1 - this.c1, 2 * (me - 2 + 1 / me) / ((n + 2) ** 2 + me)); this.d = 1 + 2 * Math.max(0, Math.sqrt((me - 1) / (n + 1)) - 1) + this.cs
    this.C = zeros(n, n); this.B = zeros(n, n)
    for (let i = 0; i < n; i++) this.C[i][i] = this.B[i][i] = 1
    this.D = new Float64Array(n).fill(1); this.ps = zeros(n); this.pc = zeros(n); this.g = 0
    this.chi = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n)); this.best = [-Infinity, this.x.slice()]
  }
  ask() {                                     // y = B D B' z, not B D z: then it does not matter which way the eigenvectors point
    const {n, B, D, rng} = this
    this.Y = range(this.pop).map(() => {
      const z = Float64Array.from({length: n}, () => rng.normal()), t = new Float64Array(n)
      for (let i = 0; i < n; i++) { const r = B[i], v = z[i]; for (let k = 0; k < n; k++) t[k] += v * r[k] }
      for (let k = 0; k < n; k++) t[k] *= D[k]
      return Float64Array.from({length: n}, (_, i) => dot(B[i], t))
    })
    return this.Y.map(y => y.map((v, i) => this.x[i] + this.sigma * v))
  }
  tell(X, f) {
    const {n, mu, w, me, cs, cc, c1, cmu, B, D, C} = this, o = range(f.length).sort((a, b) => f[b] - f[a] || a - b)
    if (f[o[0]] > this.best[0]) this.best = [f[o[0]], X[o[0]].slice()]
    const y = o.slice(0, mu).map(i => this.Y[i]), yw = Float64Array.from({length: n}, (_, i) => { let s = 0; for (let k = 0; k < mu; k++) s += w[k] * y[k][i]; return s })
    this.x = this.x.map((v, i) => v + this.sigma * yw[i]); this.g++
    const z = Float64Array.from({length: n}, (_, k) => { let s = 0; for (let i = 0; i < n; i++) s += yw[i] * B[i][k]; return s / D[k] }), a = Math.sqrt(cs * (2 - cs) * me)
    this.ps = this.ps.map((v, i) => (1 - cs) * v + a * dot(B[i], z))
    const len = norm(this.ps), h = len / Math.sqrt(1 - (1 - cs) ** (2 * this.g)) < (1.4 + 2 / (n + 1)) * this.chi ? Math.sqrt(cc * (2 - cc) * me) : 0
    this.pc = this.pc.map((v, i) => (1 - cc) * v + h * yw[i])
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = 0
      for (let k = 0; k < mu; k++) s += w[k] * y[k][i] * y[k][j]
      C[i][j] = C[j][i] = (1 - c1 - cmu) * C[i][j] + c1 * this.pc[i] * this.pc[j] + cmu * s
    }
    this.sigma *= Math.exp(Math.min(.6, cs / this.d * (len / this.chi - 1)))
    if (this.g % Math.max(1, Math.floor(1 / (10 * n * (c1 + cmu)))) === 0) { const e = eigh(C); this.B = e.V; this.D = e.w.map(v => Math.sqrt(Math.max(v, 1e-12))) }
  }
}

/** How many walks to try. Two legs are harder than four. */
export const effort = r => r.feet.length < 4 ? 24000 : 10000
const WARM = 60                               // what a servo costs whose average load is above maxLoad, per unit of stall torque
const FALL = 3                                // what a fall costs once the faults come in, on top of the way it did not go
/* The rounds after the first: up to which share of the budget, how many ideas are still in, how bad the faults are (1 = the exam), seconds, and how many
   worlds as drawn, flat with all faults, and with bumps. */
const ROUNDS = {two: [[.45, 3, .7, 5, 0, 2, 2], [1, 2, 1.25, 5, 1, 3, 3]], more: [[.5, 3, .7, 4, 1, 2, 0], [1, 2, 1.25, 5, 1, 3, 1]]}

/** Changed copies of the world: friction, part masses, motor strength. */
function worlds(r, n, rng, hard = 1, strength = [1 - .3 * hard, 1]) {
  return range(n).map(() => ({friction: rng.uniform(1 - .5 * hard, 1 + .2 * hard), mass: Float64Array.from({length: r.nbody}, () => rng.uniform(1 - .2 * hard, 1 + .2 * hard)),
    motor: Float64Array.from({length: r.nu}, () => rng.uniform(...strength))}))
}

/** 0 .. n-1 in random order. */
function shuffle(n, rng) {
  const a = range(n)
  for (let i = n - 1; i > 0; i--) { const k = Math.floor(rng.uniform() * (i + 1)), v = a[i]; a[i] = a[k]; a[k] = v }
  return a
}

const best3 = isl => isl.slice(0, 3).map(({label, f}) => ({label, score: round(f, 3)}))
const now = () => performance.now() / 1000
const stop = signal => { if (signal?.aborted) throw signal.reason ?? new DOMException('stopped', 'AbortError') }

// ------------------------------------------------------------------ MuJoCo and the workers

const inNode = typeof process === 'object' && !!process.versions?.node && typeof document === 'undefined'

/** Load MuJoCo's own browser build, both parts as `getMujoco` gives them. Without the compiled wasm it looks for that beside a file on the disk. */
export async function loadMujoco(url, wasm) {
  const load = (await import(/* @vite-ignore */ url)).default, quiet = {print() {}, printErr() {}}      // wild gaits make the physics explode; nobody needs a warning about each
  if (!wasm) return load(quiet)
  return new Promise((ok, no) => load({...quiet, instantiateWasm(imports, done) { WebAssembly.instantiate(wasm, imports).then(i => done(i, wasm), no); return {} }}).then(ok, no))
}
/** Has it this SHA-256? A page from plain http has no crypto.subtle: there fetch compares, by `integrity`. */
const known = async (bytes, sha) => globalThis.crypto?.subtle ? btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))) === sha
  : fetch(URL.createObjectURL(new Blob([bytes])), {integrity: 'sha256-' + sha}).then(() => true, () => false)
/** Both files of MuJoCo, compared before anything in them runs. -> [address, compiled wasm]. The address leads to the bytes that were compared, not once more to the CDN; the workers take it too. */
async function getMujoco(url) {
  const at = new URL('mujoco.wasm', url).href
  if (at.startsWith('file:')) return [url, await WebAssembly.compile(await (await import('node:fs/promises')).readFile(new URL(at)))]      // Node, from the disk
  const get = async (from, sha, early, again) => {
    const r = await fetch(from, again && {cache: 'reload'})
    if (!r.ok) throw new Error(`could not download MuJoCo (${r.status})`)
    // compiled while it is still arriving, if the server calls it by its name, as the CDN does. Compiled is not run
    const code = early && /^application\/wasm/.test(r.headers.get('content-type') || '') && WebAssembly.compileStreaming ? WebAssembly.compileStreaming(r.clone()) : null
    code?.catch(() => {})
    const bytes = await r.arrayBuffer()
    if (!await known(bytes, sha)) if (!again) return get(from, sha, early, true); else throw Object.assign(new Error('The physics engine that came is not the file we know, so it was not started.'), {name: 'OtherFile'})
    return early ? code ?? WebAssembly.compile(bytes) : bytes
  }
  const [js, wasm] = await Promise.all([get(url, MUJOCO_SHA.js), get(at, MUJOCO_SHA.wasm, true)])
  return [URL.createObjectURL(new Blob([js], {type: 'text/javascript'})), wasm]
}

/** Hands walks out to workers and collects what they return, in order. Without workers it does them here, in short turns, so the page stays alive. */
class Pool {
  constructor({url, wasm, mj, workers, workerUrl}) { Object.assign(this, {url, wasm, workerUrl}); this.local = new Runner(mj); this.want = workers; this.team = []; this.queue = []; this.closed = false; this.served = new Map(); this.key = 0 }

  async start() {
    const made = await Promise.allSettled(range(this.want).map(() => this.hire()))
    this.team = made.filter(m => m.status === 'fulfilled').map(m => m.value)
    this.why = made.find(m => m.status === 'rejected')?.reason
    if (this.closed) this.close()
  }
  async hire() {
    let w
    if (inNode) { const T = (await import('node:worker_threads')).Worker; w = new T(this.workerUrl); w.unref() } else w = new Worker(this.workerUrl, {type: 'module'})
    const me = {w, busy: new Map(), kits: new Set()}
    await new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error('a worker did not start')), 60000)
      timer.unref?.()
      const hear = m => {
        if (m.type === 'ready') { clearTimeout(timer); ok() } else if (m.type === 'broken') { clearTimeout(timer); w.terminate(); no(new Error(m.message)) } else this.done(me, m)
      }, fail = e => { clearTimeout(timer); no(new Error(e?.message || 'a worker could not start')); this.lose(me, e) }
      if (inNode) { w.on('message', hear); w.on('error', fail) } else { w.onmessage = e => hear(e.data); w.onerror = fail; w.onmessageerror = fail }
      w.postMessage({type: 'start', url: this.url, wasm: this.wasm})
    })
    return me
  }
  /** A worker died (out of memory, most likely): give its walks to the others. */
  lose(me) {
    if (!this.team.includes(me)) return
    this.team = this.team.filter(t => t !== me); this.queue.unshift(...me.busy.values()); me.busy.clear()
    if (this.team.length) this.feed(); else this.alone()
  }
  done(me, m) {
    const part = me.busy.get(m.key), {job} = part
    me.busy.delete(m.key)
    if (m.type === 'failed') job.no(new Error(m.message))
    else this.keep(part, m.outs)
    this.feed()
  }
  keep({job, at}, outs) { at.forEach((i, k) => { job.outs[i] = outs[k] }); job.left -= at.length; if (!job.left) job.ok(job.outs) }

  /** walks -> what each returned, same order. */
  run(id, kit, walks, signal) {
    stop(signal)
    if (!walks.length) return Promise.resolve([])
    return new Promise((ok, no) => {
      const quit = () => {                    // also what the workers have already: the next question must not wait for it
        this.queue = this.queue.filter(p => p.job !== job)
        for (const me of this.team) for (const [key, part] of me.busy) if (part.job === job) me.w.postMessage({type: 'drop', key})
        no(signal.reason ?? new DOMException('stopped', 'AbortError'))
      }
      const end = f => v => { signal?.removeEventListener('abort', quit); f(v) }
      const job = {id, kit, walks, outs: Array(walks.length), left: walks.length, ok: end(ok), no: end(no)}
      signal?.addEventListener('abort', quit, {once: true})
      // the long ones first and a few at a time, in the end one by one, so that nobody waits for a last straggler
      const cost = walks.map(w => -w.seconds * ({loose: 1.6, firm: 1.4, hard: 2, bumps: 3, practice: 3, fine: 8, play1: 8, play2: 8}[w.model] || 1)), at = order(cost)
      for (let i = 0, size; i < at.length; i += size) { size = clip(Math.floor((at.length - i) / (4 * Math.max(1, this.team.length))), 1, 8); this.queue.push({job, at: at.slice(i, i + size)}) }
      if (this.team.length) this.feed(); else this.alone()
    })
  }
  /** Several robots may learn at once: the one that has waited longest is next. */
  next() {
    let at = 0, old = Infinity
    const seen = new Set()
    this.queue.forEach(({job: {id}}, i) => { if (!seen.has(id)) { seen.add(id); const t = this.served.get(id) ?? -1; if (t < old) { old = t; at = i } } })
    const [part] = this.queue.splice(at, 1)
    this.served.set(part.job.id, ++this.key)
    return part
  }
  feed() {
    // two parts each: the second waits in the worker's mailbox, so it never idles between them. Not when little is left: a slow core would sit on it
    for (let deep = 1; deep <= 2; deep++) for (const me of this.team) {
      if (!this.queue.length || deep > 1 && this.queue.length < 2 * this.team.length) return
      if (me.busy.size >= deep) continue
      const part = this.next(), {id, kit, walks} = part.job, key = this.key
      if (!me.kits.has(id)) {
        if (me.kits.size >= KITS) me.kits.delete(me.kits.values().next().value)      // the worker forgets the same one
        me.kits.add(id); me.w.postMessage({type: 'kit', id, kit})
      }
      me.busy.set(key, part)
      me.w.postMessage({type: 'walks', key, id, walks: part.at.map(i => walks[i])})
    }
  }
  async alone() {
    if (this.working) return
    this.working = true
    while (this.queue.length && !this.closed) {
      const t = performance.now()
      while (this.queue.length && performance.now() - t < 12) {
        const part = this.next()
        try { this.local.add(part.job.id, part.job.kit); this.keep(part, part.at.map(i => this.local.walk(part.job.id, part.job.walks[i]))) } catch (e) { part.job.no(e) }
      }
      await new Promise(ok => setTimeout(ok, 0))
    }
    this.working = false
  }
  close() { this.closed = true; for (const {w} of this.team) w.terminate(); this.team = []; for (const p of this.queue) p.job.no(new Error('the engine was closed')); this.queue = []; this.local.close() }
}

// ------------------------------------------------------------------ the engine

export function createEngine(o = {}) { return new Engine(o) }

const cores = () => clip((globalThis.navigator?.hardwareConcurrency || 4) - 1, 1, 12)

class Engine {
  constructor({mujocoUrl = MUJOCO_JS, workers = cores(), workerUrl = new URL('./worker.js', import.meta.url)}) {
    this.robots = new Map(); this.closed = false; this.jobs = 0; this.old = []
    // a robot must not be thrown away while something still works with it
    for (const k of ['train', 'practise', 'examine', 'steer', 'ride', 'finish', 'canStand', 'shortlist', 'compare', 'scene', 'limits', 'quickPower', 'sized']) this[k] = async (...a) => {
      this.jobs++
      try { return await Engine.prototype[k].apply(this, a) } finally { if (!--this.jobs) for (const r of this.old.splice(0)) r.delete() }
    }
    this.ready = (async () => {
      const [url, wasm] = await getMujoco(new URL(mujocoUrl, globalThis.location?.href ?? import.meta.url).href)
      this.mj = await loadMujoco(url, wasm)
      this.pool = new Pool({url, wasm, mj: this.mj, workers, workerUrl})
      await this.pool.start()
      this.workers = this.pool.team.length
      return this
    })()
    this.ready.catch(() => {})                // whoever awaits it gets the error; nobody else needs a warning
  }

  /** The compiled robot. The same JSON gives the same object. */
  async robot(source, maxLoad = HOT) {
    await this.ready
    const text = typeof source === 'string' ? source : JSON.stringify(source)
    let r = this.robots.get(text)
    if (!r) {
      let json
      try { json = JSON.parse(text) } catch (e) { throw new Problem(`not valid JSON: ${e.message}`) }
      r = new Robot(this.mj, json); r.id = this.count = (this.count || 0) + 1
      if (this.robots.size >= KITS) { const [k, old] = this.robots.entries().next().value; this.robots.delete(k); if (this.jobs) this.old.push(old); else old.delete() }
    } else this.robots.delete(text)           // back in line as the newest
    this.robots.set(text, r); r.maxLoad = maxLoad
    return r
  }

  close() { this.closed = true; this.ready.then(() => { this.pool.close(); for (const r of this.robots.values()) r.delete(); this.robots.clear() }, () => {}) }

  /** Run walks; metrics as objects. */
  async sim(r, walks, signal) { return (await this.pool.run(r.id, r.kit(), walks, signal)).map(a => unpack(a, r.feet.length, r.nu)) }

  /** Every gait in `n` worlds, half of them with loose gears. Returns [gait][world] metrics. extra(p, world): more for one walk. */
  async trial(r, gaits, seconds, n, rng, hard, {asDrawn = true, extra = () => ({}), ...more} = {}, signal) {
    const k = n >> 1, m = n - k, W1 = asDrawn ? [null, ...worlds(r, m - 1, rng, hard)] : worlds(r, m, rng, hard), W2 = worlds(r, k, rng, hard), walks = []
    gaits.forEach((gait, p) => {
      W1.forEach((world, i) => walks.push({gait, seconds, world, lat: i % 3, seed: rng.int(), ...more, ...extra(p, i)}))
      W2.forEach((world, i) => walks.push({model: 'loose', gait, seconds, world, lat: i % 3, seed: rng.int(), ...more, ...extra(p, m + i)}))
    })
    const M = await this.sim(r, walks, signal)
    return gaits.map((_, p) => M.slice(p * n, p * n + n))
  }

  /** Every gait in the same few worlds with everything wrong at once, like the exam's but drawn anew: loose gears, a round and stiff floor, soft or stiff
      servos, a crooked start, noise, delay, a nudge from any side at any moment, and in every other world a stop in between. `tight` worlds as drawn come
      first, then `flat` ones, then `bumpy` ones. much: 1 = as bad as the exam. Metrics as from `trial`, with `distance` per second of walking x seconds and
      `strength`, that of the servos in this world. extra(gait, world): a stick instead of walking and stopping. */
  async rough(r, gaits, seconds, flat_, bumpy, rng, {much = 1, tight = 0, extra} = {}, signal) {
    const steps = Math.round(seconds / CTRL_DT), E = EXAM, parts = []
    let first = 0
    for (const [model, n, k] of [['firm', tight, 0], ['hard', flat_, much], ['practice', bumpy, much]]) {
      if (!n) continue
      const N = range(n), draw = (a, b) => N.map(() => rng.uniform(a, b)), W = worlds(r, n, rng, k), stiff = k ? draw(8 - 3 * much, 8 + 2 * much).map(v => 8 / v) : N.map(() => 1), shift = N.map(() => new Float64Array(3 + r.nu))
      for (const s of shift) for (let j = 0; j < r.nu; j++) s[3 + j] = E.tilt * rng.normal() * k
      if (model === 'practice') { draw(-4, -1).forEach((v, i) => { shift[i][0] = v; shift[i][2] = E.bump }); draw(-1.5, 1.5).forEach((v, i) => { shift[i][1] = v }) }
      const begin = draw(.3, .75).map(v => v * steps), side = draw(0, 2 * PI), hit = E.nudge * k / 5
      const from = k ? draw(.25, .55).map(v => v * steps) : null, rest = (k ? draw(40, 80) : N).map((v, i) => !k || extra || i % 2 ? 0 : v)      // stand for 0.8 to 1.6 s, from a random moment of the step
      const late = shuffle(n, rng), at = first
      W.forEach((w, i) => { w.stiff = stiff[i] })
      const walks = gaits.flatMap((gait, p) => N.map(i => ({model, gait, seconds, world: W[i], shift: shift[i], lat: late[i] % E.delay, ...k && {noise: E.noise * k, seed: rng.int(), push: [begin[i], hit * Math.cos(side[i]), hit * Math.sin(side[i]), 5]},
        ...rest[i] && {rest: [from[i], from[i] + rest[i]]}, ...extra?.(p, at + i)})))
      parts.push({walks, n, W, rest}); first += n
    }
    const M = await this.sim(r, parts.flatMap(p => p.walks), signal), rows = gaits.map(() => [])
    let i = 0
    for (const {n, W, rest} of parts) for (const row of rows) for (let k = 0; k < n; k++) { const m = M[i++]; m.distance *= steps / (steps - rest[k]); m.strength = W[k].motor; row.push(m) }
    return rows
  }

  /** Every gait in the same new worlds, as bad as the exam's but not the exam's. One object per gait: the shares that kept walking, the hottest servo, and a
      rank. sturdy: nothing here says that the exam will go wrong. */
  async choose(r, gaits, rng, signal, flat_ = 40, bumpy = 24, seconds = 8) {
    const E = EXAM, [ideal, M] = await Promise.all([this.sim(r, gaits.map(gait => ({gait, seconds})), signal), this.rough(r, gaits, seconds, flat_, bumpy, rng, {}, signal)])
    return gaits.map((_, p) => {
      const I = ideal[p], v = I.distance / seconds, row = M[p], ok = row.map(m => +(!m.fell && m.distance > Math.max(.3 * v * seconds, .25 * r.height))), a = mean(ok.slice(0, flat_)), b = mean(ok.slice(flat_))
      const f = row.map(m => score(r, m, seconds)), good = mean(f) + min(f), level = row.slice(0, flat_)
      const hot = max(r.full.map((s, j) => Math.max(I.torque_rms[j], mean(level.map(m => m.torque_rms[j] * m.strength[j]))) / s))      // as the exam counts heat: see `hard`
      const pace = Math.min(v, median(level.map(m => m.distance)) / seconds) / Math.max(E.slow[0], E.slow[1] * Math.max(r.size, r.height)), warm = Math.max(E.warm, r.maxLoad + .03)      // who asks for a hot sprint with maxLoad gets one
      // sure of 90% in the exam needs a little more here; above that, the better walk wins. slides: just inside what `judge` puts up with
      const slides = Math.max(I.slip / Math.max(v, .02) - .3, 0) + Math.max(I.drag - .04, 0), rank = 10 * Math.min(a, .97) + 10 * Math.min(b, .97) - 100 * Math.max(0, hot - warm) - 20 * slides + 5 * Math.min(pace, 1) + good
      return {rank: round(rank, 3), sturdy: a >= .95 && b >= .95 && hot < warm && slides === 0 && pace > 1, flat: round(a, 3), bumps: round(b, 3), hottest: round(hot, 2), score: round(good, 3)}
    })
  }

  // ---------------------------------------------------------------- build

  async build(source) {
    const r = await this.robot(source), z = new Float64Array(1 + r.nu * W), notes = []
    z[0] = 1
    this.pool.local.add(r.id, r.kit())
    const M = unpack(this.pool.local.walk(r.id, {gait: z, seconds: 2}), r.feet.length, r.nu), load = Array.from(M.torque_rms, (t, j) => t / r.full[j]), k = argmax(load)
    const far = r.names.find((k, j) => !r.servos[k].bus && Math.max(Math.abs(r.lo[j]), Math.abs(r.hi[j]), Math.abs(r.home[7 + j])) > 91 * RAD), big = Math.max(r.size, r.height)
    if (far) notes.push(`${far} may turn more than 90 degrees from its middle. An ordinary PWM servo cannot: the sketch stops it there. Keep \`range\` within -90 to 90.`)
    if (big > 3) notes.push(`It is ${fixed(big, 1)} m large. Lengths are in meters: was one of them written in millimeters?`)
    if (Math.abs(r.leans) > .05 * r.size) notes.push(`Its weight sits ${fixed(Math.abs(r.leans) * 1000, 0)} mm off the middle. Is a part of the body missing on the other side?`)
    if (M.fell) notes.push('It cannot even stand: it tips over or folds in 2 s. Put the feet under and around the body.')
    if (!r.symmetric) notes.push('Not left-right symmetric, so the search is harder. Use "mirror": true for paired limbs if that was not on purpose.')
    if (r.feet.length < 2) notes.push('Fewer than two feet reach the ground as drawn. Check the lowest points of the legs.')
    if (scissors(r)) notes.push('All leg joints turn around the same sideways axis, so no foot can step sideways: such robots turn slowly or not at all. In our tests those with one joint per leg that turns the hip or moves the foot sideways all learned it.')
    if (load[k] > HOT) notes.push(`Just standing, ${r.names[k]} already holds ${percent(load[k])} of its stall torque. Stronger servo, shorter legs or less weight.`)
    notes.push(...stance(r))
    if (r.excludes.length) notes.push('Parts that overlap as drawn (fine at a joint): ' + r.excludes.slice(0, 6).map(p => p.join('+')).join(', '))
    return {name: r.name, about: r.about, joints: r.nu, names: r.names, servos: servoList(r), tested: r.tested, mass: r.mass, servo_mass: sum(r.names.map(n => +r.servos[n].mass)), height: r.height, size: r.size,
      feet: r.feet.map(({b, p}) => ({b, name: footLabel(r.bodies[b]), at: p})), symmetric: r.symmetric, bent: r.bent, eased: r.eased, overlaps: r.excludes, stands: !M.fell,
      standing_load: Object.fromEntries(r.names.map((n, j) => [n, load[j]])), effort: effort(r), imu: r.feet.length < 4, notes, weights: weights(r),
      ...look(r), bodies: r.P0, live: liveOf(r, open(z))}
  }

  // ---------------------------------------------------------------- learn

  /** Search in three rounds: many ideas briefly in the ideal world, the best three longer with faults, then the last two with every fault of the exam,
      somewhat worse than there. Which of them wins is settled in worlds that none of them has seen. */
  async train(source, {budget, seed = 0, imu, start, maxLoad, signal, onProgress, fMax = 3} = {}) {
    const r = await this.robot(source, maxLoad), feedback = imu ?? r.feet.length < 4, rng = new Rng(seed), t0 = now(), hist = []
    budget ||= effort(r)
    let evals = 0, isl = seeds(r, feedback, fMax).map(s => ({label: s.label, lay: s.lay, es: new CMA(s.x, s.lay instanceof FootLayout ? .35 : .25, 16, rng)}))
    if (!isl.length) throw new Problem('no feet on the floor and no spine to ripple: nothing to walk with')
    if (start) {
      const lay = new Layout(r, start.mode, feedback)
      isl = [{label: 'previous gait', lay, es: new CMA(lay.encode(flat(start), fMax), .12, 24, rng)}, ...isl.slice(0, 4)]
    }
    const step = async (round_, group, seconds, much, tight, flat_, bumpy, heat) => {
      const Xs = group.map(g => g.es.ask()), gaits = group.flatMap((g, i) => Xs[i].map(x => g.lay.expand(x, fMax)))
      const M = much ? await this.rough(r, gaits, seconds, flat_, bumpy, rng, {much, tight}, signal) : (await this.sim(r, gaits.map(gait => ({gait, seconds})), signal)).map(m => [m])
      const f = M.map(row => {
        const s = row.map(m => score(r, m, seconds, heat) - (much && m.fell ? FALL : 0)), v = .6 * mean(s) + .4 * min(s)
        // heat once more as the exam counts it, over all worlds: only a gait that is too hot pays
        return much ? v - WARM * Math.max(0, max(r.full.map((S, j) => mean(row.map(m => m.torque_rms[j] * m.strength[j])) / S)) - r.maxLoad) : v
      })
      Xs.flat().forEach((x, i) => { f[i] -= .002 * dot(x.subarray(0, -1), x.subarray(0, -1)) })
      evals += gaits.length * M[0].length
      let i = 0
      group.forEach((g, k) => {
        const part = f.slice(i, i += Xs[k].length), top = max(part)
        g.es.tell(Xs[k], part)
        g.f = .7 * (g.f ?? top) + .3 * top
      })
      hist.push([round(now() - t0, 2), max(group.map(g => g.f))])
      if (onProgress) {
        const o = range(f.length).sort((a, b) => f[b] - f[a]), lead = o.slice(0, 4), rest = o.slice(4), n = Math.min(8, rest.length)
        for (let j = 0; j < n; j++) lead.push(rest[Math.floor((j + .5) * rest.length / n)])
        onProgress({phase: 'train', round: round_, ideas: best3([...group].sort((a, b) => b.f - a.f)), walks: evals, budget, best: hist.at(-1)[1], bestGait: open(gaits[o[0]]),
          sample: lead.map(j => ({gait: open(gaits[j]), score: f[j], fell: M[j][0].fell, distance: M[j][0].distance, seconds: M[j][0].seconds})), history: hist, seconds: now() - t0})
      }
    }
    // counted in walks, not seconds, so a slow computer takes longer but finds the same gait
    const until = async (share, ...how) => { do await step(...how); while (evals < share * budget) }
    const legs2 = r.feet.length < 4           // two legs often fall late: watch them for longer
    await until(legs2 ? .2 : .25, 1, isl, legs2 ? 6 : 3, 0, 1, 0, 0, .3)
    for (const [k, [share, keep, much, seconds, ...n]] of ROUNDS[legs2 ? 'two' : 'more'].entries()) {
      isl = isl.sort((a, b) => b.f - a.f).slice(0, keep).map(({label, lay, es}) => {
        es.sigma = Math.max(es.sigma, .12)
        if (!k || !(lay instanceof FootLayout)) return {label, lay, es}
        const joints = new Layout(r, lay.mode, feedback)      // from feet to single joints: same gait, more freedom
        return {label, lay: joints, es: new CMA(joints.encode(lay.expand(es.x, fMax), fMax), .06, 20, rng)}
      })
      await until(share, k + 2, isl, seconds, much, ...n, 1)
    }
    // the search mean and the best sample of every finalist
    const cand = isl.flatMap(g => [g.es.x, g.es.best[1]].map(x => [g, g.lay.expand(x, fMax)])), found = await this.choose(r, cand.map(c => c[1]), new Rng(seed * 1000003 + 1), signal)
    const w = argmax(found.map(c => c.rank)), [g, best] = cand[w]
    return {...open(best), score: found[w].score, mode: g.lay.mode, idea: g.label, evals, seconds: round(now() - t0, 1), history: hist, chosen: found[w]}
  }

  /** Learn, then take the exam once. Whether to try again is decided on the selection worlds of `choose`: the exam's own worlds are drawn only at the end,
      so no gait can be picked because it was lucky there. A gait that is not sturdy gets up to two more tries, the last one twice as long; the sturdiest wins. */
  async practise(source, o = {}) {
    const r = await this.robot(source, o.maxLoad), n = o.budget || effort(r)
    let best = null, seconds = 0, evals = 0, attempt = 0
    const tell = o.onProgress && (p => o.onProgress({...p, attempt}))
    while (attempt < (o.once ? 1 : 3)) {
      const gait = await this.train(source, {...o, budget: attempt === 2 ? 2 * n : n, seed: (o.seed || 0) + 1000 * attempt++, onProgress: tell})
      seconds += gait.seconds; evals += gait.evals
      if (!best || gait.chosen.rank > best.chosen.rank) best = gait
      if (gait.chosen.sturdy) break
    }
    best = {...best, seconds: round(seconds, 1), evals}      // all tries together: that is how long it took
    return {gait: best, result: await this.exam(source, best, {spare: false, ...o, seed: undefined, onProgress: tell})}
  }

  // ---------------------------------------------------------------- is it any good

  /** The exam: EXAM.md has the reason for every number. Everything here uses worlds and physics settings the search never saw.
      spare: also weak copies of the servos, and how much more it can carry; that and `shove` cost about as much as the rest. */
  async exam(source, gait, o = {}) { return (await this.examine(source, gait, o)).result }

  /** exam, and how far it went in every changed world: {result, distances, up}. */
  async examine(source, gait, {worlds: n = EXAM.worlds, seed = 12345, shove = true, spare = true, maxLoad, signal, onProgress} = {}) {
    const r = await this.robot(source, maxLoad), E = EXAM, rng = new Rng(seed), g = flat(gait), named = a => Object.fromEntries(r.names.map((k, j) => [k, a[j]])), feels = gait.fb.some(b => b.some(v => v))
    let done = 0
    const all = 5 + shove + 2 * spare + feels, tell = part => onProgress?.({phase: 'exam', part, done: ++done / all}), walk = (what, part) => what.then(v => { tell(part); return v })
    // all random numbers are drawn here, in Python's order; then everything runs at once, so that no worker waits
    const many = this.hard(r, g, n, rng), stopgo = this.stopAndGo(r, gait, rng), bumps = this.hard(r, g, E.few, rng, {model: 'bumps'}), stand = this.stand(r, rng)
    const [[M, F, ...loose], H, S, B, st] = await Promise.all([
      walk(this.sim(r, [{gait: g, seconds: 10, trace: 8}, {gait: g, seconds: 10, model: 'fine'}, ...['play1', 'play2'].flatMap(model => [0, 1, 2].map(lat => ({gait: g, seconds: 10, model, lat})))], signal), 'a perfect world'),
      walk(many(signal), 'changed worlds'), walk(stopgo(signal), 'stop and go'), walk(bumps(signal), 'bumps'), walk(stand(signal), 'standing and getting up')])
    const speed = M.distance / 10, ok = H.map(walked(r, speed)), count = a => a.filter(Boolean).length
    const out = {distance_10s: M.distance, speed, fell: M.fell, drift: M.side, heading_off: round(M.yaw / RAD, 1), foot_on_ground: Array.from(M.down, v => round(v, 2)), trunk_drags: M.drag, slip: M.slip, power_w: M.power}
    out.peak_torque = named(Array.from(M.torque_max, v => round(v, 3))); out.fine_physics = {distance: F.distance, fell: F.fell}; out.sinks_in = sinksIn(r, M.path)
    out.disturbed = {worlds: n, walked: count(ok), calm: count(H.map(m => m.calm)), fell: count(H.map(m => m.fell)), median_distance: median(H.map(m => m.distance)), worst_distance: min(H.map(m => m.distance))}
    out.heading = headings(H.filter((_, i) => ok[i]).map(m => m.yaw))
    out.load = named(r.full.map((s, j) => round(Math.max(M.torque_rms[j] / s, mean(H.map(m => m.load[j]))), 2)))
    const rated = r.names.map(k => r.servos[k].rated).filter(Boolean)
    out.rated = rated.length ? min(rated) : null      // what the maker allows for long, where he says it
    out.stop = S(speed); out.bumps = {height: E.bump, worlds: E.few, walked: count(B.map(walked(r, speed)))}; out.stand = st; out.play = {}
    for (const i of [0, 1]) { const P = loose.slice(3 * i, 3 * i + 3); out.play[String(r.play * (i + 1))] = P.some(m => m.fell) ? 0 : median(P.map(m => m.distance)) / 10 }
    if (shove) {                              // one shove at increasing strength: from 8 sides, each at 4 moments of the step
      out.shove = 0
      for (const v of SHOVES) {
        const P = await this.sim(r, range(32).map(k => ({gait: g, seconds: 6, push: [125 + 7 * (k >> 3), v * Math.cos(k * PI / 4), v * Math.sin(k * PI / 4)]})), signal)
        if (P.filter(m => m.fell).length > 3.2) break
        out.shove = v
      }
      tell('shoves')
    }
    if (spare) {
      out.copies = await this.weakCopies(r, g, speed, rng, max(Object.values(out.load)), signal); tell('weak copies of the servos')
      Object.assign(out, out.fell ? {spare_kg: 0, spare_kg_more: false, spare_check: null} : await this.spareWeight(r, g, speed, signal)); tell('extra weight')
    }
    out.power = powerPlan(r, M.amps, Math.max(M.amps_max, median(H.map(m => m.amps_max)))); out.weights = weights(r)
    if (feels) {
      out.walked_without_sensor = count((await this.hard(r, flat({...gait, fb: gait.fb.map(b => b.map(() => 0))}), n, rng)(signal)).map(walked(r, speed))); tell('without the sensor')
    }
    Object.assign(out, {mass: r.mass, height: r.height, length: Math.max(r.size, r.height), joints: r.nu, servos: servoList(r), seconds_to_learn: gait.seconds, walks_tried: gait.evals})
    Object.assign(out, judge(r, out))
    if (spare) out.must_lift = mustLift(r, out)
    return {result: out, distances: H.map(m => m.distance), up: H.map(m => !m.fell)}
  }

  /** n worlds with everything wrong at once: friction, weight, weak motors, soft or stiff servos, delay, loose gears, a nudge, noise, a crooked start.
      Draws the random numbers now and returns the function that runs the walks, or only those from..to of them. */
  hard(r, g, n, rng, {strength = EXAM.strength, given = null, stick = null, seconds = EXAM.seconds, model = 'hard', D = null, path = false} = {}) {
    const E = EXAM, shift = range(n).map(() => new Float64Array(3 + r.nu)), tick = t => Math.floor(t / CTRL_DT), lasts = rint(E.nudge_lasts / CTRL_DT)
    for (const s of shift) for (let j = 0; j < r.nu; j++) s[3 + j] = E.tilt * rng.normal()
    if (model === 'bumps') { for (const s of shift) s[0] = rng.uniform(-4, -2); for (const s of shift) { s[1] = rng.uniform(-1, 1); s[2] = E.bump } }
    const first = tick(E.nudge_time[0]), begin = shift.map(() => first + Math.floor(rng.uniform() * (tick(E.nudge_time[1]) - first))), a = shift.map(() => rng.uniform(0, 2 * PI))
    const W = given || worlds(r, n, rng, 1, strength), stiff = shift.map(() => 8 / rng.uniform(...E.stiff)), seeds_ = shift.map(() => rng.int())
    const walks = shift.map((s, i) => ({model, gait: g, seconds, shift: s, world: {...W[i], stiff: stiff[i]}, lat: i % E.delay, noise: E.noise, seed: seeds_[i],
      push: [begin[i], E.nudge / lasts * Math.cos(a[i]), E.nudge / lasts * Math.sin(a[i]), lasts], ...stick && {stick: stick[i], hold: 1, D: D || new Float64Array(3 * NW * r.nu)}, ...path && {path}}))
    return async (signal, from = 0, to = n) => (await this.sim(r, walks.slice(from, to), signal)).map((m, i) => {
      // `own`: share of what this very servo can do. `load`: share of what the label says. A servo that is weak because it is warm or the battery
      // is low needs the same current for the same torque, so the label counts for heat; a bad copy needs more, so there its own share counts.
      m.own = Array.from(m.torque_rms, (t, j) => t / r.full[j]); m.load = m.own.map((v, j) => v * W[from + i].motor[j])
      m.calm = m.seconds >= begin[from + i] * CTRL_DT - 1e-6
      return m
    })
  }

  /** Walk, stand, walk on, and if it can steer: left, stand, right. The least anybody will do with it. Run it, then give it the ideal speed. */
  stopAndGo(r, gait, rng) {
    const n = EXAM.few, still = [0, 0, 0, 0], d = steers(gait), turns = !!d?.turn, plan = [[AHEAD, 4], [still, 2.5], [AHEAD, 4], ...turns ? [[[0, 0, 1, 1], 2.5], [still, 1], [[0, 0, -1, 1], 2.5]] : []]
    const late = range(n).map(() => Math.floor(rng.uniform() * 50)), ends = []
    for (const [, t] of plan) ends.push((ends.at(-1) || 0) + Math.floor(t / CTRL_DT))
    const steps = ends.at(-1) + 50, part = k => ends.filter(e => e <= k).length
    const stick = late.map(l => Float64Array.from(range(steps).flatMap(k => plan[Math.min(part(k - l), plan.length - 1)][0])))
    const run = this.hard(r, flat(gait), n, rng, {stick, seconds: steps * CTRL_DT, path: true, D: d && Float64Array.from(d.waves.flat(2))})
    return async signal => {
      const M = await run(signal), up = range(n).filter(i => !M[i].fell), at = (i, e, back = 0) => M[i].path.subarray(5 * (e + late[i] - back - 1)), when = M.map((m, i) => m.fell ? part(m.seconds / CTRL_DT - late[i] + 1e-6) : -1)
      const creep = up.map(i => { const a = at(i, ends[1]), b = at(i, ends[1], 50); return Math.hypot(a[0] - b[0], a[1] - b[1]) })      // m/s, in the last second of standing
      const spin = k => median(up.map(i => (at(i, ends[k])[3] - at(i, ends[k], 100)[3]) / RAD / 2)), fell = f => when.filter(f).length
      return speed => ({worlds: n, upright: up.length, again: up.filter(i => at(i, ends[2])[0] - at(i, ends[1])[0] > .3 * speed * 3).length, creep: up.length ? median(creep) : 0,      // it may take a second to get going
        turn_rate: !turns ? null : up.length ? Math.min(spin(3), -spin(5)) : 0, fell_when: {walking: fell(k => k === 0), stopping: fell(k => k === 1), starting: fell(k => k === 2), turning: fell(k => k > 2)}})
    }
  }

  /** Move the joints as U says (one row per step) on every floor, at full and at reduced strength, n worlds each. strength: instead of that one world per floor,
      the robot as drawn with servos at this share of their strength; then the answer is only whether it did it on one of them. shares: other strengths than full and reduced; small: of
      smaller servos, see `enter`. */
  script(r, U, floors, rise, rng, n, strength = 0, {shares = [1, EXAM.weak], small = false} = {}) {
    const E = EXAM, {model: m, data: d} = r, q = r.home.slice(), nu = r.nu, shift = new Float64Array(3 + nu)
    let tall = null
    for (const x of [U.at(-1), U[0]]) {       // how high it should end, and where it starts
      q.set(x, 7); r.pose(q)
      q[2] += .001 - min(r.solid.map(g => lowest(m, d, g))); tall ??= q[2] + r.lift
    }
    r.pose(r.home)
    shift[2] = q[2] - r.home[2]
    for (let j = 0; j < nu; j++) shift[3 + j] = U[0][j] - r.home[7 + j]
    const copies = () => strength ? [{motor: new Float64Array(nu).fill(strength)}] : shares.flatMap(s => worlds(r, n, rng, 1, [s, s]).map(w => small ? {...w, small: s} : w))
    const flatU = new Float64Array(U.length * nu), walks = floors.flatMap(mu => copies().map(w => ({model: 'hard', script: flatU, seconds: U.length * CTRL_DT, shift, world: {...w, friction: mu}, path: true, low: -1})))
    U.forEach((x, k) => flatU.set(x, k * nu))
    if (!rise) for (const {world} of walks) world.motor = world.motor.map((v, j) => v * r.firm[j])      // it holds still
    return async signal => {
      const M = await this.sim(r, walks, signal), good = m => !m.fell && m.path.at(-3) >= (rise ? E.risen : E.held) * tall && m.path.at(-1) > E.level, cell = (f, s) => M.slice((shares.length * f + s) * n, (shares.length * f + s + 1) * n)
      if (strength) return M.some(good)
      const loads = shares.map((_, s) => r.full.map((S, j) => max(floors.map((_, f) => mean(cell(f, s).map(m => m.torque_rms[j])) * (rise ? 1 : r.firm[j]) / S))))      // of what such a servo can do
      return {ok: floors.map((_, f) => shares.map((_, s) => mean(cell(f, s).map(m => +good(m))))), load: loads[0], loads, low: (q[2] + r.lift) / tall}
    }
  }

  /** Does it hold its standing pose, also where the floor does not help? */
  hold(r, rng, n = EXAM.stand_worlds) {
    const run = this.script(r, Array(200).fill(r.home.slice(7)), [EXAM.no_grip, EXAM.grip], false, rng, n)
    return async signal => {
      const {ok, load} = await run(signal)
      return {held_no_grip: ok[0][0], held_grip: ok[1][0], held_no_grip_weak: ok[0][1], held_grip_weak: ok[1][1], load: Object.fromEntries(r.names.map((k, j) => [k, round(load[j], 2)])), rise: null}
    }
  }

  /** hold, and: does it get up by itself? */
  stand(r, rng) {
    const E = EXAM, hold = this.hold(r, rng)
    if (r.feet.length < 4) return hold
    const {U, lies} = wayUp(r), rise = this.script(r, U, [E.slippery, E.grippy], true, rng, E.stand_worlds)
    return async signal => {
      const [out, {ok, low}] = await Promise.all([hold(signal), rise(signal)])
      return {...out, rise: {from_floor: lies, from_height: round(low, 2), slippery: ok[0][0], grippy: ok[1][0], slippery_weak: ok[0][1], grippy_weak: ok[1][1]}}
    }
  }

  /** Does it get up by itself? One world per floor, with a tenth to spare: the exam wants nine of ten changed copies to get up. false only if it fails on both
      floors, because who says "it cannot" must be sure. null on two or three feet: somebody sets it up anyway. strength: the share that a weak supply leaves the servos. */
  async getsUp(r, strength, signal) { return r.feet.length < 4 ? null : this.script(r, wayUp(r).U, [EXAM.slippery, EXAM.grippy], true, null, 0, .9 * strength)(signal) }

  /** The same robot with servos that give half of what their label says, and how weak they may be on the bench: works_down_to, a share of what the exam counts. Such a servo goes through
      the worlds of the exam as the one of the label does: cold it lifts the share k, warm less. It must walk in 90% of them, stand, and stay below half of its own stall torque. load: of the
      hottest servo with full strength. */
  async weakCopies(r, g, speed, rng, load, signal) {
    const E = EXAM, n = E.ladder_worlds, L = E.ladder, warm = .9 * E.hot, good = walked(r, speed), hottest = (M, what) => max(r.stall.map((_, j) => mean(M.map(m => m[what][j])))), few = this.hard(r, g, E.few, rng, {strength: E.copies})
    const ladder = this.hard(r, g, n * L.length, rng, {given: L.flatMap(k => worlds(r, n, rng, 1, [E.strength[0] * k, k]).map(w => ({...w, small: k})))})
    const stands = this.script(r, Array(200).fill(r.home.slice(7)), [E.no_grip, E.grip], false, new Rng(95), E.stand_worlds >> 1, 0, {shares: L, small: true})
    const [M, {ok, loads}] = await Promise.all([few(signal), stands(signal)])
    const rungs = await this.climb(ladder, n, L.length, (M, i) => M.filter(good).length >= E.clean * n && Math.max(load, hottest(M, 'load')) / L[i] <= warm && Math.min(ok[0][i], ok[1][i]) >= E.half && max(loads[i]) <= warm, signal)
    return {worlds: E.few, walked: M.filter(good).length, hottest: round(hottest(M, 'own'), 2), works_down_to: rungs ? L[rungs - 1] : null}
  }

  /** How many steps of n worlds each are fine, before the first that is not? Later ones need not be tried, so it goes two by two. */
  async climb(run, n, steps, fine, signal) {
    for (let i = 0; i < steps; i += 2) {
      const M = await run(signal, i * n, Math.min(i + 2, steps) * n)
      for (let k = 0; k * n < M.length; k++) if (!fine(M.slice(k * n, k * n + n), i + k)) return i + k
    }
    return steps
  }

  /** How much can be strapped on top of its trunk before it gives up? Every step in worlds with all faults, and the answer once more in new ones. */
  async spareWeight(r, g, speed, signal) {
    const E = EXAM, rng = new Rng(99), {model: m, data: d} = r
    r.pose(r.home)
    const top = max(range(m.ngeom).filter(k => m.geom_bodyid[k] === 1).map(k => 2 * d.geom_xpos[3 * k + 2] - lowest(m, d, k))), at = r.toLocal(1, [d.xipos[3], d.xipos[4], top + .02])
    const loaded = (shares, n) => this.hard(r, g, n * shares.length, rng, {given: shares.flatMap(k => worlds(r, n, rng).map(w => ({...w, load: {kg: k * r.mass, at}})))}), good = walked(r, speed)
    const fine = M => median(M.map(m => m.distance)) >= .5 * speed * E.seconds && max(r.stall.map((_, j) => mean(M.map(m => m.load[j])))) <= Math.max(E.warm, r.maxLoad + .03)
    const n = E.load_worlds
    let i = await this.climb(loaded(E.loads, n), n, E.loads.length, M => M.filter(good).length >= n - 1 && fine(M), signal), check = {walked: 0, worlds: 0}
    while (i) {
      const M = await loaded([E.loads[i - 1]], E.load_check)(signal)
      check = {walked: M.filter(good).length, worlds: E.load_check}
      if (check.walked >= E.clean * check.worlds && fine(M)) break
      i--
    }
    return {spare_kg: (i ? E.loads[i - 1] : 0) * r.mass, spare_kg_more: i === E.loads.length, spare_check: check}
  }

  /** The exam's own test of standing, in fewer worlds: `worlds` for each of four cases (little and good grip, full strength and 70%). See the top. */
  async canStand(source, {servo: sv, worlds: n = 4, seed = 5, signal} = {}) {
    const r = await this.robot(sv ? withServo(source, sv) : source), {load, rise, ...held} = await this.hold(r, new Rng(seed), n)(signal), {bad, warn} = standing({load, ...held}, r.nu), k = argmax(r.names.map(j => load[j]))
    return {stands: !bad.length, level: bad.length ? 'no' : warn.length ? 'problem' : 'ok', says: [...bad, ...warn], load: load[r.names[k]], joint: r.names[k], loads: load, ...held, mass: r.mass, servos: servoList(r)}
  }

  /** The exam's test of standing in one world, without its random weights: this total weight, servos at this strength, a floor without grip or one with grip.
      Did it hold, and the average torque of every servo as a share of what it has left. A low trunk that lies on the floor does not count: then the floor
      carries it, whatever it weighs. low: stop when the trunk is below this share of its height. */
  async holds(r, total, strength, friction, signal, low = -1) {
    stop(signal)                              // the robot may be gone by now
    const E = EXAM, {held} = r.scaled(), key = [total, strength, friction].join(' '), had = held.get(key), {home, more, at} = r.scaled(total, strength), shift = new Float64Array(3 + r.nu)
    if (had && (had.ok || had.low <= low)) return had      // nobody has to see the same run twice
    shift[2] = home[2] - r.home[2]
    for (let j = 0; j < r.nu; j++) shift[3 + j] = home[7 + j] - r.home[7 + j]
    const [m] = await this.sim(r, [{model: 'hard', script: home.slice(7), seconds: 4, shift, world: {friction, motor: Float64Array.from(r.firm, f => f * strength), trunk: {more, at}}, path: true, low}], signal)
    held.set(key, {ok: !m.fell && m.path.at(-3) >= E.held * (home[2] + r.lift) && m.path.at(-1) > E.level && m.drag < .5, load: r.full.map((f, j) => m.torque_rms[j] * r.firm[j] / f), low})
    return held.get(key)
  }
  /** On both floors: it must hold on each, and the larger load counts. */
  async holdsBoth(r, total, strength, signal) {
    const [a, b] = await Promise.all([EXAM.no_grip, EXAM.grip].map(mu => this.holds(r, total, strength, mu, signal)))
    return {ok: a.ok && b.ok, load: a.load.map((v, j) => Math.max(v, b.load[j]))}
  }

  /** [heaviest total weight that holds, heaviest that is worth a race] at this strength, kg; null if even the bare servos and legs are too much. near:
      weights to look at first; guess: where the race probably ends; most: so many runs at once. Each round adds a few weights where the answer still lies
      between two that are far apart. Python tries all of them on both floors. Here the runs that cannot change the answer are left out: what is heavier than
      one that sinks, what is lighter than one that is cool, and the floor with grip for all but the heaviest that held without. */
  async limit(r, strength, near, signal, guess = 0, most = Math.max(1, this.workers)) {
    const L = LIMITS, {bare} = r.scaled(), floors = [EXAM.no_grip, EXAM.grip], seen = new Map(), sorted = a => [...a].sort((a, b) => a - b), load = x => Math.max(...seen.get(x).map(q => q ? q.load : 0))
    const fresh = a => sorted(new Set(a.map(x => round(Math.max(x, bare + 1e-4), 6)))).filter(x => !seen.has(x)), between = (a, b, n) => range(n).map(i => a * (b / a) ** ((i + 1) / (n + 1)))
    let todo = fresh(near), at, sinks, cool, up, over
    if (!todo.length) { todo = fresh(range(9).map(k => bare * L.step ** k)); guess = todo.findLast(x => 1.15 * r.scaled(x, strength).share <= L.border) ?? 0 }      // in the simulation the load is about 15% more than on paper
    const sort = () => {                      // what is known by now. cool: the heaviest that is; over: the next one
      at = sorted(seen.keys()); sinks = at.find(x => seen.get(x).some(q => q && !q.ok)); up = at.filter(x => sinks === undefined || x < sinks)
      cool = up.findLast(x => seen.get(x)[0] && seen.get(x)[1] && load(x) <= L.border); over = cool && at.find(x => x > cool)
    }
    /** Runs what is still missing, the most telling first. all: also both floors for `over`. */
    const look = async all => {
      const flying = new Map()
      const next = () => {
        sort()
        const open = up.filter(x => !(x <= cool)), low = open.filter(x => x <= guess * 1.00001), top = open.findLast(x => seen.get(x)[0]?.ok), missing = (x, f) => !seen.get(x)[f] && !flying.has(x + ' ' + f)
        const want = x => [0, 1].filter(f => missing(x, f) && (!f || (seen.get(x)[0] ? load(x) <= L.border : low.includes(x)) || all && x === over)).map(f => [x, f])
        const jobs = [...low.slice(-1), ...open.filter(x => !low.includes(x))].flatMap(want)
        if (top && missing(top, 1) && !open.some(x => x > top && seen.get(x)[1])) jobs.push([top, 1])
        return jobs[0] || low.slice(0, -1).reverse().flatMap(want)[0]
      }
      for (;;) {
        for (let job; flying.size < most && (job = next());) {
          const [x, f] = job, key = x + ' ' + f
          flying.set(key, this.holds(r, x, strength, floors[f], signal, .6).then(q => { seen.get(x)[f] = {ok: q.ok, load: max(q.load)}; flying.delete(key) }))
        }
        if (!flying.size) return
        await Promise.race(flying.values())
      }
    }
    for (let i = 0;;) {
      for (const x of todo) seen.set(x, [])
      await look(!todo.length); sort()
      const next = []
      if (!up.length) {                       // too heavy: look below, down to the bare servos and legs
        if (at[0] <= bare + 2e-4) return [null, null]
        next.push(bare, ...between(bare, at[0], 3))
      } else if (sinks === undefined) next.push(...[1, 2, 3].map(k => at.at(-1) * L.step ** k))
      else if (sinks / up.at(-1) > L.fine) next.push(...between(up.at(-1), sinks, 3))
      if (up.length && !cool && up[0] > bare + 2e-4) next.push(bare, ...between(bare, up[0], 2))
      else if (over !== undefined && over / cool > L.load_fine) next.push(...between(cool, over, 2))
      todo = ++i < L.rounds ? fresh(next) : []
      const last = over !== undefined && over !== sinks ? seen.get(over) : null
      if (!todo.length && !(last && !last[1])) break
      guess = last ? cool + (over - cool) * (L.border - load(cool)) / (load(over) - load(cool)) : cool ? cool * L.border / load(cool) : up.length ? up[0] * L.border / load(up[0]) : 0
    }
    if (!cool) return [up.length ? up.at(-1) : null, null]
    if (over === undefined || over === sinks) return [up.at(-1), cool]      // it sinks before the load gets too high
    return [up.at(-1), cool + (over - cool) * (L.border - load(cool)) / (load(over) - load(cool))]
  }

  /** How heavy may this robot be on these servos? Only its standing is simulated, nothing learns. It never says that a robot walks. See the top. */
  async limits(source, {servo: sv, legs, strength = 1, signal, onProgress} = {}) {
    this.asked?.abort(new DOMException('a newer question came', 'AbortError'))
    const me = this.asked = new AbortController(), quit = () => me.abort(signal.reason)
    stop(signal)
    signal?.addEventListener('abort', quit, {once: true})
    try {
      if (typeof source === 'string') { try { source = JSON.parse(source) } catch (e) { throw new Problem(`not valid JSON: ${e.message}`) } }
      if (sv) source = withServo(source, sv)
      const r = await this.robot(source), L = LIMITS, kg = x => x === null ? null : round(x, 3)
      stop(me.signal)
      if (r.feet.length < 2) throw new Problem('fewer than two feet reach the floor, so there is nothing that could carry it')
      const own = legLength(source), {bare} = r.scaled(), count = n => r.names.filter(k => r.servos[k].name === n).length, s = r.names.map(n => r.servos[n]).reduce((a, b) => count(b.name) > count(a.name) ? b : a)
      const near = (a, b, x) => [a, b].filter(Boolean).flatMap(v => [.85, 1, 1.18].map(y => v * x * y)), few = Math.ceil(this.workers / 3) || 1      // several searches at once: a few runs each
      const full = strength === 1, find = s => this.limit(r, s, [], me.signal, 0, Math.ceil(this.workers / (full ? 1 : 2)) || 1)
      const [it, [holds, race], weak] = await Promise.all([this.holdsBoth(r, r.mass, strength, me.signal), find(1), full ? null : find(strength)])
      const gets_up = r.feet.length < 4 ? null : it.ok && await this.getsUp(r, strength, me.signal)
      const [h, q] = weak || [holds, race], k = argmax(it.load.map(v => round(v, 4))), out = {servo: s.name, basis: s.basis || 'yours', mass: kg(r.mass), leg: round(own, 4), level: !it.ok || h === null ? 'sinks' : q !== null && r.mass <= q ? 'race' : 'doubtful',
        load: round(it.load[k], 3), joint: r.names[k], gets_up, says: [], max_kg: {holds: kg(holds), race: kg(race)}, copies: [{strength: 1, holds: kg(holds), race: kg(race)}], chart: []}
      out.posts = posts(out)
      out.says = limitsSay(r, {...out, max_kg: {holds: kg(h), race: kg(q)}}, bare, strength)
      const want = [...legs || L.legs.map(x => own * x)].sort((a, b) => a - b), here = {leg: round(own, 4), holds: kg(holds), race: kg(race), bare: kg(bare)}, mine = !legs || want.some(x => Math.abs(x / own - 1) <= .001)
      const sides = [want.filter(x => x > own * 1.001), want.filter(x => x < own * .999).reverse()], all = 1 + L.copies.length - 1 + sides[0].length + sides[1].length
      let done = 0
      const tell = part => onProgress?.({phase: 'limits', part, done: ++done / all, result: structuredClone(out)})
      tell('robot')
      if (mine) out.chart.push(here)
      // copies, longer and shorter legs do not need each other. Outwards from this robot: the neighbor tells where to look
      const weaker = L.copies.slice(1).map(async strength => {
        const [a, b] = holds === null ? [null, null] : await this.limit(r, strength, near(holds, race, strength), me.signal, race * strength, few)
        out.copies.push({strength, holds: kg(a), race: kg(b)}); out.copies.sort((x, y) => y.strength - x.strength); tell('copies')
      })
      if (!full) await Promise.all(weaker)      // what a weak supply does to it while it walks can be read from the weak copies: they are wanted first
      const outwards = sides.map(async side => {
        let last = own, h = holds, q = race
        for (const x of side) {
          const other = new Robot(this.mj, longerLegs(source, x / own))      // only for this point: not kept, or a dragged slider would fill the memory
          other.id = this.count = (this.count || 0) + 1
          let a, b, light
          try { [a, b] = await this.limit(other, 1, near(h, q, last / x), me.signal, q * last / x, few); light = other.scaled().bare } finally { other.delete() }
          // the pose changes in steps, so a longer leg can come out a little stronger than a shorter one. Never promise that
          const pick = (new_, old) => x > own ? (new_ === null || old === null ? null : Math.min(new_, old)) : Math.max(new_ || 0, old || 0) || null
          h = pick(a, h); q = pick(b, q); last = x
          out.chart.push({leg: round(x, 4), holds: kg(h), race: kg(q), bare: kg(light)}); out.chart.sort((a, b) => a.leg - b.leg); tell('chart')
        }
      })
      await Promise.all([...weaker, ...outwards])
      return out
    } catch (e) { me.abort(e); throw e } finally { signal?.removeEventListener('abort', quit); if (this.asked === me) this.asked = null }
  }

  /** Amps before any training. Standing is simulated; walking is an estimate from the walks behind QUICK: how hard servos worked there, as a share of their
      strength. See the top. */
  async quickPower(source, sv = null, {signal} = {}) {
    const r = await this.robot(sv ? withServo(source, sv) : source), volts = new Set(r.names.map(n => r.servos[n].volts)), v = [...volts][0]
    if (!r.amps || volts.size !== 1 || !v) return null
    const stalled = sum(r.amps), idle = r.names.map(n => idleShare(r.servos[n])), amps = (k, share) => sum(r.amps.map((a, j) => a * (idle[j][k] + (1 - idle[j][k]) * share(j)))), {ok, load} = await this.holdsBoth(r, r.mass, 1, signal)
    const hold = r.names.map(n => HOLD[r.servos[n].bus ? 'bus' : 'pwm']), [few, stand] = [0, 1].map(k => sum(r.amps.map((a, j) => a * (HOLD.rest + hold[j][k] * load[j]))))      // it only holds: nothing turns. Count with the upper end, as for walking
    const [walk, peak] = ['walk', 'peak'].map(what => [0, 1].map(k => round(Math.max(amps(k, () => QUICK[what][k]), k ? stand : few), 2)))
    let regulator = Math.min(Math.max(peak[1], walk[1] / .7, .55 * stalled), stalled)      // as `need` in power.js: the hardest moment, walking on a BEC that gives 70% of its label, all servos starting at once
    regulator = regulator > 2 ? Math.ceil(regulator - 1e-9) : Math.ceil(regulator * 2 - 1e-9) / 2
    const notes = [`An estimate. The shares for walking come from ${QUICK.walks} trained walks of ${QUICK.bodies} robots in simulation; nobody measured a real one.`]
    if (r.names.some(n => stallAmps(r.servos[n])[1])) notes.push('No believable stall current is listed for this servo, so that is an estimate too.')
    if (!ok) notes.push('It cannot stand on these servos, so the figures for standing and walking mean little.')
    return {volts: v, stand: round(stand, 2), stand_range: [round(few, 2), round(stand, 2)], walk, peak, stall: round(stalled, 1), regulator, cells: cellsFor(v), notes}
  }

  /** A robot.json as somebody describes it: this servo everywhere, this total weight (kg), this leg length (m). -> {robot, bare}: bare is what servos and legs
      alone weigh if that is more than the wanted total, else null; then the trunk weighs next to nothing. */
  async sized(source, {servo: sv, mass, leg} = {}) {
    let o = sv ? withServo(source, sv) : typeof source === 'string' ? JSON.parse(source) : structuredClone(source)
    if (leg) o = longerLegs(o, leg / legLength(o))
    if (!mass) return {robot: o, bare: null}
    const r = await this.robot(o), trunk = sum(r.tree.root.geoms.filter(g => g.solid).map(g => g.mass ?? g.density * volume(g))), bare = r.mass - trunk      // only what gets heavier: not the decoration
    return {robot: heavierTrunk(o, Math.max(mass - bare, .001) / trunk), bare: mass < bare ? bare : null}
  }

  /** Which servos to try first. See the top. The test of standing in limits(), at the robot's own weight with these servos. */
  async shortlist(source, {most = 8, signal} = {}) {
    await this.ready
    const own = await this.robot(source), bus = !!own.servos[own.names[0]].bus, used = n => SERVOS[n].seen * (!!SERVOS[n].bus === bus ? 3 : 1), good = [], weak = []
    const names = Object.keys(SERVOS).sort((a, b) => used(b) - used(a) || moves(SERVOS[a]) - moves(SERVOS[b]))
    for (let i = 0; i < names.length && good.length < most; i += 8) {
      const M = await Promise.all(names.slice(i, i + 8).map(async name => {
        stop(signal)
        const r = new Robot(this.mj, withServo(source, name)); r.id = this.count = (this.count || 0) + 1      // not kept: there are many
        try { const {ok, load} = await this.holdsBoth(r, r.mass, 1, signal); return [name, ok && max(load) <= EXAM.hot] } finally { r.delete() }
      }))
      for (const [name, fine] of M) if (good.length < most) (fine ? good : weak).push(name)
    }
    good.sort((a, b) => moves(SERVOS[a]) - moves(SERVOS[b]))
    return {servos: good, below: weak.find(n => !good.length || moves(SERVOS[n]) < moves(SERVOS[good[0]])) || null}
  }

  /** The same body on several servos, each with its own weight, torque and speed. See the top. */
  async compare(source, servos, {signal, onProgress, budget, seed, imu, start, fMax, maxLoad, worlds: n, shove = false, spare = false} = {}) {
    stop(signal)
    servos ||= (await this.shortlist(source, {signal})).servos
    const names = servos.map(s => servo(s).name), me = new AbortController(), quit = () => me.abort(signal.reason), t0 = now(), robots = servos.map(s => withServo(source, s))
    signal?.addEventListener('abort', quit, {once: true})
    const o = {signal: me.signal, budget, seed, imu, start, fMax, maxLoad}
    try {
      const rows = await Promise.all(robots.map(async (robot, index) => {
        const tell = p => onProgress?.({index, servo: names[index], ...p}), stand = await this.canStand(robot, {signal: me.signal, worlds: EXAM.stand_worlds}), row = {servo: names[index], mass: stand.mass, stand, out: null, gait: null, result: null, distances: [], up: [], seconds: 0}
        tell({phase: 'stand', stand})
        if (!stand.stands) row.out = stand.says[0]
        return {robot, index, tell, row}
      }))
      for (const {row, tell} of rows) if (row.out) { row.seconds = round(now() - t0, 1); tell({phase: 'out', why: row.out}) }
      await Promise.all(rows.filter(({row}) => !row.out).map(async ({robot, tell, row}) => {
        row.gait = await this.train(robot, {...o, onProgress: tell})
        Object.assign(row, await this.examine(robot, row.gait, {worlds: n, maxLoad, shove, spare, signal: me.signal, onProgress: tell}))
        row.seconds = round(now() - t0, 1)
        tell({phase: 'done', row})
      }))
      return rows.map(({row}) => row)
    } catch (e) { me.abort(e); throw e } finally { signal?.removeEventListener('abort', quit) }      // one failed: the others stop too
  }

  // ---------------------------------------------------------------- steering: one gait, driven like a toy car

  /** Teach a walking robot to go backwards, turn and step sideways, then find how hard it may do each: every command must work, both ways, in 32
      changed worlds and without cooking a servo. Returns what goes into gait.drive, or null for a robot without legs. */
  async steer(source, gait, {seed = 77, maxLoad, signal, onProgress} = {}) {
    const r = await this.robot(source, maxLoad), nu = r.nu, legs2 = r.feet.length < 4, far = [0, 1].map(k => Math.max(...r.feet.map(({p}) => Math.abs(p[k] - r.com0[k])))), wide = far[1] / Math.max(...far), flat_ = scissors(r) && wide > (r.feet.length === 4 ? .5 : .65), rounds1 = STEER.back * (legs2 ? 3 : 1), rounds2 = STEER.turn * (legs2 ? 4 : 1)
    if (r.feet.length < 2) return null
    const t0 = now(), rng = new Rng(seed), g = flat(gait), {even, odd} = steerBasis(r, gait), L = Math.max(r.height, .05), tied = r.symmetric && (gait.mode || 'free') !== 'free'
    const start = Float64Array.from([...even[0], ...odd[0], ...odd[1]]), D = start.slice(), row = 5 * nu, put = (c, v, k = 1) => { const E = D.slice(); for (let i = 0; i < row; i++) E[c * row + i] = k * v[i]; return E }
    const mix = (x, B) => { const v = new Float64Array(row); x.forEach((k, i) => { for (let q = 0; q < row; q++) v[q] += k * B[i][q] }); return v }
    const all = (flat_ ? STEER.spot + STEER.both : rounds1 + rounds2) + 4
    let done = 0, tries = 1
    const tell = (part, more) => onProgress?.({phase: 'steer', part, done: Math.min(1, ++done / all / tries), ...more})
    /* Every stick with its D, in n worlds. walking: it does something else first, and in every world the command comes at another moment of the step, because
       a robot can fall over the change itself: it walks ahead, or stands, or goes the other way. dx, dy and yaw come back per second since the command. */
    const test = async (sticks, Ds, n, sec, walking) => {
      const lead = range(n).map(i => walking ? 50 + Math.floor(50 / gait.freq * (.618 * i % 1)) : 0), steps = max(lead) + Math.round(sec / CTRL_DT), W_ = new Rng(Math.floor(rng.uniform() * 2 ** 30))
      const other = sticks.map(([v, s, t, go]) => [AHEAD, [0, 0, 0, 0], s || t ? [v, -s, -t, go] : AHEAD]), extra = (p, w) => ({D: Ds[p], stick: sticks[p], lead: lead[w], before: other[p][w % 3]}), gaits = sticks.map(() => g)
      const M = await (walking ? this.rough(r, gaits, steps * CTRL_DT, n, 0, W_, {extra}, signal) : this.trial(r, gaits, steps * CTRL_DT, n, W_, 1, {extra}, signal))      // rough: with every fault of the exam, nudge included
      for (const ms of M) ms.forEach((m, w) => { const s = (steps - lead[w]) * CTRL_DT; m.dx /= s; m.dy /= s; m.yaw /= s; m.live = m.seconds / (steps * CTRL_DT) })
      return M
    }
    const mid = (ms, k) => median(ms.map(m => m[k])), loads = ms => r.full.map((s, j) => mean(ms.map(m => m.torque_rms[j])) / s)
    const speed = Math.max(mid((await test([AHEAD], [D], 16, 5, legs2))[0], 'dx'), 1e-6), turnTo = clip(150 * speed / L, 20, flat_ ? 30 : 60) * RAD       // what is worth reaching: beyond this it gets no more points
    /** Did the body do what the stick said? 1 = fully, minus falling, wandering off and hot servos. */
    const value = (ms, [v, s, t], heat = 1) => {
      const f = ms.map(m => {
        let got = 0, size = 0
        for (const [have, want, unit, spin] of [[m.dx, v * speed * .8, speed], [m.dy, s * speed * .5, speed], [m.yaw, t * turnTo * (1 - .6 * Math.abs(v)), turnTo, true]]) {
          if (v && t && !spin) continue                      // in a curve x and y are not straight
          if (Math.abs(want) > 1e-9) { got += clip(have / want, -1, 1); size++ } else got -= Math.min(Math.abs(have) / unit, 1.5)
        }
        // told to do nothing: a point for doing nothing. On two legs that is no virtue
        let v_ = (size ? got / size : legs2 ? .5 * got : 1 + got) + 2 * m.live - 2 - .5 * m.tilt - .5 * m.slip / L - m.drag
        if (legs2) { const over = r.full.map((S, j) => Math.max(0, m.torque_rms[j] / S - Math.max(.4, r.maxLoad + .02))); v_ -= 10 * max(over) + 5 * mean(over) }      // gentle motions fall less often, so here every world counts by itself
        return v_
      })
      if (legs2) return .6 * mean(f) + .4 * min(f)
      // heat as the exam below sees it: averaged over the worlds. Judged world by world, standing still would win
      const over = loads(ms).map(l => Math.max(0, l - Math.max(.38, r.maxLoad + .02)))
      return .6 * mean(f) + .4 * min(f) - heat * 10 * max(over) - heat * 5 * mean(over)
    }
    /** Each job tunes one row of D. Jobs that do not need each other share the simulations. */
    const search = async (jobs, rounds, part) => {
      for (const j of jobs) {
        if (!tied) {                          // no mirror to rely on: any change goes, and practise both ways
          j.B = [...j.B, ...(j.c ? even : odd)]
          j.sticks = [...j.sticks, ...j.sticks.filter(([, s, t]) => s || t).map(([v, s, t, go]) => [v, -s, -t, go])]
        }
        j.x0 = j.B.map((_, i) => +(i === j.start))
        if (legs2) {                          // no two of these changes touch the same number, so the nearest mix is found one by one
          const first = D.slice(j.c * row, (j.c + 1) * row)
          j.B = jointBasis(r, gait.mode || 'free', j.c > 0); j.x0 = j.B.map(b => dot(b, first) / Math.max(dot(b, b), 1e-12))
        }
        j.es = new CMA(j.x0, legs2 ? .1 : STEER.sigma, legs2 ? 16 : STEER.pop, rng)
      }
      for (let k = 0; k < rounds; k++) {
        const sticks = [], Ds = []
        for (const j of jobs) {
          j.X = j.es.ask()
          for (const x of j.X) { const E = put(j.c, mix(x, j.B)); for (const s of j.sticks) { sticks.push(s); Ds.push(E) } }
        }
        const f = (await test(sticks, Ds, STEER.worlds, STEER.seconds, k >= .4 * rounds)).map((ms, i) => value(ms, sticks[i]))
        let i = 0
        for (const j of jobs) j.es.tell(j.X, j.X.map(x => {
          const q = f.slice(i, i += j.sticks.length)
          return .5 * mean(q) + .5 * min(q) - .005 * sum(x.map((v, k) => (v - j.x0[k]) ** 2))
        }))
        tell(part, {sample: range(6).map(k => { const at = Math.floor((k + .5) * Ds.length / 6); return {stick: sticks[at], score: f[at], gait: {...gait, drive: {back: 1, side: 1, turn: 1, waves: nest(Ds[at], nu)}}} })})
      }
      for (const j of jobs) D.set(mix(j.es.x, j.B), j.c * row)
    }
    /** Legs that cannot step sideways turn only if some feet carry while the others swing around them, and that takes both halves of the wave: the step on the spot, which
        is walking plus -1 times row 0, and the turn are learned together, joint by joint. First only to turn, while heat counts little, then to go back and to walk on
        as well. It starts with the strides of the left side against those of the right, and the feet of one side further ahead. Why: `pivot` in itwalks.py. */
    const pivot = async (stride, before) => {
      const n = STEER.spot + STEER.both
      for (let i = 0; i < row; i++) D[2 * row + i] = (stride * odd[1][i] + before / .3 * odd[11][i]) / wide      // `odd` counts places in shares of the largest one
      const B = [0, 2].flatMap(c => jointBasis(r, gait.mode || 'free', c > 0).map(b => [c, b])), into = x => { const E = D.slice(); for (const c of [0, 2]) E.fill(0, c * row, (c + 1) * row); B.forEach(([c, b], i) => { for (let q = 0; q < row; q++) E[c * row + q] += x[i] * b[q] }); return E }
      const x0 = B.map(([c, b]) => dot(b, D.subarray(c * row, (c + 1) * row)) / Math.max(dot(b, b), 1e-12)), es = new CMA(x0, .15, 20, rng)
      for (let k = 0; k < n; k++) {
        const share = (k + 1) / Math.max(STEER.spot, 1), ways = [[0, 0, 1, 1], ...share > 1 ? [[1, 0, 1, 1], [-1, 0, 0, 1]] : []]
        if (!tied) ways.push(...ways.filter(w => w[2]).map(([v, s, t, go]) => [v, -s, -t, go]))
        const X = es.ask(), Es = X.map(into), sticks = X.flatMap(() => ways), Ds = Es.flatMap(E => ways.map(() => E))
        const f = (await test(sticks, Ds, STEER.worlds, STEER.seconds, share > .4)).map((ms, i) => value(ms, sticks[i], Math.min(1, .2 + share)))
        es.tell(X, X.map((x, i) => {          // such legs hardly manage a curve: it must not fall there, but the curve does not decide
          const q = f.slice(i * ways.length, (i + 1) * ways.length), [curve, rest] = [true, false].map(c => q.filter((_, j) => !!(ways[j][0] && ways[j][2]) === c))
          return .5 * mean(rest) + .5 * min(rest) + .3 * sum(curve) / Math.max(curve.length, 1) - .002 * sum(Array.from(x, (v, j) => (v - x0[j]) ** 2))
        }))
        tell('turning', {sample: range(6).map(k => { const at = Math.floor((k + .5) * Ds.length / 6); return {stick: sticks[at], score: f[at], gait: {...gait, drive: {back: 1, side: 1, turn: 1, waves: nest(Ds[at], nu)}}} })})
      }
      D.set(into(es.x))
    }
    const strides = async () => {
      await search([{c: 0, B: even, start: 0, sticks: [[-1, 0, 0, 1], [0, 0, 0, 1]]}], rounds1, 'backwards')
      if (legs2 && tied) {                    // which twist turns this gait best?
        const both = [[0, 0, 1, 1], [1, 0, 1, 1]], T = [odd[1], ...twists(r)], sticks = T.flatMap(() => both), f = (await test(sticks, T.flatMap(t => { const E = put(2, t); return both.map(() => E) }), 8, STEER.seconds, true)).map((ms, i) => value(ms, sticks[i]))
        D.set(T[argmax(T.map((_, i) => mean(f.slice(2 * i, 2 * i + 2)) + min(f.slice(2 * i, 2 * i + 2))))], 2 * row)
      }
      await search([{c: 1, B: odd, start: 0, sticks: [[0, 1, 0, 1]]}, {c: 2, B: odd, start: 1, sticks: [[0, 0, 1, 1], [1, 0, 1, 1], ...legs2 ? [] : [[-1, 0, 1, 1]]]}], rounds2, 'turning and sideways')
    }
    const attempt = async learn => {
      D.set(start)
      await learn()
      // how hard may it do each: full strength first, less only if that fails
      const n = 32, hot = Math.max(.42, r.maxLoad + .05), out = {back: 0, side: 0, turn: 0, back_speed: 0, side_speed: 0, turn_rate: 0, curve_rate: 0}, falls = ms => ms.filter(m => m.fell).length
      const ways = {back: [[-1, 0, 0, 1]], side: [[0, 1, 0, 1], [0, -1, 0, 1]], turn: [[0, 0, 1, 1], [0, 0, -1, 1], [1, 0, 1, 1], [1, 0, -1, 1]]}
      for (const scales of [[1], [.85, .7, .5, .35], [.25, .15]]) {
        const todo = scales.flatMap(k => Object.keys(ways).filter(name => !out[name]).map(name => [k, name]))
        if (!todo.length) break
        const sticks = [AHEAD], Ds = [D]
        for (const [k, name] of todo) for (const s of ways[name]) { sticks.push(name === 'back' ? [-k, 0, 0, 1] : s); Ds.push(D.map((v, i) => i < row ? v : k * v)) }
        const M = await test(sticks, Ds, n, 5, true), top = M.map(ms => max(loads(ms)))
        // the ways of one kind come in pairs, left and right. If the gait is symmetric these are mirror images: count their falls together. And no hotter than walking ahead in the same worlds
        const pair = (js, q) => tied && js.length > 1 ? (falls(M[js[q]]) + falls(M[js[q ^ 1]])) / 2 : falls(M[js[q]]), fine = js => js.every((j, q) => pair(js, q) <= 1 && top[j] < Math.max(hot, top[0]))
        let i = 1
        for (const [k, name] of todo) {
          const js = ways[name].map(() => i++), vx = js.map(j => mid(M[j], 'dx')), vy = js.map(j => mid(M[j], 'dy')), vr = js.map(j => mid(M[j], 'yaw') / RAD)
          if (out[name] || !fine(js)) continue
          if (name === 'back') { if (-vx[0] > .25 * k * speed) { out.back = k; out.back_speed = -vx[0] } } else if (name === 'side') {
            const go = Math.min(vy[0], -vy[1])
            if (go > Math.min(.15 * speed, .04) && max(vx.map(Math.abs)) < .8 * go) { out.side = k; out.side_speed = go }
          } else {
            const rate = vr.map((v, q) => q % 2 ? -v : v)
            if (min(rate.slice(0, 2)) > 4 && min(rate.slice(2)) > (flat_ ? -1 : 2)) { out.turn = k; out.turn_rate = Math.min(rate[0], rate[1]); out.curve_rate = Math.min(rate[2], rate[3]) }
          }
        }
        tell('how hard it may steer')
      }
      // a hand on the stick also goes back and turns at once: only as far back as that holds
      const alone = {...out, turn: 0, turn_rate: 0, curve_rate: 0}
      if (out.back && out.turn) {
        const E = D.map((v, i) => v * [1, out.side, out.turn][Math.floor(i / row)]), shares = [1, .7, .5, .35], sticks = shares.flatMap(k => [1, -1, 0].map(t => [-out.back * k, 0, t, 1])), M = await test(sticks, sticks.map(() => E), n, 5, true)
        const speeds = shares.map((_, i) => -mid(M[3 * i + 2], 'dx')), at = shares.findIndex((k, i) => { const a = falls(M[3 * i]), b = falls(M[3 * i + 1]); return (tied ? (a + b) / 2 : Math.max(a, b)) <= 1 && speeds[i] > .25 * k * out.back * speed })
        out.back = at < 0 ? 0 : round(out.back * shares[at], 3); out.back_speed = at < 0 ? 0 : speeds[at]
      }
      if (flat_ && out.turn) {                // feet that slip: a turn that makes it fall when the commands change is worse than none. Other worlds than those of the exam
        const with_ = {...gait, drive: {...out, waves: nest(D.map((v, i) => v * [1, out.side, out.turn][Math.floor(i / row)]), nu)}}
        const ride = await this.ride(source, with_, {seed: 41, rides: 384, signal}), stops = []
        for (const s of [42, 43, 44]) stops.push((await this.stopAndGo(r, with_, new Rng(s))(signal))(speed))
        if (ride.upright < .95 * ride.rides || sum(stops.map(s => s.upright)) < .92 * sum(stops.map(s => s.worlds))) Object.assign(out, alone)
      }
      const got = [out.back_speed / speed / .8, out.side_speed / speed / .5, out.turn_rate * RAD / turnTo].map(v => Math.min(v, 1))
      return {ways: got.filter(v => v > 0).length, got: sum(got), out, D: D.slice()}
    }
    const [learn, ...more] = flat_ ? [() => pivot(.75, .2), () => pivot(.5, .3), strides] : [strides, strides]
    let best = await attempt(learn)
    for (const again of more) {               // a direction is missing: one more try from the start
      if (best.ways === 3 || (flat_ && best.ways === 2 && (best.out.turn_rate > 8 || again === strides))) break       // side steps are out of the question there
      tries++
      const b = await attempt(again)
      if (b.ways > best.ways || (b.ways === best.ways && b.got > best.got)) best = b
    }
    const {out} = best
    D.set(best.D)
    for (let i = row; i < 2 * row; i++) { D[i] *= out.side; D[i + row] *= out.turn }
    if (!steers({drive: out})) D.fill(0)
    onProgress?.({phase: 'steer', part: 'done', done: 1})
    return {...out, waves: nest(D, nu).map(T => T.map(a => a.map(v => round(v, 5)))), seconds: round(now() - t0, 1)}
  }

  /** A child with the remote control: a new random command every 1.5 s, in changed worlds. How many rides end on its feet? */
  async ride(source, gait, {rides = 64, seconds = 20, seed = 4242, signal} = {}) {
    const r = await this.robot(source), {back, side, turn, waves} = gait.drive, rng = new Rng(seed), D = Float64Array.from(waves.flat(2)), hold = 75, parts = Math.ceil(seconds / CTRL_DT / hold)
    const keys = [AHEAD, [0, 0, 0, 0], ...back ? [[-back, 0, 0, 1]] : [], ...turn ? [[0, 0, 1, 1], [0, 0, -1, 1], [1, 0, 1, 1], [1, 0, -1, 1]] : [], ...side ? [[0, 1, 0, 1], [0, -1, 0, 1]] : [], ...back && turn ? [[-back, 0, 1, 1], [-back, 0, -1, 1]] : []]
    const sticks = range(rides >> 2).map(() => range(parts).flatMap(() => keys[Math.floor(rng.uniform() * keys.length)])), g = flat(gait)       // each ride in 4 worlds
    const M = await this.trial(r, sticks.map(() => g), seconds, 4, rng, 1, {asDrawn: false, tilt: .03, noise: .01, extra: p => ({D, stick: sticks[p], hold})}, signal)
    return {rides: 4 * sticks.length, upright: M.flat().filter(m => !m.fell).length}
  }

  /** For a gait that walks: how much more it can carry, and how to steer it. Returns {gait, result} with gait.drive and result.steering filled in. */
  async finish(source, gait, result, {steer = true, maxLoad, signal, onProgress} = {}) {
    if (result.verdict === 'DOES NOT WALK') return {gait, result}
    const r = await this.robot(source, maxLoad), out = {...result}
    if (!out.stand) Object.assign(out, await this.exam(source, gait, {spare: false, maxLoad, signal, onProgress}))      // a result from before this exam
    if (out.verdict === 'DOES NOT WALK') return {gait, result: out}
    if (!out.spare_check) Object.assign(out, await this.spareWeight(r, flat(gait), out.speed, signal))
    if (!out.copies) out.copies = await this.weakCopies(r, flat(gait), out.speed, new Rng(98), max(Object.values(out.load)), signal)
    const drive = steer ? await this.steer(source, gait, {maxLoad, signal, onProgress}) : null
    for (let d = drive; d;) {
      const {waves, ...can} = d
      gait = {...gait, drive: d}; out.steering = can
      const ride = Object.assign(can, await this.ride(source, gait, {signal})), stop = d.turn ? (await this.stopAndGo(r, gait, new Rng(97))(signal))(out.speed) : out.stop
      if (!d.turn || !scissors(r) || Math.min(ride.upright / ride.rides, stop.upright / stop.worlds) >= EXAM.clean) { out.stop = stop; break }
      d = {...d, turn: 0, turn_rate: 0, curve_rate: 0, waves: waves.map((T, c) => T.map(a => a.map(v => c < 2 && (d.back || d.side) ? v : 0)))}      // slipping feet: a turn that fails the exam is taken away again, it should not spoil the verdict of a good walk
    }
    Object.assign(out, judge(r, out))
    return {gait, result: Object.assign(out, {must_lift: mustLift(r, out)})}
  }

  /** Everything `itwalks walk` does: practise, exam, extra weight, steering. */
  async walk(source, o = {}) { const {gait, result} = await this.practise(source, o); return this.finish(source, gait, result, o) }

  // ---------------------------------------------------------------- what comes out

  async live(source, gait) { return liveOf(await this.robot(source), gait) }
  async sketch(source, gait) { return sketch(await this.robot(source), gait) }

  async scene(source, gait, facts = [], lane = 0) {
    const r = await this.robot(source), {mj} = this, fps = 30, run = this.pool.local, seconds = 10
    run.add(r.id, r.kit())
    const {rec} = run.walk(r.id, {gait: flat(gait), seconds, record: true}), {m, d} = run.get(r.id, 'tight'), n = seconds * fps, nb = m.nbody, P = new Float64Array(n * nb * 7), on = r.feet.map(() => '')
    run.enter(run.get(r.id, 'tight'), null)
    for (let k = 0; k < n; k++) {
      const s = Math.min(rec.length / m.nq - 1, Math.floor(k / fps / .005 + 1e-9))
      d.qpos.set(rec.subarray(s * m.nq, (s + 1) * m.nq)); d.qvel.fill(0)
      mj.mj_forward(m, d)
      for (let b = 0; b < nb; b++) { P.set(d.xpos.subarray(3 * b, 3 * b + 3), (k * nb + b) * 7); P.set(d.xquat.subarray(4 * b, 4 * b + 4), (k * nb + b) * 7 + 3) }
      r.feet.forEach((_, i) => { on[i] += d.sensordata[3 * r.feet.length + i] > 0 ? '1' : '0' })
    }
    let far = .5
    for (let i = 0; i < P.length; i++) if (i % 7 < 3) far = Math.max(far, Math.abs(P[i]))
    const scale = far / 32000, F = new Int16Array(P.length)
    for (let i = 0; i < P.length; i++) F[i] = rint(i % 7 < 3 ? P[i] / scale : P[i] * 32000)
    const bytes = new Uint8Array(F.buffer)
    let bin = ''
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return {name: r.name, nb, root: 1, scale, lane, ...look(r), frames: btoa(bin), facts, feet: r.feet.map(({b}, i) => ({name: footLabel(r.bodies[b]), on: on[i]})), live: liveOf(r, gait)}
  }
}

export const STEER = {sigma: .12, pop: 12, worlds: 4, seconds: 3, back: 14, turn: 10, spot: 60, both: 40}       // the search: `back` and `turn` are its two rounds; `spot` and `both` those of legs that cannot step sideways
const nest = (D, nu) => range(3).map(c => range(5).map(h => Array.from(D.subarray((5 * c + h) * nu, (5 * c + h + 1) * nu))))

/** Do all joints that move a foot turn around the same sideways axis, as in a dog or a crab with two servos per leg? Then no foot can step sideways, and the robot
    turns only by letting its feet slip. Not for two legs: they learn to steer in another way. */
export const scissors = r => r.feet.length > 3 && r.axes.every((a, j) => Math.abs(a[1]) > .97 || !r.jac.some(J => J.some(v => Math.abs(v[j]) > 1e-6)))

/** The changes to the joint waves that steering is made of: a dozen numbers about feet, not one per joint. The gait already swings every foot by
    some stride at some moment; keep the moment and the lift, and point the stride elsewhere, or move where the foot stands. Returns {even, odd},
    each a list of 5 waves x joints. Even ones look the same in the mirror: faster, slower, backwards. Odd ones flip their sign in it, so that
    steering left is the mirror image of steering right. even[0] is `forward`, odd[0] `side`, odd[1] `turn`. */
export function steerBasis(r, gait) {
  const {nu, height, data: d} = r, F = range(r.feet.length), N = range(nu), q = r.home.slice()
  r.pose(r.home)
  const local = r.feet.map(({b, p}) => r.toLocal(b, p))
  for (const j of N) q[7 + j] = clip(q[7 + j] + gait.off[j], r.lo[j], r.hi[j])
  r.pose(q)
  let P = []
  const J = r.feet.map(({b}, i) => {
    const at = r.toWorld(b, local[i]), [lin] = r.jacobian(b, at)
    P.push(at.map((v, k) => v - d.subtree_com[3 + k]))
    return lin
  })
  const far = Math.max(...P.map(p => Math.max(Math.abs(p[0]), Math.abs(p[1]))), 1e-6)
  P = P.map(p => p.map(v => v / far))
  const moves = (i, j) => Math.abs(J[i][0][j]) > 1e-6 || Math.abs(J[i][1][j]) > 1e-6 || Math.abs(J[i][2][j]) > 1e-6, single = N.map(j => F.filter(i => moves(i, j)).length === 1)      // a spine moves several feet at once
  const own = J.map((A, i) => A.map(a => a.map((v, j) => single[j] && moves(i, j) ? v : 0)))
  const inv = own.map(A => { const trace = sum(A.map(a => dot(a, a))); return pinv(A, () => 1e-6 * trace + 1e-12) })
  const G = WAVES.map((h, k) => k ? gait[h] : N.map(() => 0)), swing = G.map(w => own.map(A => [0, 1, 2].map(k => dot(A[k], w))))           // wave x foot x (x, y, z)
  const neg = a => a.map(v => Array.isArray(v) ? neg(v) : -v), late = w => [w[0], neg(w[2]), w[1], neg(w[4]), w[3]]                          // the same motion a quarter of a period later
  const after = late(swing), spine = Float64Array.from(G.flatMap(w => w.map((v, j) => single[j] ? 0 : v)))
  const x = i => P[i][0], y = i => P[i][1], one = () => 1, left = i => Math.sign(round(P[i][1], 3)), X = 0, Y = 1, Z = 2
  /** Each foot's motion along axis k, sent along `way` instead. */
  const move = (m, k, way, share) => { const v = new Float64Array(5 * nu); for (let h = 0; h < 5; h++) for (const i of F) for (const j of N) v[h * nu + j] += m[h][i][k] * share(i) * inv[i][j][way]; return v }
  /** Wave h of every foot, in body heights. */
  const shift = (h, way, share, size) => { const v = new Float64Array(5 * nu); for (const i of F) for (const j of N) v[h * nu + j] += inv[i][j][way] * share(i) * size * height; return v }
  const plus = (a, b, k = 1) => a.map((v, i) => v + k * b[i])
  const even = [plus(move(swing, 0, X, one), spine), spine, move(swing, 2, Z, one), move(swing, 1, Y, one), move(after, 0, X, one), move(after, 2, Z, one),
    move(swing, 0, X, x), move(swing, 2, Z, x), shift(0, X, one, .3), shift(0, Y, left, .3), shift(0, Z, one, .3), shift(0, Z, x, .3)]
  const odd = [move(swing, 0, Y, one), plus(move(swing, 0, Y, x), move(swing, 0, X, y), -1), move(swing, 0, X, y), move(after, 0, Y, one), move(after, 0, Y, x),
    move(after, 0, X, y), move(swing, 2, Z, y), move(swing, 0, Y, i => Math.abs(y(i))), shift(0, Y, one, .3), shift(0, Y, x, .3), shift(0, Z, y, .3), shift(0, X, y, .3)]
  const [same, other] = gait.mode === 'together' ? [odd, even] : [even, odd]      // half a step later is the mirror image, or not
  for (const h of [1, 2]) { same.push(shift(h, Y, one, .15)); other.push(shift(h, Y, left, .15), shift(h, X, one, .15)) }                    // sway
  for (const j of N) if (!single[j] && r.twin[j] === j && r.twinSign[j] < 0) { const v = new Float64Array(5 * nu); v[j] = .3; odd.push(v) }     // a spine can bend into the curve
  return {even, odd}
}

/** Two legs without a joint that turns them can still turn: slide the feet in opposite directions while both are down. That happens twice per step cycle,
    so it takes the second wave. When exactly both are down depends on the gait: eight moments to choose from. */
function twists(r, sizes = [.07, .14, .21]) {
  const y = r.leans + r.home[1], way = new Float64Array(r.nu)
  r.jac.forEach((J, i) => { const s = Math.sign(r.feet[i].p[1] - y), x = solve(J.map((a, k) => J.map((b, q) => dot(a, b) + (k === q ? 1e-9 : 0))), [[s], [0], [0]]); for (let j = 0; j < r.nu; j++) way[j] += (J[0][j] * x[0][0] + J[1][j] * x[1][0] + J[2][j] * x[2][0]) * r.height })
  return sizes.flatMap(size => range(8).map(i => { const D = new Float64Array(NW * r.nu); way.forEach((v, j) => { D[3 * r.nu + j] = v * size * Math.cos(i * PI / 4); D[4 * r.nu + j] = v * size * Math.sin(i * PI / 4) }); return D }))
}

/** The same two kinds of change, joint by joint: more numbers, more freedom. For two legs, where it matters what the hips and ankles do
    and not only where the foot goes. */
export function jointBasis(r, mode, odd) {
  const {nu, lo, hi} = r, half = mode === 'alternate' ? [1, -1, -1, 1, 1] : [1, 1, 1, 1, 1], out = []
  for (let j = 0; j < nu; j++) for (let h = 0; h < NW; h++) {
    const D = new Float64Array(NW * nu), t = r.twin[j], amp = Math.min((hi[j] - lo[j]) / 2, 1), v = D[h * nu + j] = h ? amp * (h < 3 ? .5 : .3) : .5 * Math.max(.1, Math.min(hi[j], 1, -lo[j]))
    if (r.symmetric && mode !== 'free' && t >= 0) {
      const f = r.twinSign[j] * half[h] * (odd ? -1 : 1)
      if (t < j || (t === j && f < 0)) continue
      D[h * nu + t] = f * v
    }
    out.push(D)
  }
  return out
}

/** What the remote control can do, in words. */
export function steerText(result) {
  const d = result.steering
  if (!d) return 'only walks forward and stops'
  const ways = [[d.back, `back ${fixed(d.back_speed, 2)} m/s`, 'go backwards'], [d.side, `sideways ${fixed(d.side_speed, 2)} m/s`, 'step sideways'], [d.turn, `turns ${fixed(d.turn_rate, 0)} deg/s${d.curve_rate < 2 ? ' on the spot, hardly while it walks' : ''}`, 'turn']]
  const can = ways.filter(w => w[0]).map(w => w[1]).join(', ') || 'only walks forward and stops', cannot = ways.filter(w => !w[0]).map(w => w[2]).join(' or ')
  return can + (cannot ? `; it did not learn to ${cannot}` : '') + `; ${d.upright} of ${d.rides} rides with random commands stayed up`
    + (d.upright < .9 * d.rides ? '. Careful: it may fall when the command changes' : '')
}

/** The robot's shapes for drawing, as in DATA.robots[..]: body, type, size, position, quaternion, color. */
function look(r) {
  const m = r.model, geoms = []
  let best = [0, [.9, .45, .2]]
  for (let g = 0; g < m.ngeom; g++) {
    if (m.geom_type[g] === TYPE.plane || m.geom_rgba[4 * g + 3] === 0) continue
    const c = Array.from(m.geom_rgba.subarray(4 * g, 4 * g + 3)), r5 = a => Array.from(a, v => round(v, 5))
    geoms.push({b: m.geom_bodyid[g], t: m.geom_type[g], s: r5(m.geom_size.subarray(3 * g, 3 * g + 3)), p: r5(m.geom_pos.subarray(3 * g, 3 * g + 3)), q: r5(m.geom_quat.subarray(4 * g, 4 * g + 4)), c: c.map(v => round(v, 3))})
    if (m.geom_rbound[g] > best[0] && max(c) - min(c) > .15) best = [m.geom_rbound[g], c]
  }
  return {geoms, color: '#' + best[1].map(v => rint(255 * v).toString(16).padStart(2, '0')).join('')}
}

function footLabel(name) {
  const k = name.lastIndexOf('_'), side = name.slice(k + 1)
  return k > 0 && (side === 'L' || side === 'R') ? `${name.slice(0, k).replace(/\d+$/, '')} ${side}` : name.slice(0, 11)
}

/** How it stands, if not as drawn: whoever builds it compares the two. */
export function stance(r) {
  const out = []
  if (r.bent) out.push('The legs were drawn straight, and a straight leg cannot step, so it stands with bent knees.')
  if (r.eased) out.push(`It stands with its feet ${percent(r.eased)} closer to the hips than drawn: with the legs that wide, the servos would get too warm just standing. The parts stay as drawn, only the angles differ.`)
  return out
}

function servoList(r) {
  const c = {}
  for (const n of r.names) c[r.servos[n].name] = (c[r.servos[n].name] || 0) + 1
  return Object.entries(c).map(([k, v]) => `${v}x ${k}`).join(', ')
}

/** Where the kilograms are: servos, legs, trunk. */
function weights(r) {
  const servos = sum(r.names.map(n => +r.servos[n].mass)), trunk = r.model.body_mass[1] - sum(r.names.map((n, j) => r.parent[r.jbody[j]] === 1 ? +r.servos[n].mass : 0))
  return {servos, trunk, limbs: r.mass - servos - trunk}
}

const PACKS = [.5, 1, 1.5, 2.2, 3.3, 5, 8]     // Ah, common sizes
const C_RATE = 15                             // a small lithium pack gives this many times its capacity in amps for a moment, whatever the label promises

/** Lithium cells in series: even an empty pack must be above what the regulator needs. */
export function cellsFor(volts) { let c = 2; while (!(3.3 * c > volts + .7) && c < 19) c++; return c }
/** Battery volts for each volt at the Arduino's pin, so that a full battery gives less than 3.3 V: safe for every board. */
export function divider(cells) { let k = 2; while (!(4.2 * cells / k < 3.2)) k++; return k }

/** What the servos draw while they walk, and what has to feed them. Nobody agrees what a cheap servo draws just to turn, so currents come as a
    range (walking_range, peak_range: [least, most]); regulator and battery are chosen for its upper end. */
export function powerPlan(r, amps, peak) {
  const volts = new Set(r.names.map(n => r.servos[n].volts)), v = [...volts][0]
  if (!r.amps || volts.size !== 1 || !v) return null
  const stalled = sum(r.amps), idle = [0, 1].map(k => sum(r.names.map((n, j) => idleShare(r.servos[n])[k] * r.amps[j])) / stalled), mid = mean(idle)
  const span = a => idle.map(i => round(stalled * (i + (1 - i) * Math.max(0, a / stalled - mid) / (1 - mid)), 2)), walking = span(amps), hard = span(peak), top = Math.max(peak, hard[1]), cells = cellsFor(v)
  let need = Math.min(Math.max(top, walking[1] / .7, .55 * stalled), stalled)      // as quickPower
  need = need > 2 ? Math.ceil(need - 1e-9) : Math.ceil(need * 2 - 1e-9) / 2      // ten servos of 0.7 A are 7 A, not 7.000000000000001
  const draw = a => v * a / .85 + 1.5                        // regulator losses, and a small computer
  const watts = draw(amps), hardest = draw(top) / (3.3 * cells), grams = ah => 3.7 * cells * ah / 130 * 1000 + 10, ten = Math.max(watts / 6 / .8 / (3.7 * cells), hardest / C_RATE), tens = x => rint(x / 10) * 10
  return {volts: v, walking: round(amps, 2), peak: round(peak, 2), walking_range: walking, peak_range: hard, all_stalled: round(stalled, 1), regulator: need, cells, watts: round(watts, 1), battery_peak: round(hardest, 1),
    packs: PACKS.filter(ah => hardest / ah <= C_RATE).map(ah => ({mah: rint(ah * 1000), grams: tens(grams(ah)), minutes: rint(.8 * 3.7 * cells * ah / watts * 60), c: round(hardest / ah, 1)})),
    ten_minutes: {mah: tens(ten * 1000), grams: tens(grams(ten))}, estimated: r.names.some(n => stallAmps(r.servos[n])[1])}
}

/** Parts that overlap as drawn do not touch in the simulation. Which of them goes deepest while it walks (trace: positions on the way), and how much
    deeper than drawn (m)? */
export function sinksIn(r, trace) {
  const {mj, model: m, data: d} = r, name = g => r.bodies[m.geom_bodyid[g]], drawn = new Set(r.excludes.flatMap(([a, b]) => [a + ' ' + b, b + ' ' + a])), P = r.solid.flatMap(a => r.solid.filter(b => a < b && drawn.has(name(a) + ' ' + name(b))).map(b => [a, b]))
  if (!P.length) return null
  const gaps = q => { d.qpos.set(q); mj.mj_kinematics(m, d); return P.map(([a, b]) => Math.min(0, mj.mj_geomDistance(m, d, a, b, .01, null))) }, at = gaps(r.home), deep = P.map(() => 0)
  for (let i = 0; i + m.nq <= trace.length; i += m.nq) {
    const q = trace.subarray(i, i + m.nq)
    if (q[3] || q[4] || q[5] || q[6]) gaps(q).forEach((v, k) => { deep[k] = Math.min(deep[k], v) })      // zeros: it had fallen by then
  }
  r.pose(r.home)
  const more = at.map((v, k) => v - deep[k]), k = argmax(more)
  return {parts: P[k].map(name), deeper: more[k]}
}

const SHOVES = [.1, .2, .3, .4, .6, .8]       // m/s

/** Up at the end, and a third of the way it goes in the ideal world. */
const walked = (r, speed) => m => !m.fell && m.distance > Math.max(.3 * speed * EXAM.seconds, .25 * r.height)

/** What the standing test says: `bad` if it cannot be done at all. */
function pose(st) {
  const E = EXAM, bad = [], warn = []
  if (Math.min(st.held_no_grip, st.held_grip) < E.half) {
    const where = st.held_grip < E.half ? 'It cannot hold itself up' : 'It stands only because its feet push sideways against the floor; on a smooth floor it sinks'
    bad.push(`${where}: the servos are too weak for the standing pose, even at full strength. Stronger servos, shorter legs, feet closer under the hips, or less weight.`)
  } else if (Math.min(st.held_no_grip, st.held_grip, st.held_no_grip_weak, st.held_grip_weak) < E.clean)
    warn.push('It stands with fresh servos, but not when they are warm and the battery is low (70% of their torque). Stronger servos, shorter legs or less weight.')
  return {bad, warn}
}
/** Heat: a third of stall is what makers allow for long. */
function heat(load, doing, nu) {
  const E = EXAM, [n, x] = Object.entries(load).reduce((a, b) => b[1] > a[1] ? b : a), many = Object.values(load).filter(v => v > E.warm).length, fix = 'Run `motors`, shorten the legs, or cut weight.'
  if (x > E.hot) return {bad: [`It cooks its servos: ${doing}, ${n} averages ${percent(x)} of its stall torque. At more than half a servo overheats within a few minutes or less, so this is a stunt, not a walk. ${fix}`], warn: []}
  return {bad: [], warn: x > E.warm ? [`${many} of ${nu} servos will overheat after some minutes: ${doing}, ${n} averages ${percent(x)} of its stall torque (a third is about the most a servo can give for long). ${fix}`] : []}
}
const standing = (st, nu) => { const a = pose(st), b = heat(st.load, 'just standing', nu); return {bad: [...a.bad, ...b.bad], warn: [...a.warn, ...b.warn]} }

/** A verdict in words, and what to change. The limits and their reasons: EXAM.md. */
export function judge(robot, r) {
  const E = EXAM, bad = [...r.impossible || []], warn = [], D = r.disturbed, L = r.length, v = Math.min(r.speed, D.median_distance / E.seconds), share = (k, n) => k / Math.max(n, 1), mm = x => fixed(x * 1000, 0)
  if (r.fell) bad.push('It falls over even in the ideal world. Widen the stance, lower the body, enlarge the feet, or search longer (--walks 60000).')
  else if (r.speed < Math.max(E.still[0], E.still[1] * L)) bad.push(`It stays up but barely moves: ${fixed(r.speed * 100, 1)} cm/s. Give the legs more reach (joint ranges, longer links), stronger servos, or less weight; for a robot with fewer than 4 feet also try --imu.`
    + (r.drift > 4 * Math.abs(r.distance_10s) + .1 ? ` It went ${fixed(r.drift, 2)} m sideways: the exam expects forward to be +x.` : '') + (r.speed < -E.still[0] ? ' It walks backwards: the exam expects forward to be +x.' : ''))
  else if (share(D.calm, D.worlds) < E.half) bad.push(`It walks only in the ideal world: with ordinary faults (friction, weight, weak servos, delay, 2 degrees of gear play) it falls by itself in ${D.worlds - D.calm} of ${D.worlds} worlds. `
    + 'Lower the body, widen the stance, enlarge the feet, or search longer.')
  else if (share(D.walked, D.worlds) < E.clean) {
    const alone = D.worlds - D.calm, why = D.fell ? `${alone} fell by themselves, ${D.fell - alone} after a nudge of ${E.nudge} m/s` : 'in the others it stays up but hardly gets on'
    const few = share(D.walked, D.worlds) < E.half
    ;(few ? bad : warn).push(`${few ? 'It fails more often than it walks' : 'Fragile'}: with all faults at once it kept walking in only ${D.walked} of ${D.worlds} changed worlds (${why}). Lower the body, widen the stance, or search longer.`)
  }
  if (!bad.length && v < Math.max(E.slow[0], E.slow[1] * L)) (v < Math.max(E.still[0], E.still[1] * L) ? bad : warn).push(
    `It only creeps: ${fixed(Math.max(v, 0) * 100, 1)} cm/s in a typical changed world, less than ${v < E.still[1] * L ? 'a twentieth' : 'a tenth'} of its length per second or not much more than the play in its gears. Longer steps: more joint range, longer links, less weight.`)
  const st = r.stand, up = st.rise, held = pose(st), cooks = heat(st.load, 'just standing', robot.nu)
  bad.unshift(...held.bad.length ? held.bad : cooks.bad); warn.push(...held.warn)          // who cannot stand cannot walk: that comes first
  if (up && !bad.length) {
    const first = up.from_floor ? 'from lying on its trunk' : 'from its lowest pose'
    if (Math.min(up.slippery, up.grippy) < E.clean) {
      const floor = Math.max(up.slippery, up.grippy) < E.clean ? 'on any floor' : up.slippery < E.clean ? 'on a slippery floor' : 'on a floor with good grip, where the feet cannot slide'
      warn.push(`It cannot get up by itself ${first} ${floor}. Lift it into its pose, also after every fall, or use stronger servos or shorter thighs.`)
    } else if (Math.min(up.slippery_weak, up.grippy_weak) < E.clean) warn.push(`It gets up ${first} only with fresh servos and a full battery, not at 70% of their torque. Stronger servos or less weight.`)
  }
  for (const h of [heat(r.load, 'walking', robot.nu), cooks]) { bad.push(...h.bad.filter(x => !bad.includes(x))); warn.push(...h.warn) }
  if (bad.length) return {verdict: 'DOES NOT WALK', problems: [...bad, ...warn]}
  const s = r.stop, ride = r.steering, b = r.bumps, fp = r.fine_physics
  if (!s) {}                                                     // not tested, and the list says so
  else if (share(s.upright, s.worlds) < E.clean) {
    const [when] = Object.entries(s.fell_when).reduce((a, b) => b[1] > a[1] ? b : a), says = {walking: 'while walking', stopping: 'when it stops', starting: 'when it starts again', turning: 'when it turns'}[when]
    warn.push(`It does not survive stop and go: ${s.worlds - s.upright} of ${s.worlds} fell in a walk with a stop in between, most of them ${says}. Bring the feet together before stopping, slow the change down, or enlarge the feet.`)
  } else if (share(s.again, s.upright) < E.clean) warn.push(`After a stop it walked on in only ${s.again} of ${s.upright} worlds.`)
  else if (s.creep > .5 * r.speed) warn.push(`It does not stand still when told to: it goes on at ${fixed(s.creep * 100, 0)} cm/s.`)
  if (ride && ride.rides !== undefined && ride.upright < E.clean * ride.rides) warn.push(`It may fall when the command changes: ${ride.upright} of ${ride.rides} rides with random commands stayed up. Give one command at a time, or enlarge the feet.`)
  if (b && share(b.walked, b.worlds) < E.clean) warn.push(`Flat floors only: on bumps of ${mm(b.height)} mm (a cable, the edge of a rug) it kept walking in ${b.walked} of ${b.worlds} worlds. Lift the feet higher or make them round and larger.`)
  if (fp.fell || fp.distance < .6 * r.distance_10s) warn.push(`Finer physics disagrees (${fixed(fp.distance, 2)} m against ${fixed(r.distance_10s, 2)} m): this gait leans on simulator error. Run again with another --seed.`)
  if (r.sinks_in && r.sinks_in.deeper > E.sunk) warn.push(`Parts go through each other: ${r.sinks_in.parts.join(' and ')} overlap as drawn, so the simulation lets them pass, and while walking they sink ${mm(r.sinks_in.deeper)} mm deeper. Draw them apart, or they will jam.`)
  if (r.trunk_drags > .05) warn.push('The trunk touches the ground while walking. Lift it higher, or bend the knees less.')
  if (r.slip > .35 * Math.max(r.speed, .02)) warn.push(`The feet slide (${fixed(r.slip, 2)} m/s while touching). Real grip will change the speed. Rubber feet, or a gait that lifts them.`)
  const p = r.power, kg = r.weights
  if (p && kg && r.spare_kg !== undefined && p.ten_minutes.grams / 1000 > kg.trunk + r.spare_kg)
    warn.push(`No weight left for the battery: one for ten minutes weighs about ${p.ten_minutes.grams} g, but the trunk is declared as ${fixed(kg.trunk * 1000, 0)} g `
      + `for frame, battery and electronics together, and the robot can carry only ${fixed(r.spare_kg * 1000, 0)} g more. Give the trunk its real weight, or use fewer or smaller servos.`)
  return {verdict: warn.length ? 'WALKS, WITH PROBLEMS' : 'WALKS', problems: warn}
}

/** How far it has turned by itself after 10 s in the worlds in which it walked, degrees, positive to the left: the middle one, and between which two 8 of 10 lie. */
const headings = yaw => yaw.length ? Object.fromEntries([['low', .1], ['median', .5], ['high', .9]].map(([k, q]) => [k, round(quantile(yaw.map(v => v / RAD), q), 1)])) : null
function headingSays(h) {
  const side = v => v > 0 ? 'left' : 'right', [a, m, b] = [h.low, h.median, h.high].map(v => +fixed(v, 0)), says = m ? `typically turns ${Math.abs(m)} degree${Math.abs(m) === 1 ? '' : 's'} to the ${side(m)} in 10 s` : 'typically goes straight on for 10 s'
  if (a * b < 0) return says + `; in 8 of 10 worlds between ${-a} to the right and ${b} to the left`
  return says + (a || b ? `; in 8 of 10 worlds ${[a, b].map(Math.abs).sort((x, y) => x - y).join(' to ')} to the ${side(a + b)}` : '')
}
/** [grams, cm from the shaft]: a weight that a kitchen scale and a string can take. Two digits, more is not in the numbers. up: rounded up, for what a servo has to lift at least. */
function bench(torque, arm, up = false) {
  arm ??= [4, 5, 6, 8, 10, 12, 15, 20, 25].find(c => torque / 9.81 / c * 1e5 <= 1600) ?? 25
  const g = torque / 9.81 / arm * 1e5, step = Math.max(1, 10 ** (Math.floor(Math.log10(g)) - 1))
  return [(up ? Math.ceil(g / step - .1) : Math.floor(g / step + .5)) * step, arm]
}
/** What a servo must lift on the bench for this walk, for each kind of servo: `grams` at `arm` cm, at `volts`; `counted`: what the exam counted. From weakCopies: down to that share it
    still passed, and without one it needs all that was counted. Empty for a robot that does not walk. */
export function mustLift(robot, r) {
  if (!r.copies || r.verdict === 'DOES NOT WALK') return []
  const share = r.copies.works_down_to || 1, all = robot.names.map(n => robot.servos[n]), kinds = all.filter((s, i) => all.findIndex(x => x.name === s.name) === i)
  return kinds.map(s => {
    const {name} = s, has = moves(s), known = Object.hasOwn(SERVOS, name) && (s.tested || Math.abs(has / moves(SERVOS[name]) - 1) <= .1), [counted, arm] = bench(has, bench(known ? moves(SERVOS[name]) : s.listed ?? s.torque)[1])
    return {servo: name, grams: Math.min(counted, bench(share * has, arm, true)[0]), arm, ...s.volts && {volts: s.volts}, counted, share, kg_cm: round(share * has / KG_CM, 2), ...s.tested && {tested: true}}
  })
}

/** The exam as [test, result] in words, for the page. */
export function examRows(r) {
  const D = r.disturbed, st = r.stand, s = r.stop, c = r.copies, up = st.rise, pc = percent, top = o => Object.entries(o).reduce((a, b) => b[1] > a[1] ? b : a), hot = top(r.load), warm = top(st.load), rate = s && s.turn_rate !== null
  const rows = [['Ideal world', r.fell ? 'falls' : `${fixed(r.distance_10s, 2)} m in 10 s; with all faults typically ${fixed(D.median_distance, 2)} m`],
    ['All faults at once', `kept walking in ${D.walked} of ${D.worlds} worlds (${D.worlds - D.calm} fell before the nudge, ${D.fell - D.worlds + D.calm} after it)`],
    ['Stop, go' + (rate ? ', turn' : ''), s ? `${s.upright} of ${s.worlds} stayed up` + (rate && !r.steering ? `, turns ${fixed(s.turn_rate, 0)} deg/s` : '') : 'not tested: act() has no `forward`']]
  if (r.heading) rows.push(['Keeps its line', headingSays(r.heading)])
  if (r.bumps) rows.push([`Bumps of ${fixed(r.bumps.height * 1000, 0)} mm`, `kept walking in ${r.bumps.walked} of ${r.bumps.worlds} worlds`])
  rows.push(['Holds its pose', `${pc(Math.min(st.held_grip, st.held_no_grip))} of the worlds, ${pc(Math.min(st.held_grip_weak, st.held_no_grip_weak))} at 70% strength (lower figure of a floor with and without grip)`],
    ['Gets up', !up ? 'not tested: with fewer than four feet somebody has to set it up' : (up.from_floor ? '' : `from its lowest pose, ${pc(up.from_height)} of its height (the joints do not fold further): `)
      + `slippery floor ${pc(up.slippery)}, grippy ${pc(up.grippy)}; at 70% strength ${pc(up.slippery_weak)}, ${pc(up.grippy_weak)}`],
    ['Hottest servo', `${hot[0]} at ${pc(hot[1])} of stall torque walking; ${warm[0]} at ${pc(warm[1])} standing` + (r.rated ? `; its maker allows ${pc(r.rated)} for long` : '')])
  if (c) rows.push(['With cheap copies', `(45-60% of the torque counted here) kept walking in ${c.walked} of ${c.worlds} worlds, hottest servo at ${pc(c.hottest)} of what it can really do${c.hottest > EXAM.hot ? ' (it would overheat in minutes)' : ''}; `
    + (c.works_down_to ? `passes down to ${pc(c.works_down_to)} of it` : 'needs all of it')])
  if (r.must_lift?.length) rows.push(['Servos must lift', r.must_lift.map(x => `${x.grams} g at ${x.arm} cm (${x.servo}, counted with ${x.counted} g)`).join(' and ') + ': test one first'])
  if (r.spare_kg !== undefined) rows.push(['Can carry', r.spare_kg ? `${r.spare_kg_more ? 'more than ' : ''}${fixed(r.spare_kg, 2)} kg on the trunk (${r.spare_check.walked} of ${r.spare_check.worlds} worlds with all faults)` : 'nothing more'])
  return rows
}

/** Of a row of compare: the share of the changed worlds in which it is still up after 10 s and got at least this far. */
export const reach = (row, meters) => row.distances.length ? row.distances.filter((d, i) => row.up[i] && d >= meters).length / row.distances.length : 0

/** The same robot with this servo in every joint. */
export function withServo(source, sv) {
  const o = typeof source === 'string' ? JSON.parse(source) : structuredClone(source)
  const known = spellings(), name = v => isObject(v) ? null : known.get(plain(v)) ?? null
  if (name(sv) === null || name(sv) !== name(get(o, 'servo', 'MG996R'))) delete o.servo_test      // the test was made with the other servo
  o.servo = sv
  for (const l of o.limbs || []) { delete l.servo; for (const k of l.links || []) delete k.servo }
  return o
}

// ------------------------------------------------------------------ limits: the same body with other legs and another weight

// border: standing load up to which a race is worth the time, from training 64 robots: references/limits.md. The rest is how finely to look
export const LIMITS = {border: .37, copies: [1, .7, .5, .3], legs: [.6, .8, 1, 1.2, 1.4, 1.6], step: 1.4, fine: 1.02, load_fine: 1.1, rounds: 12}
// Average torque of all servos as a share of what they have, over a walk and at its hardest moment: the middle 80% of those walks of the 64 that passed the exam
export const QUICK = {walk: [.14, .22], peak: [.24, .43], walks: 51, bodies: 8}

/** Its legs stand like posts, so its servos carry next to nothing, however heavy it gets: Sesame is such a robot. Then its limits say nothing about the servos.
    With the foot right under the hip, as in an Otto, the search for the limit runs off to tons: 50 times its own weight is no work of a servo. */
const posts = ({max_kg: m, load, mass}) => !!m.race && (m.race > .95 * m.holds || m.holds > 50 * mass) && load < .05
/** The answer in plain sentences. holds and race are limits of standing: no sentence may promise a walk. */
function limitsSay(r, out, bare, strength) {
  const kg = x => x < 10 ? `${fixed(x, 2)} kg` : `${fixed(x, 1)} kg`, m = out.max_kg, cm = `${fixed(out.leg * 100, 0)} cm`, what = has(SERVOS, out.servo) ? `${r.nu} ${out.servo}` : `${r.nu} servos (${out.servo})`, weak = strength === 1 ? '' : `, with ${percent(strength)} of their torque,`
  if (m.holds === null) return [`${what}${weak} cannot hold up this robot with ${cm} legs, however light its body is: servos and legs alone weigh ${kg(bare)}. Shorter legs or stronger servos.`]
  const says = [`In simulation ${what}${weak} hold this robot up to ${kg(m.holds)} in all with ${cm} legs. Yours, at ${kg(r.mass)}, ${{sinks: 'is too heavy: its legs give way.', doubtful: 'stands, but has little left for walking.', race: 'has enough left to make a race worthwhile.'}[out.level]}`]
  if (out.posts) return ['Its legs stand like posts, so its servos carry almost nothing while it stands. That says little about how heavy it may be, and nothing about walking.',
    ...out.gets_up === false ? ['It cannot get up by itself: lift it onto its feet, also after every fall.'] : []]
  if (out.gets_up === false && out.level !== 'sinks') says.push('It holds this pose, but it cannot get up by itself: lift it onto its feet, also after every fall.')      // null: on two or three feet it is balance that decides
  if (out.level === 'doubtful' && out.load > EXAM.hot) says.push(`Just standing, its hardest-working servo (${out.joint}) takes ${percent(out.load)} of its strength. More than half makes a servo too hot if it stands for long, in bad cases within a few minutes.`)
  if (m.race === null) says.push('Even with an empty body it would have too little left for walking. Shorter legs or stronger servos.')
  else if (out.level !== 'race') says.push(`For a race it should weigh ${kg(m.race)} or less, or get shorter legs or stronger servos.`)
  return says
}

/** The limbs that count as legs when somebody asks for longer ones: the pairs. A spine or a tail belongs to the body. */
const legLimbs = o => { const pairs = o.limbs.filter(l => l.mirror); return pairs.length ? pairs : o.limbs.filter(l => !l.on) }
/** The longest leg of a robot.json, m: the sum of its links, the short one at the hip included. */
export const legLength = o => Math.max(0, ...legLimbs(o).map(l => sum(l.links.filter(k => k.to).map(k => norm(k.to)))))
/** The same robot with every leg link k times as long. Thickness, feet, servos and trunk stay; a longer link weighs more. */
export function longerLegs(source, k) {
  const o = structuredClone(source), long = (part, keys) => { for (const f of keys) if (part[f]) part[f] = part[f].map(v => v * k) }
  for (const l of legLimbs(o)) for (const x of l.links) {
    const sits = x.to ? [...x.extra || [], ...isObject(x.foot) ? [x.foot] : []] : []      // what sits on a link moves along with it
    long(x, ['from', 'to'])
    for (const y of sits) long(y, ['at', 'from', 'to'])
  }
  return o
}
/** The same robot with everything in the trunk but its servos k times as heavy. */
export function heavierTrunk(source, k) {
  const o = structuredClone(source)
  for (const x of o.body) if (!x.ghost) { if (x.mass !== undefined) x.mass *= k; else x.density = k * (x.density ?? PRINTED) }
  return o
}

/** For the setup of the real robot: how far to move each joint out of the middle, and in words where that takes the leg. */
export function jointWays(r, turn = 30) {
  const {mj, model: m, data: d, nu} = r, q = r.home.slice(), T = (M, v) => [0, 1, 2].map(k => M[k] * v[0] + M[3 + k] * v[1] + M[6 + k] * v[2]), size = v => Math.sqrt(dot(v, v))
  q.fill(0, 7); d.qpos.set(q); mj.mj_kinematics(m, d)
  const R = Array.from(d.xmat.subarray(9, 18)), under = (c, b) => { while (c > 0) { if (c === b) return true; c = r.parent[c] } return false }      // words are the robot's own: its front, its left
  const out = range(nu).map(i => {
    const [lo, hi] = [r.lo[i], r.hi[i]].map(v => v / RAD), deg = hi > turn - .1 ? turn : lo < .1 - turn ? -turn : rint(hi >= -lo ? hi : lo), own = r.jbody[i]
    const moves = range(m.ngeom).filter(g => under(m.geom_bodyid[g], own)), touch = moves.filter(g => r.solid.includes(g)), solid = touch.length ? touch : moves, feet = r.feet.filter(f => under(f.b, own))
    let foot = null
    if (feet.length === 1) for (const g of r.solid.filter(g => m.geom_bodyid[g] === feet[0].b)) if (foot === null || lowest(m, d, g) < lowest(m, d, foot)) foot = g
    const axis = T(R, d.xaxis.subarray(3 * i + 3, 3 * i + 6)), at = Array.from(d.xanchor.subarray(3 * i + 3, 3 * i + 6)), flat_ = p => { const c = dot(axis, p); return p.map((v, k) => v - axis[k] * c) }      // what counts is the distance from the axis
    const place = (g, k) => {
      const M = d.geom_xmat, b = k.map((v, a) => m.geom_aabb[6 * g + a] + m.geom_aabb[6 * g + 3 + a] * v)
      return T(R, [0, 1, 2].map(a => d.geom_xpos[3 * g + a] + M[9 * g + 3 * a] * b[0] + M[9 * g + 3 * a + 1] * b[1] + M[9 * g + 3 * a + 2] * b[2] - at[a]))
    }
    let far = null, most = -1
    for (const g of foot !== null ? [foot] : solid) for (let k = 0; k < 27; k++) {
      const p = place(g, [Math.floor(k / 9) - 1, Math.floor(k / 3) % 3 - 1, k % 3 - 1]), l = size(flat_(p))
      if (l > most + 1e-9) { most = l; far = p }
    }
    let what = foot !== null ? 'the foot' : 'the far end', p = far
    if (foot !== null && m.geom_type[foot] === TYPE.box) {
      p = place(foot, [0, 0, 0])
      if (size(flat_(p)) < .6 * most) {       // an ankle: a flat foot tilts more than it travels
        const o = flat_(far.map((v, k) => v - p[k])), k = Math.abs(o[1]) > Math.abs(o[0]) ? 1 : 0
        what = `the ${[['back', 'front'], ['right', 'left']][k][+(o[k] > 0)]} edge of the foot`; p = far
      }
    }
    const a = deg * RAD, c = Math.cos(a), s = Math.sin(a), along = dot(axis, p) * (1 - c)      // Rodrigues
    const v = [0, 1, 2].map(k => p[k] * c + (axis[(k + 1) % 3] * p[(k + 2) % 3] - axis[(k + 2) % 3] * p[(k + 1) % 3]) * s + axis[k] * along - p[k])
    const big = [0, 1, 2].sort((x, y) => Math.abs(v[y]) - Math.abs(v[x]) || x - y)
    return [deg, `${what} goes ${big.filter(k => Math.abs(v[k]) > .4 * Math.abs(v[big[0]])).slice(0, 2).map(k => [['back', 'forward'], ['right', 'left'], ['down', 'up']][k][+(v[k] > 0)]).join(' and ')}`]
  })
  r.pose(r.home)
  return out
}

/** From standing down until the trunk lies on the floor, feet staying under their places as well as the legs allow.
    Returns the joint poses on the way (first: standing), and whether the trunk got there. */
function fold(r) {
  const {mj, model: m, data: d, nu} = r, q = r.home.slice(), F = range(r.feet.length), N = range(nu), low = gs => min(gs.map(g => lowest(m, d, g)))
  r.pose(q)
  const local = r.feet.map(({b, p}) => r.toLocal(b, p)), where = i => r.toWorld(r.feet[i].b, local[i]), P0 = F.map(where), trunk = r.solid.filter(g => m.geom_bodyid[g] === 1), all = range(m.ngeom).filter(g => m.geom_bodyid[g] === 1)
  const floor = low(r.solid), drop = low(trunk.length ? trunk : all) - floor, reach_ = r.jac.map(J => N.map(j => J.some(a => Math.abs(a[j]) > 1e-6)))
  const moves = reach_.map(a => a.map((v, j) => v && F.filter(i => reach_[i][j]).length === 1))       // a joint in the spine moves several feet: leave it alone
  const poses = [Array.from(q.subarray(7))], n = 24, end = lies => { r.pose(r.home); return {poses, lies} }
  for (let step = 1; step <= n && drop > .002; step++) {
    for (const i of F) for (let it = 0; it < 20; it++) {
      d.qpos.set(q); mj.mj_kinematics(m, d); mj.mj_comPos(m, d)
      const p = where(i), e = P0[i].map((v, k) => v + (k === 2 ? drop * step / n : 0) - p[k])
      if (Math.max(...e.map(Math.abs)) < 1e-4) break
      const J = r.jacobian(r.feet[i].b, p)[0].map(a => a.map((v, j) => moves[i][j] ? v : 0)), s = dot(J[2], J[2]) + 1e-6, up = J[2].map(v => v / s)      // height first, then sideways with what freedom is left
      const free = a => { const c = dot(a, up); return a.map((v, j) => v - c * J[2][j]) }, rest = [free(J[0]), free(J[1])], dq = up.map(v => v * e[2])
      const A = rest.map((a, x) => rest.map((b, y) => dot(a, b) + (x === y ? 1e-5 : 0))), z = solve(A, [0, 1].map(k => [e[k] - dot(J[k], dq)])).map(v => v[0]), back = N.map(j => rest[0][j] * z[0] + rest[1][j] * z[1]), c = dot(J[2], back)
      for (const j of N) q[7 + j] = clip(q[7 + j] + clip(dq[j] + back[j] - up[j] * c, -.2, .2), r.lo[j], r.hi[j])
    }
    r.pose(q)
    const short = Math.max(...F.map(i => Math.abs(P0[i][2] + drop * step / n - where(i)[2])))
    if (short > .02 * r.height + .002 || low(r.solid) < floor + drop * step / n - .006) return end(false)      // out of reach, or a knee is on the floor first
    poses.push(Array.from(q.subarray(7)))
  }
  return end(true)
}

/** Joint targets over time for getting up: slowly out of the lowest pose, and gently into the last. lies: does the trunk lie on the floor at first? */
function wayUp(r) {
  const {poses, lies} = fold(r)
  return {lies, U: range(225).map(k => {
    const t = clip((k * CTRL_DT - .5) / 2.5, 0, 1), x = (1 - t * t * (3 - 2 * t)) * (poses.length - 1), i = Math.min(Math.floor(x), Math.max(0, poses.length - 2)), b = poses[i + 1] || poses[i]
    return poses[i].map((v, j) => v + (b[j] - v) * (x - i))
  })}
}

/** What the 3D page and Walker need to simulate this robot by themselves: the model as XML and the gait. */
function liveOf(r, gait, balls = 3) {
  const size = clip(.22 * r.height, .012, .09), volts = new Set(r.names.map(n => r.servos[n].volts)), n = (a, k = 5) => Array.from(a, v => Array.isArray(v) ? v.map(x => round(x, k)) : round(v, k))
  return {mjs: MUJOCO_JS, xml: mjcf(r.tree, {excludes: r.excludes, balls, ball: size, ballMass: .06 * r.mass}), root: 1, fq: 0, fv: 0, yaw0: round(r.yaw0, 6), height: r.height, lift: r.lift, mass: r.mass, qpos: n(r.home, 6),
    lo: n(r.lo), hi: n(r.hi), stall: n(r.stall), full: n(r.full), speed: n(r.speed), qadr: r.qadr, dadr: r.dadr, amps: r.amps && n(r.amps), idle: r.amps ? round(dot(r.idle, r.amps) / sum(r.amps), 4) : .1, volts: volts.size === 1 ? [...volts][0] ?? null : null, names: r.names,
    balls: range(balls).map(k => r.nbody + k), ball: size, gait: {...Object.fromEntries([...WAVES, 'fb'].map(k => [k, n(gait[k])])), freq: gait.freq, drive: gait.drive ?? null}}
}

// ------------------------------------------------------------------ Arduino: the same templates as in board_code.py of the tool

const SKETCH = o => `// ${o.name}: walking gait found by itwalks. ${o.n} servos, ${fixed(o.freq, 2)} steps per second.
${o.note}
//
// FIRST RUN: hold the robot up, feet in the air, and open the Serial Monitor (9600 baud). Nothing moves until you ask.
// ${o.jump}. Send
//   c  setup: every joint goes to its middle, one servo after another: the pose of the drawing. Screw the horns on so that the legs match.
//      Then, always for the chosen servo:
//      5 (and Enter)  choose servo 5      n  the next one      + -  turn it by half a degree      f  reverse it
//      t  test: it moves, and the monitor says which way it should go      p  list all${o.clock_help}
//      S  save for good      R  forget all trims and directions      x  leave setup
//   g  get up: the servos go on one after the other${o.folded}. After ${o.seconds} s it waits for a command.
//      Once a setup is saved, the robot does this by itself when it gets power.
//   o  all servos off, at any time
//
// REMOTE CONTROL: the same Serial Monitor, or a Bluetooth serial module such as an HC-05 on the same serial port (unplug it
// while you upload). One letter is one command:
${o.keys}// It stops by itself: when no command came for a while (STOP_AFTER)${o.fall_help}, and on a low battery (BATTERY_PIN).
#include <Wire.h>
#include <${o.header}>
#if defined(ARDUINO_ARCH_SAMD) || defined(ARDUINO_ARCH_SAM) || defined(ARDUINO_ARCH_MBED)
#define NO_EEPROM                  // these boards cannot remember the setup: S prints a line to paste below instead
#else
#include <EEPROM.h>
#endif
#ifndef PROGMEM                    // the tables live in flash: an Uno has only 2 KB of RAM
#define PROGMEM
#endif
#ifndef pgm_read_word
#define pgm_read_word(p) (*(const uint16_t *)(p))
#endif
#ifndef pgm_read_byte
#define pgm_read_byte(p) (*(const uint8_t *)(p))
#endif
#define REMOTE Serial              // where the commands come from; Serial2, say, if a Bluetooth module sits there

const unsigned long STOP_AFTER = 5000;    // ms without a command until it stops; 0 = walk until x
const int SERVO_PAUSE = 200;              // ms between two servos when they are switched on: all at once would pull the supply down
const float SLOW = 0.7;                   // rad/s: no servo turns faster while it stands up. Does the board still restart then? A smaller number, and a stronger supply
// Low battery: battery plus - ${o.r1}k resistor - this pin - 10k resistor - ground. Example: BATTERY_PIN = A0. -1 = not connected
const int BATTERY_PIN = -1;
const float LOW_BATTERY = ${fixed(o.low, 1)};           // volts; ${o.cells} lithium cells at 3.3 V each. For another battery: write its own number
const float DIVIDER = ${o.ratio};                  // battery volts for each volt at the pin
#if defined(ESP32)
const float ADC_STEP = 3.3 / 4095;
#elif defined(__AVR__) || defined(ARDUINO_ARCH_RENESAS)
const float ADC_STEP = 5.0 / 1023;
#else
const float ADC_STEP = 3.3 / 1023;
#endif

const int N = ${o.n};
const char NAMES[] PROGMEM = "${o.names} ";
// Tables in units of ${o.unit} rad. One column per joint, in the order of NAMES.
const int16_t HOME_[N] PROGMEM = {${o.home}};      // standing
const int16_t FIRST_[N] PROGMEM = {${o.first}};     // so the servos are switched on: with four legs or more as low as they can bring the body, feet in their places
const int16_t LOW_[N] PROGMEM  = {${o.lo}};
const int16_t HIGH_[N] PROGMEM = {${o.hi}};
const int8_t TEST[N] PROGMEM = {${o.tests}};      // degrees that t moves a joint
const int BLOCKS = ${o.blocks};
// Rows: offset, sin, cos, sin of the double angle, cos of the double angle.
// First block: walking forward.${o.blocks_note}
const int16_t GAIT[BLOCKS][5][N] PROGMEM = {
${o.gait}};
const float UNIT = ${o.unit}, FREQ = ${fixed(o.freq, 4)};

const bool SET_UP = false;         // true: the numbers below are already right for your robot
struct Setup { uint16_t id; int8_t dir[N], trim[N]; };     // trim in half degrees
Setup cal = {${o.id}u, {${o.dirs}},
                 {${o.trims}}};
${o.imu_const}
#define say(text) REMOTE.println(F(text))
int16_t table(const int16_t *p) { return (int16_t)pgm_read_word(p); }
float angle(int i, float rad) { return cal.dir[i] * rad + cal.trim[i] * 0.00872665; }     // of the servo, from its middle
${o.driver}

enum { LIMP, STANDING, SETTING, STARTING };
byte mode = LIMP, after = LIMP;    // after: the mode in which STARTING ends
byte on_ = 0;                      // so many servos are switched on
int waits = 0;                     // steps since the last one was, or since they began to move together
float was[N];                      // where the servos were sent last: from there they move slowly
bool walked = false, low = false;
float want[4] = {0, 0, 0, 0};      // the stick: forward, side, turn, go
float now_[4] = {1, 0, 0, 0};      // the stick as the legs feel it: a command takes effect over 0.4 s
unsigned long heard = 0, next_ = 0, tick = 0;

void sayName(int i) {
  char c;
  for (const char *p = NAMES; (c = pgm_read_byte(p)); p++) {
    if (c == ' ') i--;
    else if (i == 0) REMOTE.write(c);
  }
}

void way(int i) {                  // where the test move should go, seen from the robot
  switch (i) {
${o.ways}  }
}

void halt() { want[0] = want[1] = want[2] = want[3] = 0; }

void letGo() { servosOff(); halt(); mode = LIMP; }

void slowlyTo(byte then) {         // gently to the standing pose or, for the setup, to the middle
  on_ = N;
  if (mode == LIMP) {
    startServos();                  // again: a dip of the supply may have reset the servo board or a servo
    for (int i = 0; i < N; i++) was[i] = then == STANDING ? table(&FIRST_[i]) * UNIT : 0;
    on_ = 0;
  }
  halt();
  after = then; mode = STARTING; waits = 0;
}

void standUp() {
${o.imu_start}  walked = low = false;
  now_[0] = 1; now_[1] = now_[2] = now_[3] = 0;
  slowlyTo(STANDING);
  next_ = millis();
}

void middle(int i, float rad) {    // all joints in the middle, joint i turned by rad
  float u[N];
  for (int k = 0; k < N; k++) u[k] = k == i ? rad : 0;
  sendAll(u, N);
}

int pick = 0, number = -1;
void show(int i) {
  REMOTE.print(i); REMOTE.print(' '); sayName(i);
  REMOTE.print(F("  trim ")); REMOTE.print(cal.trim[i]); REMOTE.println(cal.dir[i] < 0 ? F(" reversed") : F(""));
}

void starting() {                   // 50 times a second: first the servos one after the other, then all together and slowly
  float u[N], most = 0.001;
  waits++;
  if (on_ < N) {
    if (waits * 20 >= SERVO_PAUSE) { waits = 0; sendAll(was, ++on_); }
    return;
  }
  for (int i = 0; i < N; i++) { u[i] = (after == STANDING ? table(&HOME_[i]) * UNIT : 0) - was[i]; most = max(most, (float)fabs(u[i])); }
  float s = min(waits * 0.02 * SLOW / 1.5 / most, 1.0);
  for (int i = 0; i < N; i++) u[i] = was[i] + u[i] * s * s * (3 - 2 * s);
  sendAll(u, N);
  if (s < 1) return;
  memcpy(was, u, sizeof(was));
  mode = after;
  if (mode == STANDING) say("Standing. Waiting for a command.");
  else { say("Setup. All joints in the middle."); show(pick); }
}

void save() {
#ifdef NO_EEPROM
  say("This board cannot save. Paste this over the old line, and set SET_UP to true:");
  REMOTE.print(F("Setup cal = {${o.id}u, {"));
  for (int i = 0; i < N; i++) { REMOTE.print(cal.dir[i]); REMOTE.print(i < N - 1 ? F(", ") : F("}, {")); }
  for (int i = 0; i < N; i++) { REMOTE.print(cal.trim[i]); REMOTE.print(i < N - 1 ? F(", ") : F("}};\\n")); }
#else
  EEPROM.put(0, cal);
#if defined(ESP32) || defined(ESP8266) || defined(ARDUINO_ARCH_RP2040)
  EEPROM.commit();
#endif
  say("Saved.");
#endif
}

bool load() {                      // false: never saved, or saved by a robot with other joints
#ifdef NO_EEPROM
  return SET_UP;
#else
#if defined(ESP32) || defined(ESP8266) || defined(ARDUINO_ARCH_RP2040)
  EEPROM.begin(sizeof(Setup));
#endif
  Setup s;
  EEPROM.get(0, s);
  if (s.id != cal.id) return SET_UP;
  cal = s;
  return true;
#endif
}

void choose() {
  if (number < 0) return;
  if (number < N) { pick = number; show(pick); } else say("There is no such servo.");
  number = -1;
}

void setupKey(char c) {
  if (c >= '0' && c <= '9') { number = min((number < 0 ? 0 : number) * 10 + c - '0', 999); return; }
  choose();
  int8_t &trim = cal.trim[pick], &dir = cal.dir[pick];
  switch (c) {
    case 'n': pick = (pick + 1) % N; break;
    case '+': if (trim < 60) trim++; break;      // more than 30 degrees: rather move the horn by a tooth
    case '-': if (trim > -60) trim--; break;
    case 'f': dir = -dir; break;
    case 'R': for (int i = 0; i < N; i++) { cal.dir[i] = 1; cal.trim[i] = 0; } say("All forgotten. S makes it last."); break;
    case 't':
      sayName(pick); REMOTE.print(F(" moves ")); REMOTE.print(abs((int8_t)pgm_read_byte(&TEST[pick]))); REMOTE.print(F(" degrees: "));
      way(pick); say(". Other way? Send f.");
      middle(pick, (int8_t)pgm_read_byte(&TEST[pick]) * 0.0174533); delay(1200); middle(pick, 0);
      return;
    case 'p': for (int i = 0; i < N; i++) show(i); return;
${o.clock_key}    case 'S': save(); return;
    case 'o': letGo(); say("Servos off."); return;
    case 'x': standUp(); return;
    default: return;
  }
  middle(pick, 0);
  show(pick);
}

void driveKey(char c) {
  if (c == 'o') { letGo(); say("Servos off."); return; }
  if (mode == STARTING) return;     // one thing after the other
  if (c == 'g') { if (mode == STANDING) halt(); else standUp(); return; }
  if (c == 'c') { slowlyTo(SETTING); return; }
  if (!strchr("${o.letters}", c) || !c) return;
  if (mode == LIMP) { say("Servos are off. g: get up, c: setup"); return; }
  if (low) { say("Battery low."); return; }
  if (millis() - heard > 100) { want[0] = want[1] = want[2] = 0; want[3] = 1; }   // after a pause: a new command
  heard = millis();
${o.cases}  if (c == 'x') halt();
  if (want[3] && !walked) { walked = true; tick = 0; now_[3] = 1; }     // the first step since it stood up: begin as in the simulation
}

void checkBattery() {
  static float volts = 0;
  if (BATTERY_PIN < 0) return;
  float v = analogRead(BATTERY_PIN) * ADC_STEP * DIVIDER;
  volts = volts ? volts + 0.02 * (v - volts) : v;           // a jerk of a servo is no empty battery
  if (volts < LOW_BATTERY && !low) { low = true; halt(); say("Battery low: stopped. Charge it."); }
}

void setup() {
  REMOTE.begin(9600);
  Wire.begin();
#ifdef WIRE_HAS_TIMEOUT
  Wire.setWireTimeout(3000, true);     // a loose wire must not freeze the legs
#endif
  bool ready = load();
  startServos();
  for (int i = 0, bad = 0; i < N; i++) if (!answers(i)) { if (!bad++) REMOTE.print(F("No answer from: ")); sayName(i); REMOTE.print(i < N - 1 ? F(" ") : F("\\n")); }
  if (ready) standUp();
  else say("New robot: servos off. Hold it in the air and send c for setup, or g to get up.");
  next_ = millis();
}

void loop() {
  if ((long)(millis() - next_) < 0) return;
  next_ += 20;                      // 50 times a second
  if ((long)(millis() - next_) > 100) next_ = millis();     // it was busy with something else: do not hurry after it
  while (REMOTE.available()) if (mode == SETTING) setupKey(REMOTE.read()); else driveKey(REMOTE.read());
  if (mode == SETTING) {               // a number needs no Enter: a short pause will do
    static byte quiet = 0;
    quiet = number < 0 ? 0 : quiet + 1;
    if (quiet > 25) choose();
  }
  if (mode == STARTING && after == SETTING) { starting(); return; }
  if (mode == LIMP || mode == SETTING) return;
${o.imu_loop}  if (mode == STARTING) { starting(); return; }
  checkBattery();
  if (STOP_AFTER && want[3] && millis() - heard > STOP_AFTER) { halt(); say("No command: stopped."); }
  if (walked) for (int k = 0; k < 4; k++) now_[k] += constrain(want[k] - now_[k], -0.05, 0.05);
  float t = tick * 0.02, a = 6.2831853 * fmod(FREQ * t, 1.0);
  if (walked) tick++;
  float ramp = (t < 0.4 ? t / 0.4 : 1) * now_[3];
  float wave[5] = {1, sin(a), cos(a), sin(2 * a), cos(2 * a)};
${o.stick}  int16_t mix[BLOCKS][5];           // whole numbers: float sums over all tables would take an Uno most of its 20 ms
  for (int c = 0; c < BLOCKS; c++) for (int h = 0; h < 5; h++) mix[c][h] = lround(8192 * ramp * e[c] * wave[h]);
${o.imu_yaw}  float u[N];
  for (int i = 0; i < N; i++) {
    int32_t s = 0;
    for (int c = 0; c < BLOCKS; c++) for (int h = 0; h < 5; h++) if (mix[c][h]) s += (int32_t)mix[c][h] * table(&GAIT[c][h][i]);
    u[i] = (table(&HOME_[i]) + s / 8192.0) * UNIT;
${o.imu_use}    u[i] = constrain(u[i], table(&LOW_[i]) * UNIT, table(&HIGH_[i]) * UNIT);
  }
  sendAll(u, N);
  memcpy(was, u, sizeof(was));
}
`

const DRIVERS = {
  pwm: ['Adafruit_PWMServoDriver.h', o => `// Boards: any Arduino or ESP32, plus ${o.boards} PCA9685 servo driver${o.s}${o.imu}.
// Library: "Adafruit PWM Servo Driver Library". Servos need their own supply, not the Arduino's pin.
// ${o.channels}`, o => `
const float US_PER_RAD = 636.6;   // 500-2500 us over 180 degrees. A 270 degree servo: 424.4. Test (t) and measure the angle
const int PULSE_MIN = ${o.us_min}, PULSE_MAX = ${o.us_max};   // us. If a servo hums at the end of its way, bring these closer to 1500
// The clock of each PCA9685 should be 25 MHz, but real ones run at 23 to 27, and all pulses are wrong by as much. To measure it: setup,
// choose a servo of that board, wire from its signal pin to CLOCK_PIN, send k. Write the number it prints here and upload again.
const float PWM_CLOCK[] = {${o.clocks}};
const int CLOCK_PIN = 2;
Adafruit_PWMServoDriver board[] = {${o.init}};
float tickUs(int b) { return floor(PWM_CLOCK[b] / 204800 + 0.5) * 1e6 / PWM_CLOCK[b]; }      // length of one of 4096 ticks at 50 Hz
void servosOff() { for (int i = 0; i < N; i++) board[i / 16].setPWM(i % 16, 0, 4096); }      // no pulse: the servo lets go
void startServos() {
  for (int b = 0; b < ${o.boards}; b++) { board[b].begin(); board[b].setOscillatorFrequency(PWM_CLOCK[b]); board[b].setPWMFreq(50); }
  Wire.setClock(400000);          // the usual 100 kHz is too slow for many servos
  servosOff();
}
bool answers(int i) { Wire.beginTransmission(0x40 + i / 16); return Wire.endTransmission() == 0; }
void sendAll(const float *rad, int count) {       // the first \`count\` servos; the others stay as they are
  float us[${o.boards}];
  for (int b = 0; b < ${o.boards}; b++) us[b] = tickUs(b);
  for (int i = 0; i < count; i++)
    board[i / 16].setPWM(i % 16, 0, lround(constrain(1500 + angle(i, rad[i]) * US_PER_RAD, PULSE_MIN, PULSE_MAX) / us[i / 16]));
}
void measureClock(int i) {
  int b = i / 16;
  float sum = 0, sent = lround(1500 / tickUs(b)) * tickUs(b);
  board[b].setPWM(i % 16, 0, lround(1500 / tickUs(b)));
  pinMode(CLOCK_PIN, INPUT);
  for (int k = 0; k < 20; k++) sum += pulseIn(CLOCK_PIN, HIGH, 50000) / 20.0;
  if (sum < 1200 || sum > 1800) { REMOTE.println(F("No servo pulse on CLOCK_PIN.")); return; }
  REMOTE.print(F("PWM_CLOCK of board ")); REMOTE.print(b); REMOTE.print(F(": ")); REMOTE.println((long)(PWM_CLOCK[b] * sent / sum));
}`],
  feetech: ['SCServo.h', o => `// These are serial-bus servos: a PCA9685 cannot drive them.
// Boards: a board with a free Serial1 (ESP32, Mega, Teensy), plus a Feetech bus servo adapter${o.imu}.
// Library: "SCServo" from Feetech. First give the servos the ids 1, 2, 3... one at a time, in the order of the joints below.`, o => `
SMS_STS bus;
uint8_t ids[N], acc[N];
int16_t pos[N];
uint16_t vel[N];
int holding = 0;                  // so many servos are switched on
void servosOff() { for (int i = 0; i < N; i++) bus.EnableTorque(i + 1, 0); holding = 0; }
void startServos() {
  Serial1.begin(1000000);         // on an ESP32: Serial1.begin(1000000, SERIAL_8N1, RX_PIN, TX_PIN)
  bus.pSerial = &Serial1;
  for (int i = 0; i < N; i++) { ids[i] = i + 1; acc[i] = 0; vel[i] = 0; }   // 0: as fast as it can
  servosOff();
}
bool answers(int i) { return bus.Ping(i + 1) == i + 1; }
void sendAll(const float *rad, int count) {       // the first \`count\` servos; the others stay as they are
  for (int i = 0; i < count; i++) pos[i] = constrain(2048 + angle(i, rad[i]) * 651.9, 0, 4095);   // 4096 steps a turn
  for (; holding < count; holding++) bus.EnableTorque(holding + 1, 1);
  bus.SyncWritePosEx(ids, count, pos, vel, acc);
}`],
  dynamixel: ['Dynamixel2Arduino.h', o => `// These are serial-bus servos: a PCA9685 cannot drive them.
// Board: OpenRB-150 (an Uno or Mega with a DYNAMIXEL Shield does not work with this sketch: the shield takes the port that this sketch talks to you on)${o.imu}. Library: "Dynamixel2Arduino".
// First use DYNAMIXEL Wizard to give the servos the ids 1, 2, 3... in the order of the joints below, and 1000000 baud.`, o => `
const int DIR_PIN = -1;
Dynamixel2Arduino bus(Serial1, DIR_PIN);
int holding = 0;                  // so many servos are switched on
void servosOff() { for (int i = 1; i <= N; i++) bus.torqueOff(i); holding = 0; }
void startServos() {
  bus.begin(1000000);
  bus.setPortProtocolVersion(2.0);
  servosOff();                    // the mode can only be changed while the servo is off
  for (int i = 1; i <= N; i++) bus.setOperatingMode(i, OP_POSITION);
}
bool answers(int i) { return bus.ping(i + 1); }
void sendAll(const float *rad, int count) {       // the first \`count\` servos; the others stay as they are
  for (; holding < count; holding++) bus.torqueOn(holding + 1);
  for (int i = 0; i < count; i++) bus.setGoalPosition(i + 1, 180 + angle(i, rad[i]) * 57.2958, UNIT_DEGREE);
}`],
}

const IMU_CODE = o => `
// Posture feedback from an MPU6050, mounted flat: its x axis forward, y left, z up.
const float FALLEN = 0.8;                 // rad: leaning further than this for 0.2 s is a fall, and the servos let go
const int16_t GAIN[N][6] PROGMEM = {${o.gain}};    // in 1/1000
const float TC = ${fixed(o.c, 4)}, TS = ${fixed(o.s, 4)};   // travel direction against the body's x axis
float roll_ = 0, pitch_ = 0, yaw_ = 0, bias[3] = {0, 0, 0};
byte down = 0, lost = 0;                  // steps in a row on its side, and without an answer from the sensor

bool readImu(float *a, float *g) {
  int16_t v[7];
  Wire.beginTransmission(0x68); Wire.write(0x3B); Wire.endTransmission(false);
  if (Wire.requestFrom(0x68, 14) != 14) return false;
  for (int i = 0; i < 7; i++) { int hi = Wire.read(); int lo = Wire.read(); v[i] = (int16_t)((hi << 8) | lo); }
  for (int i = 0; i < 3; i++) { a[i] = v[i] / 16384.0; g[i] = v[i + 4] / 131.0 * 0.0174533 - bias[i]; }
  return true;
}

bool startImu() {                         // the robot is still: what the gyro shows now is its error, and gravity says how it leans
  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0);
  if (Wire.endTransmission()) return false;
  delay(100);
  float a[3], g[3], sum[3], least, most;
  for (byte turn = 0; turn < 5; turn++) {
    for (int i = 0; i < 3; i++) bias[i] = sum[i] = 0;
    least = 99; most = -99;
    for (int k = 0; k < 100; k++) {
      if (!readImu(a, g)) return false;
      for (int i = 0; i < 3; i++) { sum[i] += g[i] / 100; least = min(least, g[i]); most = max(most, g[i]); }
      delay(3);
    }
    if (most - least < 0.3) break;
    REMOTE.println(F("Hold it still..."));
  }
  for (int i = 0; i < 3; i++) bias[i] = sum[i];
  float ax = TC * a[0] - TS * a[1], ay = TS * a[0] + TC * a[1];
  roll_ = atan2(ay, a[2]); pitch_ = atan2(-ax, sqrt(ay * ay + a[2] * a[2])); yaw_ = 0;
  down = lost = 0;
  return true;
}

bool posture(float *sig, float dt) {
  float a[3], g[3];
  if (!readImu(a, g)) return false;
  float ax = TC * a[0] - TS * a[1], ay = TS * a[0] + TC * a[1];
  float gx = TC * g[0] - TS * g[1], gy = TS * g[0] + TC * g[1];
  roll_  = 0.98 * (roll_  + gx * dt) + 0.02 * atan2(ay, a[2]);
  pitch_ = 0.98 * (pitch_ + gy * dt) + 0.02 * atan2(-ax, sqrt(ay * ay + a[2] * a[2]));
  yaw_ += g[2] * dt;
  float s[6] = {roll_, pitch_, yaw_, gx / 10, gy / 10, g[2] / 10};
  for (int i = 0; i < 6; i++) sig[i] = constrain(s[i], -1, 1);
  return true;
}
`

/** The steering part of a gait, or null if it has none or no direction worked. */
export const steers = gait => { const d = gait.drive; return d && (d.back || d.side || d.turn) ? d : null }

/** As zlib.crc32: by it a sketch knows the setup that was saved for its own robot. */
export const crc32 = text => ~new TextEncoder().encode(text).reduce((c, b) => { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 && 0xedb88320); return c }, -1) >>> 0

const JUMP = {pwm: 'A servo that gets its first pulse jumps to it at full speed, wherever it stood before. No program can prevent that: keep your fingers away',
  bus: 'A servo that is switched on goes to its place at full speed, wherever it stood before: keep your fingers away'}

/** In which pose the sketch switches the servos on, one after the other, and how many seconds pass until it stands. As `first_pose` in sketch.py of the tool. */
export function firstPose(r) {
  const home = Array.from(r.home.subarray(7)), pose = r.feet.length < 4 ? home : fold(r).poses.at(-1).map((v, j) => clip(rint(v * 100) / 100, r.lo[j], r.hi[j])), far = Math.max(...pose.map((v, j) => Math.abs(home[j] - v)))
  return {pose, seconds: Math.ceil(r.nu * .2 + 1.5 * far / .7), folded: far > .01 ? ' with the legs folded, then it stands up slowly' : ''}
}

function sketch(r, gait) {
  if (r.source?.wiring) throw new Problem('this robot file has `wiring`, for a robot that is put together already. Its program comes from the command line: itwalks.py sketch robot.json gait.json')
  const n = r.nu, first = firstPose(r), fb = gait.fb, dr = steers(gait), imu = fb.some(b => b.some(v => v)), boards = (n + 15) >> 4, kinds = new Set(r.names.map(k => r.servos[k].bus || 'pwm')), kind = kinds.size === 1 ? [...kinds][0] : 'pwm'
  if (!has(DRIVERS, kind)) throw new Problem(`no Arduino sketch for ${r.servos[r.names[0]].name}: itwalks cannot speak its bus`)
  const [header, note, driver] = DRIVERS[kind], us = Math.max(.1, ...r.lo.map(Math.abs), ...r.hi.map(Math.abs)) < 1.41 ? 600 : 500      // 81 degrees each way, or all that a servo has
  const fill = {boards, channels: boards < 2 ? 'Joint number i goes to channel i.' : 'Joints 0 to 15 go to channels 0 to 15 of the first board, joint 16 to channel 0 of the second, and so on.', s: boards > 1 ? 's' : '', imu: imu ? ', and an MPU6050 motion sensor' : '', us_min: us, us_max: 3000 - us, clocks: range(boards).map(() => '25.0e6').join(', '),
    init: range(boards).map(b => `Adafruit_PWMServoDriver(0x${(0x40 + b).toString(16).padStart(2, '0')})`).join(', ')}
  const can = dr || {back: 0, side: 0, turn: 0}, keys = [['w', 'forward', 'want[0] = 1; want[1] = 0;']]
  if (can.back) keys.push(['s', 'back', `want[0] = ${-can.back}; want[1] = 0;`])
  if (can.turn) keys.push(['a', 'turn left on the spot', 'want[2] = 1; want[1] = 0;'], ['d', 'turn right on the spot', 'want[2] = -1; want[1] = 0;'])
  if (can.side) keys.push(['q', 'step left', 'want[0] = want[2] = 0; want[1] = 1;'], ['e', 'step right', 'want[0] = want[2] = 0; want[1] = -1;'])
  let text = keys.map(([k, v]) => `//   ${k}  ${v}\n`).join('') + '//   x  stop and stand\n'
  if (can.turn && can.curve_rate < 2) text += '// It hardly turns while it walks: to change its direction send a or d alone.\n'      // as in steerText
  else if (can.turn) text += '// Letters sent together add up: wa walks forward in a curve to the left' + (can.back ? ', sd goes back and turns right.\n' : '.\n')
  const missing = [['back', 'go backwards'], ['turn', 'turn'], ['side', 'step sideways']].filter(([k]) => !can[k]).map(([, v]) => v)
  if (missing.length) text += gait.drive !== undefined ? `// This robot did not learn to ${missing.join(' or ')}.\n` : '// This gait was made without steering.\n'
  // the tables become whole numbers of two bytes: half the flash, and an Uno adds them up many times faster than floats
  const waves = [WAVES.map(h => gait[h]), ...dr ? dr.waves : []], home = r.home.subarray(7), [lo, hi] = [r.lo, r.hi].map(a => a.map(v => clip(v, -PI, PI)))
  const top = max([...waves.flat(2), ...home, ...lo, ...hi].map(Math.abs)), unit = [1e-4, 2e-4, 5e-4, 1e-3, 1e-2].find(u => top / u < 32767)
  if (!unit) throw new Problem('this gait has numbers that no joint can follow')
  const whole = (a, u = unit) => Array.from(a, v => String(rint(v / u))).join(', '), names = r.names.map(x => x.replace(/[^\p{L}\p{N}_.-]/gu, '_'))
  const ways = jointWays(r), said = new Map(), volts = r.names.map(k => r.servos[k].volts).filter(Boolean), cells = volts.length ? cellsFor(max(volts)) : 2, ratio = divider(cells)
  ways.forEach(([, words], i) => said.set(words, [...said.get(words) || [], i]))
  return SKETCH({name: r.name, n, freq: gait.freq, header, driver: driver(fill), names: names.join(' '), unit, cells, ratio, low: 3.3 * cells, r1: 10 * (ratio - 1),
    note: note(fill) + (kinds.size > 1 ? '\n// WARNING: this robot mixes PWM and serial-bus servos. Only the PWM ones can work with this sketch.' : ''),
    keys: text, letters: keys.map(k => k[0]).join('') + 'x', cases: keys.map(([k, , v]) => `  if (c == '${k}') { ${v} }\n`).join(''),
    home: whole(home), lo: whole(lo), hi: whole(hi), tests: ways.map(w => w[0]).join(', '), first: whole(first.pose), seconds: first.seconds, folded: first.folded, jump: JUMP[kind === 'pwm' ? 'pwm' : 'bus'],
    ways: [...said].map(([words, who]) => who.map(i => `    case ${i}:`).join('') + ` REMOTE.print(F("${words}")); break;\n`).join(''),
    blocks: waves.length, blocks_note: dr ? ' Then what the stick adds to it: forward (counted from full speed), side, turn.' : '', gait: waves.map(T => ' {\n' + T.map(a => '  {' + whole(a) + '},\n').join('') + ' },\n').join(''),
    id: crc32([r.name, ...names].join(' ')) % 65521 + 1, dirs: range(n).map(() => '1').join(', '), trims: range(n).map(() => '0').join(', '),
    fall_help: imu ? ', after a fall (FALLEN: the servos let go)' : '', clock_help: kind === 'pwm' ? '      k  measure the clock (see PWM_CLOCK)' : '', clock_key: kind === 'pwm' ? "    case 'k': measureClock(pick); return;\n" : '',
    stick: dr ? '  float e[4] = {1, now_[0] - 1, now_[1], now_[2] * (1 - 0.6f * fabs(now_[0]))};   // turns less sharply while it also walks\n' : '  float e[1] = {1};\n',
    imu_const: imu ? IMU_CODE({gain: fb.map(b => '{' + whole(b.map(v => clip(v, -32, 32)), 1e-3) + '}').join(', '), c: Math.cos(r.yaw0), s: Math.sin(r.yaw0)}) : '',
    imu_use: imu ? '    for (int k = 0; k < 6; k++) u[i] += table(&GAIN[i][k]) * 0.001 * sig[k];\n' : '',
    imu_start: imu ? '  if (!startImu()) { letGo(); say("No motion sensor. Check its wires."); return; }\n' : '',
    imu_loop: !imu ? '' : `  float sig[6] = {0, 0, 0, 0, 0, 0};
  if (posture(sig, 0.02)) lost = 0;
  else if (++lost > 10) { letGo(); say("Motion sensor lost: servos off."); return; }
  down = fabs(roll_) > FALLEN || fabs(pitch_) > FALLEN ? down + 1 : 0;
  if (down > 10) { letGo(); say("Fell: servos off. Put it on its feet and send g."); return; }
`, imu_yaw: !imu ? '' : dr ? '  if (!walked || fabs(e[3]) > 0.02) yaw_ = sig[2] = 0;     // while it turns, any heading is the right one\n' : '  if (!walked) yaw_ = sig[2] = 0;\n'})
}

// ------------------------------------------------------------------ a robot to look at, on the page's own thread

/** Simulates what `live` describes, 20 ms per step, with the same control law as the search, the 3D page and the Arduino sketch. */
export class Walker {
  constructor(mj, live) {
    this.mj = mj; this.live = live; this.model = compile(mj, live.xml); this.data = new mj.MjData(this.model)
    this.nsub = Math.max(1, Math.round(CTRL_DT / this.model.opt.timestep)); this.sig = zeros(NS); this.u = zeros(live.qadr.length)
    this.setGait(live.gait); this.reset()
  }
  setGait(gait) {
    const d = gait.drive, n = this.u.length
    this.g = flat(gait); this.feels = gait.fb.some(b => b.some(v => v)); this.back = d ? d.back : 0
    this.D = d ? Float64Array.from(d.waves.flat(2)) : null
    if (this.D && this.D.length !== 3 * NW * n) throw new Problem('this gait was made for another robot')
  }
  /** Stand at x, y again, clock at zero. */
  reset(x = 0, y = 0) {
    const {data: d, live} = this
    this.mj.mj_resetData(this.model, d)
    d.qpos.set(live.qpos); d.qpos[0] = x; d.qpos[1] = y
    this.mj.mj_forward(this.model, d)
    this.t = 0; this.stick = [1, 0, 0, 1]; this.ref = 0; this.amps = 0; this.watts = 0
  }
  get qpos() { return this.data.qpos }        // views into MuJoCo's memory: read them again after every step, do not keep them
  get qvel() { return this.data.qvel }
  get xpos() { return this.data.xpos }
  get xquat() { return this.data.xquat }
  get down() { this.feel(); const up = Math.cos(this.sig[0]) * Math.cos(this.sig[1]); return up < .5 || this.data.qpos[2] + (this.live.lift || 0) * up < .45 * this.live.height }      // has it fallen?
  push(vx, vy) { this.data.qvel[0] += vx; this.data.qvel[1] += vy }
  feel() {
    const q = this.data.qpos, v = this.data.qvel, h = -this.live.yaw0 / 2, h0 = Math.cos(h), h3 = Math.sin(h), cy = Math.cos(2 * h), sy = -Math.sin(2 * h), s = this.sig
    const w = q[3] * h0 - q[6] * h3, x = q[4] * h0 + q[5] * h3, y = q[5] * h0 - q[4] * h3, z = q[3] * h3 + q[6] * h0
    s[0] = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)); s[1] = Math.asin(clip(2 * (w * y - z * x), -1, 1)); s[2] = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
    s[3] = cy * v[3] - sy * v[4]; s[4] = sy * v[3] + cy * v[4]; s[5] = v[5]
    return s
  }
  /** want: [forward -1..1, side -1..1 (left is +), turn -1..1 (left is +), go 0 or 1]. A gait that never learned to steer only walks and stops. */
  step(want = [1, 0, 0, 1]) {
    const {live, data: d, model: m, g, D, stick: k, u} = this, n = u.length, aim = D ? [clip(want[0], -this.back, 1), clip(want[1], -1, 1), clip(want[2], -1, 1), want[3] ? 1 : 0] : [1, 0, 0, want[3] ? 1 : 0]
    for (let i = 0; i < 4; i++) k[i] += clip(aim[i] - k[i], -CTRL_DT / .4, CTRL_DT / .4)
    const e = [k[0] - 1, k[1], k[2] * (1 - .6 * Math.abs(k[0]))], a = 2 * PI * g[0] * this.t, b = [1, Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a)], ramp = Math.min(1, this.t / .4) * k[3], s = this.feel()
    if (Math.abs(e[2]) > .02) this.ref = s[2]
    for (let j = 0; j < n; j++) {
      let v = 0
      for (let h = 0; h < NW; h++) { let w = g[1 + j * W + h]; if (D) for (let c = 0; c < 3; c++) w += e[c] * D[(c * NW + h) * n + j]; v += w * b[h] }
      v = live.qpos[live.qadr[j]] + ramp * v
      if (this.feels) for (let i = 0; i < NS; i++) v += g[1 + j * W + NW + i] * clip((i === 2 ? wrap(s[2] - this.ref) : s[i]) * SIG_SCALE[i], -1, 1)
      u[j] = clip(v, live.lo[j], live.hi[j])
    }
    d.ctrl.set(u)
    let amps = 0
    for (let i = 0; i < this.nsub; i++) {
      this.mj.mj_step(m, d)
      if (live.amps) for (let j = 0, f = d.actuator_force, v = d.qvel; j < n; j++) {
        const S = live.stall[j], most = live.full?.[j] ?? S      // links made before there were two torques have only one
        amps += live.amps[j] * (live.idle + (1 - live.idle) * Math.abs(clip(f[j] - S / live.speed[j] * v[live.dadr[j]], -S, S)) / most)
      }
    }
    this.t += CTRL_DT; this.amps = amps / this.nsub; this.watts = this.amps * (live.volts || 0)
  }
  delete() { this.data.delete(); this.model.delete() }
}
