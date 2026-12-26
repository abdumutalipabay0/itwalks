// Usage: run STEPS [STEP:LETTERS ...] [STEP!tilt=DEG | STEP!deaf=1 | STEP!volts=V | STEP!dip=1 | STEP!button=1 ...]
// Prints one line per control step: how many ms the step kept the board waiting, and the pulse of every servo, 0 = none. "# start SERVO MS" when one is switched on.
// The seconds in which the servos are switched on and it stands up, or goes to the setup, pass between two lines, unless $WATCH is set: then they are steps like the others.
// -DONE_SERVO: for the program that tests one servo. $WIDE: all 64 places, not only the first N, for servos that are not on the first channels. What the sketch says goes to stderr. The file named in $EEPROM is its memory; $CLOCK is the true clock of the servo board.
#include "Arduino.h"
#include "Wire.h"
unsigned long now_ms = 0; float pulse[64], pin_volts = 0; double real_clock = 25e6, tilt = 0; bool deaf = false, asleep = true, pressed = false;
TwoWire Wire; HardwareSerial Serial, Serial1;
int pins_used[64] = {0}, channel_pin[16] = {0}, channel_bits[16] = {0}, top[8] = {0}; float level[8][2] = {{0}}, divider_[8] = {0}; bool running[8] = {false}, given[30] = {false};
#include SKETCH
#ifdef ONE_SERVO                      // the program of `servo NAME --test-sketch`: nothing stands up in it, and it has no battery to watch
enum { STARTING = 1, mode = 0, DIVIDER = 1 };
#endif
int main(int argc, char **argv) {
  if (getenv("CLOCK")) real_clock = atof(getenv("CLOCK"));
  auto events = [&](int k) {
    for (int i = 2; i < argc; i++) {
      char *p; if (strtol(argv[i], &p, 10) != k) continue;
      if (*p == ':') { Serial.in += p + 1; continue; }
      double v = atof(strchr(p, '=') + 1);
      if (!strncmp(p, "!tilt", 5)) tilt = v; else if (!strncmp(p, "!deaf", 5)) deaf = v; else if (!strncmp(p, "!button", 7)) pressed = v;
      else if (!strncmp(p, "!dip", 4)) { asleep = true; std::fill(pulse, pulse + 64, 0); }      // the servo board lost its power for a moment
      else pin_volts = v / DIVIDER;
    }
  };
  auto start = [] { while (mode == STARTING && !getenv("WATCH")) { unsigned long before = now_ms; loop(); now_ms = std::max(now_ms, before + 20); } };
  events(-1);                         // before it gets power
  setup();
  start();
  for (int k = 0; k < atoi(argv[1]); k++) {
    events(k);
    unsigned long before = now_ms;
    loop();
    start();
    printf("%lu ", now_ms - before);
    for (int i = 0; i < (getenv("WIDE") ? 64 : N); i++) printf("%.3f ", pulse[i]);
    printf("\n"); now_ms = now_ms == before ? now_ms + 20 : std::max(now_ms, before + 20);
  }
}
