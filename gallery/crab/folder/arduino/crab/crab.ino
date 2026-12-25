// crab: walking gait found by itwalks. 12 servos, 1.54 steps per second.
// Boards: any Arduino or ESP32, plus 1 PCA9685 servo driver.
// Library: "Adafruit PWM Servo Driver Library". Servos need their own supply, not the Arduino's pin.
// Joint number i goes to channel i.
// The middle of each servo, in the angles of robot.xml: front_hip_L -10, front_knee_L 15, front_hip_R -10, front_knee_R 15, mid_hip_L -10, mid_knee_L 15, mid_hip_R -10, mid_knee_R 15, back_hip_L -10, back_knee_L 15, back_hip_R -10, back_knee_R 15 degrees.
//
// FIRST RUN: hold the robot up, feet in the air, and open the Serial Monitor (9600 baud). Nothing moves until you ask. Send
//   c  setup: every joint goes to its middle, one leg after another: the angles above, not the standing pose. Screw the horns on so that the legs match.
//      Then, always for the chosen servo:
//      5 (and Enter)  choose servo 5      n  the next one      + -  turn it by half a degree      f  reverse it
//      t  test: it moves, and the monitor says which way it should go      p  list all      k  measure the clock (see PWM_CLOCK)
//      S  save for good      R  forget all trims and directions      x  leave setup
//   g  get up: stand and wait for a command. Once a setup is saved, the robot does this by itself when it gets power.
//   o  all servos off
//
// REMOTE CONTROL: the same Serial Monitor, or a Bluetooth serial module such as an HC-05 on the same serial port (unplug it
// while you upload). One letter is one command:
//   w  forward
//   s  back
//   x  stop and stand
// This robot did not learn to turn or step sideways.
// It stops by itself: when no command came for a while (STOP_AFTER), and on a low battery (BATTERY_PIN).
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>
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
#define REMOTE Serial              // where the commands come from; Serial2, say, if a Bluetooth module sits there

const unsigned long STOP_AFTER = 5000;    // ms without a command until it stops; 0 = walk until x
const int LEG_PAUSE = 250;                // ms between two legs when the servos start: all at once would pull the supply down
// Low battery: battery plus - 10k resistor - this pin - 10k resistor - ground. Example: BATTERY_PIN = A0. -1 = not connected
const int BATTERY_PIN = -1;
const float LOW_BATTERY = 4.0;           // volts; 4 AA NiMH cells, 1.0 V for each cell. For another battery: write its own number
const float DIVIDER = 2;                  // battery volts for each volt at the pin
#if defined(ESP32)
const float ADC_STEP = 3.3 / 4095;
#elif defined(__AVR__) || defined(ARDUINO_ARCH_RENESAS)
const float ADC_STEP = 5.0 / 1023;
#else
const float ADC_STEP = 3.3 / 1023;
#endif

const int N = 12;
const char NAMES[] PROGMEM = "front_hip_L front_knee_L front_hip_R front_knee_R mid_hip_L mid_knee_L mid_hip_R mid_knee_R back_hip_L back_knee_L back_hip_R back_knee_R ";
const byte LEG_END[] = {2, 4, 6, 8, 10, 12};       // the servos start in these groups
// Tables in units of 0.0001 rad. One column per joint, in the order of NAMES.
const int16_t HOME_[N] PROGMEM = {1745, -2618, 1745, -2618, 1745, -2618, 1745, -2618, 1745, -2618, 1745, -2618};      // standing
const int16_t LOW_[N] PROGMEM  = {-6109, -6981, -6109, -6981, -6109, -6981, -6109, -6981, -6109, -6981, -6109, -6981};
const int16_t HIGH_[N] PROGMEM = {6109, 6981, 6109, 6981, 6109, 6981, 6109, 6981, 6109, 6981, 6109, 6981};
const int8_t TEST[N] PROGMEM = {30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30};      // degrees that t moves a joint
const int BLOCKS = 4;
// Rows: offset, sin, cos, sin of the double angle, cos of the double angle.
// First block: walking forward. Then what the stick adds to it: forward (counted from full speed), side, turn.
const int16_t GAIT[BLOCKS][5][N] PROGMEM = {
 {
  {-93, 297, 216, -415, -174, 607, 241, -443, -93, 297, 216, -415},
  {1873, -953, -1697, 778, -1941, 735, 1944, -770, 1873, -953, -1697, 778},
  {-337, -2452, 612, -2707, 140, 2157, -405, 2352, -337, -2452, 612, -2707},
  {-71, -98, 5, 287, 43, -325, -173, 121, -71, -98, 5, 287},
  {192, 34, -170, 102, 119, 11, 198, 41, 192, 34, -170, 102},
 },
 {
  {18, 40, -620, 276, 22, 38, -621, 276, 18, 40, -620, 276},
  {-764, 735, 435, -129, 863, -965, -534, 320, -764, 735, 435, -129},
  {650, -2514, -301, -2564, -691, 2602, 283, 1875, 650, -2514, -301, -2564},
  {26, -152, 10, 295, 21, -293, 28, 2, 26, -152, 10, 295},
  {-106, 170, 50, 14, -60, 72, -80, 196, -106, 170, 50, 14},
 },
 {
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
 },
 {
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
 },
};
const float UNIT = 0.0001, FREQ = 1.5375;

