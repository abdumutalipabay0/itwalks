#!/usr/bin/env python3
"""Writes reference.json: what the Python tool says about the six built-in robots, so that engine.test.mjs can compare.

    python web/test/make_reference.py [--threads 3] [--walks 3000] [--tool path/to/itwalks.py]      # everything: 10 to 20 minutes
    python web/test/make_reference.py --quick                                                       # a minute or two
    python web/test/make_reference.py --exams                                                       # five minutes: what was trained stays, and is examined again

Run it again whenever the tool changes something that web/engine.js copies. --quick is enough if that was only the limits, the amps before training, the
servo search or a verdict: it keeps what was trained and examined. --exams is enough if a test of the exam changed. reference.json names the version of that part (sha256 of itwalks.py and all its parts), and the
test says so if they are others by now.
"""
import argparse
import concurrent.futures
import contextlib
import hashlib
import inspect
import json
import sys
import textwrap
import unittest.mock
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
TOOL = Path(sys.argv[sys.argv.index("--tool") + 1] if "--tool" in sys.argv else HERE.parent.parent / "skills/itwalks/scripts/itwalks.py").resolve()
sys.path.insert(0, str(TOOL.parent))
import itwalks as w  # noqa: E402

w.mujoco.set_mju_user_warning(lambda message: None)
TEXT = b"".join(f.read_bytes() for f in [TOOL, *sorted((TOOL.parent / "itwalks_core").glob("*.py"))])      # as in tool.mjs. Read once: somebody may be editing it while this runs
RUN = textwrap.dedent(inspect.getsource(w.Sim.run))
ROBOTS = ["biped", "crab", "dog", "hexapod", "lizard", "spider"]
WALKS = {"biped": 5000}      # with 3000 it does not walk at all, and two gaits that fall are hard to compare
KEYS = ("distance", "side", "seconds", "turn", "tilt", "power", "slip", "drag", "yaw", "dx", "dy", "amps", "amps_max", "down", "torque_max", "torque_rms")


def short(v, digits=9):
    """Fewer digits, smaller file. Nine are plenty: the test looks at six."""
    if isinstance(v, dict):
        return {k: short(x, digits) for k, x in v.items()}
    if isinstance(v, (list, tuple, np.ndarray)):
        return [short(x, digits) for x in v]
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (float, np.floating)):
        return float(f"{v:.{digits}g}")
    return int(v) if isinstance(v, np.integer) else v


def metrics(M, seconds, r, i=0):
    row = {k: M[k][i] for k in KEYS}
    return dict(row, fell=bool(M["fell"][i]), score=float(w.score(r, {k: v[i:i + 1] for k, v in M.items() if isinstance(v, np.ndarray)}, seconds)[0]))


def body(r):
    m, d = r.model, w.mujoco.MjData(r.model)
    d.qpos[:] = r.home
    w.mujoco.mj_forward(m, d)
    return dict(mass=r.mass, height=r.height, size=r.size, names=r.names, bodies=[m.body(b).name for b in range(m.nbody)], home=r.home, bent=r.bent, eased=r.eased, symmetric=r.symmetric,
                body_mass=m.body_mass, body_inertia=m.body_inertia, body_ipos=m.body_ipos, armature=m.dof_armature[r.dadr], damping=m.dof_damping[r.dadr],
                friction=m.dof_frictionloss[r.dadr], range=r.range, stall=r.stall, speed=r.speed, amps=r.amps, idle=r.idle, lift=r.lift, leans=r.com0[1] - r.home[r.fq + 1], twin=r.twin, twin_sign=r.twin_sign, overlaps=r.overlaps,
                feet=[[b, *p] for b, p, _ in r.feet], jac=r.jac, com=d.subtree_com[r.root], yaw0=float(np.arctan2(r.R0[1, 0], r.R0[0, 0])))


# the exam in small, so that eighteen of them can be compared: fewer worlds, the same tests and limits
SMALL = dict(worlds=20, few=12, ladder_worlds=5, load_worlds=6, load_check=12, stand_worlds=4)
WEAK, STRONG = {"torque": .11, "speed": 9, "mass": .010}, "STS3215-12V"
SERVOS = {"biped": ["MG90S", STRONG], "crab": ["XL330-M288", STRONG], "dog": ["XL330-M288", STRONG], "hexapod": ["MG90S", STRONG], "lizard": ["SG90", STRONG], "spider": [WEAK, STRONG]}

