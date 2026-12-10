# -*- coding: utf-8 -*-
"""s025 FOREST AURORA - violet-blue and green rays fanning overhead above a boreal spruce forest and a snow clearing.

    python sc_s025.py [out.png] [--fresh]
"""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import photoscape as ps
import lib_skyA as L

F32 = np.float32
SID = 's025'
BASE = 2.4
COL = dict(g=(0.16, 1.00, 0.36), r=(1.0, 0.12, 0.2), p=(0.95, 0.30, 0.70), v=(0.40, 0.22, 1.0))


def aurora(cam, fresh):
    def build():
        ends = lambda t: ps.smoothstep(0.0, 0.08, t) * (1 - ps.smoothstep(0.90, 1.0, t))
        # main curtain: passes close on the left, swings overhead and recedes to the right -> rays fan out of the zenith
        a = L.curtain2(cam, [(-760, 560), (-380, 330), (-150, 225), (20, 178), (170, 176), (330, 215), (560, 330),
                             (900, 560)],
                       seed=251, bright=0.46, hs=(6, 17), tail=(0.14, 60.0), dip=-24, wiggle=((60, 9.0), (16, 1.6), (4, 0.3)),
                       ray_depth=0.92, pink=0.10, red=0.02, violet=0.42, hi_scale=95.0, env=ends)
        # a second, farther sheet low behind the trees on the right, paler
        b = L.curtain2(cam, [(-200, 900), (150, 760), (500, 700), (900, 760)], seed=252, bright=0.30, hs=(7, 16),
                       tail=(0.06, 40.0), dip=-24, wiggle=((70, 10.0), (16, 2.0)), ray_depth=0.7,
                       pink=0.06, red=0.0, violet=0.10, env=ends)
        # diffuse blue-violet veil high on the left (pulsating patch)
        c = L.curtain2(cam, [(-430, 250), (-250, 190), (-90, 140), (60, 120)], seed=253, bright=0.13, hs=(8, 18),
                       tail=(0.16, 50.0), dip=-24, wiggle=((40, 5.0), (11, 0.8)), ray_depth=0.75,
                       pink=0.0, red=0.0, violet=0.55, hi_scale=90.0, env=ends)
        # broad low-contrast glow on the same footprint: fills the gaps between ray bundles (no dark holes)
        d = L.curtain2(cam, [(-760, 560), (-380, 330), (-150, 225), (20, 178), (170, 176), (330, 215), (560, 330),
                             (900, 560)],
                       seed=254, bright=0.075, hs=(14, 30), tail=(0.35, 90.0), dip=-24, wiggle=((70, 12.0), (20, 2.5)),
                       ray_depth=0.25, pink=0.0, red=0.0, violet=0.7, hi_scale=100.0, env=ends)
        return np.stack([np.stack(a), np.stack(b), np.stack(c), np.stack(d)])
    return L.cached('s025_aurora', fresh, build)


def snow_ground(cam, camh, light, fresh):
    """snow plain in perspective, shaded from world-space noise (swells, drifts, sastrugi) -> (reflectance, depth, ok)"""
    X, Y, ok = L.ground_rays(cam, camh)
    fp = np.maximum(Y * Y / (camh * cam.F), Y * cam.cp / cam.F).astype(F32)
    T = [L.tile(2501, beta=2.6, lmin=3), L.tile(2502, beta=2.0, lmin=3), L.tile(2503, beta=1.8, lmin=2, aniso=(1.0, 5.0)),
         L.tile(2504, beta=1.6, lmin=2)]
    lams = [(260.0, 0.34), (45.0, 0.12), (9.0, 0.060), (2.2, 0.014)]

    def hfun(Xo, Yo):
        h = 0
        for t, (lam, amp) in zip(T, lams):
            h = h + amp * L.sample(t, Xo, Yo, lam, fp)
        return h
    e = 0.35
    h0 = hfun(X, Y)
    hx = (hfun(X + e, Y) - h0) / e
    hy = (hfun(X, Y + e) - h0) / e
    nrm = 1.0 / np.sqrt(1 + hx * hx + hy * hy)
    Ld = np.array([0.15, 0.55, 0.82]); Ld /= np.linalg.norm(Ld)
    lam_ = np.clip((-hx * Ld[0] - hy * Ld[1] + Ld[2]) * nrm, 0, 1.2)
    shade = 0.62 + 0.38 * lam_ / 0.84
    # grazing sparkle: fine crystalline grain, only where the footprint is small
    grain = 1.0 + 0.10 * L.sample(L.tile(2505, beta=0.6, lmin=2), X, Y, 1.6, fp, ) * 1.0
    return (0.86 * shade * grain).astype(F32), Y, ok


