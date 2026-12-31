# Building the dog

**This guide is for DS3225 servos,** which need three regulators. For DS3235 take [the other guide](../build.md).

The pictures show the dog for DS3235 with its two regulators. Build the power board by the plan in step 2, not by the picture above it.

This guide leads you from the printed parts to a dog that you drive with your phone. Begin with one leg: two servos are enough for it. Test that leg before you buy and print the rest.

About 9 hours of work for the first leg with all electronics, 14 for the rest; plan 25 to 30 the first time. That is **two weekends at the bench**, and between them two weeks or three for a second parcel and 102 hours of printing. Every step was played through on the computer: each part has a free way in, a straight hex key reaches each screw, a soldering iron each insert.

You need [parts.md](parts.md). Left and right are as the dog sees it. *Slanted words* stand on the phone or on the computer just so.

# First weekend: one leg that moves

Print bed A first. While the soft parts and the leg (beds B) print, steps 2 and 3 can be done. A good first evening ends when all three regulators show 6.0 V.

## 1. Print the test pieces and measure your horn

*7 hours of printing, an hour of work. You need: bed `A_test_first`, a servo, a horn, one bearing 625ZZ and the 6704, one insert of each kind, 6 M3 x 8, soldering iron, steel ruler, a few sheets of printer paper.*

![Print the test pieces and measure your horn](../pictures/step01_test.webp)

Everything the dog needs from your printer is in these three pieces.

- **`TEST_FIRST_servo`** is the knee end of a real thigh. Press an M3 insert and a short M3 insert into two holes that lie across from each other (how: step 4). A servo goes in with its cable end first, tilted, and sits without rattling. Fix it with two M3 x 8 in the ears. The 625ZZ goes in with the thumb or a gentle vice, and stays.
- **`TEST_FIRST_plate`**: a horn on a servo slides into the groove and lies flat, four M3 x 8 meet its threads. The M5 insert goes in flush. The 6704 goes into its seat, and it **slides by hand onto the stub of the axle, without rattling**.
- **Now the height of your horn.** Push the metal horn fully onto the shaft of the servo in its pocket. Lay the steel ruler over horn and post. It should lie flat on both. If it rocks, lay sheets of printer paper between the ruler and the lower of the two until it lies still: a sheet is 0.1 mm. **One sheet: leave it.** Two or more: make new files. Our number is an estimate, and it decides how the joints fit: do not skip this.

