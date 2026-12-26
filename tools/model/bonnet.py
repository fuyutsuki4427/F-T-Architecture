"""Hinged cowl and headlamps. Frame-mounted counterweights stay on the tractor."""

from .geometry import M, V, Y, Z, beam, bolt, box, collar, disc, layers, lettering, panel, rod, tube

# x, width, shoulder elevation, nose sill. The return skin leaves the underside open.
stations = [
    (-2.192, 0.402, 1.798, 1.18),
    (-2.147, 0.442, 1.827, 1.148),
    (-2.076, 0.478, 1.852, 1.114),
    (-1.97, 0.5, 1.881, 1.098),
    (-1.76, 0.513, 1.922, 1.092),
    (-1.51, 0.516, 1.962, 1.091),
    (-1.206, 0.511, 1.999, 1.084),
    (-0.918, 0.502, 2.025, 1.08),
    (-0.655, 0.484, 2.04, 1.078),
    (-0.506, 0.465, 2.043, 1.079),
    (-0.401, 0.45, 2.041, 1.103),
    (-0.337, 0.437, 2.028, 1.178),
]


def section(x, w, t, b):
    def half(s, offset):
        return [
            (x, s * (y - offset), h - offset)
            for y, h in [
                (w - 0.075, b + 0.022),
                (w - 0.019, b + 0.033),
                (w - 0.01, b + 0.094),
                (w - 0.006, t - 0.345),
                (w, t - 0.195),
                (w + 0.003, t - 0.164),
                (w, t - 0.138),
                (w - 0.042, t - 0.082),
                (w - 0.097, t - 0.041),
                (w - 0.145, t - 0.031),
                (w - 0.203, t - 0.026),
                (w - 0.26, t - 0.009),
                (0.083, t),
            ]
        ]

    return half(-1, 0) + half(1, 0)[::-1] + half(1, 0.018) + half(-1, 0.018)[::-1]


layers(471, "paint", [section(*row) for row in stations], smooth=True)


def dim(x):
    for l, h in zip(stations, stations[1:]):
        if x <= h[0]:
            return [a + (b - a) * (x - l[0]) / (h[0] - l[0]) for a, b in zip(l[1:], h[1:])]
    return stations[-1][1:]


def face(y, z, d=0):
    return V((-2.291 + 0.57 * y * y + 0.105 * (1.757 - z) + d, y, z))


def fascia(c, k, shape, d, t, b=0):
    panel(c, k, [face(y, z, d) for y, z in shape], (t, 0, 0), b)


def front_strip(c, k, chs, d, w, h):
    layers(
        c,
        k,
        [[face(y, z + dz, d + dd) for dz, dd in [(0, 0), (w, 0), (w, h), (0, h)]] for y, z in chs],
        smooth=True,
    )


# Curved radiator grille, recessed fins and central spine
def grille(k, offset, depth, outline):
    layers(
        471,
        k,
        [
            [
                face(w * y, z, dx + offset)
                for dx, w in [(0, width), (depth, width)]
                for y in ([i / 10 for i in range(-10, 11)] if dx == 0 else [i / 10 for i in range(10, -11, -1)])
            ]
            for z, width in outline
        ],
        smooth=True,
    )


grille(
    "enamel",
    0.01,
    0.15,
    [
        (1.095, 0.274),
        (1.112, 0.341),
        (1.191, 0.393),
        (1.54, 0.443),
        (1.741, 0.431),
        (1.79, 0.399),
        (1.823, 0.324),
        (1.836, 0.16),
    ],
)
grille(
    "seal",
    -0.006,
    0.028,
    [(1.119, 0.254), (1.156, 0.309), (1.311, 0.342), (1.596, 0.397), (1.709, 0.405), (1.757, 0.378)],
)
grille("black", -0.011, 0.017, [(1.151, 0.251), (1.195, 0.295), (1.512, 0.354), (1.599, 0.35)])
for i in range(19):
    z = 1.165 + 0.021 * i
    w = min(0.25 + 1.16 * (z - 1.15), 0.281 + 0.187 * (z - 1.15))
    front_strip(471, "mesh", [(j * w / 9, z) for j in range(-9, 10)], -0.019, 0.006, 0.008)
