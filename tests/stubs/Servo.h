#pragma once
#include "Arduino.h"
// As Arduino's library on an Uno: a servo that is attached before it was told where to go jumps to its middle. "# jump SERVO" tells of that.
struct Servo { int us = 0, pin = -1, lo = 544, hi = 2400; bool on = false;
  void attach(int p, int least, int most) { pin = p; lo = least; hi = most; on = true; if (!us) printf("# jump %d\n", on_pin(pin)); drive(on_pin(pin), us ? us : 1500); }
  void writeMicroseconds(int v) { us = constrain(v, lo, hi); if (on) drive(on_pin(pin), us); }
  void detach() { on = false; drive(on_pin(pin), 0); } };
