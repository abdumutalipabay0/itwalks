"""The bench for dog.py: puts the parts together, looks for what meets, slices, weighs, writes the files, takes the pictures. dog.py calls it; the numbers are over there."""
import hashlib
import json
import math
import re
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
for q in (HERE, HERE.parent / "skills/itwalks/scripts"):
    if str(q) not in sys.path:
        sys.path.insert(0, str(q))
from shapes import *  # noqa: E402,F403
from shapes import m3  # noqa: E402

LEGS = {"FL": (1, 1), "FR": (1, -1), "RL": (-1, 1), "RR": (-1, -1)}
DENSITY = {"PETG": 1.27, "TPU": 1.21}


class Item:
    """One thing in its place, in the frame of the link that carries it."""

    def __init__(self, name, shape, link, color, stuff="plastic", kind="buy", grams=0.0, way=(0, 0, 1), file=None, solid=None, step=""):
        self.name, self.shape, self.link, self.color, self.stuff, self.kind, self.grams, self.file, self.step = name, shape, link, color, stuff, kind, grams, file, step
        self.way = np.asarray(way, float)
        self.solid = shape if solid is None else solid          # what counts when we ask whether things meet

    def __repr__(self):
        return f"{self.link}: {self.name}"


def aim(d):
    """The matrix that turns -z (the way a screw goes in) to d."""
    d = -np.asarray(d, float) / np.linalg.norm(d)
    u = np.array([1., 0, 0]) if abs(d[0]) < .9 else np.array([0, 1., 0])
    u = u - (u @ d) * d
    u /= np.linalg.norm(u)
    return np.column_stack([u, np.cross(d, u), d])


def frames(d, pose=None, legs=LEGS):
    """link -> (matrix, place) with the body level at 0. pose: {"FL_knee": degrees from standing, ...}"""
    pose = pose or {}
    out = {"trunk": (np.eye(3), np.zeros(3))}
    for n, (sx, sy) in legs.items():
        R = turn("x", pose.get(n + "_roll", 0))
        t = np.array([sx * d.X, sy * d.Y0, 0.])
        out[n + "_hip"] = R, t
        t = t + R @ [0, sy * (d.HP + d.MID), 0]
        R = R @ turn("y", pose.get(n + "_thigh", 0))
        out[n + "_thigh"] = R, t
        t = t + R @ [d.KX, 0, d.KZ]
        R = R @ turn("y", pose.get(n + "_knee", 0))
        out[n + "_shin"] = R, t
    return out


def scene(items, F, apart=None, only=None):
    out = []
    for i in items:
        if only and not only(i):
            continue
        R, t = F[i.link]
        V, T = mesh(i.shape)
        e = apart(i) if apart else 0
        out.append(((V + e) @ R.T + t, T, i.color, i.stuff))
    return out


# ------------------------------------------------------------------ the slicer

def slicing(name, shape, of, walls, infill):
    """Grams and minutes from PrusaSlicer, remembered by the shape in print/sliced.json. Without a slicer: from the last slicing of a part of this name, by volume; else None."""
    import kit
    from tempfile import TemporaryDirectory
    V, F = mesh(shape)
    key = hashlib.sha1(V.round(3).tobytes() + F.tobytes() + f"{of}{walls}{infill}".encode()).hexdigest()[:16]
    store = HERE / "print" / "sliced.json"
    known = json.loads(store.read_text()) if store.exists() else {}
    if key in known:
        return known[key]
    program, cm3 = kit.slicer(), shape.volume() / 1000
    if not program:
        like = [v for v in known.values() if v["name"] == name]
        if not like:
            return None
        r = min(like, key=lambda v: abs(v["cm3"] - cm3))
        k = cm3 / r["cm3"]
        return dict(r, grams=round(r["grams"] * k, 2), minutes=round(r["minutes"] * k, 1), guessed=abs(k - 1) > .001)
    kit.SETTINGS.update({"perimeters": walls, "fill-density": f"{infill:.0%}", "temperature": 235 if of == "PETG" else 225, "bed-temperature": 80 if of == "PETG" else 50})
    kit.PLASTIC.update(DENSITY)
    with TemporaryDirectory() as tmp:
        f = Path(tmp) / "part.stl"
        save_stl(shape, f)
        r = kit.slice_file(f, of=of, program=program)
    known[key] = r = dict(name=name, cm3=round(cm3, 3), grams=r["grams"], minutes=r["minutes"])
    store.parent.mkdir(exist_ok=True)
    store.write_text(json.dumps(known, indent=1) + "\n")
    return r


# ------------------------------------------------------------------ what meets what

def lumps(items, skip=("insert",)):
    """link -> all that it carries, as one solid."""
    out = {}
    for i in items:
        if i.kind not in skip:
            out.setdefault(i.link, []).append(i.solid)
    return {k: join(v) for k, v in out.items()}


def shared(a, A, b, B, near=0.0):
    """mm3 that both take, in their places. near: count what comes closer than that too (slower)."""
    R, t = A[0].T @ B[0], A[0].T @ (B[1] - A[1])
    return a ^ place(b, R, t)


def rest(d, items):
    """Things that stand still beside each other and share space: [(mm3, thing, thing)]."""
    out = []
    by = {}
    for i in items:
        by.setdefault(i.link, []).append(i)
    for link, L in by.items():
        box_ = [np.array(i.solid.bounding_box()) for i in L]
        for a in range(len(L)):
            for b in range(a + 1, len(L)):
                pressed = 80 if "rubber" in (L[a].stuff, L[b].stuff) else .5                    # soft parts are pressed on
                if "insert" in (L[a].kind, L[b].kind) or (box_[a][:3] > box_[b][3:]).any() or (box_[b][:3] > box_[a][3:]).any():
                    continue
                v = (L[a].solid ^ L[b].solid).volume()
                if v > pressed:
                    out.append((round(v, 1), L[a], L[b]))
    return sorted(out, key=lambda x: -x[0])


def travel(d, items, legs=("FL", "RL"), step=(7, 10, 11)):
    """Every pose of the grid over the whole travel, roll x thigh x knee: -> {(link, link): [(mm3, pose)]}, number of poses."""
    L = lumps(items)
    bad, n = {}, 0

    def ask(a, b, F, pose):
        v = shared(L[a], F[a], L[b], F[b]).volume()
        if v > .5:
            bad.setdefault((a, b), []).append((round(v, 1), pose))
    span = lambda lo, hi, s: np.linspace(lo, hi, int(round((hi - lo) / s)) + 1)
    for g in legs:
        s = LEGS[g][1]
        for r in span(-d.ROLL, d.ROLL, step[0]):
            F = frames(d, {g + "_roll": r * s})
            ask("trunk", g + "_hip", F, (r,))
            for t in span(-d.SWING, d.SWING, step[1]):
                F = frames(d, {g + "_roll": r * s, g + "_thigh": t})
                ask("trunk", g + "_thigh", F, (r, t))
                if r == 0:
                    ask(g + "_hip", g + "_thigh", F, (r, t))
                for k in span(-d.FOLD, d.STRETCH, step[2]):
                    n += 1
                    F = frames(d, {g + "_roll": r * s, g + "_thigh": t, g + "_knee": k})
                    ask("trunk", g + "_shin", F, (r, t, k))
                    if r == 0:
                        ask(g + "_hip", g + "_shin", F, (r, t, k))
                        if t == 0:
                            ask(g + "_thigh", g + "_shin", F, (r, t, k))
    return bad, n


def who(d, items, pose, a, b):
    """Which things of two links meet in this pose: [(mm3, thing, thing)]."""
    F = frames(d, pose)
    A, B = [i for i in items if i.link == a and i.kind != "insert"], [i for i in items if i.link == b and i.kind != "insert"]
    out = []
    for i in A:
        for j in B:
            v = shared(i.solid, F[a], j.solid, F[b]).volume()
            if v > .2:
                out.append((round(v, 1), i, j))
    return sorted(out, key=lambda x: -x[0])


# ------------------------------------------------------------------ the print files

