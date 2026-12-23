#pragma once
#include "Arduino.h"
enum { OP_POSITION = 3, UNIT_DEGREE = 2 };                           // same signatures as ROBOTIS' Dynamixel2Arduino
struct Dynamixel2Arduino { Dynamixel2Arduino(HardwareSerial &, int) {} void begin(unsigned long) {} bool setPortProtocolVersion(float) { return true; }
  bool torqueOn(uint8_t) { return true; } bool torqueOff(uint8_t) { return true; } bool setOperatingMode(uint8_t, uint8_t) { return true; }
  bool setGoalPosition(uint8_t id, float v, uint8_t) { record(id, (v - 180) / 360); return true; } };
