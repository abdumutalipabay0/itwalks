"""The parts library: measured on the meshes that it writes, not on its formulas. Run: python tests/test_solid.py     (about 40 s)"""
import contextlib
import io
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SKILL = ROOT / "skills/itwalks"
sys.path.insert(0, str(SKILL / "scripts"))
import solid as s  # noqa: E402

LARGE = s.box((-300, -300, -300), (300, 300, 0))


def gap(mesh, start, way):
    """Width of the empty space around `start` along a line."""
    a, b = (mesh.cuts(start, np.array(way) * k) for k in (1, -1))
    return a[a > 0][0] + b[b > 0][0]


def read(path):
    data = Path(path).read_bytes()
    n = struct.unpack_from("<I", data, 80)[0]
    assert len(data) == 84 + 50 * n
    return np.frombuffer(data, np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]), n, 84)["v"].astype(float)


class Shapes(unittest.TestCase):
    def test_volumes_and_closed(self):
        r, h = 9.0, 14.0
        for name, part, want in (
                ("box", s.box((0, 0, 0), (20, 30, 10)), 6000), ("cylinder", s.cylinder((0, 0, 0), (0, 0, h), r), np.pi * r * r * h),
                ("slanted cylinder", s.cylinder((0, 0, 0), (6, 3, 8), 4), np.pi * 16 * 109 ** .5), ("ball", s.ball((1, 2, 3), r), 4 / 3 * np.pi * r ** 3),
                ("egg", s.ball((0, 0, 0), (12, 6, 5)), 4 / 3 * np.pi * 360), ("rod", s.rod((0, 0, 0), (20, 0, 0), 4), np.pi * 16 * 20 + 4 / 3 * np.pi * 64),
                ("nut", s.prism(s.ngon(6, 6.1), 0, 5), 6.1 ** 2 * 3 ** .5 / 2 * 5), ("L", s.prism([(0, 0), (20, 0), (20, 5), (5, 5), (5, 20), (0, 20)], 0, 6, "y"), 175 * 6),
                ("shell", s.ball((0, 0, 0), 10).hollow(2), 4 / 3 * np.pi * (1000 - 512)), ("two", s.box((0, 0, 0), (10, 10, 10)) + s.box((5, 5, 5), (15, 15, 15)), 1875),
                ("both", s.box((0, 0, 0), (10, 10, 10)) & s.box((5, 5, 5), (15, 15, 15)), 125)):
            with self.subTest(name):
                m = part.mesh()
                self.assertEqual(m.open_edges(), 0)
                self.assertAlmostEqual(m.volume() / want, 1, delta=.006)

    def test_the_mesh_lies_on_the_surface(self):
        """Many crooked parts: closed, and no triangle leaves the surface by a tenth of a millimetre, away from edges that are sharper than the grid."""
        rng = np.random.default_rng(3)
        for k in range(12):
            at = lambda n=8: rng.uniform(-n, n, 3)
            part = s.box(-rng.uniform(6, 14, 3), rng.uniform(6, 14, 3), round=rng.uniform(0, 2)).turn("xyz"[k % 3], rng.uniform(0, 90))
            part = part.blend(s.rod(at(), at(20), 5, 3), 4) - s.cylinder(at(4) - [0, 0, 40], at(4) + [0, 0, 40], rng.uniform(.8, 4)) - s.box(at(), at() + 9)
            m = part.mesh()
            with self.subTest(k):
                self.assertEqual(m.open_edges(), 0)
                off = np.abs(part.f(m.V[m.F].mean(1)))
                _, area = m.normals()
                self.assertLess((off * area).sum() / area.sum(), .02)
                self.assertGreater(area[off < .1].sum() / area.sum(), .995)

    def test_flat_faces_are_flat_and_edges_sharp(self):
        part = s.box((0, 0, 0), (31.37, 20.21, 7.93)).turn("z", 33)
        m = part.mesh()
        back = s.Mesh(s.Solid(None, (0, 0, 0), (0, 0, 0)) and m.V @ np.array([[np.cos(a := np.radians(33)), np.sin(a), 0], [-np.sin(a), np.cos(a), 0], [0, 0, 1]]).T, m.F)
        for z in (.05, 3, 7.88):
            self.assertAlmostEqual(np.diff(back.cuts((-5, 10, z), (1, 0, 0)))[0], 31.37, delta=.1)
        self.assertLess(np.abs(np.ptp(back.V, axis=0) - [31.37, 20.21, 7.93]).max(), .1)
        self.assertLess(len(m.F), 1500)

    def test_thin_walls_that_cross_at_a_sharp_angle(self):
        """Four triangles on one edge: one of 60 random parts stayed open before this was mended."""
        crossed = 0
        for a in (4, 7, 11, 16):
            wall = s.box((-20, -.6, 0), (20, .6, 20))
            part = wall + wall.turn("z", a) + wall.turn("y", a).turn("z", -a)
            crossed += s._surface(part, .4, .137).open_edges() == 0
            self.assertEqual(part.mesh().open_edges(), 0, a)
        self.assertGreaterEqual(crossed, 3)

    def test_rods_of_any_shape(self):
        for r, r2, long in ((3, 1, 20), (9, 2, 3), (2, 9, 8), (4, 4, .5)):
            m = s.rod((0, 0, 0), (long, 0, 0), r, r2).mesh()
            self.assertEqual(m.open_edges(), 0)
            x = m.cuts((-30, 0, 0), (1, 0, 0)) - 30
            np.testing.assert_allclose(x, [min(-r, long - r2), max(r, long + r2)], atol=.05)

    def test_a_function_that_is_no_distance(self):
        """A person's own formula: a little too steep still closes, nonsense says so."""
        steep = s.Solid(lambda p: 2.5 * (np.linalg.norm(p, axis=1) - 5), (-5, -5, -5), (5, 5, 5)).mesh()
        self.assertEqual(steep.open_edges(), 0)
        self.assertAlmostEqual(steep.volume(), 4 / 3 * np.pi * 125, delta=5)

    def test_loose_pieces_and_empty_parts(self):
        two = s.ball((0, 0, 0), 3) + s.ball((9, 0, 0), 3)
        self.assertEqual(two.mesh().pieces(), 2)
        ball = s.ball((0, 0, 0), 10).hollow(2)
        self.assertEqual(ball.mesh(1).pieces(), 1)                                       # the skin of the hollow inside is no part of its own
        self.assertEqual((ball + s.ball((0, 0, 0), 4)).mesh(1).pieces(), 2)              # but a ball that rattles in it is
        with self.assertRaisesRegex(ValueError, "nothing is left"):
            (s.ball((0, 0, 0), 3) - s.ball((0, 0, 0), 5)).mesh()


