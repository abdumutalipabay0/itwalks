"""What reviewers broke before 0.2 went out: names that became programs, verdicts that praised a burning battery, searches that lost a good gait, controllers that hang.
Run: python tests/test_repairs.py     (about two minutes)"""
import ast
import json
import os
import re
import shlex
import signal
import sys
import tempfile
import time
import unittest
import unittest.mock
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_any_robot as anyrobot  # noqa: E402
import test_itwalks as base  # noqa: E402

w, run, files, box_dog, small = base.w, base.run, anyrobot.files, anyrobot.box_dog, anyrobot.small
EVIL = ['x""" + __import__("os").system("touch PWNED") + """', "x\nimport os\nos.system('touch PWNED')\n", "x\n#error INJECTED\nint evil = 1;\n//", "back\\N{x}\\", "\\", "../../../tmp/evil", "/tmp/evil/robot",
        "</script><script>alert(1)</script>", "<img src=x onerror=alert(1)>", "a | b | `rm -rf ~` $(id) ;", "%s {name} {0}", "a\rb\0c\u2028d", "..", "-rf"]


class Names(unittest.TestCase):
    """A name comes out of a file that somebody else wrote. It stays a name, or it is refused."""

    def everything(self, robot):
        """All texts that are made of a robot, as `walk` writes them."""
        gait = base.gait_for(robot)
        res = dict(power=w.power_plan(robot, 3., 5.), weights=w.weights(robot))
        return dict(py=w.controller(robot, gait), ino=w.sketch(robot, gait, "pca9685", "abcd-efgh-jkmn"), pins=w.sketch(robot, gait, "pca9685"), phone=w.phone_file(robot, gait), parts=w.parts(robot, gait, res))

    def test_the_name_of_the_robot(self):
        """Nothing but the name itself may differ from the files of a robot with a harmless name."""
        plain = self.everything(w.Robot(base.changed(lambda d: d.update(name="Rex"))))
        for name in EVIL:
            with self.subTest(name):
                r = w.Robot(base.changed(lambda d: d.update(name=name)))
                self.assertRegex(r.name, r"^[\w .,'()+-]{1,40}$")
                self.assertEqual(Path(r.name).name, r.name)                       # no path, no way out of the folder
                for k, text in self.everything(r).items():
                    self.assertEqual(len(text.splitlines()), len(plain[k].splitlines()), k)
                    text, other = (re.sub(r"cal = \{\d+u", "cal = {1u", x) for x in (text, plain[k]))        # the saved setup belongs to the name
                    for line, want in zip(text.splitlines(), other.splitlines()):                 # the same lines, and where the other one is called Rex, a word
                        self.assertRegex(line, "^" + re.escape(want).replace("Rex", r"([\w .,'()+-]|&\#x27;){1,45}") + "$")
                ast.parse(self.everything(r)["py"])

    def test_the_folder_and_the_page(self):
        r = w.Robot(base.changed(lambda d: d.update(name=EVIL[7])))
        with tempfile.TemporaryDirectory() as t:
            ino, _ = w.write_sketch(r, base.gait_for(r), Path(t), "pca9685")
            self.assertTrue(ino.resolve().is_relative_to(Path(t).resolve()))
            w.write_viewer(Path(t, "x.html"), [], EVIL[7], EVIL[8], 1, [], sheet=dict(tone="good", verdict=EVIL[7]))
            page, own = Path(t, "x.html").read_text(encoding="utf-8"), (w.HERE / "viewer.html").read_text(encoding="utf-8")
            self.assertEqual((page.count("<script"), page.count("<img")), (own.count("<script"), own.count("<img")))

    def test_a_joint_is_refused_or_kept(self):
        """Its controller calls it by name, so it cannot be changed in silence."""
        for name in EVIL[:5] + EVIL[7:10]:
            with self.subTest(name), self.assertRaisesRegex(w.Problem, "cannot keep this name"):
                w.Robot(base.changed(lambda d: d["limbs"][0].update(name=name)))
        with tempfile.TemporaryDirectory() as t:
            for name, ok in (("FL&#10;#error X", False), ("a&quot;b", False), ("FL\\N{x}", False), ("&lt;b&gt;", False), ("leg/front:left.hip-1", True), ("колено 1", True)):
                Path(t, "q.xml").write_text(box_dog().replace('"FL_hip"', f'"{name}"'), encoding="utf-8")
                code, _, err = run("check", f"{t}/q.xml", "--servo", "MG90S", "-o", f"{t}/q.png")
                self.assertEqual("cannot keep this name" not in err, ok, name)
            r = w.load_robot(f"{t}/q.xml", servo_name="MG90S")                    # the last one, in Russian
            self.assertIn("колено 1", ast.literal_eval(re.search(r"^JOINTS = (.*)$", w.controller(r, base.gait_for(r)), re.M)[1]))
            self.assertIn("колено_1", w.sketch_text(r, base.gait_for(r)))
            # a path as a joint: nothing is ever written to a place that a joint names
            r = w.Robot(base.changed(lambda d: d["limbs"][0].update(name="../../evil")))
            ino, _ = w.write_sketch(r, base.gait_for(r), Path(t), "pca9685")
            self.assertTrue(ino.resolve().is_relative_to(Path(t).resolve()))

    def test_parts_and_servos(self):
        """The name of a part goes into the report, that of a servo into tables and into a command that somebody copies."""
        with tempfile.TemporaryDirectory() as t:
            Path(t, "q.xml").write_text(box_dog(into=.01).replace("FL_shin", "&lt;img src=x&gt;|`id`&quot;"), encoding="utf-8")
            r = w.load_robot(f"{t}/q.xml", servo_name="MG90S")
            self.assertNotRegex(json.dumps(w.drawn_into(r, [r.home])), r"[<>|`]")
            self.assertTrue(w.drawn_into(r, [r.home]))
            w.export_xml(r, Path(t, "robot.xml"))
            self.assertIn('<img src=x>|`id`"', {b.get("name") for b in ET.parse(f"{t}/robot.xml").iter("body")})      # MuJoCo writes it as it should
            for name in EVIL + ["x; rm -rf ~"]:
                r = w.load_robot(f"{t}/q.xml", servo_name=dict(name=name, torque=.3, speed=9, mass=.01, volts=6, amps=1))
                text = "\n".join(w.servo_test_steps(r, dict(load={})))
                row = next(x for x in text.splitlines() if x.startswith("| ") and " cm |" in x)
                self.assertRegex(row, r"^\| [\w .,'()+-]+ \| \d+ cm \|")
                self.assertEqual(row.count("|"), 6)
                line = shlex.split(re.search(r"`(walk [^`]*)`", text)[1])
                self.assertEqual((line[:3], line[4], len(line)), (["walk", "q.xml", "--servo"], "--servo-test", 6))      # one word, whatever is in it
        with self.assertRaisesRegex(w.Problem, "must be numbers"):
            w.servo(dict(name="x", torque=.3, speed=9, mass=.01, volts="6); evil("))

    def test_a_file_that_is_no_text(self):
        with tempfile.TemporaryDirectory() as t:
            Path(t, "x.json").write_bytes(b'{"name": "\x80\xff"}')
            self.assertEqual(run("check", f"{t}/x.json")[0], 2)


