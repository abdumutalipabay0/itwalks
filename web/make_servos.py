#!/usr/bin/env python3
"""Writes the servo table into everything that carries a copy of it. The only source is skills/itwalks/references/servos.json.

    python web/make_servos.py            after every change of servos.json
    python web/make_servos.py --check    writes nothing, says what is out of date (the tests do this too)

itwalks.py and engine.js have to work as single files, so they hold the numbers between two marker lines. web/servos.json is a plain copy for the
page, and references/servos.md gets its table from here.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "skills/itwalks/references/servos.json"
KG_CM = .0980665
START, END = "servos.json, written by web/make_servos.py: do not edit here", "end of servos.json"


def entry(s):
    """What the tools need of a servo. In the code a stall current is called `amps`, and only a serial-bus servo has `bus`. Sizes are in meters."""
    e = {"bus": s["bus"]} if s["kind"] == "bus" else {}
    e.update({k: s[k] for k in ("torque", "lift", "speed", "mass") if s.get(k) is not None})
    e.update(size=[round(x / 1000, 5) for x in s["size"]], volts=s["volts"])
    e.update({a: s[b] for a, b in (("amps", "stall_amps"), ("idle", "idle"), ("rated", "rated")) if s.get(b) is not None})
    return {**e, "class": s["class"], "basis": s["basis"], "copies": s["copies"], "also": s["also"]}


def python(table):
    return "SERVOS = {\n" + "".join(f"    {json.dumps(n)}: {json.dumps(e)},\n" for n, e in table.items()) + "}\n"


def javascript(table):
    return "export const SERVOS = {\n" + "".join(f"  {json.dumps(n)}: {{{', '.join(f'{k}: {json.dumps(v)}' for k, v in e.items())}}},\n" for n, e in table.items()) + "}\n"


def markdown(servos):
    kg = lambda v: "-" if v is None else f"{v / KG_CM:.1f}"
    rows = ["| Servo | At | Listed, kg cm | We use, kg cm (N m) | Basis | Speed, rad/s | Stall current | Weight |", "|---|---|---|---|---|---|---|---|"]
    for s in servos:
        basis = {"measured": f"measured, {s['copies']} cop{'y' if s['copies'] == 1 else 'ies'}", "similar": "measured on a similar one", "listed": "listed only"}[s["basis"]]
        use = f"{kg(s['torque'])} ({s['torque']:g})" + (f"; lifts {kg(s['lift'])} ({s['lift']:g})" if "lift" in s else "")
        least = s["torque"] * s["speed"] / s["volts"] / .85            # as stall_amps() in itwalks.py: less than this cannot be true
        amps = "estimate" if not s["stall_amps"] else f"{s['stall_amps']:g} A" + (f", we count {least:.1f}" if least > s["stall_amps"] else "")
        rows.append(f"| {s['name']} | {s['volts']:g} V | {kg(s['claimed'])} | {use} | {basis} | {s['speed']:g} | {amps} | {s['mass'] * 1000:g} g |")
    rows += ["", "## Every number and its source", ""]
    for s in servos:
        rows += [f"### {s['name']}", "", s["notes"], ""]
        for x in s["sources"]:
            what = ", ".join(x["what"]).replace("stall_amps", "stall current").replace("idle", "current while turning")
            rows.append(f"- {what}: **{x['basis']}**" + (f", [source]({x['url']})" if x["url"] else "") + f". {x['read']}")
        rows.append("")
    return "\n".join(rows)


def between(text, new, mark):
    """Replaces what stands between the two marker lines."""
    lines = text.split("\n")
    a, b = (next(i for i, l in enumerate(lines) if l.startswith(mark) and word in l) for word in (START, END))
    return "\n".join(lines[:a + 1] + new.rstrip("\n").split("\n") + lines[b:])


def files():
    raw = SOURCE.read_text(encoding="utf-8")
    servos = json.loads(raw)["servos"]
    table = {s["name"]: entry(s) for s in servos}
    yield ROOT / "web/servos.json", raw
    for name, mark, new in (("skills/itwalks/scripts/itwalks.py", "#", python(table)), ("web/engine.js", "//", javascript(table)), ("skills/itwalks/references/servos.md", "<!--", markdown(servos))):
        yield ROOT / name, between((ROOT / name).read_text(encoding="utf-8"), new, mark)


def main():
    old = [(p, new) for p, new in files() if not p.exists() or p.read_text(encoding="utf-8") != new]
    for p, new in old:
        if "--check" not in sys.argv:
            p.write_bytes(new.encode())
        print(("out of date: " if "--check" in sys.argv else "written: ") + str(p.relative_to(ROOT)))
    return 1 if old and "--check" in sys.argv else 0


if __name__ == "__main__":
    sys.exit(main())
