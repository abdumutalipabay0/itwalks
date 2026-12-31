"""URDF files as people publish them. Of 22 public ones version 0.2 read 8, now it is 17; the other five have no weights, no joints, no shapes, or are templates. Each test here is a fault that one of them had, in a small robot written for the test. No file of anybody else is in here.
Run: python tests/test_urdf.py     (about a minute)"""
import json
import re
import sys
import tempfile
import types
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_itwalks as base  # noqa: E402

w, run, mujoco = base.w, base.run, base.mujoco
FACES = [(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)]


def block(size, at=(0, 0, 0), flat=False):
    """A box as triangles x 3 x 3; flat: only its floor."""
    v = np.array([[x, y, z] for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)]) * size + at
    return v[np.array(FACES[8:10] if flat else FACES)]


def ball(r, n):
    """A sphere of about 2 n n triangles."""
    a, b = np.meshgrid(np.linspace(0, np.pi, n + 1), np.linspace(0, 2 * np.pi, n + 1), indexing="ij")
    P = r * np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1)
    return np.concatenate([np.stack([P[:-1, :-1], P[1:, :-1], P[1:, 1:]], 2).reshape(-1, 3, 3), np.stack([P[:-1, :-1], P[1:, 1:], P[:-1, 1:]], 2).reshape(-1, 3, 3)])


def as_text(T):
    return "solid x\n" + "".join("facet normal 0 0 0\n outer loop\n" + "".join(f"  vertex {a:.6f} {b:.6f} {c:.6f}\n" for a, b, c in t) + " endloop\nendfacet\n" for t in T) + "endsolid x\n"


def as_obj(T):
    return "".join(f"v {a:.6f} {b:.6f} {c:.6f}\n" for a, b, c in T.reshape(-1, 3)) + "".join(f"f {3 * i + 1} {3 * i + 2} {3 * i + 3}\n" for i in range(len(T)))


I = '<inertia ixx="{0}" iyy="{0}" izz="{0}" ixy="0" ixz="0" iyz="0"/>'
MESH = '<geometry><mesh filename="{}"/></geometry>'
BOX = '<geometry><box size="{}"/></geometry>'


def link(name, kg=None, i=1e-5, see="", touch="", inertia=None):
    """A link of a URDF. see, touch: a geometry, or none."""
    return (f'<link name="{name}">' + (f'<inertial><mass value="{kg}"/>{inertia or I.format(i)}</inertial>' if kg is not None else "")
            + "".join(f"<visual>{x}</visual>" for x in [see] if x) + "".join(f"<collision>{x}</collision>" for x in [touch] if x) + "</link>")


def joint(name, up, down, at="0 0 0", kind="revolute", limit='<limit lower="-1.5" upper="1.5" effort="1" velocity="5"/>', axis="0 1 0"):
    return f'<joint name="{name}" type="{kind}"><parent link="{up}"/><child link="{down}"/><origin xyz="{at}"/><axis xyz="{axis}"/>{limit}</joint>'


def dog(trunk=None, thigh=None, shin=None, extra="", head="", turn=1, lying=False, sole=False, **kw):
    """Eight joints, 0.6 kg (lying: 0.3). Shins that hang down, or lie flat behind their knees. turn: which way the joints on the right count. sole: an ankle and a flat foot below each shin."""
    down = ".09 .01 .01" if lying else ".01 .01 .07"
    place = '<origin xyz="-.04 0 0"/>' if lying else '<origin xyz="0 0 -.035"/>'
    trunk = trunk or link("trunk", .1 if lying else .4, 1e-3, touch=BOX.format(".2 .08 .04"))
    thigh = thigh or (lambda n: link(n, .03, touch='<origin xyz="0 0 -.03"/>' + BOX.format(".01 .01 .05")))
    shin = shin or (lambda n: link(n, .02, touch=place + BOX.format(down)))
    text = trunk
    for n, x, y in (("front_left", .09, .06), ("front_right", .09, -.06), ("back_left", -.09, .06), ("back_right", -.09, -.06)):
        axis = f"0 {turn if 'right' in n else 1} 0"
        text += thigh(f"{n}_thigh") + joint(f"{n}_hip", "trunk", f"{n}_thigh", f"{x} {y} 0", axis=axis, **kw) + shin(f"{n}_shin") + joint(f"{n}_knee", f"{n}_thigh", f"{n}_shin", "0 0 -.07", axis=axis, **kw)
        if sole:
            text += link(f"{n}_foot", .01, touch='<origin xyz=".015 0 -.01"/>' + BOX.format(".04 .02 .004")) + joint(f"{n}_ankle", f"{n}_shin", f"{n}_foot", "0 0 -.07", axis=axis)
    return f'<?xml version="1.0"?>\n<robot name="rex">{head}{text}{extra}</robot>'


def ours(address="package://rex_description/meshes/{}.stl", **kw):
    """The same dog with a shape file for every part."""
    part = lambda f: lambda n, kg, i=1e-5: link(n, kg, i, see=MESH.format(address.format(f)), touch=MESH.format(address.format(f)))
    return dog(trunk=part("trunk")("trunk", .4, 1e-3), thigh=lambda n: part("thigh")(n, .03), shin=lambda n: part("shin")(n, .02), **kw)


SHAPES = dict(trunk=block((.2, .08, .04)), thigh=block((.01, .01, .05), (0, 0, -.03)), shin=block((.01, .01, .07), (0, 0, -.035)))


