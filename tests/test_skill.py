"""What an agent reads: every command in the texts exists and runs, every number has a source. Run: python tests/test_skill.py     (about a minute)"""
import contextlib
import io
import json
import math
import os
import re
import shlex
import sys
import tempfile
import tokenize
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SKILL = ROOT / "skills/itwalks"
sys.path.insert(0, str(SKILL / "scripts"))
import itwalks as w  # noqa: E402

mujoco = w.mujoco             # the tool loads it: on a Linux without a screen it first says how to draw

TEXTS = [SKILL / "SKILL.md", *sorted((SKILL / "references").glob("*.md"))]
NAMES = ("check", "limits", "diagnose", "walk", "servo", "motors", "exam", "race")
# written for the contract of 0.2: these come with the other three parts. Whoever merges the last one empties this set
PROMISED = {("walk", "--power"), ("walk", "--board"), ("walk", "--servos"), ("exam", "--power")}


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        try:
            code = w.main(list(args))
        except SystemExit as e:
            code = e.code
    return code, out.getvalue(), err.getvalue()


_help = {}


def options(name):
    if name not in _help:
        _help[name] = set(re.findall(r"(?<![\w-])--[a-z][a-z-]*", run(name, "--help")[1]))
    return _help[name]


def commands(path):
    """Every call of the tool in a text, as it would be typed: (line number, [arguments])."""
    found, fenced = [], False
    for k, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if line.startswith("```"):
            fenced = not fenced
            continue
        for text in [line] if fenced else re.findall(r"`([^`]+)`", line):
            text = re.sub(r"^(uv run )?(scripts/)?itwalks\.py ", "", text)
            if text.split(" ")[0] in NAMES and " " in text:
                found.append((k, shlex.split(text, comments=True)))
    return found


def missing(args):
    """Options of this call that another part of 0.2 brings and that are not here yet, and the call without them."""
    gone = [a for a in args if (args[0], a) in PROMISED and a not in options(args[0])]
    left = [a for i, a in enumerate(args) if a not in gone and (i == 0 or args[i - 1] not in gone)]
    return gone, left


LEGS = {f + s: (x, y) for f, x in (("F", .05), ("R", -.05)) for s, y in (("L", .045), ("R", -.045))}
CONTROLLER = '''import math

def act(t, qpos, qvel):
    """A trot, as agents hand it in: only the clock, a dict, no `forward`."""
    out, go = {}, min(1, max(0, t - .5))
    for leg, phase in dict(FL=0, RR=0, FR=.5, RL=.5).items():
        a = 2 * math.pi * (1.5 * t + phase)
        out[leg + "_hip"] = .25 * go * math.sin(a)
        out[leg + "_knee"] = .35 * go * max(0, math.cos(a))
    return out
'''


