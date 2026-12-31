"""What a change of the dog leaves behind for people: the table before and now, CHANGES.md, the numbers in README.md, and in a download the first page and the folders beside it. change.py calls it."""
import datetime
import html
import re
import shutil
from pathlib import Path

INNER, FACE = "for changes", "Start here.html"                  # the download: this folder in it, and beside it print/, program/ and the page that people open first
LEAST = {"walk": 3.0, "fall": 2.0, "side": 1.5}                 # strength / highest stress, as in strength.py
SHORT = {"walk": "the walk", "fall": "a 10 cm fall", "side": "a fall on its side"}
KEPT = .6                                                       # a dog that turns, goes back or steps sideways with less than this share of what it did has lost it
WAYS = {"turns": ("turning", "{:.0f} degrees a second", "turn", 3), "back": ("backwards", "{:.2f} m/s", "go backwards", .02), "side": ("sideways", "{:.2f} m/s", "step sideways", .01)}      # its name in the table, how it is written, what it is called; less than the last number is nothing
today = lambda: datetime.date.today().strftime("%d %B %Y").lstrip("0")


# ------------------------------------------------------------------ the table

def show(way, x):
    """How it turns, goes back or steps sideways, in words"""
    _, text, _, least = WAYS[way]
    return "not known" if x is None else "not at all" if x < least else text.format(x)


def money(x):
    return "not known" if x.get("dollars") is None else f"about {x['dollars']} dollars" + (f" without {' and '.join(x['unpriced'])}" if x.get("unpriced") else "")


def compare(was, now):
    """[(what, before, now)]"""
    say = lambda f: lambda x: f(x) if x is not None else "not known"
    kg = say(lambda g: f"{g / 1000:.2f} kg" if g else "not known")
    size = lambda key: [say(lambda s: f"{s[key]} mm")(x.get("size")) for x in (was, now)]
    hold = lambda c: f"{c['part']}: {min(c['along'], c['across']):.1f} times the load of {SHORT[c['load']]} ({LEAST[c['load']]:g} is enough)" if c else "not looked at"
    hot = lambda h: f"{h[0]} at {h[1]:.0%}" if h else "not known"
    rows = [("", "before", "now"), ("back above the floor", *size("back")), ("free space below", *size("free")), ("weight", kg(was.get("grams")), kg(now.get("grams")))]
    if now.get("verdict"):
        rows += [("speed", *(say(lambda v: f"{v:.2f} m/s")(x.get("speed")) for x in (was, now)))]
        if now["verdict"] != "DOES NOT WALK":
            rows += [(name, *(show(k, x.get(k)) for x in (was, now))) for k, (name, *_) in WAYS.items()]
        rows += [("walk", *(say(lambda x: x)(x.get("verdict")) for x in (was, now))), ("hottest servo", hot(was.get("hot")), hot(now.get("hot"))), ("weakest part", hold(was.get("weak")), hold(now.get("weak")))]
    return rows + [("printing", *(say(lambda h: f"{h} hours")(x.get("hours")) for x in (was, now))), ("price", money(was), money(now))]


def table(rows):
    wide = [max(len(r[i]) for r in rows) for i in range(3)]
    return "\n".join("  ".join(c.ljust(w) for c, w in zip(r, wide)).rstrip() for r in rows)


def lost(was, now):
    """What the dog could do before and now does hardly or not at all: [name in WAYS]"""
    return [k for k, (*_, least) in WAYS.items() if (now.get(k) or 0) < max(KEPT * (was.get(k) or 0), least if was.get(k) else 0)]


def print_again(prints, parts, longer=False):
    """The line that says which parts to print again. parts: those of `facts`; longer: the legs have another length"""
    count = lambda n: f"{parts[n]['count']} x {n}" if parts.get(n, {}).get("count", 1) > 1 else n
    hours = lambda L: (lambda h: f"{max(h, 1):.0f} hour{'s' * (h >= 1.5)}")(sum(parts[n]["count"] * parts[n]["minutes"] for n in L if n in parts) / 60)
    own, more = [n for n in prints if parts.get(n, {}).get("on", True)], [n for n in prints if not parts.get(n, {}).get("on", True)]
    if not prints:
        return "Print again: nothing, every part is as before."
    out = f"Print again: {', '.join(map(count, own))}. {hours(own)}." if own else "Print again: nothing that is on the dog."
    cut = [word for n, word in (("cover", "covers"), ("foot", "feet")) if n in own]
    if longer and cut:
        out += f" {' and '.join(cut).capitalize()} too: they are cut to the length of the leg."
    return out + (f" Test pieces, gauges and stand, only if you still need them: {', '.join(map(count, more))}. {hours(more)}." if more else "")


# ------------------------------------------------------------------ the papers

