"""Outline of a raster area as shapely polygons."""
import numpy as np
from shapely.geometry import LineString
from shapely.ops import polygonize, unary_union


def outline(mask, x0, z0, step):
    """mask: booleans, rows along z; (x0, z0): middle of the first cell. The corners of the cells are cut off."""
    m = np.pad(np.asarray(mask, bool), 1)
    lines = []
    for axis in (0, 1):
        a = m if axis == 0 else m.T
        r, c = np.nonzero(a[1:] != a[:-1])                       # an edge between row r and r + 1
        for i, j in zip(r, c):
            p, q = (j - 1.5, i - 0.5), (j - 0.5, i - 0.5)
            if axis:
                p, q = p[::-1], q[::-1]
            lines.append(((x0 + p[0] * step, z0 + p[1] * step), (x0 + q[0] * step, z0 + q[1] * step)))
    parts = []
    for g in polygonize([LineString(v) for v in lines]):
        c = g.representative_point()
        i, j = int(round((c.y - z0) / step)), int(round((c.x - x0) / step))
        if 0 <= i < mask.shape[0] and 0 <= j < mask.shape[1] and mask[i, j]:
            parts.append(g)
    # rounding both ways takes out the steps of the raster
    return unary_union(parts).buffer(0.8).buffer(-1.6).buffer(0.8).simplify(0.2)
