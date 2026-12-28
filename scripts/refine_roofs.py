"""Move every side of a roof to the edge that the picture of April 2018 shows there; used by buildings.load_parts().

The network finds the roofs, but each of its sides is good to about a pixel or two (0.4 m each). Along every side the
contrast between the strip just inside and the strip just outside is measured for small shifts; the side goes to the
strongest edge, held back by a spring towards where the network put it. A roof may also turn by a few degrees.

  python -I -X utf8 scripts/refine_roofs.py        cross-check of the spring on data/audit/control_buildings.json"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from common import *

OFF = np.arange(-1.6, 1.61, 0.2)
TURN = np.radians([-4, -2, 0, 2, 4])
SPRING, STIFF, BIAS = 1.8, 0.10, (0.28, 0.35)       # per m2, per turn of 2 degrees, metres (east, south)


def curves(im, p):
    """Edge strength of the sides (+u, -u, +v, -v) at every shift, for every turn: turns x 4 x shifts."""
    out = np.zeros((len(TURN), 4, len(OFF)))
    for i, da in enumerate(TURN):
        c, s = math.cos(p['ang'] + da), math.sin(p['ang'] + da)
        for j, (sg, along) in enumerate(((1, 0), (-1, 0), (1, 1), (-1, 1))):
            half, other = (p['L'] / 2, p['W'] / 2) if along == 0 else (p['W'] / 2, p['L'] / 2)
            t = np.linspace(-other * 0.86, other * 0.86, max(6, int(other * 4)))
            d = half + OFF[:, None, None] + np.array([-0.55, -0.3, 0.3, 0.55])[None, :, None]           # shifts x strips x points
            u, v = (sg * d + 0 * t, 0 * d + t) if along == 0 else (0 * d + t, sg * d + 0 * t)
            col = im.sample(p['x'] + u * c - v * s, p['z'] + u * s + v * c)
            step = (col[:, :2].mean(1) - col[:, 2:].mean(1))                                             # shifts x points x colour
            # the same step all along the side counts, not single trees or stains
            out[i, j] = np.linalg.norm(np.median(step, 1), axis=-1) + 0.35 * np.abs(step).mean((1, 2))
    return out


def fit(p, E, spring=SPRING, stiff=STIFF, bias=BIAS):
    """The part with its sides moved."""
    c, s = math.cos(p['ang']), math.sin(p['ang'])
    lean = np.array([c * bias[0] + s * bias[1], -(c * bias[0] + s * bias[1]), -s * bias[0] + c * bias[1], s * bias[0] - c * bias[1]])
    # short sides and small roofs are harder to read: hold them tighter
    size = np.array([p['W'], p['W'], p['L'], p['L']])
    hold = spring * np.clip(9 / np.maximum(size, 3), 0.6, 2.2)
    best = None
    for i in range(len(TURN)):
        q = E[i] / np.maximum(E.max((0, 2))[:, None], 14)
        q = q - hold[:, None] * (OFF[None] - lean[:, None]) ** 2
        k = q.argmax(1)
        total = q[np.arange(4), k].sum() - stiff * abs(i - len(TURN) // 2)
        if best is None or total > best[0]:
            best = (total, i, OFF[k])
    _, i, o = best
    # nothing seen at all: only the common shift
    L, W = p['L'] + o[0] + o[1], p['W'] + o[2] + o[3]
    if L < 0.7 * p['L'] or W < 0.7 * p['W'] or L < 2 or W < 1.8:
        return p
    a = p['ang'] + TURN[i]
    u, v = (o[0] - o[1]) / 2, (o[2] - o[3]) / 2
    return {**p, 'x': p['x'] + u * math.cos(a) - v * math.sin(a), 'z': p['z'] + u * math.sin(a) + v * math.cos(a), 'L': L, 'W': W, 'ang': a}


def refine(parts, im):
    """Only automatic parts: what was drawn by hand stays."""
    out = []
    for p in parts:
        x, y = im.px(p['x'], p['z'])
        seen = 20 < x < im.M.shape[1] - 20 and 20 < y < im.M.shape[0] - 20 and im.M[int(y), int(x)].max() > 0
        out.append(p if p.get('hand') or p.get('now') or not seen or p['L'] * p['W'] > 900 else fit(p, curves(im, p)))
    return out


if __name__ == '__main__':
    from shapely.geometry import Polygon
    from shapely.strtree import STRtree
    import buildings as B
    from z18 import Imagery
    im = Imagery('data/imagery/wayback2023')
    parts = [p for p in B.load_parts(refined=False)]
    G = [B.poly(p) for p in parts]
    T = STRtree(G)
    pairs = []
    for w in json.loads((ROOT / 'data/audit/control_buildings.json').read_text()):
        for b in w['buildings']:
            q = Polygon(b['ring']).buffer(0)
            near = T.query(q)
            if not b['sure'] or not len(near):
                continue
            k = max(near, key=lambda k: G[k].intersection(q).area / G[k].union(q).area)
            if G[k].intersection(q).area / G[k].union(q).area > 0.45 and not parts[k].get('hand'):
                pairs.append((w['window'], parts[k], q, curves(im, parts[k])))
    iou = lambda p, q: (lambda g: g.intersection(q).area / g.union(q).area)(B.poly(p))
    print('single roofs to compare', len(pairs), 'IoU before', round(np.mean([iou(p, q) for _, p, q, _ in pairs]), 3))
    grid = [(s, t, b) for s in (0.15, 0.25, 0.35, 0.5, 0.8, 1.3, 2.5) for t in (0.05, 0.1, 0.3) for b in ((0, 0), (0.15, 0.2), (0.25, 0.3), (0.3, 0.4))]
    R = np.array([[iou(fit(p, E, *g), q) for _, p, q, E in pairs] for g in grid])
    half = np.array([w % 2 for w, *_ in pairs])
    for h in (0, 1):
        k = R[:, half == h].mean(1).argmax()
        print(f'chosen on half {h}: spring {grid[k]}, IoU there {R[k, half == h].mean():.3f}, on the other half {R[k, half != h].mean():.3f} (before {np.mean([iou(p, q) for w, p, q, _ in pairs if w % 2 != h]):.3f})')
    k = R.mean(1).argmax()
    print('all:', grid[k], R[k].mean().round(3), 'shares above 0.8:', (R[k] > 0.8).mean().round(2), 'before', np.mean([iou(p, q) > 0.8 for _, p, q, _ in pairs]).round(2))
