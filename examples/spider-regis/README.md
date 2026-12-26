# A walk for Regis Hsu's spider robot (12 x SG90)

You have built the printed spider with four legs and twelve blue servos, from [Regis Hsu's design](https://github.com/regishsu/SpiderRobot) or one of its many copies ("SpiderBot", "quadruped spider robot").
Here is another walk for it: forward, back, sideways, turning, and curves, by letters over the serial port or Bluetooth. The program takes the pins, the servo directions and the 90 degree position of his code, so **horns and wires can stay as they are**.

**Simulation only. This program has not run on a real one.** It was compiled on a computer and played against simulated servo pulses. If you try it, [tell us what happened](https://github.com/abdumutalipabay0/itwalks/issues), above all if it failed.

![Left the walk found by itwalks, right the walk of the published program, both in simulation](walk.webp)

This is our own drawing from published numbers, not made or approved by Regis Hsu.

## Try it: ten minutes, legs off the ground

1. **Put the robot on a box or a cup, so that no foot touches anything.** Keep a hand on the switch.
2. Compare the list `PINS` in [spider-regis.ino](arduino/spider-regis/spider-regis.ino) with the wires. It has the pins of his code:

   | Leg | lift | knee | turn |
   |---|---|---|---|
   | right front | 2 | 3 | 4 |
   | right back | 5 | 6 | 7 |
   | left front | 8 | 9 | 10 |
   | left back | 11 | 12 | 13 |

   Copies differ. The "Robot LK" sketch has 3, 4, 2 for the right front, 6, 7, 5 behind it, 9, 8, 10 for the left front and 12, 11, 13 behind it. Its servo directions we do not know.
   Other pins: write them into `wiring` in [robot.json](robot.json), take out every `direction` that you do not know, and write the program again, see [below](#a-walk-for-exactly-your-robot). It takes a second.
3. Upload it to the Nano or Pro Mini with the Arduino IDE (unplug a Bluetooth module while you do). Open the Serial Monitor at 9600 baud. Nothing moves until you ask, but pin 13 is also the lamp of the board, so the left hind leg may twitch when the board starts.
4. Send `c`. One servo after another goes to its middle, each at full speed, so keep your fingers away: **legs straight out to the sides, upper legs level, shins straight down.** That is 90 degrees for all twelve servos in his program too.
   A leg stands somewhere else? Wrong pin, or its horn sits differently. Do not go on before this is right.
5. For each servo: `n` chooses the next one, `t` moves it and says which way it should go, `f` reverses it, `+` and `-` turn it by half a degree. `S` saves for good: from then on the robot stands up by itself as soon as it gets power, slowly, in about 4 seconds.
6. `x` leaves the setup, and it takes its standing pose. Still in the air, send `w`: it walks. `x` stops it, `o` switches the servos off.
7. Then a smooth, flat floor. `w` `s` forward and back, `a` `d` turn, `q` `e` sideways, `wa` a curve.

If it restarts or goes limp when it walks, that is the supply, not the walk: see below.

## What the simulation says

Two weights, because nobody whom we found has weighed one: two builders added up 390 and 475 g. Supply: two 18650 cells and a converter that really gives 5 V and 6 A.

| | 400 g | 475 g, same walk |
|---|---|---|
| Verdict | WALKS, in 100 of 100 worlds with weak servos, loose gears and slippery floors | WALKS, 98 of 100 |
| Speed forward | middle of these worlds 8.4 cm/s, 80 of 100 between 5.4 and 10.4 | 7.1 cm/s, between 4.7 and 9.1 |
| Hottest servo | 27% of its stall torque | 33% (our limit is 36%) |
| Back, sideways, turning | 5 cm/s, 4 cm/s, about 20 degrees a second | not tested, except turning: about 20 degrees a second |

What will probably give trouble:

- **The converter.** With a 3 A converter, as in the original parts list, itwalks says WALKS, WITH PROBLEMS, "only if the converter gives what its label says": 64 of 100. It expects 2.3 to 3.9 A on average, and measured boards sold as 3 A gave 1.2 to 2.7 A for long. (Written as `5 V 3 A BEC`, for a converter that keeps most of its amps: 70 of 100.) If yours resets, look here before anything else.
- **Weak copies of the SG90.** We count with 1.3 kg cm. With 45 to 60% of that only 22 of 40 worlds walked. Test one: 4 cm from the shaft it should lift 320 g.
- **Joints that are off.** With each joint up to 5 degrees wrong our walk made 6.5 instead of 8.4 cm/s in the middle, and in 13 of 200 worlds it hardly moved. Up to 8 degrees: 5.5, and 27 of 200. The published walk minds it less. So take your time with `+` and `-`.
- **Hind feet that hardly lift.** In the simulation the front feet rise 15 mm, the hind feet less than 2 mm, and they slide for a part of their way. Glue on the tips, a carpet or a door sill can stop it. Bumps of 6 mm were no problem in the simulation, on ground with bumps up to 10 mm a new search found no walk.
- **It is a trot.** Most of the time two feet are in the air; his program lifts one at a time. [One builder](https://github.com/CaipirUltron/SpiderBot/blob/main/docs/02_kinematics_and_gait.md) calculates that SG90 servos are too weak for that. In the simulation they stay cooler than with the published walk (27% against 43%), with the feet closer to the body. Nobody has tested it on a real one.

## Forecast beside reality

What itwalks says about our walk and about the converter was written down before anybody looked at the real numbers. The published walk was put through the exam after that. There was nothing to choose in it: places and times are those of his code.

| | itwalks | Real robot |
|---|---|---|
| **The published walk** ([written anew](published_gait.py) from its foot places), same robot | 4.7 cm/s, 80 of 100 worlds between 3.5 and 4.9 | **3.0 to 3.3 cm/s** |
| Our walk | 8 cm/s, from 5 to 10 | nobody has tried it |
| With a converter for 3 A | does not walk (since then we changed that rule, see below) | **walks.** His parts list has a [3 A converter](https://www.dfrobot.com/blog-403.html) |
| Amps, published walk | 2.4 to 3.9 on average | "almost 3A in full loading condition", he writes there |
| Hottest servo, published walk | 43% of its stall torque: too hot after some minutes | we found nobody who measured it |

The real speed is one measurement of one robot: we read the places of the feet in [a video by John Crombie](https://www.youtube.com/watch?v=wmmPD2v2RAA) (4:18 to 4:20; his robot has a slightly wider body and a changed program). With the errors of reading: 2.5 to 3.7 cm/s.

So for the same walk **the simulation is about one and a half times too fast** (1.3 to 1.9 with the errors above). The program asks for 4.35 cm/s. The simulated robot does what it is told, the real one made about three quarters of it. One part is time: a round took 2.0 s in the video and 1.84 s in the program.
The rest we cannot explain. We tried a very slippery floor (4.2 cm/s), servos with half the strength (4.1) and four times as stiff (3.9), and joints that are up to 8 degrees off (4.5 to 5.0). None comes down to 3.3. Frames that bend and feet that catch are not in the simulation.
We changed nothing about the speed to come closer. Expect our walk to be slower than 8 cm/s as well.

One rule did change, because this robot and others showed that it was wrong: a converter is a sure no only if a good one of its kind gives up too. Before, a middle one was enough. Both walks went from 0 to 64 of 100 worlds with that, and the reason stands in [EXAM.md](../../validation/EXAM.md).

## A walk for exactly your robot

Yours weighs something else, or has other servos or another battery. Ask your coding agent with the [itwalks skill](../../README.md):

> My robot is examples/spider-regis. It weighs 450 g with batteries, has MG90S servos and two 18650 with a 5 A converter. Find a walk for it and give me the program.

Or by hand, from the folder of this repository, about five minutes:

```bash
uv run skills/itwalks/scripts/itwalks.py walk examples/spider-regis/robot.json --power "two 18650, 5 V 6 A BEC" -o my-spider
```

- **Weight.** Put the robot with its batteries on a kitchen scale. In [robot.json](robot.json) change `mass` in the line "board, converter, wires ...": 0.0534 is right for 0.400 kg in all. With 0.450 kg write 0.1034.
- **Servo.** Add `--servo MG90S`. Our table gives the MG90S no more strength than the SG90, because measured copies differ so much, and it is heavier: 0.45 kg in all, WALKS, WITH PROBLEMS, 80 of 100 worlds. Measured yours? `--servo-test "300 g at 4 cm"`.
- **Supply.** Say after `--power` what you have.
- **Wider body** for a Nano shield: `at` of the two limbs is half the distance between the turning axes, in meters.

The new program fits your robot as it stands: `robot.json` has the pins, the directions and the 90 degrees of his code under `wiring`. After a change there, the program again without a new search:

```bash
uv run skills/itwalks/scripts/itwalks.py sketch examples/spider-regis/robot.json examples/spider-regis/gait.json --power "two 18650, 5 V 6 A BEC"
```

The 3D page of the walk in this folder, without a new search:

```bash
uv run skills/itwalks/scripts/itwalks.py exam examples/spider-regis/robot.json examples/spider-regis/gait.json --power "two 18650, 5 V 6 A BEC" -o spider-page
```

With `published_gait.py` instead of `gait.json` it examines the published walk.

## Which number is from where

| What | Value | From |
|---|---|---|
| Hips, a square | 71 mm | `length_side` in [his code](https://github.com/regishsu/SpiderRobot/blob/master/spider%20robot/spider_robot.ino) |
| Hip axis to lift axis, upper leg, shin | 27.5, 55, 77.5 mm | `length_c`, `length_a`, `length_b` there. The printed parts, measured: 27.6 and 55.2. One builder found 80 for the shin; our walk passes with that too |
| Standing | lift axis 50 mm high, foot 62 mm beside the hip | `z_default`, `x_default`. Our walk stands with the feet 6 mm closer |
| Belly | 28 mm below the lift axis | `z_absolute` |
| Pins, directions | table above | `servo_pin`, `polar_to_servo` |
| 90 degrees | a pulse of 1472 us | the Arduino Servo library. Our middle is 1500, so each servo is trimmed by -2.5 degrees |
| One degree | 11.1 us | itwalks; his program sends 10.3. Which one fits, your servo decides: `t` should turn a joint by 30 degrees. If it turns further or less, add `"travel"` to `wiring`: 194 is the scale of his program, 180 is ours |
| Body | 107.5 x 84 x 24.6 mm | measured on the printed parts |
| Printed parts | 128 g | their volume, as solid PLA |
| Whole robot | 400 g | an estimate between the sums of two builders |
| SG90 | 1.3 kg cm, 9 g | the table of itwalks: `itwalks.py servo SG90` |

`robot.json` has our own simple shapes. No file and no line of code of the original is in this folder. Licence of this folder: MIT, like the repository.
