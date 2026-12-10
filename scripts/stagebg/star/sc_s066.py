"""s066 THOR'S HELMET, director's version (2026-12-10), built with the nebula toolkit (neb/dirlib).

NGC 2359: the wind of a Wolf-Rayet star has blown a bubble in the gas around it. The bubble glows teal with
doubly ionised oxygen and is brightest along its rim; older, larger shells stick out as the helmet's two horns;
red hydrogen and dark dust lie around and partly in front.

    python dir_s066.py [sid]
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
NEB = os.path.join(os.path.dirname(HERE), 'neb')
if NEB not in sys.path:
    sys.path.insert(0, NEB)
from dirlib import *        # noqa: F401,F403
import dirlib as dl

TEAL = np.array([0.13, 0.80, 0.82], F32)
RED = np.array([1.00, 0.15, 0.17], F32)


def shell(xx, yy, cx, cy, R, wd, seed, a0=None, a1=None, soft=0.5, wob=0.10):
    """limb-brightened shell seen as a ring; optionally only the arc between angles a0..a1 (radians)."""
    ddx, ddy = xx - cx, yy - cy
    rr = np.maximum(np.hypot(ddx, ddy) + wob * R * fnoise(xx.shape, 2.6, seed, fmin=1 / 700, fmax=1 / 80), 0)
    ring = np.exp(-((rr - R) / wd) ** 2) + 0.28 * np.exp(-((rr - R) / (3.0 * wd)) ** 2)
    fill = 0.22 * np.exp(-(rr / (0.92 * R)) ** 6)
    if a0 is None:
        return ring, fill
    ang = np.arctan2(ddy, ddx)
    mid, half = 0.5 * (a0 + a1), 0.5 * abs(a1 - a0)
    da = np.abs(np.angle(np.exp(1j * (ang - mid))))
    gate = 1 - smoothstep(half * (1 - soft), half, da)
    return ring * gate, fill * 0


def render(sid="s066", seed=66, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    u, v = xx / W, yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    cx, cy = 0.50 * W, 0.300 * H
    d = np.hypot(xx - cx, yy - cy)
    R0 = 212.0
    r0, f0 = shell(xx, yy, cx, cy, R0, 16.0, seed + 10, wob=0.11)
    r1, f1 = shell(xx, yy, cx + 62, cy + 48, 118.0, 11.0, seed + 11, wob=0.16)                         # inner blister
    # the horns: arcs of two older shells, sticking out up-left and up-right, and a skirt below
    h1, _ = shell(xx, yy, cx - 360, cy - 150, 330.0, 15.0, seed + 12, a0=-1.25, a1=0.25, wob=0.05)
    h2, _ = shell(xx, yy, cx + 420, cy - 120, 390.0, 15.0, seed + 13, a0=np.pi - 0.20, a1=np.pi + 1.00, wob=0.05)
    h3, _ = shell(xx, yy, cx - 30, cy - 40, 300.0, 18.0, seed + 14, a0=0.95, a1=2.05, wob=0.07)
    tur = dl.lognormal(seed + 20, sigma=0.44, warp=8.0)
    web = 1 + 0.35 * dl.threads(seed + 22, fmin=1 / 200, fmax=1 / 12, width=0.45, power=2.0, warp=14.0)
    o3 = (0.40 * r0 + 0.30 * f0 + 0.14 * r1 + 0.30 * h1 + 0.24 * h2 + 0.07 * h3) * tur * web
    o3 = o3 + 0.020 * np.exp(-(d / 420.0) ** 2) * tur
    # hydrogen: outer skin of the bubble, a broad cloud to the left and below, faint everywhere
    skin = np.exp(-((np.maximum(d + 0.11 * R0 * fnoise((H, W), 2.6, seed + 10, fmin=1 / 700, fmax=1 / 80), 0) - R0 * 1.10) / 34.0) ** 2)
    cloud = np.exp(-(np.maximum(np.hypot((xx - 0.30 * W) * 0.9, yy - 0.36 * H) + 60 * lo1, 0) / 380.0) ** 2.2)
    cloud2 = np.exp(-(np.maximum(np.hypot(xx - 0.78 * W, (yy - 0.16 * H) * 1.1) + 60 * lo1, 0) / 260.0) ** 2.2)
    ha = (0.10 * skin + 0.115 * cloud + 0.075 * cloud2 + 0.05 * (h1 + h2)) * dl.lognormal(seed + 24, sigma=0.50, warp=8.0)
    T0.lap("glow")
    tau = dl.dust_noise(seed + 30, level=0.75, soft=1.5, tau=1.5, warp=9.0, aniso=(1.0, 1.6), rot=0.5)
    tau = tau + dl.dust_noise(seed + 32, level=0.95, soft=1.2, tau=0.6, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    tau = (tau * (1 - 0.6 * np.exp(-(d / 150.0) ** 2))).astype(F32)
    img = dl.compose(ha, o3, tau, None, ha_col=RED, o3_col=TEAL)
    wr = np.hypot(xx - cx - 14, yy - cy - 8)
    img = img + np.array([0.80, 0.90, 1.0], F32)[:, None, None] * (1.0 * np.exp(-(wr / 9.0) ** 1.6) + 0.10 * np.exp(-wr / 40.0))[None]
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [((cx + 14) / W, (cy + 8) / H, 12.0, (0.84, 0.92, 1.0)), (0.09, 0.05, 7.0, None), (0.90, 0.40, 3.4, (1.0, 0.84, 0.62)),
              (0.12, 0.50, 3.2, None), (0.66, 0.06, 3.0, None), (0.30, 0.64, 2.8, None), (0.78, 0.70, 2.6, None)]
    dens = np.clip(0.85 + 0.2 * lo1, 0.3, 1.0)
    st = dl.stars(seed, tau, n=120000, gain=1.2, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.118, sat=1.04, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s066")
