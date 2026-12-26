// The sketch with its phone page, in real time: a client of this computer comes in through $PORT. Usage: live SECONDS. Letters on stdin go to the serial port, ! presses the button or lets it go.
// Prints a line whenever the servos got new pulses: the time in ms, and the pulse of every servo, 0 = none. "# stood MS" after setup(). What the sketch says goes to stderr.
#include "Arduino.h"
#include "Wire.h"
#include <csignal>
#include <poll.h>
#include <unistd.h>
unsigned long now_ms = 0; float pulse[64], pin_volts = 0; double real_clock = 25e6, tilt = 0; bool deaf = false, asleep = true, pressed = false;
TwoWire Wire; HardwareSerial Serial, Serial1;
int pins_used[64] = {0}, channel_pin[16] = {0}, channel_bits[16] = {0};
#include SKETCH
int main(int, char **argv) {
  signal(SIGPIPE, SIG_IGN);
  if (getenv("VOLTS")) pin_volts = atof(getenv("VOLTS")) / DIVIDER;
  setvbuf(stdout, NULL, _IOLBF, 0);
  setup();
  printf("# stood %.2f\n", live_ms());
  long last = next_;
  while (live_ms() < 1000 * atof(argv[1])) {
    pollfd in = {0, POLLIN, 0};
    char c;
    if (poll(&in, 1, 0) > 0 && read(0, &c, 1) == 1) { if (c == '!') pressed = !pressed; else Serial.in += c; }
    loop();
    if ((long)next_ != last) {                       // it was a step, not only a look at the clock
      last = next_;
      printf("%.2f", live_ms());
      for (int i = 0; i < N; i++) printf(" %.1f", pulse[i]);
      printf("\n");
    }
    std::this_thread::sleep_for(std::chrono::microseconds(200));
  }
}
