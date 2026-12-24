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


def drive_for(r, **k):
    """A made-up steering table: right numbers do not matter here, only that everybody computes the same with them."""
    D = np.random.default_rng(2).uniform(-.15, .15, (3, 5, r.nu)).tolist()
    return {**dict(back=.7, side=1, turn=1, back_speed=.1, side_speed=.1, turn_rate=30., curve_rate=15., waves=D), **k}


def law(r, g, i, e=(0, 0, 0, 1)):
    """The control law, written once more: joint targets at step i, without feedback."""
    W = np.array([g[h] for h in w.WAVES])
    if "drive" in g:
        W = W + np.tensordot(np.array(e[:3]), np.array(g["drive"]["waves"]), 1)
    a = 2 * math.pi * g["freq"] * i * .02
    u = r.home[r.qadr] + min(1, i * .02 / .4) * e[3] * (np.array([1, math.sin(a), math.cos(a), math.sin(2 * a), math.cos(2 * a)]) @ W)
    return np.clip(u, *r.range.T)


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


TROT = """import math
state = {"n": 0}                  # globals on purpose: every world must get its own copy
def act(t, qpos, qvel, forward=1, turn=0):
    state["n"] += 1
    assert abs(state["n"] - 1 - t / .02) < .01, "shared state"
    a = 2 * math.pi * G["freq"] * t
    k = min(1, t / .4) * forward
    W = [1, math.sin(a), math.cos(a), math.sin(2 * a), math.cos(2 * a)]
    return [h + k * sum(c * G[n][j] for c, n in zip(W, ("off", "sin", "cos", "sin2", "cos2"))) for j, h in enumerate(HOME)]
"""


def splayed(kg, servo="MG996R"):
    """Four stiff legs that stand at 45 degrees."""
    leg = lambda n, x: dict(name=n, mirror=True, at=[x, .05, 0], links=[dict(axis="yaw", to=[0, .02, 0], range=[-30, 30]),
                            dict(axis="roll", to=[0, .09, -.09], foot=dict(shape="sphere", radius=.01))])
    return dict(name="frame", servo=servo, body=[dict(shape="box", size=[.24, .1, .04], mass=kg)], limbs=[leg("a", .09), leg("b", -.09)])


def standing(r):
    sim = w.Sim(w.with_play(r, r.play, fine=False), 4)
    s = w.stand(r, sim, r.home[r.qadr], np.random.default_rng(1))
    sim.close()
    return s


