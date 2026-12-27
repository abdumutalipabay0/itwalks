// JSON, read as it comes and written into a fixed buffer. Nothing is kept: a robot file with its picture is larger than the memory of the chip.
//   j.open('{'); while (j.key()) if (j.is("name")) j.text(name, sizeof(name)); else j.skip();
#pragma once
#include <math.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

class Json {
 public:
  typedef int (*More)(void *from, char *to, int most);      // the next piece of the text; 0 = that was all
  Json(More more, void *from) : more_(more), from_(from) {}
  Json(const char *text) : at_(text), end_(text + strlen(text)) {}

  bool bad = false;                          // something was no JSON. From then on every loop ends
  char name[24] = "";                        // the key that key() found
  bool is(const char *what) const { return !strcmp(name, what); }

  bool open(char bracket) {                  // { or [
    if (blank() != bracket || deep_ >= 31) return fail();
    take();
    first_ |= 1u << ++deep_;
    return true;
  }
  bool key() {                               // is there another key in this object? Then its value comes next
    if (!another('}')) return false;
    if (blank() != '"') return fail();
    text(name, sizeof(name));
    if (blank() != ':') return fail();
    take();
    return !bad;
  }
  bool item() { return another(']'); }       // is there another value in this list?
  bool quoted() { return blank() == '"'; }    // a text comes next
  bool list() { return blank() == '['; }      // a list

  float number(float otherwise = NAN) {      // true is 1, false is 0, null and a text are `otherwise`
    char c = blank(), word[32];
    if (c == '"') { skip(); return otherwise; }
    if (c == '{' || c == '[') { skip(); return otherwise; }
    int n = 0;
    while ((c = peek()) && strchr("+-.0123456789eEtrufalsn", c)) { if (n < 31) word[n++] = c; take(); }
    word[n] = 0;
    if (!strcmp(word, "true")) return 1;
    if (!strcmp(word, "false")) return 0;
    if (!strcmp(word, "null")) return otherwise;
    char *rest;
    float v = strtof(word, &rest);
    if (!n || *rest || !isfinite(v)) { fail(); return otherwise; }
    return v;
  }
  int text(char *to, int size) {             // -> how long it was. What does not fit is left out, never half a letter
    int n = 0, all = 0;
    if (size) *to = 0;
    if (blank() != '"') { skip(); return -1; }
    take();
    for (;;) {
      unsigned c = (uint8_t)peek();
      if (!c) { fail(); return -1; }
      take();
      if (c == '"') break;
      char bytes[5] = {(char)c, 0, 0, 0, 0};
      int k = 1;
      if (c == '\\') {
        c = (uint8_t)peek(); take();
        const char *from = "nrtbf\"\\/", *hit = c ? strchr(from, c) : 0;
        if (hit) bytes[0] = "\n\r\t\b\f\"\\/"[hit - from];
        else if (c == 'u') {
          unsigned u = hex4();
          if (u >= 0xD800 && u < 0xDC00 && peek() == '\\') { take(); take(); u = 0x10000 + ((u - 0xD800) << 10) + (hex4() - 0xDC00); }
          k = utf8(u, bytes);
        } else { fail(); return -1; }
      } else if (c >= 0xC0)                  // the rest of this letter
        for (int more = c >= 0xF0 ? 3 : c >= 0xE0 ? 2 : 1; more-- && (peek() & 0xC0) == 0x80; take()) bytes[k++] = peek();
      if (all == n && n + k < size) { memcpy(to + n, bytes, k); n += k; to[n] = 0; }
      all += k;
    }
    return all;
  }
  void skip() {                              // any value
    char c = blank();
    if (c == '"') { text(0, 0); return; }
    if (c != '{' && c != '[') { number(); return; }
    int depth = 0;
    do {
      c = blank();
      if (!c) { fail(); return; }
      if (c == '"') { text(0, 0); continue; }
      if (c == '{' || c == '[') depth++;
      if (c == '}' || c == ']') depth--;
      take();
    } while (depth && !bad);
  }
  bool over() { return !bad && !blank(); }   // nothing comes any more

