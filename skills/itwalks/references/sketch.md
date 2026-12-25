# The program for the board: setup and driving

Read this before you hand over `arduino/NAME/NAME.ino`, or when somebody asks how to set it up or drive the robot. `walk` writes the sketch; its top lists what this robot can do.

**Say this with it:** the sketch has only been compiled on a computer and run against simulated servo pulses and commands, never on a real board. On the first run hold the robot in the air, and go through the setup (`c`) first.

A new robot moves nothing until asked. Letters go over the serial port: Serial Monitor at 9600 baud, or a Bluetooth module such as an HC-05 (unplug it while you upload).

## How the servos are plugged in: `--board`

`walk` prints which of the two it took. Change it with `walk robot.xml --servo MG90S --board pca9685`, and look at the list `PINS` in the sketch: joint 0 first, `p` in the setup shows them.

| | When | Boards |
|---|---|---|
| `--board pins` | servos straight on the pins; taken by itself for up to 8 PWM servos | Uno and Nano up to 12 servos, ESP32 up to 13, Raspberry Pi Pico up to 16, Mega up to 24 |
| `--board pca9685` | servos on PCA9685 boards, 16 each; taken by itself for more than 8 | the same, over two wires |

- **The board never feeds the servos.** Their plus wire goes to the servo supply, and the minus of the supply and of the board are joined. That holds for both ways.
- Uno and Nano: the Servo library takes timer 1, so no `analogWrite` on pins 9 and 10.
- Bus servos (Feetech, DYNAMIXEL) sit on their own bus with an adapter; `--board` does not matter for them.

## When there is no sketch

The output says why. The usual reasons:

- The gait leaves the 180 degrees of a hobby servo: narrow `range` in the robot file, or draw the leg so that the middle of its travel is the middle of the servo.
- Played back on the computer, the sketch differs from `controller.py` by more than 1 degree in the median or 4 at worst. Then no file is written, on purpose: report it, do not repair the numbers by hand.
- A few bus servos have no driver (`itwalks.py servo STS3215` says so if it is one of them), and a robot file that keeps its own motors has no hobby servos at all.
- A gait of their own, from `exam`: you write the program. Take the setup below as a model, and compare its angles with `controller.py` over one full round before you hand it over.

`controller.py` needs only numpy: it is the way for a Raspberry Pi with a servo board. Nobody has tried it there yet.

## Setup, robot in the air

`c` puts all joints to their middle, one leg after another. Screw the horns on so that it looks like the view "Build" in `robot.html`. Then:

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

- **Extra servos** (head, gripper): the sketch does not move them. They fit on free channels or pins, with a few lines of their own. Count their weight in the body and their amps in the regulator.
- **Camera**: an Uno has neither the memory nor the speed for pictures, and an HC-05 or HC-06 is far too slow for video. Take an ESP32-CAM or a Raspberry Pi with a supply of its own; it need not talk to the sketch.
- DYNAMIXEL needs an OpenRB-150; an Uno or Mega with a DYNAMIXEL Shield does not work with this sketch.
- The sketch is written for the servo in `robot.json` or after `--servo`. Another servo: `walk` again with it.
