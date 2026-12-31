# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.6; python_version < '3.12'", "numpy==2.5.5; python_version >= '3.12'", "manifold3d==4.0.0"]
# ///
"""A robot dog for twelve standard servos. Every part comes from the numbers below.

    uv run dog.py                     print files, robot.xml, robot.urdf, parts.md, build.md. 5 seconds, 4 minutes more if it finds PrusaSlicer and has to weigh new parts
    uv run dog.py check               does anything meet over the whole travel, can it be put together, are the cables long enough. 10 seconds
    uv run dog.py strength            does every loaded part hold. 15 minutes
    uv run dog.py look [thigh]        pictures of the dog, or of one part
    uv run dog.py guide               build.md with new pictures. 2 minutes
    uv run dog.py check SERVO=MG996R  other numbers, this once; or change them here

x points forward, y to the left, z up, in millimetres; 0 is the middle of the body at the height of the roll axes.
A leg is drawn once, for the front left. Every part has a function of its own: hull(), fork(), thigh(), shin() ... Change one, run check, look at it.
"""
import math
import sys
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
from shapes import *  # noqa: E402,F403
from shapes import m3 as m3s  # noqa: E402

# ------------------------------------------------------------------ THE NUMBERS. Change them here.

SERVO = "DS3235"                # all twelve. DS3218, DS3225, DS3235: the same case, the same parts. MG996R: a smaller dog
SIZES = {"DS3235": (100, 105, 36, 36, 76, 52), "MG996R": (80, 85, 20, 32, 76, 36)}  # what a servo can carry: thigh, shin, how far the thigh leans back, travel
SERVO = next((w[6:] for w in sys.argv[1:] if w.startswith("SERVO=")), SERVO)
L1, L2, TILT, SWING, FOLD, STRETCH = SIZES.get(SERVO, SIZES["DS3235"])
# L1, L2: thigh and shin, axis to axis, mm. TILT: degrees the thigh leans back while the dog stands, foot under the hip. Travel from standing, degrees: SWING of the thigh, FOLD and STRETCH of the knee
X, Y0 = 130, 35                 # the roll axes: half the distance along the body, half the distance across
FOOT = 11.5                     # radius of the foot
ROLL = 14                       # travel of the leg out and in, degrees

HALF, TOP, BELLY = 50.5, 40.5, -37        # the body: half its width, its upper edge without the lid, its underside
WALL, LID, CUT = 2.0, 3.0, 2.4  # walls of the body, the lid, the cut along the edges of the deck
GRID = 20                       # holes of the top plate, M3, this far apart
BATTERY = (107, 34, 25, 181)    # length, width, height, grams: 3S LiPo 2200 mAh. Up to 34.5 wide, 26 high and 150 long go in
BATTERY_X = -8                  # where its middle sits, a longer one further back. Move the two stops on the drawer and it moves
PAYLOAD = 150                   # grams on the top plate that the simulation carries
BED = 210                       # side of your printer's bed. Smaller: full beds and stand are made for it. Body, lid and drawer need 210 all the same
REST = 60                       # seconds without a command until the dog lies down by itself: standing heats the knees as much as walking

DARK, BLACK, ACCENT = "#50565e", "#1b1d21", "#f2641a"        # body and thighs, graphite; forks, shins, window and all that is soft; the rings on the hips, if you like: orange
METAL, STEEL, BRASS, CABLE = "#a9afb7", "#8b9097", "#c99b3f", "#0e0f10"

# what is bought. Case L, W, H; underside of the ears above the bottom; ears thick, over both; holes along, across; shaft from the end; face of the metal horn above the bottom; grams
# The height of the horn is measured by nobody yet: TEST_FIRST_servo shows yours, step 1 of build.md says how. Write it here before you print the rest
CASES = {"DS3235": (40, 20, 40.4, 27.7, 3, 54.5, 49.5, 10, 10.2, 46.8, 60), "MG996R": (40.9, 20, 37, 26.8, 2.7, 54, 49.5, 10, 10.1, 44.0, 55)}
CASES["DS3225"] = CASES["DS3218"] = CASES["DS3235"]
HORN = (10, 2.5, 7, 4.5)        # round metal horn, 25 teeth: radius, thick, circle of its four M3 threads, hub
KNEE_BEARING = (5, 16, 5)       # 625ZZ: bore, outside, wide. Hip and knee
ROLL_BEARING = (20, 27, 4)      # 6704: around the axle of the roll joint
INSERT3, SHORT3, INSERT5 = (4.0, 4.6, 5.7), (4.0, 4.6, 3.0), (6.5, 7.1, 5.8)     # heat-set inserts: hole, outside, long. From the drawing of CNC Kitchen
WASHER6, WASHER7 = (3.0, .5), (3.5, .5)   # washers for M3: radius, thick. DIN 433 under the ears and in the hub, DIN 125 on the horns of hip and knee
FIT = .3                        # play around what goes into a pocket
PRESS = .05                     # what a bearing seat is wider than the bearing. Your printer decides: print TEST_FIRST
AXLE = .04                      # what the axle of the roll joint is thinner than the bearing on it, on the radius. TEST_FIRST_plate has a stub of it

for word in [w for w in sys.argv[1:] if "=" in w]:
    key, value = word.split("=")
    if key not in globals():
        sys.exit(f"{key} is not one of the numbers in dog.py")
    globals()[key] = value if isinstance(globals()[key], str) else float(value)

# ------------------------------------------------------------------ what follows from them

S = SimpleNamespace(**dict(zip("L W H ear ear_t over hx hy end face grams".split(), CASES[SERVO])))
HP = 17.0                       # the horn of the hip servo: this far outside the roll axis
EAR = S.face - S.ear            # the plate under the ears: this far behind the face of the horn
OUT = S.face + 7.8              # outside of the thigh, from the face of its horns
GAP = 1.5                       # between thigh and outer cheek
RUB = (8.8, 10.4, 1.2)          # a raised ring on the inner face of that cheek, .3 mm before the thigh: when the dog falls on its side the blow goes through it, past the balls of the bearing
ARM, CAP = 8.0, 7.0             # the cheeks: with the horn, with the axle
BOSS = 2.7                      # the round boss on the outer cheek: the head of the axle lies 1 mm deep in it
RIM = 4.4                       # the soft ring around it: the dog falls on this, not on a screw
ROUND, SEAM = 23.0, 0.8         # the ends of the thigh are round about their axles. Fork and shin are hollowed to match: the same gap everywhere
BACK, FRONT = -17.0, 17.0       # the hip fork along the roll axis; its back lies on the horn of the roll servo
FORK_TOP = 40.5                 # height of the fork above the roll axis
HX = X + BACK - EAR             # outside of the two bulkheads
BAY = EAR - 2.1                 # so deep are the covers that hide the roll servos behind the forks
PLATE = X + 24                  # outside of the two end plates
NOSE, END = PLATE + 24, PLATE + 14        # the front face; the back
KEEL, WAIST = 65.0, 57.6        # the lower chamfer: y + |z| on it. Slimmer in the middle, where the knees of the front legs swing back
WAIST_X = (62, 5.2)             # that pocket ends here, with a ramp so long
SPINE = 20.4                    # half the width of the bridge between the hips
TUNNEL = (18.2, -34.4, -5.4)    # the way of the battery: half its width, floor, roof
HEAD, SHANK, TIGHT = (2.75, 3.0), 1.7, 1.6  # M3 socket head: radius, height; the hole it passes; the same where it must not slip
KX, KZ = -L1 * math.sin(math.radians(TILT)), -L1 * math.cos(math.radians(TILT))
LEAN = -math.degrees(math.asin(-KX / L2))       # of the shin
FZ = -math.sqrt(L2 ** 2 - KX ** 2)
STAND = FOOT - KZ - FZ          # the roll axes above the floor
WALL3 = 1.65 if SERVO == "MG996R" else 1.95     # plastic around the hole of an M3 insert beside a servo. 1.6 is the least by the drawing of CNC Kitchen; the longer case of the MG996R leaves no more
LIP = S.hx / 2 - S.L / 2 - FIT - INSERT3[0] / 2 - WALL3     # so much the plate under the far ear may give way to the servo that is tilted in
CLOSE = S.hx / 2 + S.end - S.L / 2 - INSERT3[0] / 2 - S.end - FIT - WALL3     # and the other one
MID = OUT / 2 + .5              # middle of the leg, from the face of the horn


# ------------------------------------------------------------------ bought things, each in its own frame

def servo():
    """Shaft along +z, 0 at the face of its horn, the long end to -x."""
    z0, x1 = -S.face, S.end
    case = box((x1 - S.L, -S.W / 2, z0), (x1, S.W / 2, z0 + S.H - 3), .6) + box((x1 - S.L + 1, -S.W / 2 + .4, z0 + S.H - 4), (x1 - 1, S.W / 2 - .4, z0 + S.H - .9), .4)
    ears = box(((x1 - S.L / 2) - S.over / 2, -S.W / 2, z0 + S.ear), ((x1 - S.L / 2) + S.over / 2, S.W / 2, z0 + S.ear + S.ear_t), .3)
    for x, y in ear_holes():
        ears -= cyl((x, y, -40), (x, y, 0), 2.2)
    boss = cyl((0, 0, z0 + S.H - 1.5), (0, 0, z0 + S.H), 6.5)
    lead = box((x1 - .5, -3.6, z0 + 3.5), (x1 + 4.5, 3.6, z0 + 7.5), .6)
    return case + ears + boss + lead


def ear_holes():
    m = S.end - S.L / 2
    return [(m + a * S.hx / 2, b * S.hy / 2) for a in (1, -1) for b in (1, -1)]


def horn():
    """On the same frame: its face at 0, the button head of the middle screw, M3 x 6, above it."""
    r, t, ring, hub = HORN
    h = cyl((0, 0, -t), (0, 0, 0), r, c=.3) + cyl((0, 0, S.H - S.face + .3), (0, 0, -t + .1), hub)
    for a in range(45, 360, 90):
        x, y = ring * math.cos(math.radians(a)), ring * math.sin(math.radians(a))
        h -= cyl((x, y, -9), (x, y, 1), 1.5)
    return h + M.batch_hull([cyl((0, 0, -.1), (0, 0, .5), 2.85), cyl((0, 0, -.1), (0, 0, 1.65), 1.8)]) - cyl((0, 0, .6), (0, 0, 3), 1.0, n=6)


def ring(b):
    """A ball bearing around z, from 0 to its width."""
    d, D, w = b
    out = cyl((0, 0, 0), (0, 0, w), D / 2, c=.3) - cyl((0, 0, -1), (0, 0, w + 1), d / 2)
    r0, r1 = d / 2 + (D - d) * .13, D / 2 - (D - d) * .13
    groove = cyl((0, 0, -1), (0, 0, .35), r1) - cyl((0, 0, -2), (0, 0, 1), r0)
    return out - groove - groove.translate((0, 0, w + .65))


def washer(w, bore=1.6):
    """Under the head of a screw: from 0 to its thickness."""
    return cyl((0, 0, 0), (0, 0, w[1]), w[0]) - cyl((0, 0, -1), (0, 0, w[1] + 1), bore)


def m3(length):
    """Socket head screw: the underside of its head at 0, the thread to -z."""
    return cyl((0, 0, 0), (0, 0, HEAD[1]), HEAD[0], c=.25) + cyl((0, 0, -length), (0, 0, .1), 1.5) - cyl((0, 0, 1.4), (0, 0, 4), 1.44, n=6)


def m5(length=12):
    """Button head, the axle of hip and knee."""
    return M.batch_hull([cyl((0, 0, 0), (0, 0, 1), 4.75), cyl((0, 0, 0), (0, 0, 2.75), 2.9)]) + cyl((0, 0, -length), (0, 0, .1), 2.45) - cyl((0, 0, 1.2), (0, 0, 4), 1.73, n=6)


def insert(i):
    """From its mouth at 0 down."""
    hole, outside, long = i
    d = 5 if i is INSERT5 else 3
    k = cyl((0, 0, -long), (0, 0, 0), outside / 2 - .3) + cyl((0, 0, -long * .4), (0, 0, -.2), outside / 2, n=20) + cyl((0, 0, -long * .9), (0, 0, -long * .55), outside / 2, n=20)
    return k - cyl((0, 0, -99), (0, 0, 9), d / 2)


# ------------------------------------------------------------------ the leg. Hip fork: around the roll axis, y outwards. Thigh, shin: 0 on the shaft and at the face of the horn, y outwards, straight down

def octo(r, x0, x1, z0, z1, c):
    return bevel([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], c)


def horn_seat(shape, up, slot):
    """Four M3 with 7 mm washers through a cheek ARM thick into the horn on its far side (its face at y = 0), and the groove through which the horn with its middle screw slides in. slot: +1 or -1, the side of the groove along z."""
    r = HORN[2] * math.sqrt(.5)
    for a in (1, -1):
        for b in (1, -1):
            shape -= drop((a * r, -ARM - 9, b * r), (a * r, 1, b * r), TIGHT, up) + drop((a * r, -ARM - 20, b * r), (a * r, -5, b * r), WASHER7[0] + .2, up)
    return shape - cyl((0, -2.7, 0), (0, 1, 0), 4.2) - box((-4.2, -2.7, 0), (4.2, 1, slot * 60))


def axle_boss(y, more=0.0):
    """On the outside of an outer cheek whose inner face is at y: a round boss, narrower at its foot, so that the soft ring snaps on. Below, as it prints, a wedge carries it; it is hidden in the ring and keeps it from turning."""
    o = y + CAP
    b = cyl((0, o - .5, 0), (0, o, 0), 8.5 + more) + cyl((0, o - .01, 0), (0, o + BOSS, 0), 8.5 + more, 9.0 + more)
    wedge = M.batch_hull([cyl((0, o + BOSS - .3, 0), (0, o + BOSS - .2, 0), 8.9 + more), cyl((-2.4, o - .5, 0), (-2.4, o - .4, 0), 8.9 + more)])
    return b + (wedge ^ box((-20, o - .5, -6.4), (-4, o + BOSS, 6.4)))


def axle_seat(shape, y, up):
    """The M5 axle through that cheek: the insert goes in from outside, down to the inner face, and the head of the screw then lies on it."""
    return shape - drop((0, y - 5, 0), (0, y + INSERT5[2] + .2, 0), INSERT5[0] / 2, up) - cyl((0, y + INSERT5[2] + .1, 0), (0, y + 20, 0), 5.3)


