"""The robot dog: drawn anew and put together on the computer. Needs manifold3d, else it is skipped. Run: python tests/test_dog.py     (about 20 s)"""
import importlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOG = ROOT / "dog"
sys.path[:0] = [str(DOG), str(ROOT / "skills/itwalks/scripts")]
try:
    import manifold3d  # noqa: F401
except ImportError:
    manifold3d = None


def drawn(*words):
    """dog.py as if called with these words."""
    old = sys.argv
    sys.argv = ["dog.py", *words]
    try:
        for name in ("dog", "bench", "shapes", "guide", "strength"):
            sys.modules.pop(name, None)
        return importlib.import_module("dog"), importlib.import_module("bench")
    finally:
        sys.argv = old


@unittest.skipUnless(manifold3d, "manifold3d is not installed")
class Dog(unittest.TestCase):
    def holds(self, *words):
        d, bench = drawn(*words)
        said = []
        self.assertTrue(bench.check(d, d.robot(), said.append), "\n".join(said))
        return d, bench

    def test_nothing_meets_and_it_can_be_put_together(self):
        self.holds()

    def test_one_changed_word_gives_the_dog_for_the_other_servo(self):
        d, _ = self.holds("SERVO=MG996R")
        self.assertEqual((d.L1, d.EAR), (80, 44.0 - 26.8))

    def test_the_check_finds_a_fault(self):
        for word in ("ROLL=30", "FIT=1.4"):                                   # a leg that hits the body; pockets so wide that no plastic is left around the inserts
            d, bench = drawn(word)
            self.assertFalse(bench.check(d, d.robot(), lambda text: None), word)

    def test_the_battery_cannot_slide_into_the_body_nor_out(self):
        d, bench = drawn()
        from shapes import box
        whole = d.drawer()
        d.drawer = lambda: whole ^ box((-999, -15, -99), (999, 15, -7))       # a door that is smaller than the tunnel
        said = []
        self.assertFalse(bench.check(d, d.robot(), said.append))
        self.assertIn("NOT HELD", next(line for line in said if "into the body" in line))
        self.assertNotIn("NOT HELD", next(line for line in said if "1 mm out" in line))

    def test_beams_bend_as_in_the_textbook(self):
        drawn()
        from shapes import box
        strength = importlib.import_module("strength")
        got = strength.solve(box((0, 0, 0), (80, 8, 10)), [(box((-1, -1, -1), (.1, 9, 11)), (1, 1, 1))], [(box((79.9, -1, -1), (81, 9, 11)), (0, 0, -40.0), (0, 0, 0), (80, 4, 5))], walls=99, skin=99, h=1.0)
        self.assertAlmostEqual(got["moves"], 40 * 80 ** 3 / (3 * strength.STIFF * 8 * 10 ** 3 / 12), delta=.06 * got["moves"])
        self.assertAlmostEqual(got["along"][0], 6 * 40 * 80 / (8 * 10 ** 2), delta=.2 * got["along"][0])          # read in the middle of the outermost cubes, so a little low

    def test_the_shopping_list_has_enough_of_everything(self):
        for words in ((), ("SERVO=DS3225",), ("SERVO=MG996R",)):
            d, bench = drawn(*words)
            guide = importlib.import_module("guide")
            W = json.loads((DOG / "print/sliced.json").read_text(encoding="utf-8"))
            grams = {v["name"]: v for v in W.values()}
            weigh = {k: grams.get(k, dict(grams=2, minutes=1)) for k in d.PRINT}
            for _, rows in guide.shopping(d, d.robot(), weigh):               # asserts inside that the packs suffice
                for name, need, pack, a, b, *_ in rows:
                    self.assertGreater(a + b, 0, name)

    def test_the_guide_counts_every_screw(self):
        d, bench = drawn()
        text = (DOG / "build.md").read_text(encoding="utf-8")
        need = [re.search(r"You need: (.*?)\.\*\n", step, re.S)[1] for step in text.split("\n## ")[1:]]
        many = lambda what: [sum(int(n) for n in re.findall(rf"(\d+) {what}", line)) for line in need]
        items = d.robot()
        eight, long = many("M3 x 8"), many("M3 x 12")
        leg = sum(eight[5:8])                                                 # thigh, fork, shin: the first leg; three more in step 9
        self.assertEqual(4 * leg + sum(eight[9:]), sum(i.name == "screw M3x8" for i in items))
        self.assertEqual(sum(long), sum(i.name == "screw M3x12" for i in items))
        self.assertNotIn("{", text)

    def test_the_power_board_crosses_no_wires(self):
        for word in ("SERVO=DS3235", "SERVO=DS3225"):
            d, _ = drawn(word)
            guide = importlib.import_module("guide")
            taken = [c for first, many, a, b, wires in d.groups() for c in range(a, b + 1)]
            self.assertEqual(len(taken), len(set(taken)), "two plus rails touch")
            self.assertEqual(len({column for _, _, column in guide.plugs(d)}), 12)
            for _, group, column in guide.plugs(d):
                first, many, a, b, wires = d.groups()[group - 1]
                self.assertTrue(first <= column < first + many and a <= column <= b and column not in wires)
            thin, first, last, minus = guide.sense(d)
            self.assertNotIn(last, taken, "the bare leg of the resistor meets a plus rail")
            self.assertEqual(first, thin + 1, "one drop of solder joins them")
            used = {column for _, _, column in guide.plugs(d)} | {c for *_, wires in d.groups() for c in wires} | {last} | ({11, 14} if word == "SERVO=DS3235" else set())
            self.assertNotIn(minus, used, "the single pin on row F stands in a hole that is taken")
            for first, many, a, b, wires in d.groups() if word == "SERVO=DS3225" else ():          # the capacitors that stand: their plus leg reaches the rail of its group, their minus leg the wire on row F, and both keep away from the resistor
                self.assertTrue(a <= first - 1 and last not in (first - 1, first + 1))
            self.assertEqual(guide.feeds(d)[0][1:], (d.groups()[0][0], d.groups()[0][0] + d.groups()[0][1] - 1))
            self.assertEqual([sum(a <= c <= b for *_, c in guide.plugs(d)) for _, a, b in guide.feeds(d)], [g[1] for g in d.groups()])

    def test_half_of_the_servos_turn_backwards_and_the_program_knows_which(self):
        d, _ = drawn()
        way = d.directions()
        self.assertEqual(sum(v < 0 for v in way.values()), 6)
        for ino in DOG.glob("**/arduino/*/*/*.ino"):
            text = ino.read_text(encoding="utf-8")
            names = re.search(r'NAMES\[\] PROGMEM = "([^"]*)"', text)[1].split()
            signs = re.search(r"WAY\[N\] = \{([^}]*)\}", text)[1].split(", ")
            self.assertEqual([s.startswith("-") for s in signs], [way[n] < 0 for n in names], ino)
            self.assertIn("STAND_ALONE = false", text)

    def test_the_jig_puts_every_horn_where_the_phone_wants_the_leg(self):
        """All servos in the middle, all horns on by the jig: then the legs stand in the zero pose of the robot file, which the phone draws. So nobody hears of a tooth that is off."""
        import numpy as np
        for servo in ("DS3235", "MG996R"):
            d, bench = drawn(f"SERVO={servo}")
            file = json.loads((ROOT / f"web/flash/robots/dog-{servo.lower()}.json").read_text(encoding="utf-8"))
            self.assertEqual((file["name"], file["rest_after"], file["servo"]["jig"], file["servo"]["teeth"]), (f"dog-{servo}", d.REST, True, 25))
            walk = json.loads((DOG / ("." if servo == "DS3235" else "mg996r") / "walk/gait.json").read_text(encoding="utf-8"))
            self.assertEqual(file["walk"]["freq"], round(walk["freq"], 5), "python web/flash/make.py")
            self.assertEqual([(j["low"], j["high"]) for j in file["joints"][:3]], [(-d.ROLL, d.ROLL), (-d.SWING, d.SWING), (-d.FOLD, d.STRETCH)], "python web/flash/make.py")
            F, items = bench.frames(d, {j["name"]: j["zero"] for j in file["joints"]}), d.robot()
            corners = lambda i: F[i.link][0] @ i.shape.to_mesh().vert_properties[:, :3].astype(float).T + F[i.link][1][:, None]
            for j in file["joints"]:
                leg, joint = j["name"].split("_")
                sx, sy = bench.LEGS[leg]
                holds, turns, word, cap = {"roll": ("trunk", "hip", "roll servo", "ROLL"), "thigh": ("thigh", "hip", "hip servo", "HIP"), "knee": ("thigh", "shin", "knee servo", "KNEE")}[joint]
                here = lambda i: holds != "trunk" or i.shape.bounding_box()[0] * sx > 0 and i.shape.bounding_box()[1] * sy > 0
                R, axis = F[f"{leg}_{turns}"]
                out = R @ np.array([sx, 0, 0.] if joint == "roll" else [0, -sy, 0.])                          # the shaft, away from its servo
                V = corners(next(i for i in items if i.name == word and i.link == (holds if holds == "trunk" else f"{leg}_{holds}") and here(i)))
                flat = lambda p: p - (p @ out) * out
                long = flat((V.max(1) + V.min(1)) / 2 - axis if joint == "roll" else V.mean(1) - axis)                       # to its long end
                u = -long / np.linalg.norm(long)                                                            # as on the jig: the long end lies to the left
                v = np.cross(out, u)
                screws = [corners(i).mean(1) - axis for i in items if i.link == f"{leg}_{turns}" and i.name == "screw M3x8" and abs((R @ i.way) @ out) > .9 and np.linalg.norm(flat(corners(i).mean(1) - axis)) < 10]
                self.assertEqual(len(screws), 4, j["name"])
                for s in screws:                                                                           # the four threads of the horn
                    off = (np.degrees(np.arctan2(s @ v, s @ u)) - 45 - d.horn_angles()[cap if cap == "ROLL" else f"{cap} {'L' if sy > 0 else 'R'}"] + 45) % 90 - 45
                    self.assertLess(abs(off), .6, f"{servo} {j['name']}")

    def test_the_bottle_and_the_scale_ask_what_a_good_servo_can(self):
        servos = {s["name"]: s for s in json.loads((ROOT / "skills/itwalks/references/servos.json").read_text(encoding="utf-8"))["servos"]}
        drawn()
        guide = importlib.import_module("guide")
        for name, (six, _) in guide.AT_SIX.items():
            self.assertEqual(six, next(a["torque"] for a in servos[name]["at"] if a["volts"] == 6), name)
        for f, name in ((DOG / "build.md", "DS3235"), (DOG / "ds3225/build.md", "DS3225"), (DOG / "mg996r/build.md", "MG996R")):
            text, (six, arm) = f.read_text(encoding="utf-8"), guide.AT_SIX[name]
            kg, cm = re.search(r"Hang \*\*([\d.]+) kg\*\* on the stick, a bottle of water, (\d+) cm", text).groups()
            self.assertEqual(int(cm), arm)
            exam = json.loads((DOG / ("mg996r" if name == "MG996R" else ".") / "walk/result.json").read_text(encoding="utf-8"))["must_lift"][0]
            least = exam["grams"] / exam["counted"] * six                         # what the exam of its walk asks for: a servo that lifts less gives a dog that we have not seen walk
            self.assertTrue(.7 * six < float(kg) * 9.81 * arm / 100 < max(.86 * six, 1.01 * least), f"{name}: {kg} kg")
            self.assertGreater(float(kg) * 9.81 * arm / 100, .97 * least, f"{name}: the guide lets a servo pass that is too weak for the walk")
            blow, nm, most = re.search(r"until it shows \*\*([\d.]+) kg, ten seconds\*\*\. That is ([\d.]+) N m.*?at ([\d.]+) kg even a good servo gives way", text).groups()
            self.assertLessEqual(float(most) * float(nm) / float(blow), 1.06 * six)

    def test_the_first_battery_meets_nothing_that_was_not_measured(self):
        """The order of step 2: beep, then volts, and only then the ESP32 on its converter. And no plug goes in while the battery is on."""
        for f in (DOG / "build.md", DOG / "ds3225/build.md", DOG / "mg996r/build.md"):
            text = f.read_text(encoding="utf-8")
            at = [text.index(x) for x in ("Leave their sockets off the ESP32", "First without the battery", "Then the volts", "only now its two sockets onto 5V and GND", "The boards")]
            self.assertEqual(at, sorted(at))
            for n, head in ((3, "## 3."), (5, "## 5."), (8, "## 8."), (13, "## 13.")):
                step = text.split(head)[1].split("\n## ")[0]
                self.assertRegex(step, r"Battery off[^\n]*(?:brown or black wires? on row F)", n)
        list_ = (DOG / "parts.md").read_text(encoding="utf-8")
        for word in ("USB cable with data", "Not RDS3235", "50 pins", "| 20 | 40 |", "No charger for LiPo batteries yet?", "metal film, 1%"):
            self.assertIn(word, list_)

    def test_the_front_page_of_the_project_says_what_the_papers_say(self):
        readme, papers = (ROOT / "README.md").read_text(encoding="utf-8"), [DOG / "parts.md", DOG / "mg996r/parts.md"]
        self.assertEqual(re.findall(r"%\w+%", readme), [], "a number that nobody has filled in")
        row = lambda name: re.findall(r"\d+(?:\.\d+)?", next(line for line in readme.splitlines() if line.startswith(f"| {name} |")))
        for k, f in enumerate(papers):
            text = f.read_text(encoding="utf-8")
            self.assertLessEqual(abs(int(row("To buy")[k]) - int(re.search(r"Together \*\*about (\d+) dollars", text)[1])), 5)
            self.assertLessEqual(abs(int(row("Prints in")[k]) - sum(map(int, re.search(r"prints in (\d+) hours.*?and (\d+) hours more", text).groups()))), 3)
        self.assertIn(f"{len(re.findall(r'^## [0-9]+[.] ', (DOG / 'build.md').read_text(encoding='utf-8'), re.M))} steps", readme)

    def test_every_part_is_one_piece_and_fits_the_bed(self):
        d, bench = drawn()
        for name in d.PRINT:
            s = bench.lying(d, name)
            b = s.bounding_box()
            self.assertEqual(len(s.decompose()), 1, name)
            self.assertLessEqual(max(b[3] - b[0], b[4] - b[1]), 220, name)
            self.assertGreater(s.slice(.1).area(), 80 if b[5] > 8 else 25, f"{name} stands on almost nothing")

    def test_the_files_beside_it_are_those_of_the_drawing(self):
        d, bench = drawn()
        guide = importlib.import_module("guide")
        have = {p.name for p in (DOG / "print").glob("*.stl")}
        self.assertEqual(have, {guide.file_name(d, k) for k in d.PRINT})
        text = (DOG / "build.md").read_text(encoding="utf-8") + (DOG / "README.md").read_text(encoding="utf-8")
        for file in re.findall(r"\]\((?!http)([^)#]+)\)", text) + re.findall(r'<img src="([^"]+)"', text):
            self.assertTrue((DOG / file).exists(), file)
        for f in ("mg996r/build.md", "ds3225/build.md", "ds3225/parts.md"):
            small = (DOG / f).read_text(encoding="utf-8")
            for file in re.findall(r"\]\((?!http)([^)#]+)\)", small) + re.findall(r'<img src="([^"]+)"', small):
                self.assertTrue((DOG / f).parent.joinpath(file).exists(), f"{f}: {file}")

    def test_the_papers_for_the_ds3225_are_those_of_the_drawing(self):
        """It takes the same parts and a third regulator. `dog.py` writes its papers with all the others: older ones would show the wrong plan of the power board."""
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run([sys.executable, "-B", str(DOG / "dog.py"), "make", f"out:{tmp}"], check=True, stdout=subprocess.DEVNULL)
            for f in ("parts.md", "build.md", "pictures/power_board.svg", "pictures/wiring.svg"):
                new = Path(tmp, "ds3225", f).read_text(encoding="utf-8")
                self.assertEqual(new, (DOG / "ds3225" / f).read_text(encoding="utf-8"), f"ds3225/{f} is an older one: python dog/dog.py")
                self.assertNotEqual(new, (DOG / f).read_text(encoding="utf-8"), f)
            self.assertEqual(Path(tmp, "parts.md").read_text(encoding="utf-8"), (DOG / "parts.md").read_text(encoding="utf-8"), "python dog/dog.py")
        less, more = re.search(r"cost about (\d+) dollars less, but a third regulator costs (\d+) more", (DOG / "parts.md").read_text(encoding="utf-8")).groups()
        price = lambda f, what: int(re.search(rf"^\| {what}.*?\| (\d+) \| [A-Z]", (DOG / f).read_text(encoding="utf-8"), re.M)[1])
        self.assertLessEqual(abs(price("parts.md", "DS3235 servo") - price("ds3225/parts.md", "DS3225 servo") - int(less)), 1)
        self.assertLessEqual(abs(price("ds3225/parts.md", "Regulator") - price("parts.md", "Regulator") - int(more)), 1)
        self.assertRegex((ROOT / "README.ru.md").read_text(encoding="utf-8"), rf"на {less} долл\w+ меньше, [^.]*ещё {more} долл")

    def test_the_guide_says_what_stands_on_the_phone(self):
        """Every slanted word of the guide is a button or a title of the pages, letter by letter."""
        pages = "".join((ROOT / f).read_text(encoding="utf-8") for f in ("firmware/pages/app.js", "web/flash.html", "web/flash/flash.js", "skills/itwalks/scripts/itwalks_core/robot_file.py"))
        pages = pages.replace("All ${robot.joints.length} found", "All 12 found")
        for f in (DOG / "build.md", DOG / "ds3225/build.md", DOG / "mg996r/build.md"):
            text = "\n".join(line for line in f.read_text(encoding="utf-8").split("\n") if "You need: " not in line)
            words = set(re.findall(r"(?<![*\w])\*([^*\n]+)\*(?!\*)", text)) - {"Slanted words", "0"}
            self.assertNotRegex(text, r"\brear\b")                             # back left, as the phone says it
            says = {j["says"].split(" ", 2)[2] for j in json.loads((ROOT / f"web/flash/robots/dog-{'mg996r' if 'mg996r' in f.parts else 'ds3235'}.json").read_text(encoding="utf-8"))["joints"]}
            self.assertEqual(says, {"roll", "hip", "knee"}, "python web/flash/make.py")            # as on the caps of the jig
            page = re.search(r"flash\.html#([\w-]+)\)", text)[1]
            self.assertIn(f"'{page}'", pages)
            self.assertGreater(len(words), 25)
            self.assertEqual([x for x in sorted(words) if x not in pages], [], f)
            for old in ("Serial Monitor", "Arduino IDE", "pin 34", "send `"):
                self.assertNotIn(old, text)
            self.assertIn("pin 33", text)
        for f in DOG.glob("**/pictures/*.svg"):
            self.assertNotIn("34", re.findall(r">[^<]*(?:pin|battery)[^<]*<", f.read_text(encoding="utf-8")).__str__(), f)


