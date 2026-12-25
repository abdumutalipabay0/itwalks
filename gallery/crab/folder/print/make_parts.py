"""All printed parts of the crab, in mm. Change a number below and run:  blender -b -P make_parts.py
Writes the STL files next to this script, in print position (no supports needed)."""
import bpy, bmesh, math, os, sys, json
from mathutils import Matrix, Vector

# --- your servo: measure one and correct these ---------------------------------------------------
CASE_L, CASE_W, CASE_H = 22.7, 12.2, 27.0     # SG90 case, H up to the round hump under the shaft
EAR_LOW, EAR_T, EAR_LONG = 17.0, 2.4, 32.3    # underside of the ears, thickness, length over both ears
HOLES = 28.2                                  # distance between the two screw holes
SHAFT_END = 6.0                               # middle of the shaft to the nearer short side
HORN_UNDER = 29.2                             # underside of the horn's arm, from the bottom of the case
HORN_R0, HORN_R1, HORN_L = 3.6, 2.2, 18.0     # one-armed horn: half width at the shaft, at the tip, length of the seat
HUB = 7.6                                     # hole for the round hub of the horn
GAP = 0.3                                     # space around everything that slides in
# --- the crab ------------------------------------------------------------------------------------
S = 42.0            # distance between two legs
HY = 42.0           # hip axis from the middle
THIGH = 42.0        # hip axis to knee axis
UP = 42.0           # degrees the thigh points up when the crab stands
FOOT = (33.0, -28.0)                          # foot (out, up) seen from the hip axis when it stands
FOOT_R = 4.5
T = 4.0             # thickness of the legs
BASE, DECK = 2.4, 2.0
XB = [-S * i - 21.4 for i in (1, 0, -1)]      # bottoms of the left hip servos; the right side is the left one turned by 180 degrees
Z0 = -CASE_W / 2                              # floor under the hip servos
TOP = CASE_W / 2
PLATE = CASE_H + 0.6                          # inner face of the thigh, from the bottom of the hip servo
END = 67.0
EDGE = HY + 11
FACE_X = 73.5       # the face stands in front of the front left knee servo, which reaches to 71.7

OUT = os.path.dirname(os.path.abspath(__file__))

def new(verts, faces):
    me = bpy.data.meshes.new("m"); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new("o", me); bpy.context.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return o

