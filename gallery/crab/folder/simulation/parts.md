# Parts for crab

From the simulation: 12 servos, 0.41 kg. Everything about current, minutes and battery weight is an estimate, and no robot has been built from
this list yet. Buy one servo first and test it as described below, before you buy the others.

## What the walk and its program need

| Part | How many | Notes |
|---|---|---|
| SG90 servo | 12 | with horns and screws; first only one, for the test below, then the others from one batch |
| 16-channel PCA9685 servo board | 1 | address 0x40 |
| Controller: Arduino Uno, Nano or ESP32 | 1 | the sketch keeps its tables in flash, so an Uno is meant to be enough |

Everything else is in your own design. Its supply as you named it, 4 AA NiMH cells, straight to the servos, gives the servos 2.3 to 5.2 V at 2.9 A on average while it walks: 46 to 100% of the strength.

The simulation counted 409 g for the whole robot, as in your file. If the finished one weighs more, put the real figure into the file and run `walk` again. In the simulation it still walked with 164 g more on the trunk.

## Test one servo first (ten minutes)

Listings are often kinder than the servo, and copies can have half the torque. A stick, a clamp, a bottle of water and a kitchen scale tell you.

| Servo | Arm | It should lift | Enough for this robot | Must hold for ten minutes |
|---|---|---|---|---|
| SG90 | 4 cm | 320 g | 280 g | 100 g |

1. Screw a light, stiff stick to the horn and mark the arm length on it, measured from the middle of the shaft.
2. Clamp the servo to the edge of a table, shaft level. Use the supply and the voltage that the robot will get, plug only this servo into place 0 of the wiring table (the first joint) and send `c`. Now put the horn on so that the stick points away from the table, a little below level.
3. Hang the bottle at the mark and send `t`: the servo moves 30 degrees up and comes back. If it goes down, send `f`. Begin with half the weight of the third column and add water until it no longer comes up past level. Do not let it push against a weight it cannot lift for more than a second or two, and let it cool in between.
4. Weigh the bottle: the heaviest that it still lifted counts. If that is less than the fourth column, do not buy more of this servo.
5. Give your own result to itwalks, for example `walk crab.xml --servo SG90 --servo-test "220 g at 4 cm"`. It then computes with your servo instead of our table.
6. Hang on the weight of the last column, stick level, for ten minutes. Warm is fine; too hot to touch means that this servo will not last in this robot.

## Which servo goes where

Middle: the angle of the joint, in the numbers of `robot.xml`, at which its servo stands in the middle of its way. In this pose the horns go on.

| Joint | Servo | Board | Place | Middle |
|---|---|---|---|---|
| front_hip_L | SG90 | 0x40 | channel 0 | -10 degrees |
| front_knee_L | SG90 | 0x40 | channel 1 | 15 degrees |
| front_hip_R | SG90 | 0x40 | channel 2 | -10 degrees |
| front_knee_R | SG90 | 0x40 | channel 3 | 15 degrees |
| mid_hip_L | SG90 | 0x40 | channel 4 | -10 degrees |
| mid_knee_L | SG90 | 0x40 | channel 5 | 15 degrees |
| mid_hip_R | SG90 | 0x40 | channel 6 | -10 degrees |
| mid_knee_R | SG90 | 0x40 | channel 7 | 15 degrees |
| back_hip_L | SG90 | 0x40 | channel 8 | -10 degrees |
| back_knee_L | SG90 | 0x40 | channel 9 | 15 degrees |
| back_hip_R | SG90 | 0x40 | channel 10 | -10 degrees |
| back_knee_R | SG90 | 0x40 | channel 11 | 15 degrees |

## Wiring

1. Controller to the servo board: SDA to SDA, SCL to SCL, 5 V to VCC (3.3 V on an ESP32), ground to ground.
2. Your servo supply to the servo board's V+ terminal. V+ and VCC are different: never join them.
3. Servo plugs: the brown or black wire is ground. Servo current must not run through the Arduino or a breadboard.
4. All grounds together: servo supply, servo board, controller.

## Check before the first step

- Measure the servo supply with a meter before any servo is connected: it was counted with 2.3 to 5.2 V while it walks, a little more at rest.
- Move every joint by hand through its whole range: nothing may rub, no cable may pull tight.
- Robot in the air, Serial Monitor at 9600 baud. The new sketch moves nothing by itself. Send `c`: all joints go to their middle, one leg after another.
- Screw the horns on so that every joint stands in its middle: the column Middle above. Then go through the servos with `n`: `+` and `-` put each one straight, `t` moves it and says which way it should go, `f` reverses it.
- `S` saves this for good, also when you upload a new gait for the same robot. `x` leaves the setup, and the robot stands. Its standing pose is another one than the middle.
- First walk in the air, one hand on the switch: send `w`. It stops by itself 5 s after the last letter. Then on the floor, on something that is not slippery.
- After a minute feel the servos. Too hot to touch means stop.
