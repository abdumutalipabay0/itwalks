"""robot-NAME.json: everything that the ready-made program on the board (firmware/) has to know of one robot. Its joints, its walk, its battery, and a drawing
for the phone. The program is the same for every robot, so nobody compiles anything. Played back against controller.py before it is written.
What each key means: firmware/PROTOCOL.md."""
from __future__ import annotations

import base64
import json
import math
import re
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import mujoco
import numpy as np

from .basics import Problem
from .battery import cells_for, divider, named_supply
from .files import HERE
from .gait import steers
from .pose import coupled
from .rules import G, WAVES
from .servos import bought, bus_of, ratios
from .sketch import first_pose, same_walk
from .thin import thinner
from .wiring import CHIPS, board_for, joint_ways, middles

FILE_FORM = 1                    # of the file. The firmware refuses one that is newer than itself
JOINTS_MOST = 32                   # joints that it can move
TRIANGLES = 5000            # of all shapes together: enough for a picture on a phone, and the file stays small enough for a slow cable
AWAY = dict(forward="back", back="forward", left="right", right="left", up="down", down="up")
SOLIDS = {int(G.mjGEOM_BOX): "box", int(G.mjGEOM_SPHERE): "ball", int(G.mjGEOM_CAPSULE): "capsule", int(G.mjGEOM_CYLINDER): "cylinder", int(G.mjGEOM_ELLIPSOID): "ellipsoid"}
LEG = {1: ("leg",), 2: ("hip", "knee"), 3: ("shoulder", "hip", "knee")}           # from the trunk to the foot, as people call them


def teeth(servo):
    """Teeth of the shaft: the steps in which a horn can be put on. Not listed? Small servos have about 21, all others 25."""
    f = HERE.parent / "references" / "servos.json"
    known = {s["name"]: s.get("spline") for s in json.loads(f.read_text(encoding="utf-8"))["servos"]} if f.is_file() else {}
    m = re.match(r"\d+", known.get(bought(servo)) or "")
    return int(m[0]) if m else 21 if servo["mass"] < .02 else 25


def legs_of(robot):
    """[(name of the leg, its joints from the trunk to the foot)], the front left one first. Joints that belong to no single foot stand under their own name."""
    J = np.array([np.abs(j).max(0) > 1e-6 for j in robot.jac]) if robot.jac else np.zeros((0, robot.nu), bool)
    one = J.sum(0) == 1
    at = np.array([p for _, p, _ in robot.feet]) if robot.feet else np.zeros((0, 3))
    at = at - (at.mean(0) if len(at) else 0)
    legs = []
    row = np.round(at[:, 0] / max(.12 * robot.size, 1e-6)) if len(at) else at
    rows = sorted(set(row), reverse=True)
    for i in sorted(range(len(at)), key=lambda i: (-row[i], -at[i, 1])):
        side = "middle" if abs(at[i, 1]) < .02 * robot.size else "left" if at[i, 1] > 0 else "right"
        place = "" if len(rows) == 1 else "front" if row[i] == rows[0] else "back" if row[i] == rows[-1] else "middle"
        if len(rows) > 3:                                                     # a spider: left 1 is the first from the front
            place, side = "", f"{side} {rows.index(row[i]) + 1}"
        mine = [k for k in np.argsort([robot._depth(robot.model, robot.model.jnt_bodyid[j]) * 1000 + n for n, j in enumerate(robot.joint)]).tolist() if J[i, k] and one[k]]
        name = f"{place} {side}".strip()
        while name in [x for x, _ in legs]:
            name += " too"
        legs.append((name, mine))
    return [x for x in legs if x[1]]


