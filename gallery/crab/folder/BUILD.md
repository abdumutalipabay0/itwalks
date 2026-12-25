# Crab: how to build it

Six legs, twelve SG90 servos. It scuttles left and right, about 10 cm a second in simulation. It cannot turn: its legs bend only sideways. Pick it up to point it elsewhere.

**It does not see the edge of the table.** It stops by itself 5 seconds after your last command, about half a metre. Put a rim or a hand there.

## Do these three things first

1. **Test one servo.** Buy the 5-pack first. Clamp one servo to a table edge, stick on the horn, bottle hung 4 cm from the shaft. It should lift 320 g; below 280 g do not use that kind here. Details: `simulation/parts.md`.
2. **Print `test_cradle.stl` and one `thigh.stl`.** The servo should drop into the cradle and slide into the thigh by hand without rattling, and the one-armed horn should lie flat in its bed. Too tight or loose: change `GAP` or the horn numbers at the top of `print/make_parts.py` and make the files again (needs Blender, free). The horn numbers are my weakest guess, so measure yours.
3. **Build one leg** and move it with the program before you print the other five.

## Buy

Before shipping. Servo 10-pack, boards and charger set: from web listings I found, some without a date. The small parts and the 5-pack: my estimate.

| Part | About |
|---|---|
| SG90 servos: a 5-pack to test, then a 10-pack (3 spare) | $26 |
| PCA9685 16-channel servo board | $7 |
| Arduino Nano clone with USB cable | $7 |
| Bluetooth module: HC-05 for Android, HM-10 for iPhone | $6 |
| 4 AA NiMH cells, 2000 mAh or more, with charger | $16 |
| Holder for 4 AA, 2 x 2 (about 63 x 32 x 28 mm), and a switch | $3 |
| Schottky diode 1N5817, two 1000 µF 10 V capacitors, female jumper wires, 8 screws M3 x 12, foam tape | $5 |
| **Sum** | **$70** |

*Added later by the makers of itwalks, not in the sum: a fuse of about 7.5 A with its holder. A short circuit on good NiMH cells can melt the wires.*

You own an AA charger or skip Bluetooth: $6 to $12 less. No alkaline cells: twelve servos draw about 3 A, up to 4.6 A, and alkalines collapse under that. So do cheap NiMH cells.

## Print

PLA or PETG, 0.2 mm layers, 3 walls, 20% infill, **no supports**; every file already lies the right way. 1 floor, 1 deck, 1 shell, 1 face, **6 thighs, 6 shins**. All six legs are the same part. Together about 125 g; if yours come out much heavier, use less infill.
Give each foot tip a skin of hot glue or silicone. Bare plastic slides on a polished table.

## Wire (battery out)

- Battery plus → fuse → switch → V+ on the servo board. Battery minus → GND on the servo board.
- V+ → diode → 5V pin of the Nano, the stripe of the diode towards the Nano. It keeps the Nano alive when the servos pull, and keeps USB from feeding the servos.
- One capacitor from the Nano's 5V to GND, one from V+ to GND. The stripe goes to GND.
- Nano A4 → SDA, A5 → SCL, 5V → VCC, GND → GND. V+ and VCC are never joined directly.
- Bluetooth: VCC → 5V, GND → GND, its TX → RX0 of the Nano. Leave its RX open. **Unplug it while you upload.**
- Servos, brown wire to GND:

| | hip | knee |
|---|---|---|
| front left | 0 | 1 |
| front right | 2 | 3 |
| middle left | 4 | 5 |
| middle right | 6 | 7 |
| back left | 8 | 9 |
| back right | 10 | 11 |

Left is the crab's own left. The eyes look forward.

## Put it together

1. Arduino IDE: install "Adafruit PWM Servo Driver Library", open `arduino/crab/crab.ino`, upload.
2. All servos plugged in, battery on, nothing on the shafts yet. Serial Monitor at 9600 baud, send `c`. Every servo goes to its middle and holds.
3. Knee servo into the thigh from the side with the horn bed; its ears are screwed on with the long screws from the bag.
4. Glue a one-armed horn into the bed of each thigh and shin, hub down. Press them on the centred servos **in the pose of `leg-pose.png`** (or "Build" in `robot.html`, which also shows the servo numbers) and put in the small middle screw. This pose is not the standing pose. The teeth allow only steps of 17°, the program does the rest.
5. Drop the six hip servos, leg attached, into the floor from above, ears between the two walls, cable into the gutter beside it. The left ones look forward with their shaft, the right ones back.
6. Lay the cables through the four holes of the deck, set the deck on, screw it from below with six M3. Leave the knee cables a loose loop.
7. Servo board across the front with foam tape, plugs towards the middle. Nano across the back, pins up. Bluetooth flat in the tail, battery in the hole. Face on with two M3. The shell just plugs in and lifts off for the battery.
8. Robot in the air, send `c`. For each servo (`n` = next): `+` `-` until it matches the picture, `t` moves it and says which way it should go, `f` reverses it. Expect to need `f` on the knees. Then `S` saves, `x` leaves.

## Scuttle

`w` goes to its left, `s` to its right, `x` stops, `o` lets the servos go. From the Serial Monitor, or from a phone with any Bluetooth serial terminal app at 9600 baud. First walk in the air, one hand on the switch. After a minute feel the servos: too hot to touch means stop.

## What the simulation says, and what nobody knows

WALKS: 0.95 m in 10 s, upright in 100 of 100 worlds with weak servos, loose gears and slippery floors, hottest servo at 32% of its strength (above a third nobody promises that it lasts). With bad servo copies at half strength it kept walking in only 26 of 40 worlds and would overheat, hence the test of one servo. It was tested for 409 g in all; weigh yours.
In the CAD model no part, servo or board cuts into another, in 30 poses of every leg across its range. Nobody has printed or built this crab, compiled this very program, or driven it on a real table. Worth a prototype, not a promise.
