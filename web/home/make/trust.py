"""python web/home/make/trust.py : the cards at the top of the README, assets/trust/NAME.svg. Each says where itwalks stands, and links to the place that shows it.
The letters are drawn as shapes, so a card looks the same everywhere and asks no other server. Needs fonttools and brotli.  (MIT; the font is Instrument Sans, OFL)"""
from html import escape
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[3]
FONTS = {w: TTFont(ROOT / f"web/home/font/instrument-sans-{w}.woff2") for w in ("medium", "bold")}
W, H = 268, 62
STAR = "M0-5.200L1.530-1.650L5.300-1.300L2.450 1.200L3.300 4.900L0 2.950L-3.300 4.900L-2.450 1.200L-5.300-1.300L-1.530-1.650Z"
# name, large line, small line, with a star before it
CARDS = [
    ("skills", "Agentic Awesome Skills", "in a list with 55k stars", True),
    ("iot", "Awesome IoT", "in a list with 4.6k stars", True),
    ("quadrupeds", "Awesome Quadrupedal Robots", "in a list with 1.2k stars", True),
    ("registry", "MCP Registry", "in the official registry", False),
    ("plugin", "buildwithclaude", "a plugin in the directory", False),
    ("weekly", "OpenGithubs", "featured in the weekly", False),
]


def drawn(text, x, y, size, weight, room):
    """The text as one path, and smaller if it would not fit into `room`."""
    f = FONTS[weight]
    glyphs, names = f.getGlyphSet(), [f.getBestCmap()[ord(c)] for c in text]
    k = min(size, room / sum(glyphs[n].width for n in names) * f["head"].unitsPerEm) / f["head"].unitsPerEm
    pen = SVGPathPen(glyphs, lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    for n in names:
        glyphs[n].draw(TransformPen(pen, (k, 0, 0, -k, x, y)))
        x += glyphs[n].width * k
    return pen.getCommands()


def card(name, large, small, star):
    says, x = escape(f"{large}: {small}"), 34 if star else 20
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-label="{says}"><title>{says}</title>
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#18213f"/><stop offset="1" stop-color="#0b1026"/></linearGradient></defs>
<rect x=".5" y=".5" width="{W - 1}" height="{H - 1}" rx="14" fill="url(#g)" stroke="#2f3a60"/>
<path fill="#fff" d="{drawn(large, 20, 28, 16.500, "bold", W - 58)}"/>
{f'<path fill="#ffab5e" d="{STAR}" transform="translate(25.500 43)"/>' if star else ""}<path fill="#a9b7d8" d="{drawn(small, x, 47.300, 12.800, "medium", W - 40)}"/>
<path d="M238 25L246 17M239.500 17H246V23.500" fill="none" stroke="#6f7fab" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
'''


if __name__ == "__main__":
    out = ROOT / "assets/trust"
    out.mkdir(parents=True, exist_ok=True)
    for c in CARDS:
        (out / f"{c[0]}.svg").write_text(card(*c), encoding="utf-8")
        print(c[0], (out / f"{c[0]}.svg").stat().st_size)
