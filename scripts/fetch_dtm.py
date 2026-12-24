"""Download the elevation data of the village window. Everything is openly reachable, no logins.

  python -I -X utf8 scripts/fetch_dtm.py            the terrain model the map is built from (GEDTM30)
  python -I -X utf8 scripts/fetch_dtm.py checks     the other models and ICESat-2 laser heights, for
                                                    scripts/relief.py (blend) and scripts/measure_relief.py

GEDTM30: bare-earth terrain model, CC BY 4.0, OpenGeoHub. One global cloud-optimised GeoTIFF, so only the
needed byte ranges are downloaded. Each model is written as data/dem/<name>_window.npz: heights in metres,
longitude of the west edge of the first column, latitude of the north edge of the first row, pixel size.

  name      what                                               vertical datum   licence
  gedtm30   GEDTM30 v1.2, bare earth, 1 arc second             EGM2008          CC BY 4.0
  cop30     Copernicus GLO-30, radar surface 2011-2015         EGM2008          free with attribution
  copwbm    its water body mask (1 ocean, 2 lake, 3 river)
  aw3d30    ALOS World 3D 30 m v3.2, optical surface 2006-11   EGM96            free with attribution (JAXA)
  nasadem   NASADEM, radar surface February 2000               EGM96            public domain
  fabdem    FABDEM v1.2, Copernicus with trees and houses      EGM2008          CC BY-NC-SA 4.0: used as a
            removed                                                             check only, never built in
  icesat2   ATL08 terrain heights and ATL03 photons of every pass (NASA, public domain) through the
            OpenAltimetry service; heights above the WGS84 ellipsoid. Written to data/dem/icesat2/.
"""
import io
import json
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import tifffile

ROOT = Path(__file__).resolve().parent.parent
DEM = ROOT / 'data/dem'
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


def remote_window(url, name, pad=0.0):
    """Window of a huge cloud-optimised GeoTIFF: only the tiles that are needed are downloaded."""
    f = Remote(url)
    with tifffile.TiffFile(f, name=name + '.tif') as tf:
        page = tf.pages[0]
        px, py = page.tags['ModelPixelScaleTag'].value[:2]
        lon0, lat0 = page.tags['ModelTiepointTag'].value[3:5]
        keys = page.tags['GeoKeyDirectoryTag'].value
        if any(keys[i] == 1025 and keys[i + 3] == 2 for i in range(4, len(keys), 4)):
            lon0, lat0 = lon0 - px / 2, lat0 + py / 2  # the tie point is the centre of the first pixel
        c0, c1 = int((WEST - pad - lon0) / px), int((EAST + pad - lon0) / px) + 1
        r0, r1 = int((lat0 - NORTH - pad) / py), int((lat0 - SOUTH + pad) / py) + 1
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
    np.savez_compressed(DEM / f'{name}_window.npz', h=out, lon=lon0 + c0 * px, lat=lat0 - r0 * py, px=px, py=py)
    print(name, 'window', out.shape, 'range', float(out.min()), float(out.max()), 'downloaded MB', round(f.got / 1e6, 1))


def gedtm():
    # the SCALE tag in the metadata does not apply: the stored floats already are metres (checked against Copernicus)
    remote_window(URL, 'gedtm30')


def get(url, timeout=300):
    req = urllib.request.Request(url, headers={'User-Agent': 'village-3d-map/1.0'})
    return urllib.request.urlopen(req, timeout=timeout).read()


def cut(name, source):
    """Window of a whole one-degree GeoTIFF (bytes or path) -> data/dem/<name>_window.npz."""
    with tifffile.TiffFile(io.BytesIO(source) if isinstance(source, bytes) else source) as tf:
        page = tf.pages[0]
        a = page.asarray()
        px, py = page.tags['ModelPixelScaleTag'].value[:2]
        lon0, lat0 = page.tags['ModelTiepointTag'].value[3:5]
        keys = page.tags['GeoKeyDirectoryTag'].value
        point = any(keys[i] == 1025 and keys[i + 3] == 2 for i in range(4, len(keys), 4))
    if point:  # the tie point is the centre of the first pixel
        lon0, lat0 = lon0 - px / 2, lat0 + py / 2
    c0, c1 = int((WEST - lon0) / px), int((EAST - lon0) / px) + 1
    r0, r1 = int((lat0 - NORTH) / py), int((lat0 - SOUTH) / py) + 1
    out = a[r0:r1, c0:c1]
    np.savez_compressed(DEM / f'{name}_window.npz', h=out, lon=lon0 + c0 * px, lat=lat0 - r0 * py, px=px, py=py)
    print(name, 'window', out.shape, out.dtype, 'range', float(out.min()), float(out.max()))


