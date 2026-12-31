# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.6; python_version < '3.12'", "numpy==2.5.5; python_version >= '3.12'", "manifold3d==4.0.0", "mujoco==4.2.0", "pillow==13.0.0"]
# ///
"""You changed a number in dog.py or a part in own.py: this makes everything else new, in the right order.

    uv run change.py                 check, print files, robot.xml, lists, guide, a walk for the new body, its exam, the program for the board, strength. A few minutes
    uv run change.py --quick         check and files only, some seconds: for looking at a shape
    uv run change.py strength        does every part hold, on all cores. Writes strength.json
    uv run change.py beds            print/plates new, for the printer that BED in dog.py names. Seconds
    uv run change.py compare         a picture of the dog before the last change and the dog now, side by side

--threads 4: use so many cores. --slice: weigh changed parts with PrusaSlicer, if it is there, some minutes more; without it their weight follows from their volume.
Nothing is replaced before the check has passed. The files of the last good dog then wait in before/ until all is well.
`itwalks.py dog FOLDER` calls this. Without itwalks beside it, it takes it from the web with uvx.
"""
import ast
import contextlib
import hashlib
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
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, wait
from multiprocessing import get_context
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
from news import LEAST, WAYS, compare, lost, own_file, print_again, show, table, write_changes, write_front, write_readme  # noqa: E402

STATE, BEFORE = ".itwalks", "before"
MADE = ("print", "mesh", "robot.xml", "robot.urdf", "parts.md", "build.md", "walk", "arduino", "loads.json", "strength.json", "pictures", "README.md", "ds3225")      # what is made anew from dog.py and own.py
SHAPE = ("print", "mesh", "robot.xml", "robot.urdf", "parts.md", "build.md", "ds3225")                                             # of these, what follows from the drawing alone
WORDS = {"walk": "in the walk", "fall": "when it falls 10 cm onto one foot", "side": "when it falls on its side"}
SITE = "https://abdumutalipabay0.github.io/itwalks/dog/"
FEW = 8                                                         # lines of a list that anybody reads


# ------------------------------------------------------------------ what the numbers say

def top(text):
    """{name: value} of the plain numbers and words at the top of dog.py; the lines of SIZES and CASES as {SIZES[DS3235]: (...)}."""
    out = {}
    for x in ast.parse(text).body:
        if isinstance(x, (ast.FunctionDef, ast.For)):
            break
        if not isinstance(x, ast.Assign) or len(x.targets) != 1:
            continue
        try:
            value = ast.literal_eval(x.value)
        except ValueError:
            continue
        t = x.targets[0]
        if isinstance(t, ast.Name):
            out.update({f"{t.id}[{k}]": v for k, v in value.items()} if isinstance(value, dict) else {t.id: value})
        elif isinstance(t, ast.Tuple) and isinstance(value, tuple) and all(isinstance(e, ast.Name) for e in t.elts):
            out.update({e.id: v for e, v in zip(t.elts, value)})
    return out


SIZE = ("L1", "L2", "TILT", "SWING", "FOLD", "STRETCH")


def numbers(text):
    """As `top`, and the legs of its own servo under their names."""
    out = top(text)
    out.update(zip(SIZE, out.get(f"SIZES[{out.get('SERVO')}]") or out.get("SIZES[DS3235]") or ()))
    return {k: v for k, v in out.items() if not k.startswith("SIZES[")}


def differs(old, new):
    """[(name, was, is)]"""
    a, b = numbers(old), numbers(new)
    return [(k, a.get(k), b.get(k)) for k in dict.fromkeys((*b, *a)) if a.get(k) != b.get(k)]


def load(folder, *words):
    """dog.py of this folder, as a module: the one that stands there now, or an old one with its own.py."""
    keep, argv = sys.modules.pop("own", None), sys.argv
    spec = importlib.util.spec_from_file_location("dog_" + hashlib.sha1(str(folder).encode()).hexdigest()[:8], folder / "dog.py")
    m = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = m
    sys.argv, sys.path[:0] = ["dog.py", *words], [str(folder)]
    try:
        spec.loader.exec_module(m)
    finally:
        sys.argv = argv
        sys.path.remove(str(folder))
        sys.modules.pop("own", None)
        if keep:
            sys.modules["own"] = keep
    return m


def facts(d, W=None):
    """Grams with everything on it, hours of printing, dollars."""
    import bench
    import guide
    items, W = d.robot(), W or bench.weights(d)
    out = dict(grams=round(sum(v[0] for v in bench.links(d, items, W, payload=False).values())))
    minutes = {k: W[k]["minutes"] or 0 for k in d.PRINT}
    out["hours"] = round(sum((n + d.SPARE.get(k, 0)) * minutes[k] for k, (n, *_) in d.PRINT.items()) / 60)
    rows = guide.shopping(d, items, W)
    out["dollars"] = round(guide.total(rows))
    out["unpriced"] = [f"the {(r[3] + r[4]) * r[2]} {r[0].split(',')[0]}{'s' * (r[0].endswith('servo'))}" for _, L in rows for r in L if r[5] is None]
    out["size"] = dict(long=round(d.NOSE + d.END), wide=round(2 * (d.Y0 + d.HP + d.OUT + d.GAP + d.CAP + d.RIM)), back=round(d.STAND + d.TOP + d.LID), free=round(d.STAND + d.BELLY), thigh=d.L1, shin=d.L2)
    out["printed"] = round(sum(d.PRINT[k][0] * W[k]["grams"] for k in d.PRINT if k not in d.HELPERS))
    out["parts"] = {k: dict(on=k not in d.HELPERS, count=n + d.SPARE.get(k, 0), minutes=minutes[k], grams=W[k]["grams"]) for k, (n, *_) in d.PRINT.items()}
    return out


def walked(folder, walk="walk"):
    """Speed, verdict and heat from the exam of the walk that lies there."""
    f = folder / walk / "result.json"
    if not f.is_file():
        return {}
    r = json.loads(f.read_text(encoding="utf-8"))
    hot = max(r["load"].items(), key=lambda kv: kv[1]) if r.get("load") else None
    s = r.get("steering") or {}
    return dict(speed=r["speed"], verdict=r["verdict"], worlds=(r["disturbed"]["walked"], r["disturbed"]["worlds"]), problems=r.get("problems", []), nearest=r.get("nearest") or [], hot=hot, turns=s.get("turn_rate"), back=s.get("back_speed"), side=s.get("side_speed"), carries=r.get("spare_kg"))


