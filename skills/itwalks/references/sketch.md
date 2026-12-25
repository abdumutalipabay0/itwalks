# The Arduino sketch: first setup and driving

Read this before you hand over `arduino/NAME/NAME.ino`, or when somebody asks how to set it up or drive the robot. `walk` writes the sketch; its top lists only what this robot can do.

**Say this with it:** the sketch has only been compiled on a computer and run against simulated servo pulses and commands, never on a real board. On the first run hold the robot in the air, and go through the setup (`c`) first.

A new robot moves nothing until asked. Letters go over the serial port: Serial Monitor at 9600 baud, or a Bluetooth module such as an HC-05 (unplug it while you upload).

## Setup, robot in the air

`c` puts all joints to their middle, one leg after another. Screw the horns on so that it looks like the drawing. Then:

| Letter | Does |
|---|---|
| a number, or `n` | chooses a servo, or the next one |
| `+` `-` | trims it by half a degree |
| `t` | moves it and says which way it should go |
| `f` | reverses it |
| `p` | lists all |
| `S` | saves for good; on boards that cannot remember it prints a line to paste into the sketch |
| `R` | forgets |
| `x` | leaves the setup |
| `k` | with a PCA9685: measures its clock |

## Driving

Once a setup is saved the robot stands up leg by leg when it gets power, and waits.

| Letter | Does |
|---|---|
| `w` `s` | forward, back |
| `a` `d` | turn left, right |
| `q` `e` | step left, right |
| `wa` | letters sent together add up: a curve to the left |
| `x` | stop |
| `o` | servos off |
| `g` | get up |

It stops 5 s after the last letter, and on a low battery if that is wired. It lets go after a fall if it has a motion sensor. If a power dip left servos limp: `o`, then `g`.

## Which board and servo

- PWM servos turn 90 degrees each way at most: keep `range` in `robot.json` inside that.
- The sketch drives PWM servos through PCA9685 boards, 16 servos each; `parts.md` says which servo sits where. On its own an Uno cannot do it: the Servo library stops at 12 servos (48 on a Mega).
- **Extra servos** (head, gripper): the sketch does not move them. They fit on free channels of the board, with a few lines of their own. Count their weight in `body` and their amps in the regulator.
- **Camera**: an Uno has neither the memory nor the speed for pictures, and an HC-05 or HC-06 is far too slow for video. Take an ESP32-CAM or a Raspberry Pi with a supply of its own; it need not talk to the sketch.
- DYNAMIXEL needs an OpenRB-150; an Uno or Mega with a DYNAMIXEL Shield does not work with this sketch.
- The sketch is written for the servo in `robot.json`. Another servo: change it there and `walk` again.
- There is no sketch for a few bus servos (`itwalks.py servo NAME` says so), nor for a robot file that keeps its own motors.
