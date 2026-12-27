"""One line runs it: what pip and uvx need, every way to start it, and what it says when files are missing. Run: python tests/test_package.py
ITWALKS_WHEEL=path/to/itwalks-....whl also looks into a finished wheel (uv build --wheel); without it that test is skipped."""
import ast
import importlib.metadata
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILL = ROOT / "skills/itwalks"
SCRIPT = SKILL / "scripts/itwalks.py"
TEXT = SCRIPT.read_text(encoding="utf-8")
PROJECT = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
CORE = SKILL / "scripts/itwalks_core"
UVX = f"uvx --from git+https://github.com/abdumutalipabay0/itwalks@v{PROJECT['project']['version']} itwalks"


class Package(unittest.TestCase):
    def test_one_version_everywhere(self):
        """It stands in four files. Whoever releases changes all of them."""
        ours = re.search(r'^__version__ = "(.+)"$', TEXT, re.M)[1]
        plugin, market = (json.loads((ROOT / ".claude-plugin" / f).read_text(encoding="utf-8")) for f in ("plugin.json", "marketplace.json"))
        self.assertEqual(PROJECT["project"]["version"], ours, "pyproject.toml")
        self.assertEqual(plugin["version"], ours, ".claude-plugin/plugin.json")
        self.assertEqual(re.search(r"^export const VERSION = '(.+)'$", (ROOT / "web/engine.js").read_text(encoding="utf-8"), re.M)[1], ours, "web/engine.js")
        for x in (market, market.get("metadata", {}), *market["plugins"]):              # it names none today; if it ever does, then this one
            self.assertEqual(x.get("version", ours), ours, ".claude-plugin/marketplace.json")

    def test_the_packages_are_pinned(self):
        """`uv run itwalks.py` takes what the lock beside it names, pip what requirements.txt names: both with exact versions and checksums. The head of the script and the package itself allow exactly these."""
        head = tomllib.loads(re.sub(r"^# ?", "", re.search(r"^# /// script\n(.+?)^# ///$", TEXT, re.M | re.S)[1], flags=re.M))
        self.assertEqual(head["requires-python"], PROJECT["project"]["requires-python"])
        lock = tomllib.loads((SKILL / "scripts/itwalks.py.lock").read_text(encoding="utf-8"))
        locked = {(x["name"], x["version"]) for x in lock["package"]}
        for x in lock["package"]:
            for f in [*x["wheels"], *[x["sdist"]] * ("sdist" in x)]:
                self.assertRegex(f["hash"], r"^sha256:[0-9a-f]{64}$", x["name"])
        wants = {re.match(r"\w+", d)[0]: d for d in PROJECT["project"]["dependencies"]}
        for d in head["dependencies"]:
            name, version = re.match(r"(\w+)==([\d.]+)(;|$)", d).groups()[:2]
            self.assertIn((name, version), locked, "run: uv lock --script itwalks.py")
            low, high = re.fullmatch(r"\w+>=([\d.]+),<(\d+)", wants[name]).groups()
            self.assertTrue([int(x) for x in low.split(".")] <= [int(x) for x in version.split(".")] < [int(high)], f"pyproject.toml has {wants[name]}, the script {d}")
        self.assertEqual({re.match(r"\w+", d)[0] for d in head["dependencies"]}, set(wants))
        text = (SKILL / "scripts/requirements.txt").read_text(encoding="utf-8")
        self.assertEqual(set(re.findall(r"^([\w-]+)==([\d.]+)", text, re.M)), locked, "run: uv export --script itwalks.py --format requirements-txt --no-header > requirements.txt")
        self.assertEqual(len(re.findall(r"^[\w-]+==[^\n]*\\\n    --hash=sha256:", text, re.M)), len(locked), "a package without a checksum")

    def test_the_tests_run_with_the_same_packages(self):
        self.assertIn("pip install --require-hashes -r skills/itwalks/scripts/requirements.txt\n", (ROOT / ".github/workflows/test.yml").read_text(encoding="utf-8"))

    def test_who_lacks_a_package_reads_what_to_install(self):
        with tempfile.TemporaryDirectory() as t:
            Path(t, "mujoco.py").write_text("raise ImportError('none here')")
            r = subprocess.run([sys.executable, "-B", str(SCRIPT), "--version"], capture_output=True, text=True, env={**os.environ, "PYTHONPATH": t}, timeout=120)
        self.assertEqual(r.returncode, 1)
        self.assertIn("pip install --require-hashes -r ", r.stderr)
        self.assertIn(str(SKILL / "scripts/requirements.txt"), r.stderr)

    def test_no_program_runs_without_a_yes(self):
        """exam runs a controller.py only with --trust, and says so before it opens it. A gait.json holds numbers."""
        with tempfile.TemporaryDirectory() as t:
            bad = Path(t, "act.py")
            bad.write_text(f"open({str(Path(t, 'ran'))!r}, 'w')\ndef act(t): return {{}}\n")
            r = subprocess.run([sys.executable, "-B", str(SCRIPT), "exam", "dog8", str(bad)], capture_output=True, text=True, timeout=120)
            self.assertEqual((r.returncode, Path(t, "ran").exists()), (2, False), r.stderr)
            self.assertIn("--trust", r.stderr)
            subprocess.run([sys.executable, "-B", str(SCRIPT), "exam", "dog8", str(bad), "--trust"], capture_output=True, text=True, timeout=120)
            self.assertTrue(Path(t, "ran").exists())

    def test_the_licence_goes_along_with_the_skill(self):
        """Lists and installers copy the folder of the skill alone, and MIT wants its text in every copy."""
        self.assertEqual((SKILL / "LICENSE").read_bytes(), (ROOT / "LICENSE").read_bytes())

    def test_the_command_is_there(self):
        module, function = PROJECT["project"]["scripts"]["itwalks"].split(":")
        (folder, package), = PROJECT["tool"]["hatch"]["build"]["targets"]["wheel"]["sources"].items()
        self.assertEqual(module.split(".")[0], package)
        path = ROOT.joinpath(folder, *module.split(".")[1:]).with_suffix(".py")
        self.assertEqual(path, SCRIPT)
        self.assertIn(function, [x.name for x in ast.parse(TEXT).body if isinstance(x, ast.FunctionDef)])

    def test_uv_run_in_a_clone_leaves_the_project_alone(self):
        """print.md says `uv run --with numpy parts.py`. In a clone uv found this pyproject.toml, wanted an editable install and stopped with an error of hatchling."""
        self.assertIs(PROJECT["tool"]["uv"]["managed"], False)

    @unittest.skipUnless(os.environ.get("ITWALKS_WHEEL"), "set ITWALKS_WHEEL to look into a finished wheel")
    def test_the_wheel_holds_the_skill_and_nothing_else(self):
        files = subprocess.run(["git", "ls-files", "-z", "skills/itwalks"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\0")
        with zipfile.ZipFile(os.environ["ITWALKS_WHEEL"]) as z:
            inside = [n for n in z.namelist() if ".dist-info/" not in n]
            self.assertEqual(sorted(inside), sorted(f.replace("skills/itwalks", "itwalks_skill", 1) for f in files if f))
            for n in inside:
                self.assertEqual(z.read(n), (SKILL / n.split("/", 1)[1]).read_bytes(), n)
        self.assertLess(os.path.getsize(os.environ["ITWALKS_WHEEL"]), 1e6)


class Started(unittest.TestCase):
    """itwalks.py has to find its parts however it is started, and leave no trace: no path of ours on sys.path, no file in the folder it stands in."""

    @classmethod
    def setUpClass(cls):
        t = tempfile.TemporaryDirectory(prefix="it walks, a path with spaces ")
        cls.addClassCleanup(t.cleanup)
        cls.at = Path(t.name)
        cls.skill = cls.at / "itwalks_skill"             # as the package calls it
        shutil.copytree(SKILL, cls.skill, ignore=shutil.ignore_patterns("__pycache__", "evals", "examples"))
        (cls.at / "stand").mkdir()

    def python(self, *args, **env):
        r = subprocess.run([sys.executable, *map(str, args)], cwd=self.at / "stand", capture_output=True, text=True, encoding="utf-8", env={**os.environ, "PYTHONUTF8": "1", **env}, timeout=120)
        self.assertEqual((r.returncode, r.stderr), (0, ""))
        return r.stdout

    def test_it_leaves_nothing_in_the_folder_of_the_skill(self):
        """Which may lie in somebody's repository: Python would put __pycache__ there."""
        for f in list(self.skill.rglob("__pycache__")):                      # of the other tests, which import the script
            shutil.rmtree(f)
        before = sorted(self.skill.rglob("*"))
        self.python(self.skill / "scripts/itwalks.py", "limits", "dog8", "--servo", "MG90S", PYTHONDONTWRITEBYTECODE="")
        self.assertEqual(sorted(self.skill.rglob("*")), before)

    def test_by_its_path(self):
        self.assertIn("MG90S", self.python(self.skill / "scripts/itwalks.py", "servo", "MG90S"))

    def test_by_its_path_when_python_leaves_out_the_folder_of_the_script(self):
        self.assertIn("MG90S", self.python("-P", self.skill / "scripts/itwalks.py", "servo", "MG90S"))

    def test_as_a_package(self):
        """What the command of pip and uvx does."""
        self.assertIn("MG90S", self.python("-c", "from itwalks_skill.scripts.itwalks import main; main(['servo', 'MG90S'])", PYTHONPATH=str(self.at)))

    def test_loaded_from_its_file(self):
        code = f"""import importlib.util, sys
before = list(sys.path)
spec = importlib.util.spec_from_file_location("itwalks", {str(self.skill / "scripts/itwalks.py")!r})
w = importlib.util.module_from_spec(spec)
spec.loader.exec_module(w)
assert sys.path == before, sys.path
print(w.load_robot("crab").nu, w.EXAM["worlds"], w.LIMITS["border"], w.__version__, hasattr(w, "nothing of this name"))"""
        self.assertRegex(self.python("-c", code), r"^18 100 [\d.]+ \S+ False$")

    def test_a_controller_in_a_folder_above_the_skill(self):
        """As in a project with .claude/skills/itwalks. The exam loads such a file and its helpers afresh for every world, and forgets what it knew from their folder: not the parts of itwalks."""
        (self.at / "helper.py").write_text("import sys\nsys.loaded = getattr(sys, 'loaded', 0) + 1")
        (self.at / "controller.py").write_text("import helper\n\n\ndef act(t):\n    return [0] * 8")
        code = f"""import sys
sys.path.insert(0, {str(self.skill / "scripts")!r})
import itwalks as w
parts = {{k: m for k, m in sys.modules.items() if k.startswith("itwalks_core")}}
x = w.Outside({str(self.at / "controller.py")!r}, w.load_robot("dog8"))
before = sys.loaded
x.fresh()
print(sys.loaded - before, len(parts) > 30 and parts == {{k: m for k, m in sys.modules.items() if k.startswith("itwalks_core")}})"""
        self.assertEqual(self.python("-c", code).split(), ["1", "True"])

    def test_a_controller_beside_a_virtual_environment(self):
        """`python3 -m venv .venv`, as itwalks says to whoever lacks mujoco, and a controller that imports numpy: the exam forgot numpy too for every world, and numpy cannot be loaded twice."""
        project = self.at / "project"
        site = project / ".venv/lib/python3/site-packages"
        site.mkdir(parents=True)
        (site / "once.py").write_text("import sys\nassert not hasattr(sys, 'once'), 'cannot load module more than once per process'\nsys.once = 1")
        (project / "helper.py").write_text("import once")
        (project / "controller.py").write_text("import once, helper\n\n\ndef act(t):\n    return [0] * 8")
        code = f"""import sys
sys.path[:0] = [{str(self.skill / "scripts")!r}, {str(site.resolve())!r}]
import itwalks as w
w.Outside({str(project / "controller.py")!r}, w.load_robot("dog8")).fresh()
print("fresh")"""
        self.assertEqual(self.python("-c", code).strip(), "fresh")

    def test_from_a_folder_that_nobody_may_write_to(self):
        files = [self.skill, *self.skill.rglob("*")]
        for f in files:
            f.chmod(f.stat().st_mode & ~0o222)
        try:
            self.assertIn("MG90S", self.python(self.skill / "scripts/itwalks.py", "servo", "MG90S"))
        finally:
            for f in files:
                f.chmod(f.stat().st_mode | 0o200)


class Missing(unittest.TestCase):
    """Somebody has only a piece of the skill: itwalks.py alone, or the scripts without the folders beside them."""

    @classmethod
    def setUpClass(cls):
        t = tempfile.TemporaryDirectory()
        cls.addClassCleanup(t.cleanup)
        cls.at = Path(t.name)
        for x in ("script", "alone", "stand"):
            (cls.at / x).mkdir()
        shutil.copy(SCRIPT, cls.at / "alone")
        shutil.copy(SCRIPT, cls.at / "script")
        shutil.copytree(CORE, cls.at / "script/itwalks_core", ignore=shutil.ignore_patterns("__pycache__"))
        (cls.at / "stand/my robot.xml").write_text("never read")

    def run_it(self, *args, at="script"):
        r = subprocess.run([sys.executable, "-B", str(self.at / at / "itwalks.py"), *args], cwd=self.at / "stand", capture_output=True, text=True, encoding="utf-8",
                           env={**os.environ, "PYTHONUTF8": "1"}, timeout=120)
        return r.returncode, r.stdout, r.stderr

    def test_without_its_parts_it_says_the_line_that_works(self):
        """As after `uv run https://raw.githubusercontent.com/.../itwalks.py`, which brings one file."""
        code, out, err = self.run_it("servo", "MG90S", at="alone")
        self.assertEqual((code, out), (1, ""))
        self.assertIn("without the folder itwalks_core that belongs beside it", err)
        self.assertEqual(err.splitlines()[-1].strip(), f"{UVX} servo MG90S")

    def test_with_half_of_its_parts_it_says_the_same_line(self):
        """A copy that stopped halfway, or a new itwalks.py over an old folder: a traceback about a name says nothing to whoever copied it."""
        for i, spoil in enumerate((lambda core: (core / "verdict.py").unlink(), lambda core: (core / "servos.py").write_text("KG_CM = .098", encoding="utf-8"), lambda core: [f.unlink() for f in core.iterdir()])):
            with self.subTest(i), tempfile.TemporaryDirectory(dir=self.at) as t:
                shutil.copytree(self.at / "script", Path(t, "half"))
                spoil(Path(t, "half/itwalks_core"))
                code, out, err = self.run_it("servo", "MG90S", at=Path(t, "half"))
                self.assertEqual((code, out), (1, ""))
                self.assertIn("is not complete, or belongs to another version", err)
                self.assertNotIn("Traceback", err)
                self.assertEqual(err.splitlines()[-1].strip(), f"{UVX} servo MG90S")

    def test_a_servo_needs_no_file_beside_the_scripts(self):
        """It answers, and says what the answer lacks: that 20 copies of this servo were less than half as strong stands in servos.json."""
        for args in (["servo", "MG90S"], ["servo", "MG90S", "--json"], ["servo", "MG90S", "--model"]):
            with self.subTest(args):
                code, out, err = self.run_it(*args)
                self.assertEqual(code, 0)
                self.assertIn("weak copies", err)
                self.assertEqual(err.splitlines()[-1].strip(), f"{UVX} {' '.join(args)}")
                self.assertRegex(out, "MG90S")
        speed, weight = (next(x for x in out.splitlines() if x.split()[:1] == [k]) for k in ("speed", "weight"))
        for x in (speed, weight):                         # it called them "an estimate" and "yours"
            self.assertIn("from our table", x)

    def test_what_is_missing_is_said_at_once_with_the_line_that_works(self):
        """It named an empty list of robots. With a robot of their own it searched for minutes, and then a traceback about viewer.html threw the walk away."""
        for args, line in ((["check", "crab"], "check crab"), (["walk", "crab"], "walk crab"), (["walk", "my robot.xml", "--servo", "MG90S"], "walk 'my robot.xml' --servo MG90S"),
                           (["exam", "my robot.xml", "c.py", "--trust", "--servo", "MG90S", "-o", "out"], "exam 'my robot.xml' c.py --trust --servo MG90S -o out"), (["race", "a", "b"], "race a b")):
            with self.subTest(line):
                code, out, err = self.run_it(*args)
                self.assertEqual((code, out), (2, ""))
                self.assertEqual(err.splitlines()[-1].strip(), f"{UVX} {line}")
                self.assertIn("only a part of itwalks", err)
        self.assertEqual([x.name for x in (self.at / "stand").iterdir()], ["my robot.xml"], "it left something behind")

    def test_a_wrong_name_is_only_a_wrong_name(self):
        code, _, err = self.run_it("check", "gone.xml")
        self.assertEqual((code, err.strip()), (2, "itwalks: no file 'gone.xml'"))


if __name__ == "__main__":
    unittest.main()
