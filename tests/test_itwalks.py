"""Run: python -m unittest discover -s tests     (about a minute; needs mujoco, numpy, pillow)"""
import contextlib
import importlib.util
import io
import json
import math
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import mujoco
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "skills/itwalks/scripts"))
import itwalks as w  # noqa: E402

BUILT_IN = sorted(p.stem for p in (ROOT / "skills/itwalks/robots").glob("*.json"))
QUIET = lambda s: None
_dog = {}


def dog():
    """One short real search, shared by the tests that need a gait."""
    if not _dog:
        r = w.load_robot("dog")
        _dog.update(robot=r, gait=w.train(r, 2500, feedback=False, threads=4, log=QUIET))
    return _dog["robot"], _dog["gait"]


def gait_for(r, **k):
    rng = np.random.default_rng(1)
    g = {n: rng.uniform(-.2, .2, r.nu).tolist() for n in ("off", "sin", "cos", "sin2", "cos2")}
    return dict(g, fb=rng.uniform(-.3, .3, (r.nu, 6)).tolist(), freq=1.3, **k)


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = w.main(list(args))
    return code, out.getvalue(), err.getvalue()


class Bodies(unittest.TestCase):
    def test_every_built_in_robot_is_sound(self):
        for n in BUILT_IN:
            with self.subTest(n):
                r = w.load_robot(n)
                self.assertTrue(r.symmetric)
                self.assertGreaterEqual(len(r.feet), 2)
                self.assertAlmostEqual(min(w.lowest(r.model, self.at_home(r), g) for g in r.solid), .001, places=3)

    @staticmethod
    def at_home(r):
        d = mujoco.MjData(r.model)
        d.qpos[:] = r.home
        mujoco.mj_forward(r.model, d)
        return d

    def test_ranges_are_degrees_in_and_radians_inside(self):
        # MuJoCo reads joint ranges as degrees unless told otherwise; joints once moved less than a degree
        r = w.load_robot("dog")
        i = r.names.index("fore1_L")
        np.testing.assert_allclose(r.range[i], np.radians([-60, 60]), atol=1e-6)

    def test_mirror_gives_mirrored_motion(self):
        r = w.load_robot("dog")
        d = self.at_home(r)
        for n in ("fore0", "fore1", "hind2"):
            for side in "LR":
                d.qpos[r.model.joint(f"{n}_{side}").qposadr[0]] += .3
        mujoco.mj_forward(r.model, d)
        for n in ("fore2", "hind2"):
            L, R = d.body(n + "_L").xpos, d.body(n + "_R").xpos
            np.testing.assert_allclose(L * [1, -1, 1], R, atol=1e-9)

    def test_servo_reaches_no_load_speed_and_stall_torque(self):
        s = w.SERVOS["MG996R"]
        r = w.load_robot("dog")
        i = r.names.index("fore0_L")
        self.assertAlmostEqual(r.stall[i], s["torque"])
        self.assertAlmostEqual(r.model.dof_damping[r.dadr[i]] * s["speed"], s["torque"], places=6)

    def test_servo_weight_is_counted(self):
        a, b = w.load_robot("dog", servo_name="SG90").mass, w.load_robot("dog", servo_name="MG996R").mass
        self.assertAlmostEqual(b - a, 12 * (.055 - .009), places=6)

    def test_travel_left_turns_the_crab(self):
        r = w.load_robot("crab")
        np.testing.assert_allclose(r.R0 @ [0, 1, 0], [1, 0, 0], atol=1e-9)      # its left is the way it goes

    def test_straight_legs_are_bent(self):
        self.assertTrue(w.load_robot("biped").bent)
        self.assertFalse(w.load_robot("dog").bent)

    def test_mistakes_get_a_plain_message(self):
        good = json.loads((ROOT / "skills/itwalks/robots/dog.json").read_text())
        for change, word in (({"servo": "SG9000"}, "unknown servo"), ({"wheels": 4}, "unknown key"),
                             ({"travel": "up"}, "travel"), ({"limbs": []}, "limbs")):
            with self.subTest(word), self.assertRaisesRegex(w.Problem, word):
                w.Robot({**good, **change})
        bad = json.loads(json.dumps(good))
        bad["limbs"][0]["links"][1]["range"] = [10, 60]
        with self.assertRaisesRegex(w.Problem, "must include 0"):
            w.Robot(bad)
        bad = json.loads(json.dumps(good))
        bad["limbs"][1]["on"] = "tail7"
        with self.assertRaisesRegex(w.Problem, "not an earlier link"):
            w.Robot(bad)

    def test_unknown_file_and_bad_json(self):
        code, _, err = run("check", "nope.json")
        self.assertEqual(code, 2)
        self.assertIn("Built-in robots", err)
        with tempfile.TemporaryDirectory() as t:
            p = Path(t, "x.json")
            p.write_text("{")
            self.assertEqual(run("check", str(p))[0], 2)

    def test_urdf_gets_servos_or_says_what_is_missing(self):
        leg = lambda n, x, y: f'''
          <link name="{n}"><inertial><mass value=".1"/><inertia ixx="1e-4" iyy="1e-4" izz="1e-4" ixy="0" ixz="0" iyz="0"/></inertial>
            <collision><origin xyz="0 0 -.05"/><geometry><sphere radius=".02"/></geometry></collision></link>
          <joint name="j{n}" type="revolute"><parent link="base"/><child link="{n}"/><origin xyz="{x} {y} 0"/><axis xyz="0 1 0"/>
            <limit lower="-1" upper="1" effort="{{e}}" velocity="6"/></joint>'''
        body = '<robot name="t"><link name="base"><inertial><mass value="1"/><inertia ixx=".01" iyy=".01" izz=".01" ixy="0" ixz="0" iyz="0"/></inertial><collision><geometry><box size=".2 .1 .05"/></geometry></collision></link>'
        text = body + "".join(leg(n, x, y) for n, x, y in (("a", .1, .06), ("b", .1, -.06), ("c", -.1, .06), ("d", -.1, -.06))) + "</robot>"
        with tempfile.TemporaryDirectory() as t:
            p = Path(t, "t.urdf")
            p.write_text(text.replace("{e}", "2"))
            r = w.load_robot(str(p), servo_name="STS3215")
            self.assertEqual((r.nu, len(r.feet), r.symmetric), (4, 4, True))
            self.assertAlmostEqual(r.stall[0], w.SERVOS["STS3215"]["torque"])
            self.assertAlmostEqual(r.mass, 1.4, places=6)
            self.assertAlmostEqual(w.load_robot(str(p)).stall[0], 2.0)           # the file's own limit


