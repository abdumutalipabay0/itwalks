#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["mujoco>=4.0.0", "numpy>=1.26", "pillow>=10"]
# ///
"""itwalks: describe a robot, and it learns to walk.  https://github.com/abdumutalipabay0/itwalks  (MIT)"""
from __future__ import annotations

import argparse
import base64
import copy
import json
import math
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

if sys.version_info < (3, 11):
    sys.exit(f"itwalks needs Python 3.11 or newer; this is {sys.version.split()[0]}.\n"
             "Easiest: install uv (https://docs.astral.sh/uv) and run `uv run itwalks.py ...`: it fetches the right Python by itself.")

if sys.platform.startswith("linux") and not os.environ.get("DISPLAY"):
    os.environ.setdefault("MUJOCO_GL", "egl")          # pictures without a screen

try:
    import mujoco
    import numpy as np
    from mujoco import rollout as mjrollout
except ImportError as e:
    sys.exit(f"itwalks needs mujoco, numpy and pillow ({e}).\n"
             "  python3 -m venv .venv && .venv/bin/pip install mujoco numpy pillow\nor run it with: uv run itwalks.py")
if int(mujoco.__version__.split(".")[0]) < 4:
    sys.exit(f"itwalks needs MuJoCo 4 or newer; this is {mujoco.__version__}. Run: pip install -U mujoco")

__version__ = "0.1.0"
CTRL_DT = 0.02              # the controller runs at 50 Hz, like a hobby servo
FULL = mujoco.mjtState.mjSTATE_FULLPHYSICS
SIGNALS = ["roll", "pitch", "heading", "roll_rate", "pitch_rate", "yaw_rate"]
ODD = np.array([-1, 1, -1, -1, 1, -1.0])     # sign of each signal seen in a left-right mirror
SIG_SCALE = np.array([1, 1, 1, .1, .1, .1])

# stall torque N*m, no-load speed rad/s, mass kg, body size m. Datasheet values at the stated voltage.
SERVOS = {
    "SG90":        dict(torque=0.176, speed=10.5, mass=0.009, size=(.023, .012, .027), volts=4.8),
    "MG90S":       dict(torque=0.176, speed=10.5, mass=0.0134, size=(.023, .012, .029), volts=4.8),
    "MG996R":      dict(torque=0.92, speed=6.2, mass=0.055, size=(.041, .020, .043), volts=4.8),
    "DS3218":      dict(torque=1.96, speed=7.5, mass=0.060, size=(.040, .020, .040), volts=6.8),
    "STS3215":     dict(bus="feetech", torque=1.91, speed=5.5, mass=0.055, size=(.045, .025, .035), volts=7.4),
    "STS3215-12V": dict(bus="feetech", torque=2.94, speed=4.7, mass=0.055, size=(.045, .025, .035), volts=12),
    "XL330-M288":  dict(bus="dynamixel", torque=0.52, speed=10.8, mass=0.018, size=(.020, .034, .026), volts=5),
    "XL430-W250":  dict(bus="dynamixel", torque=1.50, speed=6.4, mass=0.0572, size=(.0285, .0465, .034), volts=12),
}
PACE, HEAT = 8.0, 14.0      # how much the search values speed, and cool motors
HOT = 0.33                  # a servo that averages more than about a third of its stall torque overheats
PRINTED = 600.0             # kg/m3: a 3D-printed part, walls and infill, not solid plastic


class Problem(Exception):
    """Something the person or their agent can fix; printed without a traceback."""


# ------------------------------------------------------------------ robot.json -> MuJoCo model

def servo(ref):
    if isinstance(ref, dict):
        missing = {"torque", "speed", "mass"} - set(ref)
        if missing:
            raise Problem(f"custom servo needs {sorted(missing)} (N*m, rad/s, kg)")
        return dict(size=(.03, .02, .03), name="custom", **ref) if "size" not in ref else dict(name="custom", **ref)
    for name, s in SERVOS.items():
        if name.lower() == str(ref).lower():
            return dict(name=name, **s)
    raise Problem(f"unknown servo {ref!r}. Known: {', '.join(SERVOS)}; or give "
                  '{"torque": N*m, "speed": rad/s, "mass": kg}')


def rgba(c, default=(.85, .85, .87)):
    if c is None:
        return [*default, 1]
    if isinstance(c, str) and c.startswith("#") and len(c) == 7:
        return [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)] + [1]
    raise Problem(f"color must look like #rrggbb, got {c!r}")


