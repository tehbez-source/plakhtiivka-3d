"""Height of the vegetation at 1 m, cut out for the village: data/dem/canopy_window.npz, read by find_trees.py.

Source: High Resolution Canopy Height Maps by WRI and Meta, version 1 (2024) and version 2 (2025, CHMv2), CC BY 4.0,
estimated by a neural network from Maxar pictures. Needs tifffile and imagecodecs (400 MB are downloaded once)."""
import math, sys, urllib.request
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import tifffile
from common import *

BASE = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/'
# path of the tiles, their zoom level
FILES = dict(v1=('v1/alsgedi_global_v6_float/chm/', 9), v2=('v2/global/dinov3_global_chm_v2_ml3/chm/', 10))
RADIUS = 6378137.0


def mercator(la, lo):
    return math.radians(lo) * RADIUS, RADIUS * math.log(math.tan(math.pi / 4 + math.radians(la) / 2))


class Canopy:
    """The window of one version, sampled bilinearly in local metres; (dx, dz) is where it lies off the picture of 2018."""

    def __init__(self, name, shift=(0.0, 0.0)):
        d = np.load(ROOT / 'data/dem/canopy_window.npz')
        self.h, self.shift = d[name].astype(np.float32), shift
        self.x0, self.y0, self.mpp = (float(v) for v in d[name + '_at'])

    def at(self, x, z):
        lat = np.radians(LAT0 - (np.asarray(z, float) + self.shift[1]) / MZ)
        lon = np.radians(LON0 + (np.asarray(x, float) + self.shift[0]) / MX)
        px = (lon * RADIUS - self.x0) / self.mpp - 0.5
        py = (self.y0 - RADIUS * np.log(np.tan(math.pi / 4 + lat / 2))) / self.mpp - 0.5
        px, py = np.clip(px, 0, self.h.shape[1] - 1.001), np.clip(py, 0, self.h.shape[0] - 1.001)
        i, j = py.astype(int), px.astype(int)
        u, v, h = px - j, py - i, self.h
        return (h[i, j] * (1 - u) + h[i, j + 1] * u) * (1 - v) + (h[i + 1, j] * (1 - u) + h[i + 1, j + 1] * u) * v


if __name__ == '__main__':
    out, folder = {}, ROOT / 'data/dem/chm'
    folder.mkdir(parents=True, exist_ok=True)
    west, north = mercator(*latlon(X0 - 60, Z0 - 60))
    east, south = mercator(*latlon(X1 + 60, Z1 + 60))
    for name, (path, zoom) in FILES.items():
        size = 2 * math.pi * RADIUS / 2 ** zoom
        win = None
        for ty_ in range(int((math.pi * RADIUS - north) / size), int((math.pi * RADIUS - south) / size) + 1):
            for tx_ in range(int((west + math.pi * RADIUS) / size), int((east + math.pi * RADIUS) / size) + 1):
                key = ''.join(str(((tx_ >> i) & 1) + 2 * ((ty_ >> i) & 1)) for i in range(zoom - 1, -1, -1))
                f = folder / f'{name}_{key}.tif'
                if not f.exists():
                    req = urllib.request.Request(BASE + path + key + '.tif', headers={'User-Agent': 'village-3d-map/1.0'})
                    f.write_bytes(urllib.request.urlopen(req, timeout=600).read())
                page = tifffile.TiffFile(f).pages[0]
                mpp = page.tags['ModelPixelScaleTag'].value[0]
                tx, ty = page.tags['ModelTiepointTag'].value[3:5]
                if win is None:   # one grid of pixels for all tiles
                    ox, oy = tx + int((west - tx) / mpp) * mpp, ty - int((ty - north) / mpp) * mpp
                    win = np.zeros((int((oy - south) / mpp) + 1, int((east - ox) / mpp) + 1), np.uint8)
                c0, r0 = round((ox - tx) / mpp), round((ty - oy) / mpp)          # window corner in pixels of this tile
                tw, th = (page.tilewidth, page.tilelength) if page.is_tiled else (page.imagewidth, page.rowsperstrip)
                across = math.ceil(page.imagewidth / tw)
                for a in range(max(r0, 0) // th, (min(r0 + win.shape[0], page.imagelength) - 1) // th + 1):
                    for b in range(max(c0, 0) // tw, (min(c0 + win.shape[1], page.imagewidth) - 1) // tw + 1):
                        k = a * across + b
                        if not page.databytecounts[k]:
                            continue
                        page.parent.filehandle.seek(page.dataoffsets[k])
                        seg = page.decode(page.parent.filehandle.read(page.databytecounts[k]), k)[0]
                        if seg is None:
                            continue
                        seg = np.asarray(seg).reshape(-1, tw)
                        y, x = a * th - r0, b * tw - c0                             # where this piece starts in the window
                        ys, xs = slice(max(y, 0), min(y + seg.shape[0], win.shape[0])), slice(max(x, 0), min(x + tw, win.shape[1]))
                        win[ys, xs] = seg[ys.start - y:ys.stop - y, xs.start - x:xs.stop - x]
        out[name], out[name + '_at'] = win, np.array([ox, oy, mpp])
        print(name, win.shape, 'share above 2 m', round(float((win > 2).mean()), 4), 'percentiles of those', np.percentile(win[win > 2], [10, 50, 90, 99]))
    np.savez_compressed(ROOT / 'data/dem/canopy_window.npz', **out)