# ------------------------------------------------------------------ the check, in plain words

LINK = {"trunk": "the body", "hip": "hip fork", "thigh": "thigh", "shin": "shin"}
SIDES = {"FL": "front left", "RL": "rear left", "FR": "front right", "RR": "rear right"}


def link(name):
    return LINK.get(name) or f"the {SIDES[name[:2]]} {LINK[name[3:]]}"


def plainly(lines, d):
    """What `dog.py check` found, for somebody who does not know its words: [(what is wrong, what helps)]"""
    out = []
    for line in lines:
        line = re.sub(r"np\.float64\(([-\d.e]+)\)", r"\1", line)
        if line.startswith("Standing still: ["):
            for mm3, a, b in re.findall(r"\(([\d.]+), \w+: ([^,]+), \w+: ([^)]+)\)", line):
                out.append((f"{a} and {b} take the same space, {float(mm3):.0f} mm3 of it", "move one of them or make it smaller"))
        elif line.startswith("Moving:") and "{" in line:
            for (a, b), (n, (_, pose)) in ast.literal_eval(line[line.index("{"):]).items():
                ends = [k for k, v, lo, hi in zip(("ROLL", "SWING", "FOLD or STRETCH"), pose, (-d.ROLL, -d.SWING, -d.FOLD), (d.ROLL, d.SWING, d.STRETCH)) if v in (lo, hi)]
                at = ", ".join(f"{k} {v:g}" for k, v in zip(("roll", "thigh", "knee"), pose))
                out.append((f"{link(b)} hits {link(a)} in {n} poses, worst at {at} degrees", f"less travel: {', '.join(ends) or 'ROLL, SWING, FOLD'}; or longer legs, or a slimmer body there"))
        elif line.startswith("Closest") and float(re.search(r"([\d.]+) mm", line)[1]) < .3:
            out.append((line.split(":")[0].replace("Closest that moving prints and servos come to each other", "Moving parts touch or nearly touch") + f": {re.search(r'([0-9.]+) mm', line)[1]} mm between them", "less travel, or more room between them"))
        elif "TOO THIN" in line:
            for part, what, mm in re.findall(r"\('([^']+)', '([^']+)'\): ([\d.]+)", line):
                out.append((f"only {float(mm):.1f} mm of plastic around an {what} in the {part}", "a thicker wall there, or a smaller FIT"))
        elif "IN THE AIR" in line:
            for part, mm, z in re.findall(r"'(\w+)': \[\(([\d.]+), ([\d.]+)", line):
                out.append((f"{part} would print {float(mm):.0f} mm into the air, {float(z):.0f} mm above the bed", "lay it on another side (`down`), or slope what hangs over by 45 degrees"))
        elif "does not reach" in line:
            out.append((line.strip(), "a free straight way to that insert"))
        elif "DOES NOT WORK" in line:
            out.append(("the gauge for the middle pose does not fit any more", "gauge() has to follow what you changed"))
        elif "BLOCKED" in line:
            out.append((f"cannot be put together: {line.split('mm3', 1)[-1].replace('BLOCKED', '').strip()}", "leave its way free, in the order of build.md"))
        elif re.match(r"\w+ is \d+ x \d+ mm: too large|\w+ does not fit on the bed", line):
            out.append((line.strip(), "a smaller part: X for the body, L1 and L2 for the legs"))
        elif re.match(r"\w*Error\b", line):
            out.append((f"with these numbers it cannot even be drawn ({line.strip()})", "numbers nearer to those before; or if you changed the code, look there"))
        elif re.match(r"own\.py\b", line):
            out.append((line.strip(), "AGENTS.md shows how a part of your own is made"))
    return list(dict.fromkeys(out)) or [((lines or ["the check stopped"])[-1].strip(), "`dog.py check` shows all it looked at")]


# ------------------------------------------------------------------ running things

class Teller:
    """One line for each step, with the seconds since the start."""

    def __init__(self):
        self.t0 = time.time()

    def __call__(self, text):
        print(f"{time.time() - self.t0:5.0f} s  {text}", flush=True)


def call(words, cores=None, **env):
    """Runs a script of this folder. -> (its exit code, its lines, seconds)"""
    if ENOUGH.is_set():
        raise SystemExit("stopped")
    t = time.time()
    e = {**os.environ, "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1", **{k: str(v) for k, v in env.items()}}
    if cores:
        e["JOBS"] = str(cores)
    p = subprocess.Popen([sys.executable, *map(str, words)], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", env=e)
    RUNNING.append(p)
    if ENOUGH.is_set():
        p.terminate()
    out, err = p.communicate()
    RUNNING.remove(p)
    if ENOUGH.is_set():                                         # it did not fail, we ended it
        raise SystemExit("stopped")
    err = [x for x in err.splitlines() if x.strip()]
    return p.returncode, [*out.splitlines(), *(err[-1:] if p.returncode else [])], time.time() - t


RUNNING, ENOUGH, ENDING = [], threading.Event(), []


def stop(jobs):
    """What these still do is of no use any more."""
    ENOUGH.set()
    while any(not j.done() for j in jobs):
        for p in list(RUNNING):
            p.terminate()
        time.sleep(.1)
    if not ENDING:
        ENOUGH.clear()


def end(sig, frame):
    """Ctrl-C, or somebody who has waited long enough: first everything that we started ends, then we clear up. Asked twice, it still clears up."""
    if ENDING:
        return
    ENDING.append(sig)
    ENOUGH.set()
    for p in list(RUNNING):
        p.terminate()
    raise KeyboardInterrupt


def hold(f):
    """Is this file ours alone, until we end? However we end: the system lets go of it."""
    try:
        if os.name == "nt":
            import msvcrt
            f.seek(10 ** 9)                                            # on Windows nobody else can read what is locked, so it lies far behind the text
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except OSError:
        return False


@contextlib.contextmanager
def alone(home):
    """One change at a time in this folder. -> a folder of its own for what is being made"""
    state = home / STATE
    state.mkdir(exist_ok=True)
    with open(state / "lock", "a+", encoding="utf-8") as f:
        if not hold(f):
            f.seek(0)
            who = json.loads(f.read(400) or "{}")
            raise SystemExit(f"A change of this dog is running already, since {time.time() - who.get('at', time.time()):.0f} s (process {who.get('pid', '?')}). Wait for its end, or end it first: Ctrl-C there, or kill {who.get('pid', 'PROCESS')}. Nothing was done.")
        f.truncate(0)
        f.write(json.dumps(dict(pid=os.getpid(), at=time.time())))
        f.flush()
        for old in [*state.glob("run-*"), home / ".new"]:       # of one that was killed: nobody works in there
            shutil.rmtree(old, ignore_errors=True)
        run = state / f"run-{os.getpid()}"
        run.mkdir()
        try:
            yield run
        finally:
            shutil.rmtree(run, ignore_errors=True)
            f.truncate(0)


def tool():
    """The command itwalks: beside us in a clone, named by whoever called us, else from the web."""
    f = os.environ.get("ITWALKS") or HERE.parent / "skills/itwalks/scripts/itwalks.py"
    if Path(f).is_file():
        os.environ["ITWALKS"] = str(f)
        return True
    return False


def geometry(path):
    """What an STL is, whatever the order of its triangles: volume, area, box and moments."""
    import numpy as np
    raw = np.frombuffer(path.read_bytes()[84:], dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])["v"].astype(float)
    a, b, c = raw.transpose(1, 0, 2)
    n = np.cross(b - a, c - a)
    v, s = np.einsum("ij,ij->i", a, np.cross(b, c)) / 6, a + b + c
    return np.concatenate([[v.sum(), np.linalg.norm(n, axis=1).sum() / 2], raw.min((0, 1)) * 50, raw.max((0, 1)) * 50, (v[:, None] * s).sum(0) / 40, np.einsum("i,ij,ij->j", v, s, s) / 4000])


