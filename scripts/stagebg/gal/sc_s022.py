# -*- coding: utf-8 -*-
"""s022 CARTWHEEL GALAXY - ring galaxy. Everything is built in galaxy-plane polar coordinates (theta, r):
clumpy log-normal densities -> sampled star particles -> projected. Layers are cached so grading can be redone fast."""
import numpy as np
from lib_galA import *

CX, CY, PA, INC = 625, 940, 0.30, 31.0
RO = 340.0
RI = 112.0
NT, R0, R1 = 6144, 40.0, 520.0
NR = int(R1 - R0)
THG = np.linspace(0, 2 * np.pi, NT, endpoint=False).astype(F32)[:, None]
RG = (R0 + np.arange(NR, dtype=F32))[None, :]

LAYERS = ['ring', 'ringknot', 'hii', 'disc', 'iring', 'core', 'spokes', 'comp', 'field']
GAINS = dict(ring=1.0, ringknot=1.0, hii=1.0, disc=1.0, iring=1.0, core=1.0, spokes=1.0, comp=1.0, field=1.0)


class _Acc:
    def __init__(self):
        self.d = {k: np.zeros((H, W, 3), F32) for k in LAYERS}


SPX = 2.9   # theta samples per px at the outer ring


def pnoise(seed, bands, aniso=(2.0 * 2.9, 1.0)):
    """multi-band polar noise (NT,NR), stretched along theta; bands = [(wavelength_max_px, wavelength_min_px, amp)]."""
    out = np.zeros((NT, NR), F32)
    for i, (a, b, amp) in enumerate(bands):
        out += amp * fn((NT, NR), 2.3, seed + i, fmin=1.0 / a, fmax=1.0 / b, aniso=aniso).astype(F32)
    return out


def smooth1d(seed, n, scales, amps):
    rng = np.random.default_rng(seed)
    out = np.zeros(n)
    for s, a in zip(scales, amps):
        k = max(int(round(n / s)), 3)
        c = rng.standard_normal(k)
        xs = np.linspace(0, k, n, endpoint=False)
        i = xs.astype(int)
        f = xs - i
        p0, p1, p2, p3 = c[(i - 1) % k], c[i % k], c[(i + 1) % k], c[(i + 2) % k]
        out += a * (p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))))
    return out.astype(F32)


def to_xy(ti, ri, rng):
    th = (ti + rng.random(len(ti))) / NT * 2 * np.pi
    r = R0 + ri + rng.random(len(ri))
    return project(r * np.cos(th), r * np.sin(th), CX, CY, PA, INC)


def sample_polar(dens, n, rng):
    f = dens.ravel().astype(np.float64)
    c = np.cumsum(f)
    c /= c[-1]
    idx = np.minimum(np.searchsorted(c, rng.random(n)), f.size - 1)
    return idx // NR, idx % NR


def polar_to_sky(arr):
    X, Y = grids()
    u, v = sky_to_plane(X, Y, CX, CY, PA, INC)
    r = np.sqrt(u * u + v * v)
    th = np.mod(np.arctan2(v, u), 2 * np.pi)
    ii = th / (2 * np.pi) * NT
    jj = r - R0
    out = ndi.map_coordinates(arr, [ii, jj], order=1, mode="nearest")
    return out * ((jj > 0) & (jj < NR - 1))