for i in range(-11, 12):
    y = i * 0.029
    z = max(1.152, 1.15 + (abs(y) - 0.278) * 5.35)
    beam(471, "cast", face(y, z, -0.019), face(y, 1.54, -0.019), 0.008, 0.007)
for s in (-1, 1):
    for i in range(3):
        z = 1.181 + i * 0.113
        w = 0.281 + (z - 1.15) * 0.187
        front_strip(
            471,
            "gun",
            [(s * j * (w - 0.011) / 8, z + 0.016 * (j / 8) ** 2) for j in range(9)],
            -0.025,
            0.012,
            0.009,
        )

    # Bezel, stepped reflectors, upper light guide and lower fog lamp
    def shield(k, shape, d, t):
        fascia(478, k, [(s * y, z) for y, z in shape], d, t)

    shield(
        "graphite",
        [(0.024, 1.719), (0.385, 1.731), (0.432, 1.698), (0.36, 1.547), (0.179, 1.507), (0.081, 1.55)],
        -0.036,
        0.136,
    )
    shield(
        "black",
        [(0.047, 1.683), (0.387, 1.721), (0.405, 1.691), (0.349, 1.572), (0.18, 1.534), (0.093, 1.563)],
        -0.059,
        0.042,
    )
    for y, z, r in [(0.175, 1.601, 0.054), (0.305, 1.622, 0.056), (0.359, 1.372, 0.047)]:
        axis = V((-1, s * y * 0.97, 0.08)).normalized()
        p = face(y * s, z, -0.049 if z > 1.5 else -0.027)
        for a, rr, length, k in [
            (-0.017, 1.16, 0.074, "rub"),
            (0.019, 1, 0.022, "chrome"),
            (0.031, 0.83, 0.012, "gun"),
            (0.038, 0.687, 0.014, "lens"),
            (0.046, 0.431, 0.011, "led"),
        ]:
            disc(478, k, p + axis * a, axis, r * rr, length, 24)
        collar(478, "mist", p + axis * 0.04, axis, r * 0.72, r * 0.808, 0.005)
    guide = [
        (0.063, 1.678),
        (0.131, 1.683),
        (0.208, 1.692),
        (0.31, 1.702),
        (0.386, 1.712),
        (0.405, 1.698),
        (0.413, 1.658),
    ]
    front_strip(478, "seal", [(s * y, z - 0.007) for y, z in guide], -0.096, 0.035, 0.109)
    front_strip(478, "led", [(s * y, z) for y, z in guide], -0.106, 0.016, 0.019)
    tube(
        471,
        "gun",
        [face(s * y, z, -0.033) for y, z in [(0.193, 1.128), (0.29, 1.141), (0.322, 1.212), (0.379, 1.503)]],
        0.013,
        0.026,
    )
