"""s018 Carina Nebula: a turbulent wall of orange-brown dust with a glowing ionised edge under a hazy, starry blue field;
two dust fingers rise above the wall, a far translucent dust layer gives depth, Eta Carinae-like star at the top."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from nebulib import *
from dustlib import *


def wall_sd(seed):
    H, W = HH, WH
    xx = np.arange(W, dtype=F32)[None, :]
    yy = np.arange(H, dtype=F32)[:, None]
    u = xx / W
    prof = multi((1, W), seed + 3, [(2.4, 1 / 1100, 1 / 120, 1.0), (2.0, 1 / 300, 1 / 30, 0.35)])
    ye = (0.455 - 0.17 * u ** 1.1 + 0.030 * prof[0][None, :] * 1.0 + 0.016 * np.sin(2 * np.pi * (u * 2.3 + 0.2))) * H
    sd = (ye - yy).astype(F32)
    # fingers rising from the wall (Mystic-Mountain-like)
    fa = pillar_sd(H, W, (330, 1500), (290, 1150), (360, 760), 130, 42, [(-0.5, 90, 24), (0.45, 70, 20)], 1.3)
    fb = pillar_sd(H, W, (900, 1050), (930, 850), (850, 560), 95, 34, [(0.4, 60, 18)], 1.3)
    sd = smin(sd, fa, 60.0)
    sd = smin(sd, fb, 50.0)
    return sd


def far_layer(seed):
    """translucent distant dust ridge behind the wall, bluish (aerial perspective)"""
    H, W = HH, WH
    xx = np.arange(W, dtype=F32)[None, :]
    yy = np.arange(H, dtype=F32)[:, None]
    u = xx / W
    prof = multi((1, W), seed + 4, [(2.3, 1 / 800, 1 / 50, 1.0)])[0][None, :]
    ye = (0.33 - 0.12 * u + 0.025 * prof) * H
    sd = (ye - yy).astype(F32) * 1.0
    sd = np.maximum(sd, (yy - (ye + 0.16 * H)).astype(F32))                    # a band, not a floor
    return smoke(sd, seed + 5, tau=0.9, feather=(60.0, 220.0), edge=(40.0, 16.0, 4.0), warp_amp=60.0, wisp_tau=0.3,
                 dens_amp=0.5, dens_scales=(1 / 500, 1 / 40))


def render(sid="s018", seed=18, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    u, v = xx / W, yy / H
    sd0 = wall_sd(seed)
    D = smoke(sd0, seed, tau=9.0, feather=(5.0, 40.0), edge=(18.0, 9.0, 2.2), warp_amp=18.0, wisp_tau=1.4, wisp_reach=70.0,
              dens_amp=0.6, dens_scales=(1 / 350, 1 / 16))
    T, rho, sde, nx, ny, body = D["T"], D["rho"], D["sde"], D["nx"], D["ny"], D["body"]
    Fr = far_layer(seed)
    T0.lap("shapes")

    # ---- glow field behind: hugging the wall edge, amber -> red -> teal -> blue with distance
    dcl = ndi.gaussian_filter(np.maximum(sdf(sd0 < 0), 0), 18)
    big = multi((H, W), seed + 10, [(3.0, 1 / 1500, 1 / 150, 1.0), (2.5, 1 / 400, 1 / 40, 0.5)])
    big = warp_by(big, seed + 11, 36, fmin=1 / 800, fmax=1 / 160)
    wisp = fnoise((H, W), 2.3, seed + 12, fmin=1 / 900, fmax=1 / 40, aniso=(1.0, 2.0), rot=-0.5)
    fineg = multi((H, W), seed + 13, [(2.2, 1 / 90, 1 / 10, 1.0)])
    L = 0.06 + 0.70 * np.exp(-dcl / (0.035 * H)) + 0.34 * np.exp(-dcl / (0.30 * H))
    L = L * np.exp(0.38 * big + 0.10 * wisp + 0.04 * fineg)
    zone = np.clip(dcl / (0.30 * H) + 0.10 * big, 0, 1)
    gcol = ramp(zone, [(0.0, (1.0, 0.60, 0.22)), (0.06, (0.95, 0.36, 0.16)), (0.14, (0.66, 0.22, 0.32)), (0.26, (0.30, 0.30, 0.62)),
                       (0.50, (0.16, 0.38, 0.68)), (1.0, (0.07, 0.20, 0.52))])
    gas = gcol * (0.80 * L)[None]
    # far dust layer dims/tints what is behind it, and catches a little warm light itself
    far_s = light_scatter(Fr["rho"], shear=0.15, k=1 / 120.0)
    gas = gas * Fr["T"][None] + np.array([0.22, 0.34, 0.60], F32)[:, None, None] * (0.16 * far_s * np.exp(-dcl / 900.0))[None]
    T0.lap("gas")

    # ---- the wall: single-scattered light from above-left on a density field (smoky relief, not rock)
    wr = fnoise((H, W), 2.0, seed + 40, fmin=1 / 700, fmax=1 / 10, aniso=(2.0, 1.0), rot=0.25)       # cliff folds
    cl = multi((H, W), seed + 41, [(2.5, 1 / 400, 1 / 22, 1.0)])
    rho_s = rho * np.clip(1 + 0.10 * wr + 0.34 * cl, 0.35, 1.9)
    S = light_scatter(rho_s, shear=0.35, k=1 / 75.0)
    S = ndi.gaussian_filter(S, 0.8)
    Sd = light_scatter(rho_s, shear=0.1, k=1 / 380.0)
    sc = np.clip(0.50 * S + 0.18 * Sd, 0, 1.3)
    wall_col = ramp(sc, [(0.0, (0.0, 0.0, 0.0)), (0.08, (0.07, 0.03, 0.02)), (0.3, (0.32, 0.13, 0.05)), (0.65, (0.80, 0.38, 0.12)),
                         (1.0, (1.0, 0.62, 0.22)), (1.3, (1.0, 0.82, 0.48))])
    scat = wall_col * (sc * 0.9)[None]
    depth = np.maximum(-sde, 0)
    scat = scat + np.array([0.35, 0.16, 0.07], F32)[:, None, None] * (0.05 * Sd)[None]
    mott = np.clip(0.8 + 0.5 * multi((H, W), seed + 45, [(2.6, 1 / 700, 1 / 30, 1.0)]), 0.2, 1.6)
    scat = scat * (1 - 0.78 * smoothstep(0.52, 0.88, v))[None] + np.array([0.30, 0.13, 0.07], F32)[:, None, None] * (0.030 * mott * body * (0.4 + 0.6 * smoothstep(0.5, 0.8, v)))[None]                       # dust thickens, goes dark toward the bottom
    R = gated_rim(sde, nx, ny, seed, width=2.6, reach=22, light=(-0.35, -1.0), floor=0.12, seg_floor=0.12)
    R = R * (1 - 0.8 * smoothstep(0.50, 0.80, v))
    rim = ramp(np.clip(0.25 + 0.9 * R, 0, 1.4), [(0.0, (0.75, 0.30, 0.06)), (0.5, (1.0, 0.58, 0.18)), (0.9, (1.0, 0.80, 0.38)), (1.4, (1.0, 0.95, 0.72))]) * (R * (1.3 + 2.2 * blur(L, 3)))[None]
    halo = np.exp(-np.maximum(sde, 0) / 40.0) * (sde > 0) * smoothstep(-0.3, 0.7, -ny)
    img = gas * T[None] + scat + rim + np.array([0.7, 0.4, 0.14], F32)[:, None, None] * (0.10 * halo * blur(L, 8) * T)[None]
    T0.lap("compose")

    # ---- stars: richer in the blue haze above, thinner behind the dust, Eta Carinae-like star at the top
    dens = np.clip(0.75 - 0.35 * smoothstep(0.30, 0.62, v) + 0.2 * fnoise((H, W), 2.6, seed + 50, fmin=1 / 1500, fmax=1 / 300), 0.15, 1.0)
    bright = [(0.50, 0.105, 24.0, (1.0, 0.92, 0.78)), (0.10, 0.16, 6.0, (0.8, 0.88, 1.0)), (0.86, 0.09, 5.0, None), (0.27, 0.07, 3.8, None),
              (0.72, 0.20, 3.3, None), (0.05, 0.30, 3.0, None), (0.94, 0.28, 3.0, (0.85, 0.9, 1.0))]
    stars = starfield(seed, T * Fr["T"], n=60000, gain=2.4, bright=bright, density=dens, fade=(0.55, 0.9, 0.5), spike_thr=16.0, spike_len=0.8)
    T0.lap("stars")
    lin = img + stars
    lin = base.bloom(lin, strength=0.065, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    enc = finish(lin, sid, target=0.14, sat=1.05, desat=0.15, cap=(0.43, 0.66, 0.50), quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
