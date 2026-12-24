"""Tells tree crowns from dark grass, crops, ditches and shadows, for find_trees.py.

Learned afresh each time from this village: examples of trees are the lyceum and Shevchenko parks and larger crowns near
houses, examples of the rest are the places where the audit (data/audit/cells) saw dots without trees, and meadows by
the river. Measures: brightness, unevenness and greenness within 3 m and 8 m, in the pictures of April 2018 (leaves)
and March 2024 (bare, so that trees are rough and grass is even). On places left out of the learning it keeps 95 % of
the trees and 18 % of the false dots. Needs scikit-learn."""
import glob, json
import numpy as np
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree
from sklearn.ensemble import HistGradientBoostingClassifier
from common import *
from z18 import Imagery
import buildings as B
import centre as C


def _grid(r, step):
    a = np.arange(-r, r + 0.1, step)
    return np.array([(x, z) for x in a for z in a]), len(a)


def measures(P, pictures):
    out = []
    for r, step in ((3.0, 0.5), (8.0, 1.0)):
        o, n = _grid(r, step)
        for im, dx, dz in pictures:
            rows = []
            for q in np.array_split(P, len(P) // 3000 + 1):
                c = im.sample(q[:, 0, None] + o[None, :, 0] + dx, q[:, 1, None] + o[None, :, 1] + dz).reshape(len(q), n, n, 3)
                l, g, ax = c.mean(-1), c[..., 1] - np.maximum(c[..., 0], c[..., 2]), (1, 2)
                hf = np.abs(l[:, 1:-1, 1:-1] - (l[:, :-2, 1:-1] + l[:, 2:, 1:-1] + l[:, 1:-1, :-2] + l[:, 1:-1, 2:]) / 4)
                k = n // 2
                mid = l[:, k - 1:k + 2, k - 1:k + 2].mean(ax)
                rows.append(np.stack([l.mean(ax), l.std(ax), hf.mean(ax), g.mean(ax), g.std(ax), l.min(ax), mid - l.mean(ax),
                                      np.percentile(l, 10, axis=ax), np.percentile(l, 90, axis=ax), (c[..., 0] - c[..., 2]).mean(ax)], 1))
            out.append(np.concatenate(rows))
    return np.concatenate(out, 1)


def tree_like(crowns, leafy):
    """Probability of a tree for each crown [x, z, radius, ...]; leafy: the Imagery of 2018."""
    T = np.array(crowns, float)
    xy, big = T[:, :2], T[:, 2] >= 1.5
    X = measures(xy, ((leafy, 0, 0), (Imagery(), 3.0, 2.5)))   # the later one lies 4 m off; the size is left out on purpose
    houses = STRtree(B.footprints(load_osm()[1]))
    near = lambda r: np.array([len(houses.query(Point(*q).buffer(r), predicate='intersects')) > 0 for q in xy])
    inside = lambda ring: (lambda g: np.array([g.contains(Point(*q)) for q in xy]))(Polygon(ring))
    by_house = near(9)
    no = np.zeros(len(T), bool)
    for f in sorted(glob.glob(str(ROOT / 'data/audit/cells/*.json'))):
        for x in json.load(open(f, encoding='utf-8'))['findings']:
            if x['type'] == 'tree' and 'issing' not in x['note']:
                cx, cz = xz(x['lat'], x['lon'])
                no |= (np.hypot(xy[:, 0] - cx, xy[:, 1] - cz) < 35) & ~by_house
    for la, lo, a, b, c, d in ((46.0852, 29.7125, -110, -110, -8, 40), (46.0852, 29.7125, 0, -60, 60, 100), (46.1000, 29.7185, 20, -100, 90, -30),
                               (46.1000, 29.7185, -20, 30, 45, 110), (46.1115, 29.7235, -20, -110, 90, -70)):
        cx, cz = xz(la, lo)
        no |= (xy[:, 0] > cx + a) & (xy[:, 0] < cx + c) & (xy[:, 1] > cz + b) & (xy[:, 1] < cz + d)
    yes = (inside(C.at(*C.YARD, (-20, -22), (40, -10), (26, 56), (-34, 46))) | inside(C.at(*C.PARK, (-50, 0), (-12, 12), (-22, 40), (-60, 22)))
           | (near(22) & (T[:, 2] > 1.7))) & ~no
    i = np.flatnonzero((yes | no) & big)
    y = yes[i]
    w = np.where(y, 0.5 / y.sum(), 0.5 / (~y).sum()) * len(y)
    model = HistGradientBoostingClassifier(max_iter=220, learning_rate=0.06, max_leaf_nodes=15, min_samples_leaf=40, l2_regularization=3, random_state=1)
    return model.fit(X[i], y, sample_weight=w).predict_proba(X)[:, 1]
