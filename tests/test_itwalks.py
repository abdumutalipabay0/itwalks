"""Run: python -m unittest discover -s tests     (about a minute; needs mujoco, numpy, pillow)"""
import contextlib
import csv
import importlib.util
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import unittest.mock
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool import trusting, w  # noqa: E402

mujoco = w.mujoco             # the tool loads it: on a Linux without a screen it first says how to draw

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
        code = w.main(trusting(args))
    return code, out.getvalue(), err.getvalue()


def changed(change):
    """The built-in dog with something done to it."""
    d = json.loads((ROOT / "skills/itwalks/robots/dog.json").read_text())
    change(d)
    return d


def stays_up(r):
    sim, z = w.Sim(r, 2), np.zeros((1, r.nu))
    M = sim.run(dict(off=z, sin=z, cos=z, sin2=z, cos2=z, fb=np.zeros((1, r.nu, 6)), freq=np.ones(1)), 1.0)
    sim.close()
    return not M["fell"][0]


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

    def test_legs_that_stand_too_wide_are_pulled_in(self):
        wide = w.feet_at(w.load_robot("spider").source, .083)                                            # as it stood until December 2026: too much for its MG90S
        r = w.Robot(wide)
        self.assertGreater(r.eased, 0)
        load = lambda r: max(standing(r)["load"].values())
        with unittest.mock.patch.object(w.Robot, "_ease", lambda *a: None):
            drawn = w.Robot(wide)
        self.assertGreater(load(drawn), w.EXAM["warm"])
        self.assertLess(load(r), .3)
        self.assertAlmostEqual(r.height, drawn.height, delta=.007)
        q = r.home[r.qadr]
        np.testing.assert_allclose(q[r.twin] * r.twin_sign, q, atol=2e-3)                                # still the same in the mirror
        self.assertGreater(min((q - r.range[:, 0]).min(), (r.range[:, 1] - q).min()), .1)
        for name in ("dog", "hexapod", "lizard", "biped", "crab"):                                        # nobody else is touched
            self.assertEqual(w.load_robot(name).eased, 0, name)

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

    def test_mistakes_inside_a_part_get_a_plain_message(self):
        for change, words in ((lambda d: d["body"][0].update(mass_kg=2), "mass_kg"), (lambda d: d["limbs"][0].update(mirorr=True), "mirorr"),
                              (lambda d: d["body"][0].update(axis="roll"), "axis"), (lambda d: d["limbs"][0]["links"][2]["foot"].update(raduis=1), "raduis"),
                              (lambda d: d["limbs"][0].update(mirror="false"), "without quotes"), (lambda d: d["limbs"][0]["links"][1].update(axis=[0, 0, 0]), "axis must not"),
                              (lambda d: d.update(servo=dict(torque=.5, speed=0, mass=.02)), "above 0")):
            with self.subTest(words), self.assertRaisesRegex(w.Problem, words):
                w.Robot(changed(change))
        named = lambda d: (d["body"][0].update(name="box", about="holds the battery"), d.update(servo=dict(name="mine", torque=.9, speed=6, mass=.05)))
        self.assertEqual(w.Robot(changed(named)).servos["fore0_L"]["name"], "mine")

    def test_check_warns_about_millimeters_wide_ranges_and_a_missing_half(self):
        with tempfile.TemporaryDirectory() as t:
            for change, words in ((lambda d: d["limbs"][0]["links"][1]["to"].__setitem__(2, -75), "millimeters"),
                                  (lambda d: d["limbs"][0]["links"][2].update(range=[-130, 130]), "90 degrees"),
                                  (lambda d: d["body"][0].update(at=[0, .25, 0]), "off the middle")):
                with self.subTest(words):
                    Path(t, "d.json").write_text(json.dumps(changed(change)))
                    self.assertIn(words, run("check", f"{t}/d.json", "-o", f"{t}/d.png", "--threads", "2")[1])

    def test_check_counts_a_wide_range_from_the_middle_of_the_servo(self):
        """A robot that is built already has its horns on in some pose: a range from -114 to 56 degrees puts the middle at -29, and the servo turns 85 degrees each way."""
        with tempfile.TemporaryDirectory() as t:
            for ends, warns in (([-114, 56], False), ([-114, 80], True)):
                with self.subTest(ends):
                    robot = changed(lambda d: d["limbs"][0]["links"][2].update(range=ends))
                    Path(t, "d.json").write_text(json.dumps(robot))
                    out = run("check", f"{t}/d.json", "-o", f"{t}/d.png", "--threads", "1")[1]
                    self.assertIn(f"fore2_L at {sum(ends) / 2:.0f} degrees, not 0", out)
                    self.assertEqual("may turn more than 90 degrees from its middle" in out, warns, out)

    def test_the_origin_of_the_drawing_does_not_matter(self):
        for up in (.173, .3, -.2):                  # the same dog; at .173 its origin lies on the floor
            with self.subTest(up):
                r = w.Robot(changed(lambda d: [a.setdefault("at", [0, 0, 0]).__setitem__(2, a["at"][2] + up) for a in d["body"] + d["limbs"]]))
                self.assertTrue(stays_up(r))
                self.assertGreater(r.height, .1)
                self.assertGreater(w.train(r, 1500, False, 0, 3, log=QUIET)["chosen"]["flat"], .8)       # share of new worlds with every fault
                self.assertEqual(standing(r)["held_grip"], 1)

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


def urdf(folder, head="", speed="5"):
    """A small dog with eight motors as a URDF. head: links before the trunk."""
    solid = lambda name, kg, i, at, shape: (f'<link name="{name}"><inertial><origin xyz="{at}"/><mass value="{kg}"/><inertia ixx="{i}" iyy="{i}" izz="{i}" ixy="0" ixz="0" iyz="0"/></inertial>'
                                            f'<collision><origin xyz="{at}"/><geometry>{shape}</geometry></collision></link>')
    joint = lambda name, parent, at: (f'<joint name="{name}" type="revolute"><parent link="{parent}"/><child link="{name}"/><origin xyz="{at}"/><axis xyz="0 1 0"/>'
                                      f'<limit effort="1.5" velocity="{speed}" lower="-1" upper="1"/></joint>')
    text = solid("base", 1, 1e-3, "0 0 0", '<box size=".2 .1 .05"/>')
    for n, x, y in (("a", .09, .07), ("b", .09, -.07), ("c", -.09, .07), ("d", -.09, -.07)):
        text += solid(n + "1", .05, 1e-4, "-.02 0 -.035", '<sphere radius=".01"/>') + joint(n + "1", "base", f"{x} {y} 0")
        text += solid(n + "2", .05, 1e-4, ".04 0 -.08", '<sphere radius=".013"/>') + joint(n + "2", n + "1", "-.045 0 -.07")
    Path(folder, "q.urdf").write_text(f'<robot name="q">{head}{text}</robot>')
    return str(Path(folder, "q.urdf"))