class Verdicts(unittest.TestCase):
    """1 to 3 of the doubts: a battery that burns the servos had the best result of all."""

    def result(self, **more):
        rise = dict(from_floor=True, from_height=.4, slippery=1., grippy=1., slippery_weak=1., grippy_weak=1.)
        stand = dict(held_no_grip=1., held_grip=1., held_no_grip_weak=1., held_grip_weak=1., load=dict(a=.1), rise=rise)
        return {**dict(distance_10s=2., speed=.2, drift=.1, length=.25, load=dict(a=.2), fell=False, disturbed=dict(worlds=100, walked=100, calm=100, fell=0, median_distance=1.9, worst_distance=1.), stand=stand,
                       fine_physics=dict(distance=1.9, fell=False), trunk_drags=0, slip=.01, stop=None), **more}

    def test_a_battery_that_burns_or_starves_the_servos_never_passes(self):
        r = w.load_robot("dog")                                             # MG996R: 6 V, at most 6.6
        self.assertEqual(w.judge(r, self.result())["verdict"], "WALKS")
        for power, why in (("3S LiPo 2200 mAh straight to the servos", "Too many volts"), ("2S LiPo 2200 mAh", "Too many volts"), ("9 V block", "Too many volts"), ("5 V 3 A adapter", "switches off"),
                           ("2 AA NiMH", "Too few volts"), ("arduino 5V pin", "through the Arduino"), ("USB power bank", "switches off")):
            with self.subTest(power):
                fed, _ = w.feeding(r, power, 6.5)
                got = w.judge(r, self.result(supply=fed))
                self.assertEqual(got["verdict"], "DOES NOT WALK")
                self.assertIn(why, got["problems"][0])                      # and it is the first thing that is said
        for power in ("2S LiPo 2200 mAh, 6 V 20 A BEC", "3S LiPo 2200 mAh, 6 V 20 A BEC"):
            self.assertEqual(w.judge(r, self.result(supply=w.feeding(r, power, 6.5)[0]))["verdict"], "WALKS")

    def test_a_weaker_battery_is_never_the_better_one(self):
        rank = ["DOES NOT WALK", "WALKS, WITH PROBLEMS", "WALKS"].index
        for name, servo, amps in (("dog", "MG90S", 3.), ("dog", "MG996R", 6.5), ("hexapod", "MG996R", 9.)):
            r = w.load_robot(name, servo_name=servo)
            for kinds in (("2 AA NiMH", "3 AA NiMH", "4 AA NiMH"), ("5 V 1 A adapter", "5 V 5 A adapter", "5 V 30 A adapter"), ("2S LiPo 2200 mAh, 5 V 2 A BEC", "2S LiPo 2200 mAh, 5 V 5 A BEC", "2S LiPo 2200 mAh, 5 V 25 A BEC")):
                fed = [w.feeding(r, x, amps) for x in kinds]
                got = [rank(w.judge(r, self.result(supply=f))["verdict"]) for f, _ in fed]
                self.assertEqual(got, sorted(got), (name, servo, kinds))
                self.assertTrue(all((a <= b + 1e-9).all() for (_, a), (_, b) in zip(fed, fed[1:])), kinds)      # what is left for the servos of each world

    def test_servos_below_half_of_their_strength_are_off(self):
        """As in `limits`: the chip inside stops. Three NiMH cells passed as clean, five did not."""
        r = w.load_robot("dog8", servo_name="MG996R")
        r.fed = np.array([[.4] * r.nu, [.6] * r.nu])
        S = np.array([m.actuator_forcerange[:, 1] / r.stall for m in w.worlds(r, 200, np.random.default_rng(5))])
        off = (S == 0).all(1)
        self.assertTrue(.35 < off.mean() < .65 and (S[~off] > .77 * .5 - 1e-9).all())                       # all servos of a world, or none
        r = w.load_robot("dog", servo_name="MG90S")
        three, _ = w.feeding(r, "3 AA NiMH", 3.)
        self.assertIn("switch off", three["warn"][0])
        self.assertEqual(w.judge(r, self.result(supply=three))["verdict"], "WALKS, WITH PROBLEMS")
        perhaps, fed = w.feeding(r, "4 AA NiMH", 3.34)                      # below half only at the upper end of our guess: weak, not off
        self.assertEqual((perhaps["warn"], fed.min() >= w.OFF), ([], True))

    def test_the_battery_is_named_before_the_body(self):
        r = w.load_robot("dog")
        falls = dict(disturbed=dict(worlds=100, walked=10, calm=20, fell=90, median_distance=.3, worst_distance=0.))
        got = w.judge(r, self.result(supply=dict(w.feeding(r, "4 AA NiMH", 6.5)[0]), **falls))
        self.assertIn("battery is too weak", got["problems"][0])
        self.assertIn("ordinary faults", got["problems"][1])
        self.assertNotIn("battery", w.judge(r, self.result(**falls))["problems"][0])

    def test_below_half_of_the_worlds_it_does_not_walk(self):
        r, D = w.load_robot("dog"), dict(worlds=100, calm=90, fell=58, median_distance=1.9, worst_distance=0.)
        self.assertEqual([w.judge(r, self.result(disturbed=dict(D, walked=k)))["verdict"] for k in (42, 49, 50, 89, 90)], ["DOES NOT WALK"] * 2 + ["WALKS, WITH PROBLEMS"] * 2 + ["WALKS"])

    def test_lithium_keeps_its_fuse_alarm_and_charger(self):
        r = w.load_robot("dog")
        for power in ("3S LiPo 2200 mAh", "2S LiPo 2200 mAh, 6 V 15 A BEC", "two 18650", "4 AA NiMH", "5 V 10 A adapter"):
            fed, _ = w.feeding(r, power, 6.5)
            text = w.parts(r, base.gait_for(r), dict(power=w.power_plan(r, 3., 5.), weights=w.weights(r), supply=fed, verdict="WALKS"))
            line = next(x for x in text.splitlines() if x.startswith("The simulation counted with the supply that you named"))
            with self.subTest(power):
                self.assertEqual("| Low-voltage alarm and a charger for lithium cells |" in text, "LiPo" in power or "18650" in power)
                self.assertEqual("Do not connect it" in line, bool(fed["fails"]))
            self.assertIn("| Fuse and switch |", text)

    def test_the_battery_that_was_named_is_the_one_that_is_weighed(self):
        r, v = w.load_robot("dog"), Verdicts()
        plan = w.power_plan(r, 3., 5.)
        for power, says in ((None, "one for ten minutes weighs"), ("2S LiPo 2200 mAh, 6 V 15 A BEC", "one for ten minutes weighs"), ("5 AA NiMH", "5 AA NiMH cells weigh about 150 g"), ("6 V 10 A adapter", "")):
            res = v.result(power=plan, weights=dict(w.weights(r), trunk=.01), spare_kg=.01)
            if power:
                res["supply"] = w.feeding(r, power, 2.)[0]
            heavy = [x for x in w.judge(r, res)["problems"] if x.startswith("No weight left")]
            with self.subTest(power):
                self.assertEqual(len(heavy), bool(says))
                self.assertIn(says, "".join(heavy))

    def test_the_words_know_the_battery(self):
        self.assertEqual(w.how_weak({}), "70% to 100%")
        self.assertEqual(w.how_weak(dict(supply=dict(strength=[.6, .9]))), "46% to 90%")


