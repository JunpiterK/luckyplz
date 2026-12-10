"""s061 CONE NEBULA, director's version (2026-12-10), built with dirlib.

NGC 2264: a dark cone of dust rising out of the bottom of the frame into red hydrogen glow, its tip eroded and
rimmed with light by the hot star S Monocerotis above it. Blue haze around that star, fine 'fox fur' streaks in
the gas streaming away from it.

    python sc_s061.py [sid]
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

HA61 = np.array([1.00, 0.14, 0.17], F32)


def render(sid="s061", seed=61, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    sx, sy = 0.60 * W, 0.075 * H                                   # S Mon
    d = np.hypot(xx - sx, yy - sy)
    # ---- glow: a sheet of hydrogen across the upper frame, brighter toward the star, streaked away from it
    sheet = np.exp(-(np.maximum(v + 0.05 * lo1, 0) / 0.42) ** 2.6) * (0.55 + 0.45 * np.exp(-(d / 900.0) ** 2))
    fur = fnoise((H, W), 2.2, seed + 9, fmin=1 / 260, fmax=1 / 8, aniso=(1.0, 7.0), rot=1.35)
    fur = warp_by(fur, seed + 10, 16.0, fmin=1 / 700, fmax=1 / 160)
    EM = 0.24 * sheet * np.exp(0.32 * lo1) * dl.lognormal(seed + 11, sigma=0.44, warp=8.0) * np.exp(0.20 * fur)
    EM = EM * (1 + 0.10 * fnoise((H, W), 2.0, seed + 14, fmin=1 / 40, fmax=1 / 4))
    EM = EM * (1 + 0.9 * np.exp(-(np.hypot(xx - 0.455 * W, yy - 0.30 * H) / 300.0) ** 2))
    refl = 0.11 * np.exp(-(np.maximum(d + 40 * lo2, 0) / 260.0) ** 1.4) * dl.lognormal(seed + 16, sigma=0.4, warp=10.0,
                                                                                    bands=((3.0, 1 / 1200, 1 / 140, 1.0), (2.7, 1 / 260, 1 / 40, 0.45)))
    T0.lap("glow")
    # ---- the cone: apex near (0.46, 0.27), widening down and out of frame, edges eaten into knots
    ax, ay = 0.455 * W, 0.270 * H
    t = np.clip((yy - ay) / (0.80 * H), 0, 1)
    axis_x = ax + 60.0 * t + 46.0 * np.sin(3.0 * t + 0.5) * t
    half = 9.0 + 470.0 * t ** 1.08
    sdc = np.abs(xx - axis_x) - half
    sdc = np.where(yy < ay, np.hypot(xx - ax, yy - ay) - 9.0, sdc)
    sdc = sdc + 15 * lo2 * (0.4 + t) + 4 * fine
    tau_c = (5.0 * smoothstep(8.0, -16.0, sdc)).astype(F32)
    knots = np.full((H, W), 1e4, F32)
    rng = np.random.default_rng(seed + 30)
    for _ in range(3):
        tt = rng.uniform(0.02, 0.35)
        side = rng.choice([-1, 1])
        kx = ax + 60 * tt + side * (9 + 470 * tt ** 1.08 + rng.uniform(14, 50))
        ky = ay + tt * 0.80 * H + rng.uniform(-30, 30)
        knots = np.minimum(knots, blob_sd(H, W, kx, ky, rng.uniform(4, 10)))
    tau_c = tau_c + (3.0 * smoothstep(4.0, -6.0, knots + 5 * fine)).astype(F32)
    tau = tau_c + dl.dust_noise(seed + 22, level=0.80, soft=1.5, tau=1.2, warp=9.0, aniso=(1.0, 1.8), rot=1.2)
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.7, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    rim = dl.fronts(tau_c, sx, sy, xx, yy, sigma=3.0, reach=900.0) * (0.16 + 0.50 * np.exp(-np.maximum(yy - ay, 0) / 300.0)) * (0.7 + 0.3 * lo2)
    img = dl.compose(EM, None, tau, rim, refl=refl, ha_col=HA61, rim_col=np.array([1.0, 0.66, 0.52], F32))
    img = img + np.array([0.80, 0.88, 1.0], F32)[:, None, None] * (1.6 * np.exp(-(d / 13.0) ** 1.6) + 0.24 * np.exp(-d / 50.0))[None]
    img *= (1 - 0.93 * smoothstep(0.50, 0.68, v))[None]
    T0.lap("compose")
    bright = [(sx / W, sy / H, 30.0, (0.84, 0.91, 1.0)), (0.20, 0.13, 4.0, (0.84, 0.91, 1.0)), (0.83, 0.20, 3.6, (0.84, 0.91, 1.0)),
              (0.30, 0.045, 3.0, None), (0.92, 0.36, 3.0, (1.0, 0.84, 0.62)), (0.07, 0.40, 3.4, None), (0.88, 0.62, 2.6, None)]
    dens = np.clip(0.85 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau * 1.2, n=120000, gain=1.2, bright=bright, density=dens, fg=0.03)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.0, desat=0.10, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s061")