# Brow rests on the raised centre of the bonnet, tapered to the two front corners.
layers(
    471,
    "paint",
    [
        [
            face(0.432 * a, z - 0.032 * abs(a) ** 2, dx + 0.014 * abs(a) ** 4)
            for z, dx in [
                (1.749, -0.073),
                (1.759, -0.085),
                (1.779, -0.084),
                (1.811, -0.049),
                (1.833, 0.012),
                (1.855, 0.134),
                (1.867, 0.244),
                (1.826, 0.264),
                (1.753, 0.174),
            ]
        ]
        for a in [j / 16 for j in range(-16, 17)]
    ],
    smooth=True,
)
front_strip(
    471, "seal", [(i * 0.026, 1.729 - 0.008 * (i / 16) ** 2) for i in range(-16, 17)], -0.075, 0.029, 0.13
)
fascia(471, "gun", [(-0.094, 1.697), (0.094, 1.697), (0.073, 1.57), (0, 1.514), (-0.073, 1.57)], -0.121, 0.118)
fascia(
    471, "black", [(-0.076, 1.682), (0.076, 1.682), (0.059, 1.58), (0, 1.537), (-0.059, 1.58)], -0.129, 0.021
)
fascia(471, "chrome", [(-0.058, 1.659), (0.058, 1.659), (0.044, 1.635), (-0.045, 1.635)], -0.135, 0.013)
fascia(471, "stripe", [(-0.016, 1.627), (0.016, 1.627), (0, 1.562)], -0.136, 0.011)
for s in [-1, 1]:
    # Louvered side intakes and a rising belt line which follows the actual shell.
    def skin(x, z, d):
        return V((x, (dim(x)[0] + d) * s, z))

    def band(k, rows, d, t):
        layers(
            471,
            k,
            [[skin(x, z + a, h + d) for a, h in [(0, 0), (w, 0), (w, t), (0, t)]] for x, z, w in rows],
            smooth=True,
        )

    band(
        "seal",
        [
            (-2.134, 1.49, 0.15),
            (-2.064, 1.318, 0.346),
            (-1.96, 1.272, 0.425),
            (-1.76, 1.294, 0.451),
            (-1.568, 1.441, 0.326),
            (-1.386, 1.667, 0.103),
            (-1.329, 1.752, 0.027),
        ],
        -0.015,
        0.032,
    )
    for i in range(14):
        x = -2.054 + i * 0.041
        h = dim(x)[1] - 0.216
        z = 1.33 + max(0, x + 1.851) ** 2 * 2.32
        if h - z > 0.039:
            beam(471, "mesh", skin(x, z, 0.019), skin(x + 0.058, h, 0.019), 0.012, 0.014)
    for i in range(7):
        x = -1.216 + i * 0.071
        band(
            "cast",
            [
                (x, 1.357, 0.031),
                (x + 0.054, 1.356, 0.156),
                (x + 0.118, 1.493, 0.137),
                (x + 0.105 + 0.049, 1.61, 0.052),
            ],
            0,
            0.016,
        )
        tube(
            471,
            "mesh",
            [skin(x + 0.022, 1.361, 0.021), skin(x + 0.073, 1.423, 0.021), skin(x + 0.146, 1.652, 0.021)],
            0.009,
            0.045,
            6,
        )
    band("enamel", [(x, t - 0.214, 0.075) for x, w, t, b in stations[1:]], -0.002, 0.012)
    band("stripe", [(x, t - 0.167, 0.021) for x, w, t, b in stations[1:]], 0.009, 0.007)
    band("mist", [(x, t - 0.186, 0.006) for x, w, t, b in stations[1:]], 0.011, 0.005)
    band(
        "seal",
        [
            (-1.341, 1.681, 0.036),
            (-1.27, 1.68, 0.103),
            (-1.038, 1.709, 0.104),
            (-0.822, 1.731, 0.103),
            (-0.649, 1.753, 0.09),
            (-0.596, 1.806, 0.041),
        ],
        0.003,
        0.016,
    )
    lettering(
        471,
        "mist",
        "T A    /    165",
        0.096,
        lambda x, y, z: skin(-0.966 - s * x, 1.764 + y - 0.106 * s * x, 0.022 + z),
        0.0025,
    )
    tube(
        471, "seal", [skin(-0.483, 1.225, 0.004), skin(-0.456, 1.61, 0.007), skin(-0.428, 1.873, 0.007)], 0.009
    )
    band("graphite", [(x, b + 0.021, 0.093) for x, w, t, b in stations[1:]], -0.018, 0.027)
    for x in [-1.918, -0.61]:
        box(471, "seal", skin(x, 1.244, 0.011), (0.074, 0.032, 0.116), 0.012)
        box(471, "steel", skin(x, 1.248, 0.032), (0.039, 0.012, 0.063), 0.005)
    for j in range(15):
        x = -1.435 + 0.041 * j
        z = dim(x)[1] - 0.022
        box(471, "seal", (x, 0.28 * s, z), (0.028, 0.118, 0.017), 0.005, M.Rotation(-0.094, 3, "Y"))
    disc(471, "iron", (-0.38, s * 0.352, 1.951), Y, 0.036, 0.086, 16)