def rows_of(now, servo, whole):
    """The table of README.md, for this dog."""
    z = now["size"]
    walk = [] if not (whole and now.get("verdict")) else [("Walk", (f"in the simulation {now['speed']:.2f} m/s, " + ", ".join(f"{name} {show(k, now.get(k))}" for k, (name, *_) in WAYS.items()) + f", {now['worlds'][0]} of {now['worlds'][1]} hard worlds" if now["verdict"] != "DOES NOT WALK" else "it does not walk") + ": [report](walk/report.md)")]
    return [("Size", f"{z['long']} mm long, {z['wide']} wide, back {z['back']} above the floor, {z['free']} of free space below. Thigh {z['thigh']:g}, shin {z['shin']:g}"),
            ("Weight", f"{now['grams'] / 1000:.2f} kg with battery, {now['printed'] / 1000:.1f} kg of it printed"), ("Servos", f"12 x {servo}"), *walk,
            ("To buy", f"{money(now)} with filament and a spare servo: [list](parts.md)"), ("To print", f"{now['hours']} hours at 60 mm/s, test pieces and helpers too")]


def own_file(text, file):
    """The page that loads the program knows the dogs as they were delivered. A changed one brings its own file: the papers say so."""
    text = re.sub(r"(flash\.html)#dog-[\w-]+", r"\1", text)
    return re.sub(r"At the bottom \*[^*]+\* must be underlined\.", f"**This dog was changed: first drop `{file}` from this folder onto the page.** At the bottom *Your own: {Path(file).stem.removeprefix('robot-')}* must be underlined.", text)


def write_readme(home, now, servo, changed, whole):
    """Its first lines say that this dog was changed; its table has the new numbers. Pictures and film below are those of the dog as it was delivered."""
    f = home / "README.md"
    if not f.is_file():
        return
    t = re.sub(r"\n<!--changed-->.*?<!--/changed-->\n", "", f.read_text(encoding="utf-8"), flags=re.S)
    rows, missing = rows_of(now, servo, whole), []
    if whole:
        for name, text in rows:
            t, n = re.subn(rf"^\| {name} \|.*$", lambda m: f"| {name} | {text} |", t, count=1, flags=re.M)
            if not n:
                missing.append((name, text))
    says = f"> **Changed on {today()}:** {'; '.join(changed)}. [What is new, and what to print again](CHANGES.md)." + (" Film, and pictures other than the first, still show the dog as it was delivered." if whole else " Print files and lists are new, walk and program are still those of the dog before.")
    ready = next(home.glob("robot-dog-*.json"), None)
    if whole and ready:
        says += f" Its program: drop `{ready.name}` onto [flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html), then the one button."
    t = own_file(t, "")
    first, rest = t.split("\n", 1)
    grid = "\n\n| | |\n|---|---|\n" + "\n".join(f"| {a} | {b} |" for a, b in missing) + "\n\nBelow: the dog as it was delivered." if len(missing) > 2 else ""
    f.write_text(f"{first}\n\n<!--changed-->\n{says}{grid}\n<!--/changed-->\n{rest.lstrip(chr(10)) if rest.startswith(chr(10) * 2) else rest}", encoding="utf-8")


def write_changes(home, changed, rows, prints, end, more=()):
    f = home / "CHANGES.md"
    old = f.read_text(encoding="utf-8").split("\n", 1)[1].strip() if f.is_file() else ""
    old = old.replace("![Before and now](pictures/before_after.webp)\n\n", "")           # the picture is always of the last change
    body = [f"## {today()}, {datetime.datetime.now():%H:%M}", "", *(f"- {c}" for c in changed), "", *(["![Before and now](pictures/before_after.webp)", ""] if (home / "pictures/before_after.webp").is_file() and rows and len(rows) > 9 else []),
            *(["| " + " | ".join(rows[0]) + " |", "|---|---|---|", *("| " + " | ".join(r) + " |" for r in rows[1:]), ""] if rows else []), *([prints, ""] if prints else []), *more, end]
    f.write_text("# What was changed\n\n" + "\n".join(body).strip() + "\n" + (f"\n{old}\n" if old else ""), encoding="utf-8")


# ------------------------------------------------------------------ a download: what lies on top of it

def line(t):
    """One line of a text as HTML: names of files, bold, slanted, links."""
    t = html.escape(t)
    for a, b in ((r"`([^`]+)`", r"<code>\1</code>"), (r"\*\*(.+?)\*\*", r"<b>\1</b>"), (r"(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,:;]|$)", r"\1<i>\2</i>"), (r"\[([^\]]+)\]\(([^)\s]+)\)", r'<a href="\2">\1</a>')):
        t = re.sub(a, b, t)
    return t


