"""Milky Way plate generator, second generation (image space, smooth luminance + separate star layer).

Differences to milkyway.py: the diffuse glow is a smooth field (no per-pixel granularity), the dust is built from
(a) a continuous, meandering Great Rift that splits in two, (b) thin ridged filaments hugging the lane, (c) a few soft
dark clumps; all of it blurred a little so edges are soft.  Colour: warm bulge, blue-white arms, dust reddens what
shines through it, H-alpha pink patches inside the star clouds.  Stars are drawn by the caller from `dens`.
Returns (glow (3,H,W) linear, T dust transmittance (H,W), dens star-density (H,W)).
"""
import numpy as np
from skylib import *

WARM = np.array([1.00, 0.78, 0.48], F32)
COOL = np.array([0.60, 0.74, 1.00], F32)
HII = np.array([1.00, 0.20, 0.36], F32)


def band_coords(W, H, core, theta_deg):
    th = np.deg2rad(theta_deg)
    d = np.array([np.cos(th), -np.sin(th)], F32)
    n = np.array([np.sin(th), np.cos(th)], F32)
    x = (np.arange(W, dtype=F32) / W)[None, :] - core[0]
    y = (np.arange(H, dtype=F32) / W)[:, None] - core[1]
    return x * d[0] + y * d[1], x * n[0] + y * n[1]


def _ridge(n, thin=1.0):
    """thread-like structure: 1 on the zero crossings of n, falling off quickly"""
    return np.exp(-(np.abs(n) / (0.32 * thin)) ** 1.4)


def milkyway2(W, H, seed=1, core=(0.30, 0.86), theta=58.0, width=0.085, strength=1.0, rift=1.0, hii=1.0,
              bend=0.06, split=0.55):
    k = W / 1200.0
    t, s = band_coords(W, H, core, theta)
    s = s - bend * t * t
    wx = fnoise((H, W), 2.8, seed + 1, fmin=1 / (900.0 * k), fmax=1 / (90.0 * k))
    wy = fnoise((H, W), 2.8, seed + 2, fmin=1 / (900.0 * k), fmax=1 / (90.0 * k))
    sw = s + 0.032 * wx
    tw = t + 0.032 * wy
    # ---- smooth glow: wide disc + star-cloud patches + bulge
    wd = width * (0.80 + 0.60 * np.exp(-(tw / 0.40) ** 2))
    disc = np.exp(-(np.abs(sw) / wd) ** 1.25)
    along = 0.22 + 0.78 * np.exp(-np.maximum(tw + 0.05, 0) / 0.70) * np.exp(-np.maximum(-tw - 0.05, 0) / 0.42)
    cl = fnoise((H, W), 2.8, seed + 3, fmin=1 / (420.0 * k), fmax=1 / (70.0 * k))
    cloud = np.exp(0.50 * cl * np.exp(-(np.abs(sw) / (1.7 * wd)) ** 2))
    glow = disc * along * cloud
    bu = np.exp(-((tw / 0.21) ** 2 + (sw / 0.115) ** 2) ** 0.85)
    bu2 = np.exp(-((tw / 0.080) ** 2 + (sw / 0.050) ** 2) ** 0.9)
    bulge_l = 0.80 * bu + 1.15 * bu2
    # ---- dust
    # Great Rift: a lane along the middle whose centre meanders and which forks into two strands toward the arm
    me = 0.022 * np.sin(tw * 8.5 + 1.0) + 0.011 * np.sin(tw * 21.0 + 0.4) + 0.020 * wx
    fork = split * smoothstep(0.10, 0.60, tw) * 0.045
    wl = 0.020 + 0.022 * np.exp(-(tw / 0.45) ** 2)
    lane = np.exp(-((sw - me - fork) / wl) ** 2) + 0.75 * np.exp(-((sw - me + fork) / (0.8 * wl)) ** 2)
    gate = np.clip(0.60 + 0.55 * fnoise((H, W), 2.4, seed + 4, fmin=1 / (520.0 * k), fmax=1 / (40.0 * k)), 0.05, 1.5)
    band_mask = np.exp(-(np.abs(sw) / (1.25 * wd)) ** 2)
    # threads: ridged noise stretched along the band direction plus a crossing set of short fingers near the bulge
    ang = np.deg2rad(-theta + 90.0)
    f1 = fnoise((H, W), 2.2, seed + 5, fmin=1 / (360.0 * k), fmax=1 / (11.0 * k), aniso=(1.0, 3.0), rot=ang)
    f2 = fnoise((H, W), 2.0, seed + 6, fmin=1 / (200.0 * k), fmax=1 / (7.0 * k), aniso=(2.4, 1.0), rot=ang)
    thr = _ridge(f1) * smoothstep(-0.2, 1.2, fnoise((H, W), 2.4, seed + 7, fmin=1 / (500.0 * k), fmax=1 / (60.0 * k)))
    fin = _ridge(f2, 0.9) * smoothstep(0.2, 1.4, fnoise((H, W), 2.4, seed + 8, fmin=1 / (300.0 * k), fmax=1 / (50.0 * k)))
    clump = smoothstep(0.7, 1.9, fnoise((H, W), 2.8, seed + 9, fmin=1 / (200.0 * k), fmax=1 / (14.0 * k)))
    tau = (rift * 2.3 * lane * gate ** 1.2 * (0.5 + 0.5 * band_mask) +
           1.5 * thr * band_mask * (0.4 + 0.9 * np.exp(-(tw / 0.5) ** 2)) +
           1.3 * fin * band_mask * np.exp(-(tw / 0.38) ** 2) +
           0.9 * clump * band_mask)
    tau = blur(np.maximum(tau, 0).astype(F32), 1.5 * k * 2)
    T = np.exp(-tau).astype(F32)
    # ---- colour
    mixw = np.clip(0.28 + 0.95 * np.exp(-(tw / 0.40) ** 2) * np.exp(-(sw / 0.17) ** 2), 0, 1)
    col = WARM[:, None, None] * mixw[None] + COOL[:, None, None] * (1 - mixw)[None]
    redden = np.exp(-tau[None] * np.array([0.62, 0.80, 1.0], F32)[:, None, None])
    fine = np.exp(0.07 * fnoise((H, W), 1.2, seed + 10, fmin=1 / (30.0 * k), fmax=0.5))       # faint unresolved texture
    lum = (glow * 0.20 + bulge_l * 0.52) * strength * fine
    img = col * lum[None] * redden
    # H-alpha patches: soft blobs inside the bright star clouds, partly veiled by dust
    hn = fnoise((H, W), 2.6, seed + 11, fmin=1 / (150.0 * k), fmax=1 / (14.0 * k))
    hg = np.exp(-((tw / 0.34) ** 2 + (sw / 0.15) ** 2)) * smoothstep(0.9, 2.2, hn)
    img = img + HII[:, None, None] * (hii * 0.060 * hg * (0.25 + 0.75 * T))[None] * strength
    dens = (0.10 + 3.0 * (glow * cloud * 0.9 + 0.9 * bulge_l * 0.45) ** 0.85) * (0.12 + 0.88 * T)
    return img.astype(F32), T, dens.astype(F32)
