---
name: itwalks
description: Design a legged robot from a description and find out whether it can walk before anyone builds it. Use when someone wants a walking robot, creature or legged mechanism (dog, spider, crab, hexapod, biped, lizard), wants to know which servos a legged robot needs, how heavy it may be on them, whether they will overheat or whether a battery or regulator is enough, asks why a legged robot sinks, shakes or resets, wants a gait for an existing MJCF or URDF robot, asks how much current or payload such a robot needs, wants a walking controller tested by an exam its author did not write, or wants an Arduino walking sketch with remote control. Learns the gait and the steering in one to three minutes on a laptop CPU with MuJoCo, tests them, and writes a 3D page, video, report, parts list and Arduino sketch. Not for wheels, drones, arms or full-size humanoids.
license: MIT
---

# itwalks

You write the robot's body as a short JSON file. The tool finds out how it walks, whether it keeps walking when
the world is not perfect, and whether its motors survive. You never write simulation or training code.

## Run it

```bash
python3 scripts/itwalks.py --help          # path is relative to this file
```

Easiest: `uv run scripts/itwalks.py ...`, which fetches Python and the packages itself. Without uv: Python 3.11 or newer
(the `python3` that comes with macOS is 3.9, too old: look for `python3.12` and the like), a virtual environment, and
`pip install mujoco numpy pillow` in it.
`ffmpeg` is optional: without it the video is a GIF.

## Before you name a servo or a battery: `limits`

```bash
itwalks.py limits dog --servo MG996R --weight 2 --leg 0.14 --power "4 AA" --json
itwalks.py limits spider12 --servo SG90 --weight 0.45 --feet 0.085 --power "two 18650, 5 A buck" --json
```

Seconds, no training. **Run it before you propose, confirm or reject a servo, a regulator or a battery for a legged robot**, also when the question is only "is this servo strong enough?",
"how heavy may it be?", "how many amps?" or "why does it sink, shake or reset?". Do not work from a listing or from memory: many cheap servos give far less than their label, the lever that
counts is not the leg length, and a battery that sags takes the strength away.

- First word: a robot file, or the closest built-in body. **Choose by how the legs stand.** Under the body: `dog` (12 servos), `dog8` (two per leg), `biped`. Out to the side: `hexapod` (18), `hexapod12`, `spider12` (four legs, three
  servos each), `spider8` (four legs, one servo swings and one lifts), `spider` (8 legs, 24), `crab`, `lizard`. Another number of legs: `hexapod-8legs`. Two published robots: `sesame`, `spotmicro`.
- `--servo`: a name in any spelling, a strength (`"20kg"`), or what one servo really lifted (`"MG996R 600 g at 10 cm"`). `--weight`: everything together, in kg, battery and servos included.
  To see what the table knows about a servo, or to find one: `itwalks.py servo "mg 996"` (or `"20kg"`, `--json`). It prints strength, volts, amps, how it was measured, and a link for each number. **Use it
  instead of reading `references/servos.json`**: that file has some 70 servos and is long.
- The size that counts, in m. Legs out to the side: `--feet`, how far a foot stands from the servo that lifts its leg, along the floor. **Ask for this distance, it decides**: a spider that could not get up stood
  after its feet were moved from 12.5 to 8.5 cm, with nothing else changed. Legs under the body: `--leg`, upper plus lower leg, as people measure it.
- Leave out what the person does not know. Then the size is ours, a small body for 9 g servos and a large one for standard servos: `ours` in the output lists it, and you have to say so.
- `--power`: what feeds the servos and what sits between, in the person's words: `"4 AA"`, `"2S LiPo 2200 mAh 25C, 5 A buck"`, `"two 18650"`, `"5 V 3 A adapter"`, `"from the Uno"`. Ask for it: of 39 forum cases
  with a known cause 18 were power in some form, and only 3 were weak servos or long legs. Compare batteries by running it once for each. If it cannot read the text it stops, and that is not an all-clear.

What comes back, and how to pass it on, in this order:

