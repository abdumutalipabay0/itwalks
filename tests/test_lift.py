"""What somebody spends money on: how much a servo must lift, how many volts it gets, which horns to order. Each test names what a reviewer of 0.2 ran into.
Run: python tests/test_lift.py     (about a minute)"""
import json
import math
import re
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_any_robot as anyrobot  # noqa: E402
import test_itwalks as base  # noqa: E402
import test_robot_page as page  # noqa: E402

w, run, small, ROOT = base.w, base.run, anyrobot.small, base.ROOT
GALLERY = ROOT / "gallery"
_seen = {}


def gallery(name, servo=None):
    about = json.loads((GALLERY / name / "about.json").read_text(encoding="utf-8"))
    path = next(p for p in (GALLERY / name / "robot.xml", GALLERY / name / "robot.json") if p.exists())
    return w.load_robot(str(path), "flat", servo or about["servo"]), json.loads((GALLERY / name / "gait.json").read_text(encoding="utf-8")), about["power"]


def cat():
    """The exam of the cat, once for all tests."""
    if not _seen:
        r, gait, power = gallery("cat")
        _seen.update(r=r, res=w.evaluate(r, gait, 4, supply=power)[0])
    return _seen["r"], _seen["res"]


class Volts(unittest.TestCase):
    """The cola robot: `limits` warned of 6.9 V on a servo for 6.6, `exam` said WALKS for the same battery, because it looked only while it walked: 6.77 V, and 3% are let pass."""
    OVER = " when full is over the "

    def test_limits_and_exam_say_the_same(self):
        said = {}
        for body, servo, supply in (("hexapod12", "MG996R", "6 V NiMH pack 3000 mAh sub-C"), ("dog", "MG996R", "6 V NiMH pack 3000 mAh sub-C"), ("dog8", "MG90S", "5 AA NiMH"), ("dog8", "MG90S", "4 AA NiMH"),
                                    ("dog8", "MG90S", "4 AA alkaline"), ("dog", "DS3218", "2S LiPo 2200 mAh, 6 V 15 A BEC"), ("dog", "MG996R", "2S LiFe 2000 mAh"), ("dog8", "SG90", "6.5 V 5 A adapter"), ("dog8", "MG996R", "7 V 10 A adapter"), ("dog", "MG996R", "3S LiPo 2200 mAh"), ("sesame", "MG90S", "5 AA NiMH")):
            with self.subTest(f"{body} {servo} {supply}"):
                r = w.load_robot(body, servo_name=servo)
                q = w.quick_power(r, threads=2)
                limits = w.limits_fed(r, w.find_supply(supply), legs=[], threads=2)["supply"]
                a = [x for x in limits["fix"] if self.OVER in x]
                for amps in q["walk"]:                                                       # however much it asks for while it walks
                    exam = w.feeding(r, supply, amps, q["stand"])[0]
                    self.assertEqual([x for x in exam["warn"] if self.OVER in x], a)
                    burns = lambda says: [x for x in says if "Too many volts" in x]
                    self.assertEqual(len(burns(limits["dangers"])), len(burns(exam["fails"])))
                said[servo, supply] = bool(a)
        self.assertTrue(said["MG996R", "6 V NiMH pack 3000 mAh sub-C"] and said["MG90S", "5 AA NiMH"])      # the last one: sesame
        self.assertFalse(said["MG90S", "4 AA NiMH"] or said["MG90S", "4 AA alkaline"])       # new ones give 6.4 V without load, but not to a robot that stands

    def test_the_whole_way_with_the_robot_of_the_gallery(self):
        with small():
            out = run("exam", str(GALLERY / "cola/robot.json"), str(GALLERY / "cola/gait.json"), "--power", "6 V NiMH pack 3000 mAh sub-C", "--threads", "4", "--json")[1]
        exam = json.loads(out)
        self.assertEqual(exam["verdict"], "WALKS, WITH PROBLEMS")
        limits = json.loads(run("limits", "hexapod12", "--servo", "MG996R", "--weight", "2", "--power", "6 V NiMH pack 3000 mAh sub-C", "--json")[1])["supply"]["fix"]
        self.assertEqual([x for x in exam["problems"] if self.OVER in x], [x for x in limits if self.OVER in x])
        self.assertIn("6.9 V when full is over the 6.6 V limit of MG996R", " ".join(exam["problems"]))


