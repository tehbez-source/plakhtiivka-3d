"""Measure how true the relief is. Independent checks only: nothing here is used to shape the ground.

  python -I -X utf8 scripts/measure_relief.py [label=scene.json ...]

Without arguments the elevation models themselves are measured; every scene given is measured as built.
Results are added to data/audit/relief_checks.json under their labels, next to the check points.

Checks
  laser    ICESat-2 ground heights (relief.laser_ground): the passes marked `test` are never used by relief.py,
           neither for choosing the blend nor for correcting it. Heights are above the WGS84 ellipsoid and are
           brought to EGM2008 with the geoid grid. Height error, and the error of the slope between points 30 to 60 m
           apart on the same track.
  atl08    the 100 m terrain segments of the NASA product ATL08, same passes: a second opinion on the ground filter.
  map      water level of the reservoir and spot heights of the 1:100 000 topographic map (Baltic heights).
  rules    the river falls steadily downstream, still water is level, streets have no steps and no cross fall a bus
           could not drive, houses do not stand on steep ground.
"""
import base64
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

from common import *
import relief

OUT = ROOT / 'data/audit/relief_checks.json'
MODELS = dict(gedtm30='EGM2008', cop30='EGM2008', fabdem='EGM2008', aw3d30='EGM96', nasadem='EGM96')
# 1:100 000 sheet L-35-072 (surveyed in the 1970s-80s, Baltic 1977 heights); positions read off the scan are good to
# about 100 m, so only the water level is used as a number: the reservoir stood at 45.5 m
MAP_LAKE_LEVEL = 45.5
# triangulation points and mounds of the same sheet: height, latitude, longitude as read off the scan (two control
# points: the dam and the central bridge). The ground must reach the map height somewhere within 120 m.
MAP_SPOTS = [(73.8, 46.1252, 29.7132, 'triangulation point west of the dam'), (83.2, 46.1005, 29.7544, 'triangulation point east of the village'),
             (87.1, 46.1319, 29.7552, 'height mark north-east'), (52.0, 46.0901, 29.6929, 'mound west of the village'),
             (91.1, 46.1540, 29.7063, 'mound in the north-west')]


def map_spots(surface):
    out = []
    for h, la, lo, what in MAP_SPOTS:
        x, z = xz(la, lo)
        xs, zs = np.meshgrid(x + np.arange(-120, 121, 15), z + np.arange(-120, 121, 15))
        v = surface(xs, zs)
        out.append(dict(what=what, map_baltic=h, here=round(float(surface(np.array([x]), np.array([z]))[0]), 1),
                        lowest_within_120m=round(float(v.min()), 1), highest_within_120m=round(float(v.max()), 1),
                        agrees=bool(v.min() - 1 <= h <= v.max() + 1)))
    return out


def pct(v, *q):
    return [round(float(x), 3) for x in np.percentile(v, q)] if len(v) else []


def stats(err):
    err = np.asarray(err, float)
    if not len(err):
        return dict(n=0)
    return dict(n=int(len(err)), bias=round(float(err.mean()), 3), median=round(float(np.median(err)), 3),
                mae=round(float(np.abs(err).mean()), 3), rmse=round(float(np.sqrt((err ** 2).mean())), 3),
                std=round(float(err.std()), 3), p90=round(float(np.percentile(np.abs(err), 90)), 3),
                # error once the mean offset (datum, season) is taken out: what the shape of the ground is worth
                rmse_unbiased=round(float(np.sqrt(((err - np.median(err)) ** 2).mean())), 3))


class Scene:
    """The ground of a built scene, as the viewer draws it (terrain.base of web/src/terrain.js)."""

    def __init__(self, path):
        self.d = d = json.loads(Path(path).read_text(encoding='utf-8'))
        self.t = t = d['terrain']
        self.base = d['origin']['base']
        self.H = np.frombuffer(base64.b64decode(t['h']), '<i2').reshape(t['nz'], t['nx']) / 10

    def local(self, x, z):
        """Height above the base of the scene."""
        t, H = self.t, self.H
        fx = np.clip((np.asarray(x, float) - t['x0']) / t['step'], 0, t['nx'] - 1.001)
        fz = np.clip((np.asarray(z, float) - t['z0']) / t['step'], 0, t['nz'] - 1.001)
        i, j = fx.astype(int), fz.astype(int)
        u, v = fx - i, fz - j
        a, b, c, e = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
        return np.where(u + v <= 1, a + (b - a) * u + (c - a) * v, e + (c - e) * (1 - u) + (b - e) * (1 - v))

    def at(self, x, z):
        return self.local(x, z) + self.base


