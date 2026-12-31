# For agents: change this robot dog

Twelve servos, tested in simulation. `dog.py` draws every part. Change numbers or add a part, run one command, tell the person what came out.

```bash
itwalks.py dog . --set L1=110 L2=115      # change numbers and make everything new: 3 to 10 minutes. Run it in the background
itwalks.py dog . --set L1=110 --quick     # check and print files only: 10 seconds
itwalks.py dog . --look thigh             # a picture of a part; without a name: of the dog; compare: before and now
```

`itwalks.py` is in the skill itwalks. Not installed? `uvx --with "manifold3d==4.0.0" --from git+https://github.com/abdumutalipabay0/itwalks itwalks dog .` is the same. One change at a time in a folder. Stopped, or not good? Set the old numbers again, and the old files are back at once.

## The numbers, at the top of `dog.py`, in mm, grams, degrees

| | |
|---|---|
| `SERVO` | DS3235, DS3225 and DS3218 share one case. MG996R: a smaller dog |
| `L1` `L2` | thigh and shin of your servo in `SIZES`. With the DS3235 20 longer each still walks well |
| `TILT` `SWING` `FOLD` `STRETCH` `ROLL` | how it stands, and how far the joints go |
| `X` | half the distance from front to rear legs |
| `BED` | side of the printer's bed. Under 210: beds are packed for it, and hull, lid and drawer have to be printed elsewhere |
| `BATTERY` | length, width, height, weight. `PAYLOAD`: what the walk carries on the deck |
| `HORN_HEIGHT` | with `--set`: what the person measured on the first test piece |

Another servo: a line in `CASES` with the measures of its case, a line in `SIZES`, then run it.

## A holder for a camera, a Raspberry Pi, a sensor

`own.py` has three that pass the check: `raspberry_pi`, `window_camera`, `window_sonar`, with what to buy and how to build it; `pi_drive.py` lets the Pi steer. Take them with `--set MINE=raspberry_pi,window_camera`, or write a function like this beside them and name it in `MINE`:

```python
def lidar(d):
    """A round sensor, 70 mm wide, on four posts."""
    p = plate(d, (-46, -36), (46, 36))                     # lies on the deck, M3 screws near its corners, on the grid of 20 mm
    for x, y in ((-20, -26), (-20, 26), (20, -26), (20, 26)):
        p.shape += cyl((x, y, p.top - .1), (x, y, p.top + 8), 3.5) - cyl((x, y, p.top + 1), (x, y, p.top + 9), 1.05)
    return Part(p.shape, p.holes, things=[("lidar", cyl((0, 0, p.top + 8), (0, 0, p.top + 48), 35), 170)],
                buy=[("Screw M2.5 x 8, four", 2, "M2.5x8 screws", "For the sensor", None)], step="Screw the plate onto the deck, the sensor onto its posts.")
```

x forward, y left, z up. `box(a, b)`, `cyl(a, b, r)`, `prism(outline, from, to, "z")`; `+` joins, `-` cuts. In the front: cut `d.window()`, return it with `down="+x", instead="window"`.

`follow_ball.py` runs on the Pi and lets the dog follow an orange ball by itself. In it `see()` finds the ball in a picture and `decide()` says how to walk: change these two when the person wants something else.

## Tell the person

- the table and the last line, also a no or a loss (it turns worse) with the change it names; `pictures/before_after.webp`
- which parts to print again: `CHANGES.md` has the list
- print and build one leg first, it is tested in simulation only
- the program goes onto the ESP32 from the browser: `robot-dog-*.json` on <https://abdumutalipabay0.github.io/itwalks/flash.html>
