#include "brain.h"

static const float DT = .02f, SLOW = 40.1f;                 // s; degrees a second: no servo turns faster while it stands up or lies down
static const int PAUSE = 10, SENSOR = 0x68;                 // steps between two servos that are switched on: all at once would pull the supply down. The motion sensor, an MPU6050
static const uint32_t PATIENCE = 1000;                      // ms without a message until a walk ends
static const float TRIM_MOST = 30;                          // degrees
static const uint32_t HELD = 1800000, WALKED = 180000, SLOWLY = 8000, FASTER = 4000;      // ms: how long the part of a robot that is not whole holds still, and how long it walks in the air; first slowly, then faster and faster

static const char LOOSE[] = "A wire of the servo board is loose. The legs may still push: pull the battery plug first.";

static float clip(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }
static int whole(float v, int otherwise = -1) { return v > -1e6f && v < 1e6f ? (int)v : otherwise; }     // also of what is no number
static float ease(float s) { return s * s * (3 - 2 * s); }
static uint32_t crcOf(uint32_t c, const char *p, int n) {   // CRC-32, as zlib has it
  c = ~c;
  while (n--) { c ^= (uint8_t)*p++; for (int k = 0; k < 8; k++) c = c >> 1 ^ (0xEDB88320u & -(c & 1)); }
  return ~c;
}
static void copy(char *to, const char *from, int size) { snprintf(to, size, "%s", from); }

// ---------------------------------------------------------------- what it says

void Brain::because(const char *code, const char *form, ...) {
  copy(whyCode, code, sizeof(whyCode));
  *why = 0;
  if (form) { va_list a; va_start(a, form); vsnprintf(why, sizeof(why), form, a); va_end(a); }
  changed++;
}

bool Brain::no(const char *code, const char *form, ...) {
  char text[240];
  va_list a; va_start(a, form); vsnprintf(text, sizeof(text), form, a); va_end(a);
  out->clear();
  out->add("{\"re\":"); out->number(ask.id, 0);
  out->add(",\"ok\":false,\"code\":\"%s\",\"say\":", code); out->quoted(text); out->add("}");
  said = true;
  return false;
}

void Brain::yes(const char *more, ...) {                    // more: further keys, each with a comma before it
  out->clear();
  out->add("{\"re\":"); out->number(ask.id, 0); out->add(",\"ok\":true");
  if (more) { char text[320]; va_list a; va_start(a, more); vsnprintf(text, sizeof(text), more, a); va_end(a); out->add("%s", text); }
  out->add("}");
  said = true;
}

bool Brain::noServos() {
  if (pushes) return no("no_servo_board", "%s Then check all four: 3.3 V, ground, SDA and SCL.", LOOSE);
  if (robot.bus || set.kind == BUS) return no("no_bus_servo", "No servo answers. Are they switched on, and is the adapter wired to the board?");
  if (halved()) return no("no_servo_board", "Only one of the two servo boards answers. Check the four small wires between them.");
  return no("no_servo_board", "I cannot find the servo board. Check its four small wires: 3.3 V, ground, SDA and SCL.");
}

bool Brain::noBattery() {
  if (isnan(volts)) return no("battery_low", "The battery is empty. Charge it.");
  return no("battery_low", "The battery is empty: %.1f volts, and it needs %.1f. Charge it.", volts, low);
}

int Brain::batteryPin() {
  int pin = set.batteryPin == -2 ? hw.batteryPin() : set.batteryPin;
  return servos.kind == PINS && servos.plugOf(pin) >= 0 ? -1 : pin;
}

bool Brain::batteryOut() {                   // its wire is there, and next to nothing comes in: the board hangs on USB. Under half a volt at the pin is less than a tenth of any battery
  int pin = batteryPin();
  float raw = pin < 0 ? -1 : hw.volts(pin);
  return raw >= 0 && raw < .5f;
}

bool Brain::noPower() {                      // servos that get a pulse now would all jump at once when the battery comes, with a hand still at its plug
  if (!batteryOut()) return false;
  no("battery_out", "The battery is out. Plug it in, then hands away.");
  return true;
}

void Brain::go(State s) { if (state != s) { state = s; changed++; } }

int Brain::unknown() { int k = 0; for (int j = 0; j < robot.n; j++) k += cal.plug[j] < 0; return k; }
int Brain::whose(int name) { for (int j = 0; j < robot.n; j++) if (cal.plug[j] == name) return j; return -1; }
bool Brain::partly() { int k = unknown(); return cal.enough && k > 0 && k < robot.n; }          // some joints are there, and somebody has said that the others are not built yet. Such a robot never stands up
bool Brain::looked() { for (int j = 0; j < robot.n; j++) if (built(j) && !cal.set[j]) return false; return true; }             // whatever is there has its zero
bool Brain::open(int j) { return built(j) && (!cal.set[j] || looked()); }                      // whose zero is looked at: those that have none yet. If all have one: all
State Brain::idle(State s) { return !robot.n ? NEW : *need() ? SETUP : s; }                     // where it goes when it has let go

bool Brain::halved() {                       // the setup knows plugs on a second servo board, and it does not answer. Which one is missing nobody can say, so nothing may move
  if (servos.kind == SERVO_BOARD) for (int j = 0; j < robot.n; j++) if (cal.plug[j] >= servos.count) return true;
  return false;
}

const char *Brain::need() {
  return !robot.n ? "robot" : servos.kind == NOTHING || halved() ? "board" : unknown() && !partly() ? "wires" : !looked() ? "zero" : "";
}

void Brain::names(char *to, int size, bool wired) {
  int k = 0, n = 0;
  *to = 0;
  for (int j = 0; j < robot.n; j++) {
    if ((cal.plug[j] >= 0) != wired) continue;
    if (++k > 4) continue;
    n += snprintf(to + n, size - n, "%s%s", k > 1 ? ", " : "", robot.joint[j].says);
    if (n >= size) return;
  }
  if (k > 4) snprintf(to + n, size - n, " and %d more", k - 4);
}

bool Brain::notWhole() {
  char who[240];
  names(who, sizeof(who), false);
  return no("not_whole", "It is not whole yet, so it does not stand up. Still missing: %s.", who);
}

void Brain::tell(Text &o) {
  static const char *const LEVEL[] = {"", "ok", "warn", "low", "out"};
  const char *n = need();
  o.add("{\"event\":\"state\",\"n\":%u,\"state\":\"%s\",\"need\":\"%s\",\"robot\":", (unsigned)changed, STATES[state], n);
  o.quoted(robot.n ? robot.name : "");
  o.add(",\"file\":%u,\"servos\":\"%s\",\"stops\":%u,\"volts\":", (unsigned)(robot.n ? robot.mark : 0), KINDS[servos.kind], stops);
  o.number(volts, 1);
  o.add(",\"battery\":\"%s\",\"why\":{\"code\":\"%s\",\"say\":", LEVEL[out_ ? 4 : isnan(volts) ? 0 : state == LOW_BATTERY ? 3 : warned ? 2 : 1], whyCode);
  o.quoted(why);
  o.add("}");
  if (robot.n) {
    o.add(",\"can\":{\"back\":"); o.number(robot.back); o.add(",\"side\":"); o.number(robot.side); o.add(",\"turn\":"); o.number(robot.turn);
    o.add(",\"speed\":%s,\"lie\":%s}", robot.blocks > 1 ? "true" : "false", robot.lies ? "true" : "false");
  }
  if (partly()) {
    o.add(",\"built\":[");
    for (int j = 0, k = 0; j < robot.n; j++) if (built(j)) o.add("%s%d", k++ ? "," : "", j);
    o.add("]");
  }
  if (state == HOLDING || state == STEPPING) {
    uint32_t t = there ? (now - since) / 1000 : 0;
    o.add(",\"air\":{\"there\":%s,\"for\":%u,\"left\":%u}", there ? "true" : "false", (unsigned)t, (unsigned)((state == HOLDING ? HELD : WALKED) / 1000 - t));
  }
  if (state == TRYING) o.add(",\"try\":{\"plug\":%d,\"deg\":%d}", plug < 0 ? -1 : servos.name[plug], look);
  if (state == WALKING || state == STANDING) {
    o.add(",\"stick\":["); o.number(walk.want[0]); o.add(","); o.number(walk.want[1]); o.add(","); o.number(walk.want[2]); o.add("]");
  }
  if (state == FINDING) {
    const char *asks = two ? "two" : missing ? "missing" : asleep ? "again" : "moved";
    o.add(",\"find\":{\"asks\":\"%s\",\"plug\":", asks); o.number(plug < 0 ? NAN : servos.name[plug], 0);
    o.add(",\"done\":%d,\"of\":%d,\"turn\":", robot.n - unknown(), robot.n); o.number(look, 1);
    o.add(",\"left\":[");
    for (int j = 0, k = 0; j < robot.n; j++) if (cal.plug[j] < 0) o.add("%s%d", k++ ? "," : "", j);
    o.add("]");
    if (two || missing) {
      char text[360], who[240];
      if (two) snprintf(text, sizeof(text), "Two servos hang on plug %d. Give one of them a plug of its own, then tap Again.", servos.name[plug]);
      else if (unknown() == robot.n) snprintf(text, sizeof(text), "Nothing moved at all. Is the battery on, and is it wired to the servos? Then tap Again.");
      else { names(who, sizeof(who), false); snprintf(text, sizeof(text), "This did not move: %s. Push its plug in all the way, the brown or black wire at ground, then tap Again.", who); }
      o.add(",\"say\":"); o.quoted(text);
    }
    o.add("}");
  }
  if (state == ZERO) {
    o.add(",\"zero\":{\"there\":%s,\"show\":", there ? "true" : "false"); o.number(show < 0 ? NAN : show, 0);
    o.add(",\"deg\":"); o.number(show < 0 ? 0 : shown[show], 1);
    o.add(",\"asks\":[");
    for (int j = 0, k = 0; j < robot.n; j++) if (open(j)) o.add("%s%d", k++ ? "," : "", j);
    o.add("],\"trim\":[");
    for (int j = 0; j < robot.n; j++) { o.add("%s", j ? "," : ""); o.number(cal.trim[j], 1); }
    o.add("],\"tooth\":[");
    for (int j = 0, k = 0; j < robot.n; j++) if (built(j) && fabsf(cal.trim[j]) > 180.f / robot.teeth + .4f) o.add("%s%d", k++ ? "," : "", j);
    o.add("],\"short\":[");
    for (int j = 0, k = 0; j < robot.n; j++) if (built(j) && shortOf(j)) o.add("%s%d", k++ ? "," : "", j);
    o.add("]}");
  }
  o.add("}");
}

