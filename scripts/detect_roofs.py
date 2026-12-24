"""Trace every roof as a rectangle with its ridge on the satellite reference; writes data/roofs_net.json.

A U-Net (ResNet-34) says for every spot whether it lies on a roof and, if so, how far away the four eaves are, how the
roof is turned, whether the ridge runs along or across, and whether it has two slopes, four or one. The spots of one
roof then vote for its outline. It learns in two steps: from the automatic outlines of the map (thousands, but a metre
or two off), then from data/roof_traces.json: 427 roofs traced by hand in 62 windows, none inside a control window. The March 2024
picture (no leaves) is given as a second view, shifted back by the lean of its roofs. The control sample
data/audit/control_buildings.json is never read here.

Needs PyTorch with CUDA and torchvision, and the ImageNet weights of ResNet-34 (see detect_sheds.py):
  python -I -X utf8 scripts/detect_roofs.py resnet34.pth [--dev 28,29,...] [--scene web/scene.json] [--out FILE]
How data/roofs_net.json was made (about 80 minutes on an RTX 3060; "scene.json" with the outlines before this script):
  detect_roofs.py resnet34.pth --iters 3500,3000 --dev 28,29,30,31,32,33 --save a.pt
  detect_roofs.py resnet34.pth --start a.pt.first --iters 0,5000 --seed 2 --train-only --save b.pt
  detect_roofs.py resnet34.pth --start b.pt --only24 --iters 0,3500 --seed 5 --train-only --save c.pt
  detect_roofs.py resnet34.pth --start a.pt,b.pt --second c.pt --predict-only
then fit_buildings.py and build.py. "The first picture" is that of 29 April 2018 (Wayback release of March 2023).
--dev keeps those windows out of the training and prints how well their roofs are found."""
import argparse, json, math, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
import torchvision
from PIL import Image
from shapely.geometry import Polygon, Point
from shapely.strtree import STRtree
import shapely
from common import *
from z18 import Imagery

ap = argparse.ArgumentParser()
ap.add_argument('weights')
ap.add_argument('--dev', default='')
ap.add_argument('--scene', default=str(ROOT / 'web/scene.json'), help='outlines to start learning from')
ap.add_argument('--start', help='network to continue from instead of the first step; with --predict-only several, comma between: their answers are averaged')
ap.add_argument('--only24', action='store_true', help='learn and answer from the 2024 picture alone (what stands there now), placed as on the first picture')
ap.add_argument('--save', help='where to keep the network')
ap.add_argument('--out', default=str(ROOT / 'data/roofs_net.json'))
ap.add_argument('--iters', default='5000,4000')
ap.add_argument('--seed', type=int, default=1)
ap.add_argument('--predict-only', action='store_true')
ap.add_argument('--train-only', action='store_true')
ap.add_argument('--second', help='network trained with --only24: adds to every roof how surely it still stands in 2024, and the roofs new since then')
ap.add_argument('--maps', help='keep the raw answers: start of the file names')
args = ap.parse_args()
torch.manual_seed(args.seed)
rng = np.random.default_rng(args.seed)
dev = 'cuda'
Image.MAX_IMAGE_PIXELS = None
UP, OUT = 3, 2                                  # network pixels per picture pixel; output is OUT times coarser
CROP = 144                                      # picture pixels (59 m)
LEAN = (0.8, 2.8)                               # metres by which roofs of the 2024 picture lie off those of 2023

im = Imagery('data/imagery/wayback2023')
H, W = im.M.shape[:2]
new = Imagery()
yy, xx = np.meshgrid(np.arange(H) + 0.5, np.arange(W) + 0.5, indexing='ij')
second = np.zeros_like(im.M)
for r in range(0, H, 512):                      # the second picture on the grid of the first
    X, Z = im.local(xx[r:r + 512], yy[r:r + 512])
    second[r:r + 512] = np.clip(new.sample(X + LEAN[0], Z + LEAN[1]), 0, 255)
del xx, yy, new
images = torch.from_numpy(np.concatenate([im.M, second], -1)).permute(2, 0, 1).to(dev)
MPP = im.mpp
area = Polygon(boundary()).buffer(60)


