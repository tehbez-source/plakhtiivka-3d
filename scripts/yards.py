"""Satellite-guided vegetable gardens and residential yard layouts for Plakhtiivka.

`build(...)` returns a dict merged into scene.json:
  gbeds:     [cx, cz, L, W, ang, crop, rowAlongL, seed]
             crop: 0=worked soil, 1=potatoes, 2=vineyard, 3=maize,
                   4=sunflowers, 5=tomatoes on stakes, 6=cabbage, 7=onions/carrots
  gborders:  [x0, z0, x1, z1, style]  (0=wooden posts+wire, 1=earth path/balk)
  ypaths:    [cx, cz, L, W, ang, style] (0=concrete with curb, 1=earth path, 2=yard apron)
  ypergolas: [cx, cz, L, W, ang, variant]
  yprops:    [cx, cz, ang, kind, variant]
             kind: 0=well, 1=bench, 2=woodpile, 3=haystack,
                   4=chicken run, 5=water tank/shower, 6=laundry line
  ybeds:     [cx, cz, L, W, ang, variant]  (yard flower beds)
"""
import math
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely.strtree import STRtree
from common import *
from landmarks import LANDMARKS

R = lambda v: round(float(v), 1)
RA = lambda v: round(float(v), 3)

# 2m occupancy grid inside village bounding box for fast, overlap-free garden & yard layout
GCELL = 2.0


def rect_poly(cx, cz, L, W, ang):
    ca, sa = math.cos(ang), math.sin(ang)
    hl, hw = L * 0.5, W * 0.5
    return Polygon([
        (cx + a * hl * ca - b * hw * sa, cz + a * hl * sa + b * hw * ca)
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))
    ])


def load_exclusions():
    """Load OSM waterways, cemetery, church, pitches, farmyards, and central plazas."""
    _, ways = load_osm()
    area = box(X0, Z0, X1, Z1)
    polys = []
    streams = []
    for _, t, pts in ways:
        if len(pts) < 2:
            continue
        if t.get('waterway') in ('river', 'stream'):
            g = LineString(pts).intersection(area)
            w = 8.0 if t['waterway'] == 'river' else 5.0
            for part in getattr(g, 'geoms', [g]):
                if not part.is_empty and part.length > 5:
                    streams.append((part, w))
                    polys.append(part.buffer(w * 0.5 + 5.5))
        if len(pts) > 3:
            if t.get('landuse') in ('cemetery', 'religious', 'farmyard', 'industrial', 'orchard'):
                polys.append(Polygon(pts).buffer(2.0))
            if t.get('leisure') in ('pitch', 'stadium'):
                polys.append(Polygon(pts).buffer(4.0))
    # Two open squares in the centre + park + monuments
    for n, w, s, e in (
        (46.09642, 29.71365, 46.09535, 29.71475),
        (46.09515, 29.71785, 46.09410, 29.71875),
    ):
        polys.append(box(*xz(n, w), *xz(s, e)).buffer(3.0))
    # Central park between Culture House & WW2 memorial
    polys.append(box(*xz(46.09475, 29.71855), *xz(46.09385, 29.72075)))
    # Public landmark clearances
    for m in LANDMARKS:
        if m['id'] in ('church', 'dk', 'lyceum', 'school2', 'school1', 'kg1', 'kg2', 'kg3', 'clinic', 'grave', 'ww2', 'ww1', 'playground', 'field'):
            r = 28.0 if m['id'] in ('church', 'dk', 'field') else 18.0
            polys.append(Point(*xz(m['lat'], m['lon'])).buffer(r))
    return polys, streams


