# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=1.26"]
# ///
"""Cat: a hand-sized cat with 8 MG90S. Print files, test piece, clash check and robot.xml from the same numbers.

    python parts.py     or     uv run parts.py

Millimetres and degrees. World: x forward, y left, z up. A leg is drawn lying down, as a servo sees it: x along the leg, z out of the shaft.
"""
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))                                              # solid.py and print.md lie next to this file
import solid as s  # noqa: E402

m = s.servo("MG90S")                     # after you have measured yours: s.servo("MG90S", ear=18.9, length=14.2)
HIP_X, WALL_Y, END = 42, 23, 60          # hip shafts; outer face of the side walls; ends of the body
TOP = 9.5                                # upper face of the body, the battery stands on it
THIGH, SHIN, FOOT = 44, 46, 7
LEAN = 28
BACK = math.degrees(math.asin(THIGH * math.sin(math.radians(LEAN)) / SHIN))
TRAVEL = (-30, 30)
T = 4
BATTERY = (58, 32, 29)                   # holder with 2 x 2 AA cells. MEASURE YOURS
ORANGE, CREAM, BLUE, DARK, PINK = "#e8893a", "#f8ead0", "#2f4b7c", "#26262e", "#e58a9a"


def at_hip(x, front):
    return x.turn("z", 0 if front else 180).turn("x", -90).move(HIP_X if front else -HIP_X, WALL_Y, 0)


def both(x):
    return x + x.mirror("y")


# ---- body: a box open below, printed on its upper face
hips = both(at_hip(m.body, True) + at_hip(m.body, False))
body = s.box((-END, -WALL_Y, -10), (END, WALL_Y, TOP), round=2) - s.box((T - END, T - WALL_Y, -20), (END - T, WALL_Y - T, TOP - 2.5), round=1)
body = body - both(at_hip(m.pocket(up=20), True) + at_hip(m.pocket(up=20), False))
for x in (-14, 4):                       # a strap round the battery
    body = body - both(s.box((x - 2, 17.2, 0), (x + 2, 18.8, 15)))
for x in (16, 44):                       # the plugs of the servos
    body = body - s.box((x - 4, -8, 0), (x + 4, 8, 15), round=2)
def slanted(way, r):                     # two screws each hold the head and the tail. They climb 30 degrees outwards, so that the screwdriver comes in through the open underside
    out = None
    for z in (-4.5, 2.5):
        h = s.cylinder((way * (END - 12), 0, z - 12 * math.tan(math.radians(30))), (way * (END + 9), 0, z + 9 * math.tan(math.radians(30))), r)
        out = h if out is None else out + h
    return out


body = body - slanted(1, 1.1) - slanted(-1, 1.1)

# ---- the back: a lid over battery and board, open below. Its roof leans 45 degrees at the sides, so that it prints without support
W = 1.6
inner = (s.prism([(-15.4, -9), (15.4, -9), (15.4, 33.6), (11, 38), (-11, 38), (-15.4, 33.6)], -80, 80, axis="x").grow(4)
         & s.prism([(-52.4, -9), (52.4, -9), (52.4, 17), (33, 36), (-46, 36), (-52.4, 29.5)], -40, 40, axis="y").grow(6))
lid = (inner.grow(W) - inner) & s.box((-99, -99, TOP), (99, 99, 99))
for x in (-54.5, 54.5):                  # four blocks inside the lid; screws from below, through the body, hold it
    lid = lid + (both(s.box((x - 4.5, 10.5, TOP), (x + 4.5, 22, TOP + 9))) & inner.grow(W / 2))
    lid = lid - both(s.cylinder((x, 14.5, 0), (x, 14.5, TOP + 7), .8))
    body = body - both(s.cylinder((x, 14.5, 0), (x, 14.5, 20), 1.1))

lid = lid - s.cylinder((22, 10, 22), (22, 30, 22), 5)                        # the switch, or the plug of the battery

# ---- legs
low, top = m.low, m.low + T
knee = m.body.move(THIGH, 0, top)
thigh = s.rod((0, 0, low), (THIGH + 3, 0, low), 10, 10.5) & s.box((-20, -20, low), (99, 20, top), round=.8)
thigh = thigh - m.seat() - m.pocket(up=20).move(THIGH, 0, top)
leg = s.rod((0, 0, low), (20, 4, low), 8.5, 6).blend(s.rod((20, 4, low), (SHIN, 0, low), 5.5, 5), 3)
paw = s.ball((SHIN, 0, low), FOOT).blend(s.ball((SHIN + 1, -4, low), FOOT - 1), 3)
shin = leg.blend(paw, 2) & s.box((-20, -30, low - 3), (99, 30, low + T + 1), round=.8)                      # cut last: a blend after the cut would lift the flat side
shin = shin - s.box((-20, -30, low - 9), (SHIN - 9, 30, low)) - m.seat(11)

