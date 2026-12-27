// Everybody who talks to the robot: a page over WiFi (HTTP and WebSocket), a program over WiFi, a page or a person over USB. All of them say the same messages.
// Nothing here waits, and the legs never wait for it: they run in a task of their own. It works with the sockets of the chip and with those of a computer (firmware/test).
#pragma once
#if defined(ESP32)
#include <lwip/sockets.h>
#else
#include <arpa/inet.h>
#include <netinet/tcp.h>
#include <sys/socket.h>
#endif
#include <errno.h>
#include <fcntl.h>
#include <new>
#include <strings.h>
#include <unistd.h>
#include "brain.h"
#include "pages.h"

const int LETTERS = 2600;                     // of one message with everything around it
const int GUESTS = 6;                         // lines at the same time, 7 KB each. A browser opens some that it does not use

static void sha1(const char *text, uint8_t *to) {             // only for the handshake of a WebSocket, which wants it
  uint32_t h[5] = {0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0};
  int n = strlen(text), all = (n + 9 + 63) / 64 * 64;
  for (int block = 0; block < all; block += 64) {
    uint32_t w[80], a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
    for (int i = 0; i < 16; i++) {
      w[i] = 0;
      for (int k = 0; k < 4; k++) {
        int at = block + 4 * i + k;
        w[i] = w[i] << 8 | (uint8_t)(at < n ? text[at] : at == n ? 0x80 : at >= all - 4 ? (uint32_t)n * 8 >> 8 * (all - 1 - at) : 0);
      }
    }
    auto turn = [](uint32_t v, int k) { return v << k | v >> (32 - k); };
    for (int i = 16; i < 80; i++) w[i] = turn(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    for (int i = 0; i < 80; i++) {
      uint32_t f = i < 20 ? ((b & c) | (~b & d)) + 0x5A827999 : i < 40 ? (b ^ c ^ d) + 0x6ED9EBA1 : i < 60 ? ((b & c) | (b & d) | (c & d)) + 0x8F1BBCDC : (b ^ c ^ d) + 0xCA62C1D6;
      uint32_t t = turn(a, 5) + f + e + w[i];
      e = d; d = c; c = turn(b, 30); b = a; a = t;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e;
  }
  for (int i = 0; i < 20; i++) to[i] = h[i / 4] >> (24 - 8 * (i % 4));
}

static int nameFor(uint8_t *p, int n, int size) {             // whatever name a phone asks for: it is this robot. So its page opens by itself when the phone joins the WiFi. -> length of the answer, 0: none
  if (n < 17 || p[2] & 0x80 || p[4] || p[5] != 1) return 0;
  int at = 12;
  while (at < n && p[at]) at += p[at] + 1;
  at += 5;
  if (at > n || at + 16 > size) return 0;
  bool four = p[at - 4] == 0 && p[at - 3] == 1;               // an IPv4 address was asked for. Everything else gets an empty answer
  p[2] = 0x84 | (p[2] & 1); p[3] = 0;
  p[6] = 0; p[7] = four; p[8] = p[9] = p[10] = p[11] = 0;
  if (!four) return at;
  const uint8_t a[] = {0xC0, 12, 0, 1, 0, 1, 0, 0, 0, 30, 0, 4, 192, 168, 4, 1};
  memcpy(p + at, a, sizeof(a));
  return at + sizeof(a);
}

class Link {
 public:
  int port = 80, names = 0;                                   // names: port of the name server, 0: none
  void (*print)(int which, const char *text, int n) = 0;      // to the USB cable. A board can have two of them

  Link(Brain &b, Hardware &h, void (*lock)(), void (*unlock)()) : brain(b), hw(h), hold(lock), free_(unlock) {}

  bool open() {
    close_();
    door = listen_(SOCK_STREAM, port);
    if (names) namesDoor = listen_(SOCK_DGRAM, names);
    return door >= 0;
  }
  bool isOpen() const { return door >= 0; }
  void close_() {
    for (Guest *&g : guest) if (g) leave(g);
    if (door >= 0) ::close(door);
    if (namesDoor >= 0) ::close(namesDoor);
    door = namesDoor = -1;
  }

  void letter(int which, char c) {                            // one letter came over USB
    Cable &k = cable[which];
    if (c != '\n' && c != '\r') { if (k.n < LETTERS - 1) k.line[k.n++] = c; else k.over = true; return; }
    k.line[k.n] = 0;
    if (k.n && !k.over) {
      hold(); Text t(answer, sizeof(answer)); brain.watch = -1; brain.far = false; brain.hear(k.line, t, true); free_();
      if (k.line[0] == '{') { k.last = hw.ms(); k.listens = true; if (brain.watch >= 0) k.hz = brain.watch; }
      if (t.n) { t.add("\n"); print(which, answer, t.n); }
    }
    k.n = 0; k.over = false;
  }

  void turn() {                                               // look at everybody once
    now = hw.ms();
    if (door >= 0) {
      for (int fresh; (fresh = accept(door, 0, 0)) >= 0;) welcome(fresh);
      if (namesDoor >= 0) name();
      for (Guest *&g : guest) if (g && !serve(*g)) leave(g);
    }
    for (int i = 0; i < 2; i++) {
      Cable &k = cable[i];
      if (k.listens && now - k.last > 10000) k.listens = false;                  // nobody there any more: keep quiet, somebody may want to read
      if (!k.listens || !print) continue;
      if (news(k)) { Text t(answer, sizeof(answer)); hold(); brain.tell(t); free_(); t.add("\n"); print(i, answer, t.n); }
      if (poses(k)) { Text t(answer, sizeof(answer)); hold(); brain.pose(t); free_(); t.add("\n"); print(i, answer, t.n); }
    }
  }

 private:
  struct Listener { unsigned seen = 0; uint32_t told = 0, posed = 0; int hz = 0; };      // who gets the state whenever it changes, and once a second
  struct Cable : Listener { char line[LETTERS]; int n = 0; bool over = false, listens = false; uint32_t last = 0; } cable[2];
  struct Guest : Listener {
    int fd = -1;
    uint32_t moved = 0, pinged = 0;
    char in[LETTERS], out[4096];
    int got = 0, n = 0, sent = 0;
    const uint8_t *body = 0; int size = 0, at = 0;            // a page out of the program
    const char *file = 0; int fileAt = 0;                     // or a file of the board
    int coming = 0, came = 0; bool refused = false;           // a robot file on its way in
    bool talks = false, ends = false;                         // a WebSocket; it leaves when everything is sent
    bool far = false;                                         // it came to the address that the board has in your WiFi
  } *guest[GUESTS] = {};
  Brain &brain; Hardware &hw;
  void (*hold)(); void (*free_)();
  int door = -1, namesDoor = -1;
  uint32_t now = 0;
  char answer[3400];

  bool news(Listener &l) { if (l.seen == brain.changed && now - l.told < 1000) return false; l.seen = brain.changed; l.told = now; return true; }
  bool poses(Listener &l) { if (l.hz <= 0 || now - l.posed < 1000u / l.hz) return false; l.posed = now; return true; }

  int listen_(int kind, int at) {
    int s = socket(AF_INET, kind, 0), yes = 1;
    if (s < 0) return -1;
    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
    sockaddr_in a;
    memset(&a, 0, sizeof(a));
    a.sin_family = AF_INET; a.sin_port = htons(at); a.sin_addr.s_addr = htonl(INADDR_ANY);
    if (bind(s, (sockaddr *)&a, sizeof(a)) || (kind == SOCK_STREAM && listen(s, 5))) { ::close(s); return -1; }
    fcntl(s, F_SETFL, fcntl(s, F_GETFL, 0) | O_NONBLOCK);
    return s;
  }
  void name() {
    uint8_t p[300];
    sockaddr_in who;
    socklen_t size = sizeof(who);
    int n = recvfrom(namesDoor, p, sizeof(p), MSG_DONTWAIT, (sockaddr *)&who, &size);
    if (n > 0 && (n = nameFor(p, n, sizeof(p)))) sendto(namesDoor, p, n, 0, (sockaddr *)&who, size);
  }

  void welcome(int fd) {
    int k = -1, oldest = 0, yes = 1;
    for (int i = 0; i < GUESTS; i++) {
      if (!guest[i]) { k = i; break; }
      bool worse = guest[oldest]->talks && !guest[i]->talks;  // a page that is open stays longer than one that only fetches something
      if (worse || (guest[oldest]->talks == guest[i]->talks && (int32_t)(guest[i]->moved - guest[oldest]->moved) < 0)) oldest = i;
    }
    if (k < 0) { k = oldest; leave(guest[k]); }               // STOP always gets in
    guest[k] = new (std::nothrow) Guest();
    if (!guest[k]) { ::close(fd); return; }                   // no memory left: let it try again
    guest[k]->fd = fd; guest[k]->moved = now;
    sockaddr_in here; socklen_t size = sizeof(here); char at[24];
    guest[k]->far = *brain.address && !getsockname(fd, (sockaddr *)&here, &size) && inet_ntop(AF_INET, &here.sin_addr, at, sizeof(at)) && !strcmp(at, brain.address);
    fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
    setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &yes, sizeof(yes));
  }
  void leave(Guest *&g) { ::close(g->fd); delete g; g = 0; }

  bool serve(Guest &g) {                                      // false: it is finished
    if (!g.ends) {
      int room = LETTERS - 1 - g.got;
      int n = room > 0 ? recv(g.fd, g.in + g.got, room, MSG_DONTWAIT) : 0;
      if (room > 0 && (n == 0 || (n < 0 && errno != EAGAIN && errno != EWOULDBLOCK))) return false;
      if (n > 0) { g.got += n; g.moved = now; }
      g.in[g.got] = 0;
      if (g.talks) { while (!g.ends && frame(g)) {} }
      else if (g.coming) more(g);
      else if (n > 0) request(g);
      if (!g.talks && !g.coming && !g.ends && g.got >= LETTERS - 1) refuse(g, "431 Request Header Fields Too Large");
    }
    if (g.talks && !g.ends) {
      if (g.n - g.sent < 1500 && news(g)) { Text t(answer, sizeof(answer)); hold(); brain.tell(t); free_(); push(g, 1, answer, t.n); }
      if (g.n - g.sent < 1500 && poses(g)) { Text t(answer, sizeof(answer)); hold(); brain.pose(t); free_(); push(g, 1, answer, t.n); }
      if (now - g.moved > 5000 && now - g.pinged > 5000) { g.pinged = now; push(g, 9, "", 0); }
    }
    if (!flush(g)) return false;
    return now - g.moved < 15000;
  }

  bool flush(Guest &g) {
    for (int turns = 0; turns < 6; turns++) {
      if (g.sent == g.n && g.file) {                          // the next piece of the file
        g.n = hw.read(g.file, g.fileAt, g.out, 1400); g.sent = 0;
        if (g.n <= 0) { g.n = 0; g.file = 0; }
        g.fileAt += g.n;
      }
      const char *from = g.sent < g.n ? g.out + g.sent : (const char *)g.body + g.at;
      int left = g.sent < g.n ? g.n - g.sent : g.size - g.at;
      if (left <= 0) { g.n = g.sent = 0; return !g.ends; }
      int k = send(g.fd, from, left, MSG_DONTWAIT);
      if (k <= 0) return k < 0 && (errno == EAGAIN || errno == EWOULDBLOCK);
      if (g.sent < g.n) g.sent += k; else g.at += k;
      if (!g.talks) g.moved = now;
    }
    return true;
  }

  // ------------------------------------------------------------ HTTP
  static bool header(const char *all, const char *name, char *to, int size) {
    *to = 0;
    for (const char *p = strstr(all, "\r\n"); p && p[2] != '\r'; p = strstr(p + 2, "\r\n")) {
      const char *q = p + 2;
      int n = strlen(name);
      if (strncasecmp(q, name, n) || q[n] != ':') continue;
      q += n + 1;
      while (*q == ' ') q++;
      const char *end = strstr(q, "\r\n");
      int k = end - q;
      if (k >= size) return false;
      memcpy(to, q, k); to[k] = 0;
      return true;
    }
    return false;
  }
  void head(Guest &g, const char *status, const char *kind, int size, const char *more = "") {
    g.n = snprintf(g.out, sizeof(g.out), "HTTP/1.1 %s\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Type: %s\r\n%s", status, kind, more);
    if (size >= 0) g.n += snprintf(g.out + g.n, sizeof(g.out) - g.n, "Content-Length: %d\r\n", size);
    g.n += snprintf(g.out + g.n, sizeof(g.out) - g.n, "\r\n");
    g.sent = 0; g.ends = true;
  }
  void refuse(Guest &g, const char *status) { head(g, status, "text/plain", 0); }
  void reply(Guest &g, const Text &t, const char *status = "200 OK") {
    head(g, status, "application/json", t.n);
    int k = (int)sizeof(g.out) - g.n; if (t.n < k) k = t.n;
    memcpy(g.out + g.n, t.all, k); g.n += k;
  }

  void request(Guest &g) {
    char *end = strstr(g.in, "\r\n\r\n");
    if (!end) return;
    char way[8] = "", path[40] = "", host[64], from[96], word[64];
    if (sscanf(g.in, "%7s %39s", way, path) != 2) { refuse(g, "400 Bad Request"); return; }
    if (char *q = strchr(path, '?')) *q = 0;
    end[2] = 0;                                               // the headers alone. The body begins at end + 4
    char *body = end + 4;
    int length = header(g.in, "Content-Length", word, sizeof(word)) ? atoi(word) : 0;
    header(g.in, "Host", host, sizeof(host));
    bool get = !strcmp(way, "GET"), stranger = header(g.in, "Origin", from, sizeof(from)) && (strncmp(from, "http://", 7) || strcasecmp(from + 7, host));
    int name = strcspn(host, ":");
    bool mine = (int)strspn(host, "0123456789.") == name || (name > 6 && !strncasecmp(host + name - 6, ".local", 6)) || (name == 9 && !strncmp(host, "localhost", 9));
    if (!mine) {                                              // a phone that has just joined asks whether there is an internet: it is sent to the page
      if (get) head(g, "302 Found", "text/plain", 0, "Location: http://192.168.4.1/\r\n"); else refuse(g, "403 Forbidden");
      return;
    }
    if (stranger) { refuse(g, "403 Forbidden"); return; }     // no page from elsewhere may drive it
    end[2] = '\r';
    if (get && !strcmp(path, "/ws")) { talk(g); return; }
    if (get) {
      if (!strcmp(path, "/state")) { Text t(answer, sizeof(answer)); hold(); brain.tell(t); free_(); reply(g, t); return; }
      if (!strcmp(path, "/robot.json")) {
        if (hw.read("robot.json", 0, word, 1) < 0) { refuse(g, "404 Not Found"); return; }
        head(g, "200 OK", "application/json", -1); g.file = "robot.json"; g.fileAt = 0;
        return;
      }
      for (const Page &p : PAGES) if (!strcmp(path, p.path)) {
        head(g, "200 OK", p.kind, p.size, "Content-Encoding: gzip\r\n");
        g.body = p.data; g.size = p.size; g.at = 0;
        return;
      }
      refuse(g, "404 Not Found");
      return;
    }
    if (!strcmp(way, "PUT") && !strcmp(path, "/robot.json")) {
      if (length <= 0 || length > FILE_MOST) { refuse(g, "413 Content Too Large"); return; }
      g.coming = length; g.came = 0;
      g.got -= body - g.in; memmove(g.in, body, g.got);
      more(g);
      return;
    }
    if (!strcmp(way, "POST") && !strcmp(path, "/do")) {
      if (length <= 0 || length > LETTERS - 1 - (body - g.in)) { refuse(g, length > 0 ? "413 Content Too Large" : "400 Bad Request"); return; }
      if (g.got - (body - g.in) < length) return;             // the rest is on its way
      body[length] = 0;
      hold(); Text t(answer, sizeof(answer)); brain.far = g.far; brain.hear(body, t, false); free_();
      reply(g, t);
      return;
    }
    refuse(g, "404 Not Found");
  }
  void more(Guest &g) {                                       // the next piece of a robot file
    while (g.got && g.coming && !g.ends) {
      int n = g.got < PART ? g.got : PART;
      if (n > g.coming - g.came) n = g.coming - g.came;
      if (!g.refused) {
        hold(); Text t(answer, sizeof(answer)); brain.take(g.in, n, g.came, g.coming, t); free_();
        g.refused = !strstr(answer, "\"ok\":true");
        if (g.refused || g.came + n == g.coming) reply(g, t, g.refused ? "422 Unprocessable Content" : "200 OK");
      }
      g.came += n; g.got -= n; memmove(g.in, g.in + n, g.got);
      g.ends = g.came == g.coming;                            // refused: it hears the rest all the same, or a browser would not read why
    }
  }

  // ------------------------------------------------------------ WebSocket
  void talk(Guest &g) {
    char key[64], text[120];
    if (!header(g.in, "Sec-WebSocket-Key", key, sizeof(key))) { refuse(g, "426 Upgrade Required"); return; }
    snprintf(text, sizeof(text), "%s258EAFA5-E914-47DA-95CA-C5AB0DC85B11", key);
    uint8_t h[21] = {0};
    sha1(text, h);
    const char *abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    char code[29];
    for (int i = 0, k = 0; i < 21; i += 3) { uint32_t v = h[i] << 16 | h[i + 1] << 8 | (i + 2 < 20 ? h[i + 2] : 0); for (int s = 18; s >= 0; s -= 6) code[k++] = abc[v >> s & 63]; }
    code[27] = '='; code[28] = 0;
    g.n = snprintf(g.out, sizeof(g.out), "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n", code);
    g.sent = 0; g.talks = true;
    char *end = strstr(g.in, "\r\n\r\n") + 4;
    g.got -= end - g.in; memmove(g.in, end, g.got);
  }
  bool frame(Guest &g) {                                      // one message out of what came. false: not whole yet
    uint8_t *p = (uint8_t *)g.in;
    if (g.got < 6) return false;
    int what = p[0] & 15, n = p[1] & 127, at = 2;
    if (n == 126) { n = p[2] << 8 | p[3]; at = 4; } else if (n == 127) n = 1 << 20;
    if (!(p[0] & 0x80) || !(p[1] & 0x80) || n > LETTERS - 16) { const char why[] = {0x03, (char)(n > LETTERS - 16 ? 0xF1 : 0xEB)}; push(g, 8, why, 2); g.ends = true; return false; }
    if (g.got < at + 4 + n) return false;
    uint8_t *mask = p + at, *text = mask + 4;
    for (int i = 0; i < n; i++) text[i] ^= mask[i & 3];
    uint8_t after = text[n];
    text[n] = 0;
    if (what == 1) {
      hold(); Text t(answer, sizeof(answer)); brain.watch = -1; brain.far = g.far; brain.hear((char *)text, t, false); free_();
      if (brain.watch >= 0) g.hz = brain.watch;
      if (t.n) push(g, 1, answer, t.n);
    }
    if (what == 9) push(g, 10, (char *)text, n);
    if (what == 8) { push(g, 8, (char *)text, n < 2 ? 0 : 2); g.ends = true; }
    text[n] = after;
    g.got -= at + 4 + n; memmove(g.in, text + n, g.got);
    return true;
  }
  void push(Guest &g, int what, const char *text, int n) {
    if (g.sent) { memmove(g.out, g.out + g.sent, g.n - g.sent); g.n -= g.sent; g.sent = 0; }
    if (g.n + n + 4 > (int)sizeof(g.out)) { g.ends = true; return; }             // it does not take what it is told: let it come again
    g.out[g.n++] = 0x80 | what;
    if (n < 126) g.out[g.n++] = n; else { g.out[g.n++] = 126; g.out[g.n++] = n >> 8; g.out[g.n++] = n; }
    memcpy(g.out + g.n, text, n); g.n += n;
  }
};
