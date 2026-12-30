"""Last touches to the yards, made on the finished scene. Fences stay only where the picture of 2018 shows them; an open
street front gets one only if a line is seen there. Flower beds in front of the houses (палісадник) and the hard ground
of the yards, concrete and bare earth, follow the picture too.

build.py calls finish(); on its own it reworks a scene:  python -I -X utf8 scripts/frontyards.py scene.json [out.json]"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import shapely
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.strtree import STRtree
from common import *
from contour import outline
from measure_fences import gaps, rect
import centre
import works
import fence_evidence as EV

R1, R2, RA = lambda v: round(float(v), 1), lambda v: round(float(v), 2), lambda v: round(float(v), 3)
PUBLIC = ('church', 'dk', 'lyceum', 'school1', 'school2', 'kg1', 'kg2', 'kg3', 'clinic', 'ww2', 'ww1', 'council', 'grave', 'playground', 'field')


def pieces(g):
    return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'LineString' and q.length > 0.6]


class Place:
    """What stands where in a scene."""
    def __init__(self, d):
        self.d = d
        self.house = [rect(*b[:5]) for b in d['buildings']]
        self.big = [rect(p['x'], p['z'], p['L'], p['W'], p['ang']) for e in d['big'] for p in e['parts']]
        self.walls = STRtree(self.house + self.big)
        self.all = self.house + self.big
        self.roads = [LineString(r['p']) for r in d['roads']]
        self.half = [np.array(r.get('ws') or [r['w']] * len(r['p'])) / 2 for r in d['roads']]
        self.way = unary_union([LineString([a, b]).buffer(max(u, v) + 0.9) for r, h in zip(d['roads'], self.half) for a, b, u, v in zip(r['p'], r['p'][1:], h, h[1:])]
                               + [Polygon(a['r'], a['h']).buffer(0.8) for a in d['roadAreas']])
        shapely.prepare(self.way)
        self.rtree = STRtree(self.roads)
        marks = [Point(m['x'], m['z']).buffer(34 if m['id'] in ('church', 'dk', 'lyceum', 'ww2') else 22) for m in d['marks'] if m['id'] in PUBLIC]
        self.closed = unary_union([Polygon(r).buffer(6) for r in d['plazas']] + marks + [LineString(s['p']).buffer(13) for s in d['streams']])
        shapely.prepare(self.closed)
        self.drives = [LineString([q[:2], q[2:4]]) for q in d['drives']]
        self.dtree = STRtree(self.drives)
        self.fences()

    def fences(self):
        self.line = [LineString([f[:2], f[2:4]]) for f in self.d['fences']]
        self.ftree = STRtree(self.line)

    def put(self, line, colour, style, gate=None, skin=0.06, clear=True):
        """Stand a fence along a line, without what is built or driven over; gates where the driveways cross."""
        for k in self.walls.query(line, predicate='intersects'):
            line = line.difference(self.all[k].buffer(skin))
        if clear:
            line = line.difference(self.way)
        n = 0
        for part in pieces(line):
            marks = sorted(part.project(x) for k in self.dtree.query(part, predicate='intersects') for x in [part.intersection(self.drives[k])] if x.geom_type == 'Point') if gate else []
            t = 0.0
            for a in [m for m in marks if 1.8 < m < part.length - 1.8] + [None]:
                hi = part.length if a is None else max(a - 1.6, t)
                if hi - t > 0.4:
                    c = shapely.ops.substring(part, t, hi).coords
                    for p, q in zip(c, c[1:]):
                        self.d['fences'].append([*map(R2, p), *map(R2, q), colour, style]); n += 1
                if a is not None:
                    p, q = part.interpolate(hi).coords[0], part.interpolate(min(a + 1.6, part.length)).coords[0]
                    self.d['fences'].append([*map(R2, p), *map(R2, q), colour, 2]); n += 1
                    t = min(a + 1.6, part.length)
        return n


def only_seen(pl, im):
    """Fences that the picture does not show are taken out: between the yards all that do not stand out, along the streets
    those where the ground lies open and no line runs. Hand-traced ones, gates and the walls of the cemetery stay."""
    F = pl.d['fences']
    traced = unary_union([LineString(q).buffer(0.6) for q, _, _ in centre.FENCES] + [LineString(q).buffer(0.6) for q in works.WALLS + works.WHITE_WALLS])
    runs, cur = [], None
    for i, f in enumerate(F):
        t = math.atan2(f[3] - f[1], f[2] - f[0])
        if cur and cur['kind'] == (f[5] == 14) and f[5] != 2 and cur['on'] and math.dist(cur['b'], f[:2]) < 0.06 and abs(math.sin(t - cur['t'])) < 0.12:
            cur['b'] = f[2:4]
            cur['i'].append(i)
            continue
        on = f[5] in (0, 1, 3, 4, 5, 14) and not traced.contains(Point((f[0] + f[2]) / 2, (f[1] + f[3]) / 2))
        cur = dict(a=f[:2], b=f[2:4], t=t, i=[i], kind=f[5] == 14, on=on)
        runs.append(cur)
    out, short, metres = set(), [], [0.0, 0.0]
    for q in runs:
        n = math.dist(q['a'], q['b'])
        px, py = im.px(np.array([q['a'][0]]), np.array([q['a'][1]]))
        if not q['on'] or not (0 < px[0] < im.M.shape[1] and 0 < py[0] < im.M.shape[0]) or im.M[int(py[0]), int(px[0])].max() == 0:
            continue
        if n < 5:
            short.append(q)
            continue
        ratio, own = EV.stands_out(im, q['a'], q['b'])
        if q['kind']:
            bad = ratio < EV.THRESHOLD[0] or own < EV.THRESHOLD[1]
        else:
            t = np.linspace(0, 1, 12)
            c = im.sample(q['a'][0] + (q['b'][0] - q['a'][0]) * t, q['a'][1] + (q['b'][1] - q['a'][1]) * t)
            leaves = float(((c[:, 1] - np.maximum(c[:, 0], c[:, 2]) > 12) & (c.mean(-1) < 70)).mean())
            bad = (ratio < 1.25 or own < 6) and leaves < 0.4            # under trees nothing can be said: the line stays
        if bad:
            out.update(q['i'])
            metres[0 if q['kind'] else 1] += n
    # short ends go with what they are joined to
    for q in short:
        near = [int(k) for k in pl.ftree.query(LineString([q['a'], q['b']]).buffer(0.15), predicate='intersects') if int(k) not in q['i']]
        if near and all(k in out for k in near) or not near and q['kind']:
            out.update(q['i'])
    pl.d['fences'] = [f for i, f in enumerate(F) if i not in out]
    pl.fences()
    print(f'fences the picture does not show taken out: between yards {metres[0] / 1000:.1f} km, along streets {metres[1] / 1000:.1f} km')


def close_fronts(pl, rng, im):
    """Fences for the open stretches found by measure_fences.gaps()."""
    n = length = 0
    dwell = [g for g, b in zip(pl.house, pl.d['buildings']) if 38 < b[2] * b[3] < 420]
    ht = STRtree(dwell)
    for run in gaps(pl.d, 1.0, dwell)[2]:
        if len(run) < 3:
            continue
        q = np.array([p[1:3] for p in run])
        if pl.closed.intersects(LineString(q)):
            continue
        a, b = q[0], q[-1]
        v = (b - a) / max(np.hypot(*(b - a)), 1e-6)
        nrm = np.array([-v[1], v[0]])
        near = [dwell[k] for k in ht.query(LineString([a, b]).buffer(24), predicate='intersects')]
        mid = (a + b) / 2
        if not near:
            continue
        if np.mean([(np.array(g.centroid.coords[0]) - mid) @ nrm for g in near if g.distance(Point(mid)) < 24] or [0]) < 0:
            nrm = -nrm
        # distance of the first walls behind the verge: the fence joins the ones nearest to the street
        deep = []
        for p in q:
            ray = LineString([p - nrm * 1, p + nrm * 24])
            hit = [ray.project(Point(shapely.get_coordinates(dwell[k].intersection(ray))[0])) - 1 for k in ht.query(ray, predicate='intersects')]
            if hit:
                deep.append(min(hit))
        if not deep:
            continue
        # fences of the neighbours say how far out the line runs, else the houses do
        side = [pl.line[k] for k in pl.ftree.query(LineString([a - v * 14, b + v * 14]).buffer(9)) if pl.d['fences'][k][5] != 14]
        off = [float((np.array(e) - mid) @ nrm) for g in side for e in g.coords if -14 < (np.array(e) - a) @ v < np.hypot(*(b - a)) + 14]
        off = [o for o in off if -2.5 < o < min(np.percentile(deep, 30) + 0.5, 12)]
        o = float(np.median(off)) if off else float(np.clip(np.percentile(deep, 25) - 2.2, -0.8, 9))
        base = [a + nrm * o, b + nrm * o]
        line = LineString([base[0] - v * 9, *base, base[1] + v * 9])
        # beyond the ends only as far as the next fence or wall
        lo, hi = 9 - 1.0, line.length - 9 + 1.0
        for g in [pl.line[k] for k in pl.ftree.query(line.buffer(0.5))] + [pl.all[k] for k in pl.walls.query(line)]:
            for e in getattr(line.buffer(0.45).intersection(g), 'geoms', [line.buffer(0.45).intersection(g)]):
                if not e.is_empty:
                    t = line.project(e.centroid)
                    if t < 9.5:
                        lo = min(lo, t) if lo == 8.0 else max(lo, t)
                    elif t > line.length - 9.5:
                        hi = max(hi, t) if hi == line.length - 8.0 else min(hi, t)
        # only where the picture shows a line there
        best = max((EV.stands_out(im, base[0] + nrm * e, base[1] + nrm * e) + (e,) for e in np.arange(-2.5, 2.6, 0.5)), key=lambda q: q[0])
        if np.hypot(*(base[1] - base[0])) < 4 or best[0] < 2.1 or best[1] < 10:   # the best of eleven must show more clearly than one line
            continue
        base = [q + nrm * best[2] for q in base]
        line = LineString([base[0] - v * 9, *base, base[1] + v * 9])
        # not where a fence stands already, a little nearer to the house or to the street
        free, t = [], lo
        while t < hi:
            p = np.array(line.interpolate(t).coords[0])
            ray = LineString([p - nrm * 2.2, p + nrm * 9])
            walls = [ray.project(Point(shapely.get_coordinates(pl.all[i].intersection(ray))[0])) for i in pl.walls.query(ray, predicate='intersects')]
            ray = LineString([p - nrm * 2.2, p - nrm * 2.2 + nrm * min([11.2] + walls)])
            free.append(not any(pl.d['fences'][i][5] != 14 for i in pl.ftree.query(ray, predicate='intersects')))
            t += 1.0
        colour, style, i = int(rng.integers(0, 6)), int(rng.choice([1, 1, 3, 4, 4, 5])), 0
        while i < len(free):
            j = i
            while j < len(free) and free[j]:
                j += 1
            if j - i >= 3:
                part = shapely.ops.substring(line, lo + i - 0.5, min(lo + j + 0.2, hi))
                if pl.put(part, colour, style, gate=True):
                    n += 1
                    length += part.length
            i = j + 1
    pl.fences()
    print(f'open street fronts closed: {n}, {length:.0f} m')


def front_gardens(pl, rng):
    """Between the house and the street: a low fence where the house itself stands in the line of the street, and soil
    with roses, mallows, marigolds and lilac behind it or behind the street fence."""
    d, n, m, plants = pl.d, 0, 0, 0
    trees = STRtree([Point(t[0], t[1]) for t in d['trees']])
    # what stands in a yard already: props, beds and walks
    taken = [Point(q[0], q[1]).buffer(1.2) for q in d['yprops']] + [rect(*q[:5]) for q in d['ybeds']] + [rect(*q[:5]) for q in d['ypaths'] if q[5] == 0]
    ttree = STRtree(taken)
    for g, b in zip(pl.house, d['buildings']):
        x, z, L, W, ang = b[:5]
        if b[9] != 1 or not 42 < L * W < 320 or pl.closed.intersects(g):
            continue
        c = np.array([x, z])
        near = [k for k in pl.rtree.query(Point(x, z).buffer(45)) if d['roads'][k]['c'] <= 1]
        if not near:
            continue
        k = min(near, key=lambda i: pl.roads[i].distance(g))
        road = pl.roads[k]
        foot = np.array(road.interpolate(road.project(Point(x, z))).coords[0])
        to = (foot - c) / max(np.hypot(*(foot - c)), 1e-6)
        # the wall that faces the street
        U, V = np.array([math.cos(ang), math.sin(ang)]), np.array([-math.sin(ang), math.cos(ang)])
        nrm, half, wide = max(((s * e, h, w) for e, h, w in ((U, L / 2, W), (V, W / 2, L)) for s in (-1, 1)), key=lambda q: q[0] @ to)
        if nrm @ to < 0.8 or wide > 16:
            continue
        wall = c + nrm * half
        along = np.array([-nrm[1], nrm[0]])
        ray = LineString([wall + nrm * 0.15, wall + nrm * 24])
        edge = ray.intersection(pl.way)
        if edge.is_empty or len(pl.walls.query(LineString([wall + nrm * 0.4, wall + nrm * 3]), predicate='intersects')):
            continue
        room = Point(wall).distance(edge) - 0.2                                  # to the edge of the carriageway and its verge
        fence = [Point(wall).distance(pl.line[i].intersection(ray)) for i in pl.ftree.query(ray, predicate='intersects')]
        fence = [q for q in fence if q < room + 1.5]                              # what lies beyond the road belongs to the neighbours
        seed = int(rng.integers(0, 1000))
        if fence and min(fence) > 1.5:
            deep, own = min(min(fence) - 0.45, 3.6), False
        else:
            continue
        a, e = -wide / 2 + (0.1 if own else 0.3), wide / 2 - (0.1 if own else 0.3)
        P = lambda u, v: wall + along * u + nrm * v
        plot = Polygon([P(a, 0.1), P(e, 0.1), P(e, deep), P(a, deep)])
        if own:
            line = LineString([P(a, 0.02), P(a, deep), P(e, deep), P(e, 0.02)])
            if len(pl.dtree.query(plot, predicate='intersects')) or sum(pl.line[i].intersection(plot.buffer(-0.2)).length for i in pl.ftree.query(plot)) > 2.5 or len(pl.walls.query(plot.buffer(-0.25), predicate='intersects')):
                continue
            colour = int(rng.integers(0, 6))
            pl.put(line, colour, 16 if rng.random() < 0.55 else 17, skin=0.0)
            n += 1
        # soil in strips of three metres, so that it follows the ground
        m += 1
        mid = P(0, deep / 2 + 0.05)
        d['ypaths'].append([R1(mid[0]), R1(mid[1]), R1(e - a - 0.2), R1(deep - 0.25), RA(math.atan2(along[1], along[0])), 3])
        kind = seed % 4
        for u in np.arange(a + 0.6, e - 0.4, 0.95):
            for row, v in enumerate(np.arange(0.55, deep - 0.3, 0.95)):
                r = rng.random()
                if r < 0.16:
                    continue
                tall = v < 1.2
                what = (10 if r > 0.93 and deep > 2.2 else 8 if (seed + row) % 2 and r > 0.4 else 7) if tall else (9 if (seed // 4 + row) % 2 else 7 if r > 0.75 else 9)
                p = P(u + rng.uniform(-0.2, 0.2), v + rng.uniform(-0.12, 0.12))
                pt = Point(p)
                if pl.way.contains(pt) or len(pl.walls.query(pt.buffer(0.3), predicate='intersects')) or len(ttree.query(pt, predicate='intersects')) or len(trees.query(pt.buffer(0.45), predicate='intersects')):
                    continue
                d['yprops'].append([R1(p[0]), R1(p[1]), RA(rng.uniform(0, 6.28)), what, (kind + int(rng.integers(0, 2))) % 4])
                plants += 1
    pl.fences()
    print(f'front gardens {m}, of them with a low fence of their own {n}, plants {plants}')


def drop_scraps(pl):
    """Short pieces that join neither a fence nor a wall, and gates left without a fence."""
    F, tied = pl.d['fences'], list(range(len(pl.line)))

    def root(i):
        while tied[i] != i:
            tied[i] = tied[tied[i]]
            i = tied[i]
        return i
    for i, g in enumerate(pl.line):
        for k in pl.ftree.query(g.buffer(0.5), predicate='intersects'):
            tied[root(i)] = root(int(k))
    chains = {}
    for i in range(len(F)):
        chains.setdefault(root(i), []).append(i)
    out = set()
    for c in chains.values():
        size = sum(pl.line[i].length for i in c)
        if (all(F[i][5] == 14 for i in c) and size < 14 or all(F[i][5] in (0, 1, 2, 3, 4, 5) for i in c) and size < 22) and min(pl.all[pl.walls.nearest(pl.line[i])].distance(pl.line[i]) for i in c) > (1.0 if size < 6.5 or all(F[i][5] == 14 for i in c) else 7.0):
            out.update(c)
    pl.d['fences'] = [f for i, f in enumerate(F) if i not in out]
    pl.fences()
    print('loose scraps of fences dropped:', len(out))


def courts(pl, im):
    """The hard ground of the yards as it lies in the picture: [kind, angle, x, z, ring, holes...], kind 0 concrete, 1 bare earth."""
    d, out = pl.d, []
    homes = [(g, b) for g, b in zip(pl.house, d['buildings']) if b[9] in (1, 3) and 38 < b[2] * b[3] < 420]           # round barns grass and earth come up to the walls
    tree = STRtree([g for g, _ in homes])
    beds = [rect(*q[:5]).buffer(0.3) for q in d['gbeds']] + [rect(*q[:5]) for q in d['ybeds']] + [rect(q[0], q[1], q[2], q[3] + 0.3, q[4]) for q in d['ypaths'] if q[5] == 3]
    btree = STRtree(beds)
    street = [LineString(r['p']).buffer(max(h) + 2.0) for r, h in zip(d['roads'], pl.half)]
    stree = STRtree(street)
    m, T, pad = 0.5, 200, 8
    n = int((T + 2 * pad) / m)
    share = [0, 0]
    for tz in range(Z0, Z1, T):
        for tx in range(X0, X1, T):
            area = box(tx - pad, tz - pad, tx + T + pad, tz + T + pad)
            near = tree.query(area, predicate='intersects')
            if not len(near):
                continue
            X, Z = np.meshgrid(tx - pad + (np.arange(n) + .5) * m, tz - pad + (np.arange(n) + .5) * m)
            c = np.stack([ndimage.gaussian_filter(im.sample(X, Z)[..., k], 1.2) for k in range(3)], -1)
            lum, green, warm = c.mean(-1), c[..., 1] - np.maximum(c[..., 0], c[..., 2]), c[..., 0] - c[..., 2]

            def draw(gs, grow=0.0):
                img = Image.new('L', (n, n))
                q = ImageDraw.Draw(img)
                for g in gs:
                    for p in getattr(g, 'geoms', [g]):
                        q.polygon([((x - tx + pad) / m, (z - tz + pad) / m) for x, z in p.exterior.coords], fill=1)
                return np.asarray(img) > 0
            yard = draw([homes[k][0].buffer(9) for k in near])
            roof = draw([pl.all[k] for k in pl.walls.query(area)])
            other = draw([beds[k] for k in btree.query(area)] + [street[k] for k in stree.query(area)]) | shapely.contains_xy(pl.closed, X, Z)
            pale = (lum > 88) & (green < 3)
            # under the eaves and up to the walls the ground goes on; the picture shows roofs shifted a little
            pale = ndimage.binary_closing(pale | roof, np.ones((3, 3)), iterations=1) & yard & ~other
            pale = ndimage.binary_opening(pale, np.ones((4, 4)))
            lab, k = ndimage.label(pale & ~roof)
            if not k:
                continue
            ids, boxes = np.arange(1, k + 1), ndimage.find_objects(lab)
            size = ndimage.sum(np.ones_like(lab), lab, ids) * m * m
            for i in ids[size > 12]:
                sl = boxes[i - 1]
                part = lab[sl] == i
                cx, cz = X[sl][part].mean(), Z[sl][part].mean()
                if not (tx <= cx < tx + T and tz <= cz < tz + T):
                    continue
                w, l_ = float(np.median(warm[sl][part])), float(np.median(lum[sl][part]))
                kind = 0 if l_ > 118 and w < 34 else 1
                g = outline(part, X[sl][0, 0], Z[sl][0, 0], m)
                home = homes[tree.nearest(Point(cx, cz))][1]
                if g.is_empty or homes[tree.nearest(g)][0].distance(g) > 1.6:                 # a pale patch out in the garden
                    continue
                for q in getattr(g, 'geoms', [g]):
                    q = q.simplify(0.3)
                    if q.is_empty or q.geom_type != 'Polygon' or q.area < 9:
                        continue
                    share[kind] += q.area
                    rings = [q.exterior] + [h for h in q.interiors if Polygon(h).area > 5]
                    out.append([kind, home[4], R1(cx), R1(cz)] + [[R1(v) for p in r.coords[:-1] for v in (p[0] - cx, p[1] - cz)] for r in rings])
    d['courts'] = out
    # walks and aprons that were guessed give way to what the picture shows
    ct = STRtree([Polygon(np.array(q[4]).reshape(-1, 2) + [q[2], q[3]]).buffer(0) for q in out])
    before = len(d['ypaths'])
    d['ypaths'] = [p for p in d['ypaths'] if p[5] == 3 or not (p[5] == 2 or p[3] > 2.2) or not len(ct.query(rect(*p[:5]), predicate='intersects'))]
    print(f'yard ground from the picture: {len(out)} pieces, concrete {share[0] / 1e4:.1f} ha, earth {share[1] / 1e4:.1f} ha; guessed aprons dropped {before - len(d["ypaths"])}')


def finish(d, im):
    rng = np.random.default_rng(29)
    pl = Place(d)
    only_seen(pl, im)
    close_fronts(pl, rng, im)
    front_gardens(pl, rng)
    drop_scraps(pl)
    courts(pl, im)
    return d


if __name__ == '__main__':
    from z18 import Imagery
    d = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    finish(d, Imagery('data/imagery/wayback2023'))
    Path(sys.argv[2] if len(sys.argv) > 2 else sys.argv[1]).write_text(json.dumps(d, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