**New files.** Get [uv](https://docs.astral.sh/uv/) and [the whole project](https://github.com/abdumutalipabay0/itwalks/archive/refs/heads/main.zip), not only the folder `dog`. Change the number at the top of `dog/dog.py`, then in that folder: `uv run dog.py`. Seconds later all files are new.

- Horn higher than the post: add that to `face` in `CASES`. Lower: take it off.
- Too tight or too loose: `FIT` (pockets), `PRESS` (seats of the bearings) or `AXLE` (axle of the roll joint), by 0.03 to 0.1.

Or say it to your coding agent, in the folder of the project: "My horn is 0.3 mm higher than the post. Make the print files new." With the skill itwalks one command does it, here our 46.8 and your 0.3: `itwalks.py dog . --set HORN_HEIGHT=47.1`

## 2. Power and boards on the table

*About 4 hours. You need: perfboard, pins, copper wire, three capacitors, two resistors, diode, three regulators, 5 V converter, panel plug, XT60 pair, fuse, wire, heat shrink, all three boards, 8 jumpers, multimeter.*

![Power and boards on the table](../pictures/step02_power.webp)

Everything lies on the table and works before anything is screwed into the dog.

**The power board**, by this plan, hole by hole:

![Plan of the power board](pictures/power_board.svg)

1. Twelve strips of four pins: rows D, E, F for the plugs of the servos (signal, plus, minus), row C for the yellow jumpers. And two single pins, in B5 and F17.
2. On the back join each pin of row C with the pin beside it in row D: one drop of solder. These links cross nothing.
3. **Plus:** a bare copper wire along row E, one piece for each group. The pieces must not touch each other. **Minus:** one piece along row F, over the whole length.
4. The capacitors, stripe to minus: they stand on rows G to J. On the back each plus leg crosses the minus wire on its way to row E, so put heat shrink around it. The 10k resistor from A5 to A9: its far leg goes down column 9 on the back to the minus wire. On the back join A4, A5 and B5.
5. The regulators: cut the plugs off their [output wires](https://www.hobbywing.com/en/products/ubec-10a-2-6s152). Has yours two pairs? They are in parallel, use both. Solder red flat onto the plus wire of its group, black onto the minus wire. The third one later stands in the nose of the dog. Leave its wires as they are: step 13 makes them longer.

**The harness:**

6. Panel plug: 10 cm of 14 AWG, on its other end the **female** half of the XT60 pair. Here the tail comes off later.
7. Male half: its red wire goes through the fuse. 4 cm behind the fuse it splits: lay the stripped ends of the red input wires of all three regulators and of the 5 V converter beside it, and one leg of the **30k resistor**. Wind a strand of copper around them and solder. The same with the black ones, without the resistor. Two layers of heat shrink over each splice, but shrink them only after the check below.
8. The thin wire: cut a jumper in half. Solder one half to the other leg of the 30k, heat shrink over the whole resistor; its other end goes into A4. The fuse does not protect so thin a wire, the resistor does: that is why it sits here and not on the board.
9. The 5 V converter: cut another jumper in half. One half to its minus, the other one through the diode to its plus, the ring away from the converter. **Leave their sockets off the ESP32 for now.** Later the diode lets the USB cable and the battery be in at the same time.

**First without the battery.** Set the multimeter to beep:

- It beeps from the plus of the panel plug to the red splice, and from its minus to the black splice and to row F.
- It does not beep between the plus and the minus of the panel plug, between rows E and F, and between rows D and E. A short beep at first is a capacitor.
- All as it should be? Now shrink the heat shrink.

**Plus and minus on the wrong side kill all servos at once.** So does a drop of solder between two rows.

**The battery.** Charge it before the first use, with its balance plug in, on stone or tiles, and stay beside it. Pull its plug whenever you stop: the electronics alone empty it within a day, and that ruins it. A swollen or dented one goes to recycling.

**Then the volts.** Battery on, no servo plugged in, the ESP32 still off:

- Each regulator to **6.0 V**: one version has a jumper, another three small switches. See its label, then measure: plus on row E, minus on row F.
- The converter to **5.0 to 5.2 V**, before the diode. Many have a small screw: turn it until the meter shows that. Battery off, and only now its two sockets onto 5V and GND of the ESP32.

**The boards** by the drawing below. From B5 a jumper to pin 33 of the ESP32: so the phone knows how full the battery is. From F17 one to a free GND of the PCA9685, so that the minus does not hang on one single wire. V+ of the PCA9685 stays empty: the current of the servos never runs through it.

![Wiring](pictures/wiring.svg)

## 3. The program, and the first servo

*45 minutes. You need: a computer with Chrome or Edge, the USB cable, your phone, a clamp, a servo, a horn, 2 M3 x 8, 1 M3 x 6, a bottle and a flat stick as below.*

![The page that loads the robot, and the phone with one servo](../pictures/phone_03.webp)

1. Open **[flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html#dog-ds3235)** on the computer, in Chrome or Edge. At the bottom *Dog, DS3225–35* must be underlined. Battery off, the USB cable into the ESP32, *Load the program*. The page says the rest. Your board is not in its list? Most often the cable only charges.
2. Cable out, battery on. Scan the code on its last page with your phone. That joins the WiFi of the dog, and the page of the dog opens; if not: 192.168.4.1. There is no internet in this WiFi. Stay all the same.
3. Take a photo of that last page too: the password stands on it.
4. ••• on the phone shows the volts of the battery. Compare them with your multimeter: 0.3 beside it is fine. More? Look at the two resistors.

**Test the first servo before you buy the others.** The stick: flat, at most 4 mm thick, with three holes in a row, 7 mm apart: 3.5, 6 and 3.5 mm. Its end is 15 cm from the middle hole.

1. **Battery off.** Clamp the servo to the table. Its plug goes onto column 3 of the power board, **the brown or black wire on row F**: one row beside it can kill the servo. A yellow jumper from the pin above it to channel 0 of the PCA9685.
2. Battery on. *The horns are not on*, hands away: the servo goes to its middle and holds it. Push the horn on, two of its threads level, and put the M3 x 6 into its middle. Then the stick onto the horn with two M3 x 8. *Done*.
3. *Try one servo*, then *0*, hands away. It swings by 30 degrees, again and again. The end of the stick moves **8 cm**: the servo turns 180 degrees. 11.5 cm: 270. Both work, the phone asks for it later, but **take all of one kind**.
4. *Stop*. Hang **1.0 kg** on the stick, a bottle of water, 15 cm from the shaft, then *0* again: it has to lift that. If it cannot, do not buy more of them. Does it swing down first? *Stop*, and the stick to the other side.
5. *Stop*, *Done*, battery off.

## 4. Press in the inserts

*15 minutes for one leg. You need: soldering iron at 230 degrees; for this leg 4 M3 inserts, 4 short ones, 2 M5.*

![Press in the inserts](../pictures/step04_inserts.webp)

Slowly, until the insert is flush. Let it cool before you touch it.

- **Thigh**, 8: the two holes at each end, where the cable of a servo leaves, take the **short** ones.
- **Fork and shin**, one M5 each, **from outside** through the round boss, until it is flush with the bottom of the wide hole. The head of the screw will lie on it, metal on metal.

## 5. Every servo to its middle, then the horn

*5 minutes for each servo. You need: `horn_jig`; now 2 servos, 2 horns, 2 M3 x 6 button heads; thread lock, a pen.*

![Every servo to its middle, then the horn](../pictures/step05_middle.webp)

**Before anything is screwed together.** Battery off, plug the servos in, the brown or black wire on row F. Battery on, *The horns are not on*, hands away. Every servo goes to its middle and holds it for ten minutes; then tap again.

1. Push the metal horn on loosely and put the cap of the jig with the right name over it. The four holes must show the four threads.
2. They do not? Take the horn off, turn it by a quarter and try again. The shaft has 25 teeth and the horn four threads, so one of the four quarters fits to within 2 degrees. The phone takes out the rest.
3. Fix the horn with one **M3 x 6 button head** and a drop of thread lock in the thread of the shaft. A higher head would block the leg.
4. Write the name of the joint on the servo. *Done*, battery off.

| Cap | Threads turned by | For |
|---|---|---|
| ROLL | 0 degrees | all four roll servos: they tilt a leg to the side |
| HIP L, HIP R | 36 degrees, left and right the other way | the upper servo in a left, a right thigh |
| KNEE L, KNEE R | 8 degrees, left and right the other way | the lower one |

## 6. Thigh: two bearings, two servos

*Half an hour. You need: thigh, cover, heel, strip, 2 bearings 625ZZ, hip and knee servo with horns, 8 M3 x 8, 8 washers of 6 mm.*

![Thigh: two bearings, two servos](../pictures/step06_thigh.webp)

1. Press a 625ZZ into each round seat of the outer wall.
2. The **knee servo** first: its cable end goes down into the box, tilted by about 18 degrees, then the other end swings in. Lay its cable along the wall up to the hip, plug first out through the hole in the round end.
3. The **hip servo** the same way, its cable through the same hole.
4. 8 M3 x 8 through the ears, each with a **washer of 6 mm**: the holes in the ears are almost as large as the heads.
5. Lay both cables side by side into the channel of the round end, towards the horns, and press the soft **strip** in over them. It clamps them.
6. Click in the **heel** at the knee and the **cover** between the servos.

All four thighs are the same part. For the right side turn it round.

## 7. Hip fork onto the thigh

*20 minutes. You need: fork, 4 M3 x 8, 4 washers of 7 mm, M5 x 12, 6 cm of sleeve, a cable tie.*

![Hip fork onto the thigh](../pictures/step07_fork.webp)

1. `fork_a` goes to front left and back right, `fork_b` to front right and back left. The solid axle points away from the middle of the dog.
2. Pull the sleeve over both cables. Thread them through the window of the fork that lies **towards the head of the dog**, plugs first, one after the other.
3. Slide the fork over the thigh. The middle screw of the horn runs in the groove.
4. 4 M3 x 8 with **washers of 7 mm** through the opening in the hub into the horn. Tighten crosswise. **No thread lock yet**, they come out once more in step 8.
5. The M5 x 12 from outside, a drop of thread lock in the insert. **Tighten it fully:** it clamps nothing that turns, the leg swings freely all the same.
6. Look between the raised ring inside the outer cheek and the thigh: there is 0.3 mm of air, three sheets of paper. When the dog falls on its side, this ring takes the blow before the bearing gets it. No air at all? Then `face` from step 1 is wrong.
7. A cable tie around both cables and the web beside the window, in the groove. The loop between strip and tie stays loose, about 2 cm.

## 8. Shin and foot. One leg that moves

*20 minutes, then an evening of testing and a night. You need: shin, foot, 4 M3 x 8, 4 washers of 7 mm, M5 x 12, your phone, clamp, kitchen scale, thermometer, thread lock, a pen.*

![Shin and foot. One leg that moves](../pictures/step08_shin.webp)

The same joint once more: groove over the horn, 4 M3 x 8 with washers of 7 mm, no thread lock yet, M5 x 12 fully tight. Push the foot on until it clicks, with a drop of glue. Brim off first.

**The phone gets to know it.** Clamp the fork to the edge of the table, its flat top level, the foot in the air. Battery off, both plugs onto the power board, columns 3 and 4, the brown or black wires on row F, jumpers to channels 0 and 1. Battery on, hands away, *Start*.

![What moved? Which one is it? The rest is not built yet. It fits. It holds](../pictures/phone_08.webp)

1. *What moved?* Tap the foot of the front left leg, then the picture that does the same as yours. After two servos tap *Nothing*, then *The rest is not built yet*.
2. *Go on*. The leg goes to its zero. Press the arrows until it stands as on the phone, then *It fits*: first the hip, then the knee.
3. *Does yours do the same?* *Yes*. *How far did it turn?* Tap the picture that looks like yours. Then *Walk*: your first leg walks in the air.

**Test this leg before you print and buy the rest.** Draw a line of paint across horn and plastic of both joints. Tap *Hold still*: now it stands as in the dog.

1. **The blow:** push the kitchen scale up against the foot until it shows **2.6 kg, ten seconds**. That is 1.5 N m at the knee, the worst step in the simulation. The horn must not slip and nothing cracks. Not more: at 3.2 kg even a good servo gives way.
2. **The heat:** start with a full battery. Hang **1.0 kg** on the foot, a bag with a bottle, **for 20 minutes**: what the knee bears on average. Hang it so low that it can fall only 2 cm, your feet out of the way: the leg lets go by itself when the battery is low, and after 30 minutes. Do not tap *Walk* while it hangs. Hold the thermometer to the case of the knee servo, through the slots. **Below 55 degrees: go on.** Above: leave the covers off and test again, or print the thighs in ASA. The servos sit in a box, and PETG gives way at 70 to 80 degrees. Take the bag off, then *Let go*.
3. **The night:** battery off, and leave the leg until tomorrow. Plastic gives way a little under new screws. Then take out the 4 + 4 horn screws of hip and knee one after the other, put a drop of thread lock into the thread of the horn, not on the screw and not on the plastic, and tighten again. New lines of paint. At the hip you will not get there again without taking nose or tail and a shoulder off.
4. The leg weighs about 372 g.

All good? Then order the rest and print the beds C and D: 102 hours.

# Second round: the dog

With the second parcel. A good place to stop is after step 12: all four legs hang and turn freely. Do the wiring rested.

## 9. Three more legs, ten more horns

*About 5 hours. You need: the stick of step 3; 3 thighs with cover, heel, strip; 3 forks, 3 shins, 3 feet; 10 servos, 10 horns, 10 M3 x 6; per leg what steps 6 to 8 say.*

**First the ten new servos, one after the other:** the stick on, •••, *Try a servo*, hands away. 8 cm, like the first one? One that moves 11.5 cm goes back: later the phone looks at one knee only. Battery off whenever you plug one in or out.

Then steps 4 to 8 again, three times, without scale, thermometer and phone; the night stays. For the horns there is now a menu. Pull out the plugs of the finished leg, or it jumps too. Then ••• and *All servos to the middle*.

| Leg | Fork | Shin | Caps of the jig |
|---|---|---|---|
| front left (done) | `fork_a` | `shin_left` | HIP L, KNEE L |
| front right | `fork_b` | `shin_right` | HIP R, KNEE R |
| back left | `fork_b` | `shin_left` | HIP L, KNEE L |
| back right | `fork_a` | `shin_right` | HIP R, KNEE R |

The four **roll servos** get their horns with the cap ROLL. The spare servo stays in its bag.

Now all other inserts, about an hour:

- **Hull:** 12 at each end for the servos (short ones below) and the shoulders, 8 on top for the lid, 4 inside for the tray.
- **Shoulders:** 4 each on the outer side. **Tail:** one for the latch. **Lid:** only in the holes that you will use.

## 10. Roll servos into the hull

*Half an hour. You need: hull, 4 servos with their horns, 16 M3 x 8, 16 washers of 6 mm.*

![Roll servos into the hull](../pictures/step10_roll.webp)

Two at each end, from outside. Cable end first, down, tilted, then swing the top in. M3 x 8 with washers of 6 mm.

## 11. Hang on the legs

*An hour, and a night. You need: 4 legs, 16 M3 x 8, 16 washers of 6 mm, a hex key of 100 mm, thread lock.*

![Hang on the legs](../pictures/step11_legs.webp)

1. Put four M3 x 8 with their washers and a little grease under the washers into the holes at the bottom of the hub. The opening lets your fingers in.
2. Push the leg onto the horn of the roll servo.
3. Tighten the four screws through the four channels in the axle.
4. Here too: leave it over night, then one screw after the other out, a drop of thread lock into the horn, in again. After step 12 the shoulder is on, and only the long key gets there.

## 12. Shoulders: the second bearing

*An hour. You need: 2 shoulders, 4 bay covers, 4 bearings 6704, 8 M3 x 12, fuse, XT60 pair, 4 cable ties.*

![Shoulders: the second bearing](../pictures/step12_shoulder.webp)

![The back shoulder, seen from inside the dog. Left in the wall the fuse, right the XT60 pair](../pictures/step12_shoulder_back.webp)

1. **The back shoulder on the table first,** as in the second picture: tie the **fuse** on one side of the wall in its middle and the plugged **XT60 pair** on the other, two ties through the slots. The female half looks to the tail, as the arrow does, the long wires to the hull.
2. Two 6704 into each shoulder, from the side of the hull. They sit 1 mm deeper than they need to: along the axle only the horn holds the leg.
3. Slide the four **bay covers** into the grooves at the ends of the hull, from above. Deck and lid will hold them.
4. **Cables first.** Put the two plugs of each leg through the window of the loose shoulder, from outside to inside, and on through the opening in the end of the hull.
5. Now push the shoulder over both axles until it meets the hull, and pull the cables along. 4 M3 x 12, deep in the holes of the end plate.

Every joint is now held on both sides. Turn each leg by hand through its whole way: it must run free, and no cable may get tight.

## 13. Electronics

*Two to three hours. You need: tray, stand, the boards of step 2, 4 M3 x 8, 4 servo extensions, 12 jumpers, cable ties, hot glue, heat shrink, wire, soldering iron, multimeter.*

![Electronics](../pictures/step13_tray.webp)

1. Boards onto the tray, a cable tie around each. The ESP32 stands on its two high walls, USB port to the left, jumpers on its pins below.
2. Lower the tray into the hull, 4 M3 x 8. The third regulator stands on its edge in the nose, a cable tie through the two slots of the front end plate. It does not fit through the opening of that plate, only its wires do. So cut them in the middle and put the ends through. Between them solder pieces of wire that are at least as thick, red to red and black to black, until each wire is about 30 cm long. Heat shrink over each joint. Then plug in the battery as in point 4, with no servo on the power board: columns 19 to 22 have to show 6.0 V, plus on row E, minus on row F.
3. Battery off. Plug in the servos, the brown or black wire on row F. **Anywhere, the phone finds them;** only the front left leg and back left roll on columns 3 to 6, the front right leg and back right roll on columns 11 to 14 and the back hips and knees on columns 19 to 22, so that no regulator does the work of two. Twelve jumpers from row C to any channels of the PCA9685. The knees need the extensions.
4. Push the two plates of the stand into each other and put the dog on it, its feet in the air. Pull the XT60 pair apart and plug the battery straight onto the long wires. Hands away. On the phone •••, *Find the wires again*, then tap what moves, twelve times. One does not move? The phone says which. *All 12 found*: battery off.
5. **Now nothing may shake loose.** The dog hits the floor four times a second, and one lost signal makes a leg go limp. A drop of **hot glue** on every row of plugs, heat shrink over every joint with an extension, and one cable tie at each opening of the hull that takes the pull of the cables.

## 14. Tail, nose, lid

*An hour. You need: tail, back plate, cap, nose, window, USB plug, lid, 18 M3 x 8, 2 nuts.*

![Tail, nose, lid](../pictures/step14_close.webp)

1. **Tail:** break ten thin walls out, they were only for the printer: six in the wide hollow around the hole for the plug, four in the hollow above the opening for the battery. Panel plug from outside into its pocket, 2 M3 x 8, 2 nuts behind. The eye of the soft **cap** goes under one of the screws.
2. Plug the two halves of the XT60 together. Tail on, 4 M3 x 8. Click the black **back plate** over them.
3. **Nose:** break the five thin posts out of its opening. Nose on, the 4 screws go in through the opening. Then click in the black **window**, or `window_camera` with a Raspberry Pi camera behind it. To get it out again, a fingernail in the gap.
4. **Lid**, 8 M3 x 8. It closes the body, and only then does the body stop twisting. Press the plug into the USB hole.

## 15. Battery drawer

*10 minutes. You need: drawer, 2 stops, latch, 1 M3 x 8, battery, alarm.*

![Battery drawer](../pictures/step15_battery.webp)

Screw the **latch** to the tail, only so tight that it still turns by hand. Plug the two stops into the holes in front of and behind the battery, leads to the back. The alarm goes onto the balance plug and lies behind the battery. Latch aside, slide the drawer in until its rim stops at the tail, the thick leads come out at the top of its door. Latch down: it clicks.

**Do not plug the battery in yet.** The plug is the switch: plugged in, the dog is on; pull it, and it is off. Pull it whenever you stop. Is the USB cable in too? Then tap *Servos off* first. Keep the plug where your hand finds it.

Later: walks nose-heavy or tail-heavy? Move battery and stops by one hole, 8 mm.

## 16. Straight legs, on the stand

*An hour. You need: stand, both gauges, steel ruler, your phone, the soft rings.*

![Straight legs, on the stand](../pictures/step16_zero.webp)

![All 12 found, and every joint as on the phone](../pictures/phone_16.webp)

1. The dog on its stand, its feet in the air. **Hands away:** a servo that gets its first signal jumps. Battery plug in, the phone back into the WiFi of the dog, *Go on*.
2. The phone shows one joint after the other as it should stand. Press the arrows until yours does, then *It fits*. Two helpers see it better than the eye:
   - **Roll:** lay the ruler across the deck, above the forks. The gap down to the fork is 3.0 mm, as thick as the plate of the gauge: slide its edge in.
   - **Hip, then knee:** hold the gauge against the leg, holes over the two round bosses, hook on the flat top of the fork, prongs around the shin. The hip is right when the hook lies flat, the knee when the prongs go on. The other gauge is for the right side.
   - **The first leg** has its zero already, set by eye. Hold the gauge against it too. It does not go on? At the end •••, *Set the zero again*.
3. *Does yours do the same?* All feet swing the same way, together. One goes against the others? *No, one goes another way*, then tap it: it is put right at once. Then it asks once more how far the servos turn. Now everything is saved.
4. Press the soft rings on: they snap over the bosses, the notch over the wedge. The dog falls on them, not on its screws.

## 17. The first steps

*An evening. You need: a towel, a floor, thread lock, a pen.*

![Ready. The stick. It lay down](../pictures/phone_17.webp)

1. **Still on the stand,** hands away: *Stand*. Listen: no servo should hum loudly. Push the stick: it walks in the air. Then *Lie down*. The legs fold, and the servos let go.
2. **On the floor:** set it on a towel just as it lies. *Stand*, hands away: it gets up slowly. It never does that by itself.
3. The stick drives it, the two small arrows let it step sideways, *Stop* makes it stand still. *Servos off* lets go at once, from the height at which it stands.
4. After a minute without a command **it lies down by itself**, and also when the battery is low: standing warms the knees as much as walking.
5. **After ten minutes of walking** put your finger on a knee servo, then the thermometer. Above 60 degrees: *Lie down* until it is cool.
6. **After half an hour** tighten the screws of the knees and the eight axles once more: they are free from outside. Look at the lines of paint. Has one moved at a hip or a roll joint? Then that shoulder comes off, see below.
7. *Lie down*, battery off, plug out.

# Repair

- **Shin, the part that breaks first by our calculation:** four M3 and one M5. Print a spare left and right.
- **Knee servo:** shin off, heel and cover out, then the servo comes out, tilted. Its cable runs through the thigh: lid off, unplug it, fork off the thigh, strip out, and pull the cable out through the hole.
- **A front leg off, 20 screws:** window, 4 of the nose, 8 of the lid, unplug the leg, 4 of the shoulder, 4 of the roll horn through the axle.
- **A back leg off, 20 screws:** black plate, 4 of the tail, pull the XT60 pair apart, then the same.
- **The screws in the horn of a hip:** lid and shoulder screws out as above, the shoulder 45 mm forward. Then the opening in the hub is free.
- **Four servos limp at once:** their regulator. Battery off, unplug these servos, battery on. Rows E and F have to show 6.0 V before anything goes in again.

A new servo: battery off, plug it in. The dog on its stand, battery on, hands away: •••, *All servos to the middle*, its horn on with the jig. Then •••, *Set the zero again*.

# The rest

Everything that the phone does can also come from a program: [PROTOCOL.md](https://github.com/abdumutalipabay0/itwalks/blob/main/firmware/PROTOCOL.md). Rather change the source? `../arduino/` has this dog as an Arduino sketch, with letters over the cable in place of the phone's pages.

If you build one, we would love to hear how it went: [tell us](https://github.com/abdumutalipabay0/itwalks/issues).
