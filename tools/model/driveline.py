from .geometry import M, V, X, Y, Z, beam, bolt, box, collar, cos, disc, layers, line, pi, ring, rod, sin

# front axle, steering knuckles, transmission and PTO
rod(311, "iron", (-1.34, -0.812, 0.717), (-1.34, 0.812, 0.717), 0.122, 10)
disc(311, "steel", (-1.34, 0, 0.717), X, 0.227, 0.407)
for s in [-1, 1]:
    disc(311, "dark", (-1.34, 0.679 * s, 0.717), Y, 0.188, 0.213)
    rod(311, "steel", (-1.34, 0.3 * s, 0.717), (-1.34, 0.594 * s, 0.717), 0.154, 8, 0.12)
    rod(311, "iron", (-1.34, 0.615 * s, 0.535), (-1.34, 0.657 * s, 0.902), 0.071)
    rod(311, "chrome", (-1.61, 0.24 * s, 0.713), (-1.61, 0.594 * s, 0.713), 0.028)
    beam(311, "iron", (-1.34, 0.65 * s, 0.713), (-1.61, 0.59 * s, 0.713), 0.07)
    box(312, "navy", (-1.32, 0.326 * s, 0.989), (1.92, 0.128, 0.233), 0.034)
    box(312, "steel", (-1.345, 0.227 * s, 0.841), (0.47, 0.114, 0.28), 0.021)
    box(101, "steel", (-0.83, s * 0.35, 1.124), (0.65, 0.131, 0.149), 0.026)
    for i in range(10):
        disc(312, "silver", (-2.138 + i * 0.18, 0.399 * s, 0.99), Y, 0.026, 0.03, 6)
disc(311, "steel", (-1.61, 0, 0.713), Y, 0.061, 0.66)
for x1, x2, r, k in [
    (-1.17, -0.77, 0.066, "iron"),
    (-0.77, -0.51, 0.056, "silver"),
    (-0.51, 0.22, 0.07, "iron"),
]:
    rod(422, k, (x1, 0, 0.65), (x2, 0, 0.65), r, 20)
for x in [-1.089, -0.73, 0.105]:
    disc(422, "steel", (x, 0, 0.65), X, 0.094, 0.094)
disc(211, "steel", (-0.394, 0, 1.234), X, 0.326, 0.272, 32)
for x in [-0.5, -0.455, -0.363, -0.29]:
    disc(211, "gun", (x, 0, 1.234), X, 0.342, 0.036)
box(371, "iron", (0.122, 0, 1.102), (0.824, 0.605, 0.637), 0.06)
for x in [-0.23, -0.07, 0.17, 0.39]:
    box(371, "steel", (x, 0, 1.117), (0.041, 0.649, 0.682), 0.016)
box(421, "navy", (0.274, 0, 0.738), (0.41, 0.44, 0.386), 0.053)
disc(421, "steel", (0.133, 0, 0.697), X, 0.147, 0.204)
# Schematic spur gear profiles with complementary numbers of teeth and phased mesh.
for z in [0.985, 1.24]:
    disc(372, "chrome", (0.174, 0, z), X, 0.043, 1.05)
    for j in range(5):
        x = -0.145 + j * 0.15
        teeth = (20 + 5 * j) if z > 1 else (40 - 5 * j)
        module = 0.0085
        pitch = module * teeth / 2
        step = 2 * pi / teeth
        phase = pi / 2 if z < 1 else -pi / 2 + step / 2
        outline = []
        for i in range(teeth):
            for offset, depth in [
                (-0.46, -1.22),
                (-0.335, -1.22),
                (-0.245, 0),
                (-0.13, 1),
                (0.13, 1),
                (0.245, 0),
                (0.335, -1.22),
                (0.46, -1.22),
            ]:
                a = phase + step * (i + offset)
                r = pitch + module * depth
                outline.append((r * cos(a), z + r * sin(a)))
        layers(372, "steel", [[(x + d, y, h) for y, h in outline] for d in [-0.045, 0.045]])
        disc(372, "silver", (x, 0, z), X, pitch * 0.77, 0.094, 48)
        disc(372, "iron", (x, 0, z), X, pitch * 0.69, 0.096, 48)
        disc(372, "chrome", (x, 0, z), X, 0.052, 0.117, 24)
        if pitch > 0.104:
            for i in range(8):
                angle = i * pi / 4
                disc(
                    372,
                    "navy",
                    (x, 0.56 * pitch * cos(angle), z + 0.56 * pitch * sin(angle)),
                    X,
                    0.076 * pitch,
                    0.099,
                    16,
                )
line(212, "steel", [(-0.34, -0.276, 1.223), (-0.2, -0.455, 1.24), (0.08, -0.45, 1.626)], 0.026)
box(212, "rub", (0.08, -0.45, 1.63), (0.139, 0.099, 0.04))
line(373, "iron", [(0.14, 0.272, 1.1), (0.255, 0.41, 1.32), (0.416, 0.394, 1.96)], 0.024)

