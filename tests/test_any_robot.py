"""The exam takes any robot, and tells no fairy tales. Most of these come from the work logs of 16 robots that agents designed: each test names what happened there.
Run: python tests/test_any_robot.py     (about a minute)"""
import contextlib
import io
import json
import math
import re
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_itwalks as base  # noqa: E402

w, run = base.w, base.run
SMALL = dict(worlds=16, few=8, ladder_worlds=3, load_worlds=4, load_check=6, stand_worlds=2)
_made = {}

# the gait of the built-in dog, written the way agents write theirs: names, its own clock, nothing about `forward`
BODY = """import math
def angles(t, start=0.0, stop=1e9):
    s = max(0.0, min(t, stop) - start)
    k = min(1, s / .4) * max(0.0, min(1.0, 1 - (t - stop) / 1.0)) if t > start else 0.0
    a = 2 * math.pi * G["freq"] * s
    W = [1, math.sin(a), math.cos(a), math.sin(2 * a), math.cos(2 * a)]
    return [h + k * sum(c * G[n][j] for c, n in zip(W, ("off", "sin", "cos", "sin2", "cos2"))) for j, h in enumerate(HOME)]
"""
OWN_CLOCK = "def act(t, qpos=None, qvel=None):\n    return dict(zip(NAMES, angles(t, 2.0, 12.0)))\n"


def files(folder, act, xml=lambda s: s):
    """The dog as somebody else's robot.xml, and a controller that ends with `act`."""
    if not _made:
        r, g = base.dog()
        with tempfile.TemporaryDirectory() as t:
            w.export_xml(r, Path(t, "robot.xml"))
            _made.update(xml=Path(t, "robot.xml").read_text(encoding="utf-8"), head=f"G = {json.dumps({k: g[k] for k in (*w.WAVES, 'freq')})}\nHOME = {r.home[r.qadr].tolist()}\nNAMES = {r.names}\n")
    Path(folder, "robot.xml").write_text(xml(_made["xml"]), encoding="utf-8")
    Path(folder, "act.py").write_text(_made["head"] + BODY + act, encoding="utf-8")
    return str(Path(folder, "robot.xml")), str(Path(folder, "act.py"))


def outside(folder, act, servo="MG996R"):
    xml, py = files(folder, act)
    r = w.Robot(xml, "flat", servo, foreign=True)
    return r, w.Outside(py, r)


@contextlib.contextmanager
def small():
    with unittest.mock.patch.dict(w.EXAM, SMALL):
        yield


def box_dog(rub=False, into=0.0, mass='mass=".02"', trunk='mass=".5"'):
    """Four straight legs of two servos. rub: a rough box around each thigh that its author lets touch the floor only. into: how deep (m) the left shins stand in each other."""
    at = {"FL": (.05, .06), "FR": (.05, -.06), "RL": (-.05, .06), "RR": (-.05, -.06)}
    legs = ""
    for n, (x, y) in at.items():
        x = (.01 - into / 2) * (1 if x > 0 else -1) if into and y > 0 else x
        legs += (f'<body name="{n}_thigh" pos="{x} {y} 0"><joint name="{n}_hip" axis="0 1 0" range="-60 60"/><geom type="box" pos="0 0 -.03" size=".006 .004 .03" {mass} contype="0" conaffinity="0"/>'
                 + ('<geom type="box" pos="0 0 -.02" size=".06 .01 .01" mass="0" group="3" contype="1" conaffinity="2"/>' if rub else "")
                 + f'<body name="{n}_shin" pos="0 0 -.06"><joint name="{n}_knee" axis="0 1 0" range="-60 60"/><geom type="box" pos="0 0 -.025" size=".01 .004 .025" {mass} contype="0" conaffinity="0"/>'
                 f'<geom type="sphere" pos="0 0 -.05" size=".008" mass=".002" contype="1" conaffinity="2"/></body></body>')
    motors = "".join(f'<position joint="{n}_{j}"/>' for n in at for j in ("hip", "knee"))
    return ('<mujoco><worldbody><geom type="plane" size="2 2 .1" contype="2" conaffinity="1"/><body name="base" pos="0 0 .12"><freejoint/>'
            f'<geom type="box" size=".08 .04 .01" {trunk} contype="1" conaffinity="2"/>{legs}</body></worldbody><actuator>{motors}</actuator></mujoco>')