1. `supply.verdict`: `ok`, `tight`, `no`, or `danger`. On `danger` say `supply.dangers` before anything else: do not connect it like this. Then the first two lines of `supply.fix`; with a lithium battery one of them is
   always the fuse, the wires and the charger. `supply.read` and `supply.unsure` are what it understood and assumed: repeat them, so that the person can correct them.
2. `level`: `sinks` (its legs give way), `doubtful` (it stands, walking is doubtful), `race` (worth a `walk`). **It never means "it walks".** Only `walk` with its exam can say that. With a battery `supply.level` can also be
   `drops`: it stands, and goes down when it walks. `supply.alone` is the level on a supply that keeps its volts, so you see whether the servos or the battery are to blame.
3. `supply.stand`, `supply.walk`: volts and strength at the servos **as a range**, `[bad example, good example]` of the same supply. Give both ends or a round word, never one exact number. If `bad_example` and `good_example`
   end differently, say that it depends on the cells. `volts: null` with `shuts_down: true` means that it switches off or limits (`gives_up` says when): nobody knows the volts then, so do not name any.
   Without a battery, `at_5_volts` says what the same servos do on 5 V, if their numbers are for more.
4. `max_kg`: the heaviest total that holds, and the heaviest that is worth a race. `null`: too weak even for the bare servos and legs. `chart`: the same for other leg lengths, or for feet further in and out; `bare` is what servos and legs weigh alone.
   These limits are for a supply that keeps its volts. **If `posts` is true, do not pass on `max_kg`, `copies` or `chart`**: the legs stand like posts and the servos carry almost nothing, so these numbers are no limit of the servos
   (Sesame is such a robot). Say that in words, as `says` does; only `walk` can tell more.
5. `copies`: the same limits if the servos are cheap or fake ones and give only 70, 50 or 30% of the number. Mention 50% when the person buys the cheapest, and suggest testing one servo first.
6. `servo_numbers`: **say where the strength comes from**: `measured`, `similar` (measured on a similar one), `listed` (only the seller says so) or `yours`, and give the link from `sources`. Never turn "listed" into a fact.
7. `power`: amps standing, walking and with all servos stalled. `buy`: the voltage and amps of a regulator. Pass on both ends and the word "estimate".
8. `load`: how much of its strength the hardest-working servo needs just to stand. Above 50% it overheats within minutes even if it holds. `lever`: how far the foot stands from that servo, in m, seen from above. Compare it with
   the real robot: a foot twice as far away needs twice the strength.
9. `published` (Sesame, Spot Micro): what builders report. If it differs from our answer, give both.
10. `link`: the same question on the web page, with the robot in 3D. Give it to the person; it also fits under an answer in a forum.

No robot has been built from these limits yet. They fit five public cases that we knew before; with the wrong body, `dog8` for a spider, one of them came out too kind. How exact they are, and what each key means: [references/limits.md](references/limits.md). Leave a margin.
If it says no, try feet closer or shorter legs, less weight, a better supply or the next stronger servo with the same command before you advise a change.

**When to go on to `walk`** (minutes instead of seconds):

- `sinks`: not yet. Change servo, legs, weight or battery first; `walk` can only say DOES NOT WALK.
- `doubtful`: change something first. Of 25 such robots that we trained, 14 walked, none without problems. Run `walk` if the person cannot change anything, or wants to know for sure.
- `race`: yes, before somebody buys a set of servos, asks "will it walk?", or wants a gait, a sketch or a parts list. Use a `robot.json` with their sizes, not our default body. Of 79 such robots that we trained 74 walked, but only 39 without problems.
  With legs out to the side and feet that stay where they are: 22 of 22, 13 without problems.
- Not needed for a question about standing, amps, a regulator or a battery.
- `walk` counts on a supply that keeps the volts of the servo table. If `limits` says that the battery is too weak, a passed exam does not help. It also pulls the feet of a heavy spider or hexapod in and says so:
  the real robot has to stand like that too.

## The loop