def called(robot):
    """What a person calls every joint: front left knee."""
    out = {}
    for leg, mine in legs_of(robot):
        axis = [int(np.argmax(np.abs(robot.R0.T @ robot.axis_world[j]))) for j in mine]         # 0: it tilts to the side, 1: it swings forward, 2: it turns around the upright axis
        words = LEG.get(len(mine))
        if words and len(mine) == 3 and axis[0] == 2:
            words = "hip", "thigh", "knee"                                    # an insect
        if not words or len(robot.feet) < 4:                                  # a person
            swing, words = [k for k, a in enumerate(axis) if a == 1], []
            for k, a in enumerate(axis):
                n = swing.index(k) if a == 1 else 0
                words.append(["hip", "ankle"][n > 0] if a == 1 and len(swing) < 3 else ["hip", "knee", "ankle"][min(n, 2)] if a == 1 else "hip turn" if a == 2 else "ankle side" if swing and k > swing[-1] else "hip side")
        for k, j in enumerate(mine):
            out[j] = f"{leg} {words[k]}" + (f" {k + 1}" if words.count(words[k]) > 1 else "")
    for j, n in enumerate(robot.names):
        out.setdefault(j, re.sub(r"\s+", " ", re.sub(r"(?<![a-z])l(?![a-z])", "left", re.sub(r"(?<![a-z])r(?![a-z])", "right", re.sub(r"[^\w]|_", " ", n).lower()))).strip() or n)
    return [(own_word(robot, n) or out[j])[:46] for j, n in enumerate(robot.names)]


def own_word(robot, joint):
    """What the drawing itself calls a joint: <custom><text name="FL_roll" data="front left roll"/></custom> in robot.xml. None if it says nothing."""
    m = robot.model
    k = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_TEXT, joint)
    return None if k < 0 else bytes(m.text_data[m.text_adr[k]:m.text_adr[k] + m.text_size[k]]).split(b"\0")[0].decode("utf-8", "replace") or None


def own_number(robot, name):
    """What the drawing wants the board to know: <custom><numeric name="rest_after" data="60"/></custom> in robot.xml. None if it says nothing."""
    k = mujoco.mj_name2id(robot.model, mujoco.mjtObj.mjOBJ_NUMERIC, name)
    return None if k < 0 else float(robot.model.numeric_data[robot.model.numeric_adr[k]])


def thinned(raw, meshes, links):
    """The meshes with at most TRIANGLES in all, without what is hidden inside a link."""
    if not raw or sum(len(f) for _, f in raw) <= TRIANGLES and max(len(v) for v, _ in raw) < 65000:
        return raw
    users = [[(i, s) for i, link in enumerate(links) for s in link["shapes"] if s.get("mesh") == k] for k in meshes.values()]
    if any(len(u) != 1 for u in users):                                        # one mesh in several places: what hides it differs
        return thinner(raw, [None] * len(raw), TRIANGLES)
    put = []                                                                  # each at its place in its link, and afterwards back
    for (v, f), [(_, s)] in zip(raw, users):
        r = np.zeros(9)
        mujoco.mju_quat2Mat(r, np.array(s.get("turned", [1, 0, 0, 0]), float))
        put.append((r.reshape(3, 3), np.array(s["at"]) / 1000))
    small = thinner([(v @ r.T + p, f) for (v, f), (r, p) in zip(raw, put)], [u[0][0] for u in users], TRIANGLES)
    return [((v - p) @ r, f) for (v, f), (r, p) in zip(small, put)]


