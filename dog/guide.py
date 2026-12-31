"""The shopping list, the building guide and their pictures, from the same model as the print files: every count comes from the drawing. dog.py calls it."""
import math
from collections import Counter

import numpy as np

import bench
from shapes import *  # noqa: F401,F403

DAY = "27 December 2026"
FLASH, TELL_US = "https://abdumutalipabay0.github.io/itwalks/flash.html", "https://github.com/abdumutalipabay0/itwalks/issues"
PRINTED, INKY = "#7b848f", "#3d424a"         # the graphite and the black parts, lighter in the pictures of the guide, so that one sees their edges

SERVOS = {"DS3235": (20.00, "https://www.robotdigg.com/product/1849", "DS3235SG servo 180 degree 25T coreless", "DS3235 or DS3235SG, the coreless one. **Not RDS3235:** it has a second axle on its bottom and does not go into the thigh. For 180 degrees. 270 works too, but take all of one kind. [Another shop](https://integy.shop/products/servos-digital-servos-for-rc-cars-boats-planes-helicopters-c30374) has it for 28"),
          "DS3225": (16.98, "https://www.ebay.com/itm/123872582846", "DS3225 servo 180 degree 25T", "Not RDS3225: it has a second axle on its bottom. For 180 degrees. 270 works too, but take all of one kind"), "DS3218": (19, None, "DS3218 servo 180 degree 25T", "Not RDS3218: it has a second axle on its bottom. For 180 degrees. 270 works too, but take all of one kind"),
          "MG996R": (4.99, "https://waveshare.com/MG996R-Servo.htm", "MG996R servo metal gear", "Copies differ a lot: test one before you buy the others, from the same shop")}
AT_SIX = {"DS3235": (2.05, 15), "DS3225": (1.89, 15), "DS3218": (1.30, 12), "MG996R": (.96, 8)}         # what a good one was measured to hold at the 6 V of its regulator, N m (skills/itwalks/references/servos.json); how long the stick is for the bottle, cm

# what to buy, by kind of shop: (name, how many the dog needs: a number or a name from the drawing, pieces in a pack, packs in the first and in the second order, dollars for a pack, is that a price we saw, what to search for, what it is for, link: price or size)
SHOP = [
    ("Servos, electronics, battery. One large marketplace has all of it", [
        ("{servo} servo", "servo", 1, (2, 11), None, True, None, None, None),
        ("Metal servo horn, round, 20 mm, 25 teeth, four M3 threads on a circle of 14 mm", "horn", 10, (1, 1), 13, True, "25T round metal servo horn 20mm M3", "Not in the bag of the servo. Never a plastic arm. The same one, sold singly: [FIT0037](https://www.dfrobot.com/product-638.html), 3.20 each", "https://www.ebay.de/itm/196101496742"),
        ("Battery 3S LiPo 2200 mAh, 50C, XT60, about 107 x 34 x 25 mm", 1, 1, (1, 0), 41, True, "3S LiPo 2200mAh 50C XT60", "Up to 34.5 wide, 26 high and 150 long fits", "https://www.stefansliposhop.de/en/batteries/sls-xtron/sls-xtron-50c/sls-xtron-2200mah-3s1p-11-1v-50c-100c::2147.html"),
        ("LiPo alarm, plugs onto the balance plug", 1, 1, (1, 0), 3, False, "LiPo voltage alarm 1-8S", "Lies in the drawer behind the battery", None),
        ("Regulator 6 V, 10 A, for 3S", "regulator", 1, ("all", 0), 24.99, True, "Hobbywing UBEC 10A", "Each feeds {per} servos. Two versions, both go onto the tray: 30603003 (V2), 45 x 20 x 16.2 mm, and the older 30603000, 43 x 32 x 12.5 mm, which costs more", "https://www.hobbywingdirect.com/collections/ubec/products/ubec-10a"),
        ("ESP32 DevKitC with WROOM-32, 38 pins, 55 x 28 mm", 1, 1, (1, 0), 10.20, True, "ESP32 DevKitC WROOM-32 38 pin", "The brain. Your phone talks to it over its own WiFi", "https://www.mouser.com/ProductDetail/356-ESP32-DEVKITC32E"),
        ("USB cable with data, Micro-USB on the side of the ESP32, 1 m", 1, 1, (1, 0), 4, False, "Micro-USB data cable 1m", "Many old ones only charge. Another board may have USB-C: look at its socket", None),
        ("PCA9685 board, 16 channels, 62 x 25 mm, pins soldered on", 1, 1, (1, 0), 6, False, "PCA9685 16 channel servo driver", "A copy will do: only signals run through it. [The original](https://www.adafruit.com/product/815) costs 15", None),
        ("5 V converter for 12 V input, 1 A or more, about 22 x 17 mm", 1, 1, (1, 0), 3, False, "mini buck converter 5V MP1584", "Only for the ESP32. Many arrive set to any voltage: step 2 sets it", None),
        ("Schottky diode 1N5817", 1, 10, (1, 0), 2, False, "1N5817", "Between that converter and the ESP32: so the USB cable may be in while the battery is on", None),
        ("Perfboard 3 x 7 cm, 10 x 24 holes, 2.54 mm", 1, 5, (1, 0), 4, False, "perfboard 3x7 cm double sided", "The power board", None),
        ("Pin strip 40 x 1, 2.54 mm", 2, 10, (1, 0), 4, False, "male pin header 40 pin 2.54", "50 pins on the power board", None),
        ("Bare solid copper wire, 1.5 mm2, 20 cm", 1, 1, (1, 0), 1, False, "solid copper wire 1.5 mm2", "The rails on the back of the power board. Strip a piece of house cable", None),
        ("Jumper wires, female to female, 10 to 15 cm", 20, 40, (1, 0), 4, False, "dupont jumper female female 10cm", "12 signals, 4 from the ESP32 to the PCA9685, 2 from the power board to them, and 2 that you cut in half: for the 5 V converter and for the thin wire of the battery", None),
        ("Capacitor 2200 uF, 16 V, 12.5 mm thick, 25 long", "regulator", 5, (1, 0), 3, False, "2200uF 16V low ESR", "One for each regulator, on the power board", None),
        ("Resistors 30k and 10k, metal film, 1%, 1/4 W", 1, 1, (1, 0), 2, False, "metal film resistor kit 1%", "So that the dog knows how full its battery is", None),
        ("Plug XT60E-M for a panel", 1, 1, (1, 0), .85, True, "XT60E-M panel mount male", "In the back. It is the switch: pull it, and the dog is off", "https://www.tme.com/us/en-us/details/xt60e-m"),
        ("Plugs XT60 for wires, male and female", 1, 1, (1, 0), 2, False, "XT60 connector pair", "Between the plug in the back and the fuse: there the tail comes off its cables", None),
        ("Blade fuse 20 A in a holder with 14 AWG wire", 1, 1, (1, 0), 3, True, "inline blade fuse holder 14AWG 20A", "In the plus wire", "https://www.zoro.com/optifuse-in-line-for-regular-blade-14awg-20a-lpr-01b-14b/i/G213839982"),
        ("Wire: 1 m 14 AWG red and black, 1 m 18 AWG red and black; heat shrink; solder", 1, 1, (1, 0), 15, False, "silicone wire 14AWG 18AWG", "Soft silicone wire", None),
        ("Servo extension 150 mm", 4, 1, (1, 3), .60, True, "servo extension 150mm", "The cables of the knees are too short without it", "https://www.dfrobot.com/product-829.html"),
        ("Braided sleeve 6 mm, 1 m, black", 1, 1, (1, 0), 4, False, "braided cable sleeve 6mm", "Around both cables of a leg where they bend at the hip", None),
        ("Cable ties 2.5 x 100 mm", 30, 100, (1, 0), 3, False, "cable ties 2.5x100", None, None)]),
    ("Screws and bearings", [
        ("Ball bearing 625ZZ, 5 x 16 x 5 mm", "bearing 625ZZ", 10, (1, 0), 7.30, True, "625ZZ bearing", "Hip and knee", "https://www.123-3d.co.uk/123-3D-Ball-bearing-625ZZ-10-pack-i1672.html"),
        ("Ball bearing 6704-2RS, 20 x 27 x 4 mm", "bearing 6704", 1, (1, 3), 5.99, True, "6704-2RS bearing 20x27x4", "Around the axles of the roll joints. Also sold as 61704. One comes first: the test piece needs it", "https://vxb.com/products/mr6704-2rs-ball-bearing-double-sealed-bore-dia-20m"),
        ("Heat-set insert M3, 5.7 long, 4.6 outside", "insert M3", 100, (1, 0), 10.99, True, "heat set insert M3 5.7mm", "Hole 4.0 mm. The ones with 5.0 outside do not fit", "https://www.prusa3d.com/product/heat-set-inserts-m3-standard-100-pcs/"),
        ("Heat-set insert M3 short, 3 long, 4.6 outside", "insert M3 short", 100, (1, 0), 10.99, True, "heat set insert M3 3mm short", "Under the ear beside the cable of a servo", "https://www.prusa3d.com/product/heat-set-inserts-m3-short-100-pcs/"),
        ("Heat-set insert M5, 5.8 long, 7.1 outside", "insert M5", 50, (1, 0), 11.99, True, "heat set insert M5 5.8mm", "Hole 6.5 mm. For the axles", "https://www.prusa3d.com/product/heat-set-inserts-m5-short-50-pcs/"),
        ("Screw M3 x 8, socket head", "screw M3x8", 100, (1, 1), 6, True, "M3x8 socket head 100 pcs", "Nearly everywhere", "https://www.zoro.com/zoro-select-m3-050-socket-head-cap-screw-black-oxide-steel-8-mm-length-100-pk-m070000300008/i/G2947734"),
        ("Screw M3 x 12, socket head", "screw M3x12", 50, (0, 1), 5, False, "M3x12 socket head", "The two shoulders", None),
        ("Screw M3 x 6, button head", "screw M3x6 button", 50, (1, 0), 5, False, "M3x6 button head ISO 7380", "The middle of each horn. A higher head would block the leg", None),
        ("Screw M5 x 12, button head", "axle M5x12", 10, (1, 0), 4, False, "M5x12 button head ISO 7380", "The axles. Not longer: the tip would touch the servo", None),
        ("Washer M3, 6 mm outside, DIN 433", "washer M3 6 mm", 100, (1, 0), 4, False, "M3 washer DIN 433", "Under all screws in servo ears and in the hubs", None),
        ("Washer M3, 7 mm outside, DIN 125", "washer M3 7 mm", 100, (1, 0), 3, False, "M3 washer DIN 125", "Under the screws in the horns of hip and knee", None),
        ("Nut M3", "nut M3", 100, (1, 0), 2, False, "M3 nut", "Behind the battery plug", None),
        ("Thread lock, medium (blue)", 1, 1, (1, 0), 7, False, "medium threadlocker 243", "One drop into the metal thread, never on the plastic", None)]),
    ("Filament", [
        ("PETG, graphite grey, 1 kg", "graphite PETG", 1000, (1, "rest"), 20, True, "PETG 1kg graphite grey", "Body, thighs", "https://www.matterhackers.com/store/c/thriftymake-filament/thriftymake-petg"),
        ("PETG, black, 1 kg", "black PETG", 1000, (1, "rest"), 20, True, "PETG 1kg black", "Forks, shins, window, back plate, test pieces and helpers", "https://www.matterhackers.com/store/c/thriftymake-filament/thriftymake-petg"),
        ("TPU 95A, black, 500 g", "black TPU", 500, (1, 0), 35, True, "TPU 95A black", "Feet, rings and all that is soft", "https://www.prusa3d.com/en/product/prusament-tpu-95a-jet-black-500g-nfc/")]),
]
EXTRA = [("LiPo charger with balancer", 38, True, "LiPo balance charger 3S", "If you have none", "https://megadron.pl/en/products/skyrc-imax-b6-mini-charger-7945.html"),
         ("TPU 95A in your own color", 27, True, "TPU 95A orange", "For the orange rings of the pictures: bed `B4_rings`. Black ones do the same", "https://www.3djake.com/esun/etpu-95a-clear-orange"),
         ("Raspberry Pi Camera Module 2 or 3, four M2 x 6", 25, False, "Raspberry Pi Camera Module 3", "Behind `window_camera`. It needs a Raspberry Pi, on the deck", "https://www.raspberrypi.com/products/camera-module-3/")]


