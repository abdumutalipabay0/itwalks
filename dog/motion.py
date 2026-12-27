"""The dog in motion: plays its walk in MuJoCo and looks whether the real parts meet on the way: walking, turning, stepping sideways, standing up. Needs mujoco.

    python motion.py [SERVO=MG996R] [walk:FOLDER]        ends with 0 if nothing meets, with 3 if something does
"""
import importlib.util
import inspect
import math
import sys
from pathlib import Path

import bench
from shapes import *  # noqa: F401,F403

HERE = Path(__file__).resolve().parent
PLAN = [(0.0, (0, 0, 0)), (.4, (1, 0, 0)), (4.6, (1, 0, .8)), (7.6, (0, 1, 0)), (10.2, (0, 0, -1)), (12.6, (0, 0, 0)), (13.4, None)]      # seconds: forward, side, turn


def play(folder, plan=PLAN, fps=50):
    """-> [(seconds, {link: (matrix, place in mm)}, {joint: degrees})] from physics, with the walk that the board plays too"""
    import mujoco
    spec = importlib.util.spec_from_file_location("walk_controller", folder / "controller.py")
    c = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(c)
    m = mujoco.MjModel.from_xml_path(str(folder / "walk.xml" if (folder / "walk.xml").exists() else folder / "robot.xml"))
    data = mujoco.MjData(m)
    mujoco.mj_resetDataKeyframe(m, data, 0)
    names = ["trunk"] + [f"{n}_{k}" for n in bench.LEGS for k in ("hip", "thigh", "shin")]
    ids = [m.body(n).id for n in names]
    out, act = [], [m.actuator(j).id for j in c.JOINTS]
    knows = inspect.signature(c.act).parameters                   # a walk that did not learn to turn has no word for it
    per = int(round(.02 / m.opt.timestep))
    k = 0
    while True:
        t = k * .02
        want = [w for s, w in plan if s <= t][-1]
        if want is None:
            return out
        u = c.act(t, data.qpos, data.qvel, **{k_: v for k_, v in zip(("forward", "side", "turn"), want) if k_ in knows})
        data.ctrl[act] = [u[j] for j in c.JOINTS]
        for _ in range(per):
            mujoco.mj_step(m, data)
        if k % max(int(50 / fps), 1) == 0:
            mujoco.mj_kinematics(m, data)
            out.append((t, {n: (data.xmat[i].reshape(3, 3).copy(), data.xpos[i] * 1000) for n, i in zip(names, ids)}, {j: math.degrees(data.qpos[m.jnt_qposadr[m.joint(j).id]]) for j in c.JOINTS}))
        k += 1


def meets(d, items, poses, say=print):
    """Real parts, every pose: do two legs meet, does a leg meet the body?"""
    L = {k: v.simplify(.03) for k, v in bench.lumps([i for i in items if i.kind in ("print", "servo")]).items()}
    pairs = [("FL_" + a, "RL_" + b) for a in ("thigh", "shin") for b in ("thigh", "shin")] + [("FR_" + a, "RR_" + b) for a in ("thigh", "shin") for b in ("thigh", "shin")]
    pairs += [("trunk", f"{n}_{k}") for n in bench.LEGS for k in ("hip", "thigh", "shin")] + [(f"{n}_hip", f"{n}_{k}") for n in bench.LEGS for k in ("thigh", "shin")] + [(f"{n}_thigh", f"{n}_shin") for n in bench.LEGS]
    bad, legs = [], 30.0
    for q in poses:
        F = bench.frames(d, q)
        for a, b in pairs:
            v = bench.shared(L[a], F[a], L[b], F[b]).volume()
            if v > .5:
                bad.append((round(v, 1), a, b, q))
    for q in poses[::10]:
        F = bench.frames(d, q)
        for a, b in pairs[:8]:
            legs = min(legs, L[a].min_gap(place(L[b], F[a][0].T @ F[b][0], F[a][0].T @ (F[b][1] - F[a][1])), 30.0))
    say(f"{len(poses)} poses: {'nothing meets' if not bad else (len(bad), bad[0][:3])}. Front and rear legs stay {'more than 30' if legs >= 30 else f'{legs:.0f}'} mm apart")
    return not bad


def getting_up(d, n=60):
    """From folded to standing, as the program on the board does it: all joints together."""
    low = {"thigh": d.SWING, "knee": -d.FOLD}
    return [{f"{g}_{k}": v * (1 - i / (n - 1)) for g in bench.LEGS for k, v in low.items()} for i in range(n)]


if __name__ == "__main__":
    import dog as d
    folder = Path(next((w[5:] for w in sys.argv[1:] if w.startswith("walk:")), d.HOME / "walk"))
    things = d.robot()
    run = play(folder)
    print("Walking, turning, sideways:", end=" ")
    a = meets(d, things, [q for *_, q in run])
    print("Standing up:", end=" ")
    b = meets(d, things, getting_up(d))
    sys.exit(0 if a and b else 3)
