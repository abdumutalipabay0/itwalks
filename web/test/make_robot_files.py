#!/usr/bin/env python3
"""robot-files.json: what the tool writes for the ready-made program, for robotfile.test.mjs. From the gaits of reference.json, so nothing is trained here. Seconds.

    python web/test/make_robot_files.py"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tests"))
from tool import w  # noqa: E402

ref, out = json.loads((HERE / "reference.json").read_text()), []


def add(robot, gait):
    o = dict(robot=robot.source, gait=gait)
    try:
        o["file"] = w.robot_file(robot, gait)
    except w.Problem as e:
        o["problem"] = str(e)
    out.append(o)


for name, o in ref["robots"].items():
    r = w.load_robot(name)
    add(r, o["gait"])
    if "steered" in o:
        add(r, dict(o["gait"], drive=o["steered"]["drive"]))
for o in ref["sketches"]:
    add(w.Robot(o["robot"]), o["gait"])
for name, gait in (("dog8", 0), ("lizard", 0), ("biped", 0)):               # on servos of which there are other kinds
    r = w.load_robot(name)
    add(w.Robot(r.source | dict(servo="DS3218")), ref["robots"].get(name, ref["robots"]["dog"])["gait"] if name != "dog8" else {k: [row[:8] for row in [v]][0] if k in ("off", "sin", "cos", "sin2", "cos2", "fb") else v for k, v in ref["robots"]["dog"]["gait"].items()})
for o in out:
    if "file" in o:
        o["file"]["picture"]["links"] = o["file"]["picture"]["links"][:4]              # the others are made in the same way
(HERE / "robot-files.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
print(len(out), "files,", (HERE / "robot-files.json").stat().st_size // 1000, "KB")