def money(d):
    return "DS3218" in d.SERVO or "DS3225" in d.SERVO


def counts(d, items, W):
    n = Counter(i.name for i in items)
    n["servo"], n["horn"] = sum(i.kind == "servo" for i in items), n["horn"] + n["roll horn"]
    n["screw M3x6 button"], n["regulator"] = n["horn"], 3 if money(d) else 2
    own = {k: c + d.SPARE.get(k, 0) for k, (c, *_) in d.PRINT.items()}
    for k, c in own.items():
        color = d.COLOR.get(k, "graphite")
        n[f"{'black' if color == 'accent' else color} {d.PRINT[k][1]}"] += c * W[k]["grams"]
    return n


def shopping(d, items, W):
    """-> [(group, [(name, needs, pieces in a pack, packs first, packs then, dollars, seen, search, note, link)])]"""
    n, out = counts(d, items, W), []
    for group, L in SHOP:
        rows = []
        for name, k, pack, (a, b), price, seen, search, note, link in L:
            need = k if isinstance(k, int) else n[k]
            if k == "servo":
                price, link, search, note = SERVOS[d.SERVO]
                name, seen = name.format(servo=d.SERVO), link is not None
            a = need if a == "all" else a
            weight = "PETG" in str(k) or "TPU" in str(k)
            if b == "rest":
                b = max(math.ceil(need * 1.08 / pack) - a, 0)                                   # some filament goes into skirts and first tries
            assert (a + b) * pack >= need, f"{name}: {a + b} packs of {pack} are not enough for {need}"
            note = (note or "").replace("{per}", "four" if money(d) else "six")
            shown = f"{need:.0f} g" if weight else f"{need} + 1 spare" if k == "servo" else str(need)
            rows.append((name, shown, f"{pack} g" if weight else pack, a, b, price, seen, search, note, link))
        out.append((group, rows))
    return out


def total(rows, which=(0, 1)):
    return sum((r[5] or 0) * sum((r[3], r[4])[i] for i in which) for _, L in rows for r in L)


def whose(d, beside, what, file):
    """The first line of a paper, where two sets of them lie beside each other: for which servo this one is, and where the other one lies. The DS3225 takes the parts of the DS3235, but a third regulator and so another power board."""
    if not beside:
        return ""
    return f"**You have DS3225 servos?** They need a third regulator and another power board, so take [the {what} for DS3225]({beside}{file}).\n\n" if d.SERVO == "DS3235" else (
        f"**This {what} is for DS3225 servos,** which need three regulators. For DS3235 take [the other {what}]({beside}{file}).\n\n")


def parts(d, items, W, plates, beside=""):
    rows = shopping(d, items, W)
    text = []
    for group, L in rows:
        text.append(f"**{group}**\n\n| Part | The dog needs | Pieces in a pack | Order 1, packs | Order 2, packs | Dollars | Search for | |\n|---|---|---|---|---|---|---|---|")
        for name, need, pack, a, b, price, seen, search, note, link in L:
            cost = "?" if price is None else f"{'' if seen else 'about '}{price * (a + b):.0f}"
            text.append(f"| {name} | {need} | {pack} | {a or ''} | {b or ''} | {cost} | {search} | {note}{f' ([link]({link}))' if link else ''} |")
        text.append("")
    more = "\n".join(f"| {name} | {'' if seen else 'about '}{price} | {search} | {note} ([link]({link})) |" for name, price, seen, search, note, link in EXTRA)
    unknown = [f"{(a + b) * pack} {name}" for _, L in rows for name, _, pack, a, b, price, *_ in L if price is None]
    less = f", **without the {' and the '.join(unknown)}, for which we have no price**" if unknown else ""
    large = {k: v for k, v in bench.too_large(d).items()}
    bed = f"**A bed of 210 x 210 mm is enough:** the longest part is {{a}} mm, and everything lies in the middle." if d.BED >= 210 else (
        f"They are made for **your printer of {d.BED:g} x {d.BED:g} mm**. " + ("" if not large else "**These do not fit on it:** " + ", ".join(f"`{k}` ({v[0]} x {v[1]} mm, {W[k]['grams']:.0f} g, {(W[k]['minutes'] or 0) / 60:.0f} hours)" for k, v in large.items()) + ". Ask a friend, a makerspace or a print service with a bed of 210 mm for them; their files lie in `print/`. You need them only after the first leg."))
    bed += (f" The stand is {d.SHORT:.0f} mm lower than the legs are long: put books under its feet, so that the legs hang free." if d.SHORT > 1 else "")
    own = [k for k in d.PRINT if k not in d.HELPERS]
    grams = lambda K: sum((d.PRINT[k][0]) * W[k]["grams"] for k in K)
    hours = lambda K: sum(d.PRINT[k][0] * (W[k]["minutes"] or 0) for k in K) / 60
    beds = "\n".join(f"| `{name}` | {', '.join(f'{c} x {k}' if c > 1 else k for k, c in has.items())} | {walls} walls, {infill:.0%} | {h:.1f} | {g:.0f} |" for name, has, walls, infill, of, color, h, g in plates)
    single = "\n".join(f"| `{file_name(d, k)}` | {c}{f' + {d.SPARE[k]} spare' if k in d.SPARE else ''} | {W[k]['grams']:.{int(W[k]['grams'] < 10)}f} | {(W[k]['minutes'] or 0) / 60:.1f} |" for k, (c, *_) in d.PRINT.items())
    pins = "\n".join(f"| the {who} | {a} to {b} | {k} |" for k, (who, a, b) in enumerate(feeds(d), 1))
    n, third = sum(SHOP[0][1][0][3]), next(r[4] for r in SHOP[0][1] if r[1] == "regulator")          # so many servos are bought; what one more regulator costs
    apart = n * (SERVOS["DS3235"][0] - SERVOS["DS3225" if d.SERVO == "DS3235" else d.SERVO][0])
    other = ("**Another servo.** The larger dog for DS3235 and DS3225 is [there](../README.md). It has strength to spare." if d.SERVO == "MG996R" else
             "**Another servo.** " + (f"The DS3225 has the same case and takes the same parts. {n} of them cost about {apart:.0f} dollars less, but a third regulator costs {third:.0f} more. We recommend the DS3235 all the same" if d.SERVO == "DS3235" else
                                      f"The DS3235 has the same case and takes the same parts. {n} of them cost about {apart:.0f} dollars more, but the dog then needs only two regulators, and that saves {third:.0f}. If you still have to buy servos, we recommend the DS3235") + ": a knee gets short blows at every step, and it stands further away from its limit. "
             "The DS3218 has the same case too, but it is weaker and needs shorter legs: ask your agent for the dog with DS3218. MG996R: a smaller dog with its own files, in [mg996r/](mg996r/), at the limit of its servos.")
    a = math.ceil(max(max(b[3] - b[0], b[4] - b[1]) for b in (bench.lying(d, k).bounding_box() for k in d.PRINT)))
    return f"""# Parts

This is what you buy and what you print for the dog. Do both in two steps: first one leg that moves, then the rest. `dog.py` writes this list from the drawing: when you change the dog, every number here follows.

## Buy

{whose(d, beside, "shopping list", "parts.md")}**Order 1** is one leg, all electronics and the battery: about {total(rows, (0,)):.0f} dollars. **Order 2** is the rest: about {total(rows, (1,)):.0f}. Together **about {total(rows):.0f} dollars** with one spare servo and all filament, without shipping{less}. **No charger for LiPo batteries yet?** Then it belongs to order 1: another {EXTRA[0][1]} dollars, [this one]({EXTRA[0][5]}) for instance.
**The two columns "Order" count packs**, not pieces. A dollar figure without "about" is from a shop page seen on {DAY} (euros and pounds at 1.17 and 1.27); "about" is a guess. The words in "Search for" work in any large shop, the link shows the size that we mean.

{chr(10).join(text)}
**If you need it or like it**

| Part | Dollars | Search for | |
|---|---|---|---|
{more}

{other}

**Tools:** soldering iron, hex keys 2.5 mm (one at least 100 mm long, for the shoulders, and one with a short arm of 20 mm), 2 mm and 3 mm, side cutters, multimeter, steel ruler, clamp, kitchen scale up to 5 kg, kitchen thermometer with a probe, hot glue, tweezers, a pen for paint lines, a few sheets of printer paper, a drill with 3.5 and 6 mm for the stick of step 3. A little grease and a drop of all-purpose glue.

## Print

Two materials: PETG for everything hard, TPU for everything soft. Three settings: **legs 6 walls and 40%, body 3 walls and 15%, soft parts 2 walls and 10%**, always gyroid, 0.2 mm layers, 0.4 mm nozzle. **No part needs support.** Every file lies the right way.

`print/plates/` has full beds, in the order in which you build. {bed.format(a=a)} PrusaSlicer takes walls, infill and the brim of hull, tail and feet from the file. In another slicer set them yourself: walls and infill stand in the name, the brim is 5 mm.

| Bed | On it | Set | Hours | Grams |
|---|---|---|---|---|
{beds}

The dog weighs {grams(own):.0f} g of plastic and prints in {hours(own):.0f} hours at 60 mm/s; test pieces, gauges, stand and the window for a camera take {grams(d.HELPERS):.0f} g and {hours(d.HELPERS):.0f} hours more, two spare shins {sum(n * W[k]["minutes"] for k, n in d.SPARE.items()) / 60:.0f} hours. By PrusaSlicer. A fast printer needs about 60% of that time.
Test pieces and the first leg together: {sum(h for name, *_, h, g in plates if name[0] in 'AB'):.0f} hours. Then come the second parcel and {sum(h for name, *_, h, g in plates if name[0] in 'CD'):.0f} hours of printing.

- **Leave supports off,** even if the slicer warns of bridges in hull, nose, tail and thigh and of an overhang in the fork. The longest bridge is 20 mm, above the roll servos, and everything that hangs is held on two sides.
- PETG, not PLA: PLA gets soft beside warm servos. PLA is fine for stand and gauges.
- **Window and back plate** lie on their face. On a smooth sheet they shine. Or cut the window from 1.5 mm black acrylic by [window.svg](print/window.svg), 1:1, and hold it with thin double-sided tape.
- **Nose and tail** have thin posts in their openings that carry an edge or a floor while it prints. Break them out.

<details><summary>Every part alone</summary>

| File | Times | Grams each | Hours each |
|---|---|---|---|
{single}

</details>

## Which cable goes where

**Anywhere: the phone finds them.** Only on the power board {'three' if money(d) else 'two'} regulators share the work, so each leg stays on the columns of its own:

| Plugs of | Columns | Regulator |
|---|---|---|
{pins}

From the pin above each plug, row C, a yellow jumper goes to any channel of the PCA9685.
"""