class Ground(unittest.TestCase):
    def test_height_matches_the_simulated_ground(self):
        for t in ("slope:10", "stairs:0.02", "rough:0.015"):
            with self.subTest(t):
                r = w.load_robot("dog", t)
                m, d = r.model, mujoco.MjData(r.model)
                mujoco.mj_forward(m, d)
                for x, y in ((-.5, 0), (.93, .1), (1.7, -.3), (2.53, .22)):
                    hit = mujoco.mj_ray(m, d, np.array([x, y, 5.]), np.array([0, 0, -1.]), None, 1, r.root, np.zeros(1, np.int32))
                    self.assertAlmostEqual(5 - hit, float(r.ground(np.array([x]), np.array([y]))[0]), places=3)

    def test_unknown_terrain(self):
        with self.assertRaises(w.Problem):
            w.load_robot("dog", "lava")


class Walking(unittest.TestCase):
    def test_a_dog_learns_in_seconds(self):
        r, g = dog()
        res, _ = w.evaluate(r, g, threads=4, worlds_n=20)
        self.assertGreater(res["distance_10s"], .4)
        self.assertFalse(res["fell"])
        self.assertGreaterEqual(res["disturbed"]["walked"], 16)

    def test_standing_still_is_not_walking(self):
        r = w.load_robot("dog")
        z = [0.] * r.nu
        res, _ = w.evaluate(r, dict(off=z, sin=z, cos=z, sin2=z, cos2=z, fb=[[0.] * 6] * r.nu, freq=1.), threads=4, worlds_n=8)
        self.assertEqual(res["verdict"], "DOES NOT WALK")

    def test_overheating_is_reported(self):
        r, g = dog()
        res, _ = w.evaluate(r, g, threads=4, worlds_n=8)
        res["load"]["fore1_L"] = .6
        self.assertIn("overheat", " ".join(w.judge(r, res)["problems"]))

    def test_loose_gears_add_free_travel_and_keep_the_pose(self):
        r = w.load_robot("dog")
        q = w.with_play(r, 4)
        self.assertEqual(q.model.nq, r.model.nq + r.nu)
        self.assertEqual(q.model.nu, r.nu)
        np.testing.assert_allclose(q.home[q.qadr], r.home[r.qadr])
        play = [j for j in range(q.model.njnt) if q.model.joint(j).name.endswith("_play")]
        np.testing.assert_allclose(q.model.jnt_range[play], np.radians([[-2, 2]] * r.nu))
        self.assertEqual(r.model.nq, w.load_robot("dog").model.nq)      # the original is untouched

    def test_same_seed_same_gait_whatever_the_number_of_threads(self):
        r = w.load_robot("spider")
        a, b = (w.train(r, 600, False, 3, k, log=QUIET) for k in (1, 4))
        np.testing.assert_allclose(a["sin"], b["sin"])

    def test_layout_round_trip_keeps_the_gait(self):
        r = w.load_robot("biped")
        lay = w.seeds(r, True, 3.0)[0][1]
        a = lay.expand(np.append(np.random.default_rng(0).normal(size=lay.dim - 1), .3), 3.0)
        full = w.Layout(r, lay.mode, True)
        x = full.encode(*(a[k][0] for k in ("off", "sin", "cos", "sin2", "cos2", "fb")), a["freq"][0], 3.0)
        b = full.expand(x, 3.0)
        for k in a:
            np.testing.assert_allclose(a[k], b[k], atol=1e-6, err_msg=k)


