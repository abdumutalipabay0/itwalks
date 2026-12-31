# Parts

This is what you buy and what you print for the dog. Do both in two steps: first one leg that moves, then the rest. `dog.py` writes this list from the drawing: when you change the dog, every number here follows.

## Buy

**You have DS3225 servos?** They need a third regulator and another power board, so take [the shopping list for DS3225](ds3225/parts.md).

**Order 1** is one leg, all electronics and the battery: about 372 dollars. **Order 2** is the rest: about 264. Together **about 636 dollars** with one spare servo and all filament, without shipping. **No charger for LiPo batteries yet?** Then it belongs to order 1: another 38 dollars, [this one](https://megadron.pl/en/products/skyrc-imax-b6-mini-charger-7945.html) for instance.
**The two columns "Order" count packs**, not pieces. A dollar figure without "about" is from a shop page seen on 27 December 2026 (euros and pounds at 1.17 and 1.27); "about" is a guess. The words in "Search for" work in any large shop, the link shows the size that we mean.

**Servos, electronics, battery. One large marketplace has all of it**

| Part | The dog needs | Pieces in a pack | Order 1, packs | Order 2, packs | Dollars | Search for | |
|---|---|---|---|---|---|---|---|
| DS3235 servo | 12 + 1 spare | 1 | 2 | 11 | 260 | DS3235SG servo 180 degree 25T coreless | DS3235 or DS3235SG, the coreless one. **Not RDS3235:** it has a second axle on its bottom and does not go into the thigh. For 180 degrees. 270 works too, but take all of one kind. [Another shop](https://integy.shop/products/servos-digital-servos-for-rc-cars-boats-planes-helicopters-c30374) has it for 28 ([link](https://www.robotdigg.com/product/1849)) |
| Metal servo horn, round, 20 mm, 25 teeth, four M3 threads on a circle of 14 mm | 12 | 10 | 1 | 1 | 26 | 25T round metal servo horn 20mm M3 | Not in the bag of the servo. Never a plastic arm. The same one, sold singly: [FIT0037](https://www.dfrobot.com/product-638.html), 3.20 each ([link](https://www.ebay.de/itm/196101496742)) |
| Battery 3S LiPo 2200 mAh, 50C, XT60, about 107 x 34 x 25 mm | 1 | 1 | 1 |  | 41 | 3S LiPo 2200mAh 50C XT60 | Up to 34.5 wide, 26 high and 150 long fits ([link](https://www.stefansliposhop.de/en/batteries/sls-xtron/sls-xtron-50c/sls-xtron-2200mah-3s1p-11-1v-50c-100c::2147.html)) |
| LiPo alarm, plugs onto the balance plug | 1 | 1 | 1 |  | about 3 | LiPo voltage alarm 1-8S | Lies in the drawer behind the battery |
| Regulator 6 V, 10 A, for 3S | 2 | 1 | 2 |  | 50 | Hobbywing UBEC 10A | Each feeds six servos. Two versions, both go onto the tray: 30603003 (V2), 45 x 20 x 16.2 mm, and the older 30603000, 43 x 32 x 12.5 mm, which costs more ([link](https://www.hobbywingdirect.com/collections/ubec/products/ubec-10a)) |
| ESP32 DevKitC with WROOM-32, 38 pins, 55 x 28 mm | 1 | 1 | 1 |  | 10 | ESP32 DevKitC WROOM-32 38 pin | The brain. Your phone talks to it over its own WiFi ([link](https://www.mouser.com/ProductDetail/356-ESP32-DEVKITC32E)) |
| USB cable with data, Micro-USB on the side of the ESP32, 1 m | 1 | 1 | 1 |  | about 4 | Micro-USB data cable 1m | Many old ones only charge. Another board may have USB-C: look at its socket |
| PCA9685 board, 16 channels, 62 x 25 mm, pins soldered on | 1 | 1 | 1 |  | about 6 | PCA9685 16 channel servo driver | A copy will do: only signals run through it. [The original](https://www.adafruit.com/product/815) costs 15 |
| 5 V converter for 12 V input, 1 A or more, about 22 x 17 mm | 1 | 1 | 1 |  | about 3 | mini buck converter 5V MP1584 | Only for the ESP32. Many arrive set to any voltage: step 2 sets it |
| Schottky diode 1N5817 | 1 | 10 | 1 |  | about 2 | 1N5817 | Between that converter and the ESP32: so the USB cable may be in while the battery is on |
| Perfboard 3 x 7 cm, 10 x 24 holes, 2.54 mm | 1 | 5 | 1 |  | about 4 | perfboard 3x7 cm double sided | The power board |
| Pin strip 40 x 1, 2.54 mm | 2 | 10 | 1 |  | about 4 | male pin header 40 pin 2.54 | 50 pins on the power board |
| Bare solid copper wire, 1.5 mm2, 20 cm | 1 | 1 | 1 |  | about 1 | solid copper wire 1.5 mm2 | The rails on the back of the power board. Strip a piece of house cable |
| Jumper wires, female to female, 10 to 15 cm | 20 | 40 | 1 |  | about 4 | dupont jumper female female 10cm | 12 signals, 4 from the ESP32 to the PCA9685, 2 from the power board to them, and 2 that you cut in half: for the 5 V converter and for the thin wire of the battery |
| Capacitor 2200 uF, 16 V, 12.5 mm thick, 25 long | 2 | 5 | 1 |  | about 3 | 2200uF 16V low ESR | One for each regulator, on the power board |
| Resistors 30k and 10k, metal film, 1%, 1/4 W | 1 | 1 | 1 |  | about 2 | metal film resistor kit 1% | So that the dog knows how full its battery is |
| Plug XT60E-M for a panel | 1 | 1 | 1 |  | 1 | XT60E-M panel mount male | In the back. It is the switch: pull it, and the dog is off ([link](https://www.tme.com/us/en-us/details/xt60e-m)) |
| Plugs XT60 for wires, male and female | 1 | 1 | 1 |  | about 2 | XT60 connector pair | Between the plug in the back and the fuse: there the tail comes off its cables |
| Blade fuse 20 A in a holder with 14 AWG wire | 1 | 1 | 1 |  | 3 | inline blade fuse holder 14AWG 20A | In the plus wire ([link](https://www.zoro.com/optifuse-in-line-for-regular-blade-14awg-20a-lpr-01b-14b/i/G213839982)) |
| Wire: 1 m 14 AWG red and black, 1 m 18 AWG red and black; heat shrink; solder | 1 | 1 | 1 |  | about 15 | silicone wire 14AWG 18AWG | Soft silicone wire |
| Servo extension 150 mm | 4 | 1 | 1 | 3 | 2 | servo extension 150mm | The cables of the knees are too short without it ([link](https://www.dfrobot.com/product-829.html)) |
| Braided sleeve 6 mm, 1 m, black | 1 | 1 | 1 |  | about 4 | braided cable sleeve 6mm | Around both cables of a leg where they bend at the hip |
| Cable ties 2.5 x 100 mm | 30 | 100 | 1 |  | about 3 | cable ties 2.5x100 |  |

**Screws and bearings**

| Part | The dog needs | Pieces in a pack | Order 1, packs | Order 2, packs | Dollars | Search for | |
|---|---|---|---|---|---|---|---|
| Ball bearing 625ZZ, 5 x 16 x 5 mm | 8 | 10 | 1 |  | 7 | 625ZZ bearing | Hip and knee ([link](https://www.123-3d.co.uk/123-3D-Ball-bearing-625ZZ-10-pack-i1672.html)) |
| Ball bearing 6704-2RS, 20 x 27 x 4 mm | 4 | 1 | 1 | 3 | 24 | 6704-2RS bearing 20x27x4 | Around the axles of the roll joints. Also sold as 61704. One comes first: the test piece needs it ([link](https://vxb.com/products/mr6704-2rs-ball-bearing-double-sealed-bore-dia-20m)) |
| Heat-set insert M3, 5.7 long, 4.6 outside | 53 | 100 | 1 |  | 11 | heat set insert M3 5.7mm | Hole 4.0 mm. The ones with 5.0 outside do not fit ([link](https://www.prusa3d.com/product/heat-set-inserts-m3-standard-100-pcs/)) |
| Heat-set insert M3 short, 3 long, 4.6 outside | 24 | 100 | 1 |  | 11 | heat set insert M3 3mm short | Under the ear beside the cable of a servo ([link](https://www.prusa3d.com/product/heat-set-inserts-m3-short-100-pcs/)) |
| Heat-set insert M5, 5.8 long, 7.1 outside | 8 | 50 | 1 |  | 12 | heat set insert M5 5.8mm | Hole 6.5 mm. For the axles ([link](https://www.prusa3d.com/product/heat-set-inserts-m5-short-50-pcs/)) |
| Screw M3 x 8, socket head | 119 | 100 | 1 | 1 | 12 | M3x8 socket head 100 pcs | Nearly everywhere ([link](https://www.zoro.com/zoro-select-m3-050-socket-head-cap-screw-black-oxide-steel-8-mm-length-100-pk-m070000300008/i/G2947734)) |
| Screw M3 x 12, socket head | 8 | 50 |  | 1 | about 5 | M3x12 socket head | The two shoulders |
| Screw M3 x 6, button head | 12 | 50 | 1 |  | about 5 | M3x6 button head ISO 7380 | The middle of each horn. A higher head would block the leg |
| Screw M5 x 12, button head | 8 | 10 | 1 |  | about 4 | M5x12 button head ISO 7380 | The axles. Not longer: the tip would touch the servo |
| Washer M3, 6 mm outside, DIN 433 | 64 | 100 | 1 |  | about 4 | M3 washer DIN 433 | Under all screws in servo ears and in the hubs |
| Washer M3, 7 mm outside, DIN 125 | 32 | 100 | 1 |  | about 3 | M3 washer DIN 125 | Under the screws in the horns of hip and knee |
| Nut M3 | 2 | 100 | 1 |  | about 2 | M3 nut | Behind the battery plug |
| Thread lock, medium (blue) | 1 | 1 | 1 |  | about 7 | medium threadlocker 243 | One drop into the metal thread, never on the plastic |

**Filament**

| Part | The dog needs | Pieces in a pack | Order 1, packs | Order 2, packs | Dollars | Search for | |
|---|---|---|---|---|---|---|---|
| PETG, graphite grey, 1 kg | 854 g | 1000 g | 1 |  | 20 | PETG 1kg graphite grey | Body, thighs ([link](https://www.matterhackers.com/store/c/thriftymake-filament/thriftymake-petg)) |
| PETG, black, 1 kg | 748 g | 1000 g | 1 |  | 20 | PETG 1kg black | Forks, shins, window, back plate, test pieces and helpers ([link](https://www.matterhackers.com/store/c/thriftymake-filament/thriftymake-petg)) |
| TPU 95A, black, 500 g | 31 g | 500 g | 1 |  | 35 | TPU 95A black | Feet, rings and all that is soft ([link](https://www.prusa3d.com/en/product/prusament-tpu-95a-jet-black-500g-nfc/)) |

**If you need it or like it**

| Part | Dollars | Search for | |
|---|---|---|---|
| LiPo charger with balancer | 38 | LiPo balance charger 3S | If you have none ([link](https://megadron.pl/en/products/skyrc-imax-b6-mini-charger-7945.html)) |
| TPU 95A in your own color | 27 | TPU 95A orange | For the orange rings of the pictures: bed `B4_rings`. Black ones do the same ([link](https://www.3djake.com/esun/etpu-95a-clear-orange)) |
| Raspberry Pi Camera Module 2 or 3, four M2 x 6 | about 25 | Raspberry Pi Camera Module 3 | Behind `window_camera`. It needs a Raspberry Pi, on the deck ([link](https://www.raspberrypi.com/products/camera-module-3/)) |

**Another servo.** The DS3225 has the same case and takes the same parts. 13 of them cost about 39 dollars less, but a third regulator costs 25 more. We recommend the DS3235 all the same: a knee gets short blows at every step, and it stands further away from its limit. The DS3218 has the same case too, but it is weaker and needs shorter legs: ask your agent for the dog with DS3218. MG996R: a smaller dog with its own files, in [mg996r/](mg996r/), at the limit of its servos.

**Tools:** soldering iron, hex keys 2.5 mm (one at least 100 mm long, for the shoulders, and one with a short arm of 20 mm), 2 mm and 3 mm, side cutters, multimeter, steel ruler, clamp, kitchen scale up to 5 kg, kitchen thermometer with a probe, hot glue, tweezers, a pen for paint lines, a few sheets of printer paper, a drill with 3.5 and 6 mm for the stick of step 3. A little grease and a drop of all-purpose glue.

## Print

Two materials: PETG for everything hard, TPU for everything soft. Three settings: **legs 6 walls and 40%, body 3 walls and 15%, soft parts 2 walls and 10%**, always gyroid, 0.2 mm layers, 0.4 mm nozzle. **No part needs support.** Every file lies the right way.

`print/plates/` has full beds, in the order in which you build. **A bed of 210 x 210 mm is enough:** the longest part is 190 mm, and everything lies in the middle. PrusaSlicer takes walls, infill and the brim of hull, tail and feet from the file. In another slicer set them yourself: walls and infill stand in the name, the brim is 5 mm.

| Bed | On it | Set | Hours | Grams |
|---|---|---|---|---|
| `A_test_first_black_PETG_6walls_40` | TEST_FIRST_servo, TEST_FIRST_plate, horn_jig | 6 walls, 40% | 6.7 | 80 |
| `B1_first_thigh_graphite_PETG_6walls_40` | thigh, cover, heel | 6 walls, 40% | 7.1 | 82 |
| `B2_first_fork_and_shin_black_PETG_6walls_40` | fork_a, shin_left | 6 walls, 40% | 8.9 | 110 |
| `B3_soft_black_TPU_2walls_10` | 4 x foot, 4 x bumper_knee, 4 x strip, usb_plug, cap | 2 walls, 10% | 2.2 | 22 |
| `B4_rings_accent_TPU_2walls_10` | 4 x bumper_hip, 2 x stop | 2 walls, 10% | 0.9 | 10 |
| `C1_thighs_graphite_PETG_6walls_40` | 3 x thigh, 3 x cover, 3 x heel | 6 walls, 40% | 21.4 | 247 |
| `C2_forks_black_PETG_6walls_40` | fork_a, 2 x fork_b, latch | 6 walls, 40% | 16.5 | 210 |
| `C3_shins_black_PETG_6walls_40` | shin_left, 2 x shin_right | 6 walls, 40% | 10.2 | 119 |
| `D1_hull_graphite_PETG_3walls_15` | hull | 3 walls, 15% | 14.0 | 170 |
| `D2_shoulders_graphite_PETG_3walls_15` | 2 x shoulder | 3 walls, 15% | 12.2 | 151 |
| `D3_ends_and_tray_1_graphite_PETG_3walls_15` | nose, tray | 3 walls, 15% | 6.2 | 76 |
| `D3_ends_and_tray_2_graphite_PETG_3walls_15` | tail | 3 walls, 15% | 3.1 | 39 |
| `D4_lid_graphite_PETG_3walls_15` | lid | 3 walls, 15% | 5.2 | 58 |
| `D5_drawer_and_covers_graphite_PETG_3walls_15` | drawer, 4 x bay_cover | 3 walls, 15% | 2.6 | 30 |
| `D6_black_plates_black_PETG_3walls_15` | window, window_camera, back_plate | 3 walls, 15% | 1.4 | 18 |
| `D7_helpers_1_black_PETG_3walls_15` | stand_along | 3 walls, 15% | 2.5 | 40 |
| `D7_helpers_2_black_PETG_3walls_15` | stand_across | 3 walls, 15% | 2.0 | 32 |
| `D7_helpers_3_black_PETG_3walls_15` | gauge_left, gauge_right | 3 walls, 15% | 4.6 | 59 |
| `E_spare_shins_black_PETG_6walls_40` | shin_left, shin_right | 6 walls, 40% | 6.8 | 80 |

The dog weighs 1336 g of plastic and prints in 111 hours at 60 mm/s; test pieces, gauges, stand and the window for a camera take 218 g and 16 hours more, two spare shins 7 hours. By PrusaSlicer. A fast printer needs about 60% of that time.
Test pieces and the first leg together: 26 hours. Then come the second parcel and 102 hours of printing.

- **Leave supports off,** even if the slicer warns of bridges in hull, nose, tail and thigh and of an overhang in the fork. The longest bridge is 20 mm, above the roll servos, and everything that hangs is held on two sides.
- PETG, not PLA: PLA gets soft beside warm servos. PLA is fine for stand and gauges.
- **Window and back plate** lie on their face. On a smooth sheet they shine. Or cut the window from 1.5 mm black acrylic by [window.svg](print/window.svg), 1:1, and hold it with thin double-sided tape.
- **Nose and tail** have thin posts in their openings that carry an edge or a floor while it prints. Break them out.

<details><summary>Every part alone</summary>

| File | Times | Grams each | Hours each |
|---|---|---|---|
| `TEST_FIRST_servo_1x_black_PETG_6walls_40.stl` | 1 | 41 | 3.5 |
| `TEST_FIRST_plate_1x_black_PETG_6walls_40.stl` | 1 | 17 | 1.6 |
| `horn_jig_1x_black_PETG_6walls_40.stl` | 1 | 21 | 1.7 |
| `thigh_4x_graphite_PETG_6walls_40.stl` | 4 | 80 | 6.8 |
| `fork_a_2x_black_PETG_6walls_40.stl` | 2 | 70 | 5.5 |
| `fork_b_2x_black_PETG_6walls_40.stl` | 2 | 70 | 5.5 |
| `shin_left_2x_black_PETG_6walls_40.stl` | 2 + 1 spare | 40 | 3.4 |
| `shin_right_2x_black_PETG_6walls_40.stl` | 2 + 1 spare | 40 | 3.4 |
| `latch_1x_black_PETG_6walls_40.stl` | 1 | 0.9 | 0.1 |
| `foot_4x_black_TPU_2walls_10.stl` | 4 | 3.6 | 0.4 |
| `bumper_knee_4x_black_TPU_2walls_10.stl` | 4 | 1.0 | 0.1 |
| `bumper_hip_4x_accent_TPU_2walls_10.stl` | 4 | 1.0 | 0.1 |
| `strip_4x_black_TPU_2walls_10.stl` | 4 | 0.4 | 0.0 |
| `usb_plug_1x_black_TPU_2walls_10.stl` | 1 | 0.5 | 0.1 |
| `cap_1x_black_TPU_2walls_10.stl` | 1 | 1.3 | 0.1 |
| `stop_2x_accent_TPU_2walls_10.stl` | 2 | 2.8 | 0.3 |
| `window_1x_black_PETG_3walls_15.stl` | 1 | 6.8 | 0.5 |
| `window_camera_1x_black_PETG_3walls_15.stl` | 1 | 7.0 | 0.6 |
| `back_plate_1x_black_PETG_3walls_15.stl` | 1 | 4.6 | 0.3 |
| `cover_4x_graphite_PETG_6walls_40.stl` | 4 | 2.0 | 0.3 |
| `heel_4x_graphite_PETG_6walls_40.stl` | 4 | 0.5 | 0.1 |
| `bay_cover_4x_graphite_PETG_3walls_15.stl` | 4 | 2.9 | 0.2 |
| `hull_1x_graphite_PETG_3walls_15.stl` | 1 | 170 | 14.0 |
| `lid_1x_graphite_PETG_3walls_15.stl` | 1 | 58 | 5.2 |
| `shoulder_2x_graphite_PETG_3walls_15.stl` | 2 | 76 | 6.1 |
| `nose_1x_graphite_PETG_3walls_15.stl` | 1 | 41 | 3.2 |
| `tail_1x_graphite_PETG_3walls_15.stl` | 1 | 39 | 3.1 |
| `tray_1x_graphite_PETG_3walls_15.stl` | 1 | 35 | 3.0 |
| `drawer_1x_graphite_PETG_3walls_15.stl` | 1 | 18 | 1.9 |
| `gauge_left_1x_black_PETG_3walls_15.stl` | 1 | 30 | 2.3 |
| `gauge_right_1x_black_PETG_3walls_15.stl` | 1 | 30 | 2.3 |
| `stand_along_1x_black_PETG_3walls_15.stl` | 1 | 40 | 2.5 |
| `stand_across_1x_black_PETG_3walls_15.stl` | 1 | 32 | 2.0 |

</details>

## Which cable goes where

**Anywhere: the phone finds them.** Only on the power board two regulators share the work, so each leg stays on the columns of its own:

| Plugs of | Columns | Regulator |
|---|---|---|
| the left legs | 5 to 10 | 1 |
| the right legs | 15 to 20 | 2 |

From the pin above each plug, row C, a yellow jumper goes to any channel of the PCA9685.
