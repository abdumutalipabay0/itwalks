"""What goes to the board: servos on its own pins, bodies whose files put 0 anywhere, the playback of every sketch, controller.py by name.
Run: python tests/test_board.py"""
import importlib.util
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from test_itwalks import BUILT_IN, dog, drive_for, gait_for, law, run, w  # noqa: E402

BOARDS = {"Uno, Nano": ["-D__AVR_ATmega328P__"], "Mega": ["-D__AVR_ATmega2560__"], "Pico": ["-DARDUINO_ARCH_RP2040"],
          "ESP32": ["-DESP32", "-DARDUINO_ARCH_ESP32", "-DCONFIG_IDF_TARGET_ESP32", "-DESP_ARDUINO_VERSION_MAJOR=3"],
          "ESP32, old core": ["-DESP32", "-DARDUINO_ARCH_ESP32", "-DCONFIG_IDF_TARGET_ESP32", "-DESP_ARDUINO_VERSION_MAJOR=2"]}
CHIPS = {f"{chip}{', old core' * (core < 3)}": ["-DESP32", "-DARDUINO_ARCH_ESP32", f"-DCONFIG_IDF_TARGET_{chip.replace('-', '')}", f"-DESP_ARDUINO_VERSION_MAJOR={core}"]
         for chip in ("ESP32-S2", "ESP32-S3") for core in (3, 2)}                          # only for a robot whose `wiring` names them
STUBS = Path(__file__).parent / "stubs"


def stranger(folder, hip=(-20, 100, 35), knee=(-150, -30, -80), name="robot"):
    """A dog as other people draw it: legs named FL_hip, FL_knee, and zero is the straight leg, far outside of the middle of the range. Low, high, standing, in degrees."""
    legs = "".join(f"""
      <body name="{leg}_thigh" pos="{x} {y} 0"><joint name="{leg}_hip" axis="0 1 0" range="{hip[0]} {hip[1]}"/>
        <geom type="capsule" fromto="0 0 0 0 0 -.06" size=".006" mass=".02"/>
        <body name="{leg}_shank" pos="0 0 -.06"><joint name="{leg}_knee" axis="0 1 0" range="{knee[0]} {knee[1]}"/>
          <geom type="capsule" fromto="0 0 0 0 0 -.06" size=".005" mass=".008"/><geom type="sphere" pos="0 0 -.06" size=".008" mass=".002"/></body></body>"""
                   for leg, x, y in (("FL", .05, .04), ("FR", .05, -.04), ("RL", -.05, .04), ("RR", -.05, -.04)))
    pose = " ".join(f"{math.radians(hip[2]):.4f} {math.radians(knee[2]):.4f}" for _ in range(4))
    drives = "".join(f'<position joint="{leg}_{j}" kp="2"/>' for leg in ("FL", "FR", "RL", "RR") for j in ("hip", "knee"))
    path = Path(folder, f"{name}.xml")
    path.write_text(f"""<mujoco><compiler angle="degree" autolimits="true"/><worldbody><body name="trunk" pos="0 0 .12"><freejoint/>
      <geom type="box" size=".07 .035 .015" mass=".16"/>{legs}</body></worldbody>
      <actuator>{drives}</actuator><keyframe><key name="home" qpos="0 0 .12 1 0 0 0 {pose}"/></keyframe></mujoco>""", encoding="utf-8")
    return str(path)


def still(r, **k):
    return dict(gait_for(r, **k), fb=np.zeros((r.nu, 6)).tolist())


def loaded(r, g):
    """controller.py as a module of its own."""
    with tempfile.TemporaryDirectory() as t:
        Path(t, "controller.py").write_text(w.controller(r, g), encoding="utf-8")
        spec = importlib.util.spec_from_file_location("c", Path(t, "controller.py"))
        c = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(c)
    return c


class Compiled(unittest.TestCase):
    """The sketch on a simulated board."""

    def build(self, text, flags, ok=True):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        ino = Path(t.name, "s.ino")
        ino.write_text(text, encoding="utf-8")
        self.exe, self.env = str(Path(t.name, "s")), dict(os.environ, EEPROM=str(Path(t.name, "rom")))
        p = subprocess.run(["c++", "-std=c++17", *flags, "-I", str(STUBS), f'-DSKETCH="{ino.as_posix()}"', str(STUBS / "run.cpp"), "-o", self.exe], capture_output=True, text=True)
        self.assertEqual(p.returncode == 0, ok, p.stderr[:2000])
        return p.stderr

    def play(self, steps, *events):
        """Angles of the servos from their middle, nan = no pulse."""
        p = subprocess.run([self.exe, str(steps), *events], capture_output=True, text=True, check=True, env=self.env)
        lines = p.stdout.splitlines()
        said = lambda what: [tuple(map(int, l.split()[2:])) for l in lines if l.startswith(f"# {what}")]
        self.said, self.pins, self.starts, self.jumps = p.stderr, dict(said("pin")), dict(said("start")), said("jump")
        us = np.array([[float(v) for v in l.split()] for l in lines if l[0] != "#"])[:, 1:]
        return np.where(us, (us - 1500) * math.pi / 2000, np.nan)

    def ready(self):
        self.play(150, "5:c", "100:S")
        self.assertIn("Saved.", self.said)


@unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
class Pins(Compiled):
    def test_every_board_walks_like_the_controller(self):
        r = w.load_robot("dog8")
        g = still(r, drive=drive_for(r))
        text = w.sketch(r, g, "pins")
        self.assertNotIn("Wire", text)
        for name, flags in BOARDS.items():
            with self.subTest(name):
                self.build(text, flags)
                self.ready()
                got = self.play(200, "10:w", "60:a", "110:x")
                self.assertEqual(self.jumps, [])                    # no servo is switched on before it was told where to go
                self.assertEqual(self.pins, dict(enumerate((x if x != "A1" else 15) for x in w.PINS[name.split(", old")[0]][1][:8])))
                e = w.commands(np.array([(1, 0, 0, 1)] * 50 + [(0, 0, 1, 1)] * 50 + [(0, 0, 0, 0)] * 90, float)[:, None], 190)[:, 0]
                np.testing.assert_allclose(got[:10], np.tile(r.home[r.qadr], (10, 1)), atol=.002)
                np.testing.assert_allclose(got[10:], [law(r, g, i, e[i]) for i in range(190)], atol=.002)
                got = self.play(100, "10:w", "40:o", "70:g")
                self.assertTrue(np.isnan(got[40:70]).all())         # off: no pulse at all
                np.testing.assert_allclose(got[-1], r.home[r.qadr], atol=.002)
                self.play(60, "0:c", "20:p")
                self.assertIn(f"0 fore0_L  pin {self.pins[0]}", self.said)

    def test_a_setup_moves_no_other_robot(self):
        """Joints have the same names in many robots: with the setup of the crab the hexapod sketch switched on 18 servos at power-on, unasked."""
        for one, two in (("crab", "hexapod"), ("dog", "spotmicro"), ("dog8", "sesame")):
            with self.subTest(two):
                a, b = w.load_robot(one), w.load_robot(two)
                self.assertEqual(a.names, b.names)
                self.build(w.sketch(a, still(a), "pca9685"), ["-D__AVR_ATmega328P__"])
                rom = Path(self.env["EEPROM"])
                self.ready()
                self.play(50)
                self.assertEqual(len(self.starts), a.nu)                    # its own setup: it stands
                saved = rom.read_bytes()
                self.build(w.sketch(b, still(b), "pca9685"), ["-D__AVR_ATmega328P__"])
                Path(self.env["EEPROM"]).write_bytes(saved)
                self.play(100)
                self.assertEqual(self.starts, {})

    def test_the_lists_hold_only_free_pins(self):
        taken = {"Uno, Nano": {0, 1, "A0", "A4", "A5"}, "Mega": {0, 1, 20, 21}, "ESP32": {0, 1, 2, 3, 5, 12, 15, 21, 22, *range(6, 12), *range(34, 40)}, "Pico": {0, 1, 4, 5, 23, 24, 25, 26, 29}}
        for name, (_, pins) in w.PINS.items():
            self.assertEqual(len(set(pins)), len(pins), name)
            self.assertFalse(set(pins) & taken[name], name)
        pico = w.PINS["Pico"][1]
        self.assertEqual(len({(p // 2 % 8, p % 2) for p in pico}), len(pico))      # each has a pulse of its own

    def test_too_many_servos_for_the_board(self):
        r = w.load_robot("hexapod")
        text = w.sketch(r, still(r), "pins")
        self.assertIn("// Boards: Mega.", text)
        self.assertIn("not enough free pins", self.build(text, BOARDS["Uno, Nano"], ok=False))
        self.build(text, BOARDS["Mega"])
        self.ready()
        self.assertEqual(len(self.starts), 18)
        self.assertIn("does not know the pins of your board", self.build(text, [], ok=False))
        self.assertEqual((w.board_for(r), w.board_for(r, "pins")), ("pca9685", "pins"))
        r.nu = 25
        with self.assertRaisesRegex(w.Problem, "no board .* 25 servos.*pca9685"):
            w.board_for(r, "pins")

    def test_a_motion_sensor_has_its_own_pins(self):
        r = w.load_robot("biped")
        text = w.sketch(r, gait_for(r), "pins")
        self.assertIn("#include <Wire.h>", text)
        for flags in BOARDS.values():
            self.build(text, flags)
            self.ready()
            self.assertFalse(np.isnan(self.play(100, "10:w")).any())
            self.assertTrue(np.isnan(self.play(400, "10:w", "60!tilt=80")[-1]).all())

    def test_which_board_is_the_default(self):
        self.assertEqual([w.board_for(w.load_robot(n)) for n in ("dog8", "spider8", "sesame", "dog", "spider")], ["pins"] * 3 + ["pca9685"] * 2)
        self.assertEqual(w.board_for(w.load_robot("dog8"), "pca9685"), "pca9685")
        self.assertIsNone(w.board_for(w.load_robot("dog8", servo_name="STS3215"), "pins"))


class Start(Compiled):
    """What the servos get in the seconds after power-on. All at once, each at full speed, is where cheap supplies break down."""

    def watch(self, text, flags, steps, *events, ready=True):
        self.build(text, flags)
        if ready:
            self.ready()
        self.env["WATCH"] = "1"
        return self.play(steps, *events)

    def test_one_servo_after_the_other_then_slowly(self):
        for name, servo in (("dog8", "MG90S"), ("spider", "MG90S"), ("dog", "STS3215"), ("dog", "XL430-W250"), ("biped", "DS3218")):
            with self.subTest(name, servo=servo):
                r = w.load_robot(name, servo_name=servo)
                pose, seconds = w.first_pose(r)
                got = self.watch(w.sketch(r, still(r)), [], 700)
                when = [self.starts[i] for i in range(r.nu)]
                self.assertEqual(set(np.diff(when)), {200})
                on = np.isfinite(got)
                self.assertEqual(sorted(set(on.sum(1))), list(range(r.nu + 1)))
                self.assertTrue((np.diff(on.astype(int), axis=0) >= 0).all())                   # nobody is switched off again
                first = np.argmax(on, 0)
                np.testing.assert_allclose(got[first, range(r.nu)], pose, atol=.005)            # with the legs folded
                fast = np.nanmax(np.abs(np.diff(got, axis=0))) / .02
                self.assertLess(fast, .7 + 2 * .0062 / .02)                                     # SLOW, and a step of the servo board to each side
                home = r.home[r.qadr]
                np.testing.assert_allclose(got[-1], home, atol=.005)
                late = int(np.argmax((np.abs(got - home) < .005).all(1))) * .02
                self.assertTrue(seconds - .6 < late < seconds + .3, (late, seconds))
                self.assertIn(f"After {math.ceil(seconds)} s it waits for a command.", w.sketch(r, still(r)))

    def test_it_gets_up_from_there_in_the_simulation(self):
        """The straight way from the first pose to standing, on a slippery and on a grippy floor: every robot that the exam lets get up does it."""
        for name in ("dog8", "crab", "spider", "lizard"):
            r, sim = w.load_robot(name), None
            (pose, seconds), home = w.first_pose(r), r.home[r.qadr]
            t = np.clip(np.arange(int(seconds / .02) + 75) * .02 / (seconds - r.nu * .2), 0, 1)
            U = pose + (home - pose) * (t * t * (3 - 2 * t))[:, None]
            sim = w.Sim(w.with_play(r, r.play, fine=False), 2)
            self.addCleanup(sim.close)
            ok, _, _ = w.pose_test(r, sim, U, (w.EXAM["slippery"], w.EXAM["grippy"]), (1.0,), 6, np.random.default_rng(1), True)
            self.assertGreater(ok.min(), .9, name)

    def test_off_works_while_it_gets_up_and_nothing_else_does(self):
        r = w.load_robot("dog8")
        text = w.sketch(r, still(r, drive=drive_for(r)), "pins")
        got = self.watch(text, BOARDS["Uno, Nano"], 300, "30:wc5+", "60:o")
        self.assertTrue(np.isfinite(got[59]).any() and np.isnan(got[61:]).all())
        self.assertNotIn("Setup.", self.said)
        got = self.play(500, "20:w")                                                            # said too early: it stands and waits
        np.testing.assert_allclose(got[-1], r.home[r.qadr], atol=.005)
        self.assertIn("Standing.", self.said)
        self.assertGreater(np.ptp(self.play(500, "400:w")[401:], axis=0).max(), .1)

    def test_into_the_setup_and_out_of_it(self):
        r = w.load_robot("dog8")
        got = self.watch(w.sketch(r, still(r, drive=drive_for(r)), "pins"), BOARDS["Uno, Nano"], 900, "5:c", "200:x", "500:w", "600:c", ready=False)
        home, on = r.home[r.qadr], np.isfinite(got)
        self.assertEqual(sorted(set(on.sum(1))), list(range(9)))
        np.testing.assert_allclose(got[5:200][on[5:200]], 0, atol=.002)                         # to the middle, one after the other
        np.testing.assert_allclose(got[499], home, atol=.002)
        np.testing.assert_allclose(got[-1], 0, atol=.002)                                       # and back, out of the walk
        for a, b in ((200, 500), (600, 900)):
            self.assertLess(np.abs(np.diff(got[a:b], axis=0)).max() / .02, .75)
        self.assertEqual(self.said.count("Setup. All joints in the middle."), 2)

    def test_a_robot_on_its_side_does_not_get_up(self):
        r = w.load_robot("biped", servo_name="DS3218")
        got = self.watch(w.sketch(r, gait_for(r)), [], 300, "-1!tilt=80")
        self.assertLessEqual(np.isfinite(got).sum(1).max(), 1)
        self.assertIn("Fell", self.said)
        got = self.play(300, "-1!tilt=80", "100:c")                                             # but in the setup somebody may hold it upside down
        np.testing.assert_allclose(got[-1], 0, atol=.005)


class Foreign(Compiled):
    def robot(self, **k):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        return w.Robot(stranger(t.name, **k), "flat", "MG90S")

    def test_the_middle_of_the_servo_is_the_middle_of_the_range(self):
        r = self.robot()
        np.testing.assert_allclose(np.degrees(w.middles(r)), [40, -90] * 4, atol=.1)
        for name in BUILT_IN:
            self.assertFalse(w.middles(w.load_robot(name)).any(), name)        # ours are drawn with all servos in the middle

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_a_foreign_body_walks_like_its_controller(self):
        """Its knees stand at 80 degrees and bend to 150: counted from the zero of the file a servo could not follow."""
        r = self.robot()
        g, mid = still(r, drive=drive_for(r)), w.middles(r)
        for board, flags in (("pins", BOARDS["Uno, Nano"]), ("pca9685", [])):
            text = w.sketch(r, g, board)
            self.assertIn("in the angles of robot.xml: FL_hip 40, FL_knee -90,", text)
            self.build(text, flags)
            np.testing.assert_allclose(self.play(80, "5:c")[-1], np.zeros(8), atol=.005)
            self.ready()
            got, c = self.play(200, "10:w", "100:d") + mid, loaded(r, g)
            np.testing.assert_allclose(got[:10], np.tile(r.home[r.qadr], (10, 1)), atol=.005)
            for i in range(190):
                u = c.act(i * .02, np.r_[np.zeros(3), 1, np.zeros(r.model.nq)], np.zeros(r.model.nv), *((1, 0, 0) if i < 90 else (0, 0, -1)))
                np.testing.assert_allclose(got[10 + i], [u[n] for n in r.names], atol=.005, err_msg=f"step {i}")

    def test_joint_words_start_from_the_middle(self):
        r = self.robot()
        w.mujoco.mj_kinematics(r.model, d := w.mujoco.MjData(r.model))
        for i, (deg, words) in enumerate(w.joint_ways(r)):
            at = []
            for a in (0, deg):
                d.qpos[:] = r.home
                d.qpos[r.qadr] = w.middles(r)
                d.qpos[r.qadr[i]] += math.radians(a)
                w.mujoco.mj_kinematics(r.model, d)
                at.append(d.geom_xpos[r.feet[i // 2][2][-1]].copy())
            v = at[1] - at[0]
            for word in words.split(" goes ")[1].split(" and "):
                self.assertGreater(dict(forward=v[0], back=-v[0], left=v[1], right=-v[1], up=v[2], down=-v[2])[word], 0, (r.names[i], words))

    def test_a_walk_beyond_the_servo_gets_no_sketch(self):
        r = self.robot(hip=(-120, 120, 35))
        g = still(r)
        g["sin"][0] = 1.9                                          # the front left hip swings from -74 to over 100 degrees
        with self.assertRaisesRegex(w.Problem, r"servo of FL_hip up to 1\d\d degrees away from its middle.*90 each way.*at most 180 degrees"):
            w.sketch(r, g)
        with tempfile.TemporaryDirectory() as t:
            ino, why = w.write_sketch(r, still(r), t, "pins")
            self.assertTrue(ino.is_file())
            self.assertEqual((ino.name, why), ("robot.ino", ""))
            none, why = w.write_sketch(r, g, t, "pins")
            self.assertIsNone(none)
            self.assertIn("FL_hip", why)
            self.assertFalse(ino.exists())                         # the old one belongs to another walk
            self.assertIn(f"no program for the board: {why}", w.parts(r, g, {}, "pins", why))
        w.sketch(w.Robot(r.source, "flat", "STS3215"), g)          # a bus servo turns further

    def test_a_gear_turns_the_servo_further_than_the_joint(self):
        r = self.robot(knee=(-110, -30, -80))
        for n in r.names[1::2]:
            r.servos[n]["gear"] = [2, .9]
        g = still(r)
        text = w.sketch(r, g, "pins")
        got = w.replay(text, [(1, 0, 0, 1)] * 100)
        want = [(law(r, g, i) - w.middles(r)) * ([1, 2] * 4) for i in range(100)]
        np.testing.assert_allclose(got, want, atol=.003)
        for n in r.names[1::2]:
            r.servos[n]["gear"] = [3, .9]                          # 40 degrees each way at the knee are 120 at the servo
        g["sin"][1] = .7
        with self.assertRaisesRegex(w.Problem, "FL_knee"):
            w.sketch(r, g)

    def test_a_name_with_spaces_makes_a_folder_that_the_ide_opens(self):
        r, g = dog()
        r.name = "My dog, 2nd"
        with tempfile.TemporaryDirectory() as t:
            ino, _ = w.write_sketch(r, g, t, "pca9685")
            self.assertEqual(ino.relative_to(t).as_posix(), "arduino/My_dog__2nd/My_dog__2nd.ino")


class Playback(Compiled):
    def test_a_wrong_sketch_is_not_handed_out(self):
        r = w.load_robot("dog8")
        g = gait_for(r, drive=drive_for(r))
        text = w.sketch(r, g)
        row = re.search(r"GAIT\[BLOCKS\]\[5\]\[N\] PROGMEM = \{\n \{\n  \{.*?\},\n  (\{.*?\}),", text)[1]
        for what, broken in (("sign", text.replace(row, re.sub(r"(-?)(\d+)", lambda m: ("" if m[1] else "-") + m[2], row), 1)),
                             ("frequency", re.sub(r"FREQ = [\d.]+", "FREQ = 1.5", text)),
                             ("standing pose", re.sub(r"(HOME_\[N\] PROGMEM = )\{.*?\}", r"\1{" + ", ".join(["1500"] * 8) + "}", text)),
                             ("limits", re.sub(r"(HIGH_\[N\] PROGMEM = )\{.*?\}", r"\1{" + ", ".join(["500"] * 8) + "}", text)),
                             ("pulses", text.replace("PULSE_MAX = 2400", "PULSE_MAX = 1550").replace("PULSE_MIN = 600", "PULSE_MIN = 1450")),
                             ("degrees per pulse", text.replace("US_PER_RAD = 636.6", "US_PER_RAD = 424.4")),
                             ("sensor", re.sub(r"(GAIN\[N\]\[6\] PROGMEM = )\{.*?\};", lambda m: m[1] + "{" + ", ".join(["{900, 900, 0, 0, 0, 0}"] * 8) + "};", text))):
            with self.subTest(what):
                self.assertNotEqual(broken, text)
                with self.assertRaisesRegex(w.Problem, "does not do what controller.py does"):
                    w.same_walk(broken, r, g)

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_the_playback_is_what_the_board_does(self):
        r = w.load_robot("dog8")
        g = still(r, drive=drive_for(r))
        for board, flags in (("pins", BOARDS["Uno, Nano"]), ("pca9685", [])):
            text = w.sketch(r, g, board)
            self.build(text, flags)
            self.ready()
            got = self.play(300, "0:w", "60:wa", "120:sd", "180:x", "240:e")
            stick = [(1, 0, 0, 1)] * 60 + [(1, 0, 1, 1)] * 60 + [(-.7, 0, -1, 1)] * 60 + [(0, 0, 0, 0)] * 60 + [(0, -1, 0, 1)] * 60
            np.testing.assert_allclose(got, w.replay(text, stick), atol=2e-3)

    def test_all_our_bodies_pass(self):
        for name in BUILT_IN:
            r = w.load_robot(name)
            for g in (still(r), gait_for(r, drive=drive_for(r))):
                for board in ["pca9685"] + ["pins"] * bool(w.pins_for(r.nu)):
                    middle, worst = w.same_walk(w.sketch_text(r, g, board), r, g)
                    self.assertLess(middle, .2, (name, board))
                    self.assertLess(worst, .6, (name, board))


class Setup(Compiled):
    """What somebody measures, buys and screws on by it has to fit the robot and the battery that were named."""

    def geared(self, folder):
        f = Path(folder, "servos.json")
        f.write_text(json.dumps({"*_hip": "MG90S", "*_knee": {"name": "MG90S", "ratio": 2}}), encoding="utf-8")
        return w.Robot(stranger(folder), "flat", w.each_servo(str(f)))

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_behind_a_gear_the_joint_turns_less(self):
        """The page and the letter t promised 30 degrees at a knee that turned 15: somebody would have "corrected" a right scale."""
        with tempfile.TemporaryDirectory() as t:
            r = self.geared(t)
        self.assertEqual([abs(d) for d, _ in w.joint_ways(r)], [30, 15] * 4)
        self.assertEqual([abs(j["deg"]) for j in w.build_view(r)["joints"]], [30, 15] * 4)
        text, back = w.sketch(r, still(r), "pins"), "delay(1200); middle(pick, 0);"
        self.assertEqual(text.count(back), 1)
        self.build(text.replace(back, ""), BOARDS["Uno, Nano"])                              # it stays where t moved it
        got = self.play(150, "5:c", "60:1", "100:t")
        self.assertIn("FL_knee moves 15 degrees", self.said)
        self.assertAlmostEqual(np.degrees(np.abs(got[-1, 1])), 30, delta=.2)                 # the servo itself
        self.assertIn("the servo moves 30 degrees up", "\n".join(w.servo_test_steps(r, {})))     # it is tested without its gear
        plain = w.sketch(w.load_robot("dog8"), still(w.load_robot("dog8")))
        self.assertNotIn("GEAR", plain)

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_the_low_battery_limit_is_that_of_the_named_battery(self):
        """4 AA got the 6.6 V of two lithium cells: with the pin connected this robot never walked."""
        for text, low, divider in (("4 AA NiMH", 4.0, 2), ("4 AA alkaline", 3.6, 3), ("6 V NiMH pack 3000 mAh", 5.0, 3), ("2S LiPo 2200 mAh, 6 V 10 A BEC", 6.6, 3), ("3S LiPo 2200 mAh, 6 V 10 A BEC", 9.9, 4),
                                   ("2S LiFe 1500 mAh", 5.6, 3), ("5 V 10 A adapter", 0.0, 2), ("", 6.6, 3)):
            r = w.load_robot("dog8", servo_name="MG90S")
            r.supply = text or None
            s = w.sketch(r, still(r), "pins")
            self.assertEqual((float(re.search(r"LOW_BATTERY = ([\d.]+);", s)[1]), int(re.search(r"DIVIDER = (\d+);", s)[1])), (low, divider), text)
            self.assertIn(f"{10 * divider - 10}k resistor", s)
            if text:
                self.assertLess(w.named_supply(text)["full"] / divider, 3.3, text)            # no board gets more at its pin
        r.supply = "4 AA NiMH"
        self.build(w.sketch(r, still(r), "pins").replace("BATTERY_PIN = -1", "BATTERY_PIN = A0"), BOARDS["Uno, Nano"])
        self.play(100, "-1!volts=5.4", "5:c", "60:S")
        self.assertGreater(np.ptp(self.play(200, "-1!volts=5.4", "10:w")[60:], axis=0).max(), .1)
        self.assertNotIn("Battery low", self.said)
        self.play(400, "-1!volts=5.4", "10:w", "50!volts=3.7")
        self.assertIn("Battery low: stopped.", self.said)

    def listed(self, power, name="dog8", servo="MG90S"):
        r = w.load_robot(name, servo_name=servo)
        fed, _ = w.feeding(r, power, 2.0)
        return r, w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.), weights=w.weights(r), supply=fed))

    def test_the_shopping_list_has_the_battery_that_was_named(self):
        _, aa = self.listed("4 AA NiMH")
        for word in ("| 4 AA NiMH cells |", "Holder for 4 AA cells", "Fuse and switch", "Charger for NiMH"):
            self.assertIn(word, aa)
        for word in ("lithium battery", "Step-down", "Low-voltage alarm", "Set the regulator", "leave out", "regulator, servo"):
            self.assertNotIn(word, aa)
        self.assertIn("take 6 V at most, and it gives up to 5.6 V", aa)
        for power in ("2S LiPo 2200 mAh, 6 V 10 A BEC", "two 18650, 5 A buck", "2S LiPo 2200 mAh"):
            _, li = self.listed(power)
            for word in ("Fuse and switch", "Low-voltage alarm and a charger for lithium"):       # whatever sits between: it can burn
                self.assertIn(word, li, power)
            self.assertNotIn("leave out", li)
        self.assertIn("**Do not connect this supply as it is.**", li)
        self.assertIn("| BEC | 1 | 6 V out, 10 A, as you named it", self.listed("2S LiPo 2200 mAh, 6 V 10 A BEC")[1])
        self.assertIn("Set the regulator to 6 V", self.listed("2S LiPo 2200 mAh, 6 V 10 A BEC")[1])
        with tempfile.TemporaryDirectory() as t:                                                  # their own design
            r = w.Robot(stranger(t), "flat", "MG90S")
        fed, _ = w.feeding(r, "2S LiPo 2200 mAh, 5 V 8 A BEC", 2.0)
        text = w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.), supply=fed))
        for word in ("Fuse and switch", "Low-voltage alarm and a charger for lithium", "| BEC | 1 |", "Leave out what your own design already has", "Battery plus to the fuse", "Set the regulator to 5 V"):
            self.assertIn(word, text)
        text = w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.), supply=w.feeding(r, "6 V NiMH pack 3000 mAh sub-C", 2.0)[0]))
        for word in ("Fuse and switch", "Charger for NiMH", "Capacitor", "5 V supply for the controller"):
            self.assertIn(word, text)
        text = w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.)))                            # no word about a supply: then only what the program needs
        self.assertIn("Everything else is in your own design. Its supply has to give the servos 5 V", text)
        self.assertNotIn("Fuse", text)

    def test_the_controller_gets_its_own_volts(self):
        for power, says in (("4 AA NiMH", "its output to the 5V pin of the controller"), ("2S LiPo 2200 mAh, 6 V 10 A BEC", "its output to the 5V pin of the controller"), ("5 V 6 A adapter", "into its USB socket")):
            self.assertIn(says, self.listed(power)[1])

    def test_the_report_offers_no_other_battery(self):
        r = w.load_robot("dog8", servo_name="MG90S")
        fed, _ = w.feeding(r, "4 AA NiMH", 2.0)
        text = w.power_table(dict(power=w.power_plan(r, 2., 3.), supply=fed), r)
        self.assertNotIn("lithium", text)
        self.assertNotIn("| Pack |", text)
        self.assertRegex(text, r"Walks for \| about [\d.]+ to [\d.]+ minutes")
        self.assertIn("lithium cells in series", w.power_table(dict(power=w.power_plan(r, 2., 3.), supply=None), r))

    def test_the_pose_for_the_horns_is_named_beside_the_drawn_one(self):
        """A crab with hips from -45 to 25 degrees: its agent drew the legs at 0 for the builder, the sketch wants the horns on at -10."""
        with tempfile.TemporaryDirectory() as t:
            r, even = w.Robot(stranger(t, hip=(-45, 25, 0), knee=(-25, 55, 0)), "flat", "MG90S"), w.load_robot("dog8")
            says = w.horns(r)
            self.assertIn("FL_hip at -10 degrees, not 0; FL_knee at 15 degrees, not 0; and 6 more", says)
            text, B = w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.)), "pins"), w.build_view(r)
            self.assertIn(says, text)
            self.assertIn("| -10 degrees | 0 degrees |", text)
            self.assertIn("not the standing pose of the file", B["lead"])
            self.assertEqual(B["joints"][0]["mid"], "Middle: -10 degrees, not 0 as in the file")
            code, out, err = run("check", r.source, "--servo", "MG90S", "-o", f"{t}/new/folder")
            self.assertEqual(code, 0, err)
            self.assertIn(says, out)
            self.assertEqual(sorted(f.name for f in Path(t, "new/folder").iterdir()), [] if w.NO_GRAPHICS else [f"{Path(t).name}-check.png", f"{Path(t).name}-horns.png"])
        self.assertEqual(w.horns(even), "")
        self.assertFalse(any("mid" in j for j in w.build_view(even)["joints"]))
        for name in BUILT_IN:
            self.assertEqual(w.horns(w.load_robot(name)), "", name)

    def test_the_list_names_the_program(self):
        r = w.load_robot("dog8")
        text = w.parts(r, still(r), {}, "pins")
        self.assertEqual(text.count("arduino/dog8/dog8.ino") >= 2, True)
        with tempfile.TemporaryDirectory() as t:
            self.assertEqual(w.write_sketch(r, still(r), t, "pins")[0], Path(t, w.ino_of(r)))
        self.assertNotIn(".ino", w.parts(r, still(r), {}, "pins", "the walk turns a servo too far"))