class NoSearch(unittest.TestCase):
    """The dog on SG90 trained for 11.5 minutes and could not even stand; a hexapod trained for 22 on a regulator that gives up."""

    def test_what_no_gait_can_help_is_said_at_once(self):
        never = unittest.mock.Mock(side_effect=AssertionError("it searched"))
        with unittest.mock.patch.object(w, "practise", never), tempfile.TemporaryDirectory() as t:
            for args, why in ((("dog", "--servo", "SG90"), "cannot hold itself up"), (("hexapod", "--power", "2S LiPo 2200 mAh, 5 V 10 A BEC"), "switches off"), (("dog", "--power", "3S LiPo 2200 mAh"), "Too many volts")):
                code, out, err = run("walk", *args, "-o", f"{t}/out")
                self.assertEqual((code, err), (1, ""))
                self.assertRegex(out, "DOES NOT WALK: .*" + why)
                self.assertFalse(Path(t, "out").exists())
        self.assertEqual([w.hopeless(w.load_robot(n), None, 2) for n in ("dog", "biped", "spider")], [[], [], []])

    def test_who_cannot_stand_hears_that_first(self):
        r, v = w.load_robot("dog"), Verdicts()
        res = v.result(distance_10s=.05, speed=.005)
        res["stand"].update(held_no_grip=.1, held_grip=.1)
        got = w.judge(r, res)["problems"]
        self.assertIn("cannot hold itself up", got[0])
        self.assertIn("barely moves", got[1])


