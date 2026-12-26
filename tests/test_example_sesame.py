"""The example for Sesame: its drawing, its two programs, its pins and the published walk belong together, and the programs are those that itwalks writes today.
Run: python tests/test_example_sesame.py"""
import importlib.util
import json
import math
import shutil
import socket
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from test_board import CHIPS, STUBS, Compiled  # noqa: E402
from test_itwalks import run, w  # noqa: E402

HERE = Path(__file__).resolve().parent.parent / "examples/sesame"
POWER = ("--power", "2S LiPo 1000 mAh 25C, 5 V 5 A BEC")
# Sesame's firmware, commit fe4a1aa: enum ServoName and runStandPose in movement-sequences.h, servoPins in sesame-firmware-main.ino
ORDER = ("R1", "R2", "L1", "L2", "R4", "R3", "L3", "L4")
STAND = (135, 45, 45, 135, 0, 180, 0, 180)
PINS = {"S2 Mini": (1, 2, 4, 6, 8, 10, 13, 14), "V3.2": (4, 5, 6, 7, 10, 11, 12, 13)}
FOLDER = {"S2 Mini": (HERE, "ESP32-S2", ()), "V3.2": (HERE / "distro-v3.2", "ESP32-S3", ("--wiring", str(HERE / "distro-v3.2/wiring.json")))}
JOINT = dict(L1="fore0_L", L3="fore1_L", R1="fore0_R", R3="fore1_R", L2="hind0_L", L4="hind1_L", R2="hind0_R", R4="hind1_R")
# Where a foot goes when the angle of a servo grows, seen on their picture sesame-angle-guide.png and in the axes of Sesame Studio, commit b53bac2, assets/model/manifest.json
GROWS = dict(R1="forward", R2="forward", L1="back", L2="back", R3="down", L4="down", L3="up", R4="up")
PULSE = lambda angle: 732 + angle * 1768 // 180         # ESP32Servo 3.0.9: attach(pin, 732, 2929) becomes 732 to 2500, and write(angle) lies between them


