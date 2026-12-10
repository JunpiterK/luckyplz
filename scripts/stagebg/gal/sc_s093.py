# -*- coding: utf-8 -*-
"""s093 SHELL ELLIPTICAL (NGC 3923) - smooth n=4 elliptical in warm yellow-white with dozens of faint concentric,
partial, scalloped shells at geometrically spaced radii, a diffuse halo, globular clusters and a few small companions."""
import numpy as np
from lib_galB import *

CX, CY = 590.0, 590.0
PA, Q = -0.42, 0.74


def render(sid="s093"):
    rng = np.random.default_rng(9301)
    X, Y = grids()
    dx, dy = X - CX, Y - CY
    c, s = np.cos(PA), np.sin(PA)
    xr = dx * c + dy * s
    yr = (-dx * s + dy * c) / Q
    rr = np.sqrt(xr * xr + yr * yr) + 0.5
    th = np.arctan2(yr, xr)

    I = sersic((H, W), CX, CY, PA, Q, 165, 4.2, 0.22, soft=1.3)
    I += sersic((H, W), CX, CY, PA, 0.9, 460, 1.1, 0.0034, soft=1.0)        # diffuse envelope
    # isophote twist / boxiness wobble
    I = I * (1 + 0.04 * np.cos(4 * (th - 0.3)) * smoothstep(80, 400, rr))
    # --- shells
    k = np.arange(0, 34)
    radii = 88.0 * 1.085 ** k
    shell = np.zeros_like(I)
    for i, r0 in enumerate(radii):
        if r0 > 840:
            break
        # partial arcs: centre direction and angular half width; alternate sides like a radial merger
        side = 0.0 if i % 2 == 0 else np.pi
        cen = side + rng.uniform(-0.25, 0.25)
        half = rng.uniform(1.6, 2.6)
        arc = smoothstep(np.cos(half), np.cos(half * 0.55), np.cos(th - cen))
        arc = np.clip(arc * (0.4 + 0.6 * rng.random()) + 0.15 * (rng.random() < 0.6), 0, 1)
        wid = r0 * rng.uniform(0.010, 0.020)
        # scalloped / wavering radius
        rwob = r0 * (1 + 0.006 * np.sin(2 * th + rng.uniform(0, 6.28)) + 0.004 * np.sin(5 * th + rng.uniform(0, 6.28)))
        amp = rng.uniform(0.10, 0.22) * (0.8 + 0.5 * (i / 20.0))
        shell += amp * arc * np.exp(-0.5 * ((rr - rwob) / wid) ** 2) * (1 + 0.35 * np.sin(th * rng.integers(5, 12) + rng.uniform(0, 6.28)))
    shell = np.clip(shell, 0, None) * (0.8 + 0.4 * smoothstep(-0.8, 1.0, fn((H, W), 2.4, 3, fmin=1 / 200, fmax=1 / 8)))
    # shells brighten the local light and also sit on a slightly bluer, younger-looking population
    I = I * (1 + shell * 1.1)
    I = I * lognoise(5, 0.07, 1 / 250, 1 / 4)

    lin = np.zeros((H, W, 3), F32)
    base_col = np.array([1.0, 0.85, 0.62], F32)
    lin += stars_from(I, float(I.sum()) * 1.0, base_col, "old", rng, 520000, alpha=1.7, dyn=22, tint=0.35, smooth_frac=0.86, smooth_sig=(1.4, 4.0))
    # shells carry a hint of blue-white
    lin += (I * shell * 0.18)[..., None] * np.array([0.60, 0.72, 1.0], F32) * 0.4
    # nucleus
    lin += (1.1 * np.exp(-(dx ** 2 + dy ** 2) / (2 * 3.0 ** 2)))[..., None] * np.array([1.0, 0.86, 0.62], F32)
    # globular clusters
    lin += globulars(93, 340, CX, CY, PA, Q * 1.15, 700, amp=0.10, pw=1.3)

    # companions: a small elliptical and a faint dwarf with arc
    for (x, y, re, q, pa_, amp, n) in ((985, 360, 16, 0.85, 0.3, 0.16, 2.8), (180, 960, 11, 0.6, -0.7, 0.12, 2.2)):
        lin += sersic((H, W), x, y, pa_, q, re, n, amp, soft=1.2)[..., None] * np.array([1.0, 0.86, 0.64], F32)
    lin += (sersic((H, W), 220, 330, 1.1, 0.35, 48, 1.0, 0.018, soft=1.0) * lognoise(8, 0.4, 1 / 40, 1 / 4))[..., None] * np.array([0.85, 0.9, 1.0], F32)

    lin += bg_galaxies(93, n=36, ymax=0.95, amp_scale=1.1)
    lin += sky_base(93)
    lin += field_stars(9302, n=17000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(9303, n=240, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.05, bloom_amt=0.08, bloom_thr=0.9)


if __name__ == "__main__":
    render()
