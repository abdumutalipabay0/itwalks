# Buying and building the cat

## Buy (you have the printer and eight MG90S)

Prices are guesses of mine, not looked up.

| Part | About |
|---|---|
| Arduino Nano or a copy, with USB cable | 6 |
| 4 AA NiMH cells and a charger | 20 |
| Holder for 2 x 2 AA cells, about 58 x 32 x 29 mm | 2 |
| Small switch for a 10 mm hole, 3 A or more | 2 |
| Bluetooth module HC-05, to drive it without a cable | 6 |
| Wire, 8 servo extension plugs or a small perforated board | 5 |
| Velcro strap 10 mm wide, thin rubber for the paws, glue | 4 |
| 8 screws 2.2 x 10 mm for head, tail and lid | 2 |
| **Sum** | **about 47 euros** |

*Added later by the makers of itwalks, not in the sum: a fuse of about 5 A with its holder, in the plus wire close to the battery, and a small converter that gives the Arduino its own 5 V. `parts.md` says where they go.*

PLA: about 90 g with all parts (calculated). Screws for servos and horns are in the servo bags.

## Print

| File | Times | Lies on |
|---|---|---|
| TEST_FIRST.stl | 1 | flat |
| body_1x.stl | 1 | its upper face; the windows for the servos are bridges of 25 mm |
| lid_1x.stl | 1 | its open side; the roof is a bridge of about 25 mm |
| head_1x.stl | 1 | the back of the head |
| tail_1x.stl | 1 | its side |
| thigh_left, thigh_right | 2 each | outer side |
| shin_left, shin_right | 2 each | outer side |

They lie the right way in the files. Drawn to print without support; nobody has sliced or printed them yet.

## Put it together

1. Print TEST_FIRST. The servo must slide in by hand, its screws must meet the ears, the plastic arm must lie flat in its bed. Too tight or loose: change `gap` or the measured sizes in `parts.py`, run it again (`python parts.py`, needs numpy).
2. Head and tail first: two screws each, from inside the body. The holes climb 30 degrees, so the screwdriver comes in through the open underside.
3. Hip servos from outside into the body, shafts towards head and tail ends, cables inwards. Knee servos from outside into the thighs, shaft at the lower end.
4. Screw a plastic arm into every thigh and shin, but do not put it on a servo yet.
5. Follow `arduino/cat/cat.ino` and `parts.md`: board wired, robot in the air, send `c`. Only now push the legs on as the view "Build" in `robot.html` shows, and screw them on through the large hole.
6. Glue rubber under the paws. Strap the battery on the back, the board in front of it, then the lid with four screws from below. For a new program the lid comes off.

Front and rear leg of one side can touch if both are turned to the ends of their travel towards each other. In its walk they do not. Take care when you move single servos in the setup.
