# A robot dog from twelve standard servos

![The dog](pictures/hero.webp)

You print this dog on a 3D printer, screw it together and drive it with your phone. You need a 3D printer, twelve servo motors, an ESP32 board, a battery and screws: the [shopping list](parts.md) has every part, with prices. Begin with one leg: two servos are enough for it.

![Print, screw together, plug in anywhere, load the program, drive](pictures/way.webp)

1. **Print the parts.** The [list](parts.md) says what to print, and in which order.
2. **Build the dog.** The [guide](build.md) has 17 steps with pictures. The servo plugs go in anywhere.
3. **Load the program.** Connect the ESP32 board to your computer with a USB cable, open [flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html#dog-ds3235) and press the button.
4. **Set it up with your phone, and drive.** One leg moves after the other, and you tap the leg that moved. Then the phone helps you to set the legs straight.

| | |
|---|---|
| Size | 346 mm long, 239 wide, back 223 above the floor, 142 of free space below. Thigh 100, shin 105 |
| Weight | 2.8 kg with battery, 1.3 kg of it printed |
| Servos | 12 x DS3235. DS3225 fits too, but needs a third regulator: take [its shopping list](ds3225/parts.md) and [its guide](ds3225/build.md). MG996R: a smaller dog, ready in [mg996r/](mg996r/) |
| Walk | 0.25 m/s; it also walks back and sideways, and turns: [film](walk.mp4), [report](walk/report.md) |
| To buy | about 640 dollars with filament and a spare servo, 370 of it for the first leg and all electronics; 38 more if you have no charger: [list](parts.md) |
| To print | 111 hours at 60 mm/s for the dog, 127 with test pieces and helpers. No supports. A bed of 210 x 210 mm is enough; a smaller one prints all but body, lid and drawer: `BED` in `dog.py` |
| To build | [17 steps with pictures](build.md): two weekends at the bench, two to three weeks on the calendar |

<img src="pictures/walk.webp" width="49%" alt="Walking"> <img src="pictures/joint.webp" width="49%" alt="A joint">
<img src="pictures/inside.webp" width="49%" alt="Inside"> <img src="pictures/exploded.webp" width="49%" alt="Apart">

## How it is made

- **Every joint is held on both sides**: a metal horn on the servo, a ball bearing opposite. A leg is three hard parts, their covers and a foot.
- **It is made to fall.** Soft rings on hips and knees touch the floor first, and the blow goes past servos and bearings. If a fall is too hard, by our calculation a shin breaks first: five screws and three hours of printing.
- **It walks softly.** The blows on the knee servos are less than half of what the first walk had, and it is faster.
- **It rests.** Standing warms the knees as much as walking. So it lies down after a minute without a command, and when its battery is low.
- **You get everywhere.** Battery out with a quarter turn, shin off with five screws, electronics on one tray under the deck, a whole leg off with twenty.
- **One Python file draws it**, checks it, and writes print files, shopping list, guide and model. Say to your agent *"make me this dog for the servos that I have"* or *"mount my camera on it"*, and in minutes it has all of that again.

## Change it

To an agent with the skill itwalks one sentence is enough, *"longer legs"*, *"mount my camera"*: [AGENTS.md](AGENTS.md) tells it how. Yourself: you need [uv](https://docs.astral.sh/uv/) and the whole project, not only this folder. Change a number at the top of `dog.py`, then `uv run change.py`. It checks, writes all files new, finds and examines a walk for the new body, writes the program, asks whether every part holds, and says which parts to print again: a few minutes. The single steps:

`dog.py` begins with the numbers: servo, legs, body, battery, grid, colors. Below, every part has a short function of its own. Change something, then:

```bash
uv run dog.py check          # 15 seconds: does anything meet, can it be put together and printed, does every insert have a wall
uv run dog.py look thigh     # look at the part
uv run dog.py                # all files new: print, robot.xml, URDF, shopping list, guide
uv run dog.py strength       # 15 minutes: does every loaded part hold, in the walk, in a fall, on its side
```

Other weight or other legs? Then it needs an exam, and perhaps a new walk:

```bash
itwalks.py walk robot.xml --servo DS3235 --power "3S LiPo 2200 mAh 50C, two 6 V 10 A BEC" --board pca9685 --phone --start walk/gait.json --walks 0 -o new      # the exam for the walk that it has
python gentle.py walk/gait.json soft.json                                      # not good enough? The same walk, softer for the knees and right for the new body. Then the exam with --start soft.json
python program.py new                                                          # into walk/ and arduino/
python loads.py                                                                # the loads for `strength`
```

The first line also writes `new/robot-dog-DS3235.json`. Drop it on [flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html), or give it to the phone: •••, *Another robot, or a new walk*.

- **A camera, a Raspberry Pi:** write `MINE = ["window_camera", "raspberry_pi"]` in `own.py`, then `uv run change.py`. The window has a round opening and four posts for a Raspberry Pi Camera Module 2 or 3; what to buy and how to build both comes into list and guide. On the Pi, [pi_drive.py](pi_drive.py) gives your phone the picture and a pad to steer. Another sensor: draw `window()` with its holes and print only that, it clicks in. The cable has a free way into the body.
- **A dog that acts by itself:** with the camera and the Pi on the dog, start [follow_ball.py](follow_ball.py) on the Pi. The dog looks for an orange ball, walks to it, stops about 40 cm in front of it and follows when the ball rolls away. It is one short file, so it is also a good start for a program of your own.

  ![The dog walks after an orange ball; in the corner is what its camera sees](https://raw.githubusercontent.com/abdumutalipabay0/itwalks/main/assets/follow-ball.webp)
- **Something on top:** M3 every 20 mm. 150 g are counted in, 590 g more still walk.
- **Another battery:** `BATTERY`. **Another servo:** a line in `CASES`. **Another size of leg:** `SIZES`.
- It needs `manifold3d`, a small package that uv fetches by itself, and no CAD program.

## Files

| | |
|---|---|
| `print/` | every part as STL, lying the right way, with count, color and settings in its name; `print/plates/` full beds in the order of the guide |
| `robot.xml`, `robot.urdf`, `mesh/` | for MuJoCo and others, with the weights from the slicer |
| `walk/` | the walk: `gait.json`, `controller.py`, the 3D page, and the report of its exam in the simulation: 100 of 100 hard worlds |
| `arduino/` | the source for those who want it: this dog as an Arduino sketch, with a PCA9685 or with the servos on the pins of the ESP32 |
| `NOTES.md` | where every number comes from, how strong each part is, how warm it gets, what nobody knows yet |
| `shapes.py` `bench.py` `strength.py` `guide.py` `studio.py` | drawing, checking, stress, papers, pictures: `dog.py` calls them |
| `change.py` `news.py` | everything new after a change, and what it says about it |
| `gentle.py` `loads.py` `motion.py` `program.py` `film.py` | walk, loads, collisions in motion, Arduino sketch, film. They need `mujoco` |
| `own.py` `pi_drive.py` `follow_ball.py` | your own parts; the page to steer with, for a Raspberry Pi on the dog; the dog follows an orange ball by itself |

If you build one, we would love to hear how it went: [tell us](https://github.com/abdumutalipabay0/itwalks/issues).
