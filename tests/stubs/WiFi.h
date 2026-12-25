#pragma once
#include "Arduino.h"
// What the phone needs of an ESP32: Print as in its Arduino core, a WiFi that does nothing, and tasks that are threads of this computer.
struct Print { virtual size_t write(uint8_t) = 0; size_t print(const char *s) { size_t n = 0; while (s[n]) write((uint8_t)s[n++]); return n; }
  size_t print(char c) { return write((uint8_t)c); } size_t print(long v) { return print(std::to_string(v).c_str()); } size_t print(int v) { return print((long)v); }
  template <class T> size_t println(T v) { size_t n = print(v); return n + print("\r\n"); } };
enum { WIFI_AP = 2 };
struct WiFiClass { void mode(int) {} bool softAP(const char *, const char *password) { return strlen(password) > 7; } };
static WiFiClass WiFi;
inline int xTaskCreatePinnedToCore(void (*f)(void *), const char *, int, void *me, int, void *, int) { std::thread(f, me).detach(); return 1; }
