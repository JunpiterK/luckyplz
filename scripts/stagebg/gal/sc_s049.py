# -*- coding: utf-8 -*-
"""s049 LARGE MAGELLANIC CLOUD - irregular dwarf: off-centre stellar bar, resolved stars everywhere, Tarantula-like
nebula complex at one end, bubbles/shells, clusters, faint Halpha filaments."""
import numpy as np
from lib_galA import *

BX, BY, BPA = 600, 720, -0.42     # bar centre and angle (rising to the right)


def bubble(img_dens, cx, cy, R, th, strength, rng, seed, fill=0.25):
    X, Y = grids()
    r = np.hypot(X - cx, Y - cy)
    ang = np.arctan2(Y - cy, X - cx)
    # ragged shell: radius modulated with angle, rim brightness uneven
    rag = 1 + 0.18 * noise1d(720, seed, (180, 70, 25), (1.0, 0.6, 0.4))[(((ang + np.pi) / (2 * np.pi) * 719).astype(int)) % 720]
    rim = np.exp(-0.5 * ((r - R * rag) / th) ** 2)
    rim = rim * (0.35 + 0.65 * np.exp(0.9 * fn((H, W), 2.0, seed + 1, fmin=1 / 60, fmax=1 / 4)).clip(0, 3) / 2.5)
    haze = fill * (r < R * rag * 1.05) * np.exp(-(r / (R * 1.6)) ** 2)
    img_dens += strength * (rim + haze * (0.5 + 0.5 * smoothstep(-0.5, 1.0, fn((H, W), 2.2, seed + 2, fmin=1 / 50, fmax=1 / 4))))


