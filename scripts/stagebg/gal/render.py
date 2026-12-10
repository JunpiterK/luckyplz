# -*- coding: utf-8 -*-
"""galaxies family renderer.   python render.py s003 [s006 s013 s019] [--crop]
Writes ../out/<id>.png (600x1200). Work files in ../out/work/gal/."""
import os
import sys
import time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from galib import *
import spiral

WORK = os.path.join(OUTDIR, "work", "gal")
os.makedirs(WORK, exist_ok=True)
YY = (np.arange(H, dtype=F32) / H)[:, None]


def sky_base(seed, tint=(0.0026, 0.0036, 0.0068), haze=0.012, haze_col=(0.85, 0.80, 0.80)):
    """deep blue-black sky + a faint filamentary galactic-cirrus haze (sheets, not cotton), stronger low in the frame."""
    n1 = fn((H, W), 3.2, seed, fmin=1 / 700, fmax=1 / 18)
    n2 = fn((H, W), 3.0, seed + 1, fmin=1 / 900, fmax=1 / 120)
    n3 = fn((H, W), 2.2, seed + 2, fmin=1 / 60, fmax=1 / 4)
    sheets = np.exp(-np.abs(n1) / 0.45) * smoothstep(-0.3, 1.2, n2)
    cirrus = sheets * (0.55 + 0.45 * smoothstep(-1.0, 1.5, n3))
    base = np.array(tint, F32)[None, None, :] * np.ones((H, W, 1), F32)
    base += (cirrus * haze)[..., None] * np.array(haze_col, F32) * (0.45 + 1.1 * YY)[..., None]
    return base


def finish_scene(lin, sid, **kw):
    im = finish(lin, sid, **kw)
    a = np.asarray(im).astype(np.float32) / 255
    L = luma(a)
    print("%s mean %.3f lower35 %.3f max %.2f" % (sid, L.mean(), L[int(FH * .65):].mean(), L.max()), flush=True)
    return im



def arm_xy(S, k, rfrac):
    """sky position of arm k at radius rfrac*R (wobble-free)."""
    R = S["R"]
    tanp = np.tan(np.radians(S["pitch"]))
    psi = (2 * np.pi * k - S.get("ph", 0.0)) / S.get("m", 2)
    rr = rfrac * R
    th = np.log(rr / (S["r0"] * R)) / tanp + psi
    xp, yp = rr * np.cos(th), rr * np.sin(th)
    ca, sa, ci = np.cos(S["pa"]), np.sin(S["pa"]), np.cos(np.radians(S["inc"]))
    return S["cx"] + xp * ca - yp * ci * sa, S["cy"] + xp * sa + yp * ci * ca


def struct_layer(dens, color, rng, grain_frac=0.4, n_grain=20000, dyn=60.0, alpha=1.3, kind="old", tint=0.5, att=None):
    """smooth density image -> smooth glow + resolved-star grain sampled from the same density."""
    color = np.asarray(color, F32)
    sm = dens[..., None] * color * (1 - grain_frac)
    xs, ys = sample_cdf(np.maximum(dens, 0), n_grain, rng)
    g = star_layer(xs, ys, float(dens.sum()) * grain_frac, color, kind, rng, alpha=alpha, dyn=dyn, tint=tint)
    out = sm + g
    if att is not None:
        out = out * att[..., None]
    return out


