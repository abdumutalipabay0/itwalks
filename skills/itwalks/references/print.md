# Print files: servo sizes, clearances, a test piece

itwalks does not draw printed parts. You do, with whatever you like: OpenSCAD, CadQuery, build123d, a script that writes STL. Other agents needed 2 to 6 minutes for it.
For wood or craft sticks give a drawing instead: every length, every hole, and where each servo sits.

**Nobody has printed from the numbers on this page yet.** Say that, and let the person print the test piece first.

## Servo sizes, in mm

Heights are measured from the underside of the case. `shaft from end`: from the middle of the shaft to the nearer short side of the case. `holes`: distance along the case x across it.

| Servo | case L x W x H | ears: underside | thick | long over both | holes | hole wide | shaft from end | shaft tip |
|---|---|---|---|---|---|---|---|---|
| MG996R, MG995 | 40.9 x 20 x 37 d | 26.8 d | 2.7 s | 54 d | 49.5 x 10 ~ | 4.4 s | 10.1 s | 42.7 d |
| DS3225, DS3235, DS3218 ~, DS3225SG ~ | 40 x 20 x 40.4 d | 27.7 d | 3 s | 54.5 d | 49.5 x 10 d | 4.4 s | 10.2 s | 45.5 ~ |
| LD-27MG | 40 x 20 x 40.5 ~ | 27.7 ~ | 3.2 ~ | 54.4 ~ | 49.5 x 10 ~ | 4.4 ~ | 9.8 ~ | 45.5 ~ |
| PDI-6221MG | 40.5 x 20.2 x 38 d | 27 e | 2.7 e | 54 e | 49.5 x 10 e | 4.4 e | 10.1 e | 43.5 e |
| S3003 | 39.9 x 20.1 x 36.1 L | 26.6 L | 2.5 L | 55.1 L | 48.5 x 10 L | 4 L | 9.9 L | 41.4 L |
| MG90S | 22.8 x 12.4 x 28.4 d | 18.5 d | 2.4 ~ | 32.1 d | 28.2, one per ear ~ | 2 ~ | 6 ~ | 32.5 d |
| SG90 | 22.7 x 12.2 x 27 d | 17 d | 2.4 s | 32.3 d | 28.2, one per ear s | 2 s | 6 s | 30.3 d |
| MG92B | 22.6 x 12 x 31 d | 22.8 d | 2.4 ~ | 31.5 d | 28.2, one per ear ~ | 2 ~ | 6 ~ | 35 d |

Where each number comes from: `d` a number on the maker's drawing or list. `s` measured off a drawing, with its own numbers as the ruler. `~` from the drawing of a similar servo. `L` from somebody's CAD library. `e` our estimate.
Behind a name `~` means: listed with the same case, its own drawing was not opened.

Copies differ. A builder measured 28.7 instead of 26.8 under the ears of his MG996R, two shops draw the SG90 with 15.6 and 16 instead of 17, and hole distances from 27.1 to 29 exist for the small ones.
So make slots or play in that direction, and ask for calipers. Another servo: its maker's drawing; no drawing, no print files, only a drawing with "measure yours" on it.

**Horns.** Large servos: a round metal horn with 25 teeth, 20 across, four M3 threads on a circle of 14 (d), plate 2.5 thick (d). It is not in the bag: put it on the shopping list, one per servo.
Small servos: the plastic arm from the bag, about 15 long, 1.8 thick, 7 wide at the shaft and 4 at the tip. All four are estimates from a photo: measure yours.

## Drawing

- **Draw every servo in the middle of its travel**, the pose in which the horns go on. With 25 teeth a horn fits only every 14 degrees; the setup of the sketch trims the rest.
- Gap between the print and what goes into it: 0.3 on every side. An M3 screw gets a hole of 3.6, its nut a bed of 6.1 across the flats.
- Plates 3.5 to 4 thick for small servos, 5 for large ones, no wall under 0.8.
- The cable leaves at the short side next to the shaft, low on the case: leave a gap there.
- A straight way for the screwdriver to the middle screw of every horn, with the servo in its place.
- Feet: round, with rubber or TPU. The simulation counts on that grip.
- Weigh what you drew: 1.24 g per cm3 where PLA is solid; with usual walls and infill we count 0.6 g per cm3 of volume. Put that weight into the robot file and run `walk` again: the walk has to be learned with the real weights.

