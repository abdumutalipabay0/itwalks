#pragma once
// The sockets of this computer in the place of those of an ESP32. The door is not port 80 but $PORT, and only this computer can come in.
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <cerrno>
#include <cstdlib>
#include <string>
#include <thread>
inline int bind_here(int s, sockaddr *a, socklen_t n) { int on = 1; setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);
  sockaddr_in *at = (sockaddr_in *)a; at->sin_port = htons(atoi(getenv("PORT"))); at->sin_addr.s_addr = htonl(INADDR_LOOPBACK); return bind(s, a, n); }
// A phone that goes out of reach confirms nothing any more. lwIP keeps 5744 bytes for it, then its line is full: whoever waits there waits for seconds.
// This computer cannot lose a phone, so a client that is to be gone says so: "Gone: 1".
static int kept[256];                // for a line that is gone: 1 + the bytes it holds
inline int accept_new(int s, sockaddr *a, socklen_t *n) { int c = accept(s, a, n); if (c >= 0) kept[c & 255] = 0; return c; }
inline ssize_t recv_as(int s, void *to, size_t n, int how) { ssize_t got = recv(s, to, n, how); if (got > 0 && std::string((char *)to, got).find("Gone: 1") != std::string::npos) kept[s & 255] = 1; return got; }
inline ssize_t send_as(int s, const void *from, size_t n, int how) {
  int &k = kept[s & 255];
  if (!k) return send(s, from, n, how);
  if (k > 5744) { if (!(how & MSG_DONTWAIT)) std::this_thread::sleep_for(std::chrono::seconds(1)); errno = EAGAIN; return -1; }
  n = std::min(n, (size_t)(5745 - k)); k += n; return n; }
#define bind bind_here
#define accept accept_new
#define recv recv_as
#define send send_as