def dusty_ellipse(cx, cy, pa, q, re, n, amp, color, seed, dust=0.6, soft=3.0, grain=0.35, ngr=12000):
    """a small elliptical/lenticular with dark dust threads in front (NGC 5195 style)."""
    rng = np.random.default_rng(seed)
    I = sersic((H, W), cx, cy, pa, q, re, n, amp, soft=soft)
    dd = np.hypot(*np.meshgrid(np.arange(W) - cx, np.arange(H) - cy)).astype(F32)
    I = I * np.exp(-(dd / (re * 3.6)) ** 2.5)
    th = thread(fn((H, W), 2.8, seed + 1, fmin=1 / 150, fmax=1 / 18, aniso=(1.0, 2.5), rot=pa + 0.6), 0.6)
    gate = smoothstep(-0.3, 0.9, fn((H, W), 3.0, seed + 2, fmin=1 / 150, fmax=1 / 20))
    tau = dust * (th * gate * 1.6 + 0.35 * smoothstep(0.3, 1.5, fn((H, W), 3.0, seed + 3, fmin=1 / 100, fmax=1 / 15)))
    tau = tau * np.exp(-(dd / (re * 2.5)) ** 2)
    tau = blur(tau, 2.2)
    att = np.exp(-tau[..., None] * np.array([0.8, 1.0, 1.3], F32))
    return struct_layer(I, color, rng, grain_frac=grain, n_grain=ngr, dyn=10.0, alpha=1.6, tint=0.4) * att



SPEC = {}
SPEC['s003'] = dict(gain=0.58, seed=31, cx=585, cy=800, pa=-1.0, inc=77.0, R=830, G=2100, mode="rings", tex_along="ang",
         rings=[(0.20, 0.025, 0.5), (0.42, 0.045, 0.9), (0.60, 0.05, 1.0), (0.78, 0.06, 0.75)],
         wob=(0.9, 0.5), lop=0.05, lop_th=0.8, hd=0.34, hy=0.8, rin=0.12, bead=0.5, clump=0.55, clump_fmax=1/16, young_blur=1.6, oarm=0.35,
         edge=0.90, tau=4.5, mist=0.30, arc0=-0.5, lane_w=1.0, near_boost=0.7, old_grain=0.3, old_dyn=50, thr_w=0.4, thr_aniso=3.2, t1w=0.7, tau_blur=1.4, mist_fmax=1/55, dust_off=0.035, dust_in=0.12, dust_h=0.9, feather=0.5, 
         disc_blue=0.02, n_hii=70, hii_gain=0.5, hii_children=3, hii_haze=0.15, smooth=0.86,
         k_old=0.95, k_young=0.5, grain_gain=0.8, dyn=25.0, n_young=220000, n_old=300000,
         c_old=(1.0, 0.80, 0.55), c_old_out=(0.93, 0.86, 0.78), c_young=(0.45, 0.62, 1.0),
         bulge=dict(re=95, n=2.6, q=0.80, amp=0.55, soft=7.0, c_core=(1.0, 0.79, 0.50), c_out=(0.97, 0.84, 0.66),
                    halo=dict(re=260, n=1.5, q=0.55, amp=0.020, soft=1.0)),
         nucleus=dict(amp=3.0, sig=3.2))

SPEC['s006'] = dict(gain=0.38, seed=61, cx=585, cy=930, pa=2.94, inc=22.0, R=520, G=1800, mode="arms", m=2,
                    tau_blur=0.8, pitch=21.0, r0=0.045, sharp=6.5, q=0.30, ph=0.3, ph2=0.0,
                    wob=(0.28, 0.03), hd=0.55, hy=1.0, rin=0.07, bead=1.1, clump=0.7, clump_fmax=1/10, young_blur=0.6, oarm=4.0, edge=0.92,
                    tau=2.5, thr_aniso=3.0, lane_base=0.6, along_floor=0.3, mist=0.02, dust_shift=0.50, lane_sharp=11.0, lane_w=1.0, dust_in=0.05, dust_h=0.85,
                    feather=0.45, fea_aniso=8.0, spur=dict(pitch=11.0, k=3, strength=0.30, sharp=6.0, g0=0.0, g1=0.9, ph=0.4), disc_tex=0.07, kr=(0.88, 1.0, 1.18), thr_w=0.32, fea_w=0.26, disc_blue=0.03,
                    n_hii=1300, hii_gain=1.0, hii_size=1.35, hii_h=0.4, hii_children=5, hii_haze=0.05, hii_shift=0.08, knot0=0.1,
                    smooth=0.65, k_old=0.85, k_young=1.0, n_young=220000, n_old=380000, old_grain=0.07, old_dyn=8,
                    c_old=(1.0, 0.82, 0.62), c_old_out=(0.92, 0.84, 0.70), c_young=(0.48, 0.64, 1.0),
                    bulge=dict(re=26, n=2.3, q=0.88, amp=0.55, soft=5.0, c_core=(1.0, 0.80, 0.52), c_out=(0.97, 0.84, 0.66)),
                    nucleus=dict(amp=1.6, sig=2.6))