def plugs(d):
    """[(servo, regulator, column)] in the order of the channels"""
    legs, joints = ("FL", "FR", "RL", "RR"), ("roll", "thigh", "knee")
    G, used, out = d.groups(), Counter(), []
    three = {"FL": (0, 0, 0), "FR": (1, 1, 1), "RL": (0, 2, 2), "RR": (1, 2, 2)}                 # four servos on each of three regulators
    for n in legs:
        for k, j in enumerate(joints):
            g = three[n][k] if money(d) else 0 if n[1] == "L" else 1
            out.append((f"{n} {j}", g + 1, G[g][0] + used[g]))
            used[g] += 1
    return out


def feeds(d):
    """What hangs on each regulator, in words, and the columns of the power board that belong to it: [(who, first, last)]. Within them every plug may stand anywhere: the phone finds it."""
    who = ("front left leg and back left roll", "front right leg and back right roll", "back hips and knees") if money(d) else ("left legs", "right legs")
    return [(w, g[0], g[0] + g[1] - 1) for w, g in zip(who, d.groups())]


def sense(d):
    """What measures the battery, on the power board: the column of the thin wire in row A (its 30k sits at the other end, so that a short in it is harmless), the first and the last column of the 10k beside it; below the first one, in row B, a pin for the wire to the ESP32.
    Down the last one a bare leg runs to the minus wire, so no plus wire may cross it. And the column of a single pin on the minus wire, for the PCA9685."""
    return (4, 5, 9, 17) if money(d) else (7, 8, 12, 13)


def phone(step, what):
    """The pages of the phone in a step, side by side. firmware/sim/guide.mjs takes these pictures."""
    return f"![{what}](pictures/phone_{step:02d}.webp)"


def file_name(d, k):
    n, of, _, walls, infill = d.PRINT[k]
    return f"{k}_{n}x_{d.COLOR.get(k, 'graphite')}_{of}_{walls}walls_{infill * 100:.0f}.stl"


def at(*what, else_=None):
    """what: (link, names or None for all, how far apart along its way), ... -> a function that says for a thing where it is shown: a distance, or None for not at all."""
    def f(i):
        for link, names, far in what:
            if (i.link == link or (link.endswith("*") and i.link.startswith(link[:-1]))) and (names is None or i.name in names):
                return far
        return else_
    return f