BAD = [                          # drawings with a mistake: both tools must say the same
    {"body": []}, {"name": "x", "wheels": 4, "body": [{}], "limbs": [{}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"name": "leg"}]},
    {"body": [{"shape": "blob"}], "limbs": [{"links": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, 0]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1], "range": [10, 40]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1], "servo": "MG91"}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1], "servo": {"torque": 1}}]}]},
    {"body": [{"size": [.1, .1, .1], "color": "red"}], "limbs": [{"links": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "travel": "up", "limbs": [{"links": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"name": "tail", "on": "spine0", "links": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"name": "a", "links": [{"to": [0, 0, -.1]}]}, {"name": "a", "links": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"axis": "sideways", "to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": "down"}]}]},
    {"body": [{"size": [.1, .1, .1], "mas": .2}], "limbs": [{"links": [{"to": [0, 0, -.1]}]}]}, {"body": ["box"], "limbs": [{"links": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1]}], "mirror": "true"}]}, {"body": [{"size": [.1, .1, .1]}], "limbs": [{"link": [{"to": [0, 0, -.1]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1], "axis": [0, 0, 0]}]}]}, {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1], "rnge": [-9, 9]}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1], "foot": {"radius": .01, "axis": "yaw"}}]}]}, {"body": [{"size": [.1, .1, .1]}], "limbs": [3]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1], "servo": {"torque": "1", "speed": 5, "mass": .05}}]}]},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1]}]}], "servo": {"torque": 1, "speed": 0, "mass": .05}},
    {"body": [{"size": [.1, .1, .1]}], "limbs": [{"links": [{"to": [0, 0, -.1]}]}], "servo_test": "a lot"},
]

# every shape, `rotate`, `from`/`to`, `extra`, an explicit axis, a custom servo, straight legs to bend, and a limb on a limb
ODD = {"name": "odd", "travel": "backward", "servo": {"torque": 1.2, "speed": 7, "mass": .04},
       "body": [{"shape": "box", "size": [.12, .2, .05], "rotate": [10, 20, 30], "mass": .3}, {"shape": "cylinder", "from": [0, 0, 0], "to": [.05, .02, .06], "radius": .02},
                {"shape": "ellipsoid", "size": [.05, .06, .07], "at": [0, 0, .05], "density": 300}, {"shape": "capsule", "radius": .01, "length": .06, "at": [.02, .01, .1], "rotate": [0, 90, 0]},
                {"shape": "box", "from": [0, .1, 0], "to": [0, .14, .03], "radius": .004, "width": .03}],
       "limbs": [{"name": f"l{i}", "mirror": True, "at": [x, .09, 0], "links": [
           {"axis": [.2, 0, 1]}, {"axis": "pitch", "to": [0, 0, -.08], "range": [-60, 20], "servo": "STS3215"},
           {"axis": "pitch", "to": [0, 0, -.08], "range": [-10, 80], "extra": [{"shape": "box", "size": [.02, .02, .02], "rotate": [0, 0, 45], "at": [0, .01, -.04]}]},
           {"axis": "pitch", "range": [-50, 30], "foot": {"shape": "cylinder", "radius": .012, "length": .01}}]} for i, x in enumerate((-.05, .05))]
       + [{"name": "horn", "on": "l00", "mirror": True, "at": [0, .02, .01], "links": [{"axis": "yaw", "to": [.02, 0, .03], "range": [0, 30], "mass": .004}]}]}


TESTS = [("SG90", "450 g at 4 cm"), ("MG996R", "1,2 KG @ 5 cm"), ("MG996R", "11 kg at 1 cm"), ("DS3218", "15 lb x 1 in"), ("MG90S", "10 oz at 2.5cm"), ("STS3215", "3 kg at 4 cm"),
         ("MG996R", "30 g at 4 cm"), ("MG996R", "300 kg at 4 cm"), ("MG996R", "strong"), ("MG996R", "1.2.3 g at 4 cm"), ("MG996R", "3 kg")]


