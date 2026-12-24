"""Measure every road on the satellite references and write data/roads_measured.json.

Per OpenStreetMap way: the centre line moved onto the visible road, its width every few metres,
and the driveways that cross the verge to the yards. Run after fetch_wayback.py; build.py reads the result."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from common import *
from ground import Sampler
from roadmeasure import Measure, bareness, frame, rolling
import roadfit
import streets

ntags, ways = load_osm()
near = Polygon(boundary()).buffer(120)
highways = [(w, t['highway'], p) for w, t, p in ways if t.get('highway') and len(p) > 1]
first = roadfit.fit(Sampler(), [p for _, _, p in highways], lambda x, z: near.contains(Point(x, z)))
m = Measure()

inside = {w for w, _, p in highways if LineString(p).intersects(near)}
line = {w: (m.centre(f) if w in inside else f) for (w, _, _), f in zip(highways, first)}

old = json.loads((ROOT / 'data/roads_measured.json').read_text(encoding='utf-8')) if (ROOT / 'data/roads_measured.json').exists() else {}
for w in inside:
    known = [q[2] for q in old[w]['p']] if w in old else [4.5]
    for _ in range(2):
        line[w] = m.refine(line[w], float(np.median(known)), pins=streets.PINS.get(w, ()))

# ways that met in OpenStreetMap must still meet: pull each such end onto the road it joined
original = {w: LineString(p) for w, _, p in highways}
for w, _, p in highways:
    for end in (0, -1):
        e = Point(p[end])
        others = [o for o, g in original.items() if o != w and g.distance(e) < 1.5]
        if not others:
            continue
        cur = Point(line[w][end])
        target = min((LineString(line[o]) for o in others), key=cur.distance)
        q = target.interpolate(target.project(cur))
        shift = (q.x - cur.x, q.y - cur.y)
        if np.hypot(*shift) > 14:
            continue
        pts = line[w]
        ls = LineString(pts)
        out = []
        for x, z in pts:
            d = ls.project(Point(x, z))
            d = d if end == 0 else ls.length - d
            k = max(0.0, 1 - d / 24)
            out.append((x + shift[0] * k, z + shift[1] * k))
        out[end] = (q.x, q.y)
        line[w] = out


def driveways(pts, width):
    """Bare strips that leave the road across the verge: entrances to the yards."""
    s, p, nrm = frame(pts, 0.6)
    found = []
    offs = np.arange(0.0, 13.0, 0.4)
    for side in (-1, 1):
        # profiles from the centre outwards, one per station, in both images
        a = p[None] + nrm[None] * (side * offs)[:, None, None]
        first_k = np.searchsorted(offs, width / 2 + 1.4)
        score, probe, cut = None, None, None
        for im in m.images:
            sc = bareness(im.sample(a[..., 0], a[..., 1])).T                    # stations x offsets
            road = sc[:, offs <= 1.2].mean(1)
            verge = rolling(np.percentile(sc[:, (offs > 4.5) & (offs < 10)], 30, axis=1), 40, 30)
            c = verge + 0.42 * (rolling(road, 40) - verge)
            hit = sc[:, first_k:first_k + 5].mean(1) - c                        # just beyond the road edge
            score = sc - c[:, None] if score is None else score + sc - c[:, None]
            probe = hit if probe is None else probe + hit
        probe = np.nan_to_num(probe, nan=-1.0) > 0
        i = 0
        while i < len(s):
            if not probe[i]:
                i += 1
                continue
            j = i
            while j < len(s) and probe[j]:
                j += 1
            run = (j - i) * 0.6
            if 1.8 <= run <= 6.0:
                c = (i + j - 1) // 2
                bare = score[max(c - 2, 0):c + 3].mean(0) > -14
                k = first_k
                while k < len(offs) - 1 and bare[k]:
                    k += 1
                reach = float(offs[k])
                if reach > width / 2 + 2.6:
                    u = nrm[c] * side
                    found.append((p[c], u, min(run, 3.6), reach))
            i = j
    out = []
    for c, u, w, reach in found:
        a, b = c + u * (width / 2 - 0.3), c + u * min(reach, 12.0)
        out.append([round(float(v), 1) for v in (a[0], a[1], b[0], b[1], w)])
    return out


result = {}
for w, hw, _ in highways:
    pts = line[w]
    s, width, _ = m.width(pts) if w in inside else (frame(pts)[0], None, None)
    ls = LineString(pts)
    surf = []
    for d in s:
        q = ls.interpolate(d)
        surf.append(streets.surface(w, hw, *latlon(q.x, q.y)))
    if width is None:
        width = np.full(len(s), np.nan)
    known = width[~np.isnan(width)]
    typical = float(np.median(known)) if len(known) > 4 else None
    vals = []
    for v, c in zip(width, surf):
        lo, hi, default = streets.WIDTH[c]
        v = v if not np.isnan(v) else (typical or default)
        vals.append(float(np.clip(v, lo, hi)))
    if hw == 'trunk':
        vals = [streets.MAIN_HIGHWAY_WIDTH] * len(vals)
    vals = np.convolve(np.pad(vals, 3, 'edge'), np.ones(7) / 7, 'valid')
    drives = []
    if w in inside and hw in ('residential', 'unclassified', 'tertiary', 'service') and ls.length > 40:
        drives = driveways(pts, float(np.median(vals)))
    result[w] = dict(
        p=[[round(float(x), 2), round(float(z), 2), round(float(v), 2), int(c)]
           for (x, z), v, c in zip((ls.interpolate(d).coords[0] for d in s), vals, surf)],
        drives=drives)
    if ls.length > 400 and w in inside:
        print(w, hw, int(ls.length), 'm  width', round(float(np.median(vals)), 1), ' driveways', len(drives))
(ROOT / 'data/roads_measured.json').write_text(json.dumps(result, separators=(',', ':')), encoding='utf-8')
print('ways', len(result), 'driveways', sum(len(r['drives']) for r in result.values()))