class Files(unittest.TestCase):
    """Robots that somebody else drew."""

    def test_an_empty_base_footprint_is_not_the_trunk(self):
        with tempfile.TemporaryDirectory() as t:
            r = w.load_robot(urdf(t, '<link name="base_footprint"/><joint name="f" type="fixed"><parent link="base_footprint"/><child link="base"/><origin xyz="0 0 .165"/></joint>'))
            self.assertGreater(r.height, .1)
            self.assertAlmostEqual(r.model.body_mass[r.root], 1, places=3)
            self.assertTrue(stays_up(r))
            page = mujoco.MjModel.from_xml_string(w.live(r, gait_for(r))["xml"])
            self.assertAlmostEqual(page.body_subtreemass[r.root], r.mass, places=5)           # nothing is weighed twice

    def test_a_shape_on_a_link_of_its_own_belongs_to_the_part_that_it_is_fixed_to(self):
        """As the shell of Yertle, which is not in the trunk's own link. The same robot written both ways folds alike, and its feet and its trunk feel the floor alike."""
        def look(path):
            r = w.load_robot(path)
            sim, z, back = w.Sim(r, 2), np.zeros((1, r.nu)), r.home.copy()
            still = dict({k: z for k in w.WAVES}, fb=np.zeros((1, r.nu, 6)), freq=np.ones(1))
            back[r.fq + 2:r.fq + 7] = .024, 0, 1, 0, 0                                    # on its back only the trunk touches the floor
            stands, lies = (sim.run(still, .3, starts=r.start_state(q)[None]) for q in (r.home, back))
            sim.close()
            out = w.fold(r, r.home[r.qadr])[0], stands["down"], stands["drag"], lies["drag"]
            w.spare_weight(r, gait_for(r), .1, 2)                                         # it only has to come to an end: this one does not walk
            return r, out
        with tempfile.TemporaryDirectory() as t:
            r, one = look(urdf(t))
            text = Path(t, "q.urdf").read_text()
            self.assertGreater(min(len(one[0]) - 1, one[1].min(), one[3][0]), 0)
            Path(t, "q.urdf").write_text(re.sub(r'<link name="(\w+)">(<inertial>.*?</inertial>)(<collision>.*?</collision>)', r'<link name="\1_shape">\3</link><joint name="\1_fixed" type="fixed"><parent link="\1"/><child link="\1_shape"/></joint>'
                                                r'<link name="\1">\2', text))
            r, two = look(f"{t}/q.urdf")
            self.assertFalse((r.model.geom_bodyid == r.root).any())
            for a, b in zip(one, two):
                np.testing.assert_allclose(b, a, atol=.001)
            for only in (r"<visual>\1</visual>", ""):                                     # a trunk that is only drawn, and one without any shape
                Path(t, "q.urdf").write_text(re.sub("<collision>(.*?)</collision>", only, text, count=1))
                r = w.load_robot(f"{t}/q.urdf")
                self.assertEqual((len(r.trunk_shapes()), set(r.trunk_shapes()) & set(r.solid)), (bool(only), set()))
                self.assertTrue(np.isfinite(w.fold(r, r.home[r.qadr])[0]).all())
                w.spare_weight(r, gait_for(r), .1, 2)

    def test_speeds_in_a_urdf_count(self):
        with tempfile.TemporaryDirectory() as t:
            r = w.load_robot(urdf(t, speed="3"))
            self.assertEqual(set(r.speed), {3.0})
            self.assertIn("3 rad/s", " ".join(r.notes))
            r = w.load_robot(urdf(t, speed="0"))
            self.assertEqual(set(r.speed), {20.0})
            self.assertIn("no speed for 8 of 8", " ".join(r.notes))
            r = w.load_robot(urdf(t, speed="3"), servo_name="MG996R")
            self.assertEqual(set(r.speed), {w.SERVOS["MG996R"]["speed"]})
            self.assertAlmostEqual(r.mass, 1.4, places=6)                                # the weight stays as in the file,
            self.assertEqual(r.notes, [])                                                # and legs of 100 g can hold a knee servo of 55 g: nothing to say

    def test_motors_without_names_and_motors_that_only_pull(self):
        leg = lambda i, x, y: f'<body pos="{x} {y} 0"><joint name="joint{i}" axis="0 1 0" range="-60 60"/><geom type="capsule" fromto="0 0 0 0 0 -.15" size=".01"/></body>'
        legs = "".join(leg(i, x, y) for i, (x, y) in enumerate(((.1, .1), (.1, -.1), (-.1, .1), (-.1, -.1))))
        motors = "".join(f'<motor joint="joint{i}" ctrllimited="true" ctrlrange="{-i - 1} {0 if i % 2 else i + 1}"/>' for i in range(4))
        with tempfile.TemporaryDirectory() as t:
            f = Path(t, "m.xml")
            f.write_text(f'<mujoco><worldbody><body pos="0 0 .2"><freejoint/><geom type="box" size=".1 .05 .02"/>{legs}</body></worldbody><actuator>{motors}</actuator></mujoco>')
            r = w.load_robot(str(f))
            np.testing.assert_allclose(r.stall, [1, 2, 3, 4])
            self.assertIn("2 of 4 motors are stronger one way", r.doubts[0])
            self.assertEqual(w.load_robot(str(f), servo_name="MG996R").doubts, [])           # those motors are gone

    def test_feet_without_grip_are_a_doubt(self):
        with tempfile.TemporaryDirectory() as t:
            for of, more, words in (("feet", 'priority="1" condim="1"', "no friction at all"), ("feet", 'priority="1" friction=".2"', "only 0.2"),
                                    ("feet", 'friction=".2"', ""), ("trunk", 'priority="1" friction=".2"', "")):      # the floor's grip counts; the trunk does not walk
                feet, trunk = (more, "") if of == "feet" else ("", more)
                legs = "".join(f'<body pos="{x} {y} 0"><joint axis="0 1 0" range="-60 60"/><geom type="capsule" fromto="0 0 0 0 0 -.15" size=".01" {feet}/></body>' for x in (.1, -.1) for y in (.1, -.1))
                Path(t, "m.xml").write_text(f'<mujoco><worldbody><body pos="0 0 .2"><freejoint/><geom type="box" size=".1 .05 .02" {trunk}/>{legs}</body></worldbody></mujoco>')
                with self.subTest(more, of=of):
                    d = w.load_robot(f"{t}/m.xml", servo_name="MG996R").doubts
                    self.assertEqual(len(d), bool(words))
                    self.assertIn(words, " ".join(d))

    def test_no_hobby_sketch_for_a_robot_with_its_own_motors(self):
        with tempfile.TemporaryDirectory() as t:
            run("walk", urdf(t), "--walks", "100", "--once", "--threads", "2", "--no-video", "--no-steer", "-o", f"{t}/o")
            report = Path(t, "o/report.md").read_text(encoding="utf-8")
            self.assertFalse(Path(t, "o/arduino").exists())
            self.assertNotIn(".ino", report)
            self.assertIn("## Good to know", report)
            self.assertIn("no shopping list", report)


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

    def test_practice_worlds_have_every_fault_and_count_only_the_time_it_should_walk(self):
        r, g = dog()
        t = w.Trial(r, 4)
        seen, run = [], w.Sim.run
        def spy(sim, G_, seconds, models=None, **kw):
            out = run(sim, G_, seconds, models, **kw)
            seen.append(dict(kw, models=models, went=out["distance"].copy()))
            return out
        with unittest.mock.patch.object(w.Sim, "run", spy):
            M = t.rough(w.as_batch(g, 3), 4.0, 4, 2, np.random.default_rng(0), 1.2, tight=1)
        t.close()
        self.assertEqual(M["fell"].shape, (3, 7))
        maps = [w.Robot(r.source, f"{k}bumps:.006").model.hfield_data for k in ("", "practice-")]                  # the exam's bumps are new to it
        self.assertLess(abs(np.corrcoef(*maps)[0, 1]), .05)
        drawn, flat, bumpy = seen
        self.assertFalse(drawn["push"])
        self.assertTrue((drawn["drive"][..., 3] == 1).all())
        for kw, m in ((flat, 4), (bumpy, 2)):
            total = sum(kw["push"].values())
            np.testing.assert_allclose(np.linalg.norm(total, axis=1), 1.2 * w.EXAM["nudge"])               # everyone gets the whole nudge
            still = (kw["drive"][:, :, 3] == 0).sum(0) > 0
            np.testing.assert_array_equal(still, np.tile(np.arange(m) % 2 == 0, 3))                      # every other world has a stop
            self.assertEqual({x.opt.cone for x in kw["models"]}, {w.mujoco.mjtCone.mjCONE_ELLIPTIC})
            self.assertGreater(np.ptp(kw["stiff"]), 0)
            self.assertIs(kw["models"][0], kw["models"][m])                                              # all gaits get the same worlds
            # the way is counted per second of walking: 0.8 to 1.6 s of the 4 s are a stop
            more = M["distance"][:, 1:5 if m == 4 else None][:, -m:].ravel() / kw["went"]
            np.testing.assert_allclose(more[~still], 1)
            self.assertTrue(((more[still] >= 200 / 160) & (more[still] <= 200 / 120)).all())

    def test_the_gait_is_chosen_before_the_exam_and_the_exam_is_taken_once(self):
        made, sat = [], []
        def train(r, n, fb, seed, *a, **kw):
            made.append(n)
            return dict(seed=seed, seconds=1, evals=n, chosen=dict(rank=[5, 9, 7][len(made) - 1], sturdy=False))
        def exam(r, g, *a, **kw):
            sat.append(g["seed"])
            return dict(verdict="DOES NOT WALK"), None
        r = w.load_robot("dog")
        with unittest.mock.patch.object(w, "train", train), unittest.mock.patch.object(w, "evaluate", exam):
            g, _, _ = w.practise(r, 100, False, log=QUIET)
            self.assertEqual((made, sat, g["seed"]), ([100, 100, 200], [1000], 1000))
            self.assertEqual((g["seconds"], g["evals"]), (3, 400))                                           # every try counts, not only the one it kept
            made.clear(), sat.clear()
            w.practise(r, 100, False, once=True, log=QUIET)
            self.assertEqual((made, sat), ([100], [0]))

    def test_no_walks_means_that_a_given_gait_stays_as_it_is(self):
        r, g = dog()
        with unittest.mock.patch.object(w, "train", side_effect=AssertionError("it searched")):
            kept, res, _ = w.practise(r, 0, False, 0, 4, g, log=QUIET)
        for k in ("off", "sin", "cos", "sin2", "cos2", "freq"):
            np.testing.assert_allclose(kept[k], g[k])
        self.assertIn("verdict", res)
        with self.assertRaisesRegex(w.Problem, "--start"):
            w.practise(r, 0, False, log=QUIET)

    def test_a_body_without_feet_can_still_learn(self):
        joint = lambda i: dict(axis="pitch" if i % 2 else "yaw", to=[-.06, 0, 0], shape="box", size=[.05, .05, .04], range=[-60, 60])
        r = w.Robot(dict(name="snake", body=[dict(shape="box", size=[.06, .05, .04], mass=.1)], limbs=[dict(name="s", at=[-.03, 0, 0], links=[joint(i) for i in range(6)])]))
        self.assertLess(len(r.feet), 2)
        g = w.train(r, 300, False, 0, 4, log=QUIET)
        self.assertEqual(np.shape(g["sin"]), (6,))

    def test_two_legs_can_march_before_they_learn_anything(self):
        r = w.load_robot("biped")
        march = [(lay, x) for name, lay, x in w.seeds(r, True, 3.0) if name.startswith("march")]
        self.assertEqual(len(march), 2)
        sim = w.Sim(r, 4)
        for lay, x in march:
            self.assertFalse(sim.run(lay.expand(x, 3.0), 5.0)["fell"][0])
        sim.close()
        self.assertFalse([1 for name, *_ in w.seeds(w.load_robot("dog"), False, 3.0) if name.startswith("march")])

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
                (dict(stop=dict(upright=31, fell_when=fell)), some, "when it stops"), (dict(stop=None), good, ""),
                (dict(stop=dict(creep=.2)), some, "stand still"), (dict(bumps=dict(walked=20)), some, "Flat floors only"),
                (dict(steering=dict(rides=64, upright=50)), some, "command changes"), (dict(impossible=["cannot be built"]), no, "built"),
                (dict(copies=dict(walked=0, worlds=40, hottest=.9, works_down_to=None)), good, "")):
            with self.subTest(change):
                r, res = self.good()
                mix = lambda a, b: {**a, **{k: mix(a[k], v) if isinstance(v, dict) and isinstance(a.get(k), dict) and k != "load" else v for k, v in b.items()}}
                out = w.judge(r, mix(res, change))
                self.assertEqual(out["verdict"], verdict, out["problems"])
                self.assertIn(word, " ".join(out["problems"]))

    def test_a_file_that_was_not_simulated_as_written_is_never_clean(self):
        r, res = self.good()
        r.doubts.append("one-way motors")
        self.assertEqual(w.judge(r, res), dict(verdict="WALKS, WITH PROBLEMS", problems=["one-way motors"]))

    def test_parts_drawn_into_each_other_are_reported(self):
        guard = lambda y: dict(shape="box", size=[.30, .012, .04], at=[0, y, -.056], mass=.02)         # it runs through the thighs
        r = w.Robot(changed(lambda d: d["body"].extend([guard(.105), guard(-.105)])))
        swing = np.tile(r.start_state(), (200, 1))
        swing[:, 1 + r.qadr[r.names.index("fore0_L")]] += np.linspace(-.3, .3, 200)
        into = w.sinks_in(r, swing)
        self.assertGreater(into["deeper"], .003)
        self.assertIn("base", into["parts"])
        _, res = self.good()
        self.assertIn("go through each other", " ".join(w.judge(r, {**res, "sinks_in": into})["problems"]))
        self.assertIsNone(w.sinks_in(w.load_robot("dog"), swing))

    def test_the_report_knows_what_the_maker_allows(self):
        r, res = self.good()
        says = lambda rated: dict(w.exam_rows({**res, "rated": rated}))["Hottest servo"]
        self.assertIn("allows 26% for long", says(w.SERVOS["STS3215"]["rated"]))
        self.assertNotIn("maker", says(None))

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
            k, d = (float(re.search(p, res["own_file"])[1]) for p in (r'forcerange="-[\d.]+ ([\d.]+)"', r'damping="([\d.]+)"'))       # the same motor for the person's own file
            self.assertAlmostEqual(k, w.SERVOS["MG996R"]["torque"], places=2)
            self.assertAlmostEqual(k / d, w.SERVOS["MG996R"]["speed"], delta=.1)
            code, out, _ = run("exam", xml, f"{t}/own.py", "--keep-servo", "--threads", "4")
            self.assertNotIn("forcerange=", out)                 # their own limits count: nothing to put in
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
        d = w.learn_steering(r, g, threads=4, log=QUIET)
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
        self.assertGreater(M["dx"][0], .3)
        self.assertLess(M["dx"][5] / 5, -.4 * d["back_speed"])
        self.assertLess(np.hypot(M["dx"][6], M["dy"][6]), .1)

    def test_a_direction_that_is_not_allowed_adds_nothing(self):
        r = w.load_robot("dog")
        z = np.zeros(r.nu).tolist()
        still = dict(off=z, sin=z, cos=z, sin2=z, cos2=z, fb=np.zeros((r.nu, 6)).tolist(), freq=1., mode="alternate")
        search = dict(w.STEER)
        try:
            w.STEER.update(back=1, turn=1, pop=4)
            d = w.learn_steering(r, still, threads=4, log=QUIET)               # it stands: there is no stride to point elsewhere
        finally:
            w.STEER.update(search)
        for k, name in enumerate(("side", "turn"), 1):
            if not d[name]:
                self.assertEqual(np.abs(np.array(d["waves"])[k]).max(), 0)
        if not w.steers(dict(drive=d)):
            self.assertEqual(np.abs(np.array(d["waves"])).max(), 0)

    def test_legs_that_cannot_step_sideways(self):
        """All their joints turn around one sideways axis: `check` says what that means for turning, and says nothing about the others."""
        self.assertEqual([n for n in BUILT_IN if w.scissors(w.load_robot(n))], ["dog8"])
        with tempfile.TemporaryDirectory() as t:
            for name, servo, flat in (("cat", "MG90S", True), ("crab", "SG90", True), ("turtle", "MG90S", False), ("dino", "MG90S", False)):      # the crab walks to its left
                with self.subTest(name):
                    xml = str(ROOT / "gallery" / name / "robot.xml")
                    self.assertEqual(w.scissors(w.load_robot(xml, servo_name=servo)), flat)
                    out = run("check", xml, "--servo", servo, "-o", f"{t}/x.png", "--threads", "2")[1]
                    self.assertEqual("no foot can step sideways" in out, flat, out)
        page = (ROOT / "skills/itwalks/references/robot-json.md").read_text(encoding="utf-8")
        self.assertIn("## Which legs can turn\n", page)                # `check` and SKILL.md send people there

    def test_they_learn_to_turn_on_the_spot(self):
        """Until 0.2 nearly none of them did. A few rounds of the search are enough here. It is partly luck, and another system rounds other numbers: so up to four walks."""
        legs = [dict(name=n, mirror=True, at=[x, .04, 0], links=[dict(axis="pitch", to=[-.025, .03, -.03], range=[-40, 40], radius=.006),
                                                                  dict(axis="pitch", to=[.025, .03, -.055], range=[-40, 40], radius=.005, foot=dict(shape="sphere", radius=.008))]) for n, x in (("fore", .06), ("hind", -.06))]
        r = w.Robot(dict(name="flat", servo="MG90S", body=[dict(shape="box", size=[.16, .07, .035], mass=.15)], limbs=legs))
        for seed in range(4):
            g = w.train(r, 3000, False, seed, 4, log=QUIET)
            with unittest.mock.patch.object(w, "STEER", dict(w.STEER, spot=25, both=15)):
                d = w.learn_steering(r, g, threads=4, log=QUIET)
            if d["turn_rate"] > 5:
                break
        self.assertGreater(d["turn_rate"], 5)
        self.assertEqual(d["side"], 0)
        g = dict(g, drive=d)
        self.assertGreaterEqual(w.test_ride(r, g, threads=4, n=32, seconds=10.0)["upright"], 29)
        self.assertIn(" on the spot, hardly while it walks", w.steer_text(dict(steering=dict(d, curve_rate=.5, rides=64, upright=64))))
        self.assertNotIn("hardly", w.steer_text(dict(steering=dict(d, curve_rate=5, rides=64, upright=64))))

    def test_who_learns_to_turn_by_slipping(self):
        """The search takes minutes: not for legs that can step sideways, nor where the feet stand far apart along the way and close across it."""
        def body(hip, legs=("fore", "hind")):
            x = dict(zip(legs, np.linspace(hip, -hip, len(legs))))
            return w.Robot(dict(name="flat", servo="MG90S", body=[dict(shape="box", size=[2 * hip + .04, .07, .035], mass=.15)], limbs=[
                dict(name=n, mirror=True, at=[x[n], .04, 0], links=[dict(axis="pitch", to=[-.025, .0075, -.03], range=[-40, 40], radius=.006),
                                                                   dict(axis="pitch", to=[.025, .0075, -.055], range=[-40, 40], radius=.005, foot=dict(shape="sphere", radius=.008))]) for n in legs]))
        def first(text):                                    # it says so before it begins: more is not needed here
            raise EOFError(text)
        for what, r, want in (("a dog", body(.06), True), ("a longer one", body(.09), True), ("too long", body(.12), False), ("six legs", body(.09, ("fore", "mid", "hind")), False), ("spider8", w.load_robot("spider8"), False)):
            with self.subTest(what), self.assertRaises(EOFError) as said:
                w.learn_steering(r, gait_for(r), threads=2, log=first)
            self.assertEqual("one to four" in str(said.exception), want, what)

    def test_a_turn_that_fails_the_exam_is_taken_away(self):
        """Only where the feet slip in a turn: a dog with hips that move sideways keeps it, and the verdict says that it may fall."""
        bad, good = dict(rides=64, upright=50), dict(rides=64, upright=64)
        for name, turns in (("dog8", 0), ("dog", 1)):
            with self.subTest(name), unittest.mock.patch.object(w, "test_ride", side_effect=[bad, good]), unittest.mock.patch.object(w, "stop_and_go", return_value=dict(worlds=40, upright=40)):
                r = w.load_robot(name)
                g, d = gait_for(r), drive_for(r)
                steering, stop = w.ride_it(r, g, d, "as before", .1, None)
                self.assertEqual((steering["turn"], g["drive"]["turn"], stop == "as before", steering["upright"]), (turns, turns, not turns, 50 if turns else 64))
                self.assertEqual(bool(np.any(g["drive"]["waves"][2])), bool(turns))
                self.assertEqual(g["drive"]["waves"][:2], d["waves"][:2])
                self.assertNotIn("waves", steering)
        with unittest.mock.patch.object(w, "test_ride", side_effect=[bad, good]), unittest.mock.patch.object(w, "stop_and_go", return_value=dict(worlds=40, upright=40)):
            g, d = gait_for(w.load_robot("dog8")), dict(drive_for(w.load_robot("dog8")), back=0.0, side=0.0)
            w.ride_it(w.load_robot("dog8"), g, d, None, .1, None)
            self.assertFalse(np.any(g["drive"]["waves"]))           # the turn was all it could do: the program will not steer, so the rides must not either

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
        self.assertEqual((p["volts"], p["cells"]), (6, 3))
        self.assertAlmostEqual(p["all_stalled"], 12 * 2.0)
        self.assertEqual((p["walking"], p["peak"]), (6.0, 12.0))
        for k in ("walking", "peak"):                              # nobody agrees what an MG996R draws just to turn
            self.assertLess(p[k + "_range"][0], p[k])
            self.assertGreater(p[k + "_range"][1], p[k])
        self.assertGreaterEqual(p["regulator"], min(p["all_stalled"], p["peak_range"][1]))
        bus = w.power_plan(w.load_robot("dog", servo_name="STS3215"), 6.0, 12.0)
        self.assertEqual(bus["walking_range"], [6.0, 6.0])         # its maker lists one figure
        self.assertGreater(p["watts"], 6.0 * 6)
        self.assertNotIn(500, [x["mah"] for x in p["packs"]])      # it would have to give more than 15C
        self.assertTrue(all(x["c"] <= w.C_RATE for x in p["packs"]))
        self.assertFalse(p["estimated"])
        self.assertTrue(w.power_plan(w.load_robot("dog", servo_name="MG92B"), 6.0, 12.0)["estimated"])

    def test_servo_table_is_believable(self):
        """No servo gives out more power than it takes: some listings do, so their current is raised and called an estimate."""
        for name, s in w.SERVOS.items():
            with self.subTest(name):
                amps, guess = w.stall_amps(s)
                self.assertLess(s["torque"] * s["speed"] / s["volts"] / amps, .86)
                lo, hi = w.idle_share(s)
                self.assertTrue(.03 < lo <= hi < .45, (lo, hi))
        self.assertEqual(w.stall_amps(w.SERVOS["DS3218"]), (3.0, False))
        self.assertEqual(w.stall_amps(w.SERVOS["MG996R"]), (2.0, False))
        self.assertTrue(w.stall_amps(w.SERVOS["DS3225SG"])[1])     # nobody should size a regulator from its 1.6 A
        for name, s in w.SERVOS.items():                           # the most volts a servo may get are known for every one
            limit = w.volts_limit(dict(s, name=name))
            self.assertEqual((limit["basis"], limit["volts"] >= s["volts"]), ("sheet", True), name)

    def test_one_source_for_the_servo_numbers(self):
        """itwalks.py, engine.js, web/servos.json and servos.md all say what servos.json says."""
        done = subprocess.run([sys.executable, str(ROOT / "web/make_servos.py"), "--check"], capture_output=True, text=True)
        self.assertEqual((done.returncode, done.stdout), (0, ""), done.stdout + done.stderr)

    def test_every_servo_number_has_a_source_or_is_an_estimate(self):
        for s in json.loads((ROOT / "skills/itwalks/references/servos.json").read_text(encoding="utf-8"))["servos"]:
            with self.subTest(s["name"]):
                told = {k for x in s["sources"] for k in x["what"]}
                need = {"torque", "speed", "mass", "size", "volts", "stall_amps", "idle"} | {k for k in ("lift", "rated") if k in s} | ({"measured"} if s["measured"] else set())
                self.assertEqual(need - told, set())
                self.assertIsNotNone(s["claimed"])
                for x in s["sources"]:
                    self.assertIn(x["basis"], ("measured", "similar", "listed", "estimate"))
                    self.assertTrue(str(x["url"]).startswith("http") if x["basis"] != "estimate" else "estimate" in x["read"].lower(), x)
                self.assertEqual(s["basis"] in ("listed", "estimate"), s["copies"] == 0)
                basis = {x["basis"] for x in s["sources"] if {"torque", "lift"} & set(x["what"])}
                self.assertIn(s["basis"], basis)
                self.assertEqual(s["kind"] == "bus", "bus" in s)
        spelled = [w.plain(x) for n, s in w.SERVOS.items() for x in {w.plain(y) for y in (n, *s["also"])}]
        self.assertEqual(len(spelled), len(set(spelled)))          # no spelling means two servos

    def test_two_torques(self):
        """What a servo can move is less than what its heat is counted against: the XL430."""
        x = w.SERVOS["XL430-W250"]
        r = w.load_robot("dog", servo_name="xl430")
        i = r.names.index("fore0_L")
        self.assertEqual((r.stall[i], r.full[i]), (x["lift"], x["torque"]))
        np.testing.assert_allclose(r.model.actuator_forcerange[i], [-x["lift"], x["lift"]])
        self.assertAlmostEqual(r.model.dof_damping[r.dadr[i]] * x["speed"], x["lift"], places=6)
        same = w.Robot({**r.source, "servo": dict(x, torque=x["lift"], lift=x["lift"], name="weak")})        # moves the same, but heat counts more
        g = {k: v[None] for k, v in dict(off=np.zeros(r.nu), sin=np.full(r.nu, .1), cos=np.zeros(r.nu), sin2=np.zeros(r.nu), cos2=np.zeros(r.nu), fb=np.zeros((r.nu, 6)), freq=np.array(1.)).items()}
        a, b = w.Sim(r, 2), w.Sim(same, 2)
        A, B = a.run(g, 1.0), b.run(g, 1.0)
        a.close(), b.close()
        np.testing.assert_allclose(A["torque_rms"], B["torque_rms"])
        self.assertLess(A["amps"][0], B["amps"][0])
        weak = w.servo(dict(name="XL430", test="485 g at 10 cm"))  # half of what it should lift: half of both
        self.assertAlmostEqual(weak["lift"], .476, places=3)
        self.assertAlmostEqual(weak["torque"] / x["torque"], weak["lift"] / x["lift"], places=6)
        strong = w.servo(dict(name="XL430", test="1.2 kg at 10 cm"))
        self.assertEqual(strong["torque"], x["torque"])            # a strong lift says nothing about heat

    def test_find_a_servo(self):
        first = lambda t: [(h["name"], h["why"]) for h in w.find_servo(t)][:1]
        for text, name in (("mg995", "MG995"), ("MG 996 R", "MG996R"), ("12x TowerPro mg-996r", "MG996R"), ("Dynamixel XL430-W250-T", "XL430-W250"), ("ds3225 25kg", "DS3225"),
                           ("DS3225SG", "DS3225SG"), ("jx pdi 6221mg", "PDI-6221MG"), ("lx16a", "LX-16A"), ("STS3215 12V", "STS3215-12V"), ("sts3215", "STS3215"), ("sg90", "SG90")):
            self.assertEqual(first(text), [(name, "name")], text)
            self.assertEqual(w.find_servo(text)[0]["servo"], name)
        self.assertEqual([h["name"] for h in w.find_servo("ds32")], ["DS3218", "DS3218 PRO", "RDS3218", "DS3225", "RDS3225", "DS3225SG", "DS3230 PRO", "DS3235", "DS3240"])
        self.assertEqual({h["why"] for h in w.find_servo("ds32")}, {"like"})
        for text in ("20kg", "20 kg cm", "20 kg/cm", "20kg-cm servo", "20kgcm", "20,0 kg.cm", "1.961 Nm", "196.1 N cm", "20"):
            hits = w.find_servo(text)
            self.assertEqual([h["why"] for h in hits], ["below"] * 3 + ["number"], text)
            self.assertEqual(hits[0]["name"], "DS3225")            # gives 19.9
            self.assertAlmostEqual(hits[-1]["servo"]["torque"], 1.961, places=3)
            self.assertIn("20 kg cm", hits[-1]["name"])
        self.assertAlmostEqual(w.Robot(changed(lambda d: d.update(servo=hits[-1]["servo"]))).stall[0], 1.961, places=3)       # it can stand in robot.json
        mine = w.find_servo("it lifted 600 g at 10 cm")
        self.assertEqual([(h["why"], h["servo"]["torque"]) for h in mine], [("test", .5886)])
        tested = w.find_servo("MG996R 600 g at 10 cm")[0]
        self.assertEqual((tested["name"], tested["servo"]["test"]), ("MG996R", "600 g at 10 cm"))
        self.assertAlmostEqual(w.servo(tested["servo"])["torque"], .5886)
        for text in ("", "?", "SG9000", "0 kg", "banana", "x"):
            self.assertEqual(w.find_servo(text), [], text)
        with self.assertRaises(w.Problem):
            w.find_servo("MG996R 60 kg at 10 cm")

    def test_look_a_servo_up(self):
        """`servo NAME`: what an agent asks instead of reading 104 kB of servos.json."""
        code, out, _ = run("servo", "mg 996")
        self.assertEqual(code, 0)
        self.assertRegex(out, r"^MG996R: 9\.8 kg cm, measured on a similar one.* at 6 V")
        self.assertIn("5 V 7.9 kg cm", out)
        self.assertLess(len(out), 2500)
        got = json.loads(run("servo", "AX-12A", "--json")[1])[0]
        self.assertEqual((got["name"], got["why"], got["basis"], got["holds"]), ("AX-12A", "name", "measured", 1.82))
        self.assertTrue(all(x["url"] is None or x["url"].startswith("http") for x in got["sources"]))
        self.assertEqual([x["why"] for x in json.loads(run("servo", "20kg", "--json")[1])][-1], "number")
        code, _, err = run("servo", "MZ996")
        self.assertEqual(code, 2)
        self.assertIn(f"in the table of {len(w.SERVOS)}", err)

    def test_tests_that_differ_are_all_named(self):
        """"1.2 kg cm, measured, 22 copies tested", while 20 of the 22 MG90S had lifted 0.54 or less: the number of copies never stands beside the middle value."""
        rows = {x["name"]: x for x in json.loads((ROOT / "skills/itwalks/references/servos.json").read_text(encoding="utf-8"))["servos"]}
        for name, x in rows.items():
            with self.subTest(name):
                self.assertEqual(x["copies"] > 1, "tests" in x)
                if "tests" in x:
                    gave = [t["torque"] for t in x["tests"]]
                    self.assertEqual(gave, sorted(gave))
                    self.assertAlmostEqual(np.median(gave) / w.moves(w.SERVOS[name]), 1, delta=.02)      # what we count is the middle, as the answer says
                    self.assertEqual(w.SERVOS[name]["tests"], [[t["torque"], t["who"]] for t in x["tests"]])
        with (ROOT / "validation/servos-measured.csv").open(encoding="utf-8") as f:
            lifted = {(x["servo"].partition(" (")[0], x["value"], x["units_tested"]) for x in csv.DictReader(f)}
        self.assertIn(("MG90S", "0.54", "20"), lifted)
        out = run("servo", "MG90S")[1]
        self.assertIn("1.2 kg cm, measured: the middle of 0.5 (20 copies from one shop, 2012), 1.2 (1 copy, 1.0 to 1.5 kg cm) and 1.7 (a shop), at 5 V", out.splitlines()[0])
        self.assertNotIn("copies", json.loads(run("servo", "MG90S", "--json")[1])[0])
        for text in (out, run("servo", "MG90S", "--model")[1], (ROOT / "skills/itwalks/references/servos.md").read_text(encoding="utf-8")):
            self.assertNotIn("22 copies", text)
        self.assertRegex(run("servo", "STS3250")[1], r"^STS3250: 50\.0 kg cm, measured, 1 copy, at 12 V")

    def test_a_servo_without_a_sketch_still_gets_a_parts_list(self):
        r = w.load_robot("dog", servo_name="LX-16A")
        g = dict(gait_for(r), fb=np.zeros((r.nu, 6)).tolist())
        self.assertIn("no sketch for this bus", w.parts(r, g, dict(power=w.power_plan(r, 3., 5.), weights=w.weights(r))))
        with self.assertRaisesRegex(w.Problem, "no Arduino sketch"):
            w.sketch(r, g)
        r = w.Robot(changed(lambda d: d.update(servo=dict(w.SERVOS["LX-16A"], bus="kondo", name="another bus"))))
        text = w.parts(r, g, dict(power=w.power_plan(r, 3., 5.), weights=w.weights(r)))
        self.assertIn("board or adapter for this bus", text)       # not a board for PWM servos
        self.assertNotIn("PCA9685", text)

    def test_my_own_servo_replaces_the_listing(self):
        mg = w.servo("MG996R")
        for text, want in (("600 g at 10 cm", .5886), ("0,6 kg @ 100mm", .5886), ("21.2 oz at 4 in", .599)):
            self.assertAlmostEqual(w.servo_test(text, mg)[0], want, places=2)
        for text, word in (("600 g at 10 cm", "Weaker"), ("950 g at 10 cm", "As good"), ("300 g at 10 cm", "bad copy"), ("1.1 kg at 10 cm", "higher voltage")):
            self.assertIn(word, w.servo_test(text, mg)[1])
        for text in ("6 kg at 10 cm", "6 g at 10 cm", "strong", "600 at 10", ""):
            with self.assertRaises(w.Problem):
                w.servo_test(text, mg)
        src = json.loads((ROOT / "skills/itwalks/robots/dog.json").read_text())
        r = w.Robot({**src, "servo_test": "600 g at 10 cm"})
        self.assertAlmostEqual(r.stall[0], .5886)
        self.assertAlmostEqual(r.mass, w.load_robot("dog").mass)
        np.testing.assert_allclose(r.amps, 2.0)                    # a weak copy does not draw less
        self.assertAlmostEqual(w.Robot({**src, "servo_test": "600 g at 10 cm"}, servo_name="SG90").stall[0], .124)      # another servo: not tested
        self.assertAlmostEqual(w.Robot({**src, "servo_test": "600 g at 10 cm"}, servo_name="mg 996r").stall[0], .5886)       # the same servo, written differently
        self.assertAlmostEqual(w.load_robot("dog", servo_name="SG90", test="350 g at 4 cm").stall[0], .1373, places=3)
        text = w.parts(r, dict(gait_for(r), fb=np.zeros((r.nu, 6)).tolist()), dict(power=w.power_plan(r, 3., 5.), weights=w.weights(r)))
        self.assertIn("Servo test: 600 g at 10 cm", text)
        self.assertIn("| MG996R | 8 cm | 1200 g |", text)          # the weights to try are the listing's, not those of the weak one
        with tempfile.TemporaryDirectory() as t:
            code, out, _ = run("check", "dog", "--servo-test", "600 g at 10 cm", "-o", f"{t}/x.png")
            self.assertIn("61% of the 0.96", out)
            self.assertEqual(run("check", "dog", "--servo-test", "600 kg at 10 cm", "-o", f"{t}/x.png")[0], 2)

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


