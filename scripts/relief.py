"""Ground surface of the map.

  build.py:   terrain = relief.Terrain(ways)            ground, squares and plots of large buildings, still water
              terrain.shape(roads, road_geo, streams, dam_line)    river bed, graded streets, dam
              terrain.height(x, z), terrain.H (metres above terrain.base)
  python -I -X utf8 scripts/relief.py tune      how the numbers of the ground were chosen
  python -I -X utf8 scripts/relief.py stages    what each step does to the error

Sources (fetch_dtm.py, then fetch_dtm.py checks): Copernicus GLO-30 and GEDTM30 as two observations of the ground,
ICESat-2 laser heights where a pass crossed, the satellite reference for the width of the river channel.
All heights are above the EGM2008 geoid. Every fourth laser pass is kept out of all of this: measure_relief.py
tests the result on those.
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import shapely
from shapely.geometry import Polygon, box

from common import *
import buildings as B
import centre

nx, nz = (X1 - X0) // STEP + 1, (Z1 - Z0) // STEP + 1
GX, GZ = np.meshgrid(X0 + np.arange(nx) * STEP, Z0 + np.arange(nz) * STEP)


class Model:
    """A window of an elevation model (see fetch_dtm.py), sampled bilinearly at local coordinates."""

    def __init__(self, name):
        path = ROOT / f'data/dem/{name}_window.npz'
        if not path.exists():
            raise SystemExit(f'{path} is missing: run scripts/fetch_dtm.py and scripts/fetch_dtm.py checks')
        d = np.load(path)
        self.h = d['h'].astype(np.float64)
        self.lon, self.lat, self.px, self.py = (float(d[k]) for k in ('lon', 'lat', 'px', 'py'))

    def at(self, x, z):
        col = ((LON0 + np.asarray(x, float) / MX) - self.lon) / self.px - 0.5
        row = (self.lat - (LAT0 - np.asarray(z, float) / MZ)) / self.py - 0.5
        c0, r0 = np.floor(col).astype(int), np.floor(row).astype(int)
        fc, fr, h = col - c0, row - r0, self.h
        return (h[r0, c0] * (1 - fc) * (1 - fr) + h[r0, c0 + 1] * fc * (1 - fr)
                + h[r0 + 1, c0] * (1 - fc) * fr + h[r0 + 1, c0 + 1] * fc * fr)


# ---------------------------------------------------------------- what stands on the ground
FINE = 3  # metres: raster of buildings and tree crowns


def cover_raster(ways):
    """Share of each 3 m cell under a roof (1) or a tree crown (2), as two rasters; cached."""
    path = ROOT / 'data/dem/cover.npz'
    key = ' '.join(str((ROOT / 'data' / n).stat().st_size) for n in ('trees_found.json', 'buildings_fit.json', 'buildings_manual.json') if (ROOT / 'data' / n).exists())
    if path.exists():
        d = np.load(path)
        if 'key' in d.files and str(d['key']) == key:
            return d['roof'], d['crown']
    import big_buildings
    w, h = (X1 - X0) // FINE, (Z1 - Z0) // FINE
    roof, crown = np.zeros((h, w), bool), np.zeros((h, w), bool)
    polys = [B.poly(p) for p in B.load_parts()]
    polys += [Polygon(big_buildings.corners(b, part)).buffer(0) for b in big_buildings.BUILDINGS for part in b['parts']]
    for g in polys:
        x0, z0, x1, z1 = g.bounds
        i0, i1 = max(int((x0 - X0) / FINE), 0), min(int((x1 - X0) / FINE) + 1, w)
        j0, j1 = max(int((z0 - Z0) / FINE), 0), min(int((z1 - Z0) / FINE) + 1, h)
        if i0 >= i1 or j0 >= j1:
            continue
        xs, zs = np.meshgrid(X0 + (np.arange(i0, i1) + 0.5) * FINE, Z0 + (np.arange(j0, j1) + 0.5) * FINE)
        roof[j0:j1, i0:i1] |= shapely.contains_xy(g.buffer(1), xs, zs)
    for x, z, rad, _ in json.loads((ROOT / 'data/trees_found.json').read_text()):
        i0, i1 = max(int((x - rad - X0) / FINE), 0), min(int((x + rad - X0) / FINE) + 1, w)
        j0, j1 = max(int((z - rad - Z0) / FINE), 0), min(int((z + rad - Z0) / FINE) + 1, h)
        if i0 >= i1 or j0 >= j1:
            continue
        xs, zs = np.meshgrid(X0 + (np.arange(i0, i1) + 0.5) * FINE, Z0 + (np.arange(j0, j1) + 0.5) * FINE)
        crown[j0:j1, i0:i1] |= (xs - x) ** 2 + (zs - z) ** 2 <= rad ** 2
    np.savez_compressed(path, roof=roof, crown=crown, key=key)
    return roof, crown


def cover_share(ways, radius):
    """Share of roofs and of crowns within `radius` metres, on the 3 m raster (Gaussian weighting)."""
    from scipy.ndimage import gaussian_filter
    roof, crown = cover_raster(ways)
    return (gaussian_filter(roof.astype(np.float32), radius / FINE), gaussian_filter(crown.astype(np.float32), radius / FINE))


def fine_at(a, x, z):
    i = np.clip(((np.asarray(x, float) - X0) / FINE).astype(int), 0, a.shape[1] - 1)
    j = np.clip(((np.asarray(z, float) - Z0) / FINE).astype(int), 0, a.shape[0] - 1)
    return a[j, i]


# ---------------------------------------------------------------- laser heights from space
LASER = ROOT / 'data/dem/icesat2'
SPACING = 20  # metres along the track between ground points


def held_out(date, track):
    """Passes kept away from everything that shapes the ground: every fourth one, they are the final test."""
    passes = json.loads((LASER / 'passes.json').read_text())
    return passes.index([date, track]) % 4 == 2


def ground_of_photons(s, h):
    """Ground height in each SPACING stretch of one laser profile: the lowest dense layer of photons.
    Roofs and crowns lie above it, the few noise photons below are too sparse to form a layer."""
    out = []
    k = np.floor(s / SPACING).astype(int)
    for b in np.unique(k):
        m = k == b
        if m.sum() < 12:
            continue
        v = np.sort(h[m])
        # densest 0.5 m layer and the lowest layer that holds at least a third as many photons
        cnt = np.searchsorted(v, v + 0.5) - np.arange(len(v))
        if cnt.max() < 8:
            continue
        low = int(np.argmax(cnt >= max(8, cnt.max() / 3)))
        layer = v[low:low + cnt[low]]
        sm = s[m]
        if sm.max() - sm.min() < SPACING * 0.5:
            continue
        out.append((float(sm.mean()), float(np.median(layer)), int(cnt[low]), float(v[-1] - v[low])))
    return np.array(out).reshape(-1, 4)


def on_water(ways, x, z):
    """Points on still water tell its level, not the ground: 1 = on water, 2 = well inside the reservoir."""
    lakes = sorted((Polygon(p).buffer(0) for _, t, p in ways if t.get('natural') == 'water' and len(p) > 3), key=lambda q: -q.area)
    out = np.zeros(len(x), np.uint8)
    for k, q in enumerate(lakes):
        out[shapely.contains_xy(q.buffer(25), x, z)] = 1
        if k == 0:
            out[shapely.contains_xy(q.buffer(-8), x, z)] = 2
    return out


def laser_ground(ways=None):
    """ICESat-2 ground points of all passes (see fetch_dtm.py): dict of arrays x, z, h (above the WGS84 ellipsoid),
    s (metres along the profile), track (profile number), role ('fit' or 'test'), cover (roofs and crowns around),
    water (1 on still water, 2 well inside the reservoir: such points give its level, not the ground)."""
    files = sorted(LASER.glob('atl03_*.npz'))
    cache = ROOT / 'data/dem/icesat2_ground.npz'
    key = 'v4 ' + ' '.join(f'{f.name}:{f.stat().st_size}' for f in files)
    if cache.exists():
        d = np.load(cache, allow_pickle=False)
        if str(d['key']) == key:
            out = {k: d[k] for k in d.files if k != 'key'}
            out['passes'] = [str(v) for v in out['passes']]
            return out
    rows, passes, track = [], [], 0
    for f in files:
        _, date, rgt = f.stem.split('_')
        d = np.load(f)
        role = 'test' if held_out(date, int(rgt)) else 'fit'
        used = 0
        for beam in np.unique(d['beam']):
            m = (d['beam'] == beam) & (d['conf'] >= 2)
            if m.sum() < 200:
                continue
            x, z = xz(d['lat'][m], d['lon'][m])
            x, z, h = np.asarray(x), np.asarray(z), d['h'][m].astype(np.float64)
            inside = (x > X0 + 40) & (x < X1 - 40) & (z > Z0 + 40) & (z < Z1 - 40)
            x, z, h = x[inside], z[inside], h[inside]
            if len(h) < 200:
                continue
            # the profile is a nearly straight line: distance along it
            c = np.polyfit(z, x, 1)
            dirv = np.array([c[0], 1.0]) / math.hypot(c[0], 1.0)
            s = (x - x.mean()) * dirv[0] + (z - z.mean()) * dirv[1]
            g = ground_of_photons(s, h)
            if len(g) < 5:
                continue
            # a stretch that stands out of its neighbours by more than the ground can: a roof, a thick crown, noise
            med = np.array([np.median(g[max(i - 3, 0):i + 4, 1]) for i in range(len(g))])
            g = g[np.abs(g[:, 1] - med) < 1.5 + 0.02 * SPACING * 3]
            gx = x.mean() + g[:, 0] * dirv[0]
            gz = z.mean() + g[:, 0] * dirv[1]
            # across-track position from the photons of the stretch
            gx = np.interp(g[:, 0], *zip(*sorted(zip(s[::20], x[::20]))))
            gz = np.interp(g[:, 0], *zip(*sorted(zip(s[::20], z[::20]))))
            rows += [(gx[i], gz[i], g[i, 1], g[i, 0], track, role == 'test', g[i, 2], g[i, 3]) for i in range(len(g))]
            track += 1
            used += 1
        passes.append(f'{date} track {rgt}: {used} profiles, {role}')
    a = np.array(rows, np.float64).reshape(-1, 8)
    out = dict(x=a[:, 0], z=a[:, 1], h=a[:, 2], s=a[:, 3], track=a[:, 4].astype(int),
               role=np.where(a[:, 5] > 0, 'test', 'fit'), n=a[:, 6].astype(int), spread=a[:, 7])
    roof, crown = cover_share(ways if ways is not None else load_osm()[1], 12)
    out['cover'] = fine_at(roof, out['x'], out['z']) + fine_at(crown, out['x'], out['z'])
    out['water'] = on_water(ways if ways is not None else load_osm()[1], out['x'], out['z'])
    np.savez_compressed(cache, key=key, passes=np.array(passes), **out)
    out['passes'] = passes
    return out


def river_marks(line):
    """Where a laser profile crosses the river its photons show the banks and the water between them.
    line: points of the river. Returns rows (distance along the line, water height, bank height, held out for the
    test, date as yyyymmdd), heights above EGM2008."""
    from shapely.geometry import LineString, Point
    river = LineString(line)
    out = []
    for f in sorted(LASER.glob('atl03_*.npz')):
        _, date, rgt = f.stem.split('_')
        q = np.load(f)
        for beam in np.unique(q['beam']):
            m = (q['beam'] == beam) & (q['conf'] >= 2)
            if m.sum() < 200:
                continue
            x, z = (np.asarray(v) for v in xz(q['lat'][m], q['lon'][m]))
            h = q['h'][m].astype(np.float64)
            near = shapely.distance(shapely.points(x[::10], z[::10]), river)
            if near.min() > 3:
                continue
            k = int(np.argmin(near)) * 10
            cx, cz = x[k], z[k]
            s = np.hypot(x - cx, z - cz) * np.sign(z - cz)
            w = np.abs(s) < 45
            if w.sum() < 80:
                continue
            at = river.project(Point(cx, cz))
            a, b = river.interpolate(max(at - 10, 0)), river.interpolate(min(at + 10, river.length))
            tr = np.array([b.x - a.x, b.y - a.y])
            tv = np.array([np.polyfit(z[w], x[w], 1)[0], 1.0])
            sin = abs(tr[0] * tv[1] - tr[1] * tv[0]) / (np.hypot(*tr) * np.hypot(*tv))
            if sin < 0.25:  # the profile runs along the river: banks and water cannot be told apart
                continue
            centres = np.arange(-42, 43, 4.0)
            prof = np.full(len(centres), np.nan)
            for i, c in enumerate(centres):
                v = np.sort(h[w][np.abs(s[w] - c) < 2])
                if len(v) < 5:
                    continue
                cnt = np.searchsorted(v, v + 0.4) - np.arange(len(v))
                low = int(np.argmax(cnt >= max(3, cnt.max() / 3)))
                prof[i] = np.median(v[low:low + cnt[low]])
            inner = np.abs(centres) * sin < 9
            if np.isfinite(prof[inner]).sum() < 2 or np.isfinite(prof[~inner]).sum() < 4:
                continue
            water = np.nanmin(prof[inner])
            bank = np.nanmedian(prof[~inner])
            if bank - water < 0.7 or bank - water > 3.5:
                continue
            water = float(np.median(prof[inner][prof[inner] < water + 0.25]))
            geoid = float(Model('egm2008').at(cx, cz))
            out.append((at, water - geoid, bank - geoid, held_out(date, int(rgt)), int(date.replace('-', ''))))
    return np.array(out, np.float64).reshape(-1, 5)


def atl08_segments():
    """Terrain heights of the NASA product ATL08 (100 m stretches), same layout as laser_ground()."""
    rows, track = [], 0
    for f in sorted(LASER.glob('atl08_*.json')):
        _, date, rgt = f.stem.split('_')
        for beam in json.loads(f.read_text())['series']:
            a = np.array(beam['lat_lon_elev_canopy'], np.float64).reshape(-1, 4)
            a = a[a[:, 2] < 1e30]
            x, z = (np.asarray(v) for v in xz(a[:, 0], a[:, 1]))
            m = (x > X0 + 60) & (x < X1 - 60) & (z > Z0 + 60) & (z < Z1 - 60)
            rows += [(x[i], z[i], a[i, 2], -z[i], track, held_out(date, int(rgt))) for i in np.where(m)[0]]
            track += 1
    a = np.array(rows, np.float64).reshape(-1, 6)
    ways = load_osm()[1]
    roof, crown = cover_share(ways, 30)
    return dict(x=a[:, 0], z=a[:, 1], h=a[:, 2], s=a[:, 3], track=a[:, 4].astype(int), role=np.where(a[:, 5] > 0, 'test', 'fit'),
                water=on_water(ways, a[:, 0], a[:, 1]),
                cover=fine_at(roof, a[:, 0], a[:, 1]) + fine_at(crown, a[:, 0], a[:, 1]))


def wet_mask(scene, x, z):
    """Points in the river channel or on still water of a built scene."""
    from shapely.geometry import LineString
    from shapely.ops import unary_union
    wet = [Polygon(w['ring']).buffer(8) for w in scene['water']]
    wet += [LineString(st['p']).buffer(scene['channel']['top'] + 4) for st in scene['streams'] if len(st['p']) > 1]
    if len(scene.get('dam') or []) > 1:
        wet.append(LineString(scene['dam']).buffer(22))
    return shapely.contains_xy(unary_union(wet), np.asarray(x), np.asarray(z))


# ---------------------------------------------------------------- the ground itself
# Numbers chosen on the laser passes marked `fit` (python scripts/relief.py tune); the `test` passes took no part.
GROUND = dict(
    radius=20,          # metres: roofs and crowns this near a model pixel lift it
    lam=8.0,            # stiffness of the surface between the observations
    laser_sigma=0.25,   # metres: weight of a laser ground point
    models=dict(        # per model: metres of lift under full roof cover, under full crown cover, noise in the open,
                        # extra noise under full cover
        cop30=(2.5, 3.5, 0.30, 4.0),
        gedtm30=(2.4, 2.2, 0.45, 4.0),
    ),
)


def cubic(model, x, z):
    """Model heights at local coordinates, bicubic: no facets between the 30 m pixels."""
    from scipy.ndimage import map_coordinates
    col = ((LON0 + np.asarray(x, float) / MX) - model.lon) / model.px - 0.5
    row = (model.lat - (LAT0 - np.asarray(z, float) / MZ)) / model.py - 0.5
    return map_coordinates(model.h, [row, col], order=3, mode='nearest')


def stiffness():
    """Thin-plate energy of the height grid as a sparse matrix (free edges)."""
    from scipy import sparse
    N = nx * nz
    idx = np.arange(N).reshape(nz, nx)

    def diff(cells, signs):
        n = cells[0].size
        r = np.tile(np.arange(n), len(cells))
        v = np.concatenate([np.full(n, float(k)) for k in signs])
        return sparse.csr_matrix((v, (r, np.concatenate([c.ravel() for c in cells]))), shape=(n, N))

    dx = diff([idx[:, :-2], idx[:, 1:-1], idx[:, 2:]], (1, -2, 1))
    dz = diff([idx[:-2], idx[1:-1], idx[2:]], (1, -2, 1))
    dxz = diff([idx[:-1, :-1], idx[:-1, 1:], idx[1:, :-1], idx[1:, 1:]], (1, -1, -1, 1))
    return (dx.T @ dx + dz.T @ dz + 2 * dxz.T @ dxz).tocsr()


def bilinear_matrix(x, z):
    """Sparse matrix taking the height grid to points."""
    from scipy import sparse
    fx = np.clip((np.asarray(x, float) - X0) / STEP, 0, nx - 1.001)
    fz = np.clip((np.asarray(z, float) - Z0) / STEP, 0, nz - 1.001)
    i, j = fx.astype(int), fz.astype(int)
    u, v = fx - i, fz - j
    r = np.tile(np.arange(len(u)), 4)
    c = np.concatenate([j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1])
    w = np.concatenate([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v])
    return sparse.csr_matrix((w, (r, c)), shape=(len(u), nx * nz))


_cache = {}


def ground(ways, par=GROUND, laser='fit', skip_tracks=()):
    """Bare ground on the height grid, metres above the EGM2008 geoid.

    Every model is an observation of the ground: exact in open fields, lifted and noisy where roofs and crowns
    fill its pixels. The lift expected from the cover is taken off, the observation is trusted the less the more
    cover there is, and laser ground points are added where a pass crossed. A stiff surface is laid through all of
    it, so under a large building or an orchard the ground comes from the open ground around and from the laser,
    not from the roofs."""
    from scipy import sparse
    from scipy.sparse.linalg import cg
    if 'L' not in _cache:
        _cache['L'] = stiffness()
    key = ('cover', par['radius'])
    if key not in _cache:
        roof, crown = cover_share(ways, par['radius'])
        _cache[key] = fine_at(roof, GX, GZ).astype(np.float64), fine_at(crown, GX, GZ).astype(np.float64)
    roof, crown = _cache[key]
    W, D, first = np.zeros(nx * nz), np.zeros(nx * nz), None
    for name, (lift_roof, lift_crown, s0, s1) in par['models'].items():
        if name not in _cache:
            _cache[name] = cubic(Model(name), GX, GZ)
        d = _cache[name] - lift_roof * roof - lift_crown * crown
        w = 1 / (s0 ** 2 + (s1 * (roof + crown)) ** 2)
        W += w.ravel()
        D += (w * d).ravel()
        first = d if first is None else first
    A = sparse.diags(W) + par['lam'] * _cache['L']
    rhs = D
    if laser:
        g = laser_ground(ways)
        m = (g['role'] == 'fit') & (g['water'] == 0) & ~np.isin(g['track'], skip_tracks)
        if m.any():
            P = bilinear_matrix(g['x'][m], g['z'][m])
            truth = g['h'][m] - Model('egm2008').at(g['x'][m], g['z'][m])
            A = A + P.T @ P / par['laser_sigma'] ** 2
            rhs = rhs + P.T @ truth / par['laser_sigma'] ** 2
    h, info = cg(A.tocsr(), rhs, x0=first.ravel(), rtol=1e-9, maxiter=4000, M=sparse.diags(1 / A.diagonal()))
    return h.reshape(nz, nx)


def sample(H, x, z):
    """Bilinear height of a grid at points."""
    fx = np.clip((np.asarray(x, float) - X0) / STEP, 0, nx - 1.001)
    fz = np.clip((np.asarray(z, float) - Z0) / STEP, 0, nz - 1.001)
    i, j = fx.astype(int), fz.astype(int)
    u, v = fx - i, fz - j
    return H[j, i] * (1 - u) * (1 - v) + H[j, i + 1] * u * (1 - v) + H[j + 1, i] * (1 - u) * v + H[j + 1, i + 1] * u * v


def tune():
    """Choose the numbers of GROUND on the `fit` passes only: each profile in turn is left out and predicted."""
    ways = load_osm()[1]
    g = laser_ground(ways)
    fit = (g['role'] == 'fit') & (g['water'] == 0)
    truth = g['h'] - Model('egm2008').at(g['x'], g['z'])
    # lift and noise of each model against cover, at the fit points
    for radius in (10, 15, 20, 30):
        roof, crown = cover_share(ways, radius)
        r, c = fine_at(roof, g['x'], g['z'])[fit], fine_at(crown, g['x'], g['z'])[fit]
        for name in ('cop30', 'gedtm30'):
            e = cubic(Model(name), g['x'][fit], g['z'][fit]) - truth[fit]
            A = np.c_[np.ones(len(e)), r, c]
            k = np.linalg.lstsq(A, e, rcond=None)[0]
            res = e - A @ k
            cov = r + c
            bands = [(0, 0.02), (0.02, 0.1), (0.1, 0.25), (0.25, 0.5), (0.5, 2)]
            print(f'radius {radius} {name}: offset {k[0]:.2f} roof {k[1]:.2f} crown {k[2]:.2f} rmse {np.sqrt((res ** 2).mean()):.3f}; rmse by cover',
                  [f'{a}-{b}: {np.sqrt((res[(cov >= a) & (cov < b)] ** 2).mean()):.2f} ({((cov >= a) & (cov < b)).sum()})' for a, b in bands])
    tracks = np.unique(g['track'][fit])
    folds = [tracks[k::5] for k in range(5)]

    def cv(par):
        e, cov = [], []
        for f in folds:
            H = ground(ways, par, skip_tracks=f)
            m = fit & np.isin(g['track'], f)
            e.append(sample(H, g['x'][m], g['z'][m]) - truth[m])
            cov.append(g['cover'][m])
        e, cov = np.concatenate(e), np.concatenate(cov)
        return np.sqrt((e ** 2).mean()), np.sqrt((e[cov < 0.1] ** 2).mean()), np.sqrt((e[cov >= 0.1] ** 2).mean()), e.mean()

    import copy
    for change in ({}, dict(lam=0.5), dict(lam=8.0), dict(lam=30.0), dict(lam=100.0), dict(laser=None), dict(only='cop30'), dict(only='gedtm30'),
                   dict(s1=2.0), dict(s1=8.0), dict(s1=20.0), dict(s0=(0.2, 0.6)), dict(s0=(0.45, 0.3)), dict(lift=0.0), dict(lift=1.5)):
        par = copy.deepcopy(GROUND)
        for k, v in change.items():
            if k in ('lam', 'laser_sigma'):
                par[k] = v
            elif k == 'only':
                par['models'] = {v: par['models'][v]}
            elif k == 's1':
                par['models'] = {n: (a, b, c, v) for n, (a, b, c, d) in par['models'].items()}
            elif k == 'lift':
                par['models'] = {n: (a * v, b * v, c, d) for n, (a, b, c, d) in par['models'].items()}
            elif k == 's0':
                par['models'] = {n: (a, b, v[i], d) for i, (n, (a, b, c, d)) in enumerate(par['models'].items())}
        if change.get('laser', 1) is None:
            H = ground(ways, par, laser=None)
            e = sample(H, g['x'][fit], g['z'][fit]) - truth[fit]
            cov = g['cover'][fit]
            r = np.sqrt((e ** 2).mean()), np.sqrt((e[cov < 0.1] ** 2).mean()), np.sqrt((e[cov >= 0.1] ** 2).mean()), e.mean()
        else:
            r = cv(par)
        print(f'{str(change):32s} left-out profiles: rmse {r[0]:.3f} open {r[1]:.3f} built or wooded {r[2]:.3f} bias {r[3]:+.3f}')


def line_points(p, step):
    """Points every `step` metres along a line: x, z, distance."""
    p = np.asarray(p, float)[:, :2]
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    n = max(2, int(round(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1]), t


def smoothstep(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def falling(v):
    """Closest sequence that never rises (least squares, pool adjacent violators)."""
    vals, cnt = [], []
    for x in v:
        vals.append(float(x))
        cnt.append(1)
        while len(vals) > 1 and vals[-2] < vals[-1]:
            n = cnt[-2] + cnt[-1]
            vals[-2:] = [(vals[-2] * cnt[-2] + vals[-1] * cnt[-1]) / n]
            cnt[-2:] = [n]
    return np.repeat(vals, cnt)


def channel_widths(p):
    """Width of the channel at each point of a stream line and how far its middle lies to the left of the line,
    measured on the satellite reference: the band of brown reeds and dark water against the green meadow.
    None where the picture is missing."""
    folder = ROOT / 'data/imagery/wayback2023'
    cache = ROOT / 'data/dem/river_widths.json'
    key = f'v4 {len(p)} {p[0]} {p[-1]}'
    known = json.loads(cache.read_text()) if cache.exists() else {}
    if key in known:
        return np.array(known[key])
    if not folder.exists():
        return None
    from scipy.ndimage import gaussian_filter1d, median_filter
    from z18 import Imagery
    im = Imagery('data/imagery/wayback2023')
    q = np.asarray(p, float)
    t = np.gradient(q, axis=0)
    t /= np.maximum(np.hypot(*t.T)[:, None], 1e-6)
    nrm = np.stack([-t[:, 1], t[:, 0]], 1)
    off = np.arange(-18, 18.01, 0.5)
    c = im.sample(q[:, None, 0] + nrm[:, None, 0] * off, q[:, None, 1] + nrm[:, None, 1] * off).astype(np.float64)
    # brown or dark, not green
    score = (c[..., 0] - c[..., 1]) + 0.35 * (110 - c.mean(-1))
    score = gaussian_filter1d(score, 2, axis=0)
    w, c0 = np.full(len(q), np.nan), np.full(len(q), np.nan)
    mid = len(off) // 2
    for i in range(len(q)):
        v = score[i]
        k = mid - 12 + int(np.argmax(v[mid - 12:mid + 13]))
        outside = np.median(np.r_[v[:12], v[-12:]])
        if v[k] - outside < 12:
            continue
        half = (v[k] + outside) / 2
        a = k
        while a > 0 and v[a - 1] > half:
            a -= 1
        b = k
        while b < len(v) - 1 and v[b + 1] > half:
            b += 1
        w[i], c0[i] = (b - a + 1) * 0.5, (off[a] + off[b]) / 2
    ok = np.isfinite(w) & (w > 3) & (w < 20)
    if ok.sum() < 10:
        return None
    seen = c.reshape(len(q), -1).max(1) > 0  # the picture covers this point
    w = np.interp(np.arange(len(w)), np.where(ok)[0], w[ok])
    c0 = np.interp(np.arange(len(w)), np.where(ok)[0], c0[ok])
    w[~seen], c0[~seen] = np.median(w[ok & seen]), 0.0
    w = np.clip(gaussian_filter1d(median_filter(w, 15, mode='nearest'), 4), 5, 15)
    c0 = gaussian_filter1d(median_filter(c0, 21, mode='nearest'), 6)
    lost = np.abs(c0) > 5  # so far off the line it is something else that is brown
    w[lost], c0[lost] = np.median(w[~lost]), 0.0
    known[key] = [[round(float(v), 1) for v in w], [round(float(v), 1) for v in c0]]
    cache.write_text(json.dumps(known))
    return np.array(known[key])


# what the data do not tell, set to what is usual for such a place
BANK = 1.4        # metres from the valley floor down to the water of the river: median of the laser crossings
WATER = 0.4       # depth of the water in the river
FREEBOARD = 1.4   # dam crest above the water of the reservoir
CHUTE = 55.0      # length of the concrete spillway, metres (satellite reference)
CHUTE_WIDTH = 11.0
# ponds below the dam that OpenStreetMap lacks, traced on the satellite reference (local metres)
PONDS = [
    [(578, -2529), (598, -2539), (618, -2529), (633, -2534), (663, -2524), (668, -2494), (648, -2489), (618, -2494), (593, -2509)],
    [(758, -2539), (776, -2537), (778, -2519), (768, -2506), (756, -2514)],
]


def grade_roads(H, lines, decks=()):
    """Streets get an even profile along and lie level across, joined to the ground on both sides.
    lines: (points, width, is a field track); decks: (x, z, least height) of the road at river crossings."""
    from scipy.ndimage import gaussian_filter1d
    from scipy.spatial import cKDTree
    for turn in range(3):
        sx, sz, sy, core, reach = [], [], [], [], []
        for pts, w, track in lines:
            if len(pts) < 2:
                continue
            x, z, s = line_points(pts, 5)
            # the profile looks 40 m past both ends, so that a street meets the one it runs into without a break
            e = np.arange(1, 9) * 5.0
            d0 = np.array([x[0] - x[1], z[0] - z[1]]) / max(math.hypot(x[0] - x[1], z[0] - z[1]), 1e-6)
            d1 = np.array([x[-1] - x[-2], z[-1] - z[-2]]) / max(math.hypot(x[-1] - x[-2], z[-1] - z[-2]), 1e-6)
            ex = np.concatenate([x[0] + d0[0] * e[::-1], x, x[-1] + d1[0] * e])
            ez = np.concatenate([z[0] + d0[1] * e[::-1], z, z[-1] + d1[1] * e])
            y = gaussian_filter1d(sample(H, ex, ez), (ROAD['smooth_track'] if track else ROAD['smooth']) / 5, mode='nearest')[8:-8]
            for cx, cz, need in decks:  # embankment at a crossing
                d = np.hypot(x - cx, z - cz)
                k = int(np.argmin(d))
                if d[k] < 8 and y[k] < need:
                    y += (need - y[k]) * smoothstep(1 - np.abs(s - s[k]) / 45)
            sx.append(x); sz.append(z); sy.append(y)
            core.append(np.full(len(x), w / 2 + (0.5 if track else ROAD['verge'])))
            reach.append(np.full(len(x), ROAD['reach_track'] if track else ROAD['reach']))
        sx, sz, sy, core, reach = (np.concatenate(v) for v in (sx, sz, sy, core, reach))
        dist, idx = cKDTree(np.c_[sx, sz]).query(np.c_[GX.ravel(), GZ.ravel()], k=8, distance_upper_bound=34)
        ok = np.isfinite(dist)
        idx = np.where(ok, idx, 0)
        k = np.where(ok, smoothstep(1 - (dist - core[idx]) / reach[idx]), 0)
        wsum = (k ** 2).sum(1)
        target = (k ** 2 * sy[idx]).sum(1) / np.maximum(wsum, 1e-9)
        kmax = k.max(1)
        flat = H.ravel()
        m = kmax > 0
        flat[m] = flat[m] * (1 - kmax[m]) + target[m] * kmax[m]


# street grading: metres of smoothing along a street and a track, level verge beside the carriageway, and the
# distance over which the street is joined to the slope
ROAD = dict(smooth=22, smooth_track=10, verge=2.0, reach=12.0, reach_track=7.0)


def pads(H):
    """Asphalt squares and the plots of large buildings are graded: each lies on a plane fitted to the ground
    around it, no steeper than 4 %, joined to the slope over 25 to 35 m."""
    import big_buildings
    from shapely.ops import unary_union
    nodes = shapely.points(GX, GZ)
    jobs = [(Polygon(ring).buffer(0), 12, 35) for ring in centre.PLAZAS]
    parts = unary_union([Polygon(big_buildings.corners(b, part)).buffer(5) for b in big_buildings.BUILDINGS for part in b['parts']])
    jobs += [(g, 30, 25) for g in getattr(parts, 'geoms', [parts]) if g.area > 500]
    for g, reach, blend in jobs:
        x0, z0, x1, z1 = g.bounds
        win = (slice(max(int((z0 - 60 - Z0) / STEP), 0), int((z1 + 60 - Z0) / STEP) + 2),
               slice(max(int((x0 - 60 - X0) / STEP), 0), int((x1 + 60 - X0) / STEP) + 2))
        near = shapely.distance(nodes[win], g)
        m = near < reach
        if m.sum() < 4:
            continue
        gx, gz, h = GX[win], GZ[win], H[win]
        A = np.stack([gx[m] - gx.mean(), gz[m] - gz.mean(), np.ones(m.sum())], 1)
        k = np.linalg.lstsq(A, h[m], rcond=None)[0]
        slope = math.hypot(k[0], k[1])
        if slope > 0.04:
            k[:2] *= 0.04 / slope
            k[2] = (h[m] - A[:, :2] @ k[:2]).mean()
        plane = (gx - gx.mean()) * k[0] + (gz - gz.mean()) * k[1] + k[2]
        w = smoothstep(1 - near / blend)
        H[win] = h * (1 - w) + plane * w


class Terrain:
    def __init__(self, ways):
        self.ways = ways
        H = ground(ways)
        self.base = float(np.floor(H.min())) - 4.0  # room below for the beds of the river and the reservoir
        self.H = H - self.base  # this array is edited in place from here on
        self.water_polys, self.water = [], []
        pads(self.H)
        self.still_water(ways)

    def height(self, x, z):
        H = self.H
        i = min(max((x - X0) / STEP, 0), nx - 1.001)
        j = min(max((z - Z0) / STEP, 0), nz - 1.001)
        a, b = int(i), int(j)
        u, v = i - a, j - b
        return float(H[b, a] * (1 - u) * (1 - v) + H[b, a + 1] * u * (1 - v)
                     + H[b + 1, a] * (1 - u) * v + H[b + 1, a + 1] * u * v)

    # ------------------------------------------------------------ reservoir and ponds
    def still_water(self, ways):
        H = self.H
        R = lambda v: round(float(v), 1)
        nodes = shapely.points(GX, GZ)
        found = [Polygon(pts).buffer(0) for wid, t, pts in ways if t.get('natural') == 'water' and len(pts) > 3]
        found = [g for g in found if g.intersects(box(X0, Z0, X1, Z1))] + [Polygon(r) for r in PONDS]
        lake = max(found, key=lambda g: g.area)
        for g in found:
            ring = np.array(g.exterior.coords)
            ok = (ring[:, 0] > X0) & (ring[:, 0] < X1) & (ring[:, 1] > Z0) & (ring[:, 1] < Z1)
            level = float(np.percentile(sample(H, ring[ok, 0], ring[ok, 1]), 25))
            if g is lake:
                # Copernicus drew its own, smaller water as a flat 47.0 m: along that part of the shore the model
                # has no ground. The level is the ground at the shore points that lie clear of that old water.
                x, z, _ = line_points(ring[ok], 10)
                wbm = Model('copwbm')
                wet = np.zeros(len(x), bool)
                for dx in (-35, 0, 35):
                    for dz in (-35, 0, 35):
                        col = (((LON0 + (x + dx) / MX) - wbm.lon) / wbm.px).astype(int)
                        row = ((wbm.lat - (LAT0 - (z + dz) / MZ)) / wbm.py).astype(int)
                        wet |= wbm.h[row, col] > 0
                if (~wet).sum() >= 20:
                    print(f'reservoir: level by the shore clear of the old water {np.median(sample(H, x[~wet], z[~wet])) + self.base:.2f} m '
                          f'({(~wet).sum()} points), by the whole shore {level + self.base:.2f} m')
                    level = float(np.median(sample(H, x[~wet], z[~wet])))
                # The laser saw the water itself on some passes, between about 46.8 and 48.1 m: the level changes with
                # the years. The one kept is that of the outline drawn, which the shore gives; the laser only serves
                # where the shore cannot tell.
                q = laser_ground(ways)
                m = (q['water'] == 2) & (q['role'] == 'fit')
                if m.sum() > 20:
                    seen = np.median((q['h'] - Model('egm2008').at(q['x'], q['z']))[m]) - self.base
                    print(f'reservoir: level by laser {seen + self.base:.2f} m ({m.sum()} points of other years)')
                    if (~wet).sum() < 20:
                        level = float(seen)
                self.lake, self.lake_level = g, level
            x0, z0, x1, z1 = g.bounds
            win = (slice(max(int((z0 - 60 - Z0) / STEP), 0), int((z1 + 60 - Z0) / STEP) + 2),
                   slice(max(int((x0 - 60 - X0) / STEP), 0), int((x1 + 60 - X0) / STEP) + 2))
            inside = shapely.contains(g, nodes[win])
            d = shapely.distance(nodes[win], g.exterior)
            h = H[win]
            # the bed deepens away from the shore; the shore itself stands a little above the water
            h[inside] = np.minimum(h[inside], level - 0.3 - np.minimum(0.06 * d[inside], 1.5))
            out = ~inside & (d < 40)
            if g.area > 3000:
                h[out] = np.maximum(h[out], level + np.minimum(0.15 + 0.02 * d[out], 0.6))
            self.water_polys.append(g)
            self.water.append(dict(level=R(level), ring=[[R(x), R(z)] for x, z in g.simplify(3 if g.area > 3000 else 0.5).exterior.coords]))

    # ------------------------------------------------------------ river, streets, dam: once the lines are known
    def shape(self, roads, road_geo, streams, dam_line):
        """Lay the river and the streets into the ground. Returns the channel description for the viewer and the
        road crossings [x, z, direction x, direction z, half width, main road]."""
        from shapely.geometry import LineString, Point
        from scipy.ndimage import gaussian_filter1d
        from scipy.spatial import cKDTree
        H = self.H
        R2 = lambda v: round(float(v), 2)

        # --- the river: its water falls steadily from the spillway to the edge of the map
        rivers = []
        for st in streams:
            p = np.array(st['p'], float)
            wc = channel_widths([[float(a), float(b)] for a, b in p]) if len(p) >= 4 else None
            if wc is not None:  # the line is moved onto the middle of the channel seen on the picture
                t = np.gradient(p, axis=0)
                t /= np.maximum(np.hypot(*t.T)[:, None], 1e-6)
                p = p + np.stack([-t[:, 1], t[:, 0]], 1) * wc[1][:, None]
                st['p'] = [[round(float(a), 1), round(float(b), 1)] for a, b in p]
            if len(p) < 4:
                st['y'], st['ws'], st['r'] = [R2(sample(H, *q) - BANK) for q in p], [6.0] * len(p), [1.8] * len(p)
                continue
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
            t = np.gradient(p, axis=0)
            t /= np.maximum(np.hypot(*t.T)[:, None], 1e-6)
            nrm = np.stack([-t[:, 1], t[:, 0]], 1)
            # valley floor beside the channel
            floor = np.median([sample(H, p[:, 0] + nrm[:, 0] * o, p[:, 1] + nrm[:, 1] * o) for o in (-30, -22, -15, 15, 22, 30)], axis=0)
            floor = gaussian_filter1d(floor, 30 / 7, mode='nearest')
            third = max(len(p) // 3, 1)
            down = floor[:third].mean() >= floor[-third:].mean()  # stored from the upper end to the lower one?
            if not down:
                p, s, floor = p[::-1], s[-1] - s[::-1], floor[::-1]
            y = falling(floor) - BANK
            # water heights the laser saw where its tracks cross the river (passes kept for the test are not used)
            marks = river_marks(p)
            marks = marks[marks[:, 3] == 0]
            if len(marks):
                at = np.unique(np.round(marks[:, 0], -1))
                fix = np.array([np.median((marks[:, 1] - self.base - np.interp(marks[:, 0], s, y))[np.round(marks[:, 0], -1) == v]) for v in at])
                print('river: water seen by laser at', len(marks), 'crossings; its difference to the profile from the valley floor, m:', fix.round(2))
                y = y + gaussian_filter1d(np.interp(s, at, fix), 60 / 7, mode='nearest')
                y = np.minimum(np.minimum.accumulate(y), floor - 0.5)
            w = np.full(len(p), 9.0) if wc is None else (wc[0] if down else wc[0][::-1]).copy()
            head = Point(p[0]).distance(self.lake) < 60
            run = np.full(len(p), 1.8)  # metres from the foot of a bank to its top
            if head:  # concrete spillway: from the water of the reservoir down to the canal
                k = s < CHUTE
                foot = float(np.interp(CHUTE, s, y))
                top = self.lake_level - 0.1
                y[k] = np.where(s[k] < 8, top, top + (foot - top) * smoothstep((s[k] - 8) / (CHUTE - 8)))
                w = np.where(s < CHUTE + 10, CHUTE_WIDTH, w)
                run[s < CHUTE + 2] = 0.3  # concrete walls
                y = np.minimum.accumulate(y)
            rivers.append((p, s, y, w, head))
            order = slice(None) if down else slice(None, None, -1)
            st['y'], st['ws'], st['r'] = [R2(v) for v in y[order]], [round(float(v), 1) for v in w[order]], [round(float(v), 1) for v in run[order]]
        river_lines = [LineString(st['p']) for st in streams]

        # --- crossings of roads and river
        crossings, decks = [], []
        centre_bridge = Point(*xz(46.09512, 29.71442))
        for r, (pts, w) in zip(roads, road_geo):
            for i in range(len(pts) - 1):
                seg = LineString(pts[i:i + 2])
                for g, (p, s, y, ws, head) in zip(river_lines, rivers):
                    q = seg.intersection(g)
                    if q.is_empty or q.geom_type != 'Point' or any(math.hypot(q.x - c[0], q.y - c[1]) < 25 for c in crossings):
                        continue
                    u, v = np.array(pts[max(i - 1, 0)]), np.array(pts[min(i + 2, len(pts) - 1)])
                    d = (v - u) / max(np.linalg.norm(v - u), 1e-6)
                    crossings.append([round(q.x, 1), round(q.y, 1), round(float(d[0]), 4), round(float(d[1]), 4), w / 2,
                                      int(r['c'] == 0 or w >= 7.5 or q.distance(centre_bridge) < 250)])
                    k = int(np.argmin(np.hypot(p[:, 0] - q.x, p[:, 1] - q.y)))
                    decks.append((q.x, q.y, float(y[k]) + 1.9))  # pipes of 1.4 m under the road and their cover

        grade_roads(H, [(pts, w, r['c'] == 2) for r, (pts, w) in zip(roads, road_geo)], decks)

        # --- no ground beside the river lies under its water
        pts_xy = np.concatenate([p for p, *_ in rivers]) if rivers else np.zeros((0, 2))
        if len(pts_xy):
            ys = np.concatenate([y for _, _, y, _, _ in rivers])
            dist, idx = cKDTree(pts_xy).query(np.c_[GX.ravel(), GZ.ravel()], distance_upper_bound=45)
            m = np.isfinite(dist) & ~shapely.contains_xy(self.lake.buffer(10), GX.ravel(), GZ.ravel())
            flat = H.ravel()
            flat[m] = np.maximum(flat[m], ys[idx[m]] + 0.3)

        # --- the dam: an embankment with the road on its crest, described for the viewer
        dam = None
        if dam_line and len(dam_line) > 1:
            line = LineString(dam_line)
            a, b = np.array(line.coords[0]), np.array(line.coords[-1])
            nrm = np.array([-(b - a)[1], (b - a)[0]])
            c = np.array(self.lake.centroid.coords[0])
            # the crest is level and meets the bank at its higher end; never less than the usual freeboard
            ends = [float(np.median(sample(H, q[0] + np.array([-15, 0, 15, 0, 0]), q[1] + np.array([0, 0, 0, -15, 15])))) for q in (a, b)]
            crest = max(self.lake_level + FREEBOARD, min(max(ends), self.lake_level + 2.2))
            dam = dict(line=[[round(x, 1), round(z, 1)] for x, z in line.simplify(0.5).coords], crest=R2(crest),
                       level=R2(self.lake_level), half=3.0, wet=3.0, dry=2.0, side=1 if (c - a) @ nrm > 0 else -1)
            print(f'dam: crest {crest + self.base:.2f} m, water {self.lake_level + self.base:.2f} m, ground at its ends {[round(e + self.base, 2) for e in ends]}')
        spill = None
        for p, s, y, w, head in rivers:
            if head:
                spill = dict(length=CHUTE, width=CHUTE_WIDTH)
        channel = dict(bed=3.5, top=9.0, depth=round(BANK + WATER, 2), water=WATER, dam=dam, spillway=spill)
        return channel, crossings


def stages():
    """What each step of the shaping does to the error at the laser points of the `fit` passes. The ground is made
    without the laser here, so that the points can judge it."""
    import big_buildings
    from shapely.geometry import LineString
    from shapely.ops import unary_union
    ntags, ways = load_osm()
    g = laser_ground(ways)
    fit = (g['role'] == 'fit') & (g['water'] == 0)
    x, z = g['x'][fit], g['z'][fit]
    truth = (g['h'] - Model('egm2008').at(g['x'], g['z']))[fit]
    measured = json.loads((ROOT / 'data/roads_measured.json').read_text(encoding='utf-8'))
    kind = dict(trunk=0, secondary=0, tertiary=0, unclassified=1, residential=1, service=1, track=2, path=2)
    lines = [(np.array(measured[wid]['p'])[:, :2], float(np.median(np.array(measured[wid]['p'])[:, 2])), kind[t['highway']] == 2)
             for wid, t, pts in ways if t.get('highway') in kind and wid in measured]
    streets = unary_union([LineString(q).buffer(w / 2 + 2) for q, w, track in lines if not track])
    on_street = shapely.contains_xy(streets, x, z)
    by_street = shapely.contains_xy(streets.buffer(20), x, z) & ~on_street
    plots = unary_union([Polygon(big_buildings.corners(b, part)).buffer(30) for b in big_buildings.BUILDINGS for part in b['parts']]
                        + [Polygon(r).buffer(35) for r in centre.PLAZAS])
    on_pad = shapely.contains_xy(plots, x, z)
    rm = lambda e: f'{np.sqrt((e ** 2).mean()):.3f} ({len(e)})' if len(e) else '-'

    def report(name, H):
        e = sample(H, x, z) - truth
        sl = []
        for k in np.unique(g['track'][fit]):
            q = np.where(g['track'][fit] == k)[0]
            q = q[np.argsort(g['s'][fit][q])]
            ss = g['s'][fit][q]
            for lag in range(1, 8):
                ds = ss[lag:] - ss[:-lag]
                ok = (ds >= 50) & (ds <= 110)
                sl.append(((e[q][lag:] - e[q][:-lag]))[ok] / ds[ok] * 100)
        sl = np.concatenate(sl)
        print(f'{name:28s} all {rm(e)} | on a street {rm(e[on_street])} | within 20 m of one {rm(e[by_street])} | squares and large '
              f'buildings {rm(e[on_pad])} | slope error over 50-110 m, %: {np.sqrt((sl ** 2).mean()):.3f}')

    H = ground(ways, laser=None)
    report('ground', H)
    report('baseline: GEDTM30 blurred', __import__('scipy.ndimage').ndimage.gaussian_filter(Model('gedtm30').at(GX, GZ), 1.7))
    P = H.copy()
    pads(P)
    report('+ squares, large buildings', P)
    for change in ({}, dict(reach=10.0), dict(reach=30.0), dict(smooth=10), dict(smooth=40), dict(verge=0.0)):
        saved = dict(ROAD)
        ROAD.update(change)
        Q = P.copy()
        grade_roads(Q, lines)
        report(f'+ streets {change or ""}', Q)
        ROAD.update(saved)


if __name__ == '__main__':
    import sys
    if sys.argv[1:] == ['tune']:
        tune()
    if sys.argv[1:] == ['stages']:
        stages()