OT = 'https://opentopography.s3.sdsc.edu/raster/'
COP = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N46_00_E029_00_DEM/'
MODELS = dict(
    cop30=COP + 'Copernicus_DSM_COG_10_N46_00_E029_00_DEM.tif',
    copwbm=COP + 'AUXFILES/Copernicus_DSM_COG_10_N46_00_E029_00_WBM.tif',
    aw3d30=OT + 'AW3D30/AW3D30_global/ALPSMLC30_N046E029_DSM.tif',
    nasadem=OT + 'NASADEM/NASADEM_be/NASADEM_HGT_n46e029.tif',
)
FABDEM = 'https://data.bris.ac.uk/datasets/s5hqmjcdj8yo2ibzi9b4ew3sn/N40E020-N50E030_FABDEM_V1-2.zip'


def models():
    for name, url in MODELS.items():
        local = DEM / 'cop30_N46_E029.tif'
        cut(name, local if name == 'cop30' and local.exists() else get(url))
    with zipfile.ZipFile(Remote(FABDEM)) as z:  # one tile out of a 2 GB archive
        cut('fabdem', z.read('N46E029_FABDEM_V1-2.tif'))
    # geoid heights above the WGS84 ellipsoid, to compare laser heights and models of different vertical datums
    remote_window('https://cdn.proj.org/us_nga_egm08_25.tif', 'egm2008', 0.2)
    remote_window('https://cdn.proj.org/us_nga_egm96_15.tif', 'egm96', 0.6)


# ---------------------------------------------------------------- ICESat-2
OA = 'https://openaltimetry.earthdatacloud.nasa.gov/data/api/icesat2/'
CMR = 'https://cmr.earthdata.nasa.gov/search/granules.json?short_name=ATL08&page_size=500&bounding_box='
BEAMS = ('gt1l', 'gt1r', 'gt2l', 'gt2r', 'gt3l', 'gt3r')
CONF = dict(Buffer=1, Low=2, Medium=3, High=4)


def icesat2(products=('atl08', 'atl03')):
    """Every pass over the modelled area: ATL08 100 m terrain segments (JSON as served) and ATL03 photons
    (npz: lat, lon, h, conf 1 buffer .. 4 high, beam 0..5; noise photons dropped). The service is slow and
    drops requests, so finished files are kept and a second run fetches what is missing."""
    out = DEM / 'icesat2'
    out.mkdir(exist_ok=True)
    box = 'minx=29.685&miny=46.066&maxx=29.759&maxy=46.156'
    listing = out / 'passes.json'
    if not listing.exists():
        feed = json.loads(get(CMR + f'{WEST},{SOUTH},{EAST},{NORTH}'))['feed']['entry']
        names = sorted(g['producer_granule_id'] for g in feed)
        listing.write_text(json.dumps([[n[6:10] + '-' + n[10:12] + '-' + n[12:14], int(n[21:25])] for n in names]))
    passes = json.loads(listing.read_text())
    for product, ext in ((p, dict(atl08='json', atl03='npz')[p]) for p in products):
        for date, track in passes:
            f = out / f'{product}_{date}_{track}.{ext}'
            seen = out / f'atl08_{date}_{track}.json'
            # no terrain found by ATL08 (clouds, or the pass misses the area): its photons are not asked for
            if f.exists() or product == 'atl03' and seen.exists() and seen.stat().st_size < 100:
                continue
            url = f'{OA}{product}?date={date}&{box}&trackId={track}&outputFormat=json'
            for attempt in range(3):
                try:
                    data = get(url, 280)
                    d = json.loads(data)
                    if product == 'atl08':
                        f.write_bytes(data)
                    else:
                        rows = []
                        for beam in d:
                            for s in beam['series']:
                                k = CONF.get(s['name'], 0)
                                if k and s['data']:
                                    q = np.array(s['data'], np.float64)
                                    rows.append(np.column_stack([q, np.full(len(q), k), np.full(len(q), BEAMS.index(beam['beam_name']))]))
                        q = np.concatenate(rows) if rows else np.zeros((0, 5))
                        np.savez_compressed(f, lat=q[:, 0], lon=q[:, 1], h=q[:, 2].astype(np.float32),
                                            conf=q[:, 3].astype(np.uint8), beam=q[:, 4].astype(np.uint8))
                    print(f.name, len(data), flush=True)
                    break
                except Exception as e:
                    print(f.name, 'attempt', attempt + 1, type(e).__name__, str(e)[:80], flush=True)
                    time.sleep(5)
            time.sleep(1)


if __name__ == '__main__':
    DEM.mkdir(parents=True, exist_ok=True)
    what = sys.argv[1:] or ['gedtm']
    if 'gedtm' in what:
        gedtm()
    if 'checks' in what or 'models' in what:
        models()
    if 'checks' in what or 'icesat2' in what:
        icesat2()
    for p in ('atl03', 'atl08'):  # one product only
        if p in what:
            icesat2((p,))
