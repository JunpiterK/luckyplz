"""Milky Way plate generator (image space).  Band geometry in units of the image width W (y runs down).

parameters (all optional):
  core      (x,y) of the galactic centre bulge, in W units
  theta     band direction, degrees from +x measured upward (60 = steep, rising to the right)
  width     half-width of the disc glow (W units)
  strength  overall brightness of the unresolved glow
  stars     number of candidate stars (density follows the glow)
The result is (glow(3,H,W) linear, dust transmittance (H,W), star_density (H,W)).
Everything the eye reads as 'real': warm yellow bulge, cool blue-white arms, a dark rift down the middle split into
patchy lanes with dark fingers, pink HII flecks near the core, and an enormous number of faint stars that follow the glow.
"""
import numpy as np
from skylib import *

WARM = np.array([1.00, 0.80, 0.50], F32)
COOL = np.array([0.62, 0.76, 1.00], F32)
HII = np.array([1.00, 0.22, 0.34], F32)


def band_coords(W, H, core, theta_deg):
    """(t along band, s across band) in W units, core at t=s=0"""
    th = np.deg2rad(theta_deg)
    d = np.array([np.cos(th), -np.sin(th)], F32)     # along the band (image y is down)
    n = np.array([np.sin(th), np.cos(th)], F32)      # across
    x = (np.arange(W, dtype=F32) / W)[None, :] - core[0]
    y = (np.arange(H, dtype=F32) / W)[:, None] - core[1]
    t = x * d[0] + y * d[1]
    s = x * n[0] + y * n[1]
    return t, s