class Limits(unittest.TestCase):
    """How heavy may it be: only standing, no training."""

    def source(self, name="dog", **k):
        return {**json.loads((ROOT / f"skills/itwalks/robots/{name}.json").read_text()), **k}

    def test_another_weight_without_building_the_robot_again(self):
        for name in ("dog8", "spider", "lizard"):
            r = w.load_robot(name)
            sc = w.Scales(r, 1)
            for total, strength in ((1.6 * r.mass, 1.0), (.95 * r.mass, .5)):
                k = 1 + (total - r.mass) / sc.trunk
                built = w.Robot(w.heavier_trunk(self.source(name), k))
                self.assertAlmostEqual(built.mass, total, delta=.001)
                if strength == 1:
                    quick, _ = sc.weigh(total)
                    self.assertAlmostEqual(quick.mass, total, places=5)
                    self.assertAlmostEqual(quick.eased, built.eased)
                    np.testing.assert_allclose(quick.home, built.home, atol=2e-4)            # the same feet, pulled in as far
                    other = w.Scales(built, 1)
                    (_, a), (_, b) = sc.test([(total, 1.0)]), other.test([(total, 1.0)])
                    other.close()
                    np.testing.assert_allclose(a, b, atol=.02)
            sc.close()

    def test_longer_legs(self):
        dog, lizard = self.source(), self.source("lizard")
        self.assertAlmostEqual(w.leg_length(dog), .03 + math.hypot(.05, .075) + math.hypot(.045, .085))
        long = w.longer_legs(dog, 1.5)
        self.assertAlmostEqual(w.leg_length(long), 1.5 * w.leg_length(dog))
        self.assertEqual((dog["limbs"][0]["links"][1]["to"], long["body"]), ([-.05, 0, -.075], dog["body"]))         # the original is untouched, and so is the trunk
        self.assertEqual(w.longer_legs(lizard, 2)["limbs"][0], lizard["limbs"][0])            # a spine is no leg
        knob = dict(shape="sphere", radius=.01, at=[.045, 0, -.085])
        dog["limbs"][0]["links"][2]["foot"] = knob
        np.testing.assert_allclose(w.longer_legs(dog, 2)["limbs"][0]["links"][2]["foot"]["at"], [.09, 0, -.17])       # the foot stays at the end

    def test_the_limit_agrees_with_the_exam(self):
        r = w.load_robot("dog8")
        sc = w.Scales(r, 2)
        holds, race = sc.limit()
        weak, _ = sc.limit(.5)
        sc.close()
        self.assertLess(race, holds)
        self.assertTrue(.4 * holds < weak < .65 * holds)
        for k, good in ((.88, True), (1.15, False)):
            s = standing(w.Robot(w.sized(self.source("dog8"), total=k * holds)[0]))
            self.assertEqual(min(s["held_no_grip"], s["held_grip"]) >= .5, good, k)

    def test_the_answer(self):
        seen = []
        out = w.limits(self.source(), "mg 996r", threads=2, progress=seen.append)
        self.assertEqual(set(out), {"servo", "basis", "mass", "leg", "level", "load", "joint", "gets_up", "posts", "says", "max_kg", "copies", "chart"})
        self.assertFalse(out["posts"])
        self.assertEqual((out["servo"], out["basis"], out["level"]), ("MG996R", "similar", "race"))
        self.assertEqual((seen[0]["max_kg"], seen[0]["chart"]), (out["max_kg"], []))          # the answer for this robot comes first
        self.assertEqual([c["strength"] for c in out["copies"]], [1, .7, .5, .3])
        heavy = [c["holds"] for c in out["copies"]]
        self.assertEqual(heavy, sorted(heavy, reverse=True))
        self.assertTrue(5 <= len(out["chart"]) <= 7)
        self.assertAlmostEqual(out["chart"][0]["leg"] / out["leg"], .6, places=2)
        self.assertAlmostEqual(out["chart"][-1]["leg"] / out["leg"], 1.6, places=2)
        for key in ("holds", "race"):
            column = [c[key] or 0 for c in out["chart"]]
            self.assertEqual(column, sorted(column, reverse=True))                            # longer legs never carry more
        self.assertIn(out["max_kg"]["holds"], [c["holds"] for c in out["chart"]])
        self.assertTrue(all(c["bare"] < c["holds"] for c in out["chart"] if c["holds"]))
        self.assertNotRegex(" ".join(out["says"]), "it walks|will walk")
        self.assertEqual([c["leg"] for c in w.limits(self.source(), legs=[.15, .3], threads=2)["chart"]], [.15, .3])

    def test_too_heavy_and_too_weak(self):
        heavy = w.limits(w.sized(self.source(), total=6)[0], legs=[], threads=2)
        self.assertEqual(heavy["level"], "sinks")
        self.assertIn("legs give way", heavy["says"][0])
        weak = w.limits(self.source(), dict(torque=.05, speed=5, mass=.055), legs=[], threads=2)
        self.assertEqual((weak["max_kg"], weak["level"], weak["basis"]), (dict(holds=None, race=None), "sinks", "yours"))
        self.assertIn("cannot hold up", weak["says"][0])
        source, bare = w.sized(self.source(), total=.3)
        self.assertGreater(bare, .8)                                                          # twelve MG996R alone weigh 0.66 kg
        self.assertAlmostEqual(w.Robot(source).mass, bare, delta=.002)
        self.assertIsNone(w.sized(self.source(), total=2, leg=.14)[1])
        self.assertAlmostEqual(w.leg_length(w.sized(self.source(), leg=.14)[0]), .14)

    def test_a_trunk_on_the_floor_is_not_held_up(self):
        """Sesame on legs 40% shorter lies on its belly: before, the floor carried a hundred tons."""
        sc = w.Scales(w.Robot(w.longer_legs(self.source("sesame"), .6)), 2)
        self.assertLess(sc.limit()[0], 40)
        sc.close()

    def test_the_wanted_weight_also_with_a_battery_drawn_as_decoration(self):
        for name in ("sesame", "crab", "dog"):
            self.assertAlmostEqual(w.Robot(w.sized(self.source(name), total=2)[0]).mass, 2, places=4)
        self.assertGreater(w.sized(self.source("sesame"), total=.1)[1], .14)

    def test_legs_out_to_the_side(self):
        """There the length of a leg says little: what counts is how far out the feet stand. Two robots whose builders measured it."""
        ask = lambda *a: json.loads(run("limits", *a, "--json", "--threads", "2")[1])
        far, near = (ask("spider12", "--servo", "SG90", "--weight", ".35", "--feet", x) for x in (".125", ".085"))
        self.assertEqual((far["level"], near["feet"]), ("sinks", .085))                       # it could not get up; with the feet closer, and nothing else changed, it stood
        self.assertNotEqual(near["level"], "sinks")
        self.assertEqual((far["gets_up"], near["gets_up"]), (False, True))                    # and so did it with getting up
        self.assertGreater(near["max_kg"]["holds"], 1.5 * (far["max_kg"]["holds"] or 0))
        self.assertEqual((near["ours"], [c["feet"] for c in near["chart"]] == sorted(c["feet"] for c in near["chart"]), len(near["chart"])), ([], True, 6))
        holds = [c["holds"] or 0 for c in near["chart"]]
        self.assertEqual(holds, sorted(holds, reverse=True))                                  # further out never carries more
        self.assertIn("feet 8.5 cm out", " ".join(near["says"]))
        self.assertNotIn("like posts", " ".join(far["says"]))
        sesame = ask("sesame")                                                                  # its limits are no limits of the servos
        self.assertTrue(sesame["posts"])
        self.assertIn("like posts", " ".join(sesame["says"]))
        self.assertNotRegex(" ".join(sesame["says"]), r"\d+(\.\d+)? kg")
        self.assertIn("balance decides", " ".join(ask("biped")["says"]))
        self.assertTrue(near["link"].endswith("#ask=spider12,SG90,0.35kg,8.5cm+out"), near["link"])
        self.assertEqual(ask("spider8", "--servo", "S3003", "--weight", ".91", "--feet", ".127")["level"], "sinks")
        wide = ask("hexapod", "--servo", "20kg", "--weight", "5", "--feet", ".38")
        self.assertEqual(wide["level"], "sinks")
        self.assertIn("does not get off the floor", " ".join(wide["says"]))

    def test_a_foot_right_under_the_hip_gets_no_kilograms(self):
        """The Otto kind: hip turns, ankle under it. `limits` said that four SG90 hold 61043 kg."""
        otto = {"name": "small", "servo": "SG90", "body": [{"shape": "box", "at": [0, 0, .035], "size": [.069, .069, .069], "mass": .2}], "limbs": [{"name": "leg", "mirror": True, "at": [0, .0255, 0], "links": [
            {"axis": "yaw", "to": [0, 0, -.0325], "range": [-45, 45], "radius": .008},
            {"axis": "roll", "range": [-45, 45], "foot": {"shape": "box", "at": [0, .0105, -.0155], "size": [.064, .042, .004]}}]}]}
        out = w.limits(otto, legs=[], threads=2)
        self.assertGreater(out["max_kg"]["holds"], 50 * out["mass"])                            # else this test shows nothing
        self.assertTrue(out["posts"])
        with tempfile.TemporaryDirectory() as t:
            Path(t, "small.json").write_text(json.dumps(otto), encoding="utf-8")
            code, said, _ = run("limits", str(Path(t, "small.json")), "--power", "4 AA alkaline", "--threads", "2")
        self.assertIn("like posts", said)
        self.assertNotRegex(said, r"hold this robot|worth a try|\d{3,}(\.\d+)? kg")

    def test_the_feet_stay_where_they_are_drawn(self):
        """`_ease` pulls feet in for a robot that is still to be built. For one that stands there it must not."""
        for name in ("hexapod", "spider", "crab", "spider12"):
            src = self.source(name)
            r = w.Robot(w.planted(w.sized(src, total=4 * w.Robot(src).mass)[0]))
            self.assertEqual(r.eased, 0, name)
            self.assertGreater(w.spread(src), .04)
        self.assertEqual((w.spread(self.source("dog")), w.planted(self.source("dog"))), (0, self.source("dog")))
        self.assertEqual(w.feet_at(self.source("dog"), .1), self.source("dog"))
        src = self.source("hexapod")
        for k in (.5, .8, 1.3):
            q = w.feet_at(src, k * w.spread(src))
            self.assertAlmostEqual(w.spread(q), k * w.spread(src), delta=3e-4)
            self.assertAlmostEqual(w.leg_length(q), w.leg_length(src), delta=3e-4)            # only the angles change

    def test_standing_is_not_getting_up(self):
        # the MG996R of a Spot Micro whose builder says that it stands but cannot get up by itself (github.com/mike4192/spotMicro/issues/66), at the 5.3 V he had: 8.4 kg cm
        servo = dict(name="MG996R at 5.3 V", torque=.824, speed=6.2, mass=.055, volts=5.3, amps=1.77)

        def at(kg, name="dog"):
            with unittest.mock.patch.dict(w.LIMITS, copies=(1.0,)):                           # only this robot, not its weak copies
                return w.limits(w.sized(self.source(name, servo=servo), total=kg)[0], legs=[], threads=2)
        light = at(2)
        self.assertTrue(light["gets_up"])
        self.assertNotIn("get up by itself", " ".join(light["says"]))
        heavy, over = at(.95 * light["max_kg"]["holds"]), at(1.1 * light["max_kg"]["holds"])
        self.assertEqual([(x["level"], x["gets_up"]) for x in (heavy, over)], [("doubtful", False), ("sinks", False)])
        self.assertIn("cannot get up by itself", " ".join(heavy["says"]))
        self.assertNotIn("holds this pose", " ".join(over["says"]))                           # what sinks does not stand: one state, one wording
        self.assertIsNone(at(1.2, "biped")["gets_up"])
        for kg in (2.6, 3.4):                                                                 # the exam says the same
            rise = standing(w.Robot(w.sized(self.source("dog8", servo=servo), total=kg)[0]))["rise"]
            self.assertEqual((at(kg, "dog8")["gets_up"], max(rise["slippery"], rise["grippy"]) >= .9), (kg < 3,) * 2)
        spot = at(2.0, "spotmicro")
        self.assertEqual((spot["level"], spot["gets_up"]), ("doubtful", False))                # as he said

    def test_which_servos_to_try_first(self):
        """`motors` and the race do not try all of the table: at most eight that people use and that hold the robot."""
        for name in ("dog", "spider12", "spotmicro"):
            r = w.load_robot(name)
            good, below = w.short_list(r, threads=2)
            with self.subTest(name):
                self.assertTrue(4 <= len(good) <= 8, good)
                self.assertEqual(good, sorted(good, key=lambda n: w.moves(w.SERVOS[n])))
                bus = bool(r.servos[r.names[0]].get("bus"))                                 # a bus servo needs another board: the kind that the robot has counts three times
                used = lambda n: w.SERVOS[n]["seen"] * (3 if bool(w.SERVOS[n].get("bus")) == bus else 1)
                least = min(map(used, good))
                better = [n for n in w.SERVOS if used(n) > least and n not in good]
                for n in good + better:                                                    # it holds the robot, and none that people use more was left out without a reason
                    sc = w.Scales(w.Robot(r.source, servo_name=n), 2)
                    ok, load = sc.test([(sc.r.mass, 1.0)])
                    sc.close()
                    self.assertEqual(bool(ok[0]) and load[0].max() <= w.EXAM["hot"], n in good, n)
                if below:
                    self.assertLess(w.moves(w.SERVOS[below]), w.moves(w.SERVOS[good[0]]))
        self.assertIn("MG996R", w.short_list(w.load_robot("dog"), threads=2)[0])
        self.assertEqual(run("motors", "dog", "--servos", "banana")[0], 2)

    def test_a_tested_servo_is_a_weak_copy(self):
        text = f"{round(.5 * .96 / 9.81 * 1e4)} g at 10 cm"
        a = w.limits(self.source(), w.servo_from_text("MG996R " + text), legs=[], threads=2)
        b = w.limits(self.source(), legs=[], threads=2)["copies"][2]
        self.assertEqual(a["basis"], "yours")
        self.assertAlmostEqual(a["max_kg"]["holds"] / b["holds"], 1, delta=.15)               # not equal: a copy keeps the friction and damping of the strong servo, as in the exam

    def test_the_command(self):
        code, out, err = run("limits", "hexapod12", "--servo", "sg90", "--weight", "0.6", "--json", "--threads", "2")
        got = json.loads(out)
        self.assertEqual((code, got["servo"], got["mass"], got["ours"]), (0, "SG90", .6, ["feet"]), err)
        self.assertEqual(got["servo_numbers"]["basis"], "measured")
        self.assertTrue(got["servo_numbers"]["sources"][0]["url"].startswith("https://"))     # whoever passes it on can say where it comes from
        self.assertIn("ours, not yours", " ".join(got["says"]))
        self.assertGreater(got["power"]["stall"], got["power"]["peak"][1])
        code, out, _ = run("limits", "dog12", "--json", "--threads", "2")
        got = json.loads(out)
        self.assertEqual(got["ours"], ["weight", "leg length"])
        self.assertTrue(.03 < got["lever"] < .06)
        self.assertIn("counts on its stance", " ".join(got["says"]))
        self.assertTrue(got["link"].endswith("#ask=dog12,MG996R"), got["link"])
        self.assertAlmostEqual(got["leg"], .186, places=3)                                    # upper plus lower leg, as people measure: the piece that goes out to the side is not counted
        code, out, _ = run("limits", "dog", "--leg", ".14", "--weight", "2", "--json", "--threads", "2")
        got = json.loads(out)
        self.assertEqual((got["leg"], got["ours"]), (.14, []))
        self.assertTrue(got["link"].endswith("#ask=dog12,MG996R,2kg,16.3cm"), got["link"])    # a link counts every link of the leg
        got = json.loads(run("limits", "hexapod", "--servo", "mg90s", "--json", "--threads", "2")[1])
        self.assertTrue(.5 < got["mass"] < .8 and .05 < got["feet"] < .07, (got["mass"], got["feet"]))            # nobody puts nine-gram servos into a robot of that size
        got = json.loads(run("limits", "dog", "--servo", "ds3218", "--weight", "6.5", "--json", "--threads", "2")[1])
        self.assertEqual((got["level"], got["at_5_volts"]["level"]), ("doubtful", "sinks"))
        self.assertIn("On 5 V it sinks", " ".join(got["says"]))
        code, out, _ = run("limits", "spotmicro", "--json", "--threads", "2")
        got = json.loads(out)
        self.assertEqual((got["ours"], got["level"]), ([], "doubtful"))                       # its size is published, not ours
        self.assertIn("fall when they walk", got["published"]["builders"][0]["says"])
        code, out, _ = run("limits", "dog", "--servo", "20kg", "--weight", ".3", "--threads", "2")
        self.assertEqual(code, 0)
        self.assertIn("not possible", out)
        self.assertIn("Only standing was simulated", out)
        for args, word in ((("--servo", "banana"), "unknown servo"), (("--servo", "ds32"), "DS3218"), (("--leg", "14"), "meters"), (("--weight", "900"), "kilograms"), (("--feet", ".1"), "legs under the body")):
            code, _, err = run("limits", "dog", *args)
            self.assertEqual(code, 2)
            self.assertIn(word, err)

    def test_the_sum_by_hand(self):
        """The sum of anybody who asks how many kg cm it needs, done here on paper: 2 kg, half of it on one foot, 9 cm out: 9 kg cm. Eight legs: a quarter."""
        ask = lambda *a: json.loads(run("limits", *a, "--json", "--threads", "2")[1])
        got = ask("hexapod", "--servo", "MG996R", "--weight", "2", "--feet", ".09")
        self.assertEqual({k: got["by_hand"][k] for k in ("foot", "arm", "needs", "servo", "times")}, dict(foot=1, arm=.09, needs=9, servo=9.8, times=1.1))
        self.assertIn("Aim for 2 to 3 times", " ".join(got["says"]))
        self.assertEqual(got["weighs"]["servos"], .99)                                        # 18 x 55 g: whoever hoped for 1.5 kg in all sees it
        self.assertIn("the 18 servos weigh 0.99 kg", " ".join(got["says"]))
        eight = ask("spider", "--servo", "MG996R", "--weight", "4", "--feet", ".09")["by_hand"]
        self.assertEqual((eight["foot"], eight["needs"]), (1, 9))
        self.assertIsNone(ask("biped")["by_hand"])                                            # there balance decides
        self.assertIsNone(ask("sesame")["by_hand"])                                           # legs like posts have no lever

    def test_a_no_says_what_to_change_and_the_change_holds(self):
        ask = lambda *a: json.loads(run("limits", *a, "--json", "--threads", "2")[1])
        args = ("spider12", "--servo", "SG90", "--weight", "0.45")
        bad = ask(*args, "--feet", "0.085")
        self.assertEqual(bad["level"], "sinks")
        change = {(x["change"], x.get("then")): x for x in bad["change"]}
        feet = change["feet", "doubtful"]["to"]
        self.assertIn(ask(*args, "--feet", str(feet))["level"], ("doubtful", "race"))         # what it advises comes back better
        self.assertTrue(change["feet", "race"]["to"] < feet < .085)
        self.assertLessEqual(change["weight", "race"]["to"], bad["max_kg"]["race"])
        servo = change["servo", None]
        self.assertAlmostEqual(servo["to"], 2 * bad["by_hand"]["needs"], delta=.11)
        for name in servo["names"]:
            self.assertGreaterEqual(w.moves(w.SERVOS[name]) / w.KG_CM, servo["to"])
        self.assertEqual(ask("dog", "--servo", "DS3218", "--weight", "2", "--leg", ".14")["change"], [])               # nothing to repair

    def test_several_servos_at_once(self):
        code, out, err = run("limits", "hexapod12", "--servo", "SG90, MG996R 1,5 kg at 5 cm or DS3218", "--weight", "1.2", "--feet", ".07", "--json", "--threads", "2")
        self.assertEqual(code, 0, err)
        rows = json.loads(out)["compare"]
        self.assertEqual([(x["servo"], x["kg_cm"], x["mass"], x["feet"]) for x in rows], [("SG90", 1.3, 1.2, .07), ("MG996R", 7.5, 1.2, .07), ("DS3218", 17, 1.2, .07)])
        self.assertEqual([x["times"] for x in rows], sorted(x["times"] for x in rows))
        alone = json.loads(run("limits", "hexapod12", "--servo", "DS3218", "--weight", "1.2", "--feet", ".07", "--json", "--threads", "2")[1])
        self.assertEqual((rows[2]["max_kg"], rows[2]["level"], rows[2]["times"]), (alone["max_kg"], alone["level"], alone["by_hand"]["times"]))
        code, out, _ = run("limits", "spider8", "--servo", "SG90, MG996R", "--threads", "2")
        self.assertEqual(code, 0)
        self.assertIn("Not the same robot in every line", out)
        self.assertEqual(w.servos_asked("SG90,20kg; MG90S vs MG995"), ["SG90", "20kg", "MG90S", "MG995"])

    def test_what_it_carries_and_where_the_file_is_not_read(self):
        ask = lambda *a: json.loads(run("limits", *a, "--json", "--threads", "2")[1])
        got = ask("hexapod", "--servo", "MG996R", "--weight", "2", "--feet", ".08", "--carry", ".2")
        self.assertEqual((got["mass"], got["ours"]), (2.2, []))
        self.assertIn("2.2kg,8cm+out", got["link"])
        self.assertIn("middle of the body", " ".join(got["says"]))
        empty = ask("dog", "--servo", "MG996R")
        self.assertAlmostEqual(ask("dog", "--servo", "MG996R", "--carry", "1")["mass"], empty["mass"] + 1, places=2)
        with tempfile.TemporaryDirectory() as t:
            code, _, err = run("limits", urdf(t), "--servo", "MG996R")
        self.assertEqual(code, 2)
        self.assertIn("exam FILE", err)                          # not "say which servo", which was given
        self.assertIn("nearest built-in body", err)

    def test_the_test_of_one_servo_is_written_out(self):
        got = json.loads(run("limits", "dog", "--servo", "MG996R", "--json", "--threads", "2")[1])["test_one"]
        arm, grams = float(re.search(r"at (\d+) cm: it should lift", got)[1]), float(re.search(r"Hang (\d+) g", got)[1])
        self.assertAlmostEqual(arm * grams / 1000, 9.8, delta=.3)
        self.assertRegex(got, r"10 minutes.*--servo \"MG996R \d+ g at \d+ cm\"")
        self.assertIsNone(json.loads(run("limits", "dog", "--servo", re.search(r'--servo "(.*?)"', got)[1], "--json", "--threads", "2")[1])["test_one"])       # and its answer can be given back

    def test_quick_power(self):
        r = w.load_robot("dog")
        p = w.quick_power(r, threads=2)
        self.assertEqual((p["volts"], p["stall"], p["cells"]), (6, 24.0, 3))
        self.assertTrue(0 < p["stand_range"][0] < p["stand_range"][1] == p["stand"] <= p["walk"][0] < p["walk"][1] < p["stall"])
        far = w.quick_power(w.sized(self.source(), total=3)[0], threads=2)
        self.assertGreater(far["stand"], 1.8 * p["stand"])                                    # it grows with the load
        numbers = {k: v for k, v in w.SERVOS["STS3215"].items() if k != "bus"}
        pwm, bus = (w.quick_power(self.source(servo=s), threads=2) for s in (numbers, dict(numbers, bus="feetech")))
        self.assertAlmostEqual((pwm["stand"] - .3) / (bus["stand"] - .3), 1 / .7, delta=.05)  # the same servo, but its kind holds with less; 0.3 A without load
        self.assertTrue(p["walk"][1] <= p["peak"][1] <= p["stall"])
        self.assertGreaterEqual(p["regulator"], p["peak"][1])
        self.assertLess(p["regulator"], .8 * p["stall"])           # not the sum of all blocked servos: that is what sends people away
        self.assertIn("estimate", p["notes"][0].lower())
        self.assertGreater(w.QUICK["walks"], 30)
        self.assertIn("estimate", " ".join(w.quick_power(self.source(servo="MG92B"), threads=2)["notes"][1:]))
        self.assertIsNone(w.quick_power(self.source(servo=dict(torque=1, speed=5, mass=.05)), threads=2))       # no volts, no amps


