"""Fit every building outline to its roof on the March 2023 satellite reference; writes data/buildings_fit.json.

The automatic outlines are often shorter or narrower than the roof and turned by a few degrees. Per building:
  1. direction: the angle at which the lines of ridge and eaves are sharpest when the roof is averaged along them;
  2. place and size: the rectangle that best covers the roof on the probability map of detect_sheds.py
     (data/roof_prob.png), where roofs of the neighbours count as outside. That map is about a metre too generous,
     so the size is corrected by the median surplus over all buildings;
  3. the result is kept only if the walls then lie on stronger edges of the picture than before.
Houses made of several wings are only moved and turned as a whole.

  python -I -X utf8 scripts/fit_buildings.py [preview.png]"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from shapely.strtree import STRtree
from shapely import affinity
import shapely
from common import *
from z18 import Imagery
import buildings as B

Image.MAX_IMAGE_PIXELS = None
im = Imagery('data/imagery/wayback2023')
prob = np.asarray(Image.open(ROOT / 'data/roof_prob.png')).astype(np.float32) / 255
H, W = prob.shape
sheds = [Polygon([xz(la, lo) for la, lo in r]) for r in json.loads((ROOT / 'data/sheds.json').read_text())]
foot = B.footprints(load_osm()[1]) + sheds
owner = Image.new('I', (W, H))
d = ImageDraw.Draw(owner)
for k, g in enumerate(foot):
    x, y = im.px(*np.array(g.exterior.coords).T)
    d.polygon(list(zip(x.tolist(), y.tolist())), fill=k + 1)
owner = np.asarray(owner)


def lookup(x, z, k):
    px, py = im.px(x, z)
    i, j = np.clip(py.astype(int), 0, H - 1), np.clip(px.astype(int), 0, W - 1)
    p, o = prob[i, j], owner[i, j]
    return np.where((o > 0) & (o != k + 1), 0.1, p), im.M[i, j].max(-1) > 0


def grid(l, w, n=0.42):
    return np.meshgrid(np.arange(-l, l + 0.01, n), np.arange(-w, w + 0.01, n))


def cover(q, k):
    """Roof inside the rectangle minus roof in a ring around it."""
    x, z, L, Wd, a = q
    uu, vv = grid(L / 2 + 1.3, Wd / 2 + 1.3)
    c, s = math.cos(a), math.sin(a)
    p, _ = lookup(x + uu * c - vv * s, z + uu * s + vv * c, k)
    inside = (np.abs(uu) <= L / 2) & (np.abs(vv) <= Wd / 2)
    return float(np.where(inside, p - 0.5, 0.5 - p).sum()) * 0.42 ** 2


def direction(q):
    """Angle near q's whose averaged cross profile has the sharpest lines."""
    x, z, L, Wd, a = q
    uu, vv = grid(max(L / 2 - 1.0, 2), Wd / 2 + 1.0, 0.3)
    best = []
    for da in np.radians(np.arange(-14, 14.1, 1.0)):
        c, s = math.cos(a + da), math.sin(a + da)
        lum = im.sample(x + uu * c - vv * s, z + uu * s + vv * c).mean(-1)
        best.append((np.diff(lum.mean(1)) ** 2).sum())
    best = np.array(best) * (1 - (np.arange(-14, 14.1, 1.0) / 30) ** 2)
    i = int(best.argmax())
    if 0 < i < len(best) - 1:
        l, m, r = best[i - 1:i + 2]
        return a + math.radians(i - 14 + 0.5 * (l - r) / (l - 2 * m + r - 1e-9)), best[i] / np.median(best)
    return a, 0


def edges(ring):
    """Mean brightness step across the outline, the independent check."""
    g = Polygon(ring)
    if g.exterior.length < 4:
        return 0
    n = int(g.exterior.length / 0.6)
    out = 0
    pts = np.array(g.exterior.coords)
    seg = np.diff(pts, axis=0)
    ln = np.maximum(np.hypot(*seg.T), 1e-6)
    tot = 0
    for p, v, l in zip(pts, seg, ln):
        m = max(int(l / 0.6), 1)
        t = (np.arange(m) + 0.5) / m
        c = p + v * t[:, None]
        nx = np.array([v[1], -v[0]]) / l * 0.7
        a, b = im.sample(*(c + nx).T).mean(-1), im.sample(*(c - nx).T).mean(-1)
        out += abs(np.mean(a - b)) * l
        tot += l
    return out / tot


