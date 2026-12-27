// What the robot does, step by step: from a board that knows nothing to a robot that walks. No line here knows the chip (hardware.h) or the WiFi (link.h).
// Everything that comes in is one JSON message, everything that goes out too. The list of them: firmware/PROTOCOL.md.
#pragma once
#include <atomic>
#include "hardware.h"
#include "json.h"
#include "servos.h"
#include "walk.h"

#define VERSION "0.4.0"
const int PROTOCOL = 1;
const int PART = 1024;                        // letters of a file in one message
const int FILE_MOST = 400000;                 // letters of a robot file

enum State : uint8_t { NEW, SETUP, FINDING, ZERO, MIDDLE, READY, GETTING_UP, STANDING, WALKING, RESTING, STOPPED, LOW_BATTERY, HOLDING, STEPPING, TRYING };
static const char *const STATES[] = {"new", "setup", "finding", "zero", "middle", "ready", "rising", "standing", "walking", "resting", "stopped", "low", "holding", "stepping", "trying"};

struct Settings {                             // of the board, not of the robot. Stays in board.json
  char wifi[33], password[64], home[33], homePassword[64];         // its own WiFi, and yours if it should join that
  Kind kind; int data, clock;                 // where the servos hang, if somebody said it
  int batteryPin; float batteryLow, batteryDivider;                // -2, 0, 0: as the robot file has it
  bool wake;                                  // stand up by itself when it gets power
  int restAfter;                              // seconds without a command until it lies down; 0: never, -1: as the robot file has it
};

class Brain {
 public:
  Brain(Hardware &h) : servos(h), hw(h) {}
  void begin();
  void step();                                              // 50 times a second
  void hear(const char *line, Text &answer, bool cable);    // one message -> one answer. cable: it came over USB, so whoever sent it holds the robot in the hand
  void take(const char *text, int n, int at, int size, Text &answer);      // a robot file as it comes, piece by piece, without messages around it
  void tell(Text &out);                                     // the state, as one message
  void pose(Text &out);                                     // where the joints are now
  void setup(Text &out);                                    // wires, ways, trims
  std::atomic<unsigned> changed{1};                                  // counts up when tell() has something new to say
  std::atomic<unsigned> wifiChanged{0};                                // counts up when the WiFi has to start again
  void because(const char *code, const char *form = 0, ...);       // what happened, for people
  int watch = -1;                                           // somebody asked for the pose, so many times a second. link.h looks after each message
  bool far = false;                                         // this message came through your WiFi, not its own: anybody at home may drive it, but not lock its owner out. link.h says so before each message
  char address[24] = "";                                    // in your WiFi, once it has joined. link.h writes it
  Settings set = {};
  Robot robot = {};
  Servos servos;
  State state = NEW;

 private:
  struct Setup { int8_t plug[MOST], way[MOST]; float trim[MOST]; int16_t travel[MOST]; bool set[MOST], enough; };      // plug: its name, not its number; -1: not found. trim: degrees of the servo, the way the joint counts. travel 0: as in the file. set: somebody has looked at its zero. enough: what is not found is not built yet
  struct Order {                              // one message, taken apart. What it does not say is NAN or ""
    float id, joint, plug, way, by, to, deg, forward, side, turn, seconds, stops, size, crc, at, data, clock, pin, low, divider, wake, rest, hz, fresh, instead;
    char what[16], kind[12], name[33], password[64], home[33], homePassword[64];
    bool hasName, hasHome, battery;
    int n;                                    // letters in `part`
  };
  Hardware &hw;
  Order ask = {};
  char part[PART + 1] = "";
  Text *out = 0;
  bool said = false;                          // the answer is written already

  Setup cal = {};
  Robot next = {};                                 // a file that is being looked at
  Walk walk = {};
  uint32_t now = 0, heard = 0, until = 0, since = 0, saveAt = 0;
  unsigned stops = 0, steps = 0;
  bool stream = false, blocked = false;       // it walks while messages come; a STOP ended that, and a new press is needed
  uint32_t lastDrive = 0;

  float was[MOST] = {}, from[MOST] = {}, goal[MOST] = {}, over = 0, took = 0;      // the slow way from one pose to another
  int on = 0, wait = 0, held = 0;
  bool there = false;
  State then = STANDING;                      // what comes after GETTING_UP, RESTING
  int show = -1; float shown[MOST] = {};      // in ZERO: so many degrees off its zero, to look whether it does what the picture does. show: the joint, if it is a single one
  float many[MOST]; int lots = -1;            // `deg` was a list, with so many numbers
  bool waking = false;                        // it stands up by itself just now, unasked

  int plug = -1, look = 0; bool none[PLUGS] = {}, two = false, asleep = false, missing = false; int8_t last[2 * MOST] = {}; int lasts = 0;   // FINDING
  float middleAt = 0;

  float volts = NAN, low = 0; bool out_ = false, pushes = false; int lowFor = 0, outFor = 0, lostFor = 0, hot = 0, asked = 0; bool warned = false;
  float roll = 0, pitch = 0, heading = 0, bias[3] = {}, sum[3] = {}, least = 0, most = 0; int still = 0, tries = 0, down = 0, deaf = 0; bool feeling = false;     // the motion sensor

  char whyCode[20] = "", why[200] = "";
  int coming = -1, came = 0; uint32_t crc = 0, wantCrc = 0;          // a file on its way in

  bool no(const char *code, const char *form, ...);
  bool noServos();
  bool noBattery();
  void yes(const char *more = 0, ...);
  void go(State s);

  bool parse(const char *file, Robot &r, const char *&wrong);
  bool loadRobot();
  void loadSetup();
  void saveSetup();
  void loadSettings();
  void saveSettings();
  const char *need();
  int unknown();
  int whose(int plugName);
  bool built(int j) { return cal.plug[j] >= 0; }
  bool partly();
  bool looked();
  bool open(int j);
  State idle(State s);
  int batteryPin();
  bool batteryOut();
  bool noPower();
  int restAfter() { return set.restAfter < 0 ? robot.n ? robot.restAfter : 180 : set.restAfter; }
  bool notWhole();
  void names(char *to, int size, bool wired);

  float per(int j);
  float unit(int j, float deg);
  void send(const float *deg, int count);
  void letGo();
  void lostBoard(State s);
  bool ready(bool search);
  void startServos(const float *pose, const float *to, State s, State after);
  void glide(const float *to);
  bool move();
  void unshow();
  bool shortOf(int j);
  bool halved();
  bool same(const char *file, const Text &t);
  void rest(State after);

  void leaveFind();
  void nextPlug();
  float swing();
  void stepFind();
  void stepPart();
  void stepBattery();
  bool stepSensor(float *lean);
  bool readSensor(float *a, float *g);
  void stop();

  void obey(bool cable);
  void doRobot(); void doPut(); void doPart();
  void doBoard(); void doFind(); void doMoved(); void doEnough(); void doHold(); void doTry(); void doZero(); void doTrim(); void doDrive(); void doStand(); void doWifi(bool cable); void doSet(); void doId();
};
