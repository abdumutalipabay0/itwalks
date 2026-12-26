#!/usr/bin/env python3
"""The robots of the front page: from gallery/NAME/ to pages, films and pictures.

    python gallery/make.py                       everything again, with the itwalks.py and the viewer.html of this repository
    python gallery/make.py turtle dino           only these; the pictures that show all of them are made again too
    python gallery/make.py --pages               only the 3D pages and the front page (after a change of the exam)
    python gallery/make.py --stored              the same without a new exam: the results that lie in the pages of today, in the viewer.html of today (after a change of viewer.html)
    python gallery/make.py --take NAME robot.xml gait.json     copy a finished robot into gallery/NAME, its meshes packed small

gallery/NAME/ holds robot.json or robot.xml with mesh/, gait.json, and about.json: the message, and what the agent answered. Nothing is learned again.
The exam runs again; if its verdict is no longer the one in about.json, the script says so and stops, because then the caption is wrong.

It writes web/robots/NAME/: index.html, walk.mp4 and still.webp, both also for a dark page; card.jpg, the picture that a link to it shows; the robots between the marks in web/index.html,
assets/NAME.webp, assets/robots.webp and web/card.png. Needs mujoco, numpy, pillow and ffmpeg.
"""
import argparse
import html
import importlib.util
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import mujoco
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
MADE, ASSETS, FRONT = ROOT / "web/robots", ROOT / "assets", ROOT / "web/index.html"
LIGHT, DARK, POOL = (233, 237, 241), (20, 23, 28), (52, 60, 71)      # the floor of web/front.css; on the dark page a lamp shines on the floor, or a black robot is lost
MOST = 9000                                             # triangles in one mesh
W, H, FPS, FINE = 960, 720, 30, 2                       # FINE: every pixel is drawn this many times in both directions

spec = importlib.util.spec_from_file_location("itwalks", ROOT / "skills/itwalks/scripts/itwalks.py")
itw = importlib.util.module_from_spec(spec)
sys.modules["itwalks"] = itw
sys.dont_write_bytecode = True
spec.loader.exec_module(itw)


# ------------------------------------------------------------------ into the gallery

def small_mesh(src, dst):
    """An STL (three corners per triangle, each written anew) as MuJoCo's own .msh: every corner once."""
    raw = src.read_bytes()
    n = int.from_bytes(raw[80:84], "little")
    if len(raw) != 84 + 50 * n:
        raise SystemExit(f"{src}: not a binary STL")
    tri = np.frombuffer(raw, np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]), n, 84)["v"].reshape(-1, 3)
    v, f = np.unique(tri, axis=0, return_inverse=True)
    f, fine, k = f.reshape(-1, 3), v, 400
    while len(f) > MOST and k > 60:                         # a print file is far finer than a screen: corners that lie in one small cube become one, in their middle
        k *= .85
        _, i = np.unique(np.floor((fine - fine.min(0)) / (np.ptp(fine, 0).max() / k)), axis=0, return_inverse=True)
        i, n = i.reshape(-1), np.bincount(i.reshape(-1))
        v = np.stack([np.bincount(i, fine[:, c]) / n for c in range(3)], 1)
        f = i[np.unique(tri, axis=0, return_inverse=True)[1].reshape(-1, 3)]
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        f = np.unique(np.take_along_axis(f, (f.argmin(1)[:, None] + np.arange(3)) % 3, 1), axis=0)       # the same triangle once; its back is another one
    dst.write_bytes(np.array([len(v), 0, 0, len(f)], "<i4").tobytes() + v.astype("<f4").tobytes() + f.astype("<i4").tobytes())


def take(name, robot, gait):
    robot, to = Path(robot), HERE / name
    to.mkdir(exist_ok=True)
    shutil.copyfile(gait, to / ("controller.py" if Path(gait).suffix == ".py" else "gait.json"))
    if robot.suffix == ".json":
        shutil.copyfile(robot, to / "robot.json")
        return
    text = robot.read_text(encoding="utf-8")
    d = re.search(r'meshdir="([^"]*)"', text)
    folder = robot.parent / (d.group(1) if d else "")
    files = sorted(set(re.findall(r'<mesh\b[^>]*\bfile="([^"]+)"', text)))
    if files:
        shutil.rmtree(to / "mesh", ignore_errors=True)
        (to / "mesh").mkdir()
        for f in files:
            small_mesh(folder / f, to / "mesh" / (Path(f).stem + ".msh"))
            text = text.replace(f'file="{f}"', f'file="{Path(f).stem}.msh"')
        text = text.replace(' content_type="model/stl"', "")
        text = text.replace(d.group(0), 'meshdir="mesh"') if d else text.replace("<compiler", '<compiler meshdir="mesh"', 1)
    (to / "robot.xml").write_text(text, encoding="utf-8")


