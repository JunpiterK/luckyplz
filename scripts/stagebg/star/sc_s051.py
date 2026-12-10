"""s051 DUMBBELL NEBULA, director's version (2026-12-10), built with the nebula toolkit (neb/dirlib).

M27: a dying star's shed shell seen from the side. The dense waist glows as an "apple core" with two bright red
end caps; thinner teal gas fills the ears on either side; all of it soft-edged, no outline.

    python dir_s051.py [sid]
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

TEAL = np.array([0.16, 0.78, 0.66], F32)
RED = np.array([1.00, 0.17, 0.20], F32)


def render(sid="s051", seed=51, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    v = yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    n1 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 520, fmax=1 / 70)
    n2 = fnoise((H, W), 2.4, seed + 3, fmin=1 / 160, fmax=1 / 18)
    cx, cy = 0.49 * W, 0.285 * H
    th = -0.62
    dx, dy = xx - cx, yy - cy
    p = dx * np.cos(th) + dy * np.sin(th)            # along the apple core
    q = -dx * np.sin(th) + dy * np.cos(th)           # across it (toward the ears)
    Rp, Rq = 290.0, 345.0
    pn = p / Rp
    wq = 186.0 * (0.50 + 0.50 * np.clip(np.abs(pn), 0, 1.2) ** 1.5)          # waist pinch
    f_core = np.maximum((np.abs(pn) ** 2.6 + np.abs(q / wq) ** 2.6) ** (1 / 2.6) + 0.045 * n1 + 0.03 * n2, 0)
    core = 1 - smoothstep(0.66, 1.10, f_core)
    f_ear = np.maximum(np.hypot(p / (Rp * 0.93), q / Rq) + 0.04 * n1 + 0.03 * n2, 0)
    ear = 1 - smoothstep(0.55, 1.10, f_ear)
    caps = np.exp(-((np.abs(p) - 0.80 * Rp) / 40.0) ** 2) * (1 - smoothstep(0.80, 1.25, np.abs(q) / (wq * 1.02)))
    rim_core = np.exp(-((f_core - 0.98) / 0.10) ** 2)
    rim_ear = np.exp(-((f_ear - 0.97) / 0.09) ** 2)
    halo = np.exp(-(np.hypot(p / 1.05, q) / 430.0) ** 2.4)
    tur = dl.lognormal(seed + 20, sigma=0.42, warp=8.0)
    band = 0.72 + 0.28 * smoothstep(0.15, 0.85, np.abs(pn))
    tur2 = dl.lognormal(seed + 21, sigma=0.50, warp=6.0, bands=((2.6, 1 / 300, 1 / 40, 1.0), (2.2, 1 / 60, 1 / 7, 0.45)))
    o3 = (0.36 * core * band + 0.055 * ear * (1 - 0.7 * core) + 0.010 * halo) * tur + 0.08 * core * (tur2 - 1).clip(0, 3)
    ha = (0.34 * caps + 0.10 * rim_core * (0.3 + 0.7 * smoothstep(0.3, 0.9, np.abs(pn))) + 0.035 * rim_ear + 0.03 * core + 0.008 * halo) * tur2
    T0.lap("glow")
    tau = 0.55 * core * smoothstep(0.55, 1.6, dl.lognormal(seed + 30, sigma=0.6, warp=5.0,
                                                          bands=((2.4, 1 / 120, 1 / 14, 1.0), (2.0, 1 / 30, 1 / 5, 0.5))))
    tau = (tau + 0.25 * dl.dust_noise(seed + 32, level=0.9, soft=1.4, tau=1.0, warp=8.0)).astype(F32)
    img = dl.compose(ha, o3, tau, None, ha_col=RED, o3_col=TEAL)
    cs = np.hypot(dx, dy)
    img = img + np.array([0.80, 0.92, 1.0], F32)[:, None, None] * (0.55 * np.exp(-(cs / 5.0) ** 1.6))[None]
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(0.86, 0.09, 12.0, None), (0.10, 0.50, 2.6, (1.0, 0.86, 0.66)), (0.86, 0.52, 2.4, None), (0.12, 0.10, 2.6, None)]
    dens = np.clip(0.9 + 0.2 * lo1, 0.4, 1.0)
    st = dl.stars(seed, tau * 0.4, n=100000, gain=1.0, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.100, sat=1.03, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s051")