LIP_X = 2.4                     # the arch of the fork is deeper by this than its hub, where nothing of the body is in the way


def rub(y):
    """The raised ring on an inner face at y."""
    return cyl((0, y - RUB[2], 0), (0, y + .5, 0), RUB[1] - .4, RUB[1] + .3) - cyl((0, y - 9, 0), (0, y + 9, 0), RUB[0])


def fork():
    """Holds the hip servo on both sides and turns about the roll axis. Four, two of them mirrored. Prints standing on its back."""
    o, i = HP + OUT + GAP + CAP, HP + OUT + GAP              # outside and inside of the outer cheek
    hollow, z1, rim = ROUND + SEAM, 35.2, round(EAR - S.ear_t - 1.1, 3)                         # rim: inside of it the end of the thigh is lower, see there
    arch = prism(bevel([(o, -13), (o, FORK_TOP), (27.6, FORK_TOP), (26.8, z1), (10, z1 + 3.2), (-3.5, z1 + 3.2), (-7.3, 26), (-7.3, -15.5), (HP, -15.5), (HP, 14), (HP + 1.6, 16.3), (HP + rim / 2, 21), (HP + rim - 3.4, hollow), (i, hollow), (i, -13)], [1.5, 14, 0, 0, 0, 4, 0, 3, 0, 0, 0, 0, 0, 5, 0]), BACK, FRONT + LIP_X, "x", ends=(0, 2))
    arch += box((BACK, HP + 1, 12), (FRONT + LIP_X - 2, i + 1, hollow + 1)) - cyl((0, HP - 9, 0), (0, i - GAP - FACET, 0), hollow, n=96) - cyl((0, i - GAP - FACET - .01, 0), (0, i, 0), hollow, hollow - FACET - GAP, n=96)     # its roof is hollow, as round as the end of the thigh
    plan = prism([(BACK, -30), (FRONT, -30), (FRONT, HP), (FRONT + LIP_X, HP + LIP_X), (FRONT + LIP_X, 27), (13.5, 58), (13.5, o + 9), (BACK, o + 9)], -60, 60, "z")          # from above it gets narrower outwards. Only in front: its back lies on the bed
    foot = prism(bevel([(BACK, 60), (BACK, -13), (13.5, -13), (13.5, 60)], [0, 9, 7, 0]), HP + 1, 120, "y") + box((-99, -30, -99), (99, HP + 2, 99))        # the lower end of the outer cheek is eight-sided
    f = (arch ^ foot ^ plan) + cyl((BACK, 0, 0), (FRONT, 0, 0), 14) + axle_boss(i) + rub(i)
    f -= box((-99, -30, -30), (99, -12.8, 30))                                                                      # flat towards the bridge of the body
    f -= cyl((BACK + 5, 0, 0), (6.5, 0, 0), 10.3) + cyl((6.4, 0, 0), (12.7, 0, 0), 10.3, 4)      # the hub is hollow: in here lie the screws of both horns
    f += axle(FRONT - 3) + (cyl((FRONT - 3, 0, 0), (FRONT + .6, 0, 0), 11.3) - box((-99, -30, -30), (FRONT, -12.8, 30)))
    f -= channels(FRONT - 12)
    r = HORN[2] * math.sqrt(.5)
    for a in (1, -1):
        for b in (1, -1):
            f -= cyl((BACK - 1, a * r, b * r), (BACK + 9, a * r, b * r), TIGHT)
    f -= cyl((BACK - 1, 0, 0), (BACK + 9, 0, 0), 4.2)
    f = horn_seat(f.translate((0, -HP, 0)), (1, 0, 0), -1).translate((0, HP, 0))
    f -= prism(octo(0, -9, 9, -8.6, 8.6, 3), -20, -2, "y")                                                          # through this window the screws of the horns go in
    for s in (1, -1):                                                                           # and through these the cables, plugs first: in the middle of the way that the end of the thigh swings. In front for a front leg, behind for a rear one
        w = [(s * 10 - 2.8, 16.0), (s * 10 + 2.8, 16.0), (s * 10 + 2.8, 24.0), (s * 10 - 2.8, 24.0)]
        f -= prism(bevel(w, [0, 0, 1.9, 1.9]), -14, HP + 8.4, "y")
        for g0, y0, g1, y1 in ((0, HP - 1.2, 1.2, HP + .1), (1.6, -7.4, 0, -5.8)):                   # no edge for them to rub on
            f -= M.hull_points(np.array([(x, y, z) for g, y in ((g0, y0), (g1, y1)) for x, z in inset(w, -g)]))
        f -= box((s * 15.8, -20, 18.2), (s * 30, HP + .5, 21.8))                                     # a cable tie lies in here, around cable and web
    return axle_seat(f, i, (1, 0, 0))


def axle(x0):
    """The axle of the roll joint, printed with the fork."""
    return cyl((x0, 0, 0), (FRONT + 6.5, 0, 0), ROLL_BEARING[0] / 2 - AXLE, c=.4)


def channels(x0):
    """The axle is solid but for four channels for the hex key."""
    r = HORN[2] * math.sqrt(.5)
    return join([cyl((x0, a * r, b * r), (FRONT + 9, a * r, b * r), 1.85) for a in (1, -1) for b in (1, -1)])


HIP_W, KNEE_W, Y1, FACET = 17.5, 14.0, 7.0, 7.4      # the thigh: half its width at the hip and at the round end of the knee, where it begins, its long outer edges
SKIN = 2.4                      # its walls beside the servos
SLOT = (12, 1.5, 6.5)           # air slots: half their length, half their width, how far apart. The same behind on the thighs and below the body


def wide(z):
    """Half the width of the thigh: tapered from the hip to the knee."""
    return HIP_W + (KNEE_W - HIP_W) * min(max(-z / (L1 + ROUND), 0), 1)


def bar(d=0.0):
    """The outside of the thigh, or with d the same d further in: tapered, its ends round, its edges cut."""
    a, b, c = Y1 + d, OUT - d, .4142 * d
    at = lambda z: [(x, y, z) for w in (wide(z) - d,) for x, y in ((-w, Y1 + 4 + c), (-w + 4 - c, a), (w - 4 + c, a), (w, Y1 + 4 + c), (w, OUT - FACET - c), (w - FACET + c, b), (FACET - c - w, b), (-w, OUT - FACET - c))]
    r = ROUND - d
    ends = M.batch_hull([cyl((0, y0, z), (0, y1, z), r0, r1, n=96) for z in (0, -L1) for y0, y1, r0, r1 in ((a, Y1 + 4 + c, r - 4 + c, r), (OUT - FACET - c, b, r, r - FACET + c))])
    return M.hull_points(np.array(at(ROUND + 1) + at(0) + at(-L1 - ROUND - 1))) ^ ends


def thigh():
    """A box around two servos, horns to the body, bearings in its outer wall. Four, all the same: turned about its long axis it fits the other side. Prints on its outer face."""
    rim = EAR - S.ear_t - 1.6                                                                   # so high are the ends beside the ears
    w = S.W / 2 + FIT
    a, b = S.end + FIT, S.over / 2 + (S.end - S.L / 2) + .85                                    # case and ear, from the shaft to its near end; the washers need the half millimetre
    c, d = S.L - S.end + FIT, S.over / 2 - (S.end - S.L / 2) + .85                              # and to its far end
    t = bar() + join([cyl((0, OUT - 12, z), (0, OUT, z), 11.6, c=1.0) for z in (0, -L1)])       # the seats of the bearings stand out of the edges
    room = box((-w, -1, -L1 - b), (w, S.face + .5, b))
    y0, y1, e = EAR + 13, OUT - 2.6, ROUND - SKIN                                                # behind the ears it is hollow up to its walls: here the cables pass the servos
    at = lambda z, y0: [(s * x, y, z) for q in (wide(z) - SKIN,) for s in (1, -1) for x, y in ((w, y0), (q, y0 + q - w), (q, OUT - FACET - 1.6), (q - FACET + SKIN - 1, y1))]
    room += M.hull_points(np.array(at(e, y0 + e - b) + at(b, y0) + at(0, y0) + at(-L1 - b, y0) + at(-L1 - e, y0 + e - b))) - box((-7.4, 0, b - .9), (7.4, STRIP[1] + 2.2, 99))
    for s in (1, -1):                                                                           # and so are its thick sides: beside the hip servo, and between the two
        q = lambda z: wide(z) - SKIN
        pocket_ = lambda z0, z1, x0, top: M.hull_points(np.array([(s * x, y, z) for z in (z0, z1) for x, y in ((x0, top + q(z) - x0), (q(z), top), (q(z), y0 + 5), (x0, y0 + 5))]))
        room += pocket_(-c + 2, a - 2, w + 1.7, Y1 + 5) + pocket_(d + 4 - L1, -d - 4, w - .1, Y1 + 5)
    plate = lambda deep, z0, z1: prism([(-20, EAR), (20, EAR), (20, EAR + deep + 5), (w, EAR + deep + 5), (w - 5, EAR + deep), (5 - w, EAR + deep), (-w, EAR + deep + 5), (-20, EAR + deep + 5)], z0, z1, "z")
    for z, k in ((0, 1), (-L1, -1)):                                                            # what the ears are screwed to. Thin where the cable leaves the servo: that end goes in first, tilted
        room -= plate(4.0, *sorted((z + k * (a + CLOSE), z + k * b)))
        room -= plate(8, *sorted((z - k * c, z - k * (d + .7)))) - prism([(EAR - 1, z - k * c), (EAR + 8, z - k * c), (EAR + 3, z - k * (c + LIP)), (EAR - 1, z - k * (c + LIP))], -40, 40, "x")
    t -= room ^ (bar(2.0) + box((-w, -9, -L1 - b), (w, EAR + 5, b)))
    for z in (0, -L1):                                                                          # lugs that end .4 mm before the cheek with the horn: when the dog falls on its side the blow goes past the servo
        t += (cyl((0, .4, z), (0, Y1 + 5, z), 13.4, min(wide(z) - .3, 15)) ^ box((-20, 0, z - 9), (20, Y1 + 5, z + 9))) - box((-w, -1, z - 20), (w, 99, z + 20))
    for z, k in ((0, 1), (-L1, -1)):
        t -= box((-w, -1, z), (w, rim, z + k * 40)) + cyl((0, -1, z), (0, Y1 + 4, z), HORN[0] + .6)       # above the ears the ends are open
    t -= prism([(-9, 9 - rim), (rim, 18), (rim, 99), (-9, 99)], -40, 40, "x")                     # at the hip the end is lower towards the body: there the cables bend
    n = b + .9                                                                                  # both cables leave here: out through a hole in the end, then inwards in a channel under strip()
    t -= box((-4.9, -1, n), (4.9, STRIP[1] - 5, 40)) + box((-5.2, EAR + 4.5, b - .5), (5.2, STRIP[1] - 5, 40))
    t -= prism([(-5.2, STRIP[2]), (5.2, STRIP[2]), (4.7, 24), (-4.7, 24)], -1, STRIP[1] + .2, "y")
    t += join([prism([(y - .9, n - .2), (y + .9, n - .2), (y + .3, STRIP[2] - 1.05), (y - .3, STRIP[2] - 1.05)], -5, 5, "x") for y in (17.4, 21.4)])         # the ribs that hold them there
    t -= M.hull_points(np.array([(x, y, z) for x in (-4.9, 4.9) for y, z in ((EAR + 4.49, n + .01), (EAR + 4.49, n - .7), (EAR + 3.7, n + .01))]))
    for z in (0, -L1):
        t += cyl((0, S.face + .5, z), (0, OUT - 1, z), 10.4)
        r = KNEE_BEARING[1] / 2 + PRESS
        t -= cyl((0, OUT - KNEE_BEARING[2] - .2, z), (0, OUT + 1, z), r) + cyl((0, OUT - KNEE_BEARING[2] - 2.0, z), (0, OUT - KNEE_BEARING[2] - .1, z), 5.4, r - 1) + cyl((0, 40, z), (0, OUT, z), 5.4) + cyl((0, OUT - .5, z), (0, OUT + .01, z), r, r + .5)
    for x, y in ear_holes():
        for z, s in ((0, 1), (-L1, -1)):
            t -= cyl((y, EAR - 1, z + s * x), (y, EAR + (INSERT3 if x < 0 else SHORT3)[2] + 1, z + s * x), INSERT3[0] / 2) + cyl((y, EAR, z + s * x), (y, EAR + 7, z + s * x), SHANK)
    free = L1 - 2 * (S.L - S.end)                                                               # between the two servos
    k = int((free + 2) / SLOT[2] - 1) // 2
    t -= join([slot(MID, -L1 / 2 + SLOT[2] * q) for q in range(-k, k + 1)])                     # the servos breathe, behind only
    q = -L1 - S.over / 2 - (S.end - S.L / 2) - .95
    for s in (1, -1):                                                                           # cover() and heel() click into these
        t -= prism([(s * (w - .1), q - .3), (s * (w + .5), q - 1.1), (s * (w - .1), q - 1.9)], Y1 + .8, rim + .01, "y")
        t -= prism([(s * (w - .1), Y1 + .45), (s * (w + .5), Y1 + 1.1), (s * (w - .1), Y1 + 1.75)], -L1 / 2 - free / 2 - 1, -L1 / 2 + free / 2 + 1, "z")
    return t


def heel():
    """Closes the round end at the knee, where the servo went in. It clicks in from below. Four."""
    w, z = S.W / 2 + .15, -L1 - S.over / 2 - (S.end - S.L / 2) - .95
    h = box((-w, Y1 + .1, z), (w, EAR - S.ear_t - 1.8, z - 9))
    return (h + join([prism([(s * (w - .1), z - .4), (s * (w + .4), z - 1.1), (s * (w - .1), z - 1.8)], Y1 + 1.2, EAR - S.ear_t - 2.8, "y") for s in (1, -1)])) ^ bar(.05)


def slot(y, z):
    """One air slot through the back wall of the thigh."""
    h, r, _ = SLOT
    return prism(bevel([(y - h, z - r), (y + h, z - r), (y + h, z + r), (y - h, z + r)], r - .05), -30, -S.W / 2 + .5, "x")


STRIP = (15.6, 41.0, 21.4)      # from, to along y; its underside


