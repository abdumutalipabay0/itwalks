"""Runs on the Raspberry Pi that the dog carries: a page with the picture of its camera and a pad to steer. The ESP32 keeps the dog walking, this only tells it where to.

    python3 pi_drive.py [--port 8000] [--serial /dev/ttyUSB0]        then http://NAME-OF-THE-PI.local:8000 on a phone in the same WiFi

The Pi hangs on the USB port of the ESP32. Needs only Python; for the picture picamera2, which Raspberry Pi OS has. Without a camera the pad works all the same.
Everybody in that WiFi can steer with it. If the page or the Pi says nothing for a second, the dog stands still by itself.
A program of your own: `Dog()` below, then dog.ask(do="stand"), dog.ask(do="drive", forward=1, turn=.2) four times a second. All messages: firmware/PROTOCOL.md of itwalks.
"""
import argparse
import glob
import io
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAY = {"stand": (), "rest": (), "stop": (), "off": (), "state": (), "drive": ("forward", "side", "turn", "stops")}      # what the page may ask for


class Dog:
    """The ESP32 at the other end of the USB cable: one JSON message in each line."""

    def __init__(self, port=None):
        import termios
        import tty
        port = port or next(iter(sorted(glob.glob("/dev/ttyUSB*") + glob.glob("/dev/ttyACM*"))), None)
        if not port:
            raise SystemExit("No ESP32 found: is its USB cable in, and does it carry data?")
        self.line = os.open(port, os.O_RDWR | os.O_NOCTTY)
        tty.setraw(self.line)
        a = termios.tcgetattr(self.line)
        a[2] = a[2] & ~termios.HUPCL | termios.CLOCAL | termios.CREAD      # closing the port must not start the ESP32 anew
        a[4] = a[5] = termios.B115200
        termios.tcsetattr(self.line, termios.TCSANOW, a)
        self.state, self.answers, self.n, self.heard, self.lock = {}, {}, 0, threading.Condition(), threading.Lock()
        threading.Thread(target=self.listen, daemon=True).start()
        threading.Thread(target=self.stay, daemon=True).start()
        for _ in range(20):                                     # it may have just started
            if self.ask(1, do="hello").get("ok"):
                return
        raise SystemExit(f"Nobody answers on {port}. Is the program of itwalks on the ESP32? https://abdumutalipabay0.github.io/itwalks/flash.html")

    def listen(self):
        rest = b""
        while True:
            rest += os.read(self.line, 4096)
            *lines, rest = rest.split(b"\n")
            for x in lines:
                try:
                    m = json.loads(x) if x.startswith(b"{") else {}        # the chip itself talks too
                except ValueError:
                    continue
                with self.heard:
                    if m.get("event") == "state":
                        self.state = m
                    elif "re" in m:
                        self.answers[m["re"]] = m
                    self.heard.notify_all()

    def stay(self):
        """The state comes by itself for ten seconds after each message."""
        while True:
            self.ask(1, do="state")
            time.sleep(4)

    def ask(self, wait=2.0, **message):
        """-> its answer, {"ok": true, ...} or {"ok": false, "say": why}"""
        with self.lock:
            self.n += 1
            n = self.n
            os.write(self.line, json.dumps({"id": n, **message}).encode() + b"\n")
        with self.heard:
            self.heard.wait_for(lambda: n in self.answers, wait)
            return self.answers.pop(n, {"ok": False, "say": "The ESP32 does not answer."})


class Eye(io.BufferedIOBase):
    """The newest picture of the camera, as JPEG."""

    def __init__(self):
        self.jpeg, self.new, self.why = None, threading.Condition(), ""
        try:
            from picamera2 import Picamera2
            from picamera2.encoders import MJPEGEncoder
            from picamera2.outputs import FileOutput
            self.camera = Picamera2()
            self.camera.configure(self.camera.create_video_configuration(main={"size": (640, 480)}))
            self.camera.start_recording(MJPEGEncoder(), FileOutput(self))
        except Exception as e:                                  # no camera, or its cable sits crooked: steering goes on
            self.why = f"No picture: {type(e).__name__}: {e}"

    def writable(self):
        return True

    def write(self, jpeg):
        with self.new:
            self.jpeg = bytes(jpeg)
            self.new.notify_all()
        return len(jpeg)


