"""python real.py DOG OUT.json [SERVO] : the real robot dog, as DOG/dog.py draws it, piece by piece, for the front page.  (MIT)

Every thing in the frame of the link that carries it, as in robot.xml: joint 0 is standing. Millimetres, x forward, y left, z up. Left front leg only: the other three are the same thing mirrored.
It stops at a part, a color or a material that it does not know, and says which: nothing gets lost between the drawing and the page.
Needs what dog.py needs: numpy and manifold3d. Called by build.mjs, reads only."""
import json
import math
import sys
from pathlib import Path

import numpy as np

root, out, servo = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), (sys.argv[3:] or ["DS3235"])[0]
sys.path.insert(0, str(root))
sys.dont_write_bytecode = True
sys.argv = ["dog.py", f"SERVO={servo}"]
import dog as d  # noqa: E402
from bench import Item  # noqa: E402
from shapes import box, cyl, join, mesh, turn  # noqa: E402

items = d.robot(("FL",), more=("camera",))              # with the window that has an eye, as in all pictures of the dog
# color and material of the drawing -> a material of the page (dog.mjs, dog.js)
MAT = {(d.DARK, "plastic"): "shell", (d.BLACK, "plastic"): "black", (d.BLACK, "gloss"): "gloss", (d.BLACK, "rubber"): "rubber", (d.ACCENT, "rubber"): "accent", (d.STEEL, "metal"): "steel", (d.METAL, "metal"): "steel", (d.BRASS, "metal"): "gold",
       ("#1f4e9a", "plastic"): "blue", ("#2c7fb8", "plastic"): "blue", ("#2a4f9e", "plastic"): "blue", ("#23262b", "plastic"): "case", ("#15171a", "plastic"): "case", ("#24272c", "plastic"): "case", ("#26282c", "plastic"): "case", ("#2c6e49", "plastic"): "pcb", ("#2f7d4f", "plastic"): "pcb",
       ("#d8c33a", "plastic"): "yellow", ("#e0b32c", "plastic"): "yellow", ("#e5e5e0", "plastic"): "horn", ("#2b3a67", "gloss"): "tin", ("#3a3d44", "metal"): "keys", ("#b9bdc4", "metal"): "steel", ("#c9ccd1", "metal"): "steel", ("#23372b", "gloss"): "lens"}
meshes, places, taken = {}, {}, set()


def stop(why):
    raise SystemExit(f"web/home/make/real.py: {why}. Teach it there, and in PARTS of web/home/dog.js.")


# ------------------------------------------------------------------ screws, washers, nuts and inserts are drawn with fewer sides here: a page shows some hundred of them
def aimed(shape, way, at):
    """From a drawing with its head towards +z into the place of the thing."""
    w = np.asarray(way, float) / np.linalg.norm(way)
    u = np.array([1., 0, 0]) if abs(w[0]) < .9 else np.array([0, 1., 0])
    u = u - (u @ w) * w
    u /= np.linalg.norm(u)
    return shape.transform(np.column_stack([u, np.cross(w, u), w, at]))


def ends_of(i):
    """Along its way: from where to where, and its axis."""
    V = mesh(i.shape)[0]
    w = i.way / np.linalg.norm(i.way)
    s = V @ w
    lo, hi = V[s < s.min() + .05], V[s > s.max() - .05]
    return s.min(), s.max(), ((lo.min(0) + lo.max(0)) / 2 + (hi.min(0) + hi.max(0)) / 2) / 2, w


def plain(i):
    lo, hi, mid, w = ends_of(i)
    foot = mid - (mid @ w - lo) * w
    h = hi - lo
    if i.name.startswith("screw M3"):
        s = cyl((0, 0, h - 3), (0, 0, h), 2.75, c=.3, n=12) - cyl((0, 0, h - 1.6), (0, 0, h + 1), 1.45, n=6) + cyl((0, 0, 0), (0, 0, h - 2.9), 1.5, n=6)
    elif i.name.startswith("axle M5"):
        k = h - 2.7
        s = cyl((0, 0, k), (0, 0, h), 4.75, 3.3, n=20) - cyl((0, 0, h - 1.5), (0, 0, h + 1), 1.75, n=6) + cyl((0, 0, 0), (0, 0, k + .1), 2.5, n=10)
    elif i.name.startswith("washer"):
        s = cyl((0, 0, 0), (0, 0, h), 3.5 if "7" in i.name else 3, n=12)                          # its hole is under the head of the screw
    elif i.name.startswith("nut"):
        s = cyl((0, 0, 0), (0, 0, h), 3.17, n=6)
    elif i.name.startswith("insert"):
        s = cyl((0, 0, h - 1.2), (0, 0, h + .02), 3.5 if "M5" in i.name else 2.3, n=14) - cyl((0, 0, h - 1), (0, 0, h + 1), 2.5 if "M5" in i.name else 1.5, n=10)
    else:
        stop(f"{i.link}: a {i.kind} that it cannot draw: {i.name}")
    return aimed(s, i.way, foot)


