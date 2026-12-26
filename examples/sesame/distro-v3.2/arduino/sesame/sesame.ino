// sesame: walking gait found by itwalks. 8 servos, 1.16 steps per second.
// Board: an ESP32-S3.
// The signal wires of the servos go straight to the pins of the board (list PINS below, joint 0 first; p shows them). Plus and minus of the servos
// go to their own supply, not to the 5 V pin of the board, and its minus also to a ground pin of the board.
// Library: "Servo", which comes with the Arduino IDE. An ESP32 or a Pico needs none. With a PCA9685 servo board instead: walk ... --board pca9685
// This robot is wired already: which servo is where, which way it turns and which pulse is which angle come from `wiring` in its file.
//
// FIRST RUN: hold the robot up, feet in the air, and open the Serial Monitor (9600 baud). Nothing moves until you ask.
// A servo that gets its first pulse jumps to it at full speed, wherever it stood before. No program can prevent that: keep your fingers away. Send
//   c  setup: every joint goes to the place that `wiring` describes, one servo after another: the pose of the drawing.
//      The horns are on and stay. A leg stands elsewhere? Send o: its place in `wiring` is wrong, or its horn sits differently.
//      Then, always for the chosen servo:
//      5 (and Enter)  choose servo 5      n  the next one      + -  turn it by half a degree      f  reverse it
//      t  test: it moves, and the monitor says which way it should go      p  list all
//      S  save for good      R  back to the numbers of this file      x  leave setup
//   g  get up: the servos go on one after the other with the legs folded, then it stands up slowly. After 2 s it waits for a command.
//      Once a setup is saved, the robot does this by itself when it gets power.
//   o  all servos off, at any time
//
// PHONE: this one is for an ESP32-S3. It opens its own WiFi: name and password below.
// Join it with the phone, stay connected when the phone says that there is no internet, and open http://192.168.4.1
// If the page does not open, switch off mobile data. It walks as long as a finger holds a button, and stops about 2 s after the phone is gone.
// Only one phone should drive; STOP works from every one. NOT YET TRIED ON A REAL ESP32, only on a computer with stand-ins.
// Feed the board from a regulator of its own: WiFi pulls up to half an ampere for moments, and a dip restarts it.
//
// REMOTE CONTROL: the same Serial Monitor, or a Bluetooth serial module such as an HC-05 on the same serial port (unplug it
// while you upload). One letter is one command:
//   w  forward
//   s  back
//   a  turn left on the spot
//   d  turn right on the spot
//   q  step left
//   e  step right
//   x  stop and stand
// Letters sent together add up: wa walks forward in a curve to the left, sd goes back and turns right.
// It stops by itself: when no command came for a while (STOP_AFTER), and on a low battery (BATTERY_PIN).
#if defined(ARDUINO_ARCH_RP2040) || defined(ARDUINO_ARCH_MBED_RP2040)
#include "hardware/pwm.h"
#include "hardware/clocks.h"
#elif !defined(ESP32)
#include <Servo.h>
#endif
#if defined(ARDUINO_ARCH_SAMD) || defined(ARDUINO_ARCH_SAM) || defined(ARDUINO_ARCH_MBED)
#define NO_EEPROM                  // these boards cannot remember the setup: S prints a line to paste below instead
#else
#include <EEPROM.h>
#endif
#ifndef PROGMEM                    // the tables live in flash: an Uno has only 2 KB of RAM
#define PROGMEM
#endif
#ifndef pgm_read_word
#define pgm_read_word(p) (*(const uint16_t *)(p))
#endif
#ifndef pgm_read_byte
#define pgm_read_byte(p) (*(const uint8_t *)(p))
#endif
#define PHONE 1                    // 1: the ESP32 opens a WiFi with a page to steer from. 0: only the serial port
const char WIFI_NAME[] = "sesame";
const char WIFI_PASSWORD[] = "write-your-own";      // random, or the one that stood here before. Write your own, at least 8 characters, before you give this file away
#if PHONE && !defined(ESP32)
#error "The phone needs an ESP32. For another board write 0 behind PHONE."
#elif PHONE
#include "phone.h"                 // lies beside this file. The Serial Monitor works as before
#define REMOTE phone
#else
#define REMOTE Serial              // where the commands come from; Serial2, say, if a Bluetooth module sits there
#endif

