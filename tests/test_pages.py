"""The presets, the servo measurements and the data of the quiet pages. Run: python tests/test_pages.py"""
import copy
import csv
import importlib.util
import json
import math
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool import w  # noqa: E402

mujoco = w.mujoco             # the tool loads it: on a Linux without a screen it first says how to draw


def load(path):
    spec = importlib.util.spec_from_file_location(Path(path).stem, ROOT / path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


make, check = load("web/make_pages.py"), load("validation/check_servos.py")
TABLE = json.loads((ROOT / "skills/itwalks/references/servos.json").read_text(encoding="utf-8"))["servos"]
ROWS = list(csv.DictReader(open(ROOT / "validation/servos-measured.csv", encoding="utf-8", newline="")))


def drawn(name):
    """Joint positions and lowest foot points in the pose as drawn, in mm, in the frame of the trunk, and the model."""
    r = w.load_robot(name)
    m, d = r.model, mujoco.MjData(r.model)
    d.qpos[3] = 1
    mujoco.mj_forward(m, d)
    joints = {m.joint(j).name: d.xanchor[j] * 1000 for j in range(1, m.njnt)}
    feet = {m.body(b).name: d.geom_xpos[max(gs, key=lambda g: d.geom_xpos[g][2] < 0 and m.geom_type[g] == 2)] * 1000 - [0, 0, m.geom_size[max(gs, key=lambda g: m.geom_type[g] == 2)][0] * 1000]
            for b, _, gs in r.feet}
    return r, joints, feet


class Presets(unittest.TestCase):
    def close(self, a, b, mm, what):
        self.assertLess(np.abs(np.array(a) - b).max(), mm, f"{what}: {np.round(a, 1)} is not {np.round(b, 1)}")

    def test_sesame_stands_where_its_cad_file_says(self):
        """Pivots of github.com/dorianborian/sesame-studio, assets/model/manifest.json, read 25 Dec 2026: mm, front is -x, up is +y, left is +z."""
        pivots = {"fore0_L": (1.5233, 38.1578, 27.7832), "hind0_L": (49.9233, 38.1578, 27.7832), "fore0_R": (1.5233, 38.1578, -23.0168), "hind0_R": (49.9233, 38.1578, -23.0168),
                  "fore1_L": (-15.4897, 15.2278, 62.8557), "hind1_L": (66.9363, 15.2278, 62.8557), "fore1_R": (-15.4897, 15.2278, -58.0893), "hind1_R": (66.9363, 15.2278, -58.0893)}
        r, joints, feet = drawn("sesame")
        middle = np.mean([pivots[k] for k in pivots if "0" in k], 0)
        up = 38.1578 - joints["fore0_L"][2]                           # our trunk's middle is the height 0
        for name, (x, y, z) in pivots.items():
            self.close(joints[name], [middle[0] - x, z - middle[2], y - up], .5, name)
        self.assertAlmostEqual(min(f[2] for f in feet.values()) + up, -31.8322, delta=.5)        # bounds_min of the same file
        self.assertAlmostEqual(r.mass, .262, delta=.001)

    def test_spot_micro_stands_as_its_firmware_computes(self):
        """github.com/runeharlyk/SpotMicroESP32-Leika, esp32/include/kinematics.h, read 25 Dec 2026: the default pose through its own leg formula."""
        coxa, offset, femur, tibia, length, width = 60.5, 10, 111.2, 118.5, 207.5, 78
        reach = femur + tibia - offset
        height = reach * (.45 + .9) / 2
        G = math.sqrt(coxa ** 2 + height ** 2 - coxa ** 2) - offset
        knee = math.acos((G * G - femur ** 2 - tibia ** 2) / (2 * femur * tibia))
        hip = -math.atan2(tibia * math.sin(knee), femur + tibia * math.cos(knee))
        r, joints, feet = drawn("spotmicro")
        for leg, x in (("fore", length / 2), ("hind", -length / 2)):
            for side, y in (("_L", 1), ("_R", -1)):
                at = np.array([x, y * width / 2, 0])
                self.close(joints[leg + "0" + side], at, .2, "shoulder")
                at = at + [0, y * coxa, -offset]
                self.close(joints[leg + "1" + side], at, .2, "hip")
                at = at + [femur * math.sin(hip), 0, -femur * math.cos(hip)]
                self.close(joints[leg + "2" + side], at, .2, "knee")
                at = at + [tibia * math.sin(hip + knee), 0, -tibia * math.cos(hip + knee)]
                self.close(feet[leg + "2" + side], at, .2, "foot")
                self.close(at, [x, y * (width / 2 + coxa), -height], .01, "foot in the firmware")
        self.assertAlmostEqual(r.mass, 2.0, delta=.001)

    def test_ranges_stay_inside_what_the_projects_allow(self):
        deg = lambda r: {n: np.degrees(x) for n, x in zip(r.names, r.range)}
        for name, (lo, hi) in deg(w.load_robot("sesame")).items():
            far = {"0": (-45, 135) if name.startswith("fore") else (-135, 45), "1": (-180, 0)}[name[4]]
            self.assertTrue(far[0] - .1 <= lo and hi <= far[1] + .1 and max(-lo, hi) < 90.1, name)
        for name, (lo, hi) in deg(w.load_robot("spotmicro")).items():     # femur -135..45 and knee 0..149, seen from the standing pose at -55.4 and 106.0
            far = {"0": (-90, 90), "1": (-100.5, 79.7), "2": (-43.1, 106.1)}[name[4]]
            self.assertTrue(far[0] <= lo and hi <= far[1] and max(-lo, hi) < 90.1, name)

    def test_each_says_whose_drawing_it_is(self):
        p = json.loads(make.PRESETS.read_text(encoding="utf-8"))["presets"]
        for x in p:
            src = json.loads((ROOT / f"skills/itwalks/robots/{x['id']}.json").read_text(encoding="utf-8"))
            self.assertIn("Our drawing", src["about"].replace("our drawing", "Our drawing"))
            self.assertIn("Not made or approved by the project", src["about"])
            self.assertLessEqual(len(src["about"]), 200)              # the page takes no more
            self.assertEqual(src["servo"], x["servo"])
            self.assertAlmostEqual(w.load_robot(x["id"]).mass, x["mass"], delta=.001)
            self.assertIn(w.SERVOS[x["servo"]]["class"], x["fits"])


class KnownPage(unittest.TestCase):
    def test_data_is_whole_and_copies_are_fresh(self):
        faults, new = make.files()
        self.assertEqual(faults, [])
        for p, text in new.items():
            self.assertEqual(p.read_text(encoding="utf-8"), text, "run python web/make_pages.py")

    def test_a_miss_cannot_get_lost(self):
        robot = lambda name, right: dict(name=name, link="https://example.org", body="dog, 12 servos", servo="MG996R", happened=dict(walked="no", says="It fell.", link="https://example.org"),
                                         predicted=dict(verdict="DOES NOT WALK" if right else "WALKS", says=""), right=right)
        good = dict(json.loads(make.KNOWN.read_text(encoding="utf-8")), status="done", date="2027-01-01", rule="r", scoring="s", robots=[robot("a", True), robot("b", False)],
                    scores=[dict(who="itwalks", right=1, of=2), dict(who="Always answering \"it walks\"", right=0, of=2)])
        self.assertEqual(make.known_faults(good), [])
        for change in (lambda k: k["robots"].pop(), lambda k: k["scores"].pop(), lambda k: k.update(rule=None), lambda k: k.update(status="open"), lambda k: k["robots"][1].update(right=True),
                       lambda k: k["robots"][0]["happened"].update(link=""), lambda k: k["robots"][0]["predicted"].update(verdict="walks")):
            bad = copy.deepcopy(good)
            change(bad)
            self.assertTrue(make.known_faults(bad))


class ServoRows(unittest.TestCase):
    ask = staticmethod(lambda *rows: [q for _, q in check.questions([dict(rows[0], **r) for r in rows], TABLE)])
    ROW = dict(servo="MG996R", voltage_V="5", quantity="largest load lifted", value="6.1", unit="kg cm", claimed="", method="bottle", units_tested="1", source="https://example.org", note="single pulls 6.1 / 6.0 / 5.9")

    def test_no_honest_row_is_rejected(self):
        self.assertGreaterEqual(len(ROWS), 188)
        run = subprocess.run([sys.executable, ROOT / "validation/check_servos.py"], capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn(f"{len(ROWS)} rows read", run.stdout)
        self.assertIn("none rejected", run.stdout)
        power = {ROWS[i]["servo"] for i, q in check.questions(ROWS, TABLE) if "Torque times speed" in q}
        self.assertEqual(power, {"Lobot (Hiwonder) LD-27MG", "DS3225SG (coreless)", "Power HD LF-20MG"})      # honest tests that break the rule: that is why it only asks
        self.assertFalse([q for _, q in check.questions(ROWS, TABLE) if "of the listed" in q])

    def test_it_asks_about_wrong_units(self):
        self.assertEqual(self.ask(self.ROW), [])
        for value, words in (("6100", "grams where kilograms"), ("61", "millimeters where centimeters"), ("0.0061", "kilograms where grams"), ("0.061", "meters where centimeters")):
            got = self.ask(dict(self.ROW, value=value))
            self.assertEqual(len(got), 1, value)
            self.assertIn(words, got[0])
        self.assertIn("unit", self.ask(dict(self.ROW, unit="kg"))[0])
        self.assertIn("volts", self.ask(dict(self.ROW, voltage_V=""))[0])
        self.assertIn("pulls differ", self.ask(dict(self.ROW, note="single pulls 6.1 / 4.0"))[0])
        self.assertEqual(self.ask(dict(self.ROW, servo="A new one")), [])

    def test_torque_speed_volts_and_amps(self):
        row = dict(self.ROW, servo="A new one", quantity="stall torque", value="20", note="")
        amps = lambda v: dict(row, quantity="stall current", value=v, unit="A")
        speed = dict(row, quantity="no-load speed", value="0.16", unit="s/60 deg")
        self.assertIn("Torque times speed", self.ask(row, amps("1.5"), speed)[0])
        self.assertEqual(self.ask(row, amps("4"), speed), [])

    def test_the_form(self):
        yml = (ROOT / ".github/ISSUE_TEMPLATE/servo-test.yml").read_text(encoding="utf-8")
        fields = re.findall(r"^    id: (\w+)\n    attributes:\n      label: \"?(.+?)\"?$", yml, re.M)
        self.assertEqual({k: v for k, v in fields if k != "mine"}, check.LABELS)           # the script finds the answers by these words
        said = dict(servo="MG996R", lifts="600, 620, 590", arm="10 cm", stick="8 g, 20 cm", volts="5,1", copies="1", shop="A shop, May 2026", speed="0.19 and 0.30", amps="_No response_", note="=HYPERLINK(1)")
        text = lambda f: "\r\n".join(f"### {check.LABELS[k]}\r\n\r\n{v}\r\n" for k, v in f.items())
        rows, asks = check.from_form(check.form(text(said)), "https://example.org")
        self.assertEqual((asks, [r["quantity"] for r in rows], rows[0]["value"], rows[0]["voltage_V"]), ([], ["largest load lifted", "speed without load"], "6.28", "5,1"))
        self.assertEqual(check.questions(rows, TABLE), [])
        for change, words in ((dict(lifts="0.6"), "kilograms"), (dict(lifts=""), "need most"), (dict(stick=""), "stick"), (dict(speed="0.30 and 0.19"), "swapped"), (dict(speed="0.19 and 0.20"), "decimal"), (dict(arm="100"), "millimeters")):
            rows, asks = check.from_form(check.form(text(dict(said, **change))), "https://example.org")
            self.assertTrue(any(words in q for q in asks + [q for _, q in check.questions(rows, TABLE)]), change)
        rows, _ = check.from_form(check.form(text(dict(said, servo="=cmd()\nx", lifts="1,200"))), "")
        self.assertEqual((rows[0]["servo"], rows[0]["value"]), ("cmd() x", "12.1"))


class Gallery(unittest.TestCase):
    def test_the_pages_of_the_robots_stand_in_the_viewer_of_today(self):
        """make.py --stored must change no result, and a changed viewer.html must reach the website."""
        own = sys.modules["itwalks"]
        try:
            g = load("gallery/make.py")
        finally:
            sys.modules["itwalks"] = own
        made = g.MADE
        with tempfile.TemporaryDirectory() as t:
            g.MADE = Path(t)
            for n, about in g.everybody():
                now = (made / n / "index.html").read_text(encoding="utf-8")
                (g.MADE / n).mkdir()
                (g.MADE / n / "index.html").write_text(now, encoding="utf-8")
                g.page(n, about, g.stored(n, about))
                self.assertTrue((g.MADE / n / "index.html").read_text(encoding="utf-8") == now, f"{n}: run python gallery/make.py --stored")
                with self.assertRaises(SystemExit):                  # a caption that is no longer true
                    g.stored(n, dict(about, worlds=about["worlds"] - 1))


if __name__ == "__main__":
    unittest.main()