## Do the parts meet?

1. Every STL closed: each edge belongs to exactly two triangles.
2. Put each part and each servo as a box into `robot.xml`, on the body it moves with. `itwalks.py check robot.xml --servo MG90S` draws them, and names legs that are drawn into each other. A mesh counts there as its convex hull,
   so a servo in its pocket always looks like a collision: check pockets in your CAD program, by the volume two parts share.
3. The same with every joint at both ends of its walk, not only in the standing pose. One agent found its legs 23 mm inside each other after two searches for a gait: look before you run `walk`.

## The test piece, before anything else

One pocket with the two ears and one seat for the horn, as in the real part, nothing around it. It is right when

- the servo slides in by hand and does not rattle,
- its screws meet the holes of the ears, and the horn lies flat in its seat,
- the horn turns the whole way without touching.

Too tight or loose: change the gap by 0.1 and print it again. Then one leg, on one tested servo. Then the rest.

## Another skill draws

If a CAD skill is installed, let it make the parts; itwalks takes over where it ends:

1. Ask it for one solid per part, the servo as a part of its own, and joints with axis, range, effort (N m) and velocity (rad/s) from `itwalks.py servo MG90S --model`.
2. Every part needs a material or a mass, servos, battery and boards too. Without them the file has no weights and the simulation is worth nothing.
3. Export the **URDF**, with meshes by relative path. It carries effort and speed; a MuJoCo export mostly lacks the speed.
4. `itwalks.py check robot.urdf`: compare its weight with your own sum. Then `itwalks.py walk robot.urdf --servo MG90S --power "4 AA NiMH"`.
5. If the body has to change, change it in the CAD model, export and `check` again, so that print files and walk stay the same robot.

## Sources

MG996R: [maker](https://towerpro.com.tw/product/mg996r/), [drawing](https://people.ece.cornell.edu/land/courses/ece4760/FinalProjects/f2017/kmv48_rp625/kmv48_rp625/kmv48_rp625/MG996RTowerPro.pdf), [a builder's own](https://github.com/RobinRietdijk/hexapod/blob/main/cad/leg/README.md).
MG995: [maker](https://towerpro.com.tw/product/mg995-robot-servo-180-rotation/). DS3225, also for DS3218 and DS3225SG: [drawing](https://cdn.shopify.com/s/files/1/0331/9994/7908/files/DS3225datasheet.pdf).
DS3235: [drawing](https://hajim.rochester.edu/me/sites/kelley/me240/DS3235-270_datasheet.pdf). LD-27MG, and the shaft tip of the DS servos: [drawing of a HTS-30HS](https://engineering.purdue.edu/477grp4/Files/refs/motors.pdf).
PDI-6221MG: [listing, case only](https://hobbyking.com/en_us/jx-pdi-6221mg-metal-gear-high-torque-digital-servo-20-32kg-0-16sec-62g.html).
S3003: [OpenSCAD library](https://raw.githubusercontent.com/openscad/MCAD/master/servos.scad). MG90S: [maker](https://towerpro.com.tw/product/mg90s-3/). SG90: [maker](https://towerpro.com.tw/product/sg90-analog/),
[drawing](https://static.rapidonline.com/pdf/37-1330t.pdf), [another](https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf). MG92B: [maker](https://towerpro.com.tw/product/mg92b/).
Horn: [FIT0037](https://core-electronics.com.au/attachments/localcontent/FIT0037Dimension_79188c73844.jpg), [plate and hub](https://evelta.com/25t-round-servo-disc-horn-20-mm-for-robot-car-robotic-arm-and-rc-boat/). Opened on 25 December 2026.
