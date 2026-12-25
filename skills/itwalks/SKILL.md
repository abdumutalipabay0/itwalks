---
name: itwalks
description: Checks a small legged robot (robot dog, quadruped, spider, hexapod, crab, lizard, biped) in a physics simulation before anyone buys parts, and finds the likely fault when a built one misbehaves. Use it when somebody plans, buys for or repairs a walking robot with servos, for example will it walk, are MG996R or 20 kg servos strong enough, how heavy can it be, what can it carry, how many amps, which battery, BEC or buck converter, can I run it from 4 AA, two 18650 or a 2S LiPo; or it can't stand or lift itself up, legs give way or drag, servos jitter, stall, get hot or burn, the Arduino, ESP32 or Raspberry Pi resets when it moves; or they want a gait, a walking Arduino sketch, a parts list, or a test of their own MuJoCo or URDF robot or walking controller. Not for wheels, drones, robot arms or full-size humanoids.
license: MIT
---

# itwalks

You design the robot. This tells you what would fail before somebody buys parts, or where to look first when a built robot fails.
It knows what you cannot know from memory: what cheap servos really lift, what a battery gives under load, whether a body stands and walks.

```bash
uv run scripts/itwalks.py --help          # path is relative to this file; uv fetches Python and the packages
```

Without uv: Python 3.11 or newer (the `python3` of macOS is 3.9: look for `python3.12`), a virtual environment, `pip install mujoco numpy pillow`. Below, `itwalks.py` stands for this.

## First, without the tool

1. **Read what they gave you**: sketch, config, robot file, parts list. A leg that twitches or moves wrong and a sketch at hand: look for the bug before you blame the power ([diagnose.md](references/diagnose.md) lists the usual ones).
2. **Answer their own sum.** In a step one foot carries up to half of the weight with 4 or 6 legs, a quarter with 8. That times the distance along the floor to the servo that lifts the leg gives kg cm. A servo should really have 2 to 3 times that.
3. **Check their figures**: 18 servos of 55 g are 1 kg before there is a body.
4. **Somebody else's robot**: for a code project read its README, config and calibration. For a kit look up the payload, on more than one page before you say that there is none.

If that answers the question, stop there. One run is enough to confirm a servo, a weight or a battery.

## Then the tool

| They | Run | Pass on |
|---|---|---|
| **plan it**: servo, weight, amps, battery, what to buy | `limits` (seconds) | dangers, `by_hand`, `change`, one of `supplies`, `test_one` |
| **built it**, and it sinks, shakes, resets, gets hot, falls, or a leg is weak | `diagnose` (seconds) | `before`, `dangers`, `causes` with their tests, the one `question` |
| ask **"will it walk?"**, want a gait, a sketch, a parts list | `limits`, then `check`, `walk`, `motors` (minutes) | the verdict with every problem, `robot.html`, the video, `parts.md` |
| have **their own robot file or controller** | `exam robot.xml controller.py --servo MG90S`, or `walk my.urdf --servo STS3215` | the metres, the verdict, `own_file` |
| ask about one servo | `servo "mg 996"` | strength, how it was measured, the link |

```bash
itwalks.py limits dog --servo MG996R --weight 2 --leg 0.14 --power "2S LiPo 2200 mAh 25C, 6 V 10 A BEC" --json
itwalks.py limits hexapod12 --servo "SG90, MG90S, MG996R" --weight 1.2 --feet 0.07 --json
itwalks.py diagnose hexapod --servo MG996R --power "4 AA" --symptom "it shakes when it stands" --tried "new cells" --json
```

- **Body**: their `robot.json`, or the closest built-in one, chosen by how the legs stand. Under the body: `dog` (12 servos), `dog8`, `biped`. Out to the side: `hexapod` (18), `hexapod12`, `spider12` and `spider8` (4 legs),
  `spider` (8 legs, 24), `crab`, `lizard`. Other leg counts: `hexapod-8legs`. Published robots: `sesame`, `spotmicro`.
- **`--servo`**: a name, a strength (`"20kg"`), or what one really lifted (`"MG996R 600 g at 10 cm"`). Several with commas: a table. Without it our servo counts.
- **`--weight`**: the total in kg, battery and servos included. **`--carry`**: a load on top.
- **`--feet`**, for legs out to the side: how far a foot stands from the servo that lifts its leg, in m. **`--leg`**, for legs under the body: upper plus lower leg, in m.
- **`--power`**: what feeds the servos and what sits between, in their words. **`--count 9`**: this supply feeds only 9 of them.

Run with what you have; what you leave out is ours and stands in `ours`. Ask one question, the one that decides: what feeds the servos, how far out the feet stand, or `question.ask`.

## How to read it

- `max_kg.race` is an **edge**, never a target: at the edge one of five did not walk in simulation. Say "keep well under", never "fine up to", and give `by_hand.times` beside it. Around 1 is no margin.
- `level`: `sinks`, `doubtful` (stands, walking is doubtful), `race` (worth a try with `walk`). With `--power` read `supply.level` and `supply.alone` instead. `drops`: it goes down when it walks. `alone`: the same on steady volts.
- `supply.verdict`: `ok`, `tight`, `no`, `danger`. It counts the servos only: a Raspberry Pi on the same wires can still reset. Null, or a supply that it cannot read, is no all-clear.
- `posts` true: do not pass on `max_kg`, `copies` or `chart`.
- A real robot of the same kind, in `real` or in [limits.md](references/limits.md), counts more than the simulation.

## How to answer

- **Danger first.** Never suggest a test with power on before it is fixed. With a lithium battery always name fuse, wires and charger.
- **Free changes first**: feet closer, wires, calibration, own supply for the controller. Then one purchase. Keep a plan that works, and keep to their limits: no LiPo means another line of `supplies`.
- **Try a change before you advise it**: run the command again with it. If nothing within their limits passes, say so.
- **Write the test out**: which weight, which arm, how long, what counts as passed. "Test one first" is no step.
- **A leg that does not follow**: body on a box, then range, horn and calibration of every joint, the lower one too. Balance and strength come after that.
- **Ranges stay ranges**, estimates stay estimates. Say where a strength comes from: `measured`, `similar`, `listed` (only the seller says so) or `yours`.
- **Never "it will work", never "the cause is"**: "worth a prototype", "look here first". It is a simulation; no robot has been built from it yet.
- `exam` runs the Python file it is given: read a stranger's file first.
- End with `link`: the same question on the web page, in 3D.

## Read when needed

| File | When |
|---|---|
| [limits.md](references/limits.md) | a key of `limits` is unclear, or somebody asks how sure it is |
| [diagnose.md](references/diagnose.md) | a sketch to check, volts measured, or a key of `diagnose` |
| [robot-json.md](references/robot-json.md) | before you write a `robot.json` |
| [walk-and-exam.md](references/walk-and-exam.md) | before `walk`, `motors`, `exam`, `race`, and to tune somebody's own gait |
| [sketch.md](references/sketch.md) | before you hand over the Arduino sketch, or when asked about pins, boards, extra servos |
