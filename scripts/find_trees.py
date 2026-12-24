"""Find the tree crowns of the whole map and write data/trees_found.json: [[x, z, radius, height], ...] in metres.

Trees are where the canopy height map (fetch_canopy.py) sees vegetation of 1 m and more; it was estimated from the same
picture of April 2018 that serves as the reference here, so nothing has to be shifted. The picture itself trims the
blurred edges of that map on bright ground and adds small trees that stand alone on bare soil. The mask is then packed with crowns: the largest circles that fit come first, so
a single tree gives one crown of its own size and a dense orchard gives many. Needs scipy.

  python -I -X utf8 scripts/find_trees.py [out.json]"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import Polygon, box
from shapely.strtree import STRtree
from common import *
from z18 import Imagery
from fetch_canopy import Canopy
import buildings as B
import big_buildings as big

RMIN, RMAX = 1.1, 5.5      # crown radius, metres
LOW = 0.9                  # metres: grass and crops read 0 there, small fruit trees and bushes 1 to 2
EDGE = 0.3                 # a crown ends where the height falls below this share of its top: the map is blurred
MPP, TILE, PAD = 0.4, 400, 24
DISC = np.hypot(*np.mgrid[-9:10, -9:10]) <= 9   # 3.6 m around



def lone(c, green, lum, where):
    """Small trees the height map lost: compact green spots, clearly darker than the bare ground around them."""
    spot = where & (green > 11) & (lum < ndimage.uniform_filter(lum, 25) - 12)
    spot &= ndimage.uniform_filter((green > 4).astype(np.float32), 33) < 0.4
    spot = ndimage.binary_opening(spot, np.ones((3, 3)))
    lab, count = ndimage.label(spot)
    if not count:
        return spot
    ids = np.arange(1, count + 1)
    area = ndimage.sum(spot, lab, ids) * MPP ** 2
    inner = ndimage.maximum(ndimage.distance_transform_edt(spot) * MPP, lab, ids)
    good = (area > 3) & (area < 45) & (inner > 0.9) & (np.pi * inner ** 2 > 0.5 * area)
    return np.concatenate([[False], good])[lab]


if __name__ == '__main__':
    im, canopy = Imagery('data/imagery/wayback2023'), Canopy('v2')
    roofs = [B.poly(p) for p in B.load_parts()] + [Polygon(big.corners(b, q)).buffer(0) for b in big.BUILDINGS for q in b['parts']]
    rtree = STRtree(roofs)
    keep, n = [], int((TILE + 2 * PAD) / MPP)
    for tz in range(Z0, Z1, TILE):
        for tx in range(X0, X1, TILE):
            X, Z = np.meshgrid(tx - PAD + (np.arange(n) + 0.5) * MPP, tz - PAD + (np.arange(n) + 0.5) * MPP)
            h = canopy.at(X, Z)
            c = im.sample(X, Z)
            seen = c.max(2) > 0
            c = np.stack([ndimage.gaussian_filter(c[..., k], 1.0) for k in range(3)], -1)
            lum, green = c.mean(2), c[..., 1] - np.maximum(c[..., 0], c[..., 2])
            roof = Image.new('L', (n, n))
            d = ImageDraw.Draw(roof)
            for k in rtree.query(box(tx - PAD, tz - PAD, tx + TILE + PAD, tz + TILE + PAD)):
                d.polygon([((x - tx + PAD) / MPP, (z - tz + PAD) / MPP) for x, z in roofs[k].exterior.coords], fill=1)
            crown_top = ndimage.maximum_filter(h, footprint=DISC)
            leaf = (h >= np.maximum(LOW, EDGE * crown_top)) & (np.asarray(roof) == 0)
            leaf &= ~(seen & (lum > 62) & (green < 6) & (h < 6))      # pale ground, roofs and roads under the blurred edge
            leaf = ndimage.binary_opening(leaf, np.ones((3, 3)))
            leaf |= lone(c, green, lum, seen & (np.asarray(roof) == 0) & (h < LOW)) & ~ndimage.binary_dilation(leaf, iterations=2)
            dist = ndimage.gaussian_filter(ndimage.distance_transform_edt(leaf) * MPP, 0.8)
            # where crowns touch, the top of each stands out in the height: circles start there
            top_h = ndimage.gaussian_filter(h, 1.5)
            weight = 0.12 * np.clip(top_h - ndimage.uniform_filter(top_h, 21), -2, 2)
            while True:                                               # largest free circle, again and again
                rank = np.where(dist > 0, dist + weight, 0)
                top = (rank == ndimage.maximum_filter(rank, 9)) & (dist >= RMIN * 0.8)
                pts = sorted(((dist[i, j], i, j) for i, j in zip(*np.nonzero(top))), reverse=True)
                if not pts:
                    break
                for r, i, j in pts:
                    if dist[i, j] <= 0:
                        continue
                    rad = min(r * 1.05, RMAX)
                    q = int(np.ceil(rad / MPP * 1.9))
                    a, e = slice(max(i - q, 0), i + q + 1), slice(max(j - q, 0), j + q + 1)
                    yy, xx = np.ogrid[a.start - i:min(a.stop, n) - i, e.start - j:min(e.stop, n) - j]
                    away = np.sqrt(yy ** 2 + xx ** 2) * MPP
                    tall = max(float(h[a, e][away <= max(rad, 1.2)].max()), 1.6 * rad)
                    dist[a, e] = np.minimum(dist[a, e], np.maximum(away - rad * 0.88, 0))
                    x, z = float(X[i, j]), float(Z[i, j])
                    if tx <= x < tx + TILE and tz <= z < tz + TILE:
                        keep.append([round(x, 1), round(z, 1), round(float(rad), 1), round(tall, 1)])
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'data/trees_found.json'
    out.write_text(json.dumps(keep, separators=(',', ':')))
    a = np.array(keep)
    print('crowns', len(keep), 'radius', np.percentile(a[:, 2], [10, 50, 90]), 'height', np.percentile(a[:, 3], [10, 50, 90, 99]))