SMALL = ("screw M3x8", "washer M3 6 mm", "washer M3 7 mm")
STEPS = [
    dict(key="test", hours=1, part="First weekend: one leg that moves", intro="Print bed A first. While the soft parts and the leg (beds B) print, steps 2 and 3 can be done. A good first evening ends when {all_reg} regulators show 6.0 V.",
         time="{hA} hours of printing, an hour of work", need="bed `A_test_first`, a servo, a horn, one bearing 625ZZ and the 6704, one insert of each kind, {n_test} M3 x 8, soldering iron, steel ruler, a few sheets of printer paper", title="Print the test pieces and measure your horn", look=dict(turn=25, tilt=30), text="""Everything the dog needs from your printer is in these three pieces.

- **`TEST_FIRST_servo`** is the knee end of a real thigh. Press an M3 insert and a short M3 insert into two holes that lie across from each other (how: step 4). A servo goes in with its cable end first, tilted, and sits without rattling. Fix it with two M3 x 8 in the ears. The 625ZZ goes in with the thumb or a gentle vice, and stays.
- **`TEST_FIRST_plate`**: a horn on a servo slides into the groove and lies flat, four M3 x 8 meet its threads. The M5 insert goes in flush. The 6704 goes into its seat, and it **slides by hand onto the stub of the axle, without rattling**.
- **Now the height of your horn.** Push the metal horn fully onto the shaft of the servo in its pocket. Lay the steel ruler over horn and post. It should lie flat on both. If it rocks, lay sheets of printer paper between the ruler and the lower of the two until it lies still: a sheet is 0.1 mm. **One sheet: leave it.** Two or more: make new files. Our number is an estimate, and it decides how the joints fit: do not skip this.

**New files.** Get [uv](https://docs.astral.sh/uv/) and [the whole project](https://github.com/abdumutalipabay0/itwalks/archive/refs/heads/main.zip), not only the folder `dog`. Change the number at the top of `dog/dog.py`, then in that folder: `uv run dog.py`. Seconds later all files are new.

- Horn higher than the post: add that to `face` in `CASES`. Lower: take it off.
- Too tight or too loose: `FIT` (pockets), `PRESS` (seats of the bearings) or `AXLE` (axle of the roll joint), by 0.03 to 0.1.

Or say it to your coding agent, in the folder of the project: "My horn is 0.3 mm higher than the post. Make the print files new." With the skill itwalks one command does it, here our {face} and your 0.3: `itwalks.py dog . --set HORN_HEIGHT={higher}`"""),
    dict(key="power", hours=4, time="about 4 hours", need="perfboard, pins, copper wire, {n_reg} capacitors, two resistors, diode, {n_reg} regulators, 5 V converter, panel plug, XT60 pair, fuse, wire, heat shrink, all three boards, 8 jumpers, multimeter", title="Power and boards on the table", look=dict(turn=-35, tilt=48), text="""Everything lies on the table and works before anything is screwed into the dog.

**The power board**, by this plan, hole by hole:

![Plan of the power board](pictures/power_board.svg)

1. {strips}: rows D, E, F for the plugs of the servos (signal, plus, minus), row C for the yellow jumpers. And two single pins, in B{r_mid} and F{r_pin}.
2. On the back join each pin of row C with the pin beside it in row D: one drop of solder. These links cross nothing.
3. **Plus:** a bare copper wire along row E, one piece for each group. The pieces must not touch each other. **Minus:** one piece along row F, over the whole length.
4. The capacitors, stripe to minus{caps}. The 10k resistor from A{r_mid} to A{r_end}: its far leg goes down column {r_end} on the back to the minus wire. On the back join A{r_plus}, A{r_mid} and B{r_mid}.
5. The regulators: cut the plugs off their [output wires](https://www.hobbywing.com/en/products/ubec-10a-2-6s152). Has yours two pairs? They are in parallel, use both. Solder red flat onto the plus wire of its group, black onto the minus wire.{far}

**The harness:**

6. Panel plug: 10 cm of 14 AWG, on its other end the **female** half of the XT60 pair. Here the tail comes off later.
7. Male half: its red wire goes through the fuse. 4 cm behind the fuse it splits: lay the stripped ends of the red input wires of {all_reg} regulators and of the 5 V converter beside it, and one leg of the **30k resistor**. Wind a strand of copper around them and solder. The same with the black ones, without the resistor. Two layers of heat shrink over each splice, but shrink them only after the check below.
8. The thin wire: cut a jumper in half. Solder one half to the other leg of the 30k, heat shrink over the whole resistor; its other end goes into A{r_plus}. The fuse does not protect so thin a wire, the resistor does: that is why it sits here and not on the board.
9. The 5 V converter: cut another jumper in half. One half to its minus, the other one through the diode to its plus, the ring away from the converter. **Leave their sockets off the ESP32 for now.** Later the diode lets the USB cable and the battery be in at the same time.

**First without the battery.** Set the multimeter to beep:

- It beeps from the plus of the panel plug to the red splice, and from its minus to the black splice and to row F.
- It does not beep between the plus and the minus of the panel plug, between rows E and F, and between rows D and E. A short beep at first is a capacitor.
- All as it should be? Now shrink the heat shrink.

**Plus and minus on the wrong side kill all servos at once.** So does a drop of solder between two rows.

**The battery.** Charge it before the first use, with its balance plug in, on stone or tiles, and stay beside it. Pull its plug whenever you stop: the electronics alone empty it within a day, and that ruins it. A swollen or dented one goes to recycling.

**Then the volts.** Battery on, no servo plugged in, the ESP32 still off:

- Each regulator to **6.0 V**: one version has a jumper, another three small switches. See its label, then measure: plus on row E, minus on row F.
- The converter to **5.0 to 5.2 V**, before the diode. Many have a small screw: turn it until the meter shows that. Battery off, and only now its two sockets onto 5V and GND of the ESP32.

**The boards** by the drawing below. From B{r_mid} a jumper to pin 33 of the ESP32: so the phone knows how full the battery is. From F{r_pin} one to a free GND of the PCA9685, so that the minus does not hang on one single wire. V+ of the PCA9685 stays empty: the current of the servos never runs through it.

![Wiring](pictures/wiring.svg)"""),
    dict(key="program", hours=.75, time="45 minutes", need="a computer with Chrome or Edge, the USB cable, your phone, a clamp, a servo, a horn, 2 M3 x 8, 1 M3 x 6, a bottle and a flat stick as below", title="The program, and the first servo", look=None, text=f"""{phone(3, "The page that loads the robot, and the phone with one servo")}

1. Open **[flash.html]({FLASH}#{{page}})** on the computer, in Chrome or Edge. At the bottom *{{dog}}* must be underlined. Battery off, the USB cable into the ESP32, *Load the program*. The page says the rest. Your board is not in its list? Most often the cable only charges.
2. Cable out, battery on. Scan the code on its last page with your phone. That joins the WiFi of the dog, and the page of the dog opens; if not: 192.168.4.1. There is no internet in this WiFi. Stay all the same.
3. Take a photo of that last page too: the password stands on it.
4. ••• on the phone shows the volts of the battery. Compare them with your multimeter: 0.3 beside it is fine. More? Look at the two resistors.

**Test the first servo before you buy the others.** The stick: flat, at most 4 mm thick, with three holes in a row, 7 mm apart: 3.5, 6 and 3.5 mm. Its end is 15 cm from the middle hole.

1. **Battery off.** Clamp the servo to the table. Its plug goes onto column {{c_first}} of the power board, **the brown or black wire on row F**: one row beside it can kill the servo. A yellow jumper from the pin above it to channel 0 of the PCA9685.
2. Battery on. *The horns are not on*, hands away: the servo goes to its middle and holds it. Push the horn on, two of its threads level, and put the M3 x 6 into its middle. Then the stick onto the horn with two M3 x 8. *Done*.
3. *Try one servo*, then *0*, hands away. It swings by 30 degrees, again and again. The end of the stick moves **8 cm**: the servo turns 180 degrees. {{travel}}
4. *Stop*. Hang **{{lift}} kg** on the stick, a bottle of water, {{arm}} cm from the shaft, then *0* again: it has to lift that. If it cannot, do not buy more of them. Does it swing down first? *Stop*, and the stick to the other side.
5. *Stop*, *Done*, battery off."""),
    dict(key="inserts", hours=.25, time="15 minutes for one leg", need="soldering iron at 230 degrees; for this leg {i_long} M3 inserts, {i_short} short ones, 2 M5", title="Press in the inserts", look=dict(turn=-130, tilt=28), show=at(("FL_thigh", ("thigh",), 0), ("FL_thigh", ("insert M3", "insert M3 short"), 26), ("FL_shin", ("shin",), 0), ("FL_shin", ("insert M5",), 30), ("FL_hip", ("fork",), 0), ("FL_hip", ("insert M5",), 30)), spread={"FL_hip": (0, 0, 60), "FL_shin": (30, 0, -50)},
         text="""Slowly, until the insert is flush. Let it cool before you touch it.

- **Thigh**, {i_thigh}: the two holes at each end, where the cable of a servo leaves, take the **short** ones.
- **Fork and shin**, one M5 each, **from outside** through the round boss, until it is flush with the bottom of the wide hole. The head of the screw will lie on it, metal on metal."""),
    dict(key="middle", hours=.25, time="5 minutes for each servo", need="`horn_jig`; now 2 servos, 2 horns, 2 M3 x 6 button heads; thread lock, a pen", title="Every servo to its middle, then the horn", look=dict(turn=-62, tilt=48), show=None, text="""**Before anything is screwed together.** Battery off, plug the servos in, the brown or black wire on row F. Battery on, *The horns are not on*, hands away. Every servo goes to its middle and holds it for ten minutes; then tap again.

1. Push the metal horn on loosely and put the cap of the jig with the right name over it. The four holes must show the four threads.
2. They do not? Take the horn off, turn it by a quarter and try again. The shaft has 25 teeth and the horn four threads, so one of the four quarters fits to within 2 degrees. The phone takes out the rest.
3. Fix the horn with one **M3 x 6 button head** and a drop of thread lock in the thread of the shaft. A higher head would block the leg.
4. Write the name of the joint on the servo. *Done*, battery off.

| Cap | Threads turned by | For |
|---|---|---|
| ROLL | 0 degrees | all four roll servos: they tilt a leg to the side |
| HIP L, HIP R | {hip} | the upper servo in a left, a right thigh |
| KNEE L, KNEE R | {knee} | the lower one |"""),
    dict(key="thigh", hours=.5, time="half an hour", need="thigh, cover, heel, strip, 2 bearings 625ZZ, hip and knee servo with horns, {s_thigh} M3 x 8, {w_thigh} washers of 6 mm", title="Thigh: two bearings, two servos", look=dict(turn=-118, tilt=24), show=at(("FL_thigh", ("thigh",), 0), ("FL_thigh", ("bearing 625ZZ",), 32), ("FL_thigh", ("hip servo", "knee servo"), 46), ("FL_thigh", ("washer M3 6 mm",), 72), ("FL_thigh", ("screw M3x8",), 84), ("FL_thigh", ("cover",), 96), ("FL_thigh", ("heel", "strip"), 34)), horns=46, text="""1. Press a 625ZZ into each round seat of the outer wall.
2. The **knee servo** first: its cable end goes down into the box, tilted by about 18 degrees, then the other end swings in. Lay its cable along the wall up to the hip, plug first out through the hole in the round end.
3. The **hip servo** the same way, its cable through the same hole.
4. {s_thigh} M3 x 8 through the ears, each with a **washer of 6 mm**: the holes in the ears are almost as large as the heads.
5. Lay both cables side by side into the channel of the round end, towards the horns, and press the soft **strip** in over them. It clamps them.
6. Click in the **heel** at the knee and the **cover** between the servos.

All four thighs are the same part. For the right side turn it round."""),
    dict(key="fork", hours=.4, time="20 minutes", need="fork, {s_fork} M3 x 8, {w_fork} washers of 7 mm, M5 x 12, 6 cm of sleeve, a cable tie", title="Hip fork onto the thigh", look=dict(turn=-128, tilt=22), show=at(("FL_thigh", None, 0), ("FL_hip", ("fork", "insert M5"), 52), ("FL_hip", ("horn",), 0), ("FL_hip", ("axle M5x12",), 44), ("FL_hip", SMALL, None)), extra="hip_screws", lift={"fork": (0, 0, 52), "insert M5": (0, 0, 52), "axle M5x12": (0, 40, 52)}, text="""1. `fork_a` goes to front left and back right, `fork_b` to front right and back left. The solid axle points away from the middle of the dog.
2. Pull the sleeve over both cables. Thread them through the window of the fork that lies **towards the head of the dog**, plugs first, one after the other.
3. Slide the fork over the thigh. The middle screw of the horn runs in the groove.
4. {s_fork} M3 x 8 with **washers of 7 mm** through the opening in the hub into the horn. Tighten crosswise. **No thread lock yet**, they come out once more in step 8.
5. The M5 x 12 from outside, a drop of thread lock in the insert. **Tighten it fully:** it clamps nothing that turns, the leg swings freely all the same.
6. Look between the raised ring inside the outer cheek and the thigh: there is 0.3 mm of air, three sheets of paper. When the dog falls on its side, this ring takes the blow before the bearing gets it. No air at all? Then `face` from step 1 is wrong.
7. A cable tie around both cables and the web beside the window, in the groove. The loop between strip and tie stays loose, about 2 cm."""),
    dict(key="shin", hours=2, time="20 minutes, then an evening of testing and a night", need="shin, foot, {s_shin} M3 x 8, {w_shin} washers of 7 mm, M5 x 12, your phone, clamp, kitchen scale, thermometer, thread lock, a pen", title="Shin and foot. One leg that moves", look=dict(turn=-128, tilt=14), show=at(("FL_thigh", None, 0), ("FL_hip", None, 0), ("FL_shin", ("horn",), 0), ("FL_shin", None, 0)), lift={"shin": "down", "insert M5": "down", "axle M5x12": "knee", "foot": "foot", "screw M3x8": "knee_screws", "washer M3 7 mm": "knee_washers"}, text="""The same joint once more: groove over the horn, {s_shin} M3 x 8 with washers of 7 mm, no thread lock yet, M5 x 12 fully tight. Push the foot on until it clicks, with a drop of glue. Brim off first.

**The phone gets to know it.** Clamp the fork to the edge of the table, its flat top level, the foot in the air. Battery off, both plugs onto the power board, columns {c_first} and {c_second}, the brown or black wires on row F, jumpers to channels 0 and 1. Battery on, hands away, *Start*.

{shots_leg}

1. *What moved?* Tap the foot of the front left leg, then the picture that does the same as yours. After two servos tap *Nothing*, then *The rest is not built yet*.
2. *Go on*. The leg goes to its zero. Press the arrows until it stands as on the phone, then *It fits*: first the hip, then the knee.
3. {asks_leg} Then *Walk*: your first leg walks in the air.

**Test this leg before you print and buy the rest.** Draw a line of paint across horn and plastic of both joints. Tap *Hold still*: now it stands as in the dog.

1. **The blow:** push the kitchen scale up against the foot until it shows **{press} kg, ten seconds**. That is {press_nm} N m at the knee, the worst step in the simulation. The horn must not slip and nothing cracks. Not more: at {stall_kg} kg even a good servo gives way.
2. **The heat:** start with a full battery. Hang **{warm} kg** on the foot, a bag with a bottle, **for 20 minutes**: what the knee bears on average. Hang it so low that it can fall only 2 cm, your feet out of the way: the leg lets go by itself when the battery is low, and after 30 minutes. Do not tap *Walk* while it hangs. Hold the thermometer to the case of the knee servo, through the slots. **Below 55 degrees: go on.** Above: leave the covers off and test again, or print the thighs in ASA. The servos sit in a box, and PETG gives way at 70 to 80 degrees. Take the bag off, then *Let go*.
3. **The night:** battery off, and leave the leg until tomorrow. Plastic gives way a little under new screws. Then take out the {s_fork} + {s_shin} horn screws of hip and knee one after the other, put a drop of thread lock into the thread of the horn, not on the screw and not on the plastic, and tighten again. New lines of paint. At the hip you will not get there again without taking nose or tail and a shoulder off.
4. The leg weighs about {leg} g.

All good? Then order the rest and print the beds C and D: {hCD} hours."""),
    dict(key="more", hours=5, part="Second round: the dog", intro="With the second parcel. A good place to stop is after step 12: all four legs hang and turn freely. Do the wiring rested.",
         time="about 5 hours", need="the stick of step 3; 3 thighs with cover, heel, strip; 3 forks, 3 shins, 3 feet; 10 servos, 10 horns, 10 M3 x 6; per leg what steps 6 to 8 say", title="Three more legs, ten more horns", look=None, text="""**First the ten new servos, one after the other:** the stick on, •••, *Try a servo*, hands away. 8 cm, like the first one? {ten} Battery off whenever you plug one in or out.

Then steps 4 to 8 again, three times, without scale, thermometer and phone; the night stays. For the horns there is now a menu. Pull out the plugs of the finished leg, or it jumps too. Then ••• and *All servos to the middle*.

| Leg | Fork | Shin | Caps of the jig |
|---|---|---|---|
| front left (done) | `fork_a` | `shin_left` | HIP L, KNEE L |
| front right | `fork_b` | `shin_right` | HIP R, KNEE R |
| back left | `fork_b` | `shin_left` | HIP L, KNEE L |
| back right | `fork_a` | `shin_right` | HIP R, KNEE R |

The four **roll servos** get their horns with the cap ROLL. The spare servo stays in its bag.

Now all other inserts, about an hour:

- **Hull:** {i_hull_end} at each end for the servos (short ones below) and the shoulders, {i_lid} on top for the lid, {i_tray} inside for the tray.
- **Shoulders:** {i_shoulder} each on the outer side. **Tail:** one for the latch. **Lid:** only in the holes that you will use."""),
    dict(key="roll", hours=.5, time="half an hour", need="hull, 4 servos with their horns, {s_ears} M3 x 8, {s_ears} washers of 6 mm", title="Roll servos into the hull", look=dict(turn=32, tilt=30), show=at(("trunk", ("hull",), 0)), extra="roll", text="""Two at each end, from outside. Cable end first, down, tilted, then swing the top in. M3 x 8 with washers of 6 mm."""),
    dict(key="legs", hours=1, time="an hour, and a night", need="4 legs, {s_roll} M3 x 8, {s_roll} washers of 6 mm, a hex key of 100 mm, thread lock", title="Hang on the legs", look=dict(turn=28, tilt=24), show=None, extra="legs", text="""1. Put four M3 x 8 with their washers and a little grease under the washers into the holes at the bottom of the hub. The opening lets your fingers in.
2. Push the leg onto the horn of the roll servo.
3. Tighten the four screws through the four channels in the axle.
4. Here too: leave it over night, then one screw after the other out, a drop of thread lock into the horn, in again. After step 12 the shoulder is on, and only the long key gets there."""),
    dict(key="shoulder", hours=1, time="an hour", need="2 shoulders, 4 bay covers, 4 bearings 6704, {s_long} M3 x 12, fuse, XT60 pair, 4 cable ties", title="Shoulders: the second bearing", look=dict(turn=62, tilt=-6, zoom=1.7, look_at=(140, 0, -20), floor=False), second=("back", "The back shoulder, seen from inside the dog. Left in the wall the fuse, right the XT60 pair", dict(turn=24, tilt=24)), show=None, extra="shoulder", text="""1. **The back shoulder on the table first,** as in the second picture: tie the **fuse** on one side of the wall in its middle and the plugged **XT60 pair** on the other, two ties through the slots. The female half looks to the tail, as the arrow does, the long wires to the hull.
2. Two 6704 into each shoulder, from the side of the hull. They sit 1 mm deeper than they need to: along the axle only the horn holds the leg.
3. Slide the four **bay covers** into the grooves at the ends of the hull, from above. Deck and lid will hold them.
4. **Cables first.** Put the two plugs of each leg through the window of the loose shoulder, from outside to inside, and on through the opening in the end of the hull.
5. Now push the shoulder over both axles until it meets the hull, and pull the cables along. {s_long_each} M3 x 12, deep in the holes of the end plate.

Every joint is now held on both sides. Turn each leg by hand through its whole way: it must run free, and no cable may get tight."""),
    dict(key="tray", hours=2.5, time="two to three hours", need="tray, stand, the boards of step 2, {s_tray} M3 x 8, 4 servo extensions, 12 jumpers, cable ties, hot glue, heat shrink{solder}", title="Electronics", look=dict(turn=45, tilt=46), show=None, extra="tray", text="""1. Boards onto the tray, a cable tie around each. The ESP32 stands on its two high walls, USB port to the left, jumpers on its pins below.
2. Lower the tray into the hull, {s_tray} M3 x 8.{third}
3. Battery off. Plug in the servos, the brown or black wire on row F. **Anywhere, the phone finds them;** only {feeds}, so that no regulator does the work of two. Twelve jumpers from row C to any channels of the PCA9685. The knees need the extensions.
4. Push the two plates of the stand into each other and put the dog on it, its feet in the air. Pull the XT60 pair apart and plug the battery straight onto the long wires. Hands away. On the phone •••, *Find the wires again*, then tap what moves, twelve times. One does not move? The phone says which. *All 12 found*: battery off.
5. **Now nothing may shake loose.** The dog hits the floor four times a second, and one lost signal makes a leg go limp. A drop of **hot glue** on every row of plugs, heat shrink over every joint with an extension, and one cable tie at each opening of the hull that takes the pull of the cables."""),
    dict(key="close", hours=1, time="an hour", need="tail, back plate, cap, nose, window, USB plug, lid, {s_close} M3 x 8, {n_nut} nuts", title="Tail, nose, lid", look=dict(turn=38, tilt=30), show=None, extra="close", text="""1. **Tail:** break ten thin walls out, they were only for the printer: six in the wide hollow around the hole for the plug, four in the hollow above the opening for the battery. Panel plug from outside into its pocket, {s_plug} M3 x 8, {n_nut} nuts behind. The eye of the soft **cap** goes under one of the screws.
2. Plug the two halves of the XT60 together. Tail on, {s_cover} M3 x 8. Click the black **back plate** over them.
3. **Nose:** break the five thin posts out of its opening. Nose on, the {s_cover} screws go in through the opening. Then click in the black **window**, or `window_camera` with a Raspberry Pi camera behind it. To get it out again, a fingernail in the gap.
4. **Lid**, {s_lid} M3 x 8. It closes the body, and only then does the body stop twisting. Press the plug into the USB hole."""),
    dict(key="battery", hours=.25, time="10 minutes", need="drawer, 2 stops, latch, {s_latch} M3 x 8, battery, alarm", title="Battery drawer", look=dict(turn=215, tilt=26), show=None, extra="battery", text="""Screw the **latch** to the tail, only so tight that it still turns by hand. Plug the two stops into the holes in front of and behind the battery, leads to the back. The alarm goes onto the balance plug and lies behind the battery. Latch aside, slide the drawer in until its rim stops at the tail, the thick leads come out at the top of its door. Latch down: it clicks.

**Do not plug the battery in yet.** The plug is the switch: plugged in, the dog is on; pull it, and it is off. Pull it whenever you stop. Is the USB cable in too? Then tap *Servos off* first. Keep the plug where your hand finds it.

Later: walks nose-heavy or tail-heavy? Move battery and stops by one hole, 8 mm."""),
    dict(key="zero", hours=1, time="an hour", need="stand, both gauges, steel ruler, your phone, the soft rings", title="Straight legs, on the stand", look=dict(turn=40, tilt=16), show=None, extra="stand", text="""{shots_zero}

1. The dog on its stand, its feet in the air. **Hands away:** a servo that gets its first signal jumps. Battery plug in, the phone back into the WiFi of the dog, *Go on*.
2. The phone shows one joint after the other as it should stand. Press the arrows until yours does, then *It fits*. Two helpers see it better than the eye:
   - **Roll:** lay the ruler across the deck, above the forks. The gap down to the fork is {feeler} mm, as thick as the plate of the gauge: slide its edge in.
   - **Hip, then knee:** hold the gauge against the leg, holes over the two round bosses, hook on the flat top of the fork, prongs around the shin. The hip is right when the hook lies flat, the knee when the prongs go on. The other gauge is for the right side.
   - **The first leg** has its zero already, set by eye. Hold the gauge against it too. It does not go on? At the end •••, *Set the zero again*.
3. {asks_dog}
4. Press the soft rings on: they snap over the bosses, the notch over the wedge. The dog falls on them, not on its screws."""),
    dict(key="walk", hours=2, time="an evening", need="a towel, a floor, thread lock, a pen", title="The first steps", look=None, text="""{shots_walk}

1. **Still on the stand,** hands away: *Stand*. Listen: no servo should hum loudly. Push the stick: it walks in the air. Then *Lie down*. The legs fold, and the servos let go.
2. **On the floor:** set it on a towel just as it lies. *Stand*, hands away: it gets up slowly. It never does that by itself.
3. The stick drives it, the two small arrows let it step sideways, *Stop* makes it stand still. *Servos off* lets go at once, from the height at which it stands.
4. After a minute without a command **it lies down by itself**, and also when the battery is low: standing warms the knees as much as walking.
5. **After ten minutes of walking** put your finger on a knee servo, then the thermometer. Above 60 degrees: *Lie down* until it is cool.
6. **After half an hour** tighten the screws of the knees and the eight axles once more: they are free from outside. Look at the lines of paint. Has one moved at a hip or a roll joint? Then that shoulder comes off, see below.
7. *Lie down*, battery off, plug out."""),
]


