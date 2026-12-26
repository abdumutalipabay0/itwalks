"""What one opens and sends: robot.html with its three views, and the film. Run: python tests/test_robot_page.py
The browser tests need Node 22 or later and Chrome; without them they are skipped."""
import base64
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool import w  # noqa: E402

mujoco = w.mujoco             # the tool loads it: on a Linux without a screen it first says how to draw

LEG = """<body name="{n}_hip" pos="{x} {y} 0"><joint name="{n}_swing" axis="0 0 1" range="-40 40"/><geom name="{n}_a" type="box" size=".012 .02 .01" mass=".02"/>
<body name="{n}_shin" pos="0 {s} 0"><joint name="{n}_lift" axis="{ax} 0 0" range="20 140"/><geom name="{n}_b" type="mesh" mesh="shin" euler="{e} 0 0" mass=".01"/>
<geom name="{n}_foot" type="sphere" size=".008" pos="0 {fy} -.03" mass=".002"/></body></body>"""


def stranger(folder, name="somebody"):
    """A robot.xml of somebody else: its knees are at 80 degrees when it stands, their range is 20 to 140, and four legs share one mesh."""
    legs = "".join(LEG.format(n=n, x=x, y=y, s=.03 * np.sign(y), ax=np.sign(y), e=0, fy=round(-.05 * np.sign(y), 3)) for n, x, y in (("FL", .06, .04), ("FR", .06, -.04), ("RL", -.06, .04), ("RR", -.06, -.04)))
    p = np.array([(a, b, c) for a in (-.006, .006) for b in (-.006, .006) for c in (-.03, .01)])
    names = [f"{n}_{j}" for n in ("FL", "FR", "RL", "RR") for j in ("swing", "lift")]
    text = f"""<mujoco model="{name}"><compiler angle="degree"/><asset><mesh name="shin" vertex="{' '.join(str(v) for v in p.ravel())}"/></asset>
<worldbody><geom name="floor" type="plane" size="5 5 .1"/><body name="trunk" pos="0 0 .06"><freejoint name="root"/><geom type="box" size=".08 .03 .012" mass=".15" rgba=".9 .5 .2 1"/>{legs}</body></worldbody>
<actuator>{''.join(f'<position joint="{n}" kp="5"/>' for n in names)}</actuator>
<keyframe><key name="home" qpos="0 0 .06 1 0 0 0 {' '.join('0 ' + str(round(math.radians(80), 4)) for _ in range(4))}"/></keyframe></mujoco>"""
    f = Path(folder) / "robot.xml"
    f.write_text(text, encoding="utf-8")
    r = w.Robot(str(f), "flat", "MG90S", foreign=True)
    r.name = name
    return r


def result(verdict="WALKS", walked=97, problems=(), **more):
    return dict(verdict=verdict, problems=list(problems), distance_10s=1.234, speed=.1234, disturbed=dict(walked=walked, worlds=100, median_distance=.98), load={"FL_lift": .31, "RR_swing": .12}, **more)


def tape(r, seconds=2.0, tip=None):
    """Made-up states: it glides forward and swings its joints; from `tip` on it rolls over."""
    m, n = r.model, int(seconds / r.model.opt.timestep)
    S = np.zeros((n, 1 + m.nq + m.nv))
    t = np.arange(n) * m.opt.timestep
    S[:, 1:1 + m.nq] = r.home
    S[:, 1 + r.fq] += .1 * t
    S[:, 1 + r.qadr] += .2 * np.sin(6 * t)[:, None]
    if tip is not None:
        a = np.clip((t - tip) / .3, 0, 1) * math.pi / 2
        S[:, 1 + r.fq + 3], S[:, 1 + r.fq + 4] = np.cos(a), np.sin(a)
    return S


def data(page):
    text = Path(page).read_text(encoding="utf-8")
    return json.loads(re.search(r"^const DATA=(.*);$", text, re.M).group(1))