# ---------------------------------------------------------------- laser
def laser_checks(surface, datum, pts, skip=None):
    """Error of a surface at the laser ground points and of its slopes along the tracks."""
    out = {}
    geoid = relief.Model('egm2008').at(pts['x'], pts['z'])
    shift = 0.0
    if datum == 'EGM96':  # the model hangs on another geoid: the difference is reported, not hidden
        shift = relief.Model('egm96').at(pts['x'], pts['z']) - geoid
    truth = pts['h'] - geoid
    got = surface(pts['x'], pts['z']) + shift
    keep = pts['water'] == 0 if skip is None else ~skip & (pts['water'] == 0)
    for role in ('test', 'fit'):
        m = (pts['role'] == role) & keep
        out[role] = stats((got - truth)[m])
        for name, sel in (('open', pts['cover'] < 0.1), ('built_or_wooded', pts['cover'] >= 0.1)):
            out[role][name] = stats((got - truth)[m & sel])
        # slope along the track: pairs 30 to 60 m apart on the same profile
        e = []
        for k in np.unique(pts['track'][m]):
            q = np.where(m & (pts['track'] == k))[0]
            q = q[np.argsort(pts['s'][q])]
            s, a, b = pts['s'][q], got[q], truth[q]
            for lag in range(1, 8):
                ds = s[lag:] - s[:-lag]
                ok = (ds >= 30) & (ds <= 60)
                e.append(((a[lag:] - a[:-lag]) - (b[lag:] - b[:-lag]))[ok] / ds[ok] * 100)
        e = np.concatenate(e) if e else np.zeros(0)
        out[role]['slope_error_percent'] = dict(n=int(len(e)), rmse=round(float(np.sqrt((e ** 2).mean())), 3) if len(e) else None,
                                                p90=round(float(np.percentile(np.abs(e), 90)), 3) if len(e) else None)
    return out


def water_levels(pts, role):
    """Level of the reservoir seen by each laser profile that crossed it (EGM2008)."""
    geoid = relief.Model('egm2008').at(pts['x'], pts['z'])
    out = []
    for k in np.unique(pts['track']):
        m = (pts['track'] == k) & (pts['water'] == 2) & (pts['role'] == role)
        if m.sum() >= 5:
            out.append(round(float(np.median((pts['h'] - geoid)[m])), 2))
    return out


# ---------------------------------------------------------------- rules
def line_points(p, step):
    p = np.asarray(p, float)
    seg = np.hypot(*np.diff(p, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(s[-1] / step) + 1)
    t = np.linspace(0, s[-1], n)
    return np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1]), t


