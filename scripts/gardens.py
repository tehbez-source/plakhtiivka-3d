"""Vegetable gardens where the pictures show worked soil, plot by plot.

In April 2018 nearly every garden was ploughed: brown soil, redder than anything that grows. The soil is cut into plots
along the grass balks, hedges and changes of colour that can be seen, and every plot is filled with rectangles laid along
it. What was grass in 2018 counts as a garden only if it was bare soil in March 2024.

    beds(old, new, blocked, axis) -> [[cx, cz, length, width, angle], ...] ; plots wider than a house plot are divided
"""
import math
import cv2
import numpy as np

STEP = 0.5                      # metres of a pixel
TILE, LAP = 300.0, 45.0         # worked through in squares with an overlap
SHORT, SMALL = 4.5, 70.0        # narrowest bed, smallest bed (m2)
WIDE = 27.0                     # a garden wider than this along the street belongs to several houses


def soil_2018(rgb):
    r, g, b = np.moveaxis(rgb, -1, 0)
    lum = (r + g + b) / 3
    return (r - g > 2.5) & (r - b > 12) & (lum > 42) & (lum < 158)


def soil_2024(rgb):
    r, g, b = np.moveaxis(rgb, -1, 0)
    return (g - r < 9) & (r - b > 4) & ((r + g + b) / 3 < 76)


def smooth(rgb):
    return cv2.pyrMeanShiftFiltering(np.clip(rgb, 0, 255).astype(np.uint8), 5, 9).astype(np.float32)


def largest(mask):
    """The largest rectangle of ones: row, column, height, width."""
    h, w = mask.shape
    up, best = np.zeros(w, np.int32), (0, 0, 0, 0, 0)
    for i in range(h):
        up = np.where(mask[i], up + 1, 0)
        stack = []
        row = up.tolist() + [0]
        for j, v in enumerate(row):
            start = j
            while stack and stack[-1][1] >= v:
                start, hh = stack.pop()
                if hh * (j - start) > best[0]:
                    best = (hh * (j - start), i - hh + 1, start, hh, j - start)
            stack.append((start, v))
    return best[1:]


def fill(mask, ang, x0, z0):
    """Rectangles that cover a plot; mask in pixels of STEP with its corner at (x0, z0)."""
    n = 2                                                       # the search runs on a grid of a metre
    js, iis = np.nonzero(mask)
    cx, cz = iis.mean(), js.mean()
    c, s = math.cos(ang), math.sin(ang)
    u, v = (iis - cx) * c + (js - cz) * s, -(iis - cx) * s + (js - cz) * c
    u0, v0 = u.min(), v.min()
    W, H = int((u.max() - u0) / n) + 2, int((v.max() - v0) / n) + 2
    U, V = np.meshgrid((np.arange(W) + .5) * n + u0, (np.arange(H) + .5) * n + v0)
    M = cv2.remap(mask.astype(np.float32), (cx + U * c - V * s).astype(np.float32), (cz + U * s + V * c).astype(np.float32), cv2.INTER_LINEAR) > 0.5
    M = cv2.morphologyEx(M.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
    out = []
    for _ in range(9):
        i, j, h, w = largest(M)
        k = n * STEP
        if h * w * k * k < SMALL or min(h, w) * k < SHORT:
            break
        M[max(i - 1, 0):i + h + 1, max(j - 1, 0):j + w + 1] = False
        uu, vv = u0 + (j + w / 2) * n, v0 + (i + h / 2) * n
        out.append((x0 + (cx + uu * c - vv * s) * STEP, z0 + (cz + uu * s + vv * c) * STEP, w * k, h * k))
    return out


def beds(old, new, blocked, axis, bounds, shift=(1.4, 2.0)):
    """old, new: pictures (z18.Imagery); blocked(X, Z) -> bool array; axis(x, z) -> direction of the plots, away from the street."""
    bx0, bz0, bx1, bz1 = bounds
    result = []
    n = int((TILE + 2 * LAP) / STEP)
    for tz in np.arange(bz0, bz1, TILE):
        for tx in np.arange(bx0, bx1, TILE):
            if axis(tx + TILE / 2, tz + TILE / 2, 130 + 0.75 * TILE) is None:
                continue                                       # no house near by
            x0, z0 = tx - LAP, tz - LAP
            X, Z = np.meshgrid(x0 + (np.arange(n) + .5) * STEP, z0 + (np.arange(n) + .5) * STEP)
            stop = blocked(X, Z)
            if stop.all():
                continue
            a = smooth(old.sample(X, Z))
            b = smooth(new.sample(X + shift[0], Z + shift[1]))
            sa, sb = soil_2018(a), soil_2024(b)
            y = old.sample(X, Z).mean(-1)
            rough = np.sqrt(np.maximum(cv2.blur(y * y, (13, 13)) - cv2.blur(y, (13, 13)) ** 2, 0))
            sa &= (a.mean(-1) < 100) | (rough < 13)                # pale and uneven: a yard
            grey = a.sum(-1) < 90                                  # crowns and their shadows
            soil = (sa | (sb & ~grey & (a[..., 1] - a[..., 0] < 34))) & ~stop
            soil = cv2.medianBlur(soil.astype(np.uint8), 5).astype(bool)
            # borders: a change of colour between two smooth fields, or a thin line of another colour
            lab = cv2.cvtColor(np.clip(a, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
            lab = cv2.GaussianBlur(lab, (0, 0), 1.2)
            edge = sum(np.hypot(cv2.Sobel(lab[..., k], cv2.CV_32F, 1, 0), cv2.Sobel(lab[..., k], cv2.CV_32F, 0, 1)) for k in range(3))
            core = soil & (edge < 24)
            core = cv2.erode(core.astype(np.uint8), np.ones((3, 3), np.uint8))
            count, label, stats, centre = cv2.connectedComponentsWithStats(core, connectivity=4)
            for k in range(1, count):
                i, j, w, h, area = stats[k]
                if area * STEP ** 2 < SMALL * 0.6:
                    continue
                gx, gz = x0 + centre[k][0] * STEP, z0 + centre[k][1] * STEP
                if not (tx <= gx < tx + TILE and tz <= gz < tz + TILE):
                    continue
                way = axis(gx, gz)
                if way is None:
                    continue
                part = cv2.copyMakeBorder((label[j:j + h, i:i + w] == k).astype(np.uint8), 3, 3, 3, 3, cv2.BORDER_CONSTANT)
                part = cv2.dilate(part, np.ones((3, 3), np.uint8))
                for cx, cz, L, W in fill(part, way, x0 + (i - 3) * STEP, z0 + (j - 3) * STEP):
                    parts = max(1, round(W / 18)) if W > WIDE else 1
                    for q in range(parts):
                        d = (q + .5) / parts * W - W / 2
                        result.append([cx - d * math.sin(way), cz + d * math.cos(way), L, W / parts - (0.5 if parts > 1 else 0), way])
    return result
