// Usage: run STEPS [STEP:LETTERS ...]   prints the pulse of every servo, one line per control step
#include "Arduino.h"
#include "Wire.h"
#include <cstdlib>
unsigned long now_ms = 0; float pulse[64]; TwoWire Wire; HardwareSerial Serial, Serial1;
#include SKETCH
int main(int argc, char **argv) {
  setup();
  for (int k = 0; k < atoi(argv[1]); k++) {
    for (int i = 2; i < argc; i++) if (atoi(argv[i]) == k) Serial.in += strchr(argv[i], ':') + 1;
    loop();
    for (int i = 0; i < N; i++) printf("%.3f ", pulse[i]);
    printf("\n"); now_ms += 20;
  }
}
