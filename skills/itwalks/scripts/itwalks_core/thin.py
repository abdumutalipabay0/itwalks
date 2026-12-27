"""Fewer triangles that look the same: what nobody can see from outside goes away, then the edges whose loss changes the shape least, many at a time.
(Garland and Heckbert 1997: every corner remembers the planes that met there.) Only numpy, some seconds for 100 000 triangles."""
from __future__ import annotations

import numpy as np

EYES = np.array([[x, y, z] for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z] + [[x, y, z] for a in (.45, 1.6) for x, y, z in ((1, a, 0), (-1, a, 0), (1, -a, 0), (-1, -a, 0), (0, 1, a), (0, -1, a), (0, 1, -a), (0, -1, -a), (a, 0, 1), (-a, 0, 1), (a, 0, -1), (-a, 0, -1))], float)
EYES /= np.linalg.norm(EYES, axis=1)[:, None]


def weld(V, F, by=2e-5):
    """Corners at the same place become one; triangles without a surface go."""
    _, first, back = np.unique(np.round(V / by).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    f = back.ravel()[F]
    keep = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    return V[first], f[keep], np.flatnonzero(keep)


def visible(V, F, cell=None):
    """Which triangles can be seen from outside, from one of 50 directions. V, F: everything that moves as one piece."""
    if not len(F):
        return np.zeros(0, bool)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    n = np.cross(b - a, c - a)
    area = np.linalg.norm(n, axis=1) / 2
    cell = cell or max(np.linalg.norm(np.ptp(V, axis=0)) / 110, 1e-6)
    # points spread over every triangle, closer together than a cell
    k = np.clip(np.ceil(np.maximum.reduce([np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1), np.linalg.norm(a - c, axis=1)]) / (.7 * cell)), 1, 200).astype(int)
    points, owner = [], []
    for m in np.unique(k):
        i, j = np.meshgrid(np.arange(m + 1), np.arange(m + 1), indexing="ij")
        w = np.stack([i.ravel(), j.ravel()], 1)[(i + j).ravel() <= m] / m
        w = np.concatenate([w, [[1 / 3, 1 / 3]]]) * .98 + .02 / 3
        who = np.flatnonzero(k == m)
        points.append((a[who, None] + w[None, :, :1] * (b - a)[who, None] + w[None, :, 1:] * (c - a)[who, None]).reshape(-1, 3))
        owner.append(np.repeat(who, len(w)))
    P, owner = np.concatenate(points), np.concatenate(owner)
    seen, many = np.zeros(len(F)), np.bincount(owner, minlength=len(F))
    facing = n / np.maximum(2 * area, 1e-30)[:, None]
    for d in EYES:
        u = np.cross(d, [0, 0, 1.] if abs(d[2]) < .9 else [1., 0, 0])
        u /= np.linalg.norm(u)
        x, y, z = np.floor(P @ u / cell).astype(np.int64), np.floor(P @ np.cross(d, u) / cell).astype(np.int64), P @ d
        x, y = x - x.min(), y - y.min()
        place, top = x * (y.max() + 1) + y, None
        top = np.full(place.max() + 1, -np.inf)
        np.maximum.at(top, place, z)
        turned = facing[owner] @ d
        lean = np.sqrt(np.maximum(1 - turned ** 2, 0)) / np.maximum(np.abs(turned), .08)               # a slanting surface is not at one depth within a cell
        front = (turned > .05) & (z >= top[place] - cell * (.6 + 1.5 * np.minimum(lean, 6)))
        seen = np.maximum(seen, np.bincount(owner[front], minlength=len(F)) / many)
    return seen > .2                                                          # less than that: a wall inside, seen through a slot


