"""The cemetery west of Myru street, traced by hand from the pictures of April 2018 and March 2024 (where the low sun
shows the wall by its shadow): wall, gates, drives, and every grave plot the picture lets one tell apart.

Coordinates are metres from the middle of the cemetery, x east, z south."""
import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from common import *

MID = (-1049.0, 236.7)


def at(*pts):
    return [[round(MID[0] + x, 2), round(MID[1] + z, 2)] for x, z in pts]


# the wall, gate to gate; the gates are the gaps between the pieces
WALLS = [
    at((51, -69), (56.5, -104), (62.4, -138.6), (2, -148.6), (-34, -153.6), (-38, -141.6), (-80, -148.5), (-121.4, -157),
       (-130, -104), (-137, -52), (-142, -10), (-148.6, 44), (-155, 96), (-146.5, 97)),
    at((-140.5, 98), (-100, 101), (-70, 106.6), (-50, 108.6), (-12, 116), (10, 120), (36, 123.6), (80, 128), (118, 131), (143, 131.5)),
    at((147, 119), (154, 93), (160.8, 66)),
    at((163, 57), (174, 22), (182, -3)),
    at((182, -3), (161, -23.5), (141, -41.6), (96, -51), (50.5, -61)),
]
WHITE = [WALLS[2], WALLS[3]]      # low white wall with oval openings (photos of 2023 and 2025); the rest is of high plain slabs
GATES = [at((160.8, 66), (163, 57)), at((50.5, -61), (51, -69)), at((-146.5, 97), (-140.5, 98))]   # main, north, back
AREA = Polygon([p for w in WALLS for p in w])
# drives inside, as points for data/extra_ways.json (measure_roads.py lays them on the picture)
DRIVES = {
    'x_cem1': at((182, 67), (170, 63.5), (161.5, 60), (146, 51), (130, 45), (100, 42.5), (60, 43), (30, 39), (0, 36), (-30, 33), (-50, 30), (-62, 28)),
    'x_cem2': at((159, 57), (162, 38), (166, 22), (170, 5), (169, -8), (163, -20), (150, -32), (135, -41), (110, -46), (80, -51), (55, -56), (45, -62), (38, -67), (20, -70), (0, -73),
                 (-30, -79), (-60, -85), (-90, -91), (-105, -94), (-112, -94), (-117, -90), (-118.5, -80), (-121, -50), (-126, -20), (-130, 10), (-133, 40), (-137, 60), (-142, 80), (-143.6, 98)),
    'x_cem3': at((45, -62), (62, -64)),
    'x_cem4': at((38, -67), (35, -80), (34, -95), (28, -105), (15, -113), (0, -119), (-20, -124), (-50, -131)),
}


def graves(picture, roads, solid):
    """[[x, z, angle, kind, tone], ...]. picture: Imagery of 2018; roads: [(points, width)]; solid: polygons kept free.
    The first ones are those seen, the rest are filled in.
    kind: 0 stone with a kerb, 1 metal cross, 2 concrete stele, 3 plot with a painted railing; tone: colour number."""
    step = 0.4
    x0, z0, x1, z1 = AREA.bounds
    X, Z = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step))
    c = picture.sample(X, Z)
    lum, green = c.mean(-1), c[..., 1] - np.maximum(c[..., 0], c[..., 2])
    blur = lambda a, s: ndimage.gaussian_filter(a, s / step)
    # a plot is paler or more coloured than the grass, and stands out of what is around it
    bare = blur(lum - 2.2 * np.maximum(green, 0), 0.55)
    score = bare - blur(lum - 2.2 * np.maximum(green, 0), 5.0) + 0.35 * blur(np.abs(lum - blur(lum, 1.6)), 0.9)
    texture = blur(np.abs(lum - blur(lum, 1.2)), 3.5)
    free = AREA.buffer(-1.6).difference(unary_union([LineString(p).buffer(w / 2 + 0.9) for p, w in roads if len(p) > 1] + [g.buffer(1.2) for g in solid]))
    import shapely
    ok = shapely.contains_xy(free, X, Z) & (texture > 2.6)
    top = (score == ndimage.maximum_filter(score, (3, 3))) & ok & (score > -13)
    tilt = np.radians(9.5)
    ca, sa = np.cos(tilt), np.sin(tilt)
    out, cells = [], {}
    for i, j in sorted(zip(*np.nonzero(top)), key=lambda q: -score[q]):
        x, z = float(X[i, j]), float(Z[i, j])
        u, v = x * ca + z * sa, -x * sa + z * ca                      # along a plot and along a row of plots
        key = (int(u // 3), int(v // 3))
        if any(abs(u - a) < 2.5 and abs(v - b) < 1.5 for p in (-1, 0, 1) for q in (-1, 0, 1) for a, b in cells.get((key[0] + p, key[1] + q), ())):
            continue
        cells.setdefault(key, []).append((u, v))
        r, g, b = blur_at(c, i, j)
        k = (int(x * 7.3) * 31 + int(z * 5.1) * 17) % 100 / 100
        if b > r + 4 and b > g - 6:
            kind, tone = 3, 0                                            # blue railings and crosses
        elif (r + g + b) / 3 > 120:
            kind, tone = (2, 1) if k < 0.55 else (0, 1)
        elif r > g + 10:
            kind, tone = (1, 2) if k < 0.6 else (0, 2)                   # fresh earth, flowers
        elif g > max(r, b) + 5:
            kind, tone = (3, 3) if k < 0.35 else (1, 3)
        else:
            kind, tone = (0, 4) if k < 0.6 else ((3, 4) if k < 0.8 else (1, 4))
        out.append([round(x, 1), round(z, 1), round(float(tilt) + (k - 0.5) * 0.12, 3), kind, tone])
    seen = len(out)
    # the picture shows about every third plot clearly; between them the rows go on where the ground looks the same
    rng = np.random.default_rng(3)
    c0u, c0v = MID[0] * ca + MID[1] * sa, -MID[0] * sa + MID[1] * ca
    for v in np.arange(c0v - 190, c0v + 190, 2.15):
        for u in np.arange(c0u - 190, c0u + 190, 3.1):
            a, b = u + rng.uniform(-0.3, 0.3), v + rng.uniform(-0.2, 0.2)
            x, z = a * ca - b * sa, a * sa + b * ca
            i, j = int((z - z0) / step), int((x - x0) / step)
            if not (0 <= i < ok.shape[0] and 0 <= j < ok.shape[1] and ok[i, j] and texture[i, j] > 3.4) or rng.random() < 0.18:
                continue
            key = (int(a // 3), int(b // 3))
            if any(abs(a - p) < 2.5 and abs(b - q) < 1.6 for m in (-1, 0, 1) for n in (-1, 0, 1) for p, q in cells.get((key[0] + m, key[1] + n), ())):
                continue
            cells.setdefault(key, []).append((a, b))
            out.append([round(x, 1), round(z, 1), round(float(tilt) + rng.uniform(-0.06, 0.06), 3), int(rng.choice([0, 1, 2, 3], p=[0.34, 0.3, 0.16, 0.2])), int(rng.choice([0, 1, 2, 3, 4], p=[0.18, 0.2, 0.12, 0.2, 0.3]))])
    print('grave plots seen', seen, 'filled in along the rows', len(out) - seen)
    return out


def blur_at(c, i, j):
    return c[max(i - 1, 0):i + 2, max(j - 1, 0):j + 2].mean((0, 1))