def again(old, new):
    """Names of the parts in `new` that are not the same as in `old`: print these."""
    import numpy as np
    name = lambda f: re.split(r"_\d+x_", f.stem)[0]
    was, out = {name(f): f for f in old.glob("*.stl")}, []
    for f in sorted(new.glob("*.stl")):
        if name(f) not in was:
            out.append(name(f))
            continue
        a, b = geometry(was[name(f)]), geometry(f)
        if np.abs(a - b).max() > max(.002 * abs(b[0]), 1):
            out.append(name(f))
    return out


def watch(parent):
    """In a helper process: if the one that started us is gone, whatever ended it, nobody waits for us."""
    signal.signal(signal.SIGINT, signal.SIG_IGN)                # Ctrl-C reaches all of us; the one that started us ends us

    def look():
        while os.getppid() == parent:
            time.sleep(1)
        os._exit(1)
    threading.Thread(target=look, daemon=True).start()


def one_case(words, loads, load_, name, k, keep):
    """One part in one case, in a process of its own. keep: a folder where it leaves what it found; the walk, which holds a part in the same way as a fall, then has less to do."""
    import importlib
    sys.argv = ["dog.py", *words]
    if hasattr(os, "nice") and not getattr(one_case, "nice", 0):
        one_case.nice = os.nice(10)                             # the walk goes first
    d = importlib.import_module("dog")
    import bench
    import numpy as np

    import strength
    from shapes import box, cyl, join, place
    strength.LOADS = loads
    word, hold, pull = strength.cases(d, load_)[name][k]
    whole, known = None, [(z["u"], z["f"]) for z in map(np.load, Path(keep).glob(f"{name}-*.npz"))] if load_ == "walk" else []
    if name == "hull":                                          # as strength.main has it: with its lid
        whole = d.hull() + (d.lid() - box((-999, -999, 0), (999, 999, d.TOP + 1.3))) + join([cyl((x, y, d.TOP - 5), (x, y, d.TOP + d.LID), 4.0) for x, y in d.LID_SCREWS])
    s, R, t = bench.bed(d, name, whole)
    _, _, _, walls, infill = d.PRINT[name]
    r = strength.solve(s, [(place(q, R, t), np.abs(R @ np.diag(v) @ R.T).round(3).diagonal()) for q, v in hold], [(place(q, R, t), R @ np.asarray(F, float), R @ np.asarray(T, float), R @ np.asarray(c, float) + t) for q, F, T, c in pull],
                       walls=.45 * walls, infill=infill, h=.6 * (1.6 if name in ("hull", "shoulder") else 1), known=known)
    if load_ == "fall":
        np.savez(Path(keep, f"{name}-{k}.npz"), u=known[-1][0], f=known[-1][1])
    return dict(load=load_, part=name.split("_")[0], case=word, along=round(strength.ALONG / r["along"][0], 1), across=round(strength.ACROSS / r["across"][0], 1))


def fingerprint(folder):
    """Of the loads and the loaded parts: strength.json counts only for these."""
    h = hashlib.sha1(json.dumps(json.loads((folder / "loads.json").read_text())["parts"], sort_keys=True).encode())
    for part in ("shin_left", "thigh", "fork_a", "hull", "shoulder"):
        for f in sorted((folder / "print").glob(part + "_*x_*.stl")):
            h.update(part.encode() + " ".join(f"{v:.0f}" for v in geometry(f)[:8]).encode())
    return h.hexdigest()[:12]


def by_reserve(cases):
    """The weakest first"""
    return sorted(cases, key=lambda c: min(c["along"], c["across"]) / LEAST[c["load"]])


def strong(cores, falls, walk, words=(), say=lambda n, of: None, only=tuple(LEAST), found=None):
    """Every loaded part in the walk, in a fall and on its side, as many at once as there are cores. falls: the loads that do not depend on the walk. walk(): all loads, or None as long as they are not known. only: these loads. found: a folder for what the falls found, which makes the walk quicker, later too.
    -> the cases, the weakest first"""
    os.environ.update(OPENBLAS_NUM_THREADS="1", VECLIB_MAXIMUM_THREADS="1", OMP_NUM_THREADS="1")
    d = load(HERE, *words)
    import strength
    strength.LOADS = falls
    jobs = [(w, name, k) for w in only for name, C in strength.cases(d, w).items() for k in range(len(C))]
    jobs.sort(key=lambda j: ("hull", "thigh").index(j[1]) if j[1] in ("hull", "thigh") else 9)      # these take longest
    out, left, later = [], {}, [j for j in jobs if j[0] == "walk"]
    with ProcessPoolExecutor(max(cores, 1), get_context("spawn"), watch, (os.getpid(),)) as pool, contextlib.nullcontext(found) if found else tempfile.TemporaryDirectory() as keep:
        try:
            for j in jobs:
                if j not in later:
                    left[pool.submit(one_case, words, falls, *j, keep)] = j
            while left or later:
                ready = wait(left, .3, "FIRST_COMPLETED")[0] if left else time.sleep(.2) or ()
                for f in ready:
                    out.append(f.result())
                    del left[f]
                    say(len(out), len(jobs))
                if ENOUGH.is_set():
                    raise SystemExit("stopped")
                loads = walk()
                for j in [j for j in later if loads and (cores > 7 or not any(q[:2] == ("fall", j[1]) for q in left.values()))]:      # with few cores it saves time to wait for the same part
                    later.remove(j)
                    left[pool.submit(one_case, words, loads, *j, keep)] = j
        except BaseException:
            for p in list(pool._processes.values()):
                p.terminate()
            raise
    return by_reserve(out)


