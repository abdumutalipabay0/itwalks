# crab: WALKS

It walks in simulation, stays up when the world changes, and no servo is overloaded.

| | |
|---|---|
| Speed | 0.10 m/s (0.95 m in 10 s; with all faults at once typically 1.05 m) |
| Weight, joints | 0.41 kg, 12 servos (12x SG90) |
| Learned in | 21 s, 2136 walks tried |
| Battery | 2.3 to 5.2 V at 2.9 A on average while it walks: 46 to 100% of the strength (4 AA NiMH cells, straight to the servos) |
| All faults at once | kept walking in 100 of 100 worlds (0 fell before the nudge, 0 after it) |
| Stop, go | 40 of 40 stayed up |
| Bumps of 6 mm | kept walking in 40 of 40 worlds |
| Holds its pose | 100% of the worlds, 100% at 70% strength (lower figure of a floor with and without grip) |
| Gets up | from its lowest pose, 63% of its height (the joints do not fold further): slippery floor 100%, grippy 100%; at 70% strength 100%, 100% |
| Hottest servo | mid_hip_R at 32% of stall torque walking; front_hip_L at 16% standing |
| With cheap copies | (45-60% of the torque counted here) kept walking in 26 of 40 worlds, hottest servo at 68% of what it can really do (it would overheat in minutes); works down to 90% of it without falls or overheating |
| Can carry | 0.16 kg on the trunk (46 of 48 worlds with all faults) |
| Finer physics | 0.96 m in 10 s |
| Loose gears | 0.10 m/s with 2 degrees of play in every servo; 0.10 m/s with 4 degrees of play in every servo |
| Shove it survives | 0.8 m/s or more in the ideal world, in at least 29 of 32 tries from eight sides |
| Sensor | none needed |
| Steers | back 0.10 m/s; it did not learn to step sideways or turn; 64 of 64 rides with random commands stayed up |

All faults at once means: friction 0.5-1.2, part masses ±20%, servos at 70-100% of their strength, 0-40 ms delay, 2 degrees of play in every gear, sensor noise,
a crooked start and a nudge of 0.2 m/s from a random side, all in the same world.


## Good to know

- The weight stays as in the file. If its motors do not weigh 9 g each like the SG90, correct the masses.

## Power

You named the supply: 4 AA NiMH cells, straight to the servos. The exam counted with it: 2.3 to 5.2 V at 2.9 A on average while it walks: 46 to 100% of the strength. The table is for a supply that is still to be bought: a lithium pack with a regulator.

| | |
|---|---|
| Servo voltage | 5 V |
| Current while walking | 2.1 to 3.7 A on average, 3.4 to 4.6 A at the hardest moment |
| All servos blocked at once | 7.2 A |
| Regulator | 5 V, at least 6 A continuous |
| Battery | 2 lithium cells in series (2S), 19 W on average, up to 4 A |

| Pack | Weight | Walks for | Must deliver |
|---|---|---|---|
| 2S 500 mAh | about 40 g | about 10 min | 8.6C |
| 2S 1000 mAh | about 70 g | about 19 min | 4.3C |
| 2S 1500 mAh | about 100 g | about 29 min | 2.9C |
| 2S 2200 mAh | about 140 g | about 42 min | 2C |
| 2S 3300 mAh | about 200 g | about 63 min | 1.3C |
| 2S 5000 mAh | about 290 g | about 95 min | 0.9C |
| 2S 8000 mAh | about 470 g | about 152 min | 0.5C |

These are estimates. Current is taken as proportional to torque, with stall current from the data sheet; the range comes from what
servos of this type draw just to turn, and the regulator is sized for its upper end; 85% regulator efficiency, 1.5 W for the controller, 130 Wh per kg of battery and 80% of its charge used. Packs that would have to give more than 15C are left out.
Standing up, a blocked leg or a fall draw more than walking: measure before you trust it.

## Files

- `robot.html`: the walk in 3D, one file, opens in any browser
- `walk.mp4`: the walk as a video
- `arduino/crab/crab.ino`: the gait for real servos, with remote control over the serial port
- `parts.md`: what to buy, which servo goes on which channel, how to wire it
- `robot.xml` and `controller.py`: the same in MuJoCo and numpy
- `gait.json`, `result.json`: all the numbers

This is a simulation. Loose gears, delay, weak motors and slippery floors are tested, but parts do not bend and cables do not drag,
and a servo can be worse than its label in more ways than these. A robot that fails here will very likely fail on the bench; one that walks here has earned a prototype, not a guarantee.
