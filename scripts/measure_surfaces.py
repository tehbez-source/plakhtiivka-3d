"""Asphalt, crushed stone or earth along every street, by the colour of the carriageway: writes data/surfaces.json,
read by streets.surface(). Run after measure_roads.py, then measure_roads.py once more.

Learned from the streets whose surface the council's tenders tell (streets.TENDERS): asphalt is grey, graded earth is
warm. Colours of April 2018 and March 2024, medians over 70 m. Left out in turn, eleven of the twelve streets are told
right. Crushed stone is what lies between the two. Needs scikit-learn."""
import json, sys, warnings
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from common import *
from z18 import Imagery
import streets

warnings.filterwarnings('ignore')
pictures = ((Imagery('data/imagery/wayback2023'), 0, 0), (Imagery(), 3.0, 2.5))      # the later one lies 4 m off
roads = json.loads((ROOT / 'data/roads_measured.json').read_text(encoding='utf-8'))
kind = {w: t.get('highway') for w, t, _ in load_osm()[1]}


def colours(p):
    p = np.asarray(p, float)
    d = np.gradient(p[:, :2], axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    o = np.linspace(-0.32, 0.32, 9)[None] * p[:, 2, None]
    x, z = p[:, 0, None] - d[:, 1, None] * o, p[:, 1, None] + d[:, 0, None] * o
    f, seen = [], np.ones(len(p), bool)
    for im, dx, dz in pictures:
        c = im.sample(x + dx, z + dz)
        m, light = np.median(c, 1), np.median(c, 1).mean(-1) + 1
        f += [m[:, 0] / light, m[:, 2] / light, light, c.mean(-1).std(1)]
        seen &= c.max((1, 2)) > 0
    f = np.stack(f, 1).astype(float)
    return np.array([np.median(f[max(i - 12, 0):i + 13], 0) for i in range(len(f))]), seen


from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
F = {w: colours(r['p']) for w, r in roads.items() if len(r['p']) > 4}
X, Y = [], []
for w, told in streets.TENDERS.items():
    for q, f, ok in zip(roads[w]['p'], *F[w]):
        y = told(latlon(q[0], q[1])[0])
        if ok and y is not None:
            X.append(f)
            Y.append(y)
model = make_pipeline(StandardScaler(), LogisticRegression(C=0.3, class_weight='balanced', max_iter=2000)).fit(np.array(X), np.array(Y))
out = {}
for w, (f, seen) in F.items():
    if w not in kind or kind[w] in ('track', 'path') or seen.mean() < 0.5 or w[0] in 'xt':
        continue
    p = model.predict_proba(f)[:, 1]
    p[~seen] = np.nan
    p = np.interp(np.arange(len(p)), np.flatnonzero(seen), p[seen])
    warm = f[:, 0] - f[:, 1]
    # asphalt or not, in stretches of 200 m at least; what is not paved has one surface along the whole way
    low = p < 0.6 if (p < 0.6).any() else p < 2
    loose = 1 if np.median(warm[low]) < 0.235 or np.median(p[low]) > 0.3 else 5
    if streets.SURFACE.get(w, streets.BY_CLASS.get(kind[w], 2)) == 2:
        loose = 2                                                # narrow lane with grass between the ruts
    paved = p > 0.6 if len(p) > 100 else np.full(len(p), p.mean() > 0.6)
    while True:
        cut = np.r_[0, np.flatnonzero(np.diff(paved)) + 1, len(paved)]
        runs = np.diff(cut)
        if len(runs) < 2 or runs.min() >= 66:
            break
        n = int(runs.argmin())
        paved[cut[n]:cut[n + 1]] = ~paved[cut[n]]
    code = np.where(paved, 4, loose)
    out[w] = dict(line=[[round(v, 6) for v in latlon(*q[:2])] for q in roads[w]['p'][::4]], code=code[::4].tolist())
    print(w.ljust(11), streets.NAMES.get(w, ('', ''))[1][:16].ljust(16), str(len(p) * 3).rjust(5), 'm', ' '.join(f'{c}:{(code == c).mean():.2f}' for c in np.unique(code)), 'warm', round(float(np.median(warm)), 3),
          'before', max(set(q[3] for q in roads[w]['p']), key=[q[3] for q in roads[w]['p']].count))
(ROOT / 'data/surfaces.json').write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