const unsigned long STOP_AFTER = 5000;    // ms without a command until it stops; 0 = walk until x
const int SERVO_PAUSE = 200;              // ms between two servos when they are switched on: all at once would pull the supply down
const float SLOW = 0.7;                   // rad/s: no servo turns faster while it stands up. Does the board still restart then? A smaller number, and a stronger supply
// Low battery: battery plus - 20k resistor - this pin - 10k resistor - ground. Example: BATTERY_PIN = 1. -1 = not connected
const int BATTERY_PIN = -1;
const float LOW_BATTERY = 6.6;           // volts; 2S LiPo 1000 mAh, 3.3 V for each cell. For another battery: write its own number
const float DIVIDER = 3;                  // battery volts for each volt at the pin
#if defined(ESP32)
const float ADC_STEP = 0.001;       // this chip measures in millivolts. An ESP32-S2 sees 2.5 V at most: there a full battery shows less than it has
#elif defined(__AVR__) || defined(ARDUINO_ARCH_RENESAS)
const float ADC_STEP = 5.0 / 1023;
#else
const float ADC_STEP = 3.3 / 1023;
#endif

const int N = 8;
const char NAMES[] PROGMEM = "fore0_L fore1_L fore0_R fore1_R hind0_L hind1_L hind0_R hind1_R ";
// Tables in units of 0.0001 rad. One column per joint, in the order of NAMES.
const int16_t HOME_[N] PROGMEM = {0, 0, 0, 0, 0, 0, 0, 0};      // standing
const int16_t FIRST_[N] PROGMEM = {200, 0, 200, 0, -200, 0, -200, 0};     // so the servos are switched on: with four legs or more as low as they can bring the body, feet in their places
const int16_t LOW_[N] PROGMEM  = {-6807, -15708, -6807, -15708, -7854, -15708, -7854, -15708};
const int16_t HIGH_[N] PROGMEM = {7854, 0, 7854, 0, 6807, 0, 6807, 0};
const int8_t TEST[N] PROGMEM = {30, -30, 30, -30, 30, -30, 30, -30};      // degrees that t moves a joint
const int BLOCKS = 4;
// Rows: offset, sin, cos, sin of the double angle, cos of the double angle.
// First block: walking forward. Then what the stick adds to it: forward (counted from full speed), side, turn.
const int16_t GAIT[BLOCKS][5][N] PROGMEM = {
 {
  {2475, -2771, 2475, -2771, -1659, -1766, -1659, -1766},
  {-2193, -4261, 2193, 4261, -758, 1959, 758, -1959},
  {6361, 3945, -6361, -3945, -4463, 4824, 4463, -4824},
  {1799, 970, 1799, 970, -50, -1326, -50, -1326},
  {-235, 658, -235, 658, -446, 853, -446, 853},
 },
 {
  {194, 628, 194, 628, 39, 327, 39, 327},
  {-7046, -3179, 7046, 3179, 1926, -1192, -1926, 1192},
  {4783, 4834, -4783, -4834, -1595, 1840, 1595, -1840},
  {1734, 1388, 1734, 1388, 754, -38, 754, -38},
  {962, 346, 962, 346, -10, -186, -10, -186},
 },
 {
  {-274, -734, 274, 734, -404, 533, 404, -533},
  {1328, -1160, 1328, -1160, -649, 522, -649, 522},
  {-1705, 4430, -1705, 4430, -4285, -3360, -4285, -3360},
  {-412, 1082, 412, -1082, 585, 638, -585, -638},
  {-153, -167, 153, 167, -508, -268, 508, 268},
 },
 {
  {-2136, -268, 2136, 268, -1556, 963, 1556, -963},
  {8872, 4961, 8872, 4961, -5155, -1777, -5155, -1777},
  {-7793, 3542, -7793, 3542, 10768, 1509, 10768, 1509},
  {-2463, 253, 2463, -253, -2165, -309, 2165, 309},
  {-1059, -1493, 1059, 1493, 233, -62, -233, 62},
 },
};
const float UNIT = 0.0001, FREQ = 1.1618;