# ------------------------------------------------------------------ one robot

def open_robot(name):
    about = json.loads((HERE / name / "about.json").read_text(encoding="utf-8"))
    path = next(p for p in (HERE / name / "robot.xml", HERE / name / "robot.json") if p.exists())
    r = itw.load_robot(str(path), "flat", about["servo"])
    itw.weighed(r)
    r.name = about["name"].lower()
    own = HERE / name / "controller.py"                    # a walk that the agent wrote by itself
    return about, r, itw.Outside(str(own), r) if own.exists() else json.loads((HERE / name / "gait.json").read_text(encoding="utf-8"))


SITE, FILES = "https://abdumutalipabay0.github.io/itwalks", "https://github.com/abdumutalipabay0/itwalks/tree/main/gallery"
# what a page of the gallery has and a page of `walk` has not: the way back, the files of those that we have whole, and the message. In a low window the message makes room for the robot
ASKED = """<style>#home{display:inline-block;pointer-events:auto;color:var(--dim);font-size:14px;padding:6px 0;margin:-6px 0 6px;text-underline-offset:3px}#home::before{content:"\\2190";display:inline-block;margin-right:6px}#home:hover{color:var(--ink)}
#files{pointer-events:auto;color:var(--dim);font-size:14px;margin-left:22px;text-underline-offset:3px}#files:hover{color:var(--ink)}
#asked{margin:0 0 12px;max-width:39ch;line-height:1.42;text-wrap:pretty}@media(max-width:720px){#home{margin-bottom:0}#asked{font-size:14px;margin-bottom:7px;max-width:none}[data-view=build] #asked{display:none}}@media(max-height:720px) and (max-width:720px),(max-height:620px){#asked{display:none}}</style>"""


def examined(name, about, robot, gait, threads):
    """The exam and the 3D page as `walk` writes it. -> (states of the walk, the page)"""
    res, states = itw.evaluate(robot, gait, threads, supply=about["power"])
    fall, D = res.pop("_fall", None), res["disturbed"]
    print(f"  {res['verdict']}, {res['distance_10s']:.2f} m in 10 s, {D['walked']} of {D['worlds']} worlds")
    if (res["verdict"], D["walked"]) != (about["verdict"], about["worlds"]):
        raise SystemExit(f"{name}: about.json says {about['verdict']}, {about['worlds']} of 100. Correct the caption, or find out what changed.")
    with tempfile.TemporaryDirectory() as t:
        left = itw.leave_page(t, robot, states, res, fall, itw.live(robot, gait) if isinstance(gait, dict) else None, video=False)
        return states, Path(left["page"]).read_text(encoding="utf-8")


def stored(name, about):
    """The 3D page of today with new words and buttons around it. What was measured and simulated is copied as it stands there, nothing is counted again. -> the page"""
    D = json.loads(re.search(r"^const DATA=(.*);$", (MADE / name / "index.html").read_text(encoding="utf-8"), re.M).group(1))
    walked, tone = next(v for v, what, _ in D["sheet"]["numbers"] if what == "changed worlds"), {"WALKS": "good", "WALKS, WITH PROBLEMS": "warn", "DOES NOT WALK": "bad"}[about["verdict"]]
    if (D["sheet"]["tone"], walked) != (tone, f"{about['worlds']} of 100"):
        raise SystemExit(f"{name}: its page of today says {D['sheet']['verdict']} {walked}, about.json {about['verdict']}, {about['worlds']} of 100. Run the exam: make.py --pages {name}")
    with tempfile.TemporaryDirectory() as t:
        itw.write_viewer(Path(t) / "robot.html", D["robots"], D["title"], D["about"], D["size"], D["meshes"], D["ground"], D["sheet"])
        return (Path(t) / "robot.html").read_text(encoding="utf-8")


