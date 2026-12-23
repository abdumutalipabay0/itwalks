// Just enough Arduino to run a sketch on a computer: time is simulated, servo pulses are recorded.
#pragma once
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <algorithm>
extern unsigned long now_ms; extern float pulse[64];
inline unsigned long millis() { return now_ms; }
inline void delay(unsigned long ms) { now_ms += ms; }
template <class A, class B, class C> auto constrain(A x, B lo, C hi) { return x < lo ? (A)lo : x > hi ? (A)hi : x; }
using std::sqrt; using std::atan2; using std::fmod;
struct HardwareSerial { void begin(long) {} }; extern HardwareSerial Serial1;
inline void record(int id, double turns_from_middle) { pulse[id - 1] = 1500 + 636.6 * turns_from_middle * 6.283185307; }
