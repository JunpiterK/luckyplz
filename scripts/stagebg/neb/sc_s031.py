"""s031 TRIFID NEBULA, director's version (2026-12-10), built with dirlib.

M20: a round red emission cloud cut into three by thin dust lanes that meet beside the bright multiple star at
its heart, with a blue reflection cloud hanging beside it. A rich Sagittarius star field all around.

    python sc_s031.py [sid]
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


def lane(H, W, cx, cy, ang, length, bend, r0, r1, rng):
    pts, n = [], 7
    for t in np.linspace(0.0, 1, n):
        a = ang + bend * t * t + 0.05 * np.sin(5.0 * t + ang)
        pts.append((cx + length * t * np.cos(a), cy + length * t * np.sin(a)))
    return capsule_sd(H, W, pts, list(np.linspace(r0, r1, n)))


def render(sid="s031", seed=31, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    cx, cy, Rr = 0.47 * W, 0.285 * H, 330.0
    r = np.maximum(np.hypot(xx - cx, (yy - cy) * 0.96) + 46 * lo1 + 16 * lo2, 0)
    red = np.exp(-(r / Rr) ** 2.8) * (0.55 + 0.45 * np.exp(-(r / (0.55 * Rr)) ** 2))
    bx, by, Rb = 0.60 * W, 0.470 * H, 270.0
    rb = np.maximum(np.hypot((xx - bx) * 1.0, (yy - by) * 1.1) + 40 * lo2 + 30 * lo1, 0)
    blue = np.exp(-(rb / Rb) ** 2.0)
    halo = 0.035 * np.exp(-(np.hypot(xx - cx, yy - cy - 120) / 780.0) ** 2)
    EM = 0.30 * (red * np.exp(0.30 * lo1) + halo) * dl.lognormal(seed + 10, sigma=0.46, warp=8.0)
    EM = EM * (1 + 0.10 * fnoise((H, W), 2.0, seed + 14, fmin=1 / 40, fmax=1 / 4))
    o3 = 0.20 * np.exp(-(r / (0.38 * Rr)) ** 2) * dl.lognormal(seed + 16, sigma=0.3, warp=6.0)
    # reflection cloud: smoother, slightly streaky, lit by its own star
    refl = 0.115 * blue * dl.lognormal(seed + 18, sigma=0.42, warp=10.0, bands=((3.0, 1 / 1200, 1 / 140, 1.0), (2.7, 1 / 260, 1 / 40, 0.45)))
    refl = refl * (1 + 0.5 * np.exp(-(rb / 60.0) ** 2))
    T0.lap("glow")
    # ---- dust: the three lanes, a few offshoots, soft mottling over both clouds
    rng = np.random.default_rng(seed + 30)
    jx, jy = cx + 16, cy + 22                                      # the lanes meet just beside the star
    sd = np.full((H, W), 1e4, F32)
    for ang, ln, bend, r1 in [(-1.72, 350, 0.20, 23), (0.40, 365, -0.26, 26), (2.52, 345, 0.22, 22)]:
        sd = np.minimum(sd, lane(H, W, jx, jy, ang, ln, bend, 8.0, r1, rng))
    sd = np.minimum(sd, lane(H, W, jx + 120, jy + 60, 1.25, 150, -0.3, 6.0, 12, rng))       # a spur off the eastern lane
    tau_l = (3.2 * smoothstep(7.0, -10.0, sd + 6 * lo2 + 4 * fine)).astype(F32)
    tau = tau_l + dl.dust_noise(seed + 22, level=0.75, soft=1.4, tau=1.3, warp=8.0, aniso=(1.0, 1.5), rot=0.9)
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.7, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    tau = tau * (0.25 + 0.75 * np.clip(red + blue, 0, 1) ** 0.5)          # the dust we see is the dust in front of light
    rim = dl.fronts(tau_l, cx, cy, xx, yy, sigma=3.0, reach=300.0) * ndi.gaussian_filter(EM, 6.0) * 0.5
    img = dl.compose(EM, o3, tau, rim, refl=refl)
    img *= (1 - 0.93 * smoothstep(0.56, 0.72, v))[None]
    T0.lap("compose")
    bright = [(cx / W, cy / H, 9.0, (0.86, 0.92, 1.0)), (cx / W + 0.012, cy / H + 0.004, 3.5, (0.86, 0.92, 1.0)),
              (bx / W, by / H, 5.0, (0.90, 0.94, 1.0)), (0.12, 0.09, 6.5, (1.0, 0.86, 0.66)), (0.88, 0.13, 4.0, None),
              (0.08, 0.50, 3.2, None), (0.93, 0.36, 2.8, (1.0, 0.84, 0.62)), (0.25, 0.68, 3.0, None)]
    dens = np.clip(0.85 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau, n=125000, gain=1.2, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.0, desat=0.10, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s031")