def render(sid="s022"):
    rng = np.random.default_rng(2201)
    A = _Acc()
    th1 = THG[:, 0]
    # ------------------------------------------------------------------ outer ring density
    th0 = 2.55
    bright = (0.28 + 0.72 * (0.5 + 0.5 * np.cos(th1 - th0)) ** 1.2) * np.exp(0.55 * smooth1d(5, NT, [NT / 6, NT / 16], [1.0, 0.6]))
    wander = 13 * smooth1d(6, NT, [NT / 4, NT / 11, NT / 30], [1.0, 0.6, 0.3])
    win = (15 + 6 * np.cos(th1 - th0)) * np.exp(0.25 * smooth1d(7, NT, [NT / 12], [1.0]))
    wout = 5.5 + 2.5 * np.cos(th1 - th0)
    d = RG - (RO + wander[:, None])
    prof = np.where(d < 0, np.exp(-0.5 * (d / win[:, None]) ** 2), np.exp(-0.5 * (d / wout[:, None]) ** 2))
    prof = prof + 0.16 * np.exp(-0.5 * (d / 70.0) ** 2) * (d < 0)
    nz = pnoise(100, [(500, 90, 0.55), (110, 24, 0.75), (28, 5, 0.6), (9, 2.2, 0.28)])
    dens_ring = prof * bright[:, None] * np.exp(nz * 1.1)
    dens_ring = dens_ring ** 1.15
    lin = A.d['ring']
    ti, ri = sample_polar(dens_ring, 420000, rng)
    x, y = to_xy(ti, ri, rng)
    lin += pts_layer(x, y, 50000.0, np.array([0.55, 0.70, 1.0], F32), "young", rng, alpha=1.45, dyn=70, tint=0.5, smooth_frac=0.78, smooth_sig=(1.2, 2.8, 7.0))
    lin = A.d['ringknot']
    hot = dens_ring ** 2.0
    ti, ri = sample_polar(hot, 60000, rng)
    x, y = to_xy(ti, ri, rng)
    lin += pts_layer(x, y, 14000.0, np.array([0.70, 0.80, 1.0], F32), "young", rng, alpha=1.15, dyn=100, tint=0.4, smooth_frac=0.5, smooth_sig=(1.2, 2.6))
    lin = A.d['hii']
    ti, ri = sample_polar(dens_ring ** 3.0 * (RG < RO + 18), 260, rng)
    x, y = to_xy(ti, ri, rng)
    n = len(x)
    blobs(lin, x, y, rng.uniform(1.3, 4.2, n), rng.uniform(0.5, 2.6, n) * 34.0,
          [np.array([1.0, 0.32, 0.48], F32) * rng.uniform(0.55, 1.0) for _ in range(n)])
    blobs(lin, x + rng.normal(0, 1.3, n), y + rng.normal(0, 1.3, n), np.full(n, 1.0), rng.uniform(0.6, 3.0, n) * 10.0,
          [np.array([0.85, 0.92, 1.0], F32)] * n)

    # ------------------------------------------------------------------ inter-ring disc
    lin = A.d['disc']
    zone = smoothstep(RI * 1.3, RI * 1.9, RG) * (1 - smoothstep(RO * 0.9, RO * 1.04, RG))
    nzd = pnoise(200, [(400, 60, 0.7), (60, 12, 0.7), (14, 3, 0.5)], aniso=(1.3 * 2.9, 1.0))
    dd = (0.35 * zone) * np.exp(nzd * 0.8) * (0.5 + 0.5 * smoothstep(RI, RO, RG))
    ti, ri = sample_polar(dd, 300000, rng)
    x, y = to_xy(ti, ri, rng)
    lin += pts_layer(x, y, 12000.0, np.array([1.0, 0.66, 0.48], F32), "old", rng, alpha=1.5, dyn=20, tint=0.35, smooth_frac=0.55, smooth_sig=(2.5, 8.0, 22.0))
    ti, ri = sample_polar(dd * smoothstep(RI * 1.2, RO * 0.95, RG), 120000, rng)
    x, y = to_xy(ti, ri, rng)
    lin += pts_layer(x, y, 6500.0, np.array([0.62, 0.66, 1.0], F32), "young", rng, alpha=1.4, dyn=30, tint=0.5, smooth_frac=0.5, smooth_sig=(2.0, 6.0, 16.0))

    # ------------------------------------------------------------------ spokes
    lin = A.d['spokes']
    dsp = np.zeros((NT, NR), F32)
    NS = 9
    rng2 = np.random.default_rng(55)
    s_ = np.clip((RG - RI) / (RO - RI), 0, 1)
    for k in range(NS):
        t0 = 2 * np.pi * k / NS + rng2.uniform(-0.15, 0.15)
        tw = rng2.uniform(0.45, 0.95)
        tc = t0 + tw * s_ ** 1.15
        dth = (th1[:, None] - tc + np.pi) % (2 * np.pi) - np.pi
        w = (3.0 + 4.5 * s_) * rng2.uniform(0.8, 1.3) / RG
        amp = rng2.uniform(0.5, 1.0) * (0.25 + 0.75 * s_ ** 0.8) * ((RG > RI * 1.03) & (RG < RO))
        dsp += amp * (np.exp(-0.5 * (dth / w) ** 2) + 0.3 * np.exp(-0.5 * (dth / (3 * w)) ** 2))
    nzs = pnoise(300, [(120, 30, 0.8), (30, 6, 0.9), (10, 2.4, 0.5)], aniso=(2.9 / 2.5, 1.0))
    dsp = dsp * np.exp(nzs * 1.2)
    ti, ri = sample_polar(dsp, 220000, rng)
    x, y = to_xy(ti, ri, rng)
    lin += pts_layer(x, y, 11000.0, np.array([0.72, 0.78, 1.0], F32), "young", rng, alpha=1.4, dyn=40, tint=0.5, smooth_frac=0.62, smooth_sig=(1.6, 4.5, 10.0))
    ti, ri = sample_polar(dsp ** 2.2, 70, rng)
    x, y = to_xy(ti, ri, rng)
    blobs(lin, x, y, rng.uniform(1.4, 2.8, len(x)), rng.uniform(0.6, 2.0, len(x)) * 18.0, [np.array([0.9, 0.7, 0.85], F32)] * len(x))

    # ------------------------------------------------------------------ inner ring + core
    lin = A.d['iring']
    wi = 10 + 4 * smooth1d(12, NT, [NT / 5], [1.0])
    ri0 = RI * (1 + 0.04 * smooth1d(13, NT, [NT / 5, NT / 12], [1.0, 0.5]))
    di = np.exp(-0.5 * ((RG - ri0[:, None]) / wi[:, None]) ** 2)
    nzi = pnoise(400, [(200, 40, 0.5), (40, 8, 0.7), (12, 3, 0.5)])
    di = di * np.exp(nzi * 1.0) * (0.65 + 0.35 * np.cos(th1 - 0.5))[:, None]
    ti, ri = sample_polar(di, 300000, rng)
    x, y = to_xy(ti, ri, rng)
    lin += pts_layer(x, y, 9000.0, np.array([1.0, 0.74, 0.44], F32), "old", rng, alpha=1.5, dyn=30, tint=0.4, smooth_frac=0.78, smooth_sig=(1.8, 5.0, 12.0))
    ti, ri = sample_polar(di ** 2.5 * (0.5 + 0.5 * np.cos(th1 - 1.1))[:, None], 40000, rng)
    x, y = to_xy(ti, ri, rng)
    lin += pts_layer(x, y, 1100.0, np.array([0.7, 0.8, 1.0], F32), "young", rng, alpha=1.2, dyn=40, tint=0.5, smooth_frac=0.4, smooth_sig=(1.3, 3.0))
    lin = A.d['core']
    X, Y = grids()
    u, v = sky_to_plane(X, Y, CX, CY, PA, INC)
    rr = np.sqrt(u * u + v * v)
    core = np.exp(-(rr / (RI * 0.55)) ** 1.3) * 0.30 + np.exp(-(rr / (RI * 1.25)) ** 2) * 0.09
    core = core * lognoise(31, 0.30, 1 / 120, 1 / 5)
    xs, ys = sample_cdf(core, 90000, rng)
    lin += star_layer(xs, ys, float(core.sum()) * 0.35, np.array([1.0, 0.80, 0.52], F32), "old", rng, alpha=1.6, dyn=15, tint=0.35)
    lin += (core * 0.65)[..., None] * np.array([1.0, 0.76, 0.48], F32)
    ncx, ncy = CX + 14, CY - 9
    lin += (1.9 * np.exp(-((X - ncx) ** 2 + (Y - ncy) ** 2) / (2 * 3.4 ** 2)) + 0.35 * np.exp(-((X - ncx) ** 2 + (Y - ncy) ** 2) / (2 * 12 ** 2)))[..., None] * np.array([1.0, 0.82, 0.55], F32)

    # ------------------------------------------------------------------ dust (polar -> sky)
    zone2 = smoothstep(RI * 1.3, RI * 1.7, RG) * (1 - smoothstep(RO * 0.86, RO * 1.0, RG))
    t1 = pnoise(500, [(200, 30, 1.0), (40, 6, 0.9)], aniso=(1.6 * 2.9, 1.0))
    t2 = pnoise(510, [(120, 10, 1.0)], aniso=(2.9, 1.0))
    tau_p = 1.0 * zone2 * (thread(t1, 0.45) * 0.7 + 0.5 * smoothstep(-0.3, 1.0, t2))
    tau_p += 1.3 * np.exp(-0.5 * ((RG - (RO - 40)) / 18.0) ** 2) * thread(pnoise(520, [(90, 8, 1.0)], aniso=(2.5 * 2.9, 1.0)), 0.4)
    tau = polar_to_sky(tau_p.astype(F32))
    tau = blur(tau.astype(F32), 1.4)
    att = np.exp(-tau[..., None] * np.array([0.60, 0.95, 1.4], F32))
    for k_ in ('ring', 'ringknot', 'hii', 'disc', 'iring', 'core', 'spokes'):
        A.d[k_] *= att

    # ------------------------------------------------------------------ companions
    lin = A.d['comp']
    bg_spiral_gal(lin, 205, 1215, 22, 1.05, 0.5, 1.2, (0.8, 0.82, 0.9), (0.55, 0.72, 1.0), rng, arms=2, pitch=0.5)
    gal_stamp(lin, 207, 1213, 3.2, 0.9, 0.5, 2.0, 2.0, (1.0, 0.84, 0.6), soft=1.5)
    xs = 205 + rng.normal(0, 30, 6000); ys = 1215 + rng.normal(0, 17, 6000)
    lin += star_layer(xs, ys, 3.0, np.array([0.7, 0.8, 1.0], F32), "young", rng, alpha=1.4, dyn=15, tint=0.5)
    gal_stamp(lin, 1045, 585, 14, 0.52, -0.55, 2.3, 0.40, (1.0, 0.80, 0.56), soft=1.5,
              sub=lambda Xg, Yg: 1 - 0.35 * np.exp(-(((Xg - 1045) * 0.5 + (Yg - 585)) / 4.0) ** 2))
    gal_stamp(lin, 1045, 585, 3.0, 0.8, 0.0, 1.5, 1.5, (1.0, 0.84, 0.6), soft=1.5)
    xs = 1045 + rng.normal(0, 17, 5000); ys = 585 + rng.normal(0, 11, 5000)
    lin += star_layer(xs, ys, 1.4, np.array([1.0, 0.82, 0.6], F32), "old", rng, alpha=1.5, dyn=15, tint=0.4)
    bg_spiral_gal(lin, 1010, 1330, 9, 0.8, 1.2, 0.8, (0.8, 0.85, 1.0), (0.6, 0.75, 1.0), rng, arms=2, pitch=0.5)

    # ------------------------------------------------------------------ field
    lin = A.d['field']
    lin += bg_galaxies(22, n=34)
    lin += sky_base(22)
    lin += field_stars(2202, n=19000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(2203, n=240, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    np.savez(os.path.join(WORK, sid + "_layers.npz"), **A.d)
    return regrade(sid)


DEF_GAINS = dict(disc=0.22, ring=0.9, ringknot=0.8, spokes=1.2, hii=0.8, iring=1.6, core=0.42)


def regrade(sid="s022", gains=None, **kw):
    z = np.load(os.path.join(WORK, sid + "_layers.npz"))
    g = dict(GAINS)
    g.update(DEF_GAINS)
    if gains:
        g.update(gains)
    lin = sum(z[k] * g[k] for k in z.files)
    fl = kw.pop('floor', 0.004)
    lin = lin + np.array([0.8, 0.95, 1.3], F32) * fl
    a = dict(exposure=1.6, bloom_amt=0.10, bloom_thr=0.9, sat=1.08, seed=22)
    a.update(kw)
    return report(lin, sid, **a)


if __name__ == "__main__":
    render()
