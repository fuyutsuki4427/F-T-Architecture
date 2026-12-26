"""Six pillar cab. All glazing, seals, trim and exterior lights travel with TA_451."""

from .geometry import (
    M,
    V,
    X,
    Y,
    Z,
    beam,
    bolt,
    box,
    cos,
    cushion,
    disc,
    layers,
    lettering,
    panel,
    pi,
    rod,
    rounded,
    sin,
    tube,
)

C = 451


def deck(C):
    # Suspended floor and rear platform. Raised wheel-house intrusions under the quarter glass.
    cushion(C, "cast", (0.567, 0, 1.297), (1.657, 1.334, 0.133), 0.114, 0.023)
    cushion(C, "iron", (0.579, 0, 1.365), (1.654, 1.35, 0.051), 0.124, 0.012)
    cushion(C, "rub", (0.57, 0, 1.395), (1.581, 1.31, 0.022), 0.086, 0.009)
    for i in range(20):
        box(C, "graphite", (0.243, (i - 9.5) * 0.047, 1.407), (0.813, 0.023, 0.005))
    for s in (-1, 1):
        for x in [-0.117, 1.238]:
            disc(C, "tyre", (x, 0.447 * s, 1.263), Z, 0.087, 0.202)
            for k in range(4):
                disc(C, "gun", (x, 0.447 * s, 1.193 + k * 0.035), Z, 0.097, 0.013, 16)
        panel(
            C,
            "cast",
            [
                (x, 0.54 * s, z)
                for x, z in [
                    (0.244, 1.313),
                    (0.541, 1.707),
                    (0.883, 1.912),
                    (1.21, 2.021),
                    (1.558, 1.989),
                    (1.546, 1.368),
                ]
            ],
            (0, 0.095 * s, 0),
            0.013,
        )
        # Perforated access stair treads with outer lips and side stringers.
        for x in [-0.236, 0.166]:
            beam(C, "iron", (x, 1.009 * s, 0.431), (x, 0.658 * s, 1.296), 0.047, 0.064, 0.006)
        for j in range(3):
            z = 0.5 + j * 0.285
            y = (1.025 - j * 0.111) * s
            for dx in [-0.218, 0.218]:
                box(C, "gun", (dx - 0.035, y, z), (0.029, 0.296, 0.066), 0.006)
                bolt(C, (dx - 0.035, y + 0.147 * s, z), Y * s, 0.013)
            for dy in [-0.135, 0.135, 0]:
                box(C, "cast", (-0.035, y + dy, z), (0.421, 0.023, 0.054), 0.005)
            for a in range(10):
                box(C, "steel", (-0.216 + a * 0.04, y, z + 0.028), (0.024, 0.272, 0.019), 0.003)
            box(C, "graphite", (-0.037, y + 0.144 * s, z), (0.43, 0.028, 0.049), 0.007)
            for a in range(10):
                box(C, "silver", (-0.221 + a * 0.041, y + 0.144 * s, z + 0.029), (0.019, 0.022, 0.012))
        # Underfloor service enclosure and cover latch
        panel(
            C,
            "graphite",
            [
                (x, 0.38 * s, z)
                for x, z in [
                    (-0.533, 0.677),
                    (-0.489, 1.084),
                    (-0.32, 1.216),
                    (0.217, 1.22),
                    (0.526, 0.787),
                    (0.441, 0.58),
                    (-0.421, 0.58),
                ]
            ],
            (0, 0.309 * s, 0),
            0.051,
        )
        for i in range(5):
            box(C, "cast", (-0.432 + i * 0.039, s * 0.695, 0.842), (0.019, 0.015, 0.224), 0.004)
        box(C, "iron", (-0.392, 0.692 * s, 1.052), (0.177, 0.046, 0.069), 0.016)
        bolt(C, (-0.397, 0.721 * s, 1.052), s * Y)
        # Instrument binnacle side skirt
        panel(
            C,
            "cast",
            [
                (x, s * 0.438, z)
                for x, z in [
                    (-0.34, 1.11),
                    (-0.382, 1.771),
                    (-0.264, 1.989),
                    (-0.072, 1.952),
                    (-0.179, 1.336),
                ]
            ],
            (0, 0.103 * s, 0),
            0.019,
        )


