"""Between itwalks and the firmware of a Petoi robot dog. The firmware plays a gait as a table: one row for each moment, eight angles in degrees.

    python petoi.py bittle-walk                      after `itwalks.py walk`: writes the walk as such a table, bittle-walk/petoi.txt
    itwalks.py exam robot.json petoi.py --trust       plays walk.txt, which lies beside this file, in the simulation, the way the firmware would
    PETOI=my-skill.txt itwalks.py exam ...           plays another table: one from Petoi's Skill Composer, or yours
    PETOI=InstinctBittleESP.h:trF itwalks.py ...     one of Petoi's own, out of a file of its firmware

Simulation only. No table from here has run on a real robot.
"""
import importlib.util
import math
import os
import re
import sys
from pathlib import Path

import numpy as np

# Seconds for one row: the firmware waits 3 + 8 ms and needs a little for its own work (delay in reaction.h). A recorded walk of 116 rows took 1.47 s
# (github.com/masaharu432/opencat-gym-onboard, docs/03), that is 12.7 ms a row
ROW = 0.0127
STAND = 30                      # robot.json stands in Petoi's pose `balance`: there every leg joint is at 30 degrees in Petoi's count. Both count the same way round
ORDER = ["fore0_L", "fore0_R", "hind0_R", "hind0_L", "fore1_L", "fore1_R", "hind1_R", "hind1_L"]       # Petoi's joints 8 to 15


def read(where):
    """A table out of a text: rows, roll, pitch, ratio, then the angles. where: a file, or FILE:NAME for one of many. Returns (roll, pitch) that the body should have, and the rows."""
    path, name = (where, "") if Path(where).exists() else where.rsplit(":", 1)
    text = Path(path).read_text(encoding="utf-8", errors="replace")
    found = re.search((rf"\b{re.escape(name)}\s*\[\s*\][^={{]*=\s*" if name else "") + r"\{([^{}]*)\}", text)
    if not found:
        raise ValueError(f"{where}: no table {name} in it")
    v = [int(x) for x in re.findall(r"-?\d+", found[1])]
    if v[0] < 2 or len(v) != 4 + 8 * v[0]:
        raise ValueError(f"{where}: no gait for 8 leg joints. It should be: number of rows, 0, 0, 1, then 8 angles for each row")
    return v[1:3], [[a * v[3] for a in v[k:k + 8]] for k in range(4, len(v), 8)]


def leaning(q):
    """Roll (+: left side up) and pitch (+: nose down) in degrees, as Petoi counts them: its pose `buttUp` has pitch 15, `sit` has -30."""
    w, x, y, z = q
    return math.degrees(math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))), math.degrees(math.asin(max(-1, min(1, 2 * (w * y - z * x)))))


table, bend = None, [0.0] * 8


def act(t, qpos, qvel):
    """The firmware's player, for `itwalks.py exam`: 50 times a second the angles of that moment, and its balance reflex, adjust() in motion.h, with its numbers."""
    global table
    if table is None:
        table = read(os.environ.get("PETOI") or str(Path(__file__).with_name("walk.txt")))
    level, rows = table
    k = t / ROW % len(rows)
    a, b, part = rows[int(k)], rows[(int(k) + 1) % len(rows)], k % 1
    roll, pitch = (math.copysign(max(abs(x - want) - free, 0), x) for x, want, free in zip(leaning(qpos[3:7]), level, (5, 3)))       # so far it may lean freely
    pitch = max(-15, min(15, pitch))
    for i, n in enumerate(ORDER):
        side = (50 if i < 4 else -75) * abs(roll) * (2 if roll and n.endswith("L") == (roll > 0) else 1)
        front = (50 if i < 4 else 37.5 if n.startswith("fore") else -37.5) * pitch
        want = math.radians(.5 * (side - front))
        bend[i] = max(-45, min(15 if i % 4 < 2 else 45, bend[i] + max(-5, min(5, want - bend[i]))))
    return {n: math.radians(a[i] + (b[i] - a[i]) * part + bend[i] - STAND) for i, n in enumerate(ORDER)}


def write(folder):
    """The walk that `itwalks.py walk` left in `folder`, as a table."""
    spec = importlib.util.spec_from_file_location("walk_of_itwalks", Path(folder) / "controller.py")
    c = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(c)
    if c.FEEDBACK.any():
        raise SystemExit("This walk reads a motion sensor. A table cannot do that: walk again with --no-imu")
    n, me, rows = max(2, round(1 / c.FREQ / ROW)), c.Controller(), []
    for k in range(n):                                                      # one full step, after the soft start
        u = dict(zip(c.JOINTS, me.targets((math.ceil(c.FREQ) + k / n) / c.FREQ, None, None)))
        rows.append("  " + ", ".join(f"{round(math.degrees(u[x])) + STAND:3d}" for x in ORDER) + ",\n")
    states = np.load(Path(folder) / "states.npz")["states"]                 # this walk in the simulation: how far the body leans, or the reflex would work against it
    pitch = round(float(np.mean([leaning(s[4:8])[1] for s in states[len(states) // 5:]])))
    return f"const int8_t itwalks_walk[] PROGMEM = {{\n{n}, 0, {pitch}, 1,\n{''.join(rows)}}};\n"


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1].startswith("-"):
        sys.exit(__doc__)
    to = Path(sys.argv[1]) / "petoi.txt"
    to.write_text(write(sys.argv[1]), encoding="utf-8")
    print(to)