class Programs(unittest.TestCase):
    @unittest.skipUnless(shutil.which("c++") and os.name != "nt", "no C++ compiler, or no sockets as on an ESP32")
    def test_the_programs_compile_for_an_esp32(self):
        sys.path.insert(0, str(Path(__file__).parent))
        from test_board import BOARDS, STUBS
        inos = sorted(DOG.glob("**/arduino/*/*/*.ino"))
        self.assertEqual(len(inos), 4)
        for ino in inos:
            self.assertIn('WIFI_PASSWORD[] = "write-your-own"', ino.read_text(encoding="utf-8"))
            for board in ("ESP32", "ESP32, old core"):
                p = subprocess.run(["c++", "-std=c++17", "-Wall", "-fsyntax-only", "-DLIVE", *BOARDS[board], "-I", str(STUBS), f'-DSKETCH="{ino.as_posix()}"', str(STUBS / "live.cpp")], capture_output=True, text=True)
                self.assertEqual(p.returncode, 0, f"{ino.name}, {board}: {p.stderr[:800]}")

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_it_lies_down(self):
        """Asked with l, after a minute without a command, on a low battery: slowly folded, then no pulse at all."""
        sys.path.insert(0, str(Path(__file__).parent))
        from test_board import BOARDS, STUBS
        for ino in sorted(DOG.glob("**/arduino/pca9685/*/*.ino")):
            with tempfile.TemporaryDirectory() as tmp:
                own, exe = Path(tmp, "s.ino"), str(Path(tmp, "s"))
                own.write_text(ino.read_text(encoding="utf-8").replace("#define PHONE 1 ", "#define PHONE 0 "), encoding="utf-8")
                subprocess.run(["c++", "-std=c++17", *BOARDS["ESP32"], "-I", str(STUBS), f'-DSKETCH="{own.as_posix()}"', str(STUBS / "run.cpp"), "-o", exe], check=True, capture_output=True)

                def play(steps, *events, watch=True):
                    env = dict(os.environ, EEPROM=str(Path(tmp, "rom"))) | ({"WATCH": "1"} if watch else {})
                    out = subprocess.run([exe, str(steps), "0!volts=11.5", *events], capture_output=True, text=True, check=True, env=env).stdout
                    return [[float(v) for v in line.split()[1:]] for line in out.splitlines() if line[0] != "#"]
                for word, steps, events in (("asked", 1200, ("10:g", "600:w", "700:l")), ("alone", 4200, ("10:g",)), ("low battery", 1200, ("10:g", "600!volts=9"))):
                    P = play(steps, *events)
                    self.assertGreater(min(P[500]), 0, word)                  # it stands
                    self.assertEqual(max(P[-1]), 0, word)                     # it lies
                    last = next(p for p in reversed(P) if max(p) > 0)
                    self.assertGreater(abs(last[2] - 1500), 1.4 * abs(P[500][2] - 1500), word)     # and folded its knees before that
            self.assertIn("data-k=l>Lie down", (ino.parent / "phone.h").read_text(encoding="utf-8"))

    def test_the_walk_is_the_one_that_was_examined(self):
        for folder, verdict in ((DOG, "WALKS"), (DOG / "mg996r", "WALKS, WITH PROBLEMS")):
            self.assertIn(verdict, (folder / "walk/report.md").read_text(encoding="utf-8").splitlines()[0])
            freq = json.loads((folder / "walk/gait.json").read_text(encoding="utf-8"))["freq"]
            for ino in folder.glob("arduino/*/*/*.ino"):
                self.assertIn(f"{freq:.2f} steps per second", ino.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