1. **Write `robot.json`.** Start from the closest file in `robots/` (crab, dog, dog8, biped, spider, spider12, spider8, hexapod, hexapod12, lizard).
2. **`check robot.json`**, then open the PNG it writes and look. Is it the animal that was asked for? Do the feet reach the
   floor, do left and right match? Fix the drawing now: no search can repair a wrong body. It also prints where the weight is: servos, legs,
   trunk. The trunk's figure has to cover frame, battery and electronics; ask yourself whether it can. Then `limits robot.json --power "..."`: if it does not say `race`, change servo, legs, weight or battery first.
3. **`walk robot.json`** (on four cores about a minute for four legs, two to three for two or eight; more cores are faster). It prints a verdict and writes a folder.
   A gait that walks is then taught to go back, turn and step sideways, and tested with random commands.
4. **If there are problems, change the body, not the numbers in the report.** Each problem says what to change. Go back to 2.
   Two or three rounds are normal.
5. **`motors robot.json`** (about five minutes on four cores for a dog, longer for two or eight legs) when the person will build it or asks what to buy: it tries at most eight servos that
   people really use and that can hold the robot, and names the weakest one that WALKS in two exams. `--servos "SG90,MG90S,MG996R"` tries others, `--servos all` all of the table (half an hour and more). That is not always
   the lightest or smallest: it prints weight and size, and what is wrong with the servos that almost pass.
   STS and XL servos sit on a serial bus and need an adapter board; the Arduino sketch is written for the servo in `robot.json`, so set the chosen one there and `walk` again before handing over the sketch.
6. Show the person `robot.html` (3D, opens in a browser) and the video, and tell them the verdict with its problems, what it can steer,
   and what it needs for power. Give them `parts.md` if they want to build it.

Several designs or terrains? `walk` each into its own folder with `-o`, then `race folder1 folder2 ...` puts them side by side.

## What `walk` writes

- `robot.html`: the walk in 3D. `walk.mp4` or `walk.gif`: the video.
- `report.md`: the exam, what to fix, steering, power (current, regulator, battery packs with weight and minutes) and weights, with how much more it can carry.
- `parts.md`: shopping list, a ten-minute test for one servo, which servo goes on which channel or bus id, wiring in words, what to check before the first step. No prices.
- `arduino/NAME/NAME.ino`: the gait with setup and remote control, see below. Not written for a robot file that keeps its own motors: they do not speak hobby-servo.
- `controller.py`: the same in numpy, `act(model, data, forward=1, side=0, turn=0, go=1)`. `robot.xml`: the MuJoCo model.
- `gait.json`, `result.json`: all the numbers; `result.json` has `steering`, `power`, `weights` and `spare_kg`.

## What the verdict means

Every gait takes the exam. Limits and reasons: `validation/EXAM.md` in the repository.

- **DOES NOT WALK**: it falls in the ideal world; or falls by itself in more than half of 100 worlds with all faults at once (friction, weights, weak and soft servos, delay, loose
  gears, noise, a small nudge); or hardly moves; or cannot hold its own standing pose; or a servo averages more than 50% of its stall torque.
- **WALKS, WITH PROBLEMS**: it walks, but at least one thing is wrong. For example: fewer than 90 of the 100 worlds, falls when it stops, starts or turns, fails on 6 mm bumps,
  a servo above 36%, cannot get up, stands only with fresh servos, creeps, no weight left for the battery, parts that go through each other.
- **WALKS**: none of that.

Two lines of the report never change the verdict, but tell the person about them:

- **With cheap copies**: 40 worlds with servos that give 45-60% of the torque it counts with, and "works down to": how weak they may get. If few worlds pass, tell them to test one servo before
  buying the set, or to take a stronger one.
- **Can carry**: the extra weight that still passed.

**Gets up** starts from lying on its trunk, or from its lowest pose if the joints do not fold further. If it fails, somebody has to lift the robot into its pose, also after every fall.
Robots with fewer than four feet are not tested: somebody has to set them up.

## Test somebody's own controller: `exam`

```bash
itwalks.py exam robot.xml controller.py --servo MG90S
```