class GridMask:
    """Fast 2m raster occupancy mask over the village bounding box."""

    def __init__(self, bx0, bz0, bx1, bz1):
        self.x0 = math.floor(bx0 / GCELL) * GCELL - 20.0
        self.z0 = math.floor(bz0 / GCELL) * GCELL - 20.0
        self.w = int(math.ceil((bx1 - self.x0 + 20.0) / GCELL))
        self.h = int(math.ceil((bz1 - self.z0 + 20.0) / GCELL))
        self.grid = np.zeros((self.h, self.w), dtype=np.uint8)

    def rasterize(self, polys, grow=0.0, val=1):
        im = Image.new('L', (self.w * 2, self.h * 2), 0)
        d = ImageDraw.Draw(im)
        for g in polys:
            if g is None or g.is_empty:
                continue
            if grow:
                g = g.buffer(grow)
            for p in getattr(g, 'geoms', [g]):
                if p.is_empty or not hasattr(p, 'exterior'):
                    continue
                pts = [((x - self.x0) / GCELL * 2, (z - self.z0) / GCELL * 2) for x, z in p.exterior.coords]
                if len(pts) >= 3:
                    d.polygon(pts, fill=255)
        arr = np.asarray(im.resize((self.w, self.h), Image.BOX)) > 20
        self.grid[arr] |= val

    def mark_rect(self, cx, cz, L, W, ang, pad=0.0, val=2):
        ca, sa = math.cos(ang), math.sin(ang)
        hl, hw = L * 0.5 + pad, W * 0.5 + pad
        xs = [cx + a * hl * ca - b * hw * sa for a in (-1, 1) for b in (-1, 1)]
        zs = [cz + a * hl * sa + b * hw * ca for a in (-1, 1) for b in (-1, 1)]
        i0 = max(0, int((min(xs) - self.x0) / GCELL))
        i1 = min(self.w - 1, int((max(xs) - self.x0) / GCELL))
        j0 = max(0, int((min(zs) - self.z0) / GCELL))
        j1 = min(self.h - 1, int((max(zs) - self.z0) / GCELL))
        if i0 > i1 or j0 > j1:
            return
        ii = np.arange(i0, i1 + 1)
        jj = np.arange(j0, j1 + 1)
        XX, ZZ = np.meshgrid(self.x0 + (ii + 0.5) * GCELL, self.z0 + (jj + 0.5) * GCELL)
        dx, dz = XX - cx, ZZ - cz
        u = dx * ca + dz * sa
        v = -dx * sa + dz * ca
        m = (np.abs(u) <= hl) & (np.abs(v) <= hw)
        self.grid[j0:j1 + 1, i0:i1 + 1][m] |= val

    def is_blocked(self, x, z, mask=3):
        i = int((x - self.x0) / GCELL)
        j = int((z - self.z0) / GCELL)
        if i < 0 or j < 0 or i >= self.w or j >= self.h:
            return True
        return bool(self.grid[j, i] & mask)


def sample_plot_sat(sampler, cx, cz, L, W, ang):
    """Sample satellite RGB on a ~2m grid inside a rotated plot rectangle."""
    nu = max(4, min(28, int(L / 2.2)))
    nv = max(4, min(14, int(W / 2.0)))
    us = np.linspace(-L * 0.45, L * 0.45, nu)
    vs = np.linspace(-W * 0.45, W * 0.45, nv)
    U, V = np.meshgrid(us, vs)
    ca, sa = math.cos(ang), math.sin(ang)
    X = cx + U * ca - V * sa
    Z = cz + U * sa + V * ca
    rgb = sampler.sample(X, Z).astype(np.float32)
    return rgb


def detect_row_along_L(rgb):
    """Determine from satellite gradient energy whether crop rows run along L (1) or W (0)."""
    lum = rgb.mean(-1)
    if lum.shape[0] < 3 or lum.shape[1] < 3:
        return 1
    du = np.abs(lum[:, 2:] - lum[:, :-2]).mean()
    dv = np.abs(lum[2:, :] - lum[:-2, :]).mean()
    # Rows running along L vary sharply across V (dv > du)
    return 1 if dv >= du * 0.92 else 0


def classify_bed(sub_rgb, bed_idx, n_beds, near_house, rng):
    """Choose an authentic Bessarabian vegetable crop from the satellite strip colour & position."""
    mean_rgb = sub_rgb.reshape(-1, 3).mean(axis=0)
    lum = float(mean_rgb.mean())
    g_exc = float(mean_rgb[1] - 0.5 * (mean_rgb[0] + mean_rgb[2]))
    r = rng.random()

    # Very dark low-greenness strip -> freshly ploughed / bare worked black chernozem soil
    if lum < 63.0 and g_exc < 5.0:
        if r < 0.62:
            return 0  # bare worked black-earth soil
        elif r < 0.85:
            return 1  # newly hilled potatoes
        else:
            return 7  # onions / garlic rows
    # Medium dark brownish soil -> worked soil, potatoes, onions, or tomatoes
    if g_exc < 8.5:
        if near_house and r < 0.34:
            return 5  # tomatoes on stakes close to house
        if r < 0.34:
            return 0  # bare worked soil
        elif r < 0.64:
            return 1  # potatoes
        elif r < 0.82:
            return 7  # onions / carrots
        else:
            return 2  # vineyard
    # Rich green strip -> vineyard, potatoes, cabbage, maize, sunflowers, tomatoes
    if near_house:
        if r < 0.28:
            return 2  # backyard vineyard rows!
        elif r < 0.50:
            return 5  # tomatoes on stakes
        elif r < 0.70:
            return 6  # cabbage
        elif r < 0.86:
            return 1  # potatoes
        else:
            return 7  # onions / greens
    else:
        # Deeper back garden strips favor taller maize, sunflowers, potatoes, vineyards
        if r < 0.28:
            return 3  # maize / corn
        elif r < 0.45:
            return 4  # sunflowers
        elif r < 0.65:
            return 1  # potatoes
        elif r < 0.80:
            return 2  # vineyard
        elif r < 0.91:
            return 6  # cabbage
        else:
            return 0  # worked soil strip