SPEC['s019'] = dict(gain=0.40, seed=191, cx=600, cy=790, pa=1.2, inc=18.0, R=530, G=1900, mode="arms", m=3,
                    pitch=26.0, r0=0.05, sharp=5.0, q=0.60, ph=1.0, ph2=0.8, lop=0.04, lop_th=2.2,
                    wob=(0.34, 0.05), hd=0.45, hy=1.0, rin=0.06, bead=1.0, bead_an=1.3, clump=0.8, clump_fmax=1/9, young_blur=0.6, oarm=2.2, edge=0.9,
                    spur=dict(pitch=15.0, k=3, strength=0.35, sharp=6.0, g0=-0.1, g1=0.8, ph=1.3),
                    tau=2.3, tau_blur=0.8, thr_aniso=3.0, lane_base=0.5, along_floor=0.4, mist=0.02, dust_shift=0.55, lane_sharp=11.0,
                    lane_w=1.0, dust_in=0.08, dust_h=0.6, feather=0.4, fea_aniso=8.0, disc_tex=0.07, kr=(0.88, 1.0, 1.18),
                    disc_blue=0.05, n_hii=1500, hii_gain=0.55, hii_h=0.4, hii_children=5, hii_size=1.3, hii_haze=0.05,
                    hii_shift=0.25, knot0=0.0,
                    smooth=0.6, k_old=0.75, k_young=1.4, n_young=300000, n_old=300000, old_grain=0.07, old_dyn=8,
                    c_old=(1.0, 0.88, 0.70), c_old_out=(0.80, 0.86, 1.0), c_young=(0.42, 0.60, 1.0),
                    bulge=dict(re=11, n=2.0, q=0.9, amp=0.45, soft=4.0, c_core=(1.0, 0.82, 0.55), c_out=(0.97, 0.86, 0.70)),
                    nucleus=dict(amp=1.0, sig=2.0))

SPEC['s013'] = dict(gain=1.05, seed=131, cx=600, cy=900, pa=-0.075, inc=85.2, R=560, G=1400, mode="rings", tex_along="ang",
                    rings=[(0.72, 0.22, 1.0)], ring_wob=0.02, thick=5.0, thick_tau=1.8,
                    wob=(0.5, 0.1), hd=0.28, hy=0.6, rin=0.15, bead=0.8, clump=0.6, oarm=0.0, edge=1.0,
                    tau=3.6, lane_base=0.9, t1w=0.9, along_floor=0.55, mist=0.05, arc0=-2.0, lane_w=1.0, dust_off=0.0, dust_in=0.10, dust_h=1.4, feather=0.0, thr_aniso=1.4,
                    thr_w=0.5, disc_blue=0.0, n_hii=0, smooth=0.8, k_old=1.4, k_young=0.1, n_young=30000, n_old=300000,
                    old_grain=0.25, old_dyn=10, near_boost=0.4, tau_gain=1.0, kr=(0.85, 1.0, 1.25),
                    c_old=(1.0, 0.84, 0.60), c_old_out=(0.98, 0.92, 0.80), c_young=(0.7, 0.8, 1.0),
                    bulge=dict(re=165, n=1.9, q=0.84, amp=0.30, soft=4.0, c_core=(1.0, 0.84, 0.58), c_out=(0.98, 0.90, 0.76),
                               halo=dict(re=320, n=1.6, q=0.80, amp=0.010, soft=1.0)),
                    nucleus=dict(amp=0.9, sig=3.0))

