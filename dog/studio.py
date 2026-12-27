"""Pictures of the dog. As a rule with photo.py of the drawing kit, which needs only numpy. With BLENDER=yes before the command: soft light and real materials from Blender, some 10 seconds each. On a Mac the very first one takes ten minutes, while Blender prepares the graphics chip.

    import studio
    studio.photo("a.png", scene, turn=35, tilt=6)       # scene: [(corners in mm, triangles, "#50565e", "plastic"), ...]

turn: 0 looks at its face, 90 at its left side. tilt: how far from above. zoom, look_at (mm): nearer, at this point. floor=False: it hangs in the air.
BLENDER may also name the program, if it is somewhere else.
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

STUFF = {"plastic": (.42, 0), "gloss": (.10, 0), "rubber": (.72, 0), "metal": (.26, 1)}         # how rough, metal or not
MAC = "/Applications/Blender.app/Contents/MacOS/Blender"


def blender():
    want = os.environ.get("BLENDER", "no")
    if want == "no":
        return None
    found = shutil.which("blender" if want == "yes" else want) or (MAC if Path(MAC).exists() else None)
    if not found:
        raise SystemExit("BLENDER is set, but there is no Blender here")
    return found


def photo(path, scene, size=(1600, 1200), turn=35, tilt=16, zoom=1.0, look_at=None, floor=True, **more):
    """-> path"""
    program = blender()
    if not program:
        import photo as plain
        return plain.photo(path, scene, size=size, turn=turn, tilt=tilt, zoom=zoom, look_at=look_at, floor=floor, **more)
    import numpy as np
    heaps = {}
    for V, T, color, stuff, *_ in scene:
        heaps.setdefault((color, stuff), []).append((np.asarray(V, float), np.asarray(T, int)))
    a, b = math.radians(turn), math.radians(tilt)
    away = np.array([math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)])
    right = np.array([-math.sin(a), math.cos(a), 0])
    up = np.cross(away, right)
    K = np.concatenate([V for L in heaps.values() for V, _ in L])
    mid = (K.min(0) + K.max(0)) / 2 if look_at is None else np.asarray(look_at, float)
    f, wide = 1 / math.tan(math.radians(13)), size[0] / size[1]                                  # a long lens: legs near and far look alike
    reach = lambda q: max((np.abs(q[:, 1]) * f * 1.26 + q[:, 2]).max(), (np.abs(q[:, 0]) * f * 1.26 / wide + q[:, 2]).max()) / zoom
    q = (K - mid) @ np.stack([right, up, away], 1)
    far = reach(q)
    for _ in range(4 if look_at is None else 0):                                                # the middle of what one sees, not of the box
        s = q[:, :2] / (far - q[:, 2])[:, None]
        mid = mid + (s.min(0) + s.max(0)) / 2 @ np.stack([right, up]) * far
        q = (K - mid) @ np.stack([right, up, away], 1)
        far = reach(q)
    span = float(np.linalg.norm(K.max(0) - K.min(0)))
    with tempfile.TemporaryDirectory() as tmp:
        tmp, out, about = Path(tmp), {}, []
        for k, (key, L) in enumerate(heaps.items()):
            n = np.cumsum([0] + [len(V) for V, _ in L])
            out[f"V{k}"], out[f"T{k}"] = (np.concatenate([V for V, _ in L]) / 1000).astype("f4"), np.concatenate([T + i for (_, T), i in zip(L, n)]).astype("i4")
            about.append(key)
        np.savez(tmp / "scene.npz", **out)
        (tmp / "scene.json").write_text(json.dumps(dict(about=about, size=size, mid=(mid / 1000).tolist(), away=away.tolist(), right=right.tolist(), far=far / 1000, span=span / 1000, ground=K[:, 2].min() / 1000 if floor else None)))
        done = subprocess.run([program, "-b", "--factory-startup", "--python-exit-code", "1", "--python", __file__, "--", str(tmp)], capture_output=True, text=True)
        if not (tmp / "out.png").exists():
            raise RuntimeError("Blender stopped: " + (done.stderr or done.stdout)[-600:])
        from PIL import Image
        P = np.asarray(Image.open(tmp / "out.png").convert("RGBA")).astype(float) / 255
        from PIL import ImageFilter
        thing = np.asarray(Image.fromarray(((P[..., 3] > .995) * 255).astype("u1")).filter(ImageFilter.MaxFilter(3))) > 0
        P[..., 3] = np.where(thing, P[..., 3], P[..., 3] * .62)                                 # the shadow on the floor, softer than it is
        H, W = P.shape[:2]
        y, x = np.mgrid[0:H, 0:W]
        light, dark = np.array([.945, .955, .965]), np.array([.80, .825, .85])                  # the wall is brighter than the floor
        t = np.clip((y / H - .30) / .55, 0, 1)
        back = light + (dark - light) * (t * t * (3 - 2 * t))[..., None] if floor else np.full((H, W, 3), light * .985)
        Image.fromarray(((P[..., :3] * P[..., 3:] + back * (1 - P[..., 3:])) * 255 + .5).astype("u1")).save(path)
    return Path(path)


def paint(tmp):
    """Runs inside Blender."""
    import bpy
    import mathutils
    import numpy as np
    Z, J = np.load(tmp / "scene.npz"), json.loads((tmp / "scene.json").read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = bpy.context.scene
    linear = lambda h: [((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)] + [1]
    for k, (color, stuff) in enumerate(J["about"]):
        m = bpy.data.materials.new(f"m{k}")
        m.use_nodes = True
        N = m.node_tree
        p = N.nodes["Principled BSDF"]
        rough, metal = STUFF[stuff]
        p.inputs["Base Color"].default_value, p.inputs["Roughness"].default_value, p.inputs["Metallic"].default_value = linear(color), rough, metal
        soft = N.nodes.new("ShaderNodeBevel")                                                   # no real edge is sharp: it catches the light
        soft.samples, soft.inputs["Radius"].default_value = 4, .0004
        N.links.new(soft.outputs["Normal"], p.inputs["Normal"])
        me = bpy.data.meshes.new(f"o{k}")
        me.from_pydata(Z[f"V{k}"].tolist(), [], Z[f"T{k}"].tolist())
        me.materials.append(m)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(30))
        S.collection.objects.link(bpy.data.objects.new(f"o{k}", me))
    mid, away, right = (mathutils.Vector(J[q]) for q in ("mid", "away", "right"))
    up, r = away.cross(right), J["span"]
    if J["ground"] is not None:
        bpy.ops.mesh.primitive_plane_add(size=40 * r, location=(mid[0], mid[1], J["ground"]))
        bpy.context.object.is_shadow_catcher = True
    S.world = bpy.data.worlds.new("sky")
    S.world.use_nodes = True
    sky = S.world.node_tree.nodes["Background"].inputs
    sky[0].default_value, sky[1].default_value = (.86, .92, 1, 1), .55

    def hang(name, data, at):
        o = bpy.data.objects.new(name, data)
        S.collection.objects.link(o)
        o.location, o.rotation_euler = mid + at, (-at).to_track_quat("-Z", "Y").to_euler()
        return o
    lens = bpy.data.cameras.new("camera")
    lens.sensor_fit, lens.angle, lens.clip_start, lens.clip_end = "VERTICAL", math.radians(26), .001, 100
    S.camera = hang("camera", lens, away * J["far"])
    flat = mathutils.Vector((away[0], away[1], 0)).normalized()                                 # the lamps stand around the camera, so every side looks good
    top = mathutils.Vector((0, 0, 1))
    if away[2] < -.2:
        top = up
    for x, y, z, size, power, color in ((-1.3, 1.5, 1.0, 1.1, 46, (1, .97, .93)), (1.5, .5, .9, 1.6, 14, (.94, .97, 1)), (.9, 1.25, -1.7, .7, 62, (.93, .97, 1)), (-1.5, .9, -1.5, .6, 34, (1, 1, 1)), (0, 2.2, -.1, 1.2, 16, (1, 1, 1))):
        q = bpy.data.lights.new("lamp", "AREA")
        q.shape, q.size, q.size_y, q.energy, q.color = "RECTANGLE", size * r, size * r * .6, power * r * r, color
        hang("lamp", q, (right * x + top * y + flat * z) * r)
    S.render.engine = "CYCLES"
    C = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            C.compute_device_type = kind
            C.get_devices()
        except TypeError:
            continue
        if any(q.type == kind for q in C.devices):
            for q in C.devices:
                q.use = q.type == kind
            S.cycles.device = "GPU"
            break
    S.cycles.samples, S.cycles.use_denoising, S.cycles.max_bounces = 160, True, 6
    S.render.threads_mode, S.render.threads = "FIXED", 4
    S.render.film_transparent = True
    S.view_settings.view_transform, S.view_settings.look = "AgX", "AgX - Medium High Contrast"
    S.view_settings.exposure = -.3
    S.render.resolution_x, S.render.resolution_y = J["size"]
    S.render.image_settings.file_format, S.render.image_settings.color_mode = "PNG", "RGBA"
    S.render.filepath = str(tmp / "out.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__" and "--" in sys.argv:
    paint(Path(sys.argv[sys.argv.index("--") + 1]))
