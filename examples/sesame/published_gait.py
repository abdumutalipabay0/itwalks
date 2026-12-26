"""The walk that Sesame's published firmware makes since 8 November 2026, written anew from its table of angles (no line of its code is in here).
For `itwalks.py exam robot.json published_gait.py --trust`. The feet work in two diagonal pairs: one pair is lifted and swings, the other pushes, then they change.
The firmware sends one servo after another, 20 ms apart, and waits 100 ms after each group."""
import math

ORDER = ("R1", "R2", "L1", "L2", "R4", "R3", "L3", "L4")                                  # as its servos are numbered, 0 to 7
STAND = dict(R1=135, R2=45, L1=45, L2=135, R4=0, R3=180, L3=0, L4=180)
LEAST, MOST, FULL = 732, 2500, 180                      # us for 0 and for 180 degrees. The firmware asks for 2929, its servo library stops at 2500
HOLD = 5                                                # ticks of 20 ms after each group
JOINT = dict(L1=("fore0_L", 1), L3=("fore1_L", -1), R1=("fore0_R", -1), R3=("fore1_R", 1),           # servo: joint of robot.json, and which way it turns
             L2=("hind0_L", 1), L4=("hind1_L", 1), R2=("hind0_R", -1), R4=("hind1_R", -1))
A_UP, A_DOWN = dict(R3=143, L4=148), dict(R3=171, L4=176)         # pair A: front right, rear left. Pair B: front left, rear right
B_UP, B_DOWN = dict(L3=38, R4=42), dict(L3=10, R4=14)
SWING = dict(                                           # where the hips go while pair A is up, and while pair B is up
    forward=(dict(R1=170, L2=106, L1=78, R2=18), dict(L1=10, R2=76, R1=102, L2=164)),
    back=(dict(R1=102, L2=164, L1=10, R2=76), dict(L1=78, R2=18, R1=170, L2=106)),
    left=(dict(R1=166, L2=160, L1=12, R2=18), dict(L1=78, R2=76, R1=102, L2=106)),
    right=(dict(R1=102, L2=106, L1=78, R2=76), dict(L1=10, R2=18, R1=170, L2=164)))


def group(moves):
    """One servo in each tick, then a pause."""
    return [*moves.items(), *[None] * HOLD]


def round_(way):
    a, b = SWING[way]
    return group(a) + group({**A_DOWN, **B_UP}) + group(b) + group({**B_DOWN, **A_UP})


def pulse(angle):
    return LEAST + angle * (MOST - LEAST) // FULL


def joints(angles):
    """Angles as the firmware counts them -> the joints of robot.json, in radians. Its pose Stand is the pose of the drawing. 180 degrees of the servo are 2000 us, as everywhere in itwalks."""
    return {JOINT[s][0]: math.radians(JOINT[s][1] * (pulse(a) - pulse(STAND[s])) * 180 / 2000) for s, a in angles.items()}


now, plan, doing = dict(STAND), [], ""


def act(t, qpos, qvel, forward=1, turn=0):
    global plan, doing
    want = "left" if turn > .2 else "right" if turn < -.2 else "forward" if forward > .2 else "back" if forward < -.2 else ""
    if want != doing:                                   # it breaks off at once and goes to Stand, whatever comes next
        plan = ([*STAND.items()] if doing else []) + ([None] * HOLD + group(A_UP) if want else [])
        doing = want
    if not plan and doing:
        plan = round_(doing)
    if plan:
        move = plan.pop(0)
        if move:
            now[move[0]] = move[1]
    return joints(now)


if __name__ == "__main__":
    print(f"one round: {len(round_('forward')) * 20} ms")
    print("Stand:", {s: pulse(STAND[s]) for s in ORDER})
