#!/usr/bin/env python3
"""Checks and writes the two data files of the quiet pages.

    python web/make_pages.py            after a change of validation/known.json, references/presets.json or a preset's robot file
    python web/make_pages.py --check    writes nothing, says what is wrong or out of date (the tests do this too)

The website holds only the folder web/, so the page known.html cannot read the sources where they lie. web/known.json is a copy;
web/presets.json is references/presets.json with each robot.json put into it as `robot`.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KNOWN, PRESETS = ROOT / "validation/known.json", ROOT / "skills/itwalks/references/presets.json"
VERDICTS = ("WALKS", "WALKS, WITH PROBLEMS", "DOES NOT WALK")
text = lambda v: isinstance(v, str) and v.strip() != ""
link = lambda v: isinstance(v, str) and v.startswith("https://")
whole = lambda v, top: isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= top


def known_faults(k):
    """What is wrong with known.json, in words. A page about our misses must not lose one on the way."""
    out, n, done = [], len(k["robots"]), k["status"] == "done"
    if k["status"] not in ("open", "done"):
        out.append("status must be open or done")
    if not done and (n or k["scores"]):
        out.append("there are results, so status must be done")
    if done:
        out += [f"{key} is missing" for key in ("version", "date", "rule", "scoring") if not text(k[key])]
        if not n or not k["scores"]:
            out.append("status is done, but robots or scores are empty")
        elif k["scores"][0]["right"] != sum(r["right"] is True for r in k["robots"]):
            out.append("the first score is ours: it must be the number of robots with right = true")
        if not any("lways" in s["who"] for s in k["scores"]):
            out.append("the score of always answering \"it walks\" is missing")
    for s in k["scores"]:
        if not (text(s["who"]) and s["of"] == n and all(whole(v, n) for v in (s["right"] if isinstance(s["right"], list) else [s["right"]]))):
            out.append(f"score of {s['who']!r}: right must be 0 to {n}, of must be {n}")
    for r in k["robots"]:
        bad = [key for key, ok in (("name", text(r.get("name"))), ("link", link(r.get("link"))), ("body", text(r.get("body"))), ("servo", text(r.get("servo"))),
                                   ("happened", r.get("happened", {}).get("walked") in ("yes", "badly", "no") and text(r["happened"].get("says")) and link(r["happened"].get("link"))),
                                   ("predicted", r.get("predicted", {}).get("verdict") in VERDICTS), ("right", isinstance(r.get("right"), bool))) if not ok]
        if bad:
            out.append(f"{r.get('name', 'a robot without a name')}: missing or wrong: {', '.join(bad)}")
    return out


def preset_faults(p):
    out = []
    for r in p["presets"]:
        for x in r["numbers"]:
            if not (link(x["url"]) if x["basis"] in ("published", "computed", "builder") else x["basis"] == "estimate" and x["read"].startswith("Estimate")):
                out.append(f"{r['id']}, {x['what']}: needs a link, or the word estimate")
        if "ur drawing" not in r["note"] or "ot made or approved" not in r["note"]:
            out.append(f"{r['id']}: the note must say that it is our drawing and not approved by the project")
    return out


def files():
    raw = KNOWN.read_text(encoding="utf-8")
    p = json.loads(PRESETS.read_text(encoding="utf-8"))
    faults = known_faults(json.loads(raw)) + preset_faults(p)
    for r in p["presets"]:
        r["robot"] = json.loads((ROOT / f"skills/itwalks/robots/{r['id']}.json").read_text(encoding="utf-8"))
    p["about"] = "Written by web/make_pages.py from skills/itwalks/references/presets.json and robots/ID.json: do not edit here. " + p["about"]
    return faults, {ROOT / "web/known.json": raw, ROOT / "web/presets.json": json.dumps(p, ensure_ascii=False) + "\n"}


def main():
    faults, new = files()
    for f in faults:
        print("wrong: " + f)
    if faults:
        return 1
    old = [p for p, t in new.items() if not p.exists() or p.read_text(encoding="utf-8") != t]
    for p in old:
        if "--check" not in sys.argv:
            p.write_bytes(new[p].encode())
        print(("out of date: " if "--check" in sys.argv else "written: ") + p.relative_to(ROOT).as_posix())
    return 1 if old and "--check" in sys.argv else 0


if __name__ == "__main__":
    sys.exit(main())
