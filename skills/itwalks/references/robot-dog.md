# The robot dog

A finished project for twelve servos, tested in simulation. If they ask: we know of nobody who has built one yet, so one leg first.

| Their servo | The dog |
|---|---|
| DS3235; DS3225 has the same case | thigh 100 mm, shin 105 mm, about 2.8 kg. With DS3225 or DS3218 a third regulator |
| DS3218 | the same case, the least strength: on those legs its knees get too warm just standing and it does not turn. `--set L1=90 L2=95 TILT=28 SWING=34 STRETCH=44`: WALKS, 0.19 m/s, turns 20 degrees a second |
| MG996R, MG995 | smaller: 80 and 85 mm, about 2.7 kg, at the edge of what these servos carry: with worn ones it does not always get up |
| RDS3218, RDS3225, RDS3235 | none: their second axle does not go into the thigh |

```bash
itwalks.py dog --servo MG996R -o my-dog
```

In the folder: `print/` (every part, and full beds in `print/plates/`), `build.md` with a picture for each step, `parts.md`, `arduino/`, `walk/`, `robot.xml`, `robot-dog-*.json`, and `dog.py`, which draws all of it. `AGENTS.md` there is the short guide for you.

## A change

```bash
itwalks.py dog my-dog --set L1=110 L2=115
```

It sets the numbers, then: check; print files, lists and guide; the old walk made right for the new body; its exam in 100 worlds; the program; the strength of every part; pictures. If the dog has lost its turns, it looks for another walk by itself. It ends with a table before and now, the parts to print again (also in `CHANGES.md`), and one line: all is well, or what is lost or does not hold, and what to try next. A no is a result: pass it on with the change that it names.

**Run it in the background, or allow 15 minutes.** 3 to 5 on a free laptop, 10 when it has to look for another walk. Tell the person the first lines meanwhile. One change at a time in a folder. The files of the last good dog wait in `before/`: stopped, or not good, and you set the old numbers again, then they are back in a second.

- **Longer legs:** `L1` and `L2`. What came out for the DS3235, each with 150 g on the deck:

  | `L1`, `L2` | Back above the floor | What came out |
  |---|---|---|
  | 100, 105, as delivered | 223 mm | WALKS, 0.25 m/s, turns 57 degrees a second |
  | 110, 115 | 239 mm | WALKS, 0.24 m/s, turns 61 |
  | 120, 125 | 255 mm | WALKS, 0.22 m/s, turns 49. The longest that we would build |
  | 130, 135 | 271 mm | WALKS, WITH PROBLEMS: just standing, two knees take 41% of what blocks them and get too warm |

  Every part holds in all four. Your run may differ a little.
- **A smaller printer:** `--set BED=180`, seconds. Full beds and the stand are made for it. Hull, lid and drawer stay too large under 210 mm: somebody else prints these three (250 g), and only after the first leg moves.
- **Another servo with the same case:** `--set SERVO=DS3225`. Any other: a line in `CASES` in `dog.py` with the measures of its case, a line in `SIZES`, then `itwalks.py dog my-dog`.
- **A camera, a Raspberry Pi:** `--set MINE=window_camera` or `MINE=raspberry_pi`; both at once with a comma. What to buy and how to build them comes into `parts.md` and `build.md`; `pi_drive.py` runs on the Pi and gives a phone the picture and a pad to steer. Something else: a short function in `own.py`.
- **Only looking:** `--quick` stops after check and files. `--look` draws the dog, `--look compare` the dog before and now, `--look thigh` a part, `--look inside` the open dog: 10 to 40 seconds each. More steps at a time with `--quick`, then once without it.
- **They measured their horn** on the first test piece: `--set HORN_HEIGHT=46.2`.

## The program

Nobody compiles anything. The person plugs the ESP32 into the computer, opens [flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html) in Chrome or Edge and presses one button. After a change they first drop `robot-dog-*.json` from the folder on that page: without it they get the dog as it was delivered. Then the phone sets the dog up: it moves one servo after the other, they tap what moved.

`arduino/` has the same walk as a sketch, for whoever wants to read or change it.

## Without this tool

The finished folders are also downloads: [DS3235.zip](https://abdumutalipabay0.github.io/itwalks/dog/DS3235.zip), [MG996R.zip](https://abdumutalipabay0.github.io/itwalks/dog/MG996R.zip). `itwalks.py dog FOLDER` works on them too, and makes the page and the folders on top new as well.