void Brain::pose(Text &o) {
  bool any = (state >= GETTING_UP && state <= RESTING) || state == ZERO || state == HOLDING || state == STEPPING;
  o.add("{\"event\":\"pose\",\"deg\":[");
  for (int j = 0; j < robot.n; j++) { o.add("%s", j ? "," : ""); o.number(any && j < on && built(j) ? was[j] : NAN, 1); }
  o.add("]");
  if (state == FINDING || state == TRYING) { o.add(",\"swing\":"); o.number(swing(), 1); }
  o.add("}");
}

void Brain::setup(Text &o) {
  o.add("{\"body\":\"%s\",\"servos\":\"%s\",\"looked\":%s,\"enough\":%s,\"plug\":[", robot.body, KINDS[servos.kind], looked() ? "true" : "false", partly() ? "true" : "false");
  for (int j = 0; j < robot.n; j++) o.add("%s%d", j ? "," : "", cal.plug[j]);
  o.add("],\"way\":[");
  for (int j = 0; j < robot.n; j++) o.add("%s%d", j ? "," : "", cal.way[j]);
  o.add("],\"trim\":[");
  for (int j = 0; j < robot.n; j++) { o.add("%s", j ? "," : ""); o.number(cal.trim[j], 1); }
  o.add("],\"travel\":[");
  for (int j = 0; j < robot.n; j++) o.add("%s%d", j ? "," : "", cal.travel[j]);
  o.add("],\"set\":[");
  for (int j = 0; j < robot.n; j++) o.add("%s%d", j ? "," : "", cal.set[j]);
  o.add("]}");
}

// ---------------------------------------------------------------- what it remembers

namespace {
struct Pages {                               // reads a file for Json, and sums it up on the way
  Hardware *hw; const char *file; int at; uint32_t crc;
  static int more(void *me, char *to, int n) {
    Pages *p = (Pages *)me;
    int k = p->hw->read(p->file, p->at, to, n);
    if (k > 0) { p->crc = crcOf(p->crc, to, k); p->at += k; }
    return k;
  }
};
}

bool Brain::parse(const char *file, Robot &r, const char *&wrong) {
  Pages pages = {&hw, file, 0, 0};
  Json j(Pages::more, &pages);
  memset(&r, 0, sizeof(r));
  r.teeth = 25; r.divider = 4; r.freq = NAN; r.restAfter = 180;
  int form = 0, waves = 0, feel = 0;
  bool fine = true, plugs = true;
  wrong = "it is no robot file";
  if (!j.open('{')) return false;
  while (j.key()) {
    if (j.is("itwalks")) form = whole(j.number(0), 0);
    else if (j.is("name")) j.text(r.name, sizeof(r.name));
    else if (j.is("body")) j.text(r.body, sizeof(r.body));
    else if (j.is("sensor")) r.feels = j.number(0) > 0;
    else if (j.is("lies")) r.lies = j.number(0) > 0;
    else if (j.is("rest_after")) r.restAfter = whole(clip(j.number(180), 0, 3600), 180);
    else if (j.is("servo")) {
      char bus[12] = "";
      j.open('{');
      while (j.key()) {
        if (j.is("name")) j.text(r.servo, sizeof(r.servo));
        else if (j.is("bus")) j.text(bus, sizeof(bus));
        else if (j.is("board")) j.text(r.board, sizeof(r.board));
        else if (j.is("teeth")) r.teeth = whole(j.number(25), 25);
        else j.skip();
      }
      r.bus = !strcmp(bus, "feetech");
      if (!r.bus && *bus && strcmp(bus, "pwm")) { wrong = "it is for servos that this program cannot speak to"; return false; }
    } else if (j.is("battery")) {
      j.open('{');
      while (j.key()) {
        if (j.is("low")) r.low = j.number(0);
        else if (j.is("guess")) r.guess = j.number(0) > 0;
        else if (j.is("full")) r.full = j.number(0);
        else if (j.is("divider")) r.divider = j.number(4);
        else j.skip();
      }
    } else if (j.is("joints")) {
      j.open('[');
      while (j.item()) {
        if (r.n >= MOST) { wrong = "it has more than 32 joints"; return false; }
        Joint &a = r.joint[r.n];
        a.zero = a.stand = a.low = a.high = a.rest = NAN; a.ratio = 1; a.middle = r.bus ? 180 : 1500; a.least = r.bus ? 0 : 500; a.most = r.bus ? 360 : 2500; a.travel = r.bus ? 360 : 180;
        r.plug[r.n] = -1; r.way[r.n] = 1;
        bool told = false;
        j.open('{');
        while (j.key()) {
          if (j.is("name")) j.text(a.name, sizeof(a.name));
          else if (j.is("says")) j.text(a.says, sizeof(a.says));
          else if (j.is("zero")) a.zero = j.number();
          else if (j.is("stand")) a.stand = j.number();
          else if (j.is("rest")) a.rest = j.number();
          else if (j.is("low")) a.low = j.number();
          else if (j.is("high")) a.high = j.number();
          else if (j.is("ratio")) a.ratio = j.number(1);
          else if (j.is("middle")) a.middle = j.number(a.middle);
          else if (j.is("least")) a.least = j.number(a.least);
          else if (j.is("most")) a.most = j.number(a.most);
          else if (j.is("travel")) a.travel = j.number(a.travel);
          else if (j.is("plug")) r.plug[r.n] = (int8_t)clip(j.number(-1), -1, 127);
          else if (j.is("way")) { r.way[r.n] = j.number(1) < 0 ? -1 : 1; told = true; }
          else if (j.is("trim")) r.trim[r.n] = clip(j.number(0), -TRIM_MOST, TRIM_MOST);
          else j.skip();
        }
        if (isnan(a.rest)) a.rest = a.stand;
        if (!*a.says) copy(a.says, a.name, sizeof(a.says));
        fine &= *a.name && a.low <= a.high && a.stand >= a.low - .1f && a.stand <= a.high + .1f && a.rest >= a.low - .1f && a.rest <= a.high + .1f && !isnan(a.zero)
                 && a.ratio > 0 && a.most > a.least && a.travel > 0 && a.middle >= a.least && a.middle <= a.most && a.least >= (r.bus ? 0 : 300) && a.most <= (r.bus ? 360 : 3000);      // beyond that no servo understands a pulse
        plugs &= told && r.plug[r.n] >= 0;
        r.n++;
      }
    } else if (j.is("walk")) {
      j.open('{');
      while (j.key()) {
        if (j.is("freq")) r.freq = j.number();
        else if (j.is("back")) r.back = clip(j.number(0), 0, 1);
        else if (j.is("side")) r.side = clip(j.number(0), 0, 1);
        else if (j.is("turn")) r.turn = clip(j.number(0), 0, 1);
        else if (j.is("front")) r.yaw = j.number(0);
        else if (j.is("waves")) {
          j.open('[');
          while (j.item()) {
            int row = 0;
            j.open('[');
            while (j.item()) {
              int k = 0;
              j.open('[');
              for (; j.item(); k++) { float v = j.number(); if (r.blocks < 4 && row < 5 && k < MOST) r.wave[r.blocks][row][k] = v; fine &= isfinite(v); }
              waves += k; row++;
            }
            fine &= row == 5;
            r.blocks++;
          }
        } else if (j.is("feel")) {
          j.open('[');
          for (int i = 0; j.item(); i++) { j.open('['); for (int k = 0; j.item(); k++, feel++) { float v = j.number(0); if (i < MOST && k < 6) r.gain[i][k] = v; } }
        } else j.skip();
      }
    } else j.skip();
  }
  if (!j.over() || !form) return false;
  if (form > PROTOCOL) { wrong = "it is newer than the program on this board: flash the board again"; return false; }
  wrong = "something in it is missing";
  if (!r.n || !fine || !(r.freq > 0 && r.freq < 20) || (r.blocks != 1 && r.blocks != 4) || waves != 5 * r.n * r.blocks || (feel && feel != 6 * r.n) || r.teeth < 8 || r.teeth > 60) return false;
  if (r.blocks == 1) r.back = r.side = r.turn = 0;
  r.known = plugs;
  r.mark = pages.crc;
  if (!*r.name) copy(r.name, "robot", sizeof(r.name));
  return true;
}

bool Brain::loadRobot() {
  const char *wrong;
  if (hw.read("robot.json", 0, part, 1) < 0) return false;
  if (!parse("robot.json", next, wrong)) { because("bad_file", "The robot file on this board is damaged. Load it again."); return false; }
  robot = next;
  return true;
}