class AnyController(unittest.TestCase):
    """All 16 returned a dict or kept their own clock, and all eight that sat the exam wrote a wrapper for it."""

    def test_every_way_to_answer_gives_the_same_walk(self):
        walks = {}
        ways = {"a list": "def act(t, qpos, qvel):\n    return angles(t)\n", "a dict": "def act(t, qpos, qvel):\n    return dict(zip(NAMES, angles(t)))\n",
                "only the time": "def act(t):\n    return dict(zip(NAMES, angles(t)))\n", "numpy": "import numpy as np\ndef act(t, *rest):\n    return np.array(angles(t))\n",
                "names in another order": "def act(t, qpos=None):\n    return dict(reversed(list(zip(NAMES, angles(t)))))\n",
                "a stick": "def act(t, qpos=None, qvel=None, forward=None, turn=0.0):\n    assert forward == 1 or t < 0 or forward == 0\n    return dict(zip(NAMES, angles(t)))\n",
                "model and data": "def act(model, data):\n    return angles(data.time)\n"}
        with tempfile.TemporaryDirectory() as t:
            for name, act in ways.items():
                with self.subTest(name):
                    r, c = outside(t, act)
                    sim = w.Sim(r, 1)
                    walks[name] = float(c.run(sim, 1, 3.0)["distance"][0])
                    sim.close()
        self.assertGreater(walks["a list"], .1)
        for name, x in walks.items():
            self.assertAlmostEqual(x, walks["a list"], delta=.02 * abs(walks["a list"]) + 1e-6, msg=name)

    def test_what_cannot_be_right_is_said_in_words(self):
        bad = {"def act(t):\n    return {NAMES[0]: 0.1}\n": "Missing: " , "def act(t):\n    return dict(zip(NAMES, angles(t)), tail=0)\n": "Not in the robot: tail",
               "def act(t):\n    return [math.degrees(x) + 40 for x in angles(t)]\n": "radians, not degrees", "def act(t, qpos, qvel, battery):\n    return angles(t)\n": "also wants battery",
               "def act(t):\n    return angles(t, 0, 3.0)\n": "walks for only"}
        with tempfile.TemporaryDirectory() as t:
            for act, says in bad.items():
                with self.subTest(says):
                    xml, py = files(t, act)
                    code, _, err = run("exam", xml, py, "--servo", "MG996R")
                    self.assertEqual(code, 2)
                    self.assertIn(says, err)

    def test_its_own_clock_is_kept(self):
        """Most hand-ins stand for 2 s, walk until 12 s and stop. A wrapper replaced that stop, so "stop: 40 of 40" was about the wrapper."""
        with tempfile.TemporaryDirectory() as t:
            r, now = outside(t, "def act(t):\n    return angles(t)\n")
            self.assertEqual((now.lead, now.over, now.stops), (0, None, False))
            r, c = outside(t, OWN_CLOCK)
            self.assertAlmostEqual(c.lead * w.CTRL_DT, 2.0, delta=.3)
            self.assertAlmostEqual(c.over * w.CTRL_DT, 12.5, delta=.6)
            np.testing.assert_allclose(c.rest(r, None), r.home[r.qadr], atol=.005)
            sim = w.Sim(r, 1)
            a, b = now.run(sim, 1, 5.0), c.run(sim, 1, 5.0, record=True)
            sim.close()
            self.assertAlmostEqual(b["distance"][0], a["distance"][0], delta=.12 * a["distance"][0])          # the seconds before the walk count for nothing,
            self.assertAlmostEqual(b["torque_rms"].max(), a["torque_rms"].max(), delta=.12 * a["torque_rms"].max())       # not for heat either
            self.assertAlmostEqual(b["seconds"][0], 5.0)
            self.assertEqual(b["states"].shape[1], 4 * (250 + c.lead))

    def test_a_push_comes_so_long_after_the_walk_began(self):
        with tempfile.TemporaryDirectory() as t:
            r, c = outside(t, OWN_CLOCK)
            sim = w.Sim(r, 1)
            M = c.run(sim, 1, 3.0, push={50: np.array([[0, 3.0]])}, path=True)
            sim.close()
            self.assertEqual(M["path"].shape[1], 150)
            self.assertLess(abs(M["path"][0, 49, 1]), .1)
            self.assertGreater(M["path"][0, 52, 1] - M["path"][0, 49, 1], .1)

    def test_what_was_not_tested_is_not_praised(self):
        """r6: its wrapper took `turn` and ignored it. The exam printed "turns -0 deg/s" and WALKS."""
        with tempfile.TemporaryDirectory() as t, small():
            r, c = outside(t, OWN_CLOCK)
            res, _ = w.evaluate(r, c, 1, payload=False)
            self.assertIsNone(res["stop"])
            self.assertEqual(res["not_tested"], ["stopping on command", "turning"])
            self.assertEqual(res["own_stop"]["came"], res["own_stop"]["upright"])
            self.assertNotIn("told to stop", " ".join(res["problems"]))
            self.assertIn("not tested", dict(w.exam_rows(res))["Stop, go"])
            falls = w.judge(r, {**res, "own_stop": dict(at=12.0, worlds=40, came=40, upright=11)})
            self.assertIn("29 of the 40", " ".join(falls["problems"]))
            r, c = outside(t, "def act(t, qpos, qvel, forward=1, turn=0):\n    return angles(t if forward else 0)\n")
            res, _ = w.evaluate(r, c, 1, payload=False)
            self.assertEqual(res["not_tested"], [])
            self.assertIn("does not turn", " ".join(res["problems"]))

    def test_a_wrapper_that_swallows_everything_is_asked(self):
        """r8: act(*a, **k) hid that there was no `forward`; it took three tries to find out."""
        with tempfile.TemporaryDirectory() as t:
            inner = "def inner(t, qpos=None, qvel=None, forward=1):\n    return angles(t if forward else 0)\n"
            self.assertEqual(outside(t, inner + "def act(*a, **k):\n    return inner(*a, **k)\n")[1].takes, {"forward"})
            self.assertEqual(outside(t, "def act(*a, **k):\n    return angles(a[0])\n")[1].takes, set())