const bool SET_UP = false;         // true: the numbers below are already right for your robot
struct Setup { uint16_t id; int8_t dir[N], trim[N]; };     // trim in half degrees
Setup cal = {4917u, {1, -1, -1, 1, 1, 1, -1, -1},
                 {0, 0, 0, 0, 0, 0, 0, 0}};

#define say(text) REMOTE.println(F(text))
int16_t table(const int16_t *p) { return (int16_t)pgm_read_word(p); }
float angle(int i, float rad) { return cal.dir[i] * rad + cal.trim[i] * 0.00872665; }     // of the servo, from its middle

// Signal wire of joint 0, 1, 2...
#if defined(CONFIG_IDF_TARGET_ESP32S3)      // ESP32-S3
const byte PINS[] = {6, 12, 4, 11, 7, 13, 5, 10};
#else
#error "This sketch does not know the pins of your board. Delete this line and write them here, one for each joint."
const byte PINS[] = {};
#endif
static_assert(sizeof(PINS) >= N, "This board has not enough free pins for all servos. Take a bigger one, or a PCA9685 servo board: walk ... --board pca9685");
// For each servo, as `wiring` says: its pulse in the pose of the setup, tenths of a us for each rad, its shortest and its longest pulse
const uint16_t SERVO_[N][4] PROGMEM = {{1174, 6366, 500, 2500}, {732, 6366, 500, 2500}, {2058, 6366, 500, 2500}, {2500, 6366, 500, 2500}, {2058, 6366, 500, 2500}, {2500, 6366, 500, 2500}, {1174, 6366, 500, 2500}, {732, 6366, 500, 2500}};
float servo_(int i, int k) { return pgm_read_word(&SERVO_[i][k]); }
float pulseOf(int i, float rad) { return constrain(servo_(i, 0) + angle(i, rad) * servo_(i, 1) * 0.1f, servo_(i, 2), servo_(i, 3)); }
const int PULSE_MIN = 500, PULSE_MAX = 2500;   // us, of all of them
bool on[N];                       // which servos get pulses
#if defined(ESP32)                // the chip makes the pulses itself: 16384 steps in 20 ms
void sendPulse(int i, float us) {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  if (!on[i]) ledcAttach(PINS[i], 50, 14);
  ledcWrite(PINS[i], lround(us * 0.8192));
#else
  if (!on[i]) { ledcSetup(i, 50, 14); ledcAttachPin(PINS[i], i); }
  ledcWrite(i, lround(us * 0.8192));
#endif
}
void noPulse(int i) { sendPulse(i, 0); }
#elif defined(ARDUINO_ARCH_RP2040) || defined(ARDUINO_ARCH_MBED_RP2040)      // here too: 20000 steps in 20 ms
void sendPulse(int i, float us) {
  int s = pwm_gpio_to_slice_num(PINS[i]);
  if (!on[i]) { pwm_set_clkdiv(s, clock_get_hz(clk_sys) / 1e6); pwm_set_wrap(s, 19999); pwm_set_enabled(s, true); gpio_set_function(PINS[i], GPIO_FUNC_PWM); }
  pwm_set_gpio_level(PINS[i], lround(us));
}
void noPulse(int i) { sendPulse(i, 0); }
#else
Servo servo[N];
void sendPulse(int i, float us) {
  if (!on[i]) { servo[i].writeMicroseconds(lround(us)); servo[i].attach(PINS[i], PULSE_MIN, PULSE_MAX); }     // first where to, then on: it would jump to its middle
  servo[i].writeMicroseconds(lround(us));
}
void noPulse(int i) { servo[i].detach(); digitalWrite(PINS[i], LOW); }       // detached in the middle of a pulse, the pin would stay high
#endif
void servosOff() { for (int i = 0; i < N; i++) { if (on[i]) noPulse(i); on[i] = false; } }       // no pulse: the servo lets go
void startServos() {
  servosOff();
  for (int i = 0; i < N; i++) { pinMode(PINS[i], OUTPUT); digitalWrite(PINS[i], LOW); }
}
bool answers(int) { return true; }       // servos on pins cannot say whether they are there
void sendAll(const float *rad, int count) {       // the first `count` servos; the others stay as they are
  for (int i = 0; i < count; i++) { sendPulse(i, pulseOf(i, rad[i])); on[i] = true; }
}