void Brain::loadSetup() {                    // of this body. A new walk for the same body keeps it
  for (int j = 0; j < MOST; j++) { cal.plug[j] = robot.known ? robot.plug[j] : -1; cal.way[j] = robot.way[j] < 0 ? -1 : 1; cal.trim[j] = robot.trim[j]; cal.travel[j] = 0; cal.set[j] = robot.known; }
  cal.enough = false;
  Pages pages = {&hw, "setup.json", 0, 0};
  Json j(Pages::more, &pages);
  Setup s = cal;
  char body[12] = "", kind[12] = "";
  if (hw.read("setup.json", 0, part, 1) < 0 || !j.open('{')) return;
  while (j.key()) {
    int i = 0;
    if (j.is("body")) j.text(body, sizeof(body));
    else if (j.is("servos")) j.text(kind, sizeof(kind));
    else if (j.is("looked")) { bool all = j.number(0) > 0; for (bool &x : s.set) x = all; }                       // that is all an older program wrote; now `set` comes after it
    else if (j.is("enough")) s.enough = j.number(0) > 0;
    else if (j.is("set")) { j.open('['); for (; j.item(); i++) { float v = j.number(0); if (i < MOST) s.set[i] = v > 0; } }
    else if (j.is("plug")) { j.open('['); for (; j.item(); i++) { float v = j.number(-1); if (i < MOST) s.plug[i] = (int8_t)clip(v, -1, 127); } }
    else if (j.is("way")) { j.open('['); for (; j.item(); i++) { float v = j.number(1); if (i < MOST) s.way[i] = v < 0 ? -1 : 1; } }
    else if (j.is("trim")) { j.open('['); for (; j.item(); i++) { float v = j.number(0); if (i < MOST) s.trim[i] = clip(v, -TRIM_MOST, TRIM_MOST); } }
    else if (j.is("travel")) { j.open('['); for (; j.item(); i++) { float v = j.number(0); if (i < MOST) s.travel[i] = (int16_t)clip(v, 0, 400); } }
    else j.skip();
  }
  if (j.bad || strcmp(body, robot.body)) return;
  if (*kind && servos.kind && strcmp(kind, KINDS[servos.kind])) { for (int8_t &p : s.plug) p = -1; s.enough = false; }          // it hangs on something else now
  cal = s;
}

bool Brain::same(const char *file, const Text &t) {          // it says that already: writing wears the memory out
  char p[64];
  for (int at = 0;;) {
    int k = hw.read(file, at, p, sizeof(p));
    if (k <= 0) return !k && at == t.n;
    if (at + k > t.n || memcmp(p, t.all + at, k)) return false;
    at += k;
  }
}

void Brain::saveSetup() {
  static char text[900];
  Text t(text, sizeof(text));
  saveAt = 0;
  setup(t);
  if (same("setup.json", t)) return;
  if (!hw.write("new-setup.json", 0, text, t.n) || !hw.rename("new-setup.json", "setup.json")) because("storage", "The board could not save this. Switch it off and on, then try again.");
}

void Brain::loadSettings() {
  memset(&set, 0, sizeof(set));
  set.data = set.clock = set.restAfter = -1; set.batteryPin = -2;
  Pages pages = {&hw, "board.json", 0, 0};
  Json j(Pages::more, &pages);
  if (hw.read("board.json", 0, part, 1) >= 0 && j.open('{'))
    while (j.key()) {
      char kind[12] = "";
      if (j.is("wifi")) j.text(set.wifi, sizeof(set.wifi));
      else if (j.is("password")) j.text(set.password, sizeof(set.password));
      else if (j.is("home")) j.text(set.home, sizeof(set.home));
      else if (j.is("home_password")) j.text(set.homePassword, sizeof(set.homePassword));
      else if (j.is("servos")) { j.text(kind, sizeof(kind)); for (int k = 0; k < 4; k++) if (!strcmp(kind, KINDS[k])) set.kind = (Kind)k; }
      else if (j.is("data")) set.data = whole(j.number(-1), -1);
      else if (j.is("clock")) set.clock = whole(j.number(-1), -1);
      else if (j.is("battery_pin")) set.batteryPin = whole(j.number(-2), -2);
      else if (j.is("battery_low")) set.batteryLow = j.number(0);
      else if (j.is("battery_divider")) set.batteryDivider = j.number(0);
      else if (j.is("wake")) set.wake = j.number(0) > 0;
      else if (j.is("rest_after")) set.restAfter = whole(clip(j.number(-1), -1, 3600));
      else j.skip();
    }
  if (*set.wifi && strlen(set.password) >= 8) return;
  const char *abc = "abcdefghjkmnpqrstuvwxyz23456789";      // the first start of this board: a name and a password of its own, without letters that look alike
  if (!*set.wifi) { strcpy(set.wifi, "itwalks-"); for (int i = 8; i < 12; i++) set.wifi[i] = abc[hw.random() % 31]; }
  if (strlen(set.password) < 8) for (int i = 0; i < 10; i++) set.password[i] = i == 9 ? 0 : i == 4 ? '-' : abc[hw.random() % 31];
  saveSettings();
}

void Brain::saveSettings() {
  static char text[700];
  Text t(text, sizeof(text));
  t.add("{\"wifi\":"); t.quoted(set.wifi); t.add(",\"password\":"); t.quoted(set.password);
  t.add(",\"home\":"); t.quoted(set.home); t.add(",\"home_password\":"); t.quoted(set.homePassword);
  t.add(",\"servos\":\"%s\",\"data\":%d,\"clock\":%d,\"battery_pin\":%d,\"battery_low\":", KINDS[set.kind], set.data, set.clock, set.batteryPin); t.number(set.batteryLow);
  t.add(",\"battery_divider\":"); t.number(set.batteryDivider, 4);
  t.add(",\"wake\":%s,\"rest_after\":%d}", set.wake ? "true" : "false", set.restAfter);
  if (same("board.json", t)) return;
  if (!hw.write("new-board.json", 0, text, t.n) || !hw.rename("new-board.json", "board.json")) because("storage", "The board could not save this. Switch it off and on, then try again.");
}

// ---------------------------------------------------------------- the servos

float Brain::per(int j) { const Joint &a = robot.joint[j]; return (a.most - a.least) / (cal.travel[j] ? cal.travel[j] : a.travel); }

float Brain::unit(int j, float deg) {        // what the servo of joint j gets when the joint stands at deg
  const Joint &a = robot.joint[j];
  return clip(a.middle + per(j) * cal.way[j] * ((deg - a.zero) * a.ratio + cal.trim[j]), fmaxf(a.least, 1e-3f), a.most);
}

void Brain::send(const float *deg, int count) {      // the first `count` joints; the others stay loose
  for (int j = 0; j < count; j++) {
    int k = servos.plugOf(cal.plug[j]);
    float u = unit(j, deg[j]), had = k < 0 ? 0 : servos.value[k], most = 1.02f * SLOW * DT * per(j);
    if (had > 0 && (state == ZERO || state == GETTING_UP)) u = had + clip(u - had, -most, most);          // a trim, a tooth, the other way round: whatever somebody taps, a leg between fingers turns slowly
    if (k >= 0) servos.value[k] = u;
    was[j] = deg[j];
  }
  lostFor = servos.send() ? 0 : lostFor + 1;
  if (lostFor >= 10) lostBoard(STOPPED);
}

void Brain::lostBoard(State s) {             // it hears nothing, so it goes on with the pulses that it had: the legs push until somebody takes their power away, or the wire is back
  letGo();
  servos.kind = NOTHING;
  pushes = true;
  because("servo_board_lost", "%s", LOOSE);
  go(s);
}

bool Brain::shortOf(int j) {                 // its horn sits a tooth off, and so the servo comes to its end before the joint has done all that it has to
  if (fabsf(cal.trim[j]) <= 180.f / robot.teeth + .4f) return false;
  const Joint &a = robot.joint[j];
  const float add[] = {1, 1 + robot.back, robot.side, robot.turn};      // the most that the stick makes of each part of the walk
  float up = 0, down = 0;
  for (int b = 0; b < robot.blocks; b++) {
    float mean = robot.wave[b][0][j], sway = 0;
    for (int h = 1; h < 5; h += 2) sway += sqrtf(robot.wave[b][h][j] * robot.wave[b][h][j] + robot.wave[b][h + 1][j] * robot.wave[b][h + 1][j]);
    up += add[b] * (b ? fabsf(mean) + sway : mean + sway); down += add[b] * (b ? -fabsf(mean) - sway : mean - sway);
  }
  float lo = fminf(fminf(a.stand, a.rest), clip(a.stand + down, a.low, a.high)), hi = fmaxf(fmaxf(a.stand, a.rest), clip(a.stand + up, a.low, a.high)), spare = 2 * per(j);
  const float ends[] = {lo, hi};
  for (float to : ends) {
    float u = a.middle + per(j) * cal.way[j] * ((to - a.zero) * a.ratio + cal.trim[j]);
    if (u < a.least + spare || u > a.most - spare) return true;
  }
  return false;
}

void Brain::unshow() { show = -1; for (float &d : shown) d = 0; }

void Brain::letGo() {
  servos.off();
  walk.reset(); unshow();
  on = wait = 0; lostFor = 0; stream = false; there = false; plug = -1; feeling = false;
}