def tilts(d):
    a = d.horn_angles()
    return f"{abs(a['HIP L']):.0f} degrees, left and right the other way", f"{abs(a['KNEE L']):.0f} degrees, left and right the other way"


def power_board(d):
    """The power board from above: -> [(shape, color, stuff)] flat on the table, row A behind"""
    (x, y), a, b, *_ = d.BOARDS["power board"]
    z = d.FLOOR + d.BOARDS["power board"][4] + .85
    return [(place(s.translate((-x, -y, -z)), turn("z", 180)), c, m) for name, s, c, m, _ in d.boards() if name in ("power board", "pins") and x - a / 2 - 1 < (s.bounding_box()[0] + s.bounding_box()[3]) / 2 < x + a / 2 + 1 and (s.bounding_box()[1] + s.bounding_box()[4]) / 2 > y - b / 2 and s.bounding_box()[1] > 14]


def scene(d, items, step):
    """-> [(corners, triangles, color, stuff)] of one picture of the guide"""
    F = bench.frames(d)
    key, extra, lift = step["key"], step.get("extra"), step.get("lift", {})
    out = []

    def put(i, off=(0, 0, 0), F=F):
        R, t = F[i.link]
        V, T = mesh(i.shape)
        out.append((V @ R.T + t + np.asarray(off, float), T, PRINTED if i.color == d.DARK else INKY if i.color == d.BLACK and i.kind == "print" else i.color, i.stuff))
    way = lambda i, F=F: F[i.link][0] @ (i.way / np.linalg.norm(i.way))
    front = lambda i: i.shape.bounding_box()[0] > 60

    def lay(shape, color, stuff="plastic", R=None, t=(0, 0, 0)):
        V, T = mesh(place(shape, R, t))
        out.append((V, T, color, stuff))
    if key == "test":
        flat = turn("x", -90)                                                                   # its open side looks up
        lay(place(d.test_servo(), t=(0, 0, d.L1)), PRINTED, R=flat, t=(-50, 0, d.OUT))
        lay(d.servo() + d.horn(), "#1d1f23", "gloss", R=turn("x", -14) @ turn("z", -90), t=(-50, 6, d.OUT + 52))
        lay(box((-28, -6, 0), (30, 6, .8)), "#c3c8ce", "metal", t=(-50, 0, d.OUT + 74))
        lay(d.ring(d.KNEE_BEARING), d.STEEL, "metal", t=(-50, 66, 0))
        lay(d.test_plate(), PRINTED, R=turn("x", 90), t=(26, 34, d.ARM))
        lay(d.ring(d.ROLL_BEARING), d.STEEL, "metal", t=(88.2, 34, 26))
        lay(d.horn(), d.METAL, "metal", R=turn("x", 180), t=(26, 34, 30))
        lay(d.horn_jig(), PRINTED, R=turn("z", 90), t=(26, -52, d.S.face - d.S.H + 5))
        return out
    if key == "power":
        for s, c, m in power_board(d):
            lay(s, c, m, t=(0, 0, 4))
        lay(d.regulator(), "#3a3d44", "metal", t=(-72, 24, 0)), lay(d.regulator(), "#3a3d44", "metal", t=(-72, -20, 0))
        lay(d.pair().translate((-(d.X - 7), 5.5, -13)), "#e0b32c", R=turn("z", 90) @ turn("x", 90), t=(-30, 62, 5))
        lay(d.fuse().translate((-(d.X - 9), -7, -8)), "#2a4f9e", t=(-70, 66, 0))
        lay(d.xt60().translate((-(d.END - d.PLUG_IN), 0, -d.PLUG)), "#e0b32c", R=turn("z", 180), t=(-4, 62, 5))
        for name, at_ in (("PCA9685", (6, -38)), ("ESP32", (66, 6)), ("5 V converter", (30, 60))):
            (x, y), a, b, _, below, _ = d.BOARDS[name]
            z = d.FLOOR + (below + .8 if 0 < below < 9 else below) + .05
            for n, s, c, m, _ in d.boards():
                q = s.bounding_box()
                if (n == name or n in ("pins",)) and abs((q[0] + q[3]) / 2 - x) < a / 2 + 1 and abs((q[1] + q[4]) / 2 - y) < b / 2 + 2:
                    lay(s.translate((-x, -y, -z)), c, m, t=(*at_, 9 if name == "ESP32" else 3 if name == "PCA9685" else 0))
        return out
    if key == "back":                                                                           # the back shoulder on the table, with fuse and XT60 pair; drawn in front, then turned round
        half = turn("z", 180)
        for i in items:
            if i.link == "trunk" and i.name in ("shoulder", "bearing 6704") and front(i) and i.kind != "insert":
                V, T = mesh(i.shape)
                out.append((V @ half.T, T, PRINTED if i.name == "shoulder" else i.color, i.stuff))
        tube = lambda color, *p: lay(join([M.batch_hull([ball(a, 1.8, 16), ball(b, 1.8, 16)]) for a, b in zip(smooth(np.array(p, float), 6)[:-1], smooth(np.array(p, float), 6)[1:])]), color, "rubber", R=half)
        lay(d.pair(), "#e0b32c", R=half), lay(d.fuse(), "#2a4f9e", R=half)
        x, plus, minus = d.X, "#c8322b", "#1d1f23"
        tube(minus, (x - 23, -7.6, 13), (x - 40, -8, 13), (x - 66, -9, 8), (x - 96, -10, -8), (x - 118, -12, d.BELLY + 3))
        tube(plus, (x - 23, -3.4, 13), (x - 36, -3, 13), (x - 43, 3, 14), (x - 37, 7, 13), (x - 25, 7, 13))
        tube(plus, (x - 25, 7, 21), (x - 42, 7, 21), (x - 68, 4, 12), (x - 98, 1, -8), (x - 122, 0, d.BELLY + 3))
        for y, color in ((-7.6, minus), (-3.4, plus)):
            tube(color, (x + 8, y, 13), (x + 24, y, 14), (x + 46, y - 1, 6), (x + 62, y - 3, -14), (x + 78, y - 4, d.BELLY + 3))
        for x0 in (x - 21, x + 5):                                                              # the two ties
            for y0, y1, z0, z1 in ((.7, 13.6, 7.6, 26.4), (-10, -.7, 4.6, 21.6)):
                lay(box((x0 - 1.3, y0, z0 - .9), (x0 + 1.3, y1, z1 + .9)) - box((x0 - 2, y0 - 1, z0), (x0 + 2, y1 - .9, z1)) if y1 > 5 else box((x0 - 1.3, y0, z0 - .9), (x0 + 1.3, y1, z1 + .9)) - box((x0 - 2, y0 + .9, z0), (x0 + 2, y1 + 1, z1)), "#f4f4f2", "gloss", R=half)
        lay(prism([(x - 20, -84), (x + 38, -84), (x + 38, -94), (x + 66, -78), (x + 38, -62), (x + 38, -72), (x - 20, -72)], d.BELLY, d.BELLY + 2, "z"), d.ACCENT, R=half)
        return out
    if key == "middle":
        A = d.horn_angles()
        w = d.S.W + .5 + 1.6
        for k, name in enumerate(A):
            lay(d.servo(), "#1d1f23", "gloss", t=(0, (k - 2) * w, d.S.face))
            lay(place(d.horn(), turn("z", A[name])), d.METAL, "metal", t=(0, (k - 2) * w, d.S.face))
        lay(d.horn_jig(), PRINTED, t=(0, 0, d.S.face + 34))
        return out
    if extra == "roll":
        for i in items:
            if i.link == "trunk" and i.name == "hull":
                put(i)
            elif i.link == "trunk" and (i.name in ("roll servo",) or (i.name in SMALL and abs(i.way[0]) > .5 and d.HX - 8 < min(abs(i.shape.bounding_box()[0]), abs(i.shape.bounding_box()[3])) < d.HX + 4)):
                far = 0 if not front(i) else {"servo": 55, "washer": 82}.get(i.kind, 95)
                put(i, way(i) * far)
            elif i.name == "roll horn":
                put(i, (0, 0, 0) if i.link[0] == "R" else (55, 0, 0))
        return out
    if extra in ("legs", "shoulder", "tray", "close", "battery", "stand"):
        F = bench.frames(d, {f"{n}_knee": d.MIDDLE["knee"] for n in bench.LEGS}) if extra == "stand" else F
        for i in items:
            if i.kind == "insert":
                if extra == "tray" and i.link == "trunk" and i.shape.bounding_box()[2] > 25 and i.way[2] > .5:
                    put(i)
                continue
            b = i.shape.bounding_box()
            if i.name == "bumper" and extra != "battery":
                continue
            if i.name == "bay cover" and extra in ("legs",):
                continue
            if i.name == "bay cover" and extra == "shoulder":
                put(i, (0, 0, 60 if front(i) else 0))
                continue
            if i.link != "trunk":
                off = (0, 0, 0)
                if extra == "legs" and i.link.startswith("FL") and i.name != "roll horn":
                    off = (70, 0, 0) if not (i.link == "FL_hip" and i.name in SMALL and abs(i.way[0]) > .5) else (150 if i.kind == "screw" else 136, 0, 0)
                put(i, off, F)
                continue
            if i.name in ("hull", "roll servo") or (i.name in SMALL and abs(i.way[0]) > .5 and d.HX - 8 < min(abs(b[0]), abs(b[3])) < d.HX + 4):
                put(i)
                continue
            if i.kind == "cable":
                if extra not in ("tray", "legs", "shoulder"):
                    put(i)
                continue
            if extra == "legs":
                continue
            if i.name in ("shoulder", "bearing 6704", "screw M3x12"):
                far = 0
                if extra == "shoulder" and front(i):
                    far = {"shoulder": 75, "bearing 6704": 45, "screw M3x12": 175}[i.name]
                put(i, (far, 0, 0))
                continue
            if extra == "shoulder":
                continue
            if i.name in ("USB plug", "bay cover"):
                if extra not in ("tray",) or i.name == "bay cover":
                    put(i, (0, 40, 0) if extra == "close" and i.name == "USB plug" else (0, 0, 0))
                continue
            inside = i.name in ("tray", "pins", "plugs", *d.BOARDS)
            tray_screw = i.name == "screw M3x8" and i.way[2] > .5 and b[2] < 10
            if inside or tray_screw:
                put(i, (0, 0, 0 if extra != "tray" else 85 if inside else 115))
                continue
            if i.name in ("fuse", "plug pair", "regulator 3"):
                put(i)
                continue
            if extra == "tray":
                continue
            lid = i.name == "lid" or (i.name == "screw M3x8" and i.way[2] > .5)
            back_ = b[3] < 0
            pack = i.name in ("drawer", "stop", "battery")
            if extra == "close":
                if pack or i.name == "latch" or (i.kind == "screw" and back_ and abs((b[1] + b[4]) / 2 - d.LATCH[0]) < 1 and b[2] < 6):
                    continue
                far = np.zeros(3)
                if lid:
                    far = np.array([0, 0, 45 if i.name == "lid" else 70])
                elif i.name == "nose":
                    far = np.array([60, 0, 0])
                elif i.name == "window":
                    far = np.array([98, 0, 0])
                elif i.kind == "screw" and i.way[0] > .5 and b[0] > 100:
                    far = np.array([86, 0, 0])
                elif back_:
                    far = np.array([{"tail": -50, "battery plug": -78, "back plate": -118, "cap": -140}.get(i.name, -95), 0, 0])
                put(i, far)
                continue
            put(i, (-150 if extra == "battery" and pack else 0, 0, 0), F)
        if extra == "shoulder":                                                                 # the plugs of a leg go through the window of the loose shoulder, and only then it is pushed on
            for w in (1, -1):
                for k in (-2.1, 2.1):
                    way_ = np.array([(d.X + 10 + k, 28, 17.8), (d.X + 48, 25, 19), (d.X + 77 + k, 19, 20), (d.X + 58, 9, 17 + k), (d.HX + 60, 6, 15 + k), (d.HX + 20, 5, 13 + k), (d.HX - 14, 5, 13 + k)]) * [1, w, 1]
                    lay(ribbon(smooth(way_, 5), smooth(np.array([(0, 0, 1.)] * len(way_)), 5), 3.9, 1.3), d.ACCENT, "rubber")
        if extra == "stand":
            z = d.BELLY - d.STAND_UP
            for s in (d.stand_along(), d.stand_across()):
                V, T = mesh(s.translate((0, 0, z)))
                out.append((V, T, "#c9cdd2", "plastic"))
            R, t = F["FL_hip"]
            V, T = mesh(d.gauge())
            out.append((V @ R.T + t, T, d.ACCENT, "plastic"))
            V, T = mesh(box((-d.X - 13, -115, d.TOP + d.LID), (-d.X + 13, 115, d.TOP + d.LID + 1.2)))
            out.append((V, T, "#c3c8ce", "metal"))
        return out
    down = turn("y", d.LEAN) @ [0, 0, -1.]
    for i in items:
        f = step["show"](i) if step.get("show") else None
        if i.link == "FL_hip" and extra == "hip_screws" and i.name in SMALL and abs(i.way[1]) > .5:
            put(i, (0, -46 if i.kind == "screw" else -34, 52))
            continue
        if step.get("horns") and i.name == "horn" and i.link in ("FL_hip", "FL_shin"):             # the horns are on the servos already
            put(i, (0, -step["horns"], 0))
            continue
        if f is None or (i.kind == "insert" and key not in ("inserts",)) or i.name in ("roll horn", "bumper"):
            continue
        off = way(i) * f
        if i.name in lift and i.link == ("FL_hip" if key == "fork" else "FL_shin"):
            u = lift[i.name]
            off = {"down": down * 58, "foot": down * 92, "knee": down * 58 + [0, 44, 0], "knee_shims": down * 58 + [0, 24, 0], "knee_screws": down * 58 + [0, -34, 0], "knee_washers": down * 58 + [0, -24, 0]}[u] if isinstance(u, str) else np.array(u, float)
        if key == "shin" and i.link == "FL_hip" and i.name in SMALL and abs(i.way[0]) > .5:
            continue
        off = off + step.get("spread", {}).get(i.link, 0) * np.ones(3)
        put(i, off)
    if key in ("fork", "shin"):
        for i in items:
            if i.kind == "cable" and i.shape.bounding_box()[0] > 40 and i.shape.bounding_box()[4] > d.Y0 + 20:
                near_ = i.shape ^ box((60, d.Y0 + (8 if key == "shin" else 21), -200), (200, 200, 200))         # as far as it is part of the leg
                V, T = mesh(near_)
                out.append((V, T, i.color, i.stuff))
    return out


