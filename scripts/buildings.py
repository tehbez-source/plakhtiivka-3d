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


# ---------------------------------------------------------------- roofs traced on the satellite reference
# A part is one simple roof: dict(x, z: middle; L, W: size over the eaves, L along the ridge; ang; roof: 0 two slopes,
# 1 four, 2 one, 4 walls without a roof; now: 1 when its colour is to be taken from the 2024 picture).
GABLE, HIP, MONO, RUIN = 0, 1, 2, 4
KINDS = {'gable': GABLE, 'hip': HIP, 'mono': MONO, 'ruin': RUIN}


def poly(p, grow=0.0):
    c, s = math.cos(p['ang']), math.sin(p['ang'])
    l, w = p['L'] / 2 + grow, p['W'] / 2 + grow
    return Polygon([(p['x'] + u * l * c - v * w * s, p['z'] + u * l * s + v * w * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def from_ring(ring, kind, **more):
    """Part from four corners in order, the first edge along the ridge."""
    r = np.array(ring[:4], float)
    m = r.mean(0)
    u, v = (r[1] - r[0] + r[2] - r[3]) / 2, (r[3] - r[0] + r[2] - r[1]) / 2
    return dict(x=float(m[0]), z=float(m[1]), L=float(np.hypot(*u)), W=float(np.hypot(*v)), ang=math.atan2(u[1], u[0]), roof=KINDS[kind], now=0, **more)


def load_parts(refined=True, checked=True):
    """Roofs of fit_buildings.py with the hand corrections of data/buildings_manual.json on top:
      {"remove": [{"at": [x, z], "why": ".."}],                     the outline that covers the point (half a metre of tolerance)
       "add": [{"ring": [[x, z] * 4], "roof": "gable|hip|mono|ruin", "now": 0|1, "why": ".."}],   first edge along the ridge;
                                                                     automatic outlines lying mostly under it are dropped
       "recolour": [[x, z], [x, z, "#hex"], ..]}                     take the colour from the 2024 picture, or this paint where
                                                                     that picture shows it too washed out"""
    parts = [dict(zip(('x', 'z', 'L', 'W', 'ang', 'roof', 'now'), q)) for q in json.loads((ROOT / 'data/buildings_fit.json').read_text())]
    path = ROOT / 'data/buildings_manual.json'
    man = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    polys = [poly(p) for p in parts]
    tree, gone, lost = STRtree(polys), set(), []

    def at(pt):
        near = [(polys[k].distance(pt), pt.distance(polys[k].centroid), int(k)) for k in tree.query(pt.buffer(1)) if int(k) not in gone]
        return min(near)[2] if near and min(near)[0] < 0.5 else None
    for r in man.get('remove', []):
        k = at(Point(r['at']))
        if k is None:
            lost.append(r['at'])
        else:
            gone.add(k)
    for q in man.get('recolour', []):
        k = at(Point(q[:2]))
        if k is not None:
            parts[k]['now'] = 1
            if len(q) > 2:
                parts[k]['paint'] = q[2]
    # what the check by squares confirmed (check_roofs.py): parts next to the automatic ones, they replace nothing
    path = ROOT / 'data/buildings_seen.json'
    seen = json.loads(path.read_text(encoding='utf-8')) if path.exists() and checked else {}
    for r in seen.get('remove', []):
        k = at(Point(r))
        if k is not None and not parts[k].get('now'):
            gone.add(k)
    extra = [dict(x=q['x'], z=q['z'], L=q['L'], W=q['W'], ang=q['ang'], roof=KINDS[q['roof']], now=0, seen=1) for q in seen.get('add', [])]
    added = []
    for a in man.get('add', []):
        p = from_ring(a['ring'], a.get('roof', 'gable'), hand=1)
        p['now'] = a.get('now', 0)
        if 'paint' in a:
            p['paint'] = a['paint']
        g = poly(p)
        gone |= {int(k) for k in tree.query(g) if polys[k].intersection(g).area > 0.4 * min(polys[k].area, g.area)}
        added.append(p)
    print('building parts: automatic', len(parts), 'taken out or replaced by hand', len(gone), 'put in by hand', len(added), 'corrections without a target', len(lost))
    hand = [poly(p) for p in added]
    parts = [p for k, p in enumerate(parts) if k not in gone] + [p for p in extra if not any(g.intersection(poly(p)).area > 0.3 * p['L'] * p['W'] for g in hand)]
    if refined:
        import refine_roofs
        from z18 import Imagery
        parts = refine_roofs.refine(parts, Imagery('data/imagery/wayback2023'))
    return parts + added


def tidy(parts):
    """Make the roofs of one house fit together: neighbours get one direction, wings run into the ridge of the main body,
    parts in one line share their seam, whatever still overlaps is trimmed at the smaller one.
    Adds tie (1, 2: the -u, +u end runs into another part; 4: a wing or annex), group and lean (index of the house a
    lean-to stands against) to the parts."""
    quarter = math.pi / 2
    order = sorted(parts, key=lambda p: (-p.get('hand', 0), -p['L'] * p['W']))
    for p in order:
        p.update(tie=0, lean=None, first=p['L'] * p['W'])
    polys = [poly(p, 0.4) for p in order]
    tree = STRtree(polys)
    near = [sorted(int(k) for k in tree.query(g, predicate='intersects')) for g in polys]
    for i, p in enumerate(order):                               # one direction for what touches
        for k in near[i]:
            if k < i and (not p.get('hand') or p['L'] * p['W'] < 0.5 * order[k]['L'] * order[k]['W']):
                d = (order[k]['ang'] - p['ang'] + quarter / 2) % quarter - quarter / 2
                if abs(d) < math.radians(7):
                    p['ang'] += d
                    break
    placed = []

    for i, p in enumerate(order):
        alive = True
        for k in near[i]:
            if k >= i or not order[k].get('kept'):
                continue
            q = order[k]
            area = p['L'] * p['W']
            c, s = math.cos(q['ang']), math.sin(q['ang'])
            turn = p['ang'] - q['ang']
            d = (turn + quarter / 2) % quarter - quarter / 2
            if abs(d) < 0.01:
                perp = abs(math.sin(turn)) > 0.7
                dx, dz = p['x'] - q['x'], p['z'] - q['z']
                pu, pv = dx * c + dz * s, -dx * s + dz * c
                hu, hv = (p['W'], p['L']) if perp else (p['L'], p['W'])
                u0, u1, v0, v1 = pu - hu / 2, pu + hu / 2, pv - hv / 2, pv + hv / 2
                l, w = q['L'] / 2, q['W'] / 2
                ou, ov = min(u1, l) - max(u0, -l), min(v1, w) - max(v0, -w)
                if ou < 0.3 and ov < 0.3 or min(ou, ov) < -0.8:
                    continue
                pitched = p['roof'] in (GABLE, HIP) and q['roof'] in (GABLE, HIP)
                crossing = p.get('hand') and perp and pitched and ov <= ou
                if min(ou, hu) * min(ov, hv) > 0.6 * area and ou > 0 and ov > 0 and not crossing:
                    alive = False
                    break
                if ov <= ou:                                     # beside the long side of q
                    side = 1 if pv > 0 else -1
                    out = v1 - w if side > 0 else -w - v0
                    if perp and pitched and hu <= 1.5 * q['W'] and ou > 0.85 * hu and out > 1.5:
                        if hu > q['W']:                           # its ridge must not stand above that of the main body
                            p['span'] = q['W']
                        q['roof'], p['roof'] = GABLE, GABLE
                        v0, v1 = (0.0, v1) if side > 0 else (v0, 0.0)
                        inward = -side * math.sin(turn)           # does +L of p point back into q?
                        p['tie'] |= (2 if inward > 0 else 1) | 4
                        p['hidden'] = w * (1 if inward > 0 else -1)   # this much of it lies under the roof of q
                    else:
                        v0, v1 = (w, v1) if side > 0 else (v0, -w)
                        if p['roof'] == MONO and ou > 0.6 * hu:
                            p['lean'] = q
                            if not perp:                           # the high side of a lean-to is at the wall
                                p['high'] = (q['x'], q['z'])
                else:                                             # beyond an end of q
                    side = 1 if pu > 0 else -1
                    if perp and pitched and q['W'] <= 1.03 * p['W'] and ov > 0.85 * q['W'] and not q.get('hand'):
                        q['roof'], p['roof'] = GABLE, GABLE         # q itself runs into the side of p
                        lo, hi = sorted((-side * l, pu))
                        if hi - lo > 3 and not q['tie'] & (2 if side > 0 else 1):
                            q['x'] += (lo + hi) / 2 * c
                            q['z'] += (lo + hi) / 2 * s
                            q['L'] = hi - lo
                            q['tie'] |= 2 if side > 0 else 1
                            continue
                    u0, u1 = (l, u1) if side > 0 else (u0, -l)
                    if not perp and p['roof'] == q['roof'] and pitched and abs(hv - q['W']) < 1.0 and abs(pv) < 0.7:
                        v0, v1 = -w, w                             # one long roof in two pieces
                        q['roof'] = p['roof'] = GABLE
                        q['tie'] |= 2 if side > 0 else 1
                        p['tie'] |= (1 if side > 0 else 2) if math.cos(turn) > 0 else (2 if side > 0 else 1)
                        p['line'] = q
                nu, nv = u1 - u0, v1 - v0
                if nu < 1.8 or nv < 1.8:
                    alive = False
                    break
                pu, pv = (u0 + u1) / 2, (v0 + v1) / 2
                p['x'], p['z'] = q['x'] + pu * c - pv * s, q['z'] + pu * s + pv * c
                p['L'], p['W'] = (nv, nu) if perp else (nu, nv)
            else:                                                 # turned against each other: cut off as little as possible
                for _ in range(3):
                    inter = poly(p).intersection(poly(q))
                    if inter.area < 0.25:
                        break
                    if inter.area > 0.5 * p['L'] * p['W']:
                        alive = False
                        break
                    pts = np.array(inter.convex_hull.exterior.coords) - [p['x'], p['z']]
                    ca, sa = math.cos(p['ang']), math.sin(p['ang'])
                    u, v = pts @ [ca, sa], pts @ [-sa, ca]
                    cuts = [(p['L'] / 2 - u.min(), 0, 1), (u.max() + p['L'] / 2, 0, -1), (p['W'] / 2 - v.min(), 1, 1), (v.max() + p['W'] / 2, 1, -1)]
                    cut, axis, sign = min(cuts, key=lambda t: t[0] * (p['W'] if t[1] == 0 else p['L']))
                    if axis == 0:
                        p['x'] -= sign * cut / 2 * ca
                        p['z'] -= sign * cut / 2 * sa
                        p['L'] -= cut
                    else:
                        p['x'] += sign * cut / 2 * sa
                        p['z'] -= sign * cut / 2 * ca
                        p['W'] -= cut
                    if min(p['L'], p['W']) < 1.8:
                        alive = False
                        break
            if not alive:
                break
        if alive and p['L'] * p['W'] > 0.45 * p['first']:
            p['kept'] = True
            placed.append(p)
    # what touches stands on one floor level
    polys = [poly(p, 0.15) for p in placed]
    tree, group = STRtree(polys), list(range(len(placed)))

    def top(k):
        while group[k] != k:
            k = group[k]
        return k
    for i, g in enumerate(polys):
        for k in tree.query(g, predicate='intersects'):
            a, b = top(i), top(int(k))
            if a != b:
                group[max(a, b)] = min(a, b)
    for i, p in enumerate(placed):
        p['group'] = top(i)
    return placed


# painted or galvanised sheet at fixed places and from 64 on (web/src/houses.js, metalRoof); the other places hold the
# greys and browns of asbestos-cement slate. roof_tones() fills them from the picture
METAL = {4: '#a8433a', 5: '#7a3238', 6: '#3f8f7c', 7: '#4a76a8', 8: '#d5d8d6', 12: '#5f4238', 13: '#44644c', 14: '#b4babd',
         15: '#b8643c', 16: '#55585c'}
SLATE = [k for k in range(56) if k not in METAL]
ROOFS = [METAL.get(k, '#8f8c82') for k in range(64)]
is_metal = lambda k: k in METAL or k >= 64
WALLS = ['#f1ede2', '#e9e1cc', '#f5f3ec', '#cfdde2', '#e8d9a8', '#d8d4ca', '#e3c6b0', '#c9d8c2', '#b9b3a6']
LEAN24 = (0.8, 2.8)                                             # roofs of one storey on the 2024 picture lie this far off


def kmeans(pts, n, rounds=25):
    n = min(n, len(pts))
    centres = pts[np.argsort(pts.sum(1))[np.linspace(0, len(pts) - 1, n).astype(int)]].astype(float)
    for _ in range(rounds):
        near = ((pts[:, None] - centres[None]) ** 2).sum(-1).argmin(1)
        for c in range(n):
            if (near == c).any():
                centres[c] = pts[near == c].mean(0)
    return centres, near


def sample_roof(p, im, off=(0.0, 0.0)):
    """Colours of the slope in the sun: (median colour, positions along the ridge, colours there)."""
    c, s = math.cos(p['ang']), math.sin(p['ang'])
    l, w = max(p['L'] / 2 - 0.7, 0.5), max(p['W'] / 2 - 0.7, 0.4)
    U, V = np.meshgrid(np.arange(-l, l + 0.01, 0.4), np.arange(-w, w + 0.01, 0.4))
    col = im.sample(p['x'] + off[0] + U * c - V * s, p['z'] + off[1] + U * s + V * c)
    if (col.max(-1) > 0).mean() < 0.95:
        return None
    if p.get('hidden'):                                         # of a wing only what stands out of the house
        seen = U < p['L'] / 2 - p['hidden'] if p['hidden'] > 0 else U > -p['L'] / 2 - p['hidden']
        if seen.sum() > 12:
            U, V, col = U[:, seen[0]], V[:, seen[0]], col[:, seen[0]]
    bare = (col[..., 1] < col[..., 0] + 7) | (col[..., 1] < col[..., 2] + 12)          # not a tree over the roof
    if bare.sum() < 4:
        return None
    best = None
    halves = [V > 0.35, V < -0.35] if p['roof'] in (GABLE, HIP) and p['W'] > 3 else [np.ones(V.shape, bool)]
    for m in halves:
        m = m & bare
        if m.sum() >= 4:
            t = np.median(col[m], axis=0)
            if best is None or t.sum() > best[0].sum():
                best = (t, U[m], col[m])
    return best


def classify(t):
    """Palette place of sheet roofs by colour (grey point at 150, 144, 132), -1: slate."""
    hi, lo = t.max(1), t.min(1)
    sat = (hi - lo) / np.maximum(hi, 1)
    r, g_, b = t.T
    index = np.full(len(t), -1)
    red = (r >= g_) & (r >= b) & (sat > 0.3) & (g_ - b < 0.45 * (r - b))
    red |= (r > 1.2 * g_) & (r > 1.2 * b) & (g_ < 1.12 * b)                                # weathered dark red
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
    return index


def like_2018(pairs):
    """Turns a roof colour of the 2024 picture into that of 2018, learnt from (2018, 2024) pairs of unchanged roofs: a
    straight line per channel, then more saturation, because painted sheet looks washed out in 2024."""
    a, b = np.array([p[0] for p in pairs]), np.array([p[1] for p in pairs])
    lines = []
    for ch in range(3):
        k, m, keep = 1.0, 0.0, np.ones(len(a), bool)
        for _ in range(6):
            k, m = np.polyfit(b[keep, ch], a[keep, ch], 1)
            e = np.abs(b[:, ch] * k + m - a[:, ch])
            keep = e < max(2 * np.median(e), 6)
        lines.append((k, m))
    grey = np.median(a, axis=0) / np.median(a, axis=0).mean()
    line = lambda c: np.stack([np.asarray(c, float)[..., ch] * lines[ch][0] + lines[ch][1] for ch in range(3)], -1)
    off = lambda c: c - c.mean(-1, keepdims=True) * grey           # how far from the grey of slate
    da, db = np.abs(off(a)).max(1), np.abs(off(line(b))).max(1)
    strong = (da > 35) & (db > 8)
    gain = float(np.clip(np.median(da[strong] / db[strong]), 1, 3)) if strong.sum() > 5 else 1.0
    print('2024 colours: saturation raised', round(gain, 2), 'times, from', int(strong.sum()), 'roofs')

    def turn(c):
        c = line(c)
        d = off(c)
        k = np.clip((np.abs(d).max(-1, keepdims=True) - 10) / 14, 0, 1)
        return np.clip(c + d * k * (gain - 1), 0, 255)
    return turn


def roof_tones(parts, im18, im24):
    """Gives every part its palette places: rc, and (split, rc2) where the covering changes along the ridge."""
    first = [sample_roof(p, im18) for p in parts]
    later = [sample_roof(p, im24, LEAN24) for p in parts]
    to18 = like_2018([(a[0], b[0]) for a, b, p in zip(first, later, parts) if a and b and not p.get('now')])
    rows = []                                                   # (part, 0 whole or 1, 2 of the halves, colour)
    for k, p in enumerate(parts):
        use, conv = (first[k], lambda c: c)
        if later[k] is not None and (p.get('now') or use is None):
            use, conv = later[k], to18
        p['split'] = None
        if use is None:
            continue
        t, u, col = use
        cut = None
        if p['L'] > 7 and p['roof'] in (GABLE, MONO) and len(u) > 40:
            best = 0
            for at in np.arange(-p['L'] / 2 + 2.8, p['L'] / 2 - 2.7, 0.4):
                m = u < at
                if min(m.sum(), (~m).sum()) < 14:
                    continue
                a, b = np.median(col[m], 0), np.median(col[~m], 0)
                noise = (np.abs(col[m] - a).mean() + np.abs(col[~m] - b).mean()) / 2
                d = np.abs(a - b).mean()
                fit = np.abs(col[m] - a).mean(1).sum() + np.abs(col[~m] - b).mean(1).sum()
                if d > 24 and d > 2.4 * noise and (cut is None or fit < best):
                    best, cut = fit, (float(at), a, b)
        if cut:
            p['split'] = cut[0]
            rows += [(k, 1, conv(cut[1])), (k, 2, conv(cut[2]))]
        else:
            rows.append((k, 0, conv(t)))
    raw = np.array([r[2] for r in rows])
    base = np.median(raw, axis=0)                               # most roofs are weathered slate: that is the grey point
    t = raw * (np.array([150, 144, 132]) / base)
    index = classify(t)
    slate = index < 0
    centres, near = kmeans(np.clip(t[slate], 60, 212), len(SLATE))
    for place, c in zip(SLATE, centres):
        ROOFS[place] = '#%02x%02x%02x' % tuple(int(min(v, 235)) for v in (c * 0.72 + np.array([150, 144, 132]) * 0.28 * (c.mean() / 142)) * 1.1)   # four inspectors found the slate too dark
    place = index.copy()
    place[slate] = np.array(SLATE)[near]
    for m, hex_ in METAL.items():                               # three shades of every kind of sheet, as measured
        sel = np.nonzero(index == m)[0]
        if len(sel) >= 6:
            fixed = np.array([int(hex_[i:i + 2], 16) for i in (1, 3, 5)])
            centres, near = kmeans(np.clip(t[sel], 25, 235), 3)
            for c in range(len(centres)):
                ROOFS.append('#%02x%02x%02x' % tuple(int(v) for v in centres[c] * 0.5 + fixed * 0.5))
            place[sel] = len(ROOFS) - len(centres) + near
    for (k, half, _), q in zip(rows, place):
        parts[k]['rc' if half < 2 else 'rc2'] = int(q)
    for p in parts:
        p.setdefault('rc', SLATE[len(SLATE) // 2])
        if p.get('paint') == 'slate':                           # looks like sheet in one of the pictures, is slate
            p['rc'], p['split'] = SLATE[int(p['x'] * 7 + p['z']) % len(SLATE)], None
        elif 'paint' in p:
            if p['paint'] not in ROOFS[64:]:
                ROOFS.append(p['paint'])
            p['rc'], p['split'] = 64 + ROOFS[64:].index(p['paint']), None
        if p['split'] is not None and p['rc'] == p['rc2']:
            p['split'] = None
    print('roofs: slate', int(slate.sum()), 'sheet', {METAL[k]: int((index == k).sum()) for k in METAL if (index == k).any()},
          'in two colours', sum(p['split'] is not None for p in parts))
