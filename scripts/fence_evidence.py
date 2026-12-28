"""Does the picture of April 2018 show a fence along this line? Used to keep only fences that can be seen.

A fence is a thin line, or the seam between two grounds, that runs on evenly. Its strength along the line is compared with
lines beside it, 1.4 to 4.2 m to both sides: yards are full of edges, so only what stands out of its surroundings counts."""
import numpy as np

ASIDE = np.array([-4.2, -3.5, -2.8, -2.1, -1.4, 1.4, 2.1, 2.8, 3.5, 4.2])


def strength(im, a, b, shift):
    """How clearly a line parallel to a-b shows, `shift` metres beside it."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.hypot(*(b - a))
    d = (b - a) / max(L, 1e-6)
    n = np.array([-d[1], d[0]])
    s = np.arange(0.3, max(L - 0.2, 0.5), 0.45)
    q = a + d * s[:, None] + n * shift
    off = np.array([-0.9, -0.45, 0.0, 0.45, 0.9])
    c = im.sample(q[:, 0, None] + n[0] * off, q[:, 1, None] + n[1] * off)          # points x across x colour
    step = (c[:, 3:].mean(1) - c[:, :2].mean(1)).mean(-1)
    thin = (c[:, 2] - 0.5 * (c[:, 0] + c[:, 4])).mean(-1)
    # even along the line: the mean of the signed values, not of their size, so that scattered spots cancel out
    k = max(3, min(len(s), 9))
    even = lambda v: np.abs(np.convolve(v, np.ones(k) / k, 'valid')).mean()
    return max(even(step), 1.4 * even(thin))


def stands_out(im, a, b):
    """Strength of the line itself (it may lie half a metre off) over what is usual beside it."""
    own = max(strength(im, a, b, o) for o in (-0.5, 0.0, 0.5))
    side = np.array([strength(im, a, b, o) for o in ASIDE])
    return own / (np.median(side) + 2.0), own


# on 900 random lines beside the boundaries 15 % pass by chance, of the walls of the cemetery and the park 88 %
THRESHOLD = 1.7, 8.0


def seen(im, a, b):
    r, own = stands_out(im, a, b)
    return r >= THRESHOLD[0] and own >= THRESHOLD[1]
