#pragma once
#include "Arduino.h"
struct TwoWire { int k = 0; void begin() {} void setClock(long) {} void beginTransmission(int) {} void write(int) {} void endTransmission(bool = true) {}
  void requestFrom(int, int) { k = 0; }
  int read() { static const int v[14] = {0, 0, 0, 0, 0x40, 0, 0, 0, 0, 0, 0, 0, 0, 0}; return v[k++ % 14]; } };  // lying flat and still
extern TwoWire Wire;
