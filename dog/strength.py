"""Does every part hold? A finite element check with numpy alone: the part is cut into small cubes as the slicer builds it, solid walls outside, thin infill inside, then loaded with the largest forces of the simulation.

    uv run dog.py strength             all loaded parts in all cases, fifteen minutes
    uv run dog.py strength fall shin   one

walk: the hardest of eight bad worlds. fall: 10 cm onto one foot. side: from standing onto its side. table: 75 cm onto one foot, more than any part should survive.
The loads are in loads.json; `python loads.py` measures them again when the robot or its walk has changed.
Layers are the weak direction, so two numbers count: pull along the layers against 39 MPa, pull that opens the layers against 16 MPa (PETG, see NOTES.md).
What it leaves out: the grain of the infill, fatigue, how well your printer joins the layers. The factors must cover that.
"""
import json
import sys
from pathlib import Path

import numpy as np

from shapes import *  # noqa: F401,F403

ALONG, ACROSS = 39.0, 16.4      # MPa. Prusament PETG V0, the lowest sheet we found; Polymaker gives 50.8 and 42.8
STIFF, NU = 1900.0, .36


def cubes(shape, h):
    """-> (which cells lie inside, the low corner)"""
    b = np.array(shape.bounding_box())
    n = np.ceil((b[3:] - b[:3]) / h - 1e-6).astype(int)
    lo = (b[:3] + b[3:]) / 2 - n * h / 2
    on = np.zeros(n, bool)
    for k in range(n[2]):
        flip = np.zeros((n[1], n[0] + 1), np.uint8)
        for p in shape.slice(lo[2] + (k + .5) * h).to_polygons():
            a, c = (np.asarray(p) - lo[:2]) / h - .5, np.roll((np.asarray(p) - lo[:2]) / h - .5, -1, 0)
            for (x0, y0), (x1, y1) in zip(a, c):
                if y0 == y1:
                    continue
                r = np.arange(max(int(np.ceil(min(y0, y1))), 0), min(int(np.ceil(max(y0, y1))), n[1]))
                x = x0 + (r - y0) * (x1 - x0) / (y1 - y0)
                np.bitwise_xor.at(flip, (r, np.clip(np.ceil(x), 0, n[0]).astype(int)), 1)
        on[:, :, k] = np.bitwise_xor.accumulate(flip, 1)[:, :-1].T.astype(bool)
    return on, lo


def shrink(on, n, axes):
    for _ in range(n):
        q = on.copy()
        for a in axes:
            q &= np.roll(on, 1, a) & np.roll(on, -1, a)
        on = q
    return on


def _cube(h):
    """Stiffness of one cube for E = 1, and what turns the moves of its corners into stress at its middle."""
    c = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
    k = 1 / ((1 + NU) * (1 - 2 * NU))
    D = np.zeros((6, 6))
    D[:3, :3] = k * NU
    D[range(3), range(3)] = k * (1 - NU)
    D[range(3, 6), range(3, 6)] = k * (1 - 2 * NU) / 2

    def B(p):
        g = np.array([[c[i, a] / 8 * np.prod([1 + c[i, b] * p[b] for b in range(3) if b != a]) for a in range(3)] for i in range(8)]) * 2 / h
        out = np.zeros((6, 24))
        for i in range(8):
            x, y, z = g[i]
            out[:, 3 * i:3 * i + 3] = [[x, 0, 0], [0, y, 0], [0, 0, z], [y, x, 0], [0, z, y], [z, 0, x]]
        return out
    q = 1 / np.sqrt(3)
    return sum(B(p).T @ D @ B(p) for p in q * c) * h ** 3 / 8, D @ B((0, 0, 0))


