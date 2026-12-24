// Just enough Arduino to run a sketch on a computer: time is simulated, servo pulses are recorded, commands are fed in.
#pragma once
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <algorithm>
typedef uint8_t byte;
extern unsigned long now_ms; extern float pulse[64], pin_volts; extern double real_clock; extern bool asleep;     // asleep: a PCA9685 after it got power, until begin().
// pulse 0: the servo gets none and is limp
inline unsigned long millis() { return now_ms; }
inline void delay(unsigned long ms) { now_ms += ms; }
template <class A, class B, class C> auto constrain(A x, B lo, C hi) { return x < lo ? (A)lo : x > hi ? (A)hi : x; }
using std::sqrt; using std::atan2; using std::fmod; using std::fabs; using std::floor; using std::lround; using std::min; using std::max; using std::abs;
#define PROGMEM                     // as on the boards that need no special flash access
#define pgm_read_word(p) (*(const uint16_t *)(p))
#define pgm_read_byte(p) (*(const uint8_t *)(p))
#define F(text) text
enum { INPUT, HIGH = 1, A0 = 14 };
inline void pinMode(int, int) {}
inline int analogRead(int) { return (int)(pin_volts / 3.3 * 1023); }
inline unsigned long pulseIn(int, int, unsigned long) { return (unsigned long)pulse[0]; }     // the wire goes to servo 0
struct HardwareSerial { std::string in; double sent = 0; void begin(long) {} int available() { return (int)in.size(); }
  int read() { if (in.empty()) return -1; int c = in[0]; in.erase(0, 1); return c; }
  // 9600 baud: a letter takes 1.04 ms, 64 of them wait in a buffer, and when that is full the sketch waits too
  void write(char c) { fputc(c, stderr); sent = std::max(sent, (double)now_ms) + 10 / 9.6;
    if (sent - now_ms > 64 * 10 / 9.6) now_ms = (unsigned long)std::ceil(sent - 64 * 10 / 9.6); }
  void print(const char *s) { while (*s) write(*s++); } void print(char c) { write(c); }
  void print(long v) { print(std::to_string(v).c_str()); } void print(int v) { print((long)v); }
  template <class T> void println(T v) { print(v); print("\n"); } };
extern HardwareSerial Serial, Serial1;
inline void drive(int i, double us) { if (us && !pulse[i]) printf("# start %d %lu\n", i, now_ms); pulse[i] = us; }
inline void record(int id, double turns_from_middle) { drive(id - 1, 1500 + 636.6 * turns_from_middle * 6.283185307); }