def page(name, about, text):
    """What the gallery adds to the page of `walk`: the way back, the files, the message, and what a link to it shows."""
    says = html.escape(about["sentence"], quote=True)
    head = (f'<meta name="description" content="Asked for in one message: {says}"><meta property="og:title" content="{html.escape(about["name"])}, made with itwalks">'
            f'<meta property="og:type" content="website"><meta property="og:url" content="{SITE}/robots/{name}/"><meta property="og:description" content="{says}">'
            f'<meta property="og:image" content="{SITE}/robots/{name}/card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
            f'<meta property="og:image:alt" content="{html.escape(about["name"])}, walking in a simulation, and the message it was made from."><meta name="twitter:card" content="summary_large_image">')
    text = text.replace("</title>", "</title>" + head + ASKED, 1)
    a, b = text.index("<h1 id=\"title\">"), text.index("<p id=\"verdict\">")
    files = f'<a id="files" href="{FILES}/{name}/folder">Files to build it</a>' if (HERE / name / "folder").exists() else ""
    if (HERE / name / "controller.py").exists() and '"why":' not in text:      # said when a link asks for #live
        text = text.replace('"live":null', '"live":null,"why":"This one walks with a program of its own, so it can only be replayed here."', 1)
    text = f'{text[:a]}<a id="home" href="../../index.html">All robots</a>{files}{text[a:b]}<p id="asked">\u201c{html.escape(about["sentence"])}\u201d</p>{text[b:]}'
    (MADE / name / "index.html").write_text(text, encoding="utf-8")


def loop(robot, states, freq, seconds=6.0):
    """Whole steps of the walk that join without a jump. -> (poses, travel over one round in the plane)
    What does not repeat to the last hair (a degree of heading, a tenth of a millimetre) is spread over the whole round."""
    m = robot.model
    dt, fq = m.opt.timestep, robot.fq
    at = lambda t: states[min(len(states) - 1, int(round(t / dt))), 1:1 + m.nq].copy()
    best, end = None, len(states) * dt - .05
    tries = ([(t0, round(seconds * freq) / freq) for t0 in np.arange(2.0, end - round(seconds * freq) / freq, 1 / freq / 6)] if freq else       # whole steps
             [(t0, long) for t0 in np.arange(1.5, end - 4.5, .1) for long in np.arange(4.5, min(8, end - t0), .1)])                              # a walk with moods: where it comes back to the same pose
    for t0, long in tries:
        a, b, off = at(t0), at(t0 + long), np.zeros(m.nv)
        way = b[fq:fq + 2] - a[fq:fq + 2]
        a[fq:fq + 2] += way
        mujoco.mj_differentiatePos(m, off, 1.0, a, b)
        miss = float(np.abs(off).max())
        if best is None or miss < best[0]:
            best = miss, t0, off, way, long
    miss, t0, off, way, long = best
    n = round(long * FPS)
    out = []
    for k in range(n):
        q = at(t0 + long * k / n)
        mujoco.mj_integratePos(m, q, off, -k / n)
        out.append(q)
    print(f"  one round is {long:.1f} s, {np.hypot(*way) * 100:.0f} cm; the ends differ by {miss:.3f}")
    return np.array(out), way


def floor_of(cam, w, h, fovy):
    """Where every pixel meets the floor. -> (x, y, size of a pixel there); far away where it meets the sky"""
    f, u, p = (np.array(getattr(cam, k), float) for k in ("forward", "up", "pos"))
    r, t = np.cross(f, u), math.tan(math.radians(fovy) / 2)
    Y, X = np.mgrid[0:h, 0:w]
    a, b = ((X + .5) / w * 2 - 1) * t * w / h, (1 - (Y + .5) / h * 2) * t
    z = f[2] + a * r[2] + b * u[2]
    far = np.where(z < -1e-4, p[2] / np.maximum(-z, 1e-4), 1e3)
    return p[0] + far * (f[0] + a * r[0] + b * u[0]), p[1] + far * (f[1] + a * r[1] + b * u[1]), far


