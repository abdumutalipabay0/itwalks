# dog-MG996R: WALKS, WITH PROBLEMS

It walks in simulation, but fix what is listed below before you build it.

**Needs servos that lift at least 1100 g at 8 cm on 6 V: test one first. We count 1200 g for the MG996R; tests of a similar one gave 1035 to 1260 g.**

| | |
|---|---|
| Speed | 0.17 m/s (1.73 m in 10 s; with all faults at once typically 1.62 m) |
| Weight, joints | 2.80 kg, 12 servos (12x MG996R) |
| Learned | by itwalks, then made softer for the knees with `gentle.py` |
| Battery | 5.5 to 5.9 V at 6.8 A on average while it walks: 89 to 99% of the strength (3S LiPo 2200 mAh, through 2 x BEC 6 V 10 A) |
| All faults at once | kept walking in 98 of 100 worlds (0 fell before the nudge, 2 after it) |
| Stop, go, turn | 40 of 40 stayed up |
| Keeps its line | typically turns 5 degrees to the left in 10 s; in 8 of 10 worlds between 21 to the right and 19 to the left |
| Bumps of 6 mm | kept walking in 40 of 40 worlds |
| Holds its pose | 100% of the worlds, 100% at 70% strength (lower figure of a floor with and without grip) |
| Gets up | from its lowest pose, 63% of its height (the joints do not fold further): slippery floor 100%, grippy 100%; at 70% strength 38%, 62% |
| Hottest servo | FL_knee at 24% of stall torque walking; RR_knee at 34% standing |
| With cheap copies | (45-60% of the torque counted here) kept walking in 30 of 40 worlds, hottest servo at 55% of what it can really do (it would overheat in minutes); passes down to 90% of it |
| Servos must lift | 1100 g at 8 cm (MG996R, counted with 1200 g): test one first |
| Can carry | 0.28 kg on the trunk (47 of 48 worlds with all faults) |
| Finer physics | 1.71 m in 10 s |
| Loose gears | 0.17 m/s with 2 degrees of play in every servo; 0.17 m/s with 4 degrees of play in every servo |
| Shove it survives | 0.3 m/s in the ideal world, in at least 29 of 32 tries from eight sides |
| Sensor | none needed |
| Steers | back 0.11 m/s, sideways 0.07 m/s, turns 35 deg/s; 64 of 64 rides with random commands stayed up |

Expect less from a real one: next to films of two robots the simulation was 1.5 times too fast (a spider) and 3 to 6 times (an Otto, whose feet never leave the floor); for a third, a Bittle, it fitted. The spread over the changed worlds does not cover this.

All faults at once means: friction 0.5-1.2, part masses ±20%, servos at 69% to 99% of their strength, 0-40 ms delay, 2 degrees of play in every gear, sensor noise,
a crooked start and a nudge of 0.2 m/s from a random side, all in the same world.
The heat of the servos is an estimate: it rests on our rule for the inertia inside a servo, which no maker states: with twice as much, the hottest servo of one robot in our tests went from 27% to 50%.

## What to fix

- It gets up from its lowest pose only with fresh servos and a full battery, not at 70% of their torque. Stronger servos or less weight.

## Good to know

- It stands with its feet 28% closer to the hips than drawn: with the legs that wide, the servos would get too warm just standing. The parts stay as drawn, only the angles differ.
- The horns do not go on in the pose that you drew: the program takes the middle of each joint's range. FL_knee at -20 degrees, not 0; and 3 more. For horns in that pose, let each range reach equally far to both sides of it.

## Power

You named the supply: 3S LiPo 2200 mAh, through 2 x BEC 6 V 10 A. The exam counted with it.

| | |
|---|---|
| It gives the servos | 5.5 to 5.9 V at 6.8 A on average while it walks: 89 to 99% of the strength |
| Current while walking | 5.7 to 8.0 A on average, 10.1 to 11.8 A at the hardest moment, counted at 6 V |
| All servos blocked at once | 24 A |
| The regulator has to give | at least 14 A continuous |
| Walks for | about 13 to 34 minutes, with a poor and with a good one of this supply |

These are estimates: current is taken as proportional to torque, with stall current from the data sheet. Standing up, a blocked leg or a fall draw more than walking: measure before you trust it.

## Files

- `robot.html`: the walk in 3D, one file, opens in any browser
- `../arduino/`: the gait for real servos, with remote control over the serial port and a page for the phone (an ESP32 opens its own WiFi; not yet tried on a real one)
- `../parts.md`: what to buy, which servo goes on which channel, how to wire it
- `robot.xml` and `controller.py`: the same in MuJoCo and numpy
- `gait.json`, `result.json`: all the numbers

This is a simulation. Loose gears, delay, weak motors and slippery floors are tested, but parts do not bend and cables do not drag,
and a servo can be worse than its label in more ways than these. A robot that fails here will very likely fail on the bench; one that walks here has earned a prototype, not a guarantee.
