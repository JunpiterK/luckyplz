"""s044 NORTH AMERICA NEBULA, director's version (2026-12-10), built with dirlib.

NGC 7000 as it sits in the sky with north up: the continent of red hydrogen, the dark cloud that makes the Gulf
of Mexico and the 'Atlantic', the bright Cygnus Wall along the Mexican coast, and the Pelican glowing at the right
edge across the dark lane. The field is the Cygnus Milky Way: stars everywhere except through the dark cloud.

    python sc_s044.py [sid]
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

CONTINENT = [(0.06, 0.10), (0.18, 0.055), (0.36, 0.045), (0.56, 0.055), (0.72, 0.085), (0.80, 0.16), (0.79, 0.25), (0.72, 0.32),
             (0.735, 0.385), (0.70, 0.425), (0.655, 0.375), (0.58, 0.352), (0.50, 0.355), (0.435, 0.385), (0.405, 0.44),
             (0.42, 0.50), (0.47, 0.535), (0.525, 0.53), (0.51, 0.575), (0.44, 0.60), (0.36, 0.545), (0.29, 0.455),
             (0.21, 0.37), (0.12, 0.29), (0.05, 0.19)]
GULF = [(0.455, 0.40), (0.52, 0.375), (0.60, 0.378), (0.665, 0.40), (0.70, 0.45), (0.74, 0.40), (0.80, 0.30), (0.86, 0.16),
        (0.90, 0.03), (0.99, 0.03), (0.97, 0.22), (0.92, 0.40), (0.86, 0.52), (0.74, 0.60), (0.62, 0.62), (0.55, 0.56),
        (0.545, 0.515), (0.48, 0.515), (0.44, 0.475)]


def shape_sd(pts):
    p = chaikin([(x * WH, y * HH) for x, y in pts], 3, closed=True)
    return sdf(poly_mask([(float(x), float(y)) for x, y in p], HH, WH, ss=1)).astype(F32)


def render(sid="s044", seed=44, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    sdc = shape_sd(CONTINENT)
    sdg = shape_sd(GULF)
    T0.lap("shapes")
    body = smoothstep(70.0, -150.0, sdc + 60 * lo1 + 24 * lo2)
    pel = np.exp(-(((u - 1.00) / 0.13) ** 2 + ((v - 0.33) / 0.10) ** 2)) * (0.75 + 0.25 * lo2)
    env = body * np.exp(0.40 * lo1) + 0.55 * pel + 0.030 * np.exp(-(((u - 0.45) / 0.7) ** 2 + ((v - 0.30) / 0.36) ** 2))
    # the Cygnus Wall: the coast that faces the dark cloud burns brightest
    coast = np.exp(-np.maximum(sdg, 0) / 26.0) * smoothstep(-14.0, 4.0, sdg) * smoothstep(0.34, 0.42, v) * (1 - smoothstep(0.56, 0.66, u)) * body
    env = env * (1 + 3.2 * coast)
    env = (env * (1 - 0.93 * smoothstep(0.54, 0.70, v))).astype(F32)
    EM = 0.26 * env * dl.lognormal(seed + 10, sigma=0.50, warp=8.0)
    EM = EM * (1 + 0.10 * dl.threads(seed + 12, width=0.5, power=1.5)) * (1 + 0.10 * fnoise((H, W), 2.0, seed + 14, fmin=1 / 40, fmax=1 / 4))
    o3 = 0.22 * coast * dl.lognormal(seed + 16, sigma=0.3, warp=6.0)
    T0.lap("glow")
    # ---- dust: the dark cloud (Gulf + Atlantic), soft lanes across the continent, fine mottling
    edge_n = 34 * lo2 + 12 * fnoise((H, W), 2.2, seed + 21, fmin=1 / 70, fmax=1 / 8)
    tau_g = (3.3 * smoothstep(34.0, -70.0, sdg + 20.0 + edge_n)).astype(F32)
    tau = tau_g * (1 - 0.85 * smoothstep(0.58, 0.72, v))
    tau = tau + dl.dust_noise(seed + 22, level=0.60, soft=1.5, tau=1.7, warp=9.0, aniso=(1.0, 1.6), rot=-0.6) * body
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.8, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    rim = dl.fronts(tau_g, 0.64 * W, 0.47 * H, xx, yy, sigma=5.0, reach=420.0) * ndi.gaussian_filter(EM, 8.0) * 0.35
    img = dl.compose(EM, o3, tau, rim, ha_col=np.array([1.00, 0.155, 0.115], F32))    # deep red, a little orange
    T0.lap("compose")
    bright = [(0.86, 0.075, 9.0, (0.85, 0.90, 1.0)), (0.13, 0.42, 4.2, (1.0, 0.84, 0.62)), (0.60, 0.20, 3.0, None), (0.30, 0.13, 2.6, None),
              (0.92, 0.55, 3.6, None), (0.22, 0.62, 3.2, (0.85, 0.9, 1.0)), (0.70, 0.70, 2.6, None)]
    dens = np.clip(0.80 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau * 1.25, n=130000, gain=1.2, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.0, desat=0.10, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s044")