class Words(unittest.TestCase):
    def test_the_verdict_is_told_in_plain_words(self):
        self.assertEqual(w.in_words(result(walked=100))[:2], ("good", "It walks."))
        self.assertEqual(w.in_words(result("WALKS, WITH PROBLEMS", problems=["a"]))[:2], ("warn", "It walks, with one thing to look at."))
        self.assertIn("two things", w.in_words(result("WALKS, WITH PROBLEMS", problems=["a", "b"]))[1])
        self.assertIn("in 19 of 100 worlds", w.in_words(result("WALKS, WITH PROBLEMS", walked=81, problems=["a"]))[2])
        tone, line, why = w.in_words(result("DOES NOT WALK", walked=6, problems=["It creeps: 1.2 cm/s. Longer steps, please. " + "x" * 400]))
        self.assertEqual((tone, line, why), ("bad", "It does not walk yet.", "It creeps: 1.2 cm/s."))
        self.assertLess(len(w.in_words(result("DOES NOT WALK", problems=["word " * 200]))[2]), 240)

    def test_the_figures(self):
        (a, _, _), (b, _, _), (c, hot, _), (v, says, _) = w.figures(result())
        self.assertEqual((a, b, c, v), ("1.23 m", "97 of 100", "31%", "Full volts"))
        self.assertIn("FL_lift", hot)
        self.assertIn("no battery", says)          # nobody may think that a battery was tested
        v, says, how = w.figures(result(supply=dict(text="4 AA NiMH", volts=[2.5, 5.2], amps=2.9, strength=[.4, 1], says="")))[3]
        self.assertEqual((v, says, how), ("2.5 to 5.2 V", "bad to good 4 AA NiMH, at 2.9 A", "hot"))
        way = w.figures(result(supply=dict(text="4 AA NiMH", volts=[2.5, 5.2], amps=2.9, strength=[.4, 1], says="")))[0]
        self.assertEqual(way[:2], ["1.23 m", "in 10 s; with faults 0.98 m"])     # what the page plays and the verdict says, and beside it what is left with this battery
        self.assertIn(": 1.23 m in 10 s (typically 0.98 m with all faults)", w.headline(result(fell=False)))
        same = result(fell=False)
        same["disturbed"]["median_distance"] = 1.21                                                        # nothing to say about two centimeters
        self.assertEqual((w.figures(same)[0][:2], "typically" in w.headline(same)), (["1.23 m", "in 10 seconds"], False))

    def test_a_folder_name_becomes_a_name(self):
        self.assertEqual([w.shown(x) for x in ("shoebox-walker", "my_robot  2", "", "R2")], ["Shoebox walker", "My robot 2", "Robot", "R2"])