def bed(d, name, shape=None):
    """-> (the part as it lies on the bed, lowest point at 0; the matrix and the way that put it there)"""
    s = shape if shape is not None else d.printed(name)
    down = d.PRINT[name][2] if name in d.PRINT else "-z"
    R = {"-z": np.eye(3), "+z": turn("x", 180), "-x": turn("y", -90), "+x": turn("y", 90), "+y": turn("x", -90), "-y": turn("x", 90), "back": turn("y", -90 + d.LEANING)}[down]
    s = place(s, R)
    b = s.bounding_box()
    if max(b[3] - b[0], b[4] - b[1]) > 190:                                                     # a long one lies across the bed
        size = lambda a: max(np.ptp(mesh(s)[0][:, :2] @ turn("z", a)[:2, :2].T, axis=0))
        q = turn("z", min(range(0, 90, 5), key=size))
        R, s = q @ R, place(s, q)
        b = s.bounding_box()
    t = np.array([-(b[0] + b[3]) / 2, -(b[1] + b[4]) / 2, -b[2]])
    return s.translate(tuple(t)), R, t


def lying(d, name, shape=None):
    return bed(d, name, shape)[0]


def hangs(d, name, layer=.4):
    """What the printer lays into the air, layer by layer: steeper than 45 degrees and wider than two lines. -> [(mm across, height above the bed, what kind, box)], the widest first. bridge: held on two sides or more. ledge: on one side only. island: on none"""
    s, out = lying(d, name), []
    top = s.bounding_box()[5]
    under = s.slice(.05)
    for z in np.arange(layer, top - .01, layer):
        now = s.slice(float(z))
        for q in (now - under.offset(layer * 1.05 + .02, m3.JoinType.Miter)).decompose():
            if q.area() < 3 or not q.offset(-.55, m3.JoinType.Miter).area():
                continue
            x0, y0, x1, y1 = q.bounds()
            kind, wide = "island", max(x1 - x0, y1 - y0)
            ring_ = q.offset(.15, m3.JoinType.Miter) - q
            held = [c.bounds() for c in (ring_ ^ under.offset(layer * 1.05 + .03, m3.JoinType.Miter)).decompose()]
            if held:
                lo, hi = np.min([b[:2] for b in held], 0), np.max([b[2:] for b in held], 0)
                both_ = (hi - lo) > .8 * np.array([x1 - x0, y1 - y0])
                r = .1
                while q.offset(-r - .1, m3.JoinType.Miter).area() > 0:                             # half the way across
                    r += .1
                kind, wide = ("bridge", 2 * r) if both_.any() else ("ledge", min(x1 - x0, y1 - y0))
            out.append((round(float(wide), 1), round(float(z), 1), kind, tuple(round(float(v)) for v in (x0, y0, x1, y1))))
        under = now
    return sorted(out, reverse=True)


def weights(d):
    """file name -> dict(grams, minutes) from the slicer, else an estimate from the volume."""
    out = {}
    for name, (n, of, down, walls, infill) in d.PRINT.items():
        s = lying(d, name)
        out[name] = slicing(name, s, of, walls, infill) or dict(grams=round(s.volume() / 1000 * DENSITY[of] * .86, 1), minutes=round(s.volume() / 1000 * DENSITY[of] * .86 * 4.5, 1), guessed=True)
    return out


# ------------------------------------------------------------------ robot.xml and URDF

def links(d, items, W, payload=True):
    """link -> (grams, center of mass, inertia about it in g mm2) from every single thing."""
    P = {}
    for i in items:
        g = W[i.file]["grams"] if i.kind == "print" else i.grams
        if g:
            c, I = weigh(i.shape, g)
            P.setdefault(i.link, []).append((g, c, I))
    for name, g, at in d.LOOSE:
        P["trunk"].append((g, np.array(at, float), g * 900 * np.eye(3)))
    if payload and d.PAYLOAD:
        P["trunk"].append((d.PAYLOAD, np.array([0, 0, d.TOP + d.LID + 12.]), d.PAYLOAD * np.diag([300., 700, 900])))
    out = {}
    for k, L in P.items():
        g = sum(x[0] for x in L)
        c = sum(x[0] * x[1] for x in L) / g
        out[k] = g, c, sum(I + m * (((q - c) @ (q - c)) * np.eye(3) - np.outer(q - c, q - c)) for m, q, I in L)
    return out


SEEN = ("hull", "bay cover", "USB plug", "shoulder", "lid", "nose", "window", "tail", "back plate", "cap", "latch", "drawer", "fork", "thigh", "cover", "heel", "strip", "shin", "foot", "bumper", "axle M5x12", "roll servo", "hip servo", "knee servo")


def looks(items):
    """(link, color) -> one light mesh of what one sees from outside."""
    out = {}
    for i in items:
        if i.name in SEEN:
            out.setdefault((i.link, i.color), []).append(i.shape.simplify(.15))
    return {k: join(v) for k, v in out.items()}


def rgba(c):
    return " ".join(f"{int(c[i:i + 2], 16) / 255:.3g}" for i in (1, 3, 5)) + " 1"