def write_strength(home, loads, cases):
    if Path(loads) != home / "loads.json":
        shutil.copy2(loads, home / "loads.json")
    (home / "strength.json").write_text(json.dumps(dict(of=fingerprint(home), cases=cases), indent=1) + "\n", encoding="utf-8")


def weakest(folder):
    """The case with the least reserve, if strength.json is about the files that lie there."""
    f = folder / "strength.json"
    try:
        s = json.loads(f.read_text())
        return s["cases"][0] if s["of"] == fingerprint(folder) else None
    except (OSError, ValueError, KeyError, IndexError):
        return None


# ------------------------------------------------------------------ all of it

def check(words=()):
    """The same as `dog.py check`, in two halves side by side: whether it fits, and whether it can be put together. -> is it good, the lines"""
    with ThreadPoolExecutor(2) as two:
        halves = list(two.map(lambda half: call(["change.py", "check", half, *words]), ("fits", "order")))
    return all(code == 0 for code, *_ in halves), [x for _, lines, _ in halves for x in lines]


def half_check(d, half):
    import bench
    if half == "order":
        return bench.order(d, d.robot())
    bench.order = lambda *a, **k: True
    return bench.check(d, d.robot())


def halfway(old, new, f=.5):
    """{name: value} a share f of the way from the old numbers to the new ones, or None if they differ in something that has no half."""
    diff = [x for x in differs(old, new) if x[0] != "SERVO"]
    plain = [(k, a, b) for k, a, b in diff if all(isinstance(v, (int, float)) for v in (a, b))]
    small = [numbers(t).get("SERVO") == "MG996R" for t in (old, new)]
    if not plain or len(plain) != len(diff) or small[0] != small[1]:                             # the small dog has legs of its own; the servos of the large one share theirs
        return None
    out = {k: round(a + f * (b - a), 0 if isinstance(a, int) and isinstance(b, int) and abs(b - a) > 3 else 1) for k, a, b in plain}
    return {k: int(v) if v == int(v) else v for k, v in out.items()}


def shorter(d):
    """Legs halfway to those of the small dog, with their travel: only shorter ones would hit the body. {name: value}, or None if they are that short"""
    sizes = getattr(d, "SIZES", None)
    if not isinstance(sizes, dict):
        return None
    small, mine = min(sizes.values()), (d.L1, d.L2, d.TILT, d.SWING, d.FOLD, d.STRETCH)
    return {k: round((a + b) / 2) for k, a, b in zip(SIZE, mine, small) if a != b} if d.L1 > small[0] + 5 else None


def in_words(numbers_):
    return ", ".join(f"{k} = {v}" for k, v in numbers_.items())


def nearest(old, new, say, stands=None):
    """What of the change still passes: three quarters, half and a quarter of the way, side by side; then all but one of the numbers, and a tenth.
    stands: (servo, power): these servos also have to hold it. -> {name: value}, None if we found nothing, or {} if the dog itself does not pass, without any change"""
    if not halfway(old, new):
        return None
    was = halfway(old, new, 0)
    say("looks how much of this change fits")
    all_ = halfway(old, new, 1)
    steps = [halfway(old, new, f) for f in (.75, .5, .25)] + [{**all_, k: was[k]} for k in was if len(was) > 1][:2] + [halfway(old, new, .1)]

    def fits_(s):                                               # numbers in the call count over those in the file
        words = [f"{k}={v}" for k, v in s.items()]
        with tempfile.TemporaryDirectory() as t:
            return (stands or check(words)[0]) and not call(["dog.py", "make", f"out:{t}", *words])[0] and not (stands and hopeless(Path(t, "robot.xml"), *stands))
    with ThreadPoolExecutor(3) as pool:
        first = pool.submit(fits_, was)                         # the dog as it was: if that does not pass, the change is not to blame, and smaller ones are no help
        found = list(pool.map(fits_, steps[:2]))
        if not first.result():
            return {}
        for few, ok in ((steps[:2], found), (steps[2:5], None), (steps[5:], None)):
            hit = next((s for s, good in zip(few, ok or pool.map(fits_, few)) if good), None)
            if hit:
                return hit


def put(folder, home, names):
    for n in names:
        if not (folder / n).exists():
            continue
        if (folder / n).is_dir():
            sliced = (home / n / "sliced.json").read_bytes() if (home / n / "sliced.json").is_file() else None
            shutil.rmtree(home / n, ignore_errors=True)
            shutil.copytree(folder / n, home / n)
            if sliced:
                (home / n / "sliced.json").write_bytes(sliced)
        else:
            shutil.copy2(folder / n, home / n)


def keep_the_good_one(home, before, run, good):
    """The files of the last good dog into before/: whole, or not at all."""
    new = run / "before"
    new.mkdir()
    for n in [*MADE, *(f.name for f in home.glob("robot-*.json"))]:
        if (home / n).is_dir():
            shutil.copytree(home / n, new / n, ignore=shutil.ignore_patterns("sliced.json"))
        elif (home / n).is_file():
            shutil.copy2(home / n, new / n)
    for n, t in zip(("dog.py", "own.py"), good):
        if t is not None:
            (new / n).write_text(t, encoding="utf-8")
    if (home / STATE / "state.json").is_file():
        shutil.copy2(home / STATE / "state.json", new / "state.json")
    new.rename(before)


def note(home, key, whole, own=True):
    """What lies in this folder: made from which dog.py and own.py, and is everything of it made and well. Written before the first file is replaced, too. own: it is not the dog that was delivered, so its program is not the one of the page."""
    (home / STATE).mkdir(exist_ok=True)
    f = home / STATE / "state.new"
    f.write_text(json.dumps(dict(key=key, whole=whole, own=own)), encoding="utf-8")
    f.replace(home / STATE / "state.json")