class Search(unittest.TestCase):
    """Three agents got a worse walk from a longer search, or from the good gait that they gave it."""

    def test_the_gait_it_began_with_stays_if_nothing_beats_it(self):
        r, good = base.dog()
        poor = dict({k: np.zeros(r.nu).tolist() for k in w.WAVES}, fb=np.zeros((r.nu, 6)).tolist(), freq=1., mode="alternate", idea="stands still")

        def train(robot, n, fb, seed, threads, start, log, pool):
            pool.append(dict(poor, seconds=1, evals=n, chosen=dict(rank=99, like=99, sturdy=True)))                # it believes that it is good
            return pool[-1]
        with unittest.mock.patch.object(w, "train", train), unittest.mock.patch.object(w, "evaluate", lambda r, g, *a, **k: ({}, None)):
            g, *_ = w.practise(r, 100, False, 0, 3, good, log=base.QUIET)
            self.assertEqual(([g[k] for k in w.WAVES], g["idea"]), ([good[k] for k in w.WAVES], "the gait you gave"))
            self.assertGreater(g["chosen"]["flat"], .5)
            g, *_ = w.practise(r, 100, False, 0, 3, dict(poor), log=base.QUIET)
            self.assertEqual(g["sin"], poor["sin"])

    def test_the_real_search_keeps_it_too(self):
        """A search that is far too short to find anything."""
        r, good = base.dog()
        g = w.practise(r, 200, False, 5, 3, good, True, log=base.QUIET)[0]
        with_worlds = w.keep_best(r, [good, g], 77, 3)
        t = w.Trial(r, 3)
        a, b = w.choose(t, {k: np.concatenate([w.as_batch(x)[k] for x in (good, g)]) for k in (*w.WAVES, "fb", "freq")}, np.random.default_rng([5, 2]), w.EXAM["worlds"], w.EXAM["few"])
        t.close()
        self.assertGreaterEqual(b["like"], a["like"] - 1e-6)
        self.assertEqual(len(with_worlds), 2)

    def test_the_best_before_the_last_round_is_in_the_pool(self):
        r, pool = w.load_robot("dog"), []
        g = w.train(r, 600, False, 3, 3, log=base.QUIET, pool=pool)
        self.assertEqual((len(pool), pool[-1] is g), (3, True))
        self.assertEqual({len(x["sin"]) for x in pool}, {r.nu})
        self.assertEqual(g["sin"], w.train(r, 600, False, 3, 3, log=base.QUIET)["sin"])         # and looking at them changes nothing

    def test_of_two_sturdy_gaits_the_faster_one(self):
        """The crab: 0.07 and 0.04 m/s, both up in all worlds, and the slow one won because its worst world wobbled less. Only with a battery or --start: the numbers in validation/ stay."""
        r = w.load_robot("dog")
        self.assertEqual((w.taste(r, None), w.taste(r, {})), ("rank", "like"))
        r.supply = "4 AA NiMH"
        self.assertEqual(w.taste(r, None), "like")

        def rough(M_):
            return lambda *a, **k: M_
        n, m = 2, 64
        still = dict(fell=np.zeros((n, m), bool), distance=np.tile([[.8], [.4]], (1, m)), torque_rms=np.zeros((n, m, r.nu)), strength=np.ones((n, m, r.nu)), seconds=np.full((n, m), 8.), side=np.zeros((n, m)),
                     turn=np.zeros((n, m)), tilt=np.zeros((n, m)), slip=np.zeros((n, m)), drag=np.zeros((n, m)), down=np.full((n, m, 4), .5), power=np.zeros((n, m)))
        still["tilt"][0, 3] = 9                                            # one world in which the fast one wobbles
        flat = {k: v[:, 0] for k, v in still.items()}
        trial = unittest.mock.Mock(robot=r, rough=rough(still), sims=[unittest.mock.Mock(run=lambda *a, **k: flat)])
        a, b = w.choose(trial, None, None)
        self.assertGreater(b["rank"], a["rank"])
        self.assertGreater(a["like"], b["like"])

    def test_a_gait_that_is_none_is_refused_before_anything_runs(self):
        r, good = base.dog()
        with tempfile.TemporaryDirectory() as t:
            for text in ("[]", "{", "{}", json.dumps(dict(good, sin=[1, 2])), json.dumps(dict(good, fb=[0])), json.dumps(dict(good, freq="x")), json.dumps(dict(good, cos=[None] * 12))):
                Path(t, "g.json").write_text(text)
                for args in (("walk", "dog", "--start", f"{t}/g.json"), ("exam", "dog", f"{t}/g.json")):
                    code, _, err = run(*args, "-o", f"{t}/out.json")
                    self.assertEqual(code, 2, text[:40])
                    self.assertIn("g.json", err)
            self.assertIn("not a gait.json", run("walk", "dog", "--start", f"{t}/none.json")[2])


