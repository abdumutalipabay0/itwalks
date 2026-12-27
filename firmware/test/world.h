// A board that is not there: the servo board as its registers, servos on pins and on a bus, the motion sensor, the battery, the files. Time passes as the test wants it, or for real (LIVE).
#pragma once
#include <stdio.h>
#include <stdlib.h>
#include <algorithm>
#include <string>
#include <vector>
#include "../itwalks/hardware.h"
#ifdef LIVE
#include <chrono>
#endif

struct World : Hardware {
  std::string dir;
  uint32_t clock_ = 1000, dice = 1;
  int data = 21, clock = 22, boards = 1, first = 0x40, at[2] = {-1, -1};         // where the servo board really hangs, and which pins the program uses now
  uint8_t reg[2][256] = {};
  bool swallows = false;                                           // the wire is loose
  int drops = 0;                                                   // so many messages to the servo board get lost
  float pins[48] = {}, volts_ = -1, tilt = 0;
  bool deaf = false, feels = false;
  float imu[6] = {};                                               // what the motion sensor feels, if somebody says it: g, degrees a second. Else it lies still, tilted by `tilt`
  const char *why = "";
  struct Servo { int id; float at, goal; bool on; int warm; };
  std::vector<Servo> chain;                                        // bus servos
  bool echo = false;
  std::vector<uint8_t> line;
  bool restarted = false;

  World() { dip(); }
  void dip() { for (auto &r : reg) { memset(r, 0, 256); r[0] = 0x11; r[0xFE] = 0x1E; for (int c = 0; c < 16; c++) r[9 + 4 * c] = 0x10; } }

#ifdef LIVE
  uint32_t ms() override { static auto t = std::chrono::steady_clock::now(); return 1000 + std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - t).count(); }
#else
  uint32_t ms() override { return clock_; }