class Exports(unittest.TestCase):
    def test_exported_controller_walks_the_same_in_plain_mujoco(self):
        for name in ("biped", "crab"):               # crab: travels along its side, so the sensor axes are turned
            with self.subTest(name), tempfile.TemporaryDirectory() as t:
                r = w.load_robot(name)
                g = gait_for(r)
                sim = w.Sim(r, 2)
                want = sim.run(w.as_batch(g), 1.0, record=True)["states"][0]
                sim.close()
                w.export_xml(r, Path(t, "robot.xml"))
                Path(t, "controller.py").write_text(w.controller(r, g))
                spec = importlib.util.spec_from_file_location("c", Path(t, "controller.py"))
                c = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(c)
                m = mujoco.MjModel.from_xml_path(str(Path(t, "robot.xml")))
                d = mujoco.MjData(m)
                mujoco.mj_resetDataKeyframe(m, d, 0)
                k = c.Controller(m)
                for i in range(50):
                    mujoco.mj_forward(m, d)
                    d.ctrl[:] = k.act(m, d)
                    for _ in range(4):
                        mujoco.mj_step(m, d)
                np.testing.assert_allclose(d.qpos[:3], want[-1, 1:4], atol=.01)

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_arduino_sketch_compiles_and_sends_the_same_angles(self):
        for name, feedback, servo, header in (("dog", False, "MG996R", "Adafruit"), ("biped", True, "DS3218", "Adafruit"),
                                              ("dog", False, "STS3215", "SCServo"), ("biped", True, "XL430-W250", "Dynamixel2Arduino")):
            with self.subTest(name, servo=servo), tempfile.TemporaryDirectory() as t:
                r = w.load_robot(name, servo_name=servo)
                g = gait_for(r)
                self.assertIn(f"#include <{header}", w.sketch(r, g))
                if not feedback:
                    g["fb"] = np.zeros((r.nu, 6)).tolist()
                ino = Path(t, "s.ino")
                ino.write_text(w.sketch(r, g))
                stubs = Path(__file__).parent / "stubs"
                subprocess.run(["c++", "-std=c++17", "-I", str(stubs), f'-DSKETCH="{ino}"', str(stubs / "run.cpp"), "-o", str(Path(t, "s"))], check=True)
                got = np.array([[float(v) for v in l.split()] for l in subprocess.run([str(Path(t, "s"))], capture_output=True, text=True).stdout.splitlines()])
                got = (got - 1500) / 636.6
                for i in (10, 60, 150):             # the stub sensor lies flat and still, so feedback adds nothing
                    a, T = 2 * math.pi * g["freq"] * i * .02, min(1, i * .02 / .4)
                    u = r.home[r.qadr] + T * (np.array(g["off"]) + np.array(g["sin"]) * math.sin(a) + np.array(g["cos"]) * math.cos(a)
                                              + np.array(g["sin2"]) * math.sin(2 * a) + np.array(g["cos2"]) * math.cos(2 * a))
                    np.testing.assert_allclose(got[i], np.clip(u, *r.range.T), atol=.004)

    def test_walk_and_race_write_everything(self):
        with tempfile.TemporaryDirectory() as t:
            code, out, _ = run("walk", "dog", "--walks", "800", "--once", "--threads", "4", "--no-video", "-o", f"{t}/a")
            self.assertIn(code, (0, 1))
            self.assertIn("See", out)
            for f in ("robot.html", "report.md", "result.json", "gait.json", "robot.xml", "controller.py", "arduino/dog/dog.ino"):
                self.assertTrue(Path(t, "a", f).exists(), f)
            page = Path(t, "a", "robot.html").read_text()
            self.assertNotIn("/*DATA*/null", page)
            self.assertNotIn("src=\"http", page)     # one file, works offline
            code, _, _ = run("race", f"{t}/a", f"{t}/a", "-o", f"{t}/race.html")
            self.assertEqual(code, 0)


if __name__ == "__main__":
    unittest.main()