def model(d, items, W, folder):
    """robot.xml for MuJoCo and itwalks, and robot.urdf. Real weights, light meshes; simple shapes touch the floor and each other."""
    folder = Path(folder)
    (folder / "mesh").mkdir(parents=True, exist_ok=True)
    for old in (folder / "mesh").glob("*.stl"):
        old.unlink()
    L, look, mm = links(d, items, W), looks(items), lambda v: " ".join(f"{x / 1000:.6g}" for x in v)
    assets, geoms, urdf = [], {}, {}
    for (link, color), s in look.items():
        n = f"{link}_{[c for l, c in look if l == link].index(color)}"
        save_stl(s, folder / "mesh" / (n + ".stl"))
        assets.append(f'<mesh name="{n}" file="{n}.stl" scale=".001 .001 .001" inertia="shell"/>')
        geoms.setdefault(link, []).append(f'<geom type="mesh" mesh="{n}" rgba="{rgba(color)}" mass="0" contype="0" conaffinity="0" group="2"/>')
        urdf.setdefault(link, []).append(f'<visual><geometry><mesh filename="mesh/{n}.stl" scale="0.001 0.001 0.001"/></geometry><material name="{color}"><color rgba="{rgba(color)}"/></material></visual>')

    def touch(link, kind, name="", **k):
        geoms.setdefault(link, []).append(f'<geom {name} type="{kind}" ' + " ".join(f'{a}="{b}"' for a, b in k.items()) + ' mass="0" group="3"/>')
    if d.PAYLOAD:
        geoms["trunk"].append(f'<geom type="box" pos="{mm((0, 0, d.TOP + d.LID + 9))}" size="{mm((40, 27, 9))}" rgba=".5 .52 .55 1" mass="0" contype="0" conaffinity="0" group="2"/>')
    for lo, hi in (((-d.END, -d.HALF, -7), (d.NOSE, d.HALF, d.TOP + d.LID)), ((-d.END + 3, -22, d.BELLY), (d.PLATE + 6, 22, -7))):
        lo, hi = np.array(lo, float), np.array(hi, float)
        touch("trunk", "box", pos=mm((lo + hi) / 2), size=mm((hi - lo) / 2))
        urdf["trunk"].append(f'<collision><origin xyz="{mm((lo + hi) / 2)}"/><geometry><box size="{mm(hi - lo)}"/></geometry></collision>')
    order, body, text = [], {}, {}
    for n, (sx, sy) in LEGS.items():
        K, F = np.array([d.KX, 0, d.KZ]), np.array([-d.KX, 0, d.FZ])
        a, b = K * .18, K * .92
        o = d.HP + d.OUT + d.GAP + d.CAP
        touch(n + "_hip", "box", pos=mm((0, sy * (o - 5) / 2, 31)), size=mm((14, (o - 15) / 2, 6)))
        touch(n + "_hip", "cylinder", fromto=f"{mm((0, sy * (d.HP + d.OUT + d.GAP), 0))} {mm((0, sy * (d.HP + d.OUT + d.GAP + d.CAP + d.RIM), 0))}", size=".0124")
        touch(n + "_shin", "cylinder", fromto=f"{mm((0, sy * (d.OUT + d.GAP - d.MID), 0))} {mm((0, sy * (d.OUT + d.GAP + d.CAP + d.RIM - d.MID), 0))}", size=".0124")
        touch(n + "_thigh", "capsule", fromto=f"{mm(a)} {mm(b)}", size=".014")
        touch(n + "_shin", "capsule", fromto=f"{mm(F * .35)} {mm(F * .85)}", size=".008")
        touch(n + "_shin", "sphere", name=f'name="{n}_foot"', pos=mm(F), size=f"{d.FOOT / 1000:g}", rgba=rgba(d.BLACK))
        urdf[n + "_shin"].append(f'<collision><origin xyz="{mm(F)}"/><geometry><sphere radius="{d.FOOT / 1000:g}"/></geometry></collision>')
        order += [(n + "_hip", "trunk", (sx * d.X, sy * d.Y0, 0), n + "_roll", "1 0 0", (-d.ROLL, d.ROLL)), (n + "_thigh", n + "_hip", (0, sy * (d.HP + d.MID), 0), n + "_thigh", "0 1 0", (-d.SWING, d.SWING)),
                  (n + "_shin", n + "_thigh", K, n + "_knee", "0 1 0", (-d.FOLD, d.STRETCH))]

    def inertial(k):
        g, c, I = L[k]
        q = I * 1e-9
        return g, c, q
    for k in L:
        g, c, q = inertial(k)
        body[k] = f'<inertial pos="{mm(c)}" mass="{g / 1000:.5g}" fullinertia="{q[0, 0]:.5g} {q[1, 1]:.5g} {q[2, 2]:.5g} {q[0, 1]:.5g} {q[0, 2]:.5g} {q[1, 2]:.5g}"/>\n' + "\n".join(geoms[k])
        text[k] = f'<link name="{k}">\n<inertial><origin xyz="{mm(c)}"/><mass value="{g / 1000:.5g}"/><inertia ixx="{q[0, 0]:.5g}" iyy="{q[1, 1]:.5g}" izz="{q[2, 2]:.5g}" ixy="{q[0, 1]:.5g}" ixz="{q[0, 2]:.5g}" iyz="{q[1, 2]:.5g}"/></inertial>\n' + "\n".join(urdf[k]) + "\n</link>"

    def nest(k):
        kids = ""
        for link, on, at, joint, axis, (lo, hi) in order:
            if on == k:
                kids += f'<body name="{link}" pos="{mm(at)}">\n<joint name="{joint}" axis="{axis}" range="{lo:g} {hi:g}"/>\n{nest(link)}</body>\n'
        return body[k] + "\n" + kids
    name = "dog-" + d.SERVO
    act = "".join(f'<position name="{o[3]}" joint="{o[3]}" kp="10"/>\n' for o in order)
    (folder / "robot.xml").write_text(f'''<mujoco model="{name}">
<!-- Written by dog.py. Weights: what the slicer says for the printed parts, data sheets for the rest, {d.PAYLOAD:g} g payload on top. Joint 0 = standing. -->
<compiler angle="degree" meshdir="mesh"/>
<custom>
<!-- For the program on the board: it lies down after so many seconds without a command; its horns go on with the jig. -->
<numeric name="rest_after" data="{d.REST:g}"/>
<numeric name="horn_jig" data="1"/>
<!-- What the phone calls them: roll, as on the jig and in the guide. The shoulder is a printed part here. -->
{chr(10).join(f'<text name="{n}_roll" data="{"front" if n[0] == "F" else "back"} {"left" if n[1] == "L" else "right"} roll"/>' for n in LEGS)}
</custom>
<asset>
{chr(10).join(assets)}
</asset>
<worldbody>
<body name="trunk" pos="0 0 {d.STAND / 1000:.5g}">
<freejoint name="free"/>
{nest("trunk")}</body>
</worldbody>
<actuator>
{act}</actuator>
</mujoco>
''')
    from itwalks_core.servos import servo
    q = servo(d.SERVO)
    effort, speed = q["torque"], q["speed"]
    J = "\n".join(f'<joint name="{joint}" type="revolute"><parent link="{on}"/><child link="{link}"/><origin xyz="{mm(at)}"/><axis xyz="{axis}"/><limit lower="{math.radians(lo):.5g}" upper="{math.radians(hi):.5g}" effort="{effort:.3g}" velocity="{speed:.3g}"/></joint>'
                  for link, on, at, joint, axis, (lo, hi) in order)
    (folder / "robot.urdf").write_text(f'<?xml version="1.0"?>\n<!-- Written by dog.py. The same robot as robot.xml. -->\n<robot name="{name}">\n' + "\n".join(text[k] for k in text) + "\n" + J + "\n</robot>\n")
    return L


# ------------------------------------------------------------------ can it be put together?

def wiggle(moving, still, R, planes, middle, step=.4, turn_=1.0, tilt=40, far=45, side=9, eps=.25, limit=400000):
    """Looks for the way of a servo past the plates under its ears: out, along and tilted, all in one plane. R turns the drawing so that out is x, along is y; planes: at these heights the outlines are compared.
    -> the poses [(mm out, mm along, degrees)] from its place to outside, or None. Backwards it is the way in."""
    from heapq import heappop, heappush
    cut = lambda s: [place(s, R).slice(w) for w in planes]
    A, B = [c.translate((-middle[0], -middle[1])) for c in cut(moving)], cut(still)
    T = np.arange(-int(tilt / turn_), int(tilt / turn_) + 1) * turn_
    known = {}

    def free(p):
        if p not in known:
            known[p] = all((a.rotate(float(T[p[2]])).translate((middle[0] + p[0] * step, middle[1] + p[1] * step)) ^ b).area() <= eps for a, b in zip(A, B))
        return known[p]
    n, start = int(far / step), (0, 0, int(tilt / turn_))
    came, cost, heap = {start: None}, {start: 0}, [(n, 0, start)]
    moves = [(a, b, c) for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1) if (a, b, c) != (0, 0, 0)]
    while heap and len(known) < limit:
        _, g, p = heappop(heap)
        if p[0] >= n:
            out = []
            while p:
                out.append((round(p[0] * step, 1), round(p[1] * step, 1), float(T[p[2]])))
                p = came[p]
            return out[::-1]
        if g > cost[p]:
            continue
        for a, b, c in moves:
            r = (p[0] + a, p[1] + b, p[2] + c)
            if r[0] < 0 or abs(r[1] * step) > side or not 0 <= r[2] < len(T):
                continue
            w = g + 1 + .2 * (abs(b) + abs(c))
            if w < cost.get(r, 1e9) and free(r):
                cost[r], came[r] = w, p
                heappush(heap, (w + n - r[0], w, r))
    return None


def slide(moving, still, ways, step=1.0, eps=.6):
    """Moves it out along straight lines [(direction, mm), ...] -> None if the way is free, else (mm on the way, mm3 in the way)."""
    at, gone = np.zeros(3), 0.0
    for d, far in ways:
        d = np.asarray(d, float) / np.linalg.norm(d)
        for s in np.arange(step, far + step / 2, step):
            v = (moving.translate(tuple(at + d * s)) ^ still).volume()
            if v > eps:
                return round(gone + s, 1), round(v, 1)
        at, gone = at + d * far, gone + far
    return None


