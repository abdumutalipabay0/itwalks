"""itwalks as the tests see it: one thing, though it lies in parts. Not a test.

    from tool import w

w.NAME is NAME of the part that defines it. The parts import names from each other, so each has a copy of its own: who sets w.NAME, by hand or with
unittest.mock.patch.object(w, "NAME", ...), sets it in every part that uses it."""
import sys
import types
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent / "skills/itwalks/scripts"
sys.path.insert(0, str(SCRIPTS))
import itwalks  # noqa: E402

FILES = [SCRIPTS / "itwalks.py", *sorted((SCRIPTS / "itwalks_core").glob("*.py"))]
PARTS = [itwalks, *(m for k, m in sorted(sys.modules.items()) if k.startswith("itwalks_core."))]


class Whole(types.ModuleType):
    def __setattr__(self, name, value):
        super().__setattr__(name, value)
        for part in PARTS:
            if name in vars(part):
                setattr(part, name, value)


w = Whole("itwalks")
for part in reversed(PARTS):                  # itwalks.py last: __file__ and __version__ are its own
    vars(w).update(vars(part))


def trusting(args):
    """The arguments of a command. The controllers of the tests are their own, so `exam` may run them: see test_package.Trust for who did not say so."""
    return [*args, *["--trust"] * (args[:1] == ("exam",) and len(args) > 2 and str(args[2]).endswith(".py") and "--trust" not in args)]