PAGE = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,user-scalable=no"><title>Dog</title>
<style>*{box-sizing:border-box}body{margin:0;height:100dvh;display:flex;flex-direction:column;background:#15171a;color:#fff;font:700 17px system-ui;touch-action:none;user-select:none;-webkit-user-select:none}
img{flex:1;min-height:0;width:100%;object-fit:contain;background:#000}p{margin:0;padding:10px 16px;min-height:42px;font-weight:500}
#low{display:flex;gap:16px;align-items:center;justify-content:center;padding:12px 16px 24px}#pad{width:190px;height:190px;border-radius:50%;background:#2b2f34;position:relative}#dot{position:absolute;left:60px;top:60px;width:70px;height:70px;border-radius:50%;background:#ff762a}
#keys{display:grid;gap:10px}button{font:inherit;color:#15171a;background:#fff;border:0;border-radius:12px;padding:14px 20px}#stop{background:#ff762a}</style>
<img src=/eye alt=""><p id=say></p><div id=low><div id=pad><div id=dot></div></div><div id=keys><button data-do=stand>Stand up</button><button data-do=rest>Lie down</button><button id=stop data-do=stop>Stop</button></div></div>
<script>
let state = {}, stick = null, busy = false
const $ = id => document.getElementById(id), tell = t => { $('say').textContent = t }
const ask = m => fetch('/do', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(m)}).then(r => r.json()).then(a => { if (!a.ok) tell(a.say || ''); return a }, () => tell('The Raspberry Pi does not answer.'))
document.querySelectorAll('button').forEach(b => b.onclick = () => { stick = null; ask({do: b.dataset.do}) })
const move = e => { const r = $('pad').getBoundingClientRect(), lim = v => Math.max(-1, Math.min(1, v)), x = lim((e.clientX - r.left) / r.width * 2 - 1), y = lim((e.clientY - r.top) / r.height * 2 - 1); stick.forward = Math.abs(y) < .15 ? 0 : +(-y).toFixed(2); stick.turn = Math.abs(x) < .15 ? 0 : +(-x).toFixed(2); $('dot').style.transform = `translate(${x * 60}px,${y * 60}px)` }
$('pad').onpointerdown = e => { $('pad').setPointerCapture(e.pointerId); stick = {forward: 0, turn: 0, stops: state.stops}; move(e) }
$('pad').onpointermove = e => { if (stick) move(e) }
$('pad').onpointerup = $('pad').onpointercancel = () => { $('dot').style.transform = ''; if (stick) ask({do: 'stop'}); stick = null }
setInterval(async () => { if (stick && !busy) { busy = true; await ask({do: 'drive', ...stick}); busy = false } }, 200)
setInterval(async () => { try { state = await (await fetch('/state')).json(); if (!stick) tell([state.state, state.volts ? state.volts.toFixed(1) + ' V' : '', (state.why || {}).say].filter(Boolean).join('. ')) } catch { tell('The Raspberry Pi does not answer.') } }, 1000)
</script>"""


def server(dog, eye, port):
    class Page(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, raw, kind, code=200):
            self.send_response(code)
            for k, v in (("Content-Type", kind), ("Content-Length", len(raw)), ("Cache-Control", "no-store")):
                self.send_header(k, str(v))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path == "/":
                self.send(PAGE.encode(), "text/html; charset=utf-8")
            elif self.path == "/state":
                self.send(json.dumps(dog.state).encode(), "application/json")
            elif self.path == "/eye" and not eye.why:
                self.send_response(200)
                self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=next")
                self.end_headers()
                try:
                    while True:
                        with eye.new:
                            if not eye.new.wait(5):
                                return
                            jpeg = eye.jpeg
                        self.wfile.write(b"--next\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n%b\r\n" % (len(jpeg), jpeg))
                except OSError:                                 # the phone is gone
                    pass
            else:
                self.send((eye.why or "nothing here").encode(), "text/plain; charset=utf-8", 404)

        def do_POST(self):
            home = self.headers.get("Origin", "")               # a page of another website must not steer the dog
            try:
                m = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 2000)))
                do = m["do"]
                good = self.path == "/do" and do in MAY and (not home or home.split("://")[-1] == self.headers.get("Host"))
            except (ValueError, KeyError, TypeError):
                good = False
            self.send(json.dumps(dog.ask(do=do, **{k: m[k] for k in MAY[do] if isinstance(m.get(k), (int, float))}) if good else {"ok": False, "say": "not understood"}).encode(), "application/json", 200 if good else 400)
    return ThreadingHTTPServer(("", port), Page)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--serial", help="the port of the ESP32, if it does not find it")
    a = p.parse_args()
    dog, eye = Dog(a.serial), Eye()
    print((eye.why + "\n" if eye.why else "") + f"http://{os.uname().nodename}.local:{a.port}", flush=True)
    server(dog, eye, a.port).serve_forever()
