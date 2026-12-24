#pragma once
#include "Arduino.h"
extern double tilt; extern bool deaf;      // of the motion sensor: roll in degrees, and no answer at all
struct TwoWire { int k = 0, to = 0; void begin() {} void setClock(long) {} void beginTransmission(int a) { to = a; } void write(int) {}
  int endTransmission(bool = true) { return deaf && to == 0x68 ? 2 : 0; }
  int requestFrom(int, int n) { k = 0; return deaf ? 0 : n; }
  int read() { int v[7] = {0, (int)(16384 * sin(tilt / 57.29578)), (int)(16383 * cos(tilt / 57.29578)), 0, 0, 0, 0};      // still
    int b = v[k / 2 % 7]; return k++ % 2 ? b & 255 : b >> 8 & 255; } };
extern TwoWire Wire;