class Build(unittest.TestCase):
    """The build view must show what the words and the sketch say, or somebody screws a horn on wrongly."""

    def check(self, r):
        B = w.build_view(r)
        self.assertEqual([j["n"] for j in B["joints"]], list(r.names))
        m, d = r.model, mujoco.MjData(r.model)
        d.qpos[:] = r.home
        d.qpos[r.qadr] = w.middles(r)
        mujoco.mj_forward(m, d)
        pose = np.array(B["pose"])
        lift = (pose[1:, :3] - d.xpos[1:])[0]
        self.assertGreater(min(pose[1:, 2]), 0)
        np.testing.assert_allclose(pose[1:, :3], d.xpos[1:] + lift, atol=2e-4)
        front, up = np.array([math.cos(B["front"]), math.sin(B["front"]), 0]), np.array([0, 0, 1.0])
        ways = dict(forward=front, back=-front, left=np.cross(up, front), right=-np.cross(up, front), up=up, down=-up)
        for i, j in enumerate(B["joints"]):
            lo, hi = np.degrees(r.range[i])
            mid = math.degrees(w.middles(r)[i])
            self.assertTrue(lo - 1 <= mid + j["deg"] <= hi + 1, f"{j['n']}: {mid} {j['deg']} leaves {lo}..{hi}")
            q = d.qpos.copy()
            d.qpos[r.qadr[i]] += math.radians(j["deg"])
            mujoco.mj_forward(m, d)
            # turned by hand, as the page does it: the same as MuJoCo
            Q, R = np.zeros(4), np.zeros(9)
            mujoco.mju_axisAngle2Quat(Q, np.array(j["axis"]), math.radians(j["deg"]))
            mujoco.mju_quat2Mat(R, Q)
            R, at = R.reshape(3, 3), np.array(j["at"])
            for b in range(1, m.nbody):
                p = pose[b, :3] if b not in j["b"] else at + R @ (pose[b, :3] - at)
                np.testing.assert_allclose(p, d.xpos[b] + lift, atol=6e-4, err_msg=f"{j['n']} body {b}")
            foot = [f for f in r.feet if f[0] in j["b"]]
            if len(foot) == 1 and "the foot" in j["say"]:
                far = d.geom_xpos[max(foot[0][2], key=lambda g: np.linalg.norm(d.geom_xpos[g] + lift - at))].copy()
                d.qpos[:] = q
                mujoco.mj_forward(m, d)
                v = far - d.geom_xpos[max(foot[0][2], key=lambda g: np.linalg.norm(d.geom_xpos[g] + lift - at))]
                for word in j["say"].split(" goes ")[1].split(" and "):
                    self.assertGreater(v @ ways[word], 0, f"{j['n']}: {j['say']}")
            d.qpos[:] = q
            mujoco.mj_forward(m, d)

    def test_our_bodies(self):
        for name in ("dog8", "hexapod", "biped"):
            with self.subTest(name):
                self.check(w.load_robot(name))

    def test_a_body_of_somebody_else(self):
        with tempfile.TemporaryDirectory() as t:
            r = stranger(t)
            self.check(r)
            np.testing.assert_allclose(np.degrees(w.middles(r)[1::2]), 80, atol=1e-3)      # not the 0 of the file, which no servo reaches


