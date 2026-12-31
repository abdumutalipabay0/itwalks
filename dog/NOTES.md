# Notes: what is known, and from where

Everything here is drawn, calculated or simulated, 27 December 2026. The first real leg will correct some of it.

## How the machine is made, and why

- **Every joint is held on both sides.** The servo turns, a bearing carries. The original SpotMicro hangs its legs on the servo shafts, and its users call that [the weak point](https://github.com/mike4192/spotMicro/issues/96).
- **The knee servo drives the shin directly.** No rod, no belt. We simulated four kinds of leg: moving the servo up with a parallelogram made 44% more heat in the servos, because the hip servo then also holds the knee.
- **The horns must not slip.** Four M3 with washers of 7 mm in tight holes. The screws are tightened, left for a night under load, then taken out one by one and set with thread lock. We estimate that hip and knee hold about 3 N m that way and the roll joint, with its smaller washers, 2; the worst world of the walk asks for 1.5 and 1.2.
- **Along each axle only the horn decides where the leg sits.** The bearings carry across the shaft and are free along it, so there is nothing to shim. The height of the horn is the one number that nobody has measured: step 1 of the guide does it.
- **A blow from the side goes past the balls.** Soft ring, outer cheek, a raised ring on its inner face that stands 0.3 mm before the thigh, thigh, two lugs, inner cheek. A 625 bears 380 to 670 N across its shaft, depending on the maker, and along it only about a quarter of that.
- **The axles are metal on metal.** The M5 insert goes in from outside and the head of the screw lies on it. So it can be tight and the leg still swings.
- **The ends of the thigh are round, fork and shin are hollowed to match,** 0.8 mm apart. That closes the joints, and the hollow gives the shin its strength.
- **The thigh is a box** with walls of 2.4 mm around two nests, wider at the hip, where two cables with their plugs pass.
- **Layers run along the arch of the fork, along the shin, along the thigh.** That decides how each file lies on the bed.
- **The lid is structure.** Without it the open tub twists more than ten times as far.
- **The battery is held both ways:** forward the rim of its door stops at the tail, backward the latch holds it.
- **Servos go in cable end first, tilted by 18 degrees.** The plate under that ear is only 4 mm thick, otherwise the cable outlet would not pass. That is why two of the four inserts are short ones.
- **The thin wire that measures the battery has its 30k at the splice,** not on the power board. A 20 A fuse does not protect a wire of 28 AWG, which melts at about 15 A; with the resistor in front of it a short draws 0.4 mA.
- **ESP32 and PCA9685 have two ways to minus,** over the converter and over a jumper from the power board. With one, a broken joint would send the current of the brain through the signal wires.
- **3S LiPo with 6 V regulators.** A nearly empty 2S pack leaves the servos less than half of their strength behind a regulator, a 3S pack about 70%.

## Where the numbers come from

| | |
|---|---|
| Servos | drawings and lists in [references/print.md](../skills/itwalks/references/print.md). The cable outlet, 7.2 x 4 mm and 4.5 mm out, is our guess |
| Horn, 20 mm, four M3 on 14 mm | drawing of [FIT0037](https://core-electronics.com.au/attachments/localcontent/FIT0037Dimension_79188c73844.jpg). Its height on the shaft is an estimate: `face` in `CASES` |
| Inserts | [drawing by CNC Kitchen](https://www.cnckitchen.com/blog/tipps-amp-tricks-fr-gewindeeinstze-im-3d-druck-3awey): M3 hole 4.0, wall around the hole at least 1.6; M5 hole 6.5, wall 2.6 |
| Bearings | standard sizes 625 (5 x 16 x 5) and 6704 (20 x 27 x 4). The seats are 0.1 mm wider, the axle of the roll joint 0.08 thinner: your printer decides |
| Regulator 43 x 32 x 12.5 mm, 36 g | [Hobbywing UBEC 10A](https://www.hobbywing.com/en/products/ubec-10a-2-6s152), number 30603000; that one is drawn. Most shops now sell its V2, 30603003, 45 x 20 x 16.2 mm: it goes between the corners of the same frame, which is open on the sides, and leaves 4 mm to the next one. How many output wires the V2 has, we have not seen |
| DS3235, not RDS3235 | the RDS types are sold as [dual-shaft servos with brackets](https://manuals.plus/asin/B0DK75QT2D). Between the bottom of the case and the wall of the thigh there is 0.5 mm |
| XT60E-M | shops disagree about its size, so its screw holes are slots |
| ESP32 | DevKitC: [55.3 x 28.0 mm](https://www.adafruit.com/product/3269). Boards with 30 pins are about 52 mm long: put a strip of foam at one end |
| Camera | Raspberry Pi Camera Module 2, [drawing RP-008149](https://pip.raspberrypi.com/categories/1205-design-files); the [holes of Module 3](https://www.raspberrypi.com/documentation/hardware/camera/) are the same |
| PETG | 39 MPa along the layers, 16.4 across: Prusament PETG V0, the lowest sheet we found. Polymaker gives 50.8 and 42.8 |
| TPU 95A | 26 MPa, a usual value. By our calculation a foot gets 0.7 mm shorter under 2 kg |
| Weights | printed parts: PrusaSlicer. Bought parts: data sheets. Wires, fuse and plugs: 118 g, a guess |

## Checked on the drawing

`uv run dog.py check` does all of this again in 15 seconds.

- 1040 poses of the front and the rear left leg, all three joints over their whole travel together: nothing meets, screw heads and servos included. The right legs are mirror images.
- 670 poses from the physics of walking, turning and stepping sideways, 60 of standing up: nothing meets, front and rear legs stay more than 30 mm apart (`python motion.py`). If somebody turns a front leg fully back and a rear leg fully forward by hand, their shins can touch.
- Moving parts stay 0.3 mm or more apart. That is between the raised ring and the thigh, on purpose; everything else has more.
- Each part leaves by the way on which the guide puts it in, a straight hex key reaches each screw, a soldering iron each insert. On the finished dog the screws of the knees and all axles are free; for a roll horn nose or tail come off, for a hip horn a shoulder too.
- At least 1.9 mm of plastic stands around every hole of an M3 insert, 3.7 around M5.
- The battery drawer: 1 mm forward it meets the tail, 1 mm back the latch.
- Without support: every overhang is held on two sides or more. The widest bridge is 12 mm, in the tail.
- The gauge goes on when hip and knee are right, and not when one of them is 1 degree off.
- The jig agrees with the phone: with every servo in its middle and every horn on by its cap, all twelve joints stand in the zero pose that the phone draws (`tests/test_dog.py`). A shaft has 25 teeth, a horn four threads, so a horn sits up to 1.8 degrees beside a hole of the jig, up to 7.2 if somebody takes the nearest tooth and tries no other quarter. The phone corrects both and does not speak of a wrong tooth. By its count a knee has room up to 24 degrees, one and a half teeth.
- Cables with a loop at the hip: hip 255 mm, roll 131, knee 401. Servo leads are about 300 mm, so the knees need extensions of 150 mm. We did not measure the lead of a DS3235.

## How hard it works

`python loads.py`: the walk with soft feet and gears that wind up, eight bad worlds with weak servos, slippery floor and heavier parts, and three kinds of fall.

| N m at the knee | front | rear |
|---|---|---|
| Largest blow, walk as drawn | 1.13 | 1.03 |
| Largest blow, eight bad worlds | 1.51 | 1.24 |
| Average, as heat | 0.61 | 0.56 |
| What blocks the servo, as we count it | 2.24 | 2.24 |

The first walk that the search found gave the front knees 2.5 N m twice a second, more than the servo holds. `gentle.py` more than halved that and it walks faster. The foot gets 25 N in the walk and 32 in the worst world.

**Standing is no rest:** it loads the rear knees with 27% of what blocks them, as much as walking. So the dog lies down after a minute without a command: `REST` in `dog.py`, `rest_after` in the robot file.

**The bottle of step 3** is 1.1 kg at 15 cm, four fifths of what one DS3235 was measured to hold at 6.0 V, 2.05 N m. The simulation counts with 2.24, what it holds at 7.4 V. So a good servo lifts the bottle and a bad copy does not.

**The loads of step 8** belong to *Hold still* on the phone, the standing pose: the foot hangs right below the hip, so the scale loads the knee alone, with 0.58 N m for each kg.

## How warm

Calculated for steady heat in a thigh with both servos, room at 25 degrees. How much heat a DS3235 really makes is not known, so there are two cases:

| Knee servo, its case | covers off | covers on, the air inside stands still |
|---|---|---|
| Only the loss in the copper, 27% load at the knee, 20% at the hip | 53 to 61 | 58 to 66 |
| All 8.7 A of the walk, shared by twelve servos | 71 to 84 | 79 to 93 |

With its slots the cover lies somewhere between. The plastic under the ears gets as warm as the case. PETG gives way at 70 to 80 degrees. **That is why step 8 of the guide measures it on the first leg, before the other three are printed.** ASA bears about 20 degrees more.

## How strong

`uv run dog.py strength`. Factor = strength / highest stress, with the lowest strength we found: along the layers, across them. Cubes of 0.6 mm (body 1 mm), solid walls outside, thin infill inside, held at the screws. On a plain beam the stress comes out 10 to 14% low.

| Part | Walk, worst world | 10 cm onto one foot | On its side, 600 N at the hip | 75 cm onto one foot |
|---|---|---|---|---|
| Shin | 7.5, 8.9 | 2.1, 2.5 | 39, 16 | 0.6, 0.8 |
| Thigh | 17.2, 12.4 | 5.1, 3.7 | 4.0, 1.8 | 1.3, 1.0 |
| Hip fork | 10.7, 14.3 | 3.0, 3.8 | 30, 6.7 | 0.9, 1.1 |
| Hull with lid | 24.7, 8.2 | 7.1, 2.1 | | |
| Shoulder | 50, 19 | 10.8, 4.1 | | |
| Bearing 625, along its shaft | | | 0 N: the raised ring takes the 600. On the balls it would be six times too much | |

In the simulation the hip gets 170 N when the dog topples over, because its legs fold. We count 600.

**From a table nothing holds for sure.** The shin has the lowest factor, 0.6; the fork has 0.9 and the thigh 1.0, about one and a half times as much. So by our calculation a shin breaks first, the cheapest part, and the gears of a knee servo may go with it. Print a spare shin left and right.

The dog for MG996R: shin 0.5, fork 0.7, thigh 1.0 from a table; from 10 cm 2.1, 2.8, 5.2. Its shin is made thinner on purpose (`CALF`), so that it goes first there too.

After 10 cm a foot already loads its servo with twice what blocks it. The plastic is made for that, the gears are not. Catch the dog.

Not in it: fatigue, warm plastic, a printer that joins its layers badly, and how plastic gives way under a screw in the course of weeks.

**The foot** sits on a wedge 13.6 mm wide and 10 long with two ribs, and with a drop of glue. The ribs hook over 12 mm2 of plastic: against pulling they hold some 150 N by half the strength of the rubber, and a foot weighs 4 g.

## How it walks

Examined by itwalks with this body, 2.95 kg with 150 g on its back, DS3235, 3S LiPo behind two 6 V regulators ([report](walk/report.md)):

| | |
|---|---|
| Verdict | **WALKS**, 100 of 100 worlds with weak servos, slippery floor, loose gears, delay and a push |
| Speed | 0.25 m/s, back 0.16, sideways 0.11, turns 57 degrees a second |
| Hottest servo | 27% of its stall torque on average; from 36% on we would call it a problem |
| Carries | 590 g more |
| Current | 8.7 A on average |

The simulation has no cable drag and no bending parts. For three real robots that we compared, one was as fast as its simulation, one 1.5 times slower, one 3 to 6 times.

**Other servos, the same walk:** DS3225 with three regulators WALKS, 100 of 100 worlds, 0.25 m/s, hottest servo 32%, 300 g more on the back, 16.6 A on average. The ready program is right for them too: `program.py` with `SERVO=DS3225` writes the same one, only with another name. DS3218: 83 of 100, no strength to spare.

**MG996R:** its dog is in [mg996r/](mg996r/). Built robots say the same as the simulation. Stall torque at 6 V divided by weight times thigh length: about 0.55 walked, 0.41 only stood. Here the DS3235 has 0.8, the DS3225 0.7, the DS3218 and the MG996R 0.5. That scale rests on about four robots.

## What nobody knows yet

- The height of the horn, and whether the pockets fit your servo and your printer. That is what the test pieces are for.
- How warm the servos really get in their box. Step 8 finds out on the first leg.
- How long the gears of a knee last.
- Whether the programs run on a real ESP32. The ready-made one was flashed onto an emulated ESP32 by the page itself and walked on emulated chips; servos, battery and WiFi were played by a computer ([firmware](../firmware/README.md)). The Arduino sketch was compiled and tried against stand-ins.

## Without `uv`

`python -m pip install numpy "manifold3d==4.0.0"`, then `python dog.py`. Pillow makes the pictures smaller, `mujoco` is for walk and loads, PrusaSlicer for weights and hours of changed parts; without it they are estimates. manifold3d is a package of 3 MB that cuts and joins solids. For a CAD program there are the STL files, no STEP. `BLENDER=yes` before `look` or `guide` takes the pictures with Blender.
