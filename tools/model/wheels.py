"""Radial tyres, stepped rim wells, dished discs and separate fender shells."""

from .geometry import (
    M,
    V,
    X,
    Y,
    beam,
    bolt,
    box,
    cos,
    disc,
    layers,
    lettering,
    panel,
    pi,
    pieces,
    ring,
    sin,
    tube,
)


def wheel(c, x, y, r, w, s):
    back = c == 340
    o = V((x, y, r))
    # A convex sidewall is tangent to the broad crown. Rim and tyre are hollow.
    half = [
        (0, 0.938),
        (0.205, 0.936),
        (0.33, 0.92),
        (0.422, 0.889),
        (0.46, 0.844),
        (0.487, 0.789),
        (0.5, 0.726),
        (0.501, 0.67),
        (0.49, 0.613),
        (0.472, 0.571),
        (0.45, 0.555),
        (0.442, 0.514),
        (0.412, 0.503),
        (0.361, 0.507),
        (0.367, 0.559),
        (0.394, 0.601),
        (0.424, 0.68),
        (0.402, 0.771),
        (0.364, 0.828),
        (0.29, 0.87),
        (0, 0.884),
    ]
    ring(c, "tyre", o, [(a * w, b * r) for a, b in half + [(-a, b) for a, b in reversed(half[1:-1])]], 88)

    def revolve(k, profile, n=72):
        ring(c, k, o, [(s * w * a, b * r) for a, b in profile], n)

    for side in (-1, 1):
        for rad, d, width, k in [
            (0.548, 0.457, 0.012, "bead"),
            (0.576, 0.477, 0.007, "lug"),
            (0.61, 0.49, 0.004, "lug"),
            (0.78, 0.49, 0.003, "lug"),
            (0.797, 0.485, 0.006, "bead"),
        ]:
            revolve(
                k,
                [
                    (side * a, b)
                    for a, b in [
                        (d - 0.017, rad - width),
                        (d + 0.004, rad - width * 0.6),
                        (d + 0.005, rad + 0.6 * width),
                        (d - 0.017, rad + width),
                    ]
                ],
            )
    # Staggered overlapping chevrons, rounded shoulders and draft on the leading/trailing faces.
    count = 23 if back else 20
    for m in [-1, 1]:
        for i in range(count):
            angle = 2 * pi * (i + m * 0.22) / count
            bars = []
            for q, da, root, top, taper in [
                (-0.041, 0.134, 0.926, 0.962, 0.48),
                (-0.016, 0.128, 0.92, 0.993, 0.73),
                (0.058, 0.112, 0.917, 1, 0.92),
                (0.173, 0.069, 0.914, 1, 0.95),
                (0.295, 0.002, 0.9, 0.995, 1),
                (0.406, -0.067, 0.872, 0.973, 1.08),
                (0.467, -0.099, 0.82, 0.932, 1.11),
                (0.5, -0.122, 0.797, 0.873, 0.94),
                (0.501, -0.131, 0.789, 0.822, 0.58),
            ]:
                ph = angle + da * (1 if back else 1.11)
                section = []
                for t, h in [
                    (-1, 0),
                    (-0.91, 0.48),
                    (-0.69, 0.94),
                    (-0.58, 1),
                    (0.59, 1),
                    (0.69, 0.95),
                    (0.9, 0.52),
                    (1, 0),
                ]:
                    a = ph + t * taper * 0.055
                    radius = r * (root + h * (top - root))
                    section.append(o + V((radius * cos(a), m * q * w, radius * sin(a))))
                bars.append(section)
            layers(c, "lug", bars, smooth=True)
    # Raised moulded marks, bead flanges, rotation arrows, valve and clamp hardware.
    for lbl, ang, sz in [
        ("TERRA   R A D I A L", pi / 2, 0.090),
        ("650 / 65 R 42" if back else "520 / 70 R 28", -pi / 2, 0.076),
    ]:

        def stamp(a, b, z):
            t = ang + s * a / (0.695 * r)
            return o + V((cos(t) * (0.693 * r + b), s * (0.502 * w + z), sin(t) * (0.693 * r + b)))

        lettering(c, "edge", lbl, sz * r, stamp, 0.003)
    for i in range(2):
        for j in range(7):
            a = i * pi + (j - 3) * 0.043
            p = o + V((cos(a) * 0.695 * r, s * 0.502 * w, sin(a) * 0.695 * r))
            box(c, "lug", p, (0.088 * r, 0.003, 0.016 * r), 0, M.Rotation(-a + 0.36, 3, "Y"))
    half = [
        (0.001, 0.417),
        (0.144, 0.417),
        (0.246, 0.465),
        (0.32, 0.48),
        (0.391, 0.481),
        (0.408, 0.493),
        (0.419, 0.523),
        (0.407, 0.534),
        (0.388, 0.529),
        (0.373, 0.513),
        (0.317, 0.505),
        (0.225, 0.488),
        (0.121, 0.445),
        (0.001, 0.445),
    ]
    revolve("rim", half + [(-a, b) for a, b in reversed(half)], 80)
    revolve("gun", [(0.122, 0.404), (0.147, 0.413), (0.137, 0.427), (0.112, 0.414)])
    revolve("silver", [(0.399, 0.52), (0.419, 0.516), (0.424, 0.524), (0.413, 0.533), (0.395, 0.535)])
    # Rolled central dish, ventilated perimeter with open, filleted-looking windows.
    revolve(
        "rim",
        [
            (0.036, 0.12),
            (0.085, 0.12),
            (0.085, 0.23),
            (0.079, 0.249),
            (-0.002, 0.326),
            (-0.015, 0.351),
            (-0.02, 0.378),
            (-0.061, 0.378),
            (-0.053, 0.342),
            (-0.045, 0.316),
            (0.036, 0.23),
        ],
    )
    for i in range(8):
        a = i * pi / 4
        rings = []
        for theta, edge in [
            (-0.285, 0.392),
            (-0.259, 0.409),
            (-0.21, 0.424),
            (0, 0.424),
            (0.21, 0.424),
            (0.259, 0.409),
            (0.285, 0.392),
        ]:
            d = V((cos(a + theta), 0, sin(a + theta)))
            rings.append(
                [
                    o + Y * s * w * b + d * r * rad
                    for b, rad in [(-0.062, 0.37), (-0.016, 0.37), (0.051, edge), (-0.016, edge)]
                ]
            )
        layers(c, "rim", rings, smooth=True)
        d = V((cos(a), 0, sin(a)))
        box(
            c,
            "gun",
            o + d * 0.404 * r + Y * s * 0.058 * w,
            (0.064 * r, 0.109 * w, 0.083 * r),
            0.005,
            M.Rotation(-a, 3, "Y"),
        )
        bolt(c, o + d * 0.397 * r + Y * s * 0.113 * w, Y * s, 0.015 * r)
    hub = o + s * w * 0.088 * Y
    for dz, R, width, k, n in [
        (0, 0.176, 0.044, "gun", 40),
        (0.049, 0.139, 0.08, "cast", 40),
        (0.115, 0.122, 0.072, "iron", 32),
        (0.153, 0.118, 0.018, "steel", 32),
        (0.171, 0.094, 0.034, "gun", 40),
        (0.195, 0.076, 0.026, "cast", 32),
        (0.211, 0.048, 0.007, "enamel", 24),
    ]:
        disc(c, k, hub + Y * s * r * dz, Y, r * R, width * r, n)
    for j in range(10 if back else 8):
        a = j * 2 * pi / (10 if back else 8)
        d = V((cos(a), 0, sin(a)))
        p = hub + r * d * 0.201 + Y * s * 0.012
        disc(c, "steel", p, Y, r * 0.031, 0.021, 12)
        disc(c, "chrome", p + Y * s * 0.018, Y, r * 0.021, 0.026, 6)
        disc(c, "iron", p + Y * s * 0.033, Y, r * 0.012, 0.007, 10)
        bolt(c, hub + r * d * 0.103 + Y * s * r * 0.162, s * Y, 0.009 * r)
    tube(
        c,
        "rub",
        [
            o + 0.346 * r * X - Y * s * 0.022,
            o + 0.339 * r * X + Y * s * 0.055,
            o + 0.32 * r * X + Y * s * 0.068,
        ],
        0.009,
    )
    disc(c, "gold", o + 0.32 * r * X + Y * s * 0.068, X, 0.01, 0.021, 8)
    # Short static contact patch. Keep the axle and rim circular.
    for (code, k), (vs, _, _) in pieces.items():
        if code == str(c) and k == "lug":
            for pt in vs:
                if pt.y * s > 0 and pt.z < 0.018:
                    pt.z = 0


