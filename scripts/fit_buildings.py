"""Choose the roofs the map is built from; writes data/buildings_fit.json (read by buildings.load_parts).

Input: data/roofs_net.json from detect_roofs.py. Its geometry comes from the picture of 29 April 2018 (Wayback release of
March 2023, seen from almost straight above); the picture of 9 March 2024 says which roofs still stand.
Left out are: weak finds, those the 2024 picture does not confirm at all (of 490 roofs with little confirmation looked at by
eye only one in three was really gone, the others stand in the shade there, so the stronger ones stay), what lies on silos, water, sports fields or
carriageways or far from any other building, and shapes that no roof has. Outlines of OpenStreetMap and Microsoft are used
only where the 2018 picture has no data. Hand corrections and the list of changes since 2018 checked by eye are in
data/buildings_manual.json and are applied later, in the build.

  python -I -X utf8 scripts/fit_buildings.py [--list FILE]     --list: what was left out and why, for a check by eye"""
import argparse, json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
import shapely
from common import *
from z18 import Imagery
import buildings as B

ap = argparse.ArgumentParser()
ap.add_argument('--net', default=str(ROOT / 'data/roofs_net.json'))
ap.add_argument('--list')
a = ap.parse_args()
net = json.loads(Path(a.net).read_text())
_, ways = load_osm()
im = Imagery('data/imagery/wayback2023')


def part(f):
    """Finding of the network -> part with the ridge along L."""
    kind = [B.GABLE, B.MONO, B.HIP][int(np.argmax(f['kind']))]
    L, W, ang = (f['b'], f['a'], f['t'] + math.pi / 2) if f['across'] > 0.5 else (f['a'], f['b'], f['t'])
    if kind == B.MONO and W > L:
        L, W, ang = W, L, ang + math.pi / 2
    return dict(x=f['x'], z=f['z'], L=L, W=W, ang=ang, roof=kind, now=0)


water = [Polygon(p).buffer(1) for _, t, p in ways if t.get('natural') == 'water' and len(p) > 3]
pitch = [Polygon(p).buffer(0) for _, t, p in ways if t.get('leisure') in ('pitch', 'stadium') and len(p) > 3]
measured = json.loads((ROOT / 'data/roads_measured.json').read_text(encoding='utf-8'))
road = [LineString(np.array(r['p'])[:, :2]).buffer(max(float(np.median(np.array(r['p'])[:, 2])) / 2 - 0.5, 1.2)) for r in measured.values() if len(r['p']) > 1]
bad = unary_union(water + pitch + road)
shapely.prepare(bad)
limit = Polygon(boundary()).buffer(40)
keep, out = [], []
cand = [(f, part(f)) for f in net['roofs']]
for f, p in cand:
    g = B.poly(p)
    area = g.area
    why = None
    if not limit.contains(g.centroid):
        why = 'outside'
    elif f['score'] < 0.5:
        why = 'weak'
    elif f['now'] < 0.03 and f['score'] < 0.72:
        why = 'weak and not confirmed in 2024'
    elif min(p['L'], p['W']) < 2.3 or max(p['L'], p['W']) > 7.5 * min(p['L'], p['W']):
        why = 'shape'
    elif bad.intersection(g).area > 0.4 * area:
        why = 'road, water or pitch'
    (out if why else keep).append((why, f, p) if why else (f, p))
# a building stands near others
pts = [Point(p['x'], p['z']) for _, p in keep]
tree = STRtree(pts)
lonely = [len(tree.query(q.buffer(45), predicate='intersects')) < 2 for q in pts]
out += [('alone', f, p) for (f, p), l in zip(keep, lonely) if l and f['score'] < 0.8]
keep = [(f, p) for (f, p), l in zip(keep, lonely) if not (l and f['score'] < 0.8)]
rows = [p for _, p in keep]
# where the picture of 2018 is missing: the outlines as delivered
blind = 0
for g in B.raw_footprints(ways):
    i, j = im.px(g.centroid.x, g.centroid.y)
    if limit.contains(g.centroid) and 0 <= j < im.M.shape[0] and 0 <= i < im.M.shape[1] and im.M[int(j), int(i)].max() == 0:
        for x, z, L, W, ang in B.rects(g):
            rows.append(dict(x=x, z=z, L=L + 0.6, W=W + 0.6, ang=ang, roof=B.GABLE if L * W > 45 else B.MONO, now=1))
            blind += 1
data = [[round(p['x'], 2), round(p['z'], 2), round(p['L'], 2), round(p['W'], 2), round(p['ang'], 4), p['roof'], p['now']] for p in rows]
(ROOT / 'data/buildings_fit.json').write_text(json.dumps(data, separators=(',', ':')))
print('found', len(net['roofs']), 'kept', len(keep), 'from outlines where there is no picture', blind)
print('left out:', {w: sum(o[0] == w for o in out) for w in sorted({o[0] for o in out})})
if a.list:
    Path(a.list).write_text(json.dumps([[p['x'], p['z'], w, f['score'], f['now'], round(p['L'] * p['W'])] for w, f, p in out]))
