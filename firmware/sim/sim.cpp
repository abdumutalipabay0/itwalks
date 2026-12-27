// The robot's program for a browser: brain.cpp as it is, and a board that JavaScript plays (board.js). Built by `python firmware/build.py sim` into core.js.
#include "../itwalks/brain.h"

#define JS(name) __attribute__((import_module("board"), import_name(#name))) extern "C"
#define OUT(name) __attribute__((export_name(#name))) extern "C"
JS(ms) uint32_t js_ms();
JS(random) uint32_t js_random();
JS(restart) void js_restart();
JS(put) int js_put(int data, int clock, int address, const uint8_t *b, int n);
JS(get) int js_get(int data, int clock, int address, int from, uint8_t *b, int n);
JS(pulse) void js_pulse(int pin, float us);
JS(volts) float js_volts(int pin);
JS(read) int js_read(const char *file, int at, char *to, int n);
JS(write) int js_write(const char *file, int at, const char *from, int n);
JS(rename) int js_rename(const char *from, const char *to);
JS(remove) void js_remove(const char *file);

struct Played : Hardware {
  int data = -1, clock = -1;
  uint32_t ms() override { return js_ms(); }
  const char *chip() override { return "ESP32"; }
  uint32_t random() override { return js_random(); }
  void restart() override { js_restart(); }
  int pairs(int8_t (*p)[2], int most) override { const int8_t all[][2] = {{21, 22}, {25, 26}, {32, 33}}; int n = 0; for (auto &a : all) if (n < most) { p[n][0] = a[0]; p[n++][1] = a[1]; } return n; }
  bool wires(int d, int c, bool) override { data = d; clock = c; return true; }
  bool put(int address, const uint8_t *b, int n) override { return js_put(data, clock, address, b, n); }
  int get(int address, int from, uint8_t *b, int n) override { return js_get(data, clock, address, from, b, n); }
  int servoPins(int8_t *p, int most) override { const int8_t all[] = {13, 18, 19, 23, 25, 26, 27, 32, 33, 4, 16, 17, 14}; int n = 0; for (int8_t a : all) if (n < most) p[n++] = a; return n; }
  bool pulse(int, int pin, float us) override { js_pulse(pin, us); return true; }
  int busPairs(int8_t (*)[2], int) override { return 0; }                          // no bus servos here
  bool bus(int, int) override { return false; }
  void say(const uint8_t *, int) override {}
  int hear(uint8_t *, int, int) override { return 0; }
  int batteryPin() override { return 33; }
  float volts(int pin) override { return js_volts(pin); }
  int read(const char *file, int at, char *to, int n) override { return js_read(file, at, to, n); }
  bool write(const char *file, int at, const char *from, int n) override { return js_write(file, at, from, n); }
  bool rename(const char *a, const char *b) override { return js_rename(a, b); }
  void remove(const char *file) override { js_remove(file); }
};

static Played board;
static Brain brain(board);
static char in[8192], out[8192];
OUT(input) char *input() { return in; }
OUT(output) char *output() { return out; }
OUT(size) int size() { return sizeof(in); }
OUT(begin) void begin() { brain.begin(); }
OUT(step) void step() { brain.step(); }
OUT(hear) int hear(int cable) { Text t(out, sizeof(out)); brain.watch = -1; brain.hear(in, t, cable); return t.n; }
OUT(watch) int watch() { return brain.watch; }
OUT(tell) int tell() { Text t(out, sizeof(out)); brain.tell(t); return t.n; }
OUT(pose) int pose() { Text t(out, sizeof(out)); brain.pose(t); return t.n; }
OUT(changed) unsigned changed() { return brain.changed; }
