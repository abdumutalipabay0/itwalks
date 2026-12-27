// dog-MG996R: walking gait found by itwalks. 12 servos, 2.56 steps per second.
// Board: an ESP32.
// The signal wires of the servos go straight to the pins of the board (list PINS below, joint 0 first; p shows them). Plus and minus of the servos
// go to their own supply, not to the 5 V pin of the board, and its minus also to a ground pin of the board.
// Library: "Servo", which comes with the Arduino IDE. An ESP32 or a Pico needs none. With a PCA9685 servo board instead: walk ... --board pca9685
// The middle of each servo, in the angles of robot.xml: FL_roll 0, FL_thigh 0, FL_knee -20, FR_roll 0, FR_thigh 0, FR_knee -20, RL_roll 0, RL_thigh 0, RL_knee -20, RR_roll 0, RR_thigh 0, RR_knee -20 degrees.
// The horns, turned from the corners of a square, seen from above with the long end of the servo to the left, as on the jig: ROLL 0, HIP L +20, HIP R -20, KNEE L -31, KNEE R +31 degrees, counterclockwise.
//
// FIRST RUN: hold the robot up, feet in the air, and open the Serial Monitor (9600 baud). Nothing moves until you ask.
// A servo that gets its first pulse jumps to it at full speed, wherever it stood before. No program can prevent that: keep your fingers away. Send
//   c  setup: every joint goes to its middle, one servo after another: the angles above, not the standing pose. Screw the horns on so that the legs match.
//      Then, always for the chosen servo:
//      5 (and Enter)  choose servo 5      n  the next one      + -  turn it by half a degree      f  reverse it
//      t  test: it moves, and the monitor says which way it should go      p  list all
//      S  save for good      R  forget all trims and directions      x  leave setup
//   g  get up: the servos go on one after the other with the legs folded, then it stands up slowly. After 6 s it waits for a command.
//      Hold the dog by its body until all legs are folded, its feet just off the floor, then set it down.
//      It never does this by itself, only when you ask. If you want that: STAND_ALONE below.
//   l  lie down: slowly, then all servos off. By itself after a minute without a command (REST_AFTER) and on a low battery: standing heats the knees as much as walking
//   o  all servos off, at any time. A standing dog falls down then: rather l
//
// PHONE: this one is for an ESP32 (the usual board: DevKit with a WROOM-32 module). It opens its own WiFi: name and password below.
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
const char WIFI_NAME[] = "dog-MG996R";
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
const unsigned long REST_AFTER = 60000;   // ms without a command until it lies down; 0 = never
const int SERVO_PAUSE = 200;              // ms between two servos when they are switched on: all at once would pull the supply down
const float SLOW = 0.7;                   // rad/s: no servo turns faster while it stands up. Does the board still restart then? A smaller number, and a stronger supply
// Low battery: battery plus - 30k resistor - this pin - 10k resistor - ground. With WiFi on only the pins 32 to 39 can measure: BATTERY_PIN = 34. -1 = not connected
const int BATTERY_PIN = 34;        // no resistors there? Write -1
const float LOW_BATTERY = 9.9;           // volts; 3S LiPo 2200 mAh, 3.3 V for each cell. For another battery: write its own number
const float DIVIDER = 4;                  // battery volts for each volt at the pin
#if defined(ESP32)
const float ADC_STEP = 3.3 / 4095;
#elif defined(__AVR__) || defined(ARDUINO_ARCH_RENESAS)
const float ADC_STEP = 5.0 / 1023;
#else
const float ADC_STEP = 3.3 / 1023;
#endif

float batteryVolts() {
#if defined(ESP32)
  return analogReadMilliVolts(BATTERY_PIN) / 1000.0 * DIVIDER;       // corrected with what the factory measured: the raw number of this chip is not a straight line
#else
  return analogRead(BATTERY_PIN) * ADC_STEP * DIVIDER;
#endif
}

