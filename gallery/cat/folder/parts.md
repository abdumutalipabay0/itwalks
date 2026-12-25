# Parts for cat

From the simulation: 8 servos, 0.36 kg. Everything about current, minutes and battery weight is an estimate, and no robot has been built from
this list yet. Buy one servo first and test it as described below, before you buy the others.

## Shopping list

| Part | How many | Notes |
|---|---|---|
| MG90S servo | 8 + 1 spare | with horns and screws; first only one, for the test below, then the others from one batch |
| Controller: Uno, Nano, Mega, ESP32 or Raspberry Pi Pico | 1 | the servos plug straight into its pins; no servo board |
| 4 AA NiMH cells | 1 | as you named it; at the hardest moment it has to give about 3 A |
| Holder for 4 AA cells | 1 | with firm contacts and thick leads: thin springs cost volts |
| Fuse and switch | 1 each | about 5 A, in the plus wire, close to the battery |
| Capacitor | 1 | 1000 uF, 16 V or more, across the servo supply |
| Charger for NiMH cells | 1 | not one for lithium |
| Resistors 10 kOhm and 10 kOhm | optional | so that the sketch notices a low battery, see Wiring |
| 5 V supply for the controller | 1 | a small step-up/step-down converter of its own (1 A), so that a servo jerk cannot reset it: these cells fall too low for an ordinary regulator |
| Bluetooth serial module (HC-05) | optional | to steer from a phone |

Also wire that carries the current, plugs, screws, and the printed or cut parts of the body. Leave out what your own design already has.

The simulation counted with the supply that you named, 4 AA NiMH cells, straight to the servos: 3.0 to 5.3 V at 2.0 A on average while it walks: 61 to 100% of the strength.

The simulation counted 362 g for the whole robot, as in your file. If the finished one weighs more, put the real figure into the file and run `walk` again. In the simulation it still walked with 36 g more on the trunk.

## Test one servo first (ten minutes)

Listings are often kinder than the servo, and copies can have half the torque. A stick, a clamp, a bottle of water and a kitchen scale tell you.

| Servo | Arm | It should lift | Enough for this robot | Must hold for ten minutes |
|---|---|---|---|---|
| MG90S | 4 cm | 300 g | 180 g | 69 g |

1. Screw a light, stiff stick to the horn and mark the arm length on it, measured from the middle of the shaft.
2. Clamp the servo to the edge of a table, shaft level. Use the supply and the voltage that the robot will get, plug only this servo into place 0 of the wiring table (the first joint), upload `arduino/cat/cat.ino` with the Arduino IDE, open its Serial Monitor (9600 baud) and send `c`. Now put the horn on so that the stick points away from the table, a little below level.
3. Hang the bottle at the mark and send `t`: the servo moves 30 degrees up and comes back. If it goes down, send `f`. Begin with half the weight of the third column and add water until it no longer comes up past level. Do not let it push against a weight it cannot lift for more than a second or two, and let it cool in between.
4. Weigh the bottle: the heaviest that it still lifted counts. If that is less than the fourth column, do not buy more of this servo.
5. Give your own result to itwalks, for example `walk robot.xml --servo MG90S --servo-test "210 g at 4 cm"`. It then computes with your servo instead of our table.
6. Hang on the weight of the last column, stick level, for ten minutes. Warm is fine; too hot to touch means that this servo will not last in this robot.

## Which servo goes where

| Joint | Servo | Uno, Nano | Mega | ESP32 | Pico |
|---|---|---|---|---|---|
| FL_hip | MG90S | pin 2 | pin 2 | pin 13 | GP2 |
| FL_knee | MG90S | pin 3 | pin 3 | pin 18 | GP3 |
| FR_hip | MG90S | pin 4 | pin 4 | pin 19 | GP6 |
| FR_knee | MG90S | pin 5 | pin 5 | pin 23 | GP7 |
| RL_hip | MG90S | pin 6 | pin 6 | pin 25 | GP8 |
| RL_knee | MG90S | pin 7 | pin 7 | pin 26 | GP9 |
| RR_hip | MG90S | pin 8 | pin 8 | pin 27 | GP10 |
| RR_knee | MG90S | pin 9 | pin 9 | pin 32 | GP11 |

## Wiring

1. Battery plus to the fuse, then the switch.
2. Servo plugs: the brown or black wire is ground, the red one plus, the third the signal. The signal goes to the pin in the table, and nothing else from the servo goes to the controller.
3. Plus (behind fuse and switch) and minus of the battery to the red and black wires of all servos, over a rail or a terminal strip with thick wire. Servo current must not run through the controller, its 5 V pin or a breadboard.
4. A wire from the ground of the servo supply to a ground pin of the controller: without it the signals mean nothing.
5. The controller's own 5 V supply: its input to battery plus (after the switch) and minus, its output to the 5V pin of the controller (VIN on many ESP32 boards, VSYS on a Pico) and to ground. Check with a meter that it gives 5 V, and take its plus wire off the controller while a USB cable is plugged in.
6. If you want the low-battery stop: battery plus (after the switch) to the 10 kOhm resistor, its other end to pin A0 and to the 10 kOhm resistor, that one to ground. Then set `BATTERY_PIN = A0` in the sketch. Never connect the battery to a pin without them.
7. Capacitor across the servo supply, stripe to minus.
8. All grounds together: battery, controller.
9. Bluetooth module, if used: its TX to the controller's RX, its RX through a divider to TX. Unplug it while you upload.

## Check before the first step

- Measure the supply with a meter before any servo is connected: these servos take 6 V at most, and it gives up to 5.6 V when fresh.
- Move every joint by hand through its whole range: nothing may rub, no cable may pull tight.
- Robot in the air. Upload `arduino/cat/cat.ino` with the Arduino IDE. Serial Monitor at 9600 baud. The new sketch moves nothing by itself. Send `c`: all joints go to their middle, one leg after another.
- Screw the horns on so that the robot looks like the drawing. Then go through the servos with `n`: `+` and `-` put each one straight, `t` moves it and says which way it should go, `f` reverses it.
- `S` saves this for good, also when you upload a new gait for the same robot. `x` leaves the setup, and the robot stands.
- First walk in the air, one hand on the switch: send `w`. It stops by itself 5 s after the last letter. Then on the floor, on something that is not slippery.
- After a minute feel the servos. Too hot to touch means stop.