def milkyway(W, H, seed=1, core=(0.30, 0.86), theta=58.0, width=0.078, strength=1.0, bend=0.10, rift=1.0,
             bulge=1.0, hii=1.0, dust_scale=1.0):
    t, s = band_coords(W, H, core, theta)
    # the band is slightly curved (it is a great circle seen with a wide lens)
    s = s - bend * (t ** 2) * np.sign(t + 1e-6) * 0.0 - bend * t * t
    # --- domain warp so nothing is a clean stripe
    wx = fnoise((H, W), 2.6, seed + 1, fmin=1 / 700.0 * (W / 1200), fmax=1 / 60.0 * (W / 1200))
    wy = fnoise((H, W), 2.6, seed + 2, fmin=1 / 700.0 * (W / 1200), fmax=1 / 60.0 * (W / 1200))
    sw = s + 0.030 * wx
    tw = t + 0.030 * wy
    # --- disc glow: brighter and wider toward the core, narrowing along the arm
    wd = width * (0.80 + 0.55 * np.exp(-(tw / 0.42) ** 2)) * (1.0 + 0.0 * tw)
    disc = np.exp(-(np.abs(sw) / wd) ** 1.35)
    along = 0.18 + 0.82 * np.exp(-np.maximum(tw + 0.05, 0) / 0.65) * np.exp(-np.maximum(-tw - 0.05, 0) / 0.40)
    # patchy brightness along the arm (star clouds)
    clouds = fnoise((H, W), 2.4, seed + 3, fmin=1 / (260.0 * W / 1200), fmax=1 / (30.0 * W / 1200))
    cl = np.exp(0.55 * clouds * np.exp(-(np.abs(sw) / (1.6 * wd)) ** 2))
    glow = disc * along * cl
    # bulge: round-ish, a bit elongated along the band, plus an inner brighter core
    bu = np.exp(-((tw / 0.20) ** 2 + (sw / 0.11) ** 2) ** 0.85)
    bu2 = np.exp(-((tw / 0.075) ** 2 + (sw / 0.05) ** 2) ** 0.9)
    bulge_l = bulge * (0.85 * bu + 1.2 * bu2)
    # --- dust: the Great Rift (a lane near the midline, patchy) + dark fingers and clumps
    dn1 = fnoise((H, W), 2.3, seed + 4, fmin=1 / (500.0 * W / 1200 * dust_scale), fmax=1 / (14.0 * W / 1200))
    dn2 = fnoise((H, W), 1.9, seed + 5, fmin=1 / (120.0 * W / 1200), fmax=1 / (5.0 * W / 1200))
    lane_c = 0.020 * np.sin(tw * 9.0 + 1.0) + 0.012 * np.sin(tw * 23.0)
    lane = np.exp(-((sw - lane_c) / (0.030 + 0.020 * np.exp(-(tw / 0.5) ** 2))) ** 2)
    lane_gate = np.clip(0.55 + 0.45 * dn1, 0, 1.4)
    clump = np.exp(-(np.abs(sw) / (1.3 * wd)) ** 2) * smoothstep(0.35, 1.7, dn1 + 0.5 * dn2)
    fing = smoothstep(0.55, 1.6, fnoise((H, W), 2.0, seed + 6, fmin=1 / (260.0 * W / 1200), fmax=1 / (9.0 * W / 1200),
                                        aniso=(1.0, 3.2), rot=np.deg2rad(-theta + 90))) * np.exp(-(np.abs(sw) / (1.1 * wd)) ** 2)
    fil = np.clip(1 - np.abs(fnoise((H, W), 1.9, seed + 8, fmin=1 / (150.0 * W / 1200), fmax=1 / (6.0 * W / 1200))) / 1.6, 0, 1) ** 3
    tau = rift * 4.2 * lane * lane_gate ** 1.3 + 3.2 * clump * (0.5 + fil) + 2.6 * fing + 2.5 * fil * np.exp(-(np.abs(sw) / (0.9 * wd)) ** 2)
    tau = tau * (0.9 + 0.5 * np.clip(dn2, -1, 1))
    tau = np.maximum(tau, 0).astype(F32)
    T = np.exp(-tau).astype(F32)
    # --- colour: warm inside, cool outside; dust reddens
    mixw = np.clip(0.30 + 0.9 * np.exp(-(tw / 0.38) ** 2) * np.exp(-(sw / 0.16) ** 2), 0, 1)
    col = WARM[:, None, None] * mixw[None] + COOL[:, None, None] * (1 - mixw)[None]
    redden = np.exp(-tau[None] * np.array([0.70, 0.84, 1.0], F32)[:, None, None])
    gran = np.exp(0.22 * fnoise((H, W), 0.8, seed + 9, fmin=1 / 20.0, fmax=0.5))
    lum = (glow * 0.20 + bulge_l * 0.55) * strength * gran
    img = col * lum[None] * redden
    # --- HII flecks (pink): clumps tied to the bulge region, gated by fine noise
    hn = fnoise((H, W), 1.8, seed + 7, fmin=1 / (90.0 * W / 1200), fmax=1 / (4.0 * W / 1200))
    hgate = np.exp(-((tw / 0.30) ** 2 + (sw / 0.13) ** 2)) * smoothstep(1.0, 2.1, hn)
    img = img + HII[:, None, None] * (hii * 0.05 * hgate * (0.3 + 0.7 * T))[None] * strength
    # star density follows the glow (resolved stars of the same population)
    dens = (0.12 + 3.0 * (glow * cl * 0.9 + 0.9 * bulge_l * 0.45) ** 0.85) * (0.15 + 0.85 * T)
    return img.astype(F32), T, dens.astype(F32)


def stars_from_density(dens, n_cand, seed, slope=1.5, fmin=0.004, fmax=0.9, T=None):
    """candidate stars accepted by density -> positions, flux, colour"""
    H, W = dens.shape
    rng = np.random.default_rng(seed)
    x = rng.random(n_cand) * W
    y = rng.random(n_cand) * H
    d = dens[np.clip(y.astype(int), 0, H - 1), np.clip(x.astype(int), 0, W - 1)]
    keep = rng.random(n_cand) < np.clip(0.04 + 0.96 * d / float(np.percentile(dens, 99.5)), 0, 1)
    x, y = x[keep], y[keep]
    n = len(x)
    u = rng.random(n)
    flux = fmin * (1 - u * (1 - (fmin / fmax) ** slope)) ** (-1.0 / slope)
    return x.astype(F32), y.astype(F32), flux.astype(F32), star_colors(n, rng)
