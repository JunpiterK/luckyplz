# -*- coding: utf-8 -*-
"""s076 BODE'S GALAXY - M81: grand-design spiral with a big yellow bulge, tight smooth arms and dust lanes (spiral.py
machinery with tight pitch, inclined ~58 deg), plus M82 the Cigar: thin mottled disc with a starburst core and red H-alpha
filaments blown out of the plane. Faint Arp's-loop-like tidal cirrus between them."""
import numpy as np
from lib_galB import *
import spiral

M81 = dict(seed=761, cx=395, cy=690, pa=1.95, inc=58.0, R=470, G=1900, mode="arms", m=2,
           tau_blur=0.9, pitch=13.5, r0=0.06, sharp=2.6, q=0.18, ph=0.5, ph2=0.0,
           wob=(0.10, 0.015), hd=0.34, hy=0.55, rin=0.10, bead=0.55, clump=0.45, clump_fmax=1 / 9, young_blur=0.7, oarm=1.2, edge=0.90,
           tau=3.2, thr_aniso=3.0, lane_base=0.70, along_floor=0.35, mist=0.03, dust_shift=0.40, lane_sharp=9.0, lane_w=1.0, dust_in=0.09, dust_h=0.8,
           feather=0.35, fea_aniso=8.0, spur=dict(pitch=9.0, k=2, strength=0.16, sharp=5.0, g0=0.1, g1=1.0, ph=0.9),
           disc_tex=0.06, kr=(0.88, 1.0, 1.18), thr_w=0.30, fea_w=0.24, disc_blue=0.03,
           n_hii=900, hii_gain=0.8, hii_size=1.2, hii_h=0.45, hii_children=4, hii_haze=0.05, hii_shift=0.08, knot0=0.1,
           smooth=0.72, k_old=1.05, k_young=0.85, n_young=240000, n_old=420000, old_grain=0.08, old_dyn=9,
           c_old=(1.0, 0.84, 0.60), c_old_out=(0.96, 0.86, 0.72), c_young=(0.50, 0.66, 1.0),
           bulge=dict(re=62, n=2.4, q=0.84, amp=0.55, soft=4.0, c_core=(1.0, 0.80, 0.50), c_out=(0.98, 0.85, 0.64)),
           nucleus=dict(amp=2.0, sig=2.8), gain=0.5)

M82C = (905.0, 380.0)
M82PA = -0.30


