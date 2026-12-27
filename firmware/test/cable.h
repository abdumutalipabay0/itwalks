// The emulated chip (qemu.py) has no WiFi. It has the network card of OpenCores instead: this moves its packets, so that the web server can be tried on the real program. Not in any release.
#pragma once
#include <esp_event.h>
#include <esp_heap_caps.h>
#include <esp_mac.h>
#include <esp_netif.h>

namespace card {
#if defined(CONFIG_IDF_TARGET_ESP32)
const uint32_t WHERE = 0x3FF69000;
#else
const uint32_t WHERE = 0x600CD000;
#endif
volatile uint32_t *const reg = (volatile uint32_t *)WHERE, *const row = reg + 0x400 / 4;      // two words for each packet: what about it, and where it lies
const int OUT = 2, IN = 8, SIZE = 1600;
uint8_t *box[OUT + IN];
esp_netif_t *net;
struct { esp_netif_driver_base_t base; } me;

esp_err_t send(void *, void *data, size_t n) {
  static int k = 0;
  for (int i = 0; row[2 * k] & 0x8000; i++) if (i > 100) return ESP_FAIL; else delay(1);
  memcpy(box[k], data, n);
  row[2 * k] = (uint32_t)n << 16 | 0x8000 | 0x1800 | (k == OUT - 1 ? 0x2000 : 0);
  k = (k + 1) % OUT;
  return ESP_OK;
}
void drop(void *, void *data) { free(data); }
esp_err_t attach(esp_netif_t *n, void *) { esp_netif_driver_ifconfig_t c = {}; c.handle = &me; c.transmit = send; c.driver_free_rx_buffer = drop; me.base.netif = n; return esp_netif_set_driver_config(n, &c); }

void fetch(void *) {
  for (int k = 0;; ) {
    uint32_t v = row[2 * (OUT + k)];
    if (v & 0x8000) { delay(1); continue; }
    int n = (v >> 16) - 4;
    void *p = n > 0 ? malloc(n) : 0;
    if (p) { memcpy(p, box[OUT + k], n); if (esp_netif_receive(net, p, n, p) != ESP_OK) free(p); }
    row[2 * (OUT + k)] = 0x8000 | (k == IN - 1 ? 0x2000 : 0);
    k = (k + 1) % IN;
  }
}
}

static void plugIn() {
  using namespace card;
  esp_netif_init();
  esp_event_loop_create_default();
  esp_netif_config_t c = ESP_NETIF_DEFAULT_ETH();
  net = esp_netif_new(&c);
  me.base.post_attach = attach;
  uint8_t mac[6] = {2, 0, 0, 0, 0, 7};
  reg[0] = 0x800; reg[0] = 0;
  reg[0x20 / 4] = OUT;
  reg[0x44 / 4] = mac[0] << 8 | mac[1];
  reg[0x40 / 4] = (uint32_t)mac[2] << 24 | mac[3] << 16 | mac[4] << 8 | mac[5];
  for (int k = 0; k < OUT + IN; k++) {
    box[k] = (uint8_t *)heap_caps_malloc(SIZE, MALLOC_CAP_DMA);
    row[2 * k + 1] = (uint32_t)box[k];
    row[2 * k] = k < OUT ? 0 : 0x8000 | (k == OUT + IN - 1 ? 0x2000 : 0);
  }
  reg[0x18 / 4] = 1536 | 64 << 16;
  reg[0] = 0xA000 | 0x20 | 3;                 // both ways, whole packets, for everybody
  esp_netif_attach(net, &me);
  esp_netif_set_mac(net, mac);
  esp_netif_action_start(net, 0, 0, 0);
  esp_netif_action_connected(net, 0, 0, 0);
  xTaskCreate(fetch, "card", 4096, NULL, 3, NULL);
}