def ring_of(q):
    x, z, L, Wd, a = q
    c, s = math.cos(a), math.sin(a)
    return [(x + u * L / 2 * c - v * Wd / 2 * s, z + u * L / 2 * s + v * Wd / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


STEPS = (1.2, 0.6, 0.3)
rough, whole = {}, {}
for k, g in enumerate(foot):
    if not 14 < g.area < 900:
        continue
    parts = B.rects(g)
    c = g.centroid
    p, ok = lookup(np.array([c.x]), np.array([c.y]), k)
    if not ok[0]:
        continue
    if len(parts) > 1:
        # several wings: shift and turn the outline as it is
        a0, sure = direction(max(parts, key=lambda q: q[2] * q[3]))
        turn = a0 - max(parts, key=lambda q: q[2] * q[3])[4] if sure > 1.6 else 0.0
        x0, z0, x1, z1 = g.buffer(9).bounds
        X, Z = np.meshgrid(np.arange(x0, x1, 0.5), np.arange(z0, z1, 0.5))
        P, _ = lookup(X, Z, k)
        t = affinity.rotate(g, turn, origin=(c.x, c.y), use_radians=True)
        best = None
        for dx in np.arange(-3, 3.1, 0.6):
            for dz in np.arange(-3, 3.1, 0.6):
                m = shapely.contains_xy(affinity.translate(t, dx, dz), X, Z)
                v = P[m].sum() - 0.02 * math.hypot(dx, dz) * m.sum()
                if best is None or v > best[0]:
                    best = (v, dx, dz)
        whole[k] = affinity.translate(t, best[1], best[2])
        continue
    q = list(parts[0])
    a, sure = direction(q)
    if sure > 1.6:
        q[4] = a
    v = cover(q, k)
    for st in STEPS:
        for _ in range(7):
            moved = False
            c_, s_ = math.cos(q[4]), math.sin(q[4])
            for e in ((c_ * st, s_ * st, 0, 0), (-c_ * st, -s_ * st, 0, 0), (-s_ * st, c_ * st, 0, 0), (s_ * st, -c_ * st, 0, 0),
                      (c_ * st / 2, s_ * st / 2, st, 0), (-c_ * st / 2, -s_ * st / 2, st, 0), (c_ * st / 2, s_ * st / 2, -st, 0), (-c_ * st / 2, -s_ * st / 2, -st, 0),
                      (-s_ * st / 2, c_ * st / 2, 0, st), (s_ * st / 2, -c_ * st / 2, 0, st), (-s_ * st / 2, c_ * st / 2, 0, -st), (s_ * st / 2, -c_ * st / 2, 0, -st)):
                t = [q[0] + e[0], q[1] + e[1], q[2] + e[2], q[3] + e[3], q[4]]
                if t[2] < 3.5 or t[3] < 3:
                    continue
                n = cover(t, k)
                if n > v + 0.05:
                    q, v, moved = t, n, True
            if not moved:
                break
    rough[k] = (parts[0], q)

dl = float(np.median([q[2] - p[2] for p, q in rough.values()]))
dw = float(np.median([q[3] - p[3] for p, q in rough.values()]))
print('surplus of the map, metres:', round(dl, 2), round(dw, 2))
out, stat = {}, []
for k, (p, q) in rough.items():
    q = [q[0], q[1], max(q[2] - dl * 0.8, 3), max(q[3] - dw * 0.8, 2.6), q[4]]
    shift = math.hypot(q[0] - p[0], q[1] - p[1])
    a, b = edges(ring_of(p)), edges(ring_of(q))
    good = b > a * 0.97 and shift < 7 and q[2] * q[3] < 3.2 * p[2] * p[3] and q[2] * q[3] > 0.45 * p[2] * p[3]
    stat.append((a, b, shift, q[2] - p[2], q[3] - p[3], math.degrees(q[4] - p[4]), good))
    if good:
        out[k] = ring_of(q)
for k, g in whole.items():
    a, b = edges(foot[k].exterior.coords), edges(g.exterior.coords)
    if b > a:
        out[k] = list(g.exterior.coords)[:-1]
A = np.array(stat, float)
print('single', len(stat), 'changed', int(A[:, 6].sum()), '| wings', len(whole), 'changed', len(out) - int(A[:, 6].sum()))
print('brightness step at the walls, median before/after:', np.median(A[:, 0]).round(1), np.median(np.where(A[:, 6] > 0, A[:, 1], A[:, 0])).round(1))
print('shift m, percentiles 50/90:', np.percentile(A[A[:, 6] > 0, 2], [50, 90]).round(2), 'turn deg 10/50/90', np.percentile(A[A[:, 6] > 0, 5], [10, 50, 90]).round(1))

# no two fitted outlines may run into each other: the smaller one gives way
new = [Polygon(out[k]) if k in out else g for k, g in enumerate(foot)]
tree, back = STRtree(new), set()
for k, g in enumerate(new):
    for j in tree.query(g):
        if j <= k:
            continue
        o = g.intersection(new[j]).area
        if o > 0.12 * min(g.area, new[j].area) and o > foot[k].intersection(foot[j]).area + 1:
            back.add(k if g.area < new[j].area else j)
for k in back:
    out.pop(int(k), None)
print('put back because of overlaps', len(back))
data = [[round(foot[k].centroid.x, 1), round(foot[k].centroid.y, 1), [[round(float(a), 2), round(float(b), 2)] for a, b in r]] for k, r in out.items()]
(ROOT / 'data/buildings_fit.json').write_text(json.dumps(data, separators=(',', ':')))

if len(sys.argv) > 1:
    rng = np.random.default_rng(4)
    big = [k for k in out if k in rough]
    T, half = 250, 20
    sheet = Image.new('RGB', (8 * T, 5 * T))
    for n, k in enumerate(rng.choice(big, 40, replace=False)):
        c = foot[k].centroid
        X, Z = np.meshgrid(c.x - half + (np.arange(T) + .5) * 2 * half / T, c.y - half + (np.arange(T) + .5) * 2 * half / T)
        pic = Image.fromarray(np.clip(im.sample(X, Z), 0, 255).astype(np.uint8))
        dr = ImageDraw.Draw(pic)
        for r, col in ((ring_of(rough[k][0]), (0, 255, 255)), (out[k], (255, 60, 255))):
            dr.line([((x - c.x + half) * T / 2 / half, (z - c.y + half) * T / 2 / half) for x, z in r + r[:1]], fill=col, width=1)
        sheet.paste(pic, (n % 8 * T, n // 8 * T))
    sheet.save(sys.argv[1])
