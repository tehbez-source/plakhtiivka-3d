"""Where the street fences really run.

For each side of a village street the boundary of the yards is searched in the satellite images, between the
road edge and 22 m from its centre: a fence shows as a line parallel to the road, and the fronts of the houses
(gable ends usually stand on the boundary) say roughly how far out to look."""
import numpy as np
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree
import shapely
import shapely.ops
from roadmeasure import frame

STEP = 5.0
W_VERGE, W_PRIOR, W_JUMP, W_THIN = 0.035, 0.03, 0.08, 1.6   # tuned on 30 places read by eye, checked on others
OFFSETS = np.arange(5.0, 22.01, 0.5)


def _fronts(p, nrm, side, tree, footprints):
    """Distance from the road centre to the nearest building wall on this side, per station (NaN if none)."""
    out = np.full(len(p), np.nan)
    for i, (c, n) in enumerate(zip(p, nrm)):
        u = n * side
        t = np.array([u[1], -u[0]])
        probe = shapely.Polygon([c + t * 4 + u * 4, c - t * 4 + u * 4, c - t * 4 + u * 24, c + t * 4 + u * 24])
        for k in tree.query(probe):
            part = footprints[k].intersection(probe)
            if part.is_empty:
                continue
            d = float(((shapely.get_coordinates(part) - c) @ u).min())
            if d > 4.2 and not d >= out[i]:
                out[i] = d
    return out


def _fill(v, half, default):
    out = np.empty(len(v))
    for i in range(len(v)):
        w = v[max(i - half, 0):i + half + 1]
        w = w[~np.isnan(w)]
        out[i] = np.percentile(w, 30) if len(w) else np.nan
    if np.isnan(out).all():
        out[:] = default
    idx = np.arange(len(out))
    good = ~np.isnan(out)
    return np.interp(idx, idx[good], out[good])


def line_offsets(images, pts, half_width, side, tree, footprints):
    """Stations along the road and the fence distance from the centre at each."""
    s, p, nrm = frame(pts, STEP)
    prior = _fill(_fronts(p, nrm, side, tree, footprints), 6, 11.0) - 0.4
    prior = np.clip(prior, half_width + 2.6, 18.0)
    along = np.stack([nrm[:, 1], -nrm[:, 0]], 1)
    # the picture of April 2018 only: the later one lies 3-4 m off, which blurs a line this thin
    im = images[0]
    reach = np.arange(OFFSETS[0] - 3.0, OFFSETS[-1] + 3.01, 0.25)
    strip = p[:, None, None] + nrm[:, None, None] * side * reach[None, :, None, None] + along[:, None, None] * np.linspace(-STEP * 0.6, STEP * 0.6, 11)[None, None, :, None]
    c = im.sample(strip[..., 0], strip[..., 1])                                  # stations x distance x along x colour
    lum, green = c.mean(-1), c[..., 1] - np.maximum(c[..., 0], c[..., 2])
    at = lambda v, o: v[:, np.searchsorted(reach, OFFSETS + o - 1e-6)]
    med = lambda v: np.median(v, axis=2)
    step = np.abs(med(at(lum, 0.5) - at(lum, -0.5)))                            # an edge, the same all along the strip
    thin = np.abs(med(at(lum, 0.0) - 0.5 * (at(lum, 0.75) + at(lum, -0.75))))    # a line, light or dark
    band = lambda v, a, b: np.mean([med(at(v, o)) for o in np.arange(a, b + 0.01, 0.5)], 0)
    verge = np.clip(band(green, -2.5, -0.5) - band(green, 0.5, 2.5), -12, 12)      # grass outside, yard inside
    score = step + W_THIN * thin
    score = score / max(np.percentile(score, 95), 1e-6) + W_VERGE * verge
    score -= W_PRIOR * (OFFSETS[None, :] - prior[:, None]) ** 2
    score[:, OFFSETS < half_width + 2.2] = -1e3
    jump = W_JUMP * np.minimum((OFFSETS[:, None] - OFFSETS[None, :]) ** 2, 9.0)   # neighbours may stand back by some metres
    best, back = score[0].copy(), []
    for i in range(1, len(p)):
        total = best[:, None] - jump
        back.append(total.argmax(0))
        best = total.max(0) + score[i]
    path = [int(best.argmax())]
    for b in reversed(back):
        path.append(int(b[path[-1]]))
    off = OFFSETS[path[::-1]]
    if len(off) > 4:                                       # a median keeps the steps between households
        off = np.median(np.stack([np.pad(off, 2, 'edge')[k:k + len(off)] for k in range(5)]), 0)
    return s, p, nrm, off


