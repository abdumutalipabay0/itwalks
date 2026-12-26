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
#ifdef LIVE                          // live.cpp: the real clock, for the phone, which comes over a real socket
#include <chrono>
#include <thread>
inline double live_ms() { static auto t = std::chrono::steady_clock::now(); return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count(); }
inline unsigned long millis() { return (unsigned long)live_ms(); }
inline void delay(unsigned long ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
#else
inline unsigned long millis() { return now_ms; }
inline void delay(unsigned long ms) { now_ms += ms; }
#endif
template <class A, class B, class C> auto constrain(A x, B lo, C hi) { return x < lo ? (A)lo : x > hi ? (A)hi : x; }
using std::sqrt; using std::atan2; using std::fmod; using std::fabs; using std::floor; using std::lround; using std::min; using std::max; using std::abs;
#define PROGMEM                     // as on the boards that need no special flash access
#define pgm_read_word(p) (*(const uint16_t *)(p))
#define pgm_read_byte(p) (*(const uint8_t *)(p))
#define F(text) text
extern bool pressed;                // the button, between its pin and ground
enum { INPUT, HIGH = 1, OUTPUT = 1, LOW = 0, INPUT_PULLUP = 2, A0 = 14, A1, A2, A3, A4, A5 };
inline void pinMode(int, int) {}
inline void digitalWrite(int, int) {}
inline int digitalRead(int) { return pressed ? LOW : HIGH; }
inline int analogRead(int) { return (int)(pin_volts / 3.3 * 1023); }
#if defined(CONFIG_IDF_TARGET_ESP32S2)      // it sees 2.5 V at most
inline uint32_t analogReadMilliVolts(int) { return (uint32_t)(std::min(pin_volts, 2.5f) * 1000); }
#elif defined(ESP32)
inline uint32_t analogReadMilliVolts(int) { return (uint32_t)(std::min(pin_volts, 3.1f) * 1000); }
#endif
inline unsigned long pulseIn(int, int, unsigned long) { return (unsigned long)pulse[0]; }     // the wire goes to servo 0
struct HardwareSerial { std::string in; double sent = 0; void begin(long) {} int available() { return (int)in.size(); }
  int read() { if (in.empty()) return -1; int c = in[0]; in.erase(0, 1); return c; }
  // 9600 baud: a letter takes 1.04 ms, 64 of them wait in a buffer, and when that is full the sketch waits too
  size_t write(char c) { fputc(c, stderr); sent = std::max(sent, (double)now_ms) + 10 / 9.6;
    if (sent - now_ms > 64 * 10 / 9.6) now_ms = (unsigned long)std::ceil(sent - 64 * 10 / 9.6); return 1; }
  void print(const char *s) { while (*s) write(*s++); } void print(char c) { write(c); }
  void print(long v) { print(std::to_string(v).c_str()); } void print(int v) { print((long)v); }
  template <class T> void println(T v) { print(v); print("\n"); } };
extern HardwareSerial Serial, Serial1;
inline void drive(int i, double us) { if (us && !pulse[i]) printf("# start %d %lu\n", i, now_ms); pulse[i] = us; }
inline void record(int id, double turns_from_middle) { drive(id - 1, 1500 + 636.6 * turns_from_middle * 6.283185307); }
// Servos on the pins of the board itself: whoever gets a signal first is servo 0. "# pin SERVO PIN" when a pin is used for the first time.
extern int pins_used[64];
inline int on_pin(int pin) { for (int i = 0; i < 64; i++) { if (pins_used[i] == pin + 1) return i; if (!pins_used[i]) { pins_used[i] = pin + 1; printf("# pin %d %d\n", i, pin); return i; } } return 63; }
#if defined(ESP32)                  // its own pulse maker, with the names of version 3 and of version 2. As on the chip: with more bits than its timer has, or no channel left, there is no pulse
#if defined(CONFIG_IDF_TARGET_ESP32S2) || defined(CONFIG_IDF_TARGET_ESP32S3)
const int MOST_BITS = 14, MOST_CHANNELS = 8;
#else
const int MOST_BITS = 20, MOST_CHANNELS = 16;
#endif
extern int channel_pin[16], channel_bits[16];       // 0 bits: this channel is free
inline double pulse_us(int channel, unsigned duty) { return duty * 20000.0 / (1 << channel_bits[channel]); }
#if ESP_ARDUINO_VERSION_MAJOR >= 3
inline int channel_of(int pin) { for (int c = 0; c < MOST_CHANNELS; c++) if (channel_bits[c] && channel_pin[c] == pin) return c; return -1; }
inline bool ledcAttach(int pin, int hz, int bits) {
  on_pin(pin);
  if (hz != 50 || bits > MOST_BITS || channel_of(pin) >= 0) return false;
  for (int c = 0; c < MOST_CHANNELS; c++) if (!channel_bits[c]) { channel_bits[c] = bits; channel_pin[c] = pin; return true; }
  return false; }
inline bool ledcWrite(int pin, unsigned duty) { int c = channel_of(pin); if (c < 0) return false; drive(on_pin(pin), pulse_us(c, duty)); return true; }
#else
inline double ledcSetup(int channel, int hz, int bits) { if (channel >= MOST_CHANNELS || bits > MOST_BITS) return 0; channel_bits[channel] = bits; return hz; }
inline void ledcAttachPin(int pin, int channel) { channel_pin[channel] = pin; on_pin(pin); }
inline void ledcWrite(int channel, unsigned duty) { if (channel_bits[channel]) drive(on_pin(channel_pin[channel]), pulse_us(channel, duty)); }
#endif
#endif