def tally(d, items, W, plates, folder):
    """The numbers in the text of the guide, all from the drawing, the slicer and the simulation."""
    import json
    from pathlib import Path
    c = lambda link, name, axis=None: sum(i.link == link and i.name == name and (axis is None or abs(i.way[axis]) > .5) for i in items)
    hip, knee = tilts(d)
    known = folder.parent / "loads.json"
    loads = json.loads((known if known.exists() else Path(bench.HERE) / "loads.json").read_text())
    result = folder.parent / "walk/result.json"
    exam = json.loads((result if result.exists() else Path(bench.HERE) / "walk/result.json").read_text())
    warm = max(exam["load"].values())
    lever = d.L2 / 1000 * abs(math.sin(math.radians(d.LEAN))) * 9.81          # N m at the knee for each kg under the foot, as it stands
    blow, stall = loads["parts"]["walk"]["knee"][0] / 1000, loads["knee"]["stall"]
    six, arm = AT_SIX[d.SERVO]
    down = lambda v: f"{math.floor(v * 10 + 1e-6) / 10:.1f}"
    trunk = c("trunk", "screw M3x8")
    ears = c("trunk", "washer M3 6 mm")
    of = lambda name, test: sum(i.link == "trunk" and i.name == name and test(i.shape.bounding_box()) for i in items)
    ends = lambda b: d.HX - 9 < (abs(b[0]) + abs(b[3])) / 2 < d.HX + 1 and b[0] * b[3] > 0
    hours = lambda K: f"{sum(h for name, *_, h, g in plates if name[0] in K):.0f}"
    lift = down(.82 * six / 9.81 / (arm / 100))                          # four fifths of that: a good one does it, a bad copy does not
    for m in exam.get("must_lift") or ():                               # and not less than the exam of the walk asks for, brought to the volts and the stick of the test
        lift = max(lift, f"{m['grams'] / m['counted'] * six / 9.81 / (arm / 100):.1f}")
    asks = d.SERVO != "MG996R"                                       # strong servos are sold with 180 and with 270 degrees under one name: there the phone asks
    who = [f"the {w} on columns {a} to {b}" for w, a, b in feeds(d)]
    n = dict(hip=hip, knee=knee, lift=lift, face=f"{d.S.face:g}", higher=f"{d.S.face + .3:g}", arm=arm, page="dog-mg996r" if d.SERVO == "MG996R" else "dog-ds3235", strips="Twelve strips of four pins" if money(d) else "Eight strips of six pins", all_reg="all three" if money(d) else "both", caps=": they stand on rows G to J. On the back each plus leg crosses the minus wire on its way to row E, so put heat shrink around it" if money(d) else "", far=" The third one later stands in the nose of the dog. Leave its wires as they are: step 13 makes them longer." if money(d) else "", limp="Four servos" if money(d) else "Both legs of one side",
             ten="One that moves 11.5 cm goes back: later the phone looks at one knee only." if asks else "Another way is another kind, and goes back.", dog="Dog, MG996R" if d.SERVO == "MG996R" else "Dog, DS3225–35", feeler=f"{d.FEELER:.1f}", r_plus=sense(d)[0], r_mid=sense(d)[1], r_end=sense(d)[2], r_pin=sense(d)[3], c_first=plugs(d)[0][2], c_second=plugs(d)[1][2], feeds=", ".join(who[:-1]) + " and " + who[-1],
             shots_leg=phone(8, "What moved? Which one is it? The rest is not built yet. It fits. It holds"),
             travel="11.5 cm: 270. Both work, the phone asks for it later, but **take all of one kind**." if asks else "More, or less? It is of another kind: send it back.",
             asks_leg="*Does yours do the same?* " + ("*Yes*. *How far did it turn?* Tap the picture that looks like yours." if asks else "*Yes*."),
             shots_zero=phone(16, "All 12 found, and every joint as on the phone"), shots_walk=phone(17, "Ready. The stick. It lay down"),
             asks_dog="*Does yours do the same?* All feet swing the same way, together. One goes against the others? *No, one goes another way*, then tap it: it is put right at once." + (" Then it asks once more how far the servos turn. Now everything is saved." if asks else " Now everything is saved."), hA=hours("A"), hCD=hours("CD"), n_reg="three" if money(d) else "two",
             leg=f"{sum(W[i.file]['grams'] if i.kind == 'print' else i.grams for i in items if i.link.startswith('FL')):.0f}",
             press=down(blow / lever), press_nm=f"{blow:.1f}", stall_kg=down(six / lever), warm=f"{warm * stall / lever:.1f}",
             n_test=6,
             s_thigh=c("FL_thigh", "screw M3x8"), w_thigh=c("FL_thigh", "washer M3 6 mm"), s_fork=c("FL_hip", "screw M3x8", 1), w_fork=c("FL_hip", "washer M3 7 mm"), s_shin=c("FL_shin", "screw M3x8"), w_shin=c("FL_shin", "washer M3 7 mm"),
             i_long=c("FL_thigh", "insert M3"), i_short=c("FL_thigh", "insert M3 short"), i_thigh=c("FL_thigh", "insert M3") + c("FL_thigh", "insert M3 short"),
             s_ears=ears, s_roll=4 * c("FL_hip", "screw M3x8", 0), s_long=c("trunk", "screw M3x12"), s_long_each=c("trunk", "screw M3x12") // 2, s_tray=len(d.TRAY_SCREWS), s_lid=len(d.LID_SCREWS), s_plug=2, s_cover=2 * len(d.COVER_SCREWS), s_latch=1, n_nut=c("trunk", "nut M3"),
             i_hull_end=(of("insert M3", ends) + of("insert M3 short", ends)) // 2, i_lid=len(d.LID_SCREWS), i_tray=len(d.TRAY_SCREWS), i_shoulder=2 * len(d.COVER_SCREWS),
             solder=", wire, soldering iron, multimeter" if money(d) else "",
             third=f""" The third regulator stands on its edge in the nose, a cable tie through the two slots of the front end plate. It does not fit through the opening of that plate, only its wires do. So cut them in the middle and put the ends through. Between them solder pieces of wire that are at least as thick, red to red and black to black, until each wire is about 30 cm long. Heat shrink over each joint. Then plug in the battery as in point 4, with no servo on the power board: columns {' to '.join(map(str, feeds(d)[-1][1:]))} have to show 6.0 V, plus on row E, minus on row F.""" if money(d) else "")
    n["s_close"] = trunk - ears - n["s_tray"] - n["s_latch"]
    assert n["s_close"] == n["s_plug"] + 2 * n["s_cover"] + n["s_lid"], "the guide forgets a screw"
    return n