class OneServo(Compiled):
    """`servo NAME --test-sketch`: the servo from the drawer, a stick and a bottle, before anything is designed."""

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_it_lifts_slowly_holds_and_comes_back(self):
        deg = lambda a: np.degrees(a[:, 0])
        for name, board, flags in (("MG90S", "pins", BOARDS["Uno, Nano"]), ("MG90S", "pins", BOARDS["ESP32"]), ("MG90S", "pins", BOARDS["ESP32, old core"]), ("MG90S", "pins", BOARDS["Pico"]), ("MG996R", "pca9685", []),
                                   ("STS3215", None, []), ("XL430-W250", None, [])):
            with self.subTest(name, board=board, flags=flags[:1]):
                self.build(w.test_sketch(w.servo(name), board or "pins"), [*flags, "-DONE_SERVO"])
                self.assertTrue(np.isnan(self.play(100, "20:thr?")).all())             # nothing moves before c
                self.assertIn("Send c first.", self.said)
                got = deg(self.play(500, "10:c", "50:t"))
                self.assertTrue(np.isnan(got[:10]).all())
                np.testing.assert_allclose(got[11:50], -20, atol=.4)
                self.assertAlmostEqual(np.nanmax(got), 20, delta=.4)
                self.assertLess(np.nanmax(np.abs(np.diff(got))) / .02, 29 + 2 * 22)     # slowly, to a step of the servo board
                up = np.flatnonzero(got > 19.5) * .02
                self.assertTrue(.9 < np.ptp(up) < 1.4, np.ptp(up))
                self.assertLess(np.count_nonzero(got > 0) * .02, 3)                     # a servo that cannot do it is not blocked for longer
                np.testing.assert_allclose(got[-100:], -20, atol=.4)
                self.assertEqual((self.jumps, self.said.count("Lift ")), ([], 1))
        self.assertIn("Lift 1. Did the stick come up past level?", self.said)

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_again_and_again_level_the_other_way_and_off(self):
        self.build(w.test_sketch(w.servo("MG90S")), [*BOARDS["Uno, Nano"], "-DONE_SERVO"])
        got = np.degrees(self.play(2500, "0:c", "10:r", "1300:x")[:, 0])
        ups = np.flatnonzero(np.diff((got > 0).astype(int)) == 1)
        self.assertEqual(len(ups), 3)
        self.assertGreater(np.diff(ups).min() * .02, 5)                                 # with a rest
        np.testing.assert_allclose(got[1500:], -20, atol=.2)
        got = np.degrees(self.play(900, "0:c", "10:h", "700:o")[:, 0])
        np.testing.assert_allclose(got[100:700], 0, atol=.2)
        self.assertTrue(np.isnan(got[701:]).all())
        got = np.degrees(self.play(700, "0:c", "10:f", "200:t")[:, 0])
        np.testing.assert_allclose(got[150:200], 20, atol=.2)                           # the bottom is on the other side now
        self.assertAlmostEqual(got[200:].min(), -20, delta=.2)
        self.assertLess(np.abs(np.diff(got[1:])).max() / .02, 40)                       # it goes there slowly too

    def test_the_command_and_the_ways_to_it(self):
        with tempfile.TemporaryDirectory() as t:
            code, out, err = run("servo", "mg90s", "--test-sketch", "-o", t)
            self.assertEqual((code, err), (0, ""))
            ino = Path(t, "MG90S-test/MG90S-test.ino")
            self.assertIn(str(ino), out)
            for part in ("pin 2 of an Uno, Nano, Mega or Pico, or pin 13 of an ESP32", "4 cm from the middle of the shaft", "with 150 g to begin with", "We count 300 g for this servo; tests gave 135 to 425 g",
                         "No real board has run this program yet"):
                self.assertIn(part, out)
            for line in re.findall(r"--servo(?:-test)? \"[^\"]+\"", out):                 # what it tells them to type is understood
                own = line.split('"')[1]
                self.assertAlmostEqual(w.servo(w.servo_from_text(own) if "MG90S" in own else {"name": "MG90S", "test": own})["torque"], .21 * 9.81 * .04, delta=.002)
            self.assertEqual(run("servo", "MG90S", "--test-sketch", "-o", t)[0], 0)      # again: it is our own file
            ino.write_text("void setup() {}", encoding="utf-8")
            code, _, err = run("servo", "MG90S", "--test-sketch", "-o", t)
            self.assertEqual((code, ino.read_text(encoding="utf-8")), (2, "void setup() {}"))
            self.assertIn("is there already", err)
            code, out, _ = run("servo", "20 kg cm, 11.1 rad/s, 68 g, 12 V", "--test-sketch", "--board", "pca9685", "--json", "-o", t)
            self.assertEqual((json.loads(out)["arm_cm"], json.loads(out)["counted_g"]), (15, 1300))
            self.assertIn("channel 0 of a PCA9685", Path(json.loads(out)["program"]).read_text(encoding="utf-8"))
        code, _, err = run("servo", "LX-16A", "--test-sketch")
        self.assertEqual(code, 2)
        self.assertIn("cannot speak its bus", err)
        self.assertIn("`servo MG90S --test-sketch`", run("servo", "MG90S")[1])
        self.assertNotIn("--test-sketch", run("servo", "LX-16A")[1])
        r = w.load_robot("dog8", servo_name="MG90S")
        self.assertIn("`itwalks.py servo MG90S --test-sketch` writes a small program for this test alone", w.parts(r, still(r), {}, "pins"))