def add(name, things, fine=.2, move=(0, 0, 0), mat=None):
    """Several things as one mesh. fine: how far a corner may move so that it takes fewer triangles, mm."""
    if not things:
        stop(f"nothing in dog.py makes the {name} any more")
    heap = {}
    for i in things:
        taken.add(id(i))
        of = mat or MAT.get((i.color, i.stuff)) or stop(f"{i.link}: {i.name} has a color and a material that the page does not know: {i.color} {i.stuff}")
        heap.setdefault(of, []).append(plain(i) if i.kind in ("screw", "washer", "insert") else i.shape.simplify(fine))
    got = []
    for of, L in heap.items():
        for s in L:
            V, T = mesh(s)
            got.append({"mat": of, "p": np.round(np.asarray(V, float) + move, 3).ravel().tolist(), "t": np.asarray(T).ravel().tolist()})
    meshes[name] = got


def pick(link, *names, when=lambda i: True):
    return [i for i in items if i.link == link and i.name in names and when(i)]


def same(things):
    """These are there, but another one of the same shape, mirrored, is shown for them."""
    taken.update(id(i) for i in things)


mid = lambda i, k: (i.shape.bounding_box()[k] + i.shape.bounding_box()[k + 3]) / 2
both = lambda L: L + [Item(i.name, i.shape.mirror((0, 1, 0)), i.link, i.color, i.stuff, i.kind, way=i.way * [1, -1, 1]) for i in L]
T, BOLT = "trunk", ("screw M3x8", "washer M3 6 mm")
up, front, back = (lambda i: i.way[2] > .5), (lambda i: mid(i, 0) > 0), (lambda i: mid(i, 0) < 0)
# ------------------------------------------------------------------ the body
add("hull", pick(T, "hull") + pick(T, "insert M3", when=lambda i: up(i) and mid(i, 2) > 20))         # with the brass that one sees when the lid is off
add("lid", pick(T, "lid"), fine=.25)
add("lidTrim", pick(T, "screw M3x8", when=lambda i: up(i) and mid(i, 2) > 30))
add("bayCover", pick(T, "bay cover", when=lambda i: front(i) and mid(i, 1) > 0))
same(pick(T, "bay cover"))
add("usbPlug", pick(T, "USB plug"))
add("nose", pick(T, "nose"))
add("window", pick(T, "window"))
add("camera", pick(T, "camera"), fine=.1)
add("noseTrim", both(pick(T, "screw M3x8", when=lambda i: i.way[0] > .5 and mid(i, 0) > d.PLATE - 2)))
add("shoulder", pick(T, "shoulder", when=front))
same(pick(T, "shoulder"))
add("ring", both(pick(T, "bearing 6704")), fine=.4)
add("shoulderTrim", both(pick(T, "screw M3x12")))
add("rollTrim", pick(T, *BOLT, when=lambda i: i.way[0] > .5 and abs(mid(i, 0) - d.HX) < 9))
add("tail", pick(T, "tail"))
add("plug", pick(T, "battery plug", "nut M3") + pick(T, "screw M3x8", when=lambda i: back(i) and i.way[0] < -.5 and mid(i, 2) > 10), fine=.15)
add("cap", pick(T, "cap"))
add("backPlate", pick(T, "back plate"))
add("latch", pick(T, "latch") + pick(T, "screw M3x8", when=lambda i: back(i) and i.way[0] < -.5 and mid(i, 2) < 10))
add("fuse", pick(T, "fuse", "plug pair"))
add("tray", pick(T, "tray"))
add("trayTrim", pick(T, "screw M3x8", when=lambda i: up(i) and mid(i, 2) < 5))
NAMES, of = {"PCA9685": "pca", "ESP32": "esp", "power board": "power", "5 V converter": "converter", "regulator 1": "regulator1", "regulator 2": "regulator2"}, {}
for i in items:                                                                  # what stands on a board follows it in the list
    if i.link == T and (i.name in d.BOARDS or i.name in ("pins", "plugs")):
        if i.name in d.BOARDS:
            last = NAMES.get(i.name) or stop(f"a new board: {i.name}")
        of.setdefault(last, []).append(i)
for name, L in of.items():
    add(name, L)
# where the plugs of the servos go: a row of three pins for each, on the power board
rows = [i.shape.bounding_box() for i in of.get("power", []) if i.name == "pins" and i.color == "#24272c"]
if len(rows) != 12:
    stop(f"the power board has {len(rows)} places for plugs, not 12")