def _pieces(g):
    """The lines of a clipped geometry, whatever shapely made of it."""
    return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'LineString' and q.length > 0.05]


def build(images, streets, footprints, blocked, drives, bound, rng, homes=None):
    """streets: [(points, width)] of village streets. blocked: shapely area where no fence may stand.
    Returns (fences, corridors): straight pieces [ax, az, bx, bz, colour, style] that share their end points
    along a yard, and the street corridors between the fences."""
    tree = STRtree(footprints)
    yards = STRtree(homes if homes is not None else footprints)   # farms and depots have no street fences of this kind
    sides, corridors = [], []
    for n, (pts, width) in enumerate(streets):
        if LineString(pts).length < 24:
            continue
        edges = []
        for side in (-1, 1):
            s, p, nrm, off = line_offsets(images, pts, width / 2, side, tree, footprints)
            if len(p) < 2:
                continue
            if len(off) > 4:
                off = np.convolve(np.pad(off, 1, 'edge'), [0.25, 0.5, 0.25], 'valid')
            line = LineString(p + nrm * side * off[:, None]).simplify(0.35)
            edges.append(np.array(line.coords))
            # yards: stretches with a building behind them; short gaps belong to the yard next door
            along = np.arange(0, line.length, 2.0)
            u = np.stack([np.interp(along / line.length, np.linspace(0, 1, len(nrm)), nrm[:, k]) for k in (0, 1)], 1) * side
            q = np.array([line.interpolate(t).coords[0] for t in along])
            yard = np.array([len(yards.query(Point(a + b * 10).buffer(13), predicate='intersects')) > 0 for a, b in zip(q, u)])
            sides.append((n, line, along, yard, u))
        if len(edges) == 2:
            corridors.append((n, shapely.Polygon(np.concatenate([edges[0], edges[1][::-1]])).buffer(0)))
    others = STRtree([c for _, c in corridors])
    walls = shapely.union_all([f.buffer(0.12) for f in footprints])
    shapely.prepare(walls)
    gates = [(LineString([d[:2], _beyond(d, 10)]), min(max(d[4], 3.0), 4.2)) for d in drives]
    gtree = STRtree([g for g, _ in gates]) if gates else None
    fences = []

    def put(a, b, colour, style):
        fences.append([round(float(v), 2) for v in (*a, *b)] + [colour, style])

    for n, line, along, yard, _ in sides:
        runs, i = [], 0
        while i < len(yard):
            if not yard[i]:
                i += 1
                continue
            j = i
            while j < len(yard) and (yard[j] or yard[j:j + 6].any()):
                j += 1
            if j - i >= 4:
                runs.append((along[i], min(along[j - 1] + 2.0, line.length)))
            i = j
        # the fence of one street stops where the corridor of a crossing street begins, so that corners meet
        cross = [corridors[k][1] for k in others.query(line) if corridors[k][0] != n]
        cut = shapely.union_all([blocked, *(c.buffer(-0.4) for c in cross)])
        for t0, t1 in runs:
            stretch = shapely.ops.substring(line, t0, t1)
            free = stretch.intersection(bound).difference(cut).difference(walls)
            for part in _pieces(free):
                if part.length < 7.0:
                    continue
                # gates first: each takes its width out of the line
                marks = []
                if gtree is not None:
                    for k in gtree.query(part, predicate='intersects'):
                        x = part.intersection(gates[k][0])
                        if x.geom_type == 'Point':
                            marks.append((part.project(x), gates[k][1]))
                marks.sort()
                spans, last = [], 0.0
                for m, w in marks:
                    lo, hi = max(m - w / 2, last), m + w / 2
                    if hi - lo < 2.6 or hi > part.length:
                        continue
                    spans.append((lo, hi))
                    last = hi
                # households of about 20 m, each with its own fence
                stops, t = [0.0], float(rng.uniform(12, 26))
                while t < part.length - 9:
                    stops.append(t)
                    t += float(rng.uniform(16, 27))
                stops.append(part.length)
                for a, b in zip(stops, stops[1:]):
                    colour, style = int(rng.integers(0, 6)), int(rng.choice([0, 1, 1, 3, 4, 4, 5, 5]))
                    t = a
                    for lo, hi in [q for q in spans if a <= (q[0] + q[1]) / 2 < b] + [(b, b)]:
                        lo = max(lo, t)
                        if lo - t > 0.3:
                            c = shapely.ops.substring(part, t, min(lo, part.length)).coords
                            for u, v in zip(c, c[1:]):
                                put(u, v, colour, style)
                        if hi > lo:
                            put(part.interpolate(lo).coords[0], part.interpolate(hi).coords[0], colour, 2)
                        t = max(hi, t)
    return fences, [c for _, c in corridors], sides


