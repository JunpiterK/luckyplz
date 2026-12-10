"""s072 ELEPHANT'S TRUNK, director's version (2026-12-10), built with dirlib.

IC 1396A: a long dark globule snaking through red hydrogen toward the hot star that is eroding it. The side that
faces the star carries a bright rim; the head is hollow, with two young stars inside the cavity.

    python sc_s072.py [sid]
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

HA72 = np.array([1.00, 0.13, 0.22], F32)


def render(sid="s072", seed=72, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    fine = fnoise((H, W), 2.2, seed + 3, fmin=1 / 70, fmax=1 / 8)
    sx, sy = 0.14 * W, 0.045 * H                                   # the ionising star, upper left
    d = np.hypot(xx - sx, yy - sy)
    sheet = np.exp(-(np.maximum(v + 0.06 * lo1, 0) / 0.44) ** 2.8) * (0.50 + 0.50 * np.exp(-(d / 1100.0) ** 2))
    EM = 0.23 * sheet * np.exp(0.34 * lo1) * dl.lognormal(seed + 11, sigma=0.46, warp=8.0)
    EM = EM * (1 + 0.10 * dl.threads(seed + 12, width=0.5, power=1.5)) * (1 + 0.10 * fnoise((H, W), 2.0, seed + 14, fmin=1 / 40, fmax=1 / 4))
    o3 = 0.05 * np.exp(-(d / 520.0) ** 2) * dl.lognormal(seed + 16, sigma=0.3, warp=6.0)
    T0.lap("glow")
    # ---- the trunk: from the lower right edge, an S-curve up to the head at (0.40, 0.21)
    pts = [(1.06, 0.500), (0.93, 0.470), (0.82, 0.415), (0.75, 0.350), (0.68, 0.300), (0.585, 0.275), (0.50, 0.255), (0.425, 0.215)]
    rad = [100, 86, 70, 60, 56, 56, 60, 68]
    trunk = capsule_sd(H, W, [(a * W, b * H) for a, b in pts], rad)
    hx, hy = 0.425 * W, 0.215 * H
    sdt = trunk + 13 * lo2 + 5 * fine
    tau_t = 5.0 * smoothstep(8.0, -18.0, sdt)
    hollow = np.exp(-(np.hypot(xx - hx - 6, yy - hy - 4) / 36.0) ** 2.2)          # the cavity in the head
    tau_t = (tau_t * (1 - 0.90 * hollow)).astype(F32)
    rng = np.random.default_rng(seed + 30)
    sdg = np.full((H, W), 1e4, F32)
    for (gx, gy, gr) in [(0.27, 0.33, 12), (0.63, 0.165, 9), (0.52, 0.41, 14), (0.82, 0.23, 8)]:
        # small cometary globules: a head and a short tail pointing away from the star
        ax, ay = gx * W, gy * H
        dn = np.hypot(ax - sx, ay - sy)
        tx, ty = (ax - sx) / dn, (ay - sy) / dn
        sdg = np.minimum(sdg, capsule_sd(H, W, [(ax, ay), (ax + tx * gr * 3.2, ay + ty * gr * 3.2), (ax + tx * gr * 6.5, ay + ty * gr * 6.5)], [gr, gr * 0.6, gr * 0.15]))
    tau_g = (3.6 * smoothstep(5.0, -9.0, sdg + 6 * fine + 5 * lo2)).astype(F32)
    tau_s = tau_t + tau_g
    tau = tau_s + dl.dust_noise(seed + 22, level=0.75, soft=1.5, tau=1.3, warp=9.0, aniso=(1.0, 1.7), rot=0.6)
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.7, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    rim = dl.fronts(tau_s, sx, sy, xx, yy, sigma=2.2, reach=1400.0) * np.clip(0.19 + 0.10 * lo2, 0.05, 0.4) * (1 - 0.9 * smoothstep(0.44, 0.58, v))
    img = dl.compose(EM, o3, tau, rim, ha_col=HA72, rim_col=np.array([1.0, 0.52, 0.44], F32))
    img = img + HA72[:, None, None] * (0.05 * hollow * np.exp(-0.3 * tau))[None]
    img = img + np.array([0.80, 0.88, 1.0], F32)[:, None, None] * (1.5 * np.exp(-(d / 12.0) ** 1.6) + 0.20 * np.exp(-d / 50.0))[None]
    img *= (1 - 0.93 * smoothstep(0.50, 0.68, v))[None]
    T0.lap("compose")
    bright = [(sx / W, sy / H, 26.0, (0.84, 0.91, 1.0)), ((hx + 2) / W, (hy - 2) / H, 3.0, (1.0, 0.90, 0.74)), ((hx + 16) / W, (hy + 10) / H, 2.2, (1.0, 0.86, 0.66)),
              (0.86, 0.09, 4.0, (1.0, 0.84, 0.62)), (0.55, 0.06, 3.0, None), (0.08, 0.40, 3.4, None), (0.20, 0.60, 2.8, None), (0.90, 0.66, 2.6, None)]
    dens = np.clip(0.85 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau * 1.2, n=120000, gain=1.2, bright=bright, density=dens, fg=0.03)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.0, desat=0.10, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s072")
