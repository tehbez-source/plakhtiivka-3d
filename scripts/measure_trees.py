"""How tall and wide the trees really are. Two checks that know nothing of the canopy height map used by find_trees.py:

  shadow  trees that stand alone on bare soil in the picture of 29 April 2018. The sun stood at 57.5 degrees in the
          bearing 165 (the shadows of the picture themselves point to 345), so the length of a tree together with its
          shadow, less its width, gives the height
  laser   photons of ICESat-2 (NASA) that came back from above the ground, for places of equal height on the map

  python -I -X utf8 scripts/measure_trees.py [scene.json ...]"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from scipy import ndimage
from common import *
import relief
from fetch_canopy import Canopy
from z18 import Imagery

SUN, BEARING = math.tan(math.radians(57.5)), math.radians(345)


def shadows():
    """Rows (x, z, width, height) of trees alone on bare soil, measured on the picture."""
    im = Imagery('data/imagery/wayback2023')
    roof, _ = relief.cover_share(load_osm()[1], 10)
    d = np.array([math.sin(BEARING), -math.cos(BEARING)])
    p = np.array([-d[1], d[0]])
    m, out = 0.3, []
    n = int(300 / m)
    for tz in range(-2600, 2600, 300):
        for tx in range(-1500, 1500, 300):
            X, Z = np.meshgrid(tx + (np.arange(n) + .5) * m, tz + (np.arange(n) + .5) * m)
            a = im.sample(X, Z)
            if (a.max(2) == 0).mean() > .2:
                continue
            lum = ndimage.gaussian_filter(a.mean(2), 1)
            green = ndimage.gaussian_filter(a[..., 1] - np.maximum(a[..., 0], a[..., 2]), 1)
            ground = np.kron(ndimage.median_filter(lum[::4, ::4], 21), np.ones((4, 4)))[:n, :n]
            dark = lum < ground * .7
            ob = ndimage.binary_opening((lum < ground * .8) | (green > 8), np.ones((3, 3)))
            lab, _ = ndimage.label(ob)
            for k, sl in enumerate(ndimage.find_objects(lab), 1):
                h, w = (sl[0].stop - sl[0].start) * m, (sl[1].stop - sl[1].start) * m
                if not (3 < h < 25 and 2.5 < w < 16) or min(sl[0].start, sl[1].start) < 14 or max(sl[0].stop, sl[1].stop) > n - 14:
                    continue
                q = (slice(sl[0].start - 8, sl[0].stop + 8), slice(sl[1].start - 8, sl[1].stop + 8))
                obj = lab[q] == k
                ring = ndimage.binary_dilation(obj, iterations=7) & ~ndimage.binary_dilation(obj, iterations=2)
                if obj.sum() * m * m < 7 or ob[q][ring].mean() > .06 or lum[q][ring].mean() < 70:
                    continue
                x, z, g = X[q][obj], Z[q][obj], green[q][obj] > 6
                s = ~g & dark[q][obj]
                if g.sum() < 12 or s.sum() < 6 or relief.fine_at(roof, np.array([x.mean()]), np.array([z.mean()]))[0] > 0:
                    continue
                v = np.array([x[s].mean() - x[g].mean(), z[s].mean() - z[g].mean()])
                if np.hypot(*v) < 1 or v @ d / np.hypot(*v) < .85:        # the dark part must lie where the shadow falls
                    continue
                along, across = x * d[0] + z * d[1], x * p[0] + z * p[1]
                L = np.percentile(along, 99) - np.percentile(along, 1) + m
                w = np.percentile(across, 98) - np.percentile(across, 2) + m
                if L < w * 1.05 or w > 13:
                    continue
                # an egg-shaped crown in the upper 0.7 of the height throws the shadow
                tall = min(np.arange(1, 25, .1), key=lambda h: abs(w / 2 + .65 * h / SUN + math.sqrt(w * w / 4 + (.35 * h / SUN) ** 2) - L))
                out.append((x[g].mean(), z[g].mean(), w, tall))
    return np.array(out)


def laser(surface, classes):
    """For every class of heights of a surface: the height under which nine tenths of the photons of the crowns lie."""
    got, bare = {k: [] for k in classes}, []
    for f in sorted(relief.LASER.glob('atl03_*.npz')):
        d = np.load(f)
        for beam in np.unique(d['beam']):
            m = d['beam'] == beam
            if m.sum() < 200:
                continue
            x, z = (np.asarray(v) for v in xz(d['lat'][m], d['lon'][m]))
            h, conf = d['h'][m].astype(float), d['conf'][m]
            ok = (x > X0 + 40) & (x < X1 - 40) & (z > Z0 + 40) & (z < Z1 - 40)
            x, z, h, conf = x[ok], z[ok], h[ok], conf[ok]
            if len(h) < 200:
                continue
            c = np.polyfit(z, x, 1)
            v = np.array([c[0], 1.0]) / math.hypot(c[0], 1.0)
            s = (x - x.mean()) * v[0] + (z - z.mean()) * v[1]
            o = np.argsort(s)
            x, z, h, s, conf = x[o], z[o], h[o], s[o], conf[o]
            g = relief.ground_of_photons(s[conf >= 2], h[conf >= 2])
            if len(g) < 5:
                continue
            med = np.array([np.median(g[max(i - 3, 0):i + 4, 1]) for i in range(len(g))])
            g = g[np.abs(g[:, 1] - med) < 2.0]
            up = h - np.interp(s, g[:, 0], g[:, 1])
            top = np.zeros(len(x))                                             # the spot of the laser is 11 m wide
            for a in (-5, -2.5, 0, 2.5, 5):
                top = np.maximum(top, surface(x - a * v[1], z + a * v[0]))
            bare.append(np.stack([up[top < .5], np.zeros((top < .5).sum())]))
            for k in classes:
                got[k].append(up[(top >= k[0]) & (top < k[1])])
    bins = np.arange(2, 30.1, .5)
    b = np.concatenate([q[0] for q in bare])
    noise = np.histogram(b, bins)[0] / len(b)
    out = {}
    for k, v in got.items():
        v = np.concatenate(v)
        if len(v) < 200:
            continue
        c = np.maximum.accumulate(np.cumsum(np.histogram(v, bins)[0] - noise * len(v)))   # less the noise of bare places
        out[k] = (len(v), float(np.interp(.9 * c[-1], c, bins[1:])))
    return out


class Trees:
    """The crowns of a scene."""
    def __init__(self, scene):
        import trees as T
        self.g, self.rows = {}, []
        for x, z, s, kind, tall in json.loads(Path(scene).read_text(encoding='utf-8'))['trees']:
            r = s * T.CROWN[int(kind)] * 0.855
            self.rows.append((x, z, r, tall))
            for i in range(int((x - r) // 10), int((x + r) // 10) + 1):
                for j in range(int((z - r) // 10), int((z + r) // 10) + 1):
                    self.g.setdefault((i, j), []).append((x, z, r, tall))

    def at(self, xs, zs):
        out = np.zeros(len(xs))
        for n, (x, z) in enumerate(zip(xs, zs)):
            for a, b, r, t in self.g.get((int(x // 10), int(z // 10)), ()):
                q = ((x - a) ** 2 + (z - b) ** 2) / r ** 2
                if q < 1:
                    out[n] = max(out[n], t * (0.55 + 0.45 * math.sqrt(1 - q)))
        return out


if __name__ == '__main__':
    cache = ROOT / 'data/audit/tree_shadows.json'
    if cache.exists():
        S = np.array(json.loads(cache.read_text()))
    else:
        S = shadows()
        cache.write_text(json.dumps(S.round(1).tolist()))
    print('trees measured by their shadow', len(S), 'height / width', np.percentile(S[:, 3] / S[:, 2], [25, 50, 75]).round(2))
    classes = [(2, 4), (4, 6), (6, 8), (8, 10), (10, 13), (13, 25)]
    c = Canopy('v2')
    near = np.max([c.at(S[:, 0] + i, S[:, 1] + j) for i in (-2, 0, 2) for j in (-2, 0, 2)], 0)
    for k in classes:
        m = (near >= k[0]) & (near < k[1])
        if m.sum() > 2:
            print('  canopy map', k, 'by shadow', np.median(S[m, 3]).round(1), f'({m.sum()})')
    print('laser, canopy map:', {k: (n, round(h, 1)) for k, (n, h) in laser(c.at, classes).items()})
    for p in sys.argv[1:]:
        T = Trees(p)
        a = np.array(T.rows)
        e = []
        for x, z, w, h in S:
            q = np.hypot(a[:, 0] - x, a[:, 1] - z)
            i = np.argmin(q)
            if q[i] < max(w / 2, 2):
                e.append((a[i, 2] * 2 / w, a[i, 3] / h, a[i, 3] - h))
        e = np.array(e)
        print(Path(p).name, 'found', len(e), 'of', len(S), '| width drawn / real', np.percentile(e[:, 0], [25, 50, 75]).round(2),
              '| height drawn / real', np.percentile(e[:, 1], [25, 50, 75]).round(2), 'error median', np.median(np.abs(e[:, 2])).round(1), 'm, over by half and more', f'{(e[:, 1] > 1.5).mean():.0%}')
        print('   laser, trees of the scene:', {k: (n, round(h, 1)) for k, (n, h) in laser(T.at, classes).items()})
