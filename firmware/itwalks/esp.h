// The real board: an ESP32, S2, S3 or C3. What each function has to do stands in hardware.h.
#pragma once
#include <mutex>
#include <Arduino.h>
#include <LittleFS.h>
#include <Wire.h>
#include <driver/gpio.h>
#include <esp32-hal-periman.h>
#include <esp_random.h>
#include <esp_system.h>
#include "hardware.h"

#if defined(CONFIG_IDF_TARGET_ESP32)
#define CHIP "ESP32"
static const int8_t USUAL[][2] = {{21, 22}}, FREE[] = {21, 22, 4, 13, 14, 16, 17, 18, 19, 23, 25, 26, 27, 32, 33}, SERVO[] = {13, 18, 19, 23, 25, 26, 27, 32, 33, 4, 16, 17, 14}, CHAIN[][2] = {{18, 19}, {16, 17}};
const int BATTERY = 33, BITS = 16;
const uint64_t SAFE = 0x30EEFF035ull, MEASURES = 0xFF00000000ull;
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
#define CHIP "ESP32-S3"
static const int8_t USUAL[][2] = {{8, 9}}, FREE[] = {8, 9, 1, 2, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 38, 39, 40, 41, 42, 47, 48}, SERVO[] = {4, 5, 6, 7, 15, 16, 17, 18}, CHAIN[][2] = {{18, 17}, {5, 6}};
const int BATTERY = 1, BITS = 14;
const uint64_t SAFE = 0x187C00027FFFEull, MEASURES = 0x7FEull;
#elif defined(CONFIG_IDF_TARGET_ESP32S2)
#define CHIP "ESP32-S2"
static const int8_t USUAL[][2] = {{33, 35}, {8, 9}}, FREE[] = {33, 35, 8, 9, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 34, 36, 37, 38, 39, 40}, SERVO[] = {1, 2, 4, 6, 8, 10, 13, 14}, CHAIN[][2] = {{18, 17}, {5, 6}};
const int BATTERY = 3, BITS = 14;
const uint64_t SAFE = 0x7FE0027FFFEull, MEASURES = 0x7FEull;
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
#define CHIP "ESP32-C3"
static const int8_t USUAL[][2] = {{8, 9}, {6, 7}}, FREE[] = {8, 9, 6, 7, 0, 1, 3, 4, 5, 10}, SERVO[] = {1, 3, 4, 5, 6, 7}, CHAIN[][2] = {{4, 5}, {6, 7}};
const int BATTERY = 0, BITS = 14;
const uint64_t SAFE = 0x3007FFull, MEASURES = 0x1Full;
#else
#error "This program knows the ESP32, S2, S3 and C3."
#endif

#ifdef EMULATED                    // firmware/test/qemu.py: the emulated S3 has nothing that measures, and waits for it for ever. So it sees a full battery
#define analogReadMilliVolts(pin) 3000
#endif
// SAFE: the pins, bit by bit, that a servo or a wire can have. The others hold the memory of the chip or its cable: whoever touches them stops the program. MEASURES: those that can measure volts while the WiFi is on
static bool in(uint64_t pins, int pin) { return pin >= 0 && pin < 64 && pins >> pin & 1; }

class Esp : public Hardware {
 public:
  uint32_t restartAt = 0;

  uint32_t ms() override { return millis(); }
  const char *chip() override { return CHIP; }
  uint32_t random() override { return esp_random(); }
  void restart() override { restartAt = millis() + 500; }                          // the answer goes out first
  int room() override { return ESP.getFreeHeap(); }
  const char *fell() override {
    switch (esp_reset_reason()) {
      case ESP_RST_BROWNOUT: return "brownout";
      case ESP_RST_PANIC: case ESP_RST_INT_WDT: case ESP_RST_TASK_WDT: case ESP_RST_WDT: return "crash";
      default: return "";
    }
  }

  int pairs(int8_t (*p)[2], int most) override {
    int n = 0, up = 0;
    for (auto &a : USUAL) if (n < most) { p[n][0] = a[0]; p[n++][1] = a[1]; }
    Wire.end();
    int8_t high[4];                                                                // a servo board holds its two wires up. No other free pin is high
    for (int8_t pin : FREE) {
      pinMode(pin, INPUT_PULLDOWN);
      delayMicroseconds(40);
      if (digitalRead(pin) && up < 4) high[up++] = pin;
      pinMode(pin, INPUT);
    }
    for (int i = 0; i < up; i++) for (int k = i + 1; k < up; k++) if (n < most) { p[n][0] = high[i]; p[n++][1] = high[k]; }
    return n;
  }
  bool wires(int data, int clock, bool fast) override {
    Wire.end();
    if (!in(SAFE, data) || !in(SAFE, clock) || data == clock) return false;
    free_(data, clock);
    if (!Wire.begin(data, clock, fast ? 400000 : 100000)) return false;
    Wire.setTimeOut(10);                                                           // a loose wire must not freeze the legs
    return true;
  }
  bool put(int address, const uint8_t *b, int n) override { Wire.beginTransmission(address); Wire.write(b, n); return Wire.endTransmission() == 0; }
  int get(int address, int from, uint8_t *b, int n) override {
    Wire.beginTransmission(address); Wire.write(from);
    if (Wire.endTransmission(false) || (int)Wire.requestFrom(address, n) != n) return 0;
    return Wire.readBytes(b, n);
  }