# --------------------------------------------------------------------------- s003 Andromeda
def s003():
    S = SPEC['s003']
    lin, info = spiral.compose(S)
    ca, sa = np.cos(S["pa"]), np.sin(S["pa"])
    # satellites
    nx, ny = -sa, ca
    m32 = (S["cx"] + 245 * nx + 70 * ca, S["cy"] + 245 * ny + 70 * sa)
    m110 = (S["cx"] - 400 * nx - 60 * ca, S["cy"] - 400 * ny - 60 * sa)
    s1 = sersic((H, W), m32[0], m32[1], S["pa"] + 0.5, 0.80, 11, 3.2, 0.34, soft=2.2)
    s1 += sersic((H, W), m32[0], m32[1], S["pa"] + 0.5, 0.85, 34, 1.4, 0.022, soft=1.0)
    lin += s1[..., None] * np.array([1.0, 0.88, 0.70], F32)
    s2 = sersic((H, W), m110[0], m110[1], S["pa"] + 0.35, 0.46, 78, 1.3, 0.060, soft=1.0)
    dn = 0.85 + 0.15 * fn((H, W), 2.5, 77, fmin=1 / 120, fmax=1 / 8)
    dpatch = 1 - 0.35 * smoothstep(0.4, 1.4, fn((H, W), 3.0, 78, fmin=1 / 90, fmax=1 / 25)) * np.exp(-(((np.arange(W)[None, :] - m110[0]) / 60.0) ** 2 + ((np.arange(H)[:, None] - m110[1]) / 40.0) ** 2))
    lin += (s2 * dn * dpatch)[..., None] * np.array([1.0, 0.88, 0.70], F32)
    # stars: grain around satellites
    rng = np.random.default_rng(5)
    for (px, py, rr, nn, tot) in ((m32[0], m32[1], 22, 4000, 0.9), (m110[0], m110[1], 62, 20000, 3.0)):
        xs = px + rng.normal(0, rr * 0.8, nn); ys = py + rng.normal(0, rr * 0.5, nn)
        lin += star_layer(xs, ys, tot, np.array([1, .85, .65], F32), "old", rng, alpha=1.5, dyn=30, tint=0.4)
    lin += bg_galaxies(21, n=26)
    lin += sky_base(3)
    lin += field_stars(404, n=20000, fmin=0.008, alpha=1.35, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(405, n=260, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return lin


GRADE = {"s013": dict(exposure=0.9, bloom_amt=0.08, bloom_thr=1.1, sat=1.05, seed=13),
         "s019": dict(exposure=1.0, bloom_amt=0.12, bloom_thr=0.9, sat=1.05, seed=19),
         "s006": dict(exposure=1.0, bloom_amt=0.12, bloom_thr=0.9, sat=1.05, seed=6),
         "s003": dict(exposure=1.0, bloom_amt=0.12, bloom_thr=0.9, sat=1.05, seed=3)}


def s006():
    S = SPEC['s006']
    lin, info = spiral.compose(S)
    rng = np.random.default_rng(66)
    R = S["R"]
    p0 = arm_xy(S, 0, 0.92)
    ca, sa = np.cos(S["pa"]), np.sin(S["pa"])
    comp = (975, 480)      # NGC 5195, upper right
    print("arm0 end", p0, "companion", comp)
    # companion with dust in front
    lin += dusty_ellipse(comp[0], comp[1], -0.6, 0.74, 40, 2.8, 0.85, (1.0, 0.84, 0.60), 71, dust=0.75, grain=0.2, ngr=45000)
    Yg_, Xg_ = np.mgrid[0:H, 0:W].astype(F32)
    lin += (1.3 * np.exp(-((Xg_ - comp[0] + 4) ** 2 + (Yg_ - comp[1] - 2) ** 2) / (2 * 3.0 ** 2)) + 0.25 * np.exp(-((Xg_ - comp[0]) ** 2 + (Yg_ - comp[1]) ** 2) / (2 * 11.0 ** 2)))[..., None] * np.array([1.0, 0.88, 0.66], F32)
    # tidal bridge: arm end -> companion, bluish with dust threads
    mid = ((p0[0] + comp[0]) / 2 + 40, (p0[1] + comp[1]) / 2 + 20)
    rb = ribbon((H, W), [p0, mid, (comp[0] - 40, comp[1] + 25)], [26, 34, 30], 3)
    nb = np.exp(0.7 * fn((H, W), 2.4, 91, fmin=1 / 90, fmax=1 / 6))
    rb = rb * nb * 0.008
    thb = 1 - 0.6 * thread(fn((H, W), 2.4, 92, fmin=1 / 60, fmax=1 / 5, aniso=(1, 2.5), rot=0.5), 0.35) * smoothstep(0.002, 0.01, rb)
    lin += struct_layer(rb * thb, (0.62, 0.74, 1.0), rng, grain_frac=0.5, n_grain=26000, dyn=40, kind="young", tint=0.6)
    # faint tidal plumes around the pair
    pl = ribbon((H, W), [(comp[0] + 20, comp[1] - 60), (comp[0] + 140, comp[1] - 190), (comp[0] + 60, comp[1] - 330)], [60, 80, 90], 5)
    pl += ribbon((H, W), [(S["cx"] - 280, S["cy"] + 330), (S["cx"] - 420, S["cy"] + 150), (S["cx"] - 330, S["cy"] - 120)], [70, 90, 80], 6)
    pl = pl * (0.00028 * np.exp(0.8 * fn((H, W), 2.8, 93, fmin=1 / 200, fmax=1 / 15)))
    lin += struct_layer(pl, (0.9, 0.88, 0.85), rng, grain_frac=0.6, n_grain=15000, dyn=20, kind="old", tint=0.5)
    lin += bg_galaxies(33, n=26)
    lin += sky_base(6)
    lin += field_stars(606, n=17000, fmin=0.008, alpha=1.4, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    return lin


def s019():
    S = SPEC['s019']
    lin, info = spiral.compose(S)
    lin += bg_galaxies(19, n=30)
    lin += sky_base(19)
    lin += field_stars(1919, n=16000, fmin=0.008, alpha=1.4, fmax=5.0, spike_ang=0.3, n_spike=5, zone=(0.05, 0.95, 0.03, 0.8))
    return lin


def s013():
    S = SPEC['s013']
    lin, info = spiral.compose(S)
    rng = np.random.default_rng(1313)
    # multi-scale mottling of the smooth bulge/halo light (kept subtle)
    mot = 1 + 0.05 * fn((H, W), 2.4, 1301, fmin=1 / 400, fmax=1 / 60) + 0.04 * fn((H, W), 2.4, 1302, fmin=1 / 90, fmax=1 / 14) + 0.025 * fn((H, W), 2.0, 1303, fmin=1 / 30, fmax=1 / 4)
    lin = lin * np.clip(mot, 0.7, 1.3)[..., None]
    # resolved old-star grain sampled from the light itself (sparkle at the outskirts, subtle at the nucleus)
    L = luma(lin)
    dens = np.maximum(L, 0) ** 0.8 * smoothstep(0.0, 0.01, L)
    xs, ys = sample_cdf(dens, 70000, rng)
    g = star_layer(xs, ys, float(L.sum()) * 0.11, np.array([1.0, 0.86, 0.62], F32), "old", rng, alpha=1.25, dyn=40.0, tint=0.5)
    lin = lin * 0.89 + g
    lin += globulars(1313, 260, S["cx"], S["cy"], S["pa"], 0.85, 420, amp=0.11)
    lin += bg_galaxies(13, n=26)
    lin += sky_base(13)
    lin += field_stars(1313, n=24000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=3, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(1314, n=300, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return lin


SCENES = {"s003": s003, "s006": s006, "s013": s013, "s019": s019}

def run(sid, regrade=False):
    t0 = time.time()
    cp = os.path.join(WORK, sid + "_lin.npy")
    if regrade and os.path.exists(cp):
        lin = np.load(cp)
    else:
        lin = SCENES[sid]()
        np.save(cp, lin)
    finish_scene(lin, sid, **GRADE[sid])
    print(sid, "done %.1fs" % (time.time() - t0), flush=True)


if __name__ == "__main__":
    ids = [a for a in sys.argv[1:] if a.startswith("s")]
    for sid in ids:
        run(sid, "--regrade" in sys.argv)