deck(C)
for s in (-1, 1):
    # Black ceramic edge band and a separate operable door outline
    door = [
        (-0.252, 1.367),
        (0.205, 1.367),
        (0.29, 1.49),
        (0.415, 1.702),
        (0.535, 1.827),
        (0.685, 1.945),
        (0.918, 2.046),
        (1.046, 2.074),
        (1.054, 2.794),
        (0.035, 2.794),
    ]
    quarter = [(1.077, 2.082), (1.321, 2.092), (1.565, 2.068), (1.441, 2.795), (1.079, 2.795)]

    def side(x, z, d=0):
        return V((x, s * (0.722 + 0.021 * x - 0.043 * (z - 1.345) + d), z))

    for shape in [door, quarter]:
        path = [side(x, z) for x, z in shape]
        panel(C, "glass", path, (0, s * 0.006, 0))
        tube(C, "seal", path + [path[0]], 0.026, 0.033)
        path = [side(x, z, 0.022) for x, z in shape]
        tube(C, "graphite", path + [path[0]], 0.01, 0.052)
    for x, z, xt, zt in [
        (-0.249, 1.38, 0.035, 2.777),
        (1.068, 2.031, 1.067, 2.793),
        (1.558, 2.04, 1.446, 2.777),
    ]:
        beam(C, "rub", side(x, z, -0.02), side(xt, zt, -0.02), 0.067, 0.064, 0.009)
    tube(C, "enamel", [side(x, z, 0.013) for x, z in door[:8]], 0.025, 0.036)
    tube(C, "iron", [side(0.036, 2.739), side(0.995, 2.739)], 0.015)
    # Hinges, curved entry rail and recessed lock
    for h in [2.157, 2.665]:
        box(C, "cast", side(1.053, h, 0.031), (0.084, 0.034, 0.064), 0.009)
        disc(C, "gun", side(1.066, h, 0.051), Z, 0.019, 0.091, 12)
    tube(
        C,
        "rub",
        [
            side(0.943, 2.117, 0.028),
            side(0.856, 2.153, 0.084),
            side(0.685, 2.142, 0.084),
            side(0.646, 2.096, 0.018),
        ],
        0.021,
    )
    box(C, "graphite", side(0.896, 2.145, 0.028), (0.126, 0.049, 0.078), 0.016)
    disc(C, "chrome", side(0.93, 2.14, 0.057), Y, 0.014, 0.012, 12)
    tube(
        C,
        "iron",
        [side(-0.24, 1.405), (-0.284, s * 0.842, 1.476), (-0.113, s * 0.84, 2.207), side(-0.048, 2.377)],
        0.021,
        0.071,
        12,
    )
    tube(C, "silver", [(-0.244, s * 0.843, 1.64), (-0.133, s * 0.843, 2.117)], 0.023, 0, 12)
    tube(
        C,
        "seal",
        [
            side(0.232, 1.429),
            side(0.373, 1.671, -0.078),
            side(0.519, 1.969, -0.078),
            side(0.717, 2.066, -0.042),
        ],
        0.019,
    )
    # Double-armed telescopic mirror, inward facing main and convex lower glass.
    tube(
        C,
        "cast",
        [
            (0.137, 0.678 * s, 2.761),
            (-0.021, 0.866 * s, 2.788),
            (-0.168, 1.391 * s, 2.84),
            (-0.233, 1.424 * s, 2.786),
            (-0.233, 1.424 * s, 2.328),
        ],
        0.022,
        0.044,
        12,
    )
    tube(C, "gun", [(0.027, 0.667 * s, 2.656), (-0.018, 0.873 * s, 2.678), (-0.124, 1.196 * s, 2.802)], 0.014)
    tube(C, "graphite", [(-0.025, 0.88 * s, 2.789), (-0.118, 1.202 * s, 2.82)], 0.034, 0, 12)
    R = M.Rotation(-s * 0.29, 3, "Z") @ M.Rotation(pi / 2, 3, "Y")
    center = V((-0.22, 1.297 * s, 2.531))
    cushion(C, "seal", center, (0.428, 0.244, 0.109), 0.062, 0.03, R)
    cushion(C, "graphite", center - R @ Z * 0.032, (0.391, 0.215, 0.08), 0.051, 0.026, R)
    for h, ww in [(0.06, 0.271), (-0.139, 0.097)]:
        cushion(C, "lens", center + R @ V((-h, 0, 0.056)), (ww, 0.208, 0.014), 0.031, 0.005, R)
    box(
        C,
        "amber",
        center + R @ V((0.108, 0, -0.067)),
        (0.018, 0.172, 0.028),
        0.007,
        M.Rotation(-s * 0.29, 3, "Z"),
    )
    # Forward marker and turn indicator on flexible wing
    tube(C, "cast", [side(-0.155, 1.867), (-0.241, 0.904 * s, 1.962), (-0.276, 1.022 * s, 1.962)], 0.024)
    box(C, "rub", (-0.269, 1.097 * s, 1.974), (0.128, 0.208, 0.101), 0.023)
    box(C, "mist", (-0.332, 1.051 * s, 1.977), (0.035, 0.086, 0.067), 0.009)
    box(C, "amber", (-0.303, 1.148 * s, 1.977), (0.115, 0.086, 0.075), 0.016)