def order(d, items, say=print):
    """Plays the building guide backwards on the drawing: every thing leaves by the way on which it came in, every screwdriver finds its screw. Front left leg and body; the other legs are the same or mirrored. -> True if nothing is in the way"""
    straight = frames(d, {"FL_thigh": -d.TILT})
    home = frames(d)
    pick = lambda link, *names: [i for i in items if i.link == link and (not names or i.name in names)]
    lump = lambda L, F=home: join([place(i.solid, *F[i.link]) for i in L if i.kind != "insert"])
    ok = [True]

    def report(what, bad):
        ok[0] &= bad is None
        say(f"  {'free' if bad is None else 'BLOCKED after %g mm, %g mm3' % bad:32s} {what}")

    def driver(what, screws, still, F=home, thick=1.75, long=70):
        bad = 0 if screws else 999
        for i in screws:
            R, t = F[i.link]
            w = R @ i.way / np.linalg.norm(i.way)
            V = mesh(i.shape)[0] @ R.T + t
            c = (V.min(0) + V.max(0)) / 2
            top = ((V - c) @ w).max()
            bad = max(bad, (cyl(c + w * top, c + w * (top + long), thick) ^ still).volume())
        report(f"screwdriver: {what} ({len(screws)})", None if bad < .5 else (0, round(bad, 1)))
    sorts = ("screw M3x8", "washer M3 6 mm", "washer M3 7 mm")
    leg = pick("FL_hip") + pick("FL_thigh") + pick("FL_shin")
    rings = [i for i in leg if i.name == "bumper"]
    soft = [i for i in leg if i.name in ("cover", "strip", "heel")]
    leg = [i for i in leg if i.name not in ("bumper", "cover", "strip", "heel")]
    thigh, hip, shin = ([i for i in leg if i.link == "FL_" + k] for k in ("thigh", "hip", "shin"))
    y, x, z = np.eye(3)[1], np.eye(3)[0], np.eye(3)[2]
    T = pick("FL_thigh", "thigh")
    report("both bearings into the thigh, from outside", slide(lump(pick("FL_thigh", "bearing 625ZZ")), lump(T), [(y, 20)]))
    box_, sv = d.thigh(), d.servo() + d.horn()
    up, down = d.TO_BODY["up"], d.TO_BODY["down"]
    look_, slabs = np.array([[0, -1, 0], [0, 0, 1], [-1, 0, 0.]]), (.01, d.S.W / 2 - .3)
    a, b = place(sv, up), place(sv, down, (0, 0, -d.L1))
    for word, m, o, c in (("hip servo", a, b, (-30, -10)), ("knee servo", b, a, (-30, 10 - d.L1))):
        w = wiggle(m, box_ + o, look_, slabs, c)
        say(f"  {'free, tilted by up to %.0f degrees' % max(abs(q[2]) for q in w) if w else 'BLOCKED':32s} {word} into the thigh, the end with the cable first, horn on, the other servo in its place")
        ok[0] &= bool(w)
    r = place(sv, np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0.]]), (d.X + d.BACK, d.Y0, 0))
    w = wiggle(r, d.hull(), np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]]), (-d.Y0 + .01, -d.Y0 + d.S.W / 2 - .3), (85, 10))
    say(f"  {'free, tilted by up to %.0f degrees' % max(abs(q[2]) for q in w) if w else 'BLOCKED':32s} roll servo into the hull, from the front, horn on")
    ok[0] &= bool(w)
    driver("ears of both servos in the thigh", pick("FL_thigh", "screw M3x8"), lump(thigh))
    R = turn("y", d.TILT)
    pressed = lambda i, by: place(i.solid, *home[i.link]).translate(tuple(np.array(by, float)))
    for i in soft:                                                                              # they click: looked at from half a millimetre before that
        if i.name == "heel":
            report("heel, from below", slide(pressed(i, R @ [0, 0, -1.7]), lump(thigh), [(R @ [0, 0, -1.], 30)]))
        elif i.name == "cover":
            report("cover between the servos, from the inside", slide(pressed(i, (0, -1.5, 0)), lump(thigh), [(-y, 30)]))
        else:
            report("strip over the cables, from above", slide(pressed(i, R @ [0, 0, 2.5]), lump(thigh), [(R @ [0, 0, 1.], 30)]))
    thigh += soft
    hh = pick("FL_hip", "horn")
    fork_ = pick("FL_hip", "fork")
    report("fork over the thigh, the horn runs in its groove", slide(lump(fork_, straight), lump(thigh + hh, straight), [(z, 60)]))
    outer, inner = [i for i in pick("FL_hip", *sorts) if abs(i.way[1]) > .5], [i for i in pick("FL_hip", *sorts) if abs(i.way[0]) > .5]
    done = thigh + fork_ + hh
    for i in [i for i in outer if i.kind == "screw"]:
        report("one horn screw of the hip with its washer, through the hub", slide(lump([i, *[q for q in outer if q.kind == "washer" and np.linalg.norm(np.array(q.shape.bounding_box()[:3]) - np.array(i.shape.bounding_box()[:3])) < 7]]), lump(done), [(-y, 60)]))
    driver("horn of the hip servo, through the window in the hub", [i for i in outer if i.kind == "screw"], lump(done))
    report("axle of the hip", slide(lump(pick("FL_hip", "axle M5x12")), lump(done), [(y, 30)]))
    done = thigh + hip
    kh = pick("FL_shin", "horn")
    s = turn("y", d.LEAN) @ -z
    report("shin over the knee, the horn runs in its groove", slide(lump(pick("FL_shin", "shin")), lump(done + kh), [(s, 60)]))
    ks = [i for i in pick("FL_shin", *sorts)]
    report("horn screws of the knee with their washers", slide(lump(ks), lump(done + pick("FL_shin", "shin") + kh), [(-y, 40)]))
    driver("horn of the knee servo", [i for i in ks if i.kind == "screw"], lump(done + shin))
    driver("axles of hip and knee", pick("FL_hip", "axle M5x12") + pick("FL_shin", "axle M5x12"), lump(leg + rings), thick=2.2)
    report("the soft rings, last", slide(lump(rings).translate((0, 4, 0)), lump(leg), [(y, 30)]))
    for i in [i for i in inner if i.kind == "screw"]:
        report("one screw for the roll horn with its washer, laid into the hub by hand", slide(lump([i]), lump(fork_ + outer), [(x, 12), (-y, 45)]))
    base = pick("trunk", "hull", "roll servo") + [i for i in pick("trunk", *sorts) if abs(i.way[0]) > .5 and d.HX - 8 < min(abs(i.shape.bounding_box()[0]), abs(i.shape.bounding_box()[3])) < d.HX + 4]
    rh = pick("FL_hip", "roll horn")
    driver("ears of the roll servos", [i for i in base if i.kind == "screw" and i.way[0] > .5], lump(base))
    moving = [i for i in leg if i not in rh]
    report("the whole leg onto the horn of the roll servo", slide(lump(moving), lump(base + rh), [(x, 45)]))
    driver("roll horn, through the four channels of the axle", [i for i in inner if i.kind == "screw"], lump(leg + base), thick=1.6, long=90)
    front = lambda L: [i for i in L if i.shape.bounding_box()[3] > 0 and i.shape.bounding_box()[0] > 0]
    back_ = lambda L: [i for i in L if i.shape.bounding_box()[3] < 0]
    sh = front(pick("trunk", "shoulder", "bearing 6704"))
    both_ = [i for n in ("FL", "FR") for k in ("hip", "thigh", "shin") for i in pick(f"{n}_{k}") if i.name != "bumper"]
    report("bay covers, before the shoulder, from above", slide(lump(front(pick("trunk", "bay cover"))), lump(both_ + base), [(z, 70)]))
    base += pick("trunk", "bay cover")
    report("shoulder with its two bearings over both axles", slide(lump(sh), lump(both_ + base), [(x, 80)]))
    driver("shoulder", front(pick("trunk", "screw M3x12")), lump(both_ + base + sh), long=95)
    tray = pick("trunk", "tray", "pins", "plugs", *[n for n in d.BOARDS])
    rear = [i for i in items if i.link[:2] in ("RL", "RR") and i.name != "bumper"]
    report("rear shoulder with its bearings, the fuse and the plug pair tied in, over both axles", slide(lump(back_(pick("trunk", "shoulder", "bearing 6704")) + pick("trunk", "fuse", "plug pair")), lump(rear + base), [(-x, 80)]))
    report("tray with all boards from above", slide(lump(tray), lump(base + pick("trunk", "shoulder", "fuse", "plug pair")), [(z, 70)]))
    ts = [i for i in pick("trunk", "screw M3x8") if abs(i.shape.bounding_box()[2] - (d.FLOOR - 8)) < .3]
    driver("tray", ts, lump(tray + base))
    body = base + pick("trunk", "shoulder") + tray + ts
    third = pick("trunk", "regulator 3")
    n, w_ = pick("trunk", "nose"), pick("trunk", "window")
    cs = [i for i in pick("trunk", "screw M3x8") if abs(i.way[0]) > .5 and abs(max(abs(i.shape.bounding_box()[0]), abs(i.shape.bounding_box()[3])) - (d.PLATE + 6.2)) < .2]
    report("nose", slide(lump(n), lump(body + both_ + sh + third), [(x, 40)]))
    driver("nose, through the opening of the window", [i for i in cs if i.way[0] > 0], lump(n + body + both_ + third), thick=2.75)
    outer_ = lambda i, s: Item(i.name, None, "trunk", "", solid=i.solid ^ box((s * (d.NOSE if s > 0 else d.END) - s * 2.75, -99, -99), (s * 999, 99, 99)))          # its springs give way
    report("window, clicks in from outside", slide(lump([outer_(w_[0], 1)]), lump(n + cs + third), [(x, 30)]))
    t_, plug, bp = pick("trunk", "tail"), pick("trunk", "battery plug"), pick("trunk", "back plate")
    report("battery plug into the tail, from outside", slide(lump(plug), lump(t_), [(-x, 30)]))
    driver("battery plug", [i for i in pick("trunk", "screw M3x8") if abs(i.shape.bounding_box()[1] + i.shape.bounding_box()[4]) > 15 and abs(i.way[0]) > .5 and i.shape.bounding_box()[0] < -d.PLATE and i not in cs and i.shape.bounding_box()[2] > 10], lump(t_ + plug))
    report("tail with its plug", slide(lump(t_ + plug + pick("trunk", "nut M3")), lump(body + pick("trunk", "fuse", "plug pair")), [(-x, 40)]))
    driver("tail", [i for i in cs if i.way[0] < 0], lump(t_ + plug + body + [i for i in items if i.link[:2] in ("RL", "RR")]))
    report("black plate behind, clicks in from outside", slide(lump([outer_(bp[0], -1)]), lump(t_ + plug + cs), [(-x, 30)]))
    report("lid", slide(lump(pick("trunk", "lid")), lump(body + n + t_ + pick("trunk", "bay cover")), [(z, 40)]))
    ls = [i for i in pick("trunk", "screw M3x8") if i.way[2] > .5 and i not in ts]
    driver("lid", ls, lump(body + pick("trunk", "lid")))
    pack = pick("trunk", "drawer", "stop", "battery")
    report("battery drawer with the battery, from behind", slide(lump(pack), lump(body + t_ + plug), [(-x, 235)], step=3))
    lat = pick("trunk", "latch")
    aside = [Item("latch", None, "trunk", "", solid=turned(d, lat[0].solid, a)) for a in (30, 60, 90)]
    report("latch, turned aside and back", None if max((lump([i]) ^ lump(t_ + plug + bp + pack)).volume() for i in aside) < .6 else (0, 9))
    report("the drawer past the latch when it is aside", slide(lump(pack), lump(aside[2:]), [(-x, 60)], step=3))
    p = lump(pack)
    for word, by, stop in (("into the body: the tail stops it", 1, t_), ("out: the latch stops it", -1, lat)):
        v = (p.translate((by, 0, 0)) ^ lump(stop)).volume()
        ok[0] &= v > 3
        say(f"  {'held' if v > 3 else 'NOT HELD':32s} battery drawer, 1 mm {word}")
    say("Tightened again on the finished dog. What has to come off for each screw of a horn:")
    all_ = [i for i in items if i.kind != "insert"]
    own = lambda i, F=home: place(i.solid, *F[i.link])
    lift = frames(d, {"FL_roll": d.ROLL})
    for word, screws, thick, off in (("knee", [i for i in ks if i.kind == "screw"], 1.75, ()), ("axles of hip and knee", pick("FL_hip", "axle M5x12") + pick("FL_shin", "axle M5x12"), 2.2, ()),
                                     ("roll", [i for i in inner if i.kind == "screw"], 1.6, ("window", "nose")), ("hip", [i for i in outer if i.kind == "screw"], 1.75, ("window", "nose", "shoulder"))):
        rest_ = [i for i in all_ if not (i.link == "trunk" and i.name in ("nose", "window", "USB plug") and i.name in off) and not ("shoulder" in off and i.link == "trunk" and i in front(pick("trunk", "shoulder", "bearing 6704", "screw M3x12")))]
        rest_ = [i for i in rest_ if not (off and i in cs)]
        still = lump([i for i in rest_ if i.link[:2] in ("FL", "tr")])
        worst = 0
        for i in screws:
            w = home[i.link][0] @ i.way / np.linalg.norm(i.way)
            V = mesh(own(i))[0]
            c = (V.min(0) + V.max(0)) / 2
            top = ((V - c) @ w).max()
            worst = max(worst, (cyl(c + w * top, c + w * (top + (26 if word == "hip" else 60)), thick) ^ still).volume())
        ok[0] &= worst < .5
        say(f"  {'free' if worst < .5 else f'BLOCKED, {worst:.0f} mm3':32s} {word}: {'nothing' if not off else ', '.join(off)}")
    return ok[0]


