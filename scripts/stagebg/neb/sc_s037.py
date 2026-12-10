"""s037 ROSETTE NEBULA, director's version (2026-12-10), built with dirlib.

A rose of red hydrogen around a hole blown clear by the young cluster NGC 2244: the glow is brightest on the
rim of the hole, dark 'elephant trunks' on that rim point back at the cluster, dust lanes part the petals.

    python sc_s037.py [sid]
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


def render(sid="s037", seed=37, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    v = yy / H
    cx, cy = 0.50 * W, 0.305 * H
    # warped polar frame: nothing in the sky is a circle
    wx = 28 * fnoise((H, W), 2.8, seed + 1, fmin=1 / 1600, fmax=1 / 260)
    wy = 28 * fnoise((H, W), 2.8, seed + 2, fmin=1 / 1600, fmax=1 / 260)
    dx, dy = xx - cx + wx, (yy - cy + wy) * 0.94
    r = np.hypot(dx, dy)
    lo1 = fnoise((H, W), 2.8, seed + 3, fmin=1 / 1500, fmax=1 / 300)
    lo2 = fnoise((H, W), 2.8, seed + 4, fmin=1 / 1500, fmax=1 / 300)
    rh = 135.0 * (1 + 0.24 * lo1 + 0.10 * fnoise((H, W), 2.4, seed + 5, fmin=1 / 320, fmax=1 / 50))
    rise = smoothstep(rh - 70, rh + 95, r)
    ring = rise * np.exp(-(np.maximum(r - rh, 0) / 330.0) ** 1.5)
    outer = 1 - smoothstep(380.0, 650.0, r + 110 * lo2)
    env = (ring * outer * np.exp(0.45 * lo2) + 0.035 * np.exp(-(r / 720.0) ** 2)).astype(F32)
    env *= 1 - 0.93 * smoothstep(0.50, 0.70, v)
    T0.lap("envelope")
    EM = 0.30 * env * dl.lognormal(seed + 10, sigma=0.50, warp=8.0)
    EM = EM * (1 + 0.10 * dl.threads(seed + 12, width=0.5, power=1.5)) * (1 + 0.10 * fnoise((H, W), 2.0, seed + 14, fmin=1 / 40, fmax=1 / 4))
    o3 = 0.30 * rise * np.exp(-(np.maximum(r - rh, 0) / 120.0) ** 2) * outer * dl.lognormal(seed + 16, sigma=0.35, warp=10.0)
    o3 = o3 + 0.022 * np.exp(-(r / (rh * 1.2)) ** 2)                              # the hole is not empty: thin hot gas
    # ---- dust: soft lanes parting the petals, finer mottling, and a few thin trunks on the rim of the hole
    ringz = smoothstep(rh * 0.9, rh * 1.7, r)
    tau = dl.dust_noise(seed + 20, level=0.55, soft=1.5, tau=1.9, warp=9.0, aniso=(1.0, 1.7), rot=0.5) * ringz
    tau = tau + dl.dust_noise(seed + 24, level=0.9, soft=1.2, tau=0.9, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4))) * ringz
    rng = np.random.default_rng(seed + 30)
    sd = np.full((H, W), 1e4, F32)
    for a in rng.uniform(0, 2 * np.pi, 6):
        r0, r1 = 135.0 * rng.uniform(1.10, 1.30), 135.0 * rng.uniform(1.8, 2.5)
        bend = rng.normal(0, 0.07)
        pts = []
        for t in np.linspace(0, 1, 6):
            rr = r0 + (r1 - r0) * t
            aa = a + bend * t * t
            pts.append((cx + rr * np.cos(aa), cy + rr * np.sin(aa) / 0.94))
        rad = list(np.linspace(rng.uniform(1.6, 2.4), rng.uniform(4.0, 7.0), 6))
        sd = np.minimum(sd, capsule_sd(H, W, pts, rad))
    for _ in range(6):                                                               # loose globules
        a, rr = rng.uniform(0, 2 * np.pi), 135.0 * rng.uniform(1.2, 2.4)
        sd = np.minimum(sd, blob_sd(H, W, cx + rr * np.cos(a), cy + rr * np.sin(a) / 0.94, rng.uniform(3, 6)))
    tau_tr = dl.tau_of(sd, seed + 31, tau=2.6, feather=(2.5, 9.0), edge=(3.0, 1.2, 0.4), warp_amp=4.0, wisp_tau=0.0)
    T0.lap("dust")
    rim = dl.fronts(tau_tr, cx, cy, xx, yy, sigma=2.5, reach=420.0) * ndi.gaussian_filter(EM, 6.0) * 0.55
    tau = tau + tau_tr
    img = dl.compose(EM, o3 * 0.50, tau, rim, ha_col=np.array([1.00, 0.125, 0.25], F32))      # rose
    T0.lap("compose")
    bright = [(0.500, 0.300, 7.0, (0.80, 0.88, 1.0)), (0.478, 0.318, 5.0, (0.80, 0.88, 1.0)), (0.532, 0.286, 4.2, (0.85, 0.90, 1.0)),
              (0.515, 0.332, 3.4, (0.80, 0.88, 1.0)), (0.462, 0.290, 3.0, (1.0, 0.86, 0.66)), (0.545, 0.318, 2.6, (0.85, 0.90, 1.0)),
              (0.10, 0.06, 6.0, None), (0.90, 0.47, 3.6, (1.0, 0.84, 0.62)), (0.05, 0.63, 4.4, None)]
    st = dl.stars(seed, tau, n=100000, gain=1.25, bright=bright, cluster=[(cx, cy, 75, 260, 1.0)])
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.125, sat=1.0, desat=0.10, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s037")