AXES = {"roll": (1, 0, 0), "pitch": (0, 1, 0), "yaw": (0, 0, 1), "x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}
TRAVEL = {"forward": 0, "left": -90, "right": 90, "backward": 180}
G = mujoco.mjtGeom
SHAPES = {"box": G.mjGEOM_BOX, "sphere": G.mjGEOM_SPHERE, "capsule": G.mjGEOM_CAPSULE,
          "cylinder": G.mjGEOM_CYLINDER, "ellipsoid": G.mjGEOM_ELLIPSOID}


def vec(v, what, n=3):
    if not (isinstance(v, (list, tuple)) and len(v) == n and all(isinstance(x, (int, float)) for x in v)):
        raise Problem(f"{what} must be {n} numbers in meters, got {v!r}")
    return np.array(v, float)


def add_shape(body, s, where, color, flip=1.0, collide=True):
    """One solid. Sizes are full lengths in meters; a capsule/cylinder may run `from` -> `to`."""
    kind = s.get("shape", "capsule" if "to" in s else "box")
    if kind not in SHAPES:
        raise Problem(f"{where}: unknown shape {kind!r}. Known: {', '.join(SHAPES)}")
    g = body.add_geom(type=SHAPES[kind], rgba=rgba(s.get("color"), color[:3]))
    m = np.array([1, flip, 1.0])
    if "to" in s:
        a, b = vec(s.get("from", [0, 0, 0]), where) * m, vec(s["to"], where) * m
        if np.linalg.norm(b - a) < 1e-4:
            raise Problem(f"{where}: `from` and `to` are the same point")
        r = float(s.get("radius", .01))
        if kind == "box":
            d = b - a
            w = s.get("width", 2 * r)
            g.pos, g.size = (a + b) / 2, [w / 2, r, np.linalg.norm(d) / 2]
            q = np.zeros(4)
            mujoco.mju_quatZ2Vec(q, d / np.linalg.norm(d))
            g.quat = q
        else:
            g.fromto, g.size = [*a, *b], [r, 0, 0]
    else:
        g.pos = vec(s.get("at", [0, 0, 0]), where) * m
        if kind == "sphere":
            g.size = [float(s.get("radius", .02)), 0, 0]
        elif kind in ("capsule", "cylinder"):
            g.size = [float(s.get("radius", .01)), float(s.get("length", .05)) / 2, 0]
        else:
            g.size = vec(s.get("size"), f"{where} size") / 2
        if "rotate" in s:
            e = np.radians(vec(s["rotate"], f"{where} rotate")) * [flip, 1, flip]
            q = np.zeros(4)
            mujoco.mju_euler2Quat(q, e, "XYZ")
            g.quat = q
    if "mass" in s:
        g.mass = float(s["mass"])
    else:
        g.density = float(s.get("density", PRINTED))
    if not collide or s.get("ghost"):
        g.contype = g.conaffinity = 0
        g.group = 1
        if "mass" not in s:
            g.density = 50
    else:
        g.contype, g.conaffinity = 1, 0
    return g


def add_servo(parent, pos, sv, axis):
    """The servo sits in the parent part, at the joint."""
    g = parent.add_geom(type=G.mjGEOM_BOX, pos=pos, size=np.array(sv["size"]) / 2, mass=sv["mass"],
                        rgba=[.13, .14, .17, 1], contype=0, conaffinity=0, group=1)
    if abs(axis[1]) < .5:                     # keep the long side in the plane of the limb
        q = np.zeros(4)
        mujoco.mju_axisAngle2Quat(q, np.array([0, 0, 1.0]), math.pi / 2)
        g.quat = q


def build_spec(robot):
    """robot.json -> MjSpec. Every part is written in the robot's own frame, in its standing pose:
    x forward, y left, z up. No part has a rotated frame, so there is none to get wrong."""
    known = {"name", "servo", "body", "limbs", "color", "travel", "about"}
    if set(robot) - known:
        raise Problem(f"unknown key(s) {sorted(set(robot) - known)}; a robot has {sorted(known)}")
    if not robot.get("body") or not robot.get("limbs"):
        raise Problem("a robot needs `body` (list of shapes) and `limbs` (list)")
    color = rgba(robot.get("color"), (.93, .45, .22))
    dflt = robot.get("servo", "MG996R")
    s = mujoco.MjSpec()
    s.compiler.degree = False
    s.modelname = robot.get("name", "robot")
    root = s.worldbody.add_body(name="base")
    if robot.get("travel", "forward") not in TRAVEL:
        raise Problem(f"travel must be one of {', '.join(TRAVEL)}")
    yaw = math.radians(TRAVEL[robot.get("travel", "forward")])
    root.quat = [math.cos(yaw / 2), 0, 0, math.sin(yaw / 2)]
    root.add_freejoint(name="free")
    for i, sh in enumerate(robot["body"]):
        add_shape(root, sh, f"body[{i}]", color)
    bodies, meta = {}, []
    for li, limb in enumerate(robot["limbs"]):
        name = limb.get("name", f"limb{li}")
        links = limb.get("links")
        if not links:
            raise Problem(f"limb {name!r} needs `links`")
        for side, flip in (("L", 1.0), ("R", -1.0)) if limb.get("mirror") else (("", 1.0),):
            on = limb.get("on")
            parent, pname = root, "base"
            if on:
                pname = on if on in bodies else on + (side and "_" + side)
                if pname not in bodies:
                    raise Problem(f"limb {name!r} sits on {on!r}, which is not an earlier link. "
                                  f"Links so far: {', '.join(bodies) or 'none'}")
                parent = bodies[pname]
            pos = vec(limb.get("at", [0, 0, 0]), f"limb {name} at") * [1, flip, 1]
            col = rgba(limb.get("color"), color[:3])
            for k, ln in enumerate(links):
                where = f"limb {name} link {k}"
                ax = ln.get("axis", "pitch")
                ax = np.array(AXES[ax] if isinstance(ax, str) and ax in AXES else vec(ax, f"{where} axis"), float)
                ax = ax / np.linalg.norm(ax) * ([-1, 1, -1] if flip < 0 else [1, 1, 1])
                sv = servo(ln.get("servo", limb.get("servo", dflt)))
                add_servo(parent, pos, sv, ax)
                bname = f"{name}{k}" + (side and "_" + side)
                if bname in bodies:
                    raise Problem(f"two limbs are named {name!r}; give each its own name")
                b = parent.add_body(name=bname, pos=pos)
                rng = ln.get("range", [-60, 60])
                rng = np.radians(vec(rng, f"{where} range (degrees)", 2))
                if not rng[0] <= 0 <= rng[1]:
                    raise Problem(f"{where}: range must include 0, the pose as drawn")
                b.add_joint(name=bname, axis=ax, range=rng, limited=1)
                if "to" in ln:
                    add_shape(b, {**ln, "shape": ln.get("shape", "capsule"), "color": ln.get("color")}, where, col, flip)
                    pos = vec(ln["to"], f"{where} to") * [1, flip, 1]
                else:
                    pos = np.zeros(3)
                for sh in ln.get("extra", []) + ([ln["foot"]] if "foot" in ln else []):
                    sh = dict(sh)
                    if "at" not in sh and "to" not in sh:
                        sh["at"] = list(pos * [1, flip, 1])
                    add_shape(b, sh, f"{where} extra", col, flip)
                if "to" not in ln and not ln.get("extra") and "foot" not in ln:
                    # two servos stacked at one point: a bracket
                    b.add_geom(type=G.mjGEOM_SPHERE, size=[.008, 0, 0], mass=.005, contype=0, conaffinity=0,
                               group=1, rgba=[.13, .14, .17, 1])
                bodies[bname], parent = b, b
                meta.append((bname, sv))
    return s, dict(meta), (0, 2)


def import_spec(path, sv):
    """Any legged MJCF or URDF: keep its shape and mass, give its joints servos."""
    s = mujoco.MjSpec.from_file(str(path))
    s.compiler.fusestatic = False       # a URDF's trunk would otherwise be glued to the world
    s.compiler.discardvisual = False
    probe = s.compile()
    home = {}
    key = next((k for k in s.keys if k.name in ("home", "stand", "standing")), None) or (list(s.keys) or [None])[0]
    if key is not None and len(key.qpos) == probe.nq:
        for j in range(probe.njnt):
            if probe.jnt_type[j] in (2, 3):
                home[probe.joint(j).name] = float(key.qpos[probe.jnt_qposadr[j]])
    tops = [b for b in s.worldbody.bodies]
    if not tops:
        raise Problem(f"{path}: no moving parts. A URDF whose links are all fixed cannot walk")
    root = max(tops, key=lambda b: probe.body_subtreemass[probe.body(b.name).id] if b.name else 0)
    if not any(j.type == mujoco.mjtJoint.mjJNT_FREE for j in root.joints):
        root.add_freejoint(name="free")
    for g in [*s.worldbody.geoms, *s.lights]:            # our own floor and light
        s.delete(g)
    act = {}
    for a in list(s.actuators):
        i = probe.actuator(a.name).id if a.name else None
        if i is not None and probe.actuator_trntype[i] == mujoco.mjtTrn.mjTRN_JOINT:
            lim = 0.0
            if probe.actuator_forcelimited[i]:
                lim = abs(probe.actuator_forcerange[i]).max()
            elif probe.actuator_ctrllimited[i] and probe.actuator_biastype[i] == 0:
                lim = abs(probe.actuator_ctrlrange[i] * probe.actuator_gainprm[i, 0]).max()
            act[probe.actuator_trnid[i, 0]] = lim * abs(probe.actuator_gear[i, 0])
        s.delete(a)
    for sen in list(s.sensors):
        s.delete(sen)
    meta = {}
    for k in list(s.keys):
        s.delete(k)
    for j in range(probe.njnt):
        if probe.jnt_type[j] != mujoco.mjtJoint.mjJNT_HINGE:
            continue
        lim = act.get(j, 0)
        if probe.jnt_actfrclimited[j]:
            lim = abs(probe.jnt_actfrcrange[j]).max()
        if sv:
            meta[probe.joint(j).name] = dict(sv, keep_mass=True)
        elif lim:
            meta[probe.joint(j).name] = dict(name="from model", torque=float(lim), speed=None, mass=0, keep_mass=True)
    if not meta:
        raise Problem(f"{path}: no torque limits in the file. Say which servo it uses, e.g. --servo STS3215")
    return s, meta, home


class Robot:
    """A compiled robot, its standing pose, and what is known about its joints."""

    def __init__(self, source, terrain="flat", servo_name=None):
        self.source, self.terrain, self.max_load = source, terrain, HOT
        home = {}
        if isinstance(source, dict):
            r = json.loads(json.dumps(source))
            if servo_name:
                r["servo"] = servo_name
                for l in r["limbs"]:
                    l.pop("servo", None)
                    for k in l.get("links", []):
                        k.pop("servo", None)
            self.name = r.get("name", "robot")
            self.spec, self.servos, _ = build_spec(r)
        else:
            self.name = Path(source).stem
            self.spec, self.servos, home = import_spec(source, servo(servo_name) if servo_name else None)
        # degrees of free play in every servo: hobby gears have some; a robot that comes with its own motors, little
        self.play = 0.5 if any(v["name"] == "from model" for v in self.servos.values()) else 2.0
        self._finish(home)

    def _finish(self, home):
        s = self.spec
        s.option.timestep = .005
        s.option.integrator = mujoco.mjtIntegrator.mjINT_IMPLICITFAST
        s.option.iterations, s.option.ls_iterations = 10, 10
        s.option.cone = mujoco.mjtCone.mjCONE_PYRAMIDAL
        s.visual.global_.offwidth, s.visual.global_.offheight = 1920, 1080
        self.ground = add_terrain(s, self.terrain)
        dress(s)
        probe = s.compile()
        # bit 1: the ground. bit 2: the robot's own parts, except those that overlap as drawn.
        for g in s.geoms:
            if g.name.startswith("ground"):
                g.contype, g.conaffinity, g.friction = 0, 1, [1, .01, .001]
            elif g.contype or g.conaffinity:
                g.contype, g.conaffinity = 3, 2
                g.friction, g.condim, g.priority = [1, .01, .001], 3, 0
        for j in s.joints:
            sv = self.servos.get(j.name)
            if not sv:
                continue
            i = probe.joint(j.name).id
            if sv["speed"] is None:            # unknown top speed: 20 rad/s suits direct-drive legs
                sv["speed"] = 20.0
            arm = max(sv["torque"] * .04 / sv["speed"], probe.dof_armature[probe.jnt_dofadr[i]])
            j.armature, j.frictionloss = arm, 0.02 * sv["torque"]
            j.damping = [sv["torque"] / sv["speed"], 0, 0]   # back-EMF: torque falls to 0 at no-load speed
            if not j.limited == 1 and not probe.jnt_limited[i]:
                j.limited, j.range = 1, np.array([-1.5, 1.5]) * (180 / math.pi if s.compiler.degree else 1)
            kp = sv["torque"] / math.radians(8)              # full torque at 8 degrees of error
            a = s.add_actuator(name=j.name, target=j.name, trntype=mujoco.mjtTrn.mjTRN_JOINT)
            a.gaintype, a.biastype = mujoco.mjtGain.mjGAIN_FIXED, mujoco.mjtBias.mjBIAS_AFFINE
            a.gainprm[0], a.biasprm[1] = kp, -kp
            a.forcelimited, a.forcerange = 1, [-sv["torque"], sv["torque"]]
        self._exclude_overlaps(s, home)
        m = self.model = s.compile()
        self.nu = m.nu
        if m.nu == 0:
            raise Problem("no driven joints")
        self.joint = m.actuator_trnid[:, 0].copy()
        self.qadr, self.dadr = m.jnt_qposadr[self.joint], m.jnt_dofadr[self.joint]
        self.range = m.jnt_range[self.joint].copy()
        self.names = [m.joint(j).name for j in self.joint]
        self.stall = m.actuator_forcerange[:, 1].copy()
        self.speed = np.array([self.servos[n]["speed"] for n in self.names])
        free = [j for j in range(m.njnt) if m.jnt_type[j] == 0][0]
        self.fq, self.fv = m.jnt_qposadr[free], m.jnt_dofadr[free]
        self.root = m.jnt_bodyid[free]
        d = mujoco.MjData(m)
        q = m.qpos0.copy()
        for n, v in home.items():
            q[m.jnt_qposadr[m.joint(n).id]] = v
        q[self.fq:self.fq + 2] = 0
        q[self.fq + 2] = 5
        d.qpos[:] = q
        mujoco.mj_forward(m, d)
        self.solid = [g for g in range(m.ngeom) if m.geom_contype[g] and not m.geom(g).name.startswith("ground")]
        if not self.solid:
            raise Problem("nothing on the robot can touch the floor")
        low = min(lowest(m, d, g) for g in self.solid)
        q[self.fq + 2] = 5 - low + .001
        self.home, self.bent = q, False
        d.qpos[:] = q
        mujoco.mj_forward(m, d)
        self._feet(m, d)
        self._bend(m, d)
        q = self.home
        d.qpos[:] = q
        mujoco.mj_forward(m, d)
        self.height = float(d.xpos[self.root, 2])
        self.com0 = d.subtree_com[self.root].copy()
        lo = np.min([d.geom_xpos[g] for g in self.solid], 0)
        hi = np.max([d.geom_xpos[g] + m.geom_rbound[g] for g in self.solid], 0)
        self.size = float(max(np.ptp([d.geom_xpos[g][:2] for g in self.solid], 0).max(), hi[2] - lo[2] * 0, .05))
        self.mass = float(m.body_subtreemass[self.root])
        self.R0 = d.xmat[self.root].reshape(3, 3).copy()
        self._feet(m, d)
        self._mirror(m, d)
        self._sense()

    def _exclude_overlaps(self, s, home):
        m = s.compile()
        d = mujoco.MjData(m)
        for n, v in home.items():
            d.qpos[m.jnt_qposadr[m.joint(n).id]] = v
        for j in range(m.njnt):
            if m.jnt_type[j] == 0:
                d.qpos[m.jnt_qposadr[j] + 2] = 50
        mujoco.mj_forward(m, d)
        pairs = {tuple(sorted((int(m.geom_bodyid[a]), int(m.geom_bodyid[b])))) for a, b in d.contact.geom}
        self.overlaps = []
        for a, b in sorted(pairs):
            if a != b and a and b:
                s.add_exclude(bodyname1=m.body(a).name, bodyname2=m.body(b).name)
                self.overlaps.append((m.body(a).name, m.body(b).name))

    def _sense(self):
        """Per foot: position and whether it touches the ground. For the trunk: whether it drags."""
        s = self.spec
        m, d = self.model, mujoco.MjData(self.model)
        d.qpos[:] = self.home
        mujoco.mj_kinematics(m, d)
        for i, (b, p, _) in enumerate(self.feet):
            body = s.body(m.body(b).name)
            body.add_site(name=f"foot{i}", pos=d.xmat[b].reshape(3, 3).T @ (p - d.xpos[b]), size=[.001] * 3, group=4)
            s.add_sensor(name=f"foot{i}_pos", type=mujoco.mjtSensor.mjSENS_FRAMEPOS,
                         objtype=mujoco.mjtObj.mjOBJ_SITE, objname=f"foot{i}")
        for name, b in [(f"foot{i}_on", b) for i, (b, _, _) in enumerate(self.feet)] + [("trunk_on", self.root)]:
            s.add_sensor(name=name, type=mujoco.mjtSensor.mjSENS_CONTACT, objtype=mujoco.mjtObj.mjOBJ_BODY,
                         objname=m.body(b).name, reftype=mujoco.mjtObj.mjOBJ_BODY, refname="world", intprm=[1, 0, 1])
        self.model = s.compile()

    def _bend(self, m, d, depth=.07):
        """A straight leg cannot shorten, so it cannot step. If the legs stand straight, bend them a little:
        feet flat, straight below where they were, `depth` of body height closer."""
        if not self.feet or not all(self._straight(J, Jr) for J, Jr in zip(self.jac, self.jacr)):
            return
        mid = self.range.mean(1)
        best = self.home.copy()
        for (b, p, _), J0 in zip(self.feet, self.jac):
            use = np.abs(J0).max(0) > 1e-6
            q, found = self.home.copy(), None
            for trial in range(12):
                rng = np.random.default_rng(trial)
                q[:] = self.home
                w = self.axis_world @ np.array([0, 1, 0])
                nudge = .25 * np.sign(mid) * (np.abs(w) > .7) if trial == 0 else rng.uniform(-.6, .6, self.nu) * (np.abs(w) > .7)
                q[self.qadr] = np.clip(q[self.qadr] + nudge * use, *self.range.T)
                d.qpos[:] = self.home
                mujoco.mj_forward(m, d)
                R0, local = d.xmat[b].reshape(3, 3).copy(), d.xmat[b].reshape(3, 3).T @ (p - d.xpos[b])
                goal = p + [0, 0, depth * self.home[self.fq + 2]]
                for _ in range(80):
                    d.qpos[:] = q
                    mujoco.mj_kinematics(m, d)
                    mujoco.mj_comPos(m, d)
                    R = d.xmat[b].reshape(3, 3)
                    at = d.xpos[b] + R @ local
                    Jp, Jr = np.zeros((3, m.nv)), np.zeros((3, m.nv))
                    mujoco.mj_jac(m, d, Jp, Jr, at, b)
                    J = np.vstack([Jp, .1 * Jr])[:, self.dadr] * use
                    E = R0 @ R.T
                    rot = .5 * np.array([E[2, 1] - E[1, 2], E[0, 2] - E[2, 0], E[1, 0] - E[0, 1]])
                    e = np.concatenate([goal - at, .1 * rot])
                    if np.linalg.norm(e) < 1e-4:
                        break
                    q[self.qadr] = np.clip(q[self.qadr] + J.T @ np.linalg.solve(J @ J.T + 1e-5 * np.eye(6), e), *self.range.T)
                err, cost = np.linalg.norm(e), np.abs(q[self.qadr] - self.home[self.qadr]).max()
                # knees may bend either way; prefer the way the joint limits suggest
                cost -= .2 * (np.sign(mid) @ ((q - self.home)[self.qadr] * use) > 0)
                if err < .01 * self.home[self.fq + 2] and (found is None or cost < found[0]):
                    found = (cost, q[self.qadr].copy())
                    if trial == 0:
                        break
            if found is None:
                return
            best[self.qadr] = np.where(use, found[1], best[self.qadr])
        d.qpos[:] = best
        mujoco.mj_forward(m, d)
        best[self.fq + 2] += .001 - min(lowest(m, d, g) for g in self.solid)
        self.home, self.bent = best, True

    def _straight(self, J, Jr):
        """Can this foot be pulled up without swinging it forward or tilting it? If not, the leg is straight."""
        pitch = np.abs(self.axis_world[:, 1]) * (np.abs(J).max(0) > 1e-6) > .7
        hold = [J[0], Jr[1] * self.home[self.fq + 2]] if pitch.sum() >= 3 else [J[0]]
        A = np.array(hold)[:, pitch]
        if pitch.sum() < 2:
            return False
        up = J[2, pitch]
        up = up - np.linalg.lstsq(A.T, up, rcond=1e-3)[0] @ A
        return np.linalg.norm(up) < .12 * self.home[self.fq + 2]

    def _feet(self, m, d):
        """A foot is an end of the tree whose lowest point stands on the floor (within 15% of height)."""
        self.feet = []
        for b in range(1, m.nbody):
            if b == self.root or m.body_rootid[b] != m.body_rootid[self.root]:
                continue
            below = [c for c in range(1, m.nbody) if c != b and self._under(m, c, b)]
            gs = [g for g in self.solid if m.geom_bodyid[g] == b or m.geom_bodyid[g] in below]
            if any(m.body_jntnum[c] for c in below) or not gs or not m.body_jntnum[b]:
                continue
            g = min(gs, key=lambda g: lowest(m, d, g))
            z = lowest(m, d, g)
            if z < .15 * self.home[self.fq + 2] + .004:
                p = d.geom_xpos[g].copy()
                p[2] = z
                self.feet.append((b, p, [x for x in gs]))
        self.jac, self.jacr = [], []
        for b, p, _ in self.feet:
            J = np.zeros((3, m.nv))
            self.axis_world = d.xaxis[self.joint].copy()
            Jr = np.zeros((3, m.nv))
            mujoco.mj_jac(m, d, J, Jr, p, b)
            self.jac.append(J[:, self.dadr])
            self.jacr.append(Jr[:, self.dadr])

    @staticmethod
    def _under(m, c, b):
        while c > 0:
            c = m.body_parentid[c]
            if c == b:
                return True
        return False

    def _mirror(self, m, d):
        """Find each joint's left-right twin about the vertical plane through the travel direction."""
        n = self.nu
        P, A = d.xanchor[self.joint], d.xaxis[self.joint]
        depth = [self._depth(m, m.jnt_bodyid[j]) for j in self.joint]
        # orientation frames can differ, so also compare where the limb goes
        T = np.array([d.subtree_com[m.jnt_bodyid[j]] for j in self.joint])
        c = self.com0[1] * 0 + d.xpos[self.root, 1]
        f = np.array([1, -1, 1.0])
        tol = .03 * self.size + .002
        self.twin, self.twin_sign = np.full(n, -1), np.ones(n)
        for i in range(n):
            pi, ti = (P[i] - [0, c, 0]) * f, (T[i] - [0, c, 0]) * f
            ai = A[i] * [-1, 1, -1]
            best = None
            for k in range(n):
                if depth[k] != depth[i]:
                    continue
                e = np.linalg.norm(P[k] - [0, c, 0] - pi) + np.linalg.norm(T[k] - [0, c, 0] - ti)
                s = A[k] @ ai
                if e < 2 * tol and abs(s) > .95 and (best is None or e < best[0]):
                    best = (e, k, np.sign(s))
            if best:
                self.twin[i], self.twin_sign[i] = best[1], best[2]
        for i in range(n):
            if self.twin[i] >= 0 and self.twin[self.twin[i]] != i:
                self.twin[i] = -1
        legs = np.abs(np.array(self.jac)).max((0, 1)) > 1e-6 if self.jac else np.ones(n, bool)
        # a stray neck or gripper joint may have no twin; a leg joint may not
        self.symmetric = bool(np.all(self.twin[legs] >= 0) and np.mean(self.twin >= 0) >= .75)

    @staticmethod
    def _depth(m, b):
        k = 0
        while b > 0:
            b, k = m.body_parentid[b], k + 1
        return k

    def start_state(self, q=None):
        d = mujoco.MjData(self.model)
        d.qpos[:] = self.home if q is None else q
        out = np.zeros(mujoco.mj_stateSize(self.model, FULL))
        mujoco.mj_getState(self.model, d, out, FULL)
        return out


def lowest(m, d, g):
    """Lowest world z of a geom."""
    R, p, s, t = d.geom_xmat[g].reshape(3, 3), d.geom_xpos[g], m.geom_size[g], m.geom_type[g]
    r = np.abs(R[2])
    if t == G.mjGEOM_SPHERE:
        return p[2] - s[0]
    if t == G.mjGEOM_CAPSULE:
        return p[2] - s[0] - r[2] * s[1]
    if t == G.mjGEOM_CYLINDER:
        return p[2] - r[2] * s[1] - s[0] * math.sqrt(max(0, 1 - r[2] ** 2))
    if t == G.mjGEOM_ELLIPSOID:
        return p[2] - np.linalg.norm(R[2] * s)
    if t == G.mjGEOM_MESH:
        i = m.geom_dataid[g]
        v = m.mesh_vert[m.mesh_vertadr[i]:m.mesh_vertadr[i] + m.mesh_vertnum[i]]
        return p[2] + (v @ R[2]).min()
    return p[2] - r @ s


# ------------------------------------------------------------------ ground

def add_terrain(spec, terrain):
    """flat | slope:DEG | stairs:HEIGHT_M | rough:HEIGHT_M. Returns height(x, y)."""
    kind, _, arg = str(terrain).partition(":")
    w = spec.worldbody
    base = [.93, .94, .95, 1]
    try:
        val = float(arg) if arg else None
    except ValueError:
        raise Problem(f"terrain {terrain!r}: {arg!r} is not a number")
    w.add_geom(name="ground", type=G.mjGEOM_PLANE, size=[0, 0, 1], rgba=base)
    if kind == "flat":
        return lambda x, y: np.zeros_like(x)
    if kind == "slope":
        a = math.radians(val or 10)
        if not 0 < a < math.radians(40):
            raise Problem("slope must be between 0 and 40 degrees")
        x0, L = .35, 12.0
        w.add_geom(name="ground_slope", type=G.mjGEOM_BOX, size=[L, 4, .5], rgba=[.80, .84, .88, 1],
                   pos=[x0 + L * math.cos(a) + .5 * math.sin(a), 0, L * math.sin(a) - .5 * math.cos(a)],
                   quat=[math.cos(-a / 2), 0, math.sin(-a / 2), 0])
        return lambda x, y: np.maximum(0, (x - x0) * math.tan(a))
    if kind == "stairs":
        h, run, x0 = val or .02, .25, .35
        for i in range(24):
            w.add_geom(name=f"ground_step{i}", type=G.mjGEOM_BOX, size=[run / 2, 4, (i + 1) * h / 2],
                       pos=[x0 + run * (i + .5), 0, (i + 1) * h / 2],
                       rgba=[.72, .78, .84, 1] if i % 2 else [.82, .86, .90, 1])
        return lambda x, y: np.clip(np.ceil((x - x0) / run), 0, 24) * h
    if kind == "rough":
        h, c, nx, ny, x0 = val or .015, .12, 60, 17, .3
        H = np.random.default_rng(7).uniform(0, h, (nx, ny))
        for i in range(nx):
            for j in range(ny):
                v = H[i, j]
                w.add_geom(name=f"ground_r{i}_{j}", type=G.mjGEOM_BOX, size=[c / 2, c / 2, v / 2 + .01],
                           pos=[x0 + c * (i + .5), c * (j - ny // 2), v / 2 - .01],
                           rgba=[*(np.array([.70, .77, .84]) + .2 * v / h), 1])

        def height(x, y):
            i, j = np.floor((x - x0) / c).astype(int), np.round(y / c).astype(int) + ny // 2
            ok = (i >= 0) & (i < nx) & (j >= 0) & (j < ny)
            return np.where(ok, H[np.clip(i, 0, nx - 1), np.clip(j, 0, ny - 1)], 0)
        return height
    raise Problem(f"unknown terrain {terrain!r}: use flat, slope:10, stairs:0.02 or rough:0.015")


# ------------------------------------------------------------------ gait: a sine per joint + posture feedback

class Layout:
    """Maps the few numbers that are searched to every joint's offset, sine, cosine and feedback gains.
    mode 'alternate': the right side does what the left did half a step ago. 'together': both at once.
    'free': no symmetry."""

    def __init__(self, robot, mode, feedback):
        n, self.k = robot.nu, len(SIGNALS)
        self.n, self.mode, self.feedback = n, mode, feedback
        w = 5 + self.k
        rows = []
        amp = np.minimum((robot.range[:, 1] - robot.range[:, 0]) / 2, 1.0)
        off = np.minimum(np.minimum(robot.range[:, 1], 1), np.minimum(-robot.range[:, 0], 1)).clip(.1)
        half = -1 if mode == "alternate" else 1
        done = set()
        for i in range(n):
            if i in done:
                continue
            t, s = robot.twin[i], robot.twin_sign[i]
            tie = mode != "free" and robot.symmetric and t >= 0
            for c in range(w):
                if c >= 5 and not feedback :
                    continue
                v = np.zeros((n, w))
                size = off[i] * .5 if c == 0 else amp[i] * .5 if c < 3 else amp[i] * .3 if c < 5 else .5
                v[i, c] = size
                if tie:
                    f = s if c in (0, 3, 4) else s * half if c < 3 else s * ODD[c - 5]
                    if t == i:
                        if f < 0:
                            continue
                    else:
                        v[t, c] = f * size
                rows.append(v.ravel())
            done.add(i)
            if tie:
                done.add(t)
        self.M = np.array(rows)
        self.dim = len(rows) + 1               # last one is the frequency

    def expand(self, X, f_max):
        X = np.atleast_2d(X)
        W = (X[:, :-1] @ self.M).reshape(len(X), self.n, 5 + self.k)
        f = f_max * (.12 + .88 / (1 + np.exp(-X[:, -1])))
        return dict(off=W[:, :, 0], sin=W[:, :, 1], cos=W[:, :, 2], sin2=W[:, :, 3], cos2=W[:, :, 4], fb=W[:, :, 5:], freq=f)

    def encode(self, off, s, c, s2, c2, fb, freq, f_max):
        w = np.concatenate([np.stack([off, s, c, s2, c2], 1), fb], 1).ravel()
        x = np.linalg.lstsq(self.M.T, w, rcond=None)[0]
        r = np.clip((freq / f_max - .12) / .88, .02, .98)
        return np.append(x, math.log(r / (1 - r)))


class FootLayout:
    """The first, coarse search: a couple of dozen numbers about feet, not joints. How far they step, how high,
    how much the body sways, where they stand, and how they shift when the body tilts. Each leg's Jacobian turns
    a foot motion into joint angles, so any leg works without its own inverse kinematics."""

    def __init__(self, robot, mode, phases, feedback):
        n, self.k = robot.nu, len(SIGNALS)
        self.n, self.mode, self.feedback = n, mode, feedback
        w = 5 + self.k
        h = robot.height
        J = np.array(robot.jac)                             # feet x 3 x joints
        own = (np.abs(J).max(1) > 1e-6).sum(0) == 1         # joints that move exactly one foot
        P = np.array([p for _, p, _ in robot.feet]) - robot.home[robot.fq:robot.fq + 3]
        side = np.where(np.abs(P[:, 1]) < .02 * robot.size, 0, np.sign(P[:, 1]))
        front = P[:, 0] / max(np.abs(P[:, 0]).max(), 1e-6) if np.ptp(P[:, 0]) > .1 * h else np.zeros(len(P))
        inv = []
        for i in range(len(P)):
            Jr = J[i] * own
            lam = (.12 * max(np.linalg.norm(Jr, axis=0).max(), 1e-6)) ** 2
            inv.append(Jr.T @ np.linalg.inv(Jr @ Jr.T + lam * np.eye(3)))
        X, Y, Z = np.eye(3)
        one, rows, x0 = np.ones(len(P)), [], []

        def add(start, size, parts):
            """parts: (column, axis, weight per foot)"""
            v = np.zeros((n, w))
            for col, ax, wt in parts:
                for i in range(len(P)):
                    v[:, col] += inv[i] @ ax * wt[i] * size
            if np.abs(v).max() > 1e-9:
                rows.append(v.ravel())
                x0.append(start)

        c, s = np.cos(phases), np.sin(phases)
        # with a = wt + phase: x = -stride cos a, z = lift sin a, so the foot is up while it swings forward
        add(1.0, .24 * h, [(2, X, -c), (1, X, s)])
        add(1.0, .12 * h, [(1, Z, c), (2, Z, s)])
        add(0, .06 * h, [(2, Z, c), (1, Z, -s)])
        c2, s2 = np.cos(2 * phases), np.sin(2 * phases)
        add(0, .05 * h, [(3, Z, c2), (4, Z, s2)])
        add(0, .05 * h, [(4, Z, c2), (3, Z, -s2)])
        add(0, .06 * h, [(3, X, c2), (4, X, s2)])
        if mode == "alternate" and len(P) < 4:
            add(0, .12 * h, [(1, Y, one)])                  # sway: all feet left, then right, once per step cycle
            add(0, .12 * h, [(2, Y, one)])
        add(0, .10 * h, [(0, X, one)])
        add(0, .10 * h, [(0, Y, side)])
        add(0, .10 * h, [(0, Z, one)])
        if np.any(front):
            add(0, .08 * h, [(0, Z, front)])
            add(0, .12 * h, [(1, X, s * front), (2, X, -c * front)])
        if feedback:
            for r in (0, 3):                                # angle, then its rate
                add(0, .5 * h, [(5 + r, Y, one)])           # tipping sideways: put the feet there
                add(0, .5 * h, [(5 + r, Z, side)])
                add(0, .5 * h, [(6 + r, X, one)])
                if np.any(front):
                    add(0, .5 * h, [(6 + r, Z, front)])
                add(0, .3 * h, [(7 + r, X, side)])          # turning: longer push on one side
            for col, ax in ((5, X), (6, Y)):                # flat feet: ankles answer body tilt directly
                v = np.zeros((n, w))
                for i, (b, _, _) in enumerate(robot.feet):
                    m = robot.model
                    for j in range(n):
                        if own[j] and m.jnt_bodyid[robot.joint[j]] == b or own[j] and self._ankle(m, robot, j, b):
                            v[j, col] = .5 * robot.axis_world[j] @ ax
                if np.abs(v).max() > 1e-6 and len(P) < 4:
                    rows.append(v.ravel())
                    x0.append(0)
        spare = [j for j in range(n) if not own[j]]
        if spare:                                           # spine, neck, tail: their own sines
            full = Layout(robot, mode if robot.symmetric else "free", False)
            for v in full.M:
                hit = np.unravel_index(np.flatnonzero(v), (n, w))
                if set(hit[0]) <= set(spare) and set(hit[1]) <= {1, 2}:
                    rows.append(v)
                    x0.append(0)
        self.M, self.dim = np.array(rows), len(rows) + 1
        self.x0 = np.array(x0, float)

    @staticmethod
    def _ankle(m, robot, j, b):
        """A joint within 15% of body height of the foot's own joint: a two-axis ankle."""
        k = m.body_parentid[b]
        return m.jnt_bodyid[robot.joint[j]] == k and np.linalg.norm(m.body_pos[b]) < .15 * robot.height

    expand = Layout.expand


def lanes(v, tol):
    """Group positions that are closer than tol; returns the group number of each, in order."""
    o, g, k = np.argsort(v, kind="stable"), np.zeros(len(v), int), 0
    for a, b in zip(o[:-1], o[1:]):
        k += v[b] - v[a] > tol
        g[b] = k
    return g


def foot_mode(robot, P, ph):
    """Which left-right symmetry a phase pattern has."""
    if not robot.symmetric:
        return "free"
    d = []
    for i, p in enumerate(P):
        j = int(np.argmin(np.linalg.norm(P[:, :2] - p[:2] * [1, -1], axis=1)))
        d.append(np.cos(ph[i] - ph[j]))
    return "together" if min(d) > .99 else "alternate" if max(d) < -.99 else "free"


def seeds(robot, feedback, f_max):
    """Starting ideas, one island each: (label, layout, first guess)."""
    F, out = robot.feet, []
    lf = lambda f: math.log(np.clip((f / f_max - .12) / .88, .02, .98) / (1 - np.clip((f / f_max - .12) / .88, .02, .98)))
    if len(F) >= 2:
        P = np.array([p for _, p, _ in F]) - robot.home[robot.fq:robot.fq + 3]
        row, col = lanes(-P[:, 0], .08 * robot.size), lanes(-P[:, 1], .08 * robot.size)
        for c in set(col):                                  # row: how manieth in its own column, front first
            i = np.where(col == c)[0]
            row[i[np.argsort(-P[i, 0], kind="stable")]] = np.arange(len(i))
        nr = row.max() + 1
        pats = {"alternate": math.pi * ((row + col) % 2)}    # chessboard: trot, tripod, or left-right-left
        if nr > 1:
            pats["wave"] = math.pi * col - 2 * math.pi * row / nr * (.5 if nr == 2 else 1)
            pats["bound"] = math.pi * (row % 2)
        else:
            pats["hop"] = np.zeros(len(F))
        pats = {k: (foot_mode(robot, P, ph), ph) for k, ph in pats.items()}
        # slower patterns for small tall robots, faster for low ones: a leg swings like a pendulum
        f0 = np.clip(.5 / math.sqrt(robot.height), .7, .75 * f_max)
        for k, (mode, ph) in pats.items():
            for q in (.8, 1.4) if k == "alternate" else (1.0,):
                lay = FootLayout(robot, mode, ph, feedback)
                if len(lay.M):
                    out.append((f"{k} {q * f0:.1f} Hz", lay, np.append(lay.x0, lf(q * f0))))
        lay = FootLayout(robot, *pats["alternate"], feedback)
        if len(lay.M):
            x = lay.x0.copy()
            x[:1] *= .4
            out.append(("small steps", lay, np.append(x, lf(1.4 * f0))))
    if len(F) < 2:
        d = mujoco.MjData(robot.model)
        d.qpos[:] = robot.home
        mujoco.mj_forward(robot.model, d)
        x = d.xanchor[robot.joint][:, 0]
        x = x - x.min()
        L = max(np.ptp(x), .05)
        z = np.zeros(robot.nu)
        for k in (1.0, 1.6):
            a = 2 * math.pi * k * x / L
            for mode in ("together", "alternate"):
                lay = Layout(robot, mode if robot.symmetric else "free", feedback)
                if lay.dim > 1:
                    out.append((f"ripple x{k:g} {mode}", lay, lay.encode(z, .35 * np.cos(a), .35 * np.sin(a), z, z,
                                                                        np.zeros((robot.nu, len(SIGNALS))), 1.2, f_max)))
    return out


# ------------------------------------------------------------------ simulation, many robots at once

def quat_rpy(q, yaw0):
    w, x, y, z = q.T
    roll = np.arctan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))
    pitch = np.arcsin(np.clip(2 * (w * y - z * x), -1, 1))
    yaw = np.arctan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
    return roll, pitch, (yaw - yaw0 + np.pi) % (2 * np.pi) - np.pi


class Sim:
    """Runs gaits x worlds in parallel on the CPU."""

    def __init__(self, robot, threads=None):
        self.r = robot
        self.threads = threads or max(1, (os.cpu_count() or 4) - 1)
        self.pool = mjrollout.Rollout(nthread=self.threads)
        self.datas = [mujoco.MjData(robot.model) for _ in range(self.threads)]
        yaw = math.atan2(robot.R0[1, 0], robot.R0[0, 0])
        self.yaw0 = yaw
        # posture is measured in the travel frame: x is the way it goes, whatever the body faces
        self.c, self.s = math.cos(yaw), math.sin(yaw)

    def close(self):
        self.pool.close()

    def signals(self, qpos, qvel):
        r = self.r
        q = qpos[:, r.fq + 3:r.fq + 7]
        # express body orientation relative to its start heading, on the travel axes
        h = -self.yaw0 / 2
        zq = np.array([math.cos(h), 0, 0, math.sin(h)])
        w0, z0 = zq[0], zq[3]
        w, x, y, z = q.T
        qt = np.stack([w * w0 - z * z0, x * w0 + y * z0, y * w0 - x * z0, w * z0 + z * w0], 1)   # q * zq
        roll, pitch, yaw = quat_rpy(qt, 0.0)
        g = qvel[:, r.fv + 3:r.fv + 6]
        gx, gy = self.c * g[:, 0] - self.s * g[:, 1], self.s * g[:, 0] + self.c * g[:, 1]
        return np.stack([roll, pitch, yaw, gx, gy, g[:, 2]], 1)

    def run(self, G_, seconds, models=None, starts=None, latency=None, noise=0., push=None, rng=None, record=False):
        """G_: gaits (dict of arrays, length P). models: length P list or None. Returns metrics (and states)."""
        r, m = self.r, self.r.model
        P = len(G_["freq"])
        nsub = max(1, int(round(CTRL_DT / (models[0] if models else m).opt.timestep)))
        cur = np.tile(r.start_state(), (P, 1)) if starts is None else starts.copy()
        steps = int(round(seconds / CTRL_DT))
        nq, nv = m.nq, m.nv
        home, height = r.home[r.qadr], r.height
        lo, hi = r.range.T
        alive, t_alive = np.ones(P, bool), np.zeros(P)
        dist, side, turn = np.zeros(P), np.zeros(P), np.zeros(P)
        power, slip, drag = np.zeros(P), np.zeros(P), np.zeros(P)
        nf = len(r.feet)
        down = np.zeros((P, nf))
        tilt = np.zeros(P)
        kp = m.actuator_gainprm[:, 0]
        x0 = cur[:, 1 + r.fq].copy()
        y0 = cur[:, 1 + r.fq + 1].copy()
        hist, traj, tq_max, tq_sq = [], [], np.zeros((P, r.nu)), np.zeros((P, r.nu))
        lat = np.zeros(P, int) if latency is None else latency
        ctrl_log = []
        for k in range(steps):
            t = k * CTRL_DT
            qpos, qvel = cur[:, 1:1 + nq], cur[:, 1 + nq:1 + nq + nv]
            sg = self.signals(qpos, qvel)
            if noise:
                sg = sg + rng.normal(0, noise, sg.shape) * [1, 1, 1, 5, 5, 5]
            a = 2 * np.pi * G_["freq"] * t
            ramp = min(1, t / .4)
            u = home + ramp * (G_["off"] + G_["sin"] * np.sin(a)[:, None] + G_["cos"] * np.cos(a)[:, None]
                               + G_["sin2"] * np.sin(2 * a)[:, None] + G_["cos2"] * np.cos(2 * a)[:, None])
            u = u + np.einsum("pjs,ps->pj", G_["fb"], np.clip(sg * SIG_SCALE, -1, 1))
            u = np.clip(u, lo, hi)
            hist.append(u)
            if lat.any():
                u = np.stack([hist[max(0, k - lat[p])][p] for p in range(P)])
            if push is not None and k in push:
                cur[:, 1 + nq + r.fv:1 + nq + r.fv + 2] += push[k]
            st, sen = self.pool.rollout(models if models else m, self.datas, cur, np.repeat(u[:, None], nsub, 1))
            prev, cur = cur, st[:, -1].copy()
            bad = ~np.isfinite(cur).all(1)
            if bad.any():
                cur[bad] = prev[bad]
            q, v = st[:, :, 1:1 + nq], st[:, :, 1 + nq:1 + nq + nv]
            qj, vj = q[:, :, r.qadr], v[:, :, r.dadr]
            # what the shaft delivers (and what heats the motor): drive minus back-EMF
            tq = np.clip(np.clip(kp * (u[:, None] - qj), -r.stall, r.stall) - r.stall / r.speed * vj, -r.stall, r.stall)
            tq_max = np.where(alive[:, None], np.maximum(tq_max, np.abs(tq).max(1)), tq_max)
            tq_sq += (tq ** 2).mean(1) * alive[:, None]
            on = sen[:, :, 3 * nf:4 * nf] > 0
            fxy = sen[:, :, :3 * nf].reshape(P, nsub, nf, 3)[..., :2]
            if nsub > 1 and nf:
                vf = np.linalg.norm(np.diff(fxy, axis=1), axis=3).sum(1) / (CTRL_DT * (nsub - 1) / nsub)
                slip += (vf * on[:, 1:].mean(1)).mean(1) * alive
            down += on.mean(1) * alive[:, None]
            drag += (sen[:, :, 4 * nf] > 0).mean(1) * alive
            power += np.abs(tq * vj).sum(2).mean(1) * alive
            x, y, z = cur[:, 1 + r.fq], cur[:, 2 + r.fq], cur[:, 3 + r.fq]
            sg = self.signals(cur[:, 1:1 + nq], cur[:, 1 + nq:1 + nq + nv])
            up = np.cos(sg[:, 0]) * np.cos(sg[:, 1])
            hgt = z - r.ground(x, y)
            ok = alive & ~bad & (up > .5) & (hgt > .45 * height) & (hgt < 2.2 * height + .05)
            t_alive += ok * CTRL_DT
            dist = np.where(ok, x - x0, dist)
            side = np.where(ok, np.abs(y - y0), side)
            turn += np.abs(sg[:, 2]) * ok
            tilt += (1 - up) * ok
            alive = ok
            if record:
                traj.append(st.copy())
                ctrl_log.append(u.copy())
            elif not alive.any():
                break
        n = np.maximum(1, t_alive / CTRL_DT)
        out = dict(distance=dist, side=side, seconds=t_alive, fell=~alive, turn=turn / n, tilt=tilt / n,
                   power=power / n, slip=slip / n, drag=drag / n, down=down / n[:, None], torque_max=tq_max, torque_rms=np.sqrt(tq_sq / n[:, None]))
        if record:
            out["states"], out["ctrl"] = np.concatenate(traj, 1), np.stack(ctrl_log, 1)
        return out


def score(r, M, seconds, heat=1.0):
    """Meters per second in body lengths, minus falling, drifting, wobbling and waste."""
    L = max(r.height, .05)
    v = M["distance"] / seconds / L
    pace = PACE * M["distance"] / seconds / math.sqrt(9.81 * L)     # Froude: comparable for any size
    live = M["seconds"] / seconds
    going = np.clip(v / .5, 0, 1)           # staying up only counts on the way somewhere
    lazy = np.maximum(0, .2 - M["down"]).mean(1) + np.maximum(0, M["down"] - .9).mean(1) if M["down"].size else 0
    cot = M["power"] / (r.mass * 9.81 * np.maximum(M["distance"] / np.maximum(M["seconds"], .1), .05))
    return (pace * np.where(v > 0, live, 1) + live * (.2 + going) - .5 * M["side"] / seconds / L - .4 * M["turn"]
            - 1.0 * M["tilt"] - .5 * M["slip"] / L - 1.0 * M["drag"] - 3 * lazy - .02 * np.minimum(cot, 20)
            - heat * HEAT * np.maximum(0, M["torque_rms"] / r.stall - r.max_load).max(1)
            - heat * HEAT / 2 * np.maximum(0, M["torque_rms"] / r.stall - r.max_load).mean(1))


def flat_score(robot, M, *how):
    P, n = M["distance"].shape
    return score(robot, {k: v.reshape(P * n, *v.shape[2:]) for k, v in M.items()}, *how).reshape(P, n)


def worlds(robot, n, rng, hard=1.0):
    """Copies of the robot with different friction, mass, and motor strength."""
    out = []
    for i in range(n):
        m = robot.model.__copy__()
        m.geom_friction[:, 0] = rng.uniform(1 - .5 * hard, 1 + .2 * hard)
        k = rng.uniform(1 - .2 * hard, 1 + .2 * hard, m.nbody)
        m.body_mass[:] *= k
        m.body_inertia[:] *= k[:, None]
        s = rng.uniform(1 - .3 * hard, 1.0, m.nu)
        m.actuator_forcerange[:] *= s[:, None]
        m.actuator_gainprm[:, 0] *= s
        m.actuator_biasprm[:, 1] *= s
        out.append(m)
    return out


class Trial:
    """Tries gaits in several worlds at once: some with tight gears, some with loose ones."""

    def __init__(self, robot, threads):
        self.robot, self.loose = robot, with_play(robot, robot.play, fine=False) if robot.play else None
        self.sims = [Sim(robot, threads)] + ([Sim(self.loose, threads)] if self.loose else [])

    def close(self):
        for s in self.sims:
            s.close()

    def run(self, G_, seconds, n, rng, hard, as_drawn=True, tilt=0., **kw):
        """Every gait in `n` worlds. Metrics have shape (gaits, worlds, ...)."""
        P, k = len(G_["freq"]), n // 2 if self.loose else 0       # the last k worlds have loose gears
        parts = []
        for sim, m in zip(self.sims, (n - k, k)):
            if not m:
                continue
            r = sim.r
            W = [r.model] + worlds(r, m - 1, rng, hard) if as_drawn and sim is self.sims[0] else worlds(r, m, rng, hard)
            st = np.tile(r.start_state(), (P * m, 1))
            if tilt:
                st[:, 1 + r.qadr] += rng.normal(0, tilt, (P * m, r.nu))
            M = sim.run({a: np.repeat(b, m, 0) for a, b in G_.items()}, seconds, W * P, starts=st,
                        latency=np.tile(np.arange(m) % 3, P), rng=rng, **kw)
            parts.append({a: b.reshape(P, m, *b.shape[1:]) for a, b in M.items() if isinstance(b, np.ndarray)})
        return {a: np.concatenate([p[a] for p in parts], 1) for a in parts[0]}


class CMA:
    """Covariance matrix adaptation evolution strategy (Hansen's tutorial, active-free version)."""

    def __init__(self, x, sigma, pop, rng):
        n = len(x)
        self.x, self.sigma, self.n, self.pop, self.rng = x.copy(), sigma, n, pop, rng
        mu = pop // 2
        w = math.log(mu + .5) - np.log(np.arange(1, mu + 1))
        self.w, self.mu = w / w.sum(), mu
        me = self.me = 1 / (self.w ** 2).sum()
        self.cs, self.cc = (me + 2) / (n + me + 5), (4 + me / n) / (n + 4 + 2 * me / n)
        self.c1 = 2 / ((n + 1.3) ** 2 + me)
        self.cmu = min(1 - self.c1, 2 * (me - 2 + 1 / me) / ((n + 2) ** 2 + me))
        self.d = 1 + 2 * max(0, math.sqrt((me - 1) / (n + 1)) - 1) + self.cs
        self.C, self.ps, self.pc = np.eye(n), np.zeros(n), np.zeros(n)
        self.B, self.D, self.g = np.eye(n), np.ones(n), 0
        self.chi = math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n))
        self.best = (-np.inf, x.copy())

    def ask(self):
        z = self.rng.normal(size=(self.pop, self.n))
        self.Y = z * self.D @ self.B.T
        X = self.x + self.sigma * self.Y
        return X

    def tell(self, X, f):
        o = np.argsort(-f)
        if f[o[0]] > self.best[0]:
            self.best = (float(f[o[0]]), X[o[0]].copy())
        y = self.Y[o[:self.mu]]
        yw = self.w @ y
        self.x = self.x + self.sigma * yw
        self.g += 1
        Ci = self.B @ (yw @ self.B / self.D)
        self.ps = (1 - self.cs) * self.ps + math.sqrt(self.cs * (2 - self.cs) * self.me) * Ci
        h = np.linalg.norm(self.ps) / math.sqrt(1 - (1 - self.cs) ** (2 * self.g)) < (1.4 + 2 / (self.n + 1)) * self.chi
        self.pc = (1 - self.cc) * self.pc + h * math.sqrt(self.cc * (2 - self.cc) * self.me) * yw
        self.C = ((1 - self.c1 - self.cmu) * self.C + self.c1 * np.outer(self.pc, self.pc)
                  + self.cmu * (y.T * self.w) @ y)
        self.sigma *= math.exp(min(.6, self.cs / self.d * (np.linalg.norm(self.ps) / self.chi - 1)))
        if self.g % max(1, int(1 / (10 * self.n * (self.c1 + self.cmu)))) == 0:
            self.C = (self.C + self.C.T) / 2
            w, self.B = np.linalg.eigh(self.C)
            self.D = np.sqrt(np.clip(w, 1e-12, None))


