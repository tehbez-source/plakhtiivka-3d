"""Check the built map against the satellite reference, square by square.

  python -I -X utf8 scripts/audit.py list                       # the squares, 200 m each, with what stands in them
  python -I -X utf8 scripts/audit.py CELL... [--out DIR] [--new] [--scene FILE]

For every square a picture DIR/CELL.png: left the bare picture of March 2023, right the same with the model drawn over
it. Violet: buildings, orange: large buildings, red: fences, green: gates, yellow: road edges, cyan dots: trees, white:
bus stops and poles. Grid labels are metres from the middle of the square (x east, z south); the title gives its
latitude and longitude. --new shows the picture of March 2024 on the left (leafless, off-nadir: roofs lie about 4 m to
the south-east there, so use it to recognise things, not to place them).
Squares are named by column letter and row number from the north-west, e.g. F12."""
import argparse, json, math, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, box
from common import *

SIZE, N = 200.0, 980
ap = argparse.ArgumentParser()
ap.add_argument('cells', nargs='+')
ap.add_argument('--out', default=str(Path(tempfile.gettempdir()) / 'audit'))
ap.add_argument('--new', action='store_true')
ap.add_argument('--scene', default=str(ROOT / 'web/scene.json'))
a = ap.parse_args()
s = json.loads(Path(a.scene).read_text(encoding='utf-8'))
bound = Polygon(boundary())
bx0, bz0, bx1, bz1 = bound.bounds
houses = [(b[:5], (255, 70, 255)) for b in s['buildings']] + [((p['x'], p['z'], p['L'], p['W'], p['ang']), (255, 150, 0)) for e in s['big'] for p in e['parts']]
cells = {}
for j in range(math.ceil((bz1 - bz0) / SIZE)):
    for i in range(math.ceil((bx1 - bx0) / SIZE)):
        x, z = bx0 + i * SIZE, bz0 + j * SIZE
        if bound.intersects(box(x, z, x + SIZE, z + SIZE)):
            cells[f'{chr(65 + i)}{j + 1}'] = (x + SIZE / 2, z + SIZE / 2)
if a.cells == ['list']:
    for name, (x, z) in cells.items():
        near = lambda p: abs(p[0] - x) <= SIZE / 2 and abs(p[1] - z) <= SIZE / 2
        n = sum(near(h[0]) for h in houses)
        if n:
            la, lo = latlon(x, z)
            print(name, f'{la:.5f} {lo:.5f}', 'buildings', n, 'trees', sum(near(t) for t in s['trees']))
    sys.exit()

from z18 import Imagery
ref = Imagery('data/imagery/wayback2023')
left = Imagery() if a.new else ref
out = Path(a.out)
out.mkdir(parents=True, exist_ok=True)
for name in a.cells:
    cx, cz = cells[name]
    h, k = SIZE / 2 + 6, N / (SIZE + 12)
    X, Z = np.meshgrid(cx - h + (np.arange(N) + 0.5) / k, cz - h + (np.arange(N) + 0.5) / k)
    pics = [Image.fromarray(np.clip(im.sample(X, Z), 0, 255).astype(np.uint8)) for im in (left, ref)]
    P = lambda x, z: ((x - cx + h) * k, (z - cz + h) * k)
    near = lambda x, z: abs(x - cx) < h + 40 and abs(z - cz) < h + 40
    d = ImageDraw.Draw(pics[1])
    for r in s['roads']:
        for p, q, w in zip(r['p'], r['p'][1:], r['ws']):
            L = math.dist(p, q)
            if near(*p) and L > 0:
                nx, nz = -(q[1] - p[1]) / L * w / 2, (q[0] - p[0]) / L * w / 2
                for t in (-1, 1):
                    d.line([P(p[0] + nx * t, p[1] + nz * t), P(q[0] + nx * t, q[1] + nz * t)], fill=(255, 235, 0))
    for (x, z, L, W, ang), col in houses:
        if near(x, z):
            c, n = math.cos(ang), math.sin(ang)
            d.line([P(x + u * L / 2 * c - v * W / 2 * n, z + u * L / 2 * n + v * W / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))], fill=col, width=2)
    for f in s['fences']:
        if near(*f[:2]):
            d.line([P(*f[:2]), P(*f[2:4])], fill=(0, 255, 0) if f[5] == 2 else (255, 0, 0), width=2)
    for x, z, *_ in s['trees']:
        if near(x, z):
            u, v = P(x, z)
            d.ellipse([u - 2, v - 2, u + 2, v + 2], fill=(0, 255, 255))
    for x, z, *_ in s['poles'] + s['stops']:
        if near(x, z):
            u, v = P(x, z)
            d.rectangle([u - 2, v - 2, u + 2, v + 2], fill=(255, 255, 255))
    sheet = Image.new('RGB', (2 * N + 10, N + 20))
    for q, im in enumerate(pics):
        d = ImageDraw.Draw(im)
        for g in range(-100, 101, 20):
            u = (g + h) * k
            d.line([(u, 0), (u, 9)], fill=(255, 255, 255)); d.line([(0, u), (9, u)], fill=(255, 255, 255))
            d.text((u + 2, 9), str(g), fill=(255, 255, 0)); d.text((11, u - 5), str(g), fill=(255, 255, 0))
        sheet.paste(im, (q * (N + 10), 20))
    la, lo = latlon(cx, cz)
    ImageDraw.Draw(sheet).text((6, 4), f'{name}   middle {la:.6f}, {lo:.6f}   local x={cx:.1f} z={cz:.1f}   left: {"2024" if a.new else "2023"}, right: 2023 with the model', fill=(255, 255, 255))
    sheet.save(out / f'{name}.png')
    print(out / f'{name}.png')
