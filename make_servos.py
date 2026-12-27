#!/usr/bin/env python3
"""Writes the servo table and the battery numbers into everything that carries a copy of them. The only sources are skills/itwalks/references/servos.json
and web/power.json.

    python web/make_servos.py            after every change of one of the two
    python web/make_servos.py --check    writes nothing, says what is out of date (the tests do this too)

The tool and engine.js carry the numbers in themselves, between two marker lines: servo_table.py and battery_table.py in skills/itwalks/scripts/itwalks_core hold
nothing else. web/servos.json is a plain copy for the page, and references/servos.md gets its table from here. The page reads power.json itself.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORE = "skills/itwalks/scripts/itwalks_core"
SOURCE, POWER = ROOT / "skills/itwalks/references/servos.json", ROOT / "web/power.json"
KG_CM = .0980665


def entry(s):
    """What the tools need of a servo. In the code a stall current is called `amps`, and only a serial-bus servo has `bus`. Sizes are in meters."""
    e = {"bus": s["bus"]} if s["kind"] == "bus" else {}
    e.update({k: s[k] for k in ("torque", "lift", "speed", "mass") if s.get(k) is not None})
    e.update(size=[round(x / 1000, 5) for x in s["size"]], volts=s["volts"], volts_max=s["volts_max"])
    e.update({a: s[b] for a, b in (("amps", "stall_amps"), ("idle", "idle"), ("rated", "rated"), ("holds", "holds")) if s.get(b) is not None})
    if len(s.get("at") or []) > 1:
        e["at"] = [[x["volts"], x["torque"]] for x in sorted(s["at"], key=lambda x: x["volts"])]
    if s.get("tests"):
        e["tests"] = [[x["torque"], x["who"]] for x in s["tests"]]
    # seen: how many question threads and README files name it. The short list of what to try starts with what people really use
    return {**e, "class": s["class"], "basis": s["basis"], "copies": s["copies"], "seen": sum(s["seen"]), "also": s["also"]}


def python(table):
    return "SERVOS = {\n" + "".join(f"    {json.dumps(n)}: {json.dumps(e)},\n" for n, e in table.items()) + "}\n"


def javascript(table):
    return "export const SERVOS = {\n" + "".join(f"  {json.dumps(n)}: {{{', '.join(f'{k}: {json.dumps(v)}' for k, v in e.items())}}},\n" for n, e in table.items()) + "}\n"


def markdown(servos):
    kg = lambda v: "-" if v is None else f"{v / KG_CM:.1f}"
    rows = ["| Servo | At | Listed, kg cm | We use, kg cm (N m) | Basis | Speed, rad/s | Stall current | Weight |", "|---|---|---|---|---|---|---|---|"]
    for s in servos:
        basis = {"measured": "measured", "similar": "measured on a similar one", "estimate": "our estimate", "listed": "listed only"}[s["basis"]]
        # what each test gave, never the number of copies beside the middle: 20 of the 22 MG90S lifted less than half of it
        basis += ": " + ", ".join(f"{kg(x['torque'])} ({x['who']})" for x in s["tests"]) if s.get("tests") else ", 1 copy" * (s["basis"] == "measured")
        use = f"{kg(s['torque'])} ({s['torque']:g})" + (f"; lifts {kg(s['lift'])} ({s['lift']:g})" if "lift" in s else "")
        least = s["torque"] * s["speed"] / s["volts"] / .85            # as stall_amps() in servos.py of the tool: less than this cannot be true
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


def literal(v, deep=0):
    """JSON as Python source: a line for every entry down to the second level, so that a change is easy to see."""
    if isinstance(v, dict) and v and deep < 2 and any(isinstance(x, (dict, list)) for x in v.values()):
        pad = "    " * (deep + 1)
        return "{\n" + "".join(f"{pad}{json.dumps(k)}: {literal(x, deep + 1)},\n" for k, x in v.items()) + "    " * deep + "}"
    if isinstance(v, dict):
        return "{" + ", ".join(f"{json.dumps(k)}: {literal(x, 2)}" for k, x in v.items()) + "}"
    if isinstance(v, list):
        return "[" + ", ".join(literal(x, 2) for x in v) + "]"
    return {None: "None", True: "True", False: "False"}[v] if v is None or isinstance(v, bool) else json.dumps(v, ensure_ascii=False)


def between(text, new, mark, source):
    """Replaces what stands between the two marker lines."""
    lines = text.split("\n")
    a, b = (next(i for i, l in enumerate(lines) if l.startswith(mark) and word in l) for word in (f"{source}, written by web/make_servos.py: do not edit here", f"end of {source}"))
    return "\n".join(lines[:a + 1] + new.rstrip("\n").split("\n") + lines[b:])


def files():
    raw = SOURCE.read_text(encoding="utf-8")
    servos = json.loads(raw)["servos"]
    table = {s["name"]: entry(s) for s in servos}
    yield ROOT / "web/servos.json", raw
    power = "POWER = " + literal(json.loads(POWER.read_text(encoding="utf-8")))
    for name, mark, new, source in ((f"{CORE}/servo_table.py", "#", python(table), "servos.json"), (f"{CORE}/battery_table.py", "#", power, "power.json"),
                                    ("web/engine.js", "//", javascript(table), "servos.json"), ("skills/itwalks/references/servos.md", "<!--", markdown(servos), "servos.json")):
        yield ROOT / name, between((ROOT / name).read_text(encoding="utf-8"), new, mark, source)


def main():
    old = [(p, new) for p, new in files() if not p.exists() or p.read_text(encoding="utf-8") != new]
    for p, new in old:
        if "--check" not in sys.argv:
            p.write_bytes(new.encode())
        print(("out of date: " if "--check" in sys.argv else "written: ") + str(p.relative_to(ROOT)))
    return 1 if old and "--check" in sys.argv else 0


if __name__ == "__main__":
    sys.exit(main())
