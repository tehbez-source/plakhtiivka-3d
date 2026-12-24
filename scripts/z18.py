"""The 0.41 m/px satellite reference (zoom 18) as one array, sampled at local coordinates."""
import math
import numpy as np
from PIL import Image
from common import *
from geo import ll2px

Z = 18


class Imagery:
    def __init__(self, folder='data/imagery'):
        """folder: 'data/imagery' (2024) or 'data/imagery/wayback2023' (see fetch_wayback.py)."""
        tiles = {}
        for p in (ROOT / folder).glob(f'esri_{Z}_*.jpg'):
            _, _, x, y = p.stem.split('_')
            tiles[int(x), int(y)] = p
        xs, ys = [t[0] for t in tiles], [t[1] for t in tiles]
        self.ox, self.oy = min(xs) * 256, min(ys) * 256
        self.M = np.zeros(((max(ys) - min(ys) + 1) * 256, (max(xs) - min(xs) + 1) * 256, 3), np.uint8)
        for (x, y), p in tiles.items():
            j, i = x * 256 - self.ox, y * 256 - self.oy
            self.M[i:i + 256, j:j + 256] = np.asarray(Image.open(p).convert('RGB'))
        self.mpp = 156543.03392 * math.cos(math.radians(LAT0)) / 2 ** Z

    def px(self, X, Z_):
        """Local metres -> mosaic pixel (column, row) as floats."""
        lat = LAT0 - np.asarray(Z_) / MZ
        lon = LON0 + np.asarray(X) / MX
        n = 256 * 2 ** Z
        s = np.sin(np.radians(lat))
        return (lon + 180) / 360 * n - self.ox, (0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n - self.oy

    def sample(self, X, Z_):
        """Bilinear colour, float32."""
        px, py = self.px(X, Z_)
        px = np.clip(px - 0.5, 0, self.M.shape[1] - 1.001)
        py = np.clip(py - 0.5, 0, self.M.shape[0] - 1.001)
        i, j = py.astype(np.int64), px.astype(np.int64)
        fy, fx = (py - i)[..., None], (px - j)[..., None]
        M = self.M
        return ((M[i, j] * (1 - fx) + M[i, j + 1] * fx) * (1 - fy)
                + (M[i + 1, j] * (1 - fx) + M[i + 1, j + 1] * fx) * fy).astype(np.float32)

    def local(self, px, py):
        """Mosaic pixel -> local metres (inverse of px)."""
        n = 256 * 2 ** Z
        lon = (np.asarray(px) + self.ox) / n * 360 - 180
        lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (np.asarray(py) + self.oy) / n))))
        return (lon - LON0) * MX, -(lat - LAT0) * MZ
