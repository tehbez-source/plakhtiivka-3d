"""Cut a piece of the satellite reference with a metre grid and, optionally, the current building outlines.

  python -I -X utf8 scripts/crop.py LAT LON SIZE_M OUT.png [--new] [--plain] [--px 1000]

The picture is north-up; grid labels are metres from the centre: x to the east, z to the south
(the same axes as the local frame of the map). The header of the output prints the centre in local metres.
--new takes the 2024 image instead of the March 2023 one (which the building outlines were checked against)."""
import argparse, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import box
from common import *
from z18 import Imagery
import buildings as B

ap = argparse.ArgumentParser()
ap.add_argument('lat', type=float)
ap.add_argument('lon', type=float)
ap.add_argument('size', type=float)
ap.add_argument('out')
ap.add_argument('--new', action='store_true')
ap.add_argument('--plain', action='store_true', help='no building outlines')
ap.add_argument('--px', type=int, default=1000)
a = ap.parse_args()

cx, cz = xz(a.lat, a.lon)
half = a.size / 2
n = a.px
step = a.size / n
X, Z = np.meshgrid(cx - half + (np.arange(n) + 0.5) * step, cz - half + (np.arange(n) + 0.5) * step)
im = Imagery() if a.new else Imagery('data/imagery/wayback2023')
pic = Image.fromarray(np.clip(im.sample(X, Z), 0, 255).astype(np.uint8))
d = ImageDraw.Draw(pic, 'RGBA')
to_px = lambda x, z: ((x - (cx - half)) / step, (z - (cz - half)) / step)
grid = 10 if a.size <= 120 else 20 if a.size <= 260 else 50
for k in range(-int(half // grid), int(half // grid) + 1):
    u = (k * grid + half) / step
    d.line([(u, 0), (u, n)], fill=(255, 255, 255, 90 if k else 200))
    d.line([(0, u), (n, u)], fill=(255, 255, 255, 90 if k else 200))
    d.text((u + 2, 2), str(k * grid), fill=(255, 255, 0, 255))
    d.text((2, u + 2), str(k * grid), fill=(255, 255, 0, 255))
if not a.plain:
    view = box(cx - half, cz - half, cx + half, cz + half)
    for g in B.footprints(load_osm()[1]):
        if g.intersects(view):
            d.line([to_px(x, z) for x, z in g.exterior.coords], fill=(0, 255, 255, 255), width=2)
import big_buildings
for b in big_buildings.BUILDINGS:
    for part in b['parts']:
        ring = big_buildings.corners(b, part)
        d.line([to_px(x, z) for x, z in ring + ring[:1]], fill=(255, 0, 255, 255), width=2)
pic.save(a.out)
print(f'{a.out}: centre x={cx:.1f} z={cz:.1f}, {a.size} m across, {step:.3f} m per pixel')
