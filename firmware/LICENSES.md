# What is inside the finished program

The program of itwalks itself (this folder) is under the [MIT license](../LICENSE). A finished `.bin` holds these too. Their texts lie in [licenses/](licenses) and in every release beside the files.

| Part | What it does | License |
|---|---|---|
| [Arduino core for the ESP32](https://github.com/espressif/arduino-esp32) 3.3.13, with WiFi, Wire, LittleFS and ESPmDNS | the ground on which the program stands | LGPL 2.1 or later |
| [ESP-IDF](https://github.com/espressif/esp-idf) 5.5, with Espressif's radio libraries and [mdns](https://github.com/espressif/esp-protocols) | drives the chip | Apache 2.0 |
| [FreeRTOS](https://www.freertos.org) | several things at once | MIT |
| [lwIP](https://savannah.nongnu.org/projects/lwip/) | network | BSD |
| [wpa_supplicant](https://w1.fi/wpa_supplicant/) | WiFi password | BSD |
| [Mbed TLS](https://github.com/Mbed-TLS/mbedtls) | arithmetic for the WiFi password | Apache 2.0 (of two to choose from) |
| [littlefs](https://github.com/littlefs-project/littlefs), [esp_littlefs](https://github.com/joltwallet/esp_littlefs) | files | BSD, MIT |
| [TLSF](https://github.com/mattconte/tlsf) | memory | BSD |
| [cJSON](https://github.com/DaveGamble/cJSON) | comes with ESP-IDF | MIT |
| [TinyUSB](https://github.com/hathach/tinyusb) | USB, only in the file for the ESP32-S2 | MIT |
| [newlib](https://sourceware.org/newlib/), Xtensa HAL | C library | BSD and similar, MIT |
| [Instrument Sans](https://github.com/Instrument/instrument-sans), 95 letters of it | the letters of the pages on the phone | SIL Open Font License 1.1 |
| libgcc and libstdc++ of GCC | C++ library | GPL 3 with the runtime library exception, which allows this |

**The LGPL and you:** you may put another version of the Arduino core into the program. Everything for that is here: the whole source, and one command, `python firmware/build.py`. It names the version of the core in one line.

`sim/core.js`, the same program for the browser, was built with [Zig](https://ziglang.org) and holds parts of musl and wasi-libc (MIT), and of LLVM's compiler-rt and libc++ (Apache 2.0 with the LLVM exceptions).

## What the page that flashes it brings along

`web/flash/esptool.js` is [esptool-js](https://github.com/espressif/esptool-js) 0.8.0 by Espressif as it is on npm (Apache 2.0), with [esp-flasher-stub](https://github.com/espressif/esp-flasher-stub) (Apache 2.0 or MIT), [pako](https://github.com/nodeca/pako) (MIT and Zlib) and atob-lite (MIT) inside. It runs in the browser and is no part of the finished program.
