# pup: WALKS

It walks in simulation, stays up when the world changes, and no servo is overloaded.

| | |
|---|---|
| Speed | 0.08 m/s (0.75 m in 10 s; with all faults at once typically 0.74 m) |
| Weight, joints | 0.32 kg, 8 servos (8x MG90S) |
| Learned in | 76 s, 10008 walks tried |
| Battery | 2.9 to 5.2 V at 2.2 A on average while it walks: 57 to 100% of the strength (4 AA NiMH cells, straight to the servos) |
| All faults at once | kept walking in 98 of 100 worlds (0 fell before the nudge, 2 after it) |
| Stop, go | 40 of 40 stayed up |
| Bumps of 6 mm | kept walking in 39 of 40 worlds |
| Holds its pose | 100% of the worlds, 100% at 70% strength (lower figure of a floor with and without grip) |
| Gets up | from its lowest pose, 84% of its height (the joints do not fold further): slippery floor 100%, grippy 100%; at 70% strength 100%, 100% |
| Hottest servo | FL_hip at 28% of stall torque walking; RL_knee at 23% standing |
| With cheap copies | (45-60% of the torque counted here) kept walking in 27 of 40 worlds, hottest servo at 52% of what it can really do (it would overheat in minutes); works down to 70% of it without falls or overheating |
| Can carry | 0.06 kg on the trunk (44 of 48 worlds with all faults) |
| Finer physics | 0.76 m in 10 s |
| Loose gears | 0.08 m/s with 2 degrees of play in every servo; 0.08 m/s with 4 degrees of play in every servo |
| Shove it survives | 0.3 m/s in the ideal world, in at least 29 of 32 tries from eight sides |
| Sensor | none needed |
| Steers | back 0.06 m/s; it did not learn to step sideways or turn; 64 of 64 rides with random commands stayed up |

All faults at once means: friction 0.5-1.2, part masses ±20%, servos at 44% to 100% of their strength, 0-40 ms delay, 2 degrees of play in every gear, sensor noise,
a crooked start and a nudge of 0.2 m/s from a random side, all in the same world.
The heat of the servos is an estimate: it rests on our rule for the inertia inside a servo, which no maker states: with twice as much, the hottest servo of one robot in our tests went from 27% to 50%.


## Power

You named the supply: 4 AA NiMH cells, straight to the servos. The exam counted with it.

| | |
|---|---|
| It gives the servos | 2.9 to 5.2 V at 2.2 A on average while it walks: 57 to 100% of the strength |
| Current while walking | 1.8 to 2.7 A on average, 2.6 to 3.3 A at the hardest moment, counted at 5 V |
| All servos blocked at once | 5.6 A |
| Walks for | about 16 to 81 minutes, with a poor and with a good one of this supply |

These are estimates: current is taken as proportional to torque, with stall current from the data sheet. Standing up, a blocked leg or a fall draw more than walking: measure before you trust it.

## Files

- `robot.html`: the walk in 3D, one file, opens in any browser
- `walk.mp4`: the walk as a video
- `arduino/pup/pup.ino`: the gait for real servos, with remote control over the serial port
- `parts.md`: what to buy, which servo goes on which channel, how to wire it
- `robot.xml` and `controller.py`: the same in MuJoCo and numpy
- `gait.json`, `result.json`: all the numbers

This is a simulation. Loose gears, delay, weak motors and slippery floors are tested, but parts do not bend and cables do not drag,
and a servo can be worse than its label in more ways than these. A robot that fails here will very likely fail on the bench; one that walks here has earned a prototype, not a guarantee.
