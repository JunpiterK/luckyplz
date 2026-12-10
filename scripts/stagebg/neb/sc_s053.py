"""s053 IRIS NEBULA, director's version (2026-12-10), built with dirlib.

NGC 7023: one hot star inside a vast brown dust cloud. The star has blown a cavity whose walls scatter its light
blue, in petals parted by darker dust; farther out the cloud is only a brown-grey veil that hides the stars behind
it, so the flower sits in a patch of sky with few stars and the rich field returns toward the edges.

    python sc_s053.py [sid]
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

BROWN = np.array([0.50, 0.38, 0.30], F32)
IRIS = np.array([0.20, 0.42, 1.00], F32)


def render(sid="s053", seed=53, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    sx, sy = 0.50 * W, 0.285 * H
    d = np.hypot(xx - sx, yy - sy)
    r = np.maximum(d + 40 * lo1 + 16 * lo2, 0)
    smooth = ((3.0, 1 / 1300, 1 / 150, 1.0), (2.7, 1 / 280, 1 / 36, 0.50), (2.3, 1 / 60, 1 / 8, 0.16))
    # the lit cavity: bright scalloped walls close in, a wide soft halo
    petal = np.exp(-(r / 185.0) ** 1.25) * dl.lognormal(seed + 10, sigma=0.55, warp=10.0, bands=smooth)
    halo = np.exp(-(r / 470.0) ** 1.5) * dl.lognormal(seed + 12, sigma=0.45, warp=10.0, bands=smooth)
    refl = 0.42 * petal + 0.050 * halo
    T0.lap("glow")
    # ---- dust: the big cloud (hides stars, faintly brown), darker lanes between the petals
    cloud_env = np.exp(-(np.maximum(np.hypot((xx - sx) * 0.95, (yy - sy - 60) * 0.80) + 130 * lo1, 0) / 640.0) ** 2.4)
    veil = (2.6 * cloud_env * (0.55 + 0.45 * smoothstep(-0.6, 0.9, multi((H, W), seed + 20, list(smooth))))).astype(F32)
    veil = veil + dl.dust_noise(seed + 22, level=0.5, soft=1.4, tau=1.4, warp=9.0, aniso=(1.0, 1.6), rot=0.6) * cloud_env
    # petals: the cavity wall is lumpy, so the scattered light comes in lobes with dim dusty gaps between them
    lobes = multi((H, W), seed + 30, [(2.8, 1 / 520, 1 / 110, 1.0), (2.5, 1 / 160, 1 / 30, 0.40)])
    lobes = warp_by(lobes, seed + 31, 14.0, fmin=1 / 700, fmax=1 / 160)
    gap = smoothstep(0.45, -1.05, lobes)                                    # 1 in the gaps
    refl = refl * (1 - 0.66 * gap * smoothstep(40.0, 110.0, d))
    clear = 1 - np.exp(-(d / 80.0) ** 2)
    tau_front = (1.2 * gap * smoothstep(60.0, 150.0, d) * np.exp(-(d / 520.0) ** 2)
                 + dl.dust_noise(seed + 24, level=1.0, soft=1.3, tau=0.45, warp=5.0,
                                 bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))).astype(F32) * clear
    img = dl.compose(np.zeros((H, W), F32), None, tau_front, None, refl=refl, refl_col=IRIS)
    # the petals turn white-blue at the star, and the cloud itself shows as a dim brown veil lit from inside
    img = img + np.array([0.80, 0.88, 1.0], F32)[:, None, None] * (0.07 * np.exp(-(r / 55.0) ** 1.3) * np.exp(-0.8 * tau_front))[None]
    lit = (0.014 + 0.030 * np.exp(-d / 420.0)) * (1 - 0.75 * np.exp(-(d / 250.0) ** 2))
    img = img + BROWN[:, None, None] * (lit * np.minimum(veil, 2.6) * (0.75 + 0.25 * lo2) * np.exp(-0.5 * tau_front))[None]
    img = img + np.array([0.85, 0.92, 1.0], F32)[:, None, None] * (2.4 * np.exp(-(d / 12.0) ** 1.6) + 0.30 * np.exp(-d / 45.0))[None]
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(sx / W, sy / H, 30.0, (0.86, 0.92, 1.0)), (0.10, 0.07, 5.0, (1.0, 0.86, 0.66)), (0.90, 0.12, 3.6, None),
              (0.06, 0.47, 3.4, None), (0.94, 0.50, 3.0, (1.0, 0.84, 0.62)), (0.22, 0.66, 3.2, None), (0.74, 0.72, 2.6, None)]
    hide = (veil * 1.5 + tau_front) * (1 - 0.8 * smoothstep(0.50, 0.68, v))
    st = dl.stars(seed, hide, n=120000, gain=1.2, bright=bright, fg=0.05)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.118, sat=1.10, desat=0.04, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s053")
