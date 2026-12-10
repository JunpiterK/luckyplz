"""s073 VELA PULSAR, director's version (2026-12-10), built with the nebula toolkit (neb/dirlib).

A spinning neutron star drives a wind that piles up into two tilted arcs and a jet along the spin axis (blue-white,
as X-ray telescopes show it), set inside the red and teal glow of the old supernova remnant around it.

    python dir_s073.py [sid]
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

XRAY = np.array([0.42, 0.66, 1.00], F32)
RED = np.array([1.00, 0.15, 0.17], F32)
TEAL = np.array([0.14, 0.78, 0.74], F32)


def render(sid="s073", seed=73, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    v = yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    cx, cy = 0.50 * W, 0.275 * H
    th = -0.95                                        # jet (spin) axis direction
    dx, dy = xx - cx, yy - cy
    p = dx * np.cos(th) + dy * np.sin(th)            # along the jet
    q = -dx * np.sin(th) + dy * np.cos(th)           # across it
    rr = np.hypot(dx, dy)
    pw, qw = p / 1.38, q / 1.38                      # the wind nebula, drawn 1.38x larger

    def arc(p0, a, b, wd, side):
        """tilted ring: ellipse wide across the jet (a) and thin along it (b); brighter on one side."""
        f = np.maximum(np.hypot((pw - p0) / b, qw / a), 1e-3)
        ring = np.exp(-((f - 1.0) * min(a, b) / wd) ** 2)
        boost = 0.04 + 0.96 * smoothstep(-0.35, 0.85, side * (pw - p0) / b / f)
        return ring * boost

    wob = dl.lognormal(seed + 20, sigma=0.30, warp=5.0, bands=((2.5, 1 / 200, 1 / 20, 1.0),))
    a1 = arc(-30.0, 150.0, 60.0, 10.0, -1)
    a2 = arc(26.0, 88.0, 36.0, 9.0, -1)
    # jet: bright inner part, fainter outer part that bends
    bend = 30.0 * smoothstep(120.0, 520.0, -pw) ** 1.5 + 22.0 * lo2 * smoothstep(60.0, 300.0, -pw)
    jet_in = np.exp(-(qw / 7.5) ** 2) * np.exp(-(np.abs(pw) / 85.0) ** 2)
    jet_out = np.exp(-((qw - bend) / (9.0 + 0.035 * np.abs(pw))) ** 2) * smoothstep(40.0, 150.0, -pw) * (1 - smoothstep(380.0, 640.0, -pw))
    cjet = np.exp(-(qw / 8.0) ** 2) * smoothstep(40.0, 120.0, pw) * (1 - smoothstep(150.0, 330.0, pw))
    haze = np.exp(-(np.hypot(pw / 1.25, qw) / 175.0) ** 1.4)
    X = (0.80 * a1 + 0.92 * a2 + 0.62 * jet_in + 0.22 * jet_out + 0.13 * cjet) * (0.82 + 0.18 * wob) + 0.30 * haze * (0.7 + 0.3 * wob)
    X = X + 1.2 * np.exp(-(rr / 7.0) ** 1.6)
    # remnant glow: red hydrogen sheets and a few teal oxygen patches
    env = np.exp(-(np.maximum(np.hypot((xx - 0.42 * W) / 1.25, yy - 0.26 * H) + 80 * lo1, 0) / 520.0) ** 2.2)
    ha = 0.090 * env * dl.lognormal(seed + 24, sigma=0.62, warp=9.0)
    patch = (np.exp(-(np.maximum(np.hypot(xx - 0.84 * W, yy - 0.13 * H) + 50 * lo2, 0) / 150.0) ** 2)
             + 0.8 * np.exp(-(np.maximum(np.hypot(xx - 0.16 * W, yy - 0.42 * H) + 50 * lo2, 0) / 130.0) ** 2))
    o3 = 0.060 * patch * dl.lognormal(seed + 25, sigma=0.55, warp=9.0)
    T0.lap("glow")
    tau = dl.dust_noise(seed + 30, level=0.62, soft=1.5, tau=1.7, warp=9.0, aniso=(1.0, 2.2), rot=-0.5)
    tau = tau + dl.dust_noise(seed + 32, level=0.9, soft=1.2, tau=0.7, warp=5.0,
                              bands=((2.6, 1 / 260, 1 / 30, 1.0), (2.2, 1 / 60, 1 / 7, 0.4)))
    tau = tau.astype(F32)
    xr = XRAY[:, None, None] * (0.50 * X)[None] + np.array([1.0, 1.0, 1.0], F32)[:, None, None] * (0.05 * X ** 2)[None]
    img = dl.compose(ha, o3, tau, None, extra=xr, ha_col=RED, o3_col=TEAL)
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(cx / W, cy / H, 16.0, (0.85, 0.92, 1.0)), (0.12, 0.05, 13.0, (1.0, 0.86, 0.66)), (0.86, 0.17, 4.5, None), (0.90, 0.20, 3.2, (1.0, 0.84, 0.62)),
              (0.14, 0.41, 3.6, None), (0.86, 0.50, 3.4, None), (0.30, 0.62, 2.8, None)]
    dens = np.clip(0.9 + 0.2 * lo1, 0.4, 1.0)
    st = dl.stars(seed, tau, n=120000, gain=1.1, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.110, sat=1.03, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s073")
