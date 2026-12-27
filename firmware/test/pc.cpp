// The robot's program on a computer. Usage: pc FOLDER, and then on stdin, line by line:
//   {"do":...} or a word    a message; the answer comes back
//   @N    N steps of 20 ms pass          =N    the same, and after each one what every plug gets: us, or degrees of a bus servo; 0 = no signal
//   ?     the state                      !what value    something happens in the world: volts, tilt, imu (six numbers), deaf, loose, lost (so many messages to the servo board), dip, boards, first (their address), data, clock, echo, chain (one more bus servo), warm (that one), far, why, reboot
// With LIVE and a port behind the folder: in real time, with its web server on that port (link.h).
#include <cmath>
#include <cstring>
#include <iostream>
#include <algorithm>
#include "world.h"
#include "../itwalks/brain.h"
#ifdef LIVE
#include <mutex>
#include <thread>
#include <csignal>
#include "../itwalks/link.h"
#endif

int main(int, char **argv) {
  World w;
  w.dir = argv[1];
  Brain *b = new Brain(w);
  static char text[8000];
#ifdef LIVE
  signal(SIGPIPE, SIG_IGN);
  static std::mutex one;
  static Link link(*b, w, [] { one.lock(); }, [] { one.unlock(); });
  link.port = atoi(argv[2]);
#endif
  std::string line;
  bool up = false;
  auto boot = [&] { if (!up) b->begin(); up = true; };
  auto show = [&] {
    bool lost = b->servos.kind == NOTHING && w.swallows;            // the program has lost its servo board, and the board goes on
    for (int k = 0; k < (lost ? 16 : std::max(b->servos.count, 1)); k++) {
      int name = lost ? k : b->servos.name[k];
      float v = b->servos.kind == PINS ? w.pins[name] : b->servos.kind == SERVO_BOARD || lost ? w.us(name) : 0;
      if (b->servos.kind == BUS) for (auto &s : w.chain) if (s.id == name) v = s.on ? s.at * 360 / 4096 : 0;
      printf("%.2f ", v);
    }
    printf("\n");
  };
#ifdef LIVE
  boot();
  std::thread([&] { link.open(); for (;;) { link.turn(); std::this_thread::sleep_for(std::chrono::milliseconds(1)); } }).detach();
  std::thread([&] { for (;;) { std::this_thread::sleep_for(std::chrono::milliseconds(20)); one.lock(); b->step(); one.unlock(); } }).detach();
  printf("up\n"); fflush(stdout);
#endif
  while (std::getline(std::cin, line)) {
#ifdef LIVE
    std::lock_guard<std::mutex> hold(one);
#endif
    char what[16]; float v = 0;
    if (line[0] == '!') {
      sscanf(line.c_str() + 1, "%15s %f", what, &v);
      std::string s = what;
      if (s == "imu") { w.feels = sscanf(line.c_str() + 5, "%f %f %f %f %f %f", w.imu, w.imu + 1, w.imu + 2, w.imu + 3, w.imu + 4, w.imu + 5) == 6; continue; }
      if (s == "volts") w.volts_ = v; else if (s == "tilt") w.tilt = v; else if (s == "deaf") w.deaf = v; else if (s == "loose") w.swallows = v; else if (s == "lost") w.drops = (int)v;
      else if (s == "dip") w.dip(); else if (s == "boards") w.boards = (int)v; else if (s == "first") w.first = (int)v; else if (s == "data") w.data = (int)v; else if (s == "clock") w.clock = (int)v;
      else if (s == "echo") w.echo = v; else if (s == "warm") { for (auto &c : w.chain) if (c.id == (int)v) c.warm = 80; } else if (s == "dice") w.dice = (uint32_t)v;
      else if (s == "chain") w.chain.push_back({(int)v, 2048 + 11 * (v - 6), 2048, false, 30});
      else if (s == "why") w.why = v ? "brownout" : "";
      else if (s == "far") snprintf(b->address, sizeof(b->address), "%s", v ? "127.0.0.1" : "");      // from now on whoever comes is in your WiFi
      else if (s == "reboot") { boot(); delete b; b = new Brain(w); up = false; boot(); }
      continue;
    }
    boot();
    if (line[0] == '@' || line[0] == '=') { for (int k = atoi(line.c_str() + 1); k--;) { b->step(); w.pass(); if (line[0] == '=') show(); } if (line[0] == '=') printf(".\n"); }
    else {
      Text t(text, sizeof(text));
      if (line[0] == '?') b->tell(t); else b->hear(line.c_str(), t, true);
      printf("%s\n", text);
    }
    fflush(stdout);
  }
}
