"""Second satellite reference: the World Imagery Wayback release of March 2023 at zoom 18, for
the whole village. Used to tell road surfaces apart and to find buildings; never embedded."""
import concurrent.futures as cf, sys, time, urllib.request
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from geo import ll2px
from shapely.geometry import LineString, Polygon, box

RELEASE = 44873
URL = ('https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/'
       'default028mm/MapServer/tile/{r}/18/{y}/{x}')
UA = {'User-Agent': 'village-3d-map/1.0 (personal hobby project)'}
OUT = ROOT / 'data/imagery/wayback2023'


def fetch(t):
    x, y = t
    p = OUT / f'esri_18_{x}_{y}.jpg'
    if p.exists():
        return True
    for _ in range(3):
        try:
            d = urllib.request.urlopen(urllib.request.Request(URL.format(r=RELEASE, x=x, y=y), headers=UA), timeout=60).read()
            p.write_bytes(d)
            return True
        except Exception:
            time.sleep(2)
    return False


ntags, ways = load_osm()
bound = Polygon(boundary()).buffer(60)
tiles = set()
for _, t, pts in ways:
    if t.get('highway') and len(pts) > 1:
        g = LineString(pts).intersection(bound)
        for part in getattr(g, 'geoms', [g]):
            for i in range(int(part.length / 20) + 1):
                q = part.interpolate(i * 20)
                if q.is_empty:
                    continue
                for dx in (-25, 25):
                    for dz in (-25, 25):
                        px, py = ll2px(*latlon(q.x + dx, q.y + dz), 18)
                        tiles.add((int(px // 256), int(py // 256)))
# and everything else inside the boundary, for trees, yards, farms and the reservoir
corner = [ll2px(*latlon(x, z), 18) for x, z in bound.buffer(60).exterior.coords]
zone = Polygon(corner)
x0, y0, x1, y1 = (int(v // 256) for v in zone.bounds)
tiles |= {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)
          if zone.intersects(box(x * 256, y * 256, x * 256 + 256, y * 256 + 256))}
OUT.mkdir(exist_ok=True)
print('tiles', len(tiles))
with cf.ThreadPoolExecutor(6) as ex:
    print('downloaded', sum(ex.map(fetch, tiles)))
