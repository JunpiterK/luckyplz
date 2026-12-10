"""s069 RUNNING MAN NEBULA, director's version (2026-12-10), built with dirlib.

NGC 1977, just north of the Orion Nebula: blue starlight scattered off dust around 42 and 45 Orionis, parted
by dark lanes whose shape gives the nebula its name (a figure in mid-stride), with a ribbon of red hydrogen along
its lower edge where the Orion cloud begins.

    python sc_s069.py [sid]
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

BLUE = np.array([0.22, 0.44, 1.00], F32)
HA69 = np.array([1.00, 0.14, 0.22], F32)


def render(sid="s069", seed=69, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    smooth = ((3.0, 1 / 1300, 1 / 150, 1.0), (2.7, 1 / 280, 1 / 36, 0.50), (2.3, 1 / 60, 1 / 8, 0.16))
    s1 = (0.44 * W, 0.215 * H)                       # 42 Ori
    s2 = (0.60 * W, 0.275 * H)                       # 45 Ori
    d1 = np.hypot(xx - s1[0], yy - s1[1])
    d2 = np.hypot(xx - s2[0], yy - s2[1])
    wob = 46 * lo1 + 18 * lo2
    cloud = np.exp(-(np.maximum(np.hypot((xx - 0.50 * W) * 0.90, (yy - 0.245 * H)) + wob, 0) / 400.0) ** 2.2)
    near = np.exp(-(np.maximum(d1 + 0.5 * wob, 0) / 190.0) ** 1.3) + 0.8 * np.exp(-(np.maximum(d2 + 0.5 * wob, 0) / 170.0) ** 1.3)
    refl = (0.085 * cloud + 0.20 * near) * dl.lognormal(seed + 10, sigma=0.50, warp=10.0, bands=smooth)
    # red ribbon along the lower edge, and a faint red wash through the lower cloud
    yb = 0.432 + 0.030 * np.sin(u * 5.0 + 1.0) + 0.025 * lo1
    ribbon = np.exp(-((v - yb) / 0.035) ** 2) * (0.6 + 0.4 * lo2)
    EM = (0.17 * ribbon + 0.030 * np.exp(-((v - 0.40) / 0.10) ** 2)) * dl.lognormal(seed + 12, sigma=0.46, warp=8.0)
    T0.lap("glow")
    # ---- the figure: torso leaning forward, one leg ahead, one trailing, arms out. Soft, smoky, never an outline
    P = lambda a, b: (a * W, b * H)                                     # noqa: E731
    parts = [([P(0.505, 0.175), P(0.495, 0.235), P(0.47, 0.295)], [15, 21, 19]),                       # head + torso
             ([P(0.47, 0.295), P(0.415, 0.345), P(0.40, 0.405)], [17, 13, 9]),                          # trailing leg
             ([P(0.47, 0.295), P(0.545, 0.335), P(0.60, 0.385)], [17, 13, 9]),                          # leading leg
             ([P(0.50, 0.225), P(0.585, 0.205), P(0.635, 0.165)], [11, 9, 6]),                          # arm up
             ([P(0.495, 0.235), P(0.415, 0.245), P(0.365, 0.285)], [11, 9, 6])]                         # arm back
    sd = np.full((H, W), 1e4, F32)
    for pts, rad in parts:
        sd = np.minimum(sd, capsule_sd(H, W, pts, rad))
    lane = (2.6 * smoothstep(26.0, -22.0, sd + 22 * lo2 + 8 * fine)).astype(F32)
    tau = lane + dl.dust_noise(seed + 22, level=0.55, soft=1.5, tau=1.5, warp=9.0, aniso=(1.0, 1.6), rot=0.9)
    tau = tau + dl.dust_noise(seed + 24, level=1.0, soft=1.3, tau=0.5, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    clear = (1 - np.exp(-(d1 / 46.0) ** 2)) * (1 - np.exp(-(d2 / 40.0) ** 2))
    tau = (tau * clear).astype(F32)
    img = dl.compose(EM, None, tau, None, refl=refl, ha_col=HA69, refl_col=BLUE)
    for dd, g in ((d1, 1.0), (d2, 0.7)):
        img = img + np.array([0.82, 0.90, 1.0], F32)[:, None, None] * (g * (1.8 * np.exp(-(dd / 11.0) ** 1.6) + 0.22 * np.exp(-dd / 46.0)))[None]
    img *= (1 - 0.93 * smoothstep(0.50, 0.66, v))[None]
    T0.lap("compose")
    bright = [(s1[0] / W, s1[1] / H, 22.0, (0.84, 0.91, 1.0)), (s2[0] / W, s2[1] / H, 14.0, (0.84, 0.91, 1.0)),
              (0.33, 0.13, 4.0, (0.84, 0.91, 1.0)), (0.70, 0.10, 3.4, None), (0.10, 0.36, 3.6, (1.0, 0.86, 0.66)),
              (0.90, 0.42, 3.0, None), (0.18, 0.62, 2.8, None), (0.78, 0.66, 2.6, None)]
    dens = np.clip(0.80 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau * 1.3 + 0.9 * cloud, n=110000, gain=1.2, bright=bright, density=dens, fg=0.06)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.118, sat=1.06, desat=0.06, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s069")
