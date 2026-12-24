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
    return fences, [c for _, c in corridors]


def _beyond(d, length):
    """Point further out along a driveway, so that a fence set behind its end still gets a gate."""
    u = np.array([d[2] - d[0], d[3] - d[1]])
    u /= max(np.linalg.norm(u), 1e-6)
    return (d[2] + u[0] * length, d[3] + u[1] * length)
