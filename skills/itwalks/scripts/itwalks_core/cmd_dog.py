"""The command `dog`: the finished robot dog in a folder, and everything new after somebody changed it. The dog itself is drawn in the folder dog/ of the repository; here it is copied or fetched, its numbers are set,
and change.py, which lies in every such folder, is started. This is the only part that opens a network connection: it fetches the finished dog from the page of itwalks, if this is not a clone."""
from __future__ import annotations

import ast
import contextlib
import hashlib
import http.client
import importlib.metadata
import importlib.util
import io
import json
import os
import re
import shlex
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
import zlib
from pathlib import Path

from .basics import Problem, harmless
from .files import HERE, alone
from .servo_table import SERVOS
from .servos import find_servo, plain

SITE = os.environ.get("ITWALKS_DOGS") or "https://abdumutalipabay0.github.io/itwalks/dog/"              # the variable is for tests, and for a copy of the page
FLASH = "https://abdumutalipabay0.github.io/itwalks/flash.html"
DOGS = {"DS3235": "DS3235", "DS3225": "DS3225", "DS3230": "DS3225", "DS3218": "DS3218", "MG996R": "MG996R", "MG995": "MG996R"}      # the servo that somebody has: what dog.py calls it
SMALL_DOG = "MG996R"
BETTER = {"DS3218": "L1=90 L2=95 TILT=28 SWING=34 STRETCH=44"}      # the weakest of the large ones. On the legs as drawn its knees get too warm just standing, and it does not turn; on these it WALKS (tried on 27 December 2026)
MOST_BYTES = 200_000_000
# what `--set` and the tool change_dog may change: from, to, what it is. The check of the dog decides whether it fits; these only keep out what is no dog any more
NUMBERS = {"SERVO": (None, None, "the servo of all twelve joints: DS3235, DS3225, DS3218 or MG996R"),
           "L1": (75, 140, "thigh, from axis to axis, mm"), "L2": (70, 145, "shin, from the knee to the middle of the foot, mm"), "TILT": (0, 45, "degrees that the thigh leans back while the dog stands"),
           "SWING": (15, 50, "travel of the thigh to both sides, degrees"), "FOLD": (40, 100, "how far the knee folds, degrees"), "STRETCH": (15, 70, "how far the knee stretches, degrees"), "ROLL": (5, 20, "travel of the leg out and in, degrees"),
           "X": (115, 160, "half the distance between front and rear legs, mm"), "Y0": (32, 50, "half the distance between the left and right roll axes, mm"), "FOOT": (8, 16, "radius of the foot, mm"),
           "BATTERY": (None, None, "length, width, height in mm and grams, as 107,34,25,181. Up to 150 x 34.5 x 26 goes in"), "BATTERY_X": (-40, 40, "where the middle of the battery sits, mm"),
           "PAYLOAD": (0, 1500, "grams on the deck that the simulation carries"), "BED": (120, 500, "side of your printer's bed, mm: print/plates is made for it"), "HORN_HEIGHT": (38, 56, "face of the metal horn above the bottom of the servo, mm, as you measured it with TEST_FIRST_servo"),
           "DARK": (None, None, "color of body and thighs, as #50565e"), "BLACK": (None, None, "color of forks, shins and window"), "ACCENT": (None, None, "color of the rings on the hips"),
           "MINE": (None, None, "your own parts from own.py, as raspberry_pi,window_camera; none takes them off")}
SIZE_AT = {n: i for i, n in enumerate(("L1", "L2", "TILT", "SWING", "FOLD", "STRETCH"))}
HORN_AT = 9                                 # place in a line of CASES


# ------------------------------------------------------------------ a new one

def named(text):
    """Every servo of our table that this text names, the longest name first: "MG90S and MG996R" names two, "12 x DS3218MG" one."""
    left, out = re.sub(r"[^a-z0-9]+", " ", str(text).lower()), []
    for name in sorted(SERVOS, key=len, reverse=True):
        words = " *".join(map(re.escape, re.findall(r"[a-z]+|[0-9]+", name.lower())))
        left, n = re.subn(rf"(?<![a-z0-9]){words}(?![0-9])", " ", left)
        out += [name] * bool(n)
    return out