places["pins"] = [[round((b[0] + b[3]) / 2, 2), round((b[1] + b[4]) / 2, 2), round(b[2] + 2.5, 2)] for b in sorted(rows)]
add("drawer", pick(T, "drawer"), fine=.3)
stops = pick(T, "stop")
add("stop", stops[:1], move=(-mid(stops[0], 0), 0, 0))
same(stops)
places["stops"] = [round(mid(i, 0), 2) for i in stops]
add("battery", pick(T, "battery"), mat="wrap")
# ------------------------------------------------------------------ a leg
H, L, K = "FL_hip", "FL_thigh", "FL_shin"
add("fork", pick(H, "fork"))
add("forkTrim", pick(H, "axle M5x12"))
add("ringHip", pick(H, "bumper"), fine=.1)
add("thigh", pick(L, "thigh"))
add("bearings", pick(L, "bearing 625ZZ"), fine=.3)
add("thighTrim", pick(L, *BOLT))
add("cover", pick(L, "cover"))
add("heel", pick(L, "heel"))
add("strip", pick(L, "strip"))
add("shin", pick(K, "shin"))
add("shinTrim", pick(K, "screw M3x8", "washer M3 7 mm"))
add("shinAxle", pick(K, "axle M5x12"))
add("ringKnee", pick(K, "bumper"), fine=.1)
add("foot", pick(K, "foot"), fine=.08)
add("bearing", [Item("bearing", d.ring(d.KNEE_BEARING), T, d.STEEL, "metal")])
add("bearing2", [Item("bearing", d.ring(d.ROLL_BEARING), T, d.STEEL, "metal")])
# the horns come with the servos (dog.mjs), with the screws in them deep in the hub of the fork; an insert sits in plastic, under a screw
same(pick(H, "horn", "roll horn", "screw M3x8", "washer M3 6 mm", "washer M3 7 mm") + pick(K, "horn") + [i for i in items if i.kind in ("insert", "servo")])
lost = sorted({f"{i.name} ({i.link})" for i in items if id(i) not in taken})
if lost:
    stop("dog.py draws parts that the page does not know: " + ", ".join(lost))


# ------------------------------------------------------------------ the servos, and the sizes
def lies(R, t, sx=1, sy=1):
    """A servo in its place: a turn and a way. Mirrored, it is itself again with its other side to the front."""
    A = np.diag([sx, sy, 1.0]) @ R
    if np.linalg.det(A) < 0:
        A = A @ np.diag([1, -1, 1.0])
    w = math.sqrt(max(0, 1 + A[0, 0] + A[1, 1] + A[2, 2])) / 2
    if w > .1:
        q = [w, (A[2, 1] - A[1, 2]) / 4 / w, (A[0, 2] - A[2, 0]) / 4 / w, (A[1, 0] - A[0, 1]) / 4 / w]
    else:
        e, v = np.linalg.eigh((A + A.T) / 2)
        q = [0, *v[:, -1]]
    return {"q": [round(float(x), 5) for x in q], "p": [round(float(x), 3) for x in np.diag([sx, sy, 1.0]) @ np.asarray(t, float)]}


lean = turn("y", d.TILT)
leg = lambda R, z: (lean @ R, lean @ [0, 0, z] + [0, -d.MID, 0])
for s in (1, -1):
    k = "L" if s > 0 else "R"
    places["hipServo" + k] = lies(*leg(d.TO_BODY["up"], 0), 1, s)
    places["kneeServo" + k] = lies(*leg(d.TO_BODY["down"], -d.L1), 1, s)
    for f in (1, -1):
        places["rollServo" + ("F" if f > 0 else "R") + k] = lies(np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0.]]), (d.X + d.BACK, d.Y0, 0), f, s)
S = d.S
size = {"x": d.X, "y": d.Y0, "out": d.HP + d.MID, "thigh": d.L1, "shin": d.L2, "knee": [d.KX, d.KZ], "sole": [-d.KX, d.FZ], "lean": d.TILT, "shank": d.LEAN, "foot": d.FOOT, "stand": d.STAND, "top": d.TOP + d.LID, "belly": d.BELLY, "nose": d.NOSE, "half": d.HALF, "swing": d.SWING, "fold": d.FOLD, "stretch": d.STRETCH,
        "case": {"L": S.L, "W": S.W, "H": S.H, "ear": S.ear, "earT": S.ear_t, "over": S.over, "hx": S.hx, "hy": S.hy, "end": S.end, "face": S.face}}
out.write_text(json.dumps({"servo": servo, "size": {k: (round(v, 4) if isinstance(v, float) else v) for k, v in size.items()}, "places": places, "meshes": meshes}))
print(servo, {k: sum(len(q["t"]) // 3 for q in v) for k, v in meshes.items()}, sum(len(q["t"]) // 3 for v in meshes.values() for q in v), "triangles")