def pick(gaits, i):
    return {k: v[i:i + 1] for k, v in gaits.items()}


def effort(robot):
    """How many walks to try. Two legs are harder than four."""
    return 24000 if len(robot.feet) < 4 else 10000


def train(robot, budget=None, feedback=True, seed=0, threads=None, start=None, log=print, f_max=3.0):
    """Search in three rounds: many ideas briefly, the best two longer, then the winner under disturbance."""
    budget = budget or effort(robot)
    rng = np.random.default_rng(seed)
    trial = Trial(robot, threads)
    t0 = time.time()
    isl = [dict(label=l, lay=lay, es=CMA(x, .35 if isinstance(lay, FootLayout) else .25, 16, rng))
           for l, lay, x in seeds(robot, feedback, f_max)]
    if not isl:
        raise Problem("no feet on the floor and no spine to ripple: nothing to walk with")
    if start is not None:
        lay = Layout(robot, start["mode"], feedback)
        x = lay.encode(*(np.array(start[k]) for k in ("off", "sin", "cos", "sin2", "cos2", "fb")), start["freq"], f_max)
        isl = [dict(label="previous gait", lay=lay, es=CMA(x, .12, 24, rng))] + isl[:4]
    hist, evals = [], 0

    def step(group, seconds, n_worlds, hard, heat):
        nonlocal evals
        Xs = [g["es"].ask() for g in group]
        ex = [g["lay"].expand(X, f_max) for g, X in zip(group, Xs)]
        pack = {k: np.concatenate([e[k] for e in ex]) for k in ex[0]}
        P, nw = len(pack["freq"]), n_worlds
        if nw == 1:
            f = score(robot, trial.sims[0].run(pack, seconds), seconds, heat)[:, None]
        else:
            f = flat_score(robot, trial.run(pack, seconds, nw, rng, hard, noise=.01), seconds, heat)
        f = .6 * f.mean(1) + .4 * f.min(1)
        reg = .002 * np.concatenate([(X[:, :-1] ** 2).sum(1) for X in Xs])
        f = f - reg
        evals += P * nw
        i = 0
        for g, X in zip(group, Xs):
            g["es"].tell(X, f[i:i + len(X)])
            g["f"] = .7 * g.get("f", f[i:i + len(X)].max()) + .3 * f[i:i + len(X)].max()
            i += len(X)
        hist.append((round(time.time() - t0, 2), float(max(g["f"] for g in group))))

    def until(share, *how):
        """Counted in walks, not seconds, so a slow computer takes longer but finds the same gait."""
        step(*how)
        while evals < share * budget:
            step(*how)

    long = 2.0 if len(robot.feet) < 4 else 1.0      # two legs often fall late: watch them for longer
    until(.25, isl, 3.0 * long, 1, 0, .3)
    isl.sort(key=lambda g: -g["f"])
    log(f"  {time.time() - t0:4.0f}s  tried {evals} walks; best ideas: "
        + ", ".join(f"{g['label']} ({g['f']:.2f})" for g in isl[:3]))
    top = isl[:3]
    for g in top:
        g.pop("f")
        g["es"].sigma = max(g["es"].sigma, .12)
    until(.5, top, 4.0 * long, 3, .7, 1.0)
    top.sort(key=lambda g: -g["f"])
    log(f"  {time.time() - t0:4.0f}s  {evals} walks; going on with '{top[0]['label']}' ({top[0]['f']:.2f})")
    top = top[:1]
    if isinstance(top[0]["lay"], FootLayout):   # from feet to single joints: same gait, more freedom
        g = top[0]
        e = g["lay"].expand(g["es"].x, f_max)
        lay = Layout(robot, g["lay"].mode, feedback)
        x = lay.encode(*(e[k][0] for k in ("off", "sin", "cos", "sin2", "cos2", "fb")), e["freq"][0], f_max)
        top = [dict(label=g["label"], lay=lay, es=CMA(x, .06, 20, rng), f=g["f"])]
    until(1.0, top, 4.0 * long, 5, 1.0, 1.0)
    g = top[0]
    # choose between the search mean and its best sample on worlds neither has seen
    cand = np.stack([g["es"].x, g["es"].best[1]])
    ex = g["lay"].expand(cand, f_max)
    f = flat_score(robot, trial.run(ex, 8.0, 24, rng, 1.0), 8.0)
    w = int(np.argmax(f.mean(1) + f.min(1)))
    final = float(f[w].mean())
    trial.close()
    gait = {k: v[0].tolist() for k, v in pick(ex, w).items()}
    gait.update(score=round(final, 3), mode=g["lay"].mode, idea=g["label"], evals=evals, seconds=round(time.time() - t0, 1), history=hist)
    log(f"  {time.time() - t0:4.0f}s  done, {evals} walks tried")
    return gait


