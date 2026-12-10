"""s046 RHO OPHIUCHI CLOUDS, director's version (2026-12-10), built with dirlib.

The most colourful corner of the sky: blue starlight scattered by dust around Rho Ophiuchi, the yellow-orange
cloud lit by the red supergiant Antares, red hydrogen beside it, the globular cluster M4, and dark dust rivers
running away toward the Milky Way. Each colour is a separate light source, so nothing is a colour ramp.

    python sc_s046.py [sid]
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

GOLD = np.array([1.00, 0.66, 0.24], F32)


def cloud(xx, yy, cx, cy, R, wob, p=2.0, ay=1.0):
    return np.exp(-(np.maximum(np.hypot(xx - cx, (yy - cy) * ay) + wob, 0) / R) ** p).astype(F32)


def render(sid="s046", seed=46, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    wob = 55 * lo1 + 20 * lo2
    rho = (0.40 * W, 0.105 * H)             # Rho Ophiuchi: blue
    ant = (0.47 * W, 0.360 * H)             # Antares: gold
    sig = (0.83 * W, 0.245 * H)             # Sigma Scorpii: red hydrogen
    m4 = (0.70 * W, 0.370 * H)
    blue = cloud(xx, yy, rho[0], rho[1], 300.0, wob, 1.7) + 0.35 * cloud(xx, yy, 0.16 * W, 0.255 * H, 190.0, wob, 1.8)
    gold = cloud(xx, yy, ant[0], ant[1], 290.0, wob, 1.8, 1.05)
    red = cloud(xx, yy, sig[0], sig[1], 250.0, wob, 2.0) + 0.30 * cloud(xx, yy, 0.62 * W, 0.455 * H, 210.0, wob, 2.0)
    smooth = ((3.0, 1 / 1300, 1 / 150, 1.0), (2.7, 1 / 280, 1 / 36, 0.48), (2.2, 1 / 60, 1 / 8, 0.14))
    Lb = 0.105 * blue * dl.lognormal(seed + 10, sigma=0.50, warp=10.0, bands=smooth)
    Lb = Lb * (1 + 1.2 * np.exp(-(np.hypot(xx - rho[0], yy - rho[1]) / 70.0) ** 1.4))
    Lg = 0.125 * gold * dl.lognormal(seed + 12, sigma=0.50, warp=10.0, bands=smooth)
    Lg = Lg * (1 + 0.5 * np.exp(-(np.hypot(xx - ant[0], yy - ant[1]) / 120.0) ** 1.4))
    Lr = 0.20 * red * dl.lognormal(seed + 14, sigma=0.48, warp=8.0)
    T0.lap("glow")
    # ---- dust: rivers streaming to the upper left, dark knots between the colours, soft mottling
    r1 = capsule_sd(H, W, [(0.52 * W, 0.240 * H), (0.40 * W, 0.217 * H), (0.27 * W, 0.170 * H), (0.13 * W, 0.155 * H), (-0.02 * W, 0.105 * H)],
                    [30, 24, 19, 15, 13])
    r2 = capsule_sd(H, W, [(0.50 * W, 0.260 * H), (0.36 * W, 0.280 * H), (0.22 * W, 0.330 * H), (0.08 * W, 0.340 * H), (-0.02 * W, 0.375 * H)],
                    [22, 17, 14, 12, 10])
    r3 = capsule_sd(H, W, [(0.60 * W, 0.230 * H), (0.66 * W, 0.155 * H), (0.74 * W, 0.075 * H), (0.80 * W, -0.015 * H)], [36, 28, 22, 18])
    knot = np.minimum(blob_sd(H, W, 0.56 * W, 0.240 * H, 60), blob_sd(H, W, 0.30 * W, 0.425 * H, 44))
    sd = np.minimum(np.minimum(r1, r2), np.minimum(r3, knot))
    tau_l = (3.2 * smoothstep(20.0, -26.0, sd + 26 * lo2 + 8 * fine)).astype(F32)
    tau = tau_l + dl.dust_noise(seed + 22, level=0.55, soft=1.5, tau=1.6, warp=9.0, aniso=(1.0, 1.9), rot=-0.25)
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.6, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    # the lit stars have cleared the dust right around themselves
    clear = np.ones((H, W), F32)
    for (px, py), rr in ((ant, 95.0), (rho, 75.0), (m4, 85.0), (sig, 70.0)):
        clear *= 1 - np.exp(-(np.hypot(xx - px, yy - py) / rr) ** 2)
    tau = (tau * (0.12 + 0.88 * clear)).astype(F32)
    img = dl.compose(Lr, None, tau, None, refl=Lb)
    img = img + GOLD[:, None, None] * (Lg * np.exp(-1.0 * tau))[None]
    # the dust itself is faintly lit: brown-grey where no coloured light reaches
    img = img + np.array([0.46, 0.36, 0.30], F32)[:, None, None] * (0.010 * np.minimum(tau, 2.0) * (1 - 0.8 * smoothstep(0.45, 0.65, v)))[None]
    img *= (1 - 0.93 * smoothstep(0.50, 0.67, v))[None]
    # glare of the lit stars themselves, and the unresolved core of M4
    da, dr, dm = (np.hypot(xx - p[0], yy - p[1]) for p in (ant, rho, m4))
    img = img + np.array([1.0, 0.56, 0.22], F32)[:, None, None] * (2.6 * np.exp(-(da / 20.0) ** 1.6) + 0.55 * np.exp(-da / 60.0) + 0.14 * np.exp(-da / 200.0))[None]
    img = img + (1.8 * np.exp(-(da / 11.0) ** 2))[None]
    img = img + np.array([0.62, 0.78, 1.0], F32)[:, None, None] * (1.2 * np.exp(-(dr / 11.0) ** 1.6) + 0.22 * np.exp(-dr / 46.0))[None]
    img = img + np.array([1.0, 0.93, 0.80], F32)[:, None, None] * (0.16 * np.exp(-(dm / 20.0) ** 1.2) + 0.05 * np.exp(-dm / 60.0))[None]
    T0.lap("compose")
    bright = [(rho[0] / W, rho[1] / H, 6.0, (0.80, 0.88, 1.0)), (rho[0] / W + 0.03, rho[1] / H - 0.012, 3.4, (0.80, 0.88, 1.0)),
              (ant[0] / W, ant[1] / H, 50.0, (1.0, 0.62, 0.30)), (sig[0] / W, sig[1] / H, 8.0, (0.82, 0.90, 1.0)),
              (0.16, 0.255, 4.0, (0.82, 0.90, 1.0)), (0.90, 0.08, 3.4, None), (0.10, 0.60, 3.0, None), (0.88, 0.56, 2.8, (1.0, 0.84, 0.62))]
    dens = np.clip(0.85 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau * 1.3 * clear, n=115000, gain=1.2, bright=bright, density=dens,
                  cluster=[(m4[0], m4[1], 60, 500, 0.45)])
    st = st + starfield(seed + 7, None, n=0, fmin=0.10, fmax=1.6, slope=1.8, gain=1.0,
                        cluster=[(m4[0], m4[1], 22, 700, 1.0), (m4[0], m4[1], 48, 500, 1.0)])
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.04, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s046")