def understood(text, have, name):
    """What to say when the servo was not called by a name that we know, or None"""
    if have == "DS3230":
        return "The DS3230 is listed with the size of the DS3225 and is counted as one. Compare its case with the drawing before you print: length, width, height, and the four holes in its ears."
    if any(plain(x) in plain(text) for x in (have, *SERVOS.get(have, {}).get("also", ()))):
        return None
    return f"{harmless(text, 30)!r} is not in our table, so it was taken for the {have}. Compare its case with the {name} before you print: length, width, height, and the four holes in its ears."


def which_dog(text):
    """-> (what they have, what dog.py calls it), or a Problem that says what fits"""
    if re.search(r"rds *-?3\d{3}", str(text).lower()):
        raise Problem("the servos called RDS32.. have a second axle on their bottom and do not go into the thigh of the dog. The DS3225, DS3218 and DS3235, without the R, fit.")
    several = named(text)
    if len({DOGS.get(n, n) for n in several}) > 1:
        raise Problem(f"{harmless(text, 40)!r} names {len(several)} servos: {' and '.join(several)}. All twelve joints take the same one: which is it?")
    hits = [h["name"] for h in find_servo(text) if h["why"] in ("name", "like")]
    name = several[0] if several else next((n for n in sorted(DOGS, key=len, reverse=True) if plain(n) in plain(text)), hits[0] if hits and (hits[0] in DOGS and len({DOGS.get(h) for h in hits}) == 1 or len(hits) == 1 or plain(hits[0]) in plain(text)) else None)
    if name in DOGS:
        return name, DOGS[name]
    fits = "The dog is ready for the MG996R (and MG995), and larger for the DS3235, DS3225 and DS3218."
    s = SERVOS.get(name) or {}
    if s and s["mass"] < .03:
        raise Problem(f"{fits} The {name} is far too weak for its 2.6 kg. For such small servos draw a small dog: `itwalks.py check dog8 --servo {name}` shows one.")
    raise Problem(f"{fits} Another servo of that size needs a line in CASES at the top of dog.py, with the measures of its case, and one in SIZES: make the dog with --servo DS3235 or MG996R, whichever is nearer in strength, write the line, "
                  f"then `itwalks.py dog FOLDER` says whether it fits, holds and walks." + ("" if s else f" {harmless(text, 30)!r} is not in our table of {len(SERVOS)} servos."))


def clone():
    """The folder dog/ of the repository, if this is a clone."""
    f = HERE.parents[2] / "dog/project.py" if len(HERE.parents) > 2 else None
    return f if f and f.is_file() else None


def fetch(url):
    """The bytes behind an address of our page."""
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "itwalks"}), timeout=60) as r:
        raw, whole = r.read(MOST_BYTES + 1), r.headers.get("Content-Length")
    if len(raw) > MOST_BYTES:
        raise Problem(f"{url} is larger than it can be. Nothing was written.")
    if whole and whole.isdigit() and len(raw) < int(whole):
        raise ConnectionError(f"the connection broke off after {len(raw) / 1e6:.1f} of {int(whole) / 1e6:.1f} MB. Try it once more")
    return raw


def checksum(zipped):
    """What the download must be, byte for byte. It is written into references/ together with the ZIP, so it comes with the skill and not from the page."""
    f = HERE.parent / "references" / "dog-downloads.json"
    if not f.is_file():
        raise alone("no references/dog-downloads.json, which holds the checksum of the dog")
    return json.loads(f.read_text(encoding="utf-8"))[zipped]


