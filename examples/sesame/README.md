# Another walk for Sesame (8 x MG90S)

You have built [Sesame](https://github.com/dorianborian/sesame-robot), Dorian Todd's little robot with eight servos and a face, and it stands on your table.
Here is another walk for it: forward, back, sideways, turning and curves, steered from your phone. The program takes the pins, the directions and the pose "Stand" of Sesame's own firmware, so **horns and wires stay as they are**.

**Simulation only. This program has not run on a real one.** It was compiled on a computer and played against simulated servo pulses. If you try it, [tell us what happened](https://github.com/abdumutalipabay0/itwalks/issues/new?template=i-built-one.md), above all if it failed: does it walk, and how far in ten seconds?

![Left the walk found by itwalks, right the walk of the published firmware, both in simulation](walk.webp)

This is our own drawing from published numbers, not made or approved by the Sesame project.

**While it is on the robot you lose** the face, the emotes, Sesame's web page, its API and what you made in Sesame Studio. The screen stays dark. [Going back](#going-back) is one upload.

## Try it: ten minutes, legs off the ground

Ten minutes if you have uploaded Sesame's firmware to your board before. With a ready board from a kit it takes longer: the Arduino IDE comes first, with "esp32 by Espressif" in its boards manager.

| Your board | Program | Board in the Arduino IDE |
|---|---|---|
| Lolin S2 Mini, wired by hand | [arduino/sesame](arduino/sesame) | LOLIN S2 Mini |
| Sesame Distro Board V3.2, as in the kits | [distro-v3.2/arduino/sesame](distro-v3.2/arduino/sesame) | ESP32S3 Dev Module |
| V2 or V1 | [write it](#other-boards), it takes a second | |

1. **Before you overwrite anything:** did your board come with the firmware on it? We found no finished file of it to download, so save yours first, see [going back](#going-back). Did you set a `subtrim` for a servo? Write the numbers down.
2. Put both files of the folder, `sesame.ino` and `phone.h`, into one folder with the name `sesame`. In line 59 write your own WiFi password: everybody can read the one that stands there. Switch the battery off, plug in the cable, and upload with the same settings as Sesame's firmware (USB CDC On Boot: Enabled). It needs no library.
3. **Unplug the cable from the computer**, and put the robot on a cup so that no foot touches anything. On the S2 Mini the servos hang on the same 5 V wire as the USB port, and the port of a computer is too weak for them. On the V3.2 board people still argue whether it keeps battery and USB apart ([issue 97](https://github.com/dorianborian/sesame-robot/issues/97)), so never use both at once. Then switch it on with the supply that you always use. Nothing moves yet.
4. Join the WiFi `sesame` with your phone, stay connected although there is no internet, and open `http://192.168.4.1`.
5. Fingers away, and press **Stand up**. One servo after another jumps to its place: hips at 45 degrees, lower legs straight down. **That is Sesame's own Stand.** A leg stands somewhere else than before? Press "Servos off" and do not go on: wrong board, or wrong pin.
6. A leg is a little off, or you had a `subtrim`? **Set up**, then "All to the middle", which is Stand again. "Next servo" chooses, `-` and `+` turn it by half a degree. One degree of `subtrim` is about two presses. `+` and `-` are the plus and minus of `subtrim`. **Save**, then "Done, stand". From then on it stands up by itself as soon as it gets power.
7. Still in the air, hold **Forward**, then **Turn left** and **Turn right**. The hips swing about 5 degrees further towards each other than in "Rest", and in a turn both hips of a side do it at once. Is a wire tight? Do two legs come closer than a pencil is thick? Then do not go on, and look at the horns. Let go, and it stops.
8. Then a smooth, flat floor. It walks as long as you hold a button.

If it restarts or goes limp when it walks, that is the supply, not the walk: see below.

The page counts the servos in our order: 0 is L1, 1 L3, 2 R1, 3 R3, 4 L2, 5 L4, 6 R2, 7 R4.

## What the simulation says

A Sesame of 262 g, on a 2S LiPo and a converter that really gives 5 V and 5 A. The published walk is the one in Sesame's firmware since 8 November 2026.

| | This walk | [The published walk](published_gait.py) |
|---|---|---|
| Verdict | WALKS, in 100 of 100 worlds with weak servos, loose gears and slippery floors | WALKS, WITH PROBLEMS, also 100 of 100: servos too hot |
| Speed forward in 200 such worlds | middle 11.9 cm/s, 160 of 200 between 11.1 and 12.7 | middle 6.6 cm/s, between 5.4 and 7.4 |
| Keeps its line, 10 s | straight on; in 8 of 10 worlds up to 15 degrees off | 46 degrees to the left; in 8 of 10 worlds 3 to 93 |
| Turns on the spot | about 83 degrees a second | about 83 too |
| Back, sideways | 13 cm/s, 6 cm/s | back: not tested. Sideways it does not know |
| Hottest servo | 28% of its stall torque | 47% (our limit is 36%) |
| Amps, estimated | 1.7 to 2.7 on average, 3.1 for moments | 2.4 to 3.2, 4.1 for moments |

With 230 g and with 330 g this walk gets WALKS too.

**Expect less from a real one.** Next to three real robots our simulation was about right once (one rough run), 1.5 times too fast once, and 3 to 6 times too fast once.

What will probably give trouble:

- **The supply, first of all.** The exam with what people have:

  | Supply | This walk | The published walk |
  |---|---|---|
  | V3.2 board and its battery, if it gives the 3 A that the board was planned for | WALKS, 100 of 100 | WITH PROBLEMS, 80 of 100 |
  | S2 Mini with the 5 V 3 A converter of the parts list | WITH PROBLEMS, 58 of 100 | WITH PROBLEMS, 54 of 100 |
  | USB charger, 5 V 3 A | WITH PROBLEMS, 53 of 100 | DOES NOT WALK, 49 of 100 |

  So about the converter it says: **only if it gives what its label says.** The one drawn in Sesame's wiring guide looks like an LM2596 board. It is sold as 3 A, and [one that was tested](https://protosupplies.com/product/lm2596s-adjustable-dc-dc-step-down-module/) gave 1.5 A for long and 2 A for a short time. Sesame's build guide calls it a common issue that the robot crashes on movement when it runs from a battery. A BEC for 5 A is our advice, for both walks.
  To ask for yours, write it behind `--power` in the command `exam` [below](#a-walk-for-exactly-your-robot). The second row is `"2S LiPo 800 mAh 3.75C, 5 V 3 A buck converter"`.
  All that for the battery that Sesame recommends, whose maker promises 3 A. With a loose pair of 14500 cells that gives 1.5 A: DOES NOT WALK.
- **Horns that are off.** With every joint up to 5 degrees wrong it made 11.7 cm/s instead of 11.9, up to 12 degrees 10.8. It never fell, but it walks in a curve then: typically 14 to 31 degrees in ten seconds. Sesame's guides disagree about the pose for the horns, one says Stand, the other Rest. Both are fine for this walk.
- **R3 and L4 are at their end.** In Stand they get 2500 us, the longest pulse that this program and Sesame's servo library send. `+` does nothing for them there. If they hum, that is why.
- **Weak copies of the MG90S.** We count with 1.2 kg cm. With 45 to 60% of that it still walked in 40 of 40 worlds, but the servos would overheat in minutes. Test one: 4 cm from the shaft it should lift 210 g.
- **The phone page.** No real chip has run it yet. The S2 has one core, so there the page and the legs share it. If the legs jerk while the page is open, tell us.
- **Low feet behind.** In the simulation the front feet rise 12 mm, the hind feet 5 mm. A carpet or a door sill can stop it. Bumps of 6 mm did not.

## And a real Sesame?

We found nobody who has measured how fast one walks, so **no number here has been compared with a real Sesame.** Measured yours? Ten seconds, a ruler, and which firmware: that would be the first.

One sign that the simulation is not right about everything: the walk of the firmware [before November](first_gait.py) fails our exam. It turns in a tight circle to the left, about 140 degrees in ten seconds, and gets on with 3 cm/s. Real ones did walk with it: [two owners and Dorian Todd](https://github.com/dorianborian/sesame-robot/issues/17) write that theirs go forward and drift, two to the left, one to the right. A slippery or a grippy floor and other horns did not explain it. We do not know the reason.

## Going back

- **You built it yourself:** upload [Sesame's firmware](https://github.com/dorianborian/sesame-robot/tree/main/firmware) again, with your pins and your `subtrim`, as its page says. What our program has saved does not disturb it.
- **Your board came with the firmware:** read it out before you start, with [esptool](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/esptool/basic-commands.html), and write it back later. `PORT` is the port that the Arduino IDE shows.

  ```bash
  esptool -p PORT read-flash 0 ALL sesame-before.bin
  esptool -p PORT write-flash 0 sesame-before.bin
  ```

  These are the words of esptool 5. We have not tried this on a Sesame. The other way is to build the firmware yourself: its file is set to the S2 Mini, so choose the pins of the V3.2 there.

## A walk for exactly your robot

Yours weighs something else, or has other servos or another battery. Ask your coding agent with the [itwalks skill](../../README.md):

> My robot is examples/sesame, with the S2 Mini. It weighs 250 g with its battery and runs on a 5 V 5 A BEC. Find a walk for it and give me the program with the phone page.

Or by hand, from the folder of this repository, a few minutes:

```bash
uv run skills/itwalks/scripts/itwalks.py walk examples/sesame/robot.json --weigh 250 --power "2S LiPo 1000 mAh 25C, 5 V 5 A BEC" --phone -o my-sesame
```

`--weigh` is what your kitchen scale says, battery included. For a V3.2 board add `--wiring examples/sesame/distro-v3.2/wiring.json`.

The program again without a new search, after a change of the pins:

```bash
uv run skills/itwalks/scripts/itwalks.py sketch examples/sesame/robot.json examples/sesame/gait.json --power "2S LiPo 1000 mAh 25C, 5 V 5 A BEC" --phone
```

The 3D page of this walk. With `published_gait.py --trust` instead of `gait.json` it examines the published one:

```bash
uv run skills/itwalks/scripts/itwalks.py exam examples/sesame/robot.json examples/sesame/gait.json --power "2S LiPo 1000 mAh 25C, 5 V 5 A BEC" -o sesame-page
```

### Other boards

The pins, from the table `servoPins` of the firmware. Everything else is the same on all boards.

| Board | chip | R1 | R2 | L1 | L2 | R4 | R3 | L3 | L4 |
|---|---|---|---|---|---|---|---|---|---|
| Lolin S2 Mini | ESP32-S2 | 1 | 2 | 4 | 6 | 8 | 10 | 13 | 14 |
| V3.2, V3.1, V3.0 | ESP32-S3 | 4 | 5 | 6 | 7 | 10 | 11 | 12 | 13 |
| V2 | ESP32-S3 | 4 | 5 | 6 | 7 | 15 | 16 | 17 | 18 |
| V1 | ESP32 | 15 | 2 | 23 | 19 | 4 | 16 | 17 | 18 |

For V2 and V1 copy [distro-v3.2/wiring.json](distro-v3.2/wiring.json), write in your pins and your chip, and give it to the command `sketch` above with `--wiring my-wiring.json -o my-sesame`. Sesame's page about [its boards](https://github.com/dorianborian/sesame-robot/blob/main/hardware/pcb/README.md) warns about all boards before V3.2: read it first.

**Stand, servo by servo.** Hold this against your own program before you upload ours. Their pulses come from Sesame's lines, run on a computer with its real servo library, version 3.0.9. Ours come from the two programs of this folder. All in microseconds.

| Stand | R1 | R2 | L1 | L2 | R4 | R3 | L3 | L4 |
|---|---|---|---|---|---|---|---|---|
| angle in their firmware | 135 | 45 | 45 | 135 | 0 | 180 | 0 | 180 |
| their pulse, as calculated | 2058 | 1174 | 1174 | 2058 | 732 | 2500 | 732 | 2500 |
| their pulse, as sent in steps of 20 | 2051 | 1172 | 1172 | 2051 | 723 | 2500 | 723 | 2500 |
| our pulse, as sent | 2058 | 1174 | 1174 | 2058 | 732 | 2500 | 732 | 2500 |
| a longer pulse moves the foot | forward | forward | back | back | up | down | up | down |

So a leg can stand up to one degree beside the place where it stood before. More than that is a fault.

We took the S2 Mini as the first board because Sesame recommends it for building one yourself and its firmware is set to it. How many people have which, we do not know.

## Which number is from where

Firmware: [commit fe4a1aa](https://github.com/dorianborian/sesame-robot/tree/fe4a1aaaece3d3d619778a61038ee0b0be49d536/firmware) of 22 December 2026. Sesame Studio, by the same author: [commit b53bac2](https://github.com/dorianborian/sesame-studio/tree/b53bac21cffc57fc3bde03a17b8f90eee4fee8cf).

| What | Value | From |
|---|---|---|
| Pins | table above | `sesame-firmware-main.ino`, lines 105 to 116 |
| Order of the servos | R1 R2 L1 L2 R4 R3 L3 L4 | `movement-sequences.h`, lines 5 to 14 |
| Stand | 135 45 45 135 0 180 0 180, in that order | the same file, lines 77 to 87 |
| Rest | 90 for all: hips straight out, lower legs level | lines 71 to 75, and `sesame-angle-guide.png` in the build guide |
| Pulses | 0 degrees are 732 us, 180 are **2500** | line 831 of the firmware asks for 732 to 2929. But [its servo library](https://github.com/madhephaestus/ESP32Servo/blob/3.0.9/src/ESP32Servo.cpp#L124) cuts everything above 2500, in version 3.0.9 and in the seven others that we read. So 90 degrees are 1616 us, not 1830 |
| Directions | see `robot.json` | the axes in `assets/model/manifest.json` of Sesame Studio, checked against the picture of the angles |
| Hips | 48.4 mm apart lengthwise, 50.8 mm across | the same file |
| Hip to the lower servo, and from there to the foot | 17 forward, 35.1 out, 22.9 down; then 47 down | the same file. Our feet stand within 0.1 mm of theirs |
| Body | 79 x 63 x 61 mm | the same file |
| Weight | 262 g with battery | 224 g and a battery of 38 g, on the scale of [a builder](https://github.com/dorianborian/sesame-robot/issues/27) who changed the feet and printed in PETG. Dorian Todd writes 190 to 250 g there. MG90S alone are 107 g |
| Supply of the V3.2 board | 5.76 V, planned for 3 A to the servos | `CHANGELOG.md` in [hardware/pcb/distro-v3.2](https://github.com/dorianborian/sesame-robot/tree/fe4a1aaaece3d3d619778a61038ee0b0be49d536/hardware/pcb/distro-v3.2) |
| Supply of the S2 Mini | converter 5 V 3 A, or a USB charger with 5 V 3 A | `hardware/bom/README.md`, lines 32 and 94 |
| Its battery | 7.4 V, 800 mAh, 3 A for long | the shop page of Bambu Lab. The exam has no such pack, so we named a LiPo with the same mAh and amps |
| Printed parts | 95 g | the estimate of Sesame Studio, from their volume |
| MG90S | 1.2 kg cm, 13.4 g | the table of itwalks: `itwalks.py servo MG90S` |

**Our own guesses:** where board, converter and wires sit in the body, and their 15 g. That a servo turns 180 degrees between 500 and 2500 us. Sesame's firmware counts 180 degrees for 732 to 2500, which would be 204. If "Test move" turns a joint by more than 30 degrees, yours is like that: with 10% more or less turn it still walked, 13.6 or 10.5 cm/s. And how far the hips may turn, 39 degrees out and 45 in. With the real parts of Sesame Studio at least 8 mm stay free in every command, about as much as in the published walk, and also if your servos turn those 204 degrees. The upper legs of a side touch when both are turned in by 60 degrees from Stand.

**Drawn differently:** our lower servos sit at the end of the upper leg, the real ones in the lower leg. With them in their true place, and hips that went 5 degrees further in than now, the exam said nearly the same: WALKS, 100 of 100 worlds, 2% slower.

`robot.json` has our own simple shapes. No file and no line of code of the original is in this folder. Licence of this folder: MIT, like the repository.