class Servos(unittest.TestCase):
    def test_every_servo_of_the_table(self):
        """Pocket, holes, seat of the horn, on the mesh, for each name in print.md."""
        names = list(s.sizes()[0])
        self.assertGreaterEqual(len(names), 11)
        for name in names:
            m = s.servo(name)
            z, small = m.size, m.small
            with self.subTest(name):
                self.assertLess(m.size["ear"] + z["ear_thick"], z["H"])
                plate = (s.box((-60, -20, -5), (40, 20, 0)) - m.pocket()).mesh()
                self.assertEqual(plate.open_edges(), 0)
                inside = (m.mid, -1.0, -2.5)
                self.assertAlmostEqual(gap(plate, (m.mid, -5 if small else -7, -2.5), (1, 0, 0)), z["L"] + .6, delta=.1)
                self.assertAlmostEqual(gap(plate, inside, (0, 1, 0)), z["W"] + .6, delta=.1)
                for i in (1, -1):
                    hole = (m.mid + i * z["holes"] / 2, z["across"] / 2, -2.5)
                    self.assertAlmostEqual(gap(plate, hole, (0, 1, 0)), 1.6 if small else 3.6, delta=.1)
                    self.assertAlmostEqual(gap(plate, hole, (1, 0, 0)), (1.6 if small else 3.6) + .8, delta=.1)
                limb = (s.box((-20, -20, m.low), (40, 20, m.low + 5)) - m.seat()).mesh()
                self.assertEqual(limb.open_edges(), 0)
                deep = 1.9 if small else 1.0
                at = limb.cuts((2.9 if small else 5, 1.2, m.low - 5), (0, 0, 1))[0] - 5
                self.assertAlmostEqual(at, deep, delta=.1)
                self.assertAlmostEqual(gap(limb, (0, 0, m.low + .5), (0, 1, 0)), (7 if small else 20) + .6, delta=.1)
                self.assertGreater(m.grams, 5)
                self.assertEqual(s.shared(m.body, s.box((-60, -20, -5), (40, 20, 0)) - m.pocket()), 0)
                self.assertEqual(s.shared(m.horn(), s.box((-20, -20, m.low), (40, 20, m.low + 5)) - m.seat()), 0)
                self.assertEqual(s.shared(m.body, s.box((-20, -20, m.low), (40, 20, m.low + 5)) - m.seat()), 0)

    def test_walls_around_the_holes(self):
        """The notch for the cable and the way for the case leave at least 0.8 mm between themselves and a screw hole."""
        for name in ("SG90", "MG90S", "MG92B", "MG996R", "DS3218", "LD-27MG", "S3003"):
            m = s.servo(name)
            slab = lambda x, w: s.box((x, -w, -3), (m.size["shaft"] + 9, w, -2))
            hole, all_holes = m._screws(.8 if m.small else 1.8, .4, -9, 9), m.pocket()
            way = m.pocket(cable=False) - hole.grow(.02)
            notch = (all_holes - m.pocket(cable=False).grow(.05)) & slab(m.size["shaft"] + .4, 20)
            with self.subTest(name):
                self.assertGreater(s.shared(notch, notch, .1), 2)                      # there is one
                self.assertEqual(s.shared(hole.grow(.75), notch, .1), 0)
                self.assertEqual(s.shared(hole.grow(.75), way & slab(-99, 20), .1), 0)

    def test_yours_and_unknown(self):
        self.assertEqual(s.servo("mg90s", ear=18.9).bottom, -18.9)
        with self.assertRaisesRegex(KeyError, "only for"):
            s.servo("XYZ1")
        with self.assertRaisesRegex(KeyError, "unknown: ears"):
            s.servo("MG90S", ears=3)

    def test_test_piece(self):
        for name in ("MG90S", "MG996R"):
            m = s.servo(name).test_piece().mesh()
            self.assertEqual((m.open_edges(), m.pieces()), (0, 1))
            self.assertAlmostEqual(np.ptp(m.V[:, 2]), 4 if name == "MG90S" else 5, delta=.05)

    def test_clash_sees_a_clash(self):
        """A check that always says "free" is worse than none."""
        m = s.servo("MG90S")
        plate = s.box((-24, -10, -4), (13, 10, 0))
        self.assertGreater(s.shared(m.body, plate), 500)
        self.assertEqual(s.shared(m.body, plate - m.pocket()), 0)
        limb = s.box((0, -4, m.low), (40, 4, m.low + 4)) - m.seat()
        post = s.box((-4, 25, 0), (4, 33, 20))
        self.assertEqual([d for d, _ in s.clash(limb, post, range(0, 181, 15))], [75, 90, 105])
        self.assertAlmostEqual(s.shared(s.box((0, 0, 0), (10, 10, 10)), s.box((5, 5, 5), (20, 20, 20))), 125, delta=1)


