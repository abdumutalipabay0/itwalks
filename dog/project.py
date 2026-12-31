"""Makes the finished project for one servo: a folder that needs nothing else from this repository. `itwalks.py dog` calls it in a clone, and web/home/make/zips.mjs for the downloads. Needs only Python.

    python project.py MG996R my-dog [from this folder with dog.py]
"""
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO, SITE = "https://github.com/abdumutalipabay0/itwalks/blob/main/", "https://abdumutalipabay0.github.io/itwalks/dog/"
SMALL = {"MG996R": "mg996r"}                                    # this servo has a dog of its own, in this folder; all others are the large one
OWN = ("print", "mesh", "walk", "arduino", "robot.xml", "robot.urdf", "parts.md", "build.md", "walk.mp4", "loads.json", "strength.json", "README.md")      # what each of the two has of its own
NEVER = ("__pycache__", ".DS_Store", "states.npz", "look_*", "project.py", "before", ".new", ".itwalks", "CHANGES.md", "ds3225")


def make(servo, to, dog=HERE):
    to, dog, small = Path(to), Path(dog).resolve(), SMALL.get(servo)
    skill = next(p for p in (dog.parent / "skills/itwalks/scripts", HERE.parent / "skills/itwalks/scripts") if (p / "itwalks_core").is_dir())
    skip, to_ = shutil.ignore_patterns(*NEVER), lambda n: to / n
    to.mkdir(parents=True, exist_ok=True)

    def copy(a, b):
        if a.is_dir():
            shutil.copytree(a, b, ignore=skip, dirs_exist_ok=True)
        else:
            shutil.copy2(a, b)
    gone = skip(str(dog), [p.name for p in dog.iterdir()])
    for p in sorted(dog.iterdir()):                             # what both share: the drawing, its tools, the notes, the pictures
        if p.name not in gone and p.name not in SMALL.values() and not (small and p.name in OWN):
            copy(p, to_(p.name))
    if small:
        for p in sorted((dog / small).iterdir()):
            copy(p, to_(p.name))
        if (dog / "print/sliced.json").is_file() and not (to / "print/sliced.json").is_file():
            shutil.copy2(dog / "print/sliced.json", to / "print/sliced.json")      # what the slicer said: from it follow weight and hours of a changed part
    copy(skill / "itwalks_core", to / "itwalks_core")
    kind = servo if small else "DS3235"
    f = to / "dog.py"
    text = re.sub(r'^SERVO = "\w+"', f'SERVO = "{kind}"', f.read_text(encoding="utf-8"), count=1, flags=re.M)
    f.write_text(text, encoding="utf-8")
    (to / ".itwalks").mkdir(exist_ok=True)                      # from which numbers these files were made, so that change.py can say what is new
    for n in ("dog.py", "own.py"):
        if (to / n).is_file():
            shutil.copy2(to / n, to / ".itwalks" / n)
    robots = [p for p in (dog.parent / "web/flash/robots", HERE.parent / "web/flash/robots") if (p / f"dog-{kind.lower()}.json").is_file()]
    if robots:
        shutil.copy2(robots[0] / f"dog-{kind.lower()}.json", to / f"robot-dog-{kind}.json")
    set_servo(to, servo)
    for f in to.glob("*.md"):                                   # links that lead out of the project go to its page
        t = f.read_text(encoding="utf-8")
        if small and (dog / small / f.name).is_file():          # the folder of the small dog has become the top one
            t = re.sub(r'(\]\(|src=")\.\./(?!\.\.)', r"\1", t).replace("](README.md)", f"]({SITE}DS3235.zip)")
        t = t.replace("](../", f"]({REPO}")
        for name, part in (("parts.md", "list"), ("build.md", "guide")):      # the papers for DS3225: `dog.py` writes them anew in a project for that servo
            t = t.replace(f"](ds3225/{name})", f"]({SITE}DS3225.html#{part})")
        for name, folder in SMALL.items():
            t = t.replace(f"]({folder}/)", f"]({SITE}{name}.zip)")
        f.write_text(t, encoding="utf-8")
    return to


def set_servo(folder, servo):
    """The same drawing for another servo with the same case."""
    f = Path(folder) / "dog.py"
    text, n = re.subn(r'^SERVO = "\w+"', f'SERVO = "{servo}"', f.read_text(encoding="utf-8"), count=1, flags=re.M)
    if not n:
        raise SystemExit(f"{f} has no line SERVO = ...")
    f.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    make(*sys.argv[1:])
