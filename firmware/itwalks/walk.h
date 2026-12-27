// The walk: a sine for every joint, what the stick adds to it, and what the motion sensor adds. The same sum as in controller.py, in degrees.
// tests/test_firmware.py plays both side by side.
#pragma once
#include <math.h>
#include <string.h>

const int MOST = 32;                          // joints
const float RAD = 57.2957795f;

struct Joint {
  char name[32], says[48];                    // FL_knee, front left knee
  float zero, stand, rest, low, high;         // degrees of the joint: where the horn goes on, standing, lying, and how far it may go
  float ratio;                                // turns of the servo for one turn of the joint
  float middle, least, most, travel;          // of its servo: the pulse for `zero`, the shortest, the longest (us), and the degrees between those two. A bus servo: 180, 0, 360, 360
};

struct Robot {
  char name[33], body[12], servo[40];
  uint32_t mark;                              // of the file, so that a page knows whether it has this one
  int n, teeth;                               // joints; teeth of the shaft
  bool bus, known;                            // servos on a serial bus; the file knows the wires
  char board[12];                             // "pca9685", "pins" or "": either
  int8_t plug[MOST], way[MOST];
  float trim[MOST];
  Joint joint[MOST];
  bool lies;                                  // it can lie down by itself. Two legs cannot
  int restAfter;                              // seconds without a command until it does; 0: never
  float low, full, divider; bool guess;       // battery, volts; and battery volts for each volt at the pin. guess: nobody said which battery it is
  float freq, wave[4][5][MOST], gain[MOST][6];
  int blocks;                                 // 1: only forward. 4: forward, then what the stick adds: speed, side, turn
  bool feels;                                 // it needs a motion sensor
  float back, side, turn, yaw;                // how much of each it learned; the front against the x axis of its body, degrees
};

class Walk {
 public:
  float want[4], now[4];                      // the stick: forward, side, turn, go. And as the legs feel it: a command takes effect over 0.4 s
  bool walked;                                // since it stood up
  float pace;                                 // 1: as fast as it learned. Less: the same steps, slower
  void reset() { memset(this, 0, sizeof(*this)); now[0] = pace = 1; }
  void halt() { want[0] = want[1] = want[2] = want[3] = 0; }
  bool still() const { return !want[3] && now[3] < 1e-4f; }

  void step(const Robot &r, const float *lean, float *to) {       // 50 times a second. lean: roll, pitch, heading (rad) and their rates / 10, or 0
    if (want[3] && !walked) { walked = true; time_ = 0; now[3] = 1; }        // the first step: begin as in the simulation
    if (walked) for (int k = 0; k < 4; k++) now[k] += fmaxf(-.05f, fminf(.05f, want[k] - now[k]));
    double t = time_, turns = r.freq * t;
    float a = 6.2831853f * (float)(turns - floor(turns));
    if (walked) time_ += .02 * pace;
    float ramp = (t < .4 ? (float)t / .4f : 1) * now[3];
    float e[4] = {1, now[0] - 1, now[1], now[2] * (1 - .6f * fabsf(now[0]))};      // turns less sharply while it also walks
    float wave[5] = {1, sinf(a), cosf(a), sinf(2 * a), cosf(2 * a)};
    if (lean && (!walked || (r.blocks > 1 && fabsf(e[3]) > .02f))) heading_ = lean[2];     // while it turns, any heading is the right one
    for (int j = 0; j < r.n; j++) {
      float u = 0;
      for (int b = 0; b < r.blocks; b++) for (int h = 0; h < 5; h++) u += e[b] * wave[h] * r.wave[b][h][j];
      u = r.joint[j].stand + ramp * u;
      if (lean) for (int k = 0; k < 6; k++) u += RAD * r.gain[j][k] * fmaxf(-1, fminf(1, k == 2 ? lean[2] - heading_ : lean[k]));
      to[j] = fmaxf(r.joint[j].low, fminf(r.joint[j].high, u));
    }
  }

 private:
  double time_;                               // s
  float heading_;
};
