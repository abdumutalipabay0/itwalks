"""The command `mcp`: the same tools for agents that speak the Model Context Protocol, over stdin and stdout, with the standard library alone.
Two generations of clients: those that say their version with every request (2026-07-28), and those that begin with `initialize` (2025-11-25 and older).
What takes long runs as a job of its own: it goes on when a client stops waiting or this server ends, and the same call again finds it. Every path lies inside one folder, `--folder`."""
from __future__ import annotations

import base64
import hashlib
import io
import json
import os
import queue
import re
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from .basics import Problem, harmless
from .cmd_dog import BETTER, NUMBERS, examined, new_dog, older, project_of, read_numbers, running, to_do, understood, write_numbers
from .files import HERE

MODERN, OLD = "2026-07-28", ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
META = "io.modelcontextprotocol/"
ANSWER_BY, LONGEST = 45, 3000                    # seconds: many clients give up after 60. So it answers before that, and the job goes on
LETTERS = 9000                                 # characters of a long output that go into an answer: its beginning and its end
BEAT = 2.0                                  # so often a job says that it lives
AT_ONCE = 2                                    # so many long jobs at once
ABOUT = ("itwalks: small walking robots with hobby servos, tested in simulation. A robot dog for twelve MG996R or DS3235: make_dog gives the finished project in seconds, change_dog sets numbers such as longer legs, "
         "rebuild_dog makes print files, walk and program new (minutes; call it again with the same folder until it is done), look shows a picture. For any other robot: check_robot, walk_robot, exam. "
         "Pass on verdicts as they are, also a no. Print and build one leg first.")

text_ = lambda says, **more: dict(type="string", description=says, **more)
flag_ = lambda says: dict(type="boolean", description=says)
FOLDER = text_("the folder of the dog, seen from the folder of this server")
ROBOT = text_("a MuJoCo .xml, a .urdf or a robot.json, seen from the folder of this server; or a built-in robot such as dog8 or crab")
IN_JOINTS = text_('the servo in every joint, such as MG90S, or its numbers: "20 kg cm, 11.1 rad/s, 68 g". Needed for a .xml or .urdf')
FEEDS = text_('what feeds the servos, such as "4 AA NiMH" or "2S LiPo 2200 mAh, 6 V 10 A BEC"')
WEIGH = dict(type="number", description="grams of the whole robot on a kitchen scale", minimum=1)
WAITS = dict(type="number", description=f"seconds to wait for the end before it answers that it is still running (default {ANSWER_BY}). The job goes on in any case", minimum=0, maximum=LONGEST)
AGAIN = flag_("run it once more, though nothing has changed")
STOP = flag_("ends this job, if it is still running, and does nothing else")
TRUST = flag_("needed when dog.py, own.py or another program of this dog was written by anybody but make_dog and change_dog, you included: it is run with the rights of the person, without a sandbox. Only if you wrote it or read it, or the person said yes")


def numbers_schema():
    out = {}
    for name, (low, high, what) in NUMBERS.items():
        out[name] = dict(type="number", minimum=low, maximum=high, description=what) if low is not None else dict(type="string", description=what)
    return dict(type="object", description="names and new values. Empty: only shows what they are now", properties=out, additionalProperties=False)


def tool(name, title, says, must=(), reads=False, web=False, **takes):
    return dict(name=name, title=title, description=says, inputSchema=dict(type="object", properties=takes, required=list(must), additionalProperties=False),
                annotations=dict(title=title, readOnlyHint=reads, destructiveHint=False, idempotentHint=True, openWorldHint=web))