 private:
  More more_ = 0; void *from_ = 0;
  const char *at_ = 0, *end_ = 0;
  char part_[1024];
  uint32_t first_ = 0; int deep_ = 0;
  bool fail() { bad = true; return false; }
  char peek() {
    if (bad) return 0;
    if (at_ == end_) {
      int n = more_ ? more_(from_, part_, sizeof(part_)) : 0;
      if (n <= 0) return 0;
      at_ = part_; end_ = part_ + n;
    }
    return *at_;
  }
  void take() { if (peek()) at_++; }
  char blank() { char c; while ((c = peek()) == ' ' || c == '\n' || c == '\r' || c == '\t') take(); return c; }
  bool another(char close) {
    char c = blank();
    bool first = first_ >> deep_ & 1;
    if (bad || !c) return fail();
    if (c == close) { take(); first_ &= ~(1u << deep_); deep_--; return false; }
    if (!first) { if (c != ',') return fail(); take(); }
    first_ &= ~(1u << deep_);
    return true;
  }
  unsigned hex4() {
    unsigned u = 0;
    for (int i = 0; i < 4; i++) {
      char c = peek() | 32;
      if (!(c >= '0' && c <= '9') && !(c >= 'a' && c <= 'f')) { fail(); return '?'; }
      u = u * 16 + (c <= '9' ? c - '0' : c - 'a' + 10); take();
    }
    return u;
  }
  static int utf8(unsigned u, char *b) {
    if (u < 0x80) { b[0] = u; return 1; }
    if (u < 0x800) { b[0] = 0xC0 | u >> 6; b[1] = 0x80 | (u & 63); return 2; }
    if (u < 0x10000) { b[0] = 0xE0 | u >> 12; b[1] = 0x80 | (u >> 6 & 63); b[2] = 0x80 | (u & 63); return 3; }
    b[0] = 0xF0 | u >> 18; b[1] = 0x80 | (u >> 12 & 63); b[2] = 0x80 | (u >> 6 & 63); b[3] = 0x80 | (u & 63); return 4;
  }
};

class Text {                                 // what is written, in a buffer of somebody else. Too long: the end is missing, and `full` says so
 public:
  char *all; int n = 0, size; bool full = false;
  Text(char *to, int size_) : all(to), size(size_) { *to = 0; }
  void clear() { n = 0; full = false; *all = 0; }
  void add(const char *form, ...) __attribute__((format(printf, 2, 3))) {
    va_list a; va_start(a, form);
    int k = vsnprintf(all + n, size - n, form, a);
    va_end(a);
    if (k < 0 || k >= size - n) { full = true; n = strlen(all); } else n += k;
  }
  void quoted(const char *s) {
    add("\"");
    for (; *s; s++) {
      uint8_t c = *s;
      int more = c < 0x80 ? 0 : c >= 0xC2 && c < 0xE0 ? 1 : c >= 0xE0 && c < 0xF0 ? 2 : c >= 0xF0 && c < 0xF5 ? 3 : -1, k = 1;
      while (k <= more && ((uint8_t)s[k] & 0xC0) == 0x80) k++;
      if (more > 1 && k > 1) { uint8_t d = s[1]; if ((c == 0xE0 && d < 0xA0) || (c == 0xED && d > 0x9F) || (c == 0xF0 && d < 0x90) || (c == 0xF4 && d > 0x8F)) k = 0; }
      if (c == '"' || c == '\\') add("\\%c", c);
      else if (c < 32) add("\\u%04x", c);
      else if (k != more + 1) add("?");        // half a letter, or one of another alphabet: a browser hangs up on a message with it, and would never get another state
      else { add("%.*s", k, s); s += more; }
    }
    add("\"");
  }
  void number(float v, int digits = 2) {     // 1.50 is 1.5, and what is no number is null
    if (!isfinite(v)) { add("null"); return; }
    char s[24];
    int k = snprintf(s, sizeof(s), "%.*f", digits, (double)v);
    if (digits) { while (s[k - 1] == '0') k--; if (s[k - 1] == '.') k--; s[k] = 0; }
    add("%s", !strcmp(s, "-0") ? "0" : s);
  }
};