bool Brain::ready(bool search) {             // is there something that moves servos?
  if (search && (servos.kind == NOTHING || halved())) {
    bool pins = !strcmp(robot.board, "pins");              // a servo board is taken all the same, if there is one
    servos.find(robot.bus ? BUS : set.kind ? set.kind : pins && robot.known ? PINS : SERVO_BOARD, pins && !set.kind, set.data, set.clock);
    if (servos.kind == PINS && robot.known)  // its file names the pins
      for (int j = 0; j < robot.n; j++) if (servos.plugOf(robot.plug[j]) < 0 && servos.count < PLUGS) servos.name[servos.count++] = robot.plug[j];
    if (servos.kind && pushes) { pushes = false; because("servo_board_lost", "A wire of the servo board was loose. It is back, and all servos are loose now. Push all four in once more."); }
    if (servos.kind) { if (saveAt) saveSetup(); if (robot.n) loadSetup(); changed++; if (state == READY && *need()) go(SETUP); else if (state == SETUP && !*need()) go(READY); }
  }
  return servos.kind != NOTHING && !halved();
}

void Brain::startServos(const float *pose, const float *to, State s, State after) {
  servos.wake();                             // a dip of the supply may have put it to sleep
  walk.reset(); unshow();
  on = wait = held = 0; there = false; feeling = false; still = tries = 0; then = after; lostFor = 0; over = 0;
  for (int j = 0; j < robot.n; j++) {
    const Joint &a = robot.joint[j];
    int k = servos.plugOf(cal.plug[j]);
    float at = k < 0 ? NAN : servos.where(k);                                                              // a bus servo says where it stands: it starts from there
    was[j] = isnan(at) ? pose[j] : a.zero + ((at - a.middle) / per(j) * cal.way[j] - cal.trim[j]) / a.ratio;
    goal[j] = to[j];
  }
  go(s);
}

void Brain::glide(const float *to) {         // from where they are, all together and slowly
  over = .06f; took = 0;
  for (int j = 0; j < robot.n; j++) { from[j] = was[j]; goal[j] = to[j]; over = fmaxf(over, fabsf(goal[j] - from[j]) * robot.joint[j].ratio); }
}

bool Brain::move() {
  float u[MOST], s;
  took += DT;
  s = fminf(took * SLOW / 1.5f / over, 1);
  for (int j = 0; j < robot.n; j++) u[j] = from[j] + (goal[j] - from[j]) * ease(s);
  send(u, robot.n);
  return s >= 1;
}

void Brain::rest(State after) { walk.halt(); stream = false; then = after; over = 0; held = 0; go(RESTING); }

void Brain::stop() {                         // stand still. Whatever is not standing or walking lets go
  stops++; blocked = true; stream = false;
  walk.halt();
  changed++;
  if (state == WALKING || state == STANDING || state == NEW || state == SETUP || state == READY || state == STOPPED || state == LOW_BATTERY) return;
  leaveFind();
  letGo();
  go(idle(STOPPED));
  because("stop", "Stopped. All servos are loose.");
}

// ---------------------------------------------------------------- which servo is where

void Brain::leaveFind() { if (state == FINDING && !lasts && !saveAt) loadSetup(); }           // nothing was tapped: it still knows what it knew before

void Brain::nextPlug() {
  servos.off();
  two = asleep = false;
  int n = servos.count, k = 1;
  if (unknown()) {
    for (; k <= n; k++) { int p = (plug + k + n) % n; if (whose(servos.name[p]) < 0 && !none[p]) { plug = p; break; } }
    missing = k > n;
    if (missing) plug = -1;
    since = now; middleAt = NAN;
    changed++;
    return;
  }
  letGo();
  cal.enough = false;                        // it is whole now
  because("wires_found", "Every servo is found.");
  go(*need() ? SETUP : READY);
}

float Brain::swing() {                       // always the same way out, a moment there, and back. The long pause is in the middle
  uint32_t t = now - since;
  if (plug < 0 || two || asleep || t < 700) return 0;
  uint32_t out_ = 500, stay = 400, all = 2600;
  if (state == TRYING) { out_ = stay = 1000; all = 4000; }                             // further, and slower: a bottle may hang on it
  t = (t - 700) % all;
  return look * (t < out_ ? ease((float)t / out_) : t < out_ + stay ? 1 : t < 2 * out_ + stay ? ease((float)(2 * out_ + stay - t) / out_) : 0);
}

void Brain::stepFind() {
  if (plug < 0 || two || asleep) { if (steps % 25 == 5) servos.offAgain(); return; }
  if (state == TRYING) { if (now - since > 600000) { letGo(); go(idle(READY)); because("idle", "Nobody was there, so the servos are loose now."); return; } }
  else if (now - since > 60000) { asleep = true; servos.off(); changed++; return; }      // nobody looks: it need not push all day
  bool bus = servos.kind == BUS;
  float middle = bus ? 180 : 1500, least = bus ? 0 : 500, most = bus ? 360 : 2500, each = bus ? 1 : 2000 / 180.f;       // of any servo, when somebody only tries one: whether it is one of 180 degrees he wants to know. each: what a degree is
  if (state == FINDING) {
    int j = 0;
    while (j < robot.n - 1 && built(j)) j++;
    const Joint &a = robot.joint[j];
    middle = a.middle; least = a.least; most = a.most; each = per(j);
  }
  if (isnan(middleAt)) { float at = servos.where(plug); middleAt = isnan(at) ? middle : at; }
  middleAt += clip(middle - middleAt, -SLOW * DT * each, SLOW * DT * each);
  servos.value[plug] = clip(middleAt + each * swing(), fmaxf(least, 1e-3f), most);
  lostFor = servos.send() ? 0 : lostFor + 1;
  if (lostFor > 10) lostBoard(idle(SETUP));
}

// ---------------------------------------------------------------- a robot that is not whole: what is there of it, in the air

void Brain::stepPart() {                     // one leg on a table, most of the time. It holds as if it stood, or walks as if there were a floor
  if (!there) {
    if (over == 0) { float to[MOST]; for (int j = 0; j < robot.n; j++) to[j] = robot.joint[j].stand; glide(to); }
    if (move() && on) { there = true; since = now; changed++; }
    return;
  }
  uint32_t t = now - since;
  if (t >= (state == HOLDING ? HELD : WALKED)) {
    const char *why_ = state == HOLDING ? "It held still for 30 minutes, then it let go." : "It walked for 3 minutes, then it let go.";
    letGo(); go(idle(READY)); because("idle", "%s", why_);
    return;
  }
  float u[MOST];
  walk.pace = .25f + .75f * clip(((float)t - SLOWLY) / FASTER, 0, 1);
  walk.step(robot, 0, u);
  send(u, robot.n);
}

// ---------------------------------------------------------------- battery and motion sensor

void Brain::stepBattery() {                  // ten times a second
  int pin = batteryPin();
  float times = set.batteryDivider > 0 ? set.batteryDivider : robot.divider, v = NAN;
  outFor = batteryOut() ? outFor + 1 : 0;
  if (out_ != (outFor > 2)) {
    out_ = !out_; changed++;
    if (!out_ && !strcmp(whyCode, "battery_out")) because("");
  }
  if (out_ && !(state == NEW || state == SETUP || state == READY || state == STOPPED || state == LOW_BATTERY)) {      // or they would all jump when it comes back
    leaveFind(); letGo(); go(idle(STOPPED));
    because("battery_out", "The battery is out, so it let go. Plug it in, then hands away.");
  }
  if (isnan(volts)) low = set.batteryLow > 0 ? set.batteryLow : robot.low;
  if (pin >= 0 && low > 0) { float raw = hw.volts(pin); v = raw < 0 ? NAN : raw * times; }
  if (isnan(volts) && robot.guess && !(set.batteryLow > 0) && v > 5.5f) low = 3.3f * ceilf(v / 4.25f);      // so many lithium cells it must have
  if (!(v > .6f * low && v < 2.2f * low)) v = NAN;            // no wire there, or the battery is off and the board hangs on USB
  bool was_ = !isnan(volts);
  volts = isnan(v) ? NAN : was_ ? volts + .1f * (v - volts) : v;                  // a jerk of a servo is no empty battery
  if (was_ != !isnan(volts)) changed++;
  bool warn = volts < 1.04f * low;
  if (warn != warned) { warned = warn; changed++; }
  lowFor = volts < low ? lowFor + 1 : 0;
  if (state == LOW_BATTERY) { if (volts > 1.06f * low) { because(""); go(*need() ? SETUP : READY); } return; }
  if (lowFor <= 30 || state == RESTING) return;
  bool stands = state == STANDING || state == WALKING || state == GETTING_UP;
  because("battery_low", stands ? "The battery is empty, so it lies down. Charge it." : "The battery is empty. Charge it.");
  if (stands && on == robot.n) rest(LOW_BATTERY); else { letGo(); go(LOW_BATTERY); }
}

bool Brain::readSensor(float *a, float *g) {
  uint8_t b[14];
  if (hw.get(SENSOR, 0x3B, b, 14) != 14) return false;
  float v[7];
  for (int i = 0; i < 7; i++) v[i] = (int16_t)(b[2 * i] << 8 | b[2 * i + 1]);
  float c = cosf(robot.yaw / RAD), s = sinf(robot.yaw / RAD), x = v[0] / 16384, y = v[1] / 16384;
  a[0] = c * x - s * y; a[1] = s * x + c * y; a[2] = v[2] / 16384;                // as seen in the way it walks
  for (int i = 0; i < 3; i++) g[i] = v[4 + i] / 131 / RAD;
  return true;
}

