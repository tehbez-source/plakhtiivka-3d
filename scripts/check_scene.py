"""Check the built scene for things that must not happen: anything standing on a road or square, or in a building.
  python -I -X utf8 scripts/check_scene.py [scene.json]"""
import json, math, sys
from pathlib import Path
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
import shapely

root = Path(__file__).resolve().parent.parent
s = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else root / 'web/scene.json').read_text(encoding='utf-8'))
o = s['origin']
where = lambda x, z: f"{o['lat'] - z / o['mz']:.5f}, {o['lon'] + x / o['mx']:.5f}"


def rect(x, z, L, W, a):
    c, n = math.cos(a), math.sin(a)
    return Polygon([(x + u * L / 2 * c - v * W / 2 * n, z + u * L / 2 * n + v * W / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


road = []
for r in s['roads']:
    if r['c'] == 2:
        continue
    for a, b, wa, wb in zip(r['p'], r['p'][1:], r['ws'], r['ws'][1:]):
        if a != b:
            road.append(LineString([a, b]).buffer((wa + wb) / 4))
road += [Polygon(p).buffer(0) for p in s['plazas']] + [Polygon(a['r'], a['h']).buffer(0) for a in s.get('roadAreas', [])]
houses = [rect(*b[:5]) for b in s['buildings']] + [rect(p['x'], p['z'], p['L'], p['W'], p['ang']) for e in s['big'] for p in e['parts']]
T, H = STRtree(road), STRtree(houses)
groups = {
    'fences': [LineString([f[:2], f[2:4]]) for f in s['fences']],
    'bus stops': [Point(p[:2]).buffer(1.3 if p[3] else 0.8) for p in s['stops']],
    'poles': [Point(p[:2]).buffer(0.2) for p in s['poles']],
    'trees': [Point(t[:2]).buffer(0.3) for t in s['trees']],
    'lamps and stands': [Point(a[0] + (b[0] - a[0]) * i / max(n - 1, 1), a[1] + (b[1] - a[1]) * i / max(n - 1, 1)) for a, b, n in s['centre']['stands'] + s['centre']['lamps'] for i in range(n)],
    'yard things': [Point(p[:2]) for p in s.get('yprops', []) if len(p) > 3],
}
for name, items in groups.items():
    on_road = [g for g in items if len(T.query(g, predicate='intersects'))]
    in_house = [g for g in items if any(houses[k].buffer(-0.4).intersects(g) for k in H.query(g))]
    print(f'{name}: {len(items)}; on a road or square {len(on_road)}; in a building {len(in_house)}',
          [where(g.centroid.x, g.centroid.y) for g in on_road[:4]])
bad = [h for h in houses if any(road[k].intersection(h).area > 2 for k in T.query(h))]
print('buildings reaching onto a road:', len(bad), [where(h.centroid.x, h.centroid.y) for h in bad[:8]])
# monuments and paved places are modelled on their own: a detected roof there is their base or shade
places = {k: Point(v['x'], v['z']).buffer(1.5) for k, v in s['centre']['objects'].items() if 'x' in v}
places |= {f'paving {i}': Polygon(r).buffer(-1) for i, (r, _) in enumerate(s['centre']['areas'])}
plain = houses[:len(s['buildings'])]
bad = [(n, where(h.centroid.x, h.centroid.y)) for n, g in places.items() for h in plain if h.intersection(g).area > 2]
print('houses on monuments or paving:', len(bad), bad[:6])
