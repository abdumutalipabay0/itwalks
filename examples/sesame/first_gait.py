"""The walk of Sesame's firmware before 8 November 2026, written anew from its table of angles: robots that were set up earlier may still have it. Only forward.
For `itwalks.py exam robot.json first_gait.py --trust`. It takes its servos and its clock from published_gait.py."""
from published_gait import STAND, group, joints

START = dict(R3=135, L3=45, R2=100, L1=25)
ROUND = (dict(R3=135, L3=0), dict(L4=135, L2=90, R4=0, R1=180), dict(R2=45, L1=90),
         dict(R4=45, L4=180), dict(R3=180, L3=45, R2=90, L1=0), dict(L2=135, R1=90))
ROUNDS = 10                                             # then it stands for a moment and begins again

now, plan, walks, done = dict(STAND), [], False, 0


def act(t, qpos, qvel, forward=1):
    global plan, walks, done
    if (forward > .2) != walks:
        walks, done = not walks, 0
        plan = group(START) if walks else [*STAND.items()]
    if not plan and walks:
        if done == ROUNDS:
            plan, done = [*STAND.items()] + group(START), 0
        else:
            plan, done = [move for moves in ROUND for move in group(moves)], done + 1
    if plan:
        move = plan.pop(0)
        if move:
            now[move[0]] = move[1]
    return joints(now)
