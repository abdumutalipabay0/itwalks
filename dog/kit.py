"""A real slicer, if there is one on this computer: grams and minutes of a print file. bench.py asks it."""
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

PLASTIC = {"PLA": 1.24, "PETG": 1.27, "TPU": 1.21, "ABS": 1.04}             # g per cm3


def slicer():
    """The command line of PrusaSlicer or OrcaSlicer, if there is one. ITWALKS_SLICER may name it, or say none."""
    if os.environ.get("ITWALKS_SLICER") == "none":
        return None
    names = [os.environ.get("ITWALKS_SLICER"), "prusa-slicer", "PrusaSlicer", "prusa-slicer-console", "superslicer", "/Applications/PrusaSlicer.app/Contents/MacOS/PrusaSlicer",
             "/Applications/Original Prusa Drivers/PrusaSlicer.app/Contents/MacOS/PrusaSlicer", r"C:\Program Files\Prusa3D\PrusaSlicer\prusa-slicer-console.exe"]
    return next((p for n in names if n and (p := shutil.which(n) or (n if Path(n).is_file() else None))), None)


SETTINGS = {"nozzle-diameter": .4, "layer-height": .2, "first-layer-height": .2, "perimeters": 3, "top-solid-layers": 5, "bottom-solid-layers": 4, "fill-density": "15%", "fill-pattern": "gyroid",
            "bed-shape": "0x0,220x0,220x220,0x220", "max-print-height": 250, "filament-diameter": 1.75, "skirts": 1, "brim-width": 0, "perimeter-speed": 60, "external-perimeter-speed": 40, "infill-speed": 80,
            "solid-infill-speed": 60, "top-solid-infill-speed": 40, "travel-speed": 150, "first-layer-speed": 25, "default-acceleration": 1000, "temperature": 210, "bed-temperature": 60}


def slice_file(stl, of="PLA", supports=False, program=None):
    """Slices one STL with the settings above, those of a plain printer at 60 mm/s: -> dict(grams, minutes, supports, warnings)."""
    program = program or slicer()
    if not program:
        return None
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "part.gcode"
        cmd = [program, "--datadir", str(Path(tmp) / "data"), "--export-gcode", "--output", str(out), "--filament-density", str(PLASTIC.get(of, 1.24)), "--filament-type", of if of != "TPU" else "FLEX"]
        for key, v in SETTINGS.items():
            cmd += [f"--{key}", str(v)]
        if of == "TPU":
            cmd += ["--max-volumetric-speed", "3"]
        if supports:
            cmd += ["--support-material", "--support-material-auto", "--support-material-threshold", "40"]
        done = subprocess.run([*cmd, str(stl)], capture_output=True, text=True, timeout=600)
        said = [line.strip() for line in (done.stdout + "\n" + done.stderr).splitlines() if re.search(r"warning|error|not manifold|open edges|empty|repair|outside|cannot|stability|floating|overhang|loose|collaps", line, re.I)]
        if done.returncode or not out.exists():
            raise RuntimeError(f"{Path(stl).name}: the slicer stopped. {(done.stderr or done.stdout).strip()[-300:]}")
        text = out.read_text(encoding="utf-8", errors="replace")
    grams = re.search(r"; filament used \[g\] = ([\d.]+)", text)
    long = re.search(r"; estimated printing time \(normal mode\) = (.*)", text)
    if not grams or not long:
        raise RuntimeError(f"{Path(stl).name}: sliced, but the file names no grams or time")
    minutes = sum(int(n) * dict(d=1440, h=60, m=1, s=1 / 60)[u] for n, u in re.findall(r"(\d+)([dhms])", long[1]))
    return dict(grams=float(grams[1]), minutes=round(minutes, 1), supports=text.count(";TYPE:Support material"), warnings=said)