class Page(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = Path(t.name)

    def fall(self, r, tip=1.0, seconds=4.0):
        """A failed world, recorded with loose gears, as the exam does it."""
        o = w.with_play(r, 2, fine=False)
        S = tape(o, seconds, tip)
        S[:, 1 + o.model.jnt_qposadr[o.model.joint(r.names[0] + "_play").id]] = .015
        return dict(states=S, seconds=tip + .2 if tip else seconds, sim_robot=o)

    def test_loose_gears_come_back_as_the_drawn_robot(self):
        r = stranger(self.dir)
        f = self.fall(r)
        S, o = w.as_drawn(r, f["sim_robot"], f["states"]), f["sim_robot"].model
        self.assertEqual(S.shape, (len(f["states"]), 1 + r.model.nq + r.model.nv))
        a, b = mujoco.MjData(r.model), mujoco.MjData(o)
        for k in (0, 250, 700):
            a.qpos[:], b.qpos[:] = S[k, 1:1 + r.model.nq], f["states"][k, 1:1 + o.nq]
            mujoco.mj_kinematics(r.model, a)
            mujoco.mj_kinematics(o, b)
            np.testing.assert_allclose(a.xpos, b.xpos, atol=1e-9)

    def test_one_small_file_with_everything_in_it(self):
        r = stranger(self.dir, "</script><b>x")
        left = w.leave_page(self.dir / "new" / "folder", r, tape(r, 10), result(problems=["Mind the </script> gap."], verdict="WALKS, WITH PROBLEMS"), self.fall(r), video=False)
        self.assertEqual(left, dict(page=self.dir / "new/folder/robot.html", video=None))
        text = left["page"].read_text(encoding="utf-8")
        self.assertEqual(text.count("</script>"), 1)
        self.assertNotRegex(text, r'(src|href)="(?!https://github\.com/|data:,)')       # nothing to load: works offline
        self.assertLess(len(text), 400_000)
        D = data(left["page"])
        self.assertEqual(len(D["meshes"]), 1)                # four legs, one shape
        self.assertIn("Nothing here was measured on a real robot", D["sheet"]["note"])               # somebody's file: he may have built it long ago
        self.assertIn("Nobody has built this one yet", w.unbuilt(w.load_robot("dog8")))
        for exists in ("sesame", "spotmicro"):                                                       # our drawings of robots that stand on many tables
            self.assertIn("not been tried on a real robot", w.unbuilt(w.load_robot(exists)))
        self.assertEqual(D["sheet"]["open"], "walk")
        self.assertEqual(len(D["sheet"]["build"]["joints"]), r.nu)
        json.dumps(D, allow_nan=False)

    def test_what_fails_is_shown_first_and_named_rightly(self):
        r = stranger(self.dir)
        no = result("DOES NOT WALK", walked=6, problems=["It falls."])
        S = data(w.leave_page(self.dir, r, tape(r), no, self.fall(r), video=False)["page"])["sheet"]
        self.assertEqual((S["open"], S["fall"]["label"], S["fall"]["at"]), ("fall", "A typical fall", 1.2))
        self.assertIn("94 of 100", S["fall"]["lead"])
        n = len(base64.b64decode(S["fall"]["frames"])) / 14 / r.model.nbody
        self.assertAlmostEqual(n / 30, 1.2 + 2.2, delta=.1)              # not the seconds in which it only lies there
        low = dict(no, supply=dict(text="4 AA NiMH", volts=[2.5, 5.2], amps=2.9, strength=[.4, 1], says=""))
        self.assertIn("the volts this battery leaves", data(w.leave_page(self.dir, r, tape(r), low, self.fall(r), video=False)["page"])["sheet"]["fall"]["lead"])
        S = data(w.leave_page(self.dir, r, tape(r), result(walked=97), self.fall(r, None), video=False)["page"])["sheet"]
        self.assertEqual((S["open"], S["fall"]["label"]), ("walk", "In a bad world"))        # it never fell: do not call it a fall
        S = data(w.leave_page(self.dir, r, tape(r), no, None, video=False)["page"])["sheet"]
        self.assertEqual((S["open"], S["fall"]), ("walk", None))

    def test_the_next_step_and_nothing_to_build_after_a_no(self):
        r = stranger(self.dir)
        S = data(w.leave_page(self.dir, r, tape(r), result(), video=False, ino="arduino/x/x.ino")["page"])["sheet"]
        self.assertIn("Next: test one servo, see parts.md.", S["note"])
        self.assertIn("The program is arduino/x/x.ino.", S["build"]["lead"])
        S = data(w.leave_page(self.dir, r, tape(r), result(), video=False)["page"])["sheet"]         # from `exam`: there is no parts.md
        self.assertNotIn("parts.md", json.dumps(S))
        S = data(w.leave_page(self.dir, r, tape(r), result("DOES NOT WALK", walked=6, problems=["It falls."]), video=False, ino="arduino/x/x.ino")["page"])["sheet"]
        self.assertIsNone(S["build"])
        self.assertNotIn("Next", S["note"])

    def test_the_film_says_fails_not_falls(self):
        """A robot that stands and creeps failed in 100 worlds and fell in none; the film said "it falls in 100"."""
        r, said, real = stranger(self.dir), [], w.write_video
        self.addCleanup(setattr, w, "write_video", real)
        w.write_video = lambda *a, **k: said.extend(text for text, _ in k["line"])
        w.leave_page(self.dir, r, tape(r), result("DOES NOT WALK", walked=0, problems=["It creeps."]), self.fall(r, None))
        self.assertIn("With ordinary faults: it fails in 100 of 100 worlds", said)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "no ffmpeg")
    def test_the_film(self):
        r = stranger(self.dir)
        try:
            w.canvas(r.model, 48, 64).close()
        except w.NoGraphics as e:
            self.skipTest(str(e))
        for res, fall in ((result(), None), (result("DOES NOT WALK", walked=6, problems=["It falls."]), self.fall(r))):
            with self.subTest(res["verdict"]):
                film = w.leave_page(self.dir, r, tape(r, 10), res, fall)["video"]
                self.assertEqual(film.name, "walk.mp4")
                self.assertLess(film.stat().st_size, 3_000_000)
                s = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(film)], capture_output=True, text=True).stdout)
                self.assertTrue(9.9 <= s <= 12.1, s)
                raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", "9", "-i", str(film), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
                im = np.frombuffer(raw, np.uint8).reshape(720, 1280)
                self.assertGreater((im[40:150, 50:420] < 80).sum(), 500, "no name in the picture")
                self.assertGreater((im[250:560, 420:860] < 150).sum(), 2000, "no robot in the middle")

    def test_a_film_that_fails_does_not_cost_the_page(self):
        r, real = stranger(self.dir), w.write_video
        self.addCleanup(setattr, w, "write_video", real)
        w.write_video = lambda *a, **k: 1 / 0
        left = w.leave_page(self.dir, r, tape(r), result())
        self.assertIsNone(left["video"])
        self.assertTrue(left["page"].exists())


