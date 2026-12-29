"""What was seen from the street, put on the finished scene.

data/street_2013.json holds what a drive along Tsentralna street in the autumn of 2013 shows: the look of single houses,
kinds and colours of fences and gates, and the power poles on both sides. Only colours and kinds are taken from it: where a
fence stands is still what the satellite picture of 2018 shows.

  python -I -X utf8 scripts/seen_from_street.py SCENE.json [OUT.json]     on a scene that is already built"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

SEEN = Path(__file__).resolve().parents[1] / 'data/street_2013.json'
R = lambda v: round(float(v), 1)


def side_of(line, p):
    """Metres to the right of the line (left is negative) and whether the foot lies inside it."""
    s = line.project(p)
    a, b = line.interpolate(max(s - 2, 0)), line.interpolate(min(s + 2, line.length))
    q = line.interpolate(s)
    k = math.hypot(b.x - a.x, b.y - a.y) or 1
    return ((p.y - q.y) * (b.x - a.x) - (p.x - q.x) * (b.y - a.y)) / k, 0 < s < line.length


def rect(x, z, L, W, a):
    c, s = math.cos(a), math.sin(a)
    return Polygon([(x + u * c - v * s, z + u * s + v * c) for u, v in ((-L / 2, -W / 2), (L / 2, -W / 2), (L / 2, W / 2), (-L / 2, W / 2))])


def apply(d):
    seen = json.loads(SEEN.read_text(encoding='utf-8'))
    # houses: by place, since the numbers change from build to build
    looks, lost = {}, 0
    for x, z, look in seen['houses']:
        i = min(range(len(d['buildings'])), key=lambda i: math.hypot(d['buildings'][i][0] - x, d['buildings'][i][1] - z))
        if math.hypot(d['buildings'][i][0] - x, d['buildings'][i][1] - z) < 2.5 and d['buildings'][i][9] == 1:
            looks[str(i)] = look
        else:
            lost += 1
    d['looks'] = looks

    # fences: another kind and colour for what stands there
    changed = gates = 0
    runs = [(side, style, colour, gate, LineString(p)) for side, style, colour, gate, p in seen['fences']]
    for f in d['fences']:
        if f[5] in (8, 11, 13, 14, 15, 16, 17):
            continue
        p = Point((f[0] + f[2]) / 2, (f[1] + f[3]) / 2)
        for side, style, colour, gate, line in runs:
            if line.distance(p) > 24:
                continue
            off, inside = side_of(line, p)
            if not inside or off * side < 8:
                continue
            if f[5] == 2:
                f[4] = gate
                gates += 1
            elif style is not None:
                f[4], f[5] = colour, style
                changed += 1
            break
    for style, colour, p in seen['added']:
        d['fences'] += [[*a, *b, colour, style] for a, b in zip(p, p[1:])]

    # poles: the guessed ones along this stretch go, those that were seen come
    routes = [LineString(seen[k]) for k in ('route', 'route2')]
    near = lambda x, z: any(g.distance(Point(x, z)) < 13 and side_of(g, Point(x, z))[1] for g in routes)
    keep = [i for i, p in enumerate(d['poles']) if not near(p[0], p[1])]
    new = {i: k for k, i in enumerate(keep)}
    poles = [d['poles'][i] for i in keep]
    wires = [[new[a], new[b]] for a, b in d['wires'] if a in new and b in new]
    drops = [[new[q[0]], *q[1:]] for q in d['drops'] if q[0] in new]
    homes = [rect(*b[:5]) for b in d['buildings'] if b[9] == 1]
    tree = STRtree(homes)
    roads = STRtree([LineString(r['p']).buffer(max(r['ws']) / 2 + 0.4) for r in d['roads']]
                   + [Polygon(a['r']).buffer(0.2) for a in d['roadAreas'] if len(a['r']) > 2])
    last, moved = {}, 0
    for x, z, side, lamp in seen['poles']:
        line = min(routes, key=lambda g: g.distance(Point(x, z)))
        s = line.project(Point(x, z))
        a, b = line.interpolate(max(s - 2, 0)), line.interpolate(min(s + 2, line.length))
        nx, nz = -(b.y - a.y), b.x - a.x                                     # to the right
        k = math.hypot(nx, nz)
        nx, nz = nx / k * side, nz / k * side
        for _ in range(8):                                                    # clear of the carriageway and of side roads
            if not len(roads.query(Point(x, z), predicate='intersects')):
                break
            x, z = x + nx * 0.5, z + nz * 0.5
            moved += 1
        else:
            continue                                                          # in the mouth of a side road
        poles.append([R(x), R(z), round(math.atan2(-nz, -nx), 3), lamp])
        i = len(poles) - 1
        j = last.get(side)
        if j is not None and math.dist(poles[j][:2], poles[i][:2]) < 75:
            wires.append([j, i])
        last[side] = i
        if i % 2 == 0:
            pt = Point(x, z)
            q = [(homes[k].distance(pt), k) for k in tree.query(pt.buffer(26))]
            q = [v for v in q if 2 < v[0] < 26]
            if q:
                e = homes[min(q)[1]].exterior
                c = e.interpolate(e.project(pt))
                drops.append([i, R(c.x), R(c.y), 2.6])
    print(f'seen from the street: houses {len(looks)} (not found {lost}), fences {changed}, gates {gates}, poles {len(d["poles"])} -> {len(poles)}, moved {moved}')
    d['poles'], d['wires'], d['drops'] = poles, wires, drops


if __name__ == '__main__':
    d = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    apply(d)
    Path(sys.argv[2] if len(sys.argv) > 2 else sys.argv[1]).write_text(json.dumps(d, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
