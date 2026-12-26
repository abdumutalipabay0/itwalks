"""examples/bittle: the drawing, the table for Petoi's firmware and the page say the same. Run: python tests/test_example_bittle.py     (about 10 s)"""
import contextlib
import importlib.util
import io
import json
import math
import os
import re
import shlex
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
HERE = ROOT / "examples/bittle"
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool import w  # noqa: E402

mujoco = w.mujoco
LIMITS = [(-200, 80)] * 2 + [(-80, 200)] * 6              # angleLimit in OpenCat.h, joints 8 to 15


def petoi():
    spec = importlib.util.spec_from_file_location("petoi", HERE / "petoi.py")
    p = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(p)
    return p


class Bittle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.robot, cls.gait = w.load_robot(str(HERE / "robot.json")), json.loads((HERE / "gait.json").read_text(encoding="utf-8"))

    def test_the_drawing_is_the_robot_on_the_scale(self):
        r = self.robot
        self.assertAlmostEqual(r.mass, .2735, 5)
        self.assertEqual((r.nu, len(r.feet), r.symmetric), (8, 4, True))
        m, d = r.model, mujoco.MjData(r.model)
        d.qpos[:] = r.home
        mujoco.mj_forward(m, d)
        for n, z in {"fore0_L": .090, "hind0_R": .090, "fore1_L": .050, "hind1_R": .050}.items():         # measured by hand on a real one in this pose
            self.assertAlmostEqual(d.xanchor[m.joint(n).id][2], z, delta=.002)

    def test_no_program_that_throws_the_shoulders(self):
        """The horns of an assembled Bittle do not sit where a new program would expect them."""
        with tempfile.TemporaryDirectory() as tmp:
            for board in ("pins", "pca9685"):
                ino, why = w.write_sketch(self.robot, self.gait, tmp, board)
                self.assertIsNone(ino)
                self.assertIn("the front shoulders would jump 85 degrees", why)
            self.assertEqual(list(Path(tmp).rglob("*.ino")), [])
        self.assertIn("**Do not upload an Arduino sketch of itwalks to an assembled Bittle.**", (HERE / "README.md").read_text(encoding="utf-8"))

    def test_the_table_is_the_walk(self):
        """walk.txt is what petoi.py makes of gait.json, and lies inside what the firmware allows."""
        sim = w.Sim(self.robot, 2)
        states = w.Own(self.gait).run(sim, 1, 10.0, record=True)["states"][0]
        sim.close()
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "controller.py").write_text(w.controller(self.robot, self.gait), encoding="utf-8")
            np.savez_compressed(Path(tmp, "states.npz"), states=states[::4].astype("f4"))
            p = petoi()
            Path(tmp, "petoi.txt").write_text(p.write(tmp), encoding="utf-8")
            (level, rows), (shipped, table) = p.read(str(Path(tmp, "petoi.txt"))), p.read(str(HERE / "walk.txt"))
        self.assertEqual(len(rows), len(table))
        self.assertLessEqual(np.abs(np.array(rows) - table).max(), 1)          # a half degree may be rounded the other way on another computer
        self.assertLessEqual(np.abs(np.array(level) - shipped).max(), 1)
        self.assertAlmostEqual(len(table) * p.ROW * self.gait["freq"], 1, delta=.02)
        self.assertLessEqual(np.abs(table).max(), 125)                         # one byte each, and 126 ends a command
        for a, (lo, hi) in zip(np.array(table).T, LIMITS):
            self.assertTrue(lo <= a.min() and a.max() <= hi)

    def test_it_plays_a_table_as_the_firmware_does(self):
        p = petoi()
        level, rows = p.read(str(HERE / "walk.txt"))
        half = math.radians(level[1] / 2)

        def body(roll):                                                        # leaning forward as far as the table wants it, and to the side
            c, s = math.cos(math.radians(roll / 2)), math.sin(math.radians(roll / 2))
            return np.array([0, 0, 0, math.cos(half) * c, math.cos(half) * s, math.sin(half) * c, -math.sin(half) * s])

        with unittest.mock.patch.dict(os.environ, {"PETOI": str(HERE / "walk.txt")}):
            u = p.act(3 * p.ROW + 1e-9, body(0), None)
            np.testing.assert_allclose([math.degrees(u[n]) + 30 for n in p.ORDER], rows[3], atol=.01)
            for _ in range(20):                                                # 10 degrees, the left side up: 5 more than it lets pass
                u = p.act(3 * p.ROW + 1e-9, body(10), None)
        got = np.array([math.degrees(u[n]) + 30 for n in p.ORDER]) - rows[3]
        one = math.radians(.5 * 50 * 5)
        np.testing.assert_allclose(got, one * np.array([2, 1, 1, 2, -3, -1.5, -1.5, -3]), atol=.02)

    def test_a_table_out_of_a_firmware_file(self):
        p = petoi()
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp, "Instinct.h")
            f.write_text("const int8_t xtrF[] PROGMEM = {1, 0, 0, 1, 5,};\nconst int8_t trF[] PROGMEM = { \n2, 0, 3, 2,\n" + "1, 2, 3, 4, 5, 6, 7, -8,\n" * 2 + "};\n")
            self.assertEqual(p.read(f"{f}:trF"), ([0, 3], [[2, 4, 6, 8, 10, 12, 14, -16]] * 2))
            for wrong in ("xtrF", "wkF"):
                with self.assertRaises(ValueError):
                    p.read(f"{f}:{wrong}")

    def test_the_table_walks_on_both_drawings(self):
        """The published models do not agree where the foot stands, 25 or 20 mm in front of the knee. The page says how to change it, and that this walk does not mind."""
        text, page = (HERE / "robot.json").read_text(encoding="utf-8"), (HERE / "README.md").read_text(encoding="utf-8")
        other = text.replace("0.025, 0, -0.0433", "0.0197, 0, -0.0444").replace("0.025, -0.0025, -0.0433", "0.0197, -0.0025, -0.0444").replace("0.025, 0.0025, -0.0433", "0.0197, 0.0025, -0.0444")
        self.assertNotIn("-0.0433", other)
        self.assertIn("0.0197 for 0.025 and -0.0444 for -0.0433", page)
        with tempfile.TemporaryDirectory() as tmp, unittest.mock.patch.dict(os.environ, {"PETOI": str(HERE / "walk.txt")}):
            Path(tmp, "other.json").write_text(other, encoding="utf-8")
            for robot in (self.robot, w.load_robot(str(Path(tmp, "other.json")))):
                sim = w.Sim(w.with_play(robot, robot.play, fine=False), 2)
                d = w.hard(w.Outside(HERE / "petoi.py", robot), sim, 20, np.random.default_rng(1))
                sim.close()
                self.assertFalse(d["fell"].any())
                self.assertGreater(np.median(d["distance"]), 1.4)              # meters in ten seconds

    def test_the_page(self):
        """Its commands exist, its files are there, and the folder stays small."""
        text = (HERE / "README.md").read_text(encoding="utf-8")
        self.assertIn("Simulation only. This walk has not run on a real Bittle.", text)
        lines = re.findall(r"^(?:PETOI=\S+ )?python skills/itwalks/scripts/itwalks\.py (.+)$", text, re.M)
        self.assertEqual(len(lines), 3)
        with unittest.mock.patch.multiple(w, cmd_walk=unittest.mock.Mock(return_value=0), cmd_exam=unittest.mock.Mock(return_value=0)):
            for line in lines:
                args = shlex.split(line)
                with contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(w.main(args), 0)
                for a in args:
                    self.assertTrue(not a.startswith("examples/") or (ROOT / a).is_file(), a)
        for link in re.findall(r"\]\(([^):]+)\)", text):
            self.assertTrue((HERE / link).is_file(), link)
        self.assertLess(sum(f.stat().st_size for f in HERE.iterdir() if f.is_file()), 300_000)


if __name__ == "__main__":
    unittest.main()
