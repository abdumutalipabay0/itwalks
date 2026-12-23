---
name: itwalks
description: Design a legged robot from a description and find out whether it can walk before anyone builds it. Use when someone wants a walking robot, creature or legged mechanism (dog, spider, crab, hexapod, biped, lizard), wants to know which servos a legged robot needs or whether they will overheat, wants a gait for an existing MJCF or URDF robot, or wants an Arduino walking sketch. Learns the gait in about a minute on a laptop CPU with MuJoCo, tests it, and writes a 3D page, video, report and Arduino sketch. Not for wheels, drones, arms or full-size humanoids.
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

## The loop

1. **Write `robot.json`.** Start from the closest file in `robots/` (crab, dog, biped, spider, hexapod, lizard).
2. **`check robot.json`**, then open the PNG it writes and look. Is it the animal that was asked for? Do the feet reach the
   floor, do left and right match? Fix the drawing now: no search can repair a wrong body.
3. **`walk robot.json`** (20 s for four legs, one to five minutes for two). It prints a verdict and writes a folder.
4. **If there are problems, change the body, not the numbers in the report.** Each problem says what to change. Go back to 2.
   Two or three rounds are normal.
5. **`motors robot.json`** (2-3 min) when the person will build it or asks what to buy: it tries eight common servos
   and names the smallest one that works. STS and XL servos sit on a serial bus and need an adapter board; the Arduino sketch is
   written for the servo in `robot.json`, so set the chosen one there and `walk` again before handing over the sketch.
6. Show the person `robot.html` (3D, opens in a browser) and the video, and tell them the verdict with its problems.

Several designs or terrains? `walk` each into its own folder with `-o`, then `race folder1 folder2 ...` puts them side by side.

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
- `servo`: SG90, MG90S, MG996R, DS3218, STS3215, STS3215-12V, XL330-M288, XL430-W250, or
  `{"torque": N*m, "speed": rad/s, "mass": kg}` (add `"bus": "feetech"` or `"dynamixel"` for a serial-bus servo). Its weight is added for you at each joint.

What makes a body walk: feet outside the trunk's outline, low trunk, thighs and shins of similar length with bent knees,
and per leg one joint that swings the foot along the travel direction and one that lifts it. A leg pointing sideways (spider, crab, hexapod)
swings with `yaw` and lifts with `roll`; a leg pointing down (dog) swings and lifts with two `pitch` joints. A two-legged robot needs
flat box feet, hip `roll`, and ankles with `pitch` and `roll`.

## Existing robots

`walk my_robot.xml` or `walk my_robot.urdf` takes MuJoCo and URDF files as they are. If the file has no torque limits, add `--servo STS3215`.

## Options worth knowing

- `--terrain slope:10`, `stairs:0.02`, `rough:0.015` (degrees or meters)
- `--walks 40000`: longer search, worth it when the verdict says fragile. `--seed 1`: another try. The same seed gives the same gait.
  A robot that does not walk gets two longer tries by itself, so a failure can take a few minutes: let it finish. Do not lower `--threads`.
- `--max-load 1`: speed above all. The default 0.33 keeps servos cool and costs about half the speed. Use it only when the person wants
  the fastest walk in simulation or a short sprint; the report will then say that the servos overheat, and so should you.
- `--imu` / `--no-imu`: whether the gait may use a motion sensor. Default: only robots with fewer than four feet.
- `--start folder/gait.json`: continue from an earlier gait after a small change.

## Telling the person

- Say **WALKS**, **WALKS, WITH PROBLEMS** or **DOES NOT WALK** as the tool did, and pass every problem on. Do not turn a problem into a footnote.
- It is a simulation: no backlash, flexing parts, cables or weak servo clones. "It earned a prototype", never "it will work".
- Motors are modelled with their torque falling to zero at the no-load speed: in `robot.xml` that is the joint `damping`.
- The Arduino sketch has only been compiled and run against simulated servo pulses, never on a real board. Tell them to hold the robot in the air on the first run
  and to set `DIR` and `TRIM`.
- Speeds here are lower than an unconstrained simulation gives, on purpose: gaits that would cook the servos are rejected.