def film(robot, states, about, freq, empty):
    """The robot alone on the floor of the page, once for a light and once for a dark page. The lines on the floor pass by as fast as it walks."""
    m, d = robot.model, mujoco.MjData(robot.model)
    poses, way = loop(robot, states, freq)
    w, h, reach, size = W * FINE, H * FINE, float(np.hypot(*way)), itw.drawn_size(robot)
    ahead = way / reach
    gap = reach / max(1, round(reach / (.42 * size)))          # whole gaps in one round: the floor joins as well
    m.vis.global_.offwidth, m.vis.global_.offheight, m.vis.quality.offsamples = w, h, 0
    m.vis.headlight.ambient[:], m.vis.headlight.diffuse[:] = .5, .34
    m.vis.map.fogstart, m.vis.map.fogend = 90, 100
    sun = m.light("sun").id
    m.light_dir[sun] = np.array([.30, .42, -1.0]) / np.linalg.norm([.30, .42, -1.0])
    ground = [g for g in range(m.ngeom) if m.geom(g).name.startswith("ground")]
    m.geom_matid[ground], m.geom_rgba[ground] = -1, [.62, .62, .62, 1]
    m.light_ambient[sun] = 0
    ren, cam = mujoco.Renderer(m, h, w), mujoco.MjvCamera()
    turn = math.degrees(math.atan2(ahead[1], ahead[0]))
    cam.distance, cam.elevation, cam.azimuth = about.get("far", 1.8) * size, -19, turn + about.get("from", 128)
    alpha, seen = m.geom_rgba[:, 3].copy(), mujoco.MjvOption()
    mid = float(robot.height) * about.get("mid", .55)

    def draw(q, only_floor=False):
        d.qpos[:] = q
        mujoco.mj_forward(m, d)
        # what turns and sways a little stays in the picture; only the way itself is followed
        cam.lookat[:] = [*look, mid]
        m.light_pos[sun] = [look[0] - .9, look[1] - 1.26, 3]              # the middle of its shadow map is the robot
        mujoco.mj_forward(m, d)
        m.geom_rgba[:, 3] = np.where(np.isin(np.arange(m.ngeom), ground), 1, 0) if only_floor else alpha
        ren.update_scene(d, cam, seen)
        return ren.render().astype(np.float32)

    start = poses[0, robot.fq:robot.fq + 2]
    middle = (poses[:, robot.fq:robot.fq + 2] - start - np.outer(np.arange(len(poses)) / len(poses), way)).mean(0) + start
    for k, q in enumerate(poses):
        look = middle + way * k / len(poses)
        if k == 0:
            bare = draw(q, True).mean(2)
            X, Y, far = floor_of(ren.scene.camera[0], w, h, m.vis.global_.fovy)
            along, across = (X - look[0]) * ahead[0] + (Y - look[1]) * ahead[1], -(X - look[0]) * ahead[1] + (Y - look[1]) * ahead[0]
            fade = np.clip((1.28 * size - np.hypot(along, across)) / (.85 * size), 0, 1)
            fade = fade * fade * (3 - 2 * fade)
            foot = [np.maximum(np.hypot(*np.gradient(v)), 1e-9) for v in (along, across)]
        rgb = draw(q)
        ren.enable_segmentation_rendering()
        ren.update_scene(d, cam, seen)
        seg = ren.render()
        ren.disable_segmentation_rendering()
        body = (seg[..., 1] == int(mujoco.mjtObj.mjOBJ_GEOM)) & ~np.isin(seg[..., 0], ground)
        shade = np.where(body, 1, np.clip(rgb.mean(2) / np.maximum(bare, 1), 0, 1))
        solid = Image.fromarray((255 * ~body).astype(np.uint8))
        soft = ImageFilter.GaussianBlur(.0032 * w)
        under = np.asarray(Image.fromarray((255 * shade * ~body).astype(np.uint8)).filter(soft), np.float32)
        shade = np.clip(under / np.maximum(np.asarray(solid.filter(soft), np.float32), 1), 0, 1)
        line = np.zeros((h, w), np.float32)
        for v, px, move in ((along, foot[0], reach * k / len(poses)), (across, foot[1], 0)):
            off = np.abs((v + move + gap / 2) % gap - gap / 2)
            thick = .0045 * size
            line = np.maximum(line, np.clip((thick / 2 + px / 2 - off) / px, 0, 1) * np.minimum(1, thick / px + .35))
        line *= fade
        out = []
        for base, ink, dark in ((LIGHT, (150, 162, 176), .62), (DARK, (92, 103, 118), .7)):
            f = np.array(base, np.float32)
            f = f + (np.array(POOL if base == DARK else base, np.float32) - f) * fade[..., None]
            f = f + (np.array(ink, np.float32) - f) * line[..., None]
            if k == 0:
                empty.append(f.reshape(H, FINE, W, FINE, 3).mean((1, 3)).round().astype(np.uint8))
            f = f * (1 - dark * (1 - shade[..., None]) * np.clip(fade * 1.6, 0, 1)[..., None])
            im = np.where(body[..., None], rgb if base == LIGHT else 255 * (rgb / 255) ** .8, f)
            out.append(im.reshape(H, FINE, W, FINE, 3).mean((1, 3)).round().astype(np.uint8))
        yield out
    ren.close()