enum { LIMP, STANDING, SETTING, STARTING };
byte mode = LIMP, after = LIMP;    // after: the mode in which STARTING ends
byte on_ = 0;                      // so many servos are switched on
int waits = 0;                     // steps since the last one was, or since they began to move together
float was[N];                      // where the servos were sent last: from there they move slowly
bool walked = false, low = false;
float want[4] = {0, 0, 0, 0};      // the stick: forward, side, turn, go
float now_[4] = {1, 0, 0, 0};      // the stick as the legs feel it: a command takes effect over 0.4 s
unsigned long heard = 0, next_ = 0, tick = 0;

void sayName(int i) {
  char c;
  for (const char *p = NAMES; (c = pgm_read_byte(p)); p++) {
    if (c == ' ') i--;
    else if (i == 0) REMOTE.write(c);
  }
}

void way(int i) {                  // where the test move should go, seen from the robot
  switch (i) {
    case 0:    case 5: REMOTE.print(F("the foot goes back and left")); break;
    case 1: REMOTE.print(F("the foot goes forward and left")); break;
    case 2:    case 7: REMOTE.print(F("the foot goes back and right")); break;
    case 3: REMOTE.print(F("the foot goes forward and right")); break;
    case 4: REMOTE.print(F("the foot goes right")); break;
    case 6: REMOTE.print(F("the foot goes left")); break;
  }
}

void halt() { want[0] = want[1] = want[2] = want[3] = 0; }

void letGo() { servosOff(); halt(); mode = LIMP; }

void slowlyTo(byte then) {         // gently to the standing pose or, for the setup, to the middle
  on_ = N;
  if (mode == LIMP) {
    startServos();                  // again: a dip of the supply may have reset the servo board or a servo
    for (int i = 0; i < N; i++) was[i] = then == STANDING ? table(&FIRST_[i]) * UNIT : 0;
    on_ = 0;
  }
  halt();
  after = then; mode = STARTING; waits = 0;
}

void standUp() {
  walked = low = false;
  now_[0] = 1; now_[1] = now_[2] = now_[3] = 0;
  slowlyTo(STANDING);
  next_ = millis();
}

void middle(int i, float rad) {    // all joints in the middle, joint i turned by rad
  float u[N];
  for (int k = 0; k < N; k++) u[k] = k == i ? rad : 0;
  sendAll(u, N);
}

int pick = 0, number = -1;
void show(int i) {
  REMOTE.print(i); REMOTE.print(' '); sayName(i); REMOTE.print(F("  pin ")); REMOTE.print(PINS[i]);
  REMOTE.print(F("  trim ")); REMOTE.print(cal.trim[i]); REMOTE.println(cal.dir[i] < 0 ? F(" reversed") : F(""));
}

void starting() {                   // 50 times a second: first the servos one after the other, then all together and slowly
  float u[N], most = 0.001;
  waits++;
  if (on_ < N) {
    if (waits * 20 >= SERVO_PAUSE) { waits = 0; sendAll(was, ++on_); }
    return;
  }
  for (int i = 0; i < N; i++) { u[i] = (after == STANDING ? table(&HOME_[i]) * UNIT : 0) - was[i]; most = max(most, (float)fabs(u[i])); }
  float s = min(waits * 0.02 * SLOW / 1.5 / most, 1.0);
  for (int i = 0; i < N; i++) u[i] = was[i] + u[i] * s * s * (3 - 2 * s);
  sendAll(u, N);
  if (s < 1) return;
  memcpy(was, u, sizeof(was));
  mode = after;
  if (mode == STANDING) say("Standing. Waiting for a command.");
  else { say("Setup. Every joint is where the wiring describes it."); show(pick); }
}