class ByName(unittest.TestCase):
    """controller.py: act(t, qpos, qvel, forward) -> {joint: angle}"""

    def setUp(self):
        self.r = w.load_robot("dog8")
        self.q, self.v = self.r.home.copy(), np.zeros(self.r.model.nv)

    def walk(self, c, times, **say):
        return np.array([[u[n] for n in self.r.names] for u in (c.act(t, self.q, self.v, **say) for t in times)])

    def test_it_is_the_same_walk(self):
        g = still(self.r)
        u = self.walk(loaded(self.r, g), np.arange(150) * .02)
        np.testing.assert_allclose(u, [law(self.r, g, i) for i in range(150)], atol=1e-4)

    def test_it_starts_smoothly_whatever_the_clock_says(self):
        g, home = still(self.r), self.r.home[self.r.qadr]
        c = loaded(self.r, g)
        a = self.walk(c, 7.3 + np.arange(100) * .02)
        np.testing.assert_allclose(a[0], home, atol=1e-4)
        self.assertLess(np.abs(np.diff(a, axis=0)).max(), .2)
        np.testing.assert_allclose(self.walk(c, np.arange(100) * .02), a, atol=1e-4)             # the clock was set back: from the start again
        c.act(9.9, self.q, self.v)
        self.assertEqual(c.act(9.9, self.q, self.v), c.act(9.9, self.q, self.v))                 # asked twice at the same moment, it says the same
        fast = self.walk(loaded(self.r, g), np.arange(1000) * .002)
        np.testing.assert_allclose(fast[::10], a, atol=1e-3)                                     # called ten times as often, it does not walk ten times as fast

    def test_it_stands_until_it_is_told_and_stops(self):
        g, home = still(self.r, drive=drive_for(self.r)), self.r.home[self.r.qadr]
        c = loaded(self.r, g)
        np.testing.assert_allclose(self.walk(c, np.arange(50) * .02, forward=0), np.tile(home, (50, 1)), atol=1e-4)
        a = self.walk(c, 1 + np.arange(100) * .02, turn=1, forward=0)
        self.assertLess(np.abs(np.diff(np.vstack([home, a]), axis=0)).max(), .25)
        self.assertGreater(np.ptp(a, axis=0).max(), .2)
        np.testing.assert_allclose(self.walk(c, 3 + np.arange(50) * .02, forward=0)[-1], home, atol=1e-4)

    def test_it_takes_only_what_the_robot_can_do(self):
        r, names = self.r, lambda g: re.search(r"def act\(t, qpos, qvel, (.*)\):", w.controller(r, g))[1]
        self.assertEqual(names(still(r)), "forward=1")                                           # `exam` then says: not tested, turning
        self.assertEqual(names(still(r, drive=drive_for(r, side=0))), "forward=1, turn=0")
        self.assertEqual(names(still(r, drive=drive_for(r))), "forward=1, side=0, turn=0")
        g = still(r, drive=drive_for(r, back=0))
        np.testing.assert_allclose(self.walk(loaded(r, g), np.arange(60) * .02, forward=-1), np.tile(r.home[r.qadr], (60, 1)), atol=1e-4)

    def test_the_exam_takes_it_as_it_is(self):
        r, g = dog()
        with tempfile.TemporaryDirectory() as t:
            w.export_xml(r, Path(t, "robot.xml"))
            Path(t, "controller.py").write_text(w.controller(r, g), encoding="utf-8")
            f = w.Robot(str(Path(t, "robot.xml")), "flat", "MG996R", foreign=True)
            c = w.Outside(Path(t, "controller.py"), f)
            self.assertEqual((c.stops, c.turns), (True, bool(w.steers(g) and g["drive"]["turn"])))
            far = []
            for robot, walker in ((r, w.Own(g)), (f, c)):
                sim = w.Sim(robot, 2)
                far.append(walker.run(sim, 2, 3.0)["distance"])
                sim.close()
            np.testing.assert_allclose(*far, atol=.03)


