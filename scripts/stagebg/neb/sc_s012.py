"""s012 PILLARS OF CREATION, director's pass (2026-12-10) on top of scene_pillars.py.

The first version read as crumbling cork: fractal outline with loose crumbs, mottled gold patches inside.
In the photographs the columns are *sculpted*: long smooth flanks, rounded like a volume, dark rust below and
glowing gold only where the light from the upper left strikes, a thin bright rim on the crowns, soft streamers
of evaporating gas above them, and a calm blue-teal haze behind.

    python sc_s012.py [sid]      (default writes out/s012.png)
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from base import *          # noqa: F401,F403
import base
from nebulib import *       # noqa: F401,F403
from dustlib import *       # noqa: F401,F403
import scene_pillars as sp

sp.EGGS = [(486, 372, 13), (662, 742, 11)]          # two small globules only; a swarm of crumbs reads as debris


def gas(seed, sd0):
    """calm blue-teal haze, brightest behind the crowns, with faint streamers running to the upper left."""
    H, W = HH, WH
    yy = (np.arange(H, dtype=F32)[:, None] / H) * np.ones((1, W), F32)
    xx = (np.arange(W, dtype=F32)[None, :] / W) * np.ones((H, 1), F32)
    d = ndi.gaussian_filter(np.maximum(sdf(sd0 < 0), 0), 24)
    near = np.exp(-d / 320.0)
    big = multi((H, W), seed + 10, [(3.0, 1 / 1700, 1 / 300, 1.0), (2.7, 1 / 520, 1 / 110, 0.30)])
    big = warp_by(big, seed + 11, 22, fmin=1 / 900, fmax=1 / 240)
    flow = fan_streaks(H, W, seed + 12, k=0.0, along=9.0, fmin=1 / 520, fmax=1 / 18, beta=2.1, rot=-0.62)
    fine = fan_streaks(H, W, seed + 13, k=0.0, along=14.0, fmin=1 / 80, fmax=1 / 8, beta=1.6, rot=-0.62)
    glow = np.exp(-(((yy - 0.27) / 0.30) ** 2 + ((xx - 0.42) / 0.62) ** 2))
    L = (0.050 + 0.15 * near + 0.36 * glow * (0.35 + 0.65 * near ** 0.5)) * np.exp(0.32 * big + (0.07 * flow + 0.035 * fine) * (0.4 + 0.6 * glow))
    z = np.clip(0.16 + 0.60 * glow * near ** 0.4 + 0.14 * big, 0, 1)
    col = ramp(z, [(0.0, (0.020, 0.055, 0.17)), (0.30, (0.030, 0.20, 0.36)), (0.55, (0.055, 0.40, 0.47)),
                   (0.80, (0.24, 0.55, 0.42)), (1.0, (0.50, 0.62, 0.36))])
    return (col * L[None]).astype(F32), L.astype(F32)


def render(sid="s012", seed=12, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    sd0 = sp.shapes(seed)
    D = smoke(sd0, seed, tau=14.0, feather=(2.5, 11.0), edge=(9.0, 2.6, 0.8), warp_amp=26.0, wisp_tau=0.7, wisp_reach=85.0,
              dens_amp=0.18, dens_scales=(1 / 520, 1 / 60))
    T, rho, sde, nx, ny, body = D["T"], D["rho"], D["sde"], D["nx"], D["ny"], D["body"]
    T0.lap("smoke")
    G, L = gas(seed, sd0)
    yy = np.arange(H, dtype=F32)[:, None] / H
    # ---- the column as a rounded volume: height grows in from the edge, plus long billows along the axis
    depth = np.maximum(-sde, 0)
    R = 150.0
    bil = multi((H, W), seed + 41, [(3.0, 1 / 800, 1 / 170, 1.0)])
    strk = fnoise((H, W), 2.6, seed + 40, fmin=1 / 900, fmax=1 / 90, aniso=(5.0, 1.0), rot=0.10)
    hgt = R * (1 - np.exp(-depth / R)) + body * (9.0 * bil + 6.0 * strk)
    gy, gx = np.gradient(ndi.gaussian_filter(hgt, 5.0))
    inv = 1.0 / np.sqrt(1 + gx * gx + gy * gy)
    Lv = np.array([-0.52, -0.70, 0.49], F32)
    Lv /= np.linalg.norm(Lv)
    lam = np.clip(((-gx * Lv[0] - gy * Lv[1] + Lv[2]) * inv + 0.25) / 1.25, 0, 1)
    # the lit skin: dust is opaque, so only a thin layer facing the stars glows; the inside stays dark rust
    facing = smoothstep(-0.25, 0.85, -(0.60 * nx + ny) / 1.17)
    tex = np.exp(0.22 * fnoise((H, W), 2.2, seed + 42, fmin=1 / 260, fmax=1 / 12, aniso=(2.5, 1.0), rot=0.10))
    skin = (0.80 * np.exp(-depth / 15.0) + 0.20 * np.exp(-depth / 75.0)) * facing * tex
    # light enters from the upper left and is absorbed on the way down the column
    inc = light_scatter(np.clip(rho, 0, 1.2), shear=0.42, k=1 / 420.0) / np.clip(rho, 0.25, None)
    inc = ndi.gaussian_filter(inc, 6.0)
    fall = 1 - 0.90 * smoothstep(0.40, 0.80, yy)
    I = (0.022 + 0.95 * skin + 0.13 * lam ** 1.5) * (0.10 + 0.90 * inc) * fall
    col = ramp(np.clip(I, 0, 1.2), [(0.0, (0.050, 0.020, 0.012)), (0.10, (0.20, 0.085, 0.035)), (0.30, (0.50, 0.25, 0.085)),
                                    (0.60, (0.88, 0.55, 0.20)), (0.90, (1.0, 0.78, 0.38)), (1.2, (1.0, 0.90, 0.62))])
    scat = col * (I * 0.80 * (1 - T))[None]
    # ---- ionisation rim on the crowns and the lit flanks + a soft halo of evaporating gas just outside
    Rm = gated_rim(sde, nx, ny, seed, width=2.2, reach=24, light=(-0.55, -1.0), floor=0.05, seg_floor=0.30)
    Rm = Rm * fall
    rim = ramp(np.clip(0.25 + 0.9 * Rm, 0, 1.4), [(0.0, (0.55, 0.32, 0.08)), (0.5, (1.0, 0.66, 0.24)), (0.9, (1.0, 0.85, 0.46)),
                                                  (1.4, (1.0, 0.96, 0.78))]) * (Rm * (1.7 + 3.8 * blur(L, 3)))[None]
    up = smoothstep(-0.3, 0.7, -(0.55 * nx + ny) / 1.14)
    halo = np.exp(-np.maximum(sde, 0) / 42.0) * (sde > 0) * up * fall
    wisp = D["wisp"] * fall
    img = G * T[None] + scat + rim
    img = img + np.array([0.50, 0.50, 0.22], F32)[:, None, None] * (0.085 * halo * blur(L, 8) + 0.020 * wisp)[None]
    T0.lap("compose")
    dens = np.clip(0.50 + 0.35 * fnoise((H, W), 2.6, seed + 50, fmin=1 / 1500, fmax=1 / 300), 0.15, 1.0)
    bright = [(0.12, 0.07, 13.0, (0.80, 0.88, 1.0)), (0.88, 0.14, 6.0, (1.0, 0.80, 0.55)), (0.70, 0.21, 3.6, None), (0.30, 0.10, 2.8, None),
              (0.52, 0.04, 2.4, (1.0, 0.74, 0.50)), (0.95, 0.40, 2.8, None)]
    stars = starfield(seed, T, n=70000, gain=1.35, bright=bright, density=dens, fade=(0.55, 0.9, 0.5))
    T0.lap("stars")
    lin = img + stars
    lin = base.bloom(lin, strength=0.07, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    enc = finish(lin, sid, target=0.125, sat=1.05, desat=0.12, cap=(0.43, 0.66, 0.50), quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s012")