def body(folder):
    """A dog of eight small servos as an agent draws it: robot.xml, the same as a URDF, a controller, and our own robot.json."""
    legs = "".join(f'''<body name="{n}" pos="{x} {y} 0"><joint name="{n}_hip" axis="0 1 0" range="-1.2 1.2"/><geom type="capsule" fromto="0 0 0 -.015 0 -.04" size=".005" mass=".02"/>
<body name="{n}_shin" pos="-.015 0 -.04"><joint name="{n}_knee" axis="0 1 0" range="-1.2 1.2"/><geom type="capsule" fromto="0 0 0 .015 0 -.04" size=".004" mass=".006"/>
<geom type="sphere" pos=".015 0 -.04" size=".007" mass=".002"/></body></body>''' for n, (x, y) in LEGS.items())
    motors = "".join(f'<position joint="{n}_{j}" kp=".8"/>' for n in LEGS for j in ("hip", "knee"))
    Path(folder, "robot.xml").write_text(f'<mujoco model="pup"><compiler angle="radian"/><worldbody><geom type="plane" size="2 2 .1"/><body name="trunk" pos="0 0 .09"><freejoint/>'
                                         f'<geom type="box" size=".07 .035 .015" mass=".22"/>{legs}</body></worldbody><actuator>{motors}</actuator></mujoco>')
    link = lambda name, mass, shape, at="0 0 0": (f'<link name="{name}"><inertial><origin xyz="{at}"/><mass value="{mass}"/><inertia ixx="1e-5" iyy="1e-5" izz="1e-5" ixy="0" ixz="0" iyz="0"/></inertial>'
                                                  + "".join(f'<{k}><origin xyz="{at}"/><geometry>{shape}</geometry></{k}>' for k in ("visual", "collision")) + "</link>")
    joint = lambda name, up, down, at: (f'<joint name="{name}" type="revolute"><parent link="{up}"/><child link="{down}"/><origin xyz="{at}"/><axis xyz="0 1 0"/>'
                                        '<limit lower="-1.2" upper="1.2" effort="0.118" velocity="10.5"/></joint>')
    Path(folder, "robot.urdf").write_text('<robot name="pup">' + link("trunk", .22, '<box size=".14 .07 .03"/>') + "".join(
        link(n, .02, '<box size=".01 .01 .04"/>', "-.0075 0 -.02") + link(n + "_shin", .008, '<sphere radius=".007"/>', ".015 0 -.04")
        + joint(n + "_hip", "trunk", n, f"{x} {y} 0") + joint(n + "_knee", n, n + "_shin", "-.015 0 -.04") for n, (x, y) in LEGS.items()) + "</robot>")
    Path(folder, "controller.py").write_text(CONTROLLER)
    Path(folder, "robot.json").write_text((SKILL / "robots/dog8.json").read_text(encoding="utf-8"))
    Path(folder, "servos.json").write_text(json.dumps({f"{n}_{j}": {"name": "MG90S"} for n in LEGS for j in ("hip", "knee")}))


