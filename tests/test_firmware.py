"""The ready-made program of the board (firmware/): compiled for this computer, with a servo board, servos, a sensor and a battery that are not there. From a board that knows nothing to a robot that walks,
and everything that can go wrong on the way. What it plays is compared with controller.py.
Run: python tests/test_firmware.py      (FIRMWARE_FLAGS="-fsanitize=address,undefined": and look for errors in memory. FIRMWARE_SEEDS="3 4 5": more conversations of fuzz.cpp)"""
import base64
import gzip
import json
import math
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import zlib
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from test_board import loaded, still, stranger  # noqa: E402
from test_itwalks import drive_for, gait_for, law, run, w  # noqa: E402

FIRMWARE = Path(__file__).resolve().parent.parent / "firmware"
sys.path.insert(0, str(FIRMWARE / "test"))
from qemu import Socket, build  # noqa: E402
BODIES = [n for n in ("biped", "crab", "dog", "dog8", "hexapod", "hexapod12", "sesame", "spider", "spider12", "spider8", "spotmicro")]


FLAGS = os.environ.get("FIRMWARE_FLAGS", "").split()


def text_of(robot, gait, board=None):
    return w.robot_text(w.robot_file(robot, gait, board))


class Board:
    """The program, running. A fresh board, unless `folder` is that of an earlier one."""
    exe = None

    def __init__(self, folder):
        self.p = subprocess.Popen([Board.exe, str(folder)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")

    def end(self):
        self.p.stdin.close()
        self.p.wait()
        self.p.stdout.close()

    def line(self, text):
        self.p.stdin.write(text + "\n")
        self.p.stdin.flush()

    def ask(self, do, **more):
        self.line(json.dumps({"id": 7, "do": do, **more}))
        a = json.loads(self.p.stdout.readline())
        assert a["re"] == 7, a
        return a

    def word(self, text):
        self.line(text)
        return self.p.stdout.readline().strip()

    def world(self, what, value=1):
        self.line(f"!{what} {value}")

    def wait(self, seconds):
        self.line(f"@{round(seconds * 50)}")

    def watch(self, seconds):
        """What every plug gets, step by step: us, or degrees of a bus servo. 0: no signal."""
        self.line(f"={round(seconds * 50)}")
        rows = []
        while (x := self.p.stdout.readline().strip()) != ".":
            rows.append([float(v) for v in x.split()])
        return np.array(rows)

    @property
    def state(self):
        self.line("?")
        return json.loads(self.p.stdout.readline())

    def load(self, text):
        self.ask("put", size=len(text), crc=f"{zlib.crc32(text.encode()):08x}")
        for at in range(0, len(text), 1024):
            a = self.ask("part", at=at, text=text[at:at + 1024])
            if not a["ok"]:
                break
        return a

    def find(self, plugs, ways):
        """Answers as a person does who sees what moves. plugs: where each joint really hangs; ways: which way it turns."""
        a = self.ask("find")
        assert a["ok"], a
        for _ in range(200):
            s = self.state
            if s["state"] != "finding":
                return s
            f = s["find"]
            if f["asks"] == "missing":
                return s
            moved = self.watch(3.4)[:, f["plug"]]
            assert np.ptp(moved) > 40, moved
            if f["plug"] in plugs:
                j = plugs.index(f["plug"])
                self.ask("moved", joint=j, way=ways[j])
            else:
                self.ask("nothing")
        raise AssertionError("it asks and asks")


@unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
class Firmware(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if Board.exe:
            return
        t = tempfile.TemporaryDirectory()
        unittest.addModuleCleanup(t.cleanup)
        p = subprocess.run(["c++", "-std=c++17", "-Wall", "-Wextra", "-Wno-unused-parameter", "-O1", *FLAGS, str(FIRMWARE / "test/pc.cpp"), str(FIRMWARE / "itwalks/brain.cpp"), "-o", t.name + "/pc"], capture_output=True, text=True)
        if p.returncode or "warning" in p.stderr:
            raise AssertionError(p.stderr[:3000])
        Board.exe = t.name + "/pc"

    def board(self, folder=None):
        if not folder:
            t = tempfile.TemporaryDirectory()
            self.addCleanup(t.cleanup)
            folder = t.name
        b = Board(folder)
        b.folder = Path(folder)
        self.addCleanup(b.end)
        return b

    def ready(self, name="dog", servo=None, gait=None, **k):
        """A robot that is set up: every joint in its own plug, nothing turned round."""
        r = w.load_robot(name, servo_name=servo)
        g = gait or still(r, drive=drive_for(r))
        b = self.board()
        for what, v in k.items():
            b.world(what, v)
        self.assertTrue(b.load(text_of(r, g, "pca9685"))["ok"])
        plugs = list(range(r.nu))
        self.assertEqual(b.find(plugs, [1] * r.nu)["need"], "zero")
        self.assertTrue(b.ask("zero")["ok"])
        b.wait(r.nu * .2 + .5)
        self.assertTrue(b.state["zero"]["there"])
        self.assertTrue(b.ask("done")["ok"])
        self.assertEqual(b.state["state"], "ready")
        return r, g, b

    def standing(self, *a, **k):
        r, g, b = self.ready(*a, **k)
        self.assertTrue(b.ask("stand")["ok"])
        b.wait(r.nu * .2 + 6)
        self.assertEqual(b.state["state"], "standing")
        return r, g, b

    def refused(self, answer, code):
        self.assertFalse(answer["ok"])
        self.assertEqual(answer["code"], code, answer)
        self.assertRegex(answer["say"], r"^[A-Z].*[.?]$")


class Setup(Firmware):
    def test_from_nothing_to_walking(self):
        r = w.load_robot("dog")
        g, b = still(r, drive=drive_for(r)), self.board()
        self.assertEqual((b.state["state"], b.state["need"]), ("new", "robot"))
        self.refused(b.ask("stand"), "no_robot")
        self.refused(b.ask("find"), "no_robot")
        a = b.load(text_of(r, g))
        self.assertEqual((a["ok"], a["robot"]), (True, "dog"))
        self.assertEqual((b.state["state"], b.state["need"]), ("setup", "wires"))
        self.refused(b.ask("stand"), "wires_first")
        self.refused(b.ask("zero"), "wires_first")
        rng = np.random.default_rng(3)
        plugs, ways = [int(v) for v in rng.permutation(16)[:12]], [int(v) for v in rng.choice([1, -1], 12)]
        s = b.find(plugs, ways)
        self.assertEqual((s["state"], s["need"], s["why"]["code"]), ("setup", "zero", "wires_found"))
        got = b.ask("setup")["setup"]
        self.assertEqual((got["plug"], got["way"]), (plugs, ways))
        self.refused(b.ask("stand"), "zero_first")
        b.ask("zero")
        us = b.watch(4)
        on = (us > 0).sum(1)
        self.assertEqual(sorted(set(on)), list(range(13)))                    # one after the other
        self.assertEqual(set(np.diff(np.flatnonzero(np.diff(on)))), {10})     # 0.2 s apart
        np.testing.assert_allclose(us[-1][plugs], 1500, atol=3)
        self.assertEqual(b.ask("trim", joint=2, by=2.5)["trim"], 2.5)
        b.ask("trim", joint=5, to=-3)
        b.wait(1)
        us = b.watch(.1)[-1]
        self.assertAlmostEqual(us[plugs[2]], 1500 + ways[2] * 2.5 * 2000 / 180, delta=3)        # plus is the way the joint counts, however its servo sits
        self.assertAlmostEqual(us[plugs[5]], 1500 - ways[5] * 3 * 2000 / 180, delta=3)
        b.ask("done")
        self.assertEqual((b.state["state"], b.state["need"]), ("ready", ""))
        self.assertEqual(b.watch(.1).max(), 0)
        b.ask("stand")
        b.wait(9)
        self.assertEqual(b.state["state"], "standing")
        self.assertTrue(b.ask("drive", forward=1, **{"for": 2})["ok"])
        us = b.watch(1.5)
        self.assertEqual(b.state["state"], "walking")
        self.assertGreater(np.ptp(us[:, plugs], 0).min(), 20)
        b.wait(2)
        self.assertEqual(b.state["state"], "standing")

    def test_what_it_learned_stays(self):
        r, g, b = self.ready("dog8")
        before = b.ask("setup")["setup"]
        b.world("reboot")
        s = b.state
        self.assertEqual((s["state"], s["robot"], s["need"]), ("ready", "dog8", ""))        # and nothing moves unasked
        self.assertEqual(b.watch(5).max(), 0)
        self.assertEqual(b.ask("setup")["setup"], before)
        g["freq"] *= 1.1                                                       # a new walk for the same body: wires and zero stay
        self.assertTrue(b.load(text_of(r, g))["ok"])
        self.assertEqual((b.state["state"], b.ask("setup")["setup"]), ("ready", before))
        self.assertTrue(b.load(text_of(w.load_robot("spider8"), still(w.load_robot("spider8"))))["ok"])      # another body with as many joints
        self.assertEqual((b.state["state"], b.state["need"]), ("setup", "wires"))
        self.assertTrue(b.ask("forget")["ok"])
        self.assertEqual((b.state["state"], b.state["need"]), ("new", "robot"))
        self.assertEqual({p.name for p in b.folder.iterdir()}, {"board.json"})

    def test_finding_the_wires_when_it_is_not_that_easy(self):
        r, b = w.load_robot("dog8"), self.board()
        b.load(text_of(r, still(r)))
        b.ask("find")
        self.assertEqual(b.state["find"]["plug"], 0)
        self.refused(b.ask("moved", joint=1), "which_way")
        self.refused(b.ask("moved", joint=20, way=1), "bad_joint")
        b.ask("moved", joint="fore0_L", way=1)
        a = b.ask("moved", joint=0, way=-1)                                     # a joint tapped twice
        self.refused(a, "joint_taken")
        self.assertIn("plug 0", a["say"])
        self.assertIn("front left hip", a["say"])
        b.ask("moved", joint=0, way=-1, instead=True)                           # it was this one: plug 0 comes round once more
        b.ask("two")                                                            # two on one plug
        s = b.state["find"]
        self.assertEqual((s["asks"], s["plug"]), ("two", 2))
        self.assertIn("plug 2", s["say"])
        self.assertEqual(b.watch(1).max(), 0)
        b.ask("again")
        self.assertGreater(b.watch(1)[-1][2], 1400)
        for j in range(1, 7):
            b.ask("moved", joint=j, way=1)
        self.assertEqual(b.state["find"]["plug"], 8)
        for _ in range(8):
            b.ask("nothing")
        self.assertEqual(b.state["find"]["plug"], 0)                            # and here it is
        b.ask("nothing")
        s = b.state["find"]                                                     # one servo never moved
        self.assertEqual((s["asks"], s["left"], s["plug"]), ("missing", [7], None))
        self.assertIn(b.ask("hello")["state"]["find"]["say"], s["say"])
        self.assertIn("back right knee", s["say"])
        self.refused(b.ask("nothing"), "missing")
        b.ask("again")                                                          # its plug sits now
        self.assertEqual(b.state["find"]["plug"], 0)
        b.ask("moved", joint=7, way=1)
        self.assertEqual(b.state["need"], "zero")
        self.assertEqual(b.ask("setup")["setup"]["plug"], [1, 2, 3, 4, 5, 6, 7, 0])

    def test_the_battery_is_off(self):
        r, b = w.load_robot("dog8"), self.board()
        b.load(text_of(r, still(r)))
        b.ask("find")
        for _ in range(16):
            b.ask("nothing")
        self.assertEqual(b.state["find"]["asks"], "missing")
        self.assertIn("battery", b.state["find"]["say"])

    def test_undo(self):
        r, b = w.load_robot("dog8"), self.board()
        b.load(text_of(r, still(r)))
        b.ask("find")
        self.refused(b.ask("undo"), "nothing_to_undo")
        b.ask("moved", joint=3, way=1)
        b.ask("nothing")
        b.ask("undo")
        self.assertEqual((b.state["find"]["plug"], b.state["find"]["done"]), (1, 1))
        b.ask("undo")
        self.assertEqual((b.state["find"]["plug"], b.state["find"]["done"]), (0, 0))
        b.ask("stop")
        self.assertEqual((b.state["state"], b.watch(.1).max()), ("setup", 0))

    def test_nobody_answers(self):
        r, b = w.load_robot("dog8"), self.board()
        b.load(text_of(r, still(r)))
        b.ask("find")
        self.assertGreater(b.watch(50).max(), 0)
        b.wait(12)
        self.assertEqual(b.state["find"]["asks"], "again")                      # it does not push all day
        self.assertEqual(b.watch(1).max(), 0)
        b.ask("again")
        self.assertGreater(b.watch(1).max(), 0)

    def test_a_little_is_a_little(self):
        """No joint goes further than it may while nobody knows yet which one it is."""
        for name in BODIES:
            r, b = w.load_robot(name), self.board()
            with self.subTest(name):
                d = w.robot_file(r, gait_for(r) if name == "biped" else still(r))
                b.world("boards", 2)
                self.assertTrue(b.load(w.robot_text(d))["ok"])
                b.ask("find")
                turn = b.state["find"]["turn"]
                self.assertTrue(6 <= turn <= 12)
                us = b.watch(3.3)[:, 0]
                self.assertAlmostEqual((us.max() - us[0]) * 180 / 2000, turn, delta=.6)
                self.assertAlmostEqual(us.min(), us[0], delta=.1)               # always the same way
                for j in d["joints"]:
                    self.assertLessEqual(turn, max(6, min(j["high"] - j["zero"], j["zero"] - j["low"]) + .01), j)

    def test_a_tooth(self):
        r, g, b = self.ready("dog8")
        b.ask("zero")
        b.wait(3)
        b.ask("trim", joint=1, to=7)
        self.assertEqual(b.state["zero"]["tooth"], [])
        self.assertTrue(b.ask("trim", joint=1, by=1.5)["tooth"])                 # a tooth is 14.4 degrees
        self.assertEqual(b.state["zero"]["tooth"], [1])
        self.assertEqual(b.state["zero"]["short"], [])                           # but the servo reaches everything all the same, so nobody has to take the horn off
        b.ask("travel", deg=80)
        b.ask("trim", joint=1, to=8.5)
        self.assertEqual(b.state["zero"]["short"], [1])
        b.ask("travel", deg=180)
        b.ask("trim", joint=1, to=8.5)
        a = b.ask("tooth", joint=1)
        self.assertEqual((a["trim"], a["tooth"]), (-5.9, False))
        self.assertEqual(b.ask("flip", joint=1)["way"], -1)                       # tapped the wrong way: the horn sits as before, the leg turns the other way
        s = b.ask("setup")["setup"]
        self.assertEqual((s["way"][1], s["trim"][1]), (-1, 5.9))
        self.refused(b.ask("trim", joint=1, to=31), "trim_end")
        self.refused(b.ask("trim", joint=9, to=1), "bad_joint")

    def test_a_servo_of_270_degrees(self):
        """Many are sold with 180 and with 270 degrees under the same name. One look tells."""
        r, g, b = self.ready("dog8")
        b.ask("zero")
        b.wait(3)
        a = b.ask("show")
        J = json.loads(text_of(r, g))["joints"][a["joint"]]
        self.assertTrue(10 < abs(a["deg"]) <= 45 and J["low"] <= J["zero"] + 1.5 * a["deg"] <= J["high"])
        b.wait(2)
        self.assertAlmostEqual(b.watch(.1)[-1][a["joint"]], 1500 + a["deg"] * 2000 / 180, delta=3)
        b.ask("travel", deg=270)
        self.assertAlmostEqual(b.watch(1)[-1][a["joint"]], 1500 + a["deg"] * 2000 / 270, delta=3)
        b.ask("show", joint=a["joint"], deg=0)
        b.ask("trim", joint=3, to=4.5)
        b.wait(2)
        before = b.watch(.1)[-1][3]
        b.ask("travel", deg=180)
        self.assertEqual((b.state["zero"]["trim"][3], b.watch(.1)[-1][3]), (3, before))       # the leg stays where it was put
        b.ask("travel", deg=270)
        b.ask("done")
        b.world("reboot")
        self.assertEqual(b.ask("setup")["setup"]["travel"], [270] * 8)

    def test_what_a_horn_a_tooth_off_costs(self):
        """What is not in `short` walks as ever: no servo comes to its end."""
        for name in ("dog", "spider8", "sesame"):
            r, g, b = self.ready(name)
            b.ask("zero")
            b.wait(r.nu * .2 + 1)
            tooth = 360 / json.loads(text_of(r, g))["servo"]["teeth"]
            for j in range(r.nu):
                b.ask("trim", joint=j, to=round(tooth, 1) * (-1) ** j)
            z = b.state["zero"]
            self.assertEqual(z["tooth"], list(range(r.nu)))
            b.ask("done")
            b.ask("stand")
            b.wait(r.nu * .2 + 6)
            for stick in ({"forward": 1}, {"forward": -1}, {"turn": 1}, {"turn": -1}, {"side": 1}, {"side": -1}, {"forward": .7, "side": .7, "turn": -.7}):
                if b.ask("drive", **stick, **{"for": 2})["ok"]:
                    us = b.watch(1.9)[:, :r.nu]
                    for j in set(range(r.nu)) - set(z["short"]):
                        self.assertTrue(us[:, j].min() > 510 and us[:, j].max() < 2490, (name, j, stick))

    def test_nothing_jumps_while_somebody_sets_the_zero(self):
        """Fingers are near: a trim, a tooth, the other way round and back, all of it goes slowly. 40 degrees a second."""
        r, g, b = self.ready("dog")
        b.ask("zero")
        b.wait(3)
        for what in ({"do": "trim", "joint": 4, "to": 25}, {"do": "flip", "joint": 4}, {"do": "tooth", "joint": 4}, {"do": "travel", "deg": 270}, {"do": "show", "joint": 4, "deg": 30}, {"do": "show", "deg": [8] * 12}, {"do": "stand"}):
            b.ask(**what)
            us = b.watch(3)[:, :12]
            self.assertLess(np.abs(np.diff(us, axis=0)).max(), 15, what)           # 0.8 degrees and the grain of the servo board

    def test_all_of_them_at_once_as_in_the_picture(self):
        r, g, b = self.ready("dog")
        J = json.loads(text_of(r, g))["joints"]
        b.ask("zero")
        b.wait(3)
        want = [6 if j % 3 == 1 else 0 for j in range(12)]
        self.assertTrue(b.ask("show", deg=want)["ok"])
        self.assertFalse(b.state["zero"]["there"])
        us = b.watch(1)[-1][:12]
        self.assertTrue(b.state["zero"]["there"])
        np.testing.assert_allclose(us, [1500 + v * 2000 / 180 for v in want], atol=3)
        b.ask("show", deg=[999] * 12)                                             # never further than the joint may go
        b.wait(5)
        np.testing.assert_allclose(b.watch(.1)[-1][:12], [1500 + (j["high"] - j["zero"]) * 2000 / 180 for j in J], atol=4)
        self.refused(b.ask("show", deg=[1, 2]), "bad_message")
        b.ask("show", deg=0)
        b.wait(5)
        np.testing.assert_allclose(b.watch(.1)[-1][:12], 1500, atol=3)

    def test_horns_before_anything_is_known(self):
        b = self.board()
        self.assertTrue(b.ask("middle")["ok"])
        us = b.watch(4)
        np.testing.assert_allclose(us[-1], 1500, atol=3)
        self.assertEqual(sorted(set((us > 0).sum(1))), list(range(17)))
        b.ask("off")
        self.assertEqual((b.watch(.1).max(), b.state["state"]), (0, "new"))


class Wires(Firmware):
    def test_the_servo_board_is_found_on_any_pins(self):
        r = w.load_robot("dog8")
        text = text_of(r, still(r), "pca9685")
        for data, clock, swapped in ((21, 22, False), (22, 21, True), (33, 32, True)):
            b = self.board()
            b.world("data", data)
            b.world("clock", clock)
            b.load(text)
            s = b.ask("hello")["servos"]
            self.assertEqual((s["kind"], s["data"], s["clock"], s["swapped"]), ("pca9685", data, clock, swapped))
        b = self.board()
        b.world("first", 0x43)                                                    # and with whatever address is soldered on it
        b.world("boards", 2)
        b.load(text)
        self.assertEqual(b.ask("hello")["servos"]["plugs"], list(range(32)))

    def test_no_servo_board(self):
        r, b = w.load_robot("dog8"), self.board()
        b.world("loose")
        b.load(text_of(r, still(r), "pca9685"))
        self.assertEqual((b.state["state"], b.state["need"]), ("setup", "board"))
        self.refused(b.ask("find"), "no_servo_board")
        self.refused(b.ask("board"), "no_servo_board")
        b.world("loose", 0)
        b.wait(2.1)
        self.assertEqual(b.state["need"], "wires")                              # it looks by itself, and sees it when it is there
        b.world("loose", 1)
        self.assertTrue(b.ask("board", servos="pins")["ok"])                    # or the servos hang on the chip itself
        self.assertEqual(b.state["servos"], "pins")
        self.refused(b.ask("board", servos="nix"), "bad_message")

    def test_servos_on_the_pins(self):
        r, b = w.load_robot("dog8"), self.board()
        b.world("loose")
        self.assertTrue(b.load(text_of(r, still(r)))["ok"])                     # eight servos: no servo board needed
        self.assertEqual((b.state["servos"], b.state["need"]), ("pins", "wires"))
        pins = b.ask("hello")["servos"]["plugs"]
        b.ask("find")
        for j in (3, 1, 0, 2, 7, 6, 5, 4):
            b.ask("moved", joint=j, way=1)
        self.assertEqual(b.ask("setup")["setup"]["plug"], [pins[i] for i in (2, 1, 3, 0, 7, 6, 5, 4)])
        big = w.load_robot("hexapod")
        b.load(text_of(big, still(big), "pins"))
        self.refused(b.ask("find"), "no_pins")
        self.refused(b.ask("board", servos="pins"), "no_pins")

    def test_bus_servos(self):
        r, g = w.load_robot("dog8", servo_name="STS3215"), None
        g = still(r, drive=drive_for(r))
        for echo in (0, 1):
            with self.subTest(echo=echo):
                b = self.board()
                b.world("data", 18)
                b.world("clock", 19)
                b.world("echo", echo)
                self.assertTrue(b.load(text_of(r, g))["ok"])
                self.refused(b.ask("find"), "no_bus_servo")
                for i in range(1, 9):
                    b.world("chain", i)
                b.wait(5.1)
                self.assertEqual((b.state["servos"], b.state["need"]), ("bus", "wires"))
                b.ask("find")
                for j in range(8):
                    deg = b.watch(2.2)[:, j]
                    self.assertTrue(8 < deg.max() - 180 < 13, deg.max())
                    b.ask("moved", joint=j, way=1 if j % 2 else -1)
                b.ask("zero")
                b.wait(3)
                b.ask("done")
                b.ask("stand")
                b.wait(8)
                stand = np.degrees(r.home[r.qadr] - w.middles(r)) * np.array([-1, 1] * 4)
                np.testing.assert_allclose(b.watch(.1)[-1], 180 + stand, atol=.2)
                b.world("warm", 6)                                              # one of them is enough
                b.wait(6)
                self.assertIn((b.state["state"], b.state["why"]["code"]), (("resting", "hot"), ("ready", "hot")))

    def test_a_new_bus_servo_gets_its_number(self):
        b = self.board()
        b.world("data", 18)
        b.world("clock", 19)
        self.refused(b.ask("id", to=3), "no_bus_servo")
        b.world("chain", 1)
        self.assertEqual(b.ask("id", to=3)["number"], 3)
        b.world("chain", 1)
        self.refused(b.ask("id", to=4), "not_alone")


class Walks(Firmware):
    def test_every_body_walks_like_the_controller(self):
        for name in BODIES:
            r = w.load_robot(name)
            with self.subTest(name):
                g = still(r, drive=drive_for(r))
                _, _, b = self.standing(name, gait=g, boards=2)
                zero, stops = w.middles(r), b.state["stops"]
                angle = lambda us: np.radians((us[:, :r.nu] - 1500) * 180 / 2000) + zero
                got = [angle(b.watch(.2))]
                for stick, n in (((1, 0, 0), 50), ((0, 0, 1), 50), ((0, 1, 0), 40), ((-1, 0, 0), 40), ((.5, 0, -.5), 40)):
                    for _ in range(n // 10):
                        self.assertTrue(b.ask("drive", stops=stops, **dict(zip(("forward", "side", "turn"), stick)))["ok"])
                        got.append(angle(b.watch(.2)))
                b.ask("stop")
                got.append(angle(b.watch(.8)))
                back = drive_for(r)["back"]
                e = w.commands(np.array([(0, 0, 0, 0)] * 10 + [(1, 0, 0, 1)] * 50 + [(0, 0, 1, 1)] * 50 + [(0, 1, 0, 1)] * 40 + [(-back, 0, 0, 1)] * 40 + [(.5, 0, -.5, 1)] * 40 + [(0, 0, 0, 0)] * 40, float)[10:, None], 260)[:, 0]
                want = np.concatenate([np.tile(r.home[r.qadr], (10, 1)), [law(r, g, i, e[i]) for i in range(260)]])
                lo, hi = np.radians([[j[k] for j in json.loads(text_of(r, g))["joints"]] for k in ("low", "high")])
                np.testing.assert_allclose(np.concatenate(got), np.clip(want, lo, hi), atol=.0062)          # a step of the servo board, 4.88 us, is .0077 rad

    def test_a_walk_that_was_learned(self):
        """The Sesame of examples/, with its own wiring."""
        there = Path(__file__).resolve().parent.parent / "examples/sesame"
        r = w.load_robot(str(there / "robot.json"))
        g = w.read_gait(there / "gait.json", r)
        with tempfile.TemporaryDirectory() as t:
            path, why = w.write_robot(r, g, t)
            self.assertEqual((path and path.name, why), ("robot-sesame.json", ""))
            text = path.read_text(encoding="utf-8")
        b = self.board()
        b.world("loose")
        self.assertTrue(b.load(text)["ok"])
        s = b.state
        self.assertEqual((s["servos"], s["need"], s["state"]), ("pins", "", "ready"))       # its file says where every wire is

    def test_the_pulses_move_the_simulated_robot(self):
        """The dog of the gallery with its learned walk, wires mixed up, some servos the other way round, none quite straight: every pulse is the one that controller.py asks for, and the robot in MuJoCo, moved
        by nothing but those pulses, gets as far as with controller.py."""
        import mujoco
        there = FIRMWARE.parent / "gallery/dog"
        r = w.load_robot(str(there / "robot.xml"), servo_name="MG996R")
        g = w.read_gait(there / "gait.json", r)
        d = w.robot_file(r, g, "pca9685")
        J, n, rng, b = d["joints"], r.nu, np.random.default_rng(7), self.board()
        self.assertTrue(b.load(w.robot_text(d))["ok"])
        plugs, ways, trims = rng.permutation(16)[:n], rng.choice([1, -1], n), np.round(rng.uniform(-6, 6, n), 1)
        b.find([int(v) for v in plugs], [int(v) for v in ways])
        b.ask("zero")
        b.wait(n * .2 + 1)
        for j in range(n):
            b.ask("trim", joint=j, to=float(trims[j]))
        b.ask("done")
        b.ask("stand")
        b.wait(n * .2 + 6)
        zero, low, high = (np.array([j[k] for j in J]) for k in ("zero", "low", "high"))
        m = mujoco.MjModel.from_xml_path(str(there / "robot.xml"))
        act = [mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_ACTUATOR, j["name"]) for j in J]
        both = [mujoco.MjData(m) for _ in range(2)]
        for x in both:
            mujoco.mj_resetDataKeyframe(m, x, 0)
            x.ctrl[act] = np.radians([j["stand"] for j in J])
            mujoco.mj_step(m, x, round(1 / m.opt.timestep))
        start, c = [x.qpos[:2].copy() for x in both], loaded(r, g).Controller(m)
        for i in range(300):
            if i % 10 == 0:
                self.assertTrue(b.ask("drive", forward=1)["ok"])
            us = b.watch(.02)[0, plugs]
            both[0].ctrl[act] = np.radians(zero + ways * (us - 1500) * .09 - ways * ways * trims)
            both[1].ctrl[act] = c.act(m, both[1])
            want = 1500 + ways * (np.clip(np.degrees(both[1].ctrl[act]), low, high) - zero + trims) / .09
            np.testing.assert_allclose(us, np.round(want / 20000 * 4096) * 4.88, atol=5)       # one step of the servo board, where the last digit decides
            for x in both:
                mujoco.mj_step(m, x, round(.02 / m.opt.timestep))
        far = [np.hypot(*(x.qpos[:2] - s)) for x, s in zip(both, start)]
        self.assertGreater(far[1], .4)
        self.assertAlmostEqual(far[0], far[1], delta=.05 * far[1])

    def test_the_motion_sensor(self):
        r = w.load_robot("biped")
        g = gait_for(r)
        _, _, b = self.ready("biped", gait=g)
        b.world("deaf")
        self.assertTrue(b.ask("stand")["ok"])
        b.wait(1)
        self.assertEqual((b.state["state"], b.state["why"]["code"]), ("stopped", "no_sensor"))
        b.world("deaf", 0)
        b.ask("stand")
        b.wait(8)
        self.assertEqual(b.state["state"], "standing")
        straight = b.watch(.1)[-1]
        b.world("tilt", 10)
        b.wait(3)
        self.assertGreater(np.abs(b.watch(.1)[-1] - straight).max(), 5)          # it leans against it
        b.world("tilt", 80)
        b.wait(3)
        self.assertEqual((b.state["state"], b.state["why"]["code"], b.watch(.1).max()), ("stopped", "fell", 0))
        self.assertFalse(b.state["can"]["lie"])

    def test_from_lying_to_standing_slowly(self):
        r, g, b = self.ready("dog8")
        b.ask("stand")
        self.refused(b.ask("drive", forward=1), "rising")
        us = b.watch(8)
        first, _ = w.first_pose(r)
        on = [us[np.argmax(us[:, j] > 0), j] for j in range(8)]
        np.testing.assert_allclose(np.radians((np.array(on) - 1500) * .09), first - w.middles(r), atol=.006)      # with the legs folded: no servo lifts anything alone
        step = np.abs(np.diff(us, axis=0))[us[:-1] > 0]
        self.assertLess(step.max() * .09 / .02, 41 + 2 * .44 / .02)              # degrees a second, and a step of the servo board to each side
        self.assertEqual(b.state["state"], "standing")
        b.ask("rest")
        self.assertEqual(b.state["state"], "resting")
        us = b.watch(8)
        self.assertEqual((b.state["state"], us[-1].max()), ("ready", 0))
        last = us[np.flatnonzero(us[:, 0])[-1]][:8]
        np.testing.assert_allclose(np.radians((last - 1500) * .09), first - w.middles(r), atol=.006)


class Part(Firmware):
    """A robot that is not whole: one leg on a table, then more of them, and one servo alone."""
    LEG = {1: 9, 2: 4}                                                       # front left hip and knee of the dog, and their plugs. The shoulder is not there yet

    def leg(self, name="dog", plugs=None, ways=None, zero=True, **k):
        """Found, and whatever is missing is not built yet."""
        r = w.load_robot(name)
        g, b = still(r, drive=drive_for(r)), self.board()
        for what, v in k.items():
            b.world(what, v)
        self.assertTrue(b.load(text_of(r, g, "pca9685"))["ok"])
        plugs = plugs or self.LEG
        s = b.find([plugs.get(j, -1) for j in range(r.nu)], ways or [1] * r.nu)
        self.assertEqual((s["state"], s["find"]["asks"], s["find"]["done"]), ("finding", "missing", len(plugs)))
        self.assertEqual(b.ask("enough")["built"], len(plugs))
        self.assertEqual((b.state["state"], b.state["need"], b.state["built"]), ("setup", "zero", sorted(plugs)))
        if zero:
            self.zero(b, len(plugs))
        return r, g, b

    def zero(self, b, n):
        self.assertTrue(b.ask("zero")["ok"])
        b.wait(n * .2 + 2)
        self.assertTrue(b.state["zero"]["there"])
        self.assertTrue(b.ask("done")["ok"])
        self.assertEqual((b.state["state"], b.state["need"]), ("ready", ""))

    def test_one_leg(self):
        r, g, b = self.leg(zero=False, ways=[1, 1, -1] * 4)
        J = json.loads(text_of(r, g))["joints"]
        for do in ("stand", "drive"):
            a = b.ask(do)
            self.refused(a, "not_whole")
            self.assertIn("front left shoulder", a["say"])
        self.refused(b.ask("hold"), "zero_first")
        self.assertTrue(b.ask("zero")["ok"])
        us = b.watch(1)
        self.assertEqual([int(np.argmax(us[:, p] > 0)) for p in (9, 4)], [9, 19])        # the two of them, one after the other; the ten that are not there cost no time
        self.assertEqual(set(np.flatnonzero(us.max(0))), {4, 9})
        z = b.state["zero"]
        self.assertEqual((z["there"], z["asks"]), (True, [1, 2]))
        self.assertEqual(b.ask("show")["joint"], 1)
        self.refused(b.ask("trim", joint=0, by=1), "bad_joint")
        self.refused(b.ask("flip", joint=5), "bad_joint")
        b.ask("trim", joint=2, to=3)
        b.ask("show", deg=[0, 5, 5] + [9] * 9)                                   # all together, as in the picture
        us = b.watch(1)
        self.assertEqual(set(np.flatnonzero(us.max(0))), {4, 9})
        np.testing.assert_allclose(us[-1][[9, 4]], [1500 + 5 / .09, 1500 - 8 / .09], atol=3)
        self.assertTrue(b.ask("done")["ok"])
        s = b.state
        self.assertEqual((s["state"], s["need"], s["built"]), ("ready", "", [1, 2]))
        self.assertTrue(b.ask("hold")["ok"])
        b.wait(1)
        stand = lambda j, way, trim: 1500 + way * (J[j]["stand"] - J[j]["zero"] + trim) / .09
        np.testing.assert_allclose(b.watch(.1)[-1][[9, 4]], [stand(1, 1, 0), stand(2, -1, 3)], atol=3)
        self.assertEqual((b.state["state"], b.state["air"]), ("holding", {"there": True, "for": 0, "left": 1800}))
        self.assertEqual([k for k, v in enumerate(b.ask("setup")["setup"]["set"]) if v], [1, 2])

    def test_it_walks_in_the_air(self):
        """The same steps as the whole robot, four times as slow at first."""
        r, g, b = self.leg()
        b.ask("step")
        us = b.watch(25)
        self.assertEqual(set(np.flatnonzero(us.max(0))), {4, 9})
        start = int(np.argmax(us[:, 4] > 0)) + 2
        deg = np.radians((us[start:, [9, 4]] - 1500) * .09) + w.middles(r)[[1, 2]]
        lo, hi = np.radians([[j[k] for j in json.loads(text_of(r, g))["joints"]] for k in ("low", "high")])
        e = w.commands(np.array([(1, 0, 0, 1)] * 400, float)[:, None], 400)[:, 0]
        full = np.array([np.clip(law(r, g, i, e[i]), lo, hi)[[1, 2]] for i in range(400)])
        slow = max(range(12), key=lambda k: -np.abs(deg[k + 120:k + 360:4] - full[30:90]).max())          # after the first half second, when its steps are as long as they will be
        np.testing.assert_allclose(deg[slow + 120:slow + 360:4], full[30:90], atol=.02)
        end, turn = deg[-250:], round(50 / g["freq"])
        fits = min(np.abs(end - full[k:k + 250]).max() for k in range(20, 20 + turn + 1))
        self.assertLess(fits, .09)                                                 # and at last it is the walk itself, within one step of 20 ms
        self.assertEqual(b.state["state"], "stepping")
        self.assertLess(np.abs(np.diff(us[start:start + 350, [9, 4]], axis=0)).max(), .3 * np.abs(np.diff(us[-250:, [9, 4]], axis=0)).max() + 5)
        b.ask("hold")
        after = b.watch(2)[:, [9, 4]]
        self.assertEqual(np.ptp(after[25:], 0).max(), 0)                           # it stands still within half a second
        self.assertEqual(b.state["state"], "holding")
        b.ask("step")
        b.wait(1)
        self.assertTrue(b.ask("step")["ok"] and b.ask("stop")["ok"])
        self.assertEqual((b.state["state"], b.watch(.1).max()), ("stopped", 0))
        self.assertTrue(b.ask("step")["ok"])                                       # and once more

    def test_how_long(self):
        """Twenty minutes with a load on it are no trouble. It lets go after thirty, and says so."""
        r, g, b = self.leg()
        b.ask("hold")
        b.wait(21 * 60)
        self.assertEqual((b.state["state"], b.state["air"]["for"]), ("holding", 1259))
        b.ask("hold")                                                              # from now on another thirty
        b.wait(29.9 * 60)
        self.assertEqual(b.state["state"], "holding")
        b.wait(10)
        s = b.state
        self.assertEqual((s["state"], s["why"]["code"], b.watch(.1).max()), ("ready", "idle", 0))
        self.assertIn("30 minutes", s["why"]["say"])
        b.ask("step")
        b.wait(179)
        self.assertEqual(b.state["state"], "stepping")
        b.wait(3)
        self.assertEqual((b.state["state"], b.state["why"]["code"], b.watch(.1).max()), ("ready", "idle", 0))

    def test_it_never_stands_up(self):
        r, g, b = self.leg()
        def all_of_it(where):
            for m in ({"do": "stand"}, {"do": "drive", "forward": 1}, {"do": "drive", "forward": 1, "for": 9}):
                a = b.ask(**m)
                self.assertIn(a["code"], ("not_whole", "servos_on"), (where, m))
            self.assertNotEqual(b.word("walk 5"), "ok")
            self.assertNotIn(b.state["state"], ("rising", "standing", "walking", "resting"), where)
        all_of_it("ready")
        for do in ("hold", "step", "zero", "middle", "find"):
            self.assertTrue(b.ask(do)["ok"], do)
            b.wait(1)
            all_of_it(do)
            b.ask("off")
        self.assertTrue(b.ask("set", wake=True)["ok"])                             # nor by itself, when it gets power
        b.world("reboot")
        self.assertEqual(b.state["state"], "ready")
        self.assertEqual(b.watch(9).max(), 0)
        all_of_it("after the start")
        _, _, whole = self.ready("dog8")
        for do in ("hold", "step"):                                                # and a whole one does not walk without somebody who drives
            self.refused(whole.ask(do), "whole")
        self.assertEqual(whole.ask("enough")["built"], 8)
        self.assertNotIn("built", whole.state)

    def test_more_legs(self):
        r, g, b = self.leg(ways=[1, -1, 1] * 4)
        b.ask("zero")
        b.wait(1)
        b.ask("trim", joint=1, to=2.5)
        b.ask("travel", deg=270)
        b.wait(1)
        b.ask("done")
        before = b.ask("setup")["setup"]
        self.assertEqual(before["travel"], [0, 270, 270] + [0] * 9)                # of the servos that come later nobody knows it yet
        # nothing new after all
        self.assertTrue(b.ask("find")["ok"])
        b.wait(1)
        b.ask("stop")
        self.assertEqual((b.state["need"], b.state["built"], b.ask("setup")["setup"]), ("", [1, 2], before))
        # the second leg, and a shoulder for the first
        plugs = {0: 0, 1: 9, 2: 4, 3: 7, 4: 1, 5: 15}
        s = b.find([plugs.get(j, -1) for j in range(12)], [1, -1, 1] * 4)
        self.assertEqual((s["find"]["asks"], s["find"]["done"]), ("missing", 6))
        self.assertEqual(b.ask("enough")["built"], 6)
        self.assertEqual((b.state["need"], b.state["built"]), ("zero", [0, 1, 2, 3, 4, 5]))
        self.refused(b.ask("step"), "zero_first")
        b.ask("zero")
        b.wait(2)
        self.assertEqual(set(np.flatnonzero(b.watch(.1)[-1])), set(plugs.values()))      # the old leg stands beside it, so that one can compare
        self.assertEqual(b.state["zero"]["asks"], [0, 3, 4, 5])
        self.assertIn(b.ask("show")["joint"], (4, 5))                              # a new one shows how far the new ones turn
        b.ask("show", deg=0)
        b.ask("travel", deg=180)
        b.ask("trim", joint=4, to=-3)
        b.ask("done")
        now = b.ask("setup")["setup"]
        self.assertEqual((now["plug"][:6], now["trim"][:6], now["travel"][:6]), ([0, 9, 4, 7, 1, 15], [0, before["trim"][1], 0, 0, -3, 0], [180, 270, 270, 180, 180, 180]))
        self.assertTrue(b.ask("step")["ok"])
        b.wait(3)
        self.refused(b.ask("find"), "servos_on")
        b.ask("stop")
        # and the last ones: a whole robot, and it walks like one that was whole from the beginning
        rest = [k for k in range(16) if k not in plugs.values()]
        plugs.update({j: rest[j - 6] for j in range(6, 12)})
        asked = []
        b.ask("find")
        while (s := b.state)["state"] == "finding":
            asked.append(s["find"]["plug"])
            j = next((j for j, p in plugs.items() if p == asked[-1]), None)
            b.ask("moved", joint=j, way=[1, -1, 1][j % 3]) if j is not None else b.ask("nothing")
        self.assertEqual((asked, s["need"], s["why"]["code"]), (rest[:6], "zero", "wires_found"))
        self.assertNotIn("built", s)
        b.ask("zero")
        b.wait(4)
        self.assertEqual(b.state["zero"]["asks"], list(range(6, 12)))
        b.ask("travel", deg=180)
        b.ask("done")
        self.assertTrue(b.ask("stand")["ok"])
        b.wait(9)
        self.assertEqual(b.state["state"], "standing")
        self.assertTrue(b.ask("drive", forward=1)["ok"])
        us = b.watch(.9)
        _, _, other = self.standing("dog")
        other.ask("drive", forward=1)
        ways, per, trim = np.array([1, -1, 1] * 4), np.array([2000 / v for v in b.ask("setup")["setup"]["travel"]]), np.array(b.ask("setup")["setup"]["trim"])
        np.testing.assert_allclose((us[:, [plugs[j] for j in range(12)]] - 1500) * ways / per - trim, (other.watch(.9)[:, :12] - 1500) * .09, atol=.9)
        self.refused(b.ask("step"), "whole")

    def test_the_power_goes_in_every_state(self):
        """It comes back as what it is, and nothing moves."""
        def back(b, need, built, state=None):
            before = b.ask("setup")["setup"]
            b.world("reboot")
            s = b.state
            self.assertEqual((s["state"], s["need"], s.get("built")), (state or ("setup" if need else "ready"), need, built))
            self.assertEqual(b.ask("setup")["setup"], before)
            self.assertEqual(b.watch(3).max(), 0)
        r, g, b = self.leg(zero=False)
        back(b, "zero", [1, 2])
        b.ask("zero")
        b.wait(2)
        back(b, "zero", [1, 2])
        self.zero(b, 2)
        back(b, "", [1, 2])
        for do in ("hold", "step", "middle"):
            b.ask(do)
            b.wait(5)
            back(b, "", [1, 2])
        b.ask("try", plug=0)
        b.wait(2)
        back(b, "", [1, 2])
        b.ask("find")
        b.wait(2)
        back(b, "", [1, 2])                                                       # nothing new was found
        b.ask("find")
        b.ask("moved", joint=0, way=1)
        b.wait(1)
        back(b, "zero", [0, 1, 2])
        self.zero(b, 3)
        back(b, "", [0, 1, 2])
        b.ask("stop")
        # before anybody said that this is all there is
        b.ask("find", fresh=True)
        b.ask("moved", joint=1, way=1)
        b.wait(1)
        back(b, "wires", None)
        self.refused(b.ask("hold"), "wires_first")
        self.assertTrue(b.ask("enough")["ok"])
        self.assertEqual((b.state["need"], b.state["built"]), ("", [1]))         # its zero is known from before

    def test_what_goes_wrong(self):
        r, g, b = self.leg(volts=12.0)
        for do in ("hold", "step"):
            for what, code, need in (("dip", "power_dip", ""), ("loose", "servo_board_lost", "board")):
                b.ask(do)
                b.wait(3)
                self.assertGreater(b.watch(.1).max(), 0)
                b.world(what)
                b.wait(1)
                s = b.state
                self.assertEqual((s["state"], s["need"], s["why"]["code"]), ("stopped", need, code), (do, what))
                b.world("loose", 0)
                b.wait(3)
                self.assertEqual((b.state["need"], b.state["built"], b.watch(.1).max()), ("", [1, 2], 0))
        b.ask("hold")
        b.world("volts", 8)
        b.wait(8)
        self.assertEqual((b.state["state"], b.watch(.1).max()), ("low", 0))
        self.refused(b.ask("step"), "battery_low")
        self.refused(b.ask("try", plug=0), "battery_low")
        b.world("volts", 12.4)
        b.wait(5)
        self.assertEqual((b.state["state"], b.state["built"]), ("ready", [1, 2]))

    def test_nothing_is_built(self):
        b = self.board()
        self.refused(b.ask("enough"), "no_robot")
        self.refused(b.ask("hold"), "no_robot")
        r = w.load_robot("dog8")
        b.load(text_of(r, still(r), "pca9685"))
        self.refused(b.ask("enough"), "wires_first")
        b.ask("find")
        self.refused(b.ask("enough"), "wires_first")
        b.ask("moved", joint=3, way=1)
        self.assertTrue(b.ask("enough")["ok"])                                     # not all plugs have to be through
        self.assertEqual((b.state["need"], b.state["built"], b.watch(.1).max()), ("zero", [3], 0))
        b.ask("find", fresh=True)                                                  # all of it anew: what was said before does not count any more
        b.ask("moved", joint=3, way=1)
        b.ask("stop")
        self.assertEqual(b.state["need"], "wires")

    def test_two_legs_need_no_sensor_for_one(self):
        r = w.load_robot("biped")
        b = self.board()
        b.world("deaf")
        b.load(text_of(r, gait_for(r), "pca9685"))
        s = b.find([0, 1, 2] + [-1] * (r.nu - 3), [1] * r.nu)
        self.assertEqual(s["find"]["asks"], "missing")
        b.ask("enough")
        self.zero(b, 3)
        b.ask("step")
        b.wait(3)
        self.assertEqual(b.state["state"], "stepping")

    def test_bus_servos(self):
        r = w.load_robot("dog8", servo_name="STS3215")
        b = self.board()
        b.world("data", 18)
        b.world("clock", 19)
        b.world("chain", 1)
        b.world("chain", 2)
        b.load(text_of(r, still(r, drive=drive_for(r))))
        b.wait(5.1)
        self.assertEqual((b.state["servos"], b.state["need"]), ("bus", "wires"))
        self.assertTrue(b.ask("find")["ok"])                                       # two of eight on the bus are enough to begin
        for j in (0, 1):
            b.ask("moved", joint=j, way=1)
        self.assertEqual(b.state["find"]["asks"], "missing")
        b.ask("enough")
        self.zero(b, 2)
        b.ask("hold")
        us = b.watch(4)[:, :2]
        self.assertLess(np.abs(np.diff(us[us.min(1) > 0], axis=0)).max(), 1.7)     # it knows where they stand, and goes there slowly
        b.world("warm", 2)
        b.wait(4)
        self.assertEqual((b.state["state"], b.state["why"]["code"]), ("stopped", "hot"))
        for i in range(3, 9):
            b.world("chain", i)
        b.ask("find")
        got = []
        while (s := b.state)["state"] == "finding":
            got.append(s["find"]["plug"])
            b.ask("moved", joint=len(got) + 1, way=1)
        self.assertEqual((got, s["need"]), ([3, 4, 5, 6, 7, 8], "zero"))

    def test_a_setup_of_an_older_program(self):
        """It knew only whether all of it had been looked at."""
        r, g, b = self.ready("dog8")
        f = b.folder / "setup.json"
        d = json.loads(f.read_text())
        for looked, need in ((True, ""), (False, "zero")):
            f.write_text(json.dumps({**{k: v for k, v in d.items() if k not in ("set", "enough")}, "looked": looked}))
            b.world("reboot")
            self.assertEqual(b.state["need"], need)


class One(Firmware):
    """A servo alone, before anybody buys the rest."""
    def test_on_any_plug(self):
        b = self.board()                                                           # no robot file is needed
        for plug in (0, 7, 15):
            self.assertEqual({k: v for k, v in b.ask("try", plug=plug).items() if k != "re"}, {"ok": True, "plug": plug, "deg": 30})
            self.assertEqual((b.state["state"], b.state["try"]), ("trying", {"plug": plug, "deg": 30}))
            us = b.watch(12.7)
            self.assertEqual(set(np.flatnonzero(us.max(0))), {plug})
            us = us[1:, plug]
            self.assertAlmostEqual(us[:30].max(), 1500, delta=3)                   # first the middle
            self.assertAlmostEqual(us.min(), 1500, delta=3)
            self.assertAlmostEqual(us.max(), 1500 + 30 / .09, delta=5)
            self.assertLess(np.abs(np.diff(us)).max() * .09 / .02, 46 + .44 / .02)     # gently: a bottle may hang on it
            out = us > 1500 + 15 / .09
            self.assertEqual((np.diff(out.astype(int)) == 1).sum(), 3)              # again and again, every four seconds
        b.ask("stop")
        self.assertEqual((b.state["state"], b.watch(.1).max()), ("new", 0))
        self.refused(b.ask("try", plug=16), "no_plug")
        self.assertEqual([b.ask("try")["plug"] for _ in range(3)], [0, 1, 2])       # or one plug after the other
        self.assertEqual(b.word("try 9"), "ok")
        self.assertEqual(b.state["try"]["plug"], 9)
        b.wait(595)
        self.assertEqual(b.state["state"], "trying")
        b.wait(10)
        self.assertEqual((b.state["state"], b.state["why"]["code"], b.watch(.1).max()), ("new", "idle", 0))

    def test_not_what_belongs_to_the_robot(self):
        r, g, b = self.ready("dog8")
        a = b.ask("try", plug=3)
        self.refused(a, "plug_taken")
        self.assertIn("front right knee", a["say"])
        self.assertEqual(b.ask("try")["plug"], 8)
        self.refused(b.ask("stand"), "servos_on")
        self.refused(b.ask("zero"), "servos_on")
        b.ask("off")
        self.assertTrue(b.ask("stand")["ok"])
        self.refused(b.ask("try", plug=9), "servos_on")

    def test_no_servo_board(self):
        b = self.board()
        b.world("loose")
        self.refused(b.ask("try", plug=0), "no_servo_board")
        b.world("loose", 0)
        self.assertTrue(b.ask("try", plug=0)["ok"])
        b.world("loose")
        b.wait(1)
        self.assertEqual((b.state["state"], b.state["why"]["code"]), ("new", "servo_board_lost"))

    def test_a_bus_servo(self):
        b = self.board()
        b.world("data", 18)
        b.world("clock", 19)
        b.world("chain", 5)
        b.ask("board", servos="bus")
        self.assertEqual(b.ask("try")["plug"], 5)
        deg = b.watch(8)[:, 0]
        self.assertAlmostEqual(deg.max(), 210, delta=.2)

    def test_a_stick_tells_how_far_it_turns(self):
        """15 cm long: its end is 8 cm further in the picture of a servo of 180 degrees, and 11.5 cm at one of 270. While it looks for the wires it is 3 and 5 cm, which is too close to call."""
        end = lambda deg: 2 * 15 * math.sin(math.radians(deg) / 2)
        r, b = w.load_robot("dog"), self.board()
        b.load(text_of(r, still(r), "pca9685"))
        b.ask("try", plug=2)
        far = np.ptp(b.watch(6)[5:, 2]) / 2000
        b.ask("stop")
        np.testing.assert_allclose([end(far * t) for t in (180, 270)], [7.8, 11.5], atol=.15)
        b.ask("find")
        near = np.ptp(b.watch(3.4)[1:, 0]) / 2000
        np.testing.assert_allclose([end(near * t) for t in (180, 270)], [3.1, 4.7], atol=.15)
        paper = (FIRMWARE / "PROTOCOL.md").read_text(encoding="utf-8")
        for x in ("8 cm", "11.5 cm"):
            self.assertIn(x, paper)


class Safe(Firmware):
    def test_stop_counts_more_than_a_finger(self):
        r, g, b = self.standing("dog8")
        n = b.state["stops"]
        self.assertTrue(b.ask("drive", forward=1, stops=n)["ok"])
        b.wait(.5)
        self.assertEqual(b.ask("stop")["stops"], n + 1)
        self.refused(b.ask("drive", forward=1, stops=n), "stopped")             # the finger that is still down
        self.refused(b.ask("drive", forward=1), "stopped")                      # and a program that does not listen
        for _ in range(10):
            b.wait(.3)
            self.refused(b.ask("drive", forward=1), "stopped")
        self.assertEqual(b.state["state"], "standing")
        b.wait(1)
        self.assertTrue(b.ask("drive", forward=1)["ok"])                        # it had let go
        self.assertTrue(b.ask("drive", forward=1, stops=n + 1)["ok"])

    def test_the_phone_is_gone(self):
        r, g, b = self.standing("dog8")
        for _ in range(5):
            b.ask("drive", forward=1, stops=b.state["stops"])
            b.wait(.3)
        self.assertEqual(b.state["state"], "walking")
        b.wait(1.3)
        s = b.state
        self.assertEqual((s["state"], s["why"]["code"]), ("standing", "silence"))
        b.wait(181)
        self.assertEqual((b.state["state"], b.state["why"]["code"]), ("resting", "idle"))
        b.wait(5)
        self.assertEqual((b.state["state"], b.watch(.1).max()), ("ready", 0))
        b.ask("set", rest_after=0)
        b.ask("stand")
        b.wait(400)
        self.assertEqual(b.state["state"], "standing")

    def test_the_robot_file_says_how_long_it_stands(self):
        """A heavy robot warms its servos by standing. Its drawing says after how long it lies down, and whoever drives it may say otherwise."""
        with tempfile.TemporaryDirectory() as t:
            xml = Path(stranger(t))
            xml.write_text(xml.read_text(encoding="utf-8").replace("<worldbody>", '<custom><numeric name="rest_after" data="60"/><numeric name="horn_jig" data="1"/></custom><worldbody>'), encoding="utf-8")
            r = w.load_robot(str(xml), servo_name="MG996R")
        d = w.robot_file(r, still(r))
        self.assertEqual((d["rest_after"], d["servo"]["jig"]), (60, True))
        plain = w.robot_file(w.load_robot("dog8"), still(w.load_robot("dog8")))
        self.assertFalse("rest_after" in plain or "jig" in plain["servo"])
        b = self.board()
        self.assertEqual(b.ask("set")["rest_after"], 180)
        self.assertTrue(b.load(w.robot_text(d))["ok"])
        self.assertEqual(b.ask("set")["rest_after"], 60)
        b.find(list(range(r.nu)), [1] * r.nu)
        b.ask("zero")
        b.wait(5)
        b.ask("done")

        def lies_after(seconds):
            b.ask("stand")
            while b.state["state"] == "rising":
                b.wait(.5)
            b.wait(seconds - 1)
            self.assertEqual(b.state["state"], "standing", seconds)
            b.wait(1.5)
            self.assertEqual((b.state["state"], b.state["why"]["code"]), ("resting", "idle"), seconds)
            b.wait(9)
            self.assertEqual((b.state["state"], b.watch(.1).max()), ("ready", 0))
        lies_after(60)
        self.assertEqual(b.ask("set", rest_after=90)["rest_after"], 90)
        b.world("reboot")
        lies_after(90)
        self.assertEqual(b.ask("set", rest_after=-1)["rest_after"], 60)
        b.world("reboot")
        lies_after(60)
        for odd, means in ((None, 180), (-5, 0), (1e9, 3600), ("x", 180)):          # whatever stands in the file, the board goes on
            self.assertTrue(b.load(w.robot_text(dict(d, rest_after=odd)))["ok"])
            self.assertEqual(b.ask("set")["rest_after"], means, odd)

    def test_stop_while_something_else_moves(self):
        r, g, b = self.ready("dog8")
        for what in ("stand", "zero", "middle"):
            b.ask(what)
            self.assertGreater(b.watch(1).max(), 0)
            b.ask("stop")
            self.assertEqual((b.state["state"], b.watch(.1).max()), ("stopped", 0), what)
        b.ask("stand")
        b.wait(8)
        b.ask("off")
        self.assertEqual((b.state["state"], b.watch(.1).max()), ("stopped", 0))

    def test_low_battery(self):
        r, g, b = self.standing("dog8", volts=12.0)
        text = json.loads(text_of(r, g))["battery"]
        self.assertAlmostEqual(b.state["volts"], 12.0, delta=.06)
        b.world("volts", text["low"] - .5)
        b.wait(1)
        self.assertEqual(b.state["state"], "standing")                          # a jerk is no empty battery
        b.world("volts", 12)
        b.wait(3)
        self.assertEqual((b.state["battery"], b.state["state"]), ("ok", "standing"))
        b.world("volts", text["low"] + .1)
        b.wait(8)
        self.assertEqual((b.state["battery"], b.state["state"]), ("warn", "standing"))
        b.world("volts", text["low"] - .3)
        for _ in range(20):
            if b.state["state"] != "standing":
                break
            b.wait(.5)
        self.assertEqual((b.state["state"], b.state["why"]["code"]), ("resting", "battery_low"))
        b.wait(5)
        self.assertEqual((b.state["state"], b.state["battery"], b.watch(.1).max()), ("low", "low", 0))
        self.refused(b.ask("stand"), "battery_low")
        b.world("volts", 12.4)
        b.wait(5)
        self.assertEqual((b.state["state"], b.state["battery"]), ("ready", "ok"))
        b.world("volts", 0)                                                      # the battery is off, the board hangs on USB
        b.wait(2)
        self.assertEqual((b.state["state"], b.state["volts"], b.state["battery"]), ("ready", None, "out"))

    def test_the_battery_is_pulled_while_the_cable_is_in(self):
        """The board lives on, on USB. If it went on with its pulses, all servos would jump when the battery comes back, with a hand still at its plug."""
        _, _, b = self.ready("dog8", volts=11.8)
        moves = dict(stand=({}, 9), zero=({}, 3), middle=({}, 4), find=({"fresh": True}, 1), **{"try": ({"plug": 12}, 1)})
        for do, (more, seconds) in moves.items():
            b.ask(do, **more)
            b.wait(seconds)
            self.assertGreater(b.watch(.1).max(), 0, do)
            if do == "stand":
                b.ask("drive", forward=1, **{"for": 9})
            b.world("volts", 0)
            b.wait(.5)
            self.assertEqual((b.watch(.1).max(), b.state["why"]["code"], b.state["battery"]), (0, "battery_out", "out"), do)
            for again, (x, _) in moves.items():                                  # and nothing begins before it is back
                self.refused(b.ask(again, **x), "battery_out")
            b.wait(20)
            b.world("volts", 11.8)
            self.assertEqual(b.watch(10).max(), 0, do)                           # it comes back, and nothing moves by itself
            s = b.state
            self.assertEqual((s["why"]["code"], s["battery"], s["need"]), ("", "ok", ""), do)
        b.ask("set", wake=True)                                                  # nor does it stand up by itself on USB alone
        b.world("volts", 0)
        b.world("reboot")
        self.assertEqual((b.watch(10).max(), b.state["state"]), (0, "ready"))
        b.world("volts", 11.8)
        b.world("reboot")
        self.assertEqual(b.state["state"], "rising")

    def test_a_loose_wire_of_the_battery_is_no_battery_that_is_out(self):
        """volts() says so: below 0, because the free pin goes where the chip pulls it."""
        r, g, b = self.standing("dog8", volts=11.8)
        b.world("volts", -1)
        b.wait(5)
        self.assertEqual((b.state["state"], b.state["battery"], b.state["volts"]), ("standing", "", None))
        self.assertTrue(b.ask("rest")["ok"])
        b.wait(6)
        self.assertTrue(b.ask("stand")["ok"])
        b.ask("off")
        b.world("volts", 0)                                                      # and a pin that nobody asks about is not looked at
        self.refused(b.ask("stand"), "battery_out")
        b.ask("set", battery=dict(pin=-1))
        self.assertTrue(b.ask("stand")["ok"])

    def test_a_battery_that_nobody_named(self):
        """It counts the cells itself: 2 of them are no empty 3."""
        for volts, state in ((7.9, "ok"), (8.4, "ok"), (6.7, "warn"), (11.8, "ok"), (12.6, "ok"), (10.1, "warn"), (15.2, "ok")):
            _, _, b = self.ready("dog8", volts=volts)
            b.wait(5)
            self.assertEqual((b.state["battery"], b.state["state"]), (state, "ready"), volts)
        r = w.load_robot("dog8")
        r.supply = "3S LiPo 2200 mAh, 10 A buck"                                 # but if somebody named it, it is that one
        self.assertFalse(json.loads(text_of(r, still(r)))["battery"].get("guess"))

    def test_looking_for_the_wires_and_going_away(self):
        r, g, b = self.ready("dog8")
        before = b.ask("setup")["setup"]
        b.ask("find")
        b.wait(1)
        b.ask("stop")
        self.assertEqual((b.state["need"], b.ask("setup")["setup"]), ("", before))
        self.assertTrue(b.ask("stand")["ok"])

    def test_the_power_dips(self):
        r, g, b = self.standing("dog8")
        b.world("dip")
        b.wait(1)
        self.assertEqual((b.state["state"], b.state["why"]["code"], b.watch(.1).max()), ("stopped", "power_dip", 0))
        b.ask("stand")
        b.wait(8)
        self.assertGreater(b.watch(.1)[:, :8].min(), 500)
        b.world("why")
        b.world("reboot")
        self.assertEqual((b.state["state"], b.state["why"]["code"]), ("ready", "brownout"))

    def test_the_servo_board_misses_the_word_off(self):
        """One spark on the wire just then, and a servo would push on for ever while everybody believes that it is loose."""
        r, g, b = self.standing("dog8")
        b.world("lost", 1)
        b.ask("off")
        self.assertEqual(b.state["state"], "stopped")
        self.assertGreater(b.watch(.02).max(), 0)
        self.assertEqual(b.watch(.6)[-1].max(), 0)

    def test_one_of_two_servo_boards_is_missing(self):
        """Then the other one must not be taken for it: every wire would be another joint."""
        r, b = w.load_robot("hexapod"), self.board()
        b.world("boards", 2)
        b.load(text_of(r, still(r)))
        plugs = list(range(3, 3 + r.nu))
        b.find(plugs, [1] * r.nu)
        b.ask("zero")
        b.wait(5)
        b.ask("done")
        self.assertEqual(b.state["state"], "ready")
        b.world("boards", 1)
        b.wait(3)
        self.assertEqual((b.state["state"], b.state["need"]), ("setup", "board"))
        for a in (b.ask("stand"), b.ask("zero"), b.ask("find")):
            self.refused(a, "no_servo_board")
            self.assertIn("two servo boards", a["say"])
        self.assertEqual(b.watch(1).max(), 0)
        b.world("boards", 2)
        b.wait(3)
        self.assertEqual((b.state["state"], b.ask("setup")["setup"]["plug"]), ("ready", plugs))

    def test_a_wire_comes_off(self):
        r, g, b = self.standing("dog8")
        b.world("loose")
        b.wait(.1)
        self.assertEqual(b.state["state"], "standing")
        b.wait(.3)
        self.assertEqual((b.state["state"], b.state["need"], b.state["why"]["code"]), ("stopped", "board", "servo_board_lost"))
        self.refused(b.ask("stand"), "no_servo_board")
        self.assertGreater(b.watch(30)[:, :8].min(), 500)                        # the servo board hears nothing and goes on. So nobody may say that all is loose
        for a in (b.ask("off"), b.ask("stop")):
            self.refused(a, "servo_board_lost")
        for say in (a["say"], b.ask("stand")["say"], b.state["why"]["say"]):
            self.assertIn("may still push: pull the battery plug first", say)
        b.world("loose", 0)
        b.wait(3)
        self.assertEqual(b.watch(4).max(), 0)                                    # the wire touches again: they all let go, and stay so
        self.assertIn("It is back, and all servos are loose now", b.state["why"]["say"])
        self.assertTrue(b.ask("off")["ok"])
        self.assertTrue(b.ask("stand")["ok"])

    def test_standing_up_when_it_gets_power(self):
        r, g, b = self.ready("dog8")
        self.assertTrue(b.ask("set", wake=True)["wake"])
        b.world("reboot")
        self.assertEqual(b.state["state"], "rising")
        b.wait(.5)
        b.world("reboot")                                                        # the supply gave in while it got up. It does not try that for ever
        s = b.state
        self.assertEqual((s["state"], s["why"]["code"]), ("ready", "brownout"))
        b.world("reboot")
        self.assertEqual(b.state["state"], "rising")
        b.wait(9)
        self.assertEqual(b.state["state"], "standing")
        b.world("reboot")
        self.assertEqual(b.state["state"], "rising")
        b.ask("off")
        b.world("why")                                                           # but not after it broke down: then somebody has to look first
        b.world("reboot")
        self.assertEqual(b.state["state"], "ready")

    def test_nothing_changes_its_body_while_it_stands(self):
        r, g, b = self.standing("dog8")
        for a in (b.ask("put", size=10), b.ask("find"), b.ask("zero"), b.ask("board"), b.ask("middle"), b.ask("forget"), b.ask("restart")):
            self.refused(a, "servos_on")

    def test_what_it_cannot(self):
        r = w.load_robot("dog8")
        _, _, b = self.standing(gait=still(r), name="dog8")                     # learned only forward
        self.refused(b.ask("drive", turn=1), "cannot")
        self.refused(b.ask("drive", forward=-1), "cannot")
        self.assertFalse(b.state["can"]["speed"])
        self.assertTrue(b.ask("drive", forward=.3)["ok"])
        self.assertEqual(b.state["stick"], [1, 0, 0])


class Messages(Firmware):
    def test_words(self):
        r, g, b = self.ready("dog8")
        self.assertEqual(b.word("stand"), "ok")
        b.wait(8)
        self.assertEqual(b.word("walk 2"), "ok")
        b.wait(1)
        self.assertIn('"state":"walking"', b.word("state"))
        self.assertEqual(b.word("stop"), "ok")
        self.assertEqual(b.word("left"), "ok")
        self.assertIn("walk 5", b.word("help"))
        self.assertIn('"code":"unknown"', b.word("dance"))

    def test_nonsense_harms_nobody(self):
        r, g, b = self.ready("dog8")
        rng = np.random.default_rng(1)
        good = ['{"id":1,"do":"trim","joint":1,"by":0.5}', '{"id":1,"do":"put","size":200,"crc":"00000000"}', '{"do":"part","at":0,"text":"\\u00e9 \\"x\\" {[1,2,{}]}"}', '{"do":"set","battery":{"pin":3,"low":7}}']
        for k in range(1500):
            x = list(str(rng.choice(good)))
            for _ in range(rng.integers(1, 5)):
                i = rng.integers(len(x))
                x[i:i + rng.integers(0, 3)] = [str(rng.choice(list('{}[]",:\\u0-+.eE x')))]
            line = "".join(x).strip()
            if not line or line[0] in "@=?!" or "restart" in line:
                continue
            b.line(line)
            json.loads(b.p.stdout.readline())
        for x in ('{"do":' + "[" * 60, '{"do":"' + "x" * 3000 + '"}', '{"do":"drive","forward":1e99}', '{"do":"drive","forward":null}', '{"id":"a","do":"state"}'):
            b.line(x)
            json.loads(b.p.stdout.readline())
        b.ask("off")
        self.assertIn(b.state["state"], ("ready", "setup", "stopped"))

    def test_a_broken_file_changes_nothing(self):
        r, g, b = self.ready("dog8")
        text = text_of(r, g, "pca9685")
        d = json.loads(text)
        short = json.loads(text)
        short["walk"]["waves"][0][2].pop()
        bad = {"half of it": text[:len(text) // 2], "no robot": '{"a":1}', "a number is missing": json.dumps(short), "newer": json.dumps({**d, "itwalks": 99}), "33 joints": json.dumps({**d, "joints": d["joints"] * 5}),
               "no JSON": "x" * 100, "a joint from nowhere to nowhere": json.dumps({**d, "joints": [{**d["joints"][0], "low": 50, "high": -50}] + d["joints"][1:]}), "DYNAMIXEL": json.dumps({**d, "servo": {"name": "x", "bus": "dynamixel"}})}
        for why, x in bad.items():
            with self.subTest(why):
                a = b.load(x)
                self.refused(a, "bad_file")
                self.assertEqual((b.state["state"], b.state["robot"]), ("ready", "dog8"))
        b.ask("put", size=len(text), crc="12345678")
        for at in range(0, len(text), 1024):
            a = b.ask("part", at=at, text=text[at:at + 1024])
        self.refused(a, "bad_file")
        b.ask("put", size=3000)
        b.ask("part", at=0, text="a" * 1000)
        self.refused(b.ask("part", at=2000, text="b"), "bad_part")
        self.refused(b.ask("put", size=1e9), "too_big")
        b.world("reboot")
        self.assertEqual((b.state["state"], b.state["robot"], b.state["file"]), ("ready", "dog8", zlib.crc32(text.encode())))

    def test_the_order_of_the_keys_does_not_matter(self):
        r = w.load_robot("dog8")
        d, b = json.loads(text_of(r, still(r))), self.board()
        self.assertTrue(b.load(json.dumps(dict(reversed(d.items()))))["ok"])
        self.assertEqual(b.state["robot"], "dog8")

    def test_the_wifi(self):
        b = self.board()
        a = b.ask("wifi")
        self.assertRegex(a["name"], r"^itwalks-[a-z2-9]{4}$")
        self.assertRegex(a["password"], r"^[a-z2-9]{4}-[a-z2-9]{4}$")
        self.refused(b.ask("wifi", password="short"), "short_password")
        self.assertEqual(b.ask("wifi", name='My "dog"', password="long enough")["name"], 'My "dog"')
        b.world("reboot")
        self.assertEqual([b.ask("wifi")[k] for k in ("name", "password")], ['My "dog"', "long enough"])

    def test_the_memory_does_not_wear_out(self):
        """Whoever sends the same setting again and again: it is written once."""
        r, g, b = self.ready("dog8")
        b.ask("set", rest_after=100)
        files = [b.folder / "board.json", b.folder / "setup.json"]
        before = [f.stat().st_ino for f in files]                                 # a new file comes with every write
        for _ in range(20):
            b.ask("set", rest_after=100)
            b.ask("wifi", home="")
        b.ask("zero")
        b.wait(3)
        b.ask("done")
        self.assertEqual([f.stat().st_ino for f in files], before)
        b.ask("set", rest_after=101)
        self.assertNotEqual(files[0].stat().st_ino, before[0])

    def test_letters_that_are_none(self):
        """A robot file from an old editor: half a letter in a message, and every browser would hang up on it, again and again."""
        r, b = w.load_robot("dog8"), self.board()
        raw = text_of(r, still(r)).replace('"dog8"', '"M\xfcller \u00fc"', 1).encode("latin-1", "replace")
        b.p.stdin.flush()
        b.p.stdin.buffer.write(json.dumps({"id": 7, "do": "put", "size": len(raw)}).encode() + b"\n")
        for at in range(0, len(raw), 1000):
            part = json.dumps(raw[at:at + 1000].decode("latin-1"), ensure_ascii=False).encode("latin-1")
            b.p.stdin.buffer.write(b'{"id":7,"do":"part","at":%d,"text":%s}\n' % (at, part))
        b.p.stdin.buffer.write(b"?\n")
        b.p.stdin.buffer.flush()
        rows = [b.p.stdout.buffer.readline().decode("utf-8") for _ in range(len(range(0, len(raw), 1000)) + 2)]        # each one is right UTF-8
        self.assertEqual(json.loads(rows[-1])["robot"], "M?ller ?")

    def test_anybody_says_anything(self):
        """Conversations without sense, wires that come off, batteries that run empty: fuzz.cpp looks at every pulse meanwhile."""
        with tempfile.TemporaryDirectory() as t:
            p = subprocess.run(["c++", "-std=c++17", "-Wall", "-Wextra", "-Wno-unused-parameter", "-O1", *FLAGS, str(FIRMWARE / "test/fuzz.cpp"), str(FIRMWARE / "itwalks/brain.cpp"), "-o", t + "/fuzz"], capture_output=True, text=True)
            self.assertFalse(p.returncode or "warning" in p.stderr, p.stderr[:3000])
            for seed in (os.environ.get("FIRMWARE_SEEDS") or "1 2").split():
                p = subprocess.run([t + "/fuzz", seed, "60", *map(str, (FIRMWARE / "sim/robot-dog.json", FIRMWARE / "test/robot-dog8.json", FIRMWARE / "test/robot-otto.json"))], capture_output=True)
                self.assertEqual(p.returncode, 0, f"seed {seed}: " + p.stderr.decode("utf-8", "replace")[:4000])
                for x in p.stdout.decode("utf-8").splitlines():                    # and every answer is a message
                    if x.startswith("{"):
                        json.loads(x)

    def test_every_word_of_it_is_written_down(self):
        """PROTOCOL.md names every message, state and code of brain.cpp, and none that is not there."""
        code = "".join((FIRMWARE / "itwalks" / f).read_text(encoding="utf-8") for f in ("brain.cpp", "brain.h", "link.h", "itwalks.ino"))
        paper = (FIRMWARE / "PROTOCOL.md").read_text(encoding="utf-8")
        codes = set(re.findall(r'(?:\bno|because)\("(\w+)"', code))
        for c in codes | set(re.findall(r'\bis\("(\w+)"\)', code.split("void Brain::obey")[1])) | set(re.search(r"STATES\[\] = \{(.*?)\}", code)[1].replace('"', "").split(", ")):
            self.assertIn(f"`{c}`", paper)
        table = paper.split("## Codes")[1].split("\n## ")[0]
        self.assertEqual(set(re.findall(r"^\| `(\w+)`", table, re.M)) - {"code"}, codes)

    def test_the_browser_has_the_same_program(self):
        """sim/core.js was built from what lies here. Else: python firmware/build.py sim"""
        self.assertIn(build.sources(), (FIRMWARE / "sim/core.js").read_text(encoding="utf-8").splitlines()[0])

    def test_the_pages_in_the_program_are_those_in_the_folder(self):
        """Else: python firmware/build.py pages"""
        with tempfile.TemporaryDirectory() as t:
            build.pages(to=Path(t, "pages.h"))
            data = lambda text: [gzip.decompress(bytes(map(int, x.split(",")))) for x in re.findall(r"PAGE_\w+\[\] = \{([\d,]+)\}", text)]        # another zlib packs it another way
            self.assertEqual(data(Path(t, "pages.h").read_text(encoding="utf-8")), data((FIRMWARE / "itwalks/pages.h").read_text(encoding="utf-8")))


@unittest.skipUnless(hasattr(socket, "AF_UNIX"), "no sockets as on an ESP32")
class Radio(Firmware):
    """link.h with real sockets of this computer, in real time: the page, HTTP, WebSocket."""
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.exe = Board.exe + "-live"
        if not Path(cls.exe).exists():
            p = subprocess.run(["c++", "-std=c++17", "-Wall", "-Wextra", "-Wno-unused-parameter", "-O1", *FLAGS, "-DLIVE", str(FIRMWARE / "test/pc.cpp"), str(FIRMWARE / "itwalks/brain.cpp"), "-o", cls.exe, "-pthread"], capture_output=True, text=True)
            if p.returncode or "warning" in p.stderr:
                raise AssertionError(p.stderr[:3000])

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.p = subprocess.Popen([self.exe, t.name, str(self.port)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        for stop in (self.p.stdout.close, self.p.stdin.close, self.p.wait, self.p.kill):
            self.addCleanup(stop)
        self.assertEqual(self.p.stdout.readline(), "up\n")
        self.until(lambda: self.http("GET", "/state"))

    def until(self, what, seconds=40):
        end = time.time() + seconds
        while time.time() < end:
            try:
                x = what()
                if x:
                    return x
            except OSError:
                pass
            time.sleep(.03)
        self.fail("it took too long")

    def http(self, way, path, body=None, **headers):
        """-> status, headers, body"""
        with socket.create_connection(("127.0.0.1", self.port), 5) as s:
            h = {"Host": f"127.0.0.1:{self.port}", **{k.replace("_", "-"): v for k, v in headers.items()}}
            raw = body.encode() if isinstance(body, str) else body
            if raw is not None:
                h["Content-Length"] = len(raw)
            s.sendall((f"{way} {path} HTTP/1.1\r\n" + "".join(f"{k}: {v}\r\n" for k, v in h.items()) + "\r\n").encode() + (raw or b""))
            got = b""
            while part := s.recv(65536):
                got += part
        head, _, rest = got.partition(b"\r\n\r\n")
        lines = head.decode().split("\r\n")
        return int(lines[0].split()[1]), dict(x.split(": ", 1) for x in lines[1:]), rest

    def do(self, what, **more):
        return json.loads(self.http("POST", "/do", json.dumps({"id": 3, "do": what, **more}))[2])

    def state(self):
        return json.loads(self.http("GET", "/state")[2])

    def web(self, **k):
        s = Socket(self.port, **k)
        self.addCleanup(s.s.close)
        return s

    def robot(self, name="dog8"):
        """Loaded, and set up by hand."""
        r = w.load_robot(name)
        text = text_of(r, still(r, drive=drive_for(r)), "pca9685")
        self.assertEqual(self.http("PUT", "/robot.json", text)[0], 200)
        self.do("find")
        for j in range(r.nu):
            self.do("moved", joint=j, way=1)
        self.do("zero")
        self.until(lambda: self.state()["zero"]["there"])
        self.do("done")
        return r, text

    def test_the_page(self):
        code, h, body = self.http("GET", "/")
        self.assertEqual((code, h["Content-Encoding"], int(h["Content-Length"])), (200, "gzip", len(body)))
        page = gzip.decompress(body).decode()
        self.assertEqual(page, build.together(FIRMWARE / "pages/index.html")[0].decode())          # else: python firmware/build.py pages
        self.assertLess(len(body), 100_000)
        self.assertNotRegex(page, r"https?://(?!www\.w3\.org)")                                       # the phone has no internet in this WiFi
        self.assertEqual(self.http("GET", "/nothing")[0], 404)
        self.assertEqual(self.http("GET", "/robot.json")[0], 404)
        code, h, _ = self.http("GET", "/generate_204", Host="connectivitycheck.gstatic.com")            # a phone that looks for the internet is sent to the page
        self.assertEqual((code, h["Location"]), (302, "http://192.168.4.1/"))

    def test_a_robot_file(self):
        r, text = self.robot()
        code, _, body = self.http("GET", "/robot.json")
        self.assertEqual((code, body.decode()), (200, text))
        code, _, body = self.http("PUT", "/robot.json", text[:-200])
        self.assertEqual((code, json.loads(body)["code"]), (422, "bad_file"))
        self.assertEqual(self.http("GET", "/robot.json")[2].decode(), text)
        big = json.loads(text)
        big["picture"]["more"] = "x" * 150000                                    # a drawing with many corners
        self.assertEqual(self.http("PUT", "/robot.json", json.dumps(big))[0], 200)
        self.assertEqual(json.loads(self.http("GET", "/robot.json")[2]), big)
        self.assertEqual(self.state()["state"], "ready")                           # the same body: wires and zero stay
        self.assertEqual(self.http("PUT", "/robot.json", Content_Length=500000)[0], 413)
        self.do("stand")
        code, _, body = self.http("PUT", "/robot.json", json.dumps(big))           # refused at the first letter, and the answer still arrives
        self.assertEqual((code, json.loads(body)["code"]), (422, "servos_on"))

    def test_driving(self):
        self.robot()
        self.assertTrue(self.do("stand")["ok"])
        self.until(lambda: self.state()["state"] == "standing")
        a, b = self.web(), self.web()                                               # not before: a slow computer takes long to get up, and the board leaves a guest who does not read
        n = self.state()["stops"]
        for _ in range(5):
            self.assertTrue(a.answer({"do": "drive", "forward": 1, "stops": n})["ok"])
            time.sleep(.1)
        self.assertEqual(self.state()["state"], "walking")
        self.assertTrue(b.answer({"do": "stop"})["ok"])
        self.assertEqual(a.answer({"do": "drive", "forward": 1, "stops": n})["code"], "stopped")
        news = [json.loads(x) for k, x in (a.next() for _ in range(3)) if k == 1]
        self.until(lambda: json.loads(a.next()[1]).get("stops") == n + 1)           # and it is told about it
        self.assertTrue(all("event" in x for x in news))
        self.assertTrue(a.answer({"do": "drive", "forward": 1, "stops": n + 1})["ok"])
        self.until(lambda: self.state()["state"] == "walking")
        a.s.close()
        s = self.until(lambda: (x := self.state())["state"] == "standing" and x, 3)
        self.assertEqual(s["why"]["code"], "silence")
        self.assertTrue(b.answer({"do": "watch", "hz": 20})["ok"])
        poses = [x for x in (json.loads(b.next()[1]) for _ in range(20)) if x["event"] == "pose"]
        self.assertGreater(len(poses), 12)
        self.assertEqual(len(poses[-1]["deg"]), 8)

    def test_no_page_from_elsewhere(self):
        for origin in ("http://example.com", "https://abdumutalipabay0.github.io", "null"):
            self.assertEqual(self.http("POST", "/do", '{"do":"stand"}', Origin=origin)[0], 403)
            self.assertEqual(self.http("PUT", "/robot.json", "{}", Origin=origin)[0], 403)
            self.assertIn(b"403", self.web(origin=origin).head)
        here = f"http://127.0.0.1:{self.port}"
        self.assertEqual(self.http("POST", "/do", '{"do":"state"}', Origin=here)[0], 200)
        self.assertIn(b"101", self.web(origin=here).head)
        self.assertEqual(self.http("POST", "/do", '{"do":"state"}', Host="evil.example")[0], 403)          # a name from elsewhere that points here
        self.assertEqual(self.http("GET", "/state", Host="itwalks-ab2c.local")[0], 200)

    def test_the_password_stays_on_the_cable(self):
        self.assertNotIn("password", self.do("wifi"))
        self.assertNotIn("password", self.web().answer({"do": "wifi"}))
        self.p.stdin.write('{"do":"wifi"}\n')
        self.p.stdin.flush()
        self.assertIn('"password"', self.p.stdout.readline())

    def test_a_guest_in_your_wifi_does_not_lock_you_out(self):
        """He may drive it. Its WiFi and its memory are for whoever is in its own WiFi, or has it on the cable."""
        self.robot()
        self.assertTrue(self.do("wifi", home="mine", home_password="12345678")["ok"])
        self.p.stdin.write("!far 1\n")
        self.p.stdin.flush()
        self.until(lambda: not self.do("wifi", password="87654321")["ok"])
        for a in (self.do("wifi", name="his"), self.do("wifi", home=""), self.do("forget"), self.web().answer({"do": "forget"})):
            self.refused(a, "too_far")
        self.assertTrue(self.do("wifi")["ok"] and self.do("stand")["ok"])
        self.p.stdin.write('{"do":"wifi","password":"mine-again"}\n')
        self.p.stdin.flush()
        self.assertIn('"password":"mine-again"', self.p.stdout.readline())

    def test_who_keeps_it_busy_does_not_keep_others_out(self):
        idle = [socket.create_connection(("127.0.0.1", self.port), 5) for _ in range(12)]
        for s in idle:
            self.addCleanup(s.close)
        idle[3].sendall(b"GET / HT")
        self.assertTrue(self.do("stop")["ok"])
        w_ = self.web()
        for _ in range(30):
            self.state()
        self.assertTrue(w_.answer({"do": "stop"})["ok"])                          # an open page stays longer than one that only fetches something

    def test_nonsense(self):
        rng = np.random.default_rng(2)
        for k in range(60):
            with socket.create_connection(("127.0.0.1", self.port), 5) as s:
                x = [b"GET /ws HTTP/1.1\r\nHost: 1.2.3.4\r\nSec-WebSocket-Key: a\r\n\r\n" + rng.bytes(300), rng.bytes(200) + b"\r\n\r\n", b"GET " + b"/" * 3000 + b"\r\n\r\n",
                     b"POST /do HTTP/1.1\r\nHost: 1.2.3.4\r\nContent-Length: -5\r\n\r\n{}", b"POST /do HTTP/1.1\r\nHost: 1.2.3.4\r\nContent-Length: 99999999999\r\n\r\n{}"][k % 5]
                s.sendall(x)
        ws = self.web()
        ws.send({"do": "x" * 4000})
        self.assertEqual(self.until(lambda: next(x for k, x in iter(ws.next, None) if k == 8)), b"\x03\xf1")
        self.assertTrue(self.do("state")["ok"])
        self.assertIsNone(self.p.poll())

    def test_every_name_is_this_robot(self):
        """The name server that makes the page open by itself."""
        with tempfile.TemporaryDirectory() as t:
            Path(t, "n.cpp").write_text(f'''#include "{(FIRMWARE / "itwalks/link.h").as_posix()}"
int main() {{ uint8_t p[300]; int n = fread(p, 1, 200, stdin); fwrite(p, 1, nameFor(p, n, sizeof(p)), stdout); }}''')
            subprocess.run(["c++", "-std=c++17", "-w", t + "/n.cpp", str(FIRMWARE / "itwalks/brain.cpp"), "-o", t + "/n"], check=True)
            ask = lambda kind: subprocess.run([t + "/n"], input=b"\x12\x34\x01\x00\0\1\0\0\0\0\0\0\7captive\5apple\3com\0\0" + kind + b"\0\1", capture_output=True).stdout
            a = ask(b"\1")
            self.assertEqual((a[:2], a[2] >> 7, a[6:8], a[-4:]), (b"\x12\x34", 1, b"\0\1", bytes([192, 168, 4, 1])))
            self.assertEqual(ask(b"\x1c")[6:8], b"\0\0")
            self.assertEqual(subprocess.run([t + "/n"], input=b"\0" * 11, capture_output=True).stdout, b"")


class File(unittest.TestCase):
    def test_the_command_leaves_it(self):
        there = Path(__file__).resolve().parent.parent / "examples/otto"
        with tempfile.TemporaryDirectory() as t:
            code, out, err = run("sketch", str(there / "otto.json"), str(there / "gait.json"), "-o", t)
            self.assertEqual((code, err), (0, ""))
            self.assertIn("robot-otto.json", out)
            d = json.loads(Path(t, "robot-otto.json").read_text(encoding="utf-8"))
        self.assertEqual([j["says"] for j in d["joints"]], ["left hip turn", "left hip side", "right hip turn", "right hip side"])
        self.assertTrue(all("plug" not in j for j in d["joints"]))                # its pins are those of a Nano
        self.assertFalse(d["lies"])

    def test_who_gets_a_file(self):
        with tempfile.TemporaryDirectory() as t:
            r = w.load_robot("lizard")
            path, why = w.write_robot(r, still(r), t)
            self.assertIsNone(path)
            self.assertIn("XL330", why)
            r = w.load_robot("dog8")
            g = still(r, drive=drive_for(r))
            path, _ = w.write_robot(r, g, t)
            text = path.read_text(encoding="utf-8")
            self.assertLess(len(text), 20000)
            broken = json.loads(text)
            broken["walk"]["waves"][0][1][0] += 8
            with self.assertRaisesRegex(w.Problem, "does not do what controller.py does"):
                w.same_walk(json.dumps(broken), r, g, w.play)

    def test_a_drawing_with_very_many_corners(self):
        """A phone gets it with fewer, in the same size and place."""
        with tempfile.TemporaryDirectory() as t:
            a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 161), np.linspace(0, np.pi, 81))
            P = np.stack([.07 * np.cos(a) * np.sin(b), .035 * np.sin(a) * np.sin(b), .02 * np.cos(b) + .01], -1)
            quads = [P[:-1, :-1], P[1:, :-1], P[1:, 1:], P[:-1, 1:]]
            T = np.concatenate([np.stack([quads[i] for i in k], 2).reshape(-1, 3, 3) for k in ((0, 1, 2), (0, 2, 3))]).astype("<f4")
            raw = np.zeros(len(T), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
            raw["v"] = T
            Path(t, "egg.stl").write_bytes(b"\0" * 80 + len(T).to_bytes(4, "little") + raw.tobytes())
            path = Path(stranger(t))
            path.write_text(path.read_text().replace('<worldbody>', '<asset><mesh name="egg" file="egg.stl"/></asset><worldbody>', 1).replace('mass=".16"/>', 'mass=".16"/><geom type="mesh" mesh="egg" contype="0" conaffinity="0" group="2" mass="0" pos="0 0 .03"/>', 1))
            r = w.load_robot(str(path), servo_name="MG90S")
            begin = time.time()
            text = text_of(r, still(r))
            self.assertLess(time.time() - begin, 5)
        self.assertGreater(len(T), 20000)
        self.assertLess(len(text), 90000)
        d = json.loads(text)["picture"]
        mesh, shape = d["meshes"][0], next(s for x in d["links"] for s in x["shapes"] if "mesh" in s)
        v = np.frombuffer(base64.b64decode(mesh["points"]), "<i2").reshape(-1, 3) * mesh["unit"]
        f = np.frombuffer(base64.b64decode(mesh["faces"]), "<u2").reshape(-1, 3)
        self.assertTrue(1500 < len(f) <= 5000 and f.max() == len(v) - 1)
        self.assertEqual(shape["mesh"], 0)
        size = np.sort(np.ptp(v, 0))
        np.testing.assert_allclose(size, [40, 70, 140], atol=1)
        off = np.abs(np.linalg.norm((v - (v.min(0) + v.max(0)) / 2) / (np.ptp(v, 0) / 2), axis=1) - 1)          # every corner is still on the egg
        self.assertLess(off.max(), .03)

    def test_what_nobody_sees_is_not_sent(self):
        """A box with a fine ball inside it, and beside it a ball that is not hidden: the triangles go where one can look."""
        a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 81), np.linspace(0, np.pi, 41))
        P = np.stack([np.cos(a) * np.sin(b), np.sin(a) * np.sin(b), np.cos(b)], -1)
        quads = [P[:-1, :-1], P[1:, :-1], P[1:, 1:], P[:-1, 1:]]
        ball = np.concatenate([np.stack([quads[i] for i in k], 2).reshape(-1, 3) for k in ((0, 1, 2), (0, 2, 3))])
        box = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
        sides = np.array([[0, 1, 3], [0, 3, 2], [4, 7, 5], [4, 6, 7], [0, 5, 1], [0, 4, 5], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]])
        rows = np.arange(len(ball)).reshape(-1, 3)
        out = w.thinner([(box * .05, sides), (ball * .03, rows), (ball * .03 + [.1, 0, 0], rows)], [0, 0, 0], 3000)
        self.assertEqual((len(out[0][1]), len(out[1][1])), (12, 0))
        self.assertTrue(1500 < len(out[2][1]) <= 2988)
        same = w.thinner([(box * .05, sides), (ball * .03, rows), (ball * .03 + [.1, 0, 0], rows)], [0, 1, 0], 3000)
        self.assertGreater(len(same[1][1]), 500)                      # it moves by itself: then it can come out

    def test_the_picture_is_the_robot(self):
        """Put together as PROTOCOL.md says, every link stands where MuJoCo has it."""
        import mujoco
        turn = lambda q: np.array([[1 - 2 * (q[2] ** 2 + q[3] ** 2), 2 * (q[1] * q[2] - q[0] * q[3]), 2 * (q[1] * q[3] + q[0] * q[2])],
                                   [2 * (q[1] * q[2] + q[0] * q[3]), 1 - 2 * (q[1] ** 2 + q[3] ** 2), 2 * (q[2] * q[3] - q[0] * q[1])],
                                   [2 * (q[1] * q[3] - q[0] * q[2]), 2 * (q[2] * q[3] + q[0] * q[1]), 1 - 2 * (q[1] ** 2 + q[2] ** 2)]])
        for name in BODIES:
            r = w.load_robot(name)
            d = w.robot_file(r, still(r))
            rng = np.random.default_rng(5)
            deg = np.array([rng.uniform(j["low"], j["high"]) for j in d["joints"]])
            q = mujoco.MjData(r.model)
            q.qpos[:] = r.home
            q.qpos[r.qadr] = np.radians(deg)
            mujoco.mj_kinematics(r.model, q)
            P = d["picture"]
            place = []
            for link in P["links"]:
                if link["on"] < 0:
                    R, p = turn(P["up"]), np.array([0, 0, P["high"]])
                else:
                    R0, p0 = place[link["on"]]
                    R, p = R0 @ turn(link["turned"]), p0 + R0 @ link["at"]
                for t in link["turns"]:
                    a = math.radians(t.get("start", 0) + t.get("share", 1) * (deg[t["joint"]] if "joint" in t else 0) - t.get("drawn", 0))
                    S = turn([math.cos(a / 2), *(math.sin(a / 2) * np.array(t["axis"]))])
                    p, R = p + R @ (np.array(t["at"]) - S @ t["at"]), R @ S
                place.append((R, p))
            bodies = [b for b in range(1, r.model.nbody) if b == r.root or r._under(r.model, b, r.root)]
            for b, (R, p) in zip(bodies, place):
                np.testing.assert_allclose(p, q.xpos[b] * 1000, atol=.6, err_msg=name)
                np.testing.assert_allclose(R, q.xmat[b].reshape(3, 3), atol=.002, err_msg=name)
            self.assertTrue(any(x["shapes"] for x in P["links"]))


if __name__ == "__main__":
    unittest.main()
