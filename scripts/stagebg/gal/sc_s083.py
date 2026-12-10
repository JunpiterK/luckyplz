# -*- coding: utf-8 -*-
"""s083 STEPHAN'S QUINTET - compact group: bluish foreground spiral NGC 7320 (resolved, knotty), yellow ellipticals
NGC 7317 / 7318A, the disturbed spiral 7318B, the barred spiral 7319 with a bright nucleus, a teal shock arc between them
and long tidal tails / diffuse intragroup light."""
import numpy as np
from lib_galB import *
import spiral
from sc_s076 import M81

COLD = np.array([1.0, 0.84, 0.60], F32)


def elliptical(lin, x, y, re, q, pa, amp, n, rng, grain=0.5, col=COLD, ngr=30000):
    I = sersic((H, W), x, y, pa, q, re, n, amp, soft=amp * 0.4)
    I = I * np.exp(-(np.hypot(*np.meshgrid(np.arange(W) - x, np.arange(H) - y)) / (re * 8)) ** 2.5).astype(F32)
    lin += stars_from(I, float(I.sum()), col, "old", rng, ngr, alpha=1.6, dyn=16, tint=0.35, smooth_frac=1 - grain, smooth_sig=(1.2, 3.5)) if grain < 1 else I[..., None] * col
    lin += (amp * 2.2 * np.exp(-((np.arange(W)[None, :] - x) ** 2 + (np.arange(H)[:, None] - y) ** 2) / (2 * (re * 0.12 + 1.2) ** 2)))[..., None] * col * 0.5


