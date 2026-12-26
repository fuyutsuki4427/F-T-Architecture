"""Build the original modular field tractor. Run from the repository in Blender background mode."""

import bpy
import bmesh
import sys
from pathlib import Path
from math import pi, sin, cos
from mathutils import Vector as V

out = Path(__file__).resolve().parent.parent
(out / "work").mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.render.fps = 30
sys.dont_write_bytecode = True
sys.path.insert(0, str(out / "tools"))
from model.geometry import materials, pieces
from model import wheels, driveline, engine, bonnet, cab, hitch  # noqa: F401

# Name the assemblies for picking and use separately editable meshes by finish.
groups = {}
for (c, k), (v, f, smooth) in sorted(pieces.items()):
    if c not in groups:
        obj = bpy.data.objects.new("TA_" + c, None)
        obj["assembly"] = c
        if c in ("471", "478"):
            # Extras are not axis converted by glTF. Store pivot points in viewer coordinates.
            obj["hinge"] = list(bonnet.hinge)
            obj["openDegrees"] = bonnet.open_degrees
        if c == "471":
            obj["strutBase"] = list(bonnet.strut_base)
            obj["strutTip"] = list(bonnet.strut_tip)
        scene.collection.objects.link(obj)
        obj.empty_display_size = 0.035
        groups[c] = obj
    me = bpy.data.meshes.new(c + "_" + k)
    me.from_pydata(v, [], f)
    if me.validate():
        raise ValueError("Invalid faces or vertices in " + me.name)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    for face, s in zip(me.polygons, smooth):
        face.use_smooth = s
    me.set_sharp_from_angle(angle=pi * 0.26)
    ob = bpy.data.objects.new(c + "_" + k, me)
    scene.collection.objects.link(ob)
    ob.parent = groups[c]
    ob.data.materials.append(materials[k])
# Short-range corner occlusion stored in glTF vertex colors; independent of viewer lighting.
from mathutils.bvhtree import BVHTree

vs, fs = [], []
for obj in scene.objects:
    if obj.type != "MESH" or obj.name.endswith("glass"):
        continue
    base = len(vs)
    vs.extend(v.co.copy() for v in obj.data.vertices)
    fs.extend(tuple(base + i for i in f.vertices) for f in obj.data.polygons)
tree = BVHTree.FromPolygons(vs, fs)
directions = [
    V(
        (
            cos(i * 2.39996) * (1 - (i / 18 - 0.975) ** 2) ** 0.5,
            sin(i * 2.39996) * (1 - (i / 18 - 0.975) ** 2) ** 0.5,
            i / 18 - 0.975,
        )
    )
    for i in range(36)
]
for obj in [] if "--draft" in sys.argv else scene.objects:
    if obj.type != "MESH" or obj.name.endswith(("glass", "led")):
        continue
    me = obj.data
    colors = me.color_attributes.new(name="Cavity", type="FLOAT_COLOR", domain="POINT")
    me.color_attributes.active_color = colors
    for pt in me.vertices:
        n = pt.normal
        start = pt.co + n * 0.006
        shadow = total = 0
        for d in directions:
            power = n.dot(d)
            if power <= 0.04:
                continue
            total += power
            hit = tree.ray_cast(start, d, 0.215)[3]
            if hit is not None:
                shadow += power * (1 - hit / 0.215)
        ao = max(0.32, 1 - shadow / (0.001 + total) * 0.83)
        colors.data[pt.index].color = (ao, ao, ao, 1)

assert len(groups) == 40, len(groups)
print("Assembly count:", len(groups), "Surface batches:", len(pieces))
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        space = area.spaces.active
        space.region_3d.view_distance = 7.7
        space.region_3d.view_location = (0, 0, 1.43)
        space.region_3d.view_rotation = V((4, 7, -2.9)).to_track_quat("-Z", "Y")
        space.shading.color_type = "MATERIAL"
        space.shading.show_cavity = True
        space.overlay.show_overlays = False
bpy.context.preferences.filepaths.save_version = 0

bpy.ops.export_scene.gltf(
    filepath=str(out / ("work/preview.glb" if "--draft" in sys.argv else "assets/tractor.glb")),
    export_format="GLB",
    export_extras=True,
    export_vertex_color="ACTIVE",
    export_texcoords=False,
    export_animations=False,
    export_cameras=False,
    export_lights=False,
)

if "--draft" not in sys.argv or "--preview" in sys.argv:
    from model.studio import rig, hinge_rig

    rig(scene, materials)
    hinge_rig(scene, groups)
    bpy.ops.wm.save_as_mainfile(
        filepath=str(out / ("work/TA-preview.blend" if "--preview" in sys.argv else "work/TA-40.blend")),
        compress=True,
    )