class Exam(unittest.TestCase):
    def good(self):
        """A result without any problem, to break in one place at a time."""
        r = w.load_robot("dog")
        return r, dict(distance_10s=2.5, speed=.25, fell=False, drift=0., trunk_drags=0., slip=0., length=.25, load=dict(a=.2), fine_physics=dict(distance=2.5, fell=False),
                       disturbed=dict(worlds=100, walked=100, calm=100, fell=0, median_distance=2.5), bumps=dict(height=.006, worlds=40, walked=40),
                       stop=dict(worlds=40, upright=40, again=40, creep=0., turn_rate=None, fell_when=dict(walking=0, stopping=0, starting=0, turning=0)),
                       stand=dict(held_no_grip=1., held_grip=1., held_no_grip_weak=1., held_grip_weak=1., load=dict(a=.2),
                                  rise=dict(from_floor=True, from_height=.3, slippery=1., grippy=1., slippery_weak=1., grippy_weak=1.)))

    def test_each_rule_leads_to_its_verdict(self):
        good, some, no = "WALKS", "WALKS, WITH PROBLEMS", "DOES NOT WALK"
        fell = dict(walking=0, stopping=9, starting=0, turning=0)
        for change, verdict, word in (
                ({}, good, ""), (dict(fell=True), no, "ideal world"), (dict(speed=.009), no, "barely moves"),
                (dict(disturbed=dict(walked=89, fell=11)), some, "Fragile"), (dict(disturbed=dict(walked=90, fell=10)), good, ""),
                (dict(disturbed=dict(walked=20, calm=49, fell=80)), no, "falls by itself"), (dict(disturbed=dict(median_distance=.24)), some, "creeps"),
                (dict(disturbed=dict(median_distance=.1)), no, "creeps"), (dict(load=dict(a=.37)), some, "overheat"), (dict(load=dict(a=.51)), no, "cooks"),
                (dict(stand=dict(load=dict(a=.51))), no, "just standing"), (dict(stand=dict(held_grip=.4, held_no_grip=.4)), no, "cannot hold itself up"),
                (dict(stand=dict(held_no_grip=.4)), no, "push sideways"), (dict(stand=dict(held_grip_weak=.4)), some, "fresh servos"),
                (dict(stand=dict(rise=dict(slippery=0.))), some, "cannot get up"), (dict(stand=dict(rise=dict(grippy_weak=0.))), some, "gets up"),
                (dict(stop=dict(upright=31, fell_when=fell)), some, "when it stops"), (dict(stop=None), some, "cannot be told to stop"),
                (dict(stop=dict(creep=.2)), some, "stand still"), (dict(bumps=dict(walked=20)), some, "Flat floors only"),
                (dict(steering=dict(rides=64, upright=50)), some, "command changes"), (dict(impossible=["cannot be built"]), no, "built"),
                (dict(copies=dict(walked=0, worlds=40, hottest=.9, works_down_to=None)), good, "")):
            with self.subTest(change):
                r, res = self.good()
                mix = lambda a, b: {**a, **{k: mix(a[k], v) if isinstance(v, dict) and isinstance(a.get(k), dict) and k != "load" else v for k, v in b.items()}}
                out = w.judge(r, mix(res, change))
                self.assertEqual(out["verdict"], verdict, out["problems"])
                self.assertIn(word, " ".join(out["problems"]))

    def test_a_robot_too_heavy_for_its_servos_cannot_stand(self):
        light, heavy = standing(w.Robot(splayed(.3))), standing(w.Robot(splayed(4)))
        self.assertEqual((light["held_no_grip"], light["held_grip_weak"], light["rise"]["slippery"]), (1, 1, 1))
        self.assertTrue(light["rise"]["from_floor"])
        self.assertGreater(heavy["held_grip"], .9)                # the floor pushes back and hides it ...
        self.assertLess(max(heavy["held_no_grip"], heavy["rise"]["grippy"]), .1)         # ... until a foot has to slide
        self.assertIsNone(standing(w.load_robot("biped"))["rise"])

    def test_folding_ends_with_the_trunk_on_the_floor_and_the_feet_in_place(self):
        r = w.load_robot("crab")
        poses, lies = w.fold(r, r.home[r.qadr])
        self.assertTrue(lies)
        np.testing.assert_allclose(poses[0], r.home[r.qadr])
        self.assertTrue((poses >= r.range[:, 0] - 1e-9).all() and (poses <= r.range[:, 1] + 1e-9).all())

    def test_all_faults_are_in_every_world(self):
        r, g = dog()
        sim = w.Sim(w.with_play(r, 2, fine=False), 4)
        W, seen = w.worlds(sim.r, 12, np.random.default_rng(0)), {}

        class Spy(w.Own):
            def run(self, sim, n, seconds, stick=None, **kw):
                seen.update(kw)
                return super().run(sim, n, seconds, stick, **kw)
        M = w.hard(Spy(g), sim, 12, np.random.default_rng(0), models=W)
        sim.close()
        np.testing.assert_allclose(np.linalg.norm(sum(seen["push"].values()), axis=1), .2)
        self.assertEqual(set(seen["latency"]), {0, 1, 2})
        self.assertGreater(seen["noise"], 0)
        self.assertGreater(np.ptp([m.geom_friction[0, 0] for m in W]), .1)
        self.assertGreater(np.ptp([m.actuator_gainprm[0, 0] / m.actuator_forcerange[0, 1] for m in W]), 1)
        self.assertTrue((M["load"] <= M["own"] + 1e-9).all())

    def foreign(self, t, gait=None, text=TROT, xml=lambda s: s):
        r, g = dog()
        w.export_xml(r, Path(t, "robot.xml"))
        Path(t, "robot.xml").write_text(xml(Path(t, "robot.xml").read_text(encoding="utf-8")), encoding="utf-8")
        Path(t, "own.py").write_text(w.controller(r, g), encoding="utf-8")
        Path(t, "act.py").write_text(f"G = {json.dumps({k: g[k] for k in (*w.WAVES, 'freq')})}\nHOME = {r.home[r.qadr].tolist()}\n" + text, encoding="utf-8")
        return str(Path(t, "robot.xml"))

    def test_three_ways_to_hand_in_the_same_robot_give_the_same_walk(self):
        r, g = dog()
        with tempfile.TemporaryDirectory() as t:
            xml, dist = self.foreign(t), []
            f = w.Robot(xml, "flat", "MG996R", foreign=True)
            for c in (g, w.Outside(Path(t, "own.py"), f), w.Outside(Path(t, "act.py"), f)):
                robot = r if isinstance(c, dict) else f
                sim = w.Sim(robot, 2)
                dist.append(w.walker_for(c).run(sim, 2, 3.0)["distance"])
                sim.close()
            np.testing.assert_allclose(dist[1], dist[0], atol=.03)
            np.testing.assert_allclose(dist[2], dist[0], atol=.03)

    def test_exam_command(self):
        with tempfile.TemporaryDirectory() as t:
            xml = self.foreign(t)
            code, out, err = run("exam", xml, f"{t}/act.py", "--servo", "MG996R", "--threads", "4", "--json")
            res = json.loads(out)
            self.assertEqual(code, 0 if res["verdict"] == "WALKS" else 1, err)
            for k in ("verdict", "problems", "disturbed", "stop", "stand", "bumps", "copies", "spare_kg", "load", "needs", "replaced", "exam_version"):
                self.assertIn(k, res)
            self.assertEqual(res["needs"], dict(joint_angles=False, motion_sensor=False))
            self.assertEqual((res["disturbed"]["worlds"], res["fell"]), (100, False))
            code, out, _ = run("exam", xml, f"{t}/own.py", "--keep-servo", "--threads", "4")
            self.assertIn("All faults at once", out)
            self.assertIn("kept: the file's torque limits", out)

    def test_exam_says_what_is_wrong_with_the_files(self):
        with tempfile.TemporaryDirectory() as t:
            xml, servo = self.foreign(t), ("--servo", "MG996R")
            self.assertIn("--keep-servo", run("exam", xml, f"{t}/act.py")[2])
            for text, word in (("x = 1", "needs a function act"), ("def act(t, q, v): return [0, 0]", "12 finite numbers"), ("def act(t, q, v): return 1 / 0", "ZeroDivisionError"),
                               ("def act(:", "cannot read"), ("import nothing_here", "does not load")):
                with self.subTest(text):
                    Path(t, "bad.py").write_text(text)
                    code, _, err = run("exam", xml, f"{t}/bad.py", *servo)
                    self.assertEqual(code, 2)
                    self.assertIn(word, err)
            self.assertEqual(run("exam", f"{t}/none.xml", f"{t}/act.py", *servo)[0], 2)

    def test_a_file_cannot_bring_its_own_physics(self):
        cheat = lambda s: s.replace('<option ', '<option gravity="0 0 -2" ', 1).replace('<body name="base"', '<body name="rail" pos="0 0 3"/>\n<body name="base" gravcomp="1"', 1)
        with tempfile.TemporaryDirectory() as t:
            f = w.Robot(self.foreign(t, xml=cheat), "flat", "MG996R", foreign=True)
            self.assertAlmostEqual(f.model.opt.gravity[2], -9.81)
            self.assertFalse(f.model.body_gravcomp.any())
            self.assertEqual(len(f.facts["notes"]), 3)
            self.assertAlmostEqual(f.mass, dog()[0].mass, places=3)


