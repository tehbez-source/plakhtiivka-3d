"""Where the drawn roofs and the roofs of the picture disagree, square by square.

  python -I -X utf8 scripts/check_roofs.py OUT_DIR       writes OUT_DIR/roofs.json and sheets to look through

  add   part of a roof that the network of detect_sheds.py sees (data/roof_prob.png) and nothing covers: proposed outline
  drop  drawn part under which it sees no roof
Nothing is changed by this script. What is right after a look at the sheets goes into data/buildings_manual.json."""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
import shapely
from common import *
from z18 import Imagery
import buildings as B
import big_buildings as big
import refine_roofs as RR

Image.MAX_IMAGE_PIXELS = None
OUT = Path(sys.argv[1])
im = Imagery('data/imagery/wayback2023')
P = np.asarray(Image.open(ROOT / 'data/roof_prob.png')).astype(np.float32) / 255
parts = B.load_parts()
polys = [B.poly(p) for p in parts]
large = [Polygon(big.corners(b, q)).buffer(0.4) for b in big.BUILDINGS for q in b['parts']]
ang = [p['ang'] for p in parts] + [math.radians(b.get('ang', 0)) if 'ang' in b else 0.0 for b in big.BUILDINGS for q in b['parts']]
allp = polys + large
tree = STRtree(allp)
d = json.loads((ROOT / 'web/scene.json').read_text(encoding='utf-8'))
road = unary_union([LineString([a, b]).buffer(max(u, v) / 2) for r in d['roads'] for a, b, u, v in zip(r['p'], r['p'][1:], r['ws'], r['ws'][1:])] + [Polygon(r).buffer(0) for r in d['plazas']])
shapely.prepare(road)
limit = Polygon(boundary())
H, W = P.shape
m = Image.new('L', (W, H))
D = ImageDraw.Draw(m)
for g in allp:
    c = np.array(g.exterior.coords)
    D.polygon(list(zip(*im.px(c[:, 0], c[:, 1]))), fill=1)
M = np.asarray(m) > 0
seen = np.kron(im.M[::8, ::8].max(2) > 0, np.ones((8, 8), bool))[:H, :W]
free = ndimage.binary_opening((P > 0.5) & ~M & seen, np.ones((5, 5)))
lab, n = ndimage.label(free)
add = []
for i, sl in enumerate(ndimage.find_objects(lab), 1):
    r, c = np.nonzero(lab[sl] == i)
    if len(r) * im.mpp ** 2 < 9:
        continue
    x, z = im.local(c + sl[1].start + 0.5, r + sl[0].start + 0.5)
    pt = Point(float(x.mean()), float(z.mean()))
    if not limit.contains(pt):
        continue
    k = int(tree.nearest(pt))
    near = allp[k].distance(pt)
    # the direction of the neighbour, or its own if it stands alone
    if near < 25 and k < len(parts):
        a = parts[k]['ang']
    else:
        q = np.cov(np.stack([x, z]))
        w, v = np.linalg.eigh(q)
        a = math.atan2(v[1, 1], v[0, 1])
    u, v = (x * math.cos(a) + z * math.sin(a)), (-x * math.sin(a) + z * math.cos(a))
    lo, hi = np.percentile(u, [1.5, 98.5]), np.percentile(v, [1.5, 98.5])
    L, Wd = lo[1] - lo[0] + im.mpp, hi[1] - hi[0] + im.mpp
    fill = len(r) * im.mpp ** 2 / (L * Wd)
    if min(L, Wd) < 2.2 or fill < 0.55 or L * Wd > 1600:
        continue
    cu, cv = lo.mean(), hi.mean()
    p = dict(x=cu * math.cos(a) - cv * math.sin(a), z=cu * math.sin(a) + cv * math.cos(a), L=L, W=Wd, ang=a, roof=1)
    if Wd > L:
        p.update(L=Wd, W=L, ang=a + math.pi / 2)
    g = B.poly(p)
    if road.intersection(g).area > 0.2 * g.area:
        continue
    E = RR.curves(im, p)[2]
    edge = np.median(E.max(1))                                       # a roof has an edge on every side, a yard has not
    prob = float(P[sl][lab[sl] == i].mean())
    touch = min((allp[int(j)].distance(g) for j in tree.query(g.buffer(1.2))), default=9)
    add.append(dict(x=round(p['x'], 1), z=round(p['z'], 1), L=round(p['L'], 1), W=round(p['W'], 1), ang=round(p['ang'], 4), area=round(g.area), fill=round(fill, 2), prob=round(prob, 2), edge=round(float(edge), 1), touch=round(float(touch), 1)))