def strip():
    """Closes the channel in the round end of the thigh, TPU: pressed in from outside over the cables, it clamps them against two ribs. Four."""
    y0, y1, z = STRIP
    return prism([(-5.15, z), (5.15, z), (4.65, 24), (-4.65, 24)], y0, y1, "y") ^ cyl((0, 0, 0), (0, 99, 0), ROUND - .05, n=96)


def cover():
    """The lid between the two servos of a thigh. It clicks into the walls; behind it lies the cable of the knee. Its slots let the warm air out that comes in through those of the thigh; a bar behind each slot keeps the light from falling through. Four."""
    h, w = L1 / 2 - (S.L - S.end) - 1.2, S.W / 2 + .1
    c = prism([(-w, Y1 + .2), (w, Y1 + .2), (w, Y1 + .7), (w + .4, Y1 + 1.1), (w, Y1 + 1.5), (w, Y1 + 2), (-w, Y1 + 2), (-w, Y1 + 1.5), (-w - .4, Y1 + 1.1), (-w, Y1 + .7)], -L1 / 2 - h, -L1 / 2 + h, "z")
    n = int((2 * h - 7) / SLOT[2]) + 1
    row = -L1 / 2 + SLOT[2] * (np.arange(n) - (n - 1) / 2)
    c -= join([prism(bevel([(-7, z - 1.5), (7, z - 1.5), (7, z + 1.5), (-7, z + 1.5)], 1.45), Y1 - 1, Y1 + 9, "y") for z in row])
    c += join([box((-9.6, Y1 + 3, z - 2.2), (9.6, Y1 + 3.8, z + 2.2)) for z in row] + [box((s * 7.8, Y1 + 1, row[0] - 2.2), (s * 9.6, Y1 + 3.8, row[-1] + 2.2)) for s in (1, -1)])
    return c - cyl((0, Y1 - 1, -L1 / 2 + h + 1.8), (0, Y1 + 1.2, -L1 / 2 + h + 1.8), 3)          # for a fingernail


CALF = 7.8 if SERVO == "MG996R" else 11         # the shin just below the knee: at most so deep, so that it breaks before the fork
ANKLE, SHANK_W = 14, 8.6        # the rubber of the foot ends so far above its middle; half the thickness of the shin there


def back(z):
    """The back of the shin: one flat plane, on which it prints. From the knee to the foot it comes forward by 5 degrees."""
    return -17.5 + (17.5 - SHANK_W) * -z / (L2 - ANKLE)


def front(z):
    """Its front: one straight line from the knee to the foot. Folded as far as it goes, the thigh lies just before it; and never deeper than CALF."""
    f = math.radians(180 - (TILT - LEAN + FOLD + 1))
    x0 = min((22 * math.sin(f) - wide(22 - L1) - 1.1) / math.cos(f), back(-22) + CALF)
    return x0 + (SHANK_W - x0) * (z + 22) / (22 + ANKLE - L2)


def pit():
    """The room in which the round end of the thigh turns, SEAM away from it everywhere."""
    g, k = SEAM, .4142 * SEAM
    turns = [(-.01, 15.6 + g), (Y1 - g, 15.6 + g), (Y1 - g, ROUND - 4 + k), (Y1 + 4 - k, ROUND + g), (OUT - FACET + k, ROUND + g), (OUT + g, ROUND - FACET + k), (OUT + GAP, ROUND - FACET + k)]
    return join([cyl((0, a, 0), (0, b, 0), r, q, n=96) for (a, r), (b, q) in zip(turns[:-1], turns[1:]) if b > a])


def shin():
    """Fork and calf in one. Four, two of them mirrored. It lies on its flat back while it prints."""
    o, i, ankle, h = OUT + GAP + CAP, OUT + GAP, ANKLE - L2, SHANK_W
    edge = [(back(13), 13), (12.5, 13), (12.5, -4), (front(-23), -23), (back(-23), -23)]
    c = [9.5, 5.5, 4, 0, 0]
    s = (prism(bevel(edge, c), -ARM, 0, "y", ends=(1.8, 0)) + prism(bevel(edge, c), i, o, "y", ends=(0, 1.8))) ^ box((-60, -60, -22), (60, 90, 60))
    at = lambda z, y0, y1, c, d=0.0: [np.array([x, y, z]) for x, y in bevel([(back(z) + d, y0 + d), (front(z) - d, y0 + d), (front(z) - d, y1 - d), (back(z) + d, y1 - d)], c)]
    calf = at((-29 + ankle) / 2, MID - 13.5, MID + 13.5, 3.0)
    s += M.hull_points(np.array(at(-20, -ARM, o, 1.8) + at(-29, 2 - ARM, o - 2, 2.2) + calf))     # beside the cheeks it ends lower than in the middle: there it breaks first, before fork and thigh
    s += M.hull_points(np.array(at(-15, 9, OUT - 7, 1.8) + at(-26, 4, OUT - 2, 1.8)))
    s += M.hull_points(np.array(calf + at(ankle + .8, MID - h, MID + h, 2.6)))
    s += M.hull_points(np.array(at(ankle, MID - h, MID + h, 2.4, .6) + at(ankle + 1.5, MID - h, MID + h, 2.4, .6)))        # a small groove between shin and rubber
    s -= pit()
    s += rub(i) + axle_boss(i)
    q, k = h - SOLE, math.tan(math.radians(45) + math.atan((17.5 - h) / (L2 - ANKLE)))           # the stub in the foot: a wedge, so that it prints without support above its back
    stub = lambda z, x0, c: [(x, y, z) for x, y in bevel([(x0, MID - q), (q, MID - q), (q, MID + q), (x0, MID + q)], c)]
    s += M.hull_points(np.array(stub(ankle + 1, -q, 1.8) + stub(ankle, -q, 1.8) + stub(ankle - 10, -q + 10 * k, .4)))
    s -= box((-30, MID - 9, ankle - 5.5), (30, MID - q + .9, ankle - 3)) + box((-30, MID + q - .9, ankle - 5.5), (30, MID + 9, ankle - 3))
    return axle_seat(horn_seat(s, (1, 0, 0), 1), i, (1, 0, 0))


SOLE = 1.8                      # how thick the rubber lies around the end of the shin


def foot():
    """Soft, TPU: a ball that runs up into the shin as an ankle. Pushed on; two ribs inside hold it. Four."""
    z, h, q = ANKLE - L2, SHANK_W, SHANK_W - SOLE
    at = lambda z, d, c: [(x, y, z) for x, y in bevel([(d - h, MID - h + d), (h - d, MID - h + d), (h - d, MID + h - d), (d - h, MID + h - d)], c)]
    f = M.batch_hull([ball((0, MID, -L2), FOOT, 64), M.hull_points(np.array(at(z, 0, 2.6) + at(z - 2, 0, 2.6)))])
    k = math.tan(math.radians(45) + math.atan((17.5 - h) / (L2 - ANKLE)))
    stub = lambda z, x0, c: [(x, y, z) for x, y in bevel([(x0, MID - q - .05), (q + .05, MID - q - .05), (q + .05, MID + q + .05), (x0, MID + q + .05)], c)]
    hole = M.hull_points(np.array(stub(z + 1, -q - .05, 1.8) + stub(z, -q - .05, 1.8) + stub(z - 10.3, 10 * k - q - .05, .4)))
    ribs = box((-7, MID - 9, z - 5.1), (9, MID - q + .7, z - 3.4), .3) + box((-7, MID + q - .7, z - 5.1), (9, MID + 9, z - 3.4), .3)
    return (f ^ box((-99, -99, -L2 - FOOT + .4), (99, 99, 99))) - (hole - ribs)


def bumper(r=12.4):
    """The soft ring on the outer end of an axle, TPU. It snaps over the boss and cannot turn on it; around y, 0 on the cheek. The same for hip and knee."""
    k = M.batch_hull([cyl((0, 0, 0), (0, RIM - .9, 0), r), cyl((0, 0, 0), (0, RIM, 0), r - .9)])
    return k - axle_boss(-CAP, -.05) - cyl((0, BOSS - .01, 0), (0, RIM + 1, 0), 8.95)


# ------------------------------------------------------------------ the body

def section(w, top, c, cut=0.0, bottom=BELLY):
    """Its outline seen from the front: straight sides, a wide chamfer below."""
    half = [(c + bottom, bottom), (w, -(c - w)), (w, top - cut)] + ([(w - cut, top)] if cut else [])
    return np.array(half + [(-y, z) for y, z in half[::-1]])


OUTLINE = section(HALF, TOP + LID, KEEL, CUT)               # of nose, tail and shoulders


def both(shape):
    return shape + shape.mirror((0, 1, 0))


SHOULDER_SCREWS = [(16.0, 34.6), (25.0, -23.2)]             # y, z, and the same on the other side
COVER_SCREWS = [(36.0, 18.0), (36.0, 30.0)]
LID_SCREWS = [(a * x, b * y) for a in (1, -1) for b in (1, -1) for x, y in ((80, GRID / 2), (60, 44))]        # x, y: in line with the grid
TRAY_SCREWS = [(61, 24.5), (61, -24.5), (-60, 24.5), (-60, -24.5)]
TRAY = -4.6                     # its underside
FLOOR = TRAY + 2.2
AIR = [(-51, -19.5), (-15.5, 15.5), (19.5, 51)]             # warm air leaves through a gap under the lid, here

# boards on the tray: name, (x, y) of the middle, size along x, along y, height above and below the board, grams
BOARDS = {"PCA9685": ((-33.0, 0), 62.5, 25.4, 9.0, 2.0, 9), "ESP32": ((39.6, 16.95), 28.2, 55.3, 3.3, 22.0, 10), "power board": ((-19.0, 30.4), 70, 30, 11, 4.0, 38),
          "regulator 1": ((-24.5, -30.4), 43, 32, 12.5, 0, 36), "regulator 2": ((24.5, -30.4), 43, 32, 12.5, 0, 36), "5 V converter": ((12.5, -1.5), 22, 16.6, 5, 0, 4)}


def groups():
    """The power board, 10 x 24 holes, rows A to J, columns 1 to 24. For each regulator: the first column of its plugs, how many, its plus rail from, to, the columns for the wires of the regulator."""
    return [(3, 4, 2, 8, (7, 8)), (11, 4, 10, 16, (15, 16)), (19, 4, 18, 24, (23, 24))] if SERVO in ("DS3218", "DS3225") else [(5, 6, 2, 11, (2, 3)), (15, 6, 14, 23, (22, 23))]


USB = (BOARDS["ESP32"][0][0], FLOOR + 22.0 + 1.6 + 1.5)     # x, z of the port in the left wall


def hull():
    """The tub between the hips: four roll servos in its bulkheads, battery below, electronics above. Prints on its belly."""
    b = 4.2
    inside = HX - b

    def form(d, top, x):
        """The outside, or with d the same d further in: at both ends as wide as the shoulders, in the middle a pocket for the knees, with a ramp at each end of it."""
        thin, full = (inset(section(HALF, top, c), d) for c in (WAIST, KEEL))
        a, e = WAIST_X[0] + d * .4, WAIST_X[0] + WAIST_X[1] + d * .4
        ramp = lambda s: M.hull_points(np.array([(s * u, *p) for u, q in ((a - .01, thin), (e, full)) for p in q]))
        return join([prism(thin, -a, a, "x"), ramp(1), ramp(-1), prism(full, e - .01, x, "x", ends=(0, 0 if d else .6)), prism(full, -x, .01 - e, "x", ends=(0 if d else .6, 0))])
    h = form(0, TOP, HX)
    solid = h
    y1 = S.W / 2 + Y0 + FIT
    h -= form(WALL, TOP + 20, inside)
    skin = form(1.0, TOP + 2, HX - .5) ^ box((-999, -999, -999), (999, 999, TOP))
    for s in (1, -1):
        q = lambda x: s * x
        for w in (1, -1):
            h -= box((q(inside - 9), w * (Y0 - S.W / 2 - FIT), -S.end - FIT - CLOSE), (q(HX + 1), w * y1, S.L - S.end + FIT))
            m = S.L / 2 - S.end                                                                  # above the servo: what its upper ears are screwed to
            z0 = m + S.hx / 2 - 4.2
            h += prism([(q(inside - 4.5), z0 + 3), (q(inside - 2), z0), (q(HX - 1), z0), (q(HX - 1), TOP), (q(inside - 4.5), TOP)], min(w * 24, w * 44), max(w * 24, w * 44), "y")
            far = S.L - S.end + FIT                                                             # its long end swings in last: the edge is cut there
            h -= prism([(q(HX + 1), far - 1), (q(HX + 1), far + LIP), (q(HX - 6), far + LIP), (q(HX - 9), far), (q(HX - 9), far - 1)], *sorted((w * (Y0 - S.W / 2 - FIT), w * y1)), "y")
            y, z = SHOULDER_SCREWS[0]
            h += prism([(q(inside - 7), z - 5), (q(inside), z - 12), (q(HX - 1), z - 12), (q(HX - 1), TOP), (q(inside), TOP), (q(inside), TOP - 1.9), (q(inside - 7), TOP - 1.9)], *sorted((w * 11.4, w * (Y0 - S.W / 2 - .6))), "y")
            h += prism([(q(inside + 1), -8), (q(inside), -10), (q(inside - 5), -5), (q(inside - 5), TOP - 6), (q(inside + 1), TOP - 6)], *sorted((w * 11.5, w * (Y0 - S.W / 2 - .6))), "y")          # a rib up to the shoulder screw
            y, z = SHOULDER_SCREWS[1]
            h += box((q(inside - 3), w * (y - 5), -35), (q(HX - 1), w * (y + 4.4), z + 4.2)) ^ solid
            h -= box((q(HX - 4.6), w * (HALF - 2.95), -10.2), (q(HX + 1), w * (HALF - 1.25), TOP + 1))                                     # bay_cover() slides in here from above; deck and lid keep it
        w, z0, z1 = TUNNEL
        h -= prism(bevel([(-w, z0), (w, z0), (w, z1), (-w, z1)], [0, 0, 4, 4]), min(q(inside - 9), q(HX + 1)), max(q(inside - 9), q(HX + 1)), "x")
        h -= prism(bevel([(-11.5, 1), (11.5, 1), (11.5, 25), (-11.5, 25)], 5), min(q(inside - 9), q(HX + 1)), max(q(inside - 9), q(HX + 1)), "x")
        for w in (1, -1):                                                                       # the two inner lid screws
            h += prism([(q(inside + .1), TOP - 2), (q(inside + .1), TOP - 27), (q(80 - 4.4), TOP - 9.5), (q(80 - 4.4), TOP - 2)], *sorted((w * (GRID / 2 - 4.2), w * (GRID / 2 + 4.2))), "y")
    h += both(prism([(TUNNEL[0], BELLY + 1), (TUNNEL[0] + 1.8, BELLY + 1), (TUNNEL[0] + 1.8, -18), (TUNNEL[0], -18)], -inside, inside, "x"))      # the rails of the battery
    for x, y in TRAY_SCREWS:
        w, r = np.sign(y), TUNNEL[0]
        h += prism([(w * r, TRAY), (w * (r + 11), TRAY), (w * (r + 11), TRAY - 7), (w * r, TRAY - 18)][::int(w)], x - 4.6, x + 4.6, "x") ^ skin
        h -= cyl((x, y, TRAY + 1), (x, y, TRAY - INSERT3[2] - 1), INSERT3[0] / 2)
    for x, y in LID_SCREWS:
        if abs(y) > 30:                                                                         # with the lid screwed to its sides too, the tub is a closed box and does not twist
            w, wall, i = np.sign(y), HALF - WALL + .3, abs(y) - 4.3
            h += prism([(w * wall, TOP - 2), (w * i, TOP - 2), (w * i, TOP - 10), (w * wall, TOP - 10 - wall + i)][::int(w)], x - 4.2, x + 4.2, "x")
        h -= cyl((x, y, TOP), (x, y, TOP - 2 - INSERT3[2] - 1), INSERT3[0] / 2)
    for q in (1, -1):
        for w in (1, -1):
            for x, y in ear_holes():
                h -= cyl((q * (HX + 1), w * Y0 + y, -x), (q * (HX - (INSERT3 if x < 0 else SHORT3)[2] - 1), w * Y0 + y, -x), INSERT3[0] / 2) + cyl((q * HX, w * Y0 + y, -x), (q * (HX - 7), w * Y0 + y, -x), SHANK)
            for y, z in SHOULDER_SCREWS:
                h -= cyl((q * (HX + 1), w * y, z), (q * (HX - INSERT3[2] - 1), w * y, z), INSERT3[0] / 2)
    for x0, x1 in AIR:
        h -= both(box((x0, HALF - 6, TOP - 4), (x1, HALF + 5, TOP + 5)))
    h -= prism(usb_hole(), HALF - 6, HALF + 5, "y")
    k, r, p = SLOT
    for x in range(-2, 3):                                                                      # air for the battery: five slots like those of the thighs
        h -= prism(bevel([(2 * p * x - r, -k), (2 * p * x + r, -k), (2 * p * x + r, k), (2 * p * x - r, k)], r - .05), BELLY - 1, BELLY + 5, "z")
    return h


