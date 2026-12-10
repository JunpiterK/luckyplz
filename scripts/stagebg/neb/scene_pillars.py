"""s012 Pillars of Creation (Eagle Nebula, classic Hubble palette: golden-brown dust, teal-green gas)."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from nebulib import *
from dustlib import *

PILLARS = [  # base, ctrl, top, r_base, r_top, fingers(angle, length, radius)
    dict(base=(250, 2600), ctrl=(150, 1650), top=(440, 600), rb=240, rt=82, shape=1.25,
         fingers=[(-0.62, 160, 32), (0.50, 130, 30), (0.06, 200, 23)]),
    dict(base=(700, 2600), ctrl=(790, 1850), top=(585, 960), rb=215, rt=96, shape=1.25,
         fingers=[(0.45, 140, 34), (-0.40, 110, 26)]),
    dict(base=(1030, 2600), ctrl=(1090, 2050), top=(890, 1260), rb=190, rt=74, shape=1.2,
         fingers=[(0.22, 105, 26), (-0.55, 75, 19)]),
    dict(base=(520, 2600), ctrl=(500, 2050), top=(470, 1700), rb=120, rt=46, shape=1.2, fingers=[(0.3, 60, 16)]),
]
EGGS = [(470, 380, 17), (520, 405, 11), (330, 450, 13), (648, 760, 15), (700, 800, 10), (980, 1090, 12), (440, 1480, 11)]


def shapes(seed):
    H, W = HH, WH
    sd = None
    for p in PILLARS:
        s = pillar_sd(H, W, p["base"], p["ctrl"], p["top"], p["rb"], p["rt"], p["fingers"], p["shape"])
        sd = s if sd is None else smin(sd, s, 30.0)
    for (x, y, r) in EGGS:                                      # detached evaporating globules just off the tips
        sd = np.minimum(sd, blob_sd(H, W, x, y, r))
    xx = np.arange(W, dtype=F32)[None, :]
    yy = np.arange(H, dtype=F32)[:, None]
    prof = fnoise((W,), 2.4, seed + 3, fmin=1 / 900, fmax=1 / 60)[None, :]
    floor = (0.80 * H + 0.03 * H * prof - yy).astype(F32)
    return smin(sd, floor, 140.0)


def gas(seed, sd0, T):
    H, W = HH, WH
    yy = (np.arange(H, dtype=F32)[:, None] / H) * np.ones((1, W), F32)
    xx = (np.arange(W, dtype=F32)[None, :] / W) * np.ones((H, 1), F32)
    d = ndi.gaussian_filter(np.maximum(sdf(sd0 < 0), 0), 20)
    near = np.exp(-d / 260.0)
    big = multi((H, W), seed + 10, [(3.0, 1 / 1500, 1 / 160, 1.0), (2.5, 1 / 420, 1 / 40, 0.55)])
    big = warp_by(big, seed + 11, 18, fmin=1 / 900, fmax=1 / 200)
    wisp = fnoise((H, W), 2.4, seed + 12, fmin=1 / 900, fmax=1 / 60, aniso=(1.0, 2.0), rot=-0.5)
    fil = np.clip(1 - np.abs(fnoise((H, W), 2.0, seed + 13, fmin=1 / 500, fmax=1 / 10, aniso=(2.0, 1.0), rot=0.9)) / 1.4, 0, 1) ** 3
    fine = multi((H, W), seed + 14, [(2.0, 1 / 120, 1 / 8, 1.0)])
    top_glow = np.exp(-((yy - 0.30) / 0.30) ** 2) * (0.6 + 0.4 * np.exp(-((xx - 0.45) / 0.5) ** 2))
    L = (0.07 + 0.22 * near + 0.30 * top_glow * near ** 0.5) * np.exp(0.30 * big + 0.12 * wisp + 0.04 * fine) 
    z = np.clip(0.22 + 0.45 * near + 0.20 * big + 0.10 * (0.5 - xx), 0, 1)
    col = ramp(z, [(0.0, (0.03, 0.07, 0.18)), (0.30, (0.04, 0.24, 0.36)), (0.55, (0.06, 0.44, 0.46)),
                   (0.78, (0.30, 0.55, 0.34)), (1.0, (0.50, 0.58, 0.30))])
    return (col * L[None]).astype(F32), L


def render(sid="s012", seed=12, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    sd0 = shapes(seed)
    T0.lap("shapes")
    D = smoke(sd0, seed, tau=10.0, feather=(5.0, 26.0), edge=(16.0, 7.0, 2.0), warp_amp=14.0, wisp_tau=1.2, wisp_reach=45.0,
              dens_amp=0.55, dens_scales=(1 / 300, 1 / 14))
    T, rho, sde, nx, ny = D["T"], D["rho"], D["sde"], D["nx"], D["ny"]
    T0.lap("smoke")
    G, L = gas(seed, sd0, T)
    # --- internal structure: elongated along the pillar axis + knobbly clumps, so it reads as dense gas not rock
    streak = fnoise((H, W), 2.0, seed + 40, fmin=1 / 500, fmax=1 / 8, aniso=(3.0, 1.0), rot=0.12)
    clump = multi((H, W), seed + 41, [(2.6, 1 / 300, 1 / 34, 1.0)])
    rho_s = rho * np.clip(1 + 0.12 * streak + 0.26 * clump, 0.4, 1.8)
    S = light_scatter(rho_s, shear=0.30, k=1 / 90.0)
    S = ndi.gaussian_filter(S, 0.8)
    Sd = light_scatter(rho_s, shear=0.15, k=1 / 420.0)          # diffuse skylight: deep/low parts get dark
    depth = np.maximum(-sde, 0)
    # warm, golden-brown scattered/emitted light; deeper = redder and darker
    sc = np.clip(S * 0.50 + Sd * 0.20, 0, 1.3)
    dust_col = ramp(sc, [(0.0, (0.0, 0.0, 0.0)), (0.08, (0.07, 0.035, 0.02)), (0.3, (0.30, 0.14, 0.05)), (0.65, (0.72, 0.40, 0.13)),
                         (1.0, (1.0, 0.70, 0.28)), (1.3, (1.0, 0.86, 0.50))])
    amb = 0.05 * Sd * np.clip(1 + 0.3 * clump, 0.3, 1.8)
    scat = dust_col * (sc * 0.9)[None] + np.array([0.30, 0.15, 0.07], F32)[:, None, None] * (amb)[None]
    # --- ionisation rim on the lit (upper-left) edges, gated into segments, fading toward the dark base
    R = gated_rim(sde, nx, ny, seed, width=2.6, reach=20, light=(-0.55, -1.0), floor=0.10, seg_floor=0.10)
    yy = np.arange(H, dtype=F32)[:, None] / H
    R = R * (1 - 0.85 * smoothstep(0.45, 0.78, yy))
    rim = ramp(np.clip(0.25 + 0.9 * R, 0, 1.4), [(0.0, (0.55, 0.30, 0.06)), (0.5, (1.0, 0.62, 0.20)), (0.9, (1.0, 0.82, 0.40)), (1.4, (1.0, 0.95, 0.75))]) * (R * (1.5 + 3.2 * blur(L, 3)))[None]
    yv = np.arange(H, dtype=F32)[:, None] / H
    scat = scat * (1 - 0.88 * smoothstep(0.48, 0.86, yv))[None]
    img = G * T[None] + scat + rim
    T0.lap("compose")
    # --- wispy ionised haze trailing off the lit tips (soft glow just outside the edge)
    halo = np.exp(-np.maximum(sde, 0) / 30.0) * (sde > 0) * smoothstep(-0.3, 0.7, -ny) * (1 - 0.8 * smoothstep(0.35, 0.7, yy))
    img = img + np.array([0.55, 0.45, 0.14], F32)[:, None, None] * (0.10 * halo * blur(L, 8))[None]
    # --- stars
    dens = np.clip(0.55 + 0.35 * fnoise((H, W), 2.6, seed + 50, fmin=1 / 1500, fmax=1 / 300), 0.15, 1.0)
    bright = [(0.12, 0.07, 15.0, (0.80, 0.88, 1.0)), (0.88, 0.14, 6.5, None), (0.70, 0.21, 4.0, None), (0.30, 0.10, 3.0, None),
              (0.52, 0.04, 2.6, None), (0.95, 0.40, 3.0, None)]
    stars = starfield(seed, T, n=90000, gain=1.5, bright=bright, density=dens, fade=(0.55, 0.9, 0.5))
    T0.lap("stars")
    lin = img + stars
    lin = base.bloom(lin, strength=0.06, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    enc = finish(lin, sid, target=0.14, sat=1.05, desat=0.15, cap=(0.43, 0.66, 0.50), quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