const bool SET_UP = false;         // true: the numbers below are already right for your robot
struct Setup { uint16_t id; int8_t dir[N], trim[N]; };     // trim in half degrees
Setup cal = {32419u, {1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1},
                 {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}};

#define say(text) REMOTE.println(F(text))
int16_t table(const int16_t *p) { return (int16_t)pgm_read_word(p); }
float angle(int i, float rad) { return cal.dir[i] * rad + cal.trim[i] * 0.00872665; }     // of the servo, from its middle

const float US_PER_RAD = 636.6;   // 500-2500 us over 180 degrees. A 270 degree servo: 424.4. Test (t) and measure the angle
const int PULSE_MIN = 600, PULSE_MAX = 2400;   // us. If a servo hums at the end of its way, bring these closer to 1500
// The clock of each PCA9685 should be 25 MHz, but real ones run at 23 to 27, and all pulses are wrong by as much. To measure it: setup,
// choose a servo of that board, wire from its signal pin to CLOCK_PIN, send k. Write the number it prints here and upload again.
const float PWM_CLOCK[] = {25.0e6};
const int CLOCK_PIN = 2;
Adafruit_PWMServoDriver board[] = {Adafruit_PWMServoDriver(0x40)};
float tickUs(int b) { return floor(PWM_CLOCK[b] / 204800 + 0.5) * 1e6 / PWM_CLOCK[b]; }      // length of one of 4096 ticks at 50 Hz
void servosOff() { for (int i = 0; i < N; i++) board[i / 16].setPWM(i % 16, 0, 4096); }      // no pulse: the servo lets go
void startServos() {
  for (int b = 0; b < 1; b++) { board[b].begin(); board[b].setOscillatorFrequency(PWM_CLOCK[b]); board[b].setPWMFreq(50); }
  Wire.setClock(400000);          // the usual 100 kHz is too slow for many servos
  servosOff();
}
bool answers(int i) { Wire.beginTransmission(0x40 + i / 16); return Wire.endTransmission() == 0; }
void sendAll(const float *rad, int count) {       // the first `count` servos; the others stay as they are
  float us[1];
  for (int b = 0; b < 1; b++) us[b] = tickUs(b);
  for (int i = 0; i < count; i++)
    board[i / 16].setPWM(i % 16, 0, lround(constrain(1500 + angle(i, rad[i]) * US_PER_RAD, PULSE_MIN, PULSE_MAX) / us[i / 16]));
}
void measureClock(int i) {
  int b = i / 16;
  float sum = 0, sent = lround(1500 / tickUs(b)) * tickUs(b);
  board[b].setPWM(i % 16, 0, lround(1500 / tickUs(b)));
  pinMode(CLOCK_PIN, INPUT);
  for (int k = 0; k < 20; k++) sum += pulseIn(CLOCK_PIN, HIGH, 50000) / 20.0;
  if (sum < 1200 || sum > 1800) { REMOTE.println(F("No servo pulse on CLOCK_PIN.")); return; }
  REMOTE.print(F("PWM_CLOCK of board ")); REMOTE.print(b); REMOTE.print(F(": ")); REMOTE.println((long)(PWM_CLOCK[b] * sent / sum));
}

enum { LIMP, STANDING, SETTING };
byte mode = LIMP;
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
    case 0:    case 4:    case 8: REMOTE.print(F("the foot goes up and left")); break;
    case 1:    case 5:    case 9: REMOTE.print(F("the foot goes left and up")); break;
    case 2:    case 6:    case 10: REMOTE.print(F("the foot goes up and right")); break;
    case 3:    case 7:    case 11: REMOTE.print(F("the foot goes right and up")); break;
  }
}