def unpack(raw, to):
    """A ZIP with one folder in it, into `to`. Every name is looked at first: nothing may lie outside, no links, not too much."""
    try:
        z = zipfile.ZipFile(io.BytesIO(raw))
        files = [i for i in z.infolist() if not i.is_dir()]
    except zipfile.BadZipFile:
        raise Problem("what came from the page is no ZIP. Nothing was written.")
    tops = {i.filename.split("/")[0] for i in files}
    for i in files:
        parts = i.filename.split("/")
        if len(parts) < 2 or len(tops) != 1 or any(p in ("", ".", "..") or re.search(r'[\\:\0]', p) for p in parts) or stat.S_ISLNK(i.external_attr >> 16):
            raise Problem(f"the ZIP holds a file that would lie outside of its folder: {harmless(i.filename, 80)!r}. Nothing was written.")
    if sum(i.file_size for i in files) > 5 * MOST_BYTES:
        raise Problem("the ZIP is larger inside than it can be. Nothing was written.")
    for i in files:
        f = to.joinpath(*i.filename.split("/")[1:])
        try:
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(z.read(i))
        except (zipfile.BadZipFile, zlib.error, RuntimeError, EOFError, ValueError, OSError) as e:      # a wrong sum, a password, a way of packing that Python does not know, a name that is a folder too
            raise Problem(f"the download is damaged at {harmless(i.filename, 80)!r}: {harmless(getattr(e, 'strerror', None) or str(e).split('<')[0], 80)}. Nothing was written. Fetch it once more, or load the ZIP in a browser")


INNER = "for changes"            # the download has the page to start with, print/ and program/ on top, and the project in here


def flat(made):
    """The download as the project that it is made from: everything in one folder."""
    inner = made / INNER
    if not (inner / "dog.py").is_file():
        return
    for f in made.glob("Start here*.html"):                          # its pages are those of the download, and would grow old here
        f.unlink()
    for f in list(inner.iterdir()):
        if not (made / f.name).exists():
            shutil.move(str(f), str(made / f.name))
    shutil.rmtree(inner)
    if (made / "program").is_dir() and not (made / "arduino").exists():
        shutil.move(str(made / "program"), str(made / "arduino"))
    for f in made.glob("*.md"):
        t = f.read_text(encoding="utf-8")
        f.write_text(re.sub(r"\n\nThis folder is for changes\.[^\n]*", "", t).replace("../print/", "print/").replace("../program/", "arduino/"), encoding="utf-8")


def new_dog(text, out=None):
    """The finished project for these servos. -> its folder, what they have, what dog.py calls it, where it came from"""
    have, name = which_dog(text)
    to = Path(out or f"robot-dog-{name}")
    if to.exists() and (not to.is_dir() or any(to.iterdir())):
        ours = (to / "dog.py").is_file() and (to / "change.py").is_file()
        raise Problem(f"{to} is there already" + (f", with a dog in it. After a change: itwalks.py dog {to}. For another one name another folder with -o" if ours else ". itwalks writes only into a new folder: name one with -o"))
    source, zipped = clone(), "MG996R" if name == SMALL_DOG else "DS3235"
    try:
        to.parent.mkdir(parents=True, exist_ok=True)
        beside = tempfile.TemporaryDirectory(dir=to.parent.resolve(), prefix=".itwalks-")             # whole or not at all
    except OSError as e:
        raise Problem(f"cannot write in {to.parent.resolve()}: {e.strerror or e}. Name another folder with -o")
    with beside as t:
        made = Path(t, "dog")
        if source:
            p = subprocess.run([sys.executable, "-B", str(source), name, str(made)], stdin=subprocess.DEVNULL, capture_output=True, text=True)      # its own stdin: on Windows it would wait for ours, which the MCP server reads
            if p.returncode:
                raise Problem(f"the dog could not be copied: {p.stderr.strip().splitlines()[-1] if p.stderr.strip() else 'no reason given'}")
        else:
            sha = checksum(zipped)
            url = f"{SITE}{zipped}-{sha[:12]}.zip"          # its own address for each state of the dog, so that a skill of last month finds its own one
            try:
                raw = fetch(url)
            except urllib.error.HTTPError as e:
                raise Problem(f"the page answers {e.code} {e.reason} for {url}. Try it later, or take the dog from a clone: git clone https://github.com/abdumutalipabay0/itwalks, then the same command with the itwalks.py in there")
            except (http.client.HTTPException, OSError, ValueError) as e:                              # URLError is an OSError; no HTTP at all, or half of it
                why = f"what answers there is no web server ({type(e).__name__})" if isinstance(e, http.client.HTTPException) else getattr(e, "reason", e)
                raise Problem(f"the finished dog could not be fetched: {harmless(why, 160) or type(e).__name__}. It needs the network once. Or load {url} in a browser, unpack it, and go on with `itwalks.py dog FOLDER`.")
            if hashlib.sha256(raw).hexdigest() != sha:
                raise Problem(f"what came from {url} is not the dog that belongs to this version of itwalks: its checksum is another one. Nothing was written. Try it once more; if it stays so, take the dog from a clone: git clone https://github.com/abdumutalipabay0/itwalks, then the same command with the itwalks.py in there")
            made.mkdir()
            unpack(raw, made)
            flat(made)
            gone = [n for n in ("dog.py", "own.py", "change.py", "AGENTS.md", "print", "walk/gait.json") if not (made / n).exists()]
            if gone:
                raise Problem(f"{url} holds an older dog, without {', '.join(gone)}: it could not be changed here. Nothing was written. Take the dog from a clone: git clone https://github.com/abdumutalipabay0/itwalks, then the same command with the itwalks.py in there")
            if name not in ("DS3235", SMALL_DOG):
                write_numbers(made, {"SERVO": name})
        if to.is_dir():
            to.rmdir()
        shutil.move(str(made), str(to))
    return to, have, name, "this clone" if source else SITE


