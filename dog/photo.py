"""Pictures of a robot in studio light, with numpy alone: soft shadows, matte plastic, rubber, metal. bench.py and guide.py take theirs with it

    import photo
    photo.photo("a.png", scene, turn=-50, tilt=16)          # scene: [(corners, triangles, "#e8a33d", "plastic"), ...], in mm; a fifth thing: three directions for every triangle, if you know them. material: plastic, gloss, rubber, metal

turn: 0 looks at its face, from +x; -90 at its right side. tilt: how far from above. The light stands still beside the camera, so every side looks good.
How: every pixel asks which of some hundred lamps it sees. A lamp's view of the robot is drawn once, as a map of distances; many weak lamps make a soft shadow.
"""
import math
import os
import struct
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

STUFF = {"plastic": (.42, .045), "gloss": (.10, .05), "rubber": (.7, .03), "metal": (.28, .75)}        # how rough, how much it mirrors
LAMPS = 128


def _unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def _studio(right, up, back):
    """The lamps, as they stand around the camera: [(direction, color, width in degrees)] and the light of the walls."""
    d = lambda x, y, z: _unit(x * right + y * up + z * back)
    return [(d(-.75, .85, .62), np.array([1, .965, .91]) * 9.5, 21), (d(.95, .55, -.5), np.array([.86, .93, 1]) * 7, 17), (d(.95, .1, .55), np.array([.95, .97, 1]) * 1.6, 26)]


def _walls(z):
    """Light that comes from everywhere: bright above, a floor that throws some back."""
    return np.where(z > 0, .50 + .42 * np.clip(z, 0, 1), .30 - .06 * np.clip(-z, 0, 1))[..., None] * np.array([.97, .985, 1.0])


def _lamps(boxes, n=LAMPS):
    """n directions with their light: the walls, and more of them where a lamp stands."""
    g = (1 + 5 ** .5) / 2
    out, light = [], []
    m = n * 7 // 16
    i = np.arange(m) + .5
    z = 1 - 2 * i / m
    a = 2 * np.pi * i / g
    D = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)
    out.append(D)
    light.append(_walls(z) * 4 * np.pi / m)
    share = np.array([.6, .28, .12]) * (n - m)
    for (c, color, wide), k in zip(boxes, share.round().astype(int)):
        i = np.arange(k) + .5
        t, r = 2 * np.pi * i / g, np.tan(np.radians(wide)) * np.sqrt(i / k)
        u = _unit(np.cross(c, [0, 0, 1.0]))
        out.append(_unit(c + r[:, None] * (np.cos(t)[:, None] * u + np.sin(t)[:, None] * np.cross(c, u))))
        light.append(np.repeat(color[None] * np.pi * np.tan(np.radians(wide)) ** 2 / k, k, 0))
    D, L = np.concatenate(out), np.concatenate(light)
    order = np.random.default_rng(4).permutation(len(D))
    return D[order], L[order]


def _mirrored(boxes, r, rough):
    """What a surface sees in the direction r: the walls and the lamps, blurred as rough as it is."""
    out = _walls(r[:, 2])
    for c, color, wide in boxes:
        a = np.degrees(np.arccos(np.clip(r @ c, -1, 1)))
        soft = 4 + 55 * rough
        s = np.clip((wide + soft / 2 - a) / soft, 0, 1)
        out = out + (s * s * (3 - 2 * s))[:, None] * color * (wide / (wide + soft / 2.5)) ** 2
    return out


