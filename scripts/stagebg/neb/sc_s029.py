"""s029 LAGOON NEBULA, director's version (2026-12-10), built with dirlib.

M8: a wide red cloud parted by the dark 'lagoon' lane. West of the lane the Hourglass core burns pink-white
around Herschel 36; east of it sits the young cluster NGC 6530. Dense Sagittarius star field.

    python sc_s029.py [sid]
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


def render(sid="s029", seed=29, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    wob = 50 * lo1 + 18 * lo2
    wx, wy, Rw = 0.66 * W, 0.255 * H, 360.0                        # west lobe with the core
    ex, ey, Re = 0.30 * W, 0.335 * H, 370.0                        # east lobe with the cluster
    rw = np.maximum(np.hypot(xx - wx, (yy - wy) * 0.95) + wob, 0)
    re = np.maximum(np.hypot(xx - ex, (yy - ey) * 0.90) + wob, 0)
    hx, hy = 0.675 * W, 0.262 * H                                  # Hourglass / Herschel 36
    rc = np.hypot(xx - hx, yy - hy)
    env = np.exp(-(rw / Rw) ** 2.4) * (0.50 + 0.50 * np.exp(-(rw / (0.5 * Rw)) ** 2)) + 0.62 * np.exp(-(re / Re) ** 2.4)
    env = env * np.exp(0.32 * lo1) + 0.040 * np.exp(-(((u - 0.5) / 0.8) ** 2 + ((v - 0.30) / 0.34) ** 2))
    core = np.exp(-(rc / 85.0) ** 1.6)
    EM = 0.27 * (env + 1.5 * core) * dl.lognormal(seed + 10, sigma=0.48, warp=8.0)
    EM = EM * (1 + 0.10 * fnoise((H, W), 2.0, seed + 14, fmin=1 / 40, fmax=1 / 4))
    o3 = 0.27 * (np.exp(-(rc / 120.0) ** 1.5) + 0.25 * np.exp(-(rw / (0.45 * Rw)) ** 2)) * dl.lognormal(seed + 16, sigma=0.3, warp=6.0)
    T0.lap("glow")
    # ---- dust: the lagoon lane, a branch, curling fingers near the core, soft mottling
    main = capsule_sd(H, W, [(0.16 * W, 0.50 * H), (0.30 * W, 0.415 * H), (0.42 * W, 0.335 * H), (0.50 * W, 0.255 * H), (0.56 * W, 0.165 * H), (0.66 * W, 0.075 * H)],
                      [34, 30, 24, 20, 22, 30])
    br = capsule_sd(H, W, [(0.42 * W, 0.335 * H), (0.36 * W, 0.26 * H), (0.27 * W, 0.20 * H), (0.16 * W, 0.17 * H)], [14, 11, 9, 12])
    f1 = capsule_sd(H, W, [(0.58 * W, 0.30 * H), (0.63 * W, 0.315 * H), (0.70 * W, 0.305 * H)], [3, 6, 4])
    f2 = capsule_sd(H, W, [(0.74 * W, 0.215 * H), (0.78 * W, 0.24 * H), (0.80 * W, 0.28 * H)], [3, 6, 5])
    sd = np.minimum(np.minimum(main, br), np.minimum(f1, f2))
    tau_l = (3.0 * smoothstep(16.0, -22.0, sd + 22 * lo2 + 7 * fine)).astype(F32)
    tau = tau_l + dl.dust_noise(seed + 22, level=0.65, soft=1.5, tau=1.5, warp=9.0, aniso=(1.0, 1.7), rot=0.75)
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.7, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    tau = tau * (0.25 + 0.75 * np.clip(env, 0, 1) ** 0.5)
    rim = dl.fronts(tau_l, hx, hy, xx, yy, sigma=3.5, reach=380.0) * ndi.gaussian_filter(EM, 6.0) * 0.5
    img = dl.compose(EM, o3, tau, rim, ha_col=np.array([1.00, 0.18, 0.23], F32))      # pink
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(hx / W, hy / H, 6.5, (0.90, 0.94, 1.0)), (0.61, 0.245, 5.5, (0.86, 0.92, 1.0)), (0.33, 0.30, 4.6, (0.84, 0.90, 1.0)),
              (0.29, 0.325, 3.6, (0.84, 0.90, 1.0)), (0.36, 0.345, 3.0, (0.86, 0.92, 1.0)), (0.09, 0.07, 5.0, (1.0, 0.86, 0.66)),
              (0.90, 0.47, 3.6, None), (0.14, 0.62, 3.2, None)]
    dens = np.clip(0.85 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau, n=125000, gain=1.2, bright=bright, density=dens, cluster=[(ex + 20, ey - 40, 95, 240, 1.0)])
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.0, desat=0.10, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s029")
