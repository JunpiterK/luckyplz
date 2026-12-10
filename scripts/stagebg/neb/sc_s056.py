"""s056 TARANTULA NEBULA, director's version (2026-12-10), built with dirlib.

30 Doradus: the super star cluster R136 has blown overlapping bubbles in every direction. We see each bubble
as a limb-brightened loop, so the nebula reads as arcs and legs around a bright teal-white heart: the spider.

    python sc_s056.py [sid]
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from dirlib import *        # noqa: F401,F403
import dirlib as dl

HA56 = np.array([1.00, 0.17, 0.16], F32)


def render(sid="s056", seed=56, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    cx, cy = 0.50 * W, 0.275 * H
    d = np.hypot(xx - cx, yy - cy)
    wob = 44 * lo1 + 18 * lo2
    # ---- bubbles: (dx, dy, radius, width, strength). Each is a shell seen as a ring, broken by an angular noise
    rng = np.random.default_rng(seed + 5)
    shells = [(-40, -30, 120, 20, 1.00), (70, 30, 150, 24, 0.90), (-150, 90, 170, 26, 0.80), (160, -150, 190, 28, 0.70),
              (-210, -190, 200, 30, 0.60), (230, 200, 230, 32, 0.55), (-60, 290, 240, 34, 0.50), (330, -20, 180, 28, 0.50),
              (-360, 40, 190, 30, 0.45), (40, -330, 200, 30, 0.45)]
    arcs = np.zeros((H, W), F32)
    fill = np.zeros((H, W), F32)
    for i, (ox, oy, R, wd, sgn) in enumerate(shells):
        bx, by = cx + ox, cy + oy
        ddx, ddy = xx - bx, yy - by
        rr = np.maximum(np.hypot(ddx, ddy) + (0.13 * R) * fnoise((H, W), 2.6, seed + 40 + i, fmin=1 / 700, fmax=1 / 90), 0)
        ang = np.arctan2(ddy, ddx)
        k1, k2, p1, p2 = rng.integers(1, 4), rng.integers(3, 7), rng.uniform(0, 6.28), rng.uniform(0, 6.28)
        part = np.clip(0.55 + 0.45 * np.sin(k1 * ang + p1) + 0.30 * np.sin(k2 * ang + p2), 0.04, 1.3)
        wv = wd * np.clip(1 + 0.6 * lo2, 0.45, 1.9)
        ring = np.exp(-((rr - R) / (0.55 * wv)) ** 2) + 0.30 * np.exp(-((rr - R) / (2.6 * wv)) ** 2)
        arcs += sgn * ring * part
        fill += 0.30 * sgn * np.exp(-(rr / (0.95 * R)) ** 4)
    env = np.exp(-(np.maximum(d + wob, 0) / 560.0) ** 2.6)
    core = np.exp(-(np.maximum(d + 0.5 * wob, 0) / 80.0) ** 1.5)
    EM = (0.36 * arcs + 0.020 * fill + 0.050 * np.exp(-(np.maximum(d + wob, 0) / 330.0) ** 2) + 0.20 * core) * env
    EM = EM * dl.lognormal(seed + 10, sigma=0.40, warp=8.0) * (1 + 0.22 * dl.threads(seed + 12, width=0.42, power=2.0, warp=18.0))
    EM = (EM + 0.012 * np.exp(-(d / 800.0) ** 2)) * (1 + 0.10 * fnoise((H, W), 2.0, seed + 14, fmin=1 / 40, fmax=1 / 4))
    o3 = (0.34 * core + 0.06 * fill * env * np.exp(-(d / 300.0) ** 2)) * dl.lognormal(seed + 16, sigma=0.3, warp=6.0)
    T0.lap("glow")
    tau = dl.dust_noise(seed + 22, level=0.70, soft=1.5, tau=1.5, warp=9.0, aniso=(1.0, 1.5), rot=0.3) * smoothstep(60.0, 200.0, d)
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.7, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4))) * smoothstep(40.0, 140.0, d)
    img = dl.compose(EM, o3, tau, None, ha_col=HA56)
    img = img + np.array([0.80, 0.90, 1.0], F32)[:, None, None] * (0.45 * np.exp(-(d / 16.0) ** 1.4) + 0.08 * np.exp(-d / 60.0))[None]
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(0.50, 0.275, 8.0, (0.84, 0.91, 1.0)), (0.512, 0.282, 4.0, (0.84, 0.91, 1.0)), (0.488, 0.268, 3.4, (0.84, 0.91, 1.0)),
              (0.08, 0.07, 5.0, (1.0, 0.86, 0.66)), (0.92, 0.10, 3.4, None), (0.06, 0.52, 3.2, None), (0.90, 0.58, 3.0, (1.0, 0.84, 0.62))]
    dens = np.clip(0.85 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau, n=125000, gain=1.2, bright=bright, density=dens, cluster=[(cx, cy, 30, 260, 1.0), (cx, cy, 90, 240, 1.0)])
    st = st + starfield(seed + 7, None, n=0, fmin=0.10, fmax=2.2, slope=1.7, gain=1.0, cluster=[(cx, cy, 20, 160, 1.0)])
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.0, desat=0.10, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s056")
