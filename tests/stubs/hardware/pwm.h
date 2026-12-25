#pragma once
#include "../Arduino.h"
// The pulse maker of a Raspberry Pi Pico: 8 pairs, and pins 16 apart share one half of a pair, so they always get the same pulse
enum { GPIO_FUNC_PWM = 4 };
extern float level[8][2], divider_[8]; extern int top[8]; extern bool running[8], given[30];
inline int pwm_gpio_to_slice_num(int pin) { return pin / 2 % 8; }
inline void pwm_out(int slice) { for (int p = 0; p < 30; p++) if (given[p] && p / 2 % 8 == slice) drive(on_pin(p), running[slice] && top[slice] == 19999 ? level[slice][p % 2] * divider_[slice] * 1e6 / 133e6 : 0); }
inline void pwm_set_clkdiv(int s, float d) { divider_[s] = d; } inline void pwm_set_wrap(int s, int w) { top[s] = w; } inline void pwm_set_enabled(int s, bool on) { running[s] = on; }
inline void gpio_set_function(int pin, int f) { given[pin] = f == GPIO_FUNC_PWM; }
inline void pwm_set_gpio_level(int pin, int v) { level[pin / 2 % 8][pin % 2] = v; pwm_out(pin / 2 % 8); }