class Lift(unittest.TestCase):
    """"Works down to 60%" was ten seconds of walking. With a servo of just that strength the exam itself said DOES NOT WALK: the cat cooked its servos while it stood."""

    def test_the_weight_in_the_sentence_is_enough_and_not_much_too_much(self):
        r, res = cat()
        x, = res["must_lift"]
        self.assertEqual((x["servo"], x["arm"], x["volts"], x["counted"]), ("MG90S", 4, 5, 300))
        self.assertEqual(x["share"], res["copies"]["works_down_to"])
        self.assertAlmostEqual(x["grams"], 1e5 * x["share"] * r.stall[0] / 9.81 / 4, delta=10)
        for grams, good in ((x["grams"], True), (180, False)):                               # 180 g was the old figure
            weak, gait, power = gallery("cat", dict(name="MG90S", test=f"{grams} g at 4 cm"))
            got = w.evaluate(weak, gait, 4, supply=power, payload=False)[0]
            with self.subTest(grams):
                self.assertEqual(got["verdict"] != "DOES NOT WALK", good, got["problems"])
                if good:
                    self.assertGreaterEqual(got["disturbed"]["walked"], 90)

    def test_a_smaller_servo_in_the_ladder_is_the_one_of_a_servo_test(self):
        r, m = w.load_robot("dog"), w.load_robot("dog", servo_name=dict(name="MG996R", test=f"{.6 * .96 / 9.81 / .1 * 1000:.6f} g at 10 cm")).model
        got, = w.smaller(r, [r.model.__copy__()], .6)
        for a in ("dof_armature", "dof_damping", "dof_frictionloss"):
            np.testing.assert_allclose(getattr(got, a)[r.dadr], getattr(m, a)[r.dadr], rtol=1e-6, err_msg=a)
            self.assertTrue((getattr(r.model, a)[r.dadr] > getattr(got, a)[r.dadr]).all())     # the robot itself keeps its own

    def test_a_weaker_servo_asks_more_of_the_battery(self):
        """The dog's four cells just carry it: with servos 10% weaker they switch off in some worlds, so it needs all that was counted."""
        r, _, power = gallery("dog")
        idle = float((r.idle * r.amps).sum())
        full, weak = (w.feeding(r, power, idle + (3.34 - idle) / k)[1].min() for k in (1, .9))
        self.assertEqual((full >= w.OFF, weak >= w.OFF), (True, False))

    def test_the_words(self):
        r, res = cat()
        x = res["must_lift"][0]
        says = f"Needs servos that lift at least {x['grams']} g at 4 cm on 5 V"
        self.assertEqual(w.lift_says(res["must_lift"]), says + ": test one first.")
        self.assertEqual(w.lift_says(res["must_lift"], more=True), says + ": test one first. We count 300 g for the MG90S; tests gave 135 to 425 g.")
        mine = dict(x, tested=True)
        self.assertEqual(w.lift_says([mine], more=True), says + "; the one you tested lifts 300 g.")
        two = w.lift_says([mine, dict(x, servo="MG996R", arm=8, volts=6)], more=True)       # tested one kind of two: nothing is said about the other as if it were tested
        self.assertIn("; the MG90S you tested lifts 300 g. Test one MG996R too. We count 300 g for the MG996R", two)
        self.assertEqual(w.lift_says([]), "")
        self.assertIn("test one of each first", w.lift_says([x, dict(x, servo="MG996R", arm=8)]))
        self.assertIn("We count 750 g for the MG92B (listed only, nobody's test found).", w.lift_says([dict(x, servo="MG92B", counted=750)], more=True))
        self.assertEqual(w.must_lift(r, dict(res, verdict="DOES NOT WALK")), [])
        self.assertEqual(w.must_lift(r, dict(res, copies=dict(res["copies"], works_down_to=None)))[0]["grams"], 300)       # no step passed: no reserve
        self.assertIn(("Servos must lift", f"{x['grams']} g at 4 cm (MG90S, counted with 300 g): test one first"), w.exam_rows(res))

    def test_it_stands_where_the_money_is_spent(self):
        r, res = cat()
        says = w.lift_says(res["must_lift"])
        text = w.parts(r, base.gait_for(r), res)
        self.assertLess(text.index(says[:-1]), text.index("## Shopping list"))
        self.assertIn(f"| MG90S | 4 cm | 300 g | {res['must_lift'][0]['grams']} g |", text)
        self.assertIn("its servos may get too hot after some minutes", text)                    # the cat at just that weight: WALKS, WITH PROBLEMS
        self.assertIn("the weights are for 5 V. With more volts it lifts more, and a weak one can pass. Plug only this servo", text)      # four new alkaline cells give one servo 6 V and more, and a weak one would pass
        self.assertIn("What others found with the MG90S, at 4 cm: 135 g (20 copies from one shop, 2012), 300 g (1 copy, 1.0 to 1.5 kg cm), 425 g (a shop).", text)
        with tempfile.TemporaryDirectory() as t:
            sheet = page.data(w.leave_page(t, r, page.tape(r), res, video=False)["page"])["sheet"]
        self.assertEqual(sheet["needs"], says)
        with small(), tempfile.TemporaryDirectory() as t:
            code, out, err = run("exam", *anyrobot.files(t, anyrobot.OWN_CLOCK), "--servo", "MG996R", "--threads", "1", "-o", f"{t}/x.json")
            left = json.loads(Path(t, "x.json").read_text())
        self.assertEqual(any(x.startswith("Needs servos that lift at least") for x in out.splitlines()[:5]), bool(left["must_lift"]), err)

    def test_a_geared_servo_is_tested_without_its_gear(self):
        r = w.load_robot("dog")
        r.servos = {n: w.geared(dict(name="MG996R", ratio=2)) for n in r.names}
        x, = w.must_lift(r, dict(verdict="WALKS", stand={}, copies=dict(works_down_to=.5)))
        self.assertEqual((x["servo"], x["arm"], x["counted"], x["grams"]), ("MG996R", 8, 1200, 620))