class Controllers(unittest.TestCase):
    def exam(self, act, *more, head=""):
        with tempfile.TemporaryDirectory() as t, small():
            xml, py = files(t, act)
            for name, text in (("helper.py", head),) if head else ():
                Path(t, name).write_text(text)
            return run("exam", xml, py, "--servo", "MG996R", "--threads", "2", *more)

    def test_one_that_quits(self):
        for act in ("import sys\ndef act(t):\n    sys.exit()\n", "raise SystemExit(0)\n", "def act(t):\n    if t > 3: raise SystemExit\n    return angles(t)\n"):
            code, out, err = self.exam(act)
            self.assertEqual((code, out), (2, ""))
            self.assertIn("SystemExit", err)

    def test_one_that_never_answers(self):
        with unittest.mock.patch.object(w, "PATIENCE", 1.):
            for act in ("def act(t):\n    while True: pass\n", "import time\ndef act(t):\n    time.sleep(60)\n", "while True: pass\n"):
                t0 = time.time()
                code, _, err = self.exam(act)
                self.assertEqual(code, 2)
                self.assertIn("did not come back", err)
                self.assertLess(time.time() - t0, 20)

    def test_one_that_never_answers_in_the_background(self):
        """A shell script that starts it with & takes the interrupt away, and the exam hung for good."""
        was = signal.signal(signal.SIGINT, signal.SIG_IGN)
        try:
            with unittest.mock.patch.object(w, "PATIENCE", 1.):
                code, _, err = self.exam("import time\nT0 = time.time()\ndef act(t):\n    while time.time() < T0 + 60: pass\n    raise SystemExit('nobody stopped it')\n")
            self.assertEqual(code, 2)
            self.assertIn("did not come back", err)
        finally:
            signal.signal(signal.SIGINT, was)

    def test_one_that_talks(self):
        code, out, err = self.exam("def act(t):\n    print('step', t)\n    return angles(t)\n", "--json")
        self.assertIn(code, (0, 1))
        self.assertIn("verdict", json.loads(out))
        self.assertLess(len(err.splitlines()), 15)

    def test_its_helpers_start_afresh_in_every_world(self):
        """The same clock, once in the file itself and once in a file beside it."""
        clock = "K = [0]\ndef tick():\n    K[0] += 1\n    return (K[0] - 1) * .02\n"
        act = "def act(t, forward=1):\n    s = tick()\n    return angles(s) if forward else HOME\n"
        one, two = (json.loads(self.exam(a, "--json", head=h)[1])["disturbed"] for a, h in ((clock + act, ""), ("from helper import tick\n" + act, clock)))
        self.assertEqual(one, two)

    def test_a_result_is_not_lost_for_a_missing_folder(self):
        with tempfile.TemporaryDirectory() as t:
            self.exam("def act(t):\n    return angles(t)\n", "-o", f"{t}/new/x.json")
            self.assertTrue(Path(t, "new/x.json").is_file())


