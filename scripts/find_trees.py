"""Find tree crowns on the March 2023 satellite reference and write data/trees_found.json.

First a mask of foliage: green, darker than grass and vegetables, uneven in tone (grass is smooth). Then the mask is
packed with crowns: the largest circles that fit come first, so a single tree gives one crown of its own size and a
dense orchard gives many. Lush meadows and winter crops look much the same in May; the picture of March 2024 tells
them apart (tree_filter.py). Needs scipy. Output: [[x, z, radius, luminance], ...] in local metres, read by trees.py.

  python -I -X utf8 scripts/find_trees.py [preview.png LAT LON SIZE_M]..."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import Polygon
from common import *
from z18 import Imagery
import buildings as B
from tree_filter import tree_like

im = Imagery('data/imagery/wayback2023')
RMIN, RMAX = 1.3, 4.3                                    # crown radius, metres
area = Polygon(boundary()).buffer(20)
H, W = im.M.shape[:2]


def paint(polys):
    m = Image.new('L', (W, H))
    d = ImageDraw.Draw(m)
    for g in polys:
        x, y = im.px(*np.array(g.exterior.coords).T)
        d.polygon(list(zip(x.tolist(), y.tolist())), fill=1)
    return np.asarray(m) > 0


inside = paint([area])
sheds = [Polygon([xz(la, lo) for la, lo in r]) for r in json.loads((ROOT / 'data/sheds.json').read_text())]
# roofs, and the shadow that lies along their north-west side in this picture
roofs = B.footprints(load_osm()[1]) + sheds
roof = paint(roofs)
shadow = ndimage.shift(roof.astype(np.uint8), (-5, -2), order=0) > 0
found = []
T, PAD = 1024, 40
for ty in range(0, H, T):
    for tx in range(0, W, T):
        y0, x0 = max(ty - PAD, 0), max(tx - PAD, 0)
        sl = np.s_[y0:ty + T + PAD, x0:tx + T + PAD]
        ok = inside[sl]
        if not ok.any():
            continue
        tile = im.M[sl].astype(np.float32)
        r, g, b = (ndimage.gaussian_filter(tile[..., k], 1.0) for k in range(3))
        lum = (r + g + b) / 3
        raw = tile.mean(2)
        near = ndimage.gaussian_filter(raw, 3.0)
        rough = np.sqrt(np.maximum(ndimage.gaussian_filter(raw ** 2, 3.0) - near ** 2, 0))
        green = g - np.maximum(r, b)
        # the darker, the less roughness is needed; bright green must be very uneven to be foliage
        leaf = (green > 2.5) & (lum > 9) & (lum < 30 + 2.6 * rough) & (lum < 66) & (rough > 3.2)
        leaf &= ok & ~roof[sl] & (tile.max(2) > 0)
        leaf &= ~(shadow[sl] & (green < 9))
        leaf = ndimage.binary_opening(leaf, np.ones((3, 3)))
        dist = ndimage.distance_transform_edt(leaf) * im.mpp
        dist = ndimage.gaussian_filter(dist, 0.8)
        while True:                                       # largest free circle, again and again
            top = (dist == ndimage.maximum_filter(dist, 9)) & (dist >= RMIN * 0.78)
            pts = sorted(((dist[i, j], i, j) for i, j in zip(*np.nonzero(top))), reverse=True)
            if not pts:
                break
            for d, i, j in pts:
                if dist[i, j] <= 0:
                    continue
                rad = min(d * 1.12, RMAX)
                q = int(np.ceil(rad / im.mpp * 1.55))
                a, e = slice(max(i - q, 0), i + q + 1), slice(max(j - q, 0), j + q + 1)
                yy, xx = np.ogrid[a.start - i:min(a.stop, dist.shape[0]) - i, e.start - j:min(e.stop, dist.shape[1]) - j]
                gap = np.sqrt(yy ** 2 + xx ** 2) * im.mpp - rad * 0.86
                dist[a, e] = np.minimum(dist[a, e], np.maximum(gap, 0))
                if ty <= y0 + i < ty + T and tx <= x0 + j < tx + T:
                    found.append((x0 + j, y0 + i, rad, float(lum[i, j])))
keep = []
for px, py, rad, l in found:
    x, z = im.local(px + 0.5, py + 0.5)
    keep.append([round(float(x), 1), round(float(z), 1), round(float(rad), 1), int(l)])

sure = tree_like(keep, im)
keep = [k for k, p in zip(keep, sure) if p > 0.5]
(ROOT / 'data/trees_found.json').write_text(json.dumps(keep, separators=(',', ':')))
print('crowns', len(keep), 'radius percentiles', np.percentile([k[2] for k in keep], [10, 50, 90]))

for k in range(1, len(sys.argv) - 3, 4):
    cx, cz = xz(float(sys.argv[k + 1]), float(sys.argv[k + 2]))
    half, n = float(sys.argv[k + 3]) / 2, 1200
    X, Z = np.meshgrid(np.linspace(cx - half, cx + half, n), np.linspace(cz - half, cz + half, n))
    pic = Image.fromarray(np.clip(im.sample(X, Z), 0, 255).astype(np.uint8))
    d, s = ImageDraw.Draw(pic), n / (2 * half)
    for x, z, rad, _ in keep:
        if abs(x - cx) < half and abs(z - cz) < half:
            u, v = (x - cx + half) * s, (z - cz + half) * s
            d.ellipse([u - rad * s, v - rad * s, u + rad * s, v + rad * s], outline=(255, 230, 0))
    pic.save(sys.argv[k])