def render(sid="s049"):
    rng = np.random.default_rng(4901)
    X, Y = grids()
    c, s_ = np.cos(BPA), np.sin(BPA)
    u = (X - BX) * c + (Y - BY) * s_
    v = -(X - BX) * s_ + (Y - BY) * c
    lin = np.zeros((H, W, 3), F32)

    # ---------------------------------------------------------------- stellar populations
    # irregular extended body (big lumpy ellipse), the bar, and a faint curved 'arm' sagging to the lower right
    body = np.exp(-np.hypot(u / 520.0, v / 330.0) ** 1.8) * 0.035
    bar = np.exp(-(np.abs(u) / 330.0) ** 2.5 - (np.abs(v) / 80.0) ** 1.6) * 0.20 + np.exp(-(np.abs(u) / 440.0) ** 3 - (np.abs(v) / 120.0) ** 1.8) * 0.06
    t = np.linspace(0, 1, 500)
    ax = BX + 320 + 330 * np.sin(t * 2.0) * 0.9 + 60 * t
    ay = BY + 40 + 520 * t ** 1.1
    kd_pts = np.c_[ax, ay]
    from scipy.spatial import cKDTree
    d_arm, _ = cKDTree(kd_pts).query(np.c_[X.ravel(), Y.ravel()], workers=-1)
    d_arm = d_arm.reshape(H, W).astype(F32)
    arm = np.exp(-(d_arm / 70.0) ** 1.4) * 0.030
    lumpy = lognoise(1, 0.26, 1 / 500, 1 / 14)
    dens = (body + bar + arm) * lumpy
    # holes (supergiant-shell cavities) in the old population
    holes = 1 - 0.55 * smoothstep(0.3, 1.2, fn((H, W), 3.0, 2, fmin=1 / 250, fmax=1 / 40))
    dens = dens * holes
    lin += stars_from(dens, float(dens.sum()) * 1.0, np.array([0.95, 0.90, 0.80], F32), "old", rng, 420000, alpha=1.30, dyn=120, tint=0.45, smooth_frac=0.62, smooth_sig=(1.6, 5.0))
    # young blue population: patchier, concentrated on the bar edges and the arm
    yd = (body * 0.5 + bar * 0.5 + arm * 1.6) * lognoise(3, 1.1, 1 / 220, 1 / 6)
    lin += stars_from(yd, float(yd.sum()) * 0.5, np.array([0.58, 0.72, 1.0], F32), "young", rng, 260000, alpha=1.25, dyn=140, tint=0.5, smooth_frac=0.35, smooth_sig=(1.2, 3.0))

    # ---------------------------------------------------------------- star clusters (blue compact, a few with halos)
    cd = (bar + arm * 1.5 + body * 0.8) * lognoise(4, 0.9, 1 / 200, 1 / 8)
    field_blobs(cd, 120, rng, sig=(0.9, 2.2), flux=(0.8, 4.0), color=(0.72, 0.82, 1.0), img=lin, gain=2.0)
    field_blobs(cd, 28, rng, sig=(2.0, 4.5), flux=(0.8, 3.0), color=(0.85, 0.88, 1.0), img=lin, gain=1.0)
    # a handful of rich clusters resolved into dozens of stars
    for _ in range(14):
        xs, ys = sample_cdf(cd, 1, rng)
        n = int(rng.integers(300, 1400))
        sg = rng.uniform(3, 8)
        px = xs + rng.standard_normal(n) * sg; py = ys + rng.standard_normal(n) * sg
        lin += star_layer(px, py, rng.uniform(1.5, 6.0), np.array([0.75, 0.82, 1.0], F32), "young", rng, alpha=1.2, dyn=30, tint=0.5, blur_px=0.9)

    # ---------------------------------------------------------------- Halpha: diffuse web + bubbles + Tarantula complex
    gas = np.zeros((H, W), F32)
    web = thread(fn((H, W), 2.5, 11, fmin=1 / 260, fmax=1 / 5, aniso=(1.0, 1.4), rot=0.7), 0.30) * (body * 8 + bar * 3 + arm * 6) * lognoise(12, 0.8, 1 / 200, 1 / 10)
    gas += web * 0.2
    # medium HII complexes (N11, N44, N159... style bubbles)
    cd2 = ((bar + arm * 1.2 + body) * lognoise(5, 0.7, 1 / 250, 1 / 10)) ** 1.8
    pos = []
    for i in range(8):
        px, py = sample_cdf(cd2, 1, rng)
        R = rng.uniform(14, 40)
        bubble(gas, float(px[0]), float(py[0]), R, rng.uniform(4.0, 8.0), rng.uniform(0.06, 0.22), rng, 100 + i * 7, fill=0.5)
    # Tarantula (30 Dor): big complex at the upper-left end of the bar
    T0 = (BX - 300 * c + 45, BY - 300 * s_ - 60)
    tg = np.zeros((H, W), F32)
    rt = np.hypot(X - T0[0], Y - T0[1])
    tg += np.exp(-(rt / 80.0) ** 1.5) * 0.16 * lognoise(30, 0.9, 1 / 90, 1 / 5)
    # nested shells / loops
    for i, (dx_, dy_, R, th, st) in enumerate([(0, 0, 36, 7, 1.4), (-38, 22, 24, 5, 1.0), (30, -34, 28, 6, 1.0), (62, 18, 22, 5, 0.9),
                                              (-18, -52, 30, 6, 0.9), (-62, -14, 20, 4.5, 0.8), (10, 62, 26, 5, 0.8), (95, -30, 26, 6, 0.6)]):
        bubble(tg, T0[0] + dx_, T0[1] + dy_, R, th, st, rng, 300 + i * 11, fill=0.3)
    fil = thread(fn((H, W), 2.4, 31, fmin=1 / 140, fmax=1 / 3.5, aniso=(1.0, 2.2), rot=1.1), 0.22) * np.exp(-(rt / 120.0) ** 2)
    tg += fil * 0.55 * lognoise(32, 0.6, 1 / 60, 1 / 4)
    # dark dust threads in front of the nebula
    tau_t = 1.2 * thread(fn((H, W), 2.6, 33, fmin=1 / 90, fmax=1 / 4, aniso=(1.0, 2.0), rot=0.4), 0.28) * np.exp(-(rt / 100.0) ** 2)
    tg = tg * np.exp(-tau_t * 0.9)
    gas_all = gas * 0.5 + tg * 1.45
    gas_all = blur(gas_all.astype(F32), 0.9)
    # colour: Halpha red-pink outside, brighter pinkish-white in the hot centres; a touch of teal [OIII] at the core
    hot = smoothstep(0.7, 3.0, gas_all)
    pink = np.array([1.0, 0.30, 0.46], F32)
    whitish = np.array([1.0, 0.72, 0.82], F32)
    teal = np.array([0.30, 0.85, 0.80], F32)
    lin += gas_all[..., None] * (pink * (1 - hot[..., None]) + whitish * hot[..., None]) * 0.40
    lin += (np.exp(-(rt / 24.0) ** 2) * gas_all * 0.10)[..., None] * teal
    # R136 super star cluster
    n = 1200
    px = T0[0] + rng.standard_normal(n) * 4.5; py = T0[1] + rng.standard_normal(n) * 4.5
    lin += star_layer(px, py, 7.0, np.array([0.7, 0.8, 1.0], F32), "young", rng, alpha=1.1, dyn=60, tint=0.6, blur_px=0.9)
    lin += (1.1 * np.exp(-(rt / 3.2) ** 2) + 0.35 * np.exp(-(rt / 10.0) ** 2))[..., None] * np.array([0.75, 0.85, 1.0], F32)
    # dust patches elsewhere (lower edge of the bar)
    tau = 0.9 * smoothstep(0.3, 1.2, fn((H, W), 3.0, 41, fmin=1 / 120, fmax=1 / 6, aniso=(1.0, 1.6), rot=BPA)) * np.exp(-((v - 55) / 60.0) ** 2) * np.exp(-(u / 420.0) ** 2)
    tau = blur(tau.astype(F32), 1.5)
    lin_att = np.exp(-tau[..., None] * np.array([0.6, 0.95, 1.4], F32))
    lin = lin * lin_att

    # ---------------------------------------------------------------- field
    lin += bg_galaxies(49, n=14, ymax=0.95, amp_scale=0.8)
    lin += sky_base(49)
    lin += field_stars(4902, n=15000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(4903, n=220, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.3)


if __name__ == "__main__":
    render()