class Lists(unittest.TestCase):
    def test_a_foreign_body_gets_only_what_the_walk_needs(self):
        with tempfile.TemporaryDirectory() as t:
            r = w.Robot(stranger(t), "flat", "MG90S")
        res = dict(power=w.power_plan(r, 2., 3.), weights=w.weights(r))
        for board in ("pins", "pca9685"):
            text = w.parts(r, still(r), res, board)
            for word in ("Step-down", "lithium", "Fuse", "Bluetooth", "Capacitor", "MPU6050", "spare |", "Shopping"):
                self.assertNotIn(word, text)
            self.assertEqual("PCA9685" in text, board == "pca9685")
            self.assertEqual("V+" in text, board == "pca9685")
            self.assertIn("| FL_knee | MG90S |", text)
            self.assertIn("| -90 degrees |", text)
            self.assertRegex(text, r"has to give the servos 5 V and at least [\d.]+ A")
            self.assertIn("walk robot.xml --servo MG90S --servo-test", text)
        self.assertIn("MPU6050", w.parts(r, gait_for(r), res, "pins"))
        lifts = lambda x: re.search(r"\| MG90S \| (4 cm \| \d+ g \| \d+ g) \|", x)[1]
        for n in r.names[1::2]:                                     # as --servos writes a servo behind a gear
            r.servos[n] = dict(r.servos[n], name="MG90S 2:1", gear=[2, .9], torque=r.servos[n]["torque"] * 1.8)
        geared = w.parts(r, still(r), res, "pins")
        self.assertIn("| MG90S servo | 8 |", geared)                # that is what one buys, and what one tests on the table
        self.assertEqual(lifts(geared), lifts(text))

    def test_the_table_names_the_pins_of_the_sketch(self):
        r = w.load_robot("dog8")
        g = still(r)
        text, ino = w.parts(r, g, dict(power=w.power_plan(r, 2., 3.), weights=w.weights(r)), "pins"), w.sketch(r, g, "pins")
        self.assertNotIn("PCA9685", text)
        self.assertNotIn("servo board", text.replace("no servo board", ""))
        self.assertIn("lithium battery", text)
        rows = {l.split("|")[1].strip(): [x.strip() for x in l.split("|")[3:7]] for l in text.splitlines() if re.match(r"\| (fore|hind)", l)}
        lists = [m.split(", ") for m in re.findall(r"const byte PINS\[\] = \{(\d.*?)\};", ino)]
        for i, name in enumerate(r.names):
            self.assertEqual([re.sub("^(pin |GP)", "", x) for x in rows[name]], [p[i] for p in lists], name)


