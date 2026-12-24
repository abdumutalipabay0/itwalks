# Where the servo numbers come from

This table is written from `servos.json` beside this file, the only place where the numbers are kept. itwalks counts with exactly these. Checked in December 2026.

- **measured**: somebody hung a weight on a real one, or put a meter on it, and published the result.
- **measured on a similar one**: the same, but on a sister model.
- **listed**: a data sheet or a shop says so. Nobody is known to have checked it.
- **estimate**: worked out by us, because no source gives it.

No servo was measured for this project. Test your own: the ten-minute test in `parts.md`, then `--servo-test "300 g at 4 cm"`.
1 kg cm = 0.098 N m. 0.10 s for 60 degrees = 10.5 rad/s.

Listings are often too kind. In [one test of 16 cheap servos](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/) (in German, the numbers are in pictures)
they gave 50 to 116% of what their sellers say, the middle one 74%. Most tests are of a single copy, and yours may differ.

## The table

<!-- servos.json, written by web/make_servos.py: do not edit here -->
| Servo | At | Listed, kg cm | We use, kg cm (N m) | Basis | Speed, rad/s | Stall current | Weight |
|---|---|---|---|---|---|---|---|
| SG90 | 4.8 V | 1.8 | 1.8 (0.176) | listed only | 8.7 | 0.6 A | 9 g |
| ES08MA-II | 4.8 V | 1.5 | 1.5 (0.148) | listed only | 8.7 | estimate | 12 g |
| MG90S | 4.8 V | 1.8 | 1.8 (0.176) | listed only | 10.5 | 0.7 A | 13.4 g |
| MG92B | 5 V | 3.1 | 3.1 (0.304) | listed only | 8.1 | estimate | 13.8 g |
| S3003 | 4.8 V | 3.2 | 3.2 (0.311) | listed only | 4.55 | 0.43 A | 37 g |
| MG995 | 4.8 V | 9.4 | 7.9 (0.77) | measured, 1 copy | 5.5 | 1.6 A | 55 g |
| MG996R | 4.8 V | 9.4 | 7.9 (0.77) | measured on a similar one | 5.5 | 1.6 A | 55 g |
| DS3218 | 6.8 V | 21.5 | 17.0 (1.67) | measured, 2 copies | 7.5 | 3 A | 60 g |
| DS3225 | 6.8 V | 28.0 | 19.9 (1.95) | measured, 1 copy | 7.5 | 3.5 A | 60 g |
| DS3225SG | 7.4 V | 25.5 | 22.9 (2.25) | measured, 1 copy | 11.6 | 1.6 A, we count 4.1 | 67 g |
| DS3235 | 7.4 V | 35.0 | 24.9 (2.44) | measured, 1 copy | 9.5 | 2.3 A, we count 3.7 | 60 g |
| PDI-6221MG | 6 V | 20.3 | 12.3 (1.21) | measured, 2 copies | 6.5 | 3.2 A | 62 g |
| LD-27MG | 7.4 V | 20.0 | 19.4 (1.9) | measured, 1 copy | 6.5 | 1.4 A, we count 2.0 | 65 g |
| STS3215 | 7.4 V | 19.5 | 19.5 (1.91) | listed only | 5.5 | 2.5 A | 55 g |
| STS3215-12V | 12 V | 30.0 | 30.0 (2.94) | measured, 1 copy | 4.7 | 2.7 A | 55 g |
| STS3250 | 12 V | 50.0 | 50.0 (4.9) | measured, 1 copy | 8.1 | 4.7 A | 74.5 g |
| LX-16A | 7.4 V | 19.5 | 19.5 (1.91) | listed only | 5.5 | 2.7 A | 52 g |
| XL330-M288 | 5 V | 5.3 | 5.3 (0.52) | listed only | 10.8 | 1.47 A | 18 g |
| XL430-W250 | 12 V | 15.3 | 15.3 (1.5); lifts 9.7 (0.95) | measured on a similar one | 6.4 | 1.4 A | 57.2 g |

## Every number and its source

### SG90

A shop measured 1.7 kg cm and does not say how. Copies are often slower and weaker.

