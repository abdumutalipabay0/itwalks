"""A no that brings the nearest yes, the weight from a kitchen scale, and answers that do not promise more than is known. Run: python tests/test_words.py     (about two minutes)"""
import argparse
import json
import math
import re
import shlex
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
CAT, REGIS = ROOT / "gallery/cat", ROOT / "examples/spider-regis"


def asked(robot, **k):
    return argparse.Namespace(**{**dict(robot=robot, servo=None, servos=None, servo_test=None, stand=None, leg=None, feet=None, weigh=None, power=None, terrain="flat"), **k})


def built(a):
    """The robot that these arguments mean."""
    return w.load_robot(a.robot, "flat", a.servo, a.servo_test, a.stand, weigh=a.weigh and a.weigh / 1000, leg=a.leg, feet=a.feet)


class Scale(unittest.TestCase):
    """--weigh: what the kitchen scale says, and the difference goes into the trunk."""

    def test_the_robot_weighs_what_the_scale_says(self):
        for ref, servo, grams in (("dog8", "MG90S", 500), (str(REGIS / "robot.json"), None, 450), (str(CAT / "robot.xml"), "MG90S", 412)):
            for foreign in (False, True)[:1 + ref.endswith("xml")]:
                with self.subTest(ref=ref, foreign=foreign):
                    make = lambda kg: w.Robot(ref, "flat", servo, foreign=True, weigh=kg) if foreign else w.load_robot(ref, "flat", servo, weigh=kg)
                    r, was = make(grams / 1000), make(None)
                    self.assertAlmostEqual(r.mass, grams / 1000, places=5)
                    self.assertRegex(r.weighed, rf"^Weight: {grams} g in all, as you gave it\. The drawing has {1000 * was.mass:.0f} g: the \d+ g (more|less) are counted in the trunk\.$")
                    legs = [b for b in range(1, r.model.nbody) if r.model.body_weldid[b] != r.model.body_weldid[r.root]]
                    np.testing.assert_allclose(r.model.body_mass[legs], was.model.body_mass[legs])          # the legs stay as they are
                    k = r.model.body_mass[r.root] / was.model.body_mass[was.root]
                    if ref.endswith("xml"):
                        np.testing.assert_allclose(r.model.body_inertia[r.root], k * was.model.body_inertia[was.root], rtol=1e-6)
                    again = r.again("bumps:0.006")                                                             # the same robot on another floor, in the exam
                    self.assertAlmostEqual(again.mass, r.mass, places=6)

    def test_nonsense_gets_a_sentence(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for ref, servo, grams, says in (("dog8", "MG90S", 200, "nothing is left for the trunk"), ("dog8", "MG90S", .5, "less than a coin.*0.4 kg is --weigh 400"), ("dog8", "MG90S", 9000, "11 times what the drawing weighs, 800 g"),
                                        (str(CAT / "robot.xml"), "MG90S", 90, "its 8 servos alone weigh 107 g")):
            code, out, err = run("check", ref, "--servo", servo, "--weigh", str(grams), "-o", folder.name)
            self.assertEqual((code, out), (2, ""))
            self.assertRegex(err, f"^itwalks: --weigh {grams:g}: .*{says}")
        self.assertIn("weighs nothing", self.no_trunk())

    def no_trunk(self):
        with tempfile.TemporaryDirectory() as t:
            f = Path(t, "robot.json")
            f.write_text(json.dumps(base.changed(lambda d: [x.update(ghost=True) for x in d["body"]])), encoding="utf-8")
            return run("check", str(f), "--weigh", "900", "-o", t)[2]

    def test_the_same_verdict_about_the_file_and_about_the_scale(self):
        """A file whose trunk was guessed 50 g too light, and the right weight said beside it: the exam must count the same as if it stood in the file."""
        with tempfile.TemporaryDirectory() as t, small():
            robot, act = anyrobot.files(t, anyrobot.OWN_CLOCK)
            kg = w.Robot(robot, "flat", "MG996R", foreign=True).mass
            out = json.loads(run("exam", robot, act, "--servo", "MG996R", "--weigh", f"{1000 * kg + 200:.3f}", "--threads", "2", "--json")[1])
            self.assertAlmostEqual(out["mass"], kg + .2, places=4)
            self.assertIn("the 200 g more are counted in the trunk", out["weighed"])
            heavy = w.Robot(robot, "flat", "MG996R", foreign=True, weigh=kg + .2)
            w.export_xml(heavy, Path(t, "heavy.xml"))                                                          # and robot.xml in the folder has it too
            self.assertAlmostEqual(w.Robot(str(Path(t, "heavy.xml")), "flat", "MG996R", foreign=True).mass, kg + .2, places=3)

    def test_legs_and_feet(self):
        self.assertAlmostEqual(w.upper_lower(w.load_robot("dog8", leg=.09).source), .09, places=6)
        self.assertAlmostEqual(w.spread(w.load_robot("spider12", feet=.05).source), .05, places=3)
        for args, says in ((("dog8", "--leg", "9"), "--leg is in meters"), (("dog8", "--feet", "0.05"), "This one has its legs under the body"), ((str(CAT / "robot.xml"), "--servo", "MG90S", "--leg", "0.09"), "change it there")):
            self.assertIn(says, run("check", *args, "-o", tempfile.gettempdir())[2])


class Nearest(unittest.TestCase):
    """"The servos are too weak" sent people away. An agent then found by hand that 420 g on 9 cm legs walks."""

    def test_every_change_holds_and_the_one_before_it_does_not(self):
        for a in (asked("dog", servo="MG996R", weigh=3500, power="2S LiPo 5000 mAh, 6 V 25 A BEC"), asked("spider12", servo="SG90", weigh=1000), asked(str(CAT / "robot.xml"), servo="MG90S", weigh=600, power="4 AA NiMH")):
            r = built(a)
            self.assertTrue(w.hopeless(r, None, 2))
            rows = w.instead(r, a.power, 2)
            kinds = {x["change"] for x in rows}
            self.assertLessEqual({"weight", "servo"}, kinds)
            for x in rows:
                with self.subTest(a.robot, change=x["change"], to=x["to"]):
                    new = argparse.Namespace(**{**vars(a), **x["args"]})
                    most = w.NEAR["edge" if x["edge"] else "load"]
                    self.assertTrue(w.firm(built(new), 2, most, x["gets_up"]), x)                                               # the robot that the command means, not the one in memory
                    self.assertFalse(w.hopeless(built(new), None, 2))
                    if x["change"] == "weight":
                        more = built(argparse.Namespace(**{**vars(a), "weigh": x["args"]["weigh"] + (10 if r.mass < 1 else 20 if r.mass < 2 else 100)}))
                        self.assertFalse(w.firm(more, 2, most) and w.firm(more, 2, most, x["gets_up"]))
                        self.assertIn(f"{w.grams(x['args']['weigh'] / 1000)} in all instead of ", x["says"])
                    if x["change"] == "servo" and a.power:                                                      # what it is fed with carries its amps, or it says so
                        own = built(new)
                        amps = float((own.amps * (own.idle + (1 - own.idle) * w.QUICK["walk"][1])).sum())
                        self.assertTrue(not w.feeding(own, new.power, amps)[0]["fails"] or "Your battery is too weak for it" in x["says"], x)

    def test_the_command_is_ready_to_copy(self):
        a = asked("my robot/robot.xml", servo="MG90S", weigh=600., stand="*knee*=9", power="4 AA NiMH")
        for new, says in ((dict(weigh=420), '--servo MG90S --stand "*knee*=9" --weigh 420 --power "4 AA NiMH"'), (dict(servo="MG92B"), '--servo MG92B --stand "*knee*=9" --weigh 600 --power "4 AA NiMH"'),
                          (dict(power="two 18650, 5 V 5 A BEC"), '--servo MG90S --stand "*knee*=9" --weigh 600 --power "two 18650, 5 V 5 A BEC"')):
            line = w.again(a, **new)
            self.assertEqual(line, f'itwalks.py walk "my robot/robot.xml" {says} --walks 2000 --no-steer --no-video')
            self.assertEqual(shlex.split(line)[2], "my robot/robot.xml")
        exam = argparse.Namespace(**vars(a), controller="act.py")
        self.assertTrue(w.again(exam, weigh=420).startswith('itwalks.py exam "my robot/robot.xml" act.py --servo MG90S'))
        self.assertNotIn("--walks", w.again(exam, weigh=420))
        self.assertTrue(w.again(exam, stand="a=1").startswith('itwalks.py walk '))                             # the gait is for the other pose
        self.assertNotIn("--servo-test", w.again(asked("dog8", servo="SG90", servo_test="300 g at 4 cm"), servo="MG92B"))

    def test_walk_says_it_and_searches_nothing(self):
        with tempfile.TemporaryDirectory() as t:
            code, out, err = run("walk", "dog", "--servo", "MG996R", "--weigh", "3500", "--power", "2S LiPo 5000 mAh, 6 V 25 A BEC", "--threads", "2", "-o", f"{t}/x")
            self.assertEqual((code, err, Path(t, "x").exists()), (1, "", False))
        self.assertIn("This is only the sum of standing: `walk` has to confirm it.", out)
        self.assertRegex(out, r" - [\d.]+ kg in all instead of 3\.5 kg\. That leaves [\d.]+ k?g in the trunk, for frame, battery and boards \(your battery weighs about 288 g\)\.[^\n]*\n     itwalks\.py walk dog --servo MG996R --weigh \d+ ")
        self.assertRegex(out, r" - legs of [\d.]+ cm instead of 18\.6 cm, upper plus lower leg\.[^\n]*\n     itwalks\.py walk dog --servo MG996R --leg 0\.\d+ --weigh 3500 ")
        self.assertRegex(out, r" - \w+ instead of MG996R \(about the same size and weight; its strength is (measured|measured on a similar one|listed only, nobody's test found)\)\.")

    def test_check_says_it_too_and_only_then(self):
        with tempfile.TemporaryDirectory() as t:
            out = run("check", "dog8", "--servo", "MG90S", "--weigh", "700", "--threads", "2", "-o", t)[1]
            self.assertIn("As it is, `walk` would not even search: ", out)
            self.assertIn("The nearest that holds", out)
            self.assertNotIn("The nearest", run("check", "dog8", "--threads", "2", "-o", t)[1])

    def test_an_empty_trunk_is_no_answer(self):
        """Twelve MG90S under a dog of 900 g: servos and legs alone are too heavy, and 120 g of cells have to go somewhere."""
        r = built(asked("dog", servo="MG90S", weigh=900))
        steps, trunk = w.weigh_steps(r, "4 AA NiMH")
        self.assertGreaterEqual(steps[-1], r.mass - trunk + .12 + w.NEAR["board"] - 1e-9)
        self.assertFalse([x for x in w.instead(r, "4 AA NiMH", 2) if x["change"] == "weight"])
        self.assertEqual(w.nearest_says([])[0][:41], "Nothing that we tried makes this body sta")

    def test_another_supply_if_the_supply_is_the_reason(self):
        r = w.load_robot("spider12", servo_name="SG90")
        fits = lambda x: w.feeding(r, x["to"], 3.1)[0]
        for power, want in (("two 18650, 5 V 1 A step-down converter", r"^two 18650, 5 V \d+ A BEC$"), ("5 V 1 A adapter", r"^5 V \d+ A adapter$"), ("4 AA alkaline", "^4 AA NiMH$|NiMH pack")):
            rows = w.feeders(r, power, 3.1)
            self.assertRegex(rows[0]["to"], want)
            self.assertEqual((fits(rows[0])["fails"], fits(rows[0])["warn"]), ([], []))
        self.assertEqual({x["change"] for x in w.instead(r, "5 V 1 A adapter", 2)}, {"supply"})               # the body is fine: nobody is told to shorten its legs
        self.assertEqual(w.instead(r, "5 V 15 A adapter", 2), [])

    def test_it_reaches_the_numbers_the_page_and_the_exam(self):
        with tempfile.TemporaryDirectory() as t, small():
            robot, act = anyrobot.files(t, anyrobot.OWN_CLOCK)
            code, out, err = run("exam", robot, act, "--servo", "MG90S", "--threads", "2", "-o", f"{t}/x")
            res = json.loads(Path(t, "x/result.json").read_text(encoding="utf-8"))
            self.assertEqual((code, res["verdict"]), (1, "DOES NOT WALK"), err)
            self.assertIn("servo", {x["change"] for x in res["nearest"]})
            self.assertIn("     itwalks.py exam ", out)
            fixes = page.data(Path(t, "x/robot.html"))["sheet"]["fixes"]
            self.assertEqual(fixes[:-1], res["problems"])
            self.assertIn(res["nearest"][0]["short"], fixes[-1])


class Converter(unittest.TestCase):
    """The exam said DOES NOT WALK, 0 of 100 worlds, to a spider on a 3 A converter. The original has one, and walks."""

    def test_no_robot_that_walks_is_told_that_its_supply_gives_up(self):
        for x in w.POWER["real"]["robots"]:
            servo = x["servo"] if x["servo"] in w.SERVOS else dict(torque=3.4, speed=7, mass=.06, volts=6, amps=3.)
            r = w.load_robot(x["body"], servo_name=servo)
            for share in w.QUICK["walk"]:
                f = w.feeding(r, x["supply"], float((r.amps * (r.idle + (1 - r.idle) * share)).sum()))[0]
                with self.subTest(x["who"], share=share):
                    self.assertFalse(f["gives_up"])
                    self.assertFalse([y for y in f["fails"] if "swell or burn" not in y], f["fails"])         # Sesame's small cells are asked for more than they are good for: that warning stays

    def test_it_hangs_on_the_converter(self):
        r = w.load_robot(str(REGIS / "robot.json"))
        buck, fed = w.feeding(r, "two 18650, 5 V 3 A step-down converter", 3.1)
        self.assertEqual((buck["fails"], buck["only"]), ([], "only if the converter gives what its label says"))
        self.assertIn("walking takes 2.3 A or more, and one that is sold as 3 A gives 1.2 to 2.7 A for long", buck["warn"][0])
        self.assertIn("Take a 5 A BEC or an 8 A step-down converter", buck["warn"][0])
        self.assertTrue(fed[0].max() < w.OFF < fed[1].min())                                                   # so some of the worlds have a bad one, and there it is off
        bec = w.feeding(r, "two 18650, 5 V 3 A BEC", 3.1)[0]
        self.assertGreater(bec["strength"][0], buck["strength"][0])
        self.assertTrue(w.feeding(r, "two 18650, 5 V 1 A step-down converter", 3.1)[0]["gives_up"])           # not even a good one
        self.assertTrue(w.feeding(r, "two 18650, 5 V 3 A step-down converter", 5.)[0]["gives_up"])

    def test_the_verdict(self):
        """The walk of the example on the converter of the original: a yes with a condition, and no advice about the body."""
        r = w.load_robot(str(REGIS / "robot.json"))
        res = w.evaluate(r, json.loads((REGIS / "gait.json").read_text(encoding="utf-8")), 3, supply="two 18650, 5 V 3 A step-down converter", payload=False)[0]
        self.assertEqual(res["verdict"], "WALKS, WITH PROBLEMS")
        self.assertTrue(50 <= res["disturbed"]["walked"] < 90, res["disturbed"])
        self.assertTrue(res["problems"][0].startswith("It hangs on the step-down converter"), res["problems"])
        self.assertIn("A stronger supply comes before any change of the body.", " ".join(res["problems"]))
        self.assertNotIn("The battery is too weak", " ".join(res["problems"]))


class Looks(unittest.TestCase):
    """What the exam does not judge and nobody said: hind feet that rise 1 mm, a trunk that walks nose down."""

    def seen(self, folder, gait, servo=None):
        r = w.load_robot(str(folder / ("robot.json" if (folder / "robot.json").exists() else "robot.xml")), servo_name=servo)
        sim = w.Sim(r, 1)
        M = w.Own(json.loads((folder / gait).read_text(encoding="utf-8"))).run(sim, 1, 10.0, record=True)
        sim.close()
        return r, w.how_it_walks(r, M["states"][0])

    def test_feet_that_hardly_lift(self):
        r, x = self.seen(REGIS, "gait.json")
        low = {n for n, v in x["lifts"].items() if v < w.EXAM["low"]}
        self.assertEqual(low, {"back2_L", "back2_R"})
        self.assertGreater(x["lifts"]["front2_L"], .008)
        says, = w.worth_a_look(dict(walk_looks=x, fell=False))
        self.assertRegex(says, r"^back2_L, back2_R hardly rise: [01] mm\. ")
        flat = dict(lean=x["lean"], lifts=dict(a=.0, b=.0004))
        self.assertTrue(w.worth_a_look(dict(walk_looks=flat, fell=False))[0].startswith("No foot rises more than 0 mm."))
        self.assertEqual(w.worth_a_look(dict(walk_looks=dict(x, lifts=dict(a=.009, b=.004)), fell=False)), [])

    def test_a_trunk_that_leans(self):
        r = w.load_robot("dog")
        for axis, sign, way in ((1, 1, "forward (nose down)"), (1, -1, "backward (nose up)"), (0, -1, "to the left"), (0, 1, "to the right")):
            S = page.tape(r, 4.0)
            a = math.radians(13) * sign / 2
            S[:, 1 + r.fq + 3], S[:, 1 + r.fq + 4 + axis] = math.cos(a), math.sin(a)
            x = w.how_it_walks(r, S)
            says = [y for y in w.worth_a_look(dict(walk_looks=x, fell=False)) if y.startswith("It leans")]
            self.assertTrue(says and says[0].startswith(f"It leans 13 degrees {way} while it walks"), (x, says))
        self.assertEqual(w.how_it_walks(r, page.tape(r, 4.0))["lean"], dict(forward=0.0, left=0.0))

    def test_neither_changes_a_verdict(self):
        r, res = base.Exam().good()
        self.assertEqual(w.judge(r, res), dict(verdict="WALKS", problems=[]))
        self.assertEqual(w.judge(r, dict(res, walk_looks=dict(lean=dict(forward=40, left=0), lifts=dict(a=0)))), dict(verdict="WALKS", problems=[]))


class Report(unittest.TestCase):
    def test_walk_says_what_it_can_carry_and_how_fast_real_ones_were(self):
        with tempfile.TemporaryDirectory() as t:
            code, out, _ = run("walk", "dog", "--walks", "800", "--once", "--threads", "3", "--no-video", "--no-steer", "--weigh", "1300", "-o", f"{t}/a")
            text, res = Path(t, "a/report.md").read_text(encoding="utf-8"), json.loads(Path(t, "a/result.json").read_text(encoding="utf-8"))
            self.assertIn(w.TOO_FAST, text)
            self.assertLess(text.index("| Speed |"), text.index(w.TOO_FAST))
            self.assertIn("Weight: 1300 g in all", text)
            self.assertAlmostEqual(res["mass"], 1.3, places=4)
            drawn = json.loads(Path(t, "a/changed.json").read_text(encoding="utf-8"))
            self.assertAlmostEqual(w.Robot(drawn).mass, 1.3, places=4)
            if res["verdict"] != "DOES NOT WALK":
                self.assertRegex(out, r"\nCan carry: (nothing more\. With \d+ g on top|(more than )?\d+ g more on the trunk)")
            self.assertEqual("Look at it:" in out, "## Look at it on the page" in text)
        self.assertTrue(w.carry_says(dict(spare_kg=0.0, spare_kg_more=False, spare_check=dict(walked=0, worlds=0), mass=.4)).startswith("nothing more. With 40 g on top"))

    def test_the_page_of_exam_warns_of_commands_as_that_of_walk_does(self):
        folder = ROOT / "examples/otto"
        r, gait = w.load_robot(str(folder / "otto.json")), json.loads((folder / "gait.json").read_text(encoding="utf-8"))
        with small():
            res = w.evaluate(r, gait, 3, supply="4 AA alkaline")[0]
        ride = {**{k: v for k, v in gait["drive"].items() if k != "waves"}, **w.test_ride(r, gait, 3)}
        self.assertEqual(res["steering"], ride)                                                                # the numbers of `finish`
        self.assertLess(ride["upright"], .9 * ride["rides"])
        says = f"It may fall when the command changes: {ride['upright']} of {ride['rides']} rides with random commands stayed up. Give one command at a time, or enlarge the feet."
        self.assertIn(says, res["problems"])


if __name__ == "__main__":
    unittest.main()
