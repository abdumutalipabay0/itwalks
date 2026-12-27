"""How hard does every joint have to work? Plays the walk, a fall and worse in MuJoCo, and writes loads.json, which `dog.py strength` reads. Needs mujoco. About five minutes.

    python loads.py [SERVO=MG996R] [walk/gait.json]

A rigid robot makes peaks that no real one sees. So here every foot is a spring as soft as the printed one, and between each servo and what it turns the shaft and the teeth wind up.
At each joint the force between its two parts is split: around the shaft (teeth of the servo, screws of the horn), across it (what horn and bearing hold together), across the axis.
"""
import json
import math
import os
import sys
from pathlib import Path

import mujoco
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "skills/itwalks/scripts")]
import dog as d  # noqa: E402
from itwalks_core.exam import on_floor, way_up  # noqa: E402
from itwalks_core.load import load_robot  # noqa: E402
from itwalks_core.pose import linked  # noqa: E402
from itwalks_core.servos import servo  # noqa: E402

KIND = ("roll", "thigh", "knee")
FOOT = 30e3                     # N/m: the printed foot, 2 walls and 10% infill, by strength.py with 26 MPa for TPU 95A. Measured by nobody yet
SIDE = .4                       # sideways it is softer: the shin bends too
GEAR = 60.0                     # N m per rad: 1.6 degrees at 1.7 N m, an estimate for a hobby servo with a metal horn
RING = 420e3                    # N/m: a soft ring at the end of an axle together with what bends behind it
LEGS = ("FL", "FR", "RL", "RR")
POWER = f"3S LiPo 2200 mAh 50C, {'three' if d.SERVO in ('DS3218', 'DS3225') else 'two'} 6 V 10 A BEC"


def split(m, D, j):
    b = m.jnt_bodyid[j]
    T, F = D.cfrc_int[b, :3], D.cfrc_int[b, 3:]
    T = T - np.cross(D.xanchor[j] - D.subtree_com[m.body_rootid[b]], F)
    a = D.xaxis[j]
    around, along = T @ a, F @ a
    return around, np.linalg.norm(T - around * a), np.linalg.norm(F - along * a)


def springy(r, rings=True):
    """The robot with soft feet, soft rings and gears that give way a little."""
    s = r.spec.copy()
    for n in LEGS:
        foot = next(g for g in s.geoms if g.name == n + "_foot")
        way = np.array(foot.pos) / np.linalg.norm(foot.pos)
        b = foot.parent.add_body(name=n + "_tip", pos=foot.pos)
        b.add_joint(name=n + "_spring", type=mujoco.mjtJoint.mjJNT_SLIDE, axis=way, stiffness=[FOOT, 0, 0], damping=[.4 * math.sqrt(FOOT * .3), 0, 0])
        for i, x in enumerate(np.linalg.svd(way[None])[2][1:]):
            b.add_joint(name=f"{n}_side{i}", type=mujoco.mjtJoint.mjJNT_SLIDE, axis=x, stiffness=[FOOT * SIDE, 0, 0], damping=[.4 * math.sqrt(FOOT * SIDE * .1), 0, 0])
        b.add_geom(name=n + "_tip", type=mujoco.mjtGeom.mjGEOM_SPHERE, size=foot.size, mass=.008, contype=foot.contype, conaffinity=foot.conaffinity, friction=[1, .01, .001], condim=3)
        s.delete(foot)
        if not rings:
            continue
        for link, name, y in (("_hip", "_ring", d.HP + d.OUT + d.GAP + d.CAP + d.RIM), ("_shin", "_kneering", d.OUT + d.GAP + d.CAP + d.RIM - d.MID)):
            y *= (1 if n[1] == "L" else -1) / 1000
            k = s.body(n + link).add_body(name=n + name, pos=[0, y, 0])
            k.add_joint(name=n + name, type=mujoco.mjtJoint.mjJNT_SLIDE, axis=[0, 1, 0], stiffness=[RING, 0, 0], damping=[.4 * math.sqrt(RING * .3), 0, 0])
            k.add_geom(name=n + name, type=mujoco.mjtGeom.mjGEOM_SPHERE, size=[.004, 0, 0], pos=[0, -math.copysign(.004, y), 0], mass=.004, contype=foot.contype, conaffinity=foot.conaffinity, condim=3)
    for g in list(s.geoms):                                                                     # the rings are springs now
        if g.type == mujoco.mjtGeom.mjGEOM_CYLINDER:
            s.delete(g)
    for x in list(s.sensors):
        s.delete(x)
    for n in r.names:
        j = s.joint(n)
        j.parent.add_joint(name=n + "_gear", type=mujoco.mjtJoint.mjJNT_HINGE, axis=j.axis, pos=j.pos, stiffness=[GEAR, 0, 0], damping=[.001 * GEAR, 0, 0], armature=1e-5)
    m = s.compile()
    m.opt.timestep, m.opt.iterations, m.geom_solref[:] = .0005, 60, [.003, 1]
    return m


