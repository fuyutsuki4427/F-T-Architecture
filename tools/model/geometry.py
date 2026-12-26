import bpy
import bmesh
from math import pi, sin, cos
from mathutils import Vector as V, Matrix as M

materials = {}
names = {
    "stay": "31383E",
    "piston": "C8D5E2",
    "edge": "46474B",
    "bead": "17181A",
    "rim": "DAE0DF",
    "gun": "4D5860",
    "black": "090F15",
    "cast": "24292C",
    "enamel": "00584D",
    "mesh": "353D42",
    "seal": "10161C",
    "lens": "84AEC6",
    "trim": "BCC7C9",
    "leather": "313337",
    "fabric": "54585B",
    "reflect": "FB4E28",
    "ruby": "92111A",
    "screen": "103643",
    "mist": "F1F5EF",
    "graphite": "2D343A",
    "paint": "007C71",
    "light": "30BFA4",
    "dark": "164D52",
    "stripe": "D6FD51",
    "white": "E9F0F1",
    "tyre": "202126",
    "lug": "303136",
    "rub": "141820",
    "iron": "393F46",
    "steel": "717C85",
    "silver": "C1CDD3",
    "chrome": "E3EFF7",
    "navy": "202B33",
    "amber": "FF9529",
    "signal": "E53826",
    "led": "E1FAFF",
    "glass": "5C91A3",
    "hose": "273342",
    "blue": "258CCA",
    "copper": "C47739",
    "red": "CE4133",
    "gold": "FFBA49",
}
for k, h in names.items():
    m = bpy.data.materials.new(k)
    values = [int(h[i : i + 2], 16) / 255 for i in [0, 2, 4]]
    rgba = [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in values] + [
        0.31 if k == "glass" else 1
    ]
    m.diffuse_color = rgba
    m.metallic = (
        0.7
        if k in ("chrome", "silver", "steel", "copper", "gun", "trim", "piston")
        else 0.32
        if k in ("paint", "iron", "navy", "dark", "enamel", "rim", "cast")
        else 0.05
    )
    m.roughness = (
        0.2
        if k in ("glass", "paint", "chrome", "light")
        else 0.77
        if k in ("tyre", "lug", "rub", "hose", "edge", "bead", "fabric")
        else 0.4
    )
    if not m.use_nodes:
        m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    for key, val in [
        ("Base Color", rgba),
        ("Metallic", m.metallic),
        ("Roughness", m.roughness),
        ("Alpha", rgba[3]),
    ]:
        bs.inputs[key].default_value = val
    materials[k] = m

# Build batches by functional assembly and finish. Blender Z is vertical, nose toward -X.
pieces = {}
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))


def mesh(c, k, v, f, b=0, smooth=False):
    key = (str(c), k)
    vs, fs, sm = pieces.setdefault(key, ([], [], []))
    if b:
        bm = bmesh.new()
        vert = [bm.verts.new(p) for p in v]
        for face in f:
            bm.faces.new([vert[i] for i in face])
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=2, affect="EDGES", clamp_overlap=True)
        bm.verts.index_update()
        v = [p.co.copy() for p in bm.verts]
        f = [tuple(p.index for p in face.verts) for face in bm.faces]
        bm.free()
    n = len(vs)
    vs.extend(v)
    fs.extend([tuple(n + i for i in face) for face in f])
    sm.extend([smooth and len(face) == 4 for face in f])


def bridge(n, count, closed=False):
    return [
        (k * n + j, k * n + (j + 1) % n, ((k + 1) % count) * n + (j + 1) % n, ((k + 1) % count) * n + j)
        for k in range(count if closed else count - 1)
        for j in range(n)
    ]


def layers(c, k, rings, b=0, smooth=False):
    n = len(rings[0])
    mesh(
        c,
        k,
        [p for r in rings for p in r],
        bridge(n, len(rings)) + [tuple(reversed(range(n))), tuple(range((len(rings) - 1) * n, len(rings) * n))],
        b,
        smooth,
    )


def box(c, k, pos, size, b=0.0, rot=None):
    a, d, h = [v / 2 for v in size]
    rot = rot if rot is not None else M.Identity(3)
    layers(
        c,
        k,
        [[V(pos) + rot @ V((x, y, z)) for x, y in [(-a, -d), (a, -d), (a, d), (-a, d)]] for z in (-h, h)],
        b,
    )


def rod(c, k, p, q, r, n=12, r2=None):
    p, q = V(p), V(q)
    u = (q - p).normalized()
    a = u.orthogonal().normalized()
    d = u.cross(a)
    pts = [
        o + (cos(i * 2 * pi / n) * a + sin(i * 2 * pi / n) * d) * s
        for o, s in [(p, r), (q, r if r2 is None else r2)]
        for i in range(n)
    ]
    mesh(c, k, pts, bridge(n, 2) + [tuple(reversed(range(n))), tuple(range(n, n * 2))], smooth=n > 8)