CHROME = shutil.which("node") and subprocess.run(["node", "-e", "import('" + (ROOT / "web/test/chrome.mjs").as_uri() + "').then(m=>process.exit(m.CHROME&&globalThis.WebSocket?0:1))"], capture_output=True).returncode == 0
PLACES = """(()=>{const seen=[...document.querySelectorAll('#head h1,#verdict,#lead,#fix summary,#views,#numbers,#servo,#bar,#bar>*,#note span')].filter(e=>e.getClientRects().length&&e.textContent+e.id),W=innerWidth,H=innerHeight,bad=[];
const box=e=>{const a=[e,...e.querySelectorAll('*')].filter(x=>x.getClientRects().length&&!x.closest('#fix div')).map(x=>x.getBoundingClientRect());return{l:Math.min(...a.map(r=>r.left)),t:Math.min(...a.map(r=>r.top)),r:Math.max(...a.map(r=>r.right)),b:Math.max(...a.map(r=>r.bottom))}};
for(const e of seen){const q=box(e);if(q.l<0||q.t<0||q.r>W+1||q.b>H+1)bad.push((e.id||e.tagName)+' leaves the page');if(e.scrollWidth>e.clientWidth+1&&e.clientWidth)bad.push((e.id||e.tagName)+' is cut off')}
const parts=['head','views','numbers','servo','bar','note'].map(i=>document.getElementById(i)).filter(e=>e.getClientRects().length).map(e=>[e.id,box(e)]);
for(let i=0;i<parts.length;i++)for(let j=0;j<i;j++){const[a,p]=parts[i],[b,q]=parts[j];if(p.l<q.r-1&&q.l<p.r-1&&p.t<q.b-1&&q.t<p.b-1)bad.push(a+' over '+b)}
const h=document.getElementById('head').getBoundingClientRect(),v=document.getElementById(W>720?'low':'views').getBoundingClientRect();if(v.top-(W>720?0:h.bottom)<150)bad.push('no room for the robot: '+(v.top-h.bottom));return bad})()"""
INK = """(()=>{const c=document.getElementById('gl');return new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const x=document.createElement('canvas');x.width=64;x.height=40;const g=x.getContext('2d');
requestAnimationFrame(()=>{g.drawImage(c,0,0,64,40);const d=g.getImageData(0,0,64,40).data;ok([d[0],d[1],d[2]])})})))})()"""