bool Brain::stepSensor(float *lean) {        // false: it lets go. While nothing is switched on yet: it is still, so what the sensor shows is its error, and gravity says how it leans
  float a[3], g[3];
  if (!feeling) {
    if (!still) { const uint8_t on_[] = {0x6B, 0}; hw.put(SENSOR, on_, 2); for (int i = 0; i < 3; i++) sum[i] = 0; least = 99; most = -99; }
    if (still++ < 5) return true;            // it wakes up
    if (!readSensor(a, g)) {
      if (still < 15) return true;
      letGo(); because("no_sensor", "The motion sensor does not answer. Check its four wires."); go(STOPPED);
      return false;
    }
    for (int i = 0; i < 3; i++) { sum[i] += g[i]; least = fminf(least, g[i]); most = fmaxf(most, g[i]); }
    if (still < 55) return true;
    if (most - least > .3f && ++tries < 5) { still = 0; if (tries == 1) because("hold_still", "Hold it still for a second."); return true; }
    for (int i = 0; i < 3; i++) bias[i] = sum[i] / (still - 5);
    roll = atan2f(a[1], a[2]); pitch = atan2f(-a[0], sqrtf(a[1] * a[1] + a[2] * a[2])); heading = 0;
    feeling = true; down = deaf = 0;
    if (tries) because("");
    return true;
  }
  if (!readSensor(a, g)) {
    if (++deaf <= 10) { for (int i = 0; i < 6; i++) lean[i] = 0; return true; }
    letGo(); because("sensor_lost", "The motion sensor does not answer any more, so it let go. Check its four wires."); go(STOPPED);
    return false;
  }
  deaf = 0;
  float c = cosf(robot.yaw / RAD), s = sinf(robot.yaw / RAD);
  for (int i = 0; i < 3; i++) g[i] -= bias[i];
  float gx = c * g[0] - s * g[1], gy = s * g[0] + c * g[1];
  roll = .98f * (roll + gx * DT) + .02f * atan2f(a[1], a[2]);
  pitch = .98f * (pitch + gy * DT) + .02f * atan2f(-a[0], sqrtf(a[1] * a[1] + a[2] * a[2]));
  heading += g[2] * DT;
  float v[] = {roll, pitch, heading, gx / 10, gy / 10, g[2] / 10};
  memcpy(lean, v, sizeof(v));
  down = fabsf(roll) > .8f || fabsf(pitch) > .8f ? down + 1 : 0;
  if (down <= 10) return true;
  letGo(); because("fell", "It fell, so it let go. Put it on its feet and tap Stand."); go(STOPPED);
  return false;
}

// ---------------------------------------------------------------- 50 times a second

void Brain::begin() {
  now = hw.ms();
  walk.reset();
  loadSettings();
  if (loadRobot()) state = SETUP;
  ready(true);
  if (robot.n) { loadSetup(); state = *need() ? SETUP : READY; }
  const char *fell = hw.fell();
  if (!strcmp(fell, "brownout")) because("brownout", "The power dipped and the board started again. Charge the battery. If it happens again, the supply is too weak for these servos.");
  else if (*fell) because("crash", "The program on the board stumbled and started again. Please tell us what you did: github.com/abdumutalipabay0/itwalks/issues");
  changed++;
  heard = now;
  bool tried = hw.read("waking", 0, part, 1) >= 0;          // it stood up by itself, and the power went away before it stood
  if (tried) hw.remove("waking");
  if (!set.wake || state != READY || unknown() || *fell) return;
  if (tried) { because("brownout", "The power went away when it stood up by itself. Charge the battery. If it happens again, the supply is too weak for these servos."); return; }
  waking = hw.write("waking", 0, "1", 1);
  char nobody[256]; Text answer(nobody, sizeof(nobody)); hear("stand", answer, true);
}

void Brain::step() {
  now = hw.ms();
  steps++;
  if (saveAt && (int32_t)(now - saveAt) >= 0 && state != WALKING) saveSetup();
  if (steps % 5 == 0) stepBattery();
  if (waking && state != GETTING_UP) { waking = false; hw.remove("waking"); }

  bool loose = state == NEW || state == SETUP || state == READY || state == STOPPED || state == LOW_BATTERY;
  if (loose) {
    if (servos.kind != NOTHING && steps % (servos.kind == BUS ? 250 : 25) == 5) servos.offAgain();
    if (steps % (robot.bus ? 250 : 100) == 0) {
      if (servos.kind == NOTHING || halved()) { if (robot.n) ready(true); }                                   // somebody may be pushing the wires in just now
      else if (servos.kind == SERVO_BOARD && servos.health() == Servos::GONE) { servos.kind = NOTHING; if (state == READY) go(SETUP); changed++; }
    }
    return;
  }
  if (steps % 25 == 0) {
    if (servos.health() == Servos::RESTARTED) {
      letGo();
      because("power_dip", "The power dipped and the servo board started again, so it let go. Charge the battery. If it happens again, the supply is too weak for these servos.");
      go(*need() ? SETUP : STOPPED);
      return;
    }
    float v; int t;
    if (servos.kind == BUS && servos.volts(asked % servos.count, v, t)) {          // one servo after the other. A hot one is asked again
      if (t >= 70) hot++; else { hot = 0; asked++; }
      if (hot > 2 && (state == STANDING || state == WALKING)) { because("hot", "A servo is hot, so it lies down. Let it cool for ten minutes."); rest(READY); }
      if (hot > 2 && (state == HOLDING || state == STEPPING)) { letGo(); because("hot", "A servo is hot, so it let go. Let it cool for ten minutes."); go(STOPPED); return; }
    }
  }

  if (state == FINDING || state == TRYING) { stepFind(); return; }
  if (state == MIDDLE) {
    if (now - since > 600000) { letGo(); go(robot.n ? *need() ? SETUP : READY : NEW); return; }
    if (on < servos.count && ++wait >= PAUSE) { wait = 0; servos.value[on++] = robot.bus ? 180 : 1500; servos.send(); }
    else if (on == servos.count && steps % 25 == 0) servos.send();
    if (on == servos.count && !there) { there = true; changed++; }
    return;
  }

  float lean[6] = {0, 0, 0, 0, 0, 0};
  bool feels = robot.feels && state != ZERO && state != HOLDING && state != STEPPING;
  if (feels && !stepSensor(lean)) return;
  if (feels && !feeling) return;
  if (on < robot.n) {                        // one servo after the other
    if (++wait >= PAUSE) { wait = 0; do on++; while (on < robot.n && !built(on - 1)); while (on < robot.n && !built(on)) on++; send(was, on); }      // what is not built costs no time
    return;
  }
  if (state == ZERO) {
    float u[MOST];
    bool here = true;
    for (int j = 0; j < robot.n; j++) {
      float to = robot.joint[j].zero + shown[j], d = to - was[j];
      here &= fabsf(d) < .05f;
      u[j] = was[j] + clip(d, -SLOW * DT, SLOW * DT);
    }
    send(u, robot.n);
    if (here != there && state == ZERO) { there = here; changed++; }
    if (now - heard > 600000) { letGo(); go(*need() ? SETUP : READY); because("idle", "Nobody was there, so the servos are loose now."); }
    return;
  }
  if (state == HOLDING || state == STEPPING) { stepPart(); return; }
  if (state == GETTING_UP) {
    if (over == 0) { float to[MOST]; for (int j = 0; j < robot.n; j++) to[j] = robot.joint[j].stand; glide(to); }
    if (move() && state == GETTING_UP) { walk.reset(); heard = now; go(STANDING); }
    return;
  }
  if (state == RESTING) {
    if (!walk.still()) { float u[MOST]; walk.step(robot, feels ? lean : 0, u); send(u, robot.n); return; }
    if (over == 0) { float to[MOST]; for (int j = 0; j < robot.n; j++) to[j] = robot.lies ? robot.joint[j].rest : robot.joint[j].stand; glide(to); }
    if (move() && state == RESTING && ++held > (robot.lies ? 25 : 250)) { letGo(); go(then); }
    return;
  }

  // standing and walking
  if (walk.want[3] && (int32_t)(now - until) >= 0) {
    walk.halt();
    if (stream) { stops++; because("silence", "The remote went quiet, so it stands still."); }
    stream = false;
  }
  float u[MOST];
  walk.step(robot, feels ? lean : 0, u);
  send(u, robot.n);
  if (state != STANDING && state != WALKING) return;         // the servo board went away
  go(walk.still() ? STANDING : WALKING);
  if (state == STANDING && robot.lies && restAfter() && now - heard > 1000u * restAfter()) { because("idle", "Nobody drove it for a while, and standing heats the servos."); rest(READY); }
}

// ---------------------------------------------------------------- messages