def bay_cover():
    """Closes the bay of a roll servo behind the fork. Its tongue slides into the hull from above, before the shoulder; deck and lid hold it. Four, all the same: upside down it fits the other side. Drawn in front on the left."""
    y, low = HALF - 2.8, -12.0
    p = prism(bevel([(HX + .15, low), (HX + BAY, low), (HX + BAY, TOP - .2), (HX + .15, TOP - .2)], [0, 1.5, 1.5, 0]), y, HALF, "y", ends=(0, .5))
    return p + box((HX - 4.4, y, low + 2), (HX + 1, y + 1.4, TOP - 2.2))


def usb_hole(d=0.0):
    x, z = USB
    return inset(bevel([(x - 7.5, z - 5.5), (x + 7.5, z - 5.5), (x + 7.5, z + 5.5), (x - 7.5, z + 5.5)], 2.5), d)


def usb_plug():
    """Closes the USB port in the left wall, TPU, flush. A fingernail gets it out."""
    p = prism(usb_hole(.25), HALF - WALL - 2.2, HALF, "y", ends=(0, .3)) - prism(usb_hole(1.7), HALF - 9, HALF - 1.4, "y")
    p += prism(usb_hole(-.35), HALF - WALL - 1.6, HALF - WALL - .15, "y", ends=(.8, .4)) - prism(usb_hole(1.7), HALF - 9, HALF + 9, "y")
    return p - prism([(HALF + .1, USB[1] - 5.6), (HALF - 1.0, USB[1] - 5.6), (HALF + .1, USB[1] - 4.0)], USB[0] - 3, USB[0] + 3, "x")


def shoulder():
    """Bridge and end plate with the second bearing of both roll joints. Two, the same in front and behind. Prints on its end plate."""
    x0, x1 = HX + .2, PLATE - 3.0
    s = 1.8
    b = box((x0, -SPINE, BELLY), (x1 + 1, SPINE, TOP + 1)) - box((x0 - 1, -SPINE + s, BELLY + 2.2), (PLATE + 1, SPINE - s, TOP))
    z = -19.2                                                                                   # above it the hubs turn
    wing = [(SPINE - s, BELLY), (KEEL + BELLY, BELLY), (KEEL + z, z), (SPINE - s, z)]
    b += both(prism(wing, x0, x1 + 1, "x") - prism(inset(wing, 1.6), x0 - 1, x1, "x"))
    b += prism(bevel([(-HALF, TOP + LID - 2.4), (HALF, TOP + LID - 2.4), (HALF, TOP + LID), (-HALF, TOP + LID)], [0, 0, CUT - .02, CUT - .02]), x0, x1 + 1, "x")       # the deck goes on over the hips
    b -= prism(section(HALF + 9, TOP + LID + 9, KEEL + 9), x0 - 1, x0 + .6, "x") - prism(OUTLINE, x0, x0 + 9, "x", ends=(.6, 0))      # the seams are cut like a V: they look meant, and hide what a printer does not get flush
    b -= prism(section(HALF + 9, TOP + LID + 9, KEEL + 9), x1 - .6, x1 + 9, "x") - prism(OUTLINE, x1 - 9, x1, "x", ends=(0, .6))
    rim = inset(OUTLINE, COVER + .15)                                                           # nose and tail reach over the end plate
    plate = prism(rim, x1 - .01, PLATE, "x")
    for w in (1, -1):
        plate += cyl((X + FRONT + 1.2, w * Y0, 0), (PLATE - 1, w * Y0, 0), 16) ^ (prism(section(HALF, TOP, KEEL), 0, x1, "x", ends=(0, .6)) + prism(rim, x1 - 1, PLATE, "x"))
        plate += box((x1 - 3, w * SPINE, 23.1), (x1 + 1, w * (HALF - 7), 24.9))
    b += plate
    for w in (1, -1):
        y, z = SHOULDER_SCREWS[0]
        b += M.batch_hull([box((x0, w * (y - 4.4), z - 4.4), (x0 + 8, w * (SPINE - 1), TOP + 1)), box((x0, w * (SPINE - 1), TOP), (x0 + 17, w * (SPINE - .5), TOP + 1))])
        y, z = SHOULDER_SCREWS[1]
        b += M.batch_hull([box((x0, w * (SPINE - 1), z - 4.4), (x0 + 8, w * (y + 4.4), z + 4.0)), box((x0, w * (SPINE - 1), z - 4.4), (x0 + 17, w * (SPINE - .5), z + 4.0))])
        for y, z in SHOULDER_SCREWS:
            b -= cyl((x0 - 1, w * y, z), (PLATE + 1, w * y, z), SHANK) + cyl((x0 + 6, w * y, z), (PLATE + 1, w * y, z), HEAD[0] + .4)
        for y, z in COVER_SCREWS:
            b += cyl((X + FRONT + 1.2, w * y, z), (PLATE - 1, w * y, z), 4.2) ^ prism(section(HALF, TOP + 1, KEEL), 0, PLATE, "x")
            b -= cyl((PLATE + 1, w * y, z), (PLATE - INSERT3[2] - 1, w * y, z), INSERT3[0] / 2)
        r = ROLL_BEARING[1] / 2 + PRESS
        x = X + FRONT + .7 + ROLL_BEARING[2] + 1.0                                               # the seat is 1 mm deeper than the bearing is wide: along the axle only the horn holds the leg
        b -= cyl((X, w * Y0, 0), (x, w * Y0, 0), r) + cyl((X, w * Y0, 0), (PLATE + 1, w * Y0, 0), 11.2) + cyl((X + FRONT + 1.19, w * Y0, 0), (X + FRONT + 1.7, w * Y0, 0), r + .5, r)
        b -= prism(bevel([(X - 11, 14), (X + 14, 14), (X + 14, 27), (X - 11, 27)], 4), min(w * (SPINE - 5), w * (SPINE + 5)), max(w * (SPINE - 5), w * (SPINE + 5)), "y")      # the plugs of the leg go in here
        b -= box((x1 - 9, w * 23.5 - .9, 21.5), (PLATE + 1, w * 23.5 + .9, 25))                   # a cable tie for the third regulator, in the nose
    b += box((x0 + 9, -.7, 6), (x1 - 2, .7, TOP + .5))                                          # no light falls through from side to side
    for z in (12, 22):
        b -= box((X - 22, -5, z - 1.75), (X - 20, 5, z + 1.75)) + box((X + 4, -5, z - 1.75), (X + 6, 5, z + 1.75))        # two cable ties for the fuse, behind
    w, z0, z1 = TUNNEL
    b -= prism(bevel([(-w, z0), (w, z0), (w, z1), (-w, z1)], [0, 0, 4, 4]), x0 - 1, PLATE + 1, "x")
    b -= prism(bevel([(-15.5, 2), (15.5, 2), (15.5, 28), (-15.5, 28)], 6), x1 - 1, PLATE + 1, "x")
    return b


COVER = 1.0                     # the lip of nose and tail around the end plate: thick


def lip():
    """What nose and tail have in common: a thin rim that reaches back over the end plate. One seam, where the opening of the hips begins."""
    a = PLATE - 2.9
    return prism(OUTLINE, a, PLATE + 1.2, "x", ends=(.6, 0)) - prism(inset(OUTLINE, COVER), a - 1, PLATE + .2, "x") - prism(inset(OUTLINE, 2.2), a - 1, PLATE + 9, "x")


def peg(w, far):
    """In the hole of the lower shoulder screw: the cover sits right before its own screws are in."""
    y, z = SHOULDER_SCREWS[1]
    return cyl((PLATE - 5.8, w * y, z), (far, w * y, z), HEAD[0] + .2, c=1)


VIEW = bevel([(-43, 3), (43, 3), (43, 36.5), (-43, 36.5)], 5)          # the window in front: y, z. It lies 1 mm deep


def nose():
    """Flat face over a straight chin, with a window for a camera or a distance sensor. Prints on its upper side."""
    a, b = PLATE + .2, NOSE
    chin = lambda z, q: a + (z - BELLY) / (0 - BELLY) * (b - a) - q * 1.14
    side = lambda q: prism(bevel([(a - 9, BELLY - 1), (chin(BELLY - 1, q), BELLY - 1), (b - q, q * .3), (b - q, TOP + LID + 1), (a - 9, TOP + LID + 1)], [0, 0, 0, 5.5 - q * .4, 0]), -99, 99, "y")
    plan = lambda q: prism(bevel([(a - 9, -HALF), (b - q, -HALF), (b - q, HALF), (a - 9, HALF)], [0, 5 - q * .6, 5 - q * .6, 0]), -99, 99, "z")
    form = prism(OUTLINE, a, b, "x") ^ side(0) ^ plan(0)
    n = form - (prism(inset(OUTLINE, 2.2), a - 1, b, "x") ^ side(4.8) ^ plan(3.2)) + lip()
    for w in (1, -1):                                                                           # its screws sit behind the window
        n += prism([(a, w * 31.3), (a + 3.2, w * 31.3), (a + 3.2 + HALF - 32.3, w * (HALF - 1)), (a, w * (HALF - 1))], COVER_SCREWS[0][1] - 5.5, TOP + LID - 1, "z") ^ form
        for y, z in COVER_SCREWS:
            n -= cyl((a - 1, w * y, z), (b + 1, w * y, z), SHANK) + cyl((a + 3, w * y, z), (b - 4.8, w * y, z), HEAD[0] + .45)
        y = TUNNEL[0] - .3                                                                      # two fins stand in the opening of the end plate and hold the chin
        n += prism([(b - 6, -8), (a - 2.6, -8 - (b - 3.4 - a)), (a - 2.6, TUNNEL[1] + .4), (a + 4, TUNNEL[1] + .4), (chin(-10, 1.5), -10)], *sorted((w * y, w * (y - 1.8))), "y") ^ (side(1) + box((a - 9, -99, -99), (a + .5, 99, 99)))
    return n - sunk(VIEW, b) - prism(inset(VIEW, 2.8), b - 9, b + 1, "x")


def sunk(view, b):
    """The bed of a panel in a face at b, its rim cut like a V."""
    return prism(view, b - 2.8, b + 1, "x") + M.hull_points(np.array([(x, *p) for x, q in ((b - .6, view), (b + .01, inset(view, -.61))) for p in q]))


def panel(view, b, springs):
    """A black plate for such a bed, 1.8 thick, its face 1 mm deep. Prints on its face. Four leaf springs behind it catch the plate it lies on. springs: from, to along y, and the same on the other side"""
    p = prism(inset(view, .2), b - 2.8, b - 1, "x", ends=(0, .3))
    y0, y1 = springs
    t = 1.2 * (y1 - y0) / 17.5
    for s, z in ((1, view[:, 1].max() - 3.2), (-1, view[:, 1].min() + 3.2)):
        for w in (1, -1):
            at = lambda u: w * (y0 + u * (y1 - y0))
            leaf = box((b - 6.8, at(0), z), (b - 3.4, at(1), z - s * t))
            leaf += box((b - 6.8, at(0), z), (b - 2.7, at(.09), z - s * t)) + box((b - 6.8, at(.91), z), (b - 2.7, at(1), z - s * t))
            p += leaf + prism([(b - 4.95, z - s * .1), (b - 5.4, z + s * .75), (b - 5.7, z + s * .75), (b - 6.8, z - s * .1)], *sorted((at(.4), at(.6))), "y")
    return p


def slots_for(view, b, springs):
    """The holes for the springs of a panel in a closed wall."""
    y0, y1 = springs
    return join([box((b - 12, w * (y0 - .5), z + s * .4), (b, w * (y1 + .5), z - s * 2.4)) for s, z in ((1, view[:, 1].max() - 3.2), (-1, view[:, 1].min() + 3.2)) for w in (1, -1)])