def page_of(md, at=""):
    """A text of the dog as HTML. at: where its links begin"""
    out, on, L, i = [], "", md.split("\n"), 0

    def group(k, start=""):
        nonlocal on
        if on != k:
            out.extend([f"</{on}>"] * bool(on) + [f"<{k}{start}>"] * bool(k))
            on = k
    while i < len(L):
        t, i = L[i].strip(), i + 1
        if not t:
            continue
        if m := re.match(r"(#+) (.+)", t):
            group("")
            n = min(len(m[1]) + 1, 4)
            out.append(f"<h{n}>{line(m[2])}</h{n}>")
        elif m := re.fullmatch(r"!\[([^\]]*)\]\(([^)]+)\)", t):
            group("")
            out.append(f'<img src="{m[2]}" alt="{html.escape(m[1])}" loading="lazy">')
        elif t.startswith("```"):
            group("")
            end = next((k for k in range(i, len(L)) if L[k].startswith("```")), len(L))
            out.append(f"<pre>{html.escape(chr(10).join(L[i:end]))}</pre>")
            i = end + 1
        elif t.startswith("|"):
            group("")
            rows = [t]
            while i < len(L) and L[i].strip().startswith("|"):
                rows.append(L[i].strip())
                i += 1
            rows = [[c.strip() for c in r.strip("|").split("|")] for r in rows]
            cells = lambda r, k: "<tr>" + "".join(f"<{k}>{line(c)}</{k}>" for c in r) + "</tr>"
            out.append('<div class="wide"><table>' + (cells(rows[0], "th") if any(rows[0]) else "") + "".join(cells(r, "td") for r in rows[2:]) + "</table></div>")
        elif re.match(r"</?(details|summary)", t):
            group("")
            out.append(t)
        elif m := re.match(r"(\d+)\. (.+)", t):
            group("ol", f' start="{m[1]}"')
            out.append(f"<li>{line(m[2])}</li>")
        elif m := re.match(r"- (.+)", t):
            group("ul")
            out.append(f"<li>{line(m[1])}</li>")
        else:
            group("")
            out.append(f"<p>{line(t)}</p>")
    group("")
    return re.sub(r'(src|href)="(?!https?:|#|mailto:)', rf'\1="{at}', "\n".join(out))


def write_front(home, servo, changed, own=True):
    """A download has print/, program/ and the page to start with on top, beside this folder: they follow. -> what was made new there, in words, or None if this is no download"""
    top = home.parent
    if home.name != INNER or not (top / FACE).is_file():
        return None
    for f in top.glob("Start here for *.html"):                 # the papers for another servo, beside those of the dog as it was delivered
        f.unlink()
    for a, b in (("print", "print"), ("arduino", "program")):
        if (home / a).is_dir():
            shutil.rmtree(top / b, ignore_errors=True)
            shutil.copytree(home / a, top / b)
    read = lambda n: (home / n).read_text(encoding="utf-8").replace("`arduino/", "`program/")
    chapters = {c.split("\n", 1)[0].strip(): c.split("\n", 1)[1] for c in re.split(r"^## ", read("parts.md"), flags=re.M)[1:]}
    at, of = INNER.replace(" ", "%20") + "/", lambda word: "\n".join(text for name, text in chapters.items() if name.startswith(word))
    new = {"list": f'<p><b>Changed on {today()}:</b> {html.escape("; ".join(changed))}. <a href="{at}CHANGES.md">What is new, and what to print again</a></p>' + page_of(of("Buy"), at), "print": page_of(of("Print"), at),
           "guide": page_of(read("build.md").split("\n", 1)[1] + "\n\n## Which cable goes where\n\n" + of("Which cable"), at)}
    page = (top / FACE).read_text(encoding="utf-8")
    for name, text in new.items():
        page, n = re.subn(rf'(<article class="sheet" id="{name}"><h1>[^<]*</h1>).*?(</article>)', lambda m: f"{m[1]}\n{text}\n{m[2]}", page, count=1, flags=re.S)
        if not n:                                               # another page than the one we know: a wrong one is worse than none
            (top / FACE).unlink()
            return f"print/ and program/ beside this folder; {FACE} was that of the old dog and is gone: parts.md and build.md in here have it all"
    ready = next(home.glob("robot-dog-*.json"), None)
    if own and ready and "drop <code>" not in page:
        page = re.sub(r"flash\.html#dog-[\w-]+", "flash.html", page)
        page = re.sub(r'(<article class="sheet" id="program"><h1>[^<]*</h1>)', lambda m: f"{m[1]}\n<p><b>This dog was changed:</b> open the page below, drop <code>{at.replace('%20', ' ')}{ready.name}</code> onto it, then press the button.</p>", page, count=1)
    page = re.sub(r"<title>[^<]*", f"<title>Robot dog, {servo}", page, count=1)
    page = re.sub(r'<img src="[^"]*" alt="The robot dog">', f'<img src="{at}pictures/hero.webp" alt="The robot dog">', page, count=1)
    (top / FACE).write_text(page, encoding="utf-8")
    return f"{FACE}, print/ and program/ beside this folder"
