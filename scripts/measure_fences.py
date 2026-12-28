"""Which yards of a built scene stand open: python -I -X utf8 scripts/measure_fences.py [scene.json] [gaps.json]

Along both sides of every street a ray looks from the edge of the road to the first house. Between them there should be
a fence, a gate or the wall of a house that stands in the line of the fence. Also counted: houses without any boundary
to their neighbours."""
import json, math, sys
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]


def rect(x, z, L, W, a):
    c, s = math.cos(a), math.sin(a)
    return Polygon([(x + u * L / 2 * c - v * W / 2 * s, z + u * L / 2 * s + v * W / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def gaps(d, step=2.0, dwell=None):
    houses = [rect(*b[:5]) for b in d['buildings']]
    dwell = dwell or [g for g, b in zip(houses, d['buildings']) if 38 < b[2] * b[3] < 420]
    fences = [LineString([f[:2], f[2:4]]) for f in d['fences']]
    ft, ht = STRtree(fences), STRtree(dwell)
    street = [f for f, q in zip(fences, d['fences']) if q[5] not in (14,)]
    st = STRtree(street)
    out, seen, closed = [], 0, 0
    for n, r in enumerate(d['roads']):
        if r['c'] > 1:
            continue
        line = LineString(r['p'])
        w = max(r.get('ws') or [r['w']]) / 2
        for side in (-1, 1):
            run = []
            for t in np.arange(step, line.length - step, step):
                a, b = np.array(line.interpolate(t - 1).coords[0]), np.array(line.interpolate(t + 1).coords[0])
                p, v = (a + b) / 2, b - a
                nrm = np.array([-v[1], v[0]]) / max(np.hypot(*v), 1e-6) * side
                ray = LineString([p + nrm * (w + 0.3), p + nrm * 26])
                hit = [ray.project(Point(shapely.get_coordinates(dwell[k].intersection(ray))[0])) + w + 0.3 for k in ht.query(ray, predicate='intersects')]
                if not hit:
                    if run and t - run[-1][0] > 8:
                        out.append(run); run = []
                    continue
                seen += 1
                far = LineString([p + nrm * (w + 0.3), p + nrm * (min(hit) + 0.4)])
                ok = len(ft.query(far, predicate='intersects')) > 0 or min(hit) < w + 3.2
                # a house that stands in the line of the fence closes the front itself
                wall = Point(p + nrm * min(hit))
                ok = ok or any(street[k].distance(wall) < 9 and abs((np.array(street[k].interpolate(street[k].project(wall)).coords[0]) - p) @ nrm - min(hit)) < 2.5
                               for k in st.query(wall.buffer(9)))
                closed += ok
                if ok:
                    if run:
                        out.append(run); run = []
                else:
                    run.append((float(t), *(p + nrm * (w + 4))))
            if run:
                out.append(run)
    lonely = [i for i, g in enumerate(dwell) if not len(ft.query(g.buffer(9), predicate='intersects'))]
    return seen, closed, sorted(out, key=lambda q: -len(q)), [dwell[i].centroid.coords[0] for i in lonely], len(dwell)


if __name__ == '__main__':
    d = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'web/scene.json').read_text(encoding='utf-8'))
    seen, closed, out, lonely, n = gaps(d)
    print(f'street front with a house behind: {seen * 2} m, closed {closed / seen:.1%}; open runs {len(out)}, of 6 m and more {sum(len(q) > 3 for q in out)}; '
          f'dwellings {n}, without a fence within 9 m {len(lonely)}')
    print('longest', [(round(len(q) * 2), round(q[len(q) // 2][1]), round(q[len(q) // 2][2])) for q in out[:25]])
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(json.dumps(dict(runs=[[list(p[1:]) for p in q] for q in out], lonely=lonely)))