def to_rect(ring, ridge_first=True, kind=-1, weight=1.0):
    """ring in local metres, first edge along the ridge -> cx, cy, half sizes a (axis nearest to east) and b, turn, ridge across?, kind, weight"""
    x, y = im.px(*np.array(ring[:4], float).T)
    c = np.stack([x, y], 1)
    m = c.mean(0)
    u = (c[1] - c[0] + c[2] - c[3]) / 2
    v = (c[3] - c[0] + c[2] - c[1]) / 2
    lu, lv, ang = np.hypot(*u) / 2, np.hypot(*v) / 2, math.atan2(u[1], u[0])
    if kind == 1 and lv > lu * 1.1:             # one slope: the long way counts as the ridge
        lu, lv, ang = lv, lu, ang + math.pi / 2
    k = round(ang / (math.pi / 2))
    ang -= k * math.pi / 2
    a, b = (lu, lv) if k % 2 == 0 else (lv, lu)
    return [m[0], m[1], a, b, ang, float(k % 2), kind, weight]


KIND = {'gable': 0, 'mono': 1, 'hip': 2}
scene = json.loads(Path(args.scene).read_text(encoding='utf-8'))
rough = []
for x, z, L, Wd, a, *_ in scene['buildings']:
    c, s = math.cos(a), math.sin(a)
    rough.append([(x + u * (L / 2 + .3) * c - v * (Wd / 2 + .3) * s, z + u * (L / 2 + .3) * s + v * (Wd / 2 + .3) * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
for e in scene['big']:
    for p in e['parts']:
        c, s = math.cos(p['ang']), math.sin(p['ang'])
        rough.append([(p['x'] + u * p['L'] / 2 * c - v * p['W'] / 2 * s, p['z'] + u * p['L'] / 2 * s + v * p['W'] / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
rough = torch.tensor([to_rect(r) for r in rough], dtype=torch.float32)
windows = json.loads((ROOT / 'data/roof_traces.json').read_text())
held = {int(v) for v in args.dev.split(',') if v}
fine, valid = [], np.zeros((H, W), np.uint8)
spots = []
for n, w in enumerate(windows):
    if n in held:
        continue
    fine += [to_rect(r['ring'], kind=KIND[r['type']]) for r in w['roofs']]
    x0, y0 = im.px(w['x'] - w['half'], w['z'] - w['half'])
    x1, y1 = im.px(w['x'] + w['half'], w['z'] + w['half'])
    valid[int(y0):int(y1), int(x0):int(x1)] = 1
    for a, b, c, d in w['ignore']:
        (i0, j0), (i1, j1) = im.px(a, b), im.px(c, d)
        valid[max(int(j0), 0):int(j1) + 1, max(int(i0), 0):int(i1) + 1] = 0
    spots.append((x0, y0, x1, y1))
fine = torch.tensor(fine, dtype=torch.float32)
print('rough outlines', len(rough), 'traced', len(fine), flush=True)

# first step: roofs that carry no outline are left out instead of being taught as "no roof"
from PIL import ImageDraw
prob_old = np.asarray(Image.open(ROOT / 'data/roof_prob.png'))
mask = Image.new('L', (W, H))
dr = ImageDraw.Draw(mask)
for cx, cy, a, b, t, *_ in rough.tolist():
    c, s = math.cos(t), math.sin(t)
    dr.polygon([(cx + u * a * c - v * b * s, cy + u * a * s + v * b * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], fill=1)
inside = Image.new('L', (W, H))
ImageDraw.Draw(inside).polygon(list(zip(*[v.tolist() for v in im.px(*np.array(area.exterior.coords).T)])), fill=1)
seen = (np.asarray(inside) > 0) & (im.M.max(2) > 0)
maybe = (prob_old > 90) | (np.asarray(mask) > 0)          # where anything like a roof was ever suspected
valid0 = (seen & ~((prob_old > 90) & (np.asarray(mask) == 0))).astype(np.uint8)
MASKS = [torch.from_numpy(valid0).to(dev), torch.from_numpy(valid).to(dev)]
SETS = [rough.to(dev), fine.to(dev)]
MEAN = torch.tensor([0.485, 0.456, 0.406] * 2, device=dev)[:, None, None]
STD = torch.tensor([0.229, 0.224, 0.225] * 2, device=dev)[:, None, None]
N = CROP * UP // OUT
base = F.affine_grid(torch.eye(2, 3)[None], (1, 1, N, N), align_corners=False)[0].to(dev) * CROP / 2        # output cells, picture pixels from the middle


def targets(sets, centre, ang, scale, flip):
    """maps for one crop: a cell at offset p (network frame) sees the picture at centre + R(ang) * scale * p, mirrored when flip is -1"""
    d = sets[:, :2] - centre
    near = d.abs().amax(1) < CROP
    r = sets[near]
    d = d[near]
    c, s = math.cos(ang), math.sin(ang)
    px = (d[:, 0] * c + d[:, 1] * s) / scale * flip
    py = (-d[:, 0] * s + d[:, 1] * c) / scale
    a, b = r[:, 2] / scale, r[:, 3] / scale
    turn = (r[:, 4] - ang) * flip
    across = r[:, 5]
    k = torch.round(turn / (math.pi / 2))
    turn = turn - k * math.pi / 2
    odd = (k.abs() % 2) > 0
    a, b = torch.where(odd, b, a), torch.where(odd, a, b)
    across = torch.where(odd, 1 - across, across)
    out = torch.zeros(9, N, N, device=dev)      # inside, centre-ness, 4 distances (m), turn, across, kind
    out[8] = -1
    if len(r):
        gx, gy = base[..., 0][None] - px[:, None, None], base[..., 1][None] - py[:, None, None]
        ct, st = torch.cos(turn)[:, None, None], torch.sin(turn)[:, None, None]
        u, v = gx * ct + gy * st, -gx * st + gy * ct
        A, B = a[:, None, None], b[:, None, None]
        m = torch.minimum(1 - u.abs() / A, 1 - v.abs() / B)
        best, which = m.max(0)
        g = which.flatten()
        take = lambda q: q.flatten(1).gather(0, g[None]).view(N, N)
        lr = torch.stack([take(A - u), take(A + u), take(B - v), take(B + v)])    # to the +u, -u, +v, -v eaves
        ok = best > 0
        lr = lr.clamp(min=1e-3)
        out[0] = ok
        out[1] = torch.where(ok, torch.sqrt((torch.minimum(lr[0], lr[1]) / torch.maximum(lr[0], lr[1])) * (torch.minimum(lr[2], lr[3]) / torch.maximum(lr[2], lr[3]))), 0.)
        out[2:6] = lr * MPP * scale * ok
        out[6] = turn[which] * ok
        out[7] = across[which]
        out[8] = torch.where(ok, r[:, 6][which], torch.tensor(-1., device=dev))
    return out


near_rough = rough[:, :2].numpy()


def batch(n, step):
    imgs, tg, ws = [], [], []
    thetas, big = [], []
    for _ in range(n):
        if step == 0 or rng.random() < 0.12:
            q = 0
            c = near_rough[rng.integers(len(near_rough))] + rng.uniform(-60, 60, 2)
        else:
            q = 1
            x0, y0, x1, y1 = spots[rng.integers(len(spots))]
            c = np.array([rng.uniform(x0 + 30, x1 - 30), rng.uniform(y0 + 30, y1 - 30)])
        ang, scale, flip = rng.uniform(-0.4, 0.4), rng.uniform(0.82, 1.2), rng.choice([-1.0, 1.0])
        R = 128
        x, y = int(np.clip(c[0], R, W - R)), int(np.clip(c[1], R, H - R))
        cc = torch.tensor([float(x), float(y)], device=dev)
        big.append(torch.cat([images[:, y - R:y + R, x - R:x + R].float() / 255, MASKS[q][None, y - R:y + R, x - R:x + R].float()]))
        k = CROP / 2 / R * scale
        ca, sa = math.cos(ang), math.sin(ang)
        thetas.append([[ca * k * flip, -sa * k, 0], [sa * k * flip, ca * k, 0]])
        tg.append((targets(SETS[q], cc, ang, scale, flip), q))
    x = torch.stack(big)
    grid = F.affine_grid(torch.tensor(thetas, dtype=torch.float32, device=dev), (n, 1, CROP * UP, CROP * UP), align_corners=False)
    x = F.grid_sample(x, grid, mode='bilinear', padding_mode='zeros', align_corners=False)
    img, w = x[:, :6], F.avg_pool2d(x[:, 6:], OUT) > 0.6
    for k in (slice(0, 3), slice(3, 6)):
        gain = torch.empty(n, 1, 1, 1, device=dev).uniform_(0.75, 1.3)
        tint = torch.empty(n, 3, 1, 1, device=dev).uniform_(0.92, 1.08)
        m = img[:, k].mean((1, 2, 3), keepdim=True)
        img[:, k] = ((img[:, k] - m) * torch.empty(n, 1, 1, 1, device=dev).uniform_(0.8, 1.25) + m) * gain * tint
    img = img.clamp(0, 1)
    drop = torch.rand(n, device=dev) < (0 if args.only24 else 0.25)
    img[drop, 3:] = 0
    if args.only24:
        img[:, :3] = 0
    t = torch.stack([a for a, _ in tg])
    w = w[:, 0] | ((t[:, 0] > 0) & torch.tensor([q == 1 for _, q in tg], device=dev)[:, None, None])           # traced roofs count even inside an ignored box
    return (img - MEAN) / STD, t, w.float(), torch.tensor([float(q) for _, q in tg], device=dev)


class Up(nn.Module):
    def __init__(self, cin, skip, cout):
        super().__init__()
        self.net = nn.Sequential(nn.Conv2d(cin + skip, cout, 3, 1, 1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(),
                                 nn.Conv2d(cout, cout, 3, 1, 1, bias=False), nn.BatchNorm2d(cout), nn.ReLU())

    def forward(self, x, skip):
        return self.net(torch.cat([F.interpolate(x, size=skip.shape[-2:], mode='bilinear', align_corners=False), skip], 1))


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        r = torchvision.models.resnet34()
        r.load_state_dict(torch.load(args.weights, weights_only=True))
        first = nn.Conv2d(6, 64, 7, 2, 3, bias=False)
        first.weight.data = torch.cat([r.conv1.weight.data * 0.7, r.conv1.weight.data * 0.3], 1)
        self.stem = nn.Sequential(first, r.bn1, r.relu)
        self.pool, self.l1, self.l2, self.l3, self.l4 = r.maxpool, r.layer1, r.layer2, r.layer3, r.layer4
        self.u3, self.u2, self.u1, self.u0 = Up(512, 256, 256), Up(256, 128, 128), Up(128, 64, 96), Up(96, 64, 96)
        self.tail = nn.Sequential(nn.Conv2d(96, 96, 3, 1, 2, 2), nn.ReLU(), nn.Conv2d(96, 96, 3, 1, 4, 4), nn.ReLU(), nn.Dropout2d(0.1))
        self.head = nn.Conv2d(192, 11, 1)       # inside, centre-ness, 4 distances, turn, across, 3 kinds

    def forward(self, x):
        c0 = self.stem(x)
        c1 = self.l1(self.pool(c0))
        c2 = self.l2(c1)
        c3 = self.l3(c2)
        c4 = self.l4(c3)
        y = self.u0(self.u1(self.u2(self.u3(c4, c3), c2), c1), c0)
        y = self.head(torch.cat([y, self.tail(y)], 1)).float()
        return torch.cat([y[:, :2], torch.exp((y[:, 2:6] * 0.5 + 1.2).clamp(-4, 4.5)), torch.tanh(y[:, 6:7]) * 0.87, y[:, 7:]], 1)


def loss_of(o, t, w, q):
    ins = t[:, 0] * w
    bce = (F.binary_cross_entropy_with_logits(o[:, 0], t[:, 0], reduction='none') * w).sum() / w.sum().clamp(1)
    p = torch.sigmoid(o[:, 0]) * w
    dice = 1 - (2 * (p * t[:, 0]).sum() + 1) / (p.sum() + ins.sum() + 1)
    n = ins.sum().clamp(1)
    ctr = (F.binary_cross_entropy_with_logits(o[:, 1], t[:, 1], reduction='none') * ins).sum() / n
    a, b = o[:, 2:6], t[:, 2:6]
    inter = (torch.minimum(a[:, 0], b[:, 0]) + torch.minimum(a[:, 1], b[:, 1])) * (torch.minimum(a[:, 2], b[:, 2]) + torch.minimum(a[:, 3], b[:, 3]))
    union = (a[:, 0] + a[:, 1]) * (a[:, 2] + a[:, 3]) + (b[:, 0] + b[:, 1]) * (b[:, 2] + b[:, 3]) - inter
    iou = (-torch.log((inter + 0.5) / (union + 0.5)) * ins).sum() / n
    near = torch.exp(-b / 6)                    # a spot knows best about the eaves close to it
    l1 = (F.smooth_l1_loss(a, b, reduction='none', beta=0.5) * near * ins[:, None]).sum() / n / 4
    turn = (F.smooth_l1_loss(o[:, 6] * 10, t[:, 6] * 10, reduction='none') * ins).sum() / n
    across = (F.binary_cross_entropy_with_logits(o[:, 7], t[:, 7], reduction='none') * ins).sum() / n
    kw = ins * (t[:, 8] >= 0)
    kind = (F.cross_entropy(o[:, 8:11], t[:, 8].clamp(min=0).long(), reduction='none') * kw).sum() / kw.sum().clamp(1)
    return bce + 0.5 * dice + 0.3 * ctr + iou + 0.5 * l1 + 0.5 * turn + 0.2 * across + 0.2 * kind, (bce.item(), iou.item(), l1.item(), turn.item())


def train(net, step, iters, lr):
    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=0.03)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=iters, pct_start=0.1)
    scaler = torch.amp.GradScaler('cuda')
    avg = torch.optim.swa_utils.AveragedModel(net, multi_avg_fn=torch.optim.swa_utils.get_ema_multi_avg_fn(0.998), use_buffers=True)
    net.train()
    t0, tot = time.time(), np.zeros(5)
    for i in range(iters):
        x, t, w, q = batch(10, step)
        with torch.autocast('cuda', dtype=torch.float16):
            o = net(x)
        l, parts = loss_of(o, t, w, q)
        opt.zero_grad()
        scaler.scale(l).backward()
        scaler.unscale_(opt)
        nn.utils.clip_grad_norm_(net.parameters(), 5)
        scaler.step(opt)
        scaler.update()
        sched.step()
        avg.update_parameters(net)
        tot += [l.item(), *parts]
        if (i + 1) % 500 == 0:
            print(f'step {step} {i + 1}: loss, roof, overlap, eaves, turn', (tot / 500).round(3), f'{time.time() - t0:.0f} s', flush=True)
            tot[:] = 0
    return avg.module


@torch.no_grad()
def predict(net, only=None):
    """Answers over the whole mosaic, one cell for 2 x 2 picture pixels."""
    net.eval()
    size, step = 320, 272
    k = 0.5
    HH, WW = int(H * k), int(W * k)
    ramp = torch.hann_window(int(size * k) + 2, periodic=False)[1:-1]
    win = (ramp[:, None] * ramp[None]).clamp(1e-3)
    full = np.zeros((11, HH, WW), np.float32)
    cnt = np.zeros((HH, WW), np.float32)
    todo = [(min(x, W - size), min(y, H - size)) for y in range(0, H - size + step, step) for x in range(0, W - size + step, step)]
    todo = [(x // 2 * 2, y // 2 * 2) for x, y in todo]
    if only:                                    # just the held-out windows
        boxes = [(*im.px(windows[n]['x'] - 50, windows[n]['z'] - 50), *im.px(windows[n]['x'] + 50, windows[n]['z'] + 50)) for n in only]
        todo = [(x, y) for x, y in todo if any(x < d and x + size > a and y < e and y + size > b for a, b, d, e in boxes)]
    else:
        todo = [(x, y) for x, y in todo if (maybe[y:y + size:2, x:x + size:2] & seen[y:y + size:2, x:x + size:2]).any()]
    for j in range(0, len(todo), 4):
        part = todo[j:j + 4]
        x = torch.stack([images[:, b:b + size, a:a + size] for a, b in part]).float() / 255
        if args.only24:
            x[:, :3] = 0
        x = F.interpolate(x, scale_factor=UP, mode='bilinear', align_corners=False)
        s = 0
        for flip in (False, True):
            v = ((x.flip(3) if flip else x) - MEAN) / STD
            with torch.autocast('cuda', dtype=torch.float16):
                o = net(v)
            o = torch.cat([torch.sigmoid(o[:, :2]), o[:, 2:7], torch.sigmoid(o[:, 7:8]), torch.softmax(o[:, 8:11], 1)], 1)
            if flip:
                o = o.flip(3)
                o = torch.cat([o[:, :2], o[:, 3:4], o[:, 2:3], o[:, 4:6], -o[:, 6:7], o[:, 7:]], 1)
            s = s + F.avg_pool2d(o, 3) / 2
        s = (s.cpu() * win).numpy()
        for (a, b), q in zip(part, s):
            a, b, n = int(a * k), int(b * k), q.shape[-1]
            full[:, b:b + n, a:a + n] += q
            cnt[b:b + n, a:a + n] += win.numpy()
    return full / np.maximum(cnt, 1e-6)


def decode(P, thr=0.4, area=area):
    """Spots of a roof vote for its outline -> list of dict(x, z, L, W, ang (ridge), score, kind probabilities)."""
    k = 0.5
    j, i = np.nonzero(P[0] > thr)
    q = P[:, j, i]
    x, z = im.local((i + 0.5) / k, (j + 0.5) / k)
    good = shapely.contains_xy(area, x, z)
    q, x, z = q[:, good], x[good], z[good]
    sc = q[0] * np.sqrt(q[1])
    c, n = np.cos(q[6]), np.sin(q[6])
    r, l, d, u = q[2:6]
    corner = lambda a, b: np.stack([x + a * c - b * n, z + a * n + b * c], -1)
    polys = shapely.polygons(np.stack([corner(-l, -u), corner(r, -u), corner(r, d), corner(-l, d)], 1))
    areas = shapely.area(polys)
    order = np.argsort(-sc)
    alive = np.ones(len(sc), bool)
    tree = STRtree(polys)
    pts = shapely.points(x, z)
    spots_ = STRtree(pts)
    found = []
    for o in order:
        if not alive[o]:
            continue
        near = tree.query(pts[o], predicate='intersects')
        near = near[alive[near]]
        inter = shapely.area(shapely.intersection(polys[near], polys[o]))
        iou = inter / (areas[near] + areas[o] - inter)
        g = near[iou > 0.5]
        if len(g) < 4:
            alive[o] = False
            continue
        w = sc[g] ** 2
        t = float((q[6, g] * w).sum() / w.sum())
        ct, st = math.cos(t), math.sin(t)
        # every side is placed by the spots, the nearer the heavier
        U, V = x[g] * ct + z[g] * st, -x[g] * st + z[g] * ct
        side = lambda pos, dist: float((pos * w * np.exp(-dist / 5)).sum() / (w * np.exp(-dist / 5)).sum())
        u1, u0 = side(U + q[2, g], q[2, g]), side(U - q[3, g], q[3, g])
        v1, v0 = side(V + q[4, g], q[4, g]), side(V - q[5, g], q[5, g])
        poly = Polygon([(a * ct - b * st, a * st + b * ct) for a, b in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])
        cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
        across = float((q[7, g] * w).sum() / w.sum())
        kind = (q[8:11, g] * w).sum(1) / w.sum()
        found.append(dict(x=cu * ct - cv * st, z=cu * st + cv * ct, a=u1 - u0, b=v1 - v0, t=t, across=across, kind=[round(float(v), 3) for v in kind],
                          score=float(sc[g].max()), votes=int(len(g)), fill=float(len(g) * (MPP / k) ** 2 / max(poly.area, 1)), poly=poly))
        alive[spots_.query(poly.buffer(-0.5) if poly.area > 12 else poly, predicate='contains')] = False
        alive[g] = False
    # the same roof twice, or a small one swallowed by a larger one
    found.sort(key=lambda f: -f['score'] * f['votes'] ** 0.25)
    keep = []
    print('answers over', len(sc), 'spots,', len(found), 'outlines before the clean-up', flush=True)
    for f in found:
        if f['poly'].area < 6 or f['fill'] < 0.25:
            continue
        if any(f['poly'].intersection(g['poly']).area > 0.4 * min(f['poly'].area, g['poly'].area) for g in keep if abs(f['x'] - g['x']) + abs(f['z'] - g['z']) < 60):
            continue
        keep.append(f)
    return keep


def score_dev(found):
    if not held:
        return
    ious, extra, total = [], 0, 0
    polys = [f['poly'] for f in found]
    tree = STRtree(polys)
    side = []
    for n in held:
        w = windows[n]
        truth = [Polygon(r['ring']) for r in w['roofs']]
        ign = [shapely.box(*b) for b in w['ignore']]
        box = shapely.box(w['x'] - w['half'], w['z'] - w['half'], w['x'] + w['half'], w['z'] + w['half'])
        for t, r in zip(truth, w['roofs']):
            c = [(polys[k].intersection(t).area / polys[k].union(t).area, k) for k in tree.query(t)]
            ious.append(max(c)[0] if c else 0)
            if c and max(c)[0] > 0.5:
                f = found[max(c)[1]]
                k = r['ring']
                ridge = math.atan2(k[1][1] - k[0][1], k[1][0] - k[0][0])
                if r['type'] != 'mono':
                    mine = f['t'] + (math.pi / 2 if f['across'] > 0.5 else 0)
                    side.append(abs(math.cos(mine - ridge)) > 0.7)
        for k in tree.query(box):
            if box.contains(polys[k].centroid):
                total += 1
                cover = shapely.union_all(truth + ign)
                extra += polys[k].intersection(cover).area < 0.25 * polys[k].area
    ious = np.array(ious)
    print(f'held-out windows: {len(ious)} roofs, IoU mean {ious.mean():.3f} median {np.median(ious):.3f}, below 0.5: {(ious < 0.5).sum()}, extra {extra} of {total}, ridge direction right {np.mean(side) * 100:.0f} %', flush=True)


it = [int(v) for v in args.iters.split(',')]
net = Net().to(dev)
starts = args.start.split(',') if args.start else []
if starts:
    net.load_state_dict(torch.load(starts[0], weights_only=True))
elif it[0]:
    net.load_state_dict(train(net, 0, it[0], 6e-4).state_dict())
    if held:
        score_dev(decode(predict(net, held)))
    if args.save:
        torch.save(net.state_dict(), args.save + '.first')
if not args.predict_only:
    net.load_state_dict(train(net, 1, it[1], 4e-4).state_dict())
    if args.save:
        torch.save(net.state_dict(), args.save)
    if args.train_only:
        sys.exit()
if held and not args.maps and not args.predict_only:
    score_dev(decode(predict(net, held)))
    sys.exit()
P = predict(net)
for extra in starts[1:]:
    net.load_state_dict(torch.load(extra, weights_only=True))
    P += predict(net)
P /= max(len(starts), 1)
if args.maps:
    np.save(args.maps + '18.npy', P.astype(np.float16))
found = decode(P)
score_dev(found)
print('roofs of 2018', len(found), flush=True)


def share(f, Q):
    """Mean probability of a roof under the middle of an outline."""
    x0, z0, x1, z1 = f['poly'].bounds
    X, Z = np.meshgrid(np.arange(x0, x1, 0.6), np.arange(z0, z1, 0.6))
    m = shapely.contains_xy(f['poly'].buffer(-0.8), X, Z)
    if not m.any():
        m = shapely.contains_xy(f['poly'], X, Z)
    if not m.any():
        return 0.0
    i, j = im.px(X[m], Z[m])
    return float(Q[np.clip((j / 2).astype(int), 0, Q.shape[0] - 1), np.clip((i / 2).astype(int), 0, Q.shape[1] - 1)].mean())


def pack(f, **more):
    return dict(x=round(f['x'], 2), z=round(f['z'], 2), a=round(f['a'], 2), b=round(f['b'], 2), t=round(f['t'], 4), across=round(f['across'], 2), kind=f['kind'],
                score=round(f['score'], 3), fill=round(min(f['fill'], 9), 2), **more)


if args.second:
    args.only24 = True
    net.load_state_dict(torch.load(args.second, weights_only=True))
    P24 = predict(net)
    if args.maps:
        np.save(args.maps + '24.npy', P24.astype(np.float16))
    print('spots of 2024', int((P24[0] > 0.5).sum()), flush=True)
    # only what stands near the roofs of 2018 or has come up among them
    later = decode(P24, 0.55, shapely.union_all(shapely.buffer([Point(f['x'], f['z']) for f in found], 35, quad_segs=2)).intersection(area))
    data = dict(roofs=[pack(f, now=round(share(f, P24[0]), 2)) for f in found], later=[pack(f, before=round(share(f, P[0]), 2)) for f in later])
    print('roofs', len(found), 'in 2024', len(later), flush=True)
else:
    data = [pack(f) for f in found]
    print('roofs', len(data), flush=True)
Path(args.out).write_text(json.dumps(data, separators=(',', ':')))
