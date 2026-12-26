# Forecast for Otto DIY (version 9, Nano, 4 SG90, 4 AA alkaline), 26 December 2026

Written before the file with the numbers of real robots was opened, and before any search for how Otto walks. Simulation only.
Drawing: `otto.json`, 285 g in all, hips 51 mm apart, feet 64 x 42 mm. itwalks 0.2.0 at commit 85c7ae5.
Command: `itwalks.py walk otto.json --no-imu --power "4 AA alkaline"`. The gait is the one that itwalks found, not the walk of the Otto library.

## Verdict

**WALKS, WITH PROBLEMS.** 100 of 100 worlds with all faults at once, none fell.

## Speed

| | cm/s |
|---|---|
| Ideal world | 5.1 |
| 100 worlds, median | 5.2 |
| Middle 80 of them | 5.1 to 5.3 |
| All of them | 4.0 to 5.4 |
| Another search (`--seed 1`), its median | 4.6 (4.2 to 4.8), verdict WALKS |
| MG90S instead of SG90, median | 5.2 (4.7 to 5.3), verdict WALKS |
| 250 g in all, median | 4.9 (3.7 to 5.0), verdict WALKS |
| 360 g with the gait for 285 g | 5.3 (3.9 to 5.4), 100 of 100 |

So: **about 5 cm/s, 4 to 5.5** for a gait of itwalks, 117 steps a minute, 2.6 cm a step, hips swinging 31 degrees to each side.
Friction from 0.15 to 1.0 changes it by less than a tenth in simulation.

**For any other walk of the same robot**, also that of the library: the body turns about the hip of the foot that stands, so one step is
51 mm x sin(swing of the hip to one side). At 31.5 degrees that gives 27 mm, the simulation made 26. Speed = steps per second x that. We expect a real Otto below this line,
because feet slip and gears are loose, not above it.

Back 5 cm/s, sideways 2 cm/s, turning on the spot 60 degrees a second.

## Are the servos strong enough

Yes, with much to spare. The hottest servo (a hip) works at 18% of its stall torque, standing takes 0%. With copies that have only 45 to 60% of the strength it kept walking in 40 of 40 worlds;
weaker than 70% they get hot. MG90S are not needed for strength.

Battery: 4 AA alkaline give 3.4 to 5.9 V at 0.9 A while it walks, 68 to 100% of the strength. That is enough for the servos. Old cells can fall so low that the Nano restarts if it hangs on the same cells.

## What would fail

1. Bumps: over 6 mm (a cable, the edge of a rug) it kept walking in 34 of 40 worlds.
2. A sudden change of command: 55 of 64 rides with random commands stayed up.
3. Getting up after a fall: not possible, two legs.
4. Turning is probably slower than the 60 degrees a second: that is the part which depends most on how the soles slide.
