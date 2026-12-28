"""Which pixels of the picture of April 2018 are carriageway, within REACH metres of every known road.

Learned from the picture itself: the middle of the known roads against what lies beside them, by colour, evenness and
likeness to the road at that very place. So it also knows the wide worn corners of the junctions, which no map has.
Needs scikit-learn. Used by measure_roads.py."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from common import *

STEP, REACH, TILE, PAD = 0.4, 30.0, 160.0, 8.0


class RoadMask:
    def __init__(self, picture, lines, roofs):
        """lines: [(points, width)] of the roads as known so far; roofs: STRtree of building polygons."""
        self.im, self.roofs = picture, roofs
        P, W, T = [], [], []
        for pts, width in lines:
            q = np.asarray(pts, float)[:, :2]
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
            t = np.arange(0, s[-1], 2.0)
            p = np.c_[np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])]
            P.append(p); W.append(np.full(len(p), width)); T.append(np.full(len(p), len(T)))
        self.P, self.W, self.way = np.concatenate(P), np.concatenate(W), np.concatenate(T)
        c = picture.sample(self.P[:, 0], self.P[:, 1])
        self.seen = c.max(1) > 0
        # colour of the road here: the median over some 50 m of the same way
        self.C = np.stack([ndimage.median_filter(c[:, k], 25, mode='nearest') for k in range(3)], 1)
        self.tree = cKDTree(self.P)
        self.tiles = {}
        self.model = None
        self._learn()

    def _features(self, i, j):
        n = int((TILE + 2 * PAD) / STEP)
        x0, z0 = i * TILE - PAD, j * TILE - PAD
        X, Z = np.meshgrid(x0 + (np.arange(n) + 0.5) * STEP, z0 + (np.arange(n) + 0.5) * STEP)
        c = self.im.sample(X, Z)
        d, k = self.tree.query(np.c_[X.ravel(), Z.ravel()], distance_upper_bound=REACH + 5)
        ok = np.isfinite(d)
        k = np.where(ok, k, 0)
        g = lambda a, s: ndimage.gaussian_filter(a, s / STEP)
        fine = np.stack([g(c[..., q], 0.45) for q in range(3)], -1)
        wide = np.stack([g(c[..., q], 1.8) for q in range(3)], -1)
        lum, wl = fine.mean(-1), wide.mean(-1)
        rough = np.sqrt(np.maximum(g(c.mean(-1) ** 2, 1.2) - g(c.mean(-1), 1.2) ** 2, 0))
        ref = self.C[k].reshape(n, n, 3)
        rl = ref.mean(-1)
        green = lambda a: a[..., 1] - np.maximum(a[..., 0], a[..., 2])
        warm = lambda a: a[..., 0] - a[..., 2]
        F = np.stack([lum, green(fine), warm(fine), wl, green(wide), warm(wide), rough, lum - rl, green(fine) - green(ref),
                      warm(fine) - warm(ref), wl - rl, green(wide) - green(ref), rl, warm(ref)], -1).reshape(-1, 14)
        return X.ravel(), Z.ravel(), F, d, k, ok & (c.max(-1).ravel() > 0), n

    def _learn(self):
        from sklearn.ensemble import HistGradientBoostingClassifier
        rng = np.random.default_rng(2)
        keys = np.unique(np.floor(self.P[self.seen] / TILE).astype(int), axis=0)
        FX, Y = [], []
        for i, j in keys[rng.permutation(len(keys))[:90]]:
            x, z, F, d, k, ok, _ = self._features(i, j)
            half = self.W[k] / 2
            yes, no = ok & (d < 0.6 * half), ok & (d > half + 2.2) & (d < 24)
            for m, v in ((yes, 1), (no, 0)):
                q = np.flatnonzero(m)
                q = q[rng.permutation(len(q))[:1500]]
                FX.append(F[q]); Y.append(np.full(len(q), v))
        self.model = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.08, max_leaf_nodes=24, l2_regularization=2, random_state=1).fit(np.concatenate(FX), np.concatenate(Y))

    def tile(self, i, j):
        if (i, j) not in self.tiles:
            import shapely
            from shapely.geometry import box
            x, z, F, d, k, ok, n = self._features(i, j)
            v = np.zeros(len(x), np.float32)
            if ok.any():
                v[ok] = self.model.predict_proba(F[ok])[:, 1]
            for q in self.roofs.query(box(x.min(), z.min(), x.max(), z.max())):
                g = self.roofs.geometries[q].buffer(0.5)
                a, b, c, e = g.bounds
                m = np.flatnonzero((x > a) & (x < c) & (z > b) & (z < e))
                v[m[shapely.contains_xy(g, x[m], z[m])]] = 0
            r = int(PAD / STEP)
            self.tiles[i, j] = ndimage.gaussian_filter(v.reshape(n, n), 1.0)[r:-r, r:-r]
        return self.tiles[i, j]

    def at(self, x, z):
        """Probability of carriageway at points."""
        x, z = np.asarray(x, float), np.asarray(z, float)
        i, j = np.floor(x / TILE).astype(int), np.floor(z / TILE).astype(int)
        out = np.zeros(x.shape, np.float32)
        for a, b in np.unique(np.c_[i.ravel(), j.ravel()], axis=0):
            m = (i == a) & (j == b)
            t = self.tile(a, b)
            u = np.clip(((x[m] - a * TILE) / STEP).astype(int), 0, t.shape[1] - 1)
            v = np.clip(((z[m] - b * TILE) / STEP).astype(int), 0, t.shape[0] - 1)
            out[m] = t[v, u]
        return out
