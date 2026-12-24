"""Building footprints -> oriented rectangles with type, height and colours."""
import json, math
import numpy as np
from shapely.geometry import Polygon, Point
from shapely import affinity
from shapely.strtree import STRtree
from common import *


def raw_footprints(ways):
    osm = []
    for wid, t, pts in ways:
        if 'building' in t and len(pts) > 3:
            g = Polygon(pts).buffer(0)
            if g.geom_type == 'Polygon' and g.area > 6:
                osm.append(g)
    tree = STRtree(osm)
    out = list(osm)
    for f in json.load(open(ROOT / 'data/ms/buildings.json')):
        g = Polygon([xz(la, lo) for lo, la in f['geometry']['coordinates'][0]]).buffer(0)
        if g.geom_type != 'Polygon' or g.area < 10:
            continue
        if any(osm[i].intersection(g).area > 0.3 * min(g.area, osm[i].area) for i in tree.query(g)):
            continue
        x, z = g.centroid.x, g.centroid.y
        if X0 < x < X1 and Z0 < z < Z1:
            out.append(g)
    return out


def footprints(ways):
    """Outlines as delivered; fitted() replaces them by the corrected ones."""
    return raw_footprints(ways)


def fitted(outlines):
    """Swap every outline that fit_buildings.py moved onto its roof for the corrected one."""
    path = ROOT / 'data/buildings_fit.json'
    if not path.exists():
        return outlines
    better = {(x, z): Polygon(ring).buffer(0) for x, z, ring in json.loads(path.read_text())}
    return [better.get((round(g.centroid.x, 1), round(g.centroid.y, 1)), g) for g in outlines]


def _largest_rect(grid):
    h, w = grid.shape
    heights = [0] * w
    best = (0, 0, 0, 0, 0)
    for j in range(h):
        for i in range(w):
            heights[i] = heights[i] + 1 if grid[j, i] else 0
        stack = []
        for i in range(w + 1):
            cur = heights[i] if i < w else 0
            start = i
            while stack and stack[-1][1] >= cur:
                s, ht = stack.pop()
                if ht * (i - s) > best[0]:
                    best = (ht * (i - s), s, j - ht + 1, i - s, ht)
                start = s
            stack.append((start, cur))
    return best


def rects(g):
    """Cover a footprint with 1-3 rectangles (cx, cz, length, width, angle)."""
    mrr = g.minimum_rotated_rectangle
    c = list(mrr.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1])
    e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    long_e = e1 if l1 >= l2 else e2
    ang = math.atan2(long_e[1], long_e[0])
    L, W = max(l1, l2), min(l1, l2)
    ratio = g.area / max(mrr.area, 1e-6)
    if ratio > 0.78 or g.area < 70:
        k = math.sqrt(min(1.0, ratio * 1.06))
        return [(mrr.centroid.x, mrr.centroid.y, L * k, W * k, ang)]
    o = mrr.centroid
    r = affinity.rotate(g, -ang, origin=o, use_radians=True)
    x0, z0, x1, z1 = r.bounds
    cell = 1.0
    nx, nz = int((x1 - x0) / cell) + 1, int((z1 - z0) / cell) + 1
    import shapely
    xs = x0 + (np.arange(nx) + 0.5) * cell
    zs = z0 + (np.arange(nz) + 0.5) * cell
    X, Z = np.meshgrid(xs, zs)
    grid = shapely.contains_xy(r, X, Z)
    total = grid.sum()
    out = []
    for _ in range(3):
        area, i, j, w, h = _largest_rect(grid)
        if area < 12 or (out and area < total * 0.12):
            break
        grid[j:j + h, i:i + w] = False
        cx, cz = x0 + (i + w / 2) * cell, z0 + (j + h / 2) * cell
        p = affinity.rotate(Point(cx, cz), ang, origin=o, use_radians=True)
        a, ww, hh = ang, w * cell, h * cell
        if hh > ww:
            ww, hh, a = hh, ww, ang + math.pi / 2
        out.append((p.x, p.y, ww, hh, a))
    return out or [(mrr.centroid.x, mrr.centroid.y, L * 0.8, W * 0.8, ang)]


def join(parts):
    """Make the wings of an L- or T-shaped house run into its main body, so that the roofs meet in a valley
    instead of two separate boxes standing side by side. parts: rects() output, the main body first."""
    if len(parts) < 2:
        return parts
    cx, cz, L, W, ang = parts[0]
    c, s = math.cos(ang), math.sin(ang)
    out = [parts[0]]
    for part in parts[1:]:
        px, pz, l, w, a = part
        u, v = (px - cx) * c + (pz - cz) * s, -(px - cx) * s + (pz - cz) * c     # in the frame of the main body
        ca, sa = abs(math.cos(a - ang)), abs(math.sin(a - ang))
        hu, hv = (l * ca + w * sa) / 2, (l * sa + w * ca) / 2                       # half sizes in that frame
        side = 1 if v >= 0 else -1
        near, far = abs(v) - hv, abs(v) + hv
        # a wing: beside the main body, touching it, and sticking out far enough to carry its own ridge
        if abs(v) > W / 2 - 0.3 and near < W / 2 + 1.6 and far - W / 2 >= 2.0 and abs(u) < L / 2 and far >= 1.3 * hu:
            mid = side * far / 2
            out.append((cx + u * c - mid * s, cz + u * s + mid * c, far, 2 * hu, ang + math.pi / 2 * side))
        else:
            out.append(part)
    return out