def render(sid="s076"):
    rng = np.random.default_rng(7601)
    lin, info = spiral.compose(M81)
    X, Y = grids()
    # ---- M82 ----------------------------------------------------------------
    cx, cy = M82C
    ca, sa = np.cos(M82PA), np.sin(M82PA)
    u = (X - cx) * ca + (Y - cy) * sa            # along the disc
    v = -(X - cx) * sa + (Y - cy) * ca           # across (outflow axis)
    disc = sersic((H, W), cx, cy, M82PA, 0.19, 150, 1.0, 0.085, soft=0.9) * np.exp(-(np.abs(u) / 330.0) ** 3)
    disc += sersic((H, W), cx, cy, M82PA, 0.40, 46, 1.6, 0.05, soft=0.8)
    # patchy dust across the disc: lumps and threads, thickest below/at the near edge
    n1 = lognoise(11, 0.9, 1 / 120, 1 / 5, aniso=(1.0, 2.6), rot=M82PA)
    dust = np.exp(-0.5 * (v / 20.0) ** 2) * smoothstep(-0.2, 1.0, fn((H, W), 2.5, 12, fmin=1 / 90, fmax=1 / 4, aniso=(1.0, 2.8), rot=M82PA)) * (1 - smoothstep(230, 340, np.abs(u)))
    tau = 2.2 * dust + 0.9 * thread(fn((H, W), 2.5, 13, fmin=1 / 70, fmax=1 / 4, aniso=(1.0, 3.0), rot=M82PA), 0.3) * np.exp(-0.5 * (v / 30.0) ** 2) * (1 - smoothstep(190, 320, np.abs(u)))
    tau = blur(tau.astype(F32), 1.0)
    L82 = disc * n1
    m82 = stars_from(L82, float(L82.sum()) * 1.0, np.array([1.0, 0.88, 0.72], F32), "old", rng, 160000, alpha=1.5, dyn=20, tint=0.4, smooth_frac=0.7, smooth_sig=(1.3, 4.0))
    # starburst knots in the centre (blue-white clusters)
    cc = np.exp(-0.5 * ((u / 55.0) ** 2 + (v / 9.0) ** 2))
    field_blobs(cc, 40, rng, sig=(1.0, 3.0), flux=(0.6, 3.0), color=(0.8, 0.88, 1.0), img=m82, gain=3.0)
    m82 = m82 * np.exp(-tau[..., None] * np.array([0.6, 0.95, 1.5], F32))
    lin += m82
    # outflow: H-alpha plumes along the minor axis: texture lives in the galaxy frame (u along disc, v across), streaks run along v
    NV, NU = 1800, 900
    tex_f = fn((NV, NU), 2.0, 14, fmin=1 / 110, fmax=1 / 2.2, aniso=(7.0, 1.0))
    tex_g = fn((NV, NU), 2.5, 15, fmin=1 / 400, fmax=1 / 10, aniso=(2.5, 1.0))
    wobv = noise1d(NV, 5, (500, 170), (1.0, 0.5))
    cu, cv = u + NU / 2 + 22 * np.interp(v + NV / 2, np.arange(NV), wobv), v + NV / 2
    fil_n = ndi.map_coordinates(tex_f, [np.clip(cv, 0, NV - 1), np.clip(cu, 0, NU - 1)], order=1)
    gat_n = ndi.map_coordinates(tex_g, [np.clip(cv, 0, NV - 1), np.clip(cu, 0, NU - 1)], order=1)
    rad = np.abs(v)
    cone = np.exp(-0.5 * (u / (14.0 + 0.20 * rad)) ** 2) * smoothstep(10, 55, rad) * np.exp(-(rad / 190.0) ** 1.4)
    fil = thread(fil_n, 0.16) * 0.9 + 0.25 * smoothstep(0.5, 2.0, fil_n)
    plume = cone * fil * smoothstep(-0.8, 0.9, gat_n)
    lin += (plume * 0.36)[..., None] * np.array([1.0, 0.24, 0.20], F32)
    lin += (blur(cone * smoothstep(-0.5, 1.0, gat_n), 6.0) * 0.06)[..., None] * np.array([0.9, 0.35, 0.40], F32)
    # outflow also glows pink-white right at the nucleus
    lin += (np.exp(-0.5 * ((u / 18.0) ** 2 + (v / 40.0) ** 2)) * 0.12)[..., None] * np.array([1.0, 0.55, 0.5], F32)

    # ---- faint tidal cirrus between the two (HI bridge is invisible in optical, but integrated flux nebula is real)
    bridge = np.exp(-0.5 * (((X - 690) * 0.6 + (Y - 480) * 0.8 - 40) / 90.0) ** 2) * np.exp(-0.5 * (((X - 690) * 0.8 - (Y - 480) * 0.6) / 260.0) ** 2)
    bridge = bridge * lognoise(16, 0.8, 1 / 260, 1 / 10) * thread(fn((H, W), 2.4, 17, fmin=1 / 180, fmax=1 / 8), 0.9) * 0.7
    lin += (bridge * 0.0050)[..., None] * np.array([0.85, 0.80, 0.78], F32)

    # NGC 3077-like dwarf (small, with dust) lower right
    lin += sersic((H, W), 1010, 905, 0.4, 0.62, 30, 1.6, 0.040, soft=0.5)[..., None] * np.array([1.0, 0.86, 0.68], F32) * lognoise(18, 0.5, 1 / 40, 1 / 3)[..., None]

    lin += bg_galaxies(76, n=34, ymax=0.95)
    lin += sky_base(76)
    lin += field_stars(7602, n=16000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(7603, n=240, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.0, bloom_amt=0.12, bloom_thr=0.9, sat=1.08)


if __name__ == "__main__":
    render()
