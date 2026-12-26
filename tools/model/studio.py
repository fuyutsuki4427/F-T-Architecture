"""Offline Blender look development, deliberately excluded from the lightweight GLB."""

import bpy
from math import pi
from mathutils import Vector


def rig(scene, materials):
    # All lengths in metres. Cycles and AgX keep long highlights in the clear coat.
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.max_bounces = 7
    scene.cycles.transparent_max_bounces = 14
    scene.cycles.use_denoising = True
    scene.cycles.adaptive_threshold = 0.025
    scene.render.resolution_x = 2250
    scene.render.resolution_y = 1500
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = "//TA-165.png"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.46
    scene.view_settings.look = "AgX - Medium High Contrast"
    world = bpy.data.worlds.new("Daylight")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.67, 0.78, 1, 1)
    bg.inputs[1].default_value = 0.4
    scene.world = world
    collection = bpy.data.collections.new("Studio / cameras & lighting")
    scene.collection.children.link(collection)

    def aim(o, loc, look):
        collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        o.hide_set(True)

    def panel(name, power, w, h, color, loc, look):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = power
        data.shape = "RECTANGLE"
        data.size = w
        data.size_y = h
        data.color = color
        aim(bpy.data.objects.new(name, data), loc, look)

    panel("01 / Long softbox", 1050, 6.3, 1.7, (1, 0.94, 0.86), (-3.7, -3.8, 6.7), (-0.9, 0, 1))
    panel("02 / White card", 460, 3, 4, (0.79, 0.89, 1), (-5.6, 2, 2.97), (-0.8, 0, 1.26))
    panel("03 / Edge", 1360, 5.8, 1.47, (0.77, 0.89, 1), (2.4, 4.27, 4.21), (0.43, 0, 1.68))
    panel("04 / Rim", 840, 1.36, 4.7, (1, 0.97, 0.91), (4.3, -2.4, 3.41), (0.58, 0, 1.2))
    panel("05 / Overhead", 520, 4, 1.6, (0.95, 0.97, 1), (0.8, 0.42, 6.6), (0, 0, 0))

    def camera(name, loc, target, f):
        data = bpy.data.cameras.new(name)
        data.lens = f
        obj = bpy.data.objects.new(name, data)
        aim(obj, loc, target)
        return obj

    scene.camera = camera("01 / Field", (-7.82, -8.38, 3.816), (-0.088, 0, 1.489), 57)
    camera("02 / Hitch", (7.849, -5.646, 3.727), (0.255, 0, 1.459), 51)
    camera("03 / Couplers", (6.803, -1.664, 1.976), (1.91, 0, 1.207), 57)
    camera("04 / Access", (-4.817, -7.885, 3.745), (-0.306, 0, 1.729), 42)
    camera("05 / Cab", (-0.02, -1.906, 2.485), (0.622, 0, 1.971), 42)
    camera("06 / Radiator", (-5.207, -2.943, 1.889), (-1.73, 0, 1.431), 58)
    camera("07 / Systems", (-4.547, -7.864, 4.161), (-0.1, 0, 1.427), 49)
    mat = bpy.data.materials.new("Slate cyclorama")
    mat.use_nodes = True
    bs = mat.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (0.145, 0.177, 0.219, 1)
    bs.inputs["Roughness"].default_value = 0.63
    me = bpy.data.meshes.new("Seamless")
    # A circular sweep rolls into a tall wall for every camera angle.
    from math import sin, cos

    profile = (
        [(12, -0.002)]
        + [(12 + 4 * sin(i * pi / 48), -0.002 + 4 * (1 - cos(i * pi / 48))) for i in range(1, 25)]
        + [(16, 38)]
    )
    n = 128
    pts = [(r * cos(2 * pi * j / n), r * sin(2 * pi * j / n), z) for r, z in profile for j in range(n)]
    me.from_pydata(
        pts,
        [],
        [tuple(range(n))]
        + [
            (i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n)
            for i in range(len(profile) - 1)
            for j in range(n)
        ],
    )
    for face in me.polygons:
        face.use_smooth = True
    o = bpy.data.objects.new("Seamless", me)
    collection.objects.link(o)
    o.data.materials.append(mat)
    o.hide_set(True)
    for k, m in materials.items():
        nt = m.node_tree
        node = nt.nodes.new
        connect = nt.links.new
        bs = nt.nodes["Principled BSDF"]
        if k in ("paint", "enamel", "rim", "mist", "signal", "amber", "lens"):
            bs.inputs["Coat Weight"].default_value = 0.59
            bs.inputs["Coat Roughness"].default_value = 0.14
        if k in ("amber", "signal", "led", "lens"):
            bs.inputs["Emission Color"].default_value = m.diffuse_color
            bs.inputs["Emission Strength"].default_value = 0.58 if k == "led" else 0.102
        if k == "glass":
            # Thin architectural glass, approximate a tinted single surface without a refractive cavity.
            bs.inputs["Alpha"].default_value = 1
            bs.inputs["Base Color"].default_value = (0.031, 0.075, 0.081, 1)
            bs.inputs["Roughness"].default_value = 0.059
            clear = node("ShaderNodeBsdfTransparent")
            clear.inputs[0].default_value = (0.86, 0.937, 0.944, 1)
            clear.location = (-80, 446)
            mix = node("ShaderNodeMixShader")
            mix.location = (335, 305)
            out = nt.nodes["Material Output"]
            out.location = (635, 305)
            mix.inputs[0].default_value = 0.151
            connect(clear.outputs[0], mix.inputs[1])
            connect(bs.outputs[0], mix.inputs[2])
            connect(mix.outputs[0], out.inputs["Surface"])
        if k in ("tyre", "lug", "edge", "rub", "cast", "iron", "graphite", "fabric", "seal", "paint", "enamel"):
            tc = node("ShaderNodeTexCoord")
            tc.location = (-997, 36)
            noise = node("ShaderNodeTexNoise")
            noise.location = (-767, 49)
            noise.inputs["Scale"].default_value = 315.0
            noise.inputs["Detail"].default_value = 3
            connect(tc.outputs["Object"], noise.inputs[0])
            bump = node("ShaderNodeBump")
            bump.location = (-437, -114)
            bump.inputs["Strength"].default_value = 0.38
            bump.inputs["Distance"].default_value = 0.000032 if k in ("paint", "enamel") else 0.00054
            connect(noise.outputs[0], bump.inputs["Height"])
            connect(bump.outputs["Normal"], bs.inputs["Normal"])
            if k in ("tyre", "lug"):
                # Slightly variegated vulcanized rubber, continuous across tread blocks.
                grain = node("ShaderNodeTexNoise")
                grain.location = (-767, 431)
                grain.inputs["Scale"].default_value = 12
                grain.inputs["Detail"].default_value = 7
                connect(tc.outputs["Object"], grain.inputs[0])
                ramp = node("ShaderNodeValToRGB")
                ramp.location = (-433, 468)
                a, b = ramp.color_ramp.elements
                scale = 1.22 if k == "lug" else 1
                a.color = (0.009 * scale, 0.009 * scale, 0.0095 * scale, 1)
                b.color = (0.027 * scale, 0.027 * scale, 0.029 * scale, 1)
                a.position = 0.24
                b.position = 0.81
                connect(grain.outputs[0], ramp.inputs["Fac"])
                connect(ramp.outputs[0], bs.inputs["Base Color"])


