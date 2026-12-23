#pragma once
#include "Arduino.h"
struct Adafruit_PWMServoDriver { int base; Adafruit_PWMServoDriver(int a) : base((a - 0x40) * 16) {} void begin() {} void setPWMFreq(int) {}
  void writeMicroseconds(int c, float us) { pulse[base + c] = us; } };