# Front support & suitcase weights, relieved shoulders for the lifting handhold.
box(312, "cast", (-2.187, 0, 0.945), (0.311, 0.998, 0.248), 0.036)
for i in range(-6, 7):
    y = i * 0.077
    pts = [
        (-2.239, 0.728),
        (-2.517, 0.728),
        (-2.579, 0.805),
        (-2.579, 0.995),
        (-2.501, 1.073),
        (-2.412, 1.073),
        (-2.392, 1.01),
        (-2.269, 1.008),
        (-2.25, 1.051),
        (-2.206, 1.04),
    ]
    panel(312, "graphite", [(x, y - 0.035, z) for x, z in pts], (0, 0.07, 0), 0.008)
    box(312, "cast", (-2.573, y, 0.882), (0.024, 0.028, 0.178), 0.005)
    if abs(i) == 6:
        s = i // 6
        disc(312, "cast", (-2.451, s * 0.506, 0.899), Y, 0.057, 0.02, 20)
        bolt(312, (-2.451, s * 0.523, 0.899), Y * s, 0.034)
        box(312, "amber", (-2.492, s * 0.509, 1.015), (0.092, 0.011, 0.033), 0.004)
for z in [0.799, 0.976]:
    box(312, "iron", (-2.622, 0, z), (0.163, 0.205, 0.048), 0.016)
    disc(312, "iron", (-2.701, 0, z), Z, 0.093, 0.048)
disc(312, "silver", (-2.709, 0, 0.888), Z, 0.034, 0.258)
disc(312, "gun", (-2.709, 0, 1.019), Z, 0.052, 0.021, 16)
collar(312, "chrome", (-2.709, 0, 1.06), Y, 0.033, 0.042, 0.013)

# Inner pressure liner, cross ribs and gas spring pivots. Gas spring halves have
# unique finishes so the viewer can articulate both sides without per-vertex edits.
for x in [-1.949, -1.529, -1.113, -0.67]:
    w, t, b = dim(x)
    tube(
        471,
        "graphite",
        [
            (x, -w + 0.048, b + 0.174),
            (x, -w + 0.048, t - 0.155),
            (x, -w + 0.128, t - 0.075),
            (x, 0, t - 0.038),
            (x, w - 0.128, t - 0.075),
            (x, w - 0.048, t - 0.155),
            (x, w - 0.048, b + 0.174),
        ],
        0.018,
        0.071,
        8,
    )
for s in [-1, 1]:
    tube(471, "graphite", [(x, (w - 0.046) * s, b + 0.094) for x, w, t, b in stations[1:]], 0.018, 0, 8)
    tube(471, "rub", [(x, s * (w - 0.037), t - 0.185) for x, w, t, b in stations[1:]], 0.012, 0, 8)
    beam(312, "cast", (-0.448, 0.344 * s, 1.062), (-0.38, 0.352 * s, 1.951), 0.064, 0.079, 0.009)
    bolt(312, (-0.38, 0.397 * s, 1.951), Y * s, 0.022)
    a = V((-0.545, s * 0.4, 1.181))
    b = V((-1.59, s * 0.4, 1.698))
    beam(312, "gun", a, (-0.608, s * 0.334, 1.034), 0.047, 0.057, 0.006)
    disc(471, "gun", b + Y * 0.05 * s, Y, 0.036, 0.105, 16)
    rod(471, "stay", a, a.lerp(b, 0.864), 0.024, 12)
    disc(471, "stay", a, Y, 0.036, 0.055, 16)
    rod(471, "piston", b, a.lerp(b, 0.158), 0.013, 12)
    disc(471, "piston", b, Y, 0.03, 0.047, 16)
hinge = (-0.38, 1.951, 0.0)
strut_base = (-0.545, 1.181, 0.0)
strut_tip = (-1.59, 1.698, 0.0)

open_degrees = 68.0