def hinge_rig(scene, groups):
    """Native Blender transforms and constraints only, with no scripts on file open."""
    from math import atan2, radians

    hood = groups["471"]
    lamps = groups["478"]

    def point(key):
        x, height, z = hood[key]
        return Vector((x, -z, height))

    pivot = point("hinge")
    base = point("strutBase")
    tip = point("strutTip")
    for root in [hood, lamps]:
        root.location = pivot
        for child in root.children:
            child.location = -pivot
    hood.empty_display_type = "CIRCLE"
    hood.empty_display_size = 0.125
    hood.lock_location = (True, True, True)
    hood.lock_rotation = (True, False, True)
    hood.lock_scale = (True, True, True)
    limit = hood.constraints.new("LIMIT_ROTATION")
    limit.name = "Bonnet | 0 to 68 degrees"
    limit.use_limit_y = True
    limit.min_y = 0
    limit.max_y = radians(hood["openDegrees"])
    limit.use_transform_limit = True
    follow = lamps.constraints.new("COPY_ROTATION")
    follow.target = hood
    follow.name = "Headlights | follow bonnet"

    def helper(name, position, parent=None):
        obj = bpy.data.objects.new(name, None)
        scene.collection.objects.link(obj)
        obj.empty_display_size = 0.035
        obj.parent = parent
        obj.location = position
        return obj

    mark = helper("Stay upper joint", tip - pivot, hood)
    shaft = helper("Stay axis", base)
    shaft.rotation_euler.y = atan2(tip.x - base.x, tip.z - base.z)
    track = shaft.constraints.new("DAMPED_TRACK")
    track.target = mark
    track.track_axis = "TRACK_Z"
    slider = helper("Piston axis", tip - pivot, hood)
    slider.constraints.new("COPY_ROTATION").target = shaft
    bpy.context.view_layer.update()
    for name, parent in [("471_piston", slider), ("471_stay", shaft)]:
        obj = bpy.data.objects[name]
        obj.parent = parent
        obj.location = (0, 0, 0)
        obj.matrix_parent_inverse = parent.matrix_world.inverted()
    # Check both joints in a fully raised pose before saving the closed pose.
    for angle in [hood["openDegrees"], 31, 0]:
        hood.rotation_euler.y = radians(angle)
        bpy.context.view_layer.update()
        assert (
            bpy.data.objects["471_piston"].matrix_world @ tip - mark.matrix_world.translation
        ).length < 0.00001
        assert (bpy.data.objects["471_stay"].matrix_world @ base - base).length < 0.00001
        for a, b in zip(lamps.matrix_world, hood.matrix_world):
            assert (a - b).length < 0.00001
    bpy.context.view_layer.objects.active = hood
    hood.select_set(True)
    help_text = bpy.data.texts.new("README - TA 165")
    help_text.write("""T-Architecture  /  TA 165
Model units: metres. Illustration only, not CAD fitment geometry.
Choose TA_471 in the Outliner and set Rotation Y from 0 to 68 degrees.
The headlamps and paired gas springs follow using native constraints.
Camera 01 is active. The Studio collection is hidden in the viewport and enabled for F12.
The GLB exported before this studio setup is the version for the offline viewer.
""")
