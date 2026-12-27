#!/usr/bin/env python3
"""The two dogs of flash.html: robots/dog-mg996r.json and dog-ds3235.json, from the finished dog in dog/. After every change of the dog or of its walk. Less than a minute.

    python web/flash/make.py [another folder with a dog]"""
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOL = HERE.parents[1] / "skills/itwalks/scripts/itwalks.py"
DOGS = {"dog-ds3235": (".", "DS3235"), "dog-mg996r": ("mg996r", "MG996R")}
POWER = "3S LiPo 2200 mAh 50C, two 6 V 10 A BEC"

dog = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE.parents[1] / "dog"
for name, (folder, servo) in DOGS.items():
    with tempfile.TemporaryDirectory() as t:
        text = (dog / folder / "robot.xml").read_text(encoding="utf-8")
        text = re.sub(r'<geom type="box"[^>]*rgba="\.5 \.52 \.55 1"[^>]*/>', "", text).replace('meshdir="mesh"', f'meshdir="{dog / folder / "mesh"}"')             # the load that the exam puts on its back is no part of it
        Path(t, f"dog-{servo}.xml").write_text(text, encoding="utf-8")
        subprocess.run([sys.executable, str(TOOL), "sketch", f"{t}/dog-{servo}.xml", str(dog / folder / "walk/gait.json"), "--servo", servo, "--power", POWER, "--board", "pca9685", "-o", f"{t}/out"], check=True, stdout=subprocess.DEVNULL)
        raw = Path(t, f"out/robot-dog-{servo}.json").read_bytes()
    (HERE / "robots").mkdir(exist_ok=True)
    (HERE / f"robots/{name}.json").write_bytes(raw)
    print(name, len(raw) // 1000, "KB")
