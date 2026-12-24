"""Tree positions and South-Bessarabian species assignment.

Kinds (first 4 preserved for roads.js whitewash compatibility):
  0 = Walnut / mature broadleaf (горіх, дуб, клен)
  1 = Lombardy poplar (тополя пірамідальна)
  2 = Conifer: spruce / thuja (ялина, туя)
  3 = Orchard fruit tree: apricot / cherry / plum / apple
  4 = Black locust / white acacia (біла акація)
  5 = Weeping willow (верба) - river/stream banks & reservoir shores
  6 = Russian olive / mulberry (лох сріблястий / шовковиця)
"""
import json, math
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely.strtree import STRtree
from common import *
from landmarks import LANDMARKS
import centre

CELL = 4.5
# crown radius of each kind at scale 1, metres (web/src/tree-geom.js)
CROWN = [3.09, 1.35, 1.68, 2.05, 2.93, 3.11, 2.27]


def raster_mask(polys, grow=0.0):
    w, h = int((X1 - X0) / CELL), int((Z1 - Z0) / CELL)
    im = Image.new('L', (w * 4, h * 4), 0)
    d = ImageDraw.Draw(im)
    for g in polys:
        if g is None or g.is_empty:
            continue
        if grow:
            g = g.buffer(grow)
        for p in getattr(g, 'geoms', [g]):
            if p.is_empty or not hasattr(p, 'exterior'):
                continue
            d.polygon([((x - X0) / CELL * 4, (z - Z0) / CELL * 4) for x, z in p.exterior.coords], fill=255)
    return np.asarray(im.resize((w, h), Image.BOX)) > 40


def scatter(poly, spacing, rng):
    x0, z0, x1, z1 = poly.bounds
    pp = prep(poly)
    for x in np.arange(x0, x1, spacing):
        for z in np.arange(z0, z1, spacing):
            p = (x + rng.uniform(-0.35, 0.35) * spacing, z + rng.uniform(-0.35, 0.35) * spacing)
            if pp.contains(Point(p)):
                yield p


def oriented_grid(poly, row_step, col_step, rng, jitter=0.35, keep_prob=0.92):
    """Plant trees in rows aligned to the polygon's principal axis (orchards & windbreaks)."""
    mrr = poly.minimum_rotated_rectangle
    c = list(mrr.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1])
    e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    long_e = e1 if l1 >= l2 else e2
    ang = math.atan2(long_e[1], long_e[0])
    ca, sa = math.cos(ang), math.sin(ang)
    cx, cz = mrr.centroid.x, mrr.centroid.y
    L, W = max(l1, l2), min(l1, l2)
    pp = prep(poly)
    for u in np.arange(-L / 2 + col_step * 0.4, L / 2, col_step):
        for v in np.arange(-W / 2 + row_step * 0.4, W / 2, row_step):
            if rng.random() > keep_prob:
                continue
            du = u + rng.uniform(-jitter, jitter)
            dv = v + rng.uniform(-jitter, jitter)
            x = cx + du * ca - dv * sa
            z = cz + du * sa + dv * ca
            if pp.contains(Point(x, z)):
                yield float(x), float(z), abs(v) / max(W * 0.5, 1.0)


def load_waterways():
    """Load OSM river & stream polylines for bank willows and channel clearance."""
    _, ways = load_osm()
    area = box(X0, Z0, X1, Z1)
    lines = []
    for _, t, pts in ways:
        if t.get('waterway') in ('river', 'stream') and len(pts) >= 2:
            g = LineString(pts).intersection(area)
            w = 8.0 if t['waterway'] == 'river' else 5.0
            for part in getattr(g, 'geoms', [g]):
                if not part.is_empty and part.length > 10:
                    lines.append((part, w))
    return lines


def load_public_points():
    """Locations of church, Culture House, schools, kindergartens, clinic, memorials."""
    public_ids = {'church', 'dk', 'lyceum', 'school2', 'school1', 'kg1', 'kg2', 'kg3', 'clinic', 'grave', 'ww2', 'ww1'}
    pts = []
    for m in LANDMARKS:
        if m['id'] in public_ids:
            pts.append((m['id'], Point(*xz(m['lat'], m['lon']))))
    return pts