const int N = 12;
const char NAMES[] PROGMEM = "FL_roll FL_thigh FL_knee FR_roll FR_thigh FR_knee RL_roll RL_thigh RL_knee RR_roll RR_thigh RR_knee ";
// Tables in units of 0.0001 rad. One column per joint, in the order of NAMES.
const int16_t HOME_[N] PROGMEM = {-720, 508, 2570, 720, 508, 2570, -720, 508, 2570, 720, 508, 2570};      // standing
const int16_t FIRST_[N] PROGMEM = {-1200, 5585, -9774, 1200, 5585, -9774, -1200, 5585, -9774, 1200, 5585, -9774};     // so the servos are switched on: with four legs or more as low as they can bring the body, feet in their places
const int16_t LOW_[N] PROGMEM  = {-2443, -5585, -9774, -2443, -5585, -9774, -2443, -5585, -9774, -2443, -5585, -9774};
const int16_t HIGH_[N] PROGMEM = {2443, 5585, 9774, 2443, 5585, 9774, 2443, 5585, 9774, 2443, 5585, 9774};
const int8_t TEST[N] PROGMEM = {14, 30, 30, 14, 30, 30, 14, 30, 30, 14, 30, 30};      // degrees that t moves a joint
const int BLOCKS = 4;
// Rows: offset, sin, cos, sin of the double angle, cos of the double angle.
// First block: walking forward. Then what the stick adds to it: forward (counted from full speed), side, turn.
const int16_t GAIT[BLOCKS][5][N] PROGMEM = {
 {
  {-1049, -24, 2015, 1049, -24, 2015, -813, 1571, 406, 813, 1571, 406},
  {-44, 622, 316, -44, -622, -316, -133, -477, -54, -133, 477, 54},
  {-364, -271, 1531, -364, 271, -1531, 46, 316, -1151, 46, -316, 1151},
  {-10, 94, 167, 10, 94, 167, -19, -70, 31, 19, -70, 31},
  {-260, 42, -100, 260, 42, -100, -200, -121, -133, 200, -121, -133},
 },
 {
  {-272, 1871, -2505, 272, 1871, -2505, -277, 1564, -1862, 277, 1564, -1862},
  {-93, 544, 310, -93, -544, -310, -86, -389, -400, -86, 389, 400},
  {184, 392, 232, 184, -392, -232, 211, -245, -317, 211, 245, 317},
  {-1, 101, 119, 1, 101, 119, -1, -10, -95, 1, -10, -95},
  {-7, 0, -26, 7, 0, -26, -4, -130, -190, 4, -130, -190},
 },
 {
  {-754, 402, -1068, -754, -401, 1063, 319, 0, -390, 319, 0, 386},
  {-568, 83, -589, 569, 83, -589, 698, -333, 409, -698, -333, 408},
  {-590, -4, -461, 590, -3, -462, 241, -176, -270, -241, -176, -269},
  {-141, 43, -93, -141, -43, 93, 20, -4, 45, 20, 5, -45},
  {46, -11, 49, 46, 11, -49, 253, -104, 190, 253, 104, -190},
 },
 {
  {-924, 113, -22, -924, -114, 27, -36, -167, 483, -36, 166, -479},
  {-292, -74, -506, 292, -73, -504, -471, 206, -100, 471, 206, -102},
  {-550, 33, -381, 550, 35, -380, -639, 394, -220, 638, 393, -221},
  {-122, 1, -137, -122, -2, 137, -64, 25, -16, -64, -25, 17},
  {0, -4, 5, 0, 4, -5, -270, 127, -64, -270, -127, 65},
 },
};
const float UNIT = 0.0001, FREQ = 2.5588;

const bool SET_UP = false;         // true: the numbers below are already right for your robot
struct Setup { uint16_t id; int8_t dir[N], trim[N]; };     // trim in half degrees
const bool STAND_ALONE = false;    // true: once a setup is saved, the dog stands up as soon as it gets power. Then: floor, legs free, hands away
#define LONGER_PULSE 1             // a longer pulse turns the shaft counterclockwise, seen from its end. Your first servo goes the wrong way in the test (t)? Then all do: write -1
const int8_t WAY[N] = {LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, -LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE};      // from the drawing: how each servo sits
Setup cal = {63679u, {LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE, -LONGER_PULSE, -LONGER_PULSE, -LONGER_PULSE, LONGER_PULSE},
                 {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}};

#define say(text) REMOTE.println(F(text))
int16_t table(const int16_t *p) { return (int16_t)pgm_read_word(p); }
float angle(int i, float rad) { return cal.dir[i] * rad + cal.trim[i] * 0.00872665; }     // of the servo, from its middle

// Signal wire of joint 0, 1, 2...
#if defined(__AVR_ATmega328P__) || defined(__AVR_ATmega4809__) || defined(ARDUINO_ARCH_RENESAS)      // Uno, Nano
const byte PINS[] = {2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, A1};
#elif defined(__AVR_ATmega2560__)      // Mega
const byte PINS[] = {2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34};
#elif defined(CONFIG_IDF_TARGET_ESP32)      // ESP32
const byte PINS[] = {13, 18, 19, 23, 25, 26, 27, 32, 33, 4, 16, 17, 14};
#elif defined(ARDUINO_ARCH_RP2040) || defined(ARDUINO_ARCH_MBED_RP2040)      // Pico
const byte PINS[] = {2, 3, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 21};
#else
#error "This sketch does not know the pins of your board. Delete this line and write them here, one for each joint."
const byte PINS[] = {};
#endif
static_assert(sizeof(PINS) >= N, "This board has not enough free pins for all servos. Take a bigger one, or a PCA9685 servo board: walk ... --board pca9685");
const float US_PER_RAD = 636.6;   // 500-2500 us over 180 degrees. A 270 degree servo: 424.4. Test (t) and measure the angle
const int PULSE_MIN = 600, PULSE_MAX = 2400;   // us. If a servo hums at the end of its way, bring these closer to 1500
bool on[N];                       // which servos get pulses
#if defined(ESP32)                // the chip makes the pulses itself: 65536 steps in 20 ms
void sendPulse(int i, float us) {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  if (!on[i]) ledcAttach(PINS[i], 50, 16);
  ledcWrite(PINS[i], lround(us * 3.2768));
#else
  if (!on[i]) { ledcSetup(i, 50, 16); ledcAttachPin(PINS[i], i); }
  ledcWrite(i, lround(us * 3.2768));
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
  for (int i = 0; i < count; i++) { sendPulse(i, constrain(1500 + angle(i, rad[i]) * US_PER_RAD, PULSE_MIN, PULSE_MAX)); on[i] = true; }
}