def rules(sc):
    d, out = sc.d, {}
    # streets: slope along, change of slope between neighbouring 7 m stretches, and fall across the carriageway
    for name, classes in (('streets', (0, 1)), ('tracks', (2,))):
        along, kink, across, worst, bend = [], [], [], [], []
        for r in d['roads']:
            if r['c'] not in classes or len(r['p']) < 3:
                continue
            x, z, s = line_points(r['p'], 7)
            y = sc.local(x, z)
            g = np.diff(y) / np.diff(s) * 100
            along.append(np.abs(g))
            kink.append(np.abs(np.diff(g)))
            tx, tz = np.gradient(x), np.gradient(z)
            n = np.hypot(tx, tz)
            nx_, nz_ = -tz / n, tx / n
            hw = max(r['w'], 3) / 2
            c = np.abs(sc.local(x + nx_ * hw, z + nz_ * hw) - sc.local(x - nx_ * hw, z - nz_ * hw)) / (2 * hw) * 100
            across.append(c)
            k = int(np.argmax(np.abs(g)))
            worst.append((float(np.abs(g).max()), *latlon(float(x[k]), float(z[k]))))
            j = int(np.argmax(np.abs(np.diff(g))))
            bend.append((float(np.abs(np.diff(g)).max()), *latlon(float(x[j + 1]), float(z[j + 1]))))
        along, kink, across = np.concatenate(along), np.concatenate(kink), np.concatenate(across)
        worst.sort(reverse=True)
        out[name] = dict(
            length_km=round(len(along) * 7 / 1000, 1),
            slope_along_percent=dict(zip(('p50', 'p95', 'p99', 'max'), pct(along, 50, 95, 99, 100))),
            slope_change_per_7m=dict(zip(('p95', 'p99', 'max'), pct(kink, 95, 99, 100))),
            cross_fall_percent=dict(zip(('p50', 'p95', 'p99', 'max'), pct(across, 50, 95, 99, 100))),
            metres_steeper_than_10_percent=int((along > 10).sum() * 7),
            metres_with_cross_fall_over_6_percent=int((across > 6).sum() * 7),
            steepest=[dict(percent=round(g, 1), lat=round(la, 5), lon=round(lo, 5)) for g, la, lo in worst[:5]],
            sharpest_bends=[dict(percent=round(g, 1), lat=round(la, 5), lon=round(lo, 5)) for g, la, lo in sorted(bend, reverse=True)[:5]])
    # houses: fall of the ground across the footprint
    drop, tilt = [], []
    rects = [b[:5] for b in d['buildings']] + [[p['x'], p['z'], p['L'], p['W'], p['ang']] for e in d['big'] for p in e['parts']]
    for x, z, L, W, a in rects:
        c, s = math.cos(a), math.sin(a)
        u = np.array([-1, 0, 1, -1, 0, 1, -1, 0, 1]) * L / 2
        v = np.array([-1, -1, -1, 0, 0, 0, 1, 1, 1]) * W / 2
        y = sc.local(x + u * c - v * s, z + u * s + v * c)
        drop.append(y.max() - y.min())
        tilt.append((y.max() - y.min()) / math.hypot(L, W) * 100)
    drop, tilt = np.array(drop), np.array(tilt)
    out['houses'] = dict(n=len(drop), ground_fall_m=dict(zip(('p50', 'p95', 'p99', 'max'), pct(drop, 50, 95, 99, 100))),
                         over_1m=int((drop > 1).sum()), over_2m=int((drop > 2).sum()),
                         slope_percent=dict(zip(('p95', 'p99', 'max'), pct(tilt, 95, 99, 100))))
    # still water: the shore may not dip under the water and the bed may not stand out of it
    out['still_water'] = []
    for w in d['water']:
        ring = np.array(w['ring'])
        x, z, _ = line_points(ring, 5)
        inside_box = (x > X0 + 20) & (x < X1 - 20) & (z > Z0 + 20) & (z < Z1 - 20)
        y = sc.local(x, z)[inside_box]
        out['still_water'].append(dict(level=round(w['level'] + sc.base, 2), dam=bool(w.get('dam')),
                                       shore_minus_level=dict(zip(('p5', 'p50', 'p95'), pct(y - w['level'], 5, 50, 95)))))
    # river: height of the water along every line of the stream, counted downstream
    depth = d['channel']['depth']
    rise, worst, fall, length = 0.0, 0.0, 0.0, 0.0
    for st in d['streams']:
        if 'y' in st:  # water surface given by the scene
            p = np.array(st['p'])
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
            y = np.array(st['y'], float)
        else:  # the bed follows the ground under the line
            x, z, s = line_points(st['p'], 4)
            y = sc.local(x, z) - depth + 0.35
        if len(y) < 3:
            continue
        if y[0] < y[-1]:
            y = y[::-1]
        up = np.maximum(np.diff(y), 0)
        rise += float(up.sum())
        worst = max(worst, float((y - np.minimum.accumulate(y)).max()))
        fall += float(y[0] - y[-1])
        length += float(s[-1])
    out['river'] = dict(length_km=round(length / 1000, 2), fall_m=round(fall, 2), uphill_total_m=round(rise, 2),
                        deepest_pool_against_flow_m=round(worst, 2))
    # water heights seen by the laser where test passes cross the river
    err, seen = [], []
    for st in d['streams']:
        if len(st['p']) < 4:
            continue
        marks = relief.river_marks(st['p'])
        p = np.array(st['p'])
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        y = np.array(st['y'], float) if 'y' in st else sc.local(p[:, 0], p[:, 1]) - depth + 0.35
        for at, water, bank, test, date in marks:
            row = dict(date=int(date), laser_water=round(water, 2), laser_bank=round(bank, 2), map_water=round(float(np.interp(at, s, y)) + sc.base, 2), test=bool(test))
            seen.append(row)
            if test:
                err.append(row['map_water'] - water)
    out['river']['laser_crossings'] = seen
    out['river']['water_error_at_test_crossings'] = stats(err)
    return out