void halt() { want[0] = want[1] = want[2] = want[3] = 0; }

void letGo() { servosOff(); halt(); mode = LIMP; }

void switchOn(const float *u) {       // one leg after another
  for (byte k = 0; k < sizeof(LEG_END); k++) { sendAll(u, LEG_END[k]); delay(LEG_PAUSE); }
}

void standUp() {
  if (mode == LIMP) startServos();  // again: a dip of the supply may have reset the servo board or a servo
  float u[N];
  for (int i = 0; i < N; i++) u[i] = table(&HOME_[i]) * UNIT;
  halt();
  walked = low = false;
  now_[0] = 1; now_[1] = now_[2] = now_[3] = 0;
  switchOn(u);
  mode = STANDING;
  next_ = millis();
  say("Standing. Waiting for a command.");
}

void middle(int i, float rad) {    // all joints in the middle, joint i turned by rad
  float u[N];
  for (int k = 0; k < N; k++) u[k] = k == i ? rad : 0;
  if (mode == SETTING) sendAll(u, N); else switchOn(u);
}

int pick = 0, number = -1;
void show(int i) {
  REMOTE.print(i); REMOTE.print(' '); sayName(i);
  REMOTE.print(F("  trim ")); REMOTE.print(cal.trim[i]); REMOTE.println(cal.dir[i] < 0 ? F(" reversed") : F(""));
}

void save() {
#ifdef NO_EEPROM
  say("This board cannot save. Paste this over the old line, and set SET_UP to true:");
  REMOTE.print(F("Setup cal = {32419u, {"));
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
    case 'R': for (int i = 0; i < N; i++) { cal.dir[i] = 1; cal.trim[i] = 0; } say("All forgotten. S makes it last."); break;
    case 't':
      sayName(pick); REMOTE.print(F(" moves ")); REMOTE.print(abs((int8_t)pgm_read_byte(&TEST[pick]))); REMOTE.print(F(" degrees: "));
      way(pick); say(". Other way? Send f.");
      middle(pick, (int8_t)pgm_read_byte(&TEST[pick]) * 0.0174533); delay(1200); middle(pick, 0);
      return;
    case 'p': for (int i = 0; i < N; i++) show(i); return;
    case 'k': measureClock(pick); return;
    case 'S': save(); return;
    case 'o': letGo(); say("Servos off."); return;
    case 'x': standUp(); return;
    default: return;
  }
  middle(pick, 0);
  show(pick);
}

void driveKey(char c) {
  if (c == 'g') { if (mode == STANDING) halt(); else standUp(); return; }
  if (c == 'o') { letGo(); say("Servos off."); return; }
  if (c == 'c') { halt(); middle(0, 0); mode = SETTING; say("Setup. All joints in the middle."); show(pick); return; }
  if (!strchr("wsx", c) || !c) return;
  if (mode == LIMP) { say("Servos are off. g: get up, c: setup"); return; }
  if (low) { say("Battery low."); return; }
  if (millis() - heard > 100) { want[0] = want[1] = want[2] = 0; want[3] = 1; }   // after a pause: a new command
  heard = millis();
  if (c == 'w') { want[0] = 1; want[1] = 0; }
  if (c == 's') { want[0] = -1; want[1] = 0; }
  if (c == 'x') halt();
  if (want[3] && !walked) { walked = true; tick = 0; now_[3] = 1; }     // the first step since it stood up: begin as in the simulation
}

void checkBattery() {
  static float volts = 0;
  if (BATTERY_PIN < 0) return;
  float v = analogRead(BATTERY_PIN) * ADC_STEP * DIVIDER;
  volts = volts ? volts + 0.02 * (v - volts) : v;           // a jerk of a servo is no empty battery
  if (volts < LOW_BATTERY && !low) { low = true; halt(); say("Battery low: stopped. Charge it."); }
}

void setup() {
  REMOTE.begin(9600);
  Wire.begin();
#ifdef WIRE_HAS_TIMEOUT
  Wire.setWireTimeout(3000, true);     // a loose wire must not freeze the legs
#endif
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
  while (REMOTE.available()) if (mode == SETTING) setupKey(REMOTE.read()); else driveKey(REMOTE.read());
  if (mode == SETTING) {               // a number needs no Enter: a short pause will do
    static byte quiet = 0;
    quiet = number < 0 ? 0 : quiet + 1;
    if (quiet > 25) choose();
  }
  if (mode != STANDING) return;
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
}