FIND = ["EZ-Robot kit servo", "mg995 digital servo", "mg995", "MG 996 R", "12x TowerPro mg-996r", "Dynamixel XL430-W250-T", "ds3225 25kg", "ds32", "20kg", "20 kg/cm", "20,0 kg.cm", "1.9 Nm", "196 N cm", "280 oz in", "20", "35kg", "1.8 kg", "60kg",
        "it lifted 600 g at 10 cm", "MG996R 600 g at 10 cm", "xl430 485g at 10cm", "MG996R 60 kg at 10 cm", "", "?", "SG9000", "0 kg", "banana", "mg", "sts", "9g", "1.2.3 kg at 4 cm", "DS3218@50%", "17,5 kg*cm"]
MORE = ["dog8", "hexapod12", "sesame", "spotmicro"]      # bodies that learn nothing here; only how they stand and what they can carry
LIMITS = [("dog", None), ("dog", "MG996R", .6), ("dog", "SG90"), ("dog", "XL430-W250"), ("dog", dict(name="MG996R", test="6 kg at 1 cm")), ("spider", None), ("hexapod", None), ("biped", None), ("lizard", None), *((n, None) for n in MORE)]


class SameNumbers:
    """The random numbers of web/engine.js. Give both tools the same ones and the whole search must come out the same."""

    def __init__(self, seed):
        h = seed if isinstance(seed, (int, np.integer)) else seed[0] * 1000003 + seed[1] & ALL

        def mix():
            nonlocal h
            h = h + 0x9e3779b9 & ALL
            t = h ^ h >> 16
            t = t * 0x21f0aaad & ALL
            t = (t ^ t >> 15) * 0x735a2d97 & ALL
            return t ^ t >> 15
        self.a, self.b, self.c, self.k, self.spare = mix(), mix(), mix(), 1, None
        for _ in range(12):
            self.int()

    def int(self):
        t = self.a + self.b + self.k & ALL
        self.k = self.k + 1 & ALL
        self.a = self.b ^ self.b >> 9
        self.b = self.c + (self.c << 3) & ALL
        self.c = ((self.c << 21 | self.c >> 11) & ALL) + t & ALL
        return t

    def one(self, a=0, b=1):
        return a + (b - a) * ((self.int() >> 5) * 67108864 + (self.int() >> 6)) / 9007199254740992

    def uniform(self, a=0, b=1, size=None):
        return self.one(a, b) if size is None else np.array([self.one(a, b) for _ in range(size)])

    def integers(self, a, b=None, size=None):
        a, b = (0, a) if b is None else (a, b)
        if isinstance(size, tuple):               # the commands of test_ride, rows x rides, of which it uses a quarter: the browser draws these, ride after ride
            out = np.zeros(size, int)
            out[:, :size[1] // 4] = self.integers(a, b, size[0] * (size[1] // 4)).reshape(-1, size[0]).T
            return out
        return a + int(self.one() * (b - a)) if size is None else np.array([a + int(self.one() * (b - a)) for _ in range(size)])

    def permutation(self, n):
        a = list(range(n))
        for i in range(n - 1, 0, -1):
            k = int(self.one() * (i + 1))
            a[i], a[k] = a[k], a[i]
        return np.array(a)

    def gauss(self):
        if self.spare is not None:
            v, self.spare = self.spare, None
            return v
        while True:
            u, v = self.one(-1, 1), self.one(-1, 1)
            s = u * u + v * v
            if 0 < s < 1:
                break
        s = np.sqrt(-2 * np.log(s) / s)
        self.spare = v * s
        return u * s

    def normal(self, mean=0, sd=1, size=None):
        return mean + sd * np.array([self.gauss() for _ in range(int(np.prod(size)))]).reshape(size)


ALL = 0xffffffff


@contextlib.contextmanager
def same_numbers():
    """itwalks.py with the browser's random numbers, drawn in the browser's order."""
    keep = np.random.default_rng, w.CMA.ask, w.Trial.run

    def ask(es):
        es.Y = es.rng.normal(size=(es.pop, es.n)) @ es.B * es.D @ es.B.T
        return es.x + es.sigma * es.Y

    def run(trial, G_, seconds, n, rng, *a, **k):
        k.pop("noise", None)                      # the steering search has none in these worlds; `rough` has, and draws a seed for every walk by itself
        M = keep[2](trial, G_, seconds, n, rng, *a, **k)
        for _ in range(len(G_["freq"]) * n):      # the browser gives every walk a seed of its own
            rng.int()
        return M
    # the browser stops a walk when the robot has fallen; here it slides on until all others are done. Stop counting there too
    # and sensor noise: every walk has a seed of its own
    text, after = RUN, "x, y, z = cur[:, 1 + r.fq], cur[:, 2 + r.fq], cur[:, 3 + r.fq]\n"
    assert text.count(after) == 1 and text.count("dx=x - x0, dy=y - y0") == 1, "Sim.run has changed: look at this again"
    noise, top = "rng.normal(0, noise, sg.shape) * [1, 1, 1, 5, 5, 5]", "nsub = max(1, int(round(CTRL_DT"
    assert text.count(noise) == 1 and text.count(top) == 1, "Sim.run has changed: look at this again"
    text = text.replace(noise, "noise * np.array([[g.gauss() for _ in range(6)] for g in own]) * [1, 1, 1, 5, 5, 5]")
    text = text.replace(top, "own = [Same(rng.int()) for _ in range(P)] if noise else []\n    noise = noise if G_ is not None and np.any(G_['fb']) else 0\n    " + top)
    space = dict(vars(sys.modules[w.Sim.__module__]), Same=SameNumbers)
    exec(text.replace(after, after + "        hx, hy = (np.where(alive, x, hx), np.where(alive, y, hy)) if k else (x, y)\n").replace("dx=x - x0, dy=y - y0", "dx=hx - x0, dy=hy - y0"), space)
    old, w.Sim.run = w.Sim.run, space["run"]
    np.random.default_rng, w.CMA.ask, w.Trial.run = SameNumbers, ask, run
    try:
        yield
    finally:
        np.random.default_rng, w.CMA.ask, w.Trial.run = keep
        w.Sim.run = old


def exam(name, gait, servo, threads):
    """The whole exam in small, on another servo if one is given. name: a built-in robot, or a drawing."""
    r, keep = w.load_robot(name) if isinstance(name, str) else w.Robot(name), dict(w.EXAM)
    if servo:
        r = w.Robot({k: v for k, v in r.source.items()} | dict(servo=servo))
    w.EXAM.update(SMALL)
    try:
        with same_numbers():
            res, _ = w.evaluate(r, gait, threads)
    finally:
        w.EXAM.update(keep)
    for k in ("seconds_to_learn", "walks_tried", "_fall", "supply", "begins", "knees", "walk_looks"):       # the page has no battery and no stairs in its exam, shows no fall yet, and says nothing about knees and feet that hardly rise
        res.pop(k)
    return dict(servo=servo, result=res, rows=w.exam_rows(res))


def wrong():
    """What Python says about each drawing with a mistake."""
    said = []
    for b in BAD:
        try:
            w.Robot(b)
            raise SystemExit(f"this robot should not work: {b}")
        except (w.Problem, ValueError, KeyError, TypeError) as e:
            said.append([b, str(e) if isinstance(e, w.Problem) else None])      # None: Python has no message of its own
    return said


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--threads", type=int, default=3)
    a.add_argument("--walks", type=int, default=3000)
    a.add_argument("--tool")
    a.add_argument("--quick", action="store_true")
    a.add_argument("--exams", action="store_true")
    a = a.parse_args()
    old = json.loads((HERE / "reference.json").read_text()) if a.quick or a.exams else {}
    out = dict(version=w.__version__, tool=a.quick and old.get("tool") or hashlib.sha256(TEXT).hexdigest(), small=SMALL, exam=w.EXAM, servos=w.SERVOS, border=w.LIMITS, quick=w.QUICK, robots=old.get("robots", {}))
    out["bad"] = wrong()                      # first: a servo that got a name in the table must not cost the long part below
    with concurrent.futures.ProcessPoolExecutor(a.threads) as pool:
        for name, o in zip(ROBOTS, () if old else pool.map(one, ROBOTS, [max(a.walks, WALKS.get(n, 0)) for n in ROBOTS])):
            out["robots"][name] = o
        if a.exams:
            jobs = [(name, o["gait"], x["servo"]) for name, o in out["robots"].items() for x in o["exams"]] + [(old["high"]["robot"], out["robots"]["dog"]["gait"], None)]
            again = list(pool.map(exam, *zip(*jobs), [1] * len(jobs)))
            old["high"].update(again.pop())
            for o in out["robots"].values():
                o["exams"] = [again.pop(0) for _ in o["exams"]]
        out["limits"] = list(pool.map(carries, LIMITS))
    out["more"] = {n: body(w.load_robot(n)) for n in MORE}
    out["find"] = []
    for text in FIND:
        try:
            hits = w.find_servo(text)
            out["find"].append([text, hits, [w.servo(h["servo"]) for h in hits]])
        except w.Problem as e:
            out["find"].append([text, None, str(e)])
    if old:
        out.update({k: old[k] for k in ("steer", "search", "high")})
        for name, o in out["robots"].items():       # the gaits stay, the text of their sketches may have changed
            r = w.load_robot(name)
            o["sketch"] = w.sketch(r, o["gait"])
            if "steered" in o:
                o["steered"]["sketch"] = w.sketch(r, dict(o["gait"], drive=o["steered"]["drive"]))
            for x in o["exams"]:                    # and the numbers of their exams, but they are judged by today's rules
                x["result"].update(w.judge(w.Robot(r.source | dict(servo=x["servo"])) if x["servo"] else r, x["result"]))
                x["rows"] = w.exam_rows(x["result"])
        out["high"]["result"].update(w.judge(w.Robot(out["high"]["robot"]), out["high"]["result"]))
    else:
        trained(out, a.threads)
    rest(out)
    text = json.dumps(short(out), separators=(",", ":"))
    (HERE / "reference.json").write_text(text + "\n")
    print(f"reference.json: {len(text) / 1000:.0f} KB")


def steady(r, gait):
    """Does a start one billionth of a meter higher leave the walk as it was? If not, no other program can be expected to get the same numbers."""
    for rob, seconds in ((r, 10.0), (w.with_play(r, 2.0, fine=False), 5.0)):
        sim, st = w.Sim(rob, 1), np.tile(rob.start_state(), (2, 1))
        st[1, 3 + rob.fq] += 1e-9
        D = sim.run(w.as_batch(gait, 2), seconds, starts=st)["distance"]
        sim.close()
        if abs(D[1] - D[0]) > 1e-6:
            return False
    return True


def one(name, walks):
    """Everything about one built-in robot."""
    r = w.load_robot(name)
    rng = np.random.default_rng(5)
    o = body(r)
    S = w.seeds(r, len(r.feet) < 4, 3.0)
    o["seeds"] = [dict(label=lab, mode=lay.mode, dim=lay.dim, x=x, gait={k: lay.expand(x + .1, 3.0)[k][0] for k in ("off", "sin", "cos", "freq")}) for lab, lay, x in S[:3]]
    for seed in range(4):                     # the first gait that repeats itself
        gait = w.train(r, walks, len(r.feet) < 4, seed, 1, log=lambda s: None)
        if steady(r, gait):
            break
    gait.pop("history")
    o["gait"] = gait
    # the same walk in four settings
    world = dict(friction=.7, mass=rng.uniform(.85, 1.15, r.model.nbody).round(4), motor=rng.uniform(.8, 1, r.nu).round(4))

    def changed(m):
        m = m.__copy__()
        m.geom_friction[:, 0] = world["friction"]
        m.body_mass[:] *= world["mass"]
        m.body_inertia[:] *= world["mass"][:, None]
        m.actuator_forcerange[:] *= world["motor"][:, None]
        m.actuator_gainprm[:, 0] *= world["motor"]
        m.actuator_biasprm[:, 1] *= world["motor"]
        return m
    o["world"], o["runs"] = world, {}
    g = w.as_batch(gait)
    for key, rob, sec, k in (("ideal", r, 10.0, {}), ("world", r, 5.0, dict(models=[changed(r.model)], latency=np.array([2]))),
                             ("loose", w.with_play(r, 2.0, fine=False), 5.0, dict(latency=np.array([1]))), ("fine_loose", w.with_play(r, 2.0), 2.0, {}),
                             ("push", r, 4.0, dict(push={125: np.array([[.1, -.05]])}))):
        sim = w.Sim(rob, 1)
        o["runs"][key] = metrics(sim.run(g, sec, **k), sec, r)
        sim.close()
    o["power"] = w.power_plan(r, o["runs"]["ideal"]["amps"], o["runs"]["ideal"]["amps_max"])
    o["weights"] = w.weights(r)
    o["sketch"] = w.sketch(r, gait)
    if name in ("dog", "biped"):          # and one that can be steered
        steer = dict(back=.7, side=0.0 if name == "dog" else .35, turn=1.0, waves=rng.uniform(-.3, .3, (3, 5, r.nu)).round(4).tolist())
        o["steered"] = dict(drive=steer, sketch=w.sketch(r, dict(gait, drive=steer)))
    # steering: the basis (each change as its size and its product with a ramp), and a ride with a new command every second
    even, odd = w.steer_basis(r, gait)
    ramp = np.linspace(-1, 1, 5 * r.nu)
    o["basis"] = [[[np.linalg.norm(b), b.ravel() @ ramp] for b in B] for B in (even, odd)]
    ride = [[1, 0, 1, 1], [0, 1, 0, 1], [-.7, 0, 0, 1], [0, 0, 0, 0], [1, 0, -.5, 1]]
    sim = w.Sim(r, 1)
    g["D"] = np.stack([even[0], odd[0], odd[1]])[None]
    o["ride"] = dict(stick=ride, **metrics(sim.run(g, 5.0, drive=w.commands(np.repeat(np.array(ride, float), 50, 0)[:, None], 250)), 5.0, r))
    sim.close()
    L = w.live(r, gait)
    o["live"] = {k: L[k] for k in ("root", "fq", "fv", "yaw0", "height", "lift", "mass", "qpos", "lo", "hi", "qadr", "dadr", "amps", "idle", "volts", "balls", "ball")}
    meshes, st = [], np.tile(r.start_state(), (30, 1))
    sc = w.scene_robot(r, st, [], meshes)
    o["scene"] = {k: sc[k] for k in ("nb", "root", "geoms", "color")} | dict(feet=[f["name"] for f in sc["feet"]])
    o["exams"] = [exam(name, short(gait), sv, 1) for sv in [None, *SERVOS[name]]]
    print(name, "seed", seed, [x["result"]["verdict"] for x in o["exams"]], f"{o['runs']['ideal']['distance'] / 10:.2f} m/s", flush=True)
    return short(o)


def carries(what):
    """limits and quick_power of one body on one servo, and maybe with a supply that leaves only a share of its strength."""
    name, sv, strength = (*what, 1.0)[:3]
    src = w.load_robot(name).source
    legs = None if sv is None else [w.leg_length(src) * k for k in (.75, 1.3)]
    small, wrong = w.sized(src, sv, .1, .2)
    big, right = w.sized(src, sv, 5)
    return short(dict(robot=name, servo=sv, strength=strength, legs=legs, limits=w.limits(src, sv, legs, 1, strength=strength), power=w.quick_power(src, sv, 1), sized=[[small, wrong, w.Robot(small).mass], [big, right, w.Robot(big).mass]]))


def overlap():
    """The dog with boxes on its flanks, marking time with its thighs rolled into them: how deep do they sink?"""
    src = json.loads(json.dumps(w.load_robot("dog").source))
    src["body"].append(dict(shape="box", size=[.1, .16, .05], at=[.06, 0, -.03], mass=.05))
    r = w.Robot(src)
    swing = lambda n: dict(zip("012", (.1, .2 if n.endswith("L") == n.startswith("fore") else -.2, 0.0)))[n[-3]]
    gait = dict({k: [0.0] * r.nu for k in w.WAVES}, sin=[swing(n) for n in r.names], freq=1.2, fb=[[0.0] * 6] * r.nu)
    sim = w.Sim(r, 1)
    M = sim.run(w.as_batch(gait), 10.0, record=True)
    sim.close()
    return dict(robot=src, gait=gait, fell=bool(M["fell"][0]), overlaps=r.overlaps, sinks_in=w.sinks_in(r, M["states"][0]))


def searches(threads):
    """Short searches with the same random numbers. The first seed whose search repeats itself when every walk starts one billionth of a meter higher: the biped's often does
    not, and then no other program can be expected to get the same numbers."""
    def search(name, walks, seed, higher=0.0):
        r, start = w.load_robot(name), w.Robot.start_state

        def begin(self, q=None):
            s = start(self, q)
            s[3 + self.fq] += higher
            return s
        with unittest.mock.patch.object(w.Robot, "start_state", begin):
            return w.train(r, walks, name == "biped", seed, threads, log=lambda s: None)
    out = []
    with same_numbers():
        for name, walks in (("dog", 800), ("biped", 600), ("spider", 700)):
            for seed in range(3, 12):
                g, again = search(name, walks, seed), search(name, walks, seed, 1e-9)
                if max(abs(a[1] - b[1]) for a, b in zip(g["history"], again["history"])) < 1e-6:
                    break
            out.append(dict(robot=name, budget=walks, seed=seed, best=[h[1] for h in g["history"]], **{q: g[q] for q in ("idea", "evals", "score", "chosen", "freq", "sin", "off", "fb")}))
    return out


# two servos per leg that both swing forward and back, feet far apart: it learns to turn in a few rounds
FLAT = {"name": "flat", "servo": "MG90S", "body": [{"shape": "box", "size": [.16, .07, .035], "mass": .15}],
        "limbs": [{"name": n, "mirror": True, "at": [x, .04, 0], "links": [{"axis": "pitch", "to": [-.025, .03, -.03], "range": [-40, 40], "radius": .006},
                                                                          {"axis": "pitch", "to": [.025, .03, -.055], "range": [-40, 40], "radius": .005, "foot": {"shape": "sphere", "radius": .008}}]}
                  for n, x in (("fore", .06), ("hind", -.06))]}


def flat(threads):
    """Legs that cannot step sideways learn to turn in a third way."""
    r, keep, few = w.Robot(FLAT), dict(w.STEER), dict(back=1, turn=1, spot=10, both=8)
    with same_numbers():
        gait = short({k: v for k, v in w.train(r, 800, False, 3, threads, log=lambda s: None).items() if k in (*w.WAVES, "fb", "freq", "mode")})
        w.STEER.update(few)
        drive = w.learn_steering(r, gait, threads)
        w.STEER.update(keep)
    drive.pop("seconds")
    return dict(robot=FLAT, gait=gait, drive=drive, rounds=few)


def trained(out, threads):
    """Searches with the same random numbers, and the exam of a dog that is drawn higher."""
    dog = w.load_robot("dog")
    out["search"] = searches(threads)
    with same_numbers():
        drive = w.learn_steering(dog, short(out["robots"]["dog"]["gait"]), threads)
        drive.pop("seconds")
        two, keep = w.load_robot("biped"), dict(w.STEER)          # two legs learn it in another way; a few rounds are enough to see that it is the same
        w.STEER.update(back=2, turn=1)
        legs2 = w.learn_steering(two, short(out["robots"]["biped"]["gait"]), threads)
        w.STEER.update(keep)
        legs2.pop("seconds")
    out["steer"] = [dict(robot="dog", drive=drive, rounds={}), dict(robot="biped", drive=legs2, rounds=dict(back=2, turn=1)), flat(threads)]
    # the same dog drawn 20 cm higher: the frame of its trunk is on the floor now, and nothing may change
    high = json.loads(json.dumps(dog.source))
    for part in high["body"] + high["limbs"]:
        part["at"] = [*part.get("at", [0, 0, 0])[:2], part.get("at", [0, 0, 0])[2] + .2]
    out["high"] = dict(robot=high, body=body(w.Robot(high)), **exam(high, short(out["robots"]["dog"]["gait"]), None, threads))


def rest(out):
    """What needs no training: odd and wrong drawings, servos, sketches, verdicts."""
    dog, gait = w.load_robot("dog"), out["robots"]["dog"]["gait"]
    out["odd"] = dict(robot=ODD, body=body(w.Robot(ODD)))
    out["overlap"] = overlap()
    out["short"] = {n: w.short_list(w.load_robot(n), threads=1) for n in (*ROBOTS, "dog8", "spider12", "spotmicro")}      # which servos to try first
    # what a tested servo lifted, in words; the power plan on every servo; sketches for other servos and for a robot that is nothing like the six
    out["tests"] = []
    for name, says in TESTS:
        try:
            torque, words = w.servo_test(says, w.servo(name))
            out["tests"].append([name, says, torque, words])
        except w.Problem as e:
            out["tests"].append([name, says, None, str(e)])
    tested = dict(dog.source, servo_test="6 kg at 1 cm")
    r = w.Robot(tested)
    out["tested"] = dict(robot=tested, body=body(r), tested=r.tested, power=w.power_plan(r, 3.1, 7.7), idle=w.live(r, gait)["idle"], other=w.Robot(tested, servo_name="DS3218").stall)
    out["power"] = [[sv, [w.power_plan(w.Robot(dog.source, servo_name=sv), *amps) for amps in ((.8, 2.0), (5.0, 11.0))]] for sv in [*w.SERVOS, WEAK, WEAK | dict(volts=6), WEAK | dict(volts=6, amps=.1)]]
    out["sketches"], rng = [], np.random.default_rng(8)
    for src in (ODD, dict(dog.source, servo="STS3215"), dict(dog.source, servo="XL430-W250", name="dyna"), *(dict(json.loads((TOOL.parent.parent / f"robots/{n}.json").read_text()), travel="left") for n in ("biped", "spider"))):
        r = w.Robot(src)
        gait = dict({k: rng.uniform(-.4, .4, r.nu).round(4).tolist() for k in w.WAVES}, freq=1.37, fb=(rng.uniform(-1, 1, (r.nu, 6)).round(4) * (src is not ODD)).tolist())
        out["sketches"].append(dict(robot=src, gait=gait, sketch=w.sketch(r, gait)))
    rise = dict(from_floor=True, from_height=.4, slippery=1.0, grippy=1.0, slippery_weak=1.0, grippy_weak=1.0)
    stand = dict(held_no_grip=1.0, held_grip=1.0, held_no_grip_weak=1.0, held_grip_weak=1.0, load=dict(a=.1, b=.2), rise=rise)
    worlds = dict(worlds=100, walked=95, calm=99, fell=4, median_distance=1.9, worst_distance=.1)
    stop = dict(worlds=40, upright=39, again=39, creep=.01, turn_rate=None, fell_when=dict(walking=0, stopping=1, starting=0, turning=0))
    base = dict(distance_10s=2.0, speed=.2, drift=.1, length=.25, load=dict(a=.2, b=.3), fell=False, disturbed=worlds, fine_physics=dict(distance=1.9, fell=False),
                play={"2": .18, "4": .1}, trunk_drags=0, slip=.01, stand=stand, stop=stop, bumps=dict(height=.006, worlds=40, walked=38))
    out["judge"] = []
    for change in ({}, dict(fell=True), dict(distance_10s=.05, speed=.005), dict(distance_10s=-.5, speed=-.05, drift=3.0), dict(disturbed=worlds | dict(walked=40, calm=60, fell=55)),
                   dict(disturbed=worlds | dict(walked=30, calm=40, fell=70)), dict(disturbed=worlds | dict(walked=70, calm=100, fell=0)), dict(disturbed=worlds | dict(median_distance=.2)),
                   dict(disturbed=worlds | dict(median_distance=.11)), dict(disturbed=worlds | dict(median_distance=-.3)), dict(distance_10s=.3, speed=.03, length=.4), dict(fine_physics=dict(distance=.4, fell=False)),
                   dict(load=dict(a=.4, b=.455)), dict(load=dict(a=.4, b=.555)), dict(stand=stand | dict(load=dict(a=.37, b=.2))), dict(stand=stand | dict(load=dict(a=.37, b=.6))),
                   dict(stand=stand | dict(held_no_grip=.4)), dict(stand=stand | dict(held_no_grip=.4, held_grip=.3)), dict(stand=stand | dict(held_no_grip_weak=.5)),
                   dict(stand=stand | dict(rise=rise | dict(slippery=.5))), dict(stand=stand | dict(rise=rise | dict(grippy=.5, from_floor=False))), dict(stand=stand | dict(rise=rise | dict(slippery=.5, grippy=.5))),
                   dict(stand=stand | dict(rise=rise | dict(grippy_weak=.5))), dict(stand=stand | dict(rise=None)), dict(stop=None), dict(stop=stop | dict(upright=30, fell_when=dict(walking=1, stopping=2, starting=4, turning=3))),
                   dict(stop=stop | dict(again=20)), dict(stop=stop | dict(creep=.15)), dict(steering=dict(rides=64, upright=50)), dict(bumps=dict(height=.006, worlds=40, walked=20)), dict(trunk_drags=.2, slip=.3), dict(sinks_in=dict(parts=["base", "fore1_L"], deeper=.0074)), dict(sinks_in=dict(parts=["base", "fore1_L"], deeper=.002)),
                   dict(power=dict(ten_minutes=dict(grams=420)), weights=dict(trunk=.2), spare_kg=.15)):
        res = {**base, **change}
        out["judge"].append([res, w.judge(dog, res)])


if __name__ == "__main__":
    main()