def smoothstep_(a, b, x):
    return ps.smoothstep(a, b, x)


def fox_trail(cam, camh, h, w):
    out = np.zeros((h, w), F32)
    ts = np.arange(0.0, 120.0, 0.45)
    side = np.where(np.arange(ts.size) % 2 == 0, 1.0, -1.0) * 0.07
    Yw = 4.8 + ts
    Xw = 1.1 * np.sin(Yw / 7.0) + 0.5 * np.sin(Yw / 2.9 + 1.0) - 0.8 + side
    px, py = L.project_ground(cam, camh, Xw, Yw, 0.0)
    zc = Yw * cam.cp - camh * cam.sp
    sx = cam.F * 0.055 / np.maximum(zc, 0.1)
    sy = np.maximum(sx * 0.9 * (camh / np.maximum(Yw, 0.1)), 0.5)
    for x0, y0, a, b in zip(px, py, sx, sy):
        if not (-20 < x0 < w + 20 and 0 <= y0 < h):
            continue
        xi0, xi1 = int(max(0, x0 - 4 * a)), int(min(w, x0 + 4 * a + 2))
        yi0, yi1 = int(max(0, y0 - 4 * b)), int(min(h, y0 + 4 * b + 2))
        if xi1 <= xi0 or yi1 <= yi0:
            continue
        gx = np.arange(xi0, xi1)[None, :]
        gy = np.arange(yi0, yi1)[:, None]
        g = np.exp(-(((gx - x0) / a) ** 2 + ((gy - y0) / b) ** 2))
        out[yi0:yi1, xi0:xi1] = np.maximum(out[yi0:yi1, xi0:xi1], g)
    return out


