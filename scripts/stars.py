"""The stars of the night sky: Yale Bright Star Catalogue, 5th revised edition (public domain) -> web/src/stars.js.

    python scripts/stars.py bsc5.dat        (http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz)

Six bytes for a star: right ascension (uint16, whole circle), declination (int16, -90..90 degrees), brightness and colour.
Places are turned from the year 2000 to 2026.
"""
import base64, sys
from pathlib import Path
import numpy as np

rows = []
for line in open(sys.argv[1], encoding='latin1'):
    try:
        ra = (int(line[75:77]) + int(line[77:79]) / 60 + float(line[79:83]) / 3600) * 15
        de = int(line[84:86]) + int(line[86:88]) / 60 + int(line[88:90]) / 3600
        rows.append((ra, -de if line[83] == '-' else de, float(line[102:107]), float(line[109:114].strip() or 0.4)))
    except ValueError:  # novae and other entries without a place
        pass
a = np.array(sorted(rows, key=lambda r: r[2]))
a = a[(a[:, 2] <= 6.5) & (a[:, 1] > -44.5)]  # the rest never rises above Plakhtiivka
ra, de, T = np.radians(a[:, 0]), np.radians(a[:, 1]), 0.26
v = np.stack([np.cos(de) * np.cos(ra), np.cos(de) * np.sin(ra), np.sin(de)], 1)
rz = lambda t: np.array([[np.cos(t), -np.sin(t), 0], [np.sin(t), np.cos(t), 0], [0, 0, 1]])
ry = lambda t: np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
v = v @ (rz(np.radians(0.6406 * T)) @ ry(-np.radians(0.5567 * T)) @ rz(np.radians(0.6406 * T))).T
out = np.zeros(len(a), dtype=[('r', '<u2'), ('d', '<i2'), ('m', 'u1'), ('c', 'u1')])
out['r'] = np.round(np.mod(np.arctan2(v[:, 1], v[:, 0]) / 2 / np.pi, 1) * 65536).astype(int) % 65536
out['d'] = np.round(np.arcsin(v[:, 2]) / (np.pi / 2) * 32767)
out['m'] = np.round((a[:, 2] + 2) * 25)
out['c'] = np.round(np.clip(a[:, 3] + 0.4, 0, 2.5) * 100)
target = Path(__file__).parents[1] / 'web/src/stars.js'
target.write_text('// Made by scripts/stars.py: %d stars of the Yale Bright Star Catalogue (public domain).\nexport const STARS = \'%s\';\n'
                  % (len(a), base64.b64encode(out.tobytes()).decode()), encoding='utf8')
print(len(a), 'stars', target.stat().st_size, 'bytes')