def remember(home, text, mine):
    """These numbers belong to a good dog now. The ones before them stay for a picture of both."""
    state = home / STATE
    (state / "was").mkdir(exist_ok=True)
    for n, t in (("dog.py", text), ("own.py", mine)):
        if (state / n).is_file() and any((state / k).is_file() and (state / k).read_text(encoding="utf-8") != q for k, q in (("dog.py", text), ("own.py", mine))):
            shutil.copy2(state / n, state / "was" / n)
    for n, t in (("dog.py", text), ("own.py", mine)):
        (state / n).write_text(t, encoding="utf-8")


def hopeless(xml, servo, power):
    """What is wrong if these servos cannot even hold it up, whatever the walk: known in two seconds. -> None, or (why, [what would help])"""
    with tempfile.TemporaryDirectory() as t:
        code, lines, _ = call([os.environ["ITWALKS"], "check", xml, "--servo", servo, "--power", power, "-o", Path(t, "a.png")])
    why = next((x.split("would not even search: ", 1)[1] for x in lines if "would not even search: " in x), None)
    return why and (why, [x[3:] for x in lines[next((i for i, x in enumerate(lines) if x.startswith(("The nearest", "Nothing that", "What would"))), len(lines)) + 1:] if x.startswith(" - ")])


def gone(was, now):
    """What of its steering is lost, in words"""
    return " and ".join(f"{WAYS[k][2]}s with {show(k, now.get(k))}, before {show(k, was.get(k))}" if (now.get(k) or 0) >= WAYS[k][3] else f"cannot {WAYS[k][2]} any more" for k in lost(was, now)).replace("go backwardss", "goes backwards").replace("step sidewayss", "steps sideways")


def learn(new, home, power, servo, cores, tell, was):
    """The walk for the new body, from the old one: softened, then examined as it is. If that is no walk, or it has lost its turns, a real search from it, softened too; the better of the two stays.
    was: what the last good dog could do. -> what the exam says, and the walk that it is"""
    itwalks, start, tried = os.environ["ITWALKS"], new / "start.json", []

    no = hopeless(new / "robot.xml", servo, power)
    if no:
        return dict(verdict="DOES NOT WALK", problems=[no[0]], nearest=no[1], worlds=(0, 100), speed=0.0, hot=None, hopeless=True), new / "soft.json"
    speed = [was["speed"]] if was.get("speed", 0) > .05 else []                                    # as fast as before, and not faster: speed costs heat
    bare = new / f"dog-{servo}.xml"                                      # the load on its back weighs something, and the page and the phone need not draw it
    bare.write_text(re.sub(r'<geom type="box"[^>]*rgba="\.5 \.52 \.55 1"[^>]*/>', "", (new / "robot.xml").read_text(encoding="utf-8")), encoding="utf-8")

    def exam(gait, out, *more):
        code, lines, s = call([itwalks, "walk", bare, "--servo", servo, "--power", power, "--board", "pca9685", "--phone", "--no-video", "--threads", cores, "--start", gait, *more, "-o", out])
        if not (out / "result.json").is_file():
            raise SystemExit("the walk stopped: " + " ".join(lines[-3:]))
        return walked(out.parent, out.name), s
    for soft, word in ((new / "soft.json", "the old walk made softer for the new body"), (new / "soft2.json", "that walk made softer")):
        code, lines, s = call(["gentle.py", start, soft, *speed], cores, ROBOT=new)
        if code:
            tell(f"softening did not work, the walk stays as it is: {lines[-1] if lines else 'no reason given'}")
            shutil.copy2(start, soft)
        else:
            tell(f"{word}: {s:.0f} s. {next((x for x in lines if x.startswith(('after', 'soft'))), '')}")
        w, s = exam(soft, new / f"walk-{soft.stem}", "--walks", 0)
        tell(f"exam: {s:.0f} s. {w['verdict']}, {w['worlds'][0]} of {w['worlds'][1]} hard worlds, {w['speed']:.2f} m/s, " + ", ".join(f"{name} {show(k, w.get(k))}" for k, (name, *_) in WAYS.items()))
        tried.append((w, soft))
        warm = w["verdict"] == "WALKS, WITH PROBLEMS" and was.get("verdict") == "WALKS"               # too heavy or too long for its servos: no walk mends that, and nobody keeps this body
        if tried[1:] or w["verdict"] != "DOES NOT WALK" and (warm or not lost(was, w)):
            break
        tell(("that is no walk for this body" if w["verdict"] == "DOES NOT WALK" else f"it {gone(was, w)}") + ", so it looks for another walk: some minutes")
        w, s = exam(start, new / "walk-found")
        tell(f"search: {s:.0f} s. {w['verdict']}, " + ", ".join(f"{name} {show(k, w.get(k))}" for k, (name, *_) in WAYS.items()))
        if w["verdict"] == "DOES NOT WALK":
            break
        start = shutil.copy2(new / "walk-found/gait.json", new / "found.json")
    rank = lambda x: (("DOES NOT WALK", "WALKS, WITH PROBLEMS", "WALKS").index(x["verdict"]) if x["verdict"] in ("DOES NOT WALK", "WALKS, WITH PROBLEMS", "WALKS") else 1, -len(lost(was, x)), (x.get("turns") or 0))
    w, soft = max(tried, key=lambda q: rank(q[0]))
    (new / f"walk-{soft.stem}").rename(new / "walk")
    return w, soft


def side_by_side(old, out):
    """The dog in the folder `old`, on the left, and the dog now, both seen from their left side, as large as each other, on one floor. -> the picture"""
    import bench
    import numpy as np
    import studio
    both, edge = [], None
    for d in (load(old), load(HERE)):
        s = bench.scene(d.robot(wires=True), bench.frames(d))
        lo, hi = (f([f(V, 0) for V, *_ in s], 0) for f in (np.min, np.max))
        x = 0 if edge is None else edge - 60 - hi[0]            # what lies further back is further right in this view
        both += [(V + [x, 0, -lo[2]], T, *more) for V, T, *more in s]
        edge = lo[0] + x
    png = studio.photo(Path(out).with_suffix(".png"), both, size=(1500, 640), turn=90, tilt=4)
    try:
        from PIL import Image, ImageDraw, ImageFont
        img = Image.open(png).convert("RGB")
        for k, word in enumerate(("before", "now")):
            ImageDraw.Draw(img).text(((.27, .75)[k] * img.width, 38), word, fill="#2b2f34", font=ImageFont.load_default(38), anchor="mm")
        img.save(png)
    except (ImportError, OSError, TypeError):                   # no Pillow, or a very old one: a picture without the two words
        pass
    return bench.smaller(png)