class Published(unittest.TestCase):
    """A folder like that of a ROS package: rex/package.xml, rex/urdf/rex.urdf, rex/meshes/*.stl. Everything else in the temporary folder is not its business."""

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.top = Path(t.name).resolve()
        self.rex = self.top / "rex"

    def put(self, name, T):
        """A shape, or any text or bytes, as a file in the project."""
        p = self.rex / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(T if isinstance(T, bytes) else T.encode() if isinstance(T, str) else w.as_stl(T))
        return p

    def robot(self, text, shapes=SHAPES, **kw):
        for n, T in shapes.items():
            self.put(f"meshes/{n}.stl", T)
        self.put("package.xml", "<package/>")
        return w.load_robot(self.put("urdf/rex.urdf", text), servo_name="MG90S", **kw)

    def refused(self, *how, **kw):
        with self.assertRaises(w.Problem) as e:
            self.robot(*how, **kw)
        return str(e.exception)

    def says(self, r, *words):
        said = " ".join(r.notes)
        for x in words:
            self.assertIn(x, said)
        return said

    def added_up(self, r):
        """What the file says that it weighs."""
        self.assertAlmostEqual(r.mass, sum(float(m.get("value")) for m in w.read_urdf(r.source).iter("mass")), places=6)
        self.assertEqual(w.unweighed(r.source), [])

    # -------------------------------------------------- the shapes are somewhere else

    def test_shapes_are_found_by_name_in_the_project(self):
        text = ours()
        r = self.robot(text)
        self.assertEqual((r.nu, len(r.feet), r.symmetric), (8, 4, True))
        self.says(r, "3 shape files are not where the file says, like package://rex_description/meshes/trunk.stl", "Taken by their names from meshes")
        self.added_up(r)
        self.assertEqual((self.rex / "urdf/rex.urdf").read_text(), text)                           # the file itself stays as it is, and nothing is left beside it
        self.assertEqual({p.name for p in self.rex.rglob("*") if p.is_file()}, {"package.xml", "rex.urdf", "trunk.stl", "thigh.stl", "shin.stl"})
        for address in ("../meshes/{}.stl", "{}.STL", "/home/somebody/ws/rex/meshes/{}.stl", "file:///C:/Users/me/{}.stl", "C:\\cad\\{}.stl", "$(find rex)/{}.stl", "model://rex/meshes/{}.stl"):
            with self.subTest(address):
                self.assertEqual("not where the file says" in " ".join(self.robot(ours(address)).notes), not address.startswith(".."))
        for old, new in (("trunk", "Trunk V4.001"), ("shin", "shin%20left")):                       # exporters change names; an address may be written like that of a web page
            text = text.replace(f"/{old}.stl", f"/{new}.stl")
        (self.rex / "meshes/shin.stl").rename(self.rex / "meshes/shin left.stl")
        (self.rex / "meshes/trunk.stl").rename(self.rex / "meshes/TrunkV4_001.stl")
        self.assertEqual(self.robot(text, {}).nu, 8)

    def test_of_two_files_with_one_name_the_folder_before_it_decides(self):
        self.put("old/meshes/shin.stl", block((.01, .01, .03)))
        self.put("rex_description/meshes/shin.stl", block((.01, .01, .05), (0, 0, -.025)))
        self.assertAlmostEqual(self.robot(ours()).height, .02 + .07 + .05 - .02, places=2)
        self.assertNotIn("same name", " ".join(self.robot(ours()).notes))
        r = self.robot(ours("{}.stl"))                                                             # nothing says which one: then it is told
        self.says(r, "Two different files have the same name: took ")

    def test_only_the_project_is_searched(self):
        """Not what a stranger's file points to, not what a link in the project points to, not the folder where all downloads lie."""
        secret = self.top / "private/shin.stl"
        secret.parent.mkdir()
        secret.write_bytes(w.as_stl(SHAPES["shin"]))
        rest = {k: SHAPES[k] for k in ("trunk", "thigh")}
        for address in ("../../private/shin.stl", "../../../../../../../../.." + str(secret), str(secret), f"file://{secret}", "package://../../private/shin.stl", "../meshes/../../private/shin.stl"):
            with self.subTest(address):
                says = self.refused(ours().replace("package://rex_description/meshes/shin.stl", address), rest)
                self.assertIn("1 of its shape files is not there: shin.stl. Copy it into the folder", says)
                self.assertIn(str(self.rex), says)
        try:
            (self.rex / "meshes/shin.stl").symlink_to(secret)
            (self.rex / "more").symlink_to(secret.parent, target_is_directory=True)
        except OSError:                                                                            # Windows without the right to make links
            return
        self.assertIn("not there", self.refused(ours(), rest))
        self.assertIn("not there", self.refused(ours("../meshes/{}.stl"), rest))
        self.assertIn("not there", self.refused(ours("../more/{}.stl"), rest))
        (self.rex / "meshes/shin.stl").unlink()
        (self.rex / "real").mkdir()
        (self.rex / "real/part.stl").write_bytes(secret.read_bytes())
        (self.rex / "meshes/shin.stl").symlink_to("../real/part.stl")                              # a link that stays inside is fine
        self.assertEqual(self.robot(ours("../meshes/{}.stl"), rest).nu, 8)

    def test_how_far_a_project_goes(self):
        far = lambda p: [x.relative_to(self.top).as_posix() for x in w.project(p)[0]]
        deep = self.top / "ws/a/b/c"
        deep.mkdir(parents=True)
        self.assertEqual(far(deep), ["ws/a/b/c"])
        (self.top / "ws/other").mkdir()
        (self.top / "ws/a/README.md").write_text("x")                                              # one folder without a sign may lie between
        self.assertEqual(far(deep), ["ws/a/b/c", "ws/a"])
        (self.top / "ws/README.md").write_text("x")
        (self.top / "ws/a/LICENSE").write_text("x")                                                # up to a licence, a ROS package, or a folder with shapes
        self.assertEqual(far(deep), ["ws/a/b/c", "ws/a"])
        (self.top / "ws/a/LICENSE").unlink()
        (self.top / "ws/a/b/meshes").mkdir()
        self.assertEqual(far(deep), ["ws/a/b/c", "ws/a/b"])
        (self.top / "ws/.git").mkdir()                                                             # a clone says itself how far it goes
        self.assertEqual(far(deep), ["ws/a/b/c", "ws/a/b", "ws/a", "ws"])

    def test_the_home_folder_is_no_project(self):
        home = self.top / "home/ann"
        for f in ("Pictures/shin.stl", "Downloads/other/shin.stl", "Documents/.git/x", "README.md", "Downloads/README.md"):
            (home / f).parent.mkdir(parents=True, exist_ok=True)
            (home / f).write_bytes(w.as_stl(SHAPES["shin"]))
        (home / ".config").mkdir()
        (home / ".config/user-dirs.dirs").write_text('XDG_DOWNLOAD_DIR="$HOME/T\u00e9l\u00e9chargements"\n', encoding="utf-8")
        with unittest.mock.patch.object(w.Path, "home", return_value=home):
            for folder, heap in (("T\u00e9l\u00e9chargements", True), ("OneDrive - Uni/Documents", True), ("rex", False), ("work/Downloads", False), ("../../mnt/c/Users/me", True), ("../../mnt/c/Users/me/Downloads", True), ("../../mnt/c/Users/me/rex", False)):
                self.assertEqual(w.project((home / folder).resolve())[1], heap, folder)
            for folder in ("Downloads", "Downloads/rex", ".", "Documents", "robots/rex"):
                with self.subTest(folder):
                    self.rex = home / folder
                    urdf = self.put("rex.urdf", ours())
                    for n in ("trunk", "thigh"):
                        self.put(f"meshes/{n}.stl", SHAPES[n])
                    with self.assertRaises(w.Problem) as e:
                        w.load_robot(urdf)
                    self.assertIn("not there: shin.stl", str(e.exception))
                    self.assertEqual("or into a folder `meshes` in it" in str(e.exception), folder != "Downloads/rex" and folder != "robots/rex")
                    p = self.put("meshes/shin.stl", SHAPES["shin"])                                # beside it, in a folder with such a name, it counts
                    self.assertEqual(w.load_robot(urdf).nu, 8)
                    p.unlink()

    # -------------------------------------------------- shapes that MuJoCo does not take

    def test_what_nobody_can_read_is_left_out_and_named(self):
        cover = lambda f: link("cover", .01, see=MESH.format(f)) + joint("f", "trunk", "cover", kind="fixed", limit="")
        big = block((.03, .03, .03))
        for name, content, why in (("lid.dae", "<COLLADA/>", "MuJoCo reads .stl and .obj, no .dae"), ("lid.stl", "version https://git-lfs.github.com/spec/v1\noid sha256:12\n", "`git lfs pull` fetches the shape itself"),
                                   ("lid.stl", b"\0" * 80 + b"\xff\xff\xff\x7f", "damaged"), ("lid.stl", w.as_stl(big * np.nan), "non-finite"), ("lid.obj", "v 1 2\nf 1 2 3\n", "("), ("lid.stl", b"", "(")):
            with self.subTest(name + why):
                p = self.put(f"meshes/{name}", content)
                r = self.robot(ours(extra=cover(f"package://rex/{name}")))
                self.assertRegex(self.says(r, "Shapes left out: " + name, why), r"Shapes left out: lid\.\w+ \(.+\)")
                self.assertEqual((len(r.feet), r.doubts), (4, []))
                self.added_up(r)
                p.unlink()
        r = self.robot(ours(extra=cover("package://rex/gone.stl")))
        self.says(r, "Shapes left out: gone.stl (not found)")

    def test_a_leg_whose_shape_cannot_be_read_does_not_pass_as_clean(self):
        shapes = {k: SHAPES[k] for k in ("trunk", "shin")}
        self.put("meshes/thigh.dae", "<COLLADA/>")
        r = self.robot(ours().replace("thigh.stl", "thigh.dae"), shapes)
        self.assertIn("touch nothing in this simulation, because MuJoCo cannot use the shapes: thigh.dae", r.doubts[0])
        self.assertIn("Export them as .stl, with the same names, into the same folder", r.doubts[0])
        self.put("meshes/thigh.stl", SHAPES["thigh"])                                              # and who does that is done
        r = self.robot(ours().replace("thigh.stl", "thigh.dae"), shapes)
        self.assertEqual((r.doubts, r.model.nmesh), ([], self.robot(ours()).model.nmesh))
        self.says(r, "For thigh.dae it gets the file with the same name, like meshes/thigh.stl")
        (self.rex / "meshes/thigh.stl").unlink()
        self.put("meshes/bumper.dae", "<COLLADA/>")
        r = self.robot(ours().replace('<collision><geometry><mesh filename="package://rex_description/meshes/thigh.stl"', '<collision><geometry><mesh filename="bumper.dae"'))       # with a drawing it does
        self.assertEqual(r.doubts, [])
        self.says(r, "4 parts have no shape of their own for touching things", "there the drawing touches")

    def test_the_shape_that_touches_knows_its_size(self):
        """A drawing as .dae in meters, and an .stl with the same name in millimeters for touching: nobody may draw that .stl as if it were in meters."""
        text = re.sub(r"<visual>(.*?)shin.stl(.*?)<collision><geometry><mesh ", r'<visual>\1shin.dae\2<collision><geometry><mesh scale=".001 .001 .001" ', ours())
        self.assertEqual((text.count("shin.dae"), text.count("scale")), (4, 4))
        r = self.robot(text, {**SHAPES, "shin": SHAPES["shin"] * 1000})
        self.assertAlmostEqual(r.height, self.robot(ours()).height, places=5)
        self.assertLess(r.model.geom_rbound[r.model.geom_type == int(w.G.mjGEOM_MESH)].max(), .2)

    def test_flat_drawings_stay_and_flat_shapes_touch_nothing(self):
        self.put("meshes/logo.stl", block((.03, .03, 0), flat=True))
        logo = lambda **k: link("logo", .001, **k) + joint("l", "trunk", "logo", "0 0 .03", kind="fixed", limit="")
        r = self.robot(ours(extra=logo(see=MESH.format("logo.stl"))))
        self.assertIn("logo", [r.model.mesh(i).name for i in range(r.model.nmesh)])
        self.assertNotIn("left out", " ".join(r.notes))
        self.says(self.robot(ours(extra=logo(touch=MESH.format("logo.stl")))), "Shapes left out: logo.stl (flat")

    def test_shapes_as_text_and_as_obj(self):
        a = self.robot(ours())
        self.put("meshes/trunk.stl", as_text(SHAPES["trunk"]))
        self.put("meshes/shin.obj", as_obj(SHAPES["shin"]))
        (self.rex / "meshes/shin.stl").unlink()
        b = self.robot(ours().replace("shin.stl", "shin.obj"), {})
        self.assertAlmostEqual(a.height, b.height, places=5)
        self.assertAlmostEqual(a.size, b.size, places=4)

    def test_an_obj_of_several_groups_is_drawn_whole(self):
        """As CAD programs export an assembly. MuJoCo alone would show the first group."""
        lines = as_obj(SHAPES["shin"]).splitlines(True)
        first = next(i for i, x in enumerate(lines) if x.startswith("f"))
        self.put("meshes/shin.obj", "".join([*lines[:first], "g one\n", *lines[first:first + 1], "g two\n", *lines[first + 1:]]))
        r = self.robot(ours().replace("shin.stl", "shin.obj"))
        self.assertIn(len(SHAPES["shin"]), r.model.mesh_facenum[[r.model.geom_dataid[g] for g in range(r.model.ngeom) if r.model.geom_group[g] == 2 and "shin" in r.model.body(r.model.geom_bodyid[g]).name]])

    def test_too_many_triangles_become_fewer_and_the_outline_stays(self):
        fine = ball(.03, 340)
        self.assertGreater(len(fine), 200000)                                                      # MuJoCo refuses such a file
        self.put("meshes/head.stl", fine)
        self.put("meshes/head.obj", as_obj(ball(.02, 100)))
        head = "".join(link(n, .01, see=MESH.format(f)) + joint(n, "trunk", n, f"{x} 0 .05", kind="fixed", limit="") for n, f, x in (("a", "head.stl", .05), ("b", "head.obj", -.05)))
        with unittest.mock.patch.dict(w.MOST, triangles=30000):
            r = self.robot(ours(extra=head))
        self.says(r, "made coarser, from 251,200 triangles to")
        m = r.model
        self.assertLessEqual(m.nmeshface, 30000)
        self.assertGreater(m.nmeshface, 10000)
        for name, size in (("head", .06), ("head_", .04)):
            v = m.mesh_vert[m.mesh_vertadr[m.mesh(name).id]:][:m.mesh_vertnum[m.mesh(name).id]]
            np.testing.assert_allclose(np.ptp(v, 0), size, rtol=.03)
        self.assertEqual({int(m.mesh_facenum[m.mesh(n).id]) for n in ("trunk", "shin")}, {12})      # small ones stay as they are

    def test_things_bump_into_the_shape_that_was_drawn(self):
        """Only the hull of a shape is kept for touching: the same for MuJoCo, and a hundred worlds do not carry the drawing."""
        L = np.concatenate([block((.2, .08, .04)), block((.03, .03, .09), (.05, 0, .06))]) + (.01, .02, 0)
        self.put("meshes/trunk.stl", L)
        r = self.robot(ours(), {k: SHAPES[k] for k in ("thigh", "shin")})
        m = r.model
        d = mujoco.MjData(m)
        mujoco.mj_kinematics(m, d)
        see, touch = ([g for g in range(m.ngeom) if m.geom_bodyid[g] == r.root and m.geom_group[g] == k] for k in (2, 3))
        points = lambda g: m.mesh_vert[m.mesh_vertadr[m.geom_dataid[g]]:][:m.mesh_vertnum[m.geom_dataid[g]]] @ d.geom_xmat[g].reshape(3, 3).T + d.geom_xpos[g] - d.xpos[r.root]
        self.assertEqual((len(see), len(touch), m.geom_contype[see[0]], bool(m.geom_contype[touch[0]])), (1, 1, 0, True))
        for g in (*see, *touch):
            np.testing.assert_allclose([points(g).min(0), points(g).max(0)], [L.min((0, 1)), L.max((0, 1))], atol=1e-6)
        self.assertLess(w.with_play(r, 2).model.nmeshface, .6 * m.nmeshface)
        scene = w.scene_robot(r, np.tile(r.start_state()[None], (200, 1)), [], [])                    # and one sees the drawing only
        self.assertEqual(len(scene["geoms"]), 9)

    def test_who_drew_no_shapes_for_touching_gets_the_drawing(self):
        r = self.robot(re.sub("<collision>.*?</collision>", "", ours()))
        self.assertEqual(len(r.feet), 4)
        self.says(r, "9 parts have no shape of their own for touching things")
        self.added_up(r)
        r = self.robot(ours().replace('<collision><geometry><mesh filename="package://rex_description/meshes/trunk.stl"', '<collision><geometry><mesh scale=".001 .001 .001" filename="package://rex_description/meshes/trunk.stl"'))
        self.says(r, "trunk: the shape that touches things was 1000 times smaller than the drawing")
        self.assertGreater(max(r.model.geom_rbound[g] for g in r.solid), .1)

    # -------------------------------------------------- weights and joints

    def test_the_weight_is_what_the_file_adds_up_to(self):
        """ROS wants no weight in the first link, so many files keep it in a second one; and MuJoCo makes one up for every shape that has none."""
        body = link("trunk", see=BOX.format(".2 .08 .04"), touch=BOX.format(".2 .08 .04"))
        inner = link("trunk_inertia", .4, 1e-3) + joint("i", "trunk", "trunk_inertia", kind="fixed", limit="")
        camera = link("camera", touch=BOX.format(".03 .09 .03")) + joint("c", "trunk", "camera", ".1 0 .03", kind="fixed", limit="")
        toe = link("toe", see=BOX.format(".02 .02 .02")) + joint("t", "front_left_shin", "toe", "0 0 -.06", kind="fixed", limit="")
        r = self.robot(dog(trunk=body, extra=inner + camera + toe))
        self.assertAlmostEqual(r.mass, .6, places=6)
        self.added_up(r)
        self.assertAlmostEqual(r.model.body_mass[r.root], .4, places=6)
        self.says(r, "No weight of their own in the file: trunk, camera, toe")
        w.weighed(r)                                                                               # `walk` does not stop
        self.assertTrue(base.stays_up(r))
        out = self.top / "out"
        out.mkdir()
        w.export_xml(r, out / "robot.xml")
        self.assertAlmostEqual(w.load_robot(out / "robot.xml").mass, .6, places=6)
        code, _, err = run("walk", str(self.put("urdf/rex.urdf", dog(trunk=body))), "--servo", "MG90S", "-o", f"{self.top}/o")
        self.assertEqual(code, 2)
        self.assertIn("1 moving part has no weight: trunk", err)

    def test_walk_keeps_the_shapes_of_somebody(self):
        """`walk rex.urdf -o .` beside a folder mesh/ put our copies of the shapes, as `mend` made them, over the originals."""
        for n, T in SHAPES.items():
            self.put(f"urdf/mesh/{n}.stl", T)
        text = self.put("urdf/mesh/trunk.stl", as_text(SHAPES["trunk"]))                            # an STL written as text becomes another file
        self.put("package.xml", "<package/>")
        path, was = self.put("urdf/rex.urdf", ours("mesh/{}.stl")), text.read_bytes()
        with unittest.mock.patch.object(w, "practise", side_effect=AssertionError("it began to search")):
            code, _, err = run("walk", str(path), "--servo", "MG90S", "-o", str(path.parent))
        self.assertEqual((code, text.read_bytes()), (2, was))
        self.assertIn("there is mesh/trunk.stl in it", err)                                        # the others are the same to the byte: nothing to lose

    def test_an_inertia_that_no_body_can_have(self):
        odd = '<inertia ixx="1e-6" iyy="1e-6" izz="1e-4" ixy="0" ixz="0" iyz="0"/>'
        r = self.robot(ours(extra=link("mast", .05, inertia=odd) + joint("m", "trunk", "mast", kind="fixed", limit="")))
        self.says(r, "1 part has an inertia that no real body can have (mast)")
        self.added_up(r)
        self.assertNotIn("inertia", " ".join(self.robot(ours()).notes))
        plain = link("mast", .05, i=2e-5, see=MESH.format("mast.stl")) + joint("m", "front_left_shin", "mast", limit='<limit lower="-1" upper="1"/>')
        self.put("meshes/mast.stl", block((.01, .02, .06)))
        for bad in (I.format(0), I.format(-1e-5), "", '<inertia ixx="1e-5" iyy="1e-5" izz="1e-5" ixy="1e-3" ixz="0" iyz="0"/>'):                    # none at all
            r = self.robot(ours(extra=plain.replace(I.format(2e-5), bad)))
            self.says(r, "1 part has a weight but no inertia, or a negative one (mast): took that of a box as large as its shape")
            self.added_up(r)
            np.testing.assert_allclose(r.model.body_inertia[r.model.body("mast").id], .05 * (.01 ** 2 + .02 ** 2 + .06 ** 2) / 18, rtol=1e-3)

    def test_joints_without_a_range(self):
        """What the exporter of a CAD program writes when nobody filled it in: 0 to 0."""
        for kind, limit in (("revolute", '<limit lower="0" upper="0" effort="0" velocity="0"/>'), ("continuous", ""), ("revolute", "")):
            r = self.robot(dog(kind=kind, limit=limit))
            self.says(r, "8 joints have no range in the file")
            np.testing.assert_allclose(np.degrees(r.range), [[-86, 86]] * 8, atol=.1)

    def test_all_that_is_missing_is_said_at_once(self):
        text = re.sub("<inertial>.*?</inertial>|<collision>.*?</collision>", "", ours())
        says = self.refused(text, {})
        self.assertIn("3 of its shape files are not there: trunk.stl, thigh.stl, shin.stl. Copy them into the folder of this file", says)
        self.assertIn("And 9 moving parts have no weight in the file", says)

    # -------------------------------------------------- the file itself

    def test_a_strangers_file_is_only_text(self):
        for text, says in (('<!DOCTYPE robot [<!ENTITY a SYSTEM "file:///etc/passwd">]><robot name="&a;"/>', "XML entities"), ("<robot><link", "not valid XML"), ("<mujoco/>", "a MuJoCo file, call it .xml"),
                           ('<robot xmlns:xacro="http://www.ros.org/wiki/xacro"><xacro:include filename="a.xacro"/></robot>', "xacro rex.urdf > robot.urdf"), (dog().replace('value="0.4"', 'value="${m}"'), "a xacro template"),
                           ("<robot>" + '<link name="a"/>' * 2001 + "</robot>", "2001 parts"), ("<robot name='x'>" + link("a", 1, touch=BOX.format("1 1 1")) + "</robot>", "no joint in it turns")):
            self.assertIn(says, self.refused(text))
        self.put("urdf/rex.urdf.xacro", "<robot/>")
        self.assertIn("xacro rex.urdf.xacro > robot.urdf", run("check", f"{self.rex}/urdf/rex.urdf.xacro")[2])
        with unittest.mock.patch.dict(w.MOST, text=1000):
            self.assertIn("this one is not read", self.refused(ours()))
        for limit in (dict(shape=100), dict(shapes=100)):
            with unittest.mock.patch.dict(w.MOST, limit):
                self.assertIn("MuJoCo can use none of its shapes", says := self.refused(ours(extra=f"<!--{limit}-->")))
                self.assertIn("too large a file", says)
        odd = ours(extra='<sensor:camera name="c"/><mujoco><compiler meshdir="/etc" inertiafromgeom="true"/></mujoco><include file="/etc/passwd"/>')
        self.added_up(self.robot(odd))                                                              # what it says to MuJoCo does not count
        self.says(self.robot(ours("package://a/<b>`$(id)`|/{}.stl".replace("<", "&lt;").replace(">", "&gt;"))), "like package://a/-b--$(id)--/trunk.stl")

    def test_what_ros_forgives(self):
        """MuJoCo and ROS read files that are no good XML, and so people publish them."""
        text = dog().replace("><", ">\n<")
        for k, x in {"a line before the first": "\n" + text, "lines of dashes": text.replace("<link", "<!-- ---- legs ---- -->\n<link", 1), "a byte of Windows": text.replace("<link", "<!-- 90\xb0 -->\n<link", 1).encode("latin-1"),
                     "a bare &": text.replace('"rex"', '"R&D"'), "a prefix that nobody explains": text.replace('"rex"', '"rex" a:b="1"').replace("</robot>", "<c:d/></robot>"), "something after the end": text + "\n<gazebo/>",
                     "a name space": text.replace("<robot ", '<robot xmlns="http://www.ros.org" xmlns:xacro="http://www.ros.org/wiki/xacro" '), "a control character": text.replace("<link", "\x0c<link", 1), "utf-16": text.encode("utf-16")}.items():
            with self.subTest(k):
                self.assertEqual(self.robot(x).nu, 8)
        self.assertIn("more than 100 deep", self.refused("<robot>" + "<a>" * 3000 + "</a>" * 3000 + "</robot>"))

    def test_the_line_that_is_named_is_the_line_in_the_file(self):
        """The text that MuJoCo gets is another one: without comments, with parts more and less."""
        lines = ours(extra=link("a", .1, see=MESH.format("gone.stl")) + joint("j", "trunk", "a", kind="fixed", limit="")).replace("><", ">\n<").replace("<inertia ", "<inertia\n  ").split("\n")
        lines[3:3] = ["<!-- <link>", "", "-- -->"]
        for k in [k for k, x in enumerate(lines) if "<mass" in x or "<axis" in x or 'xyz="0 0 -.07"' in x][::3]:
            broken = "\n".join([*lines[:k], re.sub('="', '="x', lines[k], count=1), *lines[k + 1:]])
            self.assertIn(f", line {k + 1}\n", self.refused(broken) + "\n")

    def test_check_and_exam_print_every_repair(self):
        self.robot(ours())
        Path(self.top, "act.py").write_text("def act(t):\n    return [0.0] * 8\n")
        path = str(self.rex / "urdf/rex.urdf")
        code, out, err = run("check", path, "--servo", "MG90S", "-o", f"{self.top}/c.png", "--threads", "2")
        self.assertEqual((code, err), (0, ""))
        self.assertIn(" - 3 shape files are not where the file says", out)
        with unittest.mock.patch.object(w, "EXAM", {**w.EXAM, **dict(worlds=8, few=4, ladder_worlds=2, load_worlds=2, load_check=2, stand_worlds=2)}):
            out = run("exam", path, f"{self.top}/act.py", "--servo", "MG90S", "--threads", "2")[1]
        self.assertIn(" - 3 shape files are not where the file says", out)

    def test_the_folder_of_the_walk_stands_on_its_own(self):
        r = self.robot(ours())
        out = self.top / "out"
        out.mkdir()
        w.export_xml(r, out / "robot.xml")
        text = (out / "robot.xml").read_text()
        self.assertNotIn(str(self.top), text)
        self.assertNotIn("package://", text)
        again = w.load_robot(out / "robot.xml", servo_name="MG90S")
        np.testing.assert_allclose(again.home, r.home, atol=1e-6)
        self.assertEqual((again.nu, len(again.feet), again.model.nmesh), (8, 4, r.model.nmesh))