class Texts(unittest.TestCase):
    def test_every_command_in_the_texts_exists(self):
        """An agent copies them. In 0.1 the texts named a command for robot.json only, and nobody learned that `check robot.xml` works."""
        seen = set()
        calls = {f"cmd_{n}": unittest.mock.Mock(return_value=0) for n in NAMES}
        with unittest.mock.patch.multiple(w, **calls):
            for path in TEXTS:
                for k, args in commands(path):
                    seen.add(args[0])
                    with self.subTest(f"{path.name}:{k} {shlex.join(args)}"):
                        self.assertNotIn("...", args, "a command must be whole, so that it can be copied")
                        gone, left = missing(args)
                        code, _, err = run(*left)
                        self.assertEqual(code, 0, err[-300:])
                        if gone:
                            self.skipTest(f"{args[0]} {' '.join(gone)} comes with another part of 0.2")
        self.assertEqual(seen, set(NAMES))

    def test_the_commands_of_the_readme(self):
        """A visitor copies them, and nothing else in the tests read them."""
        text, calls = (ROOT / "README.md").read_text(encoding="utf-8"), {f"cmd_{n}": unittest.mock.Mock(return_value=0) for n in NAMES}
        lines = re.findall(r"^itwalks (.+)$", text, re.M) + re.findall(r"`uv run skills/itwalks/scripts/itwalks\.py ([^`]+)`", text)
        self.assertGreaterEqual(len(lines), 4)
        with unittest.mock.patch.multiple(w, **calls):
            for line in lines:
                with self.subTest(line):
                    args = shlex.split(line, comments=True)
                    code, _, err = run(*args)
                    self.assertEqual(code, 0, err[-300:])
                    if args[0] == "exam":
                        self.assertIn("-o", args, "without it exam prints numbers and leaves no page")

    def test_the_numbers_and_links_of_the_readme(self):
        """How many walks and servos it names, and every file of the repository that it links. The pictures are tested with the site."""
        text = re.sub(r"<!--.*?-->", "", (ROOT / "README.md").read_text(encoding="utf-8"), flags=re.S)
        self.assertIn(f"has {len(w.SERVOS)} and says", text)
        four, two = (w.effort(unittest.mock.Mock(feet=[0] * n)) for n in (4, 2))
        self.assertIn(f"itwalks tries {four:,} of them, {two:,} for two legs", text)
        for link in re.findall(r"\]\((?!https?:|#|assets/)([^)#]+)", text):
            self.assertTrue((ROOT / link).exists(), link)

    def test_every_option_in_the_texts_exists(self):
        known = set().union(*map(options, NAMES)) | {"--version", "--help"}
        for path in TEXTS:
            for k, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                for o in sorted({o for x in re.findall(r"`([^`]+)`", line) for o in re.findall(r"(?<![\w-])--[a-z][a-z-]*", x)}):
                    with self.subTest(f"{path.name}:{k} {o}"):
                        if o not in known and any(o == p for _, p in PROMISED):
                            self.skipTest(f"{o} comes with another part of 0.2")
                        self.assertIn(o, known)

    def test_the_road_runs_as_it_stands_in_the_skill(self):
        """Every command of SKILL.md, typed as it stands there, on a robot.xml that this tool did not write. Only the search is short."""
        ready = "--power" in options("exam")
        with tempfile.TemporaryDirectory() as t:
            body(t)
            here = os.getcwd()
            os.chdir(t)
            try:
                for k, args in commands(TEXTS[0]):
                    with self.subTest(f"SKILL.md:{k} {shlex.join(args)}"):
                        gone, left = missing(args)
                        if args[0] == "exam" and not ready:
                            self.skipTest("exam takes a controller that returns a dict, and a folder after -o, with the exam part of 0.2")
                        quick = ["--walks", "600", "--once", "--no-steer", "--no-video"] if args[0] == "walk" else []
                        code, out, err = run(*left, *quick, *(["--threads", "2"] if args[0] in ("walk", "exam") else []))
                        self.assertIn(code, (0, 1) if args[0] in ("walk", "exam") else (0,), err[-300:])
                        self.assertTrue(out)
                        if args[0] == "check":
                            self.assertEqual(bool(list(Path(t).glob("*-check.png"))), not w.NO_GRAPHICS, out)
                        if args[0] == "walk":
                            left, = Path(t).glob("*-walk")
                            for f in ("robot.html", "controller.py", "parts.md", "report.md"):
                                self.assertTrue((left / f).is_file(), f)
                            self.assertTrue(list((left / "arduino").glob("*/*.ino")))
                        if args[0] == "exam":
                            self.assertRegex(out.lstrip().splitlines()[0], "WALK")                 # one agent cut the text and never saw a verdict in line 21
                            if not hasattr(w, "leave_page"):
                                self.skipTest("ran, but its page comes with the page part of 0.2")
                            self.assertTrue(Path(t, "robot-exam/robot.html").is_file())
                        if gone:
                            self.skipTest(f"ran without {' '.join(gone)}, which comes with another part of 0.2")
            finally:
                os.chdir(here)

    def test_a_urdf_from_a_cad_skill_goes_the_same_road(self):
        with tempfile.TemporaryDirectory() as t:
            body(t)
            a, b = w.load_robot(f"{t}/robot.urdf"), w.load_robot(f"{t}/robot.xml", servo_name="MG90S")
            self.assertAlmostEqual(a.mass, b.mass, delta=.001)
            self.assertEqual((a.nu, len(a.feet)), (8, 4))
            np.testing.assert_allclose(a.speed, w.servo("MG90S")["speed"])
            np.testing.assert_allclose(a.stall, w.servo("MG90S")["torque"])

    def test_python_3_11_can_read_the_script(self):
        """Up to 3.11 the braces of an f-string may hold neither its own quote nor a backslash. A newer Python says nothing, and the script then stops on the first line."""
        if sys.version_info < (3, 12):
            return                                                              # it was imported
        for path in (*sorted(SKILL.glob("*/*.py")), *sorted(SKILL.glob("examples/*/*.py")), *sorted((ROOT / "tests").glob("*.py"))):
            open_, bad = [], []
            with open(path, "rb") as f:
                for t in tokenize.tokenize(f.readline):
                    kind, quote = tokenize.tok_name[t.type], re.sub(r"^[a-zA-Z]*", "", t.string)
                    quote = quote[:3] if quote[:3] in ('"""', "'''") else quote[:1]
                    if kind in ("STRING", "FSTRING_START") and any(quote[0] == q[0] and (len(q) == 1 or len(quote) == 3) for q in open_) or open_ and kind == "STRING" and "\\" in t.string:
                        bad.append(t.start[0])
                    open_ = open_ + [quote] if kind == "FSTRING_START" else open_[:-1] if kind == "FSTRING_END" else open_
            self.assertEqual(bad, [], path.name)

    def test_the_skill_is_read_in_seconds(self):
        text = TEXTS[0].read_text(encoding="utf-8")
        self.assertLessEqual(len(text.split()), 700)
        road = [args[0] for _, args in commands(TEXTS[0])]
        self.assertEqual(road[:4], ["servo", "check", "walk", "exam"])
        self.assertLess(commands(TEXTS[0])[2][0], 30, "the command that saves the most time stands on the first screen")

    def test_head_of_the_skill(self):
        _, head, _ = TEXTS[0].read_text(encoding="utf-8").split("---\n", 2)
        keys = dict(x.split(": ", 1) for x in head.strip().splitlines())
        self.assertEqual(set(keys), {"name", "description", "license"})
        self.assertLessEqual(len(keys["description"]), 1024)
        for bad in (": ", " #"):                                                # would end or break the value in YAML
            self.assertNotIn(bad, keys["description"])
        self.assertNotRegex(keys["description"], r"(?i)\b(amps?|BEC|buck|18650|LiPo)\b")        # not on every question about a battery

    def test_links_and_versions(self):
        for path in TEXTS:
            for link in re.findall(r"\]\(([^)#\s]+)[^)]*\)", path.read_text(encoding="utf-8")):
                if "://" not in link:
                    self.assertTrue((path.parent / link).exists(), f"{path.name}: {link}")
        self.assertEqual({p.name for p in TEXTS[1:]} - {"servos.md"}, set(re.findall(r"references/([a-z-]+\.md)", TEXTS[0].read_text(encoding="utf-8"))))
        plugin, market = (json.loads((ROOT / ".claude-plugin" / f).read_text(encoding="utf-8")) for f in ("plugin.json", "marketplace.json"))
        self.assertEqual(plugin["version"], w.__version__)
        self.assertEqual(plugin["name"], market["plugins"][0]["name"])


    def test_how_many_servos_each_board_takes(self):
        if not hasattr(w, "PINS"):
            self.skipTest("--board pins comes with the board part of 0.2")
        text = (SKILL / "references/sketch.md").read_text(encoding="utf-8")
        for board, (_, pins) in w.PINS.items():
            self.assertRegex(text, rf"{board.split(', ')[-1]} up to {len(pins)}\b")