TOOLS = [
    tool("make_dog", "Make the robot dog", "The finished robot dog for twelve servos in a new folder, in seconds: print files, guide with pictures, shopping list, program for an ESP32, a walk learned in simulation. "
         "Ask the person which servos they have, nothing else.", ("servo",), web=True, servo=text_("MG996R (or MG995), or for the larger dog DS3235, DS3225, DS3218"), folder=text_("a new folder. Default: robot-dog-IN_JOINTS")),
    tool("change_dog", "Change the dog", "Sets numbers of a dog: longer legs, another battery, another servo with the same case, colors, your own parts. Seconds, and only the numbers: after it call rebuild_dog. "
         "Without numbers it shows all of them. For a new holder write a function into own.py of the dog, as AGENTS.md there shows, and name it in MINE.", ("folder",), folder=FOLDER, numbers=numbers_schema()),
    tool("rebuild_dog", "Make everything new after a change", "Check, print files, robot.xml, lists, guide, a walk for the new body, its exam, the program and the strength of every part. Two to five minutes; with quick about ten seconds, for a look at the shape. "
         "Still running? Call it again with the same folder: it goes on waiting for the same job. Its answer ends with a table before and after, the parts to print again, and what does not hold.",
         ("folder",), folder=FOLDER, quick=flag_("only check and files: no walk, no strength"), wait=WAITS, again=AGAIN, stop=STOP, trust=TRUST),
    tool("look", "Look at the dog", "A picture of the dog or of one part, so that you see what you changed; compare shows the dog before and now side by side. Runs the drawing in the folder and leaves the picture there. 10 to 40 seconds.", ("folder",), folder=FOLDER,
         what=text_("a part such as thigh, shin_left, fork_a, hull, lid, window, or one of your own; or a view: hero (default), compare, side, front, top, below, back, joint, inside, exploded"), trust=TRUST),
    tool("check_robot", "Check any robot", "Draws a robot from four sides and looks for mistakes in a second or two: feet, weight, collisions, whether the servos can hold it.", ("robot",), reads=True, robot=ROBOT, servo=IN_JOINTS, power=FEEDS, weigh=WEIGH),
    tool("walk_robot", "Find a walk", "Finds a walk for a robot with legs, examines it in 100 worlds, and writes the 3D page, the parts list and the program for the board. 35 seconds to 14 minutes. Still running? Call it again with the same words.",
         ("robot",), robot=ROBOT, servo=IN_JOINTS, power=FEEDS, weigh=WEIGH, board=text_("what the servos plug into", enum=["pins", "pca9685"]), quick=flag_("while the body still changes: a short search, no steering, no video"),
         folder=text_("the folder to write into. Default: NAME-walk"), wait=WAITS, again=AGAIN, stop=STOP),
    tool("exam", "Examine a walk", "Examines a robot with its own controller in 100 worlds, 10 to 40 seconds: walks or not, and why.", ("robot", "controller"), robot=ROBOT, controller=text_("a gait.json, or a .py with act(t) -> joint angles"), servo=IN_JOINTS, power=FEEDS, weigh=WEIGH,
         trust=flag_("needed for a .py: it is run with the rights of the person, without a sandbox. Only if you wrote it or read it, or the person said yes"), folder=text_("a folder for the 3D page and the numbers"), wait=WAITS, again=AGAIN, stop=STOP)]

RUN = """import json, os, signal, subprocess, sys, time
folder, words = sys.argv[1], sys.argv[2:]
at = lambda n: os.path.join(folder, n)
signal.signal(signal.SIGTERM, lambda *_: None)      # whoever ends this job means the command: it clears up, and then we say that it has ended
with open(at("pid"), "w") as f: f.write(str(os.getpid()))
with open(at("log"), "wb") as log:
    try:
        p = subprocess.Popen(words, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        while p.poll() is None:
            open(at("beat"), "w").close()
            try: p.wait(%g)
            except subprocess.TimeoutExpired: pass
        code = p.returncode
    except OSError as e:
        log.write(str(e).encode()); code = 2
with open(at("done.new"), "w") as f: json.dump(dict(code=code, at=time.time()), f)
os.replace(at("done.new"), at("done"))
""" % BEAT


STARTED = []                                # jobs of this server, so that the system can clear them away when they end