def _normals(V, F, crease=38):
    """One direction for each corner of each triangle: soft over a round form, hard at an edge."""
    a, b, c = V[F].transpose(1, 0, 2)
    n = np.cross(b - a, c - a)
    area = np.linalg.norm(n, axis=1)
    n = n / np.maximum(area, 1e-12)[:, None]
    _, same = np.unique(V.round(4), axis=0, return_inverse=True)
    at = same.reshape(-1)[F].ravel()
    face = np.repeat(np.arange(len(F)), 3)
    order = np.argsort(at, kind="stable")
    count = np.bincount(at)
    start = np.cumsum(count) - count
    k = count[at]
    who = np.repeat(np.arange(len(at)), k)
    other = order[start[at[who]] + np.arange(len(who)) - np.repeat(np.cumsum(k) - k, k)]
    f, g = face[who], face[other]
    w = area[g] * (np.einsum("ij,ij->i", n[f], n[g]) > math.cos(math.radians(crease)))
    out = np.stack([np.bincount(who, w * n[g, i], len(at)) for i in range(3)], 1)
    return _unit(out).reshape(-1, 3, 3)


def _raster(P, D, F, W, H, front=True):
    """Which triangle does each pixel see? P: corners in pixels, D: distance, smaller is nearer. -> an array of H x W, -1 where there is none."""
    a, b, c = P[F].transpose(1, 0, 2)
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    lo, hi = np.minimum(np.minimum(a, b), c), np.maximum(np.maximum(a, b), c)
    i0, i1 = np.maximum(np.ceil(lo - .5), 0).astype(int), np.minimum(np.floor(hi - .5), [W - 1, H - 1]).astype(int)
    size = (i1 - i0 + 1).max(1)
    ok = np.flatnonzero((i1 >= i0).all(1) & ((area > 1e-9) if front else np.abs(area) > 1e-9))
    near, far = float(D.min()), float(D.max())
    deep = ((D - near) / max(far - near, 1e-9) * (2 ** 35 - 1))
    A, best = deep[F], np.full(W * H, 2 ** 62, np.int64)
    ok = ok[np.argsort(size[ok], kind="stable")]
    s = size[ok]
    i = 0
    while i < len(ok):
        n = int(s[i])
        n = n if n < 5 else int(n * 1.25)
        j = min(int(np.searchsorted(s, n, "right")), i + max(600_000 // (n * n), 1))
        t = ok[i:j]
        i = j
        gx, gy = np.meshgrid(*(np.arange(k) for k in (i1[t] - i0[t] + 1).max(0)))
        x, y = i0[t, 0][:, None] + gx.ravel(), i0[t, 1][:, None] + gy.ravel()
        inside = (x <= i1[t, 0][:, None]) & (y <= i1[t, 1][:, None])
        px, py = x + .5, y + .5
        e = lambda p, q: (q[t, 0] - p[t, 0])[:, None] * (py - p[t, 1][:, None]) - (q[t, 1] - p[t, 1])[:, None] * (px - p[t, 0][:, None])
        k = 1 / area[t][:, None]
        u, v = e(b, c) * k, e(c, a) * k
        inside &= (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9)
        r, q = np.nonzero(inside)
        u, v = u[r, q], v[r, q]
        z = u * A[t[r], 0] + v * A[t[r], 1] + (1 - u - v) * A[t[r], 2]
        np.minimum.at(best, y[r, q] * W + x[r, q], (z.astype(np.int64) << 26) | t[r])
    out = np.where(best < 2 ** 62, best & (2 ** 26 - 1), -1)
    return out.reshape(H, W), best.reshape(H, W), near, far


def _coarse(V, F, cell):
    """Fewer triangles for the maps of the lamps: corners in one small cube become one."""
    key = np.floor(V / cell).astype(np.int64)
    key -= key.min(0)
    n = key.max(0) + 1
    _, first, at = np.unique((key[:, 0] * n[1] + key[:, 1]) * n[2] + key[:, 2], return_index=True, return_inverse=True)
    at = at.reshape(-1)
    k = np.bincount(at)
    V2 = np.stack([np.bincount(at, V[:, i]) / k for i in range(3)], 1)
    F2 = at[F]
    return V2, F2[(F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])]


class _Lamp:
    def __init__(self, d, V, F, center, radius, size):
        u = _unit(np.cross(d, [0, 0, 1.0] if abs(d[2]) < .9 else [1.0, 0, 0]))
        self.M = np.stack([u, np.cross(d, u), -d], 1)
        self.k, self.size, self.c = size / 2 / radius, size, center
        Q = (V - center) @ self.M
        P = (Q[:, :2] * self.k + size / 2)
        _, best, near, far = _raster(P, Q[:, 2], F, size, size, front=False)
        self.map = np.where(best < 2 ** 62, near + (best >> 26) / (2 ** 35 - 1) * (far - near), 1e9).astype(np.float32).ravel()

    def sees(self, X, slack, shake=None):
        Q = (X - self.c) @ self.M
        if shake is not None:                                       # each point looks a little beside itself, each its own way: the hard rim of one lamp's shadow turns into grain, and the next lamps average it
            Q[:, :2] += shake
        i = (Q[:, 0] * self.k + self.size / 2).astype(int)
        j = (Q[:, 1] * self.k + self.size / 2).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < self.size) & (j < self.size)
        return ~ok | (Q[:, 2] < self.map[np.where(ok, j * self.size + i, 0)] + slack)


