"""The walk that Regis Hsu's published program makes, written anew from a description of its foot places (no line of his code is in here).
For `itwalks.py exam robot.json published_gait.py --trust`. One leg after another is lifted, then all four feet push the body 40 mm forward; every 20 ms a lifted foot moves 8 mm, the body 3 mm."""
import math

HIP, UPPER, SHIN = 27.5, 55.0, 77.5                    # mm: turning axis to lifting axis, to knee, to the tip of the foot
SIDE, DOWN, UP, STEP = 62.0, -50.0, -30.0, 40.0         # a foot stands 62 mm beside its hip, 50 mm below the lifting axis
TURN, LIFT, KNEE = 17.9, 29.2, 53.0                     # the pose in which robot.json is drawn: its joints count from there, in degrees
LEGS = ("front_R", "back_R", "front_L", "back_L")


def moves():
    """One round of two steps as (feet that move, where to, mm per tick). A place: mm in front of the hip (front legs) or behind it (hind legs), height."""
    for first, last, others in (("front_L", "back_R", ("front_R", "back_L")), ("front_R", "back_L", ("front_L", "back_R"))):
        yield {first: (0, UP)}, 8
        yield {first: (2 * STEP, UP)}, 8
        yield {first: (2 * STEP, DOWN)}, 8
        yield {first: (STEP, DOWN), last: (2 * STEP, DOWN), others[0]: (0, DOWN), others[1]: (STEP, DOWN)}, 3
        yield {last: (2 * STEP, UP)}, 8
        yield {last: (0, UP)}, 8
        yield {last: (0, DOWN)}, 8


def joints(leg, ahead, height):
    """Foot place -> the three joint angles of robot.json, radians."""
    turn = math.degrees(math.atan2(ahead, SIDE))
    out = math.hypot(SIDE, ahead) - HIP
    far = math.hypot(out, height)
    lift = math.degrees(math.atan2(height, out) + math.acos((UPPER ** 2 + far ** 2 - SHIN ** 2) / (2 * UPPER * far)))
    knee = math.degrees(math.acos((UPPER ** 2 + SHIN ** 2 - far ** 2) / (2 * UPPER * SHIN)))
    end, side = leg.split("_")
    q = ((TURN - turn) if end == "front" else (turn - TURN), lift - LIFT, knee - KNEE)
    return {f"{end}{k}_{side}": math.radians(v) for k, v in enumerate(q)}


feet = {"front_R": (40.0, DOWN), "back_R": (40.0, DOWN), "front_L": (0.0, DOWN), "back_L": (0.0, DOWN)}
plan, now, wait = [], None, 25                          # half a second to take the first pose


def act(t, qpos, qvel, forward=1):
    global plan, now, wait
    if wait:
        wait -= 1
    else:
        if now is None:
            if not plan and forward:                    # a round once begun is finished, as in his program every step is
                plan = list(moves())
            if plan:
                goals, speed = plan.pop(0)
                ticks = max(math.ceil(math.dist(feet[k], g) / speed) for k, g in goals.items())
                now = [ticks, goals, speed]
        if now:
            ticks, goals, speed = now
            for k, g in goals.items():
                left = math.dist(feet[k], g)
                feet[k] = g if left <= speed or ticks == 1 else tuple(a + (b - a) * speed / left for a, b in zip(feet[k], g))
            now[0] -= 1
            if not now[0]:
                now = None
    out = {}
    for k, place in feet.items():
        out |= joints(k, *place)
    return out


if __name__ == "__main__":                              # how long is a round, and do the feet come back to where they began?
    begin, n = dict(feet), 0
    wait = 0
    while True:
        act(0, None, None)
        n += 1
        if not plan and now is None:
            break
    print(f"{n} ticks of 20 ms for {2 * STEP:.0f} mm: {2 * STEP / 10 / (n * .02):.2f} cm/s asked for; back at the start: {feet == begin}")