HANDED = (("print", "every part, lying the right way; in print/plates/ full beds in the order of the guide"), ("build.md", "the guide, with a picture for each step"), ("parts.md", "what to buy and to print"),
          ("robot-dog-*.json", f"for {FLASH}: the program goes onto the ESP32 from the browser"), ("walk/robot.html", "the dog in 3D, walking"), ("dog.py", "the drawing, with all numbers at its top"), ("own.py", "your own parts"), ("AGENTS.md", "how to change it, on one page"))


def examined(folder):
    """What the exam of its walk says, in one or two sentences: a problem too, and what the servos must lift."""
    try:
        r = json.loads((folder / "walk/result.json").read_text(encoding="utf-8"))
        lift = (r.get("must_lift") or [None])[0]
        return (f"{r['verdict']} in simulation: {r['speed']:.2f} m/s, {r['disturbed']['walked']} of {r['disturbed']['worlds']} hard worlds." + "".join(f" {p}" for p in r["problems"][:2])
                + (f" Its servos must lift at least {lift['grams'] / 1000:.1f} kg at {lift['arm']} cm on {lift['volts']:g} V: test one first." if lift else ""))
    except (OSError, ValueError, KeyError, TypeError):
        return "Tested in simulation."


def to_do(name):
    """For a servo that shares the case of the DS3235, and not its strength"""
    if name in BETTER:
        return f"The {name} is the weakest of the three: on the legs of the DS3235 its knees get too warm just standing, and the dog does not turn. On shorter ones it walks. Print no legs before the first command has run; guide, shopping list, walk and program are still those of the DS3235 too."
    return f"The print files fit the {name}. Guide, shopping list, walk and program are still those of the DS3235: the first command makes them new."


def typed_(path):
    """A path as one types it here: Windows knows no single quotes."""
    return subprocess.list2cmdline([str(path)]) if os.name == "nt" else shlex.quote(str(path))