def turned(d, latch, a):
    """The latch of the finished dog, turned aside by a degrees about its screw."""
    y, z = d.LATCH[:2]
    return place(latch.translate((0, -y, -z)), turn("x", -a), (-.0, y, z))


def inserts(d, items, say=print, least={"insert M5": 2.6, None: 1.6}):
    """Every heat-set insert: how much plastic stands around it, and does a soldering iron get there while the part is still alone. The iron: tip 4 mm, 8 long; barrel 6.6 mm, up to 38; handle 20 mm."""
    prints = [i for i in items if i.kind == "print"]
    thin, shut, seen = {}, [], 0
    for i in items:
        if i.kind != "insert" or i.link not in ("trunk", "FL_hip", "FL_thigh", "FL_shin"):
            continue
        w = i.way / np.linalg.norm(i.way)
        V = mesh(i.shape)[0]
        c = (V.min(0) + V.max(0)) / 2
        s = (V - c) @ w
        r, long = np.linalg.norm((V - c) - np.outer(s, w), axis=1).max(), s.max() - s.min()
        u = np.cross(w, [1, 0, 0] if abs(w[0]) < .9 else [0, 1, 0])
        u = u / np.linalg.norm(u)
        q_ = (d.INSERT5 if i.name == "insert M5" else d.INSERT3)[0] / 2                          # the drawing counts from the edge of the hole
        v, collar = np.cross(w, u), cyl(c - w * long / 2, c + w * long / 2, r + .8)
        host = max((q for q in prints if q.link == i.link), key=lambda q: (q.shape ^ collar).volume())
        a = np.radians(np.arange(0, 360, 10))
        far = r + np.arange(.15, 3.5, .05)                                                      # from .15 on: the roof of a lying hole is cut flat, a little outside of its circle
        ring_ = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
        P = np.array([c + w * long * f + q * e for f in (.4, .2, 0, -.2, -.4) for e in ring_ for q in far])
        on = (np.array(host.shape.winding_number(P)) != 0).reshape(-1, len(far))
        wall = np.where(on.all(1), 3.4, np.argmin(on, 1) * .05 + .1).min() + r - q_
        thin[host.name, i.name] = min(thin.get((host.name, i.name), 9), round(float(wall), 2))
        top = c + w * long / 2
        iron = cyl(top + w * .5, top + w * 8, 2) + cyl(top + w * 8, top + w * 38, 3.3) + cyl(top + w * 38, top + w * 160, 10)
        if (iron ^ host.shape).volume() > .5:
            shut.append((host.name, i.name, tuple(c.round(0))))
        seen += 1
    k = min((q for q in thin if q[1] != "insert M5"), key=thin.get)
    five = min(v for q, v in thin.items() if q[1] == "insert M5")
    bad = {q: v for q, v in thin.items() if v < least.get(q[1], least[None]) - .02}
    say(f"Inserts: {seen} looked at, the thinnest plastic around a hole is {thin[k]:.1f} mm for M3 ({k[0]}), {five:.1f} mm for M5{'' if not bad else f'. TOO THIN: {bad}'}. The drawing of CNC Kitchen asks for 1.6 and 2.6")
    say(f"Soldering iron: {'reaches every insert straight' if not shut else f'does not reach {shut}'}")
    return not bad and not shut