LOOK = 3                                                            # how far a point asks its neighbours, in rows


def _roomy():
    """Has this computer 3 GB of memory or more? Small rented ones and containers have less: there the picture is painted slower, in smaller pieces."""
    try:
        limit = Path("/sys/fs/cgroup/memory.max").read_text().strip()
        if limit.isdigit() and int(limit) < 3e9:
            return False
    except OSError:
        pass
    try:
        return os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE") >= 3e9
    except (AttributeError, ValueError, OSError):                   # Windows has no such question
        return True


def _calm(light, n, deep, y, x, H, W, slack, pool, r=LOOK):
    """Takes the grain out of the light: every point asks its neighbours in the picture that lie on the same skin."""
    at = np.full((H + 2 * r, W + 2 * r), -1, np.int32)
    at[y + r, x + r] = np.arange(len(y))
    n, deep = n.astype(np.float32), deep.astype(np.float32)
    for dy, dx in ((0, 1), (1, 0)):
        def ask(k):
            j = at[y + r + k * dy, x + r + k * dx]
            w = (j >= 0) * np.maximum(np.einsum("ij,ij->i", n, n[j]), 0) ** 24 * (np.abs(deep - deep[j]) < slack + .4 * abs(k) * slack)
            return w[:, None] * light[j], w
        both = list(pool.map(ask, [k for k in range(-r, r + 1) if k]))
        light = (light + sum(b[0] for b in both)) / (1 + sum(b[1] for b in both))[:, None]
    return light[:, :3], light[:, 3]


def _blur(a, n):
    """Mean over squares of 2 n + 1 cells, twice: nearly a round blur."""
    for _ in range(2):
        for k in (0, 1):
            b = np.pad(a, [(n + 1, n) if i == k else (0, 0) for i in range(2)], mode="edge").cumsum(k)
            a = (np.take(b, range(2 * n + 1, b.shape[k]), k) - np.take(b, range(b.shape[k] - 2 * n - 1), k)) / (2 * n + 1)
    return a


def _hex(c):
    return ((np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255 + .055) / 1.055) ** 2.4 if c != "#000000" else np.zeros(3)