def tell_new(to, have, name, note=None):
    other = "" if name == have or note else f" The {have} has the same case as the {name}, so the project says {name}."
    todo, typed = name not in ("DS3235", SMALL_DOG), typed_(to)
    lies = [(n, says) for n, says in HANDED if list(to.glob(n))]
    print(f"{to}: the finished robot dog for twelve {name}.{other}\n" + (f"{note}\n" if note else "") + (f"{examined(to)}\n" if not todo else "")
          + "\n".join(f"  {n:18}{says}" for n, says in lies))
    if todo:
        print(to_do(name))
    print(f"Next:\n"
          + (f"  itwalks.py dog {typed}{f' --set {BETTER[name]}' if name in BETTER else ' ' * 21}  everything for the {name}, some minutes\n" if todo else "")
          + f"  itwalks.py dog {typed} --set L1=.. L2=..    longer legs, another battery ...: check, files, walk, program, all new\n"
          f"  itwalks.py dog {typed} --look               a picture of it\n"
          f"Print and build one leg first.")


# ------------------------------------------------------------------ its numbers

def places(text):
    """{name: (value, where it stands in the text: from, to)} of what stands at the top of dog.py or own.py; SIZES and CASES as {(SIZES, DS3235): ([values], [places])}"""
    starts, at = [0], {}
    for line in text.encode().splitlines(keepends=True):
        starts.append(starts[-1] + len(line))
    span = lambda n: (starts[n.lineno - 1] + n.col_offset, starts[n.end_lineno - 1] + n.end_col_offset)
    for x in ast.parse(text).body:
        if not isinstance(x, ast.Assign) or len(x.targets) != 1:
            continue
        t, v = x.targets[0], x.value
        if isinstance(t, ast.Name) and isinstance(v, ast.Dict):
            for k, q in zip(v.keys, v.values):
                if isinstance(k, ast.Constant) and isinstance(q, ast.Tuple):
                    at[t.id, k.value] = [ast.unparse(e) for e in q.elts], [span(e) for e in q.elts]
            continue
        for n, q in zip(t.elts, v.elts) if isinstance(t, ast.Tuple) and isinstance(v, ast.Tuple) else [(t, v)]:
            try:
                if isinstance(n, ast.Name) and n.id not in at:
                    at[n.id] = ast.literal_eval(q), span(q)
            except ValueError:
                pass
    return at


def project_of(folder):
    folder = Path(folder)
    if (folder / INNER / "dog.py").is_file():                       # a download that somebody unpacked by hand
        return folder / INNER
    if not (folder / "dog.py").is_file():
        raise Problem(f"no dog in {folder}. A new one: itwalks.py dog --servo MG996R -o {folder if not folder.exists() else 'my-dog'}")
    return folder


def spot(at, name):
    """Where a number of NUMBERS stands: -> (its value, its place)"""
    if name in SIZE_AT or name == "HORN_HEIGHT":
        servo = at["SERVO"][0]
        table, i = ("SIZES", SIZE_AT[name]) if name in SIZE_AT else ("CASES", HORN_AT)
        values, spans = at.get((table, servo)) or at[table, "DS3235"]
        return ast.literal_eval(values[i]), spans[i]
    return at[name]


def broken(folder):
    """The line with a mistake in dog.py or own.py, said once and plainly; None if Python can read both"""
    for n in ("dog.py", "own.py"):
        try:
            ast.parse((folder / n).read_text(encoding="utf-8")) if (folder / n).is_file() else None
        except (SyntaxError, ValueError) as e:
            return f"The drawing stops. {n}, line {getattr(e, 'lineno', '?')}: {type(e).__name__}: {getattr(e, 'msg', e)}"
    return None


FAR = 10 ** 9                               # on Windows nobody else can read what is locked, so the lock lies far behind the text