def go(r, m, law, seconds, q=None, begin=0.0, z=None, tip=None):
    """Runs the targets law(t). -> joint x (around, across, radial) each ms, the largest force on a foot, on a ring of (hip, knee)"""
    D = mujoco.MjData(m)
    J, A = [m.joint(n).id for n in r.names], [m.actuator(n).id for n in r.names]
    fq = m.jnt_qposadr[[j for j in range(m.njnt) if m.jnt_type[j] == 0][0]]
    D.qpos[m.jnt_qposadr[J]] = r.home[r.qadr] if q is None else q
    linked(m, D.qpos)
    D.qpos[fq:fq + 3] = [0, 0, r.home[r.fq + 2] + .001 if z is None else z]
    D.qpos[fq + 3:fq + 7] = r.home[r.fq + 3:r.fq + 7]
    if tip:
        tip(m, D, fq)
    feet, rings, knees = ([m.geom(n + w).id for n in LEGS] for w in ("_tip", "_ring", "_kneering"))
    out, foot, ring, ringk, f = [], 0.0, 0.0, 0.0, np.zeros(6)
    lo, hi = r.range.T
    for i in range(int(seconds / m.opt.timestep)):
        if i % 40 == 0:
            D.ctrl[A] = np.clip(law(i * m.opt.timestep), lo, hi)
        mujoco.mj_step(m, D)
        if i % 2 == 0 and i * m.opt.timestep >= begin:
            mujoco.mj_forward(m, D)
            mujoco.mj_rnePostConstraint(m, D)
            out.append([split(m, D, j) for j in J])
            for c in range(D.ncon):
                mujoco.mj_contactForce(m, D, c, f)
                pair = set(D.contact[c].geom.tolist())
                foot, ring, ringk = (max(v, f[0]) if pair & set(q) else v for v, q in ((foot, feet), (ring, rings), (ringk, knees)))
    return np.array(out), foot, (ring, ringk), D


def worst(r, L, foot):
    """The largest of each, N mm and N"""
    A = np.abs(L)
    row = {("hip" if k == "thigh" else k): [round(float(v)) for v in A[:, [i for i, n in enumerate(r.names) if n.endswith(k)]].reshape(-1, 3).max(0) * [1000, 1000, 1]] for k in KIND}
    return dict(row, foot=round(float(foot)))