class Battery(unittest.TestCase):
    """r1: 45 of 100 worlds at full volts, 6 with its four AA cells. Volts were what the independent judge marked down most."""

    def test_the_walk_pulls_its_own_volts_down(self):
        r = w.load_robot("dog8", servo_name="MG90S")
        few, fed = w.feeding(r, "4 AA NiMH", 1.0)
        much, less = w.feeding(r, "4 AA NiMH", 3.5)
        self.assertLess(much["volts"][0], few["volts"][0])
        self.assertLess(much["strength"][0], few["strength"][0])
        self.assertEqual((fed.shape, less.max() <= 1), ((2, r.nu), True))
        good, _ = w.feeding(r, "2S LiPo 2200 mAh, 5 V 10 A BEC", 3.5)
        self.assertGreater(good["strength"][0], .8)
        self.assertEqual(set(few) & {"text", "volts", "amps", "strength", "says"}, {"text", "volts", "amps", "strength", "says"})
        self.assertRegex(much["says"], r"[\d.]+ to [\d.]+ V at 3\.5 A")
        self.assertIn("when full is over the 6 V limit", " ".join(w.feeding(r, "5 AA NiMH", 1.0)[0]["warn"]))              # a little above its limit

    def test_no_alarm_that_rests_on_the_upper_end_of_a_guess(self):
        """Plain r8, the best robot of the round: 18 MG996R may ask for 9.4 A or for 7.6, nobody knows, and its regulator gives about 8.5."""
        r = w.load_robot("hexapod", servo_name="MG996R")
        x, _ = w.feeding(r, "2S LiPo 5000 mAh 30C, 6 V 10 A BEC", 9.4)
        self.assertEqual((x["warn"], x["fails"], x["gives_up"]), ([], [], False))
        self.assertIn("Perhaps they ask for 9.4 A", " ".join(x["unsure"]))
        x, _ = w.feeding(r, "2S LiPo 5000 mAh 30C, 6 V 3 A BEC", 9.4)
        self.assertTrue(x["gives_up"])
        self.assertIn("switches off", x["fails"][0])
        r = w.load_robot("dog8", servo_name=w.servo_from_text("ST3215-HS 20 kg cm, 11.1 rad/s, 69 g, 12 V, 2.7 A"))      # a full 3S pack gives 12.6 V, and nobody said what this servo may get
        self.assertEqual([w.feeding(r, "3S LiPo 2200 mAh", 3.0)[0][k] for k in ("warn", "fails")], [[], []])
        self.assertIn("Too many volts", w.feeding(r, "6S LiPo 2200 mAh", 3.0)[0]["fails"][0])

    def test_all_servos_of_a_world_hang_on_the_same_battery(self):
        r = w.load_robot("dog8", servo_name="MG90S")
        plain = [m.actuator_forcerange[:, 1] / r.stall for m in w.worlds(r, 30, np.random.default_rng(5))]
        rng, again = np.random.default_rng(5), []
        for _ in range(30):                                             # without a battery: the very same worlds as in version 0.1
            rng.uniform(.5, 1.2), rng.uniform(.8, 1.2, r.model.nbody)
            again.append(rng.uniform(.7, 1.0, r.nu))
        np.testing.assert_allclose(plain, again)
        r.fed = np.array([[.5] * r.nu, [.6] * r.nu])
        S = np.array([m.actuator_forcerange[:, 1] / r.stall for m in w.worlds(r, 200, np.random.default_rng(5))])
        self.assertGreaterEqual(S.min(), .77 * .5 - 1e-9)
        self.assertLessEqual(S.max(), .6 + 1e-9)
        full = np.array([m.actuator_forcerange[:, 1] / r.stall for m in w.worlds(r, 20, np.random.default_rng(5), fed=False)])
        self.assertGreater(full.min(), .69)

    def test_the_exam_says_which_volts_it_counted_with(self):
        with tempfile.TemporaryDirectory() as t, small():
            xml, py = files(t, OWN_CLOCK)
            res = {}
            for power in (None, "4 AA alkaline"):
                code, out, err = run("exam", xml, py, "--servo", "MG996R", "--threads", "1", "-o", f"{t}/x.json", *(["--power", power] if power else []))
                self.assertIn(code, (0, 1), err)
                res[power] = json.loads(Path(t, "x.json").read_text())
                line = out.splitlines()[1]
                self.assertIn("name the battery with --power" if not power else " A on average", line)
            self.assertIsNone(res[None]["supply"])
            self.assertLess(res["4 AA alkaline"]["supply"]["strength"][0], .8)           # four small cells and eight standard servos
            self.assertLessEqual(res["4 AA alkaline"]["disturbed"]["walked"], res[None]["disturbed"]["walked"])
            code, _, err = run("exam", xml, py, "--servo", "MG996R", "--power", "a good one")
            self.assertEqual(code, 2)
            self.assertIn("cannot read the supply", err)
            self.assertIn("--power needs to know the servos", run("exam", xml, py, "--keep-servo", "--power", "4 AA")[2])

    def test_walk_practises_with_the_battery(self):
        seen = []

        def spy(robot, *a, **k):
            seen.append((robot.supply, robot.fed))
            raise w.Problem("enough")
        with unittest.mock.patch.object(w, "practise", spy), tempfile.TemporaryDirectory() as t:
            run("walk", "dog8", "--servo", "MG996R", "--power", "4 AA NiMH", "-o", t)
            run("walk", "dog8", "--servo", "MG996R", "-o", t)
            Path(t, "q.xml").write_text(box_dog())
            run("walk", f"{t}/q.xml", "--servo", "MG90S", "--power", "4 AA NiMH", "-o", t)                 # a file of somebody else too
        self.assertEqual(seen[0][0], "4 AA NiMH")
        self.assertLess(seen[0][1][0].max(), 1)
        self.assertEqual(seen[1], (None, None))
        self.assertLess(seen[2][1][0].max(), 1)


