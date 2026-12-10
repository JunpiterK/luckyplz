"""s041 ETA CARINAE / HOMUNCULUS, director's version (2026-12-10), built with the nebula toolkit (neb/dirlib).

Two dusty lobes thrown out by the star in the 1840s, lit from inside so they glow cream-orange, with a thin skirt
around the waist; older ejecta glow red around them. Everything soft-edged and mottled, no outlines.

    python dir_s041.py [sid]
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
NEB = os.path.join(os.path.dirname(HERE), 'neb')
if NEB not in sys.path:
    sys.path.insert(0, NEB)
from dirlib import *        # noqa: F401,F403
import dirlib as dl

CREAM = np.array([1.00, 0.70, 0.40], F32)
RED = np.array([1.00, 0.16, 0.24], F32)


def render(sid="s041", seed=41, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    v = yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    n1 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    n2 = fnoise((H, W), 2.4, seed + 3, fmin=1 / 140, fmax=1 / 16)
    cx, cy = 0.50 * W, 0.272 * H
    th = -1.05                                         # lobe axis: lower-left to upper-right, steep
    dx, dy = xx - cx, yy - cy
    p = dx * np.cos(th) + dy * np.sin(th)
    q = -dx * np.sin(th) + dy * np.cos(th)

    def lobe(sign, c, a, b):
        pp = (p * sign - c) / a
        egg = 1.0 + 0.16 * np.clip(pp, -1, 1)                                  # narrower toward the star
        f = np.maximum(np.hypot(pp, q / (b * egg)) + 0.035 * n1 + 0.035 * n2, 0)
        fill = 1 - smoothstep(0.80, 1.06, f)
        ring = np.exp(-((f - 0.90) / 0.11) ** 2)
        return fill, ring, f

    f1, r1, e1 = lobe(+1, 158.0, 172.0, 138.0)        # upper-right (far) lobe
    f2, r2, e2 = lobe(-1, 150.0, 164.0, 134.0)        # lower-left (near) lobe
    cauli = dl.lognormal(seed + 20, sigma=0.43, warp=5.0, bands=((2.5, 1 / 150, 1 / 22, 1.0), (2.1, 1 / 36, 1 / 5, 0.55)))
    big = dl.lognormal(seed + 21, sigma=0.28, warp=8.0)
    L = (0.50 * (0.62 * f1 + 0.48 * r1) + 0.62 * (0.62 * f2 + 0.48 * r2)) * cauli * big
    rr = np.hypot(dx, dy)
    skirt = np.exp(-(p / 20.0) ** 2) * np.exp(-(np.abs(q) / 190.0) ** 1.7) * (1 - np.exp(-(rr / 26.0) ** 2))
    L = L + 0.30 * skirt * dl.lognormal(seed + 22, sigma=0.55, warp=4.0, bands=((2.4, 1 / 90, 1 / 8, 1.0),))
    core = 0.9 * np.exp(-(rr / 42.0) ** 1.5) + 0.35 * np.exp(-rr / 90.0)
    # older ejecta: ragged red glow well outside the lobes
    env = np.exp(-(np.maximum(np.hypot(p / 1.25, q) + 70 * lo1 + 30 * n1, 0) / 360.0) ** 2.2)
    ha = 0.085 * env * dl.lognormal(seed + 24, sigma=0.62, warp=8.0)
    ha = ha + 0.030 * np.exp(-(np.maximum(np.hypot(xx - 0.24 * W, yy - 0.10 * H) + 80 * lo1, 0) / 300.0) ** 2) * dl.lognormal(seed + 25, sigma=0.5, warp=8.0)
    T0.lap("glow")
    inside = np.maximum(f1, f2)
    tau_l = 0.9 * inside * smoothstep(0.75, 1.9, dl.lognormal(seed + 30, sigma=0.7, warp=5.0,
                                                              bands=((2.4, 1 / 110, 1 / 12, 1.0), (2.0, 1 / 26, 1 / 4, 0.5))))
    tau_o = dl.dust_noise(seed + 32, level=0.75, soft=1.5, tau=1.4, warp=9.0) * (1 - inside)
    tau = (tau_l + tau_o).astype(F32)
    lobe_rgb = CREAM[:, None, None] * (L * np.exp(-1.0 * tau))[None]
    hot = np.array([1.0, 0.90, 0.72], F32)[:, None, None] * core[None]
    img = dl.compose(ha, None, tau, None, extra=lobe_rgb + hot, ha_col=RED)
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(cx / W, cy / H, 24.0, (1.0, 0.93, 0.80)), (0.12, 0.085, 14.0, None), (0.80, 0.07, 6.5, (0.80, 0.88, 1.0)),
              (0.88, 0.12, 5.5, (0.80, 0.88, 1.0)), (0.74, 0.13, 4.5, (0.82, 0.90, 1.0)), (0.90, 0.20, 5.0, (0.80, 0.88, 1.0)),
              (0.10, 0.52, 3.6, None), (0.86, 0.50, 3.4, (1.0, 0.84, 0.62))]
    dens = np.clip(0.9 + 0.2 * lo1, 0.4, 1.0)
    st = dl.stars(seed, tau, n=110000, gain=1.0, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.105, sat=1.03, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s041")