@unittest.skipUnless(CHROME, "needs Node 22 and Chrome")
class Browser(unittest.TestCase):
    """The finished page in a real browser, opened from the disk."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        t = Path(cls.tmp.name)
        r = stranger(t, "a-rather-long-name-for-a-small-robot")
        p, supply = Page(), dict(text="7.4 V 2S LiPo 1500 mAh through a 5 A UBEC", volts=[5.1, 5.9], amps=3.4, strength=[.9, 1], says="")
        cls.good = w.leave_page(t / "good", r, tape(r, 3), result(supply=supply), None, video=False)["page"]
        cls.bad = w.leave_page(t / "bad", r, tape(r, 3), result("DOES NOT WALK", walked=6, supply=supply | dict(strength=[.5, 1]), problems=["It walks only in the ideal world: with ordinary faults (friction, weight, weak servos, delay, 2 degrees of gear play) "
                               "it falls by itself in 94 of 100 worlds. Widen the stance.", "Second."]), p.fall(r), video=False)["page"]
        cls.short = w.leave_page(t / "short", r, tape(r, 3), dict(result("DOES NOT WALK", walked=6, problems=["It falls."]), disturbed=dict(walked=6, worlds=100, median_distance=.12)), p.fall(r), video=False)["page"]
        six = w.load_robot("hexapod")
        cls.many = w.leave_page(t / "many", six, tape(six, 1), result(), None, video=False)["page"]
        cls.race = t / "race.html"
        meshes = []
        w.write_viewer(cls.race, [w.scene_robot(r, tape(r), [], meshes, lane=y) for y in (-.2, .2)], "Race", "", r.size, meshes)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def look(self, *jobs):
        f = Path(self.tmp.name) / "jobs.json"
        f.write_text(json.dumps([dict(j, file=str(j["file"])) for j in jobs]), encoding="utf-8")
        p = subprocess.run(["node", str(ROOT / "web/test/look.mjs"), str(f)], capture_output=True, text=True, timeout=240)
        self.assertEqual(p.returncode, 0, p.stderr[-2000:])
        out = json.loads(p.stdout)
        for j, o in zip(jobs, out):
            self.assertEqual((o["errors"], o["asked"]), ([], []), j["file"])          # no error, and nothing fetched
        return [o["answers"] for o in out]

    def test_words_stay_on_the_page_and_off_each_other(self):
        sizes = dict(desk=(1280, 800), phone=(390, 844), small=(360, 640), tablet=(820, 1180), wide=(1920, 1080), flat=(844, 390))
        jobs = [dict(file=f, width=a, height=b, mobile=a < 900, steps=[f"itwalks.show('{v}');itwalks.seek(3.4)", PLACES]) for a, b in sizes.values() for f, v in ((self.good, "walk"), (self.bad, "fall"), (self.good, "build"))]
        for j, a in zip(jobs, self.look(*jobs)):
            with self.subTest(page=Path(j["file"]).parent.name, view=j["steps"][0][:22], size=(j["width"], j["height"])):
                self.assertEqual(a[1], [])

    def test_the_views(self):
        say = "[itwalks.mode,document.getElementById('verdict').textContent,document.getElementById('lead').textContent,[...document.querySelectorAll('#views button')].map(b=>b.textContent+(b.getAttribute('aria-checked')=='true'?'*':''))]"
        servo = "document.getElementById('servo').textContent"
        good, bad, link, race = self.look(
            dict(file=self.good, steps=[say, "document.querySelector('#views [data-v=build]').click()", servo, "itwalks.seek(2.7)", servo, "itwalks.seek(2.7+7*1.9)", servo, "itwalks.servo()", "document.querySelectorAll('#tags button')[4].click()", "itwalks.servo()"]),
            dict(file=self.bad, steps=[say, "document.querySelector('#views [data-v=walk]').click()", say]),
            dict(file=self.good, hash="#build", reduced=True, steps=["itwalks.mode", "itwalks.time", "itwalks.time"]),
            dict(file=self.race, steps=["document.getElementById('sheet').hidden", "document.querySelectorAll('.rank b').length", "document.getElementById('name').textContent"]))
        self.assertEqual(good[0][0::3], ["walk", ["Walk*", "Build"]])
        self.assertEqual(good[0][1], "It walks.")
        self.assertIn("All in the middle", good[2])
        self.assertTrue(good[4].startswith("0FL_swing"), good[4])
        self.assertTrue(good[6].startswith("7RR_lift"), good[6])
        self.assertEqual((good[7], good[9]), (7, 4))
        self.assertEqual(bad[0][0::3], ["fall", ["As designed", "A typical fall*"]])          # nobody should screw on the horns of one that does not walk
        self.assertIn("94 of 100", bad[0][2])
        self.assertEqual(bad[2][0], "walk")
        self.assertIn("only in the ideal world", bad[2][2])
        self.assertEqual(link, ["build", 0, 0])                     # who asked for less motion gets a still picture
        self.assertEqual(race, [True, 2, "Race"])

    def test_on_a_slow_line_the_name_comes_first_and_no_empty_card(self):
        """The robot itself is long. What Chrome shows before it has come: the page up to the data."""
        early = []
        for page in (self.good, self.bad):
            text = page.read_text(encoding="utf-8")
            early.append(page.with_name("early.html"))
            early[-1].write_text(text[:text.index("const DATA=")] + "window.itwalks=1</script></body></html>", encoding="utf-8")
        seen = "[document.body.innerText,[...document.querySelectorAll('.card,#views')].filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>e.id),document.title]"
        for width in (390, 1280):
            (good,), (bad,) = self.look(*(dict(file=f, width=width, mobile=width < 900, steps=[seen]) for f in early))
            self.assertIn("It walks.", good[0])
            self.assertIn("It does not walk yet.", bad[0])
            for text, cards, title in (good, bad):
                self.assertIn("A rather long name", text)
                self.assertIn("Loading", text)
                self.assertIn("A rather long name", title)
                self.assertEqual(cards, [])

    def test_beside_a_fall_stands_how_far_it_really_gets(self):
        first = "document.querySelector('#numbers div').textContent"
        (a, _, b), = self.look(dict(file=self.short, steps=[first, "document.querySelector('#views [data-v=walk]').click()", first]))
        self.assertEqual((a, b), ("in 10 seconds, typically0.12 m", "in 10 s; with faults 0.12 m1.23 m"))

    def test_the_numbers_of_many_servos_do_not_cover_each_other(self):
        """18 servos on a phone."""
        near = "(()=>{const b=[...document.querySelectorAll('#tags button')].map(e=>e.getBoundingClientRect());let d=1e9;for(let i=0;i<b.length;i++)for(let j=0;j<i;j++)d=Math.min(d,Math.hypot(b[i].x-b[j].x,b[i].y-b[j].y));return[b.length,d]})()"
        for (_, (n, d)) in self.look(*(dict(file=self.many, width=a, height=b, mobile=a < 900, hash="#build", steps=["itwalks.seek(5)", near]) for a, b in ((390, 844), (1280, 800)))):
            self.assertEqual(n, 18)
            self.assertGreater(d, 23)

    def test_who_asks_for_live_hears_why_not(self):
        """A robot with a program of its own, or with shapes that the browser cannot simulate, has nothing to drive. The link said nothing before."""
        said = "document.querySelector('#say.on')?.textContent"
        (a,), (b,) = self.look(dict(file=self.good, hash="#live", steps=[said]), dict(file=self.good, steps=[said]))
        self.assertEqual((a, b), ("This one can only be replayed here, not driven.", None))

    def test_a_narrow_screen_keeps_the_link_to_the_project(self):
        link = "(()=>{const a=document.querySelector('#note a'),r=a.getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)==a&&a.parentElement.innerText})()"
        for (a,) in self.look(*(dict(file=f, width=w_, height=h, mobile=True, steps=[link]) for f in (self.good, self.bad) for w_, h in ((390, 844), (360, 640)))):
            self.assertEqual(a.strip(), "Made with itwalks")

    def test_light_and_dark(self):
        (light,), (dark,) = self.look(dict(file=self.good, steps=[INK]), dict(file=self.good, dark=True, steps=[INK]))
        self.assertGreater(min(light), 200)
        self.assertLess(max(dark), 60)


if __name__ == "__main__":
    unittest.main()