class Standing(unittest.TestCase):
    """A URDF cannot say how its robot stands. All joints at 0, one real robot dog lay on its knees, and got WALKS for crawling on them."""

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.top = Path(t.name)

    def robot(self, text, stand=None, **kw):
        p = self.top / "rex.urdf"
        p.write_text(text)
        return w.load_robot(p, servo_name="MG92B", stand=stand) if not kw else w.Robot(str(p), servo_name="MG92B", stand=stand, **kw)

    def angles(self, r):
        return {n: round(float(np.degrees(r.home[a]))) for n, a in zip(r.names, r.qadr)}

    def test_a_pose_in_degrees(self):
        a = self.angles(self.robot(dog(), "*hip=-30, *knee=60"))
        self.assertEqual((a["front_left_hip"], a["back_right_hip"], a["front_left_knee"], a["back_right_knee"]), (-30, -30, 60, 60))
        a = self.angles(self.robot(dog(), "back*hip=-20, *hip=-30, *knee=60, front_left_knee=61", foreign=True))          # the exact name first, then the first pattern that fits
        self.assertEqual((a["back_left_hip"], a["front_left_hip"], a["front_left_knee"], a["front_right_knee"]), (-20, -30, 61, 60))
        r = self.robot(dog(turn=-1), "*hip=-30, *knee=60")                                          # joints that count the other way round on the right
        a = self.angles(r)
        self.assertEqual((a["front_left_hip"], a["front_right_hip"], a["back_left_knee"], a["back_right_knee"]), (-30, 30, 60, -60))
        self.assertTrue(r.symmetric)
        self.assertIn("front_right_hip, front_right_knee, back_right_hip, back_right_knee turn the other way round", " ".join(r.notes))
        self.assertEqual(self.angles(r.again("rough:0.01")), a)                                     # and the exam's other floors get the same pose
        a = self.angles(self.robot(dog(turn=-1), "*left_hip=-30, *right_hip=30, *left_knee=60, *right_knee=-60"))
        self.assertEqual((a["front_left_hip"], a["front_right_hip"], a["back_left_knee"], a["back_right_knee"]), (-30, 30, 60, -60))

    def test_what_cannot_be_a_pose(self):
        for text, says in (("*toe*=3", "names *toe*. The file has front_left_hip"), ("*knee", "is not NAME=DEGREES"), ("*knee=much", "is not NAME=DEGREES"), ("*knee=nan", "is not NAME=DEGREES"), ("", "names no joint"),
                           ("*knee=120", "cannot go to 120 degrees, in the file it turns from -86 to 86")):
            with self.assertRaises(w.Problem) as e:
                self.robot(dog(), text)
            self.assertIn(says, str(e.exception))
        with self.assertRaises(w.Problem) as e:                                                     # nobody wrote a range: then one is assumed, and the pose has to fit into it
            self.robot(dog(kind="continuous", limit=""), "*knee=120")
        self.assertIn("because the file gives it no range, and then -86 to 86 is assumed", str(e.exception))
        self.assertEqual(self.angles(self.robot(dog(kind="continuous", limit=""), "*knee=80"))["back_left_knee"], 80)
        code, _, err = run("check", "dog", "--stand", "*knee*=3")
        self.assertEqual(code, 2)
        self.assertIn("A robot.json is drawn in its standing pose", err)

    def test_on_its_knees(self):
        r = self.robot(dog(lying=True))
        self.assertIn("It stands on its knees", w.kneels(r))
        self.assertIn('--stand "front_left_hip=20, front_left_knee=-30"', w.kneels(r))
        self.assertEqual(w.kneels(self.robot(dog(lying=True), "*knee=-80, *hip=10")), "")
        self.assertIn("Try another pose", w.kneels(self.robot(dog(lying=True), "*knee=3")))
        for text in (dog(), dog(sole=True), dog(sole=True).replace('<origin xyz=".015 0 -.01"/>', '<origin xyz=".02 0 -.01"/>'),                # a flat foot right under its ankle is no knee
                     dog(sole=True).replace('<origin xyz="0 0 -.035"/>', '<origin xyz="0 0 -.047"/>')):                                      # nor is the end of the shin, if it reaches the floor beside a thin foot
            r = self.robot(text)
            self.assertEqual((len(r.feet), w.kneels(r)), (4, ""))
        for n in base.BUILT_IN:
            self.assertEqual(w.kneels(w.load_robot(n)), "", n)

    def test_on_some_of_its_legs_only(self):
        """A public robot dog stretches its forelegs out with all joints at 0, and was taken for a robot with two legs."""
        up = lambda text, names, turn="0 2.2 0": re.sub(rf'(<child link="(?:{names})_thigh"/><origin xyz="[^"]*")', rf'\1 rpy="{turn}"', text)
        r = self.robot(up(dog(), "front_left|front_right"))
        self.assertEqual(len(r.feet), 2)
        self.assertIn('Only 2 of its 4 legs reach the floor. The file does not say how it stands, so all joints are at 0. Give its standing pose in degrees, as the joints count them: --stand "back_left_hip=20, back_left_knee=-30"', w.kneels(r))
        r = self.robot(up(dog(limit='<limit lower="0" upper="1.5"/>'), "front_left|front_right"))
        self.assertIn('--stand "back_left_hip=20, back_left_knee=30"', w.kneels(r))                 # an example has to be possible
        arms = lambda n: up(dog(), "front_left|front_right").replace("</robot>", "".join(link(f"hand{x}", .01, touch=BOX.format(".01 .01 .01")) + joint(f"wrist{x}", f"front_{x}_shin", f"hand{x}", "0 0 -.07") for x in n) + "</robot>")
        self.assertEqual(w.kneels(self.robot(arms(("left", "right")))), "")                         # with another number of joints than the legs they are arms

    def test_who_walks_on_the_knees_gets_no_clean_verdict(self):
        import test_repairs
        still = lambda r: np.tile(r.home, (5, 1)) - np.eye(r.model.nq)[r.fq + 2] * .003
        lying, up = self.robot(dog(lying=True)), self.robot(dog(lying=True), "*knee=-80, *hip=10")
        self.assertEqual((w.knees(lying, still(lying)), w.knees(up, still(up))), (1, 0))
        mixed = np.concatenate([still(lying)[:1]] * 2 + [still(lying)[:1] + np.eye(lying.model.nq)[lying.fq + 2]] * 7)      # only when a leg touches the floor does it count
        self.assertEqual(w.knees(lying, mixed), 1)
        v = test_repairs.Verdicts()
        for share, verdict in ((0, "WALKS"), (.1, "WALKS"), (.11, "WALKS, WITH PROBLEMS"), (None, "WALKS")):
            out = w.judge(lying, v.result(knees=share))
            self.assertEqual(out["verdict"], verdict)
        says = w.judge(lying, v.result(knees=.68))["problems"][0]
        self.assertIn("It walks on its knees: 68% of the time that a leg touches the floor", says)
        self.assertIn("--stand", says)
        says = w.judge(up, v.result(knees=.68))["problems"][0]                                      # weak servos do that too: then another pose is no help
        self.assertIn("It stands on its feet and goes down while it walks: stronger servos", says)
        self.assertNotIn("--stand", says)

    def test_check_and_exam_take_the_pose(self):
        path = self.top / "rex.urdf"
        path.write_text(dog(lying=True))
        Path(self.top, "act.py").write_text("def act(t):\n    return [0.0] * 8\n")
        self.assertIn("It stands on its knees", run("check", str(path), "--servo", "MG92B", "-o", f"{self.top}/c.png")[1])
        code, out, _ = run("check", str(path), "--servo", "MG92B", "--stand", "*knee=-80, *hip=10", "-o", f"{self.top}/c.png")
        self.assertEqual(code, 0)
        self.assertNotIn("knees", out)
        self.assertIn("The horns do not go on in the standing pose that you gave", out)
        seen = {}

        def look(r, walker, *a, **k):
            seen.update(r=r)
            raise w.Problem("enough")
        with unittest.mock.patch.object(w, "evaluate", look):
            run("exam", str(path), f"{self.top}/act.py", "--servo", "MG92B", "--stand", "*knee=-80, *hip=10")
        self.assertEqual(self.angles(seen["r"])["back_left_knee"], -80)
        self.assertIn("standing pose, from --stand, in degrees: front_left_hip 10, front_left_knee -80", " ".join(w.replaced(seen["r"])))
        with unittest.mock.patch.object(w, "hopeless", look):
            run("walk", str(path), "--servo", "MG92B", "--stand", "*knee=-80, *hip=10", "-o", f"{self.top}/o")
        self.assertEqual(self.angles(seen["r"])["back_left_knee"], -80)
        self.assertIn("--stand '*knee=-80, *hip=10'", w.parts(seen["r"], base.gait_for(seen["r"]), dict(power=None, weights=w.weights(seen["r"]))))

    def test_no_foot_on_the_floor_is_a_question_of_the_pose(self):
        """Three of 22 public files stretch their legs out or up with all joints at 0."""
        path = self.top / "rex.urdf"
        path.write_text(re.sub(r'(<child link="\w+_thigh"/><origin xyz="[^"]*")', r'\1 rpy="0 2.2 0"', dog()))
        Path(self.top, "act.py").write_text("def act(t):\n    return [0.0] * 8\n")
        self.assertIn("Fewer than two feet reach the ground as drawn. Give its standing pose", run("check", str(path), "--servo", "MG92B", "-o", f"{self.top}/c.png")[1])
        for cmd in (("walk", str(path), "-o", f"{self.top}/o"), ("exam", str(path), f"{self.top}/act.py")):
            code, _, err = run(*cmd, "--servo", "MG92B")
            self.assertEqual(code, 2)
            self.assertIn("fewer than two feet reach the floor in the standing pose", err)
            self.assertIn("--stand", err)
        self.assertEqual(len(self.robot(path.read_text(), "*hip=-86").feet), 4)


