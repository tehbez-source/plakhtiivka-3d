"""Field tracks and yard roads that no map has, followed on the pictures of 2018 and 2024.

A driveway or a road of the map that stops in open grass usually goes on in the picture as two pale ruts. From every such
end the palest line is followed until it meets another road, a building or a yard. What does not lead anywhere is dropped
by build.py. The rough lines of data/tracks_wanted.json are laid on the picture in the same way.
Writes data/tracks_seen.json: {tracks: [{p: [[x, z], ...], w}], dead: [[x, z], ...], drop: [[x, z, radius], ...]}.

    python -I -X utf8 scripts/find_tracks.py [scene.json]"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
import shapely
from common import *
from z18 import Imagery

STEP, HALF = 1.0, 260                                   # metres of a pixel, half of the window round an end
GOOD, FAR = 0.5, 330.0                                 # mean likeness to a track along the line, longest line
SHIFT = (1.4, 2.0)                                      # the picture of 2024 lies this far to the south-east on the ground


def ridge(rgb):
    """0..1: a strip 2 to 5 m wide, paler and less green than what lies on both its sides."""
    r, g, b = np.moveaxis(rgb, -1, 0)
    v = cv2.GaussianBlur(0.5 * (r + g + b) / 3 + 1.6 * (r - g), (0, 0), 0.8).astype(np.float32)
    best = np.zeros_like(v)
    for k in range(16):
        a = math.pi * k / 16
        for w in (3, 5):
            n = 23
            y, x = np.mgrid[:n, :n] - n // 2
            along, across = np.abs(x * math.cos(a) + y * math.sin(a)), np.abs(-x * math.sin(a) + y * math.cos(a))
            inner = ((along < 9) & (across <= w / 2)).astype(np.float32)
            left = ((along < 9) & (across > w / 2 + 1) & (across <= w / 2 + 5) & (-x * math.sin(a) + y * math.cos(a) > 0)).astype(np.float32)
            right = left[::-1, ::-1]
            c = cv2.filter2D(v, -1, inner / inner.sum())
            side = np.maximum(cv2.filter2D(v, -1, left.copy() / left.sum()), cv2.filter2D(v, -1, right.copy() / right.sum()))
            best = np.maximum(best, c - side)
    return np.clip((best - 6) / 26.0, 0, 1)


def rect(x, z, L, W, a):
    c, s = math.cos(a), math.sin(a)
    return Polygon([(x + p * L / 2 * c - q * W / 2 * s, z + p * L / 2 * s + q * W / 2 * c) for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def graph_of(cost):
    n, m = cost.shape
    idx = np.arange(n * m).reshape(n, m)
    R, C, V = [], [], []
    for di, dj in ((0, 1), (1, 0), (1, 1), (1, -1)):
        a = idx[:n - di, max(0, -dj):m - max(0, dj)]; b = idx[di:, max(0, dj):m + min(0, dj)]
        w = (cost.ravel()[a] + cost.ravel()[b]) / 2 * math.hypot(di, dj)
        R.append(a.ravel()); C.append(b.ravel()); V.append(w.ravel())
    return coo_matrix((np.concatenate(V), (np.concatenate(R), np.concatenate(C))), shape=(n * m, n * m)).tocsr()


def like_track(old, new, X, Z):
    a, b = ridge(old.sample(X, Z)), ridge(new.sample(X + SHIFT[0], Z + SHIFT[1]))
    return np.maximum(0.5 * (a + cv2.dilate(b, np.ones((5, 5)))), 0.5 * (cv2.dilate(a, np.ones((5, 5))) + b))   # it lasts, so both pictures show it


def soften(q, k=13):
    h = min(k // 2, len(q) // 2 - 1)
    if h < 1:
        return q
    kernel = np.ones(2 * h + 1) / (2 * h + 1)
    soft = np.c_[[np.convolve(np.pad(q[:, i], h, mode='edge'), kernel, 'valid') for i in (0, 1)]].T
    soft[0], soft[-1] = q[0], q[-1]
    return soft


def lay(old, new, pts):
    """A rough line, laid on the palest strip within some 14 m of it."""
    out = [np.array(pts[0], float)]
    line = LineString(pts)
    for a, b in zip(pts, pts[1:]):
        x0, z0 = min(a[0], b[0]) - 25, min(a[1], b[1]) - 25
        w, h = int(max(a[0], b[0]) + 25 - x0), int(max(a[1], b[1]) + 25 - z0)
        X, Z = np.meshgrid(x0 + np.arange(w) + .5, z0 + np.arange(h) + .5)
        like = like_track(old, new, X, Z)
        off = shapely.distance(shapely.points(X.ravel(), Z.ravel()), line).reshape(X.shape)
        cost = 1 / (0.07 + like) + 0.35 * np.maximum(off - 4, 0) + 40 * (off > 16)
        cell = lambda p: int(np.clip(p[1] - z0, 0, h - 1)) * w + int(np.clip(p[0] - x0, 0, w - 1))
        # the corner itself moves to the best place near by
        near = np.where(np.hypot(X - b[0], Z - b[1]) < 9, like - 0.03 * np.hypot(X - b[0], Z - b[1]), -9)
        end = int(near.argmax())
        dist, prev = dijkstra(graph_of(cost), directed=False, indices=cell(out[-1]), return_predecessors=True)
        k, path = end, []
        while k >= 0 and k != cell(out[-1]):
            path.append(k); k = int(prev[k])
        for k in path[::-1]:
            out.append(np.array([X.ravel()[k], Z.ravel()[k]]))
    return soften(np.array(out), 17)


def main():
    s = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'web/scene.json').read_text(encoding='utf-8'))
    old, new = Imagery('data/imagery/wayback2023'), Imagery()
    houses = [rect(*b[:5]) for b in s['buildings']] + [rect(p['x'], p['z'], p['L'], p['W'], p['ang']) for e in s['big'] for p in e['parts']]
    fences = [LineString([f[:2], f[2:4]]) for f in s['fences']]
    yards = [Polygon([(q[2] + q[4][i], q[3] + q[4][i + 1]) for i in range(0, len(q[4]), 2)]).buffer(0) for q in s['courts']]
    roads = [LineString(r['p']).buffer(max(r['ws']) / 2) for r in s['roads']]
    TH, TF, TY, TR = (STRtree(g) for g in (houses, fences, yards, roads))
    near = lambda tree, p, d: len(tree.query(p, predicate='dwithin', distance=d)) > 0
    ends = []
    for q in s['drives']:
        a, b = Point(q[:2]), Point(q[2:4])
        far = lambda p: roads[TR.nearest(p)].distance(p)
        e, o = (a, b) if far(a) > far(b) else (b, a)
        if not near(TH, e, 14) and not near(TF, e, 3.5) and not near(TY, e, 3):
            ends.append((e.x, e.y, e.x - o.x, e.y - o.y, 'drive', q[4]))
    for i, r in enumerate(s['roads']):
        for k, n in ((0, 1), (-1, -2)):
            p = Point(r['p'][k])
            if [j for j in TR.query(p, predicate='dwithin', distance=2.5) if j != i] or abs(p.x) > 2600 or abs(p.y) > 3550 and p.y > 0:
                continue
            ends.append((p.x, p.y, p.x - r['p'][n][0], p.y - r['p'][n][1], 'road', r['w']))
    solid = STRtree(houses)
    on_farm = lambda p: near(TH, p, 9)
    tracks, dead, taken = [], [], []
    wanted = json.loads((ROOT / 'data/tracks_wanted.json').read_text(encoding='utf-8'))
    for q in wanted['ways']:
        line = LineString(q['p'] if q.get('exact') else lay(old, new, q['p'])).simplify(0.35)
        taken.append(line)
        tracks.append(dict(p=[[round(a, 1), round(b, 1)] for a, b in line.coords], w=q['w'], k=q.get('k', 5 if q['w'] >= 3.4 else 2), kind='wanted'))
    n = 2 * HALF
    for x, z, dx, dz, kind, width in ends:
        if any(t.distance(Point(x, z)) < 7 for t in taken):
            continue                                                        # another end already led here
        X, Z = np.meshgrid(x - HALF + (np.arange(n) + .5) * STEP, z - HALF + (np.arange(n) + .5) * STEP)
        like = like_track(old, new, X, Z)
        pts = shapely.points(X[::2, ::2].ravel(), Z[::2, ::2].ravel())
        def mask(tree, grow):
            m = np.zeros(pts.size, bool); m[tree.query(pts, predicate='dwithin', distance=grow)[0]] = True
            return np.kron(m.reshape(HALF, HALF), np.ones((2, 2), bool))
        own = set(TR.query(Point(x, z), predicate='dwithin', distance=22).tolist())
        others = STRtree([g for k, g in enumerate(roads) if k not in own] or [Polygon()])
        wall, road, yard, mine = mask(solid, 1.0), mask(others, 1.5), mask(TY, 0.5), mask(TR, 1.5)
        cost = 1 / (0.06 + like) + 60 * wall
        # the first steps go on in the direction of the end; the road it came from is no target
        d = math.hypot(dx, dz) or 1
        ahead = (X - x) * dx / d + (Z - z) * dz / d
        away = np.hypot(X - x, Z - z)
        cost += 25 * ((ahead < -1) & (away < 22))
        graph = graph_of(cost)
        start = HALF * n + HALF
        dist, prev = dijkstra(graph, directed=False, indices=start, return_predecessors=True, limit=FAR * 5)
        dist = dist.reshape(n, n)
        rim = np.zeros((n, n), bool); rim[[2, -3]] = rim[:, [2, -3]] = True                      # it goes on for more than 250 m
        target = (road | yard | mask(solid, 6.0) | (mine & (away > 70)) | rim) & (away > 18) & ((ahead > 6) | (away > 60)) & np.isfinite(dist)
        best = None
        if target.any():
            order = np.argsort(np.where(target, dist, np.inf).ravel())[:1]
            k, path = int(order[0]), []
            while k != start and k >= 0:
                path.append(k); k = int(prev[k])
            path = np.array(path[::-1])
            q = np.c_[X.ravel()[path], Z.ravel()[path]]
            length = float(np.hypot(*np.diff(q, axis=0).T).sum())
            score = float(like.ravel()[path].mean())
            weak = float((like.ravel()[path] < 0.2).mean())
            if length < FAR and score > GOOD and weak < 0.2 and length < 1.9 * math.dist(q[0], q[-1]):
                best = (q, score, length)
        if best is None:
            dead.append([round(x, 1), round(z, 1), kind])
            continue
        q = np.vstack([[x, z], best[0]])
        line = LineString(soften(q)).simplify(0.35)
        if kind == 'drive' and line.length < 34 and not on_farm(Point(q[-1])):   # a loop back to the street: no more than a wide verge
            dead.append([round(x, 1), round(z, 1), kind])
            continue
        taken.append(line)
        tracks.append(dict(p=[[round(a, 1), round(b, 1)] for a, b in line.coords], w=round(min(max(width, 2.6), 4.2), 1), k=2, score=round(best[1], 2), kind=kind))
    print('ends', len(ends), 'followed', len(tracks), 'km', round(sum(LineString(t['p']).length for t in tracks) / 1000, 1), 'lead nowhere', len(dead))
    (ROOT / 'data/tracks_seen.json').write_text(json.dumps(dict(tracks=tracks, dead=dead, drop=wanted['drop']), separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    main()
