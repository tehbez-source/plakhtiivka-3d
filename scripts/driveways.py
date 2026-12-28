"""Entrances from the streets to the yards: strips of bare ground or concrete that leave the carriageway, cross the
verge and end at a gate. Used by measure_roads.py.

Candidates are found generously: at every place along a street the best line across the verge, straight or slanting,
which is paler than what lies on both sides of it. A classifier learned from places judged by eye
(data/driveway_labels.json) then says which of them are entrances. Needs scikit-learn.

  python -I -X utf8 scripts/driveways.py test     how good it is on streets it has not learned from"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from scipy import ndimage
from common import *

DS, DD = 0.4, 0.4                       # step along the street and away from it, metres
REACH = 15.0
SLANTS = np.arange(-0.8, 0.81, 0.1)     # metres along the street per metre away from it
LABELS = ROOT / 'data/driveway_labels.json'
KINDS = ('residential', 'unclassified', 'tertiary', 'service')


def bareness(c):
    """Pale and not green."""
    lum, green = c.mean(-1), c[..., 1] - np.maximum(c[..., 0], c[..., 2])
    return lum - 2.6 * np.maximum(green, 0)


def strip(im, line, width, side):
    """The verge as a picture: rows along the street, columns away from its edge (from 2 m inside the carriageway)."""
    line = np.asarray(line, float)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    t = np.arange(0, s[-1], DS)
    p = np.c_[np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])]
    half = np.interp(t, s, np.asarray(width, float)) / 2
    d = np.gradient(ndimage.gaussian_filter1d(p, 6, axis=0, mode='nearest'), axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    nrm = np.c_[-d[:, 1], d[:, 0]] * side
    off = np.arange(-2.0, REACH, DD)
    q = p[:, None] + nrm[:, None] * (half[:, None] + off[None])[..., None]
    return p, half, nrm, d, off, im.sample(q[..., 0], q[..., 1])


def candidates(im, line, width, side, houses):
    """One row per candidate: position, direction, reach, width and the measures the classifier looks at."""
    from shapely.geometry import Point, LineString
    p, half, nrm, along, off, c = strip(im, line, width, side)
    if len(p) < 40:
        return []
    b = ndimage.gaussian_filter(bareness(c), (1.2, 0.8))
    lum, green = c.mean(-1), c[..., 1] - np.maximum(c[..., 0], c[..., 2])
    road = ndimage.median_filter(np.median(b[:, off < -0.4], 1), 101, mode='nearest')
    zone = (off > 1.2) & (off < 9)
    verge = ndimage.percentile_filter(np.percentile(b[:, zone], 30, axis=1), 40, 125, mode='nearest')
    k = (b - verge[:, None]) / np.maximum(road - verge, 12)[:, None]      # 0 grass .. 1 as bare as the street
    n, rows = len(p), []
    use = np.flatnonzero((off > 0.6) & (off < 8.5))
    i = np.arange(n)
    best, slant = np.full(n, -9.0), np.zeros(n)
    at = lambda shift: k[np.clip(np.round(i[:, None] + shift[None]).astype(int), 0, n - 1), use[None]]
    for sl in SLANTS:
        go = sl * off[use] / DS
        mid = at(go)
        flank = np.maximum(at(go - 2.8 / DS), at(go + 2.8 / DS)).mean(1), np.minimum(at(go - 2.8 / DS), at(go + 2.8 / DS)).mean(1)
        v = np.percentile(mid, 25, axis=1) + 0.5 * mid.mean(1) - 0.35 * flank[0] - 0.45 * flank[1] - 0.12 * abs(sl)
        better = v > best
        best[better], slant[better] = v[better], sl
    top = np.flatnonzero((best == ndimage.maximum_filter1d(best, 11)) & (best > 0.02))
    for j in top:
        if j < 6 or j > n - 7:
            continue
        sl = slant[j]
        go = lambda d: np.clip(int(round(j + sl * d / DS)), 0, n - 1)
        prof = np.array([k[max(go(o) - 1, 0):go(o) + 2, m].mean() for m, o in enumerate(off)])
        m, low = int(np.searchsorted(off, 1.0)), 0
        while m < len(off) - 1:                                             # how far the bare strip goes
            low = low + 1 if prof[m] < 0.22 else 0
            if low > 2:
                break
            m += 1
        reach = float(off[max(m - low, 0)])
        wide = []
        for o in (1.6, 3.0, 4.4):
            m0, g = int(np.searchsorted(off, o)), go(o)
            cut = 0.5 * max(k[g, m0], 0.3)
            a = b_ = g
            while a > 0 and k[a - 1, m0] > cut and g - a < 14: a -= 1
            while b_ < n - 1 and k[b_ + 1, m0] > cut and b_ - g < 14: b_ += 1
            wide.append((b_ - a + 1) * DS)
        e = p[j] + nrm[j] * (half[j] + max(reach, 3.0)) + along[j] * sl * max(reach, 3.0)
        near = [houses.geometries[q].distance(Point(e)) for q in houses.query(Point(e).buffer(25))]
        ray = LineString([p[j] + nrm[j] * half[j], p[j] + nrm[j] * (half[j] + 9) + along[j] * sl * 9])
        hit = any(houses.geometries[q].intersects(ray) for q in houses.query(ray))
        flat = lambda o0, o1, a: float(np.mean([a[go(o), int(np.searchsorted(off, o))] for o in np.arange(o0, o1, 0.8)]))
        ft = [best[j], sl, reach, np.median(wide), wide[0], wide[2], flat(0.8, 3, k), flat(3, 6, k), flat(6, 10, k), flat(1, 8, lum), flat(1, 8, green),
              min(near, default=25), float(hit), road[j] - verge[j], np.percentile(best[max(j - 40, 0):j + 41], 90), half[j],
              flat(1, 7, ndimage.uniform_filter1d(k, 21, axis=0)), k[max(j - 30, 0):j + 31, zone].std()]
        rows.append(dict(x=float(p[j, 0]), z=float(p[j, 1]), nx=float(nrm[j, 0]), nz=float(nrm[j, 1]), tx=float(along[j, 0]), tz=float(along[j, 1]),
                         half=float(half[j]), slant=float(sl), reach=reach, wide=float(np.median(wide)), f=[round(float(v), 3) for v in ft]))
    return rows


class Judge:
    """Mean of two kinds of trees."""

    def __init__(self, X, y):
        from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
        self.parts = [HistGradientBoostingClassifier(max_iter=120, learning_rate=0.06, max_leaf_nodes=8, min_samples_leaf=8, l2_regularization=2, random_state=1).fit(X, y),
                      RandomForestClassifier(500, min_samples_leaf=3, max_features=5, random_state=1, class_weight='balanced').fit(X, y)]

    def sure(self, X):
        return np.mean([m.predict_proba(X)[:, 1] for m in self.parts], 0)


def learned():
    q = json.loads(LABELS.read_text())
    return Judge(np.array([r['f'] for r in q]), np.array([r['yes'] for r in q]))


def entrances(rows, model, cut=0.5):
    """[x0, z0, x1, z1, width, surface] of the candidates taken for entrances, no two closer than 5 m."""
    if not rows:
        return []
    sure = model.sure(np.array([r['f'] for r in rows]))
    out, kept = [], []
    for i in np.argsort(-sure):
        r = rows[i]
        if sure[i] < cut or any(math.hypot(r['x'] - a, r['z'] - b) < 5.0 for a, b in kept):
            continue
        kept.append((r['x'], r['z']))
        go, a, d = r['slant'], r['half'] - 0.4, max(min(r['reach'], 12.0), 3.5)
        p0 = (r['x'] + r['nx'] * a, r['z'] + r['nz'] * a)
        p1 = (r['x'] + r['nx'] * (r['half'] + d) + r['tx'] * go * d, r['z'] + r['nz'] * (r['half'] + d) + r['tz'] * go * d)
        pale = r['f'][9] > 128                                               # concrete or crushed stone, not earth
        out.append([round(v, 1) for v in (*p0, *p1, float(np.clip(r['wide'], 2.2, 4.2)))] + [1 if pale else 5])
    return out


if __name__ == '__main__' and sys.argv[1:] == ['test']:
    from sklearn.model_selection import GroupKFold
    q = json.loads(LABELS.read_text())
    X, y = np.array([r['f'] for r in q]), np.array([r['yes'] for r in q])
    where, p = np.unique([f"{r['way']} {r['z'] // 300}" for r in q], return_inverse=True)[1], np.zeros(len(y))
    for a, b in GroupKFold(6).split(X, y, where):                            # stretches of 300 m are left out together
        p[b] = Judge(X[a], y[a]).sure(X[b])
    for cut in (0.4, 0.5, 0.6):
        print(f'cut {cut}: finds {((p > cut) & (y == 1)).sum() / y.sum():.2f} of the entrances, {((p > cut) & (y == 1)).sum() / (p > cut).sum():.2f} of its finds are entrances')
