# Petoi Bittle

![Our drawing of a Bittle walks in the simulation](bittle.webp)

For owners of a Petoi Bittle or Bittle X: a drawing of the robot with its real weights, a walk that itwalks found for it, and a small program that turns such a walk into a skill for Petoi's own firmware.
The robot keeps its firmware, its calibration and its app.

**Simulation only. This walk has not run on a real Bittle.** The drawing is ours, from published numbers. It is not made or approved by Petoi.

## Put the walk on your robot

1. Hold the robot in the air or set its belly on a box, **legs off the ground**. Use the battery, not only USB.
2. In the Petoi Desktop App open the Skill Composer and press `Import`. A window with an example opens: press `Clear`, paste the text of [walk.txt](walk.txt), press `OK`. The app now shows 32 rows and `Gait`.
3. Switch `Gyro` off for this test, and press `Export`. The app asks where to save its file. (If it does not know you yet, it asks for your name and your place instead: then press `Export` once more.) Then it sends the table and the legs begin to move. ([Petoi's page about it](https://docs.petoi.com/desktop-app/skill-composer))
4. Watch one minute. Nothing may rub or hit, no servo may get hot. `Servo` in the app stops it, and so does the switch of the battery.
5. Then the floor: flat, not slippery, one hand beside it. With `Gyro` on or off: in the simulation both work.

These steps were read in the source code of the app and the firmware, not tried.

`walk.txt` is for a BiBoard (ESP32). On a NyBoard the rows may come at another pace, we have no number for that.

Did you try it? Ten seconds, a tape measure and a floor are enough. [Tell us](https://github.com/abdumutalipabay0/itwalks/issues) how far it came, also if it fell.

**Do not upload an Arduino sketch of itwalks to an assembled Bittle.** `walk` writes none for this drawing, and the line `wiring` in robot.json says why. Without that line you would get one for servos with 180 degrees whose horns go on in the standing pose.
Petoi's sit elsewhere: by the numbers in its firmware the front shoulders would jump 85 degrees away, the other joints 25. itwalks can be told where horns sit, but for that somebody has to know whether the servos of this robot turn 290 or 270 degrees
(the firmware has both) and which board it has, and then try it with the legs in the air. Nobody has.

## A walk for exactly your robot

Weigh it, and put your numbers into [robot.json](robot.json). From the folder of this repository, with Python 3.11 or newer and `pip install --require-hashes -r skills/itwalks/scripts/requirements.txt`:

```bash
python skills/itwalks/scripts/itwalks.py walk examples/bittle/robot.json --power "2S Li-ion 1000 mAh"
python examples/bittle/petoi.py bittle-walk
```

The one takes about three minutes and leaves `bittle-walk/robot.html`, the walk in 3D. The other writes `bittle-walk/petoi.txt` for the Skill Composer.

Our `walk.txt` came out of the same two commands with `"torque": 0.18` in robot.json: a walk that is learned with weaker servos can have something in reserve. Not every search gives one that is as sturdy. Try two or three (`--seed 1`, `--seed 2`),
and play each one also on a drawing with the other foot, next table. The exam does not do that by itself.

Or ask your agent, with the itwalks skill installed:

> Use itwalks. My robot is a Petoi Bittle X, drawn in examples/bittle/robot.json of github.com/abdumutalipabay0/itwalks. Mine weighs 290 g with a camera on its back. Find a walk for it and give me the table for Petoi's Skill Composer.

| Yours is different | Change |
|---|---|
| where the foot stands. Look from the side in the pose `balance`: we drew the middle of the toe 25 mm in front of the knee axis, another model has 20 | in both lower legs (`"axis": "pitch"` with a `foot`) write 0.0197 for 0.025 and -0.0444 for -0.0433, at `to` and in `foot` |
| more weight on the back | in `body` one more line: `{"shape": "box", "at": [0, 0, 0.034], "size": [0.04, 0.03, 0.02], "mass": 0.02}` (meters, kilograms) |
| no head (the older Bittle, 249 g) | take the lines from `servo of the neck` to the two `eyes` out of `body` |
| other servos | the numbers in `servo`: N m, rad/s, kg |
| you tested one servo | `--servo-test "500 g at 4 cm"` behind the `walk` command |

The walk of this folder in 3D, without a new search:

```bash
python skills/itwalks/scripts/itwalks.py exam examples/bittle/robot.json examples/bittle/gait.json --power "2S Li-ion 1000 mAh" -o bittle-page
```

## Try your own skill before the robot does

`petoi.py` also goes the other way: it plays a table as the firmware does, with its balance reflex, in 100 worlds with weak servos, loose gears and slippery floors.

```bash
PETOI=my-skill.txt python skills/itwalks/scripts/itwalks.py exam examples/bittle/robot.json examples/bittle/petoi.py --trust --power "2S Li-ion 1000 mAh"
```

`PETOI=InstinctBittleESP.h:trF` takes one of Petoi's gaits out of [its firmware](https://github.com/PetoiCamp/OpenCatEsp32-Quadruped-Robot/blob/main/src/InstinctBittleESP.h). Our drawing lets every joint turn 60 degrees from standing;
Petoi's crawl goes further, for that make `range` wider.

## Forecast beside reality

The forecast for our walk was made blind: what is known about the speed of a real Bittle lay in a sealed note until the forecast was written down, on 26 December 2026. For our walk there is still no real number. So we also played Petoi's gaits in the same model.
By then we knew the real numbers.

| | Real robot | Simulation only |
|---|---|---|
| Petoi's trot `trF` | about 17 cm/s, "a rough 50 cm in 3 s" ([one owner, one run](https://github.com/juye0nn/flybrainhack/pull/6)) | 17 cm/s on a perfect floor, with the balance reflex of the firmware. Without it the trot falls after 2 seconds |
| Does the trot stay up? | the owner mentions no fall, also in a run of 56 seconds with turns | **a miss:** it falls in 37 of 100 changed worlds, and in 19 our model of the battery gives up |
| Petoi's turn on the spot, `vtL` and `vtR` | 31 and 23 degrees a second (the same owner, motion sensor) | **a miss:** `vtL` does 37 on a perfect floor, but 11 in the middle of 100 changed worlds, from 0 to 28 |
| Petoi's walk `wkF` | not measured | 8 cm/s, up in all of 100 worlds |
| Our walk, `walk.txt` | **not tried** | forecast 15 to 22 cm/s. This one: 16 on a perfect floor, 18 in the middle of 100 changed worlds |

**One reason for the falls is our drawing.** The published models do not agree where the foot stands in the pose `balance`: 25 mm in front of the knee, as [in this one](https://github.com/ger01d/bittle-rl-controller) and in ours, or 20 mm,
as [in the other](https://github.com/MarcHesse/bittle-mujoco), whose author held a ruler to a real Bittle X. With 20 mm the trot falls in 6 of 100 worlds instead of 37, does 19 cm/s on a perfect floor and stays up there without the reflex too. But then the turn is still further off: 5 degrees a second.
So we do not know which one is right. If you own a Bittle, a ruler tells you.

That is why `walk.txt` is the walk that does not mind. The searches for the forecast had left six walks that passed. We played the tables of all six on both drawings, after the comparison, and took the only one that stayed up in all of 2 x 100 worlds. It also did with the battery 17.5 or 46 mm under the shoulders,
with servos of 0.18 N m instead of 0.29, without the reflex, without the head, and with 20 g on its back.

What the simulation says about the servos: the hottest one gives 24% of its listed strength on average with this table. The battery is the narrower part: about 3.3 A while it walks.

## Which number is from where

| What | Value | From |
|---|---|---|
| Weight | 273.5 g: battery 55, head with its servo 18.7, a servo 10.7, an upper leg 6, a lower leg 3.3, the rest 77 | a Bittle X on the scale of [bittle-mujoco](https://github.com/MarcHesse/bittle-mujoco) |
| Shoulders | 105 mm apart lengthwise, feet 66 mm apart across | the same, and [bittle-rl-controller](https://github.com/ger01d/bittle-rl-controller) |
| Upper leg, lower leg | 46 mm; 50 mm to the middle of a toe with radius 6 | the same two. Where the foot stands they differ, see above |
| Pose | all leg joints at 30 degrees in Petoi's count, `balance` in the firmware | shoulder 89 and knee 49 mm above the floor; measured by hand on the real one: 90 and 50 |
| Servo P1S | 3 kg cm, 0.07 s for 60 degrees, 1.5 A | [a shop](https://www.fabtolab.com/petoi-quadruped-robot-bittle-metal-servo-set-10-servos). We found no load test. That this is at 7.4 V is our guess |
| Pace of the table | 12.7 ms a row | waits of 11 ms in the firmware; a [recorded walk](https://github.com/masaharu432/opencat-gym-onboard/blob/main/docs/03-simulation-check.md) of 116 rows took 1.47 s |
| Height of the battery | 5 mm under the shoulders | read off [the side picture](https://github.com/PetoiCamp/OpenCat-Quadruped-Robot/blob/main/pyUI/resources/Bittle_Ruler.jpeg) in Petoi's app. The two models above have 46 and 17.5 mm: with these the searches found walks of 22 and 17 cm/s |

Not in the model: the spring in the upper leg, parts that bend, cables that drag. Where the knee touches the upper leg we have not checked; our walk keeps the knees between 0 and 69 degrees in Petoi's count, and the firmware's own poses go from -60 to 75.
