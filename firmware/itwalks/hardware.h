// What the robot's program needs of a board. esp.h is the real one; firmware/test/pc.cpp and firmware/sim/board.js stand in for it on a computer.
#pragma once
#include <stdint.h>

class Hardware {
 public:
  virtual uint32_t ms() = 0;
  virtual const char *chip() = 0;                                  // ESP32, ESP32-S3 ...
  virtual uint32_t random() = 0;
  virtual void restart() = 0;
  virtual int room() { return 0; }                                 // free memory, bytes
  virtual const char *fell() { return ""; }                        // why it started: "brownout", "crash", or "" for the ordinary way

  // Two wires. The servo board is looked for on every pair of pins that could have it, so it does not matter which ones somebody took
  virtual int pairs(int8_t (*pins)[2], int most) = 0;
  virtual bool wires(int data, int clock, bool fast) = 0;          // from now on these two. fast: 400 000 instead of 100 000 beats a second
  virtual bool put(int address, const uint8_t *bytes, int n) = 0;  // false: nobody there
  virtual int get(int address, int from, uint8_t *bytes, int n) = 0;       // -> how many came

  // Servos on the pins of the chip itself
  virtual int servoPins(int8_t *pins, int most) = 0;
  virtual bool pulse(int slot, int pin, float us) = 0;             // 50 times a second from now on; 0 us: no pulse, the servo lets go

  // Servos on a serial bus, at 1 000 000 baud
  virtual int busPairs(int8_t (*pins)[2], int most) = 0;
  virtual bool bus(int receive, int send) = 0;
  virtual void say(const uint8_t *bytes, int n) = 0;
  virtual int hear(uint8_t *bytes, int n, int wait_ms) = 0;        // -> how many came in that time

  virtual int batteryPin() = 0;                                    // the one that is looked at if nobody names another; -1: none
  virtual float volts(int pin) = 0;                                // at the pin; below 0: no wire there. 0: the wire is there, and the battery is out

  // A few small files that stay when the power goes
  virtual int read(const char *file, int at, char *to, int n) = 0; // -> how many came; below 0: no such file
  virtual bool write(const char *file, int at, const char *from, int n) = 0;       // at 0 a new file begins
  virtual bool rename(const char *from, const char *to) = 0;       // whole or not at all, also if the power goes meanwhile
  virtual void remove(const char *file) = 0;
};