def pictures(home, old, new):
    """The new face of the dog, and the dog before beside it. They take a while, so they are made while other things go on."""
    code, *_ = call(["dog.py", "look", "hero", f"out:{new}"])
    c2, *_ = call(["change.py", "compare", old, new / "pictures/before_after.png"]) if (old / "dog.py").is_file() else (1,)
    return [f for f in ("hero.webp", "hero.png", "before_after.webp", "before_after.png") if (new / "pictures" / f).is_file()]


def broken(e):
    """The one line for a mistake in dog.py or own.py"""
    at = [f for f in __import__("traceback").extract_tb(e.__traceback__) if Path(f.filename).parent == HERE and Path(f.filename).name != "change.py"]
    file, line, says = (e.filename, e.lineno, e.msg) if isinstance(e, SyntaxError) else (at[-1].filename, at[-1].lineno, e) if at else ("", 0, e)
    return "The drawing stops. " + (f"{Path(file).name}, line {line}: " if file else "") + (f"{type(e).__name__}: " if not isinstance(e, SystemExit) else "") + f"{says}"


def main(quick=False, cores=None, slice_=False, force=False):
    cores, tell = cores or os.cpu_count() or 4, Teller()
    if not slice_:
        os.environ["ITWALKS_SLICER"] = "none"
    try:
        with contextlib.redirect_stderr(io.StringIO()):
            d = load(HERE)
    except (Exception, SystemExit) as e:                        # somebody just wrote in these files
        print(broken(e) + "\nNothing was replaced.")
        return 1
    with alone(d.HOME) as run:
        return change(d, run, quick, cores, force, tell)


