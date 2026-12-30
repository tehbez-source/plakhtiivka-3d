"""Turn the raw data into web/scene.json consumed by the viewer."""
import base64, io, json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union
from shapely.strtree import STRtree
import shapely

from common import *
from ground import Sampler, chunk_texture
import buildings as B
import frontyards
import seen_from_street
import trees as T
import roadfit
import fences as FN
import works
import yards
import streets
import big_buildings
import centre
import cemetery
from z18 import Imagery
from landmarks import LANDMARKS

rng = np.random.default_rng(3)
ntags, ways = load_osm()
bound = Polygon(boundary()).buffer(0)
R = lambda v: round(float(v), 1)
R2 = lambda v: round(float(v), 2)

# ---------------------------------------------------------------- terrain
# the ground surface is made in relief.py; heights are metres above `base`
import relief
terrain = relief.Terrain(ways)
nx, nz, GX, GZ = relief.nx, relief.nz, relief.GX, relief.GZ
H, height = terrain.H, terrain.height

# ---------------------------------------------------------------- water
water_polys, water, base = terrain.water_polys, terrain.water, terrain.base


# ---------------------------------------------------------------- roads
def resample(pts, step):
    ls = LineString(pts)
    n = max(1, int(ls.length / step) + 1)
    return [ls.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)]


WATER_SEEN = [Imagery('data/imagery/wayback2023'), Imagery()]
roads, road_geo, streams, drives = [], [], [], []
sampler = Sampler()
# centre lines, widths, surfaces and driveways measured on the satellite references (measure_roads.py)
measured = json.loads((ROOT / 'data/roads_measured.json').read_text(encoding='utf-8'))
# class of road: 0 main street or highway, 1 village street, 2 track
seen_tracks = json.loads((ROOT / 'data/tracks_seen.json').read_text(encoding='utf-8'))      # find_tracks.py
not_there = [Point(x, z).buffer(r) for x, z, r in seen_tracks['drop']]
CLASS = dict(trunk=0, secondary=0, tertiary=0, unclassified=1, residential=1, service=1, track=2, path=2)
for wid, t, pts in ways:
    if len(pts) < 2:
        continue
    if t.get('waterway') in ('river', 'stream'):
        pts = roadfit.fit(sampler, [pts], lambda x, z: bound.buffer(60).contains(Point(x, z)), roadfit.channelness)[0]
        line = LineString(pts).intersection(box(X0, Z0, X1, Z1))
        for part in getattr(line, 'geoms', [line]):
            if part.length > 5:
                streams.append(dict(w=8 if t['waterway'] == 'river' else 5,
                                    p=[[R(x), R(z)] for x, z in resample(part.coords, 7)]))
    hw = t.get('highway')
    if hw not in CLASS or wid not in measured:
        continue
    drives += measured[wid]['drives']
    samples = np.array(measured[wid]['p'])
    inside_ = np.array([cemetery.AREA.contains(Point(q)) for q in samples[:, :2]])
    samples[inside_, 2] = np.minimum(samples[inside_, 2], 3.2)                   # lanes among the graves: two ruts, one lane asphalted 2.5 m wide in 2023
    cls = 0 if 'Центральна' in t.get('name', '') else CLASS[hw]
    line = LineString(samples[:, :2]).intersection(box(X0, Z0, X1, Z1))
    if hw in ('track', 'path', 'service', 'unclassified') and not t.get('name'):
        line = line.difference(unary_union(not_there))
    for part in getattr(line, 'geoms', [line]):
        if part.length <= 3:
            continue
        pp = resample(part.coords, 7)
        near = [int(np.argmin(np.hypot(samples[:, 0] - x, samples[:, 1] - z))) for x, z in pp]
        code = [int(samples[k, 3]) for k in near]
        start = 0
        for i in range(1, len(pp)):
            if i == len(pp) - 1 or code[i] != code[start]:
                widths = [float(samples[k, 2]) for k in near[start:i + 1]]
                width = float(np.median(widths))
                roads.append(dict(w=R(width), k=code[start], c=cls, ws=[R(v) for v in widths],
                                  p=[[R(x), R(z)] for x, z in pp[start:i + 1]]))
                road_geo.append((pp[start:i + 1], width))
                start = i


bed = unary_union([LineString(st['p']).buffer(8) for st in streams])                 # a track along the bank stays on the bank
for q in seen_tracks['tracks']:
    line = LineString(q['p']).difference(bed)
    for part in getattr(line, 'geoms', [line]):
        if part.length < 12:
            continue
        pp = resample(part.coords, 7)
        roads.append(dict(w=q['w'], k=q['k'], c=2, ws=[q['w']] * len(pp), p=[[R(x), R(z)] for x, z in pp]))
        road_geo.append((pp, q['w']))
# driveways that end in the grass and do not go on in the picture
nowhere = [Point(x, z) for x, z, kind in seen_tracks['dead'] if kind == 'drive']
drives = [d for d in drives if not any(p.distance(Point(d[:2])) < 1.5 or p.distance(Point(d[2:4])) < 1.5 for p in nowhere)]

# named streets, for the labels of the viewer
named = {}
for wid, t, pts in ways:
    if wid in streets.NAMES and wid in measured:
        line = LineString(np.array(measured[wid]['p'])[:, :2]).intersection(box(X0, Z0, X1, Z1))
        for part in getattr(line, 'geoms', [line]):
            if part.length > 20:
                named.setdefault(streets.NAMES[wid], []).append([[R(x), R(z)] for x, z in resample(part.coords, 20)])
street_names = [dict(name=dict(uk=uk, en=en), sure=sure, lines=lines) for (uk, en, sure), lines in named.items()]


def landuse(*vals, key='landuse'):
    return [Polygon(p).buffer(0) for _, t, p in ways if t.get(key) in vals and len(p) > 3]


