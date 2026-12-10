# -*- coding: utf-8 -*-
"""s005 GREEN AURORA LAKE - built with photoscape.py (2.5D photographic night landscape).

    python sc_s005.py [out.png] [--fresh]

Layers: sky gradient + stars -> three auroral curtains (bright folded arc sweeping from the far-left horizon up
over the viewer, a faint distant arc, a diffuse high veil) -> snow mountains across a lake -> mirror reflection.
"""
import math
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
        ends = lambda t: ps.smoothstep(0.0, 0.10, t) * (1 - ps.smoothstep(0.93, 1.0, t))
        # main arc: comes in from the far left, swings toward the viewer right of centre, curls back on itself
        # (hairpin fold = the bright "curl") and recedes to the far right. Lower border between 12 and 26 deg up.
        a = ps.curtain(cam, [(-900, 900), (-520, 600), (-260, 425), (-90, 322), (10, 255), (78, 208), (150, 214),
                             (176, 268), (128, 330), (165, 420), (330, 520), (640, 640), (1000, 800)],
                       seed=51, bright=0.60, hs=(7, 22), tail=(0.10, 55.0), dip=13, wiggle=((55, 8.0), (14, 1.0)),
                       ray=(1.5, 14.0), ray_depth=0.55, pink=0.14, red=0.035, violet=0.03, env=ends)
        # distant second arc, low over the mountains
        b = ps.curtain(cam, [(-900, 760), (-420, 700), (-60, 640), (300, 690), (800, 820)], seed=52, bright=0.34,
                       hs=(8, 16), tail=(0.05, 40.0), dip=13, wiggle=((70, 12.0), (16, 2.0)), ray=(1.5, 10.0),
                       ray_depth=0.4, pink=0.1, red=0.05, env=ends)
        # near band high in the frame, seen face-on (footprint runs left-right): smooth, with violet-red ray tops
        c = ps.curtain(cam, [(-420, 205), (-210, 168), (-40, 150), (120, 158), (260, 182), (460, 230)], seed=53,
                       bright=0.24, hs=(7, 17), tail=(0.11, 30.0), dip=13, wiggle=((45, 5.0), (12, 0.7)),
                       ray=(1.2, 9.0), ray_depth=0.6, pink=0.0, red=0.06, violet=0.16, hi_scale=70.0, env=ends)
        return np.stack([np.stack(a), np.stack(b), np.stack(c)])
    return cached('s005_aurora', fresh, build)


def mountains(cam, fresh):
    n = 2048
    kpp = 22.5 / n
    x0, d0 = -11.25, 6.0

    def build():
        rel = ps.make_heightmap(n, seed=505, lam0=600, octaves=10, warp=0.20, hexp=0.90)
        yy, xx = np.mgrid[0:n, 0:n].astype(F32)
        d = d0 + yy * kpp
        X = x0 + xx * kpp
        big = ps.octave((n, n), 700, 77) * 0.5 + 0.5
        env = ps.smoothstep(7.2, 11.5, d + 1.2 * (big - 0.5)) * (1.0 - 0.35 * ps.smoothstep(17, 27, d))
        # a tall massif left of centre, a saddle right of centre, a second range on the right
        ex = 0.52 + 0.62 * np.exp(-((X + 3.6) / 3.4) ** 2) + 0.66 * np.exp(-((X - 5.6) / 2.8) ** 2) - 0.16 * np.exp(-((X - 1.2) / 1.5) ** 2)
        h = 2.45 * env * ex * rel ** 1.35
        return h.astype(F32)
    hkm = cached('s005_hmap', fresh, build)
    refl, snow = ps.shade_terrain(hkm, kpp, light=(-0.50, -0.30, 0.81), amb=1.0, key=0.50, snow_slope=(0.55, 1.15))
    mask, dist, (r, s) = ps.terrain_view(cam, hkm, kpp, x0, d0, 7.0, 27.5, nd=1800, attrs=(refl, snow))
    return mask, dist, r, s


def render(sid='s005', out=None, fresh=False):
    cam = ps.Cam(horizon=0.62, vfov=80.0)
    yh = int(round(cam.yh))
    A = aurora(cam, fresh)
    BASE = 2.4                                       # camera exposure for everything that is not the aurora
    lin = ps.sky_gradient(cam) * BASE
    au = ps.colorize(A[0], soft=(2.0, 3.4), glow=(26, 0.30)) + ps.colorize(A[1], soft=(2.2, 3.6), glow=(30, 0.4))         + ps.colorize(A[2], soft=(2.6, 5.0), glow=(40, 0.5))
    au = au * 0.74
    st = ps.stars(5, n=7000, ymax=yh, slope=1.35, fmin=0.004, fmax=2.2,
                  bright=[(0.21, 0.065, 2.6), (0.83, 0.30, 1.6), (0.62, 0.035, 1.2)]) * BASE
    lin = lin + au + st * (1.0 / (1.0 + 2.0 * ps.luma(au)[..., None]))
    # sky glow the aurora adds near the horizon
    e = cam.elev_rows()
    lin += (np.exp(-np.clip(e, 0, None) / 0.16)[:, None, None] * np.array([0.004, 0.012, 0.008], F32)) * BASE

    mask, dist, refl, snow = mountains(cam, fresh)
    light = np.array([0.050, 0.118, 0.092], F32) * BASE          # aurora + night-sky fill on the snow
    ter = refl[..., None] * light
    haze = (1.0 - np.exp(-np.clip(dist - 7.0, 0, None) / 30.0))[..., None]
    hz_col = np.array([0.006, 0.014, 0.013], F32) * BASE
    ter = ter * (1 - haze) + hz_col * haze
    lin = np.where(mask[..., None], ter, lin)

    # thin mist on the far shore
    rows = np.arange(cam.h)[:, None]
    mist = np.exp(-((rows - (yh - 5)) / 9.0) ** 2) * (0.6 + 0.4 * ps.fnoise2((1, cam.w), 8, beta=2.0, lmin=20, lmax=600)[0][None, :])
    lin = lin + mist[..., None] * np.array([0.006, 0.013, 0.012], F32) * BASE

    lin = ps.water_reflect(lin, yh, fade=(0.46, 0.022), seed=31, streaks=0.24)
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.50, sat=1.02, vignette=0.24, grain=0.010, band=(0.45, 0.65, 0.24))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render('s005', args[0] if args else None, '--fresh' in sys.argv)
