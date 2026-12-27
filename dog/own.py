"""Your own parts on the dog: a holder for a camera, a Raspberry Pi, a sensor. Each is one short function here; its name in MINE puts it on the dog.

    uv run dog.py check                  looks whether it meets anything, can be screwed on and prints without support
    uv run dog.py look raspberry_pi      two pictures of it
    uv run dog.py                        its print file, its screws and what it carries in parts.md, its step in build.md, its weight in robot.xml

A function gets d, that is dog.py with all its numbers, and returns a Part. x points forward, y to the left, z up, millimetres, 0 is the middle of the body.
plate() lies on the deck and takes its screws from the grid. The black window in front is d.window(): cut openings into it, set posts behind it.
"""
from types import SimpleNamespace

from shapes import *  # noqa: F401,F403

MINE = []                       # what is on your dog, by the names of the functions below: ["raspberry_pi"] or ["raspberry_pi", "window_camera"]


def raspberry_pi(d):
    """A Raspberry Pi 3, 4 or 5 on the deck, its plugs free. Four screws M2.5 x 6 hold the board."""
    p = plate(d, (-46, -36), (46, 36))
    for x in (-29, 29):
        for y in (-24.5, 24.5):                                     # 58 x 49 mm between its holes
            p.shape += cyl((x, y, p.top - .1), (x, y, p.top + 5), 3) - cyl((x, y, p.top + .5), (x, y, p.top + 6), 1.05)
    board = box((-32.5, -28, p.top + 5.1), (52.5, 28, p.top + 23))
    return Part(p.shape, p.holes, things=[("Raspberry Pi", board, 47)], buy=[
        ("Raspberry Pi 4 or 5, 2 GB or more", 60, "Raspberry Pi 5 2GB", "A Raspberry Pi 3 does it too. With a memory card", "https://www.raspberrypi.com/products/raspberry-pi-5/"),
        ("5 V regulator for 3S, 3 A for a Raspberry Pi 4, 5 A for a 5", 20, "UBEC 5V 5A 2-6S", "Only for the Raspberry Pi: the small converter of the list feeds the ESP32 and no more", None),
        ("USB cable with data, short, for the socket of your ESP32", 4, "USB A to Micro-USB data cable 0.3m", "From the Raspberry Pi to the ESP32: the Pi steers the dog through it", None),
        ("Screw M2.5 x 6, four", 2, "M2.5x6 screws", "They hold the board on its posts", None)],
        step="""Take the lid off. Press an M3 insert from below into each of the four holes of the grid under the screws of the plate, then screw the plate onto the deck with four M3 x 8. The board goes onto the four posts with M2.5 x 6.

**Its power:** the red and the black input wire of the 5 V regulator go into the splice behind the fuse, beside those of the other converter (step 2). First measure 5.0 to 5.2 V at its output with nothing on it, then plus to pin 4 and minus to pin 6 of the Raspberry Pi. Plus and minus the wrong way round kill it.

**Its cable to the ESP32** goes through the small opening in the left wall of the body: take the `usb_plug` out.

**The Pi steers the dog.** Copy `pi_drive.py` from this folder onto the Pi and start it with `python3 pi_drive.py`. Then open `http://NAME-OF-THE-PI.local:8000` on a phone in the same WiFi: the picture of the camera, a pad to steer, Stand up, Lie down, Stop. The ESP32 keeps the dog walking, the Pi only tells it where to; if the Pi says nothing for a second, the dog stands still. Set the dog up with the phone first (steps 16 and 17). A program of your own sends the same lines: `{"do":"drive","forward":1}`, all of them in [PROTOCOL.md](https://github.com/abdumutalipabay0/itwalks/blob/main/firmware/PROTOCOL.md).""")


def window_camera(d):
    """A Raspberry Pi Camera Module 2 or 3 behind the black window. Four screws M2 x 6."""
    return Part(d.window_camera(), down="+x", instead="window", things=[("camera", d.camera(), 3)], buy=[
        ("Raspberry Pi Camera Module 2 or 3", 25, "Raspberry Pi Camera Module 3", "It needs a Raspberry Pi: `raspberry_pi` holds one on the deck", "https://www.raspberrypi.com/products/camera-module-3/"),
        ("Camera cable 30 cm. For a Raspberry Pi 5 the one with a narrow end", 6, "Raspberry Pi 5 camera cable 300mm", "The usual one of 15 or 20 cm is too short", "https://www.sparkfun.com/raspberry-pi-5-camera-cable-300mm.html"),
        ("Screw M2 x 6, four", 2, "M2x6 screws", "Into the posts behind the window", None)],
        step="""Screw the camera onto the four posts behind the window with M2 x 6, its lens in the round opening, and put its cable in before the window clicks into the nose. The flat cable goes through the nose into the body, beside the battery tunnel, and comes out through the gap under the lid on the left, 31 mm wide and 4 mm high, in the middle of the dog. From there up to the board. Lay it in before you close the lid, with a loop, and do not fold it sharply. This way is read from the drawing.""")


def window_sonar(d):
    """An ultrasonic sensor HC-SR04 as two eyes in the black window. A drop of hot glue holds the board."""
    w, z = d.window(), 19.5
    for y in (-13, 13):
        w -= cyl((d.NOSE - 9, y, z), (d.NOSE + 1, y, z), 8.2)
    board = box((d.NOSE - 13.5, -22.5, z - 10), (d.NOSE - 12, 22.5, z + 10)) + join([cyl((d.NOSE - 12.1, y, z), (d.NOSE, y, z), 8) for y in (-13, 13)])
    return Part(w, down="+x", instead="window", things=[("sonar", board, 9)], buy=[("Ultrasonic sensor HC-SR04", 3, "HC-SR04", "Its echo has 5 V: a pin of a Raspberry Pi or ESP32 needs two resistors in between", None)])


