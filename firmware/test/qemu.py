#!/usr/bin/env python3
"""The finished program on the emulated chip of Espressif's QEMU: it starts, makes room for its files, takes a robot over the cable, remembers it when it starts again,
moves servos on its pins, and serves its page, HTTP and WebSocket over the network. What the emulated chip does not have: WiFi, a servo board, a battery. And no servo hangs on it.

    python firmware/test/qemu.py --qemu PATH/qemu-system-xtensa --cli PATH/arduino-cli robot-NAME.json
--release FILE: the file of a release as it is, up to the moment where its WiFi would come on."""
import argparse
import base64
import json
import os
import queue
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import build  # noqa: E402


def compiled(cli, work, chip):
    """The same program with the network card in place of the WiFi, as one image."""
    _, start, board = build.CHIPS[chip]
    subprocess.run([*cli, "compile", "--fqbn", board, "--build-path", str(work), "--jobs", "4", "--build-property", f'compiler.cpp.extra_flags=-DEMULATED "-I{HERE}"', str(HERE.parent / "itwalks")], check=True, stdout=subprocess.DEVNULL)
    image = bytearray()
    for at, f in ((start, work / "itwalks.ino.bootloader.bin"), (0x8000, work / "itwalks.ino.partitions.bin"), (0xE000, build.second_boot(cli)), (0x10000, work / "itwalks.ino.bin")):
        image += b"\xff" * (at - len(image)) + f.read_bytes()
    return bytes(image)


