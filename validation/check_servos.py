#!/usr/bin/env python3
"""Reads servo measurements and asks about what looks odd. It never rejects a row: honest tests have broken every rule in here.

    python validation/check_servos.py                                   all rows of servos-measured.csv
    python validation/check_servos.py other.csv
    python validation/check_servos.py --issue text.txt --link URL       the text of a "I tested a servo" issue: questions, then rows for the table

Exit code 0 also with questions; 2 if the file cannot be read. No packages needed.
"""
import argparse
import csv
import io
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TABLE = HERE.parent / "skills/itwalks/references/servos.json"
COLUMNS = ["servo", "voltage_V", "quantity", "value", "unit", "claimed", "method", "units_tested", "independence", "source", "how_read", "licence", "note"]
KG_CM = .0980665                                      # N m
STRENGTH = ("stall torque", "largest load lifted", "torque it can still lift", "static torque held")       # what may be compared with a listing
plain = lambda t: re.sub(r"[^a-z0-9]", "", str(t).lower())


def number(text):
    """The first number in a cell, or None. "1.3-1.5" gives 1.3, ">0.8" gives 0.8, "0,6" gives 0.6."""
    m = re.search(r"\d+(?:\.\d+)?", str(text or "").replace(",", "."))
    return float(m[0]) if m else None


def known(name, servos):
    """The entry of servos.json that this servo name contains, the longest spelling first."""
    hits = [(len(plain(x)), s) for s in servos for x in (s["name"], *s["also"]) if plain(x) in plain(name)]
    return max(hits, key=lambda h: h[0])[1] if hits else None


def slip(share):
    """Which wrong unit would explain a torque this far off?"""
    for factor, words in ((1000, "grams where kilograms belong"), (10, "millimeters where centimeters belong, or ounce inches"), (100, "centimeters where meters belong"),
                          (.001, "kilograms where grams belong"), (.1, "centimeters where millimeters belong, or N m where kg cm belongs"), (.01, "meters where centimeters belong")):
        if .4 <= share / factor <= 1.3:
            return f" Is it {words}?"
    return ""


def questions(rows, servos):
    """[(row number from 0, question)]"""
    out, groups = [], {}
    for i, r in enumerate(rows):
        ask = lambda q: out.append((i, q))
        volts, value, unit, what = number(r.get("voltage_V")), number(r.get("value")), (r.get("unit") or "").strip(), (r.get("quantity") or "").lower()
        for key, words in (("servo", "Which servo is it?"), ("quantity", "What was measured?"), ("value", "What is the number?"), ("source", "Where can one read about it?"), ("units_tested", "How many copies were tested?"), ("method", "How was it measured?")):
            if not (r.get(key) or "").strip():
                ask(words)
        if volts is None:
            ask("How many volts did the servo get?")
        elif not 3 <= volts <= 26:
            ask(f"{volts:g} V is unusual for such a servo. Is that right?")
        s = known(r.get("servo"), servos)
        if what.startswith(STRENGTH) and "against" not in what and value is not None:
            torque = {"kgcm": value, "nm": value / KG_CM, "ncm": value / KG_CM / 100, "ozin": value * .072}.get(plain(unit))
            if torque is None:
                ask(f"Which unit is {unit!r}? Write the strength in kg cm.")
                continue
            near = s and volts and abs(volts / s["volts"] - 1) <= .3
            listed = number(r.get("claimed"))
            listed = listed * (1 if plain(unit) == "kgcm" else torque / value) if listed and value else (s["claimed"] / KG_CM if near and s["claimed"] else None)
            if listed:
                share = torque / listed
                if not .25 <= share <= 1.3:
                    ask(f"{torque:.3g} kg cm is {share:.0%} of the listed {listed:.3g}.{slip(share)} If the number is right, a second copy would help.")
            elif not .3 <= torque <= 100:
                ask(f"{torque:.3g} kg cm is unusual for a hobby servo. Grams, kilograms, millimeters and centimeters are easy to mix up.")
            pulls = re.search(r"single pulls ([\d. /]+)", r.get("note") or "")
            pulls = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", pulls[1])] if pulls else []
            if len(pulls) > 1 and max(pulls) > 1.1 * min(pulls):
                ask(f"The pulls differ by {max(pulls) / min(pulls) - 1:.0%}. Did the servo get warm, or the supply sag?")
            groups.setdefault((r.get("servo"), r.get("source"), volts), {})["torque"] = (i, torque * KG_CM, s if near else None)
        elif what == "stall current" and value is not None:
            amps = value / 1000 if plain(unit) == "ma" else value
            if not .1 <= amps <= 15:
                ask(f"{amps:g} A blocked is unusual. Milliamps for amps?")
            groups.setdefault((r.get("servo"), r.get("source"), volts), {})["amps"] = amps
        elif what.startswith(("no-load speed", "speed without load")) and value is not None:
            speed = {"rads": value, "degs": value / 57.3, "rpm": value * .1047, "s60deg": 1.047 / value if value else None}.get(plain(unit))
            if speed is None or not 1 <= speed <= 40:
                ask("Which unit is the speed in? Hobby servos do 2 to 20 rad/s, that is 0.5 to 0.05 s for 60 degrees.")
            else:
                groups.setdefault((r.get("servo"), r.get("source"), volts), {})["speed"] = speed
    for (_, _, volts), g in groups.items():           # a motor cannot give more than it takes in
        if "torque" in g and "amps" in g:
            i, torque, s = g["torque"]
            speed = g.get("speed") or (s and s["speed"] * volts / s["volts"])           # a motor turns faster with more volts
            if speed and torque * speed > .85 * volts * g["amps"]:
                out.append((i, f"Torque times speed is {torque * speed / volts / g['amps']:.0%} of volts times amps; more than 85% should not be possible. One of the four is off, often the listed speed or the amps."))
    return sorted(out)