# ------------------------------------------------------------------ helpers

def Part(shape, holes=(), down="-z", instead=None, things=(), buy=(), step=""):
    """shape: the print. holes: where screws M3 x 8 go down into the deck, from plate(). down: the side on the printer, +x for a window.
    instead: the part of the dog that it takes the place of. things: what it carries, [(name, a box so large, grams)]
    buy: lines for parts.md, [(what, about how many dollars, words to search for, what it is for, a link or None)]. step: how it goes on, for build.md"""
    return SimpleNamespace(shape=shape, holes=list(holes), down=down, instead=instead, things=list(things), buy=list(buy), step=step)


def grid(d):
    """The free holes of the deck, M3, x and y."""
    n = int((d.HX - 10) // d.GRID)
    return [q for q in ((a * d.GRID, (b + .5) * d.GRID) for a in range(-n, n + 1) for b in range(-2, 2)) if q not in d.LID_SCREWS]


def plate(d, a, b, thick=3.0):
    """A plate on the deck from corner a to corner b, x and y, held by a screw near each corner. -> .shape, .top: the height of its upper face, .holes"""
    (x0, y0), (x1, y1) = np.minimum(a, b), np.maximum(a, b)
    free = [q for q in grid(d) if x0 + 4.5 <= q[0] <= x1 - 4.5 and y0 + 4.5 <= q[1] <= y1 - 4.5]
    holes = sorted({min(free, key=lambda q: (q[0] - x) ** 2 + (q[1] - y) ** 2) for x in (x0, x1) for y in (y0, y1)}) if free else []
    if len(holes) < 4:
        raise SystemExit(f"own.py: a plate from {a} to {b} covers {len(holes)} holes of the deck that it can use, and it needs four. They are {d.GRID} mm apart, y = -30, -10, 10, 30: make it larger or move it")
    z, r = d.TOP + d.LID, 4.0
    s = prism(bevel([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], r), z, z + thick, "z", ends=(0, .6))
    for x, y in holes:
        s -= cyl((x, y, z - 1), (x, y, z + thick + 1), d.SHANK)
    return SimpleNamespace(shape=s, top=z + thick, holes=[(x, y, z + thick) for x, y in holes])


def add(d):
    """Puts MINE on the dog. dog.py calls it."""
    made = {}

    def part(name):
        if name not in made:
            if not callable(globals().get(name)):
                raise SystemExit(f"own.py: MINE names {name!r}, and there is no function of that name")
            made[name] = globals()[name](d)
        return made[name]
    if not MINE:
        return
    printed, robot = d.printed, d.robot
    parts = {name: part(name) for name in MINE}
    gone = {p.instead for p in parts.values()} - {None}
    d.PRINT.update({name: (1, "PETG", p.down, *d.TUB) for name, p in parts.items()})
    d.HELPERS = tuple(sorted({*d.HELPERS, *gone} - set(MINE)))      # what is not on the dog
    d.COLOR.update({name: d.COLOR[p.instead] for name, p in parts.items() if p.instead in d.COLOR})
    d.PLATES.extend((f"F_own_{name}", {name: 1}) for name in MINE)

    def papers(guide):
        """What these parts need, into the shopping list and the guide."""
        if hasattr(guide, "without_own"):
            return
        shopping, build = guide.without_own = guide.shopping, guide.build
        lines = [(what, "1", 1, 0, 1, dollars, False, search, note, link) for p in parts.values() for what, dollars, search, note, link in p.buy]
        guide.shopping = lambda *a: shopping(*a) + [("For your own parts", lines)] * bool(lines)
        guide.EXTRA = [x for x in guide.EXTRA if not any(f"`{name}`" in x[4] for name in MINE)]
        steps = "".join(f"## {name}\n\nPrint it" + (f", in place of `{p.instead}`" if p.instead else "") + f".\n\n{p.step or (p.__doc__ or 'It goes onto the dog as drawn: `dog.py look` shows it.')}\n\n" for name, p in parts.items())

        def with_steps(d, items, *a, **k):
            text = build(d, [i for i in items if id(i) not in own_things], *a, **k)      # its steps count every screw of the dog itself
            return text.replace("\n# Repair\n", f"\n# Your own parts\n\n{steps}# Repair\n", 1)
        guide.build = with_steps
    own_things, kept = set(), []

    def with_mine(*a, **k):
        import bench
        import guide
        out = [i for i in robot(*a, **k) if i.name not in gone]
        n = len(out)
        bench.SEEN = tuple(dict.fromkeys((*bench.SEEN, *MINE)))
        for name, p in parts.items():
            out.append(bench.Item(p.instead or name, p.shape, "trunk", d.BLACK if p.instead else d.DARK, file=name, kind="print", way=(0, 0, 1) if p.holes else (1, 0, 0)))
            for x, y, z in p.holes:
                out.append(bench.Item("insert M3", place(d.insert(d.INSERT3), bench.aim((0, 0, 1)), (x, y, d.TOP - 3.6)), "trunk", d.BRASS, "metal", kind="insert", way=(0, 0, -1)))
                out.append(bench.Item("screw M3x8", d.m3(8).translate((x, y, z)), "trunk", d.STEEL, "metal", kind="screw", grams=1.4))
            for what, s, grams in p.things:
                out.append(bench.Item(what, s, "trunk", "#23372b", kind="buy", grams=grams, way=(0, 0, 1) if p.holes else (-1, 0, 0)))
        own_things.update(id(i) for i in out[n:] if i.name not in gone)
        kept.append(out)                                        # as long as somebody has these numbers, the things live
        papers(guide)
        return out
    d.printed, d.robot = lambda name: parts[name].shape if name in parts else printed(name), with_mine
