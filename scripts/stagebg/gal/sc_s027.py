# -*- coding: utf-8 -*-
"""s027 ANTENNAE - two merging discs, dusty pink overlap, two long clumpy tidal tails."""
import numpy as np
from lib_galA import *

A_C = (535, 770)
B_C = (668, 890)


def render(sid="s027"):
    rng = np.random.default_rng(2701)
    X, Y = grids()
    lin = np.zeros((H, W, 3), F32)

    # ---------------------------------------------------------------- the two discs (smooth old light, with grain)
    def disc(cx, cy, pa, q, re, n, amp, col, ngr, seed):
        I = sersic((H, W), cx, cy, pa, q, re, n, amp, soft=2.5)
        I = I * (1 - smoothstep(re * 3.2, re * 5.5, np.hypot(X - cx, Y - cy)))
        I = I * lognoise(seed, 0.30, 1 / 150, 1 / 5)
        return stars_from(I, float(I.sum()) * 1.0, col, "old", rng, ngr, alpha=1.6, dyn=20, tint=0.4, smooth_frac=0.8), I

    dA, IA = disc(A_C[0], A_C[1], -0.75, 0.60, 115, 1.4, 0.15, np.array([1.0, 0.86, 0.66], F32), 130000, 3)
    dB, IB = disc(B_C[0], B_C[1], 0.45, 0.78, 92, 1.6, 0.13, np.array([1.0, 0.84, 0.64], F32), 110000, 4)
    lin += dA + dB
    for (cx, cy, a) in ((A_C[0], A_C[1], 1.7), (B_C[0], B_C[1], 1.3)):
        lin += (a * np.exp(-((X - cx) ** 2 + (Y - cy) ** 2) / (2 * 4.0 ** 2)) + 0.35 * np.exp(-((X - cx) ** 2 + (Y - cy) ** 2) / (2 * 14 ** 2)))[..., None] * np.array([1.0, 0.80, 0.55], F32)

    # ---------------------------------------------------------------- tidal tails
    tails = [
        dict(pts=[(480, 735), (392, 650), (292, 520), (214, 360), (186, 215), (246, 110), (330, 70)],
             w=[30, 21, 15, 11, 8, 6, 5], n=150000, seed=11, tot=2300.0),
        dict(pts=[(722, 940), (830, 1010), (950, 1100), (1040, 1220), (1070, 1360), (1020, 1480), (940, 1540)],
             w=[30, 21, 15, 12, 9, 7, 5], n=150000, seed=21, tot=2000.0),
    ]
    for T in tails:
        lin0 = lin.copy()
        xs, ys, t = curve_particles(T["pts"], T["w"], T["n"], rng, T["seed"], falloff=0.75, clump=0.28, wander=4.0, cscales=(700, 200, 70, 25), root=0.22)
        col = np.array([0.74, 0.80, 1.0], F32)
        lin += pts_layer(xs, ys, T["tot"], col, "young", rng, alpha=1.35, dyn=60, tint=0.45, smooth_frac=0.30, smooth_sig=(1.6, 3.5, 7.0))
        # old-star underlay: smoother, broader, yellower
        xs, ys, t = curve_particles(T["pts"], [w * 1.5 for w in T["w"]], 60000, rng, T["seed"] + 3, falloff=0.6, clump=0.2, wander=4.0, cscales=(900, 400, 150))
        lin += pts_layer(xs, ys, T["tot"] * 0.55, np.array([1.0, 0.88, 0.72], F32), "old", rng, alpha=1.5, dyn=15, tint=0.3, smooth_frac=0.5, smooth_sig=(3.0, 7.0, 14.0))
        # star-forming clumps along the tail (tidal dwarf candidates and blue knots)
        kx, ky, kt = curve_particles(T["pts"], [w * 0.8 for w in T["w"]], 11, rng, T["seed"] + 9, falloff=0.5, clump=0.5, wander=4.0)
        cx_, cy_ = [], []
        for x, y, tt in zip(kx, ky, kt):
            nn = int(rng.uniform(150, 900))
            sg = rng.uniform(3.0, 7.0)
            cx_.append(x + rng.standard_normal(nn) * sg); cy_.append(y + rng.standard_normal(nn) * sg)
        lin += pts_layer(np.concatenate(cx_), np.concatenate(cy_), T["tot"] * 0.10, np.array([0.7, 0.78, 1.0], F32), "young", rng, alpha=1.3, dyn=40, tint=0.5, smooth_frac=0.45, smooth_sig=(1.5, 3.5))
        for x, y, tt in zip(kx, ky, kt):
            s = rng.uniform(1.5, 4.5)
            blobs(lin, [x], [y], [s], [rng.uniform(0.5, 2.0) * s], [np.array([0.62, 0.74, 1.0], F32)])
            if rng.random() < 0.35:
                blobs(lin, [x], [y], [s * 0.7], [rng.uniform(0.5, 3.0) * s], [np.array([1.0, 0.45, 0.6], F32)])
        tl = lin - lin0
        tl = tl / (1.0 + (tl / 0.45) ** 2) ** 0.5
        lin = lin0 + tl
        # tail tip: a small condensed blue dwarf
        ex, ey = T["pts"][-2]
        gal_stamp(lin, ex, ey, 11, 0.6, rng.uniform(0, 3), 1.0, 0.06, (0.65, 0.78, 1.0), soft=0.5)
        xs = ex + rng.normal(0, 12, 3500); ys = ey + rng.normal(0, 7, 3500)
        lin += star_layer(xs, ys, 12.0, np.array([0.65, 0.78, 1.0], F32), "young", rng, alpha=1.3, dyn=20, tint=0.5)

    # ---------------------------------------------------------------- overlap region: pink star formation and dust
    ox, oy = 598, 838
    u = (X - ox) * np.cos(0.7) + (Y - oy) * np.sin(0.7)
    v = -(X - ox) * np.sin(0.7) + (Y - oy) * np.cos(0.7)
    ov = np.exp(-(u / 100.0) ** 2 - (v / 52.0) ** 2) * lognoise(61, 0.55, 1 / 90, 1 / 6)
    ovb = np.exp(-(u / 150.0) ** 2 - (v / 95.0) ** 2) * lognoise(62, 0.5, 1 / 70, 1 / 5)
    # diffuse Halpha haze
    lin += (blur(ov, 3.0) * 0.25)[..., None] * np.array([1.0, 0.36, 0.52], F32)
    lin += (blur(ovb, 5.0) * 0.07)[..., None] * np.array([1.0, 0.42, 0.55], F32)
    # HII complexes + super star clusters
    field_blobs(ov * ov * ovb, 240, rng, sig=(1.3, 6.5), flux=(0.6, 4.0), color=(1.0, 0.30, 0.48), img=lin, gain=4.5)
    field_blobs(ov * ovb, 380, rng, sig=(1.0, 3.0), flux=(0.4, 3.0), color=(0.55, 0.70, 1.0), img=lin, gain=3.5)
    field_blobs(ov * ovb, 120, rng, sig=(1.2, 4.0), flux=(0.4, 2.5), color=(1.0, 0.38, 0.55), img=lin, gain=2.5)
    # young blue arcs on the discs
    for (cx, cy, pa, q, re) in ((A_C[0], A_C[1], -0.75, 0.6, 85), (B_C[0], B_C[1], 0.45, 0.78, 70)):
        d = sersic((H, W), cx, cy, pa, q, re * 0.9, 0.8, 1.0)
        lin += stars_from(d * lognoise(int(cx), 0.8, 1 / 60, 1 / 4) * smoothstep(0.1, 0.5, d) * 0.06, 400.0, np.array([0.62, 0.74, 1.0], F32), "young", rng, 60000, alpha=1.3, dyn=40, tint=0.5, smooth_frac=0.4)

    # dust: dark lane arcs through disc A and the overlap, rusty tinge
    gate = np.exp(-(((X - 570) / 210.0) ** 2 + ((Y - 810) / 150.0) ** 2) * 0.8)
    nth = fn((H, W), 2.7, 71, fmin=1 / 200, fmax=1 / 5, aniso=(1.0, 2.2), rot=0.8)
    lane = thread(nth, 0.30)
    big = smoothstep(0.2, 1.2, fn((H, W), 3.0, 72, fmin=1 / 150, fmax=1 / 25))
    tau = gate * (2.0 * lane * (0.4 + 0.6 * big) + 0.5 * big * ov)
    # one big S-shaped lane (the signature dark band west of the overlap)
    ang = np.arctan2(Y - 790, X - 575)
    # polyline lane via distance to a hand-placed arc
    t = np.linspace(0, 1, 400)
    lx = 470 + 140 * t + 18 * np.sin(t * 6.0)
    ly = 745 + 120 * t - 30 * np.sin(t * 3.4)
    from scipy.spatial import cKDTree
    kd = cKDTree(np.c_[lx, ly])
    dd, _ = kd.query(np.c_[X.ravel()[::1], Y.ravel()[::1]], workers=-1)
    dd = dd.reshape(H, W).astype(F32)
    lane2 = np.exp(-(dd / 11.0) ** 2) * (0.6 + 0.8 * lognoise(73, 0.5, 1 / 60, 1 / 6)) * smoothstep(0.0, 0.2, t.mean() + 0 * dd)
    tau += 0.8 * lane2 * np.exp(-(((X - 565) ** 2 + (Y - 815) ** 2) / (2 * 75.0 ** 2)))
    tau = blur(tau.astype(F32), 1.5)
    lin_att = np.exp(-tau[..., None] * np.array([0.55, 0.95, 1.5], F32))
    lin = lin * lin_att

    # ---------------------------------------------------------------- field
    lin += bg_galaxies(27, n=30)
    lin += sky_base(27)
    lin += field_stars(2702, n=15000, fmin=0.007, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(2703, n=200, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, floor=0.006, exposure=1.4)


if __name__ == "__main__":
    render()