def prism(pts, z0, z1):
    n = len(pts)
    return new([(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts],
               [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])

def hull(circles, n=40):
    pts = sorted({(round(x + r * math.cos(2 * math.pi * k / n), 5), round(y + r * math.sin(2 * math.pi * k / n), 5)) for x, y, r in circles for k in range(n)})
    def half(p):
        h = []
        for q in p:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (q[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (q[0] - h[-2][0]) <= 1e-9: h.pop()
            h.append(q)
        return h[:-1]
    return half(pts) + half(pts[::-1])

def blob(circles, z0, z1): return prism(hull(circles), z0, z1)
def box(x0, x1, y0, y1, z0, z1): return prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1)
def rod(x, y, r, z0, z1): return prism([(x + r * math.cos(2 * math.pi * k / 32), y + r * math.sin(2 * math.pi * k / 32)) for k in range(32)], z0, z1)

def op(a, others, kind):
    for b in others:
        m = a.modifiers.new("b", "BOOLEAN"); m.object = b; m.operation = kind; m.solver = "MANIFOLD"
        bpy.context.view_layer.objects.active = a
        with bpy.context.temp_override(object=a, active_object=a):
            bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.data.objects.remove(b)
    return a
def add(a, *b): return op(a, b, "UNION")
def cut(a, *b): return op(a, b, "DIFFERENCE")
def moved(o, m): o.data.transform(m); return o
def turned(o):
    c = new([tuple(v.co) for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons])
    return moved(c, Matrix.Rotation(math.pi, 4, "Z"))
def both(f):
    """The same thing on the left and, turned by 180 degrees, on the right."""
    a = f(); b = f(); return [a, moved(b, Matrix.Rotation(math.pi, 4, "Z"))]

mid = SHAFT_END - CASE_L / 2                  # middle of the case, seen from the shaft (negative: towards the body / the hip)

def horn_seat(angle=0.0):
    """Hub hole and bed for the arm, open towards z = T."""
    floor = HORN_UNDER - PLATE
    o = add(blob([(0, 0, HORN_R0 + GAP), (HORN_L, 0, HORN_R1 + GAP)], floor, T + 1), rod(0, 0, HUB / 2, -1, T + 1))
    return moved(o, Matrix.Rotation(angle, 4, "Z"))

def thigh():
    o = add(blob([(0, 0, 7.8), (14, 0, 6.4)], 0, T), blob([(14, 0, 6.4), (THIGH - 19.5, 0, 9.4)], 0, T),
            blob([(THIGH - 19.5, 7.4, 2), (THIGH - 19.5, -7.4, 2), (THIGH + 10.5, 7.4, 2), (THIGH + 10.5, -7.4, 2)], 0, T))
    w = CASE_W / 2 + GAP; l = CASE_L / 2 + GAP; c = THIGH + mid
    return cut(o, horn_seat(), box(c - l, c + l, -w, w, -1, T + 1), rod(c - HOLES / 2, 0, 0.85, -1, T + 1), rod(c + HOLES / 2, 0, 0.85, -1, T + 1))

KNEE = (THIGH * math.cos(math.radians(UP)), THIGH * math.sin(math.radians(UP)))
SHIN = (FOOT[0] - KNEE[0], KNEE[1] - FOOT[1])          # foot seen from the knee, in the shin's own drawing (x out, y down)

def shin():
    fx, fy = SHIN; bend = (fx * .5 + 5.5, fy * .5)
    o = add(blob([(0, 0, 8.2), (bend[0], bend[1], 5.2)], 0, T), blob([(bend[0], bend[1], 5.2), (fx, fy, FOOT_R)], 0, T))
    return cut(o, horn_seat(math.atan2(bend[1], bend[0])))

def cradles(xs):
    """Two walls per servo; its ears stand between them."""
    r = []
    for xb in xs:
        for x0, x1 in ((xb + EAR_LOW - 3.1, xb + EAR_LOW - .1), (xb + EAR_LOW + EAR_T + .1, xb + EAR_LOW + EAR_T + 2.9)):
            a, b = HY + SHAFT_END, HY + SHAFT_END - CASE_L
            r += [box(x0, x1, a + GAP / 2, EDGE, Z0 - 1, TOP - .2), box(x0, x1, b - 6.2, b - GAP / 2, Z0 - 1, TOP - .2)]
        # a stop at the outer end of the ears, so that the servo cannot walk out, and a rib between cable and leg
        r.append(box(xb + EAR_LOW - .5, xb + EAR_LOW + EAR_T + .5, HY + SHAFT_END - CASE_L / 2 - EAR_LONG / 2 - 1.4, HY + SHAFT_END - CASE_L / 2 - EAR_LONG / 2 - .3, Z0 - 1, TOP - .2))
        if xb > -60: r.append(box(xb - 6.4, xb - 5.2, HY - 14, EDGE - 4, Z0 - 1, Z0 + 5))
    return r

def outline(z0, z1):
    """Floor and deck: a plate with a slot for every thigh."""
    o = blob([(sx * (END - 5), sy * (EDGE - 5), 5) for sx in (-1, 1) for sy in (-1, 1)], z0, z1)
    for i, xb in enumerate(XB):
        x0, x1 = xb + PLATE - 1.0, xb + PLATE + T + 1.2
        if i == 2: x1 = END + 1
        cut(o, *both(lambda: box(x0, x1, HY - 10.6, EDGE + 1, z0 - 1, z1 + 1)))
    return o

PILLARS = [(xb + 26.0, 21.4) for xb in XB]

def floor_():
    o = outline(Z0 - BASE, Z0)
    for c in cradles(XB): add(o, *[c])
    for c in cradles(XB): add(o, moved(c, Matrix.Rotation(math.pi, 4, "Z")))
    for x, y in PILLARS: cut(o, *both(lambda: rod(x, y, 1.7, Z0 - 9, Z0 + 1)))
    for xb in XB:                                                    # lighter where nothing is carried
        cut(o, *both(lambda: blob([(xb + 5, HY - 10, 2.5), (xb + 5, HY + 1, 2.5), (xb + 9, HY - 10, 2.5), (xb + 9, HY + 1, 2.5)], Z0 - 9, Z0 + .5)))
    for x in (-50, -29, 0, 29, 50):
        cut(o, blob([(x - 4, -8, 3), (x + 4, -8, 3), (x - 4, 8, 3), (x + 4, 8, 3)], Z0 - 9, Z0 + 1))
    for y in (-13, 13):                                              # the face is screwed in here
        add(o, box(END - 9, FACE_X, y - 4.5, y + 4.5, Z0 - BASE, TOP - .4))
        cut(o, moved(rod(0, 0, 1.3, -14, 1), Matrix.Translation((FACE_X, y, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y")))
    return o

BAY = (-35.0, 32.0, 17.6)                      # the 2 x 2 holder of the AA cells stands in this hole
POSTS = [(-45.0, 28.5), (-45.0, -28.5), (27.0, 28.0), (27.0, -28.0)]

def deck():
    o = outline(TOP, TOP + DECK)
    cut(o, box(BAY[0], BAY[1], -BAY[2], BAY[2], TOP - 1, TOP + 9))
    for x, y in PILLARS:
        add(o, *both(lambda: blob([(x, y, 3.6), (x, y + .8, 3.6)], Z0 + .1, TOP + .5)))
        cut(o, *both(lambda: rod(x, y, 1.3, Z0 - 1, TOP + DECK - .8)))
    for xb in XB[:2]:                                                # cables come up here
        cut(o, *both(lambda: blob([(xb + 33.5, 22, 2), (xb + 38.5, 22, 2), (xb + 33.5, 28, 2), (xb + 38.5, 28, 2)], TOP - 1, TOP + 9)))
    for x, y in POSTS: cut(o, rod(x, y, 3.0, TOP - 1, TOP + 9))
    return o

def loft(levels, inset=0.0):
    """Octagon rings: (z, x back, x front, half width)."""
    v, f, n = [], [], 12
    for z, xa, xf, w in levels:
        xa, xf, w = xa + inset, xf - inset, w - inset
        v += [(x, y, z) for x, y in ((xf, w * .74), (xf - 8, w * .92), (xf - 24, w), (xa + 36, w), (xa + 13, w * .88), (xa, w * .52),
                                     (xa, -w * .52), (xa + 13, -w * .88), (xa + 36, -w), (xf - 24, -w), (xf - 8, -w * .92), (xf, -w * .74))]
    k = len(levels)
    f = [tuple(range(n))[::-1], tuple(range(n * (k - 1), n * k))] + [(a * n + i, a * n + (i + 1) % n, a * n + n + (i + 1) % n, a * n + n + i) for a in range(k - 1) for i in range(n)]
    return new(v, f)

RIM, SHOULDER, ROOF = TOP + DECK + 3, 31.0, 41.0
def shell():
    w = 1.0
    rings = [(RIM, -61, 63, 39.0), (SHOULDER, -60, 62, 38.5), (ROOF, -49, 51, 29)]
    o = loft(rings)
    i = loft([(RIM - 1, -61, 63, 39.0), (SHOULDER - .4, -60, 62, 38.5), (ROOF - w, -49.5, 51.5, 29.5)], inset=w)
    cut(o, i)
    for x, y in POSTS:
        post = op(rod(x, y, 3.8, RIM + .1, ROOF + 1), [loft(rings, .3)], "INTERSECT")
        add(o, post, rod(x, y, 3.8, TOP + DECK, RIM + .5), rod(x, y, 2.8, TOP + .1, TOP + DECK + 1))
    for sy in (-1, 1):                                               # three shallow dimples, as crabs have them
        for x, y, r in ((30, 13, 4), (10, 18, 3), (-14, 15, 3.5)): cut(o, rod(x, sy * y, r, ROOF - .4, ROOF + 1))
    return o

def face():
    """Drawn as you look at the crab: x to its left, y up. Claws and eyes in one flat piece."""
    o = blob([(-30, -2, 4), (30, -2, 4), (-26, 2.2, 3), (26, 2.2, 3)], 0, T)
    for s in (-1, 1):
        add(o, blob([(s * 28, 0, 5.5), (s * 52, 6, 4.5)], 0, T), blob([(s * 52, 6, 4.5), (s * 60, 26, 4.8)], 0, T),
            blob([(s * 60, 27, 5), (s * 63, 42, 11.5), (s * 57, 50, 9)], 0, T), blob([(s * 68, 46, 6.5), (s * 66, 61, 2.2)], 0, T), blob([(s * 54, 50, 6), (s * 52, 63, 2.2)], 0, T))
        cut(o, prism([(s * 60, 44), (s * 66.5, 66), (s * 53, 66)][::s], -1, T + 1))
        add(o, blob([(s * 11, 0, 3), (s * 14, 47, 2.8)], 0, T), rod(s * 14.5, 50, 7.5, 0, T))
        cut(o, rod(s * 13.5, 51, 3.4, T - 1.2, T + 1), rod(s * 13, 0, 1.7, -1, T + 1))
    return o

def test_cradle():
    """One bay of the floor: does the servo drop in?"""
    o = floor_(); xb = XB[1]
    return op(o, [box(xb - 1, xb + PLATE - 1.2, HY - 24, EDGE + 1, Z0 - 9, 20)], "INTERSECT")

FLIP = Matrix.Rotation(math.pi, 4, "X")
PARTS = {   # name: (function, turned over for printing, how many)
    "thigh": (thigh, False, 6), "shin": (shin, False, 6), "floor": (floor_, False, 1), "deck": (deck, True, 1),
    "shell": (shell, True, 1), "face": (face, False, 1), "test_cradle": (test_cradle, False, 1)}

def measure(o):
    bm = bmesh.new(); bm.from_mesh(o.data); v = bm.calc_volume(signed=True); bad = sum(1 for e in bm.edges if len(e.link_faces) != 2)
    bm.free(); return v / 1000, bad

def tidy(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o

def stl(o, path):
    import struct
    me = o.data
    with open(path, "wb") as f:
        f.write(b"crab".ljust(80, b" ") + struct.pack("<I", len(me.polygons)))
        for p in me.polygons:
            f.write(struct.pack("<12fH", *p.normal, *[c for i in p.vertices for c in me.vertices[i].co], 0))

if __name__ == "__main__":
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    out = {}
    for name, (f, flip, count) in PARTS.items():
        o = tidy(f()); v, bad = measure(o)
        if "--mesh" in sys.argv: stl(o, os.path.join(sys.argv[sys.argv.index("--mesh") + 1], name + ".stl"))
        if flip: moved(o, FLIP)
        c = [v_.co for v_ in o.data.vertices]
        moved(o, Matrix.Translation((0, 0, -min(p.z for p in c)))); o.data.update()
        d = [max(p[i] for p in c) - min(p[i] for p in c) for i in range(3)]
        stl(o, os.path.join(OUT, name + ".stl"))
        com = None
        out[name] = dict(cm3=round(v, 2), open_edges=bad, size=[round(x, 1) for x in d], count=count)
        print("PART", name, out[name])
    if "--mesh" in sys.argv: json.dump(out, open(os.path.join(sys.argv[sys.argv.index("--mesh") + 1], "parts.json"), "w"))