# ---- head and tail, screwed to the ends of the body
HX, HZ = END + 14, 36
face = s.ball((HX, 0, HZ), (19, 23, 19)).blend(both(s.ball((HX + 13, 5, HZ - 7), 6.5)), 5)            # round, short snout
face = face.blend(s.rod((END, 0, -2), (END + 6, 0, HZ - 6), 9, 14), 8)
ears = both(s.rod((END + 5, 14, HZ + 12), (END + 4, 19, HZ + 29), 8, 1.8))
ears = ears - both(s.rod((END + 15, 15, HZ + 14), (END + 9, 18.5, HZ + 26), 5, 1))
head = (face.blend(ears, 3) & s.box((END, -40, -9.5), (END + 60, 40, 99))) - slanted(1, .8)
eyes = both(s.ball((HX + 15, 9.5, HZ + 4), (3.5, 3.5, 4.5)))
nose = s.ball((HX + 19.6, 0, HZ - 3.5), (2.2, 3, 2.2))
P = [(-END - 2, 0), (-END - 42, -6), (-END - 40, 46), (-END - 14, 70)]                               # a Bezier curve: base, two handles, tip
path = [tuple(sum(c * p[k] for c, p in zip(((1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3), P)) for k in (0, 1)) for u in (i / 12 for i in range(13))]
tail = s.rod((-END - 10, 0, 3), (-END, 0, -.5), 7, 9)
for i, ((x, z), (u, v)) in enumerate(zip(path, path[1:])):
    tail = tail + s.rod((x, 0, z), (u, 0, v), 5.8 - .12 * i, 5.8 - .12 * (i + 1))
tail = (tail & s.box((-200, -3.5, -9), (-END, 40, 99))) - slanted(-1, .8)


def stand(x, lean):
    """From lying to standing: the leg points down and leans back."""
    return x.turn("x", -90).turn("y", 90 + lean)


if __name__ == "__main__":
    battery = s.box((-49.5, -BATTERY[1] / 2, TOP), (-49.5 + BATTERY[0], BATTERY[1] / 2, TOP + BATTERY[2]))
    if "look" in sys.argv:
        legs = []
        for x in (HIP_X, -HIP_X):
            kx, kz = x - THIGH * math.sin(math.radians(LEAN)), -THIGH * math.cos(math.radians(LEAN))
            legs.append(both(stand(thigh, LEAN).move(x, WALL_Y, 0)))
            legs.append(both(stand(knee, LEAN).move(x, WALL_Y, 0)))
            legs.append(both(stand(shin, -BACK).move(kx, WALL_Y + top, kz)))
        cream, blue, orange = legs[0] + legs[3], legs[1] + legs[4] + hips, legs[2] + legs[5]
        cols = (ORANGE, ORANGE, ORANGE, DARK, PINK, CREAM, BLUE, "#d87a2c")
        for name, turn, tilt in (("side", -90, 5), ("front", -30, 15), ("back", -140, 25)):
            s.picture(HERE / f"look_{name}.png", body + head, lid, tail, eyes, nose, cream, blue, orange, turn=turn, tilt=tilt, colors=cols)
        sys.exit()
    still = body + hips
    travel = range(TRAVEL[0], TRAVEL[1] + 1, 5)
    hip = lambda x, part=thigh + knee: s.clash(stand(part, LEAN).move(x, WALL_Y, 0), still + lid + head + tail, travel, "y", (x, WALL_Y, 0))
    for name, hits in {"body and hip servos": s.clash(body, hips, [0]), "thigh and knee servo": s.clash(thigh, knee, [0]), "head and body": s.clash(head, still + lid, [0]),
                       "tail and body": s.clash(tail, still + lid, [0]), "lid and body": s.clash(lid, still, [0]), "lid and battery": s.clash(lid + body, battery, [0]),
                       "front thigh and body": hip(HIP_X), "rear thigh and body": hip(-HIP_X),
                       "shin and thigh": s.clash(shin.turn("z", -LEAN - BACK).move(THIGH, 0, top), thigh + knee, travel, "z", (THIGH, 0, 0)),
                       "too far on purpose": s.clash(shin.turn("z", -LEAN - BACK).move(THIGH, 0, top), thigh + knee, (-120, -90, 90, 120), "z", (THIGH, 0, 0))}.items():
        print(f"{name:<24}{'free' if not hits else hits}")

    def leg_at(x, h, k):                 # a whole left leg, hip turned by h, knee by k
        sh = stand(shin, -BACK).turn("y", k).move(-THIGH * math.sin(math.radians(LEAN)), top, -THIGH * math.cos(math.radians(LEAN)))
        return (stand(thigh + knee, LEAN) + sh).turn("y", h).move(x, WALL_Y, 0), sh.turn("y", h).move(x, WALL_Y, 0)
    ends = (TRAVEL[0], 0, TRAVEL[1])
    print("shins and body         ", [(x, h, k, v) for x in (HIP_X, -HIP_X) for h in ends for k in ends if (v := s.shared(leg_at(x, h, k)[1], still + lid + head + tail + hips, .8)) > 1] or "free")
    print("front leg and rear leg ", [(h, k, h2, k2, round(v)) for h in ends for k in ends for h2 in ends for k2 in ends if (v := s.shared(leg_at(HIP_X, h, k)[0], leg_at(-HIP_X, h2, k2)[0], .8)) > 1] or "free")

    out, g = HERE / "print", {}
    m.test_piece().save(out / "TEST_FIRST.stl")
    for name, part, down in (("body_1x", body, "+z"), ("lid_1x", lid, "-z"), ("head_1x", head, "-x"), ("tail_1x", tail, "-y"), ("thigh_left_2x", thigh, "+z"), ("thigh_right_2x", thigh.mirror(), "+z"),
                             ("shin_left_2x", shin, "+z"), ("shin_right_2x", shin.mirror(), "+z")):
        g[name.split("_")[0]] = part.save(out / f"{name}.stl", down=down)["grams"]

    look = s.Look(HERE / "mesh")
    f = lambda *v: " ".join(f"{x / 1000:.5f}" for x in v)
    solid_box = lambda at, size, grams, color: f'<geom type="box" pos="{f(*at)}" size="{f(*(x / 2 for x in size))}" mass="{grams / 1000}" rgba="{color}" contype="0" conaffinity="0" group="2"/>'
    a, b = math.radians(LEAN), math.radians(BACK)
    knee_x, knee_z = -THIGH * math.sin(a), -THIGH * math.cos(a)
    xml, motors = [look.geom("body", body, g["body"], ORANGE), look.geom("lid", lid, g["lid"], ORANGE, step=.8), look.geom("head", head, g["head"], ORANGE), look.geom("tail", tail, g["tail"], ORANGE),
                   look.geom("eyes", eyes, .1, DARK), look.geom("nose", nose, .1, PINK), look.geom("hips", hips, 4 * m.grams, BLUE),
                   solid_box((-49.5 + BATTERY[0] / 2, 0, TOP + BATTERY[2] / 2), BATTERY, 125, ".25 .27 .3 1"),                    # 4 AA cells in a 2 x 2 holder
                   solid_box((31, 0, TOP + 9), (43, 18, 10), 30, ".1 .45 .35 1"),                                               # Arduino Nano, plugs and wires
                   f'<geom type="box" group="3" pos="{f(0, 0, 16)}" size="{f(END, WALL_Y, 26)}" mass="0"/>',
                   f'<geom type="sphere" group="3" pos="{f(HX, 0, HZ)}" size="{f(20)}" mass="0"/>'], []
    for leg_name, x, side in (("FL", HIP_X, 1), ("FR", HIP_X, -1), ("RL", -HIP_X, 1), ("RR", -HIP_X, -1)):
        lr = "left" if side > 0 else "right"
        turned = lambda part, lean: stand(part, lean) if side > 0 else stand(part, lean).mirror()
        xml.append(f'''<body name="{leg_name}_thigh" pos="{f(x, side * WALL_Y, 0)}"><joint name="{leg_name}_hip" axis="0 1 0" range="{TRAVEL[0]} {TRAVEL[1]}"/>
  {look.geom("thigh_" + lr, turned(thigh, LEAN), g["thigh"] + 1, CREAM)}
  {look.geom("knee_" + lr, turned(knee, LEAN), m.grams, BLUE)}
  <geom type="capsule" group="3" fromto="0 {f(side * low)} 0 {f(knee_x, side * low, knee_z)}" size=".009" mass="0"/>
  <body name="{leg_name}_shin" pos="{f(knee_x, side * top, knee_z)}"><joint name="{leg_name}_knee" axis="0 1 0" range="{TRAVEL[0]} {TRAVEL[1]}"/>
    {look.geom("shin_" + lr, turned(shin, -BACK), g["shin"] + 1, ORANGE)}
    <geom type="capsule" group="3" fromto="0 {f(side * (low + 2))} 0 {f(SHIN * math.sin(b), side * (low + 2), -SHIN * math.cos(b))}" size=".005" mass="0"/>
    <geom type="sphere" group="3" pos="{f(SHIN * math.sin(b), side * low, -SHIN * math.cos(b))}" size="{f(FOOT)}" mass="0"/>
  </body></body>''')
        motors += [f'<position name="{leg_name}_{j}" joint="{leg_name}_{j}" kp="1"/>' for j in ("hip", "knee")]
    line = "\n"
    (HERE / "robot.xml").write_text(f'''<mujoco model="cat"><compiler angle="degree"/>
<asset>{look.assets}</asset>
<worldbody><light pos="0 0 2"/><geom type="plane" size="2 2 .1"/>
<body name="body" pos="0 0 {f(FOOT + SHIN * math.cos(b) - knee_z)}"><freejoint/>
{line.join(xml)}
</body></worldbody>
<actuator>{"".join(motors)}</actuator></mujoco>
''', encoding="utf-8")
    print(f"printed parts {g['body'] + g['lid'] + g['head'] + g['tail'] + 4 * g['thigh'] + 4 * g['shin']:.0f} g; robot.xml written")