class Size(unittest.TestCase):
    def test_a_robot_that_is_ten_times_too_large(self):
        """0.27 kg and 1.46 m: a public file of a robot that fits on a hand."""
        with tempfile.TemporaryDirectory() as t:
            text = dog()
            times = lambda k: re.sub(r'(xyz|size)="([^"]*)"', lambda m: m[0] if m[2] == "0 1 0" else f'{m[1]}="' + " ".join(f"{float(x) * k:g}" for x in m[2].split()) + '"', text)
            for k, says in ((1, ""), (10, "about 10 times too large: then multiply every length in the file by 0.1"), (.1, "about 10 times too small: then multiply every length in the file by 10")):
                p = Path(t, "rex.urdf")
                p.write_text(times(k))
                r = w.load_robot(p, servo_name="MG90S")
                self.assertEqual(bool(w.size_says(r)), bool(says))
                self.assertIn(says, w.size_says(r))
        for n in base.BUILT_IN:
            self.assertEqual(w.size_says(types.SimpleNamespace(**{**vars(w.load_robot(n)), "source": "x"})), "", n)

    def crooked(self, t):
        p = Path(t, "y.urdf")
        p.write_text(dog().replace('axis xyz="0 1 0"', 'axis xyz="1 0 0"'))
        return p

    def test_drawn_along_y_and_what_we_say_cures_it(self):
        with tempfile.TemporaryDirectory() as t:
            p = Path(t, "rex.urdf")
            text = dog().replace('axis xyz="0 1 0"', 'axis xyz="1 0 0"')
            p.write_text(text)
            r = w.load_robot(p, servo_name="MG90S")
            self.assertIn(w.SIDEWAYS_URDF, r.notes)
            self.assertNotIn("quat", w.SIDEWAYS_URDF)
            lines = "".join(re.findall(r"<link .*?/>|<joint .*</joint>", w.SIDEWAYS_URDF)).replace("THE FIRST LINK", "trunk")
            p.write_text(text.replace("</robot>", lines + "</robot>"))
            turned = w.load_robot(p, servo_name="MG90S")
            self.assertFalse(w.sideways(turned))
            self.assertIn("Do that before --stand", " ".join(w.load_robot(self.crooked(t), servo_name="MG90S", stand="*knee=20").notes))
            self.assertAlmostEqual(turned.mass, r.mass, places=6)


if __name__ == "__main__":
    unittest.main()