def render(scene, turn=-50, tilt=16, size=(1600, 1200), back="#e9edf1", zoom=1.0, fine=2, lamps=LAMPS, floor=True, look_at=None, box=None, jobs=None, map_size=640):
    """-> the picture as an array H x W x 3, 0 to 255. fine: every pixel is looked at this many times in both directions. box: (low corner, high corner) to frame instead of the scene, for films."""
    W, H = size[0] * fine, size[1] * fine
    if not jobs:
        jobs, lamps = (4, lamps) if _roomy() else (1, lamps // 2)
    a, b = math.radians(turn), math.radians(tilt)
    away = np.array([math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)])                   # towards the eye
    right = np.array([-math.sin(a), math.cos(a), 0])
    up = np.cross(away, right)
    V, F, C, S, N, n = [], [], [], [], [], 0
    for v, f, color, stuff, *normals in scene:
        V.append(np.asarray(v, float))
        F.append(np.asarray(f) + n)
        N.append(normals[0] if normals and normals[0] is not None else _normals(V[-1], np.asarray(f)))
        C.append(np.repeat(_hex(color)[None], len(f), 0))
        S.append(np.full(len(f), list(STUFF).index(stuff)))
        n += len(v)
    V, F, N, C, S = np.concatenate(V), np.concatenate(F), np.concatenate(N), np.concatenate(C), np.concatenate(S)
    lo, hi = (V.min(0), V.max(0)) if box is None else (np.asarray(box[0], float), np.asarray(box[1], float))
    mid = (lo + hi) / 2 if look_at is None else np.asarray(look_at, float)
    K = V if box is None else np.array([[(lo, hi)[i >> k & 1][k] for k in range(3)] for i in range(8)])
    q = (K - mid) @ np.stack([right, up, away], 1)
    f = 1 / math.tan(math.radians(13))                              # a long lens: legs near and far look alike
    far = max((np.abs(q[:, 1]) * f * 1.12 + q[:, 2]).max(), (np.abs(q[:, 0]) * f * 1.1 * H / W + q[:, 2]).max()) / zoom
    if look_at is None:                                             # the middle of what one sees, not of the box
        for _ in range(3):
            s = q[:, :2] / (far - q[:, 2])[:, None]
            shift = (s.min(0) + s.max(0)) / 2 * far
            mid = mid + shift[0] * right + shift[1] * up
            q = (K - mid) @ np.stack([right, up, away], 1)
            far = max((np.abs(q[:, 1]) * f * 1.12 + q[:, 2]).max(), (np.abs(q[:, 0]) * f * 1.1 * H / W + q[:, 2]).max()) / zoom
    eye = mid + far * away
    Q = (V - eye) @ np.stack([right, up, -away], 1)
    P = np.stack([W / 2 + Q[:, 0] / Q[:, 2] * f * H / 2, H / 2 - Q[:, 1] / Q[:, 2] * f * H / 2], 1)
    tri, *_ = _raster(P, -1 / Q[:, 2], F[:, ::-1], W, H)
    boxes = _studio(right, np.array([0, 0, 1.0]), _unit(away * [1, 1, 0] + 1e-9))
    D, L = _lamps(boxes, lamps)
    ground = float(lo[2]) if floor is True else floor
    center, radius = (V.min(0) + V.max(0)) / 2, float(np.linalg.norm(V.max(0) - V.min(0))) / 2 + 2
    cell = max(radius / 150, .5)
    Vc, Fc = _coarse(V, F, cell)
    slack = 1.1 * cell + 2 * radius / map_size
    with ThreadPoolExecutor(jobs) as pool:
        maps = list(pool.map(lambda d: _Lamp(d, Vc, Fc, center, radius, map_size), D))

        def skin(top, end):
            """The colour of all that stands there, in the rows from top to end. The rows next to them are lit too: _calm asks them."""
            from_ = max(top - LOOK, 0)
            y, x = np.nonzero(tri[from_:end + LOOK] >= 0)
            if not len(y):
                return
            y += from_
            t = tri[y, x]
            A, B, G = P[F[t]].transpose(1, 0, 2)
            area = (B[:, 0] - A[:, 0]) * (G[:, 1] - A[:, 1]) - (B[:, 1] - A[:, 1]) * (G[:, 0] - A[:, 0])
            px, py = x + .5, y + .5
            u = ((G[:, 0] - B[:, 0]) * (py - B[:, 1]) - (G[:, 1] - B[:, 1]) * (px - B[:, 0])) / area
            v = ((A[:, 0] - G[:, 0]) * (py - G[:, 1]) - (A[:, 1] - G[:, 1]) * (px - G[:, 0])) / area
            w = np.stack([u, v, 1 - u - v], 1) / Q[F[t], 2]
            w /= w.sum(1)[:, None]
            X = np.einsum("ij,ijk->ik", w, V[F[t]])
            nn = _unit(np.einsum("ij,ijk->ik", w, N[t]))
            a_, b_, c_ = V[F[t]].transpose(1, 0, 2)
            flat = _unit(np.cross(b_ - a_, c_ - a_))
            sub = (y % fine) * fine + x % fine                          # neighbours ask different lamps, together they ask all
            parts = [np.flatnonzero(sub == k) for k in range(fine * fine)]
            light, open_ = np.zeros((len(X), 3)), np.zeros(len(X))

            def shade(k):
                i = parts[k]
                own = range(k, len(D), fine * fine)
                whole = sum(L[j] @ [1, 1, 1] for j in range(len(D))) / sum(L[j] @ [1, 1, 1] for j in own)
                Y, M = X[i] + flat[i] * slack * .8, nn[i]
                e, o = np.zeros((len(i), 3)), np.zeros(len(i))
                rng = np.random.default_rng([k, top])
                dust = rng.standard_normal((len(i) + len(D), 2)) * slack * .8
                for j in own:
                    free = maps[j].sees(Y, slack * .45, dust[j:j + len(i)])
                    e += (np.maximum(M @ D[j], 0) * (flat[i] @ D[j] > 0) * free)[:, None] * L[j]
                    o += free * L[j].sum()
                light[i], open_[i] = e * whole, o / sum(L[j].sum() for j in own)
            list(pool.map(shade, range(len(parts))))
            light, open_ = _calm(np.column_stack([light, open_]).astype(np.float32), nn, (X - eye) @ -away, y - from_, x, end + LOOK - from_, W, slack * 1.5, pool)

            rough, shine = np.array([s[0] for s in STUFF.values()])[S[t]], np.array([s[1] for s in STUFF.values()])[S[t]]
            view = _unit(eye - X)
            nv = np.clip(np.einsum("ij,ij->i", nn, view), 0, 1)
            r = 2 * nv[:, None] * nn - view
            glow = np.zeros((len(X), 3))
            for k, (ro, _) in enumerate(STUFF.values()):
                i = S[t] == k
                if i.any():
                    glow[i] = _mirrored(boxes, r[i], ro)
            color, metal = C[t], S[t] == list(STUFF).index("metal")
            base = np.where(metal[:, None], color, shine[:, None])
            fresnel = base + (np.maximum(1 - rough, .05)[:, None] - base).clip(0) * ((1 - nv) ** 5)[:, None]
            rgb = np.where(metal[:, None], 0, color) * light / np.pi * (1 - shine[:, None]) + fresnel * glow * np.clip(open_ * 1.5 - .12, 0, 1)[:, None]
            rgb = rgb * 1.02
            keep = (y >= top) & (y < end)
            img[y[keep], x[keep]] = (rgb / (1 + np.maximum(rgb - .55, 0) * .55))[keep]             # bright places bend instead of burning out

        img = np.tile(_hex(back).astype(np.float32), (H, W, 1))
        yy, xx = np.mgrid[0:H:fine, 0:W:fine]
        if floor is not False:
            m = 420
            span = 2.4 * radius
            g = (np.stack(np.meshgrid(np.arange(m) + .5, np.arange(m) + .5), -1).reshape(-1, 2) / m * 2 - 1) * span
            G3 = np.column_stack([g + center[:2], np.full(len(g), ground + .02)])
            on = [j for j in range(len(D)) if D[j][2] > .02]
            got = sum(maps[j].sees(G3, .3) * D[j][2] * L[j].mean() for j in on) / sum(D[j][2] * L[j].mean() for j in on)
            got = got.reshape(m, m)
            under = V[V[:, 2] < ground + .25 * (V[:, 2].max() - ground)]                    # far from what stands there a shadow is soft
            near = np.zeros((m, m))
            i, j = np.clip(((under[:, :2] - center[:2]) / span + 1) / 2 * m, 0, m - 1).astype(int).T
            near[j, i] = 1
            for wide in (4, 9, 18):
                near = np.minimum(_blur(np.minimum(near * 3, 1), wide), 1)
                got = got * near + _blur(got, wide) * (1 - near)
            def stamp(P):
                i, j = np.clip(((P[:, :2] - center[:2]) / span + 1) / 2 * m, 0, m - 1).astype(int).T
                out = np.zeros((m, m))
                out[j, i] = 1
                return np.minimum(_blur(out, 1) * 4, 1)
            around = np.minimum(_blur(stamp(V), 22) * 1.5, 1)                               # the shadow belongs to what stands there: far away it fades
            got = 1 - (1 - got) * around ** .7
            tall = V[:, 2].max() - ground
            for high, wide, dark in ((.012, 2, .42), (.05, 6, .34)):                        # and where something touches the floor it is dark all around it
                got = got * (1 - dark * np.minimum(_blur(stamp(V[V[:, 2] < ground + high * tall]), wide) * 2.2, 1))
            ray = -away + ((xx + fine / 2 - W / 2) / (f * H / 2))[..., None] * right - ((yy + fine / 2 - H / 2) / (f * H / 2))[..., None] * up
            down = ray[..., 2] < -1e-4
            k = np.where(down, (ground - eye[2]) / np.where(down, ray[..., 2], -1), 0)
            hit = eye + k[..., None] * ray
            s = ((hit[..., :2] - center[:2]) / span + 1) / 2 * m - .5
            inside = down & (s > 1).all(-1) & (s < m - 2).all(-1)
            i, j = np.where(inside, s[..., 0], 1).astype(int), np.where(inside, s[..., 1], 1).astype(int)
            fx, fy = np.where(inside, s[..., 0] - i, 0), np.where(inside, s[..., 1] - j, 0)
            dark = got[j, i] * (1 - fx) * (1 - fy) + got[j, i + 1] * fx * (1 - fy) + got[j + 1, i] * (1 - fx) * fy + got[j + 1, i + 1] * fx * fy
            edge = np.clip(np.linalg.norm(hit[..., :2] - center[:2], axis=-1) / span * 1.6 - .6, 0, 1)
            dark = np.where(inside, dark + (1 - dark) * edge ** 2, 1)
            img *= np.repeat(np.repeat(.10 + .90 * dark ** 1.15, fine, 0), fine, 1)[..., None]
        points = np.count_nonzero(tri >= 0, 1).cumsum()                                         # some rows at a time: all at once took 3 GB
        cuts = [0, *(int(np.searchsorted(points, k)) + 1 for k in range(jobs * 100_000, int(points[-1]), jobs * 100_000)), H]
        for top, end in zip(cuts, cuts[1:]):
            skin(top, end)
    img = img.reshape(size[1], fine, size[0], fine, 3).mean((1, 3))
    img = np.where(img <= .0031308, 12.92 * img, 1.055 * np.maximum(img, 1e-9) ** (1 / 2.4) - .055)
    return (np.clip(img, 0, 1) * 255 + .5).astype(np.uint8)


def write_png(path, img):
    chunk = lambda name, data: struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))
    raw = np.concatenate([np.zeros((len(img), 1), np.uint8), img.reshape(len(img), -1)], 1).tobytes()
    Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", img.shape[1], img.shape[0], 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def photo(path, scene, **camera):
    """One picture, as PNG. See render() for turn, tilt, size, back, zoom."""
    path = Path(path).with_suffix(".png")
    path.parent.mkdir(parents=True, exist_ok=True)
    write_png(path, render(scene, **camera))
    return path