def picture(robot):
    """The robot to draw, in millimetres and degrees: links, each hanging on an earlier one, with their shapes. How to place them: firmware/PROTOCOL.md."""
    m, mm = robot.model, lambda a: [round(float(v) * 1000, 1) + 0 for v in a]
    q4 = lambda q: [round(float(v), 4) + 0 for v in q]
    index = {int(j): i for i, j in enumerate(robot.joint)}
    follows = {int(a): (int(b), c) for a, b, c in coupled(m)}
    bodies = [b for b in range(1, m.nbody) if b == robot.root or robot._under(m, b, robot.root)]
    links, meshes = [], {}
    visual = any(m.geom_group[g] == 2 and m.geom_type[g] == G.mjGEOM_MESH for g in range(m.ngeom))
    drawn = {int(m.geom_bodyid[g]) for g in range(m.ngeom) if m.geom_group[g] == 2 and m.geom_rgba[g, 3]}
    for b in bodies:
        turns = []
        for j in range(m.body_jntadr[b], m.body_jntadr[b] + m.body_jntnum[b]) if b != robot.root else ():
            if m.jnt_type[j] != mujoco.mjtJoint.mjJNT_HINGE:
                continue
            k, share, start = int(j), 1.0, 0.0                       # a rod of a parallel link goes along with a servo: angle = start + share * angle of that joint
            while k not in index and k in follows:
                a, c = follows[k]
                z = m.qpos0[m.jnt_qposadr[k]] + c[0] - c[1] * m.qpos0[m.jnt_qposadr[a]]
                share, start, k = share * c[1], start + share * z, a
            zero = m.qpos0[m.jnt_qposadr[j]]
            turns.append(dict(axis=q4(m.jnt_axis[j]), at=mm(m.jnt_pos[j]), **(dict(joint=index[k]) if k in index else {}), **({"share": round(share, 4), "start": round(math.degrees(start), 2)} if share != 1 or start else {}),
                              **({"drawn": round(math.degrees(zero), 2)} if abs(zero) > 1e-6 else {})))
        shapes = []
        for g in range(m.ngeom):
            if m.geom_bodyid[g] != b or m.geom_rgba[g, 3] == 0 or m.geom_group[g] == 3 and (visual or b in drawn):
                continue
            t, s = int(m.geom_type[g]), m.geom_size[g]
            c = m.mat_rgba[m.geom_matid[g]] if m.geom_matid[g] >= 0 else m.geom_rgba[g]
            e = {"mesh": meshes.setdefault(int(m.geom_dataid[g]), len(meshes))} if t == G.mjGEOM_MESH else {SOLIDS[t]: dict(ball=mm(s)[0], box=mm(s), ellipsoid=mm(s)).get(SOLIDS[t], mm(s[:2]))} if t in SOLIDS else None
            if e:
                turned = np.abs(m.geom_quat[g] - [1, 0, 0, 0]).max() > 1e-4
                shapes.append(dict(e, at=mm(m.geom_pos[g]), **({"turned": q4(m.geom_quat[g])} if turned else {}), color="#" + "".join(f"{round(255 * float(np.clip(v, 0, 1))):02x}" for v in c[:3])))
        on = -1 if b == robot.root else bodies.index(int(m.body_parentid[b]))
        links.append(dict(on=on, **(dict(at=mm(m.body_pos[b]), turned=q4(m.body_quat[b])) if on >= 0 else {}), turns=turns, shapes=shapes))
    raw = [(m.mesh_vert[m.mesh_vertadr[i]:m.mesh_vertadr[i] + m.mesh_vertnum[i]].astype(float), m.mesh_face[m.mesh_faceadr[i]:m.mesh_faceadr[i] + m.mesh_facenum[i]]) for i in meshes]
    small = thinned(raw, meshes, links)
    text = lambda a, kind: base64.b64encode(np.asarray(a).astype(kind).tobytes()).decode()
    return dict(up=q4(robot.home[robot.fq + 3:robot.fq + 7]), high=round(float(robot.home[robot.fq + 2]) * 1000, 1), front=round(math.degrees(math.atan2(robot.R0[1, 0], robot.R0[0, 0])), 2), links=links,
                meshes=[dict(points=text(np.round(v * 1e5), "<i2") if np.abs(v).max(initial=0) < .32 else text(np.round(v * 1e4), "<i2"), unit=.01 if np.abs(v).max(initial=0) < .32 else .1, faces=text(f, "<u2")) for v, f in small])


def draw_ahead(robot):
    """The picture does not depend on the walk, and with a fine drawing it takes many seconds: `walk` lets it be made while the robot learns."""
    robot.drawing = ThreadPoolExecutor(1).submit(picture, robot)