# Bowed glass, narrow frit and articulated pantograph wiper.
def pane(u, t, back=False):
    if back:
        return V((1.552 - 0.13 * t + 0.044 * (1 - u * u), u * (0.731 - 0.038 * t), 1.886 + 0.909 * t))
    return V((-0.25 + 0.285 * t - 0.084 * (1 - u * u), u * (0.717 - 0.056 * t), 1.37 + 1.422 * t))


for rear in [False, True]:
    delta = X * (0.007 if rear else -0.007)
    layers(
        C,
        "glass",
        [
            [pane(j / 14, t, rear) + delta * d for t, d in [(0, 0), (1, 0), (1, 1), (0, 1)]]
            for j in range(-14, 15)
        ],
        smooth=True,
    )
    for h in [0, 1]:
        path = [pane(j / 12, h, rear) for j in range(-12, 13)]
        tube(C, "rub", path, 0.032, 0)
        tube(C, "seal", [p + delta * 3 + Z * (0.041 if not h else -0.037) for p in path], 0.014, 0)
    for s in [-1, 1]:
        tube(C, "seal", [pane(0.941 * s, t, rear) for t in (0, 1)], 0.017, 0)
    for offset in [0, 0.052]:
        tube(
            C,
            "cast",
            [pane(-0.353 + offset, 0.97, rear) + delta * 5, pane(0.339 + offset, 0.689, rear) + delta * 6],
            0.011,
            0,
            8,
        )
    tube(
        C,
        "seal",
        [pane(0.362, t, rear) + delta * 4 for t in ([0.99, 0.64, 0.385] if not rear else [0.99, 0.62, 0.13])],
        0.016,
        0,
    )
    disc(C, "rub", pane(-0.328, 0.975, rear) + delta * 5, X, 0.048, 0.035, 16)
panel(
    C,
    "cast",
    [(1.55, -0.637, 1.35), (1.55, 0.637, 1.35), (1.55, 0.637, 1.93), (1.55, -0.637, 1.93)],
    (-0.09, 0, 0),
    0.027,
)


# Rolled roof with sun visor, integrated lamp eyebrow, roof window and GNSS dome
def roof(k, profile):
    layers(
        C,
        k,
        [
            [
                V((0.696 + x, y, z + 0.026 * (1 - (y / w) ** 2) + 0.012 * (1 - (x / length) ** 2)))
                for x, y in rounded(length, w, r, 7)
            ]
            for z, length, w, r in profile
        ],
        smooth=True,
    )