def build(sampler, bound, footprints, buildings, roads, water, trees, height, corridors=()):
    rng = np.random.default_rng(42)
    exclusions, streams = load_exclusions()
    inner = prep(bound)

    bx0, bz0, bx1, bz1 = bound.bounds
    gmask = GridMask(bx0, bz0, bx1, bz1)

    # Hard obstacles for gardens (val=1)
    # nothing of a yard between the fences of a street: verge, road and driveways
    road_buffers_garden = [LineString(p).buffer(w * 0.5 + 3.0) for p, w in roads] + list(corridors)
    gmask.rasterize(footprints, grow=3.6, val=1)
    gmask.rasterize(road_buffers_garden, grow=0.0, val=1)
    gmask.rasterize(water, grow=5.0, val=1)
    gmask.rasterize(exclusions, grow=1.5, val=1)

    # Spatial indices for exact geometric yard prop clearance
    btree = STRtree(footprints)
    # Street fence clearance: the measured corridor between the two fence lines, plus a small margin
    road_fence_polys = [LineString(p).buffer(w * 0.5 + 2.2) for p, w in roads] + [c.buffer(0.8) for c in corridors]
    road_surface_polys = [LineString(p).buffer(w * 0.5 + 1.0) for p, w in roads]
    rtree_fence = STRtree(road_fence_polys)
    rtree_surf = STRtree(road_surface_polys)
    road_lines = [LineString(p) for p, w in roads if w >= 3.5]
    road_widths = [w for p, w in roads if w >= 3.5]
    rtree_lines = STRtree(road_lines)

    excl_all = list(water) + list(exclusions)
    etree = STRtree(excl_all) if excl_all else None

    # Tree trunk clearance (avoid placing yard props directly onto trees)
    tree_pts = [Point(t[0], t[1]) for t in trees]
    ttree = STRtree(tree_pts) if tree_pts else None

    # Outbuilding index (kind == 0) so woodpiles & chicken runs tuck nicely near sheds
    sheds = [b for b in buildings if b[9] == 0 and b[12] == 1]

    # Collect residential houses inside boundary
    res_houses = [b for b in buildings if b[9] == 1 and b[12] == 1]

    gbeds = []      # [cx, cz, L, W, ang, crop, rowAlongL, seed]
    gborders = []   # [x0, z0, x1, z1, style]
    ypaths = []     # [cx, cz, L, W, ang, style]
    ypergolas = []  # [cx, cz, L, W, ang, variant]
    yprops = []     # [cx, cz, ang, kind, variant]
    ybeds = []      # [cx, cz, L, W, ang, variant]

    placed_props = []  # Shapely polygons of placed yard objects + pergolas
    # Simple spatial grid for placed_props collision checks
    prop_grid = {}

    def prop_overlaps(poly):
        x0, z0, x1, z1 = poly.bounds
        for ix in range(int(math.floor(x0 / 20)), int(math.floor(x1 / 20)) + 1):
            for iz in range(int(math.floor(z0 / 20)), int(math.floor(z1 / 20)) + 1):
                for q in prop_grid.get((ix, iz), ()):
                    if q.intersects(poly):
                        return True
        return False

    def register_prop(poly):
        x0, z0, x1, z1 = poly.bounds
        for ix in range(int(math.floor(x0 / 20)), int(math.floor(x1 / 20)) + 1):
            for iz in range(int(math.floor(z0 / 20)), int(math.floor(z1 / 20)) + 1):
                prop_grid.setdefault((ix, iz), []).append(poly)

    def yard_clear(poly, b_margin=0.6, check_trees=True, allow_fence_zone=False):
        if not inner.contains(poly.centroid):
            return False
        test_b = poly.buffer(b_margin) if b_margin > 0 else poly
        for k in btree.query(test_b):
            if footprints[k].intersects(test_b):
                return False
        if allow_fence_zone:
            for k in rtree_surf.query(poly):
                if road_surface_polys[k].intersects(poly):
                    return False
        else:
            for k in rtree_fence.query(poly):
                if road_fence_polys[k].intersects(poly):
                    return False
        if etree is not None:
            for k in etree.query(poly):
                if excl_all[k].intersects(poly):
                    return False
        if check_trees and ttree is not None:
            tb = poly.buffer(0.9)
            for k in ttree.query(tb):
                if tree_pts[k].intersects(tb):
                    return False
        if prop_overlaps(poly):
            return False
        return True

    # ---------------------------------------------------------------
    # PART 1: Vegetable gardens behind residential houses
    # ---------------------------------------------------------------
    # Process houses in deterministic order so neighbouring plots divide space evenly
    house_info = []
    for b in res_houses:
        cx, cz, L, W, ang = b[:5]
        pt = Point(cx, cz)
        if etree is not None and any(excl_all[k].contains(pt) for k in etree.query(pt)):
            continue
        # Find nearest street to determine front (towards street) and back (towards garden)
        j = rtree_lines.nearest(pt)
        rline = road_lines[j]
        rw = road_widths[j]
        near_pt = rline.interpolate(rline.project(pt))
        dist_road = pt.distance(near_pt)
        if dist_road > 65.0 or dist_road < 3.0:
            continue
        to_st_x = (near_pt.x - cx) / dist_road
        to_st_z = (near_pt.y - cz) / dist_road

        # Align garden axis to house's principal axis pointing AWAY from street
        ux, uz = math.cos(ang), math.sin(ang)
        vx, vz = -uz, ux
        dot_u = ux * to_st_x + uz * to_st_z
        dot_v = vx * to_st_x + vz * to_st_z

        if abs(dot_u) >= abs(dot_v):
            # Gable-end faces street (typical Plakhtiivka house!)
            end_facing = True
            s_dir = 1.0 if dot_u > 0 else -1.0
            # Back direction (away from street) along house length
            gx, gz = -s_dir * ux, -s_dir * uz
            px, pz = -gz, gx
            back_edge = L * 0.5
            front_edge = L * 0.5
            side_half = W * 0.5
            house_st_ang = math.atan2(-gz, -gx)  # points toward street
        else:
            # Long side faces street
            end_facing = False
            s_dir = 1.0 if dot_v > 0 else -1.0
            gx, gz = -s_dir * vx, -s_dir * vz
            px, pz = -gz, gx
            back_edge = W * 0.5
            front_edge = W * 0.5
            side_half = L * 0.5
            house_st_ang = math.atan2(-gz, -gx)

        ga = math.atan2(gz, gx)
        house_info.append((b, ga, gx, gz, px, pz, back_edge, front_edge, side_half, dist_road, rw, end_facing, near_pt))

    for b, ga, gx, gz, px, pz, back_edge, front_edge, side_half, dist_road, rw, end_facing, near_pt in house_info:
        cx, cz, L, W, ang = b[:5]
        # Probe behind the house; if a small rear shed blocks the immediate yard, skip past it (up to +18m)
        # and also try slight lateral shifts so real gardens behind sheds are never missed!
        best_span = None
        for v_shift in (0.0, 5.0, -5.0):
            base_u = back_edge + rng.uniform(5.0, 8.0)
            # Find first open stretch starting between base_u and base_u + 18m
            span_start = None
            span_end = None
            for u in np.arange(base_u, base_u + 102.0, 2.0):
                blocked_rays = 0
                for dv in (-2.5, 0.0, 2.5):
                    qx = cx + u * gx + (v_shift + dv) * px
                    qz = cz + u * gz + (v_shift + dv) * pz
                    if gmask.is_blocked(qx, qz, mask=3):
                        blocked_rays += 1
                if blocked_rays < 2:
                    if span_start is None:
                        if u > base_u + 18.0:
                            break
                        span_start = u
                    span_end = u
                else:
                    if span_start is not None:
                        if span_end - span_start >= 13.0:
                            break
                        # Short false start before a shed; reset and keep searching up to +18m
                        span_start = None
                        span_end = None
            if span_start is not None and span_end is not None:
                d_len = span_end - span_start
                if d_len >= 13.0 and (best_span is None or d_len > best_span[2]):
                    best_span = (span_start, v_shift, d_len)
                    if v_shift == 0.0 and d_len >= 28.0:
                        break

        if best_span is None:
            continue

        start_u, v_base, depth = best_span
        # Trim rear slightly so we leave a clean margin
        depth = min(depth - 1.0, 94.0)
        u_mid = start_u + depth * 0.5

        # Expand plot width left/right around v_base to meet neighbouring plots cleanly
        v_neg = v_base - 3.0
        for v in np.arange(v_base - 4.0, v_base - 14.0, -1.5):
            hits = 0
            for frac in (0.15, 0.4, 0.65, 0.88):
                u = start_u + depth * frac
                if gmask.is_blocked(cx + u * gx + v * px, cz + u * gz + v * pz, mask=3):
                    hits += 1
            if hits >= 2:
                break
            v_neg = v

        v_pos = v_base + 3.0
        for v in np.arange(v_base + 4.0, v_base + 14.0, 1.5):
            hits = 0
            for frac in (0.15, 0.4, 0.65, 0.88):
                u = start_u + depth * frac
                if gmask.is_blocked(cx + u * gx + v * px, cz + u * gz + v * pz, mask=3):
                    hits += 1
            if hits >= 2:
                break
            v_pos = v

        plot_w = v_pos - v_neg - 1.0  # leave ~1.0m strip for boundary balk/path between neighbours
        if plot_w < 7.5:
            continue
        v_mid = (v_pos + v_neg) * 0.5
        plot_cx = cx + u_mid * gx + v_mid * px
        plot_cz = cz + u_mid * gz + v_mid * pz

        if not inner.contains(Point(plot_cx, plot_cz)):
            continue

        # Sample satellite reference inside the plot to verify it is cultivated/garden ground
        sat_rgb = sample_plot_sat(sampler, plot_cx, plot_cz, depth, plot_w, ga)
        mean_lum = float(sat_rgb.mean())
        if mean_lum > 134.0:
            # Looks like bright concrete/gravel rather than a garden plot
            continue

        # Reserve plot in mask (with 0.6m margin so adjacent plots stay cleanly separated)
        gmask.mark_rect(plot_cx, plot_cz, depth, plot_w, ga, pad=0.6, val=2)

        row_along_L = detect_row_along_L(sat_rgb)

        # Divide plot along its length into 2..5 varied crop beds separated by narrow earth footpaths
        n_beds = max(2, min(5, int(round(depth / rng.uniform(13.0, 21.0)))))
        # Randomize bed length proportions slightly for organic realism
        weights = rng.uniform(0.65, 1.45, size=n_beds)
        weights /= weights.sum()

        path_gap = 0.7
        usable_L = depth - path_gap * (n_beds - 1)
        cur_u = -depth * 0.5
        prev_crop = -1
        for bi in range(n_beds):
            bl = float(usable_L * weights[bi])
            if bl < 3.5:
                cur_u += bl + path_gap
                continue
            bu = cur_u + bl * 0.5
            # Slice satellite RGB for this sub-bed
            i0 = int(max(0, math.floor((cur_u + depth * 0.5) / depth * sat_rgb.shape[1])))
            i1 = int(min(sat_rgb.shape[1], max(i0 + 1, math.ceil((cur_u + bl + depth * 0.5) / depth * sat_rgb.shape[1]))))
            sub_rgb = sat_rgb[:, i0:i1, :]
            near_house = (bi == 0)
            crop = classify_bed(sub_rgb, bi, n_beds, near_house, rng)
            # Encourage visual contrast between adjacent beds
            if crop == prev_crop and rng.random() < 0.72:
                alts = [c for c in (0, 1, 2, 3, 4, 5, 6, 7) if c != crop]
                crop = int(rng.choice(alts))
            prev_crop = crop

            # Occasionally split a wide bed (>13m) into two side-by-side beds!
            if plot_w > 13.5 and bi < 2 and rng.random() < 0.42:
                w1 = plot_w * rng.uniform(0.42, 0.56) - 0.35
                w2 = plot_w - w1 - 0.7
                for side_off, bw, alt_c in (
                    (-plot_w * 0.5 + w1 * 0.5, w1, crop),
                    (plot_w * 0.5 - w2 * 0.5, w2, int(rng.choice([c for c in (0, 1, 2, 5, 6, 7) if c != crop]))),
                ):
                    bcx = plot_cx + bu * gx + side_off * px
                    bcz = plot_cz + bu * gz + side_off * pz
                    gbeds.append([R(bcx), R(bcz), R(bl), R(bw), RA(ga), alt_c, row_along_L, int(rng.integers(0, 255))])
            else:
                # Leave a subtle 0.55m earth footpath on one side of the plot
                bw = plot_w - 0.55
                bcx = plot_cx + bu * gx - 0.27 * px
                bcz = plot_cz + bu * gz - 0.27 * pz
                gbeds.append([R(bcx), R(bcz), R(bl), R(bw), RA(ga), crop, row_along_L, int(rng.integers(0, 255))])
            cur_u += bl + path_gap

        # Emit a clean neighbour boundary divider along one side of the plot
        if rng.random() < 0.78:
            side_v = plot_w * 0.5 + 0.35
            x0 = plot_cx - depth * 0.48 * gx + side_v * px
            z0 = plot_cz - depth * 0.48 * gz + side_v * pz
            x1 = plot_cx + depth * 0.48 * gx + side_v * px
            z1 = plot_cz + depth * 0.48 * gz + side_v * pz
            # Style 0 = low wooden/wire posts, Style 1 = trodden earth boundary footpath
            b_style = 0 if rng.random() < 0.58 else 1
            gborders.append([R(x0), R(z0), R(x1), R(z1), b_style])

    # ---------------------------------------------------------------
    # PART 2: Residential Yard Details (pergolas, paths, wells, benches,
    #         woodpiles, haystacks, chicken runs, water tanks, laundry, flowers)
    # ---------------------------------------------------------------
    for b, ga, gx, gz, px, pz, back_edge, front_edge, side_half, dist_road, rw, end_facing, near_pt in house_info:
        cx, cz, L, W, ang = b[:5]
        # Pick courtyard side (+P or -P) that has more open room
        side_sign = 1.0 if rng.random() < 0.5 else -1.0
        for try_s in (side_sign, -side_sign):
            test_pt = Point(cx + try_s * (side_half + 4.5) * px, cz + try_s * (side_half + 4.5) * pz)
            if not any(footprints[k].distance(test_pt) < 2.2 for k in btree.query(test_pt.buffer(2.5))):
                side_sign = try_s
                break
        sx, sz = side_sign * px, side_sign * pz  # outward into courtyard side

        # 1. Courtyard concrete/earth entrance path & driveway apron
        # Try both sides & slightly tighter lateral offsets so visible street yards get walkways!
        st_dist = dist_road - rw * 0.5 - 3.3  # stops neatly at the street fence line
        if 2.2 < st_dist < 28.0:
            path_start = -front_edge + 2.2
            path_end = -st_dist + 0.3
            p_len = path_start - path_end
            if p_len > 1.8:
                p_mid = (path_start + path_end) * 0.5
                p_w = rng.uniform(1.15, 1.55)
                for p_s in (1.0, -1.0):
                    found_p = False
                    for lat_off in (1.55, 2.35):
                        px0 = cx + p_mid * gx + p_s * (side_half + lat_off) * sx
                        pz0 = cz + p_mid * gz + p_s * (side_half + lat_off) * sz
                        p_poly = rect_poly(px0, pz0, p_len, p_w, ga)
                        if yard_clear(p_poly, b_margin=0.15, check_trees=False, allow_fence_zone=True):
                            p_style = 0 if rng.random() < 0.68 else 1  # concrete w/ curb vs earth
                            ypaths.append([R(px0), R(pz0), R(p_len), R(p_w), RA(ga), p_style])
                            found_p = True
                            break
                    if found_p:
                        break

        # Courtyard paved/earth apron beside the house (try both sides)
        if rng.random() < 0.78:
            ap_L = min(L * 0.75, 8.5) if end_facing else min(W * 0.9, 6.5)
            ap_W = rng.uniform(2.5, 4.0)
            for p_s in (1.0, -1.0):
                ap_x = cx + rng.uniform(-0.8, 1.5) * gx + p_s * (side_half + ap_W * 0.5 + 0.35) * sx
                ap_z = cz + rng.uniform(-0.8, 1.5) * gz + p_s * (side_half + ap_W * 0.5 + 0.35) * sz
                ap_poly = rect_poly(ap_x, ap_z, ap_L, ap_W, ga)
                if yard_clear(ap_poly, b_margin=0.12, check_trees=False, allow_fence_zone=False):
                    ypaths.append([R(ap_x), R(ap_z), R(ap_L), R(ap_W), RA(ga), 2 if rng.random() < 0.45 else 0])
                    break

        # 2. Vine-covered courtyard pergola (arched metal grapevine trellis — try both sides & narrower widths!)
        if rng.random() < 0.50:
            pl = min((L if end_facing else W) * 0.66, rng.uniform(4.6, 7.6))
            placed_perg = False
            for p_s in (1.0, -1.0):
                for pw in (rng.uniform(2.9, 3.5), 2.35):
                    pcx = cx + rng.uniform(-0.6, 1.2) * gx + p_s * (side_half + pw * 0.5 + 1.55) * sx
                    pcz = cz + rng.uniform(-0.6, 1.2) * gz + p_s * (side_half + pw * 0.5 + 1.55) * sz
                    p_poly = rect_poly(pcx, pcz, pl, pw, ga)
                    if yard_clear(p_poly, b_margin=0.35, check_trees=True):
                        register_prop(p_poly.buffer(0.35))
                        ypergolas.append([R(pcx), R(pcz), R(pl), R(pw), RA(ga), int(rng.integers(0, 3))])
                        placed_perg = True
                        break
                if placed_perg:
                    break

        # 3. Flower bed (front yard or along side path — whitewashed stones / low green curb!)
        if rng.random() < 0.80:
            fb_placed = False
            if st_dist > front_edge + 2.0:
                fb_L = min(side_half * 1.65, rng.uniform(3.2, 6.2))
                fb_W = rng.uniform(1.0, 1.35)
                fb_u = -(front_edge + rng.uniform(1.0, min(2.4, st_dist - front_edge - 0.9)))
                fb_x = cx + fb_u * gx + rng.uniform(-0.5, 0.5) * sx
                fb_z = cz + fb_u * gz + rng.uniform(-0.5, 0.5) * sz
                fb_poly = rect_poly(fb_x, fb_z, fb_L, fb_W, ga + math.pi * 0.5)
                if yard_clear(fb_poly, b_margin=0.25, check_trees=False):
                    register_prop(fb_poly.buffer(0.15))
                    ybeds.append([R(fb_x), R(fb_z), R(fb_L), R(fb_W), RA(ga + math.pi * 0.5), int(rng.integers(0, 4))])
                    fb_placed = True
            if not fb_placed:
                fb_L = rng.uniform(3.0, 5.4)
                fb_W = rng.uniform(0.95, 1.25)
                for p_s in (1.0, -1.0):
                    for lat in (2.8, 3.8):
                        fb_x = cx - front_edge * 0.2 * gx + p_s * (side_half + lat) * sx
                        fb_z = cz - front_edge * 0.2 * gz + p_s * (side_half + lat) * sz
                        fb_poly = rect_poly(fb_x, fb_z, fb_L, fb_W, ga)
                        if yard_clear(fb_poly, b_margin=0.25, check_trees=False):
                            register_prop(fb_poly.buffer(0.15))
                            ybeds.append([R(fb_x), R(fb_z), R(fb_L), R(fb_W), RA(ga), int(rng.integers(0, 4))])
                            fb_placed = True
                            break
                    if fb_placed:
                        break

        # Helper to try placing a freestanding yard prop at candidate (u, v) offsets in house frame
        def try_prop(kind, pw, pd, candidates, b_margin=0.65, rot_off=0.0):
            for u_off, v_off, extra_rot in candidates:
                qx = cx + u_off * gx + v_off * sx
                qz = cz + u_off * gz + v_off * sz
                pang = ga + rot_off + extra_rot
                poly = rect_poly(qx, qz, pw, pd, pang)
                if yard_clear(poly, b_margin=b_margin, check_trees=True):
                    register_prop(poly.buffer(0.35))
                    yprops.append([R(qx), R(qz), RA(pang), kind, int(rng.integers(0, 4))])
                    return True
            return False

        # 4. Well with little roof (kind 0) — courtyard or rear yard
        if rng.random() < 0.36:
            try_prop(0, 1.65, 1.65, [
                (0.2, side_half + 4.4, 0.0),
                (back_edge + 2.8, side_half + 1.8, 0.0),
                (back_edge + 2.6, 0.0, math.pi * 0.5),
                (0.2, -(side_half + 4.4), 0.0),
            ], b_margin=0.8)

        # 5. Wooden bench (kind 1) — courtyard side, front yard, or near porch
        if rng.random() < 0.58:
            try_prop(1, 1.75, 0.72, [
                (-front_edge * 0.3, side_half + 2.3, 0.0),
                (-(front_edge + 1.5), side_half * 0.5, math.pi * 0.5),
                (-front_edge * 0.3, -(side_half + 2.3), 0.0),
                (back_edge + 1.6, side_half + 0.8, math.pi * 0.5),
            ], b_margin=0.5)

        # 6. Elevated water tank / summer shower (kind 5) — rear yard / garden edge
        if rng.random() < 0.34:
            try_prop(5, 1.45, 1.45, [
                (back_edge + 3.4, -side_half * 0.4, 0.0),
                (back_edge + 3.2, side_half + 2.8, 0.0),
                (back_edge + 4.8, 1.2, 0.0),
            ], b_margin=0.75)

        # 7. Laundry line (kind 6) — sunny open strip in rear/side yard
        if rng.random() < 0.42:
            try_prop(6, 4.8, 0.8, [
                (back_edge + 3.2, side_half * 0.35, math.pi * 0.5),
                (1.2, side_half + 4.2, 0.0),
                (1.2, -(side_half + 4.2), 0.0),
                (back_edge + 4.6, -0.5, math.pi * 0.5),
            ], b_margin=0.65)

        # 8. Woodpile (kind 2) — rear yard or tucked near house/outbuilding back
        if rng.random() < 0.44:
            try_prop(2, 2.4, 1.05, [
                (back_edge + 1.8, -side_half * 0.65, math.pi * 0.5),
                (back_edge + 2.4, side_half + 3.2, 0.0),
                (back_edge + 4.0, -side_half * 0.9, 0.0),
            ], b_margin=0.55)

        # 9. Chicken run (kind 4) — rear yard transition toward garden
        if rng.random() < 0.25:
            try_prop(4, 4.1, 2.9, [
                (back_edge + 4.6, -side_half * 0.5, 0.0),
                (back_edge + 5.0, side_half + 2.2, 0.0),
                (back_edge + 6.4, 0.0, 0.0),
            ], b_margin=0.85)

        # 10. Haystack (kind 3) — back yard / rear corner near garden
        if rng.random() < 0.22:
            try_prop(3, 3.5, 3.5, [
                (back_edge + 5.8, -side_half - 0.8, 0.0),
                (back_edge + 6.5, side_half + 1.8, 0.0),
                (back_edge + 7.2, 0.0, 0.0),
            ], b_margin=1.0)

    # Also place a few woodpiles & chicken runs beside outbuildings/sheds (kind == 0)
    for b in sheds:
        if rng.random() > 0.24:
            continue
        cx, cz, L, W, ang = b[:5]
        ca, sa = math.cos(ang), math.sin(ang)
        side = 1.0 if rng.random() < 0.5 else -1.0
        # Woodpile right beside shed wall
        if rng.random() < 0.62:
            qx = cx - side * (W * 0.5 + 1.15) * sa
            qz = cz + side * (W * 0.5 + 1.15) * ca
            poly = rect_poly(qx, qz, 2.4, 1.05, ang)
            if yard_clear(poly, b_margin=0.35, check_trees=True):
                register_prop(poly.buffer(0.4))
                yprops.append([R(qx), R(qz), RA(ang), 2, int(rng.integers(0, 4))])
        else:
            # Chicken run beside shed
            qx = cx - side * (W * 0.5 + 2.4) * sa
            qz = cz + side * (W * 0.5 + 2.4) * ca
            poly = rect_poly(qx, qz, 4.0, 2.8, ang)
            if yard_clear(poly, b_margin=0.45, check_trees=True):
                register_prop(poly.buffer(0.5))
                yprops.append([R(qx), R(qz), RA(ang), 4, int(rng.integers(0, 4))])

    print(
        f'yards: gbeds={len(gbeds)} gborders={len(gborders)} ypaths={len(ypaths)} '
        f'ypergolas={len(ypergolas)} yprops={len(yprops)} ybeds={len(ybeds)}'
    )
    return dict(
        gbeds=gbeds,
        gborders=gborders,
        ypaths=ypaths,
        ypergolas=ypergolas,
        yprops=yprops,
        ybeds=ybeds,
    )
