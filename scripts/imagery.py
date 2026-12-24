"""Fetch Esri World Imagery tiles used only as a reference (roof colours, trees, fields).
The imagery itself is not embedded in the final map."""
import sys, os, json, time, urllib.request, concurrent.futures as cf
sys.path.insert(0, 'scripts')
from shapely.geometry import Polygon, box
from geo import ll2px

UA = {'User-Agent': 'village-3d-map/1.0 (personal hobby project)'}
URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
ring = json.load(open('data/boundary.json'))['ring']


def fetch(t):
    z, x, y = t
    p = f'data/imagery/esri_{z}_{x}_{y}.jpg'
    if os.path.exists(p):
        return True
    for i in range(3):
        try:
            d = urllib.request.urlopen(urllib.request.Request(URL.format(z=z, x=x, y=y), headers=UA), timeout=60).read()
            open(p, 'wb').write(d)
            return True
        except Exception:
            time.sleep(2)
    return False


def tiles(z, poly_px, pad):
    area = poly_px.buffer(pad)
    x0, y0, x1, y1 = [int(v // 256) for v in area.bounds]
    return [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)
            if area.intersects(box(x * 256, y * 256, (x + 1) * 256, (y + 1) * 256))]


todo = []
for z, pad_m in ((18, 80), (17, 60), (15, 900)):
    mpp = 156543.03 * 0.6934 / 2 ** z
    poly = Polygon([ll2px(la, lo, z) for lo, la in ring])
    t = tiles(z, poly, pad_m / mpp)
    print('zoom', z, 'tiles', len(t))
    todo += t
with cf.ThreadPoolExecutor(4) as ex:
    ok = sum(ex.map(fetch, todo))
print('downloaded', ok, 'of', len(todo))