def thin(V, F, most, worth=None):
    """At most `most` triangles. Corners of different pieces are never joined, so all pieces of a robot may come at once, and each gets as many as it needs.
    worth: how much a change of each triangle counts."""
    V, F = V.astype(float).copy(), F.copy()
    fresh = lambda f: np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]])
    n = fresh(F)
    size = np.linalg.norm(n, axis=1)
    u = n / np.maximum(size, 1e-30)[:, None]
    plane = lambda n, p: np.concatenate([n, -np.einsum("ij,ij->i", n, p)[:, None]], 1)
    Q = np.zeros((len(V), 4, 4))
    def remember(planes, weight, corners):
        q = weight[:, None, None] * planes[:, :, None] * planes[:, None, :]
        for k in range(corners.shape[1]):
            np.add.at(Q, corners[:, k], q)
    worth = np.ones(len(F)) if worth is None else worth
    remember(plane(u, V[F[:, 0]]), worth * size / 2, F)
    e = np.sort(F[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), 1)
    face = np.repeat(np.arange(len(F)), 3)
    key, first, count = np.unique(e[:, 0] * len(V) + e[:, 1], return_index=True, return_counts=True)
    rim = first[count == 1]                                                   # an open edge stays about where it is
    way = V[e[rim, 1]] - V[e[rim, 0]]
    side = np.cross(way, u[face[rim]])
    long = np.linalg.norm(side, axis=1)
    remember(plane(side / np.maximum(long, 1e-30)[:, None], V[e[rim, 0]]), .05 * worth[face[rim]] * long ** 2 + 1e-12, e[rim])
    dice, tired, idle = np.random.default_rng(1), np.zeros(len(V)), 0
    while len(F) > most and idle < 40:
        a, b = np.unique(np.sort(F[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), 1), axis=0).T
        q, long = Q[a] + Q[b], np.linalg.norm(V[a] - V[b], axis=1)
        mid = (V[a] + V[b]) / 2
        A = q[:, :3, :3]
        soft = 1e-3 * np.trace(A, axis1=1, axis2=2) + 1e-18
        best = np.linalg.solve(A + soft[:, None, None] * np.eye(3), (soft[:, None] * mid - q[:, :3, 3])[:, :, None])[:, :, 0]
        far = np.linalg.norm(best - mid, axis=1) > long
        best[far] = mid[far]
        spots = np.stack([best, V[a], V[b]], 1)
        h = np.concatenate([spots, np.ones((*spots.shape[:2], 1))], 2)
        cost = np.einsum("eki,eij,ekj->ek", h, q, h)
        pick, row = np.argmin(cost, 1), np.arange(len(a))
        spot = spots[row, pick]
        # flat places first, in any order: so that many edges go at once. Where it did not work, later
        cost = (np.maximum(cost[row, pick], 0) + 1e-7 * long ** 2 * size.mean()) * dice.uniform(1, 1.5, len(a)) * 6 ** (tired[a] + tired[b])
        rank = np.empty(len(a), int)
        rank[np.argsort(cost)] = row
        near = np.full(len(V), len(a))
        np.minimum.at(near, a, rank)
        np.minimum.at(near, b, rank)
        go = np.flatnonzero((rank == near[a]) & (rank == near[b]) & (rank < max(.06 * len(a), 8)))              # no two of them share a corner
        go = go[np.argsort(rank[go])][:(len(F) - most) // 2 + 1]
        into = np.full(len(V), -1)
        into[a[go]] = into[b[go]] = np.arange(len(go))
        t = into[F]
        touched = (t >= 0).any(1)
        t, old = t[touched], V[F[touched]]
        n0, bad = np.cross(old[:, 1] - old[:, 0], old[:, 2] - old[:, 0]), np.zeros(len(go) + 1, bool)
        for _ in range(3):                                                    # no triangle may turn over
            t[bad[t]] = -1
            stays = ~((t[:, 0] >= 0) & (t[:, 0] == t[:, 1]) | (t[:, 1] >= 0) & (t[:, 1] == t[:, 2]) | (t[:, 0] >= 0) & (t[:, 0] == t[:, 2]))
            new = np.where(t[:, :, None] >= 0, spot[go][t], old)
            n1 = np.cross(new[:, 1] - new[:, 0], new[:, 2] - new[:, 0])
            over = stays & (np.einsum("ij,ij->i", n0, n1) < .7 * np.linalg.norm(n0, axis=1) * np.linalg.norm(n1, axis=1))
            if not over.any():
                break
            bad[t[over].ravel()] = True                                       # -1 is the last one, which is nobody
            bad[-1] = False
        tired *= .8
        tired[a[go[bad[:-1]]]] += 1
        tired[b[go[bad[:-1]]]] += 1
        g = go[~bad[:-1]]
        idle = 0 if len(g) else idle + 1
        V[a[g]] = spot[g]
        Q[a[g]] += Q[b[g]]
        same = np.arange(len(V))
        same[b[g]] = a[g]
        F = same[F]
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    return V, F


def thinner(pieces, groups, most):
    """[(V, F)] of all pieces, and for each its group (what moves as one) -> the same pieces with at most `most` triangles in all, what is hidden inside a group left out."""
    pieces = [weld(v, f)[:2] for v, f in pieces]
    if sum(len(f) for _, f in pieces) <= most:
        return pieces
    offs = np.cumsum([0] + [len(v) for v, _ in pieces])
    V, F = np.concatenate([v for v, _ in pieces]), np.concatenate([f + o for (_, f), o in zip(pieces, offs)])
    whose = np.repeat(np.arange(len(pieces)), [len(f) for _, f in pieces])
    seen = np.zeros(len(F), bool)
    for g in set(groups):
        mine = np.flatnonzero(np.isin(whose, [i for i, x in enumerate(groups) if x == g]))
        seen[mine] = visible(V, F[mine])
    wide = np.array([np.linalg.norm(np.ptp(v, axis=0)) if len(v) else 1 for v, _ in pieces])
    V, F = thin(V, F[seen], most, np.maximum(wide, .05 * wide.max())[whose[seen]] ** -1.6)                      # a small foot has to look like a foot, too
    out = []
    for i in range(len(pieces)):
        f = F[(F[:, 0] >= offs[i]) & (F[:, 0] < offs[i + 1])]
        used, g = np.unique(f, return_inverse=True)
        out.append((V[used], g.reshape(-1, 3)))
    return out
