# `walk`, `motors`, `exam`, `race`: does it walk?

Read this before you run one of these commands, and again before you explain a verdict. They take minutes, `limits` takes seconds: run `limits` first.

## When `walk` is worth the minutes

By the `level` that `limits` gives:

- `sinks`: not yet. Change servo, legs, weight or battery first; `walk` can only say DOES NOT WALK.
- `doubtful`: change something first. Of 25 such robots that we trained, 14 walked, none without problems. Run `walk` if the person cannot change anything, or wants to know for sure.
- `race`: yes, before somebody buys a set of servos, asks "will it walk?", or wants a gait, a sketch or a parts list. Use a `robot.json` with their sizes, not our default body. Of 79 such robots that we trained 74 walked, but
  only 39 without problems. With legs out to the side and feet that stay where they are: 22 of 22, 13 without problems.
- Not needed for a question about standing, amps, a regulator or a battery.

`walk` counts on a supply that keeps the volts of the servo table. If `limits` says that the battery is too weak, a passed exam does not help.
It also pulls the feet of a heavy spider or hexapod in and says so: the real robot has to stand like that too.

## The loop

1. Write `robot.json` ([robot-json.md](robot-json.md)), run `check robot.json` and look at the picture, then `limits robot.json --power "..."`.
2. `walk robot.json`: on four cores about a minute for four legs, two to three for two or eight; more cores are faster, and on a single thread it took five to seven minutes. Say so before you start. It prints a verdict and writes the folder `NAME-walk` (`-o` for another one).
   A gait that walks is then taught to go back, turn and step sideways, and tested with random commands.
3. If there are problems, change the body, not the numbers in the report. Each problem says what to change. Then `check` and `walk` again. Two or three rounds are normal.
4. `motors robot.json` when the person will build it or asks what to buy: about five minutes on four cores for a dog, longer for two or eight legs. It tries at most eight servos that people really use and that can hold the robot,
   and names the weakest one that WALKS in two exams. `--servos "SG90,MG90S,MG996R"` tries others, `--servos all` all of the table (half an hour and more). That is not always the lightest or smallest: it prints weight and
   size, and what is wrong with the servos that almost pass.
   STS and XL servos sit on a serial bus and need an adapter board. The Arduino sketch is written for the servo in `robot.json`, so set the chosen one there and `walk` again before you hand over the sketch.
5. Show the person `robot.html` (3D, opens in a browser) and the video. Tell them the verdict with its problems, what it can steer, and what it needs for power. Give them `parts.md` if they want to build it.

Several designs or terrains: `walk` each into its own folder with `-o`, then `race folder1 folder2 ...` puts them side by side.

## What `walk` writes

- `robot.html`: the walk in 3D. `walk.mp4`, or `walk.gif` without `ffmpeg`: the video.
- `report.md`: the exam, what to fix, steering, power (current, regulator, battery packs with weight and minutes) and weights, with how much more it can carry.
- `parts.md`: shopping list, a ten-minute test for one servo, which servo goes on which channel or bus id, wiring in words, what to check before the first step. No prices.
- `arduino/NAME/NAME.ino`: the gait with setup and remote control, see [sketch.md](sketch.md). Not written for a robot file that keeps its own motors: they do not speak hobby-servo.
- `controller.py`: the same in numpy, `act(model, data, forward=1, side=0, turn=0, go=1)`. `robot.xml`: the MuJoCo model.
- `gait.json`, `result.json`: all the numbers; `result.json` has `steering`, `power`, `weights` and `spare_kg`.

## What the verdict means

Every gait takes the exam. Limits and reasons: `validation/EXAM.md` in the repository.

- **DOES NOT WALK**: it falls in the ideal world; or falls by itself in more than half of 100 worlds with all faults at once (friction, weights, weak and soft servos, delay, loose gears, noise, a small nudge); or hardly moves;
  or cannot hold its own standing pose; or a servo averages more than 50% of its stall torque.
- **WALKS, WITH PROBLEMS**: it walks, but at least one thing is wrong. For example: fewer than 90 of the 100 worlds, falls when it stops, starts or turns, fails on 6 mm bumps, a servo above 36%, cannot get up, stands only with
  fresh servos, creeps, no weight left for the battery, parts that go through each other.
- **WALKS**: none of that.

Two lines of the report never change the verdict, but tell the person about them:

- **With cheap copies**: 40 worlds with servos that give 45-60% of the torque it counts with, and "works down to": how weak they may get. If few worlds pass, tell them to test one servo before buying the set, or to take a stronger one.
- **Can carry**: the extra weight that still passed.

