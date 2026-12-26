"""--phone and --button: the page of an ESP32, asked over a real socket of this computer while the sketch walks in real time against simulated servos.
No real ESP32 has run it yet. Run: python tests/test_phone.py      (GAPS=1: print the longest pause of the legs in each case)"""
import json
import math
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from test_board import BOARDS, STUBS, Compiled, still  # noqa: E402
from test_itwalks import drive_for, run, w  # noqa: E402

ESP32 = BOARDS["ESP32"]


def make(folder, name="dog8", board="pins", phone=True, button="", **drive):
    r = w.load_robot(name)
    g = still(r, drive=drive_for(r, **drive))
    return r, g, *w.write_sketch(r, g, folder, board, phone, button)


@unittest.skipUnless(shutil.which("c++") and hasattr(socket, "AF_UNIX"), "no C++ compiler, or no sockets as on an ESP32")
class Live(unittest.TestCase):
    """The sketch in real time, with its page on a port of this computer."""
    button = ""

    @classmethod
    def setUpClass(cls):
        t = tempfile.TemporaryDirectory()
        cls.addClassCleanup(t.cleanup)
        cls.dir = Path(t.name)
        cls.robot, cls.gait, cls.ino, _ = make(t.name, button=cls.button)
        p = subprocess.run(["c++", "-std=c++17", "-Wall", "-O1", "-DLIVE", *ESP32, "-I", str(STUBS), f'-DSKETCH="{cls.ino.as_posix()}"', str(STUBS / "live.cpp"), "-o", str(cls.dir / "live"), "-pthread"],
                           capture_output=True, text=True)
        if p.returncode or "phone.h" in p.stderr:
            raise AssertionError(p.stderr[:3000])

    def setUp(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.p = subprocess.Popen([str(self.dir / "live"), "60"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                                  env=dict(os.environ, PORT=str(self.port), EEPROM=str(self.dir / f"rom{self.port}"), VOLTS="7.8"))
        self.at, self.us, self.lines = [], [], []
        threading.Thread(target=self.listen, daemon=True).start()
        self.addCleanup(self.p.stdout.close)
        self.addCleanup(self.p.stdin.close)
        self.addCleanup(self.p.wait)
        self.addCleanup(self.p.kill)
        self.until(lambda: self.at and self.ask("/s"))

    def listen(self):
        try:
            for line in self.p.stdout:
                if line[0] == "#":
                    continue
                t, *us = map(float, line.split())
                if not self.at:
                    self.zero = time.perf_counter() * 1000 - t
                self.us.append(us)
                self.at.append(t)
        except ValueError:                                              # closed at the end of the test
            pass

    def until(self, what, seconds=8.0):
        end = time.perf_counter() + seconds
        while time.perf_counter() < end:
            try:
                if what():
                    return
            except OSError:
                pass
            time.sleep(.02)
        self.fail("it took too long")

    def line(self):
        s = socket.create_connection(("127.0.0.1", self.port), 3)
        self.addCleanup(s.close)
        return s

    def ask(self, path):
        with socket.create_connection(("127.0.0.1", self.port), 3) as s:
            s.sendall(f"GET {path} HTTP/1.1\r\nHost: 192.168.4.1\r\nUser-Agent: a phone with a long name\r\n\r\n".encode())
            got = b""
            while part := s.recv(65536):
                got += part
        head, body = got.decode().split("\r\n\r\n", 1)
        self.assertIn("200 OK", head)
        return body

    def state(self):
        s, volts, stops = self.ask("/s").split("\n")[0].split()
        return s, int(stops)

    def stand(self):
        self.ask("/k?g&0")
        self.until(lambda: self.state()[0] == "s")

    def moving(self, ms=250):
        """Do the legs move, over the last part of a second?"""
        a = np.array([u for t, u in list(zip(self.at, self.us)) if t > self.at[-1] - ms])
        return float(np.ptp(a, axis=0).max()) > 8

    def hold(self, letter, seconds, meanwhile=lambda: None):
        """As the page does it: the letter again every 0.3 s. -> the longest pause between two steps of the legs, in ms"""
        n, begin = self.state()[1], time.perf_counter()
        self.ask(f"/k?{letter}&{n}")
        time.sleep(.1)
        first = time.perf_counter() * 1000 - self.zero
        meanwhile()
        while time.perf_counter() - begin < seconds:
            self.ask(f"/k?{letter}&{n}")
            time.sleep(.3)
        t = np.array(self.at)
        return float(np.diff(t[t > first]).max())


class Page(Live):
    def test_the_page_has_the_buttons_of_this_robot(self):
        page = self.ask("/")
        self.assertTrue(page.startswith("<!doctype html>") and page.endswith("</html>"))
        self.assertEqual(set(re.findall(r"data-h=(\w)", page)), set("wsadqe"))
        self.assertIn(">STOP</button>", page)
        self.assertNotIn("@@", page)
        self.assertNotRegex(page, r"https?://(?!www\.w3\.org)")           # the phone has no internet in this WiFi
        for path in ("/s", "/"):
            self.assertNotIn(re.search(r'WIFI_PASSWORD\[\] = "(.*?)"', self.ino.read_text())[1], self.ask(path))

    def test_hold_to_walk_let_go_to_stop(self):
        self.assertEqual(self.state(), ("o", 0))
        self.assertIn("New robot: servos off", self.ask("/s"))
        self.ask("/k?w&0")
        self.until(lambda: "Servos are off" in self.ask("/s"))
        self.stand()
        self.hold("wa", 1)
        self.assertTrue(self.moving())
        self.assertEqual(self.state()[0], "w")
        n = int(self.ask("/x").split()[2])
        time.sleep(.7)
        self.assertFalse(self.moving())
        self.assertEqual(self.state(), ("s", n))
        self.ask(f"/k?w&{n - 1}")                                        # was on its way when STOP came
        time.sleep(.3)
        self.assertEqual(self.state()[0], "s")
        self.ask(f"/k?w&{n}")                                            # a new press
        time.sleep(.3)
        self.assertEqual(self.state()[0], "w")
        self.ask(f"/k?o&{n}")
        time.sleep(.2)
        self.assertEqual((self.state()[0], max(self.us[-1])), ("o", 0))

    def test_it_stops_when_the_phone_is_gone(self):
        self.stand()
        n = self.state()[1]
        self.ask(f"/k?w&{n}")
        time.sleep(1.2)
        self.assertEqual(self.state(), ("w", n))
        time.sleep(.5)                                                   # somebody else still reads the page: that is not a finger on a button
        self.assertEqual(self.state(), ("s", n + 1))
        self.assertIn("Phone gone: stopped.", self.ask("/s"))
        time.sleep(.6)
        self.assertFalse(self.moving())
        self.p.stdin.write("w")                                          # the serial port keeps its own rule: 5 s
        self.p.stdin.flush()
        time.sleep(2)
        self.assertEqual(self.state()[0], "w")

    def test_stop_goes_before_letters_that_wait(self):
        self.ask("/k?g&0")                                               # it takes some seconds to stand up, and obeys only Servos off meanwhile
        time.sleep(.1)
        n = self.state()[1]
        self.assertEqual(self.state()[0], "u")
        self.ask(f"/k?wwww&{n}")
        self.ask("/x")
        self.until(lambda: "Standing" in self.ask("/s"))
        time.sleep(.3)
        self.assertEqual(self.state()[0], "s")
        self.assertFalse(self.moving())

    def test_servos_off_is_not_lost_to_a_stop_after_it(self):
        self.ask("/k?g&0")
        time.sleep(.1)
        self.ask("/k?o&0")
        self.ask("/x")
        self.until(lambda: "Servos off." in self.ask("/s"))
        time.sleep(.1)
        self.assertEqual((self.state()[0], max(self.us[-1])), ("o", 0))
        self.stand()                                                     # once is enough: it gets up again, and stays up
        time.sleep(.3)
        self.assertEqual(self.state()[0], "s")

    def test_what_is_pressed_while_it_gets_up_does_not_make_it_walk(self):
        def done():
            self.ask("/k?o&0")
            self.ask("/k?g&0")
            time.sleep(.1)
            self.assertEqual(self.state()[0], "u")
            return self.state()[1]
        n = done()
        self.ask("/x")
        self.ask(f"/k?w&{n}")                                            # was on its way when STOP came
        self.until(lambda: self.state()[0] != "u")
        time.sleep(.2)
        self.assertEqual(self.state()[0], "s")
        self.ask(f"/k?w&{done()}")                                       # a finger on Forward, then the phone is gone
        self.until(lambda: self.state()[0] != "u")
        time.sleep(1.7)
        self.assertEqual(self.state()[0], "s")

    def test_setup_from_the_phone(self):
        self.ask("/k?c&0")
        self.until(lambda: self.state()[0] == "c")
        self.ask("/x")                                                   # in the setup x means: stand up. STOP must not
        time.sleep(.1)
        self.ask("/k?3&1")
        self.ask("/k?%2B%2B&1")                                          # ++
        self.until(lambda: "trim 2" in self.ask("/s"))
        self.assertIn(f"3 {self.robot.names[3]}  pin 23  trim 2", self.ask("/s"))
        self.assertEqual(self.state()[0], "c")
        self.ask("/k?S&1")
        self.until(lambda: "Saved." in self.ask("/s"))
        self.ask("/k?x&1")
        self.until(lambda: self.state()[0] == "s")

    def test_the_legs_never_wait_for_the_phone(self):
        """The longest pause between two steps, 20 ms apart: nobody, a page loaded over and over, half a request, six lines held open, phones that go away in the middle of the page."""
        self.stand()

        def six():
            for _ in range(6):
                self.line().sendall(b"GET /s HT")

        def gone():                                                      # they ask for the page and walk out of reach
            for _ in range(5):
                self.line().sendall(b"GET / HTTP/1.1\r\nGone: 1\r\n\r\n")
        gaps = dict(nobody=self.hold("w", 2), page=self.hold("w", 2, lambda: [self.ask("/") for _ in range(40)]),
                    half=self.hold("w", 2, lambda: self.line().sendall(b"GET /k?w")), six=self.hold("w", 2, six), gone=self.hold("w", 2, gone))
        self.assertEqual(self.state()[0], "w")
        t0 = time.perf_counter()
        self.ask("/x")
        gaps["stop, asked and answered"] = (time.perf_counter() - t0) * 1000
        if os.environ.get("GAPS"):
            print({k: round(v, 1) for k, v in gaps.items()})
        for k, v in gaps.items():
            self.assertLess(v, 150, k)                                   # generous: this computer does other things too. A server that waits holds the legs for seconds


class PageAndButton(Live):
    button = "4"

    def test_the_button_stops_it_while_a_finger_holds_forward(self):
        self.stand()
        n = self.state()[1]

        def press():
            for _ in range(2):
                self.p.stdin.write("!")
                self.p.stdin.flush()
                time.sleep(.1)
        self.hold("w", .5)
        self.assertEqual(self.state(), ("w", n))
        press()
        self.assertIn("Button: stop.", self.ask("/s"))
        self.ask(f"/k?w&{n}")                                            # the finger is still down
        time.sleep(.2)
        self.assertEqual(self.state(), ("s", n + 1))
        self.hold("w", .5)                                               # a new press
        self.assertEqual(self.state()[0], "w")
        self.ask("/x")
        time.sleep(.2)
        press()                                                          # nobody drives: the button does, longer than a lost phone may
        time.sleep(1.8)
        self.assertEqual(self.state()[0], "w")
        self.ask("/x")
        time.sleep(.2)
        self.assertEqual(self.state()[0], "s")


@unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
class Button(Compiled):
    def press(self, at, long=5):
        return f"{at}!button=1", f"{at + long}!button=0"

    def test_press_to_walk_press_to_stop(self):
        r = w.load_robot("dog8")
        g = still(r, drive=drive_for(r))
        text = w.sketch(r, g, "pca9685", button="4")
        for name, flags in (("Uno", BOARDS["Uno, Nano"]), ("ESP32", ESP32)):
            with self.subTest(name):
                self.build(text, flags)
                moves = lambda a: float(np.ptp(a, axis=0).max()) > .05
                off = self.play(100, *self.press(20))
                self.assertTrue(np.isnan(off).all())                     # never set up: it does not jump up
                self.assertIn("no setup is saved", self.said)
                self.ready()
                a = self.play(1200, *self.press(50))
                self.assertFalse(moves(a[:50]))
                self.assertTrue(moves(a[60:100]) and moves(a[500:540]))
                self.assertFalse(moves(a[53 + 500 + 25:]))               # 10 s, then it stands
                a = self.play(400, *self.press(50), *self.press(200))
                self.assertTrue(moves(a[150:190]))
                self.assertFalse(moves(a[230:]))
                a = self.play(300, "50!button=1", "51!button=0", "53!button=1", "54!button=0", "100:o", *self.press(150))
                self.assertFalse(moves(a[:100]))                         # a contact that jitters is no press
                self.assertFalse(np.isnan(a[-1]).any())                  # off, and a press: it gets up
                self.assertFalse(moves(self.play(200, "-1!button=1", "20!button=0")))     # held down while it gets power

    def test_a_pin_that_is_free(self):
        r, r18 = w.load_robot("dog8"), w.load_robot("hexapod")
        self.assertEqual(w.button_pin(r, "pca9685", "D4"), (4, {"Pico": "the board needs it for something else"}))
        self.assertEqual(w.button_pin(r, "pca9685", "a1")[0], "A1")
        pin, no = w.button_pin(r, "pins", "4")
        self.assertEqual((pin, no), (4, {"Uno, Nano": f"it moves {r.names[2]}", "Mega": f"it moves {r.names[2]}"}))
        g = still(r)
        text = w.sketch(r, g, "pins", button="4")
        self.assertIn("Pin 4 is not free on this board: it moves", self.build(text, BOARDS["Mega"], ok=False))
        self.build(text, BOARDS["Pico"])
        for ask, board, phone, why in ((r, "pca9685", False, "four"), (r, "pins", True, "13"), (r, "pca9685", True, "21"), (r18, "pins", False, "5")):
            with self.assertRaisesRegex(w.Problem, "--button"):
                w.button_pin(ask, board, why, phone)
        self.assertIn("CLOCK_PIN = 3;", w.sketch(r, g, "pca9685", button="2"))         # else the measuring of the clock would let the button float


class Text(Compiled):
    def test_without_them_not_a_byte_changes(self):
        for name, board in (("dog8", "pins"), ("spider", "pca9685")):
            r = w.load_robot(name)
            g = still(r, drive=drive_for(r))
            self.assertEqual(w.sketch(r, g, board), w.sketch_text(r, g, board))
            self.assertNotIn("PHONE", w.sketch(r, g, board))
            self.assertNotIn("BUTTON", w.sketch(r, g, board))

    def test_the_folder(self):
        with tempfile.TemporaryDirectory() as t:
            *_, ino, _ = make(t)
            text, page = ino.read_text(encoding="utf-8"), ino.with_name("phone.h")
            word = re.search(r'WIFI_PASSWORD\[\] = "(.*?)"', text)[1]
            self.assertRegex(word, r"^[a-z2-9]{4}(-[a-z2-9]{4}){2}$")
            self.assertIn('WIFI_NAME[] = "dog8"', text)
            self.assertIn("NOT YET TRIED ON A REAL ESP32", text)
            self.assertIn("NOT YET TRIED ON A REAL ESP32", page.read_text(encoding="utf-8"))
            make(t)
            self.assertIn(word, ino.read_text(encoding="utf-8"))          # a second run: the phone still knows it
            self.assertNotIn(word, page.read_text(encoding="utf-8"))
            make(t, phone=False)
            self.assertFalse(page.exists())
            make(t)
            self.assertNotIn(word, ino.read_text(encoding="utf-8"))       # and every robot has its own

    def test_the_password_stands_in_the_program_and_nowhere_else(self):
        """What `walk` prints ends up in the log of an agent, in a chat, in a bug report. It says the line, not the word."""
        with tempfile.TemporaryDirectory() as t:
            code, out, err = run("walk", "dog8", "--walks", "200", "--once", "--no-steer", "--no-video", "--threads", "2", "--phone", "-o", t)
            self.assertIn(code, (0, 1), err)
            ino, line = Path(t, "arduino/dog8/dog8.ino"), re.search(r'opens the WiFi "dog8".* Its password stands in line (\d+) of dog8\.ino\.', out)
            word = re.search(r'const char WIFI_PASSWORD\[\] = "(.*?)"', ino.read_text(encoding="utf-8").splitlines()[int(line[1]) - 1])[1]
            self.assertEqual([f.name for f in Path(t).rglob("*") if f.is_file() and word.encode() in f.read_bytes()], ["dog8.ino"])
            self.assertNotIn(word, out + err)

    def test_wires_and_buttons(self):
        r = w.load_robot("spider")
        self.assertIn("SDA to pin 21, SCL to pin 22", w.sketch(r, still(r), "pca9685", "12345678"))
        self.assertIn("// Board: an ESP32, plus 2 PCA9685", w.sketch(r, still(r), "pca9685", "12345678"))
        r = w.load_robot("dog8")
        self.assertNotIn("SDA", w.sketch(r, still(r), "pins", "12345678"))
        for drive, want in ((dict(), "awdqse"), (dict(side=0, back=0), "awd"), (dict(side=0), "awds"), (dict(side=0, turn=0), "ws")):
            self.assertEqual("".join(re.findall(r"data-h=(\w)", w.phone_file(r, still(r, drive=drive_for(r, **drive))))), want)
        self.assertEqual("".join(re.findall(r"data-h=(\w)", w.phone_file(r, still(r)))), "w")
        r.name = 'Ünal\'s <b>"dog")page"' + "x" * 40
        self.assertEqual(w.phone_file(r, still(r)).split('R"page(')[1].count(')page"'), 1)
        self.assertNotIn("<b>", w.phone_file(r, still(r)).split('R"page(')[1])
        self.assertLessEqual(len(re.search(r'WIFI_NAME\[\] = "([\w .-]+)"', w.sketch(r, still(r), "pins", "12345678"))[1]), 32)
        r.name = "\u0441\u043e\u0431\u0430\u043a\u0430"                                  # no letter of it is left for the name of a WiFi
        self.assertIn('WIFI_NAME[] = "robot"', w.sketch(r, still(r), "pins", "12345678"))

    @unittest.skipUnless(shutil.which("node"), "no node")
    def test_the_setup_buttons_are_grey_outside_the_setup(self):
        """The script of the page in node, with only as much of a browser as it touches: which buttons can be pressed while the robot is in a state?"""
        r = w.load_robot("dog8")
        page = w.phone_file(r, still(r)).split('R"page(')[1].split(')page"')[0]
        html, script = page.split("<script>")[0], page.split("<script>")[1].split("</script>")[0]
        keys = re.findall(r'data-k="?([^\s">])', html.split("id=set ")[1])
        self.assertEqual("".join(keys), "c-+ntfpSox")
        fake = """
const made = {}, el = k => ({dataset: {k}, style: {}, classList: {toggle() {}}, textContent: '', disabled: false}), set = KEYS.map(el);
globalThis.document = {getElementById: i => made[i] ??= el(), querySelector: () => null, querySelectorAll: q => q === '#set [data-k]' ? set : []};
globalThis.setInterval = globalThis.setTimeout = () => 0;
globalThis.fetch = async () => ({text: async () => '? 0.00 0\\n'});
SCRIPT
let n = 100;
for (const s of 'oscwbc') { show(s + ' 0.00 0\\nwords\\n', ++n); console.log(s + ' ' + set.filter(b => !b.disabled).map(b => b.dataset.k).join('')) }
""".replace("KEYS", json.dumps(keys)).replace("SCRIPT", script)
        p = subprocess.run(["node", "-e", fake], capture_output=True, text=True, timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr[:2000])
        self.assertEqual(p.stdout.split("\n")[:-1], ["o co", "s co", "c " + "".join(keys), "w co", "b co", "c " + "".join(keys)])

    def test_the_parts_list(self):
        r = w.load_robot("dog8")
        res = dict(power=w.power_plan(r, 2., 3.), weights=w.weights(r))
        for board in ("pins", "pca9685"):
            plain, text = w.parts(r, still(r), res, board), w.parts(r, still(r), res, board, phone=True, button="4")
            self.assertIn("HC-05", plain)
            for word in ("Bluetooth", "Uno", "A0"):
                self.assertNotIn(word, text)
            self.assertRegex(text, r"\| Controller: ESP32.* \|")
            self.assertIn("BATTERY_PIN = 34", text)
            self.assertIn("| Push button | 1 | between pin 4 of the controller and ground", text)
            self.assertEqual("SDA is pin 21 and SCL pin 22" in text, board == "pca9685")

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_the_switch(self):
        r = w.load_robot("dog8")
        g = still(r, drive=drive_for(r))
        plain, text = w.sketch(r, g, "pins"), w.sketch(r, g, "pins", "12345678")
        self.assertIn("The phone needs an ESP32", self.build(text, BOARDS["Uno, Nano"], ok=False))
        walks = []
        for t in (plain, text.replace("#define PHONE 1", "#define PHONE 0")):
            self.build(t, BOARDS["Uno, Nano"])
            self.ready()
            walks.append(self.play(120, "10:w", "80:x"))
        np.testing.assert_array_equal(*walks)
        self.build(w.sketch(r, g, "pca9685", "12345678", "4").replace("#define PHONE 1", "#define PHONE 0"), BOARDS["Uno, Nano"])

    def test_what_cannot_be_is_said_before_it_learns(self):
        for args, why in ((("dog8", "--button", "x"), "name one pin"), (("dog", "--servo", "XL430-W250", "--phone"), "OpenRB-150"), (("dog", "--servo", "AX-12A", "--phone"), "none for these servos"), (("hexapod", "--board", "pins", "--phone"), "13 servos")):
            begin = time.perf_counter()
            code, _, err = run("walk", *args, "-o", str(Path(tempfile.gettempdir()) / "never"))
            self.assertEqual(code, 2)
            self.assertIn(why, err)
            self.assertLess(time.perf_counter() - begin, 20)


if __name__ == "__main__":
    unittest.main()