class Chip:
    def __init__(self, qemu, image, folder, chip="esp32"):
        flash = Path(folder, "flash.bin")
        flash.write_bytes(image + b"\xff" * (4 * 2 ** 20 - len(image)))
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.p = subprocess.Popen([qemu, "-display", "none", "-monitor", "none", "-serial", "stdio", "-machine", chip, "-drive", f"file={flash},if=mtd,format=raw",
                                   "-nic", f"user,model=open_eth,hostfwd=tcp:127.0.0.1:{self.port}-:80", "-global", f"driver=timer.{chip}.timg,property=wdt_disable,value=true"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.lines, self.log, self.n = queue.Queue(), [], 0
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in self.p.stdout:
            line = line.decode("utf-8", "replace").strip()
            self.log.append(line)
            self.lines.put(line)

    def ask(self, m, wait=90.0):                        # a busy computer makes its flash very slow
        self.n += 1                                     # an answer that comes late is not that of the next question
        self.p.stdin.write((json.dumps({"id": self.n, **m}) + "\n").encode())
        self.p.stdin.flush()
        end = time.time() + wait
        while time.time() < end:
            try:
                line = self.lines.get(timeout=.3)
            except queue.Empty:                         # the emulated cable holds the end of a line back until more comes. A real one does not
                self.p.stdin.write(b"\n" * 120)
                self.p.stdin.flush()
                continue
            if line.startswith(f'{{"re":{self.n},'):
                return json.loads(line)
        return None

    def up(self, wait=60):
        end = time.time() + wait
        while time.time() < end:
            a = self.ask({"do": "hello"}, 1.0)
            if a:
                return a
        raise SystemExit("it does not answer:\n" + "\n".join(self.log[-30:]))

    def state(self):
        return self.ask({"do": "state"})["state"]

    def until(self, what, wait=60):
        end = time.time() + wait
        while time.time() < end:
            s = self.state()
            if what(s):
                return s
            time.sleep(.2)
        raise SystemExit(f"it waits and waits: {s}")


class Socket:
    """A WebSocket, as a browser has it."""
    def __init__(self, port, origin=None):
        self.s = socket.create_connection(("127.0.0.1", port), 10)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /ws HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n" + (f"Origin: {origin}\r\n" if origin else "") + "\r\n").encode())
        self.b = b""
        while b"\r\n\r\n" not in self.b:
            part = self.s.recv(4096)
            if not part:
                break
            self.b += part
        self.head, _, self.b = self.b.partition(b"\r\n\r\n")

    def send(self, m):
        data, mask = json.dumps(m).encode(), os.urandom(4)
        n = bytes([0x80 | len(data)]) if len(data) < 126 else b"\xfe" + struct.pack(">H", len(data))
        self.s.sendall(b"\x81" + n + mask + bytes(c ^ mask[i % 4] for i, c in enumerate(data)))

    def next(self):
        def take(n):
            while len(self.b) < n:
                part = self.s.recv(4096)
                if not part:
                    raise EOFError
                self.b += part
            x, self.b = self.b[:n], self.b[n:]
            return x
        a, n = take(2)
        if n == 126:
            n = struct.unpack(">H", take(2))[0]
        return a & 15, take(n)

    def answer(self, m):
        self.send({"id": 9, **m})
        while True:
            kind, x = self.next()
            if kind == 1 and b'"re":9' in x:
                return json.loads(x)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("robot")
    a.add_argument("--chip", choices=["esp32", "esp32s3", "esp32c3"], default="esp32", help="there is no emulated S2")
    a.add_argument("--qemu", help="for the C3: qemu-system-riscv32")
    a.add_argument("--cli", type=build.words, default=["arduino-cli"])
    a.add_argument("--work", type=Path)
    a.add_argument("--release", type=Path)
    a = a.parse_args()
    text = Path(a.robot).read_text(encoding="utf-8")
    robot = json.loads(text)
    n = len(robot["joints"])
    ok = lambda what, x: print(("ok    " if x else "WRONG ") + what, flush=True) or x or sys.exit(1)
    with tempfile.TemporaryDirectory() as t:
        chip = Chip(a.qemu or f"qemu-system-{'riscv32' if a.chip == 'esp32c3' else 'xtensa'}", a.release.read_bytes() if a.release else compiled(a.cli, a.work or Path(t, "work"), a.chip), t, a.chip)
        try:
            began = time.time()
            if a.release:
                while time.time() - began < 120 and chip.up()["state"]["why"]["code"] != "radio_off":
                    time.sleep(1)
                fell = [x for x in chip.log if "assert failed" in x or "Guru" in x]
                ok("the file of the release starts. The emulated chip has no radio, so it falls three times; then it says so over the cable, and stays", len(fell) == 3 and all("esp_phy_enable" in x for x in fell) and chip.up()["state"]["why"]["code"] == "radio_off")
                return
            hello = chip.up()
            ok(f"it starts and answers: itwalks {hello['itwalks']} on an {hello['chip']}, {time.time() - began:.0f} s, {hello['room'] / 1024:.0f} KB of memory free", hello["state"]["state"] == "new")
            wifi = chip.ask({"do": "wifi"})
            chip.ask({"do": "put", "size": len(text.encode()), "crc": f"{zlib.crc32(text.encode()):08x}"})
            began = time.time()
            for at in range(0, len(text), 1000):
                r = chip.ask({"do": "part", "at": at, "text": text[at:at + 1000]})
            ok(f"it takes the robot over the cable: {len(text)} letters in {time.time() - began:.1f} s", r and r["ok"] and r["robot"] == robot["name"])
            chip.ask({"do": "restart"})
            time.sleep(1.5)
            hello = chip.up()
            ok("it remembers it when it starts again, and its WiFi", hello["state"]["robot"] == robot["name"] and hello["state"]["file"] == zlib.crc32(text.encode()) and chip.ask({"do": "wifi"})["password"] == wifi["password"])
            if hello["state"]["need"] == "board":
                r = chip.ask({"do": "find"})
                ok("it says that there is no servo board", r["code"] == "no_servo_board")
                ok("the servos hang on its pins instead", chip.ask({"do": "board", "servos": "pins"})["ok"])
            if chip.state()["need"] == "wires":
                chip.ask({"do": "find"})
                time.sleep(2)
                for j in (0, 1):
                    r = chip.ask({"do": "moved", "joint": j, "way": 1})
                ok("two servos, and the rest is not built yet", r["ok"] and chip.ask({"do": "enough"})["built"] == 2 and chip.state()["built"] == [0, 1])
                chip.ask({"do": "zero"})
                chip.until(lambda s: s["zero"]["there"])
                chip.ask({"do": "done"})
                ok("it does not stand up, and it walks in the air", chip.ask({"do": "stand"})["code"] == "not_whole" and chip.ask({"do": "step"})["ok"] and chip.until(lambda s: s["air"]["for"] > 2)["state"] == "stepping")
                chip.ask({"do": "off"})
                chip.ask({"do": "restart"})
                time.sleep(1.5)
                s = chip.up()["state"]
                ok("after the power was off it is the same", (s["state"], s["built"]) == ("ready", [0, 1]))
                chip.ask({"do": "find"})
                time.sleep(2)
                for j in range(2, n):
                    r = chip.ask({"do": "moved", "joint": n + 1 - j, "way": 1})
                ok("wires", r["ok"] and chip.state()["need"] == "zero")
                chip.ask({"do": "zero"})
                chip.until(lambda s: s["zero"]["there"])
                ok("zero", chip.ask({"do": "trim", "joint": 1, "by": 2.5})["trim"] == 2.5 and chip.ask({"do": "done"})["ok"])
            chip.ask({"do": "restart"})
            time.sleep(1.5)
            ok("it still knows its wires and its zero", chip.up()["state"]["state"] == "ready")
            get = lambda path, **h: urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{chip.port}{path}", headers=h), timeout=20)
            for k in range(40):
                try:
                    page = get("/")
                    break
                except OSError:
                    time.sleep(.5)
            ok(f"its page comes over the network, {len(page.read())} bytes", page.status == 200 and page.headers["Content-Encoding"] == "gzip")
            ok("and the robot file, letter for letter", get("/robot.json").read() == text.encode())
            ws = Socket(chip.port)
            ok("a WebSocket opens", b"101" in ws.head)
            ok("a page from elsewhere does not get in", b"403" in Socket(chip.port, "http://example.com").head)
            ok("stand", ws.answer({"do": "stand"})["ok"])
            chip.until(lambda s: s["state"] == "standing")
            stops, gaps, last = chip.state()["stops"], [], time.time()
            for _ in range(30):
                r = ws.answer({"do": "drive", "forward": 1, "stops": stops})
                gaps.append(time.time() - last)
                last = time.time()
                time.sleep(.1)
            ok(f"it walks while the messages come; the slowest answer took {1000 * (max(gaps[1:]) - .1):.0f} ms", r["ok"] and chip.state()["state"] == "walking")
            ws.s.close()
            s = chip.until(lambda s: s["state"] == "standing", 5)
            ok("the remote is gone: it stands still", s["why"]["code"] == "silence")
            ok("rest", chip.ask({"do": "rest"})["ok"] and chip.until(lambda s: s["state"] == "ready"))
            began = time.time()
            time.sleep(5)
            chip.up()
            ok("no line of a crash in its log", not [x for x in chip.log if "Guru" in x or "abort()" in x or "Backtrace" in x])
        finally:
            chip.p.kill()
            chip.p.wait()


if __name__ == "__main__":
    main()