def nose_file():
    """For the printer: thin posts in the opening of the window carry its upper edge. Break them out."""
    z0, z1 = VIEW[:, 1].min(), VIEW[:, 1].max()
    return nose() + join([box((NOSE - 4.6, y - .6, z0 + 2), (NOSE - 2.8, y + .6, z1 - 2)) for y in (-27.5, -13.75, 0, 13.75, 27.5)])


def window():
    """The black plate in front, PETG. It clicks in from outside and prints on its face: on a smooth sheet it shines. Draw your own with holes for your sensor, and print only this."""
    return panel(VIEW, NOSE, (13.5, 31.0))


CAMERA = (0, 17.5)              # y, z of the lens


def window_camera():
    """The same plate with a round opening and four posts for a Raspberry Pi Camera Module 2 or 3: 25 x 23.9 mm, four M2 x 6."""
    b, (y, z) = NOSE, CAMERA
    p = window() + join([cyl((b - 2.5, y + s * 10.5, z + h), (b - 7.8, y + s * 10.5, z + h), 2.4) for s in (1, -1) for h in (12.4, -.1)])
    p -= join([cyl((b - 2.6, y + s * 10.5, z + h), (b - 9, y + s * 10.5, z + h), .8) for s in (1, -1) for h in (12.4, -.1)])
    return p - cyl((b - 9, y, z), (b, y, z), 5.2) - cyl((b - 2.0, y, z), (b - .9, y, z), 5.2, 6.3)


def camera():
    """Raspberry Pi Camera Module 2, from its drawing RP-008149: holes 2 mm from three edges and 12.5 apart, the lens in the middle, 9.46 from the edge with the plug."""
    b, (y, z) = NOSE - 7.8, CAMERA
    c = box((b - 1, y - 12.5, z - 9.46), (b, y + 12.5, z + 14.4), .1) + box((b - 3.6, y - 10.4, z - 9.4), (b - 1, y + 10.4, z - 4), .2)
    return c + box((b, y - 4.25, z - 4.25), (b + 3.6, y + 4.25, z + 4.25), .3) + cyl((b, y, z), (b + 5.2, y, z), 3.6, c=.3) - cyl((b + 4.6, y, z), (b + 9, y, z), 2.2)


PLUG = 18.0                     # height of the battery plug in the tail
LATCH = (13.5, 1.0, 5.5, 12.0)  # y, z of the screw of the latch; half its width, how far it reaches down
BACK_VIEW = bevel([(-43, 9), (43, 9), (43, 36.5), (-43, 36.5)], 5)      # the black plate behind, like the one in front
BACK_SPRINGS = (18.6, 30.2)


def tail():
    """The back: battery drawer below, the plug above it in a pocket. Nothing else has to come off to change the battery. Drawn in front; stands behind."""
    a, b = PLATE + .2, END
    form = prism(OUTLINE, a, b, "x", ends=(0, 3.0))
    n = form - prism(inset(OUTLINE, 2.0), a - 1, b - 4.8, "x", ends=(0, 1.8)) + lip()
    n -= (prism(inset(OUTLINE, 2.0), b - 9, b - 2.4, "x", ends=(0, 1.0)) ^ box((0, -99, -99), (999, 99, 3)))         # below the black plate the wall is thinner
    for w in (1, -1):
        for y, z in COVER_SCREWS:
            n += cyl((a, w * y, z), (b - 3, w * y, z), 5.2) ^ form
            n -= cyl((a - 1, w * y, z), (b + 1, w * y, z), SHANK) + cyl((a + 3, w * y, z), (b + 1, w * y, z), HEAD[0] + .45)
        n += peg(w, b - 2) ^ (form + box((a - 9, -99, -99), (a + 1, 99, 99)))
    n -= sunk(BACK_VIEW, b) + slots_for(BACK_VIEW, b, BACK_SPRINGS)
    n += prism(inset(pocket(), -1.8), b - PLUG_IN - 2.4, b - 2.9, "x")
    n -= prism(pocket(), b - PLUG_IN, b + 1, "x")
    n -= prism(bevel([(-8.2, PLUG - 4.3), (8.2, PLUG - 4.3), (8.2, PLUG + 4.3), (-8.2, PLUG + 4.3)], [0, 1.2, 1.2, 0]), b - 18, b + 1, "x")
    for y in (-10.4, 10.4):                                                                     # shops give different distances for its two screws: slots
        n -= M.batch_hull([cyl((b - 18, y + k, PLUG), (b + 1, y + k, PLUG), 1.7) for k in (-1, 1)])
    w, z0, z1 = TUNNEL
    n += prism([(-RIMW - 2, z0 - .5), (RIMW + 2, z0 - .5), (RIMW + 2, z1 + 3.5), (-RIMW - 2, z1 + 3.5)], a, b - 1, "x") ^ prism(section(HALF, TOP, KEEL), a, b, "x", ends=(0, 3))
    y, z, r, long = LATCH
    n += box((b - 11.5, y - 5, z1 + 1), (b - 2, y + 5, z + r)) + box((b - 6.4, -GRIP - 1.8, z1 + .5), (b - 2, GRIP + 1.8, z + r + 1.4))
    n -= prism(bevel([(-w - .1, z0 + .1), (w + .1, z0 + .1), (w + .1, z1 + .1), (-w - .1, z1 + .1)], [0, 0, 4, 4]), PLATE - 1, b + 1, "x") + box((b - 7.9, -w - .1, z0 + .1), (b + 1, w + .1, z1 + .1))
    n -= prism(bevel([(-RIMW - .25, z0 + .1), (RIMW + .25, z0 + .1), (RIMW + .25, z1 + 1.75), (-RIMW - .25, z1 + 1.75)], [0, 0, 3, 3]), b - 3.2, b + 1, "x")      # the door has a rim, and here it stops: the battery cannot slide into the body
    n -= prism(bevel([(-GRIP, z1 - 9), (GRIP, z1 - 9), (GRIP, z + r + .25), (-GRIP, z + r + .25)], [0, 0, 3, 3]), b - 4.2, b + 1, "x")       # a recess to grip the door, with room for the latch, upright and turned aside
    n -= cyl((b - 4.2, y + r - .3, z), (b + 1, y + r - .3, z), 1.1)                             # it clicks into this
    n -= cyl((b + 1, y, z), (b - 4.2 - INSERT3[2] - 1, y, z), INSERT3[0] / 2)
    return n ^ box((a - 9, -99, -99), (b, 99, 99))


def tail_file():
    """For the printer: thin walls carry the floors of the bed for the black plate and of the grip. Break them out."""
    z0, z1, g0, g1 = BACK_VIEW[:, 1].min(), BACK_VIEW[:, 1].max(), TUNNEL[2] + .7, LATCH[1] + LATCH[2]
    bed_ = [box((END - 2.9, w * y - .6, z0 + 1), (END, w * y + .6, z1 - 1)) for y in (17.3, 24.4, 31.4) for w in (1, -1)]
    return tail() + join(bed_ + [box((END - 4.3, y - .6, g0), (END, y + .6, g1 - .5)) for y in (-13, -6.5, 0, 6.5)])


def pocket(d=0.0):
    return inset(bevel([(-15, PLUG - 6.5), (15, PLUG - 6.5), (15, PLUG + 6.5), (-15, PLUG + 6.5)], 3), d)


def back_plate():
    """The black plate behind, PETG, like the window: it hides the four screws of the tail and frames the plug."""
    return panel(BACK_VIEW, END, BACK_SPRINGS) - prism(pocket(-.05), END - 9, END + 1, "x")


def cap(flat=False):
    """Covers the plug while no battery is on it, TPU. A strap holds it: its eye lies under a screw of the plug. flat: as it prints"""
    b, e = END, END - PLUG_IN
    c = prism(pocket(.15), b - 1.6, b, "x", ends=(0, .5)) + prism(inset(XT, -1.5), e + 4, b - 1.5, "x")
    c -= prism(inset(XT, -.05), e, e + 9.75, "x")
    return c if not flat else c + prism(bevel([(-9, PLUG - 3), (-32, PLUG - 3), (-32, PLUG + 3), (-9, PLUG + 3)], [0, 2, 2, 0]), b - 1.6, b - .6, "x") - cyl((b - 9, -28.6, PLUG), (b + 1, -28.6, PLUG), 1.6) - prism(inset(XT, -.05), e, e + 9.75, "x")


XT = bevel([(-7.8, PLUG - 4), (7.8, PLUG - 4), (7.8, PLUG + 4), (-7.8, PLUG + 4)], [0, 2.3, 2.3, 0])      # outline of an XT60, the male half
RIMW = 20.0                     # half the width of the rim of the battery door
GRIP = 19.25                    # half the width of the recess above it


PLUG_IN = 11.2                  # so deep lies the plug


def latch():
    """Turn it upright and the drawer stays in. PETG. A thin arm in its side clicks into the tail."""
    y, z, r, long = LATCH
    a, b = END - 3.95, END + .8
    k = prism(bevel([(y - r, z - long), (y + r, z - long), (y + r, z), (y - r, z)], [2.2, 2.2, 0, 0]), a, b, "x", ends=(0, .6)) + cyl((a, y, z), (b, y, z), r)
    k -= box((a - 1, y + r - 2.1, z - 8), (b + 1, y + r - 1.3, z + r))
    k += cyl((a, y + r - .35, z), (b - .6, y + r - .35, z), .8)
    return k - cyl((a - 1, y, z), (b + 1, y, z), 1.65) - cyl((b - 2.8, y, z), (b + 1, y, z), HEAD[0] + .35)


