"""`itwalks.py dog`: the finished project in a folder, its numbers, and what is said when something does not fit. The network is a stub. With manifold3d also a real change, some 30 s. Run: python tests/test_dog_command.py"""
import contextlib
import hashlib
import http.client
import importlib.util
import io
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import unittest.mock
import urllib.error
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool import w  # noqa: E402

spec = importlib.util.spec_from_file_location("dog_change", ROOT / "dog/change.py")
change = importlib.util.module_from_spec(spec)
spec.loader.exec_module(change)


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        try:
            code = w.main([str(a) for a in args])
        except SystemExit as e:
            code = e.code
    return code, out.getvalue(), err.getvalue()


class Folder(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.at = Path(t.name).resolve()

    def new(self, servo="DS3235", name="my-dog"):
        code, out, err = run("dog", "--servo", servo, "-o", self.at / name)
        self.assertEqual((code, err), (0, ""))
        return self.at / name, out


class New(Folder):
    def test_it_is_all_there_and_needs_nothing_else(self):
        for servo, kind in (("ds3235", "DS3235"), ("MG995", "MG996R")):
            f, out = self.new(servo, kind)
            for name in ("dog.py", "own.py", "change.py", "AGENTS.md", "README.md", "build.md", "parts.md", "robot.xml", "walk/gait.json", "walk/robot.html", "itwalks_core/servos.py", "kit.py", "photo.py", f"robot-dog-{kind}.json", "print/sliced.json", ".itwalks/dog.py"):
                self.assertTrue((f / name).is_file(), f"{servo}: {name}")
            self.assertTrue(list((f / "print").glob("*.stl")) and list((f / "arduino").glob("*/*/*.ino")))
            self.assertIn(f'\nSERVO = "{kind}"', (f / "dog.py").read_text(encoding="utf-8"))
            self.assertIn(f"{kind} servo", (f / "parts.md").read_text(encoding="utf-8"))
            self.assertFalse([p for p in f.rglob("*") if p.name in ("project.py", "__pycache__", "mg996r", "states.npz")])
            for md in f.glob("*.md"):
                for link in re.findall(r"\]\((?!https?:|#|mailto:)([^)#\s]+)", md.read_text(encoding="utf-8")):
                    self.assertTrue((f / link).exists(), f"{kind}/{md.name} points to {link}")
            self.assertIn("Print and build one leg first", out)
            result = json.loads((f / "walk/result.json").read_text(encoding="utf-8"))
            self.assertIn(f"\n{result['verdict']} in simulation: {result['speed']:.2f} m/s", out)
            for said in (*result["problems"], f"must lift at least {result['must_lift'][0]['grams'] / 1000:.1f} kg at {result['must_lift'][0]['arm']} cm"):
                self.assertIn(said, out)                         # a problem is not left for the report
            self.assertIn(f"itwalks.py dog {f} --look", out)
        self.assertEqual(w.read_numbers(self.at / "MG996R")["SERVO"], "MG996R")

    def test_a_servo_with_the_same_case_says_what_is_still_to_do(self):
        for servo, kind in (("DS3218", "DS3218"), ("DS3225MG", "DS3225")):
            f, out = self.new(servo, servo)
            self.assertEqual(w.read_numbers(f)["SERVO"], kind)
            self.assertIn(f"everything for the {kind}", out)
            self.assertEqual("--set L1=90 L2=95 TILT=28" in out, kind == "DS3218", "the weakest one gets the legs that it can carry")
            old, new = (Path(p).read_text(encoding="utf-8") for p in (f / ".itwalks/dog.py", f / "dog.py"))
            self.assertEqual(change.differs(old, new)[0], ("SERVO", "DS3235", kind))

    def test_another_servo_gets_an_answer_and_no_folder(self):
        for servo, says in (("SG90", "far too weak"), ("LD-27MG", "a line in CASES"), ("something", "not in our table"), ("20kg", "a line in CASES")):
            code, out, err = run("dog", "--servo", servo, "-o", self.at / "no")
            self.assertEqual((code, out), (2, ""), servo)
            self.assertIn(says, err)
            self.assertLess(len(err.split(". ")), 5)
            self.assertFalse((self.at / "no").exists())

    def test_a_guess_is_said_and_two_servos_are_none(self):
        for servo, kind, says in (("DS3230", "DS3225", "DS3230 is listed with the size of the DS3225"), ("996", "MG996R", "'996' is not in our table, so it was taken for the MG996R")):
            _, out = self.new(servo, servo)
            self.assertIn(f"for twelve {kind}.\n", out)
            self.assertIn(says, out)
        for servo in ("MG996", "12 x MG996R", "mg 996 r", "DS3218MG"):
            self.assertIsNone(w.understood(servo, *w.which_dog(servo)), servo)
        for servo, says in (("not MG996R but SG90", "names 2 servos: MG996R and SG90"), ("MG90S and MG996R", "names 2 servos"), ("MG996R,DS3235", "names 2 servos"), ("RDS3225", "second axle"), ("DS3218 PRO", "a line in CASES")):
            with self.assertRaisesRegex(w.Problem, re.escape(says)):
                w.which_dog(servo)
        self.assertEqual(w.which_dog("MG995 or MG996R")[1], "MG996R")

    def test_it_never_writes_into_a_folder_that_is_there(self):
        f, _ = self.new()
        (f / "dog.py").write_text("mine")
        code, _, err = run("dog", "--servo", "DS3235", "-o", f)
        self.assertEqual((code, (f / "dog.py").read_text()), (2, "mine"))
        self.assertIn("itwalks.py dog", err)
        (self.at / "photos").mkdir()
        (self.at / "photos/a.txt").write_text("a")
        self.assertEqual(run("dog", "--servo", "DS3235", "-o", self.at / "photos")[0], 2)
        self.assertEqual([p.name for p in (self.at / "photos").iterdir()], ["a.txt"])
        self.assertEqual(run("dog", self.at / "photos")[0], 2)
        self.assertIn("for which servos", run("dog")[2])


class FromThePage(Folder):
    """As the installed skill has it: no folder dog/, only the download."""
    LEAST = {"x/dog.py": 'SERVO = "MG996R"', "x/own.py": "MINE = []", "x/change.py": "", "x/AGENTS.md": "", "x/print/a.stl": "", "x/walk/gait.json": "{}"}

    def fetched(self, raw, servo="MG996R", out="d", sum_=None):
        def fetch(url):
            self.asked = url
            if isinstance(raw, Exception):
                raise raw
            return raw
        self.sum = sum_ or hashlib.sha256(raw if isinstance(raw, bytes) else b"").hexdigest()
        with unittest.mock.patch.object(w, "clone", lambda: None), unittest.mock.patch.object(w, "fetch", fetch), unittest.mock.patch.object(w, "checksum", lambda name: self.sum):
            return run("dog", "--servo", servo, "-o", self.at / out)

    @staticmethod
    def zipped(files, links=()):
        raw = io.BytesIO()
        with zipfile.ZipFile(raw, "w") as z:
            for name, text in files.items():
                i = zipfile.ZipInfo(name)
                i.external_attr = (0o120777 if name in links else 0o100644) << 16
                z.writestr(i, text)
        return raw.getvalue()

    def test_the_download_becomes_the_same_project(self):
        f, _ = self.new("MG996R", "clone")
        names = [p for p in f.rglob("*") if p.is_file() and p.suffix in (".py", ".md", ".json", ".ino")]
        for inner in ("", "for changes/"):                      # the project alone; and as the front page gives it, with print/ and program/ on top
            top = {"print": "print", "arduino": "program"} if inner else {}
            files = {"robot-dog-MG996R/" + ("" if (r := p.relative_to(f)).parts[0] in top else inner) + "/".join([top.get(r.parts[0], r.parts[0]), *r.parts[1:]]): p.read_bytes() for p in names}
            if inner:
                files["robot-dog-MG996R/Start here.html"] = files["robot-dog-MG996R/Start here for DS3225.html"] = b"<p>"       # the pages of the download would grow old: they do not come along
            code, out, err = self.fetched(self.zipped(files), "MG995", "zip" + inner[:3])
            self.assertEqual((code, err), (0, ""))
            self.assertEqual(self.asked, f"https://abdumutalipabay0.github.io/itwalks/dog/MG996R-{self.sum[:12]}.zip")
            got = self.at / ("zip" + inner[:3])
            self.assertEqual({p.relative_to(f) for p in names}, {p.relative_to(got) for p in got.rglob("*") if p.is_file()})

    def test_a_ds3225_gets_the_large_dog_with_its_name(self):
        raw = self.zipped({**self.LEAST, "x/dog.py": (ROOT / "dog/dog.py").read_bytes()})
        self.assertEqual(self.fetched(raw, "DS3225")[0], 0)
        self.assertTrue(self.asked.endswith(f"/DS3235-{self.sum[:12]}.zip"))
        self.assertEqual(w.read_numbers(self.at / "d")["SERVO"], "DS3225")

    def test_another_zip_than_ours_is_not_opened(self):
        """Whoever changes the ZIP on the page, or on the way, gets no script of theirs onto this computer."""
        code, _, err = self.fetched(self.zipped(self.LEAST), sum_="0" * 64)
        self.assertEqual(code, 2)
        self.assertIn("its checksum is another one. Nothing was written", err)
        self.assertEqual(list(self.at.iterdir()), [])

    def test_the_checksums_are_those_of_the_downloads(self):
        for name in ("DS3235", "MG996R"):
            self.assertEqual(w.checksum(name), hashlib.sha256((ROOT / f"web/dog/{name}.zip").read_bytes()).hexdigest(), "then: node web/home/make/zips.mjs dog")

    def test_a_download_that_the_next_command_could_not_change_is_none(self):
        for gone in ("change.py", "own.py", "AGENTS.md"):
            code, _, err = self.fetched(self.zipped({k: v for k, v in self.LEAST.items() if not k.endswith(gone)}))
            self.assertEqual(code, 2)
            self.assertIn(f"an older dog, without {gone}", err)
        self.assertEqual(list(self.at.iterdir()), [])

    def test_damaged_downloads_get_one_sentence(self):
        whole = self.zipped(self.LEAST)
        at = whole.index(b"PK\x01\x02")
        broken = lambda *bytes_: bytes(dict(bytes_).get(i, b) for i, b in enumerate(whole))
        text = whole.index(b"SERVO")
        for name, raw in (("sum", broken((text, 0))), ("password", broken((6, 1), (at + 8, 1))), ("packing", broken((8, 99), (at + 10, 99))), ("file and folder", self.zipped({**self.LEAST, "x/a": "1", "x/a/b": "2"})), ("long name", self.zipped({**self.LEAST, "x/" + "n" * 300: "1"}))):
            with self.subTest(name):
                code, _, err = self.fetched(raw)
                self.assertEqual(code, 2)
                self.assertRegex(err, r"^itwalks: the download is damaged at .*Nothing was written")
                self.assertNotIn("Traceback", err)
        self.assertEqual(list(self.at.iterdir()), [])

    def test_a_broken_connection_and_no_web_server(self):
        class Half(io.BytesIO):
            headers = {"Content-Length": "5000000"}
        with unittest.mock.patch("urllib.request.urlopen", return_value=Half(b"x" * 100)), unittest.mock.patch.object(w, "clone", lambda: None):
            code, _, err = run("dog", "--servo", "MG996R", "-o", self.at / "d")
        self.assertEqual(code, 2)
        self.assertIn("the connection broke off after 0.0 of 5.0 MB", err)
        self.assertIn("no web server", self.fetched(http.client.BadStatusLine("hello"))[2])

    @unittest.skipIf(os.name == "nt" or hasattr(os, "getuid") and os.getuid() == 0, "needs a folder that is closed to us")
    def test_a_folder_where_we_may_not_write(self):
        (self.at / "closed").mkdir()
        (self.at / "closed").chmod(0o555)
        code, _, err = run("dog", "--servo", "MG996R", "-o", self.at / "closed/new")
        (self.at / "closed").chmod(0o755)
        self.assertEqual(code, 2)
        self.assertRegex(err, "cannot write in .*Name another folder with -o")

    def test_nothing_leaves_the_folder(self):
        good = {"dog/dog.py": "x"}
        for name, files, links in (("above", {"dog/../../evil": "x"}, ()), ("root", {"/etc/evil": "x"}, ()), ("two", {"other/a": "x"}, ()), ("drive", {"dog/C:evil": "x"}, ()), ("back", {"dog/..\\evil": "x"}, ()), ("link", {"dog/link": "/etc"}, ("dog/link",)), ("bare", {"evil": "x"}, ())):
            with self.subTest(name):
                code, _, err = self.fetched(self.zipped({**good, **files}, links))
                self.assertEqual(code, 2)
                self.assertIn("Nothing was written", err)
        self.assertIn("no ZIP", self.fetched(b"<html>not found</html>")[2])
        self.assertEqual(list(self.at.iterdir()), [])

    def test_without_a_network_it_says_what_to_do(self):
        code, _, err = self.fetched(urllib.error.URLError("no route to host"))
        self.assertEqual(code, 2)
        for part in ("no route to host", "dog/MG996R-", "itwalks.py dog FOLDER"):
            self.assertIn(part, err)
        code, _, err = self.fetched(urllib.error.HTTPError("u", 404, "Not Found", {}, None))
        self.assertEqual(code, 2)
        self.assertIn("404 Not Found", err)
        self.assertEqual(list(self.at.iterdir()), [])


class Numbers(Folder):
    def test_only_the_number_changes(self):
        f, _ = self.new()
        for new, was, now in ((dict(L1=110, L2="115"), "(100, 105, ", "(110, 115, "), (dict(X=135), "X, Y0 = 130, ", "X, Y0 = 135, "), (dict(HORN_HEIGHT=46.2), "46.8, 60)", "46.2, 60)"), (dict(ACCENT="#00FF00"), '"#f2641a"', '"#00ff00"'), (dict(BATTERY="105, 33,24,170"), "(107, 34, 25, 181)", "(105, 33, 24, 170)")):
            old = (f / "dog.py").read_text(encoding="utf-8")
            self.assertEqual(old.count(was), 1, was)
            self.assertEqual(len(w.write_numbers(f, new)), len(new))
            self.assertEqual((f / "dog.py").read_text(encoding="utf-8"), old.replace(was, now))
            self.assertEqual(w.write_numbers(f, new), [])
        self.assertEqual({k: v for k, v in w.read_numbers(f).items() if k in ("L1", "X", "BATTERY", "MINE")}, dict(L1=110, X=135, BATTERY=(105, 33, 24, 170), MINE=[]))

    def test_the_leg_is_that_of_its_own_servo(self):
        f, _ = self.new("MG996R")
        self.assertEqual(w.read_numbers(f)["L1"], 80)
        w.write_numbers(f, dict(L1=85))
        self.assertIn('"DS3235": (100, 105', (f / "dog.py").read_text(encoding="utf-8"))
        self.assertEqual(w.write_numbers(f, dict(L1=95, SERVO="DS3225")), ["SERVO: MG996R -> DS3225", "L1: 100 -> 95"])       # first the servo

    def test_what_is_no_dog_any_more_is_refused_in_words(self):
        f, _ = self.new()
        old = (f / "dog.py").read_text(encoding="utf-8")
        for new, says in ((dict(L1=500), "From 75 to 140"), (dict(L1="long"), "thigh, from axis to axis"), (dict(LEGS=6), "It knows SERVO, L1"), (dict(BATTERY="10,10"), "length, width, height"), (dict(DARK="red"), "a color like"), (dict(SERVO="SG90"), "far too weak"), (dict(MINE="lidar"), "raspberry_pi, window_camera")):
            with self.assertRaisesRegex(w.Problem, re.escape(says)):
                w.write_numbers(f, dict(X=135, **new))
        self.assertEqual((f / "dog.py").read_text(encoding="utf-8"), old, "half of a change")

    def test_a_mistake_in_the_files_is_said_and_not_something_else(self):
        for name, new in (("dog.py", dict(L1=85)), ("own.py", dict(MINE="mine")), ("own.py", dict(MINE="none")), ("own.py", dict(L1=85))):
            f, _ = self.new(name=f"{name}{len(list(self.at.iterdir()))}")
            text = (f / name).read_text(encoding="utf-8")
            (f / name).write_text(text + "\nx = = 3\n", encoding="utf-8")
            line = len(text.splitlines()) + 2
            old = (f / "dog.py").read_bytes()
            with self.assertRaisesRegex(w.Problem, rf"The drawing stops\. {name}, line {line}: SyntaxError"):
                w.write_numbers(f, new)
            self.assertEqual((f / "dog.py").read_bytes(), old)
            code, out, err = run("dog", f, "--look")
            self.assertEqual((code, out), (2, ""))
            self.assertIn(f"{name}, line {line}: SyntaxError", err)

    def test_too_little_memory_for_a_picture_is_said(self):
        f, _ = self.new()
        home = w.look_at.__globals__
        real, home["run_in"] = home["run_in"], lambda *a, **k: (-9, [])                         # how Linux ends a program that asks for too much
        self.addCleanup(home.__setitem__, "run_in", real)
        code, out, err = run("dog", f, "--look", "latch")
        self.assertEqual(code, 2)
        self.assertIn("want of memory: a picture needs 1 GB", err)

    def test_an_older_dog_is_left_as_it_is(self):
        f, _ = self.new()
        (f / "change.py").unlink()
        old = (f / "dog.py").read_bytes()
        code, _, err = run("dog", f, "--set", "L1=110")
        self.assertEqual((code, (f / "dog.py").read_bytes()), (2, old))
        self.assertIn("Nothing was changed", err)

    def test_one_change_at_a_time(self):
        """Who comes second gets a sentence, and whoever holds the folder and dies lets go of it."""
        f, _ = self.new()
        hold = "import sys, time\nfrom pathlib import Path\nsys.path.insert(0, '.')\nimport change\nwith change.alone(Path('.')) as run:\n    (run / 'x').write_text('x'); print('in', flush=True); time.sleep(60)"
        p = subprocess.Popen([sys.executable, "-B", "-c", hold], cwd=f, stdout=subprocess.PIPE, text=True)
        self.addCleanup(p.stdout.close)
        self.addCleanup(p.wait)
        self.addCleanup(p.kill)
        self.assertEqual(p.stdout.readline(), "in\n")
        self.assertEqual(w.running(f)["pid"], p.pid)
        with self.assertRaisesRegex(w.Problem, rf"a change of this dog is running, since \d+ s \(process {p.pid}\)"):
            w.write_numbers(f, dict(L1=110))
        with self.assertRaisesRegex(SystemExit, "is running already"), change.alone(f):
            pass
        p.kill()
        p.wait()
        self.assertIsNone(w.running(f))
        with change.alone(f) as run_:
            self.assertEqual([x.name for x in (f / ".itwalks").glob("run-*")], [run_.name], "what the killed one left is still there")
        self.assertEqual(w.write_numbers(f, dict(L1=110)), ["L1: 100 -> 110"])

    def test_own_parts(self):
        f, _ = self.new()
        self.assertEqual(w.write_numbers(f, dict(MINE="raspberry_pi, window_camera")), ["MINE: none -> raspberry_pi, window_camera"])
        self.assertIn('MINE = ["raspberry_pi", "window_camera"]  ', (f / "own.py").read_text(encoding="utf-8"))
        self.assertEqual(w.write_numbers(f, dict(MINE="none")), ["MINE: raspberry_pi, window_camera -> none"])

    def test_the_command_passes_everything_on(self):
        f, _ = self.new()
        with unittest.mock.patch.object(w, "run_in", return_value=(1, [])) as go:
            code, out, _ = run("dog", f, "--set", "L1=110", "L2=115", "--quick", "--threads", "3")
        self.assertEqual(code, 1)
        self.assertEqual(out.splitlines(), ["L1: 100 -> 110", "L2: 105 -> 115"])
        self.assertEqual(go.call_args.args, (f, "change.py", "--quick", "--threads", 3))
        self.assertEqual(run("dog", f, "--set", "L1")[0], 2)

    def test_without_what_draws_the_dog_it_says_one_line(self):
        with unittest.mock.patch("importlib.util.find_spec", return_value=None), unittest.mock.patch("shutil.which", return_value=None), unittest.mock.patch.dict("os.environ", clear=False) as env:
            env.pop("UV", None)
            with self.assertRaisesRegex(w.Problem, "pip install manifold3d==4.0.0"):
                w.runner(self.at, "change.py")
            with unittest.mock.patch("importlib.util.find_spec", return_value=1), unittest.mock.patch("importlib.metadata.version", return_value="3.5.5"), self.assertRaisesRegex(w.Problem, "version 4, and here is 3.5.5"):
                w.runner(self.at, "change.py")
        with unittest.mock.patch("importlib.util.find_spec", return_value=None), unittest.mock.patch.dict("os.environ", UV="/bin/uv"):
            self.assertEqual(w.runner(self.at, "change.py")[:2], ["/bin/uv", "run"])


class Words(unittest.TestCase):
    """change.py says what the check found so that somebody can act on it."""
    d = unittest.mock.Mock(ROLL=14, SWING=36, FOLD=76, STRETCH=52, L1=100, L2=105, PRINT={"shin_left": (2, "PETG", "back", 6, .4), "hull": (1, "PETG", "-z", 3, .15)})

    def test_every_finding(self):
        for line, wrong, helps in (
                ("Standing still: [(91.4, trunk: hull, trunk: lid)]", "hull and lid take the same space, 91 mm3", "move one"),
                ("Moving: 1040 poses: {('trunk', 'FL_shin'): (41, (131.5, (np.float64(-14.0), np.float64(36.0), np.float64(52.0))))}", "the front left shin hits the body in 41 poses, worst at roll -14, thigh 36, knee 52", "ROLL, SWING, FOLD or STRETCH"),
                ("Closest that moving prints and servos come to each other: 0.0 mm", "0.0 mm between them", "less travel"),
                ("Inserts: 55 looked at. TOO THIN: {('thigh', 'insert M3'): 1.35}. The drawing", "only 1.4 mm of plastic around an insert M3 in the thigh", "thicker wall"),
                ("Printing without support: IN THE AIR: {'lidar': [(12.0, 5.0, 'island')]}", "lidar would print 12 mm into the air, 5 mm above the bed", "another side"),
                ("  BLOCKED after 1 mm, 34.3 mm3     lid", "cannot be put together: lid", "build.md"),
                ("hull is 218 x 101 mm: too large for a bed of 210 mm", "hull is 218 x 101 mm", "X for the body")):
            (what, how), = change.plainly(["ALL OTHER LINES", line], self.d)
            self.assertIn(wrong, what)
            self.assertIn(helps, how)
            self.assertNotIn("float64", what)
        self.assertEqual(len(change.plainly([], self.d)), 1)

    def test_the_last_line_names_what_does_not_hold_and_what_helps(self):
        walk = dict(verdict="WALKS", problems=[], nearest=[])
        end = lambda now, weak=(), hits="": change.verdict(self.d, now, list(weak), hits, Path("before"))
        self.assertEqual(end(walk)[1], True)
        self.assertIn("one leg first", end(walk)[0])
        text, well = end(dict(verdict="DOES NOT WALK", problems=["It falls."], nearest=[dict(says="290 g less")]))
        self.assertFalse(well)
        for part in ("IT DOES NOT WALK: It falls.", "290 g less", "before/"):
            self.assertIn(part, text)
        text, well = end(walk, [dict(load="fall", part="shin", case="foot hits the floor", along=1.5, across=2.4)])
        self.assertFalse(well)
        self.assertRegex(text, r"^TOO WEAK: the shin, .*factor 1\.5, and 2 is the least\. The nearest that helps: 8 walls for it in PRINT, or L2 = 79")
        self.assertFalse(end(walk, hits="front and rear")[1])
        self.assertIn("PARTS MEET", end(walk, hits="front and rear")[0])

    def test_a_dog_that_lost_its_turns_is_not_well(self):
        was = dict(verdict="WALKS", problems=[], nearest=[], turns=57.0, back=.16, side=.11)
        end = lambda half=None, stopped=(), **now: change.verdict(self.d, {**was, **now}, [], "", Path("before"), was, half, stopped)
        self.assertRegex(end()[0], "^ALL IS WELL")
        self.assertRegex(end(turns=36.0, back=.1)[0], "^ALL IS WELL")
        text, well = end(turns=8.0, half=dict(L1=110, L2=115))
        self.assertTrue(well)                                   # its files are new and belong together
        self.assertRegex(text, "^IT WALKS AND HOLDS, BUT it turns with 8 degrees a second, before 57 degrees a second.*To try next: L1 = 110, L2 = 115, half of this change")
        self.assertIn("cannot go backwards any more and steps sideways with 0.04 m/s, before 0.11 m/s", end(back=0.0, side=.04)[0])
        self.assertIn("BUT it cannot turn.", change.verdict(self.d, {**was, "turns": 0.0}, [], "", Path("before"), dict(turns=0.0))[0])
        text = end(half=dict(L1=120), verdict="WALKS, WITH PROBLEMS", problems=["2 of 12 servos get too warm. Run `motors`, shorten the legs, or cut weight."])[0]
        self.assertIn("WITH A PROBLEM: 2 of 12 servos get too warm. All files are new. To try next: L1 = 120", text)
        self.assertNotIn("motors", text)
        old = dict(was, verdict="WALKS, WITH PROBLEMS", problems=["1 of 12 servos: just standing, RL_knee averages 34%."])
        self.assertIn("SAME PROBLEM AS BEFORE THIS CHANGE", change.verdict(self.d, dict(old, problems=["2 of 12 servos: just standing, RR_knee averages 35%."]), [], "", Path("before"), old)[0])
        text, well = end(stopped=["TypeError: act() takes 3"])
        self.assertFalse(well)
        self.assertIn("motion.py stopped: TypeError", text)
        self.assertNotIn("MEET", text)

    def test_shorter_legs_come_with_the_travel_that_fits_them(self):
        d = unittest.mock.Mock(SIZES={"DS3235": (100, 105, 36, 36, 76, 52), "MG996R": (80, 85, 20, 32, 76, 36)}, L1=100, L2=105, TILT=36, SWING=36, FOLD=76, STRETCH=52)
        self.assertEqual(change.shorter(d), dict(L1=90, L2=95, TILT=28, SWING=34, STRETCH=44))
        text = change.verdict(d, dict(verdict="WALKS, WITH PROBLEMS", problems=["It gets too warm."], nearest=[], turns=9, back=1, side=1), [], "", Path("before"), {})[0]
        self.assertIn("To try next: L1 = 90, L2 = 95, TILT = 28, SWING = 34, STRETCH = 44, shorter legs that pass the check", text)
        d.L1 = 80
        self.assertIsNone(change.shorter(d))

    def test_half_of_a_change(self):
        old = 'SERVO = "DS3235"\nSIZES = {"DS3235": (100, 105, 36, 36, 76, 52)}\nX, Y0 = 130, 35\ndef hull():\n    pass\n'
        self.assertEqual(change.halfway(old, old.replace("(100, 105", "(120, 125")), dict(L1=110, L2=115))
        self.assertEqual(change.halfway(old, old.replace("130, 35", "125, 35"), 0), dict(X=130))
        self.assertIsNone(change.halfway(old, old.replace('SERVO = "DS3235"', 'SERVO = "DS3218"')))
        self.assertEqual(change.halfway(old, old.replace('SERVO = "DS3235"', 'SERVO = "DS3218"').replace("(100, 105", "(90, 95")), dict(L1=95, L2=100))
        self.assertIsNone(change.halfway(old, old.replace('SERVO = "DS3235"', 'SERVO = "MG996R"').replace("130, 35", "125, 35")))

    def test_which_numbers_differ(self):
        old = 'SERVO = "DS3235"\nSIZES = {"DS3235": (100, 105, 36, 36, 76, 52), "MG996R": (80, 85, 20, 32, 76, 36)}\nX, Y0 = 130, 35\nGRID = 20\ndef hull():\n    pass\nLATER = 1\n'
        new = old.replace("(100, 105", "(110, 105").replace("X, Y0 = 130", "X, Y0 = 135").replace("LATER = 1", "LATER = 2")
        self.assertEqual(sorted(change.differs(old, new)), [("L1", 100, 110), ("X", 130, 135)])

    def test_which_parts_to_print_again(self):
        """By their form, not by the order of their triangles."""
        import numpy as np

        def stl(path, size, turned=False):
            v = np.array([[x, y, z] for x in (0, size) for y in (0, 10) for z in (0, 10)], float)
            f = np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])
            rec = np.zeros(12, dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
            rec["v"] = v[f[::-1] if turned else f]
            path.write_bytes(b" " * 80 + np.uint32(12).tobytes() + rec.tobytes())
        with tempfile.TemporaryDirectory() as t:
            a, b = Path(t, "a"), Path(t, "b")
            a.mkdir()
            b.mkdir()
            for name, old, new in (("thigh_4x_dark", 20, 21), ("lid_1x_dark", 30, 30), ("shin_left_2x_dark", 40, 40)):
                stl(a / f"{name}.stl", old)
                stl(b / f"{name}.stl", new, True)
            stl(b / "lidar_1x_dark.stl", 5)
            self.assertEqual(change.again(a, b), ["lidar", "thigh"])

    def test_the_table(self):
        rows = change.compare(dict(grams=2810, speed=.25, verdict="WALKS", hot=("FL_knee", .27), hours=134, dollars=697), dict(grams=2830, speed=.24, verdict="WALKS", hot=("FL_knee", .31), hours=136, dollars=697, weak=dict(part="shin", case="x", load="fall", along=2.0, across=2.4)))
        text = change.table(rows)
        for part in ("2.81 kg", "0.24 m/s", "FL_knee at 31%", "not looked at", "shin: 2.0 times the load of a 10 cm fall (2 is enough)", "136 hours", "about 697 dollars"):
            self.assertIn(part, text)
        text = change.table(change.compare(dict(size=dict(back=223, free=142), turns=57, back=.16, side=.11, dollars=697), dict(size=dict(back=239, free=159), turns=0, back=.15, side=.12, verdict="WALKS", dollars=397, unpriced=["the 13 DS3218 servos"])))
        for part in ("back above the floor  223 mm", "239 mm", "57 degrees a second", "not at all", "0.12 m/s", "about 397 dollars without the 13 DS3218 servos"):
            self.assertIn(part, text)

    def test_what_to_print_again_and_why(self):
        parts = {n: dict(on=on, count=c, minutes=60) for n, on, c in (("thigh", True, 4), ("foot", True, 4), ("gauge_left", False, 1), ("lid", True, 1))}
        text = change.print_again(["foot", "gauge_left", "thigh"], parts, True)
        self.assertEqual(text, "Print again: 4 x foot, 4 x thigh. 8 hours. Feet too: they are cut to the length of the leg. Test pieces, gauges and stand, only if you still need them: gauge_left. 1 hour.")
        self.assertEqual(change.print_again([], parts), "Print again: nothing, every part is as before.")

    def test_the_walk_that_did_not_learn_to_turn_is_played_without_it(self):
        """DS3218 once ended in a false alarm: its act() has no word for turning."""
        text = (ROOT / "dog/motion.py").read_text(encoding="utf-8")
        self.assertIn("inspect.signature(c.act)", text)
        self.assertIn("else 3)", text)                         # a crash ends with 1: it must not look like parts that meet


class Papers(Folder):
    now = dict(size=dict(long=346, wide=239, back=239, free=159, thigh=110, shin=115), grams=2830, printed=1370, hours=137, dollars=636, verdict="WALKS", speed=.24, worlds=(100, 100), turns=50, back=.2, side=.14)

    def test_the_front_page_of_the_project_has_the_new_numbers(self):
        for servo in ("DS3235", "MG996R"):
            f, _ = self.new(servo, servo)
            old = (f / "README.md").read_text(encoding="utf-8")
            for _ in range(2):                                  # a second change leaves one note, not two
                change.write_readme(f, self.now, servo, ["L1: 100 -> 110"], True)
            text = (f / "README.md").read_text(encoding="utf-8")
            for part in ("back 239 above the floor", "Thigh 110, shin 115", "2.83 kg", "0.24 m/s", "L1: 100 -> 110", "[What is new, and what to print again](CHANGES.md)", "as it was delivered"):
                self.assertEqual(text.count(part), 1, f"{servo}: {part}") if part != "as it was delivered" else self.assertIn(part, text)
            self.assertNotIn("back 223 above", text)
            self.assertEqual(text.splitlines()[0], old.splitlines()[0])

    def test_a_download_follows_its_change(self):
        """Unpacked by hand: print/, program/ and the first page lie beside the folder in which everything is made."""
        with zipfile.ZipFile(ROOT / "web/dog/MG996R.zip") as z:
            z.extractall(self.at)
        top = self.at / "robot-dog-MG996R"
        f = w.project_of(top)
        self.assertEqual(f.name, "for changes")
        page = (top / "Start here.html").read_text(encoding="utf-8")
        shutil.copytree(top / "print", f / "print")
        shutil.copytree(top / "program", f / "arduino")
        other = top / "Start here for DS3225.html"                # the other download has it: papers for the dog as it was delivered
        other.write_text("<p>")
        (f / "print/thigh_4x.stl").write_text("new")
        (f / "parts.md").write_text((f / "parts.md").read_text(encoding="utf-8").replace("MG996R servo", "NEW servo"), encoding="utf-8")
        self.assertIn("Start here.html, print/ and program/", change.write_front(f, "MG996R", ["L1: 80 -> 85"]))
        self.assertEqual((top / "print/thigh_4x.stl").read_text(), "new")
        self.assertFalse(other.exists())
        new = (top / "Start here.html").read_text(encoding="utf-8")
        for part in ("NEW servo", "L1: 80 -&gt; 85", 'href="for%20changes/CHANGES.md"', 'src="for%20changes/pictures/hero.webp"', 'id="program"', "Which cable goes where"):
            self.assertIn(part, new)
        self.assertNotIn("MG996R servo", new)
        self.assertEqual(page.count("<article"), new.count("<article"))
        for src in set(re.findall(r'(?:src|href)="(?!https?:|#|data:|mailto:)([^"]+)"', new)) - {"for%20changes/CHANGES.md"}:
            self.assertTrue((top / src.replace("%20", " ")).exists(), src)
        (top / "Start here.html").write_text("<p>another page")
        self.assertIn("is gone", change.write_front(f, "MG996R", ["x"]))
        self.assertFalse((top / "Start here.html").exists())
        self.assertIsNone(change.write_front(self.new()[0], "DS3235", ["x"]))

    def test_every_price_that_is_missing_is_said(self):
        self.assertEqual(change.numbers('SERVO = "X"\n')["SERVO"], "X")
        text = (ROOT / "dog/guide.py").read_text(encoding="utf-8")
        self.assertIn("for which we have no price", text)

    def test_the_downloads_hold_what_lies_here(self):
        """Older than the command, and the first change ends in a no. Then: node web/home/make/zips.mjs dog"""
        for name in ("DS3235", "MG996R"):
            with zipfile.ZipFile(ROOT / f"web/dog/{name}.zip") as z:
                for part in ("change.py", "news.py", "own.py", "gentle.py", "motion.py", "loads.py", "strength.py", "pi_drive.py", "follow_ball.py", "AGENTS.md", "itwalks_core/steering.py", "itwalks_core/cmd_walk.py"):
                    here = ROOT / ("skills/itwalks/scripts" if part.startswith("itwalks_core") else "dog") / part
                    self.assertEqual(hashlib.sha1(z.read(f"robot-dog-{name}/for changes/{part}")).hexdigest(), hashlib.sha1(here.read_bytes()).hexdigest(), f"{name}.zip: {part} is an older one")


@unittest.skipUnless(importlib.util.find_spec("manifold3d"), "manifold3d is not installed")
class Real(Folder):
    """The drawing itself."""

    def check(self, f, *words):
        p = subprocess.run([sys.executable, "-B", "change.py", "check", "fits", *words], cwd=f, capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stdout[-600:] + p.stderr[-600:])

    def test_both_dogs_and_every_example_of_the_papers_pass_the_check(self):
        """The first example that an agent tries must not end in a no."""
        text = "".join((ROOT / n).read_text(encoding="utf-8") for n in ("skills/itwalks/SKILL.md", "skills/itwalks/references/robot-dog.md", "dog/AGENTS.md"))
        sets = {m.strip() for m in re.findall(r"--set ((?:[A-Z_0-9]+=[\w.,]+ ?)+)", text)}
        self.assertIn("L1=110 L2=115", sets)
        sets |= set(w.BETTER.values())
        n = change.numbers((ROOT / "dog/dog.py").read_text(encoding="utf-8"))
        sizes = {k[6:-1]: v for k, v in change.top((ROOT / "dog/dog.py").read_text(encoding="utf-8")).items() if k.startswith("SIZES[")}
        sets.add(" ".join(f"{k}={v}" for k, v in change.shorter(unittest.mock.Mock(SIZES=sizes, **{k: n[k] for k in change.SIZE})).items()))       # what change.py advises
        for servo in ("DS3235", "MG996R"):
            f, _ = self.new(servo, servo)
            self.check(f)
        big = self.at / "DS3235"
        for words in sorted(sets):
            old = [(big / n).read_text(encoding="utf-8") for n in ("dog.py", "own.py")]
            w.write_numbers(big, dict(x.split("=") for x in words.split()))
            with self.subTest(words):
                self.check(big)
            for n, t in zip(("dog.py", "own.py"), old):
                (big / n).write_text(t, encoding="utf-8")

    def test_longer_legs_in_seconds_and_nothing_replaced_when_they_do_not_fit(self):
        f, _ = self.new()
        old = (f / "robot.xml").read_bytes()
        code, out, _ = run("dog", f, "--set", "L1=76", "--quick")
        self.assertEqual(code, 1, out)
        self.assertRegex(out, r"(?m)^NOT GOOD YET\. ")
        self.assertIn("What helps:", out)
        self.assertNotIn("Traceback", out)
        self.assertEqual((f / "robot.xml").read_bytes(), old)
        self.assertFalse((f / "before").exists() or list((f / ".itwalks").glob("run-*")))
        code, out, _ = run("dog", f, "--set", "L1=110", "L2=115", "--quick")
        self.assertEqual(code, 0, out)
        self.assertNotEqual((f / "robot.xml").read_bytes(), old)
        self.assertEqual((f / "before/robot.xml").read_bytes(), old)
        again = re.search(r"^Print again: (.*)$", out, re.M)[1]
        for part in ("4 x thigh", "shin_left", "shin_right"):
            self.assertIn(part, again)
        self.assertNotIn("hull", again)
        self.assertIn("L1: 100 -> 110", (f / "CHANGES.md").read_text(encoding="utf-8"))
        self.assertIn("CHANGES.md", (f / "README.md").read_text(encoding="utf-8"))
        self.assertIn("back above the floor  223 mm", out)
        code, out, _ = run("dog", f, "--set", "L1=100", "L2=105")                                  # and back: at once, and really
        self.assertEqual(code, 0, out)
        self.assertIn("its files are back", out)
        self.assertEqual((f / "robot.xml").read_bytes(), old)
        self.assertFalse((f / "before").exists())
        self.assertIn("Nothing has changed", run("dog", f)[1])

    def test_a_stop_in_the_middle_leaves_nothing_running_and_no_lie_behind(self):
        """85, stopped after its print files, then back to the numbers before: the old files, not the ones of 85 under the name of 80."""
        f, _ = self.new("MG996R")
        thigh = lambda: next((f / "print").glob("thigh_*")).read_bytes()
        old = thigh()
        p = subprocess.Popen([sys.executable, "-B", str(ROOT / "skills/itwalks/scripts/itwalks.py"), "dog", str(f), "--set", "L1=85", "L2=90", "--threads", "2"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8")
        said = []
        for line in p.stdout:
            said.append(line)
            if "files: " in line:
                break
        self.assertIn("files: ", said[-1], "".join(said))
        self.assertNotEqual(thigh(), old)
        self.assertEqual(json.loads((f / ".itwalks/state.json").read_text())["whole"], False)
        t0 = time.time()
        p.send_signal(signal.SIGTERM)                           # what a time limit does: only this one process hears it
        rest = p.stdout.read()
        p.stdout.close()
        self.assertEqual(p.wait(30), 130, rest)
        self.assertIn("everything that it had started has ended", rest)
        self.assertIn("before/", rest)
        self.assertLess(time.time() - t0, 25)
        self.assertEqual(list((f / ".itwalks").glob("run-*")), [])
        if shutil.which("ps"):
            self.assertNotIn(str(f), subprocess.run(["ps", "-axo", "command"], capture_output=True, text=True).stdout)
        code, out, _ = run("dog", f, "--set", "L1=80", "L2=85")
        self.assertEqual((code, thigh()), (0, old), out)

    def test_another_printer(self):
        f, _ = self.new("MG996R")
        walk = (f / "walk/gait.json").read_bytes()
        code, out, _ = run("dog", f, "--set", "BED=180")
        self.assertEqual(code, 0, out)
        self.assertRegex(out, "hull, lid, drawer: too large for it")
        self.assertEqual((f / "walk/gait.json").read_bytes(), walk)
        text = (f / "parts.md").read_text(encoding="utf-8")
        self.assertIn("your printer of 180 x 180 mm", text)
        beds = list((f / "print/plates").glob("*.3mf"))
        self.assertGreater(len(beds), 12)
        for bed in beds:
            with zipfile.ZipFile(bed) as z:
                at = [(float(x), float(y)) for x, y in re.findall(r'<vertex x="([-\d.]+)" y="([-\d.]+)"', z.read("3D/3dmodel.model").decode())]
            self.assertTrue(all(2.5 <= v <= 177.5 for p in at for v in p), bed.name)
            self.assertFalse(re.search("hull|lid|drawer_g", bed.name))
        self.assertIn("Nothing has changed", run("dog", f)[1])

    def test_own_parts_bring_their_lines_into_the_papers(self):
        f, _ = self.new()
        w.write_numbers(f, dict(MINE="window_camera,raspberry_pi"))
        code, out, _ = run("dog", f, "--quick")
        self.assertEqual(code, 0, out)
        parts, build = ((f / n).read_text(encoding="utf-8") for n in ("parts.md", "build.md"))
        for part in ("**For your own parts**", "Raspberry Pi 4 or 5", "M2.5 x 6", "5 V regulator for 3S", "Camera cable 30 cm"):
            self.assertIn(part, parts)
        self.assertEqual(parts.count("| Raspberry Pi Camera Module 2 or 3"), 1, "also under the things that one may like")
        for part in ("# Your own parts", "gap under the lid on the left", "pi_drive.py", "splice behind the fuse"):
            self.assertIn(part, build)
        self.assertLess(build.index("# Your own parts"), build.index("# Repair"))
        sum_ = lambda t: int(re.search(r"Together \*\*about (\d+) dollars", t)[1])
        self.assertGreater(sum_(parts), sum_((ROOT / "dog/parts.md").read_text(encoding="utf-8")) + 60)

    def test_before_and_now_in_one_picture(self):
        f, _ = self.new()
        w.write_numbers(f, dict(L1=110, L2=115))
        code, out, _ = run("dog", f, "--look", "compare")
        self.assertEqual(code, 0, out)
        self.assertTrue(Path(out.split("\n")[1]).is_file(), out)
        self.assertTrue((f / "pictures/before_after.webp").is_file() or (f / "pictures/before_after.png").is_file())

    def test_a_mistake_in_the_drawing_is_said_with_its_line(self):
        f, _ = self.new()
        for word, says in (("L1 = = 3\n", "SyntaxError"), ("GAUGE = nothing\n", "NameError")):
            text = (f / "own.py").read_text(encoding="utf-8")
            (f / "own.py").write_text(text + word, encoding="utf-8")
            code, out, _ = run("dog", f, "--quick")
            self.assertEqual(code, 1)
            self.assertRegex(out, rf"The drawing stops\. own\.py, line \d+: {says}")
            self.assertNotIn("Traceback", out)
            (f / "own.py").write_text(text, encoding="utf-8")

    def test_the_holder_of_agents_md_and_ours_pass_the_check(self):
        f, _ = self.new("MG996R")
        text = re.search(r"```python\n(.*?)```", (f / "AGENTS.md").read_text(encoding="utf-8"), re.S)[1]
        own = (f / "own.py").read_text(encoding="utf-8")
        name = re.match(r"def (\w+)", text)[1]
        (f / "own.py").write_text(own.replace("\n\n# ---", f"\n\n{text}\n\n# ---", 1), encoding="utf-8")
        for mine in (f"{name},window_sonar", "raspberry_pi,window_camera"):
            w.write_numbers(f, dict(MINE=mine))
            p = subprocess.run([sys.executable, "-B", "change.py", "check", "fits"], cwd=f, capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        p = subprocess.run([sys.executable, "-B", "change.py", "check", "order"], cwd=f, capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)

    def test_the_picture_of_an_untouched_dog_is_there_at_once(self):
        f, _ = self.new()
        home = w.look_at.__globals__
        real, drawn = home["run_in"], []
        home["run_in"] = lambda folder, *words, **k: drawn.append(words) or real(folder, *words, **k)
        self.addCleanup(home.__setitem__, "run_in", real)
        for what in ("hero", "side", "exploded"):
            code, out, _ = run("dog", f, "--look", what)
            self.assertEqual((code, Path(out.splitlines()[-1]).name, drawn), (0, f"{what}.webp", []), out)
        old = (f / "pictures/hero.webp").read_bytes()
        w.write_numbers(f, dict(L1=110, L2=115))                                                # another dog: another picture
        code, out, _ = run("dog", f, "--look")
        self.assertEqual((code, len(drawn)), (0, 1), out)
        self.assertNotEqual(next((f / "pictures").glob("hero.*")).read_bytes(), old)
        (f / "dog.py").write_bytes((f / ".itwalks/dog.py").read_bytes())                        # and back by hand: the picture is still the one of the long legs
        code, out, _ = run("dog", f, "--look")
        self.assertEqual((code, len(drawn)), (0, 2), out)

    def test_a_picture_of_a_part(self):
        f, _ = self.new()
        code, out, _ = run("dog", f, "--look", "latch")
        self.assertEqual(code, 0)
        self.assertRegex(out, "^Drawing latch, 10 to 40 seconds")
        self.assertEqual([Path(x).is_file() for x in out.splitlines()[1:]], [True, True], out)
        code, _, err = run("dog", f, "--look", "wing")
        self.assertEqual(code, 2)
        self.assertIn("no part and no view 'wing'", err)


class OnThePi(unittest.TestCase):
    """pi_drive.py, with a stand-in for the ESP32 at the other end of a pretended cable."""

    @unittest.skipIf(os.name == "nt", "it runs on a Raspberry Pi")
    def test_page_state_and_steering(self):
        import pty
        import tty
        import urllib.request
        spec = importlib.util.spec_from_file_location("pi_drive", ROOT / "dog/pi_drive.py")
        pi = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pi)
        ours, theirs = pty.openpty()
        tty.setraw(theirs)                                      # no echo
        heard = []

        def board():
            rest = b""
            os.write(ours, b"ets Jul 29 2019 12:21:46\r\n{not json}\n")                             # the chip itself talks too
            while True:
                try:
                    rest += os.read(ours, 4096)
                except OSError:
                    return
                *lines, rest = rest.split(b"\n")
                for m in map(json.loads, filter(None, lines)):
                    heard.append(m)
                    bad = m["do"] == "stand"
                    os.write(ours, json.dumps({"re": m["id"], "ok": not bad, **({"say": "It is on its back."} if bad else {})}).encode() + b"\n" + json.dumps({"event": "state", "state": "ready", "volts": 11.8, "stops": 2}).encode() + b"\n")
        threading.Thread(target=board, daemon=True).start()
        dog, eye = pi.Dog(os.ttyname(theirs)), pi.Eye()
        s = pi.server(dog, eye, 0)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        at = f"http://127.0.0.1:{s.server_port}"

        def ask(m, **head):
            try:
                with urllib.request.urlopen(urllib.request.Request(at + "/do", json.dumps(m).encode(), {"Content-Type": "application/json", **head})) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                with e:
                    return e.code
        with urllib.request.urlopen(at) as r:
            self.assertIn("id=pad", r.read().decode())
        self.assertTrue(ask(dict(do="drive", forward=.5, turn=-.2, stops=2, wifi="x"))["ok"])
        self.assertEqual({k: v for k, v in heard[-1].items() if k != "id"}, dict(do="drive", forward=.5, turn=-.2, stops=2))
        self.assertEqual(ask(dict(do="stand")), dict(re=heard[-1]["id"], ok=False, say="It is on its back."))
        with urllib.request.urlopen(at + "/state") as r:
            self.assertEqual(json.load(r)["volts"], 11.8)
        n = len(heard)
        for m, head in ((dict(do="forget"), {}), (dict(do="wifi"), {}), ([1], {}), (dict(do="stand"), dict(Origin="https://elsewhere.example"))):
            self.assertEqual(ask(m, **head), 400)
        self.assertEqual([m["do"] for m in heard[n:] if m["do"] != "state"], [])


class Downloads(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node") and shutil.which("zip"), "needs node and zip")
    def test_the_downloads_come_from_the_same_maker(self):
        """zips.mjs copies nothing by itself, so a download and `dog --servo` cannot differ."""
        text = (ROOT / "web/home/make/zips.mjs").read_text(encoding="utf-8")
        self.assertIn("dog/project.py", text)
        self.assertIn("AGENTS\\.md", text)

    def test_the_file_for_the_board_is_the_one_of_the_page(self):
        with tempfile.TemporaryDirectory() as t:
            f = w.new_dog("MG996R", f"{t}/d")[0]
            self.assertEqual(json.loads((f / "robot-dog-MG996R.json").read_text()), json.loads((ROOT / "web/flash/robots/dog-mg996r.json").read_text()))


if __name__ == "__main__":
    unittest.main()