# ---------------------------------------------------------------- river crossings and dam
dam_line = []
for wid, t, pts in ways:
    if t.get('waterway') == 'dam' and len(pts) > 1:
        dam_line = [[R(x), R(z)] for x, z in pts]
# the river bed, the graded streets and the dam are laid into the ground (relief.py); streams get their water heights
CHANNEL, crossings = terrain.shape(roads, road_geo, streams, dam_line)
river_lines = [LineString(st['p']) for st in streams]
# where the bed holds reeds and mud and where water stands open: the darkest pixels across the channel in both pictures
for st in streams:
    q = np.array(st['p'], float)
    d = np.gradient(q, axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    wet = []
    for im in WATER_SEEN:
        c = np.stack([im.sample(q[:, 0] - d[:, 1] * o, q[:, 1] + d[:, 0] * o) for o in np.arange(-2.5, 2.6, 0.5)], 1)
        dark, known = c.mean(-1) < 34, c.mean(-1).min(1) > 0          # reeds and mud are brown, open water nearly black
        wet.append(np.where(known, (dark.mean(1) * 1.6).clip(0, 1), 0.3))
    open_ = 0.7 * np.maximum(*wet) + 0.3 * np.minimum(*wet)
    k = np.ones(5) / 5
    st['reed'] = [round(float(v), 2) for v in 1 - np.convolve(np.pad(open_, 2, mode='edge'), k, 'valid')]
print('channel under reeds: %.0f %%' % (100 * np.mean([v > 0.8 for st in streams for v in st['reed']])))
river_zone = unary_union([g.buffer(CHANNEL['top']) for g in river_lines])
shapely.prepare(river_zone)
if water and dam_line:
    lake = max(range(len(water_polys)), key=lambda i: water_polys[i].area)
    water[lake]['dam'] = 1
print('crossings', len(crossings), 'dam points', len(dam_line))

# ---------------------------------------------------------------- hand-placed objects
def from_panel(px_, py_, origin, centre_ll):
    """Pixel of the 160 m satellite close-up -> local metres."""
    cx, cz = xz(*centre_ll)
    s = 160 / 496
    return cx + (px_ - (origin[0] + 248)) * s, cz + (py_ - (origin[1] + 248)) * s


silos = []
east, west = ((1002, 540), (46.1025, 29.7328)), ((502, 540), (46.1030, 29.7266))
for a, b in (((1190, 968), (1262, 748)), ((1218, 980), (1290, 760))):
    for i in range(11):
        t = i / 10
        silos.append((*from_panel(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, *east), 3.0, 9, 0))
for a, b in (((595, 727), (728, 762)), ((578, 752), (725, 790)), ((566, 775), (720, 808))):
    for i in range(7):
        t = i / 6
        silos.append((*from_panel(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, *west), 2.7, 8, 0))
for p in ((510, 655), (538, 656), (570, 660)):
    silos.append((*from_panel(*p, *west), 4.5, 10, 0))
for p in ((840, 663), (874, 678)):
    silos.append((*from_panel(*p, *west), 4.5, 6, 1))
elevator = [from_panel(1286, 722, *east)]

# ---------------------------------------------------------------- buildings
# roofs traced on the satellite reference (detect_roofs.py, fit_buildings.py) with the hand corrections on top
parts_b = B.tidy(B.load_parts())
parts_b = [p for p in parts_b if not any(B.poly(p).distance(Point(q)) < 2 for q in centre.NOT_BUILDINGS)
           and not any(x0 < p['x'] < x1 and z0 < p['z'] < z1 for x0, z0, x1, z1 in works.NOT_SHEDS)]
foot = [B.poly(p) for p in parts_b]
# the round silos as traced one by one; of the list above only the rusty tanks stay
silos = [(x, z, r, 10 if r > 4 else 8.5, 0) for x, z, r in big_buildings.SILOS] + [(x, z, r, 6.5, 0) for x, z, r in works.SILOS] + [s for s in silos if s[4]]
# lanes that were measured a few metres off run into houses: such a stretch is moved over until it is clear of them
ftree = STRtree(foot)
moved = 0
for r, g in zip(roads, road_geo):
    pts = np.array(g[0], float)
    if r['c'] == 0 or len(pts) < 5:
        continue
    start = pts.copy()
    for _ in range(12):
        push = np.zeros_like(pts)
        for i, (x, z) in enumerate(pts):
            pt, want = Point(x, z), min(r['ws'][i], 4.4) / 2 + 0.8
            for k in ftree.query(pt.buffer(want + 0.5)):
                b = foot[k]
                if b.area < 14:
                    continue
                inside, near = b.contains(pt), b.exterior.interpolate(b.exterior.project(pt))
                d = pt.distance(near)
                if inside or d < want:
                    v = np.array([near.x - x, near.y - z]) * (1 if inside else -1) / max(d, 0.05)
                    push[i] += v * (d + want if inside else want - d)
        if not np.abs(push).max() > 0.15:
            break
        push = np.stack([np.convolve(np.pad(push[:, k], 2, 'edge'), [0.15, 0.5, 1, 0.5, 0.15], 'valid') for k in (0, 1)], 1)
        push[[0, -1]] = 0
        pts += np.clip(push, -2.5, 2.5) * 0.6
    shift = np.hypot(*(pts - start).T).max()
    if 0.3 < shift < 9:
        moved += 1
        r['p'] = [[R(x), R(z)] for x, z in pts]
        g[0][:] = [tuple(p) for p in pts]
print('lanes moved clear of houses:', moved)
# long narrow things on the verge are lorries and trailers, not buildings
def lorry(g):
    c = list(g.minimum_rotated_rectangle.exterior.coords)
    a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    if min(a, b) > 3.9 or max(a, b) < 2.2 * min(a, b) or max(a, b) > 19:
        return False
    return any(r['c'] < 2 and LineString(p).distance(g.centroid) < w / 2 + 5.5 for r, (p, w) in zip(roads, road_geo))


n_all = len(foot)
parts_b = [p for g, p in zip(foot, parts_b) if p.get('hand') or p['L'] * p['W'] > 40 or not lorry(g)]
foot = [B.poly(p) for p in parts_b]
print('parked lorries dropped:', n_all - len(foot))
# outlines lying on a carriageway are parked vehicles or heaps mistaken for roofs
carriageway = unary_union([LineString(p).buffer(max(w / 2 - 0.3, 1.0)) for p, w in road_geo])
shapely.prepare(carriageway)
on_road = [carriageway.intersects(g) and carriageway.intersection(g).area > 0.35 * g.area for g in foot]
print('outlines on the road dropped:', sum(on_road))
parts_b = [p for p, bad in zip(parts_b, on_road) if not bad or p.get('hand')]
# large buildings traced by hand replace the automatic outlines they cover
big_polys = [Polygon(big_buildings.corners(e, part)) for e in big_buildings.BUILDINGS for part in e['parts']]
if big_polys:
    big_geo = unary_union(big_polys)
    parts_b = [p for p in parts_b if B.poly(p).intersection(big_geo).area < 0.3 * p['L'] * p['W']]
foot = [B.poly(p) for p in parts_b]
lm = {m['id']: m for m in LANDMARKS}
for m in LANDMARKS:
    m['x'], m['z'] = centre.OBJECTS[m['object']]['p'] if 'object' in m else xz(m['lat'], m['lon'])

church_pt = Point(lm['church']['x'], lm['church']['z'])
dk_pt = Point(lm['dk']['x'], lm['dk']['z'])
dk_fp = min((g for g in B.footprints(ways) if g.distance(dk_pt) < 25), key=lambda g: (g.area < 500, g.distance(dk_pt)))  # its axis and plan were checked against the picture
silo_geo = unary_union([Point(x, z).buffer(r) for x, z, r, h, c in silos])

imagery = WATER_SEEN
B.roof_tones(parts_b, *imagery)
out_b, kept = [], []
# footprints wrongly detected on the two monument plots
plots = unary_union([Point(*xz(46.094810, 29.718060)).buffer(8), Point(*xz(46.095846, 29.714210)).buffer(6)])


def palette(colours, hex_):
    if hex_ not in colours:
        colours.append(hex_)
    return colours.index(hex_)


farm_zone = unary_union(landuse('farmyard', 'industrial'))
houses_of = {}
for p, g in zip(parts_b, foot):
    c = g.centroid
    if c.distance(church_pt) < 17 or g.intersection(dk_fp).area > 0.3 * g.area or g.intersection(silo_geo).area > 0.2 * g.area or plots.intersects(g):
        continue
    kept.append(g)
    houses_of.setdefault(p['group'], []).append((p, g))
for members in houses_of.values():
    members.sort(key=lambda m: -m[1].area)
    # what touches stands on one floor level, unless the yard climbs too much for that
    level = {}
    for p, g in members:
        h = [height(*q) for q in list(g.exterior.coords)[:4]]
        level[id(p)] = (min(h), max(h))
    low, high = min(v[0] for v in level.values()), max(v[1] for v in level.values())
    one_level = high - low < 1.3
    wall = int(rng.choice([0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 7]))
    made = {}
    barn = any(p['L'] * p['W'] > 450 for p, _ in members)
    # the pieces of one house come right after their main body, lean-tos last: they take their heights from it
    for p, g in sorted(members, key=lambda m: (m[0]['lean'] is not None, m[0].get('line') is not None, -m[1].area)):
        c = g.centroid
        inside = bound.buffer(25).contains(c)
        body = g.area + sum(q['L'] * q['W'] for q, _ in members if q.get('line') is p)
        style = None
        for m in LANDMARKS:
            s = m.get('style')
            if s and body >= s['min_area'] and c.distance(Point(m['x'], m['z'])) < s['radius']:
                style = s
        farm = barn or farm_zone.contains(c) or body > 450
        roof, host = p['roof'], p.get('line') or p['lean']
        of = made.get(id(host)) if host is not None else None
        if p.get('line') is not None and of:
            kind, wh = of['kind'], of['wh']                        # one long roof in two pieces
        elif p['lean'] is not None and of:
            kind = 0
            wh = max(of['wh'] - min(max(p['W'] * 0.16, 0.45), 1.35) - 0.15, 1.7)
        elif style:
            kind, wh = 3, 3.4 * style['floors']
        elif farm and body > 60:
            kind, wh = 2, rng.uniform(3.0, 4.2)
        elif body < 38 or roof == B.MONO and body < 60:
            kind, wh = 0, rng.uniform(1.9, 2.4)
        elif body < 85 and not (p['tie'] & 4 and any(q['L'] * q['W'] >= 85 for q, _ in members)):
            kind, wh = 0, rng.uniform(2.2, 2.8)
        elif body < 85:
            kind, wh = 1, 2.9                                      # wing of a house
        else:
            kind, wh = 1, rng.uniform(2.8, 3.4)
        if p['tie'] & 4 and not style:
            near_house = [made[id(q)] for q, _ in members if id(q) in made and made[id(q)]['kind'] in (1, 2) and B.poly(q, 0.3).intersects(g)]
            if near_house:
                kind, wh = near_house[0]['kind'], near_house[0]['wh']
        # four slopes cannot be told apart from two in the picture; they go with compact new houses under sheet
        if kind == 1 and roof == B.GABLE and not p['tie'] and p['L'] < 1.45 * p['W'] and B.is_metal(p['rc']) and p['split'] is None:
            roof = B.HIP
        made[id(p)] = dict(kind=kind, wh=wh)
        ang = p['ang']
        if roof == B.MONO and 'high' in p and (p['high'][0] - p['x']) * -math.sin(ang) + (p['high'][1] - p['z']) * math.cos(ang) < 0:
            ang += math.pi                                         # the high side of a one-slope roof is +v
            p['tie'] = p['tie'] & 4 | (p['tie'] & 1) << 1 | (p['tie'] & 2) >> 1
            if p['split'] is not None:
                p['split'], p['rc'], p['rc2'] = -p['split'], p['rc2'], p['rc']
        ang = (ang + math.pi) % (2 * math.pi) - math.pi
        # the outline is the roof; the walls stand back by the overhang (web/src/houses.js)
        o, og = ((0.42, 0.36) if kind == 1 else (0.46, 0.40) if kind == 3 else (0.24, 0.20)) if inside else (0.16, 0.14)
        if roof == B.RUIN:
            o = og = 0.0
        if roof == B.HIP:
            og = o
        ends = [0 if p['tie'] & b else og for b in (1, 2)]
        L, W = p['L'] - ends[0] - ends[1], p['W'] - 2 * o
        shift = (ends[0] - ends[1]) / 2
        cx, cz = p['x'] + shift * math.cos(ang), p['z'] + shift * math.sin(ang)
        roofc = palette(B.ROOFS, style['roof']) if style else p['rc']
        wallc = palette(B.WALLS, style['wall']) if style else (8 if kind == 2 or (kind == 0 and rng.random() < 0.4) else wall)
        lo, hi = (low, high) if one_level else level[id(host)] if host is not None and id(host) in level else level[id(p)]
        item = [R2(cx), R2(cz), R2(L), R2(W), round(ang, 4), R(wh), roof, roofc, wallc, kind, R(lo), R(hi), int(inside)]
        two = p['split'] is not None and not style
        if p['tie'] or two:
            item.append(p['tie'])
        if two or 'span' in p:
            item += [R2(p['split'] - shift) if two else None, p['rc2'] if two else 0]
        if 'span' in p:                                            # wing wider than its house: roof as high as over this width
            item.append(R2(p['span']))
        out_b.append(item)
print('building parts:', len(out_b), 'wings', sum(p['tie'] & 4 > 0 for p in parts_b), 'lean-tos', sum(p['lean'] is not None for p in parts_b),
      'roofs two slopes / four / one / none', [sum(b[6] == k for b in out_b) for k in (0, 1, 2, 4)])

big = []
for e in big_buildings.BUILDINGS:
    parts = []
    for part in e['parts']:
        ring = big_buildings.corners(e, part)
        h = [height(*p) for p in ring]
        x, z = (ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2
        parts.append(dict(part, x=R(x), z=R(z), ang=round(math.radians(part['ang']), 3), gmin=R(min(h)), gmax=R(max(h))))
    big.append(dict(id=e['id'], parts=parts))
kept += big_polys

# Culture house frame: long axis of its footprint, front facing the square (west)
c = list(dk_fp.minimum_rotated_rectangle.exterior.coords)
edges = [(c[1][0] - c[0][0], c[1][1] - c[0][1]), (c[2][0] - c[1][0], c[2][1] - c[1][1])]
e = max(edges, key=lambda v: math.hypot(*v))
ang = math.atan2(e[1], e[0])
if math.cos(ang) > 0:
    ang += math.pi  # axis points from the back towards the facade
mc = dk_fp.minimum_rotated_rectangle.centroid
dk = dict(x=R(mc.x), z=R(mc.y), ang=round(ang, 3), L=R(math.hypot(*e)), y=R(height(mc.x, mc.y)))
lm['dk']['x'], lm['dk']['z'] = mc.x, mc.y

# ---------------------------------------------------------------- fences along village streets
btree = STRtree(kept)
road_polys = [LineString(p).buffer(w / 2 + 1.2) for p, w in road_geo]
rtree_lines = road_polys
rtree = STRtree(rtree_lines)
# no street fences across the two open squares of the centre (read from satellite imagery)
squares = unary_union([Polygon(r).buffer(0) for r in centre.PLAZAS] + [Polygon(r).buffer(0) for r in centre.ZONES])
# drop driveways that run into a building
drives = [d for d in drives if not any(kept[k].intersects(LineString([d[:2], d[2:4]]))
                                       for k in btree.query(LineString([d[:2], d[2:4]])))
          and not squares.contains(Point(d[0], d[1]))]
# what lies along another road is the mouth of that road, not an entrance
road_area_all = unary_union(road_polys)
shapely.prepare(road_area_all)
drives = [d for d in drives if LineString([d[:2], d[2:4]]).intersection(road_area_all).length < 3.4]
# a road does not run through a house: where a wall stands close to its middle line it is narrower there
for r in roads:
    for i, p in enumerate(r['p']):
        pt = Point(p)
        gap = min((kept[k].distance(pt) for k in btree.query(pt.buffer(6))), default=99)
        if 1.7 < gap < r['ws'][i] / 2 + 0.7:
            r['ws'][i] = R(max(2 * (gap - 0.7), 2.2))
# on the causeway the carriageway lies between the two pavements
cause = Polygon(centre.CAUSEWAY_N + centre.CAUSEWAY_S[::-1]).buffer(0)
cause_n, cause_s = LineString(centre.CAUSEWAY_N), LineString(centre.CAUSEWAY_S)
for r in roads:
    for i, p in enumerate(r['p']):
        if cause.contains(Point(p)):
            a, b = (g.interpolate(g.project(Point(p))) for g in (cause_n, cause_s))
            r['p'][i] = [R((a.x + b.x) / 2), R((a.y + b.y) / 2)]
            r['ws'][i] = R(max(a.distance(b) - 4.6, 5.5))
# cars go round the New Year tree on the market square (web/src/holiday.js)
tree_xz = xz(46.096066, 29.714015)
for r in roads:
    for p in r['p']:
        d = math.dist(p, tree_xz)
        if d < 9.5:
            p[0], p[1] = (R(t + (v - t) / max(d, 0.1) * 9.5) for v, t in zip(p, tree_xz))
# the real edge of the carriageway, station by station, plus a strip of verge
edges = []
for r in roads:
    for (a, wa), (b_, wb) in zip(zip(r['p'], r['ws']), zip(r['p'][1:], r['ws'][1:])):
        edges.append(LineString([a, b_]).buffer(max(wa, wb) / 2 + 1.5))
# worn ground where roads meet: outline from the picture (measure_roads.py), without what the buildings and squares cover
road_areas = []
yards_of_centre = [Polygon(r).buffer(0) for r in centre.ZONES] + [cause.buffer(1)]
for a in json.loads((ROOT / 'data/road_areas.json').read_text(encoding='utf-8')):
    g = Polygon(a['ring'], a['holes']).buffer(0)
    g = g.difference(unary_union([kept[k].buffer(0.7) for k in btree.query(g)] + big_polys + yards_of_centre)).buffer(-0.4, quad_segs=2).buffer(0.4, quad_segs=2).simplify(0.3)
    for part in getattr(g, 'geoms', [g]):
        if part.area < 15 or not bound.buffer(120).intersects(part):
            continue
        # asphalt only where every road is paved: else the corners are the earth that wheels have laid bare
        kind = 4 if a['paved'] > 1 or all(k in (0, 4) for k in a['k']) else 1 if 1 in a['k'] and 5 not in a['k'] else 5
        road_areas.append(dict(k=kind, r=[[R(x), R(z)] for x, z in part.exterior.coords[:-1]], h=[[[R(x), R(z)] for x, z in q.coords[:-1]] for q in part.interiors]))
        edges.append(part.buffer(1.0))
print('worn junctions', len(road_areas))
blocked = unary_union([squares, river_zone] + edges + big_polys)
streets_for_fences = [(p, w) for r, (p, w) in zip(roads, road_geo) if r['c'] <= 1 and w >= 3.4]
fences, corridors, fence_sides = FN.build(imagery, streets_for_fences, kept, unary_union([blocked] + [Point(*xz(la, lo)).buffer(r) for la, lo, r in centre.NO_FENCES]),
                             drives, bound, rng, homes=[g for g in kept if g.area < 420 and not farm_zone.contains(g.centroid)])
yard_zone = unary_union([Polygon(r).buffer(0) for r in centre.ZONES] + [farm_zone, river_zone] + [e.buffer(0.8) for e in edges] + big_polys)
shapely.prepare(yard_zone)
between = FN.lots(imagery[0], fence_sides, [g for g in kept if not farm_zone.contains(g.centroid)], drives, yard_zone, bound, rng)
print('fences between yards', len(between), 'km', round(sum(math.dist(f[:2], f[2:4]) for f in between) / 1000, 1))
fences += between
for pts, style, colour in centre.FENCES:
    for a, b_ in zip(pts, pts[1:]):                     # a shed in the line of a fence takes its place
        run = LineString([a, b_])
        for k in btree.query(run, predicate='intersects'):
            run = run.difference(kept[k])
        fences += [[*map(R2, q.coords[0]), *map(R2, q.coords[-1]), colour, style] for q in getattr(run, 'geoms', [run]) if q.length > 0.3]
for walls_, style in ((works.WALLS, 11), (works.WHITE_WALLS, 7)):
    for wall in walls_:
        run = LineString(wall).difference(unary_union([e.buffer(0.6) for e in edges]))      # open where a road goes through
        for q in getattr(run, 'geoms', [run]):
            fences += [[*map(R2, a), *map(R2, b_), 0, style] for a, b_ in zip(q.coords, list(q.coords)[1:])]
for wall in cemetery.WALLS:                             # high slabs; the side to the village is white with oval openings
    side = 13 if wall in cemetery.WHITE else 11
    fences += [[*map(R2, a), *map(R2, b_), 1, side] for a, b_ in zip(wall, wall[1:])]
print('fences', len(fences), 'driveways', len(drives))

# ---------------------------------------------------------------- yard details
def path_xz(*pts):
    return [[R(a), R(b)] for a, b in resample([xz(*p) for p in pts], 6)]


# vine pergolas beside some houses, where they fit
pergolas, placed = [], []
for b in out_b:
    x, z, L, W, ang = b[:5]
    if b[9] != 1 or not b[12] or rng.random() > 0.16:
        continue
    side = 1 if rng.random() < 0.5 else -1
    cx, cz = x - math.sin(ang) * side * (W / 2 + 1.9), z + math.cos(ang) * side * (W / 2 + 1.9)
    pl = min(L * 0.7, 7.0)
    g = Polygon([(cx + a * math.cos(ang) * pl / 2 - c * math.sin(ang) * 1.5,
                  cz + a * math.sin(ang) * pl / 2 + c * math.cos(ang) * 1.5) for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    if (any(kept[k].intersects(g) for k in btree.query(g)) or any(rtree_lines[k].intersects(g) for k in rtree.query(g))
            or any(q.intersects(g) for q in placed)):
        continue
    placed.append(g)
    pergolas.append([R(cx), R(cz), R(pl), 3.0, ang, R(height(cx, cz))])

# entrance porch of the clinic: walk from outside towards the wall of the building
porches = []
for lat, lon, out_ang in ((46.092825, 29.724540, 1.91),):
    px0, pz0 = xz(lat, lon)
    ray = LineString([(px0 + 14 * math.cos(out_ang), pz0 + 14 * math.sin(out_ang)),
                      (px0 - 14 * math.cos(out_ang), pz0 - 14 * math.sin(out_ang))])
    hits = [ray.project(Point(c)) for k in btree.query(ray) for c in shapely.get_coordinates(ray.intersection(kept[k]))]
    if hits:
        q = ray.interpolate(min(hits))
        porches.append([R(q.x), R(q.y), out_ang, R(height(q.x, q.y))])
    else:
        print('porch: no wall found')

stones = []
paths = []
garden = path_xz((46.093215, 29.724170), (46.092965, 29.725360), (46.092405, 29.724850), (46.092730, 29.723830),
                 (46.093215, 29.724170))

# ---------------------------------------------------------------- trees
paved = [Polygon(r).buffer(0) for r in centre.PLAZAS] + [Polygon(r).buffer(0.3) for r, _ in centre.AREAS] \
    + [LineString(p).buffer(w / 2 + 0.3) for p, w, _ in centre.WALKS]
keep_clear = [Point(*centre.OBJECTS[k]['p']).buffer(r) for k, r in (('uprising', 6), ('memorial', 6), ('sign', 7), ('circle', 3), ('kiosk', 4))]
keep_clear += [Point(*xz(46.09585, 29.71322)).buffer(3.5)] + [LineString(p).buffer(1.6) for p, _, _ in centre.HEDGES]
keep_clear += [LineString([p[:2], p[2:4]]).buffer(0.7) for p in fences] + [Point(*xz(46.094400, 29.719540)).buffer(8)] + paved
keep_clear += [dk_fp, silo_geo.buffer(1.5)] + landuse('pitch', key='leisure')
keep_clear += [Polygon(a['r'], a['h']).buffer(0.8) for a in road_areas]
keep_clear += works.clear()
church_fp = [g for g in foot if g.distance(church_pt) < 3]
trees = T.build(kept + [dk_fp] + church_fp, [(p, max(r['ws'])) for r, (p, w) in zip(roads, road_geo)] + [([d[:2], d[2:4]], d[4] - 1.0) for d in drives], water_polys, keep_clear)
trees = [[R(x), R(z), round(float(s), 2), k, R(h)] for x, z, s, k, h in trees if X0 + 5 < x < X1 - 5 and Z0 + 5 < z < Z1 - 5]


# ---------------------------------------------------------------- street furniture
rng2 = np.random.default_rng(11)
road_area = unary_union([e.buffer(-1.0) for e in edges] + [Polygon(a['r'], a['h']).buffer(0.6) for a in road_areas])
shapely.prepare(road_area)
poles, wires, drops = [], [], []
taken = []
for r, (pts, w) in zip(roads, road_geo):
    if r['c'] > 1 or w < 3.6:
        continue
    line, side, last = LineString(pts), 1 if rng2.random() < 0.5 else -1, None
    for d in np.arange(6, line.length, 36):
        q = np.array(line.interpolate(d).coords[0])
        t = np.array(line.interpolate(min(d + 1, line.length)).coords[0]) - np.array(line.interpolate(max(d - 1, 0)).coords[0])
        t /= max(np.linalg.norm(t), 1e-6)
        nrm = np.array([-t[1], t[0]]) * side
        p = q + nrm * (w / 2 + 1.5)
        for v_ in drives:                                                           # not in the way of a gate
            if math.hypot(v_[0] - p[0], v_[1] - p[1]) < 25 and LineString([v_[:2], v_[2:4]]).distance(Point(p)) < v_[4] / 2 + 0.5:
                p = p + t * (v_[4] + 1.2)
                break
        pt = Point(p)
        if (not bound.contains(pt) or road_area.contains(pt) or squares.contains(pt) or river_zone.contains(pt) or any(kept[k].distance(pt) < 0.5 for k in btree.query(pt.buffer(1)))
                or any(np.hypot(*(p - o)) < 14 for o in taken) or plots.distance(pt) < 4):
            last = None
            continue
        ang = math.atan2(-nrm[1], -nrm[0])
        taken.append(p)
        poles.append([R(p[0]), R(p[1]), round(ang, 3), 0])                          # lamps.py says later which carry a lamp
        i = len(poles) - 1
        if last is not None and np.hypot(*(p - taken[last])) < 50:
            wires.append([last, i])
        last = i
        if i % 2 == 0:  # service wire to the closest house
            near = [(kept[k].distance(pt), k) for k in btree.query(pt.buffer(20))]
            near = [(dist, k) for dist, k in near if 2 < dist < 20 and kept[k].area > 45]
            if near:
                e = kept[min(near)[1]].exterior
                c = e.interpolate(e.project(pt))
                drops.append([i, R(c.x), R(c.y), 2.6])

# pavement between the church wall and the main street (seen on the photos of the church)
sidewalks = []
for r, (pts, w) in zip(roads, road_geo):
    if r['c'] != 0:
        continue
    near = LineString(pts).intersection(church_pt.buffer(75))
    for part in getattr(near, 'geoms', [near]):
        if part.is_empty or part.length < 30:
            continue
        a, c = (part.offset_curve(s * (w / 2 + 1.4)) for s in (1, -1))
        side = min((a, c), key=lambda g: g.distance(church_pt)).difference(squares.buffer(1.0))
        if side.geom_type != 'LineString' or side.is_empty:
            continue
        if side.distance(church_pt) < 55 and side.length > 20:
            sidewalks.append([[R(x), R(z)] for x, z in resample(side.coords, 5)])

# keep the bridges and the bed of the channel free of trees
blocked = unary_union([Point(c[0], c[1]).buffer(15) for c in crossings] + [g.buffer(CHANNEL['bed']) for g in river_lines])
shapely.prepare(blocked)
trees = [t for t in trees if not blocked.contains(Point(t[0], t[1]))]
lines_near = STRtree([LineString(p) for p, w in road_geo])
whitewashed = []
for i, (x, z, *_) in enumerate(trees):
    pt = Point(x, z)
    j = lines_near.nearest(pt)
    if bound.contains(pt) and lines_near.geometries[j].distance(pt) < road_geo[j][1] / 2 + 6.5 and rng2.random() < 0.75:
        whitewashed.append(i)
plazas = centre.PLAZAS
print('poles', len(poles), 'wires', len(wires), 'drops', len(drops), 'sidewalks', len(sidewalks), 'whitewashed', len(whitewashed))

# ---------------------------------------------------------------- bus stops: beside the carriageway, facing it
carriage = unary_union(edges + [Polygon(r).buffer(0) for r in centre.PLAZAS])
fence_tree = STRtree([LineString([f[:2], f[2:4]]) for f in fences])
stops = []
for st in centre.STOPS:
    pt = Point(st['p'])
    size = 2.6 if st['pavilion'] else 1.7
    best = None
    for k in lines_near.query(pt.buffer(60)):
        if roads[k]['c'] == 2:
            continue
        ln = lines_near.geometries[k]
        for d in np.arange(0, ln.length, 1.0):
            q, q2 = ln.interpolate(d), ln.interpolate(min(d + 0.5, ln.length))
            q1 = ln.interpolate(max(d - 0.5, 0))
            tx, tz = q2.x - q1.x, q2.y - q1.y
            n = math.hypot(tx, tz) or 1
            for s_ in (-1, 1):
                for off in (road_geo[k][1] / 2 + 2.6, road_geo[k][1] / 2 + 3.6):
                    c = Point(q.x - tz / n * s_ * off, q.y + tx / n * s_ * off)
                    move = c.distance(pt)
                    if best is not None and move >= best[0]:
                        continue
                    body = c.buffer(size)
                    if carriage.distance(c) < size * 0.55 or len(btree.query(body, predicate='intersects')) or len(fence_tree.query(body, predicate='intersects')):
                        continue
                    # the front looks at the road: v of the frame points to the carriageway
                    best = (move, c, math.atan2(tz * s_, tx * s_))
    if 'ang' in st:                                      # traced as it stands
        best = (0, pt, math.radians(st['ang']))
    if best is None:
        print('stop without a place:', st['name'])
        continue
    _, c, ang = best
    stops.append([R(c.x), R(c.y), round(ang, 3), int(st['pavilion']), st['name']])
    drives = [d for d in drives if LineString([d[:2], d[2:4]]).distance(c) > size]
    trees = [t for t in trees if math.hypot(t[0] - c.x, t[1] - c.y) > size + 1]
    print('stop', st['name'] or '(entrance)', 'moved', round(best[0], 1), 'm')
import lamps
halls = [Polygon(big_buildings.corners(b, p)) for b in big_buildings.BUILDINGS if b['id'] in lamps.PUBLIC for p in b['parts']] + [dk_fp]
print('street lamps %d, junctions %d' % lamps.choose(poles, roads, named, halls, [s[:2] for s in stops]))
whitewashed = [i for i, t in enumerate(trees) if lines_near.geometries[lines_near.nearest(Point(t[0], t[1]))].distance(Point(t[0], t[1]))
               < road_geo[lines_near.nearest(Point(t[0], t[1]))][1] / 2 + 6.5 and t[3] not in (2, 8, 9) and t[4] > 3 and (i * 7919) % 100 < 75]
# the trees of the park and of the lyceum are whitewashed too (photos of 2025)
park = unary_union([Polygon(centre.ZONES[-1]).buffer(0), Polygon(centre.ZONES[0]).buffer(0)])
whitewashed = sorted(set(whitewashed) | {i for i, t in enumerate(trees) if t[3] not in (2, 8, 9) and park.contains(Point(t[0], t[1]))})

# ---------------------------------------------------------------- small objects
def nodes(key, val):
    return [[R(x), R(z)] for t, (x, z) in ntags if t.get(key) == val and X0 < x < X1 and Z0 < z < Z1]


graves = cemetery.graves(imagery[0], [(r['p'], max(r['ws'])) for r in roads if any(cemetery.AREA.contains(Point(p)) for p in r['p'])],
                         [g for g in kept if g.intersects(cemetery.AREA)] + [Point(t[0], t[1]).buffer(0.3) for t in trees if cemetery.AREA.contains(Point(t[0], t[1]))])
pitches = []
for g in landuse('pitch', key='leisure'):
    cc = list(g.minimum_rotated_rectangle.exterior.coords)
    a = (cc[1][0] - cc[0][0], cc[1][1] - cc[0][1])
    b = (cc[2][0] - cc[1][0], cc[2][1] - cc[1][1])
    long_, short = (a, b) if math.hypot(*a) > math.hypot(*b) else (b, a)
    m = g.minimum_rotated_rectangle.centroid
    pitches.append([R(m.x), R(m.y), R(math.hypot(*long_)), R(math.hypot(*short)), round(math.atan2(long_[1], long_[0]), 3)])
# a pylon stands beside a field track, not in it
pylons = nodes('power', 'tower')
moved = {}
for q in pylons:
    k = min(range(len(road_geo)), key=lambda i: LineString(road_geo[i][0]).distance(Point(q)))
    line, need = LineString(road_geo[k][0]), road_geo[k][1] / 2 + 2.6
    d = line.distance(Point(q))
    if d < need:
        s_ = line.project(Point(q))
        a_, b_ = line.interpolate(max(s_ - 2, 0)), line.interpolate(min(s_ + 2, line.length))
        n_ = math.hypot(b_.x - a_.x, b_.y - a_.y) or 1
        ox_, oz_ = -(b_.y - a_.y) / n_, (b_.x - a_.x) / n_
        if oz_ < 0:                                                      # to the south, as in the pictures
            ox_, oz_ = -ox_, -oz_
        foot = line.interpolate(s_)
        old_ = tuple(q)
        q[:] = [R(foot.x + ox_ * need), R(foot.y + oz_ * need)]
        moved[old_] = q
print('pylons moved off the tracks', len(moved))
power = [[[R(x), R(z)] for x, z in p if X0 < x < X1 and Z0 < z < Z1] for _, t, p in ways if t.get('power') == 'line']
church_fence = [[[R(x), R(z)] for x, z in p] for _, t, p in ways if t.get('landuse') == 'religious']

# ---------------------------------------------------------------- textures
lines = []  # narrow dusty shoulder under every road so ribbons blend into the ground
for p, w in road_geo:
    lines.append((p, w + 1.6, (178, 160, 122, 150)))
verges = [list(q.exterior.coords) for c in corridors for q in getattr(c, 'geoms', [c]) if not q.is_empty]
for g in water_polys:
    lines.append((list(g.exterior.coords), 9, (96, 120, 70, 255)))
textures = []
for cj in range((Z1 - Z0) // CHUNK_H):
    for ci in range((X1 - X0) // CHUNK_W):
        buf = io.BytesIO()
        chunk_texture(sampler, ci, cj, lines, verges).save(buf, 'JPEG', quality=78)
        textures.append(dict(i=ci, j=cj, data='data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()))
        print('texture', ci, cj, len(buf.getvalue()) // 1024, 'kB')

marks = [dict(id=m['id'], name=dict(uk=m['uk'], en=m['en']), x=R(m['x']), z=R(m['z']), y=R(height(m['x'], m['z'])),
              h=m['h'], sure=m['sure'], text=dict(uk=m['text_uk'], en=m['text_en']), src=m['src']) for m in LANDMARKS]
scene = dict(
    origin=dict(lat=LAT0, lon=LON0, mx=MX, mz=MZ, base=base),
    terrain=dict(x0=X0, z0=Z0, step=STEP, nx=nx, nz=nz, chunkW=CHUNK_W, chunkH=CHUNK_H,
                 h=base64.b64encode(np.round(H * 10).astype('<i2').tobytes()).decode()),
    textures=textures, drives=drives, roadAreas=road_areas, big=big, streets=street_names, buildings=out_b, roofs=B.ROOFS, walls=B.WALLS, trees=trees, roads=roads, streams=streams,
    water=water, fences=fences, silos=[[R(x), R(z), r, h, c] for x, z, r, h, c in silos],
    elevator=[[R(x), R(z)] for x, z in elevator], towers=works.TOWERS,
    mast=[list(map(R, xz(46.09255, 29.72528)))] + works.MASTS, works=works.scene(height), fuel=[], stops=stops, centre=dict(areas=centre.AREAS, walks=centre.WALKS, stands=centre.STANDS, lamps=centre.LAMPS, benches=centre.BENCHES, hedges=centre.HEDGES, vineWalk=centre.VINE_WALK,
        gate=centre.CHURCH_GATE, objects={k: dict(x=R2(o['p'][0]), z=R2(o['p'][1]), ang=round(math.radians(o['ang']), 4), y=R2(height(*o['p']))) for k, o in centre.OBJECTS.items()}),
    pylons=pylons, power=[[moved.get(tuple(q), q) for q in line] for line in power], graves=graves, graveGates=cemetery.GATES, pitches=pitches, churchFence=church_fence, plazas=plazas, channel=CHANNEL, crossings=crossings, dam=dam_line,
    range=[R(H.min()), R(H.max())], poles=poles, wires=wires, drops=drops, sidewalks=sidewalks, whitewashed=whitewashed, pergolas=pergolas, porches=porches, paths=paths, stones=stones, garden=garden,
    church=dict(x=R(lm['church']['x']), z=R(lm['church']['z']), y=R(height(lm['church']['x'], lm['church']['z']))),
    dk=dk, marks=marks, boundary=[[R(x), R(z)] for x, z in resample(list(bound.exterior.coords), 25)])
scene.update(yards.build(old=imagery[0], new=imagery[1], bound=bound, footprints=kept, buildings=out_b, roads=road_geo,
                         water=water_polys, trees=trees, height=height,
                         corridors=corridors + [Polygon(ring).buffer(0) for ring in centre.PLAZAS + centre.ZONES]))
# walks from the houses end at the street fence
street = unary_union(corridors)
shapely.prepare(street)
walks = []
for cx, cz, L, W, ang, style in scene['ypaths']:
    d = np.array([math.cos(ang), math.sin(ang)]) * L / 2
    left = LineString([np.array([cx, cz]) - d, np.array([cx, cz]) + d]).difference(street)
    part = max(getattr(left, 'geoms', [left]), key=lambda g: g.length)
    if part.length > 1.5:
        mid = part.interpolate(0.5, normalized=True)
        walks.append([R(mid.x), R(mid.y), R(part.length), W, ang, style])
scene['ypaths'] = walks
frontyards.finish(scene, imagery[0])                    # open fronts, front gardens, the ground of the yards
seen_from_street.apply(scene)                           # looks of houses and fences, poles: a drive of 2013
out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'web/scene.json'
out.write_text(json.dumps(scene, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
print('buildings', len(out_b), 'footprints', len(kept), 'trees', len(trees), 'fences', len(scene['fences']), 'roads', len(roads),
      'water', len(water), 'graves', len(graves), 'height range', round(float(H.max()), 1), 'MB', round(out.stat().st_size / 1e6, 1))