roof(
    "graphite",
    [
        (2.753, 0.812, 0.746, 0.139),
        (2.765, 0.881, 0.812, 0.183),
        (2.85, 0.925, 0.848, 0.199),
        (2.881, 0.926, 0.849, 0.197),
    ],
)
roof("seal", [(2.857, 0.927, 0.853, 0.184), (2.872, 0.944, 0.859, 0.19), (2.883, 0.941, 0.86, 0.192)])
roof(
    "mist",
    [
        (2.88, 0.944, 0.861, 0.199),
        (2.904, 0.943, 0.859, 0.202),
        (2.933, 0.92, 0.838, 0.211),
        (2.974, 0.839, 0.776, 0.249),
        (2.987, 0.791, 0.737, 0.257),
        (3.001, 0.67, 0.609, 0.267),
    ],
)
cushion(C, "cast", (0.399, 0, 3.024), (0.724, 0.914, 0.04), 0.15, 0.012)
cushion(C, "screen", (0.401, 0, 3.043), (0.671, 0.867, 0.023), 0.143, 0.009)
for s in [-1, 1]:
    for i in range(3):
        cushion(C, "white", (1.013, s * (0.16 + 0.136 * i), 3.022), (0.431, 0.071, 0.03), 0.031, 0.011)
    for i in range(9):
        box(C, "gun", (0.882 + i * 0.049, 0.847 * s, 2.925), (0.033, 0.017, 0.018), 0.004)
    for direction in (-1, 1):
        x = 0.696 + direction * 0.885
        box(C, "seal", (x, 0.528 * s, 2.824), (0.175, 0.483, 0.145), 0.042)
        for y in [0.382, 0.523, 0.664]:
            p = V((x + direction * 0.103, s * y, 2.825))
            disc(C, "gun", p, X, 0.061, 0.059, 24)
            disc(C, "chrome", p + X * direction * 0.028, X, 0.049, 0.015, 24)
            disc(C, "lens", p + X * direction * 0.039, X, 0.041, 0.014, 20)
            for dy in [-0.014, 0.014]:
                for dz in [-0.014, 0.014]:
                    disc(C, "led", p + V((direction * 0.049, dy, dz)), X, 0.012, 0.008, 8)
    # Beacon, rubber stem and fluted amber lens
    if s < 0:
        disc(C, "gun", (1.258, 0.687 * s, 2.98), Z, 0.039, 0.177, 16)
        disc(C, "rub", (1.258, 0.687 * s, 3.068), Z, 0.081, 0.05)
        rod(C, "amber", (1.258, 0.687 * s, 3.086), (1.258, 0.687 * s, 3.211), 0.078, 32, 0.069)
        disc(C, "gold", (1.258, 0.687 * s, 3.212), Z, 0.068, 0.013)
        for i in range(3):
            disc(C, "gold", (1.258, 0.687 * s, 3.105 + i * 0.042), Z, 0.08 - i * 0.003, 0.008)
    else:
        rod(C, "rub", (1.298, 0.663 * s, 2.944), (1.302, 0.663 * s, 3.053), 0.023, 12, 0.016)
        rod(C, "seal", (1.302, 0.663 * s, 3.048), (1.417, 0.663 * s, 3.368), 0.007, 8, 0.003)
cushion(C, "rub", (-0.123, 0, 2.987), (0.312, 0.422, 0.094), 0.118, 0.022)
cushion(C, "paint", (-0.113, 0, 3.036), (0.292, 0.403, 0.088), 0.121, 0.027)
cushion(C, "white", (-0.104, 0, 3.074), (0.243, 0.357, 0.069), 0.101, 0.024)
lettering(C, "mist", "T - A R C H", 0.052, lambda x, y, z: (-0.248 - z, -x, 2.851 + y))

# Pneumatic suspension bellows, side bolsters, fold-down armrest and head restraint.
for h in [0.022, 0.214]:
    box(441, "cast", (0.773, 0, 1.406 + h), (0.466, 0.43, 0.044), 0.01)
for j in range(6):
    cushion(441, "rub", (0.774, 0, 1.465 + j * 0.026), (0.423, 0.409, 0.029), 0.052, 0.01)