class Model(unittest.TestCase):
    """`servo NAME --model`: agents opened 6,000 lines of code to copy these numbers, or took them from a shop."""

    def test_it_is_the_servo_of_the_exam(self):
        for name in ("MG90S", "STS3215", "AX-12A"):
            with tempfile.TemporaryDirectory() as t:
                body(t)
                r = w.load_robot(f"{t}/robot.xml", servo_name=name)
            m, x = r.model, {k: v["value"] for k, v in w.servo_model(w.servo(name))["model"].items()}
            a, j = 0, r.dadr[0]
            for ours, theirs in ((x["torque"], m.actuator_forcerange[a, 1]), (x["inertia"], m.dof_armature[j]), (x["friction"], m.dof_frictionloss[j]),
                                 (x["torque"] / x["speed"], m.dof_damping[j]), (x["stiffness"], m.actuator_gainprm[a, 0]), (x["play"], r.play), (x["lasting"], x["lasting"])):
                self.assertAlmostEqual(ours / theirs, 1, delta=.01, msg=name)
            self.assertAlmostEqual(x["delay"], (w.EXAM["delay"] - 1) * w.CTRL_DT)

    def test_the_lines_for_mujoco_behave_like_the_servo(self):
        out = w.servo_model(w.servo("MG90S"))
        joint, act = out["mujoco"]["joint"], out["mujoco"]["actuator"]
        joint, act = joint.replace("<joint", '<joint name="j" axis="0 -1 0"'), act.replace("<position", '<position joint="j"')
        xml = lambda grams: (f'<mujoco><compiler angle="radian"/><option timestep=".001" integrator="implicitfast"/><worldbody><body>{joint}'
                             f'<geom type="sphere" pos=".04 0 0" size=".001" mass="{grams / 1000}"/></body></worldbody><actuator>{act}</actuator></mujoco>')
        top = out["model"]["torque"]["value"] / 9.81 / .04 * 1000                  # grams at 4 cm that it can just lift
        for grams, lifts in ((.85 * top, True), (1.15 * top, False)):
            m = mujoco.MjModel.from_xml_string(xml(grams))
            d = mujoco.MjData(m)
            d.ctrl[0] = .5
            mujoco.mj_step(m, d, 3000)
            self.assertEqual(d.qpos[0] > .3, lifts, f"{grams:.0f} g")
        m = mujoco.MjModel.from_xml_string(xml(.01))
        d = mujoco.MjData(m)
        d.ctrl[0], fastest = 60, 0
        for _ in range(1500):
            mujoco.mj_step(m, d)
            fastest = max(fastest, d.qvel[0])
        self.assertAlmostEqual(fastest / out["model"]["speed"]["value"], 1, delta=.05)

    def test_every_number_says_where_it_comes_from(self):
        words = re.compile(r"measured|similar|listed|estimate|our rule|our calculation|maker|Worked out|yours|borrowed|your ")
        for name in w.SERVOS:
            out = w.servo_model(w.servo(name))
            self.assertLessEqual({"torque", "speed", "inertia", "play", "delay", "stiffness", "lasting", "weight"}, set(out["model"]))
            for k, x in out["model"].items():
                self.assertRegex(x["says"], words, f"{name} {k}")
                self.assertNotIn("..", x["says"])
            if w.SERVOS[name]["basis"] in ("listed", "estimate"):
                self.assertIn("nobody's test", out["model"]["torque"]["says"], name)
            self.assertIn("our rule", out["model"]["inertia"]["says"])               # nobody measured it: never sell it as a fact

    def test_the_command(self):
        code, out, _ = run("servo", "MG90S", "--model")
        self.assertEqual(code, 0)
        for part in ("0.118 N m", "measured", "22 copies", "the shop says 0.176", "10.5 rad/s", "<joint ", "<position "):
            self.assertIn(part, out)
        code, out, _ = run("servo", "MG996R 600 g at 10 cm", "--model", "--json")
        self.assertEqual(code, 0)
        self.assertAlmostEqual(json.loads(out)["model"]["torque"]["value"], .589, delta=.001)
        code, out, err = run("servo", "ds32", "--model")                             # never a servo that nobody named
        self.assertEqual((code, out), (2, ""))
        self.assertIn("DS3218", err)


