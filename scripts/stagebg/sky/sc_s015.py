# -*- coding: utf-8 -*-
"""s015 FJORD AURORA - built with photoscape.py.

    python sc_s015.py [out.png] [--fresh]

A fjord between steep dark walls (interlocking headlands receding to a snow massif), a green arc with a
magenta-violet crown climbing diagonally over it, a second low arc in the notch, and the still-water mirror.
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import photoscape as ps

F32 = np.float32
WORK = os.path.join(ps.OUT, 'work', 'photoscape')


def cached(name, fresh, fn):
    os.makedirs(WORK, exist_ok=True)
    p = os.path.join(WORK, name + '.npy')
    if not fresh and os.path.exists(p):
        return np.load(p)
    a = fn()
    np.save(p, a)
    return a


def aurora(cam, fresh):
    def build():
        ends = lambda t: ps.smoothstep(0.0, 0.10, t) * (1 - ps.smoothstep(0.92, 1.0, t))
        # main arc: climbs from the left horizon to high on the right, with one loop above the fjord mouth
        a = ps.curtain(cam, [(-1000, 980), (-560, 640), (-300, 455), (-140, 352), (-30, 300), (40, 262), (20, 226),
                             (90, 196), (210, 176), (420, 168), (760, 200)],
                       seed=151, bright=0.50, hs=(7, 20), tail=(0.10, 50.0), dip=13, wiggle=((60, 8.0), (15, 1.1)),
                       ray=(1.4, 12.0), ray_depth=0.6, pink=0.35, red=0.16, violet=0.17, hi_scale=75.0, env=ends)
        # low arc far up the fjord, seen in the notch between the walls
        b = ps.curtain(cam, [(-900, 800), (-380, 690), (0, 650), (380, 700), (900, 840)], seed=152, bright=0.36,
                       hs=(8, 17), tail=(0.06, 40.0), dip=13, wiggle=((70, 11.0), (16, 1.6)), ray=(1.5, 10.0),
                       ray_depth=0.45, pink=0.25, red=0.10, violet=0.08, env=ends)
        # high veil on the upper left: almost only the magenta crown, faint green foot
        c = ps.curtain(cam, [(-520, 262), (-300, 196), (-150, 160), (-20, 150), (120, 162)], seed=153, bright=0.12,
                       hs=(8, 18), tail=(0.12, 40.0), dip=13, wiggle=((45, 5.0), (12, 0.7)), ray=(1.2, 9.0),
                       ray_depth=0.6, pink=0.0, red=0.55, violet=0.60, hi_scale=85.0, env=ends)
        return np.stack([np.stack(a), np.stack(b), np.stack(c)])
    return cached('s015_aurora', fresh, build)


def _walls(X, d, rel, half0, grow, hl, hr, cx0, cx_amp, phase, width=1.1):
    """two valley walls: height rises steeply outside a channel whose centre meanders with distance.
    hl / hr = height (km) of the left / right wall."""
    cx = cx0 + cx_amp * np.sin(d / 2.3 + phase) + 0.5 * cx_amp * np.sin(d / 0.9 + 2.0 * phase)
    half = half0 + grow * d
    off = np.abs(X - cx) - half
    prof = ps.smoothstep(0.0, width, off) ** 0.75          # glacial U: steep lower wall, rounder shoulder
    return np.where(X < cx, hl, hr) * prof * (0.30 + 1.25 * rel ** 1.15)


def terrain(cam, fresh):
    n = 2048
    # near field: the two headlands that frame the picture (3.1 m per sample)
    kn, xn, dn = 6.4 / n, -3.2, 0.45
    # far field: next headlands, the far wall and the snow massif at the head of the fjord (13 m per sample)
    kf, xf, df = 27.0 / n, -13.5, 6.2

    def build_near():
        rel = ps.make_heightmap(n, seed=1501, lam0=430, octaves=10, warp=0.24, hexp=0.84)
        yy, xx = np.mgrid[0:n, 0:n].astype(F32)
        d, X = dn + yy * kn, xn + xx * kn
        h = _walls(X, d, rel, 0.32, 0.050, 2.15, 1.55, -0.04, 0.06, 0.7)
        h *= ps.smoothstep(0.55, 1.5, d)          # nothing tall right at the near plane (it would smear into stripes)
        # headlands: the left wall ends first, the right one runs on a little (interlocking spurs)
        h *= np.where(X < 0.1, 1 - ps.smoothstep(4.1, 5.3, d + 0.7 * rel), 1 - ps.smoothstep(5.0, 6.4, d + 0.7 * rel))
        return h.astype(F32)

    def build_far():
        rel = ps.make_heightmap(n, seed=1502, lam0=135, octaves=8, warp=0.22, hexp=0.90)
        yy, xx = np.mgrid[0:n, 0:n].astype(F32)
        d, X = df + yy * kf, xf + xx * kf
        w = _walls(X, d, rel, 0.75, 0.085, 1.25, 1.45, 0.0, 0.45, 2.1, width=1.3) * ps.smoothstep(6.6, 8.4, d)
        w *= 1 - 0.6 * ps.smoothstep(15.0, 20.0, d)
        peak = 2.9 * np.exp(-(((X - 0.7) / 3.6) ** 2 + ((d - 23.0) / 4.2) ** 2)) * (0.35 + 0.95 * rel)
        ridge = 1.3 * ps.smoothstep(18.0, 22.0, d) * (0.25 + 0.9 * rel) * (1 - ps.smoothstep(25.5, 28.5, d))
        return np.maximum(w, np.maximum(peak, ridge)).astype(F32)

    hn = cached('s015_hnear', fresh, build_near)
    hf = cached('s015_hfar', fresh, build_far)
    rn, sn = ps.shade_terrain(hn, kn, light=(-0.35, -0.45, 0.82), amb=1.0, key=0.55, snow_slope=(1.05, 2.7),
                              rock=0.075, snow=0.66, seed=15, snow_noise=(0.55, 0.40), ao=1.1)
    rf, sf = ps.shade_terrain(hf, kf, light=(-0.35, -0.45, 0.82), amb=1.0, key=0.45, snow_slope=(0.55, 1.30),
                              rock=0.050, snow=0.78, seed=16, snow_noise=(0.25, 0.16))
    mf, distf, (rfv,) = ps.terrain_view(cam, hf, kf, xf, df, 6.4, 28.5, nd=1500, attrs=(rf,))
    mn, distn, (rnv,) = ps.terrain_view(cam, hn, kn, xn, dn, 0.55, 6.6, nd=2200, attrs=(rn,))
    mask = mn | mf
    dist = np.where(mn, distn, distf)
    refl = np.where(mn, rnv, rfv)
    return mask, dist, refl


def render(sid='s015', out=None, fresh=False):
    cam = ps.Cam(horizon=0.655, vfov=80.0)
    yh = int(round(cam.yh))
    A = aurora(cam, fresh)
    BASE = 2.4
    lin = ps.sky_gradient(cam, zenith=(0.0036, 0.0040, 0.0125), horizon=(0.0090, 0.0100, 0.0170)) * BASE
    au = ps.colorize(A[0], soft=(2.0, 3.2), glow=(26, 0.30), crown_soft=(7, 14)) \
        + ps.colorize(A[1], soft=(2.2, 3.6), glow=(30, 0.40), crown_soft=(8, 18)) \
        + ps.colorize(A[2], soft=(2.6, 5.0), glow=(40, 0.50), crown_soft=(9, 20))
    au = au * 0.80
    # thin Milky Way: a soft band of unresolved light with extra faint stars, crossing behind the aurora
    yy, xx = np.mgrid[0:cam.h, 0:cam.w].astype(F32)
    t = (xx - 0.30 * cam.w) * 0.94 + (yy - 0.20 * cam.h) * 0.34
    band = np.exp(-(t / (0.085 * cam.w)) ** 2) * np.clip(0.75 + 0.45 * ps.fnoise2((cam.h, cam.w), 21, beta=2.6, lmin=14, lmax=500), 0.25, 1.6)
    lin += band[..., None] * np.array([0.0052, 0.0050, 0.0062], F32) * BASE
    st = ps.stars(15, n=8000, ymax=yh, slope=1.35, fmin=0.004, fmax=2.2,
                  bright=[(0.70, 0.045, 2.2), (0.12, 0.22, 1.5), (0.46, 0.12, 1.0)]) * BASE
    mw_rng = np.random.default_rng(22)
    nmw = 5200
    u = mw_rng.normal(0, 0.075 * cam.w, nmw)
    v = mw_rng.uniform(-0.2 * cam.h, 1.1 * cam.h, nmw)
    mx = 0.30 * cam.w + u * 0.94 - (v - 0.20 * cam.h) * 0.34 * 0.36
    mwimg = np.zeros((cam.h, cam.w), np.float64).ravel()
    ok = (mx >= 0) & (mx < cam.w - 1) & (v >= 0) & (v < yh - 1)
    np.add.at(mwimg, (v[ok].astype(int) * cam.w + mx[ok].astype(int)), mw_rng.uniform(0.003, 0.02, ok.sum()))
    st = st + ps.blur(mwimg.reshape(cam.h, cam.w).astype(F32), 0.8)[..., None] * (2 * np.pi * 0.64) * BASE * np.array([1.0, 0.96, 0.92], F32)
    lin = lin + au + st * (1.0 / (1.0 + 2.0 * ps.luma(au)[..., None]))
    e = cam.elev_rows()
    lin += (np.exp(-np.clip(e, 0, None) / 0.16)[:, None, None] * np.array([0.008, 0.010, 0.010], F32)) * BASE

    mask, dist, refl = terrain(cam, fresh)
    light = np.array([0.090, 0.098, 0.112], F32) * BASE          # magenta + green aurora mix: almost neutral, cool
    ter = refl[..., None] * light
    haze = (1.0 - np.exp(-np.clip(dist - 1.0, 0, None) / 26.0))[..., None]
    hz_col = np.array([0.010, 0.012, 0.016], F32) * BASE
    ter = ter * (1 - haze) + hz_col * haze
    lin = np.where(mask[..., None], ter, lin)

    rows = np.arange(cam.h)[:, None]
    mist = np.exp(-((rows - (yh - 4)) / 8.0) ** 2) * (0.6 + 0.4 * ps.fnoise2((1, cam.w), 8, beta=2.0, lmin=20, lmax=600)[0][None, :])
    lin = lin + mist[..., None] * np.array([0.010, 0.011, 0.014], F32) * BASE

    lin = ps.water_reflect(lin, yh, fade=(0.50, 0.03), seed=151, streaks=0.24)
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.50, sat=1.04, vignette=0.24, grain=0.010, band=(0.45, 0.65, 0.24))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render('s015', args[0] if args else None, '--fresh' in sys.argv)
