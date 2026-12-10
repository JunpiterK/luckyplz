"""Horsehead silhouette (Barnard 33) as a signed-distance field + cloud body. Reusable shape module.

OUTLINE is in a unit box (x right, y down); the box is drawn BOX_W wide and BOX_H tall (fractions of the frame),
so the head is a chess-knight facing left: heavy muzzle drooping down-left, throat notch, rounded forehead, crown with
a small ear bump at the back, thick neck leaning left rising out of the cloud.
"""
import numpy as np
from base import *

# x: 0 = muzzle tip, 1 = back of neck; y: 0 = crown, 1 = neck root (inside cloud)
OUTLINE = [
    (0.41, 1.10), (0.41, 0.94), (0.40, 0.84), (0.375, 0.765), (0.33, 0.715), (0.275, 0.70),
    (0.22, 0.725), (0.17, 0.775), (0.11, 0.82), (0.05, 0.835), (0.012, 0.80),
    (0.0, 0.72), (0.005, 0.62), (0.04, 0.545), (0.10, 0.48), (0.15, 0.385), (0.21, 0.275),
    (0.30, 0.13), (0.40, 0.065), (0.51, 0.025), (0.62, 0.005), (0.71, 0.0), (0.79, 0.02),
    (0.83, 0.07), (0.82, 0.15), (0.86, 0.22), (0.84, 0.31), (0.88, 0.40), (0.87, 0.50), (0.91, 0.58),
    (0.90, 0.68), (0.93, 0.78), (0.92, 0.88), (0.94, 0.95), (0.96, 1.10),
]
BOX_W, BOX_H = 0.52, 0.36
BOX_X, BOX_Y = 0.20, 0.220


def head_polygon(Wh, Hh, x0=BOX_X, y0=BOX_Y, w=BOX_W, h=BOX_H, outline=None, iters=3):
    pts = [(x, y * 0.88 if y <= 1.0 else y) for x, y in (outline or OUTLINE)]
    P = chaikin(pts, iters, closed=True)
    return [(Wh * (x0 + w * px), Hh * (y0 + h * py)) for px, py in P]


def cloud_field(Hh, Wh, seed, edge_y=0.50, **kw):
    """clean signed distance (px, <0 inside) of head + dark cloud body, before billowing.
    The cloud top is a gently undulating line with 2-3 broad lobes; the neck grows out of it with a fillet."""
    pol = head_polygon(Wh, Hh, **kw)
    sd_h = sdf(poly_mask(pol, Hh, Wh, ss=1))
    xx = np.arange(Wh, dtype=F32)[None, :] / Wh
    yy = np.arange(Hh, dtype=F32)[:, None]
    prof = fnoise((Wh,), 2.6, seed + 1, fmin=1 / 900, fmax=1 / 90)[None, :]
    lobes = 0.012 * np.sin(2 * np.pi * (xx * 1.7 + 0.15)) + 0.008 * np.sin(2 * np.pi * (xx * 3.1 + 0.6))
    base = edge_y * Hh + 0.014 * Hh * prof + lobes * Hh
    base = base + 0.030 * Hh * smoothstep(0.62, 1.0, xx) * 0.0 - 0.020 * Hh * smoothstep(0.55, 1.0, xx) + 0.045 * Hh * np.exp(-((xx - 0.30) / 0.17) ** 2)
    sd_c = (base - yy).astype(F32)
    return smin(sd_h, sd_c, 0.06 * Wh)


if __name__ == "__main__":
    from PIL import Image
    Hh, Wh = 2400, 1200
    sd = cloud_field(Hh, Wh, 3)
    m = (sd < 0).astype(np.uint8) * 255
    im = Image.fromarray(255 - m).resize((300, 600), Image.LANCZOS)
    im.save("C:/code/python/luckyplz/scripts/stagebg/out/work/neb/mask0.png")