def gauge_works(d, items, say=print):
    """The gauge has to go on when hip and knee are right, and must not when one of them is 1 degree off."""
    parts, g = [i for i in items if i.link in ("FL_hip", "FL_thigh", "FL_shin") and i.name != "bumper" and i.kind != "insert"], d.gauge().translate((d.X, d.Y0, 0))
    out = []
    for hip, knee in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
        F = frames(d, {"FL_thigh": hip, "FL_knee": d.MIDDLE["knee"] + knee})
        out.append(sum((g ^ place(i.solid, *F[i.link])).volume() for i in parts))
    ok = out[0] < .05 and min(out[1:]) > .1
    say(f"Gauge: {'goes on in the middle pose, and not with hip or knee 1 degree off' if ok else f'DOES NOT WORK, mm3 in the way: {np.round(out, 2)}'}")
    return ok


# ------------------------------------------------------------------ files

def usable(d):
    """So much of the bed is for parts: 196 of 210. On a small printer they may come nearer to the edge."""
    return d.BED - (14 if d.BED >= 210 else 6)


def too_large(d):
    """{part: (mm, mm)} of those that lie on this bed in no way"""
    out, most = {}, usable(d) - 4
    for name in d.PRINT:
        V = mesh(lying(d, name))[0][:, :2]
        if min(max(np.ptp(V @ turn("z", a)[:2, :2].T, axis=0)) for a in range(0, 180, 15)) > most + .5:
            out[name] = tuple(int(round(v)) for v in np.ptp(V, axis=0))
    return out