def build(d, items, W, plates, folder, pictures=True, say=print, beside=""):
    import re

    import studio
    folder.mkdir(exist_ok=True)
    n_ = tally(d, items, W, plates, folder)
    fill = lambda text: re.sub(r"\{(\w+)\}", lambda m: str(n_[m[1]]), text)
    wired = d.robot(wires=True)
    both_ = [sum(s["hours"] for s in L) for L in (STEPS[:8], STEPS[8:])]
    print_h = {k: sum(h for name, *_, h, g in plates if name[0] in k) for k in ("AB", "CD")}
    out = [f"""# Building the dog

{whose(d, beside, "guide", "build.md")}{"The pictures show the dog for DS3235 with its two regulators. Build the power board by the plan in step 2, not by the picture above it." + chr(10) * 2 if beside and money(d) else ""}This guide leads you from the printed parts to a dog that you drive with your phone. Begin with one leg: two servos are enough for it. Test that leg before you buy and print the rest.

About {both_[0]:.0f} hours of work for the first leg with all electronics, {both_[1]:.0f} for the rest; plan 25 to 30 the first time. That is **two weekends at the bench**, and between them two weeks or three for a second parcel and {print_h['CD']:.0f} hours of printing. Every step was played through on the computer: each part has a free way in, a straight hex key reaches each screw, a soldering iron each insert.

You need [parts.md](parts.md). Left and right are as the dog sees it. *Slanted words* stand on the phone or on the computer just so."""]
    for old in (folder.glob("step*") if pictures else ()):
        old.unlink()
    for n, s in enumerate(STEPS, 1):
        name = f"step{n:02d}_{s['key']}"
        image, shots = "", [(name, s["title"], s["look"], s)] if s["look"] else []
        if "second" in s:
            key, words, look = s["second"]
            shots.append((f"{name}_{key}", words, look, dict(key=key)))
        for name, words, look, what in shots:
            if pictures:
                bench.smaller(studio.photo(folder / f"{name}.png", scene(d, wired, what), size=(1200, 860), **(dict(turn=35, tilt=30, floor=what["key"] in ("legs", "test", "power", "zero", "battery", "close", "tray", "back")) | look)))
                say(f"  {name}")
            own = next((f"pictures/{name}{e}" for e in (".webp", ".png") if (folder / f"{name}{e}").exists()), None)
            image += f"![{words}]({own or f'../pictures/{name}.webp'})\n\n"                    # the dog for another servo borrows the pictures: only the lengths differ
        if s.get("part"):
            out.append(f"# {s['part']}\n\n{fill(s['intro'])}")
        out.append(f"## {n}. {s['title']}\n\n*{fill(s['time'][0].upper() + s['time'][1:])}. You need: {fill(s['need'])}.*\n\n{image}{fill(s['text'])}")
    c, lid, long = n_["s_cover"], n_["s_lid"], n_["s_long_each"]
    out.append(f"""# Repair

- **Shin, the part that breaks first by our calculation:** four M3 and one M5. Print a spare left and right.
- **Knee servo:** shin off, heel and cover out, then the servo comes out, tilted. Its cable runs through the thigh: lid off, unplug it, fork off the thigh, strip out, and pull the cable out through the hole.
- **A front leg off, {c + lid + long + 4} screws:** window, {c} of the nose, {lid} of the lid, unplug the leg, {long} of the shoulder, {4} of the roll horn through the axle.
- **A back leg off, {c + lid + long + 4} screws:** black plate, {c} of the tail, pull the XT60 pair apart, then the same.
- **The screws in the horn of a hip:** lid and shoulder screws out as above, the shoulder 45 mm forward. Then the opening in the hub is free.
- **{n_["limp"]} limp at once:** their regulator. Battery off, unplug these servos, battery on. Rows E and F have to show 6.0 V before anything goes in again.

A new servo: battery off, plug it in. The dog on its stand, battery on, hands away: •••, *All servos to the middle*, its horn on with the jig. Then •••, *Set the zero again*.

# The rest

Everything that the phone does can also come from a program: [PROTOCOL.md](https://github.com/abdumutalipabay0/itwalks/blob/main/firmware/PROTOCOL.md). Rather change the source? `arduino/` has this dog as an Arduino sketch, with letters over the cable in place of the phone's pages.

If you build one, we would love to hear how it went: [tell us]({TELL_US}).""")
    return "\n\n".join(out) + "\n"


