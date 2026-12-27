// Somebody who says anything at any time, to a robot whose wires come off and whose battery runs empty. After every step the rules below must hold, or a servo could hurt somebody.
//   fuzz SEED ROUNDS file.json ...     plays, and says at the end what it saw. Every answer goes to stdout, one a line: tests/test_firmware.py reads them all
#include <algorithm>
#include <cmath>
#include <cstring>
#include <fstream>
#include <map>
#include <sstream>
#include "world.h"
#define private public                                              // it looks inside
#include "../itwalks/brain.h"
#undef private

struct Room : World {                                              // files in memory, and every write is counted
  std::map<std::string, std::string> files;
  int writes = 0;
  int read(const char *f, int at, char *to, int n) override { auto i = files.find(f); if (i == files.end()) return -1; int k = std::max(0, std::min(n, (int)i->second.size() - at)); memcpy(to, i->second.data() + at, k); return k; }
  bool write(const char *f, int at, const char *from, int n) override { writes++; auto &s = files[f]; if (!at) s.clear(); s.append(from, n); return true; }
  bool rename(const char *a, const char *b) override { auto i = files.find(a); if (i == files.end()) return false; std::string s = i->second; files.erase(i); files[b] = s; return true; }
  void remove(const char *f) override { files.erase(f); }
};

static uint32_t dice = 1;
static uint32_t roll(uint32_t n) { dice = dice * 1664525 + 1013904223; return (dice >> 8) % n; }
static std::string words[40]; static int at_ = 0;
static void note(const std::string &s) { words[at_++ % 40] = s; }
#define MUST(rule, ...) do { if (!(rule)) { fprintf(stderr, "BROKEN: " #rule "\n"); fprintf(stderr, __VA_ARGS__); fprintf(stderr, "\n"); for (int k = std::max(0, at_ - 40); k < at_; k++) fprintf(stderr, "  %.300s\n", words[k % 40].c_str()); exit(1); } } while (0)

static std::string number() {
  static const char *const odd[] = {"0", "1", "-1", "0.5", "-0", "1e38", "-1e38", "1e39", "2147483648", "-2147483649", "4294967296", "1e-40", "NaN", "null", "true", "false", "\"7\"", "[1,2]", "{}", "31", "32", "12", "127", "128", "-128", "255", "360", "270", "1e9"};
  if (roll(3) == 0) return odd[roll(sizeof(odd) / sizeof(*odd))];
  char s[24]; snprintf(s, sizeof(s), "%.2f", ((int)roll(4000) - 2000) / (roll(2) ? 100.f : 10.f)); return s;
}
static std::string little(int n) { return std::to_string((int)roll(n)); }