void Brain::hear(const char *line, Text &answer, bool cable) {
  static const struct { const char *name; float Order::*where; } NUMBERS[] = {
    {"id", &Order::id}, {"plug", &Order::plug}, {"way", &Order::way}, {"by", &Order::by}, {"to", &Order::to}, {"deg", &Order::deg}, {"forward", &Order::forward}, {"side", &Order::side}, {"turn", &Order::turn},
    {"for", &Order::seconds}, {"stops", &Order::stops}, {"size", &Order::size}, {"at", &Order::at}, {"data", &Order::data}, {"clock", &Order::clock}, {"wake", &Order::wake},
    {"rest_after", &Order::rest}, {"hz", &Order::hz}, {"fresh", &Order::fresh}, {"instead", &Order::instead}};
  static const struct { const char *word, *what; float forward, side, turn; } WORDS[] = {
    {"walk", "drive", 1, 0, 0}, {"forward", "drive", 1, 0, 0}, {"back", "drive", -1, 0, 0}, {"left", "drive", 0, 0, 1}, {"right", "drive", 0, 0, -1}, {"stepleft", "drive", 0, 1, 0}, {"stepright", "drive", 0, -1, 0}};
  out = &answer; said = false;
  answer.clear();
  memset(&ask, 0, sizeof(ask));
  for (float *f = &ask.id; (char *)f < ask.what; f++) *f = NAN;
  ask.n = -1;
  now = hw.ms(); lots = -1;
  while (*line == ' ') line++;
  if (*line != '{') {                        // somebody types, or a small program writes words: walk 5
    char word[16];
    float number = NAN;
    if (sscanf(line, "%15s %f", word, &number) < 1) return;
    copy(ask.what, word, sizeof(ask.what));
    for (auto &w : WORDS) if (!strcmp(word, w.word)) { copy(ask.what, w.what, sizeof(ask.what)); ask.forward = w.forward; ask.side = w.side; ask.turn = w.turn; ask.seconds = isnan(number) ? 3 : number; ask.stops = stops; }
    if (!strcmp(word, "try")) ask.plug = number;
    if (!strcmp(ask.what, "help")) { answer.add("stand, rest, stop, off, walk 5, back 5, left 5, right 5, stepleft, stepright, state, hello. The number is seconds. A robot that is not whole yet: hold, step. One servo alone: try 3, the number is its plug. All of it: github.com/abdumutalipabay0/itwalks/blob/main/firmware/PROTOCOL.md"); return; }
    if (!strcmp(ask.what, "state")) { tell(answer); return; }
    obey(cable);
    if (!strstr(answer.all, "\"ok\":true") || !strcmp(ask.what, "hello") || !strcmp(ask.what, "wifi")) return;
    answer.clear(); answer.add("ok");
    return;
  }
  Json j(line);
  j.open('{');
  while (j.key()) {
    bool done = false;
    if (j.is("deg") && j.list()) {
      j.open('[');
      for (lots = 0; j.item(); lots++) { float v = j.number(0); if (lots < MOST) many[lots] = v; }
      continue;
    }
    for (auto &n : NUMBERS) if (j.is(n.name)) { ask.*n.where = j.number(); done = true; }
    if (done) continue;
    if (j.is("do")) j.text(ask.what, sizeof(ask.what));
    else if (j.is("joint")) {                // its number, or its name
      char name[32];
      if (!j.quoted()) ask.joint = j.number();
      else { j.text(name, sizeof(name)); ask.joint = -9; for (int i = 0; i < robot.n; i++) if (!strcmp(name, robot.joint[i].name)) ask.joint = i; }
    }
    else if (j.is("crc")) { wantCrc = 0; char n[12]; if (j.quoted()) { j.text(n, sizeof(n)); ask.crc = 1; wantCrc = strtoul(n, 0, 16); } else j.skip(); }
    else if (j.is("text")) ask.n = j.text(part, sizeof(part));
    else if (j.is("servos")) j.text(ask.kind, sizeof(ask.kind));
    else if (j.is("name")) { j.text(ask.name, sizeof(ask.name)); ask.hasName = true; }
    else if (j.is("password")) j.text(ask.password, sizeof(ask.password));
    else if (j.is("home")) { j.text(ask.home, sizeof(ask.home)); ask.hasHome = true; }
    else if (j.is("home_password")) j.text(ask.homePassword, sizeof(ask.homePassword));
    else if (j.is("battery")) {
      ask.battery = true;
      j.open('{');
      while (j.key()) if (j.is("pin")) ask.pin = j.number(); else if (j.is("low")) ask.low = j.number(); else if (j.is("divider")) ask.divider = j.number(); else j.skip();
    } else j.skip();
  }
  if (!j.over() || !*ask.what) { no("bad_message", "This was no message that I know."); return; }
  obey(cable);
}

void Brain::obey(bool cable) {
  const char *w = ask.what;
  auto is = [w](const char *a) { return !strcmp(w, a); };
  bool loose = state == NEW || state == SETUP || state == READY || state == STOPPED || state == LOW_BATTERY;
  if (is("stop")) { heard = now; stop(); if (pushes) no("servo_board_lost", "%s", LOOSE); else yes(",\"stops\":%u", stops); }
  else if (is("off")) { heard = now; stops++; blocked = true; leaveFind(); letGo(); if (!loose) { because("off", "All servos are loose."); go(idle(STOPPED)); } if (pushes) no("servo_board_lost", "%s", LOOSE); else yes(); }
  else if (is("drive")) doDrive();
  else if (is("hello") || is("state")) {
    out->add("{\"re\":"); out->number(ask.id, 0);
    out->add(",\"ok\":true,\"itwalks\":\"%s\",\"protocol\":%d,\"chip\":\"%s\",\"wifi\":", VERSION, PROTOCOL, hw.chip()); out->quoted(set.wifi);
    out->add(",\"room\":%d,\"part\":%d,\"servos\":{\"kind\":\"%s\",\"data\":%d,\"clock\":%d,\"swapped\":%s,\"plugs\":[", hw.room(), PART, KINDS[servos.kind], servos.data, servos.clock, servos.swapped ? "true" : "false");
    for (int k = 0; k < servos.count; k++) out->add("%s%d", k ? "," : "", servos.name[k]);
    out->add("]},\"state\":"); tell(*out); out->add("}");
  }
  else if (is("watch")) { watch = isnan(ask.hz) ? 10 : (int)clip(ask.hz, 0, 25); yes(",\"hz\":%d", watch); }
  else if (is("setup")) { out->add("{\"re\":"); out->number(ask.id, 0); out->add(",\"ok\":true,\"setup\":"); setup(*out); out->add("}"); }
  else if (is("stand")) doStand();
  else if (is("rest")) {
    heard = now;
    if (state == STANDING || state == WALKING) { rest(READY); because("rest"); yes(); }
    else if (loose || state == RESTING) yes();
    else no("not_standing", "It does not stand.");
  }
  else if (is("put")) doPut();
  else if (is("part")) doPart();
  else if (is("board")) doBoard();
  else if (is("middle")) {                   // before the horns go on: every servo to the middle of its way, whatever hangs where
    if (!loose) no("servos_on", "Its servos are on. Tap Servos off first.");
    else if (!ready(true)) noServos();
    else if (!noPower()) { servos.wake(); letGo(); since = now; because(""); go(MIDDLE); yes(); }
  }
  else if (is("find")) doFind();
  else if (is("moved") || is("nothing") || is("two") || is("again") || is("undo")) doMoved();
  else if (is("enough")) doEnough();
  else if (is("hold") || is("step")) doHold();
  else if (is("try")) doTry();
  else if (is("zero")) doZero();
  else if (is("trim") || is("tooth") || is("flip") || is("show") || is("travel") || is("done")) doTrim();
  else if (is("id")) doId();
  else if (far && !cable && (is("forget") || (is("wifi") && (ask.hasName || ask.hasHome || *ask.password)))) no("too_far", "Only in its own WiFi, or over the cable.");
  else if (is("wifi")) doWifi(cable);
  else if (is("set")) doSet();
  else if (is("restart")) { if (loose) { yes(); hw.restart(); } else no("servos_on", "Its servos are on. Tap Servos off first."); }
  else if (is("forget")) {                   // everything, as on the day it was flashed
    if (!loose) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
    hw.remove("robot.json"); hw.remove("setup.json"); hw.remove("board.json");
    memset(&robot, 0, sizeof(robot));
    servos.kind = NOTHING;
    loadSettings(); wifiChanged++; because(""); go(NEW); yes();
  }
  else no("unknown", "I do not know \"%s\".", w);
}

void Brain::doPut() {                        // {"do":"put","size":12345,"crc":"89abcdef"}, then the parts
  bool loose = state == NEW || state == SETUP || state == READY || state == STOPPED || state == LOW_BATTERY;
  if (!loose) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (!(ask.size > 0)) { no("bad_message", "This was no message that I know."); return; }
  if (ask.size > FILE_MOST) { no("too_big", "This robot file is too large for the board."); return; }
  if (isnan(ask.crc)) wantCrc = 0;
  coming = whole(ask.size); came = 0; crc = 0;
  yes(",\"part\":%d", PART);
}

void Brain::doPart() {                       // {"do":"part","at":0,"text":"..."}
  if (coming < 0) { no("no_put", "Send put first."); return; }
  if (ask.n < 0 || ask.n > PART || whole(ask.at) != came || came + ask.n > coming) { no("bad_part", "A part of the file is missing. Send it again from letter %d.", came); out->n--; out->add(",\"at\":%d}", came); return; }
  if (!hw.write("new-robot.json", came, part, ask.n)) { coming = -1; no("storage", "The board could not save this. Switch it off and on, then try again."); return; }
  crc = crcOf(crc, part, ask.n);
  came += ask.n;
  if (came < coming) { yes(",\"got\":%d", came); return; }
  coming = -1;
  const char *wrong;
  if (wantCrc && wantCrc != crc) { hw.remove("new-robot.json"); no("bad_file", "The robot file came in broken. Send it again."); return; }
  if (!parse("new-robot.json", next, wrong)) { hw.remove("new-robot.json"); no("bad_file", "This robot file does not work: %s.", wrong); return; }
  if (!hw.rename("new-robot.json", "robot.json")) { no("storage", "The board could not save this. Switch it off and on, then try again."); return; }
  bool other = !robot.n || robot.bus != next.bus || strcmp(robot.board, next.board);
  robot = next;
  if (other) { servos.off(); servos.kind = NOTHING; }
  because("");
  ready(true);
  loadSetup();
  go(*need() ? SETUP : READY);
  char name[80]; Text t(name, sizeof(name)); t.quoted(robot.name);
  yes(",\"got\":%d,\"robot\":%s", came, name);
}

void Brain::take(const char *text, int n, int at, int size, Text &answer) {
  out = &answer; said = false;
  memset(&ask, 0, sizeof(ask));
  ask.id = ask.crc = NAN; ask.size = size; ask.at = at; ask.n = n;
  now = hw.ms();
  if (!at) { doPut(); if (coming != size) return; }
  memcpy(part, text, n);
  doPart();
}