class Walk(unittest.TestCase):
    def test_a_foreign_body_from_file_to_board(self):
        with tempfile.TemporaryDirectory() as t:
            Path(t, "boxdog").mkdir()                       # a robot.xml is called like its folder
            args = ("walk", stranger(f"{t}/boxdog"), "--servo", "MG90S", "--walks", "300", "--once", "--threads", "2", "--no-video", "--no-steer", "-o", f"{t}/out")
            code, out, err = run(*args)
            self.assertIn(code, (0, 1), err)
            self.assertIn("Board program: ", out)
            self.assertIn("pins of an Uno, Nano, Mega, ESP32 or Pico", out)
            self.assertIn("--board pca9685", out)
            ino = Path(t, "out/arduino/boxdog/boxdog.ino").read_text(encoding="utf-8")
            self.assertIn("PINS[]", ino)
            self.assertIn("arduino/boxdog/boxdog.ino", Path(t, "out/report.md").read_text(encoding="utf-8"))
            self.assertNotIn("PCA9685", Path(t, "out/parts.md").read_text(encoding="utf-8"))
            r, g = w.Robot(f"{t}/boxdog/robot.xml", "flat", "MG90S"), json.loads(Path(t, "out/gait.json").read_text(encoding="utf-8"))
            r.name = "boxdog"
            self.assertEqual(w.sketch(r, g, "pins"), ino)


if __name__ == "__main__":
    unittest.main()