static std::string message(Brain &b) {                             // mostly what a page would say just now, sometimes something else
  static const char *const all[] = {"hello", "state", "watch", "setup", "put", "part", "board", "middle", "find", "moved", "nothing", "two", "again", "undo", "zero", "show", "travel", "trim", "tooth", "flip", "done", "stand", "drive", "stop", "rest", "off", "wifi", "set", "id", "restart", "enough", "hold", "step", "try"};
  std::string w, more;
  if (roll(4)) {
    if (b.state == FINDING) { static const char *const f[] = {"moved", "moved", "moved", "moved", "moved", "nothing", "two", "again", "undo", "enough"}; w = f[roll(10)]; }
    else if (b.state == ZERO) { static const char *const z[] = {"trim", "trim", "trim", "tooth", "flip", "show", "travel", "done", "stand"}; w = z[roll(9)]; }
    else if (b.state == STANDING || b.state == WALKING) w = roll(6) ? "drive" : roll(2) ? "stop" : "rest";
    else if (b.state == SETUP) w = roll(3) ? roll(2) || b.partly() ? "find" : "enough" : "zero";
    else if (b.state == HOLDING || b.state == STEPPING) w = roll(4) ? roll(2) ? "step" : "hold" : roll(2) ? "stop" : "stand";
    else if (b.state == TRYING) { static const char *const t[] = {"try", "try", "try", "stop", "stand", "zero", "step"}; w = t[roll(7)]; }
    else if (b.partly() && roll(3)) { static const char *const p[] = {"step", "hold", "stand", "drive", "find", "try"}; w = p[roll(6)]; }
    else if (b.state == READY || b.state == STOPPED) { static const char *const r[] = {"stand", "stand", "stand", "stand", "zero", "find", "try"}; w = r[roll(7)]; }
    else w = all[roll(34)];
  } else w = all[roll(34)];
  auto add = [&](const char *key, const std::string &v) { more += std::string(",\"") + key + "\":" + v; };
  if (w == "moved") { add("joint", roll(9) ? little(std::max(1, b.robot.n)) : number()); add("way", roll(9) ? roll(2) ? "1" : "-1" : number()); if (roll(4) == 0) add("instead", "true"); }
  if (w == "trim") { add("joint", roll(9) ? little(std::max(1, b.robot.n)) : number()); add(roll(2) ? "by" : "to", number()); }
  if (w == "tooth" || w == "flip") add("joint", roll(9) ? little(std::max(1, b.robot.n)) : number());
  if (w == "show") {
    if (roll(2)) add("joint", roll(5) ? little(std::max(1, b.robot.n)) : number());
    if (roll(3) == 0) { std::string l = "["; for (int k = roll(40); k--;) l += number() + (k ? "," : ""); add("deg", l + "]"); } else if (roll(2)) add("deg", number());
  }
  if (w == "travel") { add("deg", roll(3) ? roll(2) ? "180" : "270" : number()); if (roll(2)) add("joint", little(40)); }
  if (w == "drive") { for (const char *k : {"forward", "side", "turn"}) if (roll(3)) add(k, number()); if (roll(2)) add("stops", roll(4) ? std::to_string(b.stops) : number()); if (roll(4) == 0) add("for", number()); }
  if (w == "set") { if (roll(2)) add("wake", roll(2) ? "true" : "false"); if (roll(2)) add("rest_after", number()); if (roll(3) == 0) add("battery", "{\"pin\":" + number() + ",\"low\":" + number() + ",\"divider\":" + number() + "}"); }
  if (w == "wifi" && roll(2)) { add("name", "\"\\u00e9\\\"\\\\" + std::string(roll(60), 'x') + "\""); add("password", "\"" + std::string(roll(80), 'p') + "\""); }
  if (w == "board" && roll(2)) { static const char *const k[] = {"\"pca9685\"", "\"pins\"", "\"bus\"", "\"any\"", "\"x\"", "7"}; add("servos", k[roll(6)]); if (roll(3) == 0) { add("data", number()); add("clock", number()); } }
  if (w == "try" && roll(4)) add("plug", roll(6) ? little(33) : number());
  if (w == "put") add("size", number());
  if (w == "part") { add("at", number()); add("text", "\"{}\""); }
  if (w == "watch" || w == "id") add(w == "id" ? "to" : "hz", number());
  std::string s = "{\"id\":" + (roll(9) ? little(1000) : number()) + ",\"do\":\"" + w + "\"" + more + "}";
  if (roll(12) == 0) for (int k = 1 + roll(3); k--;) { size_t p = roll(s.size()); if (roll(2)) s[p] = 1 + roll(255); else if (roll(2)) s.erase(p, 1 + roll(9)); else s.insert(p, s.substr(0, roll(40))); if (s.empty()) s = "{"; }
  if (roll(40) == 0) { static const char *const t[] = {"walk 5", "walk", "back 1e30", "left -3", "stand", "stop", "off", "rest", "help", "  walk nan", "state", "walk 3 3 3", "%s%n%d", "try 7", "try", "hold", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa 4"}; s = t[roll(17)]; }
  return s;
}

static std::string damaged(std::string f) {                        // a robot file with something wrong in it
  for (int k = 1 + roll(3); k--;) {
    size_t p = roll(std::min<size_t>(f.size(), 9000));             // the part in front of the picture
    if (roll(3)) { size_t e = p; while (e < f.size() && !strchr("0123456789", f[e])) e++; size_t z = e; while (z < f.size() && strchr("0123456789.", f[z])) z++; f.replace(e, z - e, number()); }
    else if (roll(2)) f[p] = 1 + roll(255); else f.erase(p, 1 + roll(200));
  }
  return f;
}

int main(int n, char **arg) {
  dice = atoi(arg[1]) * 7919 + 1;
  std::vector<std::string> robots;
  for (int i = 3; i < n; i++) { std::ifstream f(arg[i]); std::stringstream s; s << f.rdbuf(); robots.push_back(s.str()); }
  static char text[8000];
  long steps = 0, said = 0, walked = 0, stood = 0, aired = 0, tried = 0, loaded = 0, refused = 0; int most = 0;
  for (int round = atoi(arg[2]); round--;) {
    Room w;
    w.volts_ = roll(2) ? 11.8f : -1; w.dice = dice; w.boards = 1 + roll(2);
    Brain *b = new Brain(w);
    b->begin();
    Text t(text, sizeof(text));
    auto say = [&](const std::string &s) { note(s); t.clear(); b->hear(s.c_str(), t, roll(2)); said++; if (roll(30) == 0 || *text != '{') printf("%s\n", text); MUST(!t.full && t.n < 3300, "an answer of %d letters", t.n); };
    auto load = [&](const std::string &f) {
      note("a file of " + std::to_string(f.size()));
      for (int at = 0; at < (int)f.size(); at += PART) { t.clear(); b->take(f.data() + at, std::min(PART, (int)f.size() - at), at, f.size(), t); if (!strstr(text, "\"ok\":true")) { refused++; return; } }
      loaded++;
    };
    const std::string &mine = robots[roll(robots.size())];
    load(roll(4) ? mine : damaged(mine));
    float before[PLUGS] = {};
    State was = b->state; int cut = 0;                              // the wire was off a moment ago, and one move of the servos got lost
    uint32_t drove = 0, air = 0;
    int out = 0;                                                    // steps without a battery
    if (roll(2)) {                                                 // the short way, or it would hardly ever walk. Every third robot is not whole: some of its joints are not built yet
      int only = roll(3) ? 99 : 1 + (int)roll(5);
      say("{\"do\":\"find\"}");
      for (int k = 0; k < 99 && b->state == FINDING; k++) { b->step(); w.pass(); say("{\"do\":\"moved\",\"joint\":" + std::to_string(k) + ",\"way\":" + (roll(2) ? "1" : "-1") + "}"); if (k + 1 == only) say("{\"do\":\"enough\"}"); if (k >= b->robot.n) say("{\"do\":\"nothing\"}"); }
      say("{\"do\":\"zero\"}"); for (int k = 0; k < 400; k++) { b->step(); w.pass(); }
      say("{\"do\":\"done\"}"); say("{\"do\":\"stand\"}"); if (b->partly()) say(roll(2) ? "{\"do\":\"step\"}" : "{\"do\":\"hold\"}"); for (int k = 0; k < 900 && b->state == GETTING_UP; k++) { b->step(); w.pass(); }
      was = b->state;
    }
    for (int k = 0; k < PLUGS; k++) before[k] = b->servos.kind == SERVO_BOARD ? w.us(k) : 0;
    for (int turn = 0; turn < 250; turn++) {
      int e = roll(400);
      if (e == 0) { note("dip"); w.dip(); } else if (e == 1) { note("loose"); w.swallows = !w.swallows; } else if (e == 2 || (w.volts_ == 0 && roll(12) == 0)) { w.volts_ = e == 2 && roll(3) == 0 ? 0 : roll(2) ? 9.f : 11.8f; note("volts " + std::to_string(w.volts_)); } else if (e == 3) { note("another file"); load(roll(2) ? robots[roll(robots.size())] : damaged(robots[roll(robots.size())])); }
      else if (e < 20 && e > 4) { note("one gets lost"); w.drops = 1; cut = std::max(cut, 30); }
      else if (e == 4) { note("restart"); delete b; b = new Brain(w); b->begin(); was = NEW; }
      std::string s = message(*b);
      say(s);
      if (strstr(text, "\"ok\":true") || !strcmp(text, "ok")) drove = w.clock_;
      for (int k = roll(3) ? roll(30) : (b->state == HOLDING || b->state == STEPPING) && !roll(12) ? 95000 : roll(700); k-- >= 0;) {      // now and then so long that it lets go by itself
        b->step(); steps++;
        const char *in = STATES[b->state];
        bool loose = b->state == NEW || b->state == SETUP || b->state == READY || b->state == STOPPED || b->state == LOW_BATTERY;
        int on = 0;
        for (int p = 0; p < PLUGS && b->servos.kind == SERVO_BOARD; p++) {
          float us = w.us(p);
          on += us > 0;
          int j = b->whose(p);
          MUST(us == 0 || (us > 495 && us < 2505) || (us > 295 && us < 3005 && b->state != MIDDLE && b->robot.joint[std::max(0, j)].most - b->robot.joint[std::max(0, j)].least != 2000), "%s: plug %d gets %.0f us", in, p, us);      // a file may name other ends
          if (b->state == ZERO || b->state == GETTING_UP || b->state == STANDING || b->state == WALKING || b->state == RESTING || b->state == HOLDING || b->state == STEPPING) MUST(us == 0 || j >= 0 || cut || w.swallows, "%s: plug %d is on, and nothing hangs there", in, p);
          if (b->state == TRYING) MUST(us == 0 || j < 0 || cut || w.swallows, "one servo is tried, and it is joint %d", j);
          if (b->state == HOLDING && was == HOLDING && b->there && b->walk.still() && us > 0 && before[p] > 0 && !cut) MUST(fabsf(us - before[p]) < 5 || b->now - b->since < 600, "it holds still, and plug %d goes from %.0f to %.0f us", p, before[p], us);
          if (b->state == was && us > 0 && before[p] > 0 && (b->state == ZERO || b->state == GETTING_UP) && !cut && j >= 0) MUST(fabsf(us - before[p]) < .83f * b->per(j) + 6, "%s: plug %d goes from %.0f to %.0f us in 20 ms", in, p, before[p], us);
          before[p] = us;
        }
        if (!cut && !w.swallows) {                                 // half a second after a word got lost, two after the wire is back: everything is as it should be
          MUST(!loose || !on, "%s, and %d servos are on; %s", in, on, KINDS[b->servos.kind]);
          MUST((b->state != FINDING && b->state != TRYING) || on <= 1, "%s, and %d servos are on", in, on);
          MUST(w.volts_ != 0 || out < 25 || !on, "%s: the battery is out, and %d servos would jump when it comes back", in, on);
        }
        for (int j = 0; j < b->robot.n; j++) for (int i = 0; i < j; i++) MUST(b->cal.plug[j] < 0 || b->cal.plug[j] != b->cal.plug[i], "%d and %d share plug %d", i, j, b->cal.plug[j]);
        if (b->state == GETTING_UP || b->state == STANDING || b->state == WALKING || b->state == RESTING) { stood++; MUST(!b->unknown(), "%s, and %d of its joints are not there", in, b->unknown()); }
        if (b->state == HOLDING || b->state == STEPPING) {         // only what is not whole, and it ends by itself
          aired++; if (was != b->state || strstr(text, "\"ok\":true")) air = was != b->state ? w.clock_ : std::max(air, drove);
          MUST(b->partly() && b->looked(), "%s, and it is whole, or has no zero", in);
          MUST(w.clock_ - air < (b->state == HOLDING ? 1812000u : 192000u), "%s for %u s", in, (w.clock_ - air) / 1000);
        }
        if (b->state == TRYING) tried++;
        if (b->state == WALKING) { walked++; MUST(w.clock_ - drove < (b->stream || !b->walk.want[3] ? 1600u : 60100u) || !b->walk.want[3], "nobody has said anything for %u ms, and it walks", w.clock_ - drove); }
        out = w.volts_ == 0 && b->batteryPin() == 34 ? out + 1 : 0;
        was = b->state; cut = w.swallows ? 130 : w.drops ? std::max(cut, 30) : cut ? cut - 1 : 0;
        w.pass();
      }
    }
    most = std::max(most, w.writes);
    delete b;
  }
  fprintf(stderr, "%ld messages, %ld steps, %ld of them on its feet, %ld walking, %ld a part in the air, %ld one servo alone; %ld files taken, %ld refused; at most %d writes in 250 messages\n", said, steps, stood, walked, aired, tried, loaded, refused, most);
}