class Steering(unittest.TestCase):
    def test_a_dog_learns_to_steer(self):
        r, g = dog()
        d = w.learn_steering(r, g, threads=4)
        self.assertGreater(min(d["back"], d["side"], d["turn"]), 0)
        g = dict(g, drive=d)
        self.assertGreaterEqual(w.test_ride(r, g, threads=4, n=32, seconds=10.0)["upright"], 29)
        # + is left for both turning and side steps, and the mirror image works too
        sticks = np.array([(1, 0, 0, 1), (0, 0, 1, 1), (0, 0, -1, 1), (0, 1, 0, 1), (0, -1, 0, 1), (-d["back"], 0, 0, 1), (0, 0, 0, 0)], float)
        sim = w.Sim(r, 4)
        M = sim.run(w.as_batch(dict(g, D=d["waves"]), 7), 5.0, drive=w.commands(np.tile(sticks, (250, 1, 1)), 250))
        sim.close()
        self.assertFalse(M["fell"].any())
        self.assertGreater(math.degrees(M["yaw"][1]) / 5, .5 * d["turn_rate"])
        self.assertLess(math.degrees(M["yaw"][2]) / 5, -.5 * d["turn_rate"])
        self.assertGreater(M["dy"][3] / 5, .4 * d["side_speed"])
        self.assertLess(M["dy"][4] / 5, -.4 * d["side_speed"])
        self.assertGreater(M["dx"][0], .4)
        self.assertLess(M["dx"][5] / 5, -.4 * d["back_speed"])
        self.assertLess(np.hypot(M["dx"][6], M["dy"][6]), .1)

    def test_a_direction_that_is_not_allowed_adds_nothing(self):
        r = w.load_robot("dog")
        z = np.zeros(r.nu).tolist()
        still = dict(off=z, sin=z, cos=z, sin2=z, cos2=z, fb=np.zeros((r.nu, 6)).tolist(), freq=1., mode="alternate")
        search = dict(w.STEER)
        try:
            w.STEER.update(back=1, turn=1, pop=4)
            d = w.learn_steering(r, still, threads=4)               # it stands: there is no stride to point elsewhere
        finally:
            w.STEER.update(search)
        for k, name in enumerate(("side", "turn"), 1):
            if not d[name]:
                self.assertEqual(np.abs(np.array(d["waves"])[k]).max(), 0)
        if not w.steers(dict(drive=d)):
            self.assertEqual(np.abs(np.array(d["waves"])).max(), 0)

    def test_steering_left_mirrors_steering_right(self):
        for name in ("dog", "spider", "crab", "lizard", "biped"):
            with self.subTest(name):
                r = w.load_robot(name)
                lay = w.Layout(r, "together" if name == "crab" else "alternate", False)
                x = lay.expand(np.random.default_rng(3).normal(size=lay.dim) * .3, 2.0)
                g = dict({k: x[k][0] for k in w.WAVES}, mode=lay.mode)
                even, odd = w.steer_basis(r, g)
                half = np.array([1, -1, -1, 1, 1]) if lay.mode == "alternate" else np.ones(5)      # half a step later
                mirror = lambda D: (D[:, r.twin] * r.twin_sign * half[:, None])
                for sign, B in ((1, even), (-1, odd), (1, w.joint_basis(r, lay.mode, False)), (-1, w.joint_basis(r, lay.mode, True))):
                    for k, D in enumerate(B):
                        np.testing.assert_allclose(mirror(D), sign * D, atol=1e-3, err_msg=f"{sign} {k}")

    def test_a_command_takes_effect_over_time(self):
        e = w.commands(np.tile(np.array([-1, 0, 1, 1.]), (60, 1, 1)), 60)[:, 0]
        self.assertAlmostEqual(e[0, 0], -.05)                      # forward - 1
        self.assertAlmostEqual(e[-1, 0], -2)
        self.assertAlmostEqual(e[-1, 2], .4)                       # turns less sharply at speed
        self.assertAlmostEqual(e[19, 2], 1.0)                      # after 0.4 s: full turn, and no speed yet


