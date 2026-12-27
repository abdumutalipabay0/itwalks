"""The film of the walk, walk.mp4: the motion comes from MuJoCo with the walk of the board, the picture from Blender. Only for this one film.

    python film.py [still 60]        needs mujoco, Blender and ffmpeg
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PLAN = [(0.0, (0, 0, 0)), (.6, (1, 0, 0)), (4.4, (1, 0, .9)), (7.4, (0, 0, 1)), (9.4, (0, 1, 0)), (11.4, (0, 0, 0)), (12.2, None)]       # seconds: forward, side, turn
FPS = 25


def collect(folder):
    import numpy as np

    import bench
    import dog as d
    import motion
    from shapes import join, mesh
    heaps = {}
    for i in d.robot():
        if i.name in bench.SEEN or i.kind == "screw":
            heaps.setdefault((i.link, i.color, i.stuff), []).append(i.shape)
    out, about = {}, []
    for k, (key, shapes) in enumerate(heaps.items()):
        V, T = mesh(join(shapes))
        out[f"V{k}"], out[f"T{k}"] = V.astype("f4"), T.astype("i4")
        about.append(key)
    run = motion.play(HERE / "walk", PLAN, FPS)
    links = list(run[0][1])
    out["R"], out["t"] = (np.array([[F[q][n] for q in links] for _, F, _ in run]) for n in (0, 1))
    np.savez(folder / "film.npz", **out)
    (folder / "film.json").write_text(json.dumps(dict(about=about, links=links)))


def paint(folder, still):
    """Runs inside Blender."""
    import bpy
    import mathutils
    import numpy as np
    Z, J = np.load(folder / "film.npz"), json.loads((folder / "film.json").read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = bpy.context.scene
    linear = lambda h: [((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)] + [1]
    R, t = Z["R"], Z["t"] / 1000
    n, mats = len(R), {}
    S.frame_start, S.frame_end, S.render.fps = 1, n, FPS
    for k, (link, color, stuff) in enumerate(J["about"]):
        if (color, stuff) not in mats:
            m = mats[color, stuff] = bpy.data.materials.new(color + stuff)
            m.use_nodes = True
            p = m.node_tree.nodes["Principled BSDF"].inputs
            p["Base Color"].default_value, p["Roughness"].default_value, p["Metallic"].default_value = linear(color), dict(plastic=.5, gloss=.25, rubber=.8, metal=.3)[stuff], float(stuff == "metal")
        me = bpy.data.meshes.new(f"m{k}")
        me.from_pydata((Z[f"V{k}"] / 1000).tolist(), [], Z[f"T{k}"].tolist())
        me.materials.append(mats[color, stuff])
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(32))
        o = bpy.data.objects.new(f"o{k}", me)
        S.collection.objects.link(o)
        o.rotation_mode, before, i = "QUATERNION", None, J["links"].index(link)
        for f in range(n):
            q = mathutils.Matrix(R[f, i].tolist()).to_quaternion()
            if before and q.dot(before) < 0:
                q.negate()
            before, o.location, o.rotation_quaternion = q, t[f, i], q
            o.keyframe_insert("location", frame=f + 1)
            o.keyframe_insert("rotation_quaternion", frame=f + 1)
    bpy.ops.mesh.primitive_plane_add(size=30)
    m = bpy.data.materials.new("floor")
    m.use_nodes = True
    N = m.node_tree
    brick, where = N.nodes.new("ShaderNodeTexBrick"), N.nodes.new("ShaderNodeTexCoord")
    brick.offset = 0
    for name, v in {"Scale": 1.0, "Mortar Size": .0012, "Mortar Smooth": .2, "Brick Width": .1, "Row Height": .1, "Color1": (.80, .83, .86, 1), "Color2": (.80, .83, .86, 1), "Mortar": (.56, .60, .65, 1)}.items():
        brick.inputs[name].default_value = v
    N.links.new(where.outputs["Object"], brick.inputs["Vector"])
    N.links.new(brick.outputs["Color"], N.nodes["Principled BSDF"].inputs["Base Color"])
    N.nodes["Principled BSDF"].inputs["Roughness"].default_value = .7
    bpy.context.object.data.materials.append(m)
    S.world = bpy.data.worlds.new("sky")
    S.world.use_nodes = True
    sky = S.world.node_tree.nodes["Background"].inputs
    sky[0].default_value, sky[1].default_value = (.82, .87, .93, 1), .5
    k = np.hanning(2 * FPS + 1)
    pad = np.pad(t[:, 0], ((FPS, FPS), (0, 0)), mode="edge")
    c = np.stack([np.convolve(pad[:, a], k / k.sum(), "valid") for a in range(3)], 1)           # camera and lamps follow softly
    rig = bpy.data.objects.new("rig", None)
    S.collection.objects.link(rig)
    for f in range(n):
        rig.location, rig.rotation_euler = (c[f, 0], c[f, 1], .10), (0, 0, math.radians(14 * f / n))
        rig.keyframe_insert("location", frame=f + 1)
        rig.keyframe_insert("rotation_euler", frame=f + 1)

    def hang(name, data, at):
        o = bpy.data.objects.new(name, data)
        S.collection.objects.link(o)
        o.parent, o.location, o.rotation_euler = rig, at, (-mathutils.Vector(at)).to_track_quat("-Z", "Y").to_euler()
        return o
    a, b, r = math.radians(44), math.radians(16), 1.36
    lens = bpy.data.cameras.new("camera")
    lens.lens = 72
    S.camera = hang("camera", lens, (r * math.cos(a) * math.cos(b), r * math.sin(a) * math.cos(b), r * math.sin(b)))
    for at, size, power, color in (((.3, 1.6, 1.7), .8, 58, (1, .97, .93)), ((-1.6, -.6, 1.2), .9, 30, (.9, .95, 1)), ((1.8, -.8, .7), 1.0, 9, (1, 1, 1))):
        q = bpy.data.lights.new("lamp", "AREA")
        q.size, q.energy, q.color = size, power, color
        hang("lamp", q, at)
    engines = [e.identifier for e in S.render.bl_rna.properties["engine"].enum_items]
    S.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    S.eevee.taa_render_samples, S.eevee.use_raytracing = 48, True
    S.view_settings.view_transform, S.view_settings.look = "AgX", "AgX - Medium High Contrast"
    S.render.resolution_x, S.render.resolution_y, S.render.image_settings.file_format = 1280, 720, "PNG"
    S.render.filepath = str(folder / "f")
    if still:
        S.frame_set(still)
        S.render.filepath = str(folder / "still.png")
    bpy.ops.render.render(animation=not still, write_still=bool(still))


if __name__ == "__main__":
    if "bpy" in sys.modules or "--" in sys.argv:
        more = sys.argv[sys.argv.index("--") + 1:]
        paint(Path(more[0]), int(more[1]))
        sys.exit()
    still = int(sys.argv[2]) if sys.argv[1:2] == ["still"] else 0
    sys.argv = sys.argv[:1]
    blender = os.environ.get("BLENDER") or shutil.which("blender") or "/Applications/Blender.app/Contents/MacOS/Blender"
    with tempfile.TemporaryDirectory() as tmp:
        collect(Path(tmp))
        subprocess.run([blender, "-b", "--factory-startup", "--python", __file__, "--", tmp, str(still)], check=True, stdout=subprocess.DEVNULL)
        if still:
            shutil.copy(Path(tmp) / "still.png", HERE / "still.png")
        else:
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-r", str(FPS), "-i", f"{tmp}/f%04d.png", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(HERE / "walk.mp4")], check=True)
