"""Stylised ground textures. Field/garden layout comes from the satellite reference,
colours are replaced with a flat illustrative palette with subtle procedural furrow texture."""
import math
import cv2
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from common import *
from geo import ll2px
from imagery_lib import get


def mosaic(z, tx0, tx1, ty0, ty1, fallback=None):
    M = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256, 3), np.uint8)
    have = np.zeros(M.shape[:2], bool)
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            p = ROOT / f'data/imagery/esri_{z}_{tx}_{ty}.jpg'
            if not p.exists():
                if fallback == 'skip':
                    continue
                get(z, tx, ty)
            im = np.asarray(Image.open(p).convert('RGB'))
            s = (slice((ty - ty0) * 256, (ty - ty0 + 1) * 256), slice((tx - tx0) * 256, (tx - tx0 + 1) * 256))
            M[s] = im
            have[s] = True
    return M, have


def tile_range(z):
    ax, ay = ll2px(*latlon(X0, Z0), z)
    bx, by = ll2px(*latlon(X1, Z1), z)
    return int(ax // 256), int(bx // 256), int(ay // 256), int(by // 256)


class Sampler:
    """Looks up satellite pixels at local coordinates (z17 where present, else z15)."""

    def __init__(self):
        self.levels = []
        for z, fb in ((15, None), (17, 'skip')):
            tx0, tx1, ty0, ty1 = tile_range(z)
            M, have = mosaic(z, tx0, tx1, ty0, ty1, fb)
            self.levels.append((z, tx0 * 256, ty0 * 256, M, have))

    def sample(self, X, Z):
        lat = LAT0 - Z / MZ
        lon = LON0 + X / MX
        out = np.zeros(X.shape + (3,), np.uint8)
        for z, ox, oy, M, have in self.levels:
            n = 256 * 2 ** z
            px = ((lon + 180) / 360 * n - ox).astype(np.int64)
            s = np.sin(np.radians(lat))
            py = ((0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n - oy).astype(np.int64)
            px = np.clip(px, 0, M.shape[1] - 1)
            py = np.clip(py, 0, M.shape[0] - 1)
            m = have[py, px]
            out[m] = M[py[m], px[m]]
        return out


# Satellite colour -> illustrative Bessarabian palette colour (nearest anchors soft-blended).
# Richer dark chernozem soil, natural steppe & garden greens, warm dusty yards.
ANCHORS = [
    ((34, 40, 28), (82, 66, 50)),      # deep dark ploughed chernozem soil
    ((46, 52, 38), (102, 80, 58)),     # dark worked soil
    ((62, 64, 46), (126, 98, 68)),     # medium tilled loam
    ((80, 74, 58), (154, 128, 92)),    # light soil / harvested stubble
    ((36, 62, 32), (74, 118, 50)),     # deep lush garden / vineyard green
    ((58, 88, 44), (106, 148, 62)),    # green vegetable crops / wheat
    ((86, 108, 64), (138, 164, 78)),   # young light green / meadow
    ((84, 92, 64), (162, 158, 96)),    # warm dry steppe grass
    ((112, 110, 84), (184, 170, 118)), # pale verge grass
    ((138, 134, 114), (202, 188, 154)),# compacted earth yard / path
    ((180, 176, 162), (214, 208, 190)),# concrete / light gravel
]


def stylise(rgb):
    src = np.array([a for a, _ in ANCHORS], np.float32)
    dst = np.array([b for _, b in ANCHORS], np.float32)
    f = rgb.reshape(-1, 3).astype(np.float32)

    def chroma(c):
        lum = c.mean(-1, keepdims=True)
        return np.concatenate([
            lum * 0.92,
            (c[..., 1:2] - (c[..., 0:1] + c[..., 2:3]) / 2) * 2.35,
            (c[..., 0:1] - c[..., 2:3]) * 1.25,
        ], -1)

    out = np.empty_like(f)
    cs = chroma(src)
    for i in range(0, len(f), 500000):
        c = chroma(f[i:i + 500000])
        d = ((c[:, None, :] - cs[None]) ** 2).sum(-1)
        k = np.exp(-(d - d.min(1, keepdims=True)) / 80.0)
        out[i:i + 500000] = (k @ dst) / k.sum(1, keepdims=True)
    return out.reshape(rgb.shape)


def noise(x0, z0, step, h, w, cell, seed):
    """Smooth noise tied to the ground, so that neighbouring pictures go on without a seam."""
    c = cell * step
    u, v = (x0 + (np.arange(w) + 0.5) * step - X0) / c + 8, (z0 + (np.arange(h) + 0.5) * step - Z0) / c + 8
    iu, iv = np.floor(u).astype(np.int64), np.floor(v).astype(np.int64)
    fu, fv = (u - iu).astype(np.float32)[None, :], (v - iv).astype(np.float32)[:, None]

    def lattice(a, b):
        q = (a[None, :] * 374761393 + b[:, None] * 668265263 + seed * 1274126177) & 0xffffffff
        q = ((q ^ (q >> 13)) * 1103515245) & 0xffffffff
        return ((q ^ (q >> 16)) & 0xffff).astype(np.float32) / 65535
    return ((lattice(iu, iv) * (1 - fu) + lattice(iu + 1, iv) * fu) * (1 - fv) + (lattice(iu, iv + 1) * (1 - fu) + lattice(iu + 1, iv + 1) * fu) * fv) - 0.5


def without_shadows(rgb):
    """The shadows of walls, houses and trees are thin and dark: the ground round them takes their place."""
    lum = rgb.astype(np.float32).mean(-1)
    around = cv2.medianBlur(rgb, 25)
    dark = (around.astype(np.float32).mean(-1) - lum > 8) & (lum < 56)
    dark = cv2.dilate(dark.astype(np.uint8), np.ones((3, 3), np.uint8))
    a = cv2.GaussianBlur(dark.astype(np.float32), (0, 0), 0.8)[..., None]
    return (rgb * (1 - a) + around * a).astype(np.uint8)


def box_blur(arr, radius):
    """Fast separable 2D mean filter on a float32 array via integral image."""
    r = radius
    pad = np.pad(arr, ((r, r), (r, r)), mode='edge')
    cs = np.cumsum(pad, axis=0)
    cs = np.vstack([np.zeros((1, cs.shape[1]), np.float32), cs])
    v = cs[2 * r + 1:] - cs[:-2 * r - 1]
    cs2 = np.cumsum(v, axis=1)
    cs2 = np.hstack([np.zeros((cs2.shape[0], 1), np.float32), cs2])
    h = cs2[:, 2 * r + 1:] - cs2[:, :-2 * r - 1]
    return h / float((2 * r + 1) ** 2)


def furrow_modulation(raw_rgb, X, Z):
    """Synthesise subtle directional tillage/crop-row striping aligned to local field/garden structure."""
    lum = raw_rgb.astype(np.float32).mean(-1)
    # Gradients on a lightly smoothed luminance field
    gx = np.zeros_like(lum)
    gy = np.zeros_like(lum)
    gx[:, 1:-1] = (lum[:, 2:] - lum[:, :-2]) * 0.5
    gy[1:-1, :] = (lum[2:, :] - lum[:-2, :]) * 0.5
    # Structure tensor smoothed over ~28m (21 px) to capture plot/field orientation
    jxx = box_blur(gx * gx, 10)
    jyy = box_blur(gy * gy, 10)
    jxy = box_blur(gx * gy, 10)
    # Dominant edge-normal angle -> lines run perpendicular, i.e., along ridges/borders
    ang = 0.5 * np.arctan2(2.0 * jxy, jxx - jyy)
    # Coherence indicates linear agricultural/garden structure
    coh = np.sqrt((jxx - jyy) ** 2 + 4.0 * jxy * jxy) / (jxx + jyy + 18.0)
    # Quantise orientation lightly to avoid swirling artifacts across small noise patches
    # Compute projection across rows (period ~3.6m in world space)
    ca = np.cos(ang)
    sa = np.sin(ang)
    # Smooth direction vector so furrows stay parallel within each field/plot
    c2 = box_blur(np.cos(2.0 * ang) * coh, 14)
    s2 = box_blur(np.sin(2.0 * ang) * coh, 14)
    ang_s = 0.5 * np.arctan2(s2, c2)
    strength = np.clip(np.hypot(c2, s2) * 2.2, 0.0, 1.0)

    # Mask out bright concrete/roofs/yards (lum > 118) so only soil & crop plots get furrows
    soil_mask = np.clip((118.0 - lum) / 28.0, 0.0, 1.0)
    proj = X * np.cos(ang_s) + Z * np.sin(ang_s)
    # Multi-frequency synthetic furrow + plot-bed striping (never copying raw pixels)
    wave = np.sin(proj * (2.0 * math.pi / 4.2)) * 0.65 + np.sin(proj * (2.0 * math.pi / 12.6)) * 0.35
    return wave * strength * soil_mask * 5.8


def chunk_texture(sampler, ci, cj, lines, verges=()):
    """verges: polygons of the street corridors (between the fences), painted as grass."""
    x0, z0 = X0 + ci * CHUNK_W, Z0 + cj * CHUNK_H
    # a margin all round: the filters see what lies beyond the edge of the picture
    M, step = 48, CHUNK_W / TEX_W
    xs = x0 + (np.arange(-M, TEX_W + M) + 0.5) * CHUNK_W / TEX_W
    zs = z0 + (np.arange(-M, TEX_H + M) + 0.5) * CHUNK_H / TEX_H
    X, Z = np.meshgrid(xs, zs)
    raw = without_shadows(np.asarray(Image.fromarray(sampler.sample(X, Z)).filter(ImageFilter.MedianFilter(3))))
    # fields of one tone with straight edges: the grain of the picture would break up into blotches of the palette
    even = cv2.pyrMeanShiftFiltering(raw, 6, 11, maxLevel=0)
    col = stylise(even)
    # subtle directional furrows on cultivated soil and gardens
    col += furrow_modulation(raw, X, Z)[..., None]
    col = col[M:-M, M:-M]
    grain = lambda cell, seed: noise(x0, z0, step, TEX_H, TEX_W, cell, seed)[..., None]
    col += grain(2, 1) * 10.0 + grain(9, 2) * 9.0 + grain(28, 3) * 7.0
    sx, sz = TEX_W / CHUNK_W, TEX_H / CHUNK_H
    mask = Image.new('L', (TEX_W, TEX_H), 0)
    md = ImageDraw.Draw(mask)
    for ring in verges:
        md.polygon([((x - x0) * sx, (z - z0) * sz) for x, z in ring], fill=255)
    a = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.2)), np.float32)[..., None] / 255
    patch = grain(14, 4)
    grass = (np.array([112, 134, 66], np.float32) + patch * np.array([70, 34, 30], np.float32)
             + grain(2, 5) * 24)
    col = col * (1 - 0.88 * a) + grass * 0.88 * a
    im = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im, 'RGBA')
    for pts, width, color in lines:
        p = [((x - x0) * sx, (z - z0) * sz) for x, z in pts]
        if len(p) > 1:
            d.line(p, fill=color, width=max(1, round(width * sx)), joint='curve')
    return im