For a robot and a gait that this tool did not make. The controller is a file with `act(t, qpos, qvel, forward=1, turn=0)` that returns one joint target per motor in radians, 50 times a
second; or a `controller.py` or `gait.json` of this tool. `forward=0` must mean stand still. The robot walks towards +x. The exam replaces floor, gravity, friction and motors in the file and
lists what it replaced. `--keep-servo` believes the torques in the file instead. `--json` prints all numbers, `-o result.json` saves them. Exit code: 0 WALKS, 1 the other two, 2 bad input.
It runs the Python file it is given, so read a stranger's file first.

## The Arduino sketch

A new robot moves nothing until asked. Letters go over the serial port: Serial Monitor at 9600 baud, or a Bluetooth module such as an HC-05.

- **Setup**, robot in the air: `c` puts all joints to their middle, one leg after another. Screw the horns on so that it looks like the drawing. A number or `n` chooses a servo, `+` `-` trim it
  by half a degree, `t` moves it and says which way it should go, `f` reverses it, `p` lists all, `S` saves for good, `R` forgets, `x` leaves. With a PCA9685, `k` measures its clock.
- **Driving**: once a setup is saved it stands up leg by leg when it gets power, and waits: `w` forward, `s` back, `a`/`d` turn, `q`/`e` step left/right, `x` stop; `wa` is a curve; `o` servos off,
  `g` get up. The top of the sketch lists only what this robot can do.
- It stops 5 s after the last letter, on a low battery if that is wired, and lets go after a fall if it has a motion sensor. If a power dip left servos limp: `o`, then `g`.
- PWM servos turn 90 degrees each way at most: keep `range` inside that. DYNAMIXEL needs an OpenRB-150; an Uno or Mega with a DYNAMIXEL Shield does not work with this sketch.

## robot.json

Meters, kilograms, degrees. Everything is in the robot's own frame **in its standing pose**: x forward, y left, z up.
No part has a rotated frame. Joint angle 0 is the pose you draw.

```json
{
  "name": "dog", "about": "small four-legged dog", "servo": "MG996R", "color": "#f2b134", "travel": "forward",
  "body": [
    {"shape": "box", "size": [0.22, 0.09, 0.06], "mass": 0.45},
    {"shape": "sphere", "at": [0.14, 0, 0.05], "radius": 0.035, "mass": 0.05}
  ],
  "limbs": [
    {"name": "fore", "mirror": true, "at": [0.09, 0.06, 0], "links": [
      {"axis": "roll",  "to": [0, 0.03, 0], "range": [-30, 30]},
      {"axis": "pitch", "to": [-0.05, 0, -0.075]},
      {"axis": "pitch", "to": [0.045, 0, -0.085], "foot": {"shape": "sphere", "radius": 0.013}}]},
    {"name": "hind", "mirror": true, "at": [-0.09, 0.06, 0], "links": ["... the same three links ..."]}
  ]
}
```

- `body`: shapes that make up the trunk. `box` and `ellipsoid` take `size` (full lengths), `sphere` takes `radius`,
  `cylinder` and `capsule` take `radius` + `length`, or `from` + `to`. `at` places, `rotate` turns, `"ghost": true` is decoration
  (eyes, ears). **Include the battery and electronics in `mass`**; without `mass`, parts weigh as 3D prints.
- `limbs`: chains of links. `at` is where the limb meets the body. `"mirror": true` adds the twin on the other side (y becomes -y).
- each link: a servo turns about `axis` at the start of the link, and the link runs to `to`, an offset from its start.
  `axis`: `roll` turns about x, `pitch` about y, `yaw` about z, or give `[x, y, z]`. Without `to` it is a second servo at the same
  spot. Also `range` (degrees, must contain 0), `radius`, `servo`, `foot` or `extra` shapes, `color`, `mass`.
- `"on": "spine1"` attaches a limb to an earlier link (limb name + link number) instead of the body: tails, bending spines.
- `travel`: `forward`, `left`, `right`, `backward`. A crab goes `left`.
- `servo`: a name from the table, such as SG90, MG90S, MG996R, DS3218, STS3215 or XL330 (some 70 in all: look it up with `itwalks.py servo NAME`), or
  `{"torque": N*m, "speed": rad/s, "mass": kg}` (add `"bus": "feetech"` or `"dynamixel"` for a serial-bus servo). Its weight is added for you at each joint. For a few bus servos there is no sketch, `servo` says so.