# ---------------------------------------------------------------- everything
def main():
    pts = relief.laser_ground()
    print('laser ground points:', len(pts['h']), 'of them held out for the test:', int((pts['role'] == 'test').sum()),
          'on', len(np.unique(pts['track'][pts['role'] == 'test'])), 'profiles')
    res = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else {}
    res['about'] = __doc__.split('Checks')[1].strip().splitlines()
    res.setdefault('results', {})
    res['laser_points'] = dict(
        note='ICESat-2 ground, 20 m along track: lat, lon, height above the WGS84 ellipsoid, share of buildings and '
             'crowns around, 1 = held out for the test',
        geoid_egm2008=round(float(relief.Model('egm2008').at(pts['x'], pts['z']).mean()), 2),
        passes=pts['passes'],
        points=[[round(la, 6), round(lo, 6), round(float(h), 2), round(float(c), 2), int(r == 'test')]
                for (la, lo), h, c, r in zip((latlon(x, z) for x, z in zip(pts['x'], pts['z'])), pts['h'], pts['cover'], pts['role'])])
    seg = relief.atl08_segments()
    jobs = {}
    if len(sys.argv) > 1:
        for arg in sys.argv[1:]:
            label, path = arg.split('=', 1) if '=' in arg else (Path(arg).stem, arg)
            jobs[label] = Scene(path)
    else:
        for name, datum in MODELS.items():
            jobs['model ' + name] = (relief.Model(name), datum)
    for label, job in jobs.items():
        if isinstance(job, Scene):
            sc = job
            # the channel and the still water are not in the height grid of the scene: leave their points out
            wet = relief.wet_mask(sc.d, pts['x'], pts['z'])
            r = dict(laser=laser_checks(sc.at, 'EGM2008', pts, wet), atl08=laser_checks(sc.at, 'EGM2008', seg, relief.wet_mask(sc.d, seg['x'], seg['z'])),
                     rules=rules(sc))
            r['laser']['points_left_out_as_wet'] = int(wet.sum())
            r['map_spots'] = map_spots(sc.at)
            print('    map spots agree:', sum(q['agrees'] for q in r['map_spots']), 'of', len(r['map_spots']))
            lake = [w for w in sc.d['water'] if w.get('dam')]
            if lake:
                r['reservoir'] = dict(level=round(lake[0]['level'] + sc.base, 2), map_1970s_baltic=MAP_LAKE_LEVEL, copernicus_2011_2015=47.0,
                                      laser_test_passes=water_levels(pts, 'test'), laser_fit_passes=water_levels(pts, 'fit'))
                print('    reservoir', r['reservoir'])
        else:
            m, datum = job
            r = dict(datum=datum, laser=laser_checks(m.at, datum, pts), atl08=laser_checks(m.at, datum, seg))
            r['map_spots'] = map_spots(m.at)
        res['results'][label] = r
        t = r['laser']['test']
        print(f"{label:28s} laser test n={t['n']} bias {t.get('bias')} rmse {t.get('rmse')} unbiased {t.get('rmse_unbiased')} "
              f"open {t['open'].get('rmse_unbiased')} built {t['built_or_wooded'].get('rmse_unbiased')} slope err % {t['slope_error_percent']['rmse']}"
              f" | atl08 test n={r['atl08']['test']['n']} rmse {r['atl08']['test'].get('rmse')}")
        if 'rules' in r:
            q = r['rules']
            print('    streets along %', q['streets']['slope_along_percent'], 'across %', q['streets']['cross_fall_percent'],
                  'kink', q['streets']['slope_change_per_7m'])
            print('    houses fall m', q['houses']['ground_fall_m'], 'over 1 m:', q['houses']['over_1m'], '| river', q['river'],
                  '| water', [(w['level'], w['shore_minus_level']) for w in q['still_water']])
    OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    main()
