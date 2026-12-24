"""Cut the village window out of GEDTM30 (bare-earth terrain model, CC BY 4.0, OpenGeoHub).

The source is one global cloud-optimised GeoTIFF, so only the needed byte ranges are downloaded.
Writes data/dem/gedtm30_window.npz: heights in metres (EGM2008), longitude of the first column,
latitude of the first row and the pixel size.
"""
import io
import urllib.request
from pathlib import Path

import numpy as np
import tifffile

ROOT = Path(__file__).resolve().parent.parent
URL = ('https://s3.opengeohub.org/global/dtm/v1.2/'
       'gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif')
WEST, EAST, SOUTH, NORTH = 29.66, 29.79, 46.05, 46.18
BLOCK = 1 << 16


class Remote(io.RawIOBase):
    """Read-only file over HTTP range requests, with a block cache."""

    def __init__(self, url):
        self.url, self.pos, self.cache, self.got = url, 0, {}, 0
        head = urllib.request.Request(url, method='HEAD', headers={'User-Agent': 'village-3d-map/1.0'})
        self.size = int(urllib.request.urlopen(head, timeout=60).headers['Content-Length'])

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else (self.pos + off if whence == 1 else self.size + off)
        return self.pos

    def _fetch(self, first, last):
        rng = f'bytes={first * BLOCK}-{min((last + 1) * BLOCK, self.size) - 1}'
        req = urllib.request.Request(self.url, headers={'User-Agent': 'village-3d-map/1.0', 'Range': rng})
        data = urllib.request.urlopen(req, timeout=300).read()
        self.got += len(data)
        for k in range(first, last + 1):
            self.cache[k] = data[(k - first) * BLOCK:(k - first + 1) * BLOCK]

    def read(self, n=-1):
        n = self.size - self.pos if n < 0 else min(n, self.size - self.pos)
        if n <= 0:
            return b''
        a, b = self.pos // BLOCK, (self.pos + n - 1) // BLOCK
        k = a
        while k <= b:
            if k not in self.cache:
                j = k
                while j < b and j + 1 not in self.cache:
                    j += 1
                self._fetch(k, j)
                k = j
            k += 1
        data = b''.join(self.cache[k] for k in range(a, b + 1))
        start = self.pos - a * BLOCK
        self.pos += n
        return data[start:start + n]

    def readinto(self, buf):
        d = self.read(len(buf))
        buf[:len(d)] = d
        return len(d)


def main():
    f = Remote(URL)
    with tifffile.TiffFile(f, name='gedtm.tif') as tf:
        page = tf.pages[0]
        px, py = page.tags['ModelPixelScaleTag'].value[:2]
        lon0, lat0 = page.tags['ModelTiepointTag'].value[3:5]
        meta = page.tags.get('GDAL_METADATA')
        nodata = page.tags.get('GDAL_NODATA')
        print('size', page.imagewidth, page.imagelength, 'tile', page.tilewidth, page.tilelength, page.dtype,
              'pixel', px, 'nodata', nodata and nodata.value)
        print(meta.value if meta else 'no metadata')
        c0, c1 = int((WEST - lon0) / px), int((EAST - lon0) / px) + 1
        r0, r1 = int((lat0 - NORTH) / py), int((lat0 - SOUTH) / py) + 1
        tw, th = page.tilewidth, page.tilelength
        across = (page.imagewidth + tw - 1) // tw
        out = np.zeros((r1 - r0, c1 - c0), np.float32)
        for tr in range(r0 // th, (r1 - 1) // th + 1):
            for tc in range(c0 // tw, (c1 - 1) // tw + 1):
                i = tr * across + tc
                f.seek(page.dataoffsets[i])
                tile = page.decode(f.read(page.databytecounts[i]), i)[0][0, :, :, 0]
                y0, x0 = tr * th, tc * tw
                ys, ye, xs, xe = max(r0, y0), min(r1, y0 + th), max(c0, x0), min(c1, x0 + tw)
                out[ys - r0:ye - r0, xs - c0:xe - c0] = tile[ys - y0:ye - y0, xs - x0:xe - x0]
    # the SCALE tag in the metadata does not apply: the stored floats already are metres (checked against Copernicus)
    np.savez_compressed(ROOT / 'data/dem/gedtm30_window.npz', h=out, lon=lon0 + c0 * px, lat=lat0 - r0 * py, px=px, py=py)
    print('window', out.shape, 'range', float(out.min()), float(out.max()), 'downloaded MB', round(f.got / 1e6, 1))


if __name__ == '__main__':
    main()
