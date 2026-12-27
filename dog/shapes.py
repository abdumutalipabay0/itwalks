"""Shapes with crisp edges for printed machine parts. Millimetres, degrees. Exact and fast: manifold3d cuts and joins them in milliseconds.

    from shapes import *
    plate = prism(bevel([(0, 0), (60, 0), (60, 30), (0, 30)], 4), 0, 6, "z", ends=1)     # outline with cut corners, 6 thick, its rims cut by 1
    plate -= cyl((10, 15, -1), (10, 15, 7), 1.7)
    plate.volume(), plate.min_gap(other, 5), plate ^ other                               # ^ is what both share

A shape is a manifold3d.Manifold: + joins, - cuts, ^ intersects, .translate() .rotate() .mirror() .hull() work as in its own guide.
"""
import math

import manifold3d as m3
import numpy as np

M, C = m3.Manifold, m3.CrossSection
_TO = {"x": np.array([[0, 0, 1.], [1, 0, 0], [0, 1, 0]]), "y": np.array([[1., 0, 0], [0, 0, 1], [0, 1, 0]]), "z": np.eye(3)}       # outline (u, v) and height -> x, y, z:  x takes (y, z), y takes (x, z), z takes (x, y)


def place(shape, R=None, t=(0, 0, 0)):
    """Turns by the matrix R, then moves by t."""
    return shape.transform(np.column_stack([np.eye(3) if R is None else R, np.asarray(t, float)]))


def turn(axis, degrees):
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis], float)


def join(*shapes):
    flat = [s for x in shapes for s in (x if isinstance(x, (list, tuple)) else [x])]
    return M.batch_boolean(flat, m3.OpType.Add) if flat else M()


def _ccw(p):
    p = np.asarray(p, float)
    x, y = p.T
    return p if (x * np.roll(y, -1) - np.roll(x, -1) * y).sum() > 0 else p[::-1]


def bevel(points, c):
    """Cuts the corners of an outline. c: one number, or one for each corner, 0 leaves it."""
    p = np.asarray(points, float)
    c = np.broadcast_to(c, len(p))
    out = []
    for i, q in enumerate(p):
        if c[i] <= 0:
            out.append(q)
            continue
        for w in (p[i - 1], p[(i + 1) % len(p)]):
            out.append(q + (w - q) / np.linalg.norm(w - q) * c[i])
    return np.array(out)


def inset(points, d):
    """The outline, every side moved inwards by d. Corners stay corners."""
    p = _ccw(points)
    e = np.roll(p, -1, 0) - p
    n = np.stack([-e[:, 1], e[:, 0]], 1) / np.linalg.norm(e, axis=1)[:, None]
    a, b = np.roll(n, 1, 0), n
    return p + d * (a + b) / (1 + (a * b).sum(1))[:, None]


def prism(points, lo, hi, axis="z", ends=0):
    """An outline drawn out from lo to hi along an axis. ends: how much its two rims are cut at 45 degrees, one number or (at lo, at hi)."""
    p = _ccw(points)
    c0, c1 = (ends, ends) if np.isscalar(ends) else ends
    e = np.roll(p, -1, 0) - p
    f = np.roll(e, -1, 0)
    if (c0 or c1) and (e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0] > -1e-9).all():                    # no corner points inwards: a side that gets too short simply vanishes
        P = [(p, lo + c0), (p, hi - c1)] + [(np.concatenate(C([p]).offset(-c, m3.JoinType.Miter, 9.0).to_polygons()), z) for c, z in ((c0, lo), (c1, hi)) if c]
        return place(M.hull_points(np.concatenate([np.column_stack([q, np.full(len(q), float(z))]) for q, z in P])), _TO[axis])
    rings = [(inset(p, c0), lo), (p, lo + c0)] if c0 else [(p, lo)]
    rings += [(p, hi - c1), (inset(p, c1), hi)] if c1 else [(p, hi)]
    n = len(p)
    V = np.concatenate([np.column_stack([q, np.full(n, z)]) for q, z in rings])
    F = []
    for r in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            a, b, c, d = r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i
            F += [(a, b, c), (a, c, d)]
    F += [tuple(t[::-1]) for t in m3.triangulate([rings[0][0]])]
    F += [tuple(int(i) + n * (len(rings) - 1) for i in t) for t in m3.triangulate([rings[-1][0]])]
    out = M(m3.Mesh(V.astype(np.float32), np.array(F, np.uint32)))
    if out.status() != m3.Error.NoError:
        raise ValueError(f"this outline crosses itself or its rim is cut too deep: {out.status()}")
    return place(out, _TO[axis])


