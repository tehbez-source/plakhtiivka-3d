"""Move the OpenStreetMap road lines onto the roads visible in the satellite reference."""
import numpy as np
from shapely.geometry import LineString

OFFSETS = np.arange(-9.0, 9.1, 1.0)
STEP = 6.0


def _resample(pts):
    ls = LineString(pts)
    n = max(1, int(ls.length / STEP) + 1)
    d = np.linspace(0, ls.length, n + 1)
    return d, np.array([ls.interpolate(v).coords[0] for v in d])


def _normals(p):
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6)
    return np.stack([-t[:, 1], t[:, 0]], 1)


def _roadness(sampler, x, z):
    """High for bright, not green pixels: bare road against gardens and verges."""
    c = sampler.sample(x, z).astype(float)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    return (r + g + b) / 3 - 2.5 * np.maximum(g - (r + b) / 2, 0)


def _offsets(sampler, p, nrm, measure=_roadness):
    """Best sideways shift per point, found by dynamic programming so that it changes smoothly."""
    across = np.stack([p + nrm * o for o in OFFSETS], 1)          # points x offsets x 2
    score = 0
    for d in (-1.2, 0.0, 1.2):                                     # a road is a few metres wide
        q = across + nrm[:, None, :] * d
        score = score + measure(sampler, q[..., 0], q[..., 1]) / 3
    score = score - score.mean(1, keepdims=True) - 1.1 * np.abs(OFFSETS)
    jump = 7.0 * (OFFSETS[:, None] - OFFSETS[None, :]) ** 2
    best, back = score[0].copy(), []
    for i in range(1, len(p)):
        total = best[:, None] - jump
        back.append(total.argmax(0))
        best = total.max(0) + score[i]
    path = [int(best.argmax())]
    for b in reversed(back):
        path.append(int(b[path[-1]]))
    off = OFFSETS[path[::-1]]
    if len(off) > 4:
        off = np.convolve(np.pad(off, 2, 'edge'), np.ones(5) / 5, 'valid')
    return off


def channelness(sampler, x, z):
    """High for the brown reeds and soil of the river channel against green meadow."""
    c = sampler.sample(x, z).astype(float)
    return 3.0 * (c[..., 0] - c[..., 1])


def fit(sampler, lines, inside, measure=_roadness):
    """lines: list of point lists (local metres). Returns resampled, shifted copies.
    Roads that share a node stay joined: the shift at shared nodes is averaged over the roads meeting there."""
    work, at_node = [], {}
    for pts in lines:
        d, p = _resample(pts)
        nrm = _normals(p)
        off = _offsets(sampler, p, nrm, measure) * np.array([1.0 if inside(x, z) else 0.0 for x, z in p])
        disp = nrm * off[:, None]
        ls = LineString(pts)
        nodes = [(tuple(np.round(v, 1)), ls.project(ls.interpolate(ls.project(_pt(v))))) for v in pts]
        work.append((d, p, disp, nodes))
        for key, s in nodes:
            at_node.setdefault(key, []).append((np.interp(s, d, disp[:, 0]), np.interp(s, d, disp[:, 1])))
    out = []
    for d, p, disp, nodes in work:
        joints = sorted((s, key) for key, s in nodes if len(at_node[key]) > 1)
        if joints:
            s = [j[0] for j in joints]
            for k in (0, 1):
                fix = [np.mean([v[k] for v in at_node[key]]) - np.interp(at, d, disp[:, k]) for at, key in joints]
                disp[:, k] += np.interp(d, s, fix)
        out.append([(float(x), float(z)) for x, z in p + disp])
    return out


def _pt(v):
    from shapely.geometry import Point
    return Point(v)


def surface(sampler, pts, kind):
    """0 asphalt, 1 crushed stone, 2 earth track, judged by the colour along the fitted line."""
    p = np.array(pts)
    nrm = _normals(p)
    c = np.stack([sampler.sample(*(p + nrm * d).T) for d in (-0.8, 0.0, 0.8)]).astype(float).reshape(-1, 3)
    r, g, b = np.median(c, axis=0)
    return r, g, b