- `servo_test`: what the person's own servo lifted, like `"300 g at 4 cm"`. It replaces our torque for `servo`.
- An unknown key is an error, so that a misspelled `mass` cannot pass unnoticed. For remarks use `name` or `about`, on any part.
- Parts that overlap as drawn do not touch in the simulation. That is fine at a joint. A guard drawn through a leg is not: the exam reports parts that sink more than 3 mm deeper.

What makes a body walk: feet outside the trunk's outline, low trunk, thighs and shins of similar length with bent knees,
and per leg one joint that swings the foot along the travel direction and one that lifts it. A leg pointing sideways (spider, crab, hexapod)
swings with `yaw` and lifts with `roll`; a leg pointing down (dog) swings and lifts with two `pitch` joints. A two-legged robot needs
flat box feet, hip `roll`, and ankles with `pitch` and `roll`.

## Existing robots

`walk my_robot.xml` or `walk my_robot.urdf` takes MuJoCo and URDF files as they are. If the file has no torque limits, add `--servo STS3215`.
Read the notes it prints, they are also in the report: where the motor speeds came from (a URDF's `velocity` counts; without one it assumes 20 rad/s), and that the weight stays as in the file. `--servo`
and `motors` do not change the weight of an imported robot, so the person has to correct the masses. Feet without grip, or motors that pull harder one way than the other, are listed as problems.

## Options worth knowing

- `--terrain slope:10`, `stairs:0.02`, `rough:0.015` (degrees or meters)
- `--walks 40000`: longer search, worth it when the verdict says fragile. `--seed 1`: another try. The same seed gives the same gait.
  A gait that is not sturdy gets up to two more tries by itself, the last one twice as long, so a bad body takes about four times as long as a good one: let it finish.
  Do not lower `--threads`.
- `--max-load 1`: speed above all. The default 0.33 keeps servos cool and costs more than half the speed (dog: 0.22 m/s, not 0.55). Use it only when the person wants
  the fastest walk in simulation or a short sprint: expect DOES NOT WALK as the verdict, because the servos cook, and a robot with that verdict learns no steering.
  With 0.45 the dog got WALKS, WITH PROBLEMS at 0.29 m/s.
- `--servo-test "300 g at 4 cm"`: the person tested one servo with a weight on an arm (`parts.md` says how): compute with that instead of the listing. Ask for this
  before they buy the full set; cheap copies can have half the listed torque.
- `--imu` / `--no-imu`: whether the gait may use a motion sensor. Default: only robots with fewer than four feet.
- `--no-steer`: skip the steering, a few seconds faster.
- `--start folder/gait.json`: continue from an earlier gait after a small change.

## Telling the person

- Say **WALKS**, **WALKS, WITH PROBLEMS** or **DOES NOT WALK** as the tool did, and pass every problem on. Do not turn a problem into a footnote.
- It is a simulation: loose gears, delay, weak motors and weak copies are tested, but flexing parts and dragging cables are not. "It earned a prototype",
  never "it will work". No robot has been built from it yet.
- Steering: say what the `Steers` line says, also what the robot did not learn. Two-legged robots turn slowly, above all
  while they walk; robots with four or more feet mostly get every direction.
- Power: currents, minutes and battery weights are estimates from data-sheet stall currents. Pass on the whole range, and tell them to test one servo first.
  If the report says the battery does not fit into the trunk's weight, that is a real problem: put the true mass into `body` and `walk` again.
- Motors are modelled with their torque falling to zero at the no-load speed: in `robot.xml` that is the joint `damping`.
- The Arduino sketch has only been compiled on a computer and run against simulated servo pulses and commands, never on a real board. Tell them to hold the robot in the air on the first run
  and to go through the setup (`c`) first.
- Speeds here are lower than an unconstrained simulation gives, on purpose: gaits that would cook the servos are rejected.