class Sesame(Compiled):
    @classmethod
    def setUpClass(cls):
        cls.r = w.load_robot(str(HERE / "robot.json"))
        cls.gait = json.loads((HERE / "gait.json").read_text(encoding="utf-8"))
        cls.ino = {k: (f / "arduino/sesame/sesame.ino").read_text(encoding="utf-8") for k, (f, *_) in FOLDER.items()}

    def foot(self, end_side, q):
        m, d = self.r.model, w.mujoco.MjData(self.r.model)
        d.qpos[:] = self.r.start_state()[1:1 + m.nq]
        d.qpos[self.r.qadr] = q
        w.mujoco.mj_kinematics(m, d)
        return next(d.geom_xpos[g] for b, _, gs in self.r.feet if m.body(b).name == end_side for g in gs if m.geom_type[g] == w.G.mjGEOM_SPHERE).copy()

    def test_the_drawing_has_the_published_sizes(self):
        r = self.r
        self.assertEqual((r.nu, len(r.feet), r.symmetric), (8, 4, True))
        self.assertAlmostEqual(r.mass, .262, delta=.001)                     # 224 g on a builder's scale and a battery of 38 g
        np.testing.assert_array_equal(r.home[r.qadr], 0)                     # it stands as the firmware's Stand
        at = {n: r.model.body(n).pos * 1000 for n in r.names}
        hip, knee = at["fore0_L"], at["fore1_L"]
        np.testing.assert_allclose((2 * hip[0], 2 * hip[1]), (48.4, 50.8), atol=.05)                    # their hips, and from there to the lower servo
        np.testing.assert_allclose(knee, (17.01, 35.07, -22.93), atol=.05)
        foot = self.foot("fore1_L", np.zeros(8))
        self.assertAlmostEqual((self.foot("fore1_L", np.zeros(8)) - self.foot("fore1_R", np.zeros(8)))[1] * 1000, 2 * (25.4 + 35.07 - 15.5), delta=.1)
        self.assertGreater(foot[0], self.foot("hind1_L", np.zeros(8))[0])
        self.assertLess(sum(f.stat().st_size for f in HERE.rglob("*") if f.is_file()), 500_000)

    def test_each_servo_turns_the_way_of_theirs(self):
        for board, (_, chip, extra) in FOLDER.items():
            r = w.load_robot(str(HERE / "robot.json"), wiring=extra[1] if extra else None)
            self.assertEqual(r.wiring["board"], chip)
            for k, s in enumerate(ORDER):
                i = r.names.index(JOINT[s])
                self.assertEqual((r.wiring["place"][i], r.wiring["zero"][i], bool(r.wiring["told"][i])), (PINS[board][k], PULSE(STAND[k]), True), s)
                q = np.zeros(8)
                inside = 1 if r.range[i][1] > .1 else -1                     # a lower servo stands at one end of its way: move it back and turn the answer round
                q[i] = .1 * inside
                end = JOINT[s].replace("0_", "1_")
                went = (self.foot(end, q) - self.foot(end, np.zeros(8))) * inside * r.wiring["way"][i]
                x = went[2] if s[1] in "34" else went[0]
                self.assertEqual(("up" if x > 0 else "down") if s[1] in "34" else ("forward" if x > 0 else "back"), GROWS[s], s)

    def test_the_programs_are_those_that_itwalks_writes(self):
        """`sketch` with the files of the folder, and nothing changed by hand. The tool keeps a password that it finds."""
        for board, (folder, _, extra) in FOLDER.items():
            with self.subTest(board), tempfile.TemporaryDirectory() as t:
                there = Path(t, "arduino/sesame")
                there.mkdir(parents=True)
                shutil.copy(folder / "arduino/sesame/sesame.ino", there)
                code, _, err = run("sketch", str(HERE / "robot.json"), str(HERE / "gait.json"), *POWER, "--phone", *extra, "-o", t)
                self.assertEqual((code, err), (0, ""))
                for f in ("sesame.ino", "phone.h"):
                    self.assertEqual((there / f).read_text(encoding="utf-8"), (folder / "arduino/sesame" / f).read_text(encoding="utf-8"), f)
                self.assertEqual(sorted(p.name for p in there.iterdir()), ["phone.h", "sesame.ino"])

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_on_the_board(self):
        """Their pins, their pulses in Stand, and no servo that is sent far away at once. PHONE 0 where it walks: that stand-in has no WiFi. How the page drives is in tests/test_phone.py."""
        for board, (_, chip, _) in FOLDER.items():
            stand = {pin: PULSE(a) for pin, a in zip(PINS[board], STAND)}
            for core in ("", ", old core"):
                with self.subTest(board + core):
                    self.build(self.ino[board].replace("#define PHONE 1", "#define PHONE 0"), CHIPS[chip + core])
                    if hasattr(socket, "AF_UNIX"):                           # as it lies in the folder, with its page
                        ino = FOLDER[board][0] / "arduino/sesame/sesame.ino"
                        p = subprocess.run(["c++", "-std=c++17", "-Wall", "-fsyntax-only", "-DLIVE", *CHIPS[chip + core], "-I", str(STUBS), f'-DSKETCH="{ino.as_posix()}"', str(STUBS / "live.cpp")], capture_output=True, text=True)
                        self.assertEqual((p.returncode, "phone.h" in p.stderr), (0, False), p.stderr[:2000])
                    us = lambda got: 1500 + got * 2000 / math.pi
                    self.assertTrue(np.isnan(self.play(50)).all())           # nothing moves unasked
                    for letter in "cg":                                      # the setup and the standing pose: both are their Stand
                        got = us(self.play(150, f"5:{letter}"))[-1]
                        self.assertEqual(sorted(self.pins.values()), sorted(PINS[board]))
                        for i, v in enumerate(got):
                            self.assertAlmostEqual(v, stand[self.pins[i]], delta=1.3)                    # a step of 14 bits is 1.2 us
                    self.env["WATCH"] = "1"
                    got = us(self.play(700, "5:g", "400:w", "500:a", "560:q", "620:s"))
                    first = np.array([got[np.argmax(~np.isnan(x)), i] for i, x in enumerate(got.T)])
                    want = np.array([stand[self.pins[i]] for i in range(8)])
                    self.assertLess(np.abs(first - want).max(), 500)         # the first pulse of each servo: less than 45 degrees from Stand
                    self.assertEqual(len({v for v in self.starts.values()}), 8)                          # one servo after the other
                    up = np.abs(np.diff(got[:400], axis=0))
                    self.assertLess(np.nanmax(up), .7 * .02 * 636.6 + 2.6)   # and up from there slowly
                    self.assertTrue((np.nanmin(got) >= 500) and (np.nanmax(got) <= 2500.6))
                    del self.env["WATCH"]

    def test_the_published_walk(self):
        sys.path.insert(0, str(HERE))
        self.addCleanup(sys.path.remove, str(HERE))
        for name, ticks in (("published_gait", 36), ("first_gait", 46)):
            sys.modules.pop("published_gait", None)
            spec = importlib.util.spec_from_file_location(name, HERE / f"{name}.py")
            p = importlib.util.module_from_spec(spec)
            sys.modules[name] = p
            self.addCleanup(sys.modules.pop, name, None)
            spec.loader.exec_module(p)
            stands = p.act(0, None, None, forward=0)
            np.testing.assert_allclose(list(stands.values()), 0, atol=1e-9)
            self.assertEqual(sorted(stands), sorted(self.r.names))
            asked = [p.act(0, None, None) for _ in range(300)]
            seen = np.array([[a[n] for n in self.r.names] for a in asked])
            np.testing.assert_allclose(seen[100:140], seen[100 + ticks:140 + ticks], atol=1e-9)          # it repeats itself
            self.assertGreater(np.abs(seen[100:140] - seen[101:141]).max(), .1)
            lo, hi = self.r.range.T
            spare = .02 + .05 * (name == "first_gait")                       # at 180 degrees R1 and L2 are 39.8 out, and we stop at 39. The old walk begins with R2 48.6 in, and we stop at 45
            self.assertTrue((seen >= lo - spare).all() and (seen <= hi + spare).all(), name)

    def test_the_hips_keep_apart(self):
        """Both hips of a side touch when each is turned in by 60 degrees from Stand, worked out with the parts of Sesame Studio. If a servo turns 180 degrees for 732 to 2500 us instead of
        500 to 2500, it goes 13% further than we count: then too there must be room for horns that are 8 degrees off."""
        i = [self.r.names.index(n) for n in ("fore0_L", "fore0_R", "hind0_L", "hind0_R")]
        inward = np.degrees(np.abs(self.r.range[i])).max()
        self.assertLessEqual(inward * 2000 / 1768 + 8, 60)


if __name__ == "__main__":
    unittest.main()