**Gets up** starts from lying on its trunk, or from its lowest pose if the joints do not fold further. If it fails, somebody has to lift the robot into its pose, also after every fall.
Robots with fewer than four feet are not tested: somebody has to set them up.

## How to tell it

- Say the verdict in the tool's own words and pass every problem on. Do not turn a problem into a footnote.
- Put the metres beside it, in plain words. DOES NOT WALK can also mean "it goes 4 m in 10 s and cooks its servos": then say that, and which rule it breaks.
- It is a simulation: loose gears, delay, weak motors and weak copies are tested, flexing parts and dragging cables are not.
- Steering: say what the `Steers` line says, also what the robot did not learn. Two-legged robots turn slowly, above all while they walk; robots with four or more feet mostly get every direction.
- Power: currents, minutes and battery weights are estimates from data-sheet stall currents. Pass on the whole range, and tell them to test one servo first. If the report says the battery does not fit into the trunk's weight, that
  is a real problem: put the true mass into `body` and `walk` again.
- Speeds are lower than an unconstrained simulation gives, on purpose: gaits that would cook the servos are rejected.
- Motors are modelled with their torque falling to zero at the no-load speed: in `robot.xml` that is the joint `damping`.

## Somebody's robot file: MuJoCo or URDF

`walk my_robot.xml` or `walk my_robot.urdf` takes the file as it is. If it has no torque limits, add `--servo STS3215`. `limits` does not read these files.
Read the notes it prints, they are also in the report: where the motor speeds came from (a URDF's `velocity` counts; without one it assumes 20 rad/s), and that the weight stays as in the file. `--servo` and `motors` do not change
the weight of an imported robot, so the person has to correct the masses. Feet without grip, or motors that pull harder one way than the other, are listed as problems.

## Somebody's own controller: `exam`

```bash
itwalks.py exam robot.xml controller.py --servo MG90S
```

For a robot and a gait that this tool did not make. The controller is a file with `act(t, qpos, qvel, forward=1, turn=0)` that returns one joint target per motor in radians, 50 times a second; or a `controller.py` or `gait.json`
of this tool. `forward=0` must mean stand still. The robot walks towards +x. The exam replaces floor, gravity, friction and motors in the file and lists what it replaced: pass that list on. `--keep-servo` believes the torques in
the file instead. `--json` prints all numbers, `-o result.json` saves them. Exit code: 0 WALKS, 1 the other two, 2 bad input.
**It runs the Python file it is given, so read a stranger's file first.**
A controller with another signature needs a small wrapper with `act`, not a rewrite.

`own_file` in the answer has the two numbers that put the same servo into the person's own MuJoCo file: `forcerange` and `damping`. Give them these lines: a model without them walks on motors that do not exist.

### Tuning somebody's own gait

Change numbers before code, one at a time, and run `exam` after each (15 to 30 s). Where to start (it comes from one robot dog that was tuned twice, so take it as a start):

1. **A slower step rate.** A servo has less torque the faster it turns, so a quick step can fail where the same step walks slowly.
2. Shorter and lower steps, more feet on the floor at a time.
3. Straighter legs, feet closer to the servos that lift them, less weight.
4. Softer or stiffer position gains only after that. Then the next servo.

Keep their trot and their code. Give the numbers to change, the distance before and after, and the servo. If you tried a few settings only, say how many: that none of those passed does not mean that none can.
The advice under a verdict is written for gaits of this tool ("search longer" does not help a gait of their own).

## Options

- `--terrain slope:10`, `stairs:0.02`, `rough:0.015` (degrees or meters)
- `--walks 40000`: longer search, worth it when the verdict says fragile. `--seed 1`: another try. The same seed gives the same gait. A gait that is not sturdy gets up to two more tries by itself, the last one twice as long, so a
  bad body takes about four times as long as a good one: let it finish (`--once` turns this off). Fewer `--threads` only make it slower.
- `--max-load 1`: speed above all. The default 0.33 keeps servos cool and costs more than half the speed (our dog, one run each: 0.17 m/s, not 0.65). Use it only when the person wants the fastest walk in simulation or a short sprint: expect
  DOES NOT WALK as the verdict, because the servos cook, and a robot with that verdict learns no steering. With 0.45 the dog got WALKS, WITH PROBLEMS at 0.26 m/s.
- `--servo-test "300 g at 4 cm"`: the person tested one servo with a weight on an arm (`parts.md` says how): compute with that instead of the listing. Ask for this before they buy the full set; cheap copies can have half the
  listed torque.
- `--imu` / `--no-imu`: whether the gait may use a motion sensor. Default: only robots with fewer than four feet.
- `--no-steer`: skip the steering, a few seconds faster. `--no-video`: no video.
- `--start folder/gait.json`: continue from an earlier gait after a small change.