class Supply(unittest.TestCase):
    """What a battery leaves of the servos. web/power.js has the same functions, with tests of its own: here mostly that both say the same."""

    TEXTS = ["4 AA", "4 AA NiMH", "8 AA in two groups", "4 AAA or 9 V block", "9V battery", "2S LiPo 2200 mAh 25C", "2S LiPo without a regulator", "2S LiPo 2200 mAh, 6 V 20 A BEC", "two 18650, 5 A buck set to 5 V",
             "3S LiPo, 9 A buck", "7.2 V NiCd RC pack", "5 V 3 A adapter", "power bank", "from the Uno", "4 AA per 3 servos", "4 AA through a breadboard", "2S LiPo 2200 mAh, 5 V 5 A BEC, on a breadboard",
             "one 18650 with a 5V 2A boost", "LiFe 6.6 V 2000 mAh", "4 AA, then a wall adapter 5 V 3 A", "2x18650 9900mAh", "12 V power bank", "12 V battery", "LiPo", "my cat", "4AA", "8 AA, 4 in series, 2 in parallel", "8 AA 4S2P", "5V 5A BEC, 7.4V LiPo", "3s lipo and a 8A UBEC with a 7.4 V output",
             "4 1.5v AA batteries", "8 cells of 1.2 V 2600mah Recyko Nimh batteries", "Sony 18650 3000mAh x 2", "6V wall power source", "3S LiPo, 5A-rated buck converter", "2x18650 with a DC - DC to stay at 5V", "8 x 1.5volts cells", "2 lithium batteries 2x3.7v", "2S LiPo, buck converter rated up to 20A"]

    def test_what_people_type(self):
        read = lambda t: (lambda f: f and f["read"])(w.find_supply(t))
        self.assertEqual(read("4xAA"), "4 AA alkaline cells, straight to the servos")
        for text, want in (("4AA", "4 AA alkaline cells, straight to the servos"), ("8 AA, 4 in series, 2 in parallel", "2 x 4 AA alkaline cells side by side, straight to the servos"),       # 410141: twelve volts and a red warning came out
                           ("8 AA 4S2P", "2 x 4 AA alkaline cells side by side, straight to the servos"), ("5V 5A BEC, 7.4V LiPo", "2S LiPo, through a BEC 5 V 5 A"), ("3s lipo and a 8A UBEC with a 7.4 V output", "3S LiPo, through a BEC 7.4 V 8 A"),
                           ("8 cells of 1.2 V 2600mah Recyko Nimh batteries", "9.6 V NiMH pack 2600 mAh, straight to the servos"), ("2 lithium batteries 2x3.7v", "2S LiPo, straight to the servos"), ("2S LiPo, buck converter rated up to 20A", "2S LiPo, through a step-down converter 20 A"), ("3S LiPo, 5A-rated buck converter", "3S LiPo, through a step-down converter 5 A")):
            self.assertEqual(read(text), want, text)
        self.assertEqual(read("2s lipo 2200mah with UBEC 5A 6V"), "2S LiPo 2200 mAh, through a BEC 6 V 5 A")
        self.assertEqual(read("2S LiPo, no buck"), "2S LiPo, straight to the servos")         # a regulator that is not there must not make it look safe
        self.assertEqual([x["read"] for x in w.find_supply("4 AA or a 9 V block")["others"]], ["9 V block, straight to the servos"])
        self.assertIn("alkaline", w.find_supply("4 AA")["unsure"][0])
        for text in ("", None, "AA", "LiPo", "12 V battery", "car battery", "batteries", "100 AA"):
            self.assertIsNone(w.find_supply(text), text)

    def test_sums_done_by_hand(self):
        """From the check of the battery part: solved with pencil and bisection, not with this code."""
        v = lambda text, name, n, amps: w.under_load(w.find_supply(text), w.servo(name), n, amps)["volts_at_servo"]
        self.assertAlmostEqual(v("4 AA", "SG90", 12, 2.0), 3.57, delta=.05)
        self.assertAlmostEqual(v("two 18650", "STS3215", 14, 9.8), 5.05, delta=.1)
        self.assertAlmostEqual(v("9 V block", "SG90", 4, .36), 4.91, delta=.05)

    def test_strength_at_other_volts(self):
        """Where somebody measured a servo at several volts, straight lines between these points; else the volts, and above the table half of what they promise."""
        s = dict(volts=6, torque=1.0, speed=6, volts_max=8)
        for at, volts, want in ((None, 3, .5), (None, 7, 1 + .5 / 6), (None, 9, 1 + 1 / 6), ([[4, .5], [6, 1.0], [7, 1.2]], 2, .25), ([[4, .5], [6, 1.0], [7, 1.2]], 5, .75),
                                ([[4, .5], [6, 1.0], [7, 1.2]], 6.5, 1.1), ([[4, .5], [6, 1.0], [7, 1.2]], 12, 1.2 * (1 + .5 / 7))):
            self.assertAlmostEqual(w.strength_at(dict(s, at=at) if at else s, volts), want, places=9, msg=f"{at} at {volts} V")
        self.assertAlmostEqual(w.strength_at(w.servo("MG996R"), 5), .776 / .96)          # one MG995 on a scale: 7.9 kg cm at 5 V, 9.8 at 6
        self.assertAlmostEqual(w.strength_at(w.servo(dict(name="MG996R", test="500 g at 10 cm")), 5), .776 / .96)          # a weak copy loses the same share

    def test_danger_comes_first(self):
        two = w.power_check(w.find_supply("2S LiPo 2200 mAh"), w.servo("MG996R"), 12)
        self.assertEqual(two["verdict"], "danger")
        self.assertIn("8.4 V", two["dangers"][0])
        self.assertIn("fuse", " ".join(two["fix"][:2]))            # whoever reads only two lines still reads about the fire
        self.assertEqual(w.power_check(w.find_supply("4 AA"), w.servo("MG996R"), 12)["verdict"], "no")
        self.assertIn("LiPo needs care", w.power_check(w.find_supply("4 AA"), w.servo("MG996R"), 12)["fix"][1])

    def test_the_page_says_the_same(self):
        """Every text on three servos and two numbers of them, through power.js and through itwalks.py."""
        if not shutil.which("node"):
            self.skipTest("needs node")
        names = ("MG996R", "SG90", "STS3215", "DS3218", "XL330-M288")
        jobs = [[text, name, n] for text in self.TEXTS for name in names for n in (8, 18)]
        quick = lambda n: dict(stand=.1 * n, walk=[.2 * n, .45 * n], peak=[.4 * n, .8 * n], stall=2 * n)
        code = f"""import fs from 'node:fs'
import {{setPower, findSupply, powerCheck, underLoad}} from {json.dumps((ROOT / 'web/power.js').as_uri())}
const [data, servos, jobs] = JSON.parse(fs.readFileSync(0, 'utf8')); setPower(data)
console.log(JSON.stringify(jobs.map(([text, name, n, quick]) => {{ const f = findSupply(text); return f && [f, powerCheck(f, servos[name], n), powerCheck(f, servos[name], n, quick), underLoad(f, servos[name], n, .3 * n, {{wires: {{awg: 22, meters: .3}}}})] }})))"""
        done = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8",
                              input=json.dumps([w.POWER, {n: w.servo(n) for n in names}, [[*j, quick(j[2])] for j in jobs]]))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])

        def same(a, b, at):
            self.assertEqual((type(a) in (int, float), type(b) in (int, float)), (type(a) in (int, float), type(a) in (int, float)), at)
            if isinstance(a, dict):
                self.assertEqual(sorted(a), sorted(b), at)
                [same(a[k], b[k], f"{at} {k}") for k in a]
            elif isinstance(a, list):
                self.assertEqual(len(a), len(b), at)
                [same(x, y, at) for x, y in zip(a, b)]
            elif type(a) in (int, float):
                self.assertAlmostEqual(a, b, places=7, msg=at)
            else:
                self.assertEqual(a, b, at)
        for (text, name, n), page in zip(jobs, json.loads(done.stdout)):
            f, s = w.find_supply(text), w.servo(name)
            ours = f and [f, w.power_check(f, s, n), w.power_check(f, s, n, quick(n)), w.under_load(f, s, n, .3 * n, wires=dict(awg=22, meters=.3))]
            same(ours, page, f"{text}, {n} {name}:")

    def test_the_page_judges_the_same(self):
        """Servos and supply together, `judge` in web/ask.js, for made-up limits: does it sink, go down when it walks, or is a race worth it?"""
        if not shutil.which("node"):
            self.skipTest("needs node")
        jobs, ours = [], []
        for text in self.TEXTS:
            f = w.find_supply(text)
            for name, n in (("MG996R", 12), ("SG90", 18), ("STS3215", 12)) if f else ():
                s, stall = w.servo(name), n * w.stall_amps(w.servo(name))[0]
                quick = dict(stand=.15 * stall, walk=[.2 * stall, .4 * stall], peak=[.3 * stall, .5 * stall], stall=stall)
                c = w.power_check(f, s, n, quick)
                for mass, level in ((1, "race"), (2.1, "doubtful"), (2.9, "doubtful"), (4.5, "sinks")):
                    out = dict(mass=mass, level=level, copies=[dict(strength=k, holds=4 * k, race=2 * k - .3 if k > .3 else None) for k in (1, .7, .5, .3)])
                    jobs.append([out, c])
                    ours.append([f"{text}, {n} {name}, {mass} kg", w.with_supply(out, c)])
        code = f"""import fs from 'node:fs'
import {{judge}} from {json.dumps((ROOT / 'web/ask.js').as_uri())}
console.log(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map(([res, check]) => judge(res, check))))"""
        done = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8", input=json.dumps(jobs))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        for (what, a), b in zip(ours, json.loads(done.stdout)):
            self.assertEqual((a["level"], a["alone"]), (b["id"], b["alone"]), what)
        self.assertEqual({a["level"] for _, a in ours}, {"sinks", "drops", "doubtful", "race"})

    def test_the_number_of_legs_is_the_same_on_the_page(self):
        if not shutil.which("node"):
            self.skipTest("needs node")
        jobs = [[w.load_robot(name).source, n] for name in ("dog", "dog8", "hexapod", "hexapod12", "spider", "spider12", "crab") for n in (2, 3, 4, 5)]
        code = f"""import fs from 'node:fs'
import {{derive, neutral}} from {json.dumps((ROOT / 'web/body.js').as_uri())}
console.log(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map(([r, n]) => derive(r, {{...neutral(r), pairs: n}}))))"""
        done = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8", input=json.dumps(jobs))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        for (src, n), page in zip(jobs, json.loads(done.stdout)):
            self.assertEqual(w.with_legs(src, n), page, f"{src['name']} on {2 * n} legs")
        r = w.load_robot("spider-4legs")
        self.assertEqual((r.name, r.nu, len(r.feet)), ("spider-4legs", 12, 4))
        for name in ("spider-7legs", "lizard-4legs", "nobody-4legs"):
            with self.assertRaises(w.Problem):
                w.load_robot(name)

    def test_the_page_has_the_same_bodies_and_stances(self):
        """Every body of the page: the same drawing here, and the same feet when somebody says how far out they stand."""
        if not shutil.which("node"):
            self.skipTest("needs node")
        code = f"""import {{BODIES}} from {json.dumps((ROOT / 'web/ask.js').as_uri())}
import {{spread, feetAt, planted, measure, fitted}} from {json.dumps((ROOT / 'web/body.js').as_uri())}
console.log(JSON.stringify(BODIES.map(({{id, robot: r}}) => [id, r, spread(r), planted(r), [.2, .5, .8, 1.3, 1.6, 2.5].map(k => feetAt(r, k * spread(r))), [measure(r).leg, measure(r).all], fitted(r, 'SG90'), fitted(r, 'MG996R')])))"""
        done = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        bare = lambda r: {k: v for k, v in r.items() if k in ("servo", "body", "limbs")}      # name, words and color may differ
        for name, r, out, still, moved, leg, small, big in json.loads(done.stdout):
            with self.subTest(name):
                self.assertEqual(bare(w.load_robot(name).source), bare(r))
                self.assertAlmostEqual(w.spread(r), out, places=9)
                self.assertEqual(w.planted(r), still)
                np.testing.assert_allclose([w.upper_lower(r), w.leg_length(r)], leg, atol=1e-9)
                self.assertEqual((w.fitted(r, "SG90"), w.fitted(r, "MG996R")), (small, big))
                for k, page in zip((.2, .5, .8, 1.3, 1.6, 2.5), moved):
                    self.assertEqual(w.feet_at(r, k * out), page, k)

    def test_a_link_opens_the_same_question_on_the_page(self):
        if not shutil.which("node"):
            self.skipTest("needs node")
        asked = [("dog", "MG996R", 2, .14, "4 AA", None), ("hexapod", "20kg", None, .38, None, None), ("spider12", "MG996R 600 g at 10 cm", .9, None, "2S LiPo 2200 mAh 25C, 6 V 10 A BEC", None),
                 ("spider8", "S3003", .91, None, "6 V NiMH 2000 mAh", .127), ("dog-6legs", "sg90", None, None, None, None), ("sesame", "MG90S", None, None, "two 18650, 5 A buck", None), ("hexapod-8legs", "ds3218", 3.25, None, None, None),
                 ("dog8", "DS3218 PRO", 1.5, None, "4 AA", None)]
        links = [w.ask_link(w.load_robot(n).name, w.servo(w.servo_from_text(s)), kg, leg, power, feet) for n, s, kg, leg, power, feet in asked]
        self.assertTrue(links[0].endswith("/#ask=dog12,MG996R,2kg,14cm,4+AA"), links[0])
        self.assertTrue(links[2].endswith("/#ask=spider12,MG996R@61%,0.9kg,,2S+LiPo+2200+mAh+25C%2C+6+V+10+A+BEC"), links[2])
        code = f"""import fs from 'node:fs'
import {{readAsk, BODIES}} from {json.dumps((ROOT / 'web/ask.js').as_uri())}
console.log(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map(h => readAsk(h.slice(h.indexOf('#')), [...BODIES.map(b => b.id), 'sesame', 'spotmicro']))))"""
        done = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8", input=json.dumps(links))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        got = json.loads(done.stdout)
        self.assertFalse([x for x in links if " " in x])           # a link with a space breaks in a forum
        self.assertEqual([q["out"] for q in got], [False, False, False, True, False, False, False, False])
        self.assertEqual([(q["body"], q["legs"], q["total"], q["leg"], q["supply"]) for q in got],
                         [("dog12", None, 2, .14, "4 AA"), ("hexapod18", None, None, .38, ""), ("spider12", None, .9, None, "2S LiPo 2200 mAh 25C, 6 V 10 A BEC"), ("spider8", None, .91, .127, "6 V NiMH 2000 mAh"),
                          ("dog12", 6, None, None, ""), ("sesame", None, None, None, "two 18650, 5 A buck"), ("hexapod18", 8, 3.25, None, ""), ("dog8", None, 1.5, None, "4 AA")])
        self.assertEqual([(q["servo"]["name"], q["strength"]) for q in got if q["servo"]][:3] + [got[-1]["servo"]["name"]], [("MG996R", 1), ("20 kg cm servo", 1), ("MG996R", .61), "DS3218 PRO"])

    def test_the_battery_decides_whether_it_stands(self):
        dog = w.load_robot("dog")
        weak, good, off = (w.limits_fed(dog, w.find_supply(t), legs=[], threads=2) for t in ("4 AA", "2S LiPo 2200 mAh, 6 V 20 A BEC", "power bank"))
        self.assertEqual((weak["level"], good["level"], off["level"]), ("sinks", "race", "sinks"))
        self.assertEqual((weak["supply"]["alone"], weak["supply"]["verdict"], good["supply"]["verdict"]), ("race", "no", "ok"))
        self.assertIn(weak["supply"]["level"], ("sinks", "drops"))
        self.assertEqual(weak["max_kg"], good["max_kg"])           # the limits are those of the servos
        self.assertEqual(set(weak) - set(w.limits(dog, legs=[], threads=2)), {"power", "supply"})
        a, b = weak["supply"]["walk"]["volts"]
        self.assertLess(a + .5, b)                                 # a range, never one exact number
        self.assertRegex(w.supply_says(weak["supply"])[0], r"[\d.]+ to [\d.]+ V reach the servos")
        self.assertEqual((off["supply"]["most"]["stand"]["shuts_down"], off["supply"]["most"]["stand"]["volts"], off["supply"]["walk"]["shuts_down"]), (True, None, True))       # it switches off: nobody knows the volts
        self.assertIn("gives up", w.supply_says(off["supply"])[0])
        self.assertNotIn(" V reach", w.supply_says(off["supply"])[0])
        for x in (weak, good, off):
            says = " ".join(w.limits_tell(dict(x, lever=.04), 12, 4.8, .9, 4))
            self.assertNotRegex(says, "(?<![Ww]hen )it walks|will walk")
            self.assertIn("standing still", says)

    def test_hexapod_that_sank_on_four_cells(self):
        """18 MG996R on 4 AA, put down in its standing pose: "the servos complain as it slowly lowers to the floor" (robotics.stackexchange.com/q/14814)."""
        with unittest.mock.patch.dict(w.LIMITS, copies=(1.0, .5)):
            hexapod, dog = (w.limits_fed(w.with_servo(w.load_robot(n).source, "MG996R"), w.find_supply("4 AA"), legs=[], threads=2)["supply"] for n in ("hexapod", "dog"))
        self.assertEqual((hexapod["level"], hexapod["bad_example"], hexapod["alone"]), ("drops", "sinks", "race"))      # two others stood on a supply that was too weak to walk: 1409596 and 538938
        self.assertEqual(dog["level"], "drops")                    # twelve ask for less: it stands, and goes down when it walks

    def test_one_voltage_to_buy(self):
        """A servo's numbers are for 4.8 V, and it gets 6: then its strength and its blocked amps change, and that is said."""
        s = dict(name="a servo", volts=4.8, volts_max=6.6, torque=.8, speed=6, amps=1.6)
        got = w.to_buy(s, dict(regulator=17, stall=19.2))
        self.assertEqual((got["volts"], got["amps"]), (6, 17))
        self.assertIn("10% stronger than at 4.8 V, and stalled they pull up to 24 A", got["note"])
        got = w.to_buy(s, dict(regulator=17, stall=19.2), dict(fix=["Use a BEC or converter that gives 5 V and 20 A for long."]))
        self.assertEqual((got["volts"], got["amps"], got["note"]), (5, 20, ""))                # the advice about the supply names the same numbers
        self.assertEqual(w.to_buy(dict(s, volts=7.4, volts_max=8.4), dict(regulator=9, stall=20))["volts"], 7.4)

    def test_a_servo_without_volts_is_no_all_clear(self):
        src = {**w.load_robot("dog8").source, "servo": dict(torque=1, speed=5, mass=.05)}
        out = w.limits_fed(src, w.find_supply("2S LiPo"), legs=[], threads=2)
        self.assertIsNone(out["supply"]["verdict"])
        self.assertIn("not an all-clear", w.limits_tell(dict(out, lever=.04), 8, None, .4, 4)[0])

    def test_the_command(self):
        code, out, err = run("limits", "dog", "--power", "4AA", "--json", "--threads", "2")
        got = json.loads(out)
        self.assertEqual((code, got["level"], got["supply"]["read"]), (0, "sinks", "4 AA alkaline cells, straight to the servos"), err)
        self.assertIn(f"gives {got['buy']['volts']:g} V and {got['buy']['amps']:g} A", got["supply"]["fix"][0])        # one voltage and one current, not two
        self.assertNotIn("why", got["supply"])                      # it names one exact number of volts
        self.assertTrue(got["link"].endswith("#ask=dog12,MG996R,,,4+AA"), got["link"])
        code, out, _ = run("limits", "dog", "--power", "2S LiPo", "--threads", "2")
        self.assertIn("DO NOT CONNECT", out)
        code, _, err = run("limits", "dog", "--power", "12 V battery")
        self.assertEqual(code, 2)
        self.assertIn("not an all-clear", err)

    def test_one_battery_for_each_half(self):
        ask = lambda *a: json.loads(run("limits", "hexapod", "--servo", "MG996R", "--weight", "2.2", "--power", "3S LiPo 2200 mAh 25C, 6 V 10 A BEC", *a, "--json", "--threads", "2")[1])
        all_, half = ask(), ask("--count", "9")
        self.assertEqual((all_["supply"]["count"], half["supply"]["count"]), (18, 9))
        self.assertAlmostEqual(half["supply"]["walk"]["amps"], all_["power"]["walk"][0] / 2, delta=.05)
        self.assertEqual(half["power"], all_["power"])           # the robot stays the same, only this supply feeds half of it
        self.assertLess(half["buy"]["amps"], all_["buy"]["amps"])
        self.assertIn("hexapod18-9servos", half["link"])
        self.assertIn("9 of the 18 servos", " ".join(half["says"]))
        self.assertIn("Only the servos are counted", " ".join(all_["says"]))                  # an "ok" says nothing about a Raspberry Pi on the same wires
        low, high = half["supply"]["minutes"]
        self.assertTrue(half["supply"]["most"]["walk"]["minutes"][0] <= low + .5 and high >= half["supply"]["walk"]["minutes"][1] - .5)
        for args in (("--count", "9"), ("--count", "19", "--power", "4 AA")):
            code, _, err = run("limits", "hexapod", *args)
            self.assertEqual(code, 2)
            self.assertIn("--count", err)

    def test_supplies_to_choose_from(self):
        """For whoever wants no LiPo. Each passes the check when it is asked for by itself, and none is a danger."""
        for robot, servo in (("hexapod", "MG996R"), ("spider12", "SG90"), ("dog", "STS3215-12V")):
            out = json.loads(run("limits", robot, "--servo", servo, "--json", "--threads", "2")[1])
            self.assertGreater(len(out["supplies"]), 2, servo)
            self.assertTrue(any("LiPo" not in x["supply"] for x in out["supplies"]), servo)
            for x in out["supplies"]:
                c = w.power_check(w.find_supply(x["supply"]), w.servo(servo), out["servos"], out["power"])
                self.assertEqual((c["verdict"], c["dangers"]), (x["verdict"], []), x)
                self.assertIn(x["verdict"], ("ok", "tight"))