class Bodies(unittest.TestCase):
    def test_walk_and_exam_use_the_same_physics(self):
        """A weightless trunk walked in 100 of 100 worlds of `walk` and in 45 of `exam`."""
        with tempfile.TemporaryDirectory() as t:
            Path(t, "q.xml").write_text(box_dog().replace('name="base"', 'name="base" gravcomp="1"').replace("<mujoco>", '<mujoco><option gravity="0 0 -1.6" density="900"/>'))
            for foreign in (False, True):
                r = w.Robot(f"{t}/q.xml", servo_name="MG90S", foreign=foreign)
                self.assertEqual((r.model.body_gravcomp.any(), round(r.model.opt.gravity[2], 2), r.model.opt.density), (False, -9.81, 0))
            self.assertIn("gravity", " ".join(w.load_robot(f"{t}/q.xml", servo_name="MG90S").notes))

    def test_a_step_or_a_ball_in_the_scene_is_not_the_robot(self):
        step, ball = '<body name="step" pos=".5 0 .05"><geom type="box" size=".2 .3 .05" mass="50"/></body>', '<body name="ball" pos="1 0 .1"><freejoint/><geom size=".05" mass="9"/></body>'
        with tempfile.TemporaryDirectory() as t, small():
            Path(t, "act.py").write_text("def act(t):\n    return [0.0] * 8\n")
            for extra in (step, ball):
                for text in (box_dog().replace("</worldbody>", extra + "</worldbody>"), box_dog().replace("<worldbody>", "<worldbody>" + extra)):
                    Path(t, "q.xml").write_text(text)
                    r = w.load_robot(f"{t}/q.xml", servo_name="MG90S")
                    self.assertEqual((r.model.body(r.root).name, r.nu, r.model.nbody), ("base", 8, 10))
                    code, _, err = run("exam", f"{t}/q.xml", f"{t}/act.py", "--servo", "MG90S", "--threads", "2")
                    self.assertEqual((code, err), (1, ""))

    def test_millimeters_are_named_before_the_search(self):
        never = unittest.mock.Mock(side_effect=AssertionError("it searched"))
        with unittest.mock.patch.object(w, "practise", never), tempfile.TemporaryDirectory() as t:
            Path(t, "q.xml").write_text(re.sub(r'(pos|size)="([^"]*)"', lambda m: f'{m[1]}="' + " ".join(f"{float(x) * 1000:g}" for x in m[2].split()) + '"', box_dog()))
            for cmd in ("walk", "motors"):
                code, _, err = run(cmd, f"{t}/q.xml", *(["--servo", "MG90S"] if cmd == "walk" else []))
                self.assertEqual(code, 2, err)
                self.assertRegex(err, "millimeters|no torque limits")

    def test_drawn_along_y(self):
        turned = lambda s: s.replace('axis="0 1 0"', 'axis="1 0 0"')
        with tempfile.TemporaryDirectory() as t:
            for text, is_so in ((box_dog(), False), (turned(box_dog()), True), (turned(box_dog()).replace('name="base"', 'name="base" quat="0.7071 0 0 -0.7071"'), False)):      # what we say cures it
                Path(t, "q.xml").write_text(text)
                r = w.load_robot(f"{t}/q.xml", servo_name="MG90S")
                self.assertEqual((w.sideways(r), w.SIDEWAYS in r.notes), (is_so, is_so))
                bad = w.judge(r, Verdicts().result(fell=True))["problems"]
                self.assertEqual(bad[0] == w.SIDEWAYS, is_so)
        for n in base.BUILT_IN:                                            # a hexapod lifts its legs around x, too, but swings them around z
            self.assertFalse(w.sideways(w.load_robot(n)), n)

    def test_stairs_that_it_never_reached(self):
        r, v = w.load_robot("dog", "stairs:0.5"), Verdicts()
        self.assertIn("never got onto the stairs", w.judge(r, v.result(distance_10s=.3, speed=.03, begins=w.BEGINS))["problems"][0])
        self.assertEqual(w.judge(r, v.result(begins=w.BEGINS))["verdict"], "WALKS")
        M = dict(fell=np.zeros(2, bool), distance=np.array([.3, .4]))
        self.assertEqual([w.walked(M, .03, .1, begins=x).tolist() for x in (0., w.BEGINS)], [[True, True], [False, True]])
        _, height = r.model, w.add_terrain(w.mujoco.MjSpec(), "stairs:0.5")
        self.assertEqual((height(np.array([w.BEGINS - .01]), np.zeros(1))[0], height(np.array([w.BEGINS + .01]), np.zeros(1))[0]), (0, .5))

    def test_the_drawings_come_along_wherever_they_lie(self):
        """Found on the way: `walk` crashed after the search, without report and robot.xml, if the .stl files were not in a folder called mesh."""
        cube = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]) * .02
        stl = b" " * 80 + (4).to_bytes(4, "little") + b"".join(np.concatenate([np.zeros(3), cube[list(f)].ravel()]).astype("<f4").tobytes() + b"\0\0" for f in ((0, 2, 1), (0, 1, 3), (0, 3, 2), (1, 2, 3)))
        for folder, meshdir in ((".", ""), ("meshes", "meshes"), ("mesh", "mesh")):
            with self.subTest(folder), tempfile.TemporaryDirectory() as t:
                for f in ("a.stl", "left/b.stl", "right/b.stl"):
                    Path(t, folder, f).parent.mkdir(parents=True, exist_ok=True)
                    Path(t, folder, f).write_bytes(stl)
                text = box_dog().replace("<mujoco>", f'<mujoco><compiler meshdir="{meshdir}"/><asset><mesh name="a" file="a.stl"/><mesh name="b" file="left/b.stl"/><mesh name="c" file="right/b.stl"/></asset>')
                Path(t, "q.xml").write_text(text.replace('<body name="FL_thigh"', "".join(f'<geom type="mesh" mesh="{m}" mass="0" contype="0" conaffinity="0"/>' for m in "abc") + '<body name="FL_thigh"', 1))
                r = w.load_robot(f"{t}/q.xml", servo_name="MG90S")
                for out in ("out", "again"):                                     # the robot is not changed by it
                    Path(t, out).mkdir()
                    w.export_xml(r, Path(t, out, "robot.xml"))
                    written = Path(t, out, "robot.xml").read_text()
                    self.assertNotIn(t, written)
                    self.assertEqual(len(list(Path(t, out, "mesh").iterdir())), 3)
                    self.assertAlmostEqual(w.load_robot(f"{t}/{out}/robot.xml", servo_name="MG90S").mass, r.mass, 6)

    def test_a_motor_that_slides_is_named(self):
        text = box_dog().replace('<joint name="FL_knee" axis="0 1 0" range="-60 60"/>', '<joint name="FL_knee" type="slide" axis="0 0 1" range="-.01 .01"/>')
        with tempfile.TemporaryDirectory() as t:
            Path(t, "q.xml").write_text(text)
            r = w.load_robot(f"{t}/q.xml", servo_name="MG90S")
            self.assertEqual(r.nu, 7)
            self.assertIn("slides instead of turning (FL_knee)", w.judge(r, Verdicts().result())["problems"][0])

    def test_nothing_holds_it_from_the_ceiling(self):
        """A spring from the ceiling to the trunk carried half of the robot through the exam: 98 of 100 worlds instead of 46, and no word about it."""
        drawn = anyrobot.box_dog().replace('<freejoint/>', '<freejoint/><site name="back"/>').replace("<worldbody>", '<worldbody><site name="hook" pos="0 0 2"/>')
        rope = '<spatial name="rope" stiffness="5" limited="true" range="0 1.9"><site site="hook"/><site site="back"/></spatial>'
        own = '<fixed name="own" stiffness="2"><joint joint="FL_hip" coef="1"/><joint joint="RR_hip" coef="1"/></fixed>'
        with tempfile.TemporaryDirectory() as t:
            for tendons, left, says in ((rope, 0, "1 tendon(s) between the robot and the world removed"), (own, 1, "kept: springs in 1 tendon(s)"), (own + rope, 1, "1 tendon(s) between")):
                for more in ("", '<equality><tendon tendon1="rope"/></equality>' if rope in tendons else ""):
                    Path(t, "q.xml").write_text(drawn.replace("<actuator>", f"<tendon>{tendons}</tendon>{more}<actuator>"))
                    r = w.Robot(f"{t}/q.xml", "flat", "MG90S", foreign=True)
                    self.assertEqual((r.model.ntendon, r.model.neq), (left, 0))
                    self.assertIn(says, " ".join(r.facts["notes"]))
                    self.assertIn(says, " ".join(w.Robot(f"{t}/q.xml", "flat", "MG90S").notes))