def render(sid="s083"):
    rng = np.random.default_rng(8301)
    X, Y = grids()
    lin = np.zeros((H, W, 3), F32)

    # ---------------- NGC 7320: the bluer, closer, resolved foreground spiral (lower-left of the group)
    S = dict(M81)
    S.update(seed=831, cx=345, cy=775, pa=0.55, inc=50.0, R=215, G=900, pitch=22.0, sharp=3.2, r0=0.07, q=0.3, wob=(0.35, 0.05), tau=1.6, mist=0.02,
             clump=0.8, clump_fmax=1 / 7, bead=1.0, hd=0.5, hy=0.9, n_hii=220, hii_gain=0.7, hii_size=1.0, n_young=120000, n_old=100000,
             k_old=0.55, k_young=1.4, c_old=(0.95, 0.88, 0.76), c_old_out=(0.80, 0.86, 1.0), c_young=(0.40, 0.58, 1.0), smooth=0.55, old_grain=0.1,
             disc_blue=0.07, bulge=dict(re=13, n=2.0, q=0.9, amp=0.5, soft=3.0, c_core=(1.0, 0.85, 0.62), c_out=(0.95, 0.86, 0.70)), nucleus=dict(amp=0.8, sig=2.0), edge=0.92)
    g, _ = spiral.compose(S)
    lin += g

    # ---------------- ellipticals
    elliptical(lin, 640, 470, 44, 0.80, 0.7, 0.30, 3.2, rng, ngr=60000)             # NGC 7318A
    elliptical(lin, 515, 590, 36, 0.78, -0.4, 0.26, 3.0, rng, ngr=50000)            # NGC 7317
    elliptical(lin, 955, 590, 11, 0.8, 0.2, 0.12, 2.2, rng, grain=0.2)    # NGC 7317 neighbour / 7317 dwarf

    # ---------------- NGC 7318B: spiral being shredded, blue knots, no clear arms
    bg_spiral_gal(lin, 735, 520, 62, np.radians(55), 2.2, 0.16, (1.0, 0.88, 0.7), (0.55, 0.70, 1.0), rng, arms=2, pitch=0.5)
    # ---------------- NGC 7319: barred spiral with bright nucleus (upper right)
    bg_spiral_gal(lin, 895, 330, 98, np.radians(52), -0.7, 0.10, (1.0, 0.86, 0.66), (0.60, 0.74, 1.0), rng, arms=2, pitch=0.45)
    bar = sersic((H, W), 895, 330, -0.35, 0.22, 52, 1.0, 0.20, soft=0.5)
    lin += bar[..., None] * np.array([1.0, 0.87, 0.66], F32)
    lin += (sersic((H, W), 895, 330, -0.7, 0.8, 15, 2.0, 0.55, soft=1.0))[..., None] * np.array([1.0, 0.86, 0.62], F32)
    lin += (1.0 * np.exp(-((X - 895) ** 2 + (Y - 330) ** 2) / (2 * 2.8 ** 2)))[..., None] * np.array([1.0, 0.88, 0.7], F32)
    # grain for the two spirals
    for (x, y, s_, n_, col) in ((895, 330, 95, 14000, (1.0, 0.85, 0.66)), (735, 520, 58, 7000, (0.8, 0.85, 1.0))):
        xs = x + rng.normal(0, s_ * 0.8, n_); ys = y + rng.normal(0, s_ * 0.55, n_)
        lin += star_layer(xs, ys, 0.9 * n_ / 14000.0, np.array(col, F32), "young" if col[0] < 0.9 else "old", rng, alpha=1.4, dyn=20, tint=0.5)

    # ---------------- tidal tails: a long bluish arc from 7318B up and over towards 7319, a second fainter loop from the ellipticals
    xs, ys, t = curve_particles([(760, 500), (830, 470), (940, 470), (1040, 420), (1090, 330), (1080, 230)], [18, 22, 26, 30, 30, 26], 26000, rng, 7, falloff=0.5, wander=6.0)
    lin += pts_layer(xs, ys, 9.0, np.array([0.62, 0.74, 1.0], F32), "young", rng, alpha=1.1, dyn=30, tint=0.5, smooth_frac=0.65)
    xs, ys, t = curve_particles([(530, 570), (440, 480), (410, 360), (450, 250), (540, 170)], [26, 30, 34, 34, 30], 20000, rng, 8, falloff=0.2, wander=8.0)
    lin += pts_layer(xs, ys, 6.0, np.array([0.95, 0.88, 0.78], F32), "old", rng, alpha=1.2, dyn=15, tint=0.5, smooth_frac=0.75)
    # diffuse intragroup light
    ig = np.exp(-0.5 * (((X - 700) / 330.0) ** 2 + ((Y - 480) / 300.0) ** 2)) * lognoise(31, 0.35, 1 / 300, 1 / 30)
    lin += (ig * 0.006)[..., None] * np.array([0.95, 0.88, 0.80], F32)

    # ---------------- the shock front: long teal-green arc between 7318B and 7319, filamentary and clumpy
    tt = np.linspace(-1, 1, 400)
    ax_ = 818 + 26 * (1 - tt ** 2) + 5 * np.sin(tt * 4.0)
    ay_ = 440 + tt * 120
    jit = 3.0 * noise1d(400, 7, (120, 40), (1.0, 0.6))
    tmp = np.zeros((H, W, 3), F32)
    fl = np.tile(np.array([1.0, 1.0, 1.0], F32), (400, 1)) * (0.4 + 0.6 * np.clip(0.5 + noise1d(400, 9, (80, 25), (0.6, 0.5)), 0, 1))[:, None]
    splat(tmp, ax_ + jit, ay_, fl)
    core = blur(tmp[..., 1], 3.5)
    wide = blur(tmp[..., 1], 12.0)
    tex = 0.4 + 0.6 * smoothstep(-0.4, 1.2, fn((H, W), 2.4, 32, fmin=1 / 60, fmax=1 / 3))
    shock = (core * 0.9 * tex + wide * 1.1) * 0.15
    lin += shock[..., None] * np.array([0.30, 0.95, 0.78], F32)
    fil = thread(fn((H, W), 2.4, 33, fmin=1 / 70, fmax=1 / 3, aniso=(3.0, 1.0)), 0.22) * blur(tmp[..., 1], 10.0) * 0.35
    lin += fil[..., None] * np.array([0.35, 0.95, 0.80], F32)

    # ---------------- far field
    lin += bg_galaxies(83, n=40, ymax=0.95, bright_n=5, amp_scale=1.1)
    lin += sky_base(83)
    lin += field_stars(8302, n=15000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(8303, n=240, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.5, bloom_amt=0.11, bloom_thr=0.9, sat=1.1)


if __name__ == "__main__":
    render()