class Faults(unittest.TestCase):
    """It is built, and it misbehaves. web/diagnose.js has the same causes and texts, with tests of its own (the solved cases too): here that both say the same, and what the command adds."""

    def ask(self, *args):
        code, out, err = run("diagnose", *args, "--json")
        self.assertEqual((code, err), (0, ""), args)
        return json.loads(out)

    def test_the_page_finds_the_same(self):
        """Some thousand questions: every symptom and supply, several servos, limits and answers. Causes, order, texts and the next question have to be equal."""
        if not shutil.which("node"):
            self.skipTest("needs node")
        rng, jobs, ours = np.random.default_rng(5), [], []
        pick = lambda *x: x[rng.integers(len(x))]
        names = ("MG996R", "SG90", "STS3215", "DS3225", None)
        texts = [t for t in Supply.TEXTS if w.find_supply(t)] + ["3S LiPo 2200 mAh 25C", "4 AA through the Arduino", "2S LiPo, 10 A BEC, breadboard", "2S LiPo 5000 mAh 30C, 6 V 20 A buck", "5 V 30 A adapter", None]
        words = lambda text, P: w.rough(text, w.moment_in(text, P))
        for text in texts:
            for name in names:
                n, sup, s = int(pick(4, 8, 12, 18)), w.find_supply(text) if text else None, name and w.servo(name)
                a, k = .1 * n, pick(1, 1.5)
                quick = pick(None, dict(stand=a, stand_range=[a / 2, a], walk=[2 * a, 3 * a], peak=[3 * a, 5 * a], stall=8 * a, regulator=1))
                c = w.power_check(sup, s, n, w.for_count(quick, k)) if sup and s else None
                P = c and {**c, **c["most"]}
                for i in range(12):
                    volts = lambda: pick(None, None, 0, 6, float(rng.integers(100, 900)) / 100, float(rng.integers(10, 130)) / 10)
                    L = pick(None, *(dict(level=v, load=pick(None, round(rng.random(), 3)), mass=pick(None, round(3 * rng.random() + .1, 3)), leg=pick(None, .14), max_kg=pick(None, dict(holds=None), dict(holds=1.234))) for v in ("sinks", "doubtful", "race")))
                    f = {q: volts() for q in ("volts_rest", "volts_standing", "volts_battery")} | {q: pick(None, True, False) for q in ("lifted_ok", "alone_ok", "swap_follows", "touch_stops", "brain_ok", "at_once", "weight_known", "leg_known")}
                    f = {**{q: v for q, v in f.items() if i % 2 or rng.random() < .3}, "skip": [q for q in w.ASK if rng.random() < .2]}
                    symptom = list(w.SYMPTOMS)[i % 6]
                    jobs.append([symptom, s, n, text, quick, k, L, f])
                    about = dict(limits=L, power=P, facts=dict(f, servo=s, supply=sup))
                    ours.append([[dict(x, why=words(x["why"], P)) for x in w.diagnose(symptom, **about)], w.next_question(symptom, **about), c and w.rough(c["why"], c["most"]["walk"])])
        urls = {k: json.dumps((ROOT / f"web/{k}.js").as_uri()) for k in ("power", "diagnose", "ask")}
        code = f"""import fs from 'node:fs'
import {{setPower, findSupply, powerCheck}} from {urls['power']}
import {{SYMPTOMS, CONFIRMED, diagnose, nextQuestion}} from {urls['diagnose']}
import {{rough, forCount}} from {urls['ask']}
const [data, jobs] = JSON.parse(fs.readFileSync(0, 'utf8')); setPower(data)
const moment = (text, c) => {{ const v = /about ([\\d.]+) V reach/.exec(text || '')?.[1]; return v && c ? [c.most.stand, c.most.walk, c.start_up].find(u => Math.abs(u.volts_at_servo - v) < .06) : null }}      // as in lab.js
console.log(JSON.stringify([SYMPTOMS, CONFIRMED, jobs.map(([symptom, servo, count, text, quick, k, limits, f]) => {{
  const supply = text ? findSupply(text) : null, c = supply && servo ? powerCheck(supply, servo, count, forCount(quick, k)) : null, q = {{symptom, limits, power: c && {{...c, ...c.most}}, facts: {{...f, servo, supply}}}}
  return [diagnose(q).map(d => ({{...d, why: rough(d.why, moment(d.why, c))}})), nextQuestion(q), c && rough(c.why, c.most.walk)] }})]))"""
        done = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8", input=json.dumps([w.POWER, jobs]))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        symptoms, confirmed, answers = json.loads(done.stdout)
        self.assertEqual([[s["id"], s["label"], s["before"]] for s in symptoms], [[k, s["label"], s["before"]] for k, s in w.SYMPTOMS.items()])
        self.assertEqual([[k, *v.items()] for k, v in confirmed.items()], [[k, *v.items()] for k, v in w.CONFIRMED.items()])     # their order counts too
        for job, mine, page in zip(jobs, ours, answers):
            for x in page[0]:                    # the one sentence that speaks of a button of the page
                x["fix"] = x["fix"].replace('"Prove it" below finds', "`walk` finds")
            self.assertEqual(mine, page, job[:1] + job[2:4] + job[6:])
        self.assertGreater(len(jobs), 2000)
        self.assertGreater(sum(a[0][0]["danger"] for a in ours), 300)

    def test_symptoms_in_the_words_of_people(self):
        for want, texts in dict(
                sinks=("sinks", "Collapses", "can't stand up", "it can’t get up", "cannot stand", "does not hold its own weight", "legs give way", "goes down when it walks", "its belly is on the floor", "the legs do not lift it off the ground", "legs won't lift the body"),
                shakes=("jitters", "jittery", "servos twitch randomly", "vibrates", "the servos buzz", "moves by itself", "shakes or twitches"),
                resets=("brownout", "brown-outs", "the Arduino restarts", "ESP32 reboots when the legs move", "shuts down", "servos stop working", "servos don't respond", "nothing moves"),
                hot=("gets hot", "overheats", "smoke", "a burnt servo", "melted plug", "swollen battery", "one servo gets hot", "shakes and gets hot"),
                falls=("falls over", "tips over", "walks badly", "walks in circles", "can't walk", "loses balance", "wobbles when it walks", "falls when it lifts one leg"),
                one_leg=("one-leg", "one leg", "one leg shakes", "the left front leg does not lift", "servo 5 is weak", "one of the legs drags", "front leg moves the wrong way",
                         "the front legs don't lift properly", "drags its feet", "back legs hardly bend when it walks")).items():
            for t in texts:
                self.assertEqual(w.symptom_in(t)[:1], [want], t)
        self.assertEqual(w.symptom_in("jitters and then resets"), ["resets", "shakes"])
        self.assertEqual(w.symptom_in("it shakes but does not get hot"), ["shakes"])
        for t in ("", "sings", "how heavy may it be?"):
            self.assertEqual(w.symptom_in(t), [], t)
        code, _, err = run("diagnose", "--symptom", "sings")
        self.assertEqual(code, 2)
        self.assertIn("sinks or cannot get up", err)

    def test_danger_comes_before_the_causes(self):
        lipo = self.ask("--servo", "MG996R", "--count", "12", "--power", "2S LiPo 2200 mAh 25C", "--symptom", "gets hot")
        self.assertRegex(lipo["before"], "^Unplug the battery now")
        self.assertEqual([x["id"] for x in lipo["dangers"]], ["volts"])
        self.assertIn("8.4 V", lipo["dangers"][0]["why"])
        uno = self.ask("--servo", "SG90", "--count", "18", "--power", "USB through the Arduino", "--symptom", "brownout")
        self.assertEqual([x["id"] for x in uno["dangers"]], ["arduino"])
        self.assertIn("leave it off", uno["before"])
        self.assertTrue(all(x["test"].startswith("Only after the danger above is fixed") for x in uno["causes"]))
        self.assertIsNone(uno["question"])                       # what is left to ask needs the power on
        meter = self.ask("--servo", "MG996R", "--volts-rest", "8.2", "--symptom", "hot")                   # nobody told us the battery, but the meter did
        self.assertIn("You measured 8.2 V", meter["dangers"][0]["why"])
        text = run("diagnose", "--servo", "MG996R", "--count", "12", "--power", "2S LiPo 2200 mAh 25C", "--symptom", "gets hot")[1]
        self.assertLess(text.index("BEFORE ANYTHING ELSE"), text.index("DANGER"))
        self.assertLess(text.index("DANGER"), text.index("Then look here"))

    def test_every_question_has_an_option_that_takes_the_answer(self):
        """Ask, answer, ask again, until nothing is left. No question comes twice, and each answer goes in as the last output said."""
        answers = {"--servo": "SG90", "--power": "4 AA NiMH", "--volts-standing": "4.4"}
        for symptom, order in w.ASK_FIRST.items():
            for skip in (False, True):
                args, seen = ["--count", "12", "--symptom", symptom], []
                while (q := self.ask(*args)["question"]) and len(seen) < 9:
                    seen.append(q["fact"])
                    option = q["option"].split()[0]
                    args += q["skip"].split() if skip else [option, answers.get(option, "yes")]
                want = [k for k in order if not k.endswith("_known")]          # without a body, weight and leg say nothing
                if "servo" in want and "supply" in want and not skip and want.index("servo") > want.index("supply"):
                    want.remove("servo")             # a supply is known and the servo is not: whether the volts are a danger comes first
                    want.insert(want.index("supply") + 1, "servo")
                self.assertEqual(seen, want, (symptom, skip))
        spider = self.ask("spider12", "--servo", "SG90", "--symptom", "sinks", "--weight", "0.45", "--power", "4 AA NiMH", "--skip", "volts-standing", "--threads", "1")
        self.assertEqual((spider["question"]["fact"], spider["question"]["option"]), ("leg_known", "--feet METERS"))
        self.assertEqual(spider["limits"]["ours"], ["feet"])
        self.assertIn("feet", spider["limits"])

    def test_what_they_tried_already_moves_down(self):
        first, then = self.ask("--symptom", "one leg"), self.ask("--symptom", "one leg", "--tried", "a new servo")
        self.assertIn("servo", [x["id"] for x in first["causes"]])
        self.assertNotIn("servo", [x["id"] for x in then["causes"]])
        self.assertEqual(len(then["causes"]), 3)
        self.assertIn(next(x["cause"] for x in first["causes"] if x["id"] == "servo"), then["others"])                # it can still be part of it
        self.assertIn("not that alone", " ".join(then["notes"]))
        weak = self.ask("--servo", "MG996R", "--count", "18", "--power", "4 AA", "--symptom", "shakes", "--tried", "new cells")
        self.assertEqual(weak["causes"][0]["id"], "supply")                   # four new AA cells are as weak as the old ones
        self.assertIn("numbers still speak for it", " ".join(weak["notes"]))
        low = self.ask("--servo", "SG90", "--count", "12", "--symptom", "shakes", "--volts-rest", "5", "--volts-standing", "4.4", "--tried", "supply", "--tried", "regulator")
        self.assertNotIn("The same low volts", low["causes"][0]["why"])       # the same as what?
        hot = self.ask("--servo", "MG996R", "--count", "12", "--power", "2S LiPo 2200 mAh 25C", "--symptom", "hot", "--tried", "servo", "--tried", "battery")
        self.assertEqual([x["id"] for x in hot["dangers"]], ["volts"])        # a danger stays on top, whatever they tried
        code, _, err = run("diagnose", "--symptom", "sinks", "--tried", "soup")
        self.assertEqual(code, 2)
        self.assertIn("regulator", err)

    def test_the_servos_are_judged_without_the_battery(self):
        """What a weak battery does is a cause of its own. With the strength that it leaves, the text would be: too heavy at 3.6 kg, they hold 4.6 kg."""
        out = self.ask("dog", "--servo", "MG996R", "--weight", "3.6", "--leg", "0.19", "--power", "4 AA NiMH", "--symptom", "collapses")
        self.assertEqual((out["causes"][0]["id"], out["limits"]["level"]), ("supply", "doubtful"))
        load = next(x for x in out["causes"] if x["id"] == "overload")
        self.assertIn("can hold it, but hardly while walking", load["why"])
        self.assertLessEqual(len(out["causes"]), 3)
        self.assertTrue(out["link"].endswith("#ask=dog12,MG996R,3.6kg,22.1cm,4+AA+NiMH"), out["link"])            # as `limits`: a link counts every piece of the leg

    def test_what_nobody_knows_is_no_all_clear(self):
        out = self.ask("dog", "--power", "2S LiPo 2200 mAh", "--symptom", "resets")                        # our dog has servos, but nobody said that theirs are the same
        self.assertEqual((out["servo"], out["count"], out["supply"]["verdict"], out["question"]["fact"]), (None, 12, None, "servo"))
        self.assertIn("not an all-clear", " ".join(out["notes"]))
        self.assertNotIn("limits", out)
        out = self.ask("--volts-standing", "3.1", "--symptom", "sinks")
        self.assertNotIn("do get their volts", json.dumps(out))
        self.assertIn("--volts-rest", " ".join(out["notes"]))
        out = self.ask("--volts-rest", "8.2", "--symptom", "hot")         # too many for most servos, but which are they?
        self.assertEqual((out["dangers"], out["question"]["fact"]), ([], "servo"))
        self.assertIn("not an all-clear", " ".join(out["notes"]))
        with tempfile.TemporaryDirectory() as t:
            out = self.ask(urdf(t), "--servo", "MG996R", "--power", "4 AA", "--symptom", "sinks")
            self.assertEqual((out["supply"]["verdict"], out["causes"][0]["id"]), ("no", "supply"))
        for args, word in ((("--symptom", "sinks", "--power", "my cat"), "not an all-clear"), (("--symptom", "sinks", "--volts-standing", "41"), "0 to 30"), (("--symptom", "sinks", "--weight", "2"), "nearest"),
                           (("--symptom", "sinks", "--servo", "SG90", "--power", "4 AA"), "--count"), (("--symptom", "sinks", "--skip", "food"), "no such question"), (("dog", "--symptom", "sinks", "--feet", "0.1"), "--leg")):
            code, out, err = run("diagnose", *args)
            self.assertEqual((code, out), (2, ""), args)
            self.assertIn(word, err, args)

    def test_texts_can_be_passed_on(self):
        for args in (("--symptom", "shakes"), ("dog", "--servo", "MG996R", "--count", "18", "--power", "4 AA", "--symptom", "shakes", "--volts-standing", "4.1"), ("sesame", "--symptom", "falls", "--power", "power bank"),
                     ("spider12", "--servo", "SG90", "--feet", "0.125", "--weight", "0.6", "--symptom", "can't stand up"), ("--symptom", "one leg", "--swap-follows", "no")):
            code, text, err = run("diagnose", *args)
            self.assertEqual((code, err), (0, ""), args)
            self.assertNotRegex(text, r"None(?! of)|nan\b|undefined|True|False|\u2014|\u2013|\{|Prove it", args)
            self.assertLessEqual(text.count("Set the multimeter to DC volts, red lead"), 1, args)         # once is enough in one text
            self.assertLessEqual(len(re.findall(r"(?m)^\d\. ", text)), 3, args)
            self.assertIn("We cannot see your robot", text)
        self.assertIn("with its feet 12.5 cm out", run("diagnose", "spider12", "--servo", "SG90", "--feet", "0.125", "--weight", "0.6", "--symptom", "sinks")[1])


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

    def test_a_second_robot_in_the_scene_does_not_stop_us(self):
        """Some files show a transparent copy of the robot beside it, and their standing pose names the joints of both."""
        with tempfile.TemporaryDirectory() as t:
            text = w.load_robot("dog8").spec.to_xml()
            root = ET.fromstring(text)
            world = root.find("worldbody")
            trunk = next(b for b in world.findall("body") if b.find("freejoint") is not None or b.find("joint") is not None)
            ghost = ET.fromstring(ET.tostring(trunk))
            for x in ghost.iter():
                for k in ("name", "childclass"):
                    if k in x.attrib and (k == "name"):
                        x.set(k, "g_" + x.get(k))
                if x.tag == "geom":
                    x.set("contype", "0"), x.set("conaffinity", "0")
            world.append(ghost)
            for k in root.findall("keyframe"):
                root.remove(k)
            m = mujoco.MjModel.from_xml_string(ET.tostring(root, encoding="unicode"))
            key = ET.SubElement(ET.SubElement(root, "keyframe"), "key", name="stand", qpos=" ".join(map(str, m.qpos0)))
            self.assertIsNotNone(key)
            Path(t, "two.xml").write_text(ET.tostring(root, encoding="unicode"))
            self.assertEqual(w.load_robot(str(Path(t, "two.xml")), servo_name="MG90S").nu, 8)

    def test_a_robot_with_meshes_that_collide_can_be_driven_in_the_page(self):
        """Most robots that people publish touch the floor with meshes. The page cannot read files, so their hulls go along in the model."""
        def stl(path, lo, hi):
            c = np.array([[(lo, hi)[i >> k & 1][k] for k in range(3)] for i in range(8)], "<f4")
            f = [(0, 2, 1), (1, 2, 3), (4, 5, 6), (5, 7, 6), (0, 1, 4), (1, 5, 4), (2, 6, 3), (3, 6, 7), (0, 4, 2), (2, 4, 6), (1, 3, 5), (3, 7, 5)]
            path.write_bytes(bytes(80) + len(f).to_bytes(4, "little") + b"".join(bytes(12) + c[list(i)].tobytes() + bytes(2) for i in f))
        with tempfile.TemporaryDirectory() as t:
            stl(Path(t, "trunk.stl"), (-60, -40, 10), (100, 40, 50))              # millimetres, and not around their middle
            stl(Path(t, "shin.stl"), (-5, -8, -70), (9, 8, 0))
            leg = lambda n, x, y: (f'<body name="{n}" pos="{x} {y} .01" euler="0 0 20"><joint name="{n}_hip" axis="0 1 0" range="-60 60"/><inertial pos="-.015 0 -.025" mass=".03" diaginertia=".00001 .00001 .000002"/><geom type="capsule" size=".006" fromto="0 0 0 -.03 0 -.05"/>'
                                   f'<body name="{n}_shin" pos="-.03 0 -.05"><joint name="{n}_knee" axis="0 1 0" range="-60 60"/><inertial pos=".015 0 -.03" mass=".03" diaginertia=".00001 .00001 .000002"/><geom type="mesh" mesh="shin" euler="0 -25 0"/></body></body>')
            Path(t, "robot.xml").write_text('<mujoco model="meshy"><compiler inertiafromgeom="false"/><asset><mesh name="trunk" file="trunk.stl" scale=".001 .001 .001"/><mesh name="shin" file="shin.stl" scale=".001 .001 .001"/></asset><worldbody>'
                                            '<body name="trunk" pos="0 0 .13"><freejoint/><inertial pos=".02 0 .03" mass=".4" diaginertia=".0004 .0008 .0011"/><geom type="mesh" mesh="trunk" group="4"/>'
                                            '<geom name="shell" type="mesh" mesh="trunk" group="1" contype="0" conaffinity="0"/>'
                                            + "".join(leg(n, x, y) for n, x, y in (("FL", .08, .05), ("FR", .08, -.05), ("RL", -.05, .05), ("RR", -.05, -.05))) + '</body></worldbody></mujoco>')
            r = w.load_robot(str(Path(t, "robot.xml")), servo_name="MG90S")
            g = dict(gait_for(r), fb=np.zeros((r.nu, 6)).tolist())
            L = json.loads(json.dumps(w.live(r, g)))
            self.assertNotIn("file=", L["xml"])
            self.assertNotIn(t, L["xml"])
            seen = w.scene_robot(r, np.array([np.concatenate([[0], r.home, np.zeros(r.model.nv)])] * 60), [], [])["geoms"]
            self.assertEqual(len([g for g in seen if g["b"] == r.root]), 1)          # the shell, and not the shape that collides too
        m = mujoco.MjModel.from_xml_string(L["xml"])
        self.assertAlmostEqual(float(m.body_subtreemass[L["root"]]), r.mass, places=4)
        a, b = mujoco.MjData(r.model), mujoco.MjData(m)
        for model, d in ((r.model, a), (m, b)):
            d.qpos[:len(L["qpos"])] = L["qpos"]
            for i in range(100):
                d.ctrl[:] = law(r, g, i)
                for _ in range(4):
                    mujoco.mj_step(model, d)
        np.testing.assert_allclose(b.qpos[:7], a.qpos[:7], atol=.01)

    def test_sketch_leaves_out_what_the_robot_cannot_do(self):
        r = w.load_robot("dog")
        text = w.sketch(r, gait_for(r, drive=drive_for(r, side=0.0, back=0.0)))
        self.assertIn("did not learn to go backwards or step sideways", text)
        self.assertNotIn("c == 'q'", text)
        self.assertIn("c == 'a'", text)
        self.assertIn("wa walks forward in a curve", text)
        text = w.sketch(r, gait_for(r, drive=drive_for(r, side=0.0, curve_rate=.7)))              # legs that turn only on the spot
        self.assertNotIn("in a curve", text)
        self.assertIn("It hardly turns while it walks: to change its direction send a or d alone.", text)
        text = w.sketch(r, gait_for(r, drive=drive_for(r, side=0.0, back=0.0, turn=0.0)))
        self.assertIn("BLOCKS = 1;", text)

    def test_joint_words_are_true(self):
        """What the setup says about each joint, against the simulation."""
        for name in BUILT_IN:
            r = w.load_robot(name)
            for i, (deg, words) in enumerate(w.joint_ways(r)):
                with self.subTest(name, joint=r.names[i]):
                    self.assertTrue(r.range[i, 0] - .01 <= math.radians(deg) <= r.range[i, 1] + .01)
                    if not words.startswith("the foot goes"):
                        continue
                    d, at = mujoco.MjData(r.model), []
                    for a in (0, deg):
                        d.qpos[:] = r.home
                        d.qpos[r.qadr] = 0
                        d.qpos[r.qadr[i]] = math.radians(a)
                        mujoco.mj_kinematics(r.model, d)
                        own = r.model.jnt_bodyid[r.joint[i]]
                        b, _, geoms = next(f for f in r.feet if f[0] == own or r._under(r.model, f[0], own))
                        at.append(d.xmat[r.root].reshape(3, 3).T @ d.geom_xpos[geoms[-1]])
                    v = at[1] - at[0]
                    way = dict(forward=v[0], back=-v[0], left=v[1], right=-v[1], up=v[2], down=-v[2])
                    for word in words.split(" goes ")[1].split(" and "):
                        self.assertGreater(way[word], 0, words)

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


@unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
class Sketch(unittest.TestCase):
    """The sketch on a simulated Arduino. A step is 20 ms; the pulses come back as joint angles, nan = no pulse, the servo is limp."""
    ON, STOP = (1, 0, 0, 1), (0, 0, 0, 0)

    def build(self, name, servo, feedback=False, steer=True, change=(), flags=()):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        r = w.load_robot(name, servo_name=servo)
        g = gait_for(r, **({"drive": drive_for(r)} if steer else {}))
        if not feedback:
            g["fb"] = np.zeros((r.nu, 6)).tolist()
        self.text = w.sketch(r, g)
        for a, b in change:
            self.assertEqual(self.text.count(a), 1, a)
            self.text = self.text.replace(a, b)
        ino, stubs = Path(t.name, "s.ino"), Path(__file__).parent / "stubs"
        ino.write_text(self.text, encoding="utf-8")
        subprocess.run(["c++", "-std=c++17", *flags, "-I", str(stubs), f'-DSKETCH="{ino.as_posix()}"', str(stubs / "run.cpp"), "-o", str(Path(t.name, "s"))], check=True)
        self.env = dict(os.environ, EEPROM=str(Path(t.name, "rom")))
        self.exe = str(Path(t.name, "s"))
        return r, g

    def play(self, steps, *events, **env):
        p = subprocess.run([self.exe, str(steps), *events], capture_output=True, text=True, check=True, env={**self.env, **env})
        lines = p.stdout.splitlines()
        self.said, self.starts = p.stderr, [tuple(map(int, l.split()[2:])) for l in lines if l[0] == "#"]
        rows = np.array([[float(v) for v in l.split()] for l in lines if l[0] != "#"])
        self.took, us = rows[:, 0], rows[:, 1:]
        return np.where(us, (us - 1500) / 636.6, np.nan)

    def ready(self):
        """Save an untouched setup, so that the robot stands up by itself from now on."""
        self.play(100, "5:c", "60:S")
        self.assertIn("Saved.", self.said)

    def walks(self, r, g, got, first, sticks, steer=True):
        """From step `first` on, the servos get what the controller says, to a tick of the servo board."""
        stick = np.concatenate([np.tile(np.array(s, float), (n, 1)) for n, s in sticks])
        e = w.commands(stick[:, None], len(stick))[:, 0]
        for i in range(len(stick)):
            np.testing.assert_allclose(got[first + i], law(r, g, i, e[i] if steer else [0, 0, 0, e[i, 3]]), atol=.005, err_msg=f"step {i}")
        self.assertLessEqual(self.took[first + 1:first + len(stick)].max(), 0)           # no message holds the legs up

    def test_every_robot_and_driver_walks_like_the_controller(self):
        for name, feedback, servo, header, steer in (
                ("dog", False, "MG996R", "Adafruit", True), ("biped", True, "DS3218", "Adafruit", True), ("spider", False, "MG90S", "Adafruit", True),
                ("dog", False, "STS3215", "SCServo", False), ("biped", True, "XL430-W250", "Dynamixel2Arduino", True)):
            with self.subTest(name, servo=servo):
                r, g = self.build(name, servo, feedback, steer)
                self.assertIn(f"#include <{header}", self.text)
                self.assertIn(f"BLOCKS = {4 if steer else 1};", self.text)
                self.assertEqual("curve" in self.text, steer)
                for line in self.text.splitlines():             # an Uno has 2 KB of RAM: every table must be in flash
                    self.assertFalse(line.startswith("const") and "[N]" in line and "PROGMEM" not in line, line)
                self.ready()
                home = r.home[r.qadr]
                got = self.play(60)
                np.testing.assert_allclose(got, np.tile(home, (60, 1)), atol=.005)               # nobody said anything: it stands
                self.assertEqual(self.said, "Standing. Waiting for a command.\n")
                self.assertEqual([i for i, _ in self.starts], list(range(r.nu)))                 # one servo after another: see Start in test_board.py
                self.assertGreaterEqual(min(np.diff([at for _, at in self.starts])), 200)
                got = self.play(260, "10:w", "110:x", "210:w")
                self.walks(r, g, got, 10, [(100, self.ON), (100, self.STOP), (50, self.ON)], steer)
                if steer:                       # curve, step right, back and right at once, then letters it does not know
                    got = self.play(280, "0:w", "50:wa\n", "100:e", "150:sd", "200:?!\n")
                    self.walks(r, g, got, 0, [(50, self.ON), (50, (1, 0, 1, 1)), (50, (0, -1, 0, 1)), (110, (-.7, 0, -1, 1))])
                    self.walks(r, g, self.play(100, "7:a"), 7, [(90, (0, 0, 1, 1))])              # starts by turning
                got = self.play(60, "10:w", "40:o", "45:w")
                self.assertTrue(np.isnan(got[40:]).all())
                self.assertIn("Servos are off", self.said)
                np.testing.assert_allclose(self.play(80, "10:o", "20:g")[-1], home, atol=.005)

    def test_a_new_robot_moves_nothing_until_asked(self):
        r, g = self.build("dog", "MG996R")
        self.assertTrue(np.isnan(self.play(200, "50:w", "80:x\n")).all())
        self.assertIn("New robot", self.said)
        np.testing.assert_allclose(self.play(100, "5:g")[-1], r.home[r.qadr], atol=.005)
        self.assertEqual(len(self.starts), 12)

    def test_setup_trims_flips_tests_saves_and_forgets(self):
        r, g = self.build("biped", "DS3218")               # stands with bent knees, so the middle is another pose
        half = math.radians(.5)
        got = self.play(400, "5:c", "20:7\n", "40:++++-", "60:f", "80:n", "90:--", "120:99", "160:3+", "200:p", "300:S", "320:w")
        want = np.zeros(10)
        np.testing.assert_allclose(got[15], want, atol=.005)
        want[[7, 8, 3]] = 3 * half, -2 * half, half
        np.testing.assert_allclose(got[-1], want, atol=.005)     # in setup nothing walks
        for line in ("7 leg2_R  trim 3 reversed", "8 leg3_R  trim -2\n", "3 leg3_L  trim 1\n", "There is no such servo", "Saved."):
            self.assertIn(line, self.said)
        self.assertEqual(self.said.count("99"), 0)
        # after a power cut: trims and direction are still there, in the pose and in the walk
        got = self.play(60, "10:w")
        sign = np.where(np.arange(10) == 7, -1, 1)
        for i in range(40):
            np.testing.assert_allclose(got[10 + i], sign * law(r, g, i, (0, 0, 0, 1)) + want, atol=.005)
        # the test move: there, and back to the middle
        got = self.play(200, "0:c", "20:7t")
        self.assertIn("leg2_R moves 30 degrees: the foot goes back. Other way? Send f.", self.said)
        self.assertIn("leg2_R", self.said)
        np.testing.assert_allclose(got[-1], want, atol=.005)
        # forgetting counts only once it is saved
        self.play(100, "0:c", "20:R")
        self.play(100, "0:c", "20:p")
        self.assertIn("trim 3 reversed", self.said)
        self.play(100, "0:c", "20:RS")
        np.testing.assert_allclose(self.play(5)[-1], r.home[r.qadr], atol=.005)
        # leaving setup: stands, and walks
        got = self.play(200, "0:c", "20:x", "50:w")
        self.assertIn("Standing.", self.said)
        self.walks(r, g, got, 50, [(140, self.ON)])

    def test_the_test_move_reaches_its_angle(self):
        r, g = self.build("dog", "MG996R", change=[("delay(1200); middle(pick, 0);", "return;")])
        for flip, sign in (("", 1), ("f", -1)):
            got = self.play(30, "0:c", f"5:4{flip}t")[-1]
            np.testing.assert_allclose(got, np.where(np.arange(12) == 4, sign * math.radians(30), 0), atol=.005)

    def test_a_setup_of_another_robot_is_not_used(self):
        self.build("dog", "MG996R")
        self.ready()
        rom = self.env["EEPROM"]
        self.build("crab", "MG996R")
        self.assertTrue(np.isnan(self.play(20, EEPROM=rom)).all())
        self.assertIn("New robot", self.said)

    def test_a_trim_is_limited_and_pulses_stay_safe(self):
        r, g = self.build("dog", "MG996R")
        got = self.play(300, "0:c", "5:" + "+" * 60, "80:" + "+" * 60, "200:t")
        np.testing.assert_allclose(got[-1][0], math.radians(30), atol=.005)
        self.build("dog", "MG996R", change=[("const float UNIT = 0.0001", "const float UNIT = 0.001")])      # a gait gone mad
        self.ready()
        got = self.play(200, "0:w")
        self.assertLess(np.abs(got).max(), 900 / 636.6 + .005)

    def test_stops_when_nobody_talks_to_it(self):
        r, g = self.build("dog", "MG996R")
        self.ready()
        got = self.play(400, "0:w")
        self.walks(r, g, got, 0, [(251, self.ON), (149, self.STOP)])
        self.assertIn("No command: stopped.", self.said)
        got = self.play(400, "0:w", "200:w")                    # it hears from somebody
        self.walks(r, g, got, 0, [(400, self.ON)])
        self.build("dog", "MG996R", change=[("STOP_AFTER = 5000", "STOP_AFTER = 0")])
        self.ready()
        self.walks(r, g, self.play(600, "0:w"), 0, [(600, self.ON)])

    def test_lets_go_after_a_fall_and_without_a_sensor(self):
        r, g = self.build("biped", "DS3218", feedback=True)
        self.ready()
        home = r.home[r.qadr]
        for event, word, wait in (("60!tilt=80", "Fell", 200), ("60!tilt=-120", "Fell", 200), ("60!deaf=1", "sensor lost", 15)):
            with self.subTest(event):
                got = self.play(400, "10:w", event, "300:w")
                self.assertFalse(np.isnan(got[:60]).any())
                self.assertTrue(np.isnan(got[60 + wait:]).all())
                self.assertIn(word, self.said)
        got = self.play(200, "10:w", "60!tilt=20", "190:")       # leaning is not falling
        self.assertFalse(np.isnan(got).any())
        got = self.play(600, "10:w", "60!tilt=80", "300!tilt=0", "310:g")
        np.testing.assert_allclose(got[-1], home, atol=.005)     # put on its feet: stands, with nothing left of the old lean
        self.assertTrue(np.isnan(self.play(100, "-1!deaf=1", "10:g")).all())
        self.assertEqual(self.said.count("No motion sensor"), 2)
        self.play(100, "-1!tilt=80")                             # got power lying on its side
        self.assertIn("Fell", self.said)

    def test_stops_on_a_low_battery(self):
        r, g = self.build("dog", "MG996R", change=[("BATTERY_PIN = -1", "BATTERY_PIN = A0")])
        self.assertIn("LOW_BATTERY = 9.9;", self.text)
        self.assertIn("30k resistor", self.text)
        self.play(100, "-1!volts=12", "5:c", "60:S")
        self.walks(r, g, self.play(200, "-1!volts=12", "0:w", "50!volts=7.5", "55!volts=12"), 0, [(200, self.ON)])      # a short dip
        got = self.play(400, "-1!volts=12", "0:w", "50!volts=9.3", "300:w")
        self.assertIn("Battery low: stopped.", self.said)
        self.assertIn("Battery low.\n", self.said)
        np.testing.assert_allclose(got[-1], r.home[r.qadr], atol=.005)

    def test_getting_up_again_wakes_a_servo_board_that_lost_power(self):
        r, g = self.build("dog", "MG996R")
        self.ready()
        got = self.play(300, "50!dip=1", "100:o", "150:g")
        self.assertTrue(np.isnan(got[60:150]).all())
        np.testing.assert_allclose(got[-1], r.home[r.qadr], atol=.005)

    def test_the_clock_of_the_servo_board(self):
        r, g = self.build("dog", "MG996R")
        self.play(60, "0:c", "20:0k", CLOCK="26500000")
        got = int(self.said.split("PWM_CLOCK of board 0: ")[1].split()[0])
        self.assertAlmostEqual(got / 26.5e6, 1, delta=.002)
        self.ready()
        wrong = self.play(60, "10:w", CLOCK="26500000")
        self.build("dog", "MG996R", change=[("PWM_CLOCK[] = {25.0e6}", f"PWM_CLOCK[] = {{{got}}}")])
        self.ready()
        right = self.play(60, "10:w", CLOCK="26500000")
        self.walks(r, g, right, 10, [(50, self.ON)])
        self.assertGreater(np.abs(wrong - right).max(), .1)

    def test_a_board_without_memory_prints_what_to_paste(self):
        r, g = self.build("dog", "MG996R", flags=("-DARDUINO_ARCH_SAMD",))
        self.play(100, "0:c", "20:2+++f", "40:S")
        line = next(l for l in self.said.splitlines() if l.startswith("Setup cal"))
        old = self.text[self.text.index("Setup cal"):].split(";")[0] + ";"
        self.build("dog", "MG996R", flags=("-DARDUINO_ARCH_SAMD",), change=[(old, line), ("SET_UP = false", "SET_UP = true")])
        np.testing.assert_allclose(self.play(5)[-1], np.where(np.arange(12) == 2, math.radians(1.5), 0), atol=.005)


if __name__ == "__main__":
    unittest.main()