def board_plan(d):
    """The power board hole by hole, SVG: from above, and from below as one sees it when it is turned over."""
    red, black, sig, copper = "#d23c3c", "#222529", "#e0a11e", "#b8733a"
    s, G, who = 38, d.groups(), [w for w, *_ in feeds(d)]
    rows, (r0, r1, r2, pin) = "ABCDEFGHIJ", sense(d)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1085" font-family="Helvetica, Arial, sans-serif" font-size="15"><rect width="1200" height="1085" fill="#fff"/>']
    say = lambda x, y, text, size=15, color="#3a4048", anchor="middle", more="": o.append(f'<text x="{x:.0f}" y="{y:.0f}" font-size="{size}" fill="{color}" text-anchor="{anchor}" {more}>{text}</text>')
    def view(y0, back):
        X = lambda c: 70 + s * ((25 - c if back else c) - .5)
        Y = lambda r: y0 + s * (rows.index(r) + .5)
        o.append(f'<rect x="70" y="{y0}" width="{24 * s}" height="{10 * s}" rx="8" fill="#e6efe2" stroke="#9db392" stroke-width="2"/>')
        for r in rows:
            say(50, Y(r) + 5, r, 17, "#15181c", more='font-weight="700"')
            o.extend(f'<circle cx="{X(c):.0f}" cy="{Y(r):.0f}" r="4.5" fill="#fff" stroke="#b9c7b1"/>' for c in range(1, 25))
        for c in range(1, 25):
            say(X(c), y0 + 10 * s + 20, c, 13)
        line = lambda color, wide, *p: o.append(f'<polyline points="{" ".join(f"{X(c):.0f},{Y(r):.0f}" for c, r in p)}" fill="none" stroke="{color}" stroke-width="{wide}" stroke-linecap="round" stroke-linejoin="round"/>')
        dot = lambda c, r, color, q=8: o.append(f'<circle cx="{X(c):.0f}" cy="{Y(r):.0f}" r="{q}" fill="{color}"/>')
        if back:
            line(copper, 11, (1, "F"), (24, "F"))
        for k, (c0, m, a, b, leads) in enumerate(G):
            if back:
                line(copper, 11, (a, "E"), (b, "E"))
                for c in range(c0, c0 + m):
                    line("#8f979f", 13, (c, "C"), (c, "D"))
            for c in range(c0, c0 + m):
                for r, color in (("C", sig), ("D", sig), ("E", red), ("F", black)):
                    dot(c, r, color)
            for c in leads:
                dot(c, "E", red, 10), dot(c, "F", black, 10)
            say(sum(X(c) for c in leads) / 2, Y("E") - 16, f"6 V from {k + 1}", 13, red)
            if not back:
                lines = who[k].split(" and ") if " left " in who[k] or " right " in who[k] else [who[k]]       # any column of these will do
                o.append(f'<path d="M{X(c0) - 14:.0f},{y0 - 6} v-10 h{(m - 1) * s + 28} v10" fill="none" stroke="#15181c" stroke-width="2"/>')
                for q, line_ in enumerate(lines):
                    say((X(c0) + X(c0 + m - 1)) / 2, y0 - 24 - 17 * (len(lines) - 1 - q), line_ + (": any column" if len(lines) == 1 else ""), 15, "#15181c", more='font-weight="700"')
                if not money(d):
                    x0, x1 = sorted((X(1) if k == 0 else X(15), X(10) if k == 0 else X(24)))
                    o.append(f'<rect x="{x0 - 12:.0f}" y="{Y("G") - 12:.0f}" width="{x1 - x0 + 24:.0f}" height="{4 * s:.0f}" rx="16" fill="#2b3a67" opacity=".9"/>')
                    say((x0 + x1) / 2, Y("H") + 24, "2200 uF, lies here", 16, "#fff")
                    c = 11 if k == 0 else 14
                    o.append(f'<path d="M{X(c):.0f},{Y("E"):.0f} q{(-1 if k else 1) * 24},{s} {(-1 if k == 0 else 1) * 26},{1.75 * s:.0f} M{X(c):.0f},{Y("F"):.0f} q{(-1 if k else 1) * 10},{s} {(-1 if k == 0 else 1) * 26},{1.5 * s:.0f}" fill="none" stroke="#8f979f" stroke-width="4"/>')
                    dot(c, "E", red), dot(c, "F", black)
        for c0, *_ in G if money(d) else ():                                                    # the capacitors stand here: the plus leg in the first column of the rail, the minus leg two holes further
            if back:
                line("#8f979f", 5, (c0 + 1, "I"), (c0 + 1, "F")), line(red, 7, (c0 - 1, "I"), (c0 - 1, "E"))
            else:
                o.append(f'<circle cx="{X(c0):.0f}" cy="{Y("I"):.0f}" r="{1.75 * s:.0f}" fill="#2b3a67" opacity=".9"/>')
                say(X(c0), Y("H") + 2, "2200 uF", 15, "#fff"), say(X(c0), Y("J") + 4, "stands here", 13, "#fff"), say(X(c0), Y("I") + 5, "stripe", 13, "#fff")
            dot(c0 - 1, "I", red), dot(c0 + 1, "I", "#fff", 11), dot(c0 + 1, "I", black)
        if not back:
            if not money(d):
                say((X(12) + X(13)) / 2, Y("H") + 4, "stripe", 13, black), say((X(12) + X(13)) / 2, Y("H") + 20, "to row F", 13, black)
            for r, words, color in (("C", "yellow jumpers", sig), ("D", "signal", sig), ("E", "plus", red), ("F", "minus: the brown", black)):
                say(992, Y(r) + (5 if r != "F" else -4), words, 17, color, "start", 'font-weight="700"')
            say(992, Y("F") + 16, "or black wire", 17, black, "start", 'font-weight="700"')
        dot(r1, "A", "#8f979f", 7), dot(r2, "A", "#8f979f", 7)
        if not back:
            line("#8f979f", 4, (r1, "A"), (r2, "A"))
            o.append(f'<rect x="{(X(r1) + X(r2)) / 2 - 40:.0f}" y="{Y("A") - 11:.0f}" width="80" height="22" rx="6" fill="#efe3c4" stroke="#aeb6bf"/>')
            say((X(r1) + X(r2)) / 2, Y("A") + 5, "10k", 14)
        else:
            line("#8f979f", 13, (r0, "A"), (r1, "A"), (r1, "B")), line("#8f979f", 5, (r2, "A"), (r2, "F"))
        dot(r0, "A", red), dot(r1, "B", sig), dot(pin, "F", black)
    say(70, 34, "From above, where the pins stand", 22, "#15181c", "start", 'font-weight="700"')
    say(70, 56, f"A{r0}: the thin wire of the battery, its 30k at the other end. B{r1}: a single pin, to 33 of the ESP32. F{pin}: a single pin, to GND of the PCA9685.", 15, "#3a4048", "start")
    say(70, 76, "The yellow jumpers go to any channel of the PCA9685.", 15, "#3a4048", "start")
    view(136, False)
    say(70, 600, "From below, where you solder: turned over like a page, left and right are swapped", 22, "#15181c", "start", 'font-weight="700"')
    say(70, 624, "Copper wire on row E in " + ("three" if money(d) else "two") + " pieces that do not touch, on row F in one piece. C and D of each servo: one drop of solder.", 15, "#3a4048", "start")
    say(70, 645, f"A{r0}, A{r1} and B{r1}: joined with solder. Column {r2}: the leg of the 10k goes down to row F, through the gap in row E.", 15, "#3a4048", "start")
    view(662, True)
    return "\n".join(o) + "\n</svg>\n"


def window_svg(d):
    """The window 1:1 for a laser cutter or a scissor: .2 smaller than its bed all around."""
    V = inset(d.VIEW, .25)
    x0, y1 = V[:, 0].min(), V[:, 1].max()
    w, h = V[:, 0].max() - x0, y1 - V[:, 1].min()
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w:.2f}mm" height="{h:.2f}mm" viewBox="0 0 {w:.2f} {h:.2f}"><polygon points="{" ".join(f"{x - x0:.2f},{y1 - y:.2f}" for x, y in V)}" fill="none" stroke="#000" stroke-width=".1"/></svg>\n'


def wiring(d):
    """The wiring as a picture, SVG."""
    red, black, sig, grey = "#d23c3c", "#222529", "#e08a1e", "#f3f5f7"
    many = 3 if money(d) else 2
    o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1360 890" font-family="Helvetica, Arial, sans-serif" font-size="19"><rect width="1360" height="890" fill="#fff"/>']

    def box_(x, y, w, h, title, *lines, fill=grey):
        o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="{fill}" stroke="#aeb6bf" stroke-width="2"/><text x="{x + w / 2}" y="{y + 28}" text-anchor="middle" font-weight="700" fill="#15181c">{title}</text>')
        for k, q in enumerate(lines):
            o.append(f'<text x="{x + w / 2}" y="{y + 54 + 24 * k}" text-anchor="middle" font-size="16" fill="#3a4048">{q}</text>')

    def wire(color, *p, wide=6):
        o.append(f'<polyline points="{" ".join(f"{x},{y}" for x, y in p)}" fill="none" stroke="{color}" stroke-width="{wide}" stroke-linejoin="round"/>')

    def word(x, y, text, color="#3a4048", anchor="start"):
        o.append(f'<text x="{x}" y="{y}" font-size="15" fill="{color}" text-anchor="{anchor}">{text}</text>')

    def plug(x, y, *lines):
        o.append(f'<rect x="{x}" y="{y}" width="46" height="86" rx="8" fill="#e8c23a" stroke="#a8871b" stroke-width="2"/><path d="M{x + 23},{y} v86" stroke="#a8871b" stroke-width="2"/>')
        for k, q in enumerate(lines):
            word(x + 23, y + 108 + 20 * k, q, anchor="middle")
    ys = (90, 260, 430)[:many] if many == 3 else (110, 320)
    low, rail, back = 620, 590, 560
    wire(red, (150, 330), (590, 330)), wire(black, (150, 380), (560, 380))
    wire(red, (590, ys[0]), (590, low)), wire(black, (560, ys[0] + 50), (560, low + 50))
    plug(190, 312, "XT60E-M", "in the back:", "the switch"), plug(320, 312, "XT60 pair", "here the tail", "comes off")
    box_(430, 299, 90, 62, "Fuse", "20 A")
    for k, y in enumerate(ys):
        wire(red, (590, y), (660, y)), wire(black, (560, y + 50), (660, y + 50))
        for e in (-5, 5):                                                                       # two pairs of wires, in parallel
            wire(red, (850, y + e), (1080, y + e), wide=4), wire(black, (850, y + 50 + e), (1080, y + 50 + e), wide=4)
        o.append(f'<rect x="962" y="{y + 14}" width="46" height="22" rx="4" fill="#5b7fb0"/>')
        wire(red, (985, y), (985, y + 14), wide=3), wire(black, (985, y + 36), (985, y + 50), wide=3)
        word(985, y - 14, "2200 uF", anchor="middle"), word(1048, y - 14, "6.0 V", red, "middle"), word(888, y - 14, "both reds", anchor="middle"), word(896, y + 78, "both blacks", anchor="middle")
        box_(660, y - 30, 190, 110, f"Regulator {k + 1}", "10 A, set to 6.0 V", "measure first")
    wire(red, (590, low), (660, low), wide=4), wire(black, (560, low + 50), (660, low + 50), wide=4)
    wire(red, (850, low), (910, low), wide=4), wire(black, (850, low + 50), (910, low + 50), wide=4)
    o.append(f'<path d="M868,{low - 11} v22 l22,-11 z" fill="#15181c"/><path d="M892,{low - 12} v24" stroke="#15181c" stroke-width="4"/>')
    word(880, low - 20, "1N5817", anchor="middle")
    wire(red, (1050, low + 10), (1100, low + 10), wide=3), wire(black, (1050, low + 50), (1100, low + 50), wide=3), wire(sig, (1050, low + 78), (1100, low + 78), wide=3), wire(sig, (1050, low + 100), (1100, low + 100), wide=3)
    wire(sig, (1290, low + 60), (1330, low + 60), (1330, 240), (1290, 240), wide=5)
    wire(red, (590, low), (590, low + 104), wide=4), wire(red, (590, low + 184), (590, low + 196), (690, low + 196), wide=2), wire(sig, (690, low + 196), (890, low + 196), (890, low + 120), (910, low + 120), wide=3)
    o.append(f'<rect x="579" y="{low + 104}" width="22" height="80" rx="4" fill="#efe3c4" stroke="#aeb6bf"/><rect x="720" y="{low + 145}" width="80" height="22" rx="4" fill="#efe3c4" stroke="#aeb6bf"/>')
    wire(black, (560, low + 50), (560, low + 86), (704, low + 86), (704, low + 156), (720, low + 156), wide=2), wire(sig, (800, low + 156), (830, low + 156), (830, low + 196), wide=3)
    word(609, low + 140, "30k", "#15181c"), word(609, low + 160, "at the splice"), word(760, low + 161, "10k", "#15181c", "middle"), word(714, low + 137, "on the power board"), word(884, low + 186, "pin 33", sig, "end")
    wire(black, (1130, ys[-1] + 100), (1130, low - 30), wide=3), word(1120, (ys[-1] + low) / 2 + 40, "minus, from row F", anchor="end")
    box_(20, 300, 130, 110, "Battery", "3S LiPo", "2200 mAh")
    box_(660, low - 30, 190, 110, "5 V converter", "set it to 5.0 V", "before the ESP32")
    box_(1080, ys[0] - 40, 210, ys[-1] - ys[0] + 140, "Power board", *([f"group {k + 1}: {'four' if many == 3 else 'six'} servos" for k in range(many)] if many == 3 else ["group 1: left legs", "group 2: right legs", "", "plus and minus here,", "signals to the PCA9685"]))
    box_(910, low - 30, 140, 180, "ESP32", "5V, GND", "3V3 to VCC", "21 SDA, 22 SCL", "33 battery")
    box_(1100, low - 30, 190, 160, "PCA9685", "VCC, GND, SDA, SCL", "V+ stays empty", "any 12 channels")
    word(1322, 555, "12 signals, row C", sig, "end")
    word(20, 852, f"All minus wires meet: battery, power board, ESP32, PCA9685. One plus wire splits into {'four' if many == 3 else 'three'} behind the fuse, one minus wire behind the XT60 pair.")
    word(20, 876, "14 AWG from the battery to the regulators, 18 AWG to the converter, jumpers for the rest. Regulators with two pairs of output wires: in parallel, use both.")
    for k, (c, t) in enumerate(((red, "plus"), (black, "minus"), (sig, "signal"))):
        wire(c, (30 + 110 * k, 40), (62 + 110 * k, 40)), word(70 + 110 * k, 46, t)
    return "\n".join(o) + "\n</svg>\n"
