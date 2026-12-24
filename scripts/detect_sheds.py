"""Find the buildings the automatic footprints missed (mostly sheds and annexes) and write data/sheds.json.

A small U-Net is trained on the village's own picture: the March 2023 satellite reference as input, the
OpenStreetMap + Microsoft outlines as answers. Those answers are incomplete, so after a first round the pixels
the network is sure about but that carry no outline are left out of the second round instead of being taught
as "not a building". One block of the village is held out to measure how well it finds known buildings.

Needs PyTorch with CUDA, torchvision and scipy (not part of the map's normal build), and the ImageNet weights
of ResNet-34 (https://download.pytorch.org/models/resnet34-b627a593.pth):

  python -I -X utf8 scripts/detect_sheds.py resnet34.pth [--preview out_dir]
"""
import argparse, json, math, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
import torchvision
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import Polygon, LineString, MultiPoint, Point, box
from shapely.ops import unary_union
from shapely.strtree import STRtree
import shapely

from common import *
from z18 import Imagery
import buildings as B
import big_buildings

ap = argparse.ArgumentParser()
ap.add_argument('weights')
ap.add_argument('--preview', help='folder for overlay pictures of the finds')
ap.add_argument('--iters', type=int, default=3500)
args = ap.parse_args()
torch.manual_seed(1)
rng = np.random.default_rng(1)
dev = 'cuda'
CROP, UP = 128, 2                       # pixels of the mosaic per sample, upscaling before the network
HOLD = (900.0, 1700.0)                  # local z of the strip never trained on

# ---------------------------------------------------------------- picture, answers, where to learn
im = Imagery('data/imagery/wayback2023')
H, W = im.M.shape[:2]
ntags, ways = load_osm()
known = B.footprints(ways) + [Polygon(big_buildings.corners(e, p)) for e in big_buildings.BUILDINGS for p in e['parts']]


def to_px(coords):
    x, y = im.px(*np.asarray(coords).T)
    return list(zip(x.tolist(), y.tolist()))


fill, edge = Image.new('L', (W, H)), Image.new('L', (W, H))
for g in known:
    ring = to_px(g.exterior.coords)
    ImageDraw.Draw(fill).polygon(ring, fill=1)
    ImageDraw.Draw(edge).line(ring, fill=1, width=3)
area = Polygon(boundary()).buffer(120)
inside = Image.new('L', (W, H))
ImageDraw.Draw(inside).polygon(to_px(area.exterior.coords), fill=1)
valid = np.array(inside) & (im.M.max(2) > 0)
labels = np.stack([np.array(fill), np.array(edge)])
train_w = valid.copy()
hy = [int(im.px(0.0, z)[1]) for z in HOLD]
train_w[hy[0]:hy[1]] = 0
del fill, edge, inside

centres = np.array([to_px([(g.centroid.x, g.centroid.y)])[0] for g in known if area.contains(g.centroid)])
centres = centres[(centres[:, 1] < hy[0] - CROP / 2) | (centres[:, 1] > hy[1] + CROP / 2)]
vy, vx = np.nonzero(train_w[::16, ::16])
spots = np.stack([vx, vy], 1) * 16

images = torch.from_numpy(im.M).permute(2, 0, 1).to(dev)            # 3 x H x W, bytes
answers = torch.from_numpy(labels).to(dev)
weights = torch.from_numpy(train_w).to(dev)
MEAN = torch.tensor([0.485, 0.456, 0.406], device=dev)[:, None, None]
STD = torch.tensor([0.229, 0.224, 0.225], device=dev)[:, None, None]