class Servos(unittest.TestCase):
    def test_a_servo_with_another_name_is_not_taken_for_the_known_one(self):
        """r2: the ST3215-HS is twice as fast as the ST3215. With the stand-in 40 of 40 stayed up, with the true speed 8 of 40 fell."""
        code, out, _ = run("servo", "ST3215-HS")
        self.assertEqual(code, 0)
        self.assertIn("ST3215-HS is not in the table", out.splitlines()[0])
        with self.assertRaisesRegex(w.Problem, "Give the numbers of yours"):
            w.servo_from_text("ST3215-HS")
        for text, name in (("ST3215", "STS3215-12V"), ("MG996R 55g", "MG996R"), ("MG90S-180", "MG90S"), ("TowerPro MG90S micro servo, metal gear, 180 degrees", "MG90S"), ("STS3215-7.4V", "STS3215")):
            self.assertEqual(w.servo_from_text(text), name)
        for name, s in w.SERVOS.items():
            for x in (name, *s["also"]):
                self.assertIsNone(w.another(x), x)

    def test_the_numbers_of_a_data_sheet_are_enough(self):
        s = w.servo(w.servo_from_text("20 kg cm, 11.1 rad/s, 68 g"))
        self.assertAlmostEqual(s["torque"], 1.961, places=3)
        self.assertEqual((s["speed"], s["mass"]), (11.1, .068))
        self.assertIn("volts", s["guessed"])
        s = w.servo(w.servo_from_text("Waveshare ST3215-HS 20kg.cm, 106 rpm, 69 g, 12 V, 2.7 A"))
        self.assertAlmostEqual(s["speed"], 11.1, delta=.01)
        self.assertEqual((s["volts"], s["amps"], s["mass"], s["bus"]), (12, 2.7, .069, "feetech"))
        self.assertNotIn("guessed", s)
        s = w.servo_from_text("ST3215-HS, 6-12.6 V, 20 kg.cm, 106 rpm")
        self.assertEqual((s["name"], s["volts_max"]), ("ST3215-HS", 12.6))
        self.assertAlmostEqual(w.servo(w.servo_from_text("1,96 Nm 0.094 s/60 68g"))["speed"], 11.14, delta=.01)
        with self.assertRaisesRegex(w.Problem, "hard to believe"):
            w.servo_from_text("20 kg cm, 900 rad/s")
        r = w.load_robot("dog8", servo_name=w.servo_from_text("20 kg cm, 11.1 rad/s, 68 g"))
        with self.assertRaisesRegex(w.Problem, "volts"):
            w.feeding(r, "3S LiPo", 3.0)

    def test_the_exam_takes_what_limits_takes(self):
        with tempfile.TemporaryDirectory() as t:
            xml, py = files(t, OWN_CLOCK)
            with unittest.mock.patch.object(w, "evaluate", side_effect=w.Problem("enough")) as e:
                run("exam", xml, py, "--servo", "MG996R 600 g at 10 cm")
                self.assertAlmostEqual(e.call_args[0][0].stall[0], .5886, places=3)

    def test_one_servo_per_joint_with_a_gear(self):
        """r7 had knees geared 2:1, plain r6 two kinds of servo: neither could be examined."""
        with tempfile.TemporaryDirectory() as t:
            xml = Path(t, "q.xml")
            xml.write_text(box_dog(mass='mass=".08"'))
            f = Path(t, "s.json")
            use = lambda d: (f.write_text(json.dumps(d)), w.load_robot(str(xml), servo_name=w.each_servo(f)))[1]
            r = use({"FL_hip": "MG90S", "*_hip": "MG996R", "*_knee": {"name": "MG996R", "ratio": 2, "efficiency": .85}})
            by = dict(zip(r.names, zip(r.stall, r.speed)))
            self.assertAlmostEqual(by["FL_hip"][0], .118)
            self.assertAlmostEqual(by["RR_hip"][0], .96)
            self.assertAlmostEqual(by["RR_knee"][0], .96 * 2 * .85)
            self.assertAlmostEqual(by["RR_knee"][1], 3.5)
            self.assertAlmostEqual(w.stall_amps(r.servos["RR_knee"])[0], 2.0)                    # a gear changes nothing for the battery
            d = {n: w.moves(s) for n, s in r.servos.items()}
            self.assertAlmostEqual(use({"*": {"torque": 1.0, "speed": 5, "mass": .02}}).stall[0], 1.0)
            self.assertEqual(w.servo_list(r), "1x MG90S, 4x MG996R 2:1, 3x MG996R")
            self.assertEqual(len(d), 8)
            supply, fed = w.feeding(r, "3S LiPo 2200 mAh, 6 V 15 A buck", 4.0)
            self.assertEqual(fed.shape, (2, 8))
            self.assertGreater(supply["strength"][0], .8)
            for d, says in (({"FL_hip": "MG90S"}, "names no servo for the joint"), ({"*": "MG90S", "tail": "MG90S"}, "no such joint"), ({"*": {"name": "MG90S", "ratio": 0}}, "ratio 0"), ({"*": "MG90X-7"}, "unknown servo")):
                with self.assertRaisesRegex(w.Problem, says):
                    use(d)
            self.assertIn("every link can have its own", run("exam", "dog8", "x.py", "--servos", str(f))[2])


class WalkServos(unittest.TestCase):
    def test_walk_takes_one_servo_per_joint(self):
        """Plain r6 mixed two kinds, skill r7 put a gear on every knee. The whole folder has to know, and `race` reads it again."""
        with tempfile.TemporaryDirectory() as t, small():
            Path(t, "boxdog").mkdir()
            xml, js, left = Path(t, "boxdog/robot.xml"), Path(t, "servos.json"), Path(t, "o")
            xml.write_text(box_dog())
            js.write_text(json.dumps({"*_hip": "MG90S", "*_knee": {"name": "SG90", "ratio": 1.4}}))
            code, out, err = run("walk", str(xml), "--servos", str(js), "--power", "5 V 6 A adapter", "--walks", "300", "--once", "--no-steer", "--no-video", "--threads", "1", "-o", str(left))
            self.assertIn(code, (0, 1), err)
            self.assertIn("boxdog: 8 servos", out)
            self.assertRegex(out, r"Battery: [\d.]+ to [\d.]+ V")
            res = json.loads((left / "result.json").read_text())
            self.assertIn("4x MG90S", res["servos"])
            self.assertIn("4x SG90", res["servos"])
            self.assertEqual(res["supply"]["text"], "5 V 6 A adapter")
            self.assertNotIn("_fall", res)
            self.assertIn("You named the supply", (left / "report.md").read_text())
            self.assertIn("as you named it", (left / "parts.md").read_text())
            self.assertTrue((left / "arduino/boxdog/boxdog.ino").is_file(), out)
            code, out, err = run("exam", str(xml), str(left / "controller.py"), "--servos", str(js), "--threads", "1", "--json")
            self.assertEqual(json.loads(out)["servos"], res["servos"], err)
            xml.unlink()                                                              # the folder needs nothing outside of it, and names no place on this computer
            code, out, err = run("race", str(left), str(left), "-o", f"{t}/race.html")
            self.assertEqual(code, 0, err)
            self.assertIn("boxdog", out)
            self.assertEqual(json.loads(str(np.load(left / "states.npz")["source"])), "robot.xml")
            for f in left.rglob("*"):
                self.assertFalse(f.is_file() and str(t).encode() in f.read_bytes(), f)