def robot_file(robot, gait, board=None):
    """The whole file as a dict. Problem, in words, if the ready-made program cannot move this robot."""
    kind, mixed = bus_of(robot)
    if any(s["name"] == "from model" for s in robot.servos.values()):
        raise Problem("the robot has motors of its own, no hobby servos")
    if kind not in ("pwm", "feetech") or mixed:
        raise Problem("it mixes servos on a bus with ordinary ones" if mixed else f"the ready-made program cannot speak to the {robot.servos[robot.names[0]]['name']} yet")
    if robot.nu > JOINTS_MOST:
        raise Problem(f"the ready-made program moves {JOINTS_MOST} servos, and this robot has {robot.nu}")
    if robot.unwired:
        raise Problem(robot.unwired)
    W, mid, dr, bus = robot.wiring, middles(robot), steers(gait), kind == "feetech"
    deg = lambda a, k=2: [round(math.degrees(float(v)), k) + 0 for v in a]
    lo, hi, reach = *robot.range.T, math.radians(180 if bus else 90) / ratios(robot)
    if not W:                                                              # further than its servo turns no joint can go
        lo, hi = np.maximum(lo, mid - reach), np.minimum(hi, mid + reach)
    (rest, _), ways, says = first_pose(robot), joint_ways(robot, 6), called(robot)            # a little way: there the other way round is just the opposite
    zero, stand, lie, low, high = deg(mid), deg(robot.home[robot.qadr]), deg(np.clip(rest, lo, hi)), deg(lo), deg(hi)
    plugged = W and (W["how"] in ("channel", "id") or W["board"] in ("ESP32", *CHIPS))        # pins of an Uno say nothing about those of an ESP32
    joints = []
    for i, name in enumerate(robot.names):
        a, words = ways[i]
        other = re.sub(r"\b(forward|back|left|right|up|down)\b(?! edge)", lambda x: AWAY[x[0]], words.split(" goes ")[1])
        plus, minus = (words, f"{words.split(' goes ')[0]} goes {other}")[::1 if a >= 0 else -1]
        joints.append(dict(name=name[:31], says=says[i], zero=zero[i], stand=stand[i], rest=lie[i], low=low[i], high=high[i], plus=plus, minus=minus,
                           **(dict(ratio=round(float(ratios(robot)[i]), 4)) if ratios(robot)[i] != 1 else {}),
                           **(dict(middle=round(float(W["zero"][i]), 1), trim=float(W["trim"][i] * W["way"][i] / 2) + 0) if W else {}),
                           **(dict(least=float(W["least"][i]), most=float(W["most"][i]), travel=round(float((W["most"][i] - W["least"][i]) / W["per"][i]), 1)) if W and not bus else {}),
                           **(dict(plug=int(W["place"][i])) if plugged else {}), **(dict(way=int(W["way"][i])) if W and W["told"][i] else {})))
    volts = {s.get("volts") for s in robot.servos.values()} - {None}
    fed, cells = named_supply(robot.supply), cells_for(max(volts)) if volts else 2
    full, empty = (fed["full"], fed["low"]) if fed else (round(4.2 * cells, 1), round(3.3 * cells, 1))
    waves = [[gait[k] for k in WAVES]] + (list(dr["waves"]) if dr else [])
    feel = np.array(gait["fb"], float)
    body = zlib.crc32(json.dumps([robot.names, zero, kind, [j.get("middle") for j in joints]]).encode())       # a setup belongs to a body: horns, joints and servos, not to its walk
    s = robot.servos[robot.names[0]]
    return {"itwalks": FILE_FORM, "name": " ".join(robot.name.split())[:32], "body": f"{body:08x}",
            "servo": dict(name=bought(s), bus=kind, board=board_for(robot, board) or "", teeth=teeth(s), **(dict(travels=[180, 270]) if not bus and not W and s["torque"] > 1.2 else {}), **(dict(jig=True) if own_number(robot, "horn_jig") else {})),         # strong ones are sold with both under one name: the page asks
            "battery": dict(name=fed["name"] if fed else f"{cells} lithium cells", low=empty, full=full, divider=divider(full), **({} if fed else dict(guess=True))),
            "sensor": bool(feel.any()), "lies": len(robot.feet) >= 4, **({} if own_number(robot, "rest_after") is None else dict(rest_after=round(own_number(robot, "rest_after")))),
            "joints": joints, "legs": [dict(name=n, joints=j) for n, j in legs_of(robot)],
            "walk": dict(freq=round(float(gait["freq"]), 5), back=float(dr["back"]) if dr else 0.0, side=float(dr["side"]) if dr else 0.0, turn=float(dr["turn"]) if dr else 0.0,
                         front=round(math.degrees(math.atan2(robot.R0[1, 0], robot.R0[0, 0])), 3), waves=[[deg(row) for row in w] for w in waves], **(dict(feel=feel.round(4).tolist()) if feel.any() else {})),
            "picture": robot.drawing.result() if getattr(robot, "drawing", None) else picture(robot)}