def drawer():
    """Battery drawer: door, floor, and holes for the two stops. Drawn in front like the tail; stands behind."""
    w, z0, z1 = TUNNEL
    w -= .5
    end = -(BATTERY[0] / 2 + BATTERY_X + 12)                                                     # its far end, seen from the tail
    d = box((end, -w, z0 + .2), (END - 2, w, z0 + 2.2))
    d += box((END - 7.6, -w, z0 + .2), (END - 1, w, z1 - .2))
    d += prism(bevel([(-RIMW, z0 + .2), (RIMW, z0 + .2), (RIMW, z1 + 1.5), (-RIMW, z1 + 1.5)], [0, 0, 3, 3]), END - 3, END, "x", ends=(0, .8))       # the rim: it stops at the tail
    for y in (w - 1.5, -w + .1):
        d += prism([(END - 7, z0 + 1), (END - 21, z0 + 1), (END - 21, z0 + 4), (END - 7, z0 + 18)], y, y + 1.4, "y")
    y, z, r, long = LATCH
    low = z - long - .9
    d -= prism(bevel([(-8, low), (8, low), (8, z1 + 9), (-8, z1 + 9)], [2, 2, 0, 0]), END - 9, END + 1, "x")        # a grip for a finger; the leads come out here, straight below the plug
    d -= box((END - 4.4, -30, low), (END + 1, 30, z1 + 9))                                      # the lower half of the recess in the tail
    for k in range(int((END - 28 - end - 6) // 8) + 1):
        for y in (-12, 12):
            d -= cyl((end + 6 + 8 * k, y, -99), (end + 6 + 8 * k, y, 0), 2.45)
    n = 7
    p = (END - 30 - end) / n
    for k in range(n):
        d -= prism(bevel([(end + p * k + 6, -7), (end + p * (k + 1) - 1, -7), (end + p * (k + 1) - 1, 7), (end + p * k + 6, 7)], 3), -99, 0, "z")
    return d


def stop():
    """Holds the battery on the drawer. Two; plug them in where the dog is in balance."""
    z = TUNNEL[1] + 2.2
    return box((-5, -15, z), (5, 15, z + 13), 1.2) + join([cyl((0, y, z - 1.9), (0, y, z + 2), 2.4) for y in (-12, 12)]) - box((-2.8, -99, z + 3), (2.8, 99, z + 10), 0)


def lid():
    """The top plate, holes for M3 every GRID mm. Prints on its upper face."""
    x = HX - .1
    p = prism(bevel([(-HALF, TOP), (HALF, TOP), (HALF, TOP + LID), (-HALF, TOP + LID)], [0, 0, CUT, CUT]), -x, x, "x")
    p = p ^ prism(OUTLINE, -x, x, "x", ends=.6)
    n = int((HX - 10) // GRID)
    grid = [(a * GRID, (b + .5) * GRID) for a in range(-n, n + 1) for b in range(-2, 2)]
    grid = [g for g in grid if g not in LID_SCREWS]
    inner = prism(bevel([(-HX + 7, -36.5), (HX - 7, -36.5), (HX - 7, 36.5), (-HX + 7, 36.5)], 6), TOP - 1, TOP + LID - 1.8, "z")
    ribs = join([box((-HX + 9, y - .9, TOP - 1.6), (HX - 9, y + .9, TOP + 1.5)) for y in (-30, -10, 10, 30)] + [box((a * GRID - .9, -37, TOP - 1.6), (a * GRID + .9, 37, TOP + 1.5)) for a in range(-3, 4)])
    p = p - inner + (ribs - join([box((q * (80 - 5.5), -15.5, 0), (q * 99, 15.5, TOP)) for q in (1, -1)]))
    for a, b in grid:
        p += cyl((a, b, TOP - 3.6), (a, b, TOP + 1.5), 4.0)
    for a, b in LID_SCREWS:
        p += cyl((a, b, TOP - 1.8), (a, b, TOP + 1.5), 5.0) ^ box((-999, -HALF + WALL + .4, 0), (999, HALF - WALL - .4, 99))
    for a, b in grid:
        p -= cyl((a, b, TOP - 9), (a, b, TOP + 9), SHANK) + cyl((a, b, TOP - 9), (a, b, TOP + LID - .9), INSERT3[0] / 2)
    for a, b in LID_SCREWS:
        p -= cyl((a, b, TOP - 9), (a, b, TOP + 9), SHANK) + cyl((a, b, TOP + LID - 2.7), (a, b, TOP + 9), HEAD[0] + .4)
    return p


def tray():
    """The floor for the electronics. Every board stands in a low frame and is held by a cable tie; the ESP32 stands high, with room for the plugs on its pins below. Prints flat."""
    x1, y1 = 65.4, 46.4
    t = prism(bevel([(-x1, -y1), (x1, -y1), (x1, y1), (-x1, y1)], 3), TRAY, FLOOR, "z")
    for x, y in LID_SCREWS:
        if abs(y) > 30:                                                                         # it has to pass the posts of the lid
            t -= box((x - 4.7 - 9 * (x < 0), np.sign(y) * 39.2, -99), (x + 4.7 + 9 * (x > 0), np.sign(y) * 60, 99))
    for x, y in TRAY_SCREWS:
        t -= cyl((x, y, -99), (x, y, 99), SHANK)
    whole = box((-x1, -y1, -99), (x1, y1, 99))
    for name, ((x, y), a, b, _, below, _) in BOARDS.items():
        if below > 9:                                                                           # two walls, a groove for the ends of the board in each. The floor below stays closed: there is the battery
            z = FLOOR + below
            for w in (1, -1):
                e = y + w * b / 2
                t += box((x - a / 2 - 1.6, e - w * 3.2, FLOOR - 1), (x + a / 2 + 1.6, e + w * 1.7, z + 1.2)) ^ whole
                t -= box((x - a / 2 - .3, e - w * 9, z), (x + a / 2 + .3, e + w * .3, z + 9)) + box((x - 6.5, e - w * 9, z - 2.5), (x + 6.5, e + w * 9, z + 9))
                t -= box((x - 11, e - w * 9, FLOOR + 4), (x - 7.5, e + w * 9, z - 6)) + box((x + 7.5, e - w * 9, FLOOR + 4), (x + 11, e + w * 9, z - 6))
            continue
        if a * b < 500:                                                                         # small enough for one tie
            for w in (1, -1):
                t -= box((x - 2.2, y + w * (b / 2 + 1.4) - .9, -99), (x + 2.2, y + w * (b / 2 + 1.4) + .9, 99))
            continue
        foot = 0 if not below else below + .8
        o = box((x - a / 2 - 1.4, y - b / 2 - 1.4, FLOOR - 1), (x + a / 2 + 1.4, y + b / 2 + 1.4, FLOOR + foot + 1.8))
        i = box((x - a / 2 - .3, y - b / 2 - .3, FLOOR + foot), (x + a / 2 + .3, y + b / 2 + .3, 99)) + box((x - a / 2 + 1.6, y - b / 2 + 1.6, -99), (x + a / 2 - 1.6, y + b / 2 - 1.6, 99))
        corners = join([box((x + s * a / 2 - 6, y + w * b / 2 - 6, -99), (x + s * a / 2 + 6, y + w * b / 2 + 6, 99)) for s in (1, -1) for w in (1, -1)])
        t += ((o - i) ^ corners) ^ whole
        for w in (1, -1):
            t -= box((x - 2.2, y + w * (b / 2 + 1.6) - .9, -99), (x + 2.2, y + w * (b / 2 + 1.6) + .9, 99))
        if not below:                                                                           # the regulators get warm: air from below
            t -= prism(bevel([(x - a / 2 + 5, y - b / 2 + 5), (x + a / 2 - 5, y - b / 2 + 5), (x + a / 2 - 5, y + b / 2 - 5), (x - a / 2 + 5, y + b / 2 - 5)], 3), -99, 99, "z") - box((x - 5, y - 60, -99), (x + 5, y + 60, 99))
    for x in (-60, 61):
        t -= prism(bevel([(x - 2, -9), (x + 2, -9), (x + 2, 9), (x - 2, 9)], 1.5), -99, 99, "z")
    return t


# ------------------------------------------------------------------ helpers that are printed too

MIDDLE = {"knee": (STRETCH - FOLD) / 2}         # the pose in which all servos stand in the middle: thigh as standing, knee further folded. In this pose the horns go on
TO_BODY = {"up": np.array([[0, -1, 0], [0, 0, -1], [1, 0, 0.]]), "down": np.array([[0, 1, 0], [0, 0, -1], [-1, 0, 0.]])}          # a servo in the leg, its horn to the body, its long end down or up


def horn_angles():
    """Seen from above onto the horn, the long end of the servo to the left: how far its four threads are turned from the corners of a square, degrees. Left legs; right ones the other way."""
    at = lambda A, B: math.degrees(math.atan2((A.T @ B)[1, 0], (A.T @ B)[0, 0]))
    hip = at(turn("y", TILT) @ TO_BODY["up"], TO_BODY["up"])
    knee = at(turn("y", TILT) @ TO_BODY["down"], turn("y", LEAN + MIDDLE["knee"]) @ TO_BODY["down"])
    square = lambda a: (a + 45) % 90 - 45
    return {"ROLL": 0.0, "HIP L": square(hip), "HIP R": -square(hip), "KNEE L": square(knee), "KNEE R": -square(knee)}


def directions():
    """Joint -> +1 or -1: a longer pulse turns a shaft counterclockwise, seen from its end, with most servos. Which way does the joint of robot.xml go then?"""
    out = {}
    for n, (sx, sy) in dict(FL=(1, 1), FR=(1, -1), RL=(-1, 1), RR=(-1, -1)).items():
        out[n + "_roll"] = sx                                                                   # the shaft looks away from the middle of the dog
        out[n + "_thigh"] = sy                                                                  # it looks to the body, and the servo moves, not the horn
        out[n + "_knee"] = -sy                                                                  # it looks to the body
    return out


FONT = {"L": [(0, 4, 0, 0), (0, 0, 2, 0)], "O": [(0, 0, 0, 4), (0, 4, 2, 4), (2, 4, 2, 0), (2, 0, 0, 0)], "H": [(0, 0, 0, 4), (2, 0, 2, 4), (0, 2, 2, 2)], "I": [(1, 0, 1, 4)], "P": [(0, 0, 0, 4), (0, 4, 2, 4), (2, 4, 2, 2), (2, 2, 0, 2)],
        "K": [(0, 0, 0, 4), (0, 2, 2, 4), (0, 2, 2, 0)], "N": [(0, 0, 0, 4), (0, 4, 2, 0), (2, 0, 2, 4)], "E": [(0, 0, 0, 4), (0, 0, 2, 0), (0, 2, 1.6, 2), (0, 4, 2, 4)], " ": []}
FONT["R"] = [*FONT["P"], (.8, 2, 2, 0)]


def text(word, size, wide=.9):
    """Letters of straight lines, as an outline to cut: size is their height, the first one begins at 0."""
    k = size / 4
    bar = lambda x, x0, y0, x1, y1: m3s.CrossSection.batch_hull([m3s.CrossSection.circle(wide / 2, 8).translate((x + a * k, b * k)) for a, b in ((x0, y0), (x1, y1))])
    return m3s.CrossSection.batch_boolean([bar(3.2 * k * i, *q) for i, c in enumerate(word) for q in FONT[c]], m3s.OpType.Add)


def horn_jig():
    """Five caps in a row, one for each kind of joint. Servo in its middle, horn loosely on, cap over it: when the four holes show the four threads, the horn sits right."""
    w, l, wall, deep = S.W + .5, S.L + .5, 1.6, S.face - S.H + 5.0
    out = None
    for i, (name, a) in enumerate(horn_angles().items()):
        y = (i - 2) * (w + wall)
        k = box((S.end + .25 - l - wall, y - w / 2 - wall, -deep), (S.end + .25 + wall, y + w / 2 + wall, 2)) - box((S.end + .25 - l, y - w / 2, -deep - 1), (S.end + .25, y + w / 2, .2))
        for q in range(4):
            b = math.radians(45 + 90 * q + a)
            k -= cyl((HORN[2] * math.cos(b), y + HORN[2] * math.sin(b), -1), (HORN[2] * math.cos(b), y + HORN[2] * math.sin(b), 3), 1.7)
        k -= cyl((0, y, -1), (0, y, 3), 3.2)
        t = text(name, 4.4)
        x0, y0, x1, y1 = t.bounds()
        k -= M.extrude(t.translate((-20 - (x0 + x1) / 2, y - (y0 + y1) / 2)), 2).translate((0, 0, 1.4))
        out = k if out is None else out + k
    return out


FEELER = TOP + LID - FORK_TOP   # a ruler across the deck: so far below it lie the forks. As thick is the gauge


def gauge():
    """Lies on a left leg, before the soft rings are on: two holes over the round bosses, a hook on the flat top of the fork, two prongs around the shin. If it goes on, hip and knee stand exactly in the middle of their servos. The mirror image is for the right side."""
    y0 = HP + OUT + GAP + CAP + .2                                                              # its face, on the outer cheeks
    R = turn("y", LEAN + MIDDLE["knee"])
    knee = np.array([KX, 0, KZ])
    at = lambda x, z: (knee + R @ [x, 0, z])[[0, 2]]
    p = join([M.batch_hull([cyl((x, y0, z), (x, y0 + FEELER, z), r) for x, z, r in L]) for L in (((0, 0, 13), (KX, KZ, 13)), ((KX, KZ, 13), (*at(-1.5, 27 - L2), 12)), ((0, 0, 13), (*at(-1.5, 27 - L2), 12)))])
    top = FORK_TOP + .12
    p += box((-13, y0, 0), (13, y0 + FEELER, top + 4)) + box((-13, y0 - 32, top), (13, y0 + 1, top + 4))
    p -= M.hull_points(np.array([(x, y, z) for y in (0, 200) for x, z in inset([(-6, -24), (KX + 14, KZ + 4), at(4, 41 - L2)], 13)]))
    z0, z1 = 23 - L2, 32 - L2                                                                   # between these heights the prongs touch the shin, each at its widest place there
    b, f = back(z1) - .35, front(z0) + .35
    for x0, x1 in ((b - 4, b), (f, f + 4)):
        p += place(box((x0, MID - 6, z0), (x1, y0 - HP + 1, z1), .8), R, (KX, HP, KZ))
    for x, z, Q in ((0, 0, np.eye(3)), (KX, KZ, R)):
        p -= cyl((x, y0 - 1, z), (x, y0 + FEELER + 1, z), 9.12) + place(box((-12.4, y0 - 1, -6.8), (0, y0 + FEELER + 1, 6.8)), Q, (x, 0, z))        # beside it room for the wedge of the boss
    return p


REACH = max(L1 * math.cos(math.radians(TILT + t)) + L2 * math.cos(math.radians(LEAN + t + k)) for t in range(-int(SWING), int(SWING) + 1, 2) for k in range(-int(FOLD), int(STRETCH) + 1, 2)) + FOOT
STAND_UP = round(REACH + BELLY + 7)             # the stand lifts the belly so high that the legs hang free


def stand_along():
    """One of two plates that stand crosswise in each other, below the belly."""
    k = min(95, BED / 2 - 6)
    q = prism([(-k, 0), (16 - k, 0), (-57, 8), (57, 8), (k - 16, 0), (k, 0), (62, STAND_UP), (-62, STAND_UP)], -2, 2, "y")
    for w in (1, -1):
        q -= prism(bevel([(w * 9, 18), (w * 80, 18), (w * 66, 84), (w * 9, 84)][::w], 6), -9, 9, "y") + prism(bevel([(w * 9, 96), (w * 64, 96), (w * 50, STAND_UP - 12), (w * 9, STAND_UP - 12)][::w], 6), -9, 9, "y")
    return q - box((-2.15, -9, STAND_UP / 2), (2.15, 9, STAND_UP + 9))


def stand_across():
    k = WAIST + BELLY + .4                                                                      # half the width of the keel
    q = prism([(-80, 0), (-66, 0), (-46, 8), (46, 8), (66, 0), (80, 0), (k + 12, STAND_UP + 6), (k + 6, STAND_UP + 6), (k, STAND_UP), (-k, STAND_UP), (-k - 6, STAND_UP + 6), (-k - 12, STAND_UP + 6)], -2, 2, "x")
    for w in (1, -1):
        q -= prism(bevel([(w * 9, 18), (w * 62, 18), (w * 50, 84), (w * 9, 84)][::w], 6), -9, 9, "x") + prism(bevel([(w * 9, 96), (w * 47, 96), (w * 33, STAND_UP - 14), (w * 9, STAND_UP - 14)][::w], 6), -9, 9, "x")
    return q - box((-9, -2.15, -9), (9, 2.15, STAND_UP / 2))


def test_servo():
    """The knee end of the real thigh: pocket, both ears, bearing, inserts. The post beside it ends exactly where the face of the horn should be."""
    t = thigh() ^ box((-99, -99, -L1 - 99), (99, 99, -L1 + S.L - S.end + 12))
    x = wide(-L1) - 1.5
    return t + box((-22, 0, -L1 - 5), (-x, OUT - FACET, -L1 + 5)) + (prism([(-22, OUT), (FACET - x, OUT), (FACET - x, OUT - FACET - 1), (-22, OUT - FACET - 1)], -L1 - 5, -L1 + 5, "z") - cyl((0, OUT - 9, -L1), (0, OUT + 1, -L1), KNEE_BEARING[1] / 2 + 1))


def test_plate():
    """What the other joints need: a seat for a horn with its groove, a seat for the large bearing, an insert M5, a stub of the axle of the roll joint."""
    p = box((-15, -ARM, -14), (52, 0, 14), 1.5) + cyl((34, -ARM, 0), (34, 0, 0), 17.5, c=1.5)
    p = horn_seat(p, (0, 0, 0), 1)
    p -= cyl((34, -ROLL_BEARING[2] - .1, 0), (34, 1, 0), ROLL_BEARING[1] / 2 + PRESS) + cyl((34, -99, 0), (34, 9, 0), 11.2)
    tab = prism(bevel([(-34, -10), (-11, -10), (-11, 10), (-34, 10)], 4), -ARM, CAP - ARM, "y", ends=.8)
    p += axle_seat(tab.translate((23.5, 0, 0)), -ARM, (0, 0, 0)).translate((-23.5, 0, 0))
    stub = axle(FRONT - 2) - channels(FRONT - 9)                                                 # 8.5 mm of it, on a foot that is flush with the plate
    stub += (cyl((FRONT - 2, 0, 0), (FRONT, 0, 0), 11.3) - channels(FRONT - 9))
    return p + place(stub, np.array([[0, 1, 0], [1, 0, 0], [0, 0, -1.]]), (62.2, -ARM - FRONT + 2, 0))


# ------------------------------------------------------------------ how it is printed

LEANING = math.degrees(math.atan(back(-1) - back(0)))
LEG, TUB, SOFT = (6, .40), (3, .15), (2, .10)               # walls and infill. Three settings, no more: legs strong, body light, soft parts soft
#           how many, material, which side lies on the bed, walls and infill
PRINT = {"TEST_FIRST_servo": (1, "PETG", "+y", *LEG), "TEST_FIRST_plate": (1, "PETG", "-y", *LEG), "horn_jig": (1, "PETG", "+z", *LEG),
         "thigh": (4, "PETG", "+y", *LEG), "fork_a": (2, "PETG", "-x", *LEG), "fork_b": (2, "PETG", "-x", *LEG), "shin_left": (2, "PETG", "back", *LEG), "shin_right": (2, "PETG", "back", *LEG), "latch": (1, "PETG", "-x", *LEG),
         "foot": (4, "TPU", "+z", *SOFT), "bumper_knee": (4, "TPU", "-y", *SOFT), "bumper_hip": (4, "TPU", "-y", *SOFT), "strip": (4, "TPU", "-z", *SOFT), "usb_plug": (1, "TPU", "+y", *SOFT), "cap": (1, "TPU", "+x", *SOFT), "stop": (2, "TPU", "+z", *SOFT),
         "window": (1, "PETG", "+x", *TUB), "window_camera": (1, "PETG", "+x", *TUB), "back_plate": (1, "PETG", "+x", *TUB), "cover": (4, "PETG", "-y", *LEG), "heel": (4, "PETG", "+y", *LEG), "bay_cover": (4, "PETG", "-y", *TUB),
         "hull": (1, "PETG", "-z", *TUB), "lid": (1, "PETG", "+z", *TUB), "shoulder": (2, "PETG", "+x", *TUB), "nose": (1, "PETG", "+z", *TUB), "tail": (1, "PETG", "+x", *TUB), "tray": (1, "PETG", "-z", *TUB), "drawer": (1, "PETG", "-z", *TUB),
         "gauge_left": (1, "PETG", "+y", *TUB), "gauge_right": (1, "PETG", "-y", *TUB), "stand_along": (1, "PETG", "-y", *TUB), "stand_across": (1, "PETG", "-x", *TUB)}
HELPERS = ("TEST_FIRST_servo", "TEST_FIRST_plate", "horn_jig", "gauge_left", "gauge_right", "stand_along", "stand_across", "window_camera")         # not on the robot
COLOR = {k: "black" for k in ("fork_a", "fork_b", "shin_left", "shin_right", "latch", "window", "window_camera", "back_plate", "foot", "bumper_knee", "strip", "usb_plug", "cap", *HELPERS)} | {"bumper_hip": "accent", "stop": "accent"}         # the others: graphite. The helpers are black, so that one spool of each is enough
BRIM = {"hull": 5, "foot": 5, "tail": 5}        # mm. The hull is long, the foot is high and stands on little, the tail begins with thin posts
SPARE = {"shin_left": 1, "shin_right": 1}       # the shin is the part that breaks first, on purpose
# full beds, in the order in which one builds: (name, {part: how many})
PLATES = [("A_test_first", {"TEST_FIRST_servo": 1, "TEST_FIRST_plate": 1, "horn_jig": 1}), ("B1_first_thigh", {"thigh": 1, "cover": 1, "heel": 1}), ("B2_first_fork_and_shin", {"fork_a": 1, "shin_left": 1}), ("B3_soft", {"foot": 4, "bumper_knee": 4, "strip": 4, "usb_plug": 1, "cap": 1}), ("B4_rings", {"bumper_hip": 4, "stop": 2}),
          ("C1_thighs", {"thigh": 3, "cover": 3, "heel": 3}), ("C2_forks", {"fork_a": 1, "fork_b": 2, "latch": 1}), ("C3_shins", {"shin_left": 1, "shin_right": 2}), ("D1_hull", {"hull": 1}), ("D2_shoulders", {"shoulder": 2}), ("D3_ends_and_tray", {"nose": 1, "tail": 1, "tray": 1}), ("D4_lid", {"lid": 1}), ("D5_drawer_and_covers", {"drawer": 1, "bay_cover": 4}), ("D6_black_plates", {"window": 1, "window_camera": 1, "back_plate": 1}),
          ("D7_helpers", {"gauge_left": 1, "gauge_right": 1, "stand_along": 1, "stand_across": 1}), ("E_spare_shins", SPARE)]
LOOSE = [("wires", 70, (0, 0, 22)), ("fuse with its holder", 16, (-(X - 8), 9, 16)), ("plug pair", 12, (-(X - 8), -6, 13)), ("wires of the front legs", 10, (110, 0, 10)), ("wires of the rear legs", 10, (-110, 0, 10))]       # grams, where


def printed(name):
    """A part as its file has it: fork_b and shin_right are the mirror images."""
    if name == "fork_b":
        return fork().mirror((0, 1, 0))
    if name == "shin_right":
        return shin().mirror((0, 1, 0))
    if name == "gauge_right":
        return gauge().mirror((0, 1, 0))
    return globals()[{"fork_a": "fork", "shin_left": "shin", "gauge_left": "gauge", "TEST_FIRST_servo": "test_servo", "TEST_FIRST_plate": "test_plate", "bumper_hip": "bumper", "bumper_knee": "bumper", "nose": "nose_file", "tail": "tail_file"}.get(name, name)](*((True,) if name == "cap" else ()))


# ------------------------------------------------------------------ all of it together

def robot(legs=("FL", "FR", "RL", "RR"), wires=False, more=(), pose={}):
    """Every thing in its place, in the order in which one puts the dog together: a list of bench.Item. more: "camera" puts one behind the window. pose: how the cables lie, as for bench.frames"""
    from bench import LEGS, Item, aim
    out = []
    make = {}

    def shape(name, *a):
        if name not in make:
            make[name] = globals()[name](*a)
        return make[name]

    r = HORN[2] * math.sqrt(.5)
    four = [(a * r, b * r) for a in (1, -1) for b in (1, -1)]
    s3 = {n: m3(n) for n in (8, 12)}
    w6, w7, thick = washer(WASHER6), washer(WASHER7), WASHER6[1]
    q3, q2, q5, cam = insert(INSERT3), insert(SHORT3), insert(INSERT5), servo()
    MA, WA = 1.4, .07                                                                           # grams of an M3 screw with its insert, of a washer

    for n in legs:
        sx, sy = LEGS[n]
        side = lambda s: s if sy > 0 else s.mirror((0, 1, 0))
        ends = lambda s: s if sx > 0 else s.mirror((1, 0, 0))
        v = lambda x, y, z: (x * sx, y * sy, z)
        lean, shank = turn("y", TILT), turn("y", LEAN)

        def hip(name, s, *a, R=None, t=(0, 0, 0), way=(0, 0, 1), **k):
            out.append(Item(name, side(ends(place(s, R, t))), n + "_hip", *a, way=v(*way), **k))

        def thigh_(name, s, *a, R=None, t=(0, 0, 0), way=(0, 0, 1), **k):
            out.append(Item(name, side(place(place(s, R, t), lean, (0, -MID, 0))), n + "_thigh", *a, way=(lean @ way) * [1, sy, 1], **k))

        def shin_(name, s, *a, R=None, t=(0, 0, 0), way=(0, 0, 1), **k):
            out.append(Item(name, side(place(place(s, R, t), shank, (0, -MID, 0))), n + "_shin", *a, way=(shank @ way) * [1, sy, 1], **k))

        def trunk(name, s, *a, R=None, t=(0, 0, 0), way=(0, 0, 1), **k):
            out.append(Item(name, side(ends(place(s, R, t))), "trunk", *a, way=v(*way), **k))

        def screwed(put, at, way, length=8, washer_=w6, grams=MA):
            """A screw with its washer: at is where the washer lies, way where the screw comes from."""
            way, at = np.asarray(way, float), np.asarray(at, float)
            if washer_ is not None:
                put(f"washer M3 {'7' if washer_ is w7 else '6'} mm", washer_, STEEL, "metal", R=aim(-way), t=at, way=way, kind="washer", grams=WA)
            put(f"screw M3x{length}", s3[length], STEEL, "metal", R=aim(-way), t=at + way * (thick if washer_ is not None else 0), way=way, kind="screw", grams=grams)

        # the thigh and its two servos
        thigh_("thigh", shape("thigh"), DARK, file="thigh", kind="print", way=(0, 1, 0))
        for z in (0, -L1):
            thigh_("bearing 625ZZ", ring(KNEE_BEARING), STEEL, "metal", R=aim((0, 1, 0)), t=(0, OUT - .2, z), way=(0, 1, 0), grams=5)
        for z, turned, word in ((0, "up", "hip servo"), (-L1, "down", "knee servo")):
            for x, y in ear_holes():
                p = TO_BODY[turned] @ [x, y, 0]
                thigh_(*(("insert M3", q3) if x < 0 else ("insert M3 short", q2)), BRASS, "metal", R=aim((0, 1, 0)), t=(p[0], EAR, z + p[2]), way=(0, -1, 0), kind="insert")
            thigh_(word, cam, "#1d1f23", "gloss", R=TO_BODY[turned], t=(0, 0, z), way=(0, -1, 0), kind="servo", grams=S.grams)
            for x, y in ear_holes():
                p = TO_BODY[turned] @ [x, y, 0]
                screwed(thigh_, (p[0], EAR - S.ear_t, z + p[2]), (0, -1, 0))
        thigh_("cover", shape("cover"), DARK, file="cover", kind="print", way=(0, -1, 0))
        thigh_("heel", shape("heel"), DARK, file="heel", kind="print", way=(0, 0, -1))
        thigh_("strip", shape("strip"), BLACK, "rubber", file="strip", kind="print", way=(0, 0, 1))
        # the hip fork
        o = OUT + GAP + CAP
        hip("fork", shape("fork"), BLACK, file="fork_" + ("a" if sx * sy > 0 else "b"), kind="print", way=(0, 0, 1))
        hip("insert M5", q5, BRASS, "metal", R=aim((0, -1, 0)), t=(0, HP + OUT + GAP + INSERT5[2] + .05, 0), way=(0, 1, 0), kind="insert", grams=1.2)
        hip("horn", horn(), METAL, "metal", R=TO_BODY["up"], t=(0, HP, 0), way=(0, 1, 0), grams=5.2)
        for x, z in four:
            screwed(hip, (x, HP - 5, z), (0, -1, 0), washer_=w7, grams=.7)
        hip("axle M5x12", m5(), STEEL, "metal", R=aim((0, -1, 0)), t=(0, HP + OUT + GAP + INSERT5[2] + .1, 0), way=(0, 1, 0), kind="screw", grams=2.6)
        hip("bumper", shape("bumper"), ACCENT, "rubber", file="bumper_hip", kind="print", t=(0, HP + o, 0), way=(0, 1, 0))
        hip("roll horn", horn(), METAL, "metal", R=np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0.]]), t=(BACK, 0, 0), way=(-1, 0, 0), grams=5.2)
        for y, z in four:
            screwed(hip, (BACK + 5, y, z), (1, 0, 0), grams=.7)
        # the shin
        shin_("shin", shape("shin"), BLACK, file="shin_" + ("left" if sy > 0 else "right"), kind="print", way=(0, 0, -1))
        shin_("insert M5", q5, BRASS, "metal", R=aim((0, -1, 0)), t=(0, OUT + GAP + INSERT5[2] + .05, 0), way=(0, 1, 0), kind="insert", grams=1.2)
        shin_("horn", horn(), METAL, "metal", R=TO_BODY["down"], t=(0, 0, 0), way=(0, 0, 1), grams=5.2)
        for x, z in four:
            screwed(shin_, (x, -5, z), (0, -1, 0), washer_=w7, grams=.7)
        shin_("axle M5x12", m5(), STEEL, "metal", R=aim((0, -1, 0)), t=(0, OUT + GAP + INSERT5[2] + .1, 0), way=(0, 1, 0), kind="screw", grams=2.6)
        shin_("bumper", shape("bumper"), BLACK, "rubber", file="bumper_knee", kind="print", t=(0, o, 0), way=(0, 1, 0))
        shin_("foot", shape("foot"), BLACK, "rubber", file="foot", kind="print", way=(0, 0, -1))
        # in the body
        R = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0.]])
        for x, y in ear_holes():
            trunk(*(("insert M3", q3) if x < 0 else ("insert M3 short", q2)), BRASS, "metal", R=aim((-1, 0, 0)), t=(HX, Y0 + y, -x), way=(1, 0, 0), kind="insert")
        trunk("roll servo", cam, "#1d1f23", "gloss", R=R, t=(X + BACK, Y0, 0), way=(1, 0, 0), kind="servo", grams=S.grams)
        for x, y in ear_holes():
            screwed(trunk, (HX + S.ear_t, Y0 + y, -x), (1, 0, 0))
        trunk("bearing 6704", ring(ROLL_BEARING), STEEL, "metal", R=turn("y", 90), t=(X + FRONT + .7, Y0, 0), way=(-1, 0, 0), grams=6)
        for y, z in SHOULDER_SCREWS:
            trunk("insert M3", q3, BRASS, "metal", R=aim((-1, 0, 0)), t=(HX, y, z), way=(1, 0, 0), kind="insert")
            screwed(trunk, (HX + 6.2, y, z), (1, 0, 0), 12, None, 1.6)
        for y, z in COVER_SCREWS:
            trunk("insert M3", q3, BRASS, "metal", R=aim((-1, 0, 0)), t=(PLATE, y, z), way=(1, 0, 0), kind="insert")
            screwed(trunk, (PLATE + 3.2, y, z), (1, 0, 0), 8, None)

    def body(name, s, *a, R=None, t=(0, 0, 0), way=(0, 0, 1), behind=False, **k):
        s = place(s, R, t)
        out.append(Item(name, s.mirror((1, 0, 0)) if behind else s, "trunk", *a, way=np.asarray(way, float) * ([-1, 1, 1] if behind else 1), **k))
    body("hull", shape("hull"), DARK, file="hull", kind="print", way=(0, 0, -1))
    for behind in (False, True):
        body("shoulder", shape("shoulder"), DARK, file="shoulder", kind="print", way=(1, 0, 0), behind=behind)
    body("nose", shape("nose"), DARK, file="nose", kind="print", way=(1, 0, 0))
    eye = "camera" in more
    body("window", shape("window_camera" if eye else "window"), BLACK, "gloss", file="window", kind="print", way=(1, 0, 0))
    if eye:
        body("camera", camera(), "#23372b", "gloss", way=(-1, 0, 0), grams=3)
    for n in ("FL", "FR", "RL", "RR"):
        sx, sy = LEGS[n]
        c = shape("bay_cover")
        c = c if sx > 0 else c.mirror((1, 0, 0))
        body("bay cover", c if sy > 0 else c.mirror((0, 1, 0)), DARK, file="bay_cover", kind="print")
    body("USB plug", shape("usb_plug"), BLACK, "rubber", file="usb_plug", kind="print", way=(0, 1, 0))
    body("tray", shape("tray"), DARK, file="tray", kind="print")
    for x, y in TRAY_SCREWS:
        body("insert M3", q3, BRASS, "metal", t=(x, y, TRAY), kind="insert")
        body("screw M3x8", s3[8], STEEL, "metal", t=(x, y, FLOOR), kind="screw", grams=MA)
    for name, s, color, stuff, grams in boards():
        body(name, s, color, stuff, grams=grams)
    body("lid", shape("lid"), DARK, file="lid", kind="print")
    for x, y in LID_SCREWS:
        body("insert M3", q3, BRASS, "metal", t=(x, y, TOP - 2), kind="insert")
        body("screw M3x8", s3[8], STEEL, "metal", t=(x, y, TOP + LID - 2.7), kind="screw", grams=MA)
    body("tail", shape("tail"), DARK, file="tail", kind="print", way=(1, 0, 0), behind=True)
    body("battery plug", xt60(), "#e0b32c", "plastic", way=(1, 0, 0), behind=True, grams=8)
    for y in (-10.4, 10.4):
        body("screw M3x8", s3[8], STEEL, "metal", R=aim((-1, 0, 0)), t=(END - PLUG_IN + 1.8, y, PLUG), way=(1, 0, 0), kind="screw", grams=1.1, behind=True)
        body("nut M3", cyl((0, 0, -2.4), (0, 0, 0), 3.17, n=6) - cyl((0, 0, -9), (0, 0, 9), 1.5), STEEL, "metal", R=aim((-1, 0, 0)), t=(END - PLUG_IN - 2.45, y, PLUG), way=(-1, 0, 0), kind="screw", grams=0, behind=True)
    body("cap", shape("cap"), BLACK, "rubber", file="cap", kind="print", way=(1, 0, 0), behind=True)
    body("back plate", shape("back_plate"), BLACK, "gloss", file="back_plate", kind="print", way=(1, 0, 0), behind=True)
    body("fuse", fuse(), "#2a4f9e", "plastic", behind=True, way=(-1, 0, 0), grams=0)
    body("plug pair", pair(), "#e0b32c", "plastic", behind=True, way=(1, 0, 0), grams=0)
    body("drawer", shape("drawer"), DARK, file="drawer", kind="print", way=(1, 0, 0), behind=True)
    b = -BATTERY_X
    for e in (1, -1):
        body("stop", shape("stop"), ACCENT, "rubber", file="stop", kind="print", t=(near(b + e * (BATTERY[0] / 2 + 5.3), e), 0, 0), behind=True)
    z = TUNNEL[1] + 2.3
    body("battery", box((b - BATTERY[0] / 2, -BATTERY[1] / 2, z), (b + BATTERY[0] / 2, BATTERY[1] / 2, z + BATTERY[2]), 2), "#17191c", "gloss", grams=BATTERY[3], way=(1, 0, 0), behind=True)
    y, z = LATCH[:2]
    body("insert M3", q3, BRASS, "metal", R=aim((-1, 0, 0)), t=(END - 4.2, y, z), way=(1, 0, 0), kind="insert", behind=True)
    body("latch", shape("latch"), BLACK, file="latch", kind="print", way=(1, 0, 0), behind=True)
    body("screw M3x8", s3[8], STEEL, "metal", R=aim((-1, 0, 0)), t=(END - 2.0, y, z), way=(1, 0, 0), kind="screw", grams=MA, behind=True)
    if wires:
        for n in legs:
            sx, sy = LEGS[n]
            for name, way in cables().items():
                run, flat = [], []
                for link, p, w in way:
                    p, w = np.array(p, float), np.array(w, float)
                    if link == "thigh":
                        q = turn("y", TILT + pose.get(n + "_thigh", 0))
                        p, w = q @ p + [0, HP, 0], q @ w
                    if link != "trunk":
                        q = turn("x", pose.get(n + "_roll", 0) * sy)
                        p, w = q @ p, q @ w
                    run.append(p if link == "trunk" else p + [X, Y0, 0])
                    flat.append(w)
                bend, wide = smooth(run, 5), smooth(flat, 5)
                bend, wide = bend * [sx if name == "roll servo" else 1, sy, 1], wide * [sx if name == "roll servo" else 1, sy, 1]
                if sx < 0 and name != "roll servo":                                             # behind: the same leg, the body on its other side
                    k = [i for i, (l, *_) in enumerate(way) if l == "trunk"][0] * 5
                    bend = np.concatenate([bend[:k] - [2 * X, 0, 0], bend[k:] * [-1, 1, 1]])
                    wide = np.concatenate([wide[:k], wide[k:] * [-1, 1, 1]])
                out.append(Item("cable", ribbon(bend, wide, 3.9, 1.3), "trunk", CABLE, "rubber", "cable", solid=M()))
    return out