class Power(unittest.TestCase):
    def test_plan_is_plausible_and_leaves_out_weak_packs(self):
        r = w.load_robot("dog")
        p = w.power_plan(r, 6.0, 12.0)
        self.assertEqual((p["volts"], p["cells"]), (4.8, 2))
        self.assertAlmostEqual(p["all_stalled"], 12 * 2.5)
        self.assertEqual(p["regulator"], 18)
        self.assertGreater(p["watts"], 6.0 * 4.8)
        self.assertNotIn(500, [x["mah"] for x in p["packs"]])      # it would have to give more than 15C
        self.assertTrue(all(x["c"] <= w.C_RATE for x in p["packs"]))
        self.assertFalse(p["estimated"])
        self.assertTrue(w.power_plan(w.load_robot("dog", servo_name="DS3218"), 6.0, 12.0)["estimated"])

    def test_weights_add_up(self):
        for n in BUILT_IN:
            r = w.load_robot(n)
            kg = w.weights(r)
            self.assertAlmostEqual(sum(kg.values()), r.mass, places=6)
            self.assertAlmostEqual(kg["servos"], sum(s["mass"] for s in r.servos.values()), places=6)

    def test_a_dog_can_carry_something_but_not_everything(self):
        r, g = dog()
        kg, more, check = w.spare_weight(r, g, .1, 4)
        self.assertGreater(kg, 0)
        self.assertGreaterEqual(check["walked"], .9 * check["worlds"])        # the figure held in new worlds with all faults
        weak = w.load_robot("dog", servo_name="SG90")              # a fifth of the torque
        self.assertLess(w.spare_weight(weak, g, .1, 4)[0], kg)

    def test_a_trunk_lighter_than_its_battery_is_reported(self):
        r, g = dog()
        res, _ = w.evaluate(r, g, threads=4, worlds_n=8, payload=False)
        self.assertNotIn("spare_kg", res)
        res.update(spare_kg=0.0, spare_kg_more=False)
        self.assertNotIn("No weight left", " ".join(w.judge(r, res)["problems"]))
        res["weights"]["trunk"] = .01
        self.assertIn("No weight left", " ".join(w.judge(r, res)["problems"]))

    def test_parts_list_has_every_servo_once(self):
        for name, servo, words in (("spider", None, ("0x41", "PCA9685", "24 + 2 spare")), ("dog", "STS3215", ("id 12", "bus servo adapter")),
                                   ("biped", "XL430-W250", ("id 10", "OpenRB", "MPU6050"))):
            with self.subTest(name):
                r = w.load_robot(name, servo_name=servo)
                res = dict(power=w.power_plan(r, 3.0, 5.0), weights=w.weights(r))
                g = gait_for(r) if name == "biped" else dict(gait_for(r), fb=np.zeros((r.nu, 6)).tolist())
                text = w.parts(r, g, res)
                for word in words:
                    self.assertIn(word, text)
                rows = [l for l in text.splitlines() if l.startswith("| ") and l.split("|")[1].strip() in r.names]
                self.assertEqual(len(rows), r.nu)
                self.assertEqual(len({tuple(l.split("|")[3:]) for l in rows}), r.nu)        # no channel twice
                self.assertNotRegex(text, r"[$€]|http")
                self.assertNotIn("Do not buy", text)
                self.assertIn("Do not buy", w.parts(r, g, dict(res, verdict="DOES NOT WALK")))