box(384, "iron", (1.143, 0, 0.991), (1.2, 0.646, 0.698), 0.105)
for j in range(6):
    box(384, "steel", (0.595 + j * 0.202, 0, 1.028), (0.034, 0.68, 0.67), 0.016)
disc(382, "gun", (1.28, 0, 0.938), Y, 0.166, 0.46)
disc(382, "steel", (1.28, -0.135, 0.938), Y, 0.284, 0.056, 56)
disc(382, "silver", (0.766, 0, 0.938), X, 0.057, 0.46)
for s, c in [(-1, 391), (1, 392)]:
    rod(c, "steel", (1.28, s * 0.3, 0.938), (1.28, s * 0.7, 0.938), 0.232, 16, 0.17)
    disc(c, "navy", (1.28, 0.679 * s, 0.938), Y, 0.27, 0.17)
    disc(c, "silver", (1.28, 0.802 * s, 0.938), Y, 0.108, 0.26)
for s in [-1, 1]:
    for i in range(8):
        a = i * pi / 4
        disc(311, "silver", (-1.34 + cos(a) * 0.127, 0.804 * s, 0.717 + sin(a) * 0.127), Y, 0.024, 0.045, 6)
        disc(
            391 if s < 0 else 392,
            "silver",
            (1.28 + cos(a) * 0.21, 0.774 * s, 0.938 + sin(a) * 0.21),
            Y,
            0.023,
            0.039,
            6,
        )
        if s == 1:
            disc(211, "chrome", (-0.547, 0.264 * cos(a), 1.234 + 0.264 * sin(a)), X, 0.019, 0.07, 6)
    for i in range(9):
        box(384, "iron", (0.65 + i * 0.119, 0.314 * s, 1.042), (0.041, 0.045, 0.513), 0.008)
        disc(384, "silver", (0.65 + i * 0.119, 0.34 * s, 1.225), Y, 0.02, 0.02, 6)
    for i in range(4):
        box(371, "navy", (-0.205 + i * 0.168, 0.307 * s, 1.102), (0.045, 0.052, 0.504), 0.008)
        disc(371, "silver", (-0.205 + i * 0.168, 0.338 * s, 1.312), Y, 0.022, 0.021, 6)
disc(311, "navy", (-1.34, 0, 0.717), X, 0.236, 0.047, 24)
disc(311, "dark", (-1.563, 0, 0.717), X, 0.195, 0.062, 24)
disc(311, "steel", (-1.595, 0, 0.717), X, 0.089, 0.025, 24)
for i in range(10):
    a = i * pi / 5
    disc(311, "silver", (-1.598, 0.154 * cos(a), 0.717 + 0.154 * sin(a)), X, 0.019, 0.023, 6)
for x in [-0.92, -0.25]:
    for i in range(4):
        disc(422, "steel", (x + 0.026 * i, 0, 0.65), X, 0.074, 0.016)
disc(211, "iron", (-0.542, 0, 1.234), X, 0.183, 0.049, 32)
disc(211, "silver", (-0.564, 0, 1.234), X, 0.128, 0.047, 32)
disc(211, "navy", (-0.588, 0, 1.234), X, 0.071, 0.031, 24)
for x in [-0.213, 0.077, 0.377]:
    for z in [0.985, 1.24]:
        disc(372, "copper", (x, 0, z), X, 0.062, 0.029, 16)