class Weights(unittest.TestCase):
    """A URDF without weights: MuJoCo makes them up from the shapes, and 81 worlds became 2."""

    def test_no_weight_no_exam(self):
        with tempfile.TemporaryDirectory() as t:
            path = Path(base.urdf(t))
            text = path.read_text()
            self.assertEqual(w.unweighed(path), [])
            path.write_text(re.sub(r'(<link name="a2">)<inertial>.*?</inertial>', r"\1", text))
            Path(t, "act.py").write_text("def act(t): return [0] * 8")
            for cmd in (("exam", str(path), f"{t}/act.py"), ("walk", str(path), "-o", f"{t}/o")):
                code, _, err = run(*cmd, "--servo", "SG90")
                self.assertEqual(code, 2)
                self.assertIn("1 moving part has no weight: a2", err)
                self.assertIn("<mass value=", err)
            self.assertIn("no weight", run("check", str(path), "--servo", "SG90", "-o", f"{t}/c.png")[1])
            xml = Path(t, "q.xml")
            for mass, trunk, none in (('mass=".02"', 'mass=".5"', 0), ("", 'mass=".5"', 0), ('mass=".02"', "", 1), ('density="600"', "", 0)):
                xml.write_text(box_dog(mass=mass, trunk=trunk))
                if not mass:                                      # the foot has one, the thigh has none
                    self.assertEqual(w.unweighed(xml), [f"{n}_thigh" for n in ("FL", "FR", "RL", "RR")])
                else:
                    self.assertEqual(len(w.unweighed(xml)), none)

    def test_a_robot_lighter_than_its_servos_is_stopped(self):
        with tempfile.TemporaryDirectory() as t:
            xml = Path(t, "q.xml")
            xml.write_text(box_dog(trunk='mass=".05"'))
            Path(t, "act.py").write_text("def act(t): return [0] * 8")
            code, out, err = run("exam", str(xml), f"{t}/act.py", "--servo", "MG996R")
            self.assertEqual((code, out), (2, ""))
            self.assertIn("8 servos alone weigh 0.44 kg", err)

    def test_shapes_that_are_not_there_say_what_to_do(self):
        with tempfile.TemporaryDirectory() as t:
            path = Path(base.urdf(t))
            path.write_text(path.read_text().replace('<box size=".2 .1 .05"/>', '<mesh filename="package://my_dog/meshes/trunk.stl"/>'))
            Path(t, "act.py").write_text("def act(t): return [0] * 8")
            code, _, err = run("exam", str(path), f"{t}/act.py", "--servo", "SG90")
            self.assertEqual(code, 2)
            self.assertIn("package://my_dog/", err)
            self.assertIn("trunk.stl. Copy it into the folder of this file", err)               # until 0.2 it asked for a change of the paths too: they do not matter any more

    def test_the_limits_of_a_urdf_are_limits(self):
        with tempfile.TemporaryDirectory() as t:
            says = w.replaced(w.Robot(base.urdf(t), "flat", "MG996R", foreign=True))[0]
            self.assertIn("(the file: 1.5 N*m)", says)
            self.assertIn("(the file: 5 rad/s)", says)
            self.assertNotIn("no limit", says)


class OwnContacts(unittest.TestCase):
    def test_boxes_that_may_only_touch_the_floor_do_not_rub(self):
        """r8: "6 of 18 servos will overheat, 49%" on the best robot of all, because rough boxes of two legs were made to push each other. Its author lets them touch the floor only."""
        with tempfile.TemporaryDirectory() as t:
            xml = Path(t, "q.xml")
            xml.write_text(box_dog(rub=True, mass='mass=".04"'))
            bits = lambda r: {tuple(sorted((r.model.geom_contype[a] & r.model.geom_conaffinity[b] | r.model.geom_contype[b] & r.model.geom_conaffinity[a],))) for a in r.solid for b in r.solid if a != b}
            r = w.Robot(str(xml), "flat", "MG90S", foreign=True)
            self.assertEqual(bits(r), {(0,)})
            floor = [g for g in range(r.model.ngeom) if r.model.geom(g).name.startswith("ground")][0]
            self.assertTrue(all(r.model.geom_contype[g] & r.model.geom_conaffinity[floor] for g in r.solid))
            self.assertEqual(r.overlaps, [])
            xml.write_text(box_dog(rub=True, mass='mass=".04"').replace('conaffinity="2"', 'conaffinity="3"'))        # and who wants them to touch gets it
            self.assertIn((2,), bits(w.Robot(str(xml), "flat", "MG90S", foreign=True)))

    def test_legs_inside_each_other_are_named(self):
        """Plain r8 searched for 3.6 minutes on a body whose legs were 23 mm inside each other. The exam complained about heat and said nothing about the legs."""
        with tempfile.TemporaryDirectory() as t:
            xml = Path(t, "q.xml")
            xml.write_text(box_dog(into=.006))
            r = w.Robot(str(xml), "flat", "MG90S", foreign=True)
            found = w.drawn_into(r, [r.home])
            self.assertEqual({p for p in found[0]["parts"]}, {"FL_shin", "RL_shin"})
            self.assertAlmostEqual(found[0]["depth"], .006, delta=.0005)
            self.assertIn("6 mm inside each other as it stands", w.drawn_into_says(found))
            code, out, _ = run("check", str(xml), "--servo", "MG90S", "-o", f"{t}/c.png")
            self.assertIn("mm inside each other", out)
            xml.write_text(box_dog(into=.002))                                        # less than 3 mm: a drawing is not that exact
            r = w.Robot(str(xml), "flat", "MG90S", foreign=True)
            self.assertEqual(w.drawn_into(r, [r.home]), [])
            q = r.home.copy()                                                       # apart as it stands, but not while it walks
            q[r.qadr[r.names.index("FL_hip")]] += .3
            found = w.drawn_into(r, [r.home, q])
            self.assertFalse(found[0]["standing"])
            self.assertIn("while it walks", w.drawn_into_says(found))

    def test_the_built_in_robots_have_their_legs_apart(self):
        for name in base.BUILT_IN:
            r = w.load_robot(name)
            self.assertEqual(w.drawn_into(r, [r.home]), [], name)


