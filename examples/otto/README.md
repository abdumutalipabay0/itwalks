# Otto DIY in itwalks

![Our drawing of Otto takes one step, in simulation](otto.webp)

For people who have an Otto: the printed robot with two legs, four SG90 servos, an Arduino Nano and four AA cells (printed parts of version 9).
Here is its body for the simulation, a walk that itwalks found for it, and the program for your Nano.

**Simulation only. This program has not run on a real Otto.** If you try it, [tell us](https://github.com/abdumutalipabay0/itwalks/issues/new?template=i-built-one.md) how many centimeters it walked in ten seconds. We know of nobody who has that number.

Our drawing from published numbers, not made or approved by Otto DIY ([ottodiy.com](https://www.ottodiy.com)).

| File | What it is |
|---|---|
| `arduino/otto/otto.ino` | the program for the Nano, with the pins of an Otto |
| `robot.html` | the walk in 3D. Download it and open it in a browser |
| `otto.json` | the drawing: sizes, weights, servos |
| `gait.json` | the walk as numbers |
| `library_walk.py` | the walk of the Otto library as four sine waves, to compare |
| `forecast.md` | what we expected, written down before we looked for numbers of a real Otto |

## Try it on your Otto

Your own program is overwritten. Keep a copy, or the link to the [Otto library](https://github.com/OttoDIY/OttoDIYLib), to go back.

1. Leave the wiring as it is. The program expects left hip on pin 2, right hip 3, left foot 4, right foot 5. Other pins: change the list `PINS`, or `wiring` in `otto.json` and write the program again, see below.
2. Open `otto.ino` in the Arduino IDE and upload it. Open the Serial Monitor at 9600 baud. Nothing moves yet.
3. **Hold Otto in the air, legs free.** Run the servos from the cells: walking takes 0.7 to 1.2 A, more than a USB port has to give.
4. Send `c`. The four servos go to their middle, one after another, each at full speed: keep your fingers away. Otto should stand straight with flat feet, as after its usual assembly. If a joint is a little off: its number (0 left hip, 1 left foot, 2 right hip, 3 right foot), then `+` and `-`.
   Begin with five times `-` for each: 90 degrees in the Otto library are a pulse of 1472 us, our middle is 1500, and that makes 2.5 degrees.
5. For each joint send its number, then `t`. It moves, and the monitor says which way it should go. Wrong way? Send `f`. Do this for all four: with one servo the wrong way round it falls.
6. `S` saves: from then on Otto stands up by itself as soon as it gets power, one servo after another. `x` leaves the setup, `w` walks. Look at it in the air. It stops 5 seconds after the last letter, or with `x`.
7. Then on a flat, hard floor, with a hand beside it. `s` back, `a` and `d` turn. Give one command at a time.

## What the simulation says

WALKS, WITH PROBLEMS, on 4 AA alkaline cells:

- **5 cm a second.** In the 100 worlds of the exam, with slippery floors, weak servos and loose gears, 4.0 to 5.4. It fell in none.
- The servos are strong enough. The hardest-working one, a hip, uses 18% of its stall torque.
- Bumps of 6 mm, a cable or the edge of a rug: it kept walking in 34 of 40 worlds. We ask for 36.
- Joints that are off cost speed: with each joint up to 5 degrees wrong it made 4.7 instead of 5.2 in the middle, and in 8 of 200 worlds it hardly moved. Up to 8 degrees: in 37 of 200. So take your time for step 4.
- When commands change quickly it can fall: 55 of 64 rides stayed up.
- It cannot get up after a fall. Somebody has to set it on its feet.

With `--seed 1` the search found another walk, a little slower (4.2 to 4.8 cm a second), and this one got WALKS. With MG90S servos too: WALKS, 4.7 to 5.3.

## And a real Otto?

Nobody has measured one with our walk. So we gave the simulation the walk of the Otto library, and compared with a [video of Otto DIY](https://www.youtube.com/watch?v=VD6sgTo6NOY) from 2:08 on.

| | Simulation | Real, in the video |
|---|---|---|
| Walk of the Otto library, normal speed | 3.7 or 4.7 cm a second | **0.8 to 1.2 cm a second** |
| The body turns to each side | 25 or 32 degrees | roughly 13 degrees |
| Walk of itwalks, this folder | 5.2 cm a second | not measured |

Two numbers, because the library tilts the feet by 4 degrees and we do not know which way. The speed in the video comes from following the head in the pictures, with Otto's height of 119 mm as the ruler, and the turning from how wide its two visible sides look. One robot, a few seconds, one floor.

**So the simulation is three to six times too fast for that walk.** `forecast.md` was written before we saw the video, the two rows for the library were computed after it, with the same `otto.json` and nothing adjusted. What we know:

- In that walk both feet stay on the floor and rub. The soles rise about 1 mm in the simulation, and in the video one foot stands on its edge while the other is flat.
- Friction, loose gears, softer servos, the place of the battery: we changed each of them, and none brings the simulation down to the real speed.
- Servos with about 30% of the strength do: 0.7 or 1.3 cm a second, and the body turns 12 or 16 degrees. That is a hint, not a proof: we do not know the servos, the cells and the version of the program of the robot in the video.
- The walk in this folder lifts the feet by 8 to 12 mm, so it may lose less. With servos of 30 to 35% of the strength it made 1.9 to 3.4 cm a second in simulation and did not fall. **Count on less than 5.**

## A walk for exactly your Otto

Get itwalks as its [README](../../README.md#install) says. Then ask your agent:

> I have an Otto DIY with four SG90 and four AA cells. It weighs 270 g. Take examples/otto/otto.json from github.com/abdumutalipabay0/itwalks, put in my weight, and make me a walk and the program for my Nano with itwalks.

Or do it yourself, in a copy of the repository. It takes four to six minutes:

```bash
uv run skills/itwalks/scripts/itwalks.py walk examples/otto/otto.json --no-imu --power "4 AA alkaline"
```

`--no-imu` because an Otto has no motion sensor. The pins of an Otto stand in `otto.json`, under `wiring`, so the new program has them already. Which way each servo turns we do not know: step 5 finds it.

| You have | Change |
|---|---|
| Another weight | Weigh Otto with its cells. We count 285 g. Add or take the difference at `"mass": 0.094` in `otto.json` (kilograms). From 250 to 360 g the walk hardly changed |
| MG90S | `--servo MG90S` |
| Rechargeable cells | `--power "4 AA NiMH"` |
| A servo that you do not trust | Stick on the horn, 4 cm from the shaft: an SG90 should lift 320 g there, and 220 g are enough for this robot. Then `--servo-test "250 g at 4 cm"`, with your number |

The program of this folder again, for other pins say, without a new search (a second):

```bash
uv run skills/itwalks/scripts/itwalks.py sketch examples/otto/otto.json examples/otto/gait.json --power "4 AA alkaline"
```

To repeat the exam of the walk in this folder, in less than a minute (with `library_walk.py --trust` in place of `gait.json`: that of the library):

```bash
uv run skills/itwalks/scripts/itwalks.py exam examples/otto/otto.json examples/otto/gait.json --power "4 AA alkaline"
```

## Where the numbers come from

| What | Value | Source |
|---|---|---|
| Height, body, legs, feet, joints | 119 mm high, hips 51 mm apart, feet 64 x 42 mm | measured in the [print files of version 9](https://github.com/Open-Hardware-Leaders/OttoDIY/tree/master/3Dprint), to about 0.4 mm. The shapes here are our own boxes |
| Printed parts | 115 g together | the [project](https://github.com/Open-Hardware-Leaders/OttoDIY). Shared out by the volume of each part |
| Servos | 9 g each, 1.3 kg cm at 5 V | the table of itwalks: `servo SG90` names the tests |
| Four AA cells, boards, wires | 94 g and 40 g | our estimate, and so is where they sit |
| All together | 285 g | the sum. A [review](https://mia-cat.com/en/pet-robot/otto-diy-review/) says 250 to 300 g |
| How far the joints turn | hips 45, feet 55 degrees to each side | hips: our guess, so that the feet stay clear of each other. Feet: the library turns them that far |
| Pins, and the walk of the library | see above | the [Otto library](https://github.com/OttoDIY/OttoDIYLib). We took numbers, no code |

The black blocks at the joints are the servos as itwalks draws them. In a real Otto they are hidden in the body and in the legs.