# Tapered final drive covers mate to the inner dished-wheel mounting pads.
for s, c in [(-1, 391), (1, 392)]:
    for group, x, h, r, dist, pad in [
        (311, -1.34, 0.717, 0.717, 0.786, 1.00672),
        (c, 1.28, 0.938, 0.938, 0.763, 1.0114),
    ]:
        p = V((x, s * pad, h))
        u = Y * s
        rod(group, "iron", (x, s * dist, h), p, 0.125 * r, 24, 0.11 * r)
        disc(group, "gun", p - u * 0.014, Y, r * 0.229, 0.032, 40)
        disc(group, "steel", p - u * 0.052, Y, r * 0.148, 0.052, 32)
        # The spigot pilots the wheel centre. Stud count and pitch match the rim nuts.
        collar(group, "steel", p + u * 0.016, Y, 0.074 * r, 0.108 * r, 0.031, 32)
        disc(group, "cast", p + u * 0.005, Y, 0.074 * r, 0.009, 32)
        disc(group, "iron", p + u * 0.013, Y, 0.051 * r, 0.017, 8)
        collar(group, "cast", p + u * 0.003, Y, 0.157 * r, 0.165 * r, 0.003, 36)
        for j in range(8 if group == 311 else 10):
            t = 2 * pi * j / (8 if group == 311 else 10)
            at = p + r * 0.201 * V((cos(t), 0, sin(t)))
            bolt(group, at - u * 0.03, -u, r * 0.018, "iron")
            disc(group, "steel", at + u * 0.025, Y, r * 0.013, 0.049, 12)
            disc(group, "cast", at + u * 0.046, Y, r * 0.014, 0.007, 12)
    for scale, h in [(0.17, 0.401), (0.144, 0.538)]:
        disc(c, "gun", (1.28, h * s, 0.938), Y, scale + 0.058, 0.038, 24)
    for i in range(8):
        a = i * pi / 4
        d = V((cos(a), 0, sin(a)))
        beam(
            c,
            "iron",
            V((1.28, 0.32 * s, 0.938)) + 0.223 * d,
            V((1.28, 0.607 * s, 0.938)) + 0.183 * d,
            0.041,
            0.036,
            0.004,
        )
        bolt(c, V((1.28, 0.573 * s, 0.938)) + 0.181 * d, Y * s)
    # Tie rod gaiter, pivot, kingpin, knuckle and cylinder mounts
    for i in range(6):
        disc(311, "cast", (-1.61, (0.357 + i * 0.019) * s, 0.713), Y, 0.059 - 0.0031 * i, 0.014, 16)
    for x, y, z in [(-1.61, 0.581, 0.713), (-1.407, 0.647, 0.716)]:
        disc(311, "gun", (x, y * s, z), Z, 0.053, 0.108, 16)
        bolt(311, (x, y * s, z + 0.055), Z, 0.027)
    disc(311, "iron", (-1.34, 0.638 * s, 0.9), Z, 0.096, 0.054, 12)
    for i in range(4):
        a = i * pi / 2 + pi / 4
        bolt(311, (-1.34 + 0.065 * cos(a), s * 0.638 + 0.065 * sin(a), 0.928), Z, 0.013)
    disc(311, "cast", (-1.34, s * 0.261, 0.717), Y, 0.186, 0.069, 12)
    for t in range(8):
        a = t * pi / 4
        bolt(311, (-1.34 + 0.16 * cos(a), 0.297 * s, 0.717 + 0.16 * sin(a)), s * Y, 0.013)
    for i in range(2):
        if s == 1:
            box(312, "iron", (-1.977 + i * 1.119, 0, 1.011), (0.117, 0.706, 0.125), 0.016)
        box(371, "cast", (0.004 + i * 0.296, 0.316 * s, 1.083), (0.211, 0.042, 0.313), 0.017)
        for dx in [-0.075, 0.075]:
            for z in [0.966, 1.189]:
                bolt(371, (0.004 + i * 0.296 + dx, 0.337 * s, z), s * Y, 0.012)
    for j in range(4):
        t = j * pi / 2
        bolt(421, (0.306 + 0.094 * cos(t), s * 0.224, 0.706 + 0.094 * sin(t)), s * Y, 0.016)
    disc(421, "gun", (0.306, s * 0.218, 0.706), Y, 0.122, 0.022)
for x in [-1.043, 0.052]:
    for t in range(6):
        a = t * pi / 3
        bolt(422, (x, 0.074 * cos(a), 0.65 + 0.074 * sin(a)), X, 0.012)
for j in range(12):
    t = j * pi / 6
    d = V((0, cos(t), sin(t)))
    box(211, "iron", V((-0.396, 0, 1.234)) + 0.338 * d, (0.202, 0.019, 0.045), 0.005, M.Rotation(t, 3, "X"))
    bolt(211, V((-0.531, 0, 1.234)) + 0.304 * d, -X, 0.014)
    beam(211, "gun", V((-0.54, 0, 1.234)) + 0.213 * d, V((-0.611, 0, 1.234)) + 0.122 * d, 0.024)
# Schematic bevel pinion and differential crown, with a separate bolted carrier.
o = V((1.28, 0, 0.938))
ring(382, "iron", o, [(-0.165, 0.25), (-0.166, 0.316), (-0.135, 0.323), (-0.102, 0.279), (-0.106, 0.245)], 64)
for j in range(41):
    t = 2 * pi * j / 41
    layers(
        382,
        "silver",
        [
            [
                o + V((r * cos(t + shift + a), y, r * sin(t + shift + a)))
                for a, y in [(-0.055, -0.145), (0.054, -0.145), (0.032, h), (-0.033, h)]
            ]
            for r, h, shift in [(0.261, -0.091, 0.013), (0.307, -0.074, -0.021), (0.327, -0.084, -0.036)]
        ],
    )
for j in range(12):
    a = pi * j / 6
    bolt(382, o + V((0.223 * cos(a), -0.166, 0.223 * sin(a))), -Y, 0.019)
    bolt(382, o + V((0.223 * cos(a), -0.105, 0.223 * sin(a))), Y, 0.012)
    box(
        382,
        "iron",
        (0.962, 0.071 * cos(a), 0.938 + 0.071 * sin(a)),
        (0.097, 0.022, 0.024),
        0,
        M.Rotation(a, 3, "X"),
    )
disc(382, "gun", (0.937, 0, 0.938), X, 0.068, 0.179)
for s in [-1, 1]:
    for y, r, w, k in [
        (0.19, 0.141, 0.124, "gun"),
        (0.243, 0.131, 0.049, "silver"),
        (0.262, 0.08, 0.035, "iron"),
    ]:
        disc(382, k, (1.28, s * y, 0.938), Y, r, w)
    for j in range(6):
        a = j * pi / 3
        bolt(382, (1.28 + 0.103 * cos(a), s * 0.27, 0.938 + 0.103 * sin(a)), s * Y, 0.012)