def running(folder):
    """A change of this dog that is under way: {pid, at}, or None. change.py holds the file as long as it lives."""
    f = folder / ".itwalks/lock"
    try:
        with open(f, "r+", encoding="utf-8") as q:
            try:
                if os.name == "nt":
                    import msvcrt
                    q.seek(FAR)
                    msvcrt.locking(q.fileno(), msvcrt.LK_NBLCK, 1)
                    msvcrt.locking(q.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(q, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return None
            except OSError:
                q.seek(0)
                return json.loads(q.read(400) or "{}")
    except (OSError, ValueError):
        return None


def read_numbers(folder):
    """{name: value} of this dog, as far as `--set` knows them."""
    folder = project_of(folder)
    try:
        at = places((folder / "dog.py").read_text(encoding="utf-8"))
        out = {n: spot(at, n)[0] for n in NUMBERS if n != "MINE"}
        if (folder / "own.py").is_file():
            out["MINE"] = places((folder / "own.py").read_text(encoding="utf-8"))["MINE"][0]
    except (SyntaxError, KeyError, IndexError, ValueError) as e:
        if broken(folder):
            raise Problem(broken(folder) + ". Mend that line, then run it again")
        raise Problem(f"the numbers at the top of {folder / 'dog.py'} cannot be read: {type(e).__name__} {e}. Mend the file, or make a new dog")
    return out


def wanted(name, value, folder):
    """A value as Python writes it, or a Problem that says what is possible."""
    low, high, what = NUMBERS[name]
    text = ",".join(map(str, value)) if isinstance(value, (list, tuple)) else str(value).strip()
    if name == "SERVO":
        return repr(which_dog(text)[1])
    if name == "MINE":
        names = [n for n in re.split(r"[,\s\[\]'\"]+", text) if n and n != "none"]
        have = [x.name for x in ast.parse((folder / "own.py").read_text(encoding="utf-8")).body if isinstance(x, ast.FunctionDef) and [a.arg for a in x.args.args] == ["d"] and x.name not in ("grid", "add")] if (folder / "own.py").is_file() else []
        gone = [n for n in names if n not in have]
        if gone:
            raise Problem(f"own.py has no function {harmless(gone[0], 40)}. It has: {', '.join(have) or 'none'}. Write yours there first, AGENTS.md shows how")
        return repr(names).replace("'", '"')
    if name in ("DARK", "BLACK", "ACCENT"):
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", text):
            raise Problem(f"{name} = {harmless(text, 20)}: a color like #50565e")
        return f'"{text.lower()}"'
    try:
        v = [float(x) for x in re.split(r"[,x]", text.strip("()[] "))]
    except ValueError:
        raise Problem(f"{name} = {harmless(text, 30)}: {what}")
    show = lambda x: str(int(x)) if x == int(x) else repr(x)
    if name == "BATTERY":
        if len(v) != 4 or not all(a <= x <= b for x, a, b in zip(v, (40, 15, 8, 30), (150, 34.5, 26, 500))):
            raise Problem(f"BATTERY = {harmless(text, 30)}: {what}")
        return f"({', '.join(map(show, v))})"
    if len(v) != 1 or not low <= v[0] <= high:
        raise Problem(f"{name} = {harmless(text, 30)}: {what}. From {low} to {high}")
    return show(v[0])


def write_numbers(folder, new):
    """Changes numbers in dog.py and own.py, and nothing else in them. -> ["L1: 100 -> 110", ...]"""
    folder, said = project_of(folder), []
    if broken(folder):
        raise Problem(broken(folder) + ". Mend that line first. Nothing was changed")
    busy = running(folder)
    if busy is not None:
        raise Problem(f"a change of this dog is running, since {time.time() - busy.get('at', time.time()):.0f} s (process {busy.get('pid', '?')}), and it reads these numbers. Wait for its end, or end it first: Ctrl-C there, or kill {busy.get('pid', 'PROCESS')}. Nothing was changed")
    for name in new:
        if name not in NUMBERS:
            raise Problem(f"{harmless(name, 30)} is not a number that --set knows. It knows " + ", ".join(NUMBERS) + ". Others stand in dog.py: change them there")
    order = sorted(new, key=lambda n: n != "SERVO")                     # first the servo: L1 is the leg of that one
    todo = [(n, wanted(n, new[n], folder)) for n in order]
    files = {n: (folder / n).read_text(encoding="utf-8") for n in ("dog.py", "own.py") if (folder / n).is_file()}
    for name, value in todo:
        f = "own.py" if name == "MINE" else "dog.py"
        try:
            was, (a, b) = spot(places(files[f]), name)
        except (SyntaxError, KeyError, IndexError):
            raise Problem(f"{name} was not found at the top of {folder / f}. Change it there by hand")
        if was != ast.literal_eval(value):
            raw = files[f].encode()
            files[f] = (raw[:a] + value.encode() + raw[b:]).decode()
            shown = lambda v: ", ".join(map(str, v)) or "none" if isinstance(v, (list, tuple)) else v
            said.append(f"{name}: {shown(was)} -> {shown(ast.literal_eval(value))}")
    for f, text in files.items():
        if text != (folder / f).read_text(encoding="utf-8"):
            (folder / f).write_text(text, encoding="utf-8")
    return said


# ------------------------------------------------------------------ its files

def runner(folder, script):
    """The words that start a script of the project with a Python that has manifold3d, which draws the dog. The skill itself does not need it."""
    have = None
    if importlib.util.find_spec("manifold3d"):
        try:
            have = importlib.metadata.version("manifold3d")
        except importlib.metadata.PackageNotFoundError:
            have = "4"
        if have.split(".")[0].isdigit() and int(have.split(".")[0]) >= 4:
            return [sys.executable, "-B", str(folder / script)]
    uv = os.environ.get("UV") or shutil.which("uv")
    if uv:
        return [uv, "run", "--no-project", "--quiet", "--script", str(folder / script)]
    raise Problem(f"the drawing of the dog needs the small package manifold3d, version 4{f', and here is {have}' if have else ''}. Once: {sys.executable} -m pip install manifold3d==4.0.0. With uv (https://docs.astral.sh/uv) it comes by itself")


@contextlib.contextmanager
def told_to_end():
    """Somebody whose patience is over sends SIGTERM: that is a Ctrl-C for us, so that what we started can clear up."""
    if threading.current_thread() is not threading.main_thread():
        yield
        return

    def end(*_):
        raise KeyboardInterrupt
    old = signal.signal(signal.SIGTERM, end)
    try:
        yield
    finally:
        signal.signal(signal.SIGTERM, old)


def run_in(folder, script, *words, quiet=False):
    """Runs a script of the project and passes its lines on. -> its exit code, its lines"""
    env = {**os.environ, "ITWALKS": str(HERE / "itwalks.py"), "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1"}
    folder, lines = folder.resolve(), []
    with told_to_end():
        p = subprocess.Popen([*runner(folder, script), *map(str, words)], cwd=folder, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")

        def listen():
            for line in p.stdout:
                lines.append(line.rstrip())
                if not quiet:
                    try:
                        print(line, end="", flush=True)
                    except BrokenPipeError:                        # `| head` has read enough: the work goes on
                        sys.stdout = open(os.devnull, "w")
        try:
            listen()
        except BaseException:                                       # Ctrl-C has reached it too, a SIGTERM only us. It ends what it had started and clears up: that takes a second, and it says how things stand
            for ends in ([] if os.name == "nt" else [p.terminate]) + [p.terminate, p.kill]:
                with contextlib.suppress(OSError, ValueError, KeyboardInterrupt):
                    ends()
                    listen()
                with contextlib.suppress(subprocess.TimeoutExpired, KeyboardInterrupt):
                    p.wait(20)
                    break
            if any("everything that it had started has ended" in x for x in lines[-3:]):
                return 130, lines
            raise
        finally:
            p.wait()
    return p.returncode, lines


def as_delivered(folder, what):
    """The picture that came with the dog, if nobody has changed the dog or drawn that picture anew since. -> its file or None"""
    kept = folder / ".itwalks"
    try:
        if (kept / "state.json").exists() or any((folder / n).read_bytes() != (kept / n).read_bytes() for n in ("dog.py", "own.py")):
            return None
        came = (kept / "dog.py").stat().st_mtime
        return next((f for f in (folder / f"pictures/{what}.webp", folder / f"pictures/{what}.png") if f.is_file() and f.stat().st_mtime <= came), None)
    except OSError:
        return None


def look_at(folder, what):
    """A picture of the dog, or of one part from two sides. -> the exit code, the files"""
    folder = project_of(folder)
    what = what or "hero"
    if not re.fullmatch(r"\w+", what):
        raise Problem(f"look at what? A part such as thigh, one of hero, side, front, top, below, back, joint, inside, exploded, or compare; not {harmless(what, 30)!r}")
    if broken(folder):
        raise Problem(broken(folder) + ". Mend that line, then look again")
    if what == "compare" and not (folder / "change.py").is_file():
        raise Problem(older(folder))
    ready = as_delivered(folder, what)
    if ready:
        print(f"This dog is as it was delivered, and this is its picture.\n{ready.resolve()}")
        return 0, [ready]
    print(f"Drawing {'the dog before and now' if what == 'compare' else what}, 10 to 40 seconds.", flush=True)
    before = {f: f.stat().st_mtime_ns for f in [*folder.glob("look_*"), *(folder / "pictures").glob("*.*")]}
    code, lines = run_in(folder, *(("change.py", "compare") if what == "compare" else ("dog.py", "look", what)), quiet=True)
    if code:
        at = [m for x in lines if (m := re.search(r'File ".*?([\w-]+\.py)", line (\d+)', x))]
        last = next((x.strip() for x in reversed(lines) if x.strip()), "This computer ended it, most likely for want of memory: a picture needs 1 GB. The files of the dog are not harmed" if code in (-9, 137) else "it gave no reason")
        raise Problem("The drawing stops. " + (f"{at[-1][1]}, line {at[-1][2]}: " if at else "") + last)
    made = sorted(f for f in [*folder.glob(f"look_{what}*"), *(folder / "pictures").glob("before_after.*" if what == "compare" else f"{what}.*")] if f.suffix in (".png", ".webp") and before.get(f) != f.stat().st_mtime_ns)
    if not made and what == "compare":
        raise Problem("there is no dog before this one: nothing was changed yet")
    if not made:
        raise Problem(f"dog.py knows no part and no view {what!r}. Parts are the names in PRINT in dog.py, such as thigh, shin_left, fork_a, hull, lid, window; views: hero, side, front, top, below, back, joint, inside, exploded; and compare, the dog before and now")
    for f in made:
        print(f.resolve())
    return code, made


def older(folder):
    return f"{folder} is an older dog, without change.py. Nothing was changed. Make a new one with itwalks.py dog --servo, and set your numbers there"


def cmd_dog(a):
    if a.servo:
        if a.folder or a.look is not None or a.quick or a.set:
            raise Problem("--servo makes a new dog, with -o FOLDER. For a dog that is there: itwalks.py dog FOLDER, with --set, --quick or --look. Its servo: --set SERVO=DS3225")
        to, have, name, _ = new_dog(a.servo, a.out)
        tell_new(to, have, name, understood(a.servo, have, name))
        return 0
    if not a.folder:
        raise Problem("for which servos? itwalks.py dog --servo MG996R -o my-dog, or DS3235. A dog that is there already: itwalks.py dog my-dog")
    folder = project_of(a.folder)
    if (a.set or a.look is None) and not (folder / "change.py").is_file():
        raise Problem(older(folder))
    if a.set:
        pairs = [x.partition("=") for x in a.set]
        if not all(k and eq and v for k, eq, v in pairs):
            raise Problem("--set takes NAME=VALUE, as in --set L1=110 L2=115. The names: " + "; ".join(f"{n}: {w}" for n, (*_, w) in NUMBERS.items()))
        for line in write_numbers(folder, {k: v for k, _, v in pairs}) or ["Every number was so already"]:
            print(line)
    if a.look is not None:
        return look_at(folder, a.look)[0]
    words = ["--quick"] * a.quick + ["--slice"] * a.slice + ["--again"] * a.again + (["--threads", a.threads] if a.threads else [])
    return run_in(folder, "change.py", *words)[0]