class Job:
    """One long command, in a process that belongs to nobody. Its folder is named by what it does, so the same call finds it again, from another server too."""

    def __init__(self, words, seen, home):
        key = hashlib.sha1(json.dumps([list(map(str, words)), seen]).encode()).hexdigest()[:20]
        self.words, self.folder = [str(w) for w in words], home / key

    @classmethod
    def at(cls, folder):
        job = cls([], None, folder.parent)
        job.folder = folder
        return job

    def state(self):
        """new, runs, done or gone (it was killed, or the computer slept through its end)"""
        if (self.folder / "done").is_file():
            return "done"
        try:
            old = time.time() - max((self.folder / n).stat().st_mtime for n in ("beat", "began") if (self.folder / n).exists())
        except ValueError:
            return "new"
        return "runs" if old < 10 * BEAT else "gone"

    def start(self, cwd):
        self.folder.mkdir(parents=True, exist_ok=True)
        for n in ("done", "beat", "log", "told", "pid"):
            (self.folder / n).unlink(missing_ok=True)
        (self.folder / "began").write_text(" ".join(self.words))
        apart = dict(creationflags=0x00000208) if os.name == "nt" else dict(start_new_session=True)         # not killed with this server
        STARTED[:] = [p for p in STARTED if p.poll() is None] + [subprocess.Popen([sys.executable, "-c", RUN, str(self.folder), *self.words], cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         env={**os.environ, "PYTHONUTF8": "1", "PYTHONUNBUFFERED": "1", "PYTHONDONTWRITEBYTECODE": "1"}, **apart)]

    def stop(self):
        """Ends it, with everything that it started. It gets half a minute to clear up."""
        try:
            pid = int((self.folder / "pid").read_text())
        except (OSError, ValueError):
            return
        t0 = time.time()
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(pid)], stdin=subprocess.DEVNULL, capture_output=True)
        else:
            for sig, seconds in ((signal.SIGTERM, 30), (signal.SIGKILL, 2)):
                try:
                    os.killpg(pid, sig)                                                           # it leads a group of its own, see `start`
                except (ProcessLookupError, PermissionError):
                    break
                t0 = time.time()
                while self.state() == "runs" and time.time() - t0 < seconds:
                    time.sleep(.1)
                if self.state() != "runs":
                    break
        if not (self.folder / "done").is_file():
            (self.folder / "done").write_text(json.dumps(dict(code=130, at=time.time())))

    def lines(self):
        try:
            return (self.folder / "log").read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return []

    def seconds(self):
        return time.time() - (self.folder / "began").stat().st_mtime

    def end(self):
        return json.loads((self.folder / "done").read_text())