def fender(c, x, y, z, r, w, s, lo, hi, profile, k):
    rings = []
    for j in range(53):
        a = lo + (hi - lo) * j / 52
        rings.append([(x + (r + d) * cos(a), y + b * w * s, z + (r + d) * sin(a)) for b, d in profile])
    layers(c, k, rings, smooth=True)


for s in (-1, 1):
    wheel(320, -1.34, 0.99 * s, 0.717, 0.52, s)
    wheel(340, 1.28, 0.99 * s, 0.938, 0.65, s)

    def front(k, profile):
        fender(477, -1.34, 0.99 * s, 0.717, 0.78, 0.542, s, 0.46, 2.48, profile, k)

    front(
        "graphite",
        [
            (-0.5, -0.027),
            (-0.485, 0.019),
            (-0.455, 0.037),
            (-0.25, 0.049),
            (0.28, 0.049),
            (0.448, 0.042),
            (0.487, 0.023),
            (0.5, -0.035),
            (0.477, -0.035),
            (0.442, 0.009),
            (-0.441, 0.004),
            (-0.469, -0.029),
        ],
    )
    front("cast", [(0.488, 0.02), (0.506, 0.013), (0.509, -0.038), (0.483, -0.039)])
    for t in [-0.3, 0.31]:
        front("gun", [(t - 0.012, 0.047), (t - 0.014, 0.053), (t + 0.014, 0.053), (t + 0.012, 0.047)])
    for dx in [-1, 1]:
        tube(
            477,
            "iron",
            [
                (-1.34, s * 0.645, 0.742),
                (-1.34 + dx * 0.14, s * 0.661, 1.165),
                (-1.34 + dx * 0.24, s * 0.695, 1.465),
                (-1.34 + dx * 0.24, s * 0.89, 1.465),
            ],
            0.027,
            0.072,
        )
        bolt(477, (-1.34 + dx * 0.24, s * 0.71, 1.486), s * Y, 0.018)

    def rear(k, profile):
        fender(455, 1.28, 0.99 * s, 0.938, 0.999, 0.702, s, 0.569, 2.811, profile, k)

    rear(
        "paint",
        [
            (-0.50, -0.014),
            (-0.50, 0.074),
            (-0.471, 0.1),
            (-0.37, 0.113),
            (0.125, 0.112),
            (0.256, 0.105),
            (0.294, 0.097),
            (0.313, 0.079),
            (0.315, 0.003),
            (0.284, -0.009),
        ],
    )
    rear("enamel", [(-0.5, 0.006), (0.27, 0.004), (0.329, 0.031), (0.311, -0.008), (-0.5, -0.023)])
    rear(
        "graphite",
        [
            (0.293, 0.078),
            (0.341, 0.084),
            (0.469, 0.058),
            (0.495, 0.04),
            (0.504, -0.024),
            (0.486, -0.034),
            (0.461, -0.028),
            (0.446, 0.025),
            (0.29, 0.034),
        ],
    )
    rear("iron", [(0.47, 0.062), (0.494, 0.051), (0.501, 0.033), (0.48, 0.037)])
    for x, z in [(0.341, 1.403), (1.36, 1.952)]:
        beam(455, "iron", (x, 0.59 * s, z - 0.119), (x, 0.695 * s, z + 0.022), 0.08)

    # Rear wraparound lamp carrier with remote hitch switches.
    def sidepanel(k, path, d, t, b):
        panel(455, k, [(x, d * s, h) for x, h in path], (0, s * t, 0), b)

    sidepanel(
        "paint",
        [(1.636, 1.976), (1.771, 1.946), (2.176, 1.849), (2.214, 1.603), (2.144, 1.536), (2.061, 1.561)],
        0.678,
        0.514,
        0.021,
    )
    R = M.Rotation(-0.16, 3, "Y")
    for x, z, w, h, k in [
        (2.158, 1.776, 0.478, 0.153, "seal"),
        (2.192, 1.783, 0.446, 0.115, "ruby"),
        (2.208, 1.809, 0.422, 0.035, "signal"),
    ]:
        box(455, k, (x, 0.946 * s, z), (0.072 if k == "seal" else 0.042, w, h), 0.012, R)
    box(455, "amber", (2.229, 1.076 * s, 1.777), (0.024, 0.136, 0.043), 0.007, R)
    box(455, "led", (2.231, 0.808 * s, 1.778), (0.021, 0.086, 0.038), 0.006, R)
    box(455, "graphite", (2.191, 0.97 * s, 1.66), (0.054, 0.367, 0.085), 0.018, R)
    for j, k in enumerate(["amber", "blue", "light", "light"]):
        disc(455, "rub", (2.223, s * (0.855 + 0.076 * j), 1.658), X, 0.029, 0.018, 12)
        disc(455, k, (2.234, s * (0.855 + 0.076 * j), 1.658), X, 0.02, 0.01, 12)
    box(455, "rub", (2.209, 0.977 * s, 1.571), (0.052, 0.572, 0.055), 0.013)
    box(455, "signal", (2.239, 1.105 * s, 1.574), (0.012, 0.149, 0.032), 0.005)

    # Rear-facing conspicuity boards on folding fender brackets.
    tube(
        455,
        "cast",
        [(1.585, 0.739 * s, 1.964), (1.635, 0.801 * s, 2.202), (1.654, 1.019 * s, 2.218)],
        0.021,
        0.033,
    )
    disc(455, "gun", (1.643, 0.835 * s, 2.18), Y, 0.036, 0.078, 12)
    center = V((1.66, 1.012 * s, 2.178))
    box(455, "cast", center, (0.039, 0.307, 0.277), 0.009)
    box(455, "mist", center + X * 0.021, (0.007, 0.286, 0.256))
    for shift in (-0.246, -0.082, 0.082, 0.246):
        # Clip parallel red bands against the rectangular white reflector.
        poly = [(-0.143, -0.128), (0.143, -0.128), (0.143, 0.128), (-0.143, 0.128)]
        for sign in (1, -1):
            result = []
            for p, q in zip(poly, poly[1:] + poly[:1]):
                a, b = [sign * (u + v - shift) - 0.041 for u, v in [p, q]]
                if a <= 0:
                    result.append(p)
                if (a <= 0) != (b <= 0):
                    result.append(tuple(x + a / (a - b) * (y - x) for x, y in zip(p, q)))
            poly = result
        panel(455, "signal", [center + V((0.025, u * s, v)) for u, v in poly], (0.001, 0, 0))
    for j in [-1, 1]:
        bolt(455, center + V((0.026, j * 0.114, 0)), X, 0.007)