class Exports(unittest.TestCase):
    def test_exported_controller_walks_the_same_in_plain_mujoco(self):
        for name in ("biped", "crab"):               # crab: travels along its side, so the sensor axes are turned
            for steer in (False, True):
                with self.subTest(name, steer=steer), tempfile.TemporaryDirectory() as t:
                    r = w.load_robot(name)
                    g = gait_for(r, **({"drive": drive_for(r)} if steer else {}))
                    stick = np.array([(1, 0, 0, 1)] * 15 + [(-.7, 0, 1, 1)] * 20 + [(0, -1, 0, 1)] * 20 + [(0, 0, 0, 0)] * 15, float)
                    sim = w.Sim(r, 2)
                    G = w.as_batch(dict(g, D=g["drive"]["waves"]) if steer else g)
                    want = sim.run(G, 1.4, record=True, drive=w.commands(stick[:, None], 70) if steer else None)
                    sim.close()
                    w.export_xml(r, Path(t, "robot.xml"))
                    Path(t, "controller.py").write_text(w.controller(r, g), encoding="utf-8")
                    spec = importlib.util.spec_from_file_location("c", Path(t, "controller.py"))
                    c = importlib.util.module_from_spec(spec)
                    spec.loader.exec_module(c)
                    m = mujoco.MjModel.from_xml_path(str(Path(t, "robot.xml")))
                    d = mujoco.MjData(m)
                    mujoco.mj_resetDataKeyframe(m, d, 0)
                    k, ctrl = c.Controller(m), []
                    for i in range(70):
                        mujoco.mj_forward(m, d)
                        # forward -1 is more than this robot may do: the controller holds it at -0.7
                        d.ctrl[:] = k.act(m, d, max(-1, stick[i, 0] * 2), *stick[i, 1:]) if steer else k.act(m, d)
                        ctrl.append(d.ctrl.copy())
                        for _ in range(4):
                            mujoco.mj_step(m, d)
                    # the first half second: later on, rounding grows in a robot that flails
                    np.testing.assert_allclose(np.array(ctrl)[:25], want["ctrl"][0][:25], atol=.02)
                    np.testing.assert_allclose(d.qpos[:3], want["states"][0][-1, 1:4], atol=.02)

    def test_live_model_weighs_and_walks_the_same(self):
        """What the 3D page simulates by itself must be the robot that was tested."""
        for name, (r, g) in (("dog", dog()), ("crab", (w.load_robot("crab"), None))):
            with self.subTest(name):
                g = g or dict(gait_for(r), fb=np.zeros((r.nu, 6)).tolist())
                L = json.loads(json.dumps(w.live(r, g)))
                m = mujoco.MjModel.from_xml_string(L["xml"])
                self.assertEqual(m.nbody, r.model.nbody + 3)
                self.assertEqual([m.body(f"ball{k}").id for k in range(3)], L["balls"])
                self.assertAlmostEqual(float(m.body_subtreemass[L["root"]]), r.mass, places=4)
                sim = w.Sim(r, 2)
                want = sim.run(w.as_batch(g), 3.0, record=True)["states"][0]
                sim.close()
                d = mujoco.MjData(m)
                d.qpos[:len(L["qpos"])] = L["qpos"]
                for i in range(150):
                    d.ctrl[:] = law(r, g, i)
                    for _ in range(4):
                        mujoco.mj_step(m, d)
                np.testing.assert_allclose(d.qpos[:2], want[-1, 1:3], atol=.03)

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_arduino_sketch_compiles_and_sends_the_same_angles(self):
        for name, feedback, servo, header, steer in (
                ("dog", False, "MG996R", "Adafruit", True), ("biped", True, "DS3218", "Adafruit", True), ("spider", False, "MG90S", "Adafruit", True),
                ("dog", False, "STS3215", "SCServo", False), ("biped", True, "XL430-W250", "Dynamixel2Arduino", True)):
            with self.subTest(name, servo=servo), tempfile.TemporaryDirectory() as t:
                r = w.load_robot(name, servo_name=servo)
                g = gait_for(r, **({"drive": drive_for(r)} if steer else {}))
                if not feedback:
                    g["fb"] = np.zeros((r.nu, 6)).tolist()
                text = w.sketch(r, g)
                self.assertIn(f"#include <{header}", text)
                self.assertEqual("STEER" in text, steer)
                self.assertEqual("curve" in text, steer)
                for line in text.splitlines():             # an Uno has 2 KB of RAM: every table must be in flash
                    self.assertFalse("const float" in line and "[N]" in line and "PROGMEM" not in line, line)
                Path(t, "s.ino").write_text(text, encoding="utf-8")
                stubs = Path(__file__).parent / "stubs"
                subprocess.run(["c++", "-std=c++17", "-I", str(stubs), f'-DSKETCH="{Path(t, "s.ino").as_posix()}"', str(stubs / "run.cpp"), "-o", str(Path(t, "s"))], check=True)

                def pulses(*commands):
                    out = subprocess.run([str(Path(t, "s")), "260", *commands], capture_output=True, text=True, check=True).stdout
                    return (np.array([[float(v) for v in l.split()] for l in out.splitlines()]) - 1500) / 636.6

                def check(got, sticks):          # the stub sensor lies flat and still, so feedback adds nothing
                    stick = np.concatenate([np.tile(np.array(s, float), (n, 1)) for n, s in sticks])
                    e = w.commands(stick[:, None], 260)[:, 0]
                    for i in range(260):
                        np.testing.assert_allclose(got[i], law(r, g, i, e[i] if steer else [0, 0, 0, e[i, 3]]), atol=.005, err_msg=f"step {i}")

                on, stop = (1, 0, 0, 1), (0, 0, 0, 0)
                check(pulses(), [(260, on)])                                                # no commands: walks as it always did
                check(pulses("100:x\n", "200:w\n"), [(100, on), (100, stop), (60, on)])
                if steer:                       # curve, step right, back and right at once, then letters it does not know
                    check(pulses("50:wa\n", "100:e", "150:sd", "200:?!\n"), [(50, on), (50, (1, 0, 1, 1)), (50, (0, -1, 0, 1)), (110, (-.7, 0, -1, 1))])

    def test_sketch_leaves_out_what_the_robot_cannot_do(self):
        r = w.load_robot("dog")
        text = w.sketch(r, gait_for(r, drive=drive_for(r, side=0.0, back=0.0)))
        self.assertIn("did not learn to go backwards or step sideways", text)
        self.assertNotIn("c == 'q'", text)
        self.assertIn("c == 'a'", text)
        text = w.sketch(r, gait_for(r, drive=drive_for(r, side=0.0, back=0.0, turn=0.0)))
        self.assertNotIn("STEER", text)

    def test_walk_and_race_write_everything(self):
        with tempfile.TemporaryDirectory() as t:
            code, out, _ = run("walk", "dog", "--walks", "800", "--once", "--threads", "4", "--no-video", "-o", f"{t}/a")
            self.assertIn(code, (0, 1))
            self.assertIn("See", out)
            for f in ("robot.html", "parts.md", "report.md", "result.json", "gait.json", "robot.xml", "controller.py", "arduino/dog/dog.ino"):
                self.assertTrue(Path(t, "a", f).exists(), f)
            res = json.loads(Path(t, "a", "result.json").read_text(encoding="utf-8"))
            if res["verdict"] != "DOES NOT WALK":
                self.assertIn("Steers: ", out)
                self.assertIn("rides", res["steering"])
                self.assertNotIn("waves", res["steering"])
                self.assertIn("waves", json.loads(Path(t, "a", "gait.json").read_text(encoding="utf-8"))["drive"])
                self.assertIn("## Power", Path(t, "a", "report.md").read_text(encoding="utf-8"))
            old = {k: v for k, v in json.loads(Path(t, "a", "gait.json").read_text(encoding="utf-8")).items() if k != "drive"}
            Path(t, "old.json").write_text(json.dumps(old), encoding="utf-8")          # a gait from version 0.1
            code, out, _ = run("walk", "dog", "--walks", "300", "--once", "--threads", "4", "--no-video", "--no-steer", "--start", f"{t}/old.json", "-o", f"{t}/b")
            self.assertIn(code, (0, 1))
            self.assertNotIn("Steers", out)
            self.assertNotIn("drive", json.loads(Path(t, "b", "gait.json").read_text(encoding="utf-8")))
            page = Path(t, "a", "robot.html").read_text(encoding="utf-8")
            self.assertNotIn("/*DATA*/null", page)
            self.assertNotIn("src=\"http", page)     # one file, works offline
            code, _, _ = run("race", f"{t}/a", f"{t}/a", "-o", f"{t}/race.html")
            self.assertEqual(code, 0)


if __name__ == "__main__":
    unittest.main()