class Server:
    def __init__(self, folder, out):
        self.root, self.out, self.lock, self.calls = Path(folder).resolve(), out, threading.Lock(), {}
        self.jobs = Path(tempfile.gettempdir()) / f"itwalks-jobs-{getattr(os, 'getuid', lambda: 'mine')()}"

    # ---- messages

    def send(self, message):
        line = json.dumps({"jsonrpc": "2.0", **message}).encode() + b"\n"
        with self.lock:
            self.out.write(line)
            self.out.flush()

    def answer(self, id_, result, modern):
        if modern:
            result = {"resultType": "complete", **result, "_meta": {META + "serverInfo": self.me()}}
        self.send(dict(id=id_, result=result))

    def refuse(self, id_, code, says, **data):
        self.send(dict(id=id_, error=dict(code=code, message=says, **({"data": data} if data else {}))))

    @staticmethod
    def me():
        return dict(name="itwalks", title="itwalks", version=version())

    def take(self, line):
        """One line from the client."""
        try:
            message = json.loads(line)
        except (ValueError, RecursionError):
            return self.refuse(None, -32700, "this line is no JSON")
        for m in message if isinstance(message, list) and message else [message]:
            if not isinstance(m, dict) or m.get("jsonrpc") != "2.0" or not isinstance(m.get("method"), str) or not self.name_of(m.get("id", 0)):
                if not (isinstance(m, dict) and ("result" in m or "error" in m)):                # an answer to nothing that we asked
                    self.refuse(m.get("id") if isinstance(m, dict) and self.name_of(m.get("id")) else None, -32600, "no request of JSON-RPC 2.0")
                continue
            try:
                self.request(m)
            except Exception as e:                                                                # whatever one odd message does, the next one is heard
                self.refuse(m.get("id"), -32603, f"itwalks made a mistake: {type(e).__name__}: {harmless(e, 200)}")

    @staticmethod
    def name_of(id_):
        """Requests are called by a text or a number, nothing else."""
        return isinstance(id_, (str, int, float)) and not isinstance(id_, bool)

    def request(self, m):
        id_, method, params = m.get("id"), m["method"], m.get("params") if isinstance(m.get("params"), dict) else {}
        if "id" not in m:
            if method == "notifications/cancelled" and self.name_of(params.get("requestId")) and params["requestId"] in self.calls:
                self.calls[params["requestId"]].set()
            return
        meta = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}
        said = meta.get(META + "protocolVersion")
        if said is not None and said not in (MODERN, *OLD):
            return self.refuse(id_, -32022, "Unsupported protocol version", supported=[MODERN, *OLD], requested=said)
        modern = said == MODERN
        kept = dict(ttlMs=3600000, cacheScope="public") if modern else {}
        if method == "initialize":
            asked = params.get("protocolVersion")
            self.answer(id_, dict(protocolVersion=asked if asked in OLD else OLD[0], capabilities=dict(tools={}), serverInfo=self.me(), instructions=ABOUT), False)
        elif method == "server/discover":
            self.answer(id_, dict(supportedVersions=[MODERN, *OLD], capabilities=dict(tools={}), instructions=ABOUT, **kept), modern)
        elif method == "ping":
            self.answer(id_, {}, modern)
        elif method == "tools/list":
            self.answer(id_, dict(tools=TOOLS, **kept), modern)
        elif method == "tools/call":
            name, takes = params.get("name"), params.get("arguments") or {}
            if name not in [t["name"] for t in TOOLS] or not isinstance(takes, dict):
                return self.refuse(id_, -32602, f"Unknown tool: {harmless(name, 60)}" if isinstance(takes, dict) else "arguments: an object is needed")
            self.calls[id_] = threading.Event()
            threading.Thread(target=self.call, args=(id_, name, takes, meta.get("progressToken"), modern), name="call", daemon=True).start()
        else:
            self.refuse(id_, -32601, f"Method not found: {harmless(method, 60)}")

    def call(self, id_, name, takes, token, modern):
        gone, last = self.calls[id_], [0.0]

        def tell(seconds, line):
            if token is not None and not gone.is_set():
                last[0] = max(seconds, last[0] + .001)                                            # it has to grow with every notice
                self.send(dict(method="notifications/progress", params=dict(progressToken=token, progress=round(last[0], 3), message=line[:300])))
        try:
            sound(name, takes)
            result = getattr(self, name)(tell=tell, gone=gone, **{k: v for k, v in takes.items() if v is not None})
        except Problem as e:
            result = failed(str(e))
        except Exception as e:                                                                    # a mistake of ours must not end the server
            result = failed(f"itwalks made a mistake: {type(e).__name__}: {e}")
        if not gone.is_set():                                                                     # nothing goes to somebody who has given up
            self.answer(id_, result, modern)
        self.calls.pop(id_, None)

    # ---- paths and commands

    def inside(self, path, must=True):
        """A path of the client, inside our folder. must: it has to be there."""
        if self.root == Path(self.root.anchor):
            raise Problem("this server was started in the top folder of the disk. Name the folder that it may work in: add --folder and a path to its arguments in the configuration of your client")
        p = (self.root / str(path)).resolve()
        if p != self.root and self.root not in p.parents:
            raise Problem(f"{harmless(path, 100)} lies outside of {self.root}. This server works only in there; --folder in the configuration names another place")
        if must and not p.exists():
            raise Problem(f"no {harmless(path, 100)} in {self.root}")
        return p

    def robot(self, name):
        if re.fullmatch(r"[a-z0-9-]+", str(name)) and not (self.root / str(name)).exists():       # crab, dog8, spider-4legs
            return str(name)
        return str(self.inside(name))

    def run(self, words, seconds=240):
        """A short command, waited for. -> its exit code and lines"""
        try:
            p = subprocess.run(itwalks(*words), cwd=self.root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=seconds, env={**os.environ, "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1"})
        except subprocess.TimeoutExpired:
            raise Problem(f"this took longer than {seconds} s and was stopped")
        return p.returncode, p.stdout.decode("utf-8", "replace").splitlines()

    def home(self):
        """Where the jobs of this person lie, whichever server started them."""
        self.jobs.mkdir(mode=0o700, exist_ok=True)
        if self.jobs.is_symlink() or hasattr(os, "getuid") and self.jobs.stat().st_uid != os.getuid():
            raise Problem(f"{self.jobs} belongs to somebody else. Remove it, or set TMPDIR to another folder")
        return self.jobs

    def last_of(self, place):
        """The job that wrote last into this folder, and the note that says so"""
        f = self.home() / f"last-{hashlib.sha1(str(place).encode()).hexdigest()[:20]}"
        try:
            return f, Job.at(self.jobs / f.read_text().strip())
        except OSError:
            return f, None

    def end_job(self, place):
        """Ends what still works in this folder. -> its seconds, or None"""
        last = self.last_of(place)[1]
        if last is None or last.state() != "runs":
            return None
        s = last.seconds()
        last.stop()
        return s

    def long(self, words, seen, what, tell, gone, wait=ANSWER_BY, again=False, place=None, whole=lambda: True, stop=False):
        """A long command as a job: starts it or finds it, waits, tells every new line. place: the folder that it writes. Only one job at a time works in there, the newest;
        and what a finished one said counts only as long as it was the last one there and `whole` finds its work."""
        job, note = Job(itwalks(*words), seen, self.home()), ""
        where, last = self.last_of(place or job.folder)
        if stop:
            s = self.end_job(place or job.folder)
            return said_("Nothing was running there." if s is None else f"Ended after {s:.0f} s. " + (" ".join(x.strip() for x in last.lines()[-1:] if x.strip()) or "It had not begun to write."))
        state, told_ = job.state(), (job.folder / "told").is_file()                               # told: somebody has had this answer already
        if last is not None and last.folder != job.folder and last.state() == "runs":
            note = f"(The job before this one was still running in that folder, since {self.end_job(place):.0f} s. It was ended.)\n"
        fits = state == "done" and last is not None and last.folder == job.folder and job.end()["code"] in (0, 1, 2)
        if fits and not told_:
            pass
        elif fits and not again and (job.end()["code"] == 1 or whole()):                          # a no has replaced nothing, so it holds as long as the numbers do
            note = f"(Finished {(time.time() - job.end()['at']) / 60:.0f} minutes ago, and nothing has changed since. again: true runs it once more.)\n"
        elif state != "runs":
            alive = [d for d in self.jobs.iterdir() if d.is_dir() and d != job.folder and Job.at(d).state() == "runs"]
            if len(alive) >= AT_ONCE:
                raise Problem(f"{len(alive)} long jobs are running already, and each takes all cores. Wait until one of them is done")
            job.start(self.root)
        where.write_text(job.folder.name)
        t0, told = time.time(), max(len(job.lines()) - 1, 0) if state == "runs" else 0            # who comes back has heard the rest
        while job.state() != "done":
            lines = job.lines()
            for line in lines[told:]:
                if line.strip():
                    tell(job.seconds(), line.strip())
            told = len(lines)
            if gone.is_set():
                return {}
            if job.state() == "gone":
                raise Problem(f"{what} was stopped from outside. Its last words: {' '.join(job.lines()[-2:]) or 'none'}. Call it again to start anew, with again: true")
            if time.time() - t0 >= wait:
                last = next((x.strip() for x in reversed(job.lines()) if x.strip()), "it has just begun")
                return said_(note + f"STILL RUNNING since {job.seconds():.0f} s: {last}\nIt goes on by itself. Call this tool again with the same words to wait for the end, or with stop: true to end it.")
            gone.wait(.25)
        (job.folder / "told").touch()
        code = job.end()["code"]
        if code == 130 or code < 0:
            raise Problem(f"{what} was ended before it was done. {' '.join(x.strip() for x in job.lines()[-1:])}")
        return finished(code, job.lines(), note)

    # ---- whose programs

    @staticmethod
    def programs(f):
        """What every program in this dog holds, as numbers: also those of the dogs before, which are drawn for comparison."""
        return {hashlib.sha1(p.read_bytes()).hexdigest() for p in f.rglob("*") if p.suffix in (".py", ".pyc", ".pyd", ".so", ".dylib", ".pth") and p.is_file()}

    def trusted(self, f):
        """Did this server write all of them, or was it told to trust them?"""
        known = self.home() / "trusted"
        return known.is_file() and self.programs(f) <= set(known.read_text().split())

    def learn(self, f):
        """From now on they may run."""
        known = self.home() / "trusted"
        new = self.programs(f) - set(known.read_text().split() if known.is_file() else ())
        if new:
            with open(known, "a", encoding="utf-8") as q:
                q.write("\n".join(sorted(new)) + "\n")

    def may_run(self, f, trust):
        if trust:
            self.learn(f)
        elif not self.trusted(f):
            raise Problem("the programs of this dog (dog.py, own.py, ...) were written or changed by somebody else than make_dog and change_dog. They would run with the rights of the person, without a sandbox. "
                          "Did you write that yourself, have you read it, or did the person say yes? Then call it again with trust: true")

    # ---- the tools

    def make_dog(self, servo, folder=None, tell=None, gone=None):
        to, have, name, _ = new_dog(servo, self.inside(folder or f"robot-dog-{re.sub(r'[^A-Za-z0-9]', '', servo)[:20]}", must=False))
        self.learn(to)
        short, note = to.relative_to(self.root).as_posix(), understood(servo, have, name)
        whole, ready = name in ("DS3235", "MG996R"), next(to.glob("robot-dog-*.json"), None)
        return said_(f"{short}: the finished robot dog for twelve {name}{'' if have == name or note else f', which has the same case as the {have}'}.\n" + (f"{note}\n" if note else "") + (f"{examined(to)}\n" if whole else "")
                     + f"For the person: {short}/parts.md (what to buy), {short}/build.md (guide with pictures), {short}/print (every part), {short}/walk/robot.html (the dog in 3D)"
                     + (f", and {short}/{ready.name} for https://abdumutalipabay0.github.io/itwalks/flash.html, which puts the program onto the ESP32.\n" if ready else ".\n")
                     + ("" if whole else f"{to_do(name)} So first {f'change_dog with {BETTER[name]}, then ' if name in BETTER else ''}rebuild_dog.\n")
                     + "Tell them: print and build one leg first. To change it: change_dog, then rebuild_dog, then look.")

    def change_dog(self, folder, numbers=None, tell=None, gone=None):
        f = project_of(self.inside(folder))
        ended, was = None, self.trusted(f)
        if numbers and running(f) is not None:                                                    # what it makes would be the dog of the old numbers
            ended = self.end_job(f)
        changed = write_numbers(f, numbers or {})
        if changed and was:
            self.learn(f)
        now = read_numbers(f)
        shown = "\n".join(f"{n} = {', '.join(map(str, v)) or 'none' if isinstance(v, (list, tuple)) else v}: {NUMBERS[n][2]}" + (f", {NUMBERS[n][0]} to {NUMBERS[n][1]}" if NUMBERS[n][0] is not None else "") for n, v in now.items())
        if not numbers:
            return said_(shown)
        return said_((f"The rebuild that was running since {ended:.0f} s had the old numbers, so it was ended.\n" if ended is not None else "")
                     + ("Changed: " + "; ".join(changed) + ".\nNow rebuild_dog, with quick first if you want to see the shape." if changed else "Every number was so already.") + "\n\n" + shown)

    def rebuild_dog(self, folder, quick=False, wait=ANSWER_BY, again=False, stop=False, trust=False, tell=None, gone=None):
        f = project_of(self.inside(folder))
        if not (f / "change.py").is_file():
            raise Problem(older(f.relative_to(self.root).as_posix()))
        if not stop:
            self.may_run(f, trust)
        seen = [hashlib.sha1((f / n).read_bytes()).hexdigest() for n in ("dog.py", "own.py", "gentle.py", "bench.py", "shapes.py", "change.py") if (f / n).is_file()] + [f.stat().st_ino]      # another folder of the same name is another dog

        def lies_there():
            """Are the files in the folder those of these numbers? Somebody may have worked there without us."""
            try:
                return json.loads((f / ".itwalks/state.json").read_text())["key"] == hashlib.sha1(((f / "dog.py").read_text(encoding="utf-8") + (f / "own.py").read_text(encoding="utf-8")).encode()).hexdigest()[:12]
            except (OSError, ValueError, KeyError):
                return False
        return self.long(["dog", str(f), *["--quick"] * bool(quick), *["--again"] * bool(again)], seen, "rebuild_dog", tell, gone, wait, again, f, lies_there, stop)

    def look(self, folder, what="hero", trust=False, tell=None, gone=None):
        f = project_of(self.inside(folder))
        self.may_run(f, trust)
        code, lines = self.run(["dog", str(f), f"--look={what}"])
        files = [Path(x) for x in lines if re.search(r"\.(png|webp)$", x) and Path(x).is_file()]
        if code or not files:
            return failed("\n".join(lines[-3:]) or "no picture came out")
        return dict(content=[*map(chat_picture, files), dict(type="text", text="\n".join(x.relative_to(self.root).as_posix() if self.root in x.resolve().parents else str(x) for x in files))], isError=False)

    def check_robot(self, robot, servo=None, power=None, weigh=None, tell=None, gone=None):
        with tempfile.TemporaryDirectory() as t:
            code, lines = self.run(["check", self.robot(robot), *options(servo=servo, power=power, weigh=weigh), "-o", t])
            shots = [chat_picture(p) for p in sorted(Path(t).glob("*-check.png"))]
        out = finished(code, [x.replace(t + os.sep, "") for x in lines if not x.startswith("Now LOOK at")], "")
        out["content"] = shots + out["content"]
        return out

    def walk_robot(self, robot, servo=None, power=None, weigh=None, board=None, quick=False, folder=None, wait=ANSWER_BY, again=False, stop=False, tell=None, gone=None):
        r = self.robot(robot)
        out = self.inside(folder or f"{Path(r).stem if Path(r).stem != 'robot' else Path(r).parent.name or 'robot'}-walk", must=False)
        words = ["walk", r, *options(servo=servo, power=power, weigh=weigh, board=board), *["--walks", "2000", "--no-steer", "--no-video"] * bool(quick), "-o", str(out)]
        return self.long(words, print_of(r), "walk_robot", tell, gone, wait, again, out, out.exists, stop)

    def exam(self, robot, controller, servo=None, power=None, weigh=None, trust=False, folder=None, wait=ANSWER_BY, again=False, stop=False, tell=None, gone=None):
        r, c = self.robot(robot), str(self.inside(controller))
        words = ["exam", r, c, *options(servo=servo, power=power, weigh=weigh), *["--trust"] * bool(trust), *(["-o", str(self.inside(folder, must=False))] if folder else [])]
        return self.long(words, [print_of(r), print_of(c)], "exam", tell, gone, wait, again, folder and self.inside(folder, must=False), stop=stop)


