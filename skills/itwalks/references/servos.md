# Where the servo numbers come from

The table `SERVOS` in `scripts/itwalks.py` uses these figures. Checked in December 2026.

- **listed**: a data sheet or a shop says so. Nobody here has checked it.
- **measured**: somebody put a meter or a weight on a real one and published the result.
- **estimate**: worked out by us, because no source gives it.

No servo was measured for this project. Test your own: the ten-minute test in `parts.md`, then `--servo-test "300 g at 4 cm"`.
1 kg cm = 0.098 N m. 0.10 s for 60 degrees = 10.5 rad/s.

## Strength, speed, weight

| Servo | At | Stall torque | Speed without load | Weight | Source |
|---|---|---|---|---|---|
| SG90 | 4.8 V | 1.8 kg cm listed; 1.7 measured, voltage not given | 0.10 s listed at 4.8 V by some, 0.12 by others | 9 g listed (other sheets 10 and 11 g) | [Luxorparts](https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf), [ProtoSupplies, measured](https://protosupplies.com/product/servo-motor-micro-sg90/) |
| ES08MA-II | 4.8 V | 21 oz in = 1.5 kg cm listed (other shops 1.6) | 0.12 s listed | 12 g listed | [AMain](https://amainhobbies.com/emax-es08maii-12g-analog-metal-gear-servo-emx-sv-0275/p667829) |
| MG90S | 4.8 V | 1.8 kg cm listed | 0.10 s listed (the same sheet also says 0.12) | 13.4 g listed | [AZ-Delivery](https://cdn.shopify.com/s/files/1/1509/1638/files/MG90S_Micro_Servo_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf) |
| MG92B | 4.8 V | 3.1 kg cm listed (other shops: at 5 V) | 0.13 s listed | 14 g listed (13.8 g at other shops) | [Adafruit](https://www.adafruit.com/product/2307) |
| S3003 | 4.8 V | 3.17 kg cm listed | 0.23 s listed | 37 g listed | [Bot'n Roll](https://www.botnroll.com/en/servos/2787-futaba-s3003-servo-motor.html) |
| MG996R | 4.8 V | 9.4 kg cm listed (11 at 6 V) | 0.17 s listed | 55 g listed | [sheet at Cornell](https://people.ece.cornell.edu/land/courses/ece4760/FinalProjects/f2017/kmv48_rp625/kmv48_rp625/kmv48_rp625/MG996RTowerPro.pdf) |
| DS3218 | 6.8 V | 21.5 kg cm listed; we use 20, the number in its name | 0.14 s listed | 60 g listed | [AIFIT Lab](https://aifitlab.com/products/dsservo-ds3218-mg-servo-motor) |
| DS3225 | 6.8 V | 28 kg cm listed in one sheet, 24.5 in another (seen only in a search result); we use 24.5 | 0.14 s listed | 60 g listed | [DSSERVO sheet](https://cdn.shopify.com/s/files/1/0331/9994/7908/files/DS3225datasheet.pdf), [52Pi](https://wiki-md.52pi.com/docs/D-0001) |
| DS3235 | 7.4 V | 35 kg cm listed | 0.11 s listed | 60 g listed | [DSSERVO sheet at Rochester](https://hajim.rochester.edu/me/sites/kelley/me240/DS3235-270_datasheet.pdf) |
| STS3215 | 7.4 V | 19.5 kg cm listed | 0.192 s listed | 55 g listed in Feetech's own sheet | [Waveshare](https://docs.waveshare.com/ST3215_Servo) |
| STS3215-12V | 12 V | 30 kg cm listed | 0.222 s listed | 55 g: estimate, taken from the 7.4 V type | [Waveshare](https://docs.waveshare.com/ST3215_Servo) |
| XL330-M288 | 5 V | 0.52 N m listed | 103 rpm listed | 18 g listed | [ROBOTIS](https://emanual.robotis.com/docs/en/dxl/x/xl330-m288/) |
| XL430-W250 | 12 V | 1.5 N m listed | 61 rpm listed | 57.2 g listed | [ROBOTIS](https://emanual.robotis.com/docs/en/dxl/x/xl430-w250/) |

## Current

"Turning" is the current of a servo that moves without load. It is not the few milliamps that a sheet calls idle: those are for a servo that
stands still with nothing to hold. Sources for turning cheap PWM servos differ by a factor of two to four, so itwalks prints currents as a range.

| Servo | Stall | Turning without load |
|---|---|---|
| SG90 | below 0.6 A listed ([Luxorparts](https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf)); 0.75 A listed ([another SG90 sheet](https://docs.baud-dance.com/assets/files/%E8%88%B5%E6%9C%BASG90%E8%A7%84%E6%A0%BC%E4%B9%A6-a814e35ca5db3b0d4da2ff7ae3dc3d01.pdf)); 0.36 A measured at 5 V ([ProtoSupplies](https://protosupplies.com/product/servo-motor-micro-sg90/)). We use 0.6 | 0.09 A listed (the other sheet) to 0.25 A "typical" (ProtoSupplies) |
| ES08MA-II | nobody lists it. Estimate: 0.5 A | estimate: 14-36% of stall |
| MG90S | 0.7 A listed (AZ-Delivery), 0.7 A measured at 5 V ([ProtoSupplies](https://protosupplies.com/product/servo-motor-micro-mg90s/)) | 0.10-0.25 A listed (AZ-Delivery) |
| MG92B | not found on a page we could open; a search result shows "up to 1.2 A". Estimate: 0.9 A | estimate: 14-36% of stall |
| S3003 | 0.43 A measured at 5.1 V, two used ones ([forum](https://www.polytechforum.com/air/futaba-s3003-servo-current-draw-50231-.htm)) | 0.105 A measured, same test |
| MG996R | 2.5 A listed at 6 V (Cornell sheet), which is 2.0 A at 4.8 V, because stall current follows the voltage. Measured: 1.3-1.5 A at about 5 V ([ProtoSupplies](https://protosupplies.com/product/servo-motor-mg996-180-degree-rotation/)), 3 A at a voltage not given ([Pimoroni forum](https://forums.pimoroni.com/t/servo-2040-max-current-draw-from-18-high-torque-servos/28625)) | 0.17-0.40 A measured at 5 V (ProtoSupplies); 0.5-0.9 A listed at 6 V, so up to 0.72 A at 4.8 V |
| DS3218 | 2.6 A listed at 6.8 V, 1.8 A at 5 V (AIFIT Lab). Probably too low, see below | estimate: 14-36% of stall |
| DS3225 | 2.9 A listed at 6.8 V. Not possible, see below; we use 3.1 A | estimate: 14-36% of stall |
| DS3235 | 2.3 A listed at 7.4 V. Not possible, see below; we use 5.2 A | estimate: 14-36% of stall |
| STS3215 | 2.5 A listed | 0.15 A listed |
| STS3215-12V | 2.7 A listed | 0.20 A listed |
| XL330-M288 | 1.47 A listed at 5 V | estimate: 6-14% of stall |
| XL430-W250 | 1.4 A listed at 12 V | estimate: 6-14% of stall |

### The DSSERVO sheets cannot all be true

Stall torque x speed without load, divided by volts x stall amps, says how much a listing promises for the current it admits. For a simple motor it
cannot pass 1, and gears and friction take their share. The believable listings above come out at 0.41 to 0.76. DSSERVO's do not:

| | at the low voltage | at the high voltage |
|---|---|---|
| DS3218 | 1.28 (5 V) | 0.89 (6.8 V) |
| DS3225 | 1.50 (5 V) | 1.04 (6.8 V) |
| DS3235 | 2.41 (5 V) | 1.92 (7.4 V) |

So these servos are weaker, slower or hungrier than their sheets say; which of the three, only a test can tell. itwalks believes a listing up to 0.85, raises the
current above that, and then calls the current an estimate. Buy the regulator with room to spare, and test one of them before you buy twelve.

## How much a servo can hold for long

Stall torque is for a moment. Feetech lists a rated load of 5 kg cm for the 7.4 V STS3215, 26% of its stall torque, and 10 kg cm for the 12 V type, 33%
([Waveshare](https://docs.waveshare.com/ST3215_Servo)). The PWM servos above have no rated load; for them itwalks takes a third, which is a rule of thumb.
In a [test by Dewesoft](https://dewesoft.com/blog/servo-motor-comparison-accuracy-efficiency) a Waveshare MG90S failed after about 15 minutes at half of its maximum torque.

## Cheap copies

- MG90S: Vorpal Robotics, who built hexapods with them, say that copies typically have less than half the torque and draw more current, and that 10-15% have
  bad gears from the start or soon after ([wiki](https://vorpalrobotics.com/wiki/index.php/Tower_Pro_MG90S_Vs._Clones)). No measurements are shown, and they sold the genuine ones.
- SG90: one sheet lists 1.3 kg cm instead of 1.8 for the same name (the sheet with 0.75 A above). In a
  [comparison at York University](https://www.yorku.ca/professor/drsmith/2026/06/03/microservotests/) one of the cheapest, with "Tower Pro" on its label, was too weak to lift the test board.
- MG996R: a shop lists 13 kg cm and finds that a servo labelled digital and high-speed is neither (ProtoSupplies). The stall currents measured by others go from 1.3 to 3 A:
  different motors under one name.
- DS3218 and stronger: no independent torque test found. They are sold with 180 and with 270 degrees of travel under the same name: check it, and set `US_PER_RAD` in the sketch.

The verdict of itwalks weakens motors to 70% at most. A separate line, "With cheap copies", tries 45 to 60% and does not change the verdict. To know what yours give, use `--servo-test`.

## Not in the table

- Hiwonder LD-20MG and LD-220MG: the shop pages could not be opened. A search result shows 20 kg cm and 0.16 s at 7.4 V, 66 g, 0.1 A turning, no stall current; another shop says 0.20 s.
- HobbyKing HK15138: the page could not be opened. It is of the same class as the S3003.

Any servo can be used without being in the table: `"servo": {"torque": 1.96, "speed": 6.5, "mass": 0.066, "volts": 7.4}`, with `"amps"` (stall) and `"idle": [least, most]` if you know them.

## The clock of the PCA9685

Adafruit's [servo example](https://github.com/adafruit/Adafruit-PWM-Servo-Driver-Library/blob/master/examples/servo/servo.ino) says that the chip's own clock runs somewhere between about 23 and 27 MHz instead of 25.
All pulses are off by the same share: 8% of 1500 us is 120 us, 11 degrees. In the sketch, `k` in the setup measures it.
