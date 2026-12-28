"""Measure every road on the satellite references and write data/roads_measured.json.

Streets are measured as a whole: ways of OpenStreetMap that carry on in one another are one line, so a short piece such
as a bridge cannot swing off on its own. Per station the edges of the carriageway are read from a mask learned from the
picture (roadmask.py); the middle line is made of straight stretches and clear bends; streets end on the line of the
street they run into. Where roads meet, the real outline of the worn ground is taken from the mask: data/road_areas.json.
Then the driveways across the verge (driveways.py). Run after fetch_wayback.py; build.py reads the results.

  python -I -X utf8 scripts/measure_roads.py"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import shapely
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
from common import *
from ground import Sampler
from roadmeasure import Measure, rolling
from roadmask import RoadMask
import buildings, driveways, roadfit, streets

DS = 3.0
STREETS = ('residential', 'unclassified', 'tertiary', 'service')

ntags, ways = load_osm()
near = Polygon(boundary()).buffer(120)
highways = [(w, t['highway'], p) for w, t, p in ways if t.get('highway') and len(p) > 1]
kind = {w: h for w, h, _ in highways}
track = lambda w: kind[w] in ('track', 'path')
osm = {w: LineString(p) for w, _, p in highways}
inside = {w for w, g in osm.items() if g.intersects(near)}
first = dict(zip(kind, roadfit.fit(Sampler(), [p for _, _, p in highways], lambda x, z: near.contains(Point(x, z)))))
old = json.loads((ROOT / 'data/roads_measured.json').read_text(encoding='utf-8'))
houses = STRtree([buildings.poly(p) for p in buildings.load_parts()])
m = Measure()

# ---------------------------------------------------------------- ways that carry on in one another
ends = {}
for w, _, p in highways:
    for e in (0, 1):
        q = p[-e]
        d = np.subtract(p[-2] if e else p[1], q)
        ends.setdefault((round(q[0], 1), round(q[1], 1)), []).append((w, e, d / max(np.hypot(*d), 1e-6)))
link = {}
for at in ends.values():
    pairs = sorted(((float(a[2] @ b[2]), a, b) for i, a in enumerate(at) for b in at[i + 1:] if a[0] != b[0] and track(a[0]) == track(b[0])), key=lambda q: q[0])
    for dot, a, b in pairs:
        if dot < -math.cos(math.radians(38)) and a[:2] not in link and b[:2] not in link:
            link[a[:2]], link[b[:2]] = b[:2], a[:2]
chains, used = [], set()
for w in kind:
    if w in used:
        continue
    seq, seen = [(w, 0)], {w}                                    # (way, end that comes first)
    for grow in (1, 0):
        while True:
            v, e = seq[-1] if grow else seq[0]
            nxt = link.get((v, 1 - e if grow else e))
            if nxt is None or nxt[0] in seen:
                break
            seen.add(nxt[0])
            seq = seq + [(nxt[0], nxt[1])] if grow else [(nxt[0], 1 - nxt[1])] + seq
    used |= seen
    chains.append(seq)
print('ways', len(kind), 'streets and roads', len(chains))


def join(seq, line):
    out = []
    for w, e in seq:
        p = list(line[w]) if e == 0 else list(line[w])[::-1]
        out += p if not out else p[1:]
    return out


def resample(p, step=DS):
    p = np.asarray(p, float)[:, :2]
    p = p[np.r_[True, np.hypot(*np.diff(p, axis=0).T) > 1e-3]]
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    t = np.linspace(0, s[-1], max(2, int(round(s[-1] / step)) + 1))
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], t


def normals(p):
    d = ndimage.gaussian_filter1d(p, 1.0, axis=0, mode='nearest')
    d = np.gradient(d, axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    return np.c_[-d[:, 1], d[:, 0]]


def straighten(p, c, weight, stiff=7.0, turns=25):
    """The line closest to the measured middles c that is made of straight stretches and few bends: the bending is
    counted by its size, not its square, so that a real corner costs no more than the same turn drawn out in waves."""
    n = len(p)
    if n < 5:
        return c
    D = sparse.diags([1.0, -2.0, 1.0], [0, 1, 2], shape=(n - 2, n)).tocsr()
    q, w = c.copy(), weight.copy()
    for _ in range(turns):
        bend = np.hypot(*(D @ q).T)
        A = sparse.diags(w) + stiff * (D.T @ sparse.diags(1 / np.maximum(bend, 0.02)) @ D)
        q = np.stack([spsolve(A.tocsc(), w * c[:, k]) for k in (0, 1)], 1)
        off = np.hypot(*(q - c).T)
        w = weight / np.maximum(off / 0.6, 1.0)                 # a station that is far off counts less
    return ndimage.gaussian_filter1d(q, 1.1, axis=0, mode='nearest')


# ---------------------------------------------------------------- first lines, then the mask, then the exact lines
line = {}
for n, seq in enumerate(chains):
    if not any(w in inside for w, _ in seq):
        line[n] = np.array(join(seq, first))
        continue
    pins = [q for w, _ in seq for q in streets.PINS.get(w, ())]
    known = [q[2] for w, _ in seq if w in old for q in old[w]['p']] or [3.0 if track(seq[0][0]) else 5.0]
    p = m.centre(join(seq, first))
    for _ in range(2):
        p = m.refine(p, float(np.median(known)), pins=pins)
    line[n] = np.array(p)
typical = {n: float(np.median([q[2] for w, _ in seq if w in old for q in old[w]['p']] or [3.0 if track(seq[0][0]) else 5.0])) for n, seq in enumerate(chains)}
mask = RoadMask(m.images[1], [(line[n], typical[n]) for n in line if any(w in inside for w, _ in chains[n])], houses)
print('mask learned')

OFF = np.arange(-13.0, 13.01, 0.4)


def edges(p, nrm, skip, start):
    """Left and right edge of the carriageway, metres from the line p; NaN where the mask does not show them."""
    v = mask.at(p[:, 0, None] + nrm[:, 0, None] * OFF, p[:, 1, None] + nrm[:, 1, None] * OFF)
    L, H = np.full(len(p), np.nan), np.full(len(p), np.nan)
    for i in np.flatnonzero(~skip):
        on = v[i] > 0.5
        k = np.flatnonzero(on & (np.abs(OFF) < start))
        if not len(k):
            continue
        k = k[np.argmin(np.abs(OFF[k]))]
        a = b = k
        while a > 0 and (on[a - 1] or (a > 2 and on[a - 2] and on[a - 3])): a -= 1
        while b < len(OFF) - 1 and (on[b + 1] or (b < len(OFF) - 3 and on[b + 2] and on[b + 3])): b += 1
        if 1.6 <= (b - a + 1) * 0.4 <= 17:
            L[i], H[i] = OFF[a] - 0.45, OFF[b] + 0.45            # the mask is 0.5 m narrow against edges read by eye
    return L, H


def mouths(n, p):
    """Stations near another road: there the worn corners hide the edges."""
    out = np.zeros(len(p), bool)
    for k, q in line.items():
        if k != n:
            g = LineString(q)
            if g.distance(LineString(p)) < 12:
                out |= shapely.distance(shapely.points(p), g) < 11
    return out


width = {}
for turn in range(2):
    fresh = {}
    for n, seq in enumerate(chains):
        p, s = resample(line[n])
        if not any(w in inside for w, _ in seq) or len(p) < 4:
            fresh[n], width[n] = p, np.full(len(p), typical[n])
            continue
        nrm = normals(p)
        shut = mouths(n, p)
        L, H = edges(p, nrm, shut, 3.5 if turn == 0 else 2.0)
        lo, hi = rolling(L, 4), rolling(H, 4)
        good = np.isfinite(lo) & np.isfinite(hi)
        if good.sum() < max(4, 0.15 * len(p)):
            fresh[n], width[n] = p, np.full(len(p), typical[n])
            continue
        at = np.arange(len(p))
        lo, hi = (np.interp(at, at[good], v[good]) for v in (lo, hi))
        mid = (lo + hi) / 2
        w = np.where(good, 1.0, 0.12)
        for x, z in [q for v, _ in seq for q in streets.PINS.get(v, ())]:
            i = int(np.hypot(*(p - (x, z)).T).argmin())
            if np.hypot(*(p[i] - (x, z))) < 10:
                mid[i], w[i] = (np.array([x, z]) - p[i]) @ nrm[i], 6.0
        fresh[n] = straighten(p, p + nrm * mid[:, None], w)
        width[n] = ndimage.gaussian_filter1d(ndimage.median_filter(hi - lo, 15, mode='nearest'), 3, mode='nearest')
    line = fresh

# ---------------------------------------------------------------- every end that met another road runs on to its line
nodes, joins = [], {}
for n, seq in enumerate(chains):
    (wa, ea), (wb, eb) = seq[0], seq[-1]
    for side, (w, e) in ((0, (wa, ea)), (-1, (wb, 1 - eb))):
        q = np.array(osm[w].coords[-e])
        reach = 14 if w[0] in 'xt' else 2.0
        others = [k for k, sq in enumerate(chains) if k != n and any(osm[v].distance(Point(q)) < reach for v, _ in sq)]
        if not others:
            continue
        p = line[n]
        end = p[side]
        best = min(others, key=lambda k: LineString(line[k]).distance(Point(end)))
        goal = LineString(line[best])
        inner = p[min(8, len(p) - 1)] if side == 0 else p[-min(9, len(p))]
        ahead = end - inner
        ahead /= max(np.hypot(*ahead), 1e-6)
        hit = LineString([inner, end + ahead * 24]).intersection(goal)              # straight on, as the street came
        spots = [np.array(g.coords[0]) for g in getattr(hit, 'geoms', [hit]) if not g.is_empty]
        spot = min(spots, key=lambda g: np.hypot(*(g - end))) if spots else None
        if spot is None or np.hypot(*(spot - end)) > 18:
            g = goal.interpolate(goal.project(Point(end)))
            if Point(end).distance(g) > 18:
                continue
            spot = np.array([g.x, g.y])
        g = LineString(p)
        cut = g.project(Point(spot))
        d, keep = np.array([g.project(Point(v)) for v in p]), None
        keep = d > cut + 1.5 if side == 0 else d < cut - 1.5
        if keep.sum() < 2:
            continue
        q2, w2 = p[keep], width[n][keep]
        line[n] = np.r_[[spot], q2] if side == 0 else np.r_[q2, [spot]]
        width[n] = np.r_[w2[:1], w2] if side == 0 else np.r_[w2, w2[-1:]]
        nodes.append(spot)
        joins[n, side] = best
for x, z in [k for k, v in ends.items() if len({q[0] for q in v}) > 1]:                # crossings in the middle of streets
    nodes.append(np.array([x, z]))
for a in line:
    for b in line:
        if a < b and LineString(line[a]).distance(LineString(line[b])) < 1:
            hit = LineString(line[a]).intersection(LineString(line[b]))
            nodes += [np.array(g.coords[0]) for g in getattr(hit, 'geoms', [hit]) if not g.is_empty]

# ---------------------------------------------------------------- back to the ways, with surfaces
result, laid, codes_of = {}, {}, {}
# streets that others run into come first: their surface goes through, the other one stops at the edge
order = sorted(range(len(chains)), key=lambda n: (any(k[0] == n for k in joins), -len(line[n])))
for n in order:
    seq = chains[n]
    g = LineString(line[n])
    s = np.array([g.project(Point(q)) for q in line[n]])
    s = np.maximum.accumulate(s)
    cut = [0.0]
    for (w, e), nxt in zip(seq, seq[1:]):
        cut.append(max(cut[-1] + 1.0, g.project(Point(osm[w].coords[-(1 - e)]))))
    cut.append(g.length)
    t = np.arange(0, g.length + 0.01, DS)
    code = []
    for v in t:
        k = min(int(np.searchsorted(cut, v, 'right')) - 1, len(seq) - 1)
        q = g.interpolate(v)
        code.append(streets.surface(seq[k][0], kind[seq[k][0]], *latlon(q.x, q.y)))
    # a bridge or another short piece has the surface of the street it belongs to
    i = 0
    while i < len(code):
        j = i
        while j < len(code) and code[j] == code[i]:
            j += 1
        if 0 < i and j < len(code) and (j - i) * DS < 60:
            code[i:j] = [code[i - 1]] * (j - i)
        i = j
    for side in (0, -1):
        k = joins.get((n, side))
        if k in codes_of:
            c = codes_of[k](line[n][side])
            if c not in (0, 4) and code[side] in (0, 4):
                reach = int((float(np.median(width[k])) / 2 + 1.5) / DS) + 1
                code[slice(0, reach) if side == 0 else slice(-reach, None)] = [c] * min(reach, len(code))
    codes_of[n] = lambda q, g=g, code=code: code[min(int(round(g.project(Point(q)) / DS)), len(code) - 1)]
    laid[n] = (t, code)
    for k, (w, e) in enumerate(seq):
        a, b = cut[k], cut[k + 1]
        d = np.unique(np.r_[a, t[(t > a + 0.5) & (t < b - 0.5)], b])
        rows = []
        for v in d if e == 0 else d[::-1]:
            q, c = g.interpolate(v), code[min(int(round(v / DS)), len(code) - 1)]
            lo, hi, _ = streets.WIDTH[c]
            wide = streets.MAIN_HIGHWAY_WIDTH if kind[w] == 'trunk' else float(np.clip(np.interp(v, s, width[n]), lo, hi))
            rows.append([round(q.x, 2), round(q.y, 2), round(wide, 2), int(c)])
        result[w] = dict(p=rows, drives=[])

# ---------------------------------------------------------------- the worn ground where roads meet
chain_of = {w: n for n, seq in enumerate(chains) for w, _ in seq}
strips = {w: unary_union([LineString([a[:2], b[:2]]).buffer((a[2] + b[2]) / 4 + 0.05) for a, b in zip(r['p'], r['p'][1:]) if a[:2] != b[:2]]) for w, r in result.items()}
stree, sid = STRtree(list(strips.values())), list(strips)
spots = []
for q in nodes:
    if near.contains(Point(q)) and all(np.hypot(*(q - o)) > 14 for o in spots):
        spots.append(q)
STEP, R = 0.4, 24.0
u = np.arange(-R, R + 0.01, STEP)
disc = np.hypot(*np.meshgrid(u, u)) <= R
ball = lambda r: np.hypot(*np.mgrid[-r:r + STEP / 2:STEP, -r:r + STEP / 2:STEP]) <= r
areas = []
for q in spots:
    X, Z = np.meshgrid(q[0] + u, q[1] + u)
    here = [sid[k] for k in stree.query(Point(q).buffer(R))]
    if len(here) < 2:
        continue
    road = shapely.contains_xy(unary_union([strips[w] for w in here]).buffer(0), X, Z)
    bare = (mask.at(X, Z) > 0.5) & disc
    bare = ndimage.binary_closing(bare | road, ball(1.2)) & disc
    bare = ndimage.binary_opening(bare, ball(1.9)) | road                          # narrower strips are driveways and paths
    bare &= ndimage.distance_transform_edt(~road) * STEP < 11                      # what lies further off is a yard or a field
    lab, k = ndimage.label(bare)
    c = len(u) // 2
    seed = lab[c - 4:c + 5, c - 4:c + 5]
    if not seed.any():
        continue
    bare = lab == np.bincount(seed[seed > 0]).argmax()
    bare = ndimage.gaussian_filter(bare.astype(np.float32), 0.9 / STEP) > 0.5      # rounded outline
    extra = bare & ~road
    if extra.sum() * STEP ** 2 < 6:
        continue
    lab, k = ndimage.label(~bare & disc)
    size = ndimage.sum(np.ones_like(lab), lab, np.arange(1, k + 1)) * STEP ** 2
    bare |= np.isin(lab, 1 + np.flatnonzero(size < 9))                             # no islands smaller than a car
    from contour import outline
    shape = outline(bare, q[0] - R, q[1] - R, STEP)
    core = Point(q).buffer(5)
    codes, paved = [], set()
    for w in here:
        if strips[w].intersects(core):
            r = result[w]['p']
            i = int(np.argmin([math.dist(v[:2], q) for v in r]))
            codes.append(r[i][3])
            if r[min(i + 4, len(r) - 1)][3] in (0, 4) or r[max(i - 4, 0)][3] in (0, 4):
                paved.add(chain_of[w])
    for g in getattr(shape, 'geoms', [shape]):
        if g.area > 20:
            areas.append(dict(at=[round(float(v), 1) for v in q], k=sorted(set(int(v) for v in codes)), paved=len(paved),
                              ring=[[round(x, 1), round(z, 1)] for x, z in g.exterior.coords[:-1]],
                              holes=[[[round(x, 1), round(z, 1)] for x, z in h.coords[:-1]] for h in g.interiors]))
(ROOT / 'data/road_areas.json').write_text(json.dumps(areas, separators=(',', ':')), encoding='utf-8')
print('junctions', len(spots), 'with worn ground beyond the streets', len(areas))

# ---------------------------------------------------------------- driveways
judge = driveways.learned()
worn = unary_union([Polygon(a['ring'], a['holes']).buffer(0) for a in areas])
shapely.prepare(worn)
every = unary_union(list(strips.values()))
shapely.prepare(every)
for n, seq in enumerate(chains):
    if kind[seq[0][0]] not in STREETS or len(line[n]) < 14 or not any(w in inside for w, _ in seq):
        continue
    p, s = resample(line[n])
    w = np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, len(width[n])), width[n])
    rows = [r for side in (-1, 1) for r in driveways.candidates(m.images[1], p, w, side, houses)]
    for d in driveways.entrances([r for r in rows if near.contains(Point(r['x'], r['z']))], judge):
        g = LineString([d[:2], d[2:4]])
        if g.intersection(worn).length > 0.55 * g.length or g.intersection(every).length > 3.0:
            continue                                             # the worn corner of a junction, or another road
        v = min((v for v, _ in seq), key=lambda v: strips[v].distance(Point(d[:2])))
        result[v]['drives'].append(d)
(ROOT / 'data/roads_measured.json').write_text(json.dumps(result, separators=(',', ':')), encoding='utf-8')
for n, seq in enumerate(chains):
    if len(line[n]) > 130 and any(w in inside for w, _ in seq):
        print('+'.join(w for w, _ in seq)[:60], len(line[n]) * 3, 'm  width', round(float(np.median(width[n])), 1), ' driveways', sum(len(result[w]['drives']) for w, _ in seq))
print('ways', len(result), 'driveways', sum(len(r['drives']) for r in result.values()))