class OwnNumbers(unittest.TestCase):
    """The number of a shop turned DOES NOT WALK into WALKS, WITH PROBLEMS, and nothing said that our table has half of it."""
    SHOP = "MG90S 2.2 kg cm, 10.5 rad/s, 13.4 g, 5 V, 0.7 A"

    def test_only_what_differs_from_the_table(self):
        self.assertEqual([n for n in w.SERVOS if w.given(w.servo(n))], [])
        for text, says in ((self.SHOP, True), ("TowerPro MG90S 2.2 kg cm, 10.5 rad/s", True), ("MG90S servo 0.8 kg cm, 10.5 rad/s", True), ("MG90S 1.2 kg cm, 10.5 rad/s", False),
                           ("ST3215-HS 20 kg cm, 11.1 rad/s", False), ("20 kg cm, 11 rad/s", False)):
            self.assertEqual(bool(w.given(w.own_numbers(text))), says, text)
        self.assertTrue(w.given(w.geared({"name": "MG90S", "torque": .216, "speed": 10.5, "mass": .0134, "ratio": 2})))
        self.assertIsNone(w.given(w.geared({"name": "MG90S", "ratio": 2})))
        self.assertIsNone(w.given(w.servo({"name": "MG90S", "test": "400 g at 4 cm"})))             # measured by its owner: that is said elsewhere

    def test_it_is_said_wherever_the_verdict_stands(self):
        with tempfile.TemporaryDirectory() as t, small():
            xml, py = files(t, anyrobot.OWN_CLOCK)
            code, out, err = run("exam", xml, py, "--servo", self.SHOP, "--threads", "2", "-o", f"{t}/left")
            self.assertIn("Counted with 2.2 kg cm for the MG90S, as it was typed in. Our table has 1.2 at 5 V", out, err)
            self.assertIn("Try it: --servo MG90S.", out)
            self.assertIn("(2.2 kg cm as given, our table 1.2)", json.loads(Path(t, "left/result.json").read_text())["servos"])
            self.assertIn("Counted with 2.2 kg cm for each MG90S, as it was typed in; our table has 1.2.", Path(t, "left/robot.html").read_text(encoding="utf-8"))
            out = run("servo", self.SHOP)[1]
            self.assertIn("2.2 kg cm, your number, at 5 V", out)                                       # nobody tested that number
            self.assertIn("MG90S (1.2 kg cm)", out)
            self.assertIn("Counted with 2.2 kg cm", run("check", xml, "--servo", self.SHOP, "-o", f"{t}/x.png")[1])
        r = w.load_robot("dog8", servo_name=w.servo_from_text(self.SHOP))
        self.assertIn("| MG90S | 4 cm | 550 g |", "\n".join(w.servo_test_steps(r, {})))                # it has to lift what was counted with