void Brain::doBoard() {                      // where the servos hang, if it could not find that out. Without anything: look again
  bool loose = state == NEW || state == SETUP || state == READY || state == STOPPED || state == LOW_BATTERY;
  if (!loose) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (*ask.kind) {
    int k = 0;
    while (k < 4 && strcmp(ask.kind, KINDS[k]) && !(k == 0 && !strcmp(ask.kind, "any"))) k++;
    if (k == 4) { no("bad_message", "Servos can hang on pca9685, pins, bus or any."); return; }
    set.kind = (Kind)k;
  }
  if (*ask.kind || !isnan(ask.data)) { set.data = whole(ask.data); set.clock = whole(ask.clock); saveSettings(); }
  servos.off(); servos.kind = NOTHING;
  bool found = ready(true);
  if (found && servos.kind == PINS && robot.n > servos.count) {
    int has = servos.count;
    servos.kind = NOTHING;
    no("no_pins", "This board has pins for %d servos, and the robot has %d. It needs a PCA9685 servo board.", has, robot.n);
  }
  else if (found) yes(",\"servos\":\"%s\",\"data\":%d,\"clock\":%d", KINDS[servos.kind], servos.data, servos.clock);
  else noServos();
  if (robot.n) go(*need() ? SETUP : READY);
  changed++;
}

void Brain::doFind() {
  if (!robot.n) { no("no_robot", "It does not know its body yet. Load the robot file first."); return; }
  if (state == FINDING) { yes(); return; }
  if (!(state == SETUP || state == READY || state == STOPPED)) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (servos.kind == BUS && unknown()) servos.kind = NOTHING;                    // there may be more of them on it by now
  if (!ready(true) && !(servos.kind && ask.fresh > 0)) { noServos(); return; }
  if (servos.kind != BUS && servos.count < robot.n) { no("no_pins", "There are %d plugs, and the robot has %d servos.", servos.count, robot.n); return; }
  if (noPower()) return;
  if (ask.fresh > 0 || !unknown()) { for (int8_t &p : cal.plug) p = -1; cal.enough = false; }            // trims and ways belong to the servos, not to the plugs: they stay
  memset(none, 0, sizeof(none));
  float most = 12;                           // degrees of the servo: as far as every joint that it could be may go, to both sides
  for (int j = 0; j < robot.n; j++) if (cal.plug[j] < 0) { const Joint &a = robot.joint[j]; most = fminf(most, fminf(a.high - a.zero, a.zero - a.low) * a.ratio); }
  look = (int)clip(most, 6, 12);
  lasts = 0; plug = -1;
  servos.wake();
  heard = now;
  because("");
  go(FINDING);
  nextPlug();
  yes();
}

void Brain::doMoved() {
  const char *w = ask.what;
  heard = now;
  if (state != FINDING) { no("not_finding", "It is not looking for its wires."); return; }
  if (!strcmp(w, "again")) {
    if (missing) { memset(none, 0, sizeof(none)); lasts = 0; plug = -1; nextPlug(); }
    two = asleep = false; since = now; changed++;
    yes();
    return;
  }
  auto remember = [this](int j) { if (lasts == 2 * MOST) { memmove(last, last + 2, lasts - 2); lasts -= 2; } last[lasts++] = plug; last[lasts++] = j; };      // the oldest one is forgotten
  if (!strcmp(w, "undo")) {
    if (!lasts) { no("nothing_to_undo", "This is the first one."); return; }
    int j = last[--lasts], p = last[--lasts];
    if (j >= 0) cal.plug[j] = -1; else none[p] = false;
    missing = two = asleep = false; plug = p; since = now; middleAt = NAN;
    servos.off();
    saveAt = now + 500; changed++;
    yes();
    return;
  }
  if (plug < 0) { no("missing", "All plugs are through. Tap Again."); return; }
  if (!strcmp(w, "two")) { two = true; servos.off(); changed++; yes(); return; }
  if (!strcmp(w, "nothing")) { remember(-1); none[plug] = true; nextPlug(); yes(); return; }
  int j = whole(ask.joint);
  if (j < 0 || j >= robot.n) { no("bad_joint", "This robot has no such joint."); return; }
  if (ask.way != 1 && ask.way != -1) { no("which_way", "Which way did it go? It needs `way`, 1 or -1."); return; }
  if (cal.plug[j] >= 0 && !(ask.instead > 0)) { no("joint_taken", "You tapped this one before, for plug %d: %s. Which of the two is it?", cal.plug[j], robot.joint[j].says); return; }
  if (cal.plug[j] >= 0) lasts = 0;           // its first plug is open again, and comes round once more
  remember(j);
  cal.plug[j] = servos.name[plug];
  if (cal.way[j] != ask.way) { cal.way[j] = (int8_t)ask.way; cal.trim[j] = -cal.trim[j]; }          // the horn sits as before
  saveAt = now + 500;
  nextPlug();
  if (state != FINDING) saveSetup();
  yes();
}

void Brain::doEnough() {                     // the rest is not built yet: on with what is there
  heard = now;
  if (!robot.n) { no("no_robot", "It does not know its body yet. Load the robot file first."); return; }
  if (!(state == FINDING || state == SETUP || state == READY || state == STOPPED)) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (unknown() == robot.n) { no("wires_first", "No servo is found yet."); return; }
  if (unknown()) {
    if (state == FINDING) letGo();
    cal.enough = true;
    saveSetup();
    because("");
    go(idle(READY));
    changed++;
  }
  yes(",\"built\":%d", robot.n - unknown());
}

void Brain::doHold() {                       // hold and step: what is there of a robot that is not whole holds still, as if it stood; or it walks in the air
  bool walks = !strcmp(ask.what, "step"), runs = state == HOLDING || state == STEPPING;
  heard = now;
  if (!robot.n) { no("no_robot", "It does not know its body yet. Load the robot file first."); return; }
  if (!ready(true)) { noServos(); return; }
  if (!unknown()) { no("whole", "It is whole. Tap Stand."); return; }
  if (!partly()) { no("wires_first", "First it has to know which servo is where."); return; }
  if (state == LOW_BATTERY) { noBattery(); return; }
  if (!looked()) { no("zero_first", "First set the zero: look whether every leg stands as in the picture."); return; }
  if (!(runs || state == SETUP || state == READY || state == STOPPED)) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (!runs && noPower()) return;
  because("");
  if (saveAt) saveSetup();
  if (!runs) {
    float to[MOST];
    for (int j = 0; j < robot.n; j++) to[j] = robot.joint[j].stand;
    startServos(to, to, HOLDING, HOLDING);
  }
  walk.halt();
  if (walks) walk.want[0] = walk.want[3] = 1;
  since = now; changed++;
  go(walks ? STEPPING : HOLDING);
  yes();
}

void Brain::doTry() {                        // one servo alone, on a free plug: to its middle, 30 degrees and back, again and again. No robot is needed for that
  bool loose = state == NEW || state == SETUP || state == READY || state == STOPPED || state == LOW_BATTERY;
  heard = now;
  if (!loose && state != TRYING) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (state == LOW_BATTERY) { noBattery(); return; }
  if (loose && servos.kind == BUS) servos.kind = NOTHING;          // it may have come just now
  if (!ready(true)) { noServos(); return; }
  int k = -1, n = servos.count;
  if (!isnan(ask.plug)) {
    k = servos.plugOf(whole(ask.plug));
    if (k < 0) { no("no_plug", "There is no plug with this number."); return; }
    int j = whose(servos.name[k]);
    if (j >= 0) { no("plug_taken", "On plug %d hangs the %s. Take a free one.", servos.name[k], robot.joint[j].says); return; }
  }
  else for (int i = 1; i <= n && k < 0; i++) { int p = (plug + i + n) % n; if (whose(servos.name[p]) < 0) k = p; }           // the next one that is free
  if (k < 0) { no("no_plug", "No plug is free."); return; }
  if (loose && noPower()) return;
  if (loose) { servos.wake(); letGo(); } else servos.off();
  two = asleep = missing = false;
  plug = k; look = 30; since = now; middleAt = NAN; lostFor = 0;
  because("");
  changed++;
  go(TRYING);
  yes(",\"plug\":%d,\"deg\":%d", servos.name[plug], look);
}

void Brain::doZero() {
  heard = now;
  if (!robot.n) { no("no_robot", "It does not know its body yet. Load the robot file first."); return; }
  if (state == ZERO) { yes(); return; }
  if (!(state == SETUP || state == READY || state == STOPPED)) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (!ready(true)) { noServos(); return; }
  if (unknown() && !partly()) { no("wires_first", "First it has to know which servo is where."); return; }
  if (noPower()) return;
  float to[MOST];
  for (int j = 0; j < robot.n; j++) to[j] = robot.joint[j].zero;
  because("");
  startServos(to, to, ZERO, ZERO);
  yes();
}