enum { LIMP, STANDING, SETTING, STARTING, LYING };
byte mode = LIMP, after = LIMP;    // after: the mode in which STARTING ends
byte on_ = 0;                      // so many servos are switched on
int waits = 0;                     // steps since the last one was, or since they began to move together
float was[N];                      // where the servos were sent last: from there they move slowly
bool walked = false, low = false, toBed = false;     // toBed: it lies down as soon as it stands still
float want[4] = {0, 0, 0, 0};      // the stick: forward, side, turn, go
float now_[4] = {1, 0, 0, 0};      // the stick as the legs feel it: a command takes effect over 0.4 s
unsigned long idle = 0, heard = 0, next_ = 0, tick = 0;

void sayName(int i) {
  char c;
  for (const char *p = NAMES; (c = pgm_read_byte(p)); p++) {
    if (c == ' ') i--;
    else if (i == 0) REMOTE.write(c);
  }
}

void way(int i) {                  // where the test move should go, seen from the robot
  switch (i) {
    case 0:    case 6: REMOTE.print(F("the foot goes left and up")); break;
    case 1:    case 4:    case 7:    case 10: REMOTE.print(F("the foot goes back")); break;
    case 2:    case 5:    case 8:    case 11: REMOTE.print(F("the foot goes back and down")); break;
    case 3:    case 9: REMOTE.print(F("the foot goes left")); break;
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
  walked = low = toBed = false;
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
  for (int i = 0; i < N; i++) { u[i] = (after == STANDING ? table(&HOME_[i]) * UNIT : after == LYING ? table(&FIRST_[i]) * UNIT : 0) - was[i]; most = max(most, (float)fabs(u[i])); }
  float s = min(waits * 0.02 * SLOW / 1.5 / most, 1.0);
  for (int i = 0; i < N; i++) u[i] = was[i] + u[i] * s * s * (3 - 2 * s);
  sendAll(u, N);
  if (s < 1) return;
  memcpy(was, u, sizeof(was));
  if (after == LYING) { letGo(); say("It lies. Servos are off. g: get up, c: setup"); return; }
  mode = after; idle = millis();
  if (mode == STANDING) say("Standing. Waiting for a command.");
  else { say("Setup. All joints in the middle. Horns as on the jig: ROLL 0, HIP L +20, HIP R -20, KNEE L -31, KNEE R +31 degrees."); show(pick);
    if (BATTERY_PIN >= 0) { REMOTE.print(F("Battery ")); REMOTE.print((long)(batteryVolts() * 1000)); REMOTE.println(F(" mV. Your multimeter says something else? Correct DIVIDER.")); } }
}

void save() {
#ifdef NO_EEPROM
  say("This board cannot save. Paste this over the old line, and set SET_UP to true:");
  REMOTE.print(F("Setup cal = {63679u, {"));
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
    case 'R': for (int i = 0; i < N; i++) { cal.dir[i] = WAY[i]; cal.trim[i] = 0; } say("All forgotten. S makes it last."); break;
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
  idle = millis();
  if (c == 'l') { if (mode == STANDING) { halt(); toBed = true; } return; }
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
  float v = batteryVolts();
  volts = volts ? volts + 0.02 * (v - volts) : v;           // a jerk of a servo is no empty battery
  if (volts < LOW_BATTERY && !low) { low = toBed = true; halt(); say("Battery low: it lies down. Charge it."); }
}

void setup() {
  REMOTE.begin(9600);
  bool ready = load();
  startServos();
  for (int i = 0, bad = 0; i < N; i++) if (!answers(i)) { if (!bad++) REMOTE.print(F("No answer from: ")); sayName(i); REMOTE.print(i < N - 1 ? F(" ") : F("\n")); }
  if (ready && STAND_ALONE) standUp();
  else if (ready) say("Servos are off. g: get up, c: setup");
  else say("New robot: servos off. Hold it in the air and send c for setup, or g to get up.");
  next_ = millis();
}

void loop() {
  if ((long)(millis() - next_) < 0) return;
  next_ += 20;                      // 50 times a second
  if ((long)(millis() - next_) > 100) next_ = millis();     // it was busy with something else: do not hurry after it
#if PHONE
  if (phone.stopped()) { halt(); heard = millis() - 1000; }      // before every letter that waits
  phone.tell(mode == SETTING ? 'c' : mode == LIMP ? 'o' : mode == STARTING ? after == LYING ? 'l' : 'u' : low ? 'b' : want[3] ? 'w' : 's', BATTERY_PIN < 0 ? 0 : batteryVolts());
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
  if (want[3]) { idle = millis(); toBed = false; }
  if (REST_AFTER && millis() - idle > REST_AFTER) toBed = true;
  if (toBed && now_[3] < 0.01) { toBed = false; slowlyTo(LYING); return; }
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