def cables():
    """The way of the cables of the front left leg while the dog stands: name -> [(link, point, which way the flat cable is wide), ...] in the frames of the parts, from the servo to its row on the power board."""
    y, n = S.face - 5.5, S.over / 2 + (S.end - S.L / 2) + 2.9                                    # how deep in the thigh the cable leaves its servo; the bottom of the notch
    a, b = (1, 0, 0), (0, 0, 1)
    up = lambda s: [("thigh", (s, y - 4, S.end + 6.5), a), ("thigh", (s, EAR + 9, n), a), ("thigh", (s, EAR + 1, n), a), ("thigh", (s * .8, 8, n + .5), a), ("hip", (10 + s * .4, HP + 2, 20.0), b), ("hip", (10 + s * .4, 4, 20.0), b), ("hip", (10 + s * .4, -9, 20.0), b), ("trunk", (X + 8, SPINE - 1, 20 + s), b),
                    ("trunk", (X - 6, 12, 18 + s), b), ("trunk", (HX, 8, 14 + s), b), ("trunk", (HX - 25, 9, 16 + s), b), ("trunk", (30, 14, 26 + s), b), ("trunk", (0, 24, 26), a), ("trunk", (-6 - 2 * s, 30, 22), a)]
    side = S.W / 2 + FIT + 1.3
    knee = [("thigh", (0, y, -L1 - S.end - 4.6), a), ("thigh", (6.5, y - 1, -L1 - S.end - 4.0), (0, 1, 0)), ("thigh", (side, y - 3, -L1 - 5), (0, 1, 0)), ("thigh", (side, y - 3, -L1 / 2), (0, 1, 0)), ("thigh", (side, y - 3, 4), (0, 1, 0))]
    return {"hip servo": [("thigh", (0, y, S.end + 4.6), a)] + up(-2.1), "knee servo": knee + up(2.1),
            "roll servo": [("trunk", (X + BACK - S.face + 5.5, Y0, -S.end - 3), (0, 1, 0)), ("trunk", (X + BACK - S.face - 5, Y0 - 6, -S.end + 4), (0, 1, 0)), ("trunk", (56, 24, 14), b), ("trunk", (25, 16, 24), b), ("trunk", (2, 26, 24), a), ("trunk", (-8, 30, 22), a)]}


