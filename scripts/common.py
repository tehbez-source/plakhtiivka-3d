"""Shared projection, data loading and helpers. Local frame: x = east, z = south, metres."""
import json, math, sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))

LAT0, LON0 = 46.100, 29.722
MX = 111320 * math.cos(math.radians(LAT0))
MZ = 111132

# modelled area (metres) and terrain/texture layout
X0, X1, Z0, Z1 = -2700, 2700, -6000, 3600
STEP = 15
CHUNK_W, CHUNK_H = 2700, 2400
TEX_W, TEX_H = 2048, 1820


def xz(lat, lon):
    return (lon - LON0) * MX, -(lat - LAT0) * MZ


def latlon(x, z):
    return LAT0 - z / MZ, LON0 + x / MX


# service loops of OpenStreetMap that are paved yards on the picture, not roads: they would cross a building
NOT_ROADS = {'1079101313'}


def load_osm():
    root = ET.parse(ROOT / 'data/osm/osm.xml').getroot()
    nodes, ntags, ways = {}, [], []
    for n in root.findall('node'):
        p = xz(float(n.get('lat')), float(n.get('lon')))
        nodes[n.get('id')] = p
        t = {a.get('k'): a.get('v') for a in n.findall('tag')}
        if t:
            ntags.append((t, p))
    for w in root.findall('way'):
        if w.get('id') in NOT_ROADS:
            continue
        t = {a.get('k'): a.get('v') for a in w.findall('tag')}
        pts = [nodes[r.get('ref')] for r in w.findall('nd') if r.get('ref') in nodes]
        ways.append((w.get('id'), t, pts))
    for k, r in enumerate(json.loads((ROOT / 'data/extra_ways.json').read_text(encoding='utf-8'))):   # roads missing in OpenStreetMap
        ways.append((r.get('id', f'x{k + 1}'), r['tags'], [tuple(p) for p in r['points']]))
    return ntags, ways


def boundary():
    ring = json.load(open(ROOT / 'data/boundary.json'))['ring']
    return [xz(la, lo) for lo, la in ring]
