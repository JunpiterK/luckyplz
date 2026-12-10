# -*- coding: utf-8 -*-
"""s038 NEEDLE GALAXY (NGC 4565) - razor-thin edge-on disc spanning the frame, boxy bulge, dust line, S-warp."""
import numpy as np
from lib_galA import *

CX, CY, PA = 585, 880, 0.20


def render(sid="s038"):
    rng = np.random.default_rng(3801)
    X, Y = grids()
    c, s_ = np.cos(PA), np.sin(PA)
    u = (X - CX) * c + (Y - CY) * s_
    v = -(X - CX) * s_ + (Y - CY) * c
    au = np.abs(u)
    lin = np.zeros((H, W, 3), F32)

    # S-shaped warp of the outer disc
    warp = 15.0 * np.sign(u) * smoothstep(120, 560, au) ** 1.8 * (1 + 0.0) - 0.0
    warp = warp + 5.0 * np.sin(u / 170.0) * smoothstep(60, 400, au)
    vv = v - warp
    h_thin = 9.5 + 3.0 * smoothstep(0, 500, au) - 2.0 * np.exp(-au / 400.0) * 0
    # radial profile: nearly flat plateau then sharp truncation
    rad = np.exp(-au / 380.0) * (1 - smoothstep(470, 575, au)) + 0.0
    # thin disc, patchy (spiral structure edge-on => brightness lumps along the plane)
    lump = lognoise(1, 0.35, 1 / 120, 1 / 6, aniso=(1.0, 3.0), rot=0.0)
    thin = np.exp(-np.abs(vv) / h_thin) * rad * 0.22 * lump
    # thick disc / halo glow
    thick = np.exp(-np.abs(vv) / 22.0) * np.exp(-au / 300.0) * (1 - smoothstep(470, 600, au)) * 0.04
    # boxy bulge (generalised ellipse, peanut-ish)
    bx, by = 100.0, 64.0
    rb = (np.abs(u / bx) ** 2.7 + np.abs(vv / by) ** 2.7) ** (1 / 2.7)
    bulge = 0.9 * np.exp(-3.2 * (rb ** 0.8 - 0.0)) + 0.55 * np.exp(-(np.hypot(u, vv * 1.4) / 18.0) ** 1.2)
    bulge += 0.045 * np.exp(-np.hypot(u / 150.0, vv / 85.0) ** 1.0)
    bulge = bulge * lognoise(2, 0.18, 1 / 90, 1 / 5)
    # extra faint stellar halo
    halo = 0.006 * np.exp(-np.hypot(u / 310.0, vv / 190.0) ** 1.4)

    lin += stars_from(thin, float(thin.sum()) * 1.0, np.array([0.95, 0.90, 0.84], F32), "old", rng, 260000, alpha=1.5, dyn=30, tint=0.45, smooth_frac=0.55, smooth_sig=(1.0, 2.5))
    lin += stars_from(thick, float(thick.sum()), np.array([0.96, 0.88, 0.76], F32), "old", rng, 120000, alpha=1.5, dyn=15, tint=0.4, smooth_frac=0.7)
    lin += stars_from(bulge, float(bulge.sum()), np.array([1.0, 0.80, 0.52], F32), "old", rng, 220000, alpha=1.6, dyn=20, tint=0.35, smooth_frac=0.7)
    lin += stars_from(halo, float(halo.sum()), np.array([1.0, 0.88, 0.7], F32), "old", rng, 60000, alpha=1.5, dyn=10, tint=0.4, smooth_frac=0.6)
    # outer disc is bluer; young knots and HII along the plane
    outer = np.exp(-np.abs(vv) / 3.0) * smoothstep(220, 400, au) * (1 - smoothstep(470, 570, au)) * 0.07 * lump
    lin += stars_from(outer, float(outer.sum()), np.array([0.66, 0.76, 1.0], F32), "young", rng, 60000, alpha=1.3, dyn=40, tint=0.5, smooth_frac=0.4, smooth_sig=(1.0, 2.5))
    kx, ky = sample_cdf(outer * outer, 60, rng)
    blobs(lin, kx, ky, rng.uniform(1.0, 2.6, 60), rng.uniform(0.5, 3.0, 60) * 2.5,
          [np.array([1.0, 0.45, 0.55], F32) * rng.uniform(0.6, 1.0) for _ in range(60)])
    # nucleus
    lin += (1.5 * np.exp(-(u ** 2 + vv ** 2 * 1.6) / (2 * 3.2 ** 2)) + 0.3 * np.exp(-(u ** 2 + vv ** 2) / (2 * 10 ** 2)))[..., None] * np.array([1.0, 0.84, 0.6], F32)

    # ---------------------------------------------------------------- dust: a razor-thin lane + fringes rising above the plane
    vd = vv - 1.6 - 0.9 * np.sin(u / 40.0)
    sig = 2.3 + 2.4 * np.exp(-au / 110.0)
    dl = np.exp(-0.5 * (vd / sig) ** 2) * (1 - smoothstep(380, 470, au))
    dn = 0.55 + 0.9 * smoothstep(-0.7, 1.4, fn((H, W), 2.6, 5, fmin=1 / 140, fmax=1 / 4, aniso=(1.0, 3.5)))
    tau = 1.9 * dl * dn
    # patchy dust above the plane (tendrils rising, mostly on one side) and a clumpy band below
    pat = smoothstep(0.1, 1.2, fn((H, W), 2.8, 6, fmin=1 / 90, fmax=1 / 4, aniso=(1.0, 2.0)))
    above = np.exp(-0.5 * ((vv + 7.0) / 6.5) ** 2) * (1 - smoothstep(330, 450, au)) * (0.25 + 0.75 * smoothstep(20, 100, au))
    tau += 0.8 * above * pat
    tau += 0.5 * np.exp(-0.5 * ((vv - 6.0) / 5.0) ** 2) * pat * (1 - smoothstep(300, 430, au))
    tau = blur(tau.astype(F32), 0.9)
    lin = lin * np.exp(-tau[..., None] * np.array([0.8, 1.0, 1.25], F32))

    # ---------------------------------------------------------------- neighbours: a small edge-on companion + a few larger background galaxies
    gal_stamp(lin, 205, 560, 20, 0.22, 0.45, 1.0, 0.12, (0.85, 0.85, 0.95), soft=0.6, trunc=6)
    gal_stamp(lin, 205, 560, 4.0, 0.5, 0.45, 2.0, 0.5, (1.0, 0.85, 0.65), soft=0.6)
    bg_spiral_gal(lin, 1010, 1230, 17, 0.9, 0.7, 0.55, (0.9, 0.85, 0.8), (0.6, 0.72, 1.0), rng, arms=2, pitch=0.4)
    bg_spiral_gal(lin, 330, 1480, 11, 0.5, 2.2, 0.45, (0.9, 0.86, 0.82), (0.6, 0.72, 1.0), rng, arms=2, pitch=0.45)
    gal_stamp(lin, 960, 330, 12, 0.35, -0.9, 1.4, 0.16, (1.0, 0.82, 0.6), soft=0.6)
    gal_stamp(lin, 420, 250, 8, 0.7, 0.2, 2.5, 0.2, (1.0, 0.8, 0.58), soft=0.6)

    lin += bg_galaxies(38, n=48, ymax=0.95)
    lin += sky_base(38)
    lin += field_stars(3802, n=17000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(3803, n=260, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.9, floor=0.006)


if __name__ == "__main__":
    render()
