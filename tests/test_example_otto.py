"""examples/otto: does the drawing fit the README, does the program fit the walk, and are the servos on the pins where an owner has them?
Run: python tests/test_example_otto.py"""
import importlib.util
import json
import math
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from test_board import BOARDS, Compiled  # noqa: E402
from test_itwalks import law, run, w  # noqa: E402

OTTO = Path(__file__).parent.parent / "examples/otto"


class Otto(Compiled):
    def test_the_program_is_the_one_that_itwalks_writes(self):
        """`sketch` with the two files of the folder, and nothing changed by hand."""
        with tempfile.TemporaryDirectory() as t:
            code, out, err = run("sketch", str(OTTO / "otto.json"), str(OTTO / "gait.json"), "--power", "4 AA alkaline", "-o", t)
            self.assertEqual((code, err), (0, ""))
            self.assertEqual(Path(t, "arduino/otto/otto.ino").read_text(encoding="utf-8"), (OTTO / "arduino/otto/otto.ino").read_text(encoding="utf-8"))
        self.assertIn("Not known: which way", out)
        self.assertIn("under `wiring`", self.readme)

    def setUp(self):
        self.robot, self.gait = w.load_robot(str(OTTO / "otto.json")), json.loads((OTTO / "gait.json").read_text(encoding="utf-8"))
        self.readme = (OTTO / "README.md").read_text(encoding="utf-8")

    def test_the_drawing_has_the_published_sizes(self):
        r = self.robot
        self.assertEqual(r.names, ["hip0_L", "foot0_L", "hip0_R", "foot0_R"])
        self.assertAlmostEqual(r.mass, .285, 3)
        self.assertIn(f"{r.mass * 1000:.0f} g", self.readme)
        top = max(s["at"][2] + s["size"][2] / 2 for s in r.source["body"] if s["shape"] == "box")
        self.assertAlmostEqual(top + .050, .119, 3)                       # the underside of the body is 50 mm above the floor
        self.assertNotIn("Nobody has built", w.unbuilt(r))
        self.assertLess(sum(f.stat().st_size for f in OTTO.rglob("*") if f.is_file()), 300_000)

    def test_it_walks_as_the_readme_says(self):
        """A short exam: 20 worlds with all faults."""
        walker, sim = w.walker_for(self.gait), w.Sim(w.with_play(self.robot, self.robot.play, fine=False), 2)
        self.addCleanup(sim.close)
        d = w.hard(walker, sim, 20, np.random.default_rng(1))
        self.assertFalse(d["fell"].any())
        self.assertTrue(4 < np.median(d["distance"]) * 10 < 6, d["distance"])

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_the_program_on_the_pins_of_an_otto(self):
        self.build((OTTO / "arduino/otto/otto.ino").read_text(encoding="utf-8"), BOARDS["Uno, Nano"])
        self.ready()
        got, r, g = self.play(160, "10:w"), self.robot, self.gait
        self.assertEqual(self.pins, {0: 2, 1: 4, 2: 3, 3: 5})             # left hip, left foot, right hip, right foot
        self.assertEqual(self.jumps, [])
        e = w.commands(np.array([(1, 0, 0, 1)] * 150, float)[:, None], 150)[:, 0]
        np.testing.assert_allclose(got[10:], [law(r, g, i, e[i]) for i in range(150)], atol=.002)

    def test_the_walk_of_the_library(self):
        """Four waves: hips in step, feet in step a quarter period behind them, and it stands still when asked."""
        spec = importlib.util.spec_from_file_location("library_walk", OTTO / "library_walk.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        act = module.act
        a = [{k: math.degrees(v) for k, v in act(t, None, None).items()} for t in np.arange(0, 1, .03) + 1e-6]
        self.assertEqual(set(a[0]), set(self.robot.names))
        swing = lambda k: (max(x[k] for x in a) - min(x[k] for x in a)) / 2
        self.assertAlmostEqual(swing("hip0_L"), 30, 0)
        self.assertAlmostEqual(swing("foot0_R"), 20, 0)
        self.assertEqual({abs(v) for v in act(.4, None, None, forward=0).values()}, {0.0})

    def test_the_words(self):
        self.assertIn("Simulation only. This program has not run on a real Otto.", self.readme)
        self.assertNotRegex(self.readme, r"(?i)\b(better|best|reliable|revolutionary)\b")
        for link in re.findall(r"\]\((?!https?:)([^)#]+)", self.readme):
            self.assertTrue((OTTO / link).exists(), link)


if __name__ == "__main__":
    unittest.main()