drop = []
for i, g in enumerate(polys):
    c = np.array(g.buffer(-0.5).exterior.coords)
    if len(c) < 4 or not limit.contains(g.centroid):
        continue
    px, py = im.px(c[:, 0], c[:, 1])
    x0, y0, x1, y1 = int(px.min()), int(py.min()), int(px.max()) + 2, int(py.max()) + 2
    if x0 < 0 or y0 < 0 or x1 >= W or y1 >= H or not seen[(y0 + y1) // 2, (x0 + x1) // 2]:
        continue
    q = Image.new('L', (x1 - x0, y1 - y0))
    ImageDraw.Draw(q).polygon(list(zip(px - x0, py - y0)), fill=1)
    q = np.asarray(q) > 0
    if not q.any():
        continue
    share = float((P[y0:y1, x0:x1][q] > 0.4).mean())
    if share < 0.35:
        drop.append(dict(i=i, x=round(g.centroid.x, 1), z=round(g.centroid.y, 1), area=round(g.area), share=round(share, 2), hand=int(bool(parts[i].get('hand'))), roof=parts[i]['roof']))
bx0, bz0 = limit.bounds[:2]
cell = lambda q: f"{chr(65 + int((q['x'] - bx0) // 200))}{int((q['z'] - bz0) // 200) + 1}"
for q in add + drop:
    q['cell'] = cell(q)
order = lambda q: (int(q['cell'][1:]), q['cell'][0])
add = sorted([q for q in add if q['prob'] > 0.62 and q['edge'] > 16], key=order)
drop.sort(key=order)
print('proposed parts', len(add), 'area', sum(q['area'] for q in add), '| drawn without a roof in the picture', len(drop), 'area', sum(q['area'] for q in drop))
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'roofs.json').write_text(json.dumps(dict(add=add, drop=drop)))


def sheets(items, name, across=6, down=5, px=330):
    for s in range(0, len(items), across * down):
        sh = Image.new('RGB', (across * px, down * px))
        for k, q in enumerate(items[s:s + across * down]):
            w = max(34, 1.9 * math.sqrt(q['area']) + 14)
            r = w / px
            X, Z = np.meshgrid(q['x'] - w / 2 + (np.arange(px) + .5) * r, q['z'] - w / 2 + (np.arange(px) + .5) * r)
            a = Image.fromarray(np.clip(im.sample(X, Z), 0, 255).astype(np.uint8))
            D = ImageDraw.Draw(a)
            f = lambda g: [((u - q['x'] + w / 2) / r, (v - q['z'] + w / 2) / r) for u, v in g.exterior.coords]
            for j in tree.query(Point(q['x'], q['z']).buffer(w)):
                D.line(f(allp[j]), fill=(0, 255, 255) if j != q.get('i') else (255, 60, 60), width=1 if j != q.get('i') else 2)
            if 'L' in q:
                D.line(f(B.poly(q)), fill=(255, 235, 0), width=2)
            D.rectangle([0, 0, 116, 13], fill=(0, 0, 0))
            D.text((3, 1), f"{s + k}  {q['cell']}  {q['area']} m2", fill=(255, 255, 255))
            sh.paste(a, (k % across * px, k // across * px))
        sh.save(OUT / f'{name}{s // (across * down):02d}.png')


sheets(add, 'add')
sheets(drop, 'drop')
