#pragma once
#include "Arduino.h"
enum { OP_POSITION = 3, UNIT_DEGREE = 2 };                           // same signatures as ROBOTIS' Dynamixel2Arduino
struct Dynamixel2Arduino { bool on[64] = {}; Dynamixel2Arduino(HardwareSerial &, int) {} void begin(unsigned long) {} bool setPortProtocolVersion(float) { return true; }
  bool ping(uint8_t) { return true; } bool setOperatingMode(uint8_t id, uint8_t) { return !on[id]; }
  bool torqueOn(uint8_t id) { return on[id] = true; } bool torqueOff(uint8_t id) { on[id] = false; drive(id - 1, 0); return true; }
  bool setGoalPosition(uint8_t id, float v, uint8_t) { if (on[id]) record(id, (v - 180) / 360); return true; } };
