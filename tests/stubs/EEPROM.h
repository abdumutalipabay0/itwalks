#pragma once
#include "Arduino.h"
struct EEPROMClass {                 // a file, so that the next run is the same board after a power cut
  void begin(int) {} bool commit() { return true; }       // of an ESP32 and a Pico
  template <class T> T &get(int, T &v) { memset((void *)&v, 255, sizeof v); if (FILE *f = fopen(getenv("EEPROM"), "rb")) { fread((void *)&v, sizeof v, 1, f); fclose(f); } return v; }
  template <class T> const T &put(int, const T &v) { FILE *f = fopen(getenv("EEPROM"), "wb"); fwrite((const void *)&v, sizeof v, 1, f); fclose(f); return v; } };
static EEPROMClass EEPROM;