for s in [-1, 1]:
    box(441, "steel", (0.771, 0.194 * s, 1.649), (0.559, 0.035, 0.034), 0.008)
    cushion(441, "leather", (0.824, 0.243 * s, 1.768), (0.478, 0.104, 0.133), 0.046, 0.031)
    R = M.Rotation(0.155, 3, "Y")
    box(441, "leather", (1.017, 0.231 * s, 1.997), (0.2, 0.116, 0.479), 0.048, R)
    disc(441, "silver", (1.099, 0.101 * s, 2.311), Z, 0.016, 0.182)
    box(441, "seal", (0.974, 0.304 * s, 1.84), (0.089, 0.042, 0.341), 0.017)
    cushion(441, "leather", (0.829, 0.315 * s, 2.008), (0.413, 0.11, 0.073), 0.047, 0.024)
cushion(441, "leather", (0.79, 0, 1.715), (0.576, 0.551, 0.13), 0.092, 0.039)
cushion(441, "fabric", (0.742, 0, 1.775), (0.479, 0.415, 0.067), 0.079, 0.021)
cushion(441, "leather", (1.094, 0, 2.034), (0.526, 0.506, 0.136), 0.084, 0.042, M.Rotation(1.72, 3, "Y"))
cushion(441, "fabric", (1.008, 0, 2.029), (0.443, 0.412, 0.098), 0.074, 0.033, M.Rotation(1.72, 3, "Y"))
cushion(441, "leather", (1.109, 0, 2.415), (0.204, 0.38, 0.126), 0.077, 0.039, M.Rotation(1.72, 3, "Y"))
for i in range(4):
    box(441, "leather", (0.946 + i * 0.015, 0, 1.881 + i * 0.101), (0.012, 0.325, 0.011), 0.004)
box(441, "signal", (0.802, -0.303, 1.775), (0.046, 0.026, 0.104), 0.009)
# Column gaiter, steering wheel, instrument binnacle and multifunction display.
a = V((-0.131, 0, 1.368))
b = V((0.272, 0, 2.045))
u = (b - a).normalized()
rod(400, "graphite", a, b, 0.108, 24, 0.052)
for j in range(8):
    disc(400, "rub", a + u * (0.048 * j + 0.091), u, 0.124 - 0.003 * j, 0.022, 20)
disc(400, "cast", b, u, 0.067, 0.123, 24)
disc(400, "enamel", b + u * 0.065, u, 0.054, 0.012)
d = u.cross(Y)


def spoke(t):
    return b + (0.184 * cos(t) * d + 0.184 * sin(t) * Y)


tube(400, "seal", [spoke(i * pi / 36) for i in range(73)], 0.016, 0, 12)
for t in [0, 1.81, 4.47]:
    beam(400, "cast", b - u * 0.044, spoke(t), 0.029, 0.044, 0.008)
    rod(400, "steel", b, spoke(t), 0.008)
tube(400, "rub", [(0.173, 0, 1.902), (0.125, -0.142, 1.961), (0.126, -0.201, 2.022)], 0.012)
disc(400, "graphite", (0.126, -0.201, 2.022), Z, 0.02, 0.066)
cushion(487, "graphite", (0.017, 0, 1.898), (0.227, 0.531, 0.192), 0.085, 0.043)
box(487, "screen", (0.135, 0, 1.922), (0.014, 0.438, 0.118), 0.006)
for s in [-1, 1]:
    disc(487, "steel", (0.146, s * 0.139, 1.923), X, 0.054, 0.012, 24)
    disc(487, "black", (0.153, s * 0.139, 1.923), X, 0.05, 0.012, 24)
    beam(487, "signal", (0.16, s * 0.139, 1.923), (0.16, s * 0.12, 1.957), 0.005)
box(487, "blue", (0.15, 0, 1.912), (0.01, 0.123, 0.078))
tube(487, "cast", [(0.756, 0.455, 1.55), (0.501, 0.472, 1.919), (0.288, 0.469, 2.04)], 0.028)
R = M.Rotation(-0.38, 3, "Z") @ M.Rotation(-0.21, 3, "Y")
center = V((0.272, 0.461, 2.184))
for depth, w, h, k in [(0, 0.366, 0.274, "rub"), (0.026, 0.327, 0.218, "screen")]:
    box(487, k, center + R @ X * depth, (0.044 if not depth else 0.008, w, h), 0.003 if depth else 0.018, R)