void save() {
#ifdef NO_EEPROM
  say("This board cannot save. Paste this over the old line, and set SET_UP to true:");
  REMOTE.print(F("Setup cal = {4917u, {"));
  for (int i = 0; i < N; i++) { REMOTE.print(cal.dir[i]); REMOTE.print(i < N - 1 ? F(", ") : F("}, {")); }
  for (int i = 0; i < N; i++) { REMOTE.print(cal.trim[i]); REMOTE.print(i < N - 1 ? F(", ") : F("}};\n")); }
#else
  EEPROM.put(0, cal);
#if defined(ESP32) || defined(ESP8266) || defined(ARDUINO_ARCH_RP2040)
  EEPROM.commit();
#endif
  say("Saved.");
#endif
}

bool load() {                      // false: never saved, or saved by a robot with other joints
#ifdef NO_EEPROM
  return SET_UP;
#else
#if defined(ESP32) || defined(ESP8266) || defined(ARDUINO_ARCH_RP2040)
  EEPROM.begin(sizeof(Setup));
#endif
  Setup s;
  EEPROM.get(0, s);
  if (s.id != cal.id) return SET_UP;
  cal = s;
  return true;
#endif
}

void choose() {
  if (number < 0) return;
  if (number < N) { pick = number; show(pick); } else say("There is no such servo.");
  number = -1;
}

void setupKey(char c) {
  if (c >= '0' && c <= '9') { number = min((number < 0 ? 0 : number) * 10 + c - '0', 999); return; }
  choose();
  int8_t &trim = cal.trim[pick], &dir = cal.dir[pick];
  switch (c) {
    case 'n': pick = (pick + 1) % N; break;
    case '+': if (trim < 60) trim++; break;      // more than 30 degrees: rather move the horn by a tooth
    case '-': if (trim > -60) trim--; break;
    case 'f': dir = -dir; break;
    case 'R': { Setup s = {4917u, {1, -1, -1, 1, 1, 1, -1, -1}, {0, 0, 0, 0, 0, 0, 0, 0}}; cal = s; } say("Back to the numbers of this file. S makes it last."); break;
    case 't':
      sayName(pick); REMOTE.print(F(" moves ")); REMOTE.print(abs((int8_t)pgm_read_byte(&TEST[pick]))); REMOTE.print(F(" degrees: "));
      way(pick); say(". Other way? Send f.");
      middle(pick, (int8_t)pgm_read_byte(&TEST[pick]) * 0.0174533); delay(1200); middle(pick, 0);
      return;
    case 'p': for (int i = 0; i < N; i++) show(i); return;
    case 'S': save(); return;
    case 'o': letGo(); say("Servos off."); return;
    case 'x': standUp(); return;
    default: return;
  }
  middle(pick, 0);
  show(pick);
}

void driveKey(char c) {
  if (c == 'o') { letGo(); say("Servos off."); return; }
  if (mode == STARTING) return;     // one thing after the other
  if (c == 'g') { if (mode == STANDING) halt(); else standUp(); return; }
  if (c == 'c') { slowlyTo(SETTING); return; }
  if (!strchr("wsadqex", c) || !c) return;
  if (mode == LIMP) { say("Servos are off. g: get up, c: setup"); return; }
  if (low) { say("Battery low."); return; }
  if (millis() - heard > 100) { want[0] = want[1] = want[2] = 0; want[3] = 1; }   // after a pause: a new command
  heard = millis();
  if (c == 'w') { want[0] = 1; want[1] = 0; }
  if (c == 's') { want[0] = -1; want[1] = 0; }
  if (c == 'a') { want[2] = 1; want[1] = 0; }
  if (c == 'd') { want[2] = -1; want[1] = 0; }
  if (c == 'q') { want[0] = want[2] = 0; want[1] = 1; }
  if (c == 'e') { want[0] = want[2] = 0; want[1] = -1; }
  if (c == 'x') halt();
  if (want[3] && !walked) { walked = true; tick = 0; now_[3] = 1; }     // the first step since it stood up: begin as in the simulation
}