def _beyond(d, length):
    """Point further out along a driveway, so that a fence set behind its end still gets a gate."""
    u = np.array([d[2] - d[0], d[3] - d[1]])
    u /= max(np.linalg.norm(u), 1e-6)
    return (d[2] + u[0] * length, d[3] + u[1] * length)


def lots(im, sides, buildings, drives, blocked, bound, rng):
    """Fences between neighbours and along the back of the yards: [ax, az, bx, bz, colour, 14].

    A yard is entered through its gate, so between two entrances next to each other there is a boundary. It is looked
    for in the picture of 2018 as the line, about parallel to the walls of the houses, that shows best as an edge or a
    thin stripe and crosses no building. The back fence is the edge between the yard and the ploughed garden."""
    tree = STRtree(buildings)
    area = np.array([g.area for g in buildings])
    axes = np.array([_axis(g) for g in buildings])
    core, skin = [g.buffer(-0.35) for g in buildings], [g.buffer(0.1) for g in buildings]
    through = lambda ray: sum(core[i].intersection(ray).length for i in tree.query(ray))
    blocks = list(getattr(blocked, 'geoms', [blocked]))
    btree = STRtree(blocks)

    # corner plots have two streets: a line ends at a fence that is there already, and never doubles one
    streets = [line for _, line, _, yard, _ in sides]
    stree, cells = STRtree(streets), {}

    def around(line):
        x0, z0, x1, z1 = line.bounds
        keys = [(i, j) for i in range(int((x0 - 3) // 40), int((x1 + 3) // 40) + 1) for j in range(int((z0 - 3) // 40), int((z1 + 3) // 40) + 1)]
        return keys, {id(q): q for k in keys for q in cells.get(k, ())}.values()

    def settle(p, q, own):
        """The part of p-q that may stand, or None."""
        line = LineString([p, q])
        others = [streets[i] for i in stree.query(line.buffer(2.5)) if i != own] + list(around(line)[1])
        near = LineString([line.interpolate(1.0), line.interpolate(line.length)])
        stop = line.length
        for o in others:
            hit = near.intersection(o)
            for g in getattr(hit, 'geoms', [hit]):
                if not g.is_empty:
                    stop = min(stop, line.project(Point(g.coords[0])))
        if stop < 5:
            return None
        line = LineString([p, line.interpolate(stop)])
        for o in others:
            if line.intersection(o.buffer(2.4)).length > max(0.45 * line.length, 5.0):
                return None
        for k in around(line)[0]:
            cells.setdefault(k, []).append(line)
        return line

    def emit(line, colour):
        for i in tree.query(line, predicate='intersects'):
            line = line.difference(skin[i])
        for i in btree.query(line, predicate='intersects'):
            line = line.difference(blocks[i])
        for part in _pieces(line.intersection(bound)):
            if part.length < 1.2:
                continue
            n = max(1, int(round(part.length / 5.0)))
            q = [part.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)]
            out.extend([[round(float(v), 2) for v in (*a, *b)] + [colour, 14] for a, b in zip(q, q[1:])])

    ends = [LineString([d[:2], _beyond(d, 10)]) for d in drives]
    dtree = STRtree(ends)
    out = []

    def score(p, d, depth):
        """How well a line shows: from p along d."""
        s = np.arange(1.0, depth, 0.7)
        q = p[None] + d[None] * s[:, None]
        n = np.array([-d[1], d[0]])
        off = np.array([-0.9, -0.5, 0.0, 0.5, 0.9])
        lum = im.sample(q[:, 0, None] + n[0] * off[None], q[:, 1, None] + n[1] * off[None]).mean(-1)
        step, thin = np.abs(lum[:, 3] - lum[:, 1]), np.abs(lum[:, 2] - 0.5 * (lum[:, 0] + lum[:, 4]))
        v = np.convolve(step + 1.3 * thin, np.ones(5) / 5, 'same')
        return float(np.minimum(v, 30).mean())

    for own in sorted(range(len(sides)), key=lambda i: -sides[i][1].length):
        _, line, along, yard, u = sides[own]
        if line.length < 24 or not yard.any():
            continue
        cross = sorted(line.project(line.intersection(ends[k])) for k in dtree.query(line, predicate='intersects')
                       if line.intersection(ends[k]).geom_type == 'Point')
        gates = []
        for t in cross:
            if not gates or t - gates[-1] > 5:
                gates.append(t)
        cuts = [0.0] + gates + [line.length]
        lines = []
        for a, b in zip(cuts, cuts[1:]):
            room = b - a
            if room < 7:
                continue
            count = 1 if room < 38 else int(round(room / 24))
            lo = a + (2.0 if a > 0 else 0.5)
            hi = b - (2.0 if b < line.length else 0.5)
            t = np.arange(lo, hi, 0.5)
            t = t[[bool(yard[min(int(v / 2.0), len(yard) - 1)]) for v in t]] if len(t) else t
            found = []
            for v in t:
                p = np.array(line.interpolate(v).coords[0])
                k = min(int(v / 2.0), len(u) - 1)
                nrm = u[k] / max(np.hypot(*u[k]), 1e-6)
                near = [i for i in tree.query(Point(p + nrm * 14).buffer(17)) if area[i] > 14]
                if not near:
                    continue
                turns = [((axes[i] - np.arctan2(nrm[1], nrm[0]) + np.pi / 4) % (np.pi / 2)) - np.pi / 4 for i in near]
                turn = float(np.average(np.clip(turns, -0.5, 0.5), weights=area[near]))
                base = np.arctan2(nrm[1], nrm[0]) + turn
                back = max(float(((np.array(buildings[i].exterior.coords) - p) @ nrm).max()) for i in near)
                depth = float(np.clip(back + 3.0, 14, 40))
                for da in (-0.05, 0.0, 0.05):
                    d = np.array([np.cos(base + da), np.sin(base + da)])
                    ray = LineString([p + d * 0.3, p + d * depth])
                    if through(ray) > 0.8:
                        continue
                    middle = 0.06 * abs(v - (a + b) / 2) / max(room / 2, 1)
                    found.append((score(p, d, depth) * (1 - middle), v, p, d, depth))
            found.sort(key=lambda q: -q[0])
            kept = []
            for q in found:
                if len(kept) == count:
                    break
                if all(abs(q[1] - w[1]) > 11 for w in kept):
                    kept.append(q)
            lines += kept
        lines.sort(key=lambda q: q[1])
        whole = []
        for q in lines:
            _, v, p, d, depth = q
            stands = settle(p, p + d * depth, own)
            if stands is None:
                whole.append(False)
                continue
            whole.append(stands.length > depth - 0.5)
            emit(stands, int(rng.integers(0, 6)))
        # the back of the yard between two boundaries of one lot
        for (q, w), fit in zip(zip(lines, lines[1:]), zip(whole, whole[1:])):
            if not all(fit) or w[1] - q[1] > 46 or not any(q[1] < t < w[1] for t in gates):
                continue
            a0, a1 = q[2] + q[3] * q[4], w[2] + w[3] * w[4]
            best = None
            for back in np.arange(-3.0, 9.1, 1.0):
                b0, b1 = a0 + q[3] * back, a1 + w[3] * back
                L = np.hypot(*(b1 - b0))
                if L < 6 or through(LineString([b0, b1])) > 0.8:
                    continue
                v = score(b0, (b1 - b0) / L, L) - 0.25 * abs(back)
                if best is None or v > best[0]:
                    best = (v, b0, b1)
            if best is None:
                continue
            _, b0, b1 = best
            back = settle(b0, b1, own)
            if back is None or back.length < np.hypot(*(b1 - b0)) - 1.5:
                continue
            gap = rng.uniform(0.25, 0.75)
            L = np.hypot(*(b1 - b0))
            style = int(rng.integers(0, 6))
            for s0, s1 in ((0.0, gap - 0.7 / L), (gap + 0.7 / L, 1.0)):                  # a wicket to the garden
                emit(LineString([b0 + (b1 - b0) * s0, b0 + (b1 - b0) * s1]), style)
            for e, o in ((b0, a0), (b1, a1)):                                            # the sides reach the back fence
                if np.hypot(*(e - o)) > 0.4:
                    emit(LineString([o, e]), style)
    return out


def _axis(g):
    c = np.array(g.minimum_rotated_rectangle.exterior.coords)
    e = c[1:3] - c[:2]
    k = int(np.hypot(*e[1]) > np.hypot(*e[0]))
    return float(np.arctan2(e[k][1], e[k][0]))

