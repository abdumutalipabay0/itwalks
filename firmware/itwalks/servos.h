// The three ways to move a servo: a PCA9685 servo board (up to two), the pins of the chip, a serial bus (Feetech STS, SCS45).
// A plug is where a servo hangs: channel 0 to 31, a pin, or an id. value: microseconds, or degrees 0 to 360 of a bus servo; 0 = no signal, it lets go.
#pragma once
#include <math.h>
#include <string.h>
#include "hardware.h"

const int PLUGS = 32;
enum Kind : uint8_t { NOTHING, SERVO_BOARD, PINS, BUS };
static const char *const KINDS[] = {"", "pca9685", "pins", "bus"};

class Servos {
 public:
  Kind kind = NOTHING;
  int count = 0;                              // plugs
  int8_t name[PLUGS] = {};                        // channel, pin or id
  int8_t data = -1, clock = -1;               // the two wires, or receive and send of the bus
  bool swapped = false;
  int boards = 0;
  uint8_t address[2] = {};                    // of the servo boards. Whatever somebody has soldered on them, 0x40 to 0x4F
  float value[PLUGS];

  Servos(Hardware &h) : hw(h) { clear(); }

  bool find(Kind wanted, bool either, int data_, int clock_) {     // looks for them. either: the pins of the chip will do as well
    off();
    kind = NOTHING; count = 0;
    if (wanted == BUS) return findBus(data_, clock_);
    if (wanted != PINS && findBoard(data_, clock_)) return true;
    if (wanted == PINS || either) {
      count = hw.servoPins(name, PLUGS);
      kind = PINS;
      clear();
      return count > 0;
    }
    return false;
  }

  int plugOf(int what) const { for (int k = 0; k < count; k++) if (name[k] == what) return k; return -1; }
  bool on(int plug) const { return value[plug] > 0; }

  bool send() {                               // everything that `value` says. false: the board did not take it
    if (kind == SERVO_BOARD) {
      bool ok = true;
      for (int b = 0; b < boards; b++) {
        uint8_t m[65] = {6};                  // from the first channel on: when it goes on and off, in 4096ths of 20 ms
        for (int c = 0; c < 16; c++) {
          float us = value[b * 16 + c];
          int from = c * 220, to = from + (int)lroundf(us / 20000 * 4096);        // not all at the same moment: that spares the supply
          uint8_t *p = m + 1 + 4 * c;
          if (us > 0) { p[0] = from; p[1] = from >> 8; p[2] = to; p[3] = to >> 8; } else { p[0] = p[1] = p[2] = 0; p[3] = 0x10; }
        }
        ok &= hw.put(address[b], m, sizeof(m));
      }
      return ok;
    }
    if (kind == PINS) { bool ok = true; for (int k = 0; k < count; k++) ok &= hw.pulse(k, name[k], value[k]); return ok; }
    if (kind == BUS) {
      uint8_t m[4 + 8 * PLUGS] = {42, 6};     // to all at once: position, time, speed
      int n = 2;
      for (int k = 0; k < count; k++) {
        bool now = value[k] > 0;
        if (now != held_[k]) { uint8_t t[] = {40, now}; order(name[k], 3, t, 2); hear(name[k], 0, 0); held_[k] = now; }
        if (!now) continue;
        int p = (int)lroundf(fmaxf(0, fminf(4095, value[k] * 4096 / 360)));
        m[n++] = name[k]; m[n++] = p; m[n++] = p >> 8; for (int i = 0; i < 4; i++) m[n++] = 0;
      }
      if (n > 2) order(0xFE, 0x83, m, n);
      return true;
    }
    return true;
  }
  void off() { clear(); if (kind) send(); }
  void offAgain() { for (bool &h : held_) h = true; if (kind == SERVO_BOARD) everybodyOff(); off(); }       // it may not have heard it: a wire was loose just then, or a spark on it. A servo that pushes on while everybody believes it is loose burns

  enum Health { FINE, GONE, RESTARTED };
  Health health() {                           // of the servo board. After a dip of its power it sleeps, and all servos hang loose
    if (kind != SERVO_BOARD) return FINE;
    for (int b = 0; b < boards; b++) {
      uint8_t mode;
      if (hw.get(address[b], 0, &mode, 1) != 1) return GONE;
      if (mode & 0x10) return RESTARTED;
    }
    return FINE;
  }
  bool wake() { if (kind != SERVO_BOARD) return true; for (int b = 0; b < boards; b++) if (!wakeBoard(address[b])) return false; return true; }

  // Bus servos can be asked
  float where(int plug) { uint8_t b[2]; return kind == BUS && read(name[plug], 56, b, 2) ? (b[0] | (b[1] & 15) << 8) * 360 / 4096.f : NAN; }
  bool volts(int plug, float &volts, int &degrees) { uint8_t b[2]; if (kind != BUS || !read(name[plug], 62, b, 2)) return false; volts = b[0] / 10.f; degrees = b[1]; return true; }
  bool ping(int id) { order(id, 1, 0, 0); return hear(id, 0, 0) >= 0; }
  bool rename(int from, int to) {             // a new servo has id 1, like all the others
    uint8_t open[] = {55, 0}, id[] = {5, (uint8_t)to}, close[] = {55, 1};
    order(from, 3, open, 2); hear(from, 0, 0);
    order(from, 3, id, 2); hear(from, 0, 0);
    order(to, 3, close, 2); hear(to, 0, 0);
    return ping(to);
  }