def near(x, side):
    """The next pair of holes in the drawer, away from the battery."""
    first = -(BATTERY[0] / 2 + BATTERY_X + 12) + 6
    k = (x - first) / 8
    return first + 8 * (math.ceil(k - .1) if side > 0 else math.floor(k + .1))


def xt60():
    """The plug on the back, XT60E-M: screwed into its pocket from outside with two M3 and nuts."""
    e = END - PLUG_IN
    p = box((e - 7, -7.0, PLUG - 4.0), (e + .1, 7.0, PLUG + 4.0), .4) + prism(bevel([(-13.5, PLUG - 4.6), (13.5, PLUG - 4.6), (13.5, PLUG + 4.6), (-13.5, PLUG + 4.6)], 3.2), e + .1, e + 1.8, "x", ends=(0, .4))
    p += prism(bevel([(-7.8, PLUG - 4), (7.8, PLUG - 4), (7.8, PLUG + 4), (-7.8, PLUG + 4)], [0, 2.3, 2.3, 0]), e + 1, e + 9.6, "x") - prism(bevel([(-6.6, PLUG - 2.9), (6.6, PLUG - 2.9), (6.6, PLUG + 2.9), (-6.6, PLUG + 2.9)], [0, 1.9, 1.9, 0]), e + 2, e + 19, "x")
    for y in (-3.6, 3.6):
        p += cyl((e - 11, y, PLUG), (e + 8, y, PLUG), 1.8)
    for y in (-10.4, 10.4):
        p -= cyl((e - 9, y, PLUG), (e + 9, y, PLUG), 1.6)
    return p


def pair():
    """The two halves of an XT60 on wires, plugged together: here the tail comes off its cables. In the rear bridge, on the other side of the middle wall."""
    return box((X - 24, -9.6, 5), (X + 9, -1.4, 21.2), .8)


def fuse():
    """Blade fuse in a holder on a lead, about 34 x 18 x 12 mm. Lies in the rear bridge beside the middle wall, right behind the plug."""
    return box((X - 26, 1.2, 8), (X + 8, 13.2, 26), 1.5)


def boards():
    """-> [(name, shape, color, stuff, grams)]"""
    out = []
    looks = {"PCA9685": "#1f4e9a", "ESP32": "#23262b", "5 V converter": "#2c6e49", "power board": "#2f7d4f"}
    for name, ((x, y), a, b, up, below, grams) in BOARDS.items():
        z = FLOOR + (below + .8 if 0 < below < 9 else below) + .05
        if name.startswith("regulator"):
            out.append((name, regulator().translate((x, y, z)), "#3a3d44", "metal", grams))
            continue
        out.append((name, box((x - a / 2, y - b / 2, z), (x + a / 2, y + b / 2, z + 1.6)), looks[name], "plastic", grams))
        top = z + 1.6
        if name == "PCA9685":
            for k in range(16):
                px = x - 25 + 3.15 * k + (1.4 * (k // 4))
                out.append(("pins", box((px - 1.27, y + 1, top), (px + 1.27, y + 11, top + 7)), "#d8c33a" if k % 4 else "#e5e5e0", "plastic", 0))
            out.append(("pins", box((x - 5, y - 12, top), (x + 5, y - 4, top + 9)), "#2c7fb8", "plastic", 0))
        elif name == "ESP32":                                                                   # port to the left; below it two rows of pins with the plugs on them
            out.append(("pins", box((x - 9, y - b / 2 + 1, top), (x + 9, y - b / 2 + 26, top + 3.2), .4), "#b9bdc4", "metal", 0))
            out.append(("pins", box((x - 3.9, y + b / 2 - 5, top), (x + 3.9, y + b / 2 + 1, top + 2.9), .3), "#c9ccd1", "metal", 0))
            for w in (1, -1):
                out.append(("pins", box((x + w * 12.7 - 1.3, y - 23.0, z - 2.5), (x + w * 12.7 + 1.3, y + 23.0, z)), "#15171a", "plastic", 0))
                out.append(("plugs", box((x + w * 12.7 - 1.3, y - 23.0, z - 16.5), (x + w * 12.7 + 1.3, y - 2.0, z - 2.5)), "#24272c", "plastic", 0))
        elif name == "power board":                                                             # two groups of six: a row of three pins for each servo, beside it one more pin for its signal; a capacitor for each group
            at = lambda column, row: (x - (column - 12.5) * 2.54, y - (5.5 - row) * 2.54)        # row A, 1, lies inside, towards the PCA9685
            for g, (first, many, *_) in enumerate(groups()):
                for k in range(many):
                    px, y3 = at(first + k, 3)
                    y4, y6 = at(first + k, 4)[1], at(first + k, 6)[1]
                    out.append(("pins", box((px - 1.2, y3 - 1.2, top), (px + 1.2, y3 + 1.2, top + 2.5)) + box((px - .32, y3 - .32, top), (px + .32, y3 + .32, top + 8.6)), "#d8c33a", "plastic", 0))
                    out.append(("pins", box((px - 1.2, y4 - 1.2, top), (px + 1.2, y6 + 1.2, top + 2.5)) + join([box((px - .32, v - .32, top), (px + .32, v + .32, top + 8.6)) for v in np.linspace(y4, y6, 3)]), "#24272c", "plastic", 0))
                if many == 6:                                                                    # their capacitors lie along the outer edge
                    x0, x1, yc = at(1 if g == 0 else 14.7, 1)[0], at(10.3 if g == 0 else 24, 1)[0], at(1, 6)[1] + 1.6 + 6.25
                    out.append(("pins", cyl((x0, yc, top + 6.3), (x1, yc, top + 6.3), 6.25, c=.6), "#2b3a67", "gloss", 0))
                else:                                                                            # three do not fit lying: they stand on rows G to J, the plus leg in the first column of their rail
                    xc, yc = at(first, 9)
                    out.append(("pins", cyl((xc, yc, top), (xc, yc, top + 25), 6.25, c=.6), "#2b3a67", "gloss", 0))
        else:
            out.append(("pins", box((x - 5, y - 5, top), (x + 5, y + 5, top + 3), .4), "#26282c", "plastic", 0))
    if SERVO in ("DS3218", "DS3225"):                                                           # these draw more: a third regulator, on its edge in the nose
        out.append(("regulator 3", place(regulator(), np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0.]]), (PLATE + .8, 0, 24.5)), "#3a3d44", "metal", 36))
    return out


def regulator():
    a, b, up = 43, 32, 12.5
    return box((-a / 2, -b / 2, 0), (a / 2, b / 2, up - 4), .8) + join([box((-a / 2 + 4 + 5 * k, -b / 2 + 2, up - 4.1), (-a / 2 + 6.6 + 5 * k, b / 2 - 2, up)) for k in range(8)])


# ------------------------------------------------------------------ and what you add

HOME = HERE / "mg996r" if SERVO == "MG996R" and (HERE / "mg996r").is_dir() else HERE     # where its files lie
SHORT = max(STAND_UP - min(186, BED - 18), 0)      # the stand has to fit the bed. So much lower than the legs are long: lay books under its feet
STAND_UP -= SHORT

import own  # noqa: E402           your own parts, a holder for a camera or a Raspberry Pi: own.py

own.add(sys.modules[__name__])


# ------------------------------------------------------------------ run

if __name__ == "__main__":
    import bench
    bench.main(sys.modules[__name__], [w for w in sys.argv[1:] if "=" not in w])
