#pragma once
#include "Arduino.h"
typedef uint8_t u8; typedef uint16_t u16; typedef int16_t s16;      // same signatures as Feetech's SMS_STS
struct SMS_STS { HardwareSerial *pSerial; bool on[64] = {}; void SyncWritePosEx(u8 ID[], u8 n, s16 pos[], u16 speed[], u8 acc[]) {
  for (int i = 0; i < n; i++) if (on[ID[i]]) record(ID[i], (pos[i] - 2048) / 4096.0); }
  int EnableTorque(u8 id, u8 yes) { on[id] = yes; if (!yes) drive(id - 1, 0); return 1; } int Ping(u8 id) { return id; } };