def robot_text(data):
    """The file as text: a line for each joint, each wave and each link, so that a person can read it and two of them can be compared. ASCII alone: a letter is a byte."""
    lines = []
    for k, v in data.items():
        if k in ("joints", "legs"):
            v = "[\n  " + ",\n  ".join(json.dumps(x) for x in v) + "]"
        elif k == "walk":
            v = "{" + ", ".join(f"{json.dumps(a)}: " + ("[" + ",\n  ".join("[" + ",\n   ".join(json.dumps(r) for r in w) + "]" for w in b) + "]" if a == "waves" else json.dumps(b)) for a, b in v.items()) + "}"
        elif k == "picture":
            v = "{" + ", ".join(f"{json.dumps(a)}: " + ("[\n  " + ",\n  ".join(json.dumps(x) for x in b) + "]" if a in ("links", "meshes") else json.dumps(b)) for a, b in v.items()) + "}"
        else:
            v = json.dumps(v)
        lines.append(f"{json.dumps(k)}: {v}")
    return "{" + ",\n ".join(lines) + "}\n"


def play(text, stick, signals=None):
    """What the servos get from the program with this file: its own numbers, computed as walk.h does. Like `replay` in sketch.py: angles from the servo's middle, in radians."""
    d = json.loads(text)
    J, walk = d["joints"], d["walk"]
    col = lambda k, usual: np.array([j.get(k, usual) for j in J], float)
    waves, gain = np.array(walk["waves"]), np.array(walk["feel"]) if "feel" in walk else None
    bus = d["servo"]["bus"] == "feetech"
    now, walked, tick, ref, out = np.array([1.0, 0, 0, 0]), False, 0, 0.0, []
    for k, want in enumerate(np.asarray(stick, float)):
        if want[3] and not walked:
            walked, tick, now[3] = True, 0, 1
        if walked:
            now += np.clip(want - now, -.05, .05)
        t = tick * .02
        tick += walked
        a = 2 * math.pi * math.fmod(walk["freq"] * t, 1)
        e = np.array([1, now[0] - 1, now[1], now[2] * (1 - .6 * abs(now[0]))])[:len(waves)]
        u = col("stand", 0) + min(t / .4, 1) * now[3] * np.einsum("b,h,bhj", e, [1, math.sin(a), math.cos(a), math.sin(2 * a), math.cos(2 * a)], waves)
        if gain is not None and signals is not None:
            sg = np.array(signals[k], float)
            if not walked or len(e) > 1 and abs(e[3]) > .02:
                ref = sg[2]
            sg[2] -= ref
            u = u + np.degrees(gain @ np.clip(sg, -1, 1))
        out.append(np.clip(u, col("low", 0), col("high", 0)))
    least, most, travel, middle = (col(k, v) for k, v in (("least", 0 if bus else 500), ("most", 360 if bus else 2500), ("travel", 360 if bus else 180), ("middle", 180 if bus else 1500)))
    v = np.clip(middle + (most - least) / travel * col("way", 1) * ((np.array(out) - col("zero", 0)) * col("ratio", 1) + col("trim", 0)), least, most)
    return np.radians(np.round(v * 4096 / 360) * 360 / 4096 - 180) if bus else (np.round(v / 4.88) * 4.88 - 1500) * math.pi / 2000


def file_of(robot):
    """The name of the file, seen from the folder of `walk`."""
    return f"robot-{re.sub(r'[^A-Za-z0-9_-]', '_', robot.name)}.json"


def write_robot(robot, gait, out, board=None):
    """The file into the folder `out`. Returns its path, or None and why there is none. Nobody gets one that does not do what controller.py does."""
    path = Path(out, file_of(robot))
    try:
        text = robot_text(robot_file(robot, gait, board))
        same_walk(text, robot, gait, play)
    except Problem as e:
        path.unlink(missing_ok=True)                 # one from an earlier run would belong to another walk
        return None, str(e)
    path.write_text(text, encoding="utf-8")
    return path, ""