void checkBattery() {
  static float volts = 0;
  if (BATTERY_PIN < 0) return;
  float v = analogReadMilliVolts(BATTERY_PIN) * ADC_STEP * DIVIDER;
  volts = volts ? volts + 0.02 * (v - volts) : v;           // a jerk of a servo is no empty battery
  if (volts < LOW_BATTERY && !low) { low = true; halt(); say("Battery low: stopped. Charge it."); }
}

void setup() {
  REMOTE.begin(9600);
  bool ready = load();
  startServos();
  for (int i = 0, bad = 0; i < N; i++) if (!answers(i)) { if (!bad++) REMOTE.print(F("No answer from: ")); sayName(i); REMOTE.print(i < N - 1 ? F(" ") : F("\n")); }
  if (ready) standUp();
  else say("New robot: servos off. Hold it in the air and send c for setup, or g to get up.");
  next_ = millis();
}

void loop() {
  if ((long)(millis() - next_) < 0) return;
  next_ += 20;                      // 50 times a second
  if ((long)(millis() - next_) > 100) next_ = millis();     // it was busy with something else: do not hurry after it
#if PHONE
  if (phone.stopped()) { halt(); heard = millis() - 1000; }      // before every letter that waits
  phone.tell(mode == SETTING ? 'c' : mode == LIMP ? 'o' : mode == STARTING ? 'u' : low ? 'b' : want[3] ? 'w' : 's', BATTERY_PIN < 0 ? 0 : analogReadMilliVolts(BATTERY_PIN) * ADC_STEP * DIVIDER);
#endif
  while (REMOTE.available()) if (mode == SETTING) setupKey(REMOTE.read()); else driveKey(REMOTE.read());
  if (mode == SETTING) {               // a number needs no Enter: a short pause will do
    static byte quiet = 0;
    quiet = number < 0 ? 0 : quiet + 1;
    if (quiet > 25) choose();
  }
  if (mode == STARTING && after == SETTING) { starting(); return; }
  if (mode == LIMP || mode == SETTING) return;
  if (mode == STARTING) { starting(); return; }
  checkBattery();
  if (STOP_AFTER && want[3] && millis() - heard > STOP_AFTER) { halt(); say("No command: stopped."); }
  if (walked) for (int k = 0; k < 4; k++) now_[k] += constrain(want[k] - now_[k], -0.05, 0.05);
  float t = tick * 0.02, a = 6.2831853 * fmod(FREQ * t, 1.0);
  if (walked) tick++;
  float ramp = (t < 0.4 ? t / 0.4 : 1) * now_[3];
  float wave[5] = {1, sin(a), cos(a), sin(2 * a), cos(2 * a)};
  float e[4] = {1, now_[0] - 1, now_[1], now_[2] * (1 - 0.6f * fabs(now_[0]))};   // turns less sharply while it also walks
  int16_t mix[BLOCKS][5];           // whole numbers: float sums over all tables would take an Uno most of its 20 ms
  for (int c = 0; c < BLOCKS; c++) for (int h = 0; h < 5; h++) mix[c][h] = lround(8192 * ramp * e[c] * wave[h]);
  float u[N];
  for (int i = 0; i < N; i++) {
    int32_t s = 0;
    for (int c = 0; c < BLOCKS; c++) for (int h = 0; h < 5; h++) if (mix[c][h]) s += (int32_t)mix[c][h] * table(&GAIT[c][h][i]);
    u[i] = (table(&HOME_[i]) + s / 8192.0) * UNIT;
    u[i] = constrain(u[i], table(&LOW_[i]) * UNIT, table(&HIGH_[i]) * UNIT);
  }
  sendAll(u, N);
  memcpy(was, u, sizeof(was));
}