  int servoPins(int8_t *p, int most) override { int n = 0; for (int8_t a : SERVO) if (n < most) p[n++] = a; return n; }
  bool pulse(int, int pin, float us) override {                                    // the chip makes the pulses itself
    if (!in(SAFE, pin)) return us <= 0;
    if (perimanGetPinBusType(pin) != ESP32_BUS_TYPE_LEDC) { if (us <= 0) return true; if (!ledcAttach(pin, 50, BITS)) return false; }
    return ledcWrite(pin, lroundf(us * (1 << BITS) / 20000));
  }

  int busPairs(int8_t (*p)[2], int most) override { int n = 0; for (auto &a : CHAIN) if (n < most) { p[n][0] = a[0]; p[n++][1] = a[1]; } return n; }
  bool bus(int receive, int send) override { if (!in(SAFE, receive) || !in(SAFE, send) || receive == send) return false; Serial1.end(); Serial1.begin(1000000, SERIAL_8N1, receive, send); delay(2); return true; }
  void say(const uint8_t *b, int n) override { Serial1.write(b, n); Serial1.flush(); }
  int hear(uint8_t *b, int n, int wait) override {
    int k = 0;
    uint32_t begin = micros(), last = begin;
    for (;;) {
      while (k < n && Serial1.available()) { b[k++] = Serial1.read(); last = micros(); }
      uint32_t t = micros();
      if (k == n || t - begin >= 1000u * wait || (k > 5 && t - last > 300)) return k;
      delayMicroseconds(20);
    }
  }

  int batteryPin() override { return BATTERY; }
  float volts(int pin) override {
    if (!in(MEASURES, pin)) return -1;
    int mv = wired_ && pin == pin_ ? analogReadMilliVolts(pin) : 0;
    if (mv < 500) {                                                                // is there a wire, or did it come off? A free pin goes where the chip pulls it, a wired one hardly moves, also without a battery
      if (pin == pin_ && millis() - looked_ < 1000) return wired_ ? mv / 1000.f : -1;
      pin_ = pin; looked_ = millis();
      analogReadMilliVolts(pin);
      gpio_num_t g = (gpio_num_t)pin;
      gpio_pullup_en(g); delay(1);
      int up = analogReadMilliVolts(pin);
      gpio_pullup_dis(g); gpio_pulldown_en(g); delay(1);
      int down = analogReadMilliVolts(pin);
      gpio_pulldown_dis(g);
      wired_ = up - down < 1500;
      if (!wired_) return -1;
      mv = analogReadMilliVolts(pin);
    }
    return mv / 1000.f;
  }

  bool files() { return LittleFS.begin(true, "/files", 5, "spiffs"); }             // a new board has none: then the place for them is made
  static const char *path(const char *file, char *to) { snprintf(to, 40, "/%s", file); return to; }
  int read(const char *file, int at, char *to, int n) override {       // a file is read from front to back in small pieces: it stays open meanwhile, for opening it takes much longer than reading
    std::lock_guard<std::mutex> one(files_);
    char p[40];
    path(file, p);
    if (!at || !open_ || strcmp(p, opened_) || (int)open_.position() != at) {
      if (open_) open_.close();
      if (!LittleFS.exists(p)) return -1;
      open_ = LittleFS.open(p, "r");
      if (!open_) return -1;
      strlcpy(opened_, p, sizeof(opened_));
      if (!open_.seek(at)) n = 0;
    }
    n = n ? (int)open_.read((uint8_t *)to, n) : 0;
    if (n <= 0) open_.close();
    return n < 0 ? 0 : n;
  }
  bool write(const char *file, int at, const char *from, int n) override {
    std::lock_guard<std::mutex> one(files_);
    if (open_) open_.close();
    char p[40];
    File f = LittleFS.open(path(file, p), at ? "a" : "w");
    if (!f) return false;
    bool ok = (int)f.write((const uint8_t *)from, n) == n;
    f.close();
    return ok;
  }
  bool rename(const char *from, const char *to) override { std::lock_guard<std::mutex> one(files_); if (open_) open_.close(); char a[40], b[40]; return LittleFS.rename(path(from, a), path(to, b)); }
  void remove(const char *file) override { std::lock_guard<std::mutex> one(files_); if (open_) open_.close(); char p[40]; if (LittleFS.exists(path(file, p))) LittleFS.remove(p); }

 private:
  static void free_(int data, int clock) {   // the chip started again in the middle of a word: the servo board waits for the rest of it, holds the wire down, and the servos stay as they are. Nine beats, and it lets go
    pinMode(data, INPUT_PULLUP); pinMode(clock, INPUT_PULLUP);
    delayMicroseconds(20);
    if (digitalRead(data) || !digitalRead(clock)) return;
    digitalWrite(clock, HIGH); pinMode(clock, OUTPUT_OPEN_DRAIN);
    for (int k = 0; k < 9 && !digitalRead(data); k++) { digitalWrite(clock, LOW); delayMicroseconds(5); digitalWrite(clock, HIGH); delayMicroseconds(5); }
    pinMode(clock, INPUT_PULLUP);
  }
  std::mutex files_;                       // the page, the cable and the legs may want a file at the same time
  File open_; char opened_[40] = "";
  bool wired_ = false;
  int pin_ = -1;
  uint32_t looked_ = 0;
};