for j in range(5):
    for i in range(3):
        box(
            487,
            ["blue", "light", "amber", "iron", "silver"][(i + j) % 5],
            center + R @ V((0.032, (i - 1) * 0.097, 0.072 - 0.036 * j)),
            (0.004, 0.082, 0.024),
            0,
            R,
        )
# Console and gear selector
cushion(373, "graphite", (0.65, 0.456, 1.889), (0.618, 0.239, 0.143), 0.096, 0.032)
for j in range(7):
    box(373, "rub", (0.491 + j * 0.056, 0.502, 1.959), (0.038, 0.098, 0.035), 0.009)
    box(
        373,
        ["amber", "light", "blue"][j % 3],
        (0.492 + j * 0.056, 0.511, 1.979),
        (0.023, 0.056, 0.015),
        0.004,
    )
for z, r in [(1.965, 0.048), (1.99, 0.04), (2.011, 0.031)]:
    disc(373, "rub", (0.419, 0.391, z), Z, r, 0.024, 16)
box(373, "graphite", (0.417, 0.397, 2.086), (0.082, 0.106, 0.145), 0.027, M.Rotation(-0.34, 3, "Y"))
box(373, "amber", (0.396, 0.399, 2.159), (0.062, 0.093, 0.035), 0.014)


# Interior trim, sill and ventilation details
for s in (-1, 1):
    box(C, "leather", (0.847, 0.569 * s, 2.746), (1.082, 0.186, 0.093), 0.018)
    for i in range(4):
        box(C, "rub", (0.433 + i * 0.163, s * 0.56, 2.694), (0.098, 0.119, 0.015), 0.006)
        for j in range(3):
            box(C, "iron", (0.409 + i * 0.163 + 0.024 * j, s * 0.56, 2.681), (0.012, 0.106, 0.013))
    box(C, "cast", (-0.012, 0.716 * s, 1.324), (0.455, 0.088, 0.063), 0.011)
    box(C, "iron", (-0.021, 0.758 * s, 1.329), (0.373, 0.017, 0.03), 0.007)
    # Frame at the rear corner under the quarter light
    tube(C, "seal", [(1.565, 0.714 * s, 2.079), (1.573, 0.727 * s, 1.92), (1.549, 0.61 * s, 1.612)], 0.034)
    # Locking pins and stops
    disc(C, "silver", (0.214, 0.714 * s, 1.352), Y, 0.015, 0.06, 12)
    disc(C, "rub", (0.317, 0.694 * s, 1.627), Y, 0.037, 0.075, 16)
    box(C, "seal", (0.406, 0.579 * s, 1.642), (0.118, 0.035, 0.143), 0.013)
    # Rail brace, roof marker and wiring grommet
    tube(
        C,
        "seal",
        [(0.046, s * 0.667, 2.653), (0.072, s * 0.72, 2.672), (0.042, s * 0.776, 2.751)],
        0.03,
        0.023,
    )
    box(C, "cast", (0.017, s * 0.747, 2.778), (0.253, 0.086, 0.071), 0.016)
    box(C, "amber", (-0.027, s * 0.794, 2.779), (0.114, 0.014, 0.033), 0.005)
# Lettered cluster and compact touch display
lettering(487, "mist", "1840", 0.032, lambda x, y, z: (0.158 + z, x, 1.923 + y))
for j in range(4):
    box(487, "light", (0.159, (j - 1.5) * 0.019, 1.891), (0.004, 0.013, 0.006))
for j in range(3):
    for i in range(5):
        box(
            487, "gun", center + R @ V((0.035, (j - 1) * 0.097, 0.07 - 0.036 * i)), (0.003, 0.07, 0.016), 0, R
        )
        box(
            487,
            "white",
            center + R @ V((0.037, (j - 1) * 0.097 - 0.004 * i, 0.07 - 0.036 * i)),
            (0.002, 0.047 - i * 0.008, 0.005),
            0,
            R,
        )
# Rubber-covered pedal pads, position detents, labels and safety catch
for i in range(6):
    box(212, "iron", (0.032 + 0.019 * i, -0.45, 1.652), (0.009, 0.081, 0.006))
for j in range(3):
    disc(373, "blue" if j == 0 else "rub", (0.441, 0.368 + j * 0.026, 2.112), X, 0.011, 0.015, 12)