def change(d, new, quick, cores, force, tell):
    """new: an empty folder for what is being made"""
    text, mine = ((HERE / n).read_text(encoding="utf-8") for n in ("dog.py", "own.py"))
    home, state, before = d.HOME, d.HOME / STATE, d.HOME / BEFORE
    good = [(state / n).read_text(encoding="utf-8") if (state / n).is_file() else None for n in ("dog.py", "own.py")]
    key = hashlib.sha1((text + mine).encode()).hexdigest()[:12]
    try:
        done = json.loads((state / "state.json").read_text())
    except (OSError, ValueError):
        done = {"whole": not before.is_dir()}                   # a finished dog, as it was handed over
    apart = differs(good[0], text) if good[0] else []
    changed = [f"{k}: {a} -> {b}" if a is not None else f"{k}: {b}" for k, a, b in apart]
    if good[1] is not None and mine != good[1]:
        a, b = (next((ast.literal_eval(x.value) for x in ast.parse(t).body if isinstance(x, ast.Assign) and getattr(x.targets[0], "id", "") == "MINE"), []) for t in (good[1], mine))
        changed.append(f"own parts: {', '.join(b) or 'none'}" if a != b else "own.py: another drawing")
    if good[0] and good[0] != text and not apart:
        changed.append("dog.py: another drawing")

    def same():
        """Somebody may write in these files while we work with them. Then nothing here fits together."""
        if any((HERE / n).read_text(encoding="utf-8") != t for n, t in (("dog.py", text), ("own.py", mine))):
            raise SystemExit("dog.py or own.py was changed while this ran, so its files do not belong together. Run it once more.")
    if not force and good[0] and not changed:
        if before.is_dir() and (before / "print").is_dir():     # back to the numbers of the last good dog: its files are all there
            for f in home.glob("robot-*.json"):
                f.unlink()
            put(before, home, [*MADE, *(f.name for f in before.glob("robot-*.json"))])
            (home / "pictures/before_after.webp").unlink(missing_ok=True)
            end = "These are the numbers of the last good dog, so its files are back, print files, walk and program. Nothing had to be made again."
            write_changes(home, ["back to the last good dog"], (), "", end)
            try:
                own = json.loads((before / "state.json").read_text()).get("own", True)
            except (OSError, ValueError):
                own = False                                     # the dog that was delivered
            write_front(home, d.SERVO, ["back to the last good dog"], own)
            shutil.rmtree(before)
            note(home, key, True, own)
            print(end)
            return 0
        if done.get("whole"):
            print("Nothing has changed in dog.py and own.py since these files were made. --again makes them new all the same.")
            return 0
    for a, b in (("print", "print"), ("program", "arduino")):   # the download has these two beside this folder
        if not (home / b).is_dir() and (home.parent / a).is_dir() and (home.parent / "Start here.html").is_file():
            shutil.copytree(home.parent / a, home / b)
    print("Changed: " + ("; ".join(changed) if changed else "no number. All files are made new" if good[0] else "not known, these files carry no older state"), flush=True)
    changed = changed or ["no number, all files made new"]
    bed = [k for k, *_ in apart] == ["BED"] and len(changed) == 1 and done.get("whole") and not force      # another printer: the dog stays as it is
    if not (quick or bed) and not tool():
        raise SystemExit("change.py needs itwalks for the walk. In this folder: uvx --with 'manifold3d==4.0.0' --from git+https://github.com/abdumutalipabay0/itwalks itwalks dog .")

    # the check, and beside it all files into a folder of their own
    (new / "pictures").mkdir(parents=True)
    for f in (home / "pictures").glob("step*"):                 # the guide looks which pictures there are
        shutil.copy2(f, new / "pictures" / f.name)
    pool, jobs = ThreadPoolExecutor(8), []

    def go(*what):
        jobs.append(pool.submit(*what))
        return jobs[-1]

    own = not bed or done.get("own", False)

    def front():
        top = write_front(home, d.SERVO, changed, own)
        if top:
            tell("also new: " + top)
    try:
        looks, files = go(check) if not bed else None, go(call, ["dog.py", "make", f"out:{new}"])
        old, mine_ = go(old_facts, state, home), go(call, ["change.py", "facts", HERE])
        code, said, s = files.result()
        if not (quick or bed) and not code:                     # the walk need not wait for the check
            import loads
            power, servo = loads.POWER, d.SERVO
            shutil.copy2(home / "walk/gait.json", new / "start.json")
            walk = go(lambda: learn(new, home, power, servo, cores, tell, walked((before if before.is_dir() else home))))
            cases = go(measure, new, cores, tell)
        ok, lines = looks.result() if looks else (True, [])
        if not ok or code:
            stop(jobs)
            tell("check: it does not pass yet. Nothing was replaced")
            for what, helps in plainly([x for x in lines if not ok] + (said[-1:] if code else []), d)[:FEW]:
                print(f"  - {what}.\n    What helps: {helps}")
            fits = nearest(good[0], text, tell) if good[0] else None
            print("NOT GOOD YET. " + (f"The nearest that passes the check: {in_words(fits)}." if fits else "Not your change is to blame: the dog as it was, without it, does not pass its check either. Take a new one: itwalks.py dog --servo, or mend the drawing first." if fits == {} else "Change one number, then run it again."))
            return 1
        if looks:
            tell("check: nothing meets, it can be put together and printed")
        same()
        now, was = json.loads(mine_.result()[1][-1]), old.result()
        too_large = [x.strip() for x in said if "does not fit" in x]
        if not bed and not before.is_dir():                     # after a run that did not end well the last good dog lies there already
            keep_the_good_one(home, before, new, good)
        if not bed:
            note(home, key, False)
        prints = again((before if not bed else home) / "print", new / "print")
        prints += [k for k, v in now["parts"].items() if v["on"] and k not in prints and not was.get("parts", {}).get(k, v)["on"]]       # it lay there as an extra, now it is on the dog
        put(new, home, SHAPE)
        if home == HERE and not (HERE / "mg996r").is_dir():     # a project of its own: the other dog is a download
            for n in ("parts.md", "build.md"):
                t = (home / n).read_text(encoding="utf-8")
                (home / n).write_text(t.replace("](mg996r/)", f"]({SITE}MG996R.zip)").replace("](../README.md)", f"]({SITE}DS3235.zip)"), encoding="utf-8")
        if own:
            (home / "build.md").write_text(own_file((home / "build.md").read_text(encoding="utf-8"), f"robot-dog-{d.SERVO}.json"), encoding="utf-8")
        (home / "pictures").mkdir(exist_ok=True)
        for n in ("wiring.svg", "power_board.svg"):
            if (new / "pictures" / n).is_file():
                shutil.copy2(new / "pictures" / n, home / "pictures" / n)
        tell(f"files: {home / 'print'} with {len(list((home / 'print').glob('*.stl')))} parts and {len(list((home / 'print/plates').glob('*.3mf')))} full beds; robot.xml, robot.urdf, parts.md, build.md")
        for x in too_large:
            print("       " + x)
        again_ = print_again(prints, now["parts"], any(k in SIZE[:2] for k, *_ in apart))

        def finish(whole, end, well):
            same()
            now["weak"], was["weak"] = weakest(home) if whole else None, weakest(before)
            rows = compare(was, now)
            load = f"Examined with {d.PAYLOAD:g} g more on the deck.\n\n" if whole and d.PAYLOAD else ""
            print(f"\n{table(rows)}\n\n{load}{again_}\n")
            write_changes(home, changed, rows, load + again_, end)
            write_readme(home, now, d.SERVO, changed, whole and well)
            note(home, key, whole and well)
            if well and whole:
                remember(home, text, mine)
                front()
                shutil.rmtree(before)
            print(end)
        if bed:
            end = "Only the printer is another one: walk, program and strength stay as they are." + (f" {', '.join(x.split(',')[0] for x in too_large)}: too large for it. Have {'them' if too_large[1:] else 'it'} printed on a bed of 210 mm, after the first leg moves; everything else is on the new beds." if too_large else " Every part fits on its bed.")
            write_changes(home, changed, (), again_, end)
            remember(home, text, mine)
            note(home, key, True, own)
            front()
            print(end)
            return 0
        if quick:
            finish(False, f"The shape fits. Walk, program and strength are still those of the old dog, which waits in {BEFORE}/: run it without --quick before you print.", True)
            return 0

        found, soft = walk.result()
        now.update(found)
        if now["verdict"] == "DOES NOT WALK":                   # then nobody prints it, and its strength is no question
            stop(jobs)
            fits = nearest(good[0], text, tell, (servo, power)) if found.get("hopeless") and good[0] else None
            if fits:
                now["nearest"] = [in_words(fits) + ": with these it stands, by the sum of its weight"] + now["nearest"]
            finish(True, *verdict(d, now, [], "", before, was, good[0] and halfway(good[0], text)))
            return 1
        meets, faces = go(call, ["motion.py", f"walk:{new / 'walk'}"]), go(pictures, home, before, new)
        code, lines, s = call(["program.py", new / "walk"])
        if code:
            raise SystemExit("the program for the board was not written: " + " ".join(lines[-1:]))
        ready = next((new / "walk").glob("robot-*.json"), None)
        for f in home.glob("robot-*.json") if ready else ():
            f.unlink()
        tell(f"program: {home / 'arduino'}" + (f", and {Path(shutil.copy2(ready, home / ready.name)).name} for https://abdumutalipabay0.github.io/itwalks/flash.html" if ready else ""))
        cases = cases.result()
        if soft.name != "soft.json":                            # it is another walk now; a fall is still a fall
            cases = by_reserve([c for c in cases if c["load"] != "walk"] + measure(new, cores, tell, soft))
        write_strength(home, new / "loads_walk.json", cases)
        weak = [c for c in cases if min(c["along"], c["across"]) < LEAST[c["load"]]]
        tell(f"strength: {len(cases)} cases, " + (f"{len(weak)} too weak" if weak else "every part holds"))
        code, lines, s = meets.result()
        hits = " ".join(lines[-2:]) if code == 3 else ""
        tell("in motion: " + ("parts meet while it walks" if hits else f"not looked at, motion.py stopped: {' '.join(lines[-1:])}" if code else "nothing meets while it walks, turns and gets up"))
        for f in faces.result():
            shutil.copy2(new / "pictures" / f, home / "pictures" / f)
        if faces.result():
            tell(f"pictures: {home / 'pictures'}: " + ", ".join(faces.result()))
        end, well = verdict(d, now, weak, hits, before, was, good[0] and halfway(good[0], text), stopped=lines[-1:] if code not in (0, 3) else ())
        finish(True, end, well)
        return 0 if well else 1
    except BaseException:
        stop(jobs)
        raise
    finally:
        pool.shutdown(wait=True)


def old_facts(state, home):
    """The dog before: from its own drawing, if we have it, and from the exam that lies there."""
    out = {}
    if (state / "dog.py").is_file():
        code, lines, _ = call(["change.py", "facts", state])
        out = json.loads(lines[-1]) if not code and lines else {}
    return {**out, **walked(home / BEFORE if (home / BEFORE).is_dir() else home)}


