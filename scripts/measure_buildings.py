"""How close are the buildings of a built scene to roofs traced by hand?

  python -I -X utf8 scripts/measure_buildings.py [scene.json] [--list] [--control FILE]

data/audit/control_buildings.json: 54 windows of 50 m at random places of the village (near streets), every roof whose
middle lies in the window traced by hand from the bare picture of 29 April 2018 (published as Wayback March 2023)
without looking at the model. "in2024" says what the picture of 9 March 2024 shows there: roofs gone by then must not be
in the model and are counted apart. "ridge2024": ridge of eight houses traced on that picture (it shows only the slope in
the sun and leans, so it serves for length and direction). "sure": 0 marks
roofs whose edges could only be guessed (ruins, heaps, under trees); they count neither as missed nor in the averages.
"ignore" covers what lies at the edge of a window or cannot be told apart. The sample is for measuring only: never feed
it into fit_buildings.py, detect_sheds.py or the hand corrections.

The model's roof is the drawn one: walls plus the overhang of web/src/houses.js. Parts lying mostly on one traced roof
count together. A roof is missed when less than 30 % of it is covered; a part is extra when it lies on nothing traced."""
import argparse, json, math, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument('scene', nargs='?', default=str(ROOT / 'web/scene.json'))
ap.add_argument('--list', action='store_true', help='one line per traced roof')
ap.add_argument('--control', default=str(ROOT / 'data/audit/control_buildings.json'))
a = ap.parse_args()
s = json.loads(Path(a.scene).read_text(encoding='utf-8'))
control = json.loads(Path(a.control).read_text(encoding='utf-8'))


def rect(x, z, L, W, ang):
    c, n = math.cos(ang), math.sin(ang)
    return Polygon([(x + u * L / 2 * c - v * W / 2 * n, z + u * L / 2 * n + v * W / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def frame(g):
    """length, width, direction of the long side (degrees, 0..180)"""
    c = list(g.minimum_rotated_rectangle.exterior.coords)
    e = [(c[1][0] - c[0][0], c[1][1] - c[0][1]), (c[2][0] - c[1][0], c[2][1] - c[1][1])]
    e.sort(key=lambda v: -math.hypot(*v))
    return math.hypot(*e[0]), math.hypot(*e[1]), math.degrees(math.atan2(e[0][1], e[0][0])) % 180


parts = []
for b in s['buildings']:
    x, z, L, W, ang, wh, roof, rc, wc, kind = b[:10]
    inside = b[12]
    o, og = ((0.42, 0.36) if kind == 1 else (0.46, 0.40) if kind == 3 else (0.24, 0.20)) if inside else (0.16, 0.14)
    if len(b) > 13 and isinstance(b[13], dict) and 'o' in b[13]:
        o = og = b[13]['o']
    parts.append(rect(x, z, L + 2 * (o if roof == 1 else og), W + 2 * o, ang))
parts += [rect(p['x'], p['z'], p['L'] + 0.8, p['W'] + 0.8, p['ang']) for e in s['big'] for p in e['parts']]
tree = STRtree(parts)
rows, missed, extra, total, gone, later = [], [], [], 0, [], []
for w in control:
    known = [Polygon(b['ring']).buffer(0) for b in w['buildings']]
    cover = unary_union(known + [Polygon(r).buffer(0) for r in w['ignore']])
    for g, b in zip(known, w['buildings']):
        if not b['sure']:
            continue
        near = [parts[k] for k in tree.query(g, predicate='intersects')]
        if b.get('in2024') == 'gone':
            gone.append(bool(near) and unary_union(near).intersection(g).area > 0.3 * g.area)
            continue
        name = f"window {w['window']} ({g.centroid.x:.0f}, {g.centroid.y:.0f})"
        if unary_union(near).intersection(g).area < 0.3 * g.area:
            missed.append((name, round(g.area)))
            continue
        mine = [p for p in near if p.intersection(g).area > 0.5 * p.area]
        best = max(near, key=lambda p: p.intersection(g).area / p.union(g).area)
        m = max([unary_union(mine), best] if mine else [best], key=lambda p: p.intersection(g).area / p.union(g).area)
        L, W, A = frame(g)
        l, v, t = frame(m)
        if 'ridge2024' in b:
            (x0, z0), (x1, z1) = b['ridge2024']
            later.append((l - math.dist((x0, z0), (x1, z1)), (t - math.degrees(math.atan2(z1 - z0, x1 - x0)) + 90) % 180 - 90))
        turn = (t - A + 90) % 180 - 90
        if L < 1.25 * W:
            turn = (turn + 45) % 90 - 45                      # nearly square: the long side means nothing
        rows.append((m.intersection(g).area / m.union(g).area, math.dist(g.centroid.coords[0], m.centroid.coords[0]), l - L, v - W, turn, g.area, name))
    for k in tree.query(Point(w['x'], w['z']).buffer(w['half'] * 1.5), predicate='intersects'):
        c = parts[k].centroid
        if abs(c.x - w['x']) < w['half'] and abs(c.y - w['z']) < w['half']:
            total += 1
            if parts[k].intersection(cover).area < 0.25 * parts[k].area:
                extra.append((f"window {w['window']} ({c.x:.0f}, {c.y:.0f})", round(parts[k].area)))
A = np.array([r[:6] for r in rows])
if a.list:
    for r in sorted(rows):
        print(f'{r[6]:28} IoU {r[0]:.2f}  shift {r[1]:.1f} m  length {r[2]:+.1f}  width {r[3]:+.1f}  turn {r[4]:+.0f}  area {r[5]:.0f}')
    print('missed:', missed, '\nextra:', extra)
p = lambda v, q: np.percentile(np.abs(v), q)
print(f'traced roofs {len(rows) + len(missed)}: missed {len(missed)}; extra {len(extra)} of {total} model parts')
print(f'IoU mean {A[:, 0].mean():.3f}, median {np.median(A[:, 0]):.3f}, above 0.7: {(A[:, 0] > 0.7).mean() * 100:.0f} %, above 0.5: {(A[:, 0] > 0.5).mean() * 100:.0f} %; with the missed as 0: {A[:, 0].sum() / (len(rows) + len(missed)):.3f}')
print(f'shift median {p(A[:, 1], 50):.2f} m, 90 % under {p(A[:, 1], 90):.2f} m')
print(f'length error median {p(A[:, 2], 50):.2f} m (bias {np.median(A[:, 2]):+.2f}), 90 % under {p(A[:, 2], 90):.2f}; width {p(A[:, 3], 50):.2f} m (bias {np.median(A[:, 3]):+.2f}), 90 % under {p(A[:, 3], 90):.2f}')
print(f'direction error median {p(A[:, 4], 50):.1f} deg, 90 % under {p(A[:, 4], 90):.1f}')
if gone:
    print(f'roofs of 2018 gone by 2024: {len(gone)}, still drawn {sum(gone)}')
if later:
    B = np.array(later)
    print(f'against {len(B)} ridges traced on the 2024 picture: length error median {p(B[:, 0], 50):.2f} m, direction {p(B[:, 1], 50):.1f} deg')