class Linkage(unittest.TestCase):
    """Plain r5: 4 motors, and 4 pins that follow through `<equality><joint/>`. `walk` gave it 8 servos and trained a robot that nobody had drawn."""

    @staticmethod
    def parallel():
        """The dog of boxes, in every leg a rod beside the thigh that goes with the hip, and a foot that a second rod keeps level."""
        xml, ties = box_dog(), ""
        for n, (x, y) in {"FL": (.05, .06), "FR": (.05, -.06), "RL": (-.05, .06), "RR": (-.05, -.06)}.items():
            xml = xml.replace(f'<body name="{n}_thigh"', f'<body name="{n}_rod" pos="{x - .012} {y} 0"><joint name="{n}_pin" axis="0 1 0" range="-70 70"/><geom type="box" pos="0 0 -.03" size=".012 .003 .03" mass=".002" contype="0" conaffinity="0"/></body>'
                              f'<body name="{n}_thigh"')
            ties += f'<joint joint1="{n}_pin" joint2="{n}_hip" polycoef="0 1 0 0 0"/><joint joint1="{n}_flat" joint2="{n}_knee" polycoef="0 -1 0 0 0"/>'
            old = '<geom type="sphere" pos="0 0 -.05" size=".008" mass=".002" contype="1" conaffinity="2"/>'
            a = xml.index(old, xml.index(f'name="{n}_shin"'))
            xml = xml[:a] + f'<body name="{n}_foot" pos="0 0 -.05"><joint name="{n}_flat" axis="0 1 0" range="-70 70"/><geom type="box" pos=".01 0 -.004" size=".02 .008 .004" mass=".002" contype="1" conaffinity="2"/></body>' + xml[a + len(old):]
        return xml.replace("<actuator>", f"<equality>{ties}</equality><actuator>")

    def test_only_a_motor_makes_a_servo(self):
        with tempfile.TemporaryDirectory() as t:
            xml = Path(t, "q.xml")
            xml.write_text(self.parallel())
            for foreign in (False, True):
                r = w.Robot(str(xml), "flat", "MG90S", foreign=foreign)
                self.assertEqual(r.names, [f"{n}_{j}" for n in ("FL", "FR", "RL", "RR") for j in ("hip", "knee")])
                self.assertIn("8 joints have no motor and get no servo: FL_pin follows FL_hip", r.notes[0])
                self.assertEqual(len(r.feet), 4)
                self.assertEqual(w.drawn_into(r, [r.home]), [])                       # rod and thigh overlap as drawn, and they are one leg
            urdf = Path(t, "m.urdf")                                                  # no motors in the file: every hinge is a servo, except those that mimic
            link = lambda n: f'<link name="{n}"><inertial><mass value=".05"/><inertia ixx="1e-4" iyy="1e-4" izz="1e-4" ixy="0" ixz="0" iyz="0"/></inertial><collision><origin xyz="0 0 -.02"/><geometry><box size=".01 .01 .04"/></geometry></collision></link>'
            hinge = lambda n, a, b, more="": f'<joint name="{n}" type="revolute"><parent link="{a}"/><child link="{b}"/><origin xyz="0 0 -.04"/><axis xyz="0 1 0"/><limit lower="-1" upper="1" effort="1" velocity="5"/>{more}</joint>'
            mimic = '<mimic joint="one" multiplier="-1"/>'
            urdf.write_text(f'<robot name="m">{link("a")}{link("b")}{link("c")}{hinge("one", "a", "b")}{hinge("two", "b", "c", mimic)}</robot>')
            self.assertEqual(w.Robot(str(urdf), "flat", "MG90S").names, ["one"])

    def test_what_follows_follows_everywhere(self):
        """The simulation pulls the rods along by itself; sums without it have to do the same."""
        with tempfile.TemporaryDirectory() as t:
            xml = Path(t, "q.xml")
            xml.write_text(self.parallel())
            r = w.Robot(str(xml), "flat", "MG90S")
            m, d = r.model, base.mujoco.MjData(r.model)

            def pose(angles):
                q = r.home.copy()
                q[r.qadr] = angles
                d.qpos[:] = w.linked(m, q)
                base.mujoco.mj_forward(m, d)
                return d.xpos.copy(), d.xmat.reshape(-1, 3, 3).copy()
            X0, R0 = pose(r.home[r.qadr])
            b, p, _ = r.feet[0]
            v = R0[b].T @ (p - X0[b])
            for i in range(r.nu):                                                     # the Jacobian of a foot against differences
                P = [(lambda X, R: X[b] + R[b] @ v)(*pose(r.home[r.qadr] + e * np.eye(r.nu)[i])) for e in (1e-5, -1e-5)]
                np.testing.assert_allclose((P[0] - P[1]) / 2e-5, r.jac[0][:, i], atol=1e-6)
            built = w.build_view(r)                                                   # the page turns parts by itself: against MuJoCo
            for i, j in enumerate(built["joints"]):
                X, th = np.array(built["pose"])[:, :3], math.radians(j["deg"])
                for x in j["turns"]:
                    q, R = np.zeros(4), np.zeros(9)
                    base.mujoco.mju_axisAngle2Quat(q, np.array(x["axis"], float), th * x["k"])
                    base.mujoco.mju_quat2Mat(R, q)
                    X[x["b"]] = (X[x["b"]] - x["at"]) @ R.reshape(3, 3).T + x["at"]
                Y = pose(w.middles(r) + th * np.eye(r.nu)[i])[0]
                np.testing.assert_allclose(X[1:] - X[r.root], Y[1:] - Y[r.root], atol=1e-4)

    def test_walk_teaches_the_robot_that_was_drawn(self):
        with tempfile.TemporaryDirectory() as t, small():
            xml = Path(t, "q.xml")
            xml.write_text(self.parallel())
            code, out, err = run("walk", str(xml), "--servo", "MG90S", "--walks", "300", "--once", "--no-steer", "--no-video", "--threads", "1", "-o", f"{t}/o")
            self.assertIn(code, (0, 1), err)
            self.assertIn("8 servos", out)
            left = Path(t, "o")
            self.assertIn("<equality>", (left / "robot.xml").read_text())
            st = np.load(left / "states.npz")["states"]
            r = w.Robot(str(xml), "flat", "MG90S")
            a = lambda n: st[:, 1 + r.model.jnt_qposadr[r.model.joint(n).id]]
            for x in (a("FL_flat") + a("FL_knee"), a("FL_pin") - a("FL_hip")):        # rad. A step may push a rod out of place for a moment, as in the author's own file
                self.assertLess(np.median(np.abs(x)), .02)
                self.assertLess(np.abs(x).max(), .2)
            self.assertNotIn("_fall", json.loads((left / "result.json").read_text()))