class Commands(unittest.TestCase):
    def test_walk_writes_over_nobody(self):
        """`walk robot.xml -o .` replaced the drawing and the controller beside it, and said nothing."""
        with tempfile.TemporaryDirectory() as t:
            xml, _ = files(t, anyrobot.OWN_CLOCK)
            was = Path(xml).read_bytes()
            code, _, err = run("walk", xml, "--servo", "MG90S", "-o", t)
            self.assertEqual((code, Path(xml).read_bytes()), (2, was))
            self.assertIn("there is robot.xml in it", err)
            Path(t, "states.npz").write_text("")                                      # also if `walk` made the folder: the copy in it is no drawing
            self.assertEqual(run("walk", xml, "--servo", "MG90S", "-o", t)[0], 2)
            Path(t, "own").mkdir()
            Path(t, "own/controller.py").write_text("mine")
            self.assertEqual(run("walk", xml, "--servo", "MG90S", "-o", f"{t}/own")[0], 2)
            self.assertEqual([x.name for x in Path(t, "own").iterdir()], ["controller.py"])
            w.not_over(Path(t, "new"), "walk", w.WALKED, xml)
            Path(t, "own/states.npz").write_text("")                                  # a second `walk` into its own folder
            w.not_over(Path(t, "own"), "walk", w.WALKED, xml)
            ino = Path(t, "sketch/arduino/dog8/dog8.ino")                               # deeper down too
            ino.parent.mkdir(parents=True)
            ino.write_text("mine")
            code, _, err = run("walk", "dog8", "-o", f"{t}/sketch")
            self.assertEqual((code, ino.read_text()), (2, "mine"))
            self.assertIn("there is arduino/dog8/dog8.ino in it", err)

    def test_no_command_writes_over_somebody(self):
        """result.json, robot.html, robot.png and walk.mp4 of somebody, in the folder or under the name that he gives."""
        with tempfile.TemporaryDirectory() as t:
            xml, py = files(t, anyrobot.OWN_CLOCK)
            own = {n: Path(t, "own", n) for n in ("result.json", "robot.html", "robot.png", "walk.mp4", "walk.gif", "list.json", "page.html", "photo.jpg")}
            Path(t, "own").mkdir()
            for n, f in own.items():
                f.write_text('{"mine": 1}' if n == "result.json" else '[{"servo": "mine"}]' if n == "list.json" else "<title>About itwalks</title>" if n.endswith("html") else "mine")
            was = {f: f.read_bytes() for f in own.values()}
            o, exam = f"{t}/own", ("exam", xml, py, "--servo", "MG90S")
            for args, name in (((*exam, "-o", o), "robot.html, result.json, walk.mp4, walk.gif"), ((*exam, "-o", f"{o}/result.json"), "result.json"), ((*exam, "-o", f"{o}/list.json"), "list.json"),
                               (("walk", "dog8", "-o", o), "robot.html, result.json, walk.mp4, walk.gif"), (("check", xml, "--servo", "MG90S", "-o", f"{o}/robot.png"), "robot.png"), (("check", "dog8", "-o", f"{o}/photo.jpg"), "photo.jpg"),
                               (("motors", "dog8", "--servos", "MG90S", "-o", f"{o}/list.json"), "list.json"), (("race", t, "-o", f"{o}/page.html"), "page.html")):
                with self.subTest(args[0] + " " + args[-1][len(t):]):
                    with unittest.mock.patch.object(w, "evaluate", side_effect=AssertionError("it began to compute")), unittest.mock.patch.object(w, "practise", side_effect=AssertionError("it began to compute")):
                        code, _, err = run(*args)
                    self.assertEqual(code, 2)
                    self.assertIn(name, err)
                    self.assertRegex(err, r"Name (a new folder|another file), like -o \S+")                       # the way out
                    self.assertFalse(Path(err.rsplit(" -o ", 1)[1].strip()).exists())
                    self.assertEqual({f: f.read_bytes() for f in own.values()}, was)
            self.assertEqual(len(list(Path(t, "own").iterdir())), len(own))
            code, _, err = run("race", t, "-o", o)
            self.assertEqual((code, "that is a folder" in err), (2, True))
            code, _, err = run("walk", "dog8", "-o", py)
            self.assertEqual((code, "that is a file" in err), (2, True))
            self.assertEqual({f: f.read_bytes() for f in own.values()}, was)

    def test_what_itwalks_wrote_it_writes_again(self):
        with tempfile.TemporaryDirectory() as t:
            xml, py = files(t, anyrobot.OWN_CLOCK)
            exam = ("exam", xml, py, "--servo", "MG996R", "--threads", "2", "-o")
            with small():
                for _ in range(2):
                    for out in ("left", "left/result.json", "x.json"):
                        self.assertIn(run(*exam, f"{t}/{out}")[0], (0, 1), out)
            self.assertEqual({x.name for x in Path(t, "left").iterdir()} - {"walk.mp4", "walk.gif"}, {"robot.html", "result.json"})
            film = Path(t, "left/walk.mp4")
            film.write_text("any film")
            self.assertTrue(w.ours(film))                                             # a film cannot show whose it is; it lies beside our page
            Path(t, "left/controller.py").write_text("mine")                          # but what `exam` never writes is not ours because `exam` was here
            self.assertEqual(run("walk", xml, "--servo", "MG90S", "-o", f"{t}/left")[0], 2)
            for kind in ("png", "jpg", "webp") * (not w.NO_GRAPHICS):
                for _ in range(2):
                    self.assertEqual(run("check", "dog8", "-o", f"{t}/c.{kind}")[0], 0, kind)
                self.assertTrue(w.ours(Path(t, f"c.{kind}")))
            rows = Path(t, "m.json")
            rows.write_text(json.dumps([dict(servo="MG90S", mass=1, speed=1, hottest=.1, walked=99, verdict="WALKS", problems=[])]))
            self.assertTrue(w.ours(rows))
            rows.write_text("")                                                       # `mktemp`
            self.assertTrue(w.ours(rows))
            for text in ("{", "[]", "[1]", "3", "[" * 100000):
                rows.write_text(text)
                self.assertFalse(w.ours(rows), text[:9])
            w.one_file("/dev/null" if os.path.exists("/dev/null") else "NUL", "motors")
            gait = Path(t, "walked/gait.json")                                        # minutes of search: `exam` does not take it for numbers of its own
            gait.parent.mkdir()
            for n in ("states.npz", "gait.json"):
                Path(t, "walked", n).write_text('{"freq": 1}')
            self.assertEqual(run(*exam, str(gait))[0], 2)

    def test_no_traceback_and_no_old_film(self):
        with tempfile.TemporaryDirectory() as t:
            self.assertEqual(run("check", "dog", "-o", f"{t}/a/b")[0], 0)
            self.assertEqual(Path(t, "a/b/dog-check.png").is_file(), not w.NO_GRAPHICS)
            for args in (("--seed", "-1"), ("--threads", "-1"), ("--threads", "0"), ("--walks", "-1")):
                with self.assertRaises(SystemExit) as e:
                    run("walk", "dog", *args)
                self.assertEqual(e.exception.code, 2)
            code, _, err = run("walk", "dog", "--walks", "0", "-o", f"{t}/none")             # nothing to examine
            self.assertEqual((code, "--start" in err, Path(t, "none").exists()), (2, True, False))
            Path(t, "run").mkdir()
            np.savez(Path(t, "run", "states.npz"), states=np.zeros((2, 2)), source=json.dumps(f"{t}/gone.xml"), terrain="flat", servo="MG90S")
            code, _, err = run("race", f"{t}/run")
            self.assertEqual(code, 2)
            self.assertIn("is gone", err)
            r = w.load_robot("dog")
            Path(t, "walk.mp4").write_text("of another walk")
            res = Verdicts().result(verdict="WALKS", problems=[])
            w.leave_page(t, r, np.tile(r.start_state(), (30, 1)), res, video=False)
            self.assertFalse(Path(t, "walk.mp4").exists())


if __name__ == "__main__":
    os.chdir(tempfile.mkdtemp())
    unittest.main()