def mp4(path):
    return subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-threads", "2", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                             "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-color_range", "tv",
                             "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-tune", "animation", "-an", "-movflags", "+faststart", str(path)], stdin=subprocess.PIPE)


def films(name, about, robot, gait, states, keep):
    pipes = [mp4(MADE / name / f"walk{s}.mp4") for s in ("", "-dark")]
    small, empty = [], []                                  # empty: the floor without the robot
    for k, two in enumerate(film(robot, states, about, gait["freq"] if isinstance(gait, dict) else None, empty)):
        for im, p, s in zip(two, pipes, ("", "-dark")):
            p.stdin.write(im.tobytes())
            if k == 0:
                Image.fromarray(im).save(MADE / name / f"still{s}.webp", quality=82, method=6)
        small.append(Image.fromarray(two[0]).resize((480, 360), Image.LANCZOS))
    for p in pipes:
        p.stdin.close()
        if p.wait():
            raise SystemExit("ffmpeg failed")
    if name == everybody()[0][0]:
        for im, s in zip(empty, ("", "-dark")):
            Image.fromarray(im).save(MADE / f"floor{s}.webp", quality=82, method=6)
    keep.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(keep / f"{name}.npz", np.stack([np.asarray(i) for i in small]))


# ------------------------------------------------------------------ all of them

def everybody():
    """The robots in the order of the front page."""
    return [(n, json.loads((HERE / n / "about.json").read_text(encoding="utf-8"))) for n in (HERE / "order.txt").read_text(encoding="utf-8").split()]


ARROWS = "".join(f'<button type="button" data-go="{k}" aria-label="{says}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="{d}"{more}/></svg></button>' for k, says, d, more in (
    ("l", "Turn left", "M6.2 7.2A7.5 7.5 0 1 1 5 14.5M5.5 3v5h5", ""), ("f", "Walk forward", "M12 19V5M6 11l6-6 6 6", ""),
    ("b", "Walk back", "M12 5v14M6 13l6 6 6-6", ""), ("r", "Turn right", "M6.2 7.2A7.5 7.5 0 1 1 5 14.5M5.5 3v5h5", ' transform="matrix(-1 0 0 1 24 0)"')))


def front(robots):
    """The robots in web/index.html, the first one beside the headline and live (web/live.js). The words are those of about.json."""
    out = []
    for i, (n, a) in enumerate(robots):
        e = {k: html.escape(str(v)) for k, v in a.items()}
        verdict = {"WALKS": "<b>Walks</b>", "WALKS, WITH PROBLEMS": '<b class="look">Walks, with problems</b>', "DOES NOT WALK": '<b class="no">Does not walk</b>'}[a["verdict"]]
        drives, page = '"live":null' not in (MADE / n / "index.html").read_text(encoding="utf-8"), f"robots/{n}/index.html"
        to, says = (page, "All its numbers") if i == 0 and drives else (page + "#live", "Drive it") if drives else (page, "Open in 3D")
        bar = f'''
<div class="drive" data-robot="{page}"><div><button type="button" class="go">Drive it</button><span class="pad" role="group" aria-label="Steering">{ARROWS}</span><button type="button" class="ball">Throw a ball</button></div>
<p class="small" role="status">Steer it, pull it, throw balls at it: a physics engine runs in your browser, 1.7 MB.</p></div>''' if i == 0 and drives else ""
        out.append(f'''<article{' class="first"' if i == 0 else ""}><a class="stage" href="{to}" data-film="robots/{n}/walk"><picture><source media="(prefers-color-scheme:dark)" srcset="robots/{n}/still-dark.webp"><img src="robots/{n}/still.webp" width="{W}" height="{H}" alt="{e['name']}, walking in the simulation"{' fetchpriority="high"' if i == 0 else ' loading="lazy"'}></picture><span class="open">{says}</span></a>{bar}
<blockquote>{e['sentence']}</blockquote>
<p class="facts"><span><span>{verdict}, {a['worlds']} of 100 worlds</span> <span>{e['servos']}</span> <span>{e['money']}</span> <span>designed in {a['minutes']} minutes</span></span></p>
<p class="mind">{e['mind']}</p></article>''')
    if len(robots) % 2 == 0:                               # the others stand in pairs, and that leaves one place on the floor
        out.append(f'''<article class="yours"><div class="stage"><picture><source media="(prefers-color-scheme:dark)" srcset="robots/floor-dark.webp"><img src="robots/floor.webp" width="{W}" height="{H}" alt="" loading="lazy"></picture></div>
<p>This place is free. What should walk here?</p></article>''')
    text = FRONT.read_text(encoding="utf-8")
    for mark, some in (("first", out[:1]), ("robots", out[1:])):
        a, b = text.index(f"<!-- {mark} -->") + len(f"<!-- {mark} -->"), text.index(f"<!-- /{mark} -->")
        text = text[:a] + "\n" + "\n".join(some) + "\n" + text[b:]
    FRONT.write_text(text, encoding="utf-8")


