"""The parts of the tool, skills/itwalks/scripts/itwalks_core: small enough to read, and they fit together. Nothing is run. Run: python tests/test_parts.py"""
import ast
import builtins
import re
import symtable
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent / "skills/itwalks/scripts"
PARTS = {f.stem: f.read_text(encoding="utf-8") for f in sorted((SCRIPTS / "itwalks_core").glob("*.py")) if f.stem != "__init__"}
LIST = (SCRIPTS / "itwalks_core/__init__.py").read_text(encoding="utf-8")
SCRIPT = (SCRIPTS / "itwalks.py").read_text(encoding="utf-8")


def takes(text):
    """part: the names that it imports from it. Only at the top: an import inside a function hides a circle."""
    return {x.module.removeprefix("itwalks_core."): [a.name for a in x.names] for x in ast.parse(text).body if isinstance(x, ast.ImportFrom) and (x.level or x.module.startswith("itwalks_core."))}


def names(text):
    """What a text defines or imports at its top level, and what it uses from there."""
    top, used = symtable.symtable(text, "part", "exec"), set()

    def look(s):
        used.update(x.get_name() for x in s.get_symbols() if (x.is_referenced() if s is top else x.is_global()))
        for c in s.get_children():
            look(c)
    look(top)
    return {x.get_name() for x in top.get_symbols() if x.is_assigned() or x.is_imported() or x.is_namespace()}, used


class Parts(unittest.TestCase):
    def test_a_stranger_can_read_them_one_by_one(self):
        """Catalogues of skills read files of up to 256 KB, and GitHub shows no change in one of more than 500 KB. In 0.2 the tool was one file of 673 KB."""
        for name, text in {"itwalks.py": SCRIPT, **PARTS}.items():
            with self.subTest(name):
                self.assertLess(len(text.encode()), 100_000)
                self.assertGreater(len((ast.get_docstring(ast.parse(text)) or "").split()), 8, "it does not say what it does")

    def test_the_list_names_every_part(self):
        self.assertEqual(sorted(re.findall(r"^(\w+)\.py ", LIST, re.M)), sorted(PARTS))

    def test_a_part_uses_only_those_above_it_in_the_list(self):
        """So the list can be read from the top, and no part needs itself on the way round: that fails only for whoever imports the wrong one first."""
        order = re.findall(r"^(\w+)\.py ", LIST, re.M)
        for part in order:
            with self.subTest(part):
                self.assertEqual([p for p in takes(PARTS[part]) if order.index(p) >= order.index(part)], [], "move them up in __init__.py, or move a name")

    def test_the_list_says_who_runs_code_and_who_writes_files(self):
        """Whoever has to say whether this tool is safe looks there first."""
        says = " ".join(LIST.split())
        for x in ("One part opens a network connection: cmd_dog.py", "Five run something else: controllers.py", "The commands, exports.py, sketch.py, robot_file.py, page.py and pictures.py write files."):
            self.assertIn(x, says)
        find = lambda pattern: sorted(n for n, t in {"itwalks": SCRIPT, **PARTS}.items() if re.search(pattern, t, re.M))
        self.assertEqual(find(r"^\s*(import|from) (?!urllib\.parse\b)(socket|ssl|http|urllib|ftplib|smtplib|asyncio|webbrowser|requests)\b"), ["cmd_dog"])
        self.assertEqual(find(r"(?<![.\w])(exec|eval|__import__)\("), ["controllers", "sketch"])
        self.assertEqual(find(r"^\s*(import|from) (subprocess|multiprocessing|ctypes|pty)\b|\bos\.(system|exec|spawn|popen|fork)"), ["cmd_dog", "cmd_mcp", "pictures"])
        self.assertEqual(find(r"\.write_(text|bytes)\(|\bnp\.save|\.save\(|copyfile\(|\bopen\("), ["cmd_dog", "cmd_exam", "cmd_mcp", "cmd_servo", "cmd_walk", "exports", "page", "pictures", "robot_file", "sketch"])

    def test_a_number_that_one_part_needs_stands_there(self):
        """As the top of rules.py says."""
        for n in names(PARTS["rules"])[0] - {"annotations", "mujoco", "np"}:
            self.assertGreater(sum(n in x for t in [SCRIPT, *PARTS.values()] for x in takes(t).values()), 1, f"{n}: only one part takes it from rules.py")

    def test_every_name_is_there(self):
        """A name that nobody imported is an error only when its line runs: perhaps after minutes of searching."""
        for name, text in {"itwalks.py": SCRIPT, **PARTS}.items():
            with self.subTest(name):
                has, used = names(text)
                self.assertEqual(sorted(n for n in used - has if not hasattr(builtins, n) and n not in ("__file__", "__package__")), [], "used, but neither defined nor imported")
                for part, wanted in takes(text).items():
                    self.assertEqual([n for n in wanted if n not in names(PARTS[part])[0]], [], f"{part}.py has no such name")
                    self.assertEqual([n for n in wanted if n not in used], [], f"imported from {part}.py and not used")

    def test_a_name_means_one_thing(self):
        """`itwalks.NAME`, for whoever loads the script, looks through all parts."""
        where = {}
        for part, text in PARTS.items():
            for x in ast.parse(text).body:
                for n in [x.name] if hasattr(x, "name") else [y.id for t in x.targets for y in ast.walk(t) if isinstance(y, ast.Name)] if isinstance(x, ast.Assign) else []:
                    self.assertNotIn(n, where, f"in {part}.py and in {where.get(n)}.py")
                    where[n] = part


if __name__ == "__main__":
    unittest.main()
