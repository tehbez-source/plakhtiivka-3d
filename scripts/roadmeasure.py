"""Width and exact centre of each road, measured on two satellite references at 0.41 m/px.

Across the road, every few metres, the run of bare ground (bright, not green) around the line is taken.
Medians over a stretch of road throw out driveways, parked vehicles, shadows and tree crowns."""
import numpy as np
from shapely.geometry import LineString
from PIL import Image
from common import ROOT
from z18 import Imagery

Image.MAX_IMAGE_PIXELS = None

HALF, AC, DS = 13.0, 0.2, 3.0
OFF = np.arange(-HALF, HALF + 1e-6, AC)


def frame(pts, step=DS):
    ls = LineString(pts)
    s = np.linspace(0, ls.length, max(2, int(ls.length / step) + 1))
    p = np.array([ls.interpolate(v).coords[0] for v in s])
    q = np.array([ls.interpolate(min(v + 5, ls.length)).coords[0] for v in s])
    r = np.array([ls.interpolate(max(v - 5, 0)).coords[0] for v in s])
    t = q - r
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6)
    return s, p, np.stack([-t[:, 1], t[:, 0]], 1)


def bareness(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    return (r + g + b) / 3 - 2.2 * np.maximum(g - (r + b) / 2 + 2, 0)


def runs(score, reach=4.5):
    """Per profile: centre offset and width of the bare run; NaN where nothing stands out."""
    n = len(score)
    centre, width = np.full(n, np.nan), np.full(n, np.nan)
    near = np.abs(OFF) <= reach
    far = (np.abs(OFF) > 4.5) & (np.abs(OFF) < 11)
    kernel = np.ones(7) / 7
    for i in range(n):
        v = np.convolve(score[i], kernel, 'same')
        k = int(np.flatnonzero(near)[np.argmax(v[near] - 1.5 * np.abs(OFF[near]))])
        top = np.percentile(score[i][max(k - 6, 0):k + 7], 60)
        low = np.percentile(score[i][far], 30)
        if top - low < 14:
            continue
        cut = low + 0.55 * (top - low)
        a = b = k
        while a > 0 and v[a - 1] > cut:
            a -= 1
        while b < len(OFF) - 1 and v[b + 1] > cut:
            b += 1
        w = OFF[b] - OFF[a] + AC
        if 2.0 <= w <= 16:
            centre[i], width[i] = (OFF[a] + OFF[b]) / 2, w
    return centre, width


def rolling(v, half, q=50):
    """Percentile over a window, skipping gaps; NaN where the window is mostly empty."""
    out = np.full(len(v), np.nan)
    for i in range(len(v)):
        w = v[max(i - half, 0):i + half + 1]
        w = w[~np.isnan(w)]
        if len(w) >= max(3, half // 3):
            out[i] = np.percentile(w, q)
    return out


class Measure:
    def __init__(self):
        self.images = [Imagery(), Imagery('data/imagery/wayback2023')]
        # pale roofs look like bare ground: they are masked with the roof map of detect_sheds.py
        path = ROOT / 'data/roof_prob.png'
        self.roof = np.asarray(Image.open(path)) if path.exists() else None

    def profiles(self, p, nrm):
        a = p[None] + nrm[None] * OFF[:, None, None]
        return [im.sample(a[..., 0], a[..., 1]).transpose(1, 0, 2) for im in self.images]

    def centre(self, pts):
        """Line moved onto the middle of the bare ground (two passes)."""
        for half, limit in ((14, 4.0), (7, 2.0)):
            s, p, nrm = frame(pts)
            found = [runs(bareness(c))[0] for c in self.profiles(p, nrm)]
            both = np.array(found)
            count = (~np.isnan(both)).sum(0)
            mean = np.where(count > 0, np.nansum(both, 0) / np.maximum(count, 1), np.nan)
            off = np.nan_to_num(rolling(mean, half))
            off = np.clip(off, -limit, limit)
            off = np.convolve(np.pad(off, 4, 'edge'), np.ones(9) / 9, 'valid')
            off[0] *= 0.3
            off[-1] *= 0.3
            pts = [(float(x), float(z)) for x, z in p + nrm * off[:, None]]
        return pts

    def contrast(self, p, nrm, width, offsets):
        """How much the strip of the given width stands out from its two verges, per station and sideways offset.
        Uses the picture of April 2018, where roads are pale and the verges green."""
        half = width / 2
        a = np.arange(offsets[0] - 8.0, offsets[-1] + 8.01, 0.25)
        q = p[:, None] + nrm[:, None] * a[None, :, None]
        v = np.clip(bareness(self.images[1].sample(q[..., 0], q[..., 1])), 20, 190)
        if self.roof is not None:
            px, py = self.images[1].px(q[..., 0], q[..., 1])
            i, j = np.clip(py.astype(int), 0, self.roof.shape[0] - 1), np.clip(px.astype(int), 0, self.roof.shape[1] - 1)
            v = np.where(self.roof[i, j] > 128, 25, v)
        c = np.concatenate([np.zeros((len(v), 1)), np.cumsum(v, 1)], 1)

        def mean(lo, hi):
            i, j = np.searchsorted(a, lo), np.searchsorted(a, hi)
            return (c[:, j] - c[:, i]) / np.maximum(j - i, 1)
        out = np.empty((len(p), len(offsets)))
        for k, o in enumerate(offsets):
            inside = mean(o - half + 0.3, o + half - 0.3)
            out[:, k] = inside - 0.5 * (mean(o - half - 2.2, o - half - 0.3) + mean(o + half + 0.3, o + half + 2.2))
        return out

    def refine(self, pts, width, reach=9.0, pins=()):
        """Exact centre line, station by station: the best smooth path through the contrast (dynamic programming).
        Follows bends that the medians of centre() cut, and finds the road again where the map line left it."""
        s, p, nrm = frame(pts)
        if len(p) < 5:
            return pts
        offs = np.arange(-reach, reach + 0.01, 0.5)
        score = self.contrast(p, nrm, width, offs)
        score = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 1, 'edge'), [0.25, 0.5, 0.25], 'valid'), 0, score)
        score = np.clip(score, -30, 45) - 0.9 * np.abs(offs) - 0.12 * offs ** 2
        for x, z in pins:                                     # points the road is known to pass
            i = int(np.hypot(*(p - (x, z)).T).argmin())
            o = float((np.array([x, z]) - p[i]) @ nrm[i])
            if np.hypot(*(p[i] - (x, z))) < 14:
                score[max(i - 1, 0):i + 2] -= 60 * (offs - np.clip(o, -reach, reach)) ** 2
        jump = 9.0 * (offs[:, None] - offs[None, :]) ** 2
        best, back = score[0] - 2.0 * offs ** 2, []
        for i in range(1, len(p)):
            t = best[:, None] - jump
            back.append(t.argmax(0))
            best = t.max(0) + score[i]
        path = [int((best - 2.0 * offs ** 2).argmax())]
        for b in reversed(back):
            path.append(int(b[path[-1]]))
        off = offs[path[::-1]]
        off = np.convolve(np.pad(off, 2, 'edge'), np.ones(5) / 5, 'valid')
        return [(float(x), float(z)) for x, z in p + nrm * off[:, None]]

    def width(self, pts):
        """(distances, width along the road, bare-ground colour in the 2023 image)."""
        s, p, nrm = frame(pts)
        prof = self.profiles(p, nrm)
        w = np.array([runs(bareness(c), 3.0)[1] for c in prof])
        w = np.concatenate([w[0][None], w[1][None]])
        stack = w.T.ravel()                                   # both images, interleaved along the road
        half = int(45 / DS)
        wide = rolling(stack, half * 2, 45)[1::2]
        mid = np.abs(OFF) <= 1.2
        colour = prof[1][:, mid].mean(1)
        return s, wide, colour