# ---- the form on GitHub

LABELS = {"servo": "Which servo?", "shop": "Shop and month", "copies": "How many copies did you test?", "volts": "Volts at the plug while it lifts", "lifts": "Heaviest weight it lifted, three tries, in grams",
          "arm": "Distance from the shaft to the string, in cm", "stick": "The stick: weight in grams and length in cm", "amps": "Amps at the heaviest lift", "speed": "Seconds for 60 degrees, without load and with half the heaviest load", "note": "Anything else?"}


def form(text):
    """The text of an issue -> {id: answer}. GitHub writes '### Label' above each answer."""
    parts = re.split(r"^### +(.+?)\s*$", text.replace("\r", ""), flags=re.M)
    said = {plain(a): b.strip() for a, b in zip(parts[1::2], parts[2::2])}
    return {k: "" if said.get(plain(v), "") == "_No response_" else said.get(plain(v), "") for k, v in LABELS.items()}


def from_form(f, link=""):
    """Rows for servos-measured.csv, and what only the form can tell. The text is a stranger's: one line, short, and nothing a spreadsheet would run."""
    cell = lambda t, n=200: re.sub(r"\s+", " ", str(t)).strip().lstrip("=+-@")[:n]
    asks, nums = [], lambda t: [float(x) for x in re.findall(r"\d+(?:\.\d+)?", str(t).replace(",", "."))]
    lifts, arm, stick = nums(re.sub(r"(?<!\d)(\d)[,.](\d{3})\b", r"\1\2", f["lifts"]))[:3], number(f["arm"]), nums(f["stick"])[:2]      # "1,200 g" is 1200
    base = dict(servo=cell(f["servo"], 80), voltage_V=cell(f["volts"], 40), units_tested=cell(f["copies"], 40), independence="hobbyist", source=cell(link), how_read="our form", licence="free to use, says the sender")
    rows = []
    if lifts and arm:
        own = stick[0] * stick[1] / 2 if len(stick) == 2 else 0              # a stick pulls at its middle
        pulls = [(g * arm + own) / 1000 for g in lifts]
        rows.append(dict(base, quantity="largest load lifted", value=f"{max(pulls):.3g}", unit="kg cm", method=f"weight on a stick, {arm:g} cm from the shaft, best of {len(lifts)}",
                         note=cell("single pulls " + " / ".join(f"{p:.3g}" for p in pulls) + f"; bought: {f['shop'] or 'not said'}")))
        if max(lifts) < 5:
            asks.append(f"{max(lifts):g} grams? That looks like kilograms.")
        if len(lifts) < 3:
            asks.append("Three tries, please: one lift can be luck.")
        if len(stick) < 2:
            asks.append("What does the stick weigh, and how long is it? It pulls on the servo too.")
        t = nums(f["speed"])[:2]
        if len(t) == 2 and t[1] > t[0] > 0:
            guess = max(lifts) * arm / 2000 / (1 - t[0] / t[1])               # torque falls in a straight line with speed
            if not .49 <= guess / max(pulls) <= 1.55:
                asks.append(f"The two speeds fit a servo of about {guess:.2g} kg cm, the lift says {max(pulls):.2g}. Is there a wrong decimal?")
        elif len(t) == 2:
            asks.append("With a load a servo is slower, but here it is not. Are the two times swapped?")
        if t and t[0] > 0:
            rows.append(dict(base, quantity="speed without load", value=f"{t[0]:g}", unit="s/60 deg", method="as sent in", note=""))
    else:
        asks.append("The weights in grams and the distance in cm are what we need most.")
    if number(f["amps"]) is not None:
        rows.append(dict(base, quantity="current at the heaviest lift", value=cell(f["amps"], 20), unit="A", method="as sent in", note=""))
    return rows, asks


def main():
    a = argparse.ArgumentParser(description="Asks about odd servo measurements. Never rejects one.")
    a.add_argument("file", nargs="?", default=HERE / "servos-measured.csv")
    a.add_argument("--issue", help="a file with the text of an issue made with our form, or - for the standard input")
    a.add_argument("--link", default="", help="the address of that issue")
    a = a.parse_args()
    servos = json.loads(TABLE.read_text(encoding="utf-8"))["servos"]
    try:
        if a.issue:
            rows, first = from_form(form(sys.stdin.read() if a.issue == "-" else Path(a.issue).read_text(encoding="utf-8")), a.link)
        else:
            with open(a.file, encoding="utf-8-sig", newline="") as f:
                rows, first = list(csv.DictReader(f)), []
            if not rows or "servo" not in rows[0]:
                raise ValueError("no rows with a column `servo`")
    except (OSError, ValueError, csv.Error) as e:
        print(f"cannot read it: {e}")
        return 2
    asked = questions(rows, servos)
    for q in first:
        print("? " + q)
    for i, q in asked:
        print(f"? {'' if a.issue else f'row {i + 2}, '}{rows[i].get('servo')}, {rows[i].get('quantity')}: {q}")
    print(f"{len(rows)} rows read, {len(first) + len(asked)} questions, none rejected.")
    if a.issue and rows:
        text = io.StringIO()
        csv.DictWriter(text, COLUMNS, lineterminator="\n", restval="").writerows(rows)
        print("\nFor servos-measured.csv, once the questions are answered:\n" + text.getvalue(), end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