def measure(new, cores, tell, soft=None):
    """The loads of falls, which need no walk, and the strength of every part for them; as soon as the new walk is found, its loads too. soft: only the strength in this walk."""
    def loads_of(gait, to):
        code, lines, s = call(["loads.py", gait], ROBOT=new)
        if code:
            raise SystemExit("the loads were not measured: " + " ".join(lines[-1:]))
        shutil.move(new / "loads.json", to)
        return json.loads(to.read_text())["parts"], lines, s
    gait, known = soft or new / "soft.json", []

    def walk():
        if not known and gait.is_file():
            time.sleep(.2)                                      # it has only just been written
            parts, lines, s = loads_of(gait, new / "loads_walk.json")
            tell(f"loads: {lines[0] if lines else ''}")
            known.append(parts)
        return known[0] if known else None
    falls = walk() if soft else loads_of(new / "start.json", new / "falls.json")[0]
    (new / "found").mkdir(exist_ok=True)
    return strong(max(cores - 1, 1), falls, walk, only=("walk",) if soft else tuple(LEAST), found=new / "found", say=lambda n, of: tell(f"strength: {n} of {of} cases") if n % 5 == 0 and n < of else None)


def verdict(d, now, weak, hits, before, was=None, half=None, stopped=()):
    """-> the last line: all is well, or what does not hold and the nearest change that helps; is it well. half: numbers in the middle between the old and the new ones"""
    keep = f" The last good dog lies in {before.name}/; with its numbers set again, its files come back in a second."
    legs = shorter(d)
    less = f"{in_words(half)}, half of this change" if half else f"{in_words(legs)}, shorter legs that pass the check, or less weight" if legs else "less weight"
    if now["verdict"] == "DOES NOT WALK":
        near = now["nearest"][0] if now["nearest"] else None
        near = near.get("says") if isinstance(near, dict) else near
        return f"IT DOES NOT WALK: {' '.join(now['problems'][:1]) or 'it falls in too many worlds.'} " + (f"The nearest that helps: {near.rstrip('.')}." if near else f"To try next: {less}.") + keep, False
    if weak:
        c = weak[0]
        lack = LEAST[c["load"]] / min(c["along"], c["across"])
        walls = d.PRINT[next(k for k in d.PRINT if k.split("_")[0] == c["part"])][3]
        part = {"shin": f"L2 = {d.L2 / lack:.0f}", "thigh": f"L1 = {d.L1 / lack:.0f}"}.get(c["part"])
        return f"TOO WEAK: the {c['part']}, {c['case']}, {WORDS[c['load']]}: factor {min(c['along'], c['across']):.1f}, and {LEAST[c['load']]:g} is the least. The nearest that helps: {walls + max(round(walls * (lack - 1)), 1)} walls for it in PRINT" + (f", or {part}" if part else "") + "." + keep, False
    if hits:
        return f"PARTS MEET WHILE IT WALKS: {hits} The nearest that helps: X larger by 5, so that front and rear legs stand further apart." + keep, False
    if stopped:
        return f"NOT WHOLE: everything is new, but whether parts meet in motion is not known, because motion.py stopped: {' '.join(stopped)}. Try it once more with --again." + keep, False
    cannot = [WAYS[k][2] for k in WAYS if (now.get(k) or 0) < WAYS[k][3]]
    less_ = gone(was or {}, now)
    if now["verdict"] != "WALKS":
        problem = re.sub(r" ?Run `motors`, shorten the legs, or cut weight\.| ?Stronger servos,? (shorter legs,? )?or less weight\.", "", " ".join(now["problems"][:1])).rstrip(".")
        alike = lambda x: re.sub(r"[\d.%]+|[FR][LR]_\w+", "", " ".join(x.get("problems", [])[:1]))
        if alike(now) == alike(was or {}) and not less_:        # the change is not to blame
            return f"IT WALKS, WITH THE SAME PROBLEM AS BEFORE THIS CHANGE: {problem}. All files are new. Print one leg first.", True
        return f"IT WALKS, WITH A PROBLEM: {problem}. All files are new" + (f"; also, it {less_}" if less_ else "") + f". To try next: {less}. Print one leg first.", True
    if less_ or "turn" in cannot:
        return f"IT WALKS AND HOLDS, BUT it {less_ or 'cannot turn'}. All files are new. To try next: {less}. Print one leg first.", True
    return "ALL IS WELL: it walks and holds, tested in simulation. Print and build one leg first.", True


if __name__ == "__main__":
    a = sys.argv[1:]
    for q in (HERE, HERE.parent / "skills/itwalks/scripts"):
        if str(q) not in sys.path:
            sys.path.insert(0, str(q))
    words = [w for w in a if "=" in w]
    cores = int(a[a.index("--threads") + 1]) if "--threads" in a[:-1] else None
    signal.signal(signal.SIGTERM, end)
    signal.signal(signal.SIGINT, end)
    if a[:1] == ["compare"]:
        old = Path(a[1]) if a[1:] else next((f for f in (HERE / BEFORE, HERE / STATE / "was", HERE / STATE) if (f / "dog.py").is_file()), None)
        print(side_by_side(old.resolve(), a[2] if a[2:] else HERE / "pictures/before_after.png") if old else "There is no dog before this one")
    elif a[:1] == ["facts"]:
        os.environ["ITWALKS_SLICER"] = "none"
        print(json.dumps(facts(load(Path(a[1]).resolve()))))
    elif a[:1] == ["check"]:
        sys.exit(not half_check(load(HERE, *words), a[1]))
    elif a[:1] == ["strength"]:
        home = load(HERE, *words).HOME
        parts = json.loads((home / "loads.json").read_text())["parts"]
        cases = strong(cores or os.cpu_count() or 4, parts, lambda: parts, words, lambda n, of: print(f"\r{n} of {of}", end="", flush=True))
        write_strength(home, home / "loads.json", cases)
        for c in cases:
            print(f"\n{c['load']:5s} {c['part']:9s} {c['case']:36s} along {c['along']:5.1f}, across {c['across']:5.1f}; {LEAST[c['load']]:g} is enough", end="")
        print()
    elif set(a) - {"--quick", "--slice", "--again", "--threads"} - {str(cores)}:
        sys.exit(__doc__)
    else:
        try:
            sys.exit(main("--quick" in a, cores, "--slice" in a, "--again" in a))
        except KeyboardInterrupt:
            home = HERE / "mg996r" if (HERE / "mg996r" / BEFORE).is_dir() else HERE
            print("\nStopped, and everything that it had started has ended. " + (f"Some files are new already, the last good dog lies whole in {BEFORE}/. The same command begins again; with the old numbers it brings the old files back." if (home / BEFORE).is_dir() else "Nothing was replaced."), flush=True)
            os._exit(130)
