"""The trees of the map: the crowns found by find_trees.py, each where it stands, with its size and height.

Kinds (first 4 preserved for the whitewash in roads.js):
  0 = walnut / mature broadleaf (горіх, дуб, клен)
  1 = Lombardy poplar (тополя пірамідальна)
  2 = spruce (ялина)
  3 = orchard fruit tree: apricot / cherry / plum / apple
  4 = black locust (біла акація)
  5 = weeping willow (верба), by the river and the reservoir
  6 = Russian olive / mulberry (лох сріблястий / шовковиця)
  7 = silver birch (береза), only where photos show them
  8 = shrub: lilac, elder, young shoots (бузок, бузина)
  9 = thuja (туя), the cemetery
The kind is a guess from size, slenderness and place; position, crown and height come from the data.
"""
import json, math
import numpy as np
from shapely.geometry import Point, Polygon, LineString
from shapely.prepared import prep
from shapely.strtree import STRtree
from common import *
import centre
import cemetery

# crown radius of each kind at scale 1, metres (web/src/tree-geom.js)
CROWN = [3.1, 1.35, 1.68, 2.05, 2.9, 3.1, 2.3, 1.65, 1.5, 0.95]


def build(houses, roads, water, keep_clear):
    """houses, water, keep_clear: polygons where no trunk stands; roads: [(points, width)].
    Returns [(x, z, scale, kind, height in metres), ...]."""
    rng = np.random.default_rng(7)
    streams = [LineString(p) for _, t, p in load_osm()[1] if t.get('waterway') in ('river', 'stream') and len(p) > 1]
    homes = STRtree([g for g in houses if g is not None])
    solid = [g for g in [*houses, *keep_clear, *water] if g is not None and not g.is_empty]
    solid_tree = STRtree(solid)
    lines, widths = [LineString(p) for p, _ in roads], [w for _, w in roads]
    line_tree = STRtree(lines)
    wet_tree = STRtree(list(water) + streams)
    bare = [prep(Polygon(r)) for r in centre.NO_TREES] + [prep(w.buffer(2)) for w in water]
    conifers = [prep(Polygon(r)) for r in centre.CONIFERS]
    crowns = sorted(json.loads((ROOT / 'data/trees_found.json').read_text()), key=lambda t: -t[2])
    crowns = [[x, z, 2.2, 7.0] for x, z in centre.EXTRA_TREES] + crowns
    out, taken = [], {}
    # trees known from photos: they stand as given, and take the place of the crowns found there
    for (x, z), rad, tall, kind in centre.KNOWN_TREES:
        taken.setdefault((int(x // 12), int(z // 12)), []).append((x, z, rad + 1.0))
        out.append((x, z, rad / (CROWN[kind] * 0.85), kind, tall))
    for x, z, rad, tall in crowns:
        cell = (int(x // 12), int(z // 12))
        near = [t for i in (-1, 0, 1) for j in (-1, 0, 1) for t in taken.get((cell[0] + i, cell[1] + j), ())]
        # small spots touching a bigger crown are its own ragged edge
        gap = 1.0 if rad > 2.3 else 1.15 if rad > 1.4 else 1.3             # crowns of a row and of a belt touch
        if any((x - a) ** 2 + (z - b) ** 2 < (gap * (rad * 0.8 + q * 0.8)) ** 2 for a, b, q in near):
            continue
        pt = Point(x, z)
        if any(b.contains(pt) for b in bare):
            continue
        k = line_tree.nearest(pt)
        off = lines[k].distance(pt) - widths[k] / 2
        if off < 1.1:
            if rad < 1.6 or off < -1.8:
                continue
            # the crown hangs over the road: the trunk stands beside it
            q = lines[k].interpolate(lines[k].project(pt))
            d = max(math.hypot(x - q.x, z - q.y), 0.01)
            m = (widths[k] / 2 + 1.2) / d
            x, z = q.x + (x - q.x) * m, q.y + (z - q.y) * m
            pt = Point(x, z)
        room = 0.4 if rad < 1.8 else 0.8
        hit = [solid[k] for k in solid_tree.query(pt.buffer(room)) if solid[k].distance(pt) < room]
        if hit:
            # a crown over an eave, a fence or a path: the trunk stands at its edge
            if rad < 1.6:
                continue
            for a in np.arange(0, 2 * math.pi, math.pi / 8):
                for step in (0.35, 0.7):
                    q = Point(x + math.cos(a) * rad * step, z + math.sin(a) * rad * step)
                    if not any(solid[k].distance(q) < room for k in solid_tree.query(q.buffer(room))) \
                            and lines[line_tree.nearest(q)].distance(q) > widths[line_tree.nearest(q)] / 2 + 1.1:
                        hit = []
                        break
                if not hit:
                    x, z, pt = q.x, q.y, q
                    break
            if hit:
                continue
        # neighbours are often of one kind: people plant rows
        r = rng.random()
        if r < 0.6:
            r = float(np.random.default_rng([int(x // 28) + 500, int(z // 28) + 500]).random())
        else:
            r = (r - 0.6) / 0.4
        slim = tall / (2 * rad)
        by_house = len(homes.query(pt.buffer(35), predicate='intersects')) > 0
        if any(c.contains(pt) for c in conifers):
            kind = 9 if cemetery.AREA.contains(pt) else 2
        elif tall > 6.8 and rad < 2.4 and slim > 1.9:
            kind = 1 if r < 0.7 else 4                                     # tall and narrow
        elif wet_tree.geometries[wet_tree.nearest(pt)].distance(pt) < 14 and tall > 2.8:
            kind = 5 if r < 0.55 else (6 if r < 0.8 else 4)
        elif tall < 2.5 or tall < 3.2 and rad < 1.4:
            kind = (8 if r < 0.55 else 3) if by_house else (8 if r < 0.85 else 6)
        elif tall < 4.6:
            kind = (3 if r < 0.8 else 6 if r < 0.93 else 0) if by_house else (6 if r < 0.6 else 4)
        elif not by_house:
            kind = 4 if r < 0.6 else (0 if r < 0.85 else 6)                # shelter belts
        elif rad < 2.6:
            kind = 3 if r < 0.35 else (0 if r < 0.72 else (4 if r < 0.88 else 6))
        else:                                                              # walnuts stand along the streets (photos)
            kind = 0 if r < 0.68 else (4 if r < 0.86 else 6)
        scale = float(np.clip(rad / (CROWN[kind] * 0.85), 0.3, 2.4))
        taken.setdefault((int(x // 12), int(z // 12)), []).append((x, z, rad))
        out.append((float(x), float(z), scale, int(kind), float(tall)))
    print('trees', len(out), 'of', len(crowns), 'crowns; by kind', np.bincount([t[3] for t in out], minlength=10).tolist())
    return out