class Answer(unittest.TestCase):
    def test_the_verdict_comes_first(self):
        """r6 cut the output with sed and never saw the verdict of its last three runs: it stood in line 21."""
        with tempfile.TemporaryDirectory() as t, small():
            xml, py = files(t, OWN_CLOCK)
            left = {}

            def leave_page(folder, robot, states, res, fall=None, live=None, video=True):
                left.update(states=len(states), fall=fall, json=json.dumps(res))
                Path(folder, "robot.html").write_text("x")
                return dict(page=Path(folder, "robot.html"), video=None)
            with unittest.mock.patch.object(w, "leave_page", leave_page, create=True), unittest.mock.patch.object(w.mjrollout, "Rollout", wraps=w.mjrollout.Rollout) as pools:
                code, out, err = run("exam", xml, py, "--servo", "MG996R", "--threads", "1", "-o", f"{t}/left")
            self.assertEqual({c.kwargs["nthread"] for c in pools.call_args_list}, {1})                         # one means one
            first = out.splitlines()[0]
            self.assertRegex(first, r"^(WALKS|WALKS, WITH PROBLEMS|DOES NOT WALK): [\d.]+ m in 10 s.*, \d+ of 16 changed worlds, hottest servo \w+ at \d+%$")
            self.assertIn("Not tested: stopping on command, turning", out.splitlines()[2])
            self.assertIn("robot.html", out)
            res = json.loads(Path(t, "left", "result.json").read_text())
            self.assertEqual(res["headline"], first)
            self.assertNotIn("_fall", res)
            self.assertEqual(left["states"], 2000)
            for k in ("problems", "disturbed", "stand", "bumps", "copies", "spare_kg", "load", "needs", "replaced", "supply", "not_tested", "own_stop"):
                self.assertIn(k, res)
            json.loads(run("exam", xml, py, "--servo", "MG996R", "--threads", "1", "--json")[1])

    def test_a_typical_fall_is_kept(self):
        with tempfile.TemporaryDirectory() as t, small():
            r, c = outside(t, "def act(t):\n    return [x + (1.2 if t > 3 and n.endswith('_L') else 0) for n, x in zip(NAMES, angles(t, 1.0))]\n")
            loose = w.Sim(w.with_play(r, 2, fine=False), 1)
            H = w.hard(c, loose, 8, np.random.default_rng(3))
            fell = np.flatnonzero(H["fell"])
            self.assertGreater(len(fell), 2)
            f = w.typical_fall(r, c, loose, 8, np.random.default_rng(3), H, ~H["fell"])
            loose.close()
            self.assertTrue(f["fell"])
            self.assertIn(f["seconds"], [round(float(x), 2) for x in H["seconds"][fell]])              # the same world falls at the same moment again
            self.assertEqual(f["states"].shape[1], 1 + f["sim_robot"].model.nq + f["sim_robot"].model.nv)
            self.assertAlmostEqual(len(f["states"]) * .005, min(10, f["seconds"] + 1.5), delta=.03)
            k = round(f["seconds"] / .005)                                                              # upright until here; the next step, four states, ends below the limit
            end = f["states"][k:k + 4]
            up = 1 - 2 * (end[:, 1 + r.fq + 4] ** 2 + end[:, 1 + r.fq + 5] ** 2)
            self.assertTrue(((up < .55) | (end[:, 1 + r.fq + 2] + r.lift < .5 * r.height)).any(), (up, end[:, 1 + r.fq + 2], r.height))