# painted or galvanised sheet at fixed places (web/src/houses.js, METAL_ROOFS); the other places hold the greys and
# browns of asbestos-cement slate, filled in by roof_tones() from the picture
METAL = {4: '#a8433a', 5: '#7a3238', 6: '#3f8f7c', 7: '#4a76a8', 8: '#d5d8d6', 12: '#5f4238', 13: '#44644c', 14: '#b4babd',
         15: '#b8643c', 16: '#55585c'}
ROOFS = [METAL.get(k, '#8f8c82') for k in range(31)]
WALLS = ['#f1ede2', '#e9e1cc', '#f5f3ec', '#cfdde2', '#e8d9a8', '#d8d4ca', '#e3c6b0', '#c9d8c2', '#b9b3a6']


def roof_tones(images, outlines):
    """Palette index of every roof from its real colour (March 2023 picture, sunlit slope); fills the slate part of ROOFS."""
    import shapely
    tones = np.full((len(outlines), 3), np.nan)
    for k, g in enumerate(outlines):
        inner = g.buffer(-0.9)
        inner = g if inner.is_empty else inner
        x0, z0, x1, z1 = inner.bounds
        X, Z = np.meshgrid(np.arange(x0, x1 + 0.4, 0.45), np.arange(z0, z1 + 0.4, 0.45))
        m = shapely.contains_xy(inner, X, Z)
        if m.sum() < 4:
            continue
        for im in images:
            c = im.sample(X[m], Z[m])
            if (c.max(1) > 0).mean() > 0.95:
                # trees over the roof are left out, then the brighter half is the slope in the sun
                c = c[(c[:, 1] < c[:, 0] + 7) | (c[:, 1] < c[:, 2] + 12)]
                if len(c) > 3:
                    lum = c.mean(1)
                    tones[k] = np.median(c[lum >= np.median(lum)], axis=0)
                break
    ok = ~np.isnan(tones[:, 0])
    base = np.median(tones[ok], axis=0)                      # most roofs are weathered slate: that is the grey point
    t = np.where(ok[:, None], tones, base) * (np.array([150, 144, 132]) / base)
    hi, lo = t.max(1), t.min(1)
    sat = (hi - lo) / np.maximum(hi, 1)
    r, g_, b = t.T
    index = np.full(len(t), -1)
    red = (r >= g_) & (r >= b) & (sat > 0.3) & (g_ - b < 0.45 * (r - b))
    index[red & (hi > 120)] = 4
    index[red & (hi <= 120)] = 5
    index[(r > g_ * 1.22) & (g_ > b * 1.12) & (sat > 0.42) & (index < 0) & (hi > 135)] = 15
    index[(r > g_ * 1.12) & (sat > 0.22) & (hi <= 105) & (index < 0)] = 12
    index[(b > r * 1.18) & (b >= g_ * 0.97) & (index < 0)] = 7
    index[(g_ > r * 1.16) & (b > r * 1.0) & (index < 0)] = 6
    index[(g_ > r * 1.12) & (g_ > b * 1.05) & (hi < 125) & (index < 0)] = 13
    index[(t.mean(1) > 205) & (index < 0)] = 8
    index[(t.mean(1) > 182) & (sat < 0.12) & (index < 0)] = 14
    index[(t.mean(1) < 72) & (sat < 0.2) & (index < 0)] = 16
    slate = index < 0
    places = [k for k in range(31) if k not in METAL]
    pts = np.clip(t[slate], 70, 205)
    centres = pts[np.linspace(0, len(pts) - 1, len(places)).astype(int)].copy()
    for _ in range(25):
        near = ((pts[:, None] - centres[None]) ** 2).sum(-1).argmin(1)
        for c in range(len(centres)):
            if (near == c).any():
                centres[c] = pts[near == c].mean(0)
    for place, c in zip(places, centres):
        ROOFS[place] = '#%02x%02x%02x' % tuple(int(v) for v in c * 0.6 + np.array([150, 144, 132]) * 0.4 * (c.mean() / 142))
    index[slate] = np.array(places)[near]
    print('roofs: slate', int(slate.sum()), 'sheet', {METAL[k]: int((index == k).sum()) for k in METAL if (index == k).any()})
    return index