def line(c, k, pts, r, n=10):
    for p, q in zip(pts, pts[1:]):
        t = (V(q) - V(p)).normalized() * (r * 0.28)
        rod(c, k, V(p) - t, V(q) + t, r, n)


def beam(c, k, p, q, w, h=None, b=0):
    a, d = V(p), V(q)
    box(c, k, (a + d) * 0.5, (w, h or w, (d - a).length), b, (d - a).to_track_quat("Z", "Y").to_matrix())


def ring(c, k, center, profile, n=48):
    pts = [
        V(center) + V((r * cos(i * 2 * pi / n), y, r * sin(i * 2 * pi / n)))
        for y, r in profile
        for i in range(n)
    ]
    mesh(c, k, pts, bridge(n, len(profile), True), smooth=True)


def panel(c, k, points, t, b=0):
    layers(c, k, [points, [V(p) + V(t) for p in points]], b)


def disc(c, k, p, axis, r, w, n=32):
    rod(c, k, V(p) - axis * (w / 2), V(p) + axis * (w / 2), r, n)


def shell(c, k, rings, closed=False):
    """Loft ring-shaped sections including an inner wall, or wrap a closed path."""
    mesh(c, k, [p for r in rings for p in r], bridge(len(rings[0]), len(rings), closed), smooth=True)


def rounded(x, y, r, n=5):
    for i, (a, b) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for j in range(n + 1):
            u = (i + j / n) * pi / 2
            yield a * (x - r) + cos(u) * r, b * (y - r) + sin(u) * r


def cushion(c, k, center, size, r, b, rot=None):
    """Rounded outline, rolled top and bottom edges."""
    x, y, z = V(size) * 0.5
    rot = rot or M.Identity(3)
    profile = [(-z, b), (-z + 0.28 * b, 0.25 * b), (-z + b, 0), (z - b, 0), (z - 0.28 * b, 0.25 * b), (z, b)]
    layers(
        c,
        k,
        [[V(center) + rot @ V((a, d, h)) for a, d in rounded(x - dw, y - dw, r - dw, 4)] for h, dw in profile],
        smooth=True,
    )


def bend(pts, fillet=0.045, n=4):
    pts = list(map(V, pts))
    result = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, p, b = pts[i - 1 : i + 2]
        r = min(fillet, (a - p).length * 0.45, (b - p).length * 0.45)
        l = p + (a - p).normalized() * r
        h = p + (b - p).normalized() * r
        result.extend(l * (1 - t) ** 2 + p * 2 * t * (1 - t) + h * t * t for t in [j / n for j in range(n + 1)])
    result.append(pts[-1])
    return result


def tube(c, k, pts, r, f=0.04, n=9):
    path = bend(pts, f) if f else list(map(V, pts))
    rings = []
    prev = (path[1] - path[0]).normalized()
    a = prev.orthogonal().normalized()
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = prev.rotation_difference(t) @ a
        prev = t
        d = t.cross(a)
        rings.append([p + r * (a * cos(j * 2 * pi / n) + d * sin(j * 2 * pi / n)) for j in range(n)])
    layers(c, k, rings, smooth=True)


def collar(c, k, p, axis, inner, outer, w, n=24):
    u = axis.normalized()
    a = u.orthogonal().normalized()
    d = u.cross(a)
    shell(
        c,
        k,
        [
            [V(p) + u * z + r * (a * cos(i * 2 * pi / n) + d * sin(i * 2 * pi / n)) for i in range(n)]
            for z, r in [(-w / 2, inner), (-w / 2, outer), (w / 2, outer), (w / 2, inner)]
        ],
        True,
    )


def bolt(c, p, axis, r=0.015, k="silver"):
    p = V(p)
    disc(c, "gun", p, axis, r * 1.35, r * 0.4, 10)
    disc(c, k, p + axis * r * 0.56, axis, r, r * 0.89, 6)


# Use Blender's built-in vector font. Convert to local mesh before export; no runtime font.
def lettering(c, k, text, size, transform, depth=0.001):
    cu = bpy.data.curves.new("stamp", "FONT")
    cu.body = text
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.size = size
    cu.resolution_u = 3
    cu.space_character = 1.1
    cu.extrude = depth * 0.5
    obj = bpy.data.objects.new("stamp", cu)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    me = obj.to_mesh()
    mesh(c, k, [transform(*v.co) for v in me.vertices], [tuple(f.vertices) for f in me.polygons])
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(cu)