def build(sampler, area_poly, houses, roads, water, woods, orchards, cemetery, keep_clear):
    rng = np.random.default_rng(7)
    waterways = load_waterways()
    public_pts = load_public_points()

    # Keep trees off buildings, roads, water bodies, river/stream channels, and keep_clear zones
    stream_clear = [ln.buffer(w * 0.5 + 1.8) for ln, w in waterways]
    block = (
        raster_mask(houses, 2.2)
        | raster_mask([LineString(p).buffer(w / 2 + 1.2) for p, w in roads])
        | raster_mask(water, 2.2)
        | raster_mask(stream_clear)
        | raster_mask(keep_clear)
    )

    solid = [g for g in houses if g is not None] + [g for g in keep_clear if g is not None and not g.is_empty] + list(water)
    solid_tree = STRtree(solid)

    def exact_free(pt, gap):
        return not any(solid[k].distance(pt) < gap for k in solid_tree.query(pt.buffer(gap + 0.1)))

    def free(x, z):
        i, j = int((x - X0) / CELL), int((z - Z0) / CELL)
        return 0 <= j < block.shape[0] and 0 <= i < block.shape[1] and not block[j, i]

    # Spatial occupancy hash so trees never stack directly on top of one another
    occ = {}

    def can_place(x, z, min_d=3.8):
        if not free(x, z):
            return False
        gx, gz = int(math.floor(x / 5.0)), int(math.floor(z / 5.0))
        d2 = min_d * min_d
        for ix in range(gx - 1, gx + 2):
            for iz in range(gz - 1, gz + 2):
                for ox, oz in occ.get((ix, iz), ()):
                    if (x - ox) ** 2 + (z - oz) ** 2 < d2:
                        return False
        return True

    out = []  # (x, z, scale, kind)

    def add_tree(x, z, scale, kind, min_d=3.8):
        if not can_place(x, z, min_d):
            return False
        out.append((float(x), float(z), float(scale), int(kind)))
        gx, gz = int(math.floor(x / 5.0)), int(math.floor(z / 5.0))
        occ.setdefault((gx, gz), []).append((x, z))
        return True

    # Spatial indices for species context
    road_lines = [LineString(p) for p, _ in roads]
    road_tree = STRtree(road_lines) if road_lines else None
    water_all = list(water) + [ln for ln, _ in waterways]
    water_tree = STRtree(water_all) if water_all else None
    pub_geoms = [pt for _, pt in public_pts]
    pub_tree = STRtree(pub_geoms) if pub_geoms else None
    inner = prep(area_poly)

    # 1. Inside the village: the crowns seen on the satellite reference (find_trees.py), each where it stands.
    # Nothing is added along banks, dams or buildings: a place without a crown in the picture stays empty.
    crowns = sorted(json.loads((ROOT / 'data/trees_found.json').read_text()), key=lambda t: -t[2])
    taken = {}
    road_w = [w for _, w in roads]
    bare = [prep(Polygon(r)) for r in centre.NO_TREES] + [prep(w.buffer(16)) for w in water]
    homes = STRtree([g for g in houses if g is not None])
    conifers = [prep(Polygon(r)) for r in centre.CONIFERS]
    crowns = [[x, z, 2.2, 30] for x, z in centre.EXTRA_TREES] + crowns
    for x, z, rad, lum in crowns:
        cell = (int(x // 9), int(z // 9))
        near = [t for i in (-1, 0, 1) for j in (-1, 0, 1) for t in taken.get((cell[0] + i, cell[1] + j), ())]
        # small spots touching a bigger crown are its own ragged edge
        gap = 1.0 if rad > 2.3 else 1.35
        if any((x - a) ** 2 + (z - b) ** 2 < (gap * (rad * 0.8 + q * 0.8)) ** 2 for a, b, q in near):
            continue
        pt = Point(x, z)
        if any(b.contains(pt) for b in bare):
            continue
        # away from the houses small dark spots are ditches and tall weeds
        if rad < 2.1 and not len(homes.query(pt.buffer(45), predicate='intersects')):
            continue
        k = road_tree.nearest(pt)
        off = road_lines[k].distance(pt) - road_w[k] / 2
        if off < 1.1:
            if rad < 1.9 or off < -1.5:
                continue
            # the crown hangs over the road: the trunk stands beside it
            q = road_lines[k].interpolate(road_lines[k].project(pt))
            d = max(math.hypot(x - q.x, z - q.y), 0.01)
            m = (road_w[k] / 2 + 1.2) / d
            x, z = q.x + (x - q.x) * m, q.y + (z - q.y) * m
            pt = Point(x, z)
        if not exact_free(pt, 0.5 if rad < 1.8 else 0.9):
            continue
        r = rng.random()
        wet = water_tree is not None and water_all[water_tree.nearest(pt)].distance(pt) < 14.0
        if any(c.contains(pt) for c in conifers):
            kind = 2
        elif rad < 1.9:
            kind = 3 if r < 0.8 else (1 if r < 0.88 else 6)
        elif wet:
            kind = 5 if r < 0.55 else (6 if r < 0.8 else 4)
        elif rad < 2.6:
            kind = 3 if r < 0.45 else (4 if r < 0.68 else (0 if r < 0.86 else (2 if lum < 34 and r < 0.93 else 6)))
        else:
            kind = 0 if r < 0.52 else (4 if r < 0.9 else 6)
        scale = float(np.clip(rad / (CROWN[kind] * 0.85), 0.3, 1.75))
        taken.setdefault(cell, []).append((x, z, rad))
        out.append((float(x), float(z), scale, int(kind)))
    print('trees from the satellite', len(out), 'of', len(crowns), 'crowns')

    # 4. Windbreak belts (лісосмуги) and woods outside/around the village
    area_box = box(X0, Z0, X1, Z1)
    for g in woods:
        gg = g.intersection(area_box).difference(area_poly)
        if gg.is_empty or gg.area < 40:
            continue
        for part in getattr(gg, 'geoms', [gg]):
            if part.is_empty or part.area < 40 or not hasattr(part, 'exterior'):
                continue
            mrr = part.minimum_rotated_rectangle
            c = list(mrr.exterior.coords)
            e1 = math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1])
            e2 = math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1])
            L, W = max(e1, e2), min(e1, e2)
            is_belt = (W < 55 and L / max(W, 1.0) > 4.5)
            if is_belt:
                # Structured Bessarabian shelterbelt: tall poplars & walnuts inside, acacia & Russian olive on edges
                for tx, tz, edge_f in oriented_grid(part, 7.2, 8.2, rng, jitter=1.4, keep_prob=0.88):
                    r = rng.random()
                    if edge_f > 0.68:
                        kind = 4 if r < 0.56 else (6 if r < 0.82 else 0)
                        sc = rng.uniform(0.75, 1.15)
                    else:
                        kind = 4 if r < 0.38 else (0 if r < 0.72 else (1 if r < 0.92 else 6))
                        sc = rng.uniform(0.90, 1.38)
                    add_tree(tx, tz, sc, kind, min_d=5.2)
            else:
                for tx, tz in scatter(part, 8.5, rng):
                    r = rng.random()
                    kind = 4 if r < 0.44 else (0 if r < 0.78 else (1 if r < 0.90 else 6))
                    add_tree(tx, tz, rng.uniform(0.80, 1.35), kind, min_d=5.5)

    # 5. Oriented orchards (landuse=orchard): neat rows of apricot/cherry/plum/apple trees
    for g in orchards:
        gg = g.intersection(area_box).difference(area_poly)
        if gg.is_empty:
            continue
        for part in getattr(gg, 'geoms', [gg]):
            if part.is_empty or not hasattr(part, 'exterior'):
                continue
            for tx, tz, _ in oriented_grid(part, 6.5, 5.8, rng, jitter=0.45, keep_prob=0.92):
                add_tree(tx, tz, rng.uniform(0.52, 0.78), 3, min_d=4.0)

    return out
