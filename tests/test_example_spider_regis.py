"""The example for Regis Hsu's spider robot: its drawing, its program and its pins belong together, and the program is the one that itwalks writes today.
Run: python tests/test_example_spider_regis.py"""
import importlib.util
import json
import math
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from test_board import BOARDS, Compiled  # noqa: E402
from test_itwalks import run, w  # noqa: E402

HERE = Path(__file__).resolve().parent.parent / "examples/spider-regis"
# lift, knee, turn of his legs 0 to 3, and the angles that his program sends for a leg: a, the upper leg above the horizontal; b, the angle inside the knee; g, the leg turned forward or, behind, backward
PINS = {"front_R": (2, 3, 4), "back_R": (5, 6, 7), "front_L": (8, 9, 10), "back_L": (11, 12, 13)}
SENT = {"front_R": lambda a, b, g: (90 - a, b, 90 + g), "back_R": lambda a, b, g: (90 + a, 180 - b, 90 - g),
        "front_L": lambda a, b, g: (90 + a, 180 - b, 90 - g), "back_L": lambda a, b, g: (90 - a, b, 90 + g)}


def legs(r, q):
    """The angles a, b, g of every leg, measured on the drawing."""
    m, d, out = r.model, w.mujoco.MjData(r.model), {}
    d.qpos[:] = r.home
    d.qpos[r.qadr] = q
    w.mujoco.mj_kinematics(m, d)
    for leg in PINS:
        end, side = leg.split("_")
        hip, lift, knee = (d.xpos[m.body(f"{end}{k}_{side}").id] for k in range(3))
        foot = next(d.geom_xpos[g] for b, _, gs in r.feet if m.body(b).name == f"{end}2_{side}" for g in gs if m.geom_type[g] == w.G.mjGEOM_SPHERE)
        up, back, down, out_ = knee - lift, lift - knee, foot - knee, lift - hip
        out[leg] = (math.degrees(math.atan2(up[2], math.hypot(*up[:2]))),
                    math.degrees(math.acos(back @ down / np.linalg.norm(back) / np.linalg.norm(down))),
                    math.degrees(math.atan2(out_[0] * (1 if end == "front" else -1), abs(out_[1]))))
    return out


class Spider(Compiled):
    @classmethod
    def setUpClass(cls):
        cls.r = w.load_robot(str(HERE / "robot.json"))
        cls.gait = json.loads((HERE / "gait.json").read_text(encoding="utf-8"))
        cls.ino = (HERE / "arduino/spider-regis/spider-regis.ino").read_text(encoding="utf-8")

    def test_the_drawing_has_the_published_sizes(self):
        r = self.r
        self.assertEqual((r.nu, len(r.feet), r.symmetric), (12, 4, True))
        self.assertAlmostEqual(r.mass, .4, places=3)
        for a, b, g in legs(r, np.zeros(12)).values():                      # drawn as his robot stands, a foot 20 mm forward
            np.testing.assert_allclose((a, b, g), (29.2, 53, 17.9), atol=.1)
        for angles in legs(r, w.middles(r)).values():                       # and put together with all servos at 90
            np.testing.assert_allclose(angles, (0, 90, 0), atol=.3)
        self.assertLess(sum(f.stat().st_size for f in HERE.rglob("*") if f.is_file()), 300_000)

    def test_the_program_is_the_one_that_itwalks_writes(self):
        """`sketch` with the two files of the folder, and nothing changed by hand. The pins, directions and trims are those of the hand-made one of before."""
        with tempfile.TemporaryDirectory() as t:
            code, _, err = run("sketch", str(HERE / "robot.json"), str(HERE / "gait.json"), "--power", "two 18650, 5 V 6 A BEC", "-o", t)
            self.assertEqual((code, err), (0, ""))
            self.assertEqual(Path(t, "arduino/spider-regis/spider-regis.ino").read_text(encoding="utf-8"), self.ino)
        self.assertIn("{1, 1, -1, -1, -1, 1, 1, -1, 1, -1, 1, -1},\n                 {-5, -5, -5, -5, -5, -5, -5, -5, -5, -5, -5, -5}};", self.ino)
        self.assertIn("const byte PINS[] = {10, 8, 9, 4, 2, 3, 13, 11, 12, 7, 5, 6};", self.ino)

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_a_robot_built_for_his_program_gets_the_right_angles_on_the_right_pins(self):
        self.build(self.ino, BOARDS["Uno, Nano"])
        pulse = lambda got: np.round(1500 + got * 2000 / math.pi, 1)
        self.assertTrue(np.isnan(self.play(50)).all())                       # nothing moves unasked
        middle = pulse(self.play(100, "5:c"))[-1]
        np.testing.assert_allclose(middle, 1472, atol=1)                     # what Servo.write(90) sends
        stands = pulse(self.play(150, "5:g"))[-1]
        r, at = self.r, {self.pins[i]: us for i, us in enumerate(stands)}
        self.assertEqual(sorted(at), list(range(2, 14)))
        for leg, angles in legs(r, r.home[r.qadr]).items():
            for pin, angle in zip(PINS[leg], SENT[leg](*angles)):
                self.assertAlmostEqual((at[pin] - 1472) * 180 / 2000, angle - 90, delta=.6, msg=f"{leg} pin {pin}")

    def test_the_published_walk(self):
        spec = importlib.util.spec_from_file_location("published_gait", HERE / "published_gait.py")
        p = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(p)
        for leg in PINS:
            np.testing.assert_allclose(list(p.joints(leg, 20, -50).values()), 0, atol=.003)      # the pose of the drawing
        begin, ticks, p.wait = dict(p.feet), 0, 0
        while True:
            q = p.act(0, None, None)
            self.assertEqual(sorted(q), sorted(self.r.names))
            ticks += 1
            for n, lo, hi in zip(self.r.names, *self.r.range.T):
                self.assertTrue(lo <= q[n] <= hi, n)
            if not p.plan and p.now is None:
                break
        self.assertEqual((ticks, p.feet), (92, begin))                       # two steps of 40 mm in 1.84 s


if __name__ == "__main__":
    unittest.main()