class Level:
    """The part in cubes of one size: a sparse stiffness that is never written down."""

    def __init__(self, cell, E, h, shape):
        self.cell, self.E, self.h = cell, E, h
        n = np.array(shape) + 1
        self.key = lambda c: (c[:, 0] * n[1] + c[:, 1]) * n[2] + c[:, 2]
        corner = np.array([(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)])
        self.used, at = np.unique(np.stack([self.key(cell + c) for c in corner], 1), return_inverse=True)
        self.at = at.reshape(-1, 8)
        self.node = np.stack([self.used // (n[1] * n[2]), self.used // n[2] % n[1], self.used % n[2]], 1)
        self.K, self.S = _cube(h)
        self.n, self.free, self.spring = len(self.used), np.ones((len(self.used), 3)), 0.0
        self.diag = np.stack([np.bincount(self.at.ravel(), (E[:, None] * np.diag(self.K)[None, a::3]).ravel(), self.n) for a in range(3)], 1)

    def push(self, u):
        """The forces that belong to the movement u."""
        q = ((u[self.at].reshape(-1, 24) @ self.K) * self.E[:, None]).reshape(-1, 8, 3)
        return np.stack([np.bincount(self.at.ravel(), q[:, :, a].ravel(), self.n) for a in range(3)], 1) * self.free + self.spring * u

    def coarser(self):
        """The same with cubes twice as large, as stiff as the eight small ones in each; and how its corners move the small ones."""
        big, where = np.unique(self.cell // 2, axis=0, return_inverse=True)
        up = Level(big, np.bincount(where.ravel(), self.E) / 8, 2 * self.h, big.max(0) + 1)
        half, odd = self.node // 2, self.node % 2
        idx, w = [], []
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    k = np.where(odd, .5, 1.0 - np.array([a, b, c])).prod(1)
                    i = np.searchsorted(up.used, up.key(half + [a, b, c]))
                    ok = (k > 0) & (i < up.n)
                    ok[ok] &= up.used[i[ok]] == up.key(half + [a, b, c])[ok]
                    idx.append(np.where(ok, i, 0))
                    w.append(np.where(ok, k, 0))
        self.idx, self.w = np.stack(idx, 1), np.stack(w, 1)
        up.spring = self.down((1 - self.free) * self.diag + self.spring, up.n)                   # what is held here is held there by springs
        up.diag = up.diag + up.spring
        return up

    def down(self, r, n):
        return np.stack([np.bincount(self.idx.ravel(), (r[:, a, None] * self.w).ravel(), n) for a in range(3)], 1)

    def lift(self, u):
        return np.einsum("ijk,ij->ik", u[self.idx], self.w)


def relax(levels, r, k=0, turns=2):
    """A quick guess of the movement for the forces r: rough on the small cubes, right on the large ones."""
    L = levels[k]
    if k == len(levels) - 1:
        return (L.solved @ r.ravel()).reshape(-1, 3)
    m = .38 * L.free / L.diag
    u = m * r
    for _ in range(turns - 1):
        u = u + m * (r - L.push(u))
    up = levels[k + 1]
    u = u + L.lift(relax(levels, L.down(r - L.push(u), up.n), k + 1, turns)) * L.free
    for _ in range(turns):
        u = u + m * (r - L.push(u))
    return u


def solve(shape, hold, pull, walls=1.8, skin=1.0, infill=.25, h=.6, steps=600, say=None, known=None):
    """hold: [(solid, (x, y, z))]: the corners inside do not move in the directions with 1. pull: [(solid, force N, moment N mm, about)]. All in the frame of the print, layers lie flat.
    known: a list that belongs to one part held in one way: what was found for other loads is a good place to begin, and this is added."""
    on, lo = cubes(shape, h)
    core = shrink(shrink(np.pad(on, 1), max(round(walls / h), 1), (0, 1)), max(round(skin / h), 1), (2,))[1:-1, 1:-1, 1:-1]
    E = np.where(core, STIFF * infill ** 1.6, STIFF)[on]                                         # foam: strength and stiffness fall faster than the weight
    cell = np.argwhere(on)
    fine = Level(cell, E, h, on.shape)
    P, at, S = lo + h * fine.node, fine.at, fine.S

    def inside(s):
        b = np.array(s.bounding_box())
        near = np.flatnonzero(((P >= b[:3] - 1e-6) & (P <= b[3:] + 1e-6)).all(1))
        return near[np.array(s.winding_number(P[near])) != 0] if len(near) else near
    for s, way in hold:
        i = inside(s)
        if not len(i):
            raise ValueError("nothing to hold there")
        fine.free[i] *= 1 - np.asarray(way, float)
    f = np.zeros((len(P), 3))
    where = []
    for s, F, T, c in pull:
        i = inside(s)
        if len(i) < 4:
            raise ValueError("nothing to pull there")
        r = P[i] - np.asarray(c, float)
        X = np.zeros((len(i), 3, 6))                                                            # every corner gets a + b x r, so that force and moment are right
        X[:, range(3), range(3)] = 1
        X[:, 0, 4], X[:, 0, 5], X[:, 1, 3], X[:, 1, 5], X[:, 2, 3], X[:, 2, 4] = r[:, 2], -r[:, 1], -r[:, 2], r[:, 0], r[:, 1], -r[:, 0]
        G = np.einsum("nij,nik->jk", X, X)
        f[i] += X @ np.linalg.lstsq(G, np.concatenate([np.asarray(F, float), np.asarray(T, float)]), rcond=None)[0]
        where.append(i)
    levels = [fine]
    while levels[-1].n > 900:
        levels.append(levels[-1].coarser())
    top = levels[-1]
    A = np.zeros((top.n * 3, top.n * 3))
    dof = (top.at[:, :, None] * 3 + np.arange(3)).reshape(-1, 24)
    np.add.at(A, (dof[:, :, None], dof[:, None, :]), top.E[:, None, None] * top.K)
    A[range(len(A)), range(len(A))] += top.spring.ravel() + 1e-9 * A.trace() / len(A)
    top.solved = np.linalg.inv(A)
    f = f * fine.free
    u, r = np.zeros_like(f), f
    if known:                                                                                   # the mix of what is known that comes nearest
        u = sum(c * v for c, (v, _) in zip(np.linalg.lstsq(np.array([[(v * g).sum() for _, g in known] for v, _ in known]), np.array([(v * f).sum() for v, _ in known]), rcond=None)[0], known)) * fine.free
        r = f - fine.push(u)
    z = relax(levels, r)
    p, rz, goal = z, (r * z).sum(), 1e-2 * np.linalg.norm(f)                                        # from here on the highest stress moves by less than 0.1%; 1e-4 took twice as long
    for k in range(steps):                                                                      # conjugate gradients, helped by the coarser cubes
        q = fine.push(p)
        a = rz / (p * q).sum()
        u += a * p
        r = r - a * q
        if np.linalg.norm(r) < goal:
            break
        z = relax(levels, r)
        rz, old = (r * z).sum(), rz
        p = z + rz / old * p
    if known is not None:
        known.append((u, f))
    if say:
        say(f"{len(cell)} cubes, {k + 1} steps")
    s = (u[at].reshape(-1, 24) @ S.T) * E[:, None]
    T = s[:, [0, 3, 5, 3, 1, 4, 5, 4, 2]].reshape(-1, 3, 3)
    mid = lo + h * (cell + .5)
    wall = E == STIFF
    away = np.ones(len(cell), bool)                                                             # beside the places where we hold and pull the numbers mean nothing
    for i in where + [inside(s_) for s_, _ in hold]:
        mark = np.zeros(len(P), bool)
        mark[i] = True
        away &= ~mark[at].any(1)
    ok = wall & away
    flat = T[ok][:, :2, :2]
    along = np.linalg.eigvalsh(flat)[:, 1]
    lift = T[ok][:, 2, 2]
    shear = np.hypot(T[ok][:, 0, 2], T[ok][:, 1, 2])
    across = lift / 2 + np.hypot(lift / 2, shear)                                               # what pulls two layers apart, with the shear between them
    pick = lambda v: (float(np.sort(v)[-max(len(v) // 1000, 3)]), tuple(mid[ok][np.argsort(v)[-max(len(v) // 1000, 3)]].round(0)))      # the worst thousandth is the staircase of the cubes
    return dict(along=pick(along), across=pick(across), moves=float(np.linalg.norm(u, axis=1).max()), cells=len(cell))


# the largest loads at each joint in the simulation: N mm about the shaft, N mm across it, N across the shaft; N at the foot; for a fall on the side N on the outer end of an axle
HERE = Path(__file__).resolve().parent
LOADS = json.loads((HERE / ("mg996r" if "SERVO=MG996R" in sys.argv else "") / "loads.json").read_text())["parts"]
LEAST = {"walk": 3.0, "fall": 2.0, "side": 1.5, "table": 0.0}            # below this factor we call it too weak


def cases(d, load="fall"):
    """part -> [(name of the case, hold, pull)] in the frame in which dog.py draws it"""
    q = d.HORN[2] * .5 ** .5
    four = [(a * q, b * q) for a in (1, -1) for b in (1, -1)]
    out, i, o = {}, d.OUT + d.GAP, d.OUT + d.GAP + d.CAP
    all_, radial = (1, 1, 1), (1, 0, 1)
    roll_screws = join([cyl((d.BACK - .3, a, b), (d.BACK + 5, a, b), d.WASHER6[0]) for a, b in four])
    roll_bearing = cyl((d.FRONT + .7, 0, 0), (d.FRONT + 5, 0, 0), 11)
    ears = lambda z, k: join([cyl((y, d.EAR - 1, z + k * x), (y, d.EAR + 7, z + k * x), 3.6) for x, y in d.ear_holes()])
    ring_ = lambda z: cyl((0, d.OUT - d.KNEE_BEARING[2] - 2, z), (0, d.OUT + 1, z), 9.2)
    if load == "side":                                                                          # the hip hits the floor with the ring on its axle. The raised ring on the cheek passes the blow to the thigh, its lugs pass it to the inner cheek; the bearing of the roll joint takes half of it
        F, axial = max(LOADS[load]["hip"], 600), (0, 1, 0)                                      # in the simulation the legs fold and take most of the blow. A dog that falls from somebody's arms is hit harder
        cap = cyl((0, o - 1, 0), (0, o + 1, 0), 12.4)
        ring = cyl((0, i - d.RUB[2] - .3, 0), (0, i - d.RUB[2] + .8, 0), d.RUB[1] + .3)
        lugs = cyl((0, .2, 0), (0, 1.2, 0), 15)
        out["fork_a"] = [("falls on the hip", [(roll_screws, all_), (roll_bearing, (0, 1, 1)), (ring.translate((0, d.HP, 0)), axial)], [(cap.translate((0, d.HP, 0)), (0, -F, 0), (0, 0, 0), (0, d.HP + o, 0))]),
                         ("and the axle of the roll joint", [(cyl((d.BACK - .5, 0, 0), (d.FRONT - 8, 0, 0), 14.2), all_)], [(roll_bearing, (0, F / 2, 0), (0, 0, 0), (d.FRONT + 2.7, 0, 0))])]
        out["thigh"] = [("falls on the hip", [(lugs, all_)], [(cyl((0, d.OUT - .8, 0), (0, d.OUT + .3, 0), d.RUB[1]), (0, -F, 0), (0, 0, 0), (0, d.OUT, 0))])]
        F = max(LOADS[load]["knee"], 300)
        out["shin_left"] = [("falls on the knee", [(join([cyl((a, -5, b), (a, .3, b), d.WASHER7[0]) for a, b in four]), all_), (ring, axial)], [(cap, (0, -F, 0), (0, 0, 0), (0, o, 0))])]
        return out
    DROP = LOADS[load]
    shaft, across, side = DROP["knee"]
    fx, fy = shaft / d.L2, across / d.L2
    fz = max(DROP["foot"] ** 2 - fx ** 2, 0) ** .5
    out["shin_left"] = [(f"foot hits the floor, {w}", [(join([cyl((a, -5, b), (a, .3, b), d.WASHER7[0]) for a, b in four]), all_), (cyl((0, i - 1, 0), (0, o + 1, 0), 5), radial)],
                         [(box((-20, 0, -d.L2 + 2), (20, 60, -d.L2 + d.ANKLE + 1)), (fx, s * fy, fz), (0, 0, 0), (0, d.MID, -d.L2))]) for s, w in ((1, "outwards"), (-1, "inwards"))]
    hold = [(ears(0, 1), all_), (ring_(0), radial)]
    out["thigh"] = [("knee servo pushes with all it has", hold, [(ears(-d.L1, -1), (0, 0, 0), (0, shaft, 0), (0, d.MID, -d.L1)), (ears(-d.L1, -1) + ring_(-d.L1), (0, fy, fz), (across, 0, 0), (0, d.MID, -d.L1))]),
                    ("push along the floor", hold, [(ears(-d.L1, -1) + ring_(-d.L1), (DROP["hip"][0] / d.L1, -fy, fz), (-across, 0, 0), (0, d.MID, -d.L1))])]
    shaft, across, side = DROP["hip"]
    horn_ = join([cyl((a, d.HP - 5, b), (a, d.HP + .3, b), d.WASHER7[0]) for a, b in four])
    cap = cyl((0, d.HP + i - 1, 0), (0, d.HP + o + 1, 0), 5)
    out["fork_a"] = [(f"foot hits the floor, {w}", [(roll_screws, all_), (roll_bearing, (0, 1, 1))], [(horn_, (0, 0, 0), (0, shaft, 0), (0, d.HP, 0)), (horn_ + cap, (0, s * fy, side), (s * across, 0, 0), (0, d.HP + d.MID, 0))])
                     for s, w in ((1, "outwards"), (-1, "inwards"))]
    if load == "table":
        return out
    x0 = d.HX + .2
    screws = join([cyl((x0 - 1, w * y, z), (x0 + 6, w * y, z), 4) for w in (1, -1) for y, z in d.SHOULDER_SCREWS])
    seat_ = cyl((d.X + d.FRONT + 1, d.Y0, 0), (d.PLATE - .2, d.Y0, 0), 14.6) - cyl((d.X, d.Y0, 0), (d.PLATE + 1, d.Y0, 0), 12)
    arm = d.FRONT + 2.7 - d.BACK
    f = shaft / arm + DROP["roll"][2] / 2
    g = f - side / 2
    ears_ = join([cyl((d.HX + .5, d.Y0 + y, -x), (d.HX - 4.6, d.Y0 + y, -x), 3.8) for x, y in d.ear_holes()])
    ends = lambda s: join([cyl((s * (d.HX + .5), w * y, z), (s * (d.HX - 6), w * y, z), 3.8) for w in (1, -1) for y, z in d.SHOULDER_SCREWS])
    out["hull"] = [("one leg twists the closed body", [(ends(-1), all_)], [(ears_, (0, 0, -g), (DROP["roll"][0], 0, 0), (d.HX, d.Y0, 0)), (ends(1), (0, 0, f), (f * d.Y0, -f * (d.PLATE - 4 - d.HX), 0), (d.HX, 0, 0))])]
    out["shoulder"] = [("one leg takes the whole fall", [(screws, all_)], [(seat_, (0, 0, f), (0, 0, 0), (d.PLATE - 4, d.Y0, 0))])]
    return out


def main(d, names=(), say=print, h=.6):
    import bench
    ok = True
    loads = [w for w in LOADS if w in names] or list(LOADS)
    names = [w for w in names if w not in LOADS]
    say("Factor: strength of the material / highest stress. 39 MPa along the layers, 16 across them, the lowest sheet for PETG that we found")
    for load in loads:
        for name, C in cases(d, load).items():
            if names and name.split("_")[0] not in names:
                continue
            whole = None
            if name == "hull":                                                                  # with its lid, which touches it only at the screws
                whole = d.hull() + (d.lid() - box((-999, -999, 0), (999, 999, d.TOP + 1.3))) + join([cyl((x, y, d.TOP - 5), (x, y, d.TOP + d.LID), 4.0) for x, y in d.LID_SCREWS])
            s, R, t = bench.bed(d, name, whole)
            _, of, _, walls, infill = d.PRINT[name]
            for word, hold, pull in C:
                turn_ = lambda q: place(q, R, t)
                way = lambda v: np.abs(R @ np.diag(v) @ R.T).round(3).diagonal()
                r = solve(s, [(turn_(q), way(v)) for q, v in hold], [(turn_(q), R @ np.asarray(F, float), R @ np.asarray(T, float), R @ np.asarray(c, float) + t) for q, F, T, c in pull], walls=.45 * walls, infill=infill, h=h * (1.6 if name in ("hull", "shoulder") else 1))
                (a, pa), (b, pb) = r["along"], r["across"]
                spot = lambda p: tuple(int(v) for v in (R.T @ (np.array(p, float) - t)).round(0))
                ok &= min(ALONG / a, ACROSS / b) >= LEAST[load]
                say(f"{load:5s} {name.split('_')[0]:9s} {word:36s} along {a:5.1f} MPa, factor {ALONG / a:4.1f} at {spot(pa)}; across {b:4.1f} MPa, factor {ACROSS / b:4.1f} at {spot(pb)}; gives {r['moves']:.1f} mm")
    return ok