 private:
  Hardware &hw;
  bool held_[PLUGS] = {};
  void clear() { for (int k = 0; k < PLUGS; k++) value[k] = 0; }

  bool everybodyOff() { uint8_t off[] = {0xFD, 0x10}; return hw.put(0x70, off, 2); }                          // every servo board listens to this address too, also one that did not answer when it was looked for
  bool wakeBoard(int at) {                    // 50 pulses a second: 25 MHz / 4096 / 122. The speed can only be set while it sleeps
    uint8_t sleep[] = {0, 0x31}, speed[] = {0xFE, 121}, up[] = {0, 0x21}, whole[] = {1, 0x04}, off[] = {0xFD, 0x10}, back = 0;
    return hw.put(at, sleep, 2) && hw.put(at, speed, 2) && hw.get(at, 0xFE, &back, 1) == 1 && back == 121       // else it is something else that lives at this address
        && hw.put(at, off, 2) && hw.put(at, whole, 2) && hw.put(at, up, 2);
  }
  bool boardsAt(int d, int c, bool fast) {
    if (!hw.wires(d, c, fast)) return false;
    boards = 0;
    everybodyOff();
    for (int at = 0x40; at < 0x50 && boards < 2; at++) {
      uint32_t began = hw.ms();
      if (wakeBoard(at)) { address[boards++] = at; continue; }
      if (hw.ms() - began > 5) return false;                  // nobody says no, and that at once: these are no two wires of a servo board, or one of them is held down
      if (wakeBoard(at) || wakeBoard(at)) address[boards++] = at;      // one word may get lost. Without the first board the second one would be taken for it
    }
    if (!boards) return false;
    kind = SERVO_BOARD; data = d; clock = c; count = 16 * boards;
    for (int k = 0; k < count; k++) name[k] = k;
    clear();
    return true;
  }
  bool findBoard(int d, int c) {
    int8_t p[24][2];
    int n = 0;
    if (d >= 0 && c >= 0) { p[0][0] = d; p[0][1] = c; n = 1; }
    n += hw.pairs(p + n, 24 - n);
    for (int turn = 0; turn < 4; turn++)      // then with the two wires the other way round, then slower: long wires need that
      for (int k = 0; k < n; k++) if (boardsAt(p[k][turn & 1], p[k][!(turn & 1)], turn < 2)) { swapped = turn & 1; return true; }
    return false;
  }

  bool findBus(int r, int s) {
    int8_t p[12][2];
    int n = 0;
    if (r >= 0 && s >= 0) { p[0][0] = r; p[0][1] = s; n = 1; }
    n += hw.busPairs(p + n, 12 - n);
    for (int turn = 0; turn < 2; turn++)
      for (int k = 0; k < n; k++) {
        if (!hw.bus(p[k][turn], p[k][!turn])) continue;
        uint8_t nobody[8];
        order(0xFC, 1, 0, 0);
        echo_ = hw.hear(nobody, sizeof(nobody), 3) > 0;        // some adapters give back what is sent
        count = 0;
        for (int id = 1; id <= 40 && count < PLUGS; id++) if (ping(id)) { held_[count] = true; name[count++] = id; }        // held: the first send() lets them go
        if (count) { kind = BUS; data = p[k][turn]; clock = p[k][!turn]; swapped = turn; clear(); return true; }
      }
    return false;
  }
  void order(int id, int what, const uint8_t *more, int n) {
    uint8_t m[8 + 4 + 8 * PLUGS] = {0xFF, 0xFF, (uint8_t)id, (uint8_t)(n + 2), (uint8_t)what};
    int sum = id + n + 2 + what;
    for (int i = 0; i < n; i++) { m[5 + i] = more[i]; sum += more[i]; }
    m[5 + n] = ~sum;
    uint8_t old[32];
    while (hw.hear(old, sizeof(old), 0) > 0) {}
    hw.say(m, n + 6);
    said_ = n + 6; saidSum_ = m[5 + n];
  }
  int hear(int id, uint8_t *to, int want) {   // -> the bytes of its answer, or -1
    uint8_t m[24];
    int n = 0, need = want + 6;
    for (int turn = 0; turn < 3; turn++) {
      n += hw.hear(m + n, (int)sizeof(m) - n, 3);
      if (!n) return -1;                      // nobody
      for (int i = 0; i + 6 <= n; i++) {
        if (m[i] != 0xFF || m[i + 1] != 0xFF || m[i + 2] != id) continue;
        int k = m[i + 3] + 4;
        if (k < 6 || i + k > n) break;
        uint8_t sum = 0;
        for (int a = i + 2; a < i + k - 1; a++) sum += m[a];
        if ((uint8_t)~sum != m[i + k - 1]) continue;
        if (echo_ && k == said_ && m[i + k - 1] == saidSum_) { said_ = 0; memmove(m + i, m + i + k, n - i - k); n -= k; i--; continue; }      // our own words
        if (k != need) continue;
        for (int a = 0; a < want; a++) to[a] = m[i + 5 + a];
        return want;
      }
    }
    return -1;
  }
  bool read(int id, int from, uint8_t *to, int n) { uint8_t m[] = {(uint8_t)from, (uint8_t)n}; order(id, 2, m, 2); return hear(id, to, n) == n; }
  bool echo_ = false; int said_ = 0; uint8_t saidSum_ = 0;
};
