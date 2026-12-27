// itwalks: the ready-made program for every robot that itwalks makes. https://github.com/abdumutalipabay0/itwalks  (MIT)
// Nobody has to compile it: every release has it finished, for the ESP32, S2, S3 and C3. To build it yourself: python firmware/build.py
//
//   brain.cpp   what the robot does, from a board that knows nothing to a robot that walks        walk.h     the walk
//   servos.h    servo board, pins, bus servos                                                     json.h     its messages and files
//   link.h      WiFi, WebSocket, USB                                                              esp.h      this chip
#include <WiFi.h>
#include <ESPmDNS.h>
#include <esp_task_wdt.h>
#include "esp.h"
#include "brain.h"
#include "link.h"
#ifdef EMULATED                    // firmware/test/qemu.py: the emulated chip has no WiFi, but a network cable
#include "cable.h"
#endif

static Esp board;
static Brain &brain = *new Brain(board);         // 25 KB, for the heap: an S2 has no room for them among its fixed variables
static SemaphoreHandle_t one;      // the brain hears one at a time
static void hold() { xSemaphoreTake(one, portMAX_DELAY); }
static void release() { xSemaphoreGive(one); }
static Link &link_ = *new Link(brain, board, hold, release);

static void legs(void *) {         // 50 times a second, before everything else on its core
  esp_task_wdt_add(NULL);          // if it ever hangs, the board starts again, and all servos are loose
  for (TickType_t next = xTaskGetTickCount();;) {
    hold(); brain.step(); release();
    esp_task_wdt_reset();
    if (xTaskGetTickCount() - next > pdMS_TO_TICKS(100)) next = xTaskGetTickCount();             // it was busy with something else: do not hurry after it
    vTaskDelayUntil(&next, pdMS_TO_TICKS(20));
  }
}

static uint32_t radioAt;           // when it was switched on
static void radio() {              // its own WiFi, always. And yours, if you told it
  radioAt = millis();
#ifndef EMULATED
  static char name[33], password[64], home[33], homePassword[64];
  hold();
  strcpy(name, brain.set.wifi); strcpy(password, brain.set.password); strcpy(home, brain.set.home); strcpy(homePassword, brain.set.homePassword);
  *brain.address = 0;
  release();
  WiFi.persistent(false);
  WiFi.mode(*home ? WIFI_AP_STA : WIFI_AP);
  WiFi.softAP(name, password);
  WiFi.AP.enableDhcpCaptivePortal();       // the phone opens the page by itself when it joins
  WiFi.setSleep(false);            // a stop must not wait for a nap
  WiFi.setTxPower(WIFI_POWER_13dBm);       // enough for a house, and easier on the supply
  if (*home) { WiFi.setAutoReconnect(true); WiFi.begin(home, homePassword); }
  char host[33];                   // letters, digits and dashes
  int n = 0;
  for (const char *p = name; *p; p++) if (isalnum((unsigned char)*p)) host[n++] = tolower(*p); else if (n && host[n - 1] != '-') host[n++] = '-';
  while (n && host[n - 1] == '-') n--;
  host[n] = 0;
  MDNS.end();
  if (n && MDNS.begin(host)) MDNS.addService("http", "tcp", 80);
#endif
}

static void print(int which, const char *text, int n) {
#if ARDUINO_USB_CDC_ON_BOOT
  if (which) { Serial0.write((const uint8_t *)text, n); return; }
#endif
  Serial.write((const uint8_t *)text, n);
}

RTC_NOINIT_ATTR static uint32_t tries, sure;                  // stay when the board starts again, but not without power. How often the radio was switched on, and never for 5 s
static void talk(void *) {         // WiFi and USB
  unsigned radioFor = brain.wifiChanged;
  uint32_t looked = 0, began = millis();
  bool on = false;
  if (sure != 0x17A1B5) { sure = 0x17A1B5; tries = 0; }
  link_.print = print;
  for (;;) {
    if (!on && millis() - began > 200) {                     // after the cable: the radio takes half an ampere for a moment, and on a weak supply the board starts again right here
      on = true;
      if (tries < 3) {
        tries++;
#ifdef EMULATED
        plugIn();
#else
        radio();
        link_.names = 53;
#endif
        link_.open();
      } else {
        hold(); brain.because("radio_off", "The WiFi is off: three times the board started again when it came on. Take another cable or supply, then switch it off and on."); release();
        tries = 0; began = 0;
      }
    }
    if (tries && began && millis() - began > 5000) tries = 0;
    while (Serial.available()) link_.letter(0, Serial.read());
#if ARDUINO_USB_CDC_ON_BOOT
    while (Serial0.available()) link_.letter(1, Serial0.read());
#endif
    link_.turn();
    if (brain.wifiChanged != radioFor) { radioFor = brain.wifiChanged; delay(300); link_.close_(); radio(); link_.open(); }
#ifndef EMULATED
    if (millis() - looked > 1000) {
      looked = millis();
      bool joined = WiFi.isConnected(), wants = WiFi.getMode() == WIFI_AP_STA;
      if (wants && !joined && looked - radioAt > 20000) { WiFi.disconnect(); WiFi.mode(WIFI_AP); radioAt = looked; }          // yours is not here. Whoever searches for ever is a bad host for the phone
      else if (on && !wants && *brain.set.home && looked - radioAt > 120000 && !WiFi.softAPgetStationNum()) radioFor = brain.wifiChanged - 1;         // nobody is there: once more
      if (link_.isOpen() && joined != (bool)*brain.address) { hold(); strlcpy(brain.address, joined ? WiFi.localIP().toString().c_str() : "", sizeof(brain.address)); release(); }
    }
#else
    (void)looked;
#endif
    if (board.restartAt && (int32_t)(millis() - board.restartAt) > 0) ESP.restart();
    delay(2);
  }
}

void setup() {
  esp_log_level_set("*", ESP_LOG_NONE);    // the cable is for the messages
  Serial.setRxBufferSize(4096);
  Serial.begin(115200);
#if ARDUINO_USB_CDC_ON_BOOT
  Serial.setTxTimeoutMs(50);               // nobody reads: go on
  Serial0.setRxBufferSize(4096);
  Serial0.begin(115200);
#else
  Serial.setTxBufferSize(4096);
#endif
  board.files();
  one = xSemaphoreCreateMutex();
  brain.begin();
  xTaskCreatePinnedToCore(legs, "legs", 10240, NULL, 5, NULL, portNUM_PROCESSORS - 1);
  xTaskCreatePinnedToCore(talk, "talk", 10240, NULL, 2, NULL, 0);
}

void loop() { vTaskDelete(NULL); }
