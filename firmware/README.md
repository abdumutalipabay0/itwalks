# The program for the board, ready made

One program for every robot that itwalks makes. Nobody compiles anything: plug an ESP32 into your computer, open [flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html) in Chrome or Edge, press one button. Then your phone sets the robot up and drives it.

![Print, screw, plug in anywhere, one button, your phone](../assets/way.webp)

- **Plug the servos in anywhere.** It moves one after the other, you tap what moved, and it knows its wires. It also finds the servo board by itself, on any pins, the two wires in any order.
- **Set the zero by looking.** Two arrows until each leg stands as in the picture. Then all feet swing together: a leg that goes the wrong way is seen at once, one tap puts it right. A horn that sits a tooth off is noticed, and you hear whether it matters.
- **One leg is enough to begin.** Two servos, clamped to a table: "The rest is not built yet", and the leg walks its walk in the air, or holds still while you push a kitchen scale up against its foot. Each time you have built more, it asks only for what is new. Until it is whole it does not stand up.
- **Or one servo**: "Try a servo" swings it by 30 degrees, on any plug. A stick on its horn shows whether it turns 180 or 270 degrees, and what it lifts.
- **Drive** from the phone, without internet; or from a Raspberry Pi or an agent, with short JSON messages: [PROTOCOL.md](PROTOCOL.md).
- **It says what is wrong**: power that dips, a wire that came off, an empty battery, or one that is out while the USB cable is in, a plug that is not in.

It walks the walk that was learned in the simulation. `tests/test_firmware.py` compares every pulse, and moves the simulated dog by nothing but those pulses: it gets as far.

It is tested on emulated chips: an empty ESP32 was flashed by the page itself and took its robot, and an ESP32, S3 and C3 went from an empty board to a walking robot over a network cable, in place of the WiFi, which no emulator has. Servos, sensor and battery were played by a computer.

| | |
|---|---|
| Boards | ESP32 (the usual DevKit), ESP32-S3, ESP32-S2, ESP32-C3, with 4 MB of flash |
| Servos | on one or two PCA9685 servo boards (32 servos); on the pins of the chip (ESP32: 13, S3 and S2: 8, C3: 6); on a serial bus (Feetech STS3215 and its family) |
| Motion sensor | MPU6050, on the wires of the servo board. Only for robots that need one: two legs |
| Battery | measured on pin 33 (S3: 1, S2: 3, C3: 0) through two resistors, 30k to plus and 10k to ground for 3 lithium cells: `divider` in the robot file. No wire there: it does without. The wire is there and the battery is out: no servo gets a pulse, or all would jump when it comes back. Something else hangs on that pin? `{"do":"set","battery":{"pin":-1}}` |

## Which robot

`flash.html` knows the two [robot dogs](../dog/README.md): after a change of the dog, `python web/flash/make.py`. Your own: drop `robot-NAME.json` on it, or the whole folder of your project. `walk` writes that file, and `sketch` writes it for a walk that you have already. A walk that you made in the [calculator](https://abdumutalipabay0.github.io/itwalks/lab.html) goes over with one button.

A robot that was set up keeps its wires and its zero when it gets a new program or a new walk.

## Flash it by hand

Each release has one file for each chip: `esptool --chip esp32 write-flash 0 itwalks-0.4.2-esp32.bin` ([esptool](https://github.com/espressif/esptool)). Then type `wifi` in a serial monitor at 115200: it says how its WiFi is called. Join it with your phone and open `http://192.168.4.1`: the page asks for the robot file.

## Change it

| | |
|---|---|
| `itwalks/brain.cpp` | what the robot does. Knows no chip |
| `itwalks/walk.h`, `servos.h`, `json.h` | the walk; servo board, pins, bus; messages and files |
| `itwalks/link.h`, `esp.h` | WiFi, WebSocket and USB; the chip |
| `pages/` | what the board shows on the phone, 69 KB. After a change: `python firmware/build.py pages` |
| `../web/flash.html`, `../web/flash/` | the page that flashes. For every release: `python firmware/build.py`, then `python firmware/build.py site` |
| `sim/` | the same program with a made-up robot, to build pages without a board: `node firmware/sim/serve.mjs firmware/sim/robot-dog.json`, one leg of it with `--only 1,2`. After a change of `brain.cpp`: `python firmware/build.py sim`, with Zig 0.17.1 |
| `test/` | a made-up board for the PC (`tests/test_firmware.py`), somebody who says anything at any time (`test/fuzz.cpp`), the emulated chips (`test/qemu.py`), and an emulated chip on a made-up cable for the browser (`test/chip.mjs`) |
| `sim/person.mjs`, `sim/pages.test.mjs`, `sim/film/`, `sim/guide.mjs` | somebody who looks at the made-up robot and taps on the page: the tests of the pages, the film, and the pictures of the pages in the guide of the [dog](../dog/build.md) |

`python firmware/build.py esp32` compiles it, with [arduino-cli](https://arduino.github.io/arduino-cli/). What else is inside the finished file, and its licenses: [LICENSES.md](LICENSES.md).