#endif
  const char *chip() override { return "PC"; }
  uint32_t random() override { return dice = dice * 1103515245 + 12345, dice >> 8; }
  void restart() override { restarted = true; }
  const char *fell() override { return why; }

  int pairs(int8_t (*p)[2], int most) override { const int8_t all[][2] = {{21, 22}, {25, 26}, {32, 33}}; int n = 0; for (auto &a : all) if (n < most) { p[n][0] = a[0]; p[n++][1] = a[1]; } return n; }
  bool wires(int d, int c, bool) override { at[0] = d; at[1] = c; return true; }
  bool there(int address) { return !swallows && at[0] == data && at[1] == clock && (address == 0x68 ? !deaf : address >= first && address < first + boards); }
  bool put(int address, const uint8_t *b, int n) override {
    if (address == 0x70) {                                         // to all of them
      bool any = false;
      for (int k = 0; k < boards; k++) any |= put(first + k, b, n);
      return any;
    }
    if (!there(address)) return false;
    if (address == 0x68) return true;
    if (drops) { drops--; return false; }
    uint8_t *r = reg[address - first];
    int a = b[0];
    if (a == 0xFD && n > 1 && b[1] & 0x10) { for (int c = 0; c < 16; c++) { r[8 + 4 * c] = 0; r[9 + 4 * c] = 0x10; } return true; }
    if (a == 0xFE && !(r[0] & 0x10)) return true;                  // its speed can only be set while it sleeps
    for (int i = 1; i < n; i++) r[(a + i - 1) & 255] = b[i];
    return true;
  }
  int get(int address, int from, uint8_t *b, int n) override {
    if (!there(address)) return 0;
    if (address == 0x68) {
      int16_t v[7] = {0, (int16_t)(16384 * sinf(tilt / 57.29578f)), (int16_t)(16383 * cosf(tilt / 57.29578f)), 0, 0, 0, 0};
      auto whole = [](float x) { return (int16_t)std::max(-32768.f, std::min(32767.f, x)); };          // it feels up to 2 g and 250 degrees a second
      if (feels) for (int i = 0; i < 3; i++) { v[i] = whole(imu[i] * 16384); v[4 + i] = whole(imu[3 + i] * 131); }
      for (int i = 0; i < n; i++) b[i] = i % 2 ? v[i / 2] : v[i / 2] >> 8;
      return n;
    }
    for (int i = 0; i < n; i++) b[i] = reg[address - first][(from + i) & 255];
    return n;
  }
  float us(int channel) {                                          // what comes out of the servo board, 0 = no pulse
    const uint8_t *r = reg[channel / 16], *c = r + 6 + 4 * (channel % 16);
    if (channel / 16 >= boards || r[0] & 0x10 || c[3] & 0x10) return 0;
    int on = c[0] | (c[1] & 15) << 8, off = c[2] | (c[3] & 15) << 8;
    return (off - on) * 1e6f * (r[0xFE] + 1) / 25e6f;
  }

  int servoPins(int8_t *p, int most) override { const int8_t all[] = {13, 18, 19, 23, 25, 26, 27, 32, 33, 4, 16, 17, 14}; int n = 0; for (int8_t a : all) if (n < most) p[n++] = a; return n; }
  bool pulse(int, int pin, float us) override { pins[pin] = us; return true; }

  int busPairs(int8_t (*p)[2], int) override { p[0][0] = 18; p[0][1] = 19; p[1][0] = 16; p[1][1] = 17; return 2; }
  bool bus(int r, int s) override { at[0] = r; at[1] = s; line.clear(); return true; }
  void say(const uint8_t *b, int n) override {
    if (at[0] != data || at[1] != clock) return;
    if (echo) line.insert(line.end(), b, b + n);
    int id = b[2], what = b[4];
    const uint8_t *m = b + 5;
    auto answer = [&](std::vector<uint8_t> v) { uint8_t sum = id + v.size() + 2; line.insert(line.end(), {0xFF, 0xFF, (uint8_t)id, (uint8_t)(v.size() + 2), 0}); for (uint8_t x : v) { line.push_back(x); sum += x; } line.push_back(~sum); };
    if (what == 0x83) { for (int i = 2; i + 6 < n - 6; i += 7) for (auto &s : chain) if (s.id == m[i]) s.goal = m[i + 1] | m[i + 2] << 8; return; }
    for (size_t k = 0; k < chain.size(); k++) {
      Servo &s = chain[k];
      if (s.id != id) continue;
      if (what == 1) answer({});
      if (what == 2) { int p = (int)s.at; answer(m[0] == 56 ? std::vector<uint8_t>{(uint8_t)p, (uint8_t)(p >> 8)} : std::vector<uint8_t>{74, (uint8_t)s.warm}); }
      if (what == 3) { answer({}); if (m[0] == 40) s.on = m[1]; if (m[0] == 5) s.id = m[1]; }
      return;
    }
  }
  int hear(uint8_t *b, int n, int) override { int k = std::min(n, (int)line.size()); std::copy(line.begin(), line.begin() + k, b); line.erase(line.begin(), line.begin() + k); return k; }

  int batteryPin() override { return 34; }
  float volts(int) override { return volts_ < 0 ? -1 : volts_ / 4; }

  std::string path(const char *f) { return dir + "/" + f; }
  int read(const char *f, int at_, char *to, int n) override { FILE *h = fopen(path(f).c_str(), "rb"); if (!h) return -1; fseek(h, at_, SEEK_SET); n = fread(to, 1, n, h); fclose(h); return n; }
  bool write(const char *f, int at_, const char *from, int n) override { FILE *h = fopen(path(f).c_str(), at_ ? "ab" : "wb"); if (!h) return false; bool ok = (int)fwrite(from, 1, n, h) == n; fclose(h); return ok; }
  bool rename(const char *a, const char *b) override {
#ifdef _WIN32
    ::remove(path(b).c_str());
#endif
    return !::rename(path(a).c_str(), path(b).c_str());
  }
  void remove(const char *f) override { ::remove(path(f).c_str()); }

  void pass() { clock_ += 20; for (auto &s : chain) if (s.on) s.at += std::max(-90.f, std::min(90.f, s.goal - s.at)); }
};