def practise(robot, walks, feedback, seed=0, threads=None, start=None, once=False, log=print):
    """Learn and take the exam. A robot that does not walk gets two longer tries, one that walks with problems gets one more."""
    n, best = walks or effort(robot), None
    levels = ["DOES NOT WALK", "WALKS, WITH PROBLEMS", "WALKS"]
    for k in range(3):
        gait = train(robot, n, feedback, seed + 1000 * k, threads, start, log=log)
        res, states = evaluate(robot, gait, threads)
        rank = (levels.index(res["verdict"]), res["disturbed"]["walked"] // 10, res["speed"])
        if best is None or rank > best[0]:
            best = (rank, gait, res, states)
        level = best[0][0]
        if once or level == 2 or k == 2 or (level == 1 and k):
            break
        if level == 0:
            n *= 2
        log(f"  {res['verdict'].lower()}; trying once more with {n} walks")
    return best[1:]


def with_play(robot, degrees, fine=True):
    """The same robot with worn gears: between each motor and its link there is free travel that nothing drives."""
    r = copy.copy(robot)
    s = robot.spec.copy()
    for name in robot.names:
        j = s.joint(name)
        half = degrees / 2 * (1 if s.compiler.degree else math.pi / 180)
        s_ = j.parent.add_joint(name=name + "_play", type=mujoco.mjtJoint.mjJNT_HINGE, axis=j.axis, pos=j.pos, limited=1, range=[-half, half])
        s_.armature, s_.damping = j.armature * .02, [j.damping[0] * .01, 0, 0]
    if fine:
        s.option.timestep, s.option.iterations, s.option.ls_iterations = .001, 50, 30
    m = r.model = s.compile()
    r.joint = m.actuator_trnid[:, 0].copy()
    r.qadr, r.dadr = m.jnt_qposadr[r.joint], m.jnt_dofadr[r.joint]
    free = m.jnt_dofadr.tolist().index(robot.fv)
    r.fq, r.fv = m.jnt_qposadr[free], m.jnt_dofadr[free]
    q = m.qpos0.copy()
    for j in range(robot.model.njnt):
        k, a = robot.model.joint(j), m.joint(robot.model.joint(j).name).qposadr[0] if robot.model.joint(j).name else r.fq
        q[a:a + len(k.qpos0)] = robot.home[k.qposadr[0]:k.qposadr[0] + len(k.qpos0)]
    r.home = q
    return r


def as_batch(gait, n=1):
    return {k: np.repeat(np.array(gait[k], float)[None], n, 0) for k in ("off", "sin", "cos", "sin2", "cos2", "fb", "freq")}


# ------------------------------------------------------------------ what comes out

HERE = Path(__file__).resolve().parent


def fps_frames(robot, states, fps=30):
    """Every body's pose at `fps`, from full-physics states."""
    m, d = robot.model, mujoco.MjData(robot.model)
    dt = robot.model.opt.timestep
    n = int(len(states) * dt * fps)
    P, on = [], []
    for k in range(n):
        s = states[min(len(states) - 1, int(k / fps / dt))]
        d.qpos[:] = s[1:1 + m.nq]
        d.qvel[:] = 0
        mujoco.mj_forward(m, d)
        P.append(np.concatenate([d.xpos, d.xquat], 1))
        on.append([d.sensor(f"foot{i}_on").data[0] > 0 for i in range(len(robot.feet))])
    return np.array(P), np.array(on)


def hexcolor(c):
    return "#" + "".join(f"{int(round(255 * float(v))):02x}" for v in c[:3])


def scene_robot(robot, states, facts, meshes, lane=0.0):
    m = robot.model
    P, on = fps_frames(robot, states)
    scale = float(max(np.abs(P[:, :, :3]).max(), .5) / 32000)
    F = np.concatenate([P[:, :, :3] / scale, P[:, :, 3:] * 32000], 2).round().astype("<i2")
    geoms, best = [], (0, [.9, .45, .2])
    visual = any(m.geom_group[g] == 2 and m.geom_type[g] == 7 for g in range(m.ngeom))
    for g in range(m.ngeom):
        if m.geom(g).name.startswith("ground") or m.geom_rgba[g, 3] == 0 or m.geom_type[g] in (0, 1):
            continue
        if visual and m.geom_group[g] == 3:      # collision shapes hide behind the visual ones
            continue
        c = m.mat_rgba[m.geom_matid[g]] if m.geom_matid[g] >= 0 else m.geom_rgba[g]
        e = dict(b=int(m.geom_bodyid[g]), t=int(m.geom_type[g]), s=[round(float(v), 5) for v in m.geom_size[g]],
                 p=m.geom_pos[g].round(5).tolist(), q=m.geom_quat[g].round(5).tolist(),
                 c=[round(float(v), 3) for v in c[:3]])
        if e["t"] == 7:
            i = m.geom_dataid[g]
            v = m.mesh_vert[m.mesh_vertadr[i]:m.mesh_vertadr[i] + m.mesh_vertnum[i]]
            f = m.mesh_face[m.mesh_faceadr[i]:m.mesh_faceadr[i] + m.mesh_facenum[i]]
            k = float(max(np.abs(v).max(), 1e-6) / 32000)
            e["m"] = len(meshes)
            meshes.append(dict(s=k, v=base64.b64encode((v / k).round().astype("<i2").tobytes()).decode(),
                               f=base64.b64encode(f.astype("<i4").tobytes()).decode()))
        if m.geom_rbound[g] > best[0] and max(c[:3]) - min(c[:3]) > .15:
            best = (m.geom_rbound[g], c)
        geoms.append(e)
    return dict(name=robot.name, nb=m.nbody, root=int(robot.root), scale=scale, lane=lane, geoms=geoms,
                frames=base64.b64encode(F.tobytes()).decode(), facts=facts, color=hexcolor(best[1]),
                feet=[dict(name=foot_label(m.body(b).name),
                           on="".join("1" if v else "0" for v in on[:, i])) for i, (b, _, _) in enumerate(robot.feet)])


def foot_label(name):
    base, _, side = name.rpartition("_")
    return f"{base.rstrip('0123456789')} {side}" if side in ("L", "R") and base else name[:11]


def write_viewer(path, robots, title, about, size, meshes, ground=()):
    data = dict(title=title, about=about, robots=robots, fps=30, size=size, meshes=meshes, ground=list(ground))
    page = (HERE / "viewer.html").read_text()
    text = json.dumps(data, separators=(",", ":")).replace("</", "<\\/")
    Path(path).write_text(page.replace("/*DATA*/null", text))


def ground_geoms(m):
    return [dict(s=m.geom_size[g].tolist(), p=m.geom_pos[g].tolist(), q=m.geom_quat[g].tolist(),
                 c=[round(float(v), 3) for v in m.geom_rgba[g, :3]])
            for g in range(m.ngeom) if m.geom(g).name.startswith("ground") and m.geom_type[g] == G.mjGEOM_BOX]


def dress(spec):
    """Light, sky and floor for pictures; no effect on physics."""
    v = spec.visual
    v.headlight.ambient, v.headlight.diffuse, v.headlight.specular = [.42] * 3, [.28] * 3, [.05] * 3
    v.rgba.haze, v.quality.shadowsize, v.quality.offsamples = [.914, .929, .945, 1], 8192, 8
    v.map.fogstart, v.map.fogend = 3, 12
    sky = spec.add_texture(name="sky", type=mujoco.mjtTexture.mjTEXTURE_SKYBOX, builtin=mujoco.mjtBuiltin.mjBUILTIN_GRADIENT,
                           width=64, height=384)
    sky.rgb1, sky.rgb2 = [.80, .86, .92], [.93, .95, .96]
    tex = spec.add_texture(name="grid", type=mujoco.mjtTexture.mjTEXTURE_2D, builtin=mujoco.mjtBuiltin.mjBUILTIN_CHECKER,
                           width=300, height=300, mark=mujoco.mjtMark.mjMARK_EDGE)
    tex.rgb1, tex.rgb2, tex.markrgb = [.92, .935, .95], [.885, .905, .925], [.70, .74, .79]
    mat = spec.add_material(name="grid", texrepeat=[4, 4], texuniform=True, reflectance=.06)
    mat.textures[mujoco.mjtTextureRole.mjTEXROLE_RGB] = "grid"
    for g in spec.worldbody.geoms:
        if g.name == "ground":
            g.material = "grid"
    # MuJoCo's own lights only cast a good shadow near the subject, so this one follows the robot
    spec.worldbody.add_light(name="sun", pos=[-1, -1.6, 3], dir=[.33, .52, -1], diffuse=[.62, .60, .56],
                             specular=[.15] * 3, castshadow=True, type=mujoco.mjtLightType.mjLIGHT_DIRECTIONAL)


def write_video(robot, states, path, fps=30, size=(1280, 720), seconds=None):
    """mp4 when ffmpeg is there, GIF otherwise."""
    m, d = robot.model, mujoco.MjData(robot.model)
    dt = m.opt.timestep
    n = int(min(len(states) * dt, seconds or 1e9) * fps)
    ff = shutil.which("ffmpeg")
    if not ff:
        size, fps = (480, 270), 20
        n = int(min(len(states) * dt, 6) * fps)
    ren = mujoco.Renderer(m, size[1], size[0])
    cam = mujoco.MjvCamera()
    cam.distance, cam.elevation = 2.7 * robot.size, -14
    look = None
    pipe, frames = None, []
    if ff:
        path = Path(path).with_suffix(".mp4")
        pipe = subprocess.Popen([ff, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{size[0]}x{size[1]}",
                                 "-r", str(fps), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart",
                                 str(path)], stdin=subprocess.PIPE)
    sun = m.light("sun").id if any(m.light(i).name == "sun" for i in range(m.nlight)) else None
    for k in range(n):
        d.qpos[:] = states[min(len(states) - 1, int(k / fps / dt)), 1:1 + m.nq]
        if sun is not None:
            m.light_pos[sun, :2] = d.qpos[robot.fq:robot.fq + 2] + [-1, -1.6]
        mujoco.mj_forward(m, d)
        p = d.xpos[robot.root].copy()
        p[2] *= .8
        look = p if look is None else look + (p - look) * .12
        cam.lookat[:] = look
        cam.azimuth = 128 + 14 * math.sin(2 * math.pi * k / max(n, 1))
        ren.update_scene(d, cam)
        im = ren.render()
        if pipe:
            pipe.stdin.write(im.tobytes())
        else:
            from PIL import Image
            frames.append(Image.fromarray(im))
    if pipe:
        pipe.stdin.close()
        if pipe.wait():
            raise Problem("ffmpeg could not write the video")
    else:
        path = Path(path).with_suffix(".gif")
        frames[0].save(path, save_all=True, append_images=frames[1:], duration=1000 // fps, loop=0)
    ren.close()
    return path


def snapshot(robot, path, q=None):
    """The robot from four sides, so that whoever drew it can see it."""
    from PIL import Image, ImageDraw
    m, d = robot.model, mujoco.MjData(robot.model)
    d.qpos[:] = robot.home if q is None else q
    mujoco.mj_forward(m, d)
    ren = mujoco.Renderer(m, 420, 560)
    ims = []
    for name, az, el in (("three-quarter", 135, -20), ("side (it goes right)", 90, -5), ("front (comes at you)", 180, -5), ("top (it goes up)", 0, -89)):
        cam = mujoco.MjvCamera()
        cam.distance, cam.azimuth, cam.elevation = 2.5 * robot.size, az, el
        cam.lookat[:] = d.xpos[robot.root] * [1, 1, .6]
        ren.update_scene(d, cam)
        im = Image.fromarray(ren.render())
        ImageDraw.Draw(im).text((12, 10), name, fill=(30, 34, 42), font_size=20)
        ims.append(im)
    out = Image.new("RGB", (1120, 840))
    for i, im in enumerate(ims):
        out.paste(im, (560 * (i % 2), 420 * (i // 2)))
    out.save(path)
    ren.close()


# ------------------------------------------------------------------ is it any good

def evaluate(robot, gait, threads=None, seed=12345, worlds_n=100):
    """Everything here uses worlds and physics settings the search never saw."""
    rng = np.random.default_rng(seed)
    sim = Sim(robot, threads)
    out = {}
    M = sim.run(as_batch(gait), 10.0, record=True)
    states = M["states"][0]
    out["distance_10s"] = float(M["distance"][0])
    out["speed"] = out["distance_10s"] / 10
    out["fell"] = bool(M["fell"][0])
    out["drift"] = float(M["side"][0])
    out["foot_on_ground"] = M["down"][0].round(2).tolist()
    out["trunk_drags"] = float(M["drag"][0])
    out["slip"] = float(M["slip"][0])
    out["power_w"] = float(M["power"][0])
    load = M["torque_rms"][0] / robot.stall
    out["load"] = {n: round(float(v), 2) for n, v in zip(robot.names, load)}
    out["peak_torque"] = {n: round(float(v), 3) for n, v in zip(robot.names, M["torque_max"][0])}
    fine = robot.model.__copy__()
    fine.opt.timestep, fine.opt.iterations, fine.opt.ls_iterations = .001, 100, 50
    fine.opt.cone = mujoco.mjtCone.mjCONE_ELLIPTIC
    F = sim.run(as_batch(gait), 10.0, [fine])
    out["fine_physics"] = dict(distance=float(F["distance"][0]), fell=bool(F["fell"][0]))
    n, trial = worlds_n, Trial(robot, threads)
    H = {k: v[0] for k, v in trial.run(as_batch(gait), 10.0, n, rng, 1.0, False, .03, noise=.01).items()}
    walked = lambda M: ~M["fell"] & (M["distance"] > max(.3 * out["distance_10s"], .25 * robot.height))
    out["disturbed"] = dict(worlds=n, walked=int(walked(H).sum()), fell=int(H["fell"].sum()),
                            median_distance=float(np.median(H["distance"])), worst_distance=float(H["distance"].min()))
    out["play"] = {}
    for deg in (robot.play, 2 * robot.play):
        loose = Sim(with_play(robot, deg), threads)
        B = loose.run(as_batch(gait, 3), 10.0, latency=np.arange(3))
        loose.close()
        out["play"][f"{deg:g}"] = 0.0 if B["fell"].any() else float(np.median(B["distance"])) / 10
    # one shove from a random side, at increasing strength
    out["shove"] = 0.0
    for v in (.1, .2, .3, .4, .6, .8):
        k, a = 32, rng.uniform(0, 2 * np.pi, 32)
        S = sim.run(as_batch(gait, k), 6.0, push={125: v * np.stack([np.cos(a), np.sin(a)], 1)})
        if S["fell"].mean() > .1:
            break
        out["shove"] = v
    if np.any(gait["fb"]):
        g0 = dict(gait, fb=np.zeros_like(np.array(gait["fb"])).tolist())
        B = {k: v[0] for k, v in trial.run(as_batch(g0), 10.0, n, rng, 1.0, False, .03).items()}
        out["walked_without_sensor"] = int(walked(B).sum())
    trial.close()
    sim.close()
    out["mass"], out["height"], out["joints"] = robot.mass, robot.height, robot.nu
    out["seconds_to_learn"], out["walks_tried"] = gait.get("seconds"), gait.get("evals")
    out.update(judge(robot, out))
    return out, states


def judge(robot, r):
    """A verdict in words, and what to change."""
    bad, warn = [], []
    slow = r["distance_10s"] < .5 * max(robot.height, .05)
    hot = {n: v for n, v in r["load"].items() if v > .36}
    if r["fell"]:
        bad.append("It falls over even in the ideal world. Widen the stance, lower the body, enlarge the feet, or search longer (--walks 60000).")
    elif slow:
        bad.append("It stays up but barely moves. Give the legs more reach (joint ranges, longer links), stronger servos, or less weight; for a robot with fewer than 4 feet also try --imu.")
    if not bad and r["disturbed"]["walked"] < .9 * r["disturbed"]["worlds"]:
        warn.append(f"Fragile: it kept walking in only {r['disturbed']['walked']} of {r['disturbed']['worlds']} changed worlds. Lower the body, widen the stance, or search longer.")
    fp = r["fine_physics"]
    if not bad and (fp["fell"] or fp["distance"] < .6 * r["distance_10s"]):
        warn.append(f"Finer physics disagrees ({fp['distance']:.2f} m against {r['distance_10s']:.2f} m): this gait leans on simulator error. Run again with another --seed.")
    deg, loose = next(iter(r["play"].items()))
    if not bad and loose < .5 * r["speed"]:
        warn.append(f"Needs tight gears: with {deg} degrees of play in every servo it {'slows to %.2f m/s' % loose if loose else 'falls'}. Hobby servos have that much or more. Search longer, widen the stance, or shorten the legs.")
    if hot:
        n, v = max(hot.items(), key=lambda kv: kv[1])
        warn.append(f"{len(hot)} of {robot.nu} servos will overheat: {n} averages {v:.0%} of its stall torque (a third is about the most a servo can hold for long). Run `motors`, shorten the legs, or cut weight.")
    if r["trunk_drags"] > .05:
        warn.append("The trunk touches the ground while walking.")
    if r["slip"] > .35 * max(r["speed"], .02):
        warn.append(f"The feet slide ({r['slip']:.2f} m/s while touching). Real grip will change the speed.")
    verdict = "DOES NOT WALK" if bad else "WALKS, WITH PROBLEMS" if warn else "WALKS"
    return dict(verdict=verdict, problems=bad + warn)


# ------------------------------------------------------------------ exports

CONTROLLER = '''"""{name}: the gait found by itwalks, as plain numpy. Call act() 50 times a second.

    model = mujoco.MjModel.from_xml_path("robot.xml"); data = mujoco.MjData(model)
    mujoco.mj_resetDataKeyframe(model, data, 0)
    c = Controller(model); data.ctrl[:] = c.act(model, data)
"""
import numpy as np

FREQ = {freq!r}      # steps per second
HOME = np.array({home})
OFFSET = np.array({off})
SIN = np.array({sin})
COS = np.array({cos})
SIN2 = np.array({sin2})
COS2 = np.array({cos2})
FEEDBACK = np.array({fb})   # per joint: roll, pitch, heading, and their rates / 10
YAW0, QADR, VADR = {yaw!r}, {qadr}, {vadr}


class Controller:
    def __init__(self, model=None):
        self.k = 0

    def act(self, model, data):
        t = self.k * 0.02
        self.k += 1
        a = 2 * np.pi * FREQ * t
        u = HOME + min(1, t / 0.4) * (OFFSET + SIN * np.sin(a) + COS * np.cos(a)
                                      + SIN2 * np.sin(2 * a) + COS2 * np.cos(2 * a))
        if FEEDBACK.any():
            w, x, y, z = data.qpos[QADR + 3:QADR + 7]
            c, s = np.cos(YAW0 / 2), -np.sin(YAW0 / 2)
            w, x, y, z = w * c - z * s, x * c + y * s, y * c - x * s, w * s + z * c
            roll = np.arctan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))
            pitch = np.arcsin(np.clip(2 * (w * y - z * x), -1, 1))
            yaw = np.arctan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
            g = data.qvel[VADR + 3:VADR + 6]
            c, s = np.cos(YAW0), np.sin(YAW0)
            sig = np.array([roll, pitch, yaw, (c * g[0] - s * g[1]) / 10, (s * g[0] + c * g[1]) / 10, g[2] / 10])
            u = u + FEEDBACK @ np.clip(sig, -1, 1)
        return np.clip(u, *model.actuator_ctrlrange.T) if model.actuator_ctrllimited.all() else u
'''

SKETCH = '''// {name}: walking gait found by itwalks. {n} servos, {freq:.2f} steps per second.
{note}
//
// BEFORE THE FIRST RUN: hold the robot in the air. With all joints at 0 it must stand as in the drawing.
// If a joint is off, change TRIM (degrees). If it turns the wrong way, change its DIR to -1.
#include <Wire.h>
#include <{header}>

const int N = {n};
// joint:            {names}
const float HOME_[N]   = {{{home}}};
const float OFFSET_[N] = {{{off}}};
const float SIN_[N]    = {{{sin}}};
const float COS_[N]    = {{{cos}}};
const float SIN2_[N]   = {{{sin2}}};
const float COS2_[N]   = {{{cos2}}};
const float LOW_[N]    = {{{lo}}};
const float HIGH_[N]   = {{{hi}}};
int   DIR[N]  = {{{dirs}}};
float TRIM[N] = {{{trims}}};
const float FREQ = {freq:.4f};
{imu_const}
float angle(int i, float rad) {{ return DIR[i] * (rad + TRIM[i] * 0.0174533); }}
{driver}
float target(int i, float t, const float *sig) {{
  float a = 6.2831853 * fmod(FREQ * t, 1.0);
  float ramp = t < 0.4 ? t / 0.4 : 1;
  float u = HOME_[i] + ramp * (OFFSET_[i] + SIN_[i] * sin(a) + COS_[i] * cos(a)
                              + SIN2_[i] * sin(2 * a) + COS2_[i] * cos(2 * a));
{imu_use}  return constrain(u, LOW_[i], HIGH_[i]);
}}

unsigned long t0, next_;
void setup() {{
  Wire.begin();
  startServos();
  sendAll(HOME_);
{imu_setup}  delay(3000);                      // stand still, then walk
  t0 = next_ = millis();
}}

void loop() {{
  if ((long)(millis() - next_) < 0) return;
  next_ += 20;                      // 50 times a second
  float sig[6] = {{0, 0, 0, 0, 0, 0}};
{imu_loop}  float t = (millis() - t0) / 1000.0;
  float u[N];
  for (int i = 0; i < N; i++) u[i] = target(i, t, sig);
  sendAll(u);
}}
'''

DRIVERS = {
    "pwm": ("Adafruit_PWMServoDriver.h", '''// Boards: any Arduino or ESP32, plus {boards} PCA9685 servo driver{s}{imu}.
// Library: "Adafruit PWM Servo Driver Library". Servos need their own supply, not the Arduino's pin.
// Joint number i goes to channel i.''', '''
const float US_PER_RAD = 636.6;   // 500-2500 us over 180 degrees: check your servo
Adafruit_PWMServoDriver board[] = {{{init}}};
void startServos() {{ for (int b = 0; b < {boards}; b++) {{ board[b].begin(); board[b].setPWMFreq(50); }} }}
void sendAll(const float *rad) {{
  for (int i = 0; i < N; i++) board[i / 16].writeMicroseconds(i % 16, constrain(1500 + angle(i, rad[i]) * US_PER_RAD, 500, 2500));
}}'''),
    "feetech": ("SCServo.h", '''// These are serial-bus servos: a PCA9685 cannot drive them.
// Boards: a board with a free Serial1 (ESP32, Mega, Teensy), plus a Feetech bus servo adapter{imu}.
// Library: "SCServo" from Feetech. First give the servos the ids 1, 2, 3... one at a time, in the order of the joints below.''', '''
SMS_STS bus;
uint8_t ids[N], acc[N];
int16_t pos[N];
uint16_t vel[N];
void startServos() {{
  Serial1.begin(1000000);         // on an ESP32: Serial1.begin(1000000, SERIAL_8N1, RX_PIN, TX_PIN)
  bus.pSerial = &Serial1;
  for (int i = 0; i < N; i++) {{ ids[i] = i + 1; acc[i] = 0; vel[i] = 0; }}   // 0: as fast as it can
}}
void sendAll(const float *rad) {{
  for (int i = 0; i < N; i++) pos[i] = constrain(2048 + angle(i, rad[i]) * 651.9, 0, 4095);   // 4096 steps a turn
  bus.SyncWritePosEx(ids, N, pos, vel, acc);
}}'''),
    "dynamixel": ("Dynamixel2Arduino.h", '''// These are serial-bus servos: a PCA9685 cannot drive them.
// Board: OpenRB-150 (or an Arduino with a DYNAMIXEL Shield: set DIR_PIN to 2){imu}. Library: "Dynamixel2Arduino".
// First use DYNAMIXEL Wizard to give the servos the ids 1, 2, 3... in the order of the joints below, and 1000000 baud.''', '''
const int DIR_PIN = -1;
Dynamixel2Arduino bus(Serial1, DIR_PIN);
void startServos() {{
  bus.begin(1000000);
  bus.setPortProtocolVersion(2.0);
  for (int i = 1; i <= N; i++) {{ bus.torqueOff(i); bus.setOperatingMode(i, OP_POSITION); bus.torqueOn(i); }}
}}
void sendAll(const float *rad) {{
  for (int i = 0; i < N; i++) bus.setGoalPosition(i + 1, 180 + angle(i, rad[i]) * 57.2958, UNIT_DEGREE);
}}'''),
}

IMU_CODE = '''
// Posture feedback from an MPU6050, mounted flat: its x axis forward, y left, z up.
const float GAIN[N][6] = {{{gain}}};
const float TC = {c:.4f}, TS = {s:.4f};   // travel direction against the body's x axis
float roll_ = 0, pitch_ = 0, yaw_ = 0, bias[3] = {{0, 0, 0}};

void readImu(float *a, float *g) {{
  int16_t v[7];
  Wire.beginTransmission(0x68); Wire.write(0x3B); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 14);
  for (int i = 0; i < 7; i++) {{ int hi = Wire.read(); int lo = Wire.read(); v[i] = (int16_t)((hi << 8) | lo); }}
  for (int i = 0; i < 3; i++) {{ a[i] = v[i] / 16384.0; g[i] = v[i + 4] / 131.0 * 0.0174533 - bias[i]; }}
}}

void posture(float *sig, float dt) {{
  float a[3], g[3]; readImu(a, g);
  float ax = TC * a[0] - TS * a[1], ay = TS * a[0] + TC * a[1];
  float gx = TC * g[0] - TS * g[1], gy = TS * g[0] + TC * g[1];
  roll_  = 0.98 * (roll_  + gx * dt) + 0.02 * atan2(ay, a[2]);
  pitch_ = 0.98 * (pitch_ + gy * dt) + 0.02 * atan2(-ax, sqrt(ay * ay + a[2] * a[2]));
  yaw_ += g[2] * dt;
  float s[6] = {{roll_, pitch_, yaw_, gx / 10, gy / 10, g[2] / 10}};
  for (int i = 0; i < 6; i++) sig[i] = constrain(s[i], -1, 1);
}}
'''


def nums(a):
    return ", ".join(f"{float(v):.4f}" for v in a)


def sketch(robot, gait):
    n, fb = robot.nu, np.array(gait["fb"])
    imu = bool(fb.any())
    boards = (n + 15) // 16
    yaw = math.atan2(robot.R0[1, 0], robot.R0[0, 0])
    kinds = {s.get("bus", "pwm") for s in robot.servos.values()}
    header, note, driver = DRIVERS[kinds.pop() if len(kinds) == 1 else "pwm"]
    fill = dict(boards=boards, s="s" * (boards > 1), imu=", and an MPU6050 motion sensor" if imu else "",
                init=", ".join(f"Adafruit_PWMServoDriver(0x{0x40 + b:02x})" for b in range(boards)))
    note = note.format(**fill) + ("\n// WARNING: this robot mixes PWM and serial-bus servos. Only the PWM ones can work with this sketch." if kinds else "")
    return SKETCH.format(
        name=robot.name, n=n, freq=gait["freq"], header=header, note=note, driver=driver.format(**fill), names=", ".join(robot.names),
        home=nums(robot.home[robot.qadr]), off=nums(gait["off"]), sin=nums(gait["sin"]), cos=nums(gait["cos"]),
        sin2=nums(gait["sin2"]), cos2=nums(gait["cos2"]), lo=nums(robot.range[:, 0]), hi=nums(robot.range[:, 1]), dirs=", ".join(["1"] * n), trims=", ".join(["0"] * n),
        imu_const=IMU_CODE.format(gain=", ".join("{" + nums(r) + "}" for r in fb), c=math.cos(yaw), s=math.sin(yaw)) if imu else "",
        imu_use="  for (int k = 0; k < 6; k++) u += GAIN[i][k] * sig[k];\n" if imu else "",
        imu_setup=("  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission();\n"
                   "  delay(500);\n  { float a[3], g[3], s[3] = {0, 0, 0};\n"
                   "    for (int k = 0; k < 200; k++) { readImu(a, g); for (int i = 0; i < 3; i++) s[i] += g[i] / 200; delay(3); }\n"
                   "    for (int i = 0; i < 3; i++) bias[i] = s[i]; }\n") if imu else "",
        imu_loop="  posture(sig, 0.02);\n" if imu else "")


def controller(robot, gait):
    r = lambda a: json.dumps(np.round(np.array(a, float), 5).tolist())
    return CONTROLLER.format(name=robot.name, freq=round(gait["freq"], 5), home=r(robot.home[robot.qadr]), off=r(gait["off"]),
                             sin=r(gait["sin"]), cos=r(gait["cos"]), sin2=r(gait["sin2"]), cos2=r(gait["cos2"]), fb=r(gait["fb"]), qadr=int(robot.fq), vadr=int(robot.fv),
                             yaw=round(math.atan2(robot.R0[1, 0], robot.R0[0, 0]), 5))


def export_xml(robot, path):
    s = robot.spec
    if not list(s.keys):
        for a in s.actuators:
            lo, hi = robot.range[robot.names.index(a.target)]
            a.ctrllimited, a.ctrlrange = 1, [lo, hi]
        s.add_key(name="home", qpos=robot.home, ctrl=robot.home[robot.qadr])
        s.compile()
    if s.meshes:
        base = Path(robot.source).resolve().parent if not isinstance(robot.source, dict) else Path(".")
        d = Path(s.meshdir or ".")
        s.meshdir = str(d if d.is_absolute() else base / d)
    head, rest = s.to_xml().split("\n", 1)
    Path(path).write_text(head + """
  <!-- Written by itwalks. How a servo is modelled: actuator forcerange = stall torque; joint damping = stall torque / no-load speed,
       so the torque that reaches the leg falls with speed and is zero at the no-load speed. -->
""" + rest)


REPORT = '''# {name}: {verdict}

{lead}

| | |
|---|---|
| Speed | {speed:.2f} m/s ({distance_10s:.2f} m in 10 s) |
| Weight, joints | {mass:.2f} kg, {joints} servos ({servos}) |
| Learned in | {seconds_to_learn:.0f} s, {walks_tried} walks tried |
| Changed worlds | kept walking in {dw} of {dn} (friction 0.5-1.2, part masses ±20%, motor strength 70-100%, 0-40 ms delay, noise, loose gears in half of them) |
| Finer physics | {fine:.2f} m in 10 s{finefell} |
| Loose gears | {play} |
| Shove it survives | {shove:.1f} m/s sideways or lengthwise kick |
| Hottest servo | {hotn}, average {hotv:.0%} of stall torque |
| Sensor | {sensor} |

{problems}
## Files

- `robot.html`: the walk in 3D, one file, opens in any browser
- `{video}`: the walk as a video
- `arduino/{name}/{name}.ino`: the gait for real servos
- `robot.xml` and `controller.py`: the same in MuJoCo and numpy
- `gait.json`, `result.json`: all the numbers

This is a simulation. It has no gear backlash, no bending parts and no cable drag, and servo clones are often weaker than
their datasheet. A robot that fails here will very likely fail on the bench; one that walks here has earned a prototype, not a guarantee.
'''


def load_robot(ref, terrain="flat", servo_name=None):
    p = Path(ref)
    if not p.is_file():                 # a folder called `dog` must not hide the built-in dog
        built = HERE.parent / "robots" / f"{ref}.json"
        if not built.exists():
            names = sorted(q.stem for q in (HERE.parent / "robots").glob("*.json"))
            raise Problem(f"no file {ref!r}. Built-in robots: {', '.join(names)}")
        p = built
    if p.suffix == ".json":
        try:
            src = json.loads(p.read_text())
        except json.JSONDecodeError as e:
            raise Problem(f"{p}: not valid JSON: {e}")
        try:
            return Robot(src, terrain, servo_name)
        except (ValueError, KeyError, TypeError) as e:
            raise Problem(f"{p}: {e}")
    if p.suffix in (".xml", ".urdf", ".mjcf"):
        try:
            return Robot(str(p), terrain, servo_name)
        except ValueError as e:
            raise Problem(f"{p}: MuJoCo cannot read it: {e}")
    raise Problem(f"{p}: need a robot .json, a MuJoCo .xml or a .urdf")


def servo_list(robot):
    c = {}
    for n in robot.names:
        c[robot.servos[n]["name"]] = c.get(robot.servos[n]["name"], 0) + 1
    return ", ".join(f"{v}x {k}" for k, v in c.items())


def cmd_walk(a):
    r = load_robot(a.robot, a.terrain, a.servo)
    out = Path(a.out or f"{r.name}-walk")
    out.mkdir(parents=True, exist_ok=True)
    imu = a.imu or (len(r.feet) < 4 and not a.no_imu)
    print(f"{r.name}: {r.nu} servos, {r.mass:.2f} kg, {len(r.feet)} feet, terrain {a.terrain}, "
          f"{'with' if imu else 'without'} a motion sensor. Learning...", flush=True)
    r.max_load = a.max_load
    start = json.loads(Path(a.start).read_text()) if a.start else None
    gait, res, states = practise(r, a.walks, imu, a.seed, a.threads, start, a.once, lambda s: print(s, flush=True))
    res.update(robot=r.name, terrain=a.terrain, servos=servo_list(r), imu=imu)
    (out / "gait.json").write_text(json.dumps(gait))
    np.savez_compressed(out / "states.npz", states=states[::4].astype("f4"), source=json.dumps(
        r.source if isinstance(r.source, dict) else str(Path(r.source).resolve())), terrain=a.terrain, servo=a.servo or "")
    hot = max(res["load"].items(), key=lambda kv: kv[1])
    facts = [["Speed", f"{res['speed']:.2f} m/s"], ["Weight", f"{r.mass:.2f} kg"], ["Servos", res["servos"]],
             ["Hottest servo", f"{hot[1]:.0%} load"], ["Changed worlds", f"{res['disturbed']['walked']}/{res['disturbed']['worlds']}"],
             ["Learned in", f"{gait['seconds']:.0f} s"]]
    meshes = []
    about = r.source.get("about", "") if isinstance(r.source, dict) else ""
    write_viewer(out / "robot.html", [scene_robot(r, states, facts, meshes)], r.name, about, r.size, meshes, ground_geoms(r.model))
    video = None
    if not a.no_video:
        try:
            video = write_video(r, states, out / "walk").name
        except Exception as e:                       # no graphics on this machine: everything else still counts
            print(f"  no video: {e}", file=sys.stderr)
    ino = out / "arduino" / r.name
    ino.mkdir(parents=True, exist_ok=True)
    (ino / f"{r.name}.ino").write_text(sketch(r, gait))
    (out / "controller.py").write_text(controller(r, gait))
    export_xml(r, out / "robot.xml")
    (out / "result.json").write_text(json.dumps(res, indent=1))
    lead = {"WALKS": "It walks in simulation, stays up when the world changes, and no servo is overloaded.",
            "WALKS, WITH PROBLEMS": "It walks in simulation, but fix what is listed below before you build it.",
            "DOES NOT WALK": "Do not build this one yet."}[res["verdict"]]
    probs = "## What to fix\n\n" + "\n".join(f"- {p}" for p in res["problems"]) + "\n" if res["problems"] else ""
    sens = "none needed" if not imu else f"MPU6050 or similar; without it {res.get('walked_without_sensor', 0)} of {res['disturbed']['worlds']} worlds"
    (out / "report.md").write_text(REPORT.format(
        **{k: v for k, v in res.items() if k not in ("problems", "disturbed", "play")}, name=r.name, lead=lead, problems=probs,
        play="; ".join(f"{v:.2f} m/s with {k} degrees of play in every servo" if v else f"falls with {k} degrees" for k, v in res["play"].items()),
        dw=res["disturbed"]["walked"], dn=res["disturbed"]["worlds"], fine=res["fine_physics"]["distance"],
        finefell=", but it falls" if res["fine_physics"]["fell"] else "", hotn=hot[0], hotv=hot[1], sensor=sens, video=video or "(no video)"))
    print(f"\n{res['verdict']}: {res['speed']:.2f} m/s, {res['disturbed']['walked']}/{res['disturbed']['worlds']} changed worlds, "
          f"hottest servo {hot[0]} at {hot[1]:.0%} of stall torque")
    for p in res["problems"]:
        print(" -", p)
    print(f"See {out}/robot.html, {out}/report.md")
    return 0 if res["verdict"] != "DOES NOT WALK" else 1


def cmd_check(a):
    r = load_robot(a.robot, a.terrain, a.servo)
    png = Path(a.out or f"{r.name}-check.png")
    snapshot(r, png)
    sim = Sim(r, a.threads)
    z = np.zeros((1, r.nu))
    M = sim.run(dict(off=z, sin=z, cos=z, sin2=z, cos2=z, fb=np.zeros((1, r.nu, 6)), freq=np.ones(1)), 2.0)
    sim.close()
    load = M["torque_rms"][0] / r.stall
    print(f"{r.name}: {r.nu} joints ({servo_list(r)}), {r.mass:.2f} kg, body {r.height * 100:.0f} cm above ground, "
          f"{len(r.feet)} feet, left-right symmetric: {'yes' if r.symmetric else 'no'}")
    print(f"servos are {sum(r.servos[n]['mass'] for n in r.names):.2f} kg of it")
    notes = []
    if M["fell"][0]:
        notes.append("It cannot even stand: it tips over or folds in 2 s. Put the feet under and around the body.")
    if not r.symmetric:
        notes.append("Not left-right symmetric, so the search is harder. Use \"mirror\": true for paired limbs if that was not on purpose.")
    if len(r.feet) < 2:
        notes.append("Fewer than two feet reach the ground as drawn. Check the lowest points of the legs.")
    k = int(load.argmax())
    if load[k] > HOT:
        notes.append(f"Just standing, {r.names[k]} already holds {load[k]:.0%} of its stall torque. Stronger servo, shorter legs or less weight.")
    if r.bent:
        notes.append("The legs were drawn straight, and a straight leg cannot step, so it starts with bent knees.")
    if r.overlaps:
        notes.append("Parts that overlap as drawn (fine at a joint): " + ", ".join("+".join(p) for p in r.overlaps[:6]))
    for n in notes:
        print(" -", n)
    print(f"Now LOOK at {png}: is it the robot you meant?")
    return 1 if M["fell"][0] else 0


def cmd_motors(a):
    base = load_robot(a.robot, a.terrain)
    print(f"{base.name}: trying {len(SERVOS)} servos in every joint", flush=True)
    imu = a.imu or (len(base.feet) < 4 and not a.no_imu)
    rows, start = [], json.loads(Path(a.start).read_text()) if a.start else None
    print(f"\n{'servo':<13}{'volts':>6}{'weight':>9}{'speed':>10}{'hottest':>9}{'worlds':>9}  verdict", flush=True)
    for name in sorted(SERVOS, key=lambda n: SERVOS[n]["torque"]):
        r = load_robot(a.robot, a.terrain, name)
        _, res, _ = practise(r, a.walks, imu, a.seed, a.threads, start, True, log=lambda s: None)
        hot = max(res["load"].values())
        rows.append(dict(servo=name, mass=r.mass, speed=res["speed"], hottest=hot, walked=res["disturbed"]["walked"], verdict=res["verdict"]))
        print(f"{name:<13}{SERVOS[name]['volts']:>5g}V{r.mass:>7.2f}kg{res['speed']:>7.2f}m/s{hot:>8.0%}{res['disturbed']['walked']:>6}/100  "
              f"{res['verdict']}", flush=True)
    ok = [x for x in rows if x["verdict"] == "WALKS"]
    if ok:
        print(f"\nSmallest servo that does the job: {ok[0]['servo']}")
        bus = SERVOS[ok[0]["servo"]].get("bus")
        if bus:
            plain = next((x["servo"] for x in ok if "bus" not in SERVOS[x["servo"]]), None)
            print(f"It is a serial-bus servo ({bus.capitalize()}) and needs its own adapter board. "
                  + (f"Smallest ordinary PWM servo that does the job: {plain}" if plain else "No ordinary PWM servo on the list does the job."))
    else:
        print("\nNone of them passes. Lighten the body or shorten the legs, then try again.")
    Path(a.out or f"{base.name}-motors.json").write_text(json.dumps(rows, indent=1))
    return 0 if ok else 1


def cmd_race(a):
    runs = []
    for p in a.runs:
        f = Path(p) / "states.npz"
        if not f.exists():
            raise Problem(f"{p}: no states.npz; first run `walk`, then give its output folder")
        z = np.load(f)
        r = load_robot_source(json.loads(str(z["source"])), str(z["terrain"]), str(z["servo"]) or None)
        runs.append((r, z["states"].astype(float)))
    if len({r.terrain for r, _ in runs}) > 1:
        raise Problem("the robots walked on different terrain; a race needs the same one")
    half = [.55 * max(r.size, .2) for r, _ in runs]
    mid = [sum(half[:i]) * 2 + h for i, h in enumerate(half)]           # each robot gets a lane of its own width
    meshes, out = [], []
    for i, (r, st) in enumerate(runs):
        dt = r.model.opt.timestep
        r.model.opt.timestep = 4 * dt
        out.append(scene_robot(r, st, [], meshes, lane=mid[i] - sum(half)))
        r.model.opt.timestep = dt
    seen = {}
    for o in out:                         # same name twice: number them
        seen[o["name"]] = seen.get(o["name"], 0) + 1
        if seen[o["name"]] > 1:
            o["name"] += f" {seen[o['name']]}"
    path = Path(a.out or "race.html")
    write_viewer(path, out, a.title or "Race", "", max(r.size for r, _ in runs), meshes, ground_geoms(runs[0][0].model))
    for d, n in sorted(((st[-1, 1 + r.fq], o["name"]) for (r, st), o in zip(runs, out)), reverse=True):
        print(f"{n:<16}{d:.2f} m")
    print(f"See {path}")
    return 0


def load_robot_source(src, terrain, servo_name):
    return Robot(src, terrain, servo_name)


def main(argv=None):
    # some of the thousands of bad gaits make the physics explode; they score zero, nobody needs a warning about each
    mujoco.set_mju_user_warning(lambda message: None)
    p = argparse.ArgumentParser(prog="itwalks", description="Describe a robot, and it learns to walk.")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd", required=True)
    for name, fn, text in (("check", cmd_check, "draw the robot from four sides and look for mistakes"),
                           ("walk", cmd_walk, "learn to walk, test it, write video, 3D page, Arduino sketch and report"),
                           ("motors", cmd_motors, "find the smallest servo this robot walks with"),
                           ("race", cmd_race, "put several walks side by side in one 3D page")):
        q = sub.add_parser(name, help=text)
        q.set_defaults(fn=fn)
        q.add_argument("-o", "--out", help="where to write")
        if name == "race":
            q.add_argument("runs", nargs="+", help="output folders of `walk`")
            q.add_argument("--title")
            continue
        q.add_argument("robot", help="robot.json, MuJoCo .xml, .urdf, or a built-in name such as crab")
        q.add_argument("--terrain", default="flat", help="flat, slope:DEG, stairs:HEIGHT_M, rough:HEIGHT_M")
        q.add_argument("--threads", type=int)
        if name != "motors":
            q.add_argument("--servo", help="use this servo in every joint: " + ", ".join(SERVOS))
        if name != "check":
            q.add_argument("--walks", type=int, help="how many walks to try (default 10000, or 24000 for fewer than four feet)")
            q.add_argument("--seed", type=int, default=0)
            q.add_argument("--start", help="begin from this gait.json")
            g = q.add_mutually_exclusive_group()
            g.add_argument("--imu", action="store_true", help="let the gait use a motion sensor (default for 2 feet)")
            g.add_argument("--no-imu", action="store_true", help="never use one")
        if name == "walk":
            q.add_argument("--no-video", action="store_true")
            q.add_argument("--once", action="store_true", help="do not practise longer when it fails")
            q.add_argument("--max-load", type=float, default=HOT, metavar="SHARE",
                           help=f"average torque a servo may use, as a share of stall torque (default {HOT}; 1 = go all out, servos will overheat)")
    a = p.parse_args(argv)
    junk = Path("MUJOCO_LOG.TXT")             # MuJoCo drops this where you stand when a trial gait blows up
    keep = junk.exists()
    try:
        return a.fn(a)
    except Problem as e:
        print(f"itwalks: {e}", file=sys.stderr)
        return 2
    finally:
        if not keep and junk.exists():
            junk.unlink()


if __name__ == "__main__":
    sys.exit(main())