def main(folder, gait, say=print, quick=False):
    r = load_robot(str(folder / "robot.xml"), "flat", d.SERVO)
    g = json.loads(Path(gait).read_text())
    home, W = r.home[r.qadr], {k: np.array(g[k]) for k in ("off", "sin", "cos", "sin2", "cos2")}

    def walk(t):
        a = 2 * np.pi * g["freq"] * t
        return home + min(1, t / .4) * (W["off"] + W["sin"] * np.sin(a) + W["cos"] * np.cos(a) + W["sin2"] * np.sin(2 * a) + W["cos2"] * np.cos(2 * a))
    m = springy(r)
    stall = servo(d.SERVO)["torque"]
    knee = lambda L, side: round(float(np.abs(L[:, [i for i, n in enumerate(r.names) if n.endswith("knee") and n[0] == side], 0]).max()), 2)
    L, foot, _, D = go(r, m, walk, 5, begin=1)
    out = {"knee": {"stall": round(stall, 2), "walk, front": knee(L, "F"), "walk, rear": knee(L, "R")}, "foot in the walk": round(foot)}
    say(f"walk: {D.qpos[0] / 5:.2f} m/s, foot {foot:.0f} N; knees at most {knee(L, 'F')} N m in front, {knee(L, 'R')} behind; the servo blocks at {stall:.2f}")
    if quick:
        return out
    rng, all_, most, base = np.random.default_rng(5), [], 0, (m.body_mass.copy(), m.body_inertia.copy(), m.geom_friction.copy(), m.actuator_forcerange.copy())
    for i in range(8):
        x = rng.uniform(.8, 1.2, m.nbody)
        m.body_mass[:], m.body_inertia[:], m.geom_friction[:] = base[0] * x, base[1] * x[:, None], base[2]
        m.geom_friction[:, 0], m.actuator_forcerange[:] = rng.uniform(.5, 1.2), base[3] * rng.uniform(.7, 1, (m.nu, 1))
        L, foot, _, D = go(r, m, walk, 4, begin=.5)
        all_.append(L)
        most = max(most, foot)
    m.body_mass[:], m.body_inertia[:], m.geom_friction[:], m.actuator_forcerange[:] = base
    L = np.concatenate(all_)
    out["knee"].update({"eight bad worlds, front": knee(L, "F"), "eight bad worlds, rear": knee(L, "R")})
    parts = out["parts"] = {"walk": worst(r, L, most)}
    U, _ = way_up(r, home)
    L, foot, _, D = go(r, m, lambda t: U[min(int(t / .02), len(U) - 1)], len(U) * .02, U[0], .1, on_floor(r, U[0]) + .001)
    out["knee"]["standing up"] = max(knee(L, "F"), knee(L, "R"))

    def drop(h, roll, pitch, what):
        def tip(m, D, fq):
            q = np.zeros(4)
            mujoco.mju_mulQuat(q, np.array([math.cos(pitch / 2), 0, math.sin(pitch / 2), 0]), np.array([math.cos(roll / 2), math.sin(roll / 2), 0, 0]))
            D.qpos[fq + 3:fq + 7], D.qpos[fq + 2] = q, 1
            mujoco.mj_kinematics(m, D)
            i = m.geom(what).id
            D.qpos[fq + 2] += h + m.geom_size[i, 0] - D.geom_xpos[i, 2]
        return tip
    a = math.radians(12)
    for name, h in (("fall", .10), ("table", .75)):                                              # left side and nose down: the front left foot comes first
        L, foot, _, D = go(r, m, lambda t: home, .3 + math.sqrt(2 * h / 9.81), tip=drop(h, -a, a, "FL_tip"))
        parts[name] = worst(r, L, foot)
    L, _, ring, D = go(r, m, lambda t: home, 1.0, tip=drop(.001, -math.radians(48), 0, "FL_tip"))       # it topples over its left feet
    parts["side"] = {"hip": round(ring[0]), "knee": round(ring[1])}
    for k, v in parts.items():
        say(f"{k:6s} {v}")
    return out


if __name__ == "__main__":
    folder = Path(os.environ.get("ROBOT") or d.HOME)
    gait = next((w for w in sys.argv[1:] if w.endswith(".json")), folder / "walk/gait.json")
    out = main(folder, gait)
    (folder / "loads.json").write_text(json.dumps(out, indent=1) + "\n")
