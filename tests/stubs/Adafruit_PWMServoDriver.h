#pragma once
#include "Arduino.h"
struct Adafruit_PWMServoDriver { int base, prescale = 0; double clock = 25e6;          // prescale as in Adafruit's library
  Adafruit_PWMServoDriver(int a) : base((a - 0x40) * 16) {} void begin() { asleep = false; } void setOscillatorFrequency(uint32_t f) { clock = f; }
  void setPWMFreq(float hz) { prescale = (uint8_t)(clock / (hz * 4096.0) + 0.5 - 1); }
  uint8_t setPWM(uint8_t c, uint16_t, uint16_t off) { if (!asleep) drive(base + c, off >= 4096 ? 0 : off * (prescale + 1) * 1e6 / real_clock); return 0; } };