class Files(unittest.TestCase):
    def test_saved_as_it_lies_on_the_bed(self):
        with tempfile.TemporaryDirectory() as d:
            part = s.box((5, 6, 7), (15, 26, 37)) + s.box((5, 6, 7), (45, 26, 10))                 # an L: 40 long, 20 wide, 30 high
            for down, size in (("-z", (40, 20, 30)), ("-x", (20, 30, 40)), ("+z", (40, 20, 30)), ("-y", (30, 40, 20)), ("+x", (20, 30, 40)), ("+y", (30, 40, 20))):
                f = part.save(Path(d, "a", "l.stl"), down=down, quiet=True)
                t = read(f["file"])
                p = t.reshape(-1, 3)
                with self.subTest(down):
                    self.assertAlmostEqual(p[:, 2].min(), 0, places=4)
                    self.assertLess(np.abs(np.sort(np.ptp(p, axis=0)[:2]) - np.sort(size[:2])).max(), .1)
                    self.assertAlmostEqual(np.ptp(p, axis=0)[2], size[2], delta=.1)
                    a, b, c = t.transpose(1, 0, 2)
                    self.assertAlmostEqual(np.einsum("ij,ij->", a, np.cross(b, c)) / 6, 7800, delta=30)       # positive: not turned inside out or mirrored
                    self.assertEqual((f["open_edges"], f["pieces"]), (0, 1))
            self.assertGreater(part.save(Path(d, "b.stl"), down="+z", quiet=True)["hangs_mm2"], 1)
            self.assertAlmostEqual(part.save(Path(d, "b.stl"), down="-z", quiet=True)["on_bed_mm2"], 800, delta=8)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                (s.box((0, 0, 0), (230, 5, 2)) + s.box((0, 9, 0), (5, 14, 2))).save(Path(d, "c.stl"), step=1)
            self.assertIn("2 LOOSE PIECES", out.getvalue())
            self.assertIn("TOO BIG", out.getvalue())

    def test_a_face_that_a_blend_lifted(self):
        """The blend swells the flat side where the two parts overlap, so the rest of it hangs a quarter of a millimetre above the bed: said, and gone when the side is cut last."""
        part = s.box((-20, -10, 0), (20, 10, 5)).blend(s.box((10, -8, -4), (18, 8, 5)), 1)
        with tempfile.TemporaryDirectory() as d:
            for flat, p in ((False, part), (True, part & s.box((-30, -30, -9), (30, 30, 5))), (True, s.box((0, 0, 0), (20, 20, 9), round=2)), (True, s.ball((0, 0, 0), 12)), (True, s.servo("MG90S").test_piece())):
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    f = p.save(Path(d, "a.stl"), down="+z")
                self.assertEqual("NOT FLAT BELOW" in out.getvalue(), not flat, out.getvalue())
                self.assertEqual(f["lifted_mm2"] > 500, not flat, f)

    def test_grams(self):
        """0.9 mm of solid skin and 15% inside, against the sum by hand."""
        cube = s.box((0, 0, 0), (20, 20, 20))
        core = 18.2 ** 3
        self.assertAlmostEqual(cube.grams(), 1.24e-3 * (8000 - .85 * core), delta=.35)
        thin = s.box((0, 0, 0), (40, 20, 1.6))
        self.assertAlmostEqual(thin.grams(), 1.24e-3 * 1280, delta=.12)
        self.assertAlmostEqual(cube.grams(infill=1), 9.92, delta=.3)

    def test_drawings_of_thin_slanted_walls(self):
        """The coarse mesh for the page and the video: a slanted wall of 1.6 mm had grooves half as deep as itself, and stood in 20 pieces."""
        with tempfile.TemporaryDirectory() as d:
            for thick in (1.6, 1.0):
                block = s.prism([(0, 0), (30, 0), (30, 30)], -10, 10, "y")
                wall = block - block.move(thick * 2 ** .5)
                look = s.Look(d)
                look.geom("wall", wall, 5)
                t = read(Path(d, "wall.stl"))
                V, F = np.unique(t.reshape(-1, 3), axis=0, return_inverse=True)
                m = s.Mesh(V, F.reshape(-1, 3))
                with self.subTest(thick):
                    self.assertGreater(wall.mesh(1.2, .1).strays(wall), .1)                   # the test can see it
                    self.assertLess(m.strays(wall), .01)
                    self.assertEqual((m.open_edges(), m.pieces()), (0, 1))
                    self.assertLess(look.names["wall"], 3000)

    def test_picture(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as d:
            s.picture(Path(d, "p.png"), s.box((0, 0, 0), (20, 20, 20)), s.ball((40, 10, 10), 10), width=320)
            im = np.asarray(Image.open(Path(d, "p.png")))
            self.assertEqual(im.shape[1:], (320, 3))
            some = (np.abs(im.astype(int) - 246).max(-1) > 30).mean()
            self.assertTrue(.2 < some < .8, some)


class Example(unittest.TestCase):
    def test_pup(self):
        """The example that agents copy: runs, nothing meets, everything is closed, short, and itwalks reads the robot.xml with the meshes on the page."""
        import mujoco
        import itwalks as w
        code = (SKILL / "examples/pup/parts.py").read_text(encoding="utf-8")
        self.assertLessEqual(len(code.splitlines()), 120)
        with tempfile.TemporaryDirectory() as d:
            Path(d, "parts.py").write_text(code.replace("str(HERE.parent.parent / \"scripts\")", repr(str(SKILL / "scripts"))), encoding="utf-8")
            r = subprocess.run([sys.executable, "parts.py"], cwd=d, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr[-500:])
            self.assertEqual(len(re.findall("  free$|free$", r.stdout, re.M)), 6, r.stdout)
            self.assertNotIn("NOT CLOSED", r.stdout)
            self.assertNotIn("LOOSE", r.stdout)
            self.assertEqual(len(list(Path(d, "print").glob("*.stl"))), 7)
            m = mujoco.MjModel.from_xml_path(str(Path(d, "robot.xml")))
            self.assertEqual(m.nu, 8)
            self.assertTrue(.25 < m.body_mass.sum() < .45)
            robot = w.load_robot(str(Path(d, "robot.xml")), servo_name="MG90S")
            self.assertEqual(len(robot.feet), 4)
            tape = np.tile(np.r_[0, robot.home, np.zeros(robot.model.nv)], (100, 1))
            meshes = []
            drawn = w.scene_robot(robot, tape, [], meshes)["geoms"]
            self.assertEqual(sum(g["t"] == 7 for g in drawn), 4 + 4 * 3)                 # body, head, eyes, hip servos; thigh, knee servo and shin of each leg
            self.assertEqual({g["t"] for g in drawn}, {7, 6})                            # and two boxes, battery and board: nothing that only touches
            self.assertEqual(len(meshes), 4 + 2 * 3)
            np.testing.assert_allclose(robot.range.mean(1), 0, atol=1e-6)                 # the horns go on in the pose that was drawn
            for q, meet in (((0, 0, 0, 0), False), ((30, 30, -30, 30), True), ((0, 30, -30, 0), True), ((-30, -30, 30, 30), False)):          # its legs can reach each other: the simulation knows it
                p = mujoco.MjData(robot.model)
                p.qpos[:] = robot.home
                p.qpos[2] += .3
                for name, deg in zip(("FL_hip", "FL_knee", "RL_hip", "RL_knee"), q):
                    p.joint(name).qpos[0] = np.radians(deg)
                mujoco.mj_forward(robot.model, p)
                self.assertEqual({robot.model.body(robot.model.geom_bodyid[g]).name for c in p.contact[:p.ncon] for g in c.geom}, {"FL_shin", "RL_shin"} if meet else set(), q)
            Path(d, "sent").mkdir()                                                      # the folder that the person gets: whole, and without a path of this computer
            w.export_xml(robot, Path(d, "sent/robot.xml"))
            Path(d, "sent").rename(Path(d, "far"))
            text = Path(d, "far/robot.xml").read_text(encoding="utf-8")
            self.assertNotIn(Path(d).name, text)
            self.assertEqual(mujoco.MjModel.from_xml_path(str(Path(d, "far/robot.xml"))).nmesh, 10)
            robot.spec.compile()                                                         # and the robot in memory still knows its own files


    def test_a_copy_needs_no_path(self):
        """What the person gets: parts.py with solid.py, print.md and servos.json next to it. The same servo, the same weight, and no word about a place on this computer."""
        with tempfile.TemporaryDirectory() as d:
            for f in ("examples/pup/parts.py", "scripts/solid.py", "references/print.md", "references/servos.json"):
                shutil.copy(SKILL / f, d)
            r = subprocess.run([sys.executable, "-c", "import parts as p; print(p.s.__file__, p.m.grams, p.s.servo('SG90').grams)"], cwd=d, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr[-500:])
            self.assertEqual(Path(r.stdout.split()[0]).parent.resolve(), Path(d).resolve())
            self.assertEqual([float(x) for x in r.stdout.split()[1:]], [s.servo("MG90S").grams, s.servo("SG90").grams])


class Texts(unittest.TestCase):
    def test_the_lines_at_the_top_run(self):
        """The first lines that an agent copies out of solid.py."""
        lines = [line[4:] for line in s.__doc__.splitlines() if line.startswith("    ")]
        code = "\n".join(lines).replace("/path/to/skills/itwalks/scripts", (SKILL / "scripts").as_posix())
        with tempfile.TemporaryDirectory() as d:
            r = subprocess.run([sys.executable, "-c", code], cwd=d, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr[-500:])
            self.assertIn("[]", r.stdout)
            self.assertTrue(Path(d, "print/TEST_FIRST.stl").exists() and Path(d, "look.png").exists())


if __name__ == "__main__":
    unittest.main()