def nest(shapes, names, bed_=196, room=4, c=2.0):
    """Lays the outlines of the parts into each other: -> beds, each [(name, x, y, degrees)], 0 = middle of the bed. The largest first, each as far down and left as it goes; then all together into the middle. 196: a bed of 210 with 7 mm left at every edge"""
    n = int(bed_ // c)
    size = 2 * n
    masks = {}
    for k in set(names):
        for a in (0, 90, 180, 270, *range(15, 180, 15)):
            if a % 90 and k in masks:                                                           # it lies slanted only if it fits in no other way
                break
            q = place(shapes[k], turn("z", a)).project().simplify(.2).offset(room / 2, m3.JoinType.Square)
            x0, y0, x1, y1 = q.bounds()
            w, h = int(np.ceil((x1 - x0) / c)), int(np.ceil((y1 - y0) / c))
            if w > n or h > n:
                continue
            gx, gy = np.meshgrid(x0 + (np.arange(w) + .5) * c, y0 + (np.arange(h) + .5) * c)
            inside = np.zeros(gx.shape, bool)
            for p in q.to_polygons():
                p = np.asarray(p)
                for (ax, ay), (bx, by) in zip(p, np.roll(p, -1, 0)):
                    if ay != by:
                        inside ^= ((ay > gy) != (by > gy)) & (gx < (bx - ax) * (gy - ay) / (by - ay) + ax)
            inside = inside | np.pad(inside, 1)[2:, 1:-1] | np.pad(inside, 1)[:-2, 1:-1] | np.pad(inside, 1)[1:-1, 2:] | np.pad(inside, 1)[1:-1, :-2]
            masks.setdefault(k, []).append((a, inside, np.fft.rfft2(inside[::-1, ::-1], (size, size)), x0, y0))
    beds, none = [], [k for k in set(names) if k not in masks]
    if none:
        raise SystemExit(f"{none[0]} does not fit on the bed")
    for k in sorted(names, key=lambda k: -max(m.sum() for _, m, *_ in masks[k])):
        for used, on in [*beds, (np.zeros((n, n), bool), [])]:
            best = None
            F = np.fft.rfft2(used, (size, size))
            for a, m, G, x0, y0 in masks[k]:
                h, w = m.shape
                if h > n or w > n:
                    continue
                hit = np.fft.irfft2(F * G, (size, size))[h - 1:n, w - 1:n] > .5
                free = np.argwhere(~hit)
                if len(free):
                    y, x = free[np.argmin((free[:, 0] + h) * 3 + free[:, 1] + w)]
                    score = (y + h) * 3 + x + w
                    if best is None or score < best[0]:
                        best = score, y, x, a, m, x0, y0
            if best:
                _, y, x, a, m, x0, y0 = best
                used[y:y + m.shape[0], x:x + m.shape[1]] |= m
                on.append((k, x * c - x0 - bed_ / 2, y * c - y0 - bed_ / 2, a))
                if not any(u is used for u, _ in beds):
                    beds.append((used, on))
                break
        else:
            raise SystemExit(f"{k} does not fit on the bed")
    out = []
    for _, on in beds:
        b = np.array([place(shapes[k], turn("z", a), (x, y, 0)).bounding_box() for k, x, y, a in on])
        mx, my = (b[:, 0].min() + b[:, 3].max()) / 2, (b[:, 1].min() + b[:, 4].max()) / 2
        out.append([(k, x - mx, y - my, a) for k, x, y, a in on])
    return out


def three_mf(path, things, brim={}, mid=110):
    """One bed as 3MF, with walls and infill for each part: PrusaSlicer and its family read them. things: [(name, solid in its place, walls, infill)], 0 in the middle of the bed, mid mm from its edges"""
    import zipfile
    objects, build, config = [], [], []
    for k, (name, s, walls, infill) in enumerate(things, 1):
        V, F = mesh(s)
        objects.append(f'<object id="{k}" type="model"><mesh><vertices>' + "".join(f'<vertex x="{x:.4f}" y="{y:.4f}" z="{z:.4f}"/>' for x, y, z in V + [mid, mid, 0]) + "</vertices><triangles>" + "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in F) + "</triangles></mesh></object>")
        build.append(f'<item objectid="{k}"/>')
        config.append(f'<object id="{k}" instances_count="1"><metadata type="object" key="name" value="{name}"/><metadata type="object" key="perimeters" value="{walls}"/><metadata type="object" key="fill_density" value="{infill:.0%}"/><metadata type="object" key="fill_pattern" value="gyroid"/>' + (f'<metadata type="object" key="brim_type" value="outer_only"/><metadata type="object" key="brim_width" value="{brim[name]}"/>' if name in brim else "") +
                      f'<volume firstid="0" lastid="{len(F) - 1}"><metadata type="volume" key="name" value="{name}"/></volume></object>')
    head = '<?xml version="1.0" encoding="UTF-8"?>\n'
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        def put(name, text):
            z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), text, zipfile.ZIP_DEFLATED)
        put("[Content_Types].xml", head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        put("_rels/.rels", head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        put("3D/3dmodel.model", head + '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06"><metadata name="slic3rpe:Version3mf">1</metadata><resources>' + "".join(objects) + "</resources><build>" + "".join(build) + "</build></model>")
        put("Metadata/Slic3r_PE_model.config", head + "<config>" + "".join(config) + "</config>")


def print_files(d, folder, W=None, say=print):
    """One file for each part, count, color and settings in its name; and full beds in the order of the guide, as 3MF. -> [(file name without its end, {part: how many}, walls, infill, material, color, hours, grams)]"""
    from guide import file_name
    folder = Path(folder)
    (folder / "plates").mkdir(parents=True, exist_ok=True)
    for old in [*folder.glob("*.stl"), *folder.glob("*.svg"), *(folder / "plates").glob("*.*")]:
        old.unlink()
    S, out, gone = {}, [], too_large(d)
    for name, (a, b) in gone.items():
        if d.BED >= 210:
            raise SystemExit(f"{name} is {a} x {b} mm: too large for a bed of {d.BED:g} mm")
        say(f"  {name}, {a} x {b} mm, does not fit on a bed of {d.BED:g} mm: have it printed on a larger one, 210 mm are enough")
    for name in d.PRINT:
        s = S[name] = lying(d, name)
        save_stl(s, folder / file_name(d, name))
    for group, sizes in d.PLATES:
        sizes = {k: n for k, n in sizes.items() if k not in gone}
        if not sizes:
            continue
        _, of, _, walls, infill = d.PRINT[next(iter(sizes))]
        color = d.COLOR.get(next(iter(sizes)), "graphite")
        assert all(d.PRINT[k][1] == of and d.PRINT[k][3:] == (walls, infill) and d.COLOR.get(k, "graphite") == color for k in sizes), f"{group}: one bed, one material, one setting"
        beds = nest(S, [k for k, n in sizes.items() for _ in range(n)], usable(d), room=4 + 2 * max(d.BRIM.get(k, 0) for k in sizes if len(sizes) > 1 or sizes[k] > 1) if any(k in d.BRIM and (len(sizes) > 1 or sizes[k] > 1) for k in sizes) else 4)
        for k, on in enumerate(beds, 1):
            laid = [(n, place(S[n], turn("z", a), (x, y, 0))) for n, x, y, a in on]
            assert abs(join([q for _, q in laid]).volume() - sum(q.volume() for _, q in laid)) < 1, "parts lie on each other"
            name = f"{group}{'_' + str(k) if len(beds) > 1 else ''}_{color}_{of}_{walls}walls_{infill * 100:.0f}"
            three_mf(folder / "plates" / f"{name}.3mf", [(n, q, walls, infill) for n, q in laid], d.BRIM, 110 if d.BED == 210 else d.BED / 2)
            has = {n: sum(q[0] == n for q in on) for n in sizes if any(q[0] == n for q in on)}
            hours, grams = (sum(c * ((W or {}).get(n, {}).get(key) or 0) for n, c in has.items()) for key in ("minutes", "grams"))
            out.append((name, has, walls, infill, of, color, hours / 60, grams))
            say(f"  {name}: {', '.join(f'{c} x {n}' if c > 1 else n for n, c in has.items())}")
    return out


def smaller(png, quality=88):
    """A picture as webp, a tenth of the size, if Pillow is there."""
    png = Path(png)
    try:
        from PIL import Image
    except ImportError:
        return png
    out = png.with_suffix(".webp")
    Image.open(png).convert("RGB").save(out, quality=quality, method=6)
    png.unlink()
    return out


def cable_lengths(d):
    out = {}
    for name, way in d.cables().items():
        run = []
        for link, p, _ in way:
            p = np.array(p, float)
            p = turn("y", d.TILT) @ p + [0, d.HP, 0] if link == "thigh" else p
            run.append(p + [d.X, d.Y0, 0] if link != "trunk" else p)
        out[name] = length(smooth(run)) + 25
    return out


def check(d, items, say=print):
    """What a builder would find out too late."""
    ok = True
    bad = rest(d, items)
    say(f"Standing still: {'nothing shares space' if not bad else bad[:5]}")
    ok &= not bad
    bad, n = travel(d, items)
    say(f"Moving: {n} poses of the front and the rear left leg, all three joints over their whole travel: {'nothing meets' if not bad else {k: (len(v), max(v)[:2]) for k, v in bad.items()}}")
    ok &= not bad
    J = lumps([i for i in items if i.kind in ("print", "servo") and i.name != "bumper"])
    least = {}
    for g in ("FL", "RL"):
        for r in (-d.ROLL, 0, d.ROLL):
            for t in np.linspace(-d.SWING, d.SWING, 5):
                F = frames(d, {g + "_roll": r, g + "_thigh": t})
                for a, b in (("trunk", g + "_hip"), ("trunk", g + "_thigh"), (g + "_hip", g + "_thigh")):
                    least[a[-5:], b[-5:]] = min(least.get((a[-5:], b[-5:]), 9), J[a].min_gap(place(J[b], F[a][0].T @ F[b][0], F[a][0].T @ (F[b][1] - F[a][1])), 2.0))
        for k in np.linspace(-d.FOLD, d.STRETCH, 9):
            F = frames(d, {g + "_knee": k})
            a, b = g + "_thigh", g + "_shin"
            least["thigh", "shin"] = min(least.get(("thigh", "shin"), 9), J[a].min_gap(place(J[b], F[a][0].T @ F[b][0], F[a][0].T @ (F[b][1] - F[a][1])), 2.0))
    say(f"Closest that moving prints and servos come to each other: {min(least.values()):.1f} mm")
    ok &= min(least.values()) > .25                                                             # .3 between the raised ring of a cheek and the thigh, .4 at its lugs: on purpose
    ok &= inserts(d, items, say)
    ok &= gauge_works(d, items, say)
    air = {n: hangs(d, n) for n in d.PRINT}
    loose = {n: [q[:3] for q in L if q[2] != "bridge" and q[0] > 1.5][:3] for n, L in air.items()}
    loose, span = {n: v for n, v in loose.items() if v}, max((q[0], n) for n, L in air.items() for q in L)
    say(f"Printing without support: {f'every overhang is held on two sides or more, the widest is {span[0]} mm across ({span[1]})' if not loose else f'IN THE AIR: {loose}'}")
    ok &= not loose
    for name, long in cable_lengths(d).items():
        say(f"Cable of the {name}: {long:.0f} mm with a loop of 25 mm at the hip{'' if long < 290 else ', so it needs an extension of 150 mm'}")
    say("Taking it apart, in the order of the guide backwards:")
    ok &= order(d, items, say)
    say("ALL GOOD" if ok else "NOT GOOD YET")
    return ok


CAMERAS = {"hero": dict(turn=35, tilt=6), "side": dict(turn=90, tilt=3), "front": dict(turn=0, tilt=5), "top": dict(turn=0, tilt=89.5), "below": dict(turn=32, tilt=-38, floor=False), "back": dict(turn=208, tilt=16)}
STEP = {"FL_roll": 1, "FL_thigh": 3, "FL_knee": -13, "FR_roll": 4, "FR_thigh": 3, "FR_knee": 3, "RL_roll": -1, "RL_thigh": -7, "RL_knee": 23, "RR_roll": 6, "RR_thigh": -7, "RR_knee": 3}      # one moment of its walk in the simulation, 2.08 s after the start;
STEP_BODY = (2.8, .5)           # and how far its body nods and leans then, degrees


def pictures(d, items, folder, names=(), size=(1600, 1200)):
    """The dog from all sides, in a step, a joint from near, apart, and open."""
    import studio
    folder = Path(folder)
    F, items, eye = frames(d), d.robot(wires=True), d.robot(wires=True, more=("camera",))
    for name, cam in CAMERAS.items():
        if not names or name in names:
            smaller(studio.photo(folder / f"{name}.png", scene(eye if name in ("hero", "front") else items, F), size=size, **cam))
    if not names or "walk" in names:
        Q = turn("y", STEP_BODY[0]) @ turn("x", STEP_BODY[1])
        smaller(studio.photo(folder / "walk.png", scene(d.robot(wires=True, more=("camera",), pose=STEP), {k: (Q @ R, Q @ t) for k, (R, t) in frames(d, STEP).items()}), size=size, turn=58, tilt=8))
    if not names or "joint" in names:
        smaller(studio.photo(folder / "joint.png", scene(items, F), size=size, turn=50, tilt=12, zoom=2.7, look_at=(d.X - 8, 84, -14)))
    if not names or "inside" in names:
        hide = ("lid",)
        smaller(studio.photo(folder / "inside.png", scene(items, F, only=lambda i: i.name not in hide and not (i.link == "trunk" and i.name == "screw M3x8" and i.way[2] > .5 and i.shape.bounding_box()[5] > 30)), size=size, turn=42, tilt=50, zoom=1.45, look_at=(0, 0, -10)))
    if not names or "bed" in names:                                                              # the parts of one leg as they lie on the printer
        leg = ["thigh", "fork_a", "shin_left", "cover", "heel", "foot"]
        on = nest({k: lying(d, k) for k in leg}, leg, room=10)[0]
        look = {"graphite": d.DARK, "black": d.BLACK}
        parts_ = [(*mesh(place(lying(d, k), turn("z", a), (x, y, 0))), look[d.COLOR.get(k, "graphite")], "rubber" if d.PRINT[k][1] == "TPU" else "plastic") for k, x, y, a in on]
        lo, hi = np.min([V.min(0) for V, *_ in parts_], 0)[:2], np.max([V.max(0) for V, *_ in parts_], 0)[:2]
        parts_.append((*mesh(box((*(lo - 14), -3), (*(hi + 14), -.05), 1)), "#c9a24b", "metal"))
        smaller(studio.photo(folder / "bed.png", parts_, size=size, turn=52, tilt=42))
    if not names or "exploded" in names:
        smaller(studio.photo(folder / "exploded.png", exploded(d, items), size=size, turn=38, tilt=20, floor=False, zoom=1.15))


def exploded(d, items):
    """Every thing pulled out along the way on which it came in."""
    F = frames(d)
    out = []
    for i in items:
        if i.kind == "insert" or i.kind == "cable":
            continue
        R, t = F[i.link]
        V, T = mesh(i.shape)
        b = i.shape.bounding_box()
        w = R @ i.way / np.linalg.norm(i.way)
        off = np.zeros(3)
        if i.link == "trunk":
            x = (b[0] + b[3]) / 2
            s = 1 if x > 0 else -1
            if i.name in ("nose", "window", "tail", "battery plug", "latch", "nut M3", "fuse", "plug pair", "regulator 3", "back plate", "cap") or (i.kind == "screw" and abs(i.way[0]) > .5 and abs(x) > d.PLATE - 6 and abs(b[0]) > d.PLATE - 8):
                off[0] = s * {"nose": 250, "tail": 250, "window": 300, "latch": 300, "fuse": 215, "plug pair": 215, "back plate": 315, "cap": 340}.get(i.name, 285)
                if i.kind == "screw" and i.way[0] * s < 0:
                    off[0] = s * 205
            elif i.name == "bay cover":
                off[2] = 75
            elif i.name == "USB plug":
                off[1] = 40
            elif i.name in ("shoulder", "bearing 6704"):
                off[0] = s * (170 if i.name == "shoulder" else 128)
            elif i.name == "screw M3x12":
                off[0] = s * 262
            elif i.name in ("drawer", "stop", "battery"):
                off[2] = -95 if i.name == "drawer" else -70
            elif i.name in ("tray", "pins", "plugs", *d.BOARDS):
                off[2] = 95 if i.name == "tray" else 122
            elif i.name == "lid":
                off[2] = 175
            elif i.kind == "screw" and i.way[2] > .5:
                off[2] = 200 if b[5] > 30 else 150
            elif i.name == "roll servo":
                off[0] = s * 58
            elif i.kind in ("screw", "washer"):
                off[0] = s * (84 if i.kind == "screw" else 74)
        else:
            sx, sy = LEGS[i.link[:2]]
            off = np.array([sx * 128., sy * 62, 0])
            thigh_, shin_ = np.array([0, sy * 8., -58]), np.array([0, sy * 8., -118])
            near_ = {"screw": 26, "washer": 18}.get(i.kind, 0)
            if i.link.endswith("_hip"):
                off = off + w * (near_ + (16 if "horn" in i.name else 14 if i.name == "bumper" else 0) + (12 if i.name.startswith("axle") else 0))
            elif i.link.endswith("_thigh"):
                off = off + thigh_ + w * {"hip servo": 58, "knee servo": 58, "bearing 625ZZ": 26, "cover": 104, "heel": 26, "strip": 22}.get(i.name, {"screw": 84, "washer": 74}.get(i.kind, 0))
            else:
                off = off + shin_ + (np.array([0, 0, -34.]) if i.name == "foot" else w * (near_ + (12 if i.name == "horn" else 14 if i.name == "bumper" else 12 if i.name.startswith("axle") else 0)))
        out.append((V @ R.T + t + off, T, i.color, i.stuff))
    return out


OTHER = "ds3225"                # in this folder lie the papers for DS3225 servos. A project of somebody's own has no such folder: its papers are those of its own servo


def papers(d, items, W, plates, folder, images, say, beside):
    """The shopping list, the guide and their two plans. beside: the way from here to those for the other servo, or nothing"""
    import guide
    (folder / "pictures").mkdir(parents=True, exist_ok=True)
    (folder / "pictures" / "wiring.svg").write_text(guide.wiring(d))
    (folder / "pictures" / "power_board.svg").write_text(guide.board_plan(d))
    for name, text in (("parts.md", guide.parts(d, items, W, plates, beside)), ("build.md", guide.build(d, items, W, plates, folder / "pictures", pictures=images, say=say, beside=beside))):
        (folder / name).write_text(re.sub(r"(`|\]\()(print/|arduino/|mg996r/|pictures/phone)", r"\1../\2", text) if beside == "../" else text)      # these lie one folder up


def write(d, items, folder, say=print, images=False):
    import guide
    folder = Path(folder)
    W = weights(d)
    guessed = [k for k, v in W.items() if v.get("guessed")]
    say(f"Weights: {'from PrusaSlicer' if not guessed else 'no PrusaSlicer found, so these are estimates: ' + ', '.join(guessed)}")
    say("Print files")
    plates = print_files(d, folder / "print", W, say)
    L = model(d, items, W, folder)
    (folder / "print" / "window.svg").write_text(guide.window_svg(d))
    both = d.SERVO == "DS3235" and (Path(d.HERE) / OTHER).is_dir()
    papers(d, items, W, plates, folder, images, say, f"{OTHER}/" if both else "")
    if both:                                                    # the same drawing and the same print files, with a third regulator: only the papers are others
        d.SERVO = "DS3225"
        papers(d, d.robot(), W, plates, folder / OTHER, False, say, "../")
        d.SERVO = "DS3235"
    own = [k for k in d.PRINT if k not in d.HELPERS]
    g = sum(v[0] for v in L.values())
    M_ = sum(v[0] * (np.array(frames(d)[k][1]) + v[1]) for k, v in L.items()) / g
    say(f"{g - d.PAYLOAD:.0f} g, {sum(d.PRINT[k][0] * W[k]['grams'] for k in own):.0f} g of it printed; {d.NOSE + d.END:.0f} x {2 * (d.Y0 + d.HP + d.OUT + d.GAP + d.CAP + d.RIM):.0f} mm, back {d.STAND + d.TOP + d.LID:.0f} mm above the floor, belly {d.STAND + d.BELLY:.0f}; balance point {M_[0]:+.0f} mm from the middle")
    return W


def main(d, words):
    word, more = (words[0], words[1:]) if words else ("make", [])
    out = Path(next((w[4:] for w in more if w.startswith("out:")), d.HOME))
    items = d.robot()
    if word == "make":
        write(d, items, out)
    elif word == "check":
        sys.exit(not check(d, items))
    elif word == "strength":
        import strength
        sys.exit(not strength.main(d, more))
    elif word == "guide":
        write(d, items, out, images=True)
    elif word == "look":
        import studio
        if more and more[0] in d.PRINT:
            s = d.printed(more[0])
            for k, cam in enumerate((dict(turn=38, tilt=25), dict(turn=-140, tilt=-25))):
                print(studio.photo(out / f"look_{more[0]}_{k + 1}.png", [(*mesh(s), "#8b95a1", "plastic")], size=(1000, 800), floor=False, **cam))
        else:
            pictures(d, items, out / "pictures", more, (1200, 900) if more and not studio.blender() else (1600, 1200))      # asked for by name: somebody waits for it
    else:
        sys.exit(d.__doc__)