- torque, speed, mass, size, volts: **listed**, [source](https://towerpro.com.tw/product/sg90-analog/). The maker: 1.8 kg cm, 0.12 s for 60 degrees at 4.8 V, 9 g, 23 x 12.2 x 29 mm. Other sheets say 0.10 s.
- measured: **measured**, [source](https://protosupplies.com/product/servo-motor-micro-sg90/). 1.7 kg cm and 0.36 A, voltage and method not given.
- stall current: **listed**, [source](https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf). Below 0.6 A.
- current while turning: **listed**, [source](https://docs.baud-dance.com/assets/files/%E8%88%B5%E6%9C%BASG90%E8%A7%84%E6%A0%BC%E4%B9%A6-a814e35ca5db3b0d4da2ff7ae3dc3d01.pdf). 0.09 A here, 0.25 A 'typical' at ProtoSupplies.

### ES08MA-II

No independent test found.

- torque, speed, mass, size, volts: **listed**, [source](https://amainhobbies.com/emax-es08maii-12g-analog-metal-gear-servo-emx-sv-0275/p667829). 21 oz in = 1.5 kg cm, 0.12 s, 12 g, 23 x 11.5 x 24 mm at 4.8 V.
- stall current: **estimate**. Estimate: nobody lists it. Taken from torque x speed at 55% efficiency.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### MG90S

Many copies are far weaker: 20 from one shop lifted 30% of the listing or less in 2012. Test one before you buy more. The MG90 without S is another servo.

- torque, speed, mass, size, volts: **listed**, [source](https://towerpro.com.tw/product/mg90s-3/). The maker: 1.8 kg cm and 0.10 s at 4.8 V, 13.4 g, 22.8 x 12.2 x 28.5 mm.
- copies: **measured**, [source](https://habr.com/ru/articles/149038/). 20 copies from one shop: 0.54 kg cm or less. One shop, one year; our number is the genuine one.
- stall current: **measured**, [source](https://protosupplies.com/product/servo-motor-micro-mg90s/). 0.7 A at about 5 V, method not given. AZ-Delivery lists the same.
- current while turning: **listed**, [source](https://cdn.shopify.com/s/files/1/1509/1638/files/MG90S_Micro_Servo_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf). 0.10 to 0.25 A.

### MG92B

The figures are for 5.0 V, not 4.8. No independent test found.

- torque, speed, mass, size, volts: **listed**, [source](https://towerpro.com.tw/product/mg92b/). The maker: 3.1 kg cm and 0.13 s at 5.0 V, 13.8 g, 22.8 x 12 x 31 mm.
- stall current: **estimate**. Estimate: not found on a page that opened. Taken from torque x speed at 55% efficiency.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### S3003

Slow. No independent torque test found.

- torque, speed, mass, size, volts: **listed**, [source](https://www.botnroll.com/en/servos/2787-futaba-s3003-servo-motor.html). 3.17 kg cm and 0.23 s at 4.8 V, 37 g, 39.9 x 20.1 x 36.1 mm.
- stall current, current while turning: **measured**, [source](https://www.polytechforum.com/air/futaba-s3003-servo-current-draw-50231-.htm). Two used ones at 5.1 V: 0.43 A blocked, 0.105 A turning.

### MG995

One copy, measured at 6 V and scaled down to 4.8 V. It could be 0.86 N m.

- torque, measured, stall current: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/). One copy gave 9.8 kg cm and 2.0 A at 6 V. Scaled with the voltage: 7.8 kg cm and 1.6 A at 4.8 V.
- speed, mass, size, volts: **listed**, [source](https://towerpro.com.tw/product/mg995-robot-servo-180-rotation/). The maker: 0.19 s at 4.8 V, 55 g, 40.7 x 19.7 x 42.9 mm. It lists 9.4 kg cm.
- current while turning: **estimate**, [source](https://towerpro.com.tw/product/mg996r/). The maker lists 0.17 A turning without load. The upper end is an estimate: 36% of the stall current, the share in the sheet at Cornell.

### MG996R

No test of a genuine MG996R found. The torque is that of one MG995, which has the same data sheet. It could be 0.86 N m.

- torque, stall current: **similar**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/). One MG995 gave 9.8 kg cm and 2.0 A at 6 V. Scaled with the voltage: 7.8 kg cm and 1.6 A at 4.8 V.
- speed, mass, size, volts: **listed**, [source](https://towerpro.com.tw/product/mg996r/). The maker: 0.19 s at 4.8 V, 55 g, 40.7 x 19.7 x 42.9 mm. It lists 9.4 kg cm and 1.4 A.
- stall current: **measured**, [source](https://protosupplies.com/product/servo-motor-mg996-180-degree-rotation/). 1.3 to 1.5 A at about 5 V, method not given.
- current while turning: **estimate**, [source](https://towerpro.com.tw/product/mg996r/). The maker lists 0.17 A turning without load. The upper end is an estimate: 36% of the stall current, the share in the sheet at Cornell.

### DS3218

Two copies gave 15.4 and 18.7 kg cm. The weak one ran unevenly, so a healthy one may give 1.8 N m.

- torque, measured, stall current: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/?pageNo=4). Two copies at 6.8 V: 15.4 and 18.7 kg cm, 3.0 A both times. The first is on page 1 of the thread.
- speed, mass, volts: **listed**, [source](https://aifitlab.com/products/dsservo-ds3218-mg-servo-motor). 0.14 s at 6.8 V, 60 g. It lists 21.5 kg cm.
- size: **similar**, [source](https://cdn.shopify.com/s/files/1/0331/9994/7908/files/DS3225datasheet.pdf). The DS3225 of the same maker: 40 x 20 x 40.5 mm.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### DS3225

The usual MG type. Shops also sell a coreless DS3225SG, which is another servo.

- torque, measured, stall current: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/?pageNo=4). One copy at 6.8 V: 19.9 kg cm and 3.5 A.
- speed, mass, size, volts: **listed**, [source](https://cdn.shopify.com/s/files/1/0331/9994/7908/files/DS3225datasheet.pdf). 0.14 s at 6.8 V, 60 g, 40 x 20 x 40.5 mm. It lists 28 kg cm; shops say 25.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### DS3225SG

Coreless. The measured 1.6 A does not fit its speed, so we count with more. Do not size a regulator from 1.6 A.

- torque, measured, stall current: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/). One copy at 7.4 V: 22.9 kg cm and 1.6 A. At 6 V: 22.2 kg cm and 2.35 A.
- speed, mass, size, volts: **listed**, [source](https://aifitlab.com/products/dsservo-ds3225-sg-servo-motor). 0.09 s at 7.4 V, 67 g, 40 x 20 x 40.5 mm. Seen only in a search excerpt, the page did not open.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### DS3235

One copy, and its supply may have held it back, so it may be stronger. The listed 2.3 A is not possible, so we count with more.

- torque, measured: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/?pageNo=2). One copy of the SG type at 7.4 V: 24.9 kg cm, from the supply of a car's speed controller.
- speed, mass, size, volts, stall current: **listed**, [source](https://hajim.rochester.edu/me/sites/kelley/me240/DS3235-270_datasheet.pdf). 0.11 s and 2.3 A at 7.4 V, 60 g, 40 x 20 x 38.5 mm. It lists 35 kg cm.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### PDI-6221MG

Sold as 20 kg cm, gave 12 in two tests by two people.

- torque, measured: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/?pageNo=2). Two people, one copy each, at 6 V: 12.8 and 11.9 kg cm. The first is on page 1 of the thread.
- stall current: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/). 3.16 A at 6 V.
- speed, mass, size, volts: **listed**, [source](https://hobbyking.com/en_us/jx-pdi-6221mg-metal-gear-high-torque-digital-servo-20-32kg-0-16sec-62g.html). 0.16 s at 6 V, 62 g, 40.5 x 20.2 x 38 mm. Seen only in a search excerpt, the page did not open.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### LD-27MG

The measured 1.4 A does not fit its speed, so we count with more. Do not size a regulator from 1.4 A.

- torque, measured, stall current: **measured**, [source](https://www.rockcrawler.de/thread/44471-der-servo-test-thread-ist-den-werksangaben-zu-trauen/). One copy at 7.4 V: 19.4 kg cm and 1.4 A.
- speed, mass, volts: **listed**, [source](https://robotshop.com/products/hiwonder-hiwonder-ld-27mg-full-metal-gear-digital-servo-w-270-deg-control-angle-aluminium-case-robot-rc-car). 0.16 s at 7.4 V, 65 g, 54.5 x 20 x 47.5 mm with ears and shaft. Seen only in a search excerpt, the page did not open.
- size: **estimate**, [source](https://engineering.purdue.edu/477grp4/Files/refs/motors.pdf). Estimate: the case without ears, from the drawing of another servo of the same maker (HTS-30HS), which is as wide over its ears.
- current while turning: **estimate**. Estimate: 14 to 36% of the stall current, the range of the cheap servos whose current somebody measured.

### STS3215

No stall test found for the 7.4 V type. A friction model fitted by others gives about 2.2 N m.

- torque, speed, stall current, current while turning, rated, volts: **listed**, [source](https://docs.waveshare.com/ST3215_Servo). 19.5 kg cm, 52 rpm, 2.5 A blocked, 0.15 A turning, rated load 5 kg cm at 7.4 V.
- size, mass: **listed**, [source](https://evelta.com/st-3250-c002-12v-50kg-cm-copper-metal-gear-digital-servo-motor/). The STS3250 of the same maker has the same case, 45.22 x 24.72 x 35 mm. 55 g is from Feetech's sheet of the STS3215.

### STS3215-12V

Keeps its promise: 33 kg cm measured, 30 listed. We use the listing.

- measured, torque: **measured**, [source](https://robonine.com/ru/smart-serial-servo-motor-comparison-robotics/). One copy at 12 V: 33 kg cm and 2.8 A. The test is by a firm that sells arms with these servos.
- speed, stall current, current while turning, rated, volts: **listed**, [source](https://docs.waveshare.com/ST3215_Servo). 30 kg cm, 45 rpm, 2.7 A blocked, 0.20 A turning, rated load 10 kg cm at 12 V.
- size: **listed**, [source](https://evelta.com/st-3250-c002-12v-50kg-cm-copper-metal-gear-digital-servo-motor/). The STS3250 of the same maker has the same case, 45.22 x 24.72 x 35 mm.
- mass: **estimate**. Estimate: 55 g, as Feetech lists for the 7.4 V type.

### STS3250

Its protection cuts in after a moment above 25 kg cm. Swinging 20 kg cm it went from 40 to 70 C in 8 minutes.

- torque, measured, stall current: **measured**, [source](https://robonine.com/ru/smart-serial-servo-motor-comparison-robotics/). 52 kg cm and 4.7 A at 12 V. Another test by the same firm: a peak of 48 kg cm. We use the middle.
- speed: **measured**, [source](https://robonine.com/ru/feetech-sts3250-smart-actuator-evaluation-of-accuracy-torque-and-backlash/). 77.6 rpm at 12 V.
- mass, size, current while turning, rated, volts: **listed**, [source](https://evelta.com/st-3250-c002-12v-50kg-cm-copper-metal-gear-digital-servo-motor/). 74.5 g, 45.22 x 24.72 x 35 mm, 0.28 A turning, rated torque 16 kg cm.

### LX-16A

Listed only, nobody's test found. Our Arduino sketch cannot drive its bus.

- torque, speed, mass, size, volts, stall current, current while turning: **listed**, [source](https://cdn.robotshop.com/rbm/a5e9ab51-86bc-497b-adac-003de3088fb7/9/92896585-5e83-4c7c-a663-650b81e5978b/67e9729b_lx-16a-serial-bus-servo-user-manual.pdf). 19.5 kg cm and 0.19 s at 7.4 V, 52 g, 45.22 x 24.72 x 36.3 mm, 2.4 to 3 A blocked, 0.1 A turning. Some shops say 1.1 to 1.9 A. Seen only in a search excerpt, the page did not open.

### XL330-M288

A friction model fitted by others gives about 0.42 N m, so it may be weaker.

- torque, speed, mass, size, stall current, volts: **listed**, [source](https://emanual.robotis.com/docs/en/dxl/x/xl330-m288/). 0.52 N m, 103 rpm, 1.47 A at 5 V, 18 g, 20 x 34 x 26 mm.
- current while turning: **estimate**. Estimate: 6 to 14% of the stall current, as other bus servos draw.

### XL430-W250

Two torques: it moves 0.95 N m, heat is counted against the listed 1.50.

- torque, speed, mass, size, stall current, volts: **listed**, [source](https://emanual.robotis.com/docs/en/dxl/x/xl430-w250/). 1.5 N m, 61 rpm, 1.4 A at 12 V, 57.2 g, 28.5 x 46.5 x 34 mm. The maker says that real use is closer to its graph than to the stall torque.
- lift: **similar**, [source](https://arxiv.org/html/2502.00893). 0.94 N m measured on its twin, the 2XL430 (ToddlerBot, table 3). The maker's graph ends at 0.83 N m at 11.1 V.
- current while turning: **estimate**. Estimate: 6 to 14% of the stall current, as other bus servos draw.
<!-- end of servos.json -->

## Two torques

A servo can hold more than it can move: friction in its gears helps to hold and hinders lifting. For the XL430 the difference is known. It lifts about 0.95 N m, while its data sheet says
1.5 N m when blocked. itwalks lets it move no more than 0.95, and counts heat and current against 1.5, because the limits for heat come from tests that count that way.

## Current

"Turning" is the current of a servo that moves without load. It is not the few milliamps that a sheet calls idle: those are for a servo that
stands still with nothing to hold. Sources for turning cheap PWM servos differ by a factor of two to four, so itwalks prints currents as a range.

Some measured or listed stall currents cannot be true. Stall torque x speed without load, divided by volts x stall amps, says how much a servo promises for the current it admits.
For a simple motor it cannot pass 1, and gears and friction take their share. Believable servos come out at 0.41 to 0.76. DS3235, DS3225SG and LD-27MG come out above 0.85, even with measured
torque: the speed in the listing is too good, or the supply current of such a servo is not its motor current. itwalks then raises the current until the share is 0.85 and calls it an estimate.
Buy the regulator with room to spare.

Also expect a loss on the way: in one test 1.5 V of 6.8 V were lost between the supply and the servo's board at full pull.

## How much a servo can hold for long

Stall torque is for a moment. Feetech lists a rated load of 5 kg cm for the 7.4 V STS3215, 26% of its stall torque, and 10 kg cm for the 12 V type, 33%
([Waveshare](https://docs.waveshare.com/ST3215_Servo)). The PWM servos above have no rated load; for them itwalks takes a third, which is a rule of thumb.
The 12 V STS3215 held half of its stall torque for an hour and stayed at 48 C ([test](https://robonine.com/testing-of-feetech-sts3215-servomotor-backlash-repeatability-and-torque/)); holding is easier than moving.
In a [test by Dewesoft](https://dewesoft.com/blog/servo-motor-comparison-accuracy-efficiency) a Waveshare MG90S failed after about 15 minutes at half of its maximum torque.

## Cheap copies

- MG90S: 20 copies from one Chinese shop lifted 0.54 kg cm or less, 30% of the listing ([hexapod builder, 2012, in Russian](https://habr.com/ru/articles/149038/)). One shop, one year.
- MG90S: Vorpal Robotics, who built hexapods with them, say that copies typically have less than half the torque and draw more current, and that 10-15% have
  bad gears from the start or soon after ([wiki](https://vorpalrobotics.com/wiki/index.php/Tower_Pro_MG90S_Vs._Clones)). No measurements are shown, and they sold the genuine ones.
- SG90: one sheet lists 1.3 kg cm instead of 1.8 for the same name (the sheet with 0.75 A above). In a
  [comparison at York University](https://www.yorku.ca/professor/drsmith/2026/06/03/microservotests/) one of the cheapest, with "Tower Pro" on its label, was too weak to lift the test board.
- MG996R: a shop lists 13 kg cm and finds that a servo labelled digital and high-speed is neither (ProtoSupplies). The stall currents measured by others go from 1.3 to 3 A:
  different motors under one name.
- DS3218 and stronger are sold with 180 and with 270 degrees of travel under the same name: check it, and set `US_PER_RAD` in the sketch.

The verdict of itwalks weakens motors to 70% at most. A separate line, "With cheap copies", tries 45 to 60% and does not change the verdict. To know what yours give, use `--servo-test`.

## Not in the table

- Hiwonder LD-20MG and LD-220MG: the shop pages could not be opened. A search result shows 20 kg cm and 0.16 s at 7.4 V, 66 g, 0.1 A turning, no stall current; another shop says 0.20 s.
- HobbyKing HK15138: the page could not be opened. It is of the same class as the S3003.

Any servo can be used without being in the table: `"servo": {"torque": 1.96, "speed": 6.5, "mass": 0.066, "volts": 7.4}`, with `"amps"` (stall) and `"idle": [least, most]` if you know them.

## The clock of the PCA9685

Adafruit's [servo example](https://github.com/adafruit/Adafruit-PWM-Servo-Driver-Library/blob/master/examples/servo/servo.ino) says that the chip's own clock runs somewhere between about 23 and 27 MHz instead of 25.
All pulses are off by the same share: 8% of 1500 us is 120 us, 11 degrees. In the sketch, `k` in the setup measures it.