class Print(unittest.TestCase):
    """The sizes in print.md. Nobody measured them here, so each has to say where it comes from."""
    ROWS = [[c.strip() for c in x.strip("| \n").split("|")] for x in (SKILL / "references/print.md").read_text(encoding="utf-8").splitlines() if re.match(r"\| [A-Z]+[\w-]*\d.* \|", x)]

    def test_twelve_servos_each_number_with_its_source(self):
        names = [n for r in self.ROWS for n in re.sub(" ~", "", r[0]).split(", ")]
        self.assertEqual(len(names), 12)
        self.assertLessEqual(set(names), set(w.SERVOS))
        for r in self.ROWS:
            self.assertEqual(len(r), 9, r[0])
            for cell in r[1:]:
                self.assertRegex(cell, r"^[\d. x]+(, one per ear)? [ds~Le]$")
        text = (SKILL / "references/print.md").read_text(encoding="utf-8").split("## Sources")[1]
        for n in names:
            self.assertIn(n, text)

    def test_the_sizes_fit_each_other_and_the_servo_table(self):
        num = lambda c: [float(x) for x in re.findall(r"\d+(?:\.\d+)?", c)]
        for r in self.ROWS:
            (length, wide, high), (under,), (thick,), (ears,), holes, (hole,), (end,), (tip,) = map(num, r[1:])
            self.assertTrue(length < holes[0] < ears and 0 < end < length / 2 and under + thick < high < tip and hole < (ears - length) / 2, r[0])
            for n in re.sub(" ~", "", r[0]).split(", "):
                size = sorted(np.array(w.SERVOS[n]["size"][:2]) * 1000)
                self.assertLess(max(abs(size[1] - length), abs(size[0] - wide)), 1.01, n)


if __name__ == "__main__":
    unittest.main()