def render(sid=SID, out=None, fresh=False, stage=99):
    cam = ps.Cam(horizon=0.66, vfov=100.0)
    yh = int(round(cam.yh))
    A = aurora(cam, fresh)
    lin = ps.sky_gradient(cam, zenith=(0.0030, 0.0042, 0.0135), horizon=(0.0070, 0.0095, 0.0150)) * BASE
    au = (L.colorize2(A[0], COL, soft=(2.0, 3.0), glow=(26, 0.30), crown_soft=(7, 14)) +
          L.colorize2(A[1], COL, soft=(2.2, 3.6), glow=(30, 0.35), crown_soft=(8, 18)) +
          L.colorize2(A[2], COL, soft=(2.6, 4.5), glow=(40, 0.45), crown_soft=(9, 20)) +
          L.colorize2(A[3], COL, soft=(3.0, 6.0), glow=(40, 0.30), crown_soft=(12, 24))) * 0.80
    st = ps.stars(25, n=11000, ymax=yh, slope=1.30, fmin=0.004, fmax=2.2,
                  bright=[(0.78, 0.07, 2.0), (0.14, 0.16, 1.4), (0.52, 0.30, 0.9), (0.90, 0.36, 0.8)]) * BASE
    lin = lin + au + st * (1.0 / (1.0 + 2.0 * ps.luma(au)[..., None]))
    lin = lin + 0.42 * ps.blur(au, 70) * ps.smoothstep(0.30 * cam.h, 0.62 * cam.h, np.arange(cam.h))[:, None, None]
    e = cam.elev_rows()
    lin += (np.exp(-np.clip(e, 0, None) / 0.18)[:, None, None] * np.array([0.006, 0.009, 0.012], F32)) * BASE
    if stage == 1:
        ps.finish(lin, os.path.join(L.WORK, 'prev_s025_sky.png'), exposure=1.0, white_mix=0.5, sat=1.04, vignette=0.2,
                  grain=0.008)
        return
    h, w = cam.h, cam.w
    camh = 1.4
    skymean = au[: int(0.45 * h)].reshape(-1, 3).mean(0) + np.array([0.004, 0.006, 0.014], F32) * BASE
    hz = lin[yh - 30:yh - 4].mean((0, 1))                          # sky colour just above the horizon
    # ---- trees (world metres): far haze band, mid stand, near stand with a clearing, foreground saplings
    nz = ps.fnoise1(2048, 5, beta=1.4, lmin=18, lmax=500)

    def clump(thr, off=0):
        return lambda X, d: nz[int(((X / d + 3.0) / 6.0 * 2047 + off) % 2048)] < thr
    def stand(name, seed, dr, n, hm, wd, clear=None):
        return L.cached(name, fresh, lambda: L.tree_stand(cam, camh, seed, dr, (-0.62, 0.62), hm, count=n, width=wd,
                                                          rel=True, clear=clear))
    far = stand('s025_far', 251, (360, 800), 5200, (12, 22), (0.10, 0.16))
    mid3 = stand('s025_mid3', 255, (120, 230), 1500, (7, 17), (0.14, 0.21),
                 lambda X, d: abs(X / d - 0.10) < 0.07 + 6.0 / d or clump(-0.6, 300)(X, d))
    mid2 = stand('s025_mid2', 252, (62, 125), 1300, (6, 17), (0.14, 0.21),
                 lambda X, d: abs(X / d - 0.10) < 0.07 + 6.0 / d or clump(-0.6, 700)(X, d))
    mid1 = stand('s025_mid1', 256, (34, 64), 500, (6, 16), (0.15, 0.22),
                 lambda X, d: abs(X / d - 0.05) < 0.10 + 5.0 / d or clump(-0.5, 900)(X, d))
    near = stand('s025_near', 253, (14, 34), 440, (7, 16), (0.16, 0.23),
                 lambda X, d: abs(X / d + 0.12) < 0.16 + 3.0 / d or clump(-0.35)(X, d))
    fg = stand('s025_fg', 254, (5.5, 11), 90, (2.0, 5.0), (0.18, 0.26), lambda X, d: abs(X / d) < 0.28)
    layers = [ndi.gaussian_filter(m, 0.55) for m in (far, mid3, mid2, mid1, near, fg)]
    mid = np.maximum(layers[2], layers[3]); near = layers[4]
    # ---- snow clearing
    refl, Yg, ok = snow_ground(cam, camh, None, fresh)
    light = skymean * 0.50
    rows_ = np.arange(h)[:, None]
    haze = (1.0 - np.exp(-np.clip(Yg - 20.0, 0, None) / 500.0))[..., None]
    gradv = (1.0 - 0.60 * smoothstep_(yh, h, rows_))[..., None]
    snow = refl[..., None] * light * gradv
    # paw trail of a fox crossing the clearing
    prints = fox_trail(cam, camh, h, w)
    snow = snow * (1 - 0.55 * prints[..., None])
    # sparkle: ice crystals catching the sky, rarer and finer toward the viewer
    rng = np.random.default_rng(99)
    sp = (rng.random((h, w)) < 0.00025 * (1.0 - smoothstep_(yh, h, rows_) * 0.6)).astype(F32)
    sp = ndi.gaussian_filter(sp * rng.uniform(0.3, 1.5, (h, w)).astype(F32), 0.7) * 6.0
    snow = snow + sp[..., None] * skymean[None, None, :] * 0.9
    snow = snow * (1 - haze) + (hz * 0.9)[None, None, :] * haze
    lin = np.where(ok[..., None] & (rows_[..., None] >= yh - 1), snow, lin)
    ink = np.array([0.0030, 0.0042, 0.0070], F32) * BASE
    # long soft shadows of each tree wall falling toward the viewer, and ambient occlusion at the foot
    shadow = np.zeros((h, w), F32)
    for m, ln in zip(layers[1:5], (14, 24, 40, 70)):
        foot = np.clip(m - np.roll(m, -7, 0), 0, 1)
        k = np.exp(-np.arange(0, 4 * ln) / float(ln)).astype(F32)
        sm = ndi.convolve1d(foot, k[::-1], axis=0, origin=-(len(k) // 2), mode='constant')
        shadow = np.maximum(shadow, ndi.gaussian_filter(np.clip(sm, 0, 1), (10, 28)))
    under = np.clip(ndi.gaussian_filter(np.maximum(mid, near), 22.0) * 2.2, 0, 1)
    dark = np.clip(0.30 * shadow + 0.35 * under, 0, 0.7)
    lin = np.where(ok[..., None], lin * (1 - dark[..., None]), lin)
    for m, hzf, topk in zip(layers, (0.78, 0.56, 0.36, 0.20, 0.07, 0.0), (0.0, 0.05, 0.08, 0.10, 0.12, 0.10)):
        col = ink[None, None, :] * (1 - hzf) + hz[None, None, :] * hzf * 0.85
        tl = L.top_light(m, 3, 0.9) * (0.4 + 0.6 * ps.fnoise2((h, w), 77, beta=1.5, lmin=2, lmax=30).clip(-1, 2) * 0.5 + 0.3)
        rim = np.clip(m - ndi.gaussian_filter(m, 2.5), 0, 1)            # faint sky-lit rim on the edges
        col = col + (tl * 4.0 * topk + rim * 0.30 * (1 - hzf))[..., None] * skymean[None, None, :] * 0.50
        lin = lin * (1 - m[..., None]) + col * m[..., None]
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.50, sat=1.04, vignette=0.24, grain=0.010, band=(0.45, 0.65, 0.24))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv, stage=1 if '--sky' in sys.argv else 99)