void Brain::doTrim() {
  const char *w = ask.what;
  heard = now;
  if (state != ZERO) { no("not_zero", "It does not stand in its zero pose."); return; }
  int j = whole(ask.joint);
  if (!strcmp(w, "done")) { for (int i = 0; i < robot.n; i++) if (built(i)) cal.set[i] = true; letGo(); saveSetup(); because(""); go(READY); yes(); return; }
  if (!strcmp(w, "travel")) {                // how far the servo really turns. The same name is sold with 180 and with 270 degrees
    if (!(ask.deg >= 60 && ask.deg <= 360)) { no("bad_message", "The travel of a servo is `deg`, from 60 to 360 degrees."); return; }
    for (int i = 0; i < robot.n; i++) if (j < 0 ? open(i) : i == j) {                 // of those that came later nobody knows that yet
      float before = per(i);
      cal.travel[i] = (int16_t)ask.deg;
      cal.trim[i] = clip(roundf(cal.trim[i] * before / per(i) * 10) / 10, -TRIM_MOST, TRIM_MOST);          // the leg stays where somebody has put it
    }
    saveAt = now + 500; changed++;
    yes(",\"travel\":%d", (int)ask.deg);
    return;
  }
  if (!strcmp(w, "show") && lots >= 0) {      // all of them at once, each so far off its zero: does the real one do the same as the picture?
    if (lots != robot.n) { no("bad_message", "It needs one number for each joint, %d of them.", robot.n); return; }
    unshow();
    for (int i = 0; i < robot.n; i++) { const Joint &a = robot.joint[i]; shown[i] = clip(many[i], fminf(0, a.low - a.zero), fmaxf(0, a.high - a.zero)); }
    there = false; changed++;
    yes();
    return;
  }
  if (!strcmp(w, "show")) {                  // turn one joint, to compare it with a picture. deg 0: back
    if (j < 0) for (int i = 0; i < robot.n; i++) if (open(i)) { const Joint &a = robot.joint[i], &b = robot.joint[j < 0 ? 0 : j]; if (j < 0 || fmaxf(a.high - a.zero, a.zero - a.low) > fmaxf(b.high - b.zero, b.zero - b.low) + .5f) j = i; }
    if (j < 0 || j >= robot.n || !built(j)) { no("bad_joint", "This robot has no such joint."); return; }
    const Joint &a = robot.joint[j];
    float up = a.high - a.zero, back = a.zero - a.low, d = ask.deg;
    if (isnan(d)) d = up >= back ? fminf(45, up / 1.5f) : -fminf(45, back / 1.5f);       // a servo of 270 degrees goes half as far again: that has to fit too
    unshow();
    show = j; shown[j] = clip(d, fminf(0, -back), fmaxf(0, up));
    there = false; changed++;
    yes(",\"joint\":%d,\"deg\":%.1f", j, shown[j]);
    return;
  }
  if (j < 0 || j >= robot.n || !built(j)) { no("bad_joint", "This robot has no such joint."); return; }
  if (!strcmp(w, "flip")) {                  // somebody tapped the wrong way when it looked for the wires. Off the middle this turns the leg to the other side
    cal.way[j] = -cal.way[j]; cal.trim[j] = -cal.trim[j];
    saveAt = now + 500; changed++;
    yes(",\"way\":%d", cal.way[j]);
    return;
  }
  float t = cal.trim[j], tooth = 360.f / robot.teeth;
  if (!strcmp(w, "tooth")) t += t > 0 ? -tooth : tooth;       // the leg turns by a tooth. Now the horn comes off and goes on again where the picture says
  else if (!isnan(ask.to)) t = ask.to;
  else if (!isnan(ask.by)) t += ask.by;
  else { no("bad_message", "A trim needs `by` or `to`, in degrees."); return; }
  if (fabsf(t) > TRIM_MOST) { no("trim_end", "This is as far as it goes. Take the horn off and put it on again so that it nearly fits."); return; }
  cal.trim[j] = roundf(t * 10) / 10;
  saveAt = now + 1000; changed++;
  yes(",\"trim\":%.1f,\"tooth\":%s", cal.trim[j], fabsf(cal.trim[j]) > tooth / 2 + .4f ? "true" : "false");
}

void Brain::doStand() {
  heard = now;
  const char *n = need();
  if (state == STANDING || state == WALKING) { walk.halt(); yes(); return; }
  if (state == GETTING_UP) { yes(); return; }
  if (!strcmp(n, "robot")) { no("no_robot", "It does not know its body yet. Load the robot file first."); return; }
  if (!strcmp(n, "board") && !ready(true)) { noServos(); return; }
  if (partly()) { notWhole(); return; }
  if (unknown()) { no("wires_first", "First it has to know which servo is where."); return; }
  if (state == LOW_BATTERY) { noBattery(); return; }
  if (!looked() && state != ZERO) { no("zero_first", "First set the zero: look whether every leg stands as in the picture."); return; }
  if (state == FINDING || state == MIDDLE || state == TRYING) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (noPower()) return;
  because("");
  blocked = false;
  if (saveAt) saveSetup();                   // now: writing takes the chip a moment, and later the legs would feel it
  if (state == ZERO && !looked()) { for (bool &x : cal.set) x = true; saveSetup(); }
  if (state == ZERO && on < robot.n) { no("rising", "One moment, it is getting up."); return; }
  if (state == RESTING || state == ZERO) { over = 0; unshow(); still = tries = 0; if (state == ZERO) feeling = false; go(GETTING_UP); yes(); return; }
  float pose[MOST], to[MOST];
  for (int j = 0; j < robot.n; j++) { pose[j] = robot.joint[j].rest; to[j] = robot.joint[j].stand; }
  startServos(pose, to, GETTING_UP, STANDING);
  yes();
}

void Brain::doDrive() {                      // again and again while a finger holds the stick. for: once, for so many seconds
  float f = isnan(ask.forward) ? 0 : clip(ask.forward, -1, 1), s = isnan(ask.side) ? 0 : clip(ask.side, -1, 1), t = isnan(ask.turn) ? 0 : clip(ask.turn, -1, 1);
  bool quiet = now - lastDrive > 700;
  lastDrive = now;
  if (partly()) { notWhole(); return; }
  if (state == LOW_BATTERY) { noBattery(); return; }
  if (state == GETTING_UP) { no("rising", "One moment, it is getting up."); return; }
  if (state != STANDING && state != WALKING) { no("not_standing", "It does not stand yet. Tap Stand."); return; }
  if (isnan(ask.stops) ? blocked && !quiet : ask.stops != stops) { no("stopped", "Stop was pressed. Let go, then press again."); return; }
  heard = now;
  blocked = false;
  bool asked = f || s || t;
  if (f < 0) f *= robot.back;
  if (!robot.side) s = 0; else s *= robot.side;
  if (!robot.turn) t = 0; else t *= robot.turn;
  if (robot.blocks == 1 && f > 0) f = 1;     // it knows one speed
  if (asked && !f && !s && !t) { walk.halt(); no("cannot", "It did not learn that."); return; }
  bool turned = walk.want[0] != f || walk.want[1] != s || walk.want[2] != t;
  walk.want[0] = f; walk.want[1] = s; walk.want[2] = t; walk.want[3] = asked;
  stream = isnan(ask.seconds);
  until = now + (stream ? PATIENCE : (uint32_t)(1000 * clip(ask.seconds, 0, 60)));
  if (*whyCode) because("");
  if (turned) changed++;
  yes();
}

void Brain::doWifi(bool cable) {             // its own WiFi, and the one that it may join
  if (ask.hasName || *ask.password) {
    if (*ask.password && strlen(ask.password) < 8) { no("short_password", "A WiFi password needs 8 letters or more."); return; }
    if (ask.hasName) copy(set.wifi, ask.name, sizeof(set.wifi));
    if (*ask.password) copy(set.password, ask.password, sizeof(set.password));
  }
  if (ask.hasHome) { copy(set.home, ask.home, sizeof(set.home)); copy(set.homePassword, ask.homePassword, sizeof(set.homePassword)); }
  if (ask.hasName || *ask.password || ask.hasHome) { saveSettings(); wifiChanged++; }
  out->add("{\"re\":"); out->number(ask.id, 0); out->add(",\"ok\":true,\"name\":"); out->quoted(set.wifi);
  if (cable) { out->add(",\"password\":"); out->quoted(set.password); }          // only to somebody who has the robot on a cable
  out->add(",\"page\":\"http://192.168.4.1\",\"home\":"); out->quoted(set.home); out->add(",\"home_page\":");
  if (*address) out->add("\"http://%s\"", address); else out->add("\"\"");
  out->add("}");
}

void Brain::doSet() {
  if (!isnan(ask.wake)) set.wake = ask.wake > 0;
  if (!isnan(ask.rest)) set.restAfter = ask.rest < 0 ? -1 : (int)clip(ask.rest, 0, 3600);
  if (ask.battery) {
    set.batteryPin = whole(ask.pin, -2);
    if (!isnan(ask.low)) set.batteryLow = clip(ask.low, 0, 60);
    if (!isnan(ask.divider)) set.batteryDivider = clip(ask.divider, 0, 30);
  }
  saveSettings();
  changed++;
  yes(",\"wake\":%s,\"rest_after\":%d,\"battery_pin\":%d", set.wake ? "true" : "false", restAfter(), set.batteryPin == -2 ? hw.batteryPin() : set.batteryPin);
}

void Brain::doId() {                         // a new bus servo, alone on the bus, gets its own number
  bool loose = state == NEW || state == SETUP || state == READY || state == STOPPED;
  if (!loose) { no("servos_on", "Its servos are on. Tap Servos off first."); return; }
  if (!(ask.to >= 1 && ask.to <= 40)) { no("bad_message", "The new number is `to`, from 1 to 40."); return; }
  if (!servos.find(BUS, false, set.data, set.clock)) { no("no_bus_servo", "No servo answers. Are they switched on, and is the adapter wired to the board?"); return; }
  if (servos.count > 1) { no("not_alone", "There are %d servos on the bus. Plug in only the one that gets a number.", servos.count); return; }
  bool ok = servos.name[0] == (int)ask.to || servos.rename(servos.name[0], (int)ask.to);
  servos.kind = NOTHING;
  changed++;
  if (ok) yes(",\"number\":%d", (int)ask.to); else no("no_bus_servo", "The servo did not take its number. Plug it in again.");
}