def batch(n):
    """Random crops, rotated, scaled, flipped and recoloured."""
    near = centres[rng.integers(0, len(centres), n * 3 // 4)] + rng.uniform(-50, 50, (n * 3 // 4, 2))
    any_ = spots[rng.integers(0, len(spots), n - len(near))]
    c = np.concatenate([near, any_])
    big = CROP * 2
    xs = np.clip(c[:, 0].astype(int) - big // 2, 0, W - big)
    ys = np.clip(c[:, 1].astype(int) - big // 2, 0, H - big)
    img = torch.stack([images[:, y:y + big, x:x + big] for x, y in zip(xs, ys)]).float() / 255
    lab = torch.stack([torch.cat([answers[:, y:y + big, x:x + big], weights[None, y:y + big, x:x + big]])
                       for x, y in zip(xs, ys)]).float()
    ang = rng.uniform(0, 2 * math.pi, n)
    scale = rng.uniform(0.85, 1.18, n) * 0.5                        # the middle half of the big crop
    flip = rng.choice([-1.0, 1.0], n)
    theta = torch.tensor(np.stack([np.stack([np.cos(ang) * scale * flip, -np.sin(ang) * scale, np.zeros(n)], 1),
                                   np.stack([np.sin(ang) * scale * flip, np.cos(ang) * scale, np.zeros(n)], 1)], 1),
                         dtype=torch.float32, device=dev)
    grid = F.affine_grid(theta, (n, 1, CROP * UP, CROP * UP), align_corners=False)
    img = F.grid_sample(img, grid, mode='bilinear', padding_mode='reflection', align_corners=False)
    lab = F.grid_sample(lab, grid, mode='bilinear', padding_mode='reflection', align_corners=False)
    gain = torch.empty(n, 1, 1, 1, device=dev).uniform_(0.75, 1.25)
    tint = torch.empty(n, 3, 1, 1, device=dev).uniform_(0.92, 1.08)
    img = (img * gain * tint).clamp(0, 1)
    soft = torch.rand(n, device=dev) < 0.3
    img[soft] = F.avg_pool2d(img[soft], 3, 1, 1)
    return (img - MEAN) / STD, lab[:, :2], lab[:, 2:]


class Up(nn.Module):
    def __init__(self, cin, skip, cout):
        super().__init__()
        self.net = nn.Sequential(nn.Conv2d(cin + skip, cout, 3, 1, 1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(),
                                 nn.Conv2d(cout, cout, 3, 1, 1, bias=False), nn.BatchNorm2d(cout), nn.ReLU())

    def forward(self, x, skip):
        x = F.interpolate(x, size=skip.shape[-2:], mode='bilinear', align_corners=False)
        return self.net(torch.cat([x, skip], 1))


class UNet(nn.Module):
    def __init__(self):
        super().__init__()
        r = torchvision.models.resnet34()
        r.load_state_dict(torch.load(args.weights, weights_only=True))
        self.stem = nn.Sequential(r.conv1, r.bn1, r.relu)
        self.pool, self.l1, self.l2, self.l3, self.l4 = r.maxpool, r.layer1, r.layer2, r.layer3, r.layer4
        self.u3, self.u2, self.u1, self.u0 = Up(512, 256, 256), Up(256, 128, 128), Up(128, 64, 64), Up(64, 64, 48)
        self.head = nn.Conv2d(48, 2, 3, 1, 1)

    def forward(self, x):
        c0 = self.stem(x)
        c1 = self.l1(self.pool(c0))
        c2 = self.l2(c1)
        c3 = self.l3(c2)
        c4 = self.l4(c3)
        y = self.u0(self.u1(self.u2(self.u3(c4, c3), c2), c1), c0)
        return F.interpolate(self.head(y), size=x.shape[-2:], mode='bilinear', align_corners=False)


def train(name):
    net = UNet().to(dev)
    opt = torch.optim.AdamW(net.parameters(), lr=4e-4, weight_decay=0.02)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 6e-4, total_steps=args.iters, pct_start=0.1)
    scaler = torch.amp.GradScaler('cuda')
    net.train()
    t, total = time.time(), 0
    for i in range(args.iters):
        x, y, w = batch(16)
        with torch.autocast('cuda', dtype=torch.float16):
            out = net(x)
        out = out.float()
        bce = (F.binary_cross_entropy_with_logits(out, y, reduction='none') * w).sum() / w.sum().clamp(1) / 2
        p = torch.sigmoid(out[:, :1]) * w
        dice = 1 - (2 * (p * y[:, :1]).sum() + 1) / (p.sum() + (y[:, :1] * w).sum() + 1)
        loss = bce + 0.5 * dice
        opt.zero_grad()
        scaler.scale(loss).backward()
        scaler.step(opt)
        scaler.update()
        sched.step()
        total += loss.item()
        if (i + 1) % 500 == 0:
            print(f'{name} {i + 1}: loss {total / 500:.3f}, {time.time() - t:.0f} s', flush=True)
            total = 0
    return net.eval()


@torch.no_grad()
def predict(net):
    """Probability of building and of outline over the whole mosaic, overlapping tiles, four flips."""
    size, step = 192, 128
    out = torch.zeros(2, H, W)
    count = torch.zeros(H, W)
    ramp = torch.hann_window(size + 2, periodic=False)[1:-1]
    win = (ramp[:, None] * ramp[None, :]).clamp(1e-3)
    todo = [(x, y) for y in range(0, H - size + step, step) for x in range(0, W - size + step, step)]
    todo = [(min(x, W - size), min(y, H - size)) for x, y in todo]
    todo = [(x, y) for x, y in todo if valid[y:y + size, x:x + size].any()]
    for k in range(0, len(todo), 12):
        part = todo[k:k + 12]
        x = torch.stack([images[:, b:b + size, a:a + size] for a, b in part]).float() / 255
        x = (F.interpolate(x, scale_factor=UP, mode='bilinear', align_corners=False) - MEAN) / STD
        p = 0
        for dims in ((), (2,), (3,), (2, 3)):
            with torch.autocast('cuda', dtype=torch.float16):
                q = net(x.flip(dims))
            p = p + torch.sigmoid(q.float()).flip(dims) / 4
        p = F.avg_pool2d(p, UP).cpu()
        for (a, b), q in zip(part, p):
            out[:, b:b + size, a:a + size] += q * win
            count[b:b + size, a:a + size] += win
    return (out / count.clamp(1e-6)).numpy()


def outlines(prob):
    """Rectangles around the connected patches of the probability map."""
    core = (prob[0] > 0.5) & (prob[1] < 0.55) & (valid > 0)
    lab, n = ndimage.label(core)
    found = []
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        part = lab[sl] == i
        if part.sum() < 25:
            continue
        ys, xs = np.nonzero(ndimage.binary_dilation(np.pad(part, 2), iterations=1))
        xs, ys = xs + sl[1].start - 2, ys + sl[0].start - 2
        x, z = im.local(xs + 0.5, ys + 0.5)
        rect = MultiPoint(np.stack([x, z], 1)).convex_hull.minimum_rotated_rectangle
        if rect.geom_type != 'Polygon':
            continue
        fill_ = part.sum() * im.mpp ** 2 / rect.area
        score = float(prob[0][sl][part].mean())
        found.append((rect, fill_, score))
    return found


def holdout(found):
    """Share of the known buildings in the held-out strip that are found, and of the finds that are known."""
    strip = box(X0, HOLD[0], X1, HOLD[1]).intersection(area)
    truth = [g for g in known if strip.contains(g.centroid) and g.area > 30]
    mine = [r for r, _, _ in found if strip.contains(r.centroid) and r.area > 30]
    ft, mt = STRtree([r for r, _, _ in found]), STRtree(known)
    rec = sum(any(found[k][0].intersection(g).area > 0.4 * g.area for k in ft.query(g)) for g in truth)
    pre = sum(any(known[k].intersection(r).area > 0.3 * r.area for k in mt.query(r)) for r in mine)
    return f'held-out strip: finds {rec}/{len(truth)} known buildings; {pre}/{len(mine)} of its finds are known'


net = train('round 1')
prob = predict(net)
print('round 1', holdout(outlines(prob)), flush=True)
unsure = (prob[0] > 0.4) & (labels[0] == 0)
unsure = ndimage.binary_dilation(unsure, iterations=2) & (labels[0] == 0)
print('left out as possibly unlabelled:', int((unsure & (valid > 0)).sum()), 'pixels', flush=True)
weights.copy_(torch.from_numpy((train_w & ~unsure).astype(train_w.dtype)).to(dev))
net = train('round 2')
prob = predict(net)
found = outlines(prob)
print('round 2', holdout(found), flush=True)

# ---------------------------------------------------------------- keep only the new ones that make sense
tree = STRtree(known)
measured = json.loads((ROOT / 'data/roads_measured.json').read_text(encoding='utf-8'))
road = unary_union([LineString(np.array(r['p'])[:, :2]).buffer(float(np.median(np.array(r['p'])[:, 2])) / 2 + 1.0)
                    for r in measured.values() if len(r['p']) > 1])
water = unary_union([Polygon(p).buffer(3) for _, t, p in ways if t.get('natural') == 'water' and len(p) > 3]
                    + [LineString(p).buffer(10) for _, t, p in ways if t.get('waterway') in ('river', 'stream')]
                    + [Polygon(p) for _, t, p in ways if t.get('leisure') in ('pitch', 'stadium') and len(p) > 3])
shapely.prepare(road)
shapely.prepare(water)
limit = Polygon(boundary()).buffer(40)
new = []
for rect, fill_, score in found:
    c = list(rect.exterior.coords)
    a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    long_, short = max(a, b), min(a, b)
    if not (11 <= rect.area <= 320 and short >= 2.4 and long_ <= 34 and fill_ >= 0.62 and score >= 0.66):
        continue
    if not limit.contains(rect.centroid) or road.intersects(rect) or water.intersects(rect):
        continue
    if any(known[k].distance(rect) < 0.3 or known[k].intersection(rect).area > 0.1 * rect.area
           for k in tree.query(rect.buffer(0.5))):
        continue
    # a shed belongs to a household: there is a known building within reach
    if not len(tree.query(rect.centroid.buffer(35), predicate='intersects')):
        continue
    new.append((rect, score))
rings = [[[round(float(v), 6) for v in latlon(x, z)] for x, z in r.exterior.coords[:4]] for r, _ in new]
(ROOT / 'data/sheds.json').write_text(json.dumps(rings, separators=(',', ':')), encoding='utf-8')
print('new buildings', len(new), 'median area', round(float(np.median([r.area for r, _ in new])), 1), 'm2')

Image.fromarray((prob[0] * 255).astype(np.uint8)).save(ROOT / 'data/roof_prob.png')  # for fit_buildings.py

if args.preview:
    out = Path(args.preview)
    out.mkdir(parents=True, exist_ok=True)
    spots_ = [new[i][0].centroid for i in rng.choice(len(new), min(8, len(new)), replace=False)]
    for n, c in enumerate(spots_):
        half = 55
        X, Z = np.meshgrid(np.linspace(c.x - half, c.x + half, 700), np.linspace(c.y - half, c.y + half, 700))
        pic = Image.fromarray(np.clip(im.sample(X, Z), 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(pic)
        view = box(c.x - half, c.y - half, c.x + half, c.y + half)
        P = lambda g: [((x - c.x + half) * 700 / (2 * half), (z - c.y + half) * 700 / (2 * half)) for x, z in g.exterior.coords]
        for g in known:
            if g.intersects(view):
                d.line(P(g), fill=(0, 255, 255), width=2)
        for g, _ in new:
            if g.intersects(view):
                d.line(P(g), fill=(255, 40, 40), width=3)
        pic.save(out / f'found{n}.png')