def box(lo, hi, c=0):
    """A box. c: all its edges cut at 45 degrees."""
    lo, hi = np.minimum(lo, hi).astype(float), np.maximum(lo, hi).astype(float)
    raw = lambda s: M.cube(tuple(hi - lo - 2 * s)).translate(tuple(lo + s))
    if not c:
        return raw(np.zeros(3))
    return M.batch_hull([raw(c * np.array(v, float)) for v in ((0, 1, 1), (1, 0, 1), (1, 1, 0))])


def cyl(a, b, r, r2=None, c=0, n=0):
    """A round bar or cone from a to b. c: its rims are cut. n: number of sides, 6 makes a nut."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    h = np.linalg.norm(d)
    d = d / h
    r2 = r if r2 is None else r2
    n = n or int(min(max(28, 4 * math.ceil(max(r, r2) * 1.6)), 96)) // 4 * 4
    s = M.cylinder(h, r, r2, n) if not c else M.batch_hull([M.cylinder(h, r - c, r2 - c, n), M.cylinder(h - 2 * c, r, r2, n).translate((0, 0, c))])
    u = np.array([1., 0, 0]) if abs(d[0]) < .9 else np.array([0, 1., 0])
    u = u - (u @ d) * d
    u /= np.linalg.norm(u)
    return place(s, np.column_stack([u, np.cross(d, u), d]), a)


def ball(at, r, n=48):
    return M.sphere(r, n).translate(tuple(np.asarray(at, float)))


def drop(a, b, r, up):
    """A hole that lies on its side while it is printed: its roof is cut flat so that it does not sag into the hole. up: which way is up on the printer."""
    a, b, up = np.asarray(a, float), np.asarray(b, float), np.asarray(up, float)
    if not up.any():
        return cyl(a, b, r)
    d = (b - a) / np.linalg.norm(b - a)
    w = np.cross(up, d)
    s = r * math.tan(math.radians(22.5))
    P = [x + i * s * w + (r + .15) * up for x in (a, b) for i in (-1, 1)] + [x + i * r * w for x in (a, b) for i in (-1, 1)]
    return cyl(a, b, r) + M.hull_points(np.array(P))


def pipe(points, r, n=12):
    """A cable: a round line through these points."""
    return join([M.batch_hull([ball(a, r, n), ball(b, r, n)]) for a, b in zip(points[:-1], points[1:])])


def ribbon(points, flat, wide, thick):
    """A flat cable through these points. flat: the direction in which it is wide, for each point."""
    r = thick / 2
    ends = [M.batch_hull([ball(p + s * (wide / 2 - r) * w / np.linalg.norm(w), r, 8) for s in (1, -1)]) for p, w in zip(np.asarray(points, float), np.asarray(flat, float))]
    return join([M.batch_hull([a, b]) for a, b in zip(ends[:-1], ends[1:])])


def smooth(points, steps=6):
    """More points on a soft curve through the given ones."""
    p = np.asarray(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = [p[0]]
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for t in np.linspace(0, 1, steps + 1)[1:]:
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


def length(points):
    p = np.asarray(points, float)
    return float(np.linalg.norm(np.diff(p, axis=0), axis=1).sum())


def mesh(shape):
    """-> corners, triangles"""
    q = shape.to_mesh()
    return np.asarray(q.vert_properties, float)[:, :3], np.asarray(q.tri_verts, int)


def weigh(shape, grams):
    """-> (center, inertia about it in g mm2) of a shape that weighs so much and is the same everywhere."""
    V, F = mesh(shape)
    o = V.mean(0)
    a, b, c = (V[F] - o).transpose(1, 0, 2)
    v = np.einsum("ij,ij->i", a, np.cross(b, c)) / 6
    s = a + b + c
    vol, first = v.sum(), (v[:, None] * s / 4).sum(0)
    second = sum(np.einsum("i,ij,ik->jk", v, x, x) for x in (a, b, c, s)) / 20
    m, k = first / vol, second / vol
    k = k - np.outer(m, m)
    return m + o, grams * (np.trace(k) * np.eye(3) - k)


def save_stl(shape, path):
    V, F = mesh(shape)
    t = V[F].astype("<f4")
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
    rec = np.zeros(len(F), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    rec["n"], rec["v"] = n, t
    with open(path, "wb") as f:
        f.write(b"itwalks dog, millimetres".ljust(80, b" ") + np.uint32(len(F)).tobytes() + rec.tobytes())