# ------------------------------------------------------------------ small things

def version():
    return re.search(r'^__version__ = "(.+)"$', (HERE / "itwalks.py").read_text(encoding="utf-8"), re.M)[1]


def itwalks(*words):
    return [sys.executable, "-B", str(HERE / "itwalks.py"), *map(str, words)]


def options(**given):
    """--name=value: a value that begins with a dash stays a value."""
    return [f"--{k}={v:g}" if isinstance(v, float) else f"--{k}={v}" for k, v in given.items() if v is not None]


def print_of(path):
    """What a file holds, short: a job belongs to these contents. A built-in robot has its name."""
    p = Path(path)
    return hashlib.sha1(p.read_bytes()).hexdigest() if p.is_file() else str(path)


def said_(says):
    return dict(content=[dict(type="text", text=says)], isError=False)


def failed(says):
    return dict(content=[dict(type="text", text=says)], isError=True)


def finished(code, lines, note):
    """What a command said. A no (DOES NOT WALK, NOT GOOD YET) is a result; an error is one that the command could not do its work."""
    says = "\n".join(lines).strip()
    if len(says) > LETTERS:
        says = says[:LETTERS // 3] + "\n[...]\n" + says[-2 * LETTERS // 3:]
    wrong = code not in (0, 1) or "Traceback (most recent call last)" in says
    return dict(content=[dict(type="text", text=note + (says or f"it ended with {code} and said nothing"))], isError=wrong)


def chat_picture(path):
    """A picture small enough for a chat."""
    from PIL import Image
    out = io.BytesIO()
    img = Image.open(path).convert("RGB")
    img.thumbnail((1200, 1200))
    img.save(out, "JPEG", quality=86)
    return dict(type="image", data=base64.b64encode(out.getvalue()).decode(), mimeType="image/jpeg")


def sound(name, takes):
    """Are these the arguments that the tool takes? Said in words that an agent can go by."""
    schema = next(t for t in TOOLS if t["name"] == name)["inputSchema"]
    kinds = dict(string=str, boolean=bool, number=(int, float), object=dict)
    for k in schema["required"]:
        if takes.get(k) in (None, ""):
            raise Problem(f"{name} needs {k}: {schema['properties'][k]['description']}")
    for k, v in takes.items():
        want = schema["properties"].get(k)
        if not want:
            raise Problem(f"{name} takes no {harmless(k, 40)}. It takes: {', '.join(schema['properties'])}")
        if v is None:
            continue
        if not isinstance(v, kinds[want["type"]]) or isinstance(v, bool) and want["type"] == "number":
            raise Problem(f"{k}: a {want['type']} is needed. {want['description']}")
        if "enum" in want and v not in want["enum"]:
            raise Problem(f"{k}: one of {', '.join(want['enum'])}")
        if want["type"] == "number" and not want.get("minimum", v) <= v <= want.get("maximum", v):
            raise Problem(f"{k} = {v}: from {want.get('minimum')} to {want.get('maximum', 'as much as you like')}")


def cmd_mcp(a):
    folder = Path(a.folder).expanduser()
    if not folder.is_dir():
        raise Problem(f"--folder {folder}: no such folder")
    out, sys.stdout = sys.stdout.buffer, sys.stderr                  # only messages may go there; whatever prints by mistake goes to the log
    server, lines = Server(folder, out), queue.Queue()
    if sys.stdin.isatty():
        print("itwalks speaks MCP here: a program like Claude Desktop or Cursor starts it, see docs/mcp.md. Ctrl-D ends it.", file=sys.stderr)

    def read():
        for line in sys.stdin.buffer:
            lines.put(line)
        lines.put(None)
    threading.Thread(target=read, daemon=True).start()
    try:
        while (line := lines.get()) is not None:
            if line.strip():
                server.take(line)
        for t in [t for t in threading.enumerate() if t.name == "call"]:                          # what is nearly done may still be said
            t.join(1)
    except BrokenPipeError:                                          # the client is gone
        pass
    sys.stderr.flush()
    os._exit(0)                                                      # at once: threads that wait for a job must not hold it. The jobs go on