class Verdict(unittest.TestCase):
    """The turtle got a clean WALKS beside "2.0 V, 40% of the strength"."""

    def test_only_with_good_cells(self):
        r = gallery("turtle")[0]
        fed = w.feeding(r, "4 AA alkaline", 1.8)[0]
        self.assertEqual((fed["only"], fed["strength"][0] < .5, fed["warn"]), ("only with good, full cells", True, []))
        res = page.result(supply=fed, fell=False)
        self.assertTrue(w.headline(res).startswith("WALKS, only with good, full cells: 1.23 m"))
        self.assertEqual(res["verdict"], "WALKS")                                               # one of three, as before
        self.assertEqual(w.in_words(res)[:2], ("good", "It walks, but only with good, full cells."))
        self.assertEqual(w.in_words(dict(res, verdict="WALKS, WITH PROBLEMS", problems=["a"]))[1], "It walks, with one thing to look at, and only with good, full cells.")
        self.assertTrue(w.headline(dict(res, verdict="DOES NOT WALK", problems=["It falls."])).startswith("DOES NOT WALK: "))
        self.assertEqual(w.feeding(r, "4 AA NiMH", 1.8)[0]["only"], "")
        self.assertIn("what its label says", w.feeding(w.load_robot("sesame"), "5 V 3 A adapter", 2.)[0]["only"])

    def test_how_far_it_turns(self):
        """The dinosaur turns 24 degrees in ten seconds, and nothing said so."""
        self.assertEqual(w.headings(np.radians([10, 20, 30])), dict(low=12.0, median=20.0, high=28.0))
        self.assertIsNone(w.headings(np.array([])))
        self.assertEqual(w.heading_says(dict(low=8.6, median=23.7, high=42.4)), "typically turns 24 degrees to the left in 10 s; in 8 of 10 worlds 9 to 42 to the left")
        self.assertEqual(w.heading_says(dict(low=-42.4, median=-23.7, high=-8.6)), "typically turns 24 degrees to the right in 10 s; in 8 of 10 worlds 9 to 42 to the right")
        self.assertEqual(w.heading_says(dict(low=-16.3, median=-.2, high=13.6)), "typically goes straight on for 10 s; in 8 of 10 worlds between 16 to the right and 14 to the left")
        self.assertEqual(w.heading_says(dict(low=-.3, median=-.2, high=0.0)), "typically goes straight on for 10 s")
        self.assertEqual(w.heading_says(dict(low=-.2, median=.9, high=3.1)), "typically turns 1 degree to the left in 10 s; in 8 of 10 worlds 0 to 3 to the left")
        r, gait, power = gallery("dino")
        res = w.evaluate(r, gait, 4, worlds_n=20, supply=power, payload=False)[0]
        self.assertTrue(res["heading"]["median"] > 10 and res["heading_off"] > 10, res["heading"])
        self.assertIn("Keeps its line", dict(w.exam_rows(res)))
        # positive is to the left: seen from above it ends further to +y than it began, in the direction in which it then looks
        self.assertGreater(math.sin(math.radians(res["heading"]["median"])), 0)


class Horns(unittest.TestCase):
    """parts.md said "with horns and screws", and the parts of `solid.py` are drawn for a metal horn that is not in the bag."""

    def row(self, servo, **more):
        r = w.load_robot("dog", servo_name=servo)
        text = w.parts(r, base.gait_for(r), dict(power=w.power_plan(r, 3., 5.), weights=w.weights(r), **more))
        return next((x for x in text.splitlines() if re.match(r"\| Round metal.* horn", x)), None), text

    def test_large_servos_need_a_metal_horn(self):
        for servo in ("MG996R", "DS3218"):
            row, text = self.row(servo)
            self.assertRegex(row, r"^\| Round metal 25T horn \| 12 \| one per servo, .*`solid\.py`")
            self.assertIn("with plastic horns and screws", text)
        self.assertRegex(self.row("HS-645MG")[0], r"^\| Round metal horn \| 12 \| .*24 teeth")
        for servo in ("MG90S", "SG90", "STS3215"):
            row, text = self.row(servo)
            self.assertIsNone(row, servo)
            self.assertIn("with horns and screws", text)

    def test_every_servo_that_solid_draws_for_the_metal_horn_is_on_the_list(self):
        import solid
        for name in solid.sizes()[0]:
            if not solid.Servo(name).small and name in w.SERVOS:
                self.assertIsNotNone(self.row(name)[0], name)


if __name__ == "__main__":
    unittest.main()
