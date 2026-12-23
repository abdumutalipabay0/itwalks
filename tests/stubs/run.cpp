#include "Arduino.h"
#include "Wire.h"
unsigned long now_ms = 0; float pulse[64]; TwoWire Wire; HardwareSerial Serial1;
#include SKETCH
int main() { setup(); for (int k = 0; k < 200; k++) { loop(); for (int i = 0; i < N; i++) printf("%.3f ", pulse[i]); printf("\n"); now_ms += 20; } }