class Diaries(unittest.TestCase):
    """What seven fresh agents stumbled over while they built a robot each."""

    def dog(self, folder, name=None):
        """The box dog with the weight of its servos, in a folder of its own."""
        text = box_dog(mass='mass=".03"')
        Path(folder, "robot.xml").write_text(text.replace("<mujoco>", f'<mujoco model="{name}">') if name else text, encoding="utf-8")
        return str(Path(folder, "robot.xml"))

    def test_check_takes_the_battery_and_a_folder(self):
        """`check --power` was refused although it stands beside `walk --power`; `check -o FOLDER` ended in a traceback."""
        with tempfile.TemporaryDirectory() as t:
            xml = self.dog(t, "box-dog")
            for out, png in ((f"{t}/a/folder", "a/folder/box-dog-check.png"), (f"{t}/v0.2", "v0.2/box-dog-check.png"), (f"{t}/pic.png", "pic.png")):
                code, said, err = run("check", xml, "--servo", "MG90S", "--power", "4 AA NiMH", "-o", out)
                self.assertEqual(code, 0, err)
                self.assertEqual(Path(t, png).is_file(), not w.NO_GRAPHICS, said)          # the Windows computers of GitHub cannot draw
                self.assertRegex(said, r"Battery, before the first step: [\d.]+ to [\d.]+ V")
            code, _, err = run("check", xml, "--servo", "MG90S", "--power", "something")
            self.assertEqual(code, 2)
            self.assertIn("cannot read the supply", err)

    def test_a_computer_that_cannot_draw_still_gets_an_answer(self):
        """A server or container with Linux often has no graphics library: `check`, the first command of all, ended in a traceback. A second try in the same process made MuJoCo abort it."""
        with tempfile.TemporaryDirectory() as t, unittest.mock.patch.object(w, "NO_GRAPHICS", []), unittest.mock.patch.object(w.mujoco, "Renderer", side_effect=ImportError("PyOpenGL found no EGL library. Install one.")) as asked:
            xml = self.dog(t, "box-dog")
            for _ in range(2):
                code, said, err = run("check", xml, "--servo", "MG90S", "-o", f"{t}/new")
                self.assertEqual(code, 0, err)
                self.assertIn("8 joints", said)
                self.assertIn("No picture: this computer cannot draw", said)
                self.assertIn("(PyOpenGL found no EGL library)", said)
                self.assertNotIn("Now LOOK", said)
            self.assertEqual(asked.call_count, 1)
            self.assertEqual(list(Path(t, "new").iterdir()), [])
            with self.assertRaises(w.NoGraphics):
                w.write_video(w.load_robot("dog"), np.zeros((4, 99)), f"{t}/film")

    def test_the_note_about_servo_weights_comes_only_when_they_are_missing(self):
        """It came at every run, also when the file had them: noise that hides the runs where it matters."""
        with tempfile.TemporaryDirectory() as t:
            r = w.load_robot(self.dog(t), servo_name="MG90S")
            self.assertEqual(r.notes, [])
            f = Path(t, "light.xml")                                          # printed legs of 4 g, two servos of 13 g
            f.write_text(box_dog(mass='mass=".001"'), encoding="utf-8")
            self.assertIn("leave out the weight of the servos: everything on FL_thigh weighs 4 g, but 1 of its 2 servos alone weigh 13 g", " ".join(w.load_robot(str(f), servo_name="MG90S").notes))
            f.write_text(box_dog(mass='mass=".006"', trunk='mass=".06"'), encoding="utf-8")
            self.assertIn("Are frame, battery and boards in it?", " ".join(w.load_robot(str(f), servo_name="MG90S").notes))

    def test_a_robot_is_called_as_it_calls_itself(self):
        """Title, film and sketch said "Skill 1 r3", the name of the folder, though the file says model="stickwalker"."""
        with tempfile.TemporaryDirectory() as t:
            d = Path(t, "r3")
            d.mkdir()
            for model, name in (("stick walker", "stick-walker"), (None, "r3"), ("robot", "r3"), ("MuJoCo Model", "r3")):
                r = w.load_robot(self.dog(d, model), servo_name="MG90S")
                w.call_it(r, r.source)
                self.assertEqual(r.name, name, model)

    def test_the_page_can_be_made_again_with_drive_it(self):
        """A wrong colour cost one agent 14 minutes of learning, or "Drive it"."""
        kept = {}
        r, g = base.dog()
        with tempfile.TemporaryDirectory() as t, small(), unittest.mock.patch.object(w, "leave_page", lambda folder, *a, **k: kept.update(k) or dict(page=Path(folder, "robot.html"), video=None)):
            w.export_xml(r, Path(t, "robot.xml"))
            Path(t, "gait.json").write_text(json.dumps(dict(g, drive=base.drive_for(r, back=.35))), encoding="utf-8")
            Path(t, "controller.py").write_text(w.controller(r, g), encoding="utf-8")
            run("exam", f"{t}/robot.xml", f"{t}/gait.json", "--servo", "MG996R", "--threads", "2", "-o", f"{t}/again")
            self.assertEqual((kept["live"]["gait"]["drive"]["back"], kept["live"]["names"]), (.35, r.names))
            self.assertAlmostEqual(kept["live"]["mass"], r.mass, places=3)
            run("exam", f"{t}/robot.xml", f"{t}/controller.py", "--servo", "MG996R", "--threads", "2", "-o", f"{t}/other")
            self.assertIsNone(kept["live"])                                   # the page knows only gaits of this tool

    def test_nobody_is_told_to_search_who_brought_the_controller(self):
        r = w.load_robot("dog")
        for more in ({}, dict(not_tested=[])):
            for part in (dict(fell=True), dict(calm=30, walked=20), dict(calm=100, walked=80)):
                res = dict(fell=False, speed=.2, distance_10s=2.0, drift=0, length=.3, trunk_drags=0, slip=0, load={"a": .2}, fine_physics=dict(fell=False, distance=2.0), disturbed=dict(worlds=100, walked=100, calm=100, fell=0, median_distance=1.9),
                           stand=dict(held_no_grip=1, held_grip=1, held_no_grip_weak=1, held_grip_weak=1, rise=None, load={"a": .1}), **more)
                res = {**res, "fell": part.get("fell", False), "disturbed": {**res["disturbed"], **{k: v for k, v in part.items() if k != "fell"}}}
                said = " ".join(w.judge(r, res)["problems"])
                self.assertEqual("search longer" in said, not more, said)
                self.assertEqual("slow" in said, bool(more), said)

    def test_the_long_steering_says_that_it_is_alive(self):
        """4.5 minutes without a line of output."""
        r, g = base.dog()
        said, clock = [], iter(range(0, 10 ** 6, 20))
        with unittest.mock.patch.object(w, "STEER", dict(w.STEER, back=4, turn=4, worlds=2, seconds=1.0)), unittest.mock.patch.object(w.time, "time", lambda: next(clock)):
            w.learn_steering(r, g, threads=2, log=said.append)
        self.assertIn("now it learns to go back, turn and step sideways", said[0])
        self.assertTrue(any(re.search(r"steering: going back, round \d of 4", x) for x in said), said)
        self.assertTrue(any("steering: turning and stepping sideways, round" in x for x in said), said)


if __name__ == "__main__":
    unittest.main()