INK, DIM = (27, 31, 39), (92, 100, 113)
RED = (194, 65, 12)


def lines(draw, text, font, room):
    out = [""]
    for w in text.split():
        if draw.textlength(f"{out[-1]} {w}".strip(), font=font) > room:
            out.append("")
        out[-1] = f"{out[-1]} {w}".strip()
    return out


def small_films(names, keep):
    for n in names:
        F = np.load(keep / f"{n}.npz")["arr_0"][::3]
        ims = [Image.fromarray(f).resize((320, 240), Image.LANCZOS) for f in F]
        ims[0].save(ASSETS / f"{n}.webp", save_all=True, append_images=ims[1:], duration=1000 * 3 // FPS, loop=0, quality=58, method=4)


def together(robots, keep, seconds=6, fps=12, cols=4):
    """All of them in one quiet grid, each with its message, for the README. One place left over is the reader's."""
    w, h, edge, step = 400, 300, 20, 30
    rows, font = math.ceil(len(robots) / cols), ImageFont.load_default(24)
    draw = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    says = [lines(draw, f"\u201c{a['sentence']}\u201d", font, w - 2 * edge) for _, a in robots] + [["What should walk here?"]] * (rows * cols - len(robots) == 1)
    tall = [h + 8 + step * max(len(s) for s in says[r * cols:(r + 1) * cols]) + 26 for r in range(rows)]
    back = Image.new("RGB", (cols * w, sum(tall)), LIGHT)
    draw, films_ = ImageDraw.Draw(back), []
    X, Y = np.linspace(0, 1, w), np.linspace(0, 1, h)[:, None]
    soft = Image.fromarray((255 * np.clip(np.minimum(X, 1 - X) / .1, 0, 1) * np.clip((1 - Y) / .14, 0, 1)).astype(np.uint8))      # no line on the floor ends at an edge
    near = lambda im: im.resize((w, h), Image.LANCZOS, box=tuple(im.size[i % 2] * (.05 if i < 2 else .95) for i in range(4)))        # the films have wide margins
    for i, words in enumerate(says):
        x, y = i % cols * w, sum(tall[:i // cols])
        if i < len(robots):
            F = np.load(keep / f"{robots[i][0]}.npz")["arr_0"]
            films_.append((x, y, [near(Image.fromarray(F[int(k * len(F) / (seconds * fps))])) for k in range(seconds * fps)]))
        else:
            back.paste(near(Image.open(MADE / "floor.webp").convert("RGB")), (x, y), soft)
        for j, line in enumerate(words):
            draw.text((x + edge, y + h + 4 + step * j), line, font=font, fill=INK if i < len(robots) else DIM)
    out = []
    for k in range(seconds * fps):
        im = back.copy()
        for x, y, F in films_:
            im.paste(F[k], (x, y), soft)
        out.append(im)
    out[0].save(ASSETS / "robots.webp", save_all=True, append_images=out[1:], duration=1000 // fps, loop=0, quality=58, method=4)


def card(robots):
    """The picture that a link to the site shows."""
    im = Image.new("RGB", (1200, 630), LIGHT)
    robot = Image.open(MADE / robots[0][0] / "still.webp").convert("RGB")
    robot = robot.resize((840, 630), Image.LANCZOS)
    im.paste(robot, (1200 - 800, 0))
    draw = ImageDraw.Draw(im)
    draw.text((64, 58), "itwalks", font=ImageFont.load_default(34), fill=RED, stroke_width=1, stroke_fill=RED)
    for i, s in enumerate(("Say what robot", "you want.")):
        draw.text((62, 158 + 76 * i), s, font=ImageFont.load_default(68), fill=INK, stroke_width=1, stroke_fill=INK)
    for i, s in enumerate(("Your coding agent draws it,", "itwalks teaches it to walk.")):
        draw.text((64, 346 + 42 * i), s, font=ImageFont.load_default(31), fill=DIM)
    draw.text((64, 552), "In simulation. Be the first to build one.", font=ImageFont.load_default(23), fill=DIM)
    im.save(ROOT / "web/card.png", optimize=True)


def robot_card(name, about):
    """The picture that a link to one robot shows: the message, and the robot large."""
    im, robot = Image.new("RGB", (1200, 630), LIGHT), Image.open(MADE / name / "still.webp").convert("RGB")
    a = np.asarray(robot).astype(int)
    y, x = np.nonzero((np.ptp(a, axis=2) > 60) | (a.max(2) < 75))                                     # what is coloured or black is the robot; floor, lines and shadow are grey
    (l, r), (t, b) = np.percentile(x, (.2, 99.8)), np.percentile(y, (.2, 99.8))
    k = min(620 / (r - l), 490 / (b - t), 1.4)
    w, h = round(robot.width * k), round(robot.height * k)
    X, Y = round(max(1200 - w, 855 - k * (l + r) / 2)), round(min(0, max(630 - h, 305 - k * (t + b) / 2)))
    soft = Image.fromarray((255 * np.clip((np.arange(w) + X - 330) / 200, 0, 1)[None].repeat(h, 0)).astype(np.uint8))      # the floor fades in behind the words
    im.paste(robot.resize((w, h), Image.LANCZOS), (X, Y), soft)
    draw, says, size = ImageDraw.Draw(im), f"\u201c{about['sentence']}\u201d", 46
    while len(rows := lines(draw, says, ImageFont.load_default(size), 440)) * size * 1.24 > 400:
        size -= 1
    draw.text((56, 44), "itwalks", font=ImageFont.load_default(32), fill=RED, stroke_width=1, stroke_fill=RED)
    for i, s in enumerate(rows):
        draw.text((56, 112 + i * size * 1.24), s, font=ImageFont.load_default(size), fill=INK)
    draw.text((56, 562), "In simulation. Be the first to build it.", font=ImageFont.load_default(24), fill=DIM)
    im.save(MADE / name / "card.jpg", quality=90, subsampling=0, optimize=True)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("names", nargs="*")
    p.add_argument("--take", action="store_true", help="NAME robot gait")
    p.add_argument("--pages", action="store_true", help="only the 3D pages and the list")
    p.add_argument("--stored", action="store_true", help="only the 3D pages and the list, with the results of the last exam")
    p.add_argument("--pictures", action="store_true", help="only the pictures with all of them, from the films made before")
    p.add_argument("--threads", type=int, default=2)
    a = p.parse_args()
    if a.take:
        return take(*a.names)
    robots, keep = everybody(), HERE / ".frames"
    names = a.names or [n for n, _ in robots]
    for n in [] if a.pictures else names:
        print(n, flush=True)
        if a.stored:
            about = dict(robots)[n]
            page(n, about, stored(n, about))
            robot_card(n, about)
            continue
        about, r, gait = open_robot(n)
        (MADE / n).mkdir(parents=True, exist_ok=True)
        states, text = examined(n, about, r, gait, a.threads)
        page(n, about, text)
        if not a.pages:
            films(n, about, r, gait, states, keep)
        robot_card(n, about)
    front(robots)
    card(robots)
    if not (a.pages or a.stored) and all((keep / f"{n}.npz").exists() for n, _ in robots):
        small_films([n for n, _ in robots], keep)
        together(robots, keep)


if __name__ == "__main__":
    main()
